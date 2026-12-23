# Mnemon

A plain billing app for a wholesale stationery shop. It replaces handwritten paper bills, so any
bill can be found again later.

The name comes from the *mnemones*, officials in ancient Greek cities whose memory of agreements
settled disputes.

## Features

- New bill by voice: tap the mic, say "party" and the customer's name, then each item, and "bill poora"
  to finish. Hold the mic to speak one item. "Pehla" answers a question, "nahi, do sau" corrects the last
  quantity and "hata do" removes the last line. A person always taps Save
- Or type the lines the way you would say them, such as `sau rubber doms paanch wala` or
  `2 darjan natraj 621 pencil rate 2.50`
- Hindi and English item names are matched to the item list. When the match is not certain, the app
  asks "Did you mean…" instead of guessing, and remembers the answer for the next bill. New items can
  be added from the bill
- The final bill shows everything still open, takes extra charges such as packing, and rounds to the
  nearest rupee
- Dashboard for the last 7 days, 30 days or 12 months: billed amounts against the period before, a bill
  calendar, categories, top customers and top items. Cancelled bills never count
- Find any bill by number, customer, phone, item, amount or date, or jump anywhere with ⌘K / Ctrl+K
- Print a bill, or cancel it and make a corrected one. Saved bills are never edited
- Item list with rates, and a customer list
- Light and dark themes. Bills always print black on white
- One shared shop password

## Setup

Requires Bun and a Neon Postgres database. Put these in `.env`:

- `DATABASE_URL` (Neon pooled connection string)
- `SHOP_PASSWORD` (12 characters or more; nobody can sign in until it is set)
- `SARVAM_API_KEY` (turns speech into words; without it, typing still works)

```sh
bun install
bun run dev      # http://localhost:3000
bun run build
bun run test
```

Tables are created on the first request, and demo items and customers are added only when the item
table is empty. On Vercel, set the same three environment variables, and give previews a database of
their own in `PREVIEW_DATABASE_URL`: they stop rather than use the live one. Changing `SHOP_PASSWORD`
signs everyone out.

Browsers allow the microphone only over HTTPS or on `localhost`. The app does not store recordings.

The bill storage tests wipe tables, so they run only against a local Postgres:

```sh
TEST_DATABASE_URL="postgres://user@127.0.0.1:5432/mnemon_test?sslmode=disable" bun run test
```
