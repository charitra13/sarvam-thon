import Link from "next/link";
import { notFound } from "next/navigation";
import { billTotals } from "../../../../lib/bill.js";
import { getBill } from "../../../../lib/data.js";
import BillActions from "../../../../components/BillActions.js";
import { Money, Status } from "../../../../components/Figures.js";
import Page from "../../../../components/Page.js";
import {
  billLabel,
  firstParam,
  formatBillDate,
  formatMoney,
  formatTimestampDate,
} from "../../../../components/format.js";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bill" };

const qty = (line) => `${line.qty.toLocaleString("en-IN")}${line.unit ? ` ${line.unit}` : ""}`;

export default async function BillPage({ params, searchParams }) {
  const { id } = await params;
  if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) notFound();
  const invoice = await getBill(id);
  if (!invoice) notFound();

  const query = await searchParams;
  const alreadySaved = firstParam(query?.already) === "1";
  const label = billLabel(invoice);
  const title = invoice.invoice_no ? `Bill ${label}` : label;
  // Bills without either look as they always have.
  const parts = [
    ...invoice.charges.map(({ name, amount }) => [name, amount]),
    ...(invoice.round_off ? [["Round off", invoice.round_off]] : []),
  ];
  if (parts.length) parts.unshift(["Items", billTotals(invoice.lines).subtotal]);
  const cancelledDate = invoice.cancelled_at ? formatTimestampDate(invoice.cancelled_at) : "";

  return (
    <Page
      title={title}
      parent={{ href: "/invoices", label: "Bills" }}
      className="max-w-6xl"
      actions={<Link href="/invoices/new" className={buttonVariants()}>New bill</Link>}
      aside={<BillActions billId={invoice.id} isCancelled={Boolean(invoice.cancelled_at)} printNow={firstParam(query?.print) === "1"} />}
    >
      {alreadySaved && (
        <Alert role="status" className="print:hidden">This bill was already saved, so it was not saved again.</Alert>
      )}

      <Card className="py-0 print:hidden">
        <dl className="grid grid-cols-2 gap-y-4 py-4 sm:grid-cols-4">
          {[
            ["Total", <Money key="total" value={invoice.total} />],
            ["Status", <Status key="status" cancelled={Boolean(invoice.cancelled_at)} />],
            ["Bill date", formatBillDate(invoice.invoice_date)],
            ["Lines", invoice.lines.length.toLocaleString("en-IN")],
          ].map(([name, value]) => (
            <div key={name} className="min-w-0 px-5 even:border-l sm:not-first:border-l">
              <dt className="text-xs text-muted-foreground">{name}</dt>
              <dd className="mt-1 text-base font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <article className="rounded-lg border bg-card shadow-xs print:rounded-none print:border-0" aria-label={title}>
        <header className="flex flex-wrap justify-between gap-x-8 gap-y-4 border-b p-5 md:p-8 print:px-0 print:pt-0 print:pb-4">
          <h2 className="text-xl font-semibold tracking-tight">Track Desk Stationery</h2>
          <div className="sm:text-right print:text-right">
            <p className="text-xs text-muted-foreground">Bill number</p>
            <p className="text-lg font-semibold wrap-anywhere">{label}</p>
            <p className="text-muted-foreground">{formatBillDate(invoice.invoice_date)}</p>
          </div>
        </header>

        {invoice.cancelled_at && (
          <div className="flex flex-wrap items-baseline gap-x-4 border-b border-destructive bg-destructive/8 px-5 py-3 text-destructive md:px-8 print:mt-4 print:border-2 print:bg-transparent print:px-4" role="status">
            <strong className="text-base">CANCELLED</strong>
            <span>{cancelledDate ? `Cancelled on ${cancelledDate}. This bill is not valid.` : "This bill is not valid."}</span>
          </div>
        )}

        <div className="p-5 md:px-8 print:px-0 print:py-4">
          <p className="text-xs text-muted-foreground">Billed to</p>
          <p className="mt-0.5 text-base font-semibold wrap-anywhere">
            <Link className="underline-offset-4 hover:underline max-md:py-3" href={`/customers/${invoice.customer_id}`}>{invoice.customer}</Link>
          </p>
          {invoice.phone && <p className="tabular-nums">{invoice.phone}</p>}
          {invoice.address && <address className="whitespace-pre-line text-muted-foreground not-italic">{invoice.address}</address>}
        </div>

        <Table label="Bill items" className="border-t">
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="w-12 pl-5 text-right max-sm:hidden md:pl-8 print:pl-0">No.</TableHead>
              <TableHead scope="col" className="max-sm:pl-5">Item</TableHead>
              <TableHead scope="col" className="text-right max-sm:hidden">Qty</TableHead>
              <TableHead scope="col" className="text-right max-sm:hidden">Rate</TableHead>
              <TableHead scope="col" className="pr-5 text-right md:pr-8 print:pr-0">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invoice.lines.map((line, index) => (
              <TableRow key={line.id}>
                <TableCell className="pl-5 text-right text-muted-foreground tabular-nums max-sm:hidden md:pl-8 print:py-1.5 print:pl-0">{index + 1}</TableCell>
                <TableCell className="max-sm:pl-5 print:py-1.5">
                  <div className="font-medium wrap-anywhere">{line.name}</div>
                  {/* On a phone there is no room for these two columns. */}
                  <div className="tabular-nums sm:hidden">{qty(line)} × {formatMoney(line.unit_price)}</div>
                  {line.heard && <div className="wrap-anywhere text-muted-foreground print:hidden">{line.heard}</div>}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums max-sm:hidden print:py-1.5">{qty(line)}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums max-sm:hidden print:py-1.5"><Money value={line.unit_price} align /></TableCell>
                <TableCell className="pr-5 text-right whitespace-nowrap tabular-nums md:pr-8 print:py-1.5 print:pr-0"><Money value={line.line_total} align /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {parts.length > 0 && (
          <dl className="flex flex-col gap-1.5 border-t px-5 py-3 break-inside-avoid break-after-avoid md:px-8 print:px-0">
            {parts.map(([name, amount], index) => (
              <div key={index} className="flex items-baseline justify-between gap-6">
                <dt className="min-w-0 wrap-anywhere">{name}</dt>
                <dd className="tabular-nums"><Money value={amount} align /></dd>
              </div>
            ))}
          </dl>
        )}

        <dl className="flex items-baseline justify-between gap-6 border-t-2 border-foreground px-5 py-4 text-lg font-semibold break-inside-avoid md:px-8 print:px-0">
          <dt>Total</dt>
          <dd className="tabular-nums"><Money value={invoice.total} align /></dd>
        </dl>
      </article>
    </Page>
  );
}
