# Spec: voice entry for bills

Agreed with the user on 24 December 2026, against `development` at `d875d3d`. Ships as version 2.1.0
in one pull request.

## Goal

Someone at the counter fills a whole bill by talking. They tap the mic once, say "party Verma Book
Depot", then "sau rubber Doms paanch wala", then the next item. Lines appear as they speak. They tap
again, or say "bill poora", and see the finished bill with its final total. They tap **Save**.

The shop writes 10,000 to 20,000 handwritten bills a year and keeps them to settle disputes. So a
wrong quantity, item or customer that nobody notices is worse than an extra question.

## Words used here

- **composer**: the bar at the bottom of the New bill screen. It takes voice and typing.
- **clip**: one recording, normally one bill line.
- **question**: a row with status `ask` or `none`, as in `lib/draft.js`.
- **Heard list**: a strip above the line box, showing speech that did not become a row.
- **final bill**: the last view of the New bill screen, before saving.

## Rules that decide arguments

1. **Nothing spoken disappears silently.** Every clip ends as a row, a change to the bill, an entry in
   the Heard list, or a failed clip with Retry and Discard. A clip with no words in it gets a quiet note
   that blocks nothing, because shop noise makes many of them. Recordings lost by leaving the page are
   counted and mentioned on return.
2. **Uncertain means ask.** Voice goes through the same `draftLine` as typing. No language model picks
   items, customers, quantities or rates.
3. **Spoken order is kept.** "Nahi, do sau" must change the line said just before it, even if its clip
   comes back from the server first. An answer goes to the question on screen when it was spoken, and a
   correction to the line that was last then. If that line is gone, was changed by hand since, or is being
   typed in, or having its item searched, or the recording before it was discarded after it was said, the
   words go to the Heard list. What is said after a discard is about the line on the screen. A customer
   picked by hand is never replaced by one said earlier, or by a late answer.
4. **A person taps Save.** There is no spoken save.
5. **A total is called final only when nothing is open**: no question, missing quantity or rate, clip in
   progress, failed clip, Heard entry, or customer or item search with words in it, and a customer is
   chosen.
6. **Audio is not stored** by the app. The words are, in `invoice_items.raw_text`, as for typed lines.

## What the person sees

### The composer

One bar at the bottom on phone, tablet and computer: mic button, line box, **Add**, a small running
subtotal, and the customer's name. The name is there because the customer card scrolls out of sight on
a long bill; tapping it opens the customer picker.

| Gesture | Effect |
|---|---|
| Tap the mic | Starts listening. Each pause ends a line and listening goes on. |
| Tap again, or say "bill poora" | Ends it: finish the clips in progress, settle what is open, show the final bill. |
| Hold the mic | Records one item, added on release, like a WhatsApp voice note. For a noisy shop, and for answering a question once listening has ended. |
| **Done**, shown when the mic is off and the bill has rows | Goes to the final bill, for a typed bill. |

- A press shorter than 300 ms is a tap. While listening, any press is a tap.
- If a press brings up the browser's permission prompt, the hold is lost. Once allowed, a tap starts
  listening; a hold says "Hold again to speak".
- The button shows its state in words as well as colour: Speak, Listening, Writing. It says Listening
  only once the microphone is really on, so the first word is not cut off.
- Holding on the final bill goes back to the composer, then returns with the new line.
- The mic gives up after 1 minute of waiting for permission, 2 minutes of loading, 8 seconds without
  sound from the device, also while listening, or 5 seconds trying to stop, and is always released.
- Only the finger that pressed the button ends a hold.
- On computers F2 does the same as the button, tap and hold, also while typing in the line box. Only
  Ctrl+K and ⌘K are taken today. F2 can't start the mic while the search window is open.
- Phones and tablets get a large mic button. Tablets and computers show quantity, rate and amount in
  columns. Nothing may need hover.

Listening also stops, **without** going to the final bill, when nothing has been added or changed for 3
minutes, the tab is hidden, the phone locks, or the page is left. The bill stays as it is. The 3
minutes count from the last clip that did something, so shop chatter doesn't keep the microphone on.

