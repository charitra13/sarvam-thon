// Turns a parsed bill line into a matched catalog item or a short list of choices.
import { aliasKey, aliasLearnable, brandOf, candidateConflict, findCandidates, isBrand, kindSet, lookalikes, saysOnly, tokens } from "./catalog.js";
import { countedIn, editDistance, numbersInDigits, parseLine, quantityEnds, rateUnclear, sizesIn } from "./line.js";

const displayName = (parsed) => [String(parsed?.name ?? "").trim(), parsed?.printed_price != null ? `${parsed.printed_price}/-` : ""].filter(Boolean).join(" ");

const inDigits = (parsed) => ({ ...parsed, name: numbersInDigits(String(parsed?.name ?? "")) });

const queryText = (parsed) => (String(parsed?.name ?? "").trim() ? displayName(parsed) : "");

// "natraj 621 pencil" can't mean Natraj Picture Pencil while there is a Natraj Pencil 621: the words have a
// number this item lacks and another one of the brand has, whatever else was said. "The 621 one" is read as a
// price, and few prices are over 100, so such a number counts where it isn't the other item's price.
function numberOfAnother(index, parsed, item) {
  const said = tokens(parsed.name);
  const named = index.byId.get(item.id).toks;
  const brands = [brandOf(said), brandOf(named)].filter(Boolean);
  const isAnothers = (number, isPrice) => !named.some((t) => t.loose === number)
    && filterAllowed(parsed.name, [...(index.vocab.get(number)?.entries ?? [])]).some((other) => (
      brands.some((brand) => saysOnly([brand], index.byId.get(other.id).toks)) && !(isPrice && new RegExp(`${number}\\s*/-`).test(other.name))));
  return said.some((t) => t.num && isAnothers(t.loose)) || (parsed.printed_price >= 100 && isAnothers(String(parsed.printed_price), true));
}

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

// "8628 sketch book" is not 8,628 pieces of the 8628 Sketch Book: a number the item's own name starts with goes back to
// the name. "72 pcs" and the first number of "72 72 duster" are quantities.
function withoutOwnNumber(parsed, item) {
  const own = parseLine(item.name);
  const isOwn = own.qty !== null && own.unit === null && own.qty === parsed.qty && parsed.unit === null && parseLine(parsed.name).qty !== own.qty;
  return isOwn ? { ...parsed, qty: null, name: `${own.qty} ${parsed.name}` } : parsed;
}

// Whether the words say something else than this item's name: another price, size or brand, or a number of
// another item. Many names have no price, size or brand, and then the pick says what is meant.
function contradicts(index, parsed, item) {
  const { toks, item: { name } } = index.byId.get(item.id);
  // "12/-", "62+", "300@", "MRP 750", "RS.15"
  const prices = [...name.matchAll(/(?<![\d./])(\d+(?:\.\d+)?)\s*(?:\/-|\+(?!\d)|@)|(?:\bmrp|\brs|@)[\s.]*(\d+(?:\.\d+)?)/gi)].map(([, before, after]) => Number(before ?? after));
  if (parsed.printed_price !== null && prices.length && !prices.includes(parsed.printed_price)) return true;
  const sizes = sizesIn(name);
  if (sizesIn(parsed.name).some(([n, measure]) => sizes.some(([, m]) => m === measure) && !sizes.some(([k, m]) => m === measure && k === n))) return true;
  const said = tokens(parsed.name).filter(isBrand);
  const isOther = new Set(said.map((t) => t.loose)).size === 1 && toks.some(isBrand) && !saysOnly([said[0]], toks);
  return isOther || numberOfAnother(index, parsed, item);
}

// Whether the words, without what was picked for them before, surely mean another item.
function meansAnother(index, parsed, item) {
  const sure = matchLine({ ...index, aliases: new Map() }, parsed).item;
  return sure !== null && sure.id !== item.id;
}

