# 0231. A method adds to a list or a map of lists of texts that it is handed

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (the second of three parts of a fault that work package 5 of the correctness gate
  (`docs/plans/correctness-gate.md`) found in the analysis of an org of the maintainer's, which the gate corrects
  because the analysis missed references, with the maintainer's choice of 22 December 2026 to build it, and the choices
  the author made in building it, which the maintainer can strike)
- Changes: [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md), in points 1, 2 and 7: a list that a method
  adds to is followed too, and so is a call that hands such a list on; and
  [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md), in points 1 and 5: a map of lists that a method is
  handed is followed, and a call that hands it on does not let it go where the method only reads or fills it
- Changed by: [0232](0232-a-loop-is-read-again-with-what-an-earlier-round-left.md), in points 3 and 8: what a later
  round of a loop finds, and what a `break` or a `continue` leaves, is followed; and
  [0235](0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md), in point 8: the variables of a class
  are followed; and [0239](0239-the-keys-of-a-map-of-lists-are-texts-and-each-goes-with-its-list.md), in points 3 and 8:
  a list that a method makes of the list of another key is that list, and the list that `keySet()` gives is known

## Context

Records [0180](0180-the-resolver-follows-the-items-of-a-joined-list.md),
[0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md) and
[0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md) follow a list of texts, and the lists of a map of texts,
that a member declares and fills in, and a list that it hands to a method that only reads it. A method that adds to the
list lets it go, and so does any method that is handed a map.

Code that keeps the names of fields by object in custom metadata often fills such a map with one method:
`collect(fields, 'warm')` puts a list under the key that each record names, and adds the name of a field to it. The
batch class of record [0230](0230-a-value-of-the-code-chooses-the-records-of-custom-metadata.md), which the maintainer
showed in work package 5 of the correctness gate, does so for two maps in its constructor. This record is the second of
the three parts that record names.

## Decision

1. **Which methods.** A method of the snapshot, with a body, fills a parameter where all it does with it is this, and it
   changes it somewhere:
   - Of a list, a set or an array of `String` or `Object`: the ways to read a list of point 1 of record 0219, and `add`
     and `addAll` with one argument on the name of the parameter.
   - Of a map of `String` to such lists: the ways to use a map of point 1 of record 0217, such as
     `into.get(key).add(name)`, `into.put(key, new List<String>())` and `into.containsKey(key)`.
   - Of either, a call that hands it on by its name alone, and names it in no other argument, to a method that only
     reads it, or that fills it where the call is a statement of its own.

   Anything else lets the parameter go, as before: `remove`, `clear`, `add` at a place of the list, an assignment to it,
   `return` of it, a variable that keeps it, and a call of something the snapshot does not hold. Which method a call
   runs, and that every method of the snapshot of its name and number of arguments has to agree, is as point 2 of record
   0219 says. Where some of them only read the parameter and others fill it, they fill it.

   The caller lets its list or map go by the same rules. So a call that fills is followed only as a statement of its
   own, as `put` is (record 0217): it then runs where the statement runs. In `fields.containsKey(key) || load(fields)`
   it can be one that does not run, and in `show(names, load(names))` it runs after `names` was handed on.

2. **What a method leaves.** A method that fills a parameter is worked out once, as rule 1 of record
   [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md) says, with the list that the call gives at the start:
   of a map, the list of each key that the method uses. It leaves what the parameter holds where the method ends, by
   `return` or at its end, under the conditions on its parameters under which it ends there (record
   [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md)). Where it ends inside a loop, it can end in a
   later round, with what the rounds before that one did.

   An exception can end it too, and a `try` around the call, also around a call further out, goes on with what the
   parameter holds then. So the method also leaves what the parameter holds at a `throw`, where a method it hands the
   parameter to can end so, and before a statement that gives a key another list, since a statement before that one can
   fail. Any other statement only adds, so what the parameter holds later has the names it had before.

3. **What the call does.** After the call, the list holds what the method leaves, with what the call gives it: the items
   it held, and the items the method adds, of the ways the arguments let it take. Of a map, that is done for each key
   the method uses. A key that is a parameter of the method is each text that the call gives there. Where several
   methods can run for the call, the list holds what any of them leaves. Of a call that fills two parameters, each is
   worked out from what both hold at the call. A list that the call gives a way of which nothing is known has an item
   that is not known, as after `add` of such a text. In a loop, the list is kept as after an `add` that stands there
   (record 0217), and what the method copies from another key of the map, or from another list, can be more in a later
   round, which is a part that is not known. A list of more than 4,096 parts, as methods that each call the one before
   twice make it, is not known.

4. **A map that a method is handed** is read again at each call, as a list is (point 3 of record 0219):
   `String.join(of.get(key), ',')` and a loop through `of.get('a')` in the method give the names of the list that the
   map of the caller holds there. Where it holds none, the method does nothing with it, as `get` gives `null`.

