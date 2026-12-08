// Removes the result of one submission issue when its author comments "/remove".
// Run by .github/workflows/remove.yml. The comment is untrusted: only its first word is read.
import fs from 'node:fs';
import { loadResults, saveResults } from './common.mjs';

const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const { issue, comment: note } = event;
const out = (k, v) => fs.appendFileSync(process.env.GITHUB_OUTPUT || '/dev/null', `${k}=${v}\n`);
const reply = (text) => fs.writeFileSync('comment.md', text);

if (!/^\/remove\b/i.test(String(note.body || '').trim())) process.exit(0);

// The submitter, or someone with write access to the repo.
const maintainer = ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(note.author_association);
if (note.user.login !== issue.user.login && !maintainer) {
  reply(`Only @${issue.user.login}, who submitted this result, or the maintainer can remove it.`);
  out('status', 'denied');
  process.exit(0);
}

const id = `issue-${issue.number}`;
const list = loadResults();
const entry = list.find((e) => e.id === id);
if (!entry) {
  reply('There is no result from this issue on the page, so there was nothing to remove.');
  out('status', 'none');
  process.exit(0);
}
if (entry.locked && !maintainer) {
  reply('This result is locked by the maintainer. Ask them here if you want it removed.');
  out('status', 'denied');
  process.exit(0);
}

list.splice(list.indexOf(entry), 1);
saveResults(list);
if (entry.log && entry.log.startsWith('data/logs/') && fs.existsSync(entry.log)) fs.rmSync(entry.log);

reply(
  [
    'Removed this result and its log from the [results page](https://dominatorul.github.io/sdbench-results/).',
    '',
    'Changed your mind? Edit this issue (the log or anything else) and it is added again.',
  ].join('\n'),
);
out('status', 'removed');
