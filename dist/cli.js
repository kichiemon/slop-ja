#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { analyze, LEVEL_LABELS } from "./detect.js";
const HELP = `slop-ja — 日本語の「AIっぽさ」をその場で採点する

使い方:
  slop-ja check [file ...]      ファイル（省略時は標準入力）を採点
  slop-ja check -               標準入力を採点

オプション:
  --json            結果を JSON で出力
  --score-only      点数だけ出力
  --min <n>         点数が n 未満なら終了コード 1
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
            process.stdout.write("0.1.0\n");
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
    return lines.join("\n");
}
function feedbackText(report) {
    const slop = report.hits.filter((h) => h.tier === "slop");
    const head = `あなたは日本語の文章を直す編集者です。次の文章は slop-ja で「中身を増やさない定型の言い回し（slop）」を指摘されました（${report.score} / 100、${LEVEL_LABELS[report.level]}）。`;
    const rule = "意味・事実・数字・否定の向きを変えずに、下の指摘だけを直してください。指摘のない文は書き換えないでください。";
    if (slop.length === 0)
        return `${head}\n${rule}\n\n指摘はありません。`;
    const lines = slop.map((h) => `- ${h.line}:${h.col} 「${h.text}」 ${h.label} → ${h.advice}`);
    return [
        head,
        rule,
        "",
        "## 指摘",
        ...lines,
        "",
        "## 直すときの原則",
        "- advice は方向のヒントであり、そのまま置換してよい文面ではない",
        "- 1 文に複数の指摘があるときは、まとめて自然に書き直す",
        "- 書き直したら slop-ja で再採点し、点数が下がったかを確かめる",
    ].join("\n");
}
function main() {
    const o = parseArgs(process.argv.slice(2));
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
