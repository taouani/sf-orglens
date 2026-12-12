/**
 * Holds the analysis of the public codebases to the sample of the correctness gate that was read by hand.
 *
 * `docs/research/gate/reference-sample.tsv` holds 300 references of the seven kinds of the second half of the gate
 * (decision records 0035 and 0148): standard fields, names in texts, lookups, roll-up summaries, inactive validation
 * rules, lookup filters and field tokens. They were drawn with a fixed seed from those the analysis reported for the
 * codebases of `fixtures/corpora.toml` at the commits the file pins (`packages/engine/test/corpora/gate-sample.ts`).
 * Each was read by hand against the source on 12 December 2026, and its verdict is in the file
 * (`docs/research/gate/reference-sample.md`). A reference is known by its place, its two ends, its kind, tier, reader
 * and way, and the file also holds its resolution and its kinds.
 *
 * Without the codebases, the test checks the file: its commits are those the manifest pins, its references are
 * numbered, each has a verdict, each of the seven kinds is in it, and the second reader reads the references the note
 * names. For each codebase that was downloaded (`pnpm run corpora:fetch`), it checks that the analysis still reports
 * every reference of the sample that was found right, with its resolution and its kinds, and none that was found wrong.
 * When all of them were downloaded, it checks that the file is the draw of the seed from what the analysis reports. The
 * draw ranks each reference by a hash of the seed and the reference, so a reference that later work adds or drops moves
 * no other in the ranking: where the draw differs, read the references that came in by hand, and change their lines in
 * the file and in the note. CI does not download the codebases.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analysed, counted, identityOf, manifest, root } from './corpora/apex-proof.ts';
import {
  drawSample,
  GATE_KINDS,
  type OfKinds,
  ofTheGate,
  readGateSample,
  SECOND,
  secondReading,
  SIZE,
} from './corpora/gate-sample.ts';

const corpora = join(root, '.corpora');
const text = readFileSync(join(root, 'docs/research/gate/reference-sample.tsv'), 'utf8');
const sample = readGateSample(text);
const downloaded = manifest.filter((one) => existsSync(join(corpora, one.name)));

/** The numbers of the references the second reader reads, as the note lists them. */
const SECOND_READING = [
  5, 19, 26, 31, 46, 50, 55, 59, 71, 73, 75, 82, 84, 123, 127, 140, 151, 154, 159, 161, 179, 201, 206, 207, 225, 229,
  246, 250, 280, 281,
];

/** A reference as the file holds it, without its number, its verdict and the note. */
const lineOf = (one: { identity: string; resolution: string; kinds: readonly string[] }): string =>
  `${one.identity}\t${one.resolution}\t${one.kinds.join(',')}`;

/** What the analysis reports of each codebase, as the sample is drawn from it, for the check of the draw. */
const population: OfKinds[] = [];

describe('the sample of references of the correctness gate', () => {
  it('was drawn at the commits that the manifest pins, and each reference of it has a verdict', () => {
    const commits = [...text.matchAll(/^# (\S+) ([0-9a-f]{40})$/gm)].map(
      (match) => `${match[1] ?? ''} ${match[2] ?? ''}`,
    );
    expect(commits.sort()).toEqual(manifest.map((one) => `${one.name} ${one.commit}`).sort());
    expect(sample.map((one) => one.n)).toEqual(Array.from({ length: SIZE }, (_, at) => at + 1));
    expect(sample.filter((one) => one.verdict !== 'right' && one.verdict !== 'wrong')).toEqual([]);
    // A wrong reference says why.
    expect(sample.filter((one) => one.verdict === 'wrong' && one.note === '')).toEqual([]);
    // Every kind is in the sample, and no other.
    expect(Object.keys(counted(sample.flatMap((one) => one.kinds))).sort()).toEqual([...GATE_KINDS].sort());
    // The reading found none wrong. A later reading that finds one changes this line and the note.
    expect(counted(sample.map((one) => one.verdict))).toEqual({ right: SIZE });
  });

  it('gives the second reader the references the note lists', () => {
    expect(SECOND_READING).toHaveLength(SECOND);
    expect(secondReading(sample.map(identityOf))).toEqual(SECOND_READING);
  });

  for (const corpus of manifest) {
    const ofCorpus = sample.filter((one) => one.codebase === corpus.name);
    it.skipIf(!existsSync(join(corpora, corpus.name)))(
      `is reported for ${corpus.name} as it was read`,
      async () => {
        const found = ofTheGate(await analysed(corpus));
        // One by one: NPSP alone reports more references than a call takes arguments.
        for (const one of found) population.push(one);
        const reported = new Map(
          found.map((one) => [
            identityOf(one.drawn),
            lineOf({ identity: identityOf(one.drawn), resolution: one.drawn.resolution, kinds: one.kinds }),
          ]),
        );
        const right = ofCorpus.filter((one) => one.verdict === 'right');
        expect(
          right
            .filter(
              (one) =>
                reported.get(identityOf(one)) !==
                lineOf({ identity: identityOf(one), resolution: one.resolution, kinds: one.kinds }),
            )
            .map((one) => one.n),
        ).toEqual([]);
        const wrong = ofCorpus.filter((one) => one.verdict === 'wrong');
        expect(wrong.filter((one) => reported.has(identityOf(one))).map((one) => one.n)).toEqual([]);
      },
      300_000,
    );
  }

  it.skipIf(downloaded.length < manifest.length)(
    'is the draw of the seed from what the analysis reports',
    () => {
      expect(new Set(population.map((one) => one.drawn.codebase)).size).toBe(manifest.length);
      expect(
        drawSample(population).map((one) =>
          lineOf({ identity: identityOf(one.drawn), resolution: one.drawn.resolution, kinds: one.kinds }),
        ),
      ).toEqual(
        sample.map((one) => lineOf({ identity: identityOf(one), resolution: one.resolution, kinds: one.kinds })),
      );
    },
    300_000,
  );
});
