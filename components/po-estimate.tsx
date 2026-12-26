"use client";

import { cartonEstimate, fmt, kg, poItems } from "@/lib/domain";
import type { PurchaseOrder } from "@/lib/types";
import { useInventory } from "./inventory-provider";
import { Badge, Muted } from "./ui";

/** Finished cartons expected from an order. Shared sheets list one alternative per product. */
export function PoEstimate({ order }: { order: Pick<PurchaseOrder, "key" | "itemProduct" | "qty"> }) {
  const { inv } = useInventory();
  const items = poItems(inv, order);
  if (!items.length) return <span className="muted">Item not mapped</span>;
  return (
    <>
      {items.map((p) => {
        const e = cartonEstimate(p, order.qty);
        return (
          <div key={p.id} className="po-yield-row">
            {items.length > 1 && <Muted>{p.name}</Muted>}
            {e.error ? (
              <>
                <span className="muted">{e.error}</span>
                {e.netKg != null && <Muted>{kg(e.netKg)} expected</Muted>}
              </>
            ) : (
              <>
                <strong className="po-yield-value">{fmt(e.cartons, 0)} cartons</strong>
                <Muted>
                  {kg(e.netKg)} expected · {fmt(p.waste)}% waste
                </Muted>
                {e.leftKg! > 0.005 && <Muted>{kg(e.leftKg)} remaining</Muted>}
              </>
            )}
          </div>
        );
      })}
      {items.length > 1 && <Badge>Alternatives, not additive</Badge>}
    </>
  );
}
