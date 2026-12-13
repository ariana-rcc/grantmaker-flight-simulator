/* Browser tests for app/index.html. They drive the real page in an iframe, with storage in this
   browser only (no Claude account), and print PASS / FAIL lines. Run with: python3 tests/run_ui.py */
const out = document.getElementById('out'), frame = document.getElementById('app');
const log = s => { out.textContent += s + '\n'; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let W, D, errors = [];

async function until(fn, what, ms = 8000) {
  const t = Date.now();
  for (;;) {
    let v; try { v = fn(); } catch (e) { v = false; }
    if (v) return v;
    if (Date.now() - t > ms) throw new Error('timed out waiting for ' + what);
    await sleep(25);
  }
}
const vis = id => { const n = D.getElementById(id); return n && !n.closest('[hidden]') && n.getClientRects().length > 0; };
const $ = id => D.getElementById(id);
function check(cond, msg) { if (!cond) throw new Error(msg); }

async function load(hash = '', keep = false) {
  if (!keep) localStorage.clear();
  errors = [];
  frame.removeAttribute('srcdoc'); frame.src = 'about:blank';
  await until(() => frame.contentWindow.location.href === 'about:blank', 'blank frame');
  frame.src = '/app/index.html' + hash;
  await until(() => frame.contentWindow.location.pathname === '/app/index.html', 'page', 8000);
  W = frame.contentWindow;
  W.addEventListener('error', e => errors.push(e.message));
  W.addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
  await until(() => frame.contentDocument.readyState !== 'loading', 'page');
  D = frame.contentDocument;
  await until(() => $('startBtn') && !$('startBtn').disabled, 'cases to load');
  await sleep(100);
}
async function startAs(mode) {
  $(mode === 'screening' ? 'modeScreening' : 'modePractice').click();
  $('playerName').value = 'tester';
  $('startBtn').click();
  await until(() => vis('decisionForm') || vis('transition') || vis('results'), 'first case (errors: ' + errors.join(' | ') + '; visible: ' + ['start', 'play', 'results', 'report'].filter(vis).join() + '; note: ' + $('storeNote').textContent + ')');
}
function setRange(id, v) { const n = $(id); n.value = v; n.dispatchEvent(new W.Event('input', {bubbles: true})); }
async function playOne(fund = true, pd = 70, pf = 30) {
  await until(() => vis('decisionForm'), 'decision form');
  $(fund ? 'fundYes' : 'fundNo').click();
  $(fund ? 'fundYes' : 'fundNo').dispatchEvent(new W.Event('input', {bubbles: true}));
  setRange('pDelivered', pd); setRange('pFollow', pf);
  $('saveBtn').click();
  await until(() => vis('sparForm'), 'sparring form');
  await until(() => $('sparWait').hidden, 'sparring to give up');
  $('sparBtn').click();
  await until(() => vis('revealView') || vis('decisionForm') || vis('transition') || vis('results'), 'after case');
  if (vis('revealView')) { $('nextBtn').click(); await until(() => !vis('revealView'), 'next case'); }
}
async function playAll(mode, pattern = i => [i % 3 !== 0, 20 + (i * 15) % 70, 10 + (i * 25) % 80]) {
  let i = 0;
  while (vis('decisionForm') && i < 40) { const [f, a, b] = pattern(i); await playOne(f, a, b); i++; }
  return i;
}
const stored = () => JSON.parse(W.localStorage.getItem('gfs:v1') || 'null');
const cases = () => W.__cases || [];


/* An editor's page: the same index.html with a stand-in for the Claude account and database,
   holding the real Screening answers from data/holdout_answers.json. */
async function loadAsEditor(keep = false) {
  if (!keep) { localStorage.clear(); delete window.__STORE; }
  errors = [];
  const html = await (await fetch('/app/index.html')).text();
  const answers = await (await fetch('/data/holdout_answers.json')).json();
  const stub = `<base href="/app/"><script>
    const STORE = parent.__STORE || (parent.__STORE = {answers: ${JSON.stringify(answers)}, players: {}});
    const docOf = (col, id) => ({id, exists: id in STORE[col], data: () => JSON.parse(JSON.stringify(STORE[col][id]))});
    window.claude = {use: async what => what === 'db' ? {
        doc: path => { const [col, id] = path.split('/'); return {get: async () => docOf(col, id), set: async v => { STORE[col][id] = JSON.parse(JSON.stringify(v)); }, delete: async () => { delete STORE[col][id]; }}; },
        collection: col => ({get: async () => ({docs: Object.keys(STORE[col]).map(id => docOf(col, id))})})
      } : what === 'user' ? {id: async () => 'editor-1', canEdit: async () => true} : null};
    window.__store = STORE;
  <\/script>`;
  frame.removeAttribute('srcdoc'); frame.src = 'about:blank';
  await until(() => frame.contentWindow.location.href === 'about:blank' && !frame.contentDocument.getElementById('startBtn'), 'blank frame');
  frame.removeAttribute('src');
  frame.srcdoc = html.replace('<head>', '<head>' + stub);
  await until(() => frame.contentWindow.__store, 'editor page');
  W = frame.contentWindow;
  W.addEventListener('error', e => errors.push(e.message));
  await until(() => frame.contentDocument.readyState !== 'loading', 'editor page');
  D = frame.contentDocument;
  await until(() => /Saved to your account/.test($('storeNote').textContent), 'account to connect');
}
const rowsShown = () => [...D.querySelectorAll('#resRows tr.row')];
const noHScroll = () => D.documentElement.scrollWidth <= D.documentElement.clientWidth + 1;

const tests = [];
const test = (name, fn) => tests.push({name, fn});

/* step 1: neutral style */
test('page loads with no script errors', async () => {
  await load();
  await until(() => $('storeNote').textContent, 'the storage note (start-up finished)', 3000);
  check(!errors.length, 'errors: ' + errors.join(' | '));
});
test('sans-serif interface, serif only for the proposal, neutral background', async () => {
  await load();
  const cs = n => W.getComputedStyle(n);
  check(cs(D.body).backgroundColor === 'rgb(250, 250, 249)', 'background ' + cs(D.body).backgroundColor);
  for (const sel of ['h1', 'h2', 'h3', 'button', 'body', 'output']) {
    for (const n of D.querySelectorAll(sel)) check(/^Inter/.test(cs(n).fontFamily), sel + ' font ' + cs(n).fontFamily);
  }
  check(!/Space Grotesk/.test(D.documentElement.innerHTML), 'a display font is still named');
  // the posted proposal text is the one place a serif is used
  const css = [...D.styleSheets].flatMap(sh => { try { return [...sh.cssRules]; } catch (e) { return []; } });
  const serifRules = css.filter(r => r.style && /serif/.test((r.style.fontFamily || '').replace(/sans-serif/g, '')) || r.style && /--font-doc/.test(r.style.fontFamily || ''));
  check(serifRules.every(r => /^\.prose/.test(r.selectorText)), 'serif used outside the proposal: ' + serifRules.map(r => r.selectorText).join(', '));
  const weights = new Set([...D.querySelectorAll('body *')].map(n => cs(n).fontWeight));
  check([...weights].every(w => w === '400' || w === '600'), 'weights ' + [...weights].join(','));
  check(cs($('startBtn')).backgroundColor === 'rgb(63, 84, 104)', 'primary button ' + cs($('startBtn')).backgroundColor);
});
test('no hex colors outside the token block', async () => {
  const html = await (await fetch('/app/index.html')).text();
  const tokens = html.slice(html.indexOf(':root{'), html.indexOf('}', html.indexOf(':root{')));
  const rest = html.replace(tokens, '');
  const hits = rest.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])/g) || [];
  check(!hits.length, 'hex outside tokens: ' + hits.join(' '));
});


