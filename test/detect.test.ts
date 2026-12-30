import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyze, findHits, maskText } from "../src/detect.ts";

const ai = (n: number) => readFileSync(new URL(`./fixtures/ai${n}.txt`, import.meta.url), "utf8");
const human = (n: number) => readFileSync(new URL(`./fixtures/human${n}.txt`, import.meta.url), "utf8");

test("flags the classic opening and closing phrases", () => {
  const r = analyze("重要なのは、一貫した体験を提供することではないでしょうか。いかがでしたか。");
  const ids = r.hits.map((h) => h.ruleId);
  assert.ok(ids.includes("juuyounanowa"));
  assert.ok(ids.includes("dewa-naideshouka"));
  assert.ok(ids.includes("ikagadeshita"));
  assert.ok(r.score >= 35, `score was ${r.score}`);
});

test("clean sentences score low", () => {
  const t = "東京駅は1914年に開業した。丸の内口の駅舎は辰野金吾が設計した。";
  const r = analyze(t);
  assert.equal(r.score, 0);
  assert.equal(r.hits.length, 0);
});

test("AI-style paragraphs outscore human-style paragraphs", () => {
  const aiScores = [1, 2, 3, 4, 5, 6].map((n) => analyze(ai(n)).score);
  const humanScores = [1, 2, 3].map((n) => analyze(human(n)).score);
  const aiMean = aiScores.reduce((a, b) => a + b, 0) / aiScores.length;
  const humanMean = humanScores.reduce((a, b) => a + b, 0) / humanScores.length;
  assert.ok(aiMean > 30, `ai mean ${aiMean}`);
  assert.ok(humanMean < 15, `human mean ${humanMean}`);
  assert.ok(Math.min(...aiScores) > Math.max(...humanScores), `${aiScores} vs ${humanScores}`);
});

test("code blocks and URLs are ignored", () => {
  const text = "```\n重要なのは、〜という点が挙げられます。いかがでしたか。\n```\n詳細は https://example.com/dewa-naideshouka を見てください。";
  const r = analyze(text);
  assert.equal(r.hits.length, 0);
});

test("hits carry a usable line and column", () => {
  const text = "一行目です。\n二行目に重要なのは があります。";
  const hits = findHits(text);
  const h = hits.find((x) => x.ruleId === "juuyounanowa");
  assert.ok(h);
  assert.equal(h.line, 2);
  assert.equal(h.col, 5);
});

test("--ignore drops a rule", () => {
  const text = "重要なのは、品質です。";
  assert.ok(analyze(text).hits.some((h) => h.ruleId === "juuyounanowa"));
  assert.ok(!analyze(text, { ignore: ["juuyounanowa"] }).hits.some((h) => h.ruleId === "juuyounanowa"));
});

test("repeated hits of one rule give diminishing returns", () => {
  const once = analyze("重要なのは、品質です。");
  const many = analyze("重要なのは、品質です。重要なのは、品質です。重要なのは、品質です。重要なのは、品質です。");
  assert.ok(many.score > once.score);
  assert.ok(many.score < 95, `wall of one phrase should not max out: ${many.score}`);
});

test("maskText keeps length so offsets stay valid", () => {
  const t = "a `code 重要なのは` b";
  assert.equal(maskText(t).length, t.length);
});

test("empty input is zero, not NaN", () => {
  const r = analyze("");
  assert.equal(r.score, 0);
  assert.equal(r.level, "clean");
});

test("style-tier hits are reported but do not add points", () => {
  const polite =
    "この機能をご利用いただくことができます。設定画面において、項目を選択してください。非常に幅広い場面で使えます。";
  const r = analyze(polite);
  const style = r.hits.filter((h) => h.tier === "style");
  const slop = r.hits.filter((h) => h.tier === "slop");
  assert.ok(style.length >= 2, `expected style hits, got ${style.length}`);
  assert.equal(slop.length, 0);
  assert.ok(r.score < 15, `plain polite prose should stay low, got ${r.score}`);
});

test("slop-tier phrases keep driving the score", () => {
  const r = analyze("現代社会において、重要なのは多角的な視点です。本記事では解説していきます。");
  const slop = r.hits.filter((h) => h.tier === "slop");
  assert.ok(slop.length >= 3);
  assert.ok(r.score >= 35, `slop prose should score high, got ${r.score}`);
});

test("fixText removes safe slop phrases and cleans punctuation", async () => {
  const { fixText } = await import("../src/fix.js");
  const input = "現代社会において、重要なのは、技術を正しく使うことではないでしょうか。本記事では解説していきます。";
  const before = analyze(input);
  const fixed = fixText(input, before.hits);
  assert.ok(fixed.applied.length >= 4);
  assert.ok(!fixed.text.includes("現代社会において"));
  assert.ok(!fixed.text.includes("本記事では"));
  assert.ok(!fixed.text.includes("ではないでしょうか"));
  assert.ok(!fixed.text.includes("、。"));
  assert.ok(analyze(fixed.text).score < before.score);
});

test("fixText leaves style-tier wording alone", async () => {
  const { fixText } = await import("../src/fix.js");
  const input = "設定画面において、項目を選択することができます。";
  const fixed = fixText(input, analyze(input).hits);
  assert.equal(fixed.applied.length, 0);
});

test("fixText output is identity on already-clean text", async () => {
  const { fixText } = await import("../src/fix.js");
  const input = "昨日の障害は在庫テーブルの索引が消えていたのが原因だった。";
  const fixed = fixText(input, analyze(input).hits);
  assert.equal(fixed.applied.length, 0);
  assert.equal(fixed.text.trim(), input.trim());
});

test("specificity counts numbers, dates, quotes and latin words", async () => {
  const { analyze } = await import("../src/index.js");
  const concrete = "2026年12月29日、在庫テーブルの索引を張り直した。処理時間は40分から6分に減った。";
  const abstract = "重要なのは、技術を正しく理解し、適切に活用することではないでしょうか。";
  assert.equal(analyze(concrete).specificity.level, "concrete");
  assert.equal(analyze(abstract).specificity.level, "abstract");
});

test("feedback includes rhythm and specificity observations", async () => {
  const { analyze } = await import("../src/index.js");
  const { feedbackText } = await import("../src/feedback.js");
  const long = "重要なのは、品質ではないでしょうか。".repeat(12);
  const fb = feedbackText(analyze(long));
  assert.ok(fb.includes("リズムと具体性"));
  assert.ok(fb.includes("具体"));
  assert.ok(fb.includes("作り出さない"));
});
