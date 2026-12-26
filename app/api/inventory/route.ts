import { denyAccess } from "@/lib/server/auth";
import { isOnline } from "@/lib/server/config";
import { database } from "@/lib/server/db";
import { handle, json, largeJson, readBody, sameOrigin } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = (request: Request) =>
  handle(async () => {
    const denied = await denyAccess();
    if (denied) return denied;
    const saved = await (await database()).readInventory();
    return largeJson(request, { ...saved, online: isOnline() });
  });

export const PUT = (request: Request) =>
  handle(async () => {
    if (!sameOrigin(request)) return json({ error: "Invalid origin" }, 403);
    const denied = await denyAccess();
    if (denied) return denied;

    let data: any, revision: number;
    try {
      ({ data, revision } = await readBody(request));
      if (
        !Number.isInteger(revision) ||
        revision < 0 ||
        data.schema !== 1 ||
        !Array.isArray(data.products) ||
        !Array.isArray(data.history)
      ) {
        throw new Error();
      }
    } catch {
      return json({ error: "Invalid data" }, 400);
    }

    const saved = await (await database()).writeInventory(data, revision);
    if (saved === null) {
      return json({ error: "Another device updated inventory. Reload before retrying." }, 409);
    }
    return json({ revision: saved });
  });
