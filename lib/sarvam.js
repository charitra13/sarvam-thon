import { setTimeout } from "node:timers/promises";

// The only place that calls Sarvam: https://docs.sarvam.ai/api-reference/speech-to-text/transcribe.md
const ENDPOINT = "https://api.sarvam.ai/speech-to-text";
const MODEL = "saaras:v4";

// Writes numbers as words, so "do sau, paanch wala" can't come back as 205.
export const MODE = "verbatim";

// Brands that appear most in the stationery items. At most 50, each up to 64 characters.
export const KEYTERMS = [
  "Doms", "Camlin", "Sangam", "Flair", "Unomax", "Paras", "Chawla", "Premier", "Shivalal", "Elkos", "Apsara",
  "Luxor", "Natraj", "Hauser", "Linc", "Montex", "Cello", "Kangaro", "Pentonic", "Reynolds", "Rorito",
];

const BUSY = new Set([429, 500, 502, 503]);
const RETRY_AFTER_MS = 500;

// Throws an error with Sarvam's status and request id when there are no words to give back.
export async function transcribe({ audio, key, fetch, mode = MODE, keyterms = KEYTERMS, signal }) {
  // The browser's own type can carry a codec, and Sarvam lists plain types only.
  const type = audio.type.split(";")[0].trim();
  const body = new FormData();
  body.set("file", new Blob([audio], { type }), `clip.${type.split("/")[1]}`);
  body.set("model", MODEL);
  body.set("mode", mode);
  body.set("language_code", "hi-IN");
  if (keyterms.length) body.set("keyterms", JSON.stringify(keyterms));

  const ask = () => fetch(ENDPOINT, { method: "POST", headers: { "api-subscription-key": key }, body, signal });
  let response = await ask();
  if (BUSY.has(response.status)) {
    await setTimeout(RETRY_AFTER_MS, undefined, { signal });
    response = await ask();
  }

  const data = await response.json().catch(() => null);
  const requestId = data?.request_id ?? data?.error?.request_id ?? null;
  if (!response.ok || typeof data?.transcript !== "string") {
    throw Object.assign(new Error(`Sarvam answered ${response.status}`), { status: response.status, requestId });
  }
  return { text: data.transcript, requestId };
}
