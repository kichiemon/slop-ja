import { analyze, LEVEL_LABELS, type Report } from "../src/detect.js";
import { RULES } from "../src/rules.js";

const ta = document.getElementById("input") as HTMLTextAreaElement;
const out = document.getElementById("marked") as HTMLDivElement;
const scoreEl = document.getElementById("score") as HTMLSpanElement;
const levelEl = document.getElementById("level") as HTMLSpanElement;
const barEl = document.getElementById("bar") as HTMLDivElement;
const hitsEl = document.getElementById("hits") as HTMLOListElement;
const countEl = document.getElementById("count") as HTMLSpanElement;
const body = document.body;

const SAMPLE = `現代社会において、テクノロジーの進化は私たちの生活に大きな変化をもたらしています。特にAIの登場により、業務の効率化が著しく進む一方で、新たな課題も浮き彫りになっています。重要なのは、技術を正しく理解し、適切に活用することではないでしょうか。本記事では、AIがビジネスに与える影響について、多角的な視点から解説していきます。`;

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
  html += esc(text.slice(cursor));
  return html;
}

function render() {
  const text = ta.value;
  const r = analyze(text);
  body.dataset.level = r.level;

  scoreEl.textContent = String(r.score);
  levelEl.textContent = LEVEL_LABELS[r.level];
  barEl.style.width = `${r.score}%`;
  countEl.textContent = `${r.hits.length} 件`;

  out.innerHTML = markedHtml(text, r);

  hitsEl.innerHTML = "";
  for (const h of r.hits) {
    const li = document.createElement("li");
    li.className = h.weight >= 3 ? "w3" : h.weight === 2 ? "w2" : "w1";
    li.innerHTML =
      `<span class="loc">${h.line}:${h.col}</span>` +
      `<span class="label">${esc(h.label)}</span>` +
      `<span class="quote">${esc(h.text)}</span>` +
      `<span class="advice">${esc(h.advice)}</span>`;
    hitsEl.appendChild(li);
  }
}

ta.addEventListener("input", render);

document.getElementById("sample")?.addEventListener("click", () => {
  ta.value = SAMPLE;
  render();
  ta.focus();
});

document.getElementById("rulecount")!.textContent = `${RULES.length} の規則`;

render();
