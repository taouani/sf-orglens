/**
 * Holds the analysis of the public codebases to the sample of references of Phase 3 that was read by hand.
 *
 * `docs/research/phase-3/reference-sample.tsv` holds 400 references of Apex, of the Lightning components and
 * Visualforce pages, and of the Apex actions of flows, drawn with a fixed seed from those the analysis reported for
 * the codebases of `fixtures/corpora.toml` at the commits the file pins, at least 25 of each kind, tier and reader
 * (`packages/engine/test/corpora/apex-proof.ts`). Each was read by hand against the source on 1 December 2026, and
 * its verdict is in the file (`docs/research/phase-3/public-codebases.md`). A reference is known by its place, its
 * two ends, its kind, tier, reader and way, and the file also holds its resolution. Its other attributes, such as the
 * operation of a write, are not in the file and are not held.
 *
 * Without the codebases, the test checks the file: its commits are those the manifest pins, its references are
 * numbered, each has a verdict, and each kind, tier and reader in it has its share. For each codebase that was
 * downloaded (`pnpm run corpora:fetch`), it checks that the analysis still reports every reference of the sample that
 * was found right, with its resolution, and none that was found wrong. When all of them were downloaded, it checks
 * that the file is the draw of the seed from what the analysis reports. When the analysis moves a reference of the
 * sample, check it by hand again, and change its line in the file and in the note. CI does not download the codebases.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';
import {
  analysed,
  type Drawn,
  drawnOf,
  drawSample,
  identityOf,
  LEAST,
  ofPhase3,
  readSample,
  SIZE,
} from './corpora/apex-proof.ts';

const root = join(import.meta.dirname, '../../..');
const corpora = join(root, '.corpora');
const manifest = parse(readFileSync(join(root, 'fixtures/corpora.toml'), 'utf8')) as {
  corpus: { name: string; commit: string; paths: string[] }[];
};
const text = readFileSync(join(root, 'docs/research/phase-3/reference-sample.tsv'), 'utf8');
const sample = readSample(text);
const downloaded = manifest.corpus.filter((one) => existsSync(join(corpora, one.name)));

const counted = (values: readonly string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
};

/** A reference as the file holds it, without its number and its verdict. */
const lineOf = (one: Drawn): string => `${identityOf(one)}\t${one.resolution}`;

/** What the analysis reports of each codebase, as the sample is drawn from it, for the check of the draw. */
const population: Drawn[] = [];

describe('the sample of references of Phase 3', () => {
  it('was drawn at the commits that the manifest pins, and each reference of it has a verdict', () => {
    const commits = [...text.matchAll(/^# (\S+) ([0-9a-f]{40})$/gm)].map(
      (match) => `${match[1] ?? ''} ${match[2] ?? ''}`,
    );
    expect(commits.sort()).toEqual(manifest.corpus.map((one) => `${one.name} ${one.commit}`).sort());
    expect(sample.map((one) => one.n)).toEqual(Array.from({ length: SIZE }, (_, at) => at + 1));
    expect(sample.filter((one) => one.verdict !== 'right' && one.verdict !== 'wrong')).toEqual([]);
    // A wrong reference says why.
    expect(sample.filter((one) => one.verdict === 'wrong' && one.note === '')).toEqual([]);
    for (const column of ['kind', 'tier', 'origin'] as const) {
      const few = Object.entries(counted(sample.map((one) => one[column]))).filter(([, count]) => count < LEAST);
      expect(few, column).toEqual([]);
    }
    // The reading found none wrong. A later reading that finds one changes this line and the note.
    expect(counted(sample.map((one) => one.verdict))).toEqual({ right: 400 });
  });

  for (const corpus of manifest.corpus) {
    const ofCorpus = sample.filter((one) => one.codebase === corpus.name);
    it.skipIf(!existsSync(join(corpora, corpus.name)))(
      `is reported for ${corpus.name} as it was read`,
      async () => {
        const of = await analysed(corpus);
        const drawn = ofPhase3(of).map((one) => drawnOf(corpus.name, one));
        // One by one: NPSP alone reports more references than a call takes arguments.
        for (const one of drawn) population.push(one);
        const reported = new Map(drawn.map((one) => [identityOf(one), one]));
        const right = ofCorpus.filter((one) => one.verdict === 'right');
        expect(
          right.filter((one) => reported.get(identityOf(one))?.resolution !== one.resolution).map((one) => one.n),
        ).toEqual([]);
        const wrong = ofCorpus.filter((one) => one.verdict === 'wrong');
        expect(wrong.filter((one) => reported.has(identityOf(one))).map((one) => one.n)).toEqual([]);
      },
      300_000,
    );
  }

  it.skipIf(downloaded.length < manifest.corpus.length)(
    'is the draw of the seed from what the analysis reports',
    () => {
      expect(new Set(population.map((one) => one.codebase)).size).toBe(manifest.corpus.length);
      expect(drawSample(population).map(lineOf)).toEqual(sample.map(lineOf));
    },
    300_000,
  );
});
