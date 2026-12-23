// Parses one spoken or typed wholesale bill line into structured fields.

const toAsciiDigits = (s) => s.replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x966));

const WORDS = {};
const put = (val, ...keys) => { for (const k of keys) WORDS[k.normalize("NFC")] = val; };

put(0, "0", "शून्य", "सिफर", "shunya", "zero");
put(1, "एक", "ek", "one");
put(2, "दो", "do", "two");
put(3, "तीन", "teen", "three");
put(4, "चार", "char", "chaar", "four");
put(5, "पांच", "पाँच", "paanch", "panch", "five");
put(6, "छह", "छः", "chhah", "chhe", "che", "six");
put(7, "सात", "saat", "seven");
put(8, "आठ", "aath", "ath", "eight");
put(9, "नौ", "nau", "nine");
put(10, "दस", "das", "ten");
put(11, "ग्यारह", "gyarah", "gyaarah", "eleven");
put(12, "बारह", "barah", "baarah", "twelve");
put(13, "तेरह", "terah", "thirteen");
put(14, "चौदह", "chaudah", "fourteen");
put(15, "पंद्रह", "पन्द्रह", "pandrah", "fifteen");
put(16, "सोलह", "solah", "sixteen");
put(17, "सत्रह", "satrah", "seventeen");
put(18, "अठारह", "atharah", "athaarah", "eighteen");
put(19, "उन्नीस", "unnis", "unnees", "nineteen");
put(20, "बीस", "bees", "bis", "twenty");
put(21, "इक्कीस", "ikkis", "ikkees");
put(22, "बाईस", "bais", "baees", "bayis");
put(23, "तेईस", "teis", "teees");
put(24, "चौबीस", "chaubis", "chaubees");
put(25, "पच्चीस", "pachis", "pachchis", "pachchees");
put(26, "छब्बीस", "chhabbis", "chhabis", "chhabbees");
put(27, "सत्ताईस", "sattais", "sattaees");
put(28, "अट्ठाईस", "atthais", "atthaees", "athais");
put(29, "उनतीस", "untis", "untees");
put(30, "तीस", "tis", "tees", "thirty");
put(31, "इकतीस", "iktis", "iktees");
put(32, "बत्तीस", "battis", "battees");
put(33, "तैंतीस", "तेंतीस", "taintis", "taintees");
put(34, "चौंतीस", "chauntis", "chauntees");
put(35, "पैंतीस", "paintis", "paintees");
put(36, "छत्तीस", "chhattis", "chhattees");
put(37, "सैंतीस", "saintis", "saintees");
put(38, "अड़तीस", "अडतीस", "adtis", "adtees", "artis");
put(39, "उनतालीस", "untalis", "untalees");
put(40, "चालीस", "chalis", "chaalis", "chaalees", "forty");
put(41, "इकतालीस", "iktalis", "iktalees");
put(42, "बयालीस", "bayalis", "bayalees", "biyaalis");
put(43, "तैंतालीस", "taintalis", "taintalees");
put(44, "चौवालीस", "चवालीस", "chauwalis", "chawalis", "chawaalis");
put(45, "पैंतालीस", "paintalis", "paintalees");
put(46, "छियालीस", "chhiyalis", "chhiyalees");
put(47, "सैंतालीस", "saintalis", "saintalees");
put(48, "अड़तालीस", "अडतालीस", "adtalis", "adtalees", "artalis");
put(49, "उनचास", "unchas", "unchaas");
put(50, "पचास", "pachas", "pachaas", "fifty");
put(51, "इक्यावन", "इकावन", "ikyavan", "ikyawan", "ikavan");
put(52, "बावन", "bavan", "bawan", "baawan");
put(53, "तिरेपन", "तिरपन", "tirepan", "tirpan");
put(54, "चौवन", "chauvan", "chauwan");
put(55, "पचपन", "pachpan");
put(56, "छप्पन", "chhappan");
put(57, "सत्तावन", "sattavan", "sattawan");
put(58, "अट्ठावन", "atthavan", "atthawan");
put(59, "उनसठ", "unsath");
put(60, "साठ", "saath", "sixty");
put(61, "इकसठ", "iksath");
put(62, "बासठ", "basath", "baasath");
put(63, "तिरसठ", "तिरेसठ", "tirsath", "tiresath");
put(64, "चौंसठ", "chaunsath");
put(65, "पैंसठ", "painsath");
put(66, "छियासठ", "chhiyasath");
put(67, "सड़सठ", "सडसठ", "sadsath", "sarsath");
put(68, "अड़सठ", "अडसठ", "adsath", "arsath");
put(69, "उनहत्तर", "unhattar");
put(70, "सत्तर", "sattar", "seventy");
put(71, "इकहत्तर", "ikhattar");
put(72, "बहत्तर", "bahattar");
put(73, "तिहत्तर", "tihattar");
put(74, "चौहत्तर", "chauhattar");
put(75, "पचहत्तर", "pachhattar");
put(76, "छिहत्तर", "chhihattar");
put(77, "सतहत्तर", "sathattar");
put(78, "अठहत्तर", "athhattar", "athattar");
put(79, "उनासी", "उन्यासी", "unasi", "unaasi", "unyasi");
put(80, "अस्सी", "assi", "eighty");
put(81, "इक्यासी", "इकासी", "ikyasi", "ikyaasi", "ikasi");
put(82, "बयासी", "bayasi", "bayaasi");
put(83, "तिरासी", "tirasi", "tiraasi");
put(84, "चौरासी", "chaurasi", "chauraasi");
put(85, "पचासी", "पिचासी", "pachasi", "pachaasi", "pichasi");
put(86, "छियासी", "chhiyasi", "chhiyaasi");
put(87, "सत्तासी", "sattasi", "sattaasi");
put(88, "अट्ठासी", "atthasi", "atthaasi");
put(89, "नवासी", "navasi", "navaasi", "nawasi");
put(90, "नब्बे", "nabbe", "ninety");
put(91, "इक्यानवे", "इकानवे", "ikyanve", "ikyaanve", "ikyanbe");
put(92, "बानवे", "बयानवे", "banve", "baanve", "bayanve", "banbe");
put(93, "तिरानवे", "tiranve", "tiraanve", "tiranbe");
put(94, "चौरानवे", "chauranve", "chauraanve", "chauranbe");
put(95, "पचानवे", "पिचानवे", "pachanve", "pachaanve", "pichanve", "pachanbe");
put(96, "छियानवे", "chhiyanve", "chhiyaanve", "chhiyanbe");
put(97, "सत्तानवे", "sattanve", "sattaanve", "sattanbe");
put(98, "अट्ठानवे", "atthanve", "atthaanve", "atthanbe");
put(99, "निन्यानवे", "ninyanve", "ninyaanve", "ninyanbe");

