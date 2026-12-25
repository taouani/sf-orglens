# OrgLens

OrgLens tells you what a change to a Salesforce org will affect before you make it. It reads a live org, a sandbox
or a Git repository, builds a dependency graph on your own machine, and answers impact questions from that graph.

> **Pre-release.** The project is being built in the open. Phases 0 to 4 are built: the impact answers cover objects,
> fields and validation rules, flows, workflow rules, Apex classes and triggers, profiles and permission sets, and the
> other types named below, and two snapshots can be compared. The newest pre-release on npm is version `0.1.0-next.4`,
> which holds what Phase 4 added ([release notes](docs/releases/v0.1.0-next.4.md)). No version without a pre-release
> part exists, and until there is one the names, the JSON output and the exit codes can change from one pre-release to
> the next. Follow the [roadmap](docs/plans/re-architecture-plan.md#roadmap) to see what comes when.
>
> ```sh
> npm install --global sf-orglens@next
> ```
>
> That needs Node.js 24.15 or newer. The package is `sf-orglens`, and the command is `orglens`. **Do not run
> `npx orglens`:** the name `orglens` is not a package of this project, and npx fetches whatever package has that
> name. To run OrgLens without installing it, use `npx sf-orglens@next`.
>
> What exists on `main`: a workspace with its configuration and its database, logins that reuse the Salesforce CLI, and
> immutable snapshots of an org, a sandbox or a repository folder. A snapshot is analysed for its objects, fields and
> validation rules, with the formulas in them, for its flows, element by element, for its workflow rules with their
> field updates, email alerts, outbound messages and tasks, for its record types, field sets, records of custom metadata
> types, email templates, report types and quick actions, for its Apex classes and triggers with their members, for its
> named credentials, applications and page layouts, and for its profiles, permission sets, permission set groups and
> muting permission sets. Its Lightning web components, Aura components and Visualforce pages are read in part. A
> snapshot of an org holds the active version of a flow, reads the profiles and permission sets whole, can refresh the
> snapshot before it, and marks the components of managed packages. Nothing else is analysed yet. `orglens impact` shows
> what refers to a component among those types, and an answer names the types it does not cover. With `--change delete`
> or `--change type:<type>` it says of each result whether Salesforce refuses the change, whether it breaks, whether it
> still works or whether no rule says, and `--fail-on` stops a pipeline on it. `orglens compare` holds two snapshots
> against each other, such as a repository and the org it tracks. `orglens impact --base --head` shows what refers to
> the changes between two commits of a repository, and `--markdown` writes them as a comment for a pull request, which
> the workflow of [docs/ci.md](docs/ci.md) posts. `orglens access` names the profiles, permission sets and groups that
> give access to a component, and for an object or a field the Apex that reads or writes it. `orglens show` shows what
> is inside a component, such as the members of a class, the fields of an object, the elements of a flow or the entries
> of a profile, and `orglens list` lists the components of a type, so that one can be named. The commands are `init`,
> `source`, `snapshot`, `snapshots`, `analyse`, `coverage`, `list`, `impact`, `compare`, `access`, `show`, `status` and
> `doctor`. See [docs/cli.md](docs/cli.md) and [docs/configuration.md](docs/configuration.md).

## What it will do

- **Impact analysis first.** What references this field, class or flow? What breaks if it is changed or deleted?
  What does this pull request affect? Who gains or loses access?
- **Deterministic answers.** Every result comes from the graph, with the path that explains it and a confidence
  tier. A language model is optional and only explains results.
- **Local-first.** Metadata and code stay on your machine. There is no server. OrgLens keeps no
  credentials of its own: it uses the Salesforce CLI login you already have.
- **Orgs and repositories alike.** A live org, a sandbox and a repository branch are read by the same parsers, so
  any two of them can be compared.
- **Honest about gaps.** Every snapshot reports what was covered and what was not.

## Status

| Phase                | Delivers                                                                                                                                | State           |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 0 Foundations        | Repository, CI, decision records, workspace and configuration, first retrieve from a real org, Apex parser trial, first fixture project | Built, accepted |
| 1 First slice        | Objects, fields, formulas and validation rules through every layer                                                                      | Built, accepted |
| 2 Flows and config   | Flows, workflow rules, record types, field sets, custom metadata, email templates, report types, quick actions, managed packages        | Built, in test  |
| 3 Apex               | Classes and triggers at method level, names in texts, Lightning web components, Aura components, Visualforce pages, named credentials   | Built, in test  |
| 4 Compare and access | Snapshot comparison, change-set impact, what breaks, permissions and access, refresh of a snapshot                                      | Built, in test  |
| Correctness gate     | Proof on public codebases and a real 10,000+ component org                                                                              | Not started     |

The full plan, with the reasons behind each decision, is in [`docs/plans/`](docs/plans/).

## Repository layout

```
packages/engine   The engine library. Layers: core, sources, extraction, store, engines, api.
packages/cli      The `orglens` command line. Uses only the public API of the engine.
docs/plans        The re-architecture plan and one plan per phase.
docs/test-plans   One test plan per phase, for the maintainer to run by hand.
docs/reports      One report per phase: what was built, what was measured, what changed.
docs/releases     The release notes of every pre-release.
docs/research     Research notes behind the plans.
docs/adr          Decision records.
fixtures          The fixture project, its hand-written answer key, and the list of public test codebases.
trial/apex        The Apex parser trial of Phase 0. Not part of the engine, not shipped.
docs/cli.md       The commands, the JSON output contract and the exit codes.
docs/configuration.md   The configuration files of a workspace.
scripts           Repository checks used by CI.
tools             The ESLint rule that enforces the layer rules.
```

## Developing

You need Node.js 24.15 or newer and [pnpm](https://pnpm.io) 12.

```sh
pnpm install
pnpm run build
pnpm run check   # build, lint, format, layer rules, unused code, boundary probes, tests with coverage
node packages/cli/dist/bin.js --help
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to propose a change.

## Licence

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

OrgLens is an independent open-source project. It is not affiliated with, sponsored by or endorsed by Salesforce, Inc.
