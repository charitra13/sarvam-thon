import Link from "next/link";
import { getBillCalendar, getDashboard } from "../../../lib/data.js";
import BillCalendar from "../../../components/BillCalendar.js";
import BillRows from "../../../components/BillRows.js";
import CategoryDonut from "../../../components/CategoryDonut.js";
import { Change, Money, countBills } from "../../../components/Figures.js";
import Page from "../../../components/Page.js";
import PeriodChart from "../../../components/PeriodChart.js";
import { billSearchHref, firstParam, formatDays } from "../../../components/format.js";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

const longDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" });
const PERIODS = [["7d", "7 days"], ["30d", "30 days"], ["12m", "12 months"]];

function Figure({ label, children, note, className }) {
  return (
    <div className={cn("grid grid-cols-[1fr_auto] items-center gap-x-4 px-5 py-4 short:py-3 @3xl/main:block @3xl/main:pr-3", className)}>
      <h2 className="text-muted-foreground">{label}</h2>
      <p className="row-span-2 text-xl leading-tight font-medium tracking-tight tabular-nums @3xl/main:my-1.5 @3xl/main:text-2xl">{children}</p>
      <p className="mt-0.5 text-xs">{note}</p>
    </div>
  );
}

function TopList({ title, when, rows, className }) {
  return (
    <Card className={cn("gap-0 py-0", className)}>
      <CardHeader className="p-5 pb-2"><CardTitle>{title}</CardTitle><CardDescription>{when}</CardDescription></CardHeader>
      {rows.length ? (
        <ol className="flex flex-1 flex-col px-5 pb-3">
          {rows.map(({ key, href, name, note, total }) => (
            <li key={key} className="border-b border-dashed py-2.5 last:border-0">
              <div className="flex items-baseline justify-between gap-4">
                <Link href={href} prefetch={false} className="min-w-0 font-medium wrap-anywhere underline-offset-4 hover:underline max-md:-my-1 max-md:py-3">{name}</Link>
                <Money value={total} align className="font-medium tabular-nums" />
              </div>
              <p className="text-xs text-muted-foreground">{note}</p>
              <div className="mt-2 h-1 rounded-full bg-muted" aria-hidden="true">
                <div className="h-full rounded-full bg-(--chart-now)" style={{ width: `${rows[0].total ? (total / rows[0].total) * 100 : 0}%` }} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="grid flex-1 place-items-center p-10 text-center text-muted-foreground">No bills in this period.</p>
      )}
    </Card>
  );
}

export default async function DashboardPage({ searchParams }) {
  const params = await searchParams;
  const [{ today, month, period, categories, recent, customers, items }, calendar] = await Promise.all([
    getDashboard({ period: firstParam(params?.period) }),
    getBillCalendar({ month: firstParam(params?.month) }),
  ]);
  const href = (key, shown) => {
    const query = new URLSearchParams({ ...(key !== "30d" && { period: key }), ...(shown && { month: shown }) }).toString();
    return query ? `/?${query}` : "/";
  };
  const chosenMonth = calendar.next ? calendar.month : null;
  const lastMonth = formatDays(month.last.from, month.last.to);
  const when = formatDays(period.from, period.to);
  const dates = { from: period.from, to: period.to };

  return (
    <Page title="Dashboard" description={longDate.format(new Date(`${today.date}T00:00:00Z`))} actions={<Link href="/invoices/new" className={buttonVariants()}>New bill</Link>}>
      <section aria-label="Today and this month" className="grid gap-4 @3xl/main:grid-cols-[1fr_3fr]">
        <Card className="py-0">
          <Figure label="Billed today" note={<span className="text-muted-foreground">{today.bills ? `${countBills(today.bills)} so far` : "No bills yet today"}</span>}><Money value={today.total} /></Figure>
        </Card>
        <Card className="grid gap-0 divide-y py-0 @3xl/main:grid-cols-3 @3xl/main:divide-x @3xl/main:divide-y-0">
          <Figure label="Billed this month" note={<Change now={month.total} before={month.last.total}>vs {lastMonth}</Change>}><Money value={month.total} /></Figure>
          <Figure label="Bills this month" note={<Change now={month.bills} before={month.last.bills}>vs {lastMonth}</Change>}>{month.bills.toLocaleString("en-IN")}</Figure>
          <Figure label="Average bill this month" note={<Change now={month.average} before={month.last.average}>vs {lastMonth}</Change>}><Money value={month.average} /></Figure>
        </Card>
      </section>

      {recent.length === 0 ? (
        <Card>
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyTitle>No bills yet</EmptyTitle>
              <EmptyDescription>Save the first bill and its chart, categories, customers and items will appear here.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent><Link href="/invoices/new" className={buttonVariants()}>New bill</Link></EmptyContent>
          </Empty>
        </Card>
      ) : (
        <>
          <section aria-label="Chosen period" className="flex flex-col gap-4 short:gap-3">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pt-3 short:pt-0">
              <p className="text-muted-foreground">
                <span className="font-medium text-foreground">{formatDays(period.from, period.to)}</span> compared with {formatDays(period.last.from, period.last.to)}
              </p>
              <nav aria-label="Period" className="flex rounded-md border bg-muted p-0.5 max-md:w-full">
                {PERIODS.map(([key, label]) => (
                  <Link
                    key={key}
                    href={href(key, chosenMonth)}
                    scroll={false}
                    aria-current={period.key === key ? "true" : undefined}
                    className="grid h-8 place-items-center rounded-sm border border-transparent px-3 font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground aria-[current]:border-border aria-[current]:bg-card aria-[current]:text-foreground aria-[current]:shadow-xs max-md:h-10 max-md:flex-1"
                  >
                    {label}
                  </Link>
                ))}
              </nav>
            </div>
            <PeriodChart period={period} />
          </section>

          <div className="grid grid-cols-12 gap-4 *:col-span-12">
            <Card className="gap-0 py-0 @7xl/main:col-span-8">
              <CardHeader className="flex items-center justify-between px-5 py-3.5 short:py-2">
                <CardTitle>Recent bills</CardTitle>
                <Link href="/invoices" className={buttonVariants({ variant: "outline", size: "sm" })}>All bills</Link>
              </CardHeader>
              <div className="border-t"><BillRows bills={recent} label="Recent bills" /></div>
            </Card>
            <BillCalendar calendar={calendar} hrefFor={(shown) => href(period.key, shown)} className="@4xl/main:col-span-5 @7xl/main:col-span-4" />
            <CategoryDonut parts={categories} total={period.total} when={when} className="@4xl/main:col-span-7 @7xl/main:col-span-4" />
            <TopList
              title="Top customers"
              when={when}
              className="@2xl/main:col-span-6 @7xl/main:col-span-4"
              rows={customers.map((customer) => ({
                key: customer.id,
                href: billSearchHref(`/customers/${customer.id}`, dates),
                name: customer.name,
                note: countBills(customer.bills, customer.cancelled),
                total: customer.total,
              }))}
            />
            <TopList
              title="Top items"
              when={when}
              className="@2xl/main:col-span-6 @7xl/main:col-span-4"
              rows={items.map((item) => ({
                key: `${item.item_id} ${item.name}`,
                href: billSearchHref("/invoices", { ...dates, ...(item.item_id ? { item: item.item_id } : { one_off: item.name }) }),
                name: item.name,
                note: `${countBills(item.bills, item.cancelled)}${item.unit ? `, sold by ${item.unit}` : ", one-off item"}`,
                total: item.total,
              }))}
            />
          </div>
        </>
      )}
    </Page>
  );
}