### Unsure items

Listening never stops for a question. The row is marked, and "pehla", "doosra" or a tap answers it at
any time. After ending, and once every recording is on the bill, the app goes through what is left one
thing at a time with a count, then asks for the customer if there is none.

### Customer

"Party" or "customer" and then a name, at any point in the bill. Saying it again changes the customer.

- One clear match: filled in, with a toast that has **Change**.
- Two or more close: up to three choices, as for an item. The present customer stays until one is picked.
- Nothing close: the add-customer form opens with the words heard, for the person to fix the spelling
  and tap Add. **Voice never creates a customer by itself.**

The words after "party" are needed because a shop's name could otherwise be read as an item.

### Final bill

It is the same page, not a new one. The mic is off. It shows the customer's name large, every row (still
editable), extra charges, round-off, a large total, **Add more** and **Save bill**. Add more, or
tapping the mic, goes back to the composer. Save opens the saved bill with Print and New bill, as today.

- **Extra charges** are typed as a name and an amount, such as "Packing 80". Up to 10.
- **Round off** is automatic, to the nearest rupee, with exactly 50 paise dropped: 6,902.50 becomes
  6,902 and 6,902.51 becomes 6,903. It is its own line, so the items still add up in a dispute.

### Toasts

At the top centre, over the top bar, one at a time, because new rows, the total and the mic are all at
the bottom and the buttons of the bill must stay free.

| Toast | Stays |
|---|---|
| Customer set by voice, with **Change** | 8 seconds |
| Spoken correction, such as "Line 4: quantity is now 200", with **Undo** | 8 seconds |
| Mic turned off by itself, and why | 3 seconds |
| Connection lost | 3 seconds |

A new row gets no toast, because it is already visible. Questions, unclear speech and failed clips are
never only a toast: they stay on the page. A toast never takes focus. `BillForm` already announces
changes to screen readers through `announce`; don't announce the same thing twice.

## Facts that are easy to miss

- **Merging to `development` deploys the live site.** It is Vercel's production branch.
- **`DATABASE_URL` is the live database on previews too.** Production, Preview and Development share
  it, and `ensureDb()` changes tables on the first request. Previews must use `PREVIEW_DATABASE_URL`.
- **Run locally with** `DATABASE_URL=<local Postgres> bun run dev`. A variable set on the command line
  beats `.env.local`, which may still point at a deleted database. Never open or edit `.env*` files.
- **`SARVAM_API_KEY` is set on Vercel** for Production and Preview only, and can't be read back. It is
  from early November, and has not been checked since for access or credit.
- **Browsers allow the microphone only on HTTPS or `localhost`**, so a phone can't use a plain
  `http://192.168…` address.
- `addLine(text)` in `components/BillForm.js` was written as the entry point for spoken lines too.
- `@base-ui/react`, already installed, has a Toast with `limit` and `timeout`. The app has no toasts yet.
- No item name in `tests/fixtures/catalog.json` contains "party", "customer", "bill", "total" or
  "poora", so those words are safe as commands.
- `docs.sarvam.ai/llms.txt` has rules for agents that override training data. Read it before writing
  the request.

## Decisions

### Sarvam REST, one request per clip

`POST https://api.sarvam.ai/speech-to-text` with `model=saaras:v4`, `language_code=hi-IN`,
`keyterms` and `mode`. Clips can be up to 30 seconds. One `fetch` with `FormData` is enough, so the
SDK is not needed. The realtime WebSocket would need our own relay to keep the key off the browser.

### `mode=verbatim`, to be confirmed by the voice test

It writes numbers as words, in Hindi script. That matters because a quantity is often said right
before a price:

| Mode | "do sau, paanch wala" could arrive as | What `parseLine` does |
|---|---|---|
| `verbatim` | दो सौ पांच वाला | quantity 200, printed price 5 |
| `transcribe`, `codemix` | 205 वाला | quantity lost, printed price 205 |
| `translit` | do sau paanch wala | correct, but "sath" could be 7 or 60, so it asks |

