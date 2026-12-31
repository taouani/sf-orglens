/**
 * The proof of Phase 3 on the public codebases of `fixtures/corpora.toml` (work package 9 of the Phase 3 plan). Each
 * codebase is analysed with the reader of Apex, from the package folders the manifest names, as the test of the
 * codebases analyses it.
 *
 *   pnpm run corpora:proof counts [name ...]
 *       the classes and triggers, the lines of Apex, the time of the analysis and the references of Phase 3 by their
 *       kind and their tier
 *   pnpm run corpora:proof draw <file>
 *       draws the sample of references with the seed of `SEED` and writes it to the file, without verdicts
 *   pnpm run corpora:proof show <file> [first] [last]
 *       prints each reference of the sample with its lines of source, the member it stands in and the declaration of
 *       its target, for a check by hand
 *   pnpm run corpora:proof missed <name> [...]
 *       the search for missed names: every word of the Apex of a codebase that ends like a custom name and stands
 *       outside a comment, and those of them that no reference and no warning of the analysis covers
 *   pnpm run corpora:proof identities <file>
 *       writes the identity and the resolution of every reference of the codebases, a line each
 *   pnpm run corpora:proof added <record> <before> <after>
 *       of two such files, prints the references that the second has more, as `docs/research/gate/since-the-samples.txt`
 *       holds them, and to the error output those that the first has more, as `since-the-draw.tsv` holds them
 *   pnpm run corpora:proof calls <summaries of apex-ls>
 *       holds the calls of the analysis of Apex Recipes against the method edges of apex-ls
 *
 * The commands analyse each codebase without the model of the standard objects (`AS_DRAWN`), as the proof of Phase 3 was
 * made and its sample drawn, so that what they print is what its note records. The test of the sample holds it with the
 * model too (decision record 0188).
 *
 * The codebases are not part of this repository (`pnpm run corpora:fetch`). What the commands print holds the text of
 * the codebases and is not kept. The sample is kept, with the verdicts, in `docs/research/phase-3/reference-sample.tsv`:
 * it holds paths, places, the keys of components and the commit of each codebase, and no code of them.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { shippedStandardModel, standardObjectsFor } from '../../src/api/standard-model.ts';
import { buildKey, foldName } from '../../src/core/keys.ts';
import type { Reference } from '../../src/core/references.ts';
import { analyseSource, type SourceAnalysis } from '../../src/extraction/analyse.ts';
import { readApexUnit } from '../../src/extraction/apex.ts';
import { loadApexReader } from '../../src/extraction/apex-reader.ts';
import { readFolders } from '../../src/sources/folder.ts';
import { FLOW_FOLDERS } from './listing.ts';
import { resolveComponents } from '../../src/sources/resolve.ts';
import type { SourceTree } from '../../src/sources/tree.ts';

export const root = join(import.meta.dirname, '../../../..');
export interface Corpus {
  readonly name: string;
  readonly commit: string;
  readonly paths: readonly string[];
}
export const manifest: readonly Corpus[] = (
  parse(readFileSync(join(root, 'fixtures/corpora.toml'), 'utf8')) as {
    corpus: { name: string; commit: string; paths: string[] }[];
  }
).corpus;

/** A codebase analysed with the reader of Apex. */
export interface Analysed {
  readonly corpus: Corpus;
  readonly tree: SourceTree;
  readonly analysis: SourceAnalysis;
  /** The time of `analyseSource` alone. */
  readonly milliseconds: number;
  /**
   * The references of flows that the analysis makes only with the reader of Apex: those of the Apex actions of flows
   * (decision record 0102).
   */
  readonly flowsWithApex: ReadonlySet<Reference>;
}

/**
 * How the commands of this tool and of `gate-sample.ts` analyse a codebase: without the model of the standard objects,
 * as the samples of Phase 3 and of the gate were drawn and as their notes record what the commands gave (decision record
 * 0188).
 */
export const AS_DRAWN = { model: false } as const;

/**
 * Analyses a codebase that was downloaded, from the package folders the manifest names, with the model of the standard
 * objects, as `orglens snapshot` analyses a repository, or without it (`model: false`), as the analysis did before
 * decision record 0187 and as the samples of Phase 3 and of work package 4 of the gate were drawn.
 */
export async function analysed(corpus: Corpus, { model = true }: { readonly model?: boolean } = {}): Promise<Analysed> {
  const { tree } = readFolders(join(root, '.corpora', corpus.name), corpus.paths);
  const listed = (await resolveComponents(tree, corpus.paths)).components;
  const apex = await loadApexReader();
  const standard = model ? standardObjectsFor(shippedStandardModel(), undefined) : [];
  const start = performance.now();
  const analysis = analyseSource(tree, listed, { apex, standard });
  const milliseconds = performance.now() - start;
  // The flows of a codebase that keeps some outside its package folders are read from the folders of the listing, with
  // the package folder that holds the classes they call.
  const flowPaths = FLOW_FOLDERS[corpus.name];
  const ofFlows =
    flowPaths === undefined
      ? { tree, listed, analysis }
      : await (async () => {
          const more = readFolders(join(root, '.corpora', corpus.name), flowPaths).tree;
          const all = (await resolveComponents(more, flowPaths)).components;
          return { tree: more, listed: all, analysis: analyseSource(more, all, { apex, standard }) };
        })();
  const without = analyseSource(ofFlows.tree, ofFlows.listed, { standard });
  const identity = (one: Reference): string =>
    JSON.stringify([one.from, one.kind, one.to, one.toNameRaw, one.location]);
  const before = new Set(
    without.components
      .flatMap((one) => one.references)
      .filter((one) => one.origin === 'parser:flow')
      .map(identity),
  );
  const flowsWithApex = new Set(
    ofFlows.analysis.components
      .flatMap((one) => one.references)
      .filter((one) => one.origin === 'parser:flow' && !before.has(identity(one))),
  );
  return { corpus, tree, analysis, milliseconds, flowsWithApex };
}

