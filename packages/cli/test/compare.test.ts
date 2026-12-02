/**
 * `orglens compare`: the text a person reads, the JSON a script reads, the sides it finds, and the exit codes.
 *
 * The comparison itself is tested in the engine. Here two snapshots of the fixture project, with a change made in
 * between, are compared through the command line, and what is printed is held against a golden file.
 */
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as Engine from '@sf-orglens/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

const dirs = tempDirs();
afterEach(dirs.cleanUp);

const FIXTURE = fileURLToPath(new URL('../../../fixtures/billing-sfdx', import.meta.url));
const DEFAULT = 'project/force-app/main/default';
const FIELDS = `${DEFAULT}/objects/Invoice__c/fields`;

/** A workspace with a copy of the fixture project as the source `fixture`, and `more` lines of configuration. */
function fixtureWorkspace(more = ''): string {
  const dir = dirs.next();
  cpSync(FIXTURE, join(dir, 'project'), { recursive: true });
  writeFileSync(
    join(dir, 'orglens.toml'),
    `schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n${more}`,
  );
  return dir;
}

async function snapshot(dir: string, source = 'fixture'): Promise<void> {
  const taken = await orglens(dir, ['snapshot', source]);
  expect(taken.stderr).toBe('');
}

/** Replaces a text in a file of the project. */
function edit(dir: string, path: string, from: string, to: string): void {
  const file = join(dir, path);
  const text = readFileSync(file, 'utf8');
  if (!text.includes(from)) throw new Error(`"${from}" is not in ${path}`);
  writeFileSync(file, text.replace(from, to));
}

