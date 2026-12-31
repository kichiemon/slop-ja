# slop-ja

[![test](https://github.com/kichiemon/slop-ja/actions/workflows/ci.yml/badge.svg)](https://github.com/kichiemon/slop-ja/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/kichiemon/slop-ja)](https://github.com/kichiemon/slop-ja/releases)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**貼るだけ。日本語の「中身のない定型文」を 0〜100 で採点する。**

![slop-ja — その文章、slop っぽい？](docs/og.png)

日本語の文章に潜む「中身を増やさない定型の言い回し（slop）」を、その場で指摘して 0〜100 で採点する静的リンターです。
モデルは呼びません。通信もしません。規則だけで判定するので、同じ文には必ず同じ結果が出ます。

> A deterministic linter for Japanese "AI-ish" phrasing. No LLM calls, no network. Paste text, get a 0–100 score with line/column hits and rewrite hints.

![slop-ja の画面](docs/screenshot.png)

## 使い方

```bash
npx github:kichiemon/slop-ja check draft.md
```

npm には近いうちに出します（`npx slop-ja`）。

ブラウザだけで試すなら https://slop-ja.pages.dev/ 。

標準入力からも読めます。

```bash
pbpaste | npx github:kichiemon/slop-ja check -
```

出力:

```text
draft.md  ████████████████████  100 / 100  かなり slop

  1:1  現代社会において／近年において  「現代社会において」
         → 時代の前置きを落として、具体を書く。
  1:75  浮き彫り  「浮き彫り」
         → 何が分かったのかを直接書く。
  1:87  重要なのは〜  「重要なのは」
         → 「重要」と言わず、重要な中身を主語にする。
  1:112  〜ではないでしょうか  「ではないでしょうか」
         → 問いかけで逃げず、主張をそのまま書く。
  1:122  本記事では／この記事では  「本記事では」
         → 記事の自己紹介は要らない。用件から書く。
  1:156  〜していきます／していきましょう  「していきます」
         → 「する」で終える。

  文体メモ（点数に含めない・文体や記法の選択）
  1:60  非常に／極めて／著しく  「著しく」

  観察（点数に含めない）
  文の長さが揃っている（CV 0.088、目安 0.45 未満は単調）
```

### オプション

| オプション | 動作 |
| --- | --- |
| `--json` | 結果を JSON で出力（`score` / `hits` / `byCategory` など） |
| `--score-only` | 点数のみ |
| `--min <n>` | 点数が n 未満なら終了コード 1 |
| `--max <n>` | 点数が n 以上なら終了コード 1（基準として使う） |
| `--feedback` | 指摘を AI に渡せる修正指示文に整形して出力 |
| `--min-weight <n>` | 重み n 未満の指摘を無視（1〜3） |
| `--ignore id,id` | 特定の規則を無効化 |
| `--no-color` | 色なし（`NO_COLOR` 環境変数も可） |

終了コードは 0（基準内）、1（`--min` 未満）、2（読み込み失敗）です。

### GitHub Action

```yaml
- name: Check Japanese prose
  uses: kichiemon/slop-ja/action@main
  with:
    files: "content/**/*.md"
    max: 15   # 15 点以上なら失敗
```

点数のほか、指摘を PR のチェック出力に表示します。`max` を指定すると、基準を超えた PR を落とせます（`min` は逆に、下回ったら落とす）。

### ブラウザで試す

`web/index.html` がそのまま動くプレイグラウンドです。ビルド手順は `npm run web`。

## 何を見ていて、何を見ていないか

「slop とは何か」の定義は [SLOP.md](SLOP.md) にあります。削っても主張の中身が変わらない定型表現だけを点数に数え、AI かどうかは判定しません。

| 層 | 何を見るか | 規則 | 点数 |
| --- | --- | --- | --- |
| slop | 前置き・自己言及（本記事では）、空洞の評価語（浮き彫り、多角的な視点）、ぼかし（〜ではないでしょうか）、見せかけの構え（〜が大切です）、単調なリズム | 50 本 | 入る |
| 文体メモ | 〜において／〜することができます／〜でしょう／非常に／幅広い／〜を通じて、箇条書き・太字・全角スペース・ダッシュ・！ | 15 本 | 入らない |

文体メモを分けている理由は実測です。人間の文章（Wikipedia 40 記事と Vue.js 日本語ドキュメント 12 本の計 52 文書）では「〜において」が 19 文書、「〜することができます」が 12 文書に出る一方、モデル 22 文書には 0 回。文体の選択と slop を混ぜると、丁寧に書いた人を誤って指摘します。

文単体ではなく **文のリズム** も見ています。文の長さのばらつき（CV）、接続詞で始まる文の割合、隣り合う文の語尾が同じ割合の 3 つで、単語の一致では拾えない「全部同じ調子で読める」文章を拾う弱い信号です（点数への寄与は半分）。

コードブロック、インラインコード、URL は判定対象から外しています。

点数とは別に **観察** を出します（点数に含めない）: 文長 CV・語尾一致・接続詞頭出し（リズム）、数字・日付・引用・英字語の密度（具体性）。具体性は、モデル 22 文書は平均 0.19 個/100 字、人間 52 文書は 2.8〜5.5 個で、具体性だけで分ける AUC は 0.990（対 Wikipedia）。`--feedback` にもこの観察を入れて、直すときの指示に含めます。

## AI へのフィードバックに使う

`--feedback` を付けると、指摘を AI に渡すための日本語の指示文に整形して出力します。

```bash
npx github:kichiemon/slop-ja check draft.md --feedback > feedback.txt
```

出力をそのまま AI エージェントのプロンプトに貼り、書き直させ、もう一度 `check` にかけて点数が下がったかを確かめる、という往復ができます。指摘は「行:桁・該当語・ルール名・直す方向」の形で、置換文字列ではないので、AI は文脈に合わせて書き直せます。

## 機械的に直す（`fix`）

「消しても主張・事実・数字が変わらない」と言い切れる型だけを、AI を使わずに置換・削除します。

```bash
npx github:kichiemon/slop-ja fix draft.md            # draft.md.slopfix.md に書き出し
npx github:kichiemon/slop-ja fix draft.md --in-place # 元ファイルを上書き
```

対象（例）: 「本記事では、」「現代社会において、」「重要なのは、」「まず第一に、」の削除、「〜ではないでしょうか」→「です」、「〜していきます」→「します」、「〜と言えるでしょう」→「と言える」。
「浮き彫り」「〜が大切です」のように書き方を判断する必要がある型は入れていません（`loop` で AI に任せます）。

実測: 人間のことば（です・ます 12 本）では 0/12 本しか動かず、Wikipedia 40 本でも 1 本のみ。モデルの文書は 22 本中 8 本が動き、平均 6.8 点下がりました（例: 100→63、40→18、15→3）。

## ループで直す（`loop`）

指摘 → 書き直し → 再採点 を回して、点数が下がるかを確かめます。書き直しは外部の AI CLI に任せます（既定 `agy -p`）。元のファイルは書き換えず、結果は `<file>.slopfix.md` に出します。

```bash
npx github:kichiemon/slop-ja loop draft.md
npx github:kichiemon/slop-ja loop draft.md --rewriter "codex exec" --rounds 2 --target 15
npx github:kichiemon/slop-ja loop draft.md --in-place
```

オプションは `--rewriter <cmd>`（プロンプトは引数1つで渡す）・`--rounds`（既定3）・`--target`（既定15）・`--out`・`--in-place`。使えるオプションは `--help` に出ます。

安全弁: 書き直しの結果が元の 0.5〜2.5 倍の長さでなければ採用しない／点数が下がらなければ採用しない／改善しなかったら書き出さない。内容の正しさは機械では見ていないので、書き出しは必ず人が読んでから使います。

実測（`benchmark/data/ai` の 5 本、既定の `agy -p`、1 往復）: 16→4、40→6、3→3、15→4、5→5。別の見本では 100→11。

## 結果の使い方（3 つ）

1. **書いたら点数を見る**: `npx github:kichiemon/slop-ja check draft.md --max 15` → 15 以上なら終了コード 1。CI・git hook・エディタのタスクにそのまま置ける。
2. **直す**: `fix`（機械的に消せる型）→ `loop`（残りを AI で直して再採点）→ 出力を人が読む。AI エージェントに渡すだけなら `check --feedback` の出力を貼る。
3. **記録する**: `--json` を日付つきで残すと、同じ文書の点数推移を見られる（直す前 → `fix` 後 → `loop` 後）。

GitHub Actions では `max` を指定して「点数が基準を超えたら落とす」ゲートにできる。

## 計測結果（このリポジトリで実測）

公開ベンチマーク（日本語版 Wikipedia 40 記事 vs モデル 22 文書）での比較。詳細と方法は [PAPER.md](PAPER.md)、生データは `benchmark/results.json`。

| ツール | 文書 AUC | 95% CI |
| --- | --- | --- |
| slop-ja | 0.953 | 0.897–0.989 |
| slop-check | 0.712 | 0.562–0.852 |
| nihongo-slopless | 0.059 | 0.014–0.118 |
| yomiyasu-lint | 0.485 | 0.376–0.605 |

です・ます 体の人間文書 12 本に対する数字は、平均 2.75 点、15 点以上 0/12、AUC 0.939（95% CI 0.848–0.992）。Wikipedia 40 記事では平均 2.02 点、15 点以上 1/40。モデル 22 文書は平均 20.9 点、15 点以上 15/22。

文単位（slop-ja）は AUC 0.547、閾値 15 で F1 0.076（最良閾値 1 で 0.175）。文書の文体差は分けられるが、1 文の判定は弱い。文に文書スコアを文脈として混ぜると（α=0）文単位 AUC は 0.951 まで戻る（`benchmark/context_eval.py`）。

速度: 1MB の日本語を 247ms（4.0 MB/s、中央値7回、Node 22 / Apple Silicon）。文・行・桁の位置は改行位置の二分探索で引いているので、長文でも二乗で遅くなりません。

再現するには:

```bash
python3 benchmark/fetch_wiki.py
python3 benchmark/gen_ai.py gemini
python3 benchmark/gen_ai.py codex
python3 benchmark/evaluate.py
node benchmark/polite_eval.mjs
node benchmark/rule_audit.mjs
```

このデータは同じ書き手・同じ題材に寄っていて、規則の降格もこのコーパスを見て決めているので、世の中の日本語全体での精度ではありません。

## 点数の読み方

0〜100 で、長さで正規化した slop 層の指摘密度から出します。350 文字未満は 350 文字として扱うので、一言だけの文が 100 点になることはありません。

| 点数 | ラベル |
| --- | --- |
| 0–14 | 自然 |
| 15–34 | やや slop |
| 35–59 | slop の疑い |
| 60–100 | かなり slop |

同じ規則の指摘は 2 回目まで加点し、3 回目以降は 0 になります。

## 判定の限界（先に読んでください）

- **誰が書いたかは判定しません。** 見ているのは言い回しの癖だけです。人が書いた文でも癖があれば指摘します。
- **校正の正しさは保証しません。** 指摘は「こう直せ」という提案で、意味を変えずに直せるかを機械では確かめていません。
- **較正は小さいデータです。** 上の「計測結果」の数字は開発用セットで測ったもので、日本語の一般的な文章で測った精度ではありません。公式な文書や翻訳調の文章では誤検知が増えます。実データで測り直すときは `scripts/eval.mjs` のディレクトリを差し替えて流してください。
- **「AI 検出」として使うものではありません。** 学術論文の判定や、人の投稿の通報には使えません。

## 似た道具との違い

同じ目的のものは既にあります。使い分けの目安です。

| | 何をするか | モデル | 出力 |
| --- | --- | --- | --- |
| slop-ja | 計測する（点数・指摘・文ごとの内訳） | 呼ばない | CLI / JSON / Web / Action |
| yomiyasu | 書き直す（意味を保って推敲） | 呼ぶ | Agent Skill |
| 他の静的リンター | 規則を出して終わること多い | 呼ばない | 規則ごとの指摘 |

slop-ja は「直す」をやりません。直す前後で点数が下がったかを測れること、同じ文なら同じ数字になること、1MB を 0.25 秒で処理できることを役割にしています。書き直しは yomiyasu などに渡し、slop-ja は採点と差分確認に使う想定です。

## 開発

```bash
npm install
npm test        # node:test + tsx
npm run build   # tsc → dist/
npm run web     # プレイグラウンドの app.js を再生成
```

規則は `src/rules.ts`、判定と採点は `src/detect.ts` です。新しい規則を足すときは、`test/detect.test.ts` に肯定・否定のテストを 1 本ずつ足してください。

```ts
{
  id: "kagi-wo-nigiru",
  label: "鍵を握る／鍵となる",
  category: "stock",
  pattern: /(?:鍵を握る|鍵となる|カギを握る|カギとなる)/gu,
  weight: 2,
  advice: "何がどう効くのかを直接書く。",
}
```

## ライセンス

MIT
