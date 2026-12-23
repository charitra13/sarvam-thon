import Link from "next/link";
import { listCustomers } from "../../../lib/data.js";
import styles from "../../../components/pages.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Customers · Munshi" };

export default async function CustomersPage() {
  const customers = await listCustomers();
  return (
    <>
      <header className="page-head"><h1>Customers</h1></header>
      <section className={`sheet ${styles.registerSheet}`} aria-label="Customers">
        <div className={styles.scroll} role="region" aria-label="Customer list" tabIndex={0}>
          <table className={`ledger ${styles.table}`}>
            <thead><tr><th scope="col">Customer</th><th scope="col">Phone</th><th scope="col">Address</th></tr></thead>
            <tbody>{customers.map((customer) => <tr key={customer.id}><td className={styles.lineName}><Link href={`/customers/${customer.id}`}>{customer.name}</Link></td><td className={styles.mono}>{customer.phone || "—"}</td><td className={styles.subtle}>{customer.address || "—"}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}
