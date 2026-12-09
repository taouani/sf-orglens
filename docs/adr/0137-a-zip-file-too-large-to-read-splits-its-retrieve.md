# 0137. A zip file too large to be read splits its retrieve

- Status: Accepted
- Date: 2026-12-08
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)

## Context

Record [0032](0032-reading-an-org.md) sorts what becomes of a retrieve. One that Salesforce fails, which is how it
says that a chunk is too large, is tried again in two halves (`CHUNK_SPLIT`). One whose job gives no result is
started again, three times in all, and then its components are recorded as not handed out. Record
[0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md) does the same for the retrieve of the
profiles and permission sets.

The Metadata API hands the zip file of a retrieve out in one answer, as a text in base 64 inside XML, which is a third
larger than the file. Salesforce lets a zip file grow to 600 MB, while Node.js cannot hold a text of more than
536,870,888 characters (`buffer.constants.MAX_STRING_LENGTH`). So a retrieve whose zip file is larger than about
400 MB succeeds at Salesforce, and its answer cannot be read here: reading it fails with "Cannot create a string longer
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
   most characters a text of Node.js can hold (`buffer.constants.MAX_STRING_LENGTH`). Where the answer gives its length in bytes and that is
   over the limit, nothing of it is fetched. An answer of the APIs is of letters of ASCII but for a few characters, so a
   byte stands for a character. Otherwise the answer is read, and one that is longer than the limit, or that Node.js
   or V8 could not make a text of (`ERR_STRING_TOO_LONG`, `Invalid string length`), fails the same way.
2. **The failure is a `MetadataRequestError` of the kind `refused`**, with the code `ANSWER_TOO_LARGE` and a sentence
   that says how long the answer is and what the limit is. It is not made again, as a refusal is not.
3. **A chunk whose zip file fails so is `failed`, not `lost`**: the note `CHUNK_SPLIT` says so with the code and the
   sentence in `details.code` and `details.said`, and its two halves are retrieved. A single component whose zip file
   is too large is not handed out, with the issue `RETRIEVE_FAILED`, as for any retrieve of one component that fails.
   The retrieve of the profiles and permission sets is split the same way.
4. **The limit is a field of the numbers the Metadata API is read with** (`answerChars` of `MetadataApiLimits`), so that
   a test can make a small answer too long. The Dependency API and the descriptions of objects read their answers with
   the default limit, and a refusal there is handled as their other refusals are.

## Consequences

- A chunk of large files is split until its halves can be read, and no zip file is downloaded three times for nothing.
  Each split costs one more retrieve of half the chunk.
- Where the answer gives its length, a chunk that is too large costs the wait for its job and not the download.
- How a refresh could plan its chunks by the sizes the snapshot before holds, so that no chunk is too large in the first
  place, is part of the faster refresh that the maintainer chose to plan with the correctness gate.
