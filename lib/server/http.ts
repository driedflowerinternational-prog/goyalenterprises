import "server-only";
import { gunzipSync, gzipSync } from "node:zlib";
import { GZIP_HEADER, GZIP_TYPE } from "@/lib/transfer";
import { ConfigError } from "./config";

const MAX_BODY_BYTES = 10_000_000;
const MAX_UNZIPPED_BYTES = 60_000_000;

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** Gzipped when the app's page asks for it (see lib/transfer.ts); plain JSON otherwise. */
export function largeJson(request: Request, data: unknown) {
  if (!request.headers.has(GZIP_HEADER)) return json(data);
  return new Response(new Uint8Array(gzipSync(JSON.stringify(data))), {
    headers: { "Content-Type": GZIP_TYPE, "Cache-Control": "no-store" },
  });
}

/** Turns unexpected failures into a readable message instead of a blank error page. */
export async function handle(action: () => Promise<Response>) {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof ConfigError)) console.error(error);
    return json({ error: (error as Error).message || "Something went wrong." }, 503);
  }
}

/** Rejects cross-site writes: a browser's Origin must match the Host it is talking to. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

/** Reads a JSON body, which the app sends gzipped. */
export async function readBody(request: Request): Promise<any> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    throw new Error("Request too large");
  }
  const bytes = Buffer.from(await request.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_BODY_BYTES) throw new Error("Invalid request size");
  const zipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = zipped ? gunzipSync(bytes, { maxOutputLength: MAX_UNZIPPED_BYTES }) : bytes;
  return JSON.parse(text.toString("utf8"));
}
