import { findAddedCustomer } from "./customers";
import {
  allocationOptions,
  billingUnit,
  changePackaging,
  changeRawKg,
  changeRollCount,
  changeScrap,
  findProduct,
  fmt,
  kg,
  log,
  materialKey,
  materialName,
  materialOptions,
  orderLeft,
  poLeft,
  productName,
  productOptions,
  round,
  setFinished,
  shortId,
  textNorm,
  toBilling,
  today,
} from "./domain";
import { matchProduct } from "./parser";
import type { Inventory, Option, PurchaseOrder, SwipeImport, Unit } from "./types";

export type SwipeKind = "invoice" | "purchase_order" | "purchase";

export const swipeKinds: Option[] = [
  ["invoice", "Sales invoices"],
  ["purchase_order", "Purchase orders"],
  ["purchase", "Purchase invoices / receipts"],
];

export const swipeTypeLabel = (type: string) =>
  ({
    invoice: "Sales invoice",
    purchase_order: "Purchase order",
    purchase: "Purchase invoice / receipt",
  })[type] ?? type;

export interface SwipeListing {
  hash: string;
  serial: string;
  date: string;
  due: string;
  party: string;
  status: string | null;
  type: SwipeKind;
  amount: string;
  cancelled: boolean;
}

export interface SwipeItem {
  index: number;
  id: string;
  name: string;
  quantity: number;
  unit: string;
  description: string;
  customColumns: { label: string; value: string }[];
}

export interface SwipeDocument {
  hash: string;
  serial: string;
  date: string;
  due: string;
  party: string;
  type: SwipeKind;
  reference: string;
  items: SwipeItem[];
  amount?: string;
  cancelled?: boolean;
}

/** A fetched line plus the user's review choices. */
export interface SwipeLine extends SwipeItem {
  apply: boolean;
  /** Product ID, sheet key, "SCRAP:<colour>" or "PACK:<packaging id>". */
  mapped: string;
  qty: number | null;
  u: Unit | "rolls" | "";
  supplier: string;
  allocation: string;
  /** Linked PO ID, "DIRECT" for a separate delivery, or "". */
  link: string;
  rolls: number | null;
  receiptMode: "receive" | "recorded";
}

/** Documents dated before this are part of the opening stock count. */
export const openingDate = (inv: Inventory) => inv.settings.openingDate ?? "2026-12-26";

export function isoDate(value?: string) {
  if (/^\d{2}-\d{2}-\d{4}$/.test(value ?? "")) return value!.split("-").reverse().join("-");
  return /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") ? value! : "";
}

export function partyCustomer(inv: Inventory, party: string) {
  const added = findAddedCustomer(inv.customers.map((c) => c.id), party);
  if (added) return added;
  const t = textNorm(party);
  if (t.includes("anmol")) return "anmol";
  if (t.includes("rajaudyog")) return "raja";
  if (t.includes("tekfood") || t.includes("techfood")) return "tek";
  return null;
}

export function partySupplier(suppliers: string[], party: string) {
  const t = textNorm(party);
  return (
    suppliers.find(
      (s) =>
        t.includes(textNorm(s)) ||
        (s === "Arunil Polymers" && (t.includes("arunil") || t.includes("arnil"))) ||
        (s === "Winpet" && t.includes("vinpet")),
    ) ?? ""
  );
}

export function normalizeUnit(unit: string): Unit | "rolls" | "" {
  const t = textNorm(unit);
  if (["kg", "kgs", "kilogram", "kilograms", "kilo"].includes(t)) return "kg";
  if (["pcs", "pc", "pieces", "piece", "nos", "no", "numbers", "number", "units", "unit"].includes(t)) return "pcs";
  if (["box", "boxes", "carton", "cartons"].includes(t)) return "boxes";
  if (["roll", "rolls"].includes(t)) return "rolls";
  return "";
}

