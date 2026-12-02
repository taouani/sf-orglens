# 0113. The meaning of a file, and the table of what Salesforce writes where a file gives nothing

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (builds the first part of work package 3 of the Phase 4 plan, with the choices the author made in
  it, which the maintainer can strike)

## Context

Record [0103](0103-a-comparison-compares-what-a-file-means.md) holds the answer of the maintainer to Q2 of the
[Phase 4 plan](../plans/phase-4.md): a comparison reads both files with the reader of XML of the engine, takes out the
elements whose value is the default Salesforce writes for that type, folds how characters are written and the order of
elements where the order has no meaning, and compares what is left. The defaults are a table per type, each line with
its source, and the test org shows which elements it adds. Record 0103 says that the table and the meaning of a file
get a record of their own with work package 3. This is that record.

What the test org writes back is known in part. The notes of the runs of "Live org" name the elements it adds to the
files of the fixture project ([Phase 0](../research/phase-0/real-org.md), section 3,
[Phase 1](../research/phase-1/real-org.md), section 3, [Phase 2](../research/phase-2/real-org.md), section 2,
[Phase 3](../research/phase-3/real-org.md), section 2):
`trackTrending` on every field of a custom object, thirty `actionOverrides` and fifteen more elements on a custom
object, a `values` element for each field a record of custom metadata leaves out, `areMetricsLoggedToDataCloud` on every
flow, `styleProperties` on the fields of a screen, the values of one more picklist in each record type, and more. The
log printed the names of the elements and never their values, and it named at most 80 of the files that differ: of 128
in run 39, 48 are not named.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **What a file means** (`engines/meaning.ts`):
   - A file of Apex, JavaScript, markup of a component or a page, a style or the body of an email template is text in
     UTF-8, with every line end one LF and without the line ends at its end. It is known by its ending.
   - A file of metadata is XML, read with the reader of the engine (record
     [0039](0039-a-reader-of-our-own-for-xml.md)): a file of the source format, which ends with `-meta.xml`, or one
     whose first element is of the namespace of the Metadata API, as the files of its format are, such as `.object`.
     A text is what XML means by it, without the white space at its ends. Comments, the declarations of namespaces and
     the namespace of an element mean nothing.
   - Any other file is its bytes: the content of a static resource or a document, which may be XML that means
     something else, a file of text that is not UTF-8, and a file of metadata that the reader refuses.
2. **Order.** Elements of different names below one element stand in the order Salesforce writes them, which means
   nothing. The elements of one name are a list, which is in order. A list whose order Salesforce does not keep is a
   set: the table says which (`SETS` of `engines/defaults.ts`). The first sets are the lists of a profile, a permission
   set and a muting permission set, which Salesforce writes sorted by the name of each entry, and the permission sets
   and muting permission sets of a group.
3. **Entries.** An entry of a list is matched by its name, the text of its `fullName` or `name` or of the element a set
   names, where every entry of both lists has one and no name stands twice, also where each list has one entry. Else
   entries are matched by what they mean, and those left over are held against each other in their order. Where two
   entries that are matched differ only by defaults, the difference says so. The order of a list counts every pair.
4. **The table** (`DEFAULTS` of `engines/defaults.ts`) has a line for each element Salesforce writes where a file gives
   none: the type of the component, the path of the element below the element of the component, the value, and where the
   line comes from (point 5). A value is a text, an empty element, the text of an element beside it (`sameAs`), a text
   that follows the one of an element beside it (`after`), an entry of a list with given texts, each of its elements
   once and no other (`with`), or the entry of a record type that makes every value of a picklist available
   (`everyValue`). An element whose every element is a default is one too. A component inside the file of another, such
   as a field inside the file of its object in the format of the Metadata API, takes the lines of its own type
   (`PARTS`).
5. **Where a line comes from.** Record 0103 says that the table is made from the documentation of the Metadata API,
   each line with its source. The page of the type in the Metadata API Developer Guide documents each element, and
   mostly does not say which value Salesforce writes where a file gives none. So the source of a line (`source`) is
   the note of the runs of "Live org" that names the element as one the test org writes into a file of the fixture
   project, with its section. That goes further than record 0103. The notes name elements and never values: the value
   of a line is the reading of the author until a run of the step "read" shows it, and the line then names that run
   (`confirmedBy`). No line is confirmed yet. The elements of the custom application are new in run 39, and the note
   of Phase 4 now names them.
6. **A record type** needs the values of its picklists to know whether an entry makes all of them available. They are
   taken from the files of the same side, in the source format: the values of the field that are not inactive, or
   those of its global value set (`recordTypeContext`). Where the side does not define the field, the comparison cannot
   say, and the difference may be a default.
7. **A difference** says the type of the component, where it is (`at`, with the name of an entry in brackets, or its
   place in the list of its file where it has none), the element without the brackets, how the second file differs
   (`added`, `removed`, `changed`, `order`), both values, the line that explains it, and whether it may be a default.
   It may be one where only one side has the element, no line knows it or every element in it, and it is no entry of a
   list that names its entries by `fullName` or `name`, which is a component or a part of its own, and where a line
   needs to know what the side does not define (point 6). That narrows point 4 of record 0103, which says it of any
   difference in a type or an element the table does not know: a value both files have, or another order, is not what
   Salesforce writes where a file gives nothing.
8. **The step "read" of "Live org"** compares each file of the fixture project that came back with the repository by
   what it means. It prints, by type, element and change, how many files and entries differ, how many a line of the
   table explains and how many may be a default, and names the files that differ otherwise, with the type and the
   element and no value. Two kinds of difference are not counted as such: the user of the outbound message, which the
   tool of the tests changes on the way, and an entry the org left out of a list of permissions of a profile, a
   permission set or a muting permission set, which a snapshot reads in part until work package 6. A file that differs
   otherwise is a warning of the step, not a failure. The count of the files that are the same byte for byte stays.

## Consequences

- The values of most lines are the author's reading, from the names of elements and what Salesforce is known to write.
  The first run of the step "read" with this record shows which of them the org writes. A line it does not confirm is
  changed in the pull request that records that run, and so is an element the 48 files not named until now show.
- The step names elements and counts, never a value, as record [0033](0033-the-test-org.md) asks. A line that is
  wrong shows as a difference "the org added" or "another value", not with the value the org wrote.
- A difference that may be a default is a difference all the same. The comparison of work package 3 shows it, and
  says that it may be one.
- The order of a list the table does not know as a set counts. A list whose order Salesforce does not keep shows as
  `order` until the table holds it.
- The meaning of a record type in the format of the Metadata API, where the fields are in the file of the object, is
  not read with the values of its picklists: such an entry may be a default.
- A name is compared as it is written. Salesforce takes `X.a__c` and `X.A__c` as one name, and the comparison shows an
  entry of each as one that is gone and one that is new.
- Points 5 and 7 go further than record 0103. The maintainer can strike them.
