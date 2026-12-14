# 0188. What the model of the standard objects moves is read, and the samples keep their draws

- Status: Accepted
- Date: 2026-12-13
- Decisions: none (part C of work package 9 of the plan of the correctness gate, which the maintainer approved on 13
  December 2026, with the choices the author made in building it, which the maintainer can strike)
- Changes: [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md), point 5 and the consequences on the tests
  of the public codebases; and the bullet "Tests and counts" of work package 9 of the
  [plan of the correctness gate](../plans/correctness-gate.md), as below

## Context

Record 0187 shipped the model of the standard objects, and left the tests of the public codebases analysing without
it. Part C of work package 9 analyses them with it, as `orglens snapshot` analyses a repository, and reads what moved:
pass mark 7 of the plan asks that no reference to a field the model lacks moves, and that each reference whose target
changes, or that is new, is listed and read, in the fixture project all of them and in the codebases a sample of 50
drawn with a fixed seed, with none wrong.

The plan also said how the two samples read by hand stay as they are: their identity of a reference would leave the
tier out, so that the draws and the 30 references for the second reader stay. That does not hold. The sample of Phase 3
shuffles the whole population, in the order of the identities, with a generator of the seed, and takes the first
references of each kind, tier and reader: a reference the model adds moves every reference after it in the shuffle.
The sample of the gate ranks each reference by a hash of the seed and its identity, so an added reference can rank
before one of the sample and take its place, and an identity without the tier changes the rank of every reference,
which draws another sample. The model adds 1,489 references to the codebases.

## Decision

**The samples keep their draws, held against the analysis as they were drawn, and are read with the model by place.
What the model moves is listed by a tool, and read: all of it in the fixture project, all changed targets and a draw of
50 in the codebases.**

The statements below are choices of the author of this record, made in building the plan. The maintainer can strike
any of them.

1. **The samples.** The file of each sample keeps each reference as it was drawn, with its tier. Each draw is held
   against the analysis without the model (`analysed(corpus, AS_DRAWN)` of `apex-proof.ts`), and so are the commands
   of `pnpm run corpora:proof` and `pnpm run corpora:gate`, so that they print what the notes of the samples record.
   Each sample is then checked against the analysis with the model: each reference of it found right must be reported
   at its place, with its ends, kind, reader and way (`placeOf`), with its resolution, for the gate with its kinds, and
   with the tier `TIERS_WITH_THE_MODEL` of its test gives it where the model moved it, or the tier of the file
   otherwise.
   The model moves 20 of the 400 references of Phase 3 and 39 of the 300 of the gate, each from `probable` to
   `confirmed`, and nothing else of them. Of the 30 references for the second reader it moves numbers 5, 19, 151, 154
   and 250. The notes of the two samples give the tier of each with the model.
2. **What moved.** `pnpm run corpora:model` (`packages/engine/test/corpora/model-moves.ts`) analyses a project without
   the model and with it, and holds each reference against those of the other analysis at the same place, from the same
   component, of the same kind, reader and way, with the same name as written: `tier` where only the tier moved,
   `target` where a target or a resolution did, `new` and `gone`. In the fixture project the model moves the tiers of
   the 16 entries of key v5 on standard objects, from `probable` to `confirmed`, and nothing else
   (`extraction-corpora-model-moves.test.ts` holds them without the codebases). In the eight codebases it moves 19,329
   tiers, all from `probable` to `confirmed`, changes 14 targets, adds 1,489 references at places that had none and
   leaves no place without one, all of Apex: no other reader moves, and the digests of the formulas and flows of the codebases stay. The 14 were read one by
   one. 50 of the 1,503 of the kinds `target` and `new`, drawn with the seed 6 by the rank of a hash of the seed and the
   move, as the sample of the gate is drawn, are in `docs/research/gate/model-moves.tsv`, each read right. The test
   holds the numbers of each codebase, the draw and the verdicts where the codebases were downloaded.
3. **What "a field the model lacks" means for the pass mark.** No reference that the analysis with the model gives to a
   field the model lacks moved, and each new one to such a field is `probable`. Four references moved from a field the
   model lacks to one it holds, each wrong before: the short lists took `Parent` of a field permission for the field
   permission itself, which the model leads to a permission set (NPSP 3), and took `LastModifiedBy` of a flow definition
   view for a relationship (Nebula Logger 1, point 4).
4. **A name the model holds as a field, and not as a relationship, of an object is no relationship there,** whatever
   the short lists say. `LastModifiedBy` of a `FlowDefinitionView` is a text, which the short lists, and the code before
   this record, read as the lookup `LastModifiedById` of a user, a field the object does not have. This changes the last
   sentence of point 5 of record 0187: the model takes a relationship of the short lists away only there. No org adds a
   relationship of a name without a suffix to a standard object, so it denies nothing an org has `[my reading]`. The
   reading of the draw found the case.

## Consequences

- Plan of the correctness gate, work package 9: the samples are not drawn again and their identity keeps the tier. The
  draws, the verdicts and the 30 references stay as they were read. The plan says that part C is built but for the runs
  of "Live org".
- `extraction-corpora.test.ts` analyses with the model, and its counts moved with it: `field`, `soql`, `new`, `type`,
  `token` and `text` grew where they moved, `PATH_NOT_FOLLOWED` fell by 157, and `call` by 10, as the types of the
  objects now tell overloads apart. The check that no reference of Apex at `confirmed` names a field no file defines
  names a field that neither a file nor the model defines. The two tests of the samples and the test of the moves
  analyse each codebase twice, so the tests of the codebases take about a minute longer where they are downloaded
  `[run]`. CI does not download them.
- The model lacks some standard fields that orgs have. Two the tool of record 0186 left out, as each can lead to an
  object whose name holds `__`: `FirstPublishLocationId` of a content version and `LinkedEntityId` of a link of a
  content document, both read new as `probable`. Others the scratch org did not describe: of an account
  `AccountNumber`, `Site`, `Rating`, `Sic`, `TickerSymbol` and `Ownership`, and of an opportunity `ExpectedRevenue` and
  `TotalOpportunityQuantity`, besides fields of features the definition does not turn on
  (`docs/research/gate/model-moves.md`). Why is `[unverified]`; the field-level security of the user of the scratch
  org is the author's guess. A reference to one stays `probable`, as before, such as number 225 of the sample of
  the gate, a token of `Account.AccountNumber`. A later run of the step "standard" can take them in where its tool or
  its definition makes them visible; that is not part of this record.
- Not done here: the runs `read` and `codebases` of "Live org" with the model, which the maintainer starts, and which
  pass mark 7 asks to miss nothing more than before.
