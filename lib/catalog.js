// Finds a short list of items one spoken or typed description could mean. Handles Devanagari,
// transliteration and local spellings by comparing rough phonetic forms; item names are never changed.

import { editDistance } from "./line.js";

const CONSONANTS = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n", त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "f", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "sh",
  ष: "sh", स: "s", ह: "h", ळ: "l", क़: "k", ख़: "kh", ग़: "g", ज़: "z", ड़: "r", ढ़: "rh", फ़: "f",
};
const VOWELS = { अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o", ऍ: "e" };
const SIGNS = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e", "ं": "n", "ः": "h", "ँ": "", "्": "", "़": "" };

// Seed spellings for common shop words. These are heuristics, not shop-confirmed mappings.
const SEED_WORDS = {
  पेसिल: "pencil", पेंसिल: "pencil", पेन्सिल: "pencil", पैंसिल: "pencil", पेन्सल: "pencil", पेंसल: "pencil",
  कॉपी: "copy", कापी: "copy", काॅपी: "copy", कोपी: "copy", रबर: "rubber", रबड़: "rubber", बैंड: "band", बॉल: "ball", इरेजर: "eraser", इरेज़र: "eraser",
  कटर: "sharpner", शार्पनर: "sharpner", शापनर: "sharpner", गोंद: "glue", कागज: "paper", "कागज़": "paper",
  लिफाफा: "envelope", लिफाफे: "envelope", रजिस्टर: "register", रंग: "colour", कलर: "colour", चॉक: "chalk", चाक: "chalk",
  स्याही: "ink", बॉलपेन: "ballpen", डोम: "doms", लकी: "lucky", पीस: "pcs", पैकेट: "pkt", पाउच: "pouch",
  bp: "ballpen", ream: "rim", nataraj: "natraj", sharpener: "sharpner", cutter: "sharpner", color: "colour", reg: "register",
  pencils: "pencil", pens: "pen", erasers: "eraser", sharpeners: "sharpner", pouches: "pouch", copies: "copy", notebooks: "copy", registers: "register", bands: "band", balls: "ball",
};
// Words that say how a thing is counted, not what it is.
const NOISE = new Set(["pis", "pees", "piece", "pieces", "pc", "pcs", "pkt", "packet", "nos", "no", "rs", "mrp", "new", "the", "of", "and", "ms"]);
// Product-type words: they matter for telling a pencil from an eraser, not for telling two pens apart.
const KINDS = { pen: "pen", ballpen: "pen", ballpoint: "pen", pencil: "pencil", eraser: "eraser", rubber: "rubber", sharpner: "sharpner", copy: "copy", notebook: "copy", pouch: "pouch", rim: "paper", paper: "paper", register: "register", refill: "refill", ink: "ink", glue: "glue", chalk: "chalk", envelope: "envelope" };
const PACKS = new Set(["pc", "pcs", "pkt", "packet", "box", "jar", "set", "card", "scheme", "scheem", "under", "new", "rs", "mrp"]);

export function transliterate(text) {
  const written = String(text ?? "");
  if (/^[\x00-\x7f]*$/.test(written)) return written; // most item names have nothing to change
  const chars = [...written.normalize("NFC")];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i];
    if (chars[i + 1] === "़" && CONSONANTS[ch + "़"]) ch += chars[++i];
    if (CONSONANTS[ch]) {
      out += CONSONANTS[ch];
      const next = chars[i + 1];
      // Inherent "a" only inside a word: "पेन" is "pen", not "pena".
      if (next && (CONSONANTS[next] || next === "ं" || next === "ः")) out += "a";
    } else if (VOWELS[ch]) out += VOWELS[ch];
    else if (ch in SIGNS) out += SIGNS[ch];
    else if (/[०-९]/.test(ch)) out += ch.charCodeAt(0) - 0x966;
    else out += ch;
  }
  return out;
}

