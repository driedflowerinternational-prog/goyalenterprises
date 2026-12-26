"use client";

import { useInventory } from "@/components/inventory-provider";
import {
  Actions, Badge, Button, Card, Field, Heading, LinkButton, Metric, Muted, Num, Options, Select, Table,
} from "@/components/ui";
import { cancelForming } from "@/lib/corrections";
import { applyDaily, isValidRow, machineId, prepareDaily, type DailyInput } from "@/lib/daily";
import {
  billingUnit,
  findProduct,
  fmt,
  kg,
  MACHINES,
  productName,
  productOptions,
  toBilling,
  today,
  unitOptions,
} from "@/lib/domain";
import { fingerprintFile, readPhotoText } from "@/lib/ocr";
import { parseDailyText } from "@/lib/parser";
import type { DailyBatch, DailyRow, DailyType, Option, Product, Unit } from "@/lib/types";

const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const sourceOptions: Option[] = [
  ["roll", "Packaging only · match recorded forming if available"],
  ["opening", "Opening / prior semi-finished"],
];
const productCount = (rows: DailyRow[]) =>
  new Set(rows.filter((r) => r.product).map((r) => r.product)).size;

function ReviewTable({ rows, roll, machine, onChange }: {
  rows: DailyRow[];
  roll: boolean;
  machine: string;
  onChange: (rows: DailyRow[]) => void;
}) {
  const { inv } = useInventory();
  const edit = (index: number, patch: Partial<DailyRow>) =>
    onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  return (
    <Table
      headers={[
        "Detected source / product",
        "Product",
        roll ? "Roll number" : "Line / batch ref",
        roll ? "Weight (kg)" : "Quantity",
        ...(roll ? ["Machine"] : ["Unit", "Material source"]),
        "",
      ]}
    >
      {rows.map((r, i) => (
        <tr key={i} className="review-row">
          <td className="daily-source">
            <Badge tone={r.product ? "ok" : "warn"}>
              {r.product ? r.evidence || "Manual entry" : "Needs product"}
            </Badge>
            <div className="muted daily-ocr-line">{r.original || "Manual row"}</div>
            {r.heading && <Muted>Section: {r.heading}</Muted>}
          </td>
          <td>
            <select
              aria-label={`Product row ${i + 1}`}
              value={r.product}
              onChange={(e) => edit(i, { product: e.target.value, evidence: "Reviewed manually" })}
            >
              <Options options={[["", "Select product"], ...productOptions(inv)]} />
            </select>
          </td>
          <td>
            <input
              type="text"
              aria-label={`Reference row ${i + 1}`}
              value={r.ref}
              placeholder={roll ? "Roll number" : "Optional"}
              onChange={(e) => edit(i, { ref: e.target.value })}
            />
          </td>
          <td>
            <input
              type="number"
              aria-label={`Quantity row ${i + 1}`}
              min={0.000001}
              step="any"
              value={r.qty ?? ""}
              onChange={(e) => edit(i, { qty: e.target.value === "" ? null : Number(e.target.value) })}
            />
          </td>
          {roll ? (
            <td>{machine}</td>
          ) : (
            <>
              <td>
                <select
                  aria-label={`Unit row ${i + 1}`}
                  value={r.unit}
                  onChange={(e) => edit(i, { unit: e.target.value as Unit })}
                >
                  <Options options={unitOptions} />
                </select>
              </td>
              <td>
                <select
                  aria-label={`Material source row ${i + 1}`}
                  value={r.source}
                  onChange={(e) => edit(i, { source: e.target.value })}
                >
                  <Options options={sourceOptions} />
                </select>
              </td>
            </>
          )}
          <td>
            <Button className="danger compact" onClick={() => onChange(rows.filter((_, x) => x !== i))}>
              Remove
            </Button>
          </td>
        </tr>
      ))}
    </Table>
  );
}

function finishedText(p: Product, qty: number, unit: Unit) {
  const finished = toBilling(p, qty, unit);
  if (finished == null) return "conversion needed";
  const billing = billingUnit(p);
  return `${fmt(billing === "pcs" ? Math.round(finished) : finished)} ${billing} finished`;
}