// The name a person's pick is remembered under, or null when the words are too general, or mean another item.
export function rememberedName(index, { heard, item_id }) {
  const parsed = inDigits(withoutOwnNumber(readLine(index, heard), index.byId.get(item_id).item));
  const key = aliasKey(queryText(parsed));
  const item = { id: item_id };
  return aliasLearnable(key) && !contradicts(index, parsed, item) && !meansAnother(index, parsed, item) ? key : null;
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
// on "Sketch Book 50/-". And a word said twice may be two lines.
function saysMore(parsed, item) {
  const { name } = inDigits(parsed);
  const times = (text, word) => tokens(text).filter((t) => t.loose === word.loose).length;
  const counted = countedIn(item.name);
  const typed = new Set(tokens(parsed.name).map((t) => t.loose));
  const said = tokens(name).filter((t) => t.num && !typed.has(t.loose)).map((t) => t.loose);
  return countedIn(name).some((count) => !counted.includes(count))
    || tokens(name).some((t) => times(name, t) > Math.max(1, times(item.name, t)))
    || said.some((n) => item.name.match(new RegExp(`(?<![\\d.])${n}\\s*/-`)) && !item.name.match(new RegExp(`(?<![\\d.])${n}(?![\\d.]|\\s*/-)`)));
}

export function matchLine(index, parsed) {
  const match = matchReadings(index, parsed);
  if (!match.item || !saysMore(parsed, match.item)) return match;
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
  // What people picked for these words before. Many names lack the printed price, size or pack that was
  // said, so only another brand, another kind of product or another item's number overrules them.
  const picked = filterAllowed(query, res.candidates.filter((c) => c.alias));
  const [settled, ...others] = res.candidates.filter((c) => c.alias && !contradicts(index, parsed, c.item)).map((c) => c.item);
  if (picked.includes(settled) && !others.length && !meansAnother(index, parsed, settled)) return { status: "sure", item: settled, choices: [] };

  const exactKind = index.entries.filter((e) => sameSet(qKindSet, e.kinds) && !candidateConflict(query, e.item));
  const exact = exactKind.filter((e) => sameSet(qSet, tokenSet(e.toks)));

  // Items everything that was said fits just as well, when picking the wrong one would change the bill.
  const rivals = (item) => res.candidates.map((c) => c.item).filter((other) => other.id !== item.id && costs(other) !== costs(item)
    && saysOnly(qToks, index.byId.get(other.id).toks) && !candidateConflict(query, other));

  // Still here with picks means they differ, so it asks again.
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

function resolveRate(spokenRate, spokenUnit, item, heard) {
  if (spokenRate != null) return { unit_price: spokenRate, rate_from: "said" };
  if (item && Number(item.sell_price) > 0 && unitCompatible(spokenUnit, item.unit) && !rateUnclear(heard)) {
    return { unit_price: Number(item.sell_price), rate_from: "saved" };
  }
  return { unit_price: null, rate_from: null };
}

export function draftLine(index, text) {
  const parsed = readLine(index, text);
  const match = matchLine(index, parsed);
  const item = match.item;
  const { unit_price, rate_from } = resolveRate(parsed.rate, parsed.unit, item, text);
  const name = item ? item.name : displayName(parsed);
  return {
    heard: parsed.raw,
    qty: item ? withoutOwnNumber(parsed, item).qty : parsed.qty,
    unit: parsed.unit ?? item?.unit ?? null,
    item_id: item?.id ?? null,
    name,
    unit_price,
    rate_from,
    status: match.status,
    choices: match.choices,
  };
}

export function chooseItem(row, item) {
  const heard = parseLine(row.heard);
  const spokenUnit = row.item_id != null && row.heard && !row.unit_edited ? heard.unit : row.unit;
  const spokenRate = row.rate_from === "said" ? row.unit_price : null;
  const { unit_price, rate_from } = resolveRate(spokenRate, spokenUnit, item, row.heard);
  return {
    heard: row.heard,
    qty: row.item_id !== item.id && row.qty === heard.qty ? withoutOwnNumber(heard, item).qty : row.qty,
    unit: spokenUnit ?? item.unit ?? null,
    item_id: item.id,
    name: item.name,
    unit_price,
    rate_from,
    status: "sure",
    choices: [],
    ...(row.unit_edited && { unit_edited: true }),
  };
}