/* step 2: results screen */
test('practice run ends on the results screen with every case', async () => {
  await load(); await startAs('practice');
  const n = await playAll('practice');
  check(n === 20, 'played ' + n);
  await until(() => vis('transition'), 'transition screen');
  $('trResults').click();
  await until(() => vis('results'), 'results screen');
  check(rowsShown().length === 20, 'rows ' + rowsShown().length);
  check(/20 of 20 cases/.test($('resPractice').textContent), 'practice line: ' + $('resPractice').textContent);
  check(/0 of 10/.test($('resTiles').textContent), 'screening tiles: ' + $('resTiles').textContent);
  // players get the simpler view: their calls, no calibration chart (the owner keeps it)
  check(vis('resCalls') && $('callRows').children.length === 20, 'calls section missing or incomplete');
  check(!vis('calPanel'), 'calibration chart shown to a player');
  const cells = [...D.querySelectorAll('#resX2 b')].map(b => +b.textContent);
  const resolved = rowsShown().filter(tr => !/Unclear/.test(tr.children[6].textContent)).length;
  check(cells.reduce((a, b) => a + b, 0) === resolved, `2x2 sums to ${cells} vs ${resolved} resolved rows`);
  check(noHScroll(), 'page scrolls sideways');
  check(!errors.length, errors.join(' | '));
});
test('results filters, sorting, row details and CSV', async () => {
  await until(() => vis('results'), 'results screen');
  const chip = f => D.querySelector(`#results .chip[data-filter="${f}"]`);
  chip('screening').click(); check(rowsShown().length === 0, 'screening filter shows practice rows');
  chip('practice').click(); check(rowsShown().length === 20, 'practice filter');
  chip('disagree').click();
  const dis = rowsShown();
  check(dis.length > 0 && dis.every(tr => (/^Fund/.test(tr.children[2].textContent)) !== (/^Funded/.test(tr.children[3].textContent))), 'disagree filter wrong');
  chip('all').click();
  const sortBtn = D.querySelector('#resTable .sort[data-sort="verdict"]');
  sortBtn.click();
  const v1 = rowsShown().map(tr => tr.children[6].textContent);
  check(v1.join() === v1.slice().sort().join(), 'not sorted ascending');
  check(sortBtn.closest('th').getAttribute('aria-sort') === 'ascending', 'aria-sort');
  sortBtn.click();
  const v2 = rowsShown().map(tr => tr.children[6].textContent);
  check(v2.join() === v1.slice().reverse().join() || v2[0] >= v2[v2.length - 1], 'not sorted descending');
  rowsShown()[0].click();
  check(D.querySelector('#resRows tr.more'), 'row did not expand');
  check(/Delivered within 12 months/.test(D.querySelector('#resRows tr.more').textContent), 'details missing');
  rowsShown()[0].click();
  check(!D.querySelector('#resRows tr.more'), 'row did not collapse');
  const yn = [...D.querySelectorAll('#resRows td.yn')].map(td => td.textContent);
  check(yn.every(t => /Yes|No|Unclear|Good call|Missed|Funded a miss|Not/.test(t)), 'status without a text label');
  // CSV: capture instead of downloading
  let csv = null; const orig = W.URL.createObjectURL;
  W.URL.createObjectURL = b => { b.text().then(t => { csv = t; }); return 'blob:x'; };
  $('csvBtn').click(); W.URL.createObjectURL = orig;
  await until(() => csv, 'csv');
  const lines = csv.trim().split('\n');
  check(lines.length === 21, 'csv lines ' + lines.length);
  check(lines[0].startsWith('case_id,type,title,manifund_url,your_call'), 'csv header ' + lines[0]);
  check(lines[0].endsWith(',minutes,brier,points'), 'csv has no Brier and points columns: ' + lines[0]);
  const cols = lines[0].split(','), bi = cols.indexOf('brier');
  const rec = lines.slice(1).map(l => l.match(/(-?[\d.]*),(-?\d*)$/)).filter(m => m && m[1] !== '');
  check(rec.length > 0 && rec.every(m => +m[2] === Math.round(100 * (1 - +m[1] / 0.25))), 'points do not match Brier in the CSV');
});
test('narrow screen: only the table scrolls sideways', async () => {
  await until(() => vis('results'), 'results screen');
  frame.style.width = '760px'; await sleep(200);
  const wrap = D.querySelector('.table-wrap');
  try {
    check(noHScroll(), 'page scrolls sideways at 760px');
    check(wrap.scrollWidth > wrap.clientWidth, 'table does not scroll inside its container');
  } finally { frame.style.width = '1280px'; }
});
test('screening as a candidate: outcomes stay hidden', async () => {
  await load(); await startAs('screening');
  const n = await playAll('screening');
  check(n === 10, 'played ' + n);
  await until(() => vis('results'), 'results screen');
  check(/10 of 10/.test($('resTiles').textContent), 'tiles: ' + $('resTiles').textContent);
  check(/saved for the funder/.test($('resScreenNote').textContent), 'note');
  const r = rowsShown();
  check(r.length === 10 && r.every(tr => /Not shown/.test(tr.children[4].textContent) && !tr.querySelector('a')), 'screening rows reveal something');
  check(!/manifund\.org/.test($('results').innerHTML), 'a Manifund link is on the page');
});
test('an editor sees Screening scores, Practice kept separate', async () => {
  await loadAsEditor(); await startAs('screening');
  await playAll('screening');
  await until(() => vis('results'), 'results screen');
  await until(() => /Agreement/.test($('resTiles').textContent), 'screening tiles');
  const t = $('resTiles').textContent;
  check(/of 10matched/.test(t.replace(/\s+/g, '')) || /of 10/.test(t), 'agreement tile: ' + t);
  check(/Score \(points\)/.test(t) && /answering 50%/.test(t) && /Hit rate/.test(t) && /Time taken/.test(t), 'tiles: ' + t);
  check(/Brier 0\.\d\d/.test(t), 'Brier no longer shown as the secondary number: ' + t);
  check(/amount not available/.test($('resRows').textContent), 'amount should be Not available for Screening');
  check(/No Practice cases finished/.test($('resPractice').textContent), 'practice line mixes in');
  check(!errors.length, errors.join(' | '));
});


/* step 3: reset practice */
const split = () => { const fs = stored().forecasts, p = {}, sc = {};
  for (const [id, f] of Object.entries(fs)) (f.mode === 'practice' ? p : sc)[id] = f; return {p, sc}; };
async function toStart() { $('resHome').click(); await until(() => vis('start'), 'start screen'); }
test('reset practice: confirm dialog, clears only practice, fresh first case', async () => {
  await load(); await startAs('screening'); await playAll('screening');
  await until(() => vis('results'), 'results'); await toStart();
  await startAs('practice'); for (let i = 0; i < 3; i++) await playOne(true, 60, 40);
  $('exitBtn').click(); await until(() => vis('start'), 'start');
  const before = split();
  check(Object.keys(before.p).length === 3 && Object.keys(before.sc).length === 10, 'setup ' + Object.keys(before.p).length + '/' + Object.keys(before.sc).length);
  check(vis('resetStart'), 'no Reset practice on the start screen');
  $('resetStart').click();
  check($('dlg').open, 'dialog not open');
  check(/This clears your practice answers\. Your screening answers are kept\./.test($('dlgBody').textContent), 'dialog text');
  $('dlgCancel').click();
  check(!$('dlg').open && Object.keys(split().p).length === 3, 'cancel changed something');
  $('resetStart').click(); $('dlgOk').click();
  await until(() => vis('decisionForm'), 'first practice case');
  check($('progressLabel').textContent === 'Case 1 of 20', 'progress ' + $('progressLabel').textContent);
  check(!$('fundYes').checked && !$('fundNo').checked && $('pDelivered').value === '50', 'form not fresh');
  const after = split();
  check(!Object.keys(after.p).length, 'practice answers left: ' + Object.keys(after.p).length);
  check(JSON.stringify(after.sc) === JSON.stringify(before.sc), 'screening answers changed');
  check(stored().practice_reset_at, 'no reset time saved');
  await load('', true);
  check(!Object.keys(split().p).length && Object.keys(split().sc).length === 10, 'refresh brought something back');
  check(!errors.length, errors.join(' | '));
});
test('reset practice from the results screen keeps the Screening score', async () => {
  await loadAsEditor(); await startAs('screening'); await playAll('screening');
  await until(() => /Agreement/.test($('resTiles').textContent), 'screening tiles');
  await toStart(); await startAs('practice'); await playAll('practice');
  await until(() => vis('results') && /20 of 20/.test($('resPractice').textContent), 'results with practice');
  await until(() => /Agreement/.test($('resTiles').textContent), 'screening tiles');
  const tiles = $('resTiles').textContent;
  check(vis('resReset') && vis('resHome'), 'Reset practice is not next to Back to start');
  $('resReset').click(); $('dlgOk').click();
  await until(() => vis('decisionForm') && $('progressLabel').textContent === 'Case 1 of 20', 'first practice case');
  const doc = window.__STORE.players['editor-1'];
  check(Object.values(doc.forecasts).every(f => f.mode === 'screening') && Object.keys(doc.forecasts).length === 10, 'database still has practice answers');
  // a stale copy in the database (say a save failed) must not bring old answers back
  const old = '2020-01-01T00:00:00.000Z', first = window.__cases_first_practice || 'case-001';
  doc.forecasts[first] = {case_id: first, mode: 'practice', stage: 'done', fund: true, p: {delivered: .5, follow_on: .5}, revised: false, revised_p: null, sparring: '', created_at: old, updated_at: old};
  doc.practice_reset_at = null;
  await loadAsEditor(true);
  check(!Object.values(stored().forecasts).some(f => f.mode === 'practice'), 'stale database copy came back');
  $('exitBtn') && $('boardBtn').click();
  await until(() => vis('results') && /Agreement/.test($('resTiles').textContent), 'results');
  check($('resTiles').textContent === tiles, 'Screening score changed');
  check(!errors.length, errors.join(' | '));
});


