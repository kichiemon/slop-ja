export type Category = "stock" | "structure" | "symbol" | "grammar";
export interface Rule {
    id: string;
    /** Short label shown next to a hit. Keep it Japanese. */
    label: string;
    category: Category;
    pattern: RegExp;
    weight: 1 | 2 | 3;
    advice: string;
}
export declare const CATEGORY_LABELS: Record<Category, string>;
export declare const RULES: Rule[];
