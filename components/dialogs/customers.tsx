"use client";

import { isBuiltIn, saveCustomer } from "@/lib/customers";
import type { Customer } from "@/lib/types";
import { FormDialog, useForm } from "../form";
import { useInventory } from "../inventory-provider";
import { Field, Select } from "../ui";

export function CustomerDialog({ customer }: { customer?: Customer }) {
  const { commit } = useInventory();
  const fixed = !!customer && isBuiltIn(customer.id);
  const { values: v, bind } = useForm({
    name: customer?.name ?? "",
    unit: (customer?.unit ?? "pcs") as string,
    note: customer?.note ?? "",
  });
  const save = () => {
    commit((d) =>
      saveCustomer(d, customer?.id, { name: v.name, unit: v.unit as Customer["unit"], note: v.note }),
    );
  };

  return (
    <FormDialog title={customer ? "Edit customer" : "Add customer"} onSubmit={save}>
      <Field label="Customer name (as on Swipe invoices)" type="text" {...bind("name")} required readOnly={fixed} />
      {!fixed && (
        <Select
          label="Billed in"
          {...bind("unit")}
          options={[
            ["pcs", "Pieces"],
            ["kg", "Kilograms"],
          ]}
        />
      )}
      <Field label="Phone / notes (optional)" type="text" {...bind("note")} />
      {fixed && <div className="full muted">The name and billing unit of this customer are fixed.</div>}
    </FormDialog>
  );
}
