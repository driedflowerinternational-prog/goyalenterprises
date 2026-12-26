"use client";

import { useEffect, useState } from "react";
import { replaceInventory, startFresh } from "@/lib/corrections";
import { fmt, log, today } from "@/lib/domain";
import { getPacked, readJson } from "@/lib/transfer";
import { FormDialog, required, str, useForm } from "../form";
import { useInventory } from "../inventory-provider";
import { Button, Field, Table } from "../ui";

export function RoundingDialog() {
  const { inv, commit } = useInventory();
  const { values: v, bind } = useForm({
    round: str(inv.settings.round),
    buffer: str(inv.settings.buffer),
  });

  const save = () => {
    const increment = required(v.round, "rounding");
    const buffer = required(v.buffer, "buffer", true);
    commit((d) => {
      d.settings.round = increment;
      d.settings.buffer = buffer;
      log(d, "Planner setting", "Rounding", `${fmt(increment)} kg · ${fmt(buffer)}% buffer`);
    });
  };

  return (
    <FormDialog title="Purchase rounding" onSubmit={save}>
      <Field label="Round up to nearest kg" {...bind("round")} min={1} required />
      <Field label="Additional buffer (%)" {...bind("buffer")} min={0} required />
    </FormDialog>
  );
}

const isObject = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value);

function parseBackup(text: string) {
  let backup: any;
  try {
    backup = JSON.parse(text);
  } catch {
    throw Error("Invalid backup");
  }
  const valid =
    isObject(backup) &&
    backup.schema === 1 &&
    ["products", "history", "orders", "po", "demand"].every((k) => Array.isArray(backup[k])) &&
    ["raw", "fg", "scrap", "settings"].every((k) => isObject(backup[k]));
  if (!valid) throw Error("Invalid backup");
  return backup;
}

