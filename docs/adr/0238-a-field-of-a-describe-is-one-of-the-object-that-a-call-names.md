# 0238. A field of a describe is one of the object that a call names

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (the fourth step of what the maintainer asked for on 22 December 2026, to follow the names that a
  class keeps in maps its constructor fills, with the choices the author made in building it, which the maintainer can
  strike)
- Changes: [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 1: the object of a map of fields is
  no longer only what the method knows of it, but also what a call names
- Changed by: [0239](0239-the-keys-of-a-map-of-lists-are-texts-and-each-goes-with-its-list.md), in point 7: the keys of
  a map are texts that are followed; and [0257](0257-a-record-of-any-object-is-of-the-object-that-the-code-gives.md),
  in point 7: a record that `newSObject()` makes of an object that a call names is of that object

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
   asks for one object. Of several, it is not known which one a describe is of, and the field is not followed, also
   where the code knows some of them.

2. **A field goes with each object it can go with.** `get` of such a map puts each text of the field together with each
   text of the object, as two texts are put together (record
   [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md)): the object of a record of custom
   metadata goes with the field of the same record, and of a condition on a parameter that the method never assigns,
   what one way gives does not go with what the other way gives (`pairsOf` of `extraction/apex-texts.ts`). As many
   fields are followed of each object as of one (record 0220). A call that gives a part of either of the two reads the
   pairs of the method, and not the two on their own, so what ties them in the method still does.

3. **A describe of one of two objects.** Where a condition or `??` gives the token, the describe or the map of fields of
   one of two objects, the field is one of each, also where the code writes one of them, as `Invoice__c.SObjectType`,
   and each under the condition of its way. Before, only the first of the two was taken, and nothing was said of the
   other. Where the type of what one way gives says no object, as of `getReferenceTo()[0]` or of a map that is a
   parameter, the field is one of the object that the other way names, and the warning of point 5 says that it can be
   one of another. A list of describes that the code adds to, sets an item of, hands on or keeps in a variable or a
   constant of a class can hold the describe of another object as well: the field is one of the object that is known,
   and the warning of point 5 says that it can be one of another.

4. **The call reports what it gives a part of.** Where the call gives the object or the field, the field is the caller's
   reference. It stands where the name of the field stands, and at the call where the method writes that name. Where the
   method knows both, the reference is the method's, as before.

5. **What is not known.** Where the object is known and the field is not, the reference is a `possible` one to the
   object. Where the method does not know the field, each call that names the object has such a reference beside the
   warning of the method. Where the object is not known and the field is, the warning `PATH_NOT_FOLLOWED` names the
   field, in the method or at the call, whichever does not know the object. The same holds for one of several texts: of
   an object that can also be one that is not known, the field is one of the known object, and the warning says that it
   can be one of another.

6. **`fields` of a describe is no list of that name.** A list or a map called `fields` was not followed in code that
   also writes `describe.fields.getMap()`, because the analysis took it for a list that is handed on. No list and no map
   has a method `getMap`, so such a use says nothing of the list.

7. **What stays.** A map of fields that a method gives back, that a method is handed as a parameter or that a variable
   of a class keeps is not followed, and neither is one that a variable is given after its declaration: a field that is
   taken from it gives nothing, also no warning. A record that `newSObject()` makes of an object that a call names, and
   a field set of such an object, are not followed either, and a warning says so. Where the describe is of one of two
   objects and the method knows the first of them, both are taken as of that one, and nothing is said of the other. Of a
   conditional in a conditional that gives one object on two ways, the conditions of the two are not kept, so a field
   that goes with neither way can be named. The keys of a map (`keySet()`) are no texts that are followed.

## Consequences

- `extraction-apex-described.test.ts` holds each of the points.
- The sub-agent that reviewed the change found that of `flag ? describe of A : describe of B` only A was kept, and that
  a list of describes that the code changes kept its first item alone. Point 3 answers both. A second review found that
  a way whose type says no object was passed over without a word, which is corrected too.
- 41 deliberate faults were put into the change one at a time. The tests catch 37. The other four make no difference
  that shows: they only keep or follow more texts than are needed for the same names and the same warnings.
- In the eight public codebases, 13 references are new, in EDA and PMM, each a field that a test hands to a method
  together with its object. Three of them name a field that the object lacks, as the tests mean them to. A `possible`
  reference to an object moves from a method to the call that hands it the fields. Four warnings of a method that checks
  access are gone, and each call that does not know the field has one instead. In NPSP, two warnings are new, where the
  name of an object is written with and without the prefix of a package.
- Key v5 does not change: the fixture project holds no such code. No org was asked.
