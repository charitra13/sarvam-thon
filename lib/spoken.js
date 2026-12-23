// Reads one spoken clip into bill lines and commands, in the order they were said.
import { aliasKey, tokens } from "./catalog.js";
import { shopWord } from "./customer-match.js";
import { numbersInDigits, parseLine, startsWithNumber } from "./line.js";
import { draftLine } from "./match.js";

const trim = (text) => text.replace(/^[\s,;:!?।]+|[\s,.;:!?।]+$/g, "");
// The same rough spelling the matcher uses, so "poora", "pura" and "पूरा" can be compared.
// A word in another script stays as it is, so it is never skipped.
const key = (text) => text.split(/\s+/).map((word) => aliasKey(trim(word)) || trim(word)).filter(Boolean).join(" ");
const keys = (...phrases) => new Set(phrases.map(key));

const START_FILLERS = keys("haan", "haa", "हाँ", "हां", "achha", "accha", "अच्छा", "अछा", "aur", "और", "phir", "फिर", "bhaiya", "भैया", "भइया", "ok", "okay", "ओके");
const END_FILLERS = keys("likh do", "likhdo", "लिख दो", "लिखदो", "likho", "लिखो", "aur", "और");

const FINISH = keys("bill poora", "bill poora ho gaya", "बिल पूरा", "बिल पूरा हो गया");
const REMOVE = keys("hata do", "hatado", "हटा दो", "हटादो", "hatao", "हटाओ", "mita do", "mitado", "मिटा दो", "मिटादो", "delete", "डिलीट", "डिलिट");
const ANSWERS = [
  keys("pehla", "pahla", "पहला", "pehli", "pahli", "पहली", "first", "फर्स्ट"),
  keys("doosra", "दूसरा", "doosri", "दूसरी", "second", "सेकंड", "सेकेंड", "सेकण्ड"),
  keys("teesra", "तीसरा", "teesri", "तीसरी", "third", "थर्ड"),
];
const WALA = keys("wala", "वाला", "wali", "वाली", "bala", "बाला", "bali", "बाली");
const NO = keys("nahi", "nahin", "नहीं", "नही", "galat", "गलत");
const RATE = keys("rate", "रेट");
const CUSTOMER = keys("party", "पार्टी", "customer", "कस्टमर");
// Words that end a shop's name and that no item has, so a number before one is part of the name.
const SHOP = new Set("depot store shop stationers mart traders agency enterprises centre sons brothers company bhandar kendra academy corner stall".split(" "));
// These are also in item names ("School Register"), so they count only as the last word.
const PLACE = new Set(["house", "school", "college", "vidyalaya", "mandir"]);
const NUMBERED = keys("no", "number", "नं", "नंबर", "sector", "सेक्टर", "class");
const UNSURE = { type: "unsure" };

function stripStart(text, fillers) {
  const words = text.trim().split(/\s+/);
  const from = words.findIndex((word) => trim(word) && !fillers.has(key(word)));
  return from < 0 ? "" : trim(words.slice(from).join(" "));
}

function stripFillers(text) {
  const words = stripStart(text, START_FILLERS).split(/\s+/);
  let n;
  while ((n = [1, 2].find((n) => words.length >= n && END_FILLERS.has(key(words.slice(-n).join(" ")))))) words.length -= n;
  return trim(words.join(" "));
}

// "do" on its own is "give" as often as it is 2. "₹दो" is an amount.
const bareDo = (text) => /^(do|दो)$/i.test(trim(text));

function readCommand(said, { hasQuestion, hasLastRow }) {
  const all = key(said);
  const words = said.split(/\s+/);
  const first = key(words[0]);
  if (FINISH.has(all)) return { type: "finish" };
  if (REMOVE.has(all)) return hasLastRow ? { type: "remove" } : UNSURE;

  const answer = words.length === 2 && WALA.has(key(words[1])) ? first : all;
  const n = ANSWERS.findIndex((names) => names.has(answer)) + 1;
  if (n) return hasQuestion ? { type: "answer", n } : UNSURE;

  if (CUSTOMER.has(first)) {
    const name = trim(words.slice(1).join(" "));
    return stripStart(name, START_FILLERS) ? { type: "customer", name } : UNSURE;
  }
  if (NO.has(first)) {
    const rest = stripStart(said, new Set([...NO, ...START_FILLERS]));
    const { qty, unit, name, printed_price, rate } = parseLine(rest);
    const onlyNumber = qty !== null && !unit && !name && printed_price === null && rate === null;
    return onlyNumber && !bareDo(rest) && hasLastRow ? { type: "qty", qty } : UNSURE;
  }
  // "Nahi" further in means the words before it were wrong.
  if (words.some((word) => NO.has(key(word)))) return UNSURE;
  if (RATE.has(first)) {
    const { qty, name, printed_price, rate } = parseLine(said);
    const onlyRate = rate !== null && qty === null && !name && printed_price === null;
    return onlyRate && !bareDo(words.slice(1).join(" ")) && hasLastRow ? { type: "rate", unit_price: rate } : UNSURE;
  }
  return null;
}

