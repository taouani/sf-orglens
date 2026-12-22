# 0101. An answer counts Apex as read, and Lightning web components, Aura components and pages as read in part

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds part D of work package 7 of the Phase 3 plan, with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0228](0228-page-layouts-are-read.md), in point 6: `Layout` is of the logic tier since the version that
  reads page layouts, so `KNOWN_TYPES` names four types of the presentation tier beside the tier

## Context

Work package 7 of the [Phase 3 plan](../plans/phase-3.md) has the answers take Apex in. Part A found a class beside its
members (record [0098](0098-an-answer-takes-a-class-with-its-members.md)), part B marked the tests (record
[0099](0099-an-answer-marks-its-tests.md)) and part C compared the rows of the Dependency API from classes, triggers,
Lightning web components, Aura components and pages (record [0100](0100-the-cross-check-compares-apex-components-and-pages.md)).
Until now the list of the types an analysis read, `types`, held only the types of Phases 1 and 2. So every answer
named `ApexClass` and `ApexTrigger` among the types it does not cover, also where it held their members, and named
the three types of work package 6 the same way. A pair the cross-check missed from any of the five was a warning.

For this part the plan says: "Apex leaves the list. Lightning web components, Aura components and pages stay on it
where what this phase does not read of them can name what the answer is about, with that reason (outcome 6): for a
field or an object, and for a page also a method. The table of `engines/can-name.ts` stays as it is [...]. A class
without a body and a file that does not parse make an answer that can be about them not complete." Its pass marks are
golden files for eight new questions, the test that works out every answer from the key, the error `REFERENCE_MISSED`
for a pair taken out of a class of the mock org, and the impact times of the synthetic org.

Issue #123 found that `KNOWN_TYPES` of `core/keys.ts`, the types a key takes in any case of letters and under which a
name alone is looked up, had not followed the logic tier: it lacked `ApexPage`, `CustomLabel`, `CustomPermission` and
eight more. It asked that this be decided with work package 7.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Apex is read.** `types` holds `ApexClass` and `ApexTrigger`. An answer names neither among the types it does not
   cover, a pair the cross-check misses from either is the error `REFERENCE_MISSED` again, and the rule of record
   [0046](0046-complete-over-the-logic-tier.md) for a warning of an org outside the logic tier counts them. What the
   reader of Apex leaves open stays as before: a reference `possible` or `unresolved`, and a warning that bears where
   record [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md) says. A class whose code is hidden
   (`APEX_NO_CODE`) is a warning that bears on every answer but one about what refers to the class, and a file that
   does not parse (`APEX_MALFORMED`) an error, so every answer may miss something. Both held before; tests hold them
   now.
2. **Read in part is a list of its own.** The analysis has a second list, `readInPart`: `ApexPage`,
   `AuraDefinitionBundle` and `LightningComponentBundle`, the types a reader reads and that are not in `types`. It
   takes the place of the list `compared` of point 1 of record 0100: the cross-check compares the types of both
   lists. It is stored, unlike `compared`, since an answer reads the analysis from the store: migration 15 adds
   `snapshot_analysis.read_in_part`, a JSON list. An analysis written before has `NULL` there, which reads as an empty
   list. Its three types then count as not analysed, and its `types` lacks Apex, as when it was written, until
   `orglens analyse` analyses the snapshot again.
3. **A type read in part is listed, and marked.** `notCovered.notAnalysed` holds a type read in part by the rule for a
   type that is not analysed, where the snapshot holds a component of it or its listing is not `ok`. Each entry has
   the new field `readInPart`, `true` for such a type and `false` for any other. What is read of it is something the
   answer claims to cover, so it is also among `partial` where the snapshot holds less of it than the source has, and
   a warning of an org outside the logic tier about it counts as one about a type the answer covers: a component that
   is missing can refer through what is read of it as well.
4. **What is not read of it can name.** For an answer about what refers to a component, a type read in part stays only
   where what is not read of it can name a type of the answer. A new table of `engines/can-name.ts`,
   `WHAT_IS_NOT_READ_CAN_NAME`, says what that is for each of the three types, with a sentence that says why:
   - a page: `ApexClass`, `ApexComponent`, `ApexPage`, `AuraDefinitionBundle`, `ContentAsset`, `CustomField`,
     `CustomLabel`, `CustomMetadata`, `CustomObject`, `CustomPermission`, `FieldSet`, `Flow`,
     `LightningComponentBundle`, `LightningMessageChannel` and `StaticResource`, by its merge fields and its elements
     after the first;
   - an Aura component: `ApexClass`, `AuraDefinitionBundle`, `ContentAsset`, `CustomField`, `CustomLabel`,
     `CustomObject`, `Flow`, `LightningComponentBundle`, `LightningMessageChannel`, `QuickAction` and `StaticResource`,
     by its expressions and by what its JavaScript builds;
   - a Lightning web component: `ApexClass`, `AuraDefinitionBundle`, `ContentAsset`, `CustomField`, `CustomObject`,
     `Flow`, `LightningComponentBundle`, `LightningMessageChannel` and `StaticResource`, by the texts of its
     JavaScript, the expressions of its templates and its file of metadata, which names the class that gives the values
     of a property (`datasource`). A method it calls and a label it uses are imports, which are read.

   The plan names "a field or an object, and for a page also a method". The lines name more: a merge field of a page
   names a label, a custom permission or a field set, an Aura component builds the name of a method, a label or a
   component and names a quick action to open, and a Lightning web component names a flow in an attribute and a class
   in its file of metadata. Where it was not plain whether a form names a component of a
   type, the type is in the line. So the three types stay on more lists than the sentence of the plan says, and no
   answer is complete that the plan would leave incomplete. The table of record
   [0073](0073-an-answer-leaves-out-a-type-that-can-name-nothing-of-it.md) stays as it is, without a line for these
   types. Its last rule holds for the types read in part too: once a type stays, every type the analysis reads, also
   in part, is of the answer, since a component of it that is no result can refer through the type that stays.

