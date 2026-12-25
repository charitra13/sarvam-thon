import { describe, expect, test } from "bun:test";
import { numbersIn, onlyQuantity, parseLine, quantityEnds, rateUnclear, startsWithNumber, startsWithRate } from "../lib/line.js";

describe("parseLine", () => {
  test("empty string returns all nulls", () => {
    expect(parseLine("")).toEqual({
      raw: "",
      qty: null,
      unit: null,
      name: "",
      printed_price: null,
      rate: null,
    });
  });

  test("a line with no words is safe everywhere, as a line copied from an old bill can be", () => {
    for (const text of [null, undefined, "", "  ", "।"]) {
      expect([quantityEnds(text), onlyQuantity(text), startsWithNumber(text), startsWithRate(text), rateUnclear(text), parseLine(text).qty]).toEqual([[], null, false, false, false, null]);
    }
  });

  test("parses leading digit quantities and rejects zero or decimals", () => {
    expect(parseLine("1,200 doms eraser")).toEqual({
      raw: "1,200 doms eraser", qty: 1200, unit: null, name: "doms eraser", printed_price: null, rate: null,
    });
    expect(parseLine("10 rim 16x26")).toEqual({
      raw: "10 rim 16x26", qty: 10, unit: null, name: "rim 16x26", printed_price: null, rate: null,
    });
    expect(parseLine("0 doms eraser")).toEqual({
      raw: "0 doms eraser", qty: null, unit: null, name: "doms eraser", printed_price: null, rate: null,
    });
    expect(parseLine("reynolds 045 pen")).toEqual({
      raw: "reynolds 045 pen", qty: null, unit: null, name: "reynolds 045 pen", printed_price: null, rate: null,
    });
    expect(parseLine("१०० रबर डोम्स")).toEqual({
      raw: "१०० रबर डोम्स", qty: 100, unit: null, name: "रबर डोम्स", printed_price: null, rate: null,
    });
  });

  test("parses hindi and english word quantities including fractions", () => {
    expect(parseLine("do sau pachpan doms eraser")).toEqual({
      raw: "do sau pachpan doms eraser", qty: 255, unit: null, name: "doms eraser", printed_price: null, rate: null,
    });
    expect(parseLine("dhai sau doms pencil")).toEqual({
      raw: "dhai sau doms pencil", qty: 250, unit: null, name: "doms pencil", printed_price: null, rate: null,
    });
    expect(parseLine("dedh sau doms pencil")).toEqual({
      raw: "dedh sau doms pencil", qty: 150, unit: null, name: "doms pencil", printed_price: null, rate: null,
    });
    expect(parseLine("saade teen sau doms pencil")).toEqual({
      raw: "saade teen sau doms pencil", qty: 350, unit: null, name: "doms pencil", printed_price: null, rate: null,
    });
    expect(parseLine("paune do sau doms pencil")).toEqual({
      raw: "paune do sau doms pencil", qty: 175, unit: null, name: "doms pencil", printed_price: null, rate: null,
    });
    expect(parseLine("ek hazaar do sau doms pencil")).toEqual({
      raw: "ek hazaar do sau doms pencil", qty: 1200, unit: null, name: "doms pencil", printed_price: null, rate: null,
    });
    expect(parseLine("सौ रबर डोम्स")).toEqual({
      raw: "सौ रबर डोम्स", qty: 100, unit: null, name: "रबर डोम्स", printed_price: null, rate: null,
    });
    expect(parseLine("दो सौ पचपन रबर")).toEqual({
      raw: "दो सौ पचपन रबर", qty: 255, unit: null, name: "रबर", printed_price: null, rate: null,
    });
    expect(parseLine("saat doms eraser")).toMatchObject({ qty: 7, name: "doms eraser" });
    expect(parseLine("saath doms eraser")).toMatchObject({ qty: 60, name: "doms eraser" });
    expect(parseLine("sath doms eraser")).toMatchObject({ qty: null, name: "sath doms eraser" });
    expect(parseLine("two hundred fifty doms pencil")).toMatchObject({ qty: 250, name: "doms pencil" });
  });

  test("parses units, darjan, gross, and trailing qty with unit", () => {
    expect(parseLine("do darjan natraj 621 pencil")).toEqual({
      raw: "do darjan natraj 621 pencil", qty: 24, unit: "pcs", name: "natraj 621 pencil", printed_price: null, rate: null,
    });
    expect(parseLine("dedh darjan doms pencil")).toEqual({
      raw: "dedh darjan doms pencil", qty: 18, unit: "pcs", name: "doms pencil", printed_price: null, rate: null,
    });
    expect(parseLine("ek gross natraj pencil")).toEqual({
      raw: "ek gross natraj pencil", qty: 144, unit: "pcs", name: "natraj pencil", printed_price: null, rate: null,
    });
    expect(parseLine("5 packet doms pencil 12 shades")).toEqual({
      raw: "5 packet doms pencil 12 shades", qty: 5, unit: "packet", name: "doms pencil 12 shades", printed_price: null, rate: null,
    });
    expect(parseLine("2 dabba natraj pencil")).toEqual({
      raw: "2 dabba natraj pencil", qty: 2, unit: "box", name: "natraj pencil", printed_price: null, rate: null,
    });
    expect(parseLine("doms eraser 100 pcs")).toEqual({
      raw: "doms eraser 100 pcs", qty: 100, unit: "pcs", name: "doms eraser", printed_price: null, rate: null,
    });
    expect(parseLine("2.5 packet doms pencil")).toEqual({
      raw: "2.5 packet doms pencil", qty: null, unit: "packet", name: "doms pencil", printed_price: null, rate: null,
    });
    expect(parseLine("10 पैकेट डोम्स पेंसिल")).toMatchObject({ qty: 10, unit: "packet", name: "डोम्स पेंसिल" });
    expect(parseLine("3 डिब्बा नटराज पेंसिल")).toMatchObject({ qty: 3, unit: "box", name: "नटराज पेंसिल" });
    expect(parseLine("50 पीस पेन")).toMatchObject({ qty: 50, unit: "pcs", name: "पेन" });
  });

  test("parses printed price markers without confusing them for qty", () => {
    expect(parseLine("sau rubber doms paanch wala")).toEqual({
      raw: "sau rubber doms paanch wala", qty: 100, unit: null, name: "rubber doms", printed_price: 5, rate: null,
    });
    expect(parseLine("100 rubber Doms 5 वाला")).toEqual({
      raw: "100 rubber Doms 5 वाला", qty: 100, unit: null, name: "rubber Doms", printed_price: 5, rate: null,
    });
    expect(parseLine("सौ रबर डोम्स पांच वाला")).toEqual({
      raw: "सौ रबर डोम्स पांच वाला", qty: 100, unit: null, name: "रबर डोम्स", printed_price: 5, rate: null,
    });
    expect(parseLine("paanch rupaye wala doms eraser 100 pcs")).toEqual({
      raw: "paanch rupaye wala doms eraser 100 pcs", qty: 100, unit: "pcs", name: "doms eraser", printed_price: 5, rate: null,
    });
    expect(parseLine("100 doms eraser 5/-")).toEqual({
      raw: "100 doms eraser 5/-", qty: 100, unit: null, name: "doms eraser", printed_price: 5, rate: null,
    });
    expect(parseLine("100 doms eraser 10 wali")).toMatchObject({ qty: 100, name: "doms eraser", printed_price: 10, rate: null });
    expect(parseLine("100 doms eraser 10 vala")).toMatchObject({ qty: 100, name: "doms eraser", printed_price: 10, rate: null });
  });

  test("parses rate markers", () => {
    expect(parseLine("50 elkos gel refill 5 wala rate 2.23")).toEqual({
      raw: "50 elkos gel refill 5 wala rate 2.23", qty: 50, unit: null, name: "elkos gel refill", printed_price: 5, rate: 2.23,
    });
    expect(parseLine("50 natraj pencil teen rupaye pachaas paise")).toEqual({
      raw: "50 natraj pencil teen rupaye pachaas paise", qty: 50, unit: null, name: "natraj pencil", printed_price: null, rate: 3.5,
    });
    expect(parseLine("50 natraj pencil saade teen rupaye")).toEqual({
      raw: "50 natraj pencil saade teen rupaye", qty: 50, unit: null, name: "natraj pencil", printed_price: null, rate: 3.5,
    });
    expect(parseLine("50 natraj pencil sadhe teen rupaye")).toEqual({
      raw: "50 natraj pencil sadhe teen rupaye", qty: 50, unit: null, name: "natraj pencil", printed_price: null, rate: 3.5,
    });
    expect(parseLine("50 natraj pencil teen rupaye ke hisaab se")).toEqual({
      raw: "50 natraj pencil teen rupaye ke hisaab se", qty: 50, unit: null, name: "natraj pencil", printed_price: null, rate: 3,
    });
    expect(parseLine("50 natraj pencil @ 4.10")).toEqual({
      raw: "50 natraj pencil @ 4.10", qty: 50, unit: null, name: "natraj pencil", printed_price: null, rate: 4.1,
    });
    expect(parseLine("50 natraj pencil ₹4.50")).toMatchObject({ qty: 50, name: "natraj pencil", rate: 4.5 });
    expect(parseLine("50 natraj pencil Rs 3.25")).toMatchObject({ qty: 50, name: "natraj pencil", rate: 3.25 });
    expect(parseLine("50 natraj pencil 3.25 rs")).toMatchObject({ qty: 50, name: "natraj pencil", rate: 3.25 });
    expect(parseLine("50 natraj pencil 3 ke rate se")).toMatchObject({ qty: 50, name: "natraj pencil", rate: 3 });
    expect(parseLine("50 natraj pencil 40 paise")).toMatchObject({ qty: 50, name: "natraj pencil", rate: 0.4 });
    expect(parseLine("50 natraj pencil दो रुपये पचास पैसे")).toMatchObject({ qty: 50, name: "natraj pencil", rate: 2.5 });
  });

  test("handles additional hindi numbers and fractions", () => {
    expect(parseLine("sava sau doms pencil")).toMatchObject({ qty: 125, name: "doms pencil" });
    expect(parseLine("paune do darjan doms pencil")).toMatchObject({ qty: 21, unit: "pcs", name: "doms pencil" });
    expect(parseLine("aadha darjan doms pencil")).toMatchObject({ qty: 6, unit: "pcs", name: "doms pencil" });
    expect(parseLine("unhattar doms eraser")).toMatchObject({ qty: 69, name: "doms eraser" });
    expect(parseLine("chaurasi doms eraser")).toMatchObject({ qty: 84, name: "doms eraser" });
    expect(parseLine("ninyanve doms eraser")).toMatchObject({ qty: 99, name: "doms eraser" });
    expect(parseLine("सत्तावन doms eraser")).toMatchObject({ qty: 57, name: "doms eraser" });
    expect(parseLine("अठहत्तर doms eraser")).toMatchObject({ qty: 78, name: "doms eraser" });
    expect(parseLine("ek lakh doms eraser")).toMatchObject({ qty: null, name: "doms eraser" }); // no quantity to fill in from words
    expect(parseLine("tin box doms crayons")).toMatchObject({ qty: null, unit: null, name: "tin box doms crayons" });
    expect(parseLine("10 camlin 2 p ink")).toMatchObject({ qty: 10, name: "camlin 2 p ink", rate: null });
  });

  test("matches folded Latin spellings for 1-99 alone and after do sau", () => {
    expect(parseLine("ek sau pachees natraj pencil")).toMatchObject({ qty: 125, name: "natraj pencil" });
    expect(parseLine("nau sau ninyanave doms eraser")).toMatchObject({ qty: 999, name: "doms eraser" });
    expect(parseLine("natraj pencil do rupaye pachees paise")).toMatchObject({ qty: null, name: "natraj pencil", rate: 2.25 });

    const spellings = [
      ["ek", 1], ["do", 2], ["teen", 3], ["chaar", 4], ["paanch", 5], ["chhe", 6], ["saat", 7], ["aath", 8], ["nau", 9], ["das", 10],
      ["gyaara", 11], ["baara", 12], ["terah", 13], ["chawda", 14], ["pandra", 15], ["sola", 16], ["satra", 17], ["athaara", 18], ["unnees", 19], ["bees", 20],
      ["ikkees", 21], ["baees", 22], ["bais", 22], ["teis", 23], ["chaubees", 24], ["chobis", 24], ["pachees", 25], ["pachhis", 25], ["chhabees", 26], ["satais", 27],
      ["athais", 28], ["untees", 29], ["untis", 29], ["tees", 30], ["iktees", 31], ["batis", 32], ["tentis", 33], ["chontis", 34], ["pentis", 35], ["chhatis", 36],
      ["sentis", 37], ["artees", 38], ["untaalees", 39], ["chaalees", 40], ["iktalis", 41], ["biyaalees", 42], ["taintalis", 43], ["chawaalees", 44], ["paintalis", 45], ["chiyalis", 46],
      ["saintalis", 47], ["adtalis", 48], ["unchaas", 49], ["pachaas", 50], ["pachas", 50], ["ikyawan", 51], ["baawan", 52], ["tirpan", 53], ["chawan", 54], ["pachpan", 55],
      ["chhappan", 56], ["satawan", 57], ["athawan", 58], ["unsath", 59], ["saath", 60], ["iksath", 61], ["baasath", 62], ["tirsath", 63], ["chonsath", 64], ["painsath", 65],
      ["chhiyasath", 66], ["sarsath", 67], ["adsath", 68], ["unhattar", 69], ["sattar", 70], ["ikhattar", 71], ["bahattar", 72], ["tihattar", 73], ["chauhattar", 74], ["pachhattar", 75],
      ["chhihattar", 76], ["sathattar", 77], ["athhattar", 78], ["unaasi", 79], ["assi", 80], ["ikyaasi", 81], ["bayaasi", 82], ["tiraasi", 83], ["chauraasi", 84], ["pachasi", 85],
      ["chhiyaasi", 86], ["sattaasi", 87], ["atthaasi", 88], ["nawasi", 89], ["nabbe", 90], ["ikyanbe", 91], ["baanbe", 92], ["tiranbe", 93], ["chauranbe", 94], ["pachanbe", 95],
      ["chhiyanbe", 96], ["sattanbe", 97], ["atthanbe", 98], ["ninyanave", 99],
    ];
    for (const [word, value] of spellings) {
      expect(parseLine(`${word} doms eraser`)).toMatchObject({ qty: value, name: "doms eraser" });
      expect(parseLine(`do sau ${word} doms eraser`)).toMatchObject({ qty: 200 + value, name: "doms eraser" });
    }

    // Distinct pairs must never collide.
    expect(parseLine("saat doms eraser").qty).toBe(7);
    expect(parseLine("saath doms eraser").qty).toBe(60);
    expect(parseLine("pachas doms eraser").qty).toBe(50);
    expect(parseLine("pachasi doms eraser").qty).toBe(85);
    expect(parseLine("untis doms eraser").qty).toBe(29);
    expect(parseLine("unsath doms eraser").qty).toBe(59);
    expect(parseLine("sattar doms eraser").qty).toBe(70);
    expect(parseLine("satrah doms eraser").qty).toBe(17);
    expect(parseLine("chaubis doms eraser").qty).toBe(24);
    expect(parseLine("chhabbis doms eraser").qty).toBe(26);
    expect(parseLine("bais doms eraser").qty).toBe(22);
    expect(parseLine("bees doms eraser").qty).toBe(20);
    expect(parseLine("teis doms eraser").qty).toBe(23);
    expect(parseLine("tees doms eraser").qty).toBe(30);
  });

  test("reads everyday spellings that drop a nasal or shorten a vowel", () => {
    const spellings = [
      ["dus", 10], ["baais", 22], ["taitis", 33], ["chautis", 34], ["paitis", 35], ["saitis", 37], ["unchalis", 39], ["taitalis", 43], ["paitalis", 45], ["saitalis", 47],
      ["trepan", 53], ["chausath", 64], ["paisath", 65], ["pichattar", 75], ["satattar", 77], ["navve", 90], ["banave", 92], ["ninanve", 99],
    ];
    for (const [word, value] of spellings) {
      expect([word, parseLine(`${word} doms eraser`).qty]).toEqual([word, value]);
      expect([word, parseLine(`do sau ${word} doms eraser`).qty]).toEqual([word, 200 + value]);
    }
  });

  test("reads the everyday spellings in Hindi script", () => {
    const spellings = [
      ["छे", 6], ["छै", 6], ["ग्यारा", 11], ["बारा", 12], ["तेरा", 13], ["चौदा", 14], ["पंद्रा", 15], ["सोला", 16], ["सत्रा", 17], ["अठारा", 18], ["उनीस", 19], ["पचीस", 25], ["छबीस", 26], ["बियालीस", 42], ["पैंतालिस", 45],
      ["सतर", 70], ["असी", 80], ["बियासी", 82], ["नबे", 90], ["इक्यानबे", 91], ["बानबे", 92], ["तिरानबे", 93], ["चौरानबे", 94], ["पचानबे", 95], ["छियानबे", 96], ["सत्तानबे", 97], ["अट्ठानबे", 98], ["निन्यानबे", 99],
    ];
    for (const [word, value] of spellings) expect([word, read(`${word} रबर`).qty, read(`दो सौ ${word} रबर`).qty]).toEqual([word, value, 200 + value]);
    // It can also be "No".
    expect(read("नो रबर").qty).toBeNull();
  });

  test("asks when the word after sau could be two numbers, but not for item words", () => {
    for (const word of ["tera", "sath", "sat"]) expect([word, parseLine(`do sau ${word} doms eraser`).qty]).toEqual([word, null]);
    expect(parseLine("sau pan masala")).toMatchObject({ qty: 100, name: "pan masala" });
    expect(parseLine("sau star pencil")).toMatchObject({ qty: 100, name: "star pencil" });
  });

  test("leaves number visible when word after sau/hazaar/lakh or before paise is near-miss", () => {
    expect(parseLine("do sau pachyass doms eraser")).toEqual({
      raw: "do sau pachyass doms eraser", qty: null, unit: null, name: "do sau pachyass doms eraser", printed_price: null, rate: null,
    });
    expect(parseLine("ek hazaar chhatess natraj pencil")).toEqual({
      raw: "ek hazaar chhatess natraj pencil", qty: null, unit: null, name: "ek hazaar chhatess natraj pencil", printed_price: null, rate: null,
    });
    expect(parseLine("do lakh ninyave doms eraser")).toEqual({
      raw: "do lakh ninyave doms eraser", qty: null, unit: null, name: "do lakh ninyave doms eraser", printed_price: null, rate: null,
    });
    expect(parseLine("natraj pencil do rupaye pachyass paise")).toEqual({
      raw: "natraj pencil do rupaye pachyass paise", qty: null, unit: null, name: "natraj pencil do rupaye pachyass paise", printed_price: null, rate: null,
    });
    expect(parseLine("natraj pencil do sau pachyass rupaye")).toEqual({
      raw: "natraj pencil do sau pachyass rupaye", qty: null, unit: null, name: "natraj pencil do sau pachyass rupaye", printed_price: null, rate: null,
    });
    expect(parseLine("do sau pencil doms")).toMatchObject({ qty: 200, name: "pencil doms" });
    expect(parseLine("do sau doms eraser")).toMatchObject({ qty: 200, name: "doms eraser" });
  });

  test("handles punctuation, joined numbers/units/rates, and redundant pcs after dozen", () => {
    expect(parseLine("sau, doms rubber, paanch wala")).toEqual({
      raw: "sau, doms rubber, paanch wala", qty: 100, unit: null, name: "doms rubber", printed_price: 5, rate: null,
    });
    expect(parseLine("100 pcs. doms eraser")).toEqual({
      raw: "100 pcs. doms eraser", qty: 100, unit: "pcs", name: "doms eraser", printed_price: null, rate: null,
    });
    expect(parseLine("100 doms eraser.")).toMatchObject({ qty: 100, name: "doms eraser" });
    expect(parseLine("सौ रबर डोम्स।")).toMatchObject({ qty: 100, name: "रबर डोम्स" });
    expect(parseLine("100 doms eraser 5rs")).toMatchObject({ qty: 100, name: "doms eraser", rate: 5 });
    expect(parseLine("100 doms eraser 5₹")).toMatchObject({ qty: 100, name: "doms eraser", rate: 5 });
    expect(parseLine("100 doms eraser 5rupaye")).toMatchObject({ qty: 100, name: "doms eraser", rate: 5 });
    expect(parseLine("100pcs doms eraser")).toEqual({
      raw: "100pcs doms eraser", qty: 100, unit: "pcs", name: "doms eraser", printed_price: null, rate: null,
    });
    expect(parseLine("100x doms eraser")).toEqual({
      raw: "100x doms eraser", qty: 100, unit: null, name: "doms eraser", printed_price: null, rate: null,
    });
    expect(parseLine("3 dozen pcs doms pencil")).toEqual({
      raw: "3 dozen pcs doms pencil", qty: 36, unit: "pcs", name: "doms pencil", printed_price: null, rate: null,
    });
    expect(parseLine("1,200 A4 16x26 0.7mm (18%) M-Tech 5/- rate 2.23")).toEqual({
      raw: "1,200 A4 16x26 0.7mm (18%) M-Tech 5/- rate 2.23",
      qty: 1200,
      unit: null,
      name: "A4 16x26 0.7mm (18%) M-Tech",
      printed_price: 5,
      rate: 2.23,
    });
  });

  const read = (text) => { const { raw, ...rest } = parseLine(text); return rest; };

  test("a number next to a quantity stays with the item or the price", () => {
    const row = { qty: 100, unit: null, printed_price: null, rate: null };
    expect(read("sau 621 natraj pencil")).toEqual({ ...row, name: "621 natraj pencil" });
    expect(read("sau 8628 Sketch Book 50/-")).toEqual({ ...row, name: "8628 Sketch Book", printed_price: 50 });
    expect(read("do sau 045 reynolds pen")).toEqual({ ...row, qty: 200, name: "045 reynolds pen" });
    expect(read("sau 5 wala doms eraser")).toEqual({ ...row, name: "doms eraser", printed_price: 5 });
    expect(read("sau paanch wala doms eraser")).toEqual({ ...row, name: "doms eraser", printed_price: 5 });
    expect(read("सौ 5 वाला डोम्स रबर")).toEqual({ ...row, name: "डोम्स रबर", printed_price: 5 });
    expect(read("ek hazaar do sau paanch wala doms eraser")).toEqual({ ...row, qty: 1200, name: "doms eraser", printed_price: 5 });
    expect(read("sau paanch rupaye doms eraser")).toEqual({ ...row, name: "doms eraser", rate: 5 });
    expect(read("sau 50 paise doms eraser")).toEqual({ ...row, name: "doms eraser", rate: 0.5 });
    // With its own quantity elsewhere, "sau paanch wala" really is the 105 one.
    expect(read("sau paanch wala register 10 pcs")).toEqual({ ...row, qty: 10, unit: "pcs", name: "register", printed_price: 105 });
  });

  test("asks when a quantity could be read two ways", () => {
    expect(read("sau 25 natraj pencil")).toMatchObject({ qty: null, name: "sau 25 natraj pencil" });
    expect(read("100 sau doms eraser")).toMatchObject({ qty: null, name: "100 sau doms eraser" });
    expect(read("2 sau doms eraser")).toMatchObject({ qty: 200, name: "doms eraser" });
    expect(read("sau Four Flap File Delux")).toMatchObject({ qty: null, name: "sau Four Flap File Delux" });
    expect(read("100 Lac Stick")).toMatchObject({ qty: null, name: "100 Lac Stick" });
    expect(read("2 lakh doms eraser")).toMatchObject({ qty: null, name: "doms eraser" });
    expect(read("one hundred four doms eraser")).toMatchObject({ qty: 104, name: "doms eraser" });
  });

  test("words that only look like a quantity stay in the item name", () => {
    expect(read("045 reynolds pen")).toMatchObject({ qty: null, name: "045 reynolds pen" });
    expect(read("Lac Stick (Chapda) 200gm")).toMatchObject({ qty: null, name: "Lac Stick (Chapda) 200gm" });
    expect(read("half imperial paper")).toMatchObject({ qty: null, name: "half imperial paper" });
  });

  test("a printed price in paise, or with a currency mark, is no rate", () => {
    for (const [price, printed_price] of [["50 paise wala", 0.5], ["पचास पैसे वाला", 0.5], ["do rupaye pachaas paise wala", 2.5], ["rs.5 wala", 5], ["Rs 5 wala", 5], ["Rs. 5 wala", 5], ["₹5 wala", 5], ["₹5/-", 5], ["rs.5/-", 5], ["Rs 5/-", 5], ["5/-", 5]]) {
      expect([price, read(`100 pen ${price}`), rateUnclear(`100 pen ${price}`)]).toEqual([price, { qty: 100, unit: null, name: "pen", printed_price, rate: null }, false]);
    }
    expect(read("100 pen rs 5 wala rate 3")).toMatchObject({ name: "pen", printed_price: 5, rate: 3 });
    expect(rateUnclear("100 pen rate 5/-")).toBe(true);
  });

  test("paise that don't add up to an amount leave the rate empty", () => {
    for (const rate of ["2.50 rs 50 paise", "2 rupaye 100 paise", "2 rupaye 150 paise", "rate do pachaas paise", "rate 2 50 paise"]) {
      expect([rate, read(`10 pen ${rate}`).rate, rateUnclear(`10 pen ${rate}`)]).toEqual([rate, null, true]);
    }
    for (const [rate, value] of [["2 rupaye 50 paise", 2.5], ["rate do rupaye pachaas paise", 2.5], ["rate ₹2 50 paise", 2.5], ["rs 2 5 paise", 2.05], ["50 paise", 0.5]]) expect([rate, read(`10 pen ${rate}`).rate]).toEqual([rate, value]);
  });

  test("a rate said first reads the same with rs, Rs. and the sign as with rupaye", () => {
    for (const rate of ["5 rupaye", "5 rs", "5 Rs.", "5rs", "5₹", "₹5", "Rs. 5", "rs 5", "rate 5"]) {
      expect([rate, read(`${rate} 100 pen`)]).toEqual([rate, { qty: 100, unit: null, name: "pen", printed_price: null, rate: 5 }]);
      expect([rate, read(`${rate} 10 pcs pen`)]).toMatchObject([rate, { qty: 10, unit: "pcs", rate: 5 }]);
    }
    // 100 pens at 5, or 5 at 100.
    expect(read("100 rs 5 pen")).toMatchObject({ rate: null, name: "rs 5 pen" });
  });

  test("rs works before or after the rate, with or without paise", () => {
    expect(read("100 doms pen 2 rs 50 paise")).toMatchObject({ qty: 100, name: "doms pen", rate: 2.5 });
    expect(read("100 doms pen two rs fifty paise")).toMatchObject({ qty: 100, name: "doms pen", rate: 2.5 });
    expect(read("doms pen 5 rs 100 pcs")).toMatchObject({ qty: 100, unit: "pcs", name: "doms pen", rate: 5 });
    expect(read("100 doms pen rs 5")).toMatchObject({ qty: 100, name: "doms pen", rate: 5 });
    expect(read("100 rs 5 doms pen")).toMatchObject({ rate: null, name: "rs 5 doms pen" });
  });

  test("a comma is only trusted between thousands", () => {
    for (const [text, qty] of [["1,250 pen", 1250], ["12,50,000 pen", 1250000], ["1,25,000 pen", 125000], ["125,000 pen", 125000], ["1,250,000 pen", 1250000], ["1,250x pen", 1250], ["1,250pcs pen", 1250]]) {
      expect([text, read(text).qty, read(text).name]).toEqual([text, qty, "pen"]);
    }
    for (const text of ["1,5 pen", "2,50 pen", "12,5,000 pen", "1,2500 pen", "1250,000 pen", "1,5x pen", "1,5pcs pen", "0,125 pen"]) expect([text, read(text).qty]).toEqual([text, null]);
    for (const [text, rate] of [["10 pen rate 1,250", 1250], ["10 pen rate 1,25,000.50", 125000.5], ["10 pen ₹1,250", 1250], ["10 pen @1,250.75", 1250.75], ["10 pen 1,250rs", 1250]]) {
      expect([text, read(text)]).toEqual([text, { qty: 10, unit: null, name: "pen", printed_price: null, rate }]);
    }
    for (const text of ["10 pen rate 2,50", "10 pen ₹2,50", "10 pen @2,50", "10 pen rs.2,50", "10 pen 2,50 rupaye", "10 pen 2,50rs", "10 pen rate 1,5"]) expect([text, read(text).qty, read(text).rate]).toEqual([text, 10, null]);
  });

  test("a dot under a letter changes nothing, in either of its two forms", () => {
    const forms = (text) => [text, text.replace(/ढ\u093c/g, "\u095d").replace(/ज\u093c/g, "\u095b").replace(/ड\u093c/g, "\u095c")];
    for (const [text, expected] of [
      ["दो दर्ज\u093cन रबर", { qty: 24, unit: "pcs", name: "रबर" }], ["दो दरज\u093cन रबर", { qty: 24 }], ["10 पेन रेट ढ\u093cाई", { qty: 10, rate: 2.5 }], ["ढ\u093cाई सौ रबर", { qty: 250 }], ["ढाई सौ रबर", { qty: 250 }],
      ["साढ\u093cे तीन सौ रबर", { qty: 350 }], ["डेढ सौ रबर", { qty: 150 }], ["अड\u093cतीस रबर", { qty: 38 }], ["दो हज\u093cार रबर", { qty: 2000 }], ["दस पैक\u093cेट रबर", { qty: 10, unit: "packet" }],
    ]) for (const form of forms(text)) expect([form, read(form)]).toMatchObject([form, expected]);
  });

  test("a fraction of a hundred followed by more number words is no clear quantity", () => {
    for (const text of ["dedh sau pachaas rubber", "dhai sau pachaas rubber", "ढाई सौ पचास रबर", "paune do sau pachaas rubber", "dedh hazaar do sau rubber", "saade teen sau bees rubber"]) expect([text, read(text).qty]).toEqual([text, null]);
    for (const [text, qty, printed_price, rate] of [["dhai sau paanch wala rubber", 250, 5, null], ["dedh sau rubber", 150, null, null], ["dedh sau paanch rupaye rubber", 150, null, 5], ["dedh sau 621 rubber", 150, null, null]]) {
      expect([text, read(text)]).toMatchObject([text, { qty, printed_price, rate }]);
    }
  });

  test("English numbers with \"and\" or a hyphen", () => {
    for (const [text, qty] of [["one hundred and twenty five pens", 125], ["two hundred fifty-five pens", 255], ["Fifty-Five pens", 55], ["one thousand and five pens", 1005]]) expect([text, read(text)]).toMatchObject([text, { qty, name: "pens" }]);
    expect(read("one hundred and pens")).toMatchObject({ qty: 100, name: "and pens" });
  });

  test("so after a number word is sau, as the voice service writes it", () => {
    for (const [text, qty] of [["दो सो रबर", 200], ["तीन सो पचास रबर", 350], ["do so rubber", 200], ["बारह सो रबर", 1200]]) expect([text, read(text).qty]).toEqual([text, qty]);
    expect(read("10 natraj pencil छः सो इक्कीस").name).toBe("natraj pencil छः सौ इक्कीस");
    for (const text of ["सो रबर", "so rubber"]) expect([text, read(text).qty]).toEqual([text, null]);
  });

  test("a number never runs on past a comma or a full stop", () => {
    for (const text of ["Das, sau pencil", "दस, सौ पेंसिल", "do sau, pachaas pencil", "दो सौ। पचास पेंसिल", "दो सौ।पचास पेंसिल", "sau. do sau pencil", "das sau pencil", "दस सौ पेंसिल"]) expect([text, read(text).qty]).toEqual([text, null]);
    expect(read("rate do sau, pachaas pcs pencil")).toMatchObject({ qty: 50, unit: "pcs", rate: 200 });
    expect(read("pencil chhe sau, do darjan")).toMatchObject({ qty: 24, name: "pencil chhe sau" });
    expect(read("sau, paanch wala pencil")).toMatchObject({ qty: 100, printed_price: 5, name: "pencil" });
    expect(read("barah sau pencil").qty).toBe(1200);
  });

  test("a printed price that can't be one stays in the name", () => {
    for (const [text, name] of [["10 pen 0/-", "pen 0/-"], ["10 pen 2.555/-", "pen 2.555/-"], ["10 pen zero wala", "pen zero wala"]]) {
      expect([text, read(text)]).toEqual([text, { qty: 10, unit: null, name, printed_price: null, rate: null }]);
    }
  });

  test("a quantity may still come right after the rate", () => {
    for (const text of ["pen rate 5 100 pcs", "rate 5 100 pcs pen", "pen 5 rupaye 100 pcs"]) expect(read(text)).toEqual({ qty: 100, unit: "pcs", name: "pen", printed_price: null, rate: 5 });
    expect(read("pen rate 5 do darjan")).toMatchObject({ qty: 24, rate: 5 });
    for (const text of ["rate 5 100 pen", "5 rupaye 100 pen"]) expect(read(text)).toMatchObject({ qty: 100, name: "pen", rate: 5 });
  });

  test("a rate next to another number is not clear, however it was marked", () => {
    for (const rate of [
      "@2 pachaas", "@2 50", "₹2 पचास", "rs.2 पचास", "Rs 2 50", "rate rs.2 पचास", "rate @2 50", "rate do pachaas", "rate do, pachaas", "2 rupaye 50", "do rupaye pachaas",
      "do pachaas rupaye", "दो पचास रुपये", "2 50 rs", "do pachaas ke hisaab se", "2 50 ke rate se", "do pachaas paise", "rate 2 rate 3", "₹2 ₹3", "2 rupaye 3 rupaye",
    ]) {
      const text = `10 pen ${rate}`;
      expect([text, read(text).qty, read(text).rate, rateUnclear(text)]).toEqual([text, 10, null, true]);
    }
    // Said first, the same words leave the quantity open as well: 2 at ₹50, 5 at ₹50, or ₹2.50 and ₹5.50.
    for (const text of ["do pachaas rupaye pen", "5 rupaye 50 pen", "rate 2 50 pen", "₹2 50 pen"]) expect([text, read(text).qty, read(text).rate]).toEqual([text, null, null]);
    // A code, a large number or a unit is nobody's paise.
    for (const [text, rate] of [["10 natraj pencil 621 3 rupaye", 3], ["10 natraj pencil 621 50 rupaye", 50], ["10 pen 12 120 rupaye", 120], ["50 5 rupaye pen", 5], ["10 pen 2 rupaye 50 paise 621", 2.5]]) {
      expect([text, read(text).rate]).toEqual([text, rate]);
    }
  });

  test("a figure no bill could hold is asked for, not rounded", () => {
    expect(read("10 pen rate 1.005")).toMatchObject({ qty: 10, rate: null });
    expect(read("10 pen rate 4.35")).toMatchObject({ qty: 10, rate: 4.35 });
    expect(read("100 doms pen rate 10000000000").rate).toBeNull();
    expect(read("999999999999999999999 doms eraser").qty).toBeNull();
  });
});

