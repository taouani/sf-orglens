# 0234. A call says of a query what the method does not say

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (a fault that the reviews of record 0233 found while a later part of work package 5 of the correctness
  gate (`docs/plans/correctness-gate.md`) was built, which the gate corrects because the analysis missed references
  without a word of it, and the choices the author made in correcting it, which the maintainer can strike)
- Changes: [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), in rule 4: what fills a part that is not known is
  chosen by what follows all the parts that stand at one place, and a part of a text that is not known is said beside a
  reference to the object at the same place; [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 3,
  and [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md), in rule 5: of a query or a search that a call
  reads again, the caller reports each name and each warning that the method does not report itself;
  [0130](0130-the-sharing-of-a-class-and-how-a-statement-runs.md), in point 7: a word of `WITH` is marked in the file of
  the method also where the method cannot read the query, and a mode that only the call gives is told at the call;
  [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md), in rule 4: a member that is reported reads a
  query of a method again only in the ways that its own calls take;
  [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md), in point 3: what `String.join` puts between the items
  is filled with what the call gives; and [0233](0233-a-call-says-that-it-gives-more-names-than-are-followed.md), in
  point 6, which left this open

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
  it leads to. So it was for the fields of a subquery through a relationship that the call names, for those of a
  `TYPEOF`, and for a field behind an alias;
- a name that the method takes for something else: in `'SELECT Id, ' + p + ' Green__c FROM Swatch__c'` with
  `use('Red__c,')`, the method took `Green__c` for the alias of a field it does not know;
- a name between two items of a list, where a call gives what `String.join` puts between them: it was not filled, so the
  name was lost, or the parameter of the same number of the member that calls was taken for it.

The faults have stood since records 0091 and [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md). The first
two were found by the reviews of record [0233](0233-a-call-says-that-it-gives-more-names-than-are-followed.md), the
others while those were corrected.

The first way to correct them was to work out, for each name, whether the call gives a part of it or of what stands in
front of it. The first review of that found six more forms it did not see, and names that both the method and the call
gave.

## Decision

1. **What the method says is asked of the method.** Where a call reads a query or a search of a method again, the
   analysis reads the text as the method knows it and keeps what the method says of it: each reference, by its kind, its
   target, whether it is only `possible` and how the statement runs, and each warning, by its code, message and details
   (`sayingOf` of `extraction/apex-resolver.ts`). The call reports everything that is not among them. So a name is not
   left to a method that does not name it, whatever the reason is.
   Of a text that cannot be read as a query, the call says so wherever it gives characters of it, whatever the method
   says: what it gives is lost with the text. That is as record 0091 has it.
2. **What does not count as said.** What the method says of a parameter that its calls give a text for: such a parameter
   has no place in the method's code, and the calls answer for it. A parameter of another type, as a number or an `Id`,
   stays a part that the method does not know, and says so (`withParams` of `extraction/apex-texts.ts`). Nor does what
   stands on a way of the method that none of its calls takes: where another method gives that text back, it is not
   reported at all (record [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md)).
3. **A method between the two.** A method that hands the text on to another says of the query what it can read of it
   itself. A call of it leaves out what either of the two says. It reads the query only in the ways that its own calls
   take, also where it hands on a flag that chooses them, as point 2 of record
   [0173](0173-a-flag-that-a-call-hands-a-method-chooses-its-ways.md) says and the analysis did not do for a query that
   a call reads again.
4. **Where a name stands.** At the call, a name stands at the first character of it that the call gives, and at the call
   itself where the method writes the whole name.
5. **A part that is not known.** A name of two parts that are not known, one of them a parameter, is said at the other
   one: no call gives the whole name. Of a query that cannot be read, the `possible` reference to its object, or the
   warning, stands at the first part that is not known and is no parameter, or where there is none at the first
   parameter whose calls do not say what they give. A `possible` reference that stands for such a part is kept beside a
   reference to the object at the same place, which hid it.
6. **Two parts beside each other.** What fills a part that is not known is chosen by the characters that follow it
   (record [0090](0090-the-resolver-of-apex-reads-names-in-texts.md)). Where another such part follows at once, those
   are now the characters after both. So `WHERE a + b + '__c = null'` is read as a condition of a field, where it was no
   query before.
7. **What `String.join` puts between two items** is the method's, but for a parameter in it, which is what the call
   gives.
8. **The words of `WITH`.** The mode that a word of `WITH` says is marked where the method writes the word, or the first
   piece of it, with its file. That holds also where the method cannot read the query, and for each way a query is put
   together, at the word of that way (`marked` of `extraction/apex-texts.ts`; record
   [0130](0130-the-sharing-of-a-class-and-how-a-statement-runs.md)). A part that is not known gives no mode: the word
   that fills it is not in the code. Where only the call gives the mode, as in
   `'SELECT Red__c FROM Swatch__c WITH ' + mode`, the method names what the query reads without a mode, and the call
   names it again with the mode.
9. **A path that is not followed.** Of the names after a relationship that is not followed, the method says those it
   writes, and the call those that it gives after them, with the ones in front. All that a method writes stands at the
   call, so what is said of two names there has one place: warnings of one code at one place are told apart by what they
   say. Paths that are not followed at one place stay one warning, which holds the names of each.

## What stays as it was

A method still names what it writes whole at the end of a text that a call can go on with:
`'SELECT Id, Name' + more + ' FROM Swatch__c'` reads `Name`, as record 0090 reads it. Where the call goes on with the
name itself, as in `'SELECT Id, Gre' + p + ' FROM Swatch__c'`, the method therefore has a `probable` reference to a
field `Gre` that nothing defines, beside the right one of the call. In the same way, of
`'SELECT o.Green__c FROM Swatch__c ' + p` with `use('o')` the method takes `o` for a relationship that nothing knows,
with a warning, and the call names the field. And of `'FIND {x} RETURNING Tile__c(Blue__c' + p + ', Grey__c)'` with
`use('), Swatch__c(Red__c')` the method takes `Grey__c` for a field of `Tile__c`, and the call names it as the field of
`Swatch__c` that it is.

A name that is cut at the edge of a loop is still lost without a word: where a loop puts `', '` between the items of a
list, and the text around the loop writes the start of the first name or the end of the last one, no round holds that
name whole. It is the gap that point 9 of record [0232](0232-a-loop-is-read-again-with-what-an-earlier-round-left.md)
names, of a name that several rounds put together.

## Consequences

- `extraction-apex-split.test.ts` holds each form of the context, with one method, with a second one between the two,
  and in searches; an empty text; names that stay the method's; ways that no call takes; parts that are not known; the
  place of a name; the words of `WITH`; and paths that are not followed.
- 19,700 random programs, each a query or a search that is cut into parts that a method, a call or a method between them
  gives, some of them with a part that nobody knows, were run through the analysis and held against the same query
  written whole or against a run of the program: each name is named, or the class says that some are not known. A name
  that the program does not read is claimed in 250 of them. Those that were looked at are names that a method writes
  itself: whole at the end or the start of a part, as described above, or on a way that none of its calls takes. Of
  1,500 of such programs that are cut at any character and hold paths through relationships, subqueries and `TYPEOF`,
  the analysis had lost names without a word in 437, and it had claimed such a name in 70, where it does so in 72 now.
- In 4,500 more programs, the ways of a query hang on a text and a flag that up to two methods hand on. Each name that a
  run reads is named, and each name and each mode that a call or a method between names is one of a run. Of 1,500 of
  them, the analysis had named a mode that no run has in 21.
- Sixty-seven faults were put into the change, and the tests catch fifty-six. The other eleven change nothing that the
  author could make visible.
- NPSP, the largest of the public codebases, is analysed in 14 to 15 seconds where it took 13 to 14. A method that puts
  a query of 254 fields together on 16 ways, called 300 times with a part of it, takes 11 seconds where it took 10, and
  the calls name what they had left out.
- Of the eight public codebases, six do not move. In NPSP, 21 `possible` references to objects are new, each of a query
  that holds a part nobody knows, which the reference to its object hid, and four warnings of tests that give a method
  the name of an object that is not known. In PMM four such warnings are new, of a search. No reference is gone.
- The fixture project holds no such call: key v5 does not change. No org was asked.