function ReviewSummary({ rows, type }: { rows: DailyRow[]; type: DailyType }) {
  const { inv } = useInventory();
  const roll = type === "roll";
  const valid = rows.filter((r) => isValidRow(inv, type, r));
  const missing = rows.length - valid.length;
  const groups = Map.groupBy(valid, (r) => `${r.product}|${r.unit}`);
  const products = productCount(valid);
  const total = (list: { qty: number }[]) => list.reduce((sum, r) => sum + r.qty, 0);

  return (
    <div className="status-line">
      <div className="titlebar">
        <strong>
          {products} product{products === 1 ? "" : "s"} identified · {fmt(valid.length)} valid lines
        </strong>
        {missing > 0 ? (
          <Badge tone="warn">{missing} need correction</Badge>
        ) : (
          valid.length > 0 && <Badge tone="ok">Ready to review</Badge>
        )}
      </div>
      {roll && valid.length > 0 && (
        <Metric label="Total forming" value={`${valid.length} rolls · ${kg(total(valid))}`} />
      )}
      {[...groups].map(([key, list]) => {
        const p = findProduct(inv, list[0].product)!;
        const { unit } = list[0];
        const qty = total(list);
        return (
          <Metric
            key={key}
            label={productName(p)}
            value={
              roll ? `${list.length} rolls · ${kg(qty)}` : `${fmt(qty)} ${unit} · ${finishedText(p, qty, unit)}`
            }
          />
        );
      })}
      {!valid.length && <Muted>Scan or add rows to see product-wise totals.</Muted>}
    </div>
  );
}

