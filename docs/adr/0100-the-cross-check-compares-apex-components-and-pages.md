# 0100. The cross-check compares the rows of Apex, components and pages at the level of the class

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds the cross-check of part C of work package 7 of the Phase 3 plan and the answer of the
  maintainer to pass mark 3 on 2026-11-26, with the choices the author made in it, which the maintainer can strike)
- Changed by: [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md), in points 1, 7 and 9: the list of the types read in part is stored and takes the place of `compared`, a pair missed is a warning only from a Lightning web component, an Aura component or a page, and a pair taken out of a class of the mock org is an error
- Changed by: [0198](0198-a-visualforce-component-is-read-as-a-page.md), in point 1, as a choice of its author: a row from a Visualforce component is compared, a pair from one to a field or an object is counted in `notRead`, and a pair from an email template through a component it holds in `throughComponent`
- Changed by: [0199](0199-an-aura-component-uses-the-default-tokens.md), in point 7, as a choice of its author: a pair from an Aura component to a component that the analysis reaches through the components it holds, extends or names is counted in `throughBundle`, and is no warning
- Changed by: [0208](0208-a-visualforce-page-names-its-labels-and-the-pages-it-includes.md), in point 1, on the maintainer's answer: a pair from a page or a Visualforce component through a component it holds or a page it includes is counted in `throughComponent`

## Context

Since work package 3 of the [Phase 3 plan](../plans/phase-3.md) (record
[0084](0084-the-members-of-a-class-are-components.md)), a snapshot of an org holds the rows of the Dependency API from
classes and triggers, and counts them as rows from a type that is not analysed, without comparing them. Work package 6
did the same for Lightning web components, Aura components and Visualforce pages (records
[0094](0094-lightning-web-components.md), [0095](0095-aura-components.md) and [0096](0096-visualforce-pages.md)). The
plan asks work package 7 to compare them at the level of the class or the component, as the API reports them: a row is
met by a reference from the component or any member of it to the target or any member of it. A pair the analysis lacks
is the error `REFERENCE_MISSED`, and a pair of a kind the API does not report, as work package 1 shows, is counted with
a reason and not listed.

Run 31 of "Live org" measured what the test org reports of the entries of Phase 3 (section 3 of
[real-org.md](../research/phase-3/real-org.md)): 185 of 244 pairs. Of Apex, every custom field the code names (91 of
91), and none that only a text names (0 of 21), no standard field (0 of 24), not a field that a token of another class
and a describe call name (0 of 1), not the class whose override of a method a base class calls, and not the class that
declares a method the code calls on a class below it: there it reports the class below. Of a Lightning web component,
every import and the tag of another component. Of an Aura component, its controller, a label, the object of an
attribute and a tag, and no field that an attribute names (0 of 3). Of a page, its controller, its extensions and its
standard controller (4 of 4). Of a named credential and a callout, nothing.

The run also showed three pairs that nothing of Phase 3 reads: the page `InvoiceList` to `Invoice__c.Amount__c` and to
`Invoice__c`, which a merge field of a column and the records of the table name, and the Aura component `invoicePanel`
to `Invoice__c.Status__c`, which the path of an expression names. Reading them was option (c) of Q1 of the plan, which
the maintainer did not choose, and pass mark 3 asks that no pair the API reports from these types be missing. The
maintainer chose on 26 November 2026 that such pairs are counted apart, with a reason.

## Decision

**The rows of the Dependency API from classes, triggers, Lightning web components, Aura components and Visualforce
pages are compared at the level of the class or the component, and a pair to a field or an object from a page, or to a
field from an Aura component, that the analysis lacks is counted apart as one this version does not read.**

That a pair an expression names is counted apart is what the maintainer chose. The statements below are choices of the
author of this record. The maintainer can strike any of them.

1. **Compared before read.** The analysis has a second list, `compared`: the types whose rows the cross-check compares.
   It holds those of `types`, the list an answer reads, and the five types above. `types` stays as it is until part D
   of work package 7 takes Apex into the answers: until then an answer names the five types among those it does not
   cover. The list is not stored. Every analysis makes it again, and its comparison is what is stored. A row from a
   type of neither list, such as a Visualforce component or a layout, is counted in `rowsNotAnalysed` as before.
2. **A class answers for its members.** A row names a class or a trigger, never a member. A reference of a member, an
   inner class with its members included, is compared as one of the class around it, and a reference to a member as
   one to its class. A reference within one class is no pair. This is the rule the cross-check already had for the
   elements of a flow.
3. **A component that was read has attributes.** The cross-check compares the rows of a component that the analysis
   read, and it knew this by the attributes of a component, which a bundle and a page did not have. A Lightning web
   component, an Aura component and a page of which a reader read a file now has an empty set of attributes. One
   without a file a reader takes has none, as before. The coverage of a snapshot then counts them as analysed in its
   table of types: for the fixture project, 2 Lightning web components, 1 Aura component and 2 pages.
