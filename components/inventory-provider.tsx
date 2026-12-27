"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { upgradeInventory } from "@/lib/domain";
import type { SwipeDocument, SwipeKind, SwipeLine, SwipeListing } from "@/lib/swipe";
import { settleInbox } from "@/lib/swipe-sync";
import type { Inventory } from "@/lib/types";
import { getPacked, packJson, readJson } from "@/lib/transfer";
import { useDailyDraft } from "@/lib/use-daily";

export interface SwipeSession {
  /** Kept in memory only: never saved to the database or backups. */
  token: string;
  kind: SwipeKind;
  start: string;
  end: string;
  docs: SwipeListing[];
  page: number;
  total: number;
  doc: SwipeDocument | null;
  lines: SwipeLine[];
  eta: string;
}

type Mutation = (draft: Inventory) => void;

function useInventoryState() {
  const [inv, setInv] = useState<Inventory | null>(null);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(false);
  const [status, setStatus] = useState("Loading");
  const [message, setMessage] = useState("");
  const [dialog, setDialog] = useState<{ id: number; content: ReactNode } | null>(null);
  const [swipe, setSwipe] = useState<SwipeSession>({
    token: "",
    kind: "invoice",
    start: "",
    end: "",
    docs: [],
    page: 1,
    total: 0,
    doc: null,
    lines: [],
    eta: "",
  });
  const daily = useDailyDraft();

  const current = useRef<{ inv: Inventory | null; revision: number }>({ inv: null, revision: 0 });
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dialogId = useRef(0);
  const dialogOpen = useRef(false);
  useEffect(() => {
    dialogOpen.current = !!dialog;
  }, [dialog]);

  const toast = useCallback((text: string) => {
    setMessage(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setMessage(""), 4500);
  }, []);

  /** Runs a UI action and shows any error it throws. */
  const attempt = useCallback(
    <T,>(action: () => T): T | undefined => {
      try {
        return action();
      } catch (e) {
        toast((e as Error).message);
      }
    },
    [toast],
  );

  useEffect(() => {
    const abort = new AbortController();
    (async () => {
      try {
        const response = await getPacked("/api/inventory", abort.signal);
        if (response.status === 401) return location.assign("/login");
        const body = await readJson(response);
        if (!response.ok) throw Error(body.error || "Cannot load inventory");
        const loaded = upgradeInventory(body.data);
        current.current = { inv: loaded, revision: body.revision };
        setInv(loaded);
        setOnline(!!body.online);
        setStatus("● Data synced");
      } catch (e) {
        if (!abort.signal.aborted) setError((e as Error).message);
      }
    })();
    return () => abort.abort();
  }, []);

  /** Shows changes saved elsewhere: by a Swipe notification or on another device. */
  const refresh = useCallback(async () => {
    if (saving.current) return;
    const response = await getPacked("/api/inventory");
    const body = await readJson(response);
    if (!response.ok || saving.current || body.revision <= current.current.revision) return;
    const loaded = upgradeInventory(body.data);
    current.current = { inv: loaded, revision: body.revision };
    setInv(loaded);
  }, []);

  const checkSwipe = useCallback(
    async (options: { auto?: boolean; key?: string }): Promise<{ applied?: string[]; error?: string }> => {
      const response = await fetch("/api/swipe/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(options),
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.error || "Could not check Swipe");
      if (body.checked) await refresh();
      return body;
    },
    [refresh],
  );

  const loaded = !!inv;
  useEffect(() => {
    if (!loaded || !online) return;
    // The server decides whether the daily check is due.
    const check = () => void checkSwipe({ auto: true }).catch(() => {});
    // Not under an open form, whose figures were filled in from what was on screen.
    const update = () => {
      if (document.visibilityState === "visible" && !dialogOpen.current) refresh().catch(() => {});
    };
    check();
    const hourly = setInterval(check, 3_600_000);
    const often = setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(hourly);
      clearInterval(often);
      document.removeEventListener("visibilitychange", update);
    };
  }, [loaded, online, refresh, checkSwipe]);

  const openDialog = useCallback(
    (content: ReactNode) => setDialog({ id: ++dialogId.current, content }),
    [],
  );
  const closeDialog = useCallback(() => setDialog(null), []);

  /**
   * Applies `mutate` to a copy and saves it. State changes only once the server accepts the
   * save, so an error or a conflicting device leaves the screen showing the true stock.
   */
  const commit = useCallback(
    async (mutate: Mutation): Promise<boolean> => {
      if (saving.current || !current.current.inv) return false;
      const next = structuredClone(current.current.inv);
      let applied: string[] = [];
      try {
        mutate(next);
        upgradeInventory(next);
        // This change may be what a waiting Swipe invoice needed, e.g. packing just recorded.
        applied = settleInbox(next);
      } catch (e) {
        toast((e as Error).message);
        return false;
      }

      saving.current = true;
      setBusy(true);
      setStatus("Saving…");
      try {
        const response = await fetch("/api/inventory", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: await packJson({ revision: current.current.revision, data: next }),
        });
        if (response.status === 401) {
          // Stay on the page so nothing typed is lost.
          throw Error("You have been signed out. Sign in again in a new tab, then save here");
        }
        const body = await response.json();
        if (response.status === 409) {
          saving.current = false;
          await refresh();
          throw Error("Stock was just updated by Swipe or another device. Check the figures and save again");
        }
        if (!response.ok) throw Error(body.error || "Save failed");
        current.current = { inv: next, revision: body.revision };
        setInv(next);
        setStatus("● Data synced");
        setDialog(null);
        toast(applied.length ? `Saved. Stock also updated from Swipe ${applied.join(", ")}` : "Saved successfully");
        return true;
      } catch (e) {
        toast(`${(e as Error).message} — no changes saved.`);
        setStatus("Not saved");
        return false;
      } finally {
        saving.current = false;
        setBusy(false);
      }
    },
    [toast, refresh],
  );

  const signOut = async () => {
    await fetch("/api/session", { method: "DELETE" }).catch(() => {});
    location.assign("/login");
  };

  const updateSwipe = (patch: Partial<SwipeSession>) => setSwipe((s) => ({ ...s, ...patch }));

  return {
    inv, busy, error, online, signOut, status, message, dialog, toast, attempt, openDialog, closeDialog, commit,
    swipe, updateSwipe, checkSwipe, ...daily,
  };
}

type InventoryContext = ReturnType<typeof useInventoryState>;
const Context = createContext<InventoryContext | null>(null);

export function InventoryProvider({ children }: { children: ReactNode }) {
  return <Context value={useInventoryState()}>{children}</Context>;
}

export function useWorkspace() {
  const context = useContext(Context);
  if (!context) throw Error("InventoryProvider is missing");
  return context;
}

/** For pages and dialogs, which only render once the inventory has loaded. */
export function useInventory() {
  const context = useWorkspace();
  return { ...context, inv: context.inv! };
}
