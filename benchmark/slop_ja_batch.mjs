// Score every file listed on argv; print one JSON object per line.
// Used by benchmark/evaluate.py.
import { readFileSync } from "node:fs";
import { analyze } from "../dist/index.js";

const out = [];
for (const path of process.argv.slice(2)) {
  const text = readFileSync(path, "utf8");
  const r = analyze(text);
  out.push({
    path,
    score: r.score,
    hits: r.hits.length,
    structure: r.structure,
    sentences: r.sentences.map((s) => ({ text: s.text, score: s.score })),
  });
}
console.log(JSON.stringify(out));