/**
 * The references the readers of Phase 3 report: those of Apex, of the JavaScript and the markup of Lightning
 * components and Visualforce pages, and those of flows that only the reader of Apex makes.
 */
export const ofPhase3 = (of: Analysed): Reference[] => [
  ...of.analysis.components
    .flatMap((one) => one.references)
    .filter(
      (one) => one.origin === 'parser:apex' || one.origin === 'parser:javascript' || one.origin === 'parser:markup',
    ),
  ...of.flowsWithApex,
];

export const viaOf = (one: Reference): string => {
  const via = one.attrs?.['via'];
  return typeof via === 'string' ? via : 'none';
};

export const counted = (values: readonly string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort());
};

/** The codebases named, or every one that was downloaded. */
export function corporaOf(names: readonly string[]): Corpus[] {
  for (const name of names) {
    if (!manifest.some((one) => one.name === name))
      throw new Error(`fixtures/corpora.toml lists no codebase "${name}".`);
  }
  return manifest.filter(
    (one) => (names.length === 0 || names.includes(one.name)) && existsSync(join(root, '.corpora', one.name)),
  );
}

const textOf = (tree: SourceTree, file: string): string =>
  Buffer.from(tree.read(file))
    .toString('utf8')
    .replace(/^\uFEFF/, '');

/** The lines of a text: its line ends, and one more where its last line has none. */
const linesOf = (text: string): number => (text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0));

