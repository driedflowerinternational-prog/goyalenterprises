import {
  billingUnit,
  changePackaging,
  changeRawKg,
  changeRollCount,
  changeScrap,
  findProduct,
  fmt,
  grossKg,
  kg,
  log,
  materialKey,
  productName,
  rawEntry,
  round,
  setFinished,
  textNorm,
  toBilling,
  toKg,
  uid,
} from "./domain";
import type { DailyRow, DailyType, Inventory, SavedDailyRow } from "./types";

/** Normalises "1", "m1" or "M1" to "M1"; "" for anything else. */
export function machineId(value: unknown) {
  const match = String(value ?? "").match(/^(?:M)?([1-5])$/i);
  return match ? `M${match[1]}` : "";
}

export interface DailyInput {
  type: DailyType;
  machine: string;
  date: string;
  lot: string;
  rows: DailyRow[];
  fingerprint: string;
  reserve: boolean;
  /** Packaging item to deduct cartons from, or "". */
  carton: string;
  /** Cartons used; blank means "count the carton rows". */
  cartonsUsed: string;
}

export interface PreparedDaily {
  rows: SavedDailyRow[];
  signature: string;
  exceedsStock: boolean;
}

export const isValidRow = (inv: Inventory, type: DailyType, r: DailyRow): r is SavedDailyRow =>
  !!findProduct(inv, r.product) &&
  r.qty !== null &&
  Number.isFinite(r.qty) &&
  r.qty > 0 &&
  (type !== "roll" || !!r.ref.trim());

/** Validates a daily entry against current stock. Throws a user-facing error if it cannot be saved. */
export function prepareDaily(inv: Inventory, input: DailyInput): PreparedDaily {
  const { type, date, lot, fingerprint } = input;
  const roll = type === "roll";
  if (!date || !input.rows.length) throw Error("Enter a date and at least one review row.");

  const rows: SavedDailyRow[] = [];
  for (const row of input.rows) {
    if (!isValidRow(inv, type, row)) {
      throw Error("Each row needs a product, valid quantity and (for forming) roll number.");
    }
    rows.push({ ...row, ref: row.ref.trim() });
  }

  const sameType = inv.daily.filter((b) => b.type === type);
  if (fingerprint && sameType.some((b) => b.fingerprint === fingerprint)) {
    throw Error("This photo has already been recorded.");
  }
  const signature = JSON.stringify(
    rows.map((r) => [r.product, textNorm(r.ref), r.qty, r.unit]).sort(),
  );
  if (sameType.some((b) => b.date === date && b.lot === lot && b.signature === signature)) {
    throw Error("This daily entry appears to be a duplicate.");
  }

  if (!roll) {
    for (const r of rows) {
      const p = findProduct(inv, r.product)!;
      const weight = toKg(p, r.qty, r.unit);
      const native = toBilling(p, r.qty, r.unit);
      if (weight === null || native === null || !Number.isFinite(weight) || !Number.isFinite(native)) {
        throw Error(`Missing conversion for ${p.name}; fill Product master.`);
      }
      if (r.unit === "boxes" && !Number.isInteger(r.qty)) {
        throw Error("Enter whole carton counts or use kg/pieces.");
      }
      r.native = billingUnit(p) === "pcs" ? Math.round(native) : native;
      r.weight = weight;
      r.gross = r.source === "opening" ? 0 : (grossKg(p, weight) ?? 0);
    }
    return { rows, signature, exceedsStock: false };
  }

  const recorded = new Set(sameType.flatMap((b) => b.rows.map((r) => r.identity)));
  const used: Record<string, { kg: number; rolls: number }> = {};
  for (const r of rows) {
    const p = findProduct(inv, r.product)!;
    const key = materialKey(p);
    if (!key) throw Error(`Missing sheet specs for ${p.name}`);
    r.identity = `${key}|${textNorm(lot)}|${textNorm(r.ref)}`;
    if (recorded.has(r.identity)) {
      throw Error(`Duplicate roll number: ${r.ref}. Check lot/reference.`);
    }
    recorded.add(r.identity);
    r.key = key;
    r.unit = "kg";
    r.machine = input.machine;
    const total = (used[key] ??= { kg: 0, rolls: 0 });
    total.kg += r.qty;
    total.rolls++;
  }
  const exceedsStock = Object.entries(used).some(([key, total]) => {
    const entry = rawEntry(inv, key);
    return (
      (entry.kg !== null && entry.kg < total.kg) ||
      (entry.rolls !== null && entry.rolls < total.rolls)
    );
  });
  return { rows, signature, exceedsStock };
}

