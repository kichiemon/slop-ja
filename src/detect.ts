import { RULES, type Category } from "./rules.js";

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

const LEVELS: [number, Level][] = [
  [15, "clean"],
  [35, "mild"],
  [60, "sloppy"],
];

export function levelOf(score: number): Level {
  for (const [limit, level] of LEVELS) if (score < limit) return level;
  return "slop";
}

export const LEVEL_LABELS: Record<Level, string> = {
  clean: "自然",
  mild: "ややAIっぽい",
  sloppy: "AIっぽい",
  slop: "かなりAIっぽい",
};

/** Build a copy of `text` where fenced code, inline code and URLs are blanked. */
export function maskText(text: string): string {
  let out = text;
  const blank = (m: string) => m.replace(/[^\n]/g, " ");
  out = out.replace(/```[\s\S]*?```/g, blank);
  out = out.replace(/~~~[\s\S]*?~~~/g, blank);
  out = out.replace(/`[^`\n]*`/g, blank);
  out = out.replace(/https?:\/\/\S+/g, blank);
  return out;
}

function lineCol(masked: string, index: number): { line: number; col: number } {
  let line = 1;
  let lastNl = -1;
  for (let i = 0; i < index; i++) {
    if (masked.charCodeAt(i) === 10) {
      line++;
      lastNl = i;
    }
  }
  return { line, col: index - lastNl };
}

/**
 * Deterministic scan. Returns every hit ordered by position.
 * Overlapping matches: the heavier rule wins, the rest are dropped.
 */
export function findHits(text: string, opts: AnalyzeOptions = {}): Hit[] {
  const masked = maskText(text);
  const minWeight = opts.minWeight ?? 1;
  const ignore = new Set(opts.ignore ?? []);
  const maxPerRule = opts.maxPerRule ?? 20;
  const candidates: Hit[] = [];

  for (const rule of RULES) {
    if (ignore.has(rule.id) || rule.weight < minWeight) continue;
    const re = new RegExp(rule.pattern.source, rule.pattern.flags.includes("g") ? rule.pattern.flags : rule.pattern.flags + "g");
    let m: RegExpExecArray | null;
    let count = 0;
    while ((m = re.exec(masked)) !== null) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      if (++count > maxPerRule) break;
      const { line, col } = lineCol(masked, m.index);
      candidates.push({
        ruleId: rule.id,
        label: rule.label,
        category: rule.category,
        line,
        col,
        index: m.index,
        length: m[0].length,
        text: text.slice(m.index, m.index + m[0].length).trim(),
        weight: rule.weight,
        advice: rule.advice,
      });
    }
  }

  // Programmatic checks (no span-hungry regexes so they never swallow other hits).
  const runHits = findVerbRun(masked, text);
  candidates.push(...runHits);

  candidates.sort((a, b) => b.weight - a.weight || a.index - b.index || b.length - a.length);
  const kept: Hit[] = [];
  for (const c of candidates) {
    const end = c.index + c.length;
    if (kept.some((k) => c.index < k.index + k.length && k.index < end)) continue;
    kept.push(c);
  }
  kept.sort((a, b) => a.index - b.index);
  return kept;
}

/**
 * Three or more sentences in a row ending with the same 「です／ます」 tail.
 * Emits one lightweight hit on the third sentence end; the span stays short.
 */
function findVerbRun(masked: string, text: string): Hit[] {
  const hits: Hit[] = [];
  const sentenceEnd = /(?:です|ます|でした|ました)[。]/gu;
  const ends: RegExpExecArray[] = [];
  let m: RegExpExecArray | null;
  while ((m = sentenceEnd.exec(masked)) !== null) {
    if (m[0].length === 0) {
      sentenceEnd.lastIndex++;
      continue;
    }
    ends.push(m);
  }
  for (let i = 2; i < ends.length; i++) {
    const before = ends[i - 2].index + ends[i - 2][0].length;
    // only count when the three sentences sit in the same paragraph (no blank line)
    if (/\n\s*\n/.test(masked.slice(before, ends[i - 1].index))) continue;
    const shortEnough = ends[i].index - ends[i - 2].index < 160;
    if (!shortEnough) continue;
    const { line, col } = lineCol(masked, ends[i].index);
    hits.push({
      ruleId: "desu-run",
      label: "「です／ます」文末が3文続く",
      category: "structure",
      line,
      col,
      index: ends[i].index,
      length: ends[i][0].length,
      text: text.slice(ends[i].index, ends[i].index + ends[i][0].length),
      weight: 1,
      advice: "文末のリズムを散らす。",
    });
  }
  return hits;
}

/** Count characters that are not whitespace. Code and URLs still count. */
export function visibleLength(text: string): number {
  let n = 0;
  for (const ch of text) {
    if (!/\s/.test(ch)) n++;
  }
  return n;
}

/**
 * Score 0..100. Calibration: one weight-2 hit per 100 characters ≈ 45.
 * Formula is linear in density, capped, with diminishing returns from
 * repeated hits of the same rule so a wall of one phrase cannot max it out.
 */
export function analyze(text: string, opts: AnalyzeOptions = {}): Report {
  const hits = findHits(text, opts);
  const chars = visibleLength(text);
  const byCategory = { stock: 0, structure: 0, symbol: 0, grammar: 0 } as Record<Category, number>;

  const seen: Record<string, number> = {};
  let points = 0;
  for (const h of hits) {
    const n = (seen[h.ruleId] = (seen[h.ruleId] ?? 0) + 1);
    const w = n <= 2 ? h.weight : h.weight * 0.3;
    points += w;
    byCategory[h.category] += w;
  }

  const density = chars > 0 ? (points / chars) * 100 : 0;
  // Short snippets are damped so a single phrase cannot max out a one-liner.
  const effective = Math.max(chars, 120);
  const score = chars === 0 ? 0 : Math.min(100, Math.round((points / effective) * 100 * 13));
  return { score, level: levelOf(score), chars, density, hits, byCategory };
}
