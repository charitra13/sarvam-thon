import { LoadingCard, LoadingPage } from "../../../../components/Loading.js";

export default function Loading() {
  return (
    <LoadingPage parent={{ href: "/invoices", label: "Bills" }} className="max-w-6xl">
      <LoadingCard className="h-20" />
      <LoadingCard className="h-125" />
    </LoadingPage>
  );
}
