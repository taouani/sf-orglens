# 0216. A text of a record of custom metadata that is a field as an account shows it names the field of the contact

- Status: Accepted
- Date: 2026-12-20
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in an
  answer about an org of the maintainer's, which the gate corrects because the analysis missed a reference, with the
  choices the author made in correcting it, which the maintainer can strike)
- Changes: [0065](0065-record-types-field-sets-and-records-of-custom-metadata.md), in point 10: one name alone that
  ends in `__pc` is a field of the account too, whatever object the record names

## Context

Point 10 of record 0065 takes the value of a text field of a record of a custom metadata type for the name of a field
where it is exactly `Object.Field`, or exactly one name that is a field of an object that the same record names in a
relationship to `EntityDefinition`. A name alone, in a record that names no object, gives nothing and no warning: a
custom field that ends in `__c` can be a field of any object.

In work package 5, the maintainer asked what refers to a custom field of the contact, for its delete, in a snapshot of
an org with person accounts. The answer did not hold a record of a custom metadata type whose text field holds that
field as an account shows it, `Name__pc`, alone. The record names no object.

Records [0041](0041-components-and-names-written-in-xml.md) and
[0075](0075-two-more-objects-show-the-fields-of-a-person-account.md) take a name that ends in `__pc` on an account,
`PersonAccount` or `BusinessAccount` for the custom field of the contact of a person account: `Level__pc` is
`Contact.Level__c`. No other object shows a field so, and the name of a custom field ends in `__c`. So such a name says
its object, where the record does not.

## Decision

1. **A text that is exactly one name that ends in `__pc`, in any case of letters, is a field of the account**, beside
   the objects the record names in relationships to `EntityDefinition`, at the tier `probable`, with the way `text`,
   as any other text of point 10 of record 0065. The model of objects resolves it as it resolves `Account.Name__pc`:
   the field `Name__c` of the contact, or the field as the account shows it where a file of the snapshot defines it
   so (record 0075). A field that no file defines gives nothing, as before. Where two objects the record names, or
   the account beside one of them, show the same field, as an account and a person account do, the field is named
   once.
2. **A name alone that ends in `__c` stays as it was.** It is a field only of an object the record names, since it can
   be a field of any object.
3. **The verdicts do not change.** No line of `RULES` covers a text of a record of custom metadata, so the answer to a
   delete or a change of type of the field judges the record `unknown`: Salesforce does not check a text, and what
   can break is the code that reads it, which the resolver of Apex follows where it can (record
   [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md)).

## Consequences

- An answer about a custom field of the contact holds a record of custom metadata whose text field names it as an
  account shows it, alone.
- The Dependency API does not report what a text of a record names (record 0065), so the reference is a pair that
  only the analysis has, and no issue.
- A search of the files of the eight public codebases of `fixtures/corpora.toml`, 580 of them records of custom
  metadata, finds no value that ends in `__pc`, so no count of the analysis of them moves, and neither does the sample
  of the gate. The fixture project holds none either: key v5 does not change.
- The test of the readers holds such a name alone, with the record naming no object, another object, and a person
  account beside an account, which name the field once, in capital letters, with the prefix of a package, beside
  `Account.Name__pc`, a name alone that ends in `__c` or `__pr`, and a field the snapshot does not define
  (`extraction-configuration.test.ts`).
- Not verified on an org: the next analysis of the maintainer's snapshot shows it, and needs no new snapshot
  (`orglens analyse`).
- Not done: a name alone of a relationship of a person account, `Name__pr`, and a text that names a field of a person
  account through another record, as record 0065 leaves such texts out.
