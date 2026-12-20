# 0218. A field as an account shows it finds the field of the contact

- Status: Accepted
- Date: 2026-12-20
- Decisions: none (a request the maintainer made in work package 5 of the correctness gate
  (`docs/plans/correctness-gate.md`), with the choices the author made in building it, which the maintainer can strike)
- Changes: [0044](0044-an-impact-answer.md), in its part "Naming the component": a field of the contact is also
  found by the name an account shows it by

## Context

On an org with person accounts, a custom field of the contact shows on the account as `Level__pc`, and Salesforce keeps
it once, as the field `Level__c` of the contact: Setup lists it on the account and opens the field of the contact.
Records [0041](0041-components-and-names-written-in-xml.md) and
[0075](0075-two-more-objects-show-the-fields-of-a-person-account.md) read such a name in metadata and code as the field
of the contact, and a snapshot holds the field under that key.

In work package 5, the maintainer asked `orglens impact Account.Level__pc --change delete` of such a field of an org,
and the command ended with `COMPONENT_NOT_FOUND`: `findComponent` looks a name up as it is written, and the snapshot
knew no component `Account.Level__pc`. The same question about `Contact.Level__c` was answered.

## Decision

1. **A name of a field of an account, a person account or a business account that ends in `__pc`**, in any case of
   letters, alone or after `CustomField:`, finds the custom field of the contact of the same name with `__c`, as records
   0041 and 0075 read it, with the objects of `PERSON_ACCOUNT_OBJECTS` of the model: `Account.Level__pc` and
   `PersonAccount.ns__Level__pc` find `Contact.Level__c` and `Contact.ns__Level__c`. `impact` and `access`, which find
   a component by `findComponent`, take it.
2. **Only where the name finds nothing as it is written.** A snapshot that knows a component of that name, as one in
   which a file defines the field on a person account (record 0075), or one that the resolver of Apex made of a name it
   could not take for the contact's, answers about that component, as before.
3. **The answer is about the field of the contact.** Its first line and `component` of the JSON name it, and the text
   of `impact` and `access` says in the line below the first one that the name is of that field as an account shows
   it. No field of the JSON is added, and no exit code changes.

## Consequences

- `orglens impact Account.Level__pc` answers as `orglens impact Contact.Level__c` does, where the snapshot holds nothing
  of the first name.
- The test of the engine holds the three objects, capital letters, the prefix of a package and `CustomField:`, a name of
  another object or with `__c` that finds nothing, a field the snapshot does not know, and a component the snapshot
  holds under such a name (`engines-impact.test.ts`). A test of the API asks `impact` and `access` of a project whose
  class reads the field as an account shows it (`impact.test.ts`), and a test of the command line holds the line of
  the text (`packages/cli/test/impact.test.ts`).
- A snapshot whose files define the field on a person account as well, as record 0075 lets a file do, answers about
  that component, as before. Record 0075 sends what refers to the field to the field of the contact, so such an answer
  can hold nothing; asking by `Contact.Level__c` answers about the field.
- Not verified on an org: the maintainer's next question by such a name shows it.
- Not done: a relationship as an account shows it, `Level__pr`, which names no component; and the hint of
  `COMPONENT_NOT_FOUND`, which says nothing of such names, since the name now finds the field.
