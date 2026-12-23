import Link from "next/link";
import BillRows from "./BillRows.js";
import { countBills } from "./Figures.js";
import SearchInput from "./SearchInput.js";
import { billSearchHref } from "./format.js";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

function DateField({ label, name, value }) {
  return (
    <label className="flex h-9 min-w-0 flex-1 shrink-0 items-center gap-2 rounded-lg border border-input bg-card px-3 text-muted-foreground shadow-xs transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30 max-md:h-10 max-[30rem]:flex-none">
      {label}
      <input type="date" name={name} defaultValue={value} className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none md:text-sm" />
    </label>
  );
}

export default function BillList({
  bills,
  counts,
  itemName,
  page,
  pages,
  basePath,
  filters,
  placeholder = "Bill number, customer, item or amount",
  showCustomer = true,
  emptyTitle = "No bills yet",
  emptyActionHref = "/invoices/new",
  label = "Bills",
}) {
  const { q, from, to, item, one_off, hasFilters } = filters;
  const turn = (text, target) => (target >= 1 && target <= pages ? (
    <Link href={billSearchHref(basePath, { q, from, to, item, one_off, page: target })} className={buttonVariants({ variant: "outline" })}>{text}</Link>
  ) : (
    <span className={buttonVariants({ variant: "outline", className: "pointer-events-none opacity-50" })} aria-disabled="true">{text}</span>
  ));

  return (
    <section aria-label={label}>
      <Card className="gap-0 py-0">
        <form
          key={`${q}|${from}|${to}|${item}|${one_off}`}
          method="get"
          action={basePath}
          role="search"
          aria-label="Search bills"
          className="flex flex-wrap items-center gap-2.5 border-b px-5 py-4"
        >
          <SearchInput label="Search" name="q" defaultValue={q} placeholder={placeholder} className="flex-[2_1_18rem]" />
          <div className="flex flex-[1_1_22rem] gap-2.5 max-[30rem]:w-full max-[30rem]:flex-none max-[30rem]:flex-col">
            <DateField label="From" name="from" value={from} />
            <DateField label="To" name="to" value={to} />
          </div>
          <Button type="submit" variant="outline">Search</Button>
          {hasFilters && <Link href={basePath} className={buttonVariants({ variant: "ghost" })}>Clear</Link>}
          {item && <input type="hidden" name="item" value={item} />}
          {one_off && <input type="hidden" name="one_off" value={one_off} />}
        </form>
        {itemName && <p className="border-b bg-muted px-5 py-2.5">Only bills with <span className="font-medium">{itemName}</span></p>}
        {bills.length ? (
          <BillRows bills={bills} label="Bill list" showCustomer={showCustomer} />
        ) : (
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyTitle>{hasFilters ? "Nothing matches this search" : emptyTitle}</EmptyTitle>
              <EmptyDescription>{hasFilters ? "Try a different word or date range." : "Create a bill to see it listed here."}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              {hasFilters
                ? <Link href={basePath} className={buttonVariants({ variant: "outline" })}>Clear search</Link>
                : <Link href={emptyActionHref} className={buttonVariants()}>New bill</Link>}
            </EmptyContent>
          </Empty>
        )}
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-t px-5 py-2.5">
          <p className="text-muted-foreground" role="status">
            {countBills(counts.bills, counts.cancelled)}
          </p>
          {pages > 1 && (
            <nav className="flex items-center gap-3" aria-label="Bill pages">
              <span className="text-muted-foreground tabular-nums">Page {page} of {pages}</span>
              {turn("Previous", page - 1)}
              {turn("Next", page + 1)}
            </nav>
          )}
        </div>
      </Card>
    </section>
  );
}
