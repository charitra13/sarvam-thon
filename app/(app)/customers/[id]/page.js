import Link from "next/link";
import { notFound } from "next/navigation";
import { getCustomer, searchBills } from "../../../../lib/data.js";
import styles from "../../../../components/pages.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Customer · Munshi" };

const money = (value) => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const date = (value) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default async function CustomerPage({ params }) {
  const { id } = await params;
  if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) notFound();
  const customer = await getCustomer(id);
  if (!customer) notFound();
  const { bills: invoices } = await searchBills({ customer_id: customer.id });
  return (
    <>
      <Link className={styles.back} href="/customers">← All customers</Link>
      <header className="page-head"><div><h1>{customer.name}</h1>{customer.phone && <p className={styles.mono}>{customer.phone}</p>}{customer.address && <p className={styles.subtle}>{customer.address}</p>}</div></header>
      <section className={`sheet ${styles.registerSheet}`} aria-label={`Bills for ${customer.name}`}>
        <div className={styles.scroll} role="region" aria-label="Bill list" tabIndex={0}>
          <table className={`ledger ${styles.table}`}>
            <thead><tr><th scope="col">Bill no.</th><th scope="col">Date</th><th scope="col" className="num">Amount</th></tr></thead>
            <tbody>{invoices.map((invoice) => <tr key={invoice.id}><td><Link className={styles.billLink} href={`/invoices/${invoice.id}`}>{invoice.invoice_no || `Bill ${invoice.id}`}</Link></td><td className={styles.subtle}>{date(invoice.invoice_date)}</td><td className="num">{money(invoice.total)}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}
