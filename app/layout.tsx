import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DG AURA — T0.9 deployment spike",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