4. **The kinds the API does not report from Apex** get a reason and are not listed, by what run 31 showed: a pair that
   only a text names, `name-in-text`, which a flow had already; one to a named credential, `credential` (record
   [0097](0097-callouts-and-named-credentials.md)); and two kinds of pairs between classes, by what `extends` and
   `implements` say, also through other classes. A pair to a class below the class it is from, or below another class
   or interface the class refers to, is the new `override`: a call of a method of the class above can reach the
   override below. Run 31 showed it of a base class that calls its own virtual methods, and the same is taken to hold
   of a call through an interface or through another class. A pair to a class above another class the class refers
   to is the new `inherited`: run 31 showed that the API reports the class below where the code calls a method that
   the class above declares. A reason only decides whether a pair only OrgLens has is listed or counted, and never
   hides a pair Salesforce reports, so these two ask for no more than the classes. Standard fields and standard
   objects keep their reasons, as from any component. The two pairs of run 31 that are of a kind the API reports, the field of `DynamicAccess` and the object
   that `ParserTorture` names only as the type of a `when`, stay among the pairs only OrgLens has, where a reader sees
   them.
5. **The kinds the API does not report from a component**: a field that only an attribute names, from a Lightning web
   component or an Aura component, gets the new reason `field-attribute`. Nothing else of a component or a page gets a
   reason. The fixture has no pair that only a string of the JavaScript of an Aura component names, so whether the API
   reports one is not known, and such a pair is listed as one only OrgLens has.
6. **The pairs this version does not read** are the new list `notRead`: a pair the analysis lacks, from a page to a
   field or an object, or from an Aura component to a field. It holds what a merge field of a page and the path of an
   expression of an Aura component name. Such a pair is no issue, and `pairs` is the sum of `agreed`, `coveredByPart`
   and the lengths of `missed` and `notRead`. An Aura component names an object as the type of an attribute, which is
   read, and a class that a page or an Aura component names in an expression, as an action does, is no field and no
   object: the test org reported neither from an expression, and both stay `REFERENCE_MISSED`. A page names the object
   of its standard controller, which is read too, and would be counted here if the reader missed it: the tests of the
   reader of pages hold it.
7. **A pair missed from a type that an answer does not read is a warning.** `REFERENCE_MISSED` keeps the severity
   `error` where the pair is from a type of `types`, and has the severity `warning` where it is from one of the five
   types above, with a message that says that an answer counts the type as not analysed yet. An error makes the
   analysis incomplete, so every answer from the snapshot would say that it may miss something, with the exit code 5,
   for a type the answer already names as not analysed. The warning keeps its target, and bears on an answer about
   what refers to a component where the answer holds the target or a part of it, and on an answer about what a
   component refers to where the walk went from the component the pair is from or from a part of it: a row names a
   class, never the member a reference is from or to. This changes points 1 and 5 of record
   [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md). When part D of work package 7 takes a type into
   `types`, a pair missed from it is an error, without a change of this rule.
8. **The text says it.** The line of the compared rows ends with "missed 2, and does not read 3." where a pair was not
   read. The missed pairs that are errors, those that are warnings and the pairs not read follow in three lists, each
   under a line that says what they are. The tool of "Live org" names the pairs not read as it names the pairs that
   were missed, and fails a run on a missed pair of either severity.
9. **The mock org follows run 31.** The rows that the helper of the tests writes for the fixture project are those the
   test org reported, with the six pairs of the types of Phase 3 that the key does not hold. A test takes a reference
   out of a class and finds the warning `REFERENCE_MISSED`, which an impact answer about the field counts, and one
   about another field does not.

## Consequences

- The cross-check now compares 327 rows of the mock org where it compared 138: missed 0, `notRead` 3 and 2 pairs only
  OrgLens has. On the test org it is not verified. Of the pairs of the key from these five types, run 31 reported 183,
  and its log names each. Of the 8 pairs it reported from them beyond the key, it names 6. The other 2 have a component
  outside the fixture project: what they are, and what the analysis finds in the 4 classes of the test org outside the
  project, is not known. A run of "Live org" after this change says it. A pair it misses there is `REFERENCE_MISSED`,
  a warning of the analysis while `types` lacks these types, and fails the run.
- This changes the point of record [0045](0045-the-cross-check-of-a-snapshot.md) that only the types the analysis read
  are compared, and point 7 of record 0084, point 5 of record 0094, point 6 of record 0095 and point 9 of record 0096:
  the rows from those types are compared. It changes the last sentence of point 10 of record 0097: the pairs of a class
  to a named credential now show among the reasons, as those of a named credential.
- This changes the contract of the commands `snapshot`, `analyse` and `coverage`: the comparison has the field `notRead`
  and three more values of `reason`, `REFERENCE_MISSED` can be a warning, the text has two more lists, and the table of
  types counts the components and pages that were read. The schema of the output, `docs/cli.md` and a changeset say so.
  Nothing of the contract is fixed before the first version without a pre-release part (record
  [0053](0053-a-pre-release-is-published-on-npm.md)).
- A comparison an earlier version stored has no `notRead`. It is shown as one this version cannot read, with the
  command that compares again, as a comparison without `rowsOtherVersion` is (record
  [0067](0067-a-row-from-a-flow-is-compared-by-its-version.md)). `orglens analyse` compares again from the rows the
  snapshot holds, without the org.
- Answers cover no more: `types` is as it was, and part D of work package 7 decides what an answer covers. An answer
  counts a warning `REFERENCE_MISSED` where it bears, and a pair missed from these types changes no exit code of
  `snapshot`, `analyse` or `impact`.
- This changes points 1 and 5 of record 0074 for one code: a `REFERENCE_MISSED` that is a warning bears by both ends
  of its pair, where every other warning bears by its component or its names.
- The reasons `override` and `inherited` rest on one pair each of the fixture, and `field-attribute` on four. A larger
  org can show other kinds the API does not report, which are then listed as pairs only OrgLens has, and are no
  error.
