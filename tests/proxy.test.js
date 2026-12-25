import { expect, test } from "bun:test";
import { config } from "../proxy.js";

// The matcher is one plain regular expression, so it can be tried as it is.
const guarded = (path) => new RegExp(`^${config.matcher[0]}$`).test(path);

test("only public files skip the login check", () => {
  for (const path of [
    "/_next/static/chunks/a.js", "/vad/vad.worklet.bundle.min.js", "/vad/silero_vad_legacy.onnx", "/vad/ort-wasm-simd-threaded.wasm",
    "/favicon.ico", "/og-image.png",
  ]) expect([path, guarded(path)]).toEqual([path, false]);
  for (const path of [
    "/", "/login", "/invoices", "/invoices/1", "/customers/1", "/inventory", "/api/search", "/api/voice", "/_next/image", "/_next/data/x/invoices.json",
    "/favicon.ico/invoices", "/og-image.png/x", "/invoices/favicon.ico", "/invoices/_next/static/a.js", "/_next/staticx", "/vadx", "/invoices/vad/a.js",
  ]) expect([path, guarded(path)]).toEqual([path, true]);
});
