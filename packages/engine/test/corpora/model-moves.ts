/**
 * What the model of the standard objects moves in the analysis of the fixture project and of the public codebases
 * (decision record 0187, work package 9 of the plan of the correctness gate): each is analysed without the model and with
 * it, and each reference is held against those at its place, from the same component, of the same kind, reader and way,
 * with the same name as written.
 *
 * - `tier`: the same targets, at another tier.
 * - `target`: other targets, or another resolution.
 * - `new`: a reference only the analysis with the model reports.
 * - `gone`: a reference only the analysis without the model reports.
 *
 *   pnpm run corpora:model counts [codebase...]
 *       the moves of each codebase by kind, reader and tier, those of a reference that was there before to a field the
 *       model lacks, which must be none, the new ones to such a field with their tiers, and the issues whose number moved
 *   pnpm run corpora:model fixture
 *       every move of the fixture project, one per line
 *   pnpm run corpora:model draw <file>
 *       writes the 50 moves of the kinds `target` and `new` of the codebases that the seed draws (`drawMoves`), for
 *       reading by hand, without verdicts
 *   pnpm run corpora:model show <file>
 *       prints each of them with the lines of code around it
 *
 * The codebases are not part of this repository (`pnpm run corpora:fetch`). What `show` prints holds their text and is
 * not kept. The draw is kept, with the verdicts, in `docs/research/gate/model-moves.tsv`: it holds paths, places, the keys
 * of components and the commit of each codebase, and no code of them.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { shippedStandardModel, standardObjectsFor } from '../../src/api/standard-model.ts';
import { buildKey } from '../../src/core/keys.ts';
import type { Reference } from '../../src/core/references.ts';
import { analyseSource, type SourceAnalysis } from '../../src/extraction/analyse.ts';
import { loadApexReader } from '../../src/extraction/apex-reader.ts';
import { readFolders } from '../../src/sources/folder.ts';
import { resolveComponents } from '../../src/sources/resolve.ts';
import { analysed, corporaOf, counted, root, viaOf, type Corpus } from './apex-proof.ts';

/** The seed of the draw of the references that moved. */
export const MOVES_SEED = 6;
/** How many of them are read by hand. */
export const MOVES_SIZE = 50;

export type MoveKind = 'tier' | 'target' | 'new' | 'gone';

/** A reference that the model moved, as the file of the draw holds it. */
export interface Move {
  readonly codebase: string;
  readonly move: MoveKind;
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly from: string;
  readonly kind: string;
  readonly origin: string;
  readonly via: string;
  readonly name: string;
  /** Without the model: `to tier resolution`, or empty for a reference that is new. */
  readonly before: string;
  /** With the model: `to tier resolution`, or empty for a reference that is gone. */
  readonly after: string;
}

/** Where a reference stands and what it is, but for its target, its tier and its resolution. */
const placeOf = (one: Reference): string =>
  [
    one.location?.file ?? '',
    one.location?.line ?? 0,
    one.location?.column ?? 0,
    one.from,
    one.kind,
    one.origin,
    viaOf(one),
    one.toNameRaw,
  ].join('\t');

/** The target of a reference, its tier and its resolution. */
const endOf = (one: Reference): string => `${one.to ?? `"${one.toNameRaw}"`} ${one.confidence} ${one.resolution}`;

const referencesOf = (analysis: SourceAnalysis): Reference[] => analysis.components.flatMap((one) => one.references);

/** Groups the ends of references by their place, each list sorted. */
function byPlace(references: readonly Reference[]): Map<string, { one: Reference; ends: string[] }> {
  const places = new Map<string, { one: Reference; ends: string[] }>();
  for (const one of references) {
    const place = placeOf(one);
    const held = places.get(place);
    if (held === undefined) places.set(place, { one, ends: [endOf(one)] });
    else held.ends.push(endOf(one));
  }
  for (const held of places.values()) held.ends.sort();
  return places;
}

