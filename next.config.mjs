import { copyFileSync, mkdirSync } from "node:fs";

// The speech detector fetches these by address once someone taps the mic, so they have to be in public/.
const DETECTOR_FILES = [
  "@ricky0123/vad-web/dist/vad.worklet.bundle.min.js",
  "@ricky0123/vad-web/dist/silero_vad_legacy.onnx",
  "onnxruntime-web/dist/ort-wasm-simd-threaded.mjs",
  "onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
];

const root = (path) => new URL(path, import.meta.url);
mkdirSync(root("public/vad/"), { recursive: true });
for (const file of DETECTOR_FILES) copyFileSync(root(`node_modules/${file}`), root(`public/vad/${file.split("/").at(-1)}`));

/** @type {import('next').NextConfig} */
export default {};
