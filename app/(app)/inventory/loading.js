import { LoadingPage, LoadingTable, loadingText } from "../../../components/Loading.js";

export default function Loading() {
  return <LoadingPage table title="Items" description={loadingText}><LoadingTable /></LoadingPage>;
}
