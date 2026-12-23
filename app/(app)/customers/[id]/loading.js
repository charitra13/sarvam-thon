import { LoadingCard, LoadingPage, LoadingTable } from "../../../../components/Loading.js";

export default function Loading() {
  return (
    <LoadingPage table parent={{ href: "/customers", label: "Customers" }}>
      <LoadingCard className="h-19" />
      <LoadingTable />
    </LoadingPage>
  );
}
