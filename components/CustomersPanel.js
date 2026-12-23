"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { addCustomerAction } from "../app/actions.js";
import styles from "./pages.module.css";

function normalizePhone(value) {
  return String(value ?? "").replace(/[\s\-()]/g, "").toLowerCase();
}

function sortCustomers(list) {
  return [...list].sort(
    (a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.name.localeCompare(b.name) || a.id - b.id,
  );
}

export default function CustomersPanel({ initialCustomers }) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState(null);
  const inFlight = useRef(false);

  useEffect(() => {
    setCustomers(initialCustomers);
  }, [initialCustomers]);

  const indexed = useMemo(
    () =>
      customers.map((customer) => ({
        customer,
        nameKey: customer.name.toLocaleLowerCase("en-IN"),
        phoneKey: normalizePhone(customer.phone),
      })),
    [customers],
  );

  const query = search.trim().toLocaleLowerCase("en-IN");
  const phoneQuery = normalizePhone(search);
  const visible = useMemo(() => {
    if (!query) return customers;
    return indexed
      .filter(({ nameKey, phoneKey }) => nameKey.includes(query) || (phoneQuery && phoneKey.includes(phoneQuery)))
      .map(({ customer }) => customer);
  }, [customers, indexed, query, phoneQuery]);

  async function handleAdd(event) {
    event.preventDefault();
    if (inFlight.current || pending) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    setAdded(null);
    try {
      const result = await addCustomerAction({ name, phone, address });
      if (result?.error) {
        setError(result.error);
      } else if (result?.customer) {
        const created = result.customer;
        setCustomers((prev) =>
          prev.some((c) => c.id === created.id) ? prev : sortCustomers([...prev, created]),
        );
        setAdded(created);
        setName("");
        setPhone("");
        setAddress("");
        setSearch("");
      } else {
        setError("Could not add the customer.");
      }
    } catch {
      setError("Could not add the customer. Check your connection, or sign in again in another tab, then retry.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <details className={styles.disclosure}>
        <summary>+ Add a customer</summary>
        <div className={styles.disclosureBody}>
          <form onSubmit={handleAdd} className={styles.form}>
            <label className={`field ${styles.full}`}>
              Name
              <input
                name="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                maxLength={200}
                placeholder="e.g. Gupta Public School"
                disabled={pending}
              />
            </label>
            <label className="field">
              Phone
              <input
                name="phone"
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                maxLength={40}
                placeholder="Optional"
                disabled={pending}
              />
            </label>
            <label className="field">
              Address
              <input
                name="address"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                maxLength={500}
                placeholder="Optional"
                disabled={pending}
              />
            </label>
            <button className={`btn btn--red ${styles.formSubmit}`} type="submit" disabled={pending}>
              {pending ? "Adding…" : "Add customer"}
            </button>
            <div className={styles.message} aria-live="polite" aria-atomic="true">
              {error && <span className={styles.error} role="alert">{error}</span>}
              {added && (
                <span className={styles.success} role="status">
                  Added <Link href={`/customers/${added.id}`}>{added.name}</Link>.
                </span>
              )}
            </div>
          </form>
        </div>
      </details>

      <div className={styles.toolbar}>
        <label className={`field ${styles.search}`}>
          Search customers
          <input
            type="search"
            placeholder="Name or phone number"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <p className={styles.subtle} role="status">
          {query
            ? `Showing ${visible.length.toLocaleString("en-IN")} of ${customers.length.toLocaleString("en-IN")} customers`
            : `${customers.length.toLocaleString("en-IN")} ${customers.length === 1 ? "customer" : "customers"}`}
        </p>
      </div>

      <section className={`sheet ${styles.registerSheet}`} aria-label="Customers">
        <div className={styles.scroll} role="region" aria-label="Customer list" tabIndex={0}>
          <table className={`ledger ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">Customer</th>
                <th scope="col">Phone</th>
                <th scope="col">Address</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((customer) => (
                <tr key={customer.id}>
                  <td className={styles.lineName}>
                    <Link href={`/customers/${customer.id}`}>{customer.name}</Link>
                  </td>
                  <td className={`${styles.mono} ${styles.dateCell}`}>{customer.phone || "—"}</td>
                  <td className={styles.subtle}>{customer.address || "—"}</td>
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan={3}>
                    <div className={styles.empty}>
                      {customers.length ? (
                        <>
                          <h2>Nothing matches this search</h2>
                          <p>Try a different name or phone number.</p>
                          <button type="button" className="btn" onClick={() => setSearch("")}>
                            Clear search
                          </button>
                        </>
                      ) : (
                        <>
                          <h2>No customers yet</h2>
                          <p>Add your first customer using the form above.</p>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
