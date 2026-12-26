import {
  billingToKg,
  customerName,
  findProduct,
  fmt,
  freeStock,
  grossKg,
  incomingKg,
  materialKey,
  orderLeft,
  productName,
  RAJA_DONUT_KEY,
  rawEntry,
  toBilling,
  toKg,
} from "./domain";
import type { Inventory, Product, Unit } from "./types";

export interface PlannedPurchase {
  key: string;
  target: number;
  netTarget: number | null;
}

export function rollAlert(inv: Inventory) {
  const { rolls } = rawEntry(inv, RAJA_DONUT_KEY);
  if (rolls == null) {
    return {
      level: "warn",
      title: "Raja Donut: roll count unknown",
      detail: "Confirm the physical roll count to activate the 55-roll alert.",
    };
  }
  const count = fmt(rolls, 0);
  if (rolls <= 50) {
    return {
      level: "critical",
      title: "Raja Donut: reorder alert",
      detail: `${count} rolls remain · threshold 55 rolls (critical at 50)`,
    };
  }
  if (rolls <= 55) {
    return {
      level: "warn",
      title: "Raja Donut: low roll stock",
      detail: `${count} rolls remain · reorder threshold 55`,
    };
  }
  return {
    level: "good",
    title: "Raja Donut: roll stock healthy",
    detail: `${count} rolls on hand · alert at 55`,
  };
}

/** Net sheet requirement from confirmed orders and monthly demand, per specification. */
export function materialPlan(inv: Inventory) {
  const grouped: Record<string, { key: string; required: number; products: string[] }> = {};
  const partial: string[] = [];

  for (const p of inv.products) {
    const firm = inv.orders
      .filter((o) => o.product === p.id)
      .reduce((sum, o) => sum + orderLeft(o), 0);
    let monthly = 0;
    for (const d of inv.demand) {
      if (d.product !== p.id || d.high == null) continue;
      const high = toBilling(p, d.high, d.unit);
      if (high == null) partial.push(productName(p));
      else monthly += high;
    }
    if (!firm && !monthly) continue;

    // Firm orders are treated as part of monthly demand, so take the larger, not the sum.
    const pieces = Math.max(0, Math.max(firm, monthly) - freeStock(inv, p));
    const weight = billingToKg(p, pieces);
    const key = materialKey(p);
    const gross = weight === null ? null : grossKg(p, weight);
    if (gross === null || !key) {
      partial.push(productName(p));
      continue;
    }
    const row = (grouped[key] ??= { key, required: 0, products: [] });
    row.required += Math.max(0, gross - (inv.wip[p.id] || 0));
    row.products.push(`${p.name} (${customerName(p)})`);
  }

  const increment = Math.max(1, Number(inv.settings.round) || 500);
  const buffer = Math.max(0, Number(inv.settings.buffer) || 0);
  const rows = Object.values(grouped).map((row) => {
    const stock = rawEntry(inv, row.key).kg;
    const incoming = incomingKg(inv, row.key);
    const shortage =
      stock === null ? null : Math.max(0, row.required * (1 + buffer / 100) - Math.max(0, stock));
    const afterIncoming = shortage === null ? null : Math.max(0, shortage - incoming);
    const target =
      afterIncoming === null ? null : Math.ceil(afterIncoming / increment - 1e-10) * increment;
    return { ...row, stock, incoming, shortage, afterIncoming, target };
  });
  rows.sort((a, b) => (b.target ?? -1) - (a.target ?? -1));
  return { rows, partial };
}

/** Gross sheet requirement of open customer orders only, before finished-stock allocation. */
export function orderRequirements(inv: Inventory) {
  const grouped: Record<string, number> = {};
  for (const o of inv.orders) {
    const p = findProduct(inv, o.product);
    const key = materialKey(p);
    if (!p || !key || orderLeft(o) <= 0) continue;
    const weight = billingToKg(p, orderLeft(o));
    const gross = weight === null ? null : grossKg(p, weight);
    if (gross !== null) grouped[key] = (grouped[key] || 0) + gross;
  }
  return Object.entries(grouped).map(([key, required]) => {
    const stock = rawEntry(inv, key).kg;
    const incoming = incomingKg(inv, key);
    const net = stock === null ? null : Math.max(0, required - stock - incoming);
    return { key, required, stock, incoming, net };
  });
}

export function calculatePurchase(
  inv: Inventory,
  p: Product | undefined,
  qty: number | null,
  unit: Unit,
  waste: number | null,
  buffer: number | null,
  increment: number | null,
) {
  const output = !p || qty == null ? null : toKg(p, qty, unit);
  if (
    output == null || output < 0 ||
    waste == null || waste < 0 || waste >= 100 ||
    buffer == null || buffer < 0 ||
    increment == null || increment <= 0
  ) {
    return null;
  }
  const gross = output / (1 - waste / 100);
  const key = materialKey(p);
  const stock = key ? rawEntry(inv, key).kg : null;
  const incoming = key ? incomingKg(inv, key) : 0;
  const buffered = gross * (1 + buffer / 100);
  const roundUp = (value: number) => Math.ceil(value / increment - 1e-10) * increment;
  return {
    key,
    output,
    gross,
    stock,
    incoming,
    target: roundUp(buffered),
    netTarget: stock === null ? null : Math.max(0, roundUp(buffered - stock - incoming)),
  };
}
