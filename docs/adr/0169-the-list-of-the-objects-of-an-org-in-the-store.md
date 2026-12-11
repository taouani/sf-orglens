# 0169. The list of the objects of an org is kept in a table of the store

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (the store migration that record 0080 asks for with every new request about metadata, for the list
  of record 0168, with the choices the author made in it)

## Context

Record [0168](0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md) has a snapshot of an org ask the org for
the list of its objects, so that every analysis of the snapshot knows an object of which the snapshot holds no file.
Record [0080](0080-an-org-describes-its-objects-to-a-snapshot.md) (point 6) asks that the store migration that keeps
what a new request gives have a record of its own, since it changes the storage format. The descriptions of the
objects are kept in two tables since record [0086](0086-the-descriptions-of-objects-in-the-store.md): a row for how
they were read, and the descriptions beside the snapshot.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Migration 21 adds one table** (`store/migrations/0021-object-list.ts`). `snapshot_object_list` holds one row for
   a snapshot whose org was asked: the state of the reading, `whole` or `none`, when the request was sent and when the
   reading ended, the requests, the code of the failure, and the names of the objects as one JSON array, sorted. The
   table refuses a text that is not a JSON array, and a list of names where the state is `none`.
2. **The names are one JSON array, read whole** (`writeObjectList` and `readObjectList` of `store/descriptions.ts`).
   The analysis reads the list of a snapshot once, and no query of the store looks into it, so the names get no table
   of their own. A large org lists a few thousand objects, which is a few tens of kilobytes `[unverified]`.
3. **A reading replaces the one before it** for the same snapshot, inside the write of its caller, as the descriptions
   do. The row goes with its snapshot.
4. **A snapshot without a row was not asked**: a snapshot of a repository, and one that a version before this record
   took. Nothing is filled in for an older snapshot. It is asked when it is taken again, and an analysis of it reads
   as before.

## Consequences

- The workspace database moves to schema version 21. `orglens analyse` or `orglens snapshot` migrates a database of
  an older version, which `impact` refuses until then, as it does for every migration.
- The schema of the store is held by its golden file (`test/golden/schema.sql`), and both drivers run the tests of
  the table, of a reading that replaces another and of a snapshot that is removed.
