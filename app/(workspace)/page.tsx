"use client";

import { useRouter } from "next/navigation";
import { CustomerDialog } from "@/components/dialogs/customers";
import { DispatchDialog } from "@/components/dialogs/orders";
import { ReceiveRollsDialog } from "@/components/dialogs/stock";
import { useInventory } from "@/components/inventory-provider";
import { RollAlertCard } from "@/components/roll-alert-card";
import { Actions, Badge, Button, Card, Heading, LinkButton, Metric, Muted, Stat } from "@/components/ui";
import {
  billingUnit,
  customerName,
  findProduct,
  fmt,
  kg,
  materialName,
  onHand,
  orderLeft,
  poItemLabel,
  poLeft,
  reserved,
} from "@/lib/domain";
import { materialPlan } from "@/lib/planning";

export default function DashboardPage() {
  const { inv, openDialog, attempt, switchDaily } = useInventory();
  const router = useRouter();
  const plan = materialPlan(inv);
  const sheets = Object.entries(inv.raw);
  const openOrders = inv.orders.filter((o) => orderLeft(o) > 0);
  const openPOs = inv.po.filter((o) => poLeft(o) > 0);

  return (
    <>
      {inv.swipeInbox.length > 0 && (
        <div className="notice" style={{ marginTop: 0 }}>
          <div className="titlebar" style={{ margin: 0 }}>
            <strong>
              {inv.swipeInbox.length} Swipe document{inv.swipeInbox.length === 1 ? " needs" : "s need"} your attention
              before stock is updated
            </strong>
            <LinkButton href="/swipe-import">Open</LinkButton>
          </div>
        </div>
      )}
      <div className="alert-grid separate">
        <RollAlertCard />
        <Card>
          <Heading title="Purchasing plan">
            <LinkButton href="/purchasing-alerts">View recommendations</LinkButton>
          </Heading>
          <Metric
            label="Sheet shortages after incoming POs"
            value={plan.rows.filter((r) => r.target !== null && r.target > 0).length}
          />
          <Metric
            label="Unknown stock needing confirmation"
            value={plan.rows.filter((r) => r.stock === null).length}
          />
          <div className="actions" style={{ margin: "12px 0 0" }}>
            <LinkButton href="/daily-uploads" className="primary">
              Machine & packaging uploads
            </LinkButton>
            <LinkButton href="/roll-stock">Roll stock</LinkButton>
            <LinkButton href="/swipe-import">Swipe import</LinkButton>
          </div>
        </Card>
      </div>

      <div className="stats">
        <Stat
          label="Known sheet stock"
          value={kg(sheets.reduce((sum, [, a]) => sum + (a.kg ?? 0), 0))}
          note={`${sheets.filter(([, a]) => a.kg === null).length} sheet quantities unknown`}
        />
        <Stat
          label="All incoming material"
          value={kg(openPOs.reduce((sum, o) => sum + poLeft(o), 0))}
          note="Outstanding supplier orders"
        />
        <Stat label="Open customer orders" value={fmt(openOrders.length, 0)} note="Confirmed orders only" />
        <Stat label="Product variants" value={inv.products.length} note={`${inv.customers.length} customers`} />
      </div>

      <Actions>
        <Button className="primary" onClick={() => openDialog(<ReceiveRollsDialog />)}>
          Receive material
        </Button>
        <Button onClick={() => attempt(() => { if (switchDaily("pack")) router.push("/daily-uploads"); })}>
          Record production
        </Button>
        <Button onClick={() => openDialog(<DispatchDialog />)}>Record dispatch</Button>
        <LinkButton href="/stock-count">Update stock</LinkButton>
        <Button onClick={() => openDialog(<CustomerDialog />)}>Add customer</Button>
        <LinkButton href="/planner">Plan purchase</LinkButton>
      </Actions>

      <div className="twocol">
        <Card>
          <Heading title="Confirmed orders">
            <LinkButton href="/customer-orders">View orders</LinkButton>
          </Heading>
          {openOrders.map((o) => {
            const p = findProduct(inv, o.product)!;
            return (
              <div key={o.id} className="listrow">
                <div style={{ flex: 1 }}>
                  <strong>
                    {p.name} · {p.colour}
                  </strong>
                  <Muted>
                    {customerName(p)} · Due {o.due || "not set"}
                  </Muted>
                  <div className="bar">
                    <span style={{ width: `${Math.min(100, (o.delivered / o.qty) * 100)}%` }} />
                  </div>
                </div>
                <div className="right">
                  <strong>
                    {fmt(orderLeft(o))} {billingUnit(p)}
                  </strong>
                  <Muted>Remaining</Muted>
                </div>
              </div>
            );
          })}
        </Card>
        <Card>
          <Heading title="Incoming raw material">
            <LinkButton href="/purchase-orders">View POs</LinkButton>
          </Heading>
          {openPOs.map((o) => (
            <div key={o.id} className="listrow">
              <div>
                <strong>{o.supplier}</strong>
                <div>{poItemLabel(inv, o)}</div>
                <Muted>{materialName(o.key)}</Muted>
                <Muted>{o.note || o.eta || "No ETA"}</Muted>
              </div>
              <div className="rownum">{kg(poLeft(o))}</div>
            </div>
          ))}
        </Card>
      </div>

      <div className="twocol">
        <Card>
          <Heading title="Stock on hand" />
          {inv.products
            .filter((p) => onHand(inv, p) > 0)
            .map((p) => (
              <div key={p.id} className="listrow">
                <div>
                  <strong>
                    {p.name} · {p.colour}
                  </strong>
                  <Muted>
                    {customerName(p)} · {fmt(reserved(inv, p))} {billingUnit(p)} reserved
                  </Muted>
                </div>
                <strong>
                  {fmt(onHand(inv, p))} {billingUnit(p)}
                </strong>
              </div>
            ))}
          {!inv.products.some((p) => reserved(inv, p) > 0) && <Muted>No reserved finished stock.</Muted>}
          <LinkButton href="/finished-goods">View finished goods</LinkButton>
        </Card>
        <Card>
          <Heading title="Stock to check" />
          <div className="notice">Stock figures are estimates. Update them after a physical count.</div>
          {sheets
            .filter(([, a]) => a.kg === null || a.kg < 0)
            .map(([key, a]) => (
              <div key={key} className="listrow">
                <div>{materialName(key)}</div>
                <Badge tone="warn">{a.kg === null ? "Unknown" : "Negative"}</Badge>
              </div>
            ))}
          {Object.entries(inv.scrap)
            .filter(([, a]) => a.kg === null)
            .map(([colour]) => (
              <div key={colour} className="listrow">
                {colour} scrap
                <Badge tone="warn">Unknown</Badge>
              </div>
            ))}
          <LinkButton href="/stock-count">Update stock</LinkButton>
        </Card>
      </div>
    </>
  );
}
