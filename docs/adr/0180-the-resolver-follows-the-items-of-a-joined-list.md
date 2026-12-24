# 0180. The resolver follows the items of a list of texts that a query joins

- Status: Accepted
- Date: 2026-12-12
- Decisions: none (builds the bullet "The 14 entries marked as a stretch" of work package 4 of the plan of the
  correctness gate, which the maintainer approved on 9 December 2026, with the choices the author made in building it,
  which the maintainer can strike)
- Changes: [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), in rules 3 and 7:
  `String.join` reads the items of a list that the code does not write out at the call, where this record follows the
  list; and [0035](0035-gate-where-salesforce-confirms-nothing.md), in rule 1, as a choice of the author: an entry that
  the key gives as what an analyser reports that does not follow a list need not be found where the analysis finds the
  names of that list
- Changed by: [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md), in point 8: a map of texts to lists of
  texts is followed where that record says so; and [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md), in
  points 2 and 8: a call of a method of the snapshot that only reads a list does not let it go, and the variable of a
  loop through a list that is followed holds each item; and
  [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md), in point 3: a list is kept as at most 16
  forms of texts, and as at most 1,024 texts of one form, as a list that a loop fills with a field of each record; and
  [0232](0232-a-loop-is-read-again-with-what-an-earlier-round-left.md), in point 3: a loop is read again where a later
  round finds more items in a list; and
  [0235](0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md), in its last consequence but one: a
  list that a variable of a class keeps is followed; and
  [0242](0242-null-leaves-a-list-its-other-items-and-a-text-its-other-parts.md), in points 3 and 4: an item that is `null` is no
  item of a list

## Context

Work package 4 of the [plan of the correctness gate](../plans/correctness-gate.md) reads: "The 14 entries marked as a
stretch are found, as pass mark (3) asks: the 6 standard fields through the standard relationships a repository
describes nowhere, such as the owner and the manager, which a short table of the model gives, and the 8 names in texts
that the code joins from a list of texts. Each keeps its entry; `stretch` is taken off only once it is found." Pass mark
3 asks that "every entry of key v5 that is not stretch is found and nothing else, and every entry of the kinds of record
0035, the 14 now marked as a stretch among them".

At `main` before this record (`36b58a7`), the analysis of the fixture project found 9 of the 14:

- the 6 fields behind a relationship of Salesforce that no file of the project describes: the e-mail of the manager of
  a user and of the owner of an account, the name of the parent of an account and of a queue, the department of the
  owner of an account and the name of a record type, through the short tables of the model and of the names of the
  formula language;
- the field whose describe `DynamicAccess.statusDescribe()` reaches through two local variables;
- the 2 `possible` reads of the object at a list that a query joins, which the key marks as a stretch as "what an
  analyser reports that does not follow the list: the object is known, the fields are not" (`fixtures/README.md`).

It did not find the other 5: the two fields of the constant list `InvoiceConstants.SUMMARY_FIELDS`, which
`InvoiceSelector.summaries()` joins into a query, and the three names of the list of clauses that
`InvoiceQueries.matching(String, String)` declares with one clause, adds a second to on one way, and joins into a query.
Record 0090 says why, in rule 3, "Of the methods of `String`, `join` of a list the code writes out ... are followed.
Anything else is a part that is not known ...: ... a list the code fills in", and in rule 7, "A list constant is not
followed into its items, nor a list or a map that the code fills in with `add` or `put`, ... nor a list that a local
variable holds, also one the code writes out".

A list is harder to follow than a text. A text of Apex never changes: a variable that holds one gets another. A list is
one value that every variable that holds it shares, so code that is handed it, or that reaches it under another name,
can change its items where the resolver does not look. `final` keeps the variable from holding another list, and does
not keep anyone from adding to the list it holds.

## Decision

**The resolver follows the items of a list or a set of texts where nothing can change them unseen: a constant of a class
that no code of the snapshot changes or hands on, and a list that a member declares with a value and only fills in.
`String.join` of such a list reads its items as a text the code builds.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Which lists are followed.** A list or a set whose items are `String` or `Object`, of two kinds:
   - a constant (`static final`) of a class with a value, where no code of the snapshot uses a name of its name in a
     way that can change the items of a list or hand the list on (point 2);
   - a local variable of a member, declared with a value, that is not the variable of a loop, where the member uses its
     name only in such ways and, besides, with `add` and `addAll` of one argument, and with `=`.

   The value is a list the code writes out, `new List<String>()` or `new Set<String>()`, which holds no item, or a
   `new` list or set made of a list or a constant that is followed. A list of any other value, as one a method gives
   back or another variable holds, is followed with no known items, and `String.join` of it is a part that is not
   known, as before. What an assignment gives as a value holds no items, since the variable it assigns holds the same
   list.

