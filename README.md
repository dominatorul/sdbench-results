# SDBench results

Community [SDBench](https://github.com/dominatorul/emummc-overclocking/tree/main/tools/sdbench)
results for SD cards on the Nintendo Switch, with and without
[emummc-overclocking](https://github.com/dominatorul/emummc-overclocking) (formerly emuMMC-DDR200).

**Page:** https://dominatorul.github.io/sdbench-results/

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://dominatorul.github.io/sdbench-results/summary-dark.svg">
  <img alt="SDBench results per card" src="https://dominatorul.github.io/sdbench-results/summary-light.svg">
</picture>

The summary image is re-rendered by `scripts/render-svg.mjs` whenever results
change, so READMEs that embed it always show the current best result for each card.

## Submit a result

1. Copy `sdbench.nro` (1.2.3 or newer) from the
   [latest emummc-overclocking release](https://github.com/dominatorul/emummc-overclocking/releases/latest)
   to `switch/` on your SD card.
2. Set the recommended clocks, **CPU 1785 MHz and RAM 1600 MHz**, start SDBench
   through title override (hold **R** while starting a game) and let it run
   until it prints `Done.` and `Log check: …`.
3. [Open a submission](https://github.com/dominatorul/sdbench-results/issues/new?template=submit.yml),
   enter your name and paste the whole `/bench/sdbench.log` unchanged.

Everything else is read from the log: the card (maker and product name from
its CID, size), console model, CPU/GPU/RAM clocks, the emuMMC build in
`bootloader/sys/emummc.kipm`, emuMMC or sysMMC, HOS and Atmosphère versions,
and how SDBench was started. Clocks are labelled **recommended** (CPU 1785 /
RAM 1600), **stock** (CPU 1020 / RAM 1331, or 1333 as some tools show it) or
**other**. A GitHub Action validates the log, adds it to the
page and replies on the issue with what it read, or why it was rejected.

## Remove your result

Comment `/remove` on your submission issue. The **Remove submission** action
deletes the entry and its log, re-renders the summary image, labels the issue
`removed` and closes it. Only the person who opened the issue (or the
maintainer) can do this, and a `locked` entry can only be removed by the
maintainer. Editing the issue afterwards adds the result again.

## Validation

A run is accepted only when it is complete, comes from SDBench 1.2.3 or
newer, has every test row, and its `Log check` code matches. The code is an
FNV-1a hash over the run's text (non-empty lines, trailing spaces removed),
computed by SDBench and again by [`lib/sdbench.js`](lib/sdbench.js). The
numbers must also agree with each other the way SDBench computes them: MB/s
and MiB/s, medians inside their ranges, sustained min/max, random-read IOPS,
MB/s and latency. The check catches edited or partly copied logs; it is not a
signature.

## How values are picked

For each run the page takes the highest result of each test (the best block
size). Sustained read is the median of its four passes. When a log has
several valid runs with the same setup (card, console, emuMMC build,
clocks), each value is the median of the per-run values. The per-card table
is the median of all results with the same card model, size, emuMMC version
and CPU/RAM clocks.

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
| `"name"`, `"notes"` | Fix the submitter's name or notes. |
| `"console"`, `"driver"`, `"clocks"`, `"sdbench"` | Replace what the log says, e.g. for logs from SDBench before 1.2.3: `"console": "Switch OLED (Aula)"`, `"driver": "emuMMC-DDR200 v1.0.2"`, `"clocks": {"cpu": 1785, "gpu": 768, "ram": 1600}`. |
| `"locked": true` | Later edits of the issue no longer change the entry. |

`overrides`, `hidden`, `cardName`, `group`, `console`, `driver` and `clocks`
survive when the submitter edits the issue. To delete an entry, remove it from the list (and its log).

### Card names

The card's retail name comes from [`data/cards.json`](data/cards.json), keyed
by the CID's maker ID, OEM ID and product name (`1B-SM-YF8SD`). A card not in
the list shows as maker plus product name, e.g. "Samsung YF8SD 512 GB", with a
"name from CID" badge. Add a line for it and every result of that card gets the
name. The capacity is added from the log.

To re-read every log after changing the parser, run the **Check results**
action by hand with "Re-read every log" ticked, or run
`node scripts/rebuild.mjs` locally.

Submissions are issues with the `submission` label; the action adds `added`
or `invalid`. Results added by hand need an `id`, `name`, `values` and
ideally a `log` path.

## New emummc-overclocking release

Nothing to do here. Builds from this one on carry their version string, which
SDBench logs; older releases are recognised by their SHA-256 in SDBench
(`KnownKips` in `tools/sdbench/source/main.cpp`). SDBench 1.2.3 can't name
v1.0.3 and newer builds and logs a hash prefix instead; add each release's
builds to `KNOWN_KIPS` in `lib/sdbench.js` so those logs get the right build
(DDR or SDR) too. Results are grouped per
version, so each release gets its own rows and older results stay for
comparison.