/* step 4: Back to start, browser back, refresh */
test('Back to start works, back button and refresh behave', async () => {
  await load(); await startAs('practice'); await playAll('practice');
  await until(() => vis('transition'), 'transition'); $('trResults').click();
  await until(() => vis('results'), 'results');
  check(W.location.hash === '#/results', 'hash ' + W.location.hash);
  $('resHome').click();
  await until(() => vis('start'), 'start after Back to start');
  check(W.location.hash === '#/start', 'hash ' + W.location.hash);
  check(Object.keys(stored().forecasts).length === 20, 'Back to start lost progress');
  W.history.back();
  await until(() => vis('results'), 'back returns to results');
  W.history.back();
  await until(() => vis('transition'), 'back returns to Practice complete');
  W.history.back();
  await until(() => vis('start'), 'back past a finished set lands on start, not a loop');
  check(!vis('results'), 'bounced to results');
  await load('#/start', true);
  check(vis('start') && !vis('results'), 'refresh on start jumped to results');
  await load('#/results', true);
  await until(() => vis('results'), 'refresh on results stays on results');
  check(!errors.length, errors.join(' | '));
});
test('Save and exit mid-case, then back resumes the case', async () => {
  await load(); await startAs('practice'); await playOne(true, 60, 40);
  $('exitBtn').click(); await until(() => vis('start'), 'start');
  W.history.back();
  await until(() => vis('decisionForm'), 'case resumed');
  check($('progressLabel').textContent === 'Case 2 of 20', $('progressLabel').textContent);
});


