/**
 * `orglens access`: the text a person reads, the JSON a script reads, and the exit codes.
 *
 * The answers themselves are tested in the engine. Here the fixture project is asked through the command line,
 * and what is printed is held against golden files.
 */
import { cpSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

const dirs = tempDirs();
afterEach(dirs.cleanUp);

const FIXTURE = fileURLToPath(new URL('../../../fixtures/billing-sfdx', import.meta.url));

/** A workspace with a copy of the fixture project as its only source, `fixture`, and one snapshot of it. */
async function fixtureWorkspace(): Promise<string> {
  const dir = dirs.next();
  cpSync(FIXTURE, join(dir, 'project'), { recursive: true });
  writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n');
  const taken = await orglens(dir, ['snapshot', 'fixture']);
  expect(taken.stderr).toBe('');
  return dir;
}

describe('orglens access', () => {
  it.each([
    ['a field that profiles, sets and code read', 'Invoice__c.Amount__c', 'amount'],
    ['an object, of which a muting permission set takes something away', 'Invoice__c', 'object'],
    ['a field that only View All Fields of its object gives', 'Tax_Code__c.Rate__c', 'rate'],
    ['a class', 'InvoiceController', 'class'],
  ])('prints the answer for %s as its golden file says', async (_what, component, file) => {
    const dir = await fixtureWorkspace();
    const shown = await orglens(dir, ['access', component]);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    await expect(shown.stdout).toMatchFileSnapshot(`./golden/access-${file}.txt`);
    // The same answer as JSON, which is checked against the schema.
    const json = await orglensJson(dir, ['access', component]);
    expect(json).toMatchObject({ code: 0, command: 'access', ok: true, error: null });
    const data = json.data as { grants: { name: string }[]; code: { from: string }[] };
    for (const grant of data.grants) expect(shown.stdout).toMatch(new RegExp(` ${grant.name} `));
    expect(shown.stdout.split('\n').filter((line) => /^Apex(Class|Trigger):/.test(line))).toHaveLength(
      data.code.length,
    );
  });

  it('refuses a method of a class with the exit code 2, and names the class to ask about', async () => {
    const dir = await fixtureWorkspace();
    const shown = await orglens(dir, ['access', 'InvoiceController.pay']);
    expect(shown).toMatchObject({ code: 2, stdout: '' });
    expect(shown.stderr).toContain(
      'Access is given to a whole class, not to ApexClass:invoicecontroller#method:pay(id).',
    );
    expect(shown.stderr).toContain('Ask about ApexClass:invoicecontroller.');
    const json = await orglensJson(dir, ['access', 'InvoiceController.pay']);
    expect(json).toMatchObject({
      code: 2,
      command: 'access',
      ok: false,
      data: null,
      error: {
        code: 'ACCESS_NOT_GRANTED',
        details: { component: 'ApexClass:invoicecontroller#method:pay(id)', type: 'ApexClass' },
      },
    });
  });

  it('ends with 2 for a name that no component has', async () => {
    const dir = await fixtureWorkspace();
    const json = await orglensJson(dir, ['access', 'Invoice__c.No_Such_Field__c']);
    expect(json).toMatchObject({ code: 2, ok: false, error: { code: 'COMPONENT_NOT_FOUND' } });
  });
});
