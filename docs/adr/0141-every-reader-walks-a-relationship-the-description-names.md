# 0141. Every reader walks a relationship where the description of the org says it leads

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md), in point 4, with the plan of the correctness gate the maintainer approved and a choice of its author: every reader follows the child relationships that a description or the model of the standard objects names

## Context

A snapshot of an org holds the description of each object it holds a file of (record
[0080](0080-an-org-describes-its-objects-to-a-snapshot.md)). Only the resolver of Apex read them (record
[0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md)), and record
[0136](0136-apex-names-labels-pages-and-what-it-cannot-read.md), point 6, made a description say where a lookup leads
where the file of the lookup does not, in the resolver of Apex only. Every other reader, of formulas, flows, Lightning
components, report types and the other files, resolves a path against the model of objects of
`extraction/model.ts`, which knows the files of the snapshot and its short lists, and nothing of the descriptions.

On 2026-12-08 the check of the errors of a snapshot of a large org of the maintainer's own choosing found pairs from
formula fields that the Dependency API reports and the analysis lacked, all of two kinds:

- **`PersonContact` of an account.** A formula of an object with a lookup to accounts reads a field of the contact of
  a person account, as `Account__r.PersonContact.Loyalty_Level__c` or, on a case,
  `Account.PersonContact.Loyalty_Level__c` (the names are made up here). The short lists know no `PersonContact`, so
  the path was not followed (`PATH_NOT_FOLLOWED`), though the description of `Account` names the relationship and the
  object it leads to, `Contact`.
- **`Parent` of an email message.** A formula of `EmailMessage` reads a field of its case, as
  `Parent.Escalation_Note__c`. The short lists take `Parent` for the object itself, so the name was looked for on the
  email message, and was a field nothing defines, without a warning. The description of `EmailMessage` says that
  `Parent` leads to `Case`.

## Decision

**The readers other than Apex walk a relationship that the description of an object names with one object to that
object, where no file says where it leads.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **One model for every reader.** `analyseSource` builds the model of objects from the files, hands it to the schema of
   Apex and to the reading of the types of Apex as before, and hands every other reader the model with the descriptions,
   `describedModel` of `extraction/apex-schema.ts`. Only where a relationship leads changes. The field behind it, the
   fields at the end of a path, child relationships and every other answer are those of the model. The analysis of a
   stored snapshot reads its descriptions whether or not it holds Apex (`api/analysis.ts`); before, it read them only
   for the resolver of Apex.
2. **Where a relationship leads.** The file of the lookup field comes first where it says where the lookup leads, as
   in Apex (record 0136, point 6). Otherwise, where the org described the object and the description names the
   relationship with one object, the relationship leads there.
3. **Otherwise, as before.** Where the org did not describe the object, where its description does not name the
   relationship, or where it names several objects, such as `Owner` of a case, which can be a user or a queue, the model
   answers by its files and its short lists. This differs from Apex, where such a relationship of a described object
   leads nowhere unless a file of its field exists. A formula and a flow name the object of a relationship of several
   objects themselves, as in `Owner:User.Email`, which the walk believes first, so the short lists decide only where
   nothing says it. And the description lacks a field the user who took the snapshot cannot see: Apex reports such a
   name with `FIELD_NOT_DESCRIBED`, while the other readers do not check a name against the descriptions, so a walk that
   stopped there would lose the reference, with a warning that does not say why.
4. **Child relationships are not changed.** A report type joins child relationships that a file or the short lists
   name, as before. The descriptions name every child relationship of an object, so they could add the others; that
   was not seen in an org, and is left for a later change.
5. **A snapshot of a repository is read as before**, since it has no description.

## Consequences

- The pairs of both kinds from formulas are found where the org described the object. The same holds for a path of a
  flow, a Lightning component or another file, since every reader resolves a path through the same model. A field
  update of a workflow rule whose target is `ParentId` of an email message or a comment of a case writes the field of
  the case, where before the path was not followed.
- A custom relationship that the description names and no file defines leads to its object, but its field stays the
  model's: the step is `unresolved` and the walk goes on, where before it stopped with `PATH_NOT_FOLLOWED`. Apex takes
  the field from the description. A whole snapshot of an org holds a file of every custom field, so this shows only in
  a partial one.
- No test of the fixture project moves: the mock org of the tests describes the objects of the project, and no path
  of the project walks a relationship its files or the short lists do not know.
- Not verified on the large org: a snapshot of it analysed with this change will show which pairs from formulas are
  still missed.
- Record 0080, point 3, "the files come first", is narrowed for relationships for every reader, as record 0136 narrowed
  it for Apex.
