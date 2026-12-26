import { materialKey, upgradeInventory } from "./domain";
import type { CustomerOrder, FinishedEntry, Inventory, Product, RawEntry } from "./types";

const p = (
  id: string,
  customer: string,
  name: string,
  colour: string,
  grams: number | null,
  width: number | null,
  micron: number | null,
  waste: number | null,
  boxKg: number | null,
  boxPcs: number | null,
): Product => ({ id, customer, name, colour, grams, width, micron, waste, boxKg, boxPcs });

const products: Product[] = [
  p("A-DON", "anmol", "Donut", "Amber", 2.8, 600, 260, 22.5, null, null),
  p("A-BCA", "anmol", "Bar Cake", "Amber", 1, 560, 150, 27.5, 16, 16000),
  p("A-BCC", "anmol", "Bar Cake", "Clear", 1, 560, 150, 27.5, 16, 16000),
  p("A-TOP", "anmol", "Top Magic 50g", "Clear", 2.1, 570, 175, 21, 15, 7143),
  p("A-COO", "anmol", "144g Premium Cookie", "Clear", 3.6, 545, 195, 21, null, null),
  p("T-CUP", "tek", "PVC Tray Cupcake", "Clear", 0.75, 575, 150, 26.5, null, null),
  p("T-S30", "tek", "Slice Cake (30)", "Clear", 3.2, 585, 200, 21.5, null, null),
  p("T-S10", "tek", "Slice Cake (10)", "Clear", 1.3, 570, 160, 24.5, null, null),
  p("R-DON", "raja", "Donut", "Amber", 1.9, 515, 185, 23.5, 16, 8535),
  p("R-MUF", "raja", "Muffin", "Amber", 2, 565, 280, 23.5, 15, 7500),
  p("R-CHO", "raja", "Choco Love", "Amber", 5.4, 550, 280, 20.5, 15, 2775),
  p("R-CUP", "raja", "Cupcake", "Clear", 0.95, 580, 170, 26.5, 16, 16700),
  p("R-SLI", "raja", "Slice Cake", "Clear", 1.5, 580, 185, 26, 17, 11250),
  p("R-SWI", "raja", "Swiss Roll", "Clear", 1.5, 520, 185, 25, 17, 11260),
  p("R-CRE", "raja", "Cream Roll", "Clear", 3.4, 525, 260, 22, 17, 5090),
  p("R-COO", "raja", "Cookies", "Clear", 4.8, 580, 185, 22, 15, 3120),
  p("R-LOA", "raja", "Cream Loaf", "Clear", 3.8, null, null, null, 17, 4470),
  p("R-VIT", "raja", "Vita Marie", "Clear", 5, 520, 200, null, 14.2, 2840),
  p("R-BIG", "raja", "Big B", "Clear", null, 525, 230, null, null, null),
];

/** Opening data for a brand-new database. */
export function seed(): Inventory {
  const raw: Record<string, RawEntry> = {};
  const fg: Record<string, FinishedEntry> = {};
  for (const product of products) {
    const key = materialKey(product);
    if (key) raw[key] = { kg: 0, delta: 0, rolls: null };
    fg[product.id] = { qty: 0, reserved: 0 };
  }
  raw["Amber|600|260"] = { kg: 4497, delta: 0, rolls: 120 };
  raw["Clear|575|150"] = { kg: null, delta: 0, rolls: null };
  raw["Clear|560|150"] = { kg: null, delta: 0, rolls: null };
  raw["Amber|510|185"] = { kg: 0, delta: 0, rolls: null };
  fg["A-TOP"] = { qty: 392865, reserved: 392865 };
  fg["A-BCC"] = { qty: 464000, reserved: 464000 };

  const order = (id: string, product: string, qty: number): CustomerOrder => ({
    id,
    product,
    qty,
    delivered: 0,
    due: "2027-01-25",
    note: "Delivery window 20–25 Jan 2027",
  });
  const eta = { received: 0, eta: "2026-12-30", note: "Tentative 2,000–3,000 kg on 29–30 Dec" };

  return upgradeInventory({
    schema: 1,
    products: structuredClone(products),
    raw,
    fg,
    scrap: {
      Amber: { kg: null, delta: 0, rate: 47 },
      Clear: { kg: null, delta: 0, rate: 45 },
    },
    orders: [
      order("CO-001", "A-BCC", 3000000),
      order("CO-002", "A-BCA", 1500000),
      order("CO-003", "A-TOP", 500000),
      order("CO-004", "A-COO", 200000),
    ],
    po: [
      { id: "PO-001", supplier: "Arunil Polymers", key: "Amber|515|185", qty: 6000, ...eta },
      { id: "PO-002", supplier: "Renovar", key: "Amber|515|185", qty: 4000, ...eta },
    ],
    demand: [
      { product: "R-DON", low: null, high: null, unit: "kg", note: "As much as possible" },
      { product: "R-CUP", low: 100, high: 100, unit: "boxes", note: "Verbal monthly demand" },
      { product: "R-CRE", low: 40, high: 50, unit: "boxes", note: "Verbal monthly demand" },
      { product: "R-SWI", low: 40, high: 40, unit: "boxes", note: "Verbal monthly demand" },
      { product: "R-SLI", low: 40, high: 40, unit: "boxes", note: "Verbal monthly demand" },
      { product: "T-CUP", low: 2000000, high: 2000000, unit: "pcs", note: "10 lakh twice monthly" },
      { product: "T-S30", low: 300000, high: 300000, unit: "pcs", note: "Tentative" },
      { product: "T-S10", low: 500000, high: 500000, unit: "pcs", note: "Tentative" },
    ],
    history: [
      {
        date: "2026-12-25",
        type: "Opening stock",
        item: "Anmol Donut",
        detail:
          "42 rolls / 1,534 kg + 78 rolls / 2,963 kg; approximate opening. No historical purchase re-entry.",
      },
      {
        date: "2026-12-25",
        type: "Opening stock",
        item: "Top Magic & Bar Cake Clear",
        detail: "55 & 29 cartons; reserved for older orders.",
      },
    ],
    settings: { round: 500, buffer: 0 },
  });
}