export function guessSheet(inv: Inventory, text: string) {
  const t = text.toLowerCase();
  const size = t.match(/\b(\d{3})\s*(?:mm)?\s*[/x×*\-]\s*(\d{2,3})(?:\b|(?=mic))/);
  const colour = /amber|brown/.test(t) ? "Amber" : /clear|natural|transparent/.test(t) ? "Clear" : "";
  if (size) {
    const keys = Object.keys(inv.raw).filter((key) => {
      const [c, width, micron] = key.split("|");
      return width === size[1] && micron === size[2] && (!colour || c === colour);
    });
    if (keys.length === 1) return keys[0];
  }
  return materialKey(findProduct(inv, matchProduct(inv.products, text))) ?? "";
}

/** Roll count, only when the document states exactly one. Never inferred from kg. */
export function receiptRollCount(item: SwipeItem): number | null {
  const counts = new Set<number>();
  const add = (value: string) => {
    const count = Number(value.replaceAll(",", ""));
    if (Number.isInteger(count) && count > 0) counts.add(count);
  };
  for (const column of item.customColumns ?? []) {
    if (
      /\b(?:no\.?\s*(?:of\s*)?rolls?|rolls?\s*(?:count|qty|quantity|nos\.?)|rolls?)\b/i.test(column.label) &&
      /^\s*\d[\d,]*\s*$/.test(column.value)
    ) {
      add(column.value);
    }
  }
  const pattern =
    /(?:\b(\d[\d,]*)\s*(?:nos?\.?\s*)?rolls?\b|\b(?:no\.?\s*(?:of\s*)?)?rolls?\s*[:=]\s*(\d[\d,]*)\b)/gi;
  for (const match of `${item.name} ${item.description}`.matchAll(pattern)) add(match[1] || match[2]);
  return counts.size === 1 ? [...counts][0] : null;
}

function matchPackaging(inv: Inventory, text: string) {
  const t = textNorm(text);
  const found = inv.packaging.filter((x) => t.includes(textNorm(x.name)));
  return found.length === 1 ? `PACK:${found[0].id}` : "";
}

const openPOs = (inv: Inventory, line: Pick<SwipeLine, "mapped" | "supplier">) =>
  inv.po.filter((o) => o.key === line.mapped && o.supplier === line.supplier && poLeft(o) > 0);

export const alreadyApplied = (inv: Inventory, hash: string, index: number) =>
  inv.swipeImports.some((x) => x.hash === hash && x.index === index);

const SHEET_LINE =
  /(\d{3})\s*(?:mm)?\s*[x×*]\s*(\d{2,3})\s*(?:microns?|mic)?\s*[-–:,]\s*(\d+)\s*rolls?\s*[-–:,]\s*(\d[\d,]*(?:\.\d+)?)\s*kgs?/i;
/** Keeps the parts of a split line distinct from Swipe's own line numbers. */
const PART_OFFSET = 1000;

/**
 * Some suppliers bill several sheet sizes as one line and list them in the description
 * ("560mm x 150mic - 36 Rolls - 1295.96 Kgs"). Splits such a line, but only when the
 * listed weights add up to the billed quantity.
 */
export function splitSheetLines(item: SwipeItem): SwipeItem[] {
  const parts = item.description.split("\n").filter((line) => SHEET_LINE.test(line));
  if (parts.length < 2) return [item];
  const weights = parts.map((line) => Number(line.match(SHEET_LINE)![4].replaceAll(",", "")));
  if (Math.abs(weights.reduce((sum, w) => sum + w, 0) - item.quantity) > 0.05) return [item];
  return parts.map((description, i) => ({
    ...item,
    index: item.index + i * PART_OFFSET,
    quantity: weights[i],
    description,
    customColumns: [],
  }));
}

/**
 * Unit to suggest when Swipe's is not one we know (e.g. "OTH"). A sheet line is taken as kg
 * only if that gives a believable roll weight; otherwise the user has to choose.
 */
function guessSheetUnit(quantity: number, rolls: number | null): Unit | "" {
  const perRoll = rolls ? quantity / rolls : 0;
  return perRoll >= 10 && perRoll <= 100 ? "kg" : "";
}

