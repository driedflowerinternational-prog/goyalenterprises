import "server-only";
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { today } from "@/lib/domain";

const KEEP_DAYS = 90;
const BACKUP_FILE = /^goyal-inventory-\d{4}-\d{2}-\d{2}\.json$/;
let lastError = "";

const backupFiles = (dir: string) => readdirSync(dir).filter((f) => BACKUP_FILE.test(f)).sort();

/**
 * Keeps one JSON backup per day, updated on every save. A failed backup never blocks a save;
 * the problem is shown on the Activity & backup screen instead.
 */
export function writeDailyBackup(dir: string, data: unknown) {
  try {
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `goyal-inventory-${today()}.json`);
    writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
    renameSync(`${file}.tmp`, file); // never leaves a half-written backup
    for (const old of backupFiles(dir).slice(0, -KEEP_DAYS)) rmSync(path.join(dir, old));
    lastError = "";
  } catch (error) {
    lastError = (error as Error).message;
    console.error("Automatic backup failed:", lastError);
  }
}

export function backupStatus(dir: string) {
  try {
    const files = backupFiles(dir);
    const latest = files.at(-1);
    const savedAt = latest ? statSync(path.join(dir, latest)).mtime.toISOString() : null;
    return { dir, count: files.length, savedAt, error: lastError };
  } catch (error) {
    return { dir, count: 0, savedAt: null, error: lastError || (error as Error).message };
  }
}
