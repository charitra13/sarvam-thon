import Link from "next/link";
import { searchBills } from "../../lib/data.js";
import BillFilters from "../../components/BillFilters.js";
import BillTable from "../../components/BillTable.js";
import { parseBillSearchParams } from "../../components/format.js";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bills · Munshi" };

export default async function BillsPage({ searchParams }) {
  const filters = parseBillSearchParams(await searchParams);
  const { bills, count, page, pages } = await searchBills({
    q: filters.q,
    from: filters.from,
    to: filters.to,
    page: filters.page,
  });

  return (
    <>
      <header className="page-head">
        <h1>Bills</h1>
        <Link href="/invoices/new" className="btn btn--red">New bill</Link>
      </header>
      <BillFilters basePath="/" filters={filters} />
      <BillTable
        bills={bills}
        count={count}
        page={page}
        pages={pages}
        basePath="/"
        filters={filters}
        showCustomer
        emptyTitle="No bills yet"
        emptyActionHref="/invoices/new"
        ariaLabel="Bills"
      />
    </>
  );
}
