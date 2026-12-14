# 0201. A field of an aggregate query is counted by the query

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0172](0172-a-field-of-the-object-of-an-aggregate-query.md), in point 2: one query in brackets that gives
  rows of `AggregateResult` must read the object, the lookup and the field of the same name, and the pair Salesforce
  reports to `AggregateResult` is neither needed nor enough

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its latest snapshot left an error `REFERENCE_MISSED` from an Apex class
of the org's own to a field of an object. A script of the maintainer printed the rows of the Dependency API from the
class by type and the lines of the class that name the field. The class queries the object with `GROUP BY` and a
`HAVING` condition, and its select list names a field of that name through a lookup of the object, the form record
[0172](0172-a-field-of-the-object-of-an-aggregate-query.md) counts in `ofAggregate`. The code declares a list of
`AggregateResult` too, but no row of the class names `AggregateResult`, and record 0172 counts the pair only where
Salesforce reports a pair from the class to `AggregateResult` as well. Why Salesforce reported none for this class is
not known `[unverified]`: the snapshot also had answers of the API that were cut off.

The pair is no dependency the analysis misses: the code does not read the field, as record 0172 explains. It is an
error with a known reason, which makes the analysis of the org incomplete, and it was on the list of corrections of work
package 5 that the maintainer was told of. What is wrong is that the reason depends on a row Salesforce does not always
give, where the analysis can see the query itself. Record 0172 also takes the three references it reads from any query
of the class, since a row names a class: a class with a query of aggregates and the same names in another query has its
pair counted, though Salesforce reports the field for the query of aggregates that names a field of that name.

## Decision

**Each reference of a query in brackets that gives rows of `AggregateResult` holds the place of the object of the query
(`attrs.aggregate`), and the cross-check counts a pair in `ofAggregate` where one such query reads the object of the
field, a lookup field of it that leads to another object, and the field of the same name of that object. The pair to
`AggregateResult` is neither needed nor enough. The other conditions of record 0172 stay.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **A query gives rows of `AggregateResult`** where its select list has an aggregate function or it groups its rows, as
   the reader of Apex says (`gives` of the model of a query, `extraction/apex-syntax.ts`). `COUNT()` gives a number, not
   rows, and gives no mark. Each reference with the `via` `soql` of such a query has `attrs.aggregate`, the place of the
   name after `FROM` in the file, `line:column`: the read of the object, of each field of each clause, and of the lookup
   a path goes through. What the query binds is code, and a subquery of its filter or of its select list is a query of
   its own: their references have no mark. Nothing else of a reference changes.
2. **Only a query in brackets is marked.** A query of a text can be several texts, and two texts that name one field at
   one place give one reference, so a mark would say which text was read first. A query of a text gives no mark, and its
   pair stays in `missed`, as in record 0172.
3. **One query must read all three.** Salesforce reports the field of the object of the query of aggregates where that
   query names a field of that name through the lookup, so references of two queries do not show it, though a row names
   the class: the marks name the query. This changes point 2 of record 0172, which says that the references need not be
   of one query.
4. **The row to `AggregateResult` is neither needed nor enough.** Where Salesforce reports none, the query stands for
   it. Where it reports one and no such query reads the three, the pair stays in `missed`, which record 0172 counted
   where the three were of different queries or of a query of records. The two cases that were measured are one query
   each: the class of run 58 of "Live org" (`InvoiceLineTally`) and the class of the maintainer's org `[my reading]`, of
   the lines the script printed. The comparison of the latest snapshot of that org counted no pair in `ofAggregate`, so
   none of it moves back.

## Consequences

- The pair of the maintainer's org is counted in `ofAggregate`, and is no issue `[my reading]`: the lines the script
  printed show the form record 0172 counts, in one query. Its next snapshot will show it.
- The fixture project holds such a query (`InvoiceLineTally`), whose references are now marked: the invoice line, its
  lookup to the invoice and the status of the invoice. So are those of the queries of aggregates of
  `InvoiceTriggerHandler` (`SUM` with `GROUP BY` and `HAVING`) and of `ParserTorture` (`AVG`). Key v5, the golden files
  and the rows of the Dependency API that the tests give for the project do not move: no test compares the attributes
  of those references, and the mock org reports the pair of `InvoiceLineTally`, which the cross-check counts as before.
- The references of the queries of aggregates of the public codebases are marked too. No count of them moves: the tests
  count references, not their attributes.
- A comparison stored before this record keeps what it counted. `orglens analyse` analyses again and compares again.
- Not done: a pair from a query of a text, and one through a standard relationship, which has no file of a field that
  says where it leads, stay in `missed`, as in record 0172.
