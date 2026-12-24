// Turns a parsed bill line into a matched catalog item or a short list of choices.
import { aliasKey, aliasLearnable, candidateConflict, findCandidates, hasEveryWord, isKnownWord, isNamed, isProduct, kindSet, lookalikes, saysOnly, tokens, withoutPicks } from "./catalog.js";
import { countedIn, editDistance, isMeasure, numbersIn, numbersInDigits, parseLine, quantityEnds, rateUnclear, readAmount, unitOf } from "./line.js";
import { asLetter } from "./customer-match.js";
import { describedIn, isOneThing, stripFillers } from "./spoken.js";

const displayName = (parsed) => [String(parsed?.name ?? "").trim(), parsed?.printed_price != null ? `${parsed.printed_price}/-` : ""].filter(Boolean).join(" ");

const inDigits = (parsed) => ({ ...parsed, name: numbersInDigits(String(parsed?.name ?? "")) });

const queryText = (parsed) => (String(parsed?.name ?? "").trim() ? displayName(parsed) : "");

// A line whose quantity runs into an item's name, "das Lac Stick" or "sau 72 Duster", gives those words back to
// the name.
export function readLine(index, text) {
  const parsed = parseLine(text);
  const begins = (item, said) => said.length > 1 && item[0]?.loose === said[0].loose && item.length > 1 && saysOnly([said[1]], [item[1]]);
  for (const { words, qty } of quantityEnds(text)) {
    const name = `${words} ${parsed.name}`;
    const readings = [tokens(name), tokens(numbersInDigits(name))];
    if (index.entries.some(({ toks }) => readings.some((said) => begins(toks, said)))) return { ...parsed, qty, name };
  }
  return parsed;
}

// What a line says when it means this item. A number of the item's own name goes back to it: "8628 sketch book" is not 8,628
// pieces of the 8628 Sketch Book, nor "621 natraj pencil" 621 of the Pencil 621. Below 100 only the number the name starts
// with. One with a unit, or said once more than the name has it, is a quantity. "Das lac chapda" is ten of the Lac Stick.
function saidOf(parsed, item) {
  const { qty, unit, name, printed_price } = parsed;
  const lac = qty === null && quantityEnds(parsed.raw).find((end) => end.qty !== null);
  if (lac && tokens(item.name).some((t) => t.loose === tokens(lac.words)[0].loose)) return { ...parsed, qty: lac.qty, name: `${lac.words} ${name}` };
  const own = parseLine(item.name);
  const times = (text) => numbersIn(text).filter(({ n }) => n === qty).length;
  const isOwn = qty !== null && unit === null && (qty >= 100 || (own.unit === null && own.qty === qty)) && times(name) + (printed_price === qty) < times(item.name);
  return isOwn ? { ...parsed, qty: null, name: `${qty} ${name}` } : parsed;
}

// "12/-", "62+", "300@", "MRP 750", "RS.15"
const pricesIn = (name) => [...name.matchAll(/(?<![\d./])(\d+(?:\.\d+)?)\s*(?:\/-|\+(?!\d)|@)|(?:\bmrp|\brs|@)[\s.]*(\d+(?:\.\d+)?)/gi)].map(([, before, after]) => Number(before ?? after));

// Finds numbers in an item's name. Each one there answers one that was said. "1 kg" is not the 1 of "No 1 250gm", nor "10 inch" a
// price of 10.
function numberFinder(name) {
  const own = numbersIn(name);
  const measures = own.map(({ measure }) => measure);
  const prices = pricesIn(name);
  return ({ n, measure, value }) => {
    const at = own.findIndex((o) => (o.measure === measure ? o.value === value : o.n === n && (!measure || (!o.measure && !measures.includes(measure) && !prices.includes(n)))));
    if (at >= 0) own.splice(at, 1);
    return at >= 0;
  };
}

// The letters and the numbers of a text, each on its own: "A-4", "A 4" and "ए4" are "a" and "4".
const runsIn = (text) => (text.toLowerCase().match(/\d+(?:\.\d+)?|[a-z]+|[\u0900-\u097f]+/g) ?? []).map((run) => (/[\u0900-\u097f]/.test(run) ? asLetter(run) : run));

