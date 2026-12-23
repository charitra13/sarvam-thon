"use client";

import { useId, useRef, useState } from "react";
import { addItemAction } from "../app/actions.js";
import styles from "./pages.module.css";

export default function AddItemForm({ categories = [] }) {
  const defaultCategory = categories[0] || "Uncategorized";
  const [name, setName] = useState("");
  const [category, setCategory] = useState(defaultCategory);
  const [unit, setUnit] = useState("pc");
  const [rate, setRate] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [savedName, setSavedName] = useState("");
  const inFlight = useRef(false);
  const id = useId();

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current || pending) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    setSavedName("");
    try {
      const formData = new FormData(event.currentTarget);
      formData.set("name", name);
      formData.set("category", category);
      formData.set("unit", unit);
      formData.set("sell_price", rate);
      const result = await addItemAction(null, formData);
      if (result?.error) {
        setError(result.error);
      } else if (result?.ok) {
        setSavedName(result.item.name);
        setName("");
        setUnit("pc");
        setRate("");
      } else {
        setError("Could not add the item.");
      }
    } catch {
      setError("Could not add the item. Check your connection, or sign in again in another tab, then retry.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <details className={styles.disclosure}>
      <summary>+ Add an item</summary>
      <div className={styles.disclosureBody}>
        <p className={styles.subtle}>A new SKU is assigned automatically. Enter 0 if there is no saved rate yet.</p>
        <form onSubmit={handleSubmit} className={styles.form}>
          <label className={`field ${styles.full}`}>
            Item name
            <input
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={200}
              placeholder="e.g. Classmate ruled notebook, 172 pages"
              disabled={pending}
            />
          </label>
          <label className="field">
            Category
            <input
              name="category"
              list={`${id}-categories`}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              required
              maxLength={100}
              disabled={pending}
            />
          </label>
          <datalist id={`${id}-categories`}>
            {categories.map((item) => <option key={item} value={item} />)}
          </datalist>
          <label className="field">
            Unit
            <input
              name="unit"
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
              placeholder="pc, pack, box"
              required
              maxLength={30}
              disabled={pending}
            />
          </label>
          <label className="field">
            Rate (₹)
            <input
              className={styles.mono}
              name="sell_price"
              type="number"
              min="0"
              step="0.01"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
              placeholder="0"
              required
              disabled={pending}
              inputMode="decimal"
            />
          </label>
          <button className={`btn btn--red ${styles.formSubmit}`} type="submit" disabled={pending}>
            {pending ? "Adding…" : "Add item"}
          </button>
          <div className={styles.message} aria-live="polite" aria-atomic="true">
            {error && <span className={styles.error} role="alert">{error}</span>}
            {savedName && <span className={styles.success} role="status">Added {savedName}.</span>}
          </div>
        </form>
      </div>
    </details>
  );
}
