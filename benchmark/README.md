# 日本語スロップ検出ベンチマーク

`data/` と `results.json` は評価用のデータとその結果。

## データ

- `data/human/` — 日本語版 Wikipedia の無作為 40 記事の本文。**CC BY-SA 4.0**。
  記事名・版 ID・URL は `data/human_provenance.json` にある。
  再配布する場合はこの出典表示とライセンスを引き継ぐこと。
- `data/ai/` — Gemini（`agy`）×12、Codex ×10 の生成文書。生成した本人が **CC0** として提供する。

## 再現

```bash
python3 fetch_wiki.py
python3 gen_ai.py gemini
python3 gen_ai.py codex
python3 evaluate.py
```

`ai/` は生成時にモデルとプロンプトを `data/ai_provenance_*.json` に記録する。
再生成すると文面は変わるので、`results.json` の数値も変わりうる。
