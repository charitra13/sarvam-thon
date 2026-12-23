import Link from "next/link";
import { notFound } from "next/navigation";
import { countBills, getCustomer, searchBills } from "../../../../lib/data.js";
import BillList from "../../../../components/BillList.js";
import Page from "../../../../components/Page.js";
import { parseBillSearchParams } from "../../../../components/format.js";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";
export const metadata = { title: "Customer" };

export default async function CustomerPage({ params, searchParams }) {
  const { id } = await params;
  if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) notFound();
  const customer = await getCustomer(id);
  if (!customer) notFound();

  const filters = parseBillSearchParams(await searchParams);
  const wanted = { ...filters, customer_id: customer.id };
  const [found, counts] = await Promise.all([searchBills(wanted), countBills(wanted)]);

  const basePath = `/customers/${customer.id}`;
  const newBillHref = `/invoices/new?customer=${customer.id}`;

  return (
    <Page
      title={customer.name}
      parent={{ href: "/customers", label: "Customers" }}
      table
      actions={<Link href={newBillHref} className={buttonVariants()}>New bill</Link>}
    >
      <Card className="py-0">
        <dl className="grid sm:grid-cols-[14rem_1fr]">
          {[["Phone", customer.phone], ["Address", customer.address]].map(([label, value]) => (
            <div key={label} className="px-5 py-4 not-first:border-t sm:not-first:border-t-0 sm:not-first:border-l">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-medium whitespace-pre-line wrap-anywhere tabular-nums">{value || "Not given"}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <BillList
        {...found}
        counts={counts}
        basePath={basePath}
        filters={filters}
        placeholder="Bill number, item or amount"
        showCustomer={false}
        emptyTitle="No bills for this customer yet"
        emptyActionHref={newBillHref}
        label={`Bills for ${customer.name}`}
      />
    </Page>
  );
}
