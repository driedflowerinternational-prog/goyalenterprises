"use client";

import { CustomerDialog } from "@/components/dialogs/customers";
import { ProductDialog } from "@/components/dialogs/orders";
import { useInventory } from "@/components/inventory-provider";
import { Button, Card, Heading, Num, Table } from "@/components/ui";
import { removeCustomer } from "@/lib/customers";
import { findProduct, fmt, orderLeft } from "@/lib/domain";

export default function CustomersPage() {
  const { inv, openDialog, commit } = useInventory();
  return (
    <Card>
      <Heading title="Customers">
        <Button className="primary" onClick={() => openDialog(<CustomerDialog />)}>
          Add customer
        </Button>
      </Heading>
      <p className="muted">
        After adding a customer, use “Add product” to enter what they buy. You can then record orders,
        stock and dispatches for them.
      </p>
      <Table headers={["Customer", "Billed in", "Products", "Open orders", "Phone / notes", ""]}>
        {inv.customers.map((c) => {
          const products = inv.products.filter((p) => p.customer === c.id).length;
          const orders = inv.orders.filter(
            (o) => orderLeft(o) > 0 && findProduct(inv, o.product)?.customer === c.id,
          ).length;
          return (
            <tr key={c.id}>
              <td>
                <strong>{c.name}</strong>
              </td>
              <td>{c.unit === "kg" ? "Kilograms" : "Pieces"}</td>
              <Num>{fmt(products, 0)}</Num>
              <Num>{fmt(orders, 0)}</Num>
              <td style={{ whiteSpace: "normal" }}>{c.note || "—"}</td>
              <td>
                <Button onClick={() => openDialog(<ProductDialog customerId={c.id} />)}>Add product</Button>{" "}
                <Button onClick={() => openDialog(<CustomerDialog customer={c} />)}>Edit</Button>{" "}
                {!products && (
                  <Button
                    className="danger compact"
                    onClick={() => confirm(`Remove ${c.name}?`) && commit((d) => removeCustomer(d, c.id))}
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
  );
}
