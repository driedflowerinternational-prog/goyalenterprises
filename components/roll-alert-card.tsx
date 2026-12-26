"use client";

import { incomingKg, kg, poLeft, RAJA_DONUT_KEY, rawEntry } from "@/lib/domain";
import { rollAlert } from "@/lib/planning";
import { ReconcileRollsDialog } from "./dialogs/stock";
import { useInventory } from "./inventory-provider";
import { Button, Card, Heading, Metric, Muted } from "./ui";

export function RollAlertCard() {
  const { inv, openDialog } = useInventory();
  const alert = rollAlert(inv);
  return (
    <Card className={`alert-card ${alert.level}`}>
      <Heading title={alert.title}>
        <Button onClick={() => openDialog(<ReconcileRollsDialog sheet={RAJA_DONUT_KEY} />)}>
          Update stock
        </Button>
      </Heading>
      <Muted>{alert.detail}</Muted>
      <Metric label="Raja Donut sheet on hand" value={kg(rawEntry(inv, RAJA_DONUT_KEY).kg)} />
      <Metric label="Raja Donut sheet incoming (Amber 515 × 185)" value={kg(incomingKg(inv, RAJA_DONUT_KEY))} />
      <Metric
        label="All sheets incoming, from every open PO"
        value={kg(inv.po.reduce((sum, o) => sum + poLeft(o), 0))}
      />
    </Card>
  );
}
