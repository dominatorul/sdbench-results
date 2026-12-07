import {
  METRICS, MIN_SDBENCH, RECOMMENDED_CLOCKS, median, parseLog, entryValues, cardLabel, cardKnown, groupKey,
  entryConsole, entryDriver, entryClocks, entrySdbench, entryMode, entryBuild, driverLabel, BUILDS, STOCK_BUILD, MODE_LABELS, clockClass, CLOCK_LABELS,
} from './lib/sdbench.js';

const REPO = 'dominatorul/sdbench-results';
const SUBMIT = `https://github.com/${REPO}/issues/new?template=submit.yml`;
const $ = (id) => document.getElementById(id);
const state = {
  metric: 'seqRead', view: 'cards', version: '', build: '', console: '', clocks: '',
  sort: { key: 'seqRead', dir: -1 }, all: [], entries: [], groups: [], cards: {},
};

// ---- helpers ---------------------------------------------------------------

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

const SVG = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text != null) node.textContent = text;
  return node;
}

const metricOf = (key) => METRICS.find((m) => m.key === key);
function fmt(v, m) {
  if (v == null) return '–';
  const digits = m.digits ?? (v >= 100 ? 1 : 2);
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
const SERIES = { ddr: 'var(--series-1)', sdr: 'var(--series-3)', stock: 'var(--series-2)' };
const seriesColor = (mode) => SERIES[mode] ?? SERIES.stock;
const consoleShort = (c) => (c ? c.replace(/^Switch /, '').replace(/ \(.*\)$/, '') : '–');
const clocksText = (c) => (c ? `${c.cpu} / ${c.ram}` : '–');
const cidText = (p) => (p?.card ? `${p.card.vendor} ${p.card.pnm} · made ${p.card.made}` : 'no CID');
const label = (e) => cardLabel(e, state.cards);
const swatch = (mode) => { const s = el('span', { class: 'swatch' }); s.style.background = seriesColor(mode); return s; };

function clocksBadge(c) {
  const k = clockClass(c);
  if (k === 'unknown') return el('span', { class: 'sub', text: CLOCK_LABELS.unknown });
  return el('span', { class: `badge ${k === 'recommended' ? 'good' : k}`, text: CLOCK_LABELS[k] });
}

// ---- data ------------------------------------------------------------------

function buildGroups(entries) {
  const map = new Map();
  for (const e of entries) {
    const k = groupKey(e);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(e);
  }
  return [...map.values()].map((list) => {
    const values = {};
    for (const m of METRICS) values[m.key] = median(list.map((e) => entryValues(e)[m.key]));
    const first = list[0];
    return {
      label: label(first),
      known: cardKnown(first, state.cards),
      mode: entryMode(first),
      driver: driverLabel(first),
      clocks: entryClocks(first),
      consoles: [...new Set(list.map((e) => consoleShort(entryConsole(e))))].join(', '),
      entries: list,
      parsed: first.parsed,
      values,
    };
  });
}

function applyFilter() {
  state.entries = state.all.filter((e) =>
    (!state.version || entryDriver(e) === state.version) &&
    (!state.build || (state.build.startsWith('mode:') ? entryMode(e) === state.build.slice(5) : entryBuild(e) === state.build)) &&
    (!state.console || consoleShort(entryConsole(e)) === state.console) &&
    (!state.clocks || clockClass(entryClocks(e)) === state.clocks));
  state.groups = buildGroups(state.entries);
}

const versionCmp = (a, b) => b.localeCompare(a, 'en', { numeric: true });

function fillSelect(id, values, all) {
  const select = $(id);
  const current = select.value;
  select.replaceChildren(el('option', { value: '', text: all }), ...values.map((v) => el('option', { value: v, text: v })));
  select.value = values.includes(current) ? current : '';
}

// Build filter: DDR or SDR as a whole, then every build (the released ones
// and any other found in the results).
function fillBuilds() {
  const select = $('build-filter');
  const current = select.value;
  const found = new Set(state.all.map(entryBuild));
  const builds = [...new Set([...BUILDS, ...[...found].filter((b) => b !== STOCK_BUILD)])];
  select.replaceChildren(
    el('option', { value: '', text: 'All builds' }),
    el('option', { value: 'mode:ddr', text: 'All DDR builds' }),
    el('option', { value: 'mode:sdr', text: 'All SDR builds' }),
    el('optgroup', { label: 'Build' }, builds.map((b) => el('option', { value: b, text: found.has(b) ? b : `${b} (no results yet)` }))),
    el('option', { value: 'mode:stock', text: STOCK_BUILD }),
  );
  select.value = [...select.querySelectorAll('option')].some((o) => o.value === current) ? current : '';
}

async function load() {
  try {
    const [res, cards] = await Promise.all([
      fetch('data/results.json', { cache: 'no-store' }),
      fetch('data/cards.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    ]);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.cards = cards;
    state.all = (await res.json()).filter((e) => !e.hidden && e.values);
    fillSelect('version-filter', [...new Set(state.all.map(entryDriver).filter(Boolean))].sort(versionCmp), 'All emuMMC versions');
    fillBuilds();
    fillSelect('console-filter', [...new Set(state.all.map((e) => consoleShort(entryConsole(e))).filter((c) => c !== '–'))].sort(), 'All consoles');
    applyFilter();
    $('status').textContent = '';
    $('status').className = 'status';
    render();
  } catch (err) {
    $('status').textContent = `Could not load results: ${err.message}`;
    $('status').className = 'status error';
  }
}

// ---- controls --------------------------------------------------------------

function setupControls() {
  const tabs = $('metric-tabs');
  for (const m of METRICS) {
    tabs.append(el('button', { type: 'button', role: 'radio', 'data-metric': m.key, 'aria-checked': String(m.key === state.metric), text: m.label }));
  }
  tabs.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-metric]');
    if (!b) return;
    state.metric = b.dataset.metric;
    for (const x of tabs.children) x.setAttribute('aria-checked', String(x === b));
    renderChart();
  });
  $('view-tabs').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-view]');
    if (!b) return;
    state.view = b.dataset.view;
    for (const x of $('view-tabs').children) x.setAttribute('aria-checked', String(x === b));
    renderChart();
  });
  const refilter = () => {
    state.version = $('version-filter').value;
    state.build = $('build-filter').value;
    state.console = $('console-filter').value;
    state.clocks = $('clocks-filter').value;
    applyFilter();
    render();
  };
  for (const id of ['version-filter', 'build-filter', 'console-filter', 'clocks-filter']) $(id).addEventListener('change', refilter);
  for (const a of document.querySelectorAll('.submit-link')) a.href = SUBMIT;
  const input = $('check-input');
  input.addEventListener('input', () => renderCheck(input.value));
}

