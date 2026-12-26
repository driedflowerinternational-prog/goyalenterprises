import "server-only";
import { isOnline } from "./config";

/** Supabase when online, the SQLite file on this computer otherwise. */
export const database = () => (isOnline() ? import("./supabase") : import("./sqlite"));
