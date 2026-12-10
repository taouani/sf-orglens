# 0123. The verdicts of the changes between two commits, and the gate of a verdict

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (builds part B of work package 5 of the Phase 4 plan and the gate of its work package 4, with the
  choices the author made in it, which the maintainer can strike)
- Changed by: [0153](0153-a-member-a-class-loses-is-traced-into-the-second-commit.md), in point 2, as a choice of its
  author: of a member that the second commit takes away from a class it keeps, the second commit is read too

## Context

Record [0122](0122-the-verdicts-of-a-change.md) built part A of work package 5 of the
[Phase 4 plan](../plans/phase-4.md): a table of rules gives each result of an answer about the delete of a component
or the change of the data type of a field a verdict, `refused`, `breaks`, `unknown` or `reached`, and
`orglens impact <component> --change` shows them. It left two things to part B, which the plan asks for:

- **In `orglens impact --base --head`** (record [0120](0120-what-refers-to-the-changes-between-two-commits.md)), "a
  removed component gets the verdicts of a delete, and a field whose type changed the verdicts of that change".
- **A gate for CI**, which the plan puts in work package 4 and builds with work package 5: "`--fail-on refused` (or
  `breaks`, or `unknown`) ends the command with `3` where a change has a result of that verdict". Record
  [0027](0027-json-envelope-and-exit-codes.md) reserved the exit code `3` for a gate that is breached, with a complete
  result, and no command used it so far.

## Decision

1. **What a change is judged on.** Between two commits, a removed component is asked about with the change `delete`
   in the snapshot of the first commit, or of the source of `--in` where that holds it, as record 0120 asks it. A changed component of the type `CustomField` whose file gives it another
   data type in each commit (`attrs.type` of its version) is asked about in the snapshot of the second commit, or of
   the source of `--in`, with the change to the type of the second commit, and the type it changes from is the one of
   the first commit, not the one of the snapshot it is asked in. Every other change is asked about as before, without
   a verdict: an added component, a component that changes in another way, and a field whose new type is not one of
   the types of `FIELD_TYPES`, which no rule covers.
2. **What the second commit does besides.** A removed component is asked about in a snapshot that holds what the
   second commit removes or changes beside it, and Salesforce deletes what a deploy removes together and takes the new
   versions of the others first. So a result of its answer that the second commit removes as well is `reached`, with
   the reason that the second commit removes it as well, and a result found through such a one is `reached` too: the
   answer about that removal, which is asked about too, judges it. Where the removed component is a field, or an object
   that contains nothing but fields, a result that the second commit changes, also through what it holds, and that no
   longer names it is `reached` where its references to it are: no reference of it, or of what it holds, in the snapshot
   of the second commit points at the component or at what it contains, and none that could not be given a key is of
   the type of one of them or ends with the name of the component. The analysis keeps a name of a field or an object
   that the snapshot does not define as such a reference. Of anything else it may keep nothing, as of a call of a method
   of a class the snapshot does not hold, so a result that the second commit changes is judged by the rules, as one
   that it leaves as it was. A field whose type changed is judged on that change alone.
3. **The answers** hold `change` and `verdicts`, and their results `verdict` and `why`, as an answer of
   `orglens impact <component> --change` does. `counts.verdicts` of the report adds up the `verdicts` of the answers
   that are judged, answer by answer: a component that two answers judge counts in each, since each judges it on
   another change.
4. **The text** says below the number of results how many answers are judged and how many of their results have each
   verdict, gives the table of changes a column `VERDICTS` where an answer is judged, names the change in the heading
   of each judged answer, and lists its results by verdict, as for one component. **The Markdown** of record
   [0121](0121-the-answer-about-the-changes-as-markdown.md) says the same in its first paragraph, in a column
   `Verdicts` of the table of changes and in each folded section, whose table of results has a column `Verdict` first
   and lists the results by verdict, so that its first 20 results are those Salesforce refuses the change for first.
   Its last line says which changes are judged. Where it lists the first results of an answer only, the command it
   names to list them all judges a removed component on its delete there too, without what the second commit does
   besides, and says of a field whose type changed that it lists the results without verdicts: the field has its new
   type in the snapshot of the second commit. The text says that the verdicts count the results `--limit` leaves out,
   where it leaves some out.