// Loose spelling: soft c/g, aspirates and doubled letters folded. "Natraj" = "nataraj" = "नटराज".
function loose(word) {
  return word.toLowerCase()
    .replace(/chh|ch/g, "C").replace(/c(?=[eiy])/g, "s").replace(/ck|c/g, "k").replace(/C/g, "c")
    .replace(/g(?=[ei])/g, "j").replace(/ph/g, "f").replace(/([kgtdbjs])h/g, "$1")
    .replace(/x/g, "ks").replace(/q/g, "k").replace(/z/g, "j").replace(/w/g, "v").replace(/y/g, "i")
    .replace(/aa/g, "a").replace(/ee/g, "i").replace(/oo/g, "u").replace(/(.)\1+/g, "$1");
}
// Consonant skeleton: vowels after the first letter dropped, so "pensil" ≈ "pencil".
const skeleton = (l) => (l[0] + l.slice(1).replace(/[aeiou]/g, "")).replace(/(.)\1+/g, "$1");

// Undefined for "constructor", which every object has.
const own = (table, word) => (Object.hasOwn(table, word) ? table[word] : undefined);
const seed = (w) => own(SEED_WORDS, w) ?? own(SEED_WORDS, w.normalize("NFC").replace(/़/g, "")) ?? w;

// Item names share their words, so each word is worked out once. Every word said comes through here too, so it starts again at a limit.
const MAX_WORDS = 10_000;
const known = new Map();
function token(w) {
  if (known.size > MAX_WORDS) known.clear();
  if (!known.has(w)) known.set(w, /\d/.test(w) ? { word: w, loose: w, skel: w, num: true } : { word: w, loose: loose(w), skel: skeleton(loose(w)), num: false });
  return known.get(w);
}

// Splits a name or description into comparable tokens. Numbers stay exact ("25/-" → "25").
export function tokens(text) {
  const words = String(text ?? "").split(/\s+/).map(seed).map(transliterate).join(" ")
    .toLowerCase().split(/[^a-z0-9]+/).map(seed)
    .filter((w) => w && !NOISE.has(w) && (/\d/.test(w) || w.length >= 2));
  // "rubber" means eraser in stationery unless paired with band/ball (e.g. "rubber band").
  const keepRubber = words.some((w) => /^bands?$|^balls?$/.test(w));
  return words.map((w) => token(!keepRubber && w === "rubber" ? "eraser" : w));
}

// Item words repeat across thousands of names, so each word is split only once. Every word said comes through
// here too, so it starts again before it holds much more than the catalog's words.
const MAX_GRAMS = 10_000;
const grams = new Map();
function bigrams(s) {
  if (grams.size > MAX_GRAMS) grams.clear();
  if (!grams.has(s)) grams.set(s, new Set(Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2))));
  return grams.get(s);
}
function dice(a, b) {
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a);
  const B = bigrams(b);
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return (2 * n) / (A.size + B.size);
}
// How alike two tokens are, 0..1. Numbers only match exactly.
export function similar(q, t) {
  if (q.num || t.num) return q.loose === t.loose ? 1 : 0;
  if (q.loose === t.loose) return 1;
  if (q.skel.length >= 3 && q.skel === t.skel) return 0.85;
  const s = Math.max(dice(q.loose, t.loose), q.skel.length >= 3 && t.skel.length >= 3 ? dice(q.skel, t.skel) * 0.9 : 0);
  // A short prefix is a real abbreviation only when it is long enough: "dom" → "doms".
  const prefix = q.loose.length >= 3 && t.loose.startsWith(q.loose) ? 0.75 : 0;
  // Different words never count as the same one: "racer" and "eraser" share every letter pair.
  const best = Math.min(0.8, Math.max(s, prefix));
  return best >= 0.6 ? best : 0;
}

// Normalised key for a description, used for shop-confirmed aliases.
export const aliasKey = (text) => String(text ?? "").normalize("NFC").split(/\s+/)
  .map((w) => own(SEED_WORDS, w) ?? own(SEED_WORDS, w.toLowerCase()) ?? w).map(transliterate)
  .map((w) => own(SEED_WORDS, w) ?? w).join(" ").toLowerCase() // "नटराज" is only now "nataraj"
  .replace(/[^a-z0-9./×-]+/g, " ").trim().split(/\s+/).filter(Boolean)
  .map((w) => /\d/.test(w) ? w.replace(/×/g, "x") : loose(w)).join(" ");
