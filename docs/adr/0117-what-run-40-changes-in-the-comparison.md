# 0117. What run 40 of the test org changes in the comparison

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (corrects work package 3 of the Phase 4 plan after run 40 of "Live org", with the choices the author
  made, which the maintainer can strike, and the answer of the maintainer in point 11)
- Corrected by: [0132](0132-access-gained-and-lost.md), in point 7: an entry is explained so only where the other side
  is a repository. Another org or sandbox would have written an entry, had it held the component

## Context

The pass mark of work package 3 of the [Phase 4 plan](../plans/phase-4.md) asks that the test org compares as the same
as the repository for every component of the fixture project but the user of the outbound message. Run 40 of the
workflow "Live org", the first with the comparison of records [0113](0113-the-meaning-of-a-file-and-the-table-of-defaults.md)
to [0116](0116-the-org-of-each-snapshot.md), found 19 components that differ otherwise (section 8 of the note
[`../research/phase-4/real-org.md`](../research/phase-4/real-org.md)). They are of seven kinds: the places of the
elements of six flows, the precision of three fields with a formula, three formulas, the order of the recipients of
an email alert, `reevaluateOnChange` of three field updates, 1,302 entries of lists of permissions of the profile, and
a reference of two record types that only the org holds. The same run explained every difference of the 36 lines of
the table of defaults.

The history of the fixture project (`fixtures/history`) showed the same rule about references from the other side.
Key v4 says that a commit that deletes a field leaves a class that names the field the same, since the class does not
change. The comparison called the class changed, because the analysis resolves the name in the class to another
target once the field is gone.

## Decision

The statements below are choices of the author of this record, but for point 11, which is the answer of the
maintainer. The maintainer can strike any of the others.

1. **Run 40 confirms the 36 lines of the table** (`confirmedBy: 40`): in each element of a line, every difference it
   counted was one the line explains.
2. **An element that Salesforce works out itself** is a line whose value is any text, where the component is so
   (`anyWhere`): `locationX` and `locationY` anywhere in a flow laid out automatically, which the value `CanvasMode` of
   the flow says (`AUTO_LAYOUT_CANVAS`), and `precision` of a field with a formula. Where both sides hold the element
   and the component is so on both, a difference of it is explained, and so is the element where only one side holds
   it and the component is so there, as with any line. An element that holds nothing but such elements goes with them.
   A flow laid out by hand keeps its places, which mean something to whoever drew it. This changes point 4 of record
   0113: a line no longer explains only an element one side lacks.
3. **A formula is compared by its tokens** (`FORMULAS` of `engines/defaults.ts`): the formula and the default value of
   a field, the condition of a validation rule, the formula of a workflow rule and of a field update, and the
   expression of a formula of a flow, with its merge fields. Comments and white space are no tokens, and a name is
   compared in lower case, since Salesforce reads a name in any case. A text in quotes keeps its case, and either kind
   of quote is the same. A formula that the reader of record [0042](0042-the-names-in-a-formula.md) cannot read is compared
   by its text. This adds to point 1 of record 0113.
4. **The recipients of an email alert are a set.**
5. **`reevaluateOnChange` of a field update is a line** with `false`, which run 40 has not shown yet.
6. **An entry of a list of permissions that gives nothing means the same as no entry** (`nothing`): an entry of a
   profile, a permission set or a muting permission set whose every element but the one that names it is `false`,
   each once. Section 3 of the note shows that a profile retrieved with every component holds such entries and that a
   permission set leaves them out. The visibilities and settings of tabs and the assignments of layouts hold more than
   flags, and have no such line.
