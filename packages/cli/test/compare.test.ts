/**
 * `orglens compare`: the text a person reads, the JSON a script reads, the sides it finds, and the exit codes.
 *
 * The comparison itself is tested in the engine. Here two snapshots of the fixture project, with a change made in
 * between, are compared through the command line, and what is printed is held against a golden file. A repository
 * is held against a snapshot of a mock org on this machine. What the command line cannot make happen, such as a
 * snapshot that is not analysed, is shown by a report of the engine that is changed on its way to the text.
 */
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as Engine from '@sf-orglens/engine';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

/** How a test changes the report of the engine before the command line reads it. `null`: it does not. */
const reports = vi.hoisted(() => ({
  change: null as ((report: Engine.ComparisonReport) => Engine.ComparisonReport) | null,
}));

vi.mock('@sf-orglens/engine', async (original) => {
  const engine = await original<typeof Engine>();
  return {
    ...engine,
    openWorkspace: async (locator?: Engine.WorkspaceLocator): Promise<Engine.Workspace> => {
      const workspace = await engine.openWorkspace(locator);
      const change = reports.change;
      if (change === null) return workspace;
      return {
        ...workspace,
        compare: async (first, second, query) => change(await workspace.compare(first, second, query)),
      };
    },
  };
});

/** A key pair made for the test. No key is ever kept in the repository. */
const pair = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const dirs = tempDirs();
let mock: MockOrg;
beforeAll(async () => {
  mock = await startMockOrg(pair.publicKey);
});
afterAll(async () => {
  await mock.close();
});
afterEach(() => {
  reports.change = null;
  mock.withheld = [];
  mock.packaged = [];
  mock.extraFiles = {};
  // The home folder of the test process is an empty folder of its own (tools/vitest-setup.js).
  rmSync(join(homedir(), '.sfdx'), { recursive: true, force: true });
  dirs.cleanUp();
});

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