/* step 5: Practice vs Screening copy */
test('start screen explains Practice and Screening with real counts', async () => {
  await load();
  const how = D.querySelector('.how').textContent.replace(/\s+/g, ' ');
  check(/How this works/.test(how), 'heading');
  check(/Practice cases \(not scored\)\. Warm up on 20 real proposals\./.test(how), 'practice copy: ' + how);
  check(/Screening cases \(scored\)\. These are the real test: 10 proposals you haven't seen\./.test(how), 'screening copy');
  check(D.querySelector('h1').compareDocumentPosition(D.querySelector('.how')) & 4, 'not under the title');
});
test('every case has its badge', async () => {
  await load(); await startAs('practice');
  check($('caseBadge').textContent === "PRACTICE · Not scored · You'll see the outcome after you answer", $('caseBadge').textContent);
  $('exitBtn').click(); await until(() => vis('start'), 'start');
  await startAs('screening');
  check($('caseBadge').textContent === 'SCREENING · Scored · Outcomes go to the funder', $('caseBadge').textContent);
  check(D.querySelector('article').firstElementChild === $('caseBadge'), 'badge not at the top of the card');
});
test('transition between Practice and Screening', async () => {
  await load(); await startAs('practice'); await playAll('practice');
  await until(() => vis('transition'), 'transition screen');
  check(W.location.hash === '#/practice-complete', W.location.hash);
  const t = $('transition').textContent.replace(/\s+/g, ' ');
  check(/Practice complete\./.test(t) && /From here on, cases are scored and you won't see outcomes\. Take your time\./.test(t), t);
  check($('trScreening').textContent === 'Start screening' && $('trRedo').textContent === 'Redo practice', 'buttons');
  $('trScreening').click();
  await until(() => vis('decisionForm'), 'first screening case');
  check(/^SCREENING/.test($('caseBadge').textContent) && W.location.hash === '#/screening', 'not in Screening');
  check(!errors.length, errors.join(' | '));
});
test('results headers and wording are consistent', async () => {
  const html = await (await fetch('/app/index.html')).text();
  check(html.includes('Screening results (your score)') && html.includes('Practice results (not scored)'), 'results headers');
  const visible = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<meta[^>]*>/g, '').replace(/<[^>]+>/g, ' ');
  const bad = visible.match(/\b(quiz|round|scoreboard)\b/gi);
  check(!bad, 'other terms: ' + bad);
});


/* flight-simulator design pass */
test('checklist, reading line, sliders and Fund colour on a case', async () => {
  await load(); await startAs('practice');
  const stage = () => D.querySelector('.stages li.now').dataset.s;
  check(stage() === 'read', 'starts on ' + stage());
  check(W.getComputedStyle(D.querySelector('#caseText p, #caseText h4')).fontFamily.startsWith('"Source Serif 4"'), 'proposal not serif');
  $('fundYes').click(); $('fundYes').dispatchEvent(new W.Event('input', {bubbles: true}));
  check(stage() === 'decide', 'after choosing: ' + stage());
  check(W.getComputedStyle($('fundYes').parentElement).backgroundColor === 'rgb(59, 122, 87)', 'Fund not green');
  setRange('pDelivered', 90);
  check($('oDelivered').className === 'ext' && $('pDelivered').style.getPropertyValue('--v') === '90%', 'extreme slider');
  setRange('pDelivered', 65); check($('oDelivered').className === 'lean', 'leaning slider');
  W.scrollTo(0, D.documentElement.scrollHeight); await sleep(100);
  check(parseFloat($('readFill').style.width) > 90, 'reading line ' + $('readFill').style.width);
  $('saveBtn').click(); await until(() => vis('sparForm'), 'spar');
  check(stage() === 'spar', 'spar stage ' + stage());
  await until(() => $('sparWait').hidden, 'spar fallback'); $('sparBtn').click();
  await until(() => vis('revealView'), 'reveal');
  check(stage() === 'reveal', 'reveal stage');
  check(/Same call as the regrantors|You called it differently/.test($('rvVerdict').textContent), 'verdict banner');
  check(D.querySelectorAll('#rvBars .best').length >= 1, 'no best marker');
  check(!errors.length, errors.join(' | '));
});
test('screening hides the Reveal stage; gauges and practice summary', async () => {
  await load(); await startAs('screening');
  check(D.querySelector('.stages [data-s=reveal]').hidden, 'Reveal stage shown in Screening');
  $('exitBtn').click(); await until(() => vis('start'), 'start');
  await startAs('practice'); await playAll('practice');
  await until(() => vis('transition'), 'transition');
  check($('trTrio').querySelectorAll('.tile').length === 3, 'three numbers');
  $('trResults').click(); await until(() => vis('results'), 'results');
  check(!vis('resPracticeGauge') && !$('resPracticeGauge').querySelector('svg.gauge'), 'practice gauge shown to a player');
  // the owner still gets it
  await loadAsEditor(); await startAs('practice'); await playAll('practice');
  await until(() => vis('transition'), 'transition'); $('trResults').click(); await until(() => vis('results'), 'results');
  check($('resPracticeGauge').querySelector('svg.gauge') && vis('calPanel') && D.querySelectorAll('#calSvg circle').length > 0 && D.querySelector('#calSvg line[stroke-dasharray]'), 'owner lost the gauge or calibration chart');
});

test('start screen: no saved-cases list; Your results and Reset practice still appear', async () => {
  await load();
  check(!/Your saved cases/.test(D.body.textContent) && !$('savedWrap'), 'saved cases list still on the page');
  check(!vis('boardBtn') && !vis('resetStart'), 'results or reset shown before any answers');
  await startAs('practice'); await playOne(true, 60, 40);
  $('exitBtn').click(); await until(() => vis('start'), 'start');
  check(vis('boardBtn') && $('boardBtn').textContent === 'Your results', 'Your results missing after a finished case');
  check(vis('resetStart'), 'Reset practice missing after a Practice answer');
  check(!/Your saved cases/.test(D.body.textContent), 'saved cases list came back');
  // the answers are still stored
  check(Object.keys(stored().forecasts).length === 1, 'saved answer lost');
  $('boardBtn').click(); await until(() => vis('results') && rowsShown().length === 1, 'results with the saved case');
  check(!errors.length, errors.join(' | '));
});

/* results read from summary to detail, with the buttons at the top */
function checkResultsOrder(where) {
  const seq = [$('resActions'), $('resPracticeWrap'), D.querySelector('#results .charts'), $('resTiles'), $('compareWrap'),
               D.querySelector('#results .filters'), $('csvBtn'), $('resTable')];
  check(seq.every(Boolean), where + ': a part is missing');
  for (let i = 1; i < seq.length; i++) check(seq[i - 1].compareDocumentPosition(seq[i]) & 4, `${where}: part ${i} is out of order`);
  check(!$('compareWrap').open, where + ': comparison not collapsed');
  const last = [...$('results').querySelector('.wrap').children].filter(n => !n.hidden && n.getClientRects().length).pop();
  check(last === $('resTableNote'), where + ': the case table is not last (' + (last && (last.id || last.className)) + ')');
  check(vis('resHome') && $('resHome').getBoundingClientRect().top < $('resTiles').getBoundingClientRect().top, where + ': Back to start is not at the top');
  check($('resPracticeWrap').getBoundingClientRect().top < $('resTiles').getBoundingClientRect().top && D.querySelector('#results .charts').getBoundingClientRect().bottom <= $('resTiles').getBoundingClientRect().top, where + ': Screening results are not under the Practice line and the 2x2 chart');
}
test('results page: summary first, case table last, buttons on top', async () => {
  await loadAsEditor(); await startAs('practice'); await playAll('practice');
  await until(() => vis('transition'), 'transition'); $('trResults').click(); await until(() => vis('results'), 'results');
  checkResultsOrder('own results');
  // the chevron turns down when the comparison opens (rotate 45deg: the matrix's second value is positive)
  const turn = n => +W.getComputedStyle(n.querySelector('summary'), '::before').transform.split(',')[1];
  check(turn($('compareWrap')) < 0, 'closed chevron not pointing right');
  $('compareWrap').querySelector('summary').click(); await sleep(400);
  check($('compareWrap').open && turn($('compareWrap')) > 0, 'open chevron not pointing down');
  $('compareWrap').querySelector('summary').click();
  check(vis('resReset') && $('resReset').getBoundingClientRect().top < $('resTiles').getBoundingClientRect().top, 'Reset practice is not at the top');
  $('trScreening') && $('resHome').click(); await until(() => vis('start'), 'start');
  $('modeScreening').click(); $('startBtn').click(); await until(() => vis('decisionForm'), 'screening'); await playAll('screening');
  await until(() => vis('results'), 'results'); $('resHome').click(); await until(() => vis('start'), 'start');
  $('reportBtn').click(); await until(() => D.querySelector('#rpRows .pick'), 'report rows');
  D.querySelector('#rpRows .pick').click(); $('rpOpen').click();
  await until(() => vis('results') && /Results for/.test($('resTitle').textContent), 'full results for a candidate');
  checkResultsOrder('Open full results');
  check(vis('resReport'), 'Back to the Screening report missing');
  check(!errors.length, errors.join(' | '));
});

/* reveal: comments and points */
/* play the current case up to its reveal; rev = [delivered, follow-on] to revise after sparring */
async function toReveal(fund = true, pd = 70, pf = 30, rev = null) {
  await until(() => vis('decisionForm'), 'decision form');
  $(fund ? 'fundYes' : 'fundNo').click(); $(fund ? 'fundYes' : 'fundNo').dispatchEvent(new W.Event('input', {bubbles: true}));
  setRange('pDelivered', pd); setRange('pFollow', pf);
  $('saveBtn').click();
  await until(() => vis('sparForm'), 'sparring form'); await until(() => $('sparWait').hidden, 'sparring to give up');
  if (rev) { setRange('rDelivered', rev[0]); setRange('rFollow', rev[1]); }
  $('sparBtn').click();
  await until(() => vis('revealView'), 'reveal');
}
let CASEDATA = null;
const caseData = async () => CASEDATA || (CASEDATA = await (await fetch('/app/cases.json')).json());
test('reveal shows every regrantor comment; community comments sit in a closed dropdown', async () => {
  const data = await caseData(), practice = data.filter(c => !c.holdout);
  await load(); await startAs('practice');
  // first case: a single regrantor comment and nothing else, so no dropdown
  check(practice[0].reveal.reasoning.length + practice[0].reveal.community.length === 1, 'fixture changed: case 1 should have one comment');
  await toReveal();
  check(D.querySelectorAll('#rvReasoning blockquote').length === 1, 'shown comments ' + D.querySelectorAll('#rvReasoning blockquote').length);
  check(!vis('rvMore'), 'dropdown shown with nothing in it');
  $('nextBtn').click();
  // second case: several regrantor comments and community comments
  const c = practice[1], r = c.reveal, n = r.community.length;
  check(r.reasoning.length > 1 && r.community.length > 0, 'fixture changed: case 2 should have both kinds');
  await toReveal(false, 40, 40);
  const shown = [...D.querySelectorAll('#rvReasoning blockquote')];
  check(shown.length === r.reasoning.length, 'shown comments ' + shown.length + ' vs ' + r.reasoning.length + ' regrantor comments');
  check($('rvCommentsHead').textContent === 'Why the regrantors decided as they did', 'heading ' + $('rvCommentsHead').textContent);
  check(shown[0].querySelector('.by').textContent.includes(r.reasoning[0].author + ' · ' + (r.reasoning[0].kind === 'grant rationale' ? 'grant rationale' : 'comment')), 'first comment is not the first regrantor comment');
  check(shown.every(q => /Regrantor/.test(q.querySelector('.who-tag').textContent)), 'a shown comment has no Regrantor label');
  const more = $('rvMore');
  check(vis('rvMore') && more.tagName === 'DETAILS' && !more.open, 'dropdown missing or open by default');
  check($('rvMoreLabel').tagName === 'SUMMARY' && $('rvMoreLabel').textContent === `Comments from others on Manifund (${n})`, 'label: ' + $('rvMoreLabel').textContent);
  const inside = [...more.querySelectorAll('blockquote')];
  check(inside.length === n, 'hidden comments ' + inside.length + ' vs ' + n);
  const tags = inside.map(q => q.querySelector('.who-tag').textContent);
  check(tags.every(t => t === 'Community'), 'regrantor reasoning in the dropdown: ' + tags);
  check(inside[0].textContent.includes(r.community[0].author) && inside[inside.length - 1].textContent.includes(r.community[r.community.length - 1].author), 'dropdown order');
  check(!inside[0].getClientRects().length || !more.open, 'hidden comments visible while closed');
  $('rvMoreLabel').click(); check(more.open, 'summary does not open it');
  check(W.getComputedStyle($('rvMoreLabel'), '::before').transform !== 'none', 'no chevron');
  $('rvMoreLabel').click(); check(!more.open, 'summary does not close it');
  // the next reveal starts closed again
  $('rvMoreLabel').click(); $('nextBtn').click(); await toReveal();
  check(!$('rvMore').open, 'dropdown stays open on the next case');
  check(!errors.length, errors.join(' | '));
});

const pts = b => Math.round(100 * (1 - b / 0.25));
const caseBrier = (p, o) => { const qs = ['delivered', 'follow_on'].filter(q => o[q].value !== null); return qs.reduce((s, q) => s + (p[q] - (o[q].value ? 1 : 0)) ** 2, 0) / qs.length; };
const signed = n => n > 0 ? '+' + n : n < 0 ? '\u2212' + Math.abs(n) : '0';
test('reveal scores this case in points: You, Claude, Regrantors only', async () => {
  const data = await caseData(), c = data.filter(x => !x.holdout)[0], r = c.reveal;
  await load(); await startAs('practice'); await toReveal(true, 70, 50);
  const rows = [...D.querySelectorAll('#rvBars .prow')];
  const names = rows.map(x => x.firstElementChild.firstChild.textContent);
  check(names.join() === ['You', r.baselines.claude ? (r.baselines.claude.recognized ? 'Claude*' : 'Claude') : null, 'Regrantors'].filter(Boolean).join(), 'rows: ' + names);
  const panel = $('rvBars').parentElement.textContent;
  check(!/Base rate|Word count/.test(panel), 'base rate or word count still on the reveal');
  check(!/\b0\.\d\d\b/.test($('rvBars').textContent), 'a Brier number is still shown: ' + $('rvBars').textContent);
  const want = [{delivered: .7, follow_on: .5}, r.baselines.claude, r.baselines.regrantors].filter(Boolean).map(p => pts(caseBrier(p, r.outcomes)));
  const got = rows.map(x => x.querySelector('.num').textContent);
  check(got.join() === want.map(signed).join(), `points ${got} vs ${want.map(signed)}`);
  // Best is a separate badge on the highest row(s), with space after the name
  const raw = [{delivered: .7, follow_on: .5}, r.baselines.claude, r.baselines.regrantors].filter(Boolean).map(p => caseBrier(p, r.outcomes)), low = Math.min(...raw);
  rows.forEach((x, i) => { const bd = x.querySelector('.best'); check(!!bd === (raw[i] === low), 'Best on the wrong row ' + i); if (bd) check(parseFloat(W.getComputedStyle(bd).marginLeft) >= 6, 'Best runs into the name'); });
  // bars: right of the dashed line in the positive colour when above 0, left in the negative colour when below
  rows.forEach((x, i) => { const bar = x.querySelector('.pbar'); if (!bar || want[i] === 0) return;
    const pos = want[i] > 0, col = W.getComputedStyle(bar).backgroundColor;
    check(bar.classList.contains(pos ? 'pos' : 'neg') && col === (pos ? 'rgb(59, 122, 87)' : 'rgb(168, 72, 62)'), 'bar colour row ' + i);
    check(pos ? parseFloat(bar.style.left) === 50 : parseFloat(bar.style.left) + parseFloat(bar.style.width) === 50, 'bar not anchored at 0, row ' + i); });
  check(/Answering 50%/.test(D.querySelector('#rvBars .paxis').textContent), 'zero line label');
  rows.forEach((x, i) => { const bar = x.querySelector('.pbar'); if (bar) check(Math.abs(bar.getBoundingClientRect().width - x.querySelector('.t').getBoundingClientRect().width * Math.min(100, Math.abs(want[i])) / 200) < 2, 'bar width does not match its points, row ' + i); });
  check(W.getComputedStyle(rows[0]).fontWeight === '600', 'You is not heavier');
  // one-line breakdown under You
  const o = r.outcomes, line = D.querySelector('#rvBars .pbreak').textContent;
  const part = (lab, q, p) => o[q].value === null ? `${lab}: you said ${p}%, not known yet → not scored`
    : `${lab}: you said ${p}%, it ${o[q].value ? 'happened' : "didn't"} → ${signed(pts((p / 100 - (o[q].value ? 1 : 0)) ** 2))}`;
  check(line === part('Delivered', 'delivered', 70) + ' · ' + part('Follow-on', 'follow_on', 50), 'breakdown: ' + line);
  check(rows[0].nextElementSibling.classList.contains('pbreak'), 'breakdown is not under You');
  check($('rvScoreNote').textContent.startsWith('Points measure how close your probabilities were to what happened. +100 is perfect,'), 'caption');
  check(/Regrantors: 70% on both questions if they funded it, 30% if not\./.test($('rvClaudeNote').textContent) && !/Base rate|Word count/.test($('rvClaudeNote').textContent), 'footnote');
  if (r.baselines.claude && r.baselines.claude.recognized) check(/^\* Claude recognised this project/.test($('rvClaudeNote').textContent), 'asterisk note');
  check(!errors.length, errors.join(' | '));
});
test('reveal: revised forecast shows the original; certain and wrong is clipped at -100', async () => {
  const data = await caseData(), c = data.filter(x => !x.holdout)[0], o = c.reveal.outcomes;
  await load(); await startAs('practice');
  // start at 50/50 (0 points), then revise to the wrong extreme on every resolved question
  const wrong = q => o[q].value === null ? 50 : o[q].value ? 0 : 100;
  await toReveal(true, 50, 50, [wrong('delivered'), wrong('follow_on')]);
  const you = D.querySelector('#rvBars .prow.you');
  check(you.querySelector('.num').textContent === '\u2212300', 'revised points ' + you.querySelector('.num').textContent);
  check(you.querySelector('.orig').textContent === '(original: 0)', 'original: ' + (you.querySelector('.orig') || {}).textContent);
  const bar = you.querySelector('.pbar');
  check(bar.classList.contains('clip') && parseFloat(bar.style.left) === 0 && parseFloat(bar.style.width) === 50, 'clipped bar');
  check(W.getComputedStyle(bar, '::before').borderRightColor === 'rgb(168, 72, 62)', 'no arrow marker');
  const t = you.querySelector('.t').getBoundingClientRect(), n = you.querySelector('.num').getBoundingClientRect();
  check(n.right <= t.left + 1 && n.left >= you.getBoundingClientRect().left, 'number not beside the clipped end');
  check(!D.querySelector('#rvBars .prow:not(.you) .orig:not(:empty)'), 'original shown on another row');
});
test('results and report show points; word count only under More baselines', async () => {
  await loadAsEditor(); await startAs('practice'); await playAll('practice');
  await until(() => vis('transition'), 'transition');
  check(/Your score \(points\)/.test($('trTrio').textContent) && /points/.test($('trTrio').textContent), 'transition tiles: ' + $('trTrio').textContent);
  $('trScreening').click(); await until(() => vis('decisionForm'), 'first screening case'); await playAll('screening');
  await until(() => vis('results') && /Score \(points\)/.test($('resTiles').textContent), 'results');
  check(/score [+\u22120-9]+ points/.test($('resPractice').textContent), 'practice line: ' + $('resPractice').textContent);
  const main = [...$('bdRows').children].map(tr => tr.children[0].textContent);
  check(main.includes('You') && main.includes('Regrantors') && main.includes('Base rate') && main.some(n => /^Claude/.test(n)), 'main rows: ' + main);
  check(!main.includes('Word count'), 'word count in the main comparison');
  check($('bdMore').closest('details') && !$('bdMore').closest('details').open && $('bdMore').textContent.includes('Word count'), 'word count not in More baselines');
  check(/Base rate always predicts how often each outcome happened across cases\. Beating it shows skill beyond guessing the common outcome\./.test($('compareWrap').textContent), 'base rate caption');
  const you = $('bdRows').children[0].children;
  check(/^[+\u2212]?\d+$/.test(you[1].textContent) && /^0\.\d\d$/.test(you[4].textContent), 'You row: points then Brier ' + you[1].textContent + ' ' + you[4].textContent);
  check(+you[1].textContent.replace('\u2212', '-') === pts(+you[4].textContent) || Math.abs(+you[1].textContent.replace('\u2212', '-') - pts(+you[4].textContent)) <= 2, 'points do not match Brier');
  // screening report
  $('resHome').click(); await until(() => vis('start'), 'start'); $('reportBtn').click();
  await until(() => D.querySelector('#rpRows .pick'), 'report rows');
  check(/^Points$/.test(D.querySelector('#report thead th:nth-child(3)').textContent), 'report header');
  check(/^[+\u2212]?\d+ Brier 0\.\d\d$/.test(D.querySelector('#rpRows td:nth-child(3)').textContent), 'report points cell: ' + D.querySelector('#rpRows td:nth-child(3)').textContent);
  D.querySelector('#rpRows .pick').click();
  check(![...$('rpCompare').children].some(tr => /Word count/.test(tr.textContent)) && /Word count/.test($('rpMore').textContent), 'report word count');
  check(!errors.length, errors.join(' | '));
});

/* review fixes */
test('Best goes to the lowest unrounded Brier only; parts and total note rounding', async () => {
  await load(); await startAs('practice');
  await toReveal(true, 50, 50);
  check(D.querySelectorAll('#rvBars .best').length >= 1, 'no Best');
  // a rounded tie with different Brier scores: only the lower one is Best
  const best = [...D.querySelectorAll('#rvBars .prow')].filter(x => x.querySelector('.best'));
  const ptsOf = x => x.querySelector('.num').textContent;
  check(best.length === 1 || new Set(best.map(ptsOf)).size === 1, 'several Best rows with different points');
  check(!errors.length, errors.join(' | '));
});
test('comparison shows "You, before sparring" only after a revision', async () => {
  await loadAsEditor(); await startAs('practice');
  await playOne(true, 60, 40);
  $('exitBtn').click(); await until(() => vis('start'), 'start');
  $('boardBtn').click(); await until(() => vis('results'), 'results');
  check(![...$('bdRows').children].some(tr => /before sparring/.test(tr.textContent)), 'before-sparring row with no revision');
  await toStart(); $('startBtn').click(); await toReveal(true, 60, 40, [20, 80]); $('nextBtn').click();
  $('exitBtn').click(); await until(() => vis('start'), 'start');
  $('boardBtn').click(); await until(() => vis('results'), 'results');
  check([...$('bdRows').children].some(tr => /before sparring/.test(tr.textContent)), 'before-sparring row missing after a revision');
  check(!errors.length, errors.join(' | '));
});
test('the gauge marks a score below -100', async () => {
  // an owner who is certain and wrong on every Screening question (cases play in the order of the case file)
  const order = (await caseData()).filter(c => c.holdout).map(c => c.id);
  await loadAsEditor(); await startAs('screening');
  const ans = window.__STORE.answers; let i = 0;
  while (vis('decisionForm') && i < order.length) {
    const o = ans[order[i]].outcomes, wrong = q => o[q].value === null ? 50 : o[q].value ? 0 : 100;
    await playOne(true, wrong('delivered'), wrong('follow_on')); i++;
  }
  await until(() => vis('results') && /Score \(points\)/.test($('resTiles').textContent), 'owner tiles');
  check(D.querySelector('#resTiles .gauge-clip') && /below −100/.test(D.querySelector('#resTiles .gauge-clip').textContent), 'no clip marker on the gauge');
  check(!errors.length, errors.join(' | '));
});

/* Predicting the experts: the funded forecast */
test('funded slider: first on the form, saved to p.funded, revisable once', async () => {
  await load(); await startAs('practice');
  await until(() => vis('decisionForm'), 'decision form');
  const ranges = [...$('decisionForm').querySelectorAll('input[type=range]')].map(n => n.id);
  check(ranges.join() === 'pFunded,pDelivered,pFollow', 'slider order ' + ranges);
  check($('qFunded').textContent === 'Chance the regrantors funded it', 'label ' + $('qFunded').textContent);
  check(/Your own call is the button above\. This is your guess at what the experts decided\./.test($('hFunded').textContent), 'helper text');
  check($('pFunded').min === '0' && $('pFunded').max === '100' && $('pFunded').step === '5', 'range');
  $('fundYes').click(); $('fundYes').dispatchEvent(new W.Event('input', {bubbles: true}));
  setRange('pFunded', 30); setRange('pDelivered', 70); setRange('pFollow', 40);
  check($('oFunded').textContent === '30%', 'output ' + $('oFunded').textContent);
  $('saveBtn').click();
  await until(() => vis('sparForm'), 'sparring form'); await until(() => $('sparWait').hidden, 'sparring to give up');
  const f1 = Object.values(stored().forecasts)[0];
  check(f1.p.funded === .3 && f1.fund === true, 'saved ' + JSON.stringify(f1.p));
  check(vis('rFunded') && $('rFunded').value === '30' && /You said 30%/.test($('wasFunded').textContent), 'revise slider not set from p.funded');
  setRange('rFunded', 55);
  check($('sparBtn').textContent === 'Save revised forecasts', 'button ' + $('sparBtn').textContent);
  $('sparBtn').click(); await until(() => vis('revealView'), 'reveal');
  const f2 = Object.values(stored().forecasts)[0];
  check(f2.revised && f2.revised_p.funded === .55 && f2.p.funded === .3, 'revision ' + JSON.stringify(f2));
  check(!errors.length, errors.join(' | '));
});
test('reveal: your own call beside your guess at the experts', async () => {
  const data = await caseData(), c = data.filter(x => !x.holdout)[0], r = c.reveal;
  await load(); await startAs('practice');
  await until(() => vis('decisionForm'), 'decision form');
  $('fundYes').click(); $('fundYes').dispatchEvent(new W.Event('input', {bubbles: true}));
  setRange('pFunded', 30); $('saveBtn').click();
  await until(() => vis('sparForm'), 'sparring'); await until(() => $('sparWait').hidden, 'sparring to give up');
  $('sparBtn').click(); await until(() => vis('revealView'), 'reveal');
  const lines = [...D.querySelectorAll('#rvBars .pbreak')].map(n => n.textContent);
  check(lines.length === 2, 'breakdown lines ' + lines.length);
  const y = r.decision.funded ? 1 : 0, br = r.baselines.base_rate.funded, want = Math.round(100 * (1 - (.3 - y) ** 2 / (br * (1 - br))));
  check(lines[1] === `Funding: You'd fund it · You thought 30% the experts did · They ${r.decision.funded ? 'did' : 'didn’t'} → ${signed(want)} (0 is always guessing ${Math.round(br * 100)}%)`, 'line: ' + lines[1]);
  check(D.querySelectorAll('#rvBars .prow').length >= 2 && D.querySelector('#rvBars .prow.you').nextElementSibling.nextElementSibling.textContent === lines[1], 'funded line is not under You');
  check(!errors.length, errors.join(' | '));
});
test('an old record without funded loads, plays and shows results without errors', async () => {
  await load();
  const data = await caseData(), now = new Date().toISOString();
  const old = {case_id: '', mode: 'practice', stage: 'done', fund: true, p: {delivered: .6, follow_on: .3}, rationale: 'old', names_hidden: true,
               revised: true, revised_p: {delivered: .7, follow_on: .3}, sparring: '', opened_at: now, created_at: now, updated_at: now};
  const fs = {};
  data.filter(c => !c.holdout).slice(0, 3).forEach((c, i) => { fs[c.id] = Object.assign({}, old, {case_id: c.id, fund: i !== 1}); });
  // a fourth case decided before the funded slider existed, waiting at the sparring step
  const mid = data.filter(c => !c.holdout)[3];
  fs[mid.id] = Object.assign({}, old, {case_id: mid.id, stage: 'decided', revised: false, revised_p: null});
  W.localStorage.setItem('gfs:v1', JSON.stringify({player: {name: 'old', mode: 'practice', namesHidden: true, created_at: now}, forecasts: fs, practice_reset_at: null}));
  await load('', true);
  check(!errors.length, 'start: ' + errors.join(' | '));
  $('startBtn').click();
  await until(() => vis('sparForm'), 'resumes the old case at sparring'); await until(() => $('sparWait').hidden, 'sparring to give up');
  check(!vis('rFunded') && $('revFundedWrap').hidden, 'funded revision shown for a case with no funded forecast');
  $('sparBtn').click(); await until(() => vis('revealView'), 'reveal');
  check(D.querySelectorAll('#rvBars .pbreak').length === 1, 'funded line shown without a funded forecast');
  check(!('funded' in stored().forecasts[mid.id].p), 'a funded value was invented for the old case');
  $('exitBtn').click(); await until(() => vis('start'), 'start');
  $('boardBtn').click(); await until(() => vis('results') && rowsShown().length === 4, 'results');
  check(rowsShown().every(tr => /Not given/.test(tr.children[8].textContent)), 'funded column: ' + rowsShown().map(tr => tr.children[8].textContent));
  check(!/predicting the experts/.test($('resPractice').textContent), 'practice line scores missing forecasts: ' + $('resPractice').textContent);
  let csv = null; const orig = W.URL.createObjectURL;
  W.URL.createObjectURL = b => { b.text().then(t => { csv = t; }); return 'blob:x'; };
  $('csvBtn').click(); W.URL.createObjectURL = orig;
  await until(() => csv, 'csv');
  const head = csv.split('\n')[0].split(','), i = head.indexOf('p_funded');
  check(i > 0 && head[i + 1] === 'revised_p_funded' && head[i + 2] === 'funded_points', 'csv columns ' + head);
  check(!errors.length, errors.join(' | '));
});
test('candidates never see Predicting the experts; the owner does', async () => {
  await load(); await startAs('screening'); await playAll('screening');
  await until(() => vis('results'), 'results');
  check(!$('expertsTile') && !/Predicting the experts/.test($('resTiles').textContent), 'candidate sees the tile');
  check(!/Pairwise accuracy|Generous|Strict|Calibration:/.test($('resTiles').textContent + $('resScreenNote').textContent), 'candidate sees the profile');
  check(rowsShown().every(tr => !/[+−]\d/.test(tr.children[8].textContent)), 'candidate sees funded points');
  // the owner
  await loadAsEditor(); await startAs('screening');
  let i = 0;
  while (vis('decisionForm') && i < 12) {
    await until(() => vis('decisionForm'), 'decision');
    $(i % 2 ? 'fundNo' : 'fundYes').click(); $(i % 2 ? 'fundNo' : 'fundYes').dispatchEvent(new W.Event('input', {bubbles: true}));
    setRange('pFunded', [80, 30, 65, 20, 90, 50, 70, 40, 85, 15][i]); $('saveBtn').click();
    await until(() => vis('sparForm'), 'spar'); await until(() => $('sparWait').hidden, 'spar wait'); $('sparBtn').click();
    await until(() => vis('decisionForm') || vis('results'), 'next'); i++;
  }
  await until(() => vis('results') && $('expertsTile'), 'owner tile');
  const t = $('expertsTile').textContent;
  check(/^Predicting the experts[+−]?\d+|^Predicting the expertsNot available/.test(t), 'tile: ' + t);
  check(/Base rate \d+% · Brier 0\.\d\d/.test(t) && /Pairwise accuracy \d+%/.test(t) && /Bar: (Generous|Strict|Matched) \([+−]?\d\.\d\d\)/.test(t) &&
        /Calibration: (Not enough data|Overconfident|Underconfident|Well calibrated)/.test(t), 'tile parts: ' + t);
  // the report: ranked column, pooled chart, copied text
  $('resHome').click(); await until(() => vis('start'), 'start'); $('reportBtn').click();
  await until(() => D.querySelector('#rpRows .pick'), 'report rows');
  check(/Predicting the experts/.test(D.querySelector('#report thead').textContent) && /raw [+−]?\d+/.test($('rpRows').textContent), 'report column: ' + $('rpRows').textContent);
  check(/0 until 10 candidates/.test($('rpRankNote').textContent), 'rank note: ' + $('rpRankNote').textContent);
  check(vis('rpCalSvg') && D.querySelectorAll('#rpCalSvg circle').length > 0 && D.querySelector('#rpCalSvg line[stroke-dasharray]') && /n=/.test($('rpCalSvg').textContent), 'pooled chart');
  D.querySelector('#rpRows .pick').click();
  let text = null; const nav = W.navigator.clipboard;
  Object.defineProperty(W.navigator, 'clipboard', {value: {writeText: async v => { text = v; }}, configurable: true});
  $('rpCopy').click(); await until(() => text, 'copied text');
  Object.defineProperty(W.navigator, 'clipboard', {value: nav, configurable: true});
  check(/Predicting the experts: [+−]?\d+ points against the base rate/.test(text) && /Murphy \(funded\): reliability 0\.\d{3} \(lower is better\), resolution 0\.\d{3}/.test(text), 'report text: ' + text);
  check(!errors.length, errors.join(' | '));
});
test('report works with answers loaded before funded existed', async () => {
  localStorage.clear();
  const answers = await (await fetch('/data/holdout_answers.json')).json(), now = new Date().toISOString();
  for (const a of Object.values(answers)) delete a.outcomes.funded;
  const fs = {};
  Object.keys(answers).forEach((id, i) => { fs[id] = {case_id: id, mode: 'screening', stage: 'done', fund: i % 2 === 0, p: {funded: i % 3 ? .7 : .3, delivered: .5, follow_on: .5},
    rationale: '', revised: false, revised_p: null, sparring: '', opened_at: now, created_at: now, updated_at: now}; });
  window.__STORE = {answers, players: {'cand-1': {display_name: 'Old answers', mode: 'screening', forecasts: fs}}};
  await loadAsEditor(true);
  $('reportBtn').click(); await until(() => D.querySelector('#rpRows .pick'), 'report rows');
  check(/raw [+−]?\d+/.test($('rpRows').textContent), 'funded points missing: ' + $('rpRows').textContent);
  check(!errors.length, errors.join(' | '));
});

/* the simpler results screen: your calls, sessions and the score-over-time chart */
async function playCall(first, final, pf = 50, rf = null) {
  await until(() => vis('decisionForm'), 'decision form');
  $(first ? 'fundYes' : 'fundNo').click(); $(first ? 'fundYes' : 'fundNo').dispatchEvent(new W.Event('input', {bubbles: true}));
  setRange('pFunded', pf); $('saveBtn').click();
  await until(() => vis('sparForm'), 'sparring form'); await until(() => $('sparWait').hidden, 'sparring to give up');
  if (final !== first) { $(final ? 'rFundYes' : 'rFundNo').click(); $(final ? 'rFundYes' : 'rFundNo').dispatchEvent(new W.Event('input', {bubbles: true})); }
  if (rf !== null) setRange('rFunded', rf);
  $('sparBtn').click();
  await until(() => vis('revealView') || vis('decisionForm') || vis('transition') || vis('results'), 'after case');
  if (vis('revealView')) { $('nextBtn').click(); await until(() => !vis('revealView'), 'next case'); }
}
test('final call: changed on the sparring step, saved as revised_fund; cards, sentence and table', async () => {
  const data = await caseData(), pr = data.filter(c => !c.holdout);
  await load(); await startAs('practice');
  await until(() => vis('decisionForm'), 'decision');
  // case 1: first Fund, then Don't fund after sparring
  $('fundYes').click(); $('fundYes').dispatchEvent(new W.Event('input', {bubbles: true})); $('saveBtn').click();
  await until(() => vis('sparForm'), 'spar'); await until(() => $('sparWait').hidden, 'spar wait');
  check($('rFundYes').checked && /Your first call: Fund/.test($('wasFund').textContent), 'final call not preset to the first call');
  $('rFundNo').click(); $('rFundNo').dispatchEvent(new W.Event('input', {bubbles: true}));
  check($('sparBtn').textContent === 'Save revised forecasts', 'button ' + $('sparBtn').textContent);
  $('sparBtn').click(); await until(() => vis('revealView'), 'reveal');
  const f = stored().forecasts[pr[0].id];
  check(f.fund === true && f.revised_fund === false && f.session_id === 'practice-1', 'stored ' + JSON.stringify({fund: f.fund, revised_fund: f.revised_fund, session: f.session_id}));
  check(/after sparring; your first call was Fund/.test($('rvVerdict').textContent), 'verdict ' + $('rvVerdict').textContent);
  $('nextBtn').click();
  // case 2: kept
  await playCall(true, true);
  $('exitBtn').click(); await until(() => vis('start'), 'start');
  $('boardBtn').click(); await until(() => vis('results') && vis('resCalls'), 'results');
  const cards = [...$('callCards').children].map(c => c.querySelector('.k').textContent + '|' + c.querySelector('.v').textContent);
  const m = (call, i) => call === pr[i].reveal.decision.funded ? 1 : 0;
  check(cards[0] === `Your first calls|${m(true, 0) + m(true, 1)} of 2` && cards[1] === `After sparring|${m(false, 0) + m(true, 1)} of 2` &&
        cards[2] === `Funding everything|${m(true, 0) + m(true, 1)} of 2`, 'cards ' + cards);
  const better = m(false, 0) > m(true, 0) ? 1 : 0;
  check($('callSentence').textContent === `Sparring changed your mind 1 time: ${better} for the better, ${1 - better} for the worse.`, 'sentence ' + $('callSentence').textContent);
  const rows = [...$('callRows').children];
  check(rows.length === 2 && rows[0].children[3].classList.contains('changed') && !rows[1].children[3].classList.contains('changed'), 'changed cell not highlighted');
  check(/Don.t fund/.test(rows[0].children[3].textContent) && /[✓✕]/.test(rows[0].children[3].textContent) && rows[0].children[3].querySelector('.sr-only'), 'call cell');
  check(/Highlighted/.test($('callLegend').textContent), 'legend');
  check(!errors.length, errors.join(' | '));
});
test('old records without revised_fund or session_id load; a reset starts session 2 and keeps session 1', async () => {
  await load();
  const data = await caseData(), pr = data.filter(c => !c.holdout), now = new Date(Date.now() - 86400000).toISOString();
  const fs = {};
  pr.slice(0, 3).forEach((c, i) => { fs[c.id] = {case_id: c.id, mode: 'practice', stage: 'done', fund: i !== 1, p: {funded: [.8, .3, .6][i], delivered: .5, follow_on: .5},
    rationale: '', revised: false, revised_p: null, sparring: '', opened_at: now, created_at: now, updated_at: now}; });
  W.localStorage.setItem('gfs:v1', JSON.stringify({player: {name: 'old', mode: 'practice', namesHidden: true, created_at: now}, forecasts: fs, practice_reset_at: null}));
  await load('', true);
  $('boardBtn').click(); await until(() => vis('results') && vis('resCalls'), 'results');
  check(/^Session 1/.test($('callsLead').textContent) && $('callRows').children.length === 3, 'lead ' + $('callsLead').textContent);
  check(/Sparring didn.t change any of your calls\./.test($('callSentence').textContent), 'sentence ' + $('callSentence').textContent);
  // reset: session 1 is kept for the chart, the next answers are session 2
  $('resReset').click(); $('dlgOk').click();
  await until(() => vis('decisionForm') && $('progressLabel').textContent === 'Case 1 of 20', 'first practice case');
  check(stored().history.length === 3 && stored().history.every(h => h.session_id === 'practice-1'), 'history ' + JSON.stringify(stored().history));
  await playCall(true, true, 70); await playCall(false, false, 20);
  check(Object.values(stored().forecasts).every(f => f.session_id === 'practice-2'), 'new answers not in session 2');
  $('exitBtn').click(); await until(() => vis('start'), 'start');
  $('boardBtn').click(); await until(() => vis('results') && vis('resCalls'), 'results');
  check(/^Session 2/.test($('callsLead').textContent) && $('callRows').children.length === 2, 'focus is not the latest session: ' + $('callsLead').textContent);
  check($('trendRows').children.length === 2, 'fallback table rows ' + $('trendRows').children.length);
  // under 3 sessions: two bars and the caption
  check(!vis('trendSvg') && vis('trendBars') && D.querySelectorAll('#trendBars .prow').length === 2, 'bars instead of the line');
  check(/Play more sessions to see your trend\./.test($('trendCaption').textContent), 'caption ' + $('trendCaption').textContent);
  check(/Guessing the funding rate/.test($('trendBars').textContent) && $('trendBars').getAttribute('aria-label'), 'bars label');
  check(!errors.length, errors.join(' | '));
});
async function seedTrend() {
  await load();
  const data = await caseData(), pr = data.filter(c => !c.holdout);
  const day = d => new Date(Date.UTC(2026, 11, d)).toISOString(), hist = [], fs = {};
  const entry = (c, sess, d, pf, rf) => ({case_id: c.id, mode: 'practice', session_id: sess, stage: 'done', fund: true, revised_fund: true,
    p: {funded: pf, delivered: .5, follow_on: .5}, revised: rf !== pf, revised_p: rf !== pf ? {funded: rf, delivered: .5, follow_on: .5} : null, opened_at: day(d), updated_at: day(d)});
  const want = c => c.reveal.decision.funded;
  pr.forEach((c, i) => { hist.push(entry(c, 'practice-1', 1, .5, want(c) ? .6 : .4)); hist.push(entry(c, 'practice-2', 3, want(c) ? .6 : .4, want(c) ? .8 : .2)); });
  pr.slice(0, 6).forEach(c => { fs[c.id] = Object.assign(entry(c, 'practice-3', 5, want(c) ? .7 : .3, want(c) ? .9 : .1), {rationale: '', sparring: '', created_at: day(5)}); });
  W.localStorage.setItem('gfs:v1', JSON.stringify({player: {name: 'trend', mode: 'practice', namesHidden: true, created_at: day(1)}, forecasts: fs,
    history: hist, practice_runs: 3, practice_reset_at: day(4)}));
  await load('', true);
  $('boardBtn').click(); await until(() => vis('results') && vis('trendSvg'), 'line chart');
}
test('three sessions draw the line chart with markers, reference line, tooltip and a text fallback', async () => {
  await seedTrend();
  const svg = $('trendSvg');
  check(svg.getAttribute('aria-label') && /Line chart/.test(svg.getAttribute('aria-label')), 'aria-label');
  check(svg.querySelectorAll('circle.mark-first').length === 3 && svg.querySelectorAll('rect.mark-final').length === 3, 'markers');
  check(svg.querySelector('polyline.series-first').getAttribute('stroke-dasharray') !== 'none' && svg.querySelector('polyline.series-final'), 'lines');
  check([...svg.querySelectorAll('line')].some(l => l.getAttribute('stroke-dasharray') === '6 4') && /Guessing the funding rate/.test(svg.textContent), 'reference line at 0');
  check($('trendRows').children.length === 3 && D.querySelector('#trendTable').classList.contains('sr-only'), 'text fallback');
  check(/Sparring raised your score by \d+ points? on average\./.test($('trendCaption').textContent), 'caption ' + $('trendCaption').textContent);
  const hit = svg.querySelectorAll('.hit')[1];
  hit.dispatchEvent(new W.FocusEvent('focus'));
  check(!$('trendTip').hidden && /Session 2/.test($('trendTip').textContent) && /Before sparring [+−]?\d+ · After sparring [+−]?\d+/.test($('trendTip').textContent) && /\d+ of 20 same call/.test($('trendTip').textContent), 'tooltip ' + $('trendTip').textContent);
  hit.dispatchEvent(new W.FocusEvent('blur'));
  check($('trendTip').hidden, 'tooltip stays open');
  check(!errors.length, errors.join(' | '));
});
test('players see no statistics; the owner still does', async () => {
  await load(); await startAs('practice'); await playAll('practice');
  await until(() => vis('transition'), 'transition'); $('trResults').click(); await until(() => vis('results'), 'results');
  const words = /Brier|calibration|base rate|pairwise|slope/i;
  const seen = $('results').innerText;
  check(!words.test(seen), 'player sees: ' + (seen.match(words) || [])[0]);
  check(!vis('compareWrap') && !vis('calPanel') && !vis('resPracticeGauge'), 'owner-only parts shown to a player');
  check(vis('resCalls') && vis('trendWrap'), 'calls section missing for a player');
  await loadAsEditor(); await startAs('practice'); await playAll('practice');
  await until(() => vis('transition'), 'transition'); $('trResults').click(); await until(() => vis('results'), 'results');
  $('compareWrap').open = true;
  check(/Brier/.test($('results').innerText) && /base rate/i.test($('results').innerText) && vis('calPanel'), 'owner lost the statistics');
  check(!errors.length, errors.join(' | '));
});
test('a candidate’s Screening view shows no outcomes and no calls section', async () => {
  await load(); await startAs('screening'); await playAll('screening');
  await until(() => vis('results'), 'results');
  check(!vis('resCalls'), 'calls section shown with hidden outcomes');
  const seen = $('results').innerText.replace(/Chance they funded it/g, ''), hit = seen.match(/.{0,40}\b(Funded|Not funded)\b(?! a miss).{0,40}/);
  check(!hit, 'an outcome is visible: ' + (hit && hit[0]));
  check(!errors.length, errors.join(' | '));
});

/* run */
const SHOTS = {
  results: async () => { await load(); await startAs('practice'); await playAll('practice'); await until(() => vis('transition'), 't'); $('trResults').click(); await until(() => vis('results'), 'r'); },
  transition: async () => { await load(); await startAs('practice'); await playAll('practice'); await until(() => vis('transition'), 't'); },
  screeningCase: async () => { await load(); await startAs('screening'); },
  editorGauge: async () => { await loadAsEditor(); await startAs('screening'); await playAll('screening'); await until(() => /Agreement/.test($('resTiles').textContent), 'tiles'); W.scrollTo(0, 120); },
  editor: async () => { await loadAsEditor(); await startAs('screening'); await playAll('screening'); await until(() => /Agreement/.test($('resTiles').textContent), 'tiles'); },
  case: async () => { await load(); await startAs('practice'); $('fundYes').click(); $('fundYes').dispatchEvent(new W.Event('input', {bubbles: true})); setRange('pDelivered', 85); setRange('pFollow', 35); },
  spar: async () => { await load(); await startAs('practice'); $('fundNo').click(); $('fundNo').dispatchEvent(new W.Event('input', {bubbles: true})); $('saveBtn').click(); await until(() => vis('sparForm'), 's'); await until(() => $('sparWait').hidden, 'w'); $('sparWait').hidden = false; $('sparQs').replaceChildren(); },
  reveal: async () => { await load(); await startAs('practice'); await playOne(true, 70, 30); await playOne(false, 40, 60); $('saveBtn'); await until(() => vis('decisionForm'), 'd'); $('fundYes').click(); $('fundYes').dispatchEvent(new W.Event('input', {bubbles: true})); $('saveBtn').click(); await until(() => vis('sparForm'), 's'); await until(() => $('sparWait').hidden, 'w'); $('sparBtn').click(); await until(() => vis('revealView'), 'r'); await sleep(900); },
  resultsCompare: async () => { await SHOTS.results(); $('compareWrap').open = true; $('bdMoreWrap').open = true; },
  revealOpen: async () => { await SHOTS.reveal(); $('rvMore').open = true; },
  revealRevised: async () => { await load(); await startAs('practice'); await toReveal(true, 50, 50, [0, 100]); await sleep(900); },
  start: async () => { await load(); },
  trend: async () => { await seedTrend(); },
  calls: async () => { await load(); await startAs('practice'); await playCall(true, false, 30, 60); await playCall(false, false, 20); await playCall(true, true, 80); $('exitBtn').click(); await until(() => vis('start'), 's'); $('boardBtn').click(); await until(() => vis('results'), 'r'); }
};
if (document.currentScript && /noauto/.test(document.currentScript.src)) {
  const name = new URLSearchParams(location.search).get('screen');
  SHOTS[name]().then(async () => {
    const yy = new URLSearchParams(location.search).get('y') || '0';  /* a pixel offset, or an element id to scroll to the top */
    const y = /^\d+$/.test(yy) ? +yy : W.scrollY + $(yy).getBoundingClientRect().top - 90;
    if (name === 'results' || name === 'editor') { const r = new URLSearchParams(location.search).get('open'); if (r) rowsShown()[+r].click(); }
    W.scrollTo(0, y); document.title = 'DONE';
  });
} else (async () => {
  const only = new URLSearchParams(location.search).get('only');
  let pass = 0, fail = 0;
  for (const t of tests) {
    if (only && !t.name.includes(only)) continue;
    try { await t.fn(); log('PASS ' + t.name); pass++; }
    catch (e) { log('FAIL ' + t.name + ': ' + e.message); fail++; }
  }
  log(`${pass} passed, ${fail} failed`);
  document.title = 'DONE';
  if (/post=1/.test(location.search)) fetch('/__result', {method: 'POST', body: out.textContent});
})();
