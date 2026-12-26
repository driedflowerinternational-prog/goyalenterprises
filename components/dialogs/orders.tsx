"use client";

import { isBuiltIn } from "@/lib/customers";
import {
  allocationOptions,
  billingUnit,
  colourOptions,
  customerOptions,
  emptyRaw,
  findProduct,
  fmt,
  freeStock,
  itemName,
  kg,
  log,
  materialKey,
  materialName,
  onHand,
  orderLeft,
  poItemLabel,
  productName,
  productOptions,
  productsForSheet,
  reserved,
  round,
  setFinished,
  sheetOptions,
  shortId,
  toBilling,
  toKg,
  unitOptions,
} from "@/lib/domain";
import type { PlannedPurchase } from "@/lib/planning";
import type { Demand, Option, Product, PurchaseOrder, Unit } from "@/lib/types";
import { FormDialog, optional, required, str, useForm, wholePieces } from "../form";
import { useInventory } from "../inventory-provider";
import { PoEstimate } from "../po-estimate";
import { Field, Select } from "../ui";

export function DispatchDialog({ orderId = "" }: { orderId?: string }) {
  const { inv, commit } = useInventory();
  const first = findProduct(inv, inv.orders.find((o) => o.id === orderId)?.product) ?? inv.products[0];
  const { values: v, patch, bind } = useForm({
    product: first.id,
    unit: billingUnit(first) as string,
    qty: "",
    invoice: "",
    allocate: orderId,
  });
  const p = findProduct(inv, v.product)!;
  const unit = billingUnit(p);
  const enteredWeight = toKg(p, Number(v.qty), v.unit as Unit);
  const enteredQty = toBilling(p, Number(v.qty), v.unit as Unit);

  const save = () => {
    const entered = required(v.qty, "quantity");
    let qty = toBilling(p, entered, v.unit as Unit);
    if (qty == null || toKg(p, entered, v.unit as Unit) == null) {
      throw Error("Product weight or carton packing is missing.");
    }
    if (unit === "pcs") qty = Math.round(qty);
    const dispatched = qty;
    const invoice = v.invoice.trim();
    if (!invoice) throw Error("Enter the Swipe invoice reference.");
    if (inv.history.some((h) => h.type === "Dispatch" && h.ref === invoice && h.product === p.id)) {
      throw Error("This invoice/product is already recorded.");
    }
    commit((d) => {
      const order = d.orders.find((o) => o.id === v.allocate);
      if (order && orderLeft(order) < dispatched) throw Error("Dispatch exceeds remaining order");
      const fromReserved = v.allocate === "reserved";
      if (!fromReserved && dispatched > freeStock(d, p) + 1e-6) {
        throw Error("Not enough unreserved stock. Allocate to earlier reserved orders or reconcile first.");
      }
      setFinished(d, p, onHand(d, p) - dispatched, reserved(d, p) - (fromReserved ? dispatched : 0));
      if (order) order.delivered = round(order.delivered + dispatched);
      log(d, "Dispatch", productName(p), `${fmt(dispatched)} ${unit} · ${invoice}`, {
        ref: invoice,
        product: p.id,
        qty: dispatched,
        unit,
      });
    });
  };

  return (
    <FormDialog title="Record Swipe dispatch" action="Record dispatch" onSubmit={save}>
      <Select
        label="Product"
        {...bind("product")}
        onChange={(id) =>
          patch({ product: id, unit: billingUnit(findProduct(inv, id)!), allocate: "" })
        }
        options={productOptions(inv)}
      />
      <Select label="Quantity unit" {...bind("unit")} options={unitOptions} />
      <Field label="Quantity" {...bind("qty")} min={0.000001} required />
      <Field label="Swipe invoice reference" type="text" {...bind("invoice")} required />
      <Select label="Allocate to" {...bind("allocate")} options={allocationOptions(inv, p)} />
      <div className="full muted">
        {enteredWeight == null
          ? "Missing conversion specification"
          : `${fmt(enteredQty)} ${unit} / ${kg(enteredWeight)} output`}
        {` · Available ${fmt(freeStock(inv, p))} ${unit}`}
      </div>
    </FormDialog>
  );
}

