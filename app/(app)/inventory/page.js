import { listItems } from "../../../lib/data.js";
import InventoryTable from "../../../components/InventoryTable.js";
import { firstParam } from "../../../components/format.js";

export const dynamic = "force-dynamic";
export const metadata = { title: "Items" };

export default async function ItemsPage({ searchParams }) {
  const [items, params] = await Promise.all([listItems(), searchParams]);
  const search = firstParam(params?.q);
  return <InventoryTable key={search} items={items} initialSearch={search} />;
}
