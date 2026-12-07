// Adds or updates the result of one submission issue. Run by .github/workflows/submission.yml.
// The issue body is untrusted: it is only parsed and stored as data, never executed.
// Everything except the name and notes comes from the SDBench log.
import fs from 'node:fs';
import { analyse, cleanLog, loadCards, loadResults, saveResults } from './common.mjs';
import { cardLabel, cardKnown, clockClass, CLOCK_LABELS, RECOMMENDED_CLOCKS, BUILDS, STOCK_BUILD, entryBuild } from '../lib/sdbench.js';

const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const issue = event.issue;
const out = (k, v) => fs.appendFileSync(process.env.GITHUB_OUTPUT || '/dev/null', `${k}=${v}\n`);
const comment = (text) => fs.writeFileSync('comment.md', text);

// Issue forms produce "### Label\n\nanswer" sections.
function formFields(body) {
  const fields = {};
  const parts = String(body || '').replace(/\r\n?/g, '\n').split(/^### /m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf('\n');
    let value = part.slice(nl + 1).trim();
    if (value === '_No response_' || value === 'None') value = '';
    fields[part.slice(0, nl).trim()] = value;
  }
  return fields;
}

const clip = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

const f = formFields(issue.body);
const id = `issue-${issue.number}`;
const name = clip(f['Name'] || issue.user.login, 40);

let analysed;
try {
  if (!f['SDBench log']) throw new Error('The SDBench log field is empty.');
  analysed = analyse(f['SDBench log'], { strict: true });
} catch (e) {
  comment(`Could not add this result:\n\n${e.message}\n\nEdit the issue with the corrected log and it is checked again.`);
  out('status', 'invalid');
  process.exit(0);
}

const list = loadResults();
const old = list.find((e) => e.id === id);
if (old?.locked) {
  comment('This result is locked by the maintainer, so the edit was not applied.');
  out('status', 'locked');
  process.exit(0);
}
// Fields the maintainer sets by hand survive an edit of the issue.
const KEEP = ['overrides', 'hidden', 'cardName', 'group', 'console', 'driver', 'clocks', 'sdbench'];
const kept = Object.fromEntries(KEEP.filter((k) => old && old[k] != null).map((k) => [k, old[k]]));
const entry = {
  id,
  name,
  issue: issue.number,
  submitted: issue.created_at.slice(0, 10),
  notes: clip(f['Notes'], 300),
  build: [...BUILDS, STOCK_BUILD].includes(f['Build']) ? f['Build'] : undefined,
  log: `data/logs/${id}.log`,
  ...analysed,
  overrides: {},
  hidden: false,
  locked: false,
  ...kept,
};
if (old) list[list.indexOf(old)] = entry;
else list.push(entry);

fs.mkdirSync('data/logs', { recursive: true });
fs.writeFileSync(entry.log, cleanLog(f['SDBench log']) + '\n');
saveResults(list);

const cards = loadCards();
const v = analysed.values, p = analysed.parsed, c = p.clocks;
const clocks = c ? `CPU ${c.cpu} / GPU ${c.gpu} / RAM ${c.ram} MHz` : 'unknown';
comment(
  [
    `Added to the [results page](https://dominatorul.github.io/sdbench-results/)${old ? ' (updated)' : ''}. Thanks, ${name}!`,
    '',
    '| Read from the log | |',
    '| --- | --- |',
    `| Card | ${cardLabel(entry, cards)} (CID: ${p.card.vendor} ${p.card.pnm}, made ${p.card.made})${cardKnown(entry, cards) ? '' : ' · retail name not known yet, the maintainer will add it'} |`,
    `| Console | ${p.console} |`,
    `| Clocks | ${clocks}: ${CLOCK_LABELS[clockClass(c)]}${clockClass(c) === 'recommended' ? '' : ` · the recommended test is CPU ${RECOMMENDED_CLOCKS.cpu} / RAM ${RECOMMENDED_CLOCKS.ram} MHz`} |`,
    `| emuMMC | ${p.driver} · ${p.storage} |`,
    `| Build | ${entryBuild(entry)}${f['Build'] && entryBuild(entry) !== f['Build'] && /^emummc-overclocking/i.test(p.driver) ? ` (the log names this build, not ${f['Build']})` : ''} |`,
    `| Firmware | HOS ${p.hos}, Atmosphère ${p.atmosphere} |`,
    `| SDBench | ${p.sdbench}, ${p.launchedFrom}, ${p.runs} valid run${p.runs > 1 ? 's (median)' : ''}${p.dataErrors ? ', **data errors found**' : ''} |`,
    '',
    '| Seq read | Sustained | Rand 4K | Seq write | Overwrite | 4K write | 4K overwrite |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    `| ${v.seqRead} MB/s | ${v.sustained} MB/s | ${v.rand4kIops} IOPS | ${v.seqWrite} MB/s | ${v.overwrite} MB/s | ${v.write4k} MB/s | ${v.overwrite4k} MB/s |`,
    '',
    'Edit this issue to replace the log.',
  ].join('\n'),
);
out('status', 'added');
