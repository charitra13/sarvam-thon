import Page from "./Page.js";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function LoadingPage({ title, children, ...props }) {
  return (
    <Page title={title ?? <Skeleton className="h-7 w-48" />} {...props}>
      <p className="sr-only" role="status">Loading…</p>
      {children}
    </Page>
  );
}

export const loadingText = <Skeleton className="h-5 w-44" />;

export function LoadingTable({ rows = 10 }) {
  return (
    <Card className="gap-0 py-0" aria-hidden="true">
      <div className="flex gap-2.5 px-5 py-4">
        <Skeleton className="h-9 w-full max-w-md" />
        <Skeleton className="h-9 w-40 max-md:hidden" />
        <Skeleton className="h-9 w-40 max-md:hidden" />
      </div>
      <div className="h-10 border-t bg-muted" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-[2.8rem] items-center gap-6 border-t px-5">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 max-w-64 flex-1" />
          <Skeleton className="ml-auto h-3.5 w-24 max-md:hidden" />
          <Skeleton className="h-3.5 w-20" />
        </div>
      ))}
    </Card>
  );
}

export function LoadingCard({ className }) {
  return (
    <Card className={`gap-4 px-5 ${className}`} aria-hidden="true">
      <Skeleton className="h-3.5 w-28" />
      <Skeleton className="min-h-6 flex-1" />
    </Card>
  );
}
