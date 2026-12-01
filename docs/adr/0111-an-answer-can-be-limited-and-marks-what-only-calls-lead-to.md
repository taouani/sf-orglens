# 0111. An impact answer can be limited, and marks what only calls lead to

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds work package 1 of the Phase 4 plan, with the choices the author made in it, which the
  maintainer can strike)

## Context

An answer about what refers to a component holds everything a chain of references leads to (record
[0044](0044-an-impact-answer.md)). Since Phase 3 a call of a method is such a reference (record
[0089](0089-the-resolver-of-apex-reads-calls.md)), and a class is found beside each member that is found (record
[0098](0098-an-answer-takes-a-class-with-its-members.md)). So an answer about a field that a method of a much used class
reads goes on through every caller of that method, every caller of those, and their classes. What refers to each of the
1,032 classes of NPSP held a median of 27 results, a ninetieth percentile of 315 and 4,551 at most ([Phase 3
report](../reports/phase-3.md)), and an ordinary field of the larger synthetic org of the benchmarks has an answer of
110,780 results ([impact-times.md](../research/phase-3/impact-times.md)). The report recommended a limit and a mark of
what comes only through calls.

Work package 1 of the [Phase 4 plan](../plans/phase-4.md) says: "`impact` takes `--limit <number>`: an answer about what
refers to a component stops after that many results, in the order it finds them, and says how many it left out and that
it is not complete. A result whose chain to the component asked about holds a `calls` reference is marked (`viaCalls`):
it does not name the component, it calls a method that does, directly or further along. The text output can hide such
results with `--no-calls`." It is accepted "when the golden answers of Phase 3 are unchanged without the options, but
for the new field `viaCalls` of each result in JSON". The maintainer approved the plan on 1 December 2026.

## Decision

**`impact --limit <number>` lists at most that many results, the first by depth and then by key, and says how many it
left out. Each result says whether only calls lead to it (`viaCalls`), and `--no-calls` leaves such results out of the
text.**

That is what the plan says. The statements below are choices of the author of this record. The maintainer can strike
any of them.

1. **The limit cuts the answer, not the walk.** The walk goes to its end, and the answer keeps the first results in the
   order it sorts them, by depth and then by key, which is the order the walk finds them in by level. So the answer can
   say exactly how many it left out (`beyondLimit`), and every chain of a listed result is whole: the nearer end of the
   reference of a result is of the depth before, which comes first. The time and the memory of a long answer do not
   change with a limit.
2. **The components of packages are left out first** (record
   [0076](0076-a-component-is-of-a-package-where-the-org-lists-it-as-one.md)), and the limit counts the results that
   are left. `packagesLeftOut` stays the count of components of packages, and `beyondLimit` the count of the others.
3. **An answer that leaves a result out is not complete** (`complete` is false), and its first lines say so before any
   other reason. A limit that leaves nothing out changes nothing but `limit`. The exit code does not change: a limit is
   no miss, and `mayMiss` says only what could not be read.
4. **What the answer does not cover is said of every result the walk found**, also those it left out: the types that
   are not analysed and the warnings that bear on the answer are those of the whole answer. `testClasses` and
   `newerVersions` are of the results it lists.
5. **The limit is taken for what a component refers to as well**, with the same rules. The plan names only what refers
   to a component. An answer of the other direction is short in the fixture project, and the option would otherwise
   have to be refused there.
6. **A result is marked where a reference of the kind `calls` on its chain does not end at the start.** A call of the
   component that was asked about, of something it contains, of the flow of an element that was asked about, or of a
   constructor of the class of an initialiser that was asked about names the component: the plan says that such a
   result "does not name the component, it calls a method that does", and a direct caller of a method names it. So an
   answer about a method marks the callers of its callers and not its callers.
7. **For what a component refers to, the mark is the mirror**: a result is marked where a call stands on its chain
   before the reference it is found by. A method the component calls is not marked, and what that method refers to
   is. Each result carries the mark in both directions, so the JSON has one shape.
8. **A call is any reference of the kind `calls`**: a call of Apex and a `new` of a class, an Apex method that a
   Lightning web component imports or an Aura component calls, the Apex action and the subflow of a flow, and the flow
   a quick action starts. Each starts code that the caller does not hold itself.
9. **The mark follows the one chain the answer holds.** A component is found once, on a shortest and most certain
   chain (record 0044). Where another chain of the same length leads to it without a call, the answer does not show
   it, and the mark is of the chain it shows.
10. **`--no-calls` changes the text only.** The JSON output holds every result with its mark, whether the option is
    given or not. The text leaves the marked results out of the table and says above it how many it left out, or that
    none is marked. A result that is shown has an unmarked nearer end, so the table never names a result it leaves out.
    The counts above the table, and the tests, are of the whole answer.
11. **The text with a limit** says in its first line that the answer is not complete and how many of how many
    components it lists, in the line of the counts how many it found, how many it lists and how many of those refer to
    the component directly, and below the table how many it left out, with a hint to ask again with a larger limit, as
    it does for `--depth`.

## Consequences

- An answer can be held to a length a person reads, and says what it left out. A script can read the whole answer and
  filter on `viaCalls` itself.
- The JSON output gains `limit` and `beyondLimit` in every answer, and `viaCalls` in every result. Without the options,
  the text output and every other field are as before.
- The walk is as long with a limit as without one. If an answer of an org is too slow or too large to make, a limit does
  not help, and the question comes back with the numbers of the test plan.
- It changes no rule of record 0044 about which results an answer holds, and adds the limit and the mark on top.
