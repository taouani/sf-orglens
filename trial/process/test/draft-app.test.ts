/**
 * The first round of the second part, from the files to the draft, on the reference app that was invented for the trial:
 * the marks by its judged list, and the commands. A change that makes one of the numbers worse shows here.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorkspace } from '../../../packages/engine/src/api/workspace.ts';
import { createRepo } from '../../../packages/engine/test/helpers/git-repo.ts';
import { CHOICES, readAnswers, writeAnswers } from '../src/draft/answers.ts';
import { remove, temporaryFolder } from './helpers.ts';

const TRIAL = join(import.meta.dirname, '..');
const MEASURED = join(TRIAL, 'measured');
const root = temporaryFolder();
const manifest = join(root, 'manifest.yaml');

const command = (name: string, ...given: string[]): { status: number | null; lines: string[] } => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(TRIAL, 'src', name), ...given], {
    encoding: 'utf8',
  });
  return { status, lines: (stdout + stderr).trim().split('\n') };
};

beforeAll(async () => {
  const repo = createRepo(join(root, 'app'));
  cpSync(join(MEASURED, 'reference-sfdx'), repo.dir, { recursive: true });
  repo.commit();
  writeFileSync(
    join(root, 'orglens.toml'),
    'schema_version = 1\n[sources.reference-app]\nkind = "git"\nrepo = "app"\npaths = ["force-app"]\n',
  );
  const workspace = await openWorkspace({ root, env: {} });
  const { snapshot } = await workspace.snapshot('reference-app');
  expect(snapshot.status).toBe('complete');
  cpSync(join(MEASURED, 'manifests/rows'), join(root, 'rows'), { recursive: true });
  cpSync(join(MEASURED, 'keys/reference-app.yaml'), join(root, 'key.yaml'));
  const own = readFileSync(join(MEASURED, 'manifests/reference-app.yaml'), 'utf8')
    .replace(/^workspace: .*$/m, 'workspace: .')
    .replace(/^key: .*$/m, 'key: key.yaml');
  writeFileSync(manifest, own);
}, 120_000);
afterAll(() => {
  remove(root);
});

/** Runs a finder, and gives the marks by a judged list, by their names. */
const marksOf = (finder: 'flows' | 'lifecycles', ...more: string[]): Record<string, string> => {
  const folder = join(root, [finder, ...more].join(''));
  expect(command('run.ts', manifest, '--finder', finder, '--out', folder, ...more).status).toBe(0);
  const { status, lines } = command('marks.ts', '--judged', join(TRIAL, 'judged', `${finder}.csv`), folder);
  expect([status, lines.length]).toEqual([0, 2]);
  const parts = lines[0]?.split(' | ').slice(1) ?? [];
  return Object.fromEntries(parts.map((one) => [one.replace(/ \d.*$/, ''), /\d.*$/.exec(one)?.[0] ?? '']));
};

