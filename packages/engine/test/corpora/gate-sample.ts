/**
 * The sample of the second half of the correctness gate on the public codebases of `fixtures/corpora.toml` (work
 * package 4 of `docs/plans/correctness-gate.md`, decision records 0035 and 0148). Each codebase is analysed with every
 * reader, from the package folders the manifest names, as `apex-proof.ts` analyses it: without the model of the standard
 * objects (`AS_DRAWN`), as the sample was drawn, so that what the commands print is what its note records. The test of
 * the sample holds it with the model too (decision record 0188).
 *
 *   pnpm run corpora:gate counts [name ...]
 *       the references of each of the seven kinds of the sample, by codebase, tier and reader
 *   pnpm run corpora:gate draw <file>
 *       draws the sample with the seed of `SEED` and writes it to the file, without verdicts
 *   pnpm run corpora:gate show <file> [first] [last]
 *       prints each reference of the sample with its lines of source, for a check by hand
 *   pnpm run corpora:gate second <file>
 *       the numbers of the references of the sample that the second reader reads, drawn from it with the seed of
 *       `SECOND_SEED`
 *
 * The codebases are not part of this repository (`pnpm run corpora:fetch`). What `show` prints holds the text of the
 * codebases and is not kept. The sample is kept, with the verdicts, in `docs/research/gate/reference-sample.tsv`: it
 * holds paths, places, the keys of components and the commit of each codebase, and no code of them.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseKey } from '../../src/core/keys.ts';
import type { Reference } from '../../src/core/references.ts';
import {
  analysed,
  type Analysed,
  AS_DRAWN,
  COLUMNS,
  corporaOf,
  counted,
  type Drawn,
  drawnOf,
  identityOf,
  isAddedSince,
  manifest,
  root,
  show,
  viaOf,
} from './apex-proof.ts';

/** The seed of the sample. Changing it draws another sample, which has to be checked again by hand. */
const SEED = 4;
/** The seed that draws the references the second reader reads from the sample. */
const SECOND_SEED = 5;
/** How many references the sample holds, and how many of them the second reader reads. */
export const SIZE = 300;
export const SECOND = 30;

/**
 * The seven kinds of the sample: the four of record 0035, for which Salesforce confirms nothing, and the three it leaves
 * out. A reference can be of several kinds, such as a standard field named in a text.
 */
export const GATE_KINDS = [
  'standard-field',
  'name-in-text',
  'lookup',
  'roll-up-summary',
  'inactive-rule',
  'lookup-filter',
  'field-token',
] as const;
export type GateKind = (typeof GATE_KINDS)[number];

/** The name of a field without its object, from its key or, where it has none, from its name as written. */
function fieldNameOf(one: Reference): string {
  if (one.to !== null) {
    const { name } = parseKey(one.to);
    return name.slice(name.indexOf('.') + 1);
  }
  const raw = one.toNameRaw;
  return raw.slice(raw.lastIndexOf('.') + 1);
}

/** A field whose name has no suffix of a custom name, such as `Name`, `OwnerId` or `ReportsTo`. */
const isStandardField = (one: Reference): boolean =>
  one.toType === 'CustomField' && !/__[a-z]+$/i.test(fieldNameOf(one));

/**
 * The kinds of the sample a reference is of. `fields` holds the attributes of the fields of the codebase by key, and
 * `rules` those of its validation rules.
 */
export function kindsOf(
  one: Reference,
  fields: ReadonlyMap<string, Readonly<Record<string, unknown>> | null>,
  rules: ReadonlyMap<string, Readonly<Record<string, unknown>> | null>,
): GateKind[] {
  const via = viaOf(one);
  const ofField = fields.get(one.from);
  const summary = ofField?.['type'] === 'Summary';
  const kinds: GateKind[] = [];
  if (isStandardField(one)) kinds.push('standard-field');
  if (via === 'text') kinds.push('name-in-text');
  if (via === 'lookup') kinds.push('lookup');
  if (fields.has(one.from) && summary) kinds.push('roll-up-summary');
  if (rules.get(one.from)?.['active'] === false) kinds.push('inactive-rule');
  if (fields.has(one.from) && !summary && via === 'filter') kinds.push('lookup-filter');
  if (via === 'token' && one.toType === 'CustomField') kinds.push('field-token');
  return kinds;
}

/** A reference of the sample with the kinds it is of. */
export interface OfKinds {
  readonly drawn: Drawn;
  readonly kinds: readonly GateKind[];
}

