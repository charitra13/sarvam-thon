// Reads one spoken clip into bill lines and commands, in the order they were said.
import { aliasKey, hasBrand, isExplained, isKnown, isOneItem, isWholeName, namesItem, namesProduct, startsWithCode, tokens } from "./catalog.js";
import { shopWord } from "./customer-match.js";
import { countedIn, endsWithPrice, endsWithRate, leadingQuantity, numbersInDigits, onlyQuantity, parseLine, rateUnclear, startsWithNumber, startsWithRate, withoutMoneyWords } from "./line.js";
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
const HEARD_AS_RATE = keys("rep", "reb", "रेप", "रेब"); // no item's word, so never a sign of a second item
const CUSTOMER = keys("party", "पार्टी", "customer", "कस्टमर");
// Words that end a shop's name and that no item has, so a number before one is part of the name.
const SHOP = new Set("depot store shop stationers mart traders agency enterprises centre sons brothers company bhandar kendra academy corner stall".split(" "));
// These are also in item names ("School Register", "Stationary Tape"), so they count only as the last word.
const PLACE = new Set(["stationers", "house", "school", "college", "vidyalaya", "mandir"]);
const isShop = (word) => SHOP.has(shopWord(trim(word))) && !/(?:[ae]ry|री)$/i.test(trim(word));
const isPlace = (word) => PLACE.has(shopWord(trim(word)));
const NUMBERED = keys("no", "number", "नं", "नंबर", "sector", "सेक्टर", "class");
const NUMBER = /(?<=^|\s)(?:no|number|नं|नंबर)\.?\s+[\d०-९]+(?=\s|$)/giu; // "No. 150" is no quantity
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
const inShopName = (words) => words.some((word, i) => isShop(word) || (i === words.length - 1 && isPlace(word)));
// An item whose own name has a comma or full stop between these words, as in "Drawing Book (White), 16 Pages".
function breaksThere(name, last, piece) {
  const endOf = (text) => tokens(text.split(/\s+/).at(-1))[0]?.loose ?? key(text.split(/\s+/).at(-1)); // "S.P." has no tokens
  const parts = name.split(BREAK);
  return parts.some((part, i) => i > 0 && tokens(part)[0]?.loose === tokens(numbersInDigits(piece))[0]?.loose && endOf(parts[i - 1]) === endOf(numbersInDigits(last)));
}

// Whether a pause ends what was said so far: true or false, or null when both readings make sense. Anything
// that can stand on its own stays on its own, so a word or a rate of one part never settles the other.
function endsBefore(piece, last, index) {
  const [a, b] = [stripFillers(last), stripFillers(piece)];
  if (!b || CUSTOMER.has(key(a))) return false;
  const [before, after] = [commandIn(a), commandIn(b)];
  const read = (text) => ({ ...parseLine(text), text, row: draftLine(index, text) });
  const [A, B] = [read(a), read(b)];
  const whole = draftLine(index, stripFillers(`${last} ${piece}`));
  // The pause is inside one item's own name. If more was said than that item, nothing says what.
  if ([A.row, B.row, whole].flatMap((row) => [row, ...row.choices]).some(({ name }) => breaksThere(name, a, b))) {
    return before === "customer" || isOneItem(index, itemName(`${a} ${b}`), (item) => breaksThere(item.name, a, b)) ? false : null;
  }
  const isNamed = hasName(B);
  const rated = (line) => hasName(line) && (line.rate !== null || rateUnclear(line.text));
  const priced = (line) => rated(line) || (hasName(line) && line.printed_price !== null);
  // "Sau 25 natraj" starts a line although its quantity is not clear. In "paanch wala Doms" the 5 is a price.
  const starts = isNamed && startsWithNumber(b) && (B.qty !== null || B.printed_price === null);
  if (before === "customer") {
    const isPause = /[,;!?।.]$/.test(last) && !/(?:^|[\s.])[\p{L}\p{M}]{1,2}\.$/u.test(last); // not "Dr." or "S.K."
    return Boolean(after) || isPause || (!inShopName(b.split(/\s+/)) && (startsWithNumber(b) || (B.qty !== null && isNamed) || priced(B) || B.row.status === "sure"));
  }
  if (before || (after && after !== "rate")) return true;

  if (isNamed && startsWithRate(b)) return null; // the rate could belong to either side
  if (starts || (B.qty !== null && (isNamed || A.qty !== null))) return true;
  if (!isNamed) return B.text && (B.rate !== null || rateUnclear(b)) && rated(A) ? null : false;
  if (A.qty !== null && !hasName(A)) return whole.status === "sure" || !tokens(A.name).length ? false : null;
  // From here on the piece has a name and no quantity.
  const complete = A.qty !== null || priced(A) || A.row.status === "sure";
  if (whole.status !== "sure") return B.row.status === "sure" || rated(B) || (A.row.status === "sure" && priced(B)) || !isExplained(index, itemName(`${a} ${b}`));
  return complete && (B.row.status === "sure" || priced(B) || (A.row.status === "sure" && A.row.item_id !== whole.item_id)) ? null : false;
}

