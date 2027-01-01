# 0135. A command lists the snapshots

- Status: Accepted
- Date: 2026-12-08
- Decisions: none (asked for by the maintainer on 2026-12-08, with the choices the author made in building it, which
  the maintainer can strike. The command `snapshots list` extends record 0016)
- Changed by: [0250](0250-a-command-deletes-snapshots.md), in one point: `snapshots` has the commands `delete` and `compact` beside `list`
- Changed by: [0262](0262-a-command-that-reads-brings-an-older-database-up-to-date.md), in one point: `snapshots list` brings a database of an older schema up to date

## Context

The maintainer began the test plan of Phase 4 on 2026-12-08 and asked how to list the snapshots that were taken. No
command did. `orglens status` shows how many snapshots of each source ended and which is the latest, and
`coverage --snapshot`, `analyse --snapshot`, `impact --snapshot`, `access --snapshot` and `compare source@number` take
the number of an earlier one, but nothing said which numbers there are. The numbers are shared by every source (the ids of the table
`snapshot`, which only grow, [0026](0026-workspace-database.md)), so the snapshots of one source are
not numbered one after another, and a number of another source ends with `SNAPSHOT_NOT_FOUND`. The only way was to read
the database with SQLite. The maintainer asked for `orglens snapshots list` the same day.

Record [0016](0016-commands-config-and-json-contract.md) fixes the set of commands of the first phases. Record
[0043](0043-a-snapshot-is-analysed-from-its-files.md) added `analyse` to it. This record adds `snapshots list`.

## Decision

1. **`orglens snapshots list [source]`** lists every snapshot the database holds, or every snapshot of the source it
   names, in the order of their numbers (`Workspace.snapshots.list` of the engine, `listSnapshots` of
   `store/snapshots.ts`). `snapshots` is a group of commands, as `source` is, and `list` is its only command. It reads
   only and changes nothing. Its JSON output is `data.snapshots`, which `packages/cli/schemas/output.schema.json`
   describes.
2. **Each snapshot says** its number, its source and the kind of the source, whether `orglens.toml` still declares the
   source, its status, when it began and ended, the versions of the engine and of the Metadata API it was taken with,
   the org it was read from, the commit it holds, the snapshot it refreshed, whether it is the latest of its source, and
   its analysis with the version that made it and how many components and references it found.
3. **The latest is the one a command reads where no number is given**: the latest snapshot of its source that ended
   `complete` or `partial`, as `readSnapshot` and `status` find it. A source has one at most.
4. **Everything the database holds is listed**: also a snapshot of an org that has not ended, one that was given up,
   and one of a source that `orglens.toml` no longer declares (`declared: false`), since `source remove` keeps the
   snapshots of a source. A source that is named is a source `orglens.toml` declares, or one of which the database
   holds a snapshot: the command reads only the database. Every other command refuses a name that is not declared, as
   before. A name that is neither ends with `SOURCE_NOT_FOUND`.
5. **It counts no file.** It reads the rows of the snapshots, of their sources and of their analyses, so that it answers
   at once also where the database holds many large snapshots. How many files a snapshot holds and how large they are
   is shown by `coverage --snapshot`.
6. **A workspace without a database lists no snapshot** and creates none. A database that another version of OrgLens
   wrote is refused as `coverage` refuses it.
7. **The hint of `SNAPSHOT_NOT_FOUND`** for a number that is not one of the source, or a snapshot that was given up,
   names `orglens snapshots list <source>` in the place of `orglens status`, which shows only the latest.
8. **`orglens snapshot list`**, with `snapshot` for `snapshots`, takes a snapshot of a source named `list`, which a
   name can be. Where no such source is declared, the hint of `SOURCE_NOT_FOUND` names `orglens snapshots list`.

Choices of the author that the maintainer can strike: the optional argument `[source]`, which also takes a source
that is no longer declared, the field `declared`, the
fields of the analysis (`components` and `references`, and no number of files), the order by number, and the text
marking the latest snapshot in the column `STATUS` (`complete, latest`).

## Consequences

- A person can see which numbers there are before giving one to another command, and which snapshot each command reads
  without one.
- The command and the field `snapshots` of its JSON output are part of the contract of
  [docs/cli.md](../cli.md#the-list-of-snapshots). Until the first version on npm without a pre-release part, they can
  still change with a pull request that says so.
- Nothing removes a snapshot yet. The list grows with every snapshot, and a policy of what is kept is still open
  (record [0007](0007-immutable-snapshots.md)).
