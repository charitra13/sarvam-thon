"use client";

import { useId, useMemo, useRef, useState } from "react";
import { updateItemAction } from "../app/actions.js";
import { formatMoney } from "./format.js";
import styles from "./pages.module.css";

const MAX_VISIBLE = 100;

function ItemRow({ item }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: item.name, unit: item.unit, sell_price: String(item.sell_price) });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const inFlight = useRef(false);
  const formId = useId();

  function startEdit() {
    setDraft({ name: item.name, unit: item.unit, sell_price: String(item.sell_price) });
    setError("");
    setSaved(false);
    setEditing(true);
  }

  async function handleSave(event) {
    event.preventDefault();
    if (inFlight.current || pending) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const formData = new FormData(event.currentTarget);
      formData.set("id", String(item.id));
      formData.set("name", draft.name);
      formData.set("unit", draft.unit);
      formData.set("sell_price", draft.sell_price);
      const result = await updateItemAction(null, formData);
      if (result?.error) {
        setError(result.error);
      } else {
        setEditing(false);
        setSaved(true);
      }
    } catch {
      setError("Could not update the item. Check your connection, or sign in again in another tab, then retry.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <tr>
      <td className={`${styles.mono} ${styles.dateCell}`}>{item.sku}</td>
      <td className={styles.lineName}>
        {editing ? (
          <label>
            <span className={styles.srOnly}>Item name for {item.name}</span>
            <input
              className={styles.inlineInput}
              form={formId}
              name="name"
              value={draft.name}
              onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
              required
              maxLength={200}
              disabled={pending}
            />
          </label>
        ) : item.name}
      </td>
      <td>{item.category}</td>
      <td className={styles.subtle}>
        {editing ? (
          <label>
            <span className={styles.srOnly}>Unit for {item.name}</span>
            <input
              className={`${styles.inlineInput} ${styles.inlineUnit}`}
              form={formId}
              name="unit"
              value={draft.unit}
              onChange={(event) => setDraft((prev) => ({ ...prev, unit: event.target.value }))}
              required
              maxLength={30}
              disabled={pending}
            />
          </label>
        ) : item.unit}
      </td>
      <td className="num">
        {editing ? (
          <label>
            <span className={styles.srOnly}>Rate in rupees for {item.name}</span>
            <input
              className={`${styles.inlineInput} ${styles.inlineRate}`}
              form={formId}
              name="sell_price"
              type="number"
              min="0"
              step="0.01"
              value={draft.sell_price}
              onChange={(event) => setDraft((prev) => ({ ...prev, sell_price: event.target.value }))}
              required
              disabled={pending}
              inputMode="decimal"
            />
          </label>
        ) : item.sell_price === 0 ? (
          <span className={styles.rateMuted}>No rate</span>
        ) : (
          <span className={styles.mono}>{formatMoney(item.sell_price)}</span>
        )}
      </td>
      <td>
        {editing ? (
          <form id={formId} onSubmit={handleSave} className={styles.rowActions}>
            <button className="btn btn--red" type="submit" disabled={pending} aria-label={`Save ${item.name}`}>
              {pending ? "Saving…" : "Save"}
            </button>
            <button
              className="btn btn--ghost"
              type="button"
              disabled={pending}
              onClick={() => {
                setEditing(false);
                setError("");
              }}
            >
              Cancel
            </button>
            {error && (
              <p>
                <span className={styles.error} role="alert">{error}</span>
              </p>
            )}
          </form>
        ) : (
          <div className={styles.rowActions}>
            <button
              className="btn btn--ghost"
              type="button"
              onClick={startEdit}
              aria-label={`Edit ${item.name}`}
            >
              Edit
            </button>
            {saved && (
              <p aria-live="polite">
                <span className={styles.success}>Saved</span>
              </p>
            )}
          </div>
        )}
      </td>
    </tr>
  );
}

export default function InventoryTable({ items }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");

  const categories = useMemo(
    () => [...new Set(items.map((item) => item.category))].sort(),
    [items],
  );
  const indexed = useMemo(
    () =>
      items.map((item) => ({
        item,
        key: `${item.sku} ${item.name} ${item.category}`.toLocaleLowerCase("en-IN"),
      })),
    [items],
  );

  const query = search.trim().toLocaleLowerCase("en-IN");
  const matches = useMemo(
    () =>
      indexed
        .filter(({ item, key }) => (!category || item.category === category) && (!query || key.includes(query)))
        .map(({ item }) => item),
    [indexed, category, query],
  );

  const shown = matches.slice(0, MAX_VISIBLE);
  const isFiltered = Boolean(query || category);
  const statusText = matches.length > MAX_VISIBLE
    ? `Showing ${MAX_VISIBLE} of ${matches.length.toLocaleString("en-IN")}. Search to narrow it down.`
    : isFiltered
      ? `Showing ${matches.length.toLocaleString("en-IN")} of ${items.length.toLocaleString("en-IN")} items.`
      : `${items.length.toLocaleString("en-IN")} ${items.length === 1 ? "item" : "items"}.`;

  return (
    <>
      <div className={styles.toolbar}>
        <div className={styles.toolbarControls}>
          <label className={`field ${styles.search}`}>
            Search items
            <input
              type="search"
              placeholder="Item name, SKU or category"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label className={`field ${styles.selectField}`}>
            Category
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {categories.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
          {isFiltered && (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setSearch("");
                setCategory("");
              }}
            >
              Clear
            </button>
          )}
        </div>
        <p className={styles.subtle} role="status">{statusText}</p>
      </div>

      <section className={`sheet ${styles.registerSheet}`} aria-label="Items">
        <div className={styles.scroll} role="region" aria-label="Item list" tabIndex={0}>
          <table className={`ledger ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">SKU</th>
                <th scope="col">Item name</th>
                <th scope="col">Category</th>
                <th scope="col">Unit</th>
                <th scope="col" className="num">Rate</th>
                <th scope="col">Edit</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => <ItemRow key={item.id} item={item} />)}
              {!shown.length && (
                <tr>
                  <td colSpan={6}>
                    <div className={styles.empty}>
                      {items.length ? (
                        <>
                          <h2>Nothing matches this search</h2>
                          <p>Try another word or clear the filters.</p>
                          <button
                            type="button"
                            className="btn"
                            onClick={() => {
                              setSearch("");
                              setCategory("");
                            }}
                          >
                            Clear filters
                          </button>
                        </>
                      ) : (
                        <>
                          <h2>No items yet</h2>
                          <p>Add your first item using the form above.</p>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className={styles.footer}>Amounts in INR</div>
      </section>
    </>
  );
}
