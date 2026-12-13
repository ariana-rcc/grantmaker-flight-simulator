"""Pick candidate cases from the raw Manifund pull, by who made the funding decision.

Usage:  python3 scripts/shortlist.py [--funded 26 --not-funded 12]

Reads data/raw/manifund_{projects,comments,users}.jsonl (from pull_manifund.py).
Writes data/shortlist.csv (candidates to review; mark `pick` and `holdout`) and
data/shortlist_excluded.txt (what the filters dropped, and why).

Eligible: posted 2023-01-01 to 2025-06-30, tagged tais or ai-gov, funding outcome known,
proposal >= 150 words. Case types come from scripts/manifund.py: only "funded" (met its minimum,
regrantors gave at least half) and "not-funded" (missed its minimum, a regrantor passed) are
shortlisted. Crowd-led, expert-offered and no-signal projects are counted but dropped.
The defaults leave spares above a 22 / 8 mix (all not-funded candidates are listed).
Exclusions (edit the lists below freely):
  - well-known organisations whose outcomes players and Claude already know
  - general-support / running-cost asks, or asks above --max-ask: no single deliverable
  - retroactive funding and impact certificates: the output existed at posting
  - personal expenses (medical bills and the like): no deliverable, and private
Ranking within each type: a regrantor "grant rationale" first, then more expert commenters,
then more community comments. Picks round-robin across draft categories so each type is mixed.
Category is a keyword guess: check it by hand.
"""
import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

from manifund import ROOT, Manifund, words

START, END = "2023-01-01", "2025-06-30"
TYPE_ORDER = ["funded", "not-funded"]
DROPPED = {"crowd-led": "funded, but regrantors gave under half",
           "expert-offered": "unfunded, but a regrantor backed it",
           "no-signal": "never funded and no regrantor engaged"}

# Well-known groups, matched against title, blurb and creator name (acronyms case-sensitive).
WELL_KNOWN = [
    "MATS", "80,000 Hours", "80000 Hours", "Lightcone", "LessWrong", "Apollo Research",
    "Neuronpedia", "AI 2027", "AI Futures", "Apart Research", "AI Safety Camp",
    "Center for AI Policy", "Epoch", "FAR AI", "FAR.AI", "Redwood", "METR", "CAIS",
    "Center for AI Safety", "BlueDot", "Manifund", "Manifold", "ARENA", "Timaeus",
    "Doom Debates", "PIBBSS", "Mox",
]
GENERAL_SUPPORT = re.compile(
    r"general (support|operations|programs?|funding)|operating (costs|expenses)|runway|"
    r"keep .{0,40} going|core (funding|operations)|unrestricted", re.I)
RETROACTIVE = re.compile(r"retroactive|retro funding|impact cert", re.I)
# Personal needs, not projects: no deliverable, and private to the person.
PERSONAL = re.compile(r"medical (expenses|bills|costs|treatment)|health ?care costs|surgery|"
                      r"living expenses|personal (expenses|finances)", re.I)

CATEGORY_KEYWORDS = [  # first match wins
    ("fieldbuilding", r"\b(fellowship|bootcamp|course|curriculum|mentor\w*|community|career|"
                      r"workshop|conference|hackathon|cohort|training program|upskill\w*|hub)\b"),
    ("tools", r"\b(tool|platform|software|app|website|database|dashboard|plugin|library|api)\b"),
    ("governance", r"\b(policy|policies|governance|regulat\w*|legislat\w*|lawmakers?|treaty|"
                   r"standards?|government)\b"),
]


def draft_category(p):
    causes = {c["slug"] for c in p.get("causes", [])}
    head = f"{p['title']} {p.get('blurb') or ''} {(p.get('description') or '')[:1500]}".lower()
    for name, pattern in CATEGORY_KEYWORDS:
        if name == "governance" and "ai-gov" in causes:
            return "governance"
        if re.search(pattern, head):
            return name
    return "governance" if "ai-gov" in causes else "technical"