export function CustomerOrderDialog({ orderId }: { orderId?: string }) {
  const { inv, commit } = useInventory();
  const order = inv.orders.find((o) => o.id === orderId);
  const { values: v, bind } = useForm({
    product: order?.product ?? inv.products[0].id,
    qty: str(order?.qty),
    due: order?.due ?? "",
    note: order?.note ?? "",
  });
  const p = findProduct(inv, v.product)!;
  const unit = billingUnit(p);

  const save = () => {
    const qty = required(v.qty, "quantity");
    if (unit === "pcs") wholePieces(qty);
    if (order && order.delivered > 0 && (qty < order.delivered || p.id !== order.product)) {
      throw Error("Cannot change a dispatched order's product or reduce below dispatched quantity");
    }
    commit((d) => {
      const next = {
        id: order?.id ?? shortId("CO"),
        product: p.id,
        qty,
        delivered: order?.delivered ?? 0,
        due: v.due,
        note: v.note,
      };
      if (order) d.orders[d.orders.findIndex((o) => o.id === order.id)] = next;
      else d.orders.push(next);
      log(d, "Customer order", productName(p), `${fmt(qty)} ${unit}`);
    });
  };

  return (
    <FormDialog title={order ? "Edit customer order" : "New customer order"} onSubmit={save}>
      <Select label="Product" {...bind("product")} options={productOptions(inv)} />
      <Field label="Order quantity (customer billing unit)" {...bind("qty")} min={0.000001} required />
      <Field label="Due date" type="date" {...bind("due")} />
      <Field label="Order reference / notes" type="text" {...bind("note")} />
      <div className="full muted">Billing unit: {unit}</div>
    </FormDialog>
  );
}

export function DemandDialog({ index }: { index?: number }) {
  const { inv, commit } = useInventory();
  const demand = index === undefined ? undefined : inv.demand[index];
  const { values: v, bind } = useForm({
    product: demand?.product ?? inv.products[0].id,
    unit: (demand?.unit ?? "kg") as string,
    low: str(demand?.low),
    high: str(demand?.high),
    note: demand?.note ?? "",
  });

  const save = () => {
    const low = optional(v.low);
    const high = optional(v.high) ?? low;
    if (low !== null && (low < 0 || high! < low)) throw Error("Invalid range");
    commit((d) => {
      const next: Demand = { product: v.product, unit: v.unit as Unit, low, high, note: v.note };
      if (index === undefined) d.demand.push(next);
      else d.demand[index] = next;
      log(
        d,
        "Demand",
        productName(findProduct(d, v.product)),
        low == null ? "Variable" : `${fmt(low)}–${fmt(high)} ${v.unit}`,
      );
    });
  };

  return (
    <FormDialog title="Recurring monthly demand" onSubmit={save}>
      <Select label="Product" {...bind("product")} options={productOptions(inv)} />
      <Select label="Unit" {...bind("unit")} options={unitOptions} />
      <Field label="Minimum (blank = variable)" {...bind("low")} min={0} />
      <Field label="Maximum" {...bind("high")} min={0} />
      <Field label="Notes" type="text" {...bind("note")} />
    </FormDialog>
  );
}