7. **An entry of a list of permissions that only a snapshot of an org or a sandbox holds, and that names a component
   the other side does not define, is explained** (`OUTSIDE` of `engines/defaults.ts`), where the other side has no
   entry of that name. An org writes an entry for each component it was read with: a profile retrieved from the test
   org holds 33 entries for classes, 192 for tabs and 85 assignments of layouts, most of them of the org alone. The
   other side cannot say anything of a component it does not hold. A repository writes an entry because it means it,
   such as the grant of a component it adds, so an entry only a repository holds is never explained so: neither between
   two commits, nor where a repository is held against its org. Each list names the type of what its entries name; the user
   permissions name no component. A side defines a component where it holds files of it or an entry of it in the file
   of another, not where only its analysis holds it. A name no key can hold counts as defined. Where a side cannot say
   what it defines, nothing is explained so. The step "read" of "Live org" says what the fixture project defines.
8. **A reference does not make a component changed.** A component both sides define is changed where a file differs
   in what it means and the table does not explain it, where a file is on one side only, or where the analysis holds a
   part on one side only. The references found on one side only are still compared and listed with the component, also
   where it is the same: the same files mean the same, and a reference can differ where what it names differs. This
   changes point 8 of record [0114](0114-the-comparison-of-two-snapshots.md), and `mayBeDefault` no longer depends on
   the references.
9. **The report counts the same components with such references** (`sameButForReferences` per type, beside
   `sameButForDefaults`), and lists them among `components`. The text of `orglens compare` counts them below the totals
   and lists at most 20 of them, each with at most 10 references. This changes points 5 and 6 of record
   [0115](0115-the-command-that-compares-two-snapshots.md) and the JSON of the command, which a pre-release may change.
10. **The report says what explained a difference** (`kind` of `explained`): what Salesforce writes where a file gives
    nothing (`default`), any value of what it works out itself (`anyValue`), an entry that gives nothing (`nothing`),
    or an entry of an org for a component the other side does not define (`outside`), which may give access. An entry
    of a list that names its entries has its name in `at` also where a line explains it. The text counts the
    differences the table explains by kind.
11. **The log of "Live org" names the user permissions of the entries that differ.** The maintainer answered on
    2 December 2026, on a card of the pull request of this record, that the step "read" may print the name of a user
    permission where the org and the fixture project hold an entry of it differently, in a profile, a permission set
    or a muting permission set: `userPermissions[ViewSetup]`. That is so whether the entry grants the permission,
    gives nothing or, in a muting permission set, mutes it. A user permission is a name of Salesforce, the same in every
    org, and not a name of the org. The name is shown only where it has the form of a name. No other name of an entry
    of a list is shown, as it can name a component of the org. The maintainer chose this over two other answers: to
    except the five permissions of the profile from the pass mark, as the user of the outbound message is, or to wait
    for work package 6, which reads the permissions whole. This changes what record
    [0033](0033-the-test-org.md) lets the log hold.

## Consequences

- The next run of "Live org" with the step "read" should show one component of the 19 that still differs, the profile
  `Billing_Clerk`, with the user of the outbound message: its five user permissions name no component and give
  something. They are what Salesforce gives a new profile of its license `[my reading]`, and no rule here explains them.
  That run names them (point 11), and they are then written into the profile of the fixture project, as the
  maintainer chose. Whether the profile then compares as the same is not known until a run after that: section 8 of
  the research note leaves open whether the entries of the access to objects and fields that give something are all
  explained. The pass mark of work package 3 waits for that.
- The lines of choices 2, 5 and 6 and those of `OUTSIDE` have no `confirmedBy` until a run shows their values.
- A comparison of two commits no longer calls a component changed whose files are the same, also where the components
  it names changed. The history of the fixture project holds that against `changes` of key v4 in work package 4.
- An entry of a profile that gives nothing is no longer a difference, also between two commits of a repository: a
  commit that writes `enabled` `false` for a class where the entry was not there before changes nothing.
- An entry that only an org holds for a component the other side does not define is explained, also where the entry
  gives access. A grant of the org on a standard object that the repository does not hold is no difference, and the
  JSON marks it `outside`.
- `sameButForReferences` is a new field of the JSON of `orglens compare`, which `docs/cli.md` and the schema hold.