// The parts of a clip, or null when it is not clear where it should be cut.
function cut(text, index) {
  const [first, ...pieces] = text.split(BREAK);
  const parts = [first];
  for (const piece of pieces) {
    const ends = endsBefore(piece, parts.at(-1), index);
    if (ends === null) return null;
    if (ends) parts.push(piece);
    else parts.push(`${parts.pop()} ${piece}`);
  }
  // "Sau, do sau rubber" could be 100 or 200.
  const isBare = (line) => line.qty !== null && !hasName(line);
  const lines = parts.map(stripFillers).filter((part) => !commandIn(part));
  return lines.length > 1 && lines.some((line) => isBare(parseLine(line))) ? null : parts;
}

// The first line said without a pause after the customer: a number and a name, or words that name an item. Only
// a word that ends a shop's name shows where the line starts: "Mohan Das sau rubber" could be Mohan's or Mohan
// Das's. Null when there is no such line, and nothing in the list when it is not clear where it starts.
function splitCustomer(text, name, index) {
  const words = text.split(/\s+/);
  const end = name.split(/\s+/).length;
  const endsShop = (word) => isShop(word) || isPlace(word);
  for (let at = 2; at < end; at++) {
    const [rest] = words.slice(at).join(" ").split(BREAK);
    // "One Public School" is a name. "Sau Lucent Navodaya Vidyalaya" is a book.
    const isShopName = inShopName(rest.split(/\s+/)) && (rest.split(/\s+/).some(isShop) || !namesItem(index, itemName(rest)));
    if (!startsWithNumber(rest) || NUMBERED.has(key(words[at - 1])) || isShopName || !hasName(parseLine(stripFillers(rest)))) continue;
    return endsShop(words[at - 1]) ? [words.slice(0, at).join(" "), words.slice(at).join(" ")] : [];
  }
  const shop = words.slice(0, end).findLastIndex(endsShop);
  const extra = words.slice(shop + 1, end);
  const isCounted = parseLine(words.slice(1, end).join(" ")).unit; // "Verma Book Depot kainchi 10 pcs"
  if (shop > 0 && isShop(words[shop]) && !isCounted && extra.some((word, i) => /[\d०-९]/.test(word) && !NUMBERED.has(key(extra[i - 1] ?? "")))) {
    return [words.slice(0, shop + 1).join(" "), words.slice(shop + 1).join(" ")];
  }
  // "Secondary School Mathematics" is a book.
  const isBook = extra.length > 0 && isPlace(words[shop] ?? "") && words.slice(1, shop + 1).some((_, i) => namesItem(index, itemName(words.slice(i + 1, shop + 2).join(" "))));
  const isCoded = shop < 1 && extra.some((word) => /[\d०-९]{4}/.test(word) || /[\d०-९](?!(?:st|nd|rd|th)$)[a-z]{2}/i.test(word) || (/[\d०-९]/.test(word) && hasBrand(extra.join(" "))));
  if (isBook || isCoded || /^no$/i.test(trim(words[end - 1]))) return [];
  for (let at = Math.max(2, shop + 1); at < end; at++) {
    for (let to = at + 1; to <= end; to++) {
      const some = words.slice(at, to);
      // "Verma Books" and "Sharma Paper" are shops.
      if (some.every((word) => shopWord(trim(word))) || !namesItem(index, itemName(some.join(" ")))) continue;
      return shop > 0 ? [words.slice(0, shop + 1).join(" "), words.slice(shop + 1).join(" ")] : [];
    }
  }
  return null;
}

const itemName = (text) => numbersInDigits(parseLine(text).name);

