"use client";

import { useState } from "react";
import { useInventory } from "@/components/inventory-provider";
import { SwipeInbox } from "@/components/swipe-inbox";
import { Actions, Badge, Button, Card, Field, Heading, Muted, Options, Select, Table } from "@/components/ui";
import { fmt, today, unitOptions } from "@/lib/domain";
import {
  alreadyApplied,
  applySwipe,
  draftLines,
  isoDate,
  lineAllocationOptions,
  mapOptions,
  newPoLinkOptions,
  partySupplier,
  prepareSwipe,
  receiptLinkOptions,
  swipeKinds,
  swipeTypeLabel,
  type SwipeDocument,
  type SwipeKind,
  type SwipeLine,
} from "@/lib/swipe";
import type { Option } from "@/lib/types";

const PAGE_SIZE = 50;

async function callSwipe(body: object) {
  const response = await fetch("/api/swipe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Swipe request failed");
  return result;
}

function ReviewLines({ doc, lines, onChange }: {
  doc: SwipeDocument;
  lines: SwipeLine[];
  onChange: (lines: SwipeLine[]) => void;
}) {
  const { inv } = useInventory();
  const isPO = doc.type === "purchase_order";
  const receipt = doc.type === "purchase";
  const edit = (index: number, patch: Partial<SwipeLine>) =>
    onChange(lines.map((l) => (l.index === index ? { ...l, ...patch } : l)));

  const units: Option[] = [
    ["", "Select"],
    ...unitOptions,
    ...(receipt ? [["rolls", "Rolls"] as const] : []),
  ];
  // A purchase invoice may come from a supplier outside the usual list.
  const otherSupplier = receipt && doc.party && !partySupplier(inv.suppliers, doc.party) ? [doc.party] : [];
  const supplierOptions: Option[] = [
    ["", "Choose supplier"],
    ...[...inv.suppliers, ...otherSupplier].map((s): Option => [s, s]),
  ];

  return (
    <Table
      headers={[
        "Apply", "Swipe item", "Map to", "Quantity", "Unit",
        isPO || receipt ? "Supplier" : "Order allocation",
        ...(isPO ? ["Existing PO"] : receipt ? ["Rolls received", "Link to outstanding PO", "Receipt treatment"] : []),
      ]}
    >
      {lines.map((l) => {
        const done = alreadyApplied(inv, doc.hash, l.index);
        const label = (what: string) => `${what} for ${l.name}`;
        return (
          <tr key={l.index} className="review-row">
            <td>
              <input
                className="small-check"
                type="checkbox"
                aria-label={label("Apply")}
                checked={l.apply && !done}
                disabled={done}
                onChange={(e) => edit(l.index, { apply: e.target.checked })}
              />
            </td>
            <td>
              <strong>{l.name}</strong>
              <Muted>
                {l.description || l.id} · {l.unit || "Unit unspecified"}
              </Muted>
              {done && <Badge tone="ok">Already applied</Badge>}
            </td>
            <td>
              <select
                aria-label={label("Mapping")}
                value={l.mapped}
                onChange={(e) => edit(l.index, { mapped: e.target.value, link: "", allocation: "" })}
              >
                <Options options={mapOptions(inv, doc.type)} />
              </select>
            </td>
            <td>
              <input
                type="number"
                aria-label={label("Quantity")}
                min={0}
                step="any"
                value={l.qty ?? ""}
                onChange={(e) =>
                  edit(l.index, { qty: e.target.value === "" ? null : Number(e.target.value) })
                }
              />
            </td>
            <td>
              <select
                aria-label={label("Unit")}
                value={l.u}
                onChange={(e) => edit(l.index, { u: e.target.value as SwipeLine["u"] })}
              >
                <Options options={units} />
              </select>
            </td>
            <td>
              {isPO || receipt ? (
                <select
                  aria-label={label("Supplier")}
                  value={l.supplier}
                  onChange={(e) => edit(l.index, { supplier: e.target.value, link: "" })}
                >
                  <Options options={supplierOptions} />
                </select>
              ) : (
                <select
                  aria-label={label("Allocation")}
                  value={l.allocation}
                  onChange={(e) => edit(l.index, { allocation: e.target.value })}
                >
                  <Options options={lineAllocationOptions(inv, l)} />
                </select>
              )}
            </td>
            {receipt && (
              <td>
                <input
                  type="number"
                  aria-label={label("Rolls received")}
                  min={0}
                  step={1}
                  placeholder="Count"
                  value={l.rolls ?? ""}
                  onChange={(e) =>
                    edit(l.index, { rolls: e.target.value === "" ? null : Number(e.target.value) })
                  }
                />
              </td>
            )}
            {(isPO || receipt) && (
              <td>
                <select
                  aria-label={label("Linked PO")}
                  value={l.link}
                  onChange={(e) => edit(l.index, { link: e.target.value })}
                >
                  <Options options={isPO ? newPoLinkOptions(inv, l) : receiptLinkOptions(inv, l)} />
                </select>
              </td>
            )}
            {receipt && (
              <td>
                <select
                  aria-label={label("Receipt treatment")}
                  value={l.receiptMode}
                  onChange={(e) =>
                    edit(l.index, { receiptMode: e.target.value as SwipeLine["receiptMode"] })
                  }
                >
                  <option value="receive">Physically received · add stock</option>
                  <option value="recorded">Already counted · do not add</option>
                </select>
              </td>
            )}
          </tr>
        );
      })}
    </Table>
  );
}

