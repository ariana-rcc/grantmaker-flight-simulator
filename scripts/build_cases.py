"""Build data/cases.json from the shortlist, the raw Manifund pull and the hand-check sheet.

Usage:  python3 scripts/build_cases.py [--verify-funded 5]

Inputs
  data/shortlist.csv            rows marked in `pick` (all rows if none are marked: draft mode);
                                `holdout` marked rows become screening cases; `category` (or `category_draft`) is used as is
  data/raw/manifund_*.jsonl     projects, comments and users, from pull_manifund.py
  data/redactions.json          extra names-hidden redactions per project; a listed project counts as checked

The decision (funded / not-funded), regrantor reasoning and community comments come from
scripts/manifund.py, the same classification the shortlist uses.
  data/verification_sheet.csv   the hand-check sheet; created on first run, never overwritten

Automatic outcome checks (spec: Fast path for version 1)
  delivered  yes  if the creator posted a "final report" within 12 months, or the project is marked complete
             no   if funded but no final report  (weak: many teams never report on Manifund)
             null if never funded on Manifund    (no trail to check: queued for the hand check)
  follow_on  yes  if the same creator posted a project that got funded on Manifund within 18 months
             no   otherwise                      (weak: other funders are not checked)
Hand check queue: every unfunded case, plus the N funded cases with no final report that have
the most outside comments. A filled-in sheet row overrides the automatic answer (source: verified).
"""
import argparse
import csv
import json
import re
from pathlib import Path

from manifund import ROOT, Manifund, months_between, words

DATA = ROOT / "data"
SHEET = DATA / "verification_sheet.csv"
REDACTIONS = DATA / "redactions.json"
SHEET_COLUMNS = [
    "case_id", "manifund_id", "title", "manifund_url", "reason", "proxy_delivered", "proxy_follow_on",
    "delivered", "delivered_evidence", "follow_on", "follow_on_evidence", "note", "minutes",
]
NEUTRAL_TITLES = {
    "technical": "Technical AI safety research project",
    "governance": "AI governance or policy project",
    "fieldbuilding": "AI safety field-building project",
    "tools": "AI safety tooling or infrastructure project",
    "other": "AI safety project",
}


LINK_TEXT = r"((?:[^\[\]\n]|\[[^\[\]\n]*\])*)"  # link text, allowing one level of nested [..]
LINK_URL = r"\(\s*<?[^()\s>]*(?:\([^()\s]*\)[^()\s>]*)*>?(?:\s+\"[^\"]*\")?\s*\)"
EMAIL = r"[\w.+\-\[\]]+@[\w\-\[\]]+(?:\.[\w\-\[\]]+)*\.[A-Za-z]{2,}"


def strip_links(text):
    """Names-hidden text: drop images, link addresses and emails; keep a link's own words."""
    text = re.sub(r"!\[" + LINK_TEXT + r"\]" + LINK_URL, "[image not shown]", text)

    def keep_words(m):
        words = m.group(1).strip()
        if re.search(EMAIL, words):
            return "[email removed]"
        if not re.sub(r"[\s*_\\]", "", words) or re.match(r"\W*(https?://|www\.|mailto:)", words):
            return "[link removed]"
        return m.group(1)
    text = re.sub(r"\[" + LINK_TEXT + r"\]" + LINK_URL, keep_words, text)
    text = re.sub(r"<(?:https?://|mailto:)[^>\s]*>", "[link removed]", text)
    text = re.sub(EMAIL, "[email removed]", text)
    text = re.sub(r"(?:https?://|www\.)[^\s<>()\]]*[^\s<>()\].,;:!?'\"]", "[link removed]", text)
    return text


def redact(text, names, rules=()):
    for name in sorted(names, key=len, reverse=True):
        text = re.sub(r"(?<!\w)" + re.escape(name) + r"(?!\w)", "[name]", text, flags=re.I)
    text = strip_links(text)
    for find, replace in rules:  # data/redactions.json
        pattern = find[3:] if find.startswith("re:") else r"(?<!\w)" + re.escape(find) + r"(?!\w)"
        text = re.sub(pattern, lambda m: replace, text, flags=re.I)
    return re.sub(r"\[name\](?:[\s\-]*\[name\])+", "[name]", text)  # "[name] [name]" -> "[name]"


