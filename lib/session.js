import { createHash, createHmac, scryptSync, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "munshi_session";
export const SESSION_DAYS = 30;

const MIN_PASSWORD_LENGTH = 12;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const KEY_SALT = "munshi-session-key-v1";

let cachedPassword = null;
let cachedKey = null;

export function isConfigured() {
  const password = process.env.SHOP_PASSWORD;
  return typeof password === "string" && password.length >= MIN_PASSWORD_LENGTH;
}

const digest = (value) => createHash("sha256").update(value).digest();

function signingKey() {
  const password = process.env.SHOP_PASSWORD;
  if (password !== cachedPassword || !cachedKey) {
    cachedKey = scryptSync(password, KEY_SALT, 32);
    cachedPassword = password;
  }
  return cachedKey;
}

const sign = (payload) => createHmac("sha256", signingKey()).update(payload).digest("base64url");

export function isPassword(input) {
  if (!isConfigured() || typeof input !== "string") return false;
  return timingSafeEqual(digest(input), digest(process.env.SHOP_PASSWORD));
}

export function createSession(now = Date.now()) {
  if (!isConfigured()) throw new Error("SHOP_PASSWORD is not configured");
  const expiresAt = String(now + SESSION_MS);
  return `${expiresAt}.${sign(expiresAt)}`;
}

export function isValidSession(token, now = Date.now()) {
  if (!isConfigured() || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expiresAt, sig] = parts;
  if (!/^[1-9]\d*$/.test(expiresAt) || !sig) return false;
  const exp = Number(expiresAt);
  if (!Number.isSafeInteger(exp) || !(exp > now && exp <= now + SESSION_MS)) return false;
  const expected = Buffer.from(sign(expiresAt));
  const actual = Buffer.from(sig);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
