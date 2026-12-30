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
  parts: { numbers: number; dates: number; quoted: number; latin: number };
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
  mild: "やや slop",
  sloppy: "slop の疑い",
  slop: "かなり slop",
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

/** Offsets of every newline, so line/column lookup is O(log n) instead of O(n). */
function newlineIndex(masked: string): number[] {
  const idx: number[] = [];
  for (let i = 0; i < masked.length; i++) if (masked.charCodeAt(i) === 10) idx.push(i);
  return idx;
}

function lineColAt(newlines: number[], index: number): { line: number; col: number } {
  let lo = 0;
  let hi = newlines.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (newlines[mid] < index) lo = mid + 1;
    else hi = mid;
  }
  const line = lo + 1;
  const lastNl = lo === 0 ? -1 : newlines[lo - 1];
  return { line, col: index - lastNl };
}

/**
 * Deterministic scan. Returns every hit ordered by position.
 * Overlapping matches: the heavier rule wins, the rest are dropped.
 */
export function findHits(text: string, opts: AnalyzeOptions = {}): Hit[] {
  const masked = maskText(text);
  const newlines = newlineIndex(masked);
  const minWeight = opts.minWeight ?? 1;
  const ignore = new Set(opts.ignore ?? []);
  const maxPerRule = opts.maxPerRule ?? 20;
  const candidates: Hit[] = [];

  for (const rule of RULES) {
    if (ignore.has(rule.id) || rule.weight < minWeight) continue;
    const re = new RegExp(
      rule.pattern.source,
      rule.pattern.flags.includes("g") ? rule.pattern.flags : rule.pattern.flags + "g",
    );
    let m: RegExpExecArray | null;
    let count = 0;
    while ((m = re.exec(masked)) !== null) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      if (++count > maxPerRule) break;
      const { line, col } = lineColAt(newlines, m.index);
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
        tier: rule.tier ?? "slop",
      });
    }
  }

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

