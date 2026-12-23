import { describe, expect, test } from "bun:test";
import { parseLine } from "../lib/line.js";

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
    expect(parseLine("ek lakh doms eraser")).toMatchObject({ qty: 100000, name: "doms eraser" });
    expect(parseLine("tin box doms crayons")).toMatchObject({ qty: null, unit: null, name: "tin box doms crayons" });
    expect(parseLine("10 camlin 2 p ink")).toMatchObject({ qty: 10, name: "camlin 2 p ink", rate: null });
  });
});
