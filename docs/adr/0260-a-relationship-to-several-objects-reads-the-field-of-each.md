# 0260. A relationship to several objects reads the field of each

- Status: Accepted
- Date: 2026-12-31
- Decisions: none (the last of the five steps that the maintainer chose on 2026-12-30 for fewer warnings, "all five, in
  this order", with the choices the author made in building it, which the maintainer can strike)
- Changes: [0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md) and
  [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md): a path of Apex through a relationship that leads to several
  objects is followed where the description of the org, or the model of the standard objects, names them

## Context

A lookup of Salesforce can point at records of several objects. The owner of a case is a user or a queue, which is a
`Group`, and the folder of an email template is a folder, a user or the organization. Of `Owner.Name`, code never says which
of them it reads. The resolver of Apex stopped there with `PATH_NOT_FOLLOWED` wherever the org described the lookup, though
the description names the objects: after records 0255 to 0259 this was one of the larger groups of such warnings that a
snapshot can answer. An impact answer about `User.Email` did not hold a class that reads `Owner.Email`.

In a repository, which holds no description, the short lists take an owner for a user, and still do.

## Decision

**What Apex reads through a relationship to several objects is read on each of them that has it, as `possible`.**

1. **Which objects.** Those that the description of the org names for the lookup, and where the org did not describe the
   object, those of the model of the standard objects. Where the short lists take one of the objects of the model, as the
   user for the owner of a case in a repository, that one alone is read, `probable`, as before (record 0187).
2. **Which of them have it.** An object has a field, or a relationship, that a file, its description or the model
   defines. An object that the org described and that lacks the name is left out: of `Owner.Profile.Name`, only a user
   has a profile. The model says nothing of what an object lacks, with three exceptions, `Group`, `Folder` and
   `Organization`, which take no custom field and no record type, and which no snapshot holds a file of. The tier is
   `possible`, since the record is of one of the objects, and `probable` where only one has the name and no other can
   have it unseen. What stands after a relationship goes on from each, with the same tier at most. After one that a text
   names, `getSObject('Profile')`, the names are not followed in an org, and the warning says so.
3. **What stays a warning.** `PATH_NOT_FOLLOWED` stays where none of the objects has the name, beside the references where
   an object can have it unseen, since nothing in the snapshot says every field of it, and where the relationship can lead to
   more than 10 objects. `What` of a task leads to every object with activities, and a field `Name` of each would put the
   class into the answer about each of them and say nothing. The names after a name that can be unseen join the warning,
   and where the relationship of one of the objects leads to nothing known, the next name leaves one.
4. **`Type`.** `Owner.Type` and `What.Type` are the name of the object of the record, `User` or `Queue`, and no field of it.
   They give nothing, also where the short lists take one object, and for the owner of a record of an object that nothing
   describes: `Owner.Type` was read as a field `Type` of `User`, which no org has. Two things are still read. `Type` of a
   record that a lookup to one object leads to, as `Who.Account.Type` of a task, is the field of the account. And
   `Folder.Type` of an email template stays a field of `Folder`, which has one: whether Salesforce reads that lookup as it
   reads an owner was not verified.
5. **One of two records.** Of `isRed ? one.Owner : two`, a name is read on what the owner can be and on what the other
   record is, each as it is alone, whichever comes first (`eitherRecord`). One that surely lacks the name is left out
   where the other can have it, as the account for `get('Email')` where the org's description of an account has no such
   field. Where nothing is known of the other, the name leaves its warning, beside the references. This holds while the
   record stays in the expression or a variable of the method. Handed to a method, given back, kept by a class or put in
   a list, or given to the variable by two statements (`if (isRed) one = a; else one = b;`), it is what it was before,
   and what is written to the database is taken from the first way.
6. **The text of the warning.** Where the objects of the relationship are known, the warning says that not every one of them
   is known to have the name, and not that the object is not known.

**What stays.** An owner that is handed to a method, given back, kept by a class as an `SObject` or put in a list of
them leaves its warning, as before. `TYPEOF` in a query names the object of each way itself, and is read as before. What
a query says of the record elsewhere does not narrow what it is of: after `TYPEOF Related WHEN UserRole …`,
`one.Related.Name` is read on each object that has the field, and so is `Folder.Name` beside a condition on
`Folder.ParentId`, which only a folder has. A `put` of a field writes it on each object that has it, as an assignment
does. A statement of DML on such a record is not followed, and where the short lists take one object for it, that one is
written, as before. The other readers, of formulas, flows and email templates, take the object that their text or the
short lists say (record 0141).

## Consequences

- `extraction-apex-several.test.ts` holds the points.
- On the eight public codebases nothing changes but two warnings of NPSP on `Record.Type` of a duplicate record item, which
  are gone. Their code holds no other path through such a relationship that the short lists do not take. They are read as
  repositories, without a description, so the effect shows in a snapshot of an org.
- An answer about a field of `User` or `Group` such as `Name` or `Email` now holds the code that reads it of an owner, as
  `possible`. An impact answer lists more, and says of each such result how sure it is.
- A pair of a class and an object that Salesforce reports and the analysis lacks is a warning only while the class leaves a
  path through a relationship that was not followed (record 0183). A class whose only such path is `Owner.Type` leaves none
  any more. Whether Salesforce reports a pair for it is not known; if it does, the pair is the error `REFERENCE_MISSED`.
- An analysis made before this change has to be made again (`orglens analyse <source>`).
