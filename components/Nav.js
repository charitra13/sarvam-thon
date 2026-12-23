"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./pages.module.css";

const links = [
  { href: "/", label: "Bills" },
  { href: "/customers", label: "Customers" },
  { href: "/inventory", label: "Items" },
];

export default function Nav() {
  const path = usePathname();
  const isNewBill = path === "/invoices/new" || path.startsWith("/invoices/new/");
  const isActive = (href) => {
    if (href === "/") return path === "/" || (path.startsWith("/invoices/") && !isNewBill);
    return path === href || path.startsWith(`${href}/`);
  };

  return (
    <nav className="nav" aria-label="Main">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={styles.navLink}
          aria-current={isActive(l.href) ? "page" : undefined}
        >
          {l.label}
        </Link>
      ))}
      <Link
        href="/invoices/new"
        className={`nav__cta ${styles.navLink}`}
        aria-current={isNewBill ? "page" : undefined}
      >
        + New bill
      </Link>
    </nav>
  );
}
