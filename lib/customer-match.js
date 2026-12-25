// Finds the customer a spoken name means. Only a whole name picks one; anything less gives choices.
import { aliasKey, similar, transliterate } from "./catalog.js";
import { editDistance, parseLine } from "./line.js";

// Words many shops share, with spellings the rules below don't join. They count, but never decide.
const SHARED = {
  book: "buk बुक books बुक्स", depot: "depo dipo डिपो डीपो", store: "stores stor स्टोर स्टोर्स", shop: "शॉप",
  stationers: "stationer stationery stationary stationars स्टेशनर्स स्टेशनर स्टेशनरी", mart: "मार्ट",
  traders: "trader tradars ट्रेडर्स ट्रेडर", general: "genral जनरल", agency: "agencies एजेंसी एजेंसीज",
  enterprises: "enterprise एंटरप्राइजेज एंटरप्राइज इंटरप्राइजेज", centre: "center सेंटर", house: "हाउस", paper: "पेपर",
  sons: "संस सन्स", brothers: "bros ब्रदर्स", company: "co कंपनी", pustak: "पुस्तक", bhandar: "भंडार", kendra: "केंद्र",
  school: "स्कूल", public: "पब्लिक", college: "collage कॉलेज", inter: "इंटर", academy: "एकेडमी अकादमी", vidyalaya: "विद्यालय",
  vidya: "विद्या", mandir: "मंदिर", shri: "shree sri श्री", new: "nyu न्यू",
};
// English words in shop names that Hindi script spells by sound.
const OTHER = { national: "नेशनल", student: "students स्टूडेंट स्टूडेंट्स", corner: "कॉर्नर", stall: "स्टॉल", modern: "मॉडर्न", golden: "गोल्डन", sector: "सेक्टर", maa: "ma मां माँ" };
const DROPPED = new Set(["and", "end", "एंड", "एण्ड", "aur", "और", "messrs", "मैसर्स", "मेसर्स", "pvt", "ltd", "private", "limited", "प्राइवेट", "लिमिटेड"].map(aliasKey));
const SPELLINGS = new Map(Object.entries({ ...SHARED, ...OTHER })
  .flatMap(([word, others]) => [word, ...others.split(" ")].map((other) => [aliasKey(other), word])));
// "डिपो" and "dipo" are "depot". Undefined for a word that is not one of these.
export const shopWord = (word) => SPELLINGS.get(aliasKey(word));
const LETTERS = "e bi si di i ef ji ech ai je ke el em en o pi kyu ar es ti yu vi dablyu eks vai jed".split(" ");
const letter = (ch) => LETTERS[ch.toLowerCase().charCodeAt(0) - 97];
// "ए" as "a" and "एक्स" as "x", or the word itself when it is no letter.
export const asLetter = (word) => (LETTERS.includes(transliterate(word)) ? String.fromCharCode(97 + LETTERS.indexOf(transliterate(word))) : word);

// Joins spellings of one name ("Verma" and "वर्मा", "Agarwal" and "अग्रवाल") but not two names: only
// a short "a" may come and go, so Kamal, Komal and Kamla are three people.
const fold = (word) => word.replace(/n(?=[bp])/g, "m").replace(/er(?![aeiou])/g, "ar").replace(/ei$/, "e")
  .replace(/[ao]u/g, "O").replace(/ai/g, "E").replace(/(?<=.)a(?=.)/g, "");
// Folds sounds that are easily heard as each other: "Gupta" as "गुत्ता", "Verma" as "बर्मा", "Goyal" as "कोयल".
const HEARD_AS = { b: "v", p: "v", g: "k", d: "t", j: "c", m: "n", E: "e", O: "o" };
const sound = (folded) => folded.replace(/[pbfkgcj](?=[td])/g, "").replace(/[bpgdjmEO]/g, (ch) => HEARD_AS[ch]).replace(/(.)\1+/g, "$1");

