import { denyAccess } from "@/lib/server/auth";
import { handle, json, readBody, sameOrigin } from "@/lib/server/http";
import { SwipeError, swipeRequest } from "@/lib/server/swipe";

export const maxDuration = 30;

export const POST = (request: Request) =>
  handle(async () => {
    if (!sameOrigin(request)) return json({ error: "Invalid origin" }, 403);
    const denied = await denyAccess();
    if (denied) return denied;
    try {
      return json(await swipeRequest(await readBody(request)));
    } catch (error) {
      const message =
        error instanceof SwipeError
          ? error.message
          : "Swipe connection or request failed. Check the API token, plan and document date range.";
      return json({ error: message }, 400);
    }
  });
