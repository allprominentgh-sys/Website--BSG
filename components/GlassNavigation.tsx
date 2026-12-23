"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", label: "Home", icon: "⌂" },
  { href: "/categories", label: "Categories", icon: "▦" },
  { href: "/listings", label: "Explore", icon: "⌕" },
  { href: "/chat", label: "Messages", icon: "✉" },
  { href: "/account", label: "Account", icon: "◉" },
];

export default function GlassNavigation() {
  const pathname = usePathname();

  // Keep separate administrator and staff workspaces free of marketplace navigation.
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/cms" ||
    pathname.startsWith("/cms/") ||
    pathname.startsWith("/staff-chat")
  ) return null;

  return (
    <>
      <header className="bsg-glass-nav">
        <div className="bsg-glass-nav-inner">
          <Link href="/" className="bsg-glass-brand" aria-label="Best Sales Ghana home">
            <span className="bsg-glass-mark">BSG</span>
            <span><strong>BEST SALES GHANA</strong><small>Buy • Sell • Connect</small></span>
          </Link>
          <nav className="bsg-glass-links" aria-label="Main navigation">
            {items.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={active ? "bsg-glass-link active" : "bsg-glass-link"}>
                  <span aria-hidden="true">{item.icon}</span>{item.label}
                </Link>
              );
            })}
          </nav>
          <div className="bsg-glass-actions">
            <Link href="/login" className="bsg-glass-login">Login</Link>
            <Link href="/sell" className="bsg-glass-post">＋ Post an Ad</Link>
          </div>
          <Link href="/login" className="bsg-glass-mobile-login">Login</Link>
        </div>
      </header>
      <nav className="bsg-glass-mobile" aria-label="Mobile navigation">
        {items.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={active ? "bsg-glass-mobile-link active" : "bsg-glass-mobile-link"}>
              <span aria-hidden="true">{item.icon}</span><small>{item.label}</small>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