// The codes in a text: letters and digits in one word, "621HB" or "13x25", and a single letter beside a number, "x 1". What says
// how much or how many, "250g", "20pcs", "9th" and "no621", is a number.
function codesIn(name) {
  const words = name.split(/\s+/);
  return words.flatMap((word, i) => {
    const isLetter = !/\d/.test(word) && /^[a-z]$/.test(runsIn(word).at(-1) ?? "") && /^\d/.test(words[i + 1] ?? "");
    const runs = runsIn(isLetter ? `${word} ${words[i + 1]}` : word);
    const letters = runs.filter((run) => !/\d/.test(run));
    const isNumber = runs.length === 2 && (isMeasure(letters[0] ?? "") || Boolean(unitOf(letters[0] ?? "")) || /^(?:st|nd|rd|th|no|g)$/.test(letters[0]));
    return letters.length && letters.length < runs.length && !isNumber ? [runs] : [];
  });
}

// Whether a name has all of a code side by side, in whichever order: "HB 621" for "621HB".
function hasCode(name, code) {
  const [own, wanted] = [runsIn(name), code.toSorted().join(" ")];
  return own.some((_, i) => own.slice(i, i + code.length).toSorted().join(" ") === wanted);
}

// Whether an item's name bears out what was said, so that a person's pick of it may be remembered, and used again, for these
// words: every number and code is in the name, and every word that some item has, and the words are one line that doesn't surely mean
// another item. A Hindi colour or size stands for the English one, and says nothing when the name has none.
// Only a price may be said that isn't there, when the name has none. "The 621 one" sounds like a price, but with the other
// words it is another item's number. Under 100 it is more often the price.
function bearsOut(index, parsed, item) {
  const { toks, item: { name } } = index.byId.get(item.id);
  const [prices, price] = [pricesIn(name), parsed.printed_price];
  const said = numbersIn(parsed.name);
  if (price !== null && prices.length) {
    if (!prices.includes(price)) return false;
    said.unshift({ n: price, measure: null, value: price });
  } else if (price >= 100 && !numbersIn(name).some(({ n }) => n === price)) {
    if (hasEveryWord(index, `${parsed.name} ${price}`, (other) => !pricesIn(other.name).includes(price))) return false;
  }
  if (!said.every(numberFinder(name)) || !codesIn(parsed.name).every((code) => hasCode(name, code))) return false;
  const looks = describedIn(name);
  if (looks.length && !describedIn(parsed.name).every((look) => looks.includes(look))) return false;
  const isHindi = ({ word }) => describedIn(word).some((look) => !look.startsWith(`${word} `));
  const isSized = said.some(({ measure }) => measure);
  const saysNothing = (t) => t.num || /^(?:number|wal+e|k[aie])$/.test(t.word) || isHindi(t) || (isSized && isMeasure(t.word));
  const isElsewhere = (t) => !saysNothing(t) && isKnownWord(index, t) && (saysAnother(index, [t], toks) || !saysOnly([t], toks));
  if (tokens(parsed.name).some(isElsewhere)) return false;
  // "125 Fevicol SH" after a pick of the 250gm may mean the 125gm.
  const isNumberOf = (other) => other.id !== item.id && numbersIn(other.name).some(({ n }) => n === parsed.qty);
  if (parsed.qty >= 100 && parsed.unit === null && hasEveryWord(index, parsed.name, isNumberOf)) return false;
  const unpicked = withoutPicks(index);
  const sure = matchLine(unpicked, parsed).item;
  return (sure === null || sure.id === item.id) && isOneThing(unpicked, parsed.raw);
}

// The name a person's pick is remembered under, or null when the words are too general, or the item doesn't bear them out.
export function rememberedName(index, { heard, item_id }) {
  const { item } = index.byId.get(item_id);
  const parsed = inDigits(saidOf(readLine(index, heard), item));
  const key = aliasKey(queryText(parsed));
  return aliasLearnable(key) && bearsOut(index, parsed, item) ? key : null;
}

export const NUMBER = /(?<=^|\s)(?<!\S\s+[\d०-९]+\s+)(?:no|number|नं|नंबर)\.?\s+[\d०-९]+(?=\s|$)/giu; // "No. 150" is no quantity, but in "copy 4 No 5 bada" the 5 is
// "25" and "20pcs", not "0.7" or "80A".
const countOf = (word) => (/^[1-9]\d*$/.test(word) || countedIn(word).length ? parseInt(word) : null);

