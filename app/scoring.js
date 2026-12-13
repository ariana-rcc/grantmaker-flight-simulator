/* Scoring for the Grantmaker Flight Simulator (spec: Scoring). Pure functions, no DOM.
   An item is {p: {funded, delivered, follow_on} (0-1), outcomes: {funded: {value}, delivered: {value}, follow_on: {value}}};
   a null outcome value is skipped. QS (delivered, follow_on) is what brier, calibration and profile score;
   funded is scored only by the per-question functions (skillVsBase and the rest). Tested by tests/test_scoring.js. */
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

  /* ---- one question at a time: 'funded', 'delivered' or 'follow_on' ----
     Each function below uses only items where both the forecast it.p[key] and the outcome
     it.outcomes[key].value are present, and returns null (never NaN or Infinity) when its input
     cannot support a number. Records saved before a question existed simply lack it. */
  function pairs(items, key) {
    var out = [];
    (items || []).forEach(function (it) {
      var p = it && it.p ? it.p[key] : undefined, o = it && it.outcomes ? it.outcomes[key] : undefined;
      var v = o ? o.value : undefined;
      if (typeof p !== 'number' || !isFinite(p) || !resolved(v)) return;
      out.push({p: p, y: v ? 1 : 0});
    });
    return out;
  }
  var mean = function (xs, f) { return xs.reduce(function (s, x) { return s + f(x); }, 0) / xs.length; };

  /* points against always answering the base rate r of these same items: 100 x (1 - Brier / Brier(base)),
     where Brier(base) = mean (r - y)^2 = r(1 - r). 0 = no better than the base rate (so funding everything
     earns nothing), +100 = perfect, below 0 = worse than the base rate. Computed from the averages,
     never as a per-case ratio averaged. */
  function skillVsBase(items, key) {
    var xs = pairs(items, key), n = xs.length;
    if (!n) return {points: null, brier: null, brierBase: null, baseRate: null, n: 0};
    var r = mean(xs, function (x) { return x.y; });
    var bp = mean(xs, function (x) { return (x.p - x.y) * (x.p - x.y); });
    var bb = mean(xs, function (x) { return (r - x.y) * (r - x.y); });
    return {points: bb > 0 ? 100 * (1 - bp / bb) : null, brier: bp, brierBase: bb, baseRate: r, n: n};
  }

  /* pairwise accuracy (Mann-Whitney AUC): over every (positive, negative) pair, 1 if the positive item got
     the higher forecast, 0.5 if tied, 0 otherwise. 0.5 is chance. */
  function auc(items, key) {
    var xs = pairs(items, key), pos = [], neg = [];
    xs.forEach(function (x) { (x.y ? pos : neg).push(x.p); });
    if (!pos.length || !neg.length) return null;
    var s = 0;
    pos.forEach(function (a) { neg.forEach(function (b) { s += a > b ? 1 : a === b ? 0.5 : 0; }); });
    return s / (pos.length * neg.length);
  }

  /* generosity: mean forecast minus the base rate. Positive = more generous than the experts. */
  function bias(items, key) {
    var xs = pairs(items, key);
    if (!xs.length) return null;
    return mean(xs, function (x) { return x.p; }) - mean(xs, function (x) { return x.y; });
  }

  /* calibration slope and intercept: logistic regression y ~ a + b * logit(p), p clipped to [0.01, 0.99],
     by Newton-Raphson from a = 0, b = 1 (at most 50 steps; done when both change by under 1e-8).
     null with fewer than 4 items, one class only, no convergence, or |b| > 10 (perfect separation).
     Slope < 1: overconfident; > 1: underconfident; about 1: well calibrated. */
  function calibrationFit(items, key) {
    var xs = pairs(items, key), n = xs.length;
    if (n < 4) return null;
    var ys = xs.reduce(function (s, x) { return s + x.y; }, 0);
    if (ys === 0 || ys === n) return null;
    var lx = xs.map(function (x) { var p = Math.min(0.99, Math.max(0.01, x.p)); return Math.log(p / (1 - p)); });
    var a = 0, b = 1;
    for (var it = 0; it < 50; it++) {
      var g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
      for (var i = 0; i < n; i++) {
        var m = 1 / (1 + Math.exp(-(a + b * lx[i]))), w = m * (1 - m), e = xs[i].y - m;
        g0 += e; g1 += e * lx[i]; h00 += w; h01 += w * lx[i]; h11 += w * lx[i] * lx[i];
      }
      var det = h00 * h11 - h01 * h01;
      if (!(Math.abs(det) > 1e-12) || !isFinite(det)) return null;
      var da = (h11 * g0 - h01 * g1) / det, db = (h00 * g1 - h01 * g0) / det;
      a += da; b += db;
      if (!isFinite(a) || !isFinite(b) || Math.abs(b) > 10) return null;
      if (Math.abs(da) < 1e-8 && Math.abs(db) < 1e-8) return {intercept: a, slope: b, n: n};
    }
    return null;
  }

  /* Murphy decomposition over the five bins (binOf). With N items, overall rate o, and per non-empty bin k its
     count n_k, mean forecast f_k and outcome rate o_k:
       reliability = sum n_k (f_k - o_k)^2 / N   (lower is better)
       resolution  = sum n_k (o_k - o)^2 / N     (higher is better)
       uncertainty = o (1 - o)
     reliability - resolution + uncertainty equals the Brier score exactly only when the forecasts within each
     bin are equal; otherwise it is approximate (the within-bin spread is left out). */
  function murphy(items, key) {
    var xs = pairs(items, key), N = xs.length;
    if (!N) return null;
    var o = mean(xs, function (x) { return x.y; });
    var bins = [0, 1, 2, 3, 4].map(function () { return {n: 0, f: 0, y: 0}; });
    xs.forEach(function (x) { var b = bins[binOf(x.p)]; b.n++; b.f += x.p; b.y += x.y; });
    var rel = 0, res = 0;
    bins.forEach(function (b) {
      if (!b.n) return;
      var fk = b.f / b.n, ok = b.y / b.n;
      rel += b.n * (fk - ok) * (fk - ok); res += b.n * (ok - o) * (ok - o);
    });
    return {reliability: rel / N, resolution: res / N, uncertainty: o * (1 - o),
            brier: mean(xs, function (x) { return (x.p - x.y) * (x.p - x.y); }), n: N};
  }

  /* shrinkage for ranking: pull a score on n cases toward the prior. k is how many cases count as much as
     the prior. SHRINK_K = 10 is a placeholder: re-estimate it as (case-level variance) / (between-player
     variance) once there is enough data. */
  var SHRINK_K = 10;
  function shrink(score, n, prior, k) {
    if (score === null || score === undefined || !isFinite(score)) return null;
    if (k === undefined) k = SHRINK_K;
    if (!(n >= 0) || n + k <= 0) return null;
    return prior + (n / (n + k)) * (score - prior);
  }

  /* Everything the player's results screen shows about calls, from stored records (the UI only renders it).
     rows: [{id, title, session, sessionLabel, first: bool (the Fund button), final: bool (after sparring; missing = first),
             decision: bool (the regrantors funded it), p: number|null (chance they funded it), pRev: number|null (revised)}],
     in session order. focus: the session the cards and table describe (default: the last one).
     Per session, score = skillVsBase points for p (before sparring) and for pRev, falling back to p (after sparring),
     rounded to an integer at the end; null when there is no score (no forecasts, or every outcome the same). */
  function summary(rows, focus) {
    var order = [], by = {}, label = {};
    (rows || []).forEach(function (r) {
      if (!by[r.session]) { by[r.session] = []; order.push(r.session); label[r.session] = r.sessionLabel || String(r.session); }
      by[r.session].push(r);
    });
    var finalOf = function (r) { return typeof r.final === 'boolean' ? r.final : r.first; };
    var pFinal = function (r) { return typeof r.pRev === 'number' ? r.pRev : r.p; };
    var round = function (x) { if (x === null) return null; var v = Math.round(x); return v === 0 ? 0 : v; };
    var score = function (rs, getP) {
      return round(skillVsBase(rs.map(function (r) {
        var p = getP(r); return {p: {funded: typeof p === 'number' ? p : undefined}, outcomes: {funded: {value: r.decision}}};
      }), 'funded').points);
    };
    var count = function (rs, getCall) {
      return {matched: rs.filter(function (r) { return getCall(r) === r.decision; }).length, n: rs.length};
    };
    var first = function (r) { return r.first; };
    var sessions = order.map(function (id) {
      var rs = by[id];
      return {id: id, label: label[id], n: rs.length,
              first: Object.assign({score: score(rs, function (r) { return r.p; })}, count(rs, first)),
              final: Object.assign({score: score(rs, pFinal)}, count(rs, finalOf))};
    });
    var f = by[focus] ? focus : order[order.length - 1], fr = f === undefined ? [] : by[f];
    var changed = {n: 0, better: 0, worse: 0};
    var out = fr.map(function (r) {
      var fin = finalOf(r), ch = fin !== r.first;
      if (ch) { changed.n++; if (fin === r.decision) changed.better++; else changed.worse++; }
      return {id: r.id, title: r.title, decision: r.decision, first: r.first, final: fin, changed: ch,
              firstMatched: r.first === r.decision, finalMatched: fin === r.decision};
    });
    return {focus: f === undefined ? null : f, focusLabel: f === undefined ? null : label[f],
            first: count(fr, first), final: count(fr, finalOf),
            fundAll: count(fr, function () { return true; }), changed: changed, rows: out, sessions: sessions};
  }

  return {QS: QS, brier: brier, summary: summary, skill: skill, skillPoints: skillPoints, binOf: binOf, calibration: calibration, decisions: decisions, profile: profile,
          skillVsBase: skillVsBase, auc: auc, bias: bias, calibrationFit: calibrationFit, murphy: murphy, shrink: shrink, SHRINK_K: SHRINK_K};
})();
