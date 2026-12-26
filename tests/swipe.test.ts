import { expect, test } from "vitest";
import { applySwipe, draftLines, prepareSwipe, type SwipeDocument } from "@/lib/swipe";
import { seed } from "@/lib/seed";

const doc = (patch: Partial<SwipeDocument>, items: [name: string, qty: number, unit: string, description?: string][]) =>
  ({
    hash: "h", serial: "P-1", date: "27-12-2026", due: "", party: "Supplier", type: "purchase", reference: "",
    ...patch,
    items: items.map(([name, quantity, unit, description = ""], index) => ({
      index, id: "", name, quantity, unit, description, customColumns: [],
    })),
  }) as SwipeDocument;

test("one billed line listing two sheet sizes becomes two lines", () => {
  const inv = seed();
  const purchase = doc({}, [
    ["PET SHEET", 2749.86, "KGS", "570mm x 175mic - 36 Rolls - 1295.96 Kgs\n600mm x 260mic - 38 Rolls - 1453.90 Kgs"],
  ]);
  const lines = draftLines(inv, purchase);
  expect(lines.map((l) => [l.mapped, l.qty, l.rolls, l.u])).toEqual([
    ["Clear|570|175", 1295.96, 36, "kg"],
    ["Amber|600|260", 1453.9, 38, "kg"],
  ]);
  applySwipe(inv, purchase, prepareSwipe(inv, purchase, lines).chosen, "");
  expect(inv.raw["Clear|570|175"]).toMatchObject({ kg: 1295.96, rolls: 36 });
  expect(inv.raw["Amber|600|260"]).toMatchObject({ kg: 5950.9, rolls: 158 });
  expect(() => prepareSwipe(inv, purchase, lines)).toThrow("at least one unapplied");
});

test("lines are not split when the listed weights do not add up", () => {
  const text = "570mm x 175mic - 36 Rolls - 100 Kgs\n600mm x 260mic - 38 Rolls - 100 Kgs";
  expect(draftLines(seed(), doc({}, [["PET SHEET", 900, "KGS", text]]))).toHaveLength(1);
});

test("an unknown unit is read as kg only when the roll weight is believable", () => {
  const lines = draftLines(seed(), doc({}, [
    ["PET SHEET (SIZE: 510MM X 185 MICRON (35 ROLLS))", 980.37, "OTH"],
    ["PET SHEET (SIZE: 515 MM X 185 MICRON (17 ROLLS))", 47.36, "OTH"],
  ]));
  expect(lines.map((l) => [l.mapped, l.u])).toEqual([["Amber|510|185", "kg"], ["Amber|515|185", ""]]);
});

test("a sheet made in two colours is left for the user to choose", () => {
  const [line] = draftLines(seed(), doc({}, [["PET SHEET", 1573.72, "KGS", "560mm x 150mic - 40 Rolls"]]));
  expect(line.mapped).toBe("");
});

test("old sales invoices need an extra confirmation", () => {
  const inv = seed();
  const count = (date: string) => {
    const invoice = doc({ type: "invoice", party: "RAJA UDYOG PRIVATE LTD.", date }, [["DONUT", 10, "KGS"]]);
    return prepareSwipe(inv, invoice, draftLines(inv, invoice)).confirmations.length;
  };
  expect([count("24-12-2026"), count("27-12-2026")]).toEqual([2, 1]);
});

test("real product wording from invoices is matched", () => {
  const map = (party: string, name: string) =>
    draftLines(seed(), doc({ type: "invoice", party }, [[name, 1, "PCS"]]))[0].mapped;
  const tek = "TEKFOODS INTERNATIONAL PRIVATE LIMITED";
  expect(map(tek, "PVC TRAY SLICE CAKE 35G (10)")).toBe("T-S10");
  expect(map(tek, "PVC TRAY SLICE CAKE (30)")).toBe("T-S30");
  expect(map("RAJA UDYOG PRIVATE LTD.", "SLICE CAKE PVC TRAY")).toBe("R-SLI");
  expect(map("ANMOL INDUSTRIES LIMITED", "PET-Tray Bar Cake 30 g")).toBe(""); // colour not stated
  const [sheet] = draftLines(seed(), doc({}, [["PET SHEET", 1534.88, "KGS", "600mm x 260mic - 42 Rolls"]]));
  expect(sheet).toMatchObject({ mapped: "Amber|600|260", rolls: 42 });
});
