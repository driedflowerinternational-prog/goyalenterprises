import { expect, test } from "vitest";
import { removeCustomer, saveCustomer } from "@/lib/customers";
import { billingUnit, productName, upgradeInventory } from "@/lib/domain";
import { parseDailyText } from "@/lib/parser";
import { seed } from "@/lib/seed";
import { draftLines, type SwipeDocument } from "@/lib/swipe";
import type { Inventory } from "@/lib/types";

const details = { name: "Sharma Foods", unit: "kg" as const, note: "" };

function withSharma() {
  const inv = upgradeInventory(seed());
  saveCustomer(inv, undefined, details);
  inv.products.push({
    id: "S-1", customer: "Sharma Foods", billing: "kg", name: "Muffin", colour: "Clear",
    grams: 2, width: 565, micron: 280, waste: 20, boxKg: 10, boxPcs: 5000,
  });
  inv.fg["S-1"] = { qty: 0, reserved: 0 };
  return upgradeInventory(inv);
}
const products = (inv: Inventory, text: string) =>
  parseDailyText(inv.products, text, "pack").rows.map((r) => r.product);

test("older data gains the three original customers", () => {
  const old = seed() as Partial<Inventory>;
  delete old.customers;
  expect(upgradeInventory(old).customers.map((c) => [c.id, c.unit])).toEqual([
    ["anmol", "pcs"], ["tek", "pcs"], ["raja", "kg"],
  ]);
});

test("a customer can be added once, renamed with its products, and removed only when unused", () => {
  const inv = withSharma();
  expect(() => saveCustomer(inv, undefined, { ...details, name: "sharma  foods" })).toThrow("already in the list");
  expect(() => saveCustomer(inv, undefined, { ...details, name: "Raja Udyog" })).toThrow("already in the list");
  expect(() => saveCustomer(inv, undefined, { ...details, name: " " })).toThrow("customer name");
  expect(() => saveCustomer(inv, "raja", { name: "Other", unit: "kg", note: "" })).toThrow("fixed");
  saveCustomer(inv, "Sharma Foods", { name: "Sharma Bakery", unit: "pcs", note: "1" });
  const product = inv.products.at(-1)!;
  expect(productName(product)).toBe("Sharma Bakery · Muffin (Clear)");
  expect(billingUnit(product)).toBe("pcs");
  inv.fg["S-1"].qty = 5;
  expect(() => saveCustomer(inv, "Sharma Bakery", details)).toThrow("billing unit");
  expect(() => removeCustomer(inv, "Sharma Bakery")).toThrow("has products");
  saveCustomer(inv, undefined, { ...details, name: "Unused Co" });
  removeCustomer(inv, "Unused Co");
  expect(inv.customers).toHaveLength(4);
});

test("lists credit the right customer when two make a similar product", () => {
  const inv = withSharma();
  expect(products(inv, "Ramesh - Sharma Foods Muffin 3 cartons\nSuresh - Raja Muffin 2 cartons")).toEqual(["S-1", "R-MUF"]);
  expect(products(inv, "Raja Udyog\nMuffin 2 cartons\nSharma Foods\nMuffin 3 cartons")).toEqual(["R-MUF", "S-1"]);
  expect(products(inv, "Muffin 3 cartons")).toEqual([""]);
  expect(products(inv, "Sharma Foods\nSwiss Roll 3 cartons")).toEqual([""]);
});

test("Swipe invoices recognise an added customer", () => {
  const inv = withSharma();
  const invoice = (party: string) => ({
    hash: "h", serial: "I-1", date: "27-12-2026", due: "", party, type: "invoice", reference: "",
    items: [{ index: 0, id: "", name: "Muffin", quantity: 5, unit: "OTH", description: "", customColumns: [] }],
  }) as unknown as SwipeDocument;
  expect(draftLines(inv, invoice("M/s Sharma Foods Pvt Ltd"))[0]).toMatchObject({ mapped: "S-1", u: "kg" });
  expect(draftLines(inv, invoice("Raja Udyog"))[0]).toMatchObject({ mapped: "R-MUF", u: "kg" });
  expect(draftLines(inv, invoice("Sharmafoodstuff"))[0]).toMatchObject({ mapped: "", u: "" });
});