/** Each reference of the analysis of a codebase with the kinds of the sample it is of, none for most. */
function withKinds(of: Analysed): { one: Reference; kinds: GateKind[] }[] {
  const attrsOf = (prefix: string): Map<string, Readonly<Record<string, unknown>> | null> =>
    new Map(of.analysis.components.filter((one) => one.key.startsWith(prefix)).map((one) => [one.key, one.attrs]));
  const fields = attrsOf('CustomField:');
  const rules = attrsOf('ValidationRule:');
  return of.analysis.components
    .flatMap((component) => component.references)
    .map((one) => ({ one, kinds: kindsOf(one, fields, rules) }));
}

/**
 * The references of a codebase that are of at least one kind of the sample, without those that decision records from 0257
 * on added (`isAddedSince`), of which each record says what was read.
 */
export const ofTheGate = (of: Analysed): OfKinds[] =>
  withKinds(of)
    .filter(({ kinds }) => kinds.length > 0)
    .map(({ one, kinds }) => ({ drawn: drawnOf(of.corpus.name, one), kinds }))
    .filter(({ drawn }) => !isAddedSince(drawn));

/** The references of the analysis of a codebase that are of a kind of the sample, for `show`. */
const referencesOf = (of: Analysed): Reference[] =>
  withKinds(of)
    .filter(({ kinds }) => kinds.length > 0)
    .map(({ one }) => one);

/** Orders texts by their code units, as on every machine. */
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The place of a reference in the order of a draw: the SHA-256 of the seed and its identity. A reference keeps its place
 * when the analysis adds or drops others, so that a later version of the analysis draws the same sample but for the
 * references it adds or drops, which can be read again one by one.
 */
const rankOf = (seed: number, identity: string): string =>
  createHash('sha256')
    .update(`${String(seed)}\t${identity}`)
    .digest('hex');

/**
 * Draws the sample. The references are put in the order of their rank with the seed (`rankOf`). Then, until the sample
 * holds `SIZE` or no reference is left, the kind that holds the fewest references of the sample, and of those the one
 * with the fewest references of its kind, then by name, takes the first reference in that order that is of it and not
 * yet taken. A reference counts for every kind it is of. A reference that stands twice at one place with the same
 * target is drawn once.
 */
export function drawSample(population: readonly OfKinds[]): OfKinds[] {
  const ranked = [...new Map(population.map((one) => [identityOf(one.drawn), one])).values()]
    .map((one) => ({ one, rank: rankOf(SEED, identityOf(one.drawn)) }))
    .sort((a, b) => compare(a.rank, b.rank) || compare(identityOf(a.one.drawn), identityOf(b.one.drawn)))
    .map(({ one }) => one);
  const members = new Map<GateKind, OfKinds[]>(GATE_KINDS.map((kind) => [kind, []]));
  for (const one of ranked) for (const kind of one.kinds) members.get(kind)?.push(one);
  const held = new Map<GateKind, number>(GATE_KINDS.map((kind) => [kind, 0]));
  const next = new Map<GateKind, number>(GATE_KINDS.map((kind) => [kind, 0]));
  const taken = new Set<OfKinds>();
  while (taken.size < SIZE) {
    const open = GATE_KINDS.filter((kind) => {
      const list = members.get(kind) ?? [];
      let at = next.get(kind) ?? 0;
      for (let one = list[at]; one !== undefined && taken.has(one); one = list[at]) at++;
      next.set(kind, at);
      return at < list.length;
    });
    const kind = open.sort(
      (a, b) =>
        (held.get(a) ?? 0) - (held.get(b) ?? 0) ||
        (members.get(a)?.length ?? 0) - (members.get(b)?.length ?? 0) ||
        compare(a, b),
    )[0];
    if (kind === undefined) break;
    const one = members.get(kind)?.[next.get(kind) ?? 0];
    if (one === undefined) break;
    taken.add(one);
    for (const of of one.kinds) held.set(of, (held.get(of) ?? 0) + 1);
  }
  // In the order of their identity, so that the references of one file stand together.
  return ranked.filter((one) => taken.has(one)).sort((a, b) => compare(identityOf(a.drawn), identityOf(b.drawn)));
}

/**
 * The numbers of the references of the sample that the second reader reads, in order: the first `SECOND` in the order
 * of their rank with the seed of `SECOND_SEED`. `identities` holds the identity of each reference of the sample, by its
 * number less one.
 */
export function secondReading(identities: readonly string[]): number[] {
  return identities
    .map((identity, at) => ({ n: at + 1, rank: rankOf(SECOND_SEED, identity) }))
    .sort((a, b) => compare(a.rank, b.rank) || a.n - b.n)
    .slice(0, SECOND)
    .map(({ n }) => n)
    .sort((a, b) => a - b);
}

