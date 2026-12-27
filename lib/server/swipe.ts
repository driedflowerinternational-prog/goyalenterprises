import "server-only";
import type { SwipeDocument, SwipeListing } from "@/lib/swipe";

/** An error whose message is safe and useful to show to the user. */
export class SwipeError extends Error {}

const API = "https://app.getswipe.in/api/partner";
const DAY = 86_400_000;

async function swipeGet(path: string, key: string): Promise<any> {
  let response: Response;
  try {
    response = await fetch(API + path, {
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      redirect: "manual", // never forward the token to another host
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SwipeError("Swipe connection failed.");
  }
  if (!response.ok) throw new SwipeError(`Swipe returned HTTP ${response.status}.`);
  const result = await response.json();
  if (!result.success) {
    const limit = /^(MONTHLY|DAILY)_LIMIT_EXCEEDED$/.exec(text(result.error_code))?.[1];
    if (limit) {
      throw new SwipeError(
        limit === "MONTHLY"
          ? "Your Swipe plan's monthly API requests are used up. They start again on the 1st; a bigger Swipe API plan raises the limit."
          : "Your Swipe plan's daily API requests are used up. Try again tomorrow.",
      );
    }
    throw new SwipeError(`Swipe request failed: ${String(result.error_code ?? "").slice(0, 80)}`);
  }
  return result.data ?? {};
}

const text = (value: unknown) => String(value ?? "");
/** Swipe descriptions are rich text; keep the words and line breaks only. */
const plainText = (value: unknown) =>
  text(value)
    .replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/[ \t]*\n\s*/g, "\n")
    .trim();
const flagged = (value: unknown) => value === 1 || value === true;
const cancelled = (doc: any) =>
  text(doc.payment_status).toLowerCase().includes("cancel") || flagged(doc.is_cancelled) || flagged(doc.cancelled);
/** One spelling, so the list and the full document compare equal. */
const amount = (doc: any) => String(Number(doc.total_amount ?? 0));

function party(doc: any): string {
  const p = doc.party || doc.customer || doc.vendor || {};
  return p.company_name || p.name || "";
}

function parseDate(value: unknown): Date {
  const date = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(value)) || Number.isNaN(date.getTime())) {
    throw new SwipeError("Choose a valid date range.");
  }
  return date;
}

const swipeDate = (date: Date) => date.toISOString().slice(0, 10).split("-").reverse().join("-");

export async function listDocuments(body: any, key: string) {
  const type = body.type;
  if (!["invoice", "purchase_order", "purchase"].includes(type)) {
    throw new SwipeError("Invalid document type.");
  }
  const start = parseDate(body.start);
  const end = parseDate(body.end);
  const days = (end.getTime() - start.getTime()) / DAY;
  if (days < 0 || days > 31) throw new SwipeError("Choose a date range of at most 31 days.");

  const page = Math.max(1, Math.min(1000, Math.trunc(Number(body.page)) || 1));
  const query = new URLSearchParams({
    document_type: type,
    start_date: swipeDate(start),
    end_date: swipeDate(end),
    payment_status: "all",
    num_records: "50",
    page: String(page),
  });
  const result = await swipeGet(`/v2/doc/list?${query}`, key);
  const docs: SwipeListing[] = (result.transactions ?? [])
    .map((doc: any) => ({
      hash: text(doc.hash_id),
      serial: text(doc.serial_number),
      date: text(doc.document_date),
      due: text(doc.due_date),
      party: party(doc),
      status: doc.payment_status ?? null,
      type,
      amount: amount(doc),
      cancelled: cancelled(doc),
    }));
  return { docs, total: result.total_records ?? docs.length, page };
}

/** Fetches a document with its lines, including a cancelled one. */
export async function fetchDocument(body: any, key: string): Promise<SwipeDocument> {
  const hash = body.hash;
  if (typeof hash !== "string" || !/^[A-Za-z0-9_-]{1,180}$/.test(hash)) {
    throw new SwipeError("Invalid document reference.");
  }
  const result = await swipeGet(`/v2/doc/${encodeURIComponent(hash)}`, key);
  const doc = result.invoice_details || result.document_details || result;
  if (!Array.isArray(doc.items)) throw new SwipeError("Document has no supported item list.");
  return {
    hash,
    serial: text(doc.serial_number),
    date: text(doc.document_date),
    due: text(doc.due_date),
    party: party(doc),
    type: doc.document_type ?? null,
    amount: amount(doc),
    cancelled: cancelled(doc),
    reference: text(doc.reference).slice(0, 120),
    items: doc.items.map((item: any, index: number) => {
      const quantity = Number(item.quantity || 0);
      if (!Number.isFinite(quantity)) throw new SwipeError("Document has an invalid quantity.");
      return {
        index,
        id: text(item.id),
        name: text(item.name || item.item_name),
        quantity,
        unit: text(item.unit || item.unit_name),
        description: plainText(item.description).slice(0, 500),
        customColumns: (Array.isArray(item.custom_columns) ? item.custom_columns : [])
          .slice(0, 15)
          .filter((column: unknown) => column && typeof column === "object")
          .map((column: any) => ({
            label: text(column.label).slice(0, 80),
            value: text(column.value).slice(0, 100),
          })),
      };
    }),
  };
}

/** Read-only: only lists documents and fetches their lines. */
export async function swipeRequest(body: any) {
  const key = process.env.SWIPE_API_KEY || text(body?.key).trim();
  if (!key || key.length > 2000) throw new SwipeError("Enter your Swipe API token.");
  if (body.action === "list") {
    const result = await listDocuments(body, key);
    return { ...result, docs: result.docs.filter((doc) => !doc.cancelled) };
  }
  if (body.action === "detail") {
    const doc = await fetchDocument(body, key);
    if (doc.cancelled) throw new SwipeError("Cancelled document cannot be imported.");
    return { doc };
  }
  throw new SwipeError("Invalid request.");
}
