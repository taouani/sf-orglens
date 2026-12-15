# 0202. A class an Apex action names by its id is found by the id

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0102](0102-an-apex-action-of-a-flow-calls-its-invocable-method.md), in its decision: an action can name its
  class by the id the org lists it with

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its latest snapshot left an error `REFERENCE_MISSED` from a flow to an
Apex class. A script of the maintainer printed the lines of the flow that hold its actions. Its Apex action holds in
`actionName` no name of a class, but `01p` and twelve more letters and digits, then `NotFound`. `01p` begins the id of
every Apex class, and an id of Salesforce has 15 characters, or 18 with three that spell out the case of the others.
So the action names a class by the first 15 characters of its id, which is how Salesforce writes, as far as is known,
the class of an action that it gives no name of `[my reading]`. The author knows no document of Salesforce that names
the form.

The reader of flows read such a name as no name (`NAME_NOT_READ`, a warning), so the flow referred to no class, and an
answer about the class did not hold the flow. That misses a dependency, which the gate corrects. Whether the id the flow
holds is the one the org lists the class of the pair with is not known `[unverified]`: the script printed no id, and the
public log of a run names none.

## Decision

**An Apex action whose name is `01p` and twelve more letters or digits, then `NotFound`, calls the class the org lists
with an id that starts with those 15 characters, and its invocable method, and its parameters are the invocable
variables of that class, as record 0102 says of an action that names its class. Where the org lists no class with such
an id, and in a snapshot of a repository, the name is that of no class, and the warning `NAME_NOT_READ` says so.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The form is read exactly** (`CLASS_BY_ID` of `extraction/model.ts`): `01p`, twelve letters or digits, and
   `NotFound`, with the case as written, as an id has it. An id of 18 characters before `NotFound`, which Salesforce was
   not seen to write, stays `NAME_NOT_READ`, and so does any other name that does not start with a letter. The action
   of the type `apex` reads it, and so does the call of an Apex plugin, whose class the reader reads with the same
   code, though no plugin was seen to name its class so: such a call refers to the class alone, as before.
2. **The ids are those the org lists the classes with**, cut to their first 15 characters (`classIdsOf` of
   `api/analysis.ts`), with the name the snapshot holds each class under. The analysis of a snapshot hands them to the
   model of objects (`classIds`), and the model gives such a name of a class as the class of that id
   (`component('ApexClass', ...)`), so that the call of the class, the call of its invocable method, the parameters and
   the results follow as for a name. Two classes listed with the same 15 characters, which no org lists, name neither.
3. **The reference keeps the tier of an action**, `confirmed`: an id names one class, as a name does. It keeps the name
   as written (`toNameRaw`).
4. **Without the id the name is that of no class**: the action refers to nothing, and its parameters name nothing.
   The warning `NAME_NOT_READ` says that the name names a class by its id and that the snapshot lists no class with
   that id, so that an answer about what refers to a component counts it, as any such warning (`engines/warnings.ts`).
   An `unresolved` reference would show only in an answer about what the flow refers to. Before, the name gave the
   warning `NAME_NOT_READ` too, as a text not read as a name, and no reference.

## Consequences

- The pair of the maintainer's org is found where the id the flow holds is that of the class of the pair `[my reading]`.
  Its next snapshot will show it. Where the id is that of another class, the flow refers to that class, and the pair
  stays an error.
- `extraction-flow-actions.test.ts` holds an action named by the id of a class written for the test, with its
  parameters and the results the flow stores, a call of a plugin so, an action by an id the org does not list, one by
  the same id in another case, one by an id of 18 characters, and the same flow without the ids.
  `analysis-cross-check-files.test.ts` holds the ids the analysis hands on, and `org-cross-check.test.ts` a flow of the
  project that the mock org hands out with the name of its class so, which the cross-check agrees with, and is missed,
  with the warning, where the org lists the class with another id.
- The fixture project, key v5, the golden files and the mock org as the other tests use it do not move. No file of the
  public codebases holds an action of this form, and no count of them moves.
- Not done: no other component that names a class, such as an Aura component or a Visualforce page, is read in this
  form, since none was seen to name one so.
