"use client";

import { SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { billLabel, billSearchHref, formatBillDate, formatMoney } from "./format.js";
import { pages } from "./links.js";

const OpenPalette = createContext(() => {});
export const useOpenPalette = () => useContext(OpenPalette);

const NOTHING = { bills: [], customers: [], items: [] };
const isApple = () => /mac|iphone|ipad/i.test(navigator.platform);

// The server cannot know the keyboard, so it says Ctrl and a Mac corrects it.
export function PaletteShortcut({ className }) {
  const apple = useSyncExternalStore(() => () => {}, isApple, () => false);
  return <kbd className={`font-sans text-xs text-muted-foreground ${className}`}>{apple ? "⌘K" : "Ctrl K"}</kbd>;
}

export default function CommandPalette({ children }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState({ query: "", ...NOTHING });
  const [error, setError] = useState("");
  const [active, setActive] = useState("");
  const list = useRef(null);
  const q = query.trim();

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      setOpen((shown) => !shown);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open || !q) return;
    const request = new AbortController();
    const wait = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: request.signal });
        if (!response.ok) throw new Error(response.status === 401 ? "You are signed out. Sign in again to search." : "Could not search. Try again.");
        setFound({ query: q, ...(await response.json()) });
        setError("");
        setActive("");
      } catch (problem) {
        if (request.signal.aborted) return;
        setError(problem instanceof TypeError ? "Could not reach the server. Check your connection." : problem.message);
      }
    }, 120);
    return () => {
      clearTimeout(wait);
      request.abort();
    };
  }, [open, q]);

  const go = (href) => {
    setOpen(false);
    router.push(href);
  };
  const searching = Boolean(q) && found.query !== q && !error;
  // Only ever show answers to what is typed now, not to an earlier search.
  const { bills, customers, items } = q && found.query === q ? found : NOTHING;
  const matchingPages = Object.values(pages).filter((page) => page.label.toLowerCase().includes(q.toLowerCase()));
  const first = matchingPages[0] ? `page ${matchingPages[0].href}`
    : bills[0] ? `bill ${bills[0].id}`
      : customers[0] ? `customer ${customers[0].id}`
        : items[0] ? `item ${items[0].id}` : "search bills";
  const result = (value, href, Icon, title, note) => (
    <CommandItem key={value} value={value} onSelect={() => go(href)}>
      <Icon />
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {note && <span className="shrink-0 text-xs text-muted-foreground tabular-nums max-sm:w-full max-sm:pl-7">{note}</span>}
    </CommandItem>
  );

  return (
    <OpenPalette value={() => setOpen(true)}>
      {children}
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(shown) => {
          if (shown) return;
          setQuery("");
          setActive("");
          setError("");
        }}
        title="Search"
        description="Jump to a page, or find a bill, customer or item."
        value={active || first}
        onValueChange={setActive}
      >
        <CommandInput
          value={query}
          onValueChange={(text) => {
            setQuery(text);
            setActive("");
            setError("");
            list.current?.scrollTo(0, 0);
          }}
          placeholder="Find a bill, customer or item, or jump to a page"
        />
        <CommandList ref={list}>
          {matchingPages.length > 0 && (
            <CommandGroup heading="Go to">
              {matchingPages.map(({ href, label, icon }) => result(`page ${href}`, href, icon, label))}
            </CommandGroup>
          )}
          {bills.length > 0 && (
            <CommandGroup heading="Bills">
              {bills.map((bill) => result(
                `bill ${bill.id}`,
                `/invoices/${bill.id}`,
                pages.bills.icon,
                `${billLabel(bill)} · ${bill.customer}`,
                `${bill.cancelled ? "Cancelled · " : ""}${formatBillDate(bill.invoice_date)} · ${formatMoney(bill.total)}`,
              ))}
            </CommandGroup>
          )}
          {customers.length > 0 && (
            <CommandGroup heading="Customers">
              {customers.map((customer) => result(`customer ${customer.id}`, `/customers/${customer.id}`, pages.customers.icon, customer.name, customer.phone))}
            </CommandGroup>
          )}
          {items.length > 0 && (
            <CommandGroup heading="Items">
              {items.map((item) => result(
                `item ${item.id}`,
                `/inventory?q=${encodeURIComponent(item.name)}`,
                pages.items.icon,
                item.name,
                `${item.unit} · ${item.sell_price > 0 ? formatMoney(item.sell_price) : "no rate"}`,
              ))}
            </CommandGroup>
          )}
          {q && (
            <CommandGroup heading="Search">
              {result("search bills", billSearchHref("/invoices", { q }), SearchIcon, `All bills matching “${q}”`)}
            </CommandGroup>
          )}
        </CommandList>
        <p className={`border-t px-4 py-2.5 text-xs ${error ? "text-destructive" : "text-muted-foreground"}`} role="status">
          {error || (searching ? "Searching…" : "Arrow keys to move, Enter to open, Esc to close")}
        </p>
      </CommandDialog>
    </OpenPalette>
  );
}
