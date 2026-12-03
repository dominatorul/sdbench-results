# SDBench results

Community [SDBench](https://github.com/dominatorul/emuMMC-DDR200/tree/main/tools/sdbench)
results for SD cards on the Nintendo Switch, with and without
[emuMMC-DDR200](https://github.com/dominatorul/emuMMC-DDR200).

**Page:** https://dominatorul.github.io/sdbench-results/

## Submit a result

1. Copy `sdbench.nro` from the
   [latest emuMMC-DDR200 release](https://github.com/dominatorul/emuMMC-DDR200/releases/latest)
   to `switch/` on your SD card.
2. Run it, preferably through title override (hold **R** while starting a
   game), and let it finish until it prints `Done.`.
3. [Open a submission](https://github.com/dominatorul/sdbench-results/issues/new?template=submit.yml),
   fill in your name, card, Switch model and emuMMC version, and paste the whole
   `/bench/sdbench.log`.

A GitHub Action reads the log, adds it to the page and replies on the issue
with the values it read. Edit the issue to correct it; the result is read
again.

## How values are picked

For each complete run the page takes the highest result of each test (the
best block size). Sustained read is the median of its four passes. When a log
has several complete runs of the same card, each value is the median of the
per-run values. The per-card table is the median of all submissions with the
same card model (from the CID), size and driver.

## Editing results (maintainer)

Everything is in [`data/results.json`](data/results.json); the logs are in
`data/logs/`. Edit them on GitHub and commit: the page reads the file on each
visit. The **Check results** action checks the file after every commit.

Per entry you can set:

| Field | Effect |
| --- | --- |
| `"hidden": true` | Leaves the result off the page (spam, bad run). |
| `"overrides": {"seqRead": 150}` | Replaces a value on the page. Keys: `seqRead`, `sustained`, `rand4kIops`, `seqWrite`, `overwrite`, `write4k`, `overwrite4k`. Shown dotted-underlined. |
| `"cardName": "Samsung PRO Plus 512 GB"` | Replaces the card name the submitter typed. |
| `"group": "samsung-pro-plus"` | Puts entries into one per-card row even if their CIDs differ. |
| `"driver"`, `"stock"`, `"console"`, `"name"`, `"notes"` | Fix the submitter's answers. `stock: true` marks a run without DDR200. |
| `"locked": true` | Later edits of the issue no longer change the entry. |

`overrides`, `hidden`, `cardName` and `group` survive when the submitter
edits the issue. To delete an entry, remove it from the list (and its log).

To re-read every log after changing the parser, run the **Check results**
action by hand with "Re-read every log" ticked, or run
`node scripts/rebuild.mjs` locally.

Submissions are issues with the `submission` label; the action adds `added`
or `invalid`. Results added by hand need an `id`, `name`, `values` and
ideally a `log` path.

## New emuMMC-DDR200 release

Add the new version at the top of the "emuMMC version" list in
[`.github/ISSUE_TEMPLATE/submit.yml`](.github/ISSUE_TEMPLATE/submit.yml).
Results are grouped per version, so each release gets its own rows on the
page and older results stay for comparison. The page's version filter lists
every version that has a result.
