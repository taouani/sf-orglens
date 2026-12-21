# 0221. A zip file that did not arrive splits its retrieve

- Status: Accepted
- Date: 2026-12-21
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) showed on a
  large org and that was reported to the maintainer with the others of that snapshot, corrected in the gate because a
  retrieve that is given up loses its components, of any type, also of the logic tier, and with them every reference
  of theirs, with the choices the author made in it, which the maintainer can strike)
- Changes: [0137](0137-a-zip-file-too-large-to-read-splits-its-retrieve.md), in its point 3 and its consequences: a
  zip file that did not arrive and that Salesforce no longer holds is taken as one too large to be read where its
  retrieve has halves, and the mock org of the tests hands a zip file out once

## Context

Record [0032](0032-reading-an-org.md) sorts what becomes of a retrieve. One that Salesforce fails is tried again in two
halves (`CHUNK_SPLIT`). One whose job gives no result is `lost`: it is started again, three times in all, and then its
components are recorded as not handed out. Record 0137 took a zip file too large to be read out of the second kind,
since the same retrieve gives the same zip file again.

In work package 5 of the correctness gate the maintainer took a snapshot of a second large org. Chunks of it, of a type
of files that do not compress and that is outside the logic tier, ended as `RETRIEVE_FAILED` after three starts, with
the code `INVALID_LOCATOR` of the Metadata API in `details.code`. None of their components came back.

The documentation of `checkRetrieveStatus` says where that code comes from: "After the zip file is retrieved, it's
deleted from the server." A snapshot waits for the job of a retrieve without its zip file, and then asks for the zip
file in a request of its own, with a limit of time of ten minutes (`zipMs`). A request that got no answer is made again
(`repeated` of `sources/org-http.ts`). So where the zip file was sent and did not arrive, because the limit of time
ended or the connection broke, the request that was made again found the result deleted. That refusal was read as a
job that gave no result. The chunk was started again as a whole, with the same download each time, and given up after
the third start. Its halves, whose zip files are smaller, were never tried.

The mock org of the tests answered the second request with the zip file again. The test of a zip file that is cut on
its way held what Salesforce does not do.

Whether the limit of time ended or the connection broke on the machine of the maintainer is not known: a snapshot keeps
no record of its requests. Whether the halves of those chunks arrive is not known either.

## Decision

1. **The request for the zip file says that the zip file did not arrive.** `retrieveState` of
   `sources/metadata-api.ts` remembers each request for the zip file that got no answer. Where a request that is made
   again after one is refused with `INVALID_LOCATOR`, the failure is a `MetadataRequestError` of the kind `refused`
   with the code `ZIP_NOT_RECEIVED`. Its sentence names what each of those requests failed with, in order, since which
   of several lost the zip file is not known, and it holds no sentence of Salesforce. What is remembered is of one
   call: a later call that is refused with `INVALID_LOCATOR` says so.
2. **The request is still made again.** One that never reached the org, as where a gateway answers in its place, is
   answered with the zip file the second time, since the org still holds it.
3. **A retrieve whose zip file did not arrive is tried in two halves.** Asking for the same again would send the same
   zip file the same way. A chunk is split with the note `CHUNK_SPLIT` and the code, down to the one component. The
   retrieves beside the chunks, of the active versions of flows, of the four types that give access and of the
   translations, do the same.
4. **A retrieve that has no halves is started again.** A retrieve of one component, of the active version of one flow,
   or of one component of the four types or one translation with what goes with it, cannot be made smaller, and a
   connection that broke once may hold the next time, as it did before this record, when such a retrieve was `lost`.
   It is started as often as a retrieve is (`startsPerChunk`, three times) and then given up, with "The retrieve was
   started 3 times and gave no result." in what the issue says: `RETRIEVE_FAILED` names the component of a chunk, with
   "OrgLens did not receive the zip file of", `ACTIVE_FLOW_NOT_RETRIEVED` the flow, and `ACCESS_INCOMPLETE`,
   `TRANSLATIONS_INCOMPLETE` or `PROFILE_SETTINGS_INCOMPLETE` what did not come back beside the chunks. Such a
   retrieve beside the chunks stays one that failed, not one that gave no result, so the others of its kind are
   still asked for.
