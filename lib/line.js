// Parses one spoken or typed wholesale bill line into structured fields.
import { isHeardRate } from "./catalog.js";

// Hindi letters without the dot below, which is typed, spoken and written either way: "दर्ज़न", "दर्जन".
const plain = (s) => s.normalize("NFC").replace(/\u093c/g, "");
// Every text is read through `splitWords` or, for a clip, `wordsOf` in `lib/spoken.js`. After those there are no Hindi digits.
export const toAsciiDigits = (s) => s.replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x966));

const WORDS = {};
const put = (val, ...keys) => { for (const k of keys) WORDS[plain(k)] = val; };

put(0, "0", "शून्य", "सिफर", "shunya", "zero");
put(1, "एक", "ek", "one");
put(2, "दो", "do", "two");
put(3, "तीन", "teen", "three");
put(4, "चार", "char", "chaar", "four");
put(5, "पांच", "पाँच", "paanch", "panch", "five");
put(6, "छह", "छः", "छे", "छै", "chhah", "chhe", "che", "six");
put(7, "सात", "saat", "seven");
put(8, "आठ", "aath", "ath", "eight");
put(9, "नौ", "nau", "nine");
put(10, "दस", "das", "ten", "dus");
put(11, "ग्यारह", "ग्यारा", "gyarah", "gyaarah", "eleven");
put(12, "बारह", "बारा", "barah", "baarah", "twelve");
put(13, "तेरह", "तेरा", "terah", "thirteen");
put(14, "चौदह", "चौदा", "chaudah", "fourteen");
put(15, "पंद्रह", "पन्द्रह", "पंद्रा", "pandrah", "fifteen");
put(16, "सोलह", "सोला", "solah", "sixteen");
put(17, "सत्रह", "सत्रा", "satrah", "seventeen");
put(18, "अठारह", "अठारा", "atharah", "athaarah", "eighteen");
put(19, "उन्नीस", "उनीस", "unnis", "unnees", "nineteen");
put(20, "बीस", "bees", "bis", "twenty");
put(21, "इक्कीस", "ikkis", "ikkees");
put(22, "बाईस", "bais", "baees", "bayis", "baais");
put(23, "तेईस", "teis", "teees");
put(24, "चौबीस", "chaubis", "chaubees");
put(25, "पच्चीस", "पचीस", "pachis", "pachchis", "pachchees");
put(26, "छब्बीस", "छबीस", "chhabbis", "chhabis", "chhabbees");
put(27, "सत्ताईस", "sattais", "sattaees");
put(28, "अट्ठाईस", "atthais", "atthaees", "athais");
put(29, "उनतीस", "untis", "untees");
put(30, "तीस", "tis", "tees", "thirty");
put(31, "इकतीस", "iktis", "iktees");
put(32, "बत्तीस", "battis", "battees");
put(33, "तैंतीस", "तेंतीस", "taintis", "taintees", "taitis");
put(34, "चौंतीस", "chauntis", "chauntees", "chautis");
put(35, "पैंतीस", "paintis", "paintees", "paitis");
put(36, "छत्तीस", "chhattis", "chhattees");
put(37, "सैंतीस", "saintis", "saintees", "saitis");
put(38, "अड़तीस", "अडतीस", "adtis", "adtees", "artis");
put(39, "उनतालीस", "untalis", "untalees", "unchalis");
put(40, "चालीस", "chalis", "chaalis", "chaalees", "forty");
put(41, "इकतालीस", "iktalis", "iktalees");
put(42, "बयालीस", "बियालीस", "bayalis", "bayalees", "biyaalis");
put(43, "तैंतालीस", "taintalis", "taintalees", "taitalis");
put(44, "चौवालीस", "चवालीस", "chauwalis", "chawalis", "chawaalis");
put(45, "पैंतालीस", "पैंतालिस", "paintalis", "paintalees", "paitalis");
put(46, "छियालीस", "chhiyalis", "chhiyalees");
put(47, "सैंतालीस", "saintalis", "saintalees", "saitalis");
put(48, "अड़तालीस", "अडतालीस", "adtalis", "adtalees", "artalis");
put(49, "उनचास", "unchas", "unchaas");
put(50, "पचास", "pachas", "pachaas", "fifty");
put(51, "इक्यावन", "इकावन", "ikyavan", "ikyawan", "ikavan");
put(52, "बावन", "bavan", "bawan", "baawan");
put(53, "तिरेपन", "तिरपन", "tirepan", "tirpan", "trepan");
put(54, "चौवन", "chauvan", "chauwan", "chawan");
put(55, "पचपन", "pachpan");
put(56, "छप्पन", "chhappan");
put(57, "सत्तावन", "sattavan", "sattawan");
put(58, "अट्ठावन", "atthavan", "atthawan");
put(59, "उनसठ", "unsath");
put(60, "साठ", "saath", "sixty");
put(61, "इकसठ", "iksath");
put(62, "बासठ", "basath", "baasath");
put(63, "तिरसठ", "तिरेसठ", "tirsath", "tiresath");
put(64, "चौंसठ", "chaunsath", "chausath");
put(65, "पैंसठ", "painsath", "paisath");
put(66, "छियासठ", "chhiyasath");
put(67, "सड़सठ", "सडसठ", "sadsath", "sarsath");
put(68, "अड़सठ", "अडसठ", "adsath", "arsath");
put(69, "उनहत्तर", "unhattar");
put(70, "सत्तर", "सतर", "sattar", "seventy");
put(71, "इकहत्तर", "ikhattar");
put(72, "बहत्तर", "bahattar");
put(73, "तिहत्तर", "tihattar");
put(74, "चौहत्तर", "chauhattar");
put(75, "पचहत्तर", "pachhattar", "pichattar");
put(76, "छिहत्तर", "chhihattar");
put(77, "सतहत्तर", "sathattar", "satattar");
put(78, "अठहत्तर", "athhattar", "athattar");
put(79, "उनासी", "उन्यासी", "unasi", "unaasi", "unyasi");
put(80, "अस्सी", "असी", "assi", "eighty");
put(81, "इक्यासी", "इकासी", "ikyasi", "ikyaasi", "ikasi");
put(82, "बयासी", "बियासी", "bayasi", "bayaasi");
put(83, "तिरासी", "tirasi", "tiraasi");
put(84, "चौरासी", "chaurasi", "chauraasi");
put(85, "पचासी", "पिचासी", "pachasi", "pachaasi", "pichasi");
put(86, "छियासी", "chhiyasi", "chhiyaasi");
put(87, "सत्तासी", "sattasi", "sattaasi");
put(88, "अट्ठासी", "atthasi", "atthaasi");
put(89, "नवासी", "navasi", "navaasi", "nawasi");
put(90, "नब्बे", "नबे", "nabbe", "ninety", "navve");
put(91, "इक्यानवे", "इकानवे", "इक्यानबे", "ikyanve", "ikyaanve", "ikyanbe");
put(92, "बानवे", "बयानवे", "बानबे", "banve", "baanve", "bayanve", "banbe", "banave");
put(93, "तिरानवे", "तिरानबे", "tiranve", "tiraanve", "tiranbe");
put(94, "चौरानवे", "चौरानबे", "chauranve", "chauraanve", "chauranbe");
put(95, "पचानवे", "पिचानवे", "पचानबे", "pachanve", "pachaanve", "pichanve", "pachanbe");
put(96, "छियानवे", "छियानबे", "chhiyanve", "chhiyaanve", "chhiyanbe");
put(97, "सत्तानवे", "सत्तानबे", "sattanve", "sattaanve", "sattanbe");
put(98, "अट्ठानवे", "अट्ठानबे", "atthanve", "atthaanve", "atthanbe");
put(99, "निन्यानवे", "निन्यानबे", "ninyanve", "ninyaanve", "ninyanbe", "ninanve");

