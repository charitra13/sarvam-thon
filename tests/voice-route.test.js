import { describe, expect, test } from "bun:test";
import { transcribe } from "../lib/sarvam.js";

const reply = (status, body, headers) => new Response(JSON.stringify(body), { status, headers });
const heard = (transcript) => reply(200, { request_id: "req-1", transcript, language_code: "hi-IN" });

// Answers with each reply in turn and keeps what was asked.
function fakeFetch(...replies) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, ...init });
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetch, calls };
}

const clip = new Blob(["sau rubber"], { type: "audio/webm;codecs=opus" });

describe("asking Sarvam", () => {
  test("sends the clip the way its reference describes and gives back the words", async () => {
    const { fetch, calls } = fakeFetch(heard("सौ rubber Doms पांच वाला"));
    const result = await transcribe({ audio: clip, key: "test-key", fetch });
    expect(result).toEqual({ text: "सौ rubber Doms पांच वाला", requestId: "req-1" });

    expect(calls).toHaveLength(1);
    const [{ url, method, headers, body }] = calls;
    expect(url).toBe("https://api.sarvam.ai/speech-to-text");
    expect(method).toBe("POST");
    expect(headers).toEqual({ "api-subscription-key": "test-key" });
    expect(body.get("model")).toBe("saaras:v4");
    expect(body.get("mode")).toBe("verbatim");
    expect(body.get("language_code")).toBe("hi-IN");
    const keyterms = JSON.parse(body.get("keyterms"));
    expect(keyterms.slice(0, 3)).toEqual(["Doms", "Camlin", "Sangam"]);
    expect(keyterms).toHaveLength(21);
    const file = body.get("file");
    expect(await file.text()).toBe("sau rubber");
    // Sarvam checks the type of the file part, and lists plain types only.
    expect(file.type).toBe("audio/webm");
    expect(file.name).toBe("clip.webm");
  });

  test("lets the voice test try another mode, with or without keyterms", async () => {
    const { fetch, calls } = fakeFetch(heard("sau rubber"));
    await transcribe({ audio: clip, key: "test-key", fetch, mode: "translit", keyterms: [] });
    expect(calls[0].body.get("mode")).toBe("translit");
    expect(calls[0].body.has("keyterms")).toBe(false);
  });
});

describe("when Sarvam does not answer with words", () => {
  const failure = (status, code) => reply(status, { error: { request_id: "req-bad", message: "Something internal", code } });

  test("tries once more when it is busy or broken", async () => {
    for (const status of [429, 500, 502, 503]) {
      const { fetch, calls } = fakeFetch(failure(status, "rate_limit_exceeded_error"), heard("sau rubber"));
      expect((await transcribe({ audio: clip, key: "test-key", fetch })).text).toBe("sau rubber");
      expect(calls).toHaveLength(2);
      expect(await calls[1].body.get("file").text()).toBe("sau rubber");
    }
  });

  test("gives up after the second try, with the status and request id", async () => {
    const { fetch, calls } = fakeFetch(failure(503, "model_overloaded"), failure(429, "rate_limit_exceeded_error"), heard("late"));
    const error = await transcribe({ audio: clip, key: "test-key", fetch }).catch((e) => e);
    expect(error).toMatchObject({ status: 429, requestId: "req-bad" });
    expect(calls).toHaveLength(2);
  });

  test("does not try again when trying again can't help", async () => {
    for (const status of [400, 402, 403, 422]) {
      const { fetch, calls } = fakeFetch(failure(status, "invalid_request_error"), heard("late"));
      expect(await transcribe({ audio: clip, key: "test-key", fetch }).catch((error) => error)).toMatchObject({ status, requestId: "req-bad" });
      expect(calls).toHaveLength(1);
    }
  });

  test("copes with an error page and with an answer that has no transcript", async () => {
    const page = fakeFetch(new Response("<html>Bad gateway</html>", { status: 504 }));
    expect(await transcribe({ audio: clip, key: "test-key", fetch: page.fetch }).catch((error) => error)).toMatchObject({ status: 504, requestId: null });
    const empty = fakeFetch(reply(200, { request_id: "req-2" }));
    expect(await transcribe({ audio: clip, key: "test-key", fetch: empty.fetch }).catch((error) => error)).toMatchObject({ status: 200, requestId: "req-2" });
  });

  test("stops waiting when the caller's time is up, and passes that limit to every try", async () => {
    const signal = AbortSignal.timeout(20);
    const { fetch, calls } = fakeFetch(failure(503, "model_overloaded"), heard("late"));
    const started = Date.now();
    const error = await transcribe({ audio: clip, key: "test-key", fetch, signal }).catch((e) => e);
    expect(error.name).toBe("AbortError");
    expect(Date.now() - started).toBeLessThan(300);
    expect(calls).toHaveLength(1);
    expect(calls[0].signal).toBe(signal);
  });
});
