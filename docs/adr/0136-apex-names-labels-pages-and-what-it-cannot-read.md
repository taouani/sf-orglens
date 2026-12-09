# 0136. Apex names labels and pages, the variables of a class it cannot read, and where a standard lookup leads

- Status: Accepted
- Date: 2026-12-08
- Decisions: none (corrections made after a snapshot of a large org, with the choices the author made in them, which
  the maintainer can strike)
- Changed by: [0141](0141-every-reader-walks-a-relationship-the-description-names.md), in point 6, as a choice of its author: the readers other than Apex walk a relationship that a description names with one object there too, where no file says where it leads, and by the files and the short lists where it names several or none
- Changed by: [0143](0143-a-call-of-a-method-a-class-does-not-declare-refers-to-the-class.md), in point 4, as a choice of its author: where a class of the snapshot named `Label` hides the namespace, `Label.get(...)` is a call of a method that class does not declare, and refers to the class

## Context

On 2026-12-08 the maintainer took a snapshot of a large org of their own choosing with 0.1.0-next.4 and asked for every
error and warning of its analysis to be checked. Most of the errors were `REFERENCE_MISSED` from classes: pairs the
Dependency API reports and the analysis lacks (record [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md)).
A script that prints the lines of the files of the snapshot behind each pair, run by the maintainer on their machine,
showed four causes in the resolver of Apex, which this record corrects. No name of that org is written here.

1. **`Label.Name` gave nothing.** Apex names a custom label as `Label.Name`, `System.Label.Name` or, for a label of a
   package, `Label.ns.Name`. The resolver knew `Label` only as a namespace that `System.Label` stands for (record
   [0089](0089-the-resolver-of-apex-reads-calls.md), point 7), and gave nothing for what follows it. Salesforce keeps
   such a pair, and refuses to delete a label that a class names.
2. **`Page.Name` gave nothing.** Apex names a Visualforce page as `Page.Name`, a `PageReference` to it. The resolver did
   not know the namespace `Page` at all.
3. **A variable of a class whose code is not read gave nothing.** Record 0089, point 5, makes a call into a class whose
   code is `(hidden)`, has no file or cannot be parsed refer to the class. A variable or a constant that code reads or
   sets through such a class, `Handler.bypass = true`, gave no reference, since nothing is known of its members. The
   Dependency API reports the pair from the class that names it to that class.
4. **The file of a standard lookup hid where the lookup leads.** An org hands out the file of a standard lookup field
   with its type and without the object it points at, `<type>Lookup</type>` alone, for fields such as
   `Account.PersonIndividualId` and `EmailMessage.ParentId`. The rule of record
   [0080](0080-an-org-describes-its-objects-to-a-snapshot.md), point 3, "the files come first", made the resolver take
   the file and then the short lists of `extraction/model.ts`, which know no `PersonIndividual` and take `Parent` for
   the object itself. So a field read through `PersonIndividual` was not followed (`PATH_NOT_FOLLOWED`), and one read
   through `Parent` of an email message was looked for on the message (`FIELD_NOT_DESCRIBED`), though the description
   of the org names the object of each.

## Decision

**A label and a page that Apex names are references of the member, a variable or a constant read or set through a
class whose code is not read refers to that class, and a description says where a lookup leads where its file does
not.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **`Label.Name`** (also `System.Label.Name`, in any case) `references` the custom label `Name`, with the `via`
   `token`, at the place of the name of the label, and is a text. `Label.ns.Name` is the label `ns__Name` of a package,
   and `Label.c.Name` the label `Name` of the org, as `$Label.c.Name` is in a Lightning component; `toNameRaw` keeps
   `ns.Name`. A label that a file of the snapshot defines keeps the tier `confirmed`. One of a package is `external`
   at `probable`, and any other `unresolved` at `probable`, as any name that nothing checks (record
   [0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md), point 4).