5. **`--fail-on <verdict>`** takes `refused`, `breaks` or `unknown`, with `--change` or with `--base` and `--head`. The
   command ends with `3` where a result has that verdict or a stronger one, in the order of record 0122: a gate on
   `breaks` stops on `refused` too, and a gate on `unknown` on every verdict but `reached`. `reached` is no choice: a
   component that still works is no reason to stop. The results counted are those `verdicts` counts, also those
   `--limit` leaves out, and between two commits those of `counts.verdicts`.
6. **The gate goes before `5`.** Where it is breached, the command ends with `3` also where the answer may miss
   something, which `mayMiss` of the JSON still says. Where it holds, the exit code is the one without `--fail-on`.
7. **The line of the gate.** The text says below the counts of the verdicts whether the gate holds and how many
   results breach it, also where the second commit changes nothing. The Markdown says it in bold below its first
   paragraph. The JSON is the same as without `--fail-on`, with `ok: true`: the command gave its answer, as record
   0027 has it for a gate.
8. **What is refused.** `--fail-on` with a component and without `--change` is a usage error, since such an answer
   gives no verdicts and its gate could never be breached. A verdict other than the three is refused by the command
   line.

## What goes further than the plan

These are choices of the author, which the maintainer can strike:

- **"Or a stronger one".** The plan says that the command stops where a result has the verdict of `--fail-on`. A gate
  on `breaks` that let a refused delete pass would let through what is worse than what it stops, so each verdict stops
  on the stronger ones too, in the order of record 0122.
- **The gate goes before `5`.** A job that stops learns first that a change is refused or breaks something. An answer
  that may miss something and breaches no gate still ends with `5`.
- **`counts.verdicts` counts per answer**, not per component as `counts.results` does: a component can be refused by
  the delete of one field and still work after the delete of another, and one verdict would hide the other.
- **What the second commit does besides.** The plan judges a removed component and says nothing of the rest of the
  commit. Without it, a pull request that removes a field together with its last use, or a class together with its
  test, would breach `--fail-on refused`, which no deploy of the commit would. Where it cannot be told whether a changed
  result still names the component, it is taken to name it, so that the gate errs on the side of stopping.
- **The Markdown lists the results by verdict**, as the text does, so that a comment with its first 20 results shows
  what refuses a change before what still works.

## What is not done

- Only a delete and a change of type are judged. No rule says what a change of the code of a class, of a formula, of
  the length of a field or of an element of a flow does, so their answers have no verdict and breach no gate, whatever
  refers to them.
- Only of a removed field or object is a result that the second commit changes found to name it no more. A pull
  request that removes a class and changes its callers away from it is judged as though they still called it, and its
  gate stops where they did. A field or an object is found to be named no more by the references of the second
  snapshot only.
- A component that the second commit renames is removed under its old name, which goes with the change, and added
  under its new one, which no answer judges. What the new one still names of a removed component is not judged.
- What is not analysed yet, such as profiles and permission sets, is not judged and breaches no gate: `complete` and
  `notCovered` of each answer say what it does not cover.
- The workflow of [`ci.md`](../ci.md) does not use `--fail-on`. With it, the step that asks would end with `3`, and the
  workflow would post nothing. A workflow that posts the answer and then stops on a gate is not written.
- Holding the rules against the validations of the test org, pass mark 7, is part C of work package 5.

## Consequences

- A CI job can stop a pull request whose changes Salesforce would refuse, or that break or reach what no rule covers,
  with the comment of `--markdown` saying which results do.
- The exit code `3` is used for the first time, as record 0027 reserved it. The option is `--fail-on`, as the plan
  names it, where record 0027 wrote `--gate` as an example.
- It adds the option `--fail-on` to `orglens impact`, and the field `counts.verdicts` to the JSON of
  `orglens impact --base --head`, which record 0120 describes. It builds what the first point of "What is not done" of
  record 0122 leaves to part B.
