"use client";

import { useState, type ReactNode } from "react";
import { useInventory } from "./inventory-provider";

export const str = (value: string | number | null | undefined) => String(value ?? "");

/** Blank means "unknown", which is stored as null. */
export function optional(value: string): number | null {
  return value === "" ? null : Number(value);
}

export function required(value: string, label: string, allowZero = false): number {
  const n = optional(value);
  if (n === null || !Number.isFinite(n) || n < 0 || (!allowZero && n === 0)) {
    throw Error(`Enter a valid ${label}.`);
  }
  return n;
}

export function wholePieces(...values: number[]) {
  if (!values.every(Number.isInteger)) throw Error("Pieces must be whole numbers");
}

/** String-valued form state. `bind` connects a field to a <Field> or <Select>. */
export function useForm<T extends Record<string, string>>(initial: T) {
  const [values, setValues] = useState(initial);
  const patch = (change: Partial<T>) => setValues((v) => ({ ...v, ...change }));
  const bind = (id: keyof T & string) => ({
    id,
    value: values[id],
    onChange: (value: string) => patch({ [id]: value } as Partial<T>),
  });
  return { values, patch, bind };
}

export function FormDialog({
  title,
  action = "Save",
  onSubmit,
  children,
}: {
  title: string;
  action?: string;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const { attempt, closeDialog } = useInventory();
  return (
    <>
      <div className="modalhead">
        <h2>{title}</h2>
        <button type="button" aria-label="Close" onClick={closeDialog}>
          ×
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          attempt(onSubmit);
        }}
      >
        <div className="fields">{children}</div>
        <div className="actions" style={{ marginTop: 19, marginBottom: 0 }}>
          <button type="submit" className="primary">
            {action}
          </button>
          <button type="button" className="ghost" onClick={closeDialog}>
            Cancel
          </button>
        </div>
      </form>
    </>
  );
}
