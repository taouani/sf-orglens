# 0217. The resolver follows the lists of a map of texts that a member fills by key

- Status: Accepted
- Date: 2026-12-20
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in an
  answer about an org of the maintainer's, which the gate corrects because the analysis missed a reference, with the
  maintainer's choice of 20 December 2026 to build it, and the choices the author made in building it, which the
  maintainer can strike)
- Changes: [0180](0180-the-resolver-follows-the-items-of-a-joined-list.md), in point 8: a map of texts to lists of
  texts is followed where this record says so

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
   `new Map<...>()` without an argument, which holds no key, or a map the code writes out whose every key is one
   literal text and whose every value is a list that record 0180 follows, such as `new String[]{}`. The member uses the
   name of the map only in these ways:
   - `get` of a key, where the list it gives is only read, as the first argument of `String.join`, the list a loop goes
     through or the target of a method that only reads a list, or is the target of `add` or `addAll` with one argument;
   - `put` of a key and a list the code writes out or makes with `new` and nothing, where what `put` gives is not used;
   - `containsKey`, `isEmpty`, `keySet` and `size`, which read only the keys.

   Any other use lets the map go, as point 2 of record 0180 lets a list go: as an argument of a call, a list of it that
   another name holds, an assignment to the name, and any other method. `String.join` of a list of such a map is a part
   that is not known, as before. The check is by the name alone, folded, and is never less careful than the code.

2. **How the lists are kept.** The list of each key is kept as record 0180 keeps a list: one text each way it can be,
   in branches and loops as for a list. A key counts the case of its letters, as a key of a map of texts does in Apex.
3. **Which list a key names.** A key is each text the code shows it can be, under the conditions under which it is that
   text (records 0170 and 0171). `get` of a key gives the list of each such text, under those conditions. An item that
   `add` puts in the list of a key is under the same conditions, so where the key and the item are fields of one record
   of custom metadata that a variable of a loop holds, the item goes in the list of the key that its own record names,
   and in no other. Where the key can be only one text, under no condition, the list holds the item after `add`;
   otherwise it can also be as it was. `put` gives the key the list in the same way. A key that the map does not hold
   gives no list, as Apex gives `null`, and `String.join` of it is a part that is not known. After `get` with `add`, or
   `put`, of a key that is not known, which can be any key, no list of the map is known.
4. **What `String.join` gives, where the names stand and what the coverage counts** are as rules 4 to 6 of record 0180
   say: an item that is a literal of the member stands where the member writes it, and any other part of an item, as a
   text a record of custom metadata holds, stands where the joined text enters the query.
5. **Not built here.** A map that the code hands to a method or gets back from one, a map of a class or a constant, a
   map whose keys are no texts, a map of maps, a map the code fills with `putAll`, changes with `remove` or whose lists
   it reads with `values()`, and a list of a map that another name holds are not followed. Neither is a list of texts
   that the code hands to a method: decision record 0218 follows that.

## Consequences

- The test of the resolver holds a map the code writes out and fills from the records of a custom metadata type in a
  loop, with the lists of two keys and of a key it does not hold, one filled by `put` after `containsKey`, one written
  out with an item and filled in a branch, a key that is not known, a map handed to a method and a list of a map that
  another name holds (`extraction-apex-resolver.test.ts`).
- A made-up copy of the form of the class of the maintainer's org, with a subquery of a child relationship and a part
  of the query that a loop over what a method gives builds, finds the field of the contact that the list of the key of
  the account names, as an account shows it (`Name__pc`, record 0216). The copy is not kept: it was run once.
- The test of the eight public codebases, which counts their references by way and the names in texts of each, does
  not move: none of the 26 maps of texts to lists of texts that their classes declare with a value gives a query a
  name that it did not give before.
- The fixture project holds no such map: key v5 does not change.
- Not verified on an org: the next analysis of the maintainer's snapshot shows it, and needs no new snapshot
  (`orglens analyse`).