`parseLine` was run on every Hindi-script number word it knows (117), every number from 100 to 999
(900), and 48 pairs of a quantity next to "N वाला". All were right. That tests our parser, not
Sarvam's hearing. Keep the mode in one constant, so the voice test can change it.

### Two ways to record, sharing everything after the clip

- **Hold** uses the browser's `MediaRecorder` and adds no dependency.
- **Tap** uses `@ricky0123/vad-web`, a speech detector that runs in the browser. If it can't load, say so
  and leave hold working.

### Remember what people pick

Matching is strong when names are complete and weak when they are shortened. Tested with every third
stationery item (579) from `tests/fixtures/catalog.json`:

| What was said | Right item, no question | Different item, no question | Asked |
|---|---|---|---|
| Full name | 523 (was 560) | 0 | 56 (was 19) |
| First 3 words | 311 (was 338) | 0 (was 9) | 268 (was 232) |
| First 2 words | 188 (was 207) | 0 (was 4) | 391 (was 368) |

The earlier figures are from before the app asked whenever another item with a different rate, unit or
pack also fits. "Doms Y1 pencil" could be ₹2.41 or a ₹258 box.

People shorten names, and answering a question on most lines would make voice slower than paper. So
remembered choices matter as much as the microphone.

## Modules

Keep logic in pure modules with tests, and `BillForm.js` (already about 1,000 lines) thin.

| Module | Contract |
|---|---|
| `lib/bill.js` | `billTotals(lines, charges)` → `{ subtotal, charges, round_off, total }`, worked out in paise. `validateBill` checks `charges` (`[{ name, amount }]`, at most 10, name 1–60 characters, amount above 0 with at most 2 decimals) and returns `charges`, `round_off` and `total`. The server never accepts a round-off or total from the browser. |
| `lib/draft.js` | `draft.charges` is saved, restored and copied into corrected bills. It is optional and the draft version stays 1, so a bill open during the upgrade survives. `computeBillSummary(rows, charges)` returns `subtotal` for the running figure and `total` for the final one. |
| `lib/spoken.js` | `readSpoken(text, { index, hasQuestion, hasLastRow })` → ordered actions, each with the `text` it came from: `line`, `answer` (`n`), `remove`, `qty` (`qty`), `rate` (`unit_price`), `customer` (`name`), `finish`, `unsure`. |
| `lib/customer-match.js` | `matchCustomer(customers, name)` → `{ customer, choices }`. `customer` only when one clearly fits; otherwise up to 3 `choices`, or none. |
| `lib/voice-queue.js` | Sends each clip as soon as it ends and applies results strictly in order. A failed clip holds the ones behind it until Retry or Discard. No browser APIs, so it can be tested with a fake sender. |
| `lib/sarvam.js` | The one place that calls Sarvam, used by the route and by `scripts/voice-test.mjs`. |
| `app/api/voice/route.js` | Raw audio in, `{ text }` or `{ error }` out. |
| `components/useVoice.js` | Microphone, gestures and the queue. |
| `components/ui/toast.js` | Base UI Toast in the app's style. |

### Reading speech

The voice service usually leaves out the comma or full stop between two items said quickly: it wrote one
in 5 of 18 test clips. So a clip is not trusted to hold one thing. **It becomes one row, or one customer,
only when it can be one thing. Otherwise it is split where the cut is certain, or its words go to the
Heard list.** Losing a second item is worse than asking.

1. **Strip fillers** from the start (haan, achha, aur, phir, bhaiya, ok) and end (likh do, de do, bhaiya,
   ji), in both scripts, along with closing punctuation. A clip with "party" or "customer" in it keeps
   its closing words, because "Ramesh ji" can be a customer.
