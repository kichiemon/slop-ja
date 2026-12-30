import { type Report } from "./detect.js";
/** リズムと具体性の観察を箇条書きにする（点数の計算外）。 */
export declare function observations(report: Report): string[];
/** 指摘を AI への修正指示（プロンプト）に整形する。 */
export declare function feedbackText(report: Report): string;
/** 元の文章と修正指示を 1 つのプロンプトにまとめる。 */
export declare function loopPrompt(report: Report, text: string): string;