/** The moves between the analysis of a project without the model and the one with it, in the order of their place. */
export function movesBetween(
  codebase: string,
  without: SourceAnalysis,
  withModel: SourceAnalysis,
): { moves: Move[]; issues: Record<string, string> } {
  const before = byPlace(referencesOf(without));
  const after = byPlace(referencesOf(withModel));
  const moves: Move[] = [];
  const moveOf = (move: MoveKind, one: Reference, was: string, is: string): Move => ({
    codebase,
    move,
    file: one.location?.file ?? '',
    line: one.location?.line ?? 0,
    column: one.location?.column ?? 0,
    from: one.from,
    kind: one.kind,
    origin: one.origin,
    via: viaOf(one),
    name: one.toNameRaw,
    before: was,
    after: is,
  });
  // The targets and resolutions of a list of ends, without their tiers.
  const targets = (ends: readonly string[]): string =>
    ends
      .map((end) =>
        end
          .split(' ')
          .filter((_, at) => at !== 1)
          .join(' '),
      )
      .join(' | ');
  for (const place of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const was = before.get(place);
    const is = after.get(place);
    if (was !== undefined && is !== undefined) {
      const wasEnds = was.ends.join(' | ');
      const isEnds = is.ends.join(' | ');
      if (wasEnds === isEnds) continue;
      moves.push(moveOf(targets(was.ends) === targets(is.ends) ? 'tier' : 'target', is.one, wasEnds, isEnds));
    } else if (is !== undefined) moves.push(moveOf('new', is.one, '', is.ends.join(' | ')));
    else if (was !== undefined) moves.push(moveOf('gone', was.one, was.ends.join(' | '), ''));
  }
  const issuesOf = (of: SourceAnalysis): Record<string, number> => counted(of.issues.map((issue) => issue.code));
  const issueCounts = { without: issuesOf(without), with: issuesOf(withModel) };
  const codes = [...new Set([...Object.keys(issueCounts.without), ...Object.keys(issueCounts.with)])].sort();
  const issues: Record<string, string> = {};
  for (const code of codes) {
    const was = issueCounts.without[code] ?? 0;
    const is = issueCounts.with[code] ?? 0;
    if (was !== is) issues[code] = `${String(was)} -> ${String(is)}`;
  }
  return { moves, issues };
}

/** The moves of a codebase that was downloaded, from the package folders the manifest names. */
export async function movesOf(corpus: Corpus): Promise<{ moves: Move[]; issues: Record<string, string> }> {
  const without = await analysed(corpus, { model: false });
  const withModel = await analysed(corpus);
  return movesBetween(corpus.name, without.analysis, withModel.analysis);
}

/** The moves of the fixture project, from its package folder, as a snapshot of it analyses it. */
export async function fixtureMoves(): Promise<{ moves: Move[]; issues: Record<string, string> }> {
  const paths = ['force-app'];
  const { tree } = readFolders(join(root, 'fixtures/billing-sfdx'), paths);
  const listed = (await resolveComponents(tree, paths)).components;
  const apex = await loadApexReader();
  const standard = standardObjectsFor(shippedStandardModel(), undefined);
  return movesBetween(
    'billing-sfdx',
    analyseSource(tree, listed, { apex }),
    analyseSource(tree, listed, { apex, standard }),
  );
}

/**
 * The keys of the fields the model of the standard objects holds, of the objects an analysis of a repository is given
 * (`standardObjectsFor`): not those of `AggregateResult` and `Name`.
 */
export const fieldsOfTheModel = (): Set<string> =>
  new Set(
    standardObjectsFor(shippedStandardModel(), undefined).flatMap((object) =>
      object.fields.map((field) => buildKey({ type: 'CustomField', fullName: `${object.name}.${field.name}` })),
    ),
  );

