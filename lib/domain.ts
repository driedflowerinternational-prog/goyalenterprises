import type {
  CustomerOrder,
  HistoryEntry,
  Inventory,
  Option,
  Product,
  PurchaseOrder,
  RawEntry,
  Unit,
} from "./types";

export const customerNames: Record<string, string> = {
  anmol: "Anmol Industries",
  tek: "Tek Foods",
  raja: "Raja Udyog",
};
export const defaultSuppliers = ["Winpet", "Arunil Polymers", "Renovar"];
export const MACHINES = ["M1", "M2", "M3", "M4", "M5"];
export const RAJA_DONUT_KEY = "Amber|515|185";
export const unitOptions: Option[] = [
  ["kg", "Kilograms"],
  ["pcs", "Pieces"],
  ["boxes", "Cartons"],
];
export const colourOptions: Option[] = [
  ["Clear", "Clear"],
  ["Amber", "Amber"],
];

/* ---------- Formatting ---------- */

export const fmt = (value: number | null | undefined, digits = 2) =>
  value == null ? "—" : Number(value).toLocaleString("en-IN", { maximumFractionDigits: digits });
export const kg = (value: number | null | undefined) =>
  value == null ? "Unknown" : `${fmt(value)} kg`;
export const money = (value: number) => `₹${fmt(value)}`;
export const round = (value: number, digits = 6) => Number(value.toFixed(digits));
export const uid = () => crypto.randomUUID();
export const shortId = (prefix: string) => `${prefix}-${uid().slice(0, 7)}`;
export const today = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const textNorm = (value: unknown) =>
  String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/* ---------- Products and materials ---------- */

/** Rolls are pooled by "Colour|width|micron"; products with the same sheet share stock. */
export const materialKey = (p?: Product): string | null =>
  p && p.width && p.micron ? `${p.colour}|${p.width}|${p.micron}` : null;

export function materialName(key?: string | null) {
  if (!key) return "Specification pending";
  const [colour, width, micron] = key.split("|");
  return `${colour} · ${width} mm × ${micron} μm`;
}

export const findProduct = (inv: Inventory, id?: string) =>
  inv.products.find((p) => p.id === id);
export const customerName = (p: Product) => customerNames[p.customer] ?? p.customer;
export const productName = (p?: Product) =>
  p ? `${customerName(p)} · ${p.name} (${p.colour})` : "Unknown product";
export const customerOptions = (inv: Inventory): Option[] => inv.customers.map((c) => [c.id, c.name]);
export const productsForSheet = (inv: Inventory, key: string) =>
  inv.products.filter((p) => materialKey(p) === key);
export const productOptions = (inv: Inventory): Option[] =>
  inv.products.map((p) => [p.id, productName(p)]);
export const materialOptions = (inv: Inventory): Option[] =>
  Object.keys(inv.raw)
    .sort()
    .map((key) => [key, materialName(key)]);

/* ---------- Unit conversion (null = specification missing) ---------- */

/** Of the original customers, Raja is billed in kg and the others in pieces. */
const originalUnit = (customer: string) => (customer === "raja" ? "kg" : "pcs");
export const billingUnit = (p: Product): "kg" | "pcs" => p.billing ?? originalUnit(p.customer);

export function toKg(p: Product, qty: number, unit: Unit): number | null {
  if (unit === "kg") return qty;
  if (unit === "pcs") return p.grams == null ? null : (qty * p.grams) / 1000;
  return p.boxKg == null ? null : qty * p.boxKg;
}

export function toPieces(p: Product, qty: number, unit: Unit): number | null {
  if (unit === "pcs") return qty;
  if (unit === "boxes" && p.boxPcs != null) return qty * p.boxPcs;
  if (!p.grams) return null;
  const weight = toKg(p, qty, unit);
  return weight === null ? null : (weight * 1000) / p.grams;
}

export const toBilling = (p: Product, qty: number, unit: Unit) =>
  billingUnit(p) === "kg" ? toKg(p, qty, unit) : toPieces(p, qty, unit);
export const billingToKg = (p: Product, qty: number) => toKg(p, qty, billingUnit(p));
/** Raw sheet needed to produce `weight` kg of finished goods. */
export const grossKg = (p: Product, weight: number) =>
  p.waste == null ? null : weight / (1 - p.waste / 100);

/* ---------- Balances ---------- */

export const emptyRaw = (): RawEntry => ({ kg: 0, delta: 0, rolls: null });
export const rawEntry = (inv: Inventory, key: string) => inv.raw[key] ?? emptyRaw();
export const onHand = (inv: Inventory, p: Product) => inv.fg[p.id]?.qty ?? 0;
export const reserved = (inv: Inventory, p: Product) => inv.fg[p.id]?.reserved ?? 0;
export const freeStock = (inv: Inventory, p: Product) =>
  Math.max(0, onHand(inv, p) - reserved(inv, p));
export const orderLeft = (o: CustomerOrder) => Math.max(0, o.qty - o.delivered);
export const poLeft = (o: PurchaseOrder) => Math.max(0, o.qty - o.received);
export const incomingKg = (inv: Inventory, key: string) =>
  inv.po.filter((o) => o.key === key).reduce((sum, o) => sum + poLeft(o), 0);

export const allocationOptions = (inv: Inventory, p: Product): Option[] => [
  ["", "No new order (unallocated)"],
  ["reserved", "Earlier reserved orders"],
  ...inv.orders
    .filter((o) => o.product === p.id && o.qty > o.delivered)
    .map((o): Option => [o.id, `${o.id} · ${fmt(orderLeft(o))} ${billingUnit(p)} pending`]),
];

