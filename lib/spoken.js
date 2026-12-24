// Reads one spoken clip into bill lines and commands, in the order they were said.
import { MAX_HEARD } from "./bill.js";
import { aliasKey, hasBrand, hasEveryWord, isLikeBrand, isOneItem, isProduct, isWholeName, namesItem, namesProduct, saysOnly, startsWithCode, tokens, withoutPicks } from "./catalog.js";
import { shopWord } from "./customer-match.js";
import { countedIn, endsWithPrice, endsWithRate, hasWala, isMeasure, leadingQuantity, numbersInDigits, onlyQuantity, parseLine, quantityEnds, rateUnclear, startsWithNumber, startsWithRate, startsWithSize, withoutRate } from "./line.js";
import { draftLine, readLine } from "./match.js";

const trim = (text) => text.replace(/^[\s,;:!?।]+|[\s,.;:!?।]+$/g, "");
// The same rough spelling the matcher uses, so "poora", "pura" and "पूरा" can be compared.
// A word in another script stays as it is, so it is never skipped.
const key = (text) => text.split(/\s+/).map((word) => aliasKey(trim(word)) || trim(word)).filter(Boolean).join(" ");
const keys = (...phrases) => new Set(phrases.map(key));

const START_FILLERS = keys("haan", "haa", "हाँ", "हां", "achha", "accha", "अच्छा", "अछा", "aur", "और", "phir", "फिर", "bhaiya", "भैया", "भइया", "ok", "okay", "ओके");
const END_FILLERS = keys("likh do", "likhdo", "लिख दो", "लिखदो", "likho", "लिखो", "aur", "और");
// These also end a customer's name: "Ramesh ji", "Bhai Bhai".
const CLOSINGS = keys("bhaiya", "भैया", "भइया", "bhai", "भाई", "ji", "जी", "sahab", "साहब", "de do", "dedo", "दे दो", "देदो", "dena", "देना", "chahiye", "चाहिए");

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
const endsShop = (word) => isShop(word) || isPlace(word);
const NUMBERED = keys("no", "number", "नं", "नंबर", "sector", "सेक्टर", "class");
const NUMBER = /(?<=^|\s)(?<!\S\s+[\d०-९]+\s+)(?:no|number|नं|नंबर)\.?\s+[\d०-९]+(?=\s|$)/giu; // "No. 150" is no quantity, but in "copy 4 No 5 bada" the 5 is
const UNSURE = { type: "unsure" };
// Words that only describe an item, so they are never a second one. Each row is one colour or size, with English first.
const DESCRIBING = new Map([
  "red रेड lal लाल", "blue ब्लू neela नीला neeli नीली", "black ब्लैक kala काला kali काली", "green ग्रीन hara हरा hari हरी", "yellow येलो peela पीला peeli पीली", "white व्हाइट वाइट safed सफेद सफ़ेद",
  "pink पिंक gulabi गुलाबी", "orange ऑरेंज", "brown ब्राउन", "purple पर्पल", "big बिग bada बड़ा बडा badi बड़ी बडी bade बड़े बडे", "small स्मॉल chhota छोटा chhoti छोटी chhote छोटे",
  "thick mota मोटा moti मोटी mote मोटे", "thin patla पतला patli पतली patle पतले",
].flatMap((row) => row.split(" ").map((word) => [key(word), row])));
// The rows of the ones in a text. "Paper wait" only sounds like "वाइट", so the script has to be the same.
const isLatin = (word) => /[a-z]/i.test(word);
export const describedIn = (text) => text.split(/[^\p{L}\p{M}\p{N}]+/u).map((word) => (
  DESCRIBING.get(key(word))?.split(" ").some((own) => key(own) === key(word) && isLatin(own) === isLatin(word)) ? DESCRIBING.get(key(word)) : null)).filter(Boolean);

function stripStart(text, fillers) {
  const words = text.trim().split(/\s+/);
  const from = words.findIndex((word) => trim(word) && !fillers.has(key(word)));
  return from < 0 ? "" : trim(words.slice(from).join(" "));
}