describe("rupees and paise", () => {
  test.each([
    ["2 rupaye 05 paise", 2.05], ["₹2 ०५ पैसे", 2.05], ["2 rs 50p", 2.5], ["rs 2 50p", 2.5], ["2 rs 05p", 2.05], ["rate 2 rupees 05 paise", 2.05], ["2 rupaye 00 paise", 2], ["2 rupaye 05paise", 2.05], ["05 paise", 0.05], ["2 rupaye 50 paise", 2.5],
    ["rs.2 50p", 2.5], ["rs2 50p", 2.5], ["₹2 50p", 2.5], ["rs.2 50 paise", 2.5], ["@2 rupaye 50 paise", 2.5], ["rate rs.2 50 paise", 2.5], ["rs.2 पचास पैसे", 2.5], ["rate 50 paise", 0.5], ["₹50 paise", 0.5], ["rs.2", 2], ["rs.2.50", 2.5],
  ])("%s", (said, rate) => {
    expect(parseLine(`100 natraj 621 pencil ${said}`)).toMatchObject({ qty: 100, name: "natraj 621 pencil", rate });
  });
  test.each(["2 rupaye 005 paise", "2 rupaye kuch paise", "2 rupaye 150 paise", "rate 2 50p", "2 rupaye 5.5.5 paise"])("%s: no rate", (said) => {
    expect(parseLine(`100 natraj 621 pencil ${said}`).rate).toBeNull();
    expect(rateUnclear(`100 natraj 621 pencil ${said}`)).toBe(true);
  });
  test.each(["2 रुपये पैसे", "2 rs 150p", "rs.2 150p", "rs.2 paise", "₹2 paise", "₹12 पैसे", "2 rupaye 150 paise", "2 rupaye 005 paise", "rate 2 rupaye paise", "2.50 rs 50 paise"])("%s: no rate, and nothing of it in the name", (said) => {
    expect(parseLine(`100 natraj 621 pencil ${said}`)).toMatchObject({ qty: 100, name: "natraj 621 pencil", rate: null });
    expect(parseLine(`100 natraj ${said} 621 pencil`)).toMatchObject({ name: "natraj 621 pencil", rate: null });
    expect(rateUnclear(`100 natraj 621 pencil ${said}`)).toBe(true);
  });
  test("what is left of an amount leaves the rate empty", () => {
    for (const said of ["rate 2 point", "rate point 5", "rate do point paanch sau", "2 rupaye aur 50 paise", "rate 2 rupaye 50", "₹2.50p", "do point do paanch rupaye", "2 point 5"]) {
      const text = `100 natraj 621 pencil ${said}`;
      expect([said, parseLine(text).rate, rateUnclear(text)]).toEqual([said, null, true]);
    }
  });
  test("a point in an item's name, or in a size, is no amount", () => {
    expect(parseLine("10 Houser Gold Point Pen rate do point paanch")).toMatchObject({ name: "Houser Gold Point Pen", rate: 2.5 });
    expect(parseLine("10 RORITO FIBER POINT PEN 10/-")).toMatchObject({ name: "RORITO FIBER POINT PEN", printed_price: 10, rate: null });
    expect(parseLine("10 pencil lead 0 point 7 mm")).toMatchObject({ name: "pencil lead 0.7 mm", rate: null });
    expect([rateUnclear("10 pencil lead 0 point 7 mm"), rateUnclear("10 Houser Gold Point Pen")]).toEqual([false, false]);
    expect(parseLine("100 pencil do point paanch wali")).toMatchObject({ name: "pencil", printed_price: 2.5, rate: null });
    expect(parseLine("10 classmate copy 100ps")).toMatchObject({ rate: null, name: "classmate copy 100ps" });
  });
  test("words between them stay", () => {
    expect(parseLine("100 pencil 2 rupaye kuch paise")).toMatchObject({ name: "pencil 2 rupaye kuch paise", rate: null });
    expect(parseLine("10 pen 2 rupaye 20 pencil 50 paise").name).toContain("20 pencil");
  });
  test("a printed price in them, and a number of pages", () => {
    for (const [said, price] of [["2 rupaye 05 paise", 2.05], ["rs.2 50 paise", 2.5], ["rs 2 50 paise", 2.5], ["₹2 50 paise", 2.5], ["2 rs 50p", 2.5], ["50 paise", 0.5], ["rs.2", 2]]) {
      expect([said, parseLine(`100 pencil ${said} wali`)]).toMatchObject([said, { qty: 100, printed_price: price, rate: null, name: "pencil" }]);
    }
    expect(parseLine("10 50 paise wala pen")).toMatchObject({ qty: 10, printed_price: 0.5, name: "pen" });
    expect(parseLine("10 classmate copy 100p")).toMatchObject({ rate: null, name: "classmate copy 100p" });
    expect(parseLine("10 copy 80p 40 rs")).toMatchObject({ rate: 40, name: "copy 80p" });
    expect(parseLine("10 Reynolds 05 pen")).toMatchObject({ rate: null, name: "Reynolds 05 pen" });
  });
});

