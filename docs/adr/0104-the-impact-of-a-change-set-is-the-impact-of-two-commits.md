# 0104. The impact of a change set is the impact of two commits of a repository

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (an answer of the maintainer to the Phase 4 plan)

## Context

The goal of the project asks what "this pull request or change set" affects before it is deployed. Record
[0016](0016-commands-config-and-json-contract.md) names the impact of a change set as a use of `impact`, not as a
command of its own, and does not say what a change set is. A pull request is the difference of two commits. A change
set of Salesforce is a thing of an org. As far as the author knows, an outbound change set can be retrieved by its
name as a package is, which is not verified.

The question was put to the maintainer as Q3 of the [Phase 4 plan](../plans/phase-4.md), with three options: (a)
two commits of a repository, with Markdown for a comment and an example workflow of GitHub Actions, (b) as (a), and a
`package.xml` with `destructiveChanges.xml` as the list of changes, (c) as (a), and an outbound change set retrieved
from the org by its name. The maintainer chose (a) on 1 December 2026, with the recommended answers to the other nine
questions of the plan.

## Decision

1. **`orglens impact --base <commit> --head <commit>`** on a source of the kind `git` reads the source at both
   commits, compares them (record [0103](0103-a-comparison-compares-what-a-file-means.md)), and asks what refers to
   each change: in the head, or with `--in <source>` in the latest snapshot of that source, such as the org the
   repository `tracks`.
2. **The answer can be written as Markdown** for a comment on a pull request.
3. **The documentation has an example workflow of GitHub Actions** that runs it on a pull request and posts the
   comment.
4. A list of changes in a `package.xml` and an outbound change set of an org are not read. They can follow when
   someone asks for them.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, written into work package 4 of the plan. The
maintainer can strike any of them.

- **A source of the kind `git` can be read at another commit than its `ref`**, with
  `orglens snapshot <source> --ref <commit>`, as a snapshot of its own that names the commit. Nothing in the
  repository changes (record [0030](0030-reading-a-git-source.md)).
- **A removed component is asked about in the base**, the others in the head or in the source of `--in`.
- **`--fail-on refused`** (or `breaks`, or `unknown`) ends the command with the exit code `3`, which has been
  reserved for such a gate since Phase 0, where a change has a result of that verdict (record
  [0107](0107-the-rules-of-what-breaks-come-from-the-documentation.md)).
- **The workflow runs on `pull_request`**, with `contents: read` and `pull-requests: write`. For a pull request from a
  fork, whose token cannot write, it writes the Markdown into the summary of the job. It never uses
  `pull_request_target`. It lives in a page `docs/ci.md`, not among the workflows of this repository, and needs no
  secret and no org.
- **A test of this repository reads the file of the workflow** and runs its commands with the packed build. The first
  run on GitHub is a step of the test plan, once a pre-release with the command is published.

## Consequences

- A team that works from Git gets the impact of a pull request in CI without an org. With `--in`, the answer reaches
  what the org holds beyond the repository.
- The impact of a change made in an org through a change set is not answered. A comparison of two snapshots of the
  org after the change says what changed, without the impact before the deploy.
- The JSON of the answer and the Markdown are new output, written into `docs/cli.md` and the schema of the output in
  the pull request that builds them.
