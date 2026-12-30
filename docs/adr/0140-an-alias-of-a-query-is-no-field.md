# 0140. An alias of a query is no field

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0254](0254-a-name-stays-with-the-query-that-the-code-puts-it-in.md), in point 2: an alias that
  a text of the same class gives counts too

## Context

Record [0090](0090-the-resolver-of-apex-reads-names-in-texts.md) reads the text that `get` of a record is given as
the name of a field of the object of the record. Record [0088](0088-the-resolver-of-apex-reads-queries-and-searches.md)
reads a query in brackets, and an alias of its select list is no field there.

Apex reads an entry of the select list that has an alias by that alias: after
`[SELECT toLabel(Status__c) StatusLabel FROM Invoice__c]`, the label of the status is `invoice.get('StatusLabel')`,
and after `COUNT(Id) total` the number is `row.get('total')`. On 2026-12-08 a snapshot of a large org of the
maintainer's own choosing read such names as fields of the object of the record. The org's description of the
object lacks them, so each was a reference to nothing and the warning `FIELD_NOT_DESCRIBED`.

## Decision

**A name that `get` of a record reads gives nothing where it is an alias of the select list of a query that gives
records of the object of the record, and no file, description or short list knows a field of the object by that
name.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The model of a query keeps its aliases** (`aliases` of `Query` in `extraction/apex-syntax.ts`): the alias of each
   entry of the select list, as written, with its place. The reader of the engine and the second parser of the tests
   read them the same way. A subquery of the select list keeps those of its own list.
2. **The aliases are those of every query in brackets of the code of the snapshot that gives records**, by the object
   after its `FROM`, also in what a query or a search binds, found once at the first question (`isAlias` of
   `extraction/apex-resolver.ts`). The aliases of a subquery of the select list, at any level, count for the object its
   child relationship leads to, where the files, the description or the short lists know the relationship. A query with
   an aggregate function, or one that groups its rows, gives rows of `AggregateResult`, which are no records of its
   object (record [0110](0110-a-pair-to-a-type-that-holds-no-metadata-is-counted-apart.md)): its aliases do not count,
   and `get` of such a row is read as before. Which query gave the record is not followed: a record of the object that
   `get` reads by such a name is taken for a row of such a query.
3. **A field comes first.** Where a file, the description of the org or a short list knows a field of the object by
   the name, `get` reads the field, as before.
4. **Only `get` reads an alias.** `put` of such a name writes the field, as before, since a row gains no alias by it.
5. **It gives nothing**: no reference and no warning. The entry the alias stands for is read by its query, which
   refers to every field it names.

## Consequences

- The names of the large org that are aliases no longer refer to nothing and no longer warn. That is what the
  tests show. It is not verified on the large org yet.
- In a repository, such a name was a `probable` reference to a field that does not exist, and now gives nothing too.
- The aliases of a subquery of the select list through a child relationship that nothing knows count for no object.
- An alias in the list of fields that `RETURNING` of a search gives an object, such as `FORMAT(LastModifiedDate)
Modified`, does not count: the model of a search keeps no aliases. Such a name still reads a field, and warns where
  the description lacks it.
- An alias in the text of a query that Apex builds at run time, which `Database.query` runs, does not count, since such
  texts are read while the code is resolved. Such a name still reads a field, and warns where the description lacks it.
- In a repository, and for a field the description of the org lacks, an alias of a query that gives records hides a
  field of the same name that nothing knows, where code reads a record of that object by the name. Such an alias
  repeats the name of a field of its own object, which code rarely does.
