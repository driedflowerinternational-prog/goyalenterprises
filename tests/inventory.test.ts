import { expect, test } from "vitest";
import { cancelForming, removeOrder, removePurchaseOrder, replaceInventory, startFresh } from "@/lib/corrections";
import { applyDaily, prepareDaily, type DailyInput } from "@/lib/daily";
import { upgradeInventory } from "@/lib/domain";
import { parseDailyText } from "@/lib/parser";
import { materialPlan } from "@/lib/planning";
import { seed } from "@/lib/seed";
import { applyStockCount, countField } from "@/lib/stock-count";
import type { DailyType, Inventory } from "@/lib/types";

const DONUT = "Amber|515|185";
const stocked = () => {
  const inv = seed();
  inv.raw[DONUT] = { kg: 2000, delta: 0, rolls: 60, rollDelta: 0 };
  return inv;
};
function record(inv: Inventory, type: DailyType, text: string) {
  const { rows } = parseDailyText(inv.products, text, type);
  const input: DailyInput = {
    type, rows, machine: "M1", date: "2026-12-27", lot: "", fingerprint: "",
    reserve: false, carton: "", cartonsUsed: "",
  };
  applyDaily(inv, input, prepareDaily(inv, input));
}

test("forming deducts rolls once; packaging adds finished stock without touching rolls", () => {
  const inv = stocked();
  record(inv, "roll", "Raja Donut\nR1 40 kg\nR2 38 kg");
  expect(inv.raw[DONUT]).toMatchObject({ kg: 1922, rolls: 58 });
  expect(inv.wip["R-DON"]).toBe(78);
  record(inv, "pack", "Ramesh - Raja Donut 3 cartons");
  expect(inv.raw[DONUT]).toMatchObject({ kg: 1922, rolls: 58 });
  expect(inv.fg["R-DON"].qty).toBe(48);
  expect(inv.wip["R-DON"]).toBeCloseTo(78 - 48 / 0.765, 5);
  expect(() => record(inv, "roll", "Raja Donut\nR1 40 kg")).toThrow("Duplicate roll number");
});

test("cancelling a forming page exactly reverses it, unless it was packed", () => {
  const inv = stocked();
  record(inv, "roll", "Raja Donut\nR1 40 kg\nR2 38 kg");
  const packed = structuredClone(inv);
  cancelForming(inv, inv.daily[0].id);
  expect(inv.raw).toEqual(stocked().raw);
  expect(inv.wip["R-DON"]).toBe(0);
  record(inv, "roll", "Raja Donut\nR1 40 kg"); // roll number is usable again
  record(packed, "pack", "Raja Donut 3 cartons");
  expect(() => cancelForming(packed, packed.daily[0].id)).toThrow("already been packed");
});

test("stock count changes only edited figures and keeps blanks unknown", () => {
  const inv = seed();
  const before = structuredClone(inv);
  applyStockCount(
    inv,
    {
      [countField("raw", DONUT, "rolls")]: "72",
      [countField("raw", DONUT, "kg")]: "",
      [countField("fg", "R-DON", "qty")]: "320",
      [countField("scrap", "Clear", "kg")]: "150",
      [countField("pack", "PK-TAPE", "qty")]: "36",
    },
    "",
  );
  expect(inv.raw[DONUT]).toMatchObject({ kg: null, rolls: 72 });
  expect(inv.fg["R-DON"]).toEqual({ qty: 320, reserved: 0 });
  expect(inv.scrap.Clear).toEqual({ kg: 150, delta: 0, rate: 45 });
  expect(inv.packaging[1].qty).toBe(36);
  expect(inv.history.length).toBe(before.history.length + 4);
  expect({ ...inv.raw, [DONUT]: 0 }).toEqual({ ...before.raw, [DONUT]: 0 });
});

test("stock count rejects impossible figures", () => {
  const count = (key: string, value: string) => () => applyStockCount(seed(), { [key]: value }, "");
  expect(count(countField("raw", DONUT, "rolls"), "1.5")).toThrow("whole number");
  expect(count(countField("raw", DONUT, "kg"), "-1")).toThrow("valid quantity");
  expect(count(countField("fg", "A-TOP", "qty"), "10")).toThrow("Reserved stock is more");
  expect(count(countField("fg", "R-DON", "qty"), "")).toThrow("Enter 0");
  expect(() => applyStockCount(seed(), {}, "")).toThrow("Nothing has been changed");
});

test("orders with movements cannot be removed", () => {
  const inv = seed();
  inv.orders[0].delivered = 1;
  inv.po[0].received = 1;
  expect(() => removeOrder(inv, "CO-001")).toThrow("dispatches");
  expect(() => removePurchaseOrder(inv, "PO-001")).toThrow("receipts");
  removeOrder(inv, "CO-002");
  removePurchaseOrder(inv, "PO-002");
  expect(inv.orders.map((o) => o.id)).toEqual(["CO-001", "CO-003", "CO-004"]);
  expect(inv.po.map((o) => o.id)).toEqual(["PO-001"]);
});

test("a v6 backup without newer sections restores cleanly", () => {
  const { suppliers: _, ...old } = stocked();
  const inv = seed();
  replaceInventory(inv, old);
  expect(upgradeInventory(inv)).toEqual(stocked());
});

test("carton demand without carton packing is reported, not ignored", () => {
  const inv = seed();
  inv.demand = [{ product: "T-CUP", low: 5, high: 5, unit: "boxes", note: "" }];
  expect(materialPlan(inv).partial.join()).toContain("PVC Tray Cupcake");
});

test("starting fresh clears trial data but keeps the set-up", () => {
  const inv = stocked();
  record(inv, "roll", "Raja Donut\nR1 40 kg");
  inv.orders[0].delivered = 5;
  const kept = structuredClone(inv);
  startFresh(inv, { openingDate: "2027-01-05", keepOrders: false });
  upgradeInventory(inv);
  expect(inv.raw[DONUT]).toEqual({ kg: null, delta: 0, rolls: null, rollDelta: 0 });
  expect([inv.daily, inv.orders, inv.po, inv.demand, inv.swipeImports]).toEqual([[], [], [], [], []]);
  expect(inv.fg["A-TOP"]).toEqual({ qty: 0, reserved: 0 });
  expect(inv.history).toHaveLength(1);
  expect(inv.products).toEqual(kept.products);
  expect(inv.settings.openingDate).toBe("2027-01-05");
  startFresh(kept, { openingDate: "2027-01-05", keepOrders: true });
  expect([kept.orders.length, kept.orders[0].delivered, kept.po.length]).toEqual([4, 0, 2]);
});
