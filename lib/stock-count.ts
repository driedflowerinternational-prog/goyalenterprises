import {
  billingUnit,
  findProduct,
  fmt,
  kg,
  log,
  materialName,
  productName,
  rawEntry,
  setFinished,
} from "./domain";
import type { Inventory } from "./types";

/** Field name -> typed text. Only edited fields are present; blank means "unknown". */
export type CountEdits = Record<string, string>;

export const countField = (group: "raw" | "fg" | "scrap" | "pack", id: string, field: string) =>
  `${group}/${id}/${field}`;

function parse(text: string, label: string, whole = false): number | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0) throw Error(`Enter a valid quantity for ${label}.`);
  if (whole && !Number.isInteger(value)) throw Error(`Enter a whole number for ${label}.`);
  return value;
}

/** Records a physical count: replaces the balances that were edited and leaves the rest alone. */
export function applyStockCount(d: Inventory, edits: CountEdits, note: string) {
  const reason = note.trim() || "Physical count";
  const read = (key: string, current: number | null, label: string, whole = false) =>
    key in edits ? parse(edits[key], label, whole) : current;
  let changed = 0;

  for (const key of Object.keys(d.raw)) {
    const old = rawEntry(d, key);
    const label = materialName(key);
    const weight = read(countField("raw", key, "kg"), old.kg, label);
    const rolls = read(countField("raw", key, "rolls"), old.rolls, `${label} rolls`, true);
    if (weight === old.kg && rolls === old.rolls) continue;
    d.raw[key] = {
      kg: weight,
      delta: weight === null ? old.delta : 0,
      rolls,
      rollDelta: rolls === null ? old.rollDelta : 0,
    };
    log(d, "Raw reconciliation", label, `${kg(old.kg)} → ${kg(weight)} · ${fmt(rolls, 0)} rolls · ${reason}`);
    changed++;
  }

  for (const id of Object.keys(d.fg)) {
    const p = findProduct(d, id);
    if (!p) continue;
    const old = d.fg[id];
    const label = productName(p);
    const unit = billingUnit(p);
    const qty = read(countField("fg", id, "qty"), old.qty, label, unit === "pcs");
    const reserved = read(countField("fg", id, "reserved"), old.reserved, `${label} reserved`, unit === "pcs");
    if (qty === null || reserved === null) throw Error(`Enter 0 if there is no stock of ${label}.`);
    if (qty === old.qty && reserved === old.reserved) continue;
    if (reserved > qty) throw Error(`Reserved stock is more than the stock on hand for ${label}.`);
    setFinished(d, p, qty, reserved);
    log(d, "Finished reconciliation", label, `${fmt(qty)} ${unit} · ${fmt(reserved)} reserved · ${reason}`);
    changed++;
  }

  for (const [colour, old] of Object.entries(d.scrap)) {
    const weight = read(countField("scrap", colour, "kg"), old.kg, `${colour} scrap`);
    if (weight === old.kg) continue;
    d.scrap[colour] = { ...old, kg: weight, delta: weight === null ? old.delta : 0 };
    log(d, "Scrap reconciliation", colour, `${kg(weight)} · ${reason}`);
    changed++;
  }

  for (const item of d.packaging) {
    const qty = read(countField("pack", item.id, "qty"), item.qty, item.name);
    if (qty === item.qty) continue;
    item.qty = qty;
    if (qty !== null) item.delta = 0;
    log(d, "Packaging adjust", item.name, `${qty === null ? "Unknown" : fmt(qty)} ${item.unit} · ${reason}`);
    changed++;
  }

  if (!changed) throw Error("Nothing has been changed yet.");
}
