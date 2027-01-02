# The command line

This page describes the commands of `orglens` that exist today, what they write, and the exit code they end with.
The `--json` output and the exit codes are a contract: scripts, CI jobs and later the local web UI rely on them.
The decision behind the contract is [record 0027](adr/0027-json-envelope-and-exit-codes.md).

OrgLens is in pre-release. The commands below manage a workspace and its configuration, check the login for an org, take
snapshots of orgs, sandboxes and repository folders, and analyse them: a snapshot is analysed for its objects, fields,
validation rules, record types and field sets, with the formulas in them, for its flows, element by element, for its
workflow rules with their actions, for the records of its custom metadata types, for its email templates, report types
and quick actions, for its Apex classes and triggers with their members, and for its named credentials. Its Lightning
web components, Aura components, Visualforce pages and Visualforce components are read in part. `orglens impact` answers
what refers to a component from those types alone. Nothing else of a snapshot is analysed yet, and an answer names the
types it does not cover and those it reads only in part. Reading an org is tested against a mock org. The code that
reads an org was also run against one real Developer Edition org, by a tool of the tests
([`real-org.md`](research/phase-0/real-org.md)). The command `orglens snapshot` itself has not been run against
Salesforce.

## Commands

| Command                                 | What it does                                                                                                                                                                       | Changes                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `orglens init [folder]`                 | Makes a folder a workspace: writes `orglens.toml` and creates the data folder `.orglens`.                                                                                          | The folder                 |
| `orglens source add <name>`             | Declares an org, a sandbox or a set of repository folders in `orglens.toml`.                                                                                                       | `orglens.toml`             |
| `orglens source list`                   | Lists the declared sources.                                                                                                                                                        | Nothing                    |
| `orglens source remove <name>`          | Removes the declaration of a source. Snapshots already taken stay in the database.                                                                                                 | Both configuration files   |
| `orglens source link <name> <login>`    | Chooses the Salesforce CLI login you use for an org or a sandbox.                                                                                                                  | `.orglens/local.toml`      |
| `orglens source check <name>`           | Checks that a source can be read: logs in to an org, or reads the folders of a repository.                                                                                         | No data                    |
| `orglens status`                        | Shows the workspace, the state of its database and the latest snapshot of every source.                                                                                            | No data                    |
| `orglens snapshot <source>`             | Reads a source now, stores its metadata files as a new snapshot, and analyses them. A repository that did not change shows its latest snapshot, analysed again.                    | The database               |
| `orglens snapshots list [source]`       | Lists every snapshot, or those of one source, and marks the latest of each source.                                                                                                 | No data                    |
| `orglens snapshots delete [numbers...]` | Shows which snapshots would be deleted, by their numbers or with `--keep` all but the last ones of each source. With `--yes` it deletes them, and makes the database file smaller. | The database, with `--yes` |
| `orglens snapshots compact`             | Makes the database file smaller without deleting a snapshot.                                                                                                                       | The database               |
| `orglens analyse <source>`              | Analyses a stored snapshot again, from the files it holds. The source is not read.                                                                                                 | The database               |
| `orglens coverage <source>`             | Shows what a snapshot holds per metadata type, what its analysis found, and what went wrong.                                                                                       | No data                    |
| `orglens list <type>`                   | Lists the components of a metadata type that a snapshot holds, all of them or those whose names hold a text.                                                                       | No data                    |
| `orglens impact <component>`            | Shows what refers to a component in a snapshot, directly or through other components.                                                                                              | No data                    |
| `orglens impact --base --head`          | Takes two snapshots of a repository, and shows what refers to each change between them.                                                                                            | The database               |
| `orglens access <component>`            | Shows who is given access to a component, and the Apex that reads or writes it.                                                                                                    | No data                    |
| `orglens show <component>`              | Shows what is inside a component: the members of a class, the fields of an object, the elements of a flow, the entries of a profile, or what its file says.                        | No data                    |
| `orglens compare <first> [second]`      | Holds a snapshot against another: the components it adds, removes and changes.                                                                                                     | No data                    |
| `orglens doctor`                        | Checks Node.js, SQLite, Git, the workspace, its configuration, its database and the logins.                                                                                        | No data                    |

`status`, `snapshots list`, `coverage`, `list`, `impact`, `access`, `show`, `compare` and `doctor` change neither the
configuration nor the content of the database, except `impact` with `--base` and `--head`, which takes two snapshots. `snapshots delete`
changes nothing without `--yes`. These commands open
the database to read it, and SQLite can then create its two helper files beside it (`orglens.db-wal` and
`orglens.db-shm`) and leave them there. Both are in the ignored folder `.orglens`.

`orglens <command> --help` shows the arguments and options of a command. [configuration.md](configuration.md)
describes the file the `source` commands edit and how a command finds its workspace.

What the help texts do not say:

- `init` in a folder that already has an `orglens.toml` never changes that file. It creates what is missing in
  `.orglens` and says so. A database that an older version of OrgLens wrote is brought up to date, and the command
  says that too. With `--name` it is refused there, because the name is set in the file. `init` in a folder
  below an existing workspace is refused too. Both end with `WORKSPACE_EXISTS`.
- `snapshot` of an org or a sandbox takes minutes and says on the standard error stream how far it is. With
  `--json` it says nothing there.
- Only `init`, `snapshot` and `impact` with `--base` and `--head` create the database. `status`, `snapshots list`,
  `coverage`, `list`, `impact` of one component, `access`, `show`, `compare`, `snapshots delete`, `snapshots compact`
  and the `source` commands never create it.
- A database that an older version of OrgLens wrote is brought up to date by the first command that opens it, also by
  one that only reads, such as `snapshots list`, `status`, `impact` or `compare` (decision record 0262). The command
  says so in one line on the standard error stream, before its answer:
  `The workspace database was written by an older version of OrgLens. It was brought up to date: schema version 24 to 25.`
  With `--json` it writes nothing there, and its answer is the same as for a database of today. The log of the
  workspace keeps the line `store.migrated` in both cases. Nothing of a snapshot is lost or read again. An older
  version of OrgLens refuses the database from then on, with `STORE_NEWER`. The `source` commands do not open the
  database, and `doctor` leaves it as it is: it reports such a database as `outdated`, with a warning.
- A database of an older version is not brought up to date in three cases, and a command that needs it ends with an
  error. Where its file cannot be written, the error of a command that only reads is `STORE_OUTDATED`, and says so;
  that of a command that writes is `STORE_FAILED`, and so is every error about a folder that cannot be written. Where
  another command is writing, the command waits five seconds and then ends with `STORE_BUSY`, as a command that writes
  does. Where another process is taking a snapshot of an org or a sandbox, or is deleting snapshots in a workspace that
  has one, the error is `SNAPSHOT_RUNNING`, also for a command that writes: that process can be of the older version,
  keeps the database open until it is done, and would go on writing into a database of another form.
- `status` reports a database that is missing, outdated, newer, foreign or busy as the `state` of the store, and
  still exits with `0`: the command did what it was asked to do. It brings a database of an older version up to date
  as every command does, so `outdated` is the state only where it could not, and `problem` says why. Where the
  database could not be read, in every state but `ready` and `missing`, nothing is known of the snapshots: the table
  says `not read` in place of a count, and `snapshots` of each source is `null` in the JSON, not `0`. `doctor` is
  the command that turns a problem into an exit code.
- `source add`, `source remove` and `source link` take a lock while they change a configuration file, so two of them
  at the same moment do not lose each other's change. A command that finds the lock taken waits for it, and prints
  nothing while it waits. It ends with `WORKSPACE_IO` when the command in front has held the lock for ten seconds,
  or when it has waited thirty seconds in all while several commands took their turn. `details.reason` is then
  `LOCKED`, `details.waitedMs` says how long the command waited, and `details.heldMs` how long the lock it saw last
  had been held, both in milliseconds.
- `source remove` also removes the login that `source link` set for the source from `.orglens/local.toml`.
- `doctor` connects to nothing. Its check `logins` says how many logins the Salesforce CLI has on this machine and
  by which route each org and sandbox of the workspace would be logged in. It names no login and no user, so the
  report can be pasted into an issue. Whether a login still works shows `source check`. The check is a warning
  when a source cannot be logged in, and for two things that are easy to miss because what is not read is not an
  error: a variable that starts with `ORGLENS_JWT_` and is read by no source, such as a misspelled one
  (`details.unreadVariables`, names only), and a login in `.orglens/local.toml` for a source that `orglens.toml`
  no longer declares (`details.unusedLogins`).
- The check `git` of `doctor` is a warning, not a failure, when Git is missing or older than 2.30: folders on disk
  are read without Git.
- `doctor` reports its checks in this order, each with its `id`: `node`, `sqlite`, `sqlite-fallback`, `git`,
  `workspace`, `config`, `store` and `logins`. A check that does not apply, such as `config` where there is no
  workspace, is there with the status `skipped`.
- A reader that closes the pipe early, as in `orglens status | head -1`, ends the command quietly with the exit
  code `1`.

### Snapshots

`orglens snapshot <source>` reads a source now and stores its metadata files. What holds for every kind of source:

- A snapshot never changes the source. A repository is only read: no checkout, no fetch, no file is written into
  it. From an org only metadata is read, never a record.
- Every snapshot gets a number that is never used again. Earlier snapshots stay as they are until you
  [delete](#deleting-snapshots) them. A file that did not
  change between two snapshots is stored once. A repository that holds what its latest snapshot holds takes no new
  one: that one is analysed again and shown ([below](#a-source-of-the-kind-git)).
- A snapshot is `complete` or `partial`. It is partial when something the source should hold could not be read.
  Each such thing is an issue of the severity `error`, and it costs the snapshot that one file, folder, component
  or type and nothing beside it. The snapshot is stored either way, `ok` is `true`, and the exit code is `5`, so
  that a script does not take an incomplete picture for a complete one.
- Issues of the severity `warning` and `info` say what was left out on purpose or is worth knowing. They do not
  make a snapshot partial. A snapshot of an org is judged over the logic tier: what is missing of a type outside
  it is such a warning ([below](#a-source-of-the-kind-org-or-sandbox)).
- A snapshot is analysed as soon as it is stored. `complete` and `partial` say what was read, whatever the
  analysis found. [The analysis of a snapshot](#the-analysis-of-a-snapshot) has its own word for that.

#### The list of snapshots

`orglens snapshots list` lists every snapshot the database holds, and `orglens snapshots list <source>` every snapshot
of one source, in the order of their numbers, which is the order they were begun in (decision record
[0135](adr/0135-a-command-lists-the-snapshots.md)):

```
SNAPSHOT  SOURCE  KIND  STATUS            ENDED                     ANALYSED                READ FROM
#1        repo    git   complete          2026-12-01T09:12:40.118Z  by engine 0.1.0-next.5  commit 4be1c2d0a9
#2        prod    org   partial           2026-12-01T10:02:13.540Z  by engine 0.1.0-next.5  org 00Dxx0000000001EAA
#3        prod    org   complete, latest  2026-12-02T08:41:57.006Z  by engine 0.1.0-next.5  org 00Dxx0000000001EAA, refreshes #2
#4        repo    git   complete, latest  2026-12-02T08:44:30.771Z  by engine 0.1.0-next.5  working tree

A command reads the latest snapshot of a source where no number is given. --snapshot <number>, or <source>@<number> for compare, names another.
```

- The numbers are shared by every source: `repo` above has the snapshots 1 and 4. `--snapshot` of `coverage`,
  `analyse`, `list`, `impact`, `access` and `show`, and `source@number` of `compare`, take only a number of a snapshot of
  the source they name, and end with `SNAPSHOT_NOT_FOUND` otherwise.
- `latest` marks the latest snapshot of each source that ended `complete` or `partial`: the one a command reads where
  no number is given, and the one `status` shows. A source has one at most.
- `ENDED` is `not yet` for a snapshot of an org that has not ended, and a line below the table names it, with the
  command that continues it where the source is declared. The next `snapshot` of the source continues it, or gives it
  up as [further down](#a-source-of-the-kind-org-or-sandbox) says. For a snapshot that was given up (`failed`),
  `ENDED` is when it was given up, which can be long after it stopped. Neither of the two has an analysis, and their
  `ANALYSED` is empty. For any other snapshot it is `no` where it has no analysis, which
  `orglens analyse <source> --snapshot <number>` makes.
- `READ FROM` names the commit a snapshot of a repository holds, or `working tree` where it does not hold exactly one
  commit, and the org a snapshot of an org or a sandbox was read from, with the snapshot it refreshed. A snapshot of an
  org names no org only where its source named none when the database was brought to schema 16 (decision record
  [0116](adr/0116-the-org-of-each-snapshot.md)).
- A snapshot of a source that `orglens.toml` no longer declares is listed too, since `source remove` leaves the
  snapshots in the database, and a line below the table names the source. `snapshots list <source>` takes the name of
  such a source, and every other command refuses it with `SOURCE_NOT_FOUND`. A name that is not declared and of which
  the database holds no snapshot ends with `SOURCE_NOT_FOUND` here too.
- `orglens snapshot list`, without the `s`, takes a snapshot of a source named `list`. Where no such source is
  declared, the hint of `SOURCE_NOT_FOUND` names `orglens snapshots list`.
- A workspace without a database lists no snapshot, and the command does not create one. Where an older version of
  OrgLens wrote the database, the command brings it up to date first, as every command does, and says so.
- The command reads the rows of the snapshots and of their analyses and counts no file, so that it answers at once
  also where the database holds many large snapshots. `coverage <source> --snapshot <number>` shows how many files and
  components one holds.

#### Deleting snapshots

Earlier snapshots stay in the database until you delete them, and its file grows with them.
`orglens snapshots delete` deletes the snapshots you name by their numbers, or with `--keep` all but the last ones of
each source, and then makes the file smaller (decision record
[0250](adr/0250-a-command-deletes-snapshots.md)). Nothing deletes a snapshot by itself. With the four snapshots of the
list above, `orglens snapshots delete --keep 1` prints:

```
2 snapshots would be deleted. Nothing is deleted yet.

SNAPSHOT  SOURCE  KIND  STATUS    ENDED                     READ FROM
#1        repo    git   complete  2026-12-01T09:12:40.118Z  commit 4be1c2d0a9
#2        prod    org   partial   2026-12-01T10:02:13.540Z  org 00Dxx0000000001EAA

1 snapshot of "prod" stays. The latest is still #3.
1 snapshot of "repo" stays. The latest is still #4.
The database file has 1.2 GiB now.
A deleted snapshot cannot be brought back. To delete them, run: orglens snapshots delete --keep 1 --yes
```

- **Nothing is deleted without `--yes`.** The command never asks a question, so that it is the same in a script. With
  `--yes` it works out again what to delete: `--keep` can then mean other snapshots than it showed before, where one was
  taken in between.
- Numbers are given one after another or with commas, and as the list shows them: `3 5 7`, `3,5,7`, `"#3"`. A number
  deletes the snapshot it names, also the latest of its source, one that has not ended and one of a source that
  `orglens.toml` no longer declares. A number the database does not hold ends with `SNAPSHOT_NOT_FOUND`, and none of the
  others is deleted.
- `--keep <number>`, from 1, counts the snapshots of a source that ended `complete` or `partial`. It deletes the older
  ones and every snapshot that was given up, also a later one, and never one that has not ended. `--source <name>` leaves
  the other sources as they are, and takes the name of a source that is no longer declared too.
- A snapshot that one which has not ended refreshes is not deleted (`SNAPSHOT_IN_USE`, with `snapshot`, `source` and
  `refreshedBy` in `details`), unless that one is deleted with it. A refresh that has ended needs the snapshot it
  refreshed no more: what it took over is its own, and its `refreshedFrom` is `null` afterwards.
- With a snapshot go its files, its components with their references, its analysis, and what was asked of the org for it.
  What another snapshot holds too stays. The other snapshots, and the answers about them, are the same as before. The
  number of a deleted snapshot is never used again, and a command that names it ends with `SNAPSHOT_NOT_FOUND`.
- The keys of components and the paths of files stay in the database, also where no snapshot uses them any more. They
  are a small part of it, and the next snapshot of the source names most of them again.
- Where the last snapshot of a source goes, the database forgets the source. Its declaration in `orglens.toml` stays, and
  its next snapshot is as its first: the name is tied to the org that answers then.
- **Making the file smaller needs free space and time.** SQLite builds the database anew: it writes what is left into a
  temporary file and into the log beside the database, and only then cuts the file. So it needs up to twice the size
  the file has afterwards, on one disk or on two, where the folder for temporary files is on another. The command checks
  that first. The delete itself writes into the log before that, up to most of the size of the file where nearly everything
  is deleted. Where the disk is full by then, nothing is deleted (`STORE_NO_SPACE`). On Linux, a made-up database
  of 2.8 GiB took 16 seconds in all to delete one of three snapshots.
- Where the file cannot be made smaller, because a disk has too little space or another command reads the database for
  more than five seconds, the snapshots are deleted all the same. The command says why, and ends with `5`. The next
  snapshot uses the space that is free inside the file, and `orglens snapshots compact` makes the file smaller later. It
  also removes what no snapshot uses, such as what an earlier analysis left, and deletes no snapshot. It ends with
  `STORE_NO_SPACE` or `STORE_BUSY` where it cannot. Where another command begins to read while the file is built anew, the
  log beside it stays as large as a second copy, until `compact` or a command that writes moves it into the file. The
  sizes the command prints count the log.
- Neither command works while a snapshot of an org or a sandbox is taken in the workspace: it ends with
  `SNAPSHOT_RUNNING`, and so does a snapshot of an org that is begun while snapshots are deleted. A snapshot of a
  repository and an `analyse` wait five seconds for a delete, and then end with `STORE_BUSY`. A command that only reads,
  such as `impact` or `compare`, answers from the database as it was when the command opened it: its answer is right also
  where the snapshot is deleted meanwhile.
- Where `--workspace` was given, the command it prints names the workspace too, so that it deletes nothing elsewhere.

The JSON of `snapshots delete` has `deleted` (`false` without `--yes`, and where there was nothing to delete),
`snapshots` (the snapshots that go, each as in `snapshots list`), `sources` (each source they are of: `source`,
`declared`, `left`, how many snapshots of it stay, and `latest`, the one a command reads then, or `null`) and `database`
(`sizeBefore` and `sizeAfter`, in bytes, of the file with its log, and `problem`, why the file was not made smaller, with
the fields of an error, or `null`). That of `snapshots compact` has `sizeBefore` and `sizeAfter`.

#### A source of the kind `git`

The folders of a repository are read as they are on disk, or from a commit when the source has a `ref`.
[configuration.md](configuration.md#how-a-git-source-is-read) says which folders and files are read. The snapshot
is stored in one step: it is there with all its files, or not at all.

- `--ref <ref>` reads the repository at another branch, tag or commit than the `ref` of the source, or at a commit
  where the source reads its working tree. The snapshot holds what the commit holds below the folders of the source,
  with the project file and the `.forceignore` of that commit, and `snapshot.commit` names the commit. It is a
  snapshot of the source like any other: the latest one until the next is taken, so that `impact`, `coverage` and
  `compare` without a number of a snapshot ask it. Nothing in the repository and in `orglens.toml` changes, and
  nothing is fetched: a branch of a remote is named with the remote, such as `origin/main`, and has to be fetched
  first. A name Git does not know ends with `SOURCE_READ_FAILED` (`REF_NOT_FOUND`), and an empty `--ref` with `USAGE`.
  `--ref` for an org or a sandbox ends with `SOURCE_INVALID`
  ([record 0118](adr/0118-a-repository-read-at-another-commit.md)).
- **Where nothing changed, no snapshot is taken** (decision record
  [0215](adr/0215-a-repository-that-did-not-change-takes-no-new-snapshot.md)). After reading the source, `snapshot`
  holds what it read against the latest snapshot of the source. Where that one was read by the same version of
  OrgLens, with the same layout of the project, and holds the same commit, or none where the folders hold no commit,
  files of the same paths and contents, the same issues of the reading and as many components of each type, no
  snapshot is stored. That snapshot is analysed again in its place, as `analyse` does, so that a build of OrgLens that
  analyses otherwise under the same version is seen, and the report is of it. The JSON says so with `unchanged: true`,
  and the text with a line before the report. The exit code follows the report, as for a snapshot that was taken.
  `--full` takes a new snapshot all the same. A run of `snapshot` with `--json` right after one without, or the other
  way, so shows the same snapshot. A commit of the same files is a new snapshot, since a snapshot names its commit,
  and so is a new commit under `--ref` or `ref`.

- **With `org_definitions = true`** in the source, what no file of the repository defines is looked up in the latest
  snapshot of the source it tracks (decision record
  [0254](adr/0254-a-repository-looks-up-missing-definitions-in-its-org.md)): the files of the objects and fields of the
  org, what the org said of its objects, and the list of them. The files of the repository come first, a name the org
  does not know either stays as it is without the setting, and a field that only the org defines is no component of the
  snapshot. The report names the snapshot of the org, in the text and as `analysis.definitionsFrom`, and so does every
  answer about the repository. Where the org has no snapshot, the note `ORG_DEFINITIONS_NOT_FOUND` says so.
  [`configuration.md`](configuration.md#definitions-of-the-org) has the setting.
- The snapshot is partial for: a folder that is declared and does not exist or is not a folder, a folder that
  cannot be listed, a file that cannot be opened, a file or folder with a name that is not UTF-8, a `-meta.xml`
  file the Salesforce library cannot place, an Apex file that belongs to no component.
- Warnings and notes: symbolic links that were not followed, files that `.forceignore` excludes, files that
  belong to no metadata component, a component that is defined in two places, a working tree that differs from
  its commit.
- `snapshot.commit` is the full id of the commit the snapshot was read from, or `null`.
  - For a source with a `ref` it is the commit that name stood for when the snapshot was taken. Everything in the
    snapshot comes from that commit. If the snapshot is partial, it does not hold all of it.
  - For folders read from disk it is the commit that is checked out, and it is given only if the folders hold
    exactly that commit. Compared byte for byte are: every file below the folders that `.forceignore` does not
    exclude, whether it ends up in the snapshot or not, the project file, and every place a `.forceignore` can be
    at. The files are compared a second time when they are stored.
  - Otherwise `commit` is `null`, and an issue of the severity `info` says why. `WORKING_TREE_MODIFIED` lists the
    files that differ. On a machine where Git converts line endings on checkout, that is every text file, and
    the issue says so (`details.onlyLineEndings`). `CHANGED_WHILE_READ` lists files that changed while the
    snapshot was taken. `COMMIT_UNKNOWN` means Git gave no commit, and `details.reason` says why:
    `NOT_A_REPOSITORY`, `NO_COMMIT`, `NOT_TRUSTED` (Git refuses a repository of another user),
    `GIT_NOT_INSTALLED` or `GIT_FAILED`.
- A source that cannot be read at all ends with `SOURCE_READ_FAILED` and stores nothing: no repository, no
  `sfdx-project.json`, an unknown branch, no folder that can be read, a project file or a `.forceignore` that may
  not be opened, a project file that asks for a layout of files this version does not know (`LAYOUT_UNKNOWN`) or
  describes types the Salesforce library refuses (`LAYOUT_INVALID`). `details.reason` says which it was.
- The project file is read for a source with `paths` as well, because it says how the files are laid out. If it
  is not JSON, or its settings for the layout are not built as the library expects, the warning
  `PROJECT_FILE_INVALID` says so and the files are read as Salesforce lays them out.

#### A source of the kind `org` or `sandbox`

The org is read through the Metadata API, with the login described [below](#logins), in three steps. A fourth
asks the Dependency API, and is described [further down](#the-cross-check-of-a-snapshot-of-an-org). A fifth asks
the REST API to describe the objects and for the list of the objects of the org
([below it](#the-descriptions-of-the-objects-of-a-snapshot-of-an-org)).

1. **The inventory.** The org is asked which metadata types it has, and for every type which components. Types
   whose components lie in folders, such as reports, are asked folder by folder. The inventory is what the
   snapshot is measured against.
2. **The retrieve.** Every component is asked for by its name, never by a wildcard, because a wildcard leaves out
   standard objects and components of installed packages without a word. The components are retrieved in chunks of about
   3,000 files, one chunk after the other. A component weighs the files it came back with in the latest snapshot of the
   source, where that was read from the same org, and a chunk holds at most about 200 MB of them, unpacked; a component
   that snapshot did not hand out weighs what its type is estimated at, and a static resource no more than that
   (decision record
   [0165](adr/0165-the-chunks-are-planned-by-the-sizes-of-the-snapshot-before.md)). The note `CHUNKS_SIZED` says which
   snapshot the sizes are of. The files of a chunk are stored as soon as they arrive. A chunk that Salesforce fails,
   which is how it says that a chunk is too large, is tried again in two halves, down to the one component that cannot
   be handed out. The same is done when Salesforce refuses three times to start the retrieve of a chunk, hands out
   something that is not a zip file, or hands out a zip file too large to be read as one text by Node.js, about 400 MB
   (`ANSWER_TOO_LARGE`), or one that does not arrive, in time or at all (`ZIP_NOT_RECEIVED`): Salesforce hands a zip
   file out once, so the same one cannot be asked for again (decision record
   [0221](adr/0221-a-zip-file-that-did-not-arrive-splits-its-retrieve.md)). A chunk of one component has no halves:
   where its zip file does not arrive, its retrieve is started again, three times in all. The retrieve of a chunk that
   a run before started is started once more as a whole when the snapshot is continued, before its halves are tried.
   Each retrieve whose zip file did not arrive counts as one that failed.
3. **The count.** What came back is counted against the inventory, type by type.

The files are stored in the form a repository holds them in (an object with one file per field), under the paths
they have below a package directory, such as `classes/Foo.cls`.

- Four things can be missing: a type whose components the org refused to list (`LISTING_FAILED`), a retrieve
  that failed for a single component, or a chunk whose retrieve was started three times and gave no result
  (`RETRIEVE_FAILED`), a component the org listed that did not come back (`NOT_RETRIEVED`), a file that came back
  and cannot be read as metadata (`RESOLVE_FAILED`). The other types and components are in the snapshot.
- **A snapshot of an org is judged over the logic tier.** Every type the org lists is read. The snapshot is
  partial when one of the four things is missing of a type of the logic tier: the issue is an `error`. Of any
  other type the same issue is a `warning`. Its message ends with a sentence that says it is outside the logic
  tier and does not make the snapshot partial, the snapshot is `complete`, and the exit code is `0`. The first
  line of the report then says "is complete for the logic tier", and after the numbers: "Something of other
  types is missing, and the warnings below say what." A file of a type that the Salesforce library does not know,
  outside the tier, is no warning but a note (`info`), since nobody can make OrgLens read it: the report counts those
  files on a line of their own (decision record
  [0253](adr/0253-what-nobody-can-change-is-no-warning.md)). The first line then points to "the lines below", or to
  "the warnings and the lines below" where both are there. A script that needs every type reads the issues: each of
  the four carries `details.tier`, which is `logic` or `other`. A snapshot keeps the judgement of the version
  that took it, also where an older list of the tier was shorter: the line says what that version judged
  (decision record 0068).

  The types of the logic tier are:

  `ApexClass`, `ApexComponent`, `ApexPage`, `ApexTrigger`, `AuraDefinitionBundle`, `CustomApplication`, `CustomField`,
  `CustomLabel`, `CustomLabels`, `CustomMetadata`, `CustomObject`, `CustomPermission`, `EmailTemplate`, `FieldSet`,
  `Flow`, `GlobalValueSet`, `Layout`, `LightningComponentBundle`, `MutingPermissionSet`, `NamedCredential`,
  `PermissionSet`, `PermissionSetGroup`, `Profile`, `QuickAction`, `RecordType`, `ReportType`, `ValidationRule`,
  `Workflow`, `WorkflowAlert`, `WorkflowFieldUpdate`, `WorkflowOutboundMessage`, `WorkflowRule`, `WorkflowTask`.

  Every type an analyser reads is in the list, among them the email alerts, field updates, outbound messages and tasks
  of a workflow rule, and a type joins it with the version that analyses it. The other actions of a workflow rule, such
  as `WorkflowFlowAutomation`, are not analysed and are outside the tier. A folder of email templates, `EmailFolder`, is
  outside the tier too, although its templates are in it (decision record 0077). An org is asked for those folders
  under two names, `EmailFolder` and `EmailTemplateFolder`, since it lists the folders of Lightning email templates
  only under the second, and a folder of either is counted as an `EmailFolder` (decision record 0227). A Visualforce
  page, `ApexPage`, is in
  the tier since the version that reads pages (decision records 0079 and 0096), and a Visualforce component,
  `ApexComponent`, since the version that reads it as a page (decision record 0198). A muting permission set,
  `MutingPermissionSet`, is in the tier since the version that reads profiles, permission sets and their groups
  (decision record 0125). An application, `CustomApplication`, is in the tier since the version that reads the pages it
  assigns (decision record 0160), and a page layout, `Layout`, since the version that reads what it shows (decision
  record 0228).

  A type is of the tier by its own name. A part of an object that is not in the list, such as a list view, is
  outside it although the object is in it. Four cases need a rule. A retrieve that fails counts against the
  tier if one of its components is of the tier. A file that cannot be read as metadata counts by the types that
  keep their files in its top folder: a file under `reports` is outside the tier, one under `classes` or
  `objects` is in it. Where the Salesforce library knows no type for the folder, the types the org itself
  describes with that folder decide. A file in a folder of no known type, or outside the package that was asked
  for, counts against the tier, because nothing says what it is. And the file of custom labels, `CustomLabels`, is not
  missing when the org lists no custom label: an org without a label lists the file and hands out nothing. The
  issue `NOT_RETRIEVED` is then a warning with `details.holdsNothing` set to `true`, and the first line of the
  report stays that of a complete snapshot. A component of a managed package installed in the org that does not
  come back is no error either: Salesforce does not hand out a protected component of a package, such as a
  protected custom label. Its issue `NOT_RETRIEVED` is a warning with `details.ofPackages` set to `true`, apart
  from the issue about the components of the org's own of the same type, and the first line of the report says
  after the numbers: "Components of managed packages installed in the org are missing, and the warnings below say
  which." Whether such a component bears on an impact answer, the answer says (decision record
  [0076](adr/0076-a-component-is-of-a-package-where-the-org-lists-it-as-one.md)).

  A snapshot that an earlier version took keeps the status that version gave it. A snapshot of a repository is
  not judged by tier: whatever its folders hold and cannot be read makes it partial.

- **Types can be left out.** `exclude_types` of the source in `orglens.toml` names metadata types that a snapshot
  does not read ([configuration.md](configuration.md#a-source-of-kind-org-or-sandbox)). The org is not asked for
  the components of such a type, nor for those of its parts and its folders, and none is retrieved. The report
  has a line for each with `left out` in the column `LISTED`, and the note `TYPES_EXCLUDED` names them. In JSON
  such a type has the `listing` `excluded`. A type of the logic tier cannot be left out: the file is refused. A
  name that cannot be left out for another reason is read, and the warning `TYPE_NOT_EXCLUDED` says why: the org
  describes no such type, the type is a part of another, or it holds the folders of another. A part or a folder
  type that is named beside its owner goes with the owner, without a warning. Leaving a type out does not make a
  snapshot partial. A reference to a component of such a type keeps its name and is not resolved, as for any
  component the snapshot does not hold.

  The cross-check with the Dependency API is not narrowed by the key: Salesforce is asked for the rows of every
  type. One thing can change. Where a type has more rows than one answer holds, the rows are asked for per
  component, with the ids the org listed. A type that was left out has none, so its rows stay cut off and the
  reading is `partial` (`CROSS_CHECK_PARTIAL`) where it could have been `whole`. The rows that are missing then
  are from a type that is not compared.

- Warnings: a type Salesforce describes and never lists, which today is `StandardValueSet` (`TYPE_NOT_READ`), what
  Salesforce remarked about a retrieve (`RETRIEVE_MESSAGES`), files of a retrieve that belong to no component
  (`FILES_NOT_METADATA`), and a file that came back in two retrieves (`FILE_RETRIEVED_TWICE`).
- **Profiles and permission sets are retrieved again, with what they can give access to.** Salesforce hands out a
  profile, a permission set, a permission set group or a muting permission set with the access to the components of
  the same retrieve only, so what a chunk gets of it is a part. After the chunks, a snapshot retrieves every one of
  them that the org lists again, in a retrieve of their own, with every class, page, object, application, custom
  permission, tab, flow, page layout and record type that the chunks brought, also an object the org does not list
  that came for the sake of its fields (decision record
  [0126](adr/0126-the-access-components-are-retrieved-again-after-the-chunks.md)), and with the definition of each
  flow, without which a profile came back from the test org with no entry for a flow (decision record
  [0128](adr/0128-the-access-retrieve-asks-for-the-definitions-of-the-flows.md)). What comes back of the four types
  takes the place of what the chunks held, and nothing else of that retrieve is kept. One whose chunk failed is in
  the snapshot when it comes back, and the failure of a chunk that held nothing else is no longer an error. A
  retrieve that fails is tried in two halves of the four types, each with all the others, with the note
  `CHUNK_SPLIT`, down to one. After as many failures in a row as for chunks, or one retrieve that gives no result
  after as many starts as a chunk, the rest is not asked for. A retrieve of one of them whose zip file did not arrive
  is started again as often too, and then counts as one that failed: the rest is still asked for (decision record
  [0221](adr/0221-a-zip-file-that-did-not-arrive-splits-its-retrieve.md)). The note `ACCESS_RETRIEVED` says what was
  asked for and how long it took. A component of the four types that did not come back keeps what its chunk held: the warning
  `ACCESS_INCOMPLETE` names it, its type has a note, and an impact answer of the snapshot is not complete, for
  `--outgoing` where it holds a component of a type the warning names (decision record
  [0125](adr/0125-what-profiles-and-permission-sets-grant.md)). A snapshot taken with an earlier version keeps the
  warning it has, which names the types only. Where the retrieve holds a flow without its definition, because the
  source leaves `FlowDefinition` out or the definition did not come back, a profile that came back may lack its
  entry for that flow: the warning `FLOW_ACCESS_UNKNOWN` names such profiles and flows, and an impact answer that
  holds one of those flows is not complete, for `--outgoing` one that holds a profile (decision record
  [0129](adr/0129-a-flow-without-its-definition-is-a-warning.md)).
- **Translations are retrieved again, with what they translate.** As far as is known, Salesforce hands out a translation
  with only the entries of the components of the same retrieve, as it hands out a profile. After the retrieve of the
  access components, a snapshot retrieves every translation the org lists (`CustomObjectTranslation`,
  `GlobalValueSetTranslation`, `StandardValueSetTranslation` and `Translations`) again, in retrieves of their own, with
  every application, label, object, link of a page, tab, flow and its definition, value set, page layout, record type,
  action, report type, s-control and file of workflow rules that the snapshot holds, also one that a refresh took over
  (decision record [0161](adr/0161-a-translation-is-retrieved-again-with-what-it-translates.md)). They are split and
  given up as the retrieves of the access components are, with a count of failures of their own, so they cannot cost the
  profiles and permission sets their retrieve. What comes back of a translation takes the place of what its chunk gave,
  also the file of the translation of a field that its chunk gave and that did not come back. A translation of an object
  or of a set of values is kept only where the object or the set came back with it, or the snapshot holds none of that
  name, and a translation only where nothing of the retrieve that cannot be read as metadata is of it. A translation
  that did not come back so keeps what its chunk gave: the warning `TRANSLATIONS_INCOMPLETE` names it and its type has a
  note. The analysis reads no translation, so the warning counts for no impact answer. The note `ACCESS_RETRIEVED` says
  how many translations came back.
- **The settings of the profiles are retrieved again, with the profiles.** Runs 45 and 65 of "Live org" showed a
  password policy (`ProfilePasswordPolicy`) and the settings of a session (`ProfileSessionSetting`) of a profile come
  back otherwise from a chunk that held no profile. After the translations, where the org lists a profile, a snapshot
  retrieves every such setting the org lists again, in retrieves of their own with every profile the snapshot holds,
  also one whose chunk failed and that the retrieve of the access components brought or that a refresh took over, and
  nothing else (decision record
  [0178](adr/0178-the-settings-of-a-profile-are-retrieved-again-with-the-profiles.md)). They are split and given up as
  the translations are, with a count of failures of their own. Where the snapshot holds no profile, they are not asked
  for again. What comes back of a setting takes the place of what its
  chunk gave, and nothing else of those retrieves is kept. A setting that did not come back keeps what its chunk gave:
  the warning `PROFILE_SETTINGS_INCOMPLETE` names it and its type has a note. The analysis reads no setting of a
  profile, so the warning counts for no impact answer. The note `ACCESS_RETRIEVED` says how many settings came back.
- Notes: a chunk, or a retrieve of the active versions of flows, that was split (`CHUNK_SPLIT`), components that
  came back although the org had not listed them, such as an object that came for the sake of its fields
  (`UNLISTED_COMPONENTS`), a snapshot that was continued (`SNAPSHOT_RESUMED`) or given up (`SNAPSHOT_GIVEN_UP`), a
  snapshot that refreshes the one before (`SNAPSHOT_REFRESHED`) or cannot (`SNAPSHOT_NOT_REFRESHED`), and the snapshot
  whose sizes planned the chunks (`CHUNKS_SIZED`).
- **A component of a package can come back without the prefix of the package.** An org lists a Lightning web
  component of a package as `pkg__thing` and hands out the folder `thing`. What comes back under the short name
  counts as the listed component when the retrieve asked for the listed name and not for the short one, the org
  states the prefix as the package of the listed component, the org lists nothing under the short name, the
  listed name did not come back itself in the same retrieve, Salesforce did not remark that it cannot find the
  listed name, and no second component of the retrieve has the same short name. Otherwise the listed component
  stays missing. The one exception to "the org lists nothing under the short name" is in the next point. Only a prefix at the very start of a name is seen, so a part of a component and a component in
  a folder are never taken this way. The files of the snapshot keep the short name. The note
  `RETRIEVED_WITHOUT_PREFIX` says how many components of a type came back that way in one retrieve, so a
  snapshot of many retrieves can hold several for a type.
- **Components that come back under the same name are retrieved apart.** Two packages can each hold a component of
  one name, and a package can hold a copy of a component of the org's own. Salesforce hands out the files of such
  components only once in a retrieve, so they are never in one chunk: those of packages come first by name and the
  org's own one last, the first is where its name puts it, and each further one in a chunk after all the others. A
  component of a package that comes back alone under such a name, as the listed component, is held under the name the
  org lists it with, with the prefix, and its files with it, so that it does not take the place of the other (decision
  record 0138). The note `RETRIEVED_WITHOUT_PREFIX` says so with `details.heldAs` `listed`. A component that came back
  with parts, such as an object, keeps the short name, as a part would have to change its name too, and so do a flow,
  the definition of a flow and a component whose name holds a dot or a slash. Where such a component and the org's own
  one come back under one name, the files of the org's own one are stored last, with `FILE_RETRIEVED_TWICE`, and the
  one of the package stays missing. Names are compared without case, as Salesforce compares them, where a component of
  a package can be held under its listed name, so it is retrieved apart also where its name differs from the other only
  in case. An object, a flow, the definition of a flow and a component with a dot or a slash in its name that differs
  from another only in case is asked for with it, and Salesforce hands out one of the two (decision record 0142). So
  are two components of the org's own whose names differ only in case, whose keys are one: the other one is not handed
  out, and `NOT_RETRIEVED` names it (decision record 0145). The key of a component held under its listed name is that
  name, so a comparison with a snapshot taken while no other component came back under the short name shows it as
  removed and added.
- **A document and what belongs to person accounts come back under another name than the org lists.** An org
  lists a document with the ending of its file, as `Assets/Logo.png`, and the snapshot names it `Assets/Logo`,
  as the Salesforce library does. An org lists what belongs to person accounts under the object `Account`, as
  `Account.Client`, and hands it out under the object `PersonAccount`, as `PersonAccount.Client`. That was seen
  for a record type, a matching rule and a duplicate rule, and the rule holds for every type. What comes back
  under the other name counts as the listed component under the conditions of a component of a package: the org
  lists nothing under the name that came back, the retrieve did not ask for that name, the listed name did not
  come back itself in the same retrieve, Salesforce did not remark that it cannot find the listed name, and no
  second listed name can stand for what came back in the same retrieve. For a document, the retrieve asked for
  the listed name. For person accounts, it asked for the listed name, or for no
  component of the type at all, as it is with a record type, which comes with its object. Otherwise the listed
  component stays missing. The files and the keys of the snapshot keep the name that came back, so an impact
  question names a record type of person accounts as `PersonAccount.Client`. The note
  `RETRIEVED_UNDER_ANOTHER_NAME` says how many components of a type came back that way in one retrieve, and why
  in `details.reason`: `file-ending` or `person-account`. Not verified on an org.
- **A report, a dashboard and their folders come back under the whole path of their folders.** An org lists a
  folder that lies in a folder by its own name, as `Quarterly`, and a report in it with that folder only, as
  `Quarterly/Revenue`. It hands both out under the whole path, as `Finance/Quarterly` and
  `Finance/Quarterly/Revenue`, and the snapshot names them so, as a repository does. What comes back under the
  whole path counts as the listed component under the same conditions, where the listed name is an end of the
  name that came back, behind one of its slashes. For a report, a dashboard or an email template, the retrieve asked for
  the listed name. A folder is asked for under the type of what it holds, so for a folder the retrieve asked for no
  component of the type of the folder, and a remark of Salesforce that it cannot find the folder is read under the type
  of what it holds. Where two components that came back in one retrieve stand for one listed name, such as two folders
  of one name in two folders, neither counts as it: the listed one stays missing. This is done for the types `Report`,
  `Dashboard`, `ReportFolder` and `DashboardFolder`, and for `EmailTemplate` and `EmailFolder`, since a folder of
  Lightning email templates can lie in another (decision record 0227). The note `RETRIEVED_UNDER_ANOTHER_NAME` has the
  reason `folder-path` for them. Not verified on an org, and for email templates no org was seen to hand one out so.
- **A part is asked for by its own name when Salesforce cannot find its parent.** A field comes with its object,
  so a retrieve names the object, also when the org lists the field and not the object. When Salesforce remarks
  that it cannot find such an object, the fields, record types and other parts of it that the org lists are
  asked for by their own names in one more retrieve. The note `PARTS_ASKED_BY_NAME` says so. The file that
  comes back is the file of the object, so the object counts among the components that came back although the
  org had not listed them. It is expected to hold those parts and nothing else of the object. A part that
  Salesforce cannot find by its own name either stays missing. Nothing of this is done for an object the org
  lists: then the object is what is missing. Nor is it done for a parent whose parts stay in its one file, such
  as the rules of a workflow. On the one real org this was run against, Salesforce could not find the parts by
  their own names either, and they stayed missing. A real org that hands such a part out was not seen.
- **The active version of a flow is fetched by its number.** An org hands out the latest version of a flow, which
  can be a draft while an older version runs. Where the file of a flow names a state other than `Active` and the
  file of its definition (`FlowDefinition`) names an active version, the flow is asked for once more as
  `<flow>-<number>`, and the file that comes back is stored under the path of the flow if it says that it is
  active (decision records [0060](adr/0060-the-active-version-of-a-flow-is-analysed.md) and
  [0062](adr/0062-the-active-version-of-a-flow-is-fetched-by-its-number.md)). The note `FLOW_NEWER_VERSION` says
  that the flow has a newer version that is not analysed. If the active version does not come back, the flow is
  not in the snapshot at all: the newer version is not analysed in its place, the error `NOT_RETRIEVED` makes
  the snapshot partial, and the note `ACTIVE_FLOW_NOT_RETRIEVED` says why. A flow that is not active and has no
  definition in the snapshot, or that the org lists under another name than that of its file, is kept as it
  came, with the warning `FLOW_VERSION_UNKNOWN`. A source whose `exclude_types` leaves out `FlowDefinition` has
  no definition of any flow, so every flow whose latest version is not active is kept that way. A flow whose
  definition names no active version is kept as it came, without a word: it has no active version to ask for.
  The versions are asked for with the care a chunk gets: a start the org refuses is asked for again, a job that
  gives no result is started again, and so is the retrieve of one version whose zip file did not arrive, a retrieve
  that fails is tried in two halves with the note `CHUNK_SPLIT`, and the snapshot stops after as many failures in a
  row as for chunks. A job that does not end in 30 minutes is
  started again at once, where the job of a chunk stops the snapshot: the job of a version is not kept, so a
  continued snapshot could not wait for it. A snapshot of a repository holds the file the repository holds.
- **A snapshot that is interrupted is continued.** The database says at every moment how far a snapshot is. When
  the command is stopped, the network goes away, the login expires or Salesforce stops answering, the snapshot
  stays in the database as unfinished: `status` shows it, and `coverage` and "the latest snapshot" do not count it.
  The next `orglens snapshot <source>` picks it up where it stopped. It asks Salesforce for the retrieve that was
  running, and does not ask again what the org holds. A snapshot that was continued was read from the org at more
  than one time, and an issue says so.
- `--restart` gives the unfinished snapshot up and takes a new one. The snapshot that was given up keeps its
  number and gets the status `failed`. An unfinished snapshot that another version of OrgLens began is given up in
  the same way, without the option.
- **A snapshot refreshes the one before** (decision records
  [0106](adr/0106-a-snapshot-of-an-org-can-refresh-the-one-before.md) and
  [0133](adr/0133-what-a-refresh-takes-over.md)). Where the latest snapshot of the source that ended, complete or
  partial, was read from the same org, by the same version of OrgLens and with the same version of the Metadata API, the
  org is listed as before, and a component of one of 15 types that the org lists with the id and the date of change it
  had then is not retrieved: its files are taken over from that snapshot, which costs nothing in the database. The 15
  types are `ApexClass`, `ApexComponent`, `ApexPage`, `ApexTrigger`, `AuraDefinitionBundle`, `CustomApplication`,
  `CustomPermission`, `EmailFolder`, `EmailTemplate`, `ExternalCredential`, `FlexiPage`, `LightningComponentBundle`,
  `NamedCredential`, `QuickAction` and `ReportType`: the types whose date moved with a change in the test org, and that
  are retrieved on their own, not as a part of the file of another component, but the profile (decision record
  [0175](adr/0175-a-refresh-takes-over-the-types-whose-dates-moved-in-run-60.md)). Every other component is retrieved as
  in a whole snapshot: a component of another type, one the org lists with a new id or without a date, one that did not
  come back then, and one of a managed package installed in the org, in chunks planned of them alone. The fields and
  rules of an object come with their object, which is retrieved every time, as are the labels and the workflow rules.
  The profiles, permission sets, permission set groups and muting permission sets are taken over all together, and not
  retrieved again with what they can give access to, where the snapshot before retrieved them whole (`ACCESS_RETRIEVED`
  and no `ACCESS_INCOMPLETE`), the org lists each of them with the id and the date of change it had then, and the org
  lists the components they can give access to, the fields, the definitions of flows and the installed packages as it
  did then, by name and id, and an installed package also by its date, which it must list (decision record
  [0177](adr/0177-a-refresh-takes-over-the-access-components.md)). Where the refresh then retrieved other components
  they can give access to than the snapshot before, such as a class the org did not hand out for one of the two, it
  retrieves them after all. Otherwise all of them are retrieved again, as in a whole snapshot. Whether the date of a
  profile or a permission set moves where access is given from the other side, such as the field-level security set on
  the page of a field, was not measured: where it does not, a refresh holds the access settings of the snapshot before,
  and `--full` reads them again. The translations are retrieved again every time, and so are the settings of the
  profiles, with the profiles it took over. The cross-check keeps the rows of the Dependency API of each component the
  refresh took over whose rows the snapshot before read whole, and holds them against the answers of the org (decision
  record [0179](adr/0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md)). The analysis reads
  the whole new snapshot. The note `SNAPSHOT_REFRESHED` names the snapshot that was refreshed (`details.snapshot`), counts per type what was taken over
  (`details.types`, `details.takenOver`), and says what became of the profiles and permission sets: `details.access` is
  `taken-over`, `retrieved` or `none`, where the org lists none of them. Where they were retrieved, `details.accessWhy`
  says why, `not-retrieved-before` (the snapshot before did not retrieve them whole, or does not hold one of them under
  the name the org lists it with, or holds one the org does not list), `not-listed` (the org did not list one of the
  types as it did then, or the source leaves the installed packages out), `changed` (the org lists one of them with
  another id or date, or without an id or a date, or an installed package without a date), `added-or-removed` (the org
  lists one of them, or a component they can give access to, that it did not list then, or no longer lists one, or lists
  one with another id, or an installed package with another date) or `retrieved-apart` (the refresh retrieved a
  component they can give access to that the snapshot before did not, or the other way round), and
  `details.accessFirst` names a component, as `Type Name`, or the type: the first of what the check found, or, for a
  snapshot before without `ACCESS_RETRIEVED` or with `ACCESS_INCOMPLETE`, the first component of the four types. A snapshot taken before that record has none of the three. The note of the type in the first table says how
  many of its components were taken over, and the JSON has `refreshedFrom` and `takenOver` in `snapshot`. Where the
  snapshot before cannot be refreshed, the note `SNAPSHOT_NOT_REFRESHED` says why, and every component is retrieved. A
  refresh trusts the date: a component whose file changed while the org kept its date is taken over as it was. `--full`
  retrieves every component, and the next snapshot refreshes that one. A snapshot that is continued keeps what it took
  over when it began. With `--full`, an interrupted snapshot that refreshes another is given up (`SNAPSHOT_GIVEN_UP`)
  and a whole one is taken. Where the retrieve of the profiles and permission sets fails, a profile is kept as its chunk
  brought it, and so it can name fewer classes, pages, applications and custom permissions in a refresh than in a whole
  snapshot, since those taken over are in no chunk: `ACCESS_INCOMPLETE` names it in both. So it is with a translation
  whose retrieve fails, which can lack the entries of an application, a quick action or a report type that was taken
  over: `TRANSLATIONS_INCOMPLETE` names it.
- One snapshot of a source is taken at a time, and none while snapshots are deleted. A second command for the same
  source ends with `SNAPSHOT_RUNNING` and changes nothing. The lock is the file `.orglens/snapshot-<source>.lock`, which holds the id of the process.
  A lock whose process no longer exists is taken over.
- The name of a source stands for one org. The first snapshot ties the name to the org that answered, also when
  the source declares no `org_id`. A later login that reaches another org is refused with `ORG_MISMATCH`, but for
  a sandbox after its refresh, as the next point says.
- A sandbox gets a new org id when it is refreshed. A source of the kind `sandbox` takes the new org once `org_id` in
  `orglens.toml` names it: the next snapshot is of the new org, and the snapshots of the old org stay, each with the
  id of its org (`orgId` in the JSON of `orglens compare`). A snapshot of the old org that was interrupted is given
  up, not continued. Until `org_id` names the new org, a snapshot of the sandbox is refused:
  - where the source declares no `org_id`, with `ORG_MISMATCH`, and the hint gives the line to write;
  - where `org_id` names the old org, with `ORG_MISMATCH` for a linked login or a login with a key of the new org,
    and with `LOGIN_FAILED` where the Salesforce CLI holds no login of the old org any more, as after a new login to
    the sandbox. Both hints say that a sandbox has a new org id after its refresh.

  A source of the kind `org` always keeps its org.

- A snapshot is read with one API version from start to end: the newest the org offers when the snapshot is
  begun. `snapshot.apiVersion` says which.
- Every request to the Metadata API gives up when its answer is not complete within 60 seconds, or 10 minutes for
  the request that fetches the files of a chunk. A request that got no answer, or whose answer broke off, is made
  again twice. No request to the Metadata API follows a redirect. A retrieve that Salesforce does not end within
  30 minutes stops the command, and the next run asks for the same retrieve again. If it does not end then
  either, it is started anew. A chunk is started three times in all before it is given up.
- Only metadata is read. OrgLens makes no request for a record. Through the Tooling API it queries three objects:
  `MetadataComponentDependency`, which says which component refers to which, `FlowDefinition`, which names the active
  and the latest version of each flow (decision record 0067), and `Flow`, which names every version of a flow (decision
  record 0078). Through the REST API it asks for the description of each object the snapshot holds a file of, and of
  each object its flows read that the org lists and the snapshot holds no file of
  (`/services/data/v<version>/sobjects/<object>/describe`, decision records 0085 and 0207): its fields, their types, the
  objects a lookup points at and the child relationships. A description says what an object holds and no value of a
  record. It also asks once for the list of the objects of the org (`/services/data/v<version>/sobjects`, decision
  record 0168), and once more after the descriptions where the org gave none (decision record 0211), which names them
  and holds no record. One thing is not in its hands: when the session of a Salesforce CLI login expires while a
  snapshot is taken, the Salesforce library renews it and asks the org about the org itself (decision record 0031 names
  the requests).
- What stops the command, with the snapshot left to be continued: `LOGIN_FAILED` with the reason
  `SESSION_EXPIRED` or `ORG_UNREACHABLE`, `WORKSPACE_IO` when the work folder cannot be written, and
  `SOURCE_READ_FAILED` with the reason `REQUEST_REFUSED` (the org said no for a reason that holds whatever is
  asked for, such as a used-up limit of requests, and `details.code` is its code), `RETRIEVE_TOO_SLOW`, or
  `RETRIEVES_FAILING` (20 retrieves in a row failed, and `details.code` is the code of the last one, or `null`).
  `details.snapshot` is the number of the unfinished snapshot. `WORKSPACE_IO` has the reason `WORK_FOLDER_CHANGED`
  where the files of a retrieve could not be converted and the project file OrgLens wrote into the work folder, below
  `.orglens/tmp`, is gone: something else changed the folder while the retrieve was unpacked in it.
- While the org is asked what it holds, the same refusal ends the command before a snapshot is stored. So does an
  org that refuses more than half of its listings.
- A login that fails before anything was read ends with `LOGIN_FAILED` or `ORG_MISMATCH` and stores nothing.
- The user of the login needs a permission for the Metadata API. Without it the org refuses the first request,
  and the command ends with `SOURCE_READ_FAILED` (`REQUEST_REFUSED`).
  [configuration.md](configuration.md#a-login-with-a-key-for-a-job-without-a-person) names the permissions.

While an org is read, lines like these go to the standard error stream:

```
Logged in to the org of "prod". It is read with API version 66.0.
Asking the org what it holds: 240 of 312 requests answered.
Snapshot #4: the org lists 11862 components. They are retrieved in 9 chunks.
Snapshot #4: 1 of 9 chunks is stored.
Snapshot #4: every chunk is stored. Retrieving 318 profiles, permission sets and groups again, with 4207 components they can give access to.
Snapshot #4: every chunk is done. Asking the Dependency API of Salesforce which references it knows.
Snapshot #4: the Dependency API gave 5412 rows so far, in 38 requests.
Snapshot #4: asking the org to describe the 612 objects the snapshot holds a file of or its flows read.
Snapshot #4: 240 of 612 objects are described.
Snapshot #4: its files are stored. Analysing them.
```

A line about the rows so far, and one about the objects described so far, comes at most every five seconds, so an
org that is done with one request has none. With `--no-cross-check` the lines about the Dependency API are not there.
A snapshot that holds no object asks for no description and has no line about them. Where the org gave the list of its
objects only when it was asked again after the descriptions, a line says so and how many objects its flows read are
described too, and the count goes on (decision record 0211). Where the reading of the Dependency API stopped because
the org could not be reached or did not answer in time, a line after the descriptions says that it is asked again,
and the lines about the rows count from the start (decision record 0212). An org that lists no profile, permission set, group, muting
permission set or translation has no line about retrieving them again, and one that lists translations says how many
(decision record 0161). One that lists profiles and settings of profiles says how many settings are retrieved again with
the profiles, also where nothing else is (decision record 0178).

The files of an org are always in the standard form of a Salesforce project, whatever `sfdx-project.json` of the
folder the command runs in says about the form of labels or permission sets.

Not verified against a real org yet: which types real orgs refuse to list, how Salesforce words the failure of a
retrieve that is too large, folders inside folders, and whether the names in a retrieve always equal the names
the org listed. The mock org the tests use is built from the fixture project, and was also built once from each
of three public codebases.

#### The analysis of a snapshot

The analysis finds the components that the files of a snapshot make up, and which component refers to which. Today it
reads objects, fields and validation rules: the names written in their XML, and the formula of a field, its default
value and the condition of a rule. It reads flows too: every element and resource of a flow is a component of its own,
named `<flow>.<element>`, with the fields and objects it reads, writes or names, in a value, in the name of a resource
with a path, in a formula or in a merge field of a text, and what an action runs: a flow, an email alert, an outbound
message, a quick action, an Aura or a Lightning web component, a prompt template and the definition of a batch job
(decision records [0164](adr/0164-a-flow-action-of-another-kind-refers-to-what-it-runs.md) and
[0222](adr/0222-a-flow-that-runs-a-batch-job-refers-to-its-definition.md)). The name of a screen action is a resource of
its flow, which holds what the flow it runs gives back, also by its first 60 characters where it is longer (decision
record [0166](adr/0166-a-screen-action-the-object-name-and-the-icon-of-a-quick-action.md)). A record variable and a
transform that makes a record refer to the object they declare (decision record
[0196](adr/0196-a-record-variable-of-a-flow-names-its-object.md)), and the rows a user selected in a data table of a
screen are records of the object of its type (decision record
[0197](adr/0197-the-rows-a-data-table-of-a-screen-gives-back.md)). What an external service gives a flow holds no record,
so the names of its answer give nothing, and an item of a list, `Get_Lines[$EachItem].Quantity__c`, is a record of the
object of the list (decision record [0256](adr/0256-small-forms-in-flows-layouts-and-modules-are-read.md)). It
reads workflow rules:
each rule, field update, email alert, outbound message and task of a file of workflow rules is a component that the file
contains, with the fields in the criteria and the formula of a rule, the actions it starts and the date fields its time
triggers count from, the field an update writes, also on the parent of the record, the fields in its formula, the fields
an outbound message sends, the fields and the email template an alert names, and the date field the due date of a task
counts from. It reads record types, with the picklist fields whose values they limit, the values they allow and their
business process, and field sets, with every field they list, also across a relationship. It reads records of custom
metadata types: the type, each field a record gives a value, and what a value names. That is an object or a field where
the field is a relationship to the definition of one, and a record of another type where it is a relationship to that
type. It is a field, at the tier `probable`, where a text field holds exactly `Object.Field`, exactly the name of a
field of an object that the same record names in a relationship, or exactly a field as an account shows it, such as
`Level__pc`, which names the field `Level__c` of the contact, and a file of the snapshot defines that field. A value of
a field that no file the snapshot read defines is read as a text where the file of the record gives it the type
`xsd:string` (decision record [0224](adr/0224-a-custom-metadata-value-is-a-text-where-no-file-defines-its-field.md)).
One name can also be what a relationship holds, so it keeps the warning `NAME_NOT_READ`, whatever it names as a text,
unless it is a field as an account shows it that the snapshot holds. A value of no type of such a field, one name or two
joined by a dot, is the warning and is not read. A value the file gives a type that is no text names nothing. Of an
object itself, it reads the name of the page or component that overrides one of its actions, such as the Lightning page
of its records: the page itself is not read. It reads the merge fields of an email template, in its subject and in its
body, which is a file of its own and no XML, in the forms of a classic, a Lightning and a Visualforce template, also
where a merge field holds a formula. A merge field of a record is read where the template says which object the record
is of. A Lightning template says it with the first name of the merge field, `{{{Case.Subject}}}` or `{{Case.Subject}}`,
whatever its related record is of: the name is read as an object where the snapshot knows an object of that name, and a
merge field of a path whose first name it knows no object of is the warning `NAME_NOT_READ`, but a link to a record,
`{{{Name.Link}}}`, which names no field (decision record
[0229](adr/0229-a-lightning-email-template-names-objects-by-name-and-an-asset-file.md)). A field alone after the
recipient of a Lightning template, who is a contact, a lead or a user, is read on each of the
three that a file, the description of the org or the model of the standard objects that the engine ships defines it on,
`possible` (decision records [0167](adr/0167-a-field-of-the-recipient-of-a-lightning-template.md) and
[0187](adr/0187-the-engine-ships-a-model-of-the-standard-objects.md)): where none does, where one may have it and
nothing says whether, as a field the model lacks of an object the org did not describe, and through a relationship of
the recipient, it is not followed. It also reads the object a template is written for, its letterhead and the documents it
attaches, the asset file its body names by `/file-asset/Name`, `/file-asset-public/Name` or `{[devName:Name]}`
(`address`, `probable`), where the name ends with the address or is all that stands in the brackets, with the warning
`NAME_NOT_READ` for an address or such a name in a form that is not known here, and each Visualforce component the
markup of a Visualforce template holds as a tag `<c:Name>`, in any case. A
tag of a namespace that is neither `c` nor one of Salesforce, a tag `<c:...>` whose name is not built like the name of a
component, and a comment, a tag or a section of CDATA of the markup that is not closed, after which no tag is read, are
the warning `NAME_NOT_READ`. The merge fields of the body are read whole all the same. It reads report types: the
object, the lookup field behind each child relationship a report type joins, also where the join names it as
`Case$OwnerId`, or the object where the join says no more, such as `Activities`, and each field it lists. A column of the
campaign history of a contact, a lead or an account is a field of the campaign member or of the campaign, and of both, `possible`,
where both have one of that name (decision record
[0252](adr/0252-the-joins-of-a-report-type-and-the-campaign-history.md)). It reads quick
actions: the object and the record type of the records an action creates, each field it sets and the lookup to the
record it runs on, the names in the formula of a value it sets, the fields its layout shows, which it also sets where
the user types in them, the email template it starts with, the flow, component, page or canvas app it opens, and the
static resource it shows as its icon (`icon`, decision record
[0166](adr/0166-a-screen-action-the-object-name-and-the-icon-of-a-quick-action.md)). It reads Apex classes and triggers:
each method, constructor, property, variable and inner class is a component that its class contains, with the objects
and fields its code reads, writes and queries, also where a query is built from texts, the methods and classes it calls,
also through an interface or an override, the names of fields and objects in its texts, and the named credential of a
callout. An Apex action of a flow calls the invocable method of its class, and a parameter of the action writes or reads
the invocable variable of its name. Where the flow stores the results of the action itself, the names after a result are
followed from the object of the record it holds, also where an element writes or deletes that record. It reads Lightning
web components, Aura components, Visualforce pages and Visualforce components in part: what a component imports, the
components the selectors of its style sheets name, the tags of its templates and the attributes of base components that
name an object or a field, the controller, methods, labels and components an Aura component names and the bundle of the
tokens its style sheets use, the controller, extensions and standard controller of a page, and the controller and
extensions of a Visualforce component, with the Visualforce components a page or a component holds, the pages it
includes and the static resources, pages and labels of their expressions. What any other expression or a text of them
names is not read. Every other type is stored and not analysed yet. Decision record
[0043](adr/0043-a-snapshot-is-analysed-from-its-files.md) has the rules, records
[0041](adr/0041-components-and-names-written-in-xml.md), [0042](adr/0042-the-names-in-a-formula.md),
[0061](adr/0061-the-elements-of-a-flow.md), [0063](adr/0063-the-parts-of-a-file-of-workflow-rules.md),
[0065](adr/0065-record-types-field-sets-and-records-of-custom-metadata.md),
[0070](adr/0070-an-object-refers-to-what-overrides-its-actions.md),
[0077](adr/0077-email-templates-report-types-and-quick-actions.md),
[0084](adr/0084-the-members-of-a-class-are-components.md) to [0097](adr/0097-callouts-and-named-credentials.md) and
[0101](adr/0101-the-answers-read-apex-and-components-and-pages-in-part.md) and
[0102](adr/0102-an-apex-action-of-a-flow-calls-its-invocable-method.md) say what is read and what is not.

- A snapshot is analysed from the files it holds, not from the source. `orglens snapshot` does it after the
  snapshot is stored, also for a snapshot of an org that was interrupted and continued.
- `orglens analyse <source>` analyses the latest snapshot of a source again, or the one given with
  `--snapshot <number>`. The source is not read, and no login is needed. The analysis the snapshot had is
  replaced, and nothing else of the snapshot changes. Use it after an update of OrgLens that analyses more, and
  for a snapshot that an older version took and did not analyse. It migrates a database that an older version
  wrote.
- An analysis is complete or incomplete. It is incomplete when an issue of the analysis has the severity
  `error`: a file of the snapshot could not be read as XML or does not hold what its name says, a component
  could not be analysed, or a file of the snapshot belongs to no component as this version reads it. Each such
  issue costs the analysis that one file or component. For a snapshot of an org there is one more: a reference
  that Salesforce reports and the analysis did not find
  ([the cross-check](#the-cross-check-of-a-snapshot-of-an-org)). `snapshot` and `analyse` then end with the exit
  code `5`, with `ok: true`.
- A warning of the analysis says that a name was not read, a path of names was not followed to its end, or a
  formula was not read as a whole. The analysis is complete all the same: what it did not find is counted and
  shown, and an answer that rests on it has to say so.
- If the analysis fails as a whole, which a full disk or a fault of OrgLens can cause, the snapshot stays as it
  was stored, without an analysis, or with the one it had. The command ends with the error of the failure. Its
  message says that the snapshot is stored, its hint how to analyse it, and `details.snapshot` its number.
- `analyse` refuses a snapshot of an org that has not ended or was given up, with `SNAPSHOT_NOT_FOUND` and the
  state of the snapshot in `details.status`.
- A project file can change which files make up which component, with `sourceBehaviorOptions` (or the older
  `registryPresets`) and `registryCustomizations`. A snapshot of a repository keeps what its own project file
  said when it was read: the one on disk, or the one of the commit for a source with `ref`. Its files are
  analysed with that, whenever and from whatever folder `analyse` runs. A later change of the project file is
  not applied to a snapshot that is stored. The files of an org are read as Salesforce lays them out.
- A snapshot in a database of schema version 3 or older keeps nothing of the kind, and its files are analysed
  as Salesforce lays them out. For a repository whose project changes the layout, take a new snapshot.

Not verified: the maintainer took a snapshot of a large org once, with the pre-release 0.1.0-next.1, and the
command analysed it (record 0069). What the analysis found there was not held against the org by hand. The test
org is read by a tool of the tests.

#### The cross-check of a snapshot of an org

Salesforce keeps a list of which component refers to which, the Dependency API. OrgLens does not answer from
it: it reads less than OrgLens does, and says of no reference where it is. It is a second opinion. Where
Salesforce reports a reference and the analysis has none, the analysis is wrong, and OrgLens says so. Decision
records [0034](adr/0034-dependency-api-is-the-cross-check.md), [0045](adr/0045-the-cross-check-of-a-snapshot.md)
and [0069](adr/0069-an-answer-below-the-limit-can-be-cut-off.md) have the rules.

- `orglens snapshot` of an org or a sandbox asks the API after the last chunk is stored, and keeps its rows with
  the snapshot. `--no-cross-check` leaves it unasked. A source of the kind `git` has no cross-check.
- A snapshot that was interrupted and is continued asks again, and the new reading takes the place of an
  earlier one and of its warning. Continued with `--no-cross-check`, it keeps a reading it already has.
- One query gives at most 2,000 rows and cannot be continued, and an answer that Salesforce cut off can hold
  fewer. So after one query for every row, the rows are always asked for per type of the component that refers,
  then whatever is of another type, and each type that shows there is asked for by name as well. Where an answer
  holds 1,000 rows or more, half of what one gives at most, or says that it has as many, the rows are asked for in
  parts: per pair of types, with the types of target that rows of that type showed, and per group of components.
  A query for a type that fails is asked for in the same parts, and per group of components where no pair of types
  splits it, such as where no row of the type is known (decision record
  [0192](adr/0192-a-type-whose-query-fails-is-asked-for-per-group-of-components.md)). A group whose query the org
  refuses is asked for in halves, down to one component, since one component can make the org fail every query that
  names it, and one whose query runs out of time is not (decision record
  [0203](adr/0203-a-group-whose-query-fails-is-asked-for-in-halves.md)). An answer of fewer rows, of which every
  page came, is taken as whole, and is held against every row the reading holds in the end: a row that another query
  gave, and that its own query asked for as well, shows that it was cut off all the same. Rows are missing, or may be,
  where a part is still near the limit, where a query fails, and where an answer lacks such a row. The snapshot
  then has the warning `CROSS_CHECK_PARTIAL`, and the report says so. An org that is changed while it is read can
  make two answers disagree as well: a second snapshot tells.
- The groups of components are the components the org listed. Where a type has more of them than one query
  can name, which is 200, nothing shows whether a component the org did not list has a row as well. The
  reading is then `partial` too, and the warning and the report say that rows may be missing.
- The reading stops with what it has after 2,000 requests, which count against the daily limit of the org,
  after three queries in a row that got no answer in 180 seconds, and when the login or the network goes
  away. The report then gives the code of the first failure, such as `REQUESTS_USED_UP` or `TIMEOUT`, and the
  warning `CROSS_CHECK_PARTIAL` says why the reading stopped, at which query, and the types whose rows it did not ask
  for to the end. A reading that stopped because the org could not be reached, was not there for the moment (a status
  420, 429 or 5xx, or `SERVER_UNAVAILABLE`) or did not answer in time is read once more after the descriptions, where
  the first left requests, with those it left, and the snapshot keeps the second reading unless it stopped as well and
  holds fewer rows than the first. The note `CROSS_CHECK_READ_AGAIN` says so, and which
  reading the snapshot holds (decision record
  [0212](adr/0212-a-stopped-cross-check-is-read-again.md)).
- An org that answers no query, because it does not have the API or not for this user, leaves the warning
  `CROSS_CHECK_NOT_READ`. Neither warning makes a snapshot partial, and nothing about the API stops a snapshot.
- A refresh keeps the rows of a component it took over where the reading of the snapshot it refreshes read the rows of
  its type to the end and nothing put the component in doubt, every row of that type in it was from a component the
  org listed with that type, and every row of the component is to a standard object or to a component the org lists
  now with the id it listed then. Such a reading keeps what it read whole of each type and of each component with it.
  Every type is asked for as a whole snapshot asks for it. Where the rows of such a type are near the limit, they are
  asked for per group of the components whose rows are not kept and of the first one whose rows are kept and that has
  rows, which have to come again, and then for the components the org does not list. The rows it keeps are held against
  the answers as one more answer, so that a row of such a component that an answer gives and they lack makes the
  reading `partial`, and the component is asked for again by the next refresh. Where the org answers no query, nothing
  is kept. The note `CROSS_CHECK_KEPT` says how many rows the refresh kept, of how many components of which types, or why
  it kept none (decision record
  [0179](adr/0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md)).
- The rows are compared with every analysis of the snapshot. `orglens analyse` compares again from the rows the
  snapshot holds, without asking the org: an update of OrgLens that analyses more is measured against the same
  rows.
- Only rows from a component of a type that is analysed are compared, and those from classes, triggers, Lightning web
  components, Aura components, Visualforce pages and Visualforce components, which the answers do not take in yet. A row
  names a class and not a member of it, so a reference of a member is compared as one of its class ([record
  0100](adr/0100-the-cross-check-compares-apex-components-and-pages.md)). A row from a type that is not read, such as a
  Lightning page, is counted and not compared.
- A row from a flow carries the id of a version of the flow, and the org lists a flow with the id of its latest
  version. So a snapshot of an org that lists a flow asks the Tooling API once more, before the rows, for the object
  `FlowDefinition`, which names the active and the latest version of each flow
  ([record 0067](adr/0067-a-row-from-a-flow-is-compared-by-its-version.md)), and then, where it named a flow, for the
  object `Flow`, which names every version of a flow with its flow
  ([record 0078](adr/0078-the-ids-of-every-version-of-a-flow-are-read.md)). The snapshot keeps the ids. A row is
  compared where it is from the version the snapshot holds: the active one where the snapshot has the note
  `FLOW_NEWER_VERSION`, and else the latest. A row from another version, such as a draft or an older version that a
  deploy left behind, is counted and not compared. Where the org does not name the versions, the snapshot has the
  warning `FLOW_VERSIONS_NOT_READ`, and a row from a flow is matched by the id the org listed the flow with: a row of
  the active version of a flow that has a newer one then names a component the org did not list. Where it names the
  active and the latest versions and not the others, a row of another version names a component the org did not
  list, and the warning says so as well. A snapshot taken before record 0078 holds no ids of the other versions.
- A component of a row is found by the id the org listed it with. A name is taken only where there is no id:
  for a standard object, which Salesforce names in the place of an id, and for a component the org listed
  without one. A row that names a component the org did not list is counted and not compared. A component that
  came back under another name than the org lists it with is the one the snapshot holds under the name that came
  back, and one listed without an id is found by either name (decision record
  [0076](adr/0076-a-component-is-of-a-package-where-the-org-lists-it-as-one.md)). That holds for every rule that
  takes it for the listed one: a component of a package without its prefix, a document without the ending of its
  file, a part of a person account, and a report, an email template or a folder under the whole path of its folders.
  A row about such a component is compared, also in an org without packages, and where the analysis names the
  component by the name the org lists it with, the pair is `REFERENCE_MISSED`. A snapshot taken before that record
  keeps no such name, and a row from such a component is counted as one from a component the snapshot does not hold.
- **A pair that Salesforce reports and the analysis lacks** is the issue `REFERENCE_MISSED` of the analysis. From a
  component of a type that an answer reads (`types` of the analysis), it has the severity `error`. It makes the analysis
  incomplete: `snapshot` and `analyse` end with the exit code `5`, and an impact answer from the snapshot says that it
  may miss something. A class and a trigger are of such a type (decision record
  [0101](adr/0101-the-answers-read-apex-and-components-and-pages-in-part.md)). From a Lightning web component, an Aura
  component, a Visualforce page or a Visualforce component, which an answer reads only in part (`readInPart` of the
  analysis), it has the severity `warning`, and its message says so. It leaves the analysis complete, and an impact
  answer counts it among its warnings where the answer holds the component the pair is to, or a part of it, and for
  `--outgoing` where it holds the component the pair is from, or a part of it (decision record
  [0100](adr/0100-the-cross-check-compares-apex-components-and-pages.md)). Some kinds of such pairs are no issue: what
  an expression of a Visualforce page, a Visualforce component or an Aura component names, and a field or an object of
  an email template that holds a Visualforce component of the snapshot, whose name no file of the template holds as a
  word and which an expression of the component can name (`notRead`, decision record
  [0198](adr/0198-a-visualforce-component-is-read-as-a-page.md)), a pair to `AggregateResult`, the type of the rows of a
  query with an aggregate function, or to `Name`, the object of the record that a relationship of several objects such
  as `Owner` leads to, which hold no metadata and which the analysis gives nothing for on purpose (`noMetadata`,
  decision records [0110](adr/0110-a-pair-to-a-type-that-holds-no-metadata-is-counted-apart.md) and
  [0166](adr/0166-a-screen-action-the-object-name-and-the-icon-of-a-quick-action.md)), and a pair from a flow to an
  object where the flow refers to a lookup field whose file says that it leads to the object, and to no field or other
  part of the object (`throughLookup`, decision record
  [0159](adr/0159-a-flow-reaches-the-object-of-a-lookup-through-the-field.md)): the analysis has the reference to the
  field, which refers to the object. A pair from an object to a page or a component, where an application refers to that
  page and to that object in its overrides of actions, as it does where it assigns the Lightning page of the records of
  the object, is no issue either (`byApplication`, decision record
  [0160](adr/0160-the-pages-an-application-assigns-are-read.md)): the analysis has the references from the application
  to both. A pair from a class or a trigger to a field of an object is no issue either where one query in brackets of
  it that gives rows of `AggregateResult` reads that object, a lookup field of it whose file says that it leads to
  another object, and a field of the same name of that other object, which each reference of the query says by the
  place of its object (`attrs.aggregate`), whether or not Salesforce reports a pair from it to `AggregateResult`
  (`ofAggregate`, decision records [0172](adr/0172-a-field-of-the-object-of-an-aggregate-query.md) and
  [0201](adr/0201-a-field-of-an-aggregate-query-is-counted-by-the-query.md)): Salesforce reports a field of the object
  of a query with an aggregate function where the query names a field of that name through the lookup, such as
  `Invoice__r.Status__c` of a line, and the code does not read it. A pair of this kind through a
  standard relationship, which has no such file, stays in `missed`. A pair from a flow to an object is no issue either
  where the flow refers to a lookup field that the description of the org gives more than one object, such as `WhatId`
  of `Task`, the object of the pair among them, and no file of the flow holds the name of the object as a word outside
  a list of the objects that Process Builder writes for a field a process sets (`polymorphic`, decision records
  [0193](adr/0193-two-kinds-of-pair-that-no-file-names-are-counted-with-a-reason.md) and
  [0206](adr/0206-a-list-of-objects-of-process-builder-names-no-object.md)):
  Salesforce reports one of the objects such a field can lead to, and an answer about the object does not hold the flow.
  Nor is a pair from a knowledge article type, whose name ends with `__kav`, to a Lightning page whose file says that it
  is the record page of that object (`recordPage`, the same record): no file of the snapshot assigns the page. Nor is a
  pair from an email template, a page or a Visualforce component to what a Visualforce component of the snapshot that it
  holds as a tag or a page of the snapshot that it includes refers to, also further on, or what the controller of such a
  component or page or one of its extensions refers to (`throughComponent`, decision records
  [0198](adr/0198-a-visualforce-component-is-read-as-a-page.md) and
  [0208](adr/0208-a-visualforce-page-names-its-labels-and-the-pages-it-includes.md)): Salesforce reports for a template
  what its components name, and as far as is known for a page or a Visualforce component what the components it holds
  and the pages it includes name, and an answer about the target holds the template, the page or the component behind
  them. Nor is a pair from an Aura component to an Aura component or a Lightning web component that the analysis
  reaches from it through references between such components, in two steps or more (`throughBundle`, decision record
  [0199](adr/0199-an-aura-component-uses-the-default-tokens.md)): as far as is known, Salesforce reports for an Aura
  component what the components it holds, extends or names refer to, and an answer about the target holds the component
  behind them. A pair from a class or a trigger to an object is no error either where the analysis of the class or the
  trigger left the warning `PATH_NOT_FOLLOWED` with the name of a relationship whose end it does not know, and not of a
  text (`notFollowed`, decision record [0183](adr/0183-five-readings-that-the-two-codebases-showed-missing.md)): the
  object can be the one at the end of it. Such a pair is a warning `REFERENCE_MISSED`, which an answer counts where it
  holds an end of the pair. A pair to a field, and one from a type whose code is not Apex, stays in `missed`.
- A pair to an object counts as found when the analysis has a reference from the same component to a field or
  another part of that object.
- **A component the org did not list.** A row can be from a component of an analysed type whose id is none the org
  listed: the listing of the org did not give the component, so the snapshot does not hold it, and the analysis read
  nothing of it. Three kinds of rows are never told apart so, because the snapshot can hold what they are from. A row
  from a flow, which carries the id of a version that can be of a flow the org listed. A row without an id, or with a
  text there that has not the form of one. And a row whose name, as the API writes it, can be that of a component the
  snapshot holds: the whole name of any component of its type, also without the ending of a custom name where the
  name has one part, as that of a custom object, or the last part of the name of one the snapshot holds without an id,
  which the org listed without an id or which came with another, as a part in the file of its parent. A row of a
  package is held against the name with and without the prefix. The guard is wide, and a row it keeps back is only
  counted. Such rows are among `rowsNotMatched`. `notListed` counts the components, by their ids, and their rows per
  type, and `fromNotListed` holds what Salesforce reports each to refer to, by the type and the name the API writes:
  the component that the other end of the row is matched to, one the org listed, also where it was not handed out, or
  a standard object, which is taken by its name. Each such pair is a warning `NOT_LISTED` of the analysis, of no
  component, which an impact answer about the target, or one that holds it, names in `notCovered.notListed` (decision
  record [0226](adr/0226-a-component-the-org-did-not-list-is-named.md)). `whole` of a type is `false` where the reading
  does not show that it read every row of such components: an answer near the limit of rows cannot be asked for again
  per component where the org did not list the component. Then one more warning `NOT_LISTED` names the type, with
  `details.cutOff`, and an answer of what refers to a component names the type in `notCovered.notListedCutOff`. That
  warning is of a type of which the reading holds a row from such a component: where it holds none, nothing says that
  the org has one, and no warning says that it may. A snapshot whose Dependency API was not read tells no such
  component at all. A row from a type the analysis does not read is counted with its type, and is none of these.
- **A pair that only the analysis has** is no error. It is listed where the API is known to report that kind of
  reference: either the analysis found a reference that is none, or the API left one out, or its row is among
  those that are missing or were not compared, which the report then says. It is only counted
  where the API reports nothing of the kind: a standard field or object, a lookup, the filter of a lookup, a
  roll-up summary apart from its filter, the value set and the controlling field of a picklist, a rule that is
  not active, of a file of workflow rules everything but the fields the formula of a field update reads, of a
  record of a custom metadata type everything but its type, everything of a record type, and of a flow a flow it
  starts, a name in a text, such as a record type a condition compares a text with, and a field of a custom setting
  or a custom permission that only its formulas name. A Visualforce page, a Lightning component or an s-control
  that overrides an action of an object is counted too: whether the API reports it was not measured. A Lightning
  page that does is listed: a large org reported it. So is everything of a report type and of a quick action:
  what the API reports of them was not measured. Of an email template the test org reports the custom fields of
  its merge fields, and they are listed. Of a callout the test org reported nothing: the named credential that the
  address of a request names, and the external credential of a named credential, are counted.
- The rows are no references, and no result of an answer is found by one. `impact` shows the references OrgLens found.
  It names a row of Salesforce in one case only: a component the org did not list, which the snapshot cannot hold, is
  named apart from the results, as said above.

Not verified: the maintainer took a snapshot of a large org once, with a version that took the query for every
row as whole where it gave fewer than 2,000 rows. It gave fewer, and no row from a field (record 0069).
Whether the reading per type is whole on such an org is not verified. The test org is read by a tool of the
tests, which compares in the same way. How many requests a large org needs was not measured, and the limit of
2,000 requests is a choice without a measurement.

#### The descriptions of the objects of a snapshot of an org

An org knows of each of its objects which fields it has, of which type, which objects a lookup points at, and which
child relationships it has. Apex names fields, relationships and objects that no file of a snapshot defines, such
as the standard fields of `Account`. So a snapshot of an org asks the org to describe each object it holds a file
of, and each object its flows read that the org lists, and keeps the descriptions with it, so that an analysis can
check such names against the org without the org. Decision records
[0080](adr/0080-an-org-describes-its-objects-to-a-snapshot.md),
[0085](adr/0085-an-org-describes-its-objects-through-the-rest-api.md),
[0086](adr/0086-the-descriptions-of-objects-in-the-store.md) and
[0207](adr/0207-a-snapshot-describes-the-objects-its-flows-read.md) have the rules. This version keeps the descriptions
and reports how they were read, and the analysis of what the code of a class or a trigger names checks names against
them (decision record [0087](adr/0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md)): a name that a
description defines keeps the tier of its syntax, and a field that a described object lacks and no file defines is
`unresolved`, with the warning `FIELD_NOT_DESCRIBED`. There is no warning where the code asks the object for that field
first, as with `fields.getMap().containsKey(name)`, and so runs without it (decision record
[0266](adr/0266-a-query-is-read-around-what-is-not-known-of-it.md)). An object the org did not describe, such as one the
snapshot holds no file of, is checked as in a repository: against the files and, where the org was not asked to describe
the object, or was asked only because a flow reads it, and lists it or gave no list, against the model of the standard
objects that the engine ships (decision records [0187](adr/0187-the-engine-ships-a-model-of-the-standard-objects.md)
and [0207](adr/0207-a-snapshot-describes-the-objects-its-flows-read.md)). A name that neither defines is `probable`, and
the model never makes a name `unresolved`. The other readers, of formulas, flows and the other files, walk a
relationship that the description of its object, or the model, names with one object to that object, where no file says
where it leads, such as `Parent` of an email message to its case (decision record
[0141](adr/0141-every-reader-walks-a-relationship-the-description-names.md)), and follow the child relationships that a
description or the model names.

- `orglens snapshot` of an org or a sandbox asks after the cross-check and the list of the objects of the org, and
  before the snapshot ends, also with `--no-cross-check`. A source of the kind `git` is not described.
- The objects are the components of the type `CustomObject` that the snapshot holds a file of, each by the name the
  org listed it with, or by the name it came back with where the org did not list it: an object of a package that
  came back without its prefix is asked for with it. An org lists
  its standard objects as well, so a real org has hundreds of them. An object that the snapshot holds no file of,
  such as `Organization` or `RecordType`, is not asked for, unless a flow of the snapshot reads it: each object that a
  file of a flow names as the object of an element that reads or writes records, of its start or of a variable (an
  element `object` or `objectType`), that the list of the objects of the org names and that the snapshot holds no file
  of, such as `ProcessInstance` or `ContentDocumentLink`, is asked for too, by the name the list gives it (decision
  record [0207](adr/0207-a-snapshot-describes-the-objects-its-flows-read.md)). Where the org gives no list, also when
  it is asked again after the descriptions, no such object is asked for (decision record
  [0211](adr/0211-a-snapshot-asks-again-for-the-object-list.md)).
- There is one request for each object, `GET /services/data/v<version>/sobjects/<object>/describe`, with the API
  version of the snapshot. Four are under way at once, each gives up after 60 seconds, and one that got no answer
  is made twice more. They count against the requests a day the org allows, and not against the 2,000 requests of
  the Dependency API.
- Of a description only what the analysis reads is kept: of each field its name, its type in the REST API, the
  objects a lookup points at and the name of its relationship, and of each child relationship with a name its
  name, the object of its records and the field that points back. Labels, help texts, the values of picklists and
  the rest of the answer are not kept.
- An object the org answers with `NOT_FOUND` is one it does not know. A request it refuses for another reason, or an
  answer that is no description of the object asked for, costs that object, and the next one is asked for. A request
  that got no answer after the repetitions, a session the org does not accept, and a refusal that holds for every
  request, such as a used-up limit of requests (`REQUEST_LIMIT_EXCEEDED`) or a redirect, stop the reading: no more
  request is sent, and the objects that are left count as not described. None of this stops a snapshot or makes it
  partial. Where an object is not described, the snapshot has the warning `DESCRIPTIONS_PARTIAL`.
- A snapshot that was interrupted and is continued asks again, and the new reading takes the place of an earlier
  one and of its warning.
- A snapshot that an earlier version took holds no descriptions, and none are added to it. A new snapshot has
  them.

Not verified: whether the test org answers the request as it is written here, how long a large org takes with
four requests at once, how much the descriptions add to the size of the workspace database, and how far the
permissions of the user who logs in leave fields out of a description.

An org has objects that the Metadata API does not list and of which a snapshot holds no file, and Apex names them as
types. So after the cross-check and before the descriptions a snapshot of an org asks the org once for the list of its
objects,
`GET /services/data/v<version>/sobjects`, with the API version of the snapshot, the same time limit and the same
repetitions, and keeps the names of the objects with it (decision records
[0168](adr/0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md) and
[0169](adr/0169-the-list-of-the-objects-of-an-org-in-the-store.md)). The rest of the answer is not kept. Every reader
of the analysis takes a name on the list for an object the org has, also where the snapshot holds no file of it: a
type, a token or a `new` of it in Apex refers to it, `external`. `AggregateResult`, the type of the rows of a query with
an aggregate function, and `Name`, the object of the record a relationship of several objects such as `Owner` leads to,
hold no metadata and are no object to a reader, also where the org lists them (decision record
[0172](adr/0172-a-field-of-the-object-of-an-aggregate-query.md)): the test org lists `AggregateResult` `[my reading]`. A share object such as `Invoice__Share`, which no file
defines, keeps the tier of its syntax. A name without a suffix that only the list knows is `probable`, since
Salesforce has classes of some such names, such as `Site` and `Location`, and a call of a method on it, such as
`Site.getBaseUrl()`, is one of that class and gives nothing, also where the org described the object because a flow
reads it (decision record [0207](adr/0207-a-snapshot-describes-the-objects-its-flows-read.md)). A name the list lacks is
as it was, since the list follows the permissions of the user who logs in and says what is, not what is not. An org that
gives no list leaves the warning `OBJECT_LIST_NOT_READ`, and the snapshot goes on, neither partial nor with an
incomplete analysis. Where the org gave no list before the descriptions, it is asked once more after them, and where it
then gives one, the objects the flows read are described in a second part of the reading (decision record
[0211](adr/0211-a-snapshot-asks-again-for-the-object-list.md)). A snapshot that is continued asks again. A snapshot of a
repository, and one that an earlier version took, holds no list, and its analysis reads as before, but that the objects
of the model of the standard objects that the engine ships count as listed ones, `AggregateResult` and `Name` excepted
(decision record [0187](adr/0187-the-engine-ships-a-model-of-the-standard-objects.md)): a repository gets every one of
them, and a snapshot of an org those it was not asked to describe, or was asked to describe only because a flow reads
them and did not describe, and, where it gave its list, lists. The test org answered the request in run 58 of "Live
org": 1,752 objects in one request, in 0.6 seconds. Not verified: how large the answer of a large org is.

#### The report of a snapshot

`orglens coverage <source>` shows the latest snapshot of a source, or the one given with `--snapshot <number>`.
It ends with `0` also when that snapshot is partial or its analysis is incomplete: showing the report is what it
was asked to do. `snapshot` and `analyse` print the same report.

The first table has one line per metadata type that has components. For an org, the column `LISTED` says
`not listed` for a type Salesforce never lists and `left out` for a type that `exclude_types` of the source
leaves out, and adds `(listing failed)` to the number of a type the org refused to list in whole or in part. The
column `ANALYSED` says of how many components of the type the analysis read something. It is `0` for a type that
is not analysed yet. `LightningComponentBundle`, `AuraDefinitionBundle`, `ApexPage` and `ApexComponent` have a number
while this version reads them only in part, and an answer names them where what it does not read of them can name what
the answer is about (below). It can be larger than `RETRIEVED`: the analysis also counts the fields and rules it finds
inside the file of an object, the elements of a flow with their flow, and the members of a class or a trigger with it,
and a type of which the source lists nothing can have a line for that reason. Where the org lists a component of a
managed package installed in it, a column `OF PACKAGES` after `LISTED` says how many of the listed components of each
type are of one (decision record [0076](adr/0076-a-component-is-of-a-package-where-the-org-lists-it-as-one.md)). A
snapshot of a repository and of an org without packages has no such column.

The custom labels have two lines, because they are two types of the Metadata API: `CustomLabel` counts the labels,
and `CustomLabels` is the component that holds them. Its line says so: `CustomLabels (holds the labels)`. The table
of types of an `impact` answer names it the same way. In JSON the type is `CustomLabels`.

Below it stand the issues of the reading, one line for each. Two kinds of issue share a line, which then starts
with their number and shows the first of them, and `--json` has every issue. One kind is the issues that come once
for each flow: a code has one line, and `FLOW_VERSION_UNKNOWN` one for each reason it gives. The other is the
issues `RESOLVE_FAILED` of a snapshot of an org that are counted with the same types and say the same of what they
name. Where nothing tells the type of the files, only those of one top folder share a line. The issues `RESOLVE_FAILED`
with the severity `info` have no line here: they are counted at the end of the analysis, as said below.

Then come the analysis, and for a snapshot of an org the cross-check:

```
Analysed by engine 0.1.0: 89 components, 106 references.

ORIGIN             COMPONENTS  REFERENCES  NOT RESOLVED  PATHS NOT FOLLOWED  FILES NOT READ
parser:xml         69          26          0             0                   0
parser:formula     34          80          0             0                   0
parser:flow        0           0           0             0                   0
parser:apex        0           0           0             0                   0
parser:javascript  0           0           0             0                   0
parser:markup      0           0           0             0                   0
```

There is one line for each origin of references that this version analyses. `COMPONENTS` are the components
the analyser looked at: for `parser:formula`, those with a formula or a default value, for `parser:flow`, the
flows and their elements, for `parser:apex`, the classes and triggers and their members, and for
`parser:javascript` and `parser:markup`, the Lightning web components and the Aura components whose JavaScript or
markup was read, for `parser:javascript` also the Lightning web components of which a style sheet was read (decision
record [0194](adr/0194-a-style-sheet-of-a-lightning-web-component-imports-another.md)), and for `parser:markup` also
the Visualforce pages and components. A
formula of a flow is counted for `parser:formula`. The file of metadata of a Lightning web component is read for the
data sources of its properties (decision record [0183](adr/0183-five-readings-that-the-two-codebases-showed-missing.md))
and the objects of its targets (decision record
[0191](adr/0191-a-lightning-web-component-names-channels-assets-and-objects.md)): their references count for
`parser:xml`, and so does such a file that cannot be read, among the files not read, but
the bundle is not among its components. `NOT RESOLVED` are the
references that are `unresolved`: a custom name that no file of the snapshot defines and that is not of a
package, and a call of a method or a constructor that a class of the snapshot does not declare (decision record 0152). A
standard name, such as a field of `Account`, and a name of a package are `external` and not
counted. `PATHS NOT FOLLOWED` are the paths of names that could not be walked to their end. `FILES NOT READ`
are the files the analyser tried to read and could not: for `parser:formula`, the files with a formula that
was not read as a whole, whose names are recorded as `probable`, for `parser:flow`, the files of flows, for
`parser:apex`, the files of classes and triggers that do not parse or could not be read, and for `parser:javascript`
and `parser:markup`, the files of JavaScript, of style sheets of Lightning web components and Aura components and of
markup that were not read as a whole or could not be read.
The number of components includes the parts found inside files, and the objects that are only named.

Of a class or a trigger, this version reads its members and the types they use: a class it extends, an interface it
implements, the object of a trigger, and a class or an object that a member names as a type (decision record 0084). It
reads what the code of a member reads and writes: the fields of records, also through relationships, the variables and
properties of classes, the tokens of objects and fields, and the objects that DML writes (decision record 0087), and the
object and the fields of every query and search in brackets, also in its subqueries, and what it binds (decision record
0088), and the methods and constructors it calls, with the overrides a call can reach, and the values of enums it names
(decision record 0089). A `new` of `DataWeaveScriptResource.Name` refers to the DataWeave resource, with the `via`
`new`, and `Object__Share.RowCause.Reason__c` to the sharing reason `Object__c.Reason__c`, with the `via` `token`
(decision record [0183](adr/0183-five-readings-that-the-two-codebases-showed-missing.md)). A call by the name of a class
of the project of a method the class does not declare with that name and number of arguments, as in code that no longer
compiles, refers to the class and names the method, where the code can name the class so (decision record 0143). Such a
call of the class's own code, or one on a value of the class or with nothing in front, and a `new`, `this(...)` or
`super(...)` that no constructor the class declares fits by the number of arguments, is an `unresolved` reference
`probable`, which names the class, the method and the number of arguments in its attributes, where no method of
Salesforce can run for it and the class is of the namespace of the code. A type written with `System.` is never a class
of the project (decision record 0152). A variable or a property that code names by the name of a class of the project
that declares none of that name, nor a class of the project it extends, reads or writes the class, as in code that no
longer compiles with the class, where nothing follows it, the code can name the class so and is not of it, and the name
of the class can be no variable the code has from a class the project does not hold or whose code is `(hidden)`
(decision record [0200](adr/0200-a-variable-a-class-does-not-declare-refers-to-the-class.md)). It reads the names in the
texts a member builds itself, with its constants and the texts that methods of the project give back, where a query or a
search of `Database` or `Search`, `get`, `put` or `getSObject` of a record, the map of fields of a describe,
`Schema.getGlobalDescribe()` or `Type.forName` takes them, with the `via` `text` (decision record 0090). It reads again,
at each call of a method of the project, what the method does with a text it is handed as a `String`, and the call
reports the names its text makes (decision record 0091). It does the same with a list of texts and with a map of lists
of texts, also where the method adds to it: the caller then finds what the method added in its list (decision record
[0231](adr/0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md)). Where a method takes the describe of an object and a
field of it, each by a name that a call gives, the call refers to the field (decision record
[0238](adr/0238-a-field-of-a-describe-is-one-of-the-object-that-a-call-names.md)). A list or such a map that a variable
of a class keeps holds what any code of the file of the class puts in it, where only that code changes it (decision
record [0235](adr/0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md)). A loop through `keySet()`
of a map of lists takes each key with the list of that key (decision record
[0239](adr/0239-the-keys-of-a-map-of-lists-are-texts-and-each-goes-with-its-list.md)). A record, a list of
records, a token, a describe or an id that a method takes for any object is of the object that a call gives it: the call
refers to the fields that the method reads and writes of it and to the object that its DML writes. A `List<SObject>` that
code fills holds the records of what the code puts in it, and the scope of a batch those of the query that starts it. What
the code takes of a row of a query with an aggregate function by a name is no field. Where nothing says the object, the
method leaves the warning, once (decision record
[0257](adr/0257-a-record-of-any-object-is-of-the-object-that-the-code-gives.md)). Where a method takes such a list
by a key that its class keeps out of a map that a call hands it, the method says that the names are not known. A method
can change a text that a call hands it, or an item of such a list, with `toLowerCase`, `toUpperCase`, `trim`,
`removeStart`, `removeEnd` or `String.escapeSingleQuotes`: the name is read as it is after the change, and of a text
that a call hands the method, the call reports it. A variable of a class holds the texts, the records and the
tokens that the code of the snapshot gives it: the member that gives it one goes on with that one, or with any that other
code gives it while a method that the member calls runs, and any other member reads each that a member leaves in it. What
one call of a constructor gives several variables goes together. A map that a class fills by the names of objects, as with `Schema.getGlobalDescribe()`, gives the object of the name that it is
asked for, a map of texts the value of the key, and a method that gives a part of a text, such as `substringBefore` or
`split`, that part. Where code that the snapshot does not hold can give the variable another value, a warning says so
(decision record
[0259](adr/0259-a-variable-of-a-class-holds-what-the-code-gives-it.md)). An object that a member makes with `new`, or
that a call gives back to it, is read with what that member gives its variables, and what one record of custom metadata
gives two variables of an object stays together (decision record
[0261](adr/0261-an-object-is-read-with-what-the-code-that-makes-it-gives-it.md)). What a method does with the variables
of its object, as `run()` of a class that puts a query together, is read at each call on an object that the code makes
at a known place, and the member that calls it refers to what that object holds there (decision record
[0263](adr/0263-a-class-that-uses-what-it-holds-is-read-for-each-use.md)). A property that only keeps a value is such a
variable, a flag that keeps the answer of a condition chooses the ways as the condition does, and a field of a record of
a custom metadata type that the code asks for by its name holds what the same field after a dot does (decision record
[0264](adr/0264-what-the-code-keeps-or-asks-for-in-another-way-is-read.md)). A field of a record of a custom metadata type that holds a text gives the texts
that the records of the snapshot hold, and a field set that the code names reads the fields it shows (decision record
0092). A field that no file of the snapshot defines, as in a repository that holds the records of a type and not each of
its fields, holds the values that the files of the records give the type `xsd:string`, with a part that is not known
where a record gives it a value of no type. Its type in the code stays not known, so no method is chosen among methods
of one name by it. A method that only a text has, such as `trim`, and a `+` with such a field are read as of a text
(decision record 0224). Where a query in brackets gives the records, they are those that can meet the conditions of its
`WHERE` that `AND` joins and that compare a text field, a picklist, a checkbox or `DeveloperName` with a literal value
(decision record [0223](adr/0223-the-conditions-of-a-query-choose-the-records-of-custom-metadata.md)), or by `=` or `!=`
with a value the code writes elsewhere or hands the method, as `WHERE Kind__c = :kind`. The records that a method gives
back are then those that the call asks for (decision record
[0230](adr/0230-a-value-of-the-code-chooses-the-records-of-custom-metadata.md)). A query in a text, and any other
condition, gives every record. Such a name is `probable` at most, and a part of a text that is not known is a `possible`
reference to its object. A name that no file of the snapshot, no description of the org and no object of the model of
the standard objects defines, and an object that not every org has, are `probable`. So is what the code reads of a
record behind a relationship that can lead to several objects, such as `Owner` of a case, where only one of them has the
name, or where the short lists take one that the model names among them, as the user for the owner of a case in a
repository (decision record [0187](adr/0187-the-engine-ships-a-model-of-the-standard-objects.md)). Otherwise the name is
read on each object that has it and that the org's description of the lookup, or the model, names, as `Name` of a user
and of a queue, `possible`. Where none has it, one can have it unseen, or the relationship can lead to more than 10
objects, as `What` of a task, the warning `PATH_NOT_FOLLOWED` says so. `Type` after such a relationship, but for the
folder of an email template, is the name of the object of the record, and gives nothing (decision record
[0260](adr/0260-a-relationship-to-several-objects-reads-the-field-of-each.md)). A name the model holds as a field of an object,
and not as a relationship, is that field, whatever the short lists say, as `LastModifiedBy` of a `FlowDefinitionView`, a
text (decision record [0188](adr/0188-what-the-standard-model-moves-is-read.md)). An answer takes classes and triggers
in like every analysed type (decision record
[0101](adr/0101-the-answers-read-apex-and-components-and-pages-in-part.md)). An Apex action of a flow calls the
invocable method of its class, and a parameter of the action writes or reads the invocable variable of its name, with
the `via` `parameter` (decision record [0102](adr/0102-an-apex-action-of-a-flow-calls-its-invocable-method.md)). An
action that names its class as Salesforce does where it gives no name, by the first 15 characters of its id and
`NotFound`, names the class an org lists with that id, and so does a call of an Apex plugin. Where the org lists no
class with that id, and in a snapshot of a repository, it names no class, and the warning `NAME_NOT_READ` says so
(decision record [0202](adr/0202-a-class-an-apex-action-names-by-its-id-is-found-by-the-id.md)). Where the flow stores
the results itself, a name after a result reads the result, and the names after it are followed from the object of the
record it holds, where the class says it, also as the record of an element that writes or deletes it. Where the class
does not say it, the warning `PATH_NOT_FOLLOWED` names the result. All of this needs the class in the snapshot, with one
invocable method. Otherwise the action refers to its class alone, as before.

Of the access a class runs with, this version keeps the keyword of sharing each class declares, also an inner class,
as `with`, `without`, `inherited` or `none`, and for each field and object that a query, a search or a DML statement
reads or writes, how the statement runs where the code says so (decision record
[0130](adr/0130-the-sharing-of-a-class-and-how-a-statement-runs.md)): as the user, by `WITH USER_MODE`,
`WITH SECURITY_ENFORCED`, `as user`, `AccessLevel.USER_MODE` or `Security.stripInaccessible`, after a check of
`isAccessible()` and the like on its object that the same member makes before it, or in system mode, where the code
asks for it. A statement without any of these runs in system mode, or how it runs is not known. Nothing is judged
(decision record [0108](adr/0108-sharing-and-checks-of-access-are-recorded-not-judged.md)). `orglens access` shows
them, with the version of the API that the file of each class and trigger is saved at, which the analysis keeps as
`apiVersion` of the class or the trigger (decision record
[0131](adr/0131-the-answer-about-access.md)).

Of a Lightning web component, this version reads what its JavaScript and its style sheets import, the components the
selectors of its style sheets name and what its templates hold (decision record
[0094](adr/0094-lightning-web-components.md)), with the origins `parser:javascript` and `parser:markup`. An import of an
Apex method calls the method, an import of an object, of a field, also across relationships, of a label, of a custom
permission, of a static resource, of a message channel and of an asset file refers to it, and an import of another
component of the project (`c/name`) refers to that component, each with the `via` `import`. Of a style sheet, what it
imports at its start is read: `@import 'c/name'` refers to the component `name`, with the origin `parser:javascript` and
the `via` `import`, as an import of its module does (decision record
[0194](adr/0194-a-style-sheet-of-a-lightning-web-component-imports-another.md)). So are the selectors of its rules: one
that names the element of a component of the project, `c-name { ... }`, refers to the component `name`, with the origin
`parser:javascript` and the `via` `selector`, also in the brackets of a pseudo-class that takes selectors, such as
`:not(c-name)` and `::slotted(c-name)` (decision record
[0225](adr/0225-a-selector-of-a-style-sheet-names-a-component.md)). A class, an id, the name of a part and the element
of a base component give nothing, and nothing of a declaration is read. A selector that holds what no selector of CSS
does, as that of a rule switched off with `//` or of a rule after a `;` that follows the block of the rule before, gives
no reference, and neither does a rule in its block or in a block that has no selector: a browser takes none of them, and
the warning `NAME_NOT_READ` names each element of a component in them. For the delete of the component, such a reference
is judged `unknown`. The import of a message channel writes `__c` after its name, as
`@salesforce/messageChannel/Name__c`, and refers to the channel `Name` (decision record
[0191](adr/0191-a-lightning-web-component-names-channels-assets-and-objects.md)). A channel of Salesforce, imported as
`@salesforce/messageChannel/lightning__Name` without `__c`, gives nothing (decision record
[0204](adr/0204-a-message-channel-of-salesforce-gives-nothing.md)), and neither does a module of Salesforce, whose name
starts with `lightning/`, `lightningsnapin/`, `commerce/` or `experience/`. Of its file of metadata, only the data
source of a property and the objects of the targets are read: `datasource="apex://Name"` refers to the Apex class that
gives the values of the property, with the origin `parser:xml` and the `via` `datasource` (decision record
[0183](adr/0183-five-readings-that-the-two-codebases-showed-missing.md)), and an object that a target names in `objects`
refers to the object, with the origin `parser:xml` and the `via` `target`. A tag of a component of the project
(`<c-name>`) refers to it, with the `via` `tag`. The literal object of a base component (`object-api-name`) and the
literal field of an input or an output field (`field-name`) refer to the object and to the field of the object of the
form around it, `probable`, with the `via` `attribute`. An expression in braces is not read. A file below a folder
`__tests__` of the bundle is not read. A module or a tag of a form that is not known here is the warning
`NAME_NOT_READ`. An answer names `LightningComponentBundle` among the types read in part, where what it does not read of
them can name what the answer is about.

Of an Aura component, this version reads the markup, the strings and the comments of the JavaScript, and whether a style
sheet uses a token (decision records [0095](adr/0095-aura-components.md),
[0195](adr/0195-an-aura-component-names-static-resources-and-what-its-design-names.md) and
[0199](adr/0199-an-aura-component-uses-the-default-tokens.md)), with the same two origins. The markup refers to the Apex
controller it names (`controller`), to the component it extends, the interfaces it implements and the events it handles
and registers, with the `via` `attribute`, and to each component of the project it holds as a tag (`<c:name>`) or needs
(`aura:dependency`), which is an Aura component, or a Lightning web component where the snapshot defines only that. The
type of an attribute that is an object refers to the object. `force:recordData` refers to the fields it lists, of the
object of the attribute it fills, `probable`, and the literal object and fields of base components are read as in a
Lightning web component. A label in an expression, as `{!$Label.c.Name}`, and a static resource, as `{!$Resource.Name}`,
refer to the label and to the static resource, with the `via` `merge-field`, and nothing else of an expression is read.
Of the design, the Apex class of a data source (`datasource="apex://Name"`) and each object of `sfdc:objects` are
referred to, with the `via` `datasource` and `target`, as in the file of metadata of a Lightning web component (decision
record [0195](adr/0195-an-aura-component-names-static-resources-and-what-its-design-names.md)). Of a style sheet, only
whether it uses a token is read: the first `token(...)` or `t(...)` refers to the bundle of the tokens of the namespace
of the component, `defaultTokens`, from which, as Salesforce documents it, the style sheets of a namespace take their
tokens, `confirmed`, with the origin `parser:javascript` and the `via` `style` (decision record
[0199](adr/0199-an-aura-component-uses-the-default-tokens.md)). In the JavaScript, a string `c.name` calls the
`@AuraEnabled` method of that name of the controller of the component, or of that of a component it extends, and a
string `$Label.c.Name` refers to the label, a string `$Resource.Name` to the static resource, a string `c:name` to the
component of the project that the code makes, and a string `e.c:name` to the event it fires, all `probable` with the
`via` `text`. A label that a comment names, the form Salesforce documents for a label whose name the code builds, refers
to the label, `probable`, with the `via` `comment`. The JavaScript is not followed: a name of a method that the code
builds gives no reference, and a label, a static resource or a component it builds the warning `NAME_NOT_READ`. An
answer names `AuraDefinitionBundle` among the types read in part, as it does for Lightning web components.

Of a Visualforce page, this version reads the first element, `apex:page` (decision record
[0096](adr/0096-visualforce-pages.md)), with the origin `parser:markup` and the `via` `attribute`. The page refers to
the Apex class that `controller` names and to each class of the list in `extensions`, and to the object that
`standardController` names. The name of a class is read as Apex reads the name of a type: `Outer.Inner` is the inner
class where the snapshot holds a class `Outer`, and the class `Outer__Inner` of a package otherwise. Where the
snapshot holds the class `Outer` and knows no `Inner` in it, as for a class whose code is hidden, the page refers to
the class. A page of a package, `ns__Page`, names what is of its package without the prefix: there `Name` is the
class `ns__Name` and `Thing__c` the object `ns__Thing__c`, and a name with a prefix of its own and a standard object
are taken as written. A value that is not built like a name, and a page whose first element is not `apex:page`, are
the warning `NAME_NOT_READ`. The first start tag is read on its own, and a file that ends before its end is the warning
`FILE_NOT_READ`. Of the rest of the file, these forms are read (decision records
[0205](adr/0205-a-visualforce-page-names-its-components-resources-and-pages.md) and
[0208](adr/0208-a-visualforce-page-names-its-labels-and-the-pages-it-includes.md)): a tag `<c:Name>` refers to the
Visualforce component `Name`, with the `via` `tag`, and `$Resource.Name`, `$Page.Name` and `$Label.Name` in an
expression `{!...}`, also in a script or a comment and not in a string, refer to the static resource, to the page and to
the label, with the `via` `merge-field`, in any case of letters. `$Label.ns.Name` refers to the label `ns__Name` of a
package and `$Label.c.Name` to the label `Name`, and a label of a namespace of Salesforce, as `$Label.site.Name` of the
pages of a site, gives nothing. An expression in an expression, as in `{!IF({!a} != null, {!a}, '')}`, is a part of it.
`pageName` of `apex:include` and `template` of `apex:composition` refer to the page they name, with the `via`
`attribute`, and an expression there is read as any other, but that each `$Page.Name` in it refers to a page it
includes, with the `via` `attribute`. The first argument of `$Lightning.use` and `$Lightning.createComponent`, wherever
the call stands, names the Aura application that the page starts and the Lightning component it creates (decision record
[0209](adr/0209-a-visualforce-page-names-what-it-starts-with-lightning-out.md)), with the `via` `text`: a string
`c:Name` refers to it, `confirmed`, and one whose namespace the code builds, as `namespace + ':Name'` or
`'{!namespace}:Name'`, to the component of that name of the page's own namespace, `probable`. A page of a package,
`ns__Page`, names a component of its package by `ns:Name` as by `c:Name` (decision record
[0210](adr/0210-a-page-of-a-package-names-its-own-package-in-lightning-out.md)). A component it creates is an Aura
component, or a Lightning web component where the snapshot defines only that. A namespace of Aura's own, as
`lightning:`, gives nothing. A tag of a namespace of Salesforce, as `apex:`, gives nothing, a tag of another namespace
or with a name of another form, `$Resource`, `$Page` or `$Label` of another form, as `$Resource['Name']`, a page to
include named in another form, as `/apex/Name`, and a call of Lightning Out whose first argument is of another form, as
a variable, names a component of another namespace or has no end that the reader finds are the warning `NAME_NOT_READ`,
and an expression that is not closed is the warning `MERGE_FIELD_NOT_CLOSED`. Where the file cannot be read to its end
after the first start tag, the warning `FILE_NOT_READ` says where it stopped. Nothing else of a page is read: no other
expression, so no field and no method of the controller, no other element and nothing else of a script. A Visualforce
component (`ApexComponent`) is read the same way, from its first element, `apex:component`, and for the same forms: it
refers to the class of `controller` and to each class of `extensions`, and has no standard controller (decision record
[0198](adr/0198-a-visualforce-component-is-read-as-a-page.md)). An answer finds a page or a component by its controllers
and what it holds and names, and a page by its object, and names `ApexPage` and `ApexComponent` among the types read in
part, since it can miss what their other expressions name.

A file of a Lightning web component, an Aura component, a Visualforce page or a Visualforce component that one of these
readers would read, also the file of metadata of a Lightning web component, and that holds `(hidden)` and nothing else
but white space, is not read (decision record [0189](adr/0189-a-hidden-file-of-a-lightning-component-is-not-read.md)).
Salesforce hands out the code of a class of a managed package so, and the test org handed out so the files of metadata
of 7 Lightning web components that are, as far as is known, of a managed package. One issue `CODE_HIDDEN` of the
component says so, a note and no warning (decision record 0253). Where no file of its JavaScript or its markup is read, the component counts as not analysed, as a
class without code does: it has no attributes, the coverage does not count it, and the cross-check counts its rows
without comparing them. A style sheet that is read counts as a file of its JavaScript only where no file of its
JavaScript or its markup holds `(hidden)` (decision record
[0194](adr/0194-a-style-sheet-of-a-lightning-web-component-imports-another.md)), and a style sheet of an Aura component,
which is read for its tokens alone, never does (decision record
[0199](adr/0199-an-aura-component-uses-the-default-tokens.md)). The data sources of a file of metadata that is read are
kept all the same.

Of a callout, this version reads the address that a request of Apex is given (decision record
[0097](adr/0097-callouts-and-named-credentials.md)). Where the text that `setEndpoint` of an `HttpRequest` takes begins
with `callout:`, the member refers to the named credential whose name follows, `probable`, with the `via`
`credential`. The name ends at the first character that is none of a name, such as `/`, or where the text is not known
any further. The address is followed as every text of Apex is: through constants, the texts that methods give back
and the texts that records of custom metadata types hold, and from each call of a method that is handed it. A call
reports the name where it gives a part of the text up to the end of the name, a character of `callout:` or of the
name or an empty text before the name, and the method that writes both reports it otherwise, once. An address that
begins with something else, such as `https://`, names nothing. Where the beginning of the address, or the start of
the name, is not known, the warning `PATH_NOT_FOLLOWED` says so, with `details.endsAt` `credential`, unless what is
not known is a number, a date or a time, which can be neither. A text that begins with `callout:` and that no request
is given is not read.

Of a named credential, this version reads what it signs in or connects with: the named credential refers to it,
`confirmed`, with the origin `parser:xml` and the `via` `credential`. One of the newer kind names in its parameters
an external credential, a certificate and an outbound network connection. One of the older kind, which holds its
address and its sign-in itself, names an authentication provider, a certificate, a certificate that signs a token and
an outbound network connection. `NamedCredential` is among the types an answer counts as read. Nothing of an external
credential is read, and an answer names `ExternalCredential` among the types that are not analysed.

Of a profile, a permission set and a muting permission set, this version reads every entry that gives access to a
component (decision record [0125](adr/0125-what-profiles-and-permission-sets-grant.md)). The profile or the set
`grants` the object, the field, the record type, the application, the tab, the class, the page, the custom permission,
the flow, the custom metadata type or the custom setting that the entry names, `confirmed`, with the origin
`parser:xml` and the `via` `permission`. `attrs.access` lists what an entry of an object, a field, a record type, an
application or a tab gives, in this order: `create`, `read`, `edit`, `delete`, `view-all`, `modify-all`,
`view-all-fields`, `visible`, `available`, `default`, `default-on` and `default-off`. Any other entry gives the one
access there is, and has no list. An entry that gives nothing, such as a field that is neither read nor edited, a record
type or an application that is not visible, a tab that is hidden, or a class that is not enabled, is no reference: an
org writes such entries into a profile for every component of a retrieve. A muting permission set `grants` what it
takes away from the permission sets of its group, with `attrs.muted` true. A permission set group refers to each
permission set and muting permission set it holds, with the `via` `group`. A profile refers to the page layout it
assigns to the records of an object or of a record type, with the `via` `layout`, by the name of the layout alone where
it is built as one (decision record 0127), to the page or component that overrides an action for its users, with the
`via` `action-override`, as an object does, and to the flow and the Visualforce page of a login flow, with the `via`
`login-flow`. A standard tab, such as `standard-Account`, gives nothing. A field or a record type written without its
object, and a layout name with a `%` that encodes nothing, such as the token of a build tool, are the warning
`NAME_NOT_READ`. The user permissions that an entry turns on, such as `ViewAllData`, name no component: they are the
attribute `userPermissions` of the profile or the set, in the order of the file, and `mutedUserPermissions` of a muting
permission set. The hours and the addresses a user can log in from, the data categories, external data sources, the
principals of external credentials, the addresses of email routing, agents, statuses of presence and any other entry
are not read. The four types are among the types an answer counts as read, and `MutingPermissionSet` is of the logic
tier.

Of an application, this version reads what it names (decision record
[0160](adr/0160-the-pages-an-application-assigns-are-read.md)). An application of Lightning assigns a Lightning page to
the records of an object in an override of an action, also for a record type and a profile: the application refers to
the page or component of each override, and to the object and the record type it is for, `confirmed`, with the origin
`parser:xml` and the `via` `action-override`. An override of the home page, whose object is `standard-home`, names no
object, and an override that assigns no page, of the type `Default` or `Standard`, gives nothing. The profile of an
override is no reference, so that a walk does not go through it to everything it gives access to: the references of the
override hold it in `attrs.profile`. The application refers to its utility bar, a Lightning page (`utility-bar`), to its
logo (`logo`), the asset file an application of Lightning names or the document the older kind names, to each tab it
shows, opens first or opens records in, in a console (`tab`), and to the field by which a console opens a record of a
tab under the record the field leads to (`console-field`). A standard tab, such as `standard-Account`, gives nothing,
and the field of a tab that is no tab of an object is the warning `NAME_NOT_READ`. The settings of a console of the
older kind are not read: where its list of components or its notifications name something, the warning
`NAME_NOT_READ` says so. `CustomApplication` is among the types an answer counts as read, and is of the logic tier. A
pair Salesforce reports from an object to a page that an application assigns to it is no issue: an answer about the
page holds the application, and so does one about the object.

Of a page layout, this version reads what it shows (decision record [0228](adr/0228-page-layouts-are-read.md)). A layout
shows the records of the object that its name gives before the first hyphen, as `Invoice__c-Invoice Layout` does. The
layout of a person account shows an account, the layouts of the page that closes a case and of a case with a feed a
case, and the layout of the profile of a user a user. The layout `reads` each field it shows, `confirmed`, with the
origin `parser:xml` and the `via` `listed-field`: in a section, in the related content, in the mini view and the
highlights of a console, and in a layout of several lines. A field of the contact of a person account, written
`Name__pc`, is the field of `Contact`, and a custom field of a task or an event is the field of the activity. A related
list of a lookup or a master-detail field is named by the child object and the field, as `Invoice_Line__c.Invoice__c`:
the layout refers to that field, with the `via` `related-list`, and reads each column of the list as a field of the
child object (`listed-field`), and the field the list is sorted by (`sort`). A column written with an object in front,
as `Crate__c.Colour__c`, is a field of that object. A column that Salesforce names by a code in capitals, such as `NAME`
or `OPPORTUNITY.AMOUNT`, names no field that can change, and gives nothing. The layout refers to a lookup field whose
record it shows something of, with the `via` `related-record`: the lookup fields whose records the mini view shows and
the lookup of a component of a console, which the file names, and the field of the child object through which a related
list shows a column of another object, which the file does not name. The files of the fields of the child object say
which field leads to that object. Salesforce documents such a column for the two master-detail fields of an object, so
one master-detail field that leads there, besides the field the list is made of, is `probable`. A lookup field that
leads there and each of several fields are `possible`, and so is any field where the files do not name every field of
the child object: one of Salesforce, one of a package in a repository, which holds no file of the field the list is made
of, and one that leads to a user, a group or a record type, where a field of Salesforce without a file can lead there
too. Where the files name every field of a custom child object and no master-detail field leads to the object, the list
can show the column through another field, as through the object a master-detail field leads to: the warning
`PATH_NOT_FOLLOWED` names the other fields of the child object that lead to an object (`details.notFollowed`). A related
list of Salesforce, such as `RelatedContactList`, says which object it shows only in its name: a custom field among its
columns is a field of that object, `probable`, where a file or a description defines it there (decision record
[0256](adr/0256-small-forms-in-flows-layouts-and-modules-are-read.md)), and the warning
`PATH_NOT_FOLLOWED` otherwise, as every custom column of `RelatedCampaignList` is, and a custom button of it is the
warning `NAME_NOT_READ`. The layout refers to each custom button and link, of its object or of the child object of a related
list, with the `via` `button`, to the quick actions of its two lists of actions (`action`), and to a Visualforce page,
an s-control or a canvas app that it holds in an item, beside its feed or in a console (`layout-item`). An action of the
feed, such as `FeedItem.TextPost`, is one that Salesforce provides, and is a reference only where a file of the snapshot
defines a quick action of that name. A standard button, an action of Salesforce whose name starts with an underscore after its object, such as
`EmailMessage._Reply`, and the card and the panels of the social accounts give nothing.
A Lightning component in an item, the chart of a report, an asset of Analytics, a filter of the feed and an action of a
type that is not known are not read, and the warning `NAME_NOT_READ` says so. The layout of the global actions shows no
record: its actions are read, and a field or a button of it is not followed, with a warning. Whether a user may edit a
field on the layout is not kept. `Layout` is among the types an answer counts as read, and is of the logic tier, so a
layout that the org lists and does not hand out is an error of the reading, and `exclude_types` of a source cannot leave
the type out. An answer about a field holds the layouts that show it, and behind each layout the profiles that assign
it. Of 168 layouts of the test org the Dependency API reported 93 rows, and the analysis has every one (run 82 of "Live
org"). It reported no row for about 2,200 more references that the analysis has, most of them to standard fields: a pair
of a layout that no row reports is counted with the reason `standard-field` where it leads to a standard field, and
`other` otherwise.

Where the code of the snapshot names something in a text, a line under the table counts those names by the step of
decision record [0012](adr/0012-dynamic-references-and-confidence.md) that found them, and the places where a part of
a text is not known (decision record [0093](adr/0093-the-coverage-counts-the-names-in-texts.md)):

```
Names in texts of parser:apex: 16 written as one literal, 5 held by metadata, 26 in a text the code builds. Where a part of a text is not known: 7 possible references, 7 paths not followed.
```

A name is written as one literal where its text is one literal of the member, also through a local variable. It is
held by metadata where a field of a record of a custom metadata type or a field set holds all of it, at the place where
the code reads the field, uses a constant or a method that gives the text of the field, or names the field set. Any
other is in a text the code builds: a text it joins, also of the text of a field and a literal, a constant, what a
method gives back or a text a call hands a method, also where each part is a literal. A `possible` reference
stands where a part of a text is not known, and is not counted among the others. The paths not followed are the
warnings `PATH_NOT_FOLLOWED` that a text leads to, of those `PATHS NOT FOLLOWED` counts. Each reference of Apex of the
`via` `text` says its step in `attrs.step`: `written`, `metadata` or `built`. The named credential that the address of
a request names is counted among these names, by its step, which its reference of the `via` `credential` says too,
and an address that is not known among these paths. The line is left out where every number is 0.

The issues of the analysis follow, one line per code with their number and the first of them: an org can have
hundreds. `--json` has every issue. A snapshot without an analysis says so, and names the command that analyses
it. `orglens status` says in the column `ANALYSED` whether the latest snapshot of a source is analysed, and by
which version of the engine.

The cross-check of a snapshot of an org comes next:

```
Cross-check: the Dependency API of Salesforce reports 413 rows. No answer shows that a row is missing.
12 rows are from a component of a type whose rows this version does not compare: FlexiPage 9, WebLink 3.
1 row names a component the org did not list, and is not compared.
2 rows are from a component the snapshot does not hold or that was not analysed, and are not compared.
16 rows are from a version of a flow that the snapshot does not hold, such as a draft, and are not compared.
382 rows were compared. They are 342 pairs of components: the analysis has 332 of them, has 3 as a reference to a part of the object Salesforce names, missed 3, does not read 2, gives nothing on purpose for 1 to an object that holds no metadata, and has 1 from a flow through a lookup field that leads to the object.

Salesforce reports these references, and the analysis has none. Each is an error of the analysis:
FROM                                       TO
CustomField:invoice__c.total__c            CustomField:invoice__c.status__c
ValidationRule:invoice__c.amount_positive  CustomField:invoice__c.amount__c

Salesforce reports this reference, and the analysis has none. It is from a type that an answer reads only in part, and is a warning of the analysis:
FROM                                     TO
LightningComponentBundle:invoicesummary  CustomField:invoice__c.status__c

Salesforce reports these references, which expressions of Visualforce pages, Visualforce components or Aura components name, or of Visualforce components that email templates hold. This version does not read such expressions, and they are no error:
FROM                               TO
ApexPage:invoicelist               CustomField:invoice__c.amount__c
AuraDefinitionBundle:invoicepanel  CustomField:invoice__c.status__c

Salesforce reports this reference to a type of Apex that it names as an object and that holds no metadata, such as the rows of a query with an aggregate function. The analysis gives nothing for such a type on purpose, and it is no error:
FROM                             TO
ApexClass:invoicetriggerhandler  CustomObject:aggregateresult

Salesforce reports this reference from a flow to an object. The flow names a lookup field that leads to the object, and no field or other part of it. The analysis has the reference to the field, which refers to the object, and it is no error:
FROM                      TO
Flow:invoice_line_orphan  CustomObject:invoice__c

The analysis has 162 more references of kinds the API does not report: inherited 1, lookup 7, name-in-text 22, override 1, standard-field 131.
```

A row from a class or a trigger is met by a reference of the class or of any member of it, to the component the row
names or to any member of it, and a row from a component or a page by a reference of the component. What a merge
field of a page names, a field or an object, and what the path of an expression of an Aura component names, a field,
is not read in this version: such a pair is listed apart and is no error (decision record
[0100](adr/0100-the-cross-check-compares-apex-components-and-pages.md)). A pair missed from a type that an answer reads
only in part is listed apart too, as a warning. So is a pair to `AggregateResult`, which a class names as the type of
the rows of a query with an aggregate function, and one to `Name`, the object of the record that a relationship of
several objects such as `Owner` leads to in a query: they hold no metadata, and the analysis gives nothing for them on
purpose, so such a pair is no error (decision records 0110 and 0166).

Several rows can name the same two components, so there are fewer pairs than rows. A list of pairs shows the
first 20, and `--json` has all of them. A snapshot of an org that was taken with `--no-cross-check`, or before
this version, says that the API was not asked. A snapshot of a repository says nothing.

Where the reading is not whole, the first line says why in the place of "No answer shows that a row is missing.":

```
Cross-check: the Dependency API of Salesforce reports 9,214 rows. Rows are missing, or may be: 2 queries were cut off or failed (TIMEOUT). Rows of a component the org did not list may be missing: 1 query near the limit of the API, or that failed, was asked again component by component.
```

The list of the references that only the analysis has then says that their rows can be among those that are
missing or not compared.

In `--json`, `crossCheck` is `null` when the API was not asked. Otherwise it holds:

| Field                            | Meaning                                                                                                                                                                                                                             |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`                          | `whole`: no answer shows that a row is missing. `partial`: rows are missing, or may be. `none`: the org answered no query, and nothing was compared.                                                                                |
| `readAt`, `requests`, `rows`     | When the reading the snapshot holds ended, with how many requests, those for the versions of flows and those of a reading before it that stopped (decision record 0212) among them, and how many different rows the snapshot holds. |
| `queriesCutOff`, `queriesFailed` | Queries near the limit with no smaller part to ask for or shown to be cut off by the others, and queries that failed and whose rows no other query gave.                                                                            |
| `queriesNotProven`               | Queries near the limit, or that failed, that were asked again per component, for more components than one query names. Rows of a component the org did not list may be missing.                                                     |
| `code`                           | The code of the first failure, such as `INVALID_TYPE`, `TIMEOUT` or `REQUESTS_USED_UP`, or `null`. The last is a code of OrgLens.                                                                                                   |
| `comparison`                     | What the comparison found, or `null` if nothing was compared: the API gave nothing, or the snapshot has no analysis with a comparison.                                                                                              |

`comparison` holds:

| Field                            | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rows`                           | The rows that were looked at.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `rowsNotAnalysed`, `notAnalysed` | Rows from a component of a type whose rows this version does not compare, in all and per `type`, with `rows`. The type is the metadata type where the row was matched, `CustomMetadata` for a record of a custom metadata type, and else the type the API writes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `rowsNotMatched`                 | Rows with an end that is no component the org listed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `notListed`, `fromNotListed`     | Of `rowsNotMatched`: the components of an analysed type that rows are from and that the org did not list, per `type` as the API writes it (`CustomMetadata` for a record of a custom metadata type), with `components`, `rows` and `whole`, which is `false` where the reading does not show that it read every row of such components of the type. `components` counts them by their ids. And what Salesforce reports them to refer to, each with `type`, `name` as the API writes it, behind the prefix of its package where it has one, and `to`, the key of the component that the other end of the row is matched to: one the org listed, also where it was not handed out, or a standard object. Two such components of one type and one name are one in `fromNotListed`, so it can hold fewer of them than `components` counts. Each pair is a warning `NOT_LISTED` (decision record 0226). Both are empty for a comparison an earlier version made. |
| `rowsNotHeld`                    | Rows from a component of an analysed type that the snapshot does not hold, or that was not analysed: whose analysis failed, a class without code or a flow without content.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `rowsOtherVersion`               | Rows from a version of a flow that is not the one the snapshot holds: a draft beside the active version, or a version that is neither active nor the latest, such as one a deploy left behind (decision record 0078).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `rowsCompared`, `pairs`          | The rows that were compared, and the different pairs of components they are. `pairs` is the sum of `agreed`, `coveredByPart` and the lengths of `missed`, `notRead`, `throughComponent`, `throughBundle`, `noMetadata`, `throughLookup`, `byApplication`, `ofAggregate`, `polymorphic`, `recordPage` and `notFollowed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `agreed`                         | Pairs the analysis has as well.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `coveredByPart`                  | Pairs to an object for which the analysis has a reference from the same component to a part of the object, and none to the object.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `missed`                         | Pairs Salesforce reports and the analysis lacks, each with the keys `from` and `to`. Each is also an issue `REFERENCE_MISSED`: an error from a type an answer reads, and a warning from one it reads only in part.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `notRead`                        | Pairs Salesforce reports and the analysis lacks, from a Visualforce page or a Visualforce component to a field or an object or from an Aura component to a field, which an expression names and this version does not read, and from an email template that holds a Visualforce component of the snapshot to a field or an object whose name no file of the template holds as a word, which an expression of the component can name (decision record 0198). They are no issue.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `throughComponent`               | Pairs Salesforce reports and the analysis lacks, from an email template, a page or a Visualforce component to what a Visualforce component of the snapshot that it holds as a tag or a page of the snapshot that it includes refers to, also further on, or what the controller of such a component or page or one of its extensions refers to. Salesforce reports for a template what its components name, and as far as is known for a page or a Visualforce component what the components it holds and the pages it includes name. They are no issue (decision records 0198 and 0208). An earlier version counted them in `missed`, and a later one before decision record 0208 only those of a template, through the components it holds itself.                                                                                                                                                                                                        |
| `throughBundle`                  | Pairs Salesforce reports and the analysis lacks, from an Aura component to an Aura component or a Lightning web component that the analysis reaches from it through references between such components, in two steps or more. As far as is known, Salesforce reports for an Aura component what the components it holds, extends or names refer to. They are no issue (decision record 0199). An earlier version counted them in `missed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `noMetadata`                     | Pairs Salesforce reports and the analysis lacks, to `AggregateResult`, the type of the rows of a query with an aggregate function, or to `Name`, the object of the record that a relationship of several objects leads to, which hold no metadata. They are no issue (decision records 0110 and 0166). An earlier version counted them in `missed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `throughLookup`                  | Pairs Salesforce reports and the analysis lacks, from a flow to an object, where the flow refers to a lookup or master-detail field whose file says that it leads to the object, in any way and at any confidence, and to no field or other part of the object. The analysis has the reference to the field, which refers to the object. They are no issue (decision record 0159). An earlier version counted them in `missed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `byApplication`                  | Pairs Salesforce reports and the analysis lacks, from an object to a page or a component, where an application refers to that page or component and to that object in its overrides of actions. The analysis has the references from the application to both. They are no issue (decision record 0160). An earlier version counted them in `missed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ofAggregate`                    | Pairs Salesforce reports and the analysis lacks, from a class or a trigger to a field of an object, where one query in brackets of it that gives rows of `AggregateResult` reads that object, a lookup field of it that leads to another object, and a field of the same name of that other object. Salesforce reports such a field where a query with an aggregate function names a field of that name through the lookup. They are no issue (decision records 0172 and 0201). A version before record 0172 counted them in `missed`, and one before record 0201 counted them where Salesforce reported a pair from the class or the trigger to `AggregateResult` and the three references were of any query.                                                                                                                                                                                                                                              |
| `polymorphic`                    | Pairs Salesforce reports and the analysis lacks, from a flow to an object, where the flow refers to a lookup field that the description of the org gives more than one object, the object of the pair among them, and no file of the flow holds the name of the object as a word outside a list of the objects that Process Builder writes for a field a process sets. Salesforce reports one of the objects such a field can lead to. They are no issue (decision records 0193 and 0206). An earlier version counted them in `missed`.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `recordPage`                     | Pairs Salesforce reports and the analysis lacks, from a knowledge article type (`__kav`) to a Lightning page whose file says that it is the record page of that object. No file of the snapshot assigns the page. They are no issue (decision record 0193). An earlier version counted them in `missed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `notFollowed`                    | Pairs Salesforce reports and the analysis lacks, from a class or a trigger to an object, where the analysis of the class or the trigger left a `PATH_NOT_FOLLOWED` that names a relationship whose end it does not know, and not of a text. The object can be the one at the end of the relationship. Each is a warning `REFERENCE_MISSED`, not an error (decision record 0183). An earlier version counted them in `missed`, and a comparison it stored reads with none until `orglens analyse` compares again.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `onlyOrgLens`                    | Pairs the analysis has, of a kind the API reports, without a row that was compared.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `notReported`                    | Pairs the analysis has without a row, of a kind the API does not report: per `reason`, with `pairs`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

The values of `reason` are `standard-field`, `standard-object`, `inactive-rule`, `lookup`, `lookup-filter`,
`roll-up-summary`, `controlling-field`, `value-set`, `display-field`, `default-value`, `workflow-rule` (a reference of a
workflow rule), `workflow-action` (a reference of an email alert, an outbound message or a task), `field-update` (a
reference of a field update that is not in its formula), `custom-metadata` (a reference of a record of a custom metadata
type that is not to the type of the record), `record-type` (a reference of a record type), `subflow` (a reference of a
flow to a flow it starts or overrides), `name-in-text` (a reference of a flow or of Apex that only a text names),
`global-variable` (a reference of a flow to a field of a custom setting or a custom permission that only its formulas
name), `action-override` (a reference of an object to a Visualforce page, a Lightning component or an s-control that
overrides one of its actions, or of an application to such a page or component, or to the object or the record type of
an override),
`application-tab` (a reference of an application to a tab), `report-type` (a reference of a report type), `quick-action`
(a reference of a quick action), `credential` (a reference to a named credential that the address of a request names, or
of a named credential to its external credential), `override` (a call of an Apex class to a class below it or below a
class or an interface it refers to, whose override of a method the call can reach), `inherited` (a reference of an Apex
class to a class above another one it refers to, such as the class that declares a method that the code calls on a class
below it, which Salesforce reports in its place), `field-attribute` (a reference of a Lightning web component or an Aura
component to a field that only an attribute names), `permission` (a reference of a profile, a permission set, a muting
permission set or a permission set group) and `other`. A pair to a standard field or a standard object has one of the
first two, from any component but those of `permission`. A later version can add one.

Last comes how the org described the objects of a snapshot of an org:

```
Descriptions: the org described 609 of the 612 objects the snapshot holds a file of or its flows read: it does not know 1, and gave no description of 2 (TIMEOUT). It took 3 minutes and 12 seconds.
```

Where it described every object, the line is `Descriptions: the org described the 612 objects the snapshot holds a file
of or its flows read.`, followed by the time. A snapshot that a version before decision record
[0207](adr/0207-a-snapshot-describes-the-objects-its-flows-read.md) took asked only for the objects it holds a file of,
though its line names both. A snapshot of an org that a version before the descriptions took says that the org was not
asked to describe its objects. A snapshot of a repository says nothing, and a snapshot of an org that holds no object
says nothing of descriptions.

After it comes how the org listed its objects:

```
Objects: the org listed 1204 objects. It took 1 second.
```

Where the org gave no list, the line is `Objects: the org gave no list of its objects (TIMEOUT). An object of Salesforce
that the snapshot holds no file of is known only where the short lists of OrgLens name it.`, followed by the time. A
snapshot that a version before the list took says that the org was not asked for it.

Between the analysis and the cross-check stands what nobody can change, where there is any (decision record
[0253](adr/0253-what-nobody-can-change-is-no-warning.md)):

```
Out of reach, and no warnings: no change of the source or of orglens.toml makes OrgLens read these. --json names each of them.
- Salesforce hides the code or a file of 3 components of managed packages: 2 ApexClass and 1 Flow. What they refer to is not known or only in part, and an answer it can matter to says so.
- The Salesforce library that OrgLens reads metadata with does not know the type of 2 files: 2 Mystery. They are not in the snapshot. exclude_types of the source in orglens.toml leaves the type out.
```

The first line counts each component with an issue `CODE_HIDDEN` or `FLOW_NO_CONTENT` of the analysis, or with an issue
`APEX_NO_CODE` about a file of code that holds `(hidden)`. The second counts the files of types the org describes, that
the Salesforce library does not know and that are outside the logic tier, each file once. An org that lists the
components of such a type misses every one of them, with an issue `NOT_RETRIEVED` for the type. It is a note as well
where each component it counts has the name of such a file, and stays a warning otherwise. None of these is among the
warnings of the tables above, and none changes the status of the snapshot or the exit code. In `--json`, `outOfReach`
holds the numbers, and each issue is in `issues` with the severity `info`. To leave such a type out of the snapshots,
name it in `exclude_types` ([configuration.md](configuration.md#a-source-of-kind-org-or-sandbox)). A snapshot that an earlier version took and
analysed is shown the same way: the severity is told when the report is made.

| Field          | Meaning                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `hiddenCode`   | The components of which Salesforce hides the code or a file, per type, sorted by `type`, each with `type` and `components`: how many. |
| `unknownTypes` | The files of unknown types, each with `types`, the types the org keeps in their folder, and `places`: how many.                       |

In `--json`, `descriptions` is `null` for a snapshot the org was not asked for. Otherwise it holds:

| Field                 | Meaning                                                                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`               | `whole`: the org described every object it was asked for. `partial`: it described some. `none`: it described none.                              |
| `startedAt`, `readAt` | When the first request was sent and when the reading ended. The difference is the time it took.                                                 |
| `requests`            | How many requests were sent, the repetitions among them.                                                                                        |
| `asked`, `described`  | The objects the snapshot holds a file of or its flows read, which the org was asked to describe, and those it described.                        |
| `unknown`, `failed`   | The objects the org does not know, and those of which no description came.                                                                      |
| `code`                | The code of the first failure, such as `TIMEOUT` or `INVALID_SESSION_ID`, or `null`.                                                            |
| `list`                | How the org listed its objects, below, or `null` where it was not asked: a version before the list took it, or the snapshot has not got so far. |

`list` holds `state`, `whole` where the org gave its list and `none` where it gave none, `startedAt` and `readAt` of the
request, of the second where the list was asked for again, `requests`, with the repetitions, of both, `objects`, how
many objects the org listed, and `code`, the code of the failure, such as `TIMEOUT` or `NOT_AN_OBJECT_LIST` for an
answer that is no list, or `null`, of the second where both failed (decision record
[0211](adr/0211-a-snapshot-asks-again-for-the-object-list.md)).

The issue codes of the reading (`stage` is `read`):

| Severity  | A source of the kind `git`                                                                                          | An org or a sandbox                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `error`   | `FOLDER_MISSING`, `FOLDER_UNREADABLE`, `FILE_UNREADABLE`, `NAME_NOT_UTF8`, `RESOLVE_FAILED`, `APEX_FILE_UNRESOLVED` | In the logic tier: `LISTING_FAILED`, `RETRIEVE_FAILED`, `NOT_RETRIEVED`, `RESOLVE_FAILED`                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `warning` | `LINK_SKIPPED`, `FILES_NOT_METADATA`, `COMPONENT_DEFINED_TWICE`, `PROJECT_FILE_INVALID`                             | Outside the logic tier: `LISTING_FAILED`, `RETRIEVE_FAILED`, `NOT_RETRIEVED` and `RESOLVE_FAILED`, the last two but for a type that only the org describes. In any tier: `TYPE_NOT_READ`, `TYPE_NOT_EXCLUDED`, `ACCESS_INCOMPLETE`, `FLOW_ACCESS_UNKNOWN`, `TRANSLATIONS_INCOMPLETE`, `PROFILE_SETTINGS_INCOMPLETE`, `RETRIEVE_MESSAGES`, `FILES_NOT_METADATA`, `FILE_RETRIEVED_TWICE`, `CROSS_CHECK_NOT_READ`, `CROSS_CHECK_PARTIAL`, `FLOW_VERSIONS_NOT_READ`, `FLOW_VERSION_UNKNOWN`, `DESCRIPTIONS_PARTIAL`, `OBJECT_LIST_NOT_READ`                   |
| `info`    | `FILES_IGNORED`, `COMMIT_UNKNOWN`, `WORKING_TREE_MODIFIED`, `CHANGED_WHILE_READ`                                    | Outside the logic tier, for a type that the org describes and the Salesforce library does not know: `RESOLVE_FAILED`, and `NOT_RETRIEVED` where the files came back. In any tier: `CHUNK_SPLIT`, `UNLISTED_COMPONENTS`, `RETRIEVED_WITHOUT_PREFIX`, `RETRIEVED_UNDER_ANOTHER_NAME`, `PARTS_ASKED_BY_NAME`, `SNAPSHOT_RESUMED`, `SNAPSHOT_GIVEN_UP`, `SNAPSHOT_REFRESHED`, `SNAPSHOT_NOT_REFRESHED`, `CHUNKS_SIZED`, `TYPES_EXCLUDED`, `FLOW_NEWER_VERSION`, `ACTIVE_FLOW_NOT_RETRIEVED`, `ACCESS_RETRIEVED`, `CROSS_CHECK_KEPT`, `CROSS_CHECK_READ_AGAIN` |

An issue about several components of an org carries their number in `details.count` and at most the first 50
names in `details.components`. `LISTING_FAILED`, `TYPE_NOT_READ`, `NOT_RETRIEVED`, `UNLISTED_COMPONENTS`,
`RETRIEVED_WITHOUT_PREFIX` and `RETRIEVED_UNDER_ANOTHER_NAME` name the type in `details.type`. The names of
`RETRIEVED_WITHOUT_PREFIX` are the ones the org lists, with the prefix. Where `details.heldAs` is `listed`, they are
the names the snapshot holds them under too. The names of
`RETRIEVED_UNDER_ANOTHER_NAME` are the ones the org lists too: with the ending of the file where `details.reason`
is `file-ending`, under the object `Account` where it is `person-account`, and without the outer folders where it
is `folder-path`. Both notes name them in the order of the listed names. `PARTS_ASKED_BY_NAME` counts and names
the components Salesforce cannot find, each as type and name, and carries the number of parts that are asked for
in `details.parts`. `RETRIEVE_FAILED` and `CHUNK_SPLIT` carry what Salesforce said in `details.said`, and
`RETRIEVE_MESSAGES` its remarks in `details.messages`. `LISTING_FAILED`, `RETRIEVE_FAILED` and `CHUNK_SPLIT` carry
the code Salesforce gave for its refusal in `details.code`, or `null` if it gave none, or `ANSWER_TOO_LARGE` where
OrgLens could not read the answer as one text (decision record 0137), or `ZIP_NOT_RECEIVED` where the zip file of a
retrieve did not arrive (decision record 0221). A program reads the code there and not out of the text.
`CROSS_CHECK_NOT_READ` carries the code of the first failure in `details.code` and the number of requests in
`details.requests`. `FLOW_VERSIONS_NOT_READ` is written where the answer of
`FlowDefinition` is not whole, where it is whole and leaves out a flow the org listed, or where the answer of `Flow`
is not whole. It carries the code of the failure of `FlowDefinition` in `details.code`, or `null`, the state of its
answer in `details.state` (`whole`, `partial` or `none`), how many flows the org named in `details.flows`, how many
of the flows it listed it named no version of in `details.notNamed`, the code of the failure of `Flow` in
`details.versionsCode`, or `null`, the state of its answer in `details.versionsState` (`none` too where the org
named no flow and was not asked), and the number of requests of both in `details.requests`.
`CROSS_CHECK_PARTIAL` carries `details.cutOff`, `details.failed`, `details.unproven`, `details.code` and `details.rows`,
and where the reading stopped, `details.stopped`: why in `why` (`unreachable` where the org could not be reached, was
not there for the moment or did not answer in time, `other` for a login the org does not accept, the requests used up
or refusals from the start),
the code of the failure it stopped at in `code`, that query in `query`, by the types its condition names as `from` and
`to`, or `null`, the numbers of types it leaves out by name as `notFrom` and `notTo`, and the numbers of components it
names and leaves out by id as `components` and `notComponents`, and in `notAsked` the types of the components that
refer whose rows it was to ask for by name and did not ask for to the end, in the order it asks for them. The rows of
the types that no such query names were not asked for to the end either. `CROSS_CHECK_READ_AGAIN` carries the code the
first reading stopped at in `details.code`, the reading the snapshot holds in `details.kept`, `first` or `second`, the
requests and rows of each in `details.first` and `details.second`, and of the second also `stopped` and `code`: why
it stopped and the code, or `null` where it did not. The requests of the reading the snapshot holds count both.
`CROSS_CHECK_KEPT` is written by a refresh that asks the Dependency API. It carries the snapshot it refreshes in
`details.keptFrom`, the rows it kept in `details.rows`, the components whose rows it kept in `details.components`, and
those per type in `details.types`, an object sorted by type. Where it kept none, the three are `0`, `0` and `{}`, and
`details.why` says why: `not-read` (the snapshot before holds no rows the org gave), `not-scoped` (an earlier version
read them without saying which it read whole, and the reading was not `whole`), `none-whole` (it read the rows of none
of the components the refresh took over whole, or of none whose rows are to components the org lists now as it did
then) or `not-answered` (the org answered no query). Where it kept some, `details.why` is `null`.
`DESCRIPTIONS_PARTIAL` carries the number of objects asked for in `details.asked`, of those the org does not know in
`details.unknown` and of those it gave no description of in `details.failed`, the code of the first failure in
`details.code`, or `null`, and the number of requests in `details.requests`. `details.unknownObjects` and
`details.failedObjects` name the first 50 of each, in the order they were asked for. `OBJECT_LIST_NOT_READ` carries the
code of the failure in `details.code` and the number of requests in `details.requests`, of both readings where the
list was asked for again.

`LISTING_FAILED`, `RETRIEVE_FAILED`, `NOT_RETRIEVED` and `RESOLVE_FAILED` of an org carry `details.tier`: `logic`
for an error, `other` for a warning, and for a `RESOLVE_FAILED` of the severity `info`. A warning `NOT_RETRIEVED` with `details.holdsNothing` or `details.ofPackages`
set to `true` carries the tier of its type, which can be `logic`. `RETRIEVE_FAILED` carries the types of its
components in `details.types`, sorted. Those are the types that are retrieved by name: a field that fails with its
object is not named.
`RESOLVE_FAILED` carries in `details.types` the types the file or component can be of: the type of the
component, or the types that keep their files in the top folder of the file with the types of their parts. The
types are those the Salesforce library knows for the folder. Where it knows none, they are the types the org
describes with that folder, and `details.describedByOrg` is `true`. Outside the logic tier such an issue has the
severity `info`. The list is empty when nothing tells the
type. When the org was asked for its types and refused, the message says so and what the org answered.
`details.at` names what could not be read, as the message does in its first words: the path of a file or a
folder of the retrieve, or the type and the name of a component. It can also be an entry of the zip file beside
its folder `unpackaged`, or a path of the files as they were converted. The text of `snapshot` and `coverage`
shows one line for the issues with the same `details.types` whose messages say the same once that place is taken
out of them, with their number and the first of them. Where `details.types` is empty, only the issues whose place
starts with the same folder share a line: nothing else says that the files are of one kind, and the line shows
the place of the first only. An issue without `details.types` has a line of its own: every issue of a Git source,
and those of a snapshot taken before the field existed.

`FLOW_NEWER_VERSION`, `ACTIVE_FLOW_NOT_RETRIEVED` and `FLOW_VERSION_UNKNOWN` are about one flow: they are the
only issues of the reading whose `component` is not `null`, but the key of the flow, and `details.flow` is its
name. The text of `snapshot` and `coverage` shows one line for each of the three codes, with the number of
flows and the first issue, and for `FLOW_VERSION_UNKNOWN` one line for each `details.reason`.
`FLOW_NEWER_VERSION` carries the number of the active version in `details.version`
and the state of the newer one, such as `Draft`, in `details.newer`. `ACTIVE_FLOW_NOT_RETRIEVED` carries the same
and what Salesforce said or handed out in `details.said`. `FLOW_VERSION_UNKNOWN` carries the state of the file in
`details.state`, `["Flow"]` in `details.types`, and why the active version is not asked for in `details.reason`:
`no-definition`, `excluded` (`exclude_types` leaves `FlowDefinition` out), `definition-unreadable` (the file is no
definition, or names a number that cannot be read) or `not-listed` (the org lists no flow under the name of the
file). With `not-listed`, the definition names an active version, `details.version` holds its number, and the
file that is analysed is known not to be the active version.

`ACCESS_RETRIEVED` carries how many profiles, permission sets, groups and muting permission sets the org listed in
`details.asked`, how many components were asked for with them in `details.granted`, how many definitions of flows in
`details.definitions`, the number of retrieves in `details.retrieves`, how many of those the snapshot holds in
`details.held`, how many of them came back in `details.whole`, and when the first retrieve began and the last ended
in `details.startedAt` and `details.endedAt`. It counts the translations the org listed in `details.translations`,
how many of them the snapshot holds in `details.translationsHeld` and how many of those came back in
`details.translationsWhole`, and `details.granted` counts what they translate too, each component once, as
`details.retrieves` counts their retrieves (decision record 0161). A snapshot taken before that record has none of the
three. It counts the settings of profiles the org listed in `details.settings`, `0` where the org lists no profile, how
many of them the snapshot holds in `details.settingsHeld` and how many of those came back with the profiles in
`details.settingsWhole`, and `details.retrieves` counts their retrieves too (decision record 0178). A snapshot taken
before that record has none of the three. A refresh that took the profiles and permission sets over from the snapshot
before has `details.takenOverFrom`,
that snapshot, and `details.takenOver`, how many it took over, asks for none of them (`details.asked` is `0`), and holds
the `FLOW_ACCESS_UNKNOWN` of that snapshot (decision record 0177). `ACCESS_INCOMPLETE` names the types of the components
that did not come back in `details.types`, sorted, counts them in `details.count` and names them in
`details.components`, each as type and name. `details.givenUp` is `true` where the rest was not asked for after a
retrieve that failed. Where a retrieve failed, `details.said` and `details.code` say what Salesforce said of the last
one, as for `RETRIEVE_FAILED`. A snapshot taken before decision record 0126 has the warning with `details.types` alone,
which names `Profile` and `PermissionSet` where the org listed a component of the type. `FLOW_ACCESS_UNKNOWN` has
`details.types` `["Profile"]`, counts and names the profiles that came back in `details.count` and `details.components`,
each as type and name, names at most the first 50 flows the snapshot holds without a definition that came back from the
retrieve in `details.flows`, by the names they came back with, and counts them in `details.flowCount`, and says in
`details.excluded` whether the source leaves `FlowDefinition` out. `TRANSLATIONS_INCOMPLETE` names the types of the
translations that did not come back in `details.types`, sorted, counts and names them in `details.count` and
`details.components`, each as type and name, and has `details.givenUp`, and where a retrieve failed `details.said` and
`details.code`, as `ACCESS_INCOMPLETE` does. `PROFILE_SETTINGS_INCOMPLETE` does the same for the settings of profiles
that did not come back with the profiles.

`TYPES_EXCLUDED` carries the types a snapshot left out in `details.types`, sorted, and their number in
`details.count`: the types `exclude_types` names, with their parts and their folders. `TYPE_NOT_EXCLUDED` carries
the name in `details.type` and why it was not left out in `details.reason`: `unknown` (the org describes no such
type), `part` or `folder` (its components are parts or folders of the type in `details.of`), or `logic-part` (the
type in `details.of`, a part of it, is of the logic tier). No type of Salesforce is known that gives
`logic-part`. A fifth value, `logic`, says that the type is of the logic tier itself. The file is refused for
such a name, so no snapshot of this pre-release has it.

An issue about several files carries their number in `details.count` and at most the first 50 paths in
`details.paths`. `COMPONENT_DEFINED_TWICE` carries every component in `details.components`, each with its `type`, its
`fullName`, the `paths` of its definitions, sorted, and in `read` the path of the definition that is read, the first of
them (decision record [0214](adr/0214-a-component-in-two-folders-is-read-from-one.md)). The analysis reads the files of
that definition alone, and the files of the others stay in the snapshot as they are. A deploy of the folders may hold
another: the Salesforce CLI ships the definition of the folder that comes last in its list. The text of `snapshot`,
`coverage` and `source check` lists every component after the table of the issues, with a line for each definition,
and marks the one that is read. Details that an earlier version wrote have no `read` and hold at most the first 50
components, and the text says so. Only components without parts are looked at: a class or a field in two package
directories is reported, an object whose file is in two of them is not.

The issue codes of the analysis (`stage` is `analysis`), for every kind of source:

| Severity          | Code                                               | Situation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `error`           | `FILE_UNREADABLE`                                  | A file of the snapshot could not be read from the database.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `error`           | `XML_NOT_UTF8`, `XML_MALFORMED`, `XML_UNSUPPORTED` | A file is not text in UTF-8, is not well-formed XML, or holds something the reader of OrgLens does not read. An "&" that starts no reference XML knows is not refused: it is read as the character (`XML_BARE_AMPERSAND`). The body of an email template is no XML, and only the first and the last can be said of it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `error`           | `METADATA_UNEXPECTED`                              | A file holds another type than its name says, or a part inside it has no name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `error`           | `KEY_INVALID`, `KEY_COLLISION`                     | The name of a component gives no key, or two components give the same key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `error`           | `ANALYSIS_FAILED`                                  | The analysis of one component failed. The component is kept, without attributes and references. This points at a bug.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `error`           | `RESOLVE_FAILED`                                   | A file of the snapshot could not be read as metadata by the Salesforce library.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `error`           | `REFERENCE_MISSED`                                 | Salesforce reports that a component of a type an answer reads refers to another, and the analysis found no such reference (`details.from`, `details.to`, and `details.origin`, which is `dependency-api`). Only a snapshot of an org that was cross-checked can have it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `error`           | `FILES_NOT_PLACED`                                 | Files of the snapshot belong to no component (`details.count`, `details.paths`): another file of their component is missing, such as the `-meta.xml` file of a class that went away while the source was read, or this version places them differently.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `error`           | `APEX_MALFORMED`                                   | The parser of Apex cannot read a class or a trigger, or the file holds more than the one it declares (`details.line` and `details.column` of the first place), or is not text in UTF-8 (both null). Nothing of its Apex is analysed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `warning`         | `NAME_NOT_READ`                                    | A value that should be a name is not built like one, an action of a workflow rule or an override of an action of an object has a type that is not known here, or none, a merge field of an email template or a name in a formula of a quick action starts with a name that is not known there, which in a Lightning email template is a name the snapshot knows no object of, the body of an email template names an asset file by an address, or by the name a retrieve writes for one, in a form that is not known here, a Lightning web component imports a module or holds a tag of a form that is not known here, or imports a module while its code runs, or a style sheet of it imports a style sheet of a form that is not known here, by no string or with a word not in small letters, or names in a selector an element of a namespace or in a form that is not known here, or the element of a component in a selector that holds what no selector of CSS does, in the block of its rule or in a block that has no selector, or an Aura component names a controller, a component, a label, a static resource, the class of a data source or an object of its design in a form that is not known here, or a label or a static resource while its code runs, or a Visualforce page names a controller, an extension or a standard controller in a form that is not known here, or does not start with `apex:page`, or a Visualforce component names a controller or an extension in a form that is not known here, or does not start with `apex:component`, or a page or a Visualforce component holds a tag of a namespace or of a form that is not known here, or names a static resource, a page or a label in an expression or a page to include in a form that is not known here, or an application or a component that it starts with Lightning Out in a form or of a namespace that is not known here, or the markup of a Visualforce email template holds a tag of a namespace or of a form that is not known here, or a comment or a tag that is not closed, after which no tag is read, or a local action of a flow names a component of another namespace than `c`, or of none, or a page layout holds a custom button of a related list of Salesforce, whose object is not known, a Lightning component, the chart of a report, an asset of Analytics or a filter of its feed, which are not read, an action of a type that is not known here, or of none, or a name that is not built like one, or a record of a custom metadata type gives a field that no file the snapshot read defines one name, which a relationship can hold and which is no field as an account shows it that the snapshot holds, or a value of no type that can be a name, so that what the value names is not known (`details.field`). No reference is made for it, but for one name of the type `xsd:string` that is a field as a text. |
| `warning`         | `RESOURCE_NOT_FOUND`                               | A flow names a resource it does not hold. Nothing is read of that name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `warning`         | `PATH_NOT_FOLLOWED`                                | Nothing says where a relationship leads (`details.relationship`), what a resource of a flow, or a name after it such as a result of an Apex action, holds (`details.resource`), the object of the records DML of Apex writes (`details.op`), the fields `FIELDS()` reads (`details.object`) or, with none, what a name is a field of, a text of Apex names or the address of a request of Apex begins with, or the object of a related list of Salesforce that a page layout shows a custom column of, or no file says through which field of the object of a related list a page layout shows a column of another object (`details.object`, the object of the list, and `details.leadsTo`, the other object). Names: `details.notFollowed`, end: `details.endsAt`, reader: `details.origin`. A warning that a name in a text of Apex leads to has `details.via` `text`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `warning`         | `ELEMENT_NOT_FOUND`                                | A component that the Salesforce library finds inside a file, such as one custom label, is not found there by its name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `warning`         | `FORMULA_NOT_READ`                                 | A formula was not read as a whole. The names among its tokens are recorded as `probable`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `warning`         | `FLOW_ELEMENT_UNKNOWN`                             | A flow holds an element of a kind that is not known here. The names in it are read as in the kinds that are known, and recorded as `probable`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `warning`, `info` | `APEX_NO_CODE`                                     | A class or a trigger has no code: its file holds `(hidden)`, as Salesforce hands out a class of a managed package, or there is no file of code beside its `-meta.xml` file (`details.path`). The component keeps its row and is not analysed, so what it refers to is not known. `info` for the hidden code, which nobody can change, and `warning` for the missing file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `info`            | `FLOW_NO_CONTENT`                                  | A flow's file holds no element and no status, only settings such as its label, as Salesforce hands out a flow of a managed package that does not show its content (`details.path`). The component keeps its row and is not analysed, so what it refers to is not known, and the cross-check does not compare its rows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `info`            | `CODE_HIDDEN`                                      | A file of a Lightning web component, an Aura component, a Visualforce page or a Visualforce component that would be read holds `(hidden)` and nothing else, as the test org handed out the files of metadata of Lightning web components that are, as far as is known, of a managed package (`details.path`, the first such file, `details.count`, and at most the first 50 in `details.paths`). The file is not read, so what it names is not known. Where no file of the JavaScript or the markup of the component is read, the component keeps its row and is not analysed, and the cross-check does not compare its rows. A style sheet that is read does not count where a file of the JavaScript or the markup holds `(hidden)`, nor one of an Aura component ever.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `warning`         | `RELATIONSHIP_GUESSED`                             | Apex names a relationship that no file of the snapshot and no description defines (`details.relationship` of `details.object`). It is taken for the lookup field the rule names (`details.field`), as `probable`, and it can be a child relationship.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `warning`         | `FIELD_NOT_DESCRIBED`                              | Apex names a field that the org described its object without (`details.object`, `details.name`: behind a relationship, the lookup field), and no file of the snapshot defines. The reference is `unresolved`: the org does not know the field, or the user who took the snapshot cannot see it. There is no warning where the code asks the object for the field first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `warning`         | `MERGE_FIELD_NOT_CLOSED`                           | A merge field in a text of a flow or of an email template, or an expression of a Visualforce page or a Visualforce component, is not closed. Nothing is read of it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `warning`         | `FILE_NOT_READ`                                    | The reader of the JavaScript or of the markup of a Lightning web component or an Aura component, of a style sheet of a Lightning web component or an Aura component, or of the markup of a Visualforce page or a Visualforce component, stopped at something that is not closed, such as a string or a comment (`details.path`, `details.line`, `details.column`). What the file names before it is kept, and what it names after it is not known. Of a style sheet of a Lightning web component, a bracket that is not closed stops the reader too, and a selector in which it stops is not read. Of a page or a Visualforce component, the first start tag is read on its own: where the reader stops before its end, nothing of the file is kept, and where it stops after it, the references of that tag are kept with what the file names before the place. In the markup of a Visualforce email template, whose merge fields are read whole, it is `NAME_NOT_READ`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `warning`         | `REFERENCE_MISSED`                                 | Salesforce reports that a Lightning web component, an Aura component, a Visualforce page or a Visualforce component refers to another, and the analysis found no such reference, with the details of the error of that code. An answer reads the type only in part (decision records 0100 and 0101). Or Salesforce reports that a class or a trigger refers to an object, and the analysis did not follow a relationship whose end it does not know, which can lead to the object, with `details.apart` `notFollowed` (decision record 0183). An impact answer counts it where it holds the component the pair is to, or for `--outgoing` the one it is from.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `warning`         | `NOT_LISTED`                                       | Salesforce reports that a component whose id the org did not list, and whose name is that of no component the snapshot can hold, refers to a component of the snapshot (`details.type` and `details.name` as the Dependency API writes them, `details.to`). The snapshot does not hold the first. It is of no component. An impact answer of what refers to a component names it in `notCovered.notListed` where it holds the component it refers to, or a part of it, within its `--depth`, and says then that it may miss something. Or, with `details.cutOff`, `details.components` and `details.rows`: the org did not list components of the type `details.type`, and the reading of the Dependency API does not show that it read every row of such components, so Salesforce may report more of them. Every answer of what refers to a component names that type in `notCovered.notListedCutOff` (decision record 0226).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `info`            | `XML_BARE_AMPERSAND`                               | A file of XML holds an "&" that starts no reference XML knows: an "&" alone, one before an entity XML does not have, such as `&nbsp;`, or one before a character reference that is not finished, such as `&#;`. The reader of OrgLens takes it for the character "&", as the Salesforce CLI does, and reads the file. `details` holds the `path`, the `line` and the `column` of the first such "&" and their `count` in the file. As far as is known, the CLI writes such an "&" as `&amp;` in the files it puts together for a deploy, such as those of an object and of a profile, and hands other files, such as a flow, to Salesforce as they are, which may refuse them (decision record 0213).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `info`            | `ORG_DEFINITIONS_NOT_FOUND`                        | The source has `org_definitions = true`, and the workspace held no snapshot of the org it tracks that ended when the snapshot was analysed (`details.source`). The repository was analysed from its own files alone (decision record [0254](adr/0254-a-repository-looks-up-missing-definitions-in-its-org.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

An issue of the analysis names the component it is about in `component`, by its key, when it is about one
component. An issue about a file as a whole, such as one of the three codes of the reader, names the file in
`details.path` and has `component: null`. Every issue of the reading has `component: null`, but for the three
issues about the version of a flow above.

### The components of a type

`orglens list <type>` lists the components of one metadata type that a snapshot holds (decision record
[0243](adr/0243-what-is-inside-a-component-is-shown-from-its-files.md)), so that one can be named for `show`, `impact`
and `access`. The type is named as Salesforce names it, in any case of letters, such as `ApexClass`, `CustomObject`,
`CustomField` or `Flow`. `orglens coverage <source>` shows the types the source lists components of, with how many of
each. The list is read from the database, so it needs no new snapshot and no connection, and it changes nothing.

```
$ orglens list ApexTrigger
Snapshot #1 of "repo" holds 3 components of the type ApexTrigger.

NAME                FILE
InvoiceLineLimit    force-app/main/default/triggers/InvoiceLineLimit.trigger-meta.xml
InvoiceLineTrigger  force-app/main/default/triggers/InvoiceLineTrigger.trigger-meta.xml
InvoiceTrigger      force-app/main/default/triggers/InvoiceTrigger.trigger-meta.xml

What is inside one of them is shown by: orglens show ApexTrigger:InvoiceLineLimit --source repo --snapshot 1
```

`--match <text>` keeps the components whose names hold the text, in any case of letters. The text is no pattern: a
`*` or a `?` in it is a character as any other. The first line still says how many components of the type the
snapshot holds.

```
$ orglens list CustomField --match tax
Snapshot #1 of "repo" holds 62 components of the type CustomField.
3 have "tax" in their names.

NAME                         FILE
Invoice__c.Tax_Code_Name__c  force-app/main/default/objects/Invoice__c/fields/Tax_Code_Name__c.field-meta.xml
Invoice__c.Tax_Rate__c       force-app/main/default/objects/Invoice__c/fields/Tax_Rate__c.field-meta.xml
Tax_Code__c.Rate__c          force-app/main/default/objects/Tax_Code__c/fields/Rate__c.field-meta.xml

What is inside one of them is shown by: orglens show CustomField:Invoice__c.Tax_Code_Name__c --source repo --snapshot 1
```

- `--source` and `--snapshot` choose the snapshot, as for `impact`.
- A component is of the type its key starts with. What another component contains by its name is of a type of its
  own and is listed under it, also where it stands in the file of what contains it: a field, a validation rule, a
  record type and a field set of an object (`Invoice__c.Tax_Rate__c`), a rule and an action of a file of workflow
  rules, a label of the file of labels, and a record of a custom metadata type. A part that only its component names,
  such as a method of a class or an element of a flow, is of no type and is not listed: `show` lists what is inside a
  component.
- The components are sorted by key: by name, without the case of letters.
- `NAME` is the name the other commands take after the type and a colon, as the last line writes it: every name of a
  list is found so. Most names are found alone too, with three exceptions. A name that an object has means the object,
  as `Invoice__c` is the object and not its file of workflow rules. A name that several components of other types have
  is refused as ambiguous. And a name alone is not looked for in a type that `coverage` has no line of and the engine
  does not know by name, such as a custom button in the file of its object in a repository in the metadata format.
- `FILE` is the file that defines the component, for most types its file of metadata. `no file` stands for an object
  of which the snapshot holds only parts, as a repository holds the custom fields of `Account` and no file of the
  object. A column `TEST` says which components are tests where one of them is, and a column `PACKAGE` names the
  managed package of a component where one of them is of a package.
- The command of the last line is written to be run as it is printed in bash, zsh and PowerShell. It names the first
  component of the list whose name has one form for all three: as it is, in double quotes, or in single quotes where the
  name holds a `$`, a backtick, a backslash or a `!`. Where no component of the list has such a name, as one that holds
  a `"`, a typographic quote, or both a `'` and a `$`, or that ends with a blank, the line writes `"<type>:<name>"`, to
  say where a name goes. The forms were run in bash, and not yet in zsh and PowerShell. `cmd.exe` reads no single quotes.
- A name that is no type the snapshot knows is the error `TYPE_UNKNOWN`, with the exit code `2`, and no empty list.
  The hint names the types whose names hold the text, or `coverage`, and `details.types` of the error lists every type
  that can be asked for. The text of `coverage` leaves some of them out: it sums up the types the source has no
  component of in one line, and has no line of a type whose components stand in the files of others and are not
  analysed. The snapshot knows a type where the coverage of the snapshot has a line of it, or where it holds a
  component of it. An org says something of every type it knows, also of one it has no component of: its list is
  empty, and the command ends with `0`. A repository says something only of the types it holds files of, so there the
  name of a type it has no component of is refused.
- The command ends with `5`, and `complete` is `false`, where the snapshot may hold fewer components of the type than
  the source has. The list is printed all the same, and a sentence for each reason stands before it, followed by
  `coverage`, which shows the counts and the issues of the snapshot. The reasons:
  - The source lists more than are in the snapshot with all their files, it refused to list them, Salesforce never
    lists them, as it is for standard value sets, or `exclude_types` of the source leaves the type out.
  - The snapshot has the files of more components of the type than it holds: `held` is less than `retrieved`. The
    analysis keeps one of two components whose names differ only in the case of letters, which are one to Salesforce,
    and none of a name that no key can hold.
  - An error of the reading names the type, or no type (`mayLack.readErrors`): a file or a folder that could not be
    read as metadata, of which nothing says what it held. A snapshot of an org writes such an error as a warning or a note where
    it is about a type outside the logic tier, and it counts all the same.
  - An error of the analysis can have cost a component of the type (`mayLack.analysisErrors`): a file that could not
    be read or placed, an element without a name, a name of the type that no key can hold, or two names of the type
    that give one key. An error about the file of a component does not cost the component, which is in the list all the
    same, as a class that does not parse. But where the file is of an object, of workflow rules or of labels, what else
    it defines is missing, so the error counts for the types of the parts such a file can hold: for `CustomField` and
    `ValidationRule` among others, and not for `ApexClass`. A file in the folder of an object that is no metadata, such
    as a `.gitkeep`, is such an error too, although nothing is missing. An error about a file that belongs to no
    component counts for every type.
  - Salesforce reports references of components of the type that the org did not list, so that the snapshot does not
    hold them (`mayLack.notListed`, decision record
    [0226](adr/0226-a-component-the-org-did-not-list-is-named.md)), as an email template in the private
    folder of a user. `impact` names such a component where it refers to one of the answer, and no list can. Only the
    cross-check of a snapshot of an org tells it, and only of the types whose references OrgLens reads: of any other
    type the list does not say it.
- What a list cannot know is not said: a component that the source itself does not show, such as a second label of
  one name in the file of labels, of which the Salesforce library hands on one.

With `--json`, `data` has:

- `snapshot`: the snapshot that was asked, as in an impact answer.
- `type`: the type, as Salesforce writes it.
- `match`: the text of `--match` as it was given, or `null`.
- `held`: how many components of the type the snapshot holds, whatever their names. It counts what the analysis made of
  the files, so it can differ from `retrieved` of `coverage`: an object of which the snapshot holds only parts counts,
  and so does a field that stands in the file of its object in a repository in the metadata format, which lists no
  field on its own.
- `coverage`: `listed`, `retrieved` and `listing` of the line of the type in the coverage of the snapshot, as `coverage`
  gives them. `null` where the coverage has no line of the type: its components stand in the files of other components,
  and nothing counted them.
- `mayLack`: what the issues and the cross-check of the snapshot say it may lack of the type, as three numbers that are
  `0` where they say nothing: `readErrors`, `analysisErrors` and `notListed`, as the reasons above explain them. The
  first two count errors, and `notListed` counts components.
- `complete`: `false` where the command ends with `5`: by the counts of `coverage`, where `held` is less than
  `retrieved`, or where a number of `mayLack` is not `0`.
- `components`: the components that are listed, in the order of the text, each with `key`, `type`, `name`, `file`,
  `test` and `package`, as a component of an impact answer.

### Impact

`orglens impact <component>` answers the question the tool is for: if this component changes or goes away, what
is affected? It shows every component of a snapshot that refers to the component, directly or through other
components.

```
$ orglens impact Invoice__c.Amount__c
What refers to CustomField:invoice__c.amount__c (Invoice__c.Amount__c), in snapshot #1 of "repo".
The answer is not complete: 3 types are not analysed yet, and 4 types are read only in part, and 5 warnings of the analysis bear on the answer. The details are below the answer.

106 components refer to it, 76 of them directly.
5 of them are tests, in 2 test classes, and TEST marks them.
A flow is listed with the reference of one of its elements, which is listed after it.
A class is listed with the reference of one of its members, which is listed after it. What refers to the class itself is not followed: a member runs alone.
The direct ones, by type: 16 ApexClass with 25 members, 1 AuraDefinitionBundle, 3 CustomField, 1 CustomMetadata, 1 EmailTemplate, 1 FieldSet, 4 Flow with 10 elements, 1 Layout, 1 LightningComponentBundle, 2 PermissionSet, 1 Profile, 1 QuickAction, 1 ReportType, 4 ValidationRule, 1 WorkflowOutboundMessage, 2 WorkflowRule.
The table is sorted by depth and then by component.

DEPTH  COMPONENT                                               TEST  CONFIDENCE  KIND    REFERS TO                         WHERE
1      ApexClass:accountinvoices                               no    confirmed   reads   CustomField:invoice__c.amount__c  force-app/…/AccountInvoices.cls:23
1      ApexClass:accountinvoices#method:goldtotal(account)     no    confirmed   reads   CustomField:invoice__c.amount__c  force-app/…/AccountInvoices.cls:23
…
1      ApexClass:invoicepricingtest                            yes   confirmed   writes  CustomField:invoice__c.amount__c  force-app/…/InvoicePricingTest.cls:6
1      ApexClass:invoicepricingtest#method:invoicewithlines()  yes   confirmed   writes  CustomField:invoice__c.amount__c  force-app/…/InvoicePricingTest.cls:6
…
1      CustomField:invoice__c.late_fee__c                      no    confirmed   reads   CustomField:invoice__c.amount__c  force-app/…/Late_Fee__c.field-meta.xml:6
1      CustomField:invoice__c.total__c                         no    confirmed   reads   CustomField:invoice__c.amount__c  force-app/…/Total__c.field-meta.xml:4
…
2      CustomField:invoice__c.grand_total__c                   no    confirmed   reads   CustomField:invoice__c.total__c   force-app/…/Grand_Total__c.field-meta.xml:4
…

Not analysed yet, or only in part. A component of these types may refer to it and not be in the answer:
TYPE                      LISTED  RETRIEVED  ANALYSED
ApexComponent             1       1          in part
ApexPage                  2       2          in part
AuraDefinitionBundle      2       2          in part
CustomTab                 1       1          no
ExternalCredential        1       1          no
FlexiPage                 1       1          no
LightningComponentBundle  2       2          in part
Of a Visualforce component, the merge fields and every element after the first are not read. …

5 warnings of the analysis bear on the answer: …
```

The example is shortened: the command prints every line and every path in full, with the columns as wide as
their longest value.

| Option                    | Meaning                                                                                                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--source <name>`         | The source to ask. It can be left out in a workspace that declares exactly one source.                                                                                 |
| `--snapshot <number>`     | The snapshot to ask. Default: the latest snapshot of the source that ended as complete or partial.                                                                     |
| `--depth <number>`        | How many references away from the component the answer goes at most. Default: no limit.                                                                                |
| `--min-confidence <tier>` | Follows only references that are at least this certain: `confirmed`, `probable` or `possible`.                                                                         |
| `--outgoing`              | Shows what the component refers to, in place of what refers to it.                                                                                                     |
| `--packages`              | Keeps the components of managed packages among what refers to the component.                                                                                           |
| `--limit <number>`        | Lists this many results, the first by depth and key, and says how many it left out.                                                                                    |
| `--no-calls`              | Leaves out of the text and the Markdown the results reached through a call. The JSON output keeps them.                                                                |
| `--change <change>`       | Judges each result on a delete of the component (`delete`) or a change of the data type of a field (`type:<type>`), as [What a change does](#what-a-change-does) says. |
| `--fail-on <verdict>`     | Ends the command with `3` where a result has this verdict or a stronger one: `refused`, `breaks` or `unknown`. With `--change`, or with `--base` and `--head`.         |

**How the component is named.** By its name (`Account.Industry`), by its type and name (`CustomField:Account.Industry`)
or by its key (`CustomField:account.industry`). Upper and lower case do not matter, also in the type for a type that
OrgLens knows by name: every type it analyses or reads in part, the other types of its logic tier, such as `CustomLabel`
and `CustomPermission`, and `FlexiPage`, `ListView`, `Report` and `SharingRules`. Any other type is written as the
Metadata API spells it, as `StaticResource:Logo` (decision record
[0101](adr/0101-the-answers-read-apex-and-components-and-pages-in-part.md)). An element of a flow is named by the
name of the flow and its own, `Invoice_After_Save.Update_Account`, alone or after `Flow:`. A member of an Apex class is
named by the name of the class and its own, alone or after `ApexClass:`: `InvoicePricing.round` is every method of
that name, and the answer is about all of them, `InvoicePricing.round(Integer)` is one, with the types of its
parameters as the class or its name in the answer writes them, `InvoiceNotifications.InvoiceNotifications` is every constructor, and
`InvoiceBatch.Result.add` is a method of an inner class. The line below the first one names the other methods of the
name, which `overloads` lists (decision record [0098](adr/0098-an-answer-takes-a-class-with-its-members.md)). A name
alone is looked up among the types the snapshot holds and the types OrgLens knows by name, also where the snapshot only
refers to a component of such a type, such as a label that code names. If it fits an object and
other components, the answer is about the object, and the line below the first one names the others, which `sameName`
lists. A file of workflow rules has the name of its object, so `orglens impact Invoice__c` answers for the object on
every org with workflow rules for it. An org lists a definition of every flow under the name of the flow
(`FlowDefinition`). If the name fits a flow and its definition and nothing else, the answer is about the flow, and the
line below the first one names the definition, which `sameName` lists. If the name fits several components in any other
way and none of them is an object, the command ends with `COMPONENT_AMBIGUOUS` and lists their keys, and the hint names
each of them by its type and its name, such as `ApexClass:InvoiceList` and `LightningComponentBundle:invoiceList`, or by
its key where its type and its name would fit more than one: a method and a variable of the same name, which Apex
allows. Decision records [0064](adr/0064-a-name-alone-that-fits-an-object-means-the-object.md) and
[0082](adr/0082-what-phase-2-left-open-about-flows-comes-first.md) say why. On an org with person accounts, a custom
field of the contact shows on the account as `Level__pc`, and Salesforce keeps it once, as `Contact.Level__c`. Where the
snapshot knows no component of the name, `Account.Level__pc`, also with `PersonAccount.` or `BusinessAccount.` in
front or after `CustomField:`, finds that field of the contact. The first line of the answer and `component` name it,
and the line below the first one says that the name is of that field as an account shows it (decision record
[0218](adr/0218-a-field-as-an-account-shows-it-finds-the-field-of-the-contact.md)). `access` takes the name the same
way.

The snapshot also knows a component that it does not hold and that something in it refers to, such as a standard field:
`orglens impact Account.Name` works in a repository that has no file for that field. A component of that kind whose
type is neither in the snapshot nor known to OrgLens by name is not found by its name alone: name it with its type.

**What the answer holds.**

- One line per component that refers to the component, at any distance. `DEPTH` is the number of references
  between the two, on the shortest chain. A component is in the answer once, however many chains lead to it.
- The lines are sorted by `DEPTH` and then by component, which begins with its type. With `--change`, they are sorted by
  `VERDICT` first, the strongest first: `refused`, `breaks`, `unknown`, `reached`. So the components of one type can
  stand far from each other. A line above the table says how it is sorted, and where the components it lists at a depth
  of 1 are of more than one type, the line before it says how many are of each. The members of a class and the elements
  of a flow are counted apart from their class and their flow. With `--limit`, those numbers are of the results it
  lists. The JSON output has no such count: each result says its type (`type`) and its depth.
- `REFERS TO` and `WHERE` are the reference the component is found by: what the component of the line itself
  refers to, and the file and line where it does. For a depth of 2 and more, `REFERS TO` is another line of the
  answer, one reference nearer, and that line shows the next reference of the chain.
- `CONFIDENCE` is the weakest confidence on the chain. Among several chains of the same length, the answer shows
  the one whose weakest reference is the most certain.
- One line shows one reference. If a component refers to the same target at several places, the answer shows
  one of them: the one that makes the chain most certain, and among those the first in the file. The other
  places are not listed.
- For a component that contains others, such as an object with its fields and validation rules, or a file of
  workflow rules with its rules and actions, the answer is about everything it contains too: what refers to any
  of them is in the answer. The second line says how many components that are. What the component contains is
  never a line of the answer itself.
- A component that is found is followed from itself only. If a field refers to the component, the answer goes
  on with what refers to that field, not with what refers to its object or to the other fields of its object.
  An object is followed as any other component, and it refers to the page or component that overrides one of its
  actions. So an answer about such a page holds the object and, from a depth of 2, what refers to the object. With
  `--outgoing`, an answer that finds such an object goes on to the page, and says that the type of the page is not
  analysed (decision record [0070](adr/0070-an-object-refers-to-what-overrides-its-actions.md)).
- Flows are the exception, since a flow runs its elements (decision record
  [0066](adr/0066-an-answer-takes-a-flow-with-its-elements.md)). What an element refers to, its flow refers to: a
  field that an element writes is written whenever the flow runs, also when another flow calls it as a subflow.
  Where the answer finds an element, it finds the flow too, at the same depth, and goes on with what refers to the
  flow. The line of the flow shows the reference of one of its elements, the one that makes the chain most certain
  and among those the first by key, and the element has a line of its own after it. A flow that the answer found
  nearer keeps its line, and so does a flow that a reference of its own finds at the same depth, unless the way
  through an element is more certain. For an element that is asked about, the answer holds what refers to its flow,
  and the second line names the flow. The flow has no line then: where the answer finds another element of it, only
  the element has one. With `--outgoing`, the answer goes on from a flow it finds to what the elements of the flow
  refer to, and the elements have no lines. What an element that is asked about refers to is its own: its flow
  plays no part in that.
- A member of an Apex class runs alone, and is followed from itself only (decision record
  [0098](adr/0098-an-answer-takes-a-class-with-its-members.md)). Where the answer finds a member, it finds its class
  too, at the same depth, and for a member of an inner class the inner class and the class around it. The line of the
  class shows the reference of one of its members, chosen as for a flow, and the member has a line of its own after
  it. The answer does not go on with what refers to the class: what uses the class as a type, or another method of
  it, does not run the member. A class that the answer found nearer keeps its line, and so does a class that a
  reference of its own finds at the same depth, which is then followed as any component. Where a reference of its own
  finds a class later, the class takes that line, at that depth, and is followed: what refers to it is reached through
  its own reference, which the answer must show. So with a smaller `--depth` such a class can stand at the depth of its
  member. A trigger is found beside a member of a class it declares in the same way, and by its body where that calls
  the member. Making an object of a class runs its initialisers, an instance initialiser each time and a static one
  the first time the class is used. Where the answer finds an initialiser, it finds the constructors of its class too,
  with the reference of the initialiser, unless a constructor is found more certainly at the same depth, and goes on
  with what calls them, or where the class declares none, with what refers to the class. For an initialiser that is
  asked about, the answer holds what calls the constructors of its class, or what refers to the class, and the second
  line says so. A static initialiser also runs when a static member of its class is used first, which the answer does
  not follow. With `--outgoing`, the answer goes on from a class it finds to what all its members refer to, and the
  members have no lines. A method that is found is followed from itself only, and does not bring its class.
- Test code stays in the answer, and is marked (decision records
  [0081](adr/0081-a-test-class-stays-in-an-answer-and-is-marked.md) and [0099](adr/0099-an-answer-marks-its-tests.md)):
  a test class, which carries `@isTest`, each of its members, and a method that carries `@isTest` or `testMethod` in
  another class. Where a result is a test, the line below the count says how many are, and in how many test classes
  where one of them is of a test class, and the table has a column `TEST` with `yes` or `no`. A class counts once,
  whether the answer holds the class, members of it or both. The text marks the results. That the component that was
  asked about is a test stands in the JSON output (`component.test`).
- A flow whose active version has a newer one beside it, such as a draft, is named in a line below the results when
  it is in the answer: the flow that was asked about, the flow of an element that was asked about, or the flow of a
  result. The snapshot holds the active version, which is the one that runs, and the newer one is not analysed
  (decision records [0060](adr/0060-the-active-version-of-a-flow-is-analysed.md) and
  [0062](adr/0062-the-active-version-of-a-flow-is-fetched-by-its-number.md)). Only a snapshot of an org knows of a
  newer version. The line does not make the answer incomplete: what runs is what the answer is about.
- With `--depth`, the answer says whether references lead further than it goes.
- With `--limit`, the answer lists the first results by depth and then by key. Where it leaves results out, it says in
  its first lines that it is not complete and how many components it found, and below the table how many it left out
  (decision record [0111](adr/0111-an-answer-can-be-limited-and-marks-what-calls-lead-to.md)). The nearer end of the
  reference of a result is a result of the depth before, or with `--outgoing` a member of a class or an element of a
  flow that is one, so every chain of a listed result is listed. A class, a flow or a constructor is listed
  with the member, the element or the initialiser whose reference it holds, which comes after it: where the limit leaves
  that one out, the answer lists it all the same, after the others, so that it can list more than the limit, at most one
  more for each class, flow or constructor it lists, and a line says so. The components of packages are left out first,
  and do not count. What the answer does not cover, and with `--outgoing` the names without a key, are said of every
  result it found, also those it left out. The exit code does not change.
- A result that is reached through a call is marked in the JSON output (`viaCalls`): on the chain the answer holds for
  it, a reference of the kind `calls` comes before the reference that names the component, so it reaches the component
  through code it calls or starts, directly or further along. A call of what the answer starts from names it: the
  component, something it contains, the flow of an element that is asked about, and for an initialiser that is asked
  about the constructors of its class, or the class where it declares none. With `--outgoing`, the reference a result is
  found by does not count: a method the component calls is named by it, and what that method refers to is reached
  through a call. The answer holds one chain for each result, a shortest and most certain one, and another chain to it
  may hold no call. `--no-calls` leaves such results out of the table, and a line above it says how many, and with
  `--limit` how many of those it lists. The counts of tests above the table are of the results it lists. A result that
  is shown keeps its whole chain: the nearer end of its reference is not reached through a call either. The calls of
  Apex and a `new` of a class, the Apex that a Lightning web component imports or an Aura component calls, the Apex
  action, the Apex plug-in and the subflow of a flow, the flows the steps of an orchestration start, and the flow a
  quick action starts are calls.
- With `--outgoing`, the same is shown in the other direction: what the component refers to, and what those refer to.
  There, `REFERRED TO BY` can name an element of a flow or a member of a class of the answer, which has no line: the
  line of its flow or its class is the next one of the chain, and a line above the table says so. A name that has no
  key, so that no component stands for it, is listed in a table of its own.
- In a snapshot of an org, a component of a managed package installed in the org is left out of what refers to
  the component, and counted in a line below the number of results (decision records
  [0056](adr/0056-components-of-a-managed-package.md) and
  [0076](adr/0076-a-component-is-of-a-package-where-the-org-lists-it-as-one.md)). It is a component the org lists
  with the prefix of a package and the state `installed`, `installedEditable`, `deprecated` or
  `deprecatedEditable`, under the name it lists or the name the component came back with, or a part the analysis
  makes of one, such as an element of a flow. The prefix in a name plays no part. The answer goes on through what
  it leaves out: a component of the org that refers to the component through one of a package is in the answer,
  and its `REFERS TO` names the component of the package, which has no line, as a line above the table says.
  `--packages` keeps them. Where a result is of a package, the table has a column `PACKAGE` with its prefix, and
  `none` for the others. Where the component that was asked about is of a package, the second line says so. With `--outgoing` nothing is left out:
  a component of a package is a target, and `--packages` changes nothing. A snapshot of a repository has no
  component of a package, also where it is the project of one, such as NPSP.

**What the answer does not cover.** An answer can only hold what was read and analysed. Before the first result,
the answer says whether it is complete, and if not, why. Below the results it names what it does not cover:

- the types of the snapshot that no analyser has read yet, or that one reads only in part, with the number of
  components the source has of each, and `in part` or `no` in the column `ANALYSED`. A component of such a type may
  refer to the component and not be in the answer. In this pre-release, that is every type except objects, fields,
  validation rules, flows, workflow rules with their field updates, email alerts, outbound messages and tasks, record
  types, field sets, records of custom metadata types, email templates, report types, quick actions, named
  credentials, classes and triggers. Lightning web components, Aura components, Visualforce pages and Visualforce
  components are read in part: what they import, their tags and their controllers are read, and what an expression or
  a text of them names is not, which the line below the table says. Such a type is listed where what is not read of it
  can name what the answer is about: for each of the four a field, an object, a flow, a class, a Lightning web or Aura
  component, a message channel, a static resource or an asset, for a page, a Visualforce component and an Aura
  component also a label, for a page and a Visualforce component also a page, a Visualforce component, a custom
  permission, a field set or a record of custom metadata, and for an Aura component also a quick action (decision
  records [0101](adr/0101-the-answers-read-apex-and-components-and-pages-in-part.md) and
  [0198](adr/0198-a-visualforce-component-is-read-as-a-page.md)). A type that `exclude_types` leaves out of a
  snapshot of an org is among them, with `left out` for its number. So is a type
  of which the snapshot holds only components that the source did not list, with `0` for both numbers, which
  count what the source listed;
- the analysed types, and those read in part, of which the snapshot holds less than the source has, also when it
  holds nothing of them. A component of a managed package that the org listed and that is not in the snapshot counts here where a
  reference of the snapshot names it, by its key or by its type and its name, with or without the prefix of its
  package: a chain of references can go through it, and what it refers to is not known. One that nothing names
  counts only for what refers to a component with `--packages`, where it could be a result. The numbers of such a
  type are those of `coverage`, with the components of packages;
- how many files or folders could not be read, and how many errors the analysis had, with the command that shows
  them. A warning of an org snapshot about something outside the logic tier is counted with them when it can be
  about a type the answer covers: a type the analysis read, also in part. Every type this version analyses is of the
  tier, and no snapshot is known to hold such a warning;
- how many warnings of the analysis can bear on the answer, as said below. A warning says that a name was not
  read, a path of names was not followed to its end, or a part of a file was not found. A reference may be missing
  for each. For an answer that covers flows, the warnings `FLOW_VERSION_UNKNOWN` of the reading count with them:
  such a flow was analysed as a version that may not be the one that runs. For an answer that covers profiles and
  permission sets, which every answer does, the warning `ACCESS_INCOMPLETE` counts with them too: such a profile or
  permission set may grant more than its file says. For `--outgoing`, both count only where the component asked about
  or a result is of a type they name (decision record
  [0125](adr/0125-what-profiles-and-permission-sets-grant.md)). The warning `FLOW_ACCESS_UNKNOWN` counts in the same
  way, and for what refers to a component only where the component asked about or a result is one of the flows it
  names or an element of one, or any flow where `details.flows` names fewer than `details.flowCount`: a profile that
  may lack its access to a flow is missed only behind that flow (decision record
  [0129](adr/0129-a-flow-without-its-definition-is-a-warning.md));
- the components of managed packages of which Salesforce hides the code or a file, per type, where what they refer to
  could be in the
  answer. They count by the same rule as a warning about them would, and are none of the warnings, since nothing can be
  corrected for them (decision record [0253](adr/0253-what-nobody-can-change-is-no-warning.md));
- for `--outgoing`, how many components of the answer the snapshot does not hold, such as a standard field or a
  component of a package. What such a component refers to is not known;
- for what refers to a component, in a snapshot of an org: the components that Salesforce reports to refer to a
  component of the answer and that the org did not list, such as an email template in the private folder of a user: the
  Metadata API hands out the templates of public and shared folders only, [as Gearset
  writes](https://docs.gearset.com/en/articles/15443316-how-to-deploy-email-templates-with-gearset). Salesforce's own
  page on the type does not say so, and the test org was not asked. Another reason for a template is a snapshot that a
  version of OrgLens took which did not ask for the folders of Lightning templates yet (decision record
  [0227](adr/0227-the-folders-of-lightning-email-templates-have-a-second-name.md)). Where an answer names an email
  template, a line below the table gives both reasons and what to do for each: look at the template in Salesforce, or
  move it to a public or shared folder and take a new snapshot, or only take a new one. The snapshot does not hold such
  a component, so nothing of it was read. It is no result: it has no verdict, `--fail-on` does not count it, no walk
  goes on from it, and Salesforce may report only a part of what it refers to. The table names each once, by the type
  and the name the Dependency API writes, with the first component of the answer it refers to, and the first 50 of them:
  `--json` has every pair. Two of one type and one name, such as two templates in two folders, are one line. What it
  refers to is the component asked about, a component that holds it, such as the class of a method, or a result, also
  one that `--limit` or a package that is left out keeps out of the results. With `--depth`, one that refers only to
  results of the last depth is beyond the depth, as a component the snapshot holds would be: it is not named, and the
  answer says that references lead further. An answer that names one says that it may miss something, and the command
  ends with `5`. Where the reading of the API does not show that it read every row of such components of a type, the
  answer says that Salesforce may report more of them: that makes it not complete, and does not end the command with `5`
  (decision record [0226](adr/0226-a-component-the-org-did-not-list-is-named.md)). `access` names no such component. The
  text and the Markdown of `impact --base --head --in` count them for each change and name none: `--json` has them.

An answer is complete only if none of these applies.

A warning of the analysis is about a component whose names were not all turned into references, and a reference that is
missing for it starts at that component (decision record 0074). For `--outgoing`, a warning counts where its component
is the component, something it contains, a result, or an element of a flow of the answer, which the walk goes on from.
For what refers to a component, a warning of the component, of something it contains or of the flow of an element that
is asked about does not count: what they name never refers to them. A `PATH_NOT_FOLLOWED` keeps the names it did not
follow (`details.notFollowed`), which are fields or relationships of an object nothing says, the fields of the object of
a related list of a page layout that lead to an object, or objects, and says what the path ends at (`details.endsAt`):
`object` for the record that an element of a flow writes or deletes as a whole, for the records that DML of Apex writes
and for the object a text of Apex names that is taken from the map of every object a class keeps (decision record 0112),
`credential` for the address of a request of Apex that is not known, which can name a named credential and nothing else
(decision record 0097), and `field` for any other path. It counts only where the answer holds a field whose name one of
the names can be, on whatever object, a record type where one of the names is `RecordType`, an object where the path
ends at one, or a named credential where it ends at `credential`. A path of which only the field `Id` was not followed
gives no such warning, since `Id` gives no reference where its object is known (decision record 0082). One that kept
twenty names, which may be fewer than the path has, counts as any other. So does one without `details.endsAt`. An
analysis made by an earlier version wrote such a warning: it kept no warning for a field that an element sets behind a
record of no known object, and `orglens analyse <source>` analyses the snapshot again. A report type writes one for a
child relationship that no file or description of the snapshot defines, that is not one of the few the engine knows of
every org and that is not the name of an object of Salesforce the snapshot knows (`details.relationship`): the lookup field behind it can have any name
(decision records 0077 and 0252). So does Apex, for a child
relationship that nothing defines and that the code uses as a list (decision record 0087) or that a subquery goes
through, which keeps the names of the subquery, and for `FIELDS(ALL)`, `FIELDS(CUSTOM)` and `FIELDS(STANDARD)` of a
query, which read fields the query does not name (decision record 0088). The fields after `ELSE` of a `TYPEOF` of a
query are of objects that nothing says, and their warning ends at `field`. Apex writes one too where a text names
something and a part of it is not known (decision record 0090): a field whose name is known, of a record of no known
object, keeps the name and ends at `field`, an object that is not known keeps no name and ends at `object`, and the
object of a query that is not known keeps the names the query holds, also in its subqueries, and ends at `object`. A
field and its object that are both not known, a class, a query or a search of which nothing is known, and a text that
could not be read as a query or a search keep no name and no end, and count for every answer. Every other warning counts
for what refers to a component. A warning about a file as a whole, which names no component, counts for every answer.
The count is of the warnings that bear on the answer directly: one whose names fit only a component that another missing
reference would bring into the answer is not counted, and the answer is not complete all the same.

For what refers to a component, a type that is not analysed is left out where its components can name no type
of the answer: neither the type of the component, nor that of something it contains or of a result, nor a type
that stays on the list. Once a type stays, every analysed type is of the answer too, because a component that is
analysed and is no result can refer to the component through one of that type. A custom label, for one, names
nothing, and a folder names only the groups, roles, queues, territories and sites it is shared with, and folders
of its own type. A table in the engine says this for 21 types, each read from the types of the Metadata API
(decision record 0073). A type that is not in the table stays for every question.

For `--outgoing`, a type that is not analysed counts only if the component, something it contains or a result
is of it: what a component refers to is known once the component itself is analysed.

Whether a type is analysed is read from the snapshot, not from the version of OrgLens that answers: an analysis
records the types it read. A snapshot that an older version analysed covers what that version read.
`orglens analyse <source>` analyses it again. An analysis from before the database kept that list (schema
version 4 or older) has none, and a type then counts as analysed if the snapshot holds an analysed component of
it. An analysed type of which such a snapshot holds nothing is listed as not analysed there, not as partial.

`impact` about one component only reads. A database that an older version of OrgLens wrote is brought up to date
before it answers, as by every command, and it says so on the standard error stream. The snapshot is not analysed
again by that: it covers what the version that analysed it read, until `orglens analyse <source>` has run.

**Exit codes.** `0` for an answer that misses nothing of a type it covers. Types that are not analysed yet do not change
that: the answer names them, and a script would otherwise fail on every run. Warnings of the analysis, components whose
code Salesforce hides and components the snapshot does not hold do not change it either, and neither does `--limit`. `5` if the answer may miss something of a
type it covers: an analysed type is partial in the snapshot, a file or a folder could not be read, or the analysis had
an error. `2` if no component has the name, or several have and none of them is an object, and for a workspace with
several sources when `--source` is missing. A snapshot that was never analysed ends with `SNAPSHOT_NOT_ANALYSED` and the
exit code `1`, and the hint names the command that analyses it. A script that needs a complete answer reads
`data.complete`: the exit code `0` does not say it. `3` where a result has the verdict `--fail-on` names or a stronger
one, whatever else the answer may miss, as [The gate of a change](#the-gate-of-a-change) says.

**The data of `--json`:**

| Field             | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snapshot`        | `id`, `source`, `kind`, `status` (`complete` or `partial`), `finishedAt`, `analysedBy`: the version of the engine that analysed it, and `definitionsFrom`: for a repository with `org_definitions`, the snapshot of the org that its analysis looked up missing definitions in (`source`, `snapshot`, `finishedAt`), and `null` otherwise (decision record [0254](adr/0254-a-repository-looks-up-missing-definitions-in-its-org.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `component`       | The component that was asked about: `key`, `type`, `name`, `file`, `test` and `package`. `name` and `file` are `null` for a component the snapshot does not hold. `test` is `true` for test code: a test class, a member of one, or a method marked as a test in another class (decision records [0081](adr/0081-a-test-class-stays-in-an-answer-and-is-marked.md) and [0099](adr/0099-an-answer-marks-its-tests.md)). `package` is the prefix of the managed package it is of, or `null`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `sameName`        | The keys of the other components the name fits, where it was a name alone that fits an object and more, and the answer is about the object, or that fits a flow and its definition, and the answer is about the flow. Empty otherwise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `overloads`       | The keys of the other methods of the same name of the class, or of its other constructors, where a method or a constructor was named without its parameters. The answer is about all of them, and `component` is the first by its key. Empty otherwise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `parts`           | How many components of the snapshot it contains, such as the fields of an object, the elements of a flow or the members of a class. The answer is about them too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `elementOf`       | For an element of a flow, the key of the flow, and `null` for any other component. The flow runs the element, so for `incoming` what refers to the flow is in the answer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `direction`       | `incoming` or `outgoing`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `depth`           | The depth that was asked for, or `null` for no limit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `beyondDepth`     | `true` if the answer stops at `depth` and references lead further, also where Salesforce reports that a component the org did not list refers to a result of that depth and to nothing nearer (decision record 0226).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `minConfidence`   | The least confidence that was asked for.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `limit`           | The limit that was asked for, with `--limit`, or `null` for no limit. A class, a flow or a constructor in `results` brings the part whose reference it holds, also beyond the limit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `change`          | The change each result is judged on, with `--change`: `{ "kind": "delete" }`, or `{ "kind": "type", "to", "from" }` for a change of type, where `to` is the type as the Metadata API writes it and `from` the type the file of the field gives, or `null` where no file of the snapshot gives one, as for a standard field. `null` without `--change`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `verdicts`        | With `--change`: how many results have each verdict, `refused`, `breaks`, `unknown` and `reached`, also those `--limit` leaves out, and not those of packages the answer leaves out. `null` without `--change`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `results`         | Sorted by `depth`, then by `key`. Each has `key`, `type`, `name`, `file`, `test`, `package`, `depth`, `confidence` (the weakest on its chain), `viaCalls` (`true` where its chain goes through a call, decision record 0111), `verdict` and `why` (with `--change`, the verdict of the result and the sentence that says why, and `null` without it) and `reference`. Where an element of a flow is a result, so is its flow, unless it is the flow of `elementOf`, and where a member of a class is, so is its class. For `incoming`, a result of a package is there only with `--packages`. A test is a result as any other. With `--limit`, the first ones, and each part whose reference one of them holds.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `testClasses`     | How many test classes `results` holds, each once, whether a result is the class, a member of it or both. A test method of a class that is no test class counts no class.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `packagesLeftOut` | For `incoming` without `--packages`: how many components of managed packages refer to the component and were left out. `0` otherwise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `beyondLimit`     | How many results the answer found beyond `limit` and left out, once the components of packages are left out, but for the part whose reference a class, a flow or a constructor among the first holds. `0` without a limit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `reference`       | The reference a result is found by: `from`, `to`, `kind`, `origin`, `confidence`, `resolution`, `file`, `line`, `column`. For `incoming`, `from` is the result, an element or a member of it, or for a constructor an initialiser of its class, and `to` is one nearer. For `outgoing`, it is the reverse.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `unresolved`      | For `outgoing`: the references to a name without a key, of the whole walk, also with `--limit`. Each has `from`, the `type` and `name` of the target as they were written (for DML of Apex, the name of the object it writes, and for a call of a method or a constructor that a class does not declare, the type of the class and the method, the class or `this` or `super` as written, decision record 0152), `kind`, `origin`, `confidence`, `resolution`, `file`, `line`, `column` and `depth`. Empty for `incoming`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `newerVersions`   | The flows of the answer whose active version has a newer one, such as a draft, by `flow`: `flow`, `active` (the number of the active version) and `newer` (the state of the newer one). Only a snapshot of an org has them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `complete`        | `true` if nothing is known to be missing from the answer: the lists of `notCovered` are empty, its four numbers are `0`, and `beyondLimit` is `0`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `notCovered`      | `notAnalysed` and `partial`: lists of types with `type`, `listed`, `retrieved`, `listing` and `readInPart`. `notAnalysed` also holds `ApexComponent`, `ApexPage`, `AuraDefinitionBundle` and `LightningComponentBundle`, which this version reads only in part, with `readInPart` `true` (decision records 0101 and 0198). For `incoming`, `notAnalysed` leaves out a type whose components can name no type of the answer, and a type read in part where what is not read of it can name none (decision records 0073 and 0101). `readErrors`, `analysisErrors`, `analysisWarnings` and `notHeld`: numbers. `notHeld` is `0` for `incoming`. `hiddenCode`: the components of managed packages of which Salesforce hides the code or a file and that bear on the answer as a warning would, per type, each with `type` and `components` (decision record 0253). `notListed`: for `incoming`, in a snapshot of an org, the components that Salesforce reports to refer to a component of the answer and that the org did not list, each with `type` and `name` as the Dependency API writes them and `refersTo`, the key of the component of the answer: the component asked about, a component that holds it, such as the class of a method, what it contains, or a result, also one that `limit` or a package that is left out keeps out of `results`. With a `depth`, one that refers only to results of that depth is not named, and `beyondDepth` is `true`. They are no results: the snapshot does not hold them, nothing of them was read, and they have no verdict. `notListedCutOff`: the types of which Salesforce may report more such components than the reading holds (decision record 0226). Both are empty for `outgoing`. |
| `mayMiss`         | `true` if `partial` or `notListed` is not empty, or `readErrors` or `analysisErrors` is not `0`. This is what the exit code `5` says. `analysisWarnings`, `hiddenCode`, `notHeld` and `notListedCutOff` make `complete` false and leave `mayMiss` as it is.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

**The chain behind a result.** A result holds one reference and not its whole chain. The nearer end of that
reference is the key of another result, of the depth before, which holds the next reference. At depth 1 the nearer
end is the component that was asked about, or something it contains, the flow of an element that was asked about,
or a constructor of the class of an initialiser that was asked about, or that class, and the chain ends there. A
program follows the chain by looking up that key among the results. Flows add two cases. For `incoming`, a flow that
is found by one of its elements holds the reference of that element: `from` is the element, a result of the same
depth, and `to` is the nearer end as for any result. For `outgoing`, the nearer end can be an element of a flow that
is a result: the element is no result itself, and the chain goes on at its flow. Classes add the same two cases
(decision record [0098](adr/0098-an-answer-takes-a-class-with-its-members.md)). For `incoming`, a class that is found
by one of its members holds the reference of that member, and a constructor that is found by an initialiser of its
class holds the reference of the initialiser. For `outgoing`, the nearer end can be a member of a class that is a
result, and the chain goes on at the class, or at the class around it for a member of an inner class. An answer with every chain written out grows with the number of results times their depth: the largest
answer that was measured had 104,760 results up to 21 references away, and was 443 MB of JSON that way.

What is not done, and what a user should know:

- Without `--change`, the answer holds references, not consequences. With it, each result gets a verdict by a table of
  rules, as [What a change does](#what-a-change-does) says, and the limits of that are listed there.
- Only the types that [The analysis of a snapshot](#the-analysis-of-a-snapshot) names are analysed, some of them in
  part. Lightning record pages, list views, reports, sharing rules and the other types are not. So an answer about what
  refers to a component of a real project says that it is not complete, wherever a type that is not analysed can name a
  type of the answer. An answer with `--outgoing` can be complete, because it needs only the component and its results
  to be analysed. It is complete only where no warning of the analysis bears on it: of the component, of something it
  contains, of a result, or of an element of a flow of the answer. And Salesforce must hide the code of none of them.
- The text output is one table, sorted by depth and then by key, and with `--change` by verdict first. It is not grouped
  by type or by depth: only a line above it counts the direct results by type.
- An answer can be large: a field that much of an org rests on can have tens of thousands of results.
  `--depth` and `--min-confidence` make it smaller, `--limit` lists only the first results, and `--no-calls` leaves
  out of the text what is reached through a call.
- A snapshot of an org that is still running or was given up cannot be asked. The command ends with
  `SNAPSHOT_NOT_FOUND` and the state of the snapshot in `details.status`.
- Not verified: no snapshot of a real org was asked by the command. The answers are checked against the answer
  key of the fixture project, and the time is measured on synthetic orgs
  ([store-benchmark.md](research/phase-1/store-benchmark.md)).

#### What a change does

`orglens impact <component> --change delete` asks what Salesforce does with each component that refers to the component
when the component is deleted, and `--change type:<type>` when the data type of a field changes to `<type>` (decision
records [0107](adr/0107-the-rules-of-what-breaks-come-from-the-documentation.md) and
[0122](adr/0122-the-verdicts-of-a-change.md)). Each result gets a verdict:

- `refused`: Salesforce does not save the change while this component refers to the component as it does. A deploy
  that makes the change fails.
- `breaks`: Salesforce saves the change, and this component fails when it runs, or shows nothing where it showed a
  value.
- `reached`: Salesforce saves the change and this component still works, or Salesforce changes it along, such as a
  permission that goes with a deleted field, or the change does not reach it, because a component nearer to the change
  is refused or still works.
- `unknown`: no rule says. A result that no rule covers is `unknown`, never `reached`.

```
$ orglens impact Invoice__c.Amount__c --change delete
What refers to CustomField:invoice__c.amount__c (Invoice__c.Amount__c), in snapshot #1 of "repo".
Each component is judged on the delete.
The answer is not complete: …

106 components refer to it, 76 of them directly.
Salesforce refuses the delete because of 61 of them. 10 break, 33 still work, and of 2 no rule says what the delete does.
…
The table is sorted by verdict, the strongest first, then by depth and then by component.

VERDICT  DEPTH  COMPONENT                                            TEST  CONFIDENCE  KIND        REFERS TO                                      WHERE
refused  1      ApexClass:accountinvoices                            no    confirmed   reads       CustomField:invoice__c.amount__c               force-app/…/AccountInvoices.cls:23
…
breaks   1      EmailTemplate:billing/invoice_overdue                no    confirmed   reads       CustomField:invoice__c.amount__c               force-app/…/Invoice_Overdue.email:3
unknown  2      WorkflowAlert:invoice__c.invoice_overdue_alert       no    confirmed   references  EmailTemplate:billing/invoice_overdue          force-app/…/Invoice__c.workflow-meta.xml:19
…
reached  1      ReportType:invoices_with_lines                       no    confirmed   references  CustomField:invoice__c.amount__c               force-app/…/Invoices_with_Lines.reportType-meta.xml:20
…

Why:
VERDICT  RESULTS  WHY
refused  33       Apex names it in code, and Salesforce does not delete what a class or a trigger names.
…
unknown  1        What it refers to breaks, and no rule says what that does to it.
…
reached  15       Salesforce refuses the change because of what this refers to.
```

- **The rules.** A result that refers to the component, or to something it contains, gets its verdict from a table of
  rules in the engine (`engines/rules.ts`): by the change, the type of the result, how it names the component (`via`
  of the reference) and, where it matters, the type of what it names. A class, a trigger and every member of one are
  Apex. The most specific line holds: one with the type of the target, then one with the way, then one for every way.
  Records [0122](adr/0122-the-verdicts-of-a-change.md),
  [0162](adr/0162-an-application-refuses-the-delete-of-the-page-it-assigns.md),
  [0163](adr/0163-a-visualforce-template-refers-to-the-components-it-holds.md),
  [0164](adr/0164-a-flow-action-of-another-kind-refers-to-what-it-runs.md), [0228](adr/0228-page-layouts-are-read.md)
  and [0236](adr/0236-a-record-type-loses-the-values-of-a-deleted-field.md) list every line with its source. A result
  that refers in several ways gets the strongest of their verdicts: `refused`, then `breaks`, then `unknown`, then
  `reached`.
- **What is found through another result** gets its verdict from that one, the nearer end of its reference. Behind a
  result Salesforce refuses the change for, the change is not made, so it is `reached`. Behind one that still works, it
  is `reached` too. Behind one that breaks, it `breaks` where it runs it (a reference of the kind `calls`) and where its
  markup holds it as a tag, and is `unknown` otherwise (decision record
  [0236](adr/0236-a-record-type-loses-the-values-of-a-deleted-field.md)). Behind one of which no rule says, it is
  `unknown`. A result shows one reference, the most certain way it was found by. Where its depth found it in more ways,
  through several results, it gets the strongest verdict of all of them: a method that calls a method Salesforce refuses
  the delete for and another that breaks `breaks`. What is found farther from the component does not count: a component
  that names a deleted field itself, and also holds one that breaks, is judged by its own reference to the field.
- **A class, a flow or a constructor** gets the strongest verdict of its own references and ways, of the member,
  element or initialiser it is listed with, and of the members, elements and inner classes it holds that are results
  of its depth or a nearer one.
- **The flow of an element, and the constructors of an initialiser**, which an answer about the element or the
  initialiser starts from too, still work: Salesforce saves them without what the change takes away. What calls them
  is `reached`.
- **The text** names the change in its second line, counts the verdicts below the number of results, lists the results
  by verdict, the strongest first, and then by depth and key, with a column `VERDICT`, and counts below the table how
  many of the results it shows each reason holds (`Why:`). The counts below the number of results are of every result,
  also of those `--limit` or `--no-calls` leave out of the table, and `Why:` counts only those of the table. The JSON
  keeps the order of the answer, by depth and key, and gives each result its `verdict`
  and `why`, and the answer `change` and `verdicts`.
- **A change of type** is of a field, to a type the Metadata API writes in the file of a field, such as `Text`,
  `Number`, `Date` or `Picklist`, written in any case, which is not the type the field has. Anything else ends with
  `CHANGE_INVALID` and the exit code `2`, and the hint names the types. `--change` with `--outgoing`, or without a
  component, ends with `USAGE`.
- The exit code is that of any answer: `0`, or `5` where the answer may miss something. A verdict does not change it,
  unless `--fail-on` makes it a gate, as [The gate of a change](#the-gate-of-a-change) says.

What is not done, and what a user should know:

- The rules are what the documentation of Salesforce says, or what follows from how Salesforce saves a component, and
  what the test org showed (runs 39, 51, 55 and 83 of "Live org"). A test holds them against what the test org said of
  the validations of the history of the fixture project in those runs, and no line contradicts it, but 23 of the 65
  lines are held by no validation (decision records
  [0124](adr/0124-the-rules-held-against-the-validations-of-the-test-org.md),
  [0162](adr/0162-an-application-refuses-the-delete-of-the-page-it-assigns.md),
  [0163](adr/0163-a-visualforce-template-refers-to-the-components-it-holds.md),
  [0164](adr/0164-a-flow-action-of-another-kind-refers-to-what-it-runs.md) and
  [0228](adr/0228-page-layouts-are-read.md)). The five lines of a page layout are held since run 83: a field that a
  layout shows, sorts a related list by, makes a related list of or shows the record of goes off the layout with its
  delete, and a field a layout shows keeps its place whatever its type. A button, a quick action, a page, an s-control
  or a canvas app that a layout names has no line, so the layout is `unknown` for its delete, and so is a change of type
  of a field that a list is sorted by, that makes a list or whose record the layout shows. Nor has a page layout that a
  profile assigns: the profile is `unknown` for the delete of the layout.
- The verdict is of what refers to the component, not of the component itself. Salesforce refuses some changes whatever
  refers to them, such as the delete of a record type through the Metadata API, the delete of the only page layout of an
  object, or a change of type between two types it does not convert. The answer does not say so.
- A component no one can delete, such as a standard field or object, is judged as any other: the answer does not say
  that Salesforce refuses its delete in any case.
- A rule says nothing of the data of the org: a change of type that Salesforce takes can still lose values, and a
  field that a report or a list view shows is not read.

#### The changes between two commits

`orglens impact --base <commit> --head <commit>` asks the question before a change is merged: what refers to what a
branch adds, removes or changes (decision record [0120](adr/0120-what-refers-to-the-changes-between-two-commits.md)).
It is asked of a source of the kind `git`, without a component: the one `--source` names, or the only one of the
workspace. The command takes a snapshot of the source at each commit, as `orglens snapshot <source> --ref <commit>`
takes one, the first commit first, so that the second is the latest snapshot afterwards. As there, a commit that the
latest snapshot of the source holds as it is takes no new one, and that snapshot is analysed again (decision record
[0215](adr/0215-a-repository-that-did-not-change-takes-no-new-snapshot.md)): where the two commits are one, both sides
are one snapshot. It holds the second against the first, as `orglens compare` does, and asks for each change what
refers to it, as `orglens impact <key>` does.

```
$ orglens impact --base main --head feature/discount
What refers to the changes of "project" from commit 4f2a9c0e1b to commit 9d81c3a7e5, in snapshots #1 and #2.
The second commit removes 2 components and changes 1, and 1 member or element of them differs.
The answer is not complete: the 3 answers are not complete, as each says below.

3 changes are asked about, and 34 components refer to them.
The answers about 2 changes are judged on a delete or a change of type. Salesforce refuses a change because of 12 of their results. 4 break and 13 still work.
A component with - in ASKED IN differs only through its parts: its members or elements, which are listed after it, or the entries of its file, which are changes of their own. They are asked about, and it is not.

CHANGE   COMPONENT                                            ASKED IN   FOUND  COMPLETE  VERDICTS
changed  ApexClass:invoicepricing                             -          -      -         -
changed    ApexClass:invoicepricing#method:discount(account)  #2 (head)  5      no        -
removed  CustomField:invoice__c.paid_date__c                  #1 (base)  29     no        12 refused, 4 breaks, 13 reached
removed  CustomField:invoice__c.unused_field__c               #1 (base)  0      no        none

What refers to ApexClass:invoicepricing#method:discount(account), in snapshot #2 (head):
The answer is not complete: 4 types are not analysed yet, and 3 types are read only in part, and 4 warnings of the analysis bear on the answer.
DEPTH  COMPONENT                                           TEST  CONFIDENCE  KIND   REFERS TO                                          WHERE
1      ApexClass:standardpricing                           no    confirmed   calls  ApexClass:invoicepricing#method:discount(account)  force-app/…/StandardPricing.cls:14
1      ApexClass:standardpricing#method:discount(account)  no    confirmed   calls  ApexClass:invoicepricing#method:discount(account)  force-app/…/StandardPricing.cls:14
…

What an answer does not cover is shown in full where the change is asked about alone, as: orglens impact "ApexClass:invoicepricing#method:discount(account)" --source project --snapshot 2
```

The example is shortened, as the one above is.

- **The commits.** Git is asked for both before a snapshot is taken: a name it does not know ends the command with
  `SOURCE_READ_FAILED` (`REF_NOT_FOUND`), and no snapshot is taken. Where the snapshot of the second commit fails for
  another reason, such as a project file the commit deletes, that of the first is stored by then and is the latest
  snapshot of the source: the error says so and names the commit in `details.commit`, as the error of the first
  snapshot names its commit. Where only the analysis of the second snapshot fails, that snapshot is stored and is the
  latest, and the error of the analysis says so itself.
- **The changes.** Every component that the second commit adds, removes or changes, as `orglens compare` finds it, and
  after each changed class, trigger and flow the members and elements whose own lines or block differ (decision record
  [0119](adr/0119-the-members-and-elements-a-change-touches.md)). A component that is the same is no change, also where
  the analyses found other references in it.
- **What is asked.** A component that differs itself is asked about whole, as `orglens impact <key>` asks it: a class
  with its members, an object with its fields. A component that differs only through its parts is not asked about: a
  class or a flow whose members or elements are listed after it, or a file of labels or of workflow rules, whose
  entries are changes of their own. They are asked about instead, each by itself.
- **Verdicts.** A removed component is judged on its delete, and a field whose data type the second commit changes on
  that change, as `--change delete` and `--change type:<type>` judge it (decision record
  [0123](adr/0123-the-verdicts-of-the-changes-between-two-commits.md)). The type it changes from is the one of the
  first commit. The heading of its answer names the change, and its results have a verdict, as
  [What a change does](#what-a-change-does) says. A change of type to a type that a field cannot have, and every
  other change, are not judged. `--fail-on` makes the verdicts a gate, as
  [The gate of a change](#the-gate-of-a-change) says.
- **What the second commit does besides.** A removed component is asked about in a snapshot that holds what the second
  commit removes or changes beside it. A result that the second commit removes as well is `reached`, since Salesforce
  deletes the two in one deploy, and so is a result found only through such a one, which the answer about that removal
  judges. Of a removed field, or an object that holds nothing but fields, a result that the second commit changes so
  that nothing of it names the component any more is `reached` where its references to the component are, and the
  reason says so. Of a method, a constructor, a variable or a property that the second commit takes away from a class it
  keeps (decision record [0153](adr/0153-a-member-a-class-loses-is-traced-into-the-second-commit.md)), a result is
  judged as `--change delete` judges it where the second commit still calls it: by the class, on a value of it, of a
  class inside it or of a class that extends or implements it, or with nothing in front in one of them. It is `reached`
  where the second commit names a member of the class of the same kind and name in its place, such as a method of the
  name with another parameter or a property in the place of a variable, with the reason "The second commit names a
  member of the same name in the place of what the change takes away.", and where it changes a class or a trigger so
  that no call of the method or the constructor shows in it any more. A component of another type that the second commit
  changes, such as an Aura component that names the method in its JavaScript, is judged as `--change delete` judges it,
  since nothing of it shows a call of a method that is gone. It is `unknown`, with the reason "Whether the second commit
  still names what the change takes away cannot be told.", where the class can have the method from what the snapshot
  does not hold: a class it extends, or for an abstract class an interface it implements. A name a class does not
  declare leaves no reference, so of a removed variable or property, a class or a trigger that the second commit changes
  is `reached` where no file of it in the second commit holds the name as a word, and `unknown` where one still does, as
  a local of the name.
  A result that the second commit leaves as it was, or changes and still names the component, is judged as
  `--change delete` judges it, and so is a changed result of the delete of anything else: the analysis may keep
  nothing of a name that the second snapshot does not define, such as a call of a removed class, so it cannot be told
  whether the result still names it.
- **Where it is asked.** A removed component in the snapshot of the first commit, any other in that of the second, or
  with `--in` as below.
  With `--in <source>`, a change that the latest snapshot of that source holds is asked about there, such as the org
  the repository is deployed to: the answer then holds what of the org refers to it. That snapshot has to be there
  and analysed before the command runs: it ends with `SNAPSHOT_NOT_FOUND` or `SNAPSHOT_NOT_ANALYSED` otherwise, and
  takes no snapshot then. A change it does not hold, such as a component the branch adds, is asked about as without
  `--in`.
- **The options** `--depth`, `--min-confidence`, `--packages`, `--limit` and `--no-calls` hold for each answer as they
  hold for one. `--snapshot` and `--outgoing` are refused with `--base`.
- **The text** lists the changes in a table, with the snapshot each is asked about in, how many components it found,
  whether its answer is complete and, where an answer is judged, how many of its results have each verdict, and after it
  the results of each answer, with their verdicts and listed by them where the answer is judged, with why it is not complete, whether it
  stops at `--depth` while references lead further, how many of its references name something that has no component,
  and which flows of it have a version newer than the active one. The tables of what an answer does not cover and of
  the names without a component are left out: the last line names the command that shows them for one change, with
  the options `--depth`, `--min-confidence`, `--packages` and `--limit` that were given and, for a removed component,
  `--change delete`, so that it asks the same question. That command does not know what the second commit does
  besides, and judges each result as `--change delete` does. A field whose type changed has its new type in the
  snapshot of the second commit, so the command that shows its answer lists the results without verdicts, and says so.
  Where `--limit` leaves results out, the text says that the verdicts count them too.
- **Access.** The command also says what access the second commit gives and the first does not, and the other way
  round, as `orglens compare --access` does (decision record [0132](adr/0132-access-gained-and-lost.md)): which
  profiles, permission sets and muting permission sets gain or lose a grant or a user permission, and which permission
  set groups hold other sets. The text lists it after the table of the changes, where something differs or the access is
  not compared, with at most 50 rows of grants and user permissions and at most 50 groups. No user is named.
- **`--markdown <file>`** writes the answer as well into a file, as Markdown for a comment on a pull request (decision
  record [0121](adr/0121-the-answer-about-the-changes-as-markdown.md)). The text or the JSON is written as without it.
  The file holds the two commits, which components the second adds, removes and changes, whether the answer is complete
  and why not, how many results have each verdict, a table of the changes, and for each answer that found something or
  has more to say a folded section with the lines the text has for that answer and its first 20 results, the strongest
  verdict first where it is judged. `--no-calls` holds for those results as for the text. Between the table and the
  answers, a section says what access the second commit gives and takes away, with at most 50 rows of grants and user
  permissions and at most 50 groups, where something differs or the access is not compared. A line says how many are
  left out, which the JSON lists.
  Where an answer has more, a line names the command that lists them with the options that were given, and
  `--change delete` for a removed component, in a snapshot of the commit or of the source of `--in` that a reader takes.
  For a field whose type changed, it says that the command lists them without verdicts. A name or a path that holds a line feed or another control
  character has the replacement character in its place, as in the text. The file is at most 60,000 characters long,
  which a comment of GitHub takes: where it would be longer, the answers are left out from the last back, then the rows
  of the access from the last back, and where the table alone would be longer, every answer, every row of the access and
  the rows of the table from the last back. A line says how many are left out. A path is relative to the folder the command runs in. The file is written once the answer is there, and a file
  that exists is written over. A file in a folder that does not exist or cannot be written, a folder, a name that ends
  with a separator, a link that leads nowhere, and `orglens.toml` or a file in a folder `.orglens`, which are files of
  OrgLens, end the command with `USAGE` before any snapshot is taken. Where the file cannot be written all the same once the answer is
  there, as on a full disk, the command ends with `WORKSPACE_IO`, and the two snapshots stay. Any tool can post the
  file: [`ci.md`](ci.md) has a workflow of GitHub Actions that does.

The JSON output (`data`) holds:

- `base`, `head`: the two snapshots, as `orglens compare` names a side, with the `commit` each holds.
- `in`: the snapshot of the source of `--in`, as an answer names its snapshot, or `null`.
- `comparisonComplete`: false where the comparison may miss a change, as `complete` of `orglens compare` says.
- `definitionsNotFound`: the source that the repository tracks, where the repository has
  [`org_definitions`](configuration.md#definitions-of-the-org) and there was no snapshot of that source to take
  definitions from, and `null` otherwise. Both commits were then analysed from their own files alone, and the text and the
  Markdown say so.
- `changes`: one object per change, sorted by key, a member or an element after its component:
  - `key`, `type` (for a member, the type of the class) and `change` (`added`, `removed` or `changed`).
  - `partOf`: for a member or an element, the component it is part of. `null` for a component.
  - `itself`: false for a component that differs only through its parts, which is not asked about.
  - `askedIn`: `base`, `head`, `in`, or `null` where it is not asked about.
  - `answer`: the answer of `orglens impact <key>` in that snapshot, as the section above describes it, or `null`.
- `counts`: `added`, `removed` and `changed` count the components, `parts` the members and elements, `asked` the
  answers, and `results` the components among the results the answers list, each once. Those `--limit` leaves out
  are not counted: `beyondLimit` of each answer counts them. `verdicts` adds up the `verdicts` of the answers that are
  judged, `refused`, `breaks`, `unknown` and `reached`: a component that several answers find counts in each, those
  `--limit` leaves out count too, and all four are `0` where no answer is judged.
- `notRead`, `notCompared`: as in `orglens compare`.
- `access`: the access the second commit gives and the first does not, and the other way round, as `access` of
  `orglens compare --access`.
- `complete`: true where the comparison is complete, nothing is left out of it, and every answer is complete.
- `mayMiss`: true where the comparison is not complete or an answer may miss something. The exit code is then `5`.

What is not done, and what a user should know:

- Each run takes two snapshots, which stay in the database as any other does. A snapshot of a commit taken before is
  not used again.
- Only a delete and a change of the data type of a field are judged. An added component, and one that changes in
  another way, such as a class whose code changes or a field whose length changes, get no verdict: the answer says
  what refers to them, not what the change does to it.
- An object that changes itself, such as by its description, is asked about whole, with what refers to each of its
  fields. Which element of its file changed does not narrow the answer.

#### The gate of a change

`--fail-on <verdict>` makes a verdict a gate for a script or a CI job (decision record
[0123](adr/0123-the-verdicts-of-the-changes-between-two-commits.md)). With `--change`, or with `--base` and `--head`,
the command ends with `3` where a result has the verdict it names or a stronger one, in the order `refused`, `breaks`,
`unknown`: `--fail-on refused` stops only where Salesforce refuses the change, `--fail-on breaks` also where something
breaks, and `--fail-on unknown` also where no rule says. `reached` is no gate.

```
$ orglens impact Invoice__c.Amount__c --change delete --fail-on refused
…
106 components refer to it, 76 of them directly.
Salesforce refuses the delete because of 61 of them. 10 break, 33 still work, and of 2 no rule says what the delete does.
--fail-on refused: 61 results have the verdict refused, so the command ends with 3.
…
```

- **What is counted.** Every result of the answer, also those `--limit` leaves out and those `--no-calls` leaves out of
  the text, as `verdicts` counts them. Between two commits, the results of every answer that is judged, as
  `counts.verdicts` adds them up. A component of a managed package that an answer about what refers to a component
  leaves out is not a result, and is not counted: with `--in` and an org, `--packages` keeps such components, and the
  gate counts them then.
- **The line.** The text says below the counts of the verdicts whether the gate holds, and how many results breach it.
  The Markdown of `--markdown` says it in bold below its first paragraph. The JSON is the same as without `--fail-on`:
  `ok` is `true`, since the command gave its answer, and only the exit code says that the gate is breached.
- **The exit code.** `3` where the gate is breached, whatever else the answer may miss. Otherwise it is the exit code
  without `--fail-on`: `5` where the answer may miss something, else `0`. A script that needs both reads
  `data.mayMiss`.
- `--fail-on` with a component and without `--change` ends with `USAGE`, since such an answer gives no verdicts, and so
  does a verdict other than the three.

What is not done, and what a user should know:

- A gate holds where nothing that was analysed breaches it. What is not analysed yet, such as profiles and permission
  sets, is not judged and breaches no gate: `complete` and `notCovered` of the answer say what it does not cover.
- Between two commits, an added component and one that changes in another way than a delete or a change of type are
  not judged, and breach no gate, whatever refers to them.
- Between two commits, only of a removed field or object, and of a member that a class the second commit keeps loses,
  is a result that the second commit changes found to name it no more. A pull request that removes a class and changes
  its callers away from it is judged as though they still called it. A method of the same name that takes the place of
  a removed one is taken to be what a result calls where it has as many parameters as the call has arguments, whatever
  their types.
- Between two commits, a component that the second commit renames is removed under its old name and added under its
  new one, which is not judged: what the new one still names of a removed component breaches no gate.

### Access

`orglens access <component>` answers who is given access to a component in a snapshot (decision record
[0131](adr/0131-the-answer-about-access.md)): the profiles and the permission sets that grant it, the permission set
groups that hold such a set, and what the muting permission sets of a group take away. For an object or a field, it also
names what can give access without a grant, and each read and write of it in Apex, with the keyword of sharing of the
class, the version of the API of its file and how the statement runs where the code says so. For a flow that a user
starts, it names who may run it without a grant. It reads only. A custom
field of the contact can be asked as an account shows it, `Account.Level__pc`, as for `impact`, and the line below the
first one then says so (decision record [0218](adr/0218-a-field-as-an-account-shows-it-finds-the-field-of-the-contact.md)).

```
$ orglens access Invoice__c.Amount__c
Who is given access to CustomField:invoice__c.amount__c (Invoice__c.Amount__c), in snapshot #1 of "repo".
The answer is not complete: 4 warnings of the analysis bear on the answer. The details are below the answer.
No user is named: which users hold a profile or a permission set is kept in records of the org, which OrgLens does not read. The answer is about permissions, not about which records a user sees: sharing rules, roles, queues and the owners of records are not read.

1 profile and 2 permission sets grant it:
TYPE           NAME             ACCESS      WHERE
Profile        Billing_Clerk    read, edit  force-app/…/Billing_Clerk.profile-meta.xml:20
PermissionSet  Invoice_Manager  read, edit  force-app/…/Invoice_Manager.permissionset-meta.xml:30
PermissionSet  Invoice_Viewer   read        force-app/…/Invoice_Viewer.permissionset-meta.xml:28

A permission set gives it also to the users of each group that holds it, less what the muting permission sets of the group take away:
PERMISSION SET   GROUP         MUTED BY  TAKES AWAY
Invoice_Manager  Billing_Team  none      nothing
Invoice_Viewer   Billing_Team  none      nothing

Without a grant, a profile or a permission set can give access to it with the user permissions ViewAllData and ModifyAllData, and view-all-fields in a grant of its object. No profile and no permission set holds one of them.

Apex reads or writes it at 25 places, in 21 members. SHARING is the keyword of the class of the member, and RUNS how the statement runs where the code says so. A statement without RUNS runs in system mode, or how it runs is not known.
MEMBER                                                TEST  SHARING    API   CONFIDENCE  KIND    VIA    RUNS                              WHERE
ApexClass:accountinvoices#method:goldtotal(account)   no    with       65.0  confirmed   reads   field  -                                 force-app/…/AccountInvoices.cls:23
…
ApexClass:invoiceaccess#method:enforced()             no    with       65.0  confirmed   reads   soql   user (security-enforced at 7:59)  force-app/…/InvoiceAccess.cls:7
ApexClass:invoicearchive#method:archive(set<id>)      no    without    65.0  confirmed   reads   soql   system (system-mode at 16:102)    force-app/…/InvoiceArchive.cls:16
…
ApexClass:invoiceselector#method:aboveamount(decimal) no    inherited  65.0  probable    reads   text   user (access-level at 43:25)      force-app/…/InvoiceSelector.cls:41
…
```

The component is an object, a field, a record type, a class, a page, a custom permission, a flow, a tab or an
application, named as `impact` takes it. A name alone that fits an object and more means the object. Of anything else,
such as a trigger, a method of a class or an element of a flow, the answer is the error `ACCESS_NOT_GRANTED` with the
exit code `2`, and the hint names the class or the flow where access is given to the whole. The options are `--source`
and `--snapshot`, as for `impact`.

What the answer holds:

- **The grants.** Each profile and permission set whose file grants the component, profiles first, with what the grant
  gives in the order of `attrs.access` of the reference (decision record
  [0125](adr/0125-what-profiles-and-permission-sets-grant.md)), or `yes` in the text and `null` in the JSON for a
  grant of the one access there is, such as of a class, and where the entry stands.
- **The groups.** For a permission set, each permission set group that holds it, and what the muting permission sets
  of that group take away of what the set gives: `nothing`, a part of it, or `all of it`. Each muting permission set
  that takes something of the component away is listed too, with its groups.
- **Without a grant.** For an object, the profiles and the permission sets that hold the user permission `ViewAllData`
  or `ModifyAllData`, and for a field also those whose grant of the object of the field gives `view-all-fields`. The
  documentation of Salesforce says that they give access to the data of every object, and to every field of the object.
  The answer names them, with what the muting permission sets of their groups take away of them, and does not decide
  what they give: how they meet the grants of a field was not measured on an org.
- **Who may run a flow without a grant.** For a flow, `flow` says what its file says of who runs it (decision record
  [0247](adr/0247-run-flows-in-the-answer-about-access.md)): `restricted`, whether only the profiles and the permission
  sets that grant it let a user run it ("Override default behavior and restrict access to enabled profiles or permission
  sets" in Setup), `status`, the status of the version the snapshot holds, and `trigger`, what starts the flow where
  Salesforce does. Of a flow that a user starts and that is not restricted, the answer names the profiles and the
  permission sets that hold the user permission `RunFlow`, "Run Flows" in Setup, or `ManageInteraction`, "Manage Flow"
  (decision record [0248](adr/0248-manage-flow-lets-a-user-run-a-flow-too.md)). By the documentation of Salesforce each
  of them lets a user run every active flow that is not restricted, and "Manage Flow" also one that is not active. Where
  the snapshot does not tell whether the flow is restricted (`null`), the answer names them too, and is not complete. For
  a restricted flow and for one that Salesforce starts, it looks for no user permission. For a component of another type,
  `flow` is `null`.
- **The code.** For an object or a field, each `reads` and `writes` of it from a class or a trigger, by member: the
  keyword of sharing of the class of the member (`trigger` for a trigger), the version of the API the file of the class
  or the trigger is saved at, the confidence, the `via` and `op` of the reference, and how the statement runs where the
  code says so (decision record [0130](adr/0130-the-sharing-of-a-class-and-how-a-statement-runs.md)). A read of a
  field of a record, such as `invoice.Amount__c`, is no statement and has no mode. A statement that is not marked runs
  in system mode, or how it runs is not known. Nothing is judged. A snapshot that an older version of OrgLens analysed
  kept no keyword of sharing and no mode: the text shows `unknown` for the keyword of such a class, says so, and names
  the command that analyses the snapshot again.
- **What it does not cover.** As for `impact`, of the types it reads: the profiles, the permission sets, the groups,
  the muting permission sets, and for an object or a field the classes and the triggers. A warning `ACCESS_INCOMPLETE`
  or `FLOW_ACCESS_UNKNOWN` of the snapshot counts, and a warning of the analysis where it is of a component of those
  types and can hide a grant, a read or a write of the component. For an object or a field, the classes and the triggers
  whose code Salesforce hides count apart from the warnings (`notCovered.hiddenCode`, decision record
  [0253](adr/0253-what-nobody-can-change-is-no-warning.md)). An error of the analysis counts where it is of a
  component of those types or of none, and a profile or a permission set of a managed package that the org listed and
  did not hand out makes its type partial, since the answer keeps what packages give.

What is not done, and what a user should know:

- No user is named, and the answer does not say how many users hold a profile or a set: they are records, which
  OrgLens does not read. The opt-in of decision record [0014](adr/0014-access-impact.md) that would count them is not
  built.
- What a profile or a set gives through its license, a permission set license, a role, sharing rules or the default
  access of the org is not read. Neither is a permission set that a package gives its users.
- The answer reads only what the files of the snapshot say. A snapshot of a repository holds the profiles and the sets
  the repository holds, which can be fewer than the org has, and grants the repository leaves out.
- A user permission other than `ViewAllData`, `ModifyAllData` and, for a flow, `RunFlow` and `ManageInteraction` that may
  give access is not looked for: `CustomizeApplication` or `ViewAllCustomSettings` for a custom setting or a custom metadata type, among
  others.
- The checkbox "Flow User" on the record of a user gives the user what `RunFlow` gives. It is no metadata, and the
  answer about a flow says that it is not read.
- A muting permission set takes away what its file names. The answer does not add what depends on it, such as the
  edit of a field whose read it takes away, and an answer about a field does not show a muting set that takes away the
  read of its object. Whether Salesforce writes such dependent entries into the file of a muting set was not measured.

### What a component holds

`orglens show <component>` shows what is inside a component of a snapshot (decision record
[0243](adr/0243-what-is-inside-a-component-is-shown-from-its-files.md)). It reads the files the snapshot holds, so it
needs no new snapshot, no new analysis and no connection, and it changes nothing. The component is named as for
`impact`: by its name, by its type and name or by its key. A member of a class, such as `InvoicePricing.round`, and an
element of a flow, such as `Invoice_After_Save.Update_Account`, can be shown alone, and a method that is named without
its parameters is shown with each of its overloads.

```
$ orglens show InvoiceBatch
ApexClass:invoicebatch (InvoiceBatch), in snapshot #1 of "repo".
File: force-app/main/default/classes/InvoiceBatch.cls:4
Other file: force-app/main/default/classes/InvoiceBatch.cls-meta.xml

kind        class
access      public
sharing     with
implements  Database.Batchable<SObject>, Database.Stateful
apiVersion  65.0
status      Active

1 variable:
LINE  ACCESS   TYPE    NAME
15    private  Result  result

3 methods:
LINE  ACCESS  RETURNS                NAME
17    public  Database.QueryLocator  start(Database.BatchableContext context)
26    public  void                   execute(Database.BatchableContext context, List<Invoice__c> scope)
36    public  void                   finish(Database.BatchableContext context)

1 inner type:
LINE  ACCESS  KIND   SHARING  NAME    HOLDS
5     public  class  none     Result  2 variables, 1 method

What refers to it is shown by: orglens impact ApexClass:InvoiceBatch --source repo --snapshot 1
Who is given access to it is shown by: orglens access ApexClass:InvoiceBatch --source repo --snapshot 1
```

- `--only <section>` shows one section alone, such as `--only methods`, or `attributes` or `elements`, in any case of
  letters. A name the component has no section of is the error `SECTION_UNKNOWN`, whose `details.sections` lists those
  it has.
- `--source` and `--snapshot` choose the snapshot, as for `impact`.

An answer has the same three parts for every type:

- `attributes`: single facts by name. The text leaves out one the files do not give, and `--json` has it as `null` or as
  an empty list. The text also leaves out the two that go without saying: that a field is read from its file, and that a
  flow comes to an element of it. A fact that a file of metadata says twice, or in a form that is not understood, is
  `null` too, and what the file says of it is among the `elements`: a flag that is neither `true` nor `false`, a number
  that is not written plainly, a text whose element holds elements, and any fact whose tag says something by an
  attribute.
- `sections`: lists of what the component holds. The text leaves out a section that is empty, and `--json` has every
  section of the type.
- `elements`: what the file of metadata says beside the two, element by element, as the file writes it. Nothing a file
  of metadata says is left out: what no attribute and no section says is an element. What the answer about a component
  leaves to the answers about its parts, such as the place of an element of a flow on the canvas, is said below.

An entry of a section has a `key`, where it is a component that can be shown alone, a `name`, a `line`, the one its
element starts in where it stands in the file of metadata of the component, and `attributes` of its own. Every attribute
that this page names for a section is there for each of its entries, `null` or an empty list where the file does not say
it. Only an entry that a tag of markup declares, such as an attribute of an Aura component, has just what its tag
writes. What else the file says of the entry follows, by the names of its elements: a text, an object for an element
that holds elements or whose tag says something, and a list for what the file has more than once. What the tag of the
entry itself says by an attribute follows in the same way, under the name of the attribute. The parts of an object are
shorter, as said below. Three things hold for every other entry, and for a part that is shown alone with the attributes
of its entry, which is a rule or an action of the workflow rules of an object and an element or a resource of a flow:

- An attribute that the file says in a form that is not understood is not `null`. It has what the file writes, in the
  form just said, since an entry has no list of elements to keep that in. So an attribute that is a text in most files
  can be an object or a list in a file of another form. What the answer puts together of several facts, such as what an
  item of a layout shows or where a way out of an element of a flow leads, is put together only of facts in the form
  that is understood.
- A number is a number only where the file writes it plainly: digits, at most nine, without a sign and without a zero
  before them. Any other text, such as `07` or `1e3`, is not understood as one: it stays the text of the file in an
  entry, and is `null` as an attribute of the component. The numbers a file writes are `length`, `precision`, `scale`
  and `startingNumber` of a field, `scale` and `triggerOrder` in a flow, `sortOrder` of an action of the action bar of a
  layout and `sequenceNumber` of a parameter of a credential. Every other number is what the answer counts itself:
  `line`, `lastLine`, `fileLine`, `blocks` and the numbers of `holds` in a class, `column`, `itemsInColumns`,
  `numberOfColumns`, `contentLength` and `times`.
- Some attributes say what no element of their name says, such as `column` of an item of a layout, which the answer
  counts. Where a file writes an element of such a name in an entry, or markup an attribute of such a name in a tag, the
  attribute stays what the answer says of it, and the entry has one more attribute, `(written)`: an object with what the
  file writes, under the names of the file. A way out of an element of a flow and the layout of a quick action, which
  are objects that the answer puts together, have it in the same way. The Metadata API has no element of such a name, so
  only a file of another form has one.

**An Apex class or a trigger, and a member of one.** The attributes of a class are `kind` (`class`, `interface` or
`enum`), `access` (`private`, `protected`, `public` or `global`, and `null` where it says none), `modifiers`, `sharing`
(`with`, `without`, `inherited`, or `none` where a class declares no keyword, and `null` for an interface and an enum),
`extends`, `implements`, `annotations` as written with their arguments, each on one line, `values` of an enum,
`apiVersion` and `status`. Those of a trigger are `object`, `events`, `apiVersion` and `status`. Where `notShown` says
that the code is not shown, those the code gives are `null` or an empty list. The variables that the body of a trigger
declares are not listed. The sections are:

| Section        | Holds, in the order of the file | Attributes of each entry, beside `access`, `modifiers`, `annotations` and `lastLine`                                                                 |
| -------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `variables`    | The member variables            | `type`                                                                                                                                               |
| `properties`   | The properties                  | `type`, `accessors` such as `get` and `private set`                                                                                                  |
| `constructors` | The constructors                | `parameters`, each with `type` and `name`                                                                                                            |
| `methods`      | The methods                     | `returns`, `parameters`                                                                                                                              |
| `initializers` | The blocks of code of the class | Only `modifiers`, `blocks` and `lastLine`: the static blocks are one entry and the others another, with the line of the first and how many there are |
| `types`        | The inner types                 | `kind`, `sharing`, `extends`, `implements`, `values` of an enum, and `holds`: how many entries each section of it has                                |

The line of an entry is the one its name stands in, and `lastLine` the one it ends in. A member that is shown alone has
the attributes of its entry, and an inner class its sections too.

**An object and what belongs to it.** An attribute that an element of the file gives has the name of that element, which
the Metadata API Developer Guide of Salesforce explains.

```
$ orglens show Tax_Code__c
CustomObject:tax_code__c (Tax_Code__c), in snapshot #1 of "repo".
File: force-app/main/default/objects/Tax_Code__c/Tax_Code__c.object-meta.xml:2

kind              custom-object
label             Tax Code
pluralLabel       Tax Codes
description       A tax code and its rate. A validation rule looks the rate up by the name. Fixture object of the OrgLens tests.
nameField         label Tax Code, type Text
sharingModel      ReadWrite
deploymentStatus  Deployed

1 field:
NAME     LABEL  TYPE
Rate__c  Rate   Percent(5, 2)

What refers to it is shown by: orglens impact CustomObject:Tax_Code__c --source repo --snapshot 1
Who is given access to it is shown by: orglens access CustomObject:Tax_Code__c --source repo --snapshot 1
```

| Type             | Attributes                                                                                                                                                                                                                                                                                                                                                                                                                                        | Sections                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CustomObject`   | `kind`, `label`, `pluralLabel`, `description`, `nameField` with what the file says of it, `sharingModel`, `externalSharingModel`, `deploymentStatus`, `visibility`, `customSettingsType`, `eventType`, `publishBehavior`                                                                                                                                                                                                                          | `fields`, `records`, `recordTypes`, `validationRules`, `fieldSets`, `actionOverrides`, `businessProcesses`, `compactLayouts`, `indexes`, `listViews`, `sharingReasons`, `webLinks` |
| `CustomField`    | `label`, `type`, `length`, `precision`, `scale`, `required`, `unique`, `externalId`, `caseSensitive`, `defaultValue`, `formula`, `formulaTreatBlanksAs`, `summaryOperation`, `summarizedField`, `summaryForeignKey`, `referenceTo` as a list, `relationshipName`, `relationshipLabel`, `deleteConstraint`, `valueSetName`, `restricted`, `sorted`, `controllingField`, `displayFormat`, `startingNumber`, `description`, `inlineHelpText`, `from` | `values`: each value of a picklist, with `label`, `default`, `isActive`, and `controlledBy`, the values of the controlling field it can be chosen with                             |
| `ValidationRule` | `active`, `description`, `errorConditionFormula`, `errorDisplayField`, `errorMessage`                                                                                                                                                                                                                                                                                                                                                             | None                                                                                                                                                                               |
| `RecordType`     | `label`, `active`, `description`, `businessProcess`, `compactLayoutAssignment`                                                                                                                                                                                                                                                                                                                                                                    | `picklistValues`: each picklist the file names, with its `values` for the record type and those of them that are the `default`                                                     |
| `FieldSet`       | `label`, `description`                                                                                                                                                                                                                                                                                                                                                                                                                            | `displayedFields` and `availableFields`, in their order, each with `isRequired` and `isFieldManaged`                                                                               |
| `CustomMetadata` | `label`, `description`, `protected`                                                                                                                                                                                                                                                                                                                                                                                                               | `values`: each field, with the `type` the file gives its value and the `value` as a text. A value of `null` is one the record leaves out                                           |

- `kind` of an object is `custom-object`, `standard-object`, `custom-setting`, `custom-metadata-type`, `platform-event`,
  `external-object`, `big-object` or `knowledge-object`. It is `null` where the name of the object does not say it: an
  object with the ending `__c` that no file defines can be a custom setting.
- The sections of an object are what the snapshot knows below it, sorted by name, whether it has files of its own or
  stands in the file of the object. A part that no file defines and that something in the snapshot names, such as the
  field `Name` of a custom object of a repository, has an entry that says no more, under its name in lower case. The
  text counts those as known by name only. An entry of `fields`, `recordTypes` and `validationRules` has the attributes
  the part has alone. One of `fields` has `values` too, the names of its values, or `null` where they are not known, and
  one of `fieldSets` the names of its fields as `displayedFields` and `availableFields`. One of `records` has the
  attributes of the record without its values, one of `actionOverrides` its `type`, `content` and `formFactor`, and any
  other its `label`. What the elements of a part say beside them is shown when the part is shown alone.
- The values of a global value set are shown with each field that names it, where the snapshot holds the set. The values
  of a standard picklist are in a standard value set, which OrgLens does not connect with the field. A field whose
  values are not known is not said to have none: its answer has `notShown` with the reason `values-not-known`.
- A record type writes a character such as a slash in the name of a value as `%2F`. The answer has the name of the
  value.
- An entry can have more attributes than the table names: what the file says of it beside them, by the name of the
  element, such as the `color` of a value.
- The text shows a field with its type as `Currency(16, 2)`, with the precision and the scale, or as `Lookup(Account)`,
  and names what is special about it. Of a field that points at more than three objects it names three. Of the
  `actionOverrides` it counts those of the type `Default`, which override nothing.

**A standard field** mostly has no file. Its `type` and what it points at (`referenceTo`) are then what the org said
when it described the object for the snapshot, or for a repository, and for an object the org was not asked about, those
of the list of standard fields that OrgLens ships. `from` says who said it: `file`, `org` or `standard-model`, or two of
them where a file says a part of it. `unread-file` is a file that cannot be read, and an empty list a field that is
known by name only. The type is then a word of the REST API, such as `reference` or `string`, where a file says `Lookup`
or `Text`. A label, the values of a standard picklist and whether the field can be left empty are not known. An object
that no file of the snapshot defines is shown with these fields and with those the snapshot holds a file of. An answer
about such an object or field has `notShown` with the reason `not-held`. `inSnapshot` is false where the snapshot itself
does not know it: no file defines it and nothing refers to it, so `impact` does not find it. A name alone means the
object here too, also where a component of another type has the name, such as the assignment rules of `Lead`, which
`sameName` lists.

**A flow, and an element or a resource of one.**

```
$ orglens show Invoice_Purge_Void
Flow:invoice_purge_void (Invoice_Purge_Void), in snapshot #1 of "repo".
File: force-app/main/default/flows/Invoice_Purge_Void.flow-meta.xml:2

label        Invoice Purge Void
description  A draft that was never activated. Once a week it deletes the invoices whose Status__c is Void and that were never paid.
processType  AutoLaunchedFlow
status       Draft
apiVersion   65.0
triggerType  Scheduled
object       Invoice__c

3 elements, in the order they run:
LINE  KIND      NAME            NEXT                          DETAILS
56    start     flow-start      -> Was_Never_Paid             Scheduled, Invoice__c
                                                              where Status__c = "Void"
                                                              schedule frequency Weekly, startDate 2026-01-05, startTime 02:00:00.000Z
4     decision  Was_Never_Paid  Never Paid -> Delete_Invoice  if $Record.Paid_Date__c is null
                                otherwise (Was Paid) (ends)
49    delete    Delete_Invoice  (ends)                        record $Record

Its file of metadata also says:
environments           Default
interviewLabel         Invoice Purge Void {!$Flow.CurrentDateTime}
processMetadataValues  BuilderType = "LightningFlowBuilder"
processMetadataValues  CanvasMode = "AUTO_LAYOUT_CANVAS"
processMetadataValues  OriginBuilderType = "LightningFlowBuilder"

The tables name the main facts. Everything of one element is shown by: orglens show Flow:Invoice_Purge_Void.Was_Never_Paid --source repo --snapshot 1
What refers to it is shown by: orglens impact Flow:Invoice_Purge_Void --source repo --snapshot 1
Who is given access to it is shown by: orglens access Flow:Invoice_Purge_Void --source repo --snapshot 1
```

The attributes of a flow are `label`, `description`, `processType`, `status`, `apiVersion`, `runInMode`, `triggerType`,
`object` and `recordTriggerType` of its start, `triggerOrder`, and `startElementReference`, which a flow of an older
form has in the place of a start. The three of the start are `null` where the start says them in a form that is not
understood, and its entry then has what the file writes. The sections are:

| Section          | Holds                                                                                                | Attributes of each entry, beside `kind` and `description`                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `flowElements`   | The start and every element that does something                                                      | `label`, `next`, `reached`                                                                                   |
| `variables`      | The variables                                                                                        | `dataType`, `objectType`, `apexClass`, `isCollection`, `isInput`, `isOutput`, `scale`, `value`               |
| `formulas`       | The formulas                                                                                         | `dataType`, `scale`, `expression`                                                                            |
| `constants`      | The constants                                                                                        | `dataType`, `value`                                                                                          |
| `choices`        | The choices, and the sets of choices a flow reads from records or from a picklist                    | `dataType`, `choiceText`, `value`, `object`, `displayField`, `valueField`, `picklistObject`, `picklistField` |
| `textTemplates`  | The text templates                                                                                   | `isViewedAsPlainText`, `text`                                                                                |
| `otherResources` | The stages, the criteria that filter a collection, the lookups of data and the rules that end a flow | None, or `element` for a kind OrgLens does not know                                                          |

- An entry has more attributes than the table names: everything the file says of it, by the names of the Metadata API,
  such as the `filters` of a lookup, the `rules` of a decision and the `fields` of a screen. What the file can hold more
  than once is always a list. A value is an object that says its type, such as `{ "stringValue": "Draft" }` or
  `{ "elementReference": "varInvoice.Id" }`. What the Metadata API has as a flag is `true` or `false`, `scale` and
  `triggerOrder` are numbers, and everything else is the text of the file, also a number, such as the `offsetNumber` of
  a path.
- `kind` is the kind of the element, as in an answer of `impact`. Of an element that does something it is `start`,
  `action`, `apex-plugin`, `assignment`, `collection-processor`, `create`, `custom-error`, `decision`, `delete`, `end`,
  `experiment`, `group`, `lookup`, `loop`, `orchestrated-stage`, `rollback`, `screen`, `step`, `subflow`, `transform`,
  `update` or `wait`, and of a resource `variable`, `formula`, `constant`, `choice`, `choice-set`, `text-template`,
  `stage`, `collection-filter`, `data-lookup` or `exit-rule`. Of a kind OrgLens does not know it is `unknown`, and
  `element` is the name of the element in the file. Such an element is one of `flowElements` where the flow goes through
  it, and one of `otherResources` otherwise. A resource has no `next` and no `reached`, and an entry of a kind that is
  known has no `element`: what a file of another form writes under such a name there is a fact of the file as any other,
  and the text writes it as one. Only what an entry says itself is kept apart from what the file writes: `kind`,
  `element` of a kind that is not known, and `next` and `reached` of an element that does something.
- `next` lists the ways out of an element, each with `way`, `name`, `label` and `to`, the name of the element it leads
  to, or `null` where the flow ends that way. `way` is `next`, `outcome` of a decision, `path` of a start, an action or
  an experiment, `event` of a wait, `otherwise` for what no outcome or event takes, `each` and `after-last` of a loop,
  `timeout`, or `fault`. A way has `isGoTo` where the file says that it goes back or across. `to` is `null` too where
  the file names the element in a form that is not understood, such as twice: the way then has `targetReference`, with
  what the file writes, and the text shows it as `-> ? (targetReference ...)` and not as the end of the flow. A way
  whose file names an element by an empty text, or by one that says it has no value, ends: it has `targetReference` too,
  and the text shows the end of the flow. A way that leads somewhere has `targetReference` only where the tag of its
  connector writes one, which the answer about the element alone shows behind where the way leads. Neither the order of
  the elements nor `reached` follows such a way, and the same holds for the element an older flow starts at and for the
  group of a step. The ways that are taken where no other fits come behind the others, and `fault` is last. The list is
  empty where the file names no way and none is known to be missing: for a group, whose elements are the steps, for an
  experiment without paths, and for an element of an unknown kind that names none.
- The elements are in the order they run: each after those that lead to it, as far as the flow does not go back, and of
  two ways out of an element, what only the first one leads to stands first. Those that no way from the start leads to
  come last, in an order of the same kind, and have `reached` false. The text counts them and names the first ten.
- The text has the main facts of each element, one on a line, and shortens a long one. An outcome and an event of a wait
  have their condition on the line of their way. Where the element stands on the canvas (`locationX`, `locationY`) and
  what the builder of flows keeps with it (`processMetadataValues`) are not in the answer about the flow. Both are in
  the answer about the element alone, such as `Flow:Invoice_Purge_Void.Delete_Invoice`, which has the attributes of its
  entry. What the builder keeps inside a condition, a filter or a parameter is in both answers, and only the tables
  leave it out.
- A flow whose file holds no element and no status, only settings such as its label, is one of a managed package that
  does not show its content. Its answer has `notShown` with the reason `content-hidden`.
- A snapshot of an org holds the active version of a flow, or the latest one where none is active.

**Workflow rules.** The file of the workflow rules of an object is named after the object, such as
`Workflow:Invoice__c`. Its attribute is `object`, and its sections are the rules and the actions, each a component that
can be shown alone, such as `WorkflowRule:Invoice__c.Remind_When_Sent`. In a project that keeps each of them in a file
of its own, they are read from those files, and `line` is `null`. A rule or an action that something in the snapshot
names and no file defines has an entry with its key and no attributes:

| Section              | Type                       | Attributes of each entry, and of the component alone                                                                                                                          |
| -------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rules`              | `WorkflowRule`             | `active`, `description`, `triggerType`, `formula`, `booleanFilter`, `criteriaItems`, `actions`, `workflowTimeTriggers`                                                        |
| `fieldUpdates`       | `WorkflowFieldUpdate`      | `name`, `description`, `targetObject`, `field`, `operation`, `literalValue`, `formula`, `lookupValue`, `lookupValueType`, `reevaluateOnChange`, `notifyAssignee`, `protected` |
| `alerts`             | `WorkflowAlert`            | `description`, `template`, `recipients`, `ccEmails`, `senderType`, `senderAddress`, `protected`                                                                               |
| `outboundMessages`   | `WorkflowOutboundMessage`  | `name`, `description`, `endpointUrl`, `fields`, `integrationUser`, `includeSessionId`, `useDeadLetterQueue`, `apiVersion`, `protected`                                        |
| `tasks`              | `WorkflowTask`             | `subject`, `description`, `assignedToType`, `assignedTo`, `offsetFromField`, `dueDateOffset`, `status`, `priority`, `notifyAssignee`, `protected`                             |
| `flowActions`        | `WorkflowFlowAction`       | `label`, `description`, `flow`, `flowInputs`, `protected`                                                                                                                     |
| `knowledgePublishes` | `WorkflowKnowledgePublish` | `label`, `description`, `action`, `protected`                                                                                                                                 |
| `send`               | `WorkflowSend`             | `label`, `description`, `action`, `protected`                                                                                                                                 |

The user of an outbound message, the addresses of an alert and the user a task is assigned to are shown as the file has
them.

**A profile, a permission set, a muting permission set and a permission set group.** The answer has what the file says,
entry by entry in the order of the file, and judges nothing: an entry that gives nothing is an entry too. Who is given
access to a component, through which sets and groups, and what a muting permission set takes away from it, is the
question of `orglens access`.

```
$ orglens show Invoice_No_Create
MutingPermissionSet:invoice_no_create (Invoice_No_Create), in snapshot #1 of "repo".
File: force-app/main/default/mutingpermissionsets/Invoice_No_Create.mutingpermissionset-meta.xml:2
It takes away what it names from the permission set groups that hold it: "yes" below is what it mutes.

label  Invoice No Create

1 object permission:
LINE  NAME        READ  CREATE  EDIT  DELETE  VIEW ALL  MODIFY ALL  VIEW ALL FIELDS
4     Invoice__c  no    yes     no    no      no        no          no

What refers to it is shown by: orglens impact MutingPermissionSet:Invoice_No_Create --source repo --snapshot 1
```

The attributes of a profile are `description`, `userLicense`, `custom` and `loginHours`, with the hours the file names.
Those of a permission set and of a muting permission set are `label`, `description`, `license` and
`hasActivationRequired`. A permission set group has `label`, `description`, `status`, `hasActivationRequired` and the
names of its `permissionSets` and `mutingPermissionSets`, and no section. The sections of the other three are the lists
of the file, under their names of the Metadata API and in this order:

| Section                                                                           | An entry is named by         | Attributes of each entry                                                                                      |
| --------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `objectPermissions`                                                               | The object                   | `allowRead`, `allowCreate`, `allowEdit`, `allowDelete`, `viewAllRecords`, `modifyAllRecords`, `viewAllFields` |
| `fieldPermissions`                                                                | The field                    | `readable`, `editable`                                                                                        |
| `recordTypeVisibilities`                                                          | The record type              | `visible`, and in a profile `default` and `personAccountDefault`                                              |
| `layoutAssignments`, of a profile                                                 | The layout                   | `recordType`, or `null` for an assignment that names none                                                     |
| `applicationVisibilities`                                                         | The application              | `visible`, and in a profile `default`                                                                         |
| `tabVisibilities` of a profile, `tabSettings` of a permission set                 | The tab                      | `visibility`                                                                                                  |
| `classAccesses` and the other lists that turn one thing on, which are named below | What it gives access to      | `enabled`                                                                                                     |
| `categoryGroupVisibilities`, of a profile                                         | The group of data categories | `visibility`, `dataCategories`                                                                                |
| `profileActionOverrides`, of a profile                                            | The action                   | `pageOrSobjectType`, `recordType`, `formFactor`, `type`, `content`                                            |
| `loginFlows`, of a profile                                                        | Its `friendlyName`           | `flowType`, `uiLoginFlowType`, `flow`, `vfFlowPage`, `vfFlowPageTitle`, `useLightningRuntime`                 |
| `loginIpRanges`, of a profile                                                     | Its first address            | `endAddress`, `description`                                                                                   |
| `userPermissions`                                                                 | The user permission          | `enabled`                                                                                                     |

- The lists that turn one thing on are `classAccesses`, `pageAccesses`, `flowAccesses`, `customPermissions`,
  `customMetadataTypeAccesses`, `customSettingAccesses`, `externalDataSourceAccesses`, of a permission set
  `externalCredentialPrincipalAccesses` and `emailRoutingAddressAccesses`, then `agentAccesses`,
  `servicePresenceStatusAccesses` and `genComputingSummaryDefAccesses`. They stand between the settings of the tabs and
  the groups of data categories.
- An entry is no component, so its `key` is `null`. Its name is as the file writes it: `Invoice__c.Amount__c` for a
  field, `Invoice__c-Invoice Layout` for a layout.
- The file of a muting permission set says `true` for what the set takes away. The answer has it as the file says it,
  and the text says so in a line of its own.
- A user permission is shown by its name. What it lets a user do is not explained.

**A page layout.**

```
$ orglens show "Invoice__c-Invoice Layout"
Layout:invoice__c-invoice layout (Invoice__c-Invoice Layout), in snapshot #1 of "repo".
File: force-app/main/default/layouts/Invoice__c-Invoice Layout.layout-meta.xml:2

object                          Invoice__c
relatedObjects                  Replaces__c
miniLayout                      fields Name, Status__c, relatedLists [fields NAME, relatedList Invoice_Line__c.Invoice__c]
showEmailCheckbox               no
showHighlightsPanel             no
showInteractionLogPanel         no
showRunAssignmentRulesCheckbox  no
showSubmitAndAttachButton       no

4 sections:
LINE  NAME                STYLE                  ITEMS IN ITS COLUMNS  HEADING ON  CUSTOM LABEL
3     Information         TwoColumnsTopToBottom  4 + 5                 edit        no
50    Summary             OneColumn              1                     detail      yes
66    System Information  TwoColumnsTopToBottom  1 + 1                 edit        no
85    Custom Links        CustomLinks            0 + 0 + 0             edit        yes

12 items in the sections:
LINE  SECTION             COLUMN  SHOWS  NAME              BEHAVIOR  ALSO
9     Information         1       field  Name              Readonly  -
13    Information         1       field  Account__c        Edit      -
17    Information         1       field  Status__c         Edit      -
21    Information         1       field  Replaces__c       Edit      -
27    Information         2       field  OwnerId           Edit      -
31    Information         2       field  Amount__c         Edit      -
35    Information         2       field  Due_Date__c       Edit      -
39    Information         2       field  Status_Rank__c    Readonly  -
43    Information         2       field  Footnote__c       Edit      -
56    Summary             1       page   InvoiceDetail     -         height 200, showLabel no, showScrollbars no, width 100%
72    System Information  1       field  CreatedById       Readonly  -
78    System Information  2       field  LastModifiedById  Readonly  -

2 related lists:
LINE  NAME                        FIELDS                                       SORTED BY
103   Invoice_Line__c.Invoice__c  NAME, Quantity__c, Status__c, Value_Text__c  Value_Text__c Desc
112   Invoice__c.Replaces__c      NAME, Status__c                              -

What refers to it is shown by: orglens impact "Layout:Invoice__c-Invoice Layout" --source repo --snapshot 1
```

The attributes of a layout are `object`, the object whose records it lays out, which its name says and which is `null`
for a layout of no object, then `customButtons`, `excludeButtons`, `relatedObjects`, `multilineLayoutFields`, `headers`,
`miniLayout` and `platformActionList` with what the file says of them, and the flags `emailDefault`,
`runAssignmentRulesDefault`, `showEmailCheckbox`, `showHighlightsPanel`, `showInteractionLogPanel`,
`showKnowledgeComponent`, `showRunAssignmentRulesCheckbox`, `showSolutionSection` and `showSubmitAndAttachButton`. The
sections are:

| Section                   | Holds                                                        | Attributes of each entry                                                                                               |
| ------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `layoutSections`          | The sections, under their labels                             | `style`, `customLabel`, `detailHeading`, `editHeading`, and `itemsInColumns`: how many items each of its columns holds |
| `layoutItems`             | The items of all sections, under the names of what they show | `section`, `column`, counted from 1, `shows` and `behavior`                                                            |
| `relatedLists`            | The related lists                                            | `fields`, `sortField`, `sortOrder`, `customButtons`, `excludeButtons`, `quickActions`                                  |
| `quickActionListItems`    | The quick actions of the layout                              | None                                                                                                                   |
| `platformActionListItems` | The actions of the action bar                                | `actionType`, `subtype`, `sortOrder`                                                                                   |

- `shows` of an item is `field`, `customLink`, `page`, `component`, `canvas`, `scontrol`, `analyticsCloudComponent` or
  `reportChartComponent`, and the item has the name of that. What the file says of a chart of a report or of a component
  of CRM Analytics beside its name is an attribute of the name of `shows`, such as `reportChartComponent` with
  `cacheData`. `shows` is `null`, with an empty name, for an item that shows none of them, such as an empty space, and
  for one that names what it shows only in a form that is not understood.
- The text names an item `(empty space)` where it shows nothing and its file says that it is one (`emptySpace`). Where
  the two do not agree, for an item that shows something and is called an empty space and for one that shows nothing and
  is called none, the last column says what the file says.
- Two sections can have one label, and a section can have none. The items are in the order of the sections, and
  `itemsInColumns` says how many of them each section holds, column by column.
- A column that says more than its items, such as that it is reserved, is said with its section under the name of its
  element, `layoutColumns`: a list with an entry for each column of the section, in their order, which is empty for a
  column that says nothing more. A section none of whose columns says more has no such attribute. What the tag of a
  section writes under that name is no such list, and stands in `(written)`. The layout of a quick action has
  `quickActionLayoutColumns` in the same way.
- What else a layout says, such as its feed, its summary and the components of a console, is among the `elements`.

**The other types with a view of their own.**

| Type                                 | Attributes                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Sections                                                                                                                                                                                                                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EmailTemplate`                      | `folder`, `name`, `description`, `type`, `uiType`, `subject`, `available`, `relatedEntityType`, `letterhead`, `style`, `encodingKey`, `apiVersion`, `pageDevName`, `textOnly`, `attachedDocuments`, `packageVersions`, and `recipientType` and `relatedToType`, which the first tag of the body of a Visualforce template says                                                                                                                                                | `attachments`, each with `contentLength`, the number of characters of its content, or a list of them where the file gives it more than one content                                                                                                                                                    |
| `ReportType`                         | `label`, `description`, `baseObject`, `category`, `deployed`, `autogenerated`                                                                                                                                                                                                                                                                                                                                                                                                 | `joins`: the objects it joins, each to the one before it, under the name of the relationship, with `outerJoin`. `sections`, with `numberOfColumns`. `columns`: the columns of all sections, each with `section`, `table`, `checkedByDefault` and `displayNameOverride`                                |
| `QuickAction`                        | `object`, which its name says and which is `null` for a global action, `label`, `standardLabel`, `description`, `type`, `actionSubtype`, `targetObject`, `targetRecordType`, `targetParentField`, `quickActionSendEmailOptions`, `lightningComponent`, `lightningWebComponent`, `flowDefinition`, `page`, `canvas`, `flexiPage`, `icon`, `successMessage`, `optionsCreateFeedItem`, `isProtected`, and `quickActionLayout` with its `layoutSectionStyle` and `itemsInColumns` | `quickActionLayoutItems`: the fields of its layout, each with `column` and `uiBehavior`. `fieldOverrides`: the fields it sets, each with `formula` and `literalValue`                                                                                                                                 |
| `CustomApplication`                  | `label`, `description`, `navType`, `uiType`, `formFactors`, `tabs`, `subscriberTabs`, `defaultLandingTab`, `utilityBar`, `logo`, `brand`, `setupExperience`, `isServiceCloudConsole`                                                                                                                                                                                                                                                                                          | `actionOverrides`, each with `pageOrSobjectType`, `formFactor`, `type`, `content`, `skipRecordTypeSelect` and `comment`. `profileActionOverrides`, each with `profile`, `pageOrSobjectType`, `recordType`, `formFactor`, `type` and `content`. `mappings` of a console, each tab with its `fieldName` |
| `NamedCredential`                    | `label`, `description`, `namedCredentialType`, `calloutStatus`, `endpoint`, `principalType`, `protocol`, `authProvider`, `certificate`, `username`, `password`, `oauthScope`, `outboundNetworkConnection`, `allowMergeFieldsInBody`, `allowMergeFieldsInHeader`, `generateAuthorizationHeader`                                                                                                                                                                                | `namedCredentialParameters`, each with `parameterType`, `parameterValue`, `externalCredential`, `certificate`, `outboundNetworkConnection`, `description` and `sequenceNumber`                                                                                                                        |
| `ExternalCredential`                 | `label`, `description`, `authenticationProtocol`                                                                                                                                                                                                                                                                                                                                                                                                                              | `externalCredentialParameters`, each with `parameterType`, `parameterGroup`, `parameterValue`, `authProvider`, `externalAuthIdentityProvider`, `certificate`, `description` and `sequenceNumber`                                                                                                      |
| `CustomLabels`                       | None                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `labels`: the labels of the file, each a component that can be shown alone, with the attributes of one                                                                                                                                                                                                |
| `CustomLabel`                        | `language`, `value`, `shortDescription`, `categories`, `protected`                                                                                                                                                                                                                                                                                                                                                                                                            | None                                                                                                                                                                                                                                                                                                  |
| `GlobalValueSet`, `StandardValueSet` | `masterLabel`, `description` and `sorted` of a global value set, `sorted` and `groupingStringEnum` of a standard one                                                                                                                                                                                                                                                                                                                                                          | `values`, each with `label`, `default` and `isActive`                                                                                                                                                                                                                                                 |
| `CustomPermission`                   | `label`, `description`, `connectedApp`, `externalClientApplication`, `isLicensed`, and `requiredPermission`, the custom permissions it needs                                                                                                                                                                                                                                                                                                                                  | None                                                                                                                                                                                                                                                                                                  |

- The body of an email template is not shown, and the content of an attachment neither: the answer names the file of the
  body among the files of the component. Of the body of a Visualforce template only the first tag is read, as the
  analysis reads it: in UTF-8, or in ISO-8859-1 where the body is no text in UTF-8 and the template names that encoding
  (`encodingKey`). A body that is no text so, or whose first tag is not closed, gives `notShown` with the reason
  `not-read`, and `recipientType` and `relatedToType` are `null`.
- The address and the parameters of a credential are shown as the file has them, but for a value whose name says that it
  is a secret, as said below.
- An entry of a section of these types is no component and has the `key` `null`, but a label. The key of a label is
  `null` too where its name cannot be the name of a component, such as an empty one.
- The text counts the `actionOverrides` of an application that are of the type `Default`, which override nothing, as it
  does for an object. Of a value set that holds no value it says that it has none.

**A Lightning web component, an Aura component, a Visualforce page and a Visualforce component.** The file of metadata
of such a component says little. What it is, what it can be set to and what it holds stands in its other files, which
are read with the readers of the analysis: the tags of its markup with their attributes, and the modules its JavaScript
imports.

```
$ orglens show invoiceSummary
LightningComponentBundle:invoicesummary (invoiceSummary), in snapshot #1 of "repo".
File: force-app/main/default/lwc/invoiceSummary/invoiceSummary.js-meta.xml:2
Other files: force-app/main/default/lwc/invoiceSummary/invoiceSummary.html, force-app/main/default/lwc/invoiceSummary/invoiceSummary.js

masterLabel  Invoice Summary
description  The recent invoices of an account. Fixture component of the OrgLens tests.
apiVersion   65.0
isExposed    yes
targets      lightning__RecordPage

9 imports:
AT                   NAME
invoiceSummary.js:1  lwc
invoiceSummary.js:2  lightning/uiRecordApi
invoiceSummary.js:3  @salesforce/apex/InvoiceController.recentInvoices
invoiceSummary.js:4  @salesforce/apex/InvoiceController.pay
invoiceSummary.js:5  @salesforce/schema/Invoice__c
invoiceSummary.js:6  @salesforce/schema/Invoice__c.Amount__c
invoiceSummary.js:7  @salesforce/schema/Invoice__c.Account__r.Tier__c
invoiceSummary.js:8  @salesforce/label/c.Overdue_Notice
invoiceSummary.js:9  @salesforce/customPermission/Approve_Large_Invoices

5 components in its markup:
AT                      NAME                        TIMES
invoiceSummary.html:2   lightning-card              1
invoiceSummary.html:4   lightning-record-view-form  1
invoiceSummary.html:5   lightning-output-field      2
invoiceSummary.html:10  c-invoice-badge             1
invoiceSummary.html:14  lightning-button            1

What refers to it is shown by: orglens impact LightningComponentBundle:invoiceSummary --source repo --snapshot 1
```

| Type                       | Attributes                                                                                                                                                                                                                                                                                                                                         | Sections                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LightningComponentBundle` | `masterLabel`, `description`, `apiVersion`, `isExposed`, `runtimeNamespace`, `targets`, `capabilities`                                                                                                                                                                                                                                             | `targetConfigs`: what its file of metadata sets for some targets, each under the targets it is for, with `objects` and `supportedFormFactors`. `properties`: the properties a configuration declares, each with `targets`, `type`, `label`, `default`, `required` and `description`. `imports`: the modules its JavaScript imports. `components`: the tags with a hyphen in its templates |
| `AuraDefinitionBundle`     | `description`, `apiVersion`, `type`, `packageVersions`, and of the first tag of its markup `element`, the name of the tag, such as `aura:component`, `aura:event` or `aura:tokens`, `controller`, `extends`, `implements` as a list, `access`, and `inTag`. `design`: what its design file says beside its attributes, or `null` where it has none | `auraAttributes`, `auraMethods` with their `parameters`, `handlers`, `registeredEvents`, `dependencies` and `auraImports`, as its markup declares them. `tokens` of a bundle of tokens. `designAttributes` of its design file. `components`: the tags of another namespace than `aura` in its markup                                                                                      |
| `ApexPage`                 | `label`, `description`, `apiVersion`, `availableInTouch`, `confirmationTokenRequired`, `packageVersions`, and of its first tag `element`, `standardController`, `controller`, `extensions` as a list, and `inTag`                                                                                                                                  | `components`: the tags of another namespace than `apex` in its markup                                                                                                                                                                                                                                                                                                                     |
| `ApexComponent`            | `label`, `description`, `apiVersion`, `packageVersions`, and of its first tag `element`, `controller`, `extensions` as a list, `access`, and `inTag`                                                                                                                                                                                               | `apexAttributes`, as its markup declares them, and `components`, as for a page                                                                                                                                                                                                                                                                                                            |

- What stands in another file than that of the metadata has no `line`, which is a line of that file. It says its `file`
  and its `fileLine`, and the text shows both as `invoiceSummary.js:3`, with the path from the folder of the component
  on: `tools/sums.js:3` for a file in a folder of it.
- An entry that a tag declares has every attribute of its tag but the one it is named by, with the value the markup
  writes, so `required` of an attribute of an Aura component is the text `true`, and a value can be an expression such
  as `{!c.init}`. `required` of a property of a Lightning web component is a flag. The tags are:

  | Section            | Tag                  | Named by                                                        | Attributes with a column in the text                                              |
  | ------------------ | -------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------- |
  | `auraAttributes`   | `aura:attribute`     | `name`                                                          | `type`, `default`, `required`, `access`, `description`                            |
  | `auraMethods`      | `aura:method`        | `name`                                                          | `action`, `access`, `description`, and `parameters`: the attributes its tag holds |
  | `handlers`         | `aura:handler`       | `name`, or `event` for a handler of an event of the application | `event`, `value`, `action`                                                        |
  | `registeredEvents` | `aura:registerEvent` | `name`                                                          | `type`                                                                            |
  | `dependencies`     | `aura:dependency`    | `resource`                                                      | `type`                                                                            |
  | `auraImports`      | `aura:import`        | `library`, or `name` for the tokens a bundle of tokens imports  | `property`                                                                        |
  | `tokens`           | `aura:token`         | `name`                                                          | `value`                                                                           |
  | `designAttributes` | `design:attribute`   | `name`                                                          | `label`, `datasource`, `default`, `description`                                   |
  | `apexAttributes`   | `apex:attribute`     | `name`                                                          | `type`, `default`, `required`, `access`, `description`                            |

- The names of tags and of their attributes are compared without case, as markup does. An attribute that an answer has
  by a name of its own, as those of the first tag and of the table above, and `phase` of a handler, `min`, `max`,
  `placeholder` and `required` of a design attribute and `assignTo` and `encode` of an attribute of a Visualforce
  component, has that name however the markup writes its letters. Any other has the name the markup writes. Of two
  attributes of one name in a tag, the first counts. A tag that the markup writes in more than one way, such as
  `c:stallRow` and `C:StallRow`, is one entry of `components`, under the name of the first.
- `inTag` is what the first tag says beside the attributes named before it. `design` of an Aura component has the
  `element` and the `inTag` of the first tag of its design file, the `objects` the file names with `sfdc:object` and the
  `supportedFormFactors`, by their `type`. An object is the text behind its tag, without a comment in it and with what a
  section of character data (`CDATA`) holds, and an entry that names nothing, a tag that holds no text there or a form
  factor without a `type`, is an empty text.
- What a component is, which its first tag says, is read in the file of markup of its own name, the one its file of
  metadata is named after, and its design in the design file of that name. The names of the files are compared without
  case. Of two that differ only in case, the one written exactly as the file of metadata is named is read. Another file
  of markup in the folder of an Aura component adds what it declares to the sections, each entry with its `file`, and
  nothing else. A component whose folder holds no markup of its name has `null` for what a first tag says, as one
  without markup.
- A parameter of a method of an Aura component is an `aura:attribute` in the tag of the method. Any other tag of the
  table that stands there declares what it declares anywhere.
- `targets` and `capabilities` of a Lightning web component are read where their element holds nothing but the entries
  of the list. Where it holds more, or its tag says something, the list is empty and the element is among the `elements`
  as the file writes it.
- An entry of `components` stands once for a file, with the line of the first such tag and how often the file holds it
  (`times`). In a template of a Lightning web component it is a tag with a hyphen, also one of Salesforce such as
  `lightning-card`, but the few elements of SVG and MathML whose names have one.
- A name is shown as the file writes it, also a module whose name the code writes with an escape, such as `\u0063`, and
  nothing is resolved: which class a controller is, which method an import names and which component a tag is says
  `orglens impact --outgoing`.
- No expression and no code is read. The public properties and methods of a Lightning web component, which its
  JavaScript declares with `@api`, are not listed, and neither is what an expression of markup names. The files of a
  Lightning web component below a folder `__tests__` of its own are not read.
- A file whose whole content is `(hidden)`, as Salesforce hands out the files of a managed package, gives `notShown`
  with the reason `code-hidden`. A file that a reader does not read to its end, a module the code imports while it runs
  and an import of a form that is not known give the reason `not-read`, with the file and the line of the first. A
  component of which one file is hidden and another is not read to its end has the reason `code-hidden`, and its
  message says both. What was read before is shown. That holds for the file of metadata too: where it is hidden or
  cannot be read, the attributes it gives are `null` or empty, `line` is `null`, and what the other files say is shown.

**A component of any other type** has no attributes and no sections, and is shown by the elements of its file: each with
its name, its line and its text, or with the elements it holds. What the tag of an element says by an attribute stands
first among what the element holds, under the name of the attribute, and the text of an element whose tag has attributes
under the name `(text)`. The type of a value, `xsi:type`, is such an attribute. A namespace is none, and neither is
`xsi:nil`, which says by `true` or `1` that an element has no value: its value is `null`. An element that says so and
holds a text or elements all the same says two things that do not go together: both are shown, `xsi:nil` as what its tag
says and what it holds as for any element, and a fact of that form is not understood. So is an `xsi:nil` that says
neither that nor, by `false` or `0`, that the element has a value. A text is nothing only where it holds the white space
of XML alone, a space, a tab or a line end: a no-break space is a text. What has files of its own is not in the answer,
and the answer does not name it. A component that stands in the file of another, such as an assignment rule, is shown by
its own part of that file. Of a static resource, a document and the like, the other files are named, and what they hold
is not shown.

What the answer says it does not show, with `complete` false and the exit code `5`:

| `notShown.reason`  | Situation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `not-held`         | No file of the snapshot defines the component: the snapshot knows its name from what refers to it, such as a standard object in a repository, or from what it contains. Of an object and a field, what else is known is shown.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `code-hidden`      | Salesforce hides the content of a file, which then holds `(hidden)` and nothing else: the code of a class or a trigger of a managed package, a file of a component that is written in markup and code, the body of a Visualforce email template, or the file of metadata of a component of any type. The message names the first such file, and says so where another file of the component is not read to its end. What the other files say is shown of a class, a trigger and a component that is written in markup and code, and so is what the file of metadata of an email template says whose body is hidden. An object and a field keep their attributes, without the values a file gives: an object says its `kind` where its name tells it and lists the parts that have files of their own, and a field says `unread-file` in `from`, with what the description of its object says of it. Any other component whose file of metadata is hidden, also another part of an object, has no attributes and no sections, and no other file of it is read, so not the body of an email template either. |
| `code-missing`     | The snapshot holds the file of metadata of a class or a trigger and none with its code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `content-hidden`   | The file of a flow holds no element and no status, as Salesforce hands out a flow of a managed package that does not show its content. What it says is shown.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `not-read`         | The file cannot be read. The message says where the reader stopped, and names the file where it is no XML. Of an object and of the workflow rules of one, a part whose file cannot be read: the message names the first five. Of a component that is written in markup and code, a file that is not read to its end or is no text, a module that its code imports while it runs and an import of a form that is not known: the message names the file and the line of the first, and says how many more there are.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `not-found`        | The file that should hold the component does not hold it under its name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `values-not-known` | The field is a picklist, and its values are in a global value set that the snapshot does not hold or that cannot be read, or its file does not say where they are.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

`complete` is also false where a repository defines the component once more, or for an object a part of it: in another
folder, in the file of its object beside a file of its own, or, for a part of an object, twice in the file of the
object. OrgLens reads one definition, of two folders the one whose path sorts first (decision record
[0214](adr/0214-a-component-in-two-folders-is-read-from-one.md)), and `otherDefinitions` names the files of the others,
which are not shown. What the file of an object says of a part that was read in another place is an element of the
answer about the object. A label that the file of the custom labels holds twice is not noticed: the answer about the
file lists both entries, the answer about the label shows the first, and `complete` stays true
([issue 334](https://github.com/taouani/sf-orglens/issues/334)).

A name that no component has is the error `COMPONENT_NOT_FOUND`. Where the org lists a component of the name that
Salesforce did not hand out, or that came back under another name, the message says so, and `details.listed` has the
`type`, the `name` and `cameBackAs` of each.

A value whose name says that it is a password, a secret or a token is shown as `[REDACTED]`, unless it is a number,
`true` or `false`. The name is that of its element, such as `consumerSecret`, or one that stands beside it: the field of
a record of a custom metadata type, of a field update and of a quick action, the name of a variable, a constant and an
input in a flow, what an assignment, a condition, a filter, a transform or a rule of a screen of a flow names, the name
of a parameter of a named credential, and the name of a field with a default value. It is a help and no protection. A
secret under another name is shown, and so are formulas, of fields, rules, flows and field updates, the text templates
and the texts of screens of a flow, and custom labels, so read an answer before you pass it on. What an element with
such a name holds is masked whole: its text, what its tag says by an attribute, but the type of a value (`xsi:type`),
and the texts of the elements in it. In markup, the value of an attribute of a tag is masked where the name of the
attribute says so, and so are the `default` of an attribute or a property and the `value` of a token that are declared
under such a name.

### Comparison

`orglens compare <first> [second]` holds a snapshot of one source against a snapshot of another, or of the same
source: an org and its repository, a sandbox and its org, two orgs, two commits of a repository. It says which
components the second adds, removes and changes (decision records
[0103](adr/0103-a-comparison-compares-what-a-file-means.md), [0114](adr/0114-the-comparison-of-two-snapshots.md) and
[0115](adr/0115-the-command-that-compares-two-snapshots.md), with the changes of
[0117](adr/0117-what-run-40-changes-in-the-comparison.md) and [0118](adr/0118-a-repository-read-at-another-commit.md)).

```
$ orglens compare repo@1 repo
Snapshot #2 of "repo" held against snapshot #1 of "repo".
Both snapshots are complete.
What the analyses found is compared too: both snapshots were analysed by one version of OrgLens.

2 changed, 1 added, 1 removed, 159 the same.
Added: only in snapshot #2 of "repo". Removed: only in snapshot #1 of "repo".

TYPE                      SAME  CHANGED  ADDED  REMOVED
ApexClass                 31    1        0      0
…
CustomField               57    1        1      1
…

Changed:
ApexClass:invoiceservice (InvoiceService)
  file force-app/main/default/classes/InvoiceService.cls
    the whole file: the text differs from line 9
  reference only in #1: ApexClass:invoiceservice#method:openinvoices(id) reads CustomField:invoice__c.amount__c
  reference only in #2: ApexClass:invoiceservice#method:openinvoices(id) reads CustomField:invoice__c.late_fee__c
CustomField:invoice__c.amount__c (Invoice__c.Amount__c)
  file force-app/main/default/objects/Invoice__c/fields/Amount__c.field-meta.xml
    inlineHelpText: only #2 has it: "The amount." (may be a default)
    label: "Amount" -> "Total amount"
    and 1 difference that the table of defaults explains: what Salesforce writes where a file gives nothing

Added, only in snapshot #2 of "repo":
  CustomField (1): Invoice__c.Discount__c

Removed, only in snapshot #1 of "repo":
  CustomField (1): Invoice__c.Unused_Field__c
```

The example is shortened: the command prints a line for every type.

**The sides.** A side is the name of a source, or the name, `@` and the number of one of its snapshots (`prod@12`).
Without a number it is the latest snapshot of the source that ended as complete or partial. The second side is held
against the first: a component is `added` where only the second defines it, and `removed` where only the first does.
A side named alone is the second side, and is held against the latest snapshot of the org or sandbox the repository
`tracks`, or of the org the sandbox is a sandbox of: `orglens compare repo` shows what a deploy of the repository
would change in its org. An org named alone, a repository that tracks nothing and a sandbox without `sandbox_of` are
refused with `USAGE`. Two snapshots of one sandbox can be of two orgs, one before a refresh of the sandbox and one
after it (see [the snapshot of a sandbox](#a-source-of-the-kind-org-or-sandbox)): they are compared as any two
snapshots are, and a line below the first says that they are of two orgs.

**What is compared.** Components are joined by their key, which holds neither the org nor the source. A component is
what the source resolves its files into, such as a class with its two files, a field, or a label inside the file of
the labels, with what the analysis found below it, such as the members of a class. A component that one side defines
and the other does not is added or removed: also a standard object of which one side holds only fields. A standard
object that neither defines, of which only one side holds fields, is no component of the comparison: its fields are
added or removed. A component that both define is changed where:

- a file differs in what it means, and no line of the table of defaults explains the difference. A file of metadata is
  compared as XML: entities, comments, white space around a text and the order of elements of different names mean
  nothing, and a list whose order Salesforce does not keep is compared as a set. A formula, such as that of a field, a
  validation rule, a workflow rule, a field update or a flow, is compared by its tokens: comments, white space and the
  case of names mean nothing, and in a flow braces that hold a formula of names, `{!$Record.A__c - $Record.B__c}`, are
  brackets around it. Apex, JavaScript, markup and styles are compared as text, without the line ends at the
  end. Any other file is compared by its bytes. Where both files have the same content, neither is read;
- a file is on one side only;
- a part inside its file, such as a label of the file of the labels or a rule of a file of workflow rules, is added,
  removed or changed: the file of the labels changes with each label. An added part counts where the second side holds
  it inside a file of the component, a removed one where the first does, and a changed one where both do and its entry
  differs. A part that the other side may lack only because it did not read it does not count, and neither does one
  that differs only by what an analysis holds of it;
- the analysis holds a part, such as a method, on one side only.

Where the analyses are compared, a changed class, trigger or flow also says which of its parts differ (decision record
[0119](adr/0119-the-members-and-elements-a-change-touches.md)). A member or an inner class differs where its own lines
do. An element of a flow differs where a difference of the file that the table does not explain is inside its entry. A
part that only one analysis holds is added or removed, and the members of an inner class that is added or removed come
and go with it and are not listed apart. The component says whether it also differs outside its parts: a class or a
trigger in its lines outside every member or in the file of its metadata, a flow outside every element, a file of labels
or of workflow rules outside the entries of its parts. The lines a class holds of its own are those outside every member
and inner class, without the white space at the ends of what stands between two of them, so a member that comes, goes or
moves with its blank lines leaves them as they are, but for the first member a class gets and the last it loses: the
lines of a class without members are all of it, so such a class differs itself. A comment between two methods is a line
of the class. A class that does not parse on one side has no members there, so each of its members counts as added or
removed. The analysis of that side then has the error `APEX_MALFORMED`, and the comparison says that it is not
complete.

Else it is the same. An element that holds what Salesforce writes into a file where the file gives nothing, such as
`trackTrending` of a field, is explained by a line of the table of defaults of OrgLens, and is no difference: a
component that differs only by such elements is the same, and the line below the totals counts it. So is an element
that Salesforce works out itself, whatever its value, where the component is so on each side that holds the element:
the place of an element of a flow that is laid out automatically, and the precision of a field with a formula. An
entry of a list of permissions of a profile, a permission set or a muting permission set that gives nothing, where
every flag is `false`, means the same as no entry. An entry that only a snapshot of an org or a sandbox has, and that
names a component the other side does not define, is explained too: a profile retrieved from an org holds an entry for
each component of the retrieve, and the other side cannot say anything of a component it does not hold. Such an entry
may give access, and the JSON says which line explained it. An entry that only a repository has is a difference: a
repository holds it because it means it, as the grant of a component it adds. A difference that no line explains,
where only one side has the element, is marked `(may be a default)`: the table may not know that element yet.

The analysis found a reference on one side only where its two ends, its kind or its `op` differ, not its place or its
confidence. A reference whose target was not found is held by the key its name would have, and a call of a method or a
constructor that a class does not declare by the key of the class, the method or `new`, and the number of arguments,
as `ApexClass:pebble wobble/0` (decision record 0152). Such a reference does not make a component changed: the same
files mean the same, and a reference can differ where what it names differs, as where a commit deletes a field that a
class names. A component that is the same and holds such references is listed with them, and the line below the totals
counts it.

What the analyses found is compared only where both snapshots were analysed by one version of OrgLens. Where a
snapshot is not analysed, or two versions analysed them, which may find other references in the same files, only the
files are compared, and a line at the top says so and how to analyse a snapshot again. The same holds for two snapshots of
one repository with [`org_definitions`](configuration.md#definitions-of-the-org) whose analyses looked up missing
definitions in other snapshots of the org, or one of them in none: a reference on one side only would say nothing about
the files then. Two different sources are compared, and the text says which definitions each has (decision record
[0254](adr/0254-a-repository-looks-up-missing-definitions-in-its-org.md)).

**A translation.** As far as is known, an org hands out a translation with only the entries of what else its retrieve
asks for: run 45 of "Live org" showed the translations of a language (`Translations`) and of an object
(`CustomObjectTranslation`) differ between two snapshots of the test org whose chunks differed, and the translations of
a field and of a set of values are counted with them by their kind. A snapshot of an org asks for its components in
chunks, and holds such a file as its chunk gave it. A snapshot of an org can then hold a translation otherwise than
another snapshot, or than a repository, for its chunks alone (decision record
[0154](adr/0154-a-translation-differs-with-its-chunk.md)). Where a side is a snapshot of an org or a sandbox, a line
after the table counts the components of these types that differ, and says that such a difference may be none: a
component counts where it is changed, and a translation of a field, which the org does not list and hands out inside
that of its object, also where it is added or removed. Between two repositories the line is not there: a repository
holds what its files hold. Since decision record
[0161](adr/0161-a-translation-is-retrieved-again-with-what-it-translates.md) a snapshot of an org retrieves every
translation again with what it translates, and the line counts only the types of which a side may hold a translation
as its chunk gave it: every type for a snapshot of an org that holds a translation and was taken with an earlier
version, or has no note `ACCESS_RETRIEVED`, and the types the warning `TRANSLATIONS_INCOMPLETE` names, with the
translation of a field where it names that of an object. Between two snapshots that retrieved each translation
again, a translation that differs is a difference of the org. The analysis reads no translation, so no impact answer
depends on one.

**What one side did not read.** A component that one side defines and the other may lack only because it did not
read it is not compared, and is listed apart, by type, as not read. The reason is the first of these that holds for
the component or for the component it is part of:

- `notRetrieved`: the org of the other side listed it and did not hand it out, such as a component of a managed
  package. It is found under the name the org listed and under the names it comes back with: a document without the
  ending of its file, something of person accounts under `PersonAccount`, a component of a package without its prefix,
  and a report, a dashboard, an email template or a folder of them under a path that ends with the listed name. The
  file of custom labels of an org that lists no label is not counted: it holds nothing;
- `typeNotRead`: the other side did not list or read its type, because the org refused to list it, the configuration
  leaves it out or Salesforce never lists it;
- `readErrors`: the other side has errors of its reading that name its type, such as a file of the type that could not
  be read as metadata, or that name no type, such as a folder of a repository that could not be read. An error of the
  second kind sets apart every component this side holds alone. An error whose cost what the org listed tells, a type
  it did not list or components it did not hand out, also those of a retrieve that failed, counts only as above.

**Access gained and lost.** With `--access`, the command also says what access the second side gives and the first
does not, and the other way round (decision record [0132](adr/0132-access-gained-and-lost.md)). For each profile,
permission set and muting permission set, it lists the grants that differ, by component: a grant that one side has
and the other lacks, with what it gives, and a grant both have that gives more or less on one side, with what it gains
and loses, as `read`, `edit` or `view-all-fields`, or the one access there is of a class, a page, a flow or a custom
permission. It lists the user permissions one side turns on and the other not, such as `ViewAllData`, and for each
permission set group the permission sets and muting permission sets one side holds in it and the other not. Of a muting
permission set, a gain is what it takes away more from the sets of its groups. A holder or a group that only one side
holds is listed with what it grants or holds, less what is no difference. Two entries of one component give what both
give, and an entry that lists what it gives gives the one access there is as well. A group does not hold a set its side
does not define, as a grant of such a component gives nothing. A grant is a reference `grants` of the analysis, so the access is compared only
where the analyses are, and the text says where it is not. A grant of a component the side does not hold gives nothing:
a profile that names a class the second side deletes loses the grant, and the component is marked `(removed)`.

No user is named, and no number of users is given: which users hold a profile or a permission set is kept in records
of the org, which OrgLens does not read. A grant that only a snapshot of an org or a sandbox has, of a component that a
repository on the other side does not define, is no difference, as an entry of it is none in the files: an org writes
an entry for each component it was read with. Between two orgs or sandboxes, such a grant goes or comes with its
component, and is listed. A grant that only a repository has is a difference. A grant, a holder or a group that one side
may lack only because it did not read it, as above, is no difference either. Both are counted, and a set that a group
holds on one side only is held to the same rules. Where the reading of a side
has `ACCESS_INCOMPLETE` or `FLOW_ACCESS_UNKNOWN`, its profiles and permission sets may hold less than the org gives,
and the access is not complete. The exit code does not change with `--access`.

```
$ orglens compare repo@1 repo --access
…
Access of snapshot #2 of "repo" held against snapshot #1 of "repo": 3 profiles, permission sets and muting permission sets gain or lose access, and 1 permission set group holds other sets. No user is named: which users hold a profile or a permission set is kept in records of the org, which OrgLens does not read.
GAINS is what snapshot #2 of "repo" gives and snapshot #1 of "repo" does not, and LOSES the other way round. Of a muting permission set, it is what it takes away from the permission sets of its groups.
TYPE                 NAME               COMPONENT                           GAINS        LOSES
Profile              Billing_Clerk      CustomField:invoice__c.amount__c    -            edit
Profile              Billing_Clerk      user permissions                    ViewAllData  -
PermissionSet        Invoice_Viewer     CustomField:invoice__c.due_date__c  read         -
MutingPermissionSet  Invoice_No_Create  CustomObject:invoice__c             delete       -

A permission set gives what it grants to the users of each group that holds it, less what the muting permission sets of the group take away:
GROUP         HOLDS  NO LONGER HOLDS
Billing_Team  -      Invoice_Viewer
```

The text lists at most 50 rows of grants and user permissions and at most 50 groups, and the JSON all of them.

**What the text holds.** The table counts the components of each type: the same, changed, added, removed, and with a
column `NOT READ` where one is. A line after it counts the translations that differ, where a side is of an org. Each changed
component follows with its files: at most 10 differences of each file that the table does not explain, each with its
element and both values, cut after 60 characters, a file of text by the first line that differs, and a count of the
differences the table explains, by kind. Then the parts that differ or that one side holds, the references, and the
parts the analysis holds on one side only that are not among those, at most 10 of each. A component that differs only in
its parts says so after its name (`: only its parts differ`). The components that are the same and hold references on
one side only follow, at most 20, each with at most 10 of them. The added, removed and not read components are named by
type, at most 20 of each type. `--json` holds everything.

**The JSON output** (`data`):

| Field               | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `first`             | The snapshot that is held against: `id`, `source`, `kind`, `status`, `finishedAt`, `orgId` (the id of the org it was read from, or `null` for a Git source), `commit`, `analysedBy` (the version of OrgLens that analysed it, or `null`), `definitionsFrom` (the snapshot of the org that the analysis of a repository looked up missing definitions in: `source`, `snapshot` and `finishedAt`, or `null`), `readErrors` (errors of its reading that name no type), `readErrorTypes` (the types the other errors of its reading name, sorted), `analysisErrors` (errors of its analysis, but for `REFERENCE_MISSED`), `filesNotPlaced` (files that belong to no component as OrgLens places them now, or that the Salesforce library cannot read, which are not compared) and `componentsNotPlaced` (components whose files or parts the library cannot read). |
| `second`            | The snapshot that is held against the first, in the same form.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `analysis`          | `compared`: what the analyses found is compared too. `notAnalysed`: a snapshot is not analysed, and only the files are compared. `otherEngines`: two versions of OrgLens analysed them, and only the files are compared. `otherOrgDefinitions`: they are of one repository with `org_definitions`, whose analyses used other snapshots of the org, or one of them none, and only the files are compared.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `complete`          | `false` where something may be missing that the comparison does not show: a snapshot is partial, files or components of a snapshot cannot be placed, or, where the analyses are compared, an analysis had errors. A pair of the Dependency API that the analysis lacks (`REFERENCE_MISSED`) does not count: the same files on the other side lack it too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `types`             | Per type, sorted: `same`, `sameButForDefaults` (of the same, those with a file that differs only where the table explains it), `sameButForReferences` (of the same, those with references that the analysis found on one side only), `changed`, `added`, `removed`, `notRead`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `components`        | Sorted by key: every component that is not the same, and every one that is the same but for what the table explains or for references found on one side only. Each has `key`, `type`, `fullName`, `change`, `files`, `references`, `analysed`, `parts`, `itself` and `mayBeDefault`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `notRead`           | Sorted by key: `key`, `type`, `fullName`, `heldBy` (`first` or `second`: the side that holds it) and `reason`: `notRetrieved`, `typeNotRead` or `readErrors`, as above.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `notCompared`       | The components a source resolves whose name no key can hold: `side`, `type` and `fullName`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `retrieveDependent` | Where a side is a snapshot of an org or a sandbox: each type of translation of which components differ, with how many (`type`, `components`), sorted by type: changed ones, and of a translation of a field also added and removed ones. Such a difference may come from the chunks alone, as above. Empty between two repositories, and counts only the types of which a side may hold a translation as its chunk gave it (decision record 0161).                                                                                                                                                                                                                                                                                                                                                                                                             |
| `access`            | With `--access`, the access the second side gives and the first does not, and the other way round, as below. `null` without it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

`access`:

- `holders`: each profile, permission set and muting permission set whose access differs, or that one side holds
  alone, profiles first, then permission sets and muting permission sets, each sorted by key. Each has `key`, `type`,
  `name`, `change` (`added`: only the second side holds it, `removed`: only the first, `changed`: both), `grants` and
  `userPermissions` (`gained` and `lost`, in the order of the file; of a muting permission set, those it takes away).
- A grant of `grants`, sorted by the key of its component, has `key` and `type` of the component, `change` (`added`:
  only the second side grants it, `removed`: only the first, `changed`: both, with other access), `gained` (what the
  grant of the second side gives and that of the first not, or `null` for the one access there is of a grant that only
  the second has) and `lost` (the other way round), and `component`: `removed` where the first side defines the
  component and the second not, `added` the other way round, `null` otherwise.
- `groups`: each permission set group whose sets differ, or that one side holds alone, sorted by key, with `key`,
  `name`, `change`, `gained` and `lost`: the sets one side holds in it and the other not, each with `key` and `name`.
- `outside`: the grants that only a snapshot of an org or a sandbox has, of a component the other side does not define.
  `notRead`: the grants and the holders one side may lack only because it did not read them. Neither is listed.
- `compared`: false where the analyses are not compared, and then nothing is listed. `warnings`: `side` and `code` of
  each `ACCESS_INCOMPLETE` and `FLOW_ACCESS_UNKNOWN` of the reading of a side. `complete`: true where the access is
  compared and there is no such warning.

A component of `components`:

- `change` is `added`, `removed`, `changed`, or `same` for one that differs only where the table explains it, or by
  references found on one side only.
- `files` lists the files that differ and those one side holds alone: `first` and `second` are the paths on each side,
  `null` on the side that does not hold the file, and `differences` lists where the two differ, empty for a file on
  one side only. A part inside the file of another, such as a label, has the differences of its own entry of that
  file. An added or removed component has no files.
- A difference has `type` (the type of the component the element is of), `at` (the elements from the root of the
  file down, joined by `/`, with the name or the place of an entry of a list in brackets, such as
  `fields[Amount__c]/label`, and empty for the whole file), `element` (`at` without the brackets), `change`
  (`added` where only the second file has the element, `removed` where only the first has it, `changed`, or `order`
  for the same entries of a list in another order), `first` and `second` (the values: the text of an element, the
  element as XML, or the whole text of a file of text, and `null` where a side has none, the file is neither XML
  nor text, or the change is `order`), `explained` (the line of the table that explains it: `kind`, `element`,
  `source`, the note of the test org that names the element, and `confirmedBy`, the run of the test org that showed
  the value, or `null`; `null` where no line does) and `mayBeDefault`. `kind` is `default` for what Salesforce writes
  where a file gives nothing, `anyValue` for any value of what Salesforce works out itself, `nothing` for an entry of
  permissions that gives nothing, and `outside` for an entry of permissions of an org for a component the other side
  does not define, which may give access. An entry of a list that names its entries, such as an entry of permissions,
  has its name in `at` also where a line explains it (`classAccesses[InvoiceService]`).
- `references` lists the references found on one side only: `side`, `from`, `to`, `kind` and `op`. They do not make
  the component changed.
- `analysed` lists the parts, or the component itself, that the analysis of one side holds and that of the other not:
  `side` and `key`.
- `parts` lists the parts that are added, removed or changed, sorted by key: `key` and `change` (`added`, `removed` or
  `changed`). A part inside its files, such as a label, makes the component changed, and is in `components` too. A part
  that the other side may lack only because it did not read it is not there. A member or an inner class of a class or a
  trigger, and an element of a flow, is there where it differs as said above, only where the analyses are compared. An
  added or removed component has none.
- `itself` is `true` where the component differs outside the parts it lists, as said above, for an added or removed
  component, and for a changed one none of whose parts differs. It is `false` for one that is the same.
- `mayBeDefault` is `true` for a changed component whose every difference may be a default the table does not know.

**The exit code** is `0` whether or not the two snapshots differ, and `5` where the comparison is not complete
(`data.complete` is `false`). The second line says why.

What is not done, and what a user should know:

- A comparison of more than two snapshots, and of a history over time, is not built.
- A member of a snapshot analysed before schema version 17 of the database counts as changed where its version
  differs, until an analysis holds it again (`orglens analyse`): the hash of its own lines was not kept.
- A project in the format of the Metadata API (`.object` files) pairs its files with those of the source format, but
  its fields and other parts inside the file of an object are not compared one by one: each field of the other side is
  added or removed (decision record [0114](adr/0114-the-comparison-of-two-snapshots.md)).
- An org holds many more components than its repository, such as its standard objects and its profiles: they are
  removed in a comparison of the repository with the org, and named 20 per type in the text.
- The JSON of two snapshots whose classes differ much is large: it holds both texts of each class.
- Not verified: no snapshot of a real org but the test org was compared by the command. The comparison is checked on
  the fixture project and on snapshots of an org written for the tests. The step "read" of "Live org" holds the test
  org against a snapshot of the fixture project with this comparison, and names the components of the project that
  differ. Run 40 did so first, and the changes of record 0117 come from it; run 41 showed them, and with them one
  component of the project that still differed, a profile with user permissions its file did not give. Once the
  fixture profile held them, run 42 found every component of the project the same, but for the user of the outbound
  message.

### Logins

OrgLens never asks for a password and stores no credential. For an org or a sandbox it uses a login that exists
already, found in this order:

1. **A private key in the environment**, for a job that runs without a person. The variables carry the name of
   the source in upper case, with `_` for `-`. For a source `prod`: `ORGLENS_JWT_PROD_USERNAME`,
   `ORGLENS_JWT_PROD_CLIENT_ID`, and the key in `ORGLENS_JWT_PROD_KEY` or the path of its file in
   `ORGLENS_JWT_PROD_KEY_FILE`. [configuration.md](configuration.md#environment-variables) describes them. As soon
   as one of them is set, the source is logged in with the key. Half a set is an error and never a reason to use
   the login of whoever runs the job. Neither is a key whose user also has a Salesforce CLI login on the machine:
   that is refused (`JWT_USER_HAS_LOGIN`), because the Salesforce library would mix the two.
2. **The Salesforce CLI login that is linked to the source**: `orglens source link prod my-alias`. The login is
   named by its alias or its user name, as `sf org list` shows it. The choice is personal and goes into
   `.orglens/local.toml`. The login itself stays with the Salesforce CLI.
3. **The one Salesforce CLI login of the declared org**: a source that declares its `org_id` needs no link when
   exactly one login on this machine belongs to that org.

The Salesforce CLI does not have to be installed for a login with a key. For the other two, a person has logged in
with it before (`sf org login web`). OrgLens does not start the `sf` program.

`orglens source link <name> <login>` checks that the login exists and that it belongs to the org the source
declares, and connects to nothing. `orglens source check <name>` logs in, asks the org which org it is, and
reports the route (`login.via`: `jwt-env`, `linked` or `org-id`), the id of the org and the API version OrgLens
uses, which is the newest the org offers. For a login with a key, the user name and the address of the org are
`null` in the output and absent from the text: they come from secrets, and the output of a job is read by others.

- A login that belongs to another org than the `org_id` of the source is refused with `ORG_MISMATCH`, by `link`
  from what the Salesforce CLI knows and by `check` from what the org itself says. A source without `org_id`
  accepts any login, and both commands say which `org_id` to add.
- `source check` ends with the exit code `4` when no login is found, the login no longer works, or the org does
  not answer (`LOGIN_FAILED`, with the cause in `details.reason`), and for `ORG_MISMATCH`.
- The requests OrgLens makes itself give up when no answer starts within 30 seconds: the login with a key, the
  list of API versions, and the question who is logged in. The requests the Salesforce library makes while it
  renews a session have the library's own limit, which is far longer. They go to the address that has just
  answered the list of versions.
- A Salesforce CLI login whose session has expired is renewed by the Salesforce library, which writes the new
  session into the login file of the Salesforce CLI, as the CLI itself does. While it does, the library asks the
  org three things of its own: whether it is a Dev Hub, which API versions it has, and its name and kind.
  [Record 0031](adr/0031-logins-and-the-home-folder.md) lists every file that is read or written.
- For a source of the kind `git`, `source check` reads everything a snapshot would read and stores nothing. It
  reports the commit, the number of components and files, and the issues, and ends with `5` if a snapshot taken
  now would be partial.

### Global options

| Option                 | Meaning                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `--json`               | Write the result as one line of JSON. Allowed anywhere on the command line before `--`.   |
| `--workspace <folder>` | The workspace folder. Without it, the workspace is found from the current folder upwards. |
| `-h`, `--help`         | Show help and exit with `0`. Help is always text, also with `--json`.                     |
| `-V`, `--version`      | Print the version line and exit with `0`. Always text.                                    |

`orglens` without any argument shows the help and exits with `0`.

## Text output

Without `--json`, the result of a command goes to the standard output and is written for people. Its wording and
layout are **not** a contract and change without notice. Do not parse it: use `--json`.

A failure goes to the standard error stream:

```
error: No source named "nope" is declared.
hint: Declared sources: prod, repo.
```

A configuration with several problems prints the first after `error:` and the others below it, one per line.

Names and messages can come from files. Before a line is printed, every control character other than the tab,
line feeds included, and
every character that reorders text, is replaced by `�` (U+FFFD), so that the content of a file cannot hide or
rewrite the lines around it.

## JSON output

With `--json`, a command writes exactly one line to the standard output and nothing to the standard error stream.
The line is one JSON object, the envelope, followed by a line feed. This holds for a success, for a failure and
for a command line that cannot be understood.

One thing OrgLens does not control: Node.js prints the warnings of a library to the standard error stream. The
Salesforce libraries warn about a variable they no longer like, such as `SFDX_USE_GENERIC_UNIX_KEYCHAIN`, and
about an address that starts with `http://`. Read the result from the standard output only.

```json
{
  "schemaVersion": 1,
  "command": "source remove",
  "ok": false,
  "data": null,
  "warnings": [],
  "error": {
    "code": "SOURCE_NOT_FOUND",
    "message": "No source named \"nope\" is declared.",
    "hint": "Declared sources: prod, repo.",
    "details": {}
  }
}
```

| Field           | Type           | Meaning                                                                                                                     |
| --------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion` | number         | The version of the envelope. `1` today.                                                                                     |
| `command`       | string or null | The command that ran, such as `"status"` or `"source add"`. `null` when the command line was rejected before a command ran. |
| `ok`            | boolean        | `true` if the command ran and has a result. `false` if it failed.                                                           |
| `data`          | object or null | The result of the command. `null` exactly when `ok` is `false`.                                                             |
| `warnings`      | array          | Things the user should know that did not stop the command: objects with `code` and `message`. No command produces one yet.  |
| `error`         | object or null | The failure. `null` exactly when `ok` is `true`.                                                                            |

The error object:

| Field     | Type           | Meaning                                                                                         |
| --------- | -------------- | ----------------------------------------------------------------------------------------------- |
| `code`    | string         | A stable code from the table below. Branch on this, never on the message.                       |
| `message` | string         | What went wrong, for a person. The wording can change.                                          |
| `hint`    | string or null | What the user can do about it. The wording can change.                                          |
| `details` | object         | Facts about the failure for a program. Empty if there are none. It never contains a credential. |

**`ok` and the exit code are two things.** `ok` says whether the command produced its result. The exit code says
how the run ended for a script. `orglens doctor --json` with a failed check has `ok: true`, because the report is
there, `data.ok: false`, and the exit code `1`.

The output is one line of printable text: line breaks and control characters inside text are escaped by JSON
itself, and the characters U+007F to U+009F, U+2028 and U+2029 are written as `\u` escapes too. Other characters,
including non-Latin letters, are written as they are, in UTF-8.

### The schema

The exact shape of the envelope and of `data` for every command is a JSON Schema (draft 2020-12):
[`packages/cli/schemas/output.schema.json`](../packages/cli/schemas/output.schema.json). It is shipped in the
package and can be loaded as `sf-orglens/schemas/output.schema.json`. The tests validate every output they produce
against it, so the schema and the commands cannot drift apart unnoticed.

The schema is written by hand, not generated from the types. It describes the output of the release it ships
with exactly and allows no other fields.

`data` in short:

| Command             | `data`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init`              | `root` (absolute path), `created` (the files this run created, relative to the workspace), `existing` (true if `orglens.toml` was already there), `migrated` (`from` and `to`, the schema versions of the database before and after, where an older version of OrgLens wrote it and the command brought it up to date, or `null`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `source add`        | `source`: the declaration as it was written.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `source list`       | `sources`: the declarations, in the order of the file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `source remove`     | `removed`: the name of the source.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `source link`       | `source`, `login` (as it was given), `username`, `orgId` (of the login, as the Salesforce CLI knows it, or `null`), `declaredOrgId` (of the source, or `null`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `source check`      | For an org or a sandbox: `source`, `kind`, `login` (`via`, `alias`, `username`), `org` (`id`, `instanceUrl`, `apiVersion`), `declaredOrgId`. For a source of the kind `git`: `source`, `kind`, `complete`, `commit`, `dirs`, `components`, `files`, `bytes`, `issues`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `status`            | `root`, `name`, `configFiles`, `store` (file, driver, `state`, schema version, size, problem), `sources` (declaration, `snapshots`: the number of snapshots that ended as complete or partial, or `null` where the database could not be read, `latestSnapshot`: the latest of them, with `analysis`: `engineVersion` and `analysedAt`, or `null` if it is not analysed, `unfinishedSnapshot`: `id`, `startedAt`, `chunksDone`, `chunks`, or `null`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `snapshot`          | `snapshot` (`id`, `source`, `kind`, `status`, `startedAt`, `finishedAt`, `engineVersion`, `apiVersion`, `commit`, `files`, `bytes`, `refreshedFrom`: the snapshot a snapshot of an org refreshed, or `null`, also where that one was deleted since, `takenOver`: how many listed components it took over from it), `unchanged` (`true` where a repository held what its latest snapshot holds, so that no snapshot was taken and the report is of that one, analysed again, and `false` otherwise and always for an org or a sandbox), `types` (per metadata type: `listed`, `retrieved`, `analysed`, `listing`, `note`: what a person should know about how the type was read, or `null`, `packaged`: how many of the listed components are of a managed package installed in the org), `analysis` (`engineVersion`, `analysedAt`, `components`, `references`, `complete`, `definitionsFrom`: the snapshot of the org that the analysis of a repository looked up missing definitions in, `source`, `snapshot` and `finishedAt`, or `null`, `origins`: per origin `origin`, `components`, `failedFiles`, `references`, `unresolved`, `pathsNotFollowed`, `texts`: for `parser:apex` the names in texts by step, `written`, `metadata` and `built`, and `possible` and `pathsNotFollowed` where a part of a text is not known, and `null` for another origin and for an analysis written by an older version), or `null` for a snapshot that is not analysed, `crossCheck` (how the Dependency API was read, and `comparison`), or `null` for a snapshot the API was not asked for, `descriptions` (how the org described the objects of the snapshot, with `list`, how it listed its objects), or `null` for a snapshot they were not asked for, `outOfReach` (`hiddenCode` and `unknownTypes`: what nobody can make OrgLens read, decision record 0253), `issues` (`stage`, `severity`, `code`, `message`, `component`, `details`): those of the reading first, then those of the analysis. |
| `snapshots list`    | `snapshots`: one object per snapshot, in the order of their numbers, with `id`, `source`, `kind`, `declared` (whether `orglens.toml` still declares the source), `status`, `startedAt`, `finishedAt`, `engineVersion`, `apiVersion`, `orgId`, `commit`, `refreshedFrom`, `latest` (the snapshot a command reads where no number is given) and `analysis` (`engineVersion`, `analysedAt`, `components` and `references`, or `null`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `snapshots delete`  | `deleted`, `snapshots`, `sources`, `database`. The section [Deleting snapshots](#deleting-snapshots) describes them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `snapshots compact` | `sizeBefore` and `sizeAfter`: the size of the database file with its log, in bytes, and `0` for both where the workspace has no database yet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `analyse`           | The same as `snapshot` without `unchanged`, for the snapshot that was analysed again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `impact`            | With `--base` and `--head`: `base`, `head`, `in`, `comparisonComplete`, `definitionsNotFound`, `changes`, `counts`, `notRead`, `notCompared`, `access`, `complete`, `mayMiss`, which the section [The changes between two commits](#the-changes-between-two-commits) describes. Otherwise: `snapshot`, `component`, `sameName`, `overloads`, `parts`, `elementOf`, `direction`, `depth`, `beyondDepth`, `minConfidence`, `limit`, `change`, `verdicts`, `results`, `testClasses`, `packagesLeftOut`, `beyondLimit`, `unresolved`, `newerVersions`, `complete`, `notCovered`, `mayMiss`. The section [Impact](#impact) describes them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `compare`           | `first`, `second`, `analysis`, `complete`, `types`, `components`, `notRead`, `notCompared`, `retrieveDependent`, `access`. The section [Comparison](#comparison) describes them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `access`            | `snapshot`, `component`, `sameName`, `flow`, `grants`, `muted`, `withoutGrantLookedFor`, `withoutGrant`, `code`, `complete`, `notCovered`, `mayMiss`. The section [Access](#access) describes them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `show`              | `snapshot`, `component`, `sameName`, `only`, `shown` (one object per component: `key`, `name`, `file`, `line`, `files`, `notShown`, `attributes`, `sections`, `elements`, `otherDefinitions`), `complete`. The section [What a component holds](#what-a-component-holds) describes them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `list`              | `snapshot`, `type`, `match`, `held`, `coverage`, `complete`, `components` (one object per component: `key`, `type`, `name`, `file`, `test`, `package`). The section [The components of a type](#the-components-of-a-type) describes them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `coverage`          | The same as `snapshot` without `unchanged`, for a snapshot that was taken before.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `doctor`            | `ok`, `engineVersion`, `checks`: one object per check with `id`, `status` (`ok`, `warning`, `failed`, `skipped`), `summary` and `details`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

A source is written with all keys of its kind, and `null` for what is not set. `excludeTypes` of a source of the
kind `org` or `sandbox` is the list of `exclude_types`, sorted, and an empty list when the key is not set. Only
the JSON output shows it: the text of `status` and of `source list` does not. `orgDefinitions` of a source of the kind
`git` is `true` where the file sets `org_definitions = true`, and `false` otherwise. Keys are in camel case (`orgId`,
`sandboxOf`), whereas the configuration file uses snake case (`org_id`, `sandbox_of`). Paths inside the workspace
use forward slashes on every system. `root` is an absolute path in the form of the system.

### What may change, and what may not

Within one `schemaVersion`:

- A field is never removed and never changes its type or meaning.
- An error code is never renamed and never reused for another meaning. An exit code never changes its meaning.
- Fields, commands, error codes, issue codes, checks of `doctor`, values of a `state` or `status` field and values
  of a field named `kind`, `origin`, `resolution`, `via`, `reason`, `listing`, `runs` or `how`, and of `analysis` of a comparison, **can be added**.
  A program that reads the output ignores fields it does not know and handles values it does not know.
- A text written for a person can change its wording: `message` and `hint` of an error, `message` of an issue and
  of a warning, `why` of a result of `impact`, `note` of a type of the coverage, `problem` of the store in `status`
  and `summary` of a check of `doctor`. Branch on the codes, never on a text.
- `details` of an error, of an issue and of a check of `doctor` holds facts for a program. A field of it that this
  page names for that code or check is part of the contract as any other field, and where it holds a message, such as
  `message` and `text` of `diagnostics` of `CONFIG_INVALID`, `said` or `messages`, the wording of the message can
  change. Any other field of it can change or go.

A change that breaks the first two rules raises `schemaVersion` and is announced in the changelog. Until the first
version on npm without a pre-release part, the contract can still change with a pull request that says so
(decision records 0051 and 0053). The pre-releases on npm do not fix it.

## Exit codes

| Code | Name       | Meaning                                                                                    |
| ---- | ---------- | ------------------------------------------------------------------------------------------ |
| `0`  | ok         | The command did what it was asked to do. Help and version end with `0` too.                |
| `1`  | failure    | The command failed, or `doctor` found a check that failed.                                 |
| `2`  | usage      | The command line or the configuration is wrong. Nothing was changed.                       |
| `3`  | gate       | A gate was breached: a result has the verdict `impact --fail-on` names, or a stronger one. |
| `4`  | connection | A login is missing or has expired, or the org cannot be reached.                           |
| `5`  | partial    | The result is there and it is incomplete.                                                  |

`snapshot` ends with `5` when the snapshot it stored is partial or its analysis is incomplete, `analyse` when the
snapshot it analysed is partial or its analysis is incomplete, and `source check` when a snapshot of the folders
would be partial. A snapshot of an org that lacks something of a type outside the logic tier is complete, and
does not end a command with `5`. `impact` ends with `5` when its answer may miss something of a type it covers
(`data.mayMiss`), with `--base` and `--head` also when the comparison of the two commits is not complete, `access` when its answer may miss something of a type it reads (`data.mayMiss`), `show` when something of the component is not shown (`data.complete` is `false`), `list` when the snapshot may hold fewer components of the type than the source has (`data.complete` is `false`), `compare` when the comparison may miss something (`data.complete` is `false`), and `snapshots delete` when the snapshots are deleted and the file of the database could not be made smaller (`data.database.problem`). `source check`, `source link` and `snapshot` of an org end with `4` for a problem with a login.
`impact` ends with `3` where a result has the verdict `--fail-on` names or a stronger one, also where it would end
with `5` otherwise.

## Error codes

| Code                     | Exit | Situation                                                                                                                                                                                                                                                                                                                |
| ------------------------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `USAGE`                  | 2    | The command line cannot be understood: an unknown command or option, a missing argument. Also a file that `--markdown` names and that cannot be written, found before anything is changed.                                                                                                                               |
| `CONFIG_INVALID`         | 2    | A configuration file, or an environment variable that overrides it, has a problem.                                                                                                                                                                                                                                       |
| `CONFIG_NOT_EDITABLE`    | 2    | `orglens.toml` is written in a way OrgLens cannot change safely. Edit it by hand.                                                                                                                                                                                                                                        |
| `WORKSPACE_NOT_FOUND`    | 2    | No workspace: no `orglens.toml` in this folder or in a folder above it.                                                                                                                                                                                                                                                  |
| `WORKSPACE_EXISTS`       | 2    | A workspace cannot be created here, because the folder already belongs to one.                                                                                                                                                                                                                                           |
| `SOURCE_NOT_FOUND`       | 2    | No source with this name is declared.                                                                                                                                                                                                                                                                                    |
| `SOURCE_EXISTS`          | 2    | A source with this name is already declared.                                                                                                                                                                                                                                                                             |
| `SOURCE_INVALID`         | 2    | The declaration of a source breaks a rule of the configuration, or a command asks of a source what its kind does not have: a login of a Git source, or a commit of an org or a sandbox. `impact --base --head` of a source that is not of the kind `git`, or with `--in` that names the source itself, ends with it too. |
| `SOURCE_IN_USE`          | 2    | The source cannot be removed, because another source refers to it.                                                                                                                                                                                                                                                       |
| `SNAPSHOT_NOT_FOUND`     | 2    | The source has no snapshot yet, or none with the given number, or none that can be analysed or asked.                                                                                                                                                                                                                    |
| `COMPONENT_NOT_FOUND`    | 2    | The snapshot knows no component with the name that was given to `impact`, `access` or `show`.                                                                                                                                                                                                                            |
| `COMPONENT_AMBIGUOUS`    | 2    | The name fits components of several types, and `impact`, `access` and `show` choose none. `details.candidates` lists their keys.                                                                                                                                                                                         |
| `CHANGE_INVALID`         | 2    | `impact --change type:<type>` about something that is no field, or to a type that is none or that the field has.                                                                                                                                                                                                         |
| `ACCESS_NOT_GRANTED`     | 2    | `access` about a component that no profile or permission set grants: of another type, or a part of one, such as a method of a class or an element of a flow. The hint names what to ask about.                                                                                                                           |
| `SECTION_UNKNOWN`        | 2    | `show --only` names a section the component does not have. `details.sections` lists those it has.                                                                                                                                                                                                                        |
| `TYPE_UNKNOWN`           | 2    | `list` names a type the snapshot does not know: none the source said something of when the snapshot was taken, and none the snapshot holds a component of. `details.types` lists those it knows.                                                                                                                         |
| `KEY_INVALID`            | 2    | A component key does not follow the key grammar.                                                                                                                                                                                                                                                                         |
| `LOGIN_FAILED`           | 4    | No login for the org of a source was found, the login did not work, or the org is silent.                                                                                                                                                                                                                                |
| `ORG_MISMATCH`           | 4    | The login belongs to another org than the one the source declares, or than the one the source stands for.                                                                                                                                                                                                                |
| `WORKSPACE_IO`           | 1    | A file or folder of the workspace could not be read or written, or the file of `--markdown` once the answer is there.                                                                                                                                                                                                    |
| `SOURCE_READ_FAILED`     | 1    | A source could not be read: its repository, its folders, its commit, or an org that stopped answering as expected.                                                                                                                                                                                                       |
| `SNAPSHOT_RUNNING`       | 1    | Another process is taking a snapshot of this source, or is deleting snapshots. For `snapshots delete` and `snapshots compact`: of any org or sandbox. So it is for any command that would have to bring a database of an older version of OrgLens up to date meanwhile.                                                  |
| `SNAPSHOT_IN_USE`        | 2    | The snapshot is not deleted, because one that has not ended refreshes it.                                                                                                                                                                                                                                                |
| `SNAPSHOT_NOT_ANALYSED`  | 1    | The snapshot has no analysis, so nothing is known about its references. The hint names the command.                                                                                                                                                                                                                      |
| `STORE_NOT_FOUND`        | 1    | The workspace has no database yet, and the command only reads.                                                                                                                                                                                                                                                           |
| `STORE_FOREIGN`          | 1    | The file at the place of the workspace database was not created by OrgLens.                                                                                                                                                                                                                                              |
| `STORE_NEWER`            | 1    | The database was written by a newer version of OrgLens.                                                                                                                                                                                                                                                                  |
| `STORE_OUTDATED`         | 1    | An older version of OrgLens wrote the database, and it could not be brought up to date: it cannot be written.                                                                                                                                                                                                            |
| `STORE_BUSY`             | 1    | Another process holds the write lock of the database.                                                                                                                                                                                                                                                                    |
| `STORE_MIGRATION_FAILED` | 1    | A migration of the database failed and was rolled back.                                                                                                                                                                                                                                                                  |
| `STORE_NO_SPACE`         | 1    | A disk has too little free space for what the database has to write. Before the file is made smaller, `details` has `folder`, `needed` and `free`, in bytes.                                                                                                                                                             |
| `STORE_FAILED`           | 1    | The database could not be opened, read or written.                                                                                                                                                                                                                                                                       |
| `REFERENCE_INVALID`      | 1    | A reference record breaks a rule of the reference vocabulary. This points at a bug.                                                                                                                                                                                                                                      |
| `INTERNAL`               | 1    | An unexpected failure. This is a bug in OrgLens.                                                                                                                                                                                                                                                                         |

`USAGE` is raised by the command line itself. All other codes come from the engine, so the local web UI and other
clients of the engine see the same codes.

For `CONFIG_INVALID`, `details.diagnostics` lists every problem: objects with `file`, `line`, `column`, `path`,
`message` and `text`.

For `SOURCE_READ_FAILED`, `details.reason` is one of `REPO_NOT_FOUND`, `PROJECT_FILE_MISSING`,
`PROJECT_FILE_INVALID`, `LAYOUT_UNKNOWN`, `LAYOUT_INVALID`, `FILE_UNREADABLE`, `FOLDERS_MISSING`, `REF_NOT_FOUND`, `OBJECT_MISSING`,
`GIT_NOT_INSTALLED`, `GIT_TOO_OLD` and `GIT_FAILED` for a source of the kind `git`, and `REQUEST_REFUSED`,
`RETRIEVE_TOO_SLOW` and `RETRIEVES_FAILING` for an org or a sandbox. With `GIT_FAILED`, the message carries what
Git said, which can include paths of this machine. With `REQUEST_REFUSED` and `RETRIEVES_FAILING`, it carries what
Salesforce said, filtered as described below.

For `LOGIN_FAILED`, `details.reason` is one of:

| Reason               | Situation                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------- |
| `NO_LOGIN`           | Nothing says which login the source uses, or no Salesforce CLI login belongs to its org.                        |
| `LOGIN_AMBIGUOUS`    | Several Salesforce CLI logins belong to the org of the source. Choose one with `source link`.                   |
| `LOGIN_UNKNOWN`      | The login that is linked, or that was given to `source link`, is not on this machine.                           |
| `JWT_INCOMPLETE`     | Some of the variables for a login with a key are set and others are missing (`details.missing`).                |
| `JWT_INVALID`        | A variable holds something that cannot be used (`details.variable`): no key, no login URL.                      |
| `JWT_REJECTED`       | Salesforce refused the login with the key. `details.error` is its error code, the message its text.             |
| `JWT_USER_HAS_LOGIN` | The user of the key also has a Salesforce CLI login on this machine. Unset the variables, or log that user out. |
| `SESSION_EXPIRED`    | The login is no longer valid, or the key it is bound to is gone. Log in again with the Salesforce CLI.          |
| `ORG_UNREACHABLE`    | No answer came from the org. `details.network` is the code of the failure, or `TIMEOUT`.                        |
| `REQUEST_FAILED`     | The org, or what answers at its address, answered with something else than expected.                            |

`details.source` is the name of the source. For `ORG_MISMATCH`, `details.declared` and `details.found` are the two
org ids. No message and no detail holds a token or a key. What OrgLens itself says about a login with a key names
no user and no address. Where a message passes on what Salesforce or a Salesforce library said, tokens are
removed, everything that has the form of an address or of a user name is replaced by `[address]` or `[user]`, a
page is not passed on, and the text is cut after 300 characters. That is a filter by form, not a promise about
every text Salesforce can send.

## Start-up time

A command that needs no org has a budget of 150 ms on CI Linux, measured as the median of repeated runs of
`orglens status` in a new process. `pnpm run check:startup` measures it on the built binary, and CI runs it on
every pull request. The budget is enforced on Linux and only reported on Windows and macOS.

The largest parts of the engine are loaded only by the commands that use them: `status`, for one, loads neither what
resolves Apex, nor the snapshot of an org, nor the comparison of two snapshots.

The binary asks Node.js to keep the code it compiles of each module in a folder of the user, and reads it from there
at the next start instead of compiling the module again (decision record
[0134](adr/0134-a-compile-cache-in-a-folder-of-the-user.md)):

- `%LOCALAPPDATA%\sf-orglens\compile-cache` on Windows, or `AppData\Local\sf-orglens\compile-cache` in the home
  folder where the variable is not set,
- `~/Library/Caches/sf-orglens/compile-cache` on macOS,
- `$XDG_CACHE_HOME/sf-orglens/compile-cache` elsewhere, or `~/.cache/sf-orglens/compile-cache` where the variable is
  not set.

A variable that is not an absolute path counts as not set. Where no absolute folder is known, the cache stays off, so
that nothing is written into the folder a command runs in.

Node.js writes and reads the cache, and starts without it where it cannot write the folder. The first start after an
install, an update or a new version of Node.js writes it and is slower than a start without the cache. The budget of
150 ms is for a start from the second on: the check runs the command a few times before it measures. A start without
the cache has a budget of its own, 200 ms, and the first start is only printed. `NODE_DISABLE_COMPILE_CACHE=1` turns
the cache off, and `NODE_COMPILE_CACHE` names another folder for it. The cache holds compiled code of OrgLens and its
libraries, and nothing of a source, a snapshot or the workspace. OrgLens never removes it, and deleting the folder
loses nothing.
