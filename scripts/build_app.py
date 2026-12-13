"""Build the app's case file, app/cases.json, from data/cases.json and data/llm_baseline.json.

Usage:  python3 scripts/build_app.py

Every case carries what a player may see before deciding. Practice cases (holdout false) also carry
a `reveal` block: the real decision, regrantor reasoning, community comments, outcomes with their
source and evidence, and the baselines scored on the reveal. Screening (holdout) cases carry no
reveal, so their answers are not in the page. Their answers go to data/holdout_answers.json instead,
which is loaded into the artifact's database under answers/<case id>, readable only by the owner and
editors, for the screening report.

Baselines (spec: Scoring > Baselines shown beside the player)
  base_rate   share of practice cases where the question resolved yes (nulls skipped)
  word_count  word-count percentile across all cases, mapped linearly onto 0.2-0.8
  regrantors  0.7 for both questions if the regrantors funded it, else 0.3
  claude      Claude's hand-made forecasts from data/llm_baseline.json, with its recognition flag

The funded question ("did the regrantors fund it?") resolves to the real decision, actual_decision.funded,
and is carried as outcomes.funded beside delivered and follow_on. It has a base rate and a word-count
baseline only: the regrantors' row would be the answer itself, and Claude's fund / pass answers in
llm_baseline.json were not made blind, so neither is given for funded.

app/index.html loads app/cases.json with fetch(); publish both files together.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ["id", "title", "title_hidden", "posted_date", "category", "ask_usd", "min_funding_usd",
          "proposal_text", "proposal_text_redacted", "word_count", "holdout"]
QUESTIONS = ["delivered", "follow_on"]
ALL_QUESTIONS = ["funded", *QUESTIONS]  # funded: did the regrantors fund it (the real decision)


def main():
    cases = json.loads((ROOT / "data" / "cases.json").read_text())
    llm_path = ROOT / "data" / "llm_baseline.json"
    llm = {f["case_id"]: f for f in json.loads(llm_path.read_text())["forecasts"]} if llm_path.exists() else {}

    practice = [c for c in cases if not c["holdout"]]
    base_rate = {}
    for q in QUESTIONS:
        vals = [c["outcomes"][q]["value"] for c in practice if c["outcomes"][q]["value"] is not None]
        base_rate[q] = round(sum(vals) / len(vals), 3) if vals else 0.5
    base_rate["funded"] = round(sum(c["actual_decision"]["funded"] for c in practice) / len(practice), 3) if practice else 0.5
    counts = sorted(c["word_count"] for c in cases)

    def word_pct(wc):
        below = sum(x < wc for x in counts)
        ties = sum(x == wc for x in counts)
        pct = (below + (ties - 1) / 2) / max(len(counts) - 1, 1)
        return round(0.2 + 0.6 * pct, 3)

    def reveal(c):
            d = c["actual_decision"]
            reg = 0.7 if d["funded"] else 0.3
            cl = llm.get(c["id"])
            return {
                "url": c["manifund_url"],
                "decision": {k: d[k] for k in ("type", "funded", "amount_usd", "regrantor_usd", "crowd_usd", "funders")},
                "reasoning": c["regrantor_reasoning"],
                "community": c["community_comments"],
                "outcomes": {
                    **{q: {k: c["outcomes"][q][k] for k in ("value", "source", "note", "evidence")} for q in QUESTIONS},
                    "funded": {"value": d["funded"], "source": "verified",
                               "note": "The real decision on Manifund.", "evidence": [c["manifund_url"]]},
                },
                "baselines": {
                    "base_rate": base_rate,
                    "word_count": {q: word_pct(c["word_count"]) for q in ALL_QUESTIONS},
                    "regrantors": {q: reg for q in QUESTIONS},
                    **({"claude": {"delivered": cl["delivered"], "follow_on": cl["follow_on"],
                                   "recognized": cl["recognized"]}} if cl else {}),
                },
            }

    public, answers = [], {}
    for c in cases:
        row = {k: c[k] for k in PUBLIC}
        if c["holdout"]:
            rv = reveal(c)
            answers[c["id"]] = {"title": c["title"], "url": rv["url"], "funded": rv["decision"]["funded"],
                                "outcomes": {q: {"value": o["value"], "source": o["source"]} for q, o in rv["outcomes"].items()},
                                "baselines": rv["baselines"]}
        else:
            row["reveal"] = reveal(c)
        public.append(row)
    (ROOT / "data" / "holdout_answers.json").write_text(json.dumps(answers, indent=1, ensure_ascii=False))

    out = ROOT / "app" / "cases.json"
    out.write_text(json.dumps(public, ensure_ascii=False, separators=(",", ":")))
    print(f"wrote {out} ({len(public)} cases: {len(practice)} practice with reveal, "
          f"{len(public) - len(practice)} screening without; {out.stat().st_size // 1024} KB)")
    print(f"  base rate (practice cases): " + ", ".join(f"{q} {v:.0%}" for q, v in base_rate.items())
          + f"; Claude forecasts for {sum(c['id'] in llm for c in practice)} of {len(practice)} practice cases")


if __name__ == "__main__":
    main()
