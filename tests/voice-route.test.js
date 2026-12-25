import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { transcribe } from "../lib/sarvam.js";
import { SESSION_COOKIE, createSession } from "../lib/session.js";

let session;
mock.module("next/headers", () => ({
  cookies: async () => ({ get: (name) => (name === SESSION_COOKIE && session ? { value: session } : undefined) }),
}));
const { POST } = await import("../app/api/voice/route.js");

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

describe("POST /api/voice", () => {
  const realFetch = globalThis.fetch;
  let logs;

  beforeEach(() => {
    process.env.SHOP_PASSWORD = "correct-horse-battery";
    process.env.SARVAM_API_KEY = "test-key";
    session = createSession();
    logs = ["log", "warn", "error"].map((level) => spyOn(console, level).mockImplementation(() => {}));
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    mock.restore();
  });

  const logged = () => logs.flatMap((log) => log.mock.calls).flat().join(" ");

  function answerWith(...replies) {
    const { fetch, calls } = fakeFetch(...replies);
    globalThis.fetch = fetch;
    return calls;
  }

  const post = async (body, type = "audio/webm;codecs=opus") => {
    const response = await POST(new Request("http://localhost/api/voice", {
      method: "POST",
      body,
      duplex: "half",
      headers: type ? { "Content-Type": type } : {},
    }));
    return [response.status, await response.json()];
  };

  test("gives back what was heard, and never logs it or the key", async () => {
    const calls = answerWith(heard("सौ रबर"));
    expect(await post("sau rubber")).toEqual([200, { text: "सौ रबर" }]);
    expect(calls[0].headers["api-subscription-key"]).toBe("test-key");
    expect(await calls[0].body.get("file").text()).toBe("sau rubber");
    expect(logged()).toContain("200");
    expect(logged()).toContain("req-1");
    expect(logged()).not.toContain("रबर");
    expect(logged()).not.toContain("test-key");
  });

  test("asks for a sign-in before anything else", async () => {
    session = null;
    const calls = answerWith(heard("sau rubber"));
    expect(await post("sau rubber")).toEqual([401, { error: "Sign in first" }]);
    expect(calls).toHaveLength(0);
  });

  test("takes what browsers record, and nothing that isn't audio", async () => {
    for (const type of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/mp4;codecs=mp4a.40.2", "audio/wav", "Audio/WAV", "audio/ogg; codecs=opus", "audio/mpeg", "audio/aac"]) {
      answerWith(heard("sau rubber"));
      expect(await post("sau rubber", type)).toEqual([200, { text: "sau rubber" }]);
    }
    const refused = [415, { error: "This browser's recording can't be used. Type the line instead." }];
    for (const type of ["video/mp4", "text/plain", "application/json", "audio/", "xaudio/wav", "audio/midi", "audio/webmx", "audio/x-ms-wma;codecs=opus", null]) {
      const calls = answerWith(heard("sau rubber"));
      expect(await post(new TextEncoder().encode("sau rubber"), type)).toEqual(refused);
      expect(calls).toHaveLength(0);
    }
  });

  test("measures the recording itself, so a missing or false length changes nothing", async () => {
    const megabytes = (n) => new ReadableStream({
      pull(controller) {
        if (n <= 0) return controller.close();
        controller.enqueue(new Uint8Array(524288));
        n -= 0.5;
      },
    });
    answerWith(heard("sau rubber"));
    expect(await post(megabytes(1.5))).toEqual([200, { text: "sau rubber" }]);

    const calls = answerWith(heard("sau rubber"));
    const tooLong = [413, { error: "That recording is too long. Say one line at a time." }];
    expect(await post(megabytes(2))).toEqual(tooLong);
    expect(await post(new Uint8Array(1572865))).toEqual(tooLong);
    expect(calls).toHaveLength(0);
  });

  test("stops reading once a recording is too big", async () => {
    let pulls = 0;
    const endless = new ReadableStream({ pull(controller) { pulls += 1; controller.enqueue(new Uint8Array(524288)); } });
    expect((await post(endless))[0]).toBe(413);
    expect(pulls).toBeLessThan(8);
  });

  test("says when nothing was recorded", async () => {
    const calls = answerWith(heard(""));
    expect(await post(new Uint8Array(0))).toEqual([400, { error: "Nothing was recorded. Try again." }]);
    expect(await post(null)).toEqual([400, { error: "Nothing was recorded. Try again." }]);
    expect(calls).toHaveLength(0);
  });

  const failure = (status) => reply(status, { error: { request_id: "req-bad", message: "insufficient_quota_error details", code: "x" } });
  const unavailable = [503, { error: "Voice is not available right now. Type the line instead." }];

  test("says voice is unavailable when the credit is used up or the key is refused, and logs which", async () => {
    let calls = answerWith(failure(402), heard("late"));
    expect(await post("sau rubber")).toEqual(unavailable);
    expect(calls).toHaveLength(1);
    expect(logged()).toContain("Sarvam credit is used up");
    expect(logged()).toContain("402");
    expect(logged()).toContain("req-bad");

    answerWith(failure(403));
    expect(await post("sau rubber")).toEqual(unavailable);
    expect(logged()).toContain("Sarvam refused the key");
    answerWith(failure(401));
    expect(await post("sau rubber")).toEqual(unavailable);
    expect(logged()).toContain("401");

    delete process.env.SARVAM_API_KEY;
    calls = answerWith(heard("late"));
    expect(await post("sau rubber")).toEqual(unavailable);
    expect(calls).toHaveLength(0);
    expect(logged()).toContain("SARVAM_API_KEY is not set");
    expect(logged()).not.toContain("test-key");
  });

  test("offers another try for anything else, with no technical detail", async () => {
    const tryAgain = [502, { error: "Could not write that line. Try again, or type it." }];
    answerWith(failure(500), failure(500));
    expect(await post("sau rubber")).toEqual(tryAgain);
    expect(logged()).toContain("500");
    expect(logged()).toContain("req-bad");

    answerWith(new TypeError('Headers.append: "test-key" is an invalid header value.'));
    expect(await post("sau rubber")).toEqual(tryAgain);
    expect(logged()).not.toContain("test-key");
  });

  test("gives up after 15 seconds in all", async () => {
    const realTimeout = AbortSignal.timeout.bind(AbortSignal);
    const timeout = spyOn(AbortSignal, "timeout").mockImplementation(() => realTimeout(20));
    const tooSlow = [504, { error: "Writing that line took too long. Try again, or type it." }];

    globalThis.fetch = (url, { signal }) => new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    expect(await post("sau rubber")).toEqual(tooSlow);
    expect(timeout.mock.calls).toEqual([[15000]]);

    // An upload that stops halfway: nobody is asked, and the connection is let go.
    const calls = answerWith(heard("sau rubber"));
    let letGo = false;
    const stuck = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(1000)); }, cancel() { letGo = true; } });
    expect(await post(stuck)).toEqual(tooSlow);
    expect(calls).toHaveLength(0);
    expect(letGo).toBe(true);
    // One limit for the upload and the answer together, not one each.
    expect(timeout.mock.calls).toEqual([[15000], [15000]]);
  });
});