def exclusion_reason(p, max_ask):
    creator = (p.get("profiles") or {}).get("full_name") or ""
    head = f"{p['title']} {p.get('blurb') or ''} {creator}"
    for name in WELL_KNOWN:
        flags = 0 if name.isupper() else re.I  # acronyms like ARENA match exact case only
        if re.search(r"(?<!\w)" + re.escape(name) + r"(?!\w)", head, flags):
            return f"well-known: {name}"
    if p.get("type") == "cert" or RETROACTIVE.search(head + (p.get("description") or "")[:800]):
        return "retroactive"
    if PERSONAL.search(p["title"]):  # title only: descriptions mention medicine for other reasons
        return "personal expenses"
    if (p.get("funding_goal") or 0) > max_ask:
        return "ask over cap"
    if GENERAL_SUPPORT.search(head + " " + (p.get("description") or "")[:800]):
        return "general support"
    return None


def round_robin(rows, n):
    by_cat = defaultdict(list)
    for r in rows:
        by_cat[r["category_draft"]].append(r)
    picked = []
    while len(picked) < n and any(by_cat.values()):
        for cat in sorted(by_cat):
            if by_cat[cat] and len(picked) < n:
                picked.append(by_cat[cat].pop(0))
    return picked


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--funded", type=int, default=26)
    ap.add_argument("--not-funded", type=int, default=99, help="default: every candidate")
    ap.add_argument("--max-ask", type=int, default=300_000)
    args = ap.parse_args()
    targets = {"funded": args.funded, "not-funded": args.not_funded}

    mf = Manifund()
    rows, excluded = [], defaultdict(list)
    for p in mf.projects.values():
        causes = {c["slug"] for c in p.get("causes", [])}
        if not (START <= p["created_at"][:10] <= END):
            continue
        if not causes & {"tais", "ai-gov"} or p.get("type") == "dummy":
            continue
        if p.get("stage") not in {"active", "complete", "not funded"}:
            continue
        wc = words(p.get("description"))
        if wc < 150:
            continue
        reason = exclusion_reason(p, args.max_ask)
        k = mf.classify(p)
        if not reason and k["case_type"] in DROPPED:
            reason = f"{k['case_type']}: {DROPPED[k['case_type']]}"
        if reason:
            excluded[reason.split(":")[0]].append(f"{p['title'][:60]}  ({reason})")
            continue
        rows.append({
            "pick": "",
            "holdout": "",
            "case_type": k["case_type"],
            "id": p["id"],
            "title": p["title"],
            "posted_date": p["created_at"][:10],
            "category_draft": draft_category(p),
            "stage": p["stage"],
            "ask_usd": p.get("funding_goal"),
            "min_funding_usd": p.get("min_funding"),
            "regrantor_usd": k["regrantor_usd"],
            "crowd_usd": k["crowd_usd"],
            "regrantor_share": k["regrantor_share"],
            "regrantors": "; ".join(k["regrantors"]),
            "expert_commenters": "; ".join(k["expert_commenters"]),
            "expert_snippet": k["expert_snippet"],
            "grant_rationales": k["grant_rationales"],
            "community_comments": len(k["community_comments"]),
            "word_count": wc,
            "creator": (p.get("profiles") or {}).get("full_name"),
            "url": f"https://manifund.org/projects/{p['slug']}",
            "blurb": p.get("blurb"),
        })

    rows.sort(key=lambda r: (r["grant_rationales"] == 0,
                             -len([x for x in r["expert_commenters"].split("; ") if x]),
                             -r["community_comments"], r["posted_date"]))
    picked = []
    for t in TYPE_ORDER:
        picked += round_robin([r for r in rows if r["case_type"] == t], targets[t])
    picked.sort(key=lambda r: (TYPE_ORDER.index(r["case_type"]), r["posted_date"]))

    out = ROOT / "data" / "shortlist.csv"
    with open(out, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(picked[0].keys()))
        w.writeheader()
        w.writerows(picked)
    with open(ROOT / "data" / "shortlist_excluded.txt", "w") as f:
        for reason, items in sorted(excluded.items()):
            f.write(f"## {reason} ({len(items)})\n" + "\n".join(items) + "\n\n")
    for reason, items in sorted(excluded.items()):
        print(f"excluded, {reason}: {len(items)}")
    pool = Counter(r["case_type"] for r in rows)
    got = Counter(r["case_type"] for r in picked)
    for t in TYPE_ORDER:
        print(f"{t:10} pool {pool[t]:>3}   shortlisted {got[t]:>2}")
    print(f"wrote {len(picked)} candidates to {out}")


if __name__ == "__main__":
    main()
