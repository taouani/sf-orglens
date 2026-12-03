# The permissions of the public codebases

What the readers of records [0125](../../adr/0125-what-profiles-and-permission-sets-grant.md) and
[0127](../../adr/0127-a-layout-name-that-is-no-name-is-not-read.md) give for every profile, permission set,
permission set group and muting permission set of the eight public codebases of `fixtures/corpora.toml`, held against
their files on 3 December 2026. This is the condition of work package 6 of the [Phase 4 plan](../../plans/phase-4.md)
and the first half of its pass mark 5: every one of the whole repositories is read without an error.

A claim marked `[test]` is held by `extraction-corpora.test.ts` (`EXPECTED_PERMISSIONS`), which needs
`pnpm run corpora:fetch` and does not run in CI. A claim marked `[by hand]` was read in the files of the codebases
at their pinned commits.

## How they are read

The test walks the whole repository of each codebase, outside the folder of Git, for files named as one of the four
types, in the source format and in the metadata format. It reads them one folder at a time, because several folders
hold a profile of the same name (`Admin` in six folders of NPSP and in each of the nine folders of profiles of EDA), and
the analysis reads a component from one file. Each folder is read with the package folders of `fixtures/corpora.toml`,
and with the folder it belongs to, so that what an entry names is found where the codebase defines it: the package
folder of the project file at the root of the codebase that holds it, or else the folder of the metadata format above
its folder of a type (`unpackaged/config/qa` for `unpackaged/config/qa/profiles`), or else the folder itself.

A second opinion says what each file should give: `fast-xml-parser`, the second opinion of the tests of the reader of
XML, reads the file, and a table of the test says which names each entry gives by the rules of records 0125 and 0127.
For every file, the references of the analysis by the type of their target and its warnings `NAME_NOT_READ` by the
element of the name are those of the second opinion, which counts a name as not read where it holds the token of the
build tool and only there. The user permissions are those of the second opinion too `[test]`.

## What they hold

72 files: 28 named as profiles, of which 27 hold one, 43 permission sets, one permission set group and no muting
permission set `[test]`.

| Codebase | Profiles | Permission sets | Groups | References | Not read | User permissions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Apex Recipes | 0 | 9 | 1 | 148 | 0 | 0 |
| Nebula Logger | 4 | 7 | 0 | 524 | 0 | 0 |
| NPSP | 9 | 12 | 0 | 438 | 1,245 | 180 |
| PMM | 3 | 6 | 0 | 373 | 260 | 35 |
| Volunteers for Salesforce | 1 | 2 | 0 | 217 | 274 | 1 |
| Outbound Funds | 1 | 2 | 0 | 0 | 90 | 0 |
| Coral Cloud | 1 | 3 | 0 | 191 | 0 | 6 |
| EDA | 9 | 2 | 0 | 35 | 118 | 1 |

Only Apex Recipes, Nebula Logger, PMM and Coral Cloud keep some in their package folders. The others stand in the
folders that the build tool of a codebase deploys to the orgs of its developers and its tests (`unpackaged/config` and
the like), in the plugins, the recipes, the configuration of the scratch orgs and the managed package of Nebula Logger,
whose profile there holds no entry, in the folder of the guest profile of Coral Cloud, which its scripts deploy, in the
resources of the tests of Outbound Funds, and in its folder `lib` `[by hand]`. The group of Apex Recipes holds no
permission set. No file holds a login flow, an override of an action or an entry for a flow. One permission set of
Coral Cloud holds an entry for an agent, which record 0125 does not read `[by hand]`.

## Results

- **71 files are read without an error `[test]`.** The 72nd, `lib/admin.profile-meta.xml` of Outbound Funds, is
  named as a profile and holds a manifest (`Package`), which the task `update_admin_profile` of the build tool of that
  codebase is given in its `cumulusci.yml` `[by hand]`. The analysis refuses it with `METADATA_UNEXPECTED` `[test]`,
  which is right: it is no profile. Pass mark 5 is read here as being about the files that hold a profile, a set or a
  group, so this file is left out of it. That reading is for the maintainer to accept.
