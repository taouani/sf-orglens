# 0122. The verdicts of a change

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (builds part A of work package 5 of the Phase 4 plan and record 0107, with the choices the author
  made in it, which the maintainer can strike)
- Changed by: [0236](0236-a-record-type-loses-the-values-of-a-deleted-field.md), in the table of the rules, which gets a
  line for a record type, and in what a result gets behind one that breaks: a component whose markup holds it breaks too

## Context

Record [0107](0107-the-rules-of-what-breaks-come-from-the-documentation.md) holds what the maintainer chose for
question Q6 of the [Phase 4 plan](../plans/phase-4.md): the rules of what breaks come from the documentation of
Salesforce, each result of an answer about a change gets a verdict, `refused`, `breaks`, `reached` or `unknown`, and
the test org validates each rule with a deploy that is not made. Work package 5 of the plan builds it in three parts:
the rules and `orglens impact <component> --change` (this record), the verdicts in `orglens impact --base --head`
with an option that fails a command on a verdict, and the rules held against the validations of the test org (pass
mark 7).

Answer key v4 holds 118 verdicts, of the deletes and the change of type of the history of the fixture project
(`fixtures/history`). Each is the strongest verdict of the references of the key from a component to what a commit
takes away, by a table of rules in `fixture-key.test.ts`, which `fixtures/README.md` gives the reasons of. Run 39 of
"Live org" validated the deletes and the change of type of the history (`docs/research/phase-4/real-org.md`, section 5) and corrected two rules of the key: Salesforce takes the delete of an action that a workflow rule runs, and of a
permission set or a muting permission set that a group holds.

## Decision

1. **The rules are one table of the engine** (`engines/rules.ts`, `RULES`). A line has the change (`delete` or
   `type`), the type of the component that refers (`Apex` for a class, a trigger and everything below one), the way it
   names its target (`attrs.via` of the reference, or every way), the type of the target (or every type), the verdict,
   the sentence an answer shows, and its source. A line of a change of type can name types it does not hold for
   (`unlessTo`): a time of a workflow rule or a task counts from a date, so its line says nothing of a change to
   `Date` or `DateTime`, which leaves `unknown`.
2. **The most specific line holds**: one with the type of the target, then one with the way, then one for every way.
   A reference that no line covers is `unknown`, never `reached`.
3. **A result that refers to the component, or to something it contains, in several ways** gets the strongest
   verdict of those references: `refused`, then `breaks`, then `unknown`, then `reached`. `unknown` stands above
   `reached`, so that a way no rule covers is never hidden by one that still works. The references counted are those
   at least as certain as the least confidence of the question, from components outside what the answer starts from.
4. **A result found through another one** gets its verdict from that one, the nearer end of the reference it is found
   by, which has a verdict already, since the walk finds it at the level before:
   - behind a result Salesforce refuses the change for, the change is not made: `reached`;
   - behind a result that still works: `reached`;
   - behind a result that breaks: `breaks` where the reference is a call (`calls`), and `unknown` otherwise;
   - behind a result of which no rule says: `unknown`.

   A result holds one reference, the most certain way the walk found it by. Its level can have found it in more ways,
   through several results of the level before, and it gets the strongest verdict of all of them, as of its references
   in point 3, so that a way that still works never hides one that breaks. The walk keeps these ways where a change is
   asked (`ways` of `walkImpact`).

5. **A class, a flow or a constructor** gets the strongest verdict of its own references to the component, of its ways
   by point 4, of the part it is listed with (records [0066](0066-an-answer-takes-a-flow-with-its-elements.md) and
   [0098](0098-an-answer-takes-a-class-with-its-members.md)), and of the members, elements and inner classes it holds
   that are results of its level or a nearer one. That holds also for a class that a reference of its own finds at a
   later level than one of its members, which keeps that way and that depth.
6. **What the walk starts from besides the component and what it contains** takes nothing away: the flow of an element
   that is asked about, which runs it, and the constructors of the class of an initialiser, or the class where it
   declares none. Salesforce saves them without what the change takes away, so a result that refers to them is judged
   as behind a result that still works: `reached`. Only the references to the component and to what it contains are
   judged by the rules.
7. **A change of type** is of a component of the type `CustomField`, to one of the 26 types the Metadata API writes
   in the file of a field (`FIELD_TYPES`), named in any case and given back as the Metadata API writes it, and not to
   the type the file of the field gives. Anything else is the new error `CHANGE_INVALID`, which ends a command with
   `2`. The answer names the change with the type the field has (`change.from`), or `null` where no file of the snapshot
   gives one, as for a standard field, and then a change to the type it has is not refused.
