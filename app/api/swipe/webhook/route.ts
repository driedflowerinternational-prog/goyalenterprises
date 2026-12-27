import { after } from "next/server";
import { json } from "@/lib/server/http";
import { handleNotification, readNotification, validSignature } from "@/lib/server/swipe-sync";

export const maxDuration = 60;

/**
 * Called by Swipe, which has no sign-in: the signature made with the shared secret is the check.
 * Only the document's ID is used; its contents are then read from Swipe itself.
 */
export async function POST(request: Request) {
  const secret = process.env.SWIPE_WEBHOOK_SECRET?.trim();
  if (!secret) return json({ error: "SWIPE_WEBHOOK_SECRET is not set." }, 503);
  if (Number(request.headers.get("content-length") ?? 0) > 100_000) return json({ error: "Too large" }, 413);
  const body = await request.text();
  if (!validSignature(body, request.headers.get("x-signature"), secret)) {
    console.warn("Swipe notification refused: wrong or missing signature");
    return json({ error: "Invalid signature" }, 401);
  }
  let event;
  try {
    event = readNotification(body);
  } catch {
    return json({ error: "Invalid data" }, 400);
  }
  // Swipe wants an answer within 10 seconds, so do the work afterwards.
  if (event) {
    after(() => handleNotification(event).catch((e) => console.error("Swipe notification failed:", e)));
  }
  return json({ ok: true });
}