export function RestoreDialog() {
  const { commit, toast } = useInventory();
  const [file, setFile] = useState<File>();

  const restore = async () => {
    if (!file) return toast("Choose a backup");
    try {
      const backup = parseBackup(await file.text());
      if (!confirm("Replace all current records with this backup?")) return;
      commit((d) => replaceInventory(d, backup));
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <FormDialog title="Restore inventory backup" action="Restore" onSubmit={restore}>
      <div className="field full">
        <label htmlFor="restore-file">Choose JSON backup</label>
        <input
          id="restore-file"
          type="file"
          accept=".json,application/json"
          onChange={(e) => setFile(e.target.files?.[0])}
        />
      </div>
      <div className="notice full">
        This replaces the current shared database. Export a backup before restoring.
      </div>
    </FormDialog>
  );
}

export function SuppliersDialog() {
  const { inv, commit } = useInventory();
  const [text, setText] = useState(inv.suppliers.join("\n"));

  const save = () => {
    const names = [...new Set(text.split("\n").map((s) => s.trim()).filter(Boolean))];
    if (!names.length) throw Error("Keep at least one supplier.");
    const inUse = inv.po.find((o) => o.qty > o.received && !names.includes(o.supplier));
    if (inUse) throw Error(`${inUse.supplier} still has an open purchase order (${inUse.id}).`);
    commit((d) => {
      d.suppliers = names;
      log(d, "Suppliers", "Supplier list", names.join(", "));
    });
  };

  return (
    <FormDialog title="Suppliers" onSubmit={save}>
      <div className="field full">
        <label htmlFor="suppliers">Supplier names, one per line</label>
        <textarea id="suppliers" rows={8} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
    </FormDialog>
  );
}

interface RestorePoint {
  revision: number;
  savedAt: string;
  type: string | null;
  item: string | null;
}

async function getJson(url: string) {
  const response = await getPacked(url);
  const body = await readJson(response);
  if (!response.ok) throw Error(body.error || "Could not load restore points");
  return body;
}

export function RestorePointsDialog() {
  const { commit, toast, closeDialog } = useInventory();
  const [points, setPoints] = useState<RestorePoint[]>();
  useEffect(() => {
    getJson("/api/restore-points")
      .then((body) => setPoints(body.points))
      .catch((e: Error) => toast(e.message));
  }, [toast]);

  const restore = async (point: RestorePoint) => {
    if (!confirm("Go back to this point? Everything recorded after it will be removed.")) return;
    try {
      const { data } = await getJson(`/api/restore-points?revision=${point.revision}`);
      await commit((d) => {
        replaceInventory(d, data);
        log(d, "Restored", "Earlier saved state", `After: ${point.type ?? "—"} · ${point.item ?? "—"}`);
      });
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <>
      <div className="modalhead">
        <h2>Restore points</h2>
        <button type="button" aria-label="Close" onClick={closeDialog}>
          ×
        </button>
      </div>
      <p className="muted">
        A copy is kept before every save (recent saves and, online, the last one of each day). The top row undoes your most recent change.
        Going back is itself a save, so it can be undone too.
      </p>
      <div className="dialog-scroll">
        {points ? (
          <Table headers={["Replaced at", "Last entry at that point", ""]}>
            {points.map((p) => (
              <tr key={p.revision}>
                <td>{new Date(p.savedAt).toLocaleString("en-IN")}</td>
                <td style={{ whiteSpace: "normal" }}>
                  {p.type} · {p.item}
                </td>
                <td>
                  <Button onClick={() => restore(p)}>Go back</Button>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <p><span className="spinner" aria-hidden />Loading…</p>
        )}
      </div>
    </>
  );
}

export function FreshStartDialog() {
  const { commit, clearDaily, updateSwipe } = useInventory();
  const { values: v, bind } = useForm({ date: today(), confirm: "" });
  const [keepOrders, setKeepOrders] = useState(false);

  const save = () => {
    if (v.confirm.trim().toUpperCase() !== "CLEAR") throw Error("Type CLEAR to confirm.");
    commit((d) => startFresh(d, { openingDate: v.date, keepOrders })).then((saved) => {
      if (!saved) return;
      clearDaily();
      updateSwipe({ docs: [], doc: null, lines: [] });
    });
  };

  return (
    <FormDialog title="Start fresh for go-live" action="Clear trial data" onSubmit={save}>
      <div className="notice full" style={{ margin: 0 }}>
        Clears all stock figures, daily entries, imports and activity. Products, sheets, customers, suppliers and
        packaging item names stay. Enter your real figures on the Update stock screen straight afterwards.
      </div>
      <Field label="Go-live date" type="date" {...bind("date")} required />
      <Field label="Type CLEAR to confirm" type="text" autoComplete="off" {...bind("confirm")} required />
      <p className="full muted" style={{ margin: 0 }}>
        Take the count before work starts on this date. Swipe documents dated earlier are treated as
        already counted.
      </p>
      <label className="full">
        <input
          type="checkbox"
          className="small-check"
          checked={keepOrders}
          onChange={(e) => setKeepOrders(e.target.checked)}
        />{" "}
        Keep customer orders, purchase orders and monthly demand (nothing delivered yet)
      </label>
    </FormDialog>
  );
}

/** Where today's automatic backup went, or why it failed. */
export function BackupStatus() {
  const { inv, online } = useInventory();
  const [backup, setBackup] = useState<{ dir: string; count: number; savedAt: string | null; error: string }>();
  useEffect(() => {
    getJson("/api/restore-points")
      .then((body) => setBackup(body.backup))
      .catch(() => {});
  }, [inv]);

  if (online) {
    return (
      <p className="muted">
        Stored online. Restore points are in the same database, so also export a full backup every week
        and keep the file on your computer.
      </p>
    );
  }
  if (!backup) return null;
  if (backup.error) {
    return <div className="notice">Automatic backup is not working: {backup.error}</div>;
  }
  return (
    <p className="muted">
      Automatic backup: last saved{" "}
      {backup.savedAt ? new Date(backup.savedAt).toLocaleString("en-IN") : "never"} · {backup.count} daily
      file(s) in {backup.dir}
    </p>
  );
}
