import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { findProduct, log, productName, today } from "@/lib/domain";
import { seed } from "@/lib/seed";
import { applySwipe, draftLines, prepareSwipe, type SwipeDocument } from "@/lib/swipe";
import { acceptChange, dismissDocument, needsFetching, receiveDocument, settleInbox } from "@/lib/swipe-sync";
import type { Inventory } from "@/lib/types";

process.env.GE_DB = path.join(mkdtempSync(path.join(tmpdir(), "ge-sync-")), "test.sqlite3");

const swipeDay = today().split("-").reverse().join("-");
const RAJA = "RAJA UDYOG PRIVATE LTD.", ANMOL = "ANMOL INDUSTRIES LIMITED";
type Line = [name: string, qty: number, unit: string];
const invoice = (items: Line[], patch: Partial<SwipeDocument> = {}): SwipeDocument => ({
  hash: "h1", serial: "GE/1", date: swipeDay, due: "", party: RAJA, type: "invoice", reference: "",
  amount: String(items.reduce((sum, i) => sum + i[1], 0)),
  items: items.map(([name, quantity, unit], index) => ({
    index, id: "", name, quantity, unit, description: "", customColumns: [],
  })),
  ...patch,
});
const donut = (qty: number, patch?: Partial<SwipeDocument>) => invoice([["DONUT BROWN PVC TRAY", qty, "KGS"]], patch);

let inv: Inventory;
beforeEach(() => {
  inv = seed();
  inv.settings.openingDate = today();
  inv.fg["R-DON"] = { qty: 1000, reserved: 0 };
});
const receive = (doc: SwipeDocument, createdAt?: string) => {
  receiveDocument(inv, doc, createdAt);
  return settleInbox(inv);
};
const stock = (id = "R-DON") => inv.fg[id].qty;
const counted = (id: string, at?: string) => {
  log(inv, "Finished reconciliation", productName(findProduct(inv, id)), "count");
  inv.history[0].at = at;
};

test("a new invoice reduces stock once, however often it arrives", () => {
  expect(receive(donut(880))).toEqual(["GE/1"]);
  expect(receive(donut(880))).toEqual([]);
  expect(receive(donut(880, { amount: "999" }))).toEqual([]); // e.g. a price correction
  expect(stock()).toBe(120);
  expect(inv.swipeInbox).toEqual([]);
  expect(inv.swipeImports).toHaveLength(1);
});

test("cancelling puts everything back, including the customer order", () => {
  inv.orders.push({ id: "CO-9", product: "R-DON", qty: 500, delivered: 0, due: "", note: "" });
  receive(donut(200));
  expect(inv.orders.at(-1)!.delivered).toBe(200);
  receive(donut(200, { cancelled: true, items: [] }));
  receive(donut(200, { cancelled: true, items: [] }));
  expect([stock(), inv.orders.at(-1)!.delivered, inv.swipeImports.length]).toEqual([1000, 0, 0]);
});

test("editing an invoice replaces the old quantity", () => {
  receive(donut(200));
  expect(receive(donut(350))).toEqual(["GE/1"]);
  expect(stock()).toBe(650);
  // An edit that no longer fits gives the old quantity back and waits.
  receive(donut(5000));
  expect(stock()).toBe(1000);
  expect(inv.swipeInbox[0].reason).toContain("Not enough Donut");
});

test("an invoice is applied completely or not at all, then by itself once stock allows", () => {
  const both = invoice([["DONUT BROWN PVC TRAY", 100, "KGS"], ["SWISS ROLL PVC TRAY", 50, "KGS"]]);
  expect(receive(both)).toEqual([]);
  expect(stock()).toBe(1000);
  expect(inv.swipeInbox[0].reason).toContain("Not enough Swiss Roll");
  inv.fg["R-SWI"].qty = 60; // packing recorded
  expect(settleInbox(inv)).toEqual(["GE/1"]);
  expect([stock(), stock("R-SWI")]).toEqual([900, 10]);
});

