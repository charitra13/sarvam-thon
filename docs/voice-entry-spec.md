# Spec: voice entry for bills

Written 24 December 2026 against `development` at `d875d3d`. Ships as version 2.1.0.

## Goal

Someone at the counter fills a bill by talking. They pick the customer, tap **Speak**, and say
"sau rubber Doms paanch wala". The line appears on the bill, or the app asks "Did you mean…?", and
they say the next one. Typing keeps working exactly as it does now, in the same bill.

The shop writes 10,000 to 20,000 handwritten bills a year and keeps them to settle disputes. So a
wrong quantity or item that nobody notices is worse than an extra question.

## Words used here

- **clip**: one recording, normally one bill line.
- **question**: a row with status `ask` or `none`, as in `lib/draft.js`.
- **Heard list**: a new strip above the line box, showing speech that did not become a row.

## Rules that decide arguments

1. **Nothing spoken disappears silently.** Every clip ends as a row, a change to a row, an entry in
   the Heard list, or a failed clip with Retry and Discard.
2. **Uncertain means ask.** Voice goes through the same `draftLine` as typing. No language model picks
   items, quantities or rates.
3. **Spoken order is kept.** "Nahi, do sau" must change the line said just before it, even if its clip
   comes back from the server first.
4. **A person taps Save.** There is no spoken save.
5. **Audio is not stored** by the app. The words are, in `invoice_items.raw_text`, as for typed lines.

## Facts that are easy to miss

- **Merging to `development` deploys the live site.** It is Vercel's production branch.
- **Preview deployments use the live database.** Production, Preview and Development share one
  `DATABASE_URL`, and `ensureDb()` creates tables on the first request. See "Needed from the user".
- **Run locally with** `DATABASE_URL=<local Postgres> bun run dev`. A variable set on the command line
  beats `.env.local`, which may still point at a deleted database.
- **`SARVAM_API_KEY` is set on Vercel** for Production and Preview only, and can't be read back. It is
  from early November, and has not been checked since for access or credit.
- **Browsers allow the microphone only on HTTPS or `localhost`**, so a phone can't use a plain
  `http://192.168…` address.
- `addLine(text)` in `components/BillForm.js` was written as the entry point for spoken lines too.
- `docs.sarvam.ai/llms.txt` has rules for agents that override training data. Read it before writing
  the request.

## Decisions

### Sarvam REST, one request per clip

`POST https://api.sarvam.ai/speech-to-text` with `model=saaras:v4`, `language_code=hi-IN`,
`keyterms` and `mode`. Clips can be up to 30 seconds. One `fetch` with `FormData` is enough, so the
SDK is not needed.

The realtime WebSocket shows words while someone speaks, but the key can't go to the browser, so it
would need our own socket relay. Words appearing two seconds sooner don't justify that.

### `mode=verbatim`, to be confirmed in step 1

It writes numbers as words, in Hindi script. That matters because a quantity is often said right
before a price:

| Mode | "do sau, paanch wala" could arrive as | What `parseLine` does |
|---|---|---|
| `verbatim` | दो सौ पांच वाला | quantity 200, printed price 5 |
| `transcribe`, `codemix` | 205 वाला | quantity lost, printed price 205 |
| `translit` | do sau paanch wala | correct, but "sath" could be 7 or 60, so it asks |

`parseLine` was run on every Hindi-script number word it knows (117), every number from 100 to 999
(900), and 48 pairs of a quantity next to "N वाला". All were right. That tests our parser, not
Sarvam's hearing.

`verbatim` also keeps filler words, so those are stripped in step 2.

### Two ways to use the microphone, sharing everything after the clip

- **Tap per line** (step 3): tap Speak, say the line, tap Done. It uses the browser's `MediaRecorder`,
  adds no dependency, and works in a noisy shop.
- **Hands-free** (step 5): tap once; each pause ends a line and listening continues. This is what the
  shop asked for. It uses `@ricky0123/vad-web`, a speech detector that runs in the browser.

Tap per line stays as the fallback when hands-free can't load or the shop is too loud.

### Remember what people pick

Matching is strong when names are complete and weak when they are shortened. Tested with every third
stationery item (579) from `tests/fixtures/catalog.json`:

