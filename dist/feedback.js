import { LEVEL_LABELS } from "./detect.js";
/** 指摘を AI への修正指示（プロンプト）に整形する。 */
export function feedbackText(report) {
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
/** 元の文章と修正指示を 1 つのプロンプトにまとめる。 */
export function loopPrompt(report, text) {
    return [
        feedbackText(report),
        "",
        "## 元の文章",
        text.trim(),
        "",
        "## 出力",
        "書き直した本文のみ。前置きや説明は書かない。",
    ].join("\n");
}
