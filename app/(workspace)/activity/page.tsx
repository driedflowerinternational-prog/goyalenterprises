"use client";

import {
  BackupStatus,
  FreshStartDialog,
  RestoreDialog,
  RestorePointsDialog,
} from "@/components/dialogs/settings";
import { useInventory } from "@/components/inventory-provider";
import { Actions, Button, Card, Heading, Table } from "@/components/ui";
import { today } from "@/lib/domain";

function download(filename: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;

export default function ActivityPage() {
  const { inv, openDialog } = useInventory();

  const exportBackup = () =>
    download(`goyal-inventory-${today()}.json`, JSON.stringify(inv, null, 2), "application/json");
  const exportCsv = () => {
    const rows = [
      ["Date", "Operation", "Item", "Details"],
      ...inv.history.map((h) => [h.date, h.type, h.item, h.detail]),
    ];
    // The byte-order mark makes Excel read the file as UTF-8.
    const csv = "\ufeff" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    download("goyal-inventory-activity.csv", csv, "text/csv");
  };

  return (
    <Card>
      <Heading title="Activity & backup">
        <Actions>
          <Button className="primary" onClick={exportBackup}>
            Export full backup
          </Button>
          <Button onClick={exportCsv}>Export CSV</Button>
          <Button onClick={() => openDialog(<RestorePointsDialog />)}>Undo / restore points</Button>
          <Button onClick={() => openDialog(<RestoreDialog />)}>Restore backup</Button>
          <Button className="danger compact" onClick={() => openDialog(<FreshStartDialog />)}>
            Start fresh
          </Button>
        </Actions>
      </Heading>
      <BackupStatus />
      <div className="notice">
        Export a JSON backup periodically. It contains all your business records and can be restored or
        moved to a self-hosted copy. CSV is the activity register.
      </div>
      <Table headers={["Date", "Operation", "Item", "Details"]}>
        {inv.history.map((h, i) => (
          <tr key={i}>
            <td>{h.date}</td>
            <td>{h.type}</td>
            <td>{h.item}</td>
            <td>{h.detail}</td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}
