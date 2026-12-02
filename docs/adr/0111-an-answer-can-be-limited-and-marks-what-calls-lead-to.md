# 0111. An impact answer can be limited, and marks what calls lead to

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

**`impact --limit <number>` lists the first results by depth and then by key, and says how many it left out. Each result
says whether its chain goes through a call (`viaCalls`), and `--no-calls` leaves such results out of the text.**

That is what the plan says. The statements below are choices of the author of this record. The maintainer can strike
any of them.

1. **The limit cuts the answer, not the walk.** The walk goes to its end, and the answer keeps the first results in the
   order it sorts them, by depth and then by key, which is the order the walk finds them in by level. So the answer can
   say exactly how many it left out (`beyondLimit`), and every chain of a listed result is whole: the nearer end of the
   reference of a result is a result of the depth before, which comes first, or for what a component refers to a member
   of a class or an element of a flow that is one. A limit does not make the walk shorter. Its time with a limit was not
   measured, and the output is smaller.
2. **The components of packages are left out first** (record
   [0076](0076-a-component-is-of-a-package-where-the-org-lists-it-as-one.md)), and the limit counts the results that are
   left. `packagesLeftOut` stays the count of components of packages, and `beyondLimit` the count of the others.
3. **A class, a flow or a constructor keeps the part it is listed with.** A class is found beside a member, a flow
   beside an element and a constructor beside an initialiser of its class, by the reference of that part, at the same
   depth (records [0066](0066-an-answer-takes-a-flow-with-its-elements.md) and
   [0098](0098-an-answer-takes-a-class-with-its-members.md)). The part sorts after it by key, so a limit can fall
   between the two. Then the answer lists the part all the same, after the others: every reference of an answer starts
   at a result of it, and the text says that a class is listed with the reference of a member listed after it. So an
   answer can hold more results than the limit, at most one more for each class, flow or constructor it lists, and the
   text says how many more. Leaving the class out instead would leave `--limit 1` with no result where the first is a
   class, as for `Invoice__c.Amount__c` of the fixture project.
4. **An answer that leaves a result out is not complete** (`complete` is false), and its first lines say so before any
   other reason. A limit that leaves nothing out changes nothing but `limit`, and the line of point 12 where the answer
   lists more than the limit. The exit code does not change: a limit is no miss, and `mayMiss` says only what could not
   be read.
5. **What the answer does not cover is said of every result the walk found**, also those it left out: the types that are
   not analysed, the warnings that bear on the answer, the components the snapshot does not hold (`notHeld`) and, for
   what a component refers to, the names without a key (`unresolved`) are those of the whole walk. `testClasses` and
   `newerVersions` are of the results it lists.
6. **The limit is taken for what a component refers to as well**, with the same rules. The plan names only what refers
   to a component. An answer of the other direction is short in the fixture project, and the option would otherwise have
   to be refused there.
7. **A result is marked where a reference of the kind `calls` on its chain does not end at the start.** The start is the
   component that was asked about, what it contains, the flow of an element that was asked about, and for an initialiser
   that was asked about the constructors of its class, or the class where it declares none. A call of the start names
   the component: the plan says that such a result "does not name the component, it calls a method that does", and a
   direct caller of a method names it. So an answer about a method marks the callers of its callers and not its callers.
8. **For what a component refers to, the mark is the mirror**: a result is marked where a call stands on its chain
   before the reference it is found by. A method the component calls is not marked, and what that method refers to is.
   Each result carries the mark in both directions, so the JSON has one shape.
9. **A call is any reference of the kind `calls`**: a call of Apex and a `new` of a class, an Apex method that a
   Lightning web component imports or an Aura component calls, the Apex action, the Apex plug-in and the subflow of a
   flow, the flows that the steps of an orchestration start, and the flow a quick action starts. Each starts code that
   the caller does not hold itself.
10. **The mark follows the one chain the answer holds.** A component is found once, on a shortest and most certain chain
    (record 0044). Where another chain of the same length leads to it without a call, the answer does not show it, and
    the mark is of the chain it shows. So the mark says that the result is reached through a call, not that only calls
    reach it, and the text and the documents say it that way.
11. **`--no-calls` changes the text only.** The JSON output holds every result with its mark, whether the option is
    given or not. The text leaves the marked results out of the table and says above it how many it left out, or that
    none is marked. A result that is shown has an unmarked nearer end, so the table never names a result it leaves out.
    The count of tests above the table is of the results the answer lists, and says how many of them the table leaves
    out. A column is shown only where a result the table shows needs it.
12. **The text with a limit** that leaves results out says in the line that says whether the answer is complete that it
    is not, and how many of how many components it found the limit leaves out, in the line that says how many it found
    how many it lists and how many of those refer to the component directly, and below the table how many it left out
    beyond the limit, that what it says it does not cover is of all it found, where it says that, and a hint to ask
    again with a larger limit, as it does for `--depth`. Where it lists more than the limit, also where it leaves
    nothing out, a line says how many more and why. The counts of tests and of what is reached through a call are of the
    results it lists.

## Consequences

- An answer can be held to a length a person reads, and says what it left out. A script can read the whole answer and
  filter on `viaCalls` itself.
- The JSON output gains `limit` and `beyondLimit` in every answer, and `viaCalls` in every result. Without the options,
  the text output and every other field are as before. The plan accepts the work "when the golden answers of Phase 3
  are unchanged without the options, but for the new field `viaCalls`": the golden answers in JSON gain `limit` and
  `beyondLimit` too, `null` and `0`, and nothing else of them changes.
- A limit is not a hard bound on the length of the answer: a class, a flow or a constructor brings the part it is listed
  with.
- The walk is as long with a limit as without one. If an answer of an org is too slow or too large to make, a limit does
  not help, and the question comes back with the numbers of the test plan.
- It changes no rule of record 0044 about which results an answer holds, and adds the limit and the mark on top.
