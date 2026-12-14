# 0172. A field of the object of an aggregate query, and AggregateResult on the list of the objects

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (a known gap that work package 2 of the plan of the correctness gate reads once the test org shows it,
  and a correction of record 0168 that run 58 of "Live org" showed, with the choices the author made in both, which the
  maintainer can strike)
- Changes: [0168](0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md), in point 5 and in its consequence about
  `AggregateResult`: the list of the objects of an org makes neither `AggregateResult` nor `Name` an object
- Changed by: [0201](0201-a-field-of-an-aggregate-query-is-counted-by-the-query.md), in point 2, as a choice of its author: one query in brackets that gives rows of `AggregateResult` must read the object, the lookup and the field of the same name, and the pair Salesforce reports from the class or the trigger to `AggregateResult` is neither needed nor enough

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) lists the pairs that the Dependency API
of a large org of the maintainer's own choosing reported and the analysis lacked. One kind of them is "a field of the
object of an aggregate query, which the code reads only through a relationship", which the plan takes for Salesforce's
own `[my reading]`. Work package 2 of the plan says: "A pair from Apex to a field of the object of an aggregate query,
which the code reads only through a relationship, gets a reason of the cross-check once a case of the fixture shows that
the test org reports such a pair, as record 0110 did for `AggregateResult`."

The fixture project holds the case since pull request 229: the class `InvoiceLineTally` counts the lines of invoices by
the status of their invoice,

```apex
SELECT Invoice__r.Status__c, COUNT(Id)
FROM Invoice_Line__c
GROUP BY Invoice__r.Status__c
```

and a line has a field `Status__c` of its own, which the query does not name. Key v5 holds the status of the invoice at
lines 8 and 10, and the negatives "The line has a field of the same name" for the status of the line at both.

Run 58 of "Live org" deployed the class on 11 December 2026 at `7981557` and read the test org
([test-org.md](../research/gate/test-org.md), section 8). The Dependency API reported six pairs of the class: the object
of the lines, the lookup of the line to its invoice, the status of the invoice, the invoice, which the analysis has
through its status, `AggregateResult`, and the status of the line. The last is the only pair of the run the analysis
missed, so the analysis of the test org was not complete. The case is measured: Salesforce reports a field of the object
of an aggregate query that has the name of a field the query reads through a relationship, and the code does not read
it.

Run 58 showed a second thing. The test org lists `AggregateResult` on the list of its objects `[my reading]`, which
record 0168 takes for an object every reader knows (point 5). The read step does not print the name, as it prints only
the objects the mock org lists, and the reading follows from two things it does print: the cross-check counted no pair in
`noMetadata`, and the comparison named references to an object outside the fixture project, both below. From this
version on, the read step says on a line of its own whether the list holds the type of the rows of a query with an
aggregate function, without naming it. Record 0168 left that open: "Whether `AggregateResult` ... is on the list of
an org is not known `[unverified]`. Where it is, `List<AggregateResult>` refers to it, and the pair the Dependency API
reports to it is agreed instead of counted in `noMetadata`." So in run 58 the cross-check counted 0 pairs in
`noMetadata`, where run 54 counted 2, and the comparison of the test org with a snapshot of the fixture project
named, for `InvoiceLineTally`, `InvoiceTriggerHandler` and `ParserTorture`, references only the org holds: `uses-type`
and `reads` to an object that the step does not name, as it is no component of the fixture project. A snapshot of a
repository has no such reference, since nothing there makes `AggregateResult` an object. A reference to it is one to a
component no snapshot can hold, which an answer for `--outgoing` from such a class counts as one the snapshot does not
hold `[my reading]`, and record [0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md) gives nothing for it on
purpose.

## Decision

**A pair Salesforce reports from a class or a trigger to a field of an object, which the analysis lacks, is counted in
the field `ofAggregate` of the cross-check, and is no issue, where Salesforce reports a pair from the same class or
trigger to `AggregateResult`, and the analysis has from it references of a query to that object, to a lookup field of it
that leads to another object, and to a field of the same name of that other object. The list of the objects of an org makes neither `AggregateResult` nor `Name`
an object.** The analysis makes no reference for the field.

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The gate reads the pair by counting it, not by a reference.** The code does not read the field, and key v5 says so
   at both places. A reference to it would put the class into every answer about the field of the line, which a change
   of that field does not touch.
