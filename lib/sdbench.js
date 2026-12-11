// SDBench log reader and validator, shared by the page (browser) and the
// GitHub Action (Node).
//
// SDBench 1.2.3 and newer log everything a result needs: the card's CID,
// console model, CPU/GPU/RAM clocks, Atmosphere version, emuMMC or sysMMC,
// the emuMMC build, how SDBench was launched, and a "Log check" code over the
// run's text. The validator recomputes that code and checks that the numbers
// agree with each other the way SDBench computes them.
//
// For each valid run the highest result of each test is taken (the best
// block size). When a log holds several valid runs with the same setup, each
// value is the median of those per-run values.

export const MIN_SDBENCH = '1.2.3';
export const RECOMMENDED_CLOCKS = { cpu: 1785, ram: 1600 };

// Maker names for the CID's MID byte, as Hekate's Nyx shows them.
export function cardVendor(mid, oem) {
  switch (mid) {
    case 0x00: return 'Fake';
    case 0x01: return 'Panasonic';
    case 0x02: return 'Toshiba';
    case 0x03: return oem === 'DW' ? 'Western Digital' : 'SanDisk';
    case 0x06: return 'Ritek';
    case 0x09: return 'ATP';
    case 0x13: return 'Kingmax';
    case 0x19: return 'Dynacard';
    case 0x1A: return 'Power Quotient';
    case 0x1B: return 'Samsung';
    case 0x1D: return 'AData';
    case 0x22: return 'Kowin';
    case 0x27: return 'Phison';
    case 0x28: return 'Barun Electronics';
    case 0x31: return 'Silicon Power';
    case 0x41: return 'Kingston';
    case 0x51: return 'STEC';
    case 0x5D: return 'SwissBit';
    case 0x61: return 'Netlist';
    case 0x63: return 'Cactus';
    case 0x73: return 'Bongiovi';
    case 0x74: return 'Jiaelec';
    case 0x76: return 'Patriot';
    case 0x82: return 'Jiang Tay';
    case 0x83: return 'Netcom';
    case 0x84: return 'Strontium';
    case 0x9C: return oem === 'OS' ? 'Sony' : 'Barun Electronics';
    case 0x9F: return 'Taishin';
    case 0xAD: return 'Longsys';
    default: return 'Unknown';
  }
}

const printable = (b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '?');

// Horizon returns the CID without its CRC byte, least significant byte first:
// byte 14 is the MID and byte 0 holds the low bits of the manufacture date.
export function decodeCid(hex) {
  if (!/^[0-9A-Fa-f]{32}$/.test(hex || '')) return null;
  const b = [];
  for (let i = 0; i < 16; i++) b.push(parseInt(hex.substr(i * 2, 2), 16));
  const mid = b[14];
  const oem = printable(b[13]) + printable(b[12]);
  let pnm = '';
  for (let i = 0; i < 5; i++) pnm += printable(b[11 - i]);
  const year = 2000 + (((b[1] & 0xf) << 4) | (b[0] >> 4));
  const month = b[0] & 0xf;
  return {
    vendor: cardVendor(mid, oem),
    mid: mid.toString(16).toUpperCase().padStart(2, '0'),
    pnm,
    oem,
    rev: `${(b[6] >> 4).toString(16).toUpperCase()}.${(b[6] & 0xf).toString(16).toUpperCase()}`,
    made: `${String(month).padStart(2, '0')}/${year}`,
  };
}

// The size printed on the card, from the user area SDBench reports.
const CAPACITIES = [8, 16, 32, 64, 128, 200, 256, 400, 512, 1000, 1500, 2000];
export function capacityLabel(sizeGB) {
  if (!sizeGB) return '';
  let best = CAPACITIES[0];
  for (const c of CAPACITIES) if (c <= sizeGB * 1.03) best = c;
  return best >= 1000 ? `${best / 1000} TB` : `${best} GB`;
}

// Key into data/cards.json, which maps a card's CID to its retail name.
export const cardKey = (card) => (card ? `${card.mid}-${card.oem}-${card.pnm}` : '');

export const METRICS = [
  { key: 'seqRead', label: 'Seq read', unit: 'MB/s', hint: 'Best sequential read block size (each is a median of 3)' },
  { key: 'sustained', label: 'Sustained read', unit: 'MB/s', hint: 'Median of the 4 × 512 MiB passes' },
  { key: 'rand4kIops', label: 'Rand 4K read', unit: 'IOPS', hint: 'Random 4 KiB reads, queue depth 1', digits: 0 },
  { key: 'seqWrite', label: 'Seq write', unit: 'MB/s', hint: 'Best write-to-new-file block size' },
  { key: 'overwrite', label: 'Overwrite', unit: 'MB/s', hint: 'Best overwrite-in-place block size' },
  { key: 'write4k', label: '4K write', unit: 'MB/s', hint: 'Write to a new file, 4 KiB blocks' },
  { key: 'overwrite4k', label: '4K overwrite', unit: 'MB/s', hint: 'Overwrite in place, 4 KiB blocks' },
];

