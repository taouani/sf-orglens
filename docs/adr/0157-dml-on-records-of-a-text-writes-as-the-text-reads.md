# 0157. DML on records of a text writes the object as the text reads it

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (issue 173, which work package 2 of the plan of the correctness gate corrects, with the choices the
  author made in it, which the maintainer can strike)

## Context

Record [0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md) writes the object of the records
that DML writes, with the `via` `dml` and `op`, at the tier of its syntax. Record
[0090](0090-the-resolver-of-apex-reads-names-in-texts.md) reads the names in a text, such as the
text of `Database.query`, and gives the records the query returns the object the text names. Its rule 5 makes a name
read from a text `probable` at most.

Issue 173 showed that the two did not meet. In

```apex
List<SObject> rows = Database.query('SELECT Id FROM Invoice__c');
update rows;
```

the query reads the object `probable`, with the `via` `text`, and the `update` wrote it `confirmed`, with the `via`
`dml`, though only the text says which object the records are of. Since record
[0130](0130-the-sharing-of-a-class-and-how-a-statement-runs.md) the same held for the records that
`getRecords()` of `Security.stripInaccessible` gives back of such records. The plan of the correctness gate asks for the
issue to be corrected, with a case of the fixture project.

## Decision

**DML on records whose object only a text names writes the object `probable` at most, as the text reads it**
(`writtenBy` of `extraction/apex-resolver.ts`).

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Which records.** The records a query of a text returns (`Database.query` and the others of record 0090), a
   record that `newSObject()` makes of the token of an object that only a text names, as
   `Schema.getGlobalDescribe().get('Invoice__c')` and `Schema.describeSObjects` give it, the record and the records
   that `getSObject` and `getSObjects` give through a relationship that a text names, and what the code reaches from
   those: the token of such a record, its describe, the token the describe gives back, and the records `getRecords()`
   of `stripInaccessible` gives back. The resolver carries the mark on the type of the value (`ofText`), and the write
   of record 0087 takes it.
2. **Where the code says the object, it counts.** A variable whose declared type names the object, as
   `List<Invoice__c> rows = Database.query(...)` or `Invoice__c one = Database.query(...)`, and a cast to such a type
   keep that type, and DML on it writes the object `confirmed`, as before: the code names the object, and Salesforce
   fails the assignment where the records are of another. Of the two ways of a condition, where one is records of a
   text and the other records of the same object that the code names, as a query in brackets, the code names it too.
   A query in brackets and a token written in the code are not texts and are not touched.
3. **Only the tier moves.** The write keeps its place, its `via` `dml`, its `op` and its `attrs.object`. A name that is
   `unresolved` stays so. The read of the text stays as record 0090 says. A field that the code names after the
   describe or the token of an object that only a text names, as `Amount__c` of
   `Schema.getGlobalDescribe().get('Invoice__c').getDescribe().fields.Amount__c`, keeps the tier it had: the code
   writes its name, and issue 173 is about the object of DML only.

## Consequences

- `extraction-apex-resolver.test.ts` holds each case of point 1 at `probable` and each of point 2 at `confirmed`, the
  two ways of a condition in both orders. The tests fail with the resolver of `main`.
- The fixture project holds the case: the class `InvoiceResaver` saves the invoices again through a query it writes
  as a text, `update` of a `List<SObject>`. Key v5 holds the read of the text and the write, both `probable`, and its
  sharing. No file that version 4 keys changed. The class adds 2 components and 2 references to the analysis of the
  project, and 1 component to what the org lists in the tests that read it. The key does not say which records a
  statement writes, so `fixture-key.test.ts` lets a write by DML of an object that the member reads through a text be
  `confirmed` or `probable`, and the tests that hold the analysis against the key hold which one it is.
- The mock org of the tests does not report the pair of the class and the object: of Apex, the test org reported no
  pair that only a text names in run 31, and whether it reports one that DML on such records writes was not measured.
  The step "read" of "Live org" lists it under the references of a kind Salesforce reports for which it has no row,
  which is no error. A run of "Live org" with the step `deploy and read` will show what the test org says.
- On the eight public codebases nothing changes: a script compared every reference and every issue of them, 286,619
  lines in all, before and after the change, and they are the same. None of them writes by DML records whose object
  only a text names. Whether a large org holds such code was not checked.
- An impact answer about the object finds such a class by the read of its text, which is `probable` and found first;
  before, it could be found by the write, `confirmed`. The tier of the answer is that of the reference it holds.
