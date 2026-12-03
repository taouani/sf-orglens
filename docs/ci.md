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

# A newer push to the pull request stops the run of the push before it, so that an older answer is not posted after a
# newer one. The group holds the name of the workflow, so that two copies of it do not stop each other.
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number }}
  cancel-in-progress: true

permissions: {}

jobs:
  impact:
    name: What refers to the changes
    runs-on: ubuntu-latest
    timeout-minutes: 30
    # This job installs OrgLens and its dependencies and runs it, so its token can only read.
    permissions:
      contents: read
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
          orglens impact --base HEAD^1 --head HEAD --markdown impact.md || status=$?
          # 5: the answer may miss something, and says what. Any other code than 0 and 5 is a failure.
          if [ "$status" -ne 0 ] && [ "$status" -ne 5 ]; then exit "$status"; fi
      - name: Keep the answer for the job that posts it
        if: github.event.pull_request.head.repo.full_name == github.repository
        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: orglens-impact
          path: impact.md
          if-no-files-found: error
          retention-days: 1
          # A job that is run again keeps the answer of its last attempt.
          overwrite: true
      - name: Write the answer into the summary of the job
        if: github.event.pull_request.head.repo.full_name != github.repository
        run: cat impact.md >> "$GITHUB_STEP_SUMMARY"

  comment:
    name: Post the answer on the pull request
    needs: impact
    if: github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 5
    # This job runs no code of the pull request and nothing from npm: only GitHub's own `gh`.
    permissions:
      contents: read
      pull-requests: write
    steps:
      - name: Take the answer
        uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: orglens-impact
      - name: Post it on the pull request
        env:
          GH_TOKEN: ${{ github.token }}
          NUMBER: ${{ github.event.pull_request.number }}
        run: gh pr comment "$NUMBER" --repo "$GITHUB_REPOSITORY" --body-file impact.md
```

## What it does

1. It checks out the pull request into the folder `project`. For a pull request, GitHub checks out the commit that
   would merge it into the base branch, and `fetch-depth: 2` fetches that commit and its two parents: the base branch
   and the last commit of the pull request. So the changes are what merging the pull request would change.
2. It installs the version of OrgLens it names. A newer version of OrgLens is taken only where you change the line.
   The dependencies of OrgLens are found by npm when the job runs, within the versions the package allows.
3. It makes the folder of the job a workspace, with the checkout as its only source, and asks what refers to the
   changes from the first parent to the commit that merges. OrgLens takes a snapshot of each and compares them. The
   text of the answer is in the log of the job, and the Markdown in the file `impact.md`.
4. For a pull request of the repository, it keeps the file as an artifact of the run for a day, and a second job
   takes it and posts it as a comment on the pull request. For a pull request from a fork, the first job writes it into
   the summary of the job, and the second does not run.

The step fails where OrgLens ends with another code than `0` or `5`, such as `1` where Git cannot read a commit, and then
nothing is posted. `5` says that the answer may miss something, which the comment says too. A push to the pull request
while a run works stops that run, and the run of the push posts its answer.

Where an answer lists only its first results, the comment names the command that lists them all, in a snapshot of the
commit it was asked in. The first commit is a commit of the base branch. The second is the commit GitHub made to merge
the pull request, which is on no branch: a clone gets it with `git fetch origin refs/pull/<number>/merge` while it is
the latest. GitHub makes a new one when the pull request or its base branch moves, and the commit of an older comment
may then no longer be fetched.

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
- The job that installs OrgLens with npm and runs it has a token that can only read the repository. The token that can
  write on pull requests belongs to a second job, which runs no code of the pull request and nothing from npm: it takes
  the file with GitHub's action and runs `gh`. So a package of npm that was changed to do harm finds no token in its job
  that can write to the repository or its pull requests. It can still change the file, and so what the comment says.
  For a pull request from a fork, GitHub gives a token that can only read, which is why the answer goes into the summary
  of the job there, and the second job does not run.
- It uses no secret, and the checkout keeps no credentials in the folder (`persist-credentials: false`).
- OrgLens only reads files and starts Git. It runs no code of the project.
- A value of the pull request, such as its number, reaches a script only through a variable of `env:`, never as an
  expression inside the script, so that no text of a pull request can become a command.
- The actions are named by the commit of their release, so that a moved tag cannot change what runs. That does not
  hold for the dependencies npm installs with OrgLens, which is why their job can only read.

## What it does not do

- It does not fail on a verdict. The comment says of each result of a removed component, and of a field whose type
  changes, whether Salesforce refuses the change because of it, whether it breaks, still works, or no rule says
  ([`cli.md`](cli.md#the-gate-of-a-change), decision record
  [0123](adr/0123-the-verdicts-of-the-changes-between-two-commits.md)). `--fail-on` on the line of `orglens impact`
  would end the step with `3` where a result has that verdict, which the script takes as a failure, so that nothing is
  posted then. A workflow that posts the answer and then stops on a gate is not written here.
- It does not ask an org. `--in <source>` asks about a change in the latest snapshot of an org, which needs a login
  to the org, and a workflow of pull requests from forks gets no secret. This page does not cover that.
- Each run takes two snapshots in a workspace that lives as long as the job. Nothing is kept between runs.

## How this repository tests it

The workflow is not one of this repository's workflows. `packages/cli/test/ci-workflow.test.ts` reads the block of
this page and checks its trigger, the permissions of each job, the commits and inputs of its actions, the version it
installs, and that no script holds an expression. `scripts/pack-smoke.mjs` runs its jobs and steps, the same commands,
with the packed build, a folder of its own for each job and a stand-in for `gh` that keeps what it is asked to post.
It knows each key, input and expression of the workflow, and fails on one it does not know, so that the workflow
cannot grow something the run does not hold. The repository is made with Git as GitHub would check it out: a commit
that merges a branch, cloned with the depth of `fetch-depth`. It runs three times: as a pull request of the repository, which posts the answer; as one from a fork whose change holds a
class that does not parse, so that OrgLens ends with `5` and the answer goes into the summary; and with a depth of 1,
where the first parent is missing, OrgLens ends with `1`, and nothing is posted. It does so on Linux and macOS. On
Windows it is not run, since the workflow runs on Linux. The first run on GitHub itself is a step of the test
plan of Phase 4, once 0.1.0-next.4 is published.
