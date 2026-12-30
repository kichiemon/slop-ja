import { type Category } from "./rules.js";
export interface Hit {
    ruleId: string;
    label: string;
    category: Category;
    /** 1-based line and column in the original text */
    line: number;
    col: number;
    /** character offset in the original text */
    index: number;
    length: number;
    text: string;
    weight: number;
    advice: string;
    /** 点数に数えるか（slop か、文体メモか） */
    tier: "slop" | "style";
}
export type Level = "clean" | "mild" | "sloppy" | "slop";
export interface Sentence {
    /** index of the first character in the original text */
    index: number;
    text: string;
    /** 0..100, phrase hits only */
    score: number;
    hits: number;
}
export interface Structure {
    sentences: number;
    /** coefficient of variation of sentence length (lower = more uniform) */
    lengthCv: number;
    /** share of sentences that open with a connective */
    connectiveRatio: number;
    /** share of adjacent sentences that end with the same 2 characters */
    endingRepeat: number;
    /** points these three signals add to the score */
    points: number;
}
export interface Report {
    score: number;
    level: Level;
    chars: number;
    /** weighted hits per 100 visible characters */
    density: number;
    hits: Hit[];
    byCategory: Record<Category, number>;
    /** per-sentence breakdown, in document order */
    sentences: Sentence[];
    structure: Structure;
    /** 具体性: 数字・日付・引用・英字語（固有名詞・コード）の密度。点数には入れない */
    specificity: Specificity;
    /** weighted points per rule id, to show what moved the score */
    attribution: Record<string, number>;
}
export interface Specificity {
    /** 具体マーカーの数 */
    markers: number;
    /** 100 字あたり */
    per100: number;
    level: "concrete" | "mixed" | "abstract";
    /** 主要な内訳 */
    parts: {
        numbers: number;
        dates: number;
        quoted: number;
        latin: number;
    };
}
export interface AnalyzeOptions {
    /** minimum weight to include a hit (default 1) */
    minWeight?: number;
    /** skip a rule id entirely, e.g. ["zenkaku-space"] */
    ignore?: string[];
    /** cap on hits returned per rule (default 20) */
    maxPerRule?: number;
}
export declare function levelOf(score: number): Level;
export declare const LEVEL_LABELS: Record<Level, string>;
/** Build a copy of `text` where fenced code, inline code and URLs are blanked. */
export declare function maskText(text: string): string;
/**
 * Deterministic scan. Returns every hit ordered by position.
 * Overlapping matches: the heavier rule wins, the rest are dropped.
 */
export declare function findHits(text: string, opts?: AnalyzeOptions): Hit[];
/** 具体性の道具: 数字・日付・引用・英字語（コード含む）。 */
export declare function countConcrete(text: string): Specificity["parts"];
export declare function specificityOf(text: string, chars: number): Specificity;
/** Count characters that are not whitespace. */
export declare function visibleLength(text: string): number;
/** Split on sentence punctuation; keep the delimiter with its sentence. */
export declare function splitSentences(text: string): {
    index: number;
    text: string;
}[];
/**
 * Score 0..100.
 * Phrase hits give the bulk of the points. On top of that, three rhythm signals
 * add up to 3 points: uniform sentence length, connective openings, repeated
 * endings. These catch "everything reads the same" prose that no single phrase
 * reveals. Calibration: one weight-2 hit per 100 characters ≈ 45.
 */
export declare function analyze(text: string, opts?: AnalyzeOptions): Report;
