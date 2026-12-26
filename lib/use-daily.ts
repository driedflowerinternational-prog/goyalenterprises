import { useState } from "react";
import type { DailyRow, DailyType, Unit } from "./types";

export interface DailyDraft {
  type: DailyType;
  machine: string;
  date: string;
  lot: string;
  unit: Unit;
  defaultProduct: string;
  reserve: string;
  carton: string;
  cartonsUsed: string;
  text: string;
  rows: DailyRow[];
  skipped: string[];
  photo: File | null;
  photoUrl: string;
  fingerprint: string;
  status: string;
  scanning: boolean;
  /** Changes when the list is cleared, to reset the browser's file picker. */
  pickerKey: number;
}

/** Everything belonging to one list; cleared after saving or switching section. */
export const emptyList = {
  text: "",
  rows: [] as DailyRow[],
  skipped: [] as string[],
  photo: null,
  photoUrl: "",
  fingerprint: "",
  status: "Check the detected lines before saving.",
};

/** Unsaved daily entry. Lives above the pages so it survives navigation. */
export function useDailyDraft() {
  const [daily, setDaily] = useState<DailyDraft>({
    ...emptyList,
    type: "roll",
    machine: "M1",
    date: "",
    lot: "",
    unit: "boxes",
    defaultProduct: "",
    reserve: "no",
    carton: "",
    cartonsUsed: "",
    scanning: false,
    pickerKey: 0,
  });
  const updateDaily = (patch: Partial<DailyDraft>) => setDaily((d) => ({ ...d, ...patch }));

  const clearDaily = (patch: Partial<DailyDraft> = {}) => {
    if (daily.photoUrl) URL.revokeObjectURL(daily.photoUrl);
    updateDaily({
      ...emptyList,
      pickerKey: patch.photo ? daily.pickerKey : daily.pickerKey + 1,
      ...patch,
    });
  };

  /** Changes section, asking before unsaved rows are discarded. Returns false if refused. */
  const switchDaily = (type: DailyType, machine = daily.machine) => {
    if (type === daily.type && machine === daily.machine) return true;
    if (daily.scanning) throw Error("Wait for the photo scan to finish.");
    if (daily.rows.length && !confirm("Discard unsaved lines in this section?")) return false;
    clearDaily({ type, machine, lot: "", defaultProduct: "" });
    return true;
  };

  return { daily, updateDaily, clearDaily, switchDaily };
}
