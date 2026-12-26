import "server-only";
import { createClient } from "@supabase/supabase-js";
import { seed } from "@/lib/seed";
import { onlineConfig } from "./config";

async function rpc(name: string, args?: object): Promise<any> {
  const { url, secretKey } = onlineConfig();
  const client = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.rpc(name, args);
  if (error) {
    console.error(`Supabase ${name} failed:`, error.code, error.message);
    throw new Error("The online database could not be reached. Try again in a moment.");
  }
  return data;
}

export const readInventory = async (): Promise<{ data: any; revision: number }> =>
  (await rpc("load_inventory")) ?? (await rpc("load_inventory", { p_seed: seed() }));

export const writeInventory = (data: unknown, revision: number): Promise<number | null> =>
  rpc("save_inventory", { p_data: data, p_revision: revision });

export const listRestorePoints = () => rpc("list_restore_points");
export const readRestorePoint = (revision: number) =>
  rpc("read_restore_point", { p_revision: revision });
/** Online copies are the restore points; there is no backup folder. */
export const getBackupStatus = () => null;