// "Geta" and "Zeta" fold to the same letters, so where a "g" comes before e or i is kept apart.
const hardG = (word) => transliterate(word).toLowerCase().replace(/ee/g, "i").replace(/g(?=[ei])/g, "G").replace(/[^G]+/g, "-");

function readName(text) {
  return String(text ?? "").normalize("NFC")
    .replace(/(^|\s)m\s?\/\s?s\b/gi, " ")
    .replace(/ज्ञ/g, "ग्य")
    .replace(/(्[णरयव])(?![\u0900-\u097f])/g, "$1ा") // "कृष्ण" is said and written "Krishna"
    .replace(/(^|\s)(shri|shree|sri|श्री)(?=[a-z\u0900-\u097f]{2})/gi, "$1$2 ")
    .split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
    .flatMap((word) => (/^[a-z]$|^[b-df-hj-np-tv-z]{2,3}$/i.test(word) && !SPELLINGS.has(aliasKey(word)) ? [...word].map(letter) : [word]))
    .filter((word) => !DROPPED.has(aliasKey(word)))
    .map((word) => {
      const known = SPELLINGS.get(aliasKey(word));
      const loose = aliasKey(known ?? word) || word; // another script: kept, so it is never skipped
      return { word, sound: transliterate(word).toLowerCase(), loose, fold: fold(loose), hard: known ? "" : hardG(word), skel: (loose[0] + loose.slice(1).replace(/[aeiou]/g, "")).replace(/(.)\1+/g, "$1"), num: /\d/.test(loose), shared: Object.hasOwn(SHARED, known ?? "") };
    });
}

// The whole list is compared again on every redraw while a customer is asked about. Forgotten with the list.
const read = new WeakMap();
function readCustomer(customer) {
  if (!read.has(customer)) read.set(customer, { named: readName(customer.name), place: readName(customer.address) });
  return read.get(customer);
}

const value = (w) => (w.num ? Number(w.loose) : parseLine(w.word).qty);
const same = (a, b) => (a.fold === b.fold && a.hard === b.hard) || (a.num !== b.num && value(a) !== null && value(a) === value(b));
// One sound apart anywhere, but not in names so short that they only rhyme.
const slip = (a, b) => !a.num && !b.num && Math.max(a.loose.length, b.loose.length) >= 4 && editDistance(a.fold, b.fold) === 1;
// How alike two words are, 0..1. From 0.85 they could be one word heard differently.
function alike(a, b) {
  if (same(a, b)) return 1;
  if (a.hard !== b.hard) return Math.min(0.6, similar(a, b));
  if (!a.num && !b.num && sound(a.fold) === sound(b.fold)) return 0.85;
  return Math.max(similar(a, b), slip(a, b) ? 0.6 : 0);
}
const near = (a, b) => alike(a, b) >= 0.85;
const covers = (words, others, test) => words.every((w) => others.some((o) => test(w, o)));
// Word for word: "K.S. Traders" and "S.S. Traders" are not "S.K. Traders". After the name only the town may follow.
const isName = (said, named, place) => {
  let from = 0;
  return said.length >= named.length && said.every((w, i) => {
    if (i < named.length) return same(w, named[i]);
    from = place.findIndex((o, at) => at >= from && same(w, o)) + 1;
    return from > 0;
  });
};

// "AK" and "एके" as the letters they are, where the other name has those: "A.K.", "ए के".
function spell(words, others) {
  const sounds = others.map((o) => o.sound);
  if (sounds.filter((s) => LETTERS.includes(s)).length < 2) return words;
  return words.flatMap((w) => {
    const sound = /^[a-z]{2,4}$/i.test(w.word) ? [...w.word].map(letter).join("") : w.sound;
    for (const [at] of sounds.entries()) for (const n of [2, 3, 4]) {
      const run = sounds.slice(at, at + n);
      if (run.length === n && run.join("") === sound && run.every((s) => LETTERS.includes(s))) return others.slice(at, at + n);
    }
    return [w];
  });
}