export function median(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// emummc.kipm releases SDBench 1.2.3 can't name (it logs
// "unknown emummc.kipm, SHA-256 <first 16 hex digits>"), by that hash prefix.
// SDBench 1.2.4 and newer log the name itself. Add each release's builds here:
//   unzip -p <zip> bootloader/sys/emummc.kipm | sha256sum | cut -c1-16
export const KNOWN_KIPS = {
  '8a03f8856706f56e': 'emummc-overclocking v1.0.3 DDR166',
  '4a008b03a61481fe': 'emummc-overclocking v1.0.3 DDR200',
  '1350dc287fdef46b': 'emummc-overclocking v1.0.3 DDR250',
  '79db2175f3502abd': 'emummc-overclocking v1.0.3 SDR142',
  '7def3e82462ef80d': 'emummc-overclocking v1.0.3 SDR166',
  'f11d81c41369b2e9': 'emummc-overclocking v1.0.3 SDR204',
  '0fd8b9fc701da47f': 'emummc-overclocking v1.0.3 SDR250',
  '908153075607fcf0': 'emummc-overclocking v1.0.4 DDR166',
  'e1606ae7164318a6': 'emummc-overclocking v1.0.4 DDR200',
  '1980d05d22c2d2af': 'emummc-overclocking v1.0.4 DDR250',
  'ae39b6c323405352': 'emummc-overclocking v1.0.4 SDR142',
  '134d67e2d8b9638c': 'emummc-overclocking v1.0.4 SDR166',
  '460b799a40161f57': 'emummc-overclocking v1.0.4 SDR204',
  'db7318ad74b11069': 'emummc-overclocking v1.0.4 SDR250',
};
export function nameDriver(d) {
  const sha = d && /^unknown emummc\.kipm, SHA-256 ([0-9a-f]{16})\b/i.exec(d);
  return (sha && KNOWN_KIPS[sha[1].toLowerCase()]) || d;
}

// Compares dotted versions: -1, 0 or 1.
export function compareVersions(a, b) {
  const pa = String(a).split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0) ? -1 : 1;
  }
  return 0;
}