describe('the reference app', () => {
  it('has these marks with the finder from flows, with and without the lists of words', () => {
    const marks = marksOf('flows');
    expect(marksOf('flows', '--no-words')).toEqual(marks);
    expect(marks).toMatchInlineSnapshot(`
      {
        "A": "1/9 11.1%",
        "B": "7/7 100.0%",
        "C": "9/17 52.9%",
        "entries": "16 (0 not judged)",
        "main record": "12/15 80.0%",
        "of the start itself": "9/16 56.3%",
        "processes first": "5/7 71.4%",
        "readable": "15/16 93.8%",
        "whole": "1/16 6.3%",
      }
    `);
  }, 60_000);

  it('has these marks with the finder from lifecycles', () => {
    expect(marksOf('lifecycles')).toMatchInlineSnapshot(`
      {
        "A": "0/5 0.0%",
        "B": "4/7 57.1%",
        "C": "10/17 58.8%",
        "entries": "5 (0 not judged)",
        "main record": "4/5 80.0%",
        "of the start itself": "10/17 58.8%",
        "processes first": "4/7 57.1%",
        "readable": "3/5 60.0%",
        "whole": "0/5 0.0%",
      }
    `);
  }, 60_000);

  it.each(['flows', 'lifecycles'])(
    'gives a draft that is written again with its own answers, by %s',
    (finder) => {
      const folder = join(root, `again-${finder}`);
      expect(command('run.ts', manifest, '--finder', finder, '--out', folder).status).toBe(0);
      expect(command('draft.ts', folder).status).toBe(0);
      const path = join(folder, 'answers.yaml');
      const before = readFileSync(path, 'utf8');
      expect(command('draft.ts', folder)).toMatchObject({ status: 0 });
      expect(readFileSync(path, 'utf8')).toBe(before);
      // With every question answered, the first choice of each, the next draft asks for less and keeps what was said.
      const filled = readAnswers(path, before).map((one) => ({ ...one, answer: CHOICES[one.asks][0] ?? 'Called so' }));
      writeFileSync(path, writeAnswers(filled));
      expect(command('draft.ts', folder)).toMatchObject({ status: 0 });
      const after = readFileSync(path, 'utf8');
      const kept = readAnswers(path, after).filter(({ answer }) => answer !== null);
      expect(kept).toEqual(filled);
      expect(command('draft.ts', folder)).toMatchObject({ status: 0 });
      expect(readFileSync(path, 'utf8')).toBe(after);
    },
    60_000,
  );

  it('gives a draft whose first part and questions a reader can go through', () => {
    const folder = join(root, 'to-read');
    expect(command('run.ts', manifest, '--finder', 'flows', '--out', folder).status).toBe(0);
    expect(command('draft.ts', folder).status).toBe(0);
    const page = readFileSync(join(folder, 'draft.md'), 'utf8');
    const headings = page.split('\n').filter((line) => /^#{2,4} /.test(line));
    expect(headings.slice(0, headings.indexOf('## Second part'))).toMatchInlineSnapshot(`
      [
        "## At a glance",
        "## First part",
        "### Case",
        "#### Answer Complaint",
        "#### Take Fault Call",
        "### Machine Loan",
        "#### Loan decision",
        "#### Loan machine picker",
        "### Price Request",
        "#### Ask Special Price",
        "#### Take Back Price Request",
        "### Limit Request",
        "#### Limit Raise Approval",
        "### Price Path",
        "#### Set Up Price Path",
        "### Price Step",
        "#### Price Step Decide",
      ]
    `);
  }, 60_000);
});

describe('the search for names of a project', () => {
  it('finds a made-up name in every form that code gives it, and no name of Salesforce', () => {
    const folder = join(root, 'change');
    mkdirSync(join(folder, 'deep'), { recursive: true });
    const file = join(folder, 'deep', 'one.ts');
    const forms = ['AccountId, Case and Status', '"price_request__C.Name"', 'Price_Requests__r', 'const priceRequest'];
    writeFileSync(file, `${forms.join('\n')}\n`);
    const name = 'Price_Request__c';
    expect(command('check-names.ts', manifest, folder)).toEqual({
      status: 1,
      lines: [
        ...[2, 3, 4].map((line) => `${file}:${String(line)}: ${name}`),
        // Both are names of components as well, and a person sees that these are the ones of Salesforce.
        'Words of any text that are names as well, with the number of their lines: Account (1), Case (1)',
        expect.stringMatching(/^\d+ names, 1 files, 3 places found, 2 plain words to look at\.$/) as string,
      ],
    });
    writeFileSync(join(folder, 'priceRequest.ts'), '');
    expect(command('check-names.ts', manifest, join(folder, 'priceRequest.ts')).lines[0]).toContain('(its path)');
    writeFileSync(file, 'nothing of it\n');
    expect(command('check-names.ts', manifest, file).status).toBe(0);
    expect(command('check-names.ts', manifest)).toEqual({
      status: 1,
      lines: ['usage: check-names.ts <manifest.yaml> <file or folder> [...]'],
    });
  }, 60_000);
});
