import type { ReactNode } from "react";
import { InventoryProvider } from "@/components/inventory-provider";
import { Shell } from "@/components/shell";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <InventoryProvider>
      <Shell>{children}</Shell>
    </InventoryProvider>
  );
}
