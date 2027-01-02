/**
 * Holds what the model of the standard objects moves in the analysis of the fixture project and of the public codebases
 * to what was read by hand (decision records 0187 and 0188, pass mark 7 of the plan of the correctness gate).
 *
 * `pnpm run corpora:model` (`packages/engine/test/corpora/model-moves.ts`) analyses a project without the model and with
 * it, and holds each reference against those at its place: a move is `tier` where only the tier moved, `target` where a
 * target or a resolution did, `new` and `gone`. In the fixture project the model moves the tiers of the 16 entries of
 * key v5 that name a field of a standard object, and adds four of a report type over the campaign history, of which
 * nothing else says which object has a column (decision record 0252): the test runs without the codebases. In the
 * codebases it moves many more, and `docs/research/gate/model-moves.tsv` holds 50 of the kinds `target` and `new`, drawn
 * with a fixed seed from the codebases at the commits the file pins, each read by hand on 13 December 2026, with its
 * verdict (`docs/research/gate/model-moves.md`).
 *
 * Without the codebases, the test checks the file: its commits are those the manifest pins, its moves are numbered, of
 * the two kinds, and each has a verdict. For each codebase that was downloaded (`pnpm run corpora:fetch`), it checks the
 * numbers of its moves, that none is `gone`, that each tier moves from `probable` to `confirmed`, that no reference the
 * analysis with the model gives to a field the model lacks moved, that a new one to such a field is `probable`, and that
 * each move of the file that was found right is still a move with the same ends, and none that was found wrong. When all
 * of them were downloaded, it checks that the file is the draw of the seed. Where later work moves the numbers or the
 * draw, read the moves that came in by hand, and change their lines in the file and in the note. CI does not download
 * the codebases.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { counted, manifest, root } from './corpora/apex-proof.ts';
import {
  drawMoves,
  fieldsOfTheModel,
  fixtureMoves,
  identityOfMove,
  type Move,
  movedALackingField,
  MOVES_SIZE,
  movesOf,
  newToALackingField,
  readMoves,
  tierChanges,
  tiersOf,
} from './corpora/model-moves.ts';

const corpora = join(root, '.corpora');
const text = readFileSync(join(root, 'docs/research/gate/model-moves.tsv'), 'utf8');
const drawn = readMoves(text);
const downloaded = manifest.filter((one) => existsSync(join(corpora, one.name)));

/** A move as the file holds it, without its number, its verdict and the note. */
const lineOf = (one: Move): string => `${identityOfMove(one)}\t${one.before}\t${one.after}`;

/**
 * The moves of each codebase by kind. The `target` moves were each read by hand: the overloads of a call that the type
 * of an object now tells apart (Nebula Logger 5, NPSP 5), the parent of a field permission, which the model leads to a
 * permission set (NPSP 3), a text of a flow definition view that the short lists took for a relationship (Nebula
 * Logger 1), a column of a report type that names a lookup field without its `Id`, which the model knows as one
 * (V4S 1, decision record 0252), and a list that holds records of an object the project does not define beside one of
 * its own (Nebula Logger 3, decision record 0257). That record also added 34 `new` ones, each read by hand: the ids and
 * the fields that the tests of NPSP and Nebula Logger write into JSON, and the objects of two triggers of EDA.
 *
 * Decision record 0259 added 99 `new` ones and 3 of the kind `target`, names in texts that a class keeps, which were read
 * by place (`docs/research/gate/model-moves.md`). The `target` ones, of NPSP, are a field of the items of a set of
 * duplicates beside that of the set. One move of PMM is `gone` since: a field that the code does not read there.
 *
 * Decision record 0261 added 15 of the kind `target`, 14 of NPSP and one of Nebula Logger, and 5 `new` ones, 4 of NPSP
 * and one of PMM, and 7 `new` ones of NPSP are no more. One `target` move of record 0259 is a `new` one now, and the
 * move of PMM that was `gone` is no more. Most of it is what the analysis without the model says of a field that every
 * object can have: the note has each group.
 *
 * Decision record 0263 added 7 of the kind `target`, of NPSP, and 6 `new` ones, 2 of EDA and 4 of Outbound Funds, and 5 of
 * the kind `target` and 4 `new` ones are no more: the same names, at the members that use a class. One of those that came
 * is in the draw.
 */
const MOVES: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'apex-recipes': { new: 148, tier: 579 },
  'coral-cloud': { new: 28, tier: 69 },
  eda: { new: 127, tier: 4675 },
  'nebula-logger': { new: 422, target: 9, tier: 806 },
  npsp: { new: 615, target: 27, tier: 12_108 },
  'outbound-funds': { new: 148, tier: 83 },
  pmm: { new: 33, tier: 225 },
  'volunteers-for-salesforce': { new: 121, target: 1, tier: 784 },
};

/**
 * The file of the move that was found wrong and is still made: the analysis does not tell the objects of one class apart
 * that the code hands on ("What stays" of decision record 0259).
 */
const STILL_WRONG = 'src/classes/Telemetry_TEST.cls';

/** The moves of every codebase, for the check of the draw. */
const population: Move[] = [];

