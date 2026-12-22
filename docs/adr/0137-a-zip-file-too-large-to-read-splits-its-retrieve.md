# 0137. A zip file too large to be read splits its retrieve

- Status: Accepted
- Date: 2026-12-08
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0221](0221-a-zip-file-that-did-not-arrive-splits-its-retrieve.md), in point 3 and its consequences, as
  a choice of its author: a zip file that did not arrive and that Salesforce no longer holds, since it hands a zip file
  out once, is taken as one too large to be read, and the mock org of the tests hands a zip file out once

## Context

Record [0032](0032-reading-an-org.md) sorts what becomes of a retrieve. One that Salesforce fails, which is how it
says that a chunk is too large, is tried again in two halves (`CHUNK_SPLIT`). One whose job gives no result is
started again, three times in all, and then its components are recorded as not handed out. Record
[0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md) does the same for the retrieve of the
profiles and permission sets.

The Metadata API hands the zip file of a retrieve out in one answer, as a text in base 64 inside XML, which is a third
larger than the file. The guide of the Metadata API says that the zip file of a retrieve can be at most 39 MB, so that
its answer stays within the 50 MB of a SOAP message, and that its files can be at most 600 MB unpacked, and also that
these limits can change without notice. Node.js cannot hold a text of more than 536,870,888 characters
(`buffer.constants.MAX_STRING_LENGTH`), which an answer only reaches with a zip file of about 400 MB, ten times what
the guide allows. Such a zip file came all the same: reading its answer failed with "Cannot create a string longer
than 0x1fffffe8 characters".

On 2026-12-08 a snapshot of a large org of the maintainer's own choosing met this with a chunk of content assets. The
failure was taken for a refusal of the org to say how far the job is, so the job was taken as lost: the chunk was
started three times, each time with the whole answer downloaded, and then its components were recorded as not handed
out. Asking for the same again gives the same answer, so starting it again can never help, and its halves would have
gone through.

## Decision

**An answer of the org that is too long to be read as one text is refused, with the code `ANSWER_TOO_LARGE`, and the
retrieve whose zip file it is, is tried in two halves, as one that Salesforce fails.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **What sends the requests to the org (`sources/org-http.ts`) reads no answer longer than a limit**, by default the
   most characters a text of Node.js can hold (`buffer.constants.MAX_STRING_LENGTH`). The answer is read piece by piece
   and turned into text as it comes, as `text()` of the answer would (`readText`), and its characters are counted after
   it was unpacked where the org packed it. Once there are more than the limit, the rest is not fetched and the
   connection is closed. The length the header of the answer gives plays no part: the HTTP client asks the org to pack
   its answers, and then the header gives the length of the packed answer, and an answer in pieces gives none.
2. **The failure is a `MetadataRequestError` of the kind `refused`**, with the code `ANSWER_TOO_LARGE` and a sentence
   that says what the limit is. It is not made again, as a refusal is not.
3. **A chunk whose zip file fails so is `failed`, not `lost`**: the note `CHUNK_SPLIT` says so with the code and the
   sentence in `details.code` and `details.said`, and its two halves are retrieved. A single component whose zip file
   is too large is not in the snapshot, with the issue `RETRIEVE_FAILED`, as for any retrieve of one component that
   fails, and its sentence says that OrgLens could not read the zip file, not that Salesforce did not hand it out. The
   retrieve of the profiles and permission sets and that of the active versions of flows are split the same way.
   The retrieve of the profiles and permission sets is given up after `startsPerChunk` retrieves in a row, three, whose
   zip file is too large: each of them carries every component the four types can give access to, which halving does
   not make smaller, so the halves may stay too large, and each one is downloaded up to the limit. So it costs no more
   downloads than a retrieve that gives no result, and what did not come back keeps what its chunk held, with the
   warning `ACCESS_INCOMPLETE`, as after other failures.
4. **The limit is a field of the numbers the Metadata API is read with** (`answerChars` of `MetadataApiLimits`), so that
   a test can make a small answer too long. The Dependency API and the descriptions of objects read their answers with
   the default limit, and a refusal there is handled as their other refusals are.

## Consequences

- A chunk of large files is split until its halves can be read, and no zip file is downloaded three times for nothing.
  Each split costs one more retrieve of half the chunk.
- A zip file that is too large is still downloaded up to the limit, about 512 MB, before it is found too large: the
  length in the header cannot tell it first. That is the cost of each split.
- How a refresh could plan its chunks by the sizes the snapshot before holds, so that no chunk is too large in the first
  place, is part of the faster refresh that the maintainer chose to plan with the correctness gate.
