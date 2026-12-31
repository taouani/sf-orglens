/**
 * Reads the public codebases of `fixtures/corpora.toml` and compares the
 * components and their files with what the resolver of Salesforce finds
 * when it reads the same folders from disk itself.
 *
 * The same comparison on the fixture project is in
 * `sources-resolve.test.ts`, and that one runs everywhere.
 *
 * The codebases are not part of this repository. A codebase that was not
 * downloaded (`pnpm run corpora:fetch`) is skipped, so the test needs no
 * network. CI does not download them.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';
import { readLocalSource } from '../src/sources/local.ts';
import { libraryFiles, libraryReading } from './helpers/library-reading.ts';

const root = join(import.meta.dirname, '../../..');
const corpora = join(root, '.corpora');
const manifest = parse(readFileSync(join(root, 'fixtures/corpora.toml'), 'utf8')) as {
  corpus: { name: string; paths: string[] }[];
};

describe('the public codebases', () => {
  for (const { name, paths } of manifest.corpus) {
    // A codebase that is not there shows in the report of the run as skipped, not as passed.
    it.skipIf(!existsSync(join(corpora, name)))(
      `reads ${name} to the components and the files the resolver of Salesforce finds`,
      async () => {
        const reading = await readLocalSource(corpora, {
          kind: 'git',
          name,
          description: null,
          repo: name,
          ref: null,
          paths,
          tracks: null,
          orgDefinitions: false,
        });
        const ours = new Set(reading.components.map((component) => `${component.type}:${component.fullName}`));
        const theirs = libraryReading(join(corpora, name), reading.dirs);

        expect(theirs.size).toBeGreaterThan(100);
        expect([...ours].filter((one) => !theirs.has(one))).toEqual([]);
        expect([...theirs.keys()].filter((one) => !ours.has(one))).toEqual([]);
        // The files that are stored are the files the library names, no more and no fewer.
        expect(reading.tree.files).toEqual(libraryFiles(theirs));
        // Every file that is stored belongs to a component, and nothing failed to resolve.
        expect(reading.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
      },
      120_000,
    );
  }
});
