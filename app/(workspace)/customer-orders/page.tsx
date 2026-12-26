"use client";

import { CustomerOrderDialog, DemandDialog, DispatchDialog } from "@/components/dialogs/orders";
import { useInventory } from "@/components/inventory-provider";
import { Badge, Button, Card, Heading, Muted, Num, Table } from "@/components/ui";
import { billingUnit, customerName, findProduct, fmt, orderLeft } from "@/lib/domain";
import { removeDemand, removeOrder } from "@/lib/corrections";
import type { Demand } from "@/lib/types";

function demandRange(d: Demand) {
  if (d.low == null) return "Variable";
  return `${fmt(d.low)}${d.low !== d.high ? `–${fmt(d.high)}` : ""} ${d.unit}`;
}

export default function CustomerOrdersPage() {
  const { inv, openDialog, commit } = useInventory();

  return (
    <div className="stack">
      <Card>
        <Heading title="Confirmed orders">
          <Button className="primary" onClick={() => openDialog(<CustomerOrderDialog />)}>
            New order
          </Button>
        </Heading>
        <Table headers={["Product", "Customer", "Ordered", "Dispatched", "Pending", "Due", ""]}>
          {inv.orders.map((o) => {
            const p = findProduct(inv, o.product)!;
            return (
              <tr key={o.id}>
                <td>
                  <strong>
                    {p.name} · {p.colour}
                  </strong>
                  <Muted>
                    {o.id} · {o.note}
                  </Muted>
                </td>
                <td>{customerName(p)}</td>
                <Num>{`${fmt(o.qty)} ${billingUnit(p)}`}</Num>
                <Num>{fmt(o.delivered)}</Num>
                <Num>{fmt(orderLeft(o))}</Num>
                <td>{o.due || "—"}</td>
                <td>
                  <Button onClick={() => openDialog(<CustomerOrderDialog orderId={o.id} />)}>Edit</Button>{" "}
                  {orderLeft(o) > 0 ? (
                    <Button onClick={() => openDialog(<DispatchDialog orderId={o.id} />)}>Dispatch</Button>
                  ) : (
                    <Badge tone="ok">Complete</Badge>
                  )}{" "}
                  {o.delivered === 0 && (
                    <Button
                      className="danger compact"
                      onClick={() => confirm(`Remove order ${o.id}?`) && commit((d) => removeOrder(d, o.id))}
                    >
                      Remove
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <Card>
        <Heading title="Recurring monthly demand">
          <Button onClick={() => openDialog(<DemandDialog />)}>Add demand</Button>
        </Heading>
        <Table headers={["Product", "Customer", "Monthly demand", "Status", ""]}>
          {inv.demand.map((d, i) => {
            const p = findProduct(inv, d.product)!;
            return (
              <tr key={i}>
                <td>
                  {p.name} · {p.colour}
                </td>
                <td>{customerName(p)}</td>
                <td>{demandRange(d)}</td>
                <td>{d.note}</td>
                <td>
                  <Button onClick={() => openDialog(<DemandDialog index={i} />)}>Edit</Button>{" "}
                  <Button
                    className="danger compact"
                    onClick={() => confirm(`Remove demand for ${p.name}?`) && commit((s) => removeDemand(s, i))}
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
}
