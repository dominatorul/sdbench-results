// Adds or updates the result of one submission issue. Run by .github/workflows/submission.yml.
// The issue body is untrusted: it is only parsed and stored as data, never executed.
import fs from 'node:fs';
import { analyse, loadResults, saveResults } from './common.mjs';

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
    const label = part.slice(0, nl).trim();
    let value = part.slice(nl + 1).trim();
    if (value === '_No response_' || value === 'None') value = '';
    fields[label] = value;
  }
  return fields;
}

const clip = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

const f = formFields(issue.body);
const id = `issue-${issue.number}`;
const name = clip(f['Name'] || issue.user.login, 40);
const driver = clip(f['emuMMC version'], 60);
const entry = {
  id,
  name,
  issue: issue.number,
  submitted: issue.created_at.slice(0, 10),
  card: {
    brand: clip(f['SD card brand'], 40),
    model: clip(f['SD card model'], 60),
    capacity: clip(f['Capacity'], 20),
  },
  driver,
  stock: /stock|no ddr200/i.test(driver),
  console: clip(f['Console'], 40),
  notes: clip(f['Notes'], 300),
  log: `data/logs/${id}.log`,
};

let analysed;
try {
  if (!f['SDBench log']) throw new Error('The SDBench log field is empty.');
  analysed = analyse(f['SDBench log']);
} catch (e) {
  comment(`Could not read this submission: ${e.message}\n\nEdit the issue to fix it and it is checked again.`);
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
// Fields the maintainer edits by hand are kept.
const kept = old ? { overrides: old.overrides || {}, hidden: !!old.hidden, locked: false, ...(old.cardName ? { cardName: old.cardName } : {}), ...(old.group ? { group: old.group } : {}) } : { overrides: {}, hidden: false, locked: false };
const next = { ...entry, ...analysed, ...kept };
if (old) list[list.indexOf(old)] = next;
else list.push(next);

fs.mkdirSync('data/logs', { recursive: true });
fs.writeFileSync(entry.log, String(f['SDBench log']).replace(/\r\n?/g, '\n').replace(/^```[a-z]*\n?/gm, '').trim() + '\n');
saveResults(list);

const v = analysed.values, p = analysed.parsed;
const card = p.card ? `${p.card.vendor} (${p.card.mid}) ${p.card.pnm}, made ${p.card.made}` : 'no CID in the log';
comment(
  [
    `Added to the results page${old ? ' (updated)' : ''}. Thanks, ${name}!`,
    '',
    `Card from CID: ${card}, ${p.sizeGB} GB · HOS ${p.hos} · SDBench ${p.sdbench} · ${p.runs} complete run${p.runs > 1 ? 's' : ''}${p.dataErrors ? ' · **data errors found**' : ''}`,
    '',
    '| Seq read | Sustained | Rand 4K | Seq write | Overwrite | 4K write | 4K overwrite |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    `| ${v.seqRead} MB/s | ${v.sustained} MB/s | ${v.rand4kIops} IOPS | ${v.seqWrite} MB/s | ${v.overwrite} MB/s | ${v.write4k} MB/s | ${v.overwrite4k} MB/s |`,
    '',
    'Edit this issue to change your submission.',
  ].join('\n'),
);
out('status', 'added');
