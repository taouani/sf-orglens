# 0212. A reading of the Dependency API that the network stops is read again after the descriptions

- Status: Accepted
- Date: 2026-12-18
- Decisions: none (an answer of the maintainer in work package 5 of the correctness gate
  (`docs/plans/correctness-gate.md`), of 18 December 2026, "Read it again and say so", to the question "Fix the
  cross-check reading that a network outage stops?", with the choices the author made in building it, which the
  maintainer can strike)
- Changes: [0045](0045-the-cross-check-of-a-snapshot.md), in the point that the reading stops with what it has: where
  it stopped because the org could not be reached, a snapshot reads it once more after the descriptions, and the
  warning `CROSS_CHECK_PARTIAL` says why it stopped, at which query, and which types it did not ask for to the end

## Context

The refresh that record [0211](0211-a-snapshot-asks-again-for-the-object-list.md) corrects lost the network for about
a minute while it read the Dependency API, before it asked for the list of the objects. One query got no connection
three times in a row (`UND_ERR_CONNECT_TIMEOUT`), and the reading stopped there, as record 0045 says it does when the
network goes away: the queries after it were never asked. So the rows of validation rules and of field updates, and
part of those of layouts, links and flows, were not compared with the analysis. The snapshot before had read them whole
and missed none of them, so no missed reference went unseen this time `[my reading]`. But the warning
`CROSS_CHECK_PARTIAL` said only that four queries were cut off or failed, with the code of the first failure of the
reading, which was not the one it stopped at. It did not say that the reading stopped, nor what it left out. A new
snapshot of a large org, which would read it again, takes well over an hour.

## Decision

**A reading of the Dependency API that stops because the org could not be reached, or did not answer in time to three
queries in a row, is read once more after the descriptions, and the snapshot keeps the second reading unless it
stopped as well and holds fewer rows than the first. The warning `CROSS_CHECK_PARTIAL` of a reading that stopped says
why, at which query, and the types it did not ask for to the end, and the note `CROSS_CHECK_READ_AGAIN` says that the
reading was read again and which one the snapshot holds.**

1. **Once more, after the descriptions** and after the second request for the list of record 0211. The descriptions of
   a large org take minutes, so the second reading starts long after a network or a proxy failed for a moment
   `[my reading]`. The failures that stop a reading this way are those that count as not reaching the org: no
   connection or no answer, a status 420, 429 or 5xx of a gateway or of the org, or `SERVER_UNAVAILABLE`, and three
   queries in a row that got no answer in time. A reading that stops for another reason, a login the org does not
   accept, the requests used up or refusals from the start, is not read again: the second would stop the same way.
2. **The second reading is a whole reading**, as the first: the versions of the flows, every type, and for a refresh
   the rows of what it took over, as record
   [0179](0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md) says. It, and its query for the
   versions of the flows too, may send as many requests as the first left of the 2,000 of record 0045, so the two
   together send no more than one reading may, and where the first left none, it is not read again. A whole reading of
   the org of work package 5 sent less than a fifth of them in each of its last three snapshots, so a reading of it
   that stops still leaves the second enough.
3. **One reading is kept, never the two joined.** The rows, the cuts and what was read whole of two readings at two
   times do not add up to one reading `[my reading]`. The second is kept, since it was read later and asked every query
   where it did not stop. Where it stopped as well, the one with more rows is kept, the second where both hold as many.
   The reading the snapshot holds counts the requests of both, and keeps the time its own reading ended, and its
   warnings are written for it alone.
4. **The warning says where the reading stopped.** `CROSS_CHECK_PARTIAL` of a reading that stopped has a sentence that
   says why, with the code of the failure it stopped at, which query that was, by the types its condition names, and the
   types of the components that refer whose rows the reading was to ask for by name and did not ask for to the end,
   from the one it stopped at, and that the rows of the other types were not asked for to the end either.
   `details.stopped` holds the same: `why` (`unreachable` or `other`), `code`, `query` and `notAsked`. The reader of the
   Dependency API returns it as `stopped` of its reading (`DependencyStop` of `sources/dependency-api.ts`). It is not
   stored with the rows: the query is among the cuts of record
   [0184](0184-a-reading-of-the-dependency-api-keeps-why-it-is-partial.md), and the warning holds the rest.
5. **The note `CROSS_CHECK_READ_AGAIN`**, of the severity `info`, says where the first reading stopped, that it was
   read again after the descriptions, whether the second stopped too, and which reading the snapshot holds, with its
   rows. Its details hold the code the first stopped at, the reading kept, and the requests and rows of each, with why
   and at which code the second stopped, or `null`.
6. **The progress says so.** The step `cross-checking` of the second reading has `again`, and `orglens snapshot` writes
   a line that says that the reading stopped where the org could not be reached or did not answer in time and is asked
   again. The lines about the rows count from the start of the second reading.
7. **A snapshot that is interrupted before it ends is continued as before**: it reads the Dependency API, the list and
   the descriptions again from the start, and reads the Dependency API once more only where that reading stops too.

## Consequences

- A snapshot whose org cannot be reached for a moment while it reads the Dependency API holds a whole reading where the
  second reading is whole, as one where nothing failed.
- A reading that stops for the network costs the requests of a second one, which count against the daily limit of the
  org, and the time it takes, also where the org is still out of reach.
- A reading that stopped for any reason says in its warning where, and what it did not ask for.
- `org-cross-check.test.ts` holds a snapshot of the mock org whose first query for a type is cut before the
  descriptions, which reads the Dependency API again and holds what a snapshot without the failure holds, with the
  requests of both, the order of the requests and the steps of the progress. It holds one whose second reading stops
  at its first query and holds no row, which keeps the first, with the sentence of the warning, the types it names, the
  note and no warning of the second, one that stops at the rest of the types both times, which keeps the second and
  names no type, one whose org answers no query, which reads it again and keeps the second, and one whose session
  ends, which does not. `org-snapshot-refresh.test.ts` holds a refresh that reads it again, with one note of what it
  kept and the rows it kept. `sources-dependency-api.test.ts` holds `stopped` of the readings that stop for the
  network, at the first query, at the rest of the types, at the requests and at the session, and
  `descriptions.test.ts` of the command line holds the line of the progress.

## Not done

- Whether the second reading is whole on the org of work package 5 is not known until a snapshot of it runs into such a
  failure again.
- A reading that stops a second time is not read a third time.
- An org whose whole reading sends nearly 2,000 requests leaves too few to a second reading where the first stopped
  late: the second then stops at the limit, and the snapshot keeps the first where it holds more rows.
- Of two readings, the one kept is chosen by whether it stopped and by its rows alone. A second reading that did not
  stop is kept also where its query for the versions of the flows failed and that of the first did not, so that rows
  of flows are compared by their versions less than they could be.
- `orglens analyse` does not ask the org: a snapshot that ended with a reading that stopped keeps it. A new snapshot
  reads it again.

## Earlier prototypes

[legacy.md](legacy.md) states what became of the six decision records kept by one of the earlier prototypes.
