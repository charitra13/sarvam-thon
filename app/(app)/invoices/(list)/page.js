import Link from "next/link";
import { countBills, getItemName, searchBills } from "../../../../lib/data.js";
import BillList from "../../../../components/BillList.js";
import Page from "../../../../components/Page.js";
import { parseBillSearchParams } from "../../../../components/format.js";
import { buttonVariants } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bills" };

export default async function BillsPage({ searchParams }) {
  const filters = parseBillSearchParams(await searchParams);
  const [found, counts, itemName] = await Promise.all([
    searchBills(filters),
    countBills(filters),
    filters.item ? getItemName(filters.item) : filters.one_off,
  ]);

  return (
    <Page
      title="Bills"
      table
      description="Every bill made in the shop. Saved bills are never edited, only cancelled."
      actions={<Link href="/invoices/new" className={buttonVariants()}>New bill</Link>}
    >
      <BillList {...found} counts={counts} itemName={itemName} basePath="/invoices" filters={filters} />
    </Page>
  );
}