5. **A retrieve of an earlier run is started once more as a whole.** A snapshot that is continued asks for the zip
   file of a job the run before started. Where that request ends as `ZIP_NOT_RECEIVED`, the run before may have been
   handed the zip file, so the refusal says nothing of the size of this one: the chunk is started again, and the
   halves of that retrieve are tried where its zip file does not arrive either. Where the retrieve of the run before
   was the last that may be started, the halves are tried at once.
6. **Each such retrieve counts as one that failed.** A chunk counts each start whose zip file did not arrive, so an
   org of which no zip file arrives stops the snapshot after `failuresInARow` retrieves in a row
   (`RETRIEVES_FAILING`), as one whose retrieves fail, also where the last of them is to be started again. The
   retrieves beside the chunks count a retrieve that is started again once, after its last start. That of the types
   that give access, whose halves each come with everything they can give access to, is given up after as many
   retrieves in a row whose zip file OrgLens could not take as a retrieve is started, whether the zip file was too
   large or did not arrive.
7. **An `INVALID_LOCATOR` with no unanswered request before it stays what it was.** The job of an earlier run whose
   result is gone is `lost`, and its chunk is started again.
8. **The mock org hands a zip file out once** (`zipsGiven` of `test/helpers/mock-metadata.ts`), also where its answer
   is cut or never ends, and refuses the next request for it with the code and a sentence of its own. What Salesforce
   answers then to a request without the zip file is not known, and the mock org answers such a request as before.
9. **No limit changes.** A longer limit of time for the zip file would help only where the limit ended, and a chunk
   that needs it holds more than a snapshot should wait for in one request.

## Consequences

- A chunk whose zip file is lost on its way costs one start instead of three, and its components come back with the
  halves whose zip files arrive.
- A connection that breaks once while the zip file of a chunk arrives now halves the chunk, where the mock org let the
  tests expect that the request is answered the second time. That costs one retrieve more, and loses nothing where the
  zip files of the halves arrive. Where it breaks for one component, that component is asked for again, as before.
- Where the zip file of every retrieve is lost, the snapshot stops after `failuresInARow` retrieves that failed in a
  row. By then it can have given up a component whose retrieve was started three times: `RETRIEVE_FAILED` names it, the
  snapshot that is continued does not ask for it again and is partial where the component is of the logic tier, and
  the next snapshot retrieves it. Before, every chunk was started three times and given up, and the snapshot did not
  stop.
- A chunk of a snapshot that is continued whose zip file is lost in the run that continues costs one start more than a
  chunk of that run, since nothing tells the two cases of point 5 apart.
- `details.code` of `CHUNK_SPLIT`, `RETRIEVE_FAILED`, `ACCESS_INCOMPLETE`, `TRANSLATIONS_INCOMPLETE` and
  `PROFILE_SETTINGS_INCOMPLETE`, and of the error with the reason `RETRIEVES_FAILING`, can hold `ZIP_NOT_RECEIVED`.
  `docs/cli.md` names the code where it lists those of `RETRIEVE_FAILED` and `CHUNK_SPLIT`. `ACTIVE_FLOW_NOT_RETRIEVED`
  holds it in `details.said` alone. No shape of the JSON changes.
- The tests hold the request (`sources-metadata-api.test.ts`): a zip file asked for twice, with and without the zip
  file the second time, one that is cut, two requests that got no answer, a request the org never took, another
  refusal after a request that got no answer, and a call after the failure. Those of a snapshot
  (`org-snapshot.test.ts`, `org-snapshot-flow-versions.test.ts`) hold a chunk whose zip file is cut or does not arrive
  in time, one component whose zip file is cut once or never arrives, a snapshot of which every zip file is cut, where
  it stops and what it gave up, one that is continued, with a start left and without, the active versions of one flow
  and of two, and the retrieve of the types that give access, of one of them once and each time.
- Not verified on an org: the next snapshot of the org of the maintainer shows whether the chunks come back in halves.
- Not done: a zip file whose answer ends early in a way the request takes for a whole answer. It cannot be unpacked,
  and its retrieve is still `lost` and started three times without its halves. No snapshot showed it.
- Not done: asking for a zip file in pieces, which the Metadata API does not offer for a retrieve as far as is known
  `[unverified]`, and estimating the size of a chunk of files that do not compress before its first snapshot, which
  record [0165](0165-the-chunks-are-planned-by-the-sizes-of-the-snapshot-before.md) leaves at a number per type.