const mapKey = (party: string, item: string) => `${textNorm(party)}|${textNorm(item)}`;
const guessProduct = (inv: Inventory, party: string, item: SwipeItem) => {
  const customer = partyCustomer(inv, party);
  return customer ? matchProduct(inv.products, `${item.name} ${item.description}`, customer) : "";
};

/** Changes when the items or quantities do, but not when a payment is recorded. */
export const documentSignature = (doc: SwipeDocument) =>
  JSON.stringify(doc.items.map((i) => [i.name, i.quantity, i.unit]));

/** Initial mapping suggestions for each line of a fetched document. */
export function draftLines(inv: Inventory, doc: SwipeDocument): SwipeLine[] {
  const customer = partyCustomer(inv, doc.party);
  const supplier = partySupplier(inv.suppliers, doc.party) || (doc.type === "purchase" ? doc.party : "");
  const date = isoDate(doc.date);

  const items = doc.type === "purchase" ? doc.items.flatMap(splitSheetLines) : doc.items;
  return items.map((item) => {
    const rolls = receiptRollCount(item);
    const text = `${item.name} ${item.description}`;
    let mapped = "";
    if (doc.type === "invoice") {
      if (/scrap/i.test(item.name)) {
        mapped = /amber|brown/i.test(item.name) ? "SCRAP:Amber" : /clear/i.test(item.name) ? "SCRAP:Clear" : "";
      } else {
        const remembered = inv.swipeMap[mapKey(doc.party, item.name)];
        mapped = findProduct(inv, remembered)?.id ?? guessProduct(inv, doc.party, item);
      }
    } else {
      mapped = guessSheet(inv, text);
      if (!mapped && doc.type === "purchase") mapped = matchPackaging(inv, text);
    }
    const open = doc.type === "purchase" ? openPOs(inv, { mapped, supplier }) : [];
    const billing = inv.customers.find((c) => c.id === customer)?.unit ?? "";
    return {
      ...item,
      apply: true,
      mapped,
      qty: item.quantity,
      u:
        normalizeUnit(item.unit) ||
        (doc.type === "invoice" ? billing : guessSheetUnit(item.quantity, rolls)),
      supplier,
      allocation: "",
      link: open.length === 1 ? open[0].id : "",
      rolls,
      receiptMode: date && date < openingDate(inv) ? "recorded" : "receive",
    };
  });
}

/* ---------- Select options for the review table ---------- */

export function mapOptions(inv: Inventory, type: SwipeKind): Option[] {
  if (type === "invoice") {
    return [
      ["", "Select mapping"],
      ...productOptions(inv),
      ["SCRAP:Clear", "Clear PET scrap"],
      ["SCRAP:Amber", "Amber PET scrap"],
    ];
  }
  return [
    ["", "Select sheet / material"],
    ...materialOptions(inv),
    ...(type === "purchase"
      ? inv.packaging.map((x): Option => [`PACK:${x.id}`, `${x.name} (packaging)`])
      : []),
  ];
}

export function lineAllocationOptions(inv: Inventory, line: SwipeLine): Option[] {
  const p = findProduct(inv, line.mapped);
  return p ? allocationOptions(inv, p) : [["", "Not applicable"]];
}

export const newPoLinkOptions = (inv: Inventory, line: SwipeLine): Option[] => [
  ["", "Create new incoming PO"],
  ...inv.po
    .filter((o) => o.key === line.mapped && o.supplier === line.supplier && !o.swipeHash)
    .map((o): Option => [o.id, `Link ${o.id} (${kg(o.qty)})`]),
];

export const receiptLinkOptions = (inv: Inventory, line: SwipeLine): Option[] => [
  ["", "Choose PO if applicable"],
  ...openPOs(inv, line).map((o): Option => [o.id, `Link ${o.id} · ${kg(poLeft(o))} pending`]),
  ["DIRECT", "Separate receipt · keep PO open"],
];

/* ---------- Applying a reviewed document ---------- */

