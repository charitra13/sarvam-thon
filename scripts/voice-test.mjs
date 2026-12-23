// Shows what Sarvam hears in real recordings, and what the app would make of it, in each output mode.
//
//   SARVAM_API_KEY=... bun scripts/voice-test.mjs <folder> <list.txt>
//
// The list has one recording on each line, then what it says: "line 01.m4a  sau rubber Doms paanch wala".
// Every recording is sent 6 times, so 30 of them cost about ₹8. Keep recordings outside the repo.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildIndex } from "../lib/catalog.js";
import { draftLine } from "../lib/match.js";
import { KEYTERMS, transcribe } from "../lib/sarvam.js";
import { readSpoken } from "../lib/spoken.js";

const MODES = ["verbatim", "translit", "codemix"];
const TYPES = { m4a: "audio/mp4", mp4: "audio/mp4", mp3: "audio/mpeg", wav: "audio/wav", webm: "audio/webm", ogg: "audio/ogg", opus: "audio/opus", aac: "audio/aac" };

function stop(message) {
  console.error(message);
  process.exit(1);
}

const [folder, list] = process.argv.slice(2);
const key = process.env.SARVAM_API_KEY;
if (!folder || !list) stop("Usage: SARVAM_API_KEY=... bun scripts/voice-test.mjs <folder> <list.txt>");
if (!key) stop("Set SARVAM_API_KEY first.");

// Read everything before the first request, so a typing mistake in the list costs nothing.
const recordings = readFileSync(list, "utf8").split("\n").filter((line) => line.trim()).map((line) => {
  const [, file, says] = /^\s*(.+?\.(?:m4a|mp4|mp3|wav|webm|ogg|opus|aac))[\s,;:]+(.+)$/i.exec(line) ?? stop(`Can't read this line of the list: ${line}`);
  try {
    return { file, says, audio: new Blob([readFileSync(join(folder, file))], { type: TYPES[file.split(".").at(-1).toLowerCase()] }) };
  } catch {
    return stop(`Can't open ${join(folder, file)}`);
  }
});

const catalog = JSON.parse(readFileSync(new URL("../tests/fixtures/catalog.json", import.meta.url), "utf8"));
const index = buildIndex(catalog.map(([id, sku, name, category, unit, sell_price]) => ({ id, sku, name, category, unit, sell_price })));

function describe(action) {
  if (action.type !== "line") return `${action.type} ${action.n ?? action.qty ?? action.unit_price ?? action.name ?? ""}`.trim();
  const { qty, unit, name, unit_price, status, choices } = draftLine(index, action.text);
  const asks = status === "sure" ? "" : ` | asks: ${choices.map((item) => item.name).join(" / ") || "no match"}`;
  return `${qty ?? "?"} ${unit ?? ""} | ${name} | rate ${unit_price ?? "?"}${asks}`;
}

for (const { file, says, audio } of recordings) {
  console.log(`\n${file}: ${says}`);
  for (const mode of MODES) {
    for (const keyterms of [KEYTERMS, []]) {
      const started = performance.now();
      const result = await transcribe({ audio, key, fetch, mode, keyterms }).catch((error) => ({ error }));
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      const label = `  ${mode.padEnd(8)} ${keyterms.length ? "keyterms   " : "no keyterms"} ${seconds}s `;
      if (result.error) {
        console.log(`${label} failed, status ${result.error.status ?? "none"}, request ${result.error.requestId ?? "none"}`);
        continue;
      }
      const made = readSpoken(result.text, { index, hasQuestion: true, hasLastRow: true }).map(describe);
      console.log(`${label} "${result.text}"`);
      for (const line of made.length ? made : ["nothing"]) console.log(`      ${line}`);
    }
  }
}
