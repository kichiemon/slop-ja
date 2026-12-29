// Extra false-positive check: です・ます調の人間が書いた文書（Vue日本語ドキュメント 12本）。
// slop-ja だけを測る。結果は polite_results.json に書き出す。
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { analyze } from "../dist/index.js";

const read = (dir) =>
  readdirSync(dir).filter((f) => /\.(txt|md)$/.test(f)).map((f) => analyze(readFileSync(`${dir}/${f}`, "utf8")));

const data = new URL("./data", import.meta.url).pathname;
const ai = read(`${data}/ai`);
const wiki = read(`${data}/human`);
const polite = read(`${data}/human_polite`);

function auc(pos, neg) {
  let w = 0;
  for (const a of pos) for (const b of neg) w += a > b ? 1 : a === b ? 0.5 : 0;
  return w / (pos.length * neg.length);
}
const sc = (xs) => xs.map((r) => r.score);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const hitRate = (xs, id) => xs.filter((r) => r.hits.some((h) => h.ruleId === id)).length / xs.length;

const res = {
  n: { ai: ai.length, wiki: wiki.length, polite: polite.length },
  mean_score: { ai: round(mean(sc(ai))), wiki: round(mean(sc(wiki))), polite: round(mean(sc(polite))) },
  auc_ai_vs_wiki: round(auc(sc(ai), sc(wiki))),
  auc_ai_vs_polite: round(auc(sc(ai), sc(polite))),
  sentence_ending_run_doc_rate: {
    // the removed "です/ます 3連続" rule is gone; show what remains for です・ます style: rhythm points
    ai: round(mean(ai.map((r) => r.structure.points))),
    wiki: round(mean(wiki.map((r) => r.structure.points))),
    polite: round(mean(polite.map((r) => r.structure.points))),
  },
  docs_over_15: {
    ai: `${ai.filter((r) => r.score >= 15).length}/${ai.length}`,
    wiki: `${wiki.filter((r) => r.score >= 15).length}/${wiki.length}`,
    polite: `${polite.filter((r) => r.score >= 15).length}/${polite.length}`,
  },
};
function round(v) { return Math.round(v * 1000) / 1000; }

writeFileSync(new URL("./polite_results.json", import.meta.url), JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 2));
