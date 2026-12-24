# 0239. The keys of a map of lists are texts, and each goes with its own list

- Status: Accepted
- Date: 2026-12-24
- Decisions: none (the fifth and last of the parts of a fault that work package 5 of the correctness gate
  (`docs/plans/correctness-gate.md`) found in the analysis of an org of the maintainer's, which the gate corrects
  because the analysis missed references, with the maintainer's choice of 22 December 2026 to build it, and the choices
  the author made in building it, which the maintainer can strike)
- Changes: [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md), in rule 5: the same text of two ways
  also keeps that a parameter is one of the values that either way takes;
  [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md), in points 1 and 3: `keySet()` gives the keys of the
  map, and a key of which only some are known gives their lists; and
  [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md), in point 8,
  [0235](0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md), in point 9, and
  [0238](0238-a-field-of-a-describe-is-one-of-the-object-that-a-call-names.md), in point 7: a loop through `keySet()` is
  followed

## Context

Code that keeps the names of objects with the names of their fields does so in a map of lists, and goes through it by
its keys: `for (String name : fields.keySet())` takes the list `fields.get(name)` and builds a query of it, or clears
each of the fields in a record. The analysis followed the lists of such a map, also of one that a variable of a class
keeps (record [0235](0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md)). But what `keySet()`
gives was a set of which nothing is known, so neither the objects nor the fields were found, with a warning. This is the
fifth part of the fault that record [0230](0230-a-value-of-the-code-chooses-the-records-of-custom-metadata.md) names.

## Decision

1. **`keySet()` gives the keys of the map, as a list of texts.** For a map of a member they are the keys the code has
   put in it where `keySet()` stands. For a map that a variable of a class keeps, they are those that any code of the
   file puts in it, and where a key is not known, the list says that others can be there. A copy, as
   `new Set<String>(fields.keySet())` or `names.addAll(fields.keySet())`, holds them too. A key that the code takes out
   again counts, as any item does.

2. **A key goes with its own list.** Where the body of a loop takes the list of a map by the variable of the loop, each
   text of the variable is made under the condition that the variable is that text (`asKeys`), and so is the list of
   that key. So a query of `name` and `fields.get(name)` names no field of another object. That holds for any loop
   through texts, also through a list that the code writes. A method that is handed the key, or the key and its list,
   does the same: where a text of the method uses a parameter more than once and a call gives it one of several texts,
   each text goes with itself only (`tiedArgs`). Before, a method that built a query of its parameter twice was read
   with every text beside every other.

3. **A set that the code keeps.** Salesforce does not say whether the set that `keySet()` gave also holds a key that the
   map is given later. So the keys of a map are not followed where the code keeps the set under a name, or hands it on,
   and can give the map a key after that: by `put`, or by a call that is handed the map (`keysKept`). A loop through the
   set, a copy of it and a method on it only read it.

4. **A key of which only some are known.** `get` gives the lists of the keys that are known, and says that others can be
   there. Before, the list was not known then. Code that adds to such a list lets the map go, as before.

5. **The same text of two ways.** Where two ways make the same text, it kept only the conditions that both have (record
   0170). It now also keeps what each says of a parameter or a variable: `k` is `a` in one way and `b` in the other, so
   the text is made where `k` is one of the two, and where one way is taken for `a` and the other for anything but `a`
   and `b`, it is made for anything but `b` (`eitherConditions`). Without this, a list that is copied under two keys of
   a map went with every key.

6. **What stays.** These uses say that the list is not known, as before: another name for the list of a key
   (`List<String> own = fields.get(name)`), which lets the map go; the keys of a map that is a parameter; a variable of
   a loop that the body assigns; `names[0]` and `values()`; and the list of a key that a method makes of a parameter.
   More than 16 keys that the code writes are cut, and the list says so. An empty text keeps no condition, so where a
   call gives a method one of several texts and one of them is empty, that one still goes with every other.

## Consequences

- `extraction-apex-keys.test.ts` holds each of the points, and `extraction-apex-texts.test.ts` point 5.
- 7,000 random classes keep names in lists, sets and maps of their class and of their methods, and go through the keys
  of those maps in loops: a loop takes the list of its key, adds to it, puts it under another key and hands both on. A
  small interpreter ran each many times. The analysis lost no name that a run reads without saying that some are not
  known. In about 380 of the classes it says so of a name that the code writes. In about 170 it gives a member a name
  that no run gives it: a method uses a variable in a way that none of its calls takes, or a loop goes through a map
  that is empty then.
- 53 deliberate faults were put into the change one at a time. The tests catch 49. The other four change no name and no
  warning: they only keep more conditions than are needed, or work the same list out more than once.
- In the eight public codebases no reference and no warning moves. Of the four loops there through the keys of such a
  map, one names objects and fields. It hands them to a method that takes the object from the map of every object of the
  org that a variable of a class keeps, which is not followed (record
  [0112](0112-a-name-from-the-describe-a-class-keeps-is-not-followed.md)).
- The code of the class that showed the fault was read again, outside this repository and beside records that were made
  up for it: each field that the records name is now found, with its object. Its org was not asked.
- Key v5 does not change: the fixture project holds no such code.
