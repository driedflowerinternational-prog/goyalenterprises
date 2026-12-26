"use client";

import { useState } from "react";
import { useInventory } from "@/components/inventory-provider";
import { Actions, Button, Card, Field, Heading, Muted, Table } from "@/components/ui";
import { billingUnit, customerName, materialName, productName, productsForSheet } from "@/lib/domain";
import { applyStockCount, countField, type CountEdits } from "@/lib/stock-count";

export default function StockCountPage() {
  const { inv, commit } = useInventory();
  const [edits, setEdits] = useState<CountEdits>({});
  const [note, setNote] = useState("Physical count");
  const count = Object.keys(edits).length;

  const input = (key: string, current: number | null, label: string, whole = false) => {
    const saved = String(current ?? "");
    return (
      <td>
        <input
          type="number"
          className="row-control"
          style={{ width: 130, borderColor: key in edits ? "var(--teal)" : undefined }}
          aria-label={label}
          placeholder="Unknown"
          min={0}
          step={whole ? 1 : "any"}
          value={edits[key] ?? saved}
          onChange={(e) => {
            const { [key]: _, ...rest } = edits;
            setEdits(e.target.value === saved ? rest : { ...rest, [key]: e.target.value });
          }}
        />
      </td>
    );
  };

  const save = async () => {
    if (await commit((d) => applyStockCount(d, edits, note))) setEdits({});
  };
  const saveBar = (
    <Actions>
      <Button className="primary" disabled={!count} onClick={save}>
        Save count
      </Button>
      <Button disabled={!count} onClick={() => setEdits({})}>
        Discard changes
      </Button>
      <span className="muted">
        {count ? `${count} figure${count === 1 ? "" : "s"} changed, not saved yet` : "No changes"}
      </span>
    </Actions>
  );

  return (
    <div className="stack">
      <Card>
        <Heading title="Enter what is physically in the factory" />
        <p className="muted">
          Type over the figures that are different and save once. Everything you leave alone stays as it
          is. Leave rolls or kg blank when you do not know them; use 0 only when there is none.
        </p>
        <div className="fields">
          <Field label="Note for the activity register" id="count-note" type="text" value={note} onChange={setNote} />
        </div>
        <div style={{ marginTop: 14 }}>{saveBar}</div>
      </Card>

      <Card>
        <Heading title="Rolls" />
        <Table headers={["Sheet", "Rolls", "Kg"]}>
          {Object.entries(inv.raw)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, a]) => {
              const name = materialName(key);
              return (
                <tr key={key}>
                  <td>
                    <strong>{name}</strong>
                    <Muted>
                      {productsForSheet(inv, key)
                        .map((p) => `${p.name} · ${customerName(p)}`)
                        .join(", ") || "Historical specification"}
                    </Muted>
                  </td>
                  {input(countField("raw", key, "rolls"), a.rolls, `${name} rolls`, true)}
                  {input(countField("raw", key, "kg"), a.kg, `${name} kg`)}
                </tr>
              );
            })}
        </Table>
      </Card>

      <Card>
        <Heading title="Finished goods" />
        <Table headers={["Product", "Unit", "On hand", "Of which reserved"]}>
          {inv.products.map((p) => {
            const whole = billingUnit(p) === "pcs";
            const stock = inv.fg[p.id] ?? { qty: 0, reserved: 0 };
            return (
              <tr key={p.id}>
                <td>
                  <strong>{productName(p)}</strong>
                </td>
                <td>{billingUnit(p)}</td>
                {input(countField("fg", p.id, "qty"), stock.qty, `${productName(p)} on hand`, whole)}
                {input(countField("fg", p.id, "reserved"), stock.reserved, `${productName(p)} reserved`, whole)}
              </tr>
            );
          })}
        </Table>
      </Card>

      <Card>
        <Heading title="Scrap and packaging" />
        <Table headers={["Item", "Unit", "On hand"]}>
          {[
            ...Object.entries(inv.scrap).map(([colour, a]) => (
              <tr key={colour}>
                <td>
                  <strong>{colour} PET scrap</strong>
                </td>
                <td>kg</td>
                {input(countField("scrap", colour, "kg"), a.kg, `${colour} scrap kg`)}
              </tr>
            )),
            ...inv.packaging.map((x) => (
              <tr key={x.id}>
                <td>
                  <strong>{x.name}</strong>
                </td>
                <td>{x.unit}</td>
                {input(countField("pack", x.id, "qty"), x.qty, x.name)}
              </tr>
            )),
          ]}
        </Table>
        {saveBar}
      </Card>
    </div>
  );
}