def text_flags(text, posted):
    flags = []
    if re.search(r"(^|\n)\s*[#*_ ]*(update|edit|edited)\b", text, re.I):
        flags.append("has an update or edit section: compare with an archive snapshot")
    later_years = sorted({y for y in re.findall(r"\b(20[2-3][0-9])\b", text) if int(y) > int(posted[:4])})
    if later_years:
        flags.append(f"mentions later year(s) {', '.join(later_years)}: may be a plan, may be hindsight")
    if re.search(r"final report|we (have )?(completed|finished|published)", text, re.I):
        flags.append("mentions completion or a final report: possible hindsight")
    return flags


def yes_no(cell):
    cell = (cell or "").strip().lower()
    if cell in ("yes", "y", "true", "1"):
        return True
    if cell in ("no", "n", "false", "0"):
        return False
    if cell in ("unclear", "unknown", "null", "?"):
        return None
    return "blank"


def split_urls(cell):
    return [u for u in re.split(r"[\s;,]+", cell or "") if u.startswith("http")]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify-funded", type=int, default=5,
                    help="how many funded-without-final-report cases to hand check")
    args = ap.parse_args()

    shortlist = list(csv.DictReader(open(DATA / "shortlist.csv")))
    redactions = json.load(open(REDACTIONS))["cases"] if REDACTIONS.exists() else {}
    picked = [r for r in shortlist if r["pick"].strip() or r.get("holdout", "").strip()]
    draft = not picked
    if draft:
        print("No rows marked in `pick`: building all shortlist rows (draft mode).")
        picked = shortlist

    mf = Manifund()
    projects, comments, funded_by_creator = mf.projects, mf.comments, mf.funded_by_creator

    picked.sort(key=lambda r: (r["posted_date"], r["id"]))
    cases, funded_no_report = [], []
    for row in picked:
        n = len(cases) + 1
        p = projects[row["id"]]
        posted, creator = p["created_at"], p["creator"]
        profile = p.get("profiles") or {}
        own = [c for c in comments[p["id"]] if c["commenter"] == creator]
        k = mf.classify(p)
        if k["case_type"] not in ("funded", "not-funded"):
            print(f"  skipping {p['title'][:60]}: {k['case_type']}")
            continue
        funded = k["funded"]
        raised = sum(t["amount"] for t in p.get("txns", []) if t.get("token") == "USD")
        url = f"https://manifund.org/projects/{p['slug']}"

        # delivered: final report by the creator within 12 months, or status complete
        reports = [c for c in own if c.get("special_type") == "final report"]
        on_time = [c for c in reports if months_between(posted, c["created_at"]) <= 12]
        if on_time:
            delivered = (True, f"final report posted {on_time[0]['created_at'][:10]}")
        elif p["stage"] == "complete":
            late = f"; final report at {months_between(posted, reports[0]['created_at']):.0f} months" if reports else ""
            delivered = (True, "Manifund status: complete" + late)
        elif funded:
            delivered = (False, "funded, no final report on Manifund (weak: may have delivered without reporting)")
            funded_no_report.append(n - 1)
        else:
            delivered = (None, "never funded on Manifund: no trail to check automatically")

        # follow_on: same creator, a later project funded on Manifund within 18 months
        later = [q for q in funded_by_creator[creator]
                 if q["id"] != p["id"] and 0 < months_between(posted, q["created_at"]) <= 18]
        if later:
            follow = (True, f"later funded Manifund project: {later[0]['title'][:80]}",
                      [f"https://manifund.org/projects/{q['slug']}" for q in later])
        else:
            follow = (False, "no later funded Manifund project (weak: other funders not checked)", [])

        reasoning = sorted(({"author": mf.name(c["commenter"]), "date": c["created_at"][:10],
                             "kind": "grant rationale" if c.get("special_type") == "grant rationale" else "comment",
                             "text": c["content"][:1500]} for c in k["expert_reasoning"]),
                           key=lambda r: (r["kind"] != "grant rationale", r["date"]))[:4]
        community = [{"author": mf.name(c["commenter"]), "date": c["created_at"][:10],
                      "text": c["content"][:800]}
                     for c in k["community_comments"] if not c.get("replying_to")][:3]

        names = {profile.get("full_name") or "", profile.get("username") or ""}
        names |= {part for part in (profile.get("full_name") or "").split() if len(part) >= 3}
        names.discard("")
        text = p.get("description") or ""
        category = (row.get("category") or row.get("category_draft") or "").strip() or "other"

        cases.append({
            "id": f"case-{n:03d}",
            "manifund_id": p["id"],
            "manifund_url": url,
            "title": p["title"].strip(),
            "title_hidden": NEUTRAL_TITLES.get(category, NEUTRAL_TITLES["other"]),
            "posted_date": posted[:10],
            "category": category,
            "ask_usd": p.get("funding_goal") or 0,
            "min_funding_usd": p.get("min_funding") or 0,
            "proposal_text": text,
            "proposal_text_redacted": redact(text, names, redactions.get(p["id"], {}).get("rules", [])),
            "redaction_checked": p["id"] in redactions,
            "text_source": "api",
            "text_flags": text_flags(text, posted),
            "word_count": words(text),
            "actual_decision": {
                "type": k["case_type"],
                "funded": funded,
                "amount_usd": raised,
                "regrantor_usd": k["regrantor_usd"],
                "crowd_usd": k["crowd_usd"],
                "funders": k["regrantors"],
            },
            "regrantor_reasoning": reasoning,
            "community_comments": community,
            "outcomes": {
                "delivered": {"value": delivered[0], "source": "proxy", "proxy_value": delivered[0],
                              "evidence": [url] if delivered[0] else [], "note": delivered[1]},
                "follow_on": {"value": follow[0], "source": "proxy", "proxy_value": follow[0],
                              "evidence": follow[2], "note": follow[1]},
            },
            "needs_verification": not funded,
            "verification_reason": "unfunded: automatic checks cannot see it" if not funded else "",
            "holdout": bool(row.get("holdout", "").strip()),
        })

    # queue the funded-without-report cases with the most outside comments
    funded_no_report.sort(key=lambda i: -len(comments[cases[i]["manifund_id"]]))  # most discussed first
    for i in funded_no_report[: args.verify_funded]:
        cases[i]["needs_verification"] = True
        cases[i]["verification_reason"] = "funded, no final report: measures how often the automatic 'no' is wrong"

    # hand-check sheet: keep every filled row, add rows for newly queued cases
    existing = {}
    if SHEET.exists():
        existing = {r["manifund_id"]: r for r in csv.DictReader(open(SHEET))}
    rows = []
    by_mid = {c["manifund_id"]: c for c in cases}
    for c in cases:
        r = existing.get(c["manifund_id"])
        if r is None and not c["needs_verification"]:
            continue
        r = dict(r or {k: "" for k in SHEET_COLUMNS})
        r.update({"case_id": c["id"], "manifund_id": c["manifund_id"], "title": c["title"],
                  "manifund_url": c["manifund_url"], "reason": c["verification_reason"] or r.get("reason", ""),
                  "proxy_delivered": c["outcomes"]["delivered"]["proxy_value"],
                  "proxy_follow_on": c["outcomes"]["follow_on"]["proxy_value"]})
        rows.append(r)
    filled = lambda r: any((r.get(k) or "").strip() for k in ("delivered", "follow_on", "note"))
    rows += [r for mid, r in existing.items() if mid not in by_mid and filled(r)]  # unpicked but filled: keep
    with open(SHEET, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=SHEET_COLUMNS)
        w.writeheader()
        w.writerows(rows)

    # merge verified answers
    verified = 0
    for r in rows:
        c = by_mid.get(r["manifund_id"])
        if not c:
            continue
        for key in ("delivered", "follow_on"):
            answer = yes_no(r.get(key))
            if answer == "blank":
                continue
            o = c["outcomes"][key]
            o.update({"value": answer, "source": "verified",
                      "evidence": split_urls(r.get(f"{key}_evidence")) or o["evidence"],
                      "note": (r.get("note") or "").strip() or "hand-checked"})
            verified += 1

    with open(DATA / "cases.json", "w") as f:
        json.dump(cases, f, indent=2, ensure_ascii=False)
    queued = sum(c["needs_verification"] for c in cases)
    print(f"wrote {len(cases)} cases to data/cases.json ({'DRAFT' if draft else 'picked'})")
    print(f"hand-check sheet: {queued} cases queued, {verified} answers filled in -> {SHEET.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
