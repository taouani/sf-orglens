# 0165. The chunks are planned by the sizes of the snapshot before

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (step 1 of the faster refresh of record [0150](0150-the-refresh-is-made-faster-in-four-steps.md),
  which the maintainer chose on 9 December 2026, with the choices the author made in building it, which the maintainer
  can strike)

## Context

Step 1 of record 0150 reads: "The chunks are planned by the sizes of the components in the snapshot before, so that
fewer and fuller retrieves ask for what is not taken over, and a whole snapshot plans its chunks the same way. This step
comes after work package 1 makes what an org hands out of a translation independent of the chunks, or it is dropped."

A chunk is filled up to a weight of 3,000, one unit for about one file (`sources/chunks.ts`). The weight of a member
is an estimate by its type: 20 files for a profile, 10 for a permission set, 8 for an Aura component, 2 for most
types, and one more for each part the org lists. In the form a snapshot keeps them in, a profile, a permission set, a
report and a layout are one file each, so a chunk of such components holds far fewer than it could, and an org with
many of them is retrieved in more chunks than it needs `[my reading]`.

Record [0133](0133-what-a-refresh-takes-over.md) planned the chunks of a refresh as those of a whole snapshot, less what
the refresh takes over, since run 45 of "Live org" showed translations that differed between a refresh and a whole
snapshot whose chunks differed. Record [0161](0161-a-translation-is-retrieved-again-with-what-it-translates.md)
retrieves every translation again with what it translates, after the chunks, and run 52 of "Live org" showed no
component that differs between three whole snapshots of the test org for their chunks alone, the second with smaller
chunks ([section 5 of the note of the gate](../research/gate/test-org.md)). So step 1 follows.

## Decision

**A snapshot of an org keeps the size each component came back with in its chunk, and plans its chunks by the sizes of
the latest snapshot of the source, where it was read from the same org. A refresh plans only what it does not take
over.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The size of a component is the number of the files it owns, and the bytes they hold unpacked, as its chunk handed
   them out.** It is kept with the row of what the org listed (`inventory_item.files` and `inventory_item.bytes`,
   migration 20), or with the row of a component the org did not list, such as a field of a standard object. A file is
   that of the form a snapshot keeps: a field of an object owns its file, and the object does not, and a static resource
   that is a zip archive is the folder of its files, which the Salesforce library unpacks. A later retrieve of the same
   snapshot, such as that of the profiles and permission sets, that of the translations or that of the active version of
   a flow, does not write a size, and the size its chunk gave stays, since a chunk asks for the component again as its
   chunk handed it out. A component that such a retrieve takes out of the snapshot, such as the translation of a field,
   or marks as not held, such as a flow whose active version did not come back, has no size there. A component that no
   chunk handed out has none either. A component that a refresh takes over keeps the size it had in the snapshot it was
   taken over from.
2. **The sizes are those of the latest snapshot of the source that ended, complete or partial, where it was read from
   the same org**, as the snapshot that a refresh refreshes (record 0133), also by another version of OrgLens or of the
   Metadata API, and also for a snapshot taken with `--full`. Another source of the same org gives none. A size is an
   estimate of what the org hands out now: a wrong one costs a split, not a wrong snapshot. A snapshot of another org,
   such as a sandbox before its refresh, and a snapshot taken before this version give no sizes, and the chunks are
   planned by the estimates, as before.
3. **A member weighs the files it came back with and those of its parts**, also of parts the org did not list then, and
   holds their bytes. A member or a part that the snapshot before did not hold weighs what its type is estimated at, as
   before, and holds no bytes that count. A static resource weighs at most what its type is estimated at, 20 files:
   Salesforce hands out a zip archive as one file, and a library of two thousand files would otherwise fill most of a
   chunk alone. Its bytes are those of its files unpacked, which are more than the zip archive holds. The weight a chunk
   is filled up to stays 3,000.
4. **A chunk holds at most 200,000,000 bytes of the files of members whose sizes are known**, and a member that holds
   more is a chunk alone. Salesforce hands out the zip file of a retrieve in an answer that Node.js reads as one text,
   which holds a zip file of about 400 MB at most (`ANSWER_TOO_LARGE`, record
   [0137](0137-a-zip-file-too-large-to-read-splits-its-retrieve.md)). Files that do not compress, such as images, make a
   zip file as large as they are, so the limit is half of that. A chunk that fails is split as before.
5. **A refresh plans the chunks of what it does not take over**, by the same sizes. This changes the section "What run
   45 changed" of record 0133: the chunks of a refresh are no longer those of a whole snapshot less what it takes over.
6. **The note `CHUNKS_SIZED`** (`info`) says which snapshot the sizes are of, how many components are retrieved by name
   and of how many of them the size was known (`details.snapshot`, `details.members` and `details.measured`). A snapshot
   none of whose components to retrieve by name has a size there, and one that retrieves nothing by name, has no such
   note.
7. **The steps of "Live org".** The step `refresh` prints for each snapshot whether its chunks were planned by the
   sizes of a snapshot before it, and of how many components. The step `chunks` plans its three snapshots by the
   estimates, as before (`sizedChunks` of the tuning of a snapshot, which only a test sets), so that its first and third
   snapshot still ask for the same components in the same retrieves.

Nothing else changes: the members are in the order of their types and names, components that come back under one name
are retrieved apart (record [0138](0138-components-that-come-back-under-one-name-are-retrieved-apart.md)), members
whose names differ only in case stay in one chunk (record
[0145](0145-own-components-whose-names-differ-only-in-case-share-a-retrieve.md)), and a chunk that fails is split in
two.

## Consequences

- A snapshot of an org that follows another of the same org asks for the same components in fewer retrieves where the
  estimates were too high, and each retrieve hands out more. Whether that is faster is not verified `[unverified]`:
  Salesforce may take as long for each component in one retrieve as in two. The step "refresh" of "Live org" measures it
  on the test org, and a note records the time of the step.
- What a profile or a permission set holds in its chunk depends on what else the chunk asks for. Its size is what it
  held in the chunk of the snapshot before, so a chunk that asks for more of what it can give access to can hand out
  more of it than the size says. A size that is too small costs a split.
- The two chunks of a refresh and of a whole snapshot of the test org now start at other places. That holds what a whole
  snapshot holds only as far as nothing else that a retrieve hands out depends on what else it asks for, which run 52
  showed for three whole snapshots and which the step "refresh" shows again for a refresh `[unverified]`.
- A workspace written by an earlier version is migrated. Its snapshots keep no sizes, so the first snapshot of each
  org after the update plans its chunks by the estimates.
- `sources-inventory.test.ts` holds the weights and the limit of the bytes, `store-journal.test.ts` the sizes kept, on
  both drivers, and `org-snapshot-refresh.test.ts` the chunks of a refresh, of a whole snapshot after it and with
  `--full`, on the mock org.

## What run 56 showed

Run 56 of "Live org" ran the step `refresh` on 10 December 2026. The refresh planned its chunks by the sizes of the
first snapshot, the whole snapshot by those of the refresh, and both hold the same files and the same analysis, but for
one component outside the fixture project that the org changed between the first and the whole snapshot, as in earlier
runs. So the third consequence holds for a refresh in the test org. The first consequence is still not verified: each of
the three snapshots of run 56 retrieved in 2 chunks, by the estimates as by the sizes, and the times of the three
snapshots, 547.2, 369.1 and 226.3 seconds, vary for other reasons. Section 7 of `docs/research/gate/test-org.md` has the
numbers.
