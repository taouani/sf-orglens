# compare-benchmark

Numbers from `pnpm run bench:compare` ([`bench/compare.mjs`](../../../bench/compare.mjs)), recorded on 9 December 2026
for pass mark (4) of the [plan of the correctness gate](../../plans/correctness-gate.md): a comparison of the two
synthetic orgs of pass mark 6 of Phase 4 takes less than 10 seconds in each of nine runs on the machine of the
benchmark. The change measured is the first point of work package 1: an analysis keeps what it resolved the files of
its snapshot into, and a comparison reads it (decision record
[0151](../../adr/0151-an-analysis-keeps-what-it-resolved-the-files-into.md)).

In short:

- **Pass mark (4) is met.** In nine runs, `orglens compare` took 6.25 to 6.70 seconds with `--json` and 6.11 to 6.67
  seconds as text, and `compareOf` of the engine alone 5.15 to 6.53 seconds `[bench]`.
- **The same benchmark without the change took 10.20 to 11.28 seconds with `--json`** in one run of three times on the
  same machine the same evening, and 10.46 to 11.85 in the nine runs of Phase 4
  ([compare-benchmark.md of Phase 4](../phase-4/compare-benchmark.md)) `[bench]`. The comparison found the same: 867
  components changed, 119 added, 19 removed and 100,217 the same, complete, in every run with and without it.
- **The database grows by about 17.5 MiB for each analysis** of a snapshot of 110,000 files `[bench]`.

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
of the code of `main` before it. Nothing else ran on the machine during the runs, as far as I know. The other
conditions are those of the note of Phase 4: the time of `compareOf` is taken in the process of the benchmark on a
database that was just opened, from the source of the engine, and the command from a build of the same code.

## The numbers

| Measurement | 1 percent different | Every file of an object different |
| --- | --- | --- |
| `compareOf` of the engine | 5.15 to 6.53 s | 16.77 to 18.53 s |
| `orglens compare a b@2 --json` | 6.25 to 6.70 s, at most 1,268 MiB | 17.52 to 18.76 s, at most 1,795 MiB |
| `orglens compare a b@2` as text | 6.11 to 6.67 s, at most 1,267 MiB | 15.87 to 17.66 s, at most 1,357 MiB |
| Size of the JSON | 1.0 MiB | 177.1 MiB |

The command of the second column compares `a` with `b@3`. The least and the most of each run, in seconds, and of the
run without the change:

| Measurement | Run 1 | Run 2 | Run 3 | Without the change |
| --- | --- | --- | --- | --- |
| 1 percent: `compareOf` | 5.83 to 6.53 | 5.57 to 6.26 | 5.15 to 6.32 | 9.69 to 11.14 |
| 1 percent: `--json` | 6.25 to 6.70 | 6.27 to 6.45 | 6.25 to 6.39 | 10.20 to 11.28 |
| 1 percent: text | 6.44 to 6.66 | 6.19 to 6.66 | 6.11 to 6.67 | 9.97 to 10.75 |
| Every object file: `compareOf` | 16.77 to 17.73 | 17.90 to 18.53 | 16.77 to 17.28 | 20.12 to 21.37 |
| Every object file: `--json` | 18.30 to 18.71 | 18.43 to 18.76 | 17.52 to 18.29 | 20.96 to 21.95 |
| Every object file: text | 16.24 to 17.66 | 15.87 to 17.41 | 16.73 to 16.96 | 20.07 to 21.18 |

The most memory of the command with 1 percent different went from 1,335 MiB without the change to 1,267 or 1,268 MiB
with it.

## Where the time went

The profile of Phase 4 put 3.3 of 10.3 seconds into resolving the files of the two snapshots. The command is now about
4 seconds faster, which is more than that. On the path of a comparison, only `resolveComponents` loads the Salesforce
library, so a comparison that reads what both analyses kept no longer loads it, and the resolving also made garbage
that the collector no longer has to clear. That these two make the rest is my reading `[unverified]`: no profile of the
command was taken with the change.

Resolving the files of one snapshot took 1.97 to 2.80 seconds in the process of the benchmark `[bench]`. An analysis
pays that once, as it did before, and keeps the result.

## The size of what is kept

The database of the benchmark held 293.8, 344.7 and 441.4 MiB after the three snapshots with the change, and 276.3,
309.6 and 388.9 MiB without it: 17.5, 17.6 and 17.4 MiB more for each snapshot `[bench]`. That is the JSON of 101,103 to
101,203 components with the paths of their files, which the table stores as text. The files of a snapshot are 80.6 to
105 MiB, so what is kept adds about a sixth to a fifth. Writing it is part of the time of the analysis, which the
benchmark does not compare with that before.

## Limits

The files are short and alike, and the analysis is that of the generator, as in the note of Phase 4. A comparison of a
real org of this size was not run. Numbers from one machine say little about another.
