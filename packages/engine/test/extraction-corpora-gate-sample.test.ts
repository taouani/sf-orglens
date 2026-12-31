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
 * numbered, each has a verdict, each of the seven kinds is in it, and the table of the note for the second reader lists
 * the references the second seed draws, each with its place, a link to it at the pinned commit, its two ends, kind, tier,
 * way and kinds as the file holds them. For each codebase that was downloaded (`pnpm run corpora:fetch`), it checks that the analysis still reports
 * every reference of the sample that was found right, with its resolution and its kinds, and none that was found wrong.
 * When all of them were downloaded, it checks that the file is the draw of the seed from what the analysis reports. The
 * draw ranks each reference by a hash of the seed and the reference, so a reference that later work adds or drops moves
 * no other in the ranking, though it can move the last reference each of its kinds took and the last of the sample: where
 * the draw differs, read the references that came in by hand, and change their lines in the file and in the note. The
 * references that decision records from 0257 on added are held apart from the draw (`isAddedSince`): they are too many
 * to draw the sample again for each. CI does not download the codebases.
 *
 * Since 13 December 2026 a repository is analysed with the model of the standard objects (decision record 0187). The
 * sample was drawn without it, and the model adds references, which can take a rank before one of the sample, and moves
 * tiers, which the rank hashes: so the draw is held against the analysis without the model, as it was drawn, and what
 * the analysis reports against the analysis with it, by the place, the ends, the kind, the reader and the way of each
 * reference, with its resolution and its kinds and the tier that `TIERS_WITH_THE_MODEL` gives it where the model moved
 * it, and the tier of the file otherwise (decision record 0188).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConfidenceTier } from '../src/core/references.ts';
import { analysed, AS_DRAWN, counted, type Drawn, identityOf, manifest, placeOf, root } from './corpora/apex-proof.ts';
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

/** The numbers of the references the second reader reads, as the table of the note lists them. */
const note = readFileSync(join(root, 'docs/research/gate/reference-sample.md'), 'utf8');
const ofTheSecondReader = note.slice(note.indexOf('\n## The second reader\n'), note.indexOf('\n## The search'));
const SECOND_READING = [...ofTheSecondReader.matchAll(/^\| (\d+) \|/gm)].map((match) => Number(match[1]));

/** A reference as the file holds it, without its number, its verdict and the note. */
const lineOf = (one: { identity: string; resolution: string; kinds: readonly string[] }): string =>
  `${one.identity}\t${one.resolution}\t${one.kinds.join(',')}`;

/**
 * The references of the sample whose tier the model of the standard objects moved, by their number, with their tier
 * with the model (decision record 0188). Each is a standard field of a standard object that the model holds, read in
 * Apex outside a text, or named by a token, and was `probable` because no file of the codebase defines it. Of the 30 the
 * second reader reads, these are numbers 5, 19, 147, 150 and 250.
 */
const TIERS_WITH_THE_MODEL: Readonly<Record<number, ConfidenceTier>> = Object.fromEntries(
  [
    4, 18, 20, 27, 28, 31, 32, 34, 61, 89, 96, 111, 122, 127, 130, 139, 149, 151, 154, 160, 163, 168, 171, 175, 176,
    214, 215, 216, 222, 223, 238, 239, 240, 241, 250, 261, 268, 269,
  ].map((n) => [n, 'confirmed']),
);

/** A reference as the analysis with the model reports it, with the tier given. */
const reportedAs = (one: Drawn, tier: string, kinds: readonly string[]): string =>
  `${placeOf(one)}\t${tier}\t${one.resolution}\t${kinds.join(',')}`;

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
    // Each tier the model moved is of a reference of the sample, and another than the one it was drawn with.
    expect(
      Object.entries(TIERS_WITH_THE_MODEL)
        .filter(([n, tier]) => sample[Number(n) - 1]?.tier === tier || sample[Number(n) - 1] === undefined)
        .map(([n]) => n),
    ).toEqual([]);
  });

  it('gives the second reader the references the note lists', () => {
    expect(ofTheSecondReader).toContain('| n | Where |');
    expect(SECOND_READING).toHaveLength(SECOND);
    expect(secondReading(sample.map(identityOf))).toEqual(SECOND_READING);
    // Each line of the table says what the file says of the reference, with a link to its line at the pinned commit.
    for (const [, n, line] of ofTheSecondReader.matchAll(/^\| (\d+) \| (.*)$/gm)) {
      const one = sample[Number(n) - 1];
      const commit = manifest.find((corpus) => corpus.name === one?.codebase)?.commit;
      expect(one, n).toBeDefined();
      if (one === undefined || commit === undefined) continue;
      const place = `${one.file.slice(one.file.lastIndexOf('/') + 1)}:${String(one.line)}:${String(one.column)}`;
      for (const part of [
        `${one.codebase}, [${place}](https://github.com/`,
        `/blob/${commit}/`,
        `#L${String(one.line)})`,
        `| \`${one.from}\` | ${one.kind} | \`${one.to}\` | ${one.tier} | ${one.via} |`,
      ])
        expect(line, n).toContain(part);
    }
  });

  for (const corpus of manifest) {
    const ofCorpus = sample.filter((one) => one.codebase === corpus.name);
    it.skipIf(!existsSync(join(corpora, corpus.name)))(
      `is reported for ${corpus.name} as it was read`,
      async () => {
        // The draw is held against the analysis without the model, as the sample was drawn.
        // One by one: NPSP alone reports more references than a call takes arguments.
        const asDrawn = await analysed(corpus, AS_DRAWN);
        for (const one of ofTheGate(asDrawn)) population.push(one);
        // No reference is reported twice, the same in everything it says (decision record 0259).
        const said = asDrawn.analysis.components.flatMap((one) => one.references.map((of) => JSON.stringify(of)));
        const seen = new Set<string>();
        expect(said.filter((one) => seen.size === seen.add(one).size)).toEqual([]);
        const found = ofTheGate(await analysed(corpus));
        const reported = new Set(found.map((one) => reportedAs(one.drawn, one.drawn.tier, one.kinds)));
        const places = new Set(found.map((one) => placeOf(one.drawn)));
        const right = ofCorpus.filter((one) => one.verdict === 'right');
        expect(
          right
            .filter((one) => !reported.has(reportedAs(one, TIERS_WITH_THE_MODEL[one.n] ?? one.tier, one.kinds)))
            .map((one) => one.n),
        ).toEqual([]);
        const wrong = ofCorpus.filter((one) => one.verdict === 'wrong');
        expect(wrong.filter((one) => places.has(placeOf(one))).map((one) => one.n)).toEqual([]);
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
