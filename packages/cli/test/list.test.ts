/**
 * `orglens list`: the text a person reads, the JSON a script reads, and the exit codes (decision record 0243).
 *
 * Which components a list holds is tested in the engine. Here the fixture project is asked through the command line, and
 * what is printed is held against golden files. A repository always holds what it has, so what the command says where
 * a source has more than its snapshot is asked of a mock org on this machine.
 */
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ListReport } from '@sf-orglens/engine';
import { listLines } from '../src/list-lines.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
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

type Listed = ListReport['components'][number];

const component = (type: string, name: string, more: Partial<Listed> = {}): Listed => ({
  key: `${type}:${name.toLowerCase()}` as Listed['key'],
  type,
  name,
  file: `main/${name}.xml`,
  test: false,
  package: null,
  ...more,
});

/** An answer about a type of a made-up org, to lay out what a test puts in it. */
const report = (type: string, components: readonly Listed[], more: Partial<ListReport> = {}): ListReport => ({
  snapshot: {
    id: 7,
    source: 'prod',
    kind: 'org',
    status: 'complete',
    finishedAt: '2026-12-25T00:00:00.000Z',
    analysedBy: '0.0.0',
  },
  type,
  match: null,
  held: components.length,
  coverage: { listed: components.length, retrieved: components.length, listing: 'ok' },
  complete: true,
  components,
  ...more,
});

