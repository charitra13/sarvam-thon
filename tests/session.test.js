import { beforeEach, describe, expect, test } from "bun:test";
import {
  SESSION_COOKIE,
  SESSION_DAYS,
  createSession,
  isConfigured,
  isPassword,
  isValidSession,
} from "../lib/session.js";

const SECRET = "correct-horse-battery";

beforeEach(() => {
  process.env.SHOP_PASSWORD = SECRET;
});

describe("configuration", () => {
  test("exports session constants and reports configured only for 12+ character password", () => {
    expect(SESSION_COOKIE).toBe("mnemon_session");
    expect(SESSION_DAYS).toBe(30);
    expect(isConfigured()).toBe(true);

    process.env.SHOP_PASSWORD = "short";
    expect(isConfigured()).toBe(false);

    process.env.SHOP_PASSWORD = "elevenchars";
    expect(isConfigured()).toBe(false);

    process.env.SHOP_PASSWORD = "twelve-chars";
    expect(isConfigured()).toBe(true);

    delete process.env.SHOP_PASSWORD;
    expect(isConfigured()).toBe(false);
  });
});

describe("isPassword", () => {
  test("matches configured password and rejects wrong, different-length, non-string, or unconfigured input", () => {
    expect(isPassword(SECRET)).toBe(true);
    expect(isPassword("wrong-horse-battery!!")).toBe(false);
    expect(isPassword("short")).toBe(false);
    expect(isPassword(`${SECRET}-much-longer-value`)).toBe(false);
    expect(isPassword("")).toBe(false);
    expect(isPassword(null)).toBe(false);
    expect(isPassword(undefined)).toBe(false);
    expect(isPassword(123456789012)).toBe(false);

    process.env.SHOP_PASSWORD = "short";
    expect(isPassword("short")).toBe(false);

    delete process.env.SHOP_PASSWORD;
    expect(isPassword("")).toBe(false);
    expect(isPassword(undefined)).toBe(false);
  });
});

describe("sessions", () => {
  const NOW = 1_700_000_000_000;
  const DAY_MS = 24 * 60 * 60 * 1000;

  test("accepts a fresh token before expiry and rejects it at or after expiry", () => {
    const token = createSession(NOW);
    expect(typeof token).toBe("string");
    expect(isValidSession(token, NOW)).toBe(true);
    expect(isValidSession(token, NOW + SESSION_DAYS * DAY_MS - 1)).toBe(true);
    expect(isValidSession(token, NOW + SESSION_DAYS * DAY_MS)).toBe(false);
    expect(isValidSession(token, NOW + SESSION_DAYS * DAY_MS + 1000)).toBe(false);
  });

  test("rejects missing, malformed, and non-string tokens without throwing", () => {
    const token = createSession(NOW);
    for (const bad of [
      undefined,
      null,
      "",
      "not-a-token",
      ".onlysig",
      `${NOW}.`,
      `${token}.extra`,
      `0${token}`,
      `+${token}`,
      "NaN.sig",
      12345,
      {},
      [],
    ]) {
      expect(isValidSession(bad, NOW)).toBe(false);
    }
  });

  test("rejects tampered expiry keeping the signature and tampered signature", () => {
    const token = createSession(NOW);
    const [exp, sig] = token.split(".");
    const longerExp = String(Number(exp) + 1000);
    expect(isValidSession(`${longerExp}.${sig}`, NOW)).toBe(false);

    const flippedChar = sig[0] === "A" ? "B" : "A";
    expect(isValidSession(`${exp}.${flippedChar}${sig.slice(1)}`, NOW)).toBe(false);
  });

  test("a login still works when the next server's clock is slightly behind", () => {
    const token = createSession(NOW + 1000);
    expect(isValidSession(token, NOW)).toBe(true);
  });

  test("rejects a token made under a different password", () => {
    const token = createSession(NOW);
    process.env.SHOP_PASSWORD = "a-different-shop-password";
    expect(isValidSession(token, NOW)).toBe(false);
  });

  test("fails closed for sessions when password is unset or shorter than 12 characters", () => {
    const token = createSession(NOW);
    process.env.SHOP_PASSWORD = "short";
    expect(isValidSession(token, NOW)).toBe(false);
    expect(() => createSession(NOW)).toThrow();

    delete process.env.SHOP_PASSWORD;
    expect(isValidSession(token, NOW)).toBe(false);
    expect(() => createSession(NOW)).toThrow();
  });
});