/** Takes a snapshot of a source. `--full` takes one also where the source did not change (decision record 0215). */
async function snapshot(dir: string, source = 'fixture', ...options: string[]): Promise<void> {
  const taken = await orglens(dir, ['snapshot', source, ...options]);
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

  it('lists with --access what each profile, permission set and group gains and loses, as its golden file says', async () => {
    const dir = fixtureWorkspace();
    await snapshot(dir);
    // The clerk turns View All Data on and no longer edits the amount, the viewer reads the due date, the muting
    // permission set takes the delete away too, and the group no longer holds the viewer.
    edit(
      dir,
      `${DEFAULT}/profiles/Billing_Clerk.profile-meta.xml`,
      '<userLicense>Salesforce</userLicense>',
      '<userLicense>Salesforce</userLicense>\n    <userPermissions>\n        <enabled>true</enabled>\n        <name>ViewAllData</name>\n    </userPermissions>',
    );
    edit(
      dir,
      `${DEFAULT}/profiles/Billing_Clerk.profile-meta.xml`,
      '<editable>true</editable>\n        <field>Invoice__c.Amount__c</field>',
      '<editable>false</editable>\n        <field>Invoice__c.Amount__c</field>',
    );
    edit(
      dir,
      `${DEFAULT}/permissionsets/Invoice_Viewer.permissionset-meta.xml`,
      '    <fieldPermissions>',
      '    <fieldPermissions>\n        <editable>false</editable>\n        <field>Invoice__c.Due_Date__c</field>\n        <readable>true</readable>\n    </fieldPermissions>\n    <fieldPermissions>',
    );
    edit(
      dir,
      `${DEFAULT}/mutingpermissionsets/Invoice_No_Create.mutingpermissionset-meta.xml`,
      '<allowDelete>false</allowDelete>',
      '<allowDelete>true</allowDelete>',
    );
    edit(
      dir,
      `${DEFAULT}/permissionsetgroups/Billing_Team.permissionsetgroup-meta.xml`,
      '    <permissionSets>Invoice_Viewer</permissionSets>\n',
      '',
    );
    await snapshot(dir);

    const shown = await orglens(dir, ['compare', 'fixture@1', 'fixture', '--access']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    await expect(shown.stdout).toMatchFileSnapshot('./golden/compare-access.txt');
    // Without the option, nothing of it is shown.
    expect((await orglens(dir, ['compare', 'fixture@1', 'fixture'])).stdout).not.toContain('Access of');

    const json = await orglensJson(dir, ['compare', 'fixture@1', 'fixture@2', '--access']);
    expect(json).toMatchObject({ code: 0, command: 'compare', ok: true, error: null });
    const { access } = json.data as Engine.ComparisonReport;
    expect(access).toMatchObject({ compared: true, complete: true, outside: 0, notRead: 0 });
    expect(access?.holders.map((holder) => [holder.key, holder.grants.map((grant) => grant.key)])).toEqual([
      ['Profile:billing_clerk', ['CustomField:invoice__c.amount__c']],
      ['PermissionSet:invoice_viewer', ['CustomField:invoice__c.due_date__c']],
      ['MutingPermissionSet:invoice_no_create', ['CustomObject:invoice__c']],
    ]);
    expect(access?.holders[0]?.userPermissions).toEqual({ gained: ['ViewAllData'], lost: [] });
    expect(access?.groups).toEqual([
      {
        key: 'PermissionSetGroup:billing_team',
        name: 'Billing_Team',
        change: 'changed',
        gained: [],
        lost: [{ key: 'PermissionSet:invoice_viewer', name: 'Invoice_Viewer' }],
      },
    ]);
    expect((await orglensJson(dir, ['compare', 'fixture@1', 'fixture@2'])).data).toMatchObject({ access: null });
  });

  it('lists an inner class that a class adds once, without the members that come with it', async () => {
    const dir = fixtureWorkspace();
    await snapshot(dir);
    edit(
      dir,
      `${DEFAULT}/classes/InvoiceBatch.cls`,
      '    public void finish(',
      '    class Extra {\n        void go() { }\n        void stop() { }\n    }\n\n    public void finish(',
    );
    await snapshot(dir);
    const shown = await orglens(dir, ['compare', 'fixture@1', 'fixture@2']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    expect(shown.stdout).toContain('ApexClass:invoicebatch (InvoiceBatch): only its parts differ\n');
    expect(shown.stdout).toContain('  part only in #2: ApexClass:invoicebatch#inner:extra\n');
    expect(shown.stdout).not.toContain('#inner:extra/');
  });

  it('compares a source with itself as the same, and says so', async () => {
    const dir = fixtureWorkspace();
    await snapshot(dir);
    await snapshot(dir, 'fixture', '--full');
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
    expect(json.data).toMatchObject({
      first: { id: 2, orgId: null },
      second: { id: 1, orgId: null },
      complete: true,
      components: [],
      notRead: [],
    });
  });

  it('says where two snapshots of one source are of two orgs, as those of a sandbox before and after its refresh', async () => {
    const dir = fixtureWorkspace();
    await snapshot(dir);
    await snapshot(dir, 'fixture', '--full');
    // The engine takes such snapshots of a sandbox (decision record 0109); a repository stands in for it here.
    const orgs = ['00Dxx0000000001EAA', '00Dxx0000000002EAA'] as const;
    reports.change = (report) => ({
      ...report,
      first: { ...report.first, orgId: orgs[0] },
      second: { ...report.second, orgId: orgs[1] },
    });
    const shown = await orglens(dir, ['compare', 'fixture@1', 'fixture@2']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    expect(shown.stdout.split('\n').slice(0, 3)).toEqual([
      'Snapshot #2 of "fixture" held against snapshot #1 of "fixture".',
      `The two snapshots are of two orgs, ${orgs[0]} and ${orgs[1]}: the source took a new org between them, as a sandbox does after its refresh.`,
      'Both snapshots are complete.',
    ]);
    // The same org in 15 characters is one org, and where one side has no org, no two orgs are named.
    for (const second of [orgs[0].slice(0, 15), null]) {
      reports.change = (report) => ({
        ...report,
        first: { ...report.first, orgId: orgs[0] },
        second: { ...report.second, orgId: second },
      });
      expect((await orglens(dir, ['compare', 'fixture@1', 'fixture@2'])).stdout).not.toContain('two orgs');
    }
  });

  it('names no two orgs where two sources are compared, such as a sandbox and its org', async () => {
    const dir = fixtureWorkspace('[sources.repo]\nkind = "git"\nrepo = "project"\n');
    await snapshot(dir);
    await snapshot(dir, 'repo');
    reports.change = (report) => ({
      ...report,
      first: { ...report.first, orgId: '00Dxx0000000001EAA' },
      second: { ...report.second, orgId: '00Dxx0000000002EAA' },
    });
    const shown = await orglens(dir, ['compare', 'fixture', 'repo']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    expect(shown.stdout.split('\n').slice(0, 2)).toEqual([
      'Snapshot #2 of "repo" held against snapshot #1 of "fixture".',
      'Both snapshots are complete.',
    ]);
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

  it('holds a repository named alone against a snapshot of its org, and sets apart what the org did not hand out', async () => {
    const dir = dirs.next();
    const classMeta =
      '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">\n    <apiVersion>66.0</apiVersion>\n    <status>Active</status>\n</ApexClass>\n';
    const files: Record<string, string> = {
      'sfdx-project.json': JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }] }),
      'force-app/main/default/classes/Greeter.cls':
        "public class Greeter {\n    public String greet() { return 'Hi'; }\n}\n",
      // The org lists the class of its package and does not hand it out. The repository holds it without the prefix.
      'force-app/main/default/classes/Widget.cls': 'public class Widget {}\n',
      'force-app/main/default/classes/RepoOnly.cls': 'public class RepoOnly {}\n',
    };
    for (const name of ['Greeter', 'Widget', 'RepoOnly'])
      files[`force-app/main/default/classes/${name}.cls-meta.xml`] = classMeta;
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, 'project', path)), { recursive: true });
      writeFileSync(join(dir, 'project', path), text);
    }
    writeFileSync(
      join(dir, 'orglens.toml'),
      `schema_version = 1\n[sources.prod]\nkind = "org"\norg_id = "${mock.orgId}"\n[sources.repo]\nkind = "git"\nrepo = "project"\ntracks = "prod"\n`,
    );
    mock.classes = {
      Greeter: "public class Greeter {\n    public String greet() { return 'Hello'; }\n}\n",
      GreeterTest: '@IsTest\nprivate class GreeterTest {}\n',
      pkg__Widget: 'public class Widget {}\n',
    };
    mock.packaged = ['pkg__Widget'];
    mock.withheld = ['pkg__Widget'];
    mock.dependencies = [];
    const env = {
      ORGLENS_JWT_PROD_LOGIN_URL: mock.url,
      ORGLENS_JWT_PROD_USERNAME: 'ci@example.com',
      ORGLENS_JWT_PROD_CLIENT_ID: 'client-id',
      ORGLENS_JWT_PROD_KEY: pair.privateKey,
    };
    expect(await orglens(dir, ['snapshot', 'prod'], env)).toMatchObject({ code: 0 });
    await snapshot(dir, 'repo');

    const shown = await orglens(dir, ['compare', 'repo']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    await expect(shown.stdout).toMatchFileSnapshot('./golden/compare-org-repo.txt');
    const json = await orglensJson(dir, ['compare', 'repo']);
    expect(json).toMatchObject({
      code: 0,
      data: { first: { source: 'prod', kind: 'org', status: 'complete' }, second: { source: 'repo', kind: 'git' } },
    });
    const data = json.data as Engine.ComparisonReport;
    expect(data.notRead).toEqual([
      { key: 'ApexClass:widget', type: 'ApexClass', fullName: 'Widget', heldBy: 'second', reason: 'notRetrieved' },
    ]);
    expect(data.components.map((one) => [one.key, one.change])).toEqual([
      ['ApexClass:greeter', 'changed'],
      ['ApexClass:greetertest', 'removed'],
      ['ApexClass:repoonly', 'added'],
    ]);
  });

  it('says where a translation differs, which the chunks alone can make it do (record 0154)', async () => {
    const dir = dirs.next();
    const translation = (entries: string): string =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<Translations xmlns="http://soap.sforce.com/2006/04/metadata">${entries}</Translations>\n`;
    const tab = '<customTabs><label>Factures</label><name>Invoice__c</name></customTabs>';
    const objectTranslation = (label: string): string =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<CustomObjectTranslation xmlns="http://soap.sforce.com/2006/04/metadata"><nameFieldLabel>${label}</nameFieldLabel></CustomObjectTranslation>\n`;
    const files: Record<string, string> = {
      'sfdx-project.json': JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }] }),
      'force-app/main/default/classes/Greeter.cls': 'public class Greeter {}\n',
      'force-app/main/default/classes/Greeter.cls-meta.xml':
        '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">\n    <apiVersion>66.0</apiVersion>\n    <status>Active</status>\n</ApexClass>\n',
      'force-app/main/default/translations/fr.translation-meta.xml': translation(tab),
      'force-app/main/default/objectTranslations/Invoice__c-fr/Invoice__c-fr.objectTranslation-meta.xml':
        objectTranslation('Facture'),
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, 'project', path)), { recursive: true });
      writeFileSync(join(dir, 'project', path), text);
    }
    writeFileSync(
      join(dir, 'orglens.toml'),
      `schema_version = 1\n[sources.prod]\nkind = "org"\norg_id = "${mock.orgId}"\n[sources.repo]\nkind = "git"\nrepo = "project"\ntracks = "prod"\n`,
    );
    mock.classes = { Greeter: 'public class Greeter {}\n' };
    // The org hands out the translation with an entry more, as a retrieve that asks for more than the tab would.
    mock.extraFiles = {
      'translations/fr.translation': translation(
        `<customLabels><label>Montant</label><name>Amount</name></customLabels>${tab}`,
      ),
      'objectTranslations/Invoice__c-fr.objectTranslation': objectTranslation('Numéro'),
    };
    mock.dependencies = [];
    const env = {
      ORGLENS_JWT_PROD_LOGIN_URL: mock.url,
      ORGLENS_JWT_PROD_USERNAME: 'ci@example.com',
      ORGLENS_JWT_PROD_CLIENT_ID: 'client-id',
      ORGLENS_JWT_PROD_KEY: pair.privateKey,
    };
    expect(await orglens(dir, ['snapshot', 'prod'], env)).toMatchObject({ code: 0 });
    await snapshot(dir, 'repo');

    const shown = await orglens(dir, ['compare', 'repo']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    expect(shown.stdout).toContain(
      '\n2 components that differ are translations (CustomObjectTranslation 1, Translations 1). As far as is known, an org hands out a translation with only the entries of what else its retrieve asks for, so a snapshot of an org can hold one otherwise for the chunks it was retrieved in alone, and such a difference may be none.\n',
    );
    const json = await orglensJson(dir, ['compare', 'repo']);
    const data = json.data as Engine.ComparisonReport;
    expect(data.components.map((one) => [one.key, one.change])).toEqual([
      ['CustomObjectTranslation:invoice__c-fr', 'changed'],
      ['Translations:fr', 'changed'],
    ]);
    expect(data.retrieveDependent).toEqual([
      { type: 'CustomObjectTranslation', components: 1 },
      { type: 'Translations', components: 1 },
    ]);

    // Two snapshots of the repository, between which the translation changed: the line is not there.
    writeFileSync(
      join(dir, 'project/force-app/main/default/translations/fr.translation-meta.xml'),
      translation('<customTabs><label>Les factures</label><name>Invoice__c</name></customTabs>'),
    );
    await snapshot(dir, 'repo');
    const repo = await orglensJson(dir, ['compare', `repo@${String(data.second.id)}`, 'repo']);
    expect((repo.data as Engine.ComparisonReport).components.map((one) => [one.key, one.change])).toEqual([
      ['Translations:fr', 'changed'],
    ]);
    expect((repo.data as Engine.ComparisonReport).retrieveDependent).toEqual([]);
    const alone = await orglens(dir, ['compare', `repo@${String(data.second.id)}`, 'repo']);
    expect(alone).toMatchObject({ code: 0, stderr: '' });
    expect(alone.stdout).toContain('Translations ');
    expect(alone.stdout).not.toContain('As far as is known');
  });

  it('names a snapshot that is not analysed once, and the two versions that analysed two', async () => {
    const dir = fixtureWorkspace();
    await snapshot(dir);
    reports.change = (report) => ({
      ...report,
      analysis: 'notAnalysed',
      first: { ...report.first, analysedBy: null },
      second: { ...report.second, analysedBy: null },
    });
    const alone = await orglens(dir, ['compare', 'fixture', 'fixture']);
    expect(alone.stdout.split('\n')[2]).toBe(
      'Only the files are compared: snapshot #1 of "fixture" is not analysed. To analyse it, run orglens analyse fixture --snapshot 1.',
    );
    reports.change = (report) => ({
      ...report,
      analysis: 'otherEngines',
      first: { ...report.first, analysedBy: '0.1.0-next.2' },
      second: { ...report.second, analysedBy: '0.1.0-next.3' },
    });
    const two = await orglens(dir, ['compare', 'fixture', 'fixture']);
    expect(two.stdout.split('\n')[2]).toBe(
      'Only the files are compared: the two snapshots were analysed by two versions of OrgLens, 0.1.0-next.2 and 0.1.0-next.3, which may find other references in the same files. orglens analyse analyses a snapshot again with this version.',
    );
  });

  it('shows at most 20 names of a type and 10 differences of a file, counts the rest, and names what has no key', async () => {
    const dir = fixtureWorkspace();
    await snapshot(dir);
    const difference = (at: string, explained: boolean): Engine.ComparisonDifference => ({
      type: 'CustomField',
      at,
      element: at,
      change: 'changed',
      first: 'one',
      second: 'two',
      explained: explained
        ? { kind: 'default', element: at, source: 'docs/research/phase-0/real-org.md#3', confirmedBy: null }
        : null,
      mayBeDefault: false,
    });
    const component = (
      name: string,
      change: Engine.ComparisonComponent['change'],
      differences: readonly Engine.ComparisonDifference[] = [],
    ): Engine.ComparisonComponent => ({
      key: `CustomField:invoice__c.${name.toLowerCase()}` as Engine.ComparisonComponent['key'],
      type: 'CustomField',
      fullName: `Invoice__c.${name}`,
      change,
      files: differences.length === 0 ? [] : [{ first: 'a.field-meta.xml', second: 'a.field-meta.xml', differences }],
      references: [],
      analysed: [],
      parts: [],
      itself: change !== 'same',
      mayBeDefault: false,
    });
    reports.change = (report) => ({
      ...report,
      types: report.types.map((type) =>
        type.type === 'CustomField'
          ? { ...type, changed: 1, added: 25, sameButForDefaults: 1, sameButForReferences: 22 }
          : type,
      ),
      components: [
        component('Changed__c', 'changed', [
          ...Array.from({ length: 12 }, (_, at) => difference(`element${String(at + 10)}`, false)),
          difference('trackTrending', true),
          {
            ...difference('fieldPermissions', true),
            explained: {
              kind: 'outside',
              element: 'fieldPermissions',
              source: 'docs/research/phase-4/real-org.md#3',
              confirmedBy: null,
            },
          },
        ]),
        component('Defaults__c', 'same', [difference('trackTrending', true)]),
        // At most 20 of the components that are the same and hold references are listed.
        ...Array.from({ length: 22 }, (_, at) => ({
          ...component(`Referring${String(at + 10)}__c`, 'same'),
          references: [
            {
              side: 'second' as const,
              from: `CustomField:invoice__c.referring${String(at + 10)}__c` as Engine.ComparisonComponent['key'],
              to: 'CustomField:invoice__c.amount__c',
              kind: 'reads' as const,
              op: null,
            },
          ],
        })),
        ...Array.from({ length: 25 }, (_, at) => component(`New${String(at + 10)}__c`, 'added')),
        {
          key: 'ApexClass:invoiceservice' as Engine.ComparisonComponent['key'],
          type: 'ApexClass',
          fullName: 'InvoiceService',
          change: 'changed',
          files: [],
          references: [],
          analysed: [
            { side: 'first', key: 'ApexClass:invoiceservice#method:old()' as Engine.ComparisonComponent['key'] },
          ],
          parts: [
            { key: 'ApexClass:invoiceservice#method:old()' as Engine.ComparisonComponent['key'], change: 'removed' },
            { key: 'ApexClass:invoiceservice#method:run()' as Engine.ComparisonComponent['key'], change: 'changed' },
          ],
          itself: false,
          mayBeDefault: false,
        },
        {
          key: 'CustomLabels:customlabels' as Engine.ComparisonComponent['key'],
          type: 'CustomLabels',
          fullName: 'CustomLabels',
          change: 'changed',
          files: [],
          references: [],
          analysed: [],
          parts: [
            { key: 'CustomLabel:overdue' as Engine.ComparisonComponent['key'], change: 'changed' },
            { key: 'CustomLabel:thanks' as Engine.ComparisonComponent['key'], change: 'removed' },
          ],
          itself: false,
          mayBeDefault: false,
        },
      ],
      notCompared: [{ side: 'second', type: 'ApexClass', fullName: 'Odd' }],
    });
    const lines = (await orglens(dir, ['compare', 'fixture', 'fixture'])).stdout.split('\n');
    expect(lines).toContain(
      '1 component of those that are the same has files that differ only where the table of defaults explains it: what Salesforce writes where a file gives nothing or works out itself, and entries of permissions that give nothing or that an org holds for what the other side does not define.',
    );
    expect(lines).toContain(
      '22 components of those that are the same hold references that the analysis of one side found and that of the other not, listed below. A reference can differ where what it names differs, and does not make a component changed.',
    );
    const referring = lines.indexOf('The same, with references on one side only:');
    expect(lines.slice(referring, referring + 3)).toEqual([
      'The same, with references on one side only:',
      'CustomField:invoice__c.referring10__c (Invoice__c.Referring10__c)',
      '  reference only in #1: CustomField:invoice__c.referring10__c reads CustomField:invoice__c.amount__c',
    ]);
    expect(lines.slice(referring + 39, referring + 42)).toEqual([
      'CustomField:invoice__c.referring29__c (Invoice__c.Referring29__c)',
      '  reference only in #1: CustomField:invoice__c.referring29__c reads CustomField:invoice__c.amount__c',
      'and 2 more: --json lists them all',
    ]);
    // A file that holds parts is changed with them, and names them (decision record 0118).
    const labels = lines.indexOf('CustomLabels:customlabels (CustomLabels): only its parts differ');
    expect(lines.slice(labels, labels + 3)).toEqual([
      'CustomLabels:customlabels (CustomLabels): only its parts differ',
      '  part that differs: CustomLabel:overdue',
      '  part only in #1: CustomLabel:thanks',
    ]);
    // So does a class with its members, each named once (decision record 0119).
    const service = lines.indexOf('ApexClass:invoiceservice (InvoiceService): only its parts differ');
    expect(lines.slice(service, service + 4)).toEqual([
      'ApexClass:invoiceservice (InvoiceService): only its parts differ',
      '  part only in #1: ApexClass:invoiceservice#method:old()',
      '  part that differs: ApexClass:invoiceservice#method:run()',
      'CustomLabels:customlabels (CustomLabels): only its parts differ',
    ]);
    expect(lines).toContain('    element19: "one" -> "two"');
    expect(lines).not.toContain('    element20: "one" -> "two"');
    expect(lines).toContain('    and 2 more: --json lists them all');
    // What the table explains is said by kind.
    expect(lines).toContain(
      '    and 2 differences that the table of defaults explains: what Salesforce writes where a file gives nothing (1), entries of permissions of an org for what the other side does not define (1)',
    );
    expect(lines.slice(-3)).toEqual([
      '1 component has a name that no key can hold, and is not compared:',
      '  ApexClass Odd (in #1)',
      '',
    ]);
    expect(lines.find((line) => line.startsWith('  CustomField (25): '))).toMatch(
      /^ {2}CustomField \(25\): Invoice__c\.New10__c, .*, Invoice__c\.New29__c, and 5 more$/,
    );
  });

  it('refuses a source that is not declared, also where it is named alone', async () => {
    const dir = fixtureWorkspace();
    for (const args of [['nope'], ['nope', 'fixture'], ['fixture', 'nope@2']]) {
      const json = await orglensJson(dir, ['compare', ...args]);
      expect(json).toMatchObject({ code: 2, ok: false, error: { code: 'SOURCE_NOT_FOUND' } });
    }
  });
});