export function stripFillers(text) {
  const words = stripStart(text, START_FILLERS).split(/\s+/);
  const hasCustomer = words.some((word) => CUSTOMER.has(key(word)));
  const isFiller = (said) => END_FILLERS.has(said) || (!hasCustomer && CLOSINGS.has(said));
  let n;
  while ((n = [1, 2].find((n) => words.length >= n && isFiller(key(words.slice(-n).join(" ")))))) words.length -= n;
  return trim(words.join(" "));
}

// A danda or a comma needs no space after it, nor a full stop between a word and a number. "2,50" is one number.
const withPauses = (text) => text.replace(/।(?=\S)|(?<!\p{N}),(?=\S)|,(?=[^\s\p{N}])/gu, "$& ")
  .replace(/(?<=[\p{L}\p{M}])(?<!(?:^|[\s.])(?:no|rs|reg|pg|नं|रु))\.(?=\p{N})|(?<=\p{N})\.(?=\p{L})/giu, ". ");

// What was said, without fillers and with "20pencil" in two words.
const wordsOf = (index, text) => stripFillers(withPauses(text).replace(/(?<=^|\s)(\p{N}+)(\p{L}[\p{L}\p{M}]*)/gu, (all, count, word) => (tokens(word).some((t) => isProduct(index, t)) ? `${count} ${word}` : all)));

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
  const parts = withPauses(name).split(BREAK);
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
  // "A4 rim, 75 gsm" is one thing, and "pen lal, neela" may be two.
  if (!before && !withoutDetails(numbersInDigits(b)) && withoutDetails(itemName(a)) === itemName(a)) return false;
  const whole = draftLine(index, stripFillers(`${last} ${piece}`));
  // The pause is inside one item's own name. If more was said than that item, nothing says what.
  if ([A.row, B.row, whole].flatMap((row) => [row, ...row.choices]).some(({ name }) => breaksThere(name, a, b))) {
    return before === "customer" || hasEveryWord(index, itemName(`${a} ${b}`), (item) => breaksThere(item.name, a, b)) ? false : null;
  }
  const isNamed = hasName(B);
  const rated = (line) => hasName(line) && (line.rate !== null || rateUnclear(line.text));
  const priced = (line) => rated(line) || (hasName(line) && line.printed_price !== null);
  // "Sau 25 natraj" starts a line although its quantity is not clear. In "paanch wala Doms" the 5 is a price.
  const starts = isNamed && startsWithNumber(b) && (B.qty !== null || B.printed_price === null);
  if (before === "customer") {
    const isPause = /[,;!?।.]$/.test(last) && !/(?:^|[\s.])[\p{L}\p{M}]{1,2}\.$/u.test(last); // not "Dr." or "S.K."
    // "Verma Book Depot aur 10 copy stall": the name is over, unless it goes on as "Bhandar aur Sons" does.
    const isOver = endsShop(a.split(/\s+/).at(-1)) && (startsWithNumber(b) || !inShopName(b.split(/\s+/)));
    const isUnclear = startsWithNumber(b) && b.split(/\s+/).every((word) => startsWithNumber(word) || shopWord(trim(word)));
    if (!isPause && !isOver && isUnclear) return null; // "Verma aur 10 paper mart"
    return Boolean(after) || isPause || isOver || (!inShopName(b.split(/\s+/)) && (startsWithNumber(b) || (B.qty !== null && isNamed) || priced(B) || B.row.status === "sure"));
  }
  if (before || (after && after !== "rate")) return true;

  if (isNamed && startsWithRate(b)) return null; // the rate could belong to either side
  if (starts || (B.qty !== null && (isNamed || A.qty !== null))) return true;
  if (!isNamed) return B.text && (B.rate !== null || rateUnclear(b)) && rated(A) ? null : false;
  if (A.qty !== null && !hasName(A)) return whole.status === "sure" || !tokens(A.name).length ? false : null;
  // From here on the piece has a name and no quantity.
  const complete = A.qty !== null || priced(A) || A.row.status === "sure";
  if (whole.status !== "sure") return B.row.status === "sure" || rated(B) || (A.row.status === "sure" && priced(B)) || !hasEveryWord(index, itemName(`${a} ${b}`));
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
    // In "10 pcs aur rate 40" only the rate goes on.
    else parts.push(`${parts.pop()} ${hasName(parseLine(stripFillers(piece))) ? piece : stripStart(piece, START_FILLERS)}`);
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
  for (let at = 2; at < end; at++) {
    const [rest] = words.slice(at).join(" ").split(BREAK);
    // "One Public School" is a name. "Sau Lucent Navodaya Vidyalaya" is a book.
    const isShopName = inShopName(rest.split(/\s+/)) && (rest.split(/\s+/).some(isShop) || !namesItem(index, itemName(rest)));
    if (!startsWithNumber(rest) || NUMBERED.has(key(words[at - 1]))) continue;
    if (endsShop(words[at - 1])) return [words.slice(0, at).join(" "), words.slice(at).join(" ")];
    // "Mohan Das", "Hira Lakh" and "Hotel 24" end in one number. "Gupta do sau" does not.
    if (isShopName || (rest.split(/\s+/).length === 1 && !hasName(parseLine(rest)))) continue;
    return [];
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

// A name without the words at its end that only describe it, with or without "wala": colours, "bada" and one size,
// "75 gsm". Empty when there is nothing else.
function withoutDetails(name) {
  const words = name.split(/\s+/);
  const kinds = words.map((word) => (startsWithNumber(word) ? "n" : isMeasure(word) ? "m" : [[DESCRIBING, "d"], [WALA, "w"]].find(([list]) => list.has(key(word)))?.[1] ?? "-")).join("");
  return words.slice(0, kinds.search(/(?:dw?)*(?:nmw?)?(?:dw?)*$/)).join(" ");
}

// A name without a size said before the product: "A4 75 gsm rim", "classmate 200 page copy". Only a brand or a word such as
// "A4" can stand before it. After anything else, "pen 200 page copy", the size may be another item's.
function withoutEarlySize(name) {
  const words = name.split(/\s+/);
  const at = words.findIndex((_, i) => startsWithSize(words.slice(i).join(" ")));
  const before = tokens(words.slice(0, at).join(" "));
  const isEarly = at > 0 && before.length === at && before.every((t) => isLikeBrand(t) || /^[a-z]+\d/.test(t.word));
  return isEarly ? [...words.slice(0, at), ...words.slice(at + 2)].join(" ") : name;
}

// "25" and "20pcs", not "0.7" or "80A".
const countOf = (word) => (/^[1-9]\d*$/.test(word) || countedIn(word).length ? parseInt(word) : null);
// The counts right before a product where one was named already, "pen 25 marker" or "pen 20pcs marker". They start another line,
// unless the item's own name has the two next to each other.
function secondCounts(index, name) {
  const words = name.split(/\s+/);
  const isAny = (t) => isProduct(index, t);
  return words.flatMap((word, i) => {
    const [next] = tokens(words.slice(i + 1).join(" "));
    return countOf(word) && next && isAny(next) && tokens(words.slice(0, i).join(" ")).some(isAny) ? [[countOf(word), next]] : [];
  });
}

// Whether a part without a pause can be one line: every number in it is its quantity, rate or price, or is in one
// item's name together with the other words.
function isOneLine(text, index) {
  const { qty, name: all, printed_price } = readLine(index, text.replace(NUMBER, " "));
  const seconds = secondCounts(index, numbersInDigits(all, { english: true }));
  const hasSeconds = ({ name }) => {
    const toks = tokens(numbersInDigits(name, { english: true }));
    return seconds.every(([count, product]) => toks.some((t, i) => countOf(t.word) === count && toks[i + 1] && saysOnly([product], [toks[i + 1]])));
  };
  const row = draftLine(index, text);
  if (row.status === "sure") return hasSeconds(row);
  // "Pen twenty marker" has a second count. "Four Flap File" is one item's own name.
  const inDigits = withoutEarlySize(numbersInDigits(all));
  const described = hasEveryWord(index, withoutDetails(inDigits)) ? inDigits : withoutEarlySize(numbersInDigits(all, { english: true }));
  const name = withoutDetails(described) || described;
  // In "pen lal 5 neela" the 5 counts another thing, but "Caravan 5" is one item's whole name.
  const end = name.split(" ").slice(-2);
  const isCounted = name !== described && (startsWithNumber(end.at(-1)) || countedIn(end.join(" ")).length > 0) && !isWholeName(index, printed_price === null ? name : `${name} ${printed_price}/-`);
  // More words after a rate that can't be used, or after "No" without its number: "Copy No | Notebook".
  const [before, ...after] = withoutRate(name).replace(/ (?:no|number|नं|नंबर)\.?(?= )/gi, " |").split("|");
  if (hasWala(name) || (hasName({ name: before }) && hasName({ name: after.join(" ") }))) return false; // or a second price
  // "48pcs" as one word is part of a name, and parsing has cut the last one in two.
  const whole = [before, ...after].join(" ").trim().replace(/(\p{N}) (?=\p{L}\S*$)/u, /\p{N}\p{L}\S*$/u.test(text) ? "$1" : "$1 ");
  const said = numbersInDigits(whole).split(/\s+/).filter((word) => !HEARD_AS_RATE.has(key(word)));
  // In "sau 25 natraj" the first numbers are the quantity, however unclear, and in "doms pencil 10" the last one.
  const isNumber = (word) => /^\d+$/.test(numbersInDigits(word));
  const isLast = qty === null && said.filter(isNumber).length === 1 && isNumber(said.at(-1));
  const item = said.slice(said.findIndex((word) => !isNumber(word)), isLast ? -1 : undefined).join(" ");
  const sides = text.split(/\s+(?:aur|और)\s+/i);
  if (sides.length > 1 && sides.every((side) => namesItem(index, itemName(side)))) return false; // "rubber aur pencil"
  // More words after a rate or a price must be the same item's: "natraj rate 3 pencil".
  const words = text.split(/\s+/);
  const isPast = words.some((_, i) => {
    const [left, right] = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const { qty: count, name: more } = parseLine(right); // the 75 of "75 gsm" is read as a quantity here
    return i > 0 && (endsWithRate(left) || endsWithPrice(left)) && hasName(parseLine(left)) && hasName({ name: withoutDetails(withoutRate(`${count ?? ""} ${more}`.trim())) });
  });
  const counted = countedIn(item);
  const fits = (found) => counted.every((count) => countedIn(found.name).includes(count)) && hasSeconds(found);
  if (isCounted) return hasEveryWord(index, described, fits);
  return isPast || seconds.length ? hasEveryWord(index, item, fits) : isOneItem(index, { name: item, price: printed_price }, fits);
}

// The two lines of a part that can't be one. The cut is certain only before a quantity that has a unit, or that
// follows a rate. "48pcs" in one word is a name's own count. Nothing in the list when there is no such place.
function splitLine(text, index) {
  const words = text.split(/\s+/);
  for (let at = 1; at < words.length; at++) {
    const [left, right] = [words.slice(0, at), words.slice(at)].map((part) => stripFillers(part.join(" ")));
    const [{ qty, rate, name }, second] = [parseLine(left), leadingQuantity(right)];
    if (!second?.qty || qty === null || !hasName({ name }) || rateUnclear(left) || /^\p{N}+\p{L}/u.test(words[at]) || startsWithNumber(words[at - 1]) || NUMBERED.has(key(words.slice(0, at).findLast((word) => /[\p{L}\p{N}]/u.test(word))))) continue;
    const isClosed = rate !== null && endsWithRate(left) && !(rate < 100 && second.qty >= 10 && second.qty < 100); // "3 rupaye 50" may be 3.50
    // The number may still be the first item's: "Kool Fusion 900 | do darjan", "Practice 22 sets", "8646 Sketch Book".
    const run = words.slice(at).findIndex((word) => !startsWithNumber(word));
    const [count] = countedIn(numbersInDigits(right));
    const isShared = words.slice(at, at + run).some((_, i) => hasEveryWord(index, itemName(words.slice(0, at + i + 1).join(" ")), (item) => i < run - 1 || !second.unit || countedIn(item.name).includes(count)));
    const isCode = [left, numbersInDigits(left)].some((start) => startsWithCode(index, start));
    const isSize = isMeasure(words[at + run] ?? ""); // "200 page copy"
    if ((second.unit || isClosed) && !isShared && !isCode && !isSize && isOneLine(left, index) && namesProduct(index, itemName(right))) return [left, right];
  }
  return [];
}

// Where a command is said in the middle of something else, without a pause: the words before "bill poora" at the
// very end, or null when it is any other command.
const phrases = [...FINISH, ...REMOVE].map((phrase) => ` ${phrase} `);
const ORDINALS = keys("first", "second", "third"); // also in names, "First Aid Box", so not in the middle
function beforeCommand(said) {
  const words = said.split(/\s+/);
  const finish = [4, 3, 2].find((n) => words.length > n && FINISH.has(key(words.slice(-n).join(" "))));
  if (finish) return words.slice(0, -finish).join(" ");
  const isCommand = phrases.some((phrase) => ` ${key(said)} `.includes(phrase)) || words.some((word, i) => {
    const isAnswer = ANSWERS.some((names) => names.has(key(word)));
    if (isAnswer) return i === 0 || i === words.length - 1 || !ORDINALS.has(key(word));
    // "Sau party popper" is an item, and in "party Mohan Das party Gupta Traders" the Das is a name.
    return i > 0 && CUSTOMER.has(key(word)) && parseLine(words.slice(0, i).join(" ")).name !== "" && (!startsWithNumber(words[i - 1]) || inShopName(words.slice(i + 1)));
  });
  return isCommand ? null : said;
}

// Whether a text is one line, and not two things or a command. `index` is the list without picks.
export function isOneThing(index, text) {
  const said = wordsOf(index, text);
  const parts = said ? cut(said, index) : [];
  return parts?.length === 1 && beforeCommand(parts[0]) === parts[0] && isOneLine(parts[0], index);
}

// Never throws: the clips behind one that did would wait for it for good.
export function readSpoken(text, context) {
  try {
    // A pick made for these words before says nothing about whether they are one line.
    return readClip(text, { ...context, index: withoutPicks(context.index) });
  } catch (error) {
    console.error(error);
    return [{ ...UNSURE, text: String(text).trim() }];
  }
}

function readClip(text, { index, hasQuestion = false, hasLastRow = false }) {
  const heard = String(text ?? "").trim();
  if (!trim(heard)) return [];
  let said = wordsOf(index, heard);
  const unsure = [{ ...UNSURE, text: heard }];
  // A longer line would be saved without its last words, and a rate can be in those.
  if (!said || heard.length > MAX_HEARD) return unsure;

  const command = readCommand(said, { hasQuestion, hasLastRow });
  if (command && command.type !== "customer") return [{ ...command, text: heard }];

  let parts = cut(said, index);
  if (parts?.length === 1) {
    [said] = parts;
    const before = beforeCommand(said);
    if (before === null || (command && said.split(/\s+/).some((word) => NO.has(key(word))))) return unsure;
    if (before !== said) parts = [before, said.slice(before.length)];
    else if (!command && !isOneLine(said, index)) parts = splitLine(said, index);
  }
  if (parts && command && beforeCommand(parts[0]) === parts[0]) parts = splitCustomer(said, parts[0], index) ?? parts;
  if (!parts?.length) return unsure;
  // An answer or a correction is about what was on the screen, so only the first part can be one.
  if (parts.length > 1) return parts.flatMap((part, i) => readClip(trim(part), i ? { index } : { index, hasQuestion, hasLastRow }));
  if (command) {
    // No customer's name has a count, a rate or a price: "party Verma scissors 10 pcs". Nothing says where it stops.
    const { unit, rate, printed_price } = parseLine(command.name);
    const isMore = unit || rate !== null || printed_price !== null || countedIn(itemName(command.name)).length || rateUnclear(command.name);
    return isMore ? unsure : [{ ...command, text: heard }];
  }

  const parsed = parseLine(said);
  const isSized = startsWithSize(said) && withoutDetails(itemName(said)) !== ""; // "200 page copy", and not "75 gsm" alone
  const isLakh = quantityEnds(said).some(({ qty }) => qty !== null);
  const partial = parsed.qty !== null || parsed.printed_price !== null || parsed.rate !== null || isSized || isLakh;
  return (partial && hasName(parsed)) || draftLine(index, said).status === "sure" ? [{ type: "line", text: said }] : unsure;
}
