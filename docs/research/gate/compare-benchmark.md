# compare-benchmark

Numbers from `pnpm run bench:compare` ([`bench/compare.mjs`](../../../bench/compare.mjs)), recorded on 9 December 2026
for pass mark (4) of the [plan of the correctness gate](../../plans/correctness-gate.md): a comparison of the two
synthetic orgs of pass mark 6 of Phase 4 takes less than 10 seconds in each of nine runs on the machine of the
benchmark. The change measured is the first point of work package 1: an analysis keeps what it resolved the files of
its snapshot into, and a comparison reads it (decision record
[0151](../../adr/0151-an-analysis-keeps-what-it-resolved-the-files-into.md)).

In short:

- **Pass mark (4) is met.** In nine runs, `orglens compare` took 6.16 to 7.34 seconds with `--json` and 6.57 to 7.26
  seconds as text, and `compareOf` of the engine alone 5.92 to 7.10 seconds `[bench]`.
- **The same benchmark without the change took 10.20 to 11.28 seconds with `--json`** in one run of three times on the
  same machine the same evening, and 10.46 to 11.85 in the nine runs of Phase 4
  ([compare-benchmark.md of Phase 4](../phase-4/compare-benchmark.md)) `[bench]`. The comparison found the same in every
  run with and without the change: 867 components changed, 119 added, 19 removed and 100,217 the same, complete.
- **What an analysis keeps takes about 1 MiB of the database** for a snapshot of 110,000 files, and nothing for a
  snapshot whose files resolve as those of another one `[bench]`.

## Conditions

As in the note of Phase 4: one machine, Linux x64, a virtual machine with 4 cores and 15 GB of memory, warm file cache,
Node.js v24.22.3, SQLite 3.54.1 with the default driver; the synthetic org of Phase 0 at factor 2 from the same seed,
109,795 files in the first snapshot and 109,899 in the second, of which 1,021 differ (0.93 percent). Windows, macOS and
`better-sqlite3` were not measured.

What changed in the benchmark: each analysis it writes is now made by the version of the engine that compares, not by a
version named `bench`, and keeps what the engine resolves the files of its snapshot into, as an analysis of that
version does. The script resolves them with `resolveComponents` before it writes the analysis, and prints how long that
took (`resolve_s`). The comparison of the benchmark is then the one a person has who compares two snapshots that the
version they run analysed. A snapshot that another version analysed is resolved again, as before, and takes the time of
the note of Phase 4.

The benchmark was run three times on the code of this pull request, each taking each time three times, after one run
of the code of `main` and three runs of a first version of the change, which the section on the size compares. Nothing
else ran on the machine during the runs, as far as I know. The other conditions are those of the note of Phase 4: the
time of `compareOf` is taken in the process of the benchmark on a database that was just opened, from the source of
the engine, and the command from a build of the same code.

## The numbers

| Measurement | 1 percent different | Every file of an object different |
| --- | --- | --- |
| `compareOf` of the engine | 5.92 to 7.10 s | 16.48 to 18.04 s |
| `orglens compare a b@2 --json` | 6.16 to 7.34 s, at most 1,120 MiB | 17.70 to 19.66 s, at most 1,708 MiB |
| `orglens compare a b@2` as text | 6.57 to 7.26 s, at most 1,120 MiB | 16.75 to 18.42 s, at most 1,175 MiB |
| Size of the JSON | 1.0 MiB | 177.1 MiB |

The command of the second column compares `a` with `b@3`. The least and the most of each run, in seconds, and of the
run without the change:

| Measurement | Run 1 | Run 2 | Run 3 | Without the change |
| --- | --- | --- | --- | --- |
| 1 percent: `compareOf` | 5.92 to 6.98 | 6.27 to 7.03 | 6.54 to 7.10 | 9.69 to 11.14 |
| 1 percent: `--json` | 6.38 to 7.34 | 6.16 to 6.66 | 6.67 to 6.86 | 10.20 to 11.28 |
| 1 percent: text | 6.66 to 6.92 | 6.57 to 7.26 | 6.73 to 6.95 | 9.97 to 10.75 |
| Every object file: `compareOf` | 17.49 to 18.04 | 16.60 to 17.24 | 16.48 to 17.78 | 20.12 to 21.37 |
| Every object file: `--json` | 17.98 to 18.72 | 18.40 to 19.66 | 17.70 to 19.11 | 20.96 to 21.95 |
| Every object file: text | 16.75 to 17.42 | 17.23 to 18.42 | 17.30 to 17.66 | 20.07 to 21.18 |

The most memory of the command with 1 percent different went from 1,335 MiB without the change to 1,119 or 1,120 MiB
with it.

## Where the time went

The profile of Phase 4 put 3.3 of 10.3 seconds into resolving the files of the two snapshots. The command is now about
4 seconds faster, which is more than that. On the path of a comparison, only `resolveComponents` loads the Salesforce
library, so a comparison that reads what both analyses kept no longer loads it, and the resolving also made garbage
that the collector no longer has to clear. That these two make the rest is my reading `[unverified]`: no profile of the
command was taken with the change.

Resolving the files of one snapshot took 2.01 to 2.75 seconds in the process of the benchmark `[bench]`. An analysis
pays that once, as it did before, and keeps the result.

## The size of what is kept

What an analysis keeps is a JSON text of 101,103 to 101,203 components with the paths of their files, about 17.5 MiB.
It is kept as a blob, as the content of a file is: compressed, and once for snapshots whose files resolve alike. The
database of the benchmark held 277.4, 311.7 and 391.0 MiB after the three snapshots, and 276.3, 309.6 and 388.9 MiB
without the change: 1.1 MiB more for the first snapshot, 1.0 MiB for the second, whose files are not those of the first,
and nothing for the third, whose files have the paths of the second `[bench]`.

A first version of the change kept the text as it is, in a column of its own. It took 17.4 to 17.6 MiB for each
snapshot, a sixth to a fifth of the size of its files on disk, and more than half of what the second snapshot added to
the database otherwise, since the store keeps the content of a file once over all snapshots. With it, the command took
6.25 to 6.70 seconds with `--json` and 6.11 to 6.67 as text in nine runs, and at most 1,268 MiB of memory `[bench]`.
Reading the blob, which is checked against its hash and inflated, may cost some tenths of a second: the two sets of runs
overlap, so that is not measured `[my reading]`.

## Limits

The files are short and alike, and the analysis is that of the generator, as in the note of Phase 4. A comparison of a
real org of this size was not run. Numbers from one machine say little about another.
