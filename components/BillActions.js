"use client";

import { PrinterIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cancelBillAction } from "../app/actions.js";
import { Button, buttonVariants } from "@/components/ui/button";

export default function BillActions({ billId, isCancelled, printNow }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const keepRef = useRef(null);
  const cancelRef = useRef(null);
  const correctRef = useRef(null);
  const wasCancelled = useRef(isCancelled);

  // Opened by a Print button in a list. The address loses print=1 so a refresh does not print again.
  useEffect(() => {
    if (!printNow || !new URLSearchParams(window.location.search).has("print")) return;
    window.history.replaceState(null, "", window.location.pathname);
    window.print();
  }, [printNow]);

  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  useEffect(() => {
    if (isCancelled && !wasCancelled.current) correctRef.current?.focus();
    wasCancelled.current = isCancelled;
  }, [isCancelled]);

  function closeConfirm() {
    setConfirming(false);
    setError("");
    requestAnimationFrame(() => cancelRef.current?.focus());
  }

  async function handleCancel() {
    // Ref guard blocks rapid double-clicks before React disables the button.
    if (inFlight.current || pending) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const result = await cancelBillAction(billId);
      if (result?.error) {
        setError(result.error);
      } else {
        setConfirming(false);
      }
    } catch {
      setError("Could not cancel the bill. Check your connection, or sign in again in another tab, then retry.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => window.print()}><PrinterIcon />Print</Button>
        {isCancelled ? (
          <Link ref={correctRef} href={`/invoices/new?from=${billId}`} className={buttonVariants({ variant: "outline" })}>
            Make a corrected bill
          </Link>
        ) : !confirming && (
          <Button
            ref={cancelRef}
            variant="outline"
            onClick={() => {
              setError("");
              setConfirming(true);
            }}
          >
            Cancel this bill
          </Button>
        )}
      </div>

      {!isCancelled && confirming && (
        <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive bg-card px-5 py-4" role="region" aria-label="Confirm cancelling bill" onKeyDown={(event) => event.key === "Escape" && !pending && closeConfirm()}>
          <div>
            <p><strong>Cancel this bill?</strong> This cannot be undone.</p>
            {error && <p className="mt-1 text-destructive" role="alert">{error}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={pending} onClick={handleCancel}>
              {pending ? "Cancelling…" : "Yes, cancel bill"}
            </Button>
            <Button
              ref={keepRef}
              variant="outline"
              disabled={pending}
              onClick={closeConfirm}
            >
              Keep bill
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
