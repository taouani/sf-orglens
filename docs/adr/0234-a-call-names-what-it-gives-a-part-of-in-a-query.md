# 0234. A call names what it gives a part of in a query

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (a fault that the reviews of record 0233 found while a later part of work package 5 of the correctness
  gate (`docs/plans/correctness-gate.md`) was built, which the gate corrects because the analysis missed references
  without a word of it, and the choices the author made in correcting it, which the maintainer can strike)
- Changes: [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), in rule 4: what fills a part that is not known is
  chosen by what follows all the parts that stand at one place;
  [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 3, and
  [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md), in rule 5: a name of a query is of the caller where
  the call gives any part of it, or a name in front of it that says what it is a name of, and so is every name of a
  query that the method cannot read without what the call gives; and
  [0233](0233-a-call-says-that-it-gives-more-names-than-are-followed.md), in point 6, which left this open

## Context

Rule 3 of record [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md) says who reports a name of a text that
a method and a call of it write together: a name that holds a character of the caller is the caller's, and any other is
the method's. For a name that `get` or `put` of a record is given, the analysis does that. In a query and a search it
asked only where the name starts. So these were lost without a word, neither named by the method nor by the call:

- a name of which the method writes the first characters: `'SELECT Gre' + p + ' FROM Swatch__c'` with `use('en__c')`,
  also a field after a prefix of a namespace that the call gives as an empty text;
- a name of a text that is no query without what the call gives: in
  `'SELECT Green__c FROM Swatch__c WHERE Grey__c ' + p + ' null'` with `use('!=')`, the method says that it does not
  know the query whole, and the call, which reads it, said nothing of `Green__c` and `Grey__c`;
- a name whose meaning a name in front of it says: in `'SELECT ' + p + '.Green__c FROM Tile__c'` with
  `use('Swatch__r')`, the call named the lookup field behind `Swatch__r`, and nobody the field `Green__c` of the object
  it leads to. So it was for the fields of a subquery through a relationship that the call names, for those after `WHEN`
  of a `TYPEOF`, and for a field behind an alias.

The faults have stood since record 0091. The first two were found by the reviews of record
[0233](0233-a-call-says-that-it-gives-more-names-than-are-followed.md), the third while they were corrected.

## Decision

1. **A name of which the call gives a part.** The text is held against the text as the method reads it without the call,
   where one part that is not known stands for what the call gives at a place, also for an empty text (`withoutGiven` of
   `extraction/apex-texts.ts`). A name that holds a character of the caller, or beside which the method has such a part,
   is the caller's. It stands at the first part the call gives of it.
2. **What stands behind a name of the call.** Where the call gives a relationship or an alias in front of a name, the
   relationship of a subquery, or the relationship or an object of a `TYPEOF`, what the query names behind it is the
   caller's too, also the names the method writes (`behind`). It is what rule 3 of record 0091 says of the object of a
   query.
3. **A query that the method cannot read.** Where the text without what the call gives is not read as a query or a
   search, the method cannot say what it names, so the caller reports every name of it (`replay.every`).
4. **A part that is not known.** A name of two parts that are not known, one of them a parameter, is said at the other
   one: no call gives the whole name. Of a query that cannot be read, the `possible` reference to its object, or the
   warning, stands at the first part that is not known and is no parameter. It stood at the object, where a reference of
   another text of the same value hid it.
5. **Two parts beside each other.** What fills a part that is not known is chosen by the characters that follow it
   (record [0090](0090-the-resolver-of-apex-reads-names-in-texts.md)). Where another such part follows at once, those
   are now the characters after both. So `WHERE a + b + '__c = null'` is read as a condition of a field, where it was no
   query before.
6. **What stays as it was.** A method still names what it writes whole at the end of a text that a call can go on with:
   `'SELECT Id, Name' + more + ' FROM Swatch__c'` reads `Name`, as record 0090 reads it. Where the call goes on with the
   name itself, as in `'SELECT Gre' + p`, the method therefore has a `probable` reference to a field `Gre` that nothing
   defines, beside the right one of the call. Where a call gives the alias of an object as a part of the end of the
   query, and the method writes names with that alias, the method warns that it does not know them, and the call does
   not name them.

## Consequences

- `extraction-apex-split.test.ts` holds each form of the context, with one method, with a second one between the two,
  and in searches; an empty text; names that stay the method's; names with two parts that are not known; and the place
  of a name.
- 11,000 random programs, each a query or a search that is cut into parts that a method, a call or a method between them
  gives, were run through the analysis and held against the same query written whole or against a run of the program:
  each name is named, or the class says that some are not known. Of 1,500 of those that are cut at any character and
  hold paths through relationships, subqueries and `TYPEOF`, the analysis had lost names without a word in 513.
- Thirty-two faults were put into the change, and the tests catch twenty-eight. The other four move only the place of
  what is not known, or change nothing.
- The analysis takes no longer than before.
- On the eight public codebases nothing moves.
- The fixture project holds no such call: key v5 does not change. No org was asked.
