/**
 * The inventory travels gzipped both ways because Vercel limits each request and reply to
 * 4.5 MB. It is done here rather than with Content-Encoding, which hosts may alter.
 */
export const GZIP_HEADER = "x-accept-gzip";
export const GZIP_TYPE = "application/gzip";

export const packJson = (value: unknown) =>
  new Response(
    new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream("gzip")),
  ).blob();

export async function readJson(response: Response): Promise<any> {
  if (response.headers.get("content-type") !== GZIP_TYPE) return response.json();
  return new Response(response.body!.pipeThrough(new DecompressionStream("gzip"))).json();
}

/** GET that accepts a gzipped reply. */
export const getPacked = (url: string, signal?: AbortSignal) =>
  fetch(url, { cache: "no-store", signal, headers: { [GZIP_HEADER]: "1" } });
