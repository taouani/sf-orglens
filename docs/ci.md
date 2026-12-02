# OrgLens on a pull request

This page has a workflow of GitHub Actions that asks, for each pull request of a Salesforce project, what refers to
what the pull request adds, removes and changes, and posts the answer as a comment on the pull request. It runs
`orglens impact --base --head` ([`cli.md`](cli.md), decision record
[0120](adr/0120-what-refers-to-the-changes-between-two-commits.md)) with `--markdown`, which writes the answer for a
comment (decision record [0121](adr/0121-the-answer-about-the-changes-as-markdown.md)). It needs no secret and no
org: it reads the repository only.

OrgLens 0.1.0-next.4 is the first version that has `--base`, `--head` and `--markdown`. It is not published yet, and
until it is, the step that installs it fails.

## The workflow

Copy it into `.github/workflows/orglens.yml` of the repository of the project.

```yaml
name: OrgLens

on:
  pull_request:

permissions:
  contents: read
  pull-requests: write

jobs:
  impact:
    name: What refers to the changes
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - name: Check out the pull request
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          path: project
          fetch-depth: 2
          persist-credentials: false
      - name: Set up Node.js
        uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: 24
      - name: Install OrgLens
        run: npm install --global --no-audit --no-fund sf-orglens@0.1.0-next.4
      - name: Ask what refers to the changes
        run: |
          orglens init
          orglens source add project --kind git --repo project
          # The pull request is checked out as the commit that would merge it. Its first parent is the base branch.
          status=0
          orglens impact --base HEAD^1 --head HEAD --markdown "$RUNNER_TEMP/impact.md" || status=$?
          # 5: the answer may miss something, and says what. Any other code than 0 and 5 is a failure.
          if [ "$status" -ne 0 ] && [ "$status" -ne 5 ]; then exit "$status"; fi
      - name: Post the answer on the pull request
        if: github.event.pull_request.head.repo.full_name == github.repository
        env:
          GH_TOKEN: ${{ github.token }}
          NUMBER: ${{ github.event.pull_request.number }}
        run: gh pr comment "$NUMBER" --repo "$GITHUB_REPOSITORY" --body-file "$RUNNER_TEMP/impact.md"
      - name: Write the answer into the summary of the job
        if: github.event.pull_request.head.repo.full_name != github.repository
        run: cat "$RUNNER_TEMP/impact.md" >> "$GITHUB_STEP_SUMMARY"
```

## What it does

1. It checks out the pull request into the folder `project`. For a pull request, GitHub checks out the commit that
   would merge it into the base branch, and `fetch-depth: 2` fetches that commit and its two parents: the base branch
   and the last commit of the pull request. So the changes are what merging the pull request would change.
2. It installs the version of OrgLens it names. A newer version is taken only where you change the line.
3. It makes the folder of the job a workspace, with the checkout as its only source, and asks what refers to the
   changes from the first parent to the commit that merges. OrgLens takes a snapshot of each and compares them. The
   text of the answer is in the log of the job, and the Markdown in a file of the runner.
4. It posts the file as a comment on the pull request, or for a pull request from a fork writes it into the summary
   of the job.

The step fails where OrgLens ends with another code than `0` or `5`, such as `1` where Git cannot read a commit. `5` says
that the answer may miss something, which the comment says too.

## What you may change

- **The folders of the project.** Without more, the source reads the package directories of `sfdx-project.json`. A
  repository that holds the metadata of several orgs in folders of its own names the folders of one with `--path` on
  `orglens source add` ([`configuration.md`](configuration.md)).
- **When it runs.** As written, it runs for every pull request, also one that changes no metadata, and then posts
  that the second commit changes no component. `paths:` below `pull_request:` limits it to pull requests that change
  the folders you list.
- **The question.** `--depth` and `--min-confidence` on `orglens impact` hold for each answer
  ([`cli.md`](cli.md)).
- **The comments.** Each run posts a new comment. `gh pr comment` can edit the last comment of the token's user
  instead, with `--edit-last`. Where other workflows post as the same user, that edits their comment, so it is not done
  here.

## Why it is safe on a pull request of a stranger

- It runs on `pull_request`, never on `pull_request_target`. On `pull_request_target`, a workflow runs with the
  rights and the secrets of the repository, and a workflow that checks out the pull request then runs code a stranger
  wrote with them.
- The token of the job can read the repository and write on pull requests, and nothing more. For a pull request from
  a fork, GitHub gives a token that can only read, which is why the answer goes into the summary of the job there.
- It uses no secret, and the checkout keeps no credentials in the folder (`persist-credentials: false`).
- OrgLens only reads files and starts Git. It runs no code of the project.
- A value of the pull request, such as its number, reaches a script only through a variable of `env:`, never as an
  expression inside the script, so that no text of a pull request can become a command.
- The actions are named by the commit of their release, so that a moved tag cannot change what runs.

## What it does not do

- The answer says what refers to a change, not what breaks. Whether Salesforce refuses a change, and an option that
  makes the job fail on it, are work package 5 of the [Phase 4 plan](plans/phase-4.md).
- It does not ask an org. `--in <source>` asks about a change in the latest snapshot of an org, which needs a login
  to the org, and a workflow of pull requests from forks gets no secret. This page does not cover that.
- Each run takes two snapshots in a workspace that lives as long as the job. Nothing is kept between runs.

## How this repository tests it

The workflow is not one of this repository's workflows. `packages/cli/test/ci-workflow.test.ts` reads the block of
this page and checks its trigger, its permissions, the commits of its actions, the version it installs, and that no
script holds an expression. `scripts/pack-smoke.mjs` runs its steps, the same commands, with the packed build on a
repository of two commits that the Git helper of the tests makes: once as a pull request of the repository, with a
stand-in for `gh` that keeps what it is asked to post, and once as a pull request from a fork. It does so on Linux and
macOS. On Windows it is not run, since the workflow runs on Linux. The first run on GitHub itself is a step of the test
plan of Phase 4, once 0.1.0-next.4 is published.