type ReadyLine = SwipeLine & { qty: number };
const isPackaging = (line: SwipeLine) => line.mapped.startsWith("PACK:");
const isScrap = (line: SwipeLine) => line.mapped.startsWith("SCRAP:");
const wholeRolls = (rolls: number | null): rolls is number =>
  rolls !== null && Number.isInteger(rolls) && rolls > 0;

/** Validates the selected lines and lists anything the user must explicitly confirm. */
export function prepareSwipe(inv: Inventory, doc: SwipeDocument, lines: SwipeLine[]) {
  const chosen = lines.filter((l) => l.apply && !alreadyApplied(inv, doc.hash, l.index)) as ReadyLine[];
  if (!chosen.length) throw Error("Select at least one unapplied line.");

  for (const l of chosen) {
    if (!l.mapped || l.qty === null || !Number.isFinite(l.qty) || l.qty <= 0 || !l.u) {
      throw Error("Confirm every selected mapping, quantity and unit.");
    }
    if (doc.type === "purchase_order" && (l.u !== "kg" || !l.supplier)) {
      throw Error("Roll purchase orders must be in kg with a supplier selected.");
    }
    if (doc.type === "invoice" && isScrap(l) && l.u !== "kg") {
      throw Error("Scrap sales must be in kg.");
    }
    if (doc.type === "purchase") {
      if (!l.supplier) throw Error("Confirm supplier.");
      if (!isPackaging(l)) {
        if (l.u !== "kg" || !inv.raw[l.mapped]) throw Error("Roll receipts require a sheet and kilograms.");
        if (l.receiptMode === "receive" && !wholeRolls(l.rolls)) {
          throw Error(`Enter the actual number of rolls received for ${l.name}. Do not estimate from kg.`);
        }
      }
    }
  }

  const confirmations: string[] = [];
  if (doc.type === "purchase") {
    const received = chosen.filter((l) => l.receiptMode === "receive");
    const exceeds = received.some((l) => {
      if (!l.link || l.link === "DIRECT") return false;
      const po = inv.po.find((o) => o.id === l.link);
      return l.qty > (po ? poLeft(po) : 0) + 1e-6;
    });
    if (exceeds) {
      confirmations.push(
        "A receipt exceeds the selected PO balance. Record the actual delivery and close the PO with an over-receipt?",
      );
    }
    if (received.some((l) => l.link === "DIRECT" && openPOs(inv, l).length)) {
      confirmations.push(
        "You selected a separate delivery. The matching open PO will remain incoming. Continue?",
      );
    }
  }
  const date = isoDate(doc.date);
  if (doc.type === "invoice" && date && date < openingDate(inv)) {
    confirmations.push(
      `This invoice is dated ${doc.date}, before the opening stock was taken. If those goods had already left, importing it deducts them twice. Deduct them anyway?`,
    );
  }
  confirmations.push(
    `Apply ${chosen.length} reviewed line(s) from ${doc.serial || doc.hash} to your inventory?`,
  );
  return { chosen, confirmations };
}

function applyPurchaseOrder(d: Inventory, doc: SwipeDocument, l: ReadyLine, eta: string, date: string) {
  const ref = doc.serial || doc.hash;
  const sameOrder = (o: PurchaseOrder) =>
    !o.swipeHash && o.key === l.mapped && o.supplier === l.supplier && Math.abs(o.qty - l.qty) <= 0.0001;

  if (l.link) {
    const po = d.po.find((o) => o.id === l.link);
    if (!po || !sameOrder(po)) {
      throw Error("Existing PO must match supplier, sheet and ordered quantity exactly.");
    }
    po.swipeHash = doc.hash;
    po.swipeIndex = l.index;
    po.eta = eta || po.eta;
    po.note = `${po.note || ""} · Swipe ${doc.serial}`;
  } else {
    if (d.po.some((o) => sameOrder(o) && poLeft(o) > 0)) {
      throw Error("A matching manual PO exists. Link it instead of duplicating incoming stock.");
    }
    d.po.push({
      id: shortId("PO"),
      supplier: l.supplier,
      key: l.mapped,
      qty: l.qty,
      received: 0,
      eta,
      note: `Swipe ${ref}`,
      swipeHash: doc.hash,
      swipeIndex: l.index,
    });
  }
  log(d, "Swipe purchase order", materialName(l.mapped), `${l.supplier} · ${kg(l.qty)} · ${ref}`, { date });
}

