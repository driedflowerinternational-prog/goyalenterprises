"use client";

import { PurchaseOrderDialog } from "@/components/dialogs/orders";
import { optional, str, useForm } from "@/components/form";
import { useInventory } from "@/components/inventory-provider";
import { Button, Card, Field, Heading, Metric, Num, Select, Table } from "@/components/ui";
import { findProduct, kg, materialName, productOptions, unitOptions } from "@/lib/domain";
import { calculatePurchase, orderRequirements } from "@/lib/planning";
import type { Unit } from "@/lib/types";

export default function PlannerPage() {
  const { inv, openDialog, toast } = useInventory();
  const { values: v, patch, bind } = useForm({
    product: inv.products[0].id,
    unit: "kg",
    qty: "1000",
    waste: str(inv.products[0].waste),
    buffer: str(inv.settings.buffer),
    round: str(inv.settings.round),
  });
  const plan = calculatePurchase(
    inv,
    findProduct(inv, v.product),
    optional(v.qty),
    v.unit as Unit,
    optional(v.waste),
    optional(v.buffer),
    optional(v.round),
  );

  const createPO = () => {
    if (!plan?.key) return toast("Select a product with complete specifications");
    const { key, target, netTarget } = plan;
    openDialog(<PurchaseOrderDialog planned={{ key, target, netTarget }} />);
  };

  return (
    <>
      <div className="twocol">
        <Card>
          <Heading title="Raw material calculator" />
          <div className="fields">
            <Select
              label="Product"
              {...bind("product")}
              onChange={(id) => patch({ product: id, waste: str(findProduct(inv, id)?.waste) })}
              options={productOptions(inv)}
            />
            <Select label="Finished quantity unit" {...bind("unit")} options={unitOptions} />
            <Field label="Finished quantity" {...bind("qty")} min={0} />
            <Field label="Wastage (%)" {...bind("waste")} min={0} max={99} />
            <Field label="Extra buffer (%)" {...bind("buffer")} min={0} />
            <Field label="Round purchase up to (kg)" {...bind("round")} min={1} />
          </div>
          <div className="calc-result">
            {plan ? (
              <>
                <Metric label="Finished output" value={kg(plan.output)} />
                <Metric label="Theoretical material" value={kg(plan.gross)} />
                <Metric label="Estimated scrap" value={kg(plan.gross - plan.output)} />
                <Metric label="Rounded gross purchase" value={kg(plan.target)} />
                <Metric label="Stock / incoming" value={`${kg(plan.stock)} / ${kg(plan.incoming)}`} />
                <Metric label="Rounded net purchase" value={kg(plan.netTarget)} />
              </>
            ) : (
              "Complete valid product specifications and quantities."
            )}
          </div>
          <div className="actions" style={{ marginTop: 12 }}>
            <Button className="primary" onClick={createPO}>
              Create purchase order
            </Button>
          </div>
        </Card>
        <Card>
          <Heading title="Planning rules" />
          <Metric label="Yield" value="100% − waste" />
          <Metric label="Required raw material" value="Output ÷ yield" />
          <p className="muted">
            Apply an optional buffer, then round up to the nearest purchasing increment. For example,
            1,000 kg output at 25% wastage requires 1,333.33 kg; rounding to 500 kg gives a 1,500 kg
            purchase target.
          </p>
          <p className="muted">
            Actual stock and expected receipts are shown separately. Unknown opening stock prevents an
            exact net recommendation.
          </p>
        </Card>
      </div>
      <Card>
        <Heading title="Confirmed-order material requirements" />
        <p className="muted">
          Gross remaining orders, before finished stock allocation. Shared sheet specifications are
          aggregated. Incoming POs are tentative and not available stock.
        </p>
        <Table headers={["Sheet", "Gross required", "Known stock", "Incoming", "Net after receipts"]}>
          {orderRequirements(inv).map((r) => (
            <tr key={r.key}>
              <td>{materialName(r.key)}</td>
              <Num>{kg(r.required)}</Num>
              <Num>{kg(r.stock)}</Num>
              <Num>{kg(r.incoming)}</Num>
              <Num>{kg(r.net)}</Num>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
