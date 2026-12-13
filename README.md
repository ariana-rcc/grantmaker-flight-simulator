# Grantmaker Flight Simulator

Practice and screening for potential AI safety grantmakers, using past grant proposals whose results are already known.

A player reads a real Manifund proposal as it was first posted. They decide whether to fund it, and give a probability for whether the regrantors funded it, whether the project delivered its main output, and whether the team raised further funding. Claude then "spars" with them: it asks three pointed questions about their reasoning, the way a skeptical senior grantmaker would. The player may change their call and revise their probabilities once. In Practice, the reveal shows what actually happened, what the real regrantors decided and why, and how the player scored against Claude and the regrantors.

This is a prototype built for the Mangrove Grantmaking 50x Hackathon (Track B: Evaluate), Dec 11–13, 2026 with public data from Manifund projects. The full design, including what a version on a funder's own data would look like, is in [Grantmaker Flight Simulator prototype spec.md](Grantmaker%20Flight%20Simulator%20prototype%20spec.md).

## Why

AI safety has far more money than trained people to allocate it. Grantmakers learn slowly because real outcomes take 12–24 months to arrive. The simulator gives feedback in minutes by using outcomes that are already known, and it gives funders a scored way to screen grantmaker candidates.

## How it works

### Two modes

- **Practice:** 20 cases, not scored. Each one goes Read → Decide → Spar → Reveal; the results screen follows the last case.
- **Screening:** 10 holdout cases, scored, with no reveal during or after. Candidates see only cases finished and time taken; the funder gets a report they can share.

### What a player is scored on (version 1)

In version 1 most outcomes come from automatic checks on Manifund's own data, and a smaller set is checked by hand.

| Score | Measures | Source |
| --- | --- | --- |
| Expert match | Did the player fund what Manifund's regrantors funded, and pass on what they passed on? Uses the Fund / Don't fund button, the player's own call. | Manifund donation records and regrantor comments |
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

The app is a single HTML/JavaScript page published as a Claude artifact, so the sparring partner can call Claude without an API key in the browser. `app/index.html` loads `app/cases.json`; publish both together.

- **Look:** a neutral palette and one sans-serif font (Inter) for the interface, with every colour, size and radius held as a CSS variable at the top of `index.html`. The proposal itself is set in Source Serif at 18px, so the posted text reads as a document. Accent colours: teal for Practice, violet for Screening, and a colour per topic (blue technical, rose governance, amber field-building, slate tools). Status colours (green, red, ochre) always come with a word or icon. All text meets WCAG AA; the ochre used for "unclear" is darkened for text (#7A6B30), because the brief's #8A7A3B is below 4.5:1. Animations stop when the system asks for reduced motion.
- **Flight-simulator touches:** the mode cards are boarding passes with a perforated stub and the case count as the flight number (PR 20, SC 10). The sticky bar is a pre-flight checklist (Read, Decide, Spar, Reveal; no Reveal in Screening) with a reading-progress line for the proposal. The reveal opens with a verdict banner, then three instrument readouts with status lamps that flip in one at a time. The Screening score appears on a semicircle gauge with zones for worse than answering 50%, baseline (between answering 50% and the base rate) and skilled (better than the base rate). The dial ends at −100 points; a lower score pins the needle and shows "◀ below −100", with the real number in the tile.
- **Screens and URLs:** `#/start`, `#/practice`, `#/screening`, `#/practice-complete`, `#/results` and `#/report`. Each screen change adds a history entry, so the browser's back button moves between screens, and a refresh reopens the screen in the URL.
- **Start:** a "How this works" box explains Practice (not scored) and Screening (scored). Choose Practice (the 20 non-holdout cases) or Screening (the 10 holdout cases), enter a name or anonymous ID, and choose whether names are hidden (on by default). "Your results" appears once a case is finished, and "Reset practice" once Practice answers exist. Past answers are listed on the Results page, not on the start screen.
- **Case and Decision:** each case carries a badge ("PRACTICE · Not scored…" or "SCREENING · Scored…"). The proposal (with its ask, minimum, posting date, category and length) sits beside the decision panel: Fund (green when chosen) or Don't fund (red), a 0–100% slider in 5% steps for "Chance the regrantors funded it" (first, with the note that the button is the player's own call and the slider their guess at the experts) and for each outcome, and a rationale of up to 300 characters. Submitting locks the first answer; the only later change is the one revision on the sparring step.
- **Sparring:** Claude, called from the page with the spec's sparring prompt (Opus 5.5, low effort), asks three questions about the decision. It receives only what the player saw plus their decision and forecasts, never outcomes or regrantor text. The player may then change their Fund / Don't fund call once (stored as `revised_fund`; `fund` stays the first call) and revise all three forecasts once. If Claude is unavailable, the player can still revise and continue. The reveal's verdict uses the call after sparring and says when it changed.
- **Reveal (Practice only):** the real title and Manifund link, what the regrantors decided (amounts and who gave), each outcome marked "verified by hand" or "automatic proxy" with its note and evidence links, and whether the player made the same call.
  - *Your score on this case:* points for You, Claude and the regrantors only, as bars either side of a dashed "Answering 50%" line (right and green is better than 50%, left and red is worse; the signed number sits at the end of each bar). The axis runs from −100 to +100; a lower score is clipped with an arrow and its real number still shown. "Best" marks the lowest unrounded Brier score, so two rows share it only on an exact tie. Under "You", one line gives each question's forecast, what happened and its points, and a second line puts the player's own call beside their guess at the experts ("You'd fund it · You thought 30% the experts did · They didn't → +52"), in points against always guessing the Practice base rate (75%). Each figure is rounded on its own; when the parts don't average to the total shown, the caption says so. If the player revised, the bar shows the revised points with "(original: …)" beside it. Base rate and word count are left out here, because one case is mostly luck. Claude is starred where it recognised the project.
  - *Comments:* every regrantor comment in full under "Why the regrantors decided as they did", each labelled Regrantor. Community comments are in a closed "Comments from others on Manifund (N)" dropdown, labelled Community. With no regrantor comment, the first community comment is shown in full under "What others said on Manifund"; with no comments at all, "No comments on Manifund for this project.". Screening mode skips the reveal.
