// SDBench log parser, shared by the page (browser) and the GitHub Action (Node).
//
// For each complete run in a log it takes the highest result of each test
// (the best block size). When a log holds several complete runs of the same
// card, each value is the median of those per-run highs.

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

const maxOf = (rows) => (rows.length ? Math.max(...rows.map((r) => r.mbs)) : null);
const blockKiB = (n, unit) => Number(n) * (unit === 'MiB' ? 1024 : 1);

function parseRun(text) {
  const run = { complete: /^Done\.\s*$/m.test(text) };
  const head = text.match(/^=== SDBench (\S+) \| (.+?) \| HOS (\S+) ===/);
  run.sdbench = head[1];
  run.date = head[2];
  run.hos = head[3];

  const sd = text.match(/^SD ([\d.]+) GB, FS speed mode (-?\d+), CID ?([0-9A-Fa-f]{32})?/m);
  if (sd) {
    run.sizeGB = Number(sd[1]);
    run.speedMode = Number(sd[2]);
    run.cid = sd[3] ? sd[3].toUpperCase() : null;
  }
  run.card = run.cid ? decodeCid(run.cid) : null;

  const rows = (re) =>
    [...text.matchAll(re)].map((m) => ({ kib: blockKiB(m[1], m[2]), mbs: Number(m[3]), iops: m[4] ? Number(m[4]) : null }));
  const seqRead = rows(/^Seq read\s+(\d+) (MiB|KiB)\s+([\d.]+) MB\/s/gm);
  const seqWrite = rows(/^Seq write\s+(\d+) (MiB|KiB)\s+([\d.]+) MB\/s/gm);
  const overwrite = rows(/^Overwrite\s+(\d+) (MiB|KiB)\s+([\d.]+) MB\/s/gm);
  const rand = rows(/^Rand read\s+(\d+) (MiB|KiB)\s+([\d.]+) MB\/s\s+(\d+) IOPS/gm);
  const sus = text.match(/^Sustained read.*\n\s+([\d.\s]+?)\s*$/m);
  const passes = sus ? sus[1].trim().split(/\s+/).map(Number).filter(Number.isFinite) : [];
  const at = (list, kib) => list.find((r) => r.kib === kib) || null;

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
  run.dataErrors = run.badWords > 0 || /DATA ERRORS/.test(text);
  return run;
}

// Pulls the log out of an issue form answer or a pasted message.
export function cleanLog(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/^```[a-z]*\n?/gm, '')
    .trim();
}

// Returns { ok, error?, result? }.
export function parseLog(raw) {
  const text = cleanLog(raw);
  const starts = [...text.matchAll(/^=== SDBench .+ ===$/gm)].map((m) => m.index);
  if (!starts.length) return { ok: false, error: 'No SDBench run found. Paste the whole /bench/sdbench.log, starting at a "=== SDBench" line.' };

  const runs = starts.map((s, i) => parseRun(text.slice(s, starts[i + 1] ?? text.length)));
  let usable = runs.filter(
    (r) => r.complete && !/-dev$/.test(r.sdbench) && r.values.seqRead != null && r.values.seqWrite != null && r.values.overwrite != null,
  );
  if (!usable.length) {
    return {
      ok: false,
      error: 'No complete run with the write tests. Let SDBench (not the -dev build) run until it prints "Done.", then paste the log again.',
    };
  }
  // Use the card of the newest complete run, in case the log holds several cards.
  const last = usable[usable.length - 1];
  usable = usable.filter((r) => r.cid === last.cid);

  const values = {};
  for (const m of METRICS) values[m.key] = median(usable.map((r) => r.values[m.key]));

  return {
    ok: true,
    result: {
      sdbench: last.sdbench,
      hos: last.hos,
      date: last.date,
      sizeGB: last.sizeGB ?? null,
      speedMode: last.speedMode ?? null,
      cid: last.cid ?? null,
      card: last.card,
      runs: usable.length,
      verifiedMiB: usable.reduce((s, r) => s + r.verifiedMiB, 0),
      dataErrors: usable.some((r) => r.dataErrors),
      values,
    },
  };
}

// The values to show for an entry: parsed values with the owner's overrides on top.
export function entryValues(entry) {
  return { ...(entry.values || {}), ...(entry.overrides || {}) };
}

// Display name of an entry's card.
export function cardLabel(entry) {
  if (entry.cardName) return entry.cardName;
  const c = entry.card || {};
  const typed = [c.brand, c.model, c.capacity].filter(Boolean).join(' ').trim();
  if (typed) return typed;
  const d = entry.parsed?.card;
  return d ? `${d.vendor} ${d.pnm} ${Math.round(entry.parsed.sizeGB || 0)} GB` : 'Unknown card';
}

// The emuMMC version an entry was measured with, e.g. "emuMMC-DDR200 v1.0.2".
export function driverLabel(entry) {
  return entry.driver || (entry.stock ? 'Stock emuMMC' : 'emuMMC-DDR200');
}

// Entries of the same card model, size and emuMMC version are summarised together.
export function groupKey(entry) {
  const d = entry.parsed?.card;
  const size = Math.round(entry.parsed?.sizeGB || 0);
  const id = entry.group || (d && d.vendor !== 'Unknown' ? `${d.mid}-${d.pnm}` : cardLabel(entry).toLowerCase());
  return `${id}|${size}|${driverLabel(entry).toLowerCase()}`;
}
