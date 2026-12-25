# Steps to try `orglens show` and `orglens list`

This is the list of steps the maintainer can follow by hand to try what work package 10 of the
[correctness gate](../plans/correctness-gate.md#wp10-what-a-component-holds) built: `orglens show`, which shows what is
inside a component, and `orglens list`, which lists the components of a type (decision record
[0243](../adr/0243-what-is-inside-a-component-is-shown-from-its-files.md)). [docs/cli.md](../cli.md) describes both
commands.

The steps are written by the AI assistant that built the commands, addressed to the maintainer. "I" is the assistant
and "you" is the maintainer.

- Part A needs no org and no network after the install. It takes about ten minutes. Each answer is held against a
  golden file of the repository, which a test of the command line compares with what the command prints, so a check is
  a line that says `same`.
- **Part B is the main part, and only you can do it:** both commands on a snapshot of an org you know, held against
  what you see in Setup. It takes about half an hour. Neither command has run against a real org that I know of.

At the end there is a list of what these steps cannot show.

## Before you start

You need Git, Node.js 24.15 or newer and pnpm 12. Use `main` as it is after the five pull requests of work package 10.
In a clone you have already:

```sh
git checkout main
git pull
pnpm install
pnpm run build
```

Expected: `pnpm run build` prints `$ tsc -b` and nothing else.

The steps of part A write `orglens` for the command line of the build, and `check` for a line that holds an answer
against its golden file. Make both work with the lines for your shell, in the root of the clone:

In bash, zsh or Git Bash:

```sh
ORGLENS_REPO="$(pwd)"
orglens() { node "$ORGLENS_REPO/packages/cli/dist/bin.js" "$@"; }
check() { if diff <(orglens "${@:2}") "$ORGLENS_REPO/packages/cli/test/golden/$1" > /dev/null; then echo "same     $1"; else echo "differs  $1"; fi; }
```

In PowerShell:

```powershell
$orglensRepo = (Get-Location).ProviderPath
[Console]::OutputEncoding = [Text.Encoding]::UTF8
function orglens { node "$orglensRepo\packages\cli\dist\bin.js" @args }
function check($file) { if (Compare-Object (orglens @args) (Get-Content -Encoding UTF8 "$orglensRepo\packages\cli\test\golden\$file")) { "differs  $file" } else { "same     $file" } }
```

The lines hold for the terminal window they were run in. `check list-triggers.txt list ApexTrigger` runs
`orglens list ApexTrigger` and says `same` where it prints exactly the file `list-triggers.txt` of
`packages/cli/test/golden/`. `Compare-Object` compares the lines without their order, so it is a weaker check than
`diff`.

I ran the lines for bash, in bash on Linux, on 25 December 2026. I have no Windows machine, so the lines for PowerShell
were not run by me. The folder `orglens-wp10` in your home folder must not exist yet.

## A. The fixture project

Work on a copy of the fixture project, outside the clone. The workspace is the folder around it, and its only source
is named `fixture`, as in the golden files.

In bash, zsh or Git Bash:

```sh
mkdir ~/orglens-wp10
cp -r "$ORGLENS_REPO/fixtures/billing-sfdx" ~/orglens-wp10/project
cd ~/orglens-wp10
printf 'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n' > orglens.toml
```

In PowerShell:

```powershell
New-Item -ItemType Directory "$HOME\orglens-wp10" | Out-Null
Copy-Item -Recurse "$orglensRepo\fixtures\billing-sfdx" "$HOME\orglens-wp10\project"
cd "$HOME\orglens-wp10"
Set-Content -Encoding ascii orglens.toml "schema_version = 1`n[sources.fixture]`nkind = `"git`"`nrepo = `"project`""
```

Then, in either shell:

| #   | Do                                                                                       | Expect                                                                                                                                                                                                       |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1  | `orglens snapshot fixture`                                                               | The first line says that snapshot #1 of "fixture" is complete, with 177 components in 219 files. The table of types that follows has a line for each type the steps below ask for.                           |
| A2  | `check list-triggers.txt list ApexTrigger`                                               | `same`. Run `orglens list ApexTrigger` to read it: three triggers, each with its file, and a last line with a command for `show`.                                                                            |
| A3  | `check list-fields-with-a-text.txt list CustomField --match Tax`                         | `same`. Of 62 fields, the three whose names hold the text.                                                                                                                                                   |
| A4  | `check list-objects.txt list CustomObject`                                               | `same`. Eight objects. `Account` and `User` have `no file`: the project holds fields of them and no file of the object.                                                                                      |
| A5  | `check list-layouts.txt list Layout`                                                     | `same`. The name of the layout holds a space, so the command of the last line writes it in quotes.                                                                                                           |
| A6  | `orglens list apexclass --match batch`                                                   | The type is taken in any case of letters, and so is the text: one class, `InvoiceBatch`.                                                                                                                     |
| A7  | `orglens list ApexClas`                                                                  | An error, and the hint `The types with that text in their names: ApexClass.` The exit code is `2`.                                                                                                           |
| A8  | `orglens list StaticResource`                                                            | An error too: the project has no static resource, so the snapshot knows no such type. The hint names `orglens coverage`, and says that with `--json` the error names every type that can be asked for.       |
| A9  | `check show-class.txt show InvoiceBatch`                                                 | `same`. The class with its variable, its three methods and its inner class.                                                                                                                                  |
| A10 | `check show-overloads.txt show InvoicePricing.round`                                     | `same`. A method that is named without its parameters is shown with each of its overloads.                                                                                                                   |
| A11 | `check show-object.txt show Invoice__c`                                                  | `same`. The object with its fields and their types, its validation rules, its record types and its field set.                                                                                                |
| A12 | `check show-field.txt show Invoice__c.Status__c`                                         | `same`. Every attribute of the field, with the values of its picklist.                                                                                                                                       |
| A13 | `check show-flow.txt show Invoice_After_Save`                                            | `same`. The elements of the flow in the order they run, each with where it leads, then its variables.                                                                                                        |
| A14 | `check show-flow-element.txt show Invoice_After_Save.Update_Account`                     | `same`. One element alone, with everything its file says of it.                                                                                                                                              |
| A15 | `check show-profile.txt show Profile:Billing_Clerk`                                      | `same`. What the profile gives access to, list by list.                                                                                                                                                      |
| A16 | `check show-layout.txt show "Layout:Invoice__c-Invoice Layout"`                          | `same`. The sections of the layout with the items in their columns, and its related lists.                                                                                                                   |
| A17 | `check show-standard-field.txt show Account.Name`                                        | `same`. A standard field without a file: its type is from the list of standard fields that OrgLens ships, and the answer says that not everything of it is shown. `orglens show Account.Name` ends with `5`. |
| A18 | `orglens show InvoiceBatch --only methods`                                               | The three methods alone.                                                                                                                                                                                     |
| A19 | `orglens show InvoiceBatch --json`                                                       | One line of JSON, with `attributes`, `sections` and `elements` of the class in `data.shown`.                                                                                                                 |
| A20 | `orglens list Flow --json`                                                               | One line of JSON, with `held`, `coverage`, `mayLack`, `complete` and one object for each of the ten flows in `data.components`.                                                                              |
| A21 | Run `orglens list Layout`, copy the command of its last line and run it as it is printed | The layout of A16. The line is written for bash, zsh and PowerShell, and I could run it only in bash.                                                                                                        |

## B. An org you know

Use a workspace of yours that holds a snapshot of an org. Neither command needs a new snapshot or a connection. Where
the workspace has more than one source, add `--source <name>` to each command. Please keep what the commands print out
of issues and pull requests: it names components of the org. Tell me what differs in our thread.

Run `orglens analyse <source>` once before the steps. It needs no connection. A database that an older build wrote is
brought up to this build by it: until then both commands end with the error `STORE_OUTDATED`. It also analyses the
latest snapshot again, so that a list holds what this build makes of the files.

| #   | Do                                                                                                                                                                                                  | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | `orglens coverage <source>`                                                                                                                                                                         | The types the org lists components of, and a last line that counts the types it has none of. Pick a few for the next steps.                                                                                                                                                                                                                                                                                                                                                                             |
| B2  | `orglens list ApexClass --match <a part of a name you know>`                                                                                                                                        | The classes you expect, and none you do not. The first line counts every class of the snapshot.                                                                                                                                                                                                                                                                                                                                                                                                         |
| B3  | `orglens list Flow`, and the same for two or three other types                                                                                                                                      | The count of the first line is that of `RETRIEVED` of `coverage` for most types, and more for some: an object of which the snapshot holds only parts counts. Where the org lists more than the snapshot holds, or the count is less than `RETRIEVED`, a sentence says so and the command ends with `5`. Please tell me each type of which a sentence says that the snapshot has the files of more components than it holds: I have seen that on no real org, and do not know whether it is right there. |
| B4  | `orglens list <a type the org has no component of>`. `orglens coverage <source> --json` names such a type: its `listed` and its `analysed` are `0`, its `listing` is `ok`, and its `note` is `null` | `holds no component of the type`, and the exit code `0`.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| B5  | `orglens show <a class you know well>`                                                                                                                                                              | Its methods, constructors, variables and properties, with their types, parameters and lines, as the class has them in the org. This is the list you read from the database by hand on 24 December.                                                                                                                                                                                                                                                                                                      |
| B6  | `orglens show <a class of a managed package>`                                                                                                                                                       | The class with what its file of metadata says, and a line that says that its code is hidden. The exit code is `5`.                                                                                                                                                                                                                                                                                                                                                                                      |
| B7  | `orglens show <a custom object>`                                                                                                                                                                    | Its fields with the types that Object Manager shows, also the standard fields, which come from the description of the org.                                                                                                                                                                                                                                                                                                                                                                              |
| B8  | `orglens show <Object.Field>` for a formula, a picklist and a lookup                                                                                                                                | The formula as written, the values of the picklist, and the object the lookup leads to.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| B9  | `orglens show <a flow you know>`                                                                                                                                                                    | Its elements in an order you can follow in Flow Builder, each with its kind and where it leads, then its variables, formulas and choices. This is the second list you read from the database by hand.                                                                                                                                                                                                                                                                                                   |
| B10 | `orglens show <Flow.Element>` for a decision and for an element that creates records                                                                                                                | The outcomes of the decision with their conditions, and the fields the element sets.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| B11 | `orglens show Profile:<a profile>` and `orglens show PermissionSet:<a permission set>`                                                                                                              | What Setup shows for them, list by list. A large profile takes a second or two.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| B12 | `orglens show Layout:<a layout>`, with the name in quotes where it holds a space                                                                                                                    | The sections with their fields in the columns of the layout editor, the related lists and the buttons.                                                                                                                                                                                                                                                                                                                                                                                                  |
| B13 | `orglens show <a component of a type without a view of its own>`, such as a custom tab                                                                                                              | What its file says, element by element.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| B14 | `orglens show <a record of a custom metadata type that holds a secret>`, if the org has one                                                                                                         | The value of a field whose name says that it is a secret is `[REDACTED]`.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| B15 | `orglens list EmailTemplate`                                                                                                                                                                        | The templates the org listed. If Salesforce reports templates that the org does not list, as those in the private folder of a user, a sentence counts them and the command ends with `5`.                                                                                                                                                                                                                                                                                                               |
| B16 | Run the command of the last line of `orglens list Layout`, and of `orglens list EmailTemplate`, as it is printed                                                                                    | The component is shown, with nothing to change in the line. A name with a `$`, as that of the folder `unfiled$public`, is written in single quotes.                                                                                                                                                                                                                                                                                                                                                     |

What I ask you to look for in part B: a member, a field, an element or an entry that is in the org and not in the
answer; a type or a value that is not what Setup shows; an answer that takes more than a few seconds; and a line of
text that you cannot make sense of.

## What these steps cannot show

- Whether an answer is right for every component of an org. Part B is a sample that you choose.
- Types I have seen no component of. The views are held by the fixture project, by files made for the tests and by
  eight public codebases, which hold no profile and few components of some types.
- Whether the lines for PowerShell work as written, which I could not run, and whether PowerShell reads the command
  of the last line of a list as bash does. Steps A21 and B16 ask you for it.
- Whether a list of a real org is called incomplete for a reason that is none there. A list is incomplete where the
  snapshot holds fewer components of the type than came back, and I have measured that only on repositories and on
  the mock org of the tests. Step B3 asks you for it.
- What Salesforce does. Both commands say what the files of a snapshot say, and a file can say something that the org
  no longer does.
