# 0130. Apex keeps the sharing of a class and how a statement runs

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (part A of work package 7 of the Phase 4 plan, which builds points 1 and 2 of record
  [0108](0108-sharing-and-checks-of-access-are-recorded-not-judged.md), with the choices the author made in it, which the maintainer can strike)
- Changed by: [0139](0139-the-reader-repairs-three-forms-of-apex-its-grammar-does-not-read.md), in the point on a mode in a search: the reader repairs `WITH USER_MODE` and `WITH SYSTEM_MODE` in a search, which Salesforce compiles, and the search runs as its mode says
- Corrected by: part D of work package 7 of the [Phase 4 plan](../plans/phase-4.md), in point 5: the records that `getRecords()` gives are of the object of the records the call was handed, also without a cast. The record had left it out, and the count of the public codebases found DML on such records that wrote no object
- Changed by: [0234](0234-a-call-says-of-a-query-what-the-method-does-not-say.md), in point 7: a word of `WITH` that the
  method writes is marked in its file also where the method cannot read the query without what the call gives; and where
  only the call gives the mode, the call names what the query reads again with the mode
- Changed by: [0258](0258-a-variable-of-a-class-holds-what-the-code-gives-it.md), in point 11: where a method
  gives back a word such as `USER_MODE` with only some of its texts, how the statement runs is not known

## Context

Record 0108 holds the answer of the maintainer to Q7 of the [Phase 4 plan](../plans/phase-4.md): a class carries its
kind of sharing, and a query or a DML statement says whether it runs with the access of the user or after a check of
that access on the same object in the same method. Nothing is judged. Answer key v4 keys both, by hand, before any
reader of them existed: `sharing` lists the keyword of each of the 34 classes of the fixture project, and `modes` the
13 statements that run as the user or after a check, or have a word that could be taken for one.

The access answer of work package 7, which names the members that read or write a field and how each runs, is built in
part B with a record of its own. This record is about what the analysis keeps for it.

## Decision

1. **A class carries the keyword of sharing it declares** (`extraction/apex.ts`), as `attrs.sharing` of its
   component: `with`, `without`, `inherited`, or `none` where it declares none. That holds for an inner class and for a
   class a trigger declares, which do not take the keyword of the class around them (record 0108). An interface and
   an enum have no such attribute.
2. **A reference of a statement says how the statement runs, where the code says so** (`extraction/apex-resolver.ts`).
   Every `reads` and `writes` of the `via` `soql`, `sosl`, `dml` or `text` that the resolver gives while it reads a
   query, a search or a DML statement has three attributes: `runs`, `how` and `mark`. `runs` is `user` where the
   statement runs with the access of the user, `checked` where it runs after a check of that access, and `system`
   where the code asks for system mode. `how` says by what:

   | `how`                | `runs`    | What the code says                                                                |
   | -------------------- | --------- | --------------------------------------------------------------------------------- |
   | `user-mode`          | `user`    | `WITH USER_MODE` in the query                                                     |
   | `security-enforced`  | `user`    | `WITH SECURITY_ENFORCED` in the query                                             |
   | `as-user`            | `user`    | `insert as user` and the like                                                     |
   | `access-level`       | `user`    | `AccessLevel.USER_MODE` given to a method of `Database` or `Search`               |
   | `strip-inaccessible` | `user`    | `Security.stripInaccessible` around the query, or of the records the DML writes   |
   | `check`              | `checked` | `isAccessible()`, `isCreateable()`, `isUpdateable()` or `isDeletable()` before it |
   | `system-mode`        | `system`  | `WITH SYSTEM_MODE`, `as system` or `AccessLevel.SYSTEM_MODE`                      |

   `mark` is where that stands: `line` and `column`, and `file` where it is in another file than the reference. Where
   two statements give a reference at the same place, as two queries that run one text, each keeps its own, with the
   mode of its statement. The counts of the names in texts (record
   [0093](0093-the-coverage-counts-the-names-in-texts.md)) count references, so such a name counts once for each.

3. **The first that applies counts.** What the statement says itself (`WITH`, `as`), then the mode a call gives it
   (`AccessLevel`, `stripInaccessible`), then, for DML only, records that `stripInaccessible` gave, then a check.
