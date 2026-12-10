# 0167. A field of the recipient of a Lightning email template is read on each object that has it

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (a known gap that work package 2 of the plan of the correctness gate reads, with the choices the
  author made in it, which the maintainer can strike)

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) lists the gaps that the snapshots of a
large org of the maintainer's own choosing showed. Work package 2 of the plan says of one of them: "A merge field of the
recipient in a Lightning email template, who can be a contact, a lead or a user, refers at `possible` to the field of
each of the three objects that defines it; where none does, the warning stays."

A Lightning email template writes its merge fields as `{{{Recipient.Field}}}`, and one made before Winter '19 as
`{!Recipient.Field}`. The recipient is a contact, a lead or a user, and the file of the template does not say which.
Record [0077](0077-email-templates-report-types-and-quick-actions.md) (point 2) did not follow the fields of the
recipient: each was the warning `PATH_NOT_FOLLOWED`. In the third snapshot of that org, the Dependency API reported a
pair from one Lightning template to a custom field of one of the three objects, which the template names after
`Recipient`, and the analysis lacked it: the error `REFERENCE_MISSED`.

## Decision

**A field alone after `Recipient` in a Lightning template is read on each of a contact, a lead and a user that defines
it, `possible`**, with the origin and the `via` of any other merge field of the template (`merge-field`). An object
defines the field where a file of the snapshot defines it, or where the org described the object and its description
holds the field (`definedField` of the model of objects, which `describedModel` answers with the descriptions). Where
none of the three defines it, the warning `PATH_NOT_FOLLOWED` stays, as before.

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **`possible`, not `probable`.** The template names the field of one object, and the reading gives it on each that
   has it. A field that two of the three define is a reference to each, and each time the template is sent it reads one
   of them. `possible` is the tier of the confidence vocabulary for a reference that may not be there, as the resolver
   of Apex gives it to the object of a text whose name is not known (record
   [0090](0090-the-resolver-of-apex-reads-names-in-texts.md)).
2. **What the model takes for a standard field is not enough.** The model answers a field of a standard object that
   no file defines as `external`, whatever its name, so it cannot tell which of the three objects has the field. A
   field is read only where a file or a description defines it. In a snapshot of an org that described the three
   objects, a description does so for a standard field, so `{{{Recipient.FirstName}}}` gives references there, and the
   warning in a snapshot of a repository that holds no file of the field.
3. **A path through a relationship of the recipient is not followed**, as before: `{{{Recipient.Account.Name}}}` stays
   the warning `PATH_NOT_FOLLOWED`. The case of that org was a field alone, and following a path from three objects at
   once would give three walks whose ends need not agree.
4. **`Recipient.Id` gives nothing and no warning**, as the field `Id` at the end of any path does (record
   [0082](0082-what-phase-2-left-open-about-flows-comes-first.md)).
5. **Only the recipient of a Lightning template is read so.** A Visualforce template names the object of its recipient
   in its markup (`recipientType`), and where it does not, its fields stay unfollowed, as before: the plan names the
   Lightning template only, and that org showed no pair of a Visualforce template that the analysis lacked for it.
6. **The model of objects learns one question**, `definedField`: the field where a file or a description defines it,
   and `null` otherwise. The model of files answers it with its files, and `describedModel` with the check of the
   resolver of Apex (`ApexSchema.field`), so the answer is that of a field of Apex that keeps its tier. No other reader
   asks it.
7. **The fixture project holds no Lightning template.** The test org would have to accept one in a deploy, and a failed
   deploy costs the whole run of "Live org". The change adds no reference to the key, so no entry of it moves. The tests
   of the reader of templates hold the case with made-up names, with a file and with a description.

## Consequences

- A snapshot of an org whose Dependency API reports a pair from a Lightning template to a field of its recipient has no
  `REFERENCE_MISSED` for it, where a file or the description of the object defines the field.
- An answer about such a field holds the template, `possible`, and so does an answer about the field of the same name of
  each of the other two objects that defines one. An answer that leaves out `possible` references leaves it out.
- Whether the test org reports such a pair is not measured. The first snapshot of the large org in work package 5 shows
  whether the error is gone.
- The analysis of the public codebases does not move where none of their Lightning templates names a field of the
  recipient that a file defines `[unverified]`: the full check runs their proof, which says so.
