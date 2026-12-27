import {
  changeRawKg,
  changeRollCount,
  findProduct,
  fmt,
  kg,
  log,
  materialKey,
  materialName,
  poItemLabel,
  productName,
  round,
} from "./domain";
import type { Inventory } from "./types";

export function removeOrder(d: Inventory, id: string) {
  const order = d.orders.find((o) => o.id === id);
  if (!order) throw Error("Order not found.");
  if (order.delivered > 0) throw Error("This order already has dispatches, so it cannot be removed.");
  d.orders = d.orders.filter((o) => o !== order);
  log(d, "Customer order removed", productName(findProduct(d, order.product)), `${order.id} · ${fmt(order.qty)}`);
}

export function removePurchaseOrder(d: Inventory, id: string) {
  const po = d.po.find((o) => o.id === id);
  if (!po) throw Error("Purchase order not found.");
  if (po.received > 0) throw Error("This purchase order already has receipts, so it cannot be removed.");
  d.po = d.po.filter((o) => o !== po);
  // Let the same Swipe document be imported again.
  d.swipeImports = d.swipeImports.filter((x) => x.hash !== po.swipeHash || x.index !== po.swipeIndex);
  log(
    d,
    "Purchase order removed",
    `${poItemLabel(d, po)} · ${materialName(po.key)}`,
    `${po.id} · ${po.supplier} · ${kg(po.qty)}`,
  );
}

export function removeDemand(d: Inventory, index: number) {
  const [demand] = d.demand.splice(index, 1);
  if (!demand) throw Error("Demand not found.");
  log(d, "Demand removed", productName(findProduct(d, demand.product)), demand.note);
}

export function removePackagingItem(d: Inventory, id: string) {
  const item = d.packaging.find((x) => x.id === id);
  if (!item) throw Error("Packaging item not found.");
  d.packaging = d.packaging.filter((x) => x !== item);
  log(d, "Packaging item removed", item.name, `${item.qty === null ? "Unknown" : fmt(item.qty)} ${item.unit}`);
}

/** Reverses a wrongly recorded forming page: rolls return to stock and leave processed material. */
export function cancelForming(d: Inventory, id: string) {
  const batch = d.daily.find((b) => b.id === id && b.type === "roll");
  if (!batch) throw Error("Forming entry not found.");
  let weight = 0;
  for (const row of batch.rows) {
    const product = findProduct(d, row.product);
    const key = row.key || materialKey(product);
    if (!key) throw Error("The sheet for this entry is no longer known.");
    const processed = round((d.wip[row.product] || 0) - row.qty);
    if (processed < 0) {
      throw Error(
        `${productName(product)} from this page has already been packed. Correct the stock with a stock count instead.`,
      );
    }
    d.wip[row.product] = processed;
    changeRawKg(d, key, row.qty);
    changeRollCount(d.raw[key], 1);
    weight += row.qty;
  }
  d.daily = d.daily.filter((b) => b !== batch);
  const products = new Set(batch.rows.map((r) => productName(findProduct(d, r.product))));
  log(
    d,
    "Forming entry cancelled",
    [...products].join("; "),
    `${batch.machine || "Unassigned"} · ${batch.date} · ${batch.rows.length} rolls · ${kg(weight)} returned to stock`,
  );
}

/** Replaces everything, e.g. from a backup. commit() fills in any sections an old one lacks. */
export function replaceInventory(d: Inventory, source: object) {
  for (const key of Object.keys(d)) delete (d as any)[key];
  Object.assign(d, structuredClone(source));
}

export interface FreshStart {
  openingDate: string;
  keepOrders: boolean;
}

/**
 * Clears trial data before going live. Products, sheets, suppliers and packaging items stay;
 * balances become unknown (finished goods zero) until the opening stock count is entered.
 */
export function startFresh(d: Inventory, { openingDate, keepOrders }: FreshStart) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(openingDate)) throw Error("Choose the go-live date.");
  for (const key of Object.keys(d.raw)) d.raw[key] = { kg: null, delta: 0, rolls: null, rollDelta: 0 };
  for (const id of Object.keys(d.fg)) d.fg[id] = { qty: 0, reserved: 0 };
  for (const id of Object.keys(d.wip)) d.wip[id] = 0;
  for (const entry of Object.values(d.scrap)) Object.assign(entry, { kg: null, delta: 0 });
  for (const item of d.packaging) Object.assign(item, { qty: null, delta: 0 });
  if (keepOrders) {
    for (const o of d.orders) o.delivered = 0;
    for (const o of d.po) Object.assign(o, { received: 0, receivedRolls: 0 });
  } else {
    d.orders = [];
    d.po = [];
    d.demand = [];
  }
  // A kept order must not be importable from Swipe a second time.
  const kept = new Set(d.po.filter((o) => o.swipeHash).map((o) => `${o.swipeHash}|${o.swipeIndex}`));
  d.swipeImports = d.swipeImports.filter((x) => kept.has(`${x.hash}|${x.index}`));
  d.swipeInbox = [];
  d.daily = [];
  d.history = [];
  d.settings.openingDate = openingDate;
  log(d, "Fresh start", "Trial data cleared", `Go-live date ${openingDate}`);
}
