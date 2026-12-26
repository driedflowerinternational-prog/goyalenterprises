"use client";

import { useRouter } from "next/navigation";
import { ReconcileProcessedDialog } from "@/components/dialogs/stock";
import { useInventory } from "@/components/inventory-provider";
import { Button, Card, Heading, LinkButton, Num, Table } from "@/components/ui";
import { kg, productName } from "@/lib/domain";

export default function ProductionPage() {
  const { inv, openDialog, attempt, switchDaily } = useInventory();
  const router = useRouter();

  return (
    <>
      <Card>
        <Heading title="Processed material awaiting packaging">
          <LinkButton href="/daily-uploads" className="primary">
            Record roll or packaging upload
          </LinkButton>
        </Heading>
        <p className="muted">
          Estimated raw-equivalent kg from confirmed forming lists. Packaging matches it where possible,
          never deducting raw rolls again.
        </p>
        <Table headers={["Product", "Processed kg equivalent", "Estimated finished yield", ""]}>
          {inv.products
            .filter((p) => inv.wip[p.id] > 0)
            .map((p) => (
              <tr key={p.id}>
                <td>{productName(p)}</td>
                <Num>{kg(inv.wip[p.id])}</Num>
                <Num>{kg(p.waste === null ? null : inv.wip[p.id] * (1 - p.waste / 100))}</Num>
                <td>
                  <Button onClick={() => openDialog(<ReconcileProcessedDialog productId={p.id} />)}>
                    Reconcile
                  </Button>
                </td>
              </tr>
            ))}
        </Table>
      </Card>
      <div className="section">
        <Card>
          <Heading title="Finished production">
            <Button
              className="primary"
              onClick={() => attempt(() => { if (switchDaily("pack")) router.push("/daily-uploads"); })}
            >
              Packaging upload
            </Button>
          </Heading>
          <p className="muted">
            Upload packaged output. Forming pages record actual rolls consumed; packaging increases
            finished stock without deducting raw material again.
          </p>
          <Table headers={["Date", "Product", "Details"]}>
            {inv.history
              .filter((h) => h.type === "Production" || h.type === "Packaging")
              .map((h, i) => (
                <tr key={i}>
                  <td>{h.date}</td>
                  <td>{h.item}</td>
                  <td>{h.detail}</td>
                </tr>
              ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