| What was said | Right item, no question | Different item, no question | Asked |
|---|---|---|---|
| Full name | 560 | 0 | 19 |
| First 3 words | 338 | 9 | 232 |
| First 2 words | 207 | 4 | 368 |

People shorten names, and answering a question on most lines would make voice slower than paper.
Step 4 therefore matters as much as the microphone.

## How speech is read

New pure module `lib/spoken.js`. It takes the transcript plus two facts (is a question open, is there
a last row) and returns ordered actions: `line`, `answer`, `remove`, `qty`, `rate`, `unsure`.

1. **Strip fillers** from the start (haan, achha, aur, phir, bhaiya, ok) and end (likh do, likho), in
   both scripts, along with closing punctuation.
2. **Check for a command.** The whole utterance must be the command; a command word inside a longer
   line is part of the line.
3. **Split two lines said in one breath**, at a comma, danda (।) or "aur", only when each part has its
   own quantity and its own name.
4. **Otherwise it is a line** if it has a quantity, a printed price or a rate, or matches an item with
   status `sure`. Anything else is `unsure` and goes to the Heard list.

| Command | Said as | Effect |
|---|---|---|
| Answer | pehla, doosra, teesra, first, second, third, each with or without "wala" | Picks that choice for the row a typed 1, 2 or 3 would answer |
| Remove | hata do, hatao, mita do, delete | Removes the last row |
| Quantity | nahi or galat, then only a number | Changes the last row's quantity |
| Rate | "rate" and an amount, nothing else | Changes the last row's rate |

"Ek", "do" and "teen" alone are not answers: "do" also means "give". A command with nothing to act on
is `unsure`. After any command the strip says what changed, such as "Line 4: quantity is now 200",
with **Undo**.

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
| Haan bolo bhaiya kya chahiye | a row asking about an unrelated item | Heard list |

## Build steps

Work test-first. Finish each step before starting the next.

### 1. Voice test, before any app code

Write `scripts/voice-test.mjs`. Given a folder of recordings and a list of what each one says, it
sends every clip through `verbatim`, `translit` and `codemix`, with and without keyterms, then through
`draftLine`. It prints what was heard, the quantity, printed price, rate, item status and seconds
taken. Thirty clips cost about ₹8.

Keyterms: at most 50, each up to 64 characters. Start with the brands that appear most in the
stationery items (Doms, Camlin, Sangam, Flair, Unomax, Paras, Chawla, Premier, Shivalal, Elkos,
Apsara, Luxor, Natraj, Hauser, Linc, Montex, Cello, Kangaro, Pentonic, Reynolds, Rorito), then shop
words that come out wrong in the test.

Recordings are people's voices: keep them outside the repo. Save only the transcripts, with the
expected result for each, as `tests/fixtures/spoken-lines.json`.

**Done when** the results are shown to the user and one mode passes all three:

- quantity and rate right in at least 29 of 30 clips
- no clip picks a wrong item without asking
- the right item is chosen or offered in at least 24 of 30

If no mode passes, stop and show the user what was misheard. The microphone work depends on this.

### 2. Reading speech

Build `lib/spoken.js` and fix "rate ₹40" in `lib/line.js`.

**Done when** every row in the table above passes in both scripts, every transcript in
`spoken-lines.json` gives its expected result, and the existing tests still pass unchanged.

### 3. Speak button, tap per line

- **`app/api/voice/route.js`**: takes the raw audio body and returns `{ text }` or `{ error }`. It checks
  `signedIn()` as `app/api/search/route.js` does, accepts only audio types up to 1.5 MB, and times out
  after 15 seconds. It retries once on 429, 500, 502 and 503. It logs the status and `request_id`,
  never the transcript. A 402 means the Sarvam credit is used up: log that clearly, and tell the
  person "Voice is not available right now. Type the line instead."
- **`components/useVoice.js`**: microphone state and the clip queue. Each clip is sent as soon as it
  ends, but results are applied strictly in order. A failed clip holds the ones behind it until
  someone taps Retry or Discard.
- **Speak button** beside Add in the bottom bar. Its label shows the state: Speak, Listening, Writing.
  A recording ends by itself at 28 seconds.
- **Heard list** entries each have Add as a line and Dismiss.
- **Save waits**, as it already does for typed text that was not added, while a clip is recording,
  pending or failed, or the Heard list has entries. The message says which.