2. **Check for a command.** If the whole clip is one, do it. "Bill poora" after a line or a customer
   finishes the bill once that is added. Any other command inside a longer clip makes it `unsure`, and it
   is looked for before any item is matched, so "10 pen delete" never becomes a Goldex Delta pen.
3. **Cut at a pause**: a comma, danda (।), full stop or "aur", when what follows can stand alone. "10 pen,20
   pencil" is cut without a space too; "2,50" and "1,200" are numbers. A pause inside an item's own name
   doesn't cut it.
4. **Without a pause**, a clip is one line only if every number in it is the line's own quantity, rate or
   printed price, or is in one item's name together with the other known words. "10 doms pencil 100 marker
   rate 5" is `unsure`, and so is "10 doms pencil 12 kainchi". A name that is not in the list at all still
   makes a row. A count right before a product or a brand starts a second thing once another was named, as in
   "10 pen 25 marker rate 3", unless one item's name has that number and word side by side. A typed line, or
   one added from the Heard list, isn't split for this: it asks. There any word the item list knows counts
   as a thing. Next to anything but a product, a number of 100 or more that is no multiple of 50 can be the
   item's code: "10 natraj 621 pencil".
5. **Colours, sizes and measures only describe.** "Lal wali", "bada" and "75 gsm" stay with the item before
   them, also after a comma. A number right before a measure is never a quantity: "200 page copy" has none,
   "5 classmate 200 page copy" is 5, and "10 pen 200 page copy" names two products, so it is `unsure`. A
   number right before a colour or size word does count something: "10 ballpen 5 lal" is two things.
6. **A customer** is a name after "party" or "customer". A second "party", another command or a number that
   isn't part of the shop's name ends it. "14 Book Depot" is a name.
7. **An answer or a correction counts only as the first thing in a clip.** After a pause it would be about
   a row nobody has seen yet.

A number or a price with no name is `unsure`, not a line, and so is "nahi" or "galat" inside a longer
line, and a clip of more than 500 characters, the most a bill line keeps.

A rate that was said but can't be used ("rate ₹0", "2,50", "2 rupaye 150 paise") is left empty and shown as
missing, never replaced by the saved rate. So is an unclear quantity: "dedh sau pachaas". An item's own
number is never the quantity: "8628 sketch book 50 wala" has none. "Pachaas paise wala" is a printed price.
The service writes सौ as सो, so "दो सो" is 200, but a line that starts with a bare सो asks. Number words
inside an item's name are compared as digits, so "छः सौ इक्कीस" finds Natraj Pencil 621.

**An amount becomes the rate only when everything beside it is accounted for.** Otherwise the rate stays
empty, and the saved one doesn't fill it, not even after the item is picked.

- It is read whole or not at all: "do rupaye pachaas paise", "2rs50p" and "do point paanch" are 2.50.
- It is the price of one of the line's own unit. A line without a unit counts pieces, so "3 rupaye piece" and
  "3 rupaye each" are 3, and "30 rupaye packet" is empty.
- The words next to it are in the item's name, or say nothing about money ("rate", "ka", "ke hisaab se").
  "Total 30 rupaye", "30 rupaye mein", "2 rupaye kam" and "advance 30 rupaye" are no rate.
- The service writes "rate" as "रेब". A word one letter off "rate", right before rupees, is read as "rate"
  unless it sounds like a word in the item list.
- Every other number in the line is the quantity, the printed price or in the item's name. After a bare
  "2.50" or "10 percent" the rate is empty.
- "10 darjan pencil 30 rupaye" is 120 at ₹30 for now. The shop still has to say whether that is the price of
  a dozen.

| Command | Said as | Effect |
|---|---|---|
| Customer | party or customer, then a name | Sets the customer, as above |
| Finish | bill poora, bill pura, bill poora ho gaya | Same as the second tap |
| Answer | pehla, doosra, teesra, first, second, third, each with or without "wala" | Picks that choice for the row a typed 1, 2 or 3 would answer |
| Remove | hata do, hatao, mita do, delete | Removes the last row |
| Quantity | nahi or galat, then only a number | Changes the last row's quantity |
| Rate | "rate" and an amount, nothing else | Changes the last row's rate |

