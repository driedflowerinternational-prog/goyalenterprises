import { isAllowed, requestAuthClient } from "@/lib/server/auth";
import { isOnline } from "@/lib/server/config";
import { handle, json, readBody, sameOrigin } from "@/lib/server/http";

/** Sign in. */
export const POST = (request: Request) =>
  handle(async () => {
    if (!sameOrigin(request)) return json({ error: "Invalid origin" }, 403);
    if (!isOnline()) return json({ error: "Sign-in is only used online." }, 404);
    const body = await readBody(request).catch(() => null);
    const email = String(body?.email ?? "").trim();
    const password = String(body?.password ?? "");
    const wrong = json({ error: "Wrong email or password." }, 401);
    if (!email || !password) return wrong;
    if (!isAllowed(email)) {
      // Not shown on screen, so strangers cannot find out which addresses are allowed.
      console.warn("Sign-in refused: the email is not in ALLOWED_EMAILS");
      return wrong;
    }

    const client = await requestAuthClient();
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (!error) return json({ ok: true });
    if (error.status === 429) {
      return json({ error: "Too many attempts. Wait a few minutes and try again." }, 429);
    }
    console.warn("Sign-in refused by Supabase:", error.status, error.code ?? "", error.message);
    if (error.code === "invalid_credentials") return wrong;
    if (error.code === "email_not_confirmed") {
      return json({ error: "This user is not confirmed yet. Confirm it in Supabase → Authentication → Users." }, 403);
    }
    if (error.status && error.status < 500) {
      return json(
        { error: "Sign-in is not set up correctly. Check SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Vercel." },
        503,
      );
    }
    throw new Error("Sign-in is unavailable right now. Try again in a moment.");
  });

/** Sign out. */
export const DELETE = (request: Request) =>
  handle(async () => {
    if (!sameOrigin(request)) return json({ error: "Invalid origin" }, 403);
    if (isOnline()) await (await requestAuthClient()).auth.signOut({ scope: "local" });
    return json({ ok: true });
  });
