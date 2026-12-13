# Benchmarks

Record [0037](adr/0037-performance-targets.md) sets four targets for an org of 100,000 components, and record
[0146](adr/0146-the-components-of-the-targets-are-counted-as-the-org-lists-them.md) counts them as an org lists them, a
field included. This page publishes what work package 6 of the [plan of the correctness gate](plans/correctness-gate.md)
measured of them: on the synthetic org of the benchmarks at that size, and, for what needs an org, on the test org. The
times of a real org of that size stay with the maintainer, as record [0021](adr/0021-correctness-proof.md) keeps a real
org out of the benchmarks. Claims are marked `[bench]` where a run of a benchmark shows them, with the run of "Live
org" where the test org does, and `[my reading]` where they do not say it alone.

## In short

| Target                               | What was measured                                                                                                                                                                                                                                                                            | Result                                                                                                                                                                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The first snapshot, under 60 minutes | Not at 100,000 components: that needs an org of that size. On the synthetic org, the parts that need no org: storing its 109,795 files and an analysis of 1.2 million references, and the analysis of the files by the engine. On the test org, a whole snapshot of 1,818 listed components. | Not shown. The parts without an org took 79 to 89 seconds on the synthetic org. A whole snapshot of the test org took 207.8 to 356.6 seconds, most of it in the retrieves.                                                            |
| An impact query, under 5 seconds     | `orglens impact` as a command, from the field of the synthetic org that most references point at and from an ordinary one.                                                                                                                                                                   | 4.22 to 5.45 seconds as text, 4.49 to 13.44 with `--json`, for answers of 110,786 and 123,968 components. At the limit, and over it in some runs.                                                                                     |
| A comparison, under 10 seconds       | `orglens compare` of two synthetic orgs of which 1 percent of the files differ.                                                                                                                                                                                                              | 8.45 to 13.76 seconds with `--json` and 9.37 to 11.71 as text on the machine of these runs, where the code of 9 December 2026 took 10.10 to 11.46 and 9.32 to 10.33. 6.16 to 7.34 seconds with `--json` on the machine of 9 December. |
| A refresh, under 5 minutes           | Not at 100,000 components. On the test org, a refresh in which the org changed nothing, against the whole snapshot after it.                                                                                                                                                                 | 174.5 and 186.8 seconds, against 207.8 and 254.1 for the whole snapshot (runs 67 and 66).                                                                                                                                             |

So of the four targets at the size of record 0037, none is shown met on this machine by every run. The impact query and
the comparison come near, and depend on the machine: the same benchmark gave the comparison between a quarter and a half less time
on 9 December. The first snapshot and the refresh need an org of that size, which work package 5 reads.

## The machine and the versions

- **This page** (13 December 2026): a virtual machine with 4 cores of an Intel Xeon at 2.10 GHz, one thread per core,
  and 15 GB of memory, Linux 6.18, Node.js v24.22.3, SQLite 3.54.1 with the default driver (`node:sqlite`). The code is
  `main` at `eb923bb` with the change of this page to `bench/compare.mjs`, the engine at version `0.1.0-next.4`. The
  file cache was warm. Nothing else ran on the machine during the runs, as far as I know, but the virtual machine
  shares its host, and the times of one command varied by up to 2.7 times between runs.
- **9 December 2026** ([compare-benchmark.md](research/gate/compare-benchmark.md)): also a virtual machine with 4 cores
  and 15 GB of memory, Linux x64, Node.js v24.22.3 and SQLite 3.54.1. Its processor was not written down. It is not
  known to be the same kind of machine.
- **The test org**: the runners of GitHub Actions that "Live org" runs on, `ubuntu-latest`, and the org of the
  [live-org setup](live-org-setup.md), a Developer Edition org.

Windows, macOS and the fallback driver `better-sqlite3` were not measured.

## How each was taken

The synthetic org is the one of `bench/generate.mjs` at factor 2, from the seed of every earlier run: 101,098 components
as an org lists them (the top-level components and the fields), 295,286 once the methods, the elements of flows and the
parts of other components are counted, and 1,206,592 references, with a few fields and methods that very many
components refer to, as in a real org.

```sh
pnpm run build
pnpm run bench:compare 2 --targets --out result.json
```

