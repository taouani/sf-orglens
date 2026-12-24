# 0217. The resolver follows the lists of a map of texts that a member fills by key

- Status: Accepted
- Date: 2026-12-20
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in an
  answer about an org of the maintainer's, which the gate corrects because the analysis missed a reference, with the
  maintainer's choice of 20 December 2026 to build it, and the choices the author made in building it, which the
  maintainer can strike)
- Changes: [0180](0180-the-resolver-follows-the-items-of-a-joined-list.md), in point 8: a map of texts to lists of
  texts is followed where this record says so
- Changed by: [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md), in points 1 and 5: a map handed by its name
  to a method of the snapshot that only reads or fills it is still followed, and so is one that a method is handed; and
  [0232](0232-a-loop-is-read-again-with-what-an-earlier-round-left.md), in point 3: a loop is read again where a later
  round finds more in a list of the map, so the rule for an `add` that finds no list is gone, and a `String.join` in the
  loop holds what an earlier round added after it; and
  [0235](0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md), in point 5: a map of lists that a
  variable of a class keeps is followed; and
  [0239](0239-the-keys-of-a-map-of-lists-are-texts-and-each-goes-with-its-list.md), in points 1 and 3: `keySet()` gives
  the keys of the map, and a key of which only some are known gives their lists

## Context

Record 0180 follows a list of texts that a member declares with a value and fills in with `add` and `addAll`, and
`String.join` of it gives its items to a query. Point 8 leaves a map out: `String.join` of a list that a map holds is a
part that is not known.

In work package 5, the maintainer asked what refers to a custom field of the contact, for its delete, in a snapshot of
an org. The answer did not hold a class that reads the field. The class reads the records of a custom metadata type
with a query, and adds the name of a field that each record holds to the list of the key that another field of the
same record names, in a map of texts to lists that the class writes out with one empty list for each key. It then joins
the list of one key into a query of the object of that key. With the map not followed, the query of the class read its
object `possible` and none of the fields. A delete of the field breaks such a class when it runs, which an answer
judges `breaks` (rule `Apex`, `text`, of `RULES`), so the answer missed what it is asked for most.

## Decision

1. **Which maps are followed.** A local variable of a member, of the type `Map<String, ...>` whose value is a list, a
   set or an array of `String` or `Object`, declared with a value, that is not the variable of a loop. The value is
   `new Map<...>()` without an argument, which holds no key, or a map the code writes out whose every key is one text
   the code shows, such as a literal or a constant, and whose every value is a list that record 0180 follows, such as
   `new String[]{}`. The member uses the name of the map, alone, only in these ways:
   - `get` of a key, where the list it gives is only read, as the first argument of `String.join`, the list a loop goes
     through or the target of a method that only reads a list, or is the target of `add` or `addAll` with one argument;
   - `put` of a key and a list the code writes out or makes with `new` and nothing, as a statement of its own, so that
     it runs where the statement runs and what it gives is not used;
   - `containsKey` with one argument, and `isEmpty`, `keySet` and `size` with none, on the name, which read only the
     keys.

   Any other use lets the map go, as point 2 of record 0180 lets a list go: as an argument of a call, also of a method
   whose name is one of those above, such as `Helper.isEmpty(fields)`, a list of it that another name holds, `get` on
   the map in a cast or a condition where the list it gives can be kept, `put` inside another expression, an
   assignment to the name, and any other method, such as `putAll`, `remove` and `values`. `String.join` of a list of
   such a map is a part that is not known, as before, also where it reads `get` of the map in a cast or a condition.
   A name is the map where a block around it declares the map and no nearer block declares the name otherwise, as
   Apex reads a name; a name that no block of the member declares, as the name of a class, is no map. What lets one
   map go lets go every map of the member of the same folded name: more, never less.

2. **How the lists are kept.** The list of each key is kept as record 0180 keeps a list: one text each way it can be,
   in branches and loops as for a list, whether `add`, `addAll` or `put` changes it. A key counts the case of its
   letters, as a key of a map of texts does in Apex.
