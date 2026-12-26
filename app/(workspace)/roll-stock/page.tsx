"use client";

import { NewSheetDialog, ReceiveRollsDialog, ReconcileRollsDialog } from "@/components/dialogs/stock";
import { useInventory } from "@/components/inventory-provider";
import { RollAlertCard } from "@/components/roll-alert-card";
import { Actions, Badge, Button, Card, Heading, LinkButton, Muted, Num, Stat, Table } from "@/components/ui";
import { machineId } from "@/lib/daily";
import {
  customerName,
  findProduct,
  fmt,
  incomingKg,
  kg,
  materialKey,
  materialName,
  productName,
  productsForSheet,
  today,
} from "@/lib/domain";
import type { RawEntry } from "@/lib/types";

function RollCount({ entry }: { entry: RawEntry }) {
  if (entry.rolls == null) {
    const change = entry.rollDelta || 0;
    return (
      <>
        <Badge tone="warn">Unknown</Badge>
        {change !== 0 && (
          <Muted>
            Recorded change {change > 0 && "+"}
            {fmt(change, 0)} rolls
          </Muted>
        )}
      </>
    );
  }
  if (entry.rolls < 0) return <Badge tone="warn">{fmt(entry.rolls, 0)} rolls</Badge>;
  return <strong className="roll-number">{fmt(entry.rolls, 0)}</strong>;
}

export default function RollStockPage() {
  const { inv, openDialog } = useInventory();
  const entries = Object.entries(inv.raw).sort(([a], [b]) => (a < b ? -1 : 1));
  const counted = entries.filter(([, a]) => a.rolls != null);
  const batches = inv.daily.filter((b) => b.type === "roll");
  const usedRolls = batches.flatMap((b) => b.rows);
  const usedToday = batches.filter((b) => b.date === today()).flatMap((b) => b.rows).length;
  const usedFrom = (sheet: string) =>
    usedRolls.filter((r) => (r.key || materialKey(findProduct(inv, r.product))) === sheet).length;

  return (
    <>
      <div className="stats">
        <Stat
          label="Known rolls on hand"
          value={fmt(counted.reduce((sum, [, a]) => sum + a.rolls!, 0), 0)}
          note={`${entries.length - counted.length} specifications with unknown quantity`}
        />
        <Stat label="Rolls consumed today" value={fmt(usedToday, 0)} note="From confirmed machine pages" />
        <Stat
          label="Total recorded consumption"
          value={fmt(usedRolls.length, 0)}
          note="All recorded roll lists"
        />
        <Stat
          label="Known material weight"
          value={kg(entries.reduce((sum, [, a]) => sum + (a.kg ?? 0), 0))}
          note="Separate from roll count"
        />
      </div>
      <div className="separate">
        <RollAlertCard />
      </div>

      <Card>
        <Heading title="Roll stock by product / specification">
          <Actions>
            <Button className="primary" onClick={() => openDialog(<ReceiveRollsDialog />)}>
              Receive rolls
            </Button>
            <LinkButton href="/daily-uploads">Machine uploads</LinkButton>
            <Button onClick={() => openDialog(<NewSheetDialog />)}>Add specification</Button>
          </Actions>
        </Heading>
        <p className="muted">
          Roll count is the primary stock measure. A roll is deducted only by a confirmed forming list.
          Unknown counts are never estimated from kg; update them when physically counted.
        </p>
        <Table
          headers={["Product / sheet", "Rolls remaining", "Kg on hand", "Rolls consumed (logged)", "Incoming kg", ""]}
        >
          {entries.map(([sheet, entry]) => (
            <tr key={sheet}>
              <td>
                <strong>
                  {productsForSheet(inv, sheet)
                    .map((p) => `${p.name} · ${customerName(p)}`)
                    .join(", ") || "Historical specification"}
                </strong>
                <Muted>{materialName(sheet)}</Muted>
              </td>
              <td>
                <RollCount entry={entry} />
              </td>
              <Num>{kg(entry.kg)}</Num>
              <Num>{fmt(usedFrom(sheet), 0)}</Num>
              <Num>{kg(incomingKg(inv, sheet))}</Num>
              <td>
                <Button onClick={() => openDialog(<ReconcileRollsDialog sheet={sheet} />)}>Update stock</Button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <div className="section">
        <Card>
          <Heading title="Processed roll register" />
          <Table headers={["Date", "Machine", "Roll number", "Product", "Weight", "Lot / reference"]}>
            {batches.toReversed().flatMap((b) =>
              b.rows.map((r, i) => (
                <tr key={`${b.id}-${i}`}>
                  <td>{b.date}</td>
                  <td>{machineId(r.machine) || "Unassigned"}</td>
                  <td>{r.ref}</td>
                  <td>{productName(findProduct(inv, r.product))}</td>
                  <Num>{kg(r.qty)}</Num>
                  <td>{b.lot || "—"}</td>
                </tr>
              )),
            )}
          </Table>
        </Card>
      </div>

      <div className="section">
        <Card>
          <Heading title="Roll receipts register" />
          <Table headers={["Date", "Supplier", "Sheet", "Received rolls", "Weight", "Invoice / PO"]}>
            {inv.history
              .filter((h) => h.type === "Receipt")
              .map((h, i) => (
                <tr key={i}>
                  <td>{h.date}</td>
                  <td>{h.supplier || "—"}</td>
                  <td>{materialName(h.key)}</td>
                  <Num>{h.rolls == null ? "Not recorded" : fmt(h.rolls, 0)}</Num>
                  <Num>{h.qty == null ? "—" : kg(h.qty)}</Num>
                  <td>{[h.ref, h.po].filter(Boolean).join(" · ") || "—"}</td>
                </tr>
              ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
