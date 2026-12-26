import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";

// Must be set before the database is first opened: tests never touch the real inventory.
process.env.GE_DB = path.join(mkdtempSync(path.join(tmpdir(), "ge-inventory-")), "test.sqlite3");

test("saves are versioned, conflicts are refused and restore points are kept", async () => {
  const db = await import("@/lib/server/sqlite");
  const first = db.readInventory();
  expect(first.revision).toBe(1);
  expect(db.writeInventory({ ...first.data, marker: 1 }, 1)).toBe(2);
  expect(db.writeInventory({ ...first.data, marker: 2 }, 1)).toBeNull();
  expect(db.readInventory()).toMatchObject({ revision: 2, data: { marker: 1 } });
  expect(db.readRestorePoint(1)).toEqual(first.data);
  for (let r = 2; r < 210; r++) db.writeInventory({ ...first.data, marker: r }, r);
  const points = db.listRestorePoints();
  expect(points).toHaveLength(200);
  expect(points[0]).toMatchObject({ revision: 209, type: "Opening stock" });
});

test("each save updates today's backup, old ones are pruned and failures do not block saving", async () => {
  const db = await import("@/lib/server/sqlite");
  const dir = path.join(path.dirname(process.env.GE_DB!), "backups");
  for (let i = 0; i < 95; i++) {
    const day = new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
    writeFileSync(path.join(dir, `goyal-inventory-${day}.json`), "{}");
  }
  writeFileSync(path.join(dir, "my-notes.json"), "keep");
  let { data, revision } = db.readInventory();
  db.writeInventory({ ...data, marker: "backed up" }, revision);
  const files = readdirSync(dir);
  expect(files.filter((f) => f.startsWith("goyal-"))).toHaveLength(90);
  expect(files).toContain("my-notes.json");
  const latest = files.filter((f) => f.startsWith("goyal-")).sort().at(-1)!;
  expect(JSON.parse(readFileSync(path.join(dir, latest), "utf8")).marker).toBe("backed up");

  process.env.GE_BACKUP_DIR = path.join(dir, "my-notes.json", "impossible");
  ({ data, revision } = db.readInventory());
  expect(db.writeInventory(data, revision)).toBe(revision + 1);
  expect(db.getBackupStatus().error).not.toBe("");
});
