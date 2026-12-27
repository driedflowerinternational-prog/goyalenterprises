"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { useWorkspace } from "./inventory-provider";
import { Button } from "./ui";

const NAV = [
  ["/", "Dashboard", "▦"],
  ["/daily-uploads", "Daily uploads", "▱"],
  ["/purchasing-alerts", "Purchasing alerts", "⚑"],
  ["/roll-stock", "Roll stock", "▤"],
  ["/production", "Production", "◫"],
  ["/finished-goods", "Finished goods", "▣"],
  ["/customers", "Customers", "◎"],
  ["/customer-orders", "Customer orders", "≡"],
  ["/purchase-orders", "Purchase orders", "▧"],
  ["/planner", "Planner", "⌘"],
  ["/stock-count", "Update stock", "✓"],
  ["/scrap", "Scrap", "◉"],
  ["/packaging", "Packaging inventory", "▧"],
  ["/swipe-import", "Swipe import", "⇄"],
  ["/products", "Product master", "⊞"],
  ["/activity", "Activity & backup", "↻"],
];

function DialogHost() {
  const { dialog, closeDialog } = useWorkspace();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog && !ref.current!.open) ref.current!.showModal();
    if (!dialog) ref.current!.close();
  }, [dialog]);
  return (
    <dialog ref={ref} onClose={closeDialog}>
      <div id="modal" key={dialog?.id}>
        {dialog?.content}
      </div>
    </dialog>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { inv, error, online, signOut, status, message } = useWorkspace();
  const pathname = usePathname();

  if (error) {
    return (
      <div className="load">
        <h1>Inventory unavailable</h1>
        <p>{error}</p>
        <p>Check that the server is running, then reload. No unsaved data is stored on this device.</p>
        <button onClick={() => location.reload()}>Retry</button>
      </div>
    );
  }
  if (!inv) return <div className="load"><span className="spinner" aria-hidden />Loading inventory…</div>;

  return (
    <>
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="mark">GE</div>
            <div>
              <strong>Goyal Enterprises</strong>
              <small>Madhyamgram factory</small>
            </div>
            {online && (
              <Button className="signout-mobile" onClick={signOut}>
                Sign out
              </Button>
            )}
          </div>
          <nav className="nav">
            {NAV.map(([href, title, icon]) => (
              <Link
                key={href}
                href={href}
                className={pathname === href ? "active" : ""}
                aria-current={pathname === href ? "page" : undefined}
              >
                <span className="nav-icon" aria-hidden>
                  {icon}
                </span>
                {title}
                {href === "/swipe-import" && inv.swipeInbox.length > 0 && (
                  <span className="badge warn">{inv.swipeInbox.length}</span>
                )}
              </Link>
            ))}
          </nav>
          <footer>
            Private inventory workspace
            <br />
            Single-user operations
            {online && (
              <div>
                <Button className="" onClick={signOut}>Sign out</Button>
              </div>
            )}
          </footer>
        </aside>
        <main className="main">
          <header className="topline">
            <div>
              <div className="eyebrow">Inventory workspace</div>
              <h1>{NAV.find(([href]) => href === pathname)?.[1] ?? "Page not found"}</h1>
            </div>
            <div className="save-label">{status}</div>
          </header>
          {children}
        </main>
      </div>
      <DialogHost />
      <div id="toast" role="status" className={message ? "show" : ""}>
        {message}
      </div>
    </>
  );
}
