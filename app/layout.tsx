import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "DG AURA — Digital Assets & Ebooks",
    template: "%s | DG AURA",
  },
  description:
    "DG AURA — practical digital assets and ebooks for creators and small teams.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