`bench/compare.mjs` writes the files of the org and its analysis into the workspace of the built command line, and times
`orglens compare` against a second org. With `--targets` it then asks `orglens impact` about the first org and analyses
it again with `orglens analyse` ([bench/README.md](../bench/README.md) says what each measures). Each comparison and
each impact question was run three times per run, as a command, a new process each time, with the start of Node.js and
the printing, and the benchmark was run three times.

- **The first snapshot, without the org.** `files_s` is the time to store the 109,795 files of the first org,
  `resolve_s` to place them into components with the Salesforce library and `analysis_s` to store the analysis of the
  generator with its references. `orglens analyse a` analyses the stored files with the engine. What a snapshot of an
  org adds, the listing, the retrieves, the Dependency API and the descriptions, is not in it.
- **The impact query.** From the field that most references point at, 40,136 of them directly, and from an ordinary
  field, the one in the middle of the fields that something refers to, by how many do, which 3 components refer to
  directly. The answer goes to its end, without `--depth` or `--limit`, as the command does by default.
- **The comparison.** As in the note of 9 December: the second org has 0.93 percent of its files different. The second
  column of the comparison below holds every file of an object and of a field different as well, as an org held
  against its repository holds them.
- **The refresh.** The step "refresh" of "Live org" takes a whole snapshot, a refresh and a whole snapshot after a
  deploy, and then a second refresh and a second whole snapshot in which the org changed nothing but one component of
  its own ([test-org.md](research/gate/test-org.md), sections 16 and 17).

To check whether the code or the machine had become slower since 9 December, the comparison was also run once on this
machine with the code of 9 December (`62ee7b0`, without `--targets`).

## The numbers

### The first snapshot, without the org `[bench]`

| Part                                               | Run 1                      | Run 2                      | Run 3                      |
| -------------------------------------------------- | -------------------------- | -------------------------- | -------------------------- |
| Store the files (`files_s`)                        | 9.70 s                     | 8.83 s                     | 9.97 s                     |
| Place them into components (`resolve_s`)           | 4.37 s                     | 3.56 s                     | 4.35 s                     |
| Store the analysis of the generator (`analysis_s`) | 23.56 s                    | 23.14 s                    | 21.72 s                    |
| `orglens analyse a`                                | 50.88 s, at most 1,830 MiB | 48.47 s, at most 1,772 MiB | 42.96 s, at most 1,770 MiB |

The database held 277.4 MiB after the first snapshot. The analysis of the engine made 289,602 components, was complete
and had no issue, but found only 18,303 references: the files the benchmark writes name few of the references of the
generator. It times the reading of the files of an org of that size, not of the references of one `[my reading]`.

On the test org, a whole snapshot of 1,818 listed components took 283.6, 260.2 and 207.8 seconds in run 67 and 356.6,
251.8 and 254.1 in run 66, of which the analysis and the store took 1.2 to 1.8 seconds and the retrieves 180.1 to 317.1
`[runs 66 and 67]`. How the retrieves grow with the size of an org is not measured. Record 0037 scaled one small org
straight and came to two to three hours for 100,000 components, and called that a weak base.

### The impact query `[bench]`

| Question                          | Run 1           | Run 2          | Run 3          | Most memory |
| --------------------------------- | --------------- | -------------- | -------------- | ----------- |
| The field most refer to, as text  | 4.94 to 5.45 s  | 4.91 to 5.36 s | 4.61 to 4.83 s | 856 MiB     |
| The field most refer to, `--json` | 5.55 to 13.44 s | 5.56 to 7.30 s | 4.95 to 5.77 s | 773 MiB     |
| An ordinary field, as text        | 4.22 to 5.39 s  | 4.56 to 4.90 s | 4.31 to 4.52 s | 669 MiB     |
| An ordinary field, `--json`       | 5.03 to 5.30 s  | 5.16 to 5.44 s | 4.49 to 5.00 s | 716 MiB     |

The answer about the field most refer to holds 123,968 components, 9 levels deep, and is 73.8 MiB of JSON or 123,976
lines of text. The one about the ordinary field holds 110,786, 25 levels deep, 66.3 MiB of JSON. In the synthetic org
more than a third of all its components, the methods and the elements of flows included, is reached from either field,
which a real org is not known to do `[my reading]`: the time is mostly that of an answer of more than 100,000 components, and an answer of a few hundred
is not measured here. The store benchmark of Phase 1 measured the question inside the engine, without starting a
process or printing ([store-benchmark.md](research/phase-1/store-benchmark.md)).

### The comparison `[bench]`

