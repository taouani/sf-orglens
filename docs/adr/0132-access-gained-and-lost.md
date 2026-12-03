# 0132. Access gained and lost

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (part C of work package 7 of the Phase 4 plan, which builds the gains and losses of access of record
  [0014](0014-access-impact.md) between two snapshots, with the choices the author made in it, which the maintainer
  can strike)

## Context

Record 0014 answers who gains or loses access from metadata alone: which profiles, permission sets and permission set
groups grant a component, and how those grants differ between two snapshots, never which users hold them. Record
[0131](0131-the-answer-about-access.md) answers for one snapshot. Work package 7 of the
[Phase 4 plan](../plans/phase-4.md) asks for the second half: `orglens compare --access` lists, for each profile and
permission set, the grants one side has and the other lacks, by component, and in `orglens impact --base --head` a
pull request that changes a permission set says which profiles and permission sets gain or lose access to what.

A grant is a reference `grants` of the analysis (record [0125](0125-what-profiles-and-permission-sets-grant.md)), with
what it gives in `attrs.access`. Record [0117](0117-what-run-40-changes-in-the-comparison.md) holds that an entry of a
list of permissions that only a snapshot of an org holds, of a component the other side does not define, is no
difference in the files: an org writes an entry for each component it was read with.

## Decision

1. **`orglens compare --access`** adds `access` to the report (`api/compare.ts`, `engines/access-changes.ts`): what the
   second snapshot gives and the first does not, and the other way round. Without the option, `access` is `null` and
   the comparison reads nothing more. The exit code does not change with it.
2. **For each profile, permission set and muting permission set** whose access differs, the grants that differ, by the
   key of the component: a grant only the second side has is `added`, with all it gives as `gained`, one only the first
   has is `removed`, with all it gives as `lost`, and one both have that gives other things is `changed`, with what
   each side gives and the other not. The one access there is of a class, a page, a flow or a custom permission is
   `null`. Two entries of one component add up, in the order of what a grant can give, whatever the order of the
   entries. An entry that lists what it gives gives the one access there is as well: of an object, an entry of its
   permissions and one of a custom setting or a custom metadata type give the list, and `null` only stands where no
   entry lists anything. The user permissions one side turns on and the other not are listed
   with the holder, of a muting permission set those it takes away. Profiles come first, then permission sets and muting
   permission sets, each by key.
3. **For each permission set group** whose sets differ, the permission sets and muting permission sets one side holds in
   it and the other not. A group does not hold a set that its side does not define, as a grant of such a component
   gives nothing (point 5): a group whose sets a commit deletes no longer holds them. A set that a group holds on one
   side only is held to the rules of point 6, as a grant of the set would be: an org that listed a set and did not hand
   it out still hands out the group that names it, and the set is counted in `notRead`; a set that only the group of an
   org holds, which a repository on the other side does not define, is counted in `outside`.
4. **A holder or a group that only one side holds** is listed, `added` or `removed`, as the comparison lists it, with
   what it grants or holds, less what is no difference (point 6).
5. **A grant of a component a side does not hold gives nothing**, and is no grant of the analysis: a profile that still
   names a class the second side deletes loses the grant. Each grant says whether the second side adds or removes its
   component (`component`), so that the reader sees that the grant goes or comes with it.
6. **What is no difference.** A grant that only a snapshot of an org or a sandbox has, of a component that a
   repository on the other side does not define, is counted in `outside`, as point 7 of record 0117 explains such an
   entry in the files: the repository cannot say anything of a component it does not hold. Between two orgs or
   sandboxes, each writes an entry for each component it was read with, so a grant goes or comes with its component, as
   point 5 says, and is listed. The comparison of the files explains such an entry likewise only against a repository,
   which corrects point 7 of record 0117. A grant that only a repository has is a difference. A holder, a group, or the component
   of a grant or of a set of a group that the other side may lack only because it did not read it, as `notRead` of the
   comparison says, is counted in `notRead`. Neither is listed.
7. **The access is compared only where the analyses are** (`compared`), since a grant is a reference of the analysis.
   Where the reading of a side has `ACCESS_INCOMPLETE` or `FLOW_ACCESS_UNKNOWN`, the profiles and permission sets of
   that side may hold less than the org gives: `warnings` names them, and `complete` is false.
8. **`orglens impact --base --head`** always holds the access of the two commits (`access` of the report,
   `api/changes.ts`). The text lists it after the table of the changes, and `--markdown` in a section of its own
   between the table and the answers, each where something differs or the access is not compared. Both list at most 50
   rows of grants and user permissions and at most 50 groups, and say how many more the JSON holds. The Markdown stays
   within the 60,000 characters of record [0121](0121-the-answer-about-the-changes-as-markdown.md): what the section
   says besides its rows is always there, its rows come after the table of the changes and before the answers, and
   what does not fit is left out in that order from the end. Where the access is not compared, the text and the
   Markdown say so, and claim no difference.
9. **No user is named**, and no number of users is given (record 0014). The text says so.

## What goes further than the plan

The statements below are conclusions of the author of this record. The maintainer can strike any of them.

- **The user permissions are listed with the grants.** The plan names grants. A profile that turns `ViewAllData` or
  `ModifyAllData` on gains access to every object, as record 0131 names them, so a change of them is listed too, and
  nothing is decided of what it gives.
- **The groups are listed apart.** A permission set gives what it grants also through each group that holds it. A set
  that a group no longer holds takes its grants away from the users of the group, and a muting permission set that a
  group holds more takes away what it names. The answer lists which sets each group holds more or less, and leaves the
  sum to the reader, as record 0131 does.
- **What a group gives is not worked out again.** Where a set of a group gains a grant, the users of the group gain it
  too, less what the muting permission sets of the group take away. The answer lists the set and the group, and does
  not repeat each grant for each group.
- **A muting permission set is listed as a holder**, with what it takes away more as a gain of its grants. The text
  says that a gain of a muting permission set is what it takes away.

## Consequences

- A reviewer of a pull request that changes a profile, a permission set, a muting permission set or a group sees in
  the comment which of them gain or lose access to what, without a user named.
- A comparison of an org with its repository lists the grants the repository means and the org lacks, and not the
  grants the org writes for every component the repository does not hold.
- What a license, a permission set license, sharing rules or roles give is not compared, as it is not read.
