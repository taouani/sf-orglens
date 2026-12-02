# 0118. A repository read at another commit, and a file that changes with its parts

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (builds the first part of work package 4 of the Phase 4 plan, with the choices the author made in
  it, which the maintainer can strike)

## Context

Record [0104](0104-the-impact-of-a-change-set-is-the-impact-of-two-commits.md) holds the answer of the maintainer to
Q3 of the [Phase 4 plan](../plans/phase-4.md): the impact of a change set is the impact of two commits of a
repository. Its author wrote into work package 4 that a source of the kind `git` can be read at another commit than its
`ref`, with `orglens snapshot <source> --ref <commit>`, as a snapshot of its own that names the commit, and that nothing
in the repository changes (record [0030](0030-reading-a-git-source.md)). This record holds the choices made in building
it.

The work package is accepted when each commit of the history of the fixture project gives exactly the changes answer
key v4 says. A snapshot of each commit is what holds a commit against its parent, so the test of that comes with this
part.

Held against the key, the comparison of records [0114](0114-the-comparison-of-two-snapshots.md) and
[0117](0117-what-run-40-changes-in-the-comparison.md) missed four changes, all of a file that holds parts: the commit
`add` adds a label, and the key says the file of the labels changes ("It holds one label more"); the commit `change`
changes a label and five parts of the file of the workflow rules of `Invoice__c`, and the key says both files change;
the commits `delete-configuration` and `delete-rest` delete parts of that file, and the key says it changes. Point 4 of
record 0114 compares such a file without the entries of its parts, so the comparison called it the same. The key is
written by hand and is not changed to make the comparison pass.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **`--ref` stands in for `ref`.** A snapshot with `--ref` reads the source as a source with that `ref` is read: the
   commit from the object database of Git, whatever is checked out, with the project file and the `.forceignore` of
   that commit, and the folders `paths` names in `orglens.toml`. It does so also for a source that reads its working
   tree. The value is anything Git takes for a commit: a branch, a tag, an id, `HEAD~1`. It is handed to Git as one
   argument after the end of the options, as `ref` is.
2. **It is a snapshot of the source like any other.** It names the commit it holds, and it is the latest snapshot of
   the source until the next is taken. A command without the number of a snapshot asks it then. The other way, a
   snapshot that does not count as the latest, would be a second meaning of "latest" that every command has to know,
   and a column of the store to tell it.
3. **Nothing else changes**: neither the repository nor `orglens.toml`, and nothing is fetched. A branch of a remote
   is named with the remote and has to be fetched first, and an unknown name ends with `SOURCE_READ_FAILED` and the
   reason `REF_NOT_FOUND`, as for `ref`.
4. **An org or a sandbox is refused** with `SOURCE_INVALID`, as a login of a Git source is: the command asks of a
   source what its kind does not have. The meaning of the code says both.
5. **The history is held against its key.** A test writes the history of the fixture project (`fixtures/history`) into
   a repository, takes a snapshot of each commit with `--ref`, compares it with the snapshot of its parent, and holds
   what the comparison finds against `changes` of answer key v4: each component that is added, removed and changed,
   and each that is touched and stays the same.
6. **A file that holds parts changes with them.** A component whose file holds parts, such as the file of the labels
   or a file of workflow rules, is `changed` where a part inside it is added, removed or changed, as the key says: the
   file differs by the entry of the part. The part is still a component of its own with its own differences, and the
   component lists it in `parts` (`key` and `change`), in the JSON of `orglens compare` and in its text. A part counts
   where it stands inside a file of the component: an added part where the second side holds it so, a removed one where
   the first does, and a changed one where both do and its entry differs. A changed part that one side holds in a file
   of its own does not count, since the file of the other side then holds nothing that differs from it, and neither
   does a part that differs only because one analysis holds it and the other does not. A part one side may lack only
   because it did not read it, which `orglens compare` lists as `notRead`, does not count: the file of that side may
   hold only what it read. The file of
   the component is still compared without the entries of its parts, so their order means nothing. Such a component
   may be a default only where each part is changed and may be. This changes point 4 of record 0114.
7. **The step "read" of "Live org"** judges such a component as its parts: the file of workflow rules that holds the
   outbound message differs only by the user where the message does, and is counted with it. No run of "Live org" has
   checked this yet.

## Consequences

- A repository can be compared with itself at two commits (`orglens compare repo@3 repo@4`) and asked about at a
  commit that is not checked out, without a second source in `orglens.toml`.
- A snapshot taken at an older commit is the latest of the source afterwards: `orglens impact` without `--snapshot`
  asks it, and `orglens status` shows its commit.
- A comparison of an org with its repository calls the file of the labels changed where the org holds a label the
  repository does not, and names the label. It is a difference of that file. The step "read" of "Live org" counts it
  with the components that differ otherwise; run 40 showed no such label.
- `parts` is a new field of each component of the JSON of `orglens compare`, which `docs/cli.md` and the schema hold.
  A pre-release may change it.
