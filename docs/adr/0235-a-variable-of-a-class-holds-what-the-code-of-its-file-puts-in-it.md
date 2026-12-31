# 0235. A variable of a class holds the texts that the code of its file puts in it

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (the third of the parts of a fault that work package 5 of the correctness gate
  (`docs/plans/correctness-gate.md`) found in the analysis of an org of the maintainer's, which the gate corrects
  because the analysis missed references, with the maintainer's choice of 22 December 2026 to build it, and the choices
  the author made in building it, which the maintainer can strike)
- Changes: [0180](0180-the-resolver-follows-the-items-of-a-joined-list.md), in its last consequence but one: a list that
  a variable of a class keeps is followed where this record says so, also a constant list that other code of its file
  adds to; [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md) and
  [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md): so are a map of lists that such a variable keeps, and
  a call that is handed one of them; [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 2: a text
  that a call hands to a method is what the method makes of it with `toLowerCase`, `trim` and the like (point 8); and
  [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md), in point 8, which left this open
- Changed by: [0239](0239-the-keys-of-a-map-of-lists-are-texts-and-each-goes-with-its-list.md), in point 9: a loop
  through `keySet()` of such a map is followed
- Changed by: [0259](0259-a-variable-of-a-class-holds-what-the-code-gives-it.md), in point 2: the
  lists that one call of a constructor fills are told from those of another

## Context

Records 0180, 0217, 0219 and 0231 follow a list of texts, and the lists of a map of texts, that a member declares, and
through the methods it hands them to. Code that reads its configuration once keeps them in variables of its class: the
constructor fills them, or the first use of a static method, and other methods read them. Each of those methods said
that the names are not known, so an answer about one of the fields lacked the class, with a warning.

Record [0230](0230-a-value-of-the-code-chooses-the-records-of-custom-metadata.md) names the batch class of the
maintainer's org that has this form. This record is the third part.

## Decision

1. **Which variables.** A variable of a class, static or not, whose type is a list, a set or an array of texts, or a map
   of texts to such lists, and that only the code of the file of its class changes, in the ways that are followed of a
   list or a map of a member:
   - It is no property, it is not `global`, it is no `webservice`, and it has no annotation but `@TestVisible`: a page,
     a flow or code that the snapshot does not hold can fill the others.
   - The code of its file uses it only as records 0180, 0217, 0219 and 0231 follow a list or a map of a member, by its
     name, after `this.` or after the name of its class, where no variable has that name too. `clear`, `remove`,
     `removeAll`, `retainAll` and `sort` do not let it go here (point 2).
   - Code of another file only reads it. What another file does is asked by the name: where it changes a list of that
     name after a dot, as in `one.names.add(name)`, or hands one on, the variable is not followed, and nor is it where a
     class that extends its class uses the name. A private variable that no test can see is not asked about.

   Two variables of one file that have one name are followed together or not at all.

2. **What it holds.** Nothing says in which order the members of a class run. So the variable holds every item that any
   code puts in it, once, whatever is done with it afterwards: an item that is taken out again was in it while another
   member ran. A list has one text with all its items, as record 0180 has it, so a query that joins it names each. A
   list in which no code of the snapshot puts anything is not known, as the code would not need to read it. Two objects
   of the class that the code of its file makes are not told apart either: each holds what that code puts in the
   variable of any of them, so a member can be given a name that another object holds.

3. **What a member puts in it** is worked out with the member (record
   [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md)): what the declaration, a constructor, a block or a
   method gives the variable, adds to it, or has a method add to it. What hangs on a parameter is what the calls of the
   method give, under the conditions of record [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md). The
   variable also has an item that is not known in four cases:
   - the item, or its key, is made of a parameter that is no text, as an `Object`, an `Id` or a `Schema.SObjectField`,
     whatever a call gives;
   - not every call of the method is known, as of a method that nothing in the snapshot calls;
   - a call stands in another file and the variable is not static, since each such call can be of another object of the
     class, and what one object holds says nothing of another. Without this, a class of a public codebase that keeps the
     name of an object and the names of its fields in two variables was given the fields of every caller for the object
     of each;
   - the variable is not static, and JSON can fill it: the code names the type of its class, of one that extends it or
     of one that holds an object of either, as `JSON.deserialize(body, Pricing.class)` or `Type.forName('Pricing')`
     does, or such a type is that of a parameter that Salesforce makes of a request, as of a method with `@RemoteAction`
     or `@HttpPost`.

4. **A variable that is copied into another** hands on what it holds, also in a circle: `first.addAll(second)` in one
   member and `second.addAll(first)` in another make both hold what either does. An item that is made of the items of
   the list it goes into, as `names.add('x' + name)` in a loop through `names`, would grow without an end, and is a part
   that is not known.

5. **A map** holds a list for each key that the code gives one, and the items that any code puts under that key. `get`
   of a key that no code gives a list is `null`, so a call that gives a method such a key reads nothing by it. A member
   that writes such a key itself says that the names are not known, as it does of a map of its own. Something that is
   put under a key that is not known can be under each key, so every list of the map then has an item that is not known.
   `get` of a key that is a parameter is the list of the key that each call gives.

6. **Where the names stand.** The member that uses the variable reports them, at the place where the list enters a text
   or the item is used, as those of a constant. A list that a call chooses by its key is reported by the call, where it
   gives the key. A member that puts something in a variable refers to nothing by that.

7. **One more way to copy a list.** `new List<String>(other)` and `new Set<String>(other)` make a list that no other
   name holds, and `addAll` on a list of a map copies the items it is given. Neither lets the list it copies go now,
   also of a member.

8. **A text that the code changes.** What `toLowerCase`, `toUpperCase`, `trim`, `removeStart`, `removeEnd` and
   `String.escapeSingleQuotes` make of a parameter or of an item of such a variable was read as if they changed nothing:
   a key that a method puts in small letters stood in the map as the call gives it. Now a part of a text keeps what is
   done with it, and that is done once the text is there: where a call gives it, or where the variable is read
   (`changedBy`). Eight such changes of one part are followed. The rounds of a loop (record
   [0232](0232-a-loop-is-read-again-with-what-an-earlier-round-left.md)) tell the text that was changed from the one
   that was not, the list of one variable from that of another, and an item of a list from the whole list in one text. A
   name that a method makes of a text of which nothing is left, as `prefix.trim() + 'Red__c'` where a call gives a
   space, is the call's to report, as with an empty text that the call gives as it is. What is taken away can go over
   the edge of such a part. An end of which the code writes a part, as in `(name + 'old').removeEnd('_old')`, is taken
   away where the text that the call gives ends with the rest of it, and stays where it does not. Where that text is
   less than what is taken away, the change goes on into what stands beside the part. White space changes nothing there
   where no white space stands (`trimmedBeside`), and otherwise it is not known what is left of the text, nor what a
   later method or call makes of it. The same goes where the end that is taken away starts with white space that a
   `trim` may have had to take, whichever of the parts beside it holds nothing (`withTaken`). The call says so, also
   where it is an item of the variable that is less, or the method where no call can say it. A warning now names what
   the code looks for, as `invoice__c` where a method puts the name in small letters.

9. **Not built here.** These uses say that the list is not known, as before: another name for the list
   (`List<String> other = names`), also for a list of the map; the variable of an object that a call gives, as in
   `current().names = other`; `return names`; a list that the variable is given from a parameter or from what a method
   gives back, without a copy; a list that a constructor is handed; `names[0] = name`, `add` at a place and `split`; a
   list that is filled by methods that call each other; the value of a constant that is made of the list; and a
   property. A loop through `keySet()` of such a map reads lists that are not known, and so does the map of fields that
   a describe gives for a name from such a list: they are the next part. A variable that holds one text, a map of texts
   to texts, and a list of anything but texts are not followed. Where a method chooses a name by the very key it is
   given, as `lists.get(key).add(key == 'a' ? x : y)`, and a call gives it one of two keys, each key is given both
   names. A method that makes a key of its parameter, as `lists.get(kind.toLowerCase())`, or hands such a key on, says
   that the list is not known. A list that is put under `null` lets the map go where the code writes `null`; where the
   key is a variable that holds `null`, the list is not named, and nothing says so. Two more things are lost without a
   word: what JSON puts in a variable where the class is named by a text that is no literal at `Type.forName`, as a
   constant, and a name that is made of a joined list and characters right behind it, as
   `String.join(names, '') + '__c'`, for any item but the last.

## Consequences

- `extraction-apex-held.test.ts` holds each of the points, and `extraction-apex-changed.test.ts` what point 8 says of a
  text that a call gives. A test of record 0180 that said that a constant list other code adds to is not known now has
  the two fields.
- 20,000 random classes keep the names of fields in lists, sets and maps of their class, and fill them in declarations,
  constructors, methods and calls of another file, also with parameters that are no texts and with names and keys that
  the code changes, 5,000 of them also with names that nothing knows. A small interpreter ran each many times. The
  analysis lost no name that a run reads without saying that some are not known. In 1,289 of the classes a member says
  that names are not known where a run reads one that the code writes. In 68 it gives a member a name that no run gives
  it, each where a method uses or fills a variable in a way that none of its calls takes, which record 0170 leaves as it
  is.
- 64,000 more random classes hand texts through one or two methods that put them together and change them, with parts
  that are empty, that are half of an end or that nothing knows. Every name that a call makes was held against the
  analysis, also one that no field has: in none of these classes was one lost without a word, or claimed that no call
  makes.
- What the changes make of a part was held against what the same methods make of it in JavaScript, by itself: every
  chain of up to five of 15 changes of one text that a call gives, 7.3 million of them, and random programs that put
  such texts together, change them and hand them through calls of calls and variables. Such programs found three rare
  forms, in a review, in which an earlier state of this change took a wrong text for known, each with parts of which
  nothing is left. They are corrected, and each has a test. With that, none of 6.1 million random programs, and none of
  the 7.3 million chains, takes a wrong text for known. Of the random programs, the analysis knows the text in six of
  ten.
- 173 deliberate faults were put into the change one at a time. The tests catch 171. The other two change nothing that
  could be made visible.
- Of the eight public codebases, seven do not move. In NPSP, two classes name 22 fields, `probable`, where 5 `possible`
  references to an object stood, and each of the 22 is right (`docs/research/phase-3/since-the-draw.tsv`). Three
  warnings are new there, of relationships that no file defines. The analysis of NPSP takes 15.0 seconds where it took
  14.3 to 14.4. The time grows fast with variables that are all copied into each other in one circle: 100 of them take
  0.6 seconds, 200 take 7. No code of the public codebases comes near. One reference of the sample of the gate moved,
  and the note of the sample says which (`docs/research/gate/reference-sample.md`).
- The fixture project keeps no list in a variable of a class that its code fills: key v5 does not change. No org was
  asked. Whether the class of the maintainer's org is read whole with this is not verified: it needs the next part too.
