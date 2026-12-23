import { getBill, listAliases, listCustomers, listItems } from "../../../../lib/data.js";
import { normalizeFromBill, parseParamId } from "../../../../lib/draft.js";
import BillForm from "../../../../components/BillForm.js";

export const dynamic = "force-dynamic";
export const metadata = { title: "New bill · Munshi" };

function todayKolkata() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export default async function NewBillPage({ searchParams }) {
  const params = await searchParams;
  const rawCustomerId = parseParamId(params?.customer);
  const rawFromId = parseParamId(params?.from);

  const [rawItems, rawAliases, rawCustomers, rawFromBill] = await Promise.all([
    listItems(),
    listAliases(),
    listCustomers(),
    rawFromId !== null ? getBill(rawFromId) : Promise.resolve(null),
  ]);

  const categories = [...new Set(rawItems.map((item) => item.category).filter(Boolean))].sort();
  const items = rawItems.map(({ id, name, unit, sell_price }) => ({ id, name, unit, sell_price }));
  const aliases = rawAliases.map(({ alias, item_id }) => ({ alias, item_id }));
  const customers = rawCustomers.map(({ id, name, phone }) => ({ id, name, phone }));
  const initialCustomerId = rawCustomerId !== null && customers.some((c) => c.id === rawCustomerId)
    ? rawCustomerId
    : null;
  const fromBill = normalizeFromBill(rawFromBill);

  return (
    <>
      <header className="page-head">
        <h1>New bill</h1>
      </header>
      <BillForm
        items={items}
        categories={categories}
        aliases={aliases}
        customers={customers}
        initialCustomerId={initialCustomerId}
        fromBill={fromBill}
        defaultDate={todayKolkata()}
      />
    </>
  );
}