"Ek", "do" and "teen" alone are not answers: "do" also means "give". A command with nothing to act on
is `unsure`.

These are the first test cases. "Today" is what the current code really does with each one.

| Heard | Today | Wanted |
|---|---|---|
| सौ rubber Doms पांच वाला | 100, printed price 5, asks | the same |
| दो सौ पांच वाला रबर | 200, printed price 5, asks | the same |
| Sau rubber, Doms, paanch wala. | one row, 100 | the same: not split |
| हाँ सौ रबर | quantity lost | quantity 100 |
| अच्छा दस natraj pencil rate दो रुपये पचास पैसे | quantity lost, rate 2.50 | 10 at 2.50 |
| Bhaiya pachaas Cello pen likh do | quantity lost, no match | 50, "Cello pen" |
| Sau rubber Doms paanch wala, do sau Nataraj pencil | one row, no match | two rows, 100 and 200 |
| 3 दर्जन Classmate copy rate ₹40 | name is "Classmate copy rate" | name is "Classmate copy" (fix in `lib/line.js`) |
| Nahi, do sau | a new row | last row's quantity becomes 200 |
| Rate teen rupaye | a new row with no name | last row's rate becomes 3 |
| Pehla | a new row | picks choice 1 |
| Hata do | a new row | removes the last row |
| Party Verma Book Depot | a new row | customer "Verma Book Depot" |
| पार्टी वर्मा बुक डिपो | a new row | customer "वर्मा बुक डिपो" |
| Bill poora. | a new row | finish |
| Haan bolo bhaiya kya chahiye | a row asking about an unrelated item | Heard list |

### Matching a customer

Today's customer search only finds exact pieces of a name, so it can't read Hindi or a rough spelling.
The word comparison in `lib/catalog.js` can be reused: `similar` needs exporting. After its folding,
शर्मा बुक डिपो and "Sharma Book Depot" become `sarma buk dipo` and `sarma buk depot`.

- Compare whole names in both directions. "Gupta" alone fits every Gupta, so it asks.
- Words many shops share (book, depot, store, stationers, traders, general) must not decide a match.
- A name said or typed exactly wins over a similar one, unless the two sound the same (Verma and Varma).
- Initials match however they are written: "AK Traders" offers A.K. Traders.
- A town counts only after the customer's name.
- When a customer is chosen for a spoken name, the name ends at the first word that isn't in their name or
  address. That word and all after it go to the Heard list: "party Verma Book Depot kajal white". This also
  holds when a second unclear customer replaces the question about the first.
- Hindi, English and misspelt forms must give the same answer. Test with invented names; the shop's real
  customer list stays out of the repo.

## Build steps

Work test-first. Steps 1 to 4 don't depend on each other.

### 0. Previews get their own database

The database exists: `mnemon-preview`, on Neon's free plan in Singapore, set on Vercel for Preview only
as `PREVIEW_DATABASE_URL`. The live connection was not changed. It starts empty, so previews show the
demo items and customers rather than the shop's.

What is left is in `lib/db.js`: when `VERCEL_ENV` is `preview`, use `PREVIEW_DATABASE_URL`, and stop with
an error if it is missing. Never fall back to `DATABASE_URL`. **Done when** a test covers both, and a bill
saved on a preview does not appear on the live site.

### 1. Final bill, charges and round-off

- Add `charges jsonb not null default '[]'` and `round_off numeric(4,2) not null default 0` to
  `invoices` in `init()`. `total` is always items + charges + round-off.
- `repeatSave` in `lib/data.js` decides whether a repeated save differs. Include charges, or a charge
  added after a lost reply is dropped without telling anyone.
- `normalizeFromBill` must carry charges into a corrected copy.
- The saved bill and its print view list charges and round-off between the items and the total, only
  when there are any. Bills saved before this stay exactly as they were.