/** The columns of the file of the sample: those of the sample of Phase 3, with the kinds of the gate before the verdict. */
const GATE_COLUMNS = [...COLUMNS.slice(0, -2), 'kinds', ...COLUMNS.slice(-2)] as const;

/** A reference of the file of the sample, with its number, its kinds, its verdict and the note on it. */
export interface SampleRow extends Drawn {
  readonly n: number;
  readonly kinds: readonly string[];
  readonly verdict: string;
  readonly note: string;
}

/** Reads the file of the sample: every line that is no comment and no head of the columns is a reference. */
export function readGateSample(text: string): SampleRow[] {
  return text
    .split('\n')
    .filter((line) => line !== '' && !line.startsWith('#') && !line.startsWith('n\t'))
    .map((line) => {
      const cells = line.split('\t');
      const cell = (name: (typeof GATE_COLUMNS)[number]): string => cells[GATE_COLUMNS.indexOf(name)] ?? '';
      return {
        n: Number(cell('n')),
        codebase: cell('codebase'),
        file: cell('file'),
        line: Number(cell('line')),
        column: Number(cell('column')),
        from: cell('from'),
        kind: cell('kind'),
        to: cell('to'),
        toType: cell('toType'),
        tier: cell('tier'),
        resolution: cell('resolution'),
        origin: cell('origin'),
        via: cell('via'),
        kinds: cell('kinds').split(','),
        verdict: cell('verdict'),
        note: cell('note'),
      };
    });
}

async function counts(names: readonly string[]): Promise<void> {
  for (const corpus of corporaOf(names)) {
    const found = ofTheGate(await analysed(corpus, AS_DRAWN));
    const byKind: Record<string, Record<string, number>> = {};
    for (const kind of GATE_KINDS) {
      const of = found.filter((one) => one.kinds.includes(kind)).map((one) => one.drawn);
      byKind[kind] = {
        all: of.length,
        ...counted(of.map((one) => one.tier)),
        ...counted(of.map((one) => one.origin)),
      };
    }
    console.log(JSON.stringify({ name: corpus.name, references: found.length, byKind }));
  }
}

async function draw(out: string): Promise<void> {
  const population: OfKinds[] = [];
  const commits: string[] = [];
  for (const corpus of manifest) {
    if (!existsSync(join(root, '.corpora', corpus.name))) throw new Error(`${corpus.name} is not downloaded.`);
    for (const one of ofTheGate(await analysed(corpus, AS_DRAWN))) population.push(one);
    commits.push(`# ${corpus.name} ${corpus.commit}`);
  }
  const sample = drawSample(population);
  const header = [
    `# The sample of the correctness gate, drawn with the seed ${String(SEED)} from ${String(population.length)} references of seven kinds`,
    '# of the codebases at these commits (packages/engine/test/corpora/gate-sample.ts). The verdict is written by hand.',
    ...commits,
    GATE_COLUMNS.join('\t'),
  ];
  const rows = sample.map(({ drawn: one, kinds }, index) =>
    [
      index + 1,
      one.codebase,
      one.file,
      one.line,
      one.column,
      one.from,
      one.kind,
      one.to,
      one.toType,
      one.tier,
      one.resolution,
      one.origin,
      one.via,
      kinds.join(','),
      '',
      '',
    ].join('\t'),
  );
  writeFileSync(out, `${[...header, ...rows].join('\n')}\n`);
  console.error(
    JSON.stringify({
      population: population.length,
      kinds: Object.fromEntries(
        GATE_KINDS.map((kind) => [
          kind,
          {
            population: population.filter((one) => one.kinds.includes(kind)).length,
            sample: sample.filter((one) => one.kinds.includes(kind)).length,
          },
        ]),
      ),
      tier: counted(sample.map((one) => one.drawn.tier)),
      origin: counted(sample.map((one) => one.drawn.origin)),
      codebase: counted(sample.map((one) => one.drawn.codebase)),
    }),
  );
}

if (import.meta.main) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'counts') await counts(rest);
  else if (command === 'draw' && rest[0] !== undefined) await draw(rest[0]);
  else if (command === 'show' && rest[0] !== undefined)
    await show(
      readGateSample(readFileSync(rest[0], 'utf8')),
      Number(rest[1] ?? 1),
      Number(rest[2] ?? Infinity),
      referencesOf,
    );
  else if (command === 'second' && rest[0] !== undefined)
    console.log(secondReading(readGateSample(readFileSync(rest[0], 'utf8')).map(identityOf)).join(' '));
  else {
    console.error('usage: pnpm run corpora:gate counts|draw|show|second ...');
    process.exitCode = 2;
  }
}
