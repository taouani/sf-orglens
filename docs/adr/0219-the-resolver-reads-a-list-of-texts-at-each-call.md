# 0219. The resolver reads a list of texts that a method is handed at each call of it

- Status: Accepted
- Date: 2026-12-20
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in an
  answer about an org of the maintainer's, which the gate corrects because the analysis missed a reference, with the
  maintainer's choice of 20 December 2026 to build it, and the choices the author made in building it, which the
  maintainer can strike)
- Changes: [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rules 2 and 5: a list, a set or an
  array of texts that a method only reads is read again at each call, with the list the call gives; and
  [0180](0180-the-resolver-follows-the-items-of-a-joined-list.md), in points 2 and 8: a call of a method of the snapshot
  that only reads a list does not let it go, and the variable of a loop through a list that is followed holds each item
- Changed by: [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md), in point 4: the variable of
  a loop holds at most 16 forms of texts, and at most 1,024 texts of one form, so it holds each item that a record of
  custom metadata gives a list, also of a list of more than 15 of them; and
  [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md), in points 1, 2 and 7: a method that adds to the list it
  is handed is followed too, the list then holds what the method adds, and a map of lists is handed on as a list is; and
  [0232](0232-a-loop-is-read-again-with-what-an-earlier-round-left.md), in points 3 and 4: a later round of a loop is
  read, so a list that it changes gives the items it holds then, and no longer also a part that is not known; and
  [0233](0233-a-call-says-that-it-gives-more-names-than-are-followed.md), in point 3: a call that gives a list of more
  names than are followed says that there are others; and
  [0234](0234-a-call-says-of-a-query-what-the-method-does-not-say.md), in point 3: a parameter in what `String.join`
  puts between the items is what the call gives; and
  [0235](0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md), in point 2: a list or a map that a
  variable of a class keeps can be handed to a method too

## Context

Record 0180 follows a list of texts that a member declares with a value and only fills in, and record 0217 the lists
of a map of texts. Both let a list go where the code hands it to a method, since the method can change or keep it, and
rule 5 of record 0091 reads again at each call only a text handed as a `String`, not a list.

In work package 5, the maintainer asked what refers to a custom field of the contact, for its delete, in a snapshot of
an org. Record 0217 corrected one method of the class that the answer missed. A second method of the class reads the
records of a custom metadata type with a query, adds the name of a field that each record holds to a list it declares,
and hands the list to another method of the class. That method goes through the list in a loop and reads each field it
names on two records with `get`, to tell whether a record changed. With the list handed on, the method that reads the
fields did not know them, and the answer did not hold the class: a delete of the field breaks such a class when it
runs, which an answer judges `breaks` (rule `Apex`, `text`, of `RULES`).

## Decision

1. **Which parameters are read at each call.** A parameter of a method of the snapshot, with a body, whose type is a
   list, a set or an array of `String` or `Object`, where the method only reads it: its body uses the name of the
   parameter only in the ways point 2 of record 0180 counts as reading a list, such as `String.join`, a loop through it,
   `new List<String>(fields)`, `size` and `contains`, or hands it to a call that only reads it (point 2). `add` or
   `addAll` on it, an assignment to it, a call of something the snapshot does not hold, such as `System.debug(fields)`,
   a call on a value and any other use that point 2 of record 0180 lets a list go by make it a list of which nothing is
   known, as before, and its calls do not read it again. A virtual or an overriding method of a global class, or of a
   class inside one, does not only read its parameters either: code outside the snapshot can override it. A constructor
   and the code of a trigger outside its methods are not read so: a constructor says what it does not know of its
   parameter, as before.
2. **Which calls only read a list.** A call of a method by its name alone, where its class or a class around it declares
   a method of that name and number of arguments; on `this`, where its class declares one; or on the name of a class of
   the snapshot whose code is read and that declares one, where the name is no local variable, parameter or variable of
   the class. Besides, every method of the snapshot of that name and number of arguments, of any class, only reads its
   parameter at that place (point 1). A call on a value, also on a variable named like its class, runs a method that the
   type of the value chooses, which can be one the snapshot does not hold, and lets the list go. Only a call whose
   argument names the parameter is asked about. Questions that ask each other, also through others, are answered
   together: each is taken not to read until what the others answer shows that it does, so a method that hands the list
   on to a method of its own name and number of arguments, such as itself, or to one that hands it back, lets it go. The
   answers do not depend on which class is read first, and a question is worked out again only while an answer of its
   group changes.
3. **What a call gives.** The method is worked out once, as rule 1 of record 0091 says, with the parameter as the list
   that each call gives. At a call, each use of it is read again, as rule 2 of record 0091 says, with the list the
   caller follows for that argument, each way it can be: a list that record 0180 or 0217 follows, a list or a set the
   code writes out at the call, or one the caller fills with `add` before the call. `String.join` of the parameter gives
   the items of that list with what it is given between two of them, also before an item that the method adds to a copy
   of the list, and where `addAll` puts the parameter among the items of a list the method declares. A loop through the
   parameter, or through such a list, gives its variable each item, so what the method does with it, such as
   `rec.get(f)`, is read with each item. A list the caller does not follow, or lets go before the call, gives a part
   that is not known where the call gives it, which the caller reports, as a text the call does not know, and a list the
   call gives as `null` holds no item. A call in a loop around which a later round can change the list, as point 4 says,
   gives the list and also a part that is not known.
4. **The variable of a loop.** A loop through any list that record 0180 follows, also one that the code writes out in
   the loop, gives its variable the text of each item, one way for each, where the loop does not assign it. Before, the
   variable was a text that is not known. A list of which nothing is known still gives a text that is not known. A
   variable holds at most 16 ways, as any text does (`MOST_TEXTS`): a loop through a list of more items gives the first
   15 and a text that is not known for the others. Where a loop around the loop can change the list, by a use that point
   2 of record 0180 lets a list go by, a later round can go through more items, so the variable is also a text that is
   not known. The list is the one the loop goes through, also through a copy (`new List<String>(fields)`, `clone()`), a
   cast or either way of a condition, and the list a map holds (`fields.get(key)`, record 0217), where the loop around
   changes the map, by `put`, `putAll`, `remove`, `clear`, or `add` on one of its lists. A list, a set or a map that the
   loop around declares with `new` is made anew in each round and is not changed so. A loop is still read as if it ran
   once otherwise (record 0180): `String.join` of such a list inside the loop around gives only the items of the first
   round.
5. **Where the names stand and who reports them**, as rule 5 of record 0180 and rule 3 of record 0091 say: the
   characters of an item that is a literal of the caller stand where the caller writes them, and any other part of an
   item, as a text a record of custom metadata holds, stands where the call hands the list on. The caller reports the
   names its items make, and the method the names it writes itself. A method that only calls of the snapshot reach
   says nothing of the parameter (rule 4 of record 0091); one that other code can reach keeps its `possible`
   references and warnings. Where the method runs the query in a mode that its code says, the reference of the caller
   keeps the mode, with the place of its mark in the file of the method (`attrs.mark.file`, record 0130).
6. **What the coverage counts.** Each name counts by the step that found it, as record 0093 says.
7. **Not built here.** A constant of a class handed to a method, which point 2 of record 0180 still lets go anywhere in
   the snapshot; a call on a value; a call of a method that only a class the class extends declares; a list handed to a
   method of which another method of the same name and number of arguments, in any class, lets the list go, even where
   the types of the arguments rule that method out; a list handed on within methods that call each other; a list that a
   method gives back; a map handed to a method (record 0217); a list that a condition chooses, also where one way is
   `null`, which gives a part that is not known at the call; and a parameter of a constructor are not followed.

## Consequences

- The test of the resolver holds a made-up copy of the form of the two methods of the class of the maintainer's org: a
  list filled from the records of a custom metadata type and handed to a method that reads each field on two records. It
  finds the field of the contact that a record names as an account shows it (`Glow__pc` in the test), where the list is
  handed on. The same test holds a set handed to a method that joins it into a query, by the name of the class, a set
  the caller fills before the call, a method that only hands the set on, a method that adds a name to a copy of it, and
  a loop through a list the code writes out. A second test holds what lets a list go: a method that adds to it, keeps it
  or assigns to its parameter, a call on a value, also on a variable named like the class, and a method that hands it to
  `System.debug`, beside a method that only reads it. A third test holds a parameter that `addAll` puts among the items
  of a set the method declares, joined and gone through in a loop; a method that adds to the list it is given, whose
  calls read nothing of it; calls by the name of the class and on `this` that hand on a list the caller fills; a loop
  inside a loop around it that adds to the list; and a virtual method of a global class, which lets the list go. A
  fourth test holds a list the caller does not follow and one it lets go before the call, reported at the call, and
  `null`, which reports nothing; a constructor, which says what it does not know itself; a call and a loop through a
  copy in a loop around them that adds to the list; an overriding method of a global class; and two classes whose
  methods call each other by the same names, whatever class is read first, as two more classes read the other way round
  show. A fifth test holds twelve methods that each hand the list on to all the others, which a few questions answer,
  and a sixth the list a map holds in a loop that adds to it, a list each round makes anew, and `null` cast to a list.
- The test of the texts holds the items a loop gives, the list a parameter is at a call, also with items the method
  adds and with a call that gives a list of no item, and the parameter as the part a call may give where the method is
  reported.
- On the eight public codebases, the analysis reports 173 references of Apex more and 16 fewer; the counts of
  `extraction-corpora.test.ts` move with them. Each group was read against the source, and each is right `[read]`. Most
  come from point 4: the fields of a set of texts that a method of NPSP declares, fills in and goes through in a loop to
  build a query, as in `RD_RecurringDonations.strQueryRDNoWhere`, `BDI_ContactService.getSoqlSelectForContact`,
  `BDI_Donations` and `HH_Container_LCTRL.getAddresses`, read where the query runs, also at the calls of a method that
  gives the query back, and the fields of the honoree that `OPP_OpportunityContactRoles_TDTM` goes through. The others
  come from points 1 to 3: the lists that the tests of `DynamicSOQLRecipes` of Apex Recipes hand to
  `simpleQueryBuilder`, a list that a test of Volunteers for Salesforce hands to `VOL_SharedCode.LookupContact`, and the
  sets of names of user permissions that a test of NPSP hands to a method that puts each, after `Permissions`, on a
  permission set it builds. The 16 fewer are `possible` references to an object, at a part that is not known in the
  method, whose call now reports the names. Some of the 173 are `possible` references to an object at a call, where the
  text the method builds holds a part that the call does not know either, such as five at calls of
  `VOL_SharedCode.LookupContact` in Volunteers for Salesforce: four in its tests, and one in `CreateOrUpdateContactFS`,
  whose list holds the names of a field set that the method is handed. The warnings move the same way, from a method to
  its calls where a call gives a list that is not known. In Nebula Logger, two methods go through a list of 17 names of
  fields the code writes out and read each on the describe of an object that is not known: each method now warns for
  each of the first 15 names, which bears on fewer answers than a name that is not known, and keeps its one warning for
  the others.
- `docs/research/phase-3/since-the-draw.tsv` lists the 153 references of the sample of Phase 3 that the analysis
  reports now and did not when the sample was drawn, and the 15 it no longer reports, and the test of the sample holds
  the draw against them. None of the 400 references of the sample moves. The sample of the gate takes two new
  references and loses two (`docs/research/gate/reference-sample.md`), and the draw of what the model of the standard
  objects moves takes one and loses one (`docs/research/gate/model-moves.md`).
- The fixture project holds no list that a method is handed and only reads: key v5 does not change.
- Not verified on an org: the next analysis of the maintainer's snapshot shows it, and needs no new snapshot
  (`orglens analyse`).