4. **A check is one of the four methods of the describe of the object the statement is on** (`Schema.sObjectType.X`,
   `X.sObjectType.getDescribe()` and the like), made by the same member before the statement. For a query or a search
   of a text, that is before the call of `Database` or `Search` that runs it, wherever the text was written. Any of the
   four counts, whatever the statement does, and the mark is the check of that object nearest to the statement. A check
   of a field does not count, nor a check made in another method or through a helper, nor one on another object.
5. **`stripInaccessible` counts where what it strips is clear.** For a query, only `AccessType.READABLE` with the
   query written as its argument. For DML, the records that `getRecords()` of its decision gives, where the type of
   access fits the operation: `CREATABLE` for `insert`, `UPDATABLE` for `update` and `UPSERTABLE` for `upsert`, also
   through a cast and a variable that is not assigned again. Those records are of the object of the records the call
   was handed, also where the code does not cast them, so the DML writes that object, and a name that `get` or `put` of
   one of them is given is a field of it. Apex declares them a `List<SObject>`, which chooses the overload of a call
   they are handed to. The resolver reads them so since part D of work package 7, whose count of the public codebases
   found `update as user securityDecision.getRecords()` and the like, which wrote no object before.
6. **A search takes its mode for each object it returns**: the mode a call gives it, or a check of that object.
7. **A query that the text of a call gives to a method** (record [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md)) runs, where it
   is read again at the call, as the text says, or as the call of `Database` or `Search` in the method makes it run,
   or after a check the method makes before that call. A check of the member that calls does not count: it is of
   another member. A word of `WITH` that the method writes in its own part of the text is marked where the method
   writes it, with its file, and one that the call gives where the call writes it. A method that hands the text on to
   another changes nothing of this: the method that runs the query decides.
8. **A query in the filter of another takes the mode of the outer one. What a query binds takes none.**
9. **A statement that is not marked runs in system mode, or its mode is not known.** Nothing is flagged (point 4 of
   record 0108).

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record. The maintainer can strike any of them.

- **`SYSTEM_MODE` is marked too**, as `runs: system`, since the code says it on purpose. Key v4 has one.
- **A check counts whether or not the code uses its result.** The resolver does not follow conditions: a check whose
  result is never read still marks the statements after it. Code usually returns or throws when a check fails, and
  the mark says where the check stands, so a reader can see it.
- **The four methods of a check count for every statement.** `isAccessible()` before an `insert` marks it as
  `checked`. The record says what the code checks, not whether it checked the right thing.
- **The parser does not read a mode in a search.** Its grammar has no `WITH USER_MODE` after `RETURNING`: a class
  that holds one does not parse, and is the error `APEX_MALFORMED`. Whether Salesforce takes such a search was not
  checked. A search is marked only by what a call gives it and by a check.
- **Records that `stripInaccessible` gave count for the DML that writes them, also where the code adds to them
  between the two**, as with `add` of the list. The resolver follows the variable, not what is done to the list it
  holds: a record added after the strip was not stripped, and the statement is still marked. A variable that is
  assigned again is not followed, and the statement is not marked. The mark says where the strip stands.
- **`AccessLevel` counts only where it is written in the call.** A level held in a variable or given by a method is
  not followed, and the statement is not marked.
- **The API version of a class is not read here.** Record 0108 has the answer name it. It is read with that answer,
  in part B.
- **No answer changes.** The attributes are kept with the references in the store. `impact` and `compare` do not show
  them, and a reference that differs only in them does not differ. The cross-check is not affected. The correction of
  point 5 is no attribute: it adds the references of DML, `get` and `put` on such records, which answers hold.

## Consequences

- The 34 kinds of sharing and the 13 entries of `modes` of key v4 are found (`extraction-apex-modes.test.ts`), and
  the golden file of the components of Apex holds `sharing` for each class.
- Part B can answer, for a field, which members read or write it, with the sharing of their class and how each
  statement runs, from the store alone.
- A check made through a helper, a level held in a variable and a mode in a search are not seen, and such a statement
  reads as running in system mode.
