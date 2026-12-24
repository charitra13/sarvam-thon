// Reads one spoken clip into bill lines and commands, in the order they were said.
import { aliasKey, tokens } from "./catalog.js";
import { shopWord } from "./customer-match.js";
import { numbersInDigits, onlyQuantity, parseLine, rateUnclear, startsWithNumber, startsWithRate } from "./line.js";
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
    const qty = onlyQuantity(rest);
    return qty !== null && !bareDo(rest) && hasLastRow ? { type: "qty", qty } : UNSURE;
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
// A line, or a piece of a clip, can end at punctuation or before "aur". "No. 5" and "Rs. 5" don't end one, but
// "7 No." can.
const BREAK = /(?<=[,.;!?।])(?<!(?:^|\s)(?<!\d\s*)(?:no|rs|reg|pg|m\/s|नं|रु)\s?\.)\s+|\s+(?=(?:aur|और)\s)/iu;

function commandIn(piece) {
  const type = readCommand(piece, { hasQuestion: true, hasLastRow: true })?.type;
  return type === "unsure" ? undefined : type;
}
// A shop's name goes on here: "14 Book Depot".
const inShopName = (words) => words.some((word, i) => SHOP.has(shopWord(trim(word))) || (i === words.length - 1 && PLACE.has(shopWord(trim(word)))));
// An item whose own name has a comma or full stop before these words, as in "Drawing Book (White), 16 Pages".
const breaksThere = (name, piece) => name.split(BREAK).slice(1).some((part) => tokens(part)[0]?.loose === tokens(numbersInDigits(piece))[0]?.loose);

// Whether a pause ends what was said so far: true or false, or null when both readings make sense. Anything
// that can stand on its own stays on its own, so a word or a rate of one part never settles the other.
function endsBefore(piece, last, rest, index) {
  const [a, b] = [stripFillers(last), stripFillers(piece)];
  if (!b || CUSTOMER.has(key(a))) return false;
  const [before, after] = [commandIn(a), commandIn(b)];
  const read = (text) => ({ ...parseLine(text), text, row: draftLine(index, text) });
  const [A, B] = [read(a), read(b)];
  const whole = draftLine(index, stripFillers(`${last} ${piece}`));
  // The pause is inside one item's own name. If more was said than that item, nothing says what.
  if ([A.row, B.row, whole].some((row) => row.status === "sure" && breaksThere(row.name, b))) return before === "customer" || whole.status === "sure" ? false : null;
  const isNamed = hasName(B);
  const rated = (line) => hasName(line) && (line.rate !== null || rateUnclear(line.text));
  const priced = (line) => rated(line) || (hasName(line) && line.printed_price !== null);
  // "Sau 25 natraj" starts a line although its quantity is not clear. In "paanch wala Doms" the 5 is a price.
  const starts = isNamed && startsWithNumber(b) && (B.qty !== null || B.printed_price === null);
  if (before === "customer") {
    const continues = startsWithNumber(b) && hasName(parseLine(stripFillers(rest))); // "do sau, paanch wala, rubber"
    return Boolean(after) || (!inShopName(b.split(/\s+/)) && (starts || continues || (B.qty !== null && isNamed) || priced(B) || B.row.status === "sure"));
  }
  if (before || (after && after !== "rate")) return true;

  if (isNamed && startsWithRate(b)) return null; // the rate could belong to either side
  if (starts || (B.qty !== null && (isNamed || A.qty !== null))) return true;
  if (!isNamed) return false;
  if (A.qty !== null && !hasName(A)) return whole.status === "sure" || !tokens(A.name).length ? false : null;
  // From here on the piece has a name and no quantity.
  const complete = A.qty !== null || priced(A) || A.row.status === "sure";
  if (whole.status !== "sure") return B.row.status === "sure" || rated(B) || (A.row.status === "sure" && priced(B));
  return complete && (B.row.status === "sure" || priced(B) || (A.row.status === "sure" && A.row.item_id !== whole.item_id)) ? null : false;
}

// The parts of a clip, or null when it is not clear where it should be cut.
function cut(text, index) {
  const [first, ...pieces] = text.split(BREAK);
  const parts = [first];
  for (const [i, piece] of pieces.entries()) {
    const ends = endsBefore(piece, parts.at(-1), pieces.slice(i).join(" "), index);
    if (ends === null) return null;
    if (ends) parts.push(piece);
    else parts.push(`${parts.pop()} ${piece}`);
  }
  // "Sau, do sau rubber" could be 100 or 200.
  const isBare = (line) => line.qty !== null && !hasName(line);
  return parts.length > 1 && parts.some((part) => !commandIn(stripFillers(part)) && isBare(parseLine(stripFillers(part)))) ? null : parts;
}

// The first line said without a pause after the customer. Only a word that ends a shop's name shows where
// the line starts: "Mohan Das sau rubber" could be Mohan's or Mohan Das's. Null when there is no such line,
// and nothing in the list when it is not clear where it starts.
function splitCustomer(text, name) {
  const words = text.split(/\s+/);
  for (let at = 2; at < name.split(/\s+/).length; at++) {
    const [rest] = words.slice(at).join(" ").split(BREAK);
    if (!startsWithNumber(rest) || NUMBERED.has(key(words[at - 1])) || inShopName(rest.split(/\s+/)) || !hasName(parseLine(stripFillers(rest)))) continue;
    const shop = shopWord(trim(words[at - 1]));
    return SHOP.has(shop) || PLACE.has(shop) ? [words.slice(0, at).join(" "), words.slice(at).join(" ")] : [];
  }
  return null;
}

export function readSpoken(text, { index, hasQuestion = false, hasLastRow = false }) {
  const heard = String(text ?? "").trim();
  if (!trim(heard)) return [];
  const said = stripFillers(heard.replace(/।(?=\S)/g, "। "));
  const unsure = [{ ...UNSURE, text: heard }];
  if (!said) return unsure;

  const command = readCommand(said, { hasQuestion, hasLastRow });
  if (command && command.type !== "customer") return [{ ...command, text: heard }];

  let parts = cut(said, index);
  if (parts && command) parts = splitCustomer(said, parts[0]) ?? parts;
  if (!parts?.length) return unsure;
  // An answer or a correction is about what was on the screen, so only the first part can be one.
  if (parts.length > 1) return parts.flatMap((part, i) => readSpoken(trim(part), i ? { index } : { index, hasQuestion, hasLastRow }));
  if (command) {
    // A quantity at the end, as in "party Verma scissors 10 pcs": nothing says where the name stops.
    return parseLine(command.name).unit && !startsWithNumber(command.name) ? unsure : [{ ...command, text: heard }];
  }

  const parsed = parseLine(said);
  const partial = parsed.qty !== null || parsed.printed_price !== null || parsed.rate !== null;
  return (partial && hasName(parsed)) || draftLine(index, said).status === "sure" ? [{ type: "line", text: said }] : unsure;
}
