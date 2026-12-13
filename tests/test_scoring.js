// Tests for app/scoring.js against hand-worked numbers. Node isn't installed, so this runs on macOS's
// built-in JavaScript:   osascript -l JavaScript tests/test_scoring.js   (from the repo root)
ObjC.import('Foundation');
function read(path) { return $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null).js; }
const root = $.NSFileManager.defaultManager.currentDirectoryPath.js;
const src = read(root + '/app/scoring.js');
if (!src) throw new Error('run from the repo root: app/scoring.js not found');
const Scoring = new Function(src + '\nreturn Scoring;')();

const results = [];
function close(name, got, want) {
  const ok = got === want || (typeof got === 'number' && typeof want === 'number' && Math.abs(got - want) < 1e-9);
  results.push((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : `: got ${got}, want ${want}`));
}
const o = (d, f, fu) => Object.assign({delivered: {value: d}, follow_on: {value: f}}, fu === undefined ? {} : {funded: {value: fu}});

// Three hand-worked cases
//   A: p = .8 / .3, outcomes yes / no   -> (.2^2 + .3^2)       = .04 + .09
//   B: p = .5 / .9, outcomes no  / yes  -> (.5^2 + .1^2)       = .25 + .01
//   C: p = .2 / .6, outcomes null / no  -> delivered skipped;    .6^2 = .36
const items = [
  {p: {delivered: .8, follow_on: .3}, outcomes: o(true, false)},
  {p: {delivered: .5, follow_on: .9}, outcomes: o(false, true)},
  {p: {delivered: .2, follow_on: .6}, outcomes: o(null, false)},
];
const b = Scoring.brier(items);
close('case A alone', Scoring.brier([items[0]]).overall, .065);
close('case B alone', Scoring.brier([items[1]]).overall, .13);
close('case C alone (null skipped)', Scoring.brier([items[2]]).overall, .36);
close('delivered Brier (A, B)', b.per.delivered.brier, (.04 + .25) / 2);
close('follow-on Brier (A, B, C)', b.per.follow_on.brier, (.09 + .01 + .36) / 3);
close('overall Brier, pooled over 5 resolved questions', b.overall, .75 / 5);
close('resolved question count', b.n, 5);
close('no resolved questions -> null', Scoring.brier([{p: {delivered: .5, follow_on: .5}, outcomes: o(null, null)}]).overall, null);
close('always 50% scores .25', Scoring.brier(items.map(i => ({...i, p: {delivered: .5, follow_on: .5}}))).overall, .25);

close('skill vs base rate', Scoring.skill(.15, .25), .4);
close('skill with no base', Scoring.skill(.15, null), null);

close('points: Brier 0 is +100', Scoring.skillPoints(0), 100);
close('points: Brier .25 (always 50%) is 0', Scoring.skillPoints(.25), 0);
close('points: Brier 1 (certain and wrong) is -300', Scoring.skillPoints(1), -300);
close('points: Brier .06 is +76', Scoring.skillPoints(.06), 76);
close('points: Brier .09 is +64', Scoring.skillPoints(.09), 64);
close('points: Brier .40 is -60', Scoring.skillPoints(.40), -60);
close('points: no Brier stays null', Scoring.skillPoints(null), null);
close('points keep the Brier ranking', Scoring.skillPoints(.1) > Scoring.skillPoints(.2), true);

close('bin of 0', Scoring.binOf(0), 0);
close('bin of 20%', Scoring.binOf(.2), 1);
close('bin of 55%', Scoring.binOf(.55), 2);
close('bin of 80%', Scoring.binOf(.8), 4);
close('bin of 100%', Scoring.binOf(1), 4);
const cal = Scoring.calibration(items);
close('80-100% bin count', cal[4].n, 2);
close('80-100% bin mean forecast', cal[4].meanP, .85);
close('80-100% bin share true', cal[4].share, 1);
close('0-20% bin empty (C delivered unresolved)', cal[0].n, 0);

const rows = [{fund: true, expert: true, good: true}, {fund: true, expert: false, good: false}, {fund: false, expert: false, good: null}];
const d = Scoring.decisions(rows);
close('2x2 fund/good', d.fundGood, 1);
close('2x2 fund/not good', d.fundBad, 1);
close('agreement with regrantors', d.agreeRate, 2 / 3);
close('funding rate', d.fundRate, 2 / 3);
close('good-outcome rate', d.goodRate, .5);