5. **The text says which.** The table of the types an answer does not cover has the column `ANALYSED`, with `in part` or
   `no`, and where a type read in part is in it, a line below says what is not read of each such type in it. The first
   line of an answer counts the types that are not analysed and those read in part apart. For `--outgoing`, the line
   about the component asked about says which of the two its type is. A pair missed from a type read in part is a
   warning whose message ends with "An answer counts the type X as read only in part.", and the list of such pairs is
   under a line that says it.
6. **The types a key knows follow the logic tier.** `KNOWN_TYPES` is built from the logic tier of `core/tiers.ts` and the
   five types of the presentation tier it named before: `FlexiPage`, `Layout`, `ListView`, `Report` and
   `SharingRules`. A key takes `apexpage:InvoiceList` as it takes `apexclass:InvoiceService`, and a name alone is looked
   up among these types also where the snapshot holds no component of them, as for a component it only refers to. So
   a name that fits a class and a label that code only names, such as `Greeting` beside `System.Label.Greeting` in a
   project without a file of labels, is `COMPONENT_AMBIGUOUS` now, as it was before where the project holds that file:
   whether the snapshot holds a component or only refers to it no longer changes how a name is read, and the hint
   names both. A test holds the list against every type of the tier. This closes issue #123.

## Consequences

- Every answer about what refers to a component of the fixture project still names the three types read in part, and
  is not complete. The fixture holds an external credential, for whose type the table of record 0073 has no line, so it
  stays on every list, and by the last rule of point 4 the three types stay with it. A test of a project without such a
  type shows the narrowing: an answer about a class leaves a Lightning web component out and is complete, and a page
  stays. The 12 golden files of the engine and the 10 of the command line lose `ApexClass` and `ApexTrigger` from that
  list, and gain `readInPart` or the column `ANALYSED` and the line below it. Nothing else in them changes. The answer
  about what `InvoiceService.markPaid` refers to is complete.
- The golden files of the eight questions of the plan are `paid-date`, `late-fee`, `interface-method`, `overloads`,
  `class`, `trigger`, `component-call` and `mark-paid-outgoing` in `packages/engine/test/golden/impact`. Each result
  was read against the code of the fixture. A result holds one reference, the first of the most certain on a shortest
  chain (record [0044](0044-an-impact-answer.md)), so `InvoiceService.markPaid`, which reads `Paid_Date__c` at line 21
  and writes it at line 26, is listed with the read in the answer about the field it writes. Nothing refers to a
  trigger, so its answer has no result.
- The test that works out the answer of every component from the key passes as before: 347 questions and 1,780
  results.
- Against the mock org, the pair taken out of a class is the error `REFERENCE_MISSED`: the analysis is incomplete,
  and every answer from the snapshot may miss something. The tool of "Live org" counts 2 errors where it counted an
  error and a warning. On the test org this is not verified: a run of "Live org" after this change says it, and a pair
  it misses from a class there now makes the analysis incomplete.
- This changes points 1, 7 and 9 of record 0100: `compared` is the stored `readInPart`, a pair missed is a warning only
  from the three types, and the test of the mock org finds an error. It changes points 7 and 9 of record
  [0084](0084-the-members-of-a-class-are-components.md): the two types are listed, and "or only in part" is said of
  the three. It changes point 5 of record [0094](0094-lightning-web-components.md), point 6 of record
  [0095](0095-aura-components.md) and point 9 of record [0096](0096-visualforce-pages.md): the answers take these
  components in, in part. It adds to record 0073 the table of point 4, and the types read in part to the types of its
  last rule.
- This changes the contract of `impact`: `readInPart` on each entry of `notCovered.notAnalysed` and
  `notCovered.partial`, the column, the lines of the text, and which types are listed. A key takes more types in any
  case. The workspace database moves to schema version 15. The schema of the output, `docs/cli.md` and a changeset
  say so. Nothing of the contract is fixed before the first version without a pre-release part (record
  [0053](0053-a-pre-release-is-published-on-npm.md)).
- The impact times of the synthetic org, which holds classes and methods, are in
  [impact-times.md](../research/phase-3/impact-times.md). Its answers hold 5 to 6 per cent more results than at the
  close of Phase 2, the classes that the methods found bring (record 0098), and took about as much longer, but for two
  medians at factor 2. Every first call and median stays under 4 seconds at factor 2.
- Not done: a Visualforce component (`ApexComponent`) is still not analysed, and the table of record 0073 has no line
  for an external credential. A flow that calls Apex is work package 8.