5. **A key that is a parameter** can be any other key. So a method that uses such a key follows the map only where that
   is the only key it uses: with another one beside it, also one that `get` found no list of, whether both are the same
   key is not known, and no list of the map is.

6. **Where the names stand.** The characters that the call gives stand where the caller writes them. The characters that
   the method adds are reported by the caller too, at the place where it uses the list, such as `rec.get(f)` or the text
   of a query: as those of a constant or of a text that a method gives back.

7. **Four faults of the analysis before it** that this work met are corrected here:
   - `Map<String, List<String>> own = other = new Map<String, List<String>>{ ... };` gave the map two names, and what
     was done by one of them was not seen by the other. Neither is followed now, as record 0230 says of a list of
     records.
   - `addAll` on a parameter that is a list let the list it copies go, where `addAll` on a list that the body declares
     copies the items. It copies them now too.
   - A clause of a `try` runs from what the variables hold before or after a statement of the block, and missed what a
     statement inside another one did: in `try { if (late) { names.add('Status__c'); insert log; return; } } catch ...`,
     the list held nothing after the `try`. The clause now runs from the places of point 2 as well: at a `throw` and at
     a `return`, and before a variable or a key of a map is given another value.
   - The block after `finally` was read from where the statement ends without an exception, where it has such an end. It
     is read from every way that leads to it now, also a `return`. What it does is done too where an exception or a
     `return` leaves the statement, and the code after it finds what the statement leaves where it ends, with what the
     block changed.

8. **Not built here.** The variables of a class, which the third part takes in; a call that fills and whose value is
   used; a constructor that fills what it is handed, and a call on a value; a map that the code writes out at the call,
   or `null` for one; methods that call each other, of which nothing is known after the call; a list that `keySet()`
   leads to; a list of the map that a variable names, as in `List<String> names = into.get(key); names.add(name);`; a
   list that a variable or a parameter names and that a map is given, as in `into.put(key, names)` and
   `into.get(key).addAll(names)`; and a method that gives back the list it was handed. The caller then says that the
   list is not known, as before.

   One limit of point 3 of record 0217 now holds for these calls too, without a word of it: a `String.join` in a loop,
   before the call that adds to the list, misses what an earlier round added. So does a text that a later round of a
   loop reads, or that a `break` or a `continue` leaves, also in a method that fills what it is handed. That is a fault
   of its own, which comes next.

## Consequences

- The test `extraction-apex-fills.test.ts` holds each of the points: 31 tests, among them the two forms of point 1, the
  ways that let a parameter go, one call for each, what an exception leaves, what a `return` and a `finally` do in a
  `try`, and a map that a method fills from the records of a kind of custom metadata, in the form of the class of the
  maintainer's org.
- 79 deliberate faults were put into the code, one at a time. The tests catch 70 of them. The other nine change no
  answer: each is in a check that another one makes too, or only makes the analysis keep a list twice or work it out
  once more.
- 21,000 random programs were held against runs of each: methods that fill lists and maps, with ways, loops, `try`,
  `finally`, early ends, exceptions, overrides and calls of each other. Three tools made them, two of them written by
  the reviewers of the change. The third takes every way through a program, where any `insert` can fail. No name that a
  run reads lacks where the analysis says that it knows all. Earlier programs, and two reviews, found ten faults of the
  first forms of this change, which are corrected, among them a call behind `||`, an exception that goes through a
  method, two parameters filled by one call, a copy from key to key in a loop, an end inside a loop, and a parameter
  that is a key beside another key that holds no list yet. The programs leave out the forms with a known limit: `break`
  and `continue`, a `String.join` in a loop, and `addAll` in a loop of a list that a statement after it adds to, which
  misses what a later round copies (point 3 of record 0217). About three in ten of the names the analysis gives are read
  by none of the runs: in the six programs that were read by hand, they stand behind a `get` of `null` that ends the
  method, in a `catch` that nothing leads to, in a list that a `try` replaces, or behind a `containsKey`, which is no
  condition here. The tools are not part of the change.
- On the eight public codebases, nothing moves. A search of their text finds ten methods that add to a list of texts
  they are handed, and one that is handed a map of such lists. Each caller lets the list go in another way too, most by
  giving it back, or the method keeps a list of the map in a variable. So the tests and the random programs are the
  proof here, and not those codebases.
- The time: 1,000 calls that fill a map of ten keys take half a second, and eight calls that each fill it from 500
  records 6 s, where the same eight loops in one method take 13 s. A chain of 400 methods that each hand the list on to
  the next ends the analysis of the class with `ANALYSIS_FAILED`, as a chain that only reads a list did before; one of
  200 does not. One of 200 methods that each hand it on to two others does. No code of the public codebases comes near.
- The fixture project holds no method that fills what it is handed: key v5 does not change.
- Not verified on an org. The class of the maintainer's org keeps the maps it fills in variables of the class, so its
  names wait for the third part.
