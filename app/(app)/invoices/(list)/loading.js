import { LoadingPage, LoadingTable } from "../../../../components/Loading.js";

export default function Loading() {
  return (
    <LoadingPage table title="Bills" description="Every bill made in the shop. Saved bills are never edited, only cancelled.">
      <LoadingTable />
    </LoadingPage>
  );
}