/* ---------- Mutations: call only on a draft, inside commit() ---------- */

export function log(
  d: Inventory,
  type: string,
  item: string,
  detail: string,
  extra: Partial<HistoryEntry> = {},
) {
  d.history.unshift({ date: today(), at: new Date().toISOString(), type, item, detail, ...extra });
}

export function changeRawKg(d: Inventory, key: string, delta: number) {
  const entry = (d.raw[key] ??= emptyRaw());
  if (entry.kg === null) entry.delta = round((entry.delta || 0) + delta);
  else entry.kg = round(entry.kg + delta);
}

/** `null` means the delivery was not counted, which makes the total unknown. */
export function changeRollCount(entry: RawEntry, delta: number | null) {
  if (delta === null) {
    entry.rolls = null;
    entry.rollDelta = 0;
  } else if (entry.rolls == null) {
    entry.rollDelta = (entry.rollDelta || 0) + delta;
  } else {
    entry.rolls += delta;
    entry.rollDelta = 0;
  }
}

export function changeScrap(d: Inventory, colour: string, delta: number) {
  const entry = d.scrap[colour];
  if (entry.kg === null) entry.delta = round((entry.delta || 0) + delta);
  else entry.kg = round(entry.kg + delta);
}

export function setFinished(d: Inventory, p: Product, qty: number, reservedQty: number) {
  if (qty < -0.00001 || reservedQty < -0.00001 || reservedQty > qty + 0.00001) {
    throw Error("Insufficient stock or reservation");
  }
  d.fg[p.id] = { qty: round(Math.max(0, qty)), reserved: round(Math.max(0, reservedQty)) };
}

export function changePackaging(d: Inventory, id: string, delta: number) {
  const item = d.packaging.find((x) => x.id === id);
  if (!item) throw Error("Select a packaging item.");
  if (item.qty === null) item.delta = round((item.delta || 0) + delta);
  else item.qty = round(item.qty + delta);
}

/** Fills in fields missing from older databases and backups. Mutates and returns `d`. */
export function upgradeInventory(d: any): Inventory {
  d.settings ??= { round: 500, buffer: 0 };
  d.settings.round ??= 500;
  d.settings.buffer ??= 0;
  d.wip ??= {};
  d.daily ??= [];
  d.packaging ??= [
    { id: "PK-CARTON", name: "Corrugated cartons (unclassified)", unit: "pcs", qty: null, delta: 0 },
    { id: "PK-TAPE", name: "Cello tape", unit: "rolls", qty: null, delta: 0 },
    { id: "PK-BAG", name: "PP bags", unit: "pcs", qty: null, delta: 0 },
  ];
  d.swipeImports ??= [];
  d.swipeInbox ??= [];
  d.swipeMap ??= {};
  d.swipeSync ??= {};
  d.suppliers ??= [...defaultSuppliers];
  d.customers ??= Object.entries(customerNames).map(([id, name]) => ({
    id,
    name,
    unit: originalUnit(id),
    note: "",
  }));
  for (const p of d.products) d.wip[p.id] ??= 0;
  for (const entry of Object.values<RawEntry>(d.raw)) {
    entry.delta ??= 0;
    entry.rollDelta ??= 0;
    if (entry.kg === 0 && entry.rolls === null) {
      entry.rolls = 0;
      entry.rollDelta = 0;
    }
  }
  return d;
}

/* ---------- Purchase orders ---------- */

export const itemName = (p: Product) => `${p.name} · ${customerName(p)}`;

/** The chosen item, or every product that can be made from the ordered sheet. */
export function poItems(inv: Inventory, o: Pick<PurchaseOrder, "key" | "itemProduct">) {
  const chosen = findProduct(inv, o.itemProduct);
  return chosen ? [chosen] : productsForSheet(inv, o.key);
}

export function poItemLabel(inv: Inventory, o: Pick<PurchaseOrder, "key" | "itemProduct">) {
  const items = poItems(inv, o);
  if (!items.length) return "Not mapped";
  return (items.length > 1 ? "Shared: " : "") + items.map(itemName).join("; ");
}

export const sheetOptions = (inv: Inventory): Option[] =>
  materialOptions(inv).map(([key, label]) => {
    const items = productsForSheet(inv, key);
    return [key, items.length ? `${label} · ${items.map(itemName).join(" / ")}` : label];
  });

export interface CartonEstimate {
  error?: string;
  netKg?: number;
  cartons?: number;
  leftKg?: number;
}

export function cartonEstimate(p: Product, orderedKg: number): CartonEstimate {
  if (!Number.isFinite(orderedKg) || orderedKg < 0 || p.waste == null || p.waste < 0 || p.waste >= 100) {
    return { error: "Wastage not set" };
  }
  const netKg = orderedKg * (1 - p.waste / 100);
  const cartonKg =
    p.boxKg != null && p.boxKg > 0
      ? p.boxKg
      : p.boxPcs != null && p.boxPcs > 0 && p.grams != null && p.grams > 0
        ? (p.boxPcs * p.grams) / 1000
        : null;
  if (!cartonKg) return { netKg, error: "Carton packing not set" };
  const cartons = Math.floor(netKg / cartonKg + 1e-9);
  return { netKg, cartons, leftKg: Math.max(0, netKg - cartons * cartonKg) };
}
