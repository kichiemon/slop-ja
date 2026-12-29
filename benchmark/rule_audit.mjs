// Per-rule audit: does a rule fire more on model text than on human text?
// human = Wikipedia 40 (だ・である) + polite 12 (です・ます, Vue docs ja)
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { analyze } from "../dist/index.js";

const base = new URL("./data", import.meta.url).pathname;
const load = (dir) =>
  readdirSync(`${base}/${dir}`).filter((f) => /\.(txt|md)$/.test(f)).map((f) => analyze(readFileSync(`${base}/${dir}/${f}`, "utf8")));

const ai = load("ai");
const wiki = load("human");
const polite = load("human_polite");
const human = [...wiki, ...polite];

const rows = {};
const add = (g, r, key) => {
  const m = (rows[key] ??= { ai: 0, wiki: 0, polite: 0, aiDocs: 0, wikiDocs: 0, politeDocs: 0, label: "", weight: 0 });
  m[g] += 1;
};
for (const [g, docs] of [["ai", ai], ["wiki", wiki], ["polite", polite]]) {
  for (const doc of docs) {
    const seen = new Set();
    for (const h of doc.hits) {
      const key = h.ruleId ?? h.label;
      add(g, doc, key);
      rows[key].label = h.label;
      rows[key].weight = h.weight;
      if (!seen.has(key)) {
        rows[key][g + "Docs"] += 1;
        seen.add(key);
      }
    }
  }
}

const out = Object.entries(rows).map(([id, r]) => {
  const hDocs = r.wikiDocs + r.politeDocs;
  return {
    id,
    w: r.weight,
    label: r.label,
    aiDocs: r.aiDocs,
    humanDocs: hDocs,
    wikiDocs: r.wikiDocs,
    politeDocs: r.politeDocs,
    aiRate: +(r.aiDocs / ai.length).toFixed(2),
    hRate: +(hDocs / human.length).toFixed(2),
    lift: +((r.aiDocs / ai.length) - (hDocs / human.length)).toFixed(2),
    aiHits: r.ai,
    wikiHits: r.wiki,
    politeHits: r.polite,
  };
});
out.sort((a, b) => b.lift - a.lift);
writeFileSync(new URL("./rule_audit.json", import.meta.url), JSON.stringify(out, null, 2));

console.log("rules fired:", out.length);
console.log("--- human-leaning (hRate > aiRate) ---");
for (const r of out.filter((r) => r.lift < 0)) console.log(r.id.padEnd(22), "ai", r.aiDocs, "human", r.humanDocs, "lift", r.lift, "|", r.label);
console.log("--- zero human, AI>=1 ---");
for (const r of out.filter((r) => r.humanDocs === 0 && r.aiDocs > 0)) console.log(r.id.padEnd(22), "aiDocs", r.aiDocs, "aiHits", r.aiHits);
console.log("--- AI==human>0 ---");
for (const r of out.filter((r) => r.humanDocs > 0 && r.lift <= 0.05)) console.log(r.id.padEnd(22), "ai", r.aiDocs, "h", r.humanDocs);
