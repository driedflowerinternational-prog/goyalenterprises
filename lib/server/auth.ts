import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { cookies } from "next/headers";
import { isOnline, onlineConfig } from "./config";
import { json } from "./http";

/** Sign-in client. The session lives in cookies that page scripts cannot read. */
export function authClient(cookieMethods: CookieMethodsServer) {
  const { url, publicKey } = onlineConfig();
  return createServerClient(url, publicKey, {
    cookies: cookieMethods,
    cookieOptions: { httpOnly: true, secure: !!process.env.VERCEL, sameSite: "lax", path: "/" },
  });
}

export async function requestAuthClient() {
  const store = await cookies();
  return authClient({
    getAll: () => store.getAll(),
    setAll: (list) => list.forEach(({ name, value, options }) => store.set(name, value, options)),
  });
}

/** Being a Supabase user is not enough: the address must also be on the allowed list. */
export const isAllowed = (email?: string) =>
  !!email && onlineConfig().allowedEmails.includes(email.toLowerCase());

/** Every API route that touches business data calls this first. Null means "go ahead". */
export async function denyAccess(): Promise<Response | null> {
  if (!isOnline()) return null; // local use is restricted to this computer by proxy.ts
  const client = await requestAuthClient();
  const { data } = await client.auth.getUser();
  return isAllowed(data.user?.email) ? null : json({ error: "Please sign in again." }, 401);
}
