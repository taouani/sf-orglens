/**
 * `compare`: a snapshot held against another, asked through the workspace (decision records 0103, 0114 and 0115).
 *
 * `engines-compare.test.ts` holds the rules of the comparison on sides written for them. Here the workspace finds the
 * two snapshots, and keeps apart what one side holds and the other did not read: a component an org listed and did
 * not hand out, one of a type it did not list, and everything the other side holds where a snapshot has errors of its
 * reading that name no type.
 */
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ComparisonReport } from '../src/api/compare.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { addInventory } from '../src/store/journal.ts';
import { addCoverage, addIssue, addSnapshotFile, ensureSource, insertSnapshot } from '../src/store/snapshots.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(temp.cleanUp);

const T0 = '2026-01-31T09:30:00.000Z';
const META = 'xmlns="http://soap.sforce.com/2006/04/metadata"';
const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';

interface Failure {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

async function failure(run: () => Promise<unknown>): Promise<Failure> {
  try {
    await run();
  } catch (error) {
    return (error as { toJSON: () => Failure }).toJSON();
  }
  throw new Error('did not throw');
}

const classMeta = `${XML}<ApexClass ${META}><apiVersion>62.0</apiVersion><status>Active</status></ApexClass>\n`;
const object = (label: string): string =>
  `${XML}<CustomObject ${META}><label>${label}</label><pluralLabel>${label}s</pluralLabel><sharingModel>ReadWrite</sharingModel></CustomObject>\n`;
const field = (name: string, label: string, more = ''): string =>
  `${XML}<CustomField ${META}><fullName>${name}</fullName><label>${label}</label><type>Number</type><precision>18</precision><scale>2</scale>${more}</CustomField>\n`;

/** The files both sides hold, below the folder of a package in the repository and at the top in the org. */
const BOTH: Readonly<Record<string, string>> = {
  'classes/Same.cls': 'public class Same {}\n',
  'classes/Same.cls-meta.xml': classMeta,
  'objects/Invoice__c/Invoice__c.object-meta.xml': object('Invoice'),
};

/** The files of the repository only, below its folder of a package. */
const REPO_ONLY: Readonly<Record<string, string>> = {
  'classes/RepoOnly.cls': 'public class RepoOnly {}\n',
  'classes/RepoOnly.cls-meta.xml': classMeta,
  // The org listed the page and did not hand it out.
  'pages/Invoices.page': '<apex:page></apex:page>\n',
  'pages/Invoices.page-meta.xml': `${XML}<ApexPage ${META}><apiVersion>62.0</apiVersion><label>Invoices</label></ApexPage>\n`,
  // The org listed the object and did not hand it out, so it does not hold its field either.
  'objects/Gone__c/Gone__c.object-meta.xml': object('Gone'),
  'objects/Gone__c/fields/Kept__c.field-meta.xml': field('Kept__c', 'Kept'),
  // The org refused to list its tabs.
  'tabs/Invoice__c.tab-meta.xml': `${XML}<CustomTab ${META}><customObject>true</customObject><motif>Custom1: Heart</motif></CustomTab>\n`,
};

const AMOUNT_PATH = 'objects/Invoice__c/fields/Amount__c.field-meta.xml';

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))('a comparison with %s', (driverName, driver) => {
  const env = { ORGLENS_SQLITE_DRIVER: driverName };

  /** Writes files below a folder. */
  function write(dir: string, files: Readonly<Record<string, string>>): void {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
  }

  function inStore<T>(database: string, work: (store: Store) => T): T {
    const store = openStore({ path: database, driver });
    try {
      return store.write(() => work(store));
    } finally {
      store.close();
    }
  }

  /**
   * A workspace with a repository `repo` that tracks the org `prod`, and one snapshot of the repository. The org is
   * read by nothing here: its snapshots are written into the database as a snapshot of an org stores its files.
   */
  async function setUp(): Promise<{ database: string; workspace: Workspace }> {
    const root = temp.next();
    const project = join(root, 'project');
    write(project, {
      'sfdx-project.json': JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }] }),
    });
    const files = { ...BOTH, ...REPO_ONLY, [AMOUNT_PATH]: field('Amount__c', 'Total') };
    write(join(project, 'force-app/main/default'), files);
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.repo]\nkind = "git"\nrepo = "project"\ntracks = "prod"\n[sources.prod]\nkind = "org"\n',
    );
    const workspace = await openWorkspace({ root, env });
    await workspace.snapshot('repo');
    return { database: join(root, '.orglens', 'orglens.db'), workspace };
  }

  /**
   * A snapshot of the org: the files both sides hold, a class of its own, and the field with the given label and an
   * element Salesforce writes where a file gives none. It listed the page and the object `Gone__c` and did not hand
   * them out, and refused to list its tabs. `more` adds to it.
   */
  function orgSnapshot(
    database: string,
    {
      status = 'complete',
      label = 'Amount',
      more = () => undefined,
    }: {
      readonly status?: 'complete' | 'partial';
      readonly label?: string;
      readonly more?: (store: Store, id: number) => void;
    } = {},
  ): number {
    return inStore(database, (store) => {
      const id = insertSnapshot(store, {
        sourceId: ensureSource(store, { name: 'prod', kind: 'org', createdAt: T0 }),
        status,
        startedAt: T0,
        finishedAt: T0,
        engineVersion: '0.0.0',
        apiVersion: '66.0',
        gitCommit: null,
      });
      const files = {
        ...BOTH,
        'classes/OrgOnly.cls': 'public class OrgOnly {}\n',
        'classes/OrgOnly.cls-meta.xml': classMeta,
        [AMOUNT_PATH]: field('Amount__c', label, '<externalId>false</externalId>'),
      };
      for (const [path, text] of Object.entries(files)) addSnapshotFile(store, id, path, Buffer.from(text));
      const coverage = (type: string, listed: number, retrieved: number, listing: 'ok' | 'failed' = 'ok'): void => {
        addCoverage(store, id, { type, listed, retrieved, analysed: 0, listing, note: null });
      };
      coverage('ApexClass', 2, 2);
      coverage('ApexPage', 1, 0);
      coverage('CustomObject', 2, 1);
      coverage('CustomField', 1, 1);
      coverage('CustomTab', 0, 0, 'failed');
      addInventory(
        store,
        id,
        [
          { type: 'ApexPage', fullName: 'Invoices' },
          { type: 'CustomObject', fullName: 'Gone__c' },
        ].map((item) => ({
          ...item,
          salesforceId: null,
          lastModifiedAt: null,
          namespacePrefix: null,
          manageableState: null,
        })),
      );
      more(store, id);
      return id;
    });
  }

  /** What a test compares of a report: the change of each component, and what is not read, by key. */
  const outline = (report: ComparisonReport): unknown => ({
    complete: report.complete,
    analysis: report.analysis,
    components: report.components.map((one) => [one.key, one.change]),
    notRead: report.notRead.map((one) => [one.key, one.heldBy, one.reason]),
  });

  it('holds a repository against its org, and keeps apart what the org did not read', async () => {
    const { database, workspace } = await setUp();
    const org = orgSnapshot(database);
    await workspace.analyse('prod', { snapshot: org });
    const report = await workspace.compare({ source: 'prod' }, { source: 'repo' });
    expect(report.first).toEqual({
      id: org,
      source: 'prod',
      kind: 'org',
      status: 'complete',
      finishedAt: T0,
      commit: null,
      analysedBy: expect.any(String) as string,
      readErrors: 0,
      analysisErrors: 0,
      filesNotPlaced: 0,
    });
    expect(report.second).toMatchObject({ id: 1, source: 'repo', kind: 'git', status: 'complete' });
    expect(outline(report)).toEqual({
      complete: true,
      analysis: 'compared',
      components: [
        ['ApexClass:orgonly', 'removed'],
        ['ApexClass:repoonly', 'added'],
        ['CustomField:invoice__c.amount__c', 'changed'],
      ],
      notRead: [
        ['ApexPage:invoices', 'second', 'notRetrieved'],
        ['CustomField:gone__c.kept__c', 'second', 'notRetrieved'],
        ['CustomObject:gone__c', 'second', 'notRetrieved'],
        ['CustomTab:invoice__c', 'second', 'typeNotRead'],
      ],
    });
    // The field differs by its label. The element the org adds is explained by the table, and listed all the same.
    const amount = report.components.find((one) => one.key === 'CustomField:invoice__c.amount__c');
    expect(amount?.files).toEqual([
      {
        first: AMOUNT_PATH,
        second: `force-app/main/default/${AMOUNT_PATH}`,
        differences: [
          {
            type: 'CustomField',
            at: 'externalId',
            element: 'externalId',
            change: 'removed',
            first: 'false',
            second: null,
            explained: { element: 'externalId', source: 'docs/research/phase-0/real-org.md#3', confirmedBy: null },
            mayBeDefault: false,
          },
          {
            type: 'CustomField',
            at: 'label',
            element: 'label',
            change: 'changed',
            first: 'Amount',
            second: 'Total',
            explained: null,
            mayBeDefault: false,
          },
        ],
      },
    ]);
    expect(report.types).toEqual([
      { type: 'ApexClass', same: 1, sameButForDefaults: 0, changed: 0, added: 1, removed: 1, notRead: 0 },
      { type: 'ApexPage', same: 0, sameButForDefaults: 0, changed: 0, added: 0, removed: 0, notRead: 1 },
      { type: 'CustomField', same: 0, sameButForDefaults: 0, changed: 1, added: 0, removed: 0, notRead: 1 },
      { type: 'CustomObject', same: 1, sameButForDefaults: 0, changed: 0, added: 0, removed: 0, notRead: 1 },
      { type: 'CustomTab', same: 0, sameButForDefaults: 0, changed: 0, added: 0, removed: 0, notRead: 1 },
    ]);
    expect(report.notCompared).toEqual([]);

    // The other way round, the sides change places, and so does what the repository holds alone.
    const back = await workspace.compare({ source: 'repo' }, { source: 'prod', snapshot: org });
    expect(outline(back)).toMatchObject({
      components: [
        ['ApexClass:orgonly', 'added'],
        ['ApexClass:repoonly', 'removed'],
        ['CustomField:invoice__c.amount__c', 'changed'],
      ],
      notRead: [
        ['ApexPage:invoices', 'first', 'notRetrieved'],
        ['CustomField:gone__c.kept__c', 'first', 'notRetrieved'],
        ['CustomObject:gone__c', 'first', 'notRetrieved'],
        ['CustomTab:invoice__c', 'first', 'typeNotRead'],
      ],
    });
  });

  it('counts a component the same where the table of defaults explains every difference, and lists it', async () => {
    const { database, workspace } = await setUp();
    const org = orgSnapshot(database, { label: 'Total' });
    await workspace.analyse('prod', { snapshot: org });
    const report = await workspace.compare({ source: 'prod' }, { source: 'repo' });
    const amount = report.components.find((one) => one.key === 'CustomField:invoice__c.amount__c');
    expect(amount).toMatchObject({ change: 'same', mayBeDefault: false, references: [], analysed: [] });
    expect(amount?.files.flatMap((file) => file.differences.map((one) => [one.at, one.explained?.element]))).toEqual([
      ['externalId', 'externalId'],
    ]);
    expect(report.types.find((type) => type.type === 'CustomField')).toEqual({
      type: 'CustomField',
      same: 1,
      sameButForDefaults: 1,
      changed: 0,
      added: 0,
      removed: 0,
      notRead: 1,
    });
  });

  it('compares only the files where a side is not analysed, or two versions analysed them', async () => {
    const { database, workspace } = await setUp();
    const org = orgSnapshot(database);
    const files = await workspace.compare({ source: 'prod' }, { source: 'repo' });
    expect(files.first.analysedBy).toBeNull();
    expect(outline(files)).toMatchObject({ complete: true, analysis: 'notAnalysed' });
    await workspace.analyse('prod', { snapshot: org });
    inStore(database, (store) =>
      store.run("UPDATE snapshot_analysis SET engine_version = '0.0.0-older' WHERE snapshot_id = ?", org),
    );
    const other = await workspace.compare({ source: 'prod' }, { source: 'repo' });
    expect(other.first.analysedBy).toBe('0.0.0-older');
    expect(outline(other)).toMatchObject({ complete: true, analysis: 'otherEngines' });
    // The files are compared as before: the same components differ.
    expect(other.components).toEqual(files.components);
  });

  it('is not complete where a snapshot is partial, and keeps apart all it may lack for errors that name no type', async () => {
    const { database, workspace } = await setUp();
    const org = orgSnapshot(database, {
      status: 'partial',
      more: (store, id) => {
        addIssue(store, id, {
          severity: 'error',
          code: 'RESOLVE_FAILED',
          message: 'A file could not be read as metadata.',
          componentKey: null,
          details: { at: 'classes' },
        });
        // A class without its file of metadata belongs to no component.
        addSnapshotFile(store, id, 'classes/Alone.cls', Buffer.from('public class Alone {}\n'));
      },
    });
    await workspace.analyse('prod', { snapshot: org });
    const report = await workspace.compare({ source: 'prod' }, { source: 'repo' });
    expect(report.first).toMatchObject({ status: 'partial', readErrors: 1, filesNotPlaced: 1 });
    // The analysis of the org found the file that belongs to no component.
    expect(report.first.analysisErrors).toBeGreaterThan(0);
    expect(outline(report)).toEqual({
      complete: false,
      analysis: 'compared',
      components: [
        ['ApexClass:orgonly', 'removed'],
        ['CustomField:invoice__c.amount__c', 'changed'],
      ],
      notRead: [
        ['ApexClass:repoonly', 'second', 'readErrors'],
        ['ApexPage:invoices', 'second', 'notRetrieved'],
        ['CustomField:gone__c.kept__c', 'second', 'notRetrieved'],
        ['CustomObject:gone__c', 'second', 'notRetrieved'],
        ['CustomTab:invoice__c', 'second', 'typeNotRead'],
      ],
    });
  });

  it('compares the fixture project with itself as the same, and finds the snapshots it is asked for', async () => {
    const root = temp.next();
    cpSync(join(FIXTURES_DIR, 'billing-sfdx'), join(root, 'project'), { recursive: true });
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n[sources.prod]\nkind = "org"\n',
    );
    const workspace = await openWorkspace({ root, env });
    expect(await failure(() => workspace.compare({ source: 'fixture' }, { source: 'fixture' }))).toMatchObject({
      code: 'SNAPSHOT_NOT_FOUND',
      message: 'There is no snapshot of the source "fixture" yet.',
    });
    await workspace.snapshot('fixture');
    await workspace.snapshot('fixture');
    for (const [first, second] of [
      [undefined, undefined],
      [1, 2],
      [2, 1],
      [1, 1],
    ] as const) {
      const report = await workspace.compare(
        { source: 'fixture', snapshot: first },
        { source: 'fixture', snapshot: second },
      );
      expect(outline(report)).toEqual({ complete: true, analysis: 'compared', components: [], notRead: [] });
      expect([report.first.id, report.second.id]).toEqual([first ?? 2, second ?? 2]);
      expect(report.types.reduce((sum, type) => sum + type.same, 0)).toBeGreaterThan(150);
      expect(report.types.every((type) => type.changed + type.added + type.removed + type.notRead === 0)).toBe(true);
    }
    expect(await failure(() => workspace.compare({ source: 'nope' }, { source: 'fixture' }))).toMatchObject({
      code: 'SOURCE_NOT_FOUND',
    });
    expect(await failure(() => workspace.compare({ source: 'fixture' }, { source: 'nope' }))).toMatchObject({
      code: 'SOURCE_NOT_FOUND',
    });
    expect(await failure(() => workspace.compare({ source: 'prod' }, { source: 'fixture' }))).toMatchObject({
      code: 'SNAPSHOT_NOT_FOUND',
      message: 'There is no snapshot of the source "prod" yet.',
    });
    expect(
      await failure(() => workspace.compare({ source: 'fixture', snapshot: 7 }, { source: 'fixture' })),
    ).toMatchObject({ code: 'SNAPSHOT_NOT_FOUND', message: 'The source "fixture" has no snapshot 7.' });
  });
});
