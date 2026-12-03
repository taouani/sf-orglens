# 0127. A layout name that is no name of a layout is not read

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (a correction made in part C of work package 6 of the Phase 4 plan, with the choices the author
  made in it, which the maintainer can strike)

## Context

Record [0125](0125-what-profiles-and-permission-sets-grant.md) reads the page layout a profile assigns by its name as
a whole (point 5), since the name of a layout holds spaces. Every other name a profile or a permission set gives is
refused with the warning `NAME_NOT_READ` where it is not built like a name (point 7), as record
[0041](0041-components-and-names-written-in-xml.md) does for a name written in XML.

Part C of work package 6 read every profile, permission set and group of the whole repositories of the public codebases
([the note](../research/phase-4/public-permissions.md)). Profiles of NPSP, PMM and EDA that their build tool deploys
to the orgs of their developers assign 84 layouts whose names hold the token `%%%NAMESPACE%%%`, which the tool replaces
before it deploys, such as `%%%NAMESPACE%%%Attribute__c-%%%NAMESPACE%%%EDA Credential Layout`. The reader took each
for a layout no file defines, `unresolved`, and said nothing. The same profiles name fields, classes and tabs with the
token, and each of those is a `NAME_NOT_READ`. The review of the pull request found the difference: an answer about
the layout `Attribute__c-EDA Credential Layout` misses the profile, and no warning says that it can.

The Metadata API writes a character of the name of a layout that a name of a file cannot hold, such as a bracket, as
`%` and two hexadecimal digits: the layout "Case (Support) Layout" of an object `Case` is `Case-Case %28Support%29
Layout` `[unverified]`. A name the org gives holds no other `%`.

## Decision

1. **A layout name is read where it is built as the name of a layout**: the name of an object before the first hyphen,
   and after it a name in which every `%` is followed by two hexadecimal digits. Such a name is read as a whole, as
   point 5 of record 0125 says.
2. **Any other layout name is not read**, and the warning `NAME_NOT_READ` says so, as for any other name of a profile.
   The token of a build tool, a name without its object and a `%` that encodes nothing are such names.

## Consequences

- The 84 layouts of the public codebases named with the token are warnings of their profiles and no longer
  references. Such a warning says nothing of what its name could be, so it bears on every answer about what refers to
  a component of its snapshot (record [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md)), as the
  warning of a field named with the token already did. An answer about the layout no longer calls itself complete
  while it misses the profile.
- A name the org gives is read as before, also one that holds a character the Metadata API encodes.
- Whether the Metadata API encodes every such character, and with which digits, is taken from the names it writes, not
  measured on the test org.