- **The microphone turns off** on Save, on leaving the page, and when the tab is hidden or the phone
  locks. A refused permission explains how to allow it, and typing still works.
- `BillRow.js` says "Typed:" before the original words. Change it to "Entered:".

`BillForm.js` is already about 1,000 lines, so keep new logic in the hook and `lib/spoken.js`.

**Done when** a five-line bill, including one question answered by voice and one "nahi" correction, can
be spoken and saved on an Android phone, an iPhone and a laptop. Also: turning the network off in the
middle of a bill loses nothing, and results arriving out of order still give rows in spoken order.
Chrome can play a file as the microphone with `--use-fake-device-for-media-stream` and
`--use-file-for-fake-audio-capture`.

### 4. Remember choices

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
- Two different picks for the same words keep both, and the app asks again with both on top.
  `buildIndex` already does this, and it limits the damage from one wrong pick.

**Done when** saying "sau rubber Doms paanch wala", picking an item and saving makes the next bill fill
that item with no question, in either script, and picking a different item later brings the question
back.

Short names such as "Doms pencil", "Fevicol" and "A4 rim" are too general for `aliasLearnable`, so
they keep asking. Report how many of the 30 recorded lines are like that before changing it.

### 5. Hands-free

- `MicVAD` returns 16 kHz mono audio when speech ends. Wrap it as WAV and send it down the same queue.
- Change three defaults in version 0.0.31. `minSpeechMs` is 400, which could drop a short "pehla": try
  250. `redemptionMs`, the pause that ends a line, is 1400: try 900. Set `submitUserSpeechOnPause` so
  tapping stop keeps the line being said.
- It needs about 6 MB on first use (compressed), so load it only when hands-free is turned on. Copy its
  files from `node_modules` into `public/` during the build, and keep them out of git.
- Pin `onnxruntime-web` as well. The package accepts any 1.x from 1.17, and that pairing is untested.

**Done when** ten lines in a row are captured with none cut off at the start, and five minutes of
recorded shop noise adds no rows and at most five Heard entries. If noise fails, ship steps 1 to 4 and
show the user the numbers.

### 6. Release

Update `README.md`, add 2.1.0 to `VERSION.md`, and open one pull request to `development`. Tell the user
that merging puts it live and adds the `item_aliases` table to the live database.

**Done when** the user has approved the push, and after the merge a real bill has been spoken on the
live site from a phone in the shop.

## Needed from the user

1. **30 recordings, for step 1.** Two or three people who write bills, reading real lines from real
   bills, one voice memo per line, in the shop with its normal noise. Include about 10 with "wala"
   prices, 5 with a rate, 5 with darjan or packet, 5 with numbers over 100, and 5 said fast or with
   short names. Also a few spoken commands ("pehla", "doosra", "nahi, do sau", "hata do"), a list of
   what each recording says, and one 5-minute recording of plain shop noise.
2. **A working Sarvam key with credit** on the Mac. If `.env.local` doesn't have one, ask for it with a
   private card.
3. **Permission to give previews their own database.** Recommended: a Neon branch used only by Vercel's
   Preview setting. Without it, every test bill made on a phone preview lands in the live shop data.

## Cost

₹0.49 a minute plus GST. At 10 lines of 5 seconds per bill, that is about ₹4,100 a year for 10,000
bills and ₹8,200 for 20,000. Hands-free costs somewhat more, because noise clips are billed too.

## Left out

Choosing the customer by voice, adding a new item by voice, spoken replies, words appearing while
someone speaks, storing audio, and working offline. Each can be added later without redoing this.

## Not checked

- Real speech of any kind. All results above come from typed text in the shapes Sarvam documents.
- How long Sarvam takes to answer. Aim for a row within 2 seconds of finishing a line.
- Whether Sarvam keeps the audio it receives. The pages read don't say.
- `@ricky0123/vad-web` on a real iPhone.

## Sources

[REST reference](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe.md) ·
[output modes](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/how-to/select-output-mode.md) ·
[keyterms](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/how-to/keyterms.md) ·
[errors](https://docs.sarvam.ai/api/getting-started/errors-troubleshooting.md) ·
[pricing](https://docs.sarvam.ai/api/getting-started/pricing.md) ·
[vad-web](https://github.com/ricky0123/vad)