2. **`Page.Name`** (also `System.Page.Name`) `references` the Visualforce page `Name`, with the `via` `token`, and is
   a `PageReference`. `Page.ns__Name` is the page of a package, `external`. The tiers are those of a label.
3. **`Label` and `Page` are namespaces only where nothing of the code has that name**: a local, a parameter, a
   variable or a property, a class or an object named so hides them, as Apex does, so `Page.Status__c` of a parameter
   `page` is a field of it. `Page` joins the namespaces of record 0087, point 2.
4. **`Label.get(...)` and `Label.translationExists(...)`** name a label by a text, which is not read. They give nothing,
   as before.
5. **A variable or a constant that code reads or sets through a class whose code is not read** `reads` the class, and
   `writes` it where the code assigns to it, `confirmed`, as a value of an enum reads its enum (record 0089, point 6),
   with the `via` of the place, `field`, or `soql` in a bind of a query, as a member of a class of the snapshot has it.
   Nothing is known of what it holds, so its value has no known type. A class of a package whose code is hidden is
   such a class too. A variable that a class of the snapshot has from a class it extends whose code is not read, named
   without the name of that class (`flag`, `this.flag`, `Mine.flag`), still gives nothing: only `super.flag` and the
   name of the class whose code is not read refer to it. That gap was there before, and is left for a later
   correction.
6. **The file of a lookup field comes first only where it says where the lookup leads**: it names the object it
   points at, or it is a hierarchy field, which points at its own object. Otherwise, where the org described the
   object, the description says where the relationship leads, and only where the description does not name the
   relationship does the resolver take the short lists. The field behind the relationship is still the one the file
   defines, `resolved`. This narrows point 3 of record 0080 for relationships, in the resolver of Apex only. A
   description that names several objects for a relationship, such as `Case.Owner`, which can be a user or a queue,
   leads nowhere, as an owner that can be a group already did where no file defines the field (record 0087, point 7):
   the short lists, which take an owner for a user, no longer decide it.
7. **The verdicts follow the rules as they are.** The line `delete`, Apex, `token` of record
   [0122](0122-the-verdicts-of-a-change.md) makes a result that names a label or a page this way `refused`.
8. **The fixture project and key v4.** The class `InvoiceArchive`, which only key v4 holds, gains `notice()`, which
   gives back `Label.Overdue_Notice`, and `detail(Id)`, which builds `Page.InvoiceDetail`. Key v4 gains the two
   references, as Phase 3 entries since they are Apex, and one verdict: the delete of the labels refuses `notice()`.
   Key v4 then holds 119 verdicts, of which the line `delete`, Apex, `token` decides 6. The mock org of the tests
   reports both pairs, as the Dependency API reported such pairs from the maintainer's org.

## Consequences

- A snapshot of an org no longer misses the pairs from classes to the labels and the pages they name, nor those to a
  class whose code is not read through its variables. An answer about what refers to a label or a page holds the Apex
  that names it, and the delete of such a label is `refused`.
- A field read through a standard lookup whose file says nothing of its object is followed where the org described the
  object. A snapshot of a repository is read as before, since it has no description.
- A field read through the owner of a record of an object whose records a queue can own, such as `Case.Owner.Email`,
  was read as a field of the user where the org handed out the file of `OwnerId`, and is now a `PATH_NOT_FOLLOWED`, as
  it already was where it did not. An answer about a field of the user can miss such a read and says so. A record of
  that object can be owned by a queue, so the read was a guess.
- The test org does not hold the two new methods until the step "deploy" of "Live org" sends the fixture project
  again. Until then its step "read" finds `InvoiceArchive` changed, and its cross-check has no row for the 2 pairs.
- Formulas and flows still check a relationship against the short lists only, not against the descriptions. That is a
  separate correction, as are the other causes the check of the large org found: the grammar of the parser for three
  forms of code, names that a query gives a value as an alias, and parts of metadata that are not read yet.