- **Practice complete:** after the last Practice case (unless Screening is already done), a screen says that cases are scored from here on, with "Start screening", "Redo practice" and a link to the Practice results.
- **Results:** shown after Screening, from the start screen ("Your results") and from the Practice complete screen. It reads from summary to detail: "Back to start" and "Reset practice" at the top, then "Your calls", the charts ("Your calls against what happened" and, for the owner, calibration), the Screening tiles, the comparison, and the case-by-case table last. The screening report's "Open full results" uses the same page.
  - *What players see versus the owner:* players get the simpler view. The owner and editors (on their own results and on "Open full results") also see the Brier scores, base rates, the Screening gauge, the calibration chart, the Predicting the experts profile and the comparison with Claude and baselines. The per-case Practice reveal is the same for everyone.
  - *Your calls:* for one session (a player's latest Practice session; for the owner looking at a candidate, their Screening session), two cards, "Your first calls" and "After sparring", each "X of N same call as the regrantors" with a thin bar; one sentence, "Sparring changed your mind K times: B for the better, W for the worse."; and a table (Proposal, Regrantors, Your first call, After sparring) with a ✓ or ✕ and a text alternative on each call, the "After sparring" cell highlighted where the call changed, and a legend. All of it comes from `Scoring.summary(rows)` over the stored records; the page only renders it.
  - *Your prediction score over time:* the funded forecast's points per session (0 = always guessing how often the regrantors funded, +100 perfect; the same scale as Predicting the experts), before sparring (grey, dashed, circles) and after (blue, squares), with a dashed line at 0 labelled "Guessing the funding rate". Hovering or focusing a session shows its two scores and "X of N same call". Under 3 scored sessions it shows the latest session's two scores as bars, captioned "Play more sessions to see your trend." A generated caption gives the average effect of sparring and says when a session has no score. The SVG has an aria-label and a visually hidden table holds the same numbers. A session is one Practice run (a reset starts the next) or the Screening run.
  - *Screening results (your score):* tiles for agreement with the funder, hit rate (of projects you would fund, how many delivered; of those you didn't, how many delivered anyway), score in points (with the base rate's points and the Brier score in small text, and the gauge), Predicting the experts (points against the base rate, with the base rate and Brier in small text, then pairwise accuracy, bar and calibration), and time taken with cases completed. Candidates never get Screening outcomes, so they see only cases completed and time taken, plus a note that the funder sees the comparison. The owner and editors see the full tiles. Time per case runs from opening the case to finishing it, capped at 60 minutes.
  - *Case by case:* one row per finished case: title linked to Manifund, Practice or Screening badge, your call and stated chance of delivery, the funder's decision and amount, delivered, follow-on, a verdict ("Good call", "Missed", "Funded a miss", "Unclear"), evidence links, and the player's chance that the regrantors funded it (with its points where the outcome is visible). Columns sort; filters show All, Screening, Practice or Where you disagreed. Selecting a row shows the outcome notes, whether each was checked by hand, and every evidence link. "Download results (CSV)" exports the rows shown, with each case's Brier score and points, and `p_funded`, `revised_p_funded` and `funded_points` (each case against its set's base rate; empty when unavailable).
  - *Charts:* your call against delivery (2x2 counts) and, for the owner only, calibration (stated chance of delivery in five bins against the share that delivered, with the diagonal). They use Screening cases when their outcomes are visible, otherwise Practice.
  - *Compared with Claude and simple baselines (collapsed; owner and editors only):* points (overall, delivered, follow-on) with the Brier score in small text, for the player (and, if they revised anything, before sparring), Claude (with and without the projects it recognised), the regrantors and the base rate, which is the benchmark. Word count sits in a collapsed "More baselines". A last column gives Predicting the experts. Then the player profile after 10 Practice cases. "Good outcome" means the project delivered.
