"""Shared loading and classification of the raw Manifund pull (used by shortlist.py and build_cases.py).

Who counts as an expert
  - users with regranter_status = true in the users API (the flag persists for past regrantors:
    2023 regrantors such as Leopold Aschenbrenner and Dan Hendrycks still carry it)
  - plus the institutional grantmakers in EXPERT_INSTITUTIONS, whose gifts are staff decisions
Everyone else who donates is the crowd.

Case types (version 1 is a two-way split: funded vs not funded)
  funded         reached its minimum (Manifund stage active or complete) and experts gave at
                 least MIN_REGRANTOR_SHARE of the donated money
  not-funded     never reached its minimum, and an expert left a substantive comment (>= 80
                 characters, within PASS_WINDOW_MONTHS of posting) that neither backs nor offers money
  crowd-led      funded, but experts gave less than MIN_REGRANTOR_SHARE (or nothing): excluded
  expert-offered never funded, but an expert comment backs it ("in favor of this grant",
                 "making a donation", "expect to fund"): money was likely offered and returned
                 when the minimum was missed. Not a decline: excluded.
                 Wording-based: confirm by reading the snippet in the shortlist.
  no-signal      never funded, no expert engagement: excluded ("nobody looked" is not a decline)
"""
import json
import re
from collections import defaultdict
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
FUNDED_STAGES = {"active", "complete"}
# Institutional grantmakers that donate through Manifund accounts; edit as needed.
EXPERT_INSTITUTIONS = {"Long-Term Future Fund", "JueYan Zhang / AISTOF"}
PASS_WINDOW_MONTHS = 12
MIN_REGRANTOR_SHARE = 0.5  # share of donated dollars that must come from experts for "funded"
REASONING_GRACE_DAYS = 7  # expert comments up to a week after their last gift count as reasoning
DECLINES = re.compile(r"\b(not|won't|wont|n't|unlikely to|decided against|pass(ing)? on)\b(\W+\w+){0,3}\W+"
                      r"(fund|donat|support|contribut)", re.I)
BACKS = re.compile(r"in favou?r of this grant|\bdonat(e|ed|ing|ion)\b|expect to fund|\bI('ll| will) fund|"
                   r"offer(ed|ing)? (to )?fund|\bcontribut(e|ed|ing)\b|happy to fund|excited to fund|"
                   r"I('ve| have)( now| already)? funded|funding this|initial (gift|grant)", re.I)


def stance(comments):
    """'declines' if any expert comment declines, else 'backs' if any backs, else 'neutral'."""
    text = [c.get("content") or "" for c in comments]
    if any(DECLINES.search(t) for t in text):
        return "declines"
    if any(BACKS.search(t) for t in text):
        return "backs"
    return "neutral"


def load_jsonl(path):
    with open(path) as f:
        return [json.loads(line) for line in f]


def day(ts):
    return datetime.strptime(ts[:10], "%Y-%m-%d")


def months_between(a, b):
    return (day(b) - day(a)).days / 30.44


def words(text):
    return len(re.findall(r"\b\w+\b", text or ""))


class Manifund:
    def __init__(self):
        self.projects = {p["id"]: p for p in load_jsonl(RAW / "manifund_projects.jsonl")}
        self.users = {u["id"]: u for u in load_jsonl(RAW / "manifund_users.jsonl")}
        self.experts = {uid for uid, u in self.users.items()
                        if u.get("regranter_status") or u.get("full_name") in EXPERT_INSTITUTIONS}
        self.comments = defaultdict(list)
        for c in load_jsonl(RAW / "manifund_comments.jsonl"):
            if not c.get("deleted_at"):
                self.comments[c["project"]].append(c)
        for cs in self.comments.values():
            cs.sort(key=lambda c: c["created_at"])
        txns = {t["id"]: t for u in self.users.values() for t in u.get("txns", [])}
        self.donations = defaultdict(list)
        for t in txns.values():
            if t["type"] == "project donation" and t.get("project"):
                self.donations[t["project"]].append(t)
        self.funded_by_creator = defaultdict(list)
        for p in self.projects.values():
            if p.get("stage") in FUNDED_STAGES:
                self.funded_by_creator[p["creator"]].append(p)

    def name(self, uid):
        return (self.users.get(uid) or {}).get("full_name") or "unknown"

    def classify(self, p):
        """Funding split, case type and comment split for one project."""
        gifts = [t for t in self.donations[p["id"]] if t["from_id"] != p["creator"]]
        expert_gifts = [t for t in gifts if t["from_id"] in self.experts]
        crowd_gifts = [t for t in gifts if t["from_id"] not in self.experts]
        funded = p.get("stage") in FUNDED_STAGES
        others = [c for c in self.comments[p["id"]] if c["commenter"] != p["creator"]]
        substantive = [c for c in others
                       if c["commenter"] in self.experts and c.get("special_type") != "admin note"
                       and len(c.get("content") or "") >= 80]

        regrantor_usd = sum(t["amount"] for t in expert_gifts)
        crowd_usd = sum(t["amount"] for t in crowd_gifts)
        share = regrantor_usd / (regrantor_usd + crowd_usd) if regrantor_usd + crowd_usd else 0
        if funded and expert_gifts and share >= MIN_REGRANTOR_SHARE:
            case_type = "funded"
            cutoff = max(t["created_at"] for t in expert_gifts)
            cutoff_months = months_between(p["created_at"], cutoff) + REASONING_GRACE_DAYS / 30.44
        elif funded:
            case_type, cutoff_months = "crowd-led", 0
        else:
            cutoff_months = PASS_WINDOW_MONTHS
            in_window = [c for c in substantive if months_between(p["created_at"], c["created_at"]) <= cutoff_months]
            if not in_window:
                case_type = "no-signal"
            elif expert_gifts or stance(in_window) == "backs":
                case_type = "expert-offered"
            else:
                case_type = "not-funded"

        expert_reasoning = [c for c in substantive
                            if months_between(p["created_at"], c["created_at"]) <= cutoff_months]
        community = [c for c in others if c["commenter"] not in self.experts
                     and c.get("special_type") != "admin note" and len(c.get("content") or "") >= 80]
        return {
            "case_type": case_type,
            "funded": funded,
            "regrantor_usd": regrantor_usd,
            "crowd_usd": crowd_usd,
            "regrantor_share": round(share, 2),
            "regrantors": sorted({self.name(t["from_id"]) for t in expert_gifts}),
            "expert_commenters": sorted({self.name(c["commenter"]) for c in expert_reasoning}),
            "expert_reasoning": expert_reasoning,
            "community_comments": community,
            "expert_snippet": " | ".join(f"{self.name(c['commenter'])}: {c['content'][:160]}"
                                         for c in expert_reasoning[:2]).replace("\n", " "),
            "grant_rationales": sum(1 for c in expert_reasoning if c.get("special_type") == "grant rationale"),
        }