| Measurement                          | Run 1            | Run 2            | Run 3            | The code of 9 December |
| ------------------------------------ | ---------------- | ---------------- | ---------------- | ---------------------- |
| 1 percent: `compareOf` of the engine | 10.10 to 10.58 s | 8.53 to 9.96 s   | 8.46 to 9.12 s   | 10.01 to 10.62 s       |
| 1 percent: `orglens compare --json`  | 11.23 to 13.76 s | 10.57 to 11.65 s | 8.45 to 10.62 s  | 10.10 to 11.46 s       |
| 1 percent: as text                   | 10.98 to 11.71 s | 10.23 to 11.30 s | 9.37 to 9.70 s   | 9.32 to 10.33 s        |
| Every object file: `compareOf`       | 26.68 to 29.97 s | 25.27 to 28.60 s | 22.51 to 23.78 s | 25.44 to 26.92 s       |
| Every object file: `--json`          | 30.06 to 34.03 s | 29.23 to 32.39 s | 24.87 to 25.87 s | 27.95 to 30.44 s       |
| Every object file: as text           | 29.22 to 31.79 s | 28.90 to 29.50 s | 23.27 to 25.68 s | 26.49 to 27.17 s       |

The command took at most 1,130 MiB with 1 percent different and 1,685 MiB with every object file different. Every run
found the same: 867 components changed, 119 added, 19 removed and 100,217 the same, complete, as on 9 December.

On this machine the code of 9 December took as long as the code of today, within the spread of the runs, so the
comparison did not become slower since then; the machine is slower `[my reading]`. Pass mark (4) of the plan of the gate,
less than 10 seconds in each of nine runs on the machine of the benchmark, was met on the machine of 9 December, and is
not met on this one, where 13 or 14 of the 18 commands with 1 percent different took longer: the benchmark keeps
the least and the most of each run, not every time.

### The refresh `[runs 66 and 67]`

| Snapshot of the test org                                             | Run 66  | Run 67  |
| -------------------------------------------------------------------- | ------- | ------- |
| The first, whole                                                     | 356.6 s | 283.6 s |
| A refresh after a deploy                                             | 310.8 s | 342.1 s |
| The whole snapshot after it                                          | 251.8 s | 260.2 s |
| A second refresh, in which the org changed nothing but one component | 186.8 s | 174.5 s |
| The second whole snapshot                                            | 254.1 s | 207.8 s |

The second refresh took over 240 of the 1,818 components the org listed and retrieved 1,220 of them, where the whole
snapshot retrieved 1,460. The first refresh took longer than the whole snapshot after it in runs 62 and 64 to 67, and the
log does not say why. A refresh of an org of 100,000 components is not measured.

## What these numbers do not show

- **A real org of 100,000 components.** The synthetic org has small files that are alike, a few types, and references
  the generator writes, not those an analysis finds. The first snapshot and the refresh at that size are measured only
  on the org of the maintainer, in work package 5, and those times stay with the maintainer.
- **Other machines.** Every number here is from one kind of virtual machine, and one command varied by up to 2.7 times
  between runs on it. A command near its target on one machine can be over it on another.
- **Where the time of an impact query goes.** No profile was taken. That an answer of more than 100,000 components
  takes most of it is a reading of its size `[my reading]`.

## Earlier benchmarks

| Benchmark                                                       | Note                                                                                                                                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| The store in tables of its own, Phase 0 (`pnpm run bench`)      | [phase-0/store-benchmark.md](research/phase-0/store-benchmark.md)                                                                                 |
| The store of the engine, Phase 1 (`pnpm run bench:store`)       | [phase-1/store-benchmark.md](research/phase-1/store-benchmark.md)                                                                                 |
| The commands on the public codebases (`pnpm run bench:corpora`) | [Phase 1](research/phase-1/public-codebases.md), [Phase 2](research/phase-2/public-codebases.md), [Phase 3](research/phase-3/public-codebases.md) |
| The comparison, Phase 4 (`pnpm run bench:compare`)              | [phase-4/compare-benchmark.md](research/phase-4/compare-benchmark.md)                                                                             |
| The comparison with what an analysis keeps, the gate            | [gate/compare-benchmark.md](research/gate/compare-benchmark.md)                                                                                   |
| Snapshots and refreshes of the test org, the gate               | [gate/test-org.md](research/gate/test-org.md)                                                                                                     |

[bench/README.md](../bench/README.md) says how to run each benchmark and what it measures.
