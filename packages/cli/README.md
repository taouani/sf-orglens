# sf-orglens

The command line of [OrgLens](https://github.com/taouani/sf-orglens), a local-first impact analysis tool for
Salesforce. It tells you what a change to an org will affect before you make it, from a dependency graph built on
your own machine.

> **Pre-release.** The commands below manage a workspace and its configuration, take snapshots of repository
> folders and of orgs, and analyse the objects, fields, validation rules, formulas, flows, workflow rules, record
> types, field sets, records of custom metadata types, email templates, report types, quick actions, Apex classes and
> triggers, named credentials, profiles, permission sets, permission set groups and muting permission sets in them.
> Lightning web components, Aura components and Visualforce pages are read in part. `orglens impact` shows what refers
> to a component among those types, judges each result on a delete or a change of type, and shows what the changes
> between two commits affect. An answer names the types it does not cover. `orglens compare` holds two snapshots
> against each other, `orglens access` says who is given access to a component, `orglens show` shows what is inside
> one, and `orglens list` lists the components of a type, so that one can be named. See the
> [roadmap](https://github.com/taouani/sf-orglens/blob/main/docs/plans/re-architecture-plan.md#roadmap).

```sh
npm install --global sf-orglens@next
```

That installs the newest pre-release, and the engine with it. The package is `sf-orglens`, and the command is
`orglens`. **Do not run `npx orglens`:** the name `orglens` is not a package of this project, and npx fetches
whatever package has that name. To run OrgLens without installing it, use `npx sf-orglens@next`.

```sh
orglens init                              # make the current folder a workspace
orglens source add prod --kind org        # declare an org, a sandbox or repository folders
orglens source add repo --kind git --path force-app --tracks prod
orglens source list
orglens status                            # the workspace, its database and its sources
orglens snapshot repo                     # read the folders now and store their metadata files
orglens snapshots list                    # every snapshot taken, with the latest of each source marked
orglens snapshots delete --keep 3         # which snapshots it would delete; with --yes it deletes them
orglens coverage repo                     # what the latest snapshot holds, what it is missing, what was analysed
orglens analyse repo                      # analyse the latest snapshot again, from the files it holds
orglens impact Account.Industry           # what refers to a component, directly or through other components
orglens compare repo                      # what the repository changes, held against the org it tracks
orglens impact --base main --head HEAD    # what the changes between two commits affect
orglens access Account.Industry           # who is given access to a component
orglens list ApexClass --match invoice    # the components of a type, here those with a text in their names
orglens show InvoiceBatch                 # what is inside a component, such as the members of a class
orglens show Invoice__c --only fields     # the fields of an object with their types
orglens doctor                            # check that OrgLens can run here
```

Every command takes `--json` and then writes one line of JSON in a fixed envelope, for a success and for a failure
alike. The JSON Schema of that output is shipped as `sf-orglens/schemas/output.schema.json`.

Exit codes: `0` success, `1` failure, `2` a wrong command line or configuration, `3` a gate was breached, `4` a
login or connection problem, `5` an incomplete result. `snapshot` and `analyse` end with `5` for a partial
snapshot or an incomplete analysis, `impact` and `access` when an answer may miss something of a type it covers,
`compare` when the comparison may miss something, `show` when something of the component is not shown, and `list` when
the snapshot may hold fewer components of the type than the source has. `snapshot` of an org and the commands that
check a login end with `4` for a problem with a login. `impact` with `--fail-on` ends with `3` where a result has that verdict or a stronger
one.

The [command line reference](https://github.com/taouani/sf-orglens/blob/main/docs/cli.md) documents the output
contract, and the [configuration reference](https://github.com/taouani/sf-orglens/blob/main/docs/configuration.md)
documents `orglens.toml`.

Requires Node.js 24.15 or newer. Licensed under the Apache License 2.0. OrgLens is an independent open-source
project and is not affiliated with Salesforce, Inc.
