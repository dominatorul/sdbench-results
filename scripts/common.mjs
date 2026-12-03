import fs from 'node:fs';
import { parseLog } from '../lib/sdbench.js';

export const RESULTS = 'data/results.json';

export function loadResults() {
  return JSON.parse(fs.readFileSync(RESULTS, 'utf8'));
}

export function saveResults(list) {
  fs.writeFileSync(RESULTS, JSON.stringify(list, null, 2) + '\n');
}

const round = (v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x == null ? null : Math.round(x * 1000) / 1000]));

// Parses a log and returns { parsed, values } or throws with a message for the submitter.
export function analyse(log) {
  const r = parseLog(log);
  if (!r.ok) throw new Error(r.error);
  const { values, ...parsed } = r.result;
  return { parsed, values: round(values) };
}
