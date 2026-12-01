/**
 * Holds the analysis of the public codebases to the sample of references of Phase 3 that was read by hand.
 *
 * `docs/research/phase-3/reference-sample.tsv` holds 400 references of Apex, of the Lightning components and
 * Visualforce pages, and of the Apex actions of flows, drawn with a fixed seed from those the analysis reported for
 * the codebases of `fixtures/corpora.toml` at the commits the file pins, at least 25 of each kind, tier and reader
 * (`packages/engine/test/corpora/apex-proof.ts`). Each was read by hand against the source on 1 December 2026, and
 * its verdict is in the file (`docs/research/phase-3/public-codebases.md`). This test checks that the sample was
 * drawn at the commits the manifest pins, and that the analysis still reports every reference of the sample that was
 * found right and none that was found wrong. When the analysis moves one of them, check it by hand again, and change
 * its line in the file and in the note.
 *
 * The codebases are not part of this repository. A codebase that was not downloaded (`pnpm run corpora:fetch`) is
 * skipped, so that part of the test needs no network. CI does not download them.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';
import { analysed, drawnOf, identityOf, LEAST, ofPhase3, readSample, SIZE } from './corpora/apex-proof.ts';

const root = join(import.meta.dirname, '../../..');
const corpora = join(root, '.corpora');
const manifest = parse(readFileSync(join(root, 'fixtures/corpora.toml'), 'utf8')) as {
  corpus: { name: string; commit: string; paths: string[] }[];
};
const text = readFileSync(join(root, 'docs/research/phase-3/reference-sample.tsv'), 'utf8');
const sample = readSample(text);

const counted = (values: readonly string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
};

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
    expect(counted(sample.map((one) => one.verdict))).toEqual({ right: 400 });
  });

  for (const corpus of manifest.corpus) {
    const ofCorpus = sample.filter((one) => one.codebase === corpus.name);
    it.skipIf(!existsSync(join(corpora, corpus.name)))(
      `is reported for ${corpus.name} as it was read`,
      async () => {
        const of = await analysed(corpus);
        const reported = new Set(ofPhase3(of).map((one) => identityOf(drawnOf(corpus.name, one))));
        const right = ofCorpus.filter((one) => one.verdict === 'right');
        expect(right.filter((one) => !reported.has(identityOf(one))).map((one) => one.n)).toEqual([]);
        const wrong = ofCorpus.filter((one) => one.verdict === 'wrong');
        expect(wrong.filter((one) => reported.has(identityOf(one))).map((one) => one.n)).toEqual([]);
      },
      300_000,
    );
  }
});