async function counts(names: readonly string[]): Promise<void> {
  for (const corpus of corporaOf(names)) {
    const of = await analysed(corpus, AS_DRAWN);
    const units = of.analysis.components.filter((one) => /^Apex(?:Class|Trigger):[^#]*$/.test(one.key));
    const lines = of.tree.files
      .filter((file) => /\.(?:cls|trigger)$/.test(file))
      .reduce((sum, file) => sum + linesOf(textOf(of.tree, file)), 0);
    const references = ofPhase3(of);
    console.log(
      JSON.stringify({
        name: corpus.name,
        classes: units.filter((one) => one.key.startsWith('ApexClass:')).length,
        triggers: units.filter((one) => one.key.startsWith('ApexTrigger:')).length,
        lines,
        milliseconds: Math.round(of.milliseconds),
        references: references.length,
        byOrigin: counted(references.map((one) => one.origin)),
        byKind: counted(references.map((one) => one.kind)),
        byTier: counted(references.map((one) => one.confidence)),
        byResolution: counted(references.map((one) => one.resolution)),
        byVia: counted(references.map(viaOf)),
        errors: counted(of.analysis.issues.filter((one) => one.severity === 'error').map((one) => one.code)),
        warnings: counted(of.analysis.issues.filter((one) => one.severity === 'warning').map((one) => one.code)),
      }),
    );
  }
}

/** The seed of the sample. Changing it draws another sample, which has to be checked again by hand. */
const SEED = 3;
/** How many references the sample holds, and how many of each kind, tier and reader it holds at least. */
export const SIZE = 400;
export const LEAST = 25;

/** A generator of numbers from 0 to 1 that gives the same numbers for the same seed (mulberry32). */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** A reference of the sample, as the file of the sample holds it: what finds it again in the analysis. */
export interface Drawn {
  readonly codebase: string;
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly from: string;
  readonly kind: string;
  /** The key of the target, or its name as written where it has none. */
  readonly to: string;
  readonly toType: string;
  readonly tier: string;
  readonly resolution: string;
  readonly origin: string;
  readonly via: string;
}

/** The columns of the file of the sample, in their order. The last two are written by hand. */
export const COLUMNS = [
  'n',
  'codebase',
  'file',
  'line',
  'column',
  'from',
  'kind',
  'to',
  'toType',
  'tier',
  'resolution',
  'origin',
  'via',
  'verdict',
  'note',
] as const;

export const drawnOf = (codebase: string, one: Reference): Drawn => ({
  codebase,
  file: one.location?.file ?? '',
  line: one.location?.line ?? 0,
  column: one.location?.column ?? 0,
  from: one.from,
  kind: one.kind,
  to: one.to ?? `"${one.toNameRaw}"`,
  toType: one.toType,
  tier: one.confidence,
  resolution: one.resolution,
  origin: one.origin,
  via: viaOf(one),
});

/** What tells a reference of the sample from every other. */
export const identityOf = (one: Drawn): string =>
  [
    one.codebase,
    one.file,
    one.line,
    one.column,
    one.from,
    one.kind,
    one.to,
    one.toType,
    one.tier,
    one.origin,
    one.via,
  ].join('\t');

/**
 * What tells a reference of a sample from every other but its tier, which the model of the standard objects can move
 * (decision record 0188): its identity without the tier.
 */
export const placeOf = (one: Drawn): string =>
  [one.codebase, one.file, one.line, one.column, one.from, one.kind, one.to, one.toType, one.origin, one.via].join(
    '\t',
  );

/** Ten characters that tell a reference from every other of the codebases, by its identity. */
const hashOf = (identity: string): string => createHash('sha256').update(identity).digest('hex').slice(0, 10);

/**
 * The references that decision records from 0257 on added after the two samples were drawn, too many to read or to list
 * one by one: by the codebase, the hash of each. The draws are held against what the analysis reports without them.
 */
const ADDED_SINCE: ReadonlyMap<string, ReadonlySet<string>> = (() => {
  const all = new Map<string, Set<string>>();
  let of = new Set<string>();
  for (const line of readFileSync(join(root, 'docs/research/gate/since-the-samples.txt'), 'utf8').split('\n')) {
    const [, codebase] = /^\d{4} (\S+)$/.exec(line) ?? [];
    if (codebase !== undefined) {
      of = all.get(codebase) ?? new Set();
      all.set(codebase, of);
    } else if (!line.startsWith('#')) {
      for (const hash of line.split(' ')) if (hash !== '') of.add(hash);
    }
  }
  return all;
})();

/** Whether a reference is one that work after the draws of the samples added (`ADDED_SINCE`). */
export const isAddedSince = (one: Drawn): boolean =>
  ADDED_SINCE.get(one.codebase)?.has(hashOf(identityOf(one))) === true;

/** How many of the references of a codebase that work after the draws added the analysis no longer reports. */
export function missedSince(codebase: string, reported: Iterable<Drawn>): number {
  const left = new Set(ADDED_SINCE.get(codebase));
  for (const one of reported) left.delete(hashOf(identityOf(one)));
  return left.size;
}

/** Every reference that the analysis of a codebase reports, also those of flows outside its package folders. */
export const everyDrawn = (of: Analysed): Drawn[] => {
  const all = [...of.analysis.components.flatMap((one) => one.references), ...of.flowsWithApex];
  return all.map((one) => drawnOf(of.corpus.name, one));
};

/** Writes the identity and the resolution of every reference of the codebases to a file, a line each. */
async function identities(file: string): Promise<void> {
  const lines = new Set<string>();
  for (const corpus of manifest) {
    for (const one of everyDrawn(await analysed(corpus, AS_DRAWN))) lines.add(`${identityOf(one)}\t${one.resolution}`);
  }
  writeFileSync(file, `${[...lines].sort(compare).join('\n')}\n`);
}

/** Prints what the second of two files of identities has more, and to the error output what the first has more. */
function addedIn(record: string, before: string, after: string): void {
  const read = (file: string): Set<string> => new Set(readFileSync(file, 'utf8').split('\n').filter(Boolean));
  const [first, second] = [read(before), read(after)];
  const added = new Map<string, string[]>();
  for (const line of second) {
    if (first.has(line)) continue;
    const codebase = line.slice(0, line.indexOf('\t'));
    added.set(codebase, [...(added.get(codebase) ?? []), hashOf(line.slice(0, line.lastIndexOf('\t')))]);
  }
  for (const [codebase, hashes] of added) {
    console.log(`${record} ${codebase}`);
    for (let at = 0; at < hashes.length; at += 11) console.log(hashes.slice(at, at + 11).join(' '));
  }
  for (const line of first) if (!second.has(line)) console.error(`${record}\tdropped\t${line}`);
}

/** Orders texts by their code units, as on every machine. */
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Draws the sample from the references of Phase 3 of every codebase. They are put in the order of their identity and
 * shuffled with the seed. Then each kind, tier and reader, the smallest first, takes the first references of the
 * shuffled list until it has `LEAST` in the sample or has none left, and the first references not yet taken fill the
 * sample up to `SIZE`. A reference that stands twice at one place with the same target is drawn once.
 */
export function drawSample(population: readonly Drawn[]): Drawn[] {
  const unique = [...new Map(population.map((one) => [identityOf(one), one])).values()].sort((a, b) =>
    compare(identityOf(a), identityOf(b)),
  );
  const next = random(SEED);
  for (let at = unique.length - 1; at > 0; at--) {
    const other = Math.floor(next() * (at + 1));
    const one = unique[at];
    const two = unique[other];
    if (one !== undefined && two !== undefined) [unique[at], unique[other]] = [two, one];
  }
  const strata = new Map<string, Drawn[]>();
  for (const one of unique) {
    for (const stratum of [`kind ${one.kind}`, `tier ${one.tier}`, `origin ${one.origin}`]) {
      const members = strata.get(stratum);
      if (members === undefined) strata.set(stratum, [one]);
      else members.push(one);
    }
  }
  const taken = new Set<Drawn>();
  const smallestFirst = [...strata.entries()].sort(
    ([a, one], [b, other]) => one.length - other.length || (a < b ? -1 : 1),
  );
  for (const [, members] of smallestFirst) {
    let held = members.filter((one) => taken.has(one)).length;
    for (const one of members) {
      if (held >= LEAST) break;
      if (taken.has(one)) continue;
      taken.add(one);
      held++;
    }
  }
  for (const one of unique) {
    if (taken.size >= SIZE) break;
    taken.add(one);
  }
  // In the order of their identity, so that the references of one file stand together.
  return unique.filter((one) => taken.has(one)).sort((a, b) => compare(identityOf(a), identityOf(b)));
}

/** The lines of a file of the sample, after its header, as records. */
export function readSample(
  text: string,
): (Drawn & { readonly n: number; readonly verdict: string; readonly note: string })[] {
  return text
    .split('\n')
    .filter((line) => line !== '' && !line.startsWith('#') && !line.startsWith('n\t'))
    .map((line) => {
      const cells = line.split('\t');
      const cell = (name: (typeof COLUMNS)[number]): string => cells[COLUMNS.indexOf(name)] ?? '';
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
        verdict: cell('verdict'),
        note: cell('note'),
      };
    });
}

async function draw(out: string): Promise<void> {
  const population: Drawn[] = [];
  const commits: string[] = [];
  for (const corpus of manifest) {
    if (!existsSync(join(root, '.corpora', corpus.name))) throw new Error(`${corpus.name} is not downloaded.`);
    const of = await analysed(corpus, AS_DRAWN);
    for (const one of ofPhase3(of)) population.push(drawnOf(corpus.name, one));
    commits.push(`# ${corpus.name} ${corpus.commit}`);
  }
  const sample = drawSample(population);
  const header = [
    `# The sample of references of Phase 3, drawn with the seed ${String(SEED)} from ${String(population.length)} references`,
    '# of the codebases at these commits (packages/engine/test/corpora/apex-proof.ts). The verdict is written by hand.',
    ...commits,
    COLUMNS.join('\t'),
  ];
  const rows = sample.map((one, index) =>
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
      '',
      '',
    ].join('\t'),
  );
  writeFileSync(out, `${[...header, ...rows].join('\n')}\n`);
  const shares = (name: keyof Drawn): Record<string, number> => counted(sample.map((one) => String(one[name])));
  console.error(
    JSON.stringify({
      population: population.length,
      kind: shares('kind'),
      tier: shares('tier'),
      origin: shares('origin'),
      codebase: shares('codebase'),
    }),
  );
}

