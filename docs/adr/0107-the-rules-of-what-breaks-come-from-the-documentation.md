# 0107. The rules of what breaks come from the documentation, and the test org validates each

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (an answer of the maintainer to the Phase 4 plan)

## Context

Decision D3 (record [0013](0013-impact-semantics.md)) says that impact is reachability first, and that rules for a
kind of change are added on top, starting with delete and data-type change. It does not say where a rule comes from.
What Salesforce refuses to delete while something refers to it is in its documentation. What it refuses to change is
only partly. A rule that says a change is refused where Salesforce lets it through is a missed dependency at the time
of the change.

Record [0033](0033-the-test-org.md) and the data rules of `CLAUDE.md` let a tool of the tests deploy two things to the
test org: the fixture project as a whole, and one flow of it as a draft. As far as the author knows, a deploy can be
validated without being made (`checkOnly`): Salesforce checks it as it would a deploy, says whether it would take it,
and changes no metadata. That a validation shows in the status of the deployments of the org is not verified.

The question was put to the maintainer as Q6 of the [Phase 4 plan](../plans/phase-4.md), with three options: (a) from
the documentation of Salesforce, one rule per kind of reference and type of component, with the cases of the fixture
as tests, (b) as (a), and the test org validates a deploy that deletes a component or changes a type for each rule,
without making it, (c) reachability only, without verdicts. The plan recommended (b). The maintainer chose it on 1
December 2026, with the recommended answers to the other nine questions of the plan.

## Decision

1. **The rules come from the documentation of Salesforce**, one rule per kind of reference and type of component that
   refers, for a delete and for a change of the data type of a field. Each rule has its source in a decision record,
   and the cases of the fixture are its tests.
2. **Each result of an answer about such a change gets a verdict:**
   - `refused`: Salesforce does not let the change be saved while this refers to it, such as Apex that names a field.
   - `breaks`: the change is saved, and this fails when it runs, such as a name in a text.
   - `reached`: this is in the answer by a chain, and a rule says that it does not break.
   - `unknown`: no rule covers this kind of reference and type.
3. **The tool of the tests asks the test org to validate**, for each rule, a deploy that deletes a component or
   changes a type, without making it (`checkOnly`), and keeps the answer as the proof of the rule.
4. **A validation is a request of a kind that is not made today.** It gets a line in the data rules and a record.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, most of them written into work packages 2, 4 and
5 of the plan. The maintainer can strike any of them.

- **The rules are one table of the engine** (`engines/rules.ts`). The record of work package 5 lists each rule with
  its source and the validation that proves it.
- **`orglens impact <component> --change delete`** and **`--change type:<type>`** give each result its verdict, and
  the answer sorts and counts the results by verdict. A result that no rule covers is `unknown`, never `reached`.
- **In `orglens impact --base --head`** (record [0104](0104-the-impact-of-a-change-set-is-the-impact-of-two-commits.md))
  a removed component gets the verdicts of a delete, and a field whose type changed the verdicts of that change.
  `--fail-on refused`, `breaks` or `unknown` ends the command with `3`, the code of a gate that record
  [0027](0027-json-envelope-and-exit-codes.md) reserves.
- **The validations run in a step of their own of "Live org"**, for the deletes and changes of type of key v4, as the
  deploy of the fixture runs: without running tests. The public log says of each case whether Salesforce would take
  the change, and shows of a problem only what record 0033 lets it show.
- **A rule that a validation contradicts takes what Salesforce said**, and the record of work package 5 says so.
  Pass mark 7 of the plan holds every rule the validations cover against them.
- **The line in the data rules and the change of record 0033** come with the pull request of the step, not before.

## Consequences

- An answer about a change says of each result whether Salesforce stops the change because of it, whether it fails
  later, or whether it is only reached, and says where no rule knows.
- The rules are as good as the documentation and the cases of the key. Each names its source, and the validations
  check those the key holds. A rule with no case in key v4 is not validated, and the record of work package 5 says
  which rules those are.
- The test org gets requests of a new kind, which change no metadata. Whether they show in its status of deployments
  is seen with the first run.
- It follows record 0013, and chooses where its rules come from.
