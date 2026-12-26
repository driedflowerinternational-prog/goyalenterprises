"use client";

import { ReconcileScrapDialog, ScrapSaleDialog } from "@/components/dialogs/stock";
import { useInventory } from "@/components/inventory-provider";
import { Button, Card, ColourBadge, Heading, Muted, Num, Table } from "@/components/ui";
import { kg, money } from "@/lib/domain";

export default function ScrapPage() {
  const { inv, openDialog } = useInventory();
  return (
    <Card>
      <Heading title="PET scrap">
        <Button className="primary" onClick={() => openDialog(<ScrapSaleDialog />)}>
          Record scrap sale
        </Button>
      </Heading>
      <Muted>
        Scrap generation is calculated from production. Opening physical stock is unknown until reconciled.
      </Muted>
      <Table
        headers={["Colour", "Estimated stock", "Net change since opening", "Sale rate", "Estimated value", ""]}
      >
        {Object.entries(inv.scrap).map(([colour, a]) => (
          <tr key={colour}>
            <td>
              <ColourBadge colour={colour} />
            </td>
            <td>{kg(a.kg)}</td>
            <Num>{kg(a.delta)}</Num>
            <Num>{money(a.rate)}/kg</Num>
            <Num>{a.kg === null ? "—" : money(a.kg * a.rate)}</Num>
            <td>
              <Button onClick={() => openDialog(<ReconcileScrapDialog colour={colour} />)}>Update stock</Button>
            </td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}
