# 0108. Sharing and checks of access in Apex are recorded, not judged

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (an answer of the maintainer to the Phase 4 plan)
- Changed by: [0130](0130-the-sharing-of-a-class-and-how-a-statement-runs.md), in point 2: a search is marked too,
  and a statement that asks for system mode is marked as such

## Context

Access impact (record [0014](0014-access-impact.md)) asks which profiles, permission sets and groups give access to a
component. For a field, the code that reads or writes it matters too: Apex runs in system mode unless a statement
asks for the access of the user, and a class says whether it enforces the sharing of records (`with sharing`,
`without sharing` or `inherited sharing`). The Phase 3 plan put the keywords of sharing and the checks of access in
the code into Phase 4. Decision F1 (record [0002](0002-scope-and-release-order.md)) puts the security audit, a rider,
after the correctness gate.

In the package folders of the public codebases, 1,120 of 2,074 class files say `with sharing`, 93 `without sharing`
and 143 `inherited sharing`, and 135 hold a check of access, by a count of words in the files (finding 6 of the
plan).

The question was put to the maintainer as Q7 of the [Phase 4 plan](../plans/phase-4.md), with three options: (a)
record them, (b) as (a), and flag a member that writes a field in system mode without a check, (c) nothing of Apex in
this phase. The maintainer chose (a) on 1 December 2026, with the recommended answers to the other nine questions of
the plan.

## Decision

1. **A class carries its kind of sharing.**
2. **A query or a DML statement says whether it runs as the user**, by `WITH USER_MODE`, `AccessLevel.USER_MODE`,
   `WITH SECURITY_ENFORCED`, `stripInaccessible` or `as user`, **or after a check** of `isAccessible()` and the like
   on the same object in the same method.
3. **The access answer for a field names the members that read or write it, and how each runs.**
4. **No finding.** A member that writes a field in system mode without a check is not flagged. That is a finding of
   the security rider, which decision F1 puts after the gate.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, most of them written into work package 7 of the
plan. The maintainer can strike any of them.

- **A class carries the keyword it declares, or that it declares none.** The Apex Developer Guide says that "Inner
  classes don't adopt the sharing mode of the container class"
  ([page](https://developer.salesforce.com/docs/atlas.en-us.apexcode.meta/apexcode/apex_classes_keywords_sharing.htm),
  read on 1 December 2026 in the version of Winter '27, API 68.0), so an inner class without a keyword is recorded as
  declaring none, as an outer class is. This corrects a sentence of work package 7 of the plan, which had such an
  inner class as `inherited`.
- **The mode that code without a keyword runs in is not computed.** By the same page it depends on the API version
  of the class and on the class it extends: from API 67.0 such a class runs `with sharing`, and for API 66.0 and
  earlier also on whether it is an entry point and on the class that calls it. The classes of the fixture project are
  saved at API 65.0. The answer names the keyword and the API version, and does not say which records the code sees.
- **The reader of Apex keeps the keyword with the class**, and the resolver marks each query and DML statement in the
  attributes of the references it gives. The record of work package 7 names the attributes.
- **A check counts only in the same member and on the same object.** A check made in another method, or through a
  helper, is not seen, and the statement is recorded as running without one. The answer says what the mark covers.
- **`orglens access <component>`** is built in work package 7, with a record of its own: the profiles, permission
  sets and groups that give access to an object, a field, a class, a page or a custom permission, through which
  group, what a muting permission set takes away, and the user permissions that can give access without a grant on
  the component, of which the answer says that it does not decide what they give. Users are never named (record
  0014).

## Consequences

- A reviewer of a change to a field sees which code reads or writes it, and whether that code asks for the access of
  the user. The judgement is the reviewer's.
- Insecure code is not flagged before the security rider.
- Which records a user can see is not computed: sharing rules, roles, queues and the owner of a record stay out of
  this phase.
- It follows record 0014 for the code that reads and writes a field.
