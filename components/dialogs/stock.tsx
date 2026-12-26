"use client";

import {
  billingUnit,
  changePackaging,
  changeRawKg,
  changeRollCount,
  changeScrap,
  colourOptions,
  emptyRaw,
  findProduct,
  fmt,
  kg,
  log,
  materialName,
  materialOptions,
  money,
  onHand,
  poItemLabel,
  poLeft,
  productName,
  productOptions,
  rawEntry,
  reserved,
  round,
  setFinished,
  shortId,
} from "@/lib/domain";
import type { Inventory, Option } from "@/lib/types";
import { FormDialog, optional, required, str, useForm, wholePieces } from "../form";
import { useInventory } from "../inventory-provider";
import { Field, Select } from "../ui";

const supplierOptions = (inv: Inventory): Option[] => inv.suppliers.map((s) => [s, s]);
const reasonField = { reason: "Physical reconciliation" };

export function ReceiveRollsDialog({ poId = "" }: { poId?: string }) {
  const { inv, commit } = useInventory();
  const initial = inv.po.find((o) => o.id === poId);
  const { values: v, patch, bind } = useForm({
    supplier: initial?.supplier ?? inv.suppliers[0] ?? "",
    sheet: initial?.key ?? materialOptions(inv)[0]?.[0] ?? "",
    po: poId,
    received: "",
    rolls: "",
    ref: "",
  });

  const save = () => {
    const qty = required(v.received, "received weight");
    const rolls = optional(v.rolls);
    const ref = v.ref.trim();
    if (rolls !== null && (!Number.isInteger(rolls) || rolls <= 0)) {
      throw Error("Enter a positive whole roll count.");
    }
    const po = inv.po.find((o) => o.id === v.po);
    if (po && (po.key !== v.sheet || po.supplier !== v.supplier || qty > poLeft(po) + 1e-6)) {
      throw Error("Receipt does not match outstanding purchase order");
    }
    if (
      ref &&
      inv.history.some(
        (h) => h.type === "Receipt" && h.ref === ref && h.key === v.sheet && h.supplier === v.supplier,
      )
    ) {
      throw Error("Receipt already recorded.");
    }
    commit((d) => {
      changeRawKg(d, v.sheet, qty);
      changeRollCount(d.raw[v.sheet], rolls);
      const order = d.po.find((o) => o.id === v.po);
      if (order) {
        order.received = round(order.received + qty);
        if (rolls !== null) order.receivedRolls = (order.receivedRolls || 0) + rolls;
      }
      const detail = [v.supplier, kg(qty), rolls !== null && `${rolls} rolls`, ref];
      log(d, "Receipt", materialName(v.sheet), detail.filter(Boolean).join(" · "), {
        ref,
        key: v.sheet,
        supplier: v.supplier,
        rolls,
        qty,
        po: order?.id ?? "",
      });
    });
  };

  return (
    <FormDialog title="Receive raw material" action="Receive" onSubmit={save}>
      <Select label="Supplier" {...bind("supplier")} options={supplierOptions(inv)} />
      <Select label="Sheet specification" {...bind("sheet")} options={materialOptions(inv)} />
      <Select
        label="Purchase order"
        {...bind("po")}
        onChange={(id) => {
          const po = inv.po.find((o) => o.id === id);
          patch(po ? { po: id, sheet: po.key, supplier: po.supplier } : { po: id });
        }}
        options={[
          ["", "Direct receipt"],
          ...inv.po
            .filter((o) => poLeft(o) > 0)
            .map((o): Option => [
              o.id,
              [o.id, o.supplier, poItemLabel(inv, o), materialName(o.key)].join(" · "),
            ]),
        ]}
      />
      <Field label="Received kg" {...bind("received")} min={0.001} required />
      <Field label="Rolls (blank makes the roll count unknown)" {...bind("rolls")} min={0} step={1} />
      <Field label="Supplier invoice reference" type="text" {...bind("ref")} />
    </FormDialog>
  );
}

