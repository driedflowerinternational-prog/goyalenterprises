"use client";

import { ProductDialog } from "@/components/dialogs/orders";
import { useInventory } from "@/components/inventory-provider";
import { useProductFilters } from "@/components/product-filters";
import { Button, Card, ColourBadge, Heading, Muted, Num, Table } from "@/components/ui";
import { customerName, fmt } from "@/lib/domain";

export default function ProductMasterPage() {
  const { openDialog } = useInventory();
  const { products, filters } = useProductFilters();
  return (
    <Card>
      <Heading title="Customer-specific product master">
        <Button className="primary" onClick={() => openDialog(<ProductDialog />)}>
          Add product
        </Button>
      </Heading>
      {filters}
      <Table
        headers={[
          "Product", "Customer", "Colour", "g/pc", "Sheet width", "Micron", "Waste", "kg/carton", "pcs/carton", "",
        ]}
      >
        {products.map((p) => (
          <tr key={p.id}>
            <td>
              <strong>{p.name}</strong>
              <Muted>{p.id}</Muted>
            </td>
            <td>{customerName(p)}</td>
            <td>
              <ColourBadge colour={p.colour} />
            </td>
            <Num>{fmt(p.grams, 3)}</Num>
            <Num>{fmt(p.width)}</Num>
            <Num>{fmt(p.micron)}</Num>
            <Num>{p.waste == null ? "—" : `${fmt(p.waste)}%`}</Num>
            <Num>{fmt(p.boxKg)}</Num>
            <Num>{fmt(p.boxPcs)}</Num>
            <td>
              <Button onClick={() => openDialog(<ProductDialog productId={p.id} />)}>Edit</Button>
            </td>
          </tr>
        ))}
      </Table>
      <Muted>
        Carton kg and pieces are maintained independently because nominal piece weights are rounded.
      </Muted>
    </Card>
  );
}
