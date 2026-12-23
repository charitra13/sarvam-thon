import Link from "next/link";
import { notFound } from "next/navigation";
import { getInvoice } from "../../../../lib/data.js";
import styles from "../../../../components/pages.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bill · Munshi" };

const money = (value) => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const date = (value) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default async function BillPage({ params }) {
  const { id } = await params;
  if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) notFound();
  const invoice = await getInvoice(id);
  if (!invoice) notFound();
  const bill = invoice.invoice_no || `Bill ${invoice.id}`;

  return (
    <>
      <Link className={styles.back} href="/">← All bills</Link>
      <article className={`sheet ${styles.paper}`} aria-label={`Bill ${bill}`}>
        <header className={styles.invoiceHead}>
          <h1 className={styles.shopName}>Track Desk<br />Stationery</h1>
          <div className={styles.billMeta}><span className={styles.eyebrow}>Bill number</span><strong>{bill}</strong><span className={styles.subtle}>{date(invoice.invoice_date)}</span></div>
        </header>
        <div className={styles.billTo}>
          <div><p className={styles.eyebrow}>Billed to</p><h2><Link href={`/customers/${invoice.customer_id}`}>{invoice.customer}</Link></h2>{invoice.phone && <div className={styles.mono}>{invoice.phone}</div>}{invoice.address && <address>{invoice.address}</address>}</div>
        </div>
        <div className={styles.scroll} role="region" aria-label="Bill items" tabIndex={0}>
          <table className={`ledger ${styles.table}`}>
            <thead><tr><th scope="col">Item</th><th scope="col" className="num">Qty</th><th scope="col" className="num">Rate</th><th scope="col" className="num">Amount</th></tr></thead>
            <tbody>{invoice.lines.map((line) => <tr key={line.id}><td className={styles.lineName}>{line.name}</td><td className="num">{line.qty.toLocaleString("en-IN")}</td><td className="num">{money(line.unit_price)}</td><td className="num">{money(line.line_total)}</td></tr>)}</tbody>
          </table>
        </div>
        <dl className={styles.totals}><div className={styles.grandTotal}><dt>Total</dt><dd>{money(invoice.total)}</dd></div></dl>
      </article>
    </>
  );
}
