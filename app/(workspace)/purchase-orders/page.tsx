"use client";

import { PurchaseOrderDialog } from "@/components/dialogs/orders";
import { SuppliersDialog } from "@/components/dialogs/settings";
import { ReceiveRollsDialog } from "@/components/dialogs/stock";
import { useInventory } from "@/components/inventory-provider";
import { PoEstimate } from "@/components/po-estimate";
import { Actions, Badge, Button, Card, Heading, Muted, Num, Table } from "@/components/ui";
import { removePurchaseOrder } from "@/lib/corrections";
import { customerName, kg, materialName, poItems, poLeft } from "@/lib/domain";

export default function PurchaseOrdersPage() {
  const { inv, openDialog, commit } = useInventory();

  return (
    <Card>
      <Heading title="Supplier roll orders">
        <Actions>
          <Button className="primary" onClick={() => openDialog(<PurchaseOrderDialog />)}>
            New purchase order
          </Button>
          <Button onClick={() => openDialog(<SuppliersDialog />)}>Suppliers</Button>
        </Actions>
      </Heading>
      <Table
        headers={[
          "Supplier", "Item / customer", "Sheet specification", "Ordered", "Est. finished cartons",
          "Received", "Pending", "Expected arrival", "",
        ]}
      >
        {inv.po.map((o) => {
          const items = poItems(inv, o);
          return (
            <tr key={o.id}>
              <td>
                <strong>{o.supplier}</strong>
                <Muted>{o.id}</Muted>
              </td>
              <td className="po-item">
                {items.map((p) => (
                  <div key={p.id}>
                    <strong>{p.name}</strong>
                    <Muted>{customerName(p)}</Muted>
                  </div>
                ))}
                {items.length > 1 && <Badge>Shared sheet</Badge>}
                {!items.length && <span className="muted">Not mapped</span>}
              </td>
              <td>{materialName(o.key)}</td>
              <Num>{kg(o.qty)}</Num>
              <td className="po-yield">
                <PoEstimate order={o} />
              </td>
              <Num>{kg(o.received)}</Num>
              <Num>{kg(poLeft(o))}</Num>
              <td>
                {o.eta || "—"}
                <Muted>{o.note}</Muted>
              </td>
              <td>
                <Button onClick={() => openDialog(<PurchaseOrderDialog poId={o.id} />)}>Edit</Button>{" "}
                {poLeft(o) > 0 ? (
                  <Button onClick={() => openDialog(<ReceiveRollsDialog poId={o.id} />)}>Receive</Button>
                ) : (
                  <Badge tone="ok">Complete</Badge>
                )}{" "}
                {o.received === 0 && (
                  <Button
                    className="danger compact"
                    onClick={() =>
                      confirm(`Remove purchase order ${o.id}?`) && commit((d) => removePurchaseOrder(d, o.id))
                    }
                  >
                    Remove
                  </Button>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
      <Muted>
        Suppliers: {inv.suppliers.join(" · ")}. Carton estimates use the entire ordered weight, standard
        wastage and carton packing. Whole cartons only; shared-sheet alternatives assume the full order
        goes to one item. Estimates do not change actual stock.
      </Muted>
    </Card>
  );
}
