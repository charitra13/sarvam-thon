import Link from "next/link";
import { billLabel, billSearchHref, formatBillDate, formatMoney } from "./format.js";
import styles from "./pages.module.css";

export default function BillTable({
  bills,
  count,
  page,
  pages,
  basePath,
  filters,
  showCustomer = true,
  emptyTitle = "No bills yet",
  emptyActionHref = "/invoices/new",
  ariaLabel = "Bills",
}) {
  const { q, from, to, hasFilters } = filters;
  const colSpan = showCustomer ? 4 : 3;
  const countText = hasFilters
    ? `${count.toLocaleString("en-IN")} matching ${count === 1 ? "bill" : "bills"}`
    : `${count.toLocaleString("en-IN")} ${count === 1 ? "bill" : "bills"}`;

  return (
    <>
      <div className={styles.resultsBar}>
        <p className={styles.subtle} role="status">{countText}</p>
        {pages > 1 && (
          <p className={styles.subtle}>Page {page} of {pages}</p>
        )}
      </div>
      <section className={`sheet ${styles.registerSheet}`} aria-label={ariaLabel}>
        <div className={styles.scroll} role="region" aria-label="Bill list" tabIndex={0}>
          <table className={`ledger ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">Bill no.</th>
                <th scope="col" className={styles.dateColumn}>Date</th>
                {showCustomer && <th scope="col">Customer</th>}
                <th scope="col" className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {bills.map((bill) => (
                <tr key={bill.id}>
                  <td>
                    <div className={styles.billCell}>
                      <Link className={styles.billLink} href={`/invoices/${bill.id}`}>
                        {billLabel(bill)}
                      </Link>
                      {bill.cancelled_at && (
                        <span className={styles.cancelledTag}>Cancelled</span>
                      )}
                      <span className={styles.phoneDate}>{formatBillDate(bill.invoice_date)}</span>
                    </div>
                  </td>
                  <td className={`${styles.subtle} ${styles.dateCell} ${styles.dateColumn}`}>
                    {formatBillDate(bill.invoice_date)}
                  </td>
                  {showCustomer && (
                    <td>
                      <Link href={`/customers/${bill.customer_id}`}>{bill.customer}</Link>
                    </td>
                  )}
                  <td className="num mono">{formatMoney(bill.total)}</td>
                </tr>
              ))}
              {!bills.length && (
                <tr>
                  <td colSpan={colSpan}>
                    <div className={styles.empty}>
                      {hasFilters ? (
                        <>
                          <h2>Nothing matches this search</h2>
                          <p>Try a different word or date range.</p>
                          <Link href={basePath} className="btn">Clear search</Link>
                        </>
                      ) : (
                        <>
                          <h2>{emptyTitle}</h2>
                          <p>Create a bill to see it listed here.</p>
                          <Link href={emptyActionHref} className="btn btn--red">New bill</Link>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <nav className={styles.pagination} aria-label="Bill pages">
            {page > 1 ? (
              <Link
                href={billSearchHref(basePath, { q, from, to, page: page - 1 })}
                className="btn"
              >
                Previous
              </Link>
            ) : (
              <span className={styles.pageDisabled} aria-disabled="true">Previous</span>
            )}
            <span className={styles.pageStatus}>Page {page} of {pages}</span>
            {page < pages ? (
              <Link
                href={billSearchHref(basePath, { q, from, to, page: page + 1 })}
                className="btn"
              >
                Next
              </Link>
            ) : (
              <span className={styles.pageDisabled} aria-disabled="true">Next</span>
            )}
          </nav>
        )}
      </section>
    </>
  );
}
