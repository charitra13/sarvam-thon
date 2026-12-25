// Finds a short list of items one spoken or typed description could mean. Handles Devanagari,
// transliteration and local spellings by comparing rough phonetic forms; item names are never changed.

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

const seed = (w) => SEED_WORDS[w] ?? SEED_WORDS[w.normalize("NFC").replace(/़/g, "")] ?? w;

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

// Item words repeat across thousands of names, so each word is split only once.
const grams = new Map();
function bigrams(s) {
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
function similar(q, t) {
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
  .map((w) => SEED_WORDS[w] ?? SEED_WORDS[w.toLowerCase()] ?? w).map(transliterate).join(" ").toLowerCase()
  .replace(/[^a-z0-9./×-]+/g, " ").trim().split(/\s+/).filter(Boolean)
  .map((w) => /\d/.test(w) ? w.replace(/×/g, "x") : loose(w)).join(" ");
// A learnable alias must name something more specific than a bare product type or a number.
const GENERIC_ALIAS_WORDS = new Set([...Object.keys(KINDS), ...NOISE, ...PACKS].map(loose));
export const aliasLearnable = (key) => {
  const identity = key.split(" ").filter((w) => /[a-z0-9]/.test(w) && !GENERIC_ALIAS_WORDS.has(w));
  return key.length <= 200 && identity.length >= 2 && identity.some((w) => w.length >= 3 && !/\d/.test(w));
};

const BRANDS = ["doms", "natraj", "elkos", "shivalal", "apsara", "linc", "camlin", "cello", "reynolds", "pentel", "paras", "hauser", "flair"].map(loose);
const VARIANTS = ["fine", "blue", "black", "red", "gel", "fusion", "inxtra", "inxon", "signy"].map(loose);

// Hard identity evidence is independent of a model's confidence or the catalog price.
// Unknown shorthand remains weak; only explicit, recognisable distinctions cause rejection here.
export function candidateConflict(description, item) {
  const said = factsSaid(description);
  const named = factsNamed(item);
  if (said.kind && named.kind && said.kind !== named.kind) return "product kind";
  if (said.brands.some((brand) => !named.words.has(brand))) return "brand";
  if (said.variants.some((variant) => !named.words.has(variant))) return "variant";
  if (said.size && said.size !== named.size) return "size";
  if (said.packs.length && !said.packs.some((p) => named.packs.includes(p))) return "pack";
  if (said.mrp && (named.mrp === undefined || Number(said.mrp) !== Number(named.mrp))) return "printed price";
  if (said.kind === "pouch" && named.isLaminated && !said.isLaminated) return "pouch type";
  return null;
}

const packsIn = (s) => [...s.matchAll(/\b(pc|pcs|piece|pieces|pkt|packet|jar)\b/g)].map((m) => /^(?:pc|pcs|piece|pieces)$/.test(m[1]) ? "pcs" : m[1] === "packet" ? "pkt" : m[1]);
function factsIn(toks, latin) {
  return {
    kind: toks.map(kind).filter(Boolean).at(-1),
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

const kind = (t) => KINDS[t.loose] ?? KINDS[t.word];
// True when every word that was said is somewhere in the item's name.
export const saysOnly = (said, named) => said.every((q) => named.some((t) => similar(q, t) >= 0.75 || (kind(q) && kind(q) === kind(t))));
// The words of a name with product kinds made equal, so "ballpen" and "pen" compare the same.
export const kindSet = (toks) => new Set(toks.map((t) => kind(t) ?? t.loose));
const core = (toks) => new Set(toks.filter((t) => !t.num && !PACKS.has(t.word)).map((t) => kind(t) ?? t.loose));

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
  const vocab = new Map();
  for (const entry of entries) {
    entry.core = core(entry.toks);
    entry.kinds = kindSet(entry.toks);
    entry.name = entry.toks.map((t) => t.loose).join(" ");
    for (const t of entry.toks) {
      if (!vocab.has(t.loose)) vocab.set(t.loose, { at: vocab.size, tok: t, entries: new Set() });
      vocab.get(t.loose).entries.add(entry);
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
  return { entries, vocab, byPair: wordsByPair(vocab), byKinds, near: new Map(), idf, byId, aliases: aliasMap };
}

function score(index, query) {
  const scores = new Map();
  let weight = 0;
  for (const q of query) {
    let matches = index.near.get(q.loose);
    if (!matches) {
      matches = [];
      for (const { tok, entries } of maybeAlike(index, q)) {
        const s = similar(q, tok);
        if (s) matches.push({ key: tok.loose, s, entries });
      }
      index.near.set(q.loose, matches);
    }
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