export default function SwipeImportPage() {
  const { inv, commit, toast, attempt, swipe, updateSwipe } = useInventory();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const { doc } = swipe;
  const start = swipe.start || today();
  const end = swipe.end || today();

  const request = async (message: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setStatus(message);
    try {
      await action();
      setStatus("");
    } catch (e) {
      setStatus((e as Error).message);
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fetchDocuments = (page: number) =>
    request("Fetching from Swipe…", async () => {
      const result = await callSwipe({
        action: "list",
        key: swipe.token.trim(),
        type: swipe.kind,
        start,
        end,
        page,
      });
      updateSwipe({ docs: result.docs, page: result.page, total: result.total, doc: null, lines: [] });
      toast(`${result.docs.length} document(s) fetched`);
    });

  const openDocument = (hash: string) =>
    request("Fetching document lines…", async () => {
      const result = await callSwipe({ action: "detail", key: swipe.token.trim(), hash });
      const listing = swipe.docs.find((d) => d.hash === hash);
      const next: SwipeDocument = {
        ...result.doc,
        type: result.doc.type || listing?.type || swipe.kind,
        party: result.doc.party || listing?.party || "",
      };
      if (!swipeKinds.some(([kind]) => kind === next.type)) {
        throw Error(`Unsupported document type ${next.type}`);
      }
      updateSwipe({ doc: next, lines: draftLines(inv, next), eta: isoDate(next.due) });
      toast("Review the fetched quantities and mapping");
    });

  const save = () => {
    if (!doc) return;
    const { chosen, confirmations } = prepareSwipe(inv, doc, swipe.lines);
    if (!confirmations.every((message) => confirm(message))) return;
    return commit((d) => applySwipe(d, doc, chosen, swipe.eta));
  };

  return (
    <div className="stack">
      <SwipeInbox />
      <Card>
        <Heading title="Find a document yourself" />
        <p className="muted">
          Fetch sales invoices, purchase orders and purchase invoices directly from your Swipe account.
          Nothing is created, modified or cancelled in Swipe. Each fetch and each document opened uses one of
          your Swipe plan’s monthly API requests. Review product/sheet mapping before updating
          this inventory.
        </p>
        <div className="fields">
          <Field
            label="Swipe API token (private)"
            id="swipe-key"
            type="password"
            autoComplete="off"
            placeholder="Paste token from Swipe settings"
            value={swipe.token}
            onChange={(token) => updateSwipe({ token })}
          />
          <Select
            label="Document type"
            id="swipe-kind"
            value={swipe.kind}
            onChange={(kind) => updateSwipe({ kind: kind as SwipeKind })}
            options={swipeKinds}
          />
          <Field label="Start date" id="swipe-start" type="date" value={start} onChange={(value) => updateSwipe({ start: value })} />
          <Field label="End date" id="swipe-end" type="date" value={end} onChange={(value) => updateSwipe({ end: value })} />
        </div>
        <div className="actions" style={{ marginTop: 14 }}>
          <Button className="primary" disabled={busy} onClick={() => fetchDocuments(1)}>
            Fetch documents
          </Button>
          <Button
            onClick={() => {
              updateSwipe({ token: "" });
              toast("Token forgotten from this tab");
            }}
          >
            Forget token
          </Button>
        </div>
        <div className="muted" role="status">
          {status ||
            "Token is sent only to your private backend for the requested read; it is not stored in inventory backups. To enable access, use Swipe Settings → Integrations → API & Webhooks. API availability depends on your Swipe plan."}
        </div>
      </Card>

      <Card>
        <Heading title="Documents to import">
          {swipe.docs.length > 0 && (
            <Actions>
              <Button disabled={busy || swipe.page <= 1} onClick={() => fetchDocuments(swipe.page - 1)}>
                Previous page
              </Button>
              <Button
                disabled={busy || swipe.page * PAGE_SIZE >= swipe.total}
                onClick={() => fetchDocuments(swipe.page + 1)}
              >
                Next page
              </Button>
            </Actions>
          )}
        </Heading>
        <Table headers={["Reference", "Date", "Party", "Due / estimated date", "Status", ""]}>
          {swipe.docs.map((d) => (
            <tr key={d.hash}>
              <td>
                <strong>{d.serial || d.hash}</strong>
              </td>
              <td>{d.date}</td>
              <td>{d.party}</td>
              <td>{d.due || "—"}</td>
              <td>
                {inv.swipeImports.some((x) => x.hash === d.hash)
                  ? "Has imported lines"
                  : d.status || "Available"}
              </td>
              <td>
                <Button disabled={busy} onClick={() => openDocument(d.hash)}>
                  Review lines
                </Button>
              </td>
            </tr>
          ))}
        </Table>
        {swipe.docs.length > 0 && (
          <Muted>
            Page {swipe.page} · {fmt(swipe.total)} matching documents
          </Muted>
        )}
      </Card>

      {doc && (
        <div id="swipe-review">
        <Card>
          <Heading title={`Review ${doc.serial || doc.hash}`} />
          <p className="muted">
            {doc.party} · {doc.date} · {swipeTypeLabel(doc.type)}
          </p>
          <ReviewLines doc={doc} lines={swipe.lines} onChange={(lines) => updateSwipe({ lines })} />
          {doc.type === "purchase_order" && (
            <div style={{ marginTop: 12 }}>
              <Field
                label="Expected delivery date for this PO"
                id="swipe-eta"
                type="date"
                value={swipe.eta}
                onChange={(eta) => updateSwipe({ eta })}
              />
            </div>
          )}
          {doc.type === "purchase" && (
            <p className="notice">
              Actual roll count is read from explicit roll quantities where available. If it is blank,
              enter the number received; the roll count cannot be inferred from kg. Select “Already
              counted” for invoices included in opening or previously entered stock.
            </p>
          )}
          <div className="notice">
            Confirm every line, quantity and unit. Unmapped or duplicate lines are not applied. Purchase
            orders add incoming stock only. Purchase invoices add stock only after you confirm physical
            receipt; enter actual roll counts and link outstanding POs. Mark receipts already included in
            opening stock to avoid double counting. Sales invoices deduct finished goods.
          </div>
          <Actions>
            <Button className="primary" onClick={() => attempt(save)}>
              Confirm inventory import
            </Button>
            <Button onClick={() => updateSwipe({ doc: null, lines: [] })}>Close review</Button>
          </Actions>
        </Card>
        </div>
      )}

      <Card>
        <Heading title="Imported documents" />
        <Table headers={["Date imported", "Swipe reference", "Type", "Line"]}>
          {inv.swipeImports.toReversed().map((x) => (
            <tr key={`${x.hash}-${x.index}`}>
              <td>{x.date}</td>
              <td>{x.serial}</td>
              <td>{swipeTypeLabel(x.type)}</td>
              <td>{x.item}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
