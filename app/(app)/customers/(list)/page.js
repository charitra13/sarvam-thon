import { listCustomers } from "../../../../lib/data.js";
import CustomersPanel from "../../../../components/CustomersPanel.js";

export const dynamic = "force-dynamic";
export const metadata = { title: "Customers" };

export default async function CustomersPage() {
  const customers = await listCustomers();
  return <CustomersPanel initialCustomers={customers} />;
}
