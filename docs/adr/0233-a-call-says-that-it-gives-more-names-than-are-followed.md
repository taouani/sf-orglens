# 0233. A call says that it gives a method more names than are followed

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (a fault that was found while a later part of work package 5 of the correctness gate
  (`docs/plans/correctness-gate.md`) was built, which the gate corrects because the analysis missed references without a
  word of it, and the choices the author made in correcting it, which the maintainer can strike)
- Changes: [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 2, and
  [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md), in point 3: where a call makes more texts of what a
  method does than are followed, it says that there are others

## Context

Rule 2 of record [0090](0090-the-resolver-of-apex-reads-names-in-texts.md) follows a value as its first 15 texts where
it can be more than 16, and a part that is not known stands for the others where the code uses the value (`OTHERS`; the
limits are those of record [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md)). So a method
that goes through a list of 20 names the code writes, and reads the field of each, is reported with 15 fields and a
`possible` reference to the object, and an answer about any other field of the object says that it may miss something.

A use of a text or a list that a method is handed is read again at each call (records
[0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md) and
[0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md)). What stands at the call is taken for the method's own,
which the method reports, and only what stands elsewhere for the call's. The part that stands for the others has no
place: it stands nowhere in the code. So at a call it was taken for the method's, and the method knows nothing of it:
neither reported it. In `use(log, new List<String>{ ... })` with 20 names, where `use` goes through the list and reads
the field of each, the call was reported with 15 fields, and the other five were lost without a word. So it was for a
list a map holds, for a list that a second method hands on, and for what a method puts together of two texts or lists
that a call gives, as soon as it is more than 16 texts.

The fault has stood since record 0091 for texts and since record 0219 for lists. The random classes of a later part of
work package 5 found it.

## Decision

1. **The call reports it.** The part that stands for the others is marked (`others`), and where a call makes texts of a
   use of a method that hold it, it stands at an argument: the one that gives the most texts, or the list with the most
   items, of those that stand in the use (`othersAt` of `extraction/apex-texts.ts`, `placeGiven` of the resolver). It is
   then reported as any part that a call does not know: a `possible` reference to the object at that place, or a
   `PATH_NOT_FOLLOWED` where no object is known.
2. **Beside a parameter of the caller.** Where that argument is a parameter of the method that calls, it is said there
   whatever the calls of that method give the parameter: they give only the parameter, and not the names that are left
   out.
3. **What the method does itself.** A method that writes more names than are followed in its own code, and puts a text
   of a call before each, says so itself, as before, and the call says nothing of it. A method can also have fewer texts
   where it is reported than its calls make of it, because what another method gives back to it is then only what its
   calls can make of that (record [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md)). It says that
   there are others there too, where they were left out of what its calls read again (`leftOut`).
4. **A query that cannot be read.** What is said of the text of a query that cannot be read with what is not known of it
   stands at the first part of it that is not known and that no text of the same value that could be read holds. It
   stood at the object of the query, or at the first part. So the call says it of the names that are left out, and a
   method says nothing any more of a query that only lacks what its calls give: each call reads it with what it gives.
5. **The limit stays.** A list of more than 16 names that the code writes out is followed as its first 15, as point 4 of
   record [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md) says. `String.join` of a list
   makes one text of all its items and is not cut.
6. **What stays as it was.** The part says that there are other names, and not which. Where code asks for a record of a
   custom metadata type by a name that is not known, or by more names than are followed, it is read as every record of
   the type (record [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md)), and no reference says that the
   code can ask for another record than those it names. A name in a query of which the method writes the first
   characters and the call the others is still lost without a word: that is an older fault, which the review of this
   change found, and gets a change of its own.

## Consequences

- `extraction-apex-many.test.ts` holds a list of 20 names written at the call, kept in a variable, in a map under a key
  the method writes and under one the call gives, put together with a text of the call, and handed on by a second
  method; 16 names, which are all read, and 17; a method that writes the names itself, or some of them before those of
  the call; names beside parameters of the caller; a method that has fewer texts where it is reported; queries of which
  a part is cut or that cannot be read; and the warnings with their lines. Seventeen faults were put into the change,
  and the tests catch fourteen. The other three change nothing that is said: which of two arguments that give as many
  names the place is of, and two conditions that no text meets.
- 12,160 random programs, each a chain of up to three methods that hand on names, lists and a map of up to 24 names,
  were run and held against the analysis: each name that a run reads is named, or the class says that some are not
  known. Of 6,080 of them, the analysis had lost names without a word in 804.
- On the eight public codebases, the analysis reports one reference and one warning more, and nothing else moves. A test
  of NPSP hands a method a set of more than 16 names of user permissions, and the call now has a `possible` reference to
  the permission set (`USER_UserService_TEST.cls`, line 398). A test of Volunteers for Salesforce hands
  `VOL_SharedCode.LookupContact` four names of fields, of which the method can make more than 16 query texts, and the
  call now warns that the query is not known whole (`VOL_SharedCode_TEST.cls`, line 150). The first 15 texts name each
  of the four fields, so that warning says more than is needed: the analysis cannot tell.
- An answer about a field of an object that such a call reads can now say that it may miss something where it did not.
  That is what it should have said.
- The note on what the model of the standard objects moves (`docs/research/gate/model-moves.md`) has the reference and
  the warning in its counts, and nine warnings of page layouts that the change of record 0228 had left out of it.
- The fixture project holds no such call: key v5 does not change. No org was asked.
