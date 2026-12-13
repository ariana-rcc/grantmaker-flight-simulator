# Grantmaker Flight Simulator: prototype spec and LLM build plan

Dec 11, 2026 · @y

## Summary

The Grantmaker Flight Simulator is a web app that trains and screens AI safety grantmakers on real past proposals whose outcomes are already known. A player reads a Manifund proposal as first posted, decides whether to fund it and how much, and gives probabilities on three outcomes. Claude then challenges the decision as a skeptical senior grantmaker. The reveal shows what actually happened and how the real regrantor reasoned, and a running score compares the player with an LLM, a word-count baseline and the actual funding decisions.

- **For:** new grantmakers, regrantor candidates, recruits from other fields (finance, science funding), and funders screening candidates.
- **Track:** B Evaluate, Mangrove Grantmaking 50x, Dec 11 to 13, 2026. Submissions close Dec 13 at 12:00 PM.
- **What the demo proves:** grantmaker judgment can be practiced and measured in minutes, not 12 to 24 months, using public data that already exists.
- **Version 0 scope:** 30 cases, 3 outcome questions each, one sparring prompt, Brier scoring, one calibration chart, a funder screening mode.

## Problem and evidence

AI safety has far more money than trained people to allocate it, and training those people takes senior time the field does not have.

| Fact | Source |
| --- | --- |
| About 30 to 60 people do the core work of AI safety grantmaking; they directed hundreds of millions in 2025 and are expected to direct over $1B in 2026 | [Hazell, Mar 2026](https://www.lesswrong.com/posts/tJeb8gz7gKtYpsrwH/what-it-s-like-to-be-an-ai-safety-grantmaker-and-why-we-need) |
| A new Coefficient Giving grantmaker likely moves over $30M in year one, plausibly over $100M; "one fewer grantmaker" means money waits another year | [80,000 Hours, Aug 2026](https://80000hours.org/career-reviews/ai-safety-grantmaking/) |
| CG often closes hiring rounds with fewer hires than planned; senior management capacity is named as the real constraint | [CG hiring post and comments](https://ea.greaterwrong.com/posts/B6d8Wzk4gNzHsXvdi/ai-safety-is-extremely-bottlenecked-on-grantmakers) |
| The field has no developed talent pipeline for grantmakers; grantmaking is "more like a skill than a path" | [80,000 Hours](https://80000hours.org/career-reviews/ai-safety-grantmaking/) |
| 81% of 27 sampled grantmakers have AI safety backgrounds; only 15% have professional philanthropy experience | [Marczynski](https://forum.effectivealtruism.org/posts/PJT7GvcZEpYGhSoWe/ai-safety-has-a-grantmaking-bottleneck-how-much-of-it-is) |
| Grantmakers get little feedback: outcomes are slow, no rubrics or scores are published | [Green-Lowe, Jun 2025](https://forum.effectivealtruism.org/posts/85yGkxJYfKnfCd9ME/mainstream-grantmaking-expertise-post-7-of-7-on-ai) |
| Forecasting grant outcomes works when tracked: Open Phil's mean Brier score was 0.217 vs 0.25 for chance, overconfident at 90%+ | [Prieto, Jun 2022](https://forum.effectivealtruism.org/posts/RjNFyJS3jPb4DA7wA/how-accurate-are-open-phil-s-predictions) |
| FAR.AI considers only nominated researchers because of limited evaluation capacity | [FAR.AI](https://far.ai/programs/grantmaking) |
| Judge Austin Chen asks how good current AI is at reviewing grants (Q7) and how many grantmakers are needed (Q8) | [Open questions in AI safety grantmaking](https://forum.effectivealtruism.org/posts/DhcmWePkRYwhkuBL4/open-questions-in-ai-safety-grantmaking) |

The simulator replaces part of the scarce senior time two ways: known outcomes do the teaching, and an AI reviewer does the challenging.

## How it differs from existing tools and past winners

The brief's three tools and the three past winners work on projects, money or process. The simulator works on people: it makes more grantmakers and shows whether they judge well.

| Existing effort | What it does | What the simulator does instead |
| --- | --- | --- |
| [grantmaking.ai](https://www.grantmaking.ai/) | Database of 563 AI safety organizations, fundraising status, a $1M round; its launch post mentions a possible grantmaker training cohort ([Brooks](https://www.lesswrong.com/posts/YXDQGb7gpy7TxcYzM/we-re-building-grantmaking-ai-public-funding-infrastructure)) | Trains and scores people; could be that cohort's practice tool |
| [Manifund](https://manifund.org/) | Project listings, regranting, impact certificates | Uses Manifund's public history as practice cases; moves no money |
| Alma Grants | Cuts the time grantmakers spend per decision (as described in the hackathon brief) | Increases the number of people who can decide, and measures decision quality |
| Winner: Broadbent, causal inference feedback loop | Funders pre-specify outcomes and follow up for 12 to 24 months | Feedback in minutes, from outcomes already known |
| Winner: Harrington, finance evaluators | Recruit analysts who write scored 12-month predictions; a $96,000 backtest | The screening and onboarding tool those analysts would go through |
| Winner: grant syndicates in DAFs | Donors follow trusted leads | Produces and verifies leads before donors follow them |
| [Open Phil internal forecasts](https://forum.effectivealtruism.org/posts/RjNFyJS3jPb4DA7wA/how-accurate-are-open-phil-s-predictions) | Staff predictions on their own grants, self-scored, internal | Public cases, independent labels, comparable across people and models |

## User flow

A practice case takes 3 to 5 minutes: read, decide, get challenged, see the truth, see the score.

&#91;embedded content: practice mode · 6 screens, one loop per case\]

Screening mode uses the same Case, Decision and Sparring screens on 10 holdout cases, skips the Reveal, and ends in a Screening report for the funder.

## Data: cases, schema and labeling rules

Version 0 uses 30 public Manifund projects from 2023 to 2025 with outcomes labeled by hand. The case file is the heart of the product; the app is a thin shell around it.

### Sourcing

- **API:** Manifund's public endpoints need no login: `GET https://manifund.org/api/v0/projects`, `/comments` and `/users`, 100 records per call, paged with a `before` ISO timestamp. An MCP server is also listed at `https://manifund.org/api/mcp` ([docs](https://manifund.org/docs)). Confirm exact field names on the first pull; they were not checked for this spec.
- **Selection:** 30 projects, posted between Jan 2023 and Jun 2025 so at least 12 months have passed. Aim for about 20 funded and 10 that never reached minimum funding, mixed across technical research, governance, field building and tools. Skip projects under about 150 words or with no public trail at all.
- **Frozen text:** use the proposal as first posted. If it was edited after funding, use the earliest web archive snapshot and note it in `text_source`.
- **Regrantor reasoning:** comments from regrantors or donors posted before or at the funding decision become the reveal's "how the real grantmaker reasoned".

### Who decided: regrantors vs the crowd

Manifund money comes from two kinds of givers. **Regrantors** are individuals Manifund gives a budget to allocate (13 regrantors gave $2M in 2025, starting pots of about $50,000 to $200,000; [Manifund 2026](https://www.lesswrong.com/posts/F8qBjWfAsryeTzbvY/regranting-in-2026-now-more-than-ever)). **Crowd donors** give their own money. Only regrantor actions count as the "expert" decision.

| Case type | Rule | Used for |
| --- | --- | --- |
| Expert-funded | At least one regrantor donated; expert amount = total regrantor dollars | Expert match (fund) and outcome scoring |
| Expert-passed | Project closed or expired below its minimum funding, and at least one regrantor left a substantive comment without donating | Expert match (decline) and outcome scoring |
| Crowd-only | Funded only by non-regrantor donors | Outcome scoring and the crowd baseline; never counted as an expert decision |
| No signal | Never funded and no regrantor engagement | Excluded: "nobody looked" is not a decline |

- Version 1 mix: about 20 expert-funded, 6 expert-passed and up to 4 crowd-only cases. Expert-passed cases are the scarcest; search regrantor comment histories for them first.
- Identify regrantors from Manifund's regrantor profiles; record each donation's giver type in the case file (`actual_decision.regrantor_usd`, `actual_decision.crowd_usd`, `actual_decision.type`).
- The reveal shows regrantor reasoning only from regrantors; crowd comments appear separately as "community comments".

### Case schema (one JSON object per case)

```json
{
  "id": "case-001",
  "manifund_url": "https://manifund.org/projects/...",
  "title": "...",
  "title_hidden": "Interpretability tooling project",
  "posted_date": "2024-03-14",
  "category": "technical | governance | fieldbuilding | tools | other",
  "ask_usd": 50000,
  "min_funding_usd": 10000,
  "proposal_text": "Full text as first posted",
  "text_source": "api | archive:YYYY-MM-DD",
  "word_count": 812,
  "actual_decision": { "funded": true, "amount_usd": 30000, "funders": ["regrantor name"] },
  "regrantor_reasoning": [ { "author": "...", "date": "2024-03-20", "text": "..." } ],
  "outcomes": {
    "delivered": { "value": true, "evidence": ["url"], "note": "..." },
    "follow_on": { "value": false, "evidence": [], "note": "..." },
    "used_by_others": { "value": null, "evidence": [], "note": "unresolvable" }
  },
  "labelers": ["A", "B"],
  "label_agreement": true,
  "holdout": false
}
```

### The three outcome questions

| Key | Question shown to the player | Resolves yes when |
| --- | --- | --- |
| `delivered` | Within 12 months of posting, did the project deliver its main stated output? | A public artifact matching the main deliverable exists: paper, code repo, report, event held, tool released |
| `follow_on` | Within 18 months, did the team or project raise further funding from any source? | A later grant, raise or funded continuation appears on Manifund, a funder's grants list, or the team's own posts |
| `used_by_others` | Within 18 months, was the output cited, adopted or built on by a group other than the authors? | A citation, fork, adoption or explicit reference by an unrelated group is found |

### Labeling rules

- Search in this order: the Manifund project page and updates, the team's site, Google Scholar or arXiv, GitHub, LessWrong and EA Forum, funder grant databases.
- Spend at most 15 minutes per case. If nothing is found, label `false` only when the team is still publicly active; otherwise `null` (unresolvable). `null` questions are not scored.
- Two people label the same 10 cases independently, then compare. Report percent agreement per question and fix the rule wording where they disagreed.
- Store every evidence URL; the reveal screen shows them.
- Mark 10 cases `holdout: true` for funder screening mode; never show their outcomes in practice mode.

### Fast path for version 1 (recommended): about 2.5 hours of labeling instead of 10

Version 1 scores players on two things that need no hand labeling, and hand-verifies only a sample.

| Layer | What the player is scored on | Labeling needed |
| --- | --- | --- |
| 1. Expert match | Agreement with what Manifund regrantors actually did on expert-funded and expert-passed cases: funded or not, and regrantor amount. Crowd-only cases are excluded from this score | None |
| 2. Automatic outcome proxies | `delivered`: the project's Manifund status shows it completed or posted a final update. `follow_on`: the same team or project shows later funding on grantmaking.ai or a later funded Manifund project | None, if the API exposes a status field and grantmaking.ai lists funding received (confirm both on the first pull) |
| 3. Verified sample | A person checks the automatic proxies on 10 cases against public evidence, at 15 minutes each, and reports how often the proxy was right | About 2.5 hours |

- `used_by_others` moves to version 2, since no data source answers it automatically.
- The reveal screen labels each outcome as "verified" or "automatic proxy", so judges can see which is which.
- The pitch stays honest: version 1 measures agreement with experts plus proxy outcomes; version 2 adds fully verified outcomes.
- If neither proxy can be pulled automatically, fall back to 12 hand-labeled cases (about 3 hours) plus expert-match scoring on all 30.

### Role of the grantmaking.ai database

The [grantmaking.ai database](https://app.grantmaking.ai/database) shows projects and individuals with work-area tags, short descriptions, leads, endorsers and fundraising status. It cannot replace Manifund as the case source: it shows no full proposal text as first posted, and its fundraising projects have no outcomes yet. It adds three things alongside Manifund:

1. **Follow-on funding proxy:** match a Manifund project's team to its grantmaking.ai entry and read later funding received, if listed.
2. **Endorser signal:** endorser counts become one more baseline ("what the community backed") on the scoreboard.
3. **Live forecasting mode (version 2):** players forecast projects raising funds now; their scores resolve months later, with no labeling at the start.

### Role of BlueDot Rapid Grants

The [Rapid Grants page](https://bluedot.org/grants/rapid) lists funded projects publicly: grantee name, a one-line description, amount and date, sortable by newest or largest. It reports $4.4M across 1,389 grants, up to $20,000 each, with decisions in about 5 days and a completion report due within 60 days. It does not show application text, declined applications or completion reports.

| Use | Fit for version 1 | Why |
| --- | --- | --- |
| Full practice cases with reveal | No | No application text, every listed project was funded (no decisions to compare), and completion reports are private |
| Live forecasting set | Yes | Players forecast 10 to 20 of the newest grants (Nov and Dec 2026): will the grantee show a public output within 6 months, and will they get further funding within 12 months? Scores resolve later; no labeling now |
| Quick triage round | Optional | 10 older grants (2025 to mid-2026) shown as one-liners with amount; scored only on the follow-on proxy (later BlueDot Career Transition Grant, Manifund or grantmaking.ai funding). Matches how fast rapid grants are actually decided |
| Version 2 partner data | Best use | With BlueDot's consent: real application text, accepted and declined decisions, and completion reports. That gives hundreds of fast-resolving cases, the pilot described below |

Privacy rule: rapid grantees are mostly early-career individuals. Hide names in every BlueDot case, never show a named person's outcome as a score, and ask BlueDot before publishing any results that use their list. Supporting figures on follow-on funding and full-time AI safety work among grantees: [Landes](https://forum.effectivealtruism.org/posts/DT4LmvpJxjEoDTSTv/on-usd5m-of-rapid-grants).

## Scoring

Every evaluator, human or machine, answers the same three probability questions per case and is scored the same way. Lower Brier is better; 0.25 is what always answering 50% earns.

### Brier score

For N resolved questions with forecast p (0 to 1) and outcome o (1 yes, 0 no):

```latex
\text{Brier} = \frac{1}{N} \sum_{i=1}^{N} (p_i - o_i)^2
```

- Skip questions labeled `null`.
- Also report a **skill score** against the base-rate baseline: 1 − Brier(player) / Brier(base rate). Above 0 means better than knowing only how often things usually succeed.
- Show the score per question type (`delivered`, `follow_on`, `used_by_others`) and overall.

### Calibration chart

Group forecasts into five bins (0–20%, 20–40%, 40–60%, 60–80%, 80–100%). For each bin, plot the mean forecast against the share that came true, with the bin count as a label. A perfectly calibrated player sits on the diagonal. Below 10 forecasts in a bin, grey the point out.

### Decision score

A case counts as a **good outcome** when `delivered` is yes and at least one of `follow_on` or `used_by_others` is yes. Show a 2x2 of the player's fund or decline choices against good or not-good outcomes, plus the funding rate compared with the actual funders' rate.

### Baselines shown beside the player

| Baseline | How its probability is produced |
| --- | --- |
| Base rate | The share of non-holdout cases where that question resolved yes, used for every case |
| Word count | Proposal length percentile mapped linearly onto 0.2 to 0.8; a test of whether longer proposals look better than they are |
| Actual funders | Regrantors: 0.7 for every question on expert-funded cases, 0.3 on expert-passed cases. Crowd: the same on crowd-only cases, scored as a separate baseline |
| LLM forecaster | Claude's forecasts from the frozen proposal text only (see LLM components) |

### Player profile (rules, shown after 10 cases)

| Label | Rule |
| --- | --- |
| Overconfident | 80–100% bin comes true less than 65% of the time, or 0–20% bin more than 35% |
| Underconfident | Over 60% of forecasts fall in the 40–60% bin and skill score is above 0 |
| Generous | Funds 20+ points more often than the good-outcome rate |
| Strict | Funds 20+ points less often than the good-outcome rate |
| Strongest on | The question type with the best Brier score |

These thresholds are starting guesses for version 0 and should be tuned once real players have used it.

## LLM components

Three LLM calls power the product: a sparring partner during play, a forecaster that produces the LLM baseline offline, and a leakage check run once per case.

### Model settings (Claude API)

| Setting | Value | Why |
| --- | --- | --- |
| Model | `claude-opus-5-5` (Claude Opus 5.5) | Current default Opus model |
| Thinking | Adaptive (on by default; cannot be disabled on this model) | Control depth with effort instead |
| Effort | `low` for the sparring partner; `high` for the forecaster | Fast replies during play; careful offline forecasts |
| Output format | Structured outputs (`output_config.format`, JSON schema) for the forecaster and leakage check | Guaranteed parseable probabilities |
| Refusals | Check `stop_reason`; enable server-side fallbacks (beta `server-side-fallback-2026-07-01`, `fallbacks: "default"`) | Recommended for this model |
| Prefill | Not used | Assistant prefill returns an error on current models |

In a Claude artifact, the built-in Claude call replaces the API settings above; keep the same prompts.

### Sparring partner (live, during play)

Runs after the player submits a decision and before the reveal. It must never reveal or hint at outcomes, and it only sees what the player saw.

```text
SYSTEM
You are a senior AI safety grantmaker coaching a new colleague. You will see a grant
proposal as it was first posted, and the colleague's decision: fund or decline, an
amount, three probabilities, and a short rationale.

Ask exactly 3 short, pointed questions that test their reasoning. Draw from:
- Adverse selection: why has nobody else funded this yet?
- Team: what evidence shows this team can execute this plan?
- Counterfactual: what happens if this grant is not made?
- Theory of impact: how does the output reduce risk from advanced AI?
- Budget: is the ask sized to the plan?
- Calibration: is any probability above 85% or below 15% justified?
Pick the 3 that most expose a weakness in this specific rationale.

Rules: you know nothing about what happened after the proposal was posted; never
guess or imply outcomes. Do not give your own verdict. Under 120 words total.
Numbered list, one question per line, no preamble.

USER
<proposal>{proposal_text}</proposal>
<ask_usd>{ask_usd}</ask_usd>
<decision>{fund_or_decline}, ${amount}</decision>
<forecasts>delivered: {p1}; follow_on: {p2}; used_by_others: {p3}</forecasts>
<rationale>{rationale}</rationale>
```

After the questions, the player may revise forecasts once. Store both the original and revised forecasts; score the revised ones and show how much the revision helped.

### Forecaster (offline, LLM baseline)

Run once per case before the demo; store the results in the case file.

```text
SYSTEM
You are evaluating an AI safety grant proposal exactly as a grantmaker would have
seen it on {posted_date}. Use only the proposal text. Do not use knowledge of what
happened to this project afterward; if you recognize it, say so in the
recognized field and forecast as if you did not.

Return probabilities from 0 to 1 for:
- delivered: main stated output delivered within 12 months
- follow_on: further funding raised within 18 months
- used_by_others: output cited, adopted or built on by another group within 18 months
Also return fund (true/false), amount_usd, and a rationale under 80 words.

USER
<proposal>{proposal_text}</proposal>
<ask_usd>{ask_usd}</ask_usd>
```

JSON schema for the response: `{ delivered: number, follow_on: number, used_by_others: number, fund: boolean, amount_usd: number, rationale: string, recognized: boolean }`, all required, no extra properties.

### Leakage check (offline, once per case)

```text
Have you seen information about the project below, including what happened to it
after it was posted? Answer with JSON: { recognized: boolean, what_you_know: string }.
<title>{title}</title>
<first_paragraph>{first_paragraph}</first_paragraph>
```

Flag recognized cases in the results. Report the LLM baseline both with and without them; treat its score on recognized cases as an upper bound.

## Architecture and tech stack

Build it as a single-page app over one static case file. Only the sparring partner calls an LLM at run time; everything else is precomputed.

| Layer | Path A: no code (recommended for the weekend) | Path B: code |
| --- | --- | --- |
| Case data | `cases.json` built from a Google Sheet (one row per case, outcome columns, evidence URLs) | Same, plus a Python or TypeScript script that pulls the Manifund API into a draft sheet |
| App | One Claude artifact (HTML and JavaScript) with built-in storage for player sessions and scores | Next.js (TypeScript) or Streamlit (Python) |
| Sparring partner | Claude called from inside the artifact | Anthropic SDK (`@anthropic-ai/sdk` or `anthropic`), server route so the key stays off the client |
| LLM baseline and leakage check | Run in a Claude chat case by case and paste results into the sheet | Batch script over all cases; results written into `cases.json` |
| Charts | Inline SVG drawn by the page | A charting library (Recharts, Plotly) |
| Hosting | The artifact's share link | Vercel or Streamlit Community Cloud |
| Storage | Artifact storage: `players`, `sessions`, `forecasts` | SQLite or a hosted Postgres |

### Screens

| Screen | Contents |
| --- | --- |
| Start | One-line pitch, mode choice (Practice, Screening), name or anonymous ID, names-hidden toggle |
| Case | Proposal text, ask amount, posting date, category; progress (case 4 of 30) |
| Decision | Fund or decline, amount slider, three probability sliders (5% steps), rationale box (max 300 characters) |
| Sparring | The 3 questions, then an optional one-time revision of the sliders |
| Reveal | Each outcome with evidence links, the real funders' decision, regrantor reasoning, the player's score on this case vs the LLM and baselines |
| Scoreboard | Running Brier and skill score, calibration chart, decision 2x2, player profile, comparison table of all evaluators |
| Screening report | For holdout sets: score, profile and per-case table, exportable as a page a funder can share |

### Stored records

- `players`: `id`, `display_name`, `mode`, `created_at`
- `forecasts`: `player_id`, `case_id`, `fund`, `amount_usd`, `p_delivered`, `p_follow_on`, `p_used`, `rationale`, `revised` (bool), `revised_p_*`, `created_at`
- `sparring`: `player_id`, `case_id`, `questions` (text)

## LLM build plan

Build in six steps, each a prompt you give a coding assistant (Claude in chat for Path A, Claude Code for Path B) with this document attached. Each step ends with a check you can see. Data labeling runs in parallel and is the long pole.

| Step | When | Output | Done when |
| --- | --- | --- | --- |
| 0. Case shortlist | Fri evening | 40 candidate projects in a sheet | 30 picked, about 20 funded and 10 unfunded |
| 1. App shell | Fri evening | Start, Case and Decision screens on 3 sample cases | You can play 3 cases end to end and see stored forecasts |
| 2. Labeling | Sat morning to afternoon | Expert decisions and automatic outcome proxies for 30 cases; 10 cases hand-verified (fast path) | `cases.json` validates; proxy accuracy on the 10 verified cases reported |
| 3. Baselines | Sat afternoon | LLM forecasts, leakage flags, base-rate and word-count baselines in `cases.json` | Every non-null question has four baseline probabilities |
| 4. Sparring and reveal | Sat evening | Live sparring questions; Reveal screen | Questions never mention outcomes on 5 test cases |
| 5. Scoring | Sat evening | Scoreboard, calibration chart, profile, screening report | Numbers match a hand calculation on 3 cases |
| 6. Play-test and submit | Sun morning | 2 or 3 outside players; 2-minute demo video; one-page write-up | Submitted before 12:00 PM Sunday |

### Prompts for the coding assistant

**Step 1, app shell**

```text
Build a single-page web app called "Grantmaker Flight Simulator" from the attached
spec (sections Architecture, Screens, Stored records). Use the case schema in the
Data section. Load cases from an embedded cases.json with these 3 sample cases:
[paste]. Implement the Start, Case and Decision screens. Probability sliders go
from 0 to 100% in 5% steps. Save each decision to storage. Plain, readable layout,
no external fonts. Do not implement scoring or LLM calls yet.
```

**Step 1b (Path B only), Manifund pull**

```text
Write a script that pages through https://manifund.org/api/v0/projects using the
`before` timestamp until it reaches January 2023. Print the field names of the first
record, then write a CSV with id, title, created date, funding goal, minimum
funding, amount raised, stage, URL and description text. Do not filter yet.
```

**Step 3, baselines**

```text
For each case in cases.json, compute: (a) base rate per question over non-holdout
cases, skipping nulls; (b) word-count baseline: percentile of word_count mapped
linearly to 0.2-0.8; (c) actual-funders baseline: 0.7 if funded else 0.3. Then call
Claude (model claude-opus-5-5, effort high, structured output with the forecaster
JSON schema from the spec) using the forecaster prompt, and the leakage check prompt.
Write results to baselines.llm and baselines.leak in each case. Log any refusal
stop_reason instead of crashing.
```

**Step 4, sparring and reveal**

```text
After a decision is saved, call Claude with the sparring partner prompt from the
spec (effort low) and show the 3 questions. Let the player revise sliders once;
store both versions. Then show the Reveal screen: outcomes with evidence links,
actual decision, regrantor reasoning, and this case's Brier score for the player,
the LLM and each baseline. Never send outcomes or regrantor text to the sparring call.
```

**Step 5, scoring**

```text
Implement the Scoring section exactly: Brier per question type and overall, skill
score vs base rate, five-bin calibration chart as inline SVG with bin counts,
decision 2x2, and player profile rules. Add Screening mode that serves only
holdout cases and ends with a shareable report. Add a test that checks Brier on
3 hand-worked cases.
```

### Write-up and demo (Sunday morning)

- **Demo video, 2 minutes:** play one case live, show the sparring questions, the reveal and the scoreboard; end on the comparison table.
- **One page:** problem with numbers, what the simulator does, first results from play-testers and the LLM, how it differs from grantmaking.ai, Manifund, Alma and past winners, pilot plan.
- **Credibility line:** your experience coordinating 70 expert reviewers across 250+ reviews and designing rubrics at Homeworld.

## Risks, open questions and pilot

### Risks

| Risk | Why it matters | Mitigation |
| --- | --- | --- |
| Outcome labels are subjective | Scores are only as good as labels | Fixed rules, double-label 10 cases, evidence links on every reveal |
| Small, public, Manifund-only cases | Big-funder grants differ in size and type | State it plainly; version 1 adds other sources (see pilot) |
| Outcomes partly reflect luck | One success says little about judgment | Score calibration across all cases, never single hits |
| LLM already knows outcomes | Inflates the LLM baseline | Leakage check; report with and without recognized cases |
| Proposal text edited after funding | Hindsight leaks into the case | Earliest archived snapshot; `text_source` field |
| Public critique of real grantees | Reputational harm to real people | Names hidden by default; only public projects; no outcome framed as failure in UI copy |
| Practice is not live skill | Players may overfit to 30 cases | Rotate cases; keep a holdout set; position as onboarding and screening alongside mentoring |
| Proxy outcomes are not impact | A delivered output can matter to no one | Say so; add a blinded expert rating on a subset in version 1 |

### Open questions

- Exact Manifund API field names, and whether original proposal text is recoverable for edited projects.
- Whether regrantor comments are rich enough to serve as "how the real grantmaker reasoned" for most cases.
- Whether a funder will share private historical cases under agreement for version 1.

### Pilot after the hackathon

- **Who:** BlueDot's Rapid Grants fellows (4 initial fellows reviewing about 1,650 applications a month, per [Landes](https://forum.effectivealtruism.org/posts/DT4LmvpJxjEoDTSTv/on-usd5m-of-rapid-grants)), Manifund regrantor candidates, or a grantmaking.ai training cohort.
- **What:** 100 cases including BlueDot rapid grants, whose outcomes resolve within months; players complete 30 cases in their first two weeks.
- **Success metrics:** players' skill score rises between their first and last 10 cases; screening scores correlate with later reviewer quality as rated by senior staff; senior staff hours spent onboarding each new reviewer fall.
- **Cost:** about 40 hours of labeling for 100 cases plus LLM API costs; no new hires.

## Sources

- Julian Hazell, [What it's like to be an AI safety grantmaker](https://www.lesswrong.com/posts/tJeb8gz7gKtYpsrwH/what-it-s-like-to-be-an-ai-safety-grantmaker-and-why-we-need), LessWrong, Mar 2026
- Aaron Gertler, [Grantmaking for AI safety](https://80000hours.org/career-reviews/ai-safety-grantmaking/), 80,000 Hours, Aug 2026
- Coefficient Giving, [AI safety is extremely bottlenecked on grantmakers](https://ea.greaterwrong.com/posts/B6d8Wzk4gNzHsXvdi/ai-safety-is-extremely-bottlenecked-on-grantmakers), with comments
- Aly Marczynski, [AI Safety Has a Grantmaking Bottleneck. How Much of It Is Self-Imposed?](https://forum.effectivealtruism.org/posts/PJT7GvcZEpYGhSoWe/ai-safety-has-a-grantmaking-bottleneck-how-much-of-it-is), EA Forum
- Jason Green-Lowe, [Mainstream Grantmaking Expertise](https://forum.effectivealtruism.org/posts/85yGkxJYfKnfCd9ME/mainstream-grantmaking-expertise-post-7-of-7-on-ai), EA Forum, Jun 2025
- Javier Prieto, [How accurate are Open Phil's predictions?](https://forum.effectivealtruism.org/posts/RjNFyJS3jPb4DA7wA/how-accurate-are-open-phil-s-predictions), Jun 2022
- Austin Chen, [Open questions in AI safety grantmaking](https://forum.effectivealtruism.org/posts/DhcmWePkRYwhkuBL4/open-questions-in-ai-safety-grantmaking), EA Forum, Nov 2026
- [FAR.AI grantmaking program](https://far.ai/programs/grantmaking)
- Matt Brooks, [We're building grantmaking.ai](https://www.lesswrong.com/posts/YXDQGb7gpy7TxcYzM/we-re-building-grantmaking-ai-public-funding-infrastructure), LessWrong, Apr 2026; [grantmaking.ai](https://www.grantmaking.ai/)
- [Manifund](https://manifund.org/) and [Manifund API docs](https://manifund.org/docs)
- Jesse Richardson, [Reviewing our AI safety regrants](https://manifund.substack.com/p/reviewing-our-ai-safety-regrants?open=false), Manifund
- Caroline Ellison and Austin Chen, [Regranting in 2026](https://www.lesswrong.com/posts/F8qBjWfAsryeTzbvY/regranting-in-2026-now-more-than-ever), LessWrong, Aug 2026
- Joshua Landes, [On $5M of rapid grants](https://forum.effectivealtruism.org/posts/DT4LmvpJxjEoDTSTv/on-usd5m-of-rapid-grants), EA Forum, Dec 2026
- Past Grantmaking 50x winners: [Learning which grants work](https://try.mangrove.one/ext/writing/grantmaking-50x/entries/i-argued-that-ai-safety-funders-could-le) (Broadbent), [Recruit grant evaluators from finance](https://try.mangrove.one/ext/writing/grantmaking-50x/entries/recruit-grant-evaluators-from-finance) (Harrington), [Grant syndicates inside the DAF](https://try.mangrove.one/ext/writing/grantmaking-50x/entries/route-judgment-not-just-money-grant-synd)
- Background research: [Grantmaking 50x: winners, bottlenecks, and the idea to build](https://claude.ai/artifact/DhtLkTCM9rTyymjWnW48iG)
