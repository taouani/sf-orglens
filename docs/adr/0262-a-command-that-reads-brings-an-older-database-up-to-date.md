# 0262. A command that only reads brings a database of an older version up to date

- Status: Accepted
- Date: 2027-01-01
- Decisions: none (a request of the maintainer of 1 January 2027, made after `orglens snapshots list` ended with
  `STORE_OUTDATED` in a workspace whose database the version before had written: a command that only reads should
  update the database itself, say so in one line and then answer, and refuse only where it cannot write to the file;
  what `status` and `init` say of such a database should be corrected. With the choices the author made in building
  it, which the maintainer can strike)
- Changes: [0026](0026-workspace-database.md), in one point: a read-only open of a database that still needs a
  migration migrates it first, through a connection of its own that writes, unless it is asked to leave the database
  as it is
- Changes: [0044](0044-an-impact-answer.md), in one point: `impact` about one component no longer ends with
  `STORE_OUTDATED` on a database of an older schema. So it is for what
  [0116](0116-the-org-of-each-snapshot.md) and
  [0151](0151-an-analysis-keeps-what-it-resolved-the-files-into.md) say of `compare` and of the other commands that
  only read
- Changes: [0135](0135-a-command-lists-the-snapshots.md) and [0250](0250-a-command-deletes-snapshots.md), in one point
  each: `snapshots list`, and `snapshots delete` without `--yes`, bring such a database up to date

## Context

A migration of the workspace database ran only when a command wrote to it: `snapshot`, `analyse`, `init`, a delete.
A command that only reads opened the database without the ability to write, and refused one of an older schema with
`STORE_OUTDATED` and the hint to run a command that writes ([0026](0026-workspace-database.md),
[0044](0044-an-impact-answer.md)). That was chosen so that a question never changes the workspace.

In use it was the wrong trade. Every version that adds a column makes every workspace of the version before
unreadable to the commands people run first after an update, `status` and `snapshots list`, `impact`, `show`,
`access`, `coverage`, `compare`. The commands the hint named take minutes on a large org. Nothing was lost, but the
error read as if the new version could not use the data of the old one. Two messages were wrong beside it: `status`
showed such a database with no snapshot and "none" for every source, as if the snapshots were gone, and `init`, which
migrates, said that nothing was changed.

A migration is cheap. On a made-up database of 3.6 GB with 3.8 million references (Linux, the public project NPSP
copied twelve times, and random contents), a first `snapshots list` took 2.4 seconds from schema 24 to 25, and 8.3
seconds from schema 18, that of the last published version, to 25. The next one took 0.1 seconds. Most of it is the
check of all references between the tables, which every migration makes. It changes the tables and no snapshot:
nothing is read or analysed again.

## Decision

1. **Every command that opens a database of an older version brings it up to date first, also one that only reads.**
   A read-only open (`openStore` with `readOnly`) that finds such a database closes its connection, opens one that
   writes, which runs the missing migrations as for a command that writes, closes it, and opens the database again
   to read. The store that comes back cannot write, as before, and says in `migrated` what was applied.
2. **The command says so, in one line, before its answer.** The engine tells the client through `onStoreMigrated` of
   `openWorkspace`, and writes `store.migrated` with both versions into the log of the workspace. The command line
   prints one line with both versions where it prints the progress of a command: on the standard error stream, and
   not at all with `--json`. The answer on the standard output is the same as for a database of today, in both forms.
   A command that writes says the line too. A database that is created is not an older one, and nothing is said of it.
3. **It is refused only where it cannot be done.**
   - Where the file of the database cannot be written, the error of a command that only reads is `STORE_OUTDATED`. Its
     message says that the database is of an older version and cannot be brought up to date because it cannot be
     written, so that nobody has to ask why a command that reads needs to write. `details.reason` holds what the
     system said. Where the folder cannot be written, SQLite cannot create the files it needs beside the database, and
     fails before the version is known: that stays `STORE_FAILED`, as for a database of today
     ([0026](0026-workspace-database.md)). So does a command that writes.
   - Where another command holds the write lock, the command waits for the busy timeout of five seconds and then
     ends with `STORE_BUSY`, as a command that writes does. A migration that another process made meanwhile is found
     done, and nothing is said.
   - Where another process holds the lock of an org or a sandbox, the error is `SNAPSHOT_RUNNING`, and the database
     stays as it was. A process that takes a snapshot of an org holds the lock of its source
     ([0032](0032-reading-an-org.md)), and one that deletes snapshots holds that of every org and sandbox of the
     workspace ([0250](0250-a-command-deletes-snapshots.md)). Each keeps its connection to the database open for as
     long as it runs, which can be an hour. If it is of the older version, it would go on writing rows of the older
     form into a database of the newer one. A process of this version has migrated the database itself, so the
     question does not arise for it. The store asks before it migrates (`beforeMigration`), and the workspace answers
     by looking at the lock files of the data folder (`refuseMigrationWhileHeld`): a lock whose process is alive and
     is not this one refuses, and so does one that cannot be read. No lock is taken. This holds for every command that
     would migrate, also one that writes, which before this record migrated without looking.
