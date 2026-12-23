import { listCustomers } from "../../../lib/data.js";
import CustomersPanel from "../../../components/CustomersPanel.js";

export const dynamic = "force-dynamic";
export const metadata = { title: "Customers · Munshi" };

export default async function CustomersPage() {
  const customers = await listCustomers();
  return (
    <>
      <header className="page-head">
        <h1>Customers</h1>
      </header>
      <CustomersPanel initialCustomers={customers} />
    </>
  );
}
