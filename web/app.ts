import { analyze, LEVEL_LABELS, type Report } from "../src/detect.js";
import { RULES } from "../src/rules.js";

const ta = document.getElementById("input") as HTMLTextAreaElement;
const out = document.getElementById("marked") as HTMLDivElement;
const scoreEl = document.getElementById("score") as HTMLSpanElement;
const levelEl = document.getElementById("level") as HTMLSpanElement;
const barEl = document.getElementById("bar") as HTMLDivElement;
const hitsEl = document.getElementById("hits") as HTMLOListElement;
const sentencesEl = document.getElementById("sentences") as HTMLOListElement;
const countEl = document.getElementById("count") as HTMLSpanElement;
const copyBtn = document.getElementById("copy-json") as HTMLButtonElement;
const body = document.body;

const SAMPLES: Record<string, string> = {
  ai: `現代社会において、テクノロジーの進化は私たちの生活に大きな変化をもたらしています。特にAIの登場により、業務の効率化が著しく進む一方で、新たな課題も浮き彫りになっています。重要なのは、技術を正しく理解し、適切に活用することではないでしょうか。本記事では、AIがビジネスに与える影響について、多角的な視点から解説していきます。`,
  human: `昨日の障害は、在庫テーブルの索引が消えていたのが原因だった。先週のマイグレーションで張り直したはずの索引が、別のスクリプトの再実行で上書きされていた。原因を特定するまで40分かかった。同じことが起きないように、マイグレーションの最後で索引の有無を確認するようにした。`,
};

let lastReport: Report | null = null;

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function markedHtml(text: string, r: Report): string {
  let html = "";
  let cursor = 0;
  for (const h of r.hits) {
    html += esc(text.slice(cursor, h.index));
    const cls = h.weight >= 3 ? "hit hit-strong" : h.weight === 2 ? "hit" : "hit hit-soft";
    html += `<mark class="${cls}">${esc(text.slice(h.index, h.index + h.length))}</mark>`;
    cursor = h.index + h.length;
  }
  return html + esc(text.slice(cursor));
}

function render() {
  const text = ta.value;
  const r = analyze(text);
  lastReport = r;
  body.dataset.level = r.level;

  scoreEl.textContent = String(r.score);
  levelEl.textContent = LEVEL_LABELS[r.level];
  barEl.style.width = `${r.score}%`;
  countEl.textContent = `${r.hits.length} 件`;

  const obsEl = document.getElementById("obs");
  if (obsEl) {
    const bits: string[] = [];
    if (r.structure.sentences >= 4) bits.push(`文長 CV ${r.structure.lengthCv}`);
    if (r.chars >= 200) {
      const lab = r.specificity.level === "concrete" ? "具体的" : r.specificity.level === "mixed" ? "ふつう" : "抽象的";
      bits.push(`具体 ${r.specificity.per100} 個/100字（${lab}）`);
    }
    obsEl.textContent = bits.join(" ・ ");
  }

  out.innerHTML = markedHtml(text, r);

  hitsEl.innerHTML = "";
  for (const h of r.hits.filter((x) => x.tier === "slop")) {
    const li = document.createElement("li");
    li.className = h.weight >= 3 ? "w3" : h.weight === 2 ? "w2" : "w1";
    const dup = h.label.includes(h.text);
    li.innerHTML =
      `<span class="loc">${h.line}:${h.col}</span>` +
      `<span class="label">${esc(h.label)}</span>` +
      (dup ? "" : `<span class="quote">${esc(h.text)}</span>`) +
      `<span class="advice">${esc(h.advice)}</span>`;
    hitsEl.appendChild(li);
  }

  const styleEl = document.getElementById("style-hits") as HTMLOListElement | null;
  if (styleEl) {
    styleEl.innerHTML = "";
    for (const h of r.hits.filter((x) => x.tier === "style")) {
      const li = document.createElement("li");
      li.innerHTML =
        `<span class="loc">${h.line}:${h.col}</span>` +
        `<span class="label">${esc(h.label)}</span>` +
        `<span class="advice">${esc(h.advice)}</span>`;
      styleEl.appendChild(li);
    }
  }

  const top = [...r.sentences]
    .filter((s) => s.text.trim().length > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
  sentencesEl.innerHTML = "";
  for (const s of top) {
    const li = document.createElement("li");
    li.innerHTML = `<span class="s-score">${s.score}</span><span class="s-text">${esc(s.text.trim())}</span>`;
    sentencesEl.appendChild(li);
  }
}

ta.addEventListener("input", render);

for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-sample]")) {
  btn.addEventListener("click", () => {
    ta.value = SAMPLES[btn.dataset.sample ?? "ai"] ?? "";
    render();
    ta.focus();
  });
}

copyBtn.addEventListener("click", async () => {
  if (!lastReport) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(lastReport, null, 2));
    copyBtn.textContent = "コピーしました";
  } catch {
    copyBtn.textContent = "コピーできませんでした";
  }
  setTimeout(() => (copyBtn.textContent = "JSONをコピー"), 1600);
});

document.getElementById("rulecount")!.textContent = `${RULES.length} 本`;

render();
