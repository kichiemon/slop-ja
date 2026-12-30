import { LEVEL_LABELS, type Report } from "./detect.js";

const SPEC_LABEL: Record<Report["specificity"]["level"], string> = {
  concrete: "具体的",
  mixed: "ふつう",
  abstract: "抽象的（具体が薄い）",
};

/** リズムと具体性の観察を箇条書きにする（点数の計算外）。 */
export function observations(report: Report): string[] {
  const s = report.structure;
  const sp = report.specificity;
  const out: string[] = [];
  if (s.sentences >= 4) {
    if (s.lengthCv < 0.45) out.push(`- 文の長さが揃っている（CV ${s.lengthCv}、目安 0.45 未満は単調）`);
    if (s.endingRepeat >= 0.4) out.push(`- 文末が同じ調子で続く（語尾一致 ${Math.round(s.endingRepeat * 100)}%）`);
    if (s.connectiveRatio >= 0.25) out.push(`- 接続詞で始まる文が多い（${Math.round(s.connectiveRatio * 100)}%）`);
  }
  if (report.chars >= 200) {
    out.push(`- 具体的な数字・日付・引用・英字語は ${sp.per100} 個 / 100 字（${SPEC_LABEL[sp.level]}）`);
  }
  return out;
}

/** 指摘を AI への修正指示（プロンプト）に整形する。 */
export function feedbackText(report: Report): string {
  const slop = report.hits.filter((h) => h.tier === "slop");
  const head = `あなたは日本語の文章を直す編集者です。次の文章は slop-ja で「中身を増やさない定型の言い回し（slop）」を指摘されました（${report.score} / 100、${LEVEL_LABELS[report.level]}）。`;
  const rule =
    "意味・事実・数字・否定の向きを変えずに、下の指摘だけを直してください。指摘のない文は書き換えないでください。";
  const obs = observations(report);

  const lines: string[] = [head, rule, ""];
  lines.push("## 指摘");
  if (slop.length === 0) lines.push("- 指摘なし（定型句は残っていない）");
  else for (const h of slop) lines.push(`- ${h.line}:${h.col} 「${h.text}」 ${h.label} → ${h.advice}`);

  if (obs.length) {
    lines.push("", "## リズムと具体性（点数には入っていないが、読んで分かる面）", ...obs);
  }

  lines.push(
    "",
    "## 直すときの原則",
    "- advice は方向のヒントであり、そのまま置換してよい文面ではない",
    "- 1 文に複数の指摘があるときは、まとめて自然に書き直す",
    "- 定型句を消すだけで終わらせず、文の長さと語尾を散らす",
    "- 抽象的な言い方を、元の文章にある事実（数字・日付・固有名詞・手順）で具体にする",
    "- 元の文章にない数字・固有名詞・事実を作り出さない。足せないときは抽象のまま残す",
    "- 書き直したら slop-ja で再採点し、点数が下がったかを確かめる",
  );
  return lines.join("\n");
}

/** 元の文章と修正指示を 1 つのプロンプトにまとめる。 */
export function loopPrompt(report: Report, text: string): string {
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
