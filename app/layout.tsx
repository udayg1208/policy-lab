import type { Metadata } from "next";
import { Nav } from "@/components/nav";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Policy Lab", template: "%s | Policy Lab" },
  description: "Test spending policies against real transactions before they go live.",
  icons: { icon: "/icon.svg" },
};
// Every page shows live database rows.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh lg:flex">
        <a href="#main" className="btn btn-primary fixed left-3 top-3 z-50 -translate-y-20 focus:translate-y-0">Skip to content</a>
        <Nav />
        <main id="main" className="mx-auto w-full min-w-0 max-w-[1240px] flex-1 px-4 py-7 sm:px-8 lg:py-10">{children}</main>
      </body>
    </html>
  );
}
