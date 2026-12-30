import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { SITE_NAME, SITE_TAGLINE, siteUrl } from "@/lib/site";
import "./globals.css";

/*
 * Self-hosted variable fonts (SIL OFL 1.1, see app/fonts/LICENSE-OFL.txt).
 * Served from the app's own origin, so the CSP `font-src 'self'` holds and
 * no third-party font request is made.
 */
const inter = localFont({
  src: "./fonts/inter-latin-var.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-inter",
});

const jakarta = localFont({
  src: "./fonts/plus-jakarta-sans-latin-var.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: `${SITE_NAME} — Digital Assets & Ebooks`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_TAGLINE,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable}`}>
      <body className="min-h-screen bg-paper text-ink-700 antialiased">{children}</body>
    </html>
  );
}
