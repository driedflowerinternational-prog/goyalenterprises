"use client";

import { DispatchDialog } from "@/components/dialogs/orders";
import { ReconcileFinishedDialog } from "@/components/dialogs/stock";
import { useInventory } from "@/components/inventory-provider";
import { useProductFilters } from "@/components/product-filters";
import { Actions, Button, Card, ColourBadge, Heading, Num, Table } from "@/components/ui";
import { billingUnit, customerName, fmt, freeStock, onHand, reserved } from "@/lib/domain";

export default function FinishedGoodsPage() {
  const { inv, openDialog } = useInventory();
  const { products, filters } = useProductFilters();

  return (
    <Card>
      <Heading title="Finished stock">
        <Actions>
          <Button className="primary" onClick={() => openDialog(<DispatchDialog />)}>
            Record dispatch
          </Button>
          <Button onClick={() => openDialog(<ReconcileFinishedDialog />)}>Update stock</Button>
        </Actions>
      </Heading>
      {filters}
      <Table
        headers={["Product", "Customer", "Colour", "On hand", "Reserved", "Available", "Carton equivalent", ""]}
      >
        {products.map((p) => {
          const unit = billingUnit(p);
          const perCarton = unit === "kg" ? p.boxKg : p.boxPcs;
          return (
            <tr key={p.id}>
              <td>
                <strong>{p.name}</strong>
              </td>
              <td>{customerName(p)}</td>
              <td>
                <ColourBadge colour={p.colour} />
              </td>
              <Num>{`${fmt(onHand(inv, p))} ${unit}`}</Num>
              <Num>{`${fmt(reserved(inv, p))} ${unit}`}</Num>
              <Num>{`${fmt(freeStock(inv, p))} ${unit}`}</Num>
              <Num>{fmt(perCarton ? onHand(inv, p) / perCarton : null)}</Num>
              <td>
                <Button onClick={() => openDialog(<ReconcileFinishedDialog productId={p.id} />)}>Update stock</Button>
              </td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}