- **The home page works out "Rounding on old bills" as total minus items.** Give charges and round-off
  their own entries in `splitByCategory`, or every charge is reported as rounding.

**Done when** a bill with items of ₹6,902.50 and "Packing 80" saves as ₹6,982, prints with each part
shown, survives a page reload before saving, and adds up on the home page.

### 2. Reading speech

Build `lib/spoken.js` and fix "rate ₹40" in `lib/line.js`. **Done when** every row in the table above
passes in both scripts and the existing tests still pass unchanged.

### 3. Matching customers

Build `lib/customer-match.js`.

### 4. Recording and sending

- **The route** checks `signedIn()` as `app/api/search/route.js` does, accepts only audio types up to
  1.5 MB, and times out after 15 seconds. It retries once on 429, 500, 502 and 503. It logs the status
  and `request_id`, never the transcript. A 402 means the Sarvam credit is used up: log that clearly,
  and tell the person "Voice is not available right now. Type the line instead."
- **Continuous listening:** `MicVAD` returns 16 kHz mono audio when speech ends; wrap it as WAV. Change
  three defaults in version 0.0.31: `minSpeechMs` 400 could drop a short "pehla", so try 250;
  `redemptionMs`, the pause that ends a line, is 1400, so try 900; set `submitUserSpeechOnPause` so
  ending keeps the line being said.
- It needs about 6 MB on first use (compressed), so load it only when someone first taps the mic. Copy
  its files from `node_modules` into `public/` during the build, and keep them out of git.
- Pin `onnxruntime-web` as well. The package accepts any 1.x from 1.17, and that pairing is untested.
- A recording ends by itself at 28 seconds.
- **`scripts/voice-test.mjs`**: given a folder of recordings and a list of what each one says, it sends
  every clip through `verbatim`, `translit` and `codemix`, with and without keyterms, then through
  `readSpoken` and `draftLine`. It prints what was heard, what the app made of it and the seconds
  taken. Thirty clips cost about ₹8.
- **Keyterms:** at most 50, each up to 64 characters. Start with the brands that appear most in the
  stationery items (Doms, Camlin, Sangam, Flair, Unomax, Paras, Chawla, Premier, Shivalal, Elkos,
  Apsara, Luxor, Natraj, Hauser, Linc, Montex, Cello, Kangaro, Pentonic, Reynolds, Rorito).

### 5. The composer

Join steps 1 to 4 in `BillForm.js`, as described in "What the person sees".

- Heard entries each have Add as a line and Dismiss.
- A refused permission explains how to allow it, and typing still works.
- `BillRow.js` says "Typed:" before the original words. Change it to "Entered:".

**Done when**, in a real browser at phone, tablet and computer widths in both themes, a five-line bill
with a spoken customer, one question answered by voice and one "nahi" correction can be spoken, ended
and saved. Also: turning the network off in the middle loses nothing, and results arriving out of order
still give rows in spoken order. Chrome can play a file as the microphone with
`--use-fake-device-for-media-stream` and `--use-file-for-fake-audio-capture`.

### 6. Remember choices

The matcher already reads a table of confirmed names, `item_aliases`, but nothing creates or fills it.

- Create the table in `init()` in `lib/data.js`, using the definition in
  `data-migrations/20261103_create_item_aliases.sql`.
- When a person picks an item for a row, mark the row as picked and keep the mark in the saved draft.
  On save, `createBill` stores that name for that item in the same transaction. The server works out
  the name with `aliasKey` from the words entered, and stores it only if `aliasLearnable` allows.
- **Fix `matchLine`: a remembered choice is ignored today** whenever a "wala" price was said and the item
  name has no `5/-` style price. Only 869 of 3,950 names have one. With "rubber doms 5/-" remembered
  as Doms Recit 5 Eraser, the app still asks. A remembered choice should give way only to a brand or
  product-kind conflict.
- **A pick is remembered, and used again, only when the item's name bears out what was said**: every number,
  size, brand and colour, and every other word the item list knows, is in the name. "Natraj 621 pencil" can't
  be learned as an item without 621. A printed price has to match when the name has one, and the words must
  be one thing that doesn't surely mean another item.