const pr = Scoring.profile(items, rows, .25);
close('no labels on the worked cases', pr.labels.join(','), '');
close('strongest on delivered', pr.strongest, 'delivered');
const over = Scoring.profile([{p: {delivered: .9, follow_on: .9}, outcomes: o(false, false)}], [], .25);
close('Overconfident when 80-100% bin never comes true', over.labels.join(','), 'Overconfident');
const gen = Scoring.profile(items, [{fund: true, good: false}, {fund: true, good: false}, {fund: true, good: true}], .25);
close('Generous when funding 100% vs 33% good', gen.labels.join(','), 'Generous');

// Predicting the experts: the funded question, scored against the base rate of the same items
const F = (ps, ys) => ps.map((p, i) => ({p: {funded: p}, outcomes: o(null, null, ys[i])}));
//   p = .9 .7 .4 .2, y = 1 1 0 1: r = .75, Brier(base) = r(1 - r) = .1875,
//   Brier = (.01 + .09 + .16 + .64) / 4 = .225, points = 100 x (1 - .225 / .1875) = -20
const sv = Scoring.skillVsBase(F([.9, .7, .4, .2], [true, true, false, true]), 'funded');
close('skillVsBase: base rate', sv.baseRate, .75);
close('skillVsBase: Brier of the base rate', sv.brierBase, .1875);
close('skillVsBase: Brier', sv.brier, .225);
close('skillVsBase: points', sv.points, -20);
close('skillVsBase: n', sv.n, 4);
close('AUC: .9 and .7 beat .4, .2 does not', Scoring.auc(F([.9, .7, .4, .2], [true, true, false, true]), 'funded'), 2 / 3);
close('bias: .55 - .75', Scoring.bias(F([.9, .7, .4, .2], [true, true, false, true]), 'funded'), -.2);
close('skillVsBase: perfect forecasts are +100', Scoring.skillVsBase(F([1, 1, 0, 1], [true, true, false, true]), 'funded').points, 100);
close('skillVsBase: all outcomes 1 -> points null', Scoring.skillVsBase(F([.9, .5], [true, true]), 'funded').points, null);
const none = F([.6, .4], [null, null]);
close('no resolved items -> points null', Scoring.skillVsBase(none, 'funded').points, null);
close('no resolved items -> auc null', Scoring.auc(none, 'funded'), null);
close('no resolved items -> bias null', Scoring.bias(none, 'funded'), null);
close('old record without p.funded is left out', Scoring.skillVsBase([{p: {delivered: .5, follow_on: .5}, outcomes: o(true, true, true)}], 'funded').n, 0);
close('AUC tie: .5 vs .5 is .5', Scoring.auc(F([.5, .5], [true, false]), 'funded'), .5);
close('skillVsBase works on delivered too', Scoring.skillVsBase(items, 'delivered').n, 2);

// Murphy: p = .1 .1 .9 .9, y = 0 1 1 1. Bins: 0-20% (f .1, o .5, n 2) and 80-100% (f .9, o 1, n 2); overall o = .75
//   reliability = (2 x .16 + 2 x .01) / 4 = .085, resolution = (2 x .0625 + 2 x .0625) / 4 = .0625,
//   uncertainty = .75 x .25 = .1875, Brier = (.01 + .81 + .01 + .01) / 4 = .21
const mu = Scoring.murphy(F([.1, .1, .9, .9], [false, true, true, true]), 'funded');
close('Murphy reliability', mu.reliability, .085);
close('Murphy resolution', mu.resolution, .0625);
close('Murphy uncertainty', mu.uncertainty, .1875);
close('Murphy Brier', mu.brier, .21);
close('Murphy: reliability - resolution + uncertainty = Brier (equal forecasts within bins)', mu.reliability - mu.resolution + mu.uncertainty, mu.brier);
close('Murphy with no items is null', Scoring.murphy(none, 'funded'), null);

// Calibration fit: two groups at logit -1 (rate .5) and logit +1 (rate .75), so a - b = 0 and a + b = ln 3
const s1 = 0.7310585786300049, s0 = 0.2689414213699951;
const fit = Scoring.calibrationFit(F([s0, s0, s1, s1, s1, s1], [false, true, false, true, true, true]), 'funded');
const near = (name, got, want, tol) => results.push((got !== null && Math.abs(got - want) < tol ? 'ok   ' : 'FAIL ') + name + (got !== null && Math.abs(got - want) < tol ? '' : `: got ${got}, want ${want}`));
near('calibration intercept = ln(3)/2', fit && fit.intercept, Math.log(3) / 2, 1e-6);
near('calibration slope = ln(3)/2', fit && fit.slope, Math.log(3) / 2, 1e-6);
close('calibration n', fit && fit.n, 6);
close('calibration: perfect separation -> null', Scoring.calibrationFit(F([.2, .3, .7, .8], [false, false, true, true]), 'funded'), null);
close('calibration: fewer than 4 items -> null', Scoring.calibrationFit(F([.2, .7, .8], [false, true, true]), 'funded'), null);
close('calibration: one class only -> null', Scoring.calibrationFit(F([.2, .3, .7, .8], [true, true, true, true]), 'funded'), null);

