// Per-rule hit rates on the benchmark corpus: human (40 wiki docs) vs AI (22 model docs).
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { analyze } from "../dist/index.js";

const root = new URL("./data", import.meta.url).pathname;
const groups = { human: "human", ai: "ai" };
const docs = Object.fromEntries(
  Object.entries(groups).map(([k, dir]) => [
    k,
    readdirSync(path.join(root, dir)).filter((f) => f.endsWith(".txt")).map((f) => readFileSync(path.join(root, dir, f), "utf8")),
  ]),
);

const counts = { human: {}, ai: {} };
for (const g of ["human", "ai"]) {
  for (const text of docs[g]) {
    for (const h of analyze(text).hits) {
      const k = h.ruleId ?? h.label;
      counts[g][k] = (counts[g][k] ?? 0) + 1;
    }
  }
}
const all = [...new Set([...Object.keys(counts.human), ...Object.keys(counts.ai)])];
const rows = all.map((k) => ({
  rule: k,
  human: counts.human[k] ?? 0,
  ai: counts.ai[k] ?? 0,
  hDocs: 0,
}));
// docs-containing rate
for (const g of ["human", "ai"]) {
  const seen = {};
  for (const text of docs[g]) {
    const ids = new Set(analyze(text).hits.map((h) => h.ruleId ?? h.label));
    for (const id of ids) seen[id] = (seen[id] ?? 0) + 1;
  }
  for (const r of rows) if (g === "human") r.hDocs = seen[r.rule] ?? 0; else r.aDocs = seen[r.rule] ?? 0;
}
rows.sort((a, b) => b.human - a.human);
console.table(rows.filter((r) => r.human > 0).slice(0, 15));
console.log("human docs with zero hits:", docs.human.filter((t) => analyze(t).hits.length === 0).length, "/", docs.human.length);
console.log("ai docs with zero hits:", docs.ai.filter((t) => analyze(t).hits.length === 0).length, "/", docs.ai.length);
