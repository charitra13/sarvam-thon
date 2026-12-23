import { describe, expect, test } from "bun:test";
import { parseLine } from "../lib/line.js";

describe("a rate said with its currency sign", () => {
  test.each([
    ["3 दर्जन Classmate copy rate ₹40", 36, "Classmate copy", 40],
    ["३ दर्जन क्लासमेट कॉपी रेट ₹40", 36, "क्लासमेट कॉपी", 40],
    ["10 natraj pencil rate rs 2.50", 10, "natraj pencil", 2.5],
    ["10 natraj pencil rate Rs. 40", 10, "natraj pencil", 40],
    ["10 natraj pencil @ ₹ 40", 10, "natraj pencil", 40],
  ])("%s", (text, qty, name, rate) => {
    expect(parseLine(text)).toMatchObject({ qty, name, rate });
  });
});
