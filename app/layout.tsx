import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Goyal Enterprises · Inventory",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#172d39" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
