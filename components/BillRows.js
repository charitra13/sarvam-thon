import { EyeIcon, PrinterIcon } from "lucide-react";
import Link from "next/link";
import { Money, Status } from "./Figures.js";
import { billLabel, formatBillDate } from "./format.js";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

// Narrow: bill, date and customer share one cell so the amount stays on screen.
const wide = "hidden @xl/bills:table-cell";
const action = buttonVariants({ variant: "outline", size: "sm", className: "w-8 px-0" });

export default function BillRows({ bills, label, showCustomer = true }) {
  return (
    <div className="@container/bills">
      <Table label={label}>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className="pl-5">Bill</TableHead>
            {showCustomer && <TableHead scope="col" className={wide}>Customer</TableHead>}
            <TableHead scope="col" className={wide}>Date</TableHead>
            <TableHead scope="col" className={wide}>Status</TableHead>
            <TableHead scope="col" className="text-right @max-xl/bills:pr-5">Amount</TableHead>
            <TableHead scope="col" className={cn(wide, "w-24 pr-5 text-right")}>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {bills.map((bill) => {
            const cancelled = Boolean(bill.cancelled_at || bill.cancelled);
            const name = billLabel(bill);
            return (
              <TableRow key={bill.id}>
                <TableCell className="pl-5">
                  <Link className={cn("font-medium underline-offset-4 hover:underline max-md:py-3", name.length > 14 ? "wrap-anywhere" : "whitespace-nowrap")} href={`/invoices/${bill.id}`} prefetch={false}>{name}</Link>
                  <div className="text-muted-foreground @xl/bills:hidden">
                    <span className="flex flex-wrap gap-x-3">{formatBillDate(bill.invoice_date)}{cancelled && <Status cancelled />}</span>
                    {showCustomer && <Link className="-mb-3 block py-2.5 wrap-anywhere" href={`/customers/${bill.customer_id}`} prefetch={false}>{bill.customer}</Link>}
                  </div>
                </TableCell>
                {showCustomer && (
                  <TableCell className={wide}>
                    <Link className="wrap-anywhere underline-offset-4 hover:underline" href={`/customers/${bill.customer_id}`} prefetch={false}>{bill.customer}</Link>
                  </TableCell>
                )}
                <TableCell className={cn(wide, "whitespace-nowrap text-muted-foreground tabular-nums")}>{formatBillDate(bill.invoice_date)}</TableCell>
                <TableCell className={wide}><Status cancelled={cancelled} /></TableCell>
                <TableCell className={cn("text-right tabular-nums @max-xl/bills:pr-5", cancelled && "text-muted-foreground line-through")}>
                  <Money value={bill.total} align className="font-medium" />
                </TableCell>
                <TableCell className={cn(wide, "py-0 pr-5")}>
                  <div className="flex justify-end gap-1.5">
                    <Link className={action} href={`/invoices/${bill.id}`} prefetch={false} aria-label={`Open ${name}`} title="Open"><EyeIcon /></Link>
                    <Link className={action} href={`/invoices/${bill.id}?print=1`} prefetch={false} aria-label={`Print ${name}`} title="Print"><PrinterIcon /></Link>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
