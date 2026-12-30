/**
 * `compare`: a snapshot held against another, asked through the workspace (decision records 0103, 0114 and 0115).
 *
 * `engines-compare.test.ts` holds the rules of the comparison on sides written for them. Here the workspace finds the
 * two snapshots, and keeps apart what one side holds and the other did not read: a component an org listed and did
 * not hand out, also under a name it comes back with, one of a type it did not list, one of a type an error of its
 * reading names, and everything the other side holds where a snapshot has errors of its reading that name no type.
 */
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ComparisonReport } from '../src/api/compare.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { engineVersion } from '../src/core/version.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { getBlob, putBlob } from '../src/store/blobs.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { addInventory } from '../src/store/journal.ts';
import { readResolution } from '../src/store/resolution.ts';
import {
  addCoverage,
  addIssue,
  addSnapshotFile,
  ensureSource,
  insertSnapshot,
  readSnapshot,
  snapshotTree,
  type SnapshotIssue,
} from '../src/store/snapshots.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(temp.cleanUp);

const T0 = '2026-01-31T09:30:00.000Z';
const ORG_ID = '00Dxx0000000001EAA';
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
  async function setUp(
    more: Readonly<Record<string, string>> = {},
  ): Promise<{ database: string; workspace: Workspace }> {
    const root = temp.next();
    const project = join(root, 'project');
    write(project, {
      'sfdx-project.json': JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }] }),
    });
    const files = { ...BOTH, ...REPO_ONLY, [AMOUNT_PATH]: field('Amount__c', 'Total'), ...more };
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
        sourceId: ensureSource(store, { name: 'prod', kind: 'org', createdAt: T0, orgId: ORG_ID }),
        status,
        startedAt: T0,
        finishedAt: T0,
        engineVersion: '0.0.0',
        apiVersion: '66.0',
        orgId: ORG_ID,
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
      orgId: ORG_ID,
      commit: null,
      analysedBy: expect.any(String) as string,
      definitionsFrom: null,
      readErrors: 0,
      readErrorTypes: [],
      analysisErrors: 0,
      filesNotPlaced: 0,
      componentsNotPlaced: 0,
    });
    expect(report.second).toMatchObject({ id: 1, source: 'repo', kind: 'git', status: 'complete', orgId: null });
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
            explained: {
              kind: 'default',
              element: 'externalId',
              source: 'docs/research/phase-0/real-org.md#3',
              confirmedBy: 40,
            },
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
      {
        type: 'ApexClass',
        same: 1,
        sameButForDefaults: 0,
        sameButForReferences: 0,
        changed: 0,
        added: 1,
        removed: 1,
        notRead: 0,
      },
      {
        type: 'ApexPage',
        same: 0,
        sameButForDefaults: 0,
        sameButForReferences: 0,
        changed: 0,
        added: 0,
        removed: 0,
        notRead: 1,
      },
      {
        type: 'CustomField',
        same: 0,
        sameButForDefaults: 0,
        sameButForReferences: 0,
        changed: 1,
        added: 0,
        removed: 0,
        notRead: 1,
      },
      {
        type: 'CustomObject',
        same: 1,
        sameButForDefaults: 0,
        sameButForReferences: 0,
        changed: 0,
        added: 0,
        removed: 0,
        notRead: 1,
      },
      {
        type: 'CustomTab',
        same: 0,
        sameButForDefaults: 0,
        sameButForReferences: 0,
        changed: 0,
        added: 0,
        removed: 0,
        notRead: 1,
      },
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

  it('names the translations that may differ for the chunks alone, where a side is of an org (record 0154)', async () => {
    const tabs = (entries: string): string => `${XML}<Translations ${META}>${entries}</Translations>\n`;
    const tab = (label: string): string => `<customTabs><label>${label}</label><name>Invoice__c</name></customTabs>`;
    const objectTranslation = (label: string): string =>
      `${XML}<CustomObjectTranslation ${META}><nameFieldLabel>${label}</nameFieldLabel></CustomObjectTranslation>\n`;
    const OBJECT_TRANSLATION = 'objectTranslations/Invoice__c-fr/Invoice__c-fr.objectTranslation-meta.xml';
    const { database, workspace } = await setUp({
      'translations/fr.translation-meta.xml': tabs(tab('Factures')),
      [OBJECT_TRANSLATION]: objectTranslation('Facture'),
    });
    // The org hands out the translation with an entry more, as a retrieve that asks for more than the tab would.
    const org = orgSnapshot(database, {
      more: (store, id) => {
        const files = {
          'translations/fr.translation-meta.xml': tabs(
            `<customLabels><label>Montant</label><name>Amount</name></customLabels>${tab('Factures')}`,
          ),
          [OBJECT_TRANSLATION]: objectTranslation('Numéro'),
          // A part the org does not list: its retrieve asked for the field with the translation of the object.
          'objectTranslations/Invoice__c-fr/Amount__c.fieldTranslation-meta.xml': `${XML}<CustomFieldTranslation ${META}><label>Montant</label><name>Amount__c</name></CustomFieldTranslation>\n`,
        };
        for (const [path, text] of Object.entries(files)) addSnapshotFile(store, id, path, Buffer.from(text));
      },
    });
    await workspace.analyse('prod', { snapshot: org });
    const report = await workspace.compare({ source: 'prod' }, { source: 'repo' });
    expect(report.components.map((one) => [one.key, one.change])).toEqual([
      ['ApexClass:orgonly', 'removed'],
      ['ApexClass:repoonly', 'added'],
      ['CustomField:invoice__c.amount__c', 'changed'],
      ['CustomFieldTranslation:invoice__c-fr.amount__c', 'removed'],
      ['CustomObjectTranslation:invoice__c-fr', 'changed'],
      ['Translations:fr', 'changed'],
    ]);
    // The translation of the field comes with that of the object, and counts where only one side holds it.
    expect(report.retrieveDependent).toEqual([
      { type: 'CustomFieldTranslation', components: 1 },
      { type: 'CustomObjectTranslation', components: 1 },
      { type: 'Translations', components: 1 },
    ]);
    // The other way round as well: the class the org holds alone is no translation.
    const back = await workspace.compare({ source: 'repo' }, { source: 'prod', snapshot: org });
    expect(back.retrieveDependent).toEqual(report.retrieveDependent);

    // Two snapshots of the repository hold what the files hold: a change of a translation there is one.
    write(join(dirname(database), '..', 'project', 'force-app/main/default'), {
      'translations/fr.translation-meta.xml': tabs(tab('Les factures')),
    });
    await workspace.snapshot('repo');
    const repo = await workspace.compare({ source: 'repo', snapshot: 1 }, { source: 'repo' });
    expect(repo.components.map((one) => [one.key, one.change])).toEqual([['Translations:fr', 'changed']]);
    expect(repo.retrieveDependent).toEqual([]);

    // A snapshot of the org that retrieved its translations again with what they translate holds them whatever its
    // chunks were (decision record 0161): a difference is one. The note counts the translations.
    const retrieved = (translations: number | null) => (store: Store, id: number) => {
      addIssue(store, id, {
        severity: 'info',
        code: 'ACCESS_RETRIEVED',
        message: 'ACCESS_RETRIEVED of the test.',
        componentKey: null,
        details: { asked: 1, granted: 9, ...(translations === null ? {} : { translations }) },
      });
    };
    const whole = orgSnapshot(database, {
      more: (store, id) => {
        const files = {
          'translations/fr.translation-meta.xml': tabs(tab('Les factures')),
          [OBJECT_TRANSLATION]: objectTranslation('Numéro'),
        };
        for (const [path, text] of Object.entries(files)) addSnapshotFile(store, id, path, Buffer.from(text));
        retrieved(2)(store, id);
      },
    });
    await workspace.analyse('prod', { snapshot: whole });
    const both = await workspace.compare({ source: 'prod', snapshot: whole }, { source: 'repo' });
    expect(both.components.map((one) => one.key)).toContain('CustomObjectTranslation:invoice__c-fr');
    expect(both.retrieveDependent).toEqual([]);
    // Against the snapshot whose translations are as its chunks gave them, the differences may be of the chunks.
    const chunked = await workspace.compare({ source: 'prod', snapshot: whole }, { source: 'prod', snapshot: org });
    expect(chunked.retrieveDependent).toEqual([
      { type: 'CustomFieldTranslation', components: 1 },
      { type: 'Translations', components: 1 },
    ]);
    // A note of an earlier version, which does not count the translations, and a translation that did not come back.
    for (const more of [
      retrieved(null),
      (store: Store, id: number) => {
        retrieved(2)(store, id);
        addIssue(store, id, {
          severity: 'warning',
          code: 'TRANSLATIONS_INCOMPLETE',
          message: 'TRANSLATIONS_INCOMPLETE of the test.',
          componentKey: null,
          details: { types: ['CustomObjectTranslation'] },
        });
      },
    ]) {
      const earlier = orgSnapshot(database, {
        more: (store, id) => {
          addSnapshotFile(store, id, 'translations/fr.translation-meta.xml', Buffer.from(tabs(tab('Les factures'))));
          addSnapshotFile(store, id, OBJECT_TRANSLATION, Buffer.from(objectTranslation('Facture')));
          more(store, id);
        },
      });
      await workspace.analyse('prod', { snapshot: earlier });
      const against = await workspace.compare(
        { source: 'prod', snapshot: earlier },
        { source: 'prod', snapshot: whole },
      );
      expect(against.retrieveDependent).toEqual([{ type: 'CustomObjectTranslation', components: 1 }]);
    }
    // A translation of another type that did not come back says nothing of the translation of the object.
    const otherType = orgSnapshot(database, {
      more: (store, id) => {
        addSnapshotFile(store, id, 'translations/fr.translation-meta.xml', Buffer.from(tabs(tab('Les factures'))));
        addSnapshotFile(store, id, OBJECT_TRANSLATION, Buffer.from(objectTranslation('Facture')));
        retrieved(2)(store, id);
        addIssue(store, id, {
          severity: 'warning',
          code: 'TRANSLATIONS_INCOMPLETE',
          message: 'TRANSLATIONS_INCOMPLETE of the test.',
          componentKey: null,
          details: { types: ['Translations'] },
        });
      },
    });
    await workspace.analyse('prod', { snapshot: otherType });
    const narrowed = await workspace.compare(
      { source: 'prod', snapshot: otherType },
      { source: 'prod', snapshot: whole },
    );
    expect(narrowed.components.map((one) => one.key)).toContain('CustomObjectTranslation:invoice__c-fr');
    expect(narrowed.retrieveDependent).toEqual([]);
    // A warning that names the translation of an object counts the translations of its fields, and one that names no
    // type counts every type.
    for (const [details, expected] of [
      [
        { types: ['CustomObjectTranslation'] },
        [
          { type: 'CustomFieldTranslation', components: 1 },
          { type: 'CustomObjectTranslation', components: 1 },
        ],
      ],
      [
        {},
        [
          { type: 'CustomFieldTranslation', components: 1 },
          { type: 'CustomObjectTranslation', components: 1 },
          { type: 'Translations', components: 1 },
        ],
      ],
    ] as const) {
      const withField = orgSnapshot(database, {
        more: (store, id) => {
          addSnapshotFile(store, id, 'translations/fr.translation-meta.xml', Buffer.from(tabs(tab('Les autres'))));
          addSnapshotFile(store, id, OBJECT_TRANSLATION, Buffer.from(objectTranslation('Facture')));
          addSnapshotFile(
            store,
            id,
            'objectTranslations/Invoice__c-fr/Amount__c.fieldTranslation-meta.xml',
            Buffer.from(
              `${XML}<CustomFieldTranslation ${META}><label>Montant</label><name>Amount__c</name></CustomFieldTranslation>\n`,
            ),
          );
          retrieved(2)(store, id);
          addIssue(store, id, {
            severity: 'warning',
            code: 'TRANSLATIONS_INCOMPLETE',
            message: 'TRANSLATIONS_INCOMPLETE of the test.',
            componentKey: null,
            details,
          });
        },
      });
      await workspace.analyse('prod', { snapshot: withField });
      const field = await workspace.compare(
        { source: 'prod', snapshot: withField },
        { source: 'prod', snapshot: whole },
      );
      expect(field.retrieveDependent).toEqual(expected);
    }
  });

  it('holds the access of the org against that of the repository, and counts apart what the org writes for all', async () => {
    const profile = (entries: string): string =>
      `${XML}<Profile ${META}><custom>true</custom>${entries}<userLicense>Salesforce</userLicense></Profile>\n`;
    const fieldGrant = (name: string, edit: boolean): string =>
      `<fieldPermissions><editable>${String(edit)}</editable><field>${name}</field><readable>true</readable></fieldPermissions>`;
    const objectGrant = (name: string): string =>
      `<objectPermissions><allowCreate>false</allowCreate><allowDelete>false</allowDelete><allowEdit>false</allowEdit><allowRead>true</allowRead><modifyAllRecords>false</modifyAllRecords><object>${name}</object><viewAllFields>false</viewAllFields><viewAllRecords>false</viewAllRecords></objectPermissions>`;
    const PROFILE = 'profiles/Clerk.profile-meta.xml';
    // The repository lets the clerk read the amount and the field of the object the org did not hand out.
    const { database, workspace } = await setUp({
      [PROFILE]: profile(`${fieldGrant('Gone__c.Kept__c', false)}${fieldGrant('Invoice__c.Amount__c', false)}`),
    });
    // The org lets the clerk edit the amount too, and writes a grant of an object the repository does not define.
    const org = orgSnapshot(database, {
      more: (store, id) => {
        addSnapshotFile(
          store,
          id,
          PROFILE,
          Buffer.from(profile(`${fieldGrant('Invoice__c.Amount__c', true)}${objectGrant('Account')}`)),
        );
        addCoverage(store, id, { type: 'Profile', listed: 1, retrieved: 1, analysed: 0, listing: 'ok', note: null });
      },
    });
    await workspace.analyse('prod', { snapshot: org });
    const report = await workspace.compare({ source: 'prod' }, { source: 'repo' }, { access: true });
    expect(report.access).toEqual({
      holders: [
        {
          key: 'Profile:clerk',
          type: 'Profile',
          name: 'Clerk',
          change: 'changed',
          grants: [
            {
              key: 'CustomField:invoice__c.amount__c',
              type: 'CustomField',
              change: 'changed',
              gained: [],
              lost: ['edit'],
              component: null,
            },
          ],
          userPermissions: { gained: [], lost: [] },
        },
      ],
      groups: [],
      // The grant of Account, which only the org holds.
      outside: 1,
      // The grant of the field of the object the org listed and did not hand out.
      notRead: 1,
      compared: true,
      warnings: [],
      complete: true,
    });
    // Without the option, the report holds no access.
    expect((await workspace.compare({ source: 'prod' }, { source: 'repo' })).access).toBeNull();
    // Where the profiles of the org may hold less than it gives, the access is not complete.
    inStore(database, (store) => {
      addIssue(store, org, {
        severity: 'warning',
        code: 'ACCESS_INCOMPLETE',
        message: 'm',
        componentKey: null,
        details: { types: ['Profile'] },
      });
    });
    expect((await workspace.compare({ source: 'prod' }, { source: 'repo' }, { access: true })).access).toMatchObject({
      warnings: [{ side: 'first', code: 'ACCESS_INCOMPLETE' }],
      complete: false,
    });
    // Where two versions analysed the two, the access is not compared: it is read from the analyses.
    inStore(database, (store) =>
      store.run("UPDATE snapshot_analysis SET engine_version = '0.0.0-older' WHERE snapshot_id = ?", org),
    );
    expect((await workspace.compare({ source: 'prod' }, { source: 'repo' }, { access: true })).access).toEqual({
      holders: [],
      groups: [],
      outside: 0,
      notRead: 0,
      compared: false,
      warnings: [{ side: 'first', code: 'ACCESS_INCOMPLETE' }],
      complete: false,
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
      sameButForReferences: 0,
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

  it('reads the components the analysis of this version resolved, and resolves the files of a side otherwise', async () => {
    const { database, workspace } = await setUp();
    const org = orgSnapshot(database);
    await workspace.analyse('prod', { snapshot: org });
    const before = await workspace.compare({ source: 'prod' }, { source: 'repo' });
    // Each analysis kept what it resolved the files of its snapshot into: what the files resolve into now.
    const reader = openStore({ path: database, driver, readOnly: true });
    try {
      for (const [source, id] of [
        ['repo', 1],
        ['prod', org],
      ] as const) {
        const record = readSnapshot(reader, source, id);
        expect(readResolution(reader, id, engineVersion())).toEqual(
          await resolveComponents(snapshotTree(reader, id), [''], record?.layout ?? null),
        );
      }
    } finally {
      reader.close();
    }
    // The comparison reads them: a class taken out of what the org side kept is gone from the comparison.
    inStore(database, (store) => {
      const blob = Number(store.get('SELECT blob_id FROM snapshot_resolution WHERE snapshot_id = ?', org)?.['blob_id']);
      const kept = JSON.parse(new TextDecoder().decode(getBlob(store, blob))) as { components: { fullName: string }[] };
      kept.components = kept.components.filter((component) => component.fullName !== 'OrgOnly');
      const changed = putBlob(store, new TextEncoder().encode(JSON.stringify(kept)));
      store.run('UPDATE snapshot_resolution SET blob_id = ? WHERE snapshot_id = ?', changed.id, org);
    });
    const kept = await workspace.compare({ source: 'prod' }, { source: 'repo' });
    expect(kept.components.map((one) => one.key)).toEqual(
      before.components.map((one) => one.key).filter((key) => key !== 'ApexClass:orgonly'),
    );
    // What another version analysed is resolved again: the same components differ as before.
    const version = (engine: string): unknown =>
      inStore(database, (store) =>
        store.run('UPDATE snapshot_analysis SET engine_version = ? WHERE snapshot_id = ?', engine, org),
      );
    version('0.0.0-older');
    const older = await workspace.compare({ source: 'prod' }, { source: 'repo' });
    expect(older.analysis).toBe('otherEngines');
    expect(older.components).toEqual(before.components);
    version(engineVersion());
    // Without what the analysis kept, the files are resolved again, and the comparison is the one before.
    inStore(database, (store) => store.run('DELETE FROM snapshot_resolution WHERE snapshot_id = ?', org));
    expect(await workspace.compare({ source: 'prod' }, { source: 'repo' })).toEqual(before);
  });

  it('is not complete where a snapshot is partial, and keeps apart all it may lack for errors that name no type', async () => {
    const { database, workspace } = await setUp();
    const org = orgSnapshot(database, {
      status: 'partial',
      more: (store, id) => {
        // As a snapshot of an org writes it where nothing tells the type of the file.
        addIssue(store, id, {
          severity: 'error',
          code: 'RESOLVE_FAILED',
          message: 'A file could not be read as metadata.',
          componentKey: null,
          details: { at: 'classes/Broken.cls', types: [], tier: 'logic' },
        });
        // A class without its file of metadata belongs to no component.
        addSnapshotFile(store, id, 'classes/Alone.cls', Buffer.from('public class Alone {}\n'));
      },
    });
    await workspace.analyse('prod', { snapshot: org });
    const report = await workspace.compare({ source: 'prod' }, { source: 'repo' });
    expect(report.first).toMatchObject({ status: 'partial', readErrors: 1, readErrorTypes: [], filesNotPlaced: 1 });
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

  /** An issue of the reading of a snapshot. */
  const issueOf = (
    severity: 'error' | 'warning',
    code: string,
    details: Readonly<Record<string, string | boolean | readonly string[]>>,
  ): SnapshotIssue => ({ severity, code, message: `${code} of the test.`, componentKey: null, details });

  /** What a snapshot of the org with these issues sets apart of the repository, and why. */
  async function setApart(
    database: string,
    workspace: Workspace,
    issues: readonly SnapshotIssue[],
  ): Promise<{ readonly report: ComparisonReport; readonly notRead: unknown }> {
    const org = orgSnapshot(database, {
      more: (store, id) => {
        for (const issue of issues) addIssue(store, id, issue);
      },
    });
    const report = await workspace.compare({ source: 'prod', snapshot: org }, { source: 'repo' });
    return { report, notRead: report.notRead.map((one) => [one.key, one.reason]) };
  }

  /** The repository holds a workflow with a rule, and a remote site, which the org does not hold. */
  const WORKFLOW_AND_SITE: Readonly<Record<string, string>> = {
    'workflows/Invoice__c.workflow-meta.xml': `${XML}<Workflow ${META}><rules><fullName>Mark_Overdue</fullName><active>true</active><criteriaItems><field>Invoice__c.Amount__c</field><operation>greaterThan</operation><value>0</value></criteriaItems><triggerType>onCreateOnly</triggerType></rules></Workflow>\n`,
    'remoteSiteSettings/Api.remoteSite-meta.xml': `${XML}<RemoteSiteSetting ${META}><isActive>true</isActive><url>https://api.example.com</url></RemoteSiteSetting>\n`,
  };
  /** What the org did not read of the files of `REPO_ONLY`, in the order of their keys. */
  const NOT_READ_BY_THE_ORG = [
    ['ApexPage:invoices', 'notRetrieved'],
    ['CustomField:gone__c.kept__c', 'notRetrieved'],
    ['CustomObject:gone__c', 'notRetrieved'],
    ['CustomTab:invoice__c', 'typeNotRead'],
  ];

  it('sets apart what an error of the reading costs: the types it names, or everything where it names none', async () => {
    const { database, workspace } = await setUp(WORKFLOW_AND_SITE);
    // What the org listed tells what these cost: they set apart nothing more.
    const told = await setApart(database, workspace, [
      issueOf('error', 'RETRIEVE_FAILED', { types: ['ApexClass', 'Workflow'], tier: 'logic' }),
      issueOf('error', 'NOT_RETRIEVED', { type: 'ApexPage', tier: 'logic' }),
      issueOf('error', 'LISTING_FAILED', { type: 'CustomTab', tier: 'logic' }),
      // A warning of the logic tier is no error.
      issueOf('warning', 'FLOW_VERSION_UNKNOWN', { types: ['RemoteSiteSetting'] }),
    ]);
    expect(told.report.first).toMatchObject({ readErrors: 0, readErrorTypes: [] });
    expect(told.notRead).toEqual(NOT_READ_BY_THE_ORG);
    expect(told.report.components.map((one) => [one.key, one.change])).toEqual([
      ['ApexClass:orgonly', 'removed'],
      ['ApexClass:repoonly', 'added'],
      ['CustomField:invoice__c.amount__c', 'changed'],
      ['RemoteSiteSetting:api', 'added'],
      ['Workflow:invoice__c', 'added'],
      ['WorkflowRule:invoice__c.mark_overdue', 'added'],
    ]);

    // An error that names a type sets apart the components of that type, and the parts of them. A warning outside the
    // logic tier is such an error there, and an Apex file without its file of metadata costs a class or a trigger.
    const typed = await setApart(database, workspace, [
      issueOf('error', 'RESOLVE_FAILED', { at: 'workflows/Invoice__c.workflow', types: ['Workflow'], tier: 'logic' }),
      issueOf('warning', 'RESOLVE_FAILED', { at: 'remoteSiteSettings/x', types: ['RemoteSiteSetting'], tier: 'other' }),
      issueOf('error', 'APEX_FILE_UNRESOLVED', { count: '1', paths: ['classes/Lost.cls'] }),
    ]);
    expect(typed.report.first).toMatchObject({
      readErrors: 0,
      readErrorTypes: ['ApexClass', 'ApexTrigger', 'RemoteSiteSetting', 'Workflow'],
    });
    expect(typed.notRead).toEqual([
      ['ApexClass:repoonly', 'readErrors'],
      ...NOT_READ_BY_THE_ORG,
      ['RemoteSiteSetting:api', 'readErrors'],
      ['Workflow:invoice__c', 'readErrors'],
      ['WorkflowRule:invoice__c.mark_overdue', 'readErrors'],
    ]);
    // The repository has no error: what the org holds alone is removed.
    expect(typed.report.components.map((one) => [one.key, one.change])).toEqual([
      ['ApexClass:orgonly', 'removed'],
      ['CustomField:invoice__c.amount__c', 'changed'],
    ]);

    // An error that names no type sets apart everything the repository holds alone.
    const untyped = await setApart(database, workspace, [
      issueOf('error', 'FILE_UNREADABLE', { path: 'classes/Some.cls', reason: 'EACCES' }),
    ]);
    expect(untyped.report.first).toMatchObject({ readErrors: 1, readErrorTypes: [] });
    expect(untyped.notRead).toEqual([
      ['ApexClass:repoonly', 'readErrors'],
      ...NOT_READ_BY_THE_ORG,
      ['RemoteSiteSetting:api', 'readErrors'],
      ['Workflow:invoice__c', 'readErrors'],
      ['WorkflowRule:invoice__c.mark_overdue', 'readErrors'],
    ]);
  });

  it('gives the first reason that holds for a component or what it is part of', async () => {
    const { database, workspace } = await setUp(WORKFLOW_AND_SITE);
    const org = orgSnapshot(database, {
      more: (store, id) => {
        const coverage = (type: string, listing: 'failed' | 'excluded' | 'unlistable'): void => {
          addCoverage(store, id, { type, listed: 0, retrieved: 0, analysed: 0, listing, note: null });
        };
        // The org did not hand out the object, and refused to list its fields: the field was not handed out.
        coverage('CustomField', 'failed');
        // The configuration leaves out the workflows, so their rules are not read either.
        coverage('Workflow', 'excluded');
        coverage('RemoteSiteSetting', 'unlistable');
        addIssue(store, id, issueOf('error', 'FILE_UNREADABLE', { path: 'classes/Some.cls' }));
      },
    });
    const report = await workspace.compare({ source: 'prod', snapshot: org }, { source: 'repo' });
    expect(report.notRead.map((one) => [one.key, one.reason])).toEqual([
      ['ApexClass:repoonly', 'readErrors'],
      ...NOT_READ_BY_THE_ORG,
      ['RemoteSiteSetting:api', 'typeNotRead'],
      ['Workflow:invoice__c', 'typeNotRead'],
      ['WorkflowRule:invoice__c.mark_overdue', 'typeNotRead'],
    ]);
  });

  it('finds what the org did not hand out under the names it comes back with', async () => {
    const documentMeta = `${XML}<Document ${META}><internalUseOnly>false</internalUseOnly><name>Logo</name><public>false</public></Document>\n`;
    const report = (name: string): string =>
      `${XML}<Report ${META}><name>${name}</name><format>Tabular</format><reportType>Opportunity</reportType></Report>\n`;
    const folder = (name: string): string =>
      `${XML}<ReportFolder ${META}><accessType>Public</accessType><name>${name}</name><publicFolderAccess>ReadOnly</publicFolderAccess></ReportFolder>\n`;
    const { database, workspace } = await setUp({
      'classes/Widget.cls': 'public class Widget {}\n',
      'classes/Widget.cls-meta.xml': classMeta,
      'documents/Shared/Logo.png': 'not an image\n',
      'documents/Shared/Logo.document-meta.xml': documentMeta,
      'reports/Top.reportFolder-meta.xml': folder('Top'),
      'reports/Top/Sub.reportFolder-meta.xml': folder('Sub'),
      'reports/Top/Sub/Monthly.report-meta.xml': report('Monthly'),
      'objects/PersonAccount/fields/Hobby__pc.field-meta.xml': field('Hobby__pc', 'Hobby'),
      'labels/CustomLabels.labels-meta.xml': `${XML}<CustomLabels ${META}><labels><fullName>Greeting</fullName><language>en_US</language><protected>false</protected><shortDescription>Greeting</shortDescription><value>Hello</value></labels></CustomLabels>\n`,
    });
    const org = orgSnapshot(database, {
      more: (store, id) => {
        const listed = (type: string, fullName: string, namespacePrefix: string | null = null) => ({
          type,
          fullName,
          salesforceId: null,
          lastModifiedAt: null,
          namespacePrefix,
          manageableState: namespacePrefix === null ? null : 'installed',
        });
        addInventory(store, id, [
          listed('ApexClass', 'pkg__Widget', 'pkg'),
          listed('Document', 'Shared/Logo.png'),
          listed('Report', 'Sub/Monthly'),
          listed('ReportFolder', 'Sub'),
          listed('CustomField', 'Account.Hobby__pc'),
          listed('CustomLabels', 'CustomLabels'),
        ]);
        // The org lists the file of custom labels and no label: the file holds nothing, and is not missing.
        addIssue(
          store,
          id,
          issueOf('warning', 'NOT_RETRIEVED', { type: 'CustomLabels', tier: 'logic', holdsNothing: true }),
        );
      },
    });
    const compared = await workspace.compare({ source: 'prod', snapshot: org }, { source: 'repo' });
    expect(compared.notRead.map((one) => [one.key, one.reason])).toEqual([
      ['ApexClass:widget', 'notRetrieved'],
      ['ApexPage:invoices', 'notRetrieved'],
      ['CustomField:gone__c.kept__c', 'notRetrieved'],
      ['CustomField:personaccount.hobby__pc', 'notRetrieved'],
      ['CustomObject:gone__c', 'notRetrieved'],
      ['CustomTab:invoice__c', 'typeNotRead'],
      ['Document:shared/logo', 'notRetrieved'],
      ['Report:top/sub/monthly', 'notRetrieved'],
      ['ReportFolder:top/sub', 'notRetrieved'],
    ]);
    expect(compared.components.filter((one) => one.change === 'added').map((one) => one.key)).toEqual([
      'ApexClass:repoonly',
      'CustomLabel:greeting',
      'CustomLabels:customlabels',
      'ReportFolder:top',
    ]);
  });

  it('does not change the file of the labels for a label the org listed and did not hand out, on either side', async () => {
    const labels = (...names: string[]): string =>
      `${XML}<CustomLabels ${META}>${names.map((name) => `<labels><fullName>${name}</fullName><language>en_US</language><protected>false</protected><shortDescription>${name}</shortDescription><value>${name}</value></labels>`).join('')}</CustomLabels>\n`;
    const path = 'labels/CustomLabels.labels-meta.xml';
    const { database, workspace } = await setUp({ [path]: labels('Greeting', 'Farewell') });
    const org = orgSnapshot(database, {
      more: (store, id) => {
        addSnapshotFile(store, id, path, Buffer.from(labels('Greeting')));
        addInventory(
          store,
          id,
          [
            { type: 'CustomLabels', fullName: 'CustomLabels' },
            { type: 'CustomLabel', fullName: 'Greeting' },
            { type: 'CustomLabel', fullName: 'Farewell' },
          ].map((item) => ({
            ...item,
            salesforceId: null,
            lastModifiedAt: null,
            namespacePrefix: null,
            manageableState: null,
          })),
        );
      },
    });
    for (const [first, second] of [
      [{ source: 'prod', snapshot: org }, { source: 'repo' }],
      [{ source: 'repo' }, { source: 'prod', snapshot: org }],
    ] as const) {
      const compared = await workspace.compare(first, second);
      // The report lists a component that is the same only where something explains a difference, which none does.
      expect(compared.components.filter((one) => one.key.startsWith('CustomLabel'))).toEqual([]);
      expect(compared.types.find((one) => one.type === 'CustomLabels')).toMatchObject({ same: 1, changed: 0 });
      expect(compared.notRead.filter((one) => one.key === 'CustomLabel:farewell').map((one) => one.reason)).toEqual([
        'notRetrieved',
      ]);
    }
  });

  it('is not complete for each thing that may be missing alone, and for analysis errors only where it compares them', async () => {
    const { database, workspace } = await setUp();
    // A file that belongs to no component, in a snapshot that is complete and has no error.
    const alone = orgSnapshot(database, {
      more: (store, id) => {
        addSnapshotFile(store, id, 'classes/Alone.cls', Buffer.from('public class Alone {}\n'));
      },
    });
    const placed = await workspace.compare({ source: 'prod', snapshot: alone }, { source: 'repo' });
    expect(placed.first).toMatchObject({ status: 'complete', readErrors: 0, filesNotPlaced: 1 });
    expect(placed).toMatchObject({ complete: false, analysis: 'notAnalysed' });

    const org = orgSnapshot(database);
    await workspace.analyse('prod', { snapshot: org });
    const addAnalysisError = (code: string): void => {
      inStore(database, (store) => {
        addIssue(store, org, issueOf('error', code, {}));
        store.run("UPDATE snapshot_issue SET stage = 'analysis' WHERE snapshot_id = ? AND code = ?", org, code);
      });
    };
    // A pair of the Dependency API that the analysis lacks is lacked in the same files of the repository too.
    addAnalysisError('REFERENCE_MISSED');
    const missed = await workspace.compare({ source: 'prod', snapshot: org }, { source: 'repo' });
    expect(missed.first).toMatchObject({ analysisErrors: 0 });
    expect(missed).toMatchObject({ complete: true, analysis: 'compared' });
    addAnalysisError('ANALYSIS_FAILED');
    const failed = await workspace.compare({ source: 'prod', snapshot: org }, { source: 'repo' });
    expect(failed.first).toMatchObject({ analysisErrors: 1 });
    expect(failed).toMatchObject({ complete: false, analysis: 'compared' });
    // Where the analyses are not compared, their errors bear on nothing.
    inStore(database, (store) =>
      store.run("UPDATE snapshot_analysis SET engine_version = '0.0.0-older' WHERE snapshot_id = ?", org),
    );
    const older = await workspace.compare({ source: 'prod', snapshot: org }, { source: 'repo' });
    expect(older).toMatchObject({ complete: true, analysis: 'otherEngines', first: { analysisErrors: 1 } });
  });

  it('lists apart a component whose name no key can hold', async () => {
    const { database, workspace } = await setUp();
    const org = orgSnapshot(database, {
      more: (store, id) => {
        addSnapshotFile(store, id, 'classes/Bell\u0007.cls', Buffer.from('public class Bell {}\n'));
        addSnapshotFile(store, id, 'classes/Bell\u0007.cls-meta.xml', Buffer.from(classMeta));
      },
    });
    const report = await workspace.compare({ source: 'prod', snapshot: org }, { source: 'repo' });
    expect(report.notCompared).toEqual([{ side: 'first', type: 'ApexClass', fullName: 'Bell\u0007' }]);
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
    // The project did not change: only `full` takes a second snapshot of it (decision record 0215).
    await workspace.snapshot('fixture', { full: true });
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