describe("a size in its everyday spellings", () => {
  test.each([
    "250 grams fevicol", "125 gms fevicol", "250 ग्राम्स फेविकोल", "2 kgs fevicol", "2 kilos fevicol", "2 किलोग्राम फेविकोल", "5 litres ink", "5 liter ink", "5 liters ink", "5 ltrs ink", "20 metres tape", "20 metre tape", "20 meters tape", "12 inches scale", "200 pgs copy", "200 पेजेस कॉपी", "15 cms scale",
  ])("%s: no quantity", (text) => {
    expect(parseLine(text)).toMatchObject({ qty: null, name: text });
    expect(parseLine(`10 ${text}`)).toMatchObject({ qty: 10, name: text });
  });
  test("is the same size, and what is counted stays", () => {
    for (const [a, b] of [["250 grams", "0.25 kg"], ["2 kgs", "2000 gm"], ["5 liters", "5000 ml"], ["20 metres", "20 mtr"], ["200 pgs", "200 page"], ["15 cms", "150 mm"]]) expect([a, numbersIn(a)[0].value, numbersIn(a)[0].measure]).toEqual([a, numbersIn(b)[0].value, numbersIn(b)[0].measure]);
    for (const [text, qty] of [["2 inches tape", 2], ["10 pages marker", 10], ["10 inch tape", 10]]) expect([text, parseLine(text).qty]).toEqual([text, qty]);
  });
});