/** Where each class, trigger and member of a codebase is declared: the file and the line where it starts. */
async function declarations(of: Analysed): Promise<Map<string, { file: string; line: number }>> {
  const apex = await loadApexReader();
  const places = new Map<string, { file: string; line: number }>();
  for (const component of of.analysis.components) {
    const type = /^(ApexClass|ApexTrigger):[^#]*$/.exec(component.key)?.[1];
    if (type === undefined || component.definition === null) continue;
    const file = of.tree.files.find(
      (one) => one === component.definition?.path.replace(/-meta\.xml$/, '') || one === component.definition?.path,
    );
    if (file === undefined || !/\.(?:cls|trigger)$/.test(file)) continue;
    const unit = apex.parseUnit(textOf(of.tree, file), type === 'ApexTrigger' ? 'trigger' : 'class');
    const reading = readApexUnit(unit, component.name);
    for (const part of reading.parts) {
      const line = part.spans[0]?.start.line ?? 1;
      const key =
        part.subs.length === 0 ? component.key : buildKey({ type, fullName: component.name, subs: part.subs });
      places.set(key, { file, line });
    }
  }
  return places;
}

/**
 * Prints each reference of a sample, as the reader of its file gives it, from `first` to `last` with its lines of
 * source, the member it stands in and the declaration of its target. `referencesOf` gives the references the sample was
 * drawn from.
 */
export async function show(
  sample: readonly (Drawn & { readonly n: number })[],
  first: number,
  last: number,
  referencesOf: (of: Analysed) => readonly Reference[] = ofPhase3,
): Promise<void> {
  const rows = sample.filter((one) => one.n >= first && one.n <= last);
  const cache = new Map<
    string,
    { of: Analysed; places: Map<string, { file: string; line: number }>; byIdentity: Map<string, Reference> }
  >();
  for (const row of rows) {
    let known = cache.get(row.codebase);
    if (known === undefined) {
      const corpus = manifest.find((one) => one.name === row.codebase);
      if (corpus === undefined) throw new Error(`No codebase ${row.codebase}.`);
      const of = await analysed(corpus, AS_DRAWN);
      known = {
        of,
        places: await declarations(of),
        byIdentity: new Map(referencesOf(of).map((one) => [identityOf(drawnOf(corpus.name, one)), one])),
      };
      cache.set(row.codebase, known);
    }
    const reference = known.byIdentity.get(identityOf(row));
    const lines = existsSync(join(root, '.corpora', row.codebase, row.file))
      ? readFileSync(join(root, '.corpora', row.codebase, row.file), 'utf8')
          .replace(/^\uFEFF/, '')
          .split(/\r?\n/)
      : [];
    const shown: string[] = [];
    shown.push(
      `## ${String(row.n)} ${row.codebase} ${row.file}:${String(row.line)}:${String(row.column)}${reference === undefined ? '  (NOT REPORTED ANY MORE)' : ''}`,
    );
    shown.push(
      `${row.from} ${row.kind} ${row.toType} ${row.to} [${row.tier}, ${row.resolution}] ${row.origin} via ${row.via}${reference?.attrs === undefined ? '' : ` ${JSON.stringify(reference.attrs)}`}`,
    );
    const member = known.places.get(row.from);
    if (member?.file === row.file) shown.push(`in   ${String(member.line)} | ${(lines[member.line - 1] ?? '').trim()}`);
    for (let at = Math.max(1, row.line - 3); at <= Math.min(lines.length, row.line + 1); at++) {
      shown.push(`${at === row.line ? '>' : ' '} ${String(at).padStart(4)} | ${lines[at - 1] ?? ''}`);
      if (at === row.line) shown.push(`${' '.repeat(8 + row.column)}^`);
    }
    const target = known.places.get(row.to);
    const defined = known.of.analysis.components.find((one) => one.key === row.to)?.definition?.path;
    if (target !== undefined) {
      const text =
        readFileSync(join(root, '.corpora', row.codebase, target.file), 'utf8').split(/\r?\n/)[target.line - 1] ?? '';
      shown.push(`to   ${target.file}:${String(target.line)} | ${text.trim()}`);
    } else shown.push(`to   ${defined ?? '(no file of the codebase)'}`);
    console.log(`${shown.join('\n')}\n`);
  }
}

/** A word that ends like the name of a custom object, field, relationship, event or type of custom metadata. */
const CUSTOM_NAME = /\b[A-Za-z]\w*?__(?:c|r|e|mdt|x|b|share|history)\b/gi;

/**
 * A text of Apex with its comments made blanks, so that every place keeps its line and its column. A text in quotes
 * is kept: a name can stand in one.
 */
export function withoutComments(source: string): string {
  let out = '';
  let state: 'code' | 'quotes' | 'line' | 'block' = 'code';
  for (let at = 0; at < source.length; at++) {
    const char = source[at] ?? '';
    const pair = source.slice(at, at + 2);
    if (state === 'code') {
      if (pair === '//' || pair === '/*') {
        state = pair === '//' ? 'line' : 'block';
        out += '  ';
        at++;
        continue;
      }
      if (char === "'") state = 'quotes';
      out += char;
    } else if (state === 'quotes') {
      if (char === '\\') {
        out += pair;
        at++;
        continue;
      }
      if (char === "'" || char === '\n') state = 'code';
      out += char;
    } else if (state === 'line') {
      if (char === '\n') state = 'code';
      out += char === '\n' ? char : ' ';
    } else if (pair === '*/') {
      state = 'code';
      out += '  ';
      at++;
    } else out += char === '\n' ? char : ' ';
  }
  return out;
}

/**
 * The text in quotes that a place of a line stands in, as the columns of its first and its last character, or
 * `undefined` where the place stands outside quotes.
 */
function quotesAround(line: string, column: number): { readonly first: number; readonly last: number } | undefined {
  let start: number | undefined;
  for (let at = 0; at < line.length; at++) {
    if (start !== undefined && line[at] === '\\') at++;
    else if (line[at] === "'") {
      if (start === undefined) start = at + 1;
      else {
        if (column > start && column <= at) return { first: start + 1, last: at };
        start = undefined;
      }
    }
  }
  return start !== undefined && column > start ? { first: start + 1, last: line.length } : undefined;
}

/**
 * The search for missed names of a codebase: every word of its classes and triggers that ends like a custom name and
 * stands outside a comment. A place is covered where a reference of Apex starts at it, where an issue of the analysis
 * stands at it (most often `PATH_NOT_FOLLOWED`, `RELATIONSHIP_GUESSED` or `FIELD_NOT_DESCRIBED`), or where an issue
 * of its line names the word among the names it did not follow. Each place that is not covered gets a reason, and
 * the counts say how many of each stand in a test class, as the analysis marks it.
 */
async function missed(names: readonly string[], all: boolean): Promise<void> {
  for (const corpus of corporaOf(names)) {
    const of = await analysed(corpus, AS_DRAWN);
    const covered = new Set<string>();
    const notFollowed = new Set<string>();
    for (const one of of.analysis.components.flatMap((component) => component.references)) {
      if (one.origin === 'parser:apex' && one.location !== undefined) {
        covered.add(`${one.location.file}\t${String(one.location.line)}\t${String(one.location.column ?? 0)}`);
      }
    }
    for (const issue of of.analysis.issues) {
      const { path, line, column } = issue.details ?? {};
      if (typeof path !== 'string' || typeof line !== 'number') continue;
      covered.add(`${path}\t${String(line)}\t${typeof column === 'number' ? String(column) : ''}`);
      const names = issue.details?.['notFollowed'];
      for (const name of Array.isArray(names) ? names : []) {
        if (typeof name === 'string') {
          for (const word of name.split('.')) notFollowed.add(`${path}\t${String(line)}\t${foldName(word)}`);
        }
      }
    }
    // The places of the names the analysis read in texts, by file and line.
    const inTexts = new Map<string, number[]>();
    for (const one of of.analysis.components.flatMap((component) => component.references)) {
      if (one.origin !== 'parser:apex' || one.location === undefined || viaOf(one) !== 'text') continue;
      const place = `${one.location.file}\t${String(one.location.line)}`;
      inTexts.set(place, [...(inTexts.get(place) ?? []), one.location.column ?? 0]);
    }
    let total = 0;
    let quoted = 0;
    const left: {
      file: string;
      line: number;
      column: number;
      word: string;
      text: string;
      /** Where the word starts in `text`, which is the line without its leading and trailing blanks. */
      at: number;
      /** Outside quotes, in a text of which the analysis read another name, or in one of which it read none. */
      where: 'code' | 'read' | 'unread';
    }[] = [];
    for (const file of of.tree.files.filter((one) => /\.(?:cls|trigger)$/.test(one))) {
      const lines = withoutComments(textOf(of.tree, file).replace(/\r\n?/g, '\n')).split('\n');
      lines.forEach((text, index) => {
        for (const match of text.matchAll(CUSTOM_NAME)) {
          total++;
          const column = match.index + 1;
          const place = `${file}\t${String(index + 1)}`;
          if (quotesAround(text, column) !== undefined) quoted++;
          if (covered.has(`${place}\t${String(column)}`) || notFollowed.has(`${place}\t${foldName(match[0])}`))
            continue;
          const quotes = quotesAround(text, column);
          const read = (inTexts.get(place) ?? []).some(
            (at) => quotes !== undefined && at >= quotes.first && at <= quotes.last,
          );
          left.push({
            file,
            line: index + 1,
            column,
            word: match[0],
            text: text.trim(),
            at: match.index - (text.length - text.trimStart().length),
            where: quotes === undefined ? 'code' : read ? 'read' : 'unread',
          });
        }
      });
    }
    // The lines of each file where a path was not followed: a field of a subquery through a child relationship of no
    // known object stands a few lines below the warning, which names no field.
    const warnedLines = new Map<string, number[]>();
    const textLines = new Map<string, number[]>();
    for (const issue of of.analysis.issues) {
      const { path, line } = issue.details ?? {};
      if (issue.code !== 'PATH_NOT_FOLLOWED' || typeof path !== 'string' || typeof line !== 'number') continue;
      warnedLines.set(path, [...(warnedLines.get(path) ?? []), line]);
      if (issue.details?.['via'] === 'text') textLines.set(path, [...(textLines.get(path) ?? []), line]);
    }
    const near = (lines: ReadonlyMap<string, number[]>, one: { file: string; line: number }): boolean =>
      (lines.get(one.file) ?? []).some((line) => Math.abs(line - one.line) <= 12);
    const reasons = left.map((one) => ({
      ...one,
      reason: reasonOf(one, near(one.where === 'code' ? warnedLines : textLines, one)),
    }));
    // The files of the classes the analysis marks as tests.
    const tests = new Set(
      of.analysis.components.flatMap((one) =>
        /^ApexClass:[^#]*$/.test(one.key) && one.attrs?.['test'] === true && one.definition !== null
          ? [one.definition.path.replace(/-meta\.xml$/, '')]
          : [],
      ),
    );
    const inTests = (list: readonly { file: string }[]): number => list.filter((one) => tests.has(one.file)).length;
    console.log(
      `# ${corpus.name}: ${String(total)} places, ${String(quoted)} of them in quotes, ${String(left.length)} not covered, ` +
        `${String(inTests(left))} of these in a test class`,
    );
    for (const [reason, count] of Object.entries(counted(reasons.map((one) => one.reason)))) {
      const tested = inTests(reasons.filter((one) => one.reason === reason));
      console.log(`#   ${String(count)} ${reason} (${String(tested)} in a test class)`);
    }
    // A sample of each reason, drawn with the seed, for reading.
    const next = random(SEED);
    for (const reason of new Set(reasons.map((one) => one.reason))) {
      const of = reasons.filter((one) => one.reason === reason);
      const shown = new Set<number>();
      while (shown.size < Math.min(SHOWN, of.length)) shown.add(Math.floor(next() * of.length));
      console.log(`## ${reason}: ${String(shown.size)} of ${String(of.length)}`);
      for (const at of [...shown].sort((a, b) => a - b)) {
        const one = of[at];
        if (one !== undefined) {
          console.log(`${one.file}:${String(one.line)}:${String(one.column)}\t${one.word}\t${one.text.slice(0, 200)}`);
        }
      }
    }
    if (all) {
      console.log('## every place');
      for (const one of reasons) {
        console.log(
          `${one.reason}\t${one.file}:${String(one.line)}:${String(one.column)}\t${one.word}\t${one.text.slice(0, 200)}`,
        );
      }
    }
  }
}

/** How many places of each reason the search prints for reading. */
const SHOWN = 15;

/** Words of a sentence: a text that holds two of them is a message, such as that of an assertion. */
const SENTENCE_WORD =
  /\b(?:should|must|be|is|are|the|value|not|have|has|set|same|as|will|contain|field|setting|permission|object|on|to|of|for)\b/gi;
/** Names with commas between them: a list of fields of a query. */
const FIELD_LIST = /^[\s,(]*[\w.]+(?:\s*,\s*[\w.]+)+[\s,)]*$/;
/** A word of a query: a text that holds one is a part of a query. */
const QUERY_WORD =
  /\b(?:select|from|where|order\s+by|group\s+by|limit|desc|asc|and|or|includes|excludes|like)\b|\s(?:!?=|<>?|>|in)\s|:\w/i;

/**
 * Why a place is not covered, by the text of its line. The sorting is by patterns of text, so its counts are
 * approximate, and a sample of each reason is read.
 */
function reasonOf(
  one: {
    readonly file: string;
    readonly word: string;
    readonly text: string;
    readonly at: number;
    readonly where: 'code' | 'read' | 'unread';
  },
  nearWarning: boolean,
): string {
  const at = one.at;
  const before = one.text.slice(0, at);
  const after = one.text.slice(at + one.word.length);
  if (one.where === 'code') {
    if (/\bfrom\s+$/i.test(before) && /^\.\w+__r\b/i.test(after))
      return 'code: the object before a child relationship in a subquery';
    if (/^\.\w+\.class\b/i.test(after)) return 'code: a class literal of a token';
    if (/__r\s*\[[^\]]*\]\s*\.\s*$/i.test(before))
      return 'code: a field after an index of a child relationship of no known object';
    if (nearWarning) return 'code: a field of a subquery through a child relationship of no known object';
    return 'code: other';
  }
  if (one.where === 'read') return 'text: in a text of which the analysis read other names';
  const start = before.lastIndexOf("'");
  const end = one.text.indexOf("'", at);
  const literal = one.text.slice(start + 1, end === -1 ? undefined : end);
  const outside = one.text.slice(0, start);
  if (/(?:NSPrefix|Namespace\w*)\s*\(\s*$/i.test(outside))
    return 'text: handed to a method that adds the prefix of the package';
  if ((literal.match(SENTENCE_WORD) ?? []).length >= 2) return 'text: a sentence';
  if (literal.includes('{!')) return 'text: a merge field of a format';
  if (QUERY_WORD.test(literal) || FIELD_LIST.test(literal)) {
    return nearWarning
      ? 'text: a part of a query or a list of fields, near a path of a text that was not followed'
      : 'text: a part of a query or a list of fields';
  }
  const following = end === -1 ? '' : one.text.slice(end + 1);
  if (/\bassert\w*\s*\(/i.test(outside)) return 'text: a value an assertion expects';
  if (
    /(?:[!=]=|<>)\s*$/.test(outside) ||
    /^\s*(?:[!=]=|<>)/.test(following) ||
    /\.(?:equals|equalsIgnoreCase|startsWith|endsWith|contains|containsIgnoreCase)\s*\(\s*$/i.test(outside)
  ) {
    return 'text: compared with a value';
  }
  if (
    /(?:=>\s*$|^\s*=>)/.test(outside) ||
    /^\s*=>/.test(following) ||
    /^[^']*'\s*=>/.test(following) ||
    /\{\s*$|,\s*$|^\s*$/.test(outside) ||
    /\b(?:put|add|addAll|contains|containsKey|get|remove)\s*\(\s*$/i.test(outside)
  ) {
    return 'text: a key or an element of a collection';
  }
  if (/\+\s*$/.test(outside)) return 'text: the end of a text whose start is not known';
  if (/[?:]\s*$/.test(outside)) return 'text: a value of a choice';
  if (/\breturn\s*$/.test(outside)) return 'text: given back by a method';
  if (/\b\w+__c\s*=\s*$/i.test(outside)) return 'text: the value of a field of a record';
  if (/[\w\]]\s*\+?=\s*$/.test(outside)) return 'text: kept in a variable';
  if (/\w\s*\(\s*$/.test(outside)) return 'text: an argument of a call that the analysis does not read as a name';
  if (/(?:_TEST|Test|_Tests)\.cls$/i.test(one.file)) return 'text: other, in a test class';
  return 'text: other';
}

/** A type of the summaries of apex-ls, as far as the comparison reads it. */
interface Summary {
  readonly name: string;
  readonly methods?: readonly Member[];
  readonly constructors?: readonly Member[];
  readonly fields?: readonly Member[];
  readonly blocks?: readonly Member[];
  readonly nestedTypes?: readonly Summary[];
}
interface Member {
  readonly name?: string;
  readonly dependents?: readonly {
    readonly $type: string;
    readonly name?: string;
    readonly parameterTypes?: readonly unknown[];
    readonly typeId?: { readonly typeName: TypeName };
  }[];
}
interface TypeName {
  readonly name: { readonly value: string };
  readonly outer?: readonly TypeName[];
}

/**
 * An edge from a member to a method, as both sides are compared: the type it starts in, the kind of the member
 * (`method`, `field`, or `other` for a constructor, an initialiser and the body of a trigger, which are compared without
 * a name), its name, the type of the method it calls, the name of the method and the number of its arguments.
 */
const edge = (parts: readonly (string | number)[]): string => parts.join(' ');

/** The number of arguments of a signature such as `run(account,list<map<string,id>>)`. */
function argumentsOf(signature: string): number {
  const inside = signature.slice(signature.indexOf('(') + 1, signature.lastIndexOf(')'));
  if (inside.trim() === '') return 0;
  let depth = 0;
  let count = 1;
  for (const char of inside) {
    if (char === '<') depth++;
    else if (char === '>') depth--;
    else if (char === ',' && depth === 0) count++;
  }
  return count;
}

/** The type, the kind of member and the member a key of Apex names, as an edge compares them. */
function memberOf(key: string): { type: string; kind: string; name: string; args: number } | undefined {
  const match = /^Apex(?:Class|Trigger):([^#]+)(?:#(.*))?$/.exec(key);
  if (match === null) return undefined;
  const path = [match[1] ?? ''];
  let kind = 'other';
  let name = '';
  let args = 0;
  for (const sub of (match[2] ?? '').split('/').filter((one) => one !== '')) {
    const colon = sub.indexOf(':');
    const what = sub.slice(0, colon);
    const value = sub.slice(colon + 1);
    if (what === 'inner') path.push(value);
    else if (what === 'method') {
      kind = 'method';
      name = value.slice(0, value.indexOf('('));
      args = argumentsOf(value);
    } else if (what === 'prop' || what === 'var') {
      kind = 'field';
      name = value;
    } else if (what === 'ctor') {
      kind = 'ctor';
      args = argumentsOf(value);
    }
  }
  return { type: path.join('.').toLowerCase(), kind, name: name.toLowerCase(), args };
}

/**
 * Holds the calls of the analysis of Apex Recipes against the method edges of the summaries apex-ls wrote for it, as the
 * trial of Phase 0 did (`docs/research/phase-0/apex-trial/apex-ls-edges.py`).
 */
async function calls(file: string): Promise<void> {
  const corpus = manifest.find((one) => one.name === 'apex-recipes');
  if (corpus === undefined) throw new Error('The manifest lists no apex-recipes.');
  const types = new Set<string>();
  const theirs = new Set<string>();
  const nameOf = (type: TypeName): string =>
    [...(type.outer ?? []).map((one) => one.name.value), type.name.value].join('.').toLowerCase();
  const walk = (summary: Summary, prefix: string): void => {
    const type = `${prefix === '' ? '' : `${prefix}.`}${summary.name.toLowerCase()}`;
    types.add(type);
    const members: [string, Member][] = [
      ...(summary.methods ?? []).map((one): [string, Member] => ['method', one]),
      ...(summary.fields ?? []).map((one): [string, Member] => ['field', one]),
      ...(summary.constructors ?? []).map((one): [string, Member] => ['other', one]),
      ...(summary.blocks ?? []).map((one): [string, Member] => ['other', one]),
    ];
    for (const [kind, member] of members) {
      for (const dependent of member.dependents ?? []) {
        if (dependent.$type !== 'Method' || dependent.typeId === undefined || dependent.name === undefined) continue;
        theirs.add(
          edge([
            type,
            kind,
            kind === 'other' ? '' : (member.name ?? '').toLowerCase(),
            nameOf(dependent.typeId.typeName),
            dependent.name.toLowerCase(),
            dependent.parameterTypes?.length ?? 0,
          ]),
        );
      }
    }
    for (const nested of summary.nestedTypes ?? []) walk(nested, type);
  };
  const text = readFileSync(file, 'utf8');
  for (const part of text.split(/^### .*$/m).slice(1)) {
    try {
      walk(JSON.parse(part) as Summary, '');
    } catch {
      // A type apex-ls wrote no summary for is left out, as the trial left it out.
    }
  }
  const of = await analysed(corpus, AS_DRAWN);
  const ours = new Set<string>();
  /**
   * The edges of which a call is `confirmed`. Every call of any other edge is `probable`: a call that can reach an
   * override, or one the types do not tell apart.
   */
  const confirmed = new Set<string>();
  let recorded = 0;
  for (const one of of.analysis.components.flatMap((component) => component.references)) {
    if (one.kind !== 'calls' || one.origin !== 'parser:apex' || one.to === null) continue;
    const from = memberOf(one.from);
    const to = memberOf(one.to);
    if (from === undefined || to === undefined) continue;
    recorded++;
    const kind = from.kind === 'method' || from.kind === 'field' ? from.kind : 'other';
    // A constructor is compared as apex-ls names it.
    const method = to.kind === 'ctor' ? '<init>' : to.name;
    const made = edge([from.type, kind, kind === 'other' ? '' : from.name, to.type, method, to.args]);
    ours.add(made);
    if (one.confidence === 'confirmed') confirmed.add(made);
  }
  const project = [...theirs].filter((one) => types.has(one.split(' ')[3] ?? ''));
  const found = project.filter((one) => ours.has(one));
  const onlyTheirs = project.filter((one) => !ours.has(one));
  const onlyOurs = [...ours].filter((one) => !project.includes(one));
  console.log(
    JSON.stringify({
      types: types.size,
      edgesOfApexLs: theirs.size,
      toTypesOfTheCodebase: project.length,
      callsOfTheAnalysis: recorded,
      asEdges: ours.size,
      found: found.length,
      share: Number(((100 * found.length) / Math.max(1, project.length)).toFixed(1)),
      foundByConfirmedCalls: found.filter((one) => confirmed.has(one)).length,
      onlyApexLs: onlyTheirs.length,
      onlyAnalysis: onlyOurs.length,
    }),
  );
  // What only the analysis has, sorted as the note gives it: a constructor, or a class that declares none, that `new`
  // calls; a call from a constructor, an initialiser or the body of a trigger; a call that is `probable`; and the rest.
  const sorted = counted(
    onlyOurs.map((one) => {
      const [, kind, , , method] = one.split(' ');
      if (method === '<init>' || method === '') return 'a constructor, or a class without one';
      if (kind === 'other') return 'from a constructor, an initialiser or the body of a trigger';
      if (!confirmed.has(one)) return 'probable';
      return 'other';
    }),
  );
  console.log(JSON.stringify({ onlyAnalysis: sorted }));
  for (const one of onlyTheirs.sort(compare)) console.log(`only apex-ls\t${one}`);
  for (const one of onlyOurs.sort(compare)) console.log(`only the analysis\t${one}`);
}

if (import.meta.main) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'counts') await counts(rest);
  else if (command === 'calls' && rest[0] !== undefined) await calls(rest[0]);
  else if (command === 'missed')
    await missed(
      rest.filter((one) => one !== '--all'),
      rest.includes('--all'),
    );
  else if (command === 'draw' && rest[0] !== undefined) await draw(rest[0]);
  else if (command === 'show' && rest[0] !== undefined)
    await show(readSample(readFileSync(rest[0], 'utf8')), Number(rest[1] ?? 1), Number(rest[2] ?? Infinity));
  else if (command === 'identities' && rest[0] !== undefined) await identities(rest[0]);
  else if (command === 'added' && rest[0] !== undefined && rest[1] !== undefined && rest[2] !== undefined)
    addedIn(rest[0], rest[1], rest[2]);
  else {
    console.error('usage: pnpm run corpora:proof counts|draw|show|missed|identities|added|calls ...');
    process.exitCode = 2;
  }
}
