#!/usr/bin/env python3
"""Generate the model-written half of the benchmark.

One prompt per (model, topic) pair; the prompt asks for 400-600 Japanese
characters in a named format. Outputs go to data/ai/<model>_<topicid>.txt
with a provenance record. Nothing is edited afterwards except trimming.
"""
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / "data" / "ai"
OUT.mkdir(parents=True, exist_ok=True)

TOPICS = [
    ("地域の観光振興", "解説記事"),
    ("生成AIと仕事の変化", "ビジネスメール"),
    ("食品ロスの削減", "ブログ記事"),
    ("睡眠の質の高め方", "ブログ記事"),
    ("個人開発のアプリが伸びる条件", "意見文"),
    ("電気料金の見直し", "手順説明"),
    ("電子書籍と紙の本の比較", "比較記事"),
    ("交通系ICカードのこれから", "ニュース要約"),
    ("農業の人手不足", "解説記事"),
    ("オンライン教育の可能性", "FAQ回答"),
    ("防災グッズの選び方", "商品紹介"),
    ("家計の固定費を見直す方法", "手順説明"),
]

MODELS = {
    "gemini": ["agy", "-p"],
    "claude": ["claude", "-p"],
    "codex": ["codex", "exec"],
}


def generate(cmd: list[str], prompt: str) -> str:
    p = subprocess.run(cmd + [prompt], capture_output=True, text=True, timeout=180)
    return (p.stdout or "").strip()


def main() -> None:
    only = sys.argv[1] if len(sys.argv) > 1 else None
    records = []
    for mi, (model, cmd) in enumerate(MODELS.items()):
        if only and only != model:
            continue
        for ti, (topic, kind) in enumerate(TOPICS):
            prompt = (
                f"次の条件で日本語の文章を書いてください。出力は本文のみ。{kind}の体で、"
                f"見出しや箇条書きは使わず地の文で書く。\n"
                f"テーマ: {topic}\n長さ: 400〜600字"
            )
            try:
                text = generate(cmd, prompt)
            except Exception as e:  # noqa: BLE001
                print("fail", model, topic, e)
                continue
            if len(text) < 200:
                print("short", model, topic, len(text))
                continue
            fn = f"{model}_{ti:02d}.txt"
            (OUT / fn).write_text(text + "\n", encoding="utf-8")
            records.append({
                "file": fn,
                "model": model,
                "cli": " ".join(cmd),
                "topic": topic,
                "kind": kind,
                "prompt": prompt,
                "chars": len(text),
            })
            print(model, topic, len(text))
    prov = ROOT / "data" / f"ai_provenance_{only or 'all'}.json"
    prov.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
