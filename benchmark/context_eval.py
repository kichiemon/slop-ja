#!/usr/bin/env python3
"""Does context help sentence-level ranking?

Each sentence gets its own slop-ja score plus the score of the document it
came from. Blend them:
    score_ctx(s) = (1 - alpha) * score_doc + alpha * score_sentence   (alpha=1 → no context)
Report sentence AUC for a sweep of alpha. Uses only dist/ (no network).
"""
import json
import pathlib
import random
import re
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent
DATA = ROOT / "data"


def load_docs():
    docs = []
    for kind in ("human", "ai"):
        for f in sorted((DATA / kind).glob("*.txt")):
            docs.append({"path": str(f), "label": 1 if kind == "ai" else 0})
    return docs


def auc(pos, neg):
    wins = 0.0
    for a in pos:
        for b in neg:
            wins += 1.0 if a > b else 0.5 if a == b else 0.0
    return wins / (len(pos) * len(neg))


def main():
    docs = load_docs()
    out = subprocess.run(
        ["node", str(ROOT / "slop_ja_batch.mjs"), *[d["path"] for d in docs]],
        capture_output=True, text=True, check=True,
    ).stdout
    batch = {r["path"]: r for r in json.loads(out)}

    rows = []
    for d in docs:
        rep = batch[d["path"]]
        for s in rep["sentences"]:
            t = s["text"].strip()
            if not (20 <= len(t) <= 120):
                continue
            if re.match(r"^[#|*\-\[\]()]|^\s*\|", t):
                continue
            rows.append((d["label"], s["score"], rep["score"]))

    random.seed(20261229)
    res = {"n_ai": sum(1 for r in rows if r[0] == 1), "n_human": sum(1 for r in rows if r[0] == 0), "sweep": []}
    for a in [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1.0]:
        pos = [(1 - a) * doc + a * sent for label, sent, doc in rows if label == 1]
        neg = [(1 - a) * doc + a * sent for label, sent, doc in rows if label == 0]
        v = auc(pos, neg)
        # bootstrap CI
        boot = []
        for _ in range(500):
            p = [random.choice(pos) for _ in pos]
            n = [random.choice(neg) for _ in neg]
            boot.append(auc(p, n))
        boot.sort()
        res["sweep"].append({
            "alpha": a, "auc": round(v, 3),
            "ci95": [round(boot[12], 3), round(boot[487], 3)],
        })
        print(f"alpha={a:>3}  AUC={v:.3f}  CI95={boot[12]:.3f}-{boot[487]:.3f}")
    best = max(res["sweep"], key=lambda x: x["auc"])
    res["best"] = best
    (ROOT / "context_results.json").write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
    print("best", best)


if __name__ == "__main__":
    main()
