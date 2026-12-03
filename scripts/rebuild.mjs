// Re-reads every stored log and refreshes parsed values (not locked entries,
// and never the maintainer's hand-set fields). With --check it only validates
// results.json and cards.json. Logs from before SDBench 1.2.3 are read
// without requiring a log check.
import fs from 'node:fs';
import { analyse, loadCards, loadResults, saveResults } from './common.mjs';

const check = process.argv.includes('--check');
const list = loadResults();
loadCards();
if (!Array.isArray(list)) throw new Error('results.json must be a list');
const ids = new Set();
let failed = 0;
for (const e of list) {
  if (!e.id || ids.has(e.id)) { console.error(`missing or duplicate id: ${e.id}`); failed++; }
  ids.add(e.id);
  if (!e.name) { console.error(`${e.id}: no name`); failed++; }
  if (e.locked || !e.log) continue;
  try {
    const a = analyse(fs.readFileSync(e.log, 'utf8'), { strict: false });
    if (!check) Object.assign(e, a);
  } catch (err) {
    console.error(`${e.id}: ${err.message}`);
    failed++;
  }
}
if (failed) process.exit(1);
if (!check) saveResults(list);
console.log(`${list.length} entries OK${check ? '' : ', rebuilt'}`);
