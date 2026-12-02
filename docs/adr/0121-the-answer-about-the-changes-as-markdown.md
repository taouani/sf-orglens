# 0121. The answer about the changes as Markdown, and a workflow that posts it

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (builds the last part of work package 4 of the Phase 4 plan, with the choices the author made in it,
  which the maintainer can strike)

## Context

Record [0120](0120-what-refers-to-the-changes-between-two-commits.md) built `orglens impact --base <commit> --head
<commit>`, which asks what refers to each change between two commits of a repository. The
[Phase 4 plan](../plans/phase-4.md) asks for two more things in work package 4: `--markdown`, which "writes the answer
as a comment for a pull request: a table of the changes, the results of each up to a limit, and what the answer does
not cover", and "a workflow of GitHub Actions in a new page `docs/ci.md`" that runs on `pull_request`, with
`contents: read` and `pull-requests: write`, installs a version of OrgLens that it names, posts the comment, writes
into the summary of the job for a pull request from a fork, and never uses `pull_request_target`. "A test of this
repository reads its file and checks its trigger and permissions, and runs its steps, the same commands, with the
packed build on a repository made by the Git helper."

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **`--markdown <file>`** goes only with `--base` and `--head`. The command writes the file once the answer is there,
   and writes the text or the JSON as without it. A path is relative to the folder the command runs in, and a file that
   exists is written over. Before any snapshot is taken, the command checks that the file can be written, by opening it
   and taking away a file it made for that: a folder, a file in a folder that does not exist or cannot be written, a
   link that leads nowhere, and `orglens.toml` or a file in a folder `.orglens`, which it would write over, are the error
   `USAGE`, and nothing is changed, as that code says. A file that cannot be written all the same once the answer is there, as on a full disk, is `WORKSPACE_IO`, and
   the two snapshots stay. It is the first file the command line writes itself, and it writes nothing to the terminal.
2. **What the file holds.** A heading, the two commits by their first ten characters, the source and the version of
   OrgLens, the sentence of the text about what the second commit changes, whether the answer is complete and why not,
   and a table of every change with where it is asked about (the first commit, the second, or the source of `--in`), how
   many components its answer found and whether that is complete. After the table comes, for each answer that found
   something or has more to say, a folded section (`<details>`) with the lines the text has for that answer (the results
   `--no-calls` leaves out, the components of managed packages left out, why it is not complete, where it stops at its
   depth, how many of its references name something without a component, and the flows with a newer version) and its
   first 20 results, of those the text shows. Where there are more, a line names the command that lists them, with
   `--source` and the options that were given, in a snapshot of the commit (`orglens snapshot <source> --ref <commit>`)
   or of the source of `--in`: the snapshots of the job are gone when a reader sees the comment. In the workflow below,
   the second commit is the one GitHub makes to merge the pull request, which `docs/ci.md` says how to fetch. The tables of what an
   answer does not cover are left out, as in the text, and the last line says where they are shown. A name or a path is
   written as code, with a fence longer than any backticks in it, a pipe escaped in a table, and a line feed or another
   character that would end the line or reorder the text replaced by the replacement character, as the text of the
   terminal does.
3. **At most 60,000 characters**, so that GitHub takes the file as a comment, which may be 65,536 long. Where the file
   would be longer, the sections are left out from the last back. Where the table alone would be longer, every section
   is left out, and the rows from the last back. A line says how many are left out.
4. **The workflow** is the block of YAML on [`docs/ci.md`](../ci.md), not a workflow of this repository. It checks out
   the pull request into a folder of its own, as the commit that would merge it, with `fetch-depth: 2`, and asks about
   the changes from its first parent to it (`--base HEAD^1 --head HEAD`): what merging would change. It installs
   `sf-orglens@0.1.0-next.4` with npm, the first version with these options, which is not published yet. It goes on
   where the command ends with `0` or `5`, and fails otherwise. It has two jobs. The first installs OrgLens and runs it
   with a token that can only read, since npm finds the dependencies of OrgLens when the job runs, and a package changed
   to do harm would run there. Where the head of the pull request is in the repository, it keeps the file as an artifact
   for a day, and a second job, whose token can write on pull requests and which runs only GitHub's action that takes
   the file and `gh`, posts it with `gh pr comment`. For a pull request from a fork, the first job writes the file into the summary of the job, and the
   second does not run. This narrows record [0104](0104-the-impact-of-a-change-set-is-the-impact-of-two-commits.md),
   which gives the workflow both rights: here each job has only those it needs. A push to the pull request stops the run
   of the push before it (`concurrency`, in a group named after the workflow and the pull request). Its actions are named by the commit of their release, the checkout keeps no
   credentials, and no script holds an expression: a value of the pull request reaches a script only through `env:`.
   Each run posts a new comment.
5. **How it is tested.** `packages/cli/test/ci-workflow.test.ts` reads the one block of YAML of the page with the `yaml`
   package, a development dependency of the command line now too, and checks the trigger, the permissions of each job,
   the actions, the version, that no secret is named and that no script holds an expression. The package smoke test
   imports the same reader and the Git helper of the tests of the command line, and runs each job in a folder of its own
   and each step with `bash -e`, as GitHub runs a step without `shell:`, with the installed binary in place of the
   version the workflow installs and a folder for the artifact. The repository is made as GitHub checks out a pull
   request: the fixture project, a branch that changes one method, and the commit that merges it, cloned with the depth
   of `fetch-depth`. It runs three times: as a pull
   request of the repository, with a stand-in for `gh` that keeps the words it is called with and the file it posts; as
   one from a fork whose change holds a class that does not parse, so that OrgLens ends with `5` and the job goes on;
   and with a depth of 1, where the first parent is missing, OrgLens ends with `1`, and nothing is posted. It evaluates
   the few expressions of the workflow from a table, and fails on any other, on an expression where it evaluates none,
   and on a key of the workflow, a job or a step, an action or an input of an action that it does not know. It runs
   on Linux and macOS, and not on Windows, where the workflow does not run.

## Consequences

- A team that works from Git gets a comment on each pull request with what refers to its changes, with no secret and
  no org. With this record, work package 4 is built.
- The first run on GitHub itself is a step of the Phase 4 test plan, once 0.1.0-next.4 is published. Until then the
  page names a version that npm does not have.
- Each run posts a new comment, so a pull request with many pushes gets many. Editing the last comment instead could
  edit a comment of another workflow that posts as the same user, and is left to the user.
- The workflow runs on every pull request, also one that changes no metadata. `paths:` limits it, which the page says.
- What breaks and a gate that fails the job are work package 5.