// The two lines of a part without a pause, when one item can't explain it. A unit after the second quantity, or a
// rate before it, shows where the second starts. Null for one line, and nothing in the list when it isn't clear.
function splitLine(text, index) {
  if (draftLine(index, text).status === "sure") return null;
  const said = withoutMoneyWords(itemName(text.replace(NUMBER, " "))).split(" ").filter((word) => !HEARD_AS_RATE.has(key(word)));
  // In "sau 25 natraj" the first numbers are the quantity, however unclear.
  const name = said.slice(said.findIndex((word) => !/\d/.test(numbersInDigits(word)))).join(" ");
  const counted = countedIn(itemName(text));
  const joined = text.split(/\s+(?:aur|और)\s+/i);
  if (joined.length > 1 && joined.every((part) => namesItem(index, itemName(part)))) return []; // "rubber aur pencil"
  let two = !isOneItem(index, name, (item) => counted.every((count) => countedIn(item.name).includes(count)));
  const words = text.split(/\s+/);
  for (let at = 1; at < words.length; at++) {
    const [left, right] = [words.slice(0, at), words.slice(at)].map((part) => stripFillers(part.join(" ")));
    const [A, second] = [parseLine(left), leadingQuantity(right)];
    const isBetween = hasName(A) && namesItem(index, itemName(left)) && namesItem(index, itemName(right)) && !isExplained(index, name);
    // "Copy No | Notebook No 400", and "glue 100ml | tape 300/-", where the price makes a whole name of its own.
    const isWhole = [left, right].some((part) => parseLine(part).printed_price !== null && isWholeName(index, `${itemName(part)} ${parseLine(part).printed_price}`));
    two ||= isBetween && /^no$/i.test(trim(words[at - 1])) && !startsWithNumber(right);
    two ||= isWhole && isKnown(index, itemName(left)) && isKnown(index, itemName(right)) && !isExplained(index, name);
    // A rate that can't be used ends a line too: "rate zero | 20409 Single Rules".
    two ||= hasName(A) && rateUnclear(left) && startsWithNumber(words[at - 1]) && !startsWithNumber(words[at]) && hasName(parseLine(right)) && !isExplained(index, name);
    two ||= hasName(A) && rateUnclear(left) && startsWithNumber(words[at - 1]) && startsWithCode(index, right);
    // A rate ends a line, and so does a price when what follows is counted, priced or an item by itself.
    if ((endsWithPrice(left) || endsWithRate(left)) && hasName(A) && !isExplained(index, name)) {
      const B = parseLine(right);
      two ||= hasName(B) && (endsWithRate(left) || startsWithNumber(right) || B.printed_price !== null || B.rate !== null || (namesItem(index, itemName(left)) && namesItem(index, itemName(right))));
    }
    // Counted after a word no item has: "sketch pen kainchi 10 pcs".
    two ||= A.qty !== null && Boolean(second?.unit) && !isKnown(index, words[at - 1]) && !startsWithNumber(words[at - 1]);
    // Not inside a number, "do | sau rubber", and not the number of a rate, "rate | 5 packet". Nor when the first
    // number is a code, because then the second may be its quantity: "8646 sketch book pachaas pcs". "48pcs" in
    // one word is a name's own count.
    if (!second?.qty || /^[\d०-९]+[^\d०-९,.]/.test(words[at]) || startsWithNumber(words[at - 1]) || NUMBERED.has(key(words.slice(0, at).findLast((word) => /[\p{L}\p{N}]/u.test(word)))) || rateUnclear(left)
      || startsWithCode(index, left) || startsWithCode(index, numbersInDigits(left))) continue;
    // "Practice 22 sets" is the first item's own count.
    if (isExplained(index, itemName(left), (item) => countedIn(item.name).includes(countedIn(numbersInDigits(right))[0]))) continue;
    // "Kool Fusion 900 | do darjan" and "Kool Fusion | 902 darjan" are the same words.
    const numbers = words.slice(at).findIndex((word) => !startsWithNumber(word));
    if (words.slice(at, at + numbers).some((_, i) => i > 0 && isExplained(index, itemName(words.slice(0, at + i).join(" "))))) return [];
    const isClosed = A.rate !== null && endsWithRate(left) && !(A.rate < 100 && second.qty >= 10 && second.qty < 100); // "3 rupaye 50" may be 3.50
    if (two && A.qty !== null && hasName(A) && (second.unit || isClosed) && namesProduct(index, itemName(right))) return [left, right];
  }
  return two ? [] : null;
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
  if (parts && command) parts = splitCustomer(said, parts[0], index) ?? parts;
  else if (parts?.length === 1) parts = splitLine(said, index) ?? parts;
  if (!parts?.length) return unsure;
  // An answer or a correction is about what was on the screen, so only the first part can be one.
  if (parts.length > 1) return parts.flatMap((part, i) => readSpoken(trim(part), i ? { index } : { index, hasQuestion, hasLastRow }));
  if (command) {
    // No customer's name has a count, a rate or a price: "party Verma scissors 10 pcs". Nothing says where it stops.
    const { unit, rate, printed_price } = parseLine(command.name);
    const isMore = unit || rate !== null || printed_price !== null || countedIn(itemName(command.name)).length || rateUnclear(command.name);
    return isMore ? unsure : [{ ...command, text: heard }];
  }

  const parsed = parseLine(said);
  const partial = parsed.qty !== null || parsed.printed_price !== null || parsed.rate !== null;
  return (partial && hasName(parsed)) || draftLine(index, said).status === "sure" ? [{ type: "line", text: said }] : unsure;
}