// Shrinkage toward the prior: prior + n / (n + 10) x (score - prior)
close('shrink(40, 10, 0) = 20', Scoring.shrink(40, 10, 0), 20);
close('shrink(40, 30, 0) = 30', Scoring.shrink(40, 30, 0), 30);
close('shrink(null, 10, 0) = null', Scoring.shrink(null, 10, 0), null);
close('SHRINK_K is 10', Scoring.SHRINK_K, 10);


// summary(): the player's results screen, from stored records
//   Session s1: four cases, decisions F F N F (F = funded).
//     first calls  fund fund fund pass -> matches 1 1 0 0 = 2 of 4
//     final calls  fund pass pass fund -> matches 1 0 1 1 = 3 of 4
//   Session s2: two old records with no final call and no funded forecast.
const R = (id, session, first, final, decision, p, pRev) => ({id, title: 'T' + id, session, sessionLabel: 'Session ' + session.slice(1), first, final, decision, p, pRev});
const rowsS = [
  R(1, 's1', true, true, true, .8, null),     // kept Fund, funded: matched both times
  R(2, 's1', true, false, true, .6, .4),      // Fund -> Pass, funded: worse
  R(3, 's1', true, false, false, .7, .3),     // Fund -> Pass, not funded: better
  R(4, 's1', false, true, true, .2, .6),      // Pass -> Fund, funded: better
  R(5, 's2', true, undefined, true, null, null),   // old record: no final call, no funded forecast
  R(6, 's2', false, undefined, true, null, null),
];
const sm = Scoring.summary(rowsS, 's1');
close('summary: focus', sm.focus, 's1');
close('summary: first calls matched', sm.first.matched, 2);
close('summary: first calls n', sm.first.n, 4);
close('summary: after sparring matched', sm.final.matched, 3);
close('summary: funding everything matches the funded cases', sm.fundAll.matched, 3);
close('summary: changed mind', sm.changed.n, 3);
close('summary: better', sm.changed.better, 2);
close('summary: worse', sm.changed.worse, 1);
close('summary: rows in the focus session', sm.rows.length, 4);
close('summary: changed flag on a row', sm.rows[1].changed && !sm.rows[0].changed, true);
close('summary: two sessions', sm.sessions.length, 2);
//   s1 before sparring: p = .8 .6 .7 .2, y = 1 1 0 1 -> r = .75, base .1875,
//     Brier = (.04 + .16 + .49 + .64) / 4 = .3325 -> 100 x (1 - .3325 / .1875) = -77.33 -> -77
//   s1 after sparring: p = .8 .4 .3 .6 -> Brier = (.04 + .36 + .09 + .16) / 4 = .1625 -> 100 x (1 - .1625 / .1875) = 13.33 -> 13
close('summary: session score before sparring', sm.sessions[0].first.score, -77);
close('summary: session score after sparring', sm.sessions[0].final.score, 13);
close('summary: session matched after sparring', sm.sessions[0].final.matched, 3);
close('summary: session label', sm.sessions[0].label, 'Session 1');
//   s2: no funded forecasts, and every outcome the same -> no score; a missing final call counts as the first call
close('summary: no score without forecasts', sm.sessions[1].first.score, null);
close('summary: missing final = first', Scoring.summary(rowsS).final.matched, 1);
close('summary: default focus is the last session', Scoring.summary(rowsS).focus, 's2');
close('summary: all outcomes equal -> score null', Scoring.summary([R(1, 's1', true, true, true, .9, null), R(2, 's1', true, true, true, .4, null)]).sessions[0].first.score, null);
close('summary: no rows', Scoring.summary([]).first.n, 0);
close('summary: no rows, no focus', Scoring.summary([]).focus, null);

const failed = results.filter(r => r.startsWith('FAIL')).length;
results.join('\n') + `\n\n${results.length - failed} passed, ${failed} failed`;
