/* Scoring for the Grantmaker Flight Simulator (spec: Scoring). Pure functions, no DOM.
   An item is {p: {delivered, follow_on} (0-1), outcomes: {delivered: {value}, follow_on: {value}}};
   a null outcome value is skipped. Tested by tests/test_scoring.js. */
var Scoring = (function () {
  var QS = ['delivered', 'follow_on'];
  var resolved = function (v) { return v === true || v === false; };

  /* Brier per question and pooled over every resolved question */
  function brier(items) {
    var per = {}, sum = 0, n = 0;
    QS.forEach(function (q) {
      var s = 0, k = 0;
      items.forEach(function (it) {
        var v = it.outcomes[q] && it.outcomes[q].value;
        if (!it.p || !resolved(v)) return;
        s += Math.pow(it.p[q] - (v ? 1 : 0), 2); k++;
      });
      per[q] = {brier: k ? s / k : null, n: k};
      sum += s; n += k;
    });
    return {per: per, overall: n ? sum / n : null, n: n};
  }

  /* 1 - Brier(player) / Brier(base rate); above 0 beats knowing only how often things happen */
  function skill(b, base) {
    if (b === null || base === null || !(base > 0)) return null;
    return 1 - b / base;
  }

  /* skill points against always answering 50%: +100 perfect, 0 = answering 50%, -300 = certain and wrong.
     A straight rescaling of the Brier score, so it is still a proper scoring rule. null stays null. */
  function skillPoints(b) {
    if (b === null || b === undefined) return null;
    return Math.round(100 * (1 - b / 0.25));
  }

  /* five bins: 0-20, 20-40, 40-60, 60-80, 80-100% (a forecast of exactly 20% is in the second bin) */
  function binOf(p) { return p >= 1 ? 4 : Math.max(0, Math.floor(p * 5 + 1e-9)); }
  function calibration(items) {
    var bins = [0, 1, 2, 3, 4].map(function (i) { return {lo: i / 5, hi: (i + 1) / 5, n: 0, sumP: 0, yes: 0}; });
    items.forEach(function (it) {
      QS.forEach(function (q) {
        var v = it.outcomes[q] && it.outcomes[q].value;
        if (!it.p || !resolved(v)) return;
        var b = bins[binOf(it.p[q])];
        b.n++; b.sumP += it.p[q]; if (v) b.yes++;
      });
    });
    return bins.map(function (b) {
      return {lo: b.lo, hi: b.hi, n: b.n, meanP: b.n ? b.sumP / b.n : null, share: b.n ? b.yes / b.n : null};
    });
  }

  /* decisions: [{fund: bool, expert: bool (regrantors funded), good: bool|null (delivered)}] */
  function decisions(rows) {
    var t = {fundGood: 0, fundBad: 0, passGood: 0, passBad: 0, agree: 0, n: rows.length, funds: 0, expertFunds: 0, judged: 0, good: 0};
    rows.forEach(function (r) {
      if (r.fund) t.funds++;
      if (r.expert) t.expertFunds++;
      if (r.fund === r.expert) t.agree++;
      if (!resolved(r.good)) return;
      t.judged++; if (r.good) t.good++;
      t[(r.fund ? 'fund' : 'pass') + (r.good ? 'Good' : 'Bad')]++;
    });
    t.fundRate = t.n ? t.funds / t.n : null;
    t.expertRate = t.n ? t.expertFunds / t.n : null;
    t.agreeRate = t.n ? t.agree / t.n : null;
    t.goodRate = t.judged ? t.good / t.judged : null;
    return t;
  }

  /* player profile (spec: Player profile), shown after 10 cases */
  function profile(items, rows, baseBrier) {
    var b = brier(items), cal = calibration(items), d = decisions(rows), labels = [];
    var total = cal.reduce(function (s, x) { return s + x.n; }, 0);
    var sk = skill(b.overall, baseBrier);
    if ((cal[4].n && cal[4].share < 0.65) || (cal[0].n && cal[0].share > 0.35)) labels.push('Overconfident');
    if (total && cal[2].n / total > 0.6 && sk !== null && sk > 0) labels.push('Underconfident');
    if (d.fundRate !== null && d.goodRate !== null) {
      if (d.fundRate - d.goodRate >= 0.2) labels.push('Generous');
      else if (d.goodRate - d.fundRate >= 0.2) labels.push('Strict');
    }
    var best = null;
    QS.forEach(function (q) {
      var x = b.per[q].brier;
      if (x !== null && (best === null || x < b.per[best].brier)) best = q;
    });
    return {labels: labels, strongest: best, skill: sk};
  }

  return {QS: QS, brier: brier, skill: skill, skillPoints: skillPoints, binOf: binOf, calibration: calibration, decisions: decisions, profile: profile};
})();