// The one test for "this could be two things": the counts right before a product or a brand, when one was named already, as in
// "pen 25 marker", "cello 25 marker" and "pen 25 cello". Any word the catalogue knows may name a thing, "frostron 10 pen", but not
// a colour or a size. Next to anything but a product it can also be the item's code: "natraj 621 pencil".
export function secondCounts(index, name) {
  const words = numbersInDigits(name.replace(NUMBER, " "), { english: true }).split(/\s+/);
  const isThing = (t) => isProduct(index, t);
  const isKnown = (t) => !t.num && (isNamed(index, t) || isKnownWord(index, t));
  return words.flatMap((word, i) => {
    const before = tokens(words.slice(0, i).join(" "));
    const [next] = tokens(words.slice(i + 1).join(" "));
    const count = countOf(word);
    if (!count || !next || !isKnown(next) || isMeasure(next.word) || describedIn(next.word).length || !before.some(isKnown)) return [];
    // Nobody's code is a round number, but many people order 100.
    return [{ count, next, isNamed: isNamed(index, next), mayBeCode: !(isThing(next) && before.some(isThing)) && count >= 100 && count % 50 > 0 }];
  });
}

// Whether all of them are an item's own: its name has the number and the word next to each other, or the number as its code.
export function hasCounts({ name }, seconds) {
  const toks = tokens(numbersInDigits(name, { english: true }));
  return seconds.every(({ count, next, mayBeCode }) => toks.some((t, i) => countOf(t.word) === count
    && ((mayBeCode && !pricesIn(name).includes(count)) || (toks[i + 1] && saysOnly([next], [toks[i + 1]])))));
}

const MIN_MARGIN = 0.08;

const tokenSet = (toks) => new Set(toks.map((t) => t.loose));
const sameSet = (a, b) => a.size > 0 && a.size === b.size && [...a].every((w) => b.has(w));

// What makes one item cost more or less than another: its rate, its unit, and the pack in its name.
const costs = ({ sell_price, unit, name }) => JSON.stringify([Number(sell_price), normUnit(unit), name.toLowerCase().match(/\b(?:jar|box|pkt|packet|set)\b/g)]);

const filterAllowed = (query, candidates) => candidates
  .map((c) => c.item)
  .filter((item) => {
    const conflict = candidateConflict(query, item);
    return conflict !== "brand" && conflict !== "product kind";
  });

// Signs that more was said than this one item. "Paanch pcs" is a second quantity, not the 5 of "Recit 5 Eraser",
// unless the item's name counts it too. "Pachaas" without "wala" may be the rate rather than the price printed
// on "Sketch Book 50/-". And a word said twice, or a second count, may be two lines.
function saysMore(index, parsed, item) {
  const { name } = inDigits(parsed);
  const times = (text, word) => tokens(text).filter((t) => t.loose === word.loose).length;
  const counted = countedIn(item.name);
  const typed = new Set(tokens(parsed.name).map((t) => t.loose));
  const said = tokens(name).filter((t) => t.num && !typed.has(t.loose)).map((t) => t.loose);
  return !hasCounts(item, secondCounts(index, String(parsed?.name ?? "")))
    || countedIn(name).some((count) => !counted.includes(count))
    || tokens(name).some((t) => times(name, t) > Math.max(1, times(item.name, t)))
    || said.some((n) => item.name.match(new RegExp(`(?<![\\d.])${n}\\s*/-`)) && !item.name.match(new RegExp(`(?<![\\d.])${n}(?![\\d.]|\\s*/-)`)));
}

export function matchLine(index, parsed) {
  const match = matchReadings(index, parsed);
  if (!match.item || !saysMore(index, parsed, match.item)) return match;
  const query = queryText(inDigits(parsed));
  const others = filterAllowed(query, findCandidates(index, query).candidates).filter((item) => item !== match.item);
  return { status: "ask", item: null, choices: [match.item, ...others].slice(0, 3) };
}

// The voice service writes "621" as words, and some names have a number word in them ("Saat Fero"), so
// both readings are tried. Picks are remembered in digits.
function matchReadings(index, parsed) {
  const digits = inDigits(parsed);
  const found = matchName(index, digits);
  if (digits.name === (parsed?.name ?? "") || index.aliases.has(aliasKey(queryText(digits)))) return found;
  const asWords = matchName(index, parsed);
  // "आठ" and "Att" sound the same, so a number is a word only for an item that spells it out as well.
  const words = tokens(parsed.name);
  const count = (toks, word) => toks.filter((t) => t.loose === word.loose).length;
  const spelled = asWords.item && words.every((word) => count(tokens(digits.name), word) === count(words, word)
    || count(index.byId.get(asWords.item.id).toks, word) >= count(words, word));
  if (found.item && (!spelled || found.item.id === asWords.item.id)) return found;
  if (spelled && !found.item) return asWords;
  const choices = [...new Set([found.item, asWords.item, ...found.choices, ...asWords.choices].filter(Boolean))].slice(0, 3);
  return { status: choices.length ? "ask" : "none", item: null, choices };
}