4. **`doctor` changes nothing.** It opens the database with `asItIs`, reports one of an older version as `outdated`
   with a warning, as before, and says that the next command that reads or writes brings it up to date. The process
   trial (`trial/process`), whose plan promises that it changes nothing in the workspace it reads, opens it in the same
   way. The `source` commands do not open the database.
5. **`status` brings the database up to date like every command, and says nothing it does not know.** So `outdated`
   is its state only where the migration was refused, and `problem` says why. Where the database could not be read,
   in every state but `ready` and `missing`, `snapshots` of each source is `null` and the table says `not read`,
   where it said `0` and `none`. A database that does not exist holds no snapshot, and `0` stays right for it.
6. **`init` says what it migrated.** Its result has `migrated`, the two versions or `null`, and its text names the
   migration in place of "Nothing was changed".
7. **Making the file smaller no longer writes the schema version.** `snapshots delete` and `snapshots compact` wrote the
   version they had found when they opened the database back into it, to put a page into its log. Where another process
   had migrated the database since, that took the version back while the tables stayed as they were, and every later
   command failed on a migration that was already made. It was possible before this record, and would have become
   likelier by it. They write the mark of the file now, which never changes. No published version has the line.

## Other ways

- **Keep the refusal and name a faster command in the hint**, such as `orglens init`. It keeps the rule that a
  question changes nothing, and keeps the experience that an update breaks the first command. Rejected: the
  maintainer asked for the other.
- **Read a database of an older schema as it is.** Every statement of a command that reads would have to know every
  schema since the first. Rejected: the migrations exist so that one form is read.
- **Migrate a copy and read that.** It leaves the database alone, takes the disk space of the database twice, and
  the next command does it again. Rejected.
- **Say the line on the standard error stream with `--json` too.** A program that takes any output there for a
  failure would fail on it, and the rule of the writer is that `--json` writes nothing there. Rejected. The log of the
  workspace holds the line.
- **A field in the answer of every command.** It changes the shape of every `--json` answer for a thing that happens
  once per update. Rejected. `init`, whose answer is what it changed, has the field.
- **Take the locks of every org for the migration, as a delete does.** A lock is written inside a write transaction of
  the store, which is the store that migrates when it opens. Looking without taking leaves the moment between the
  look and the migration open, in which a process of the older version would have to open the database and begin a
  snapshot. That is named below.

## Consequences

- A workspace is usable by the first command after an update. The hint of `STORE_OUTDATED` no longer names commands.
- A command that only reads can now change the database file, once per update, and needs the right to write to it
  then. A file that may not be written is read by the version that wrote it, and by no version with a newer schema.
- An older version of OrgLens refuses the database after the first command of a newer one, with `STORE_NEWER`, where
  before that took a command that writes. Two versions used in turn on one workspace meet it sooner.
- `snapshots` of a source in the answer of `status` can be `null`. A client that adds the counts has to look.
- The answer of `init` has one more field.
- `snapshot`, `analyse`, `init` and the other commands that write are refused with `SNAPSHOT_RUNNING` where they would
  migrate while another process takes a snapshot of an org. Before, a second `snapshot` of the same org migrated the
  database first and was refused only then.

## What stays

- In a workspace that declares and holds no org and no sandbox, a process that deletes snapshots holds no lock, and the
  database is migrated beside it. It ends well, by point 7, where it is of a version from this record on. A
  build of the days between record [0250](0250-a-command-deletes-snapshots.md) and this one, which was never
  published, takes the schema version back.
- A process of the older version that keeps the database open and holds no lock is not noticed: `analyse`, or a
  snapshot of a repository, which take seconds to a few minutes. It goes on with statements of the older form, which
  fail with `STORE_FAILED` where a table they name changed, and write rows without the new columns where none did.
  That was so for every command that migrates before this record, and is more likely now that more commands do.
- A process of the older version that opens the database and begins a snapshot of an org between the look at the
  locks and the migration is not noticed either.
- A lock file that a process left behind, whose id another process of the machine has since, refuses the migration
  until the file is deleted. The hint names the file. That is so for the lock itself.
- `doctor` says that the next command brings the database up to date. It does not look whether the file can be
  written.

## What is not known

- How long the migrations from before schema 18 take on a large database. Some of them build a table anew and copy its
  rows. A command that only reads then takes that long once, and says its line only when it is done.
- Nothing was run on macOS or Windows by hand. The tests run there.