/** Forming pages move raw rolls into processed (WIP) material. */
function applyForming(d: Inventory, input: DailyInput, rows: SavedDailyRow[]) {
  const byProduct: Record<string, { kg: number; rolls: number }> = {};
  for (const r of rows) {
    changeRawKg(d, r.key!, -r.qty);
    changeRollCount(d.raw[r.key!], -1);
    d.wip[r.product] = round((d.wip[r.product] || 0) + r.qty);
    const total = (byProduct[r.product] ??= { kg: 0, rolls: 0 });
    total.kg += r.qty;
    total.rolls++;
  }
  for (const [id, total] of Object.entries(byProduct)) {
    log(
      d,
      "Roll processing",
      productName(findProduct(d, id)),
      `${input.machine} · ${fmt(total.rolls)} rolls · ${kg(total.kg)} actual raw stock deducted`,
      { date: input.date },
    );
  }
}

/** Packaging lists turn processed material into finished stock. Raw rolls are never touched. */
function applyPackaging(d: Inventory, input: DailyInput, rows: SavedDailyRow[]) {
  const { date } = input;
  const groups: Record<string, { id: string; source: string; qty: number; weight: number; gross: number }> = {};
  for (const r of rows) {
    const group = (groups[`${r.product}|${r.source}`] ??= {
      id: r.product,
      source: r.source,
      qty: 0,
      weight: 0,
      gross: 0,
    });
    group.qty += r.native!;
    group.weight += r.weight!;
    group.gross += r.gross!;
  }

  for (const group of Object.values(groups)) {
    const p = findProduct(d, group.id)!;
    let matched = 0;
    let scrap = 0;
    if (group.source === "roll" && group.gross > 0) {
      matched = Math.min(d.wip[p.id] || 0, group.gross);
      d.wip[p.id] = round(Math.max(0, (d.wip[p.id] || 0) - matched));
      scrap = matched * (1 - group.weight / group.gross);
      if (scrap > 0) changeScrap(d, p.colour, scrap);
    }
    const current = d.fg[p.id];
    setFinished(d, p, current.qty + group.qty, current.reserved + (input.reserve ? group.qty : 0));
    log(
      d,
      "Packaging",
      productName(p),
      `${fmt(group.qty)} ${billingUnit(p)} · ${kg(group.weight)} finished · no raw deduction` +
        (matched > 0 ? ` · ${kg(scrap)} estimated scrap` : ""),
      { date, qty: group.qty, product: p.id },
    );
  }

  if (input.carton) {
    const counted = rows.filter((r) => r.unit === "boxes").reduce((sum, r) => sum + r.qty, 0);
    const used = Number(input.cartonsUsed || counted);
    if (!Number.isInteger(used) || used < 0) throw Error("Enter whole cartons used.");
    if (used) {
      changePackaging(d, input.carton, -used);
      const item = d.packaging.find((x) => x.id === input.carton)!;
      log(d, "Packaging use", item.name, `${fmt(used)} cartons`, { date });
    }
  }
}

export function applyDaily(d: Inventory, input: DailyInput, prepared: PreparedDaily) {
  const { rows, signature } = prepared;
  const roll = input.type === "roll";
  if (roll) applyForming(d, input, rows);
  else applyPackaging(d, input, rows);
  d.daily.push({
    id: uid(),
    date: input.date,
    type: input.type,
    lot: input.lot,
    rows,
    fingerprint: input.fingerprint,
    signature,
    source: roll ? "roll" : "packaging-only",
    machine: roll ? input.machine : "",
  });
}
