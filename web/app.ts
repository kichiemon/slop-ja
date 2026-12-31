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
    (window as unknown as { __slopCard?: typeof drawCard }).__slopCard = drawCard;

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

const shareX = document.getElementById("share-x") as HTMLButtonElement | null;
const saveCard = document.getElementById("save-card") as HTMLButtonElement | null;
const SITE = "https://slop-ja.pages.dev/";

shareX?.addEventListener("click", () => {
  if (!lastReport) return;
  const label = LEVEL_LABELS[lastReport.level];
  const text = `日本語の slop 判定ツール「slop-ja」で自分の文章を採点したら ${lastReport.score} 点（${label}）でした。貼るだけで採点できます。`;
  window.open(
    `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(SITE)}`,
    "_blank",
    "noopener",
  );
});

async function drawCard(r: Report): Promise<HTMLCanvasElement> {
  const W = 1200;
  const H = 630;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  try {
    await (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
  } catch {
    /* fonts 未対応でも続行 */
  }
  const paper = "#f7f1e4";
  const ink = "#1d1a16";
  const accent = "#9c2f1b";
  const mute = "#7c7468";

  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  // frame
  g.strokeStyle = ink;
  g.lineWidth = 2;
  g.strokeRect(28, 28, W - 56, H - 56);

  // masthead
  g.fillStyle = ink;
  g.font = '700 26px "JetBrains Mono", monospace';
  g.fillText("slop-ja", 64, 82);
  g.fillStyle = accent;
  g.fillText("—", 178, 82);
  g.fillStyle = mute;
  g.font = '400 20px "Noto Sans JP", sans-serif';
  g.textAlign = "right";
  g.fillText("slop-ja.pages.dev", W - 64, 82);
  g.textAlign = "left";

  // score
  const label = LEVEL_LABELS[r.level];
  g.fillStyle = ink;
  g.font = '800 220px "Shippori Mincho B1", serif';
  g.fillText(String(r.score), 64, 360);
  const numW = g.measureText(String(r.score)).width;
  g.font = '400 34px "JetBrains Mono", monospace';
  g.fillStyle = mute;
  g.fillText("/ 100", 64 + numW + 16, 360);

  g.font = '700 44px "Noto Sans JP", sans-serif';
  g.fillStyle = r.score >= 15 ? accent : ink;
  g.fillText(label, 68, 430);

  // bar
  const bx = 64;
  const bw = W - 128;
  const by = 462;
  g.fillStyle = "#e6dccb";
  g.fillRect(bx, by, bw, 10);
  g.fillStyle = accent;
  g.fillRect(bx, by, (bw * r.score) / 100, 10);

  // top hits
  const hits = r.hits.filter((h) => h.tier === "slop").slice(0, 3);
  g.textAlign = "right";
  let y = 212;
  if (hits.length) {
    g.fillStyle = mute;
    g.font = '400 18px "Noto Sans JP", sans-serif';
    g.fillText("指摘", W - 64, 168);
    for (const h of hits) {
      g.fillStyle = ink;
      g.font = '700 26px "Noto Sans JP", sans-serif';
      g.fillText(h.label.length > 18 ? h.label.slice(0, 18) + "…" : h.label, W - 64, y);
      y += 38;
      g.fillStyle = mute;
      g.font = '400 19px "Noto Sans JP", sans-serif';
      const adv = h.advice.length > 26 ? h.advice.slice(0, 26) + "…" : h.advice;
      g.fillText(adv, W - 64, y);
      y += 46;
    }
  } else {
    g.fillStyle = mute;
    g.font = '400 22px "Noto Sans JP", sans-serif';
    g.fillText("指摘なし", W - 64, 212);
  }
  g.textAlign = "left";

  // footer
  g.fillStyle = mute;
  g.font = '400 22px "Noto Sans JP", sans-serif';
  g.fillText("日本語の slop を、その場で採点。", 64, H - 64);
  return c;
}

saveCard?.addEventListener("click", async () => {
  if (!lastReport) return;
  const r = lastReport;
  const c = await drawCard(r);
  c.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `slop-ja-${r.score}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }, "image/png");
});

(window as unknown as { __slopCard?: typeof drawCard }).__slopCard = drawCard;

render();
