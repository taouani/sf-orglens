# 0221. A zip file that did not arrive splits its retrieve

- Status: Accepted
- Date: 2026-12-21
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) showed on a
  large org, corrected in the gate as its plan says, with the choices the author made in it, which the maintainer can
  strike)
- Changes: [0137](0137-a-zip-file-too-large-to-read-splits-its-retrieve.md), in its point 3 and its consequences: a
  zip file that did not arrive and that Salesforce no longer holds is taken as one too large to be read, and the mock
  org of the tests hands a zip file out once

## Context

Record [0032](0032-reading-an-org.md) sorts what becomes of a retrieve. One that Salesforce fails is tried again in two
halves (`CHUNK_SPLIT`). One whose job gives no result is `lost`: it is started again, three times in all, and then its
components are recorded as not handed out. Record 0137 took a zip file too large to be read out of the second kind,
since the same retrieve gives the same zip file again.

In work package 5 of the correctness gate the maintainer took a snapshot of a second large org. Two of its chunks, of a
type of files that do not compress and that is outside the logic tier, ended as `RETRIEVE_FAILED`: "The retrieve was
started 3 times and gave no result. Salesforce did not say how far the retrieve is. INVALID_LOCATOR: Retrieve result has
been deleted." None of their components came back.

The documentation of `checkRetrieveStatus` says where that answer comes from: "After the zip file is retrieved, it's
deleted from the server." A snapshot waits for the job of a retrieve without its zip file, and then asks for the zip
file in a request of its own, with a limit of time of ten minutes (`zipMs`). A request that got no answer is made again
(`repeated` of `sources/org-http.ts`). So where the zip file was sent and did not arrive, because the limit of time
ended or the connection broke, the request that was made again found the result deleted. That refusal was read as a
job that gave no result. The chunk was started again as a whole, with the same download each time, and given up after
the third start. Its halves, whose zip files are smaller, were never tried.

The mock org of the tests answered the second request with the zip file again. The test of a zip file that is cut on
its way held what Salesforce does not do.

Whether the limit of time ended or the connection broke on the machine of the maintainer is not known: a snapshot keeps
no record of its requests.

## Decision

1. **The request for the zip file says that the zip file did not arrive.** `retrieveState` of
   `sources/metadata-api.ts` remembers a request for the zip file that got no answer. Where the request that is made
   again is refused with `INVALID_LOCATOR`, the failure is a `MetadataRequestError` of the kind `refused` with the code
   `ZIP_NOT_RECEIVED`, and its sentence says what the first request failed with.
2. **The request is still made again.** One that never reached the org, as where a gateway answers in its place, is
   answered with the zip file the second time, since the org still holds it.
3. **A retrieve whose zip file did not arrive is `failed`, not `lost`.** Asking for the same again would send the same
   zip file the same way. A chunk is tried in two halves, with the note `CHUNK_SPLIT` and the code, down to the one
   component, which `RETRIEVE_FAILED` names with "OrgLens did not receive the zip file of". The retrieves beside the
   chunks, of the active versions of flows, of the four types that give access and of the translations, do the same.
   The retrieve of the types that give access, whose halves each come with everything they can give access to, is given
   up after as many zip files in a row that OrgLens could not take as a retrieve is started (`startsPerChunk`), whether
   they were too large or did not arrive.
4. **An `INVALID_LOCATOR` with no unanswered request before it stays what it was.** The job of an earlier run whose
   result is gone is `lost`, and its chunk is started again.
5. **The mock org hands a zip file out once** (`handedOut` of `test/helpers/mock-metadata.ts`), also where its answer
   is cut or never ends. What Salesforce then answers to a request without the zip file is not known, and the mock org
   answers such a request as before.
6. **No limit changes.** A longer limit of time for the zip file would help only where the limit ended, and a chunk
   that needs it holds more than a snapshot should wait for in one request.

## Consequences

- A chunk whose zip file is lost on its way costs one start instead of three, and its components come back with the
  halves whose zip files arrive.
- A connection that breaks once while a zip file arrives now halves the chunk, where the mock org let the tests expect
  that the request is answered the second time. That costs one retrieve more and loses nothing.
- Where the zip file of every retrieve is lost, the snapshot stops after `failuresInARow` retrieves that failed in a
  row, with `RETRIEVES_FAILING`, and can be continued. Before, each chunk was started three times and given up.
- `details.code` of `CHUNK_SPLIT`, `RETRIEVE_FAILED` and `ACCESS_INCOMPLETE` can hold `ZIP_NOT_RECEIVED`, which
  `docs/cli.md` says. No shape of the JSON changes.
- The tests hold the request (`sources-metadata-api.test.ts`): a zip file asked for twice, one that is cut, and a
  request the org never took. Those of a snapshot (`org-snapshot.test.ts`) hold a chunk whose zip file is cut or does
  not arrive in time, a component whose zip file never arrives, a snapshot of which every zip file is cut, and the
  retrieve of the types that give access.
- Not verified on an org: the next snapshot of the org of the maintainer shows whether the chunks come back in halves.
- Not done: asking for a zip file in pieces, which the Metadata API does not offer for a retrieve as far as is known
  `[unverified]`, and estimating the size of a chunk of files that do not compress before its first snapshot, which
  record [0165](0165-the-chunks-are-planned-by-the-sizes-of-the-snapshot-before.md) leaves at a number per type.
