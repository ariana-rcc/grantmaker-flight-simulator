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
const o = (d, f) => ({delivered: {value: d}, follow_on: {value: f}});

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

const failed = results.filter(r => r.startsWith('FAIL')).length;
results.join('\n') + `\n\n${results.length - failed} passed, ${failed} failed`;
