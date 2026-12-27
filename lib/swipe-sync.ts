import { replaceInventory } from "./corrections";
import { changeScrap, findProduct, fmt, kg, log, onHand, orderLeft, poLeft, productName, reserved, round, setFinished, toBilling, today } from "./domain";
import { alreadyApplied, applySwipe, draftLines, documentSignature, isoDate, openingDate, prepareSwipe, recordImport, type SwipeDocument, type SwipeKind } from "./swipe";
import type { Inventory, InboxEntry } from "./types";

/**
 * Keeps stock in step with Swipe. Documents arrive from a Swipe notification or the daily check,
 * wait in `swipeInbox`, and are applied by themselves when nothing about them is in doubt.
 * Anything else stays in the inbox with the reason, for the user to decide.
 */

const KINDS: SwipeKind[] = ["invoice", "purchase_order", "purchase"];
const importsOf = (d: Inventory, hash: string) => d.swipeImports.filter((x) => x.hash === hash);
const leaveInbox = (d: Inventory, hash: string) => {
  d.swipeInbox = d.swipeInbox.filter((x) => x.doc.hash !== hash);
};

/** Was this item physically counted after `at`? Older entries have only a date. */
const countedSince = (d: Inventory, type: string, item: string, at: string, date: string) =>
  d.history.some((h) => h.type === type && h.item === item && (h.at && at ? h.at > at : h.date >= date));

/** A count taken after the goods were invoiced may already leave them out. */
function checkNotCounted(d: Inventory, entry: InboxEntry, type: string, item: string) {
  const { doc, createdAt = "" } = entry;
  if (countedSince(d, type, item, createdAt, isoDate(doc.date))) {
    throw Error(`${item} was counted on or after the invoice date. If the count already left these goods out, choose “Already counted”; otherwise review and confirm.`);
  }
}

/** Applies one waiting document, or throws the reason a person has to look at it. */
function applyAutomatically(d: Inventory, entry: InboxEntry) {
  const { doc } = entry;
  if (d.settings.swipeAuto === false) throw Error("Automatic updates are switched off.");
  if (doc.type === "purchase") throw Error("Confirm that the goods have arrived and check the roll count.");
  const lines = draftLines(d, doc);
  if (!lines.length) throw Error("This document has no items.");

  if (doc.type === "purchase_order") {
    for (const l of lines) {
      if (!l.mapped || l.u !== "kg" || !l.supplier) throw Error(`Choose the sheet, unit and supplier for “${l.name}”.`);
      if (d.po.some((o) => o.key === l.mapped && o.supplier === l.supplier && poLeft(o) > 0)) {
        throw Error("An open purchase order for this supplier and sheet already exists. Is this the same one?");
      }
    }
    applySwipe(d, doc, prepareSwipe(d, doc, lines).chosen, isoDate(doc.due));
    return;
  }

  // One line at a time, so two lines of the same product each see the stock the other left.
  for (const l of lines) {
    if (!l.mapped) throw Error(`Choose the product for “${l.name}”.`);
    if (!l.u) throw Error(`Choose the unit for “${l.name}”.`);
    if (l.mapped.startsWith("SCRAP:")) {
      checkNotCounted(d, entry, "Scrap reconciliation", l.mapped.slice("SCRAP:".length));
    } else {
      const p = findProduct(d, l.mapped)!;
      checkNotCounted(d, entry, "Finished reconciliation", productName(p));
      const qty = l.u === "rolls" ? null : toBilling(p, l.qty ?? 0, l.u);
      if (qty === null) throw Error(`The weight or carton packing of ${p.name} is missing in Product master.`);
      if (reserved(d, p) > 0 && onHand(d, p) >= qty && onHand(d, p) - reserved(d, p) < qty) {
        throw Error(`The ${p.name} in stock is reserved for earlier orders. Choose whether this invoice uses it.`);
      }
      const orders = d.orders
        .filter((o) => o.product === p.id && orderLeft(o) > 0)
        .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
      const order = orders.find((o) => orderLeft(o) >= qty);
      if (orders.length && !order) {
        throw Error(`This invoice has more ${p.name} than any open order has left. Choose the order allocation.`);
      }
      l.allocation = order?.id ?? "";
    }
    applySwipe(d, doc, prepareSwipe(d, doc, [l]).chosen, "");
  }
}

/** Applies every waiting document that can be. Returns the references of those applied. */
export function settleInbox(d: Inventory): string[] {
  const applied: string[] = [];
  for (const { doc } of [...d.swipeInbox]) {
    const entry = d.swipeInbox.find((x) => x.doc.hash === doc.hash);
    if (entry?.kind !== "new") continue;
    const trial = structuredClone(d);
    try {
      applyAutomatically(trial, entry);
      leaveInbox(trial, doc.hash);
      replaceInventory(d, trial);
      applied.push(doc.serial || doc.hash);
    } catch (e) {
      entry.reason = (e as Error).message;
    }
  }
  return applied;
}