function setupTheme() {
  const b = $('theme-toggle');
  const sync = () => { b.textContent = document.documentElement.dataset.theme === 'light' ? 'Dark mode' : 'Light mode'; };
  b.addEventListener('click', () => {
    const light = document.documentElement.dataset.theme !== 'light';
    if (light) document.documentElement.dataset.theme = 'light';
    else delete document.documentElement.dataset.theme;
    localStorage.setItem('theme', light ? 'light' : 'dark');
    sync();
  });
  sync();
}

// ---- chart -----------------------------------------------------------------

function niceMax(v) {
  if (!v) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const s of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (s * p >= v) return s * p;
  return 10 * p;
}

function renderChart() {
  const m = metricOf(state.metric);
  $('metric-hint').textContent = `${m.label} (${m.unit}): ${m.hint}.${state.view === 'cards' ? ' Median per card, emuMMC version and clocks.' : ''}`;
  const rows = (state.view === 'cards'
    ? state.groups.map((g) => ({ label: g.label, sub: `${g.driver} · ${g.clocks ? clocksText(g.clocks) + ' MHz' : 'clocks not logged'} · ${g.entries.length} result${g.entries.length > 1 ? 's' : ''}`, mode: g.mode, value: g.values[m.key], tip: g }))
    : state.entries.map((e) => ({ label: label(e), sub: `${e.name} · ${consoleShort(entryConsole(e))} · ${driverLabel(e)}`, mode: entryMode(e), value: entryValues(e)[m.key], tip: e })))
    .filter((r) => r.value != null)
    .sort((a, b) => b.value - a.value);

  const legend = $('legend');
  legend.replaceChildren();
  const modes = ['ddr', 'sdr', 'stock'].filter((k) => rows.some((r) => r.mode === k));
  if (modes.length > 1) {
    for (const k of modes) {
      const i = el('i'); i.style.background = seriesColor(k);
      legend.append(el('span', {}, i, MODE_LABELS[k]));
    }
  }

  const chart = $('chart');
  const width = Math.max(320, chart.clientWidth || 900);
  const narrow = width < 600;
  const labelW = narrow ? 0 : Math.min(320, width * 0.36);
  const rowH = narrow ? 46 : 40, barH = 16, top = 22, valueW = narrow ? 56 : 92;
  const plotX = labelW, plotW = width - labelW - valueW;
  const height = top + Math.max(rows.length, 1) * rowH + 4;
  const max = niceMax(Math.max(0, ...rows.map((r) => r.value)));
  const x = (v) => plotX + (v / max) * plotW;

  const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${m.label} in ${m.unit}, highest first` });
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i, gx = x(v);
    root.append(svg('line', { class: 'grid', x1: gx, x2: gx, y1: top - 6, y2: height }));
    root.append(svg('text', { class: 'axis', x: gx, y: 11, 'text-anchor': i === 0 ? 'start' : 'middle' }, `${fmt(v, { digits: 0 })}${i === 4 ? ' ' + m.unit : ''}`));
  }
  if (!rows.length) root.append(svg('text', { class: 'empty', x: plotX + 8, y: top + 22 }, 'No results match these filters yet.'));

  rows.forEach((r, i) => {
    const y0 = top + i * rowH;
    const by = narrow ? y0 + 22 : y0 + (rowH - barH) / 2;
    const g = svg('g', { class: 'row', tabindex: 0, 'aria-label': `${r.label}, ${r.sub}: ${fmt(r.value, m)} ${m.unit}` });
    g.append(svg('rect', { class: 'hit', x: 0, y: y0, width, height: rowH }));
    if (narrow) {
      g.append(svg('text', { class: 'label', x: 0, y: y0 + 13 }, r.label + (state.view === 'entries' ? ` · ${r.tip.name}` : '')));
    } else {
      g.append(svg('text', { class: 'label', x: labelW - 12, y: y0 + rowH / 2 - 2, 'text-anchor': 'end' }, r.label));
      g.append(svg('text', { class: 'sub', x: labelW - 12, y: y0 + rowH / 2 + 12, 'text-anchor': 'end' }, r.sub));
    }
    const w = Math.max(2, x(r.value) - plotX);
    const rad = Math.min(4, w / 2);
    g.append(svg('path', {
      class: 'bar',
      fill: seriesColor(r.mode),
      d: `M${plotX},${by}h${w - rad}a${rad},${rad} 0 0 1 ${rad},${rad}v${barH - 2 * rad}a${rad},${rad} 0 0 1 -${rad},${rad}h-${w - rad}z`,
    }));
    g.append(svg('text', { class: 'value', x: plotX + w + 6, y: by + barH / 2 + 4.5 }, fmt(r.value, m)));
    g.addEventListener('pointermove', (ev) => showTip(ev, r, m));
    g.addEventListener('pointerleave', hideTip);
    g.addEventListener('focus', () => { const b = g.getBoundingClientRect(); showTip({ clientX: b.left + plotX + w, clientY: b.top + rowH / 2 }, r, m); });
    g.addEventListener('blur', hideTip);
    root.append(g);
  });
  chart.replaceChildren(root);
}

function showTip(ev, r, m) {
  const t = $('tooltip');
  const src = r.tip;
  const lines = [el('strong', { text: r.label })];
  if (src.entries) {
    lines.push(el('div', { text: `${m.label}: ${fmt(r.value, m)} ${m.unit} (median of ${src.entries.length})` }));
    lines.push(el('div', { class: 'muted', text: `${src.driver} · CPU/RAM ${clocksText(src.clocks)} MHz · ${src.consoles}` }));
    lines.push(el('div', { class: 'muted', text: src.entries.map((e) => `${e.name} ${fmt(entryValues(e)[m.key], m)}`).join(' · ') }));
  } else {
    const p = src.parsed || {};
    lines.push(el('div', { text: `${m.label}: ${fmt(r.value, m)} ${m.unit}` }));
    lines.push(el('div', { class: 'muted', text: `${src.name} · ${entryConsole(src) || 'console not logged'} · CPU/RAM ${clocksText(entryClocks(src))} MHz` }));
    lines.push(el('div', { class: 'muted', text: `${entryDriver(src) || '?'} · HOS ${p.hos ?? '?'} · SDBench ${entrySdbench(src) || '?'}` }));
  }
  lines.push(el('div', { class: 'muted', text: `CID: ${cidText(src.parsed)}` }));
  t.replaceChildren(...lines);
  t.hidden = false;
  const pad = 14, w = t.offsetWidth, h = t.offsetHeight;
  let left = ev.clientX + pad, top = ev.clientY + pad;
  if (left + w > window.innerWidth - 8) left = ev.clientX - w - pad;
  if (top + h > window.innerHeight - 8) top = ev.clientY - h - pad;
  t.style.left = `${Math.max(8, left)}px`;
  t.style.top = `${Math.max(8, top)}px`;
}
function hideTip() { $('tooltip').hidden = true; }

// ---- tables ----------------------------------------------------------------

function bestOf(list, key) {
  const v = list.map((x) => x[key]).filter((x) => x != null);
  return v.length > 1 ? Math.max(...v) : null;
}

function metricCells(values, best, overrides = {}) {
  return METRICS.map((m) => {
    const v = values[m.key];
    const over = m.key in overrides;
    return el('td', { class: `num${v != null && v === best[m.key] ? ' best' : ''}` },
      el('span', { text: fmt(v, m), class: over ? 'overridden' : null, title: over ? 'Corrected by the maintainer' : null }));
  });
}

const metricHeaders = (sortable) =>
  METRICS.map((m) => el('th', { class: 'num', title: m.hint, 'data-sort': sortable ? m.key : null }, `${m.label} `, el('span', { class: 'sub', text: m.unit })));

function cardCell(e, known) {
  return el('td', {}, label(e),
    known ? null : el('span', { class: 'badge', title: 'The retail name of this CID is not in data/cards.json yet', text: 'name from CID' }),
    el('span', { class: 'sub', text: cidText(e.parsed) }),
    e.parsed?.dataErrors ? el('span', { class: 'flag', text: 'data errors' }) : null);
}

function renderCards() {
  const groups = [...state.groups].sort((a, b) => (b.values.seqRead ?? 0) - (a.values.seqRead ?? 0));
  const best = Object.fromEntries(METRICS.map((m) => [m.key, bestOf(groups.map((g) => g.values), m.key)]));
  const head = el('thead', {}, el('tr', {},
    el('th', { text: 'Card' }), el('th', { text: 'emuMMC version' }), el('th', { text: 'CPU / RAM MHz' }),
    el('th', { text: 'Consoles' }), el('th', { class: 'num', text: 'Results' }), metricHeaders(false)));
  const body = el('tbody');
  for (const g of groups) {
    body.append(el('tr', {},
      cardCell(g.entries[0], g.known),
      el('td', {}, swatch(g.mode), g.driver),
      el('td', {}, clocksText(g.clocks), el('span', { class: 'sub' }, clocksBadge(g.clocks))),
      el('td', { text: g.consoles }),
      el('td', { class: 'num', text: String(g.entries.length) }),
      metricCells(g.values, best)));
  }
  $('cards-table').replaceChildren(head, body);
}

const padNums = (s) => String(s || '').replace(/\d+/g, (d) => d.padStart(5, '0'));
function sortValue(e, key) {
  const p = e.parsed || {};
  switch (key) {
    case 'name': return e.name.toLowerCase();
    case 'card': return label(e).toLowerCase();
    case 'date': return e.submitted || '';
    case 'console': return consoleShort(entryConsole(e));
    case 'driver': return padNums(entryDriver(e).toLowerCase());
    case 'clocks': { const c = entryClocks(e); return c ? c.cpu * 10000 + c.ram : -1; }
    case 'hos': return padNums(p.hos);
    case 'sdbench': return padNums(entrySdbench(e));
    default: return entryValues(e)[key] ?? -Infinity;
  }
}

function renderEntries() {
  const { key, dir } = state.sort;
  const list = [...state.entries].sort((a, b) => {
    const x = sortValue(a, key), y = sortValue(b, key);
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  });
  const best = Object.fromEntries(METRICS.map((m) => [m.key, bestOf(list.map(entryValues), m.key)]));
  const headers = [
    el('th', { 'data-sort': 'name', text: 'Name' }),
    el('th', { 'data-sort': 'card', text: 'Card' }),
    el('th', { 'data-sort': 'console', text: 'Console' }),
    el('th', { 'data-sort': 'clocks', text: 'CPU / RAM MHz' }),
    el('th', { 'data-sort': 'driver', text: 'emuMMC version' }),
    el('th', { 'data-sort': 'hos', text: 'HOS · Atmosphère' }),
    el('th', { 'data-sort': 'sdbench', text: 'SDBench' }),
    ...metricHeaders(true),
    el('th', { 'data-sort': 'date', text: 'Date' }),
    el('th', { text: 'Log' }),
  ];
  for (const th of headers) if (th.dataset.sort === key) th.append(el('span', { class: 'arrow', text: dir < 0 ? '▼' : '▲' }));
  const head = el('thead', {}, el('tr', {}, headers));
  head.addEventListener('click', (ev) => {
    const th = ev.target.closest('th[data-sort]');
    if (!th) return;
    const k = th.dataset.sort;
    state.sort = { key: k, dir: state.sort.key === k ? -state.sort.dir : ['name', 'card', 'console'].includes(k) ? 1 : -1 };
    renderEntries();
  });
  const body = el('tbody');
  for (const e of list) {
    const p = e.parsed || {};
    const c = entryClocks(e);
    const nameCell = el('td', {}, e.name);
    if (e.notes) nameCell.append(el('span', { class: 'sub', text: e.notes.length > 60 ? e.notes.slice(0, 57) + '…' : e.notes, title: e.notes }));
    const fromLog = p.checked
      ? el('span', { class: 'badge good', title: 'Log check matches: read unedited from SDBench', text: '✓ verified log' })
      : el('span', { class: 'badge', title: `Log from SDBench ${p.sdbench ?? '?'}, same tests as the current version. Console, emuMMC version and clocks were set by the maintainer.`, text: 'set by maintainer' });
    body.append(el('tr', {},
      nameCell,
      cardCell(e, cardKnown(e, state.cards)),
      el('td', { text: consoleShort(entryConsole(e)) }),
      el('td', {}, clocksText(c), el('span', { class: 'sub' }, clocksBadge(c))),
      el('td', {}, swatch(entryMode(e)), driverLabel(e), p.storage ? el('span', { class: 'sub', text: p.storage }) : null),
      el('td', {}, `HOS ${p.hos ?? '?'}`, el('span', { class: 'sub', text: p.atmosphere ? `Atmosphère ${p.atmosphere}` : '' })),
      el('td', {}, entrySdbench(e) || '?', el('span', { class: 'sub' }, fromLog),
        p.launchedFrom ? el('span', { class: 'sub', text: p.launchedFrom }) : null,
        p.runs > 1 ? el('span', { class: 'sub', text: `median of ${p.runs} runs` }) : null),
      metricCells(entryValues(e), best, e.overrides || {}),
      el('td', { text: e.submitted || '' }),
      el('td', {},
        e.log ? el('a', { href: e.log, text: 'log' }) : null,
        e.issue ? [' · ', el('a', { href: `https://github.com/${REPO}/issues/${Number(e.issue)}`, text: `#${Number(e.issue)}` })] : null)));
  }
  $('entries-table').replaceChildren(head, body);
}