- **Every name that is not read holds the token `%%%NAMESPACE%%%`** `[test]`, which the build tool replaces before it
  deploys: 1,987 names, of 1,436 fields, 153 classes, 143 tabs, 89 objects, 84 layouts, 47 pages, 19 record types, 12
  applications and 4 custom settings. Every name of the two permission sets of Outbound Funds holds it.
- **The 84 layouts were references that did not resolve, without a warning**, before record 0127: a layout was read by
  its whole name, whatever it held. The review of the pull request found it. Since record 0127, a layout name that is
  not built as one is not read and says so, as every other name of a profile.
- **Every reference is `confirmed`, with the origin `parser:xml`** `[test]`. An `external` target is a standard
  object, field or application, or an object or a field of a package that NPSP builds on (`npe01`, `npe03`, `npe4`,
  `npe5`, `npo02`), of which it holds no file `[by hand]`.
- **An `unresolved` target is what no folder that is read defines** `[by hand]`:
  - a layout, a record type of opportunities or an application that another folder of the build tool defines (NPSP 3,
    12 and 1);
  - a layout of a standard object that no folder defines (EDA 10);
  - the class of the recipes of Nebula Logger that the profiles of its scratch orgs grant (2), and three fields of its
    extra tests that its recipes grant;
  - a field without a prefix that NPSP grants on an object of a package it builds on, which no file defines (1);
  - two classes that Volunteers for Salesforce grants and does not hold, `ChangePasswordController` and its test.
- **25 references drawn at random were read beside their files by hand**: the access in `attrs.access`, the target
  and its resolution are right in each. They are listed below, by the place of the name in the file.