// A learnable alias must name something more specific than a bare product type or a number.
const GENERIC_ALIAS_WORDS = new Set([...Object.keys(KINDS), ...NOISE, ...PACKS].map(loose));
export const aliasLearnable = (key) => {
  const identity = key.split(" ").filter((w) => /[a-z0-9]/.test(w) && !GENERIC_ALIAS_WORDS.has(w));
  return key.length <= 200 && identity.length >= 2 && identity.some((w) => w.length >= 3 && !/\d/.test(w));
};

const BRANDS = ["doms", "natraj", "elkos", "shivalal", "apsara", "linc", "camlin", "cello", "reynolds", "pentel", "paras", "hauser", "flair"].map(loose);
// Brands that only tell two items in one clip apart. As above, they would rule items out.
const MORE_BRANDS = ["sangam", "unomax", "chawla", "premier", "luxor", "montex", "kangaro", "rorito", "classmate", "fevicol", "ganpati", "goldex"].map(loose);
const VARIANTS = ["fine", "blue", "black", "red", "gel", "fusion", "inxtra", "inxon", "signy"].map(loose);

// Hard identity evidence is independent of a model's confidence or the catalog price.
// Unknown shorthand remains weak; only explicit, recognisable distinctions cause rejection here.
export function candidateConflict(description, item) {
  const said = factsSaid(description);
  const named = factsNamed(item);
  if (said.kinds.length && named.kinds.length && !said.kinds.some((k) => named.kinds.includes(k))) return "product kind";
  if (said.brands.some((brand) => !named.words.has(brand))) return "brand";
  if (said.variants.some((variant) => !named.words.has(variant))) return "variant";
  if (said.size && said.size !== named.size) return "size";
  if (said.packs.length && !said.packs.some((p) => named.packs.includes(p))) return "pack";
  if (said.mrp && (named.mrp === undefined || Number(said.mrp) !== Number(named.mrp))) return "printed price";
  if (said.kinds[0] === "pouch" && named.isLaminated && !said.isLaminated) return "pouch type";
  return null;
}

const packsIn = (s) => [...s.matchAll(/\b(pc|pcs|piece|pieces|pkt|packet|jar)\b/g)].map((m) => /^(?:pc|pcs|piece|pieces)$/.test(m[1]) ? "pcs" : m[1] === "packet" ? "pkt" : m[1]);
function factsIn(toks, latin) {
  return {
    kinds: productKinds(toks),
    words: new Set(toks.map((t) => t.loose)),
    size: latin.match(/\b\d+\s*[x×]\s*\d+\b/i)?.[0].replace(/\s|×/g, (m) => m === "×" ? "x" : ""),
    packs: packsIn(latin),
    mrp: latin.match(/\b(\d+(?:\.\d+)?)\s*\/-/)?.[1] ?? latin.match(/\bmrp\s*(\d+(?:\.\d+)?)/)?.[1],
    isLaminated: /laminat/.test(latin),
  };
}

// One line is checked against hundreds of items, and every line against the same items, so each is read only once.
let lastSaid = null;
function factsSaid(description) {
  if (lastSaid?.description !== description) {
    const latin = String(description).split(/\s+/).map((word) => seed(word) === word ? seed(word.toLowerCase()) : seed(word)).map(transliterate).join(" ").toLowerCase();
    const facts = factsIn(tokens(description), latin);
    lastSaid = { ...facts, description, brands: BRANDS.filter((w) => facts.words.has(w)), variants: VARIANTS.filter((w) => facts.words.has(w)) };
  }
  return lastSaid;
}
const itemFacts = new WeakMap();
function factsNamed(item) {
  if (!itemFacts.has(item)) {
    const facts = factsIn(tokens(item.name), transliterate(item.name).toLowerCase());
    itemFacts.set(item, { ...facts, packs: [...packsIn(String(item.unit).toLowerCase()), ...facts.packs] });
  }
  return itemFacts.get(item);
}

