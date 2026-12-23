# 0236. A record type loses the values of a deleted field, and markup breaks with what it holds

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (the maintainer chose on 23 December 2026 to build rules for the two cases, which were most of the
  results without a verdict in an answer about an org of the maintainer's that work package 5 of the correctness gate
  (`docs/plans/correctness-gate.md`) looked at; the verdicts are the author's choice, which the maintainer can strike)
- Changes: [0122](0122-the-verdicts-of-a-change.md), in the table of the rules, which gets one line, and in what a
  result gets behind one that breaks

## Context

An answer about the delete of a picklist field gave `unknown` to every record type that lists the values of the field,
and to every Aura component that holds a component that breaks. No line of the rules covered the first, and record 0122
says of a result behind one that breaks that it breaks only where it runs it (`calls`).

## Decision

1. **A record type** that lists the values of a field (`RecordType`, `listed-field`) is `reached` when the field is
   deleted: Salesforce takes the list out of the record type. [Its page on deleting a custom
   field](https://help.salesforce.com/s/articleView?id=platform.deleting_fields.htm&language=en_US&type=5) names what
   stops a delete, a reference by another field, a field update or Apex among them, and no record type, and says that a
   process cleans up the metadata of deleted fields afterwards, which touches record types and page layouts. A change of
   the type of such a field stays without a line: the page does not say what becomes of the list.

2. **A component whose markup holds one that breaks** breaks too, where a tag names it (`tag`): the part of it that
   fails is on the page it shows. This holds for an Aura component, a Lightning web component, a Visualforce component
   and an email template, whatever type the component inside is of. It is said after what the component runs: behind a
   call, the reason stays that what it runs breaks. A component that names one that breaks in another way, such as one
   it extends or an event it handles, stays `unknown`. Behind a component inside that Salesforce refuses the change for,
   or that still works, it is `reached`, as before.

3. **How the reference names the component** (`attrs.via`) is read for that with every way by which a level of the walk
   found a result. The answer does not show it: its JSON does not change but for the verdicts.

## Consequences

- Neither was asked of the test org. The history of the fixture project deletes no picklist field that only a record
  type lists, and a validation cannot show a component that fails when it runs. So 23 of the 65 lines of the rules are
  held by no validation, and `docs/cli.md` says so.
- Key v5 holds no verdict of either kind and does not change.
- A command with `--fail-on breaks` can now end with `3` for an answer it ended with `0` or `5` for: a component around
  one that breaks counts.
