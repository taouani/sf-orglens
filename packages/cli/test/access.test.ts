/**
 * `orglens access`: the text a person reads, the JSON a script reads, and the exit codes.
 *
 * The answers themselves are tested in the engine. Here the fixture project is asked through the command line,
 * and what is printed is held against golden files.
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { AccessReport } from '@sf-orglens/engine';
import { accessLines } from '../src/commands.ts';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

const dirs = tempDirs();
afterEach(dirs.cleanUp);

const FIXTURE = fileURLToPath(new URL('../../../fixtures/billing-sfdx', import.meta.url));

/**
 * A workspace with a copy of the fixture project as its only source, `fixture`, and one snapshot of it. `change` is
 * handed the folder of the copy before the snapshot is taken.
 */
async function fixtureWorkspace(change?: (project: string) => void): Promise<string> {
  const dir = dirs.next();
  cpSync(FIXTURE, join(dir, 'project'), { recursive: true });
  change?.(join(dir, 'project'));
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
    ['a flow', 'Invoice_Review_Screen', 'flow'],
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

  it('ends with 5 where a class does not parse, since it may read or write the field', async () => {
    const dir = await fixtureWorkspace((project) => {
      const classes = join(project, 'force-app', 'main', 'default', 'classes');
      writeFileSync(join(classes, 'Broken.cls'), 'public with sharing class Broken {\n  void run( {\n}\n');
      writeFileSync(
        join(classes, 'Broken.cls-meta.xml'),
        '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">\n    <apiVersion>65.0</apiVersion>\n    <status>Active</status>\n</ApexClass>\n',
      );
    });
    const shown = await orglens(dir, ['access', 'Invoice__c.Amount__c']);
    expect(shown).toMatchObject({ code: 5, stderr: '' });
    expect(shown.stdout).toContain(
      'The analysis had 1 error: something of an analysed type was not read. See: orglens coverage fixture --snapshot 1',
    );
    expect(await orglensJson(dir, ['access', 'Invoice__c.Amount__c'])).toMatchObject({
      code: 5,
      ok: true,
      data: { complete: false, mayMiss: true, notCovered: { analysisErrors: 1 } },
    });
    // Who is given access to a class does not hang on what code reads or writes: there the error does not count.
    expect(await orglensJson(dir, ['access', 'InvoiceController'])).toMatchObject({
      code: 0,
      data: { mayMiss: false, notCovered: { analysisErrors: 0 } },
    });
  });

  it('says where the analysis kept no keyword of sharing, as one by an older version does, and how to read it again', async () => {
    const dir = await fixtureWorkspace();
    const json = await orglensJson(dir, ['access', 'Invoice__c.Amount__c']);
    const report = json.data as AccessReport;
    // What an analysis made before the keyword was kept gives: no class has `sharing`, and no statement says how it runs.
    const lines = accessLines({
      ...report,
      code: report.code.map((one) => ({ ...one, sharing: null, runs: null, how: null, mark: null })),
    });
    expect(lines).toContain(
      'The analysis of the snapshot kept no keyword of sharing for 15 classes, and no RUNS, as an analysis by an older version of OrgLens does. Analyse it again with: orglens analyse fixture --snapshot 1',
    );
    const rows = lines.filter((line) => line.startsWith('ApexClass:'));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((line) => !/ (yes|no) +unknown +65\.0 /.test(line))).toEqual([]);
  });

  it('says for a flow what the user permissions RunFlow and ManageInteraction give, and lists who holds one', async () => {
    const dir = await fixtureWorkspace((project) => {
      const profile = join(project, 'force-app/main/default/profiles/Billing_Clerk.profile-meta.xml');
      writeFileSync(
        profile,
        readFileSync(profile, 'utf8').replace(
          '</Profile>',
          ['ManageInteraction', 'RunFlow']
            .map((name) => `    <userPermissions>\n        <enabled>true</enabled>\n        <name>${name}</name>\n`)
            .map((entry) => `${entry}    </userPermissions>\n`)
            .concat('</Profile>')
            .join(''),
        ),
      );
    });
    // No profile and no permission set has an entry for this flow, and the answer does not end there.
    const { code, stdout } = await orglens(dir, ['access', 'Invoice_Recalculate']);
    expect(code).toBe(0);
    expect(stdout.split('\n').slice(4)).toEqual([
      'No profile and no permission set grants it by an entry of its own.',
      '',
      'The flow does not restrict who runs it, so each of the user permissions RunFlow ("Run Flows" in Setup) and ManageInteraction ("Manage Flow") lets a user run it without a grant. So does the checkbox "Flow User" of a user, which is kept in the record of the user and not read. 1 profile or permission set holds at least one of the two permissions:',
      'TYPE     NAME           HOLDS',
      'Profile  Billing_Clerk  RunFlow, ManageInteraction',
      '',
    ]);

    const report = (await orglensJson(dir, ['access', 'Invoice_Recalculate'])).data as AccessReport;
    const of = (flow: AccessReport['flow'], more: Partial<AccessReport> = {}): string[] =>
      accessLines({ ...report, flow, ...more });
    const nobody = { withoutGrantLookedFor: { user: [], ofObject: [] }, withoutGrant: [] };
    const unknown = of({ restricted: null, status: null, trigger: null });
    expect(unknown[1]).toBe(
      'The answer is not complete: the snapshot does not tell whether the flow restricts who runs it. The details are below the answer.',
    );
    expect(unknown[6]).toBe(
      'Whether the flow restricts who runs it is not known from the snapshot. If it does not, each of the user permissions RunFlow ("Run Flows" in Setup) and ManageInteraction ("Manage Flow") lets a user run it without a grant. So does the checkbox "Flow User" of a user, which is kept in the record of the user and not read. 1 profile or permission set holds at least one of the two permissions:',
    );
    expect(of({ restricted: true, status: 'Active', trigger: null }, nobody).at(-1)).toBe(
      'The flow restricts who runs it to the profiles and the permission sets that grant it. By the documentation of Salesforce, neither the user permission RunFlow ("Run Flows" in Setup) nor ManageInteraction ("Manage Flow") lets a user run it without such a grant.',
    );
    const triggered = of({ restricted: null, status: 'Active', trigger: 'RecordAfterSave' }, nobody);
    expect(triggered[1]).toMatch(/^The answer is complete: /);
    expect(triggered.at(-1)).toBe(
      'Salesforce starts the flow itself (RecordAfterSave), and not a user, so the answer does not look for who holds the user permission RunFlow ("Run Flows" in Setup) or ManageInteraction ("Manage Flow").',
    );
    // A flow that is not active: the two permissions differ, and the text does not say of the first that it is enough.
    const notActive = (status: string): string =>
      `The flow is not active (${status}). By the documentation of Salesforce, only a user who holds the user permission ManageInteraction ("Manage Flow") can run it while it is not active. `;
    const once =
      'once it is active, each of the user permissions RunFlow ("Run Flows" in Setup) and ManageInteraction ("Manage Flow") lets a user run it without a grant. So does the checkbox "Flow User" of a user, which is kept in the record of the user and not read. ';
    const oneHolds = '1 profile or permission set holds at least one of the two permissions:';
    expect(of({ restricted: false, status: 'Draft', trigger: null })[6]).toBe(
      `${notActive('Draft')}The flow does not restrict who runs it, so ${once}${oneHolds}`,
    );
    expect(of({ restricted: null, status: 'Obsolete', trigger: null }, nobody).at(-1)).toBe(
      `${notActive('Obsolete')}Whether the flow restricts who runs it is not known from the snapshot. If it does not, ${once}No profile and no permission set holds either of the two permissions.`,
    );
    expect(of({ restricted: true, status: 'Draft', trigger: null }, nobody).at(-1)).toBe(
      `${notActive('Draft')}The flow restricts who runs it to the profiles and the permission sets that grant it. By the documentation of Salesforce, neither the user permission RunFlow ("Run Flows" in Setup) nor ManageInteraction ("Manage Flow") lets a user run it without such a grant.`,
    );
  });

  it('says that the answer is about the flow where the name fits its definition too', async () => {
    const dir = await fixtureWorkspace((project) => {
      const folder = join(project, 'force-app/main/default/flowDefinitions');
      mkdirSync(folder);
      writeFileSync(
        join(folder, 'Invoice_Recalculate.flowDefinition-meta.xml'),
        '<FlowDefinition xmlns="http://soap.sforce.com/2006/04/metadata"><activeVersionNumber>1</activeVersionNumber></FlowDefinition>\n',
      );
    });
    const { stdout } = await orglens(dir, ['access', 'Invoice_Recalculate']);
    expect(stdout.split('\n')[1]).toBe(
      'The name also fits FlowDefinition:invoice_recalculate. The answer is about the flow. To ask about the other, name it by its key.',
    );
  });

  it('ends with 2 for a name that no component has', async () => {
    const dir = await fixtureWorkspace();
    const json = await orglensJson(dir, ['access', 'Invoice__c.No_Such_Field__c']);
    expect(json).toMatchObject({ code: 2, ok: false, error: { code: 'COMPONENT_NOT_FOUND' } });
  });
});
