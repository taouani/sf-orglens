# 0230. A value that the code gives a query chooses the records of custom metadata

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (the first of three parts of a fault that work package 5 of the correctness gate
  (`docs/plans/correctness-gate.md`) found in the analysis of an org of the maintainer's, which the gate corrects
  because the analysis missed references, with the maintainer's choice of 22 December 2026 to build it, and the choices
  the author made in building it, which the maintainer can strike)
- Changes: [0223](0223-the-conditions-of-a-query-choose-the-records-of-custom-metadata.md), in points 1, 4 and 6: a
  condition that compares a field with a value the code writes, or with a parameter, chooses the records too, and the
  records that a method gives back are those its queries give; and
  [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md), in rule 4: a local variable that is declared
  with a value the code writes and never assigned again rules a way of a method out at a call, and a text that can be
  `null` rules none out; and [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 5: methods that
  call each other are worked out again in an order of their own

## Context

Record [0223](0223-the-conditions-of-a-query-choose-the-records-of-custom-metadata.md) lets the conditions of a query of
a custom metadata type choose the records whose texts the resolver of Apex follows, where a condition compares a field
with a literal value. Its point 6 lists a condition with a bind, `WHERE Kind__c = :kind`, as not read, and what a method
gives back as a list of any records of the type.

Code that keeps a table of rules in custom metadata often reads it through one method, which is handed the kind of rule:
`rulesOf('Rounding')`, `rulesOf('Duty')`. Each call gets the records of its kind. The resolver gave every call the
records of every kind, so a call for the rules of one kind read as names what the rules of the others hold.

In work package 5 of the correctness gate the maintainer showed a batch class of an org that picks the fields it empties
so: a method gives the records of a kind, a second method fills a map of the class with the names of the fields of each
object, and a third one writes them. Nothing of that is followed today, so the answer about the delete of such a field
lacks the class. The maintainer chose on 22 December 2026 to build it, in about three pull requests. This record is the
first of them: the records that a value of the code chooses. The map a method fills for its caller, and the variables of
a class that only its own code fills, come after it. They would claim the names that the records of every kind hold
without it.

## Decision

1. **The conditions that are kept.** The model of a query keeps apart, beside the conditions of record 0223, those of
   the same place in the `WHERE` that compare a field named alone by `=`, `!=` or `<>` with an expression after a colon
   (`bound` of `Query`). The second parser of the tests gives the same ones. `IN :kinds`, `LIKE :kind` and every other
   comparison with a bind are not read.

2. **What the code gives.** The value is known (`bound` of the resolver) where the expression is one of the two forms
   below. Anything else is not known, and such a condition says nothing of the records, as before: `null`, a member
   variable, a field, what a method gives back, a text that a method such as `trim` changed, a number and an id.
   - A value that the code writes: a literal text, `true` or `false`, `+` and `? :` of such literals, a constant whose
     value is built of them, or a local variable that is declared with such a value and never assigned again.
   - A parameter of the type `String` or `Boolean` of the method that is read, which the method never assigns.

3. **A value that the code writes** chooses the records as a literal value in the query does (point 2 of record 0223),
   also where it is a `DeveloperName` that no record of the snapshot has. Of a value that is one of several texts, `=`
   keeps the records that any of them lets through, and `!=` leaves none out.

4. **A parameter.** The records are of the kind that each call asks for.
   - In the method that is reported, the values that all its calls give the parameter choose, all together, where each
     is known: every call is one of the snapshot (`covered`, record
     [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md)) and gives a value of point 2, or a parameter of
     its own of which the same holds (`valuesGiven`). Otherwise every record stays.
   - What the method gives back, and what it does with a text it is handed, is read again at each call. A text that a
     field of a record holds is made there under the condition that the parameter is one of the values with which the
     query gives a record that holds the text, as a text that a branch makes is (record
     [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md)). The value is compared as a query compares
     texts (point 2 of record 0223): without the case and the white space around it, and a text with a character outside
     ASCII can be equal to any. A record that can meet the condition whatever the parameter is, such as one that gives
     the field no value, sets none.
   - A query that asks for a record by the `DeveloperName` a parameter holds gives a text that is not known where a call
     names a record that the snapshot lacks, also where another call is not known. A call whose value is not known gives
     none: it reads the texts of every record, as before.
   - Members that hand a flag on to each other in a circle, or a method that hands it to itself, get the values that the
     calls from outside the circle give. Where there is no such call, every record stays, as for a method that nobody
     calls. Where one of them is handed a text, or gives back a text or records, they are the methods that call each
     other of record 0091, of which not every call is known, and every record stays.
   - In a method that is reported, a text that a call of its own gives back under a condition on a parameter is left out
     where all its calls are known and none of them lets the condition hold. This holds of the conditions of record 0170
     too.

5. **The records that a method gives back.** A method that declares that it gives back a record of a custom metadata
   type, or a list of them, gives those of its `return` statements: where each gives records that a query chose, or
   `null`, the records of all of them, and any record of the type otherwise. A `return` of a local list only reads the
   list, so `List<Rule__mdt> rules = [SELECT ...]; return rules;` keeps its records. A call gets the records of each
   method that can run for it, with the value it gives in the place of the parameter: a value of point 2 chooses, a
   parameter of the caller is kept for the calls of the caller, and of anything else every record that the other
   conditions leave stays. It gets any record of the type where one of the methods gives any, where a method calls
   itself, also through others, where one has no body, as the method of an interface or an abstract one, and where code
   outside the snapshot can override it. A list that a statement also assigns to a variable, as in
   `return cache = [SELECT ...];`, is held by two names, and what is done by one of them is not seen by the other: it
   gives any record too.

6. **A local variable that holds one value** (point 2) rules a way of a method out at a call, as a literal text does.
   Rule 4 of record 0170 took no variable for one, since a variable can be `null` or a text that a loop builds. One that
   is declared with a value and never assigned again is neither.

7. **A fault this work met.** What a method does for its callers is worked out when it is first asked for, which can be
   in the middle of a statement of another method. A word such as `WITH USER_MODE` of its own query was then not kept,
   and `mark` said where the call stands instead of where the word stands (record
   [0130](0130-the-sharing-of-a-class-and-how-a-statement-runs.md)). A method is now worked out outside the statement
   that asks for it. The analysis before this record had the fault too, and a test holds the right place now.

8. **A text that can be `null`.** `flag ? 'a' : null` can be `null`, and `'a' + null` is a text that the resolver does
   not show. Neither rules a way of a method out at a call, nor chooses a record. An argument counts as a parameter of
   the caller, whose calls choose in turn, only where it is that parameter, or a local variable that is declared with it
   and never assigned again. `flag ? kind : null`, a variable that a branch sets to `null` and what a method gives back
   can be `null`, though the text of `kind` is the only one they show. Record 0170 went by the texts alone, and lost the
   names of the ways that `null` takes.

9. **Methods that call each other** (record 0091) are worked out again, once they are all found: three times, each after
   those it calls, from the first of them by its key on. What they give back no longer hangs on which of them was asked
   about first.
   - A method that gives records back is a link of such a circle now, as one that gives a text back was: a text that is
     handed round it is a `possible` reference to its object at the method that uses it, as record 0091 has it, and no
     name at the call.
   - A call rules out no way of a method of a circle, as rule 3 of record
     [0173](0173-a-flag-that-a-call-hands-a-method-chooses-its-ways.md) says. A call that hands on a parameter of its
     own did, through the calls of the caller, and lost the names of the ways a method takes when it calls itself.
   - Which method of a name runs can hang on a text that the circle gives back, as where the type of a record that
     `newSObject()` makes chooses it. One that is seen to run only when the circle is worked out again is taken into the
     circle where it calls back into it, and the circle into the one of a method that is still being worked out where it
     calls that. They are then worked out again together.
   - Methods that put their own texts together, as `return one(n) + one(n);`, make many more texts each time. Where they
     are more than are followed (record [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md)),
     those of the time before stay, since the names that the code writes could be among those left out.

10. **Not done.**

- `IN :kinds`, of a list or a set, and the other comparisons with a bind that point 1 leaves out.
- A bind in a query that the code runs from a text: such a query gives every record of the type (point 5 of record
  0223).
- A list of the records that is handed to a method, kept in a member variable, a set or a map, or changed: every
  record of the type.
- `getInstance(name)` with a parameter: every record of the type, as before.
- A condition that the code checks itself, as `if (rule.Kind__c != kind) continue;`.
- A circle in which a text that a method gives back chooses whether the method itself runs: what is read of it can
  still hang on which method was asked about first.
- A value that the code gives and that is known by its text alone, such as a variable that is assigned twice or the
  variable of a loop through a list of literal texts.
- The other points of the list in record 0223.

## Consequences

- The tests of record 0223 hold the forms on the same four records (`extraction-apex-conditions.test.ts`): 36 conditions
  with a bind, of which 14 choose; 29 methods that are handed the value, by one call, two, through one that is read
  before or after them, by a call that is not known, with `null`, from outside the snapshot, by nobody and by
  themselves, and a constructor that hands it to itself, which must not fail; the records that 17 methods give back,
  one, a list, a local list, through another method, by two ways, by two methods that can run for one call, and not
  where the list is changed or held by two names, where one way gives any record, where the method of an interface has
  no body, where a global class can be extended and where methods call each other; the texts that a method gives back of
  a record, by a value that is written loosely, that holds a letter with a mark, that names a record the snapshot lacks
  and that is or can be `null`; a text that two records hold; eight arguments, of which six can be `null` though the
  text of a parameter is the only one they show; and methods that call each other, declared in every order, asked about
  by another class in every order, that choose each other by the texts they give back, that put their own texts
  together, 600 in one circle, and one whose working out fails. Two expectations of record 0223 changed on purpose: a
  bind of a constant and of a local variable, and a list that a method gives back, choose now.
- 81 mutants of the rules were run against the tests of Apex, 27 of them of point 9 and of what an argument shows. The
  tests catch all but five: one that drops the flag of a condition from what tells conditions apart, where the condition
  that is kept is the narrower of the two in every order the resolver makes them, one that sets a condition on a part
  that is not known either way, and three that change the work and no answer.
- 14,500 random classes, with up to seven methods that ask for records by literals, constants, variables and parameters
  and hand each other values, flags, texts, records and lists, were analysed, each also with its methods in the opposite
  order, and held against what the code does, which the tool that writes the classes works out by itself, 12,000 of them
  before the last corrections of point 9 and 2,500 with them. None gave another answer in the other order. In three, one
  or two methods lack a field that they hand to a method of a circle (point 9), and that method says `possible`.
- 9,072 programs, of every pair of seven methods with 24 forms of an argument, on their own and through a second method,
  with the values a call can give, lack no name that the code can read. The resolver before the corrections of the
  review lacked one in 82 of the first 1,008.
- Random classes of methods that call each other: of 2,499 without conditions, six no longer name a field in one method
  that the resolver before this record named there, one of them in none, since the texts that a circle makes take the
  place of the 16 forms that are followed, and a part that is not known says so. 19 name one more. Of 4,500 with
  conditions, held against what the code does, eight lack a name, and the resolver before lacked it too. In 800 more,
  another class asks first about each method in turn: no answer moved. In 400 whose methods choose each other by a text
  they give back, two did. The tools are not kept.
- The test of the reader holds the conditions that are kept apart, and the test of the two parsers holds 13 clauses
  against the second parser, as text and in a class.
- The references and the issues of the eight public codebases were held line by line against those before this record:
  of 292,958 lines no reference moved, and 14 warnings of a query builder in PMM, whose methods call each other, say in
  other words what is not known of a query (point 9). NPSP and EDA hold conditions of this form on custom metadata: with
  a constant or a local variable in their tests, and with a parameter in the methods that read the mappings and the
  checklists of the one and the products of the other. No name that their code reads comes from those records. So the
  tests are the proof, and nothing of the org of the maintainer's changes until the two records that follow this one are
  built, except where a class reads the records of a kind without a map.
- An answer about the delete of a field no longer holds a method that asks for the records of another kind. Where a
  record is left out that the org gives the query, a reference is missed: a record is left out only where the code
  writes the value and the file of the record holds another one.
- `mark` of a statement can move to the word it is about (point 7).
- The time of an analysis: a class with 100 calls that each ask for one of 1,000 records by its name takes 3.4 s, where
  it took 4.6 s. Methods that call each other are worked out four times, where they were once: a class of 200 methods
  that each hand a flag on to every other one takes 3.1 s, where it took 1.9 s.
- No output changes its shape.