const SCALES = {};
const putScale = (val, ...keys) => { for (const k of keys) SCALES[k.normalize("NFC")] = val; };
putScale(100, "सौ", "sau", "hundred");
putScale(1000, "हजार", "हज़ार", "hazaar", "hazar", "hajar", "thousand");
putScale(100000, "लाख", "lakh", "lac");

const STANDALONE_FRAC = { aadha: 0.5, adha: 0.5, आधा: 0.5, आधे: 0.5, half: 0.5, dedh: 1.5, डेढ़: 1.5, डेढ: 1.5, dhai: 2.5, ढाई: 2.5 };
const PREFIX_FRAC = { sava: 0.25, sawa: 0.25, सवा: 0.25, saade: 0.5, sade: 0.5, saadhe: 0.5, sadhe: 0.5, साढ़े: 0.5, साढे: 0.5, paune: -0.25, pauna: -0.25, पौने: -0.25, पौना: -0.25 };
const EN_TENS = new Set(["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]);
const EN_ONES = new Set(["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]);

const norm = (w) => toAsciiDigits(w).normalize("NFC").toLowerCase();

function atom(word) {
  const k = norm(word);
  const clean = k.replace(/,/g, "");
  if (/^\d+(?:\.\d+)?$/.test(clean)) return { val: Number(clean), digit: true, key: k };
  if (Object.hasOwn(WORDS, k)) return { val: WORDS[k], digit: false, key: k };
  return null;
}

// Reads a number starting at words[i]. Returns { value, end } or null.
function readNumber(words, i) {
  if (i >= words.length) return null;
  const start = i;
  let total = 0;
  let cur = null;
  let k0 = norm(words[i]);

  if (Object.hasOwn(PREFIX_FRAC, k0)) {
    const delta = PREFIX_FRAC[k0];
    const next = i + 1 < words.length ? norm(words[i + 1]) : "";
    if (Object.hasOwn(SCALES, next)) {
      cur = (1 + delta) * SCALES[next];
      i += 2;
      total += cur;
      cur = null;
    } else if (i + 1 < words.length && atom(words[i + 1])) {
      cur = atom(words[i + 1]).val + delta;
      i += 2;
    } else if (delta !== 0.5) {
      // "sava" = 1.25 and "paune" = 0.75 stand alone; bare "saade" needs a following number.
      return { value: 1 + delta, end: i + 1 };
    } else {
      return null;
    }
  } else if (Object.hasOwn(STANDALONE_FRAC, k0)) {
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
      if (a.digit && (i >= words.length || !Object.hasOwn(SCALES, norm(words[i])))) {
        return { value: cur, end: i };
      }
    } else if (!Object.hasOwn(SCALES, k0)) {
      return null;
    }
  }

  while (i < words.length) {
    const k = norm(words[i]);
    if (Object.hasOwn(SCALES, k)) {
      const scale = SCALES[k];
      total += (cur ?? 1) * scale;
      cur = null;
      i += 1;
    } else if (cur === null && total > 0) {
      const a = atom(words[i]);
      if (!a) break;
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
const putUnit = (canon, ...keys) => { for (const k of keys) UNITS[k.normalize("NFC")] = canon; };
putUnit("pcs", "pc", "pcs", "piece", "pieces", "pees", "pis", "nag", "पीस", "नग", "अदद");
putUnit("packet", "pkt", "pkts", "packet", "packets", "pack", "पैकेट", "पाकेट", "पैक");
putUnit("box", "box", "boxes", "dabba", "dabbe", "dibba", "डिब्बा", "डिब्बे", "डब्बा", "बॉक्स", "बाक्स");
putUnit("jar", "jar", "jars", "जार");
putUnit("set", "set", "sets", "सेट");
putUnit("roll", "roll", "rolls", "रोल");
putUnit("bundle", "bundle", "bundles", "bandal", "gaddi", "बंडल", "गड्डी");

const COUNT_UNITS = {};
const putCount = (mult, ...keys) => { for (const k of keys) COUNT_UNITS[k.normalize("NFC")] = mult; };
putCount(12, "darjan", "darzan", "dozen", "doz", "dz", "दर्जन", "दरजन");
putCount(144, "gross", "gros", "ग्रॉस", "ग्रोस");

const WALA = new Set(["wala", "wali", "wale", "waala", "vala", "वाला", "वाली", "वाले"].map((w) => w.normalize("NFC")));
const RUPAYE = new Set(["rupaye", "rupay", "rupee", "rupees", "rupaya", "rs", "rs.", "रुपये", "रुपए", "रुपया", "रुपैये"].map((w) => w.normalize("NFC")));
const PAISE = new Set(["paise", "paisa", "पैसे", "पैसा"].map((w) => w.normalize("NFC")));
const RATE_PREFIX = new Set(["rate", "@", "₹", "rs", "rs.", "रेट"].map((w) => w.normalize("NFC")));

const toQty = (n) => (Number.isInteger(n) && n > 0 ? n : null);
const toMoney = (n) => (Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null);

function findNumberEndingAt(words, endIdx) {
  for (let i = 0; i < endIdx; i++) {
    const n = readNumber(words, i);
    if (n && n.end === endIdx) return { value: n.value, start: i };
  }
  return null;
}

function readTrailingPaise(words, idx) {
  if (idx + 1 >= words.length) return null;
  for (let j = idx + 1; j < words.length; j++) {
    if (PAISE.has(norm(words[j]))) {
      const n = readNumber(words, idx);
      if (n && n.end === j) return { value: n.value, end: j + 1 };
      break;
    }
  }
  return null;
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

function extractPrintedPrice(words) {
  for (let i = 0; i < words.length; i++) {
    const m = toAsciiDigits(words[i]).match(/^(\d+(?:\.\d+)?)\/-$/);
    if (m) {
      return { price: toMoney(Number(m[1])), words: [...words.slice(0, i), ...words.slice(i + 1)] };
    }
    if (WALA.has(norm(words[i])) && i > 0) {
      const end = RUPAYE.has(norm(words[i - 1])) ? i - 1 : i;
      const n = findNumberEndingAt(words, end);
      if (n) {
        return { price: toMoney(n.value), words: [...words.slice(0, n.start), ...words.slice(i + 1)] };
      }
    }
  }
  return { price: null, words };
}

function extractRate(words) {
  for (let i = 0; i < words.length; i++) {
    const w = norm(words[i]);
    const attachedPrefix = w.match(/^(?:₹|@|rs\.?)(\d+(?:,\d+)*(?:\.\d+)?)$/);
    if (attachedPrefix) {
      const val = Number(attachedPrefix[1].replace(/,/g, ""));
      const end = readRateTail(words, i + 1);
      return { rate: toMoney(val), words: [...words.slice(0, i), ...words.slice(end)] };
    }
    if (RATE_PREFIX.has(w)) {
      const n = readNumber(words, i + 1);
      if (n) {
        let total = n.value;
        let end = n.end;
        if (end < words.length && RUPAYE.has(norm(words[end]))) end += 1;
        const p = readTrailingPaise(words, end);
        if (p) { total += p.value / 100; end = p.end; }
        end = readRateTail(words, end);
        return { rate: toMoney(total), words: [...words.slice(0, i), ...words.slice(end)] };
      }
    }
    if (RUPAYE.has(w) && i > 0) {
      const n = findNumberEndingAt(words, i);
      if (n) {
        let total = n.value;
        let end = i + 1;
        const p = readTrailingPaise(words, end);
        if (p) { total += p.value / 100; end = p.end; }
        end = readRateTail(words, end);
        return { rate: toMoney(total), words: [...words.slice(0, n.start), ...words.slice(end)] };
      }
    }
    if (PAISE.has(w) && i > 0) {
      const n = findNumberEndingAt(words, i);
      if (n) {
        const end = readRateTail(words, i + 1);
        return { rate: toMoney(n.value / 100), words: [...words.slice(0, n.start), ...words.slice(end)] };
      }
    }
    const tailEnd = readRateTail(words, i);
    if (tailEnd > i && i > 0) {
      const n = findNumberEndingAt(words, i);
      if (n) {
        return { rate: toMoney(n.value), words: [...words.slice(0, n.start), ...words.slice(tailEnd)] };
      }
    }
  }
  return { rate: null, words };
}

function applyUnit(value, words, idx) {
  const k = idx < words.length ? norm(words[idx]) : "";
  if (Object.hasOwn(COUNT_UNITS, k)) {
    return { qty: toQty(Math.round(value * COUNT_UNITS[k] * 100) / 100), unit: "pcs", end: idx + 1 };
  }
  if (Object.hasOwn(UNITS, k)) {
    return { qty: toQty(value), unit: UNITS[k], end: idx + 1 };
  }
  return { qty: toQty(value), unit: null, end: idx };
}

export function parseLine(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return { raw, qty: null, unit: null, name: "", printed_price: null, rate: null };

  const pp = extractPrintedPrice(raw.split(/\s+/));
  const rt = extractRate(pp.words);
  let words = rt.words;
  let qty = null;
  let unit = null;

  const lead = readNumber(words, 0);
  if (lead) {
    const res = applyUnit(lead.value, words, lead.end);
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

  return { raw, qty, unit, name: words.join(" "), printed_price: pp.price, rate: rt.rate };
}
