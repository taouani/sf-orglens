# impact-times

Numbers from `pnpm run bench:store` ([`bench/store.mjs`](../../../bench/README.md)), recorded on 1 December 2026 (UTC)
for work package 7 of the [Phase 3 plan](../../plans/phase-3.md), which asks for the impact times of the synthetic org
to be measured again, with Apex in it. Phase 2 measured them on 24 and 25 November 2026, in
[its note](../phase-2/impact-times.md).

## Conditions

- One machine: Linux x64, a 4-core virtual machine, warm file cache. Node.js v24.22.3, SQLite 3.54.1 with the default
  driver, and `better-sqlite3` 13.2.0, with SQLite 3.54.1, once at each size. Windows and macOS were not measured.
- Two versions of the engine, on the same machine in one session: the branch of part D of work package 7, on `main` at
  `e0b9a95`, and the close of Phase 2 at `28c78b9`. `bench/store.mjs` and the generator of the synthetic org are the
  same files in both, so only the engine differs in the timed runs.
- The synthetic org of Phase 0, from the same seed, as in the note of Phase 2: at factor 1, 147,323 components and
  602,458 references in the first snapshot, 147,447 and 602,870 in the last, and at factor 2, 295,286 and 1,206,592
  in the first, 295,451 and 1,206,498 in the last. Its Apex is about 3,000 classes in a snapshot at factor 1, with at
  least 3 methods each and 20 on average, and about 400 triggers, twice as many at factor 2. Two snapshots, the last one asked. The hub field, with 22,021 direct
  references at factor 1 and 40,123 at factor 2, and the ordinary field, with 3, are the same fields in every run of
  both versions.
- Each case gets a database that was just opened for reading. The time of the first call and the median of the next
  three are given. Starting Node.js, loading the engine and writing the answer are not in the time.
- Six runs of each version at factor 1 and three at factor 2 with the default driver. Every pair of runs alternated
  which version went first.
- The benchmark writes no coverage, no inventory and no issue, and no component of it has the attribute `test`. So the
  list of types an answer does not cover is empty, the narrowing of records
  [0073](../../adr/0073-an-answer-leaves-out-a-type-that-can-name-nothing-of-it.md) and
  [0101](../../adr/0101-the-answers-read-apex-and-components-and-pages-in-part.md) has nothing to narrow, and no result
  is a test. What they cost is not in these times.
- The outputs of the runs are not in the repository.

## The impact question

Factor 1, six runs of each version:

| Question | Results | Results at `28c78b9` | First call | First call at `28c78b9` | Median of the next three | Median at `28c78b9` |
| --- | --- | --- | --- | --- | --- | --- |
| Ordinary field, five levels | 114 | 57 | 14.9 to 29.1 ms | 9.7 to 15.8 ms | 4.4 to 6.0 ms | 2.8 to 4.5 ms |
| Ordinary field, no limit | 55,351, up to 19 away | 52,340 | 1.25 to 1.48 s | 1.11 to 1.41 s | 1.29 to 1.58 s | 1.10 to 1.78 s |
| Hub field, five levels | 61,904 | 58,893 | 1.28 to 1.74 s | 1.27 to 1.59 s | 1.42 to 1.53 s | 1.27 to 1.55 s |
| Hub field, no limit | 62,142, up to 7 away | 59,131 | 1.23 to 1.48 s | 1.24 to 1.53 s | 1.28 to 1.58 s | 1.22 to 1.61 s |
| Hub field, confirmed references only | 59,327 | 56,316 | 1.07 to 1.51 s | 1.14 to 1.47 s | 1.13 to 1.51 s | 1.13 to 1.36 s |

Factor 2, three runs of each version:

| Question | Results | Results at `28c78b9` | First call | First call at `28c78b9` | Median of the next three | Median at `28c78b9` |
| --- | --- | --- | --- | --- | --- | --- |
| Ordinary field, five levels | 152 | 76 | 15.7 to 16.7 ms | 10.1 to 14.7 ms | 4.5 to 5.5 ms | 2.9 to 4.2 ms |
| Ordinary field, no limit | 110,780, up to 21 away | 104,760 | 3.27 to 3.63 s | 3.08 to 3.51 s | 3.56 to 3.78 s | 2.90 to 3.21 s |
| Hub field, five levels | 123,568 | 117,548 | 3.39 to 3.94 s | 3.24 to 3.88 s | 3.33 to 3.80 s | 3.19 to 3.96 s |
| Hub field, no limit | 123,960, up to 9 away | 117,940 | 3.35 to 3.48 s | 3.10 to 3.45 s | 3.42 to 3.99 s | 3.25 to 3.42 s |
| Hub field, confirmed references only | 117,897 | 111,878 | 3.02 to 3.46 s | 3.01 to 3.34 s | 3.24 to 3.36 s | 2.98 to 3.06 s |

