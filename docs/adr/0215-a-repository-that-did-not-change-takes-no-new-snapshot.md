# 0215. A repository that did not change takes no new snapshot

- Status: Accepted
- Date: 2026-12-20
- Decisions: none (a request of the maintainer of 20 December 2026, made while taking snapshots of a repository of the
  maintainer's in work package 5 of the correctness gate: a snapshot of a Git source should not create a new one where
  the commit is the same as the last one, or where nothing changed, also when the command runs once without `--json`
  and right after with it; with the choices the author made in building it, which the maintainer can strike)
- Changes: [0007](0007-immutable-snapshots.md), in one point: a read of a Git source that holds what the latest
  snapshot of the source holds produces no snapshot, and that snapshot is its result;
  [0120](0120-what-refers-to-the-changes-between-two-commits.md), in point 2: a commit that the latest snapshot of the
  source holds as it is takes no new snapshot

## Context

Record 0007 makes every ingest of a source an immutable snapshot. A snapshot of a repository is quick, so a user runs
`orglens snapshot` again where nothing changed: to see the report as JSON after the text, or the text after the JSON,
or to be sure that a command reads the latest commit. Each run stored a new snapshot of the same files, numbered and
listed by `snapshots list`, and the files of each were stored once, as record 0007 says. The maintainer asked that a
run that reads the same commit, or reads nothing new, take no new snapshot.

The same commit alone does not say that a snapshot holds the same: a source without `ref` reads its folders as they
are on disk, where a file can differ from the commit, and then names no commit at all; the project file and
`.forceignore` of a working tree, the folders of the source in `orglens.toml` and the version of OrgLens decide what a
read holds too. Record 0120 left the question open for `impact --base --head`: a snapshot of the same commit taken
before is not used again, since the layout of the files and the version of the engine can have changed since.

The builds of a pre-release share one version, such as `0.1.0-next.4`, and the maintainer builds `main` between two
runs, so two builds of one version can analyse the same files differently.

## Decision

**After a Git source is read, `snapshot` holds what it read against the latest snapshot of the source. Where both
hold the same, no snapshot is stored: that snapshot is analysed again and is the report, which says so with
`unchanged: true`. `--full` takes a new snapshot all the same. A snapshot of an org or a sandbox is taken as before.**

1. **What is the same.** The latest snapshot of the source, the one that ended `complete` or `partial` and that a
   command reads where no number is given, was read by this version of OrgLens, with the same layout of the project,
   and names the same commit, or none where the folders hold no commit, as the read names it. It holds files of the
   same paths, and each file read now has the SHA-256 of what the snapshot holds of it. The read gives the same issues
   of the stage `read`, with their severity, code, message and details, and as many components of each type, listed
   and read whole. Anything else, such as a folder of the source added or removed, a file that is no metadata, which
   only an issue names, or a file that cannot be read, is a new snapshot (`sameAsLatest` of `api/snapshot.ts`).
2. **The commit is checked first.** The files are read again to be compared only where the commit is the same, also
   where both name none. A read of the folders on disk, where a file differs, reads the files twice: once to compare
   and once to store, which costs the time of one more read of the files.
3. **The snapshot is analysed again**, as `orglens analyse` analyses it, with the layout it keeps: a build that
   analyses otherwise under the same version is seen at once, and the analysis replaces the one it had (record 0043).
   An analysis that fails says that the snapshot is stored and its analysis failed, with its number, as it does for a
   snapshot that was taken.
4. **The report.** `snapshot` returns the report of that snapshot, as `coverage` shows it, with `unchanged: true`. A
   snapshot that is taken has `unchanged: false`, and so has every snapshot of an org or a sandbox. `coverage` and
   `analyse` have no `unchanged`. The text of `snapshot` begins with a line that names the snapshot, says that nothing
   changed, that it was analysed again and that `--full` takes a new one, and is then the report, as for a snapshot
   that was taken. The exit code follows the report: `5` where the snapshot is partial or its analysis incomplete.
5. **`--full`**, which takes every component of an org again, takes a new snapshot of a Git source also where it holds
   what the latest one holds.
6. **Two commits.** `impact --base --head` takes its snapshots as `snapshot --ref` does, so a commit that the latest
   snapshot holds as it is takes no new one. Where the two commits are one, both sides are one snapshot, and no
   component differs. Only the latest snapshot is held against the read: a snapshot of the commit taken before another
   is not used again, as record 0120 says.

Not done: a snapshot other than the latest, of the same commit, used again, which would make the latest snapshot of a
source an older one; a snapshot of an org that changed nothing, which reads the org again in any case and refreshes
the snapshot before it (record 0133); a read of a repository that compares the files without reading them twice.

## Consequences

- Running `orglens snapshot <source>` twice, with or without `--json`, shows the same snapshot, and the database
  holds one.
- A new build of OrgLens of the same version shows what its analysis finds on the same files without a new snapshot,
  and the snapshot keeps the version that read it.
- A script that took a snapshot to have a new number for each run gets the same number where nothing changed. It can
  read `unchanged`, or pass `--full`.
- The report of `snapshot` has one field more than that of `coverage`, which the schema of the output and
  `docs/cli.md` describe.
