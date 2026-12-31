# 0189. A hidden file of a Lightning component is not read

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction made after runs 75 and 77 of "Live org", with the choices the author made in it, which
  the maintainer can strike)
- Changes: [0183](0183-five-readings-that-the-two-codebases-showed-missing.md), point 2: a file of metadata of a
  Lightning web component that holds only `(hidden)` is no longer the error of a file that is no XML
- Changed by: [0194](0194-a-style-sheet-of-a-lightning-web-component-imports-another.md), in point 2, as a choice of
  its author: a style sheet of a Lightning web component is read, so one that holds only `(hidden)` is counted, and a
  style sheet does not make a bundle read whose JavaScript or markup holds only `(hidden)`
- Changed by: [0253](0253-what-nobody-can-change-is-no-warning.md), in points 3 and 6, as a choice of its author: a hidden file is shown as a note, and an answer counts its component apart from the warnings

## Context

Record [0183](0183-five-readings-that-the-two-codebases-showed-missing.md) reads the file of metadata of a Lightning web
component (`.js-meta.xml`) for the data sources of its properties. Before it, that file was not read at all. The file is
read with the reader of XML of the engine, and one that is no XML is the error of any such file, `XML_MALFORMED`.

Run 75 of "Live org", the first step "read" at a commit that holds record 0183, had 7 errors `XML_MALFORMED` in the
analysis of the test org. Run 61, the step "read" before it, had none. With them the analysis of the test org was not
complete, and the step said that its comparison was not complete for that reason too. The log could not place them, so
pull request 259 made the step say where each file lies and the form of its text, without its name. Run 77 printed it:
all 7 are files of metadata of a Lightning web component, in `lwc`, 2 levels deep, and each holds only `(hidden)`, 8
bytes on 1 line.

The test org holds 7 Lightning web components that are not of the fixture project. The log counts 7 Lightning web
components only the org holds, and the note `RETRIEVED_WITHOUT_PREFIX` says that 7 Lightning web components of an
installed package came back without its prefix. That the 7 files are the files of metadata of those 7 is `[my reading]`:
the log names none of them. Salesforce hands out the code of a class of a managed package as `(hidden)` (record
[0084](0084-the-members-of-a-class-are-components.md), point 6), and the analysis makes that the warning `APEX_NO_CODE`.
Record [0144](0144-a-flow-whose-file-holds-no-content-is-not-analysed.md) does the same for a flow of a managed package
that does not show its content.

Whether the JavaScript and the templates of these components hold `(hidden)` as well, the log does not say. Read as
JavaScript, `(hidden)` is a name in brackets, which imports nothing and gives no warning, and read as a template it is
text without an element. So the analysis read such files as files that name nothing.

## Decision

**A file of a Lightning web component, an Aura component or a Visualforce page that a reader would read, and that holds
`(hidden)` and nothing else, is not read. One warning `CODE_HIDDEN` of the component says so, and a component of which
no file of the JavaScript or the markup is read counts as not analysed.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The test is on the text alone, as for a class**: the text of the file, after a byte order mark, is `(hidden)` with
   nothing but white space around it (`holdsOnlyHidden` of `extraction/analyse.ts`). Whether the component is of a
   package plays no part, as in record 0144, point 2: a file of a repository that holds only that holds nothing to read
   either.
2. **It is asked of each file a reader of the three types would read**: the JavaScript and the markup of a Lightning web
   component and of an Aura component, the markup of a Visualforce page, and the file of metadata of a Lightning web
   component. A file that is not read in any case, such as a style sheet, a file below `__tests__` or the file
   `-meta.xml` of an Aura component or a page, is not looked at and not counted.
3. **One warning for each component, of a code of its own**: `CODE_HIDDEN`, with the component, the first such file in
   `details.path`, as an issue of one file names it, and their number in `details.count` and at most the first 50 of
   them in `details.paths`, as an issue of several files names them (`pathDetails` of `sources/tree.ts`). It is not
   `APEX_NO_CODE`, whose text says a class or a trigger, and which a reader of the JSON output may take to mean Apex. It
   is not `FILE_NOT_READ` either, which says that a reader read a file up to something that is not closed. Its message
   says that Salesforce hands out so a file of a component of a managed package whose content it does not show, and
   does not say that the component is of one: that is known of a class, and of these types only as far as run 77 shows.
4. **A component of which no file of its JavaScript or its markup is read is not analysed**, as a class without code: it
   has no attributes, the coverage of `parser:javascript` and `parser:markup` does not count it, and the cross-check
   counts each row from it in `rowsNotHeld` without comparing it (record
   [0100](0100-the-cross-check-compares-apex-components-and-pages.md)). That was already so for a bundle whose file of
   metadata alone is read: the data sources of that file are kept as references all the same, and the warning says that
   only they are read. A component of which some files of its JavaScript or its markup are read is analysed from them as
   before, and the warning says that what the others name is not known. Where the markup of an Aura component is
   hidden, the controller it names is not known, so a string `c.name` of its JavaScript calls nothing, and a pair the
   Dependency API reports from it is missed, which for a type read in part is a warning.
5. **A hidden file is no file that failed**: it is not counted in `failedFiles`, and it does not set `mayMiss`, which
   exit code `5` follows, as a class without code does not. A warning makes no analysis incomplete.
6. **The warning bears on an answer as `APEX_NO_CODE` does** (record
   [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md)): on every answer about what refers to a component
   where the component is not of the start, and on an answer about what a component refers to where the walk holds it.
   The three types stay among the types an answer reads in part (record
   [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md)).
7. **The step "read" counts the files.** It already shows `details.count` of the issues of a code as a number of
   components, files or remarks, so the next run shows how many files of the 7 components hold `(hidden)`: 7 for the
   files of metadata alone, more where their JavaScript or their templates hold it too. It names none of them.

## Consequences

- The 7 errors of the test org become 7 warnings, and its analysis is complete again where nothing else is wrong. That
  is what the tests show with files written for them, also the step "read" with the mock org. It is not verified on the
  test org yet: the next run of the step "read" shows it.
- Whether Salesforce hands out the files of an Aura component or of a Visualforce page of a managed package so is not
  known `[unverified]`: no org of the runs held one. A page whose file holds only `(hidden)` was `NAME_NOT_READ` before,
  which said less about it.
- Not done: what such a component refers to is not read from anything else. The rows of the Dependency API from it, if
  the org gives any, stay no references (record [0034](0034-dependency-api-is-the-cross-check.md)).
- `extraction-lightning.test.ts`, `extraction-aura.test.ts` and `extraction-visualforce.test.ts` hold the warning, its
  details, the first 50 paths, a byte order mark and white space around the text, the data sources of a file of metadata
  that is read, the markup of an Aura component that is hidden, and what is counted. The end-to-end test of the step
  "read" in `live-org-tools.test.ts` now writes a file of metadata that is not closed for the lines of what the analysis
  could not read as XML, and one that holds `(hidden)` for the warning.
