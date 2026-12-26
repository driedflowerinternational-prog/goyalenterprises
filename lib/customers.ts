import { customerNames, log, onHand, reserved, textNorm } from "./domain";
import type { Customer, Inventory, Product } from "./types";

/** The three original customers have fixed names, units and list-reading rules. */
export const isBuiltIn = (id: string) => Object.hasOwn(customerNames, id);

const words = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Finds an added customer whose full name appears in the text; the longest name wins. */
export function findAddedCustomer(ids: string[], text: string) {
  const line = words(text);
  return (
    ids
      .filter((id) => !isBuiltIn(id) && line.includes(words(id)))
      .sort((a, b) => b.length - a.length)[0] ?? ""
  );
}

export const addedCustomerIds = (products: Product[]) => [
  ...new Set(products.map((p) => p.customer).filter((id) => !isBuiltIn(id))),
];

export type CustomerDetails = Pick<Customer, "name" | "unit" | "note">;

/** Adds a customer, or updates the one with `id`. Added customers use their name as their ID. */
export function saveCustomer(d: Inventory, id: string | undefined, details: CustomerDetails) {
  const name = details.name.trim().replace(/\s+/g, " ");
  const note = details.note.trim();
  if (textNorm(name).length < 3) throw Error("Enter a customer name with at least 3 English letters or numbers.");
  const clash = d.customers.find(
    (c) => c.id !== id && [c.id, c.name].some((x) => textNorm(x) === textNorm(name)),
  );
  if (clash) throw Error(`${clash.name} is already in the list.`);

  if (id === undefined) {
    d.customers.push({ id: name, name, unit: details.unit, note });
    log(d, "Customer", name, `Added · billed in ${details.unit}`);
    return;
  }

  const customer = d.customers.find((c) => c.id === id);
  if (!customer) throw Error("Customer not found.");
  if (isBuiltIn(id)) {
    if (name !== customer.name || details.unit !== customer.unit) {
      throw Error(`The name and billing unit of ${customer.name} are fixed.`);
    }
    customer.note = note;
  } else {
    const products = d.products.filter((p) => p.customer === id);
    if (
      details.unit !== customer.unit &&
      products.some((p) => onHand(d, p) > 0 || reserved(d, p) > 0 || d.orders.some((o) => o.product === p.id))
    ) {
      throw Error("The billing unit cannot change while this customer has finished stock or orders.");
    }
    for (const p of products) Object.assign(p, { customer: name, billing: details.unit });
    Object.assign(customer, { id: name, name, unit: details.unit, note });
  }
  log(d, "Customer", name, "Details updated");
}

export function removeCustomer(d: Inventory, id: string) {
  const customer = d.customers.find((c) => c.id === id);
  if (!customer) throw Error("Customer not found.");
  if (d.products.some((p) => p.customer === id)) {
    throw Error(`${customer.name} has products, so it cannot be removed.`);
  }
  d.customers = d.customers.filter((c) => c !== customer);
  log(d, "Customer removed", customer.name, "");
}
