"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { cancelBillAction } from "../app/actions.js";
import styles from "./pages.module.css";

export default function BillActions({ billId, isCancelled }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);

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
    <div className="no-print">
      <div className={styles.billActions}>
        <button type="button" className="btn btn--red" onClick={() => window.print()}>
          Print
        </button>
        {isCancelled ? (
          <Link href={`/invoices/new?from=${billId}`} className="btn">
            Make a corrected bill
          </Link>
        ) : !confirming && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setError("");
              setConfirming(true);
            }}
          >
            Cancel this bill
          </button>
        )}
      </div>

      {!isCancelled && confirming && (
        <div className={styles.confirmBox} role="region" aria-label="Confirm cancelling bill">
          <p><strong>Cancel this bill?</strong> This cannot be undone.</p>
          {error && (
            <p className={styles.error} role="alert">{error}</p>
          )}
          <div className={styles.confirmButtons}>
            <button
              type="button"
              className="btn btn--red"
              disabled={pending}
              onClick={handleCancel}
            >
              {pending ? "Cancelling…" : "Yes, cancel bill"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              disabled={pending}
              onClick={() => {
                setConfirming(false);
                setError("");
              }}
            >
              Keep bill
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
