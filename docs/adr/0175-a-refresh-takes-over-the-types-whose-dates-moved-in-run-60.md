# 0175. A refresh takes over the types whose dates moved in run 60

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (step 2 of the faster refresh of record [0150](0150-the-refresh-is-made-faster-in-four-steps.md),
  which the maintainer chose on 9 December 2026, with the choices the author made in building it, which the maintainer
  can strike)
- Changes: [0133](0133-what-a-refresh-takes-over.md), point 2, which types a refresh takes over

## Context

Step 2 of record 0150 reads: "More types are taken over: each type whose date of change the test org shows to move.
[...] Objects stay out, since the date of an object does not follow its parts and a standard object has none." Record
[0174](0174-the-step-dates-changes-a-component-of-each-type-of-the-project.md) made the step "dates" of "Live org"
change one component of each type of the fixture project that a refresh could take over, but the permission set, its
group and the muting permission set, which step 3 measures.

Run 60 ran the step "dates" on 11 December 2026 at 13:55 UTC, at `852cd4d` (section 10 of the
[note on the test org](../research/gate/test-org.md)). Both deploys of the 23 changed components succeeded. Of the
types of the changed components:

- The date moved with both deploys for `ApexClass`, `ApexComponent`, `ApexPage`, `ApexTrigger`, `AuraDefinitionBundle`,
  `CustomApplication`, `CustomField`, `CustomLabel`, `CustomPermission`, `EmailFolder`, `EmailTemplate`,
  `ExternalCredential`, `FlexiPage`, `LightningComponentBundle`, `NamedCredential`, `Profile`, `QuickAction`,
  `ReportType`, `ValidationRule` and `WorkflowFieldUpdate`.
- The date of the global value set did not move with either deploy, and Salesforce named it in neither answer.
- The org lists the records of custom metadata without a date.
- Of the components whose files hold a changed part, the date of the object `Invoice__c` did not move, the object
  `Account` and the file of the labels have none, and the date of the workflow rules of `Invoice_Line__c` moved with
  both deploys. The date of the object `Invoice_Line__c` moved too, though no file of its folder was sent.

A refresh takes over only `ApexClass` and `LightningComponentBundle` (record 0133).

## Decision

**A refresh takes over 13 more types: those whose date moved with both deploys of run 60 and that a retrieve asks for on
their own, not as a part of the file of another component, but the profile. `DATED_TYPES` of `api/refresh.ts` holds 15:
`ApexClass`, `ApexComponent`, `ApexPage`, `ApexTrigger`, `AuraDefinitionBundle`, `CustomApplication`,
`CustomPermission`, `EmailFolder`, `EmailTemplate`, `ExternalCredential`, `FlexiPage`, `LightningComponentBundle`,
`NamedCredential`, `QuickAction` and `ReportType`. Nothing else of the refresh changes: a component of these types is
taken over where record 0133 point 3 says.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The four types that are parts of a file stay out**: a field and a validation rule, which come with their object,
   a label, which comes with the file of the labels, and a field update, which comes with the file of the workflow
   rules of its object. A retrieve asks for the component of the file, and the file holds parts of types run 60 did not
   measure: record types, field sets, list views and more of an object, and rules, alerts, tasks and outbound messages
   of the workflow rules. The date of a custom object did not move with its field and its rule, and a standard object
   and the labels have none. The workflow rules of an object moved with their field update, but what moves them with
   their other parts is not known. Taking over such a file needs a measure of every part it holds, which no step of
   record 0150 names.
2. **A global value set, a record of custom metadata and a profile stay out.** The global value set kept its date with
   a change. A record of custom metadata has no date. The date of the profile moved, but a profile is retrieved again
   with what it can give access to (record [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md)),
   which is step 3 of record 0150.
3. **The folder of the email templates is taken over as the org lists it**, as `EmailFolder`. The Salesforce library
   resolves its file under that type in the snapshot before, and a retrieve names it as an email template, as a
   manifest does. The tests hold both.
4. **What is asked for beside the chunks does not change.** The retrieve of the translations (record
   [0161](0161-a-translation-is-retrieved-again-with-what-it-translates.md)) asks for every application, quick action
   and report type the snapshot holds, also one it took over, and the retrieve of the access components for every page,
   application and custom permission the snapshot holds, as both did for a class that was taken over. So where these
   retrieves succeed, a translation and a profile hold the entries of a component that was taken over as in a whole
   snapshot. Where one fails, a translation or a profile keeps what its chunk gave, with `TRANSLATIONS_INCOMPLETE` or
   `ACCESS_INCOMPLETE`. In a refresh no chunk holds what was taken over, so it then lacks the entries of an application,
   a quick action, a report type, a page or a custom permission that a whole snapshot could hold, as it already lacked
   those of a class.
5. **The date is trusted, as point 8 of record 0133 says, now for 15 types.** Run 60 changed each component itself.
   Where Salesforce changes the file of a component because another changed, such as a field renamed in the layout of a
   quick action, in a report type or on a Lightning page, and keeps its date, a refresh keeps the file of the snapshot
   before until a snapshot with `--full`. Whether Salesforce does that is not known `[unverified]`. Two more things are
   not known `[unverified]`: whether a change made other than by a deploy of the Metadata API, such as in Setup, in the
   builder of Lightning pages or in the Developer Console, moves the date as a deploy does, and whether Salesforce hands
   out the entries `profileActionOverrides` of an application only for the profiles of the same retrieve, as it hands
   out a profile. The application of the fixture project has none, so neither run 60 nor the step "refresh" shows it.
6. **The step "refresh" expects each other component of these types of the fixture project to be taken over**, and
   warns where one is not. The tests of a refresh of the mock org change a component of each of the 15 types, and a
   global value set and a flow without a new date, and hold the refresh against a whole snapshot.

## Consequences

- In the listing of run 60, the 15 types hold 176 of the 1,817 components the test org lists, where the two before held
  48 `[run 60]`. A refresh of the test org still retrieves the objects, the permissions, the layouts and every other type
  each time, so it is not much shorter than a whole snapshot `[my reading]`. How much a large org gains depends on its
  share of these types.
- As record 0150 says, this step is accepted where a run of the step "refresh" on `main` holds what a whole snapshot
  holds, and a note records its time. Step 3 follows.
