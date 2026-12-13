# 0167. A field of the recipient of a Lightning email template is read on each object that has it

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (a known gap that work package 2 of the plan of the correctness gate reads, with the choices the
  author made in it, which the maintainer can strike)
- Changed by: [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md), with the plan of the correctness gate the maintainer approved: a field the model of the standard objects holds is defined, and the model never makes one absent

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) lists the gaps that the snapshots of a
large org of the maintainer's own choosing showed. Work package 2 of the plan says of one of them: "A merge field of the
recipient in a Lightning email template, who can be a contact, a lead or a user, refers at `possible` to the field of
each of the three objects that defines it; where none does, the warning stays."

A Lightning email template writes its merge fields as `{{{Recipient.Field}}}`, and one made before Winter '19 as
`{!Recipient.Field}`. The recipient is a contact, a lead or a user, and the file of the template does not say which.
Record [0077](0077-email-templates-report-types-and-quick-actions.md) (point 2) did not follow the fields of the
recipient: each was the warning `PATH_NOT_FOLLOWED`. In the second snapshot of that org, taken on 9 December 2026, the
Dependency API reported a pair from one Lightning template to a custom field of one of the three objects, which the
template names after `Recipient`, and the analysis lacked it: the error `REFERENCE_MISSED`.

## Decision

**A field alone after `Recipient` in a Lightning template is read on each of a contact, a lead and a user that defines
it, `possible`**, with the origin and the `via` of any other merge field of the template (`merge-field`), and the value
of a picklist a formula compares it with, as any field. An object defines the field where a file of the snapshot defines
it, or where the org described the object and its description holds the field. Where none of the three defines it, or
where one of them may have it and nothing says whether, the warning `PATH_NOT_FOLLOWED` stays, beside what was read.

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **`possible`, not `probable`.** The template names the field of one object, and the reading gives it on each that has
   it. A field that two of the three define is a reference to each, and each time the template is sent it reads one of
   them. The plan asks for `possible`. Record [0012](0012-dynamic-references-and-confidence.md) defined `possible` for a
   reference whose object is known and whose field is decided at run time. Here the field is known and the object is one
   of three, which widens that meaning: record 0012 and the vocabulary of `core/references.ts` say so now. The answer
   key would key such a place as an unknown (record [0029](0029-fixture-and-answer-key.md)), and the fixture project
   holds none (point 7).
2. **Whether an object has the field is one of three answers** (`fieldOn` of the model of objects). It has it where a
   file of the snapshot or the description of the org defines it. It lacks it where the field could be there only by a
   file the snapshot would hold, as a custom field of no package, or where the org described the object without it. Of
   anything else nothing says whether the object has it: a standard field or a field of a package that no file and no
   description names, on an object the org did not describe, also one the short lists of the model name, since they
   cannot tell which of the three objects has a field. Where one of the three is so, the field is read on those that
   have it, and the warning stays, so that an answer about the field of that object says it may miss the template. In a
   snapshot of a repository, `{{{Recipient.Title}}}` with a file of the field on the contact gives the field of the
   contact and the warning; in a snapshot of an org that described the lead and the user, it gives the field of each
   that has it, and no warning.
3. **A path through a relationship of the recipient is not followed**, as before: `{{{Recipient.Account.Name}}}` stays
   the warning `PATH_NOT_FOLLOWED`. The case of that org was a field alone, and following a path from three objects at
   once would give three walks whose ends need not agree.
4. **`Recipient.Id` gives nothing and no warning**, as the field `Id` at the end of any path does (record
   [0082](0082-what-phase-2-left-open-about-flows-comes-first.md)).
5. **Only the recipient of a Lightning template is read so.** A Visualforce template names the object of its recipient
   in its markup (`recipientType`), and where it does not, its fields stay unfollowed, as before: the plan names the
   Lightning template only, and that org showed no pair of a Visualforce template that the analysis lacked for it.
6. **The model of objects learns one question**, `fieldOn`, with the three answers of point 2. The model of files
   answers it by its files: `defined` where the field resolves, `absent` where it is unresolved and `unknown` where it
   is external. `describedModel` answers `defined` where the check of the resolver of Apex (`ApexSchema.field`) finds
   the field, `absent` where the org described the object without it, and as the files otherwise. No other reader asks
   it.
7. **The fixture project holds no Lightning template.** The test org would have to accept one in a deploy, and a failed
   deploy costs the whole run of "Live org". The change adds no reference to the key, so no entry of it moves. The tests
   of the reader of templates hold the cases with made-up names, with files and with descriptions.

## Consequences

- A snapshot of an org whose Dependency API reports a pair from a Lightning template to a field of its recipient has no
  `REFERENCE_MISSED` for it, where a file or the description of the object defines the field.
- An answer about such a field holds the template, `possible`, and so does an answer about the field of the same name of
  each of the other two objects that defines one. An answer that leaves out `possible` references leaves it out. An
  answer about the delete of such a field gives the template `breaks`, as for any merge field (record
  [0122](0122-the-verdicts-of-a-change.md)), though the template may never be sent to a recipient of that object: the
  answer shows the reference as `possible`.
- The cross-check lists a pair that only the analysis has (`onlyOrgLens`), with no reason. Where two or three of the
  objects define a field of the name a template gives, it has a pair to each, and that org reported only one pair of
  that template `[my reading]`: the others are listed as pairs only the analysis has. That is no error.
- Whether the test org reports such a pair is not measured. The first snapshot of the large org in work package 5 shows
  whether the error is gone.
- The public codebases hold no Lightning template: their 31 email templates are all of the classic kind, and none names
  `Recipient`. So their analysis does not move, which `extraction-corpora.test.ts` holds where the codebases are
  fetched.
