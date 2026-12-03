# compare-benchmark

Numbers from `pnpm run bench:compare` ([`bench/compare.mjs`](../../../bench/compare.mjs), described in the
[README of the benchmarks](../../../bench/README.md)), recorded on 3 December 2026 for pass mark 6 of the
[Phase 4 plan](../../plans/phase-4.md) (work package 9): a comparison of two synthetic orgs of the size the Phase 1 plan
reads into decision record [0037](../../adr/0037-performance-targets.md), which differ in 1 percent of their files,
takes less than 10 seconds, and the same orgs with every file of an object different are measured without a mark. The
orgs here differ in 0.93 percent of their files, which is called 1 percent below.

In short:

- **Pass mark 6 is missed by 0.5 to 1.9 seconds.** In nine runs, `orglens compare` took 10.46 to 11.85 seconds with
  `--json` and 10.56 to 11.77 seconds as text, and `compareOf` of the engine alone 9.41 to 11.81 seconds `[bench]`.
  The plan says that a missed mark is reported and decided with the maintainer. The maintainer chose on 3 December
  2026 to report the gap and to make the comparison faster in the work of the correctness gate.
- **Two changes of this pull request took the command from 12.9 seconds, in one run, to 10.5 to 11.9 in nine**: the
  place of each path in the tree of a snapshot, and the parent of each key, are now worked out once `[bench]`.
- **With every file of an object different, the command took 20.8 to 24.6 seconds** and wrote 177 MiB of JSON, with at
  most 1,826 MiB of memory `[bench]`.

## Conditions

- One machine: Linux x64, a virtual machine with 4 cores of an Intel Xeon at 2.30 GHz and 15 GB of memory, warm file
  cache. Node.js v24.22.3, SQLite 3.54.1 with the default driver. Windows, macOS and `better-sqlite3` were not
  measured.
- The synthetic org of Phase 0 at factor 2, from the same seed as the other benchmarks: 295,286 components and
  1,206,592 references in the first snapshot. The comparison counts its components as a source resolves its files,
  with a field and a label apart from their object and their file: 101,203 in the second snapshot, which is the
  "about 100,000 components counted as listed" of record 0037 (its second count).
- `compare.mjs` writes the files of each org as a repository in the source format holds them, and three snapshots
  into the database of a workspace of the built command line, with an analysis made as `store.mjs` makes it (the
  [README of the benchmarks](../../../bench/README.md) says how). The first org has 109,795 files, 80.6 MiB. The second
  has 109,899 files: 867 changed in what they mean, 25 only in the first and 129 only in the second, 1,021 files that
  differ, which is 0.93 percent of the files of the first. The third snapshot is the second org with every file of an
  object and of a field holding the elements an org writes where a file gives nothing, but for the two files of the
  type of custom metadata: 82,868 changed files and the same 154 on one side only, 75.6 percent of the files of the
  first, 105 MiB.
- The analyses are by one version of the engine, so the references of the two sides are compared too. They are the
  analyses of the generator, not of the analysers of the engine.
- The benchmark was run three times, and each run takes each time three times, so each time was taken nine times. The
  table gives the least and the most of the nine, and the times of each run of the benchmark are below it. The second
  run of the benchmark may have shared the machine with a code review that ran tests, and the first and the third had
  the machine to themselves, as far as I know. The time of `compareOf` is taken in the benchmark's process on a database
  that was just opened, read-only, beside the memory of the generator. The first of its runs in a process also loads the
  Salesforce library and runs code that Node.js has not compiled yet, and the others do not: the script keeps only the
  least and the most time, so which of them was the first is not known. `compareOf` runs from the source of the engine
  and the command from its build (the section on the profile says which build each run had). The command is run as a
  process of its own, with the start of Node.js, the reading of the workspace and the printing, and its memory is the
  most the process held (`peak RSS`), not the heap alone. File sizes and memory are in MiB. The outputs of the runs are
  not in the repository.

## The numbers

| Measurement | 1 percent different | Every file of an object different |
| --- | --- | --- |
| Files that differ | 1,021 (867 changed, 25 removed, 129 added) | 83,022 (82,868 changed, 25 removed, 129 added) |
| Components | 867 changed, 119 added, 19 removed, 100,217 the same | the same, of which 82,001 the same but for defaults |
| `compareOf` of the engine | 9.41 to 11.81 s | 19.77 to 22.41 s |
| `orglens compare a b@2 --json` | 10.46 to 11.85 s, at most 1,384 MiB | 22.10 to 24.59 s, at most 1,826 MiB |
| `orglens compare a b@2` as text | 10.56 to 11.77 s, at most 1,384 MiB | 20.80 to 23.29 s, at most 1,398 MiB |
| Size of the JSON | 1.0 MiB | 177.1 MiB |

The command of the second column compares `a` with `b@3`. Both comparisons are complete: every component was read and
compared on both sides, and nothing is `notRead`. The least and the most of each run of the benchmark, in seconds:

