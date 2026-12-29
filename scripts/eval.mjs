// Accuracy check on a small labelled set. Not a benchmark — a guard rail.
//   node scripts/eval.mjs <aiDir> <humanDir>
// Put *.txt files in each directory: aiDir = paragraphs written by models,
// humanDir = human prose (public-domain literature, encyclopaedia articles).
import { readFileSync, readdirSync } from "node:fs";
import { analyze, splitSentences } from "../dist/index.js";

const aiDir = process.argv[2] ?? "/tmp/slopdemo/eval/ai";
const huDir = process.argv[3] ?? "/tmp/slopdemo/eval/human";
const read = (d) => readdirSync(d).filter((f) => f.endsWith(".txt")).map((f) => readFileSync(`${d}/${f}`, "utf8"));

const aiDocs = read(aiDir);
const huDocs = read(huDir);

function sentencesOf(docs) {
  const out = [];
  for (const t of docs) {
    for (const s of splitSentences(t)) {
      const x = s.text.trim();
      if (x.length < 20 || x.length > 120) continue;
      if (/^[#|*\-[\]()]|^\s*\|/.test(x)) continue;
      out.push(x);
    }
  }
  return out;
}

const ai = sentencesOf(aiDocs);
const hu = sentencesOf(huDocs);
const TH = 15;

let tp = 0, fp = 0, fn = 0, tn = 0;
const aiScores = ai.map((s) => analyze(s).score);
const huScores = hu.map((s) => analyze(s).score);
for (const v of aiScores) v >= TH ? tp++ : fn++;
for (const v of huScores) v >= TH ? fp++ : tn++;
const prec = tp / Math.max(1, tp + fp);
const rec = tp / Math.max(1, tp + fn);
const f1 = (2 * prec * rec) / Math.max(1e-9, prec + rec);

console.log(`sentences  ai=${ai.length} human=${hu.length}  threshold=${TH}`);
console.log(`  precision ${prec.toFixed(2)}  recall ${rec.toFixed(2)}  F1 ${f1.toFixed(2)}  (tp=${tp} fp=${fp} fn=${fn} tn=${tn})`);

const docScores = (docs) => docs.map((d) => analyze(d).score);
const aiDoc = docScores(aiDocs);
const huDoc = docScores(huDocs);
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
console.log(`documents  ai n=${aiDoc.length} mean=${mean(aiDoc).toFixed(1)} min=${Math.min(...aiDoc)} max=${Math.max(...aiDoc)}`);
console.log(`           human n=${huDoc.length} mean=${mean(huDoc).toFixed(1)} min=${Math.min(...huDoc)} max=${Math.max(...huDoc)}`);

if (process.argv.includes("--show")) {
  console.log("--- human sentences flagged ---");
  hu.forEach((s, i) => huScores[i] >= TH && console.log(huScores[i], s.slice(0, 70)));
  console.log("--- model sentences missed ---");
  ai.forEach((s, i) => aiScores[i] < TH && console.log(aiScores[i], s.slice(0, 70)));
}
