// Throughput check: node scripts/bench.mjs [size in KB]
import { readFileSync } from "node:fs";
import { analyze } from "../dist/index.js";

const unit = readFileSync(new URL("../test/fixtures/ai1.txt", import.meta.url), "utf8");
const targetKB = Number(process.argv[2] ?? 1024);
let text = "";
while (Buffer.byteLength(text) < targetKB * 1024) text += unit + "\n";
const mb = Buffer.byteLength(text) / (1024 * 1024);

analyze(text); // warm up
const runs = [];
for (let i = 0; i < 7; i++) {
  const t0 = performance.now();
  analyze(text);
  runs.push(performance.now() - t0);
}
runs.sort((a, b) => a - b);
const med = runs[3];
console.log(`${mb.toFixed(2)} MB in ${med.toFixed(1)} ms  → ${(mb / (med / 1000)).toFixed(1)} MB/s (median of 7)`);