export function ReconcileRollsDialog({ sheet }: { sheet: string }) {
  const { inv, commit } = useInventory();
  const entry = rawEntry(inv, sheet);
  const { values: v, bind } = useForm({ rolls: str(entry.rolls), qty: str(entry.kg), ...reasonField });

  const save = () => {
    const qty = optional(v.qty);
    const rolls = optional(v.rolls);
    if (qty === null && rolls === null) throw Error("Enter at least one actual stock measure.");
    if (rolls !== null && (!Number.isInteger(rolls) || rolls < 0)) {
      throw Error("Roll count must be a whole number.");
    }
    if (qty !== null && (!Number.isFinite(qty) || qty < 0)) throw Error("Invalid kg.");
    commit((d) => {
      d.raw[sheet] = {
        kg: qty,
        delta: qty === null ? entry.delta : 0,
        rolls,
        rollDelta: rolls === null ? entry.rollDelta : 0,
      };
      log(
        d,
        "Raw reconciliation",
        materialName(sheet),
        `${kg(entry.kg)} → ${kg(qty)} · ${fmt(rolls, 0)} rolls · ${v.reason}`,
      );
    });
  };

  return (
    <FormDialog title={`Reconcile ${materialName(sheet)}`} onSubmit={save}>
      <Field label="Actual roll count" {...bind("rolls")} min={0} step={1} />
      <Field label="Physical stock (kg, blank if unknown)" {...bind("qty")} min={0} />
      <Field label="Reason" type="text" {...bind("reason")} required />
    </FormDialog>
  );
}

export function NewSheetDialog() {
  const { inv, commit } = useInventory();
  const { values: v, bind } = useForm({ colour: "Clear", width: "", micron: "" });

  const save = () => {
    const key = `${v.colour}|${required(v.width, "width")}|${required(v.micron, "micron")}`;
    if (inv.raw[key]) throw Error("Specification already exists");
    commit((d) => {
      d.raw[key] = emptyRaw();
      log(d, "Raw specification", materialName(key), "Created");
    });
  };

  return (
    <FormDialog title="Add sheet specification" onSubmit={save}>
      <Select label="Colour" {...bind("colour")} options={colourOptions} />
      <Field label="Width (mm)" {...bind("width")} min={1} required />
      <Field label="Thickness (micron)" {...bind("micron")} min={1} required />
    </FormDialog>
  );
}

export function ReconcileProcessedDialog({ productId }: { productId: string }) {
  const { inv, commit } = useInventory();
  const { values: v, bind } = useForm({ qty: str(inv.wip[productId]), ...reasonField });

  const save = () => {
    const qty = required(v.qty, "quantity", true);
    commit((d) => {
      d.wip[productId] = qty;
      log(
        d,
        "Processed balance reconciliation",
        productName(findProduct(d, productId)),
        `${kg(qty)} · ${v.reason} · does not affect raw stock`,
      );
    });
  };

  return (
    <FormDialog title="Reconcile processed balance" onSubmit={save}>
      <Field label="Processed raw-equivalent kg" {...bind("qty")} min={0} required />
      <Field label="Reason" type="text" {...bind("reason")} required />
    </FormDialog>
  );
}

export function ReconcileFinishedDialog({ productId }: { productId?: string }) {
  const { inv, commit } = useInventory();
  const first = findProduct(inv, productId) ?? inv.products[0];
  const { values: v, patch, bind } = useForm({
    product: first.id,
    qty: str(onHand(inv, first)),
    reserve: str(reserved(inv, first)),
    ...reasonField,
  });
  const p = findProduct(inv, v.product)!;
  const unit = billingUnit(p);

  const save = () => {
    const qty = required(v.qty, "quantity", true);
    const reserve = required(v.reserve, "reserved quantity", true);
    if (unit === "pcs") wholePieces(qty, reserve);
    commit((d) => {
      setFinished(d, p, qty, reserve);
      log(
        d,
        "Finished reconciliation",
        productName(p),
        `${fmt(qty)} ${unit} · ${fmt(reserve)} reserved · ${v.reason}`,
      );
    });
  };

  return (
    <FormDialog title="Reconcile finished stock" onSubmit={save}>
      <Select
        label="Product"
        {...bind("product")}
        onChange={(id) => {
          const next = findProduct(inv, id)!;
          patch({ product: id, qty: str(onHand(inv, next)), reserve: str(reserved(inv, next)) });
        }}
        options={productOptions(inv)}
      />
      <Field label="Physical quantity (billing unit)" {...bind("qty")} min={0} required />
      <Field label="Reserved for earlier orders" {...bind("reserve")} min={0} required />
      <Field label="Reason" type="text" {...bind("reason")} required />
      <div className="full muted">Billing unit: {unit}</div>
    </FormDialog>
  );
}

export function ReconcileScrapDialog({ colour }: { colour: string }) {
  const { inv, commit } = useInventory();
  const entry = inv.scrap[colour];
  const { values: v, bind } = useForm({ qty: str(entry.kg), rate: str(entry.rate) });

  const save = () => {
    const qty = required(v.qty, "quantity", true);
    const rate = required(v.rate, "rate", true);
    commit((d) => {
      d.scrap[colour] = { kg: qty, delta: 0, rate };
      log(d, "Scrap reconciliation", colour, `${kg(qty)} at ${money(rate)}/kg`);
    });
  };

  return (
    <FormDialog title={`Reconcile ${colour} scrap`} onSubmit={save}>
      <Field label="Physical scrap (kg)" {...bind("qty")} min={0} required />
      <Field label="Sale rate (₹/kg)" {...bind("rate")} min={0} required />
    </FormDialog>
  );
}

