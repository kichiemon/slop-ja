export type Category = "stock" | "structure" | "symbol" | "grammar";
export interface Rule {
    id: string;
    /** Short label shown next to a hit. Keep it Japanese. */
    label: string;
    category: Category;
    pattern: RegExp;
    weight: 1 | 2 | 3;
    advice: string;
    /**
     * "slop"  = 定義（docs/SLOP.md）の条件を満たす。点数に数える。
     * "style" = 文体・記法の選択であり、人間の文章でも普通に出る。指摘は出すが点数に数えない。
     */
    tier?: "slop" | "style";
}
export declare const CATEGORY_LABELS: Record<Category, string>;
export declare const RULES: Rule[];
