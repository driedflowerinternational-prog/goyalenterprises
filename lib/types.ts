import type { SwipeDocument } from "./swipe";

export type Unit = "kg" | "pcs" | "boxes";
export type Option = readonly [value: string, label: string];

export interface Customer {
  id: string;
  name: string;
  unit: "kg" | "pcs";
  note: string;
}

export interface Product {
  id: string;
  customer: string;
  /** Billing unit of an added customer; the original three have a fixed rule. */
  billing?: Customer["unit"];
  name: string;
  colour: string;
  grams: number | null;
  width: number | null;
  micron: number | null;
  waste: number | null;
  boxKg: number | null;
  boxPcs: number | null;
}

/** `null` always means "unknown"; the deltas record changes since an unknown opening. */
export interface RawEntry {
  kg: number | null;
  delta: number;
  rolls: number | null;
  rollDelta?: number;
}

export interface FinishedEntry {
  qty: number;
  reserved: number;
}

export interface ScrapEntry {
  kg: number | null;
  delta: number;
  rate: number;
}

export interface CustomerOrder {
  id: string;
  product: string;
  qty: number;
  delivered: number;
  due: string;
  note: string;
}

export interface PurchaseOrder {
  id: string;
  supplier: string;
  key: string;
  itemProduct?: string;
  qty: number;
  received: number;
  receivedRolls?: number;
  eta: string;
  note: string;
  swipeHash?: string;
  swipeIndex?: number;
}

export interface Demand {
  product: string;
  low: number | null;
  high: number | null;
  unit: Unit;
  note: string;
}

export interface HistoryEntry {
  date: string;
  /** Exact time it was saved; missing on older entries. */
  at?: string;
  type: string;
  item: string;
  detail: string;
  ref?: string;
  key?: string;
  supplier?: string;
  product?: string;
  colour?: string;
  qty?: number;
  unit?: string;
  rolls?: number | null;
  po?: string;
  swipeHash?: string;
}

export type DailyType = "roll" | "pack";

export interface DailyRow {
  product: string;
  ref: string;
  qty: number | null;
  unit: Unit;
  machine: string;
  source: string;
  original?: string;
  heading?: string;
  evidence?: string;
}

export interface SavedDailyRow extends DailyRow {
  qty: number;
  identity?: string;
  key?: string;
  native?: number;
  weight?: number;
  gross?: number;
}

export interface DailyBatch {
  id: string;
  date: string;
  type: DailyType;
  lot: string;
  rows: SavedDailyRow[];
  fingerprint: string;
  signature: string;
  source: string;
  machine: string;
}

export interface PackagingItem {
  id: string;
  name: string;
  unit: string;
  qty: number | null;
  delta: number;
}

export interface SwipeImport {
  hash: string;
  index: number;
  serial: string;
  type: string;
  date: string;
  item: string;
  at?: string;
  /** Total and lines when applied, to notice a later edit in Swipe. */
  amount?: string;
  signature?: string;
  /** What it did to stock, so that it can be undone. Missing if it cannot be. */
  effect?: { product?: string; colour?: string; qty: number; order?: string; fromReserved?: boolean };
  /** The user chose to keep it although Swipe says it is cancelled. */
  settled?: boolean;
}

/** A Swipe document waiting for its stock change. */
export interface InboxEntry {
  doc: SwipeDocument;
  kind: "new" | "partial" | "changed" | "cancelled";
  reason: string;
  /** When Swipe told us it was created; unknown if the daily check found it. */
  createdAt?: string;
}

export interface Inventory {
  schema: 1;
  products: Product[];
  raw: Record<string, RawEntry>;
  fg: Record<string, FinishedEntry>;
  scrap: Record<string, ScrapEntry>;
  orders: CustomerOrder[];
  po: PurchaseOrder[];
  demand: Demand[];
  history: HistoryEntry[];
  /** Swipe documents dated before `openingDate` are already part of the opening count. */
  settings: { round: number; buffer: number; openingDate?: string; swipeAuto?: boolean };
  wip: Record<string, number>;
  daily: DailyBatch[];
  packaging: PackagingItem[];
  swipeImports: SwipeImport[];
  swipeInbox: InboxEntry[];
  /** Product chosen for an invoice item the app could not match: "party|item" -> product ID. */
  swipeMap: Record<string, string>;
  swipeSync: { checkedAt?: string; purchasesAt?: string; notifiedAt?: string; error?: string };
  suppliers: string[];
  customers: Customer[];
}