// The same FNV-1a as SDBench's LogCheck(): every non-empty line with
// trailing spaces removed, followed by a newline.
export function logCheck(text) {
  let h = 0x811c9dc5;
  const enc = new TextEncoder();
  for (const raw of text.split('\n')) {
    const line = raw.replace(/[ \t\r]+$/, '');
    if (!line) continue;
    for (const byte of enc.encode(line + '\n')) {
      h ^= byte;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h.toString(16).toUpperCase().padStart(8, '0');
}

const SEQ_SIZES = [8192, 4096, 2048, 1024, 512, 256, 128, 64, 16, 4];
const WRITE_SIZES = [8192, 1024, 512, 64, 4];
const RAND_SIZES = [4, 64, 512];
const blockKiB = (n, unit) => Number(n) * (unit === 'MiB' ? 1024 : 1);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

function parseRun(text) {
  const run = { problems: [] };
  const bad = (msg) => run.problems.push(msg);
  const head = text.match(/^=== SDBench (\S+) \| (.+?) \| HOS (\S+) ===/);
  run.sdbench = head[1];
  run.date = head[2];
  run.hos = head[3];
  run.dev = /-dev$/.test(run.sdbench);
  run.complete = /^Done\.[ \t]*$/m.test(text);

  const sd = text.match(/^SD ([\d.]+) GB, FS speed mode (-?\d+), CID ?([0-9A-Fa-f]{32})?/m);
  if (sd) {
    run.sizeGB = Number(sd[1]);
    run.speedMode = Number(sd[2]);
    run.cid = sd[3] ? sd[3].toUpperCase() : null;
  }
  run.card = run.cid ? decodeCid(run.cid) : null;
  run.capacity = capacityLabel(run.sizeGB);

  const line = (re) => text.match(re);
  run.console = line(/^Console: (.+?)\s*$/m)?.[1] ?? null;
  const clocks = line(/^Clocks: CPU (\d+) MHz, GPU (\d+) MHz, RAM (\d+) MHz/m);
  run.clocks = clocks ? { cpu: Number(clocks[1]), gpu: Number(clocks[2]), ram: Number(clocks[3]) } : null;
  const fw = line(/^Firmware: Atmosphere (\S+), (.+?)\s*$/m);
  run.atmosphere = fw ? fw[1] : null;
  run.storage = fw ? fw[2] : null;
  run.driver = nameDriver(line(/^emuMMC driver: (.+?)\s*$/m)?.[1] ?? null);
  run.launchedFrom = line(/^Launched from: (.+?)\s*$/m)?.[1] ?? null;

  // ---- numbers ----
  const rows = (re) =>
    [...text.matchAll(re)].map((m) => ({
      kib: blockKiB(m[1], m[2]),
      mbs: Number(m[3]),
      mib: m[4] != null ? Number(m[4]) : null,
      lo: m[5] != null ? Number(m[5]) : null,
      hi: m[6] != null ? Number(m[6]) : null,
    }));
  const seqRead = rows(/^Seq read\s+(\d+) (MiB|KiB)\s+([\d.]+) MB\/s\s+([\d.]+) MiB\/s\s+\(([\d.]+) - ([\d.]+)\)/gm);
  const seqWrite = rows(/^Seq write\s+(\d+) (MiB|KiB)\s+([\d.]+) MB\/s\s+([\d.]+) MiB\/s/gm);
  const overwrite = rows(/^Overwrite\s+(\d+) (MiB|KiB)\s+([\d.]+) MB\/s\s+([\d.]+) MiB\/s/gm);
  const rand = [...text.matchAll(/^Rand read\s+(\d+) (MiB|KiB)\s+([\d.]+) MB\/s\s+(\d+) IOPS\s+([\d.]+) ms avg/gm)].map((m) => ({
    kib: blockKiB(m[1], m[2]),
    mbs: Number(m[3]),
    iops: Number(m[4]),
    ms: Number(m[5]),
  }));
  const sus = text.match(/^Sustained read.*\n\s+([\d.\s]+?)\s*\n\s+min ([\d.]+)\s+max ([\d.]+) MB\/s/m);
  const passes = sus ? sus[1].trim().split(/\s+/).map(Number).filter(Number.isFinite) : [];
  const at = (list, kib) => list.find((r) => r.kib === kib) || null;
  const maxOf = (list) => (list.length ? Math.max(...list.map((r) => r.mbs)) : null);

  run.values = {
    seqRead: maxOf(seqRead),
    sustained: median(passes),
    rand4kIops: at(rand, 4)?.iops ?? null,
    seqWrite: maxOf(seqWrite),
    overwrite: maxOf(overwrite),
    write4k: at(seqWrite, 4)?.mbs ?? null,
    overwrite4k: at(overwrite, 4)?.mbs ?? null,
  };
  const check = text.match(/^Data check: ([\d.]+) MiB verified, (\d+) bad words/m);
  run.verifiedMiB = check ? Number(check[1]) : 0;
  run.badWords = check ? Number(check[2]) : 0;
  run.dataErrors = run.badWords > 0 || /DATA ERRORS|MISMATCH/.test(text);

  // ---- structure: every test SDBench runs, in full ----
  const sizes = (list) => list.map((r) => r.kib).join(',');
  if (!sd) bad('the "SD … GB, FS speed mode …, CID …" line is missing');
  else if (!run.cid) bad('the card CID is missing');
  if (sizes(seqRead) !== SEQ_SIZES.join(',')) bad('sequential read rows are missing or out of order');
  if (sizes(seqWrite) !== WRITE_SIZES.join(',')) bad('sequential write rows are missing or out of order');
  if (sizes(overwrite) !== WRITE_SIZES.join(',')) bad('overwrite rows are missing or out of order');
  if (sizes(rand) !== RAND_SIZES.join(',')) bad('random read rows are missing or out of order');
  if (passes.length !== 4) bad('the sustained read passes are missing');
  if (!check) bad('the "Data check" line is missing');
  if (!/^Verifying all 512 MiB of the test file\.\.\. OK$/m.test(text)) bad('the test file verify did not pass');

  // ---- numbers agree with how SDBench computes them ----
  for (const r of [...seqRead, ...seqWrite, ...overwrite]) {
    if (r.mib != null && !near(r.mib, r.mbs / 1.048576, 0.011)) bad(`MB/s and MiB/s disagree at ${r.kib} KiB`);
  }
  for (const r of seqRead) {
    if (!(r.mbs >= r.lo - 0.051 && r.mbs <= r.hi + 0.051)) bad(`a sequential read median is outside its range at ${r.kib} KiB`);
  }
  if (sus && passes.length) {
    if (!near(Math.min(...passes), Number(sus[2]), 0.051) || !near(Math.max(...passes), Number(sus[3]), 0.051)) bad('sustained min/max disagree with the passes');
  }
  for (const r of rand) {
    const fromIops = (r.iops * r.kib * 1024) / 1e6;
    if (!near(r.mbs, fromIops, (0.5 * r.kib * 1024) / 1e6 + 0.006)) bad(`random read MB/s and IOPS disagree at ${r.kib} KiB`);
    if (r.iops > 0 && !near(r.ms, 1000 / r.iops, 0.0006 + (1000 / r.iops) * (0.5 / r.iops))) bad(`random read latency and IOPS disagree at ${r.kib} KiB`);
  }

  // ---- log check ----
  const lc = text.match(/^Log check: ([0-9A-F]{8})\s*$/m);
  const doneAt = text.search(/^Done\.[ \t]*$/m);
  if (!lc) run.check = 'missing';
  else if (doneAt < 0) run.check = 'bad';
  else {
    const end = text.indexOf('\n', doneAt);
    run.check = logCheck(text.slice(0, end < 0 ? text.length : end + 1)) === lc[1] ? 'ok' : 'bad';
  }
  return run;
}

// Pulls the log out of an issue form answer or a pasted message.
export function cleanLog(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/^```[a-z]*\n?/gm, '')
    .trim();
}

// The setup a run was made with; runs are only combined when it matches.
const setupKey = (r) => [r.cid, r.console, r.driver, r.storage, r.clocks ? `${r.clocks.cpu}/${r.clocks.ram}` : ''].join('|');

// Returns { ok, error?, result?, runs }. With strict (the default for new
// submissions), only runs from SDBench MIN_SDBENCH+ with a matching log check
// are accepted. strict: false also reads older logs, for results added before.
export function parseLog(raw, { strict = true } = {}) {
  const text = cleanLog(raw);
  const starts = [...text.matchAll(/^=== SDBench .+ ===$/gm)].map((m) => m.index);
  if (!starts.length) return { ok: false, runs: [], error: 'No SDBench run found. Paste the whole /bench/sdbench.log, starting at a "=== SDBench" line.' };

  const runs = starts.map((s, i) => parseRun(text.slice(s, starts[i + 1] ?? text.length)));
  const reason = (r) => {
    if (!r.complete) return 'stopped before "Done."';
    if (r.dev) return 'made with the developer build';
    if (strict && compareVersions(r.sdbench, MIN_SDBENCH) < 0) return `made with SDBench ${r.sdbench}; ${MIN_SDBENCH} or newer is needed`;
    if (strict && r.check === 'missing') return 'has no "Log check" line';
    if (strict && r.check === 'bad') return 'does not match its "Log check": it was edited or copied incompletely';
    if (r.problems.length) return r.problems[0];
    return null;
  };
  for (const r of runs) r.rejected = reason(r);
  let usable = runs.filter((r) => !r.rejected);
  if (!usable.length) {
    const why = runs.map((r) => `- Run of ${r.date}: ${r.rejected}`).join('\n');
    return {
      ok: false,
      runs,
      error: `No valid run in this log.\n${why}\nRun SDBench ${MIN_SDBENCH} or newer until it prints "Done.", then copy the whole /bench/sdbench.log without changing it.`,
    };
  }
  // Use the newest valid run's setup, in case the log holds several.
  const last = usable[usable.length - 1];
  usable = usable.filter((r) => setupKey(r) === setupKey(last));
  for (const r of runs) r.used = usable.includes(r);

  const values = {};
  for (const m of METRICS) values[m.key] = median(usable.map((r) => r.values[m.key]));

  return {
    ok: true,
    runs,
    result: {
      sdbench: last.sdbench,
      hos: last.hos,
      date: last.date,
      sizeGB: last.sizeGB ?? null,
      capacity: last.capacity,
      speedMode: last.speedMode ?? null,
      cid: last.cid ?? null,
      card: last.card,
      console: last.console,
      clocks: last.clocks,
      atmosphere: last.atmosphere,
      storage: last.storage,
      driver: last.driver,
      launchedFrom: last.launchedFrom,
      checked: usable.every((r) => r.check === 'ok'),
      runs: usable.length,
      verifiedMiB: usable.reduce((s, r) => s + r.verifiedMiB, 0),
      dataErrors: usable.some((r) => r.dataErrors),
      values,
    },
  };
}

// ---- display helpers (page and Action) ----

// The values to show for an entry: parsed values with the owner's overrides on top.
export function entryValues(entry) {
  return { ...(entry.values || {}), ...(entry.overrides || {}) };
}

// Hand-set fields win, for corrections and results from SDBench before 1.2.3.
export const entryConsole = (e) => e.console || e.parsed?.console || '';
export const entryDriver = (e) => e.driver || e.parsed?.driver || '';
export const entryClocks = (e) => e.clocks || e.parsed?.clocks || null;
// The SDBench version to show; the maintainer can set it when the tests are the same.
export const entrySdbench = (e) => e.sdbench || e.parsed?.sdbench || '';
// Builds of this fork: emuMMC-DDR200 up to v1.0.2 (all DDR), then
// emummc-overclocking <version> <build>, where the build is DDR200, SDR142...
export const isDdr200 = (e) => /^(emuMMC-DDR200|emummc-overclocking)\b/i.test(entryDriver(e));
// The released builds, for the build filter.
export const BUILDS = ['DDR200', 'DDR250', 'DDR166', 'SDR142', 'SDR166', 'SDR204', 'SDR250'];
export const STOCK_BUILD = 'Stock emuMMC / sysMMC';
// The build a result was run with, read from the log: the name SDBench logs
// (emummc-overclocking v1.0.3 SDR142) or a known kip hash, else one the
// maintainer set by hand (build in results.json), else DDR200 for
// emuMMC-DDR200 (every release before v1.0.3 is DDR200).
export function entryBuild(e) {
  const d = entryDriver(e);
  const named = /^emummc-overclocking\s+\S+\s+((?:DDR|SDR)\d+)\b/i.exec(d);
  if (named) return named[1].toUpperCase();
  if (e.build) return e.build;
  if (/^emuMMC-DDR200\b/i.test(d)) return 'DDR200';
  return /^unknown\b/i.test(d) ? 'Unknown build' : STOCK_BUILD;
}
// 'ddr', 'sdr' (overclocked SDR104 builds) or 'stock' (stock emuMMC, sysMMC).
export function entryMode(e) {
  const b = entryBuild(e);
  return b.startsWith('DDR') ? 'ddr' : b.startsWith('SDR') ? 'sdr' : 'stock';
}
export const MODE_LABELS = { ddr: 'DDR builds', sdr: 'SDR builds', stock: 'Stock emuMMC / sysMMC' };
// The emuMMC column: the logged build name, with the build added when the
// log doesn't carry it.
export function driverLabel(e) {
  const d = entryDriver(e) || '?';
  const b = entryBuild(e);
  return b === STOCK_BUILD || d.toUpperCase().includes(b) ? d : `${d} · ${b}`;
}
export const recommendedClocks = (c) => !!c && c.cpu === RECOMMENDED_CLOCKS.cpu && c.ram === RECOMMENDED_CLOCKS.ram;

// Stock handheld clocks: CPU 1020 MHz, RAM 1331.2 MHz (some tools show 1333).
export const stockClocks = (c) => !!c && c.cpu === 1020 && (c.ram === 1331 || c.ram === 1333);

// 'recommended', 'stock', 'other', or 'unknown' when the clocks weren't logged.
export function clockClass(c) {
  if (!c) return 'unknown';
  return recommendedClocks(c) ? 'recommended' : stockClocks(c) ? 'stock' : 'other';
}
export const CLOCK_LABELS = { recommended: 'recommended', stock: 'stock', other: 'other', unknown: 'not logged' };

// The card's retail name: the maintainer's name for this entry, else the
// name data/cards.json gives its CID, else maker and product name from the CID.
export function cardLabel(entry, cards = {}) {
  const p = entry.parsed || {};
  const capacity = p.capacity || capacityLabel(p.sizeGB);
  if (entry.cardName) return entry.cardName;
  const known = cards[cardKey(p.card)];
  if (known) return `${known} ${capacity}`.trim();
  if (p.card) return `${p.card.vendor} ${p.card.pnm} ${capacity}`.trim();
  return 'Unknown card';
}

export const cardKnown = (entry, cards = {}) => !!entry.cardName || !!cards[cardKey(entry.parsed?.card)];

// Entries of the same card model, size, emuMMC build and clocks are summarised together.
export function groupKey(entry) {
  const p = entry.parsed || {};
  const id = entry.group || (p.card ? `${p.card.mid}-${p.card.pnm}` : cardLabel(entry).toLowerCase());
  const c = entryClocks(entry);
  // Stock 1331 and 1333 MHz RAM are the same clocks shown two ways.
  const clocks = stockClocks(c) ? 'stock' : c ? `${c.cpu}/${c.ram}` : '?';
  return [id, p.capacity || capacityLabel(p.sizeGB), entryDriver(entry).toLowerCase(), entryBuild(entry), clocks].join('|');
}
