import { LoadingCard, LoadingPage, LoadingTable, loadingText } from "../../../components/Loading.js";

export default function Loading() {
  return (
    <LoadingPage title="Dashboard" description={loadingText}>
      <div className="grid gap-4 @3xl/main:grid-cols-[1fr_3fr]">
        <LoadingCard className="h-18 @3xl/main:h-27" />
        <LoadingCard className="h-54 @3xl/main:h-27" />
      </div>
      <LoadingCard className="mt-17 h-109 max-md:mt-32 max-md:h-130" />
      <LoadingTable rows={8} />
    </LoadingPage>
  );
}
