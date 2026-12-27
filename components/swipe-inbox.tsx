"use client";

import { fmt } from "@/lib/domain";
import { draftLines, isoDate, swipeTypeLabel } from "@/lib/swipe";
import { acceptChange, dismissDocument } from "@/lib/swipe-sync";
import type { InboxEntry } from "@/lib/types";
import { useInventory } from "./inventory-provider";
import { Actions, Badge, Button, Card, Heading, Muted, Table } from "./ui";

const time = (value?: string) => (value ? new Date(value).toLocaleString("en-IN") : "never");

export function SwipeInbox() {
  const { inv, online, commit, toast, checkSwipe, swipe, updateSwipe } = useInventory();
  const { swipeInbox, swipeSync } = inv;
  const automatic = inv.settings.swipeAuto !== false;

  const check = async () => {
    try {
      const { applied = [], error } = await checkSwipe({ key: swipe.token.trim() });
      toast(error || (applied.length ? `Stock updated from ${applied.join(", ")}` : "Checked. Nothing new to apply."));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const review = ({ doc }: InboxEntry) => {
    updateSwipe({ doc, lines: draftLines(inv, doc), eta: isoDate(doc.due) });
    setTimeout(() => document.getElementById("swipe-review")?.scrollIntoView({ behavior: "smooth" }));
  };
  const canUndo = (hash: string) =>
    inv.swipeImports.filter((x) => x.hash === hash).every((x) => x.effect);

  return (
    <Card>
      <Heading title="Automatic stock updates">
        <Actions>
          <Button className="primary" onClick={check}>
            Check Swipe now
          </Button>
          <Button onClick={() => commit((d) => { d.settings.swipeAuto = !automatic; })}>
            {automatic ? "Switch off" : "Switch on"}
          </Button>
        </Actions>
      </Heading>
      <p className="muted">
        {automatic
          ? "New sales invoices reduce finished stock by themselves. Cancelled or edited invoices are corrected too. Anything unclear waits below for you."
          : "Switched off: new documents wait below until you review them."}{" "}
        Purchases always wait for you to confirm that the goods arrived.
      </p>
      <Muted>
        Last notification from Swipe: {time(swipeSync.notifiedAt)} · Last full check: {time(swipeSync.checkedAt)}
        {online ? " (runs once a day when the app is open)" : " (only when you choose “Check Swipe now”)"}
      </Muted>
      {swipeSync.error && <div className="notice">{swipeSync.error}</div>}

      <h3 style={{ marginTop: 18 }}>Waiting for you ({swipeInbox.length})</h3>
      <Table headers={["Document", "Items", "Why it is waiting", ""]}>
        {swipeInbox.map((entry) => {
          const { doc, kind, reason } = entry;
          const open = kind === "new" || kind === "partial";
          return (
            <tr key={doc.hash}>
              <td>
                <strong>{doc.serial || doc.hash}</strong>
                <Muted>
                  {swipeTypeLabel(doc.type)} · {doc.date}
                </Muted>
                <Muted>{doc.party}</Muted>
              </td>
              <td style={{ whiteSpace: "normal" }}>
                {doc.items.map((i) => (
                  <div key={i.index}>
                    {i.name} · {fmt(i.quantity)} {i.unit}
                  </div>
                ))}
              </td>
              <td style={{ whiteSpace: "normal", minWidth: 220 }}>
                {kind === "cancelled" && <Badge tone="warn">Cancelled in Swipe</Badge>}
                {kind === "changed" && <Badge tone="warn">Edited in Swipe</Badge>} {reason}
              </td>
              <td>
                {open && <Button onClick={() => review(entry)}>Review</Button>}
                {!open && canUndo(doc.hash) && (
                  <Button onClick={() => commit((d) => acceptChange(d, doc.hash))}>
                    {kind === "cancelled" ? "Return to stock" : "Use new quantities"}
                  </Button>
                )}{" "}
                <Button
                  onClick={() =>
                    confirm(`Leave stock unchanged for ${doc.serial || doc.hash}?`) &&
                    commit((d) => dismissDocument(d, doc.hash))
                  }
                >
                  {open ? "Already counted" : "Keep as is"}
                </Button>
              </td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}
