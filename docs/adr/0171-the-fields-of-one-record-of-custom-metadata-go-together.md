# 0171. The fields of one record of custom metadata go together in a text

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (builds the second of the three ways of "the values of a text that go together" of work package 2
  of the plan of the correctness gate, which the maintainer approved on 9 December 2026, with the choices the author
  made in building it, which the maintainer can strike)
- Changes: [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md), in rule 1: a text that a field of a record
  holds is made under the condition that the variable the code reads it on holds a record that holds the text; and
  [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md), in rules 2 to 4 and 6: a condition can be on
  such a variable too, a call drops those on the variables of the method it calls and keeps those on the caller's, so
  that two texts a call hands a method go together as one record holds them, and a variable declared before a loop
  drops those on the variables of the loop
- Changed by: [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md), in rule 6: a value of more
  than 16 texts keeps its conditions where it is of at most 16 forms and at most 1,024 texts of one form, so the texts
  of two fields of the records of a type of more than 16 records still go together by record; and
  [0255](0255-a-name-stays-with-the-query-that-the-code-puts-it-in.md), in rule 3: a condition of the code on
  a field of such a record says which records run the way it stands in

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) names three ways in which the resolver of
Apex combines the values of the parts of a text freely, also in ways the code never does. Record
[0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md) built the first. This record builds the second: "a
loop over records of custom metadata that takes the object from one field and the field from another pairs the object
of one record with the field of another". Record [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md) reads
a field of a record of a custom metadata type that holds a text as the texts that the records of the snapshot give it.
In

```apex
for (Billing_Rule__mdt rule : Billing_Rule__mdt.getAll().values()) {
    Database.query('SELECT ' + rule.Field_Name__c + ' FROM ' + rule.From_Object__c);
}
```

`rule.Field_Name__c` is each field name that a record holds, and `rule.From_Object__c` each object name, and `+` put
each of the one with each of the other. So the query of each object named the fields that the records hold for the
other objects: a `FIELD_NOT_DESCRIBED` where the org describes the object, a reference that is not resolved in a
repository, and a wrong `probable` reference where the other object happens to have a field of that name. A large org of
the maintainer's own choosing showed it, with the object and the field in two fields of text of each record.

The plan says: "The gate makes each value of a part remember where it comes from: the record of custom metadata, the
branch of a condition on a parameter, or the value of a parameter that is not a text … It combines only values of the
same record, branch or value."

## Decision

1. **A variable that holds one record.** A local variable, a parameter and the variable of a loop that the code never
   assigns again hold one record at a time: the fields the code reads on it are of the same record. The resolver gives
   each such variable a number of its own. A variable that the code assigns again can hold another record after it, and
   gets none. Nor does one whose record the member changes, by a field it sets on it, also through a relationship, or by
   `put` or `putSObject` on it: such a field need not hold what a record of the snapshot holds.
2. **The record a text is of.** Where the code reads a field of rule 1 of record 0092 on such a variable, as
   `rule.Field_Name__c`, each text the field gives is made under a condition of rule 2 of record 0170: that the variable
   holds one of the records of the snapshot that hold that text, by their names, in any case of the letters. A text
   that two records hold is made where the variable holds either. A part that is not known, which rule 3 of record 0092
   adds, is under no condition: it can be of any record. A field read on anything else, as
   `Billing_Rule__mdt.getInstance('Default').Field_Name__c` or an item of a list, is under no condition, as before.
3. **Combined only where they can hold at once.** Rule 3 of record 0170 applies: two texts are put together only where
   the variable can hold a record of the one and of the other. So the field a record holds goes only with the object
   the same record holds, and a record that holds a field and no object, whose query names the object `null` when the
   code runs, gives no query, unless the code sets the object (rule 1). A condition on one variable says nothing of another, and nothing of a parameter of the
   same number.
4. **At a call.** A call has no variable of the method it calls. A text that the method gives back, or that a use of
   rule 2 of record 0091 holds, was made of the fields of one record in the method already, and the call drops the
   conditions on its variables: what two calls give goes together in any way. The conditions on the caller's own
   variables stay with the texts the call hands the method, so that a method that is handed two fields of one record
   puts them together as the record holds them. Rule 6 of record 0170 takes two parameters that a call gives several
   texts each on its own; a text of the one and a text of the other that conditions on one variable of the caller rule
   out are now not put together.
5. **In a loop.** A variable that a loop declares, its own or one in its body, holds another record at each round. A
   variable declared before the loop, or in the first part of a `for`, keeps its text from one round to the next. So a
   text that the body puts into such a variable drops the conditions on the variables of the loop and of the loops in
   it, and goes with a text that another round made, after the loop and in the body itself: two fields that the body
   puts into two such variables can be of two records, and so can one such field and a field the body reads on the
   variable of the loop. A condition on a variable declared before the loop stays, and a variable of the body of a loop
   that an inner loop sets keeps those on the variables of the outer loop, which hold one record through the inner one.
   The resolver reads the body of a loop once, as record 0090 says, so a text that the body reads before it assigns a
   variable is that of the variable before the loop.
6. **What is not followed.** A field of the type `MetadataRelationship`, as before (rule 6 of record 0092). What a
   method gives back of the record it is handed: its fields give every text the records hold, at each call, as before.
   A method that is handed a record and sets a field of it: the caller still takes the field for the texts the records
   of the snapshot hold, by record.
   A record that a list holds, read through the list, and a record of a map, as `getAll().get(name).Field_Name__c` on a
   name that is not known: each read is of any record. A value of more than 16 texts keeps no condition (rule 5 of
   record 0170).

## Consequences

- The class `BillingRuleRows` of the fixture project holds the case: a loop over every record of `Billing_Rule__mdt`
  runs a query of the object that the new text field `From_Object__c` of a record names, for the field that
  `Field_Name__c` of the same record names. Two new records give both fields a value, `Invoice_Status` for the status of
  an invoice and `Line_Amount` for the amount of a line, and the other five keep theirs. Key v5 keys the two fields and
  the two objects of the two records, and nothing else. Before this record, the analysis read also the status and the
  quantity on the line, the late fee on the invoice, a lookup `Account` of each object, the credit limit of the account
  and the fields of each object on the other: six wrong `probable` references and three that are not resolved. Now it gives the
  keyed references and no issue. The test org has not deployed the class, the field or the records yet: the next run of
  "Live org" with the step `deploy` does.
- The tests of the texts hold rules 2 to 5: two fields of one variable, a field held by two records, a condition on a
  variable beside one on a parameter of the same number, a call, also one whose argument rules out a record of a
  condition of the same number, and a variable declared before a loop. A test of the resolver holds them in code, with
  rules 1 and 6: the variable of a loop, a parameter, a variable of the body of a `while`, two fields a call hands a
  method, and a variable that an inner loop sets, which pair each field with the object of its record, and a variable
  the code assigns again or sets a field of, variables declared before a loop, read after it or in its body, a method
  that gives back a field of the record it is handed, and an item of a list, which pair every field with every object.
- What the public codebases give and how long their analysis takes is in the pull request.
- Whether this removes the warnings of the large org is not verified: the first snapshot of work package 5 shows it.
