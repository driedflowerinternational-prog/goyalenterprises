"use client";

import { PurchaseOrderDialog } from "@/components/dialogs/orders";
import { RoundingDialog } from "@/components/dialogs/settings";
import { ReconcileRollsDialog } from "@/components/dialogs/stock";
import { useInventory } from "@/components/inventory-provider";
import { RollAlertCard } from "@/components/roll-alert-card";
import { Badge, Button, Card, Heading, Muted, Num, Table } from "@/components/ui";
import { fmt, kg, materialName } from "@/lib/domain";
import { materialPlan } from "@/lib/planning";

export default function PurchasingAlertsPage() {
  const { inv, openDialog } = useInventory();
  const { rows, partial } = materialPlan(inv);

  return (
    <>
      <div className="alert-grid separate">
        <RollAlertCard />
        <Card>
          <Heading title="Suggested additional orders" />
          <strong style={{ fontSize: 28 }}>{kg(rows.reduce((sum, r) => sum + (r.target ?? 0), 0))}</strong>
          <p className="muted">
            Known-stock shortages after outstanding purchase orders. You choose the supplier.
          </p>
          <Button onClick={() => openDialog(<RoundingDialog />)}>Purchase rounding settings</Button>
        </Card>
      </div>
      <Card>
        <Heading title="Material requirement & shortage alerts" />
        <p className="muted">
          Uses remaining confirmed orders and a full month of recurring demand (upper end for ranges).
          Takes the greater of the two when they overlap, and deducts free finished stock and
          already-processed material. Reserved finished stock is excluded. Incoming deliveries remain
          tentative.
        </p>
        <Table
          headers={[
            "Sheet / product", "Gross remaining", "On hand", "Incoming",
            "Shortage now", "After incoming", "Rounded order", "",
          ]}
        >
          {rows.map(({ key, products, required, stock, incoming, shortage, afterIncoming, target }) => (
            <tr key={key}>
              <td>
                <strong>{materialName(key)}</strong>
                <Muted>{products.join(", ")}</Muted>
              </td>
              <Num>{kg(required)}</Num>
              <Num>{kg(stock)}</Num>
              <Num>{kg(incoming)}</Num>
              <Num>{kg(shortage)}</Num>
              <Num>{kg(afterIncoming)}</Num>
              <td>
                {target === null ? (
                  <Badge tone="warn">Update stock first</Badge>
                ) : target > 0 ? (
                  <Badge tone="warn">{kg(target)}</Badge>
                ) : (
                  <Badge tone="ok">Covered</Badge>
                )}
              </td>
              <td>
                {target !== null && target > 0 && (
                  <Button
                    onClick={() =>
                      openDialog(<PurchaseOrderDialog planned={{ key, target, netTarget: target }} />)
                    }
                  >
                    Create PO
                  </Button>
                )}
                {stock === null && (
                  <Button onClick={() => openDialog(<ReconcileRollsDialog sheet={key} />)}>Update stock</Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
        {partial.length > 0 && (
          <div className="notice">Incomplete specifications: {partial.join(", ")}</div>
        )}
        <div className="notice">
          Raja Donut demand is variable, so its order trigger is the physical 55-roll alert—not a made-up
          monthly quantity. Confirm actual remaining rolls on arrival and record each processed roll list.
        </div>
        <p className="muted">
          Unknown stock stays unknown; no automatic PO is placed. The current rounding increment is{" "}
          {fmt(inv.settings.round)} kg, buffer {fmt(inv.settings.buffer)}%.
        </p>
      </Card>
    </>
  );
}