// The last kind named is the product: a "pencil sharpner" is a sharpner. A pouch or paper after another kind can
// be only the packing or the material, so "Ballpen Pouch" may also be a ballpen.
function productKinds(toks) {
  const kinds = toks.map(kind).filter(Boolean).reverse();
  return kinds.slice(0, ["pouch", "paper"].includes(kinds[0]) ? 2 : 1);
}
const kind = (t) => own(KINDS, t.loose) ?? own(KINDS, t.word);
// Every word for a product, also those that are no kind above, because kinds decide what an item may match.
const PRODUCTS = tokens(`${Object.keys(KINDS).join(" ")} marker scale file folder tape duster stapler staple pin clip punch brush crayon crayons scissors kainchi geometry compass
  slate diary ladger ledger gum stick board canvas cartridge calculator highlighter cover chart globe bag book books map sticker
  पेन पेंसिल रबर कॉपी नोटबुक पाउच रिम पेपर रजिस्टर रिफिल इंक ग्लू चॉक लिफाफा मार्कर स्केल फाइल फोल्डर टेप डस्टर स्टेपलर पिन क्लिप पंच ब्रश कैंची स्लेट डायरी गम स्टिक बोर्ड कवर चार्ट बैग किताब`);
// Whether a word names a product. One that the catalogue has itself is never read as another: "stock" is no "stick".
export const isProduct = (index, word) => PRODUCTS.some((t) => t.loose === word.loose || (!index.vocab.has(word.loose) && similar(word, t) >= 0.85));
// True when every word that was said is somewhere in the item's name.
export const saysOnly = (said, named, least = 0.75) => said.every((q) => named.some((t) => similar(q, t) >= least || (kind(q) && kind(q) === kind(t))));
// The words of a name with product kinds made equal, so "ballpen" and "pen" compare the same.
export const kindSet = (toks) => new Set(toks.map((t) => kind(t) ?? t.loose));
const core = (toks) => new Set(toks.filter((t) => !t.num && !PACKS.has(t.word)).map((t) => kind(t) ?? t.loose));

// The voice service writes "rate" as "रेब" or "rep". Whether a word is that: one letter away from "rate" or "रेट", and neither a
// colour nor an item's word. `buildIndex` notes those of its items, because a row is also read where there is no index.
const itemWords = new Set();
export function isHeardRate(word) {
  const said = transliterate(word).toLowerCase();
  return said[0] === "r" && said !== "red" && !itemWords.has(skeleton(loose(said))) && ["rate", "ret"].some((rate) => editDistance(said, rate) <= 1);
}

// The catalogue's words that have each pair of letters. Two different words are alike only when they share one, so a word is
// compared with some of the others and not with all of them.
const pairsIn = ({ loose, skel, num }) => (num ? [] : [...bigrams(loose), ...bigrams(skel)]);
function wordsByPair(vocab) {
  const byPair = new Map();
  for (const word of vocab.values()) for (const pair of pairsIn(word.tok)) {
    if (!byPair.has(pair)) byPair.set(pair, []);
    byPair.get(pair).push(word);
  }
  return byPair;
}
function maybeAlike(index, q) {
  const words = new Set(index.vocab.has(q.loose) ? [index.vocab.get(q.loose)] : []);
  for (const pair of pairsIn(q)) for (const word of index.byPair.get(pair) ?? []) words.add(word);
  return [...words].sort((a, b) => a.at - b.at);
}

// Names with the same words, in any order, have the same key.
const setKey = (words) => [...words].sort().join(" ");
export const sameKinds = (index, kinds) => index.byKinds.get(setKey(kinds)) ?? [];

export function buildIndex(items, aliases = []) {
  const entries = items.map((item) => ({ item, toks: tokens(item.name) }));
  itemWords.clear(); // an item may have another name by now
  for (const { name } of items) for (const word of String(name).split(/[^\p{L}\p{M}]+/u)) if (isHeardRate(word)) itemWords.add(skeleton(loose(transliterate(word))));
  const vocab = new Map();
  const byKind = new Map();
  for (const entry of entries) {
    entry.core = core(entry.toks);
    entry.kinds = kindSet(entry.toks);
    entry.name = entry.toks.map((t) => t.loose).join(" ");
    for (const t of entry.toks) {
      if (!vocab.has(t.loose)) vocab.set(t.loose, { at: vocab.size, tok: t, entries: new Set() });
      vocab.get(t.loose).entries.add(entry);
      const k = kind(t);
      if (k) {
        if (!byKind.has(k)) byKind.set(k, new Set());
        byKind.get(k).add(entry);
      }
    }
  }
  const idf = new Map([...vocab].map(([k, v]) => [k, Math.log(1 + entries.length / v.entries.size)]));
  const byKinds = new Map();
  for (const entry of entries) {
    entry.words = [...new Set(entry.toks.map((t) => t.loose))];
    entry.weight = entry.toks.reduce((s, t) => s + idf.get(t.loose), 0);
    const key = setKey(entry.kinds);
    if (!byKinds.has(key)) byKinds.set(key, []);
    byKinds.get(key).push(entry);
  }
  const byId = new Map(entries.map((e) => [e.item.id, e]));
  const aliasMap = new Map();
  for (const { alias, item_id } of aliases) {
    if (typeof alias !== "string" || !aliasLearnable(alias) || !byId.has(item_id)) continue;
    if (!aliasMap.has(alias)) aliasMap.set(alias, new Set());
    aliasMap.get(alias).add(item_id);
  }
  return { entries, vocab, byPair: wordsByPair(vocab), byKind, byKinds, near: new Map(), having: new Map(), wholes: new Set(entries.map((e) => e.name)), idf, byId, aliases: aliasMap };
}