| Codebase | File | Line | Key of the target | Resolution | Access |
| --- | --- | ---: | --- | --- | --- |
| eda | `unpackaged/functional_tests/preferred_email/profiles/Admin.profile` | 20 | `CustomField:contact.untranslated_picklist_email__c` | resolved | read, edit |
| nebula-logger | `nebula-logger/core/main/log-management/permissionsets/LoggerEndUser.permissionset-meta.xml` | 1007 | `CustomField:log__c.organizationdomainurl__c` | resolved | read |
| nebula-logger | `nebula-logger/core/main/log-management/permissionsets/LoggerEndUser.permissionset-meta.xml` | 1012 | `CustomField:log__c.organizationenvironmenttype__c` | resolved | read |
| nebula-logger | `nebula-logger/core/main/log-management/permissionsets/LoggerEndUser.permissionset-meta.xml` | 1152 | `CustomField:log__c.systemmode__c` | resolved | read |
| nebula-logger | `nebula-logger/core/main/log-management/permissionsets/LoggerEndUser.permissionset-meta.xml` | 292 | `CustomField:logentry__c.hasrecordjson__c` | resolved | read |
| nebula-logger | `nebula-logger/core/main/log-management/permissionsets/LoggerEndUser.permissionset-meta.xml` | 832 | `CustomField:log__c.comments__c` | resolved | read, edit |
| nebula-logger | `nebula-logger/plugins/big-object-archiving/plugin/permissionsets/LoggerLogEntryArchiveAdmin.permissionset-meta.xml` | 166 | `CustomField:logentryarchive__b.limitsasynccallsused__c` | resolved | read, edit |
| nebula-logger | `nebula-logger/plugins/big-object-archiving/plugin/permissionsets/LoggerLogEntryArchiveAdmin.permissionset-meta.xml` | 36 | `CustomField:logentryarchive__b.comments__c` | resolved | read, edit |
| nebula-logger | `nebula-logger/plugins/big-object-archiving/plugin/permissionsets/LoggerLogEntryArchiveAdmin.permissionset-meta.xml` | 536 | `CustomField:logentryarchive__b.recordsobjecttype__c` | resolved | read, edit |
| npsp | `unpackaged/config/dev/profiles/Admin.profile` | 130 | `CustomTab:npe01__opppayment__c` | resolved | default-on |
| npsp | `unpackaged/config/qa/permissionsets/Gift_Entry.permissionset` | 63 | `CustomField:account.phone` | external | read, edit |
| npsp | `unpackaged/config/qa/permissionsets/QA.permissionset` | 432 | `CustomField:customobject1__c.c1_phone__c` | resolved | read, edit |
| npsp | `unpackaged/config/trial/permissionsets/Batch_Gift_Entry.permissionset` | 21 | `CustomField:account.npo02__householdphone__c` | external | read, edit |
| npsp | `unpackaged/config/trial_tso/permissionsets/NPSP_Data_Import.permissionset` | 2430 | `CustomField:opportunity.npe01__membership_end_date__c` | external | read, edit |
| npsp | `unpackaged/config/trial_tso/permissionsets/View_Donations.permissionset` | 1106 | `CustomField:contact.npo02__averageamount__c` | external | read |
| npsp | `unpackaged/gift_entry/NPSP_Gift_Entry_User_unmanaged.permissionset-meta.xml` | 286 | `CustomField:npe01__opppayment__c.npe01__payment_date__c` | external | read |
| npsp | `unpackaged/gift_entry/NPSP_Gift_Entry_User_unmanaged.permissionset-meta.xml` | 291 | `CustomField:npe01__opppayment__c.npe01__scheduled_date__c` | external | read |
| pmm | `force-app/main/default/permissionsets/PMDM_Deliver.permissionset-meta.xml` | 201 | `CustomField:servicedelivery__c.attendancestatus__c` | resolved | read, edit |
| pmm | `force-app/main/default/permissionsets/PMDM_Deliver.permissionset-meta.xml` | 24 | `ApexClass:selectparticipantmodel` | resolved | (none) |
| pmm | `force-app/main/default/permissionsets/PMDM_Manage.permissionset-meta.xml` | 121 | `CustomField:programengagement__c.contact__c` | resolved | read, edit |
| pmm | `force-app/main/default/permissionsets/PMDM_View.permissionset-meta.xml` | 221 | `CustomField:servicedelivery__c.service_provider__c` | resolved | read |
| pmm | `force-app/main/default/permissionsets/PMDM_View.permissionset-meta.xml` | 451 | `CustomField:service__c.servicedeliveryfieldset__c` | resolved | read |
| volunteers-for-salesforce | `unpackaged/config/dev/permissionsets/V4S_Internal_Minimum.permissionset` | 500 | `CustomField:campaign.hierarchybudgetedcost` | external | read |
| volunteers-for-salesforce | `unpackaged/config/dev/permissionsets/V4S_Internal_Minimum.permissionset` | 725 | `CustomField:contact.mobilephone` | external | read, edit |
| volunteers-for-salesforce | `unpackaged/config/dev/permissionsets/V4S_Site_Minimum.permissionset` | 170 | `CustomField:lead.description` | external | read, edit |

## What is not done

- The resolution of a grant depends on the folders read with it. A folder of the build tool that names what another
  such folder defines gets `unresolved`, as a snapshot of that folder alone would.
- As in Phase 2 for the records of custom metadata and the flows of PMM, a name that holds a token of a build tool is
  not read as an empty prefix.
- The project file of the managed package of Nebula Logger, `nebula-logger/managed-package/sfdx-project.json`, is not
  read: its profile is read with the folder that holds it. That profile holds no entry, so nothing depends on it.
- The second half of pass mark 5, that each permission set of the fixture comes back from the test org with every
  grant its file holds, is not in this note: run 43 of "Live org" met it (section 11 of
  [the note of the test org](real-org.md)).