function applyReceipt(d: Inventory, doc: SwipeDocument, l: ReadyLine, date: string) {
  const ref = doc.serial || doc.hash;
  const key = l.mapped;
  const record = { date, ref, key, supplier: l.supplier, swipeHash: doc.hash, qty: l.qty };

  if (l.receiptMode === "recorded") {
    log(
      d,
      "Swipe purchase already counted",
      l.name,
      `${l.supplier} · ${fmt(l.qty)} ${l.u} · ${ref} · no stock change`,
      record,
    );
    return;
  }

  const references = [ref, doc.reference].filter(Boolean).map(textNorm);
  const enteredManually = d.history.some(
    (h) =>
      h.type === "Receipt" &&
      h.key === key &&
      h.supplier === l.supplier &&
      !h.swipeHash &&
      references.includes(textNorm(h.ref)),
  );
  if (enteredManually) {
    throw Error("This supplier invoice is already in the receipt register. Mark it already counted.");
  }

  if (isPackaging(l)) {
    const item = d.packaging.find((x) => x.id === key.slice(5));
    if (!item || normalizeUnit(item.unit) !== l.u) {
      throw Error("Packaging stock unit does not match the invoice. Correct the unit or mapping.");
    }
    changePackaging(d, item.id, l.qty);
    log(d, "Packaging receipt", item.name, `${l.supplier} · ${fmt(l.qty)} ${l.u} · ${ref}`, record);
    return;
  }

  if (!d.raw[key] || l.u !== "kg" || !wholeRolls(l.rolls)) {
    throw Error("Confirm sheet, kg and actual roll count.");
  }
  if (l.link && l.link !== "DIRECT") {
    const po = openPOs(d, l).find((o) => o.id === l.link);
    if (!po) throw Error("Receipt does not match an outstanding linked PO.");
    po.received = round(po.received + l.qty);
    po.receivedRolls = (po.receivedRolls || 0) + l.rolls;
  } else if (l.link !== "DIRECT" && openPOs(d, l).length) {
    throw Error(
      "An outstanding PO matches this sheet and supplier. Link the receipt, or explicitly select separate receipt if it belongs to another order.",
    );
  }
  changeRawKg(d, key, l.qty);
  changeRollCount(d.raw[key], l.rolls);
  log(
    d,
    "Receipt",
    materialName(key),
    `${l.supplier} · ${kg(l.qty)} · ${fmt(l.rolls, 0)} rolls · ${ref}${l.link ? ` · ${l.link}` : ""}`,
    { ...record, rolls: l.rolls, po: l.link },
  );
}

function applyScrapSale(d: Inventory, doc: SwipeDocument, l: ReadyLine, date: string) {
  const colour = l.mapped.split(":")[1];
  const entry = d.scrap[colour];
  if (d.history.some((h) => h.type === "Scrap sale" && h.ref === doc.serial && h.colour === colour && !h.swipeHash)) {
    throw Error("A manual scrap invoice already exists.");
  }
  if (!entry) throw Error("Invalid scrap colour.");
  if (entry.kg !== null && entry.kg < l.qty) throw Error("Scrap stock insufficient. Reconcile first.");
  changeScrap(d, colour, -l.qty);
  log(d, "Scrap sale", colour, `${kg(l.qty)} · ${doc.serial || doc.hash}`, {
    date,
    ref: doc.serial,
    colour,
    swipeHash: doc.hash,
    qty: l.qty,
  });
  return { colour, qty: l.qty };
}

