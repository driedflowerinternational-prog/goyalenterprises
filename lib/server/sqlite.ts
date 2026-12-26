import "server-only";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { seed } from "@/lib/seed";
import { backupStatus, writeDailyBackup } from "./backup";

// Same single-row document table as the Python version, so an existing
// inventory.sqlite3 can be copied straight into this folder.
let connection: DatabaseSync | undefined;

const databaseFile = () => process.env.GE_DB || path.join(process.cwd(), "inventory.sqlite3");
const backupDir = () => process.env.GE_BACKUP_DIR || path.join(path.dirname(databaseFile()), "backups");
export const getBackupStatus = () => backupStatus(backupDir());

function db() {
  if (!connection) {
    connection = new DatabaseSync(databaseFile(), { timeout: 10_000 });
    connection.exec(
      "CREATE TABLE IF NOT EXISTS inventory (id INTEGER PRIMARY KEY CHECK (id=1), data TEXT NOT NULL, revision INTEGER NOT NULL)",
    );
    connection.exec(
      "CREATE TABLE IF NOT EXISTS restore_points (revision INTEGER PRIMARY KEY, data TEXT NOT NULL, saved_at TEXT NOT NULL)",
    );
    connection
      .prepare("INSERT OR IGNORE INTO inventory(id,data,revision) VALUES(1,?,1)")
      .run(JSON.stringify(seed()));
    writeDailyBackup(backupDir(), readInventory().data);
  }
  return connection;
}

export function readInventory() {
  const row = db().prepare("SELECT data,revision FROM inventory WHERE id=1").get() as {
    data: string;
    revision: number;
  };
  return { data: JSON.parse(row.data), revision: row.revision };
}

const RESTORE_POINTS = 200;

/**
 * Saves only if `revision` is still current. Returns the new revision, or null on conflict.
 * The replaced version is kept as a restore point in the same transaction.
 */
export function writeInventory(data: unknown, revision: number): number | null {
  const text = JSON.stringify(data);
  db().exec("BEGIN IMMEDIATE");
  try {
    db()
      .prepare(
        "INSERT OR REPLACE INTO restore_points(revision,data,saved_at) SELECT revision,data,? FROM inventory WHERE id=1 AND revision=?",
      )
      .run(new Date().toISOString(), revision);
    const result = db()
      .prepare("UPDATE inventory SET data=?,revision=revision+1 WHERE id=1 AND revision=?")
      .run(text, revision);
    const saved = Number(result.changes) === 1;
    if (saved) {
      db().prepare("DELETE FROM restore_points WHERE revision<=?").run(revision - RESTORE_POINTS);
    }
    db().exec("COMMIT");
    if (saved) writeDailyBackup(backupDir(), data);
    return saved ? revision + 1 : null;
  } catch (error) {
    db().exec("ROLLBACK");
    throw error;
  }
}

export function listRestorePoints() {
  return db()
    .prepare(
      `SELECT revision, saved_at AS savedAt,
        json_extract(data,'$.history[0].type') AS type,
        json_extract(data,'$.history[0].item') AS item
       FROM restore_points ORDER BY revision DESC`,
    )
    .all();
}

export function readRestorePoint(revision: number) {
  const row = db().prepare("SELECT data FROM restore_points WHERE revision=?").get(revision) as
    | { data: string }
    | undefined;
  return row ? JSON.parse(row.data) : null;
}
