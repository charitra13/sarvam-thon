import { NextResponse } from "next/server";
import { signedIn } from "../../../lib/auth.js";
import { transcribe } from "../../../lib/sarvam.js";

// A 28 second WAV is about 0.9 MB.
const MAX_BYTES = 1.5 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
// What browsers record, with or without a codec after it.
const RECORDED = /^audio\/(webm|mp4|wav|ogg|mpeg|aac)\s*(;|$)/;

// Trying again can't help with these, so the log says what will.
const REFUSED = { 402: "Sarvam credit is used up, add credit to bring voice back", 401: "Sarvam refused the key", 403: "Sarvam refused the key" };

const UNAVAILABLE = "Voice is not available right now. Type the line instead.";

const refuse = (status, error) => NextResponse.json({ error }, { status });

// Null once the recording is too big. The length the browser claims is not trusted.
async function readAudio(request, type, signal) {
  const reader = request.body?.getReader();
  const letGo = () => reader?.cancel().catch(() => {});
  signal.addEventListener("abort", letGo); // also ends a read that is still waiting
  const chunks = [];
  let size = 0;
  for (let part; reader && !(part = await reader.read()).done;) {
    size += part.value.byteLength;
    if (size > MAX_BYTES) {
      letGo();
      return null;
    }
    chunks.push(part.value);
  }
  signal.throwIfAborted();
  return new Blob(chunks, { type });
}

export async function POST(request) {
  if (!(await signedIn())) return refuse(401, "Sign in first");

  const type = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!RECORDED.test(type)) return refuse(415, "This browser's recording can't be used. Type the line instead.");
  const key = process.env.SARVAM_API_KEY;
  if (!key) {
    console.error("Voice failed: SARVAM_API_KEY is not set.");
    return refuse(503, UNAVAILABLE);
  }

  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const audio = await readAudio(request, type, signal);
    if (!audio) return refuse(413, "That recording is too long. Say one line at a time.");
    if (!audio.size) return refuse(400, "Nothing was recorded. Try again.");

    const { text, requestId } = await transcribe({ audio, key, fetch, signal });
    console.log(`Voice: Sarvam answered 200, request ${requestId}.`);
    return NextResponse.json({ text });
  } catch (error) {
    const { status, requestId } = error;
    // Not error.message: one about a bad header quotes the key.
    console.error(`Voice failed: ${REFUSED[status] ?? error.cause?.code ?? error.name}. Status ${status ?? "none"}, request ${requestId ?? "none"}.`);
    if (REFUSED[status]) return refuse(503, UNAVAILABLE);
    if (signal.aborted) return refuse(504, "Writing that line took too long. Try again, or type it.");
    return refuse(502, "Could not write that line. Try again, or type it.");
  }
}
