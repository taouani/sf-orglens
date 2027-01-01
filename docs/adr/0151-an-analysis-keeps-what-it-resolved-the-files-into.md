# 0151. An analysis keeps what it resolved the files into

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (the first point of work package 1 of the plan of the correctness gate, with the choices the author
  made in it, which the maintainer can strike)
- Changed by: [0214](0214-a-component-in-two-folders-is-read-from-one.md), in its first point: what is kept also names the files that are not read, and a kept resolution of an earlier version that holds a component defined twice is not used
- Changed by: [0262](0262-a-command-that-reads-brings-an-older-database-up-to-date.md), in one point: a command that only reads brings a database of an older schema up to date, and no longer ends with `STORE_OUTDATED`

## Context

Pass mark 6 of the Phase 4 plan asks that a comparison of two synthetic orgs of the size of record
[0037](0037-performance-targets.md), which differ in 1 percent of their files, takes less than 10 seconds. In nine runs
it took 10.46 to 11.85 seconds, and a profile put 3.3 of 10.3 seconds into resolving the files of the two snapshots into
components with the Salesforce library ([compare-benchmark.md](../research/phase-4/compare-benchmark.md)). The maintainer
chose on 2026-12-03 to report the gap and to make the comparison faster in the work of the correctness gate. Pass mark
(4) of the [plan of the gate](../plans/correctness-gate.md) asks for the same in each of nine runs.

The analysis of a snapshot resolves its files already, with the layout the snapshot keeps (record
[0043](0043-a-snapshot-is-analysed-from-its-files.md)), and `orglens compare` resolved them again for each side (record
[0115](0115-the-command-that-compares-two-snapshots.md)). The first point of work package 1 of the plan of the gate says: what an analysis
resolves is kept in the store with the version of the engine that resolved it, as an analysis is, by a migration, and a
comparison reads it, and resolves again only a snapshot that has none or was resolved by another version.

## Decision

**An analysis keeps what it resolved the files of its snapshot into, and a comparison reads it where the version of
OrgLens that compares made the analysis.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Migration 19 adds the table `snapshot_resolution`**: one row per analysis, which names a blob that holds what
   `resolveComponents` of `sources/resolve.ts` gave, as one JSON object: the components with their files and, for a
   component inside the file of another, that file, the files that belong to no component, what the library could not
   read, and the components defined in more than one place. The row refers to the analysis and goes with it: an
   analysis that replaces another replaces it, and one that keeps none leaves none. It has no version of its own: the
   version of the analysis is the version that resolved the files.
2. **The text is a blob, as the content of a file is** (`putBlob` of `store/blobs.ts`): compressed, and stored once for
   snapshots whose files resolve alike, such as two snapshots of a source in which no file was added or removed. As the
   blob of a file, it stays in the store when its snapshot is removed. The text of the benchmark is about 17.5 MiB for
   110,000 files before it is compressed, and only the comparison reads it, so it is not a column of
   `snapshot_analysis`.
3. **`analyseSnapshot` of `api/analysis.ts` hands it to `writeAnalysis`**, which writes it in the transaction of the
   analysis. So every analysis keeps it, that of `snapshot` and that of `analyse`, and one that cannot keep it is not
   written either. An analysis written before this version has none.
4. **`readSide` of `api/compare.ts` reads it where the analysis of the snapshot was written by the running version**
   (`engineVersion()`), and resolves the files with the layout of the snapshot otherwise: where the snapshot has no
   analysis, another version analysed it, or the analysis kept nothing. A stored text that is not what
   `writeResolution` writes is read as none, and the files are resolved. A blob that is damaged is `STORE_FAILED`, as
   for a file. The comparison stays read-only, and keeps nothing of what it resolves itself.
5. **The files of a snapshot do not change once it ends**, and an analysis is made only of a snapshot that ended
   (`finishedSnapshot`, and a snapshot of an org analyses itself after `finish`), so what the analysis resolved is what
   the comparison would resolve with the same version. A version of the engine is the version of its package, as for
   the references a comparison compares (record [0114](0114-the-comparison-of-two-snapshots.md)): a build between two
   versions that resolves otherwise reads what an earlier build of the same version kept. No released version is such
   a build.
6. **`bench/compare.mjs` writes it**: the analyses of its snapshots are made by the version of the engine that compares
   them, and keep what the engine resolves the files of each snapshot into, as an analysis of that version does. The
   script prints the time of that resolving.

## Consequences

- Pass mark (4) of the plan of the gate is met on the machine of the benchmark: in nine runs, `orglens compare` took
  6.16 to 7.34 seconds with `--json` and 6.57 to 7.26 as text, where the same benchmark without the change took 10.20 to
  11.28 seconds with `--json`, and every run found the same components changed, added, removed and the same
  ([compare-benchmark.md](../research/gate/compare-benchmark.md)) `[bench]`. Every test of the comparison passes
  unchanged, and a test holds that what the analyses kept is what the files resolve into, that the comparison reads it,
  and that it resolves the files where another version made the analysis.
- What an analysis keeps took about 1 MiB of the database for a snapshot of 110,000 files in the benchmark, and nothing
  for a snapshot whose files had the paths of another one `[bench]`. A first version kept the text uncompressed, at
  about 17.5 MiB for each snapshot, more than half of what a snapshot of few changes adds otherwise.
- An analysis that cannot keep what it resolved is not written. The text is written whole, so a snapshot whose text is
  longer than the most characters a text of Node.js can hold fails its analysis: at about 170 characters for each file,
  as in the benchmark, that is some three million files `[my reading]`, thirty times the size of record 0037.
- A comparison of a snapshot analysed by another version, such as one taken before an update of OrgLens and not analysed
  again, resolves it and takes the time it took before. `orglens analyse` of the snapshot keeps it for the next one.
- `orglens impact --base --head` compares two snapshots it has just analysed, so it reads what the two analyses kept.
- Where both sides kept what they resolved, `orglens compare` no longer loads the Salesforce library, which only
  `resolveComponents` loads on that path. How much of the gain that is was not measured.
- A refresh still resolves the classes and Lightning web components of the snapshot before with the library
  (`resolveTypes` of `api/refresh.ts`, record [0133](0133-what-a-refresh-takes-over.md)). It is not changed here.
- A command that only reads, such as `orglens compare`, refuses a database of schema version 18 with `STORE_OUTDATED`,
  as for every migration: a command that writes migrates it.
