#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { analyze, LEVEL_LABELS } from "./detect.js";
import { feedbackText, observations } from "./feedback.js";
import { runLoop } from "./loop.js";
import { fixText } from "./fix.js";
import { writeFileSync } from "node:fs";
const HELP = `slop-ja — 日本語の「AIっぽさ」をその場で採点する

使い方:
  slop-ja check [file ...]      ファイル（省略時は標準入力）を採点
  slop-ja check -               標準入力を採点
  slop-ja loop <file>           指摘 → 書き直し → 再採点 を繰り返す（別ファイルに書き出し）
  slop-ja fix <file>            安全に消せる slop だけを機械的に直す（既定 <file>.slopfix.md）

オプション:
  --json            結果を JSON で出力
  --score-only      点数だけ出力
  --min <n>         点数が n 未満なら終了コード 1
  --max <n>         点数が n 以上なら終了コード 1（基準として使う）
  --min-weight <n>  重み n 未満の指摘を無視（1〜3）
  --ignore <id>     ルールを無視（カンマ区切りで複数）
  --feedback        AI への修正指示（プロンプト）として出力
  --no-color        色を付けない（NO_COLOR 環境変数も可）
  -h, --help        このヘルプ
  -v, --version     バージョン

終了コード: 0 = 基準を満たす, 1 = --min 未満, 2 = 読み込み失敗
`;
function parseArgs(argv) {
    const o = {
        json: false,
        scoreOnly: false,
        min: null,
        max: null,
        minWeight: 1,
        ignore: [],
        feedback: false,
        color: process.stdout.isTTY && !process.env.NO_COLOR && !process.env.NO_COLOR?.trim(),
        files: [],
    };
    const args = argv[0] === "check" ? argv.slice(1) : argv;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "-h" || a === "--help") {
            process.stdout.write(HELP);
            process.exit(0);
        }
        else if (a === "-v" || a === "--version") {
            process.stdout.write("0.4.0\n");
            process.exit(0);
        }
        else if (a === "--json")
            o.json = true;
        else if (a === "--score-only")
            o.scoreOnly = true;
        else if (a === "--feedback")
            o.feedback = true;
        else if (a === "--no-color")
            o.color = false;
        else if (a === "--min")
            o.min = Number(args[++i]);
        else if (a === "--max")
            o.max = Number(args[++i]);
        else if (a === "--min-weight")
            o.minWeight = Number(args[++i]);
        else if (a === "--ignore")
            o.ignore.push(...(args[++i] ?? "").split(",").filter(Boolean));
        else if (a === "-")
            o.files.push("-");
        else if (a.startsWith("-")) {
            process.stderr.write(`不明なオプション: ${a}\n`);
            process.exit(2);
        }
        else
            o.files.push(a);
    }
    return o;
}
const c = (s, code, on) => (on ? `\x1b[${code}m${s}\x1b[0m` : s);
const BAR_FULL = "█";
const BAR_EMPTY = "·";
function bar(score, on) {
    const filled = Math.round(score / 5);
    const ink = c(BAR_FULL.repeat(filled), score >= 60 ? 31 : score >= 35 ? 33 : 32, on);
    return ink + c(BAR_EMPTY.repeat(20 - filled), 90, on);
}
function render(report, name, color) {
    const lines = [];
    const title = name ? `${name}  ` : "";
    const sc = report.score;
    const scColor = sc >= 60 ? 31 : sc >= 35 ? 33 : 32;
    lines.push(`${title}${bar(sc, color)}  ${c(String(sc).padStart(3), scColor, color)} / 100  ${LEVEL_LABELS[report.level]}`);
    const slop = report.hits.filter((h) => h.tier === "slop");
    const style = report.hits.filter((h) => h.tier === "style");
    if (report.hits.length === 0) {
        lines.push("  指摘はありません。");
        return lines.join("\n");
    }
    lines.push("");
    for (const h of slop) {
        const loc = c(`${h.line}:${h.col}`, 90, color);
        const label = c(h.label, h.weight >= 3 ? 31 : h.weight === 2 ? 33 : 0, color);
        lines.push(`  ${loc}  ${label}  「${h.text}」`);
        lines.push(`         ${c("→ " + h.advice, 90, color)}`);
    }
    if (style.length) {
        lines.push("");
        lines.push(c("  文体メモ（点数に含めない・文体や記法の選択）", 90, color));
        for (const h of style) {
            lines.push(c(`  ${h.line}:${h.col}  ${h.label}  「${h.text}」`, 90, color));
        }
    }
    const obs = observations(report);
    if (obs.length) {
        lines.push("", c("  観察（点数に含めない）", 90, color));
        for (const o of obs)
            lines.push(c("  " + o.replace(/^- /, ""), 90, color));
    }
    return lines.join("\n");
}
function runFix(argv) {
    let file = null;
    let out = null;
    let inPlace = false;
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === "--out")
            out = argv[++i] ?? null;
        else if (a === "--in-place")
            inPlace = true;
        else if (a === "-h" || a === "--help") {
            process.stdout.write("使い方: slop-ja fix <file> [--out <path>] [--in-place]\n");
            return 0;
        }
        else if (a.startsWith("-")) {
            process.stderr.write(`不明なオプション: ${a}\n`);
            return 2;
        }
        else
            file = a;
    }
    if (!file) {
        process.stderr.write("file を指定してください。\n");
        return 2;
    }
    let text;
    try {
        text = readFileSync(file, "utf8");
    }
    catch (err) {
        process.stderr.write(`読み込めません: ${file} (${err.message})\n`);
        return 2;
    }
    const before = analyze(text);
    const { text: fixed, applied } = fixText(text, before.hits);
    const after = analyze(fixed);
    process.stdout.write(`${file}  ${before.score} → ${after.score} / 100  (${applied.length} 件を修正)\n`);
    for (const a of applied) {
        process.stdout.write(`  ${a.ruleId}: 「${a.from}」→「${a.to}」\n`);
    }
    if (applied.length === 0) {
        process.stdout.write("直せる箇所はありませんでした。\n");
        return 0;
    }
    const dest = inPlace ? file : (out ?? `${file}.slopfix.md`);
    writeFileSync(dest, fixed);
    process.stdout.write(`書き出し: ${dest}\n`);
    return after.score < 15 ? 0 : 1;
}
function main() {
    const argv = process.argv.slice(2);
    if (argv[0] === "loop")
        process.exit(runLoop(argv.slice(1)));
    if (argv[0] === "fix")
        process.exit(runFix(argv.slice(1)));
    const o = parseArgs(argv);
    const inputs = o.files.length ? o.files : ["-"];
    let exit = 0;
    const results = [];
    for (const file of inputs) {
        let text = "";
        try {
            text = file === "-" ? readFileSync(0, "utf8") : readFileSync(file, "utf8");
        }
        catch (err) {
            process.stderr.write(`読み込めません: ${file} (${err.message})\n`);
            process.exit(2);
        }
        const report = analyze(text, { minWeight: o.minWeight, ignore: o.ignore });
        results.push({ name: file === "-" ? "" : file, report });
        if (o.min !== null && report.score < o.min)
            exit = 1;
        if (o.max !== null && report.score >= o.max)
            exit = 1;
    }
    if (o.json) {
        process.stdout.write(JSON.stringify(results.length === 1 ? results[0].report : results.map((r) => ({ name: r.name, ...r.report })), null, 2) + "\n");
    }
    else if (o.scoreOnly) {
        process.stdout.write(results.map((r) => r.report.score).join("\n") + "\n");
    }
    else if (o.feedback) {
        process.stdout.write(results.map((r) => feedbackText(r.report)).join("\n\n---\n\n") + "\n");
    }
    else {
        process.stdout.write(results.map((r) => render(r.report, r.name, o.color)).join("\n\n") + "\n");
    }
    process.exit(exit);
}
main();
