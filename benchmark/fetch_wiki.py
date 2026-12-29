#!/usr/bin/env python3
"""Fetch human-written Japanese prose from ja.wikipedia (CC BY-SA 4.0).

Saves plain-text extracts and a provenance record (title, revision id, url).
Human corpus: random main-namespace articles, lead + body text.
"""
import json
import pathlib
import random
import time
import urllib.parse
import urllib.request

API = "https://ja.wikipedia.org/w/api.php"
UA = "ja-slop-bench/0.1 (https://github.com/kichiemon/slop-ja; benchmark)"
OUT = pathlib.Path(__file__).resolve().parent / "data" / "human"
N_ARTICLES = 40
MIN_CHARS = 800
MAX_CHARS = 6000


def get(params: dict):
    url = API + "?" + urllib.parse.urlencode({**params, "format": "json", "formatversion": "2"})
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    random.seed(20261229)
    seen: set[int] = set()
    records = []
    while len(records) < N_ARTICLES:
        batch = get({"action": "query", "list": "random", "rnnamespace": 0, "rnlimit": 10})["query"]["random"]
        ids = [a["id"] for a in batch if a["id"] not in seen]
        info = get({
            "action": "query",
            "pageids": "|".join(map(str, ids)),
            "prop": "extracts|revisions",
            "explaintext": "1",
            "exsectionformat": "plain",
            "rvprop": "ids|timestamp",
            "rvslots": "main",
        })
        for page in info["query"]["pages"]:
            pid = page["pageid"]
            if pid in seen:
                continue
            text = page.get("extract") or ""
            if not (MIN_CHARS <= len(text) <= MAX_CHARS):
                continue
            if "may refer to" in text[:200] or "は、以下の" in text[:80]:
                continue
            rev = page["revisions"][0]
            seen.add(pid)
            (OUT / f"wiki_{pid}.txt").write_text(text, encoding="utf-8")
            records.append({
                "file": f"wiki_{pid}.txt",
                "title": page["title"],
                "revid": rev["revid"],
                "timestamp": rev["timestamp"],
                "url": f"https://ja.wikipedia.org/w/index.php?oldid={rev['revid']}",
                "license": "CC BY-SA 4.0",
                "chars": len(text),
            })
            print(len(records), page["title"], len(text))
            if len(records) >= N_ARTICLES:
                break
        time.sleep(0.5)
    (OUT.parent / "human_provenance.json").write_text(
        json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