const hasName = ({ name }) => tokens(name).some((t) => /^[a-z]/.test(t.word) && !RATE.has(t.loose));
const isWhole = (line) => line.qty !== null && hasName(line);
// A line can end at a comma, full stop or danda, or before "aur". "No. 5" and "Rs. 5" don't end one.
const BREAK = /(?<=[,.।])(?<!(?:^|\s)(?:no|rs|reg|pg|m\/s|नं|रु)\s?\.)\s+|\s+(?=(?:aur|और)\s)/iu;

// Cuts where both sides have a quantity and a name of their own. Null when quantities and names
// don't pair up: "sau, do sau rubber" could be 100 or 200.
function splitLines(text) {
  const parts = [];
  let quantities = 0;
  for (const piece of text.split(BREAK)) {
    const hasQty = parseLine(stripFillers(piece)).qty !== null;
    if (hasQty) quantities += 1;
    const newLine = hasQty && parts.length > 0 && parseLine(stripFillers(parts.at(-1))).qty !== null;
    if (newLine || !parts.length) parts.push(piece);
    else parts.push(`${parts.pop()} ${piece}`);
  }
  const lines = parts.map(stripFillers);
  return quantities && !lines.every((line) => isWhole(parseLine(line))) ? null : lines;
}

// A customer and the first line said in one breath: "party Verma Book Depot sau rubber".
function splitCustomer(text) {
  const words = text.split(/\s+/);
  for (let at = 2; at < words.length; at++) {
    const rest = words.slice(at);
    const line = parseLine(stripFillers(rest.join(" ")));
    const starts = startsWithNumber(rest.join(" ")) ? !NUMBERED.has(key(words[at - 1])) : /[,।]$/.test(words[at - 1]) && line.qty !== null;
    const inName = rest.some((word, i) => SHOP.has(shopWord(trim(word))) || (i === rest.length - 1 && PLACE.has(shopWord(trim(word)))));
    const before = words.slice(0, at).join(" ");
    if (starts && !inName && hasName(line) && readCommand(stripFillers(before), {})?.type === "customer") return [before, rest.join(" ")];
  }
  return [text];
}

export function readSpoken(text, { index, hasQuestion = false, hasLastRow = false }) {
  const heard = String(text ?? "").trim();
  if (!trim(heard)) return [];
  const said = stripFillers(heard);
  const unsure = [{ ...UNSURE, text: heard }];
  if (!said) return unsure;

  const command = readCommand(said, { hasQuestion, hasLastRow });
  if (command?.type === "customer") {
    const parts = splitCustomer(heard);
    if (parts.length > 1) return parts.flatMap((part) => readSpoken(trim(part), { index, hasQuestion, hasLastRow }));
    // A quantity at the end, as in "party Verma scissors 10 pcs": nothing says where the name stops.
    if (parseLine(command.name).unit && !startsWithNumber(command.name)) return unsure;
  }
  if (command) return [{ ...command, text: heard }];

  // A line that names one item in full is never cut, whatever commas its name has. Repeated words
  // mean it was two lines after all.
  const parsed = parseLine(said);
  const row = draftLine(index, said);
  if (row.status === "sure" && tokens(numbersInDigits(parsed.name)).length <= tokens(row.name).length) return [{ type: "line", text: said }];

  const parts = splitLines(said);
  if (!parts) return unsure;
  const partial = parsed.qty !== null || parsed.printed_price !== null || parsed.rate !== null;
  if (parts.length === 1 && !(partial && hasName(parsed))) return unsure;
  return parts.map((part) => ({ type: "line", text: part }));
}
