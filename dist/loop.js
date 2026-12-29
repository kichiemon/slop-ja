import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { analyze } from "./detect.js";
import { loopPrompt } from "./feedback.js";
export function parseLoopArgs(argv) {
    const o = { rewriter: "agy -p", rounds: 3, target: 15, out: null, inPlace: false };
    const files = [];
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === "--rewriter")
            o.rewriter = argv[++i] ?? o.rewriter;
        else if (a === "--rounds")
            o.rounds = Number(argv[++i]);
        else if (a === "--target")
            o.target = Number(argv[++i]);
        else if (a === "--out")
            o.out = argv[++i] ?? null;
        else if (a === "--in-place")
            o.inPlace = true;
        else if (a === "-h" || a === "--help") {
            process.stdout.write(LOOP_HELP);
            process.exit(0);
        }
        else if (a.startsWith("-")) {
            process.stderr.write(`不明なオプション: ${a}\n`);
            process.exit(2);
        }
        else
            files.push(a);
    }
    return { files, o };
}
export const LOOP_HELP = `使い方:
  slop-ja loop <file> [オプション]

指摘 → 書き直し → 再採点 を繰り返して、点数が下がるかを見ます。
書き直しは外部の AI CLI に任せます（既定: agy -p）。元のファイルは書き換えません。

オプション:
  --rewriter <cmd>   書き直しに使うコマンド。プロンプトは引数として1つ付く（既定 "agy -p"）
  --rounds <n>       最大繰り返し回数（既定 3）
  --target <n>       この点数未満になったら成功で終了（既定 15）
  --out <path>       結果の書き出し先（既定 <file>.slopfix.md）
  --in-place         元のファイルを上書きする
  -h, --help         このヘルプ

終了コード: 0 = target 未満に到達, 1 = 到達せず, 2 = 入力エラー・書き直し失敗
`;
function similar(a, b) {
    if (b.trim().length === 0)
        return false;
    const ratio = b.length / Math.max(a.length, 1);
    return ratio >= 0.5 && ratio <= 2.5;
}
export function runLoop(argv) {
    const { files, o } = parseLoopArgs(argv);
    if (files.length === 0) {
        process.stderr.write(LOOP_HELP);
        return 2;
    }
    let exit = 0;
    for (const file of files) {
        let text;
        try {
            text = readFileSync(file, "utf8");
        }
        catch (err) {
            process.stderr.write(`読み込めません: ${file} (${err.message})\n`);
            return 2;
        }
        let report = analyze(text);
        let best = report;
        let bestText = text;
        process.stdout.write(`${file}  ${report.score} / 100  ${report.hits.filter((h) => h.tier === "slop").length} 件\n`);
        if (report.score < o.target) {
            process.stdout.write(`基準（${o.target} 未満）を満たしています。\n`);
            continue;
        }
        for (let round = 1; round <= o.rounds; round++) {
            const prompt = loopPrompt(report, bestText);
            const quoted = `'${prompt.replace(/'/g, "'\\''")}'`;
            const r = spawnSync(`${o.rewriter} ${quoted}`, { shell: true, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
            if (r.status !== 0 || !r.stdout) {
                process.stderr.write(`書き直しコマンドが失敗しました（exit ${r.status}）: ${(r.stderr || "").trim().slice(0, 300)}\n`);
                exit = 2;
                break;
            }
            const next = r.stdout.trim() + "\n";
            if (!similar(bestText, next)) {
                process.stdout.write(`${round} 回目: 出力が短すぎる/長すぎるので採用しません（${next.length} 字）\n`);
                break;
            }
            const nr = analyze(next);
            process.stdout.write(`${round} 回目: ${best.score} → ${nr.score}  (${nr.hits.filter((h) => h.tier === "slop").length} 件)\n`);
            if (nr.score < best.score) {
                best = nr;
                bestText = next;
            }
            else {
                process.stdout.write("点数が上がった/変わらないので止めます。\n");
                break;
            }
            if (best.score < o.target)
                break;
        }
        if (best.score < report.score) {
            const dest = o.inPlace ? file : (o.out ?? `${file}.slopfix.md`);
            writeFileSync(dest, bestText);
            process.stdout.write(`書き出し: ${dest}  (${report.score} → ${best.score})\n`);
        }
        else {
            process.stdout.write("改善しなかったので書き出しません。\n");
        }
        if (best.score >= o.target)
            exit = 1;
    }
    return exit;
}
