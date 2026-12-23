import { listItems } from "../../../lib/data.js";
import InventoryTable from "../../../components/InventoryTable.js";
import AddItemForm from "../../../components/AddItemForm.js";

export const dynamic = "force-dynamic";
export const metadata = { title: "Items · Munshi" };

export default async function ItemsPage() {
  const items = await listItems();
  const categories = [...new Set(items.map((item) => item.category))].sort();
  return (
    <>
      <header className="page-head"><h1>Items</h1></header>
      <AddItemForm categories={categories} />
      <InventoryTable items={items} />
    </>
  );
}
