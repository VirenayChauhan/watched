"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck } from "@/components/icons";

/**
 * Every page the product has, in the header. `/product` used to be reachable only
 * from the front door's own copy, which made "how it works" invisible to anyone
 * who had already walked into the console.
 */
const LINKS = [
  { href: "/", label: "Overview" },
  { href: "/guard", label: "Guard" },
  { href: "/room", label: "Room" },
  { href: "/product", label: "How it works" },
];

export function SiteHeader({ right }: { right?: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <Link href="/" className="brand" aria-label="Watched home">
          <span className="brand-mark">
            <ShieldCheck />
          </span>
          Watched
          <span className="pill pill-safe" style={{ marginLeft: 6, letterSpacing: "0.08em" }}>
            <span className="dot live" />
            on-device
          </span>
        </Link>

        <nav className="nav" aria-label="Main">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="nav-link"
              data-active={pathname === link.href}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="row" style={{ gap: 8 }}>
          {right}
        </div>
      </div>
    </header>
  );
}
