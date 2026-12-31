# Grantmaker Flight Simulator

[![Mangrove Grantmaking 50x: First place](https://img.shields.io/badge/Mangrove_Grantmaking_50x-First_place-d4a017)](https://try.mangrove.one/ext/hackathon/grantmaking-50x/entries/grantmaking-flight-simulator)
[![Live app: Claude artifact](https://img.shields.io/badge/Live_app-Claude_artifact-2f6f5e)](https://claude.ai/artifact/4doVQ6m8UKje6HToUbdhdo)
![Data: Manifund public API](https://img.shields.io/badge/data-Manifund_public_API-lightgrey)
![Status: prototype](https://img.shields.io/badge/status-prototype-orange)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

Practice and screening for potential AI safety grantmakers, using past grant proposals whose results are already known.

**First place in the [Mangrove Grantmaking 50x hackathon](https://try.mangrove.one/ext/hackathon/grantmaking-50x/), December 11 to 13, 2026.** See [our entry](https://try.mangrove.one/ext/hackathon/grantmaking-50x/entries/grantmaking-flight-simulator).

**Contents:** [What it does](#what-it-does) · [Try it](#try-it) · [Why](#why) · [About the project](#about-the-project) · [About this repository](#about-this-repository) · [How it works](#how-it-works) · [Data pipeline](#data-pipeline) · [Repository layout](#repository-layout) · [Known limitations](#known-limitations) · [Data source](#data-source) · [License](#license)

## What it does

A player reads a real Manifund proposal as it was first posted and decides whether to fund it. They also give a probability for three things:

- whether Manifund's regrantors (experts given a budget to allocate) funded it
- whether the project delivered its main output
- whether the team raised further funding

An AI sparring partner (Claude) then asks three pointed questions about their reasoning, the way a skeptical senior grantmaker would. The player may change their call and revise their probabilities once. In Practice, the reveal shows what actually happened, what the real regrantors decided and why, and how the player scored against the AI and the regrantors.

## Try it

Open the [live app](https://claude.ai/artifact/4doVQ6m8UKje6HToUbdhdo), choose Practice, and work through a case. Each case goes Read → Decide → Spar → Reveal.

<img width="760" alt="A Practice case: the proposal on the left, the player's decision and forecasts on the right" src="https://github.com/user-attachments/assets/b4a995d7-cc25-4934-bba6-658c244fbdc2" />

## Why

AI safety has far more money than trained people to allocate it. Grantmakers learn slowly because real outcomes take 12–24 months to arrive. The simulator gives feedback in minutes by using outcomes that are already known, and it gives funders a scored way to screen grantmaker candidates.

## About the project

This is a prototype built for the Mangrove Grantmaking 50x Hackathon, Dec 11–13, 2026, with public data from Manifund projects. A fuller version, including one that runs on a funder's own data, is planned for a later pilot.

Authors: Ariana Caiati and Anthony Martini

### Contributions

- Ariana Caiati: came up with the concept, built the app and case pipeline with Claude, hand-checked case outcomes, and wrote the README and prototype spec.
- Anthony Martini: supported project lead Ariana with ideation, testing and review.

## About this repository

The repository holds everything needed to build, run and check the simulator. It has four parts:

- **The data pipeline** (`scripts/`, Python): pulls public project data from Manifund, picks the 30 AI safety cases (20 Practice, 10 Screening), removes details that would give away the outcome, and builds the files the app reads. See [Data pipeline](#data-pipeline).
- **The scoring** (`app/scoring.js`): turns players' forecasts into scores. It uses the Brier score, shown as points, plus calibration and comparisons with simple baselines. See [What a player is scored on](#what-a-player-is-scored-on-version-1).
- **The app** (`app/index.html`): the page players use. It is published as a Claude artifact, which lets Claude act as the sparring partner and store players' answers without a separate server. See [The app](#the-app).
- **The tests** (`tests/`): check the scoring against hand-worked examples and run the app in a headless browser to check each screen.

The outcomes for the 10 Screening cases are kept out of the repository, so candidates can't look them up.

## How it works

### Two modes

- **Practice:** 20 cases, not scored. Each one goes Read → Decide → Spar → Reveal; the results screen follows the last case.
- **Screening:** 10 holdout cases, scored, with no reveal during or after. Candidates see only cases finished and time taken; the funder gets a report they can share.

### What a player is scored on (version 1)

In version 1 most outcomes come from automatic checks on Manifund's own data, and a smaller set is checked by hand.

| Score | Measures | Source |
| --- | --- | --- |
| Expert match | Did the player fund what Manifund's regrantors funded, and pass on what they passed on? This is based on the player's own call (the Fund / Don't fund button). | Manifund donation records and regrantor comments |
| Predicting the experts | The player's probability that the regrantors funded it (a separate slider from the button), scored against the base rate | The real decision (`actual_decision.funded`) |
| Delivered | Did the project deliver its main output within 12 months? | Automatic check, hand-checked where it can't see |
| Follow-on | Did the team raise further funding within 18 months? | Automatic check, hand-checked where it can't see |

The delivered and follow-on probabilities are scored with the Brier score (lower is better; always saying 50% scores 0.25), shown as **points**: `100 × (1 − Brier / 0.25)`, so +100 is perfect, 0 is the same as answering 50% on everything, and the floor is −300 (certain and wrong on both questions). It is a straight rescaling, so it stays a proper scoring rule and doesn't change who ranks above whom. The Brier score is what is stored; only the owner and editors see it, as a small number beside the points. Scores are compared with four baselines (players see Claude and the regrantors on each Practice reveal; the owner sees all four):
- **Base rate:** how often each outcome happened across all cases.
- **Word count:** longer proposals get higher probabilities.
- **The real decision:** whether the regrantors funded it.
- **Claude's own forecast**, made from the proposal text alone.

Every outcome on the reveal is marked "verified" or "automatic proxy".

#### Predicting the experts

The button records the player's own judgment; the slider "Chance the regrantors funded it" records their guess at what the experts decided. Both are stored. Players see this score per case on the Practice reveal and per session on their results chart. For the owner, Screening adds these measures (pure functions in `app/scoring.js`, on the same cases):

- **Points against the base rate:** `100 × (1 − Brier / Brier(base rate))`, where the base rate is the share of these cases the regrantors funded, so `Brier(base rate) = r(1 − r)`. 0 is no better than always answering the base rate, which means a player who funds everything earns nothing; +100 is perfect, and below 0 is worse than the base rate. It is computed from the averages, never by averaging a ratio per case.
- **Pairwise accuracy:** shown one funded and one unfunded proposal, how often the player gave the funded one the higher chance (the AUC). 50% is chance. It measures ranking alone, ignoring how high or low the numbers are.
- **Bar:** the player's mean forecast minus the base rate. Above +0.10 is "Generous" (funds more than the experts), below −0.10 "Strict", otherwise "Matched".
- **Calibration slope:** a logistic fit of the outcome on the logit of the forecast. Below 0.8 is "Overconfident" (forecasts too extreme), above 1.25 "Underconfident", otherwise "Well calibrated". With 10 cases the fit often fails or the data separate perfectly, and the tile then says "Not enough data".
- **Shrinkage for ranking:** the screening report ranks candidates by `prior + n / (n + 10) × (points − prior)`, so a score on few cases counts for less. The prior is 0 (no skill beyond the base rate) until 10 candidates have finished Screening, then their mean points. The raw points are shown beside it.
- **Murphy decomposition** (in the copied report): reliability (how far each forecast bin is from what happened; lower is better) and resolution (how much the bins separate funded from unfunded; higher is better).

Baselines for this question: the base rate is the reference (0 by definition) and word count is scored as for the other questions. The regrantors' row is left out, because it is the answer. Claude shows "Not available (not blind)": its fund / pass answers were not made blind. Players' delivered and follow-on scoring, and the points scale for them, are unchanged.

### Funded vs not funded

Version 1 keeps the decision a simple two-way split. Manifund money comes from regrantors, who are experts given a budget to allocate, and from crowd donors giving their own money. Only cases where regrantors made the call are used:

| Type | Rule | Version 1 target |
| --- | --- | --- |
| Funded | Reached its minimum funding goal, and regrantors gave at least half of the donated money | about 22 |
| Not funded | Missed its minimum, and a regrantor left a substantive comment (within 12 months) that neither backs it nor offers money | about 8 |

Dropped:
- **Crowd-led:** funded, but regrantors gave less than half, or nothing.
- **Expert-offered:** missed its minimum although a regrantor backed it (money was likely offered, then returned). It isn't a decline.
- **No signal:** never funded and no regrantor engaged. "Nobody looked" isn't a decline.

How it's determined:
- **Who is a regrantor** comes from the `regranter_status` flag in Manifund's users API. The flag persists for past regrantors. Two institutional grantmakers that give through Manifund accounts (the Long-Term Future Fund and AISTOF) also count as experts; the list is in `scripts/manifund.py`.
- **Who gave what** comes from each user's donation transactions. The 50% threshold is `MIN_REGRANTOR_SHARE` in `scripts/manifund.py`.
- **Telling a pass from a backing** relies on the comment's wording. The shortlist shows a snippet of each regrantor comment so a person can confirm it.
- **On the reveal**, regrantor comments are those by regrantors up to a week after their last donation; everything else is a community comment. Every regrantor comment is shown in full; community comments sit in a dropdown.

### The automatic outcome checks and their limits

| Outcome | Counts as yes | Counts as no or unresolved |
| --- | --- | --- |
| Delivered | The creator posted a final report on Manifund within 12 months, or the project is marked complete | **No:** funded but no final report. **Unresolved:** never funded on Manifund |
| Follow-on | The same creator had another project funded on Manifund within 18 months | **No:** otherwise |

These checks only see activity on Manifund, so:
- **A "no" is often wrong.** Teams deliver without reporting, and raise money from other funders.
- **Unfunded projects leave no trail.** The checks can't answer anything for them.
- **Left uncorrected, this favors players who fund a lot.** The hand check covers every unfunded case, plus a sample of funded cases with no final report, so we can report how often the automatic "no" was wrong.

## Data pipeline

Everything runs on Python 3.9+ with the standard library only.

```bash
python3 scripts/pull_manifund.py      # projects and comments since 2023, plus all users -> data/raw/
python3 scripts/shortlist.py          # 37 candidates -> data/shortlist.csv (rerunning overwrites your picks)
# by hand: mark 30 rows in `pick` (about 22 funded, 8 not-funded) and 10 of them in `holdout`
#          (a holdout mark alone also counts as picked); set `category`; read `expert_snippet` on not-funded rows
python3 scripts/build_cases.py        # -> data/cases.json and data/verification_sheet.csv
# by hand: fill data/verification_sheet.csv (yes / no / unclear + evidence URLs)
python3 scripts/build_cases.py        # merges hand-checked answers into the cases
python3 scripts/validate.py           # schema check and readiness report; add --final before the demo
python3 scripts/build_app.py          # case text for all, reveal + baselines for practice cases -> app/cases.json;
                                      # screening answers -> data/holdout_answers.json (load into the database's answers/)
osascript -l JavaScript tests/test_scoring.js   # scoring tests on hand-worked cases (no Node needed)
python3 tests/run_ui.py                         # browser tests of the page in headless Chrome (37 tests)
```

### How cases are chosen

`shortlist.py` keeps AI safety projects (Manifund cause tags `tais` and `ai-gov`) that meet all of these:
- posted between Jan 2023 and Jun 2025, so at least 12 months have passed;
- funding result known;
- at least 150 words.

It then drops:
- **Well-known organisations**, because players and Claude already know how they turned out. The list is at the top of the script.
- **Asks over $300k and general-support asks**, which have no single deliverable.
- **Retroactive funding and impact certificates**, where the output already existed when posted.
- **Personal expenses** such as medical bills, which have no deliverable and are private.
- **Crowd-led, expert-offered and no-signal projects** (see "Funded vs not funded" above).

Within each case type, it ranks projects with a regrantor "grant rationale" first, then by number of regrantor commenters, then by community comments. It lists 26 funded projects, spread across four categories, and every not-funded project. In the current pull, the eligible pool has 34 funded and 11 not-funded projects; 23 crowd-led, 8 expert-offered and 71 no-signal projects were dropped.

### What `build_cases.py` produces for each case

- the proposal text, a copy with names removed (auto-drafted, then checked by a person) and a neutral title for name-hidden play;
- the real decision: funded or not funded, the total raised, regrantor dollars vs crowd dollars, and which regrantors gave;
- the regrantor reasoning (regrantors only, grant rationales first) and up to three community comments;
- the automatic outcome answers, overridden by any hand-checked answer from the sheet;
- warnings where the proposal text may contain hindsight, such as an "update" section or a mention of a later year.

Rerunning the builder is safe: hand-check answers are matched by Manifund project id and are never overwritten.

## Repository layout

```
app/
  index.html                the app: start, case, decision, sparring, reveal, scoreboard, screening report
  scoring.js                Brier, points, skill, calibration, decisions, profile, and the funded measures (pure functions)
  cases.json                case text; reveal and baselines for practice cases only (generated)
data/
  raw/                      Manifund API pull (projects, comments, users)
  shortlist.csv             37 candidates; mark pick / holdout here
  shortlist_excluded.txt    what the filters dropped, and why
  case.schema.json          the case format
  cases.json                built cases (generated)
  verification_sheet.csv    hand-check sheet (filled in by people)
  llm_baseline.json         Claude's forecasts and recognition check per case (see its caveats)
  holdout_answers.json      screening answers for the database (generated)
tests/
  test_scoring.js           scoring tests
  ui_test.html, ui_tests.js browser tests (run with run_ui.py); a stand-in database plays the editor
  ui_shot.html, shot.sh     screenshots of a screen after a scripted run (needs a server on port 8765)
scripts/
  manifund.py               shared loading and funded / not-funded classification
  pull_manifund.py  shortlist.py  build_cases.py  validate.py  build_app.py
```

### The app

A single HTML/JavaScript page published as a Claude artifact, so the sparring partner can call Claude without an API key. `app/index.html` loads `app/scoring.js` and `app/cases.json`; publish all three together.

- **Start:** choose Practice or Screening, enter a name or anonymous ID, and choose whether applicants' names are hidden (on by default).
- **Each case:** read the proposal, make a call (Fund or Don't fund), give three forecasts and a short rationale. Claude asks three questions; the player may change the call and forecasts once. Practice then shows the reveal: the real decision, the regrantors' reasoning, what happened, and the player's points beside Claude and the regrantors.
- **Results:** players see how often their calls matched the regrantors before and after sparring, a table of their calls, and their prediction score per session. Candidates see nothing about Screening outcomes, only cases finished and time taken.
- **Owner and editors:** also see Brier scores, base rates, calibration, the comparison with baselines, and a screening report that ranks candidates and can be copied as text.
- **Reset practice:** clears Practice answers so they can be replayed; earlier sessions stay on the score chart. Screening can't be reset.
- **Storage:** one record per player in the artifact's database (`players/<id>`), also kept in the browser. Players can only read their own; Screening answers live in `answers/`, readable only by the owner and editors, so they never reach candidates. Players who aren't signed in with at least Contributor access save in their browser only, so the owner never sees their results.

## Known limitations

- **Small and Manifund-only:** 30 public cases. Grants from large funders differ in size and type.
- **Proxy outcomes are not impact.** A delivered output can matter to no one.
- **Luck:** one success says little about judgment, so scores are reported across all cases, never per hit.
- **Claude may recognise a project.** A leakage check flags these (12 of 30), and the Claude baseline is reported with and without them.
- **The Claude baseline was made by hand, not by an API run.** Claude read each proposal in a coding session and recorded its forecasts. Its fund / pass answers are not blind, because the same session had seen the real decisions, so only the two outcome forecasts are scored.
- **Real people's projects:** names are hidden by default, and the interface never frames an outcome as a failure.
- **Regrantor classification is approximate.** Someone who stopped being a regrantor might have lost the flag. A pass vs a backing is read from comment wording, so a person checks it.
- **Screening answers are thinner than Practice reveals.** `data/holdout_answers.json` has the funder's yes/no but no amount, and outcome values without notes or evidence links, so the results screen shows "Not available" for those. Adding them means extending `build_app.py` and reloading the database's `answers/`.
- **Outcome notes are automatic,** not yet reviewed by a person, until the hand checks are filled in.
- **The not-funded pool is small** (11 candidates, some doubtful), so the set leans toward funded cases. The base-rate baseline shows how much a player gains from simply always funding.
- **Calibration slope needs more cases** than one Screening run gives (10 cases, 7 funded). It often reports "Not enough data"; the pooled chart in the report is the better read until there is more data.
- **The shrinkage constant is a placeholder.** `SHRINK_K = 10` in `app/scoring.js` should be re-estimated as (case-level variance) / (between-player variance) once enough candidates have played.
- **Scores per session rest on few cases** (often 10 to 20), so the score-over-time chart moves a lot from session to session.
- **Practice runs that were reset before the app tracked sessions can't be recovered,** because reset used to delete them. Those players' records start at the run that was current at the time. Older entries without `session_id` or `revised_fund` are counted as part of that run, with the first call treated as the final one.
- **Claude has no blind funded forecast,** so it is not compared on Predicting the experts or on the players' results screen.
- **Screening answers loaded before the funded question** lack `outcomes.funded`; the app falls back to the answers' `funded` flag. The live artifact's `answers/` were reloaded with the funded fields on Dec 13, 2026.

## Data source

Public data from the [Manifund API](https://manifund.org/docs) (`/api/v0/projects`, `/api/v0/comments`, `/api/v0/users`), pulled with a one-second pause between requests.

## License

The code and documentation are released under the [MIT License](LICENSE). Proposal text from Manifund belongs to its authors and is not covered by this license.
