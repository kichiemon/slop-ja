# 告知ドラフト（slop-ja）

数字は 2026-12-31 時点の実測。変えたら直す。

## X（日本語・メイン）

```
日本語の文章、AIっぽく見える定型句を 0〜100 で採点するツールを作りました。

「本記事では」「浮き彫り」「〜ではないでしょうか」みたいな、削っても中身が変わらない言い回しだけを点数にします。

貼るだけで判定。ルールベースなので同じ文は必ず同じ点、通信なし、1MB を 0.25 秒。

https://slop-ja.pages.dev/
```

## X（日本語・ビフォーアフター）

```
「重要なのは、技術を正しく理解し、適切に活用することではないでしょうか。」

これを slop-ja で採点すると 100 点。
直して再採点すると 11 点でした。

点数があると、直ったかどうかが分かります。

https://slop-ja.pages.dev/
```

## X（日本語・誤爆の話）

```
「AIっぽさ」の判定、いちばん怖いのは人間を誤爆することなので、人間の文章 52 本（Wikipedia 40 + 日本語ドキュメント 12）で規則を 1 本ずつ点検しました。

「〜において」は人間 19 文書で使っていたので点数から外しました。
残した 50 本で、人間の 15 点超えは 1/52。

https://github.com/kichiemon/slop-ja
```

## X（英語）

```
Made slop-ja: a deterministic Japanese "AI-slop" linter. No LLM, no network.

Paste text → 0–100 score, per-line hits, rewrite hints (--feedback for LLMs).
50 scored rules + 15 style notes, 0.953 doc-level AUC on a public 62-doc benchmark.

https://slop-ja.pages.dev/
https://github.com/kichiemon/slop-ja
```

## Zenn / note 記事

タイトル案: 「AIっぽい日本語を 0〜100 で採点する『slop-ja』を作った — 定義・実測・限界」

構成:
1. 作ったもの（貼るだけ採点、CLI、`fix`、`loop`）
2. slop の定義（削っても内容が変わらない定型表現、4 条件、5 類型）— `SLOP.md`
3. 規則を 2 層に分けた話（人間のコーパスで「〜において」が 19/52 文書に出たので降格）
4. 「短ければ slop」ではない（点数式の分母を sqrt にした理由と、水増しテストの実測）
5. 計測（AUC 0.953、です・ます人 0.939、文単位は 0.547 と弱い）
6. 具体性（数字・日付・引用の密度）だけで AUC 0.990 という観察、点数には入れない理由
7. 限界（循環、小さいデータ、意味保持は未検証）

## Hacker News / Reddit 向け（英語）

- HN: Show HN: slop-ja – deterministic Japanese AI-slop linter (no LLM)
- 本文: what it counts, what it doesn't (no AI detection), benchmark on 62 docs, limitations (same-corpus rule selection, sentence-level AUC 0.547).
