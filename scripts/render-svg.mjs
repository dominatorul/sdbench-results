// Renders summary-dark.svg and summary-light.svg: the per-card table as an
// image, for READMEs that can't run the page's script. Run after every change
// to data/ (the workflows do).
import fs from 'node:fs';
import { loadCards, loadResults } from './common.mjs';
import {
  entryValues, cardLabel, groupKey, entryConsole, entryDriver, entryClocks, entryMode, driverLabel,
  clockClass, CLOCK_LABELS,
} from '../lib/sdbench.js';

const cards = loadCards();
const entries = loadResults().filter((e) => !e.hidden && e.values);

// ---- best result per card ----
// One row per card model and size: the result with the highest sequential
// read, whatever its emuMMC version or clocks.
const cardId = (e) => {
  const p = e.parsed || {};
  const id = e.group || (p.card ? `${p.card.mid}-${p.card.pnm}` : cardLabel(e, cards).toLowerCase());
  return `${id}|${p.capacity || ''}`;
};
const best = new Map();
const counts = new Map();
for (const e of entries) {
  const k = cardId(e);
  counts.set(k, (counts.get(k) || 0) + 1);
  const cur = best.get(k);
  if (!cur || (entryValues(e).seqRead ?? 0) > (entryValues(cur).seqRead ?? 0)) best.set(k, e);
}
const groups = [...best.entries()].map(([k, e]) => {
  const c = entryClocks(e);
  return {
    card: cardLabel(e, cards),
    sub: `${e.name} · ${entryConsole(e).replace(/^Switch /, '').replace(/ \(.*\)$/, '') || '?'} · HOS ${e.parsed?.hos ?? '?'}`,
    driver: driverLabel(e).replace(/^emuMMC-DDR200 /, 'DDR200 ').replace(/^emummc-overclocking /, ''),
    mode: entryMode(e),
    clocks: c ? `${c.cpu} / ${c.ram}` : '–',
    clockClass: clockClass(c),
    count: counts.get(k),
    values: entryValues(e),
  };
}).sort((a, b) => (b.values.seqRead ?? 0) - (a.values.seqRead ?? 0));

