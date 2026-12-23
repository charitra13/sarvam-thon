"use client";

import { useActionState } from "react";
import { loginAction } from "./actions.js";
import styles from "./login.module.css";

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(loginAction, null);
  return (
    <div className={styles.cover}>
      <div className={styles.book}>
        <div className={styles.title}>
          <span className={styles.auspice}>॥ शुभ लाभ ॥</span>
          <h1 className="foil">Munshi</h1>
        </div>

        <form action={formAction} className={`sheet ${styles.page}`}>
          <p className="eyebrow">Track Desk Stationery</p>
          <h2>Open the ledger</h2>
          <label className="field" htmlFor="shop-password">
            Password
            <input
              id="shop-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          {state?.error && (
            <p className={`error ${styles.error}`} role="alert">
              {state.error}
            </p>
          )}
          <button type="submit" className="btn btn--red" disabled={pending}>
            {pending ? "Opening…" : "Open bahi"}
          </button>
        </form>
      </div>
    </div>
  );
}
