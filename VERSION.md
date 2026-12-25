# Version history

## 2.1.0

- Add bill entry by voice. Tap the mic to speak a whole bill or hold it for one item, in Hindi or English.
  The customer, items, answers, corrections and "bill poora" can all be spoken. Uncertain items and
  customers are asked about, and only a person can save.
- Add a final bill step, for spoken and typed bills. It goes through everything still open, then shows the
  total. "Done" replaces saving straight from the line box.
- Add extra charges, up to 10 a bill, and automatic rounding to the nearest rupee, with exactly 50 paise
  dropped. Both are listed on the saved and printed bill. Bills saved before this are unchanged.
- Remember the item picked for a name, so the next bill fills it in without a question.
- Keep words that were not clear, and recordings that could not be sent, on the page until someone deals
  with them.
- Keep the line box and buttons above a phone's keyboard, and make the bill's controls easier to tap.
- Read "rate ₹40", and "bala" after a number as "wala".
- Stop taking an item's own number for the quantity, as in "8628 Sketch Book", or a size, as in "200 page
  copy". Read "2 rupaye 05 paise" as 2.05, and empty a saved rate when the unit is changed.
- Previews use `PREVIEW_DATABASE_URL` and stop if it is missing, so they can no longer change live bills.

## 2.0.1

- Match a typed line to its items about 6 times faster, with the same results.
- Speed up bill lists, ⌘K search, opening New bill, and saving a bill: count matching bills once, build
  the item index once in the browser, stop reloading the item list on save, stop prefetching every list row,
  and skip the login check for static files.

## 2.0.0

- Rename the app from Munshi to Mnemon.
- Turn the hackathon demo into a plain billing app: items, customers and bills. Remove slip scanning,
  voice calls, dispatch, stock and the payment ledger. Existing tables and columns stay in the
  database, unused.
- Add typed bill entry. A line such as "sau rubber doms paanch wala" becomes quantity, item, printed
  price and rate; uncertain items are asked about, never guessed.
- Add bill search by number, customer, item, amount and date. Every bill can now be reached; before,
  only the shop's latest 500 were listed, even on a customer's own page.
- Add a dashboard with billed amounts against the period before, a bill calendar, categories, top customers
  and top items. It is the new home page; the bill list moved to `/invoices`.
- Redesign every screen with shadcn/ui in light and dark themes, and add a ⌘K / Ctrl+K search.
- Add bill cancelling, corrected copies and a print view. Saving the same bill twice stores it once.
- Require a shop password. `SHOP_PASSWORD` must be set before anyone can sign in.
- Update Next.js to 16.4.6 and semver to 7.8.6 to close eight moderate security advisories.

## 1.0.1

- Keep unnumbered product rows in partially parsed slips and retain incomplete rows with rate cells.
- Scope remembered continuation names to their full product context and replace inherited printed
  prices when a continuation supplies another price.
- Derive review requirements from original OCR, bind acknowledgements to checked values, and
  require review of total discrepancies greater than ₹0.50.
- Add regression cases for all six correctness review findings; validate 72 tests, the production
  build, and invoice/alias persistence and rollback on disposable local PostgreSQL.

## 1.0.0

- Separate slip-row extraction from inventory matching. Keep source text and figures, retrieve
  bounded Hindi/English catalog candidates, and flag ambiguous products and pack variants.
- Require review of inferred rates, missing figures, edited lines and total discrepancies.
  Validate entire invoices before saving and preserve written rounding amounts in bills and ledgers.
- Add optional, explicitly confirmed item aliases behind a separate database migration; keep
  remembering disabled when its table is absent.
- Add deterministic regression coverage for captured Ankur Hindi/default-English and Sanjeev
  OCR, candidate matching, invoice validation and persistence. Other test photos and real-photo
  product identities still require manual validation.
- Validate invoice rounding, stock and ledger consistency, alias migration idempotency, and
  transaction rollback on foreign-key failures against disposable local PostgreSQL.

## 0.6.0-alpha.1 — unfinished checkpoint

- Draft separate slip-row parsing and bounded catalog candidate matching, with Hindi spelling
  normalization, arithmetic warnings, and review controls. Add 37 deterministic regression tests.
- Draft explicit alias learning behind an optional, unapplied database migration. No production
  schema migration has been applied.
- Not release-ready: fallback extraction still needs numeric grounding; server-side invoice
  validation and review acknowledgements need tightening. Alias availability and inferred rate
  corrections also need review. Independent final code review remains pending.

## 0.5.1

- Replace Neon's demo inventory with the final CSV catalog: 3,950 items across 12 categories,
  mapped to the existing item schema by SKU. Use `unit_size` as the unit, defaulting to `pc`.
- Preserve invoice details and ledger balances; clear six demo invoice item links whose reused
  SKUs now identify different products. CSV fields absent from the current schema are not imported.

## 0.5.0

- Scan several slips at once for one customer: choose or drop multiple photos, or add camera shots one
  by one. Each slip is read and matched in turn, and all lines merge into one invoice for review.
  A failed slip can be retried without re-reading the others.

## 0.4.0

- Switch the whole UI to Helvetica Neue (Helvetica/Arial fallback) and drop the four Google fonts. Colors
  and the ledger theme are unchanged; heading weights, note sizes and label weights are retuned for the new face.

## 0.3.0

- Open the hackathon demo directly on the dashboard without login, remove sign-out and session
  checks, and redirect old login links to the dashboard.

## 0.2.1

- Fix slip reading: teach the matcher the bill-book columns (S.No, quantity, description, rate, amount),
  read handwritten numbers in code (S = 5, "/" paise mark) and price lines from the written amount.

## 0.2.0

- Add the Munshi app: Sarvam Vision slip OCR, sarvam-105b inventory matching, invoices, inventory,
  customer ledger, Bulbul Hinglish calls, demo login and Neon Postgres storage.
- Fix `first-call.js` sending an invalid `reasoning_effort` value.

## 0.1.0

- Add a Bun chat example using the Sarvam SDK and environment-based credentials.
