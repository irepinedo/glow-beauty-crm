import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "@/lib/db";
import { date } from "@/lib/format";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Glow Beauty CRM",
  description: "Single source of truth for Glow Beauty's store, online shop and loyalty card customers.",
};

const NAV = [
  ["/", "Overview"],
  ["/contacts", "Contacts"],
  ["/segments", "Segments"],
  ["/activation", "Activation plan"],
  ["/quality", "Data quality"],
  ["/model", "Data model & rule"],
] as const;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  let asOf = "";
  try {
    const [r] = await sql`select crm_as_of() as d`;
    asOf = date(r.d);
  } catch {
    asOf = "database not connected";
  }
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="font-semibold tracking-tight">
              <span className="text-pink-700">Glow Beauty</span> CRM
            </Link>
            <nav className="flex flex-wrap gap-4 text-sm">
              {NAV.map(([href, label]) => (
                <Link key={href} href={href} className="text-stone-600 hover:text-pink-700">{label}</Link>
              ))}
            </nav>
            <div className="ml-auto text-xs muted">Data as of {asOf} · synthetic data, no real people</div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
        <footer className="border-t border-stone-200 py-4 text-center text-xs muted">
          Individual project · Build your own CRM · All names, emails and phones are invented (.test / example.com domains).
        </footer>
      </body>
    </html>
  );
}