const THEMES = {
  dark: { bg: '#0d1117', panel: '#161b22', border: '#30363d', text: '#e6edf3', muted: '#8b949e', grid: '#21262d', ddr: '#338ced', sdr: '#2fb380', stock: '#e76624', good: '#338ced', warn: '#e76624' },
  light: { bg: '#ffffff', panel: '#f6f8fa', border: '#d0d7de', text: '#1f2328', muted: '#59636e', grid: '#eaeef2', ddr: '#257de0', sdr: '#168a5f', stock: '#f47230', good: '#257de0', warn: '#f47230' },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (v, digits) => (v == null ? '–' : v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
const fmt = (v) => (v == null ? '–' : num(v, v >= 100 ? 1 : 2));

function render(t) {
  const W = 960, rowH = 44, headH = 92, pad = 20;
  const cols = [
    { x: pad, w: 250, title: 'Card' },
    { x: 270, w: 210, title: 'Seq read MB/s' },
    { x: 490, w: 80, title: 'Seq write', right: true },
    { x: 580, w: 80, title: 'Overwrite', right: true },
    { x: 670, w: 80, title: 'Rand 4K IOPS', right: true },
    { x: 760, w: 180, title: 'emuMMC · clocks' },
  ];
  const H = headH + Math.max(groups.length, 1) * rowH + 36;
  const maxRead = Math.max(1, ...groups.map((g) => g.values.seqRead ?? 0));
  const barMax = Math.ceil(maxRead / 50) * 50;
  const updated = new Date().toISOString().slice(0, 10);
  const font = `font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif"`;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" ${font} role="img" aria-label="SDBench results per card">`);
  out.push(`<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="${t.bg}" stroke="${t.border}"/>`);
  out.push(`<text x="${pad}" y="32" font-size="17" font-weight="600" fill="${t.text}">SDBench results</text>`);
  out.push(`<text x="${pad}" y="52" font-size="12" fill="${t.muted}">Best result per card · ${groups.length} card${groups.length === 1 ? '' : 's'}, ${entries.length} result${entries.length === 1 ? '' : 's'} · CPU / RAM MHz, recommended 1785 / 1600 · MB/s = 10^6 B/s</text>`);
  out.push(`<rect x="0" y="${headH - 24}" width="${W}" height="24" fill="${t.panel}"/>`);
  for (const c of cols) {
    out.push(`<text x="${c.right ? c.x + c.w : c.x}" y="${headH - 8}" font-size="11.5" font-weight="600" fill="${t.muted}"${c.right ? ' text-anchor="end"' : ''}>${esc(c.title)}</text>`);
  }
  groups.forEach((g, i) => {
    const y = headH + i * rowH;
    if (i) out.push(`<line x1="${pad}" x2="${W - pad}" y1="${y}" y2="${y}" stroke="${t.grid}"/>`);
    const color = t[g.mode] ?? t.stock;
    out.push(`<text x="${cols[0].x}" y="${y + 19}" font-size="13.5" font-weight="600" fill="${t.text}">${esc(g.card)}</text>`);
    out.push(`<text x="${cols[0].x}" y="${y + 35}" font-size="11.5" fill="${t.muted}">${esc(g.sub)}</text>`);
    const bw = Math.max(2, ((g.values.seqRead ?? 0) / barMax) * (cols[1].w - 52));
    out.push(`<rect x="${cols[1].x}" y="${y + 15}" width="${bw.toFixed(1)}" height="14" rx="3" fill="${color}"/>`);
    out.push(`<text x="${cols[1].x + bw + 6}" y="${y + 26.5}" font-size="13" font-weight="600" fill="${t.text}">${fmt(g.values.seqRead)}</text>`);
    out.push(`<text x="${cols[2].x + cols[2].w}" y="${y + 26.5}" font-size="13" fill="${t.text}" text-anchor="end">${fmt(g.values.seqWrite)}</text>`);
    out.push(`<text x="${cols[3].x + cols[3].w}" y="${y + 26.5}" font-size="13" fill="${t.text}" text-anchor="end">${fmt(g.values.overwrite)}</text>`);
    out.push(`<text x="${cols[4].x + cols[4].w}" y="${y + 26.5}" font-size="13" fill="${t.text}" text-anchor="end">${num(g.values.rand4kIops, 0)}</text>`);
    out.push(`<rect x="${cols[5].x}" y="${y + 9}" width="8" height="8" rx="2" fill="${color}"/>`);
    out.push(`<text x="${cols[5].x + 13}" y="${y + 17.5}" font-size="12.5" fill="${t.text}">${esc(g.driver)}</text>`);
    const cc = g.clockClass;
    const tag = CLOCK_LABELS[cc];
    out.push(`<text x="${cols[5].x}" y="${y + 35}" font-size="11.5" fill="${t.muted}">${esc(g.clocks)}${cc === 'unknown' ? '' : ` · `}<tspan fill="${cc === 'recommended' ? t.good : cc === 'stock' ? t.warn : t.muted}" font-weight="600">${cc === 'unknown' ? '' : esc(tag)}</tspan></text>`);
  });
  if (!groups.length) out.push(`<text x="${pad}" y="${headH + 26}" font-size="13" fill="${t.muted}">No results yet.</text>`);
  out.push(`<text x="${pad}" y="${H - 14}" font-size="11.5" fill="${t.muted}">dominatorul.github.io/sdbench-results · updated ${updated}</text>`);
  out.push('</svg>');
  return out.join('\n') + '\n';
}

// Keep the file unchanged (and the date) when nothing but the date would change.
for (const [name, theme] of Object.entries(THEMES)) {
  const path = `summary-${name}.svg`;
  const next = render(theme);
  const strip = (s) => s.replace(/updated \d{4}-\d{2}-\d{2}/, '');
  const prev = fs.existsSync(path) ? fs.readFileSync(path, 'utf8') : '';
  if (strip(prev) !== strip(next)) fs.writeFileSync(path, next);
}
console.log(`summary SVGs: ${groups.length} cards`);