test("two lines of one product share the stock", () => {
  receive(invoice([["DONUT BROWN PVC TRAY", 600, "KGS"], ["DONUT BROWN PVC TRAY", 600, "KGS"]]));
  expect(stock()).toBe(1000);
  expect(inv.swipeInbox).toHaveLength(1);
});

test("a physical count is never deducted from twice", () => {
  counted("R-DON", "2026-01-01T10:00:00.000Z");
  receive(donut(100), "2026-01-01T09:00:00.000Z"); // invoiced before the count
  expect(stock()).toBe(1000);
  expect(inv.swipeInbox[0].reason).toContain("was counted");
  dismissDocument(inv, "h1");
  receive(donut(100));
  expect([stock(), inv.swipeInbox.length]).toEqual([1000, 0]);

  receive(donut(100, { hash: "h2", serial: "GE/2" }), "2026-01-01T11:00:00.000Z"); // invoiced after it
  expect(stock()).toBe(900);
  receive(donut(50, { hash: "h3" })); // same day, order unknown
  expect(stock()).toBe(900);
});

test("a cancellation after a count asks first", () => {
  receive(donut(100));
  counted("R-DON", new Date(Date.now() + 1000).toISOString());
  receive(donut(100, { cancelled: true }));
  expect(inv.swipeInbox[0].kind).toBe("cancelled");
  const kept = structuredClone(inv);
  acceptChange(inv, "h1");
  expect([stock(), inv.swipeInbox.length]).toEqual([1000, 0]);
  dismissDocument(kept, "h1");
  receiveDocument(kept, donut(100, { cancelled: true }));
  expect([kept.fg["R-DON"].qty, kept.swipeInbox.length]).toEqual([900, 0]);
});

test("a product chosen once is remembered; scrap colour is always asked", () => {
  inv.fg["A-BCC"] = { qty: 1_000_000, reserved: 0 };
  inv.orders = [];
  const cake = (hash: string) => invoice([["PET-Tray Bar Cake 30 g", 1000, "PCS"]], { hash, party: ANMOL });
  receive(cake("c1"));
  expect(inv.swipeInbox[0].reason).toContain("Choose the product");
  const doc = inv.swipeInbox[0].doc;
  applySwipe(inv, doc, prepareSwipe(inv, doc, draftLines(inv, doc).map((l) => ({ ...l, mapped: "A-BCC" }))).chosen, "");
  expect(inv.swipeInbox).toEqual([]);
  receive(cake("c2"));
  expect(stock("A-BCC")).toBe(998_000);

  receive(invoice([["FORMING CUTTING SHEET", 460, "KGS"]], { hash: "s1", party: "ARUNIL ECOPOLYMER" }));
  expect(inv.swipeInbox.map((x) => x.doc.hash)).toEqual(["s1"]);
});

test("reserved stock, purchases, old invoices and the off switch all wait or are ignored", () => {
  inv.fg["R-DON"] = { qty: 1000, reserved: 950 };
  receive(donut(100));
  expect(inv.swipeInbox[0].reason).toContain("reserved");
  receive(invoice([["PET SHEET 600mm x 260mic", 100, "KGS"]], { hash: "p", type: "purchase", party: "RENOVAR" }));
  expect(inv.swipeInbox[1].reason).toContain("arrived");
  expect(inv.raw["Amber|600|260"].kg).toBe(4497);
  receive(donut(1, { hash: "old", date: "01-01-2020" }));
  inv.settings.swipeAuto = false;
  receive(donut(1, { hash: "off" }));
  expect(inv.swipeInbox.map((x) => x.doc.hash)).toEqual(["h1", "p", "off"]);
  expect(stock()).toBe(1000);
});