/** 具体性の道具: 数字・日付・引用・英字語（コード含む）。 */
export function countConcrete(text: string): Specificity["parts"] {
  const numbers = (text.match(/[0-9０-９]+(?:[.,][0-9]+)?/g) ?? []).length;
  const dates = (text.match(/[0-9０-９]+\s*(?:年|月|日|時|分|秒|回|個|人|円|%|％)/g) ?? []).length;
  const quoted = (text.match(/「[^」]{1,20}」/g) ?? []).length;
  const latin = (text.match(/\b[A-Z][A-Za-z0-9.+-]{1,}\b|`[^`]+`/g) ?? []).length;
  return { numbers, dates, quoted, latin };
}

export function specificityOf(text: string, chars: number): Specificity {
  const parts = countConcrete(text);
  const markers = parts.numbers + parts.dates + parts.quoted + parts.latin;
  const per100 = chars > 0 ? Math.round((markers / chars) * 100 * 100) / 100 : 0;
  const level = per100 >= 2 ? "concrete" : per100 >= 0.8 ? "mixed" : "abstract";
  return { markers, per100, level, parts };
}

/** Count characters that are not whitespace. */
export function visibleLength(text: string): number {
  let n = 0;
  for (const ch of text) if (!/\s/.test(ch)) n++;
  return n;
}

const SENTENCE_END = /[。！？!?]/;
const CONNECTIVE_HEAD =
  /^(?:しかし|また|さらに|一方|したがって|このように|加えて|つまり|そのため|だから|ところが|なお|ただし|そして|まず|次に|最後に)/u;

/** Split on sentence punctuation; keep the delimiter with its sentence. */
export function splitSentences(text: string): { index: number; text: string }[] {
  const out: { index: number; text: string }[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (SENTENCE_END.test(text[i])) {
      const seg = text.slice(start, i + 1);
      if (seg.trim()) out.push({ index: start, text: seg });
      start = i + 1;
    }
  }
  const tail = text.slice(start);
  if (tail.trim()) out.push({ index: start, text: tail });
  return out;
}

function pointsOfHits(hits: Hit[]): number {
  const seen: Record<string, number> = {};
  let points = 0;
  for (const h of hits) {
    if (h.tier !== "slop") continue;
    const n = (seen[h.ruleId] = (seen[h.ruleId] ?? 0) + 1);
    if (n <= 2) points += h.weight;  // 3rd+ occurrence of the same rule adds nothing
  }
  return points;
}

function scoreOf(points: number, chars: number): number {
  if (chars === 0) return 0;
  // Short snippets are damped (350-char floor) so one phrase repeated in a
  // one-liner cannot max out the scale.
  // sqrt の分母: 文字数で割り切ると「水増しすれば点が下がる」ことになるため、長さの効きを弱める。
  return Math.min(100, Math.round((points / Math.sqrt(Math.max(chars, 350))) * 250));
}

/**
 * Score 0..100.
 * Phrase hits give the bulk of the points. On top of that, three rhythm signals
 * add up to 3 points: uniform sentence length, connective openings, repeated
 * endings. These catch "everything reads the same" prose that no single phrase
 * reveals. Calibration: one weight-2 hit per 100 characters ≈ 45.
 */
export function analyze(text: string, opts: AnalyzeOptions = {}): Report {
  const hits = findHits(text, opts);
  const chars = visibleLength(text);
  const byCategory = { stock: 0, structure: 0, symbol: 0, grammar: 0 } as Record<Category, number>;
  const attribution: Record<string, number> = {};

  const seen: Record<string, number> = {};
  let phrasePoints = 0;
  for (const h of hits) {
    if (h.tier !== "slop") continue;
    const n = (seen[h.ruleId] = (seen[h.ruleId] ?? 0) + 1);
    const w = n <= 2 ? h.weight : 0;
    phrasePoints += w;
    byCategory[h.category] += w;
    attribution[h.ruleId] = (attribution[h.ruleId] ?? 0) + w;
  }

  const parts = splitSentences(text);
  const lengths: number[] = [];
  const sentences: Sentence[] = [];
  let connective = 0;
  for (const p of parts) {
    const len = visibleLength(p.text);
    if (len >= 8) lengths.push(len);
    if (CONNECTIVE_HEAD.test(p.text.trim())) connective++;
    const inside = hits.filter((h) => h.index >= p.index && h.index < p.index + p.text.length);
    sentences.push({
      index: p.index,
      text: p.text,
      score: scoreOf(pointsOfHits(inside), len),
      hits: inside.length,
    });
  }

  // rhythm signals
  const n = lengths.length;
  const mean = n ? lengths.reduce((a, b) => a + b, 0) / n : 0;
  const sd = n ? Math.sqrt(lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / n) : 0;
  const lengthCv = mean > 0 ? sd / mean : 1;
  const connectiveRatio = sentences.length ? connective / sentences.length : 0;
  let repeat = 0;
  for (let i = 1; i < sentences.length; i++) {
    const a = sentences[i - 1].text.trim().slice(-2);
    const b = sentences[i].text.trim().slice(-2);
    if (a.length === 2 && a === b) repeat++;
  }
  const endingRepeat = sentences.length > 1 ? repeat / (sentences.length - 1) : 0;

  let structPoints = 0;
  if (n >= 4) {
    if (lengthCv < 0.45) structPoints += (0.45 - lengthCv) / 0.45;
    if (connectiveRatio >= 0.25) structPoints += Math.min(1, (connectiveRatio - 0.25) / 0.25);
    if (endingRepeat >= 0.4) structPoints += Math.min(1, (endingRepeat - 0.4) / 0.3);
  }

  const points = phrasePoints + structPoints * 0.5;
  const density = chars > 0 ? (points / chars) * 100 : 0;
  const score = chars === 0 ? 0 : scoreOf(points, chars);
  attribution["structure:rhythm"] = Math.round(structPoints * 100) / 100;

  return {
    score,
    level: levelOf(score),
    chars,
    density,
    hits,
    byCategory,
    sentences,
    structure: {
      sentences: sentences.length,
      lengthCv: Math.round(lengthCv * 1000) / 1000,
      connectiveRatio: Math.round(connectiveRatio * 1000) / 1000,
      endingRepeat: Math.round(endingRepeat * 1000) / 1000,
      points: Math.round(structPoints * 100) / 100,
    },
    specificity: specificityOf(text, chars),
    attribution,
  };
}