export function ScrapSaleDialog() {
  const { inv, commit } = useInventory();
  const { values: v, patch, bind } = useForm({
    colour: "Clear",
    buyer: inv.suppliers[0] ?? "",
    qty: "",
    rate: str(inv.scrap.Clear.rate),
    ref: "",
  });

  const save = () => {
    const qty = required(v.qty, "quantity");
    const rate = required(v.rate, "rate", true);
    const ref = v.ref.trim();
    if (!ref) throw Error("Enter the Swipe invoice reference.");
    if (inv.history.some((h) => h.type === "Scrap sale" && h.ref === ref && h.colour === v.colour)) {
      throw Error("Invoice already recorded");
    }
    const stock = inv.scrap[v.colour].kg;
    if (stock !== null && stock < qty && !confirm("Sale exceeds estimated scrap. Continue?")) return;
    commit((d) => {
      changeScrap(d, v.colour, -qty);
      log(d, "Scrap sale", v.colour, [v.buyer, kg(qty), money(qty * rate), ref].join(" · "), {
        ref,
        colour: v.colour,
      });
    });
  };

  return (
    <FormDialog title="Record scrap sale" action="Record sale" onSubmit={save}>
      <Select
        label="Colour"
        {...bind("colour")}
        onChange={(colour) => patch({ colour, rate: str(inv.scrap[colour].rate) })}
        options={colourOptions}
      />
      <Select label="Buyer / supplier" {...bind("buyer")} options={supplierOptions(inv)} />
      <Field label="Quantity (kg)" {...bind("qty")} min={0.01} required />
      <Field label="Rate (₹/kg)" {...bind("rate")} min={0} required />
      <Field label="Swipe invoice reference" type="text" {...bind("ref")} required />
    </FormDialog>
  );
}

export function PackagingTransactionDialog({ itemId }: { itemId?: string }) {
  const { inv, commit } = useInventory();
  const { values: v, bind } = useForm({
    item: itemId ?? inv.packaging[0]?.id ?? "",
    type: "receipt",
    qty: "",
    note: "",
  });

  const save = () => {
    const qty = required(v.qty, "quantity", true);
    const item = inv.packaging.find((x) => x.id === v.item);
    if (!item) throw Error("Select a packaging item.");
    if (
      v.type === "use" &&
      item.qty !== null &&
      qty > item.qty &&
      !confirm("Usage exceeds recorded stock. Record estimated deficit?")
    ) {
      return;
    }
    commit((d) => {
      if (v.type === "adjust") {
        Object.assign(d.packaging.find((x) => x.id === v.item)!, { qty, delta: 0 });
      } else {
        changePackaging(d, v.item, v.type === "receipt" ? qty : -qty);
      }
      log(d, `Packaging ${v.type}`, item.name, `${fmt(qty)} ${item.unit} · ${v.note}`);
    });
  };

  return (
    <FormDialog title="Packaging transaction" onSubmit={save}>
      <Select
        label="Item"
        {...bind("item")}
        options={inv.packaging.map((x) => [x.id, `${x.name} · ${x.unit}`])}
      />
      <Select
        label="Transaction"
        {...bind("type")}
        options={[
          ["receipt", "Receipt"],
          ["use", "Used"],
          ["adjust", "Physical stock reconciliation"],
        ]}
      />
      <Field label="Quantity" {...bind("qty")} min={0} required />
      <Field label="Reference / notes" type="text" {...bind("note")} />
    </FormDialog>
  );
}

export function NewPackagingDialog() {
  const { commit } = useInventory();
  const { values: v, bind } = useForm({ name: "", unit: "pcs", qty: "" });

  const save = () => {
    const name = v.name.trim();
    const unit = v.unit.trim();
    if (!name || !unit) throw Error("Name and unit required");
    commit((d) => {
      d.packaging.push({ id: shortId("PK"), name, unit, qty: optional(v.qty), delta: 0 });
      log(d, "Packaging item", name, "Created");
    });
  };

  return (
    <FormDialog title="Add packaging item" onSubmit={save}>
      <Field label="Item name / size" type="text" {...bind("name")} required />
      <Field label="Stock unit" type="text" {...bind("unit")} required />
      <Field label="Opening quantity (blank = unknown)" {...bind("qty")} min={0} />
    </FormDialog>
  );
}