test("documents already dealt with cost no further Swipe requests", () => {
  const listed = { hash: "h1", amount: "880", cancelled: false, date: swipeDay };
  expect(needsFetching(inv, listed)).toBe(true);
  receive(donut(880));
  expect(needsFetching(inv, listed)).toBe(false);
  expect(needsFetching(inv, { ...listed, amount: "1" })).toBe(true);
  expect(needsFetching(inv, { ...listed, hash: "x", date: "01-01-2020" })).toBe(false);
});

/* ---------- Server, against a fake Swipe and a temporary database ---------- */

async function server(docs: any[]) {
  process.env.SWIPE_API_KEY = "test";
  process.env.SWIPE_WEBHOOK_SECRET = "secret";
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    requests.push(url.pathname.split("/v2/doc/")[1]);
    const data = url.pathname.endsWith("/list")
      ? { transactions: docs.filter((d) => d.document_type === url.searchParams.get("document_type")), total_records: docs.length }
      : { invoice_details: docs.find((d) => url.pathname.endsWith(`/${d.hash_id}`)) };
    return Response.json({ success: true, data });
  });
  const db = await import("@/lib/server/sqlite");
  const { data, revision } = db.readInventory();
  Object.assign(data, structuredClone(inv));
  db.writeInventory(data, revision);
  return { requests, saved: () => db.readInventory().data as Inventory, ...(await import("@/lib/server/swipe-sync")) };
}
const raw = (hash_id: string, quantity: number, extra = {}) => ({
  hash_id, serial_number: hash_id, document_date: swipeDay, document_type: "invoice", payment_status: "pending",
  total_amount: quantity * 10, party: { company_name: RAJA }, customer: { company_name: RAJA },
  items: [{ name: "DONUT BROWN PVC TRAY", quantity, unit: "KGS" }], ...extra,
});

test("notifications are checked, read back from Swipe and applied, even two at once", async () => {
  const s = await server([raw("n1", 100), raw("n2", 50)]);
  const body = (hash_id: string, message = "Document Created", document_type = "invoice") =>
    JSON.stringify({ event_type: "document", data: { hash_id, document_type, message } });
  const signature = createHmac("sha256", "secret").update(body("n1")).digest("hex");
  expect(s.validSignature(body("n1"), signature, "secret")).toBe(true);
  expect(s.validSignature(body("n2"), signature, "secret")).toBe(false);
  expect(s.validSignature(body("n1"), null, "secret")).toBe(false);
  expect(s.readNotification(body("n1", "Payment recorded"))).toBeNull();
  expect(s.readNotification(body("n1", "Document Created", "estimate"))).toBeNull();
  await Promise.all(["n1", "n2", "n1"].map((h) => s.handleNotification(s.readNotification(body(h))!)));
  expect(s.saved().fg["R-DON"].qty).toBe(850);
  expect(s.saved().swipeImports).toHaveLength(2);
});

test("the daily check catches up, spends few requests and reports Swipe's limit", async () => {
  const docs = [raw("d1", 100), raw("gone", 7, { payment_status: "cancelled" })];
  const s = await server(docs);
  expect(await s.checkSwipe({ auto: true, key: "k" })).toMatchObject({ checked: true, applied: ["d1"] });
  expect(s.saved().fg["R-DON"].qty).toBe(900);
  expect(s.requests).toEqual(["list", "d1", "list"]);
  expect(await s.checkSwipe({ auto: true, key: "k" })).toEqual({ checked: false });
  expect(s.requests).toHaveLength(3);

  docs[0].payment_status = "cancelled";
  await s.checkSwipe({ auto: false, key: "k" });
  expect(s.saved().fg["R-DON"].qty).toBe(1000);
  expect(s.requests).toHaveLength(6);

  vi.stubGlobal("fetch", async () => Response.json({ success: false, error_code: "MONTHLY_LIMIT_EXCEEDED" }));
  const { error } = await s.checkSwipe({ auto: false, key: "k" });
  expect(error).toContain("monthly API requests are used up");
  expect(s.saved().swipeSync.error).toBe(error);
}, 20_000);