// The list as if nobody had picked anything yet.
export const withoutPicks = (index) => ({ ...index, aliases: new Map() });

const MAX_NEAR = 1000; // words said, with the item words they sound like

// The catalogue's words that sound like this one.
function nearest(index, q) {
  let matches = index.near.get(q.loose);
  if (!matches) {
    matches = [];
    for (const { tok, entries } of maybeAlike(index, q)) {
      const s = similar(q, tok);
      if (s) matches.push({ key: tok.loose, s, entries });
    }
    if (index.near.size > MAX_NEAR) index.near.clear();
    index.near.set(q.loose, matches);
  }
  return matches;
}
export const isKnownWord = (index, word) => nearest(index, word).some(({ s }) => s >= 0.85);

function score(index, query) {
  const scores = new Map();
  let weight = 0;
  for (const q of query) {
    const matches = nearest(index, q);
    // The word itself sets the weight when the catalog has it. Otherwise a rare lookalike
    // ("encyclopedia") would beat a common exact word ("pencil").
    const same = matches.find((m) => m.key === q.loose);
    const w = same ? index.idf.get(same.key) : matches.length ? Math.max(...matches.map((m) => index.idf.get(m.key))) : 3;
    weight += w;
    const best = new Map();
    for (const m of matches) {
      const v = m.s * Math.min(w, index.idf.get(m.key));
      for (const e of m.entries) if (v > (best.get(e) ?? 0)) best.set(e, v);
    }
    for (const [e, v] of best) {
      const row = scores.get(e) ?? { q: 0, hit: new Set(), sure: false };
      row.q += Math.min(v, w);
      for (const m of matches) if (m.entries.has(e)) { row.hit.add(m.key); row.sure ||= m.s >= 0.85 && !q.num && q.loose.length >= 3; }
      scores.set(e, row);
    }
  }
  return [...scores].map(([e, { q, hit, sure }]) => {
    const covered = e.words.filter((k) => hit.has(k)).reduce((s, k) => s + index.idf.get(k), 0);
    return { entry: e, sure, score: 0.7 * (q / weight) + 0.3 * (covered / e.weight) };
  }).sort((a, b) => b.score - a.score || a.entry.name.length - b.entry.name.length);
}

// The items whose names have this word, or another word for the same kind of product.
function itemsHaving(index, word) {
  if (index.having.size > MAX_NEAR) index.having.clear();
  if (!index.having.has(word.word)) {
    const items = new Set(index.byKind.get(kind(word)));
    for (const { tok, entries } of maybeAlike(index, word)) if (similar(word, tok) >= 0.75) for (const entry of entries) items.add(entry);
    index.having.set(word.word, items);
  }
  return index.having.get(word.word);
}

// "Rubber eraser" and "pen pen" name one thing once.
const withoutEchoes = (toks) => toks.filter((t, i) => i === 0 || !kind(t) || kind(t) !== kind(toks[i - 1]));

const isBrand = (t) => BRANDS.includes(t.loose) || MORE_BRANDS.includes(t.loose);

