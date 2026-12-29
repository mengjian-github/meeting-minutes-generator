"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Header as KitHeader } from "@/components/Layout";
import { ShipsiteHeaderMenu } from "@/components/ShipsiteHeaderMenu";
import { siteConfig } from "@/lib/site-config";
import type { SiteConfig } from "@/lib/site-config";

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname === "";
  const norm = (p: string) => (p.endsWith("/") ? p : p + "/");
  return norm(pathname) === norm(href) || norm(pathname).startsWith(norm(href));
}

function BrandLogo({ config }: { config: SiteConfig }) {
  const logo = config.brandLogo || "/brand/logo.svg";
  return (
    <Link href="/" className="ss-brand" data-node="brand">
      <img className="brand-logo" src={logo} alt={config.brandName} width={32} height={32} />
      <span className="ss-brand-name">{config.brandName}</span>
    </Link>
  );
}

export function SiteHeader({ config = siteConfig, currentPath }: { config?: SiteConfig; currentPath?: string } = {}) {
  const pathname = usePathname() || currentPath || "/";
  const nav = Array.isArray(config.nav) ? config.nav : [];
  const brandLogo = config.brandLogo || "/brand/logo.svg";
  return (
    <header className="ss-header site-header" data-node="header">
      <div className="ss-header-inner site-header-inner">
        <Link href="/" className="ss-brand" data-node="brand">
          <img className="brand-logo" src={brandLogo} alt={config.brandName} width={32} height={32} />
          <span className="ss-brand-name">{config.brandName}</span>
        </Link>
        <nav className="ss-header-nav site-nav" aria-label="Primary">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={"nav-link" + (isActive(pathname, item.href) ? " is-current" : "")}
              data-node="nav"
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ss-header-end">
          <Link href="/#tool" className="ss-header-cta">
            New minutes
          </Link>
          <ShipsiteHeaderMenu className="ss-header-menu">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={"nav-link" + (isActive(pathname, item.href) ? " is-current" : "")}
                data-node="nav"
                aria-current={isActive(pathname, item.href) ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
            <Link href="/contact/" className="nav-link" data-node="nav">
              Contact
            </Link>
          </ShipsiteHeaderMenu>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ config = siteConfig }: { config?: SiteConfig } = {}) {
  const groups = Array.isArray(config.footerGroups) ? config.footerGroups : [];
  return (
    <footer className="ss-footer site-footer" data-node="footer">
      <div className="ss-footer-inner">
        <div className="ss-footer-brand">
          <BrandLogo config={config} />
          <p className="ss-footer-note">{config.footerNote}</p>
        </div>
        <div className="ss-footer-groups">
          {groups.map((group) => (
            <nav key={group.title} className="ss-footer-group" aria-label={group.title}>
              <h2 className="ss-footer-heading">{group.title}</h2>
              <ul className="ss-footer-list">
                {group.links.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="nav-link">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="ss-footer-bar">
        <span>© {new Date().getFullYear()} {config.brandName}</span>
        <span className="ss-footer-free">Free · No sign-up · Runs in your browser</span>
      </div>
    </footer>
  );
}
