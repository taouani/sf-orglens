# 0213. An "&" that starts no reference of XML is read as the character, as the Salesforce CLI reads it

- Status: Accepted
- Date: 2026-12-18
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in a
  snapshot of a repository of the maintainer's, which the gate corrects because it leaves components unanalysed, with
  the choices the author made in correcting it, which the maintainer can strike)
- Changes: [0039](0039-a-reader-of-our-own-for-xml.md), in the point that the reader refuses a file
  that is not well-formed: an "&" that starts no reference XML knows is read as the character "&", and the document
  says where each one stands

## Context

The first snapshot of a repository in work package 5 refused ten files of metadata with `XML_MALFORMED`: each holds an
"&" in a text, such as a label or a description, that starts no reference, where XML wants `&amp;`. A file that is
refused gives its component no reference, so ten components of the repository were not analysed, and the analysis was
incomplete.

The project deploys these files with the Salesforce CLI. The author asked its library, `source-deploy-retrieve`, to
convert a project of made-up files into the files of a deploy, in the version the engine uses. A field and a record
type, which the library puts together into the file of their object, and a profile come out with the "&" written as
`&amp;`. An "&" before an entity XML does not have, such as `&nbsp;`, comes out as `&amp;nbsp;`: the library takes the
whole of it as text. A flow and a record of a custom metadata type come out as they were, with the "&" alone. The ten
files are of a field, a record type and a profile.

## Decision

**The reader of XML reads an "&" that starts no reference XML knows as the character "&", and the document says where
each such "&" stands (`bareAmpersands`). The analysis reads the file, and notes it once for each file with the note
`XML_BARE_AMPERSAND`, of the severity `info`.**

1. **What counts.** An "&" alone, one before a name that no semicolon ends, one before an entity XML does not have
   (`&nbsp;`, `&AMP;`, `&constructor;`), and one before a character reference that is not finished (`&#;`, `&#x1G;`,
   `&#X41;`). Only the "&" is taken as text: the name after it stays text as it stands, so `&nbsp;` is the six
   characters `&nbsp;`, as the library reads it. The same holds in the value of an attribute.
2. **What is still refused.** A character reference that is finished and names a character XML does not allow, such
   as `&#0;`, and everything else record 0039 refuses. Such a reference is written to say a character, and reading it
   as something else would be a guess.
3. **Each "&" is a character of its text** with its own place, as any other, so a formula that holds `&` alone, as a
   repository may, is read as the formula Salesforce has, with the place of each name.
4. **A note, not a warning.** Nothing of the file is lost or guessed, so the note bears on no answer and the analysis
   stays complete. The note names the file, the line and the column of the first such "&", and how many the file
   holds (`details.count`). It has no component, since a file can be read for several, and it says only how OrgLens
   read the file, since the CLI hands some files to Salesforce as they are. A file that is refused for another reason
   gets the refusal alone.
5. **Every reader of the engine reads it so**, also the comparison of two snapshots: a file with an "&" alone and one
   with `&amp;` in its place mean the same, as they do in the files of a deploy of the library. A snapshot of an org is
   not known to hold one, since Salesforce writes `&amp;` `[my reading]`.

## Consequences

- The ten components of the repository of work package 5 are analysed, and their snapshot holds ten notes in the
  place of ten errors `[my reading, until the maintainer analyses it again]`.
- The tests of the reader read each form of such an "&" as the character at its place, in a text and in an attribute,
  and the tests that held them refused hold only the references that are still refused. The random documents that
  are compared with `fast-xml-parser` are written well-formed and hold no such "&", so that comparison does not move.
  The random tests that change characters of a document or read any bytes do hold one, which was refused and is read
  now, and they check only that the reader gives a tree or an issue and no exception. A test of the comparison holds
  that a file with such an "&" means what one with `&amp;` in its place means.
- The sentence of an issue of the reader names no entity any more, since no unknown entity is refused.

## Not done

- Whether Salesforce accepts a flow or a record of a custom metadata type that holds an "&" alone, which the library
  hands over as it is, was not tried. The note says only how OrgLens and the CLI read the file.
- The note is not counted in the coverage of the analysis apart: it is one of its issues.
- The types whose files the library puts together, and so writes with `&amp;`, were measured for a field, a record
  type and a profile only.

## Earlier prototypes

[legacy.md](legacy.md) states what became of the six decision records kept by one of the earlier prototypes.