function EntryHistory({ batches, machine }: { batches: DailyBatch[]; machine: string | null }) {
  const { inv, commit } = useInventory();
  return (
    <Card>
      <Heading title={machine ? `${machine} entry history` : "Packaging entry history"} />
      <Table headers={["Date", "Products", "Reference", "Lines", "Confirmed quantity", ...(machine ? [""] : [])]}>
        {batches.toReversed().map((b) => {
          const rows = machine ? b.rows.filter((r) => machineId(r.machine) === machine) : b.rows;
          const names = new Set(rows.map((r) => productName(findProduct(inv, r.product))));
          return (
            <tr key={b.id}>
              <td>{b.date}</td>
              <td>{[...names].join("; ")}</td>
              <td>{b.lot || "—"}</td>
              <Num>{rows.length}</Num>
              <Num>
                {machine
                  ? `${rows.length} rolls · ${kg(rows.reduce((sum, r) => sum + r.qty, 0))}`
                  : rows.map((r) => `${fmt(r.qty)} ${r.unit}`).join("; ")}
              </Num>
              {machine && (
                <td>
                  <Button
                    className="danger compact"
                    onClick={() =>
                      confirm(
                        "Cancel this forming page and return its rolls to stock? If this sheet was physically counted after the page was recorded, do a stock count instead.",
                      ) && commit((d) => cancelForming(d, b.id))
                    }
                  >
                    Cancel entry
                  </Button>
                </td>
              )}
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}

export default function DailyUploadsPage() {
  const { inv, commit, toast, attempt, daily, updateDaily, clearDaily, switchDaily } = useInventory();
  const { machine, type } = daily;
  const roll = type === "roll";
  const date = daily.date || today();
  const formingBatches = inv.daily.filter((b) => b.type === "roll");
  const onMachine = (b: DailyBatch, m: string) => b.rows.filter((r) => machineId(r.machine) === m);

  const parse = (text: string) => {
    const { rows, skipped } = parseDailyText(
      inv.products,
      text,
      type,
      daily.defaultProduct,
      daily.unit,
    );
    const otherMachine = roll && rows.some((r) => r.machine && r.machine !== machine);
    return {
      rows: roll ? rows.map((r) => ({ ...r, machine })) : rows,
      skipped: otherMachine
        ? [...skipped, `Detected different machine label. Confirm this photo belongs to ${machine}.`]
        : skipped,
    };
  };

  const choosePhoto = (photo?: File) => {
    if (!photo) return;
    clearDaily({
      photo,
      photoUrl: URL.createObjectURL(photo),
      status: "Photo selected. Click Scan list.",
    });
  };

  const scan = async () => {
    const { photo } = daily;
    if (daily.scanning) return;
    if (!photo) return toast("Choose a photo first.");
    if (photo.size > MAX_PHOTO_BYTES) return toast("Choose a photo smaller than 20 MB");
    updateDaily({ scanning: true, status: "Starting OCR (first scan may take a minute)…" });
    try {
      const fingerprint = await fingerprintFile(photo);
      updateDaily({ fingerprint });
      const text = await readPhotoText(photo, (status) => updateDaily({ status }));
      const parsed = parse(text);
      updateDaily({
        text,
        ...parsed,
        status: `Detected ${parsed.rows.length} rows across ${productCount(parsed.rows)} products. ${parsed.skipped.length} line(s) need text review.`,
      });
    } catch (e) {
      const reason = String((e as Error)?.message ?? e).slice(0, 150);
      updateDaily({
        status: `Photo OCR unavailable or unreadable. Paste/correct the list manually. ${reason}`,
      });
    } finally {
      updateDaily({ scanning: false });
    }
  };

  const convertText = () => {
    const parsed = parse(daily.text);
    updateDaily({
      ...parsed,
      status: `Converted ${parsed.rows.length} rows across ${productCount(parsed.rows)} products; ${parsed.skipped.length} lines need review.`,
    });
  };

  const addRow = () =>
    updateDaily({
      rows: [
        ...daily.rows,
        {
          product: daily.defaultProduct,
          ref: "",
          qty: null,
          unit: roll ? "kg" : daily.unit,
          source: "roll",
          machine: roll ? machine : "",
          evidence: "Manual entry",
        },
      ],
    });

  const save = async () => {
    const input: DailyInput = {
      type,
      machine,
      date,
      lot: daily.lot,
      rows: daily.rows,
      fingerprint: daily.fingerprint,
      reserve: daily.reserve === "yes",
      carton: daily.carton,
      cartonsUsed: daily.cartonsUsed,
    };
    if (daily.scanning) throw Error("Wait for the photo scan to finish.");
    const prepared = prepareDaily(inv, input);
    if (
      daily.skipped.length &&
      !confirm(
        `${daily.skipped.length} lines could not be parsed. Have you checked they are not missing stock entries?`,
      )
    ) {
      return;
    }
    if (
      prepared.exceedsStock &&
      !confirm(
        "Some processed rolls exceed recorded stock. Save as an estimated deficit for reconciliation?",
      )
    ) {
      return;
    }
    if (await commit((d) => applyDaily(d, input, prepared))) clearDaily({ cartonsUsed: "" });
  };

  return (
    <div className="stack">
      <Card>
        <Heading title="Daily production uploads" />
        <Actions>
          <Button className={roll ? "primary" : "ghost"} onClick={() => attempt(() => switchDaily("roll"))}>
            Forming machines
          </Button>
          <Button className={roll ? "ghost" : "primary"} onClick={() => attempt(() => switchDaily("pack"))}>
            Packaging workers
          </Button>
          <LinkButton href="/roll-stock">Roll stock</LinkButton>
        </Actions>
        {roll && (
          <div className="machine-grid">
            {MACHINES.map((m) => {
              const count = formingBatches
                .filter((b) => b.date === date)
                .flatMap((b) => onMachine(b, m)).length;
              return (
                <button
                  key={m}
                  type="button"
                  className={`machine-tab ${m === machine ? "selected" : ""}`}
                  aria-pressed={m === machine}
                  onClick={() => attempt(() => switchDaily("roll", m))}
                >
                  <strong>{m}</strong>
                  <small>
                    {fmt(count, 0)} rolls recorded · {count ? "List recorded" : "No list"}
                  </small>
                </button>
              );
            })}
          </div>
        )}
        <h3>{roll ? `${machine} · forming roll list` : "Packaging · combined worker list"}</h3>
        <p className="muted">
          {roll
            ? "Upload one page for this machine. Each confirmed roll number reduces roll stock by one; weight is deducted separately. Switch machines for the next page."
            : "Upload the combined list of workers and cartons. Product quantities are added together; worker names are retained in the source lines. Packaging updates finished goods only, never deducting rolls again."}
        </p>
        <div className="fields">
          <Field
            label="Entry date"
            id="daily-date"
            type="date"
            required
            value={date}
            onChange={(value) => updateDaily({ date: value })}
          />
          <Field
            label={roll ? "Supplier / lot reference (optional)" : "Batch reference (optional)"}
            id="daily-lot"
            type="text"
            value={daily.lot}
            onChange={(lot) => updateDaily({ lot })}
          />
          {!roll && (
            <Select
              label="Unit when no unit is written"
              id="daily-unit"
              value={daily.unit}
              onChange={(unit) => updateDaily({ unit: unit as Unit })}
              options={unitOptions}
            />
          )}
          <div className="field full">
            <label htmlFor="daily-photo">
              Upload {roll ? `${machine} forming page` : "packaging worker list"}
            </label>
            <input
              key={daily.pickerKey}
              type="file"
              id="daily-photo"
              accept="image/*"
              disabled={daily.scanning}
              onChange={(e) => choosePhoto(e.target.files?.[0])}
            />
          </div>
          {daily.photoUrl && (
            <div className="full">
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
              <img src={daily.photoUrl} className="scan-preview" alt="Daily list preview" />
              <Muted>{daily.photo?.name}</Muted>
            </div>
          )}
          <div className="full actions">
            <Button className="primary" onClick={scan} disabled={daily.scanning}>
              Scan list
            </Button>
            <span className="muted" role="status">
              {daily.status}
            </span>
          </div>
          <div className="field full">
            <label htmlFor="daily-text">Detected text (editable)</label>
            <textarea
              id="daily-text"
              rows={7}
              value={daily.text}
              onChange={(e) => updateDaily({ text: e.target.value })}
              placeholder={
                roll
                  ? "Raja Donut\nR101 36.5 kg\nR102 37.2 kg"
                  : "Worker A – Raja Donut 15 cartons\nWorker B – Anmol Bar Cake Clear 4 cartons\nWorker C – Raja Donut 3 cartons"
              }
            />
          </div>
          <details className="full">
            <summary>Optional product for unlabeled rows</summary>
            <div className="fields" style={{ marginTop: 12 }}>
              <Select
                label="Product when no label is detected"
                id="daily-default"
                value={daily.defaultProduct}
                onChange={(defaultProduct) => updateDaily({ defaultProduct })}
                options={[["", "Leave unresolved — recommended"], ...productOptions(inv)]}
              />
            </div>
          </details>
          <div className="full actions">
            <Button onClick={convertText} disabled={daily.scanning}>
              Convert text to review rows
            </Button>
            <Button onClick={addRow}>Add blank row</Button>
          </div>
        </div>
      </Card>

      <Card>
        <Heading title={roll ? `Review ${machine} rolls` : "Review consolidated packaging"} />
        <ReviewTable rows={daily.rows} roll={roll} machine={machine} onChange={(rows) => updateDaily({ rows })} />
        <ReviewSummary rows={daily.rows} type={type} />
        {daily.skipped.length > 0 && (
          <details className="notice">
            <summary>
              {daily.skipped.length} unreadable / unparsed line(s) — check the original
            </summary>
            <ul>
              {daily.skipped.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
            <p>Correct the detected text and convert again, or add missing rows manually.</p>
          </details>
        )}
        {!roll && (
          <div className="fields">
            <Select
              label="Reserve packed stock"
              id="daily-reserve"
              value={daily.reserve}
              onChange={(reserve) => updateDaily({ reserve })}
              options={[
                ["no", "Available"],
                ["yes", "Reserve for earlier orders"],
              ]}
            />
            <Select
              label="Common carton stock (optional)"
              id="daily-carton"
              value={daily.carton}
              onChange={(carton) => updateDaily({ carton })}
              options={[
                ["", "Do not deduct cartons"],
                ...inv.packaging
                  .filter((x) => x.unit.toLowerCase() === "pcs")
                  .map((x): Option => [x.id, x.name]),
              ]}
            />
            <Field
              label="Cartons actually used (optional)"
              id="daily-cartons"
              min={0}
              step={1}
              value={daily.cartonsUsed}
              onChange={(cartonsUsed) => updateDaily({ cartonsUsed })}
            />
          </div>
        )}
        <div className="notice">
          Check the recognized product, colour and quantities. Unclear product names need review before
          stock changes.
        </div>
        <Actions>
          <Button
            className="primary"
            onClick={() => save().catch((e: Error) => toast(e.message))}
          >
            {roll ? `Confirm ${machine} & deduct rolls` : "Confirm total & add finished stock"}
          </Button>
        </Actions>
      </Card>

      <EntryHistory
        machine={roll ? machine : null}
        batches={
          roll
            ? formingBatches.filter((b) => onMachine(b, machine).length)
            : inv.daily.filter((b) => b.type === "pack")
        }
      />
    </div>
  );
}
