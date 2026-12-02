/**
 * `orglens impact --base <commit> --head <commit>`: the text a person reads, the JSON a script reads, the snapshot each
 * change is asked about in, and what the command line refuses (decision record 0120).
 *
 * The changes themselves are held against answer key v4 in the engine (`changes-history.test.ts`). Here two commits of
 * the fixture project are asked about through the command line: the second changes the discount of
 * `InvoicePricing.discount(Account)` and deletes two fields of `Invoice__c`. The text and the JSON are held against
 * golden files, with the ids of the commits, the times and the version of the engine written as names.
 */
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commitAll } from './helpers/git.ts';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

const dirs = tempDirs();
afterAll(() => {
  dirs.cleanUp();
});

const FIXTURE = fileURLToPath(new URL('../../../fixtures/billing-sfdx', import.meta.url));
const DEFAULT = 'project/force-app/main/default';

/** The ids of the two commits, and the workspace. */
let dir: string;
let base: string;
let head: string;

beforeAll(() => {
  dir = dirs.next();
  cpSync(FIXTURE, join(dir, 'project'), { recursive: true });
  base = commitAll(join(dir, 'project'), dirs.next());
  const pricing = join(dir, DEFAULT, 'classes/InvoicePricing.cls');
  const before = readFileSync(pricing, 'utf8');
  const after = before.replace("account.Tier__c == 'Gold' ? 0.1 : 0;", "account.Tier__c == 'Gold' ? 0.15 : 0;");
  expect(after).not.toBe(before);
  writeFileSync(pricing, after);
  for (const field of ['Paid_Date__c', 'Unused_Field__c']) {
    rmSync(join(dir, DEFAULT, `objects/Invoice__c/fields/${field}.field-meta.xml`));
  }
  head = commitAll(join(dir, 'project'), dirs.next());
  writeFileSync(
    join(dir, 'orglens.toml'),
    `schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n` +
      `[sources.deployed]\nkind = "git"\nrepo = "project"\nref = "${base}"\n`,
  );
});

/** A text with the ids of the two commits written as names, whole or as the text shows their first characters. */
function named(text: string): string {
  return text
    .replaceAll(base, '<base>')
    .replaceAll(head, '<head>')
    .replaceAll(base.slice(0, 10), '<base>')
    .replaceAll(head.slice(0, 10), '<head>');
}

/** The JSON of a report, with what changes from run to run written as names. */
function stable(data: unknown): string {
  const text = JSON.stringify(
    data,
    (key, value: unknown) => {
      if (key === 'finishedAt' && typeof value === 'string') return '<time>';
      if (key === 'analysedBy' && typeof value === 'string') return '<version>';
      return value;
    },
    2,
  );
  return `${named(text)}\n`;
}

describe('orglens impact --base --head', () => {
  it('names each change, the snapshot it is asked about in, and what refers to it', async () => {
    const shown = await orglens(dir, ['impact', '--source', 'project', '--base', base, '--head', head]);
    expect(shown.stderr).toBe('');
    // The answers are not complete, as for any project that has types not analysed yet, and none may miss something.
    expect(shown.code).toBe(0);
    await expect(named(shown.stdout)).toMatchFileSnapshot('./golden/impact-changes.txt');
  });

  it('gives the answers in JSON, as the schema says', async () => {
    const shown = await orglensJson(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--depth',
      '1',
    ]);
    expect(shown.ok).toBe(true);
    expect(shown.code).toBe(0);
    await expect(stable(shown.data)).toMatchFileSnapshot('./golden/impact-changes.json');
  });

  it('asks about a change in the latest snapshot of another source where that holds it', async () => {
    await orglens(dir, ['snapshot', 'deployed']);
    const shown = await orglensJson(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--in',
      'deployed',
      '--depth',
      '1',
    ]);
    const data = shown.data as {
      in: { source: string } | null;
      changes: { key: string; askedIn: string | null; answer: { snapshot: { source: string } } | null }[];
    };
    expect(data.in?.source).toBe('deployed');
    expect(data.changes.map((change) => [change.key, change.askedIn, change.answer?.snapshot.source ?? null])).toEqual([
      ['ApexClass:invoicepricing', null, null],
      ['ApexClass:invoicepricing#method:discount(account)', 'in', 'deployed'],
      ['CustomField:invoice__c.paid_date__c', 'in', 'deployed'],
      ['CustomField:invoice__c.unused_field__c', 'in', 'deployed'],
    ]);
    const text = await orglens(dir, [
      'impact',
      '--source',
      'project',
      '--base',
      base,
      '--head',
      head,
      '--in',
      'deployed',
    ]);
    expect(text.stdout).toContain(
      'A change that snapshot #5 of "deployed" holds is asked about there, and any other in the snapshot of a commit.',
    );
    expect(text.stdout).toContain('What refers to CustomField:invoice__c.paid_date__c, in snapshot #5 of "deployed":');
  });

  it('says so where the second commit changes nothing', async () => {
    const shown = await orglens(dir, ['impact', '--source', 'project', '--base', head, '--head', head]);
    expect(named(shown.stdout).split('\n').slice(1)).toEqual([
      'The second commit adds, removes and changes no component.',
      '',
    ]);
    expect(shown.code).toBe(0);
  });

  it.each([
    [['impact', 'Invoice__c.Amount__c', '--base', 'main'], 'A component is asked about alone'],
    [['impact'], 'Name the component to ask about, or the two commits'],
    [['impact', '--base', 'main'], '--base and --head are given together'],
    [['impact', '--head', 'main', '--source', 'project'], '--base and --head are given together'],
    [
      ['impact', '--base', 'main', '--head', 'main', '--snapshot', '1'],
      '--snapshot does not go with --base and --head',
    ],
    [['impact', '--base', 'main', '--head', 'main', '--outgoing'], '--outgoing does not go with --base and --head'],
    [['impact', '--base', 'main', '--head', 'main'], 'The workspace declares 2 sources of the kind "git"'],
  ])('refuses %j', async (args, message) => {
    const shown = await orglensJson(dir, args);
    expect(shown.code).toBe(2);
    expect(shown.error).toMatchObject({ code: 'USAGE' });
    expect(shown.error?.message).toContain(message);
  });

  it('refuses a source of another kind, and --in that names the source itself', async () => {
    const other = dirs.next();
    cpSync(FIXTURE, join(other, 'project'), { recursive: true });
    commitAll(join(other, 'project'), dirs.next());
    writeFileSync(
      join(other, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n[sources.prod]\nkind = "org"\n',
    );
    const org = await orglensJson(other, ['impact', '--source', 'prod', '--base', 'main', '--head', 'main']);
    expect([org.code, org.error?.code]).toEqual([2, 'SOURCE_INVALID']);
    const itself = await orglensJson(other, ['impact', '--base', 'main', '--head', 'main', '--in', 'project']);
    expect([itself.code, itself.error?.code]).toEqual([2, 'SOURCE_INVALID']);
    const missing = await orglensJson(other, ['impact', '--base', 'main', '--head', 'main', '--in', 'prod']);
    expect([missing.code, missing.error?.code]).toEqual([2, 'SNAPSHOT_NOT_FOUND']);
  });
});
