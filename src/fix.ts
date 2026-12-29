import type { Hit } from "./detect.js";

/**
 * 機械的に安全に直せる型だけを扱う。
 * 対象は「消しても主張・事実・数字が変わらない」と言い切れる slop tier の一部。
 * 意味の判断が要る型（「浮き彫り」「〜が大切です」など）はここに入れない（loop で AI に任せる）。
 */
type Fix = (matched: string, ctx: string) => string;

const DELETE = (): string => "";

/** 直後に句読点が来ていたら一緒に消すためのチェック用 */
function fixTable(): Record<string, Fix> {
  return {
    // ---- 前置き・自己言及: まるごと消す ----
    "honkiji-dewa": DELETE,
    "gendai-shakai": DELETE,
    "mazu-daiichi": DELETE,
    "matomeruto": DELETE,
    "juuyounanowa": DELETE, // 「重要なのは、」→消す（後ろが主語になる）

    // ---- ぼかし: 言い切りに置き換える ----
    "to-ieru-deshou": (m) => (m.includes("と言えそう") ? "と言えそうだ" : "と言える"),
    "dewa-naideshouka": () => "です",
    "ikagadeshouka": () => "",
    "ikagadeshita": () => "",
    "ni-hokanarimasen": () => "です",
    "kagon-dewanai": () => "だ",
    "ichijo-ni": () => "",

    // ---- 文末の伸ばし ----
    "shiteikimasu": (m) => (m.includes("いきましょう") ? "しましょう" : "します"),

  };
}

/** マッチを含む文のコンテキスト（前後の 40 文字）を渡す */
function contextOf(text: string, h: Hit): string {
  return text.slice(Math.max(0, h.index - 40), h.index + h.length + 40);
}

/**
 * 決定的な修正。rlue ごとの変換表に載っている slop ヒットだけを、後ろから順に置換する。
 * 返り値: 修正後のテキストと、適用した変換の一覧。
 */
export function fixText(text: string, hits: Hit[]): { text: string; applied: { ruleId: string; from: string; to: string }[] } {
  const table = fixTable();
  const target = hits.filter((h) => h.tier === "slop" && h.ruleId in table);
  // 後ろから適用して index を保つ
  let out = text;
  const applied: { ruleId: string; from: string; to: string }[] = [];
  for (const h of [...target].sort((a, b) => b.index - a.index)) {
    const fn = table[h.ruleId];
    const matched = out.slice(h.index, h.index + h.length);
    const ctx = contextOf(out, h);
    let replacement = fn(matched, ctx);
    // 「重要なのは、」のように直後が「、」の場合はそれも消す
    const rest = out.slice(h.index + h.length);
    if (replacement === "" && /^[、。]/.test(rest)) {
      replacement = "";
      out = out.slice(0, h.index) + out.slice(h.index + h.length + 1);
    } else {
      out = out.slice(0, h.index) + replacement + rest;
    }
    applied.push({ ruleId: h.ruleId, from: matched, to: replacement });
  }
  return { text: cleanup(out), applied };
}

/** 消したあとの句読点・空白の後始末 */
function cleanup(t: string): string {
  let s = t;
  s = s.replace(/、\s*、/g, "、");
  s = s.replace(/、\s*。/g, "。");
  s = s.replace(/。\s*。/g, "。");
  s = s.replace(/^\s*[、。]\s*/gm, "");
  s = s.replace(/[ \t]+$/gm, "");
  s = s.replace(/\n{3,}/g, "\n\n");
  return s.trim() + "\n";
}