describe('orglens compare', () => {
  it('prints what a change of the project changes, as its golden file says, and the same as JSON', async () => {
    const dir = fixtureWorkspace();
    await snapshot(dir);
    // A new label, an element Salesforce writes where a file gives none, and one the table does not know.
    edit(
      dir,
      `${FIELDS}/Amount__c.field-meta.xml`,
      '<label>Amount</label>',
      '<label>Total amount</label>\n    <trackTrending>false</trackTrending>\n    <inlineHelpText>The amount.</inlineHelpText>',
    );
    // A query that reads another field.
    edit(dir, `${DEFAULT}/classes/InvoiceService.cls`, 'SELECT Id, Name, Amount__c,', 'SELECT Id, Name, Late_Fee__c,');
    rmSync(join(dir, FIELDS, 'Unused_Field__c.field-meta.xml'));
    writeFileSync(
      join(dir, FIELDS, 'Discount__c.field-meta.xml'),
      '<?xml version="1.0" encoding="UTF-8"?>\n<CustomField xmlns="http://soap.sforce.com/2006/04/metadata">\n    <fullName>Discount__c</fullName>\n    <label>Discount</label>\n    <type>Percent</type>\n    <precision>5</precision>\n    <scale>2</scale>\n</CustomField>\n',
    );
    await snapshot(dir);

    const shown = await orglens(dir, ['compare', 'fixture@1', 'fixture']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    await expect(shown.stdout).toMatchFileSnapshot('./golden/compare-fixture-changed.txt');

    const json = await orglensJson(dir, ['compare', 'fixture@1', 'fixture@2']);
    expect(json).toMatchObject({ code: 0, command: 'compare', ok: true, error: null });
    const data = json.data as Engine.ComparisonReport;
    expect(data.components.map((one) => [one.key, one.change])).toEqual([
      ['ApexClass:invoiceservice', 'changed'],
      ['CustomField:invoice__c.amount__c', 'changed'],
      ['CustomField:invoice__c.discount__c', 'added'],
      ['CustomField:invoice__c.unused_field__c', 'removed'],
    ]);
    // Each changed component of the JSON is in the text.
    for (const component of data.components) expect(shown.stdout).toContain(component.fullName);
    expect(data).toMatchObject({ complete: true, analysis: 'compared', notRead: [], notCompared: [] });
  });

  it('compares a source with itself as the same, and says so', async () => {
    const dir = fixtureWorkspace();
    await snapshot(dir);
    await snapshot(dir);
    const shown = await orglens(dir, ['compare', 'fixture', 'fixture@1']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    const lines = shown.stdout.split('\n');
    expect(lines.slice(0, 5)).toEqual([
      'Snapshot #1 of "fixture" held against snapshot #2 of "fixture".',
      'Both snapshots are complete.',
      'What the analyses found is compared too: both snapshots were analysed by one version of OrgLens.',
      '',
      expect.stringMatching(/^0 changed, 0 added, 0 removed, \d+ the same\.$/) as string,
    ]);
    expect(shown.stdout).not.toContain('Changed:');
    const json = await orglensJson(dir, ['compare', 'fixture', 'fixture@1']);
    expect(json.data).toMatchObject({ complete: true, components: [], notRead: [] });
  });

  it('ends with 5 where a snapshot is partial, and says why', async () => {
    // A folder of the source that does not exist makes each snapshot partial.
    const dir = dirs.next();
    cpSync(FIXTURE, join(dir, 'project'), { recursive: true });
    writeFileSync(
      join(dir, 'orglens.toml'),
      'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\npaths = ["force-app", "missing"]\n',
    );
    await orglens(dir, ['snapshot', 'fixture']);
    const shown = await orglens(dir, ['compare', 'fixture', 'fixture']);
    expect(shown).toMatchObject({ code: 5, stderr: '' });
    expect(shown.stdout.split('\n')[1]).toBe(
      'The comparison is not complete: snapshot #1 of "fixture" is partial. Only what both hold is compared.',
    );
    const json = await orglensJson(dir, ['compare', 'fixture', 'fixture']);
    expect(json).toMatchObject({ code: 5, ok: true, data: { complete: false, first: { status: 'partial' } } });
  });

  it('holds a source named alone against the org it tracks or is a sandbox of', async () => {
    const dir = fixtureWorkspace(
      '[sources.prod]\nkind = "org"\n[sources.uat]\nkind = "sandbox"\nsandbox_of = "prod"\n[sources.repo]\nkind = "git"\nrepo = "project"\ntracks = "uat"\n',
    );
    await snapshot(dir);
    await snapshot(dir, 'repo');
    // The org and the sandbox have no snapshot here: the error names the side the command found.
    for (const [named, against] of [
      ['repo', 'uat'],
      ['repo@1', 'uat'],
      ['uat', 'prod'],
    ]) {
      const json = await orglensJson(dir, ['compare', named ?? '']);
      expect(json).toMatchObject({
        code: 2,
        ok: false,
        error: { code: 'SNAPSHOT_NOT_FOUND', details: { source: against, snapshot: null } },
      });
    }
  });

  it.each([
    [['prod'], 'The source "prod" is an org, which is held against nothing by default. Name both sides.'],
    [['fixture'], 'The source "fixture" tracks no org or sandbox (tracks in orglens.toml). Name both sides.'],
    [['lone'], 'The sandbox "lone" names no org it is a sandbox of (sandbox_of in orglens.toml). Name both sides.'],
    [['fixture@0'], '"fixture@0" is not a side of a comparison.'],
    [['fixture', 'fixture@x'], '"fixture@x" is not a side of a comparison.'],
    [['@3', 'fixture'], '"@3" is not a side of a comparison.'],
  ])('refuses %j as a command line it cannot act on', async (args, message) => {
    const dir = fixtureWorkspace('[sources.prod]\nkind = "org"\n[sources.lone]\nkind = "sandbox"\n');
    const shown = await orglens(dir, ['compare', ...args]);
    expect(shown).toMatchObject({ code: 2, stdout: '' });
    expect(shown.stderr.split('\n')[0]).toBe(`error: ${message}`);
    const json = await orglensJson(dir, ['compare', ...args]);
    expect(json).toMatchObject({ code: 2, ok: false, error: { code: 'USAGE', message } });
  });

  it('refuses a source that is not declared, also where it is named alone', async () => {
    const dir = fixtureWorkspace();
    for (const args of [['nope'], ['nope', 'fixture'], ['fixture', 'nope@2']]) {
      const json = await orglensJson(dir, ['compare', ...args]);
      expect(json).toMatchObject({ code: 2, ok: false, error: { code: 'SOURCE_NOT_FOUND' } });
    }
  });
});