// Whether a word that was said is one of the catalogue's and only looks like the item's: "stick" is not "stock". A long word
// one letter off is the same one spelled in two ways: "cartridge", "cartridges".
const saysAnother = (index, said, named) => said.some((q) => index.vocab.has(q.loose)
  && !named.some((t) => sameSet(kindSet([q]), kindSet([t])) || (Math.min(q.loose.length, t.loose.length) >= 7 && editDistance(q.loose, t.loose) === 1)));

function matchName(index, parsed) {
  const query = queryText(parsed);
  if (!query) return { status: "none", item: null, choices: [] };

  const qToks = tokens(query);
  const qSet = tokenSet(qToks);
  const qKindSet = kindSet(qToks);
  if (!qSet.size) return { status: "none", item: null, choices: [] };

  const res = findCandidates(index, query);
  const candidateIds = res.candidates.map((c) => c.item.id);
  // What people picked for these words before.
  const picked = filterAllowed(query, res.candidates.filter((c) => c.alias));
  if (picked.length === 1 && bearsOut(index, parsed, picked[0])) return { status: "sure", item: picked[0], choices: [] };

  const exactKind = index.entries.filter((e) => sameSet(qKindSet, e.kinds) && !candidateConflict(query, e.item));
  const exact = exactKind.filter((e) => sameSet(qSet, tokenSet(e.toks)));

  // Items everything that was said fits just as well, when picking the wrong one would change the bill.
  const rivals = (item) => res.candidates.map((c) => c.item).filter((other) => other.id !== item.id && costs(other) !== costs(item)
    && saysOnly(qToks, index.byId.get(other.id).toks) && !candidateConflict(query, other));

  // Still here with picks means they differ or don't fit, so it asks again.
  if (!picked.length && exact.length === 1 && exactKind.length === 1 && !rivals(exact[0].item).length) {
    return { status: "sure", item: exact[0].item, choices: [] };
  }
  if (!picked.length && exactKind.length <= 1 && !res.weak && res.candidates.length) {
    const top = res.candidates[0];
    const runnerUp = res.candidates.find((c) => c.item.id !== top.item.id && !candidateConflict(query, c.item));
    const clearLead = !runnerUp || top.score - runnerUp.score >= MIN_MARGIN - 1e-9;
    const { toks } = index.byId.get(top.item.id);
    if (clearLead && saysOnly(qToks, toks) && !saysAnother(index, qToks, toks) && !candidateConflict(query, top.item) && !lookalikes(index, top.item.id, candidateIds, query).length && !rivals(top.item).length) {
      return { status: "sure", item: top.item, choices: [] };
    }
  }

  const allowed = filterAllowed(query, res.candidates);
  const strict = allowed.filter((item) => !candidateConflict(query, item));
  const pool = [...picked];
  for (const e of [...exact, ...exactKind]) if (!pool.includes(e.item)) pool.push(e.item);
  if (exact.length === 1) for (const item of rivals(exact[0].item)) if (!pool.includes(item)) pool.push(item);
  if (strict.length) {
    for (const item of strict) if (!pool.includes(item)) pool.push(item);
  } else {
    // When a printed price rules out every candidate, rank again on the name alone
    // so we suggest the right brand/kind instead of items that merely share the number.
    const fallback = parsed.printed_price != null
      ? filterAllowed(query, findCandidates(index, parsed.name).candidates)
      : [];
    const rest = [...fallback, ...allowed];
    const hasPrice = (item) => index.byId.get(item.id).toks.some((t) => t.loose === String(parsed.printed_price));
    for (const item of [...rest.filter(hasPrice), ...rest]) if (!pool.includes(item)) pool.push(item);
  }
  const choices = pool.slice(0, 3);
  if (choices.length) return { status: "ask", item: null, choices };

  return { status: "none", item: null, choices: [] };
}