/** The identity of a move, which its rank in the draw hashes. */
export const identityOfMove = (one: Move): string =>
  [one.codebase, one.move, one.file, one.line, one.column, one.from, one.kind, one.origin, one.via, one.name].join(
    '\t',
  );

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Draws the references that are read by hand: of the moves of the kinds `target` and `new`, those whose SHA-256 of the
 * seed and their identity is the lowest, in the order of their identity.
 */
export function drawMoves(moves: readonly Move[]): Move[] {
  const rank = (one: Move): string =>
    createHash('sha256')
      .update(`${String(MOVES_SEED)}\t${identityOfMove(one)}`)
      .digest('hex');
  return moves
    .filter((one) => one.move === 'target' || one.move === 'new')
    .map((one) => ({ one, rank: rank(one) }))
    .sort((a, b) => compare(a.rank, b.rank) || compare(identityOfMove(a.one), identityOfMove(b.one)))
    .slice(0, MOVES_SIZE)
    .map(({ one }) => one)
    .sort((a, b) => compare(identityOfMove(a), identityOfMove(b)));
}

export const MOVE_COLUMNS = [
  'n',
  'codebase',
  'move',
  'file',
  'line',
  'column',
  'from',
  'kind',
  'origin',
  'via',
  'name',
  'before',
  'after',
  'verdict',
  'note',
] as const;

/** The lines of a file of the draw, after its header, as records. */
export function readMoves(
  text: string,
): (Move & { readonly n: number; readonly verdict: string; readonly note: string })[] {
  return text
    .split('\n')
    .filter((line) => line !== '' && !line.startsWith('#') && !line.startsWith('n\t'))
    .map((line) => {
      const cells = line.split('\t');
      const cell = (name: (typeof MOVE_COLUMNS)[number]): string => cells[MOVE_COLUMNS.indexOf(name)] ?? '';
      return {
        n: Number(cell('n')),
        codebase: cell('codebase'),
        move: cell('move') as MoveKind,
        file: cell('file'),
        line: Number(cell('line')),
        column: Number(cell('column')),
        from: cell('from'),
        kind: cell('kind'),
        origin: cell('origin'),
        via: cell('via'),
        name: cell('name'),
        before: cell('before'),
        after: cell('after'),
        verdict: cell('verdict'),
        note: cell('note'),
      };
    });
}

/** The fields a list of ends names, `to tier resolution` each, by their keys. */
const fieldsOf = (ends: string): string[] =>
  ends
    .split(' | ')
    .map((end) => end.split(' ')[0] ?? '')
    .filter((to) => to.startsWith('CustomField:'));

/** The tier of each end of a list of ends. */
export const tiersOf = (ends: string): string[] => ends.split(' | ').map((end) => end.split(' ')[1] ?? '');

/**
 * How the tier of each end of a move moved where it did, `probable -> confirmed`. The ends of a move of the kind `tier`
 * have the same targets in the same order.
 */
export function tierChanges(one: Move): string[] {
  const was = tiersOf(one.before);
  return tiersOf(one.after).flatMap((tier, at) => (was[at] === tier ? [] : [`${was[at] ?? ''} -> ${tier}`]));
}

/**
 * Whether a move is of a reference that was there before and that the analysis with the model gives to a field the
 * model lacks: the pass mark of work package 9 says that none moves, since the model says nothing of a field it lacks.
 * A reference that moves from such a field to one the model holds, because the model says where a relationship leads or
 * that a name is a field, is not of them, and a reference that is new is not either: the model can make an object known
 * whose fields it lacks, and such a field stays `probable` (`newToALackingField`).
 */
export function movedALackingField(one: Move, ofModel: ReadonlySet<string>): boolean {
  if (one.move === 'new') return false;
  // A field that the reference names with and without the model has not moved, where another one joins it.
  const before = new Set(one.move === 'target' ? fieldsOf(one.before) : []);
  return fieldsOf(one.move === 'gone' ? one.before : one.after).some((to) => !ofModel.has(to) && !before.has(to));
}

