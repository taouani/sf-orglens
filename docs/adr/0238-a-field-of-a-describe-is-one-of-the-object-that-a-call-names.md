# 0238. A field of a describe is one of the object that a call names

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (the fourth step of what the maintainer asked for on 22 December 2026, to follow the names that a
  class keeps in maps its constructor fills, with the choices the author made in building it, which the maintainer can
  strike)
- Changes: [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 1: the object of a map of fields is
  no longer only what the method knows of it, but also what a call names

## Context

Code that works on any object is often handed two names:
`Schema.describeSObjects(new String[]{ objectName })[0].fields.getMap().get(fieldName)` takes the describe of the one
and the field of the other. A call that gave such a method both, as `mask('Invoice__c', 'Status__c')`, named the object.
Of the field, the analysis said that nothing says which object it is a field of: the text of the object was read at the
call, and forgotten where the describe was made. So a field that code reads or clears in this way was not found, also
where the names stand in custom metadata.

## Decision

1. **A describe keeps the texts that name its object.** Where the texts are not one name that is known, the token of the
   object, its describe, `fields` of it and the map that `getMap()` gives keep them (`NamedObject` of
   `extraction/apex-resolver.ts`). They are the texts as they are where the describe is made: a variable that is given
   another text afterwards changes nothing of it. The describe of `Schema.describeSObjects` keeps them where the code
   asks for one object. Of several, it is not known which one a describe is of.

2. **A field goes with each object it can go with.** `get` of such a map puts each text of the field together with each
   text of the object, as two texts are put together (record
   [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md)): the object of a record of custom
   metadata goes with the field of the same record, and what one way of a condition gives does not go with what the
   other way gives (`pairsOf` of `extraction/apex-texts.ts`). A call that gives a part of either of the two reads the
   pairs of the method, and not the two on their own, so what ties them in the method still does.

3. **The call reports what it gives a part of.** Where the call gives the object or the field, the field is the caller's
   reference. It stands where the name of the field stands, and at the call where the method writes that name. Where the
   method knows both, the reference is the method's, as before.

4. **What is not known.** Where the object is known and the field is not, the reference is a `possible` one to the
   object. Where the method does not know the field, each call that names the object has such a reference beside the
   warning of the method. Where the object is not known and the field is, the warning `PATH_NOT_FOLLOWED` names the
   field, in the method or at the call, whichever does not know the object. The same holds for one of several texts: of
   an object that can also be one that is not known, the field is one of the known object, and the warning says that it
   can be one of another.

5. **`fields` of a describe is no list of that name.** A list or a map called `fields` was not followed in code that
   also writes `describe.fields.getMap()`, because the analysis took it for a list that is handed on. No list and no map
   has a method `getMap`, so such a use says nothing of the list.

6. **What stays.** A map of fields that a method gives back, that a method is handed as a parameter or that a variable
   of a class keeps is not followed, and neither is one that a variable is given after its declaration: a field that is
   taken from it gives nothing, also no warning. A record that `newSObject()` makes of an object that a call names, and
   a field set of such an object, are not followed either, and a warning says so. The keys of a map (`keySet()`) are no
   texts that are followed.

## Consequences

- `extraction-apex-described.test.ts` holds each of the points.
- 25 deliberate faults were put into the change one at a time. The tests catch each but one, which makes no difference
  that shows: it keeps the text of an object that is one known name as well.
- In the eight public codebases, 13 references are new, in EDA and PMM, each a field that a test hands to a method
  together with its object. Three of them name a field that the object lacks, as the tests mean them to. A `possible`
  reference to an object moves from a method to the call that hands it the fields. Four warnings of a method that checks
  access are gone, and each call that does not know the field has one instead. In NPSP, two warnings are new, where the
  name of an object is written with and without the prefix of a package.
- Key v5 does not change: the fixture project holds no such code. No org was asked.
