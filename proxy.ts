import { NextResponse, type NextRequest } from "next/server";
import { authClient, isAllowed } from "@/lib/server/auth";
import { ConfigError, isOnline } from "@/lib/server/config";

const LOCAL_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/i;

export async function proxy(request: NextRequest) {
  // On this computer there is no sign-in, so refuse anything not opened here. The Host check
  // also stops other websites reaching the app through a disguised domain name.
  if (!isOnline()) {
    return LOCAL_HOST.test(request.headers.get("host") ?? "")
      ? NextResponse.next()
      : new NextResponse("This app is only available on this computer.", { status: 403 });
  }

  // API routes check the session themselves (denyAccess) and answer with JSON.
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/")) return NextResponse.next();

  try {
    let response = NextResponse.next();
    const client = authClient({
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    });
    const { data } = await client.auth.getUser();
    const signedIn = isAllowed(data.user?.email);
    if (signedIn === (pathname !== "/login")) return response;

    const redirect = NextResponse.redirect(new URL(signedIn ? "/" : "/login", request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    return new NextResponse(`Setup is not finished: ${error.message}`, { status: 503 });
  }
}

/** Code, icons and the open-source OCR files contain no business data. */
export const config = { matcher: ["/((?!_next/static|_next/image|icon.svg|ocr/).*)"] };
