# 0250. A command deletes snapshots

- Status: Accepted
- Date: 2026-12-29
- Decisions: none (asked for by the maintainer on 2026-12-29, with the choices the author made in building it, which the
  maintainer can strike. The commands `snapshots delete` and `snapshots compact` extend record 0016)
- Changes: [0007](0007-immutable-snapshots.md), in one point: a snapshot never changes, and can be deleted
- Changes: [0026](0026-workspace-database.md), in three points: a command removes the contents that no snapshot uses, a
  store that only reads sees the state of its opening until it is closed, and the text of `STORE_BUSY` speaks of a
  command, not of a snapshot
- Changes: [0040](0040-components-and-references-in-the-database.md), point 9: a delete removes the versions no snapshot
  holds too
- Changes: [0135](0135-a-command-lists-the-snapshots.md), in one point: the group `snapshots` has three commands
- Changed by: [0262](0262-a-command-that-reads-brings-an-older-database-up-to-date.md), in one point: `snapshots delete` without `--yes` brings a database of an older schema up to date

## Context

Every snapshot stays in the one database of the workspace, and nothing removed one. The maintainer asked on 2026-12-29
whether a snapshot can be deleted, because the database of a workspace had grown to several gigabytes, and said yes to a
command that deletes snapshots by their numbers, with an option that keeps only the last few of each source.

Records 0007 and 0026 had left this open: a retention policy, and the contents that no snapshot uses after a delete. The
overall plan holds the question how many snapshots are kept by default and how old ones are pruned.

What the database holds of a snapshot is of two kinds. Most tables name the snapshot, and their rows go with it. Shared
between snapshots are the content of a file (`blob`), the version of a component with its references
(`component_version`), the key of a component (`component`) and the path of a file (`file_path`).

I measured on made-up databases, filled by the generator of synthetic orgs that the benchmarks use, on Linux with the
SQLite of Node.js:

| Database             | What was deleted | Delete                      | Building the file anew | Size after |
| -------------------- | ---------------- | --------------------------- | ---------------------- | ---------- |
| 391 MB, 3 snapshots  | 1 snapshot       | 1.6 s, of it 1.0 s its rows | 2.0 s                  | 331 MB     |
| 2.8 GiB, 3 snapshots | 1 snapshot       | 16 s for the command, whole | in it                  | 1.9 GiB    |

After the delete in the first of them, 166 of 299,644 keys were used by nothing.

## Decision

1. **`orglens snapshots delete 3 5 7`** deletes the snapshots with these numbers, and
   **`orglens snapshots delete --keep 2`** all but the last two of each source, or with `--source` of one
   (`Workspace.snapshots.delete` of the engine, `api/removal.ts` and `store/removal.ts`).
2. **Nothing is deleted without `--yes`.** Without it the command shows which snapshots would go, what is left of each
   source and which one a command reads then, and the command line that deletes them. It asks no question: a command of
   OrgLens never waits for an answer, and does the same in a script. In the engine it is `dryRun`.
3. **A number deletes any snapshot**: also the latest of a source, one that has not ended, one that was given up and one
   of a source that is no longer declared. What that leaves is what the command shows first. One unknown number refuses
   the whole delete.
4. **`--keep` counts the snapshots that ended complete or partial**, from 1. It deletes the older ones and each one that
   was given up, since no command reads such a one, and never one that has not ended, since the next `snapshot` continues
   it.
5. **A snapshot that one which has not ended refreshes stays** (`SNAPSHOT_IN_USE`): continuing a refresh reads the one it
   refreshes. It goes only together with the other. After a refresh has ended nothing reads the older one, and
   `refreshedFrom` is `null` once it is deleted, as record 0133 says, while `takenOver` keeps its number.
6. **What no snapshot uses goes in the same transaction**: the versions of components with their references, and the
   contents of files. Contents an analysis left when it replaced its resolution go too. Keys and paths stay: few of them
   are unused, the next snapshot names most of them again, and the tables of the references and of the snapshots have no
   index that starts with a key or a path, so removing one would walk them whole. Record 0040 had seen that.
7. **A source goes with its last snapshot**, as if it had never been read. Its name is then free for another org.
8. **The file is made smaller afterwards**, with `VACUUM` and a checkpoint that cuts the log: SQLite keeps the pages of
   what was deleted in the file otherwise. That takes free space for two copies of what is left, one in the temporary
   folder of SQLite and one in the log, and the command checks for it before it starts. It does not start while another
   command reads: the log could not be moved into the file then, and would hold a second copy of the database. Where it
   fails, the delete stays, the command says why and ends with `5`.
9. **`orglens snapshots compact`** does the last step alone. It is what to run after point 8 failed, and it removes what
   no snapshot uses. It has an error of its own for want of space, `STORE_NO_SPACE`.
10. **Both commands hold the lock of every org and sandbox** the workspace declares or the database knows. A snapshot of
    an org writes in many steps over minutes, and would find the database taken. A delete ends with `SNAPSHOT_RUNNING`
    where an org is read, and a snapshot of an org that is begun during a delete ends so too. A snapshot of a repository
    is written in one step and takes no lock. Whichever comes second waits for the busy timeout of the database, five
    seconds, and then ends with `STORE_BUSY`.
11. **A command that only reads sees the database as it was when it opened it.** It asks its questions in one read
    transaction. Before, a snapshot that was deleted while a command read it could give an answer that was wrong and
    called itself complete: nothing deleted a snapshot until now, so nothing showed it.
12. **Nothing is pruned by itself**, and there is no key of the configuration for it. The question of a default in the
    overall plan is answered with: every snapshot is kept until somebody deletes it.

## Other ways

- **Pruning after each snapshot**, by a key such as `keep = 5`: it would delete what somebody may still want to compare
  with, at a moment nobody looks. It can be built on `--keep` later.
- **A question before the delete**, answered with `y`: no command of OrgLens asks one, and a script would wait.
- **`auto_vacuum`**, with which SQLite gives pages back as it goes: it has to be set before the first table, so that a
  database that exists has to be built anew once anyway, and it makes every write more expensive.
- **Compressing what a snapshot holds** better, above all the descriptions of objects, which each snapshot of an org keeps
  as text of its own. It would make a database smaller without a delete. It is a change of the storage format and is not
  part of this record. How much it would save was not measured.

## Consequences

- The commands and their JSON are part of the contract of [docs/cli.md](../cli.md#deleting-snapshots).
- Comparisons and answers that name a deleted snapshot cannot be made again. A repository can be read again at the same
  commit, an org only as it is now.
- The hash of a content and the id of a version can come back. Nothing outside the database holds either.
- A full disk has an error of its own for every command, `STORE_NO_SPACE`. It was `STORE_FAILED` before.
- A command that reads for long keeps the log of the database from being emptied for as long.

## What is not known

- Neither command was run on a database that a snapshot of a real org is in, nor on Windows by hand. The tests run on
  Windows in CI, with small databases.
- An `analyse` of a snapshot that is deleted while it runs fails, since what it writes belongs to nothing any more. I
  read that in the code and did not try it.
- The check of the free space knows the space of a disk and not a quota.