2. **What lets a list go.** A name lets go of a list wherever the code can keep, change or hand on what it holds: as an
   argument of a call or of `new`, as the target of a method that does not only read a list (`contains`, `containsAll`,
   `get`, `indexOf`, `isEmpty` and `size` only read it), as an item of a collection the code writes out, as the value of
   a local variable, of an assignment or of a `return` or `throw`, as the target of an assignment of an item
   (`names[0] = ...`) or of an assignment whose value is used (`a = b = names`, `keep(b = names)`), and, for a
   constant, as the target of `=`. `add` and `addAll` of a local fill it in only on its name alone: on a cast or a
   condition around it, they let it go. What only reads the list does not: the first argument of `String.join`, a loop
   that goes through it, `new List<String>(names)`, `addAll(names)` of a list, a set or an array the same body declares,
   which copy its items, a bind of a query, an operand of an operator and a condition. Any other argument of a method of
   `String` lets it go, as of any call. The check is by the name alone, folded: any variable of that name that is used
   so lets go of the constant, and a name in front of a dot only says where the list is. It is never less careful than
   the code, only more.
3. **How the items are kept.** A list is kept as texts of its own: one for each way it can be, at most 16 as a text,
   with a mark before each of its items, so that a list of no item and one of an empty item differ. `add` puts the item
   after the others, and a part that is not known where the item is no text that is known. `addAll` puts the items of a
   list that is followed after the others, and one item that is not known for those of any other list. A branch, a
   loop, which is read as if it ran once or not at all, and a list declared before a loop, which keeps what a round adds
   as a text of any round, are read as for a text (records 0090, 0170 and 0171). A set is kept as a list: the copies it
   drops and the order of its items change no name a query of them holds `[my reading]`.
4. **What `String.join` gives.** Each way of the list, its items with the text that `join` is given between two of
   them, and an empty text for a list with no item. A query is read from it as rule 4 of record 0090 says.
5. **Where the names stand.** The characters of an item that are a literal of the member stand where the member writes
   them, as any literal does. Every other part of an item, the characters of the items of a constant and an item that
   is not known, stands where the text that `String.join` makes enters another text, as the characters of a constant
   stand where the member uses it (rule 3 of record 0090). So `Region__c` of the list of `matching` stands in its
   clause, the fields of `SUMMARY_FIELDS` at the variable that holds the joined text where it enters the query, and the
   item that `InvoiceQueries.summaries()` fills from a field set at the list in `String.join`, as the key places them.
6. **What the coverage counts.** A name of an item is `built`, as a name in a text that the code joins of more than one
   part (record 0093).
7. **The key.** Version 5 of the answer key takes the mark `stretch` off the 12 entries that the analysis finds: the 6
   fields, the field of the describe and the 5 names of the two lists. The 2 `possible` reads of the object at a list
   keep it: the analysis follows the lists, so it reports the names of the items and not those reads, and the two
   cannot both be found. The rule of `CLAUDE.md` that every entry of an older version is in the newer ones as it is
   there allows version 5 to take the mark off an entry that an older version has, and the check of the key allows that
   and nothing else. The older versions keep their marks, since their phases were scored with them.
8. **Not built here.** A list that the code hands to a method, or that a method fills in and gives back, a variable of
   a class that is no constant, a map, a list of lists, and a list that the code changes otherwise than by `add` and
   `addAll`, such as by `remove`, `set`, `sort`, `clear` or an item, are not followed: `String.join` of them is a part
   that is not known, as before. A list declared without a value is not followed either, nor an array whose items hold
   something that is no text, as one made with a size, `new String[3]`, whose size the model of the syntax does not
   tell from an item.

## Consequences

- The analysis of the fixture project finds every entry of key v5 that is not stretch and nothing else, the 12 entries
  among them: 603 references of Apex where it had 600, of 1,030 where it had 1,027. Five references are new, two
  `possible` reads of an object are gone, and the names in texts that the coverage counts as `built` are 43 where they
  were 38, and `possible` 5 where they were 7. The answers about the fields that the items name, and about what those
  fields lead to, hold the two methods that run the queries, 11 results more over every component of the fixture, and
  the delete of the amount of an invoice breaks one method more. The answer about who is given access to the object of
  the invoice lists two reads less.
- Pass mark 3 and rule 1 of record 0035 ask for every one of the 14 entries, and the plan says that to ask less is a
  new record. This is that record, for 2 entries: they are what an analyser reports that does not follow a list, and
  an analyser that finds the names of the list cannot report them. It reads the pass mark as met for them. Struck, the
  pass mark cannot be met by an analysis that finds the names, and the 2 entries would have to leave the key, which its
  rules do not allow either. The maintainer decides it with the other pass marks at the end of the gate.
- A list that the code shares with a helper, or keeps in a variable of a class, is still a part that is not known. How
  often a large org joins a list of the two kinds this record follows is not measured, and whether it removes warnings
  of an org is not verified `[unverified]`.
- Records 0035 and 0090 get a line that points here.

## Earlier prototypes

[legacy.md](legacy.md) states what became of the six decision records kept by one of the earlier prototypes.