describe('what the model of the standard objects moves', () => {
  it('is in the fixture project the tiers of 16 entries of key v5, and 4 of a report type over the campaign history', async () => {
    const { moves, issues } = await fixtureMoves();
    // The join and three columns of the report type, which leave a warning without the model.
    expect(issues).toEqual({ PATH_NOT_FOLLOWED: '13 -> 9' });
    const [added, moved] = [moves.filter((one) => one.move === 'new'), moves.filter((one) => one.move !== 'new')];
    expect(
      added.map(
        (one) => `${one.file.slice(one.file.lastIndexOf('/') + 1)}:${String(one.line)} ${one.kind} ${one.after}`,
      ),
    ).toEqual([
      'Campaigns_of_a_Contact.reportType-meta.xml:10 references CustomField:campaignmember.contactid confirmed external',
      'Campaigns_of_a_Contact.reportType-meta.xml:27 references CustomField:campaign.budgetedcost probable external',
      'Campaigns_of_a_Contact.reportType-meta.xml:32 references CustomField:campaignmember.hasresponded probable external',
      'Campaigns_of_a_Contact.reportType-meta.xml:37 references CustomField:campaign.status possible external | CustomField:campaignmember.status possible external',
    ]);
    expect(
      moved.map(
        (one) =>
          `${one.move} ${one.file.slice(one.file.lastIndexOf('/') + 1)}:${String(one.line)}:${String(one.column)} ${one.kind} ${one.before} -> ${one.after}`,
      ),
    ).toEqual(
      [
        ['AccountInvoices.cls:14:44', 'references', 'contact.accountid'],
        ['AccountInvoices.cls:34:40', 'references', 'contact.accountid'],
        ['AccountInvoices.cls:35:31', 'reads', 'contact.accountid'],
        ['AccountInvoices.cls:35:39', 'reads', 'account.name'],
        ['AccountInvoices.cls:35:61', 'reads', 'contact.lastname'],
        ['AccountInvoices.cls:38:29', 'reads', 'account.name'],
        ['AccountInvoices.cls:9:33', 'references', 'contact.accountid'],
        ['InvoiceBatch.cls:20:47', 'reads', 'contact.email'],
        ['InvoicePricingTest.cls:4:39', 'writes', 'account.name'],
        ['InvoiceServiceTest.cls:5:39', 'writes', 'account.name'],
        ['ParserTorture.cls:59:27', 'reads', 'event.whatid'],
        ['ParserTorture.cls:88:39', 'writes', 'contact.lastname'],
        ['ParserTorture.cls:89:24', 'reads', 'contact.lastname'],
        ['TaskNotifier.cls:6:25', 'writes', 'task.whatid'],
        ['TaskNotifier.cls:6:46', 'writes', 'task.ownerid'],
        ['TaskNotifier.cls:6:73', 'writes', 'task.subject'],
      ].map(
        ([place, kind, field]) =>
          `tier ${String(place)} ${String(kind)} CustomField:${String(field)} probable external -> CustomField:${String(field)} confirmed external`,
      ),
    );
  }, 60_000);

  it('was drawn in the codebases at the commits that the manifest pins, and each move drawn has a verdict', () => {
    const commits = [...text.matchAll(/^# (\S+) ([0-9a-f]{40})$/gm)].map(
      (match) => `${match[1] ?? ''} ${match[2] ?? ''}`,
    );
    expect(commits.sort()).toEqual(manifest.map((one) => `${one.name} ${one.commit}`).sort());
    expect(drawn.map((one) => one.n)).toEqual(Array.from({ length: MOVES_SIZE }, (_, at) => at + 1));
    expect(drawn.filter((one) => one.move !== 'target' && one.move !== 'new').map((one) => one.n)).toEqual([]);
    expect(drawn.filter((one) => one.verdict !== 'right' && one.verdict !== 'wrong')).toEqual([]);
    // A wrong move says why.
    expect(drawn.filter((one) => one.verdict === 'wrong' && one.note === '')).toEqual([]);
    // The first reading found none wrong. Since decision record 0259 one is, which the note names.
    expect(counted(drawn.map((one) => one.verdict))).toEqual({ right: MOVES_SIZE - 1, wrong: 1 });
    expect(drawn.filter((one) => one.verdict === 'wrong').map((one) => one.file)).toEqual([STILL_WRONG]);
  });

  const ofModel = fieldsOfTheModel();
  for (const corpus of manifest) {
    const ofCorpus = drawn.filter((one) => one.codebase === corpus.name);
    it.skipIf(!existsSync(join(corpora, corpus.name)))(
      `is in ${corpus.name} as it was counted and read`,
      async () => {
        const { moves } = await movesOf(corpus);
        // One by one: NPSP alone moves more references than a call takes arguments.
        for (const one of moves) population.push(one);
        expect(counted(moves.map((one) => one.move))).toEqual(MOVES[corpus.name]);
        const tiers = moves.filter((one) => one.move === 'tier').flatMap(tierChanges);
        expect(Object.keys(counted(tiers))).toEqual(tiers.length === 0 ? [] : ['probable -> confirmed']);
        expect(moves.filter((one) => movedALackingField(one, ofModel)).map(lineOf)).toEqual([]);
        expect(
          moves
            .filter((one) => newToALackingField(one, ofModel))
            .filter((one) => tiersOf(one.after).some((tier) => tier !== 'probable'))
            .map(lineOf),
        ).toEqual([]);
        const reported = new Set(moves.map(lineOf));
        expect(
          ofCorpus.filter((one) => one.verdict === 'right' && !reported.has(lineOf(one))).map((one) => one.n),
        ).toEqual([]);
        expect(
          ofCorpus
            .filter((one) => one.verdict === 'wrong' && one.file !== STILL_WRONG && reported.has(lineOf(one)))
            .map((one) => one.n),
        ).toEqual([]);
      },
      900_000,
    );
  }

  it.skipIf(downloaded.length < manifest.length)(
    'is drawn by the seed from what the model moves in the codebases',
    () => {
      expect(new Set(population.map((one) => one.codebase)).size).toBe(manifest.length);
      expect(drawMoves(population).map(lineOf)).toEqual(drawn.map(lineOf));
    },
    900_000,
  );
});
