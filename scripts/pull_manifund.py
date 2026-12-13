"""Pull Manifund projects and comments back to a cutoff date, and every user.

Usage:  python3 scripts/pull_manifund.py [--since 2023-01-01] [--only projects|comments|users]

Writes:
  data/raw/manifund_projects.jsonl   one raw API record per line
  data/raw/manifund_projects.csv     flat table for the shortlist sheet
  data/raw/manifund_comments.jsonl   one raw comment per line
  data/raw/manifund_users.jsonl      every user, with regranter_status and their transactions
                                     (from_id, to_id, project, amount, date): who gave what

Stdlib only (Python 3.9+). Pages with the API's `before` timestamp, 100 per call.
"""
import argparse
import csv
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://manifund.org/api/v0/"
ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"


def fetch(endpoint, before=None):
    url = API + endpoint + ("?" + urllib.parse.urlencode({"before": before}) if before else "")
    req = urllib.request.Request(url, headers={"User-Agent": "grantmaker-sim-research/0.1"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.load(resp)
        except Exception as e:  # network hiccup: back off and retry
            if attempt == 3:
                raise
            print(f"  retry after error: {e}")
            time.sleep(2 ** attempt * 2)


def word_count(text):
    return len(re.findall(r"\b\w+\b", text or ""))


def flatten(r):
    raised = sum(t.get("amount", 0) for t in r.get("txns", []) if t.get("token") == "USD")
    return {
        "id": r["id"],
        "title": r["title"],
        "created_at": r["created_at"][:10],
        "type": r.get("type"),
        "stage": r.get("stage"),
        "funding_goal": r.get("funding_goal"),
        "min_funding": r.get("min_funding"),
        "raised_usd": raised,
        "n_txns": len(r.get("txns", [])),
        "causes": ";".join(c["slug"] for c in r.get("causes", [])),
        "creator": (r.get("profiles") or {}).get("full_name"),
        "word_count": word_count(r.get("description")),
        "url": f"https://manifund.org/projects/{r['slug']}",
        "blurb": r.get("blurb"),
    }


def pull(endpoint, since):
    seen, records, before = set(), [], None
    while True:
        page = fetch(endpoint, before)
        new = [r for r in page if r["id"] not in seen]
        if not new:
            break
        for r in new:
            seen.add(r["id"])
            records.append(r)
        oldest = page[-1]["created_at"]
        print(f"{endpoint} page {len(records) // 100 + 1:>3}: {len(page)} records, oldest {oldest[:10]}")
        if oldest[:10] < since or len(page) < 100:
            break
        before = oldest
        time.sleep(1)  # be polite to a small nonprofit's server
    records = [r for r in records if r["created_at"][:10] >= since]
    with open(RAW / f"manifund_{endpoint}.jsonl", "w") as f:
        for r in records:
            f.write(json.dumps(r) + "\n")
    print(f"saved {len(records)} {endpoint} since {since}")
    return records


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--since", default="2023-01-01")
    ap.add_argument("--only", choices=["projects", "comments", "users"])
    args = ap.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)

    if args.only in (None, "projects"):
        rows = [flatten(r) for r in pull("projects", args.since)]
        with open(RAW / "manifund_projects.csv", "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
            w.writeheader()
            w.writerows(rows)
    if args.only in (None, "comments"):
        pull("comments", args.since)
    if args.only in (None, "users"):
        pull("users", "2000-01-01")  # all users: regrantors and donors joined long before their gifts


if __name__ == "__main__":
    main()
