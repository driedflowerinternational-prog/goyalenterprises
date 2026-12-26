"use client";

import { NewPackagingDialog, PackagingTransactionDialog } from "@/components/dialogs/stock";
import { useInventory } from "@/components/inventory-provider";
import { Actions, Button, Card, Heading, Num, Table } from "@/components/ui";
import { removePackagingItem } from "@/lib/corrections";
import { fmt } from "@/lib/domain";

export default function PackagingPage() {
  const { inv, openDialog, commit } = useInventory();
  return (
    <Card>
      <Heading title="Packaging inventory">
        <Actions>
          <Button className="primary" onClick={() => openDialog(<NewPackagingDialog />)}>
            Add item
          </Button>
          <Button onClick={() => openDialog(<PackagingTransactionDialog />)}>Record transaction</Button>
        </Actions>
      </Heading>
      <p className="muted">
        Carton types, tape and bags can be tracked independently. Initial quantities are unknown; no
        assumed consumption is applied.
      </p>
      <Table headers={["Item", "Unit", "On hand", "Net change (unknown opening)", ""]}>
        {inv.packaging.map((x) => (
          <tr key={x.id}>
            <td>
              <strong>{x.name}</strong>
            </td>
            <td>{x.unit}</td>
            <Num>{x.qty == null ? "Unknown" : fmt(x.qty)}</Num>
            <Num>{x.qty == null ? fmt(x.delta || 0) : "—"}</Num>
            <td>
              <Button onClick={() => openDialog(<PackagingTransactionDialog itemId={x.id} />)}>
                Receive / use / adjust
              </Button>{" "}
              <Button
                className="danger compact"
                onClick={() =>
                  confirm(`Remove ${x.name} and its stock balance?`) &&
                  commit((d) => removePackagingItem(d, x.id))
                }
              >
                Remove
              </Button>
            </td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}
