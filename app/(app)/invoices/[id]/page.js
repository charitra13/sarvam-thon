import Link from "next/link";
import { notFound } from "next/navigation";
import { getBill } from "../../../../lib/data.js";
import BillActions from "../../../../components/BillActions.js";
import {
  billLabel,
  firstParam,
  formatBillDate,
  formatMoney,
  formatTimestampDate,
} from "../../../../components/format.js";
import styles from "../../../../components/pages.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bill · Munshi" };

export default async function BillPage({ params, searchParams }) {
  const { id } = await params;
  if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) notFound();
  const invoice = await getBill(id);
  if (!invoice) notFound();

  const alreadySaved = firstParam((await searchParams)?.already) === "1";
  const label = billLabel(invoice);
  const cancelledDate = invoice.cancelled_at ? formatTimestampDate(invoice.cancelled_at) : "";

  return (
    <>
      <Link className={`${styles.back} no-print`} href="/">← All bills</Link>

      {alreadySaved && (
        <p className={`${styles.notice} no-print`} role="status">
          This bill was already saved. If you changed anything after that, cancel it and make a corrected bill.
        </p>
      )}

      <BillActions billId={invoice.id} isCancelled={Boolean(invoice.cancelled_at)} />

      <article className={`sheet ${styles.paper}`} aria-label={`Bill ${label}`}>
        <header className={styles.invoiceHead}>
          <h1 className={styles.shopName}>Track Desk<br />Stationery</h1>
          <div className={styles.billMeta}>
            <span className={styles.eyebrow}>Bill number</span>
            <strong>{label}</strong>
            <span className={styles.subtle}>{formatBillDate(invoice.invoice_date)}</span>
          </div>
        </header>

        {invoice.cancelled_at && (
          <div className={styles.cancelledBanner} role="status">
            <span className="stamp stamp--due">Cancelled</span>
            <span>{cancelledDate ? `Cancelled on ${cancelledDate}` : "This bill is cancelled."}</span>
          </div>
        )}

        <div className={styles.billTo}>
          <div>
            <p className={styles.eyebrow}>Billed to</p>
            <h2>
              <Link href={`/customers/${invoice.customer_id}`}>{invoice.customer}</Link>
            </h2>
            {invoice.phone && <div className={styles.mono}>{invoice.phone}</div>}
            {invoice.address && <address>{invoice.address}</address>}
          </div>
        </div>

        <div className={styles.scroll} role="region" aria-label="Bill items" tabIndex={0}>
          <table className={`ledger ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col" className="num">Qty</th>
                <th scope="col" className="num">Rate</th>
                <th scope="col" className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line) => (
                <tr key={line.id}>
                  <td className={styles.lineName}>
                    <div>{line.name}</div>
                    {line.heard && <div className={styles.heard}>{line.heard}</div>}
                  </td>
                  <td className="num">
                    {line.qty.toLocaleString("en-IN")}
                    {line.unit ? ` ${line.unit}` : ""}
                  </td>
                  <td className="num mono">{formatMoney(line.unit_price)}</td>
                  <td className="num mono">{formatMoney(line.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className={styles.totals}>
          <div className={styles.grandTotal}>
            <dt>Total</dt>
            <dd>{formatMoney(invoice.total)}</dd>
          </div>
        </dl>
      </article>
    </>
  );
}