// Whether words are an item by themselves: a kind of product, a brand and something else, a whole name, or the
// start of one. One word and a number, "नं. 2", start too many.
function isThing(index, toks) {
  const [first, ...others] = toks.map((word) => itemsHaving(index, word));
  const named = [...(first ?? [])].filter((entry) => others.every((items) => items.has(entry)));
  const words = toks.filter((t) => !t.num);
  const firstWord = (list) => list.find((t) => !t.num) ?? list[0]; // "8646 Sketch Book" starts with "sketch" too
  if (toks.some(kind) || (toks.length > 1 && words.some(isBrand))) return named.length > 0;
  return named.some((entry) => (entry.toks.length === toks.length && toks.every((q) => entry.toks.some((t) => similar(q, t) >= 0.85)))
    || (words.length > 1 && saysOnly([firstWord(toks)], [firstWord(entry.toks)])));
}
export const namesItem = (index, name) => isThing(index, withoutEchoes(tokens(name)));

// Whether an item's name starts with these two words, the first a number: "72 duster", "four flap".
export function startsWithCode(index, name) {
  const [code, word] = tokens(name);
  if (!word) return false;
  for (const { toks } of index.vocab.get(code.loose)?.entries ?? []) {
    if (toks[0]?.loose === code.loose && toks[1] && saysOnly([word], [toks[1]])) return true;
  }
  return false;
}

// Which of these words an item's name has. Each word of the name answers one that was said.
function wordsIn(entry, toks) {
  const free = [...entry.toks];
  const hits = new Set();
  for (const [i, word] of toks.entries()) {
    const at = [1, 0.85, 0.75].map((least) => free.findIndex((t) => similar(word, t) >= least)).find((at) => at >= 0) ?? free.findIndex((t) => saysOnly([word], [t]));
    if (at < 0) continue;
    free.splice(at, 1);
    hits.add(i);
  }
  return hits;
}

// Whether one item's name has every one of these words.
function isExplained(index, toks, fits = () => true) {
  const [first, ...others] = toks.map((word) => itemsHaving(index, word));
  return [...(first ?? [])].some((entry) => others.every((items) => items.has(entry)) && fits(entry.item) && wordsIn(entry, toks).size === toks.length);
}

// Whether this is an item's name as it is written: "Ballpen 5" is not "BALLPEN 5/-", nor "Register 5" "Register No 5".
const wholeKeys = new WeakMap();
export function isWholeName(index, name) {
  if (!wholeKeys.has(index.entries)) wholeKeys.set(index.entries, new Set(index.entries.map(({ item }) => aliasKey(item.name))));
  return wholeKeys.get(index.entries).has(aliasKey(name));
}

// Whether a description can be one item: some item has every word in it that any item has. Without such an item it
// still can, as long as it has no number, no two brands or kinds, and is not two items by themselves.
export function isOneItem(index, { name, price = null }, fits = () => true) {
  const toks = withoutEchoes(tokens(name)).filter((t) => !VARIANTS.includes(t.loose));
  const isKnown = (t) => itemsHaving(index, t).size > 0;
  // A quantity, unlike "045", "16x26" or "12mm".
  const isCount = (t) => /^[1-9]\d*$/.test(t.loose);
  // In "hevekol 10 natraj pencil" the 10 comes after a word of no item, and is not from Natraj Half Size 10.
  const isApart = (t, i) => isCount(t) && [toks.slice(0, i), toks.slice(i + 1)].some((side) => side.length && !side.some(isKnown));
  // A word next to a whole name, "glue | tape 300/-", or before a brand, "cashbook | Premier white board", is enough.
  const isWhole = (list) => [list, [...list, { loose: String(price) }]].some((all) => all.length > 1 && index.wholes.has(all.map((t) => t.loose).join(" ")));
  // "Camlin sketch | pen" is one: a kind of product alone goes with the words next to it.
  const isKind = (list) => list.length === 1 && kind(list[0]);
  const areTwo = (left, right) => (!isKind(left) && !isKind(right) && isThing(index, right) && (isThing(index, left) || (left.length === 1 && isKnown(left[0]) && isBrand(right[0]))))
    || [[left, right], [right, left]].some(([whole, other]) => isWhole(whole) && other.every(isKnown) && !other.every(isBrand));
  const known = toks.filter(isKnown);
  if (!toks.some(isApart) && known.length && isExplained(index, known, fits)) return true;
  const several = (is) => new Set(toks.map(is).filter(Boolean)).size > 1;
  return !toks.some(isCount) && !several(kind) && !several((t) => isBrand(t) && t.loose) && !toks.some((_, at) => at > 0 && areTwo(toks.slice(0, at), toks.slice(at)));
}

