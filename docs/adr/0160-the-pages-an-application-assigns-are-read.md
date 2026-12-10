# 0160. The pages an application assigns are read

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (a known gap that work package 2 of the plan of the correctness gate reads, with the choices the
  author made in it, which the maintainer can strike)

## Context

In the test of Phase 4 on a large org of the maintainer's own choosing (finding 11 of the
[plan of the correctness gate](../plans/correctness-gate.md)), the Dependency API reported pairs from an object to a
Lightning page that the analysis lacked. The object did not name the page: record
[0070](0070-an-object-refers-to-what-overrides-its-actions.md) reads the overrides of the actions of an object from its
own file, and an application assigns the page of the records of an object in its own file. The plan reads such pages
from the file of an application, so `CustomApplication` joins the analysed types and the logic tier, as every type an
analyser reads does, with a record. Until now an application was only a target, which profiles and permission sets
give access to.

An application of Lightning writes the assignment as an override of an action of the object: `actionOverrides` for
every user, and `profileActionOverrides` for one profile, with the object in `pageOrSobjectType` and, for a profile, a
record type of the object in `recordType`. The override of the home page has `standard-home` in the place of the object.
An application also names its utility bar, a Lightning page, the asset file of its logo, and the tabs it shows.

Run 48 of "Live org" read the test org before this version ([section 1 of the note of the gate](../research/gate/test-org.md)):
the Dependency API gave 9 rows from applications, 3 of applications the org lists and 6 of applications it does not,
and 9 rows to Lightning pages, and none to a tab `[run 48]`. The application `Billing` of the fixture project shows the
tab of `Invoice__c`, so the test org does not report that pair. Which pairs the 9 rows are was not shown: the log names
no component of the org outside the fixture project.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **An application is read by `extraction/applications.ts`.** It refers, `confirmed`, with the origin `parser:xml`:
   - in each override of an action, of both kinds, to the page or component it assigns, as record 0070 reads one of an
     object (`readActionOverride`), and to the object and the record type it is for, all with the `via`
     `action-override`. An override of the home page names no object, and an override that assigns no page, of the
     type `Default` or `Standard`, gives nothing;
   - to its utility bar, a Lightning page, with the `via` `utility-bar`;
   - to its logo with the `via` `logo`: the asset file an application of Lightning names (`brand.logo`,
     `ContentAsset`), and the document the older kind names by its folder and its file (`logo`, `Document`), whose key
     holds the name without the ending of the file, as the Salesforce library names a document;
   - to each tab it shows (`tabs`, and `tab` in an older file), the tab it opens first (`defaultLandingTab`) and each
     tab a console opens records in (`workspaceConfig.mappings.tab`), with the `via` `tab`. A standard tab,
     `standard-Account`, gives nothing;
   - to the field by which a console opens a record of a tab under the record the field leads to
     (`workspaceConfig.mappings.fieldName`), with the `via` `console-field`. The field is of the object of the tab:
     `Contact` for `standard-Contact`, and the object of the name of a tab of a custom object, `Invoice__c`. A tab of
     another name shows no object, and its field is not read, with the warning `NAME_NOT_READ`.

   **The profile of an override is no reference.** Each reference of an override for one profile keeps the profile, by
   its full name, in `attrs.profile`. A reference to the profile would be a path of a walk: an answer about the page
   would hold the profile, and an answer about what the page refers to would go through the profile to every component
   the profile gives access to. The settings of a console of the older kind (`consoleConfig`) are not read: where its
   list of components or its notifications name something, the warning `NAME_NOT_READ` says so, once for the
   application.

2. **`CustomApplication` is in `analysis.types` and of the logic tier.** An answer counts it as read, so it leaves
   `notCovered.notAnalysed`, and a pair the cross-check misses from an application is the error `REFERENCE_MISSED`. What
   the org listed of it and did not hand out makes a snapshot of an org `partial`.
