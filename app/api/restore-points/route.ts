import { denyAccess } from "@/lib/server/auth";
import { database } from "@/lib/server/db";
import { handle, json, largeJson } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = (request: Request) =>
  handle(async () => {
    const denied = await denyAccess();
    if (denied) return denied;
    const db = await database();
    const revision = new URL(request.url).searchParams.get("revision");
    if (revision === null) {
      return json({ points: await db.listRestorePoints(), backup: db.getBackupStatus() });
    }
    const data = /^\d{1,15}$/.test(revision) ? await db.readRestorePoint(Number(revision)) : null;
    return data ? largeJson(request, { data }) : json({ error: "Restore point not found" }, 404);
  });
