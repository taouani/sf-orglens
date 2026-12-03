# The permissions of the public codebases

What the readers of record [0125](../../adr/0125-what-profiles-and-permission-sets-grant.md) give for every profile,
permission set, permission set group and muting permission set of the eight public codebases of
`fixtures/corpora.toml`, held against their files on 3 December 2026. This is the last condition of work package 6 of
the [Phase 4 plan](../../plans/phase-4.md): every one of the whole repositories is read without an error.
`extraction-corpora.test.ts` holds each number below (`EXPECTED_PERMISSIONS`). Like the other tests of the codebases,
it needs `pnpm run corpora:fetch` and does not run in CI.

## How they are read

The test walks the whole repository of each codebase, outside the folder of Git, for files named as one of the four
types, in the source format and in the metadata format. It reads them one folder at a time, because several folders
hold a profile of the same name (`Admin` in six folders of NPSP and in all nine of EDA), and the analysis reads a component
from one file. Each folder is read with the package folders of `fixtures/corpora.toml`, and with the folder it belongs
to, so that what an entry names is found where the codebase defines it: the package folder of the project file of the
codebase that holds it, or else the folder of the metadata format above its folder of a type
(`unpackaged/config/qa` for `unpackaged/config/qa/profiles`), or else the folder itself.

A second opinion counts what each file should give: `fast-xml-parser`, the second opinion of the tests of the reader of
XML, reads the file, and a table of the test says how many names each entry gives by the rules of record 0125, and how
many user permissions the file turns on. For every file, the references and the warnings `NAME_NOT_READ` of the
analysis add up to the names of the second opinion, and its user permissions are those of the second opinion.

## What they hold

72 files: 28 of profiles, 43 of permission sets, one permission set group and no muting permission set.

| Codebase | Profiles | Permission sets | Groups | References | Not read | User permissions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Apex Recipes | 0 | 9 | 1 | 148 | 0 | 0 |
| Nebula Logger | 4 | 7 | 0 | 524 | 0 | 0 |
| NPSP | 9 | 12 | 0 | 470 | 1,213 | 180 |
| PMM | 3 | 6 | 0 | 381 | 252 | 35 |
| Volunteers for Salesforce | 1 | 2 | 0 | 217 | 274 | 1 |
| Outbound Funds | 1 | 2 | 0 | 0 | 90 | 0 |
| Coral Cloud | 1 | 3 | 0 | 191 | 0 | 6 |
| EDA | 9 | 2 | 0 | 79 | 74 | 1 |

Only Apex Recipes, Nebula Logger, PMM and Coral Cloud keep some in their package folders. The others stand in the
folders that the build tool of a codebase deploys to the orgs of its developers and its tests (`unpackaged/config`), in
the plugins and the recipes of Nebula Logger, and in the resources of the tests of Outbound Funds. The group of Apex
Recipes holds no permission set. No file holds a login flow, an override of an action or an entry for a flow. One
permission set of Coral Cloud holds an entry for an agent, which record 0125 does not read.

## Results

- **71 files are read without an error.** The 72nd, `lib/admin.profile-meta.xml` of Outbound Funds, is named as a
  profile and holds a manifest (`Package`), with which the build tool of that codebase deploys the profile of the
  administrator. The analysis refuses it with `METADATA_UNEXPECTED`, which is right: it is no profile.
- **Every name that is not read holds a token of the build tool**, `%%%NAMESPACE%%%` or `%%%NAMESPACED_ORG%%%`, which
  the tool replaces before it deploys: 1,903 names, of 1,436 fields, 153 classes, 143 tabs, 89 objects, 47 pages, 19
  record types, 12 applications and 4 custom settings. Every name of the two permission sets of Outbound Funds holds
  one.
- **Every reference is `confirmed`.** An `external` target is a standard object, field or application, or an object
  or a field of a package that NPSP builds on (`npe01`, `npe03`, `npe4`, `npe5`, `npo02`), of which it holds no file.
- **An `unresolved` target is what no folder that is read defines**:
  - a layout named with the token of the build tool (NPSP 32, PMM 8, EDA 44). A layout is read by its whole name, so
    the token stays in it, and no file defines a layout of that name;
  - a layout, a record type of opportunities or an application that another folder of the build tool defines (NPSP 3,
    12 and 1);
  - a layout of a standard object that no folder defines (EDA 10);
  - the class of the recipes of Nebula Logger that the profiles of its scratch orgs grant (2), and three fields of its
    extra tests that its recipes grant;
  - a field without a prefix that NPSP grants on an object of a package it builds on (1);
  - two classes that Volunteers for Salesforce grants and does not hold, `ChangePasswordController` and its test.
- **25 references drawn at random were read beside their files by hand**: the access in `attrs.access`, the target and
  its resolution are right in each.

## What is not done

- The resolution of a grant depends on the folders read with it. A folder of the build tool that names what another
  such folder defines gets `unresolved`, as a snapshot of that folder alone would.
- A name that holds a token of a build tool is not read as an empty prefix, as for the records of custom metadata and
  the flows of PMM (Phase 2). A layout keeps the token in its name.