2. **Four conditions, all on what is known of the class** (`aggregateOf` of `engines/cross-check.ts`). Salesforce
   reports a pair from the class or the trigger to `AggregateResult`, which it does for code that names the type of the
   rows of a query with an aggregate function (record
   [0110](0110-a-pair-to-a-type-that-holds-no-metadata-is-counted-apart.md)). The analysis has a reference with the `via`
   `soql` from it to the object of the field. It has one with the `via` `soql` to a lookup or master-detail field of that
   object, whose own component refers to another object with the `via` `lookup`. And it has one with the `via` `soql` to
   a field of that other object whose name, without the object, is that of the field. That is how a query reads
   `Invoice__r.Status__c` of a line: the lookup of the line and the status of the invoice. A row names a class and not a
   member of it, so the references need not be of one query: the cross-check compares at the level of the class (record
   [0100](0100-the-cross-check-compares-apex-components-and-pages.md)).
3. **The relationship is checked through the file of a lookup field.** A standard relationship, such as
   `Account.Owner`, can have no file of a field that says where it leads, and a pair of this kind through it stays in
   `missed`. Run 58 measured the case of a custom lookup only, and the rule holds no more than that.
4. **A pair is counted there only where the analysis lacks it**, after the pairs it has, those it has through a part of
   the object, those an expression names, those to a type that holds no metadata, those through a lookup and those
   through an application.
5. **`pairs` is the sum of `agreed`, `coveredByPart` and the lengths of `missed`, `notRead`, `noMetadata`,
   `throughLookup`, `byApplication` and `ofAggregate`.** In `--json` the field is always there, as a list of pairs with
   `from` and `to`, sorted as the others are. A comparison stored by an earlier version has no `ofAggregate`: it is read
   with the field empty, and such a pair stays in its `missed` until `orglens analyse` compares again, as records 0110,
   [0159](0159-a-flow-reaches-the-object-of-a-lookup-through-the-field.md) and
   [0160](0160-the-pages-an-application-assigns-are-read.md) say of their fields. The description of `pairs` in the
   schema did not name `byApplication`, which `docs/cli.md` did, and both now name every field.
6. **The text output** adds to the sentence of the counts that the analysis "counts apart N to a field of the object of
   an aggregate query, which the code does not read", and lists the pairs below it with a sentence that says why they
   are no error: the code reads a field of the same name through a lookup of that object in a query, and not this one. The read step of "Live org" says it in its sentence and prints each such pair of the fixture project on
   a line of its own, `- of an aggregate query  <class> -> <field>`.
7. **The list of the org does not make `AggregateResult` or `Name` an object** (`NO_METADATA_OBJECTS` of
   `extraction/model.ts`). The model leaves them out of the list of the org, so `isObject`, `knowsObject` and
   `listedOnly` say of them what they say without the list, and the cross-check takes its list of the objects that hold
   no metadata from there. `object()` of the model still gives a key for either, as for any name it is handed, which is
   external where no file and no description defines it: the resolver of Apex asks `knowsObject` first and gives
   nothing for a name it does not know (record 0087). Record 0168 says in point 8 that an org lists `Name`. Whether the test org does is not shown
   by run 58 `[unverified]`: the read step names only the objects the mock org lists. It holds no metadata either, and
   is left out on the same ground.
8. **The mock org reports what run 58 showed.** It reports the pairs of `InvoiceLineTally` to `AggregateResult`, to the
   invoice and to the status of the line besides those of the key, and its list of objects holds `AggregateResult`.

## Consequences

- With this version, the analysis of the test org that run 58 read would count the three pairs to `AggregateResult` in
  `noMetadata`, the status of the line in `ofAggregate`, and miss nothing `[my reading]`. The next run with the step
  `read` shows it, and says whether the list of the org holds `AggregateResult`. The comparison of the test org with the
  fixture project no longer names references to `AggregateResult` that only the org holds.
- A class that runs a query with an aggregate function and misses a field of the object of a query that has the name of
  a field it reads through a lookup of that object, in a query elsewhere in the class, has the miss counted here: the
  API names only the class. Such a miss can hide a field the code does read. A pair of this kind through a standard
  relationship stays in `missed`. The org of the maintainer shows in work package 5 how many of its pairs of this kind
  move out of `missed`.
- A pair to a field of the object of an aggregate query whose name the code reads through no lookup of that object
  stays in `missed`, and so does one from a type other than a class or a trigger.
- `engines-cross-check.test.ts` holds the field, with a class and a trigger and seven cases that stay missed (no pair to
  `AggregateResult`, the object or the field read other than by a query, the field of the same name read with no lookup,
  a lookup that leads to another object, a field of another name, and a Lightning web component),
  `extraction-model.test.ts` the two names on the list of an org, `org-descriptions.test.ts` a snapshot of the mock org
  whose list holds `AggregateResult`, and `org-cross-check.test.ts` a stored comparison without the field.
  `packages/cli/test/cross-check.test.ts` holds the text and the JSON.