describe('orglens list', () => {
  it('prints the components of a type as the golden files say, and the same as JSON that fits the schema', async () => {
    const dir = await fixtureWorkspace();
    const asked: readonly (readonly [readonly string[], string, number])[] = [
      [['ApexTrigger'], 'triggers', 3],
      [['apexclass', '--match', 'batch'], 'classes-with-a-text', 0],
      [['CustomField', '--match', 'Tax'], 'fields-with-a-text', 0],
      [['Layout'], 'layouts', 1],
      [['CustomObject'], 'objects', 0],
      [['ApexClass', '--match', 'no such name'], 'no-name', 0],
    ];
    for (const [args, file, held] of asked) {
      const listed = await orglens(dir, ['list', ...args]);
      expect(listed, file).toMatchObject({ code: 0, stderr: '' });
      await expect(listed.stdout).toMatchFileSnapshot(`./golden/list-${file}.txt`);
      const json = await orglensJson(dir, ['list', ...args]);
      expect(json, file).toMatchObject({ code: 0, command: 'list', ok: true, error: null, data: { complete: true } });
      const data = json.data as ListReport;
      if (held > 0) expect([file, data.held, data.components.length]).toEqual([file, held, held]);
      // The text names every component of the answer, and nothing else in its table.
      const rows = listed.stdout.split('\n').filter((line) => / (?:force-app\/\S.*|no file)$/.test(line));
      expect(rows.length, file).toBe(data.components.length);
      for (const one of data.components) {
        const found = rows.filter(
          (row) => row.startsWith(`${one.name ?? ''} `) && row.endsWith(` ${one.file ?? 'no file'}`),
        );
        expect(found, one.key).toHaveLength(1);
      }
      // A command that the text names is one that works, and shows the first component of the table. Of an object
      // that no file defines, `show` says that it does not show everything.
      const [, command = ''] = / is shown by: orglens (show .*)$/m.exec(listed.stdout) ?? [];
      expect(command !== '', file).toBe(data.components.length > 0);
      if (command === '') continue;
      const [first] = data.components;
      const words = command.match(/"[^"]*"|\S+/g)?.map((word) => word.replace(/^"(.*)"$/, '$1')) ?? [];
      const shown = await orglensJson(dir, words);
      expect(shown, command).toMatchObject({
        code: first?.file === null ? 5 : 0,
        ok: true,
        data: { component: { key: first?.key } },
      });
    }
  });

  it('takes the source and the snapshot as the other questions do', async () => {
    const dir = await fixtureWorkspace();
    const plain = await orglens(dir, ['list', 'Flow']);
    expect(plain).toMatchObject({ code: 0, stderr: '' });
    expect(plain.stdout.split('\n')[0]).toMatch(/^Snapshot #1 of "fixture" holds \d+ components of the type Flow\.$/);
    for (const more of [
      ['--source', 'fixture'],
      ['--snapshot', '1'],
      ['--source', 'fixture', '--snapshot', '1'],
    ]) {
      expect(await orglens(dir, ['list', 'Flow', ...more]), more.join(' ')).toEqual(plain);
    }
    expect(await orglensJson(dir, ['list', 'Flow', '--snapshot', '2'])).toMatchObject({
      code: 2,
      ok: false,
      error: { code: 'SNAPSHOT_NOT_FOUND' },
    });
    expect(await orglensJson(dir, ['list', 'Flow', '--source', 'nowhere'])).toMatchObject({ code: 2, ok: false });
    expect(await orglens(dir, ['list', 'Flow', '--snapshot', 'last'])).toMatchObject({
      code: 2,
      stdout: '',
      stderr: 'error: --snapshot takes the number of a snapshot, and "last" is not one.\n',
    });
    // Without a type there is nothing to list.
    expect(await orglens(dir, ['list'])).toMatchObject({ code: 2, stdout: '' });
  });

  it('refuses a name that is no type and a text that is empty, with the exit code 2', async () => {
    const dir = await fixtureWorkspace();
    expect(await orglens(dir, ['list', 'ApexClas'])).toEqual({
      code: 2,
      stdout: '',
      stderr:
        'error: The snapshot knows no type "ApexClas".\n' +
        'hint: The types with that text in their names: ApexClass.\n',
    });
    const refused = await orglensJson(dir, ['list', 'Nonsense']);
    expect(refused).toMatchObject({
      code: 2,
      command: 'list',
      ok: false,
      data: null,
      error: {
        code: 'TYPE_UNKNOWN',
        message: 'The snapshot knows no type "Nonsense".',
        hint: 'The types of the snapshot are shown by: orglens coverage fixture --snapshot 1',
        details: { type: 'Nonsense', snapshot: 1 },
      },
    });
    // The command the hint names works, and names every type the error lists.
    const coverage = await orglens(dir, ['coverage', 'fixture', '--snapshot', '1']);
    expect(coverage).toMatchObject({ code: 0, stderr: '' });
    const types = refused.error?.details['types'] as readonly string[];
    expect(types.length).toBeGreaterThan(20);
    for (const type of types) expect(coverage.stdout).toMatch(new RegExp(`^${type}\\b`, 'm'));
    expect(await orglens(dir, ['list', 'ApexClass', '--match', ''])).toEqual({
      code: 2,
      stdout: '',
      stderr: 'error: --match takes a text that the names hold, and the text is empty.\n',
    });
  });

  it('lays out what the answer says of the components and of what is missing', () => {
    const lines = (answer: ListReport): string[] => listLines(answer);
    const where = '--source prod --snapshot 7';
    // One component, and several.
    expect(lines(report('ApexClass', [component('ApexClass', 'Kiosk')]))).toEqual([
      'Snapshot #7 of "prod" holds 1 component of the type ApexClass.',
      '',
      'NAME   FILE',
      'Kiosk  main/Kiosk.xml',
      '',
      `What is inside it is shown by: orglens show ApexClass:Kiosk ${where}`,
    ]);
    const several = [component('ApexClass', 'Kiosk'), component('ApexClass', 'KioskTest', { test: true })];
    expect(lines(report('ApexClass', several))).toEqual([
      'Snapshot #7 of "prod" holds 2 components of the type ApexClass.',
      '',
      'NAME       TEST  FILE',
      'Kiosk      no    main/Kiosk.xml',
      'KioskTest  yes   main/KioskTest.xml',
      '',
      `What is inside one of them is shown by: orglens show ApexClass:Kiosk ${where}`,
    ]);
    // A component of a managed package, one without a file, and a name a shell would read as two words.
    const mixed = [
      component('Layout', 'Crate__c-Crate Layout', { file: null }),
      component('Layout', 'kiln__Shelf__c-Shelf Layout', { package: 'kiln' }),
    ];
    expect(lines(report('Layout', mixed, { match: 'layout', held: 9 }))).toEqual([
      'Snapshot #7 of "prod" holds 9 components of the type Layout.',
      '2 have "layout" in their names.',
      '',
      'NAME                         PACKAGE  FILE',
      'Crate__c-Crate Layout        none     no file',
      'kiln__Shelf__c-Shelf Layout  kiln     main/kiln__Shelf__c-Shelf Layout.xml',
      '',
      `What is inside one of them is shown by: orglens show "Layout:Crate__c-Crate Layout" ${where}`,
    ]);
    expect(lines(report('Layout', mixed.slice(0, 1), { match: 'Crate', held: 9 })).slice(0, 2)).toEqual([
      'Snapshot #7 of "prod" holds 9 components of the type Layout.',
      '1 has "Crate" in its name.',
    ]);
    // No name holds the text, and no component of the type at all.
    expect(lines(report('Layout', [], { match: 'Shelf', held: 9 }))).toEqual([
      'Snapshot #7 of "prod" holds 9 components of the type Layout.',
      'None has "Shelf" in its name.',
    ]);
    expect(lines(report('Layout', [], { match: 'Shelf', coverage: null }))).toEqual([
      'Snapshot #7 of "prod" holds no component of the type Layout.',
    ]);
    // What the source has more of, before the table.
    const coverage = `What is missing, and why, is shown by: orglens coverage prod --snapshot 7`;
    const fewer = { listed: 4, retrieved: 1, listing: 'ok' } as const;
    expect(lines(report('ApexClass', several.slice(0, 1), { coverage: fewer, complete: false })).slice(0, 4)).toEqual([
      'Snapshot #7 of "prod" holds 1 component of the type ApexClass.',
      'The source lists 4, and 1 of them is in the snapshot with all its files.',
      coverage,
      '',
    ]);
    expect(
      lines(report('ApexClass', [], { coverage: { listed: 4, retrieved: 0, listing: 'ok' }, complete: false })),
    ).toEqual([
      'Snapshot #7 of "prod" holds no component of the type ApexClass.',
      'The source lists 4, and none of them is in the snapshot with all its files.',
      coverage,
    ]);
    expect(
      lines(report('ApexClass', several, { coverage: { listed: 9, retrieved: 2, listing: 'ok' }, complete: false }))[1],
    ).toBe('The source lists 9, and 2 of them are in the snapshot with all their files.');
    expect(
      lines(
        report('ApexClass', several, { coverage: { listed: 2, retrieved: 2, listing: 'failed' }, complete: false }),
      ).slice(1, 3),
    ).toEqual([
      'The source refused to say which components of the type it has, so it may have more than the snapshot holds.',
      coverage,
    ]);
    expect(
      lines(report('ApexClass', [], { coverage: { listed: 0, retrieved: 0, listing: 'excluded' }, complete: false })),
    ).toEqual([
      'Snapshot #7 of "prod" holds no component of the type ApexClass.',
      'The configuration of the source leaves the type out of its snapshots, so the source was not asked for it.',
      coverage,
    ]);
    expect(
      lines(
        report('StandardValueSet', [], {
          coverage: { listed: 0, retrieved: 0, listing: 'unlistable' },
          complete: false,
        }),
      ),
    ).toEqual([
      'Snapshot #7 of "prod" holds no component of the type StandardValueSet.',
      'Salesforce never says which components of the type an org has, and they are not read yet.',
      coverage,
    ]);
    // A type the source said nothing of, whose components stand in the files of others, misses nothing.
    expect(lines(report('ListView', [component('ListView', 'Crate__c.All')], { coverage: null }))).toEqual([
      'Snapshot #7 of "prod" holds 1 component of the type ListView.',
      '',
      'NAME          FILE',
      'Crate__c.All  main/Crate__c.All.xml',
      '',
      `What is inside it is shown by: orglens show ListView:Crate__c.All ${where}`,
    ]);
    // A component without a name is named by its key, in the table and in the command.
    expect(lines(report('ApexClass', [component('ApexClass', 'Kiosk', { name: null })])).slice(2)).toEqual([
      'NAME             FILE',
      'ApexClass:kiosk  main/Kiosk.xml',
      '',
      `What is inside it is shown by: orglens show ApexClass:kiosk ${where}`,
    ]);
    // A source with a name a shell would split is named in quotes in the commands.
    const spaced = report('ApexClass', several.slice(0, 1), { coverage: fewer, complete: false });
    const named = listLines({ ...spaced, snapshot: { ...spaced.snapshot, source: 'my org' } });
    expect(named.filter((line) => line.includes('orglens '))).toEqual([
      'What is missing, and why, is shown by: orglens coverage "my org" --snapshot 7',
      'What is inside it is shown by: orglens show ApexClass:Kiosk --source "my org" --snapshot 7',
    ]);
  });
});

/** A key pair made for the test. No key is ever kept in the repository. */
const pair = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

describe('orglens list of a snapshot of an org', () => {
  const ORG_ID = '00Dxx0000000001EAA';
  let mock: MockOrg;

  beforeAll(async () => {
    mock = await startMockOrg(pair.publicKey);
  });
  afterAll(async () => {
    await mock.close();
  });
  afterEach(() => {
    mock.withheld = [];
    mock.packaged = [];
    mock.extraTypes = [];
    // The home folder of the test process is an empty folder of its own (tools/vitest-setup.js).
    rmSync(join(homedir(), '.sfdx'), { recursive: true, force: true });
  });

  /** A workspace that declares the mock org as `prod`, with one snapshot of it, which ends with the given code. */
  async function orgWorkspace(code: number, more = ''): Promise<string> {
    mock.classes = {
      Greeter: "public class Greeter {\n    public String greet() { return 'Hello'; }\n}\n",
      GreeterTest: '@IsTest\nprivate class GreeterTest {}\n',
    };
    const dir = dirs.next();
    writeFileSync(
      join(dir, 'orglens.toml'),
      `schema_version = 1\n[sources.prod]\nkind = "org"\norg_id = "${ORG_ID}"\n${more}`,
    );
    const taken = await orglens(dir, ['snapshot', 'prod', '--no-cross-check'], {
      ORGLENS_JWT_PROD_LOGIN_URL: mock.url,
      ORGLENS_JWT_PROD_USERNAME: 'ci@example.com',
      ORGLENS_JWT_PROD_CLIENT_ID: 'client-id',
      ORGLENS_JWT_PROD_KEY: pair.privateKey,
    });
    expect(taken.code, taken.stdout).toBe(code);
    return dir;
  }

  it('ends with 5 and says what is missing where the org has more of the type than the snapshot holds', async () => {
    // The org lists two classes and hands out one. It describes two types it has no component of, and the
    // configuration leaves one of them out.
    mock.withheld = ['GreeterTest'];
    mock.extraTypes = ['Dashboard', 'Report'];
    const dir = await orgWorkspace(5, 'exclude_types = ["Report"]\n');
    const fewer = await orglens(dir, ['list', 'ApexClass']);
    expect(fewer).toMatchObject({ code: 5, stderr: '' });
    await expect(fewer.stdout).toMatchFileSnapshot('./golden/list-fewer.txt');
    expect(await orglensJson(dir, ['list', 'apexclass', '--match', 'greet'])).toMatchObject({
      code: 5,
      ok: true,
      error: null,
      data: {
        type: 'ApexClass',
        held: 1,
        coverage: { listed: 2, retrieved: 1, listing: 'ok' },
        complete: false,
        components: [{ key: 'ApexClass:greeter', name: 'Greeter' }],
      },
    });
    // The command the text names works, and names the class that is missing.
    const [, command = ''] = / is shown by: orglens (coverage .*)$/m.exec(fewer.stdout) ?? [];
    const coverage = await orglens(dir, command.split(' '));
    expect(coverage).toMatchObject({ code: 0, stderr: '' });
    expect(coverage.stdout).toMatch(/NOT_RETRIEVED .* The first: GreeterTest$/m);
    // A type the org knows and has no component of is an empty list, and no error.
    expect(await orglens(dir, ['list', 'dashboard', '--match', 'sales'])).toEqual({
      code: 0,
      stdout: 'Snapshot #1 of "prod" holds no component of the type Dashboard.\n',
      stderr: '',
    });
    expect(await orglensJson(dir, ['list', 'Dashboard'])).toMatchObject({
      code: 0,
      data: {
        type: 'Dashboard',
        held: 0,
        coverage: { listed: 0, retrieved: 0, listing: 'ok' },
        complete: true,
        components: [],
      },
    });
    // A type the configuration leaves out was not asked for.
    expect(await orglens(dir, ['list', 'Report'])).toEqual({
      code: 5,
      stdout:
        'Snapshot #1 of "prod" holds no component of the type Report.\n' +
        'The configuration of the source leaves the type out of its snapshots, so the source was not asked for it.\n' +
        'What is missing, and why, is shown by: orglens coverage prod --snapshot 1\n',
      stderr: '',
    });
    expect(await orglensJson(dir, ['list', 'Report'])).toMatchObject({
      code: 5,
      ok: true,
      data: { held: 0, coverage: { listed: 0, retrieved: 0, listing: 'excluded' }, complete: false },
    });
    // A type the org does not describe is none of the snapshot, and neither is no name at all, though the org has few
    // types.
    for (const none of ['StaticResource', '']) {
      expect(await orglensJson(dir, ['list', none]), none).toMatchObject({
        code: 2,
        ok: false,
        error: {
          code: 'TYPE_UNKNOWN',
          message: `The snapshot knows no type "${none}".`,
          hint: 'The types of the snapshot are shown by: orglens coverage prod --snapshot 1',
          details: { type: none, types: ['ApexClass', 'Dashboard', 'Report'] },
        },
      });
    }
  });

  it('says which components are tests and which are of a managed package', async () => {
    mock.packaged = ['GreeterTest'];
    const dir = await orgWorkspace(0);
    const listed = await orglens(dir, ['list', 'ApexClass']);
    expect(listed).toMatchObject({ code: 0, stderr: '' });
    await expect(listed.stdout).toMatchFileSnapshot('./golden/list-of-an-org.txt');
    expect(await orglensJson(dir, ['list', 'ApexClass', '--match', 'TEST'])).toMatchObject({
      code: 0,
      data: { held: 2, complete: true, components: [{ name: 'GreeterTest', test: true, package: 'pkg' }] },
    });
  });
});
