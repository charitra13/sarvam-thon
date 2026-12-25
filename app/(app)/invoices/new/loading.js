import { LoadingCard, LoadingPage } from "../../../../components/Loading.js";

export default function Loading() {
  return (
    <LoadingPage title="New bill" description="Speak each line, or type it the way you would say it." className="max-w-6xl">
      <LoadingCard className="h-26 max-md:h-71" />
      <LoadingCard className="h-44" />
      <LoadingCard className="h-36" />
    </LoadingPage>
  );
}
