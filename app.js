import { METRICS, median, parseLog, entryValues, cardLabel, groupKey, driverLabel } from './lib/sdbench.js';

const REPO = 'dominatorul/sdbench-results';
const $ = (id) => document.getElementById(id);
const state = { metric: 'seqRead', view: 'cards', version: '', sort: { key: 'seqRead', dir: -1 }, all: [], entries: [], groups: [] };

// ---- helpers ---------------------------------------------------------------

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) node.append(c);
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
const seriesColor = (stock) => (stock ? 'var(--series-2)' : 'var(--series-1)');
const consoleShort = (c) => (c ? c.replace(/^Switch /, '').replace(/ \(.*$/, '') : '–');
const driverShort = (stock) => (stock ? 'Stock' : 'DDR200');
const cidText = (p) => (p?.card ? `${p.card.vendor} (${p.card.mid}) ${p.card.pnm} · made ${p.card.made}` : 'no CID');

// ---- data ------------------------------------------------------------------

function buildGroups(entries) {
  const map = new Map();
  for (const e of entries) {
    const k = groupKey(e);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(e);
  }
  return [...map.values()].map((list) => {
    const named = list.find((e) => e.cardName);
    const counts = new Map();
    for (const e of list) counts.set(cardLabel(e), (counts.get(cardLabel(e)) || 0) + 1);
    const label = named ? named.cardName : [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const values = {};
    for (const m of METRICS) values[m.key] = median(list.map((e) => entryValues(e)[m.key]));
    return {
      label,
      stock: !!list[0].stock,
      driver: driverLabel(list[0]),
      sdbench: [...new Set(list.map((e) => e.parsed?.sdbench).filter(Boolean))].sort().join(', '),
      entries: list,
      parsed: list[0].parsed,
      values,
      dataErrors: list.some((e) => e.parsed?.dataErrors),
    };
  });
}

async function load() {
  try {
    const res = await fetch('data/results.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const all = await res.json();
    state.all = all.filter((e) => !e.hidden && e.values);
    fillVersions();
    applyFilter();
    $('status').textContent = '';
    $('status').className = 'status';
    render();
  } catch (err) {
    $('status').textContent = `Could not load results: ${err.message}`;
    $('status').className = 'status error';
  }
}

function applyFilter() {
  state.entries = state.version ? state.all.filter((e) => driverLabel(e) === state.version) : state.all;
  state.groups = buildGroups(state.entries);
}

// Newest version first: "v1.0.10" sorts after "v1.0.9".
const versionCmp = (a, b) => b.localeCompare(a, 'en', { numeric: true });

function fillVersions() {
  const select = $('version-filter');
  const versions = [...new Set(state.all.map(driverLabel))].sort(versionCmp);
  select.replaceChildren(el('option', { value: '', text: 'All emuMMC versions' }), ...versions.map((v) => el('option', { value: v, text: v })));
  select.value = versions.includes(state.version) ? state.version : '';
  state.version = select.value;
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
  for (const a of document.querySelectorAll('#submit-link, .submit-link')) a.href = `https://github.com/${REPO}/issues/new?template=submit.yml`;

  $('version-filter').addEventListener('change', (ev) => {
    state.version = ev.target.value;
    applyFilter();
    render();
  });

  const input = $('check-input');
  input.addEventListener('input', () => renderCheck(input.value));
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
  $('metric-hint').textContent = `${m.label} (${m.unit}): ${m.hint}.${state.view === 'cards' ? ' Median per card.' : ''}`;
  const rows = (state.view === 'cards'
    ? state.groups.map((g) => ({ label: g.label, sub: `${g.driver} · ${g.entries.length} result${g.entries.length > 1 ? 's' : ''}`, stock: g.stock, value: g.values[m.key], tip: g }))
    : state.entries.map((e) => ({ label: cardLabel(e), sub: `${e.name} · ${driverLabel(e)} · SDBench ${e.parsed?.sdbench ?? '?'}`, stock: !!e.stock, value: entryValues(e)[m.key], tip: e })))
    .filter((r) => r.value != null)
    .sort((a, b) => b.value - a.value);

  const hasStock = rows.some((r) => r.stock), hasDdr = rows.some((r) => !r.stock);
  const legend = $('legend');
  legend.replaceChildren();
  if (hasStock && hasDdr) {
    for (const stock of [false, true]) {
      const i = el('i'); i.style.background = seriesColor(stock);
      legend.append(el('span', {}, i, stock ? 'Stock emuMMC / sysMMC' : 'emuMMC-DDR200'));
    }
  }

  const chart = $('chart');
  const width = Math.max(320, chart.clientWidth || 900);
  const narrow = width < 600;
  const labelW = narrow ? 0 : Math.min(260, width * 0.32);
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
  if (!rows.length) root.append(svg('text', { class: 'empty', x: plotX + 8, y: top + 22 }, 'No results for this test yet.'));

  rows.forEach((r, i) => {
    const y0 = top + i * rowH;
    const by = narrow ? y0 + 26 : y0 + (rowH - barH) / 2;
    const g = svg('g', { class: 'row', tabindex: 0, 'aria-label': `${r.label}, ${r.sub}: ${fmt(r.value, m)} ${m.unit}` });
    g.append(svg('rect', { class: 'hit', x: 0, y: y0, width, height: rowH }));
    if (narrow) {
      g.append(svg('text', { class: 'label', x: 0, y: y0 + 13 }, r.label + (state.view === 'entries' ? ` · ${r.tip.name}` : '')));
    } else {
      g.append(svg('text', { class: 'label', x: labelW - 12, y: y0 + rowH / 2 - 2, 'text-anchor': 'end' }, r.label));
      g.append(svg('text', { class: 'sub', x: labelW - 12, y: y0 + rowH / 2 + 12, 'text-anchor': 'end' }, r.sub));
    }
    const w = Math.max(2, x(r.value) - plotX);
    // Rounded at the data end only, square at the baseline.
    const rad = Math.min(4, w / 2);
    g.append(svg('path', {
      class: 'bar',
      fill: seriesColor(r.stock),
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
    lines.push(el('div', { class: 'muted', text: `${src.driver} · SDBench ${src.sdbench}` }));
    lines.push(el('div', { class: 'muted', text: src.entries.map((e) => `${e.name} ${fmt(entryValues(e)[m.key], m)}`).join(' · ') }));
  } else {
    lines.push(el('div', { text: `${m.label}: ${fmt(r.value, m)} ${m.unit}` }));
    lines.push(el('div', { class: 'muted', text: `${src.name} · ${src.console || 'console not given'} · ${driverLabel(src)} · SDBench ${src.parsed?.sdbench ?? '?'} · HOS ${src.parsed?.hos ?? '?'}` }));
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
    const td = el('td', { class: `num${v != null && v === best[m.key] ? ' best' : ''}` });
    const span = el('span', { text: fmt(v, m), class: m.key in overrides ? 'overridden' : null, title: m.key in overrides ? 'Corrected by the maintainer' : null });
    td.append(span);
    return td;
  });
}

function metricHeaders(sortable) {
  return METRICS.map((m) => {
    const th = el('th', { class: 'num', title: m.hint, 'data-sort': sortable ? m.key : null }, `${m.label} `, el('span', { class: 'sub', text: m.unit }));
    return th;
  });
}

function renderCards() {
  const table = $('cards-table');
  const groups = [...state.groups].sort((a, b) => (b.values.seqRead ?? 0) - (a.values.seqRead ?? 0));
  const best = Object.fromEntries(METRICS.map((m) => [m.key, bestOf(groups.map((g) => g.values), m.key)]));
  const head = el('thead', {}, el('tr', {}, el('th', { text: 'Card' }), el('th', { text: 'emuMMC version' }), el('th', { text: 'SDBench' }), el('th', { class: 'num', text: 'Results' }), metricHeaders(false)));
  const body = el('tbody');
  for (const g of groups) {
    const sw = el('span', { class: 'swatch' }); sw.style.background = seriesColor(g.stock);
    body.append(el('tr', {},
      el('td', {}, g.label, el('span', { class: 'sub', text: `${cidText(g.parsed)} · ${g.parsed?.sizeGB ?? '?'} GB` }), g.dataErrors ? el('span', { class: 'flag', text: 'data errors' }) : null),
      el('td', {}, sw, g.driver),
      el('td', { text: g.sdbench }),
      el('td', { class: 'num', text: String(g.entries.length) }),
      metricCells(g.values, best)));
  }
  table.replaceChildren(head, body);
}

function sortValue(e, key) {
  if (key === 'name') return e.name.toLowerCase();
  if (key === 'card') return cardLabel(e).toLowerCase();
  if (key === 'date') return e.submitted || '';
  if (key === 'console') return consoleShort(e.console);
  if (key === 'driver') return driverLabel(e).toLowerCase();
  if (key === 'sdbench' || key === 'hos') return (e.parsed?.[key] || '').replace(/\d+/g, (d) => d.padStart(4, '0'));
  return entryValues(e)[key] ?? -Infinity;
}

function renderEntries() {
  const table = $('entries-table');
  const { key, dir } = state.sort;
  const list = [...state.entries].sort((a, b) => {
    const x = sortValue(a, key), y = sortValue(b, key);
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  });
  const best = Object.fromEntries(METRICS.map((m) => [m.key, bestOf(list.map(entryValues), m.key)]));
  const headers = [
    el('th', { 'data-sort': 'name', text: 'Name' }),
    el('th', { 'data-sort': 'card', text: 'Card' }),
    el('th', { 'data-sort': 'driver', text: 'emuMMC version' }),
    el('th', { 'data-sort': 'console', text: 'Console' }),
    el('th', { 'data-sort': 'sdbench', text: 'SDBench' }),
    el('th', { 'data-sort': 'hos', text: 'HOS' }),
    ...metricHeaders(true),
    el('th', { 'data-sort': 'date', text: 'Date' }),
    el('th', { text: 'Log' }),
  ];
  for (const th of headers) {
    if (th.dataset.sort === key) th.append(el('span', { class: 'arrow', text: dir < 0 ? '▼' : '▲' }));
  }
  const head = el('thead', {}, el('tr', {}, headers));
  head.addEventListener('click', (ev) => {
    const th = ev.target.closest('th[data-sort]');
    if (!th) return;
    const k = th.dataset.sort;
    state.sort = { key: k, dir: state.sort.key === k ? -state.sort.dir : ['name', 'card'].includes(k) ? 1 : -1 };
    renderEntries();
  });
  const body = el('tbody');
  for (const e of list) {
    const p = e.parsed || {};
    const sw = el('span', { class: 'swatch' }); sw.style.background = seriesColor(e.stock);
    const runs = p.runs > 1 ? ` · median of ${p.runs} runs` : '';
    const nameCell = el('td', {}, e.name);
    if (e.notes) nameCell.append(el('span', { class: 'sub', text: e.notes.length > 60 ? e.notes.slice(0, 57) + '…' : e.notes, title: e.notes }));
    body.append(el('tr', {},
      nameCell,
      el('td', {}, cardLabel(e), el('span', { class: 'sub', text: cidText(p) }), p.dataErrors ? el('span', { class: 'flag', text: 'data errors' }) : null),
      el('td', {}, sw, driverLabel(e), runs ? el('span', { class: 'sub', text: runs.slice(3) }) : null),
      el('td', { text: consoleShort(e.console) }),
      el('td', { text: p.sdbench ?? '?' }),
      el('td', { text: p.hos ?? '?' }),
      metricCells(entryValues(e), best, e.overrides || {}),
      el('td', { text: e.submitted || '' }),
      el('td', {},
        e.log ? el('a', { href: e.log, text: 'log' }) : null,
        e.issue ? [' · ', el('a', { href: `https://github.com/${REPO}/issues/${Number(e.issue)}`, text: `#${Number(e.issue)}` })] : null)));
  }
  table.replaceChildren(head, body);
}

// ---- log check -------------------------------------------------------------

function renderCheck(text) {
  const out = $('check-output');
  if (!text.trim()) { out.replaceChildren(); return; }
  const r = parseLog(text);
  if (!r.ok) { out.replaceChildren(el('p', { class: 'error', text: r.error })); return; }
  const p = r.result;
  const head = el('thead', {}, el('tr', {}, metricHeaders(false)));
  const body = el('tbody', {}, el('tr', {}, metricCells(p.values, {})));
  out.replaceChildren(
    el('p', { text: `Card from CID: ${cidText(p)}, ${p.sizeGB ?? '?'} GB · HOS ${p.hos} · SDBench ${p.sdbench} · ${p.runs} complete run${p.runs > 1 ? 's (median)' : ''}` }),
    p.dataErrors ? el('p', { class: 'flag', text: 'This log reports data errors.' }) : null,
    el('div', { class: 'table-wrap' }, el('table', {}, head, body)),
    el('p', { class: 'hint' }, 'Looks right? ', el('a', { href: `https://github.com/${REPO}/issues/new?template=submit.yml`, text: 'Submit it' }), '.'),
  );
}

// ---- go --------------------------------------------------------------------

function render() {
  renderChart();
  renderCards();
  renderEntries();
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

setupTheme();
setupControls();
load();
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(renderChart, 120); });
