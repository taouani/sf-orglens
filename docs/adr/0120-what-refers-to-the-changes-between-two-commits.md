# 0120. What refers to the changes between two commits

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (builds the third part of work package 4 of the Phase 4 plan, with the choices the author made in it,
  which the maintainer can strike)
- Changed by: [0215](0215-a-repository-that-did-not-change-takes-no-new-snapshot.md), in point 2: a commit that the latest snapshot of the source holds as it is takes no new snapshot, and where the two commits are one, both sides are one snapshot

## Context

Record [0104](0104-the-impact-of-a-change-set-is-the-impact-of-two-commits.md) holds the maintainer's answer to Q3 of
the [Phase 4 plan](../plans/phase-4.md): `orglens impact --base <commit> --head <commit>` on a source of the kind `git`
reads the source at both commits, compares them, and asks what refers to each change. Work package 4 is accepted when
"each commit of the history of work package 2 gives exactly its changes, the answers of the changes have golden files
in JSON and Markdown, and the test of the workflow passes". The parts before this one built what the command stands on:
a repository read at another commit (record [0118](0118-a-repository-read-at-another-commit.md)), and the members and
elements a change touches (record [0119](0119-the-members-and-elements-a-change-touches.md)). The Markdown and the
workflow are the next part.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The command.** `orglens impact` without a component, with `--base` and `--head`, asks about the changes between the
   two commits. It is asked of a source of the kind `git`: the one `--source` names, or the only one the workspace
   declares. A source of another kind is refused with `SOURCE_INVALID`. A component with `--base`, `--head` or `--in`,
   one of the two without the other, and `--snapshot` or `--outgoing` with them are usage errors.
2. **Two snapshots.** The command takes a snapshot of the source at each commit, as `orglens snapshot --ref` takes
   one, the first commit first, so that the second is the latest snapshot of the source afterwards. Both stay in the
   database. Git is asked for the two commits before either snapshot is taken, and the snapshots are taken of those
   commits: a name Git does not know ends the command with `SOURCE_READ_FAILED` (`REF_NOT_FOUND`) while the latest
   snapshot of the source is still the one it was, and a branch that moves while the command runs does not move it.
   Where the snapshot of the second commit fails for another reason, such as a project file the commit deletes, the
   snapshot of the first is stored by then and is the latest: the error says so and names the commit
   (`details.commit`), as the error of the first snapshot names its commit. Where only the analysis of the second
   snapshot fails, that snapshot is stored and is the latest, and the error of the analysis says so itself. A snapshot
   of the same commit taken before is not used again: the layout of the files and the version of the engine can have
   changed since, and finding out whether they did is left for later.
3. **The changes.** Every component that the comparison of the two snapshots finds added, removed or changed is a
   change, as `orglens compare` finds it. After a changed class, trigger or flow come the members and elements that
   comparison lists in `parts` (record 0119), each a change of its own with the component in `partOf`. A part inside
   the file of labels or of workflow rules is a component of the comparison of its own (record 0118), and is not
   repeated. A component that is the same is no change, also where the analyses found other references in it. A
   component one side holds and the other did not read is no change either, and the answer lists it as the comparison
   does (`notRead`).
4. **What is asked.** A component that differs itself (`itself`, record 0119) is asked about whole, as
   `orglens impact <key>` asks it: a class with its members, an object with its fields. A component that differs only
   through its parts is not asked about, and each of its parts is, by itself. So a change of one method asks about the
   method and not about the class, and a change of one label about the label and not about the file of labels.
5. **Where each change is asked.** A removed component or part in the snapshot of the first commit, where it is
   defined, and any other in that of the second. With `--in <source>`, a change that the latest snapshot of that
   source holds is asked about there. Record 0104 says that with `--in` the changes are asked in that snapshot. An
   org does not hold what the branch adds, and asking for it there would be an error, so such a change is asked about
   as without `--in`, and each change says where it was asked (`askedIn`). That snapshot is looked for before the two
   are taken, and the command ends with `SNAPSHOT_NOT_FOUND` or `SNAPSHOT_NOT_ANALYSED` without taking them where it
   is missing. The database is opened to write for it, so that one an older version of OrgLens wrote is brought up
   to date first, as the snapshots would bring it. `--in` that names the source itself is refused with
   `SOURCE_INVALID`.
6. **Each answer is an answer of `orglens impact`**, in the JSON the same object, with the depth, the least confidence,
   the packages and the limit of the question. The answer is always about what refers to the change.
7. **What the answer covers.** It counts the components the second commit adds, removes and changes, the members and
   elements that differ, the answers, and the components among the results the answers list, each once: those
   `--limit` leaves out are not counted. It is
   `complete` where the comparison is complete, nothing is left out of it and every answer is complete. It `mayMiss`
   where the comparison is not complete or an answer may miss something, and the exit code is then `5`.
8. **The text** lists the changes in a table, with the snapshot each is asked about in, how many components it found
   and whether its answer is complete, and after it the results of each answer with the reasons it is not complete. The
   tables of what an answer does not cover are left out, and the last line names the command that shows them for one
   change.
9. **The history is held against the key.** For each commit of the history of the fixture project, the command against
   its parent has to name exactly the components of `changes` of answer key v4, with their members and elements, and
   to ask about each where this record says. Each component that a verdict of the key says a change reaches has to be
   among the results of the answer about that change, or the answer has to say that it does not cover the type of the
   component. One reference of the key is a stretch, and the test names it.

## Consequences

- A team that works from Git gets what refers to the changes of a branch without an org. The Markdown for a comment
  and the workflow of GitHub Actions follow in the last part of work package 4.
- Of the 118 verdicts of the history, 99 name a component that the answer finds. 18 name a profile, a permission set
  or a group of permission sets, whose permissions are not analysed until work package 6: each answer says that these
  types are not analysed. One is the stretch reference of `InvoiceSelector.summaries()`, whose field names are a list
  constant of another class joined into a query.
- A commit that adds the first field of a standard object whose object no file defines, or removes its last, changes
  the field and not the object. `orglens compare` called such an object added or removed, and this command asked about
  it whole. Now neither side defines it, so it is no component of the comparison (record
  [0114](0114-the-comparison-of-two-snapshots.md), point 2).
- The answer says what refers to a change, not what breaks. That and `--fail-on` are work package 5.
- An object that changes itself, such as by its description, is asked about whole, with what refers to each of its
  fields. Which element of its file changed does not narrow the answer.
- Each run adds two snapshots to the database. A workspace in CI is new each time, so it does not grow there.
- The JSON of the answer is new output, which `docs/cli.md` and the schema hold. A pre-release may change it.