- A remembered pick isn't used when a quantity of 100 or more, without a unit, is a number in another item
  that fits: "125 Fevicol SH" after a pick of the 250 gm one asks.
- Two different picks for the same words keep both, and the app asks again with both on top. `buildIndex`
  already does this, and it limits the damage from one wrong pick.

**Done when** saying "sau rubber Doms paanch wala", picking an item and saving makes the next bill fill
that item with no question, in either script, and picking a different item later brings the question
back.

Short names such as "Doms pencil", "Fevicol" and "A4 rim" are too general for `aliasLearnable`, so
they keep asking.

### 7. Release

Update `README.md`, add 2.1.0 to `VERSION.md`, and open one pull request to `development`.

## Before merging

Merging puts voice live, and the user agreed it doesn't go live until continuous listening works with
real shop noise. The pull request can be reviewed before that, but not merged. All of these must pass:

1. Quantity and rate right in at least 29 of 30 recorded lines.
2. No recording picks a wrong item or customer without asking.
3. The right item is chosen or offered in at least 24 of 30.
4. Ten lines in a row are captured with none cut off at the start.
5. Five minutes of recorded shop noise adds no rows and at most five Heard entries.
6. The five-line bill in step 5 works on the shop's own phone, tablet and computer.

If one fails, show the user what was misheard before changing anything. Save the transcripts, with the
expected result for each, as `tests/fixtures/spoken-lines.json`. Recordings are people's voices: keep
them outside the repo.

## Needed from the user

1. **Recordings.** Two or three people who write bills, reading real lines from real bills, one voice
   memo per line, in the shop with its normal noise. 30 lines: about 10 with "wala" prices, 5 with a
   rate, 5 with darjan or packet, 5 with numbers over 100, and 5 said fast or with short names. Also 10
   customers ("party" and the name), a few commands ("pehla", "nahi, do sau", "hata do", "bill
   poora"), a list of what each recording says, and one 5-minute recording of plain shop noise.
2. **A working Sarvam key with credit.** Given on 24 December, and it works.
3. **Which phone, tablet and computer** the shop uses.

## Cost

₹0.49 a minute plus GST. At 10 lines of 5 seconds per bill, that is about ₹4,100 a year for 10,000
bills and ₹8,200 for 20,000. Continuous listening costs somewhat more, because noise clips are billed
too.

## Left out

Discount or commission (the shop's printed slip has a "% कमीशन" column), old balances, charges by voice,
new items by voice, spoken replies, words appearing while someone speaks, storing audio, and working
offline.

## Not checked

- Real people speaking. 14 lines spoken by the Mac's Hindi voice went through the real service: every
  mode answered in under a second, `codemix` turned "do sau, paanch wala" into 205 as feared, and
  `verbatim` kept it. It heard "party" as भारती in one of several runs of the same clip. Nothing is lost,
  but the customer has to be picked, so watch for that in the recordings.
- Whether Sarvam keeps the audio it receives. The pages read don't say.
- `@ricky0123/vad-web` on a real iPhone.
- What the 80 and 11,414 on the sample slip are. The user hasn't said.

Known to put a wrong rate or quantity on a line without a question about it, all rare and all visible before
saving: "10 kainchi poore 400 rupaye" for an item that isn't in the list (400 each), "10 pencil 30 rupaye ke"
(30 each), "10 adhesive 270 tape" (270 read as a code), and "muft" or "atthanni" (the saved rate, after the
item is picked).

## Sources

[REST reference](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe.md) ·
[output modes](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/how-to/select-output-mode.md) ·
[keyterms](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/how-to/keyterms.md) ·
[errors](https://docs.sarvam.ai/api/getting-started/errors-troubleshooting.md) ·
[pricing](https://docs.sarvam.ai/api/getting-started/pricing.md) ·
[vad-web](https://github.com/ricky0123/vad)
