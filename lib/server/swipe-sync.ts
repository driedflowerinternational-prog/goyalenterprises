import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { upgradeInventory } from "@/lib/domain";
import type { SwipeDocument, SwipeKind } from "@/lib/swipe";
import { checkWindow, needsFetching, receiveDocument, settleInbox } from "@/lib/swipe-sync";
import type { Inventory } from "@/lib/types";
import { database } from "./db";
import { fetchDocument, listDocuments, SwipeError } from "./swipe";

/** Swipe accepts one request a second. */
const pause = () => new Promise((resolve) => setTimeout(resolve, 1100));
const HOUR = 3_600_000;
/** Keeps one check inside the hosting time limit; the next check picks up the rest. */
const MAX_FETCHES = 25;

async function load() {
  const { data, revision } = await (await database()).readInventory();
  return { inv: upgradeInventory(data), revision };
}

/** Applies a change to the latest saved inventory, starting again if someone saves in between. */
async function update(mutate: (d: Inventory) => void) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { inv, revision } = await load();
    mutate(inv);
    if ((await (await database()).writeInventory(inv, revision)) !== null) return;
  }
  throw new Error("The inventory is being changed by someone else. Try again.");
}

export function validSignature(body: string, signature: string | null, secret: string) {
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from((signature ?? "").trim().replace(/^sha256=/i, ""), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The document a Swipe notification is about, or null if it cannot affect stock. */
export function readNotification(body: string) {
  const event = JSON.parse(body);
  const { hash_id: hash, document_type: type, message = "" } = event?.data ?? {};
  if (event?.event_type !== "document" || typeof hash !== "string") return null;
  if (!["invoice", "purchase_order", "purchase"].includes(type)) return null;
  // Payments do not move stock, and every request counts towards Swipe's monthly limit.
  if (/payment/i.test(message)) return null;
  return { hash, type: type as SwipeKind, created: /creat/i.test(message) };
}

export async function handleNotification(event: { hash: string; type: SwipeKind; created: boolean }) {
  const now = new Date().toISOString();
  let doc: SwipeDocument | undefined;
  let error: string | undefined;
  try {
    const fetched = await fetchDocument({ hash: event.hash }, process.env.SWIPE_API_KEY ?? "");
    doc = { ...fetched, type: fetched.type || event.type };
  } catch (e) {
    error = e instanceof SwipeError ? e.message : "Could not read a new document from Swipe.";
    console.error("Swipe notification:", (e as Error).message);
  }
  await update((d) => {
    if (doc) receiveDocument(d, doc, event.created ? now : undefined);
    d.swipeSync = { ...d.swipeSync, notifiedAt: now, error };
    settleInbox(d);
  });
}

/**
 * Compares Swipe's list with what is recorded here. The automatic check looks at invoices once a
 * day and purchases every third day; "Check now" looks at everything.
 */
export async function checkSwipe({ auto, key }: { auto: boolean; key: string }) {
  const { inv } = await load();
  const since = (time?: string) => (time ? Date.now() - Date.parse(time) : Infinity);
  if (auto && since(inv.swipeSync.checkedAt) < 20 * HOUR) return { checked: false };
  const window = checkWindow(inv);
  if (!window) return { checked: false };

  const purchases = !auto || since(inv.swipeSync.purchasesAt) > 68 * HOUR;
  const kinds: SwipeKind[] = !auto
    ? ["invoice", "purchase", "purchase_order"]
    : purchases ? ["invoice", "purchase"] : ["invoice"];
  const docs: SwipeDocument[] = [];
  let error: string | undefined;
  let requests = 0;
  const spaced = async <T>(request: () => Promise<T>) => {
    if (requests++) await pause();
    return request();
  };

  try {
    for (const type of kinds) {
      for (let page = 1, more = true; more; page++) {
        const list = await spaced(() => listDocuments({ type, ...window, page }, key));
        more = list.docs.length > 0 && page * 50 < list.total;
        // Oldest first, so orders and stock are used up in the right sequence.
        for (const listed of list.docs.toReversed()) {
          if (listed.cancelled) {
            docs.push({ ...listed, reference: "", items: [] });
          } else if (needsFetching(inv, listed)) {
            if (requests >= MAX_FETCHES) {
              error = "There are more documents to read. Choose “Check now” again.";
              continue;
            }
            const doc = await spaced(() => fetchDocument({ hash: listed.hash }, key));
            docs.push({ ...doc, type: doc.type || type, amount: listed.amount });
          }
        }
      }
    }
  } catch (e) {
    if (!(e instanceof SwipeError)) console.error(e);
    error = e instanceof SwipeError ? e.message : "Could not read from Swipe.";
  }

  const now = new Date().toISOString();
  let applied: string[] = [];
  await update((d) => {
    for (const doc of docs) receiveDocument(d, doc);
    d.swipeSync = {
      ...d.swipeSync,
      checkedAt: now,
      purchasesAt: purchases ? now : d.swipeSync.purchasesAt,
      error,
    };
    applied = settleInbox(d);
  });
  return { checked: true, applied, error };
}