3. **A pair from an object to a page that an application assigns to it is counted apart**, in `byApplication` of the
   cross-check, and is no issue: where the analysis lacks a pair from an object to a page or a component, and an
   application of the snapshot refers to that page or component and to that object, both with the `via`
   `action-override`. The analysis has the references from the application to both, so an answer about the page holds
   the application, and so does one about the object. The object itself refers to nothing new: a reference starts at the
   component whose file holds it, and a comparison of two snapshots reads the references of a component only where its
   files differ (record [0114](0114-the-comparison-of-two-snapshots.md)). An application that assigns several pages to
   several objects ties each page to each object, so a pair of a page and an object the application does not join can be
   counted apart too, where Salesforce reports it and the analysis lacks it.
4. **A pair from an application to a tab without a row is counted with the reason `application-tab`**, as run 48
   showed. An override is counted as one of an object is (record 0070): the Lightning page it assigns is compared, and
   a Visualforce page, a Lightning component or an s-control it assigns, and the object and the record type it is for,
   are counted with the reason `action-override`. The utility bar, the logo and the field of a console are compared,
   and one without a row is listed in `onlyOrgLens` until a run shows what the test org reports.
5. **The fixture project holds a Lightning page of the records of `Invoice__c`, `Invoice_Record_Page`, which the
   application `Billing` assigns** for every user and the large form factor. Two commits of the history, which key v5
   adds, do for the page what the commits of version 4 do for every other type: `pages` adds a page of the records of
   `Invoice_Line__c` and changes the label of `Invoice_Record_Page`, and `delete-page` deletes that page with the
   application. Version 5 says of every commit of version 4 what version 4 says, so the commits of version 4 stay as
   they are. Key v5 holds the references of the application. `FlexiPage` is a target, and nothing of it is analysed.
6. **A comparison stored by an earlier version has no `byApplication`.** It is read with the list empty: that version
   counted a pair from an object to a page an application assigns in `missed`, as it is shown, and did not compare the
   rows of applications, which it did not read. `analyse` compares again.

## Consequences

- `extraction-applications.test.ts` holds the reader on the application of the fixture project and on applications
  written for the purpose: both kinds of override, the home page, an override that assigns no page, a record type and
  a profile, the utility bar, both kinds of logo, the tabs of each kind, a standard tab, the fields of a console, and
  the settings of a console of the older kind. `engines-cross-check.test.ts` holds the counting apart, also for an
  application that names the page and not the object, the reason of a tab and of a Visualforce page, and the field of
  a console. `org-cross-check.test.ts` shows a comparison stored without `byApplication`.
- In the next run of "Live org" with the step `read`, the 3 rows of the applications the org lists are compared, and a
  pair the analysis misses there makes the step fail. The 6 rows of applications the org does not list are counted with
  the rows whose component is not matched `[my reading]`.
- Every answer of the fixture project that listed `CustomApplication` among the types not analysed no longer does, and
  lists `FlexiPage` there, which the project now holds. An answer about `Invoice__c` holds the application.
- Not verified: whether the test org reports the pair from `Invoice__c` to `Invoice_Record_Page`, and which pairs of the
  application it reports. A run of "Live org" with the step `deploy and read` deploys the page and the assignment, and
  its log shows the pairs of the fixture project. Whether the test org takes the page as written is not verified either
  `[unverified]`: the deploy of the project fails if it refuses it, and the run shows it. Whether Salesforce refuses to
  delete a page that an application assigns was not measured: the step `validate` of "Live org" asks the test org to
  delete the page alone, while the application still assigns it, and its log says what Salesforce answers.
- Not verified: which pairs a large org reports from its applications. Work package 5 shows it, and a pair the reader
  misses there is an error of the analysis until it is read or counted.
- On the eight public codebases the analysis reads the applications they hold: the references of `parser:xml` grow by
  what they name, and nothing else changes, as a script that compared every reference and every issue showed.