const normUnit = (u) => {
  const s = String(u ?? "").trim().toLowerCase();
  if (!s) return "";
  if (s === "pc" || s === "pcs" || s === "piece" || s === "pieces") return "pcs";
  if (s === "pkt" || s === "packet") return "packet";
  return s;
};

export const unitCompatible = (spoken, itemUnit) => !spoken || (Boolean(itemUnit) && normUnit(spoken) === normUnit(itemUnit));

// The rate of a line once its item is known: the amount that was said, or else the saved one. Neither, when something was said
// that nothing accounts for. "Poore 30 rupaye" is no price of one pencil, nor is it clear what the 7 of "7 percent" does to it.
// `first` is the name of the item the line had at first: the 621 of the Pencil 621 is no price once the line is an eraser. One of
// the two names has to account for all of it. A 5 that was unclear at first stays so after a wrong pick with a 5 in its name.
// `saved_rate` is a saved one that only waits for its unit.
function rateFor(heard, spokenUnit, item, first) {
  const said = readAmount(stripFillers(heard ?? ""));
  const { amount, others } = said;
  const inPieces = (text) => text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean); // "(H)", "P.S."
  const unit = normUnit(spokenUnit ?? item.unit); // a line without a unit counts pieces, if the item is sold in them
  const isUnit = (word) => unitOf(word) === unit && (Boolean(spokenUnit) || unit === "pcs");
  // "Bhada" is freight, and only sounds like "bada".
  const isLook = (word) => describedIn(word).some((look) => look.split(" ").includes(word));
  const accountsForAll = (name) => {
    const [words, toks] = [inPieces(name), tokens(name)];
    const isOwn = (word) => words.includes(word) || isLook(word) || isUnit(word)
      || (tokens(word).length > 0 && saysOnly(tokens(word), toks, 0.85));
    // "A4" is a word, not a number.
    const left = saidOf(said, { name }).name.split(" ").filter((word) => !/^\p{L}+\d/u.test(word)).join(" ");
    return others.flatMap(inPieces).every(isOwn) && numbersIn(left).every(numberFinder(name));
  };
  const isClear = accountsForAll(item.name) || (Boolean(first) && accountsForAll(first));
  if (isClear && amount !== null) return { unit_price: amount, rate_from: "said" };
  const none = { unit_price: null, rate_from: null };
  if (!isClear || !(Number(item.sell_price) > 0) || rateUnclear(heard)) return none;
  const unit_price = Number(item.sell_price);
  return unitCompatible(spokenUnit, item.unit) ? { unit_price, rate_from: "saved" } : { ...none, saved_rate: { unit: item.unit, unit_price } };
}

export function draftLine(index, text) {
  const parsed = readLine(index, text);
  const match = matchLine(index, parsed);
  const item = match.item;
  const rate = item ? rateFor(text, parsed.unit, item) : { unit_price: parsed.rate, rate_from: parsed.rate === null ? null : "said" };
  const name = item ? item.name : displayName(parsed);
  return {
    heard: parsed.raw,
    qty: item ? saidOf(parsed, item).qty : parsed.qty,
    unit: parsed.unit ?? item?.unit ?? null,
    item_id: item?.id ?? null,
    name,
    ...rate,
    status: match.status,
    choices: match.choices,
  };
}

// The name of the first item a line had. Without an item, `name` is only what was said or typed.
export const firstName = ({ item_id, name, first_name }) => first_name ?? (item_id == null ? undefined : name);

export function chooseItem(row, item) {
  const heard = readAmount(row.heard);
  const spokenUnit = row.item_id != null && row.heard && !row.unit_edited ? heard.unit : row.unit;
  // A rate typed by a person stays. The one from the words is read again for another item.
  const isTyped = row.rate_from === "said" && (row.item_id === item.id || ![heard.rate, heard.amount].includes(row.unit_price));
  const first_name = row.item_id === item.id ? row.first_name : firstName(row);
  const rate = isTyped ? { unit_price: row.unit_price, rate_from: row.rate_from } : rateFor(row.heard, spokenUnit, item, first_name);
  return {
    heard: row.heard,
    qty: row.item_id !== item.id && row.qty === heard.qty ? saidOf(heard, item).qty : row.qty,
    unit: spokenUnit ?? item.unit ?? null,
    item_id: item.id,
    name: item.name,
    ...rate,
    status: "sure",
    choices: [],
    ...(first_name && { first_name }),
    ...(row.unit_edited && { unit_edited: true }),
  };
}