export const hasEveryWord = (index, name, fits) => isExplained(index, tokens(name), fits);

// Also as it sounds, "क्लासमेट".
export const isLikeBrand = (t, brands = [...BRANDS, ...MORE_BRANDS]) => brands.some((brand) => similar(t, { loose: brand, skel: skeleton(brand) }) >= 0.85);
export const hasBrand = (name) => tokens(name).some((t) => isLikeBrand(t, BRANDS));
// Whether a word names a thing somebody can order: a product, or a brand.
export const isNamed = (index, word) => !word.num && (isProduct(index, word) || isLikeBrand(word));

// Whether a description says which product, and not only a pack, a count or the end of a name.
export const namesProduct = (index, name) => tokens(name).some((t) => kind(t) || isBrand(t)) || (tokens(name).some((t) => !PACKS.has(t.word)) && namesItem(index, name));

const LIMIT = 8;
const MAX = 12;
const MIN_SCORE = 0.3;
const WEAK_SCORE = 0.5;

// Up to 8 best items, plus same-name and same-line variants (pack sizes, units) of the top three,
// capped at 12, so a pcs/pkt or jar/pcs choice is never hidden from review.
export function findCandidates(index, description) {
  const query = tokens(description);
  const alias = index.aliases.get(aliasKey(description));
  if (!query.length && !alias) return { candidates: [], alias: null, weak: true };
  const ranked = query.length ? score(index, query) : [];
  const allowed = ranked.filter((r) => {
    if (r.score < MIN_SCORE) return false;
    const conflict = candidateConflict(description, r.entry.item);
    return conflict !== "brand" && conflict !== "product kind";
  });
  const top = allowed.slice(0, LIMIT);
  for (const lead of top.slice(0, 3)) {
    for (const r of allowed) {
      if (top.length >= MAX) break;
      if (!top.includes(r) && sameCore(r.entry, lead.entry)) top.push(r);
    }
  }
  if (alias) {
    for (const id of alias) {
      const entry = index.byId.get(id);
      const at = top.findIndex((r) => r.entry === entry);
      if (at >= 0) top.splice(at, 1);
      top.unshift({ entry, score: 1, alias: true });
    }
  }
  return {
    candidates: top.slice(0, MAX).map((r) => ({ item: r.entry.item, score: Math.round(r.score * 100) / 100, alias: Boolean(r.alias) })),
    alias: alias?.size === 1 ? [...alias][0] : null,
    // Weak: low score, or not one word said clearly names a word of the best item.
    weak: !top.length || alias?.size > 1 || (!top[0].alias && (top[0].score < WEAK_SCORE || !top[0].sure || query.length < 2 || query.every((t) => t.num || kind(t) || BRANDS.includes(t.loose)))),
  };
}

function sameCore(a, b) {
  return a.core.size === b.core.size && [...a.core].every((w) => b.core.has(w));
}

// Other candidates the chosen item could be confused with: everything said about the chosen
// item fits the other one too (same name, pcs/pkt/jar packs, or "Natraj 621" for pencil vs sharpener),
// unless a size or price number tells them apart.
export function lookalikes(index, chosenId, candidateIds, description) {
  const chosen = index.byId.get(chosenId);
  if (!chosen) return [];
  const query = tokens(description);
  const said = (w) => query.some((t) => (kind(t) ?? t.loose) === w || similar(t, { loose: w, skel: skeleton(w) }) >= 0.85);
  const numbers = new Set(query.filter((t) => t.num).map((t) => t.loose));
  const nums = (e) => e.toks.filter((t) => t.num && numbers.has(t.loose)).length;
  const spoken = [...chosen.core].filter(said);
  return candidateIds.filter((id) => id !== chosenId).filter((id) => {
    const other = index.byId.get(id);
    if (!other) return false;
    if (candidateConflict(description, other.item)) return false;
    if (other.name === chosen.name) return true;
    return spoken.every((w) => other.core.has(w)) && nums(other) >= nums(chosen);
  });
}
