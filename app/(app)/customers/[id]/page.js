import Link from "next/link";
import { notFound } from "next/navigation";
import { getCustomer, searchBills } from "../../../../lib/data.js";
import BillFilters from "../../../../components/BillFilters.js";
import BillTable from "../../../../components/BillTable.js";
import { parseBillSearchParams } from "../../../../components/format.js";
import styles from "../../../../components/pages.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Customer · Munshi" };

export default async function CustomerPage({ params, searchParams }) {
  const { id } = await params;
  if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) notFound();
  const customer = await getCustomer(id);
  if (!customer) notFound();

  const filters = parseBillSearchParams(await searchParams);
  const { bills, count, page, pages } = await searchBills({
    customer_id: customer.id,
    q: filters.q,
    from: filters.from,
    to: filters.to,
    page: filters.page,
  });

  const basePath = `/customers/${customer.id}`;
  const newBillHref = `/invoices/new?customer=${customer.id}`;

  return (
    <>
      <Link className={styles.back} href="/customers">← All customers</Link>
      <header className="page-head">
        <div className={styles.headDetails}>
          <h1>{customer.name}</h1>
          {customer.phone && <p className={styles.mono}>{customer.phone}</p>}
          {customer.address && <p className={styles.subtle}>{customer.address}</p>}
        </div>
        <Link href={newBillHref} className="btn btn--red">New bill</Link>
      </header>
      <BillFilters
        basePath={basePath}
        filters={filters}
        placeholder="Bill number, item or amount"
      />
      <BillTable
        bills={bills}
        count={count}
        page={page}
        pages={pages}
        basePath={basePath}
        filters={filters}
        showCustomer={false}
        emptyTitle="No bills for this customer yet"
        emptyActionHref={newBillHref}
        ariaLabel={`Bills for ${customer.name}`}
      />
    </>
  );
}