describe("an amount that is not the price of one", () => {
  const read = (text) => { const { qty, unit, rate } = parseLine(text); return [qty, unit, rate, rate === null && rateUnclear(text)]; };
  test.each([
    "10 pencil total 30 rupaye", "10 pencil 30 rupaye total", "10 pencil kul 30", "10 pencil total rate 30", "10 pencil total ka 30 rupaye", "10 pencil sab ka 30 rupaye", "10 pencil sab milake tees rupaye", "10 pencil कुल तीस रुपये", "10 पेंसिल सब मिलाकर 30 रुपये",
    "10 pencil 30 rupaye packet", "10 pencil 30 rupaye ka packet", "10 pencil 30 ka packet", "10 pencil 30 rupaye per dozen", "10 pencil rs 30/pkt", "10 pencil 30/packet", "10 pencil packet ka rate 30", "10 pencil packet 30 rupaye", "10 pencil 30 rupaye ek packet",
    "10 fevicol 60 rupaye kilo", "10 fevicol kilo ka rate 60", "10 pencil 30 rupaye saikda", "10 pencil 30 रुपये दर्जन", "10 pencil 30 rupaye ke chaar", "10 pcs pencil 30 rupaye packet",
  ])("%s: no rate, and the saved one doesn't come in", (text) => {
    expect(read(text)).toEqual([10, text.includes("pcs") ? "pcs" : null, null, true]);
  });
  test("a line without a unit counts pieces", () => {
    for (const end of ["3 rupaye piece", "3 rupaye pc", "3 rupaye pcs", "3 rupaye nag", "3 rupaye per piece", "3 rupaye ka piece", "3 rupaye ek piece", "piece ka rate 3", "rate 3 piece", "3 rupaye each", "3 rupaye ek", "each 3 rupaye", "ek ka 3 rupaye", "per piece 3 rupaye", "₹3/pc", "3 रुपये पीस", "3 रुपये नग", "3 रुपये एक"]) {
      const { qty, unit, name, rate } = parseLine(`10 natraj pencil ${end}`);
      expect([end, qty, unit, name, rate]).toEqual([end, 10, null, "natraj pencil", 3]);
    }
    // Right before a price "ek" is a number: "Doms Velcro Book Part 1".
    for (const end of ["ek rate 3", "एक रेट तीन रुपये", "ek 3 rupaye"]) expect([end, parseLine(`10 velcro book part ${end}`)]).toMatchObject([end, { name: `velcro book part ${end.split(" ")[0]}`, rate: 3 }]);
    // "30 rupaye ke" may be the price of all ten, so its words stay to be asked about.
    expect(parseLine("10 natraj pencil 30 rupaye ke").name).toBe("natraj pencil ke");
    expect(parseLine("natraj pencil 30 rupaye ek packet")).toMatchObject({ qty: 1, unit: "packet", rate: 30 });
  });
  test("ek before anything else is a count, as 1 is", () => {
    for (const end of ["3 rupaye ek marker", "3 rupaye ek cello marker", "rate 3 ek marker", "3 rupaye ek packet marker", "3 rupaye ek piece marker", "3 rupaye ka ek marker", "3 rupaye ke ek marker", "तीन रुपये एक मार्कर", "₹3 ek marker", "3 rupaye ek darjan marker", "3 rupaye ek sau marker"]) {
      const [ek, one] = [end, end.replace(/ ek /, " 1 ").replace(" एक ", " 1 ")].map((said) => { const { raw, ...line } = parseLine(`10 pen ${said}`); return line; });
      expect([end, ek]).toEqual([end, one]);
      expect([end, /marker|मार्कर/.test(ek.name) && !/^(?:pen|pen marker)$/.test(ek.name)]).toEqual([end, true]);
    }
    // "Each" closes the price. What comes after it is something else, so the word stays between the two.
    for (const each of ["each", "per", "har", "prati", "हर"]) expect([each, parseLine(`10 pen 3 rupaye ${each} marker`).name]).toEqual([each, `pen ${each} marker`]);
    for (const end of ["3 rupaye har ek", "3 rupaye har ek piece", "3 rupaye per piece", "3 rupaye ek ka", "ek ka 3 rupaye"]) expect([end, parseLine(`10 pen ${end}`)]).toMatchObject([end, { name: "pen", rate: 3 }]);
  });
  test("said first", () => {
    for (const text of ["kul 30 rupaye 10 pencil", "total 30 10 pcs pencil", "30 rupaye packet pencil"]) expect([text, ...read(text).slice(2)]).toEqual([text, null, true]);
  });
  test("never 120 pieces at the price of a dozen", () => {
    for (const text of ["10 darjan pencil 30 rupaye darjan", "10 darjan pencil 30 ka darjan", "10 darjan pencil darjan ka 30 rupaye", "pencil 10 darjan 30 rupaye", "10 दर्जन पेंसिल 30 रुपये दर्जन"]) expect([text, ...read(text)]).toEqual([text, 120, "pcs", null, true]);
  });
  test("the line's own unit agrees", () => {
    for (const [text, ...want] of [
      ["10 packet pencil 30 rupaye packet", 10, "packet", 30], ["10 pkt pencil 30 rupaye per packet", 10, "packet", 30], ["10 पैकेट पेंसिल 30 रुपये पैकेट", 10, "packet", 30], ["10 packet pencil packet ka rate 30", 10, "packet", 30], ["10 packet pencil rs 30/pkt", 10, "packet", 30],
      ["10 darjan pencil 3 rupaye piece", 120, "pcs", 3], ["10 pcs pencil 3 rupaye piece", 10, "pcs", 3], ["pencil 10 packet 30 rupaye", 10, "packet", 30], ["pencil 30 rupaye 10 packet", 10, "packet", 30], ["pencil rate 30 rupaye ek packet", 1, "packet", 30],
      // No unit beside the amount.
      ["3 darjan classmate copy rate 40", 36, "pcs", 40], ["10 geometry box 45 rupaye", 10, null, 45], ["10 pencil box rate 45", 10, null, 45], ["rate 5, 100 pcs pencil", 100, "pcs", 5], ["10 fevicol 250 gm 60 rupaye", 10, null, 60], ["10 pencil rate 3 rupaye ke hisaab se", 10, null, 3],
    ]) expect([text, ...read(text).slice(0, 3)]).toEqual([text, ...want]);
    expect(parseLine("10 packet pencil 30 rupaye packet").name).toBe("pencil");
    // A refused one stays in the name: it may be the item's.
    expect(parseLine("10 file lever 30 rupaye box")).toMatchObject({ name: "file lever box", rate: null });
    expect(read("10 natraj pencil total 30/-")).toEqual([10, null, null, true]);
  });
});
