import Link from "next/link";
import styles from "./pages.module.css";

export default function BillFilters({
  basePath,
  filters,
  placeholder = "Bill number, customer, item or amount",
}) {
  const { q, from, to, hasFilters } = filters;

  return (
    <form
      key={`${q}|${from}|${to}`}
      method="get"
      action={basePath}
      className={`sheet ${styles.filterForm}`}
      role="search"
      aria-label="Search bills"
    >
      <label className={`field ${styles.filterSearch}`}>
        Search
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder={placeholder}
        />
      </label>
      <label className="field">
        From
        <input type="date" name="from" defaultValue={from} />
      </label>
      <label className="field">
        To
        <input type="date" name="to" defaultValue={to} />
      </label>
      <div className={styles.filterActions}>
        <button type="submit" className="btn btn--red">Search</button>
        {hasFilters && (
          <Link href={basePath} className="btn btn--ghost">Clear</Link>
        )}
      </div>
    </form>
  );
}