- **Reset practice:** on the start screen, the results screen and the Practice complete screen. An in-page dialog asks "Reset practice? This clears your practice answers. Your screening answers are kept." and adds "Your calls and scores so far stay in your score-over-time chart." It deletes Practice answers from the page, browser storage and the account record (keeping a compact copy of the finished ones — calls, forecasts and times — in `history`, so the score-over-time chart keeps earlier sessions), saves a `practice_reset_at` time so an older copy cannot bring them back on refresh, and opens Practice case 1. There is no "clear everything": it would let a candidate wipe and retake Screening.
- **Screening report (owner and editors only):** lists every candidate who finished screening cases, ranked by Predicting the experts after shrinkage (raw points in small text), with their points (Brier in small text), the base rate's points and their profile, one calibration chart for the funded question pooled across all candidates, and a case-by-case table with "Open full results" (the results screen for that candidate) and "Copy report as text" (which adds the Predicting the experts line and the Murphy reliability and resolution). The answers for the 10 screening cases live in the artifact's database under `answers/`, readable only by the owner and editors (loaded from `data/holdout_answers.json`), so candidates never receive them.
- **Storage:** each player has one record, `players/<id>`, holding their name, mode, `practice_reset_at`, `practice_runs` (which Practice run is current), `history` (finished Practice answers kept at each reset) and one entry per case (`mode`, `session_id` (`practice-N` or `screening-1`), `fund` (the first call), `revised_fund` (the call after sparring), `p` and `revised_p` with `funded`, `delivered` and `follow_on` from 0 to 1 (records saved before `funded` existed load without it and are left out of its scores), `revised`, `rationale`, the sparring questions, `stage`, `names_hidden`, `opened_at` and other timestamps). The browser keeps the same record under `localStorage['gfs:v1']`. Players can read and write only their own record; the artifact's owner and editors can read everyone's, which the screening report uses. Signed-out viewers keep their answers in their own browser only.
- **What the page holds:** `app/cases.json` carries the reveal (decision, reasoning, outcomes, baselines) for the 20 practice cases only. Screening cases carry no answers, so a candidate cannot find them in the page. Practice answers are visible to anyone who reads the page's files; that is accepted for practice.
- **Who can save:** players signed in to claude.ai with at least Contributor access save to their account, where the owner can read them. Anyone else, including people opening a public link from outside the organisation, saves in their own browser only, so the owner never sees their results.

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
- **Practice runs reset before sessions existed are gone:** reset used to delete them outright, so those records start at the run that was current, and old entries without `session_id` or `revised_fund` count as that run with the first call as the final one.
- **Claude has no blind funded forecast,** so it is not compared on Predicting the experts or on the players' results screen.
- **Screening answers loaded before the funded question** lack `outcomes.funded`; the app falls back to the answers' `funded` flag. The live artifact's `answers/` were reloaded with the funded fields on Dec 13, 2026.

## Data source

Public data from the [Manifund API](https://manifund.org/docs) (`/api/v0/projects`, `/api/v0/comments`, `/api/v0/users`), pulled with a one-second pause between requests.
