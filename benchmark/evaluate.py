#!/usr/bin/env python3
"""Compare slop-ja against other Japanese AI-slop linters on the benchmark.

Document level: ROC-AUC (Mann-Whitney U) with bootstrap 95% CI, n=62 documents.
Sentence level: slop-ja only; precision/recall/F1 at score>=15 with bootstrap CI.

Tools:
  slop-ja            this repo (dist/index.js)
  slop-check         guoziyu415/slop-check   (score per 2,000 chars)
  nihongo-slopless   skeisuke1977/nihongo-slopless (finding count)
  yomiyasu-lint      yomiyasu_lint.py (見直し候補 count)

Usage: python3 benchmark/evaluate.py
"""
import json
import pathlib
import random
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
REPO = ROOT.parent
DATA = ROOT / "data"
RESULTS = ROOT / "results.json"
YOMIYASU_LINT = pathlib.Path.home() / ".hermes/skills/yomiyasu/scripts/yomiyasu_lint.py"

random.seed(20261229)


def sh(cmd, timeout=600):
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    return p.stdout


def load_docs():
    docs = []
    for kind in ("human", "ai"):
        for f in sorted((DATA / kind).glob("*.txt")):
            docs.append({"path": str(f), "label": 1 if kind == "ai" else 0, "kind": kind})
    return docs


def score_slop_ja(paths):
    out = json.loads(sh(["node", str(ROOT / "slop_ja_batch.mjs"), *paths], timeout=900))
    return {r["path"]: r for r in out}


def score_slop_check(paths):
    """slop-check --json prints NDJSON: {"file":..., "score": 15.1, ...}."""
    out = sh(["npx", "-y", "github:guoziyu415/slop-check", "--json", *paths], timeout=1800)
    scores = {}
    for line in out.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            item = json.loads(line)
        except json.JSONDecodeError:
            continue
        if "file" in item and "score" in item:
            scores[item["file"]] = float(item["score"])
    return scores


def score_nihongo_slopless(paths):
    out = sh(["npx", "-y", "nihongo-slopless@latest", *paths], timeout=1800)
    try:
        data = json.loads(out)
    except json.JSONDecodeError:
        sys.stderr.write("nihongo-slopless: JSON を読めません\n" + out[:500] + "\n")
        return {}
    scores = {}
    for f in data.get("files", []):
        scores[str(f["path"])] = float(len(f.get("messages", [])))
    if not scores:
        sys.stderr.write("nihongo-slopless: 出力に files がありません\n" + out[:500] + "\n")
    return scores


def score_yomiyasu(paths):
    scores = {}
    for p in paths:
        out = sh([sys.executable, str(YOMIYASU_LINT), p], timeout=300)
        m = re.search(r"見直し候補:\s*(\d+)件", out)
        scores[p] = float(m.group(1)) if m else 0.0
    return scores


def auc(pos, neg):
    """P(score_pos > score_neg) + 0.5*ties."""
    if not pos or not neg:
        return float("nan")
    wins = 0.0
    for a in pos:
        for b in neg:
            wins += 1.0 if a > b else 0.5 if a == b else 0.0
    return wins / (len(pos) * len(neg))


def bootstrap_ci(pos, neg, fn, n=2000):
    vals = []
    for _ in range(n):
        p = [random.choice(pos) for _ in pos]
        q = [random.choice(neg) for _ in neg]
        vals.append(fn(p, q))
    vals.sort()
    return vals[int(0.025 * n)], vals[int(0.975 * n) - 1]


def prf(tp, fp, fn):
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    f = 2 * p * r / (p + r) if p + r else 0.0
    return p, r, f


def sentence_level(docs, slop_docs, th=15):
    ai, hu = [], []
    for d in docs:
        ss = slop_docs[d["path"]]["sentences"]
        for s in ss:
            t = s["text"].strip()
            if not (20 <= len(t) <= 120):
                continue
            if re.match(r"^[#|*\-\[\]()]|^\s*\|", t):
                continue
            (ai if d["label"] == 1 else hu).append((t, s["score"]))
    def counts(th):
        tp = sum(1 for _, v in ai if v >= th)
        fn = len(ai) - tp
        fp = sum(1 for _, v in hu if v >= th)
        return tp, fp, fn
    tp, fp, fn = counts(th)
    p, r, f = prf(tp, fp, fn)

    # sentence AUC
    s_auc = auc([v for _, v in ai], [v for _, v in hu])
    lo, hi = bootstrap_ci([v for _, v in ai], [v for _, v in hu], auc)

    # best F1 over thresholds (reported with its threshold, not as the headline)
    best = max(((th2, prf(*counts(th2))[2]) for th2 in range(1, 101)), key=lambda x: x[1])
    def boot(th2):
        a = [random.choice(ai)[1] for _ in ai]
        h = [random.choice(hu)[1] for _ in hu]
        _tp = sum(1 for v in a if v >= th2)
        _fp = sum(1 for v in h if v >= th2)
        return prf(_tp, _fp, len(a) - _tp)[2]
    vals = sorted(boot(th) for _ in range(1000))
    return {
        "n_ai": len(ai), "n_human": len(hu), "threshold": th,
        "tp": tp, "fp": fp, "fn": fn,
        "precision": round(p, 3), "recall": round(r, 3), "f1": round(f, 3),
        "f1_ci95": [round(vals[25], 3), round(vals[974], 3)],
        "auc": round(s_auc, 3), "auc_ci95": [round(lo, 3), round(hi, 3)],
        "best_threshold": best[0], "best_f1": round(best[1], 3),
    }


def main():
    docs = load_docs()
    paths = [d["path"] for d in docs]
    scores = {
        "slop-ja": {p: v["score"] for p, v in score_slop_ja(paths).items()},
        "slop-check": score_slop_check(paths),
        "nihongo-slopless": score_nihongo_slopless(paths),
        "yomiyasu-lint": score_yomiyasu(paths),
    }

    res = {"documents": {"n": len(docs), "human": sum(1 for d in docs if d["label"] == 0), "ai": sum(1 for d in docs if d["label"] == 1)}, "tools": {}}
    # match scores to documents by basename (each tool echoes paths its own way)
    keys = {d["path"]: pathlib.Path(d["path"]).name for d in docs}
    for name, sc in scores.items():
        by_base = {}
        for p, v in sc.items():
            by_base[pathlib.Path(p).name] = v
            by_base[p] = v
        pos = [by_base[keys[d["path"]]] for d in docs if d["label"] == 1 and keys[d["path"]] in by_base]
        neg = [by_base[keys[d["path"]]] for d in docs if d["label"] == 0 and keys[d["path"]] in by_base]
        a = auc(pos, neg)
        lo, hi = bootstrap_ci(pos, neg, auc)
        res["tools"][name] = {
            "n_ai": len(pos), "n_human": len(neg),
            "auc": round(a, 3), "auc_ci95": [round(lo, 3), round(hi, 3)],
            "mean_ai": round(sum(pos) / max(1, len(pos)), 2),
            "mean_human": round(sum(neg) / max(1, len(neg)), 2),
        }

    slop_report = {p: v for p, v in score_slop_ja(paths).items()}
    res["sentences_slop_ja"] = sentence_level(docs, slop_report)
    res["provenance"] = {
        "human": "ja.wikipedia random articles (CC BY-SA 4.0), 40 docs",
        "ai": "Gemini (agy) x12, Codex x10, 400-600 chars, 12 topics",
    }
    RESULTS.write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")

    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