// Initials said as one word are offered and never filled in, because "Om" is a name and "O.M." another.
function compare(said, customer) {
  const { named, place } = readCustomer(customer);
  if (!named.length) return { whole: false, level: 0, score: 0 };
  const asSaid = rank(said, named, place);
  if (asSaid.whole) return asSaid;
  const spelled = [spell(said, named), spell(named, said)];
  if (spelled[0] === said && spelled[1] === named) return asSaid;
  const asLetters = rank(...spelled, place);
  return asLetters.level > asSaid.level ? { ...asLetters, whole: false } : asSaid;
}

function rank(said, named, place) {
  const join = (words) => fold(words.map((w) => w.loose).join(""));
  // "Gyandeep School" is "Gyan Deep School". Only for different lengths: joined, Kamla is Kamal.
  const whole = isName(said, named, place)
    || (said.length !== named.length && join(said) === join(named));
  // How much of what was said is in the name, then how much of the name was said.
  const best = (w, others) => Math.max(0, ...others.map((o) => alike(w, o)));
  const share = (words, others) => words.reduce((sum, w) => sum + best(w, others) * (w.shared ? 1 : 3), 0) / words.reduce((sum, w) => sum + (w.shared ? 1 : 3), 0);
  const telling = (words) => words.filter((w) => !w.shared);
  const closest = Math.max(0, ...telling(said).map((q) => best(q, telling(named))));
  // 3: every word said belongs to this customer. 2: a telling word does. 1: one only looks like it.
  const level = whole || (closest > 0 && covers(said, [...named, ...place], near)) ? 3 : closest >= 0.85 ? 2 : closest > 0 ? 1 : 0;
  return { whole, level, score: share(said, [...named, ...place]) + share(named, said) / 4 };
}

// The words said after this customer's name and town: the first one that isn't theirs, and all after it. Each of theirs counts
// once, and the first word is always the name's.
export function wordsAfter(customer, name) {
  if (compare(readName(name), customer).whole) return "";
  const { named, place } = readCustomer(customer);
  const theirs = [...named, ...place];
  const isTheirs = (said) => {
    const at = theirs.findIndex((own) => near(said, own));
    if (at >= 0) theirs.splice(at, 1);
    return at >= 0;
  };
  const words = name.trim().split(/\s+/);
  const end = words.findIndex((word, i) => !spell(readName(word), named).every(isTheirs) && i > 0);
  return end < 0 ? "" : words.slice(end).join(" ");
}

export function matchCustomer(customers, name) {
  const said = readName(name);
  if (!said.length) return { customer: null, choices: [] };
  const found = customers.map((customer) => ({ customer, ...compare(said, customer) }));
  const top = Math.max(0, ...found.map((f) => f.level));
  const likely = top ? found.filter((f) => f.level === top).sort((a, b) => b.score - a.score) : [];
  // A name said word for word is that customer, unless the words sound like another one's, or like the start of it.
  // "Kamal" is easily heard for "Komal", one vowel for another, but not for "Kamla".
  const spelled = (words) => words.map((w) => w.word.toLowerCase()).join(" ");
  const exact = likely.filter((f) => spelled(readCustomer(f.customer).named) === spelled(said));
  const soundsLike = ({ customer }) => {
    let from = 0;
    const { named } = readCustomer(customer);
    return said.every((w) => (from = named.findIndex((o, at) => at >= from && (same(w, o) || (!w.num && !o.num && (sound(w.fold) === sound(o.fold) || (w.loose.length === o.loose.length && w.skel === o.skel && editDistance(w.loose, o.loose) === 1))))) + 1) > 0);
  };
  if (exact.length === 1 && !likely.some((f) => f !== exact[0] && soundsLike(f))) return { customer: exact[0].customer, choices: [] };
  if (likely.length === 1 && likely[0].whole) return { customer: likely[0].customer, choices: [] };
  return { customer: null, choices: likely.slice(0, 3).map((f) => f.customer) };
}
