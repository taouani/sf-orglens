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
   and writes the text or the JSON as without it. A path is relative to the folder the command runs in, and a file
   that exists is written over. A file that cannot be written is the error `USAGE`, after the two snapshots are taken.
   It is the first file the command line writes itself, and it writes nothing to the terminal.
2. **What the file holds.** A heading, the two commits by their first ten characters, the source and the version of
   OrgLens, the sentence of the text about what the second commit changes, whether the answer is complete and why not,
   and a table of every change with where it is asked about (the first commit, the second, or the source of `--in`),
   how many components its answer found and whether that is complete. After the table comes, for each answer that
   found something or has more to say, a folded section (`<details>`) with the lines the text has for that answer (the
   components of managed packages left out, why it is not complete, where it stops at its depth, how many of its
   references name something without a component, and the flows with a newer version) and its first 20 results. A line under it names the command that lists the rest. The tables of what an answer does not cover are
   left out, as in the text, and the last line says where they are shown.
3. **At most 60,000 characters**, so that GitHub takes the file as a comment, which may be 65,536 long. Where the file
   would be longer, the sections are left out from the last back. Where the table alone would be longer, every section
   is left out, and the rows from the last back. A line says how many are left out.
4. **The workflow** is the block of YAML on [`docs/ci.md`](../ci.md), not a workflow of this repository. It checks out
   the pull request into a folder of its own, as the commit that would merge it, with `fetch-depth: 2`, and asks about
   the changes from its first parent to it (`--base HEAD^1 --head HEAD`): what merging would change. It installs
   `sf-orglens@0.1.0-next.4` with npm, the first version with these options, which is not published yet. It goes on
   where the command ends with `0` or `5`, and fails otherwise. It posts the file with `gh pr comment` where the head
   of the pull request is in the repository, and writes it into the summary of the job otherwise. Its actions are
   named by the commit of their release, the checkout keeps no credentials, and an expression stands only in `env:`.
   Each run posts a new comment.
5. **How it is tested.** `packages/cli/test/ci-workflow.test.ts` reads the one block of YAML of the page with the
   `yaml` package, a development dependency of the command line now too, and checks the trigger, the permissions, the
   actions, the version, that no secret is named and that no script holds an expression. The package smoke test
   imports the same reader and the Git helper of the tests of the command line, and runs each step with `bash` as
   GitHub does, with the installed binary in place of the version the workflow installs: on the fixture project at a
   first commit and a second that changes one method, once as a pull request of the repository, with a stand-in for
   `gh` that keeps the words it is called with, and once as one from a fork. It evaluates the few expressions of the
   workflow from a table and fails on any other. It runs on Linux and macOS, and not on Windows, where the workflow
   does not run.

## Consequences

- A team that works from Git gets a comment on each pull request with what refers to its changes, with no secret and
  no org. With this record, work package 4 is built.
- The first run on GitHub itself is a step of the Phase 4 test plan, once 0.1.0-next.4 is published. Until then the
  page names a version that npm does not have.
- Each run posts a new comment, so a pull request with many pushes gets many. Editing the last comment instead could
  edit a comment of another workflow that posts as the same user, and is left to the user.
- The workflow runs on every pull request, also one that changes no metadata. `paths:` limits it, which the page says.
- What breaks and a gate that fails the job are work package 5.