export function PurchaseOrderDialog({ poId, planned }: { poId?: string; planned?: PlannedPurchase }) {
  const { inv, commit } = useInventory();
  const po = inv.po.find((o) => o.id === poId);
  const { values: v, patch, bind } = useForm({
    supplier: po?.supplier ?? "",
    sheet: po?.key ?? planned?.key ?? "",
    item: po?.itemProduct ?? "",
    qty: str(po?.qty ?? planned?.netTarget ?? planned?.target),
    eta: po?.eta ?? "",
    note: po?.note ?? "",
  });
  const items = productsForSheet(inv, v.sheet);

  const save = () => {
    const qty = required(v.qty, "quantity");
    if (!v.supplier) throw Error("Choose a supplier");
    if (!v.sheet) throw Error("Choose the sheet you ordered.");
    if (v.item && !items.some((p) => p.id === v.item)) throw Error("Item does not match the chosen sheet.");
    if (
      po &&
      po.received > 0 &&
      (qty < po.received || v.supplier !== po.supplier || v.sheet !== po.key)
    ) {
      throw Error("Cannot change a received order's supplier/specification or reduce below receipts.");
    }
    commit((d) => {
      const next: PurchaseOrder = {
        ...po,
        id: po?.id ?? shortId("PO"),
        supplier: v.supplier,
        key: v.sheet,
        itemProduct: v.item,
        qty,
        received: po?.received ?? 0,
        eta: v.eta,
        note: v.note,
      };
      if (po) d.po[d.po.findIndex((o) => o.id === po.id)] = next;
      else d.po.push(next);
      log(
        d,
        "Purchase order",
        `${poItemLabel(d, next)} · ${materialName(next.key)}`,
        `${next.supplier} · ${kg(qty)} ordered`,
      );
    });
  };

  return (
    <FormDialog title={po ? "Edit supplier order" : "New supplier order"} onSubmit={save}>
      <Select
        label="Supplier"
        {...bind("supplier")}
        options={[["", "Choose supplier"], ...inv.suppliers.map((s): Option => [s, s])]}
      />
      <Select
        label="Sheet"
        {...bind("sheet")}
        onChange={(sheet) => patch({ sheet, item: "" })}
        options={[["", "Choose sheet"], ...sheetOptions(inv)]}
      />
      <Select
        label="Intended item (optional for shared sheets)"
        {...bind("item")}
        options={[
          ["", items.length > 1 ? "Shared sheet / not assigned" : "Auto-match from sheet"],
          ...items.map((p): Option => [p.id, itemName(p)]),
        ]}
      />
      <Field label="Ordered kg" {...bind("qty")} min={0.001} required />
      <Field label="Expected arrival" type="date" {...bind("eta")} />
      <Field label="Notes" type="text" {...bind("note")} />
      <div className="full calc-result">
        <strong>Estimated finished output</strong>
        <div style={{ marginTop: 8 }}>
          {Number(v.qty) > 0 ? (
            <PoEstimate order={{ key: v.sheet, itemProduct: v.item, qty: Number(v.qty) }} />
          ) : (
            <span className="muted">Enter ordered kg to estimate cartons.</span>
          )}
        </div>
      </div>
    </FormDialog>
  );
}

export function ProductDialog({ productId, customerId }: { productId?: string; customerId?: string }) {
  const { inv, commit } = useInventory();
  const p = findProduct(inv, productId);
  const { values: v, bind } = useForm({
    name: p?.name ?? "",
    customer: p?.customer ?? customerId ?? inv.customers[0]?.id ?? "",
    colour: p?.colour ?? "Clear",
    grams: str(p?.grams),
    width: str(p?.width),
    micron: str(p?.micron),
    waste: str(p?.waste),
    boxKg: str(p?.boxKg),
    boxPcs: str(p?.boxPcs),
  });

  const save = () => {
    if (
      p &&
      v.customer !== p.customer &&
      (onHand(inv, p) > 0 || inv.orders.some((o) => o.product === p.id))
    ) {
      throw Error("Create a separate product for a different customer.");
    }
    const customer = inv.customers.find((c) => c.id === v.customer);
    if (!customer) throw Error("Choose a customer.");
    const next: Product = {
      id: p?.id ?? shortId(v.customer.match(/[a-z]/i)?.[0].toUpperCase() ?? "C"),
      name: v.name.trim(),
      customer: v.customer,
      ...(!isBuiltIn(v.customer) && { billing: customer.unit }),
      colour: v.colour,
      grams: optional(v.grams),
      width: optional(v.width),
      micron: optional(v.micron),
      waste: optional(v.waste),
      boxKg: optional(v.boxKg),
      boxPcs: optional(v.boxPcs),
    };
    if (!next.name) throw Error("Product name required");
    commit((d) => {
      if (p) {
        d.products[d.products.findIndex((x) => x.id === p.id)] = next;
      } else {
        d.products.push(next);
        d.fg[next.id] = { qty: 0, reserved: 0 };
      }
      const key = materialKey(next);
      if (key) d.raw[key] ??= emptyRaw();
      log(
        d,
        "Product master",
        productName(next),
        "Specifications updated; old raw stock remains under its original specification.",
      );
    });
  };

  return (
    <FormDialog title={p ? "Edit product" : "Add product"} onSubmit={save}>
      <Field label="Product name" type="text" {...bind("name")} required />
      <Select label="Customer" {...bind("customer")} options={customerOptions(inv)} />
      <Select label="Colour" {...bind("colour")} options={colourOptions} />
      <Field label="Weight (g/piece)" {...bind("grams")} min={0.00001} />
      <Field label="Sheet width (mm)" {...bind("width")} min={1} />
      <Field label="Thickness (microns)" {...bind("micron")} min={1} />
      <Field label="Wastage %" {...bind("waste")} min={0} max={99} />
      <Field label="kg per carton" {...bind("boxKg")} min={0.001} />
      <Field label="pieces per carton" {...bind("boxPcs")} min={1} step={1} />
    </FormDialog>
  );
}