| Measurement | Run 1 | Run 2 | Run 3 |
| --- | --- | --- | --- |
| 1 percent: `compareOf` | 9.41 to 10.38 | 10.26 to 11.81 | 10.28 to 11.29 |
| 1 percent: `--json` | 10.46 to 10.90 | 11.08 to 11.85 | 10.78 to 11.75 |
| 1 percent: text | 10.56 to 10.86 | 10.82 to 11.77 | 10.97 to 11.72 |
| Every object file: `compareOf` | 20.50 to 20.57 | 21.76 to 22.21 | 19.77 to 22.41 |
| Every object file: `--json` | 22.10 to 23.16 | 24.07 to 24.59 | 22.73 to 23.85 |
| Every object file: text | 20.80 to 21.43 | 22.11 to 23.29 | 21.59 to 22.51 |

The times of runs of the same code on the same machine differ by more than a second, so a difference of less than
that between two runs says nothing.

## Where the time goes

A CPU profile of one run of the command with `--json`, taken with the two changes below, put 10.3 seconds of samples
here `[bench]`:

- **3.3 seconds in resolving the files of the two snapshots into components** with the Salesforce library
  (`resolveComponents` of `sources/resolve.ts`), of which about 0.8 in answering the questions the library asks about
  the tree of a snapshot, such as whether a path is a folder.
- **2.2 seconds in joining the components of the two sides** (`unitsOf` of `engines/compare.ts`), of which 1.1 in
  working out how deep each key lies, by walking up through its parents.
- **1.3 seconds in reading the rows of the two snapshots** from the database (`readSnapshotContents`).
- **1.2 seconds in the garbage collector**, and about half a second in the start of Node.js and the loading of the
  modules.

A profile of the same command before the two changes put 12.9 seconds of samples, 5.4 of them in resolving, of which 2.3
in placing the paths the library asks about in the tree (`inTree`), and 1.5 in working out the parent of a key
(`parentKey`), which parsed every key again for each of its parents `[bench]`. The two changes keep what is worked out
once: `inTree` of `sources/resolve.ts` keeps the place of each path in the tree, which the library asked for again and
again, and `unitsOf` keeps the parent of each key. They change no answer: the tests of the comparison and of the sources
pass as before `[test]`. With both, the command went from 12.92 seconds with `--json` and 13.28 as text, in one run
each, to the times of the table, and `compareOf` from 12.47 seconds to 9.41 to 11.81 `[bench]`. The time of each change
alone was not measured. A third change, the depth of each key kept as well, took the command from 10.2 and 10.6 seconds
to 10.5 to 10.9 in a few runs by hand, which is nothing measurable, and was not kept `[bench]`. The command of the first
run of the benchmark still ran from a build with it, which the source that `compareOf` ran from no longer held. The
second and the third run ran from a build of the code of this pull request.

**What is left.** About 3 seconds are the Salesforce library resolving 110,000 paths on each side, also where the two
sides hold the same file, as two snapshots of one source mostly do. A comparison could resolve a content once and keep
it with the snapshot, or skip the paths whose blobs are the same on both sides where the component they make is known
from the other side. Either would take most of the gap `[unverified]`, and both change what a snapshot keeps or when a
component is resolved, so neither is done here. The maintainer chose to report the gap and to take this up in the work
of the correctness gate.

## Every file of an object different

When every file of an object and of a field differs in its blob, each is read on both sides and compared by what it
means (decision records 0103 and 0113), and the table of defaults explains every difference: 82,001 components are the
same but for defaults. That doubles the time, to 19.8 to 22.4 seconds in the engine `[bench]`. The JSON lists each such
component with the elements the table explained, so it grows to 177 MiB, and the process holds up to 1,826 MiB while it
writes it, 420 to 490 MiB more than the text, which only counts them. An org held against its repository is such a case
(finding 1 of the Phase 4 plan): a real org of this size would take about as long, more where its files are larger
`[my reading]`.

## Limits

The files are short and alike, and the analysis is that of the generator. An org of the same size can hold larger files,
other types and more references, and its comparison reads more. A comparison of a real org of this size was not run. The
time of the comparison does not count the snapshots: writing the three took 6.7, 2.5 and 6.7 seconds of files and 14.8,
5.7 and 5.9 seconds of analysis in the first run of the benchmark, which no snapshot of an org stands for. Numbers from
one machine say little about another.

## The times on the test org

Work package 9 asks for the times of the retrieve of the permissions and of a refresh on the test org too. They are in
the [note on the test org](real-org.md), from the public logs of "Live org": the retrieve of the access components took
59.0 seconds in run 43 `[run 43]`, 66.9 in run 44 with the definitions of the flows `[run 44]`, and 76.6 in run 45
`[run 45]`, each for the 77 profiles, permission sets, groups and muting permission sets, with 653 components they can
give access to in runs 43 and 44 (sections 11 to 13 of the note). The largest memory of the process of a snapshot was
627 MB in run 43, 623 MB in run 44 and 636 MB in run 45 `[run 43]` `[run 44]` `[run 45]`. A refresh of the test org took
294.5 seconds in run 45, and a whole snapshot right after it 204.4 (section 13 of the note) `[run 45]`. The step that
refreshes runs three snapshots in one process and prints no memory, so the memory of a refresh is not measured. A
refresh at the size of the target was not measured, as the plan says.
