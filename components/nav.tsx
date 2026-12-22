"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const ITEMS = [
  ["/", "Dashboard"], ["/policies", "Policies"], ["/simulate", "Simulator"], ["/simulations", "Simulations"],
  ["/datasets", "Datasets"], ["/audit", "Audit log"], ["/connect", "Connect Claude"],
] as const;

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" width={26} height={26} />Policy Lab
    </Link>
  );
}

export function Nav() {
  const path = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => { menu.current?.removeAttribute("open"); }, [path]);
  const links = (
    <ul className="grid gap-0.5">
      {ITEMS.map(([href, label]) => {
        const active = href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link href={href} aria-current={active ? "page" : undefined}
              className={`block rounded-md px-3 py-2 font-medium ${active ? "bg-raised text-text shadow-[inset_3px_0_0_var(--color-accent)]" : "text-muted hover:text-text"}`}>{label}</Link>
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      <nav aria-label="Main" className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col gap-8 border-r border-line px-4 py-6 lg:flex">
        <div className="px-2"><Brand /></div>
        {links}
        <p className="mt-auto px-3 text-sm text-muted">Every outcome comes from fixed rules. No AI runs in this app.</p>
      </nav>
      <nav aria-label="Main" className="border-b border-line px-4 py-3 lg:hidden">
        <details ref={menu}>
          <summary className="flex list-none items-center justify-between [&::-webkit-details-marker]:hidden"><Brand /><span className="btn">Menu</span></summary>
          <div className="pt-3">{links}</div>
        </details>
      </nav>
    </>
  );
}