8. **`orglens impact <component> --change delete`** and **`--change type:<type>`** give each result a `verdict` and a
   `why`, and the answer `change` and `verdicts`, the counts of each verdict over every result, also those `--limit`
   leaves out, and not those of packages the answer leaves out. The text names the change in its second line, counts
   the verdicts below the number of results, lists the results by verdict, the strongest first, and then in the order
   of the answer, with a column `VERDICT`, and counts below the table how many results each sentence holds. The JSON
   keeps the order of the answer. `--change` with `--outgoing`, or without a component, is a usage error. A verdict
   changes no exit code.

The lines, with the number of the 118 verdicts of key v4 that each decides, the strongest line of a component where
it refers in several ways:

| Change | Refers              | Way                        | Target      | Verdict   | Source      | Key v4 |
| ------ | ------------------- | -------------------------- | ----------- | --------- | ----------- | ------ |
| delete | Apex                | `field`                    | any         | `refused` | named       | 7      |
| delete | Apex                | `soql`                     | any         | `refused` | named       | 9      |
| delete | Apex                | `sosl`                     | any         | `refused` | named       | 0      |
| delete | Apex                | `token`                    | any         | `refused` | named       | 5      |
| delete | Apex                | `type`                     | any         | `refused` | named       | 1      |
| delete | Apex                | `new`, `call`              | any         | `refused` | named       | 0      |
| delete | Apex                | `dml`, `declaration`       | any         | `refused` | named       | 0      |
| delete | Apex                | `text`                     | any         | `breaks`  | not checked | 6      |
| delete | Apex                | `credential`               | any         | `breaks`  | not checked | 1      |
| delete | Aura component      | `attribute`                | ApexClass   | `refused` | saved       | 1      |
| delete | Aura component      | `attribute`                | CustomField | `breaks`  | not checked | 1      |
| delete | Aura component      | `merge-field`, `tag`       | any         | `refused` | saved       | 2      |
| delete | Aura component      | `text`                     | any         | `breaks`  | not checked | 0      |
| delete | Lightning web comp. | `import`, `tag`            | any         | `refused` | saved       | 5      |
| delete | CustomField         | `formula`, `value-set`     | any         | `refused` | saved       | 6      |
| delete | CustomMetadata      | `value`                    | any         | `refused` | saved       | 1      |
| delete | FieldSet            | `listed-field`             | any         | `refused` | saved       | 1      |
| delete | EmailTemplate       | `merge-field`              | any         | `breaks`  | not checked | 1      |
| delete | Flow                | every way                  | any         | `refused` | named       | 16     |
| delete | Flow                | `text`                     | any         | `breaks`  | not checked | 1      |
| delete | NamedCredential     | `credential`               | any         | `refused` | saved       | 1      |
| delete | QuickAction         | `formula`                  | any         | `refused` | saved       | 1      |
| delete | ReportType          | `listed-field`             | any         | `reached` | goes along  | 1      |
| delete | ValidationRule      | `formula`, `display-field` | any         | `refused` | saved       | 7      |
| delete | WorkflowAlert       | `template`                 | any         | `refused` | saved       | 1      |
| delete | WorkflowOutbound…   | `listed-field`             | any         | `refused` | saved       | 1      |
| delete | WorkflowRule        | `filter`, `formula`        | any         | `refused` | saved       | 2      |
| delete | WorkflowRule        | `action`                   | any         | `reached` | run 39      | 4      |
| delete | Profile, perm. set  | `permission`               | any         | `reached` | goes along  | 15     |
| delete | MutingPermissionSet | `permission`               | any         | `reached` | goes along  | 0      |
| delete | PermissionSetGroup  | `group`                    | any         | `reached` | run 39      | 2      |
| type   | Apex                | `field`, `soql`            | any         | `refused` | typed       | 3      |
| type   | Apex                | `sosl`, `token`            | any         | `refused` | typed       | 0      |
| type   | Apex                | `text`                     | any         | `breaks`  | not checked | 2      |
| type   | CustomField         | `formula`                  | any         | `refused` | saved       | 1      |
| type   | Flow                | every way                  | any         | `refused` | typed       | 6      |
| type   | WorkflowRule, task  | `time`                     | any         | `refused` | saved       | 2      |
| type   | EmailTemplate       | `merge-field`              | any         | `reached` | not checked | 1      |
| type   | FieldSet            | `listed-field`             | any         | `reached` | saved       | 1      |
| type   | Lightning web comp. | `attribute`                | any         | `reached` | saved       | 1      |
| type   | WorkflowOutbound…   | `listed-field`             | any         | `reached` | saved       | 1      |
| type   | Profile, perm. set  | `permission`               | any         | `reached` | saved       | 1      |