3. **Which list a key names.** A key is each text the code shows it can be, under the conditions under which it is that
   text (records 0170 and 0171). `get` of a key gives the list of each such text, under those conditions. An item that
   `add` puts in the list of a key is under the same conditions, so where the key and the item are fields of one record
   of custom metadata that a variable of a loop holds, and the key is read from that record or from a variable
   declared in the loop, the item goes in the list of the key that its own record names, and in no other. A key that a
   variable declared before the loop holds keeps no condition of a round (record 0171), so the item of each record
   then goes in the list of each key the variable can hold: too much, never too little. Where the key can be only one
   text, under no condition, the list holds the item after `add`;
   otherwise it can also be as it was. `put` gives the key the list in the same way. A key that the map does not hold
   gives no list, as Apex gives `null`, and `String.join` of it is a part that is not known. After `get` with `add`, or
   `put`, of a key that is not known, which can be any key, no list of the map is known.

   A loop is read once, as if it ran once or not. In a loop around which the map is declared, an `add` or `addAll` of a
   key that holds no list where it stands can find one in a later round, given by a statement after it, as
   `else fields.put(key, new List<String>{ 'Id' })` gives it. So at the end of such a loop, the list of each such key
   that holds one is as it is, or also holds what each such `add` puts in it, without the conditions of a round. This
   is done once for each such `add`, at the end of the first loop around it after which its key holds a list. The
   condition of a `while` is read in the loop, as it runs before each round. A list that the code reads inside the
   loop holds only what the rounds before the one that is read added where a statement before the read added it, as
   for a list of record 0180: a `String.join` of it inside the loop, after the `put`, misses what an `add` after the
   join puts in it in an earlier round.

4. **What `String.join` gives, where the names stand and what the coverage counts** are as rules 4 to 6 of record 0180
   say: an item that is a literal of the member stands where the member writes it, and any other part of an item, as a
   text a record of custom metadata holds, stands where the joined text enters the query.
5. **Not built here.** A map that the code hands to a method or gets back from one, a map of a class or a constant, a
   map whose keys are no texts, a map of maps, a map the code fills with `putAll`, changes with `remove` or whose lists
   it reads with `values()`, and a list of a map that another name holds are not followed. Neither is a list of texts
   that the code hands to a method, which the maintainer chose to have followed too, in a pull request of its own after
   this one. The code of a trigger outside its methods reads each of its statements alone, so a map it declares there
   is let go where it fills it.

## Consequences

- The test of the resolver holds a map the code writes out and fills from the records of a custom metadata type in a
  loop, with the lists of two keys and of a key it does not hold, one filled by `put` after `containsKey`, one written
  out with an item and filled in a branch, a key that is not known, a map handed to a method and a list of a map that
  another name holds (`extraction-apex-resolver.test.ts`). A second test holds each way that lets the map go: a map
  handed to a method of the class by its name, `get` in a cast or a condition, `put` inside a condition, `putAll`,
  `remove`, `values()` and an assignment, and what is followed: a list written out with its items that `put` gives a
  key, `put` that replaces a list, keys that differ in case, a map given its keys in one loop and filled in another,
  an `add` in a loop before the `put` that gives its key a list, of a key a record holds and of one the code writes,
  added once, an `add` in the condition of a `while`,
  the name of the class where a block the code left declared a map of that name, and a key that a variable declared
  before the loop holds, which puts each item in each list.
- A third test is a made-up copy of the form of the class of the maintainer's org, with a subquery of a child
  relationship and a part of the query that a loop over what a method gives builds. It finds the field of the contact
  that the list of the key of the account names, as an account shows it (`Name__pc`), where the joined text enters the
  query.
- The test of the eight public codebases, which counts their references by way and the names in texts of each, does
  not move: none of the 26 maps of texts to lists of texts that their classes declare with a value gives a query a
  name that it did not give before.
- The fixture project holds no such map: key v5 does not change.
- Not verified on an org: the next analysis of the maintainer's snapshot shows it, and needs no new snapshot
  (`orglens analyse`).
