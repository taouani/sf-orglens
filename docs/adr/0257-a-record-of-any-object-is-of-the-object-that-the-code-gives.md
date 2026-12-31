# 0257. A record of any object is of the object that the code gives

- Status: Accepted
- Date: 2026-12-31
- Decisions: none (the third of the five steps that the maintainer chose on 2026-12-30 for fewer warnings, "all five, in
  this order", with the choices the author made in building it, which the maintainer can strike)
- Changes: [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 5: a record, a token, a describe and an
  id are handed on with their object, and the name that the code takes from a token is a text;
  [0238](0238-a-field-of-a-describe-is-one-of-the-object-that-a-call-names.md), in point 7: a record that `newSObject()`
  makes of an object that a call names is of that object; and
  [0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md), in point 7: DML on a list of `SObject` writes
  the objects that the code puts in it
- Changed by: [0258](0258-a-variable-of-a-class-holds-what-the-code-gives-it.md), in what it leaves open:
  the records, tokens and describes that a class keeps, and the query of a batch job that its constructor puts together, are
  followed

## Context

Code that works on records of any object declares them as `SObject`: a helper `save(List<SObject> records)`, a list
`List<SObject> all = new List<SObject>()` that one `insert` writes, the `scope` of a batch. The analysis took such a record
for one of no known object, whatever the code puts there. So a field that `get` or `put` names of it and an object that DML
writes were in no answer, and a warning `PATH_NOT_FOLLOWED` said so at each place. In the public codebases and in a copy of
the snapshots of the maintainer, these were the largest group of the paths of Apex that were not followed.

## Decision

**A record that the code declares for any object is of the object of what the code gives it: in the member itself, and at
each call of a method. What nothing says stays a warning, which the method gives once.**

1. **A call gives the object too.** Where a method takes a record, a list, a set or a map of records, a token or a
   describe of any object, the object of what a call gives it is a part of its texts that the call fills, as a `String`
   is (record 0091). The same holds for an `Id` that the method asks for its object with `getSObjectType()`, and for a
   `String` that it makes records of with `JSON.deserialize`, also where it only hands the id or the text on to a method
   that does. So `one.get('Status__c')`, `one.put(name, value)`, `insert
records` and `'SELECT Id FROM ' + one.getSObjectType()` are read again at each call. The field or the write is the
   caller's reference, and stands at the call, or at the name of the field where the call gives that. It is `probable`,
   as every name that a text gives.
2. **A variable holds what the member gives it.** A variable of any object that the member gives another record, and a
   list or a map that it fills with `add`, `put` and the like or hands to a method of the snapshot that fills it, holds
   records of every object that the member gives it anywhere, whatever the order. The member is read a few times to
   learn them, as one list can be filled from another. A list that the member only starts with records, and does not
   fill, is of their objects. Where the member fills a list and also hands it to code that the snapshot does not hold,
   and where it gives a list of any object to another variable that it fills, to a variable of a class or to a new
   object, the list can hold a record of another object as well, and a warning says so. DML on such a list is
   `confirmed` for an object that the code writes as a type, and `probable` for one that only a text names.
3. **The scope of a batch is of the query that starts it.** `execute(context, scope)` is given records of the query that
   `start` of its class gives, or `start` of a class that extends it, in brackets or as a text, also through
   `Database.getQueryLocator`, and what a call of `execute` in the snapshot gives it.
4. **The records of a query in a text are of its object.** Also where only a call names it, as in
   `Database.query('SELECT Id FROM ' + kind)`, and where the rest of the text cannot be read as a query. The rows of a
   query with an aggregate function are of none: what the code takes of one by a name, such as `expr0` or an alias, is
   no field, and gives neither a reference nor a warning. Nor does an alias that the code puts together, as
   `'toLabel(' + field + ') ' + title + 'Label'` does (point 8 of record 0255): each name that begins and ends with
   what the code writes of it is one. Where the code puts the name that it reads together too, it is one also of a query
   that another class writes.
5. **The name of an object is a text.** `getName()` and `getLocalName()` of a describe, `toString()` of a token,
   `String.valueOf(token)` and `'' + token` give the name of the object, where it is known. So a condition such as
   `WHERE Object__c = :name` leaves the records of custom metadata of the object that the call gives.
6. **A way that is for one object is read for it alone.** `record instanceof Invoice__c`, `switch on record`, a
   comparison of `getSObjectType()` with a token and one of the name of the object with a text choose the way: what a
   call gives does not run a way that is for another object. In such a way the method knows the object itself, and names
   the field itself. DML on a whole list in a way that one of its records chooses writes the other objects of the list
   too.
7. **An object that lacks the field is left out where it need not have it.** Where the records of one use can be of
   several objects, a field that some of them have is one of those. So it is where the use can be one that is never made
   on the object: in a method that asks for the object of a record, and at a call that can run several methods, as of an
   interface. An object lacks a field where the description of the org says so, and a custom object any name without a
   suffix that Salesforce gives no custom object, such as `StageName`. In a repository, that no file defines a custom
   field, where one defines the object, is enough only where another of the objects has it, or in such a method or at
   such a call where a file defines a field of that name on another object. In all other cases the reference and the
   warning `FIELD_NOT_DESCRIBED` stay as they were.
8. **What is not known is said once.** Where a call gives a record of no known object, the method says that nothing says
   which object the field is of or which the DML writes, once and at its place, and the call says nothing. Where the
   call gives the name of the field itself, or a text that names the object, the call says it. A text of a query is said
   at each call, as record 0091 has it.
9. **The type that Apex declares chooses an overload.** `clone()` of a record that the code declares for any object, and
   `newSObject()` of a token, are an `SObject` for the method that a call runs, though their object is known.
10. **A list without a record adds none.** `chosen != null ? chosen : [SELECT ...]` gives the records of the query where
    `chosen` is a private variable of the class that starts as `null` or as a new list, and that the code of its file
    gives nothing and hands to no method: a class has such a variable for its tests. So does a new list without an item
    beside the query, also as one of two values that a method gives back. Until now such a list stood for every record of
    the type, and the names of all of them were read of the object that the condition of the query names.

**What stays.** The object of a record that a variable of a class keeps is not followed, also not the event that a class
for the conditions of transaction security policies keeps for the classes that extend it, nor the text of the query of a
batch that its constructor sets. The next step does it. A field set that the code takes from the describe of a record is
not followed either, with a warning. A field that is taken by a name that nothing says is a `possible` reference to the
object, where the object is known. A name that a call now makes known, and that the method takes out of the map of every
object that its class keeps, leaves the warning of record
[0112](0112-a-name-from-the-describe-a-class-keeps-is-not-followed.md) at each such call. An override of a method is
given what every call of it that it can be the end of gives, though the code that starts it may choose by a setting
which one runs.

The ways of point 6 are told apart for what a call gives, and not for a record of a list that the member itself fills,
or of a variable that holds what other code makes: there each way names every object, or none, and point 7 alone leaves
one out. A condition on one record of a list counts for any record of that list that the way uses. A parameter that the
method gives another record holds what the calls give as well.

## Consequences

- `extraction-apex-generic.test.ts` holds each of the points, and `extraction-apex-sorted.test.ts` point 10.
- In the eight public codebases there are more than 3,200 new references: 0 in Coral Cloud, 24 in Outbound Funds, 89 in
  PMM, 199 in V4S, 259 in Nebula Logger, 413 in Apex Recipes, 633 in EDA and 1,601 in NPSP. A sample of about a hundred
  was read beside the code: each names an object that the call gives. That such an object has the field was not checked,
  and in a repository it need not have. The fields of a customizable helper, such as the one that copies an address, are
  now found at each call of it. 20 references are gone: a call that was `probable` to each of two methods of a name is
  now `confirmed` to the one that the type of its argument tells.
- The warnings `PATH_NOT_FOLLOWED` fall from 41 to 28 in Apex Recipes, from 119 to 93 in Nebula Logger, from 76 to 30 in
  PMM, from 356 to 329 in V4S and from 9 to 6 in Outbound Funds. In EDA they stay as they are (563 and 562) and in NPSP
  they rise from 2,287 to 2,334: the helpers of the two take an object by its name out of the map of every object that
  their class keeps, and with more names known at the calls, there are more warnings of record 0112. The next step
  follows such a map.
- An analysis made before this change has to be made again (`orglens analyse <source>`).