The sources, as `engines/rules.ts` writes them:

- **named**: Salesforce refuses to delete a component while saved Apex or a version of a flow names it, with the
  problem that it is referenced elsewhere. Run 39 refused every delete of the history that key v4 says is refused,
  though for the delete of the flow and of the external credential its words do not show the cause.
- **typed**: Salesforce compiles Apex and a flow against the type of each field they name. Not shown by the test org:
  run 39 refused the change of type of the history with words that do not show the cause.
- **saved**: how Salesforce saves the component that refers: it checks what it names when it is saved.
- **not checked**: Salesforce does not check what a text names, such as a query built as text, a string of
  JavaScript, a merge field of a template or the address of a callout.
- **goes along**: Salesforce takes the entry that names the component out of the component that refers.
- **run 39**: Salesforce took the delete in a check-only validation of run 39.

`fixtures/README.md` named two help articles of Salesforce by number as the source of the first rules. A web search
of 2 December 2026 did not find either, so no line rests on them, and the file says so now.

## What goes further than the plan

These are choices of the author, which the maintainer can strike:

- **`reached` holds for a reference a rule says still works**, such as a report type that shows a deleted field, and
  not only for a result reached by a chain, as point 2 of record 0107 says. A check-only deploy cannot tell `breaks`
  from `reached`, and the reasons of the two lines of run 39 are in section 5 of the note of the test org.
- **The lines of the way `new`, `call`, `dml`, `declaration` and `sosl` of Apex, of a muting permission set, and of a
  change of type of a field Apex names by a search or a token or that a permission set grants** have no case in key
  v4. They follow from the lines next to them. A test finds each line for a reference of its own shape, another writes
  down by hand the verdict each of these lines gives, and the test that names the lines without a case of the key
  fails when one gets a case or a line is added without one.
- **The order of the text and the counts.** The text sorts by verdict, so that what refuses a change stands first.
  The counts are of every result, so that a limit or `--no-calls` does not hide a refusal from them.
- **Chains.** A result behind one that breaks only breaks where it runs it. Where it refers to it otherwise, such as an
  email alert that sends a template that breaks, no rule says, and the answer says so with `unknown`. A result its
  level found in several ways gets the strongest of them, though the answer shows the reference of one: a method that
  calls one method Salesforce refuses the delete for and another that breaks `breaks`, since it breaks once the first
  no longer refuses it.
- **What the start holds besides the component**, the flow of an element and the constructors of an initialiser, is
  judged to still work, so that what calls the flow is `reached`, and not refused by a rule for a flow that names the
  component.

## What is not done

- The verdicts in `orglens impact --base --head`, and an option that ends a command with `3` on a verdict, are part B
  of work package 5. Holding the lines against the validations of the test org, pass mark 7, is part C.
- Profiles, permission sets, their groups and muting permission sets are not analysed until work package 6, so an
  answer gives them no verdict: 18 verdicts of key v4 are of them. The test of the history asks the engine for the
  other 100, and the answers find 99 of them: the last rests on a reference the key marks as a stretch. A test of the
  rules holds all 118 against the references of the key.
- A verdict is of what refers to the component. That Salesforce refuses some changes whatever refers to them, such as
  the delete of a record type through the Metadata API, or a change of type it does not convert, is not said. Section
  6 of the note of the test org proposes it. Nor is it said that a component no one can delete, such as a standard
  field or object, cannot be deleted: its results are judged as for any other.
- The verdicts read once more the references to the component and to what it contains, and the references of every
  way each level found a result by. An answer with `--change` reads more of the database than one without, most where
  the component holds many parts that much refers to. It was not measured.

## Consequences

- An answer about a delete or a change of type says of each result whether Salesforce refuses the change because of
  it, whether it breaks, whether it still works, or that no rule says.
- A new way of naming a target, a new type that refers or a new kind of change gives `unknown` until a line covers it.
- It follows record 0107 and widens what its point 2 says of `reached`. It adds the error `CHANGE_INVALID` to the
  codes of record [0027](0027-json-envelope-and-exit-codes.md) and the fields `change`, `verdicts`, `verdict` and `why`
  to the JSON of `impact`, which records [0044](0044-an-impact-answer.md) describes.