function applyDispatch(d: Inventory, doc: SwipeDocument, l: ReadyLine, date: string) {
  const p = findProduct(d, l.mapped);
  if (!p) throw Error("Select a valid product.");
  const customer = partyCustomer(d, doc.party);
  if (customer && p.customer !== customer) throw Error(`Product/customer mismatch: ${p.name}`);

  const unit = billingUnit(p);
  let qty = l.u === "rolls" || !l.u ? null : toBilling(p, l.qty, l.u);
  if (qty === null || qty <= 0) throw Error(`Missing conversion for ${p.name}`);
  if (unit === "pcs") {
    if (l.u === "pcs" && !Number.isInteger(qty)) throw Error("Pieces must be whole numbers.");
    qty = Math.round(qty);
  }
  if (d.history.some((h) => h.type === "Dispatch" && h.ref === doc.serial && h.product === p.id && !h.swipeHash)) {
    throw Error("A manual dispatch for this invoice/product already exists.");
  }

  const stock = d.fg[p.id];
  let reservedQty = stock.reserved;
  const order = d.orders.find((o) => o.id === l.allocation);
  if (order && (order.product !== p.id || orderLeft(order) < qty)) {
    throw Error("Invoice line exceeds selected order.");
  }
  if (l.allocation === "reserved") {
    if (reservedQty < qty) throw Error("Earlier reserved stock insufficient.");
    reservedQty -= qty;
  } else if (stock.qty - reservedQty < qty) {
    throw Error(
      `Not enough ${p.name} in finished stock: ${fmt(qty)} ${unit} invoiced, ${fmt(stock.qty - reservedQty)} free. Record the packing or update the stock.`,
    );
  }
  setFinished(d, p, stock.qty - qty, reservedQty);
  if (order) order.delivered = round(order.delivered + qty);
  log(d, "Dispatch", productName(p), `${fmt(qty)} ${unit} · Swipe ${doc.serial || doc.hash}`, {
    date,
    ref: doc.serial,
    product: p.id,
    swipeHash: doc.hash,
    qty,
    unit,
  });
  // Remember a product the app could not work out itself, for the next invoice.
  if (guessProduct(d, doc.party, l) !== p.id) d.swipeMap[mapKey(doc.party, l.name)] = p.id;
  return { product: p.id, qty, order: order?.id, fromReserved: l.allocation === "reserved" };
}

export function recordImport(
  d: Inventory,
  doc: SwipeDocument,
  line: SwipeItem,
  note = "",
  effect?: SwipeImport["effect"],
) {
  d.swipeImports.push({
    hash: doc.hash,
    index: line.index,
    serial: doc.serial || doc.hash,
    type: doc.type,
    date: today(),
    item: line.name + note,
    at: new Date().toISOString(),
    amount: doc.amount,
    signature: documentSignature(doc),
    effect,
  });
}

export function applySwipe(d: Inventory, doc: SwipeDocument, chosen: ReadyLine[], eta: string) {
  const date = isoDate(doc.date) || today();
  for (const l of chosen) {
    if (alreadyApplied(d, doc.hash, l.index)) throw Error("A selected line has already been applied.");
    let effect: SwipeImport["effect"];
    if (doc.type === "purchase_order") applyPurchaseOrder(d, doc, l, eta, date);
    else if (doc.type === "purchase") applyReceipt(d, doc, l, date);
    else if (isScrap(l)) effect = applyScrapSale(d, doc, l, date);
    else effect = applyDispatch(d, doc, l, date);

    const counted = doc.type === "purchase" && l.receiptMode === "recorded";
    recordImport(d, doc, l, counted ? " · already counted" : "", effect);
  }

  const waiting = d.swipeInbox.find((x) => x.doc.hash === doc.hash);
  if (!waiting) return;
  if (draftLines(d, doc).every((l) => alreadyApplied(d, doc.hash, l.index))) {
    d.swipeInbox = d.swipeInbox.filter((x) => x !== waiting);
  } else {
    waiting.kind = "partial";
    waiting.reason = "Some lines have not been applied yet.";
  }
}
