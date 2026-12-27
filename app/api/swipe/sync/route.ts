import { denyAccess } from "@/lib/server/auth";
import { isOnline } from "@/lib/server/config";
import { handle, json, readBody, sameOrigin } from "@/lib/server/http";
import { checkSwipe } from "@/lib/server/swipe-sync";

export const maxDuration = 60;

export const POST = (request: Request) =>
  handle(async () => {
    if (!sameOrigin(request)) return json({ error: "Invalid origin" }, 403);
    const denied = await denyAccess();
    if (denied) return denied;
    const body = await readBody(request);
    const auto = body.auto === true;
    const key = process.env.SWIPE_API_KEY || String(body.key ?? "").trim();
    // A copy on a computer shares Swipe's monthly limit with the online one, so it only checks on request.
    if (auto && (!key || !isOnline())) return json({ checked: false });
    if (!key) return json({ error: "Enter your Swipe API token." }, 400);
    return json(await checkSwipe({ auto, key }));
  });