/** Puts back what an applied invoice took out. `force` skips the check for a later stock count. */
export function reverseDocument(d: Inventory, hash: string, force = false) {
  const imports = importsOf(d, hash);
  const [first] = imports;
  if (!first) throw Error("Nothing was recorded for this document.");
  if (imports.some((x) => !x.effect)) {
    throw Error("The app cannot undo this one by itself. Correct the stock by hand, then choose “Keep as is”.");
  }
  const returned: string[] = [];
  for (const { effect, at = "", date } of imports) {
    const { product, colour, qty, order, fromReserved } = effect!;
    const p = findProduct(d, product);
    const [type, item] = p ? ["Finished reconciliation", productName(p)] : ["Scrap reconciliation", colour ?? ""];
    if (!qty) continue;
    if (!force && countedSince(d, type, item, at, date)) {
      throw Error(`${item} was counted after this invoice was deducted, so check before putting ${fmt(qty)} back.`);
    }
    if (p) {
      setFinished(d, p, onHand(d, p) + qty, reserved(d, p) + (fromReserved ? qty : 0));
      const o = d.orders.find((x) => x.id === order);
      if (o) o.delivered = Math.max(0, round(o.delivered - qty));
      returned.push(`${productName(p)} ${fmt(qty)}`);
    } else if (colour) {
      changeScrap(d, colour, qty);
      returned.push(`${colour} scrap ${kg(qty)}`);
    }
  }
  d.swipeImports = d.swipeImports.filter((x) => x.hash !== hash);
  log(d, "Swipe invoice reversed", first.serial, returned.join("; ") || "No stock change");
}

/** Takes in one document as Swipe has it now. Safe to repeat. */
export function receiveDocument(d: Inventory, doc: SwipeDocument, createdAt?: string) {
  if (!KINDS.includes(doc.type)) return;
  const imports = importsOf(d, doc.hash);
  const waiting = d.swipeInbox.find((x) => x.doc.hash === doc.hash);
  const wait = (kind: InboxEntry["kind"], reason = "") => {
    leaveInbox(d, doc.hash);
    d.swipeInbox.push({ doc, kind, reason, createdAt: waiting ? waiting.createdAt : createdAt });
  };

  if (doc.cancelled) {
    if (!imports.length || imports.every((x) => x.settled)) return leaveInbox(d, doc.hash);
    try {
      reverseDocument(d, doc.hash);
      leaveInbox(d, doc.hash);
    } catch (e) {
      wait("cancelled", (e as Error).message);
    }
    return;
  }

  if (imports.length) {
    const same = imports.every((x) => x.signature === undefined || x.signature === documentSignature(doc));
    if (same) {
      for (const x of imports) x.amount = doc.amount;
      if (waiting && waiting.kind !== "partial") leaveInbox(d, doc.hash);
      return;
    }
    try {
      reverseDocument(d, doc.hash);
    } catch (e) {
      return wait("changed", (e as Error).message);
    }
  } else {
    const date = isoDate(doc.date);
    if (!date || date < openingDate(d)) return leaveInbox(d, doc.hash); // already in the opening count
  }
  wait("new");
}

/* ---------- The user's decisions ---------- */

function waitingEntry(d: Inventory, hash: string) {
  const entry = d.swipeInbox.find((x) => x.doc.hash === hash);
  if (!entry) throw Error("This document is no longer waiting.");
  return entry;
}

/** "Already counted" / "Keep as is": no stock change, and do not ask again. */
export function dismissDocument(d: Inventory, hash: string) {
  const { doc, kind } = waitingEntry(d, hash);
  if (kind === "new" || kind === "partial") {
    for (const l of draftLines(d, doc)) {
      if (!alreadyApplied(d, hash, l.index)) recordImport(d, doc, l, " · no stock change", { qty: 0 });
    }
  } else {
    for (const x of importsOf(d, hash)) {
      x.amount = doc.amount;
      x.signature = documentSignature(doc);
      if (kind === "cancelled") x.settled = true;
    }
  }
  leaveInbox(d, hash);
  log(d, "Swipe document checked", doc.serial || hash, "No stock change");
}

/** The user confirms that a cancelled or changed invoice's old quantities go back into stock. */
export function acceptChange(d: Inventory, hash: string) {
  const entry = waitingEntry(d, hash);
  reverseDocument(d, hash, true);
  if (entry.kind === "cancelled") leaveInbox(d, hash);
  else entry.kind = "new"; // applied by settleInbox when the save goes through, or left for review
}

/* ---------- Which documents need fetching ---------- */

export interface ListedDocument {
  hash: string;
  amount: string;
  cancelled: boolean;
  date: string;
}

/** Each Swipe request counts towards a small monthly limit, so fetch lines only when needed. */
export function needsFetching(d: Inventory, listed: ListedDocument) {
  if (listed.cancelled || isoDate(listed.date) < openingDate(d)) return false;
  const waiting = d.swipeInbox.find((x) => x.doc.hash === listed.hash);
  if (waiting) return waiting.doc.amount !== listed.amount;
  const imports = importsOf(d, listed.hash);
  return !imports.length || imports.some((x) => x.amount !== undefined && x.amount !== listed.amount);
}

export const checkWindow = (d: Inventory) => {
  const end = today();
  const month = new Date(Date.parse(end) - 30 * 86_400_000).toISOString().slice(0, 10);
  const start = openingDate(d) > month ? openingDate(d) : month;
  return start <= end ? { start, end } : null;
};
