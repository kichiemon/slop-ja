import type { Hit } from "./detect.js";
/**
 * 決定的な修正。rlue ごとの変換表に載っている slop ヒットだけを、後ろから順に置換する。
 * 返り値: 修正後のテキストと、適用した変換の一覧。
 */
export declare function fixText(text: string, hits: Hit[]): {
    text: string;
    applied: {
        ruleId: string;
        from: string;
        to: string;
    }[];
};
