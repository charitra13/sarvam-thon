import Link from "next/link";
import { searchBills } from "../../lib/data.js";
import styles from "../../components/pages.module.css";

export const dynamic = "force-dynamic";

const money = (value) => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const date = (value) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default async function BillsPage() {
  const { bills: invoices } = await searchBills();
  return (
    <>
      <header className="page-head"><h1>Bills</h1></header>
      <section className={`sheet ${styles.registerSheet}`} aria-label="Bills">
        <div className={styles.scroll} role="region" aria-label="Bill list" tabIndex={0}>
          <table className={`ledger ${styles.table}`}>
            <thead><tr><th scope="col">Bill no.</th><th scope="col">Date</th><th scope="col">Customer</th><th scope="col" className="num">Amount</th></tr></thead>
            <tbody>{invoices.map((invoice) => <tr key={invoice.id}><td><Link className={styles.billLink} href={`/invoices/${invoice.id}`}>{invoice.invoice_no || `Bill ${invoice.id}`}</Link></td><td className={styles.subtle}>{date(invoice.invoice_date)}</td><td><Link href={`/customers/${invoice.customer_id}`}>{invoice.customer}</Link></td><td className="num">{money(invoice.total)}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}
