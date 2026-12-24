# 0240. A name in a map of fields of no known object is said not to be followed

- Status: Accepted
- Date: 2026-12-24
- Decisions: none (a fault that random programs and a review found while record 0239 was built, older than it, which the
  correctness gate (`docs/plans/correctness-gate.md`) corrects because the analysis passed over names of fields without
  a word of it, and the choices the author made in correcting it, which the maintainer can strike)
- Changes: [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), in rule 1: `get` of a map of fields names a field
  also where the map is not known to be the one of an object

## Context

`Schema.SObjectType.Invoice__c.fields.getMap().get(name)` reads the field of the object, also through a local variable
that the code declares with that map (record 0090). A map that the code gets in another way was a map as any other: one
that a method gives back, that a variable of a class keeps, that is a parameter, or that a variable is given after its
declaration. `get` on it with the name of a field gave nothing, and nothing said so. Classes that keep the describes of
many objects, and hand out the fields of one by the name of the object, are common: the public codebases hold about 80
such uses.

## Decision

1. **The name is said not to be followed.** `get` of a map from texts to tokens or describes of fields
   (`Schema.SObjectField`, `Schema.DescribeFieldResult`), of which nothing says the object, takes a name as `get` of a
   record of no known object does. A name that is known is in the warning `PATH_NOT_FOLLOWED`, which counts for an
   answer that holds a field of that name. One that is not known has the warning without a name. A name that a call
   gives is said at the call.

2. **No object is guessed.** The object is not taken from the text that the method that gives the map is called with, as
   in `fieldsOf('Invoice__c').get('Status__c')`: what the method does with it is not followed.

3. **A copy is a map of no known object.** `clone()` of the map that `getMap()` gives was no map at all for the
   analysis. Code copies the map to put fields of another object into it, or to take some away. So a name in the copy is
   said not to be followed as well. The map of all the objects names the same objects in a copy, and is read as before.
   A copy of it that a variable of a class keeps is one it keeps (record
   [0112](0112-a-name-from-the-describe-a-class-keeps-is-not-followed.md)), of which nothing was said.

4. **What stays.** A map whose keys are texts but no names of fields, as one from a feature to the field it uses, gives
   such a warning too: nothing tells its keys from names. A map whose keys are no texts, as numbers or ids, gives none.
   `containsKey` names nothing, as before, and neither does `remove`, also where the code uses the token it gives back.
   Where a method gives back `Schema.getGlobalDescribe()`, or a local variable is given it after its declaration, the
   name of an object that `get` takes is still passed over without a word.

## Consequences

- `extraction-apex-described.test.ts` holds each of the points. Nine deliberate faults, put into the change one at a
  time, each fail it.
- In the eight public codebases no reference moves. 683 warnings are new, at places of which nothing was said before,
  most of them calls of the methods that hand out a field. 370 hold the name of the field. 313 do not know it, and count
  for every answer about a field. 24 of these were drawn at random and read: each takes a field by a name.
- Key v5 does not change: the fixture project holds no such map. No org was asked.
