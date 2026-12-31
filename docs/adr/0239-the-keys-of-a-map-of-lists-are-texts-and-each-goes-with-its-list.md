# 0239. The keys of a map of lists are texts, and each goes with its own list

- Status: Accepted
- Date: 2026-12-24
- Decisions: none (the fifth and last of the parts of a fault that work package 5 of the correctness gate
  (`docs/plans/correctness-gate.md`) found in the analysis of an org of the maintainer's, which the gate corrects
  because the analysis missed references, with the maintainer's choice of 22 December 2026 to build it, and the choices
  the author made in building it, which the maintainer can strike)
- Changes: [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 2: a member says itself what no call
  can give it; [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md), in rule 5: the same text of two
  ways also keeps that a parameter is one of the values that either way takes;
  [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md), in points 1 and 3: `keySet()` gives the keys of the
  map, and a key of which only some are known gives their lists;
  [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md), in points 1, 2 and 5: what is kept of a
  value that is cut keeps its conditions on a variable, and a list is of one form however many items of a form it holds;
  [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md), in point 3: a list that a method makes of another one
  is that one; and record 0231, in point 8,
  [0235](0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md), in point 9, and
  [0238](0238-a-field-of-a-describe-is-one-of-the-object-that-a-call-names.md), in point 7: a loop through `keySet()` is
  followed
- Changed by: [0255](0255-a-name-stays-with-the-query-that-the-code-puts-it-in.md), in what stands for the ways of a list
  that another way holds: what the code adds to them later is in the list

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

2. **A key goes with its own list.** Each text of the variable of a loop through texts is made under the condition that
   the variable is that text (`asRounds`), and so is what the round makes of it: another variable, a text of
   `toLowerCase()`, the list that `get` gives of that key, and what a method gives back that takes the list. So a query
   of `name` and `fields.get(name)` names no field of another object. That holds for every loop through texts, also
   through a list that the code writes. A method that is handed the key, or the key and its list, does the same: where a
   text of the method uses a parameter more than once and a call gives it one of several texts, each text goes with
   itself only (`tiedArgs`). Before, a method that built a query of its parameter twice was read with every text beside
   every other.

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
   a map went with every key. Of more than 256 values no condition is kept, as before.

6. **What no call can give is said by the member.** A method that is handed a map can take the list of a key from it
   that a variable of its class holds: `for (String name : fields.keySet())` of a map of the class, and
   `given.get(name)` of the map it is handed. What such a variable holds is known only once every member was read for
   what it puts there, so the calls of the method, which are read before that, know the map and not the key. The method,
   which knows the key, left the names to its calls, which had none to give, and nothing said so. Now each use of a text
   notes, where the method is read for its calls, which parameters stand in it and what is not known there whatever a
   call gives. A call of a method stands at one place for everything that the method does with texts, so a use there is
   told from another by what the called method does, and where (`useOf`). Where the method is reported, it says itself
   that a part is not known that its calls cannot give (`handsOn`). Other uses of what a variable of a class holds lost
   their names in the same way, and are corrected by it too: `text.removeEnd(one)` with a text `one` that a class keeps,
   and a map of the method that holds what it was handed and that such a text is the key of. So is a list or a set of
   keys that the method is handed, as in `for (String name : names)` with `fields.get(name)` in it: no call gives the
   list of one of its items, which had been taken for the parameter itself (`handedOn`). And so is a key that a method
   is handed and hands on beside a map of its own that is written with its keys, `see(name, own)`: the map was taken to
   hold no list of that key, since it did not count the keys it is written with, where the method that is called takes
   the list. And a call does not say again what the method says itself of a query. A method that goes through the keys
   of a map of its class knows the list of each key only where it is reported: a query of `fields.get(name)` that takes
   its object from the key or from what a call gives, `FROM ' + (own ? name : given)`, has a part that is not known
   until then. Beside an object of which the call gives characters, the call says that a field is not known, whatever
   the method says (`isObjectOfCaller`). Beside an object of the method, it leaves that to the method, which says it
   where it is reported, with the fields that it knows then (`keysLater`).

7. **More ways than are followed.** A value of more than 16 forms is cut (record 0220), and what was kept of it lost its
   conditions: with nine keys and a loop that adds an item to each list, a key went with the lists of others. It now
   keeps the conditions on a variable. A condition on a parameter is dropped as before, since the same text could be
   among those that are left out for another value of the parameter. And a way of a list of names counts no more where
   another way holds each of its names and is made wherever it is (`fullest`), as the list before a round adds a name to
   it. A loop through the names, a list with a comma between them and what a variable of a class keeps of them name
   nothing else. Put together in any other way, the text is one that is not known besides (`FEWER`): `Gre` and `en__c`
   with nothing between them are a name, and with a `y` between them another one. A list that holds more than names
   keeps each of its ways, as one of the parts of a query does: with `FROM Swatch__c` in one way and `FROM Tile__c`
   after it in another, only the first way is a query. So 16 keys that the code writes are followed, also where each
   list grows. A key that the records of a custom metadata type hold counts as the text of a field does, so a map that a
   method fills from such records is followed up to 1,024 of them.

8. **A list that a method makes of another one.** `into.put('a', new List<String>(into.get('b')))` in a method that is
   handed the map gave the key `a` the list that it had, and not that of `b`, without a word of it. The list that a call
   gives was taken for the one of the key wherever it stood first (`startsAsGiven`). It is now the one of its own
   parameter and its own key only.

9. **What stays.** These uses say that the list is not known, as before: another name for the list of a key
   (`List<String> own = fields.get(name)`), which lets the map go; the keys of a map that is a parameter; a variable of
   a loop that the body assigns; `names[0]` and `values()`; and the list of a key that a method makes of a parameter.
   More than 16 keys that the code writes are cut: a text that is not known stands for the others, and no key goes with
   the list of another. An empty text keeps no condition, so where a call gives a method one of several texts and one of
   them is empty, that one still goes with every other.

## Consequences

- `extraction-apex-keys.test.ts` holds each of the points, and `extraction-apex-texts.test.ts` points 5 and 7.
- 8,400 random classes keep names in lists, sets and maps of their class and of their methods, and go through the keys
  of those maps in loops: a loop takes the list of its key, adds to it, puts it under another key and hands both on. A
  small interpreter ran each many times. The analysis lost no name that a run reads without saying that some are not
  known. In about 500 of the classes it says so of a name that the code writes. In about 150 it gives a member a name
  that no run gives it: a method uses a variable in a way that none of its calls takes, or a loop goes through a map
  that is empty then. 40,000 more random programs, of methods that hand an object, a key, a list or a map to each other
  and change what their class keeps, lost no name either.
- 111 deliberate faults were put into the change one at a time. The tests catch 104. One of the others moves a single
  warning in a public codebase, and six change no name and no warning: they keep more conditions or follow more texts
  than are needed, or work the same thing out more than once.
- In the eight public codebases no reference and no warning moves. Of the four loops there through the keys of such a
  map, one names objects and fields. It hands them to a method that takes the object from the map of every object of the
  org that a variable of a class keeps, which is not followed (record
  [0112](0112-a-name-from-the-describe-a-class-keeps-is-not-followed.md)).
- The code of the class that showed the fault was read again, outside this repository and beside records that were made
  up for it: each field that the records name is now found, with its object. Its org was not asked.
- Key v5 does not change: the fixture project holds no such code.