With `better-sqlite3`, one run of the branch at each size: 1.36 to 1.67 seconds at factor 1 and 3.11 to 3.79 seconds
at factor 2 for the first call and the median of the four large answers, and 17.4 and 5.4 milliseconds at factor 1 and
15.0 and 4.9 milliseconds at factor 2 for the small one.

To answer once more and turn the answer into JSON took 1.37 to 1.87 seconds on the branch and 1.24 to 1.74 seconds at
`28c78b9` at factor 1, and 3.37 to 4.50 and 3.26 to 3.89 seconds at factor 2, for the four large answers.

## What the numbers say

- **The answers hold the classes of their methods.** One more run of each version at factor 1, with a copy of
  `bench/store.mjs` changed to count the results by the type of their key, showed it. At the close of Phase 2 no
  answer held a class: in the synthetic org only other classes refer to a class, and the walk never reached one. On
  the branch, each method that is found brings its class, a result of the same depth (record
  [0098](../../adr/0098-an-answer-takes-a-class-with-its-members.md)):
  3,011 classes in each of the four large answers, and 57 in the small one, which holds 57 methods of 57 classes.
  Every other type has the same count in both versions, and the deepest result is as deep. The change to the copy is
  not in the repository. At factor 2 the results were not counted by type: the large answers hold 6,020 more results
  (6,019 with confirmed references only), and the small one 76 more. As JSON, an answer from the hub field is 34.2 to
  34.3 MB at factor 1, 2.3 MB more than at the close of Phase 2, and 68.6 to 68.8 MB at factor 2, 4.6 MB more.
- **The times grew with the results, by about as much.** The large answers hold 5 to 6 per cent more results. The
  means of the branch were 1 to 7 per cent above those of the close of Phase 2 at factor 1, with one 0.7 per cent
  below, and 2.5 to 9 per cent above at factor 2, with one case at 20 per cent. At factor 1 the ranges of the two
  versions overlap in every case and in both measures.
- **At factor 2 two medians of the large answers do not overlap.** The median of the ordinary field without a limit was 3.56 to 3.78 seconds
  on the branch and 2.90 to 3.21 seconds at the close of Phase 2, and that of the hub field with confirmed references
  only 3.24 to 3.36 and 2.98 to 3.06 seconds. The first calls of the same runs overlap: 3.27 to 3.63 against 3.08 to
  3.51 seconds, and 3.02 to 3.46 against 3.01 to 3.34. At the 27 to 30 microseconds a result that the close of Phase 2
  took here at factor 2, the 6,020 more results cost about 0.17 seconds, which is about 5 per cent. The 0.6 seconds between
  the means of the first of these medians are more than that. On the branch, that median was 0.16 to 0.35 seconds above
  the first call of its run, and at the close of Phase 2 between 0.45 seconds below and 0.02 above. Three runs do not
  tell whether that is the engine or the spread, and nothing was measured to find out [unverified].
- **The small answers hold twice the results and stay in milliseconds:** a median of 4.4 to 6.0 milliseconds against
  2.8 to 4.5 at factor 1, and 4.5 to 5.5 against 2.9 to 4.2 at factor 2. By the means, their times grew 1.2 to 1.5
  times, and at factor 2 neither the first calls nor the medians of the two versions overlap.
- **The machine of this session was slower than that of Phase 2.** The close of Phase 2 gives the same number of
  results as the engine the note of Phase 2 measured, 58,893 for the hub field to five levels at factor 1. It took
  1.10 to 1.78 seconds here for the medians of the large answers at factor 1, where that note has 0.85 to 1.15 seconds
  for that engine, `main` at `231fcc6`.
  So only the numbers of one session are held against each other.
- **The target of record [0037](../../adr/0037-performance-targets.md)** is an impact query under 5 seconds for an org
  of 100,000 components. Factor 2 is how the Phase 1 plan reads that size. Every first call and every median is under
  4.0 seconds, on a machine slower than that of Phase 2, and the answer turned into JSON took up to 4.5 seconds. The
  margin is smaller than in Phase 2. How the 100,000 components are counted is still open with the maintainer.

## What this does not say

- The org is synthetic, with no coverage, no issue and no test: the part of an answer that names what it does not
  cover, the warnings it counts and the test classes it counts were not timed with anything in them.
- Its Apex is classes, their methods and triggers: a method refers to fields and methods, a class to other classes and
  a trigger to an object. An inner class, an initialiser and an override, which the walk of record 0098 treats on their
  own, are not in it, and no class in these answers is reached by a reference of its own. What refers to a component was timed, and what a component refers to (`--outgoing`) was not.
- Nothing was measured on Windows, on macOS or on a real org, with a cold file cache, with more than two snapshots, or
  at factor 10.
- The whole command, with the start of Node.js and the printing of the answer, is not in these times. Work package 9
  times `snapshot` and `impact` on the public codebases and on a made-up source.