/** Whether a move is a new reference to a field the model lacks, at one of its ends. */
export function newToALackingField(one: Move, ofModel: ReadonlySet<string>): boolean {
  return one.move === 'new' && fieldsOf(one.after).some((to) => !ofModel.has(to));
}

/** What `counts` and `fixture` print of the moves of one project. */
function summary(codebase: string, moves: readonly Move[], issues: Record<string, string>): string {
  const ofModel = fieldsOfTheModel();
  return JSON.stringify({
    codebase,
    moves: counted(moves.map((one) => one.move)),
    byOrigin: counted(moves.map((one) => `${one.move} ${one.origin}`)),
    tiers: counted(moves.filter((one) => one.move === 'tier').flatMap(tierChanges)),
    movedALackingField: moves.filter((one) => movedALackingField(one, ofModel)).length,
    newToALackingField: counted(
      moves.filter((one) => newToALackingField(one, ofModel)).flatMap((one) => tiersOf(one.after)),
    ),
    issues,
  });
}

async function counts(names: readonly string[]): Promise<void> {
  for (const corpus of corporaOf(names)) {
    const { moves, issues } = await movesOf(corpus);
    console.log(summary(corpus.name, moves, issues));
  }
}

async function fixture(): Promise<void> {
  const { moves, issues } = await fixtureMoves();
  console.log(summary('billing-sfdx', moves, issues));
  for (const one of moves) {
    console.log(
      [one.move, `${one.file}:${String(one.line)}:${String(one.column)}`, one.from, one.kind, one.via, `[${one.name}]`]
        .concat([one.before || '-', '->', one.after || '-'])
        .join(' '),
    );
  }
}

async function draw(out: string): Promise<void> {
  const all: Move[] = [];
  for (const corpus of corporaOf([])) all.push(...(await movesOf(corpus)).moves);
  const drawn = drawMoves(all);
  const among = all.filter((one) => one.move === 'target' || one.move === 'new').length;
  const head = [
    `# The references that the model of the standard objects moves in the codebases, drawn with the seed ${String(MOVES_SEED)}`,
    `# from the ${String(among)} of the kinds target and new at these commits (packages/engine/test/corpora/model-moves.ts).`,
    '# The verdict is written by hand.',
    ...corporaOf([]).map((one) => `# ${one.name} ${one.commit}`),
  ];
  const lines = drawn.map((one, at) =>
    [at + 1, ...MOVE_COLUMNS.slice(1, -2).map((column) => String(one[column as keyof Move])), '', ''].join('\t'),
  );
  writeFileSync(out, [...head, MOVE_COLUMNS.join('\t'), ...lines, ''].join('\n'));
  console.log(JSON.stringify({ moves: counted(all.map((one) => one.move)), drawn: drawn.length }));
}

function show(file: string): void {
  for (const one of readMoves(readFileSync(file, 'utf8'))) {
    const source = readFileSync(join(root, '.corpora', one.codebase, one.file), 'utf8').split('\n');
    const from = Math.max(0, one.line - 3);
    console.log(
      `\n#${String(one.n)} ${one.codebase} ${one.move} ${one.file}:${String(one.line)}:${String(one.column)}`,
    );
    console.log(`  ${one.from} ${one.kind} ${one.origin} ${one.via} [${one.name}]`);
    console.log(`  before: ${one.before || '-'}`);
    console.log(`  after:  ${one.after || '-'}`);
    for (let at = from; at < Math.min(source.length, one.line + 2); at++) {
      console.log(`  ${at + 1 === one.line ? '>' : ' '} ${String(at + 1).padStart(5)} ${source[at] ?? ''}`);
    }
  }
}

if (import.meta.main) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'counts') await counts(rest);
  else if (command === 'fixture') await fixture();
  else if (command === 'draw' && rest[0] !== undefined) await draw(rest[0]);
  else if (command === 'show' && rest[0] !== undefined) show(rest[0]);
  else {
    console.error('usage: pnpm run corpora:model counts|fixture|draw|show ...');
    process.exitCode = 2;
  }
}