const SCALES = {};
const putScale = (val, ...keys) => { for (const k of keys) SCALES[plain(k)] = val; };
putScale(100, "सौ", "sau", "hundred");
putScale(1000, "हजार", "हज़ार", "hazaar", "hazar", "hajar", "thousand");
putScale(100000, "लाख", "lakh", "lac");

const STANDALONE_FRAC = { aadha: 0.5, adha: 0.5, आधा: 0.5, आधे: 0.5, half: 0.5, dedh: 1.5, डेढ: 1.5, dhai: 2.5, ढाई: 2.5 };
const PREFIX_FRAC = { sava: 0.25, sawa: 0.25, सवा: 0.25, saade: 0.5, sade: 0.5, saadhe: 0.5, sadhe: 0.5, साढे: 0.5, paune: -0.25, pauna: -0.25, पौने: -0.25, पौना: -0.25 };
const EN_TENS = new Set(["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]);
const EN_ONES = new Set(["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]);

const EN_WORDS = new Set([
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
  "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
]);
const EN_SCALES = new Set(["hundred", "thousand"]);
// Skip spellings that are ambiguous in Hinglish or collide with common English/stationery words.
const AMBIGUOUS = new Set(["sath", "sat", "tera", "pan", "so", "tin", "no", "asi", "star", "pcs", "chai"]);

// Of those, the ones that are probably a number when they follow "sau", as in "do sau tera".
const UNSURE_NUMBERS = new Set(["sath", "sat", "tera", "tin", "asi"]);

const foldNum = (w) => w.toLowerCase()
  .replace(/w/g, "v")
  .replace(/ph/g, "f")
  .replace(/z/g, "j")
  .replace(/chh/g, "ch")
  // Keep "th" intact so "saat" (7) and "saath" (60) stay distinct; keep "ch" distinct from "c".
  .replace(/([kgdbj])h/g, "$1")
  .replace(/([ae])y(?=[ie])/g, "$1")
  .replace(/ai/g, "e")
  .replace(/au/g, "o")
  .replace(/av(?=d)/g, "o")
  .replace(/eee/g, "ei")
  .replace(/ee/g, "i")
  .replace(/oo/g, "u")
  .replace(/aa/g, "a")
  .replace(/([aeiou])h$/g, "$1")
  .replace(/(.)\1+/g, "$1");

const dropInnerA = (f) => (f.length >= 6 ? f.replace(/(?<=[^aeiou])a(?=[^aeiou])/g, "") : f);

function buildFolded(fn) {
  const map = new Map();
  const clashes = new Set();
  for (const [k, v] of Object.entries(WORDS)) {
    if (!/^[a-z]+$/.test(k) || AMBIGUOUS.has(k)) continue;
    const f = fn(k);
    if (map.has(f) && map.get(f) !== v) clashes.add(f);
    else map.set(f, v);
  }
  for (const c of clashes) map.delete(c);
  return map;
}

const FOLDED_WORDS = buildFolded(foldNum);
const FOLDED_LOOSE = buildFolded((w) => dropInnerA(foldNum(w)));
const HINDI_FOLD_KEYS = [...new Set(
  Object.keys(WORDS).filter((k) => /^[a-z]+$/.test(k) && !EN_WORDS.has(k) && !AMBIGUOUS.has(k)).map(foldNum).filter((f) => f.length >= 4),
)];

export function editDistance(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const next = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? diag : 1 + Math.min(prev[j], prev[j - 1], diag);
      diag = next;
    }
  }
  return prev[b.length];
}

function closeToHindiNumber(word) {
  const low = norm(word);
  if (UNSURE_NUMBERS.has(low)) return true;
  if (!/^[a-z]+$/.test(low) || AMBIGUOUS.has(low)) return false;
  const f = foldNum(low);
  if (f.length < 4) return false;
  return HINDI_FOLD_KEYS.some((k) => {
    if (k[0] !== f[0]) return false;
    const minLen = Math.min(k.length, f.length);
    const maxD = minLen >= 7 ? 2 : minLen >= 5 ? 1 : 0;
    return maxD > 0 && Math.abs(k.length - f.length) <= maxD && editDistance(f, k) <= maxD;
  });
}

const norm = (w) => plain(toAsciiDigits(w)).toLowerCase();

function lookupWordNumber(k) {
  if (Object.hasOwn(WORDS, k)) return WORDS[k];
  if (!/^[a-z]+$/.test(k) || AMBIGUOUS.has(k)) return null;
  const f = foldNum(k);
  if (FOLDED_WORDS.has(f)) return FOLDED_WORDS.get(f);
  const fl = dropInnerA(f);
  if (fl.length >= 4 && FOLDED_LOOSE.has(fl)) return FOLDED_LOOSE.get(fl);
  return null;
}

// 1,250 and 1,25,000 are numbers. "2,50" could be 2.50 or 250, so it is not one to trust.
const GROUPED = /^(?:\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/;
const digits = (text) => (GROUPED.test(text) ? Number(text.replace(/,/g, "")) : null);

function atom(word) {
  const k = norm(word);
  if (/^0,?\d/.test(k)) return null; // an item code such as "Reynolds 045"
  if (digits(k) !== null) return { val: digits(k), digit: true, key: k };
  const val = lookupWordNumber(k);
  if (val !== null) return { val, digit: false, key: k };
  return null;
}

function scaleOf(word) {
  const k = norm(word);
  if (Object.hasOwn(SCALES, k)) return SCALES[k];
  if (/^[a-z]+$/.test(k)) {
    const f = foldNum(k);
    if (Object.hasOwn(SCALES, f)) return SCALES[f];
  }
  return null;
}

// Reads a number starting at words[i]. Returns { value, end } or null. `more` when number words follow that don't
// belong to it: "dedh sau pachaas" could be 200, or 150 of something.
function readNumber(words, i) {
  if (i >= words.length) return null;
  const start = i;
  let total = 0;
  let cur = null;
  let k0 = norm(words[i]);
  let isFraction = false;

  if (Object.hasOwn(PREFIX_FRAC, k0)) {
    const delta = PREFIX_FRAC[k0];
    const next = i + 1 < words.length ? scaleOf(words[i + 1]) : null;
    if (next !== null) {
      isFraction = true;
      cur = (1 + delta) * next;
      i += 2;
      total += cur;
      cur = null;
    } else if (i + 1 < words.length && atom(words[i + 1])) {
      isFraction = true;
      cur = atom(words[i + 1]).val + delta;
      i += 2;
    } else if (delta !== 0.5) {
      // "sava" = 1.25 and "paune" = 0.75 stand alone; bare "saade" needs a following number.
      return { value: 1 + delta, end: i + 1 };
    } else {
      return null;
    }
  } else if (Object.hasOwn(STANDALONE_FRAC, k0)) {
    isFraction = true;
    cur = STANDALONE_FRAC[k0];
    i += 1;
  } else {
    const a = atom(words[i]);
    if (a) {
      cur = a.val;
      i += 1;
      // English compound tens: "fifty five"
      if (!a.digit && EN_TENS.has(a.key) && i < words.length) {
        const b = atom(words[i]);
        if (b && !b.digit && EN_ONES.has(b.key)) {
          cur += b.val;
          i += 1;
        }
      }
      // Digit numbers don't swallow following non-scale words.
      if (a.digit && (i >= words.length || scaleOf(words[i]) === null)) {
        return { value: cur, end: i };
      }
    } else if (![100, 1000].includes(scaleOf(words[i]))) {
      return null; // "lac" on its own is also a material: "Lac Stick"
    }
  }

  let lastScale = 0;
  let lastEnglish = false;
  while (i < words.length) {
    const scale = scaleOf(words[i]);
    if (scale !== null) {
      if (cur >= 100) return { value: null, uncertain: true, end: start }; // "100 sau", "100 Lac Stick"
      // Nobody says "das sau" for 1,000: Das is a surname, or 10 was corrected to 100.
      if (scale === 100 && cur >= 10 && cur % 10 === 0) return { value: null, uncertain: true, end: start };
      // "sau do sau" is somebody correcting themselves, not 300.
      if (lastScale && scale >= lastScale) return { value: null, uncertain: true, end: start };
      lastEnglish = EN_SCALES.has(norm(words[i]));
      lastScale = scale;
      total += (cur ?? 1) * scale;
      cur = null;
      i += 1;
    } else if (cur === null && total > 0) {
      if (lastEnglish && norm(words[i]) === "and" && atom(words[i + 1] ?? "")) i += 1; // "one hundred and five"
      const a = atom(words[i]);
      if (!a) {
        if (closeToHindiNumber(words[i])) return { value: null, uncertain: true, end: start };
        break;
      }
      // Nobody counts "sau four": the English word starts an item name such as "Four Flap File".
      if (!lastEnglish && EN_WORDS.has(a.key)) return { value: null, uncertain: true, end: start };
      if (a.digit && (i + 1 >= words.length || scaleOf(words[i + 1]) === null)) {
        // "sau 621 natraj" names an item; "sau 25 natraj" could be 125, so ask.
        if (a.val >= lastScale || !Number.isInteger(a.val)) break;
        return { value: null, uncertain: true, end: start };
      }
      if (isFraction) return { value: total, end: i, more: true };
      cur = a.val;
      i += 1;
      if (!a.digit && EN_TENS.has(a.key) && i < words.length) {
        const b = atom(words[i]);
        if (b && !b.digit && EN_ONES.has(b.key)) {
          cur += b.val;
          i += 1;
        }
      }
    } else {
      break;
    }
  }

  if (i === start) return null;
  const value = Math.round((total + (cur ?? 0)) * 100) / 100;
  return { value, end: i };
}

const UNITS = {};
const putUnit = (canon, ...keys) => { for (const k of keys) UNITS[plain(k)] = canon; };
putUnit("pcs", "pc", "pcs", "piece", "pieces", "pees", "pis", "nag", "पीस", "नग", "अदद");
putUnit("packet", "pkt", "pkts", "packet", "packets", "pack", "पैकेट", "पाकेट", "पैक");
putUnit("box", "box", "boxes", "dabba", "dabbe", "dibba", "डिब्बा", "डिब्बे", "डब्बा", "बॉक्स", "बाक्स");
putUnit("jar", "jar", "jars", "जार");
putUnit("set", "set", "sets", "सेट");
putUnit("roll", "roll", "rolls", "रोल");
putUnit("bundle", "bundle", "bundles", "bandal", "gaddi", "बंडल", "गड्डी");

const COUNT_UNITS = {};
const putCount = (mult, ...keys) => { for (const k of keys) COUNT_UNITS[plain(k)] = mult; };
putCount(12, "darjan", "darzan", "dozen", "doz", "dz", "दर्जन", "दरजन");
putCount(144, "gross", "gros", "ग्रॉस", "ग्रोस");

// A number right before one of these is a size, "200 page copy", and not a quantity. "10 inch tape" is ten tapes.
// Metres stay apart from mm: a tape has both, its length and its width.
const MEASURES = new Map([
  ["gsm जीएसएम"], ["gm gram ग्राम"], ["kg केजी kilo किलो kilogram किलोग्राम", "gm", 1000], ["ml एमएल"], ["ltr litre liter लीटर", "ml", 1000], ["mm एमएम"], ["cm सेमी", "mm", 10], ["mtr meter metre मीटर"], ["inch inches इंच"], ["page पेज pg"], ["quire क्वायर"],
].flatMap(([words, measure, times = 1]) => plain(words).split(" ").map((word, _, [first]) => [word, { measure: measure ?? first, times }])));
const measureOf = (word) => MEASURES.get(norm(word)) ?? MEASURES.get(norm(word).replace(/(?:s|्स|ेस)$/, "")); // "grams", "ग्राम्स"
export const isMeasure = (word) => measureOf(word) !== undefined;
const isSize = (words, i) => isMeasure(words[i] ?? "") && !/^(?:(?:inch|inches|इंच) (?:tape|टेप)|(?:pages?|पेज) (?:marker|मार्कर))/.test(norm(words.slice(i, i + 2).join(" ")));

const isUnit = (word) => Object.hasOwn(UNITS, word) || Object.hasOwn(COUNT_UNITS, word);

// What else a price can be for. No quantity is counted in these.
const PRICED = new Set(["saikda", "sekda", "sainkda", "सैकड़ा", "सैंकड़ा", "carton", "peti", "कार्टन", "पेटी", "pair", "jodi", "joda", "जोड़ी", "जोड़ा", "dasta", "दस्ता", "rim", "ream", "रिम", "tube", "ट्यूब", "tin", "टिन", "bottle", "बोतल", "card", "कार्ड", "tray", "ट्रे", "strip", "स्ट्रिप"].map(plain));
export const unitOf = (word) => UNITS[word] ?? (Object.hasOwn(COUNT_UNITS, word) || PRICED.has(word) ? word : measureOf(word)?.measure);

// Always read straight after a number, where "bala" is "wala" misheard.
const WALA = new Set(["wala", "wali", "wale", "waala", "vala", "वाला", "वाली", "वाले", "bala", "bali", "bale", "बाला", "बाली", "बाले"].map(plain));
// Everyday spellings differ in the vowels: "rupaye", "rupiya", "रूपए".
const spelled = (pattern) => ({ has: (word) => pattern.test(word) });
const RUPAYE = spelled(/^(?:rs\.?|r(?:u|oo)p[aeiy]+s?|रु|र[ुू]प[\u093e-\u094cयएइ]+)$/);
const PAISE = spelled(/^(?:pai?s[aey]+|pes[ae]|पैस[\u093e-\u094c])$/);
const TOTAL = spelled(/^(?:total|kul+|sab(?:k[aei])?|mila(?:ke|kar)?|टोटल|कुल|सब(?:का|के|की)?|मिला(?:के|कर)?)$/);
const EACH = /^(?:per|prati|har|ek|each|प्रति|हर|एक)$/;
const LINK = /^(?:k[aei]|kar|per|prati|har|ek|each|का|के|की|कर|पर|प्रति|हर|एक)$/; // "30 rupaye ka packet"
const POINT = spelled(/^(?:point|प[ॉा]इ[ंन]्?ट|dashamlav|दशमलव)$/);
const RATE_PREFIX = new Set(["rate", "@", "₹", "rs", "rs.", "रु", "रेट"].map(plain));

const toQty = (n) => (Number.isInteger(n) && n > 0 && n <= 2147483647 ? n : null);
function toMoney(n) {
  const paise = Math.round(n * 100);
  return n > 0 && n <= 99999999.99 && Math.abs(n * 100 - paise) < 1e-4 ? paise / 100 : null;
}

function findNumberEndingAt(words, endIdx) {
  for (let i = 0; i < endIdx; i++) {
    if (i > 0 && scaleOf(words[i]) !== null && isNumber(words[i - 1])) continue; // inside "dhai sau"
    const n = readNumber(words, i);
    if (n && !n.uncertain && n.end === endIdx) return { value: n.value, start: i };
  }
  return null;
}

// The paise after an amount in rupees. When they can't be read, `end` says where the amount stops, if only numbers are in it.
function readTrailingPaise(words, idx) {
  const at = words.findIndex((word, i) => i >= idx && PAISE.has(norm(word)));
  if (at < 0) return null;
  const n = at > idx ? readNumber(words, idx) : null;
  if (n && !n.uncertain && n.end === at) return { value: n.value, end: at + 1 };
  return { uncertain: true, end: words.slice(idx, at).every((word) => /^\d/.test(norm(word)) || isNumber(word)) ? at + 1 : undefined };
}

function readRateTail(words, idx) {
  if (idx + 2 < words.length) {
    const a = norm(words[idx]);
    const b = norm(words[idx + 1]);
    const c = norm(words[idx + 2]);
    if ((a === "ke" && (b === "rate" || b === "hisaab" || b === "hisab") && c === "se")
      || (a === "के" && (b === "रेट" || b === "हिसाब") && c === "से")) {
      return idx + 3;
    }
  }
  return idx;
}

const CURRENCY = new Set(["₹", "rs", "rs.", "रु"]);
const withoutCurrency = (word) => norm(word).replace(/^(?:₹|rs\.?)(?=\d)/, "");

// The amount that ends at words[end], such as "5", "rs.5", "5 rupaye" or "2 rupaye 50 paise", in rupees.
function amountEndingAt(words, end) {
  const isPaise = PAISE.has(norm(words[end - 1] ?? ""));
  const n = findNumberEndingAt(words, isPaise || RUPAYE.has(norm(words[end - 1] ?? "")) ? end - 1 : end);
  if (!n) {
    const attached = digits(withoutCurrency(words[end - 1] ?? ""));
    return attached === null ? null : { value: attached, start: end - 1 };
  }
  if (!isPaise) return n;
  // "2 rupaye", "rs.2" or "rs 2", but not the 10 of "10 50 paise wala".
  const [before, last] = [amountEndingAt(words, n.start), norm(words[n.start - 1] ?? "")];
  const isRupees = before && (RUPAYE.has(last) || /^(?:₹|rs|रु)/.test(last) || CURRENCY.has(norm(words[before.start - 1] ?? "")));
  return { value: (isRupees ? before.value : 0) + n.value / 100, start: (isRupees ? before : n).start };
}

function extractPrintedPrice(words) {
  for (let i = 0; i < words.length; i++) {
    const marked = withoutCurrency(words[i]).match(/^(\d+(?:\.\d+)?)\/-$/);
    const n = marked ? { value: Number(marked[1]), start: i } : WALA.has(norm(words[i])) ? amountEndingAt(words, i) : null;
    if (n && toMoney(n.value) !== null) {
      const from = CURRENCY.has(norm(words[n.start - 1] ?? "")) ? n.start - 1 : n.start;
      return { price: toMoney(n.value), words: [...words.slice(0, from), ...words.slice(i + 1)] };
    }
  }
  return { price: null, words };
}

// Where a rate was said: its number in rupees, or null when there is a marker but no number to trust.
// `whole` when paise or "ke hisaab se" closed it, `after` when the marker came after the number.
function findRate(words) {
  const unclear = { rate: null };
  for (let i = 0; i < words.length; i++) {
    const w = norm(words[i]);
    // "rate ₹40" has two markers for one number.
    const from = i > 0 && RATE_PREFIX.has(norm(words[i - 1])) ? i - 1 : i;
    const upTo = (rate, start, end, more) => ({ rate, from: start, end: readRateTail(words, end), whole: readRateTail(words, end) > end, ...more });
    const attached = /^\d/.test(w) ? null : digits(w.replace(/^(?:₹|@|rs\.?)(?=\d)/, "")); // "rs.2", "@2"
    // "rs" can stand before or after its number: "rs 5", "5 rs", "2 rs 50 paise".
    const before = RUPAYE.has(w) && i > 0 ? findNumberEndingAt(words, i) : null;
    if (before?.start === 0 && RATE_PREFIX.has(w)) {
      const after = readNumber(words, i + 1);
      const unit = norm(words[after?.end] ?? "");
      const isQuantity = isUnit(unit) || (before.value < 100 && after?.value >= 100); // "5 rs 10 pcs pen", "5 rs 100 pen"
      if (after && !PAISE.has(unit) && !isQuantity) return unclear; // "100 rs 5 pen"
    }
    if (attached !== null || RATE_PREFIX.has(w) || before) {
      const known = attached ?? before?.value;
      const n = known === undefined ? readNumber(words, i + 1) : { value: known, end: i + 1 };
      if (n?.uncertain) return unclear;
      if (n) {
        const start = before ? before.start : from;
        const isMarked = /^(?:₹|rs|रु)/.test(w);
        // "Rate 50 paise", and "₹50 paise" for it. "₹2 paise" lost what was said between them.
        if (!before && PAISE.has(norm(words[n.end] ?? ""))) return isMarked && ![25, 50, 75].includes(n.value) ? { rate: null, from: start, end: n.end + 1 } : upTo(n.value / 100, start, n.end + 1, { whole: true });
        const end = !before && RUPAYE.has(norm(words[n.end] ?? "")) ? n.end + 1 : n.end;
        const p = readTrailingPaise(words, end);
        // "2.50 rs 50 paise", "2 rupaye 150 paise", and "rate do pachaas paise", which has no word for the rupees.
        const isRupees = before || end > n.end || isMarked;
        if (p?.uncertain || (p && !(isRupees && Number.isInteger(n.value) && p.value < 100))) return { rate: null, from: start, end: p.end };
        if (p) return upTo(n.value + p.value / 100, start, p.end, { whole: true });
        return upTo(n.value, start, end, before && { after: before.value });
      }
    }
    if (PAISE.has(w) && i > 0) {
      const n = findNumberEndingAt(words, i);
      if (n) return upTo(n.value / 100, n.start, i + 1, { whole: true, after: n.value });
    }
    if (readRateTail(words, i) > i && i > 0) {
      const n = findNumberEndingAt(words, i);
      if (n) return upTo(n.value, n.start, i, { after: n.value });
    }
  }
  return null;
}

// "Rate do pachaas" and "do pachaas rupaye" are 2.50 to the person who says them, and 2 or 50 to a reader
// who takes one number. Gives the place the amount starts, or null when no other number touches it.
function otherHalf(words, { rate, from, end, whole, after }) {
  const next = whole ? null : readNumber(words, words[end] === STOP ? end + 1 : end);
  const unit = norm(words[next?.end] ?? "");
  if (next?.end === end + 1 && EACH.test(norm(words[end]))) return null; // "3 rupaye ek"
  // "Rate 5, 100 pcs" is clear, and "rate 5 100 pen" too, when the rate was said before everything else.
  if (next && !isUnit(unit) && (from > 0 || (rate < 100 && !(next.value >= 100)))) return from;
  const rupees = after >= 10 && after < 100 ? findNumberEndingAt(words, from) : null;
  return rupees && rupees.value < 100 ? rupees.start : null;
}

// The unit that stands beside an amount, "30 rupaye packet", "30 ka darjan" or "packet ka rate 30", with the words it takes
// and its own place. "Each" for "3 rupaye each" and "ek ka 3 rupaye": one of whatever is counted.
// "Box", "jar", "set" and "roll" before an amount are more often the item's own, so there they need the "ka". After it, or with
// a "ka", the unit `isPrice`: the price is for that, whatever the item is called.
function unitBeside(words, { from, end }) {
  let [next, last] = [end, from - 1];
  while (LINK.test(norm(words[next] ?? ""))) next += 1;
  while (last > 0 && LINK.test(norm(words[last]))) last -= 1;
  const [after, before] = [next, last].map((at) => norm(words[at] ?? ""));
  if (unitOf(after)) return { unit: unitOf(after), at: next, from: end, end: next + 1, isPrice: true };
  if (next > end && isNumber(words[next] ?? "")) return { unit: "several", from: end, end, isPrice: true }; // "30 rupaye ke chaar"
  const isLinked = last < from - 1;
  const isMarked = /^(?:rate|रेट)$/.test(norm(words[from]));
  const isClear = isLinked || (!isMarked && (["pcs", "packet", "bundle"].includes(unitOf(before)) || Object.hasOwn(COUNT_UNITS, before)));
  if (unitOf(before) && isClear) return { unit: unitOf(before), isPrice: isLinked, at: last, from: last > 1 && EACH.test(norm(words[last - 1])) ? last - 1 : last, end: from };
  // "Ek" alone before the amount is a number, "Part 1".
  const isOne = from - last === 2 && /^(?:ek|एक)$/.test(norm(words[last + 1]));
  // After "each" comes something else than this price: "3 rupaye each marker".
  const isLast = words.slice(next).every((word) => word === STOP);
  const runs = [...(isLast ? [[end, next]] : []), ...(isOne ? [] : [[last + 1, from]])].filter(([start, stop]) => words.slice(start, stop).some((word) => EACH.test(norm(word))));
  return runs.length ? { unit: "each", from: runs[0][0], end: runs[0][1] } : null;
}

// The words on either side of an amount, past the links and the words for a rate. A number, or a size such as "250 gram", is left
// out: what every number is for is asked separately.
function wordsBeside(words, { from, end }) {
  const isPassed = (word) => word !== undefined && (!/[\p{L}\p{N}]/u.test(word) || LINK.test(norm(word)) || RATE_PREFIX.has(norm(word)) || WALA.has(norm(word)));
  let [next, last] = [end, from - 1];
  while (isPassed(words[next])) next += 1;
  while (isPassed(words[last])) last -= 1;
  const isSized = isMeasure(words[last] ?? "") && isNumber(words[last - 1] ?? "");
  return [isSized ? undefined : words[last], words[next]].filter((word) => word && word !== STOP && !isNumber(word) && !/^\d/.test(norm(word)));
}

// "Ek" after an amount means each when nothing comes after it, or a unit does: "3 rupaye ek", "3 rupaye ek piece". Before anything
// else it counts the next thing, and "1" says the same without a second meaning. The place of a counting "ek", or -1.
function countingOne(words, end) {
  let at = end;
  while (/^(?:k[aei]|का|के|की)$/.test(norm(words[at] ?? ""))) at += 1;
  if (!/^(?:ek|एक)$/.test(norm(words[at] ?? ""))) return -1;
  const next = at + (unitOf(norm(words[at + 1] ?? "")) ? 2 : 1);
  return words.slice(next).some((word) => word !== STOP && !LINK.test(norm(word))) ? at : -1;
}

// Every rate goes through here. One that isn't clear keeps its words in the line, so they can be seen, except rupees and paise
// that don't add up: a piece of those would look like the item's.
function extractRate(words) {
  const found = findRate(words);
  if (!found) return { rate: null, words };
  const one = countingOne(words, found.end);
  if (one >= 0) return extractRate(words.with(one, "1"));
  const rest = [...words.slice(0, found.from), ...words.slice(found.end)];
  if (found.rate === null) return { rate: null, words: found.end ? rest : words };
  const half = otherHalf(words, found);
  // Something that belongs to an amount is left beside it: "point 5", or a paise in a spelling nobody knows.
  const isMoney = (word) => POINT.has(word) || RUPAYE.has(word) || PAISE.has(word) || /^[₹@]/.test(word);
  const [before, next] = [found.from - 1, found.end].map((at) => norm(words[at] ?? ""));
  const isBroken = words.some((word, i) => POINT.has(norm(word)) && isNumber(words[i - 1] ?? "") && isNumber(words[i + 1] ?? ""));
  const isLeft = isBroken || isMoney(before) || isMoney(next) || /^\d+ps?$/.test(next);
  if (half !== null || isLeft || findRate(rest)) return { rate: null, words, atStart: half === 0 };
  // The rate is the price of one of the line's own unit, and not of all of it, or of a packet when pieces are counted. Once the
  // item is known, `lib/match.js` decides by its name. These lists are for a line without one: "10 kainchi total 400 rupaye".
  if (words.some((word) => TOTAL.has(norm(word)))) return { rate: null, words: rest };
  const said = { amount: toMoney(found.rate), others: wordsBeside(words, found) };
  const beside = unitBeside(words, found);
  if (!beside) return { rate: said.amount, words: rest, ...said };
  // In "pencil 10 packet 30 rupaye" and "pencil 30 rupaye ek packet" the packet is the quantity's as well.
  const isCounted = isNumber(words[beside.at - 1] ?? "") && (beside.at <= found.from || beside.at > found.end);
  const without = words.filter((_, i) => (i < found.from || i >= found.end) && (i < beside.from || i >= beside.end));
  // A line without a unit counts pieces.
  const unitIn = (left) => { const { qty, unit } = readQuantity(left); return unit ?? (qty === null ? null : "pcs"); };
  // Nobody can tell whether "ek" is one piece or one dozen.
  if (beside.unit === "each") return { rate: said.amount, words: unitIn(without) && !words.some((word) => Object.hasOwn(COUNT_UNITS, norm(word))) ? without : rest, ...said };
  const left = isCounted && unitIn(without) !== beside.unit ? rest : without;
  if (unitIn(left) === beside.unit) return { rate: said.amount, words: left, ...said };
  return { rate: null, words: rest, ...(!beside.isPrice && said) };
}

function applyUnit(number, words, idx) {
  // A lakh said in words is an item's "lac", or a slip.
  const value = number >= 100000 && digits(norm(words[idx - 1] ?? "")) !== number ? 0 : number;
  const k = idx < words.length ? norm(words[idx]) : "";
  if (Object.hasOwn(COUNT_UNITS, k)) {
    let end = idx + 1;
    // Absorb redundant "pcs" after count units, e.g. "3 dozen pcs doms pencil".
    if (end < words.length && UNITS[norm(words[end])] === "pcs") end += 1;
    return { qty: toQty(Math.round(value * COUNT_UNITS[k] * 100) / 100), unit: "pcs", end };
  }
  if (Object.hasOwn(UNITS, k)) {
    return { qty: toQty(value), unit: UNITS[k], end: idx + 1 };
  }
  return { qty: toQty(value), unit: null, end: idx };
}

function splitWord(rawWord, allowUnit) {
  const w = rawWord.replace(/[,.;:!?।]+$/g, "").replace(/^रु\.?(?=[\d०-९])/, "₹");
  if (!w) return [];
  // "₹तीन" and "₹5". "₹40/-" stays whole, because "/-" is a printed price.
  const [, amount, per] = w.match(/^(.*\d)\/([\p{L}\p{M}]+)$/u) ?? []; // "30/pkt"
  if (per && unitOf(norm(per))) return [...splitWord(amount), "per", per];
  if (/^(?:₹.|@\D)/.test(w) && !w.endsWith("/-")) return [w[0], ...splitWord(w.slice(1))];
  const [, rupees, rupaye, paise] = norm(w).match(/^([\d,.]+)([^\d,.]+)\.?(\d.*)$/) ?? []; // "2rs50p"
  if (RUPAYE.has(rupaye ?? "") || rupaye === "₹") return [rupees, rupaye === "₹" ? "rupaye" : rupaye, ...splitWord(paise)];
  const [, tens, ones] = w.toLowerCase().match(/^([a-z]+)-([a-z]+)$/) ?? [];
  if (EN_TENS.has(tens) && EN_ONES.has(ones)) return [tens, ones];
  const joined = plain(toAsciiDigits(w)).match(/^(\d+(?:,\d+)*(?:\.\d+)?)([a-z₹\u0900-\u097f]+)$/i);
  if (joined) {
    const [, numPart, suf] = joined;
    const sk = suf.toLowerCase();
    if (suf === "₹") return [numPart, "rupaye"];
    if (RUPAYE.has(sk) || PAISE.has(sk) || (allowUnit && (Object.hasOwn(UNITS, sk) || Object.hasOwn(COUNT_UNITS, sk)))) {
      return [numPart, suf];
    }
  }
  return [w];
}

// A number never runs on past punctuation, so one stays as a word of its own between two numbers.
const STOP = ",";
const isNumber = (word) => atom(word) !== null || scaleOf(word) !== null || Object.hasOwn(STANDALONE_FRAC, norm(word));

function splitWords(text) {
  const words = toAsciiDigits(String(text ?? "")).replace(/।/g, "। ").trim().split(/\s+/);
  // Only split joined <qty><unit> at line edges so internal pack labels like "3pcs" stay intact.
  const parts = words.map((w, i) => splitWord(w, i === 0 || i === words.length - 1));
  // The voice service often writes "sau" as "so". On its own "so" is a word, so only after a number.
  parts.forEach((part, i) => {
    const before = parts[i - 1]?.at(-1);
    if (["so", "सो"].includes(norm(part[0] ?? "")) && before && lookupWordNumber(norm(before)) !== null) part[0] = norm(part[0]) === "so" ? "sau" : "सौ";
  });
  const all = readPoint(readPaise(parts.flatMap((part, i) => (/[,.;:!?।]$/.test(words[i]) && part.length && parts[i + 1]?.length && isNumber(part.at(-1)) && isNumber(parts[i + 1][0]) ? [...part, STOP] : part))));
  const isRupees = (i) => CURRENCY.has(norm(all[i] ?? "")) || /^(?:₹|rs)/.test(norm(all[i] ?? "")) || RUPAYE.has(norm(all[readNumber(all, i)?.end] ?? ""));
  return all.map((word, i) => (!RATE_PREFIX.has(norm(word)) && isHeardRate(word) && isRupees(i + 1) ? "rate" : word));
}

// "Do point paanch", "2 point 5" and "do point zero paanch" as one number. Any other "point" stays, also an item's.
function readPoint(words) {
  const at = words.findIndex((word) => POINT.has(norm(word)));
  if (at < 0) return words;
  const whole = findNumberEndingAt(words, at);
  const next = norm(words[at + 1] ?? "");
  const isZero = !/^\d/.test(next) && atom(next)?.val === 0;
  const n = readNumber(words, at + (isZero ? 2 : 1));
  const [part, end] = /^\d{1,2}$/.test(next) ? [next, at + 2] : [`${isZero ? 0 : ""}${n?.value}`, n?.end];
  const goesOn = !/^\d/.test(next) && !/^\d/.test(norm(words[end] ?? "")) && isNumber(words[end] ?? ""); // "do point do paanch"
  if (!Number.isInteger(whole?.value) || !/^\d{1,2}$/.test(part) || goesOn) return [...words.slice(0, at + 1), ...readPoint(words.slice(at + 1))];
  return [...words.slice(0, whole.start), `${whole.value}.${part}`, ...readPoint(words.slice(end))];
}

// "05" is an item's code, except before "paise". After rupees "50p", "50ps" and "50 p" are 50 paise, and 50 pages or pieces
// anywhere else.
const readPaise = (words) => words.flatMap((word, i) => {
  const isAfterRupees = (at) => RUPAYE.has(norm(words[at] ?? "")) || /^(?:₹|@|rs\.?)\d/.test(norm(words[at] ?? "")) || (RATE_PREFIX.has(norm(words[at - 1] ?? "")) && isNumber(words[at]));
  const [, short] = (isAfterRupees(i - 1) && norm(word).match(/^(\d+)ps?$/)) || [];
  if (short) return [String(Number(short)), "paise"];
  if (/^ps?$/.test(norm(word)) && isNumber(words[i - 1] ?? "") && isAfterRupees(i - 2)) return ["paise"];
  return /^0\d$/.test(norm(word)) && PAISE.has(norm(words[i + 1] ?? "")) ? [norm(word)[1]] : [word];
});

// The quantity when there is nothing else in the text, not even something that can't be used, else null.
export function onlyQuantity(text) {
  const words = splitWords(text);
  const n = readNumber(words, 0);
  return n && n.end === words.length ? applyUnit(n.value, words, n.end).qty : null;
}

// The ways to leave the end of a quantity to the item: "das lac" could be 10 of a "lac ...", "sau bahattar" 100
// of a "72 ...". Only a lakh is never meant, so only there is the rest given as the quantity.
export function quantityEnds(text) {
  const { words } = extractRate(extractPrintedPrice(splitWords(text)).words);
  const n = readNumber(words, 0);
  if (!n || n.uncertain || applyUnit(1, words, n.end).unit) return [];
  return words.slice(1, n.end).map((word, i) => ({
    words: words.slice(i + 1, n.end).join(" "),
    qty: scaleOf(word) === 100000 ? onlyQuantity(words.slice(0, i + 1).join(" ")) : null,
  }));
}

// A name with "|" for the words of a rate that can't be used: the marker, and every number next to it.
export function withoutRate(name) {
  const words = name.split(" ");
  const isMoney = (w) => RATE_PREFIX.has(w) || RUPAYE.has(w) || PAISE.has(w) || /^(?:₹|@|rs\.?)\d/.test(w);
  const drop = words.map((word) => isMoney(norm(word)));
  const spread = (i, from) => { if (drop[from] && words[i] && (/^\d/.test(norm(words[i])) || startsWithNumber(words[i]))) drop[i] = true; };
  words.forEach((_, i) => spread(i, i - 1));
  words.forEach((_, i) => spread(words.length - 1 - i, words.length - i));
  return words.map((word, i) => (drop[i] ? "|" : word)).join(" ").replace(/\|(?: \|)+/g, "|");
}

// The quantity a text starts with, and its unit if one is said right after it. Null for a price or a rate,
// "paanch wala" and "paanch rupaye".
export function leadingQuantity(text) {
  const words = splitWords(text);
  const n = readNumber(words, 0);
  const next = norm(words[n?.end] ?? "");
  return !n || n.uncertain || n.more || WALA.has(next) || RUPAYE.has(next) || PAISE.has(next) ? null : applyUnit(n.value, words, n.end);
}
export function endsWithRate(text) {
  const words = splitWords(text);
  return findRate(words)?.end === words.length;
}
// "Paanch wala" that is still in a name, because the line has another price.
export const hasWala = (name) => name.split(" ").some((word, i, words) => WALA.has(norm(word)) && i > 0 && startsWithNumber(words[i - 1]));
export function endsWithPrice(text) {
  const last = norm(splitWords(text).at(-1) ?? "");
  return WALA.has(last) || last.endsWith("/-");
}
export const firstWord = (text) => splitWords(text)[0] ?? "";
export const startsWithRate = (text) => findRate(splitWords(text))?.from === 0;

export function startsWithSize(text) {
  const words = splitWords(text);
  return isSize(words, readNumber(words, 0)?.end);
}

// Also when it can't be told which number: "sau 25 natraj".
export const startsWithNumber = (text) => readNumber(splitWords(text), 0) !== null;

// "natraj pencil chhe sau ikkis" is "natraj pencil 621". One English word stays, "Four Flap File", "All in One", unless
// `english` words are wanted too, or `all`, with fractions and each word of a number that isn't clear.
export function numbersInDigits(name, { all = false, english = all } = {}) {
  const words = name.split(" ");
  const out = [];
  for (let i = 0; i < words.length;) {
    const n = readNumber(words, i);
    const end = n?.uncertain ? i + 1 : n?.end ?? i + 1;
    const value = all && n?.uncertain ? readNumber([words[i]], 0)?.value : n?.value;
    const inWords = Number.isInteger(value) && !atom(words[i])?.digit && (english || !(end - i === 1 && EN_WORDS.has(norm(words[i]))));
    out.push(...(inWords || (all && value) ? [String(value)] : words.slice(i, end)));
    i = end;
  }
  return out.join(" ");
}

// What a name counts, "50 Pcs Jar" as ["50 pcs"].
export const countedIn = (name) => [...norm(name).matchAll(/(\d+)\s*([a-z\u0900-\u097f]+)/g)]
  .filter(([, , unit]) => isUnit(unit)).map(([, n, unit]) => `${n} ${UNITS[unit] ?? unit}`);

// Every number in a text, however it is written: "12", "barah", "one", "aadha", "621HB", "13x25". With a measure its value is
// in the smallest one, so "aadha kilo" and "500gm" are the same.
export const numbersIn = (text) => [...numbersInDigits(plain(toAsciiDigits(text)).replace(/[^\p{L}\p{M}\p{N}.]+/gu, " ").trim(), { all: true }).toLowerCase().matchAll(/(\d+(?:\.\d+)?)\s*([a-z\u0900-\u097f]+)?/g)]
  .map(([, n, word]) => {
    const { measure = null, times = 1 } = measureOf(word ?? "") ?? {};
    return { n: Number(n), measure, value: Math.round(n * times * 100) / 100 };
  });

// True when a rate was said but no usable amount came out of it, such as "rate ₹0" or "rate 2,50".
export function rateUnclear(text) {
  if (parseLine(text).rate !== null) return false;
  const all = splitWords(text);
  const { words } = extractPrintedPrice(all);
  // "Kul 30", "total 30/-" and "30 ka packet" have no word for money.
  const linked = (i, step) => { while (LINK.test(norm(all[i] ?? "")) && !isNumber(all[i])) i += step; return all[i] ?? ""; };
  const isAmount = (word) => isNumber(word) || /^\d/.test(withoutCurrency(word));
  if (all.some((word, i) => (TOTAL.has(norm(word)) && (isAmount(linked(i - 1, -1)) || isAmount(linked(i + 1, 1))))
    || (isNumber(word) && LINK.test(norm(all[i + 1] ?? "")) && unitOf(norm(linked(i + 1, 1)))))) return true;
  // "Do point paanch" is a price also without a word for it, and "0 point 7 mm" is a size.
  const heard = String(text ?? "").split(/\s+/);
  if (heard.some((word, i) => POINT.has(norm(word)) && isNumber(heard[i - 1] ?? "") && !heard.slice(i + 1, i + 4).some(isMeasure))) return true;
  return words.some((word, i) => {
    const w = norm(word);
    return RATE_PREFIX.has(w) || RUPAYE.has(w) || PAISE.has(w) || /^(?:₹|@|(?:rs\.?|rate|रेट)(?=\d))/.test(w) || readRateTail(words, i) > i;
  });
}

export function parseLine(text) {
  const { amount, others, ...line } = readText(text);
  return line;
}

// The line with the amount said for a rate, also one that the line alone doesn't make clear, and the words beside it that need
// an explanation.
export const readAmount = (text) => ({ amount: null, others: [], ...readText(text) });

function readText(text) {
  const raw = String(text ?? "").trim();
  const tokens = splitWords(raw);
  if (!tokens.length) return { raw, qty: null, unit: null, name: "", printed_price: null, rate: null };

  let line = readTokens(tokens);
  if (line.qty === null) {
    // "sau paanch wala rubber" with no other quantity is 100 of the 5 one, not the 105 one.
    const lead = readNumber(tokens, 0);
    const end = lead?.end ?? 0;
    const marker = norm(tokens[end] ?? "");
    if (end >= 2 && scaleOf(tokens[end - 2]) !== null && scaleOf(tokens[end - 1]) === null
      && (WALA.has(marker) || RUPAYE.has(marker) || PAISE.has(marker))) {
      const qty = readNumber(tokens.slice(0, end - 1), 0);
      line = readTokens([String(qty.value), ...tokens.slice(end - 1)]);
    }
  }
  return { raw, ...line };
}

function readTokens(tokens) {
  const pp = extractPrintedPrice(tokens);
  const rt = extractRate(pp.words);
  const { qty, unit, words } = readQuantity(rt.words, rt.atStart);
  return { qty, unit, name: words.filter((w) => w !== STOP).join(" "), printed_price: pp.price, rate: rt.rate, ...("amount" in rt && { amount: rt.amount, others: rt.others }) };
}

// `isAmount` when the words start with a number that may be the rate's, so it is no quantity.
function readQuantity(said, isAmount = false) {
  let words = said.filter((w, i, all) => w !== STOP || (i > 0 && isNumber(all[i - 1]) && isNumber(all[i + 1] ?? "")));
  let qty = null;
  let unit = null;

  const multiple = digits(norm(words[0] ?? "").match(/^([\d,]+)[x×]$/)?.[1] ?? "");
  if (multiple !== null && !isAmount) {
    qty = toQty(multiple);
    words = words.slice(1);
  } else if (!isAmount) {
    const lead = readNumber(words, 0);
    const res = lead && !lead.uncertain && !lead.more && words[lead.end] !== STOP && !isSize(words, lead.end) ? applyUnit(lead.value, words, lead.end) : null;
    // A bare fraction is not a count, so "half imperial paper" keeps its name.
    if (res && (res.unit || Number.isInteger(lead.value))) {
      qty = res.qty;
      unit = res.unit;
      words = words.slice(res.end);
    } else if (words.length >= 2) {
      const lastKey = norm(words[words.length - 1]);
      if (Object.hasOwn(UNITS, lastKey) || Object.hasOwn(COUNT_UNITS, lastKey)) {
        const n = findNumberEndingAt(words, words.length - 1);
        if (n) {
          const res = applyUnit(n.value, words, words.length - 1);
          qty = res.qty;
          unit = res.unit;
          words = words.slice(0, n.start);
        }
      }
    }
  }

  return { qty, unit, words };
}
