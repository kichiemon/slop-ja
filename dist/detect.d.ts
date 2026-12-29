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
}
export type Level = "clean" | "mild" | "sloppy" | "slop";
export interface Report {
    score: number;
    level: Level;
    chars: number;
    /** weighted hits per 100 visible characters */
    density: number;
    hits: Hit[];
    byCategory: Record<Category, number>;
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
/** Count characters that are not whitespace. Code and URLs still count. */
export declare function visibleLength(text: string): number;
/**
 * Score 0..100. Calibration: one weight-2 hit per 100 characters ≈ 45.
 * Formula is linear in density, capped, with diminishing returns from
 * repeated hits of the same rule so a wall of one phrase cannot max it out.
 */
export declare function analyze(text: string, opts?: AnalyzeOptions): Report;
