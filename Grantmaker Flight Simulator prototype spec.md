# Grantmaker Flight Simulator: prototype spec

Dec 11, 2026 · @y · updated Dec 13, 2026 to match the built version 1

The Grantmaker Flight Simulator trains and screens AI safety grantmakers on real past proposals whose results are already known, so judgment gets feedback in minutes instead of 12 to 24 months. This document is the product spec: what the simulator is for, how it decides and scores, what a full version with a funder's own data would look like, and how funders could use it to assess grantmaker candidates. How the code implements version 1 is in the repository README.

## Summary

- **What it is:** a player reads a real proposal as first posted, decides whether to fund it, and gives probabilities for whether the expert regrantors funded it and for what happened next. Claude challenges the decision as a skeptical senior grantmaker; the player may change their call and revise their forecasts once. In Practice, the reveal shows what actually happened and what the real experts decided.
- **Who it is for:** new grantmakers, regrantor candidates, recruits from other fields, and funders screening candidates.
- **Version 1 (built for Mangrove Grantmaking 50x, Track B Evaluate, Dec 11 to 13, 2026):** 30 Manifund cases, 20 for practice and 10 held out for screening; three forecasts scored (the regrantors' decision, delivery and follow-on funding); an AI sparring partner; a results screen and a funder-only screening report.
- **Full version:** runs on a funder's private applications, reviewer scores and outcome reports, starting with a partner such as BlueDot Rapid Grants.

## The problem it addresses

AI safety has far more money than trained people to allocate it, and training those people takes senior time the field does not have.

| Fact | Source |
| --- | --- |
| About 30 to 60 people do the core work of AI safety grantmaking, directing over $1B expected in 2026 | [Hazell, Mar 2026](https://www.lesswrong.com/posts/tJeb8gz7gKtYpsrwH/what-it-s-like-to-be-an-ai-safety-grantmaker-and-why-we-need) |
| A new Coefficient Giving grantmaker likely moves $30M to $100M in year one; one fewer hire means money waits another year | [80,000 Hours, Aug 2026](https://80000hours.org/career-reviews/ai-safety-grantmaking/) |
| Hiring rounds close with fewer hires than planned; senior management time is the binding constraint | [CG hiring post and comments](https://ea.greaterwrong.com/posts/B6d8Wzk4gNzHsXvdi/ai-safety-is-extremely-bottlenecked-on-grantmakers) |
| 81% of 27 sampled grantmakers have AI safety backgrounds; 15% have professional philanthropy experience | [Marczynski](https://forum.effectivealtruism.org/posts/PJT7GvcZEpYGhSoWe/ai-safety-has-a-grantmaking-bottleneck-how-much-of-it-is) |
| Grantmakers get little feedback: outcomes are slow, and no rubrics or scores are published | [Green-Lowe, Jun 2025](https://forum.effectivealtruism.org/posts/85yGkxJYfKnfCd9ME/mainstream-grantmaking-expertise-post-7-of-7-on-ai) |
| Tracked forecasts on grants work: Open Phil's mean Brier score was 0.217 against 0.25 for chance | [Prieto, Jun 2022](https://forum.effectivealtruism.org/posts/RjNFyJS3jPb4DA7wA/how-accurate-are-open-phil-s-predictions) |
| Judge Austin Chen asks how good AI is at reviewing grants and how many grantmakers are needed | [Open questions, Nov 2026](https://forum.effectivealtruism.org/posts/DhcmWePkRYwhkuBL4/open-questions-in-ai-safety-grantmaking) |

## How version 1 works

Two modes share the same screens. **Practice** runs 20 cases with a reveal after each and is not scored. **Screening** runs 10 held-out cases with no reveal, is scored, and ends in a report only the funder sees.

One pass through a case:

1. **Read** the proposal as posted, with its ask, minimum and date. Names are hidden by default.
2. **Decide:** Fund or Don't fund, three forecasts and a short rationale.
3. **Spar:** Claude asks three questions; the player may change the call and revise the forecasts once.
4. **Reveal (Practice only):** the real decision and the regrantors' reasoning, what happened, and the player's points on this case beside Claude and the regrantors.

In Screening the loop ends at step 3 with a locked answer, and nothing is shown to the candidate, then or later. After the last case the player sees their results; the funder sees the screening report.

## Cases and decisions

Every case is a real public AI safety proposal from Manifund, shown as it was written before any money moved. Manifund is crowdfunded, so a project reaching its minimum is not by itself an expert decision. Version 1 only keeps cases where the decision can be traced to grantmakers:

- **Funded:** the project reached its minimum and regrantors (or expert fund accounts such as LTFF) gave at least half of the money donated.
- **Not funded:** the project missed its minimum and at least one regrantor left a substantive comment within 12 months without backing it or offering money. That is a visible look and pass, not just silence.
- **Dropped:** projects funded mainly by the crowd, projects where an expert offered money that was never collected, and projects with no expert signal at all.

The pool is narrowed further to keep cases comparable: AI safety and AI governance projects from January 2023 to June 2025, proposals of at least 150 words, asks of $300k or less, and no well-known organisations, general support requests, retroactive or impact certificate projects, or personal expenses. The README gives the exact counts and the scripts that apply each rule.

For each case the player records: their own call (fund or pass), a probability for each of the three questions below, and a short rationale. After sparring they may change the call and the probabilities once; both the first and the final answers are stored. A dollar amount is left for the full version.

## Outcomes and scoring

The point of the simulator is that every case has a known answer, so judgment can be scored instead of argued about.

| Question | Question asked | How it is resolved in version 1 |
| --- | --- | --- |
| Regrantors funded it | What is the chance Manifund's expert regrantors funded it? | The real decision, known exactly. The player's own Fund or Don't fund call is separate and is not this forecast |
| Delivered | Will the project post a final report or be marked complete within 12 months? | Automatic check on Manifund, checked by hand where it can't see |
| Follow-on | Will the same team raise new funding within 18 months? | Another funded Manifund project by the same creator, checked by hand where it can't see |

Each resolution is labelled either **verified** (a person checked the source) or **automatic proxy** (derived from platform data only), so a reader knows how much weight a single case can bear.

Forecasts are scored with the Brier score, shown as points. For delivery and follow-on, points are `100 × (1 − Brier / 0.25)`: +100 is perfect and 0 is answering 50%. For the regrantors' decision, points are measured against the base rate instead, `100 × (1 − Brier / Brier(base rate))`, so a player who calls "funded" on everything, in a set where most projects were funded, scores zero.

What a player sees:

- **On each Practice reveal:** their points on this case beside Claude and the regrantors, and their own call beside their guess at what the experts decided.
- **On their results:** for their latest session, how many of their calls matched the regrantors before and after sparring, how often sparring changed their mind and whether for the better, a table of their calls, and a chart of their prediction score for each session. Brier scores, base rates and calibration are kept out of the player's view.
- **In Screening:** only how many cases they finished and how long they took. Outcomes stay hidden.

What the funder (the artifact's owner and editors) sees, per candidate:

- **Agreement with the funder:** how often the fund or pass call matches what regrantors did.
- **Hit rate:** of the projects the player funded, how many delivered.
- **Points and Brier scores** on all three forecasts, with **skill** against the base rate.
- **Predicting the experts profile:** pairwise accuracy (shown one funded and one unfunded proposal, how often the candidate rated the funded one higher), bar (generous, strict or matched against the experts) and calibration slope (over- or underconfident; often "not enough data" on 10 cases).
- **Calibration:** forecasts grouped into bins and compared with how often the outcome happened, including one chart pooled across all candidates.
- **Verdict per case:** Good call, Missed, Funded a miss, or Unclear.
- **A ranking** of candidates by their score on predicting the experts, pulled toward the average when it rests on few cases.

Scores are compared with simple baselines: the base rate, a word count rule, the real funders' decisions, and a Claude forecast. A player is only adding value where they beat those. Claude is compared on delivery and follow-on only: its fund or pass answers were not made blind, so it has no fair forecast of the regrantors' decision.

## AI sparring partner

After the first answer on each case, an AI sparring partner pushes back. It is a coach, not a second grader.

- It reads only the proposal and the player's answer. It never sees the outcome, the real decision or regrantor comments.
- It asks three sharp questions about the weakest part of the reasoning, such as team fit, theory of change or budget.
- The player may change their call and revise their forecasts once. Both the first and the revised answer are stored, so the results and the report show whether sparring helped or just moved people toward the middle.
- It runs on Claude Opus 5.5 at low effort to keep it quick.

## Full version: real proposals and a funder's internal evaluation

Version 1 is limited by what is public: one platform, two crude outcomes, and no real declines from a fund. With access to a funder's own pipeline, the same design becomes a training and evaluation tool built on that funder's actual decisions. BlueDot Impact's rapid grants are the clearest example.

What is public about BlueDot's programme today:

| Fact | Public figure |
| --- | --- |
| Scale | About $4.4M across 1,389 grants |
| Grant size | Up to $20k |
| Speed | Decisions in about 5 days from a 15 minute application |
| Reporting | A completion report within 60 days |
| Volume | About 1,650 applications a month at peak |
| Follow-on signal | 39 of about 550 reporting grantees raised follow-on funding |
| Reviewers | A Grantmaking Fellowship with 4 initial fellows |

BlueDot's scoring rubric and internal review steps are not public. Everything below assumes a typical process (a short application, a reviewer score against criteria, a decision, a completion report) and would be adjusted to how they actually work.

What the full version adds:

| Capability | What it means with BlueDot data |
| --- | --- |
| Real case bank, including declines | Proposals that were funded and proposals that were turned down, so players face the true mix rather than a filtered public sample |
| Rubric scoring | Players score each case on BlueDot's own criteria, not just fund or pass, and are compared with the reviewer who actually scored it |
| Richer outcomes | Completion reports, outputs delivered, follow-on funding and career moves replace the two Manifund proxies |
| Check on declined applications | Some declined applicants go on to succeed elsewhere. Tracking them shows which kinds of good projects the process misses |
| Shadow review | New reviewers score live applications in parallel with the real decision for a few weeks before their scores count |
| Funder-tuned sparring | The sparring partner is briefed on BlueDot's priorities and common failure modes, and still never sees outcomes |
| Hard-case library | Cases where experienced reviewers disagreed become a teaching set with the discussion attached |
| Reviewer dashboard | Calibration and agreement over time for each fellow, visible to the programme lead |

Data handling for the full version: applicant consent or a clear legal basis before any proposal is used, names and identifying details removed by default, cases kept inside the funder's own workspace, and no applicant data used to train models.

The same setup works for other funders with high volume and clear outcomes, such as Manifund regrantors, LTFF, or an Apart style hackathon round, where winners and non-winners are both known.

## Funder use: evaluating grantmaker applicants

Funders hiring regrantors, fellows or program officers mostly judge them on interviews and track record. The simulator gives them a work sample with a known answer key.

How a screening round works:

1. The funder picks 10 held-out cases the candidate has not seen, ideally from their own past decisions.
2. The candidate completes them in a set time window, with or without the sparring partner, as the funder chooses. (Version 1 records the time per case but sets no limit, and sparring is always on.)
3. Answers lock on submission. Candidates see no outcomes, so the case set can be reused.
4. The funder receives a short report per candidate.

What the report shows: agreement with the funder's past decisions, how well the candidate predicted those decisions (with a ranking across candidates), Brier score and calibration on outcomes, hit rate, time spent per case, and how answers changed after sparring. The candidate's notes on the hardest cases are stored but not yet in the report.

Where it fits:

- **Hiring:** a work sample alongside interviews when choosing regrantors or fellows.
- **Onboarding:** practice rounds before a new reviewer's scores count.
- **Ongoing review:** a periodic round to check calibration across a reviewer pool.
- **Budget decisions:** evidence when deciding whether to give a regrantor a larger pot.

Guardrails: the score is one input, never the only criterion; the case set must be checked against later real performance before it carries weight; reports compare candidates on the same cases only; and candidates are told up front what is measured.

## Privacy

Version 1 uses only public proposals. Player answers are stored per player, and screening answer keys are readable only by the artifact owner and editors. The full version adds the data handling rules above.

## Risks and limitations

- **Small sample:** 30 cases give noisy scores for any one player. Treat version 1 results as indicative.
- **Crude outcomes:** a final report or a new grant is a weak stand-in for real impact.
- **Selection:** dropping crowd-led and silent projects makes the case set cleaner but less typical.
- **Hindsight leaks:** Claude recognised some cases, and a player may recognise famous projects. Recognised cases are flagged.
- **Gaming:** a reused screening set can leak. Rotate cases and keep answer keys private.
- **Funder bias:** agreeing with past decisions rewards copying the funder, including its mistakes. Outcome scores are the check on this.
- **Mostly funded cases:** 22 of the 30 cases were funded (7 of the 10 in Screening), so always saying "fund" looks good on agreement alone. Scoring the funding forecast against the base rate removes that advantage.
- **Few cases per candidate:** 10 Screening cases are too few for a reliable calibration measure, and the ranking's adjustment for few cases uses a placeholder setting until more candidates have played.

## Roadmap

| Version | Scope |
| --- | --- |
| 1 (built) | 30 Manifund cases, Practice and Screening modes, three forecasts (regrantors' decision, delivery, follow-on), sparring partner with one revision, player results with a score-over-time chart, funder report with ranking |
| 2 | A partner funder such as BlueDot; real declines and rubric scoring; live forecasting on brand new grants from BlueDot and grantmaking.ai that resolve later |
| 3 | A shared benchmark across funders, so grantmakers and AI evaluators are scored on the same cases |

## Sources

- Manifund projects and API: https://manifund.org
- BlueDot Impact rapid grants: https://bluedot.org/grants/rapid
- grantmaking.ai: https://www.grantmaking.ai
- Mangrove Grantmaking 50x hackathon brief
- Prototype README (how the code implements version 1)
