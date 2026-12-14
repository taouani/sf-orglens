# 0201. A field of an aggregate query is counted by the query

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0172](0172-a-field-of-the-object-of-an-aggregate-query.md), in point 2: a query of the object that gives
  rows of `AggregateResult` stands for the pair Salesforce reports to `AggregateResult`

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its latest snapshot left an error `REFERENCE_MISSED` from an Apex class
of the org's own to a field of an object. A script of the maintainer printed the rows of the Dependency API from the
class by type and the lines of the class that name the field. The class queries the object with `GROUP BY` and `HAVING
COUNT(Id) > 1`, and its select list names a field of that name through a lookup of the object, the form record
[0172](0172-a-field-of-the-object-of-an-aggregate-query.md) counts in `ofAggregate`. The code declares a list of
`AggregateResult` too, but no row of the class names `AggregateResult`, and record 0172 counts the pair only where
Salesforce reports a pair from the class to `AggregateResult` as well. Why Salesforce reported none for this class is
not known `[unverified]`: the snapshot also had answers of the API that were cut off.

The pair is no dependency the analysis misses: the code does not read the field, as record 0172 explains. It is an
error with a known reason, which makes the analysis of the org incomplete, and it was on the list of corrections of work
package 5 that the maintainer was told of. What is wrong is that the reason depends on a row Salesforce does not always
give, where the analysis can see the query itself.

## Decision

**The read of the object of a query that gives rows of `AggregateResult` says so (`attrs.aggregate`), and the
cross-check counts a pair in `ofAggregate` where such a query in brackets reads the object of the field, or Salesforce
reports a pair from the class or the trigger to `AggregateResult`, as before. The other conditions of record 0172
stay.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **A query gives rows of `AggregateResult`** where its select list has an aggregate function or it groups its rows, as
   the reader of Apex says (`gives` of the model of a query, `extraction/apex-syntax.ts`). `COUNT()` gives a number, not
   rows, and gives no mark. The `reads` of the object of such a query has `attrs.aggregate` `true`, also for a query of
   a text, and nothing else of the reference changes.
2. **Only a query in brackets counts**, as the other conditions of record 0172 read references with the `via` `soql`
   only: a query of a text that gives rows of `AggregateResult` is marked, and makes no pair counted.
3. **The query must read the object of the field of the pair.** A query of aggregates of another object, beside a query
   of records of the object, does not stand for the row: Salesforce reports the field of the object of the aggregate
   query. The references need not be of one query, as in record 0172, since a row names a class.
4. **The row to `AggregateResult` still counts.** Where Salesforce reports it, the pair is counted as before, so no pair
   that record 0172 counted moves.

## Consequences

- The pair of the maintainer's org is counted in `ofAggregate`, and is no issue `[my reading]`: the lines the script
  printed show the form record 0172 counts. Its next snapshot will show it.
- The fixture project holds such a query (`InvoiceLineTally`), whose read of the invoice line is now marked. Key v5, the
  golden files and the rows of the Dependency API that the tests give for the project do not move: no test compares the
  attributes of that reference, and those rows report the pair to `AggregateResult` as the test org did in run 58.
- The reads of the objects of the aggregate queries of the public codebases are marked too. No count of them moves: the
  tests count references, not their attributes.
- A comparison stored before this record keeps what it counted. `orglens analyse` analyses again and compares again.
- Not done: a pair from a query of a text, and one through a standard relationship, which has no file of a field that
  says where it leads, stay in `missed`, as in record 0172.