// ---- log check -------------------------------------------------------------

function renderCheck(text) {
  const out = $('check-output');
  if (!text.trim()) { out.replaceChildren(); return; }
  const r = parseLog(text, { strict: true });
  const runList = el('ul', { class: 'runs' }, (r.runs || []).map((run) =>
    el('li', { class: run.used ? 'ok' : 'error' },
      `${run.date} · SDBench ${run.sdbench}: `,
      run.used ? 'valid, used' : run.rejected || 'valid, but a different setup from the newest run, so not used')));
  if (!r.ok) {
    out.replaceChildren(el('p', { class: 'error', text: '✗ This log would be rejected.' }), runList,
      el('p', { class: 'hint', text: `Run SDBench ${MIN_SDBENCH} or newer until it prints "Done." and "Log check", then copy the whole /bench/sdbench.log without changing it.` }));
    return;
  }
  const p = r.result;
  const fake = { parsed: p };
  const rows = [
    ['Card', `${label(fake)}${cardKnown(fake, state.cards) ? '' : ' (retail name not known yet; the maintainer adds it)'}`],
    ['CID', `${cidText(p)} · rev ${p.card?.rev ?? '?'} · ${p.sizeGB} GB`],
    ['Console', p.console || '?'],
    ['Clocks', p.clocks ? `CPU ${p.clocks.cpu} / GPU ${p.clocks.gpu} / RAM ${p.clocks.ram} MHz: ${CLOCK_LABELS[clockClass(p.clocks)]}${clockClass(p.clocks) === 'recommended' ? '' : ` (recommended: CPU ${RECOMMENDED_CLOCKS.cpu} / RAM ${RECOMMENDED_CLOCKS.ram})`}` : '?'],
    ['emuMMC', `${p.driver || '?'} · ${p.storage || '?'} · FS speed mode ${p.speedMode}`],
    ['Firmware', `HOS ${p.hos} · Atmosphère ${p.atmosphere || '?'}`],
    ['SDBench', `${p.sdbench} · ${p.launchedFrom || '?'} · ${p.runs} valid run${p.runs > 1 ? 's (median)' : ''}`],
  ];
  out.replaceChildren(
    el('p', { class: 'ok', text: '✓ Valid log. This is what would be added:' }),
    el('table', { class: 'facts' }, el('tbody', {}, rows.map(([k, v]) => el('tr', {}, el('th', { text: k }), el('td', { text: v }))))),
    p.dataErrors ? el('p', { class: 'flag', text: 'This log reports data errors.' }) : null,
    el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, metricHeaders(false))), el('tbody', {}, el('tr', {}, metricCells(p.values, {}))))),
    runList,
    el('p', { class: 'hint' }, 'Looks right? ', el('a', { href: SUBMIT, text: 'Submit it' }), ' with just your name.'),
  );
}

// ---- go --------------------------------------------------------------------

function render() {
  renderChart();
  renderCards();
  renderEntries();
}

setupTheme();
setupControls();
load();
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(renderChart, 120); });
