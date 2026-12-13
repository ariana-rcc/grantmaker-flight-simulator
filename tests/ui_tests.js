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
  check(D.querySelectorAll('#calSvg circle').length > 0, 'no calibration dots');
  check(D.querySelector('#calSvg line[stroke-dasharray]'), 'no diagonal');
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
  check(/coin flip/.test(t) && /Hit rate/.test(t) && /Time taken/.test(t), 'tiles: ' + t);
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
  check($('resPracticeGauge').querySelector('svg.gauge'), 'practice gauge');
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
  start: async () => { await load(); }
};
if (document.currentScript && /noauto/.test(document.currentScript.src)) {
  const name = new URLSearchParams(location.search).get('screen');
  SHOTS[name]().then(async () => {
    const y = +(new URLSearchParams(location.search).get('y') || 0);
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
