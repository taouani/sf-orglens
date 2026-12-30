/**
 * The descriptions of the objects of a snapshot of an org (decision records 0085 and 0086): the mock org describes
 * the objects of the fixture project through its REST API, and the snapshot keeps the descriptions.
 */
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { workspacePaths } from '../src/api/layout.ts';
import { takeOrgSnapshot, type OrgSnapshotTuning, type SnapshotProgress } from '../src/api/org-snapshot.ts';
import type { CoverageReport } from '../src/api/snapshot.ts';
import { openWorkspace } from '../src/api/workspace.ts';
import type { OrgSource } from '../src/core/config/config.ts';
import {
  objectsWithFiles,
  readDescriptions,
  readObjectList,
  writeDescriptions,
  writeObjectList,
} from '../src/store/descriptions.ts';
import { openStore } from '../src/store/open.ts';
import { addIssue } from '../src/store/snapshots.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { forgetCliLogins, seedCliLogin } from './helpers/cli-logins.ts';
import { fixtureDependencyRows } from './helpers/fixture-dependencies.ts';
import { flowThatReads, PROCESS_INSTANCE } from './helpers/flow-objects.ts';
import { mockDependencies } from './helpers/mock-dependencies.ts';
import { metadataFromSource, type MockMetadata } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { storedReferences } from './helpers/stored-analysis.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const WHOLE = join(FIXTURES_DIR, 'billing-sfdx', 'force-app');
const ORG_ID = '00Dxx0000000001EAA';
const UTC = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const CONFIG = `schema_version = 1\n\n[sources.prod]\nkind = "org"\norg_id = "${ORG_ID}"\n`;
/** The objects of the fixture project, of which a snapshot of the mock org holds a file. */
const OBJECTS = [
  'Account',
  'Billing_Rule__mdt',
  'Billing_Settings__c',
  'Invoice_Line__c',
  'Invoice_Paid__e',
  'Invoice__c',
  'Tax_Code__c',
  'User',
];
const DESCRIBE = /^GET \/services\/data\/v66\.0\/sobjects\/([^/]+)\/describe$/;
const LIST = /^GET \/services\/data\/v66\.0\/sobjects$/;
/**
 * The objects the mock org lists: those of the fixture project, and those their lookups and child relationships name
 * (`objectsOfDescriptions`).
 */
// The list of the mock org holds `AggregateResult`, as that of the test org does (decision record 0172).
const LISTED = [
  ...OBJECTS,
  ...['AggregateResult', 'Contact', 'Group', 'Opportunity', 'Organization', 'Profile'],
  // The three standard objects every mock org lists besides (`objectsOfDescriptions`).
  ...['Campaign', 'CampaignMember', 'Case'],
].sort();

const dirs = tempDirs();
let mock: MockOrg;
let metadata: MockMetadata;

beforeAll(async () => {
  mock = await startMockOrg();
});
afterAll(async () => {
  await mock.close();
});
beforeEach(async () => {
  metadata = await metadataFromSource(WHOLE);
  mock.metadata = metadata;
  mock.dependencies = mockDependencies(fixtureDependencyRows(metadata));
  mock.sessions.add('valid-session');
  await seedCliLogin({
    username: 'zoe@example.com',
    alias: 'main',
    orgId: ORG_ID,
    instanceUrl: mock.url,
    accessToken: 'valid-session',
  });
});
afterEach(async () => {
  mock.requests.length = 0;
  mock.sessions.clear();
  mock.intercept = null;
  mock.dependencies = null;
  await forgetCliLogins();
  dirs.cleanUp();
});

function workspaceDir(): string {
  const dir = dirs.next();
  writeFileSync(join(dir, 'orglens.toml'), CONFIG);
  return dir;
}

/** The objects the snapshot asked the org to describe, in the order of the requests. */
const described = (): string[] =>
  mock.asked().flatMap((request) => {
    const object = DESCRIBE.exec(request)?.[1];
    return object === undefined ? [] : [object];
  });
const ofReading = (report: CoverageReport): CoverageReport['issues'] =>
  report.issues.filter((issue) => issue.stage === 'read');

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'the descriptions of the objects of a snapshot of an org with %s',
  (driverName, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: driverName };
    const databaseOf = (dir: string): string => join(dir, '.orglens', 'orglens.db');

    async function snap(
      dir: string,
      options: {
        crossCheck?: boolean;
        tuning?: Partial<OrgSnapshotTuning>;
        onProgress?: (event: SnapshotProgress) => void;
      } = {},
    ): Promise<CoverageReport> {
      const workspace = await openWorkspace({ root: dir, env });
      const source = (await workspace.sources.list()).find((one) => one.name === 'prod') as OrgSource;
      mkdirSync(join(dir, '.orglens'), { recursive: true });
      return takeOrgSnapshot({
        paths: workspacePaths(dir),
        source,
        linked: undefined,
        env,
        openStore: () => openStore({ path: databaseOf(dir), driver }),
        crossCheck: options.crossCheck,
        onProgress: options.onProgress,
        tuning: { pollFirstMs: 5, ...options.tuning },
      });
    }

    function reading<T>(dir: string, work: (store: ReturnType<typeof openStore>) => T): T {
      const store = openStore({ path: databaseOf(dir), driver, readOnly: true });
      try {
        return work(store);
      } finally {
        store.close();
      }
    }

    it('asks the org to describe every object of which the snapshot holds a file, and keeps what the resolver reads', async () => {
      const dir = workspaceDir();
      const events: SnapshotProgress[] = [];
      // Each description takes a while, so that the time of the reading shows.
      mock.intercept = async (request) => {
        if (DESCRIBE.test(`${request.method} ${request.path}`)) await new Promise((resolve) => setTimeout(resolve, 25));
        return undefined;
      };
      const report = await snap(dir, { onProgress: (event) => events.push(event) });

      expect(report.snapshot.status).toBe('complete');
      expect(report.descriptions).toEqual({
        state: 'whole',
        startedAt: expect.stringMatching(UTC) as string,
        readAt: expect.stringMatching(UTC) as string,
        requests: 8,
        asked: 8,
        described: 8,
        unknown: 0,
        failed: 0,
        code: null,
        list: {
          state: 'whole',
          startedAt: expect.stringMatching(UTC) as string,
          readAt: expect.stringMatching(UTC) as string,
          requests: 1,
          objects: LISTED.length,
          code: null,
        },
      });
      expect(ofReading(report).filter((issue) => issue.code.startsWith('DESCRIPTIONS'))).toEqual([]);
      expect(ofReading(report).filter((issue) => issue.code === 'OBJECT_LIST_NOT_READ')).toEqual([]);
      // The reading started after the snapshot and before it ended.
      const { startedAt, readAt } = report.descriptions ?? { startedAt: '', readAt: '' };
      expect(report.snapshot.startedAt <= startedAt).toBe(true);
      expect(Date.parse(readAt) - Date.parse(startedAt)).toBeGreaterThanOrEqual(25);
      expect(readAt <= (report.snapshot.finishedAt ?? '')).toBe(true);
      expect(described().sort()).toEqual(OBJECTS);
      // After the cross-check and before the analysis, once before the first request and after every object.
      const steps = events.map((event) => event.step);
      expect(steps.indexOf('describing')).toBeGreaterThan(steps.lastIndexOf('cross-checking'));
      expect(steps.lastIndexOf('describing')).toBeLessThan(steps.indexOf('analysing'));
      expect(
        events
          .filter((event) => event.step === 'describing')
          .map((event) => `${String(event.done)}/${String(event.total)}`),
      ).toEqual(Array.from({ length: 9 }, (_, done) => `${String(done)}/8`));

      reading(dir, (store) => {
        expect(objectsWithFiles(store, 1)).toEqual(OBJECTS);
        // The list, after the cross-check and before the descriptions, which ask for the objects the flows read that
        // it names (decision record 0207), with only the names of the objects.
        const list = readObjectList(store, 1);
        expect(list?.objects).toEqual(LISTED);
        expect((list?.startedAt ?? '') >= report.snapshot.startedAt && (list?.readAt ?? '') <= startedAt).toBe(true);
        expect(
          String(store.get('SELECT objects FROM snapshot_object_list WHERE snapshot_id = 1')?.['objects']),
        ).not.toMatch(/label|urls/);
        const kept = readDescriptions(store, 1);
        expect(kept.map((one) => one.name)).toEqual(OBJECTS);
        const invoice = kept.find((one) => one.name === 'Invoice__c');
        // A lookup with the object it points at and its relationship, a field that is none, and the child
        // relationships that the lookup of the line and the lookup to the invoice an invoice replaces name. Labels
        // and the values of picklists are not kept.
        expect(invoice?.fields.find((field) => field.name === 'Account__c')).toEqual({
          name: 'Account__c',
          type: 'reference',
          referenceTo: ['Account'],
          relationshipName: 'Account__r',
        });
        expect(invoice?.fields.find((field) => field.name === 'Amount__c')).toEqual({
          name: 'Amount__c',
          type: 'currency',
          referenceTo: [],
          relationshipName: null,
        });
        expect(invoice?.childRelationships).toEqual([
          { relationshipName: 'Lines__r', childSObject: 'Invoice_Line__c', field: 'Invoice__c' },
          { relationshipName: 'Replaced_By__r', childSObject: 'Invoice__c', field: 'Replaces__c' },
        ]);
        // What the store holds is what the reading kept, and nothing of the rest of an answer.
        const stored = store.all('SELECT description FROM snapshot_object_description WHERE snapshot_id = 1');
        expect(stored).toHaveLength(8);
        for (const row of stored) expect(String(row['description'])).not.toMatch(/label|picklistValues|cascadeDelete/);
      });
    });

    it('holds every request the snapshot makes: the Metadata API, the Tooling API and the descriptions of the objects it holds', async () => {
      const dir = workspaceDir();
      const report = await snap(dir);
      expect(report.snapshot.status).toBe('complete');
      const objects = reading(dir, (store) => objectsWithFiles(store, 1));
      // Every request but those of the login, which record 0031 names and `sources-logins.test.ts` pins. A request
      // of another form, or to describe an object the snapshot holds no file of, fails here: no flow of the fixture
      // project reads such an object (decision record 0207).
      expect(new Set(mock.asked())).toEqual(
        new Set([
          // The check of the login (record 0031).
          'GET /services/data/v66.0/',
          'POST /services/Soap/m/66.0',
          'GET /services/data/v66.0/tooling/query',
          ...objects.map((object) => `GET /services/data/v66.0/sobjects/${object}/describe`),
          // The list of the objects of the org (decision record 0168).
          'GET /services/data/v66.0/sobjects',
        ]),
      );
      expect(
        mock.requests.every((request) => request.method === 'GET' || request.path.startsWith('/services/Soap/m/')),
      ).toBe(true);
    });

    // Decision record 0207: the org does not hand out a file of an object such as `ProcessInstance`, which a flow can
    // read, and the analysis needs to know where its lookups lead.
    it('asks the org also to describe each object a flow reads that it lists and the snapshot holds no file of', async () => {
      const copy = join(dirs.next(), 'force-app');
      cpSync(WHOLE, copy, { recursive: true });
      writeFileSync(
        join(copy, 'main', 'default', 'flows', 'Lantern_Approval.flow-meta.xml'),
        flowThatReads(['ProcessInstance', 'ContentDocumentLink', 'Glimmer__c']),
      );
      metadata = await metadataFromSource(copy);
      // The org describes the one, lists the other without describing it, and does not list the third.
      metadata.descriptions.set('ProcessInstance', { ...PROCESS_INSTANCE });
      metadata.listedObjects.add('ContentDocumentLink');
      mock.metadata = metadata;
      mock.dependencies = mockDependencies(fixtureDependencyRows(metadata));
      const events: SnapshotProgress[] = [];
      const dir = workspaceDir();
      const report = await snap(dir, { onProgress: (event) => events.push(event) });

      expect(report.snapshot.status).toBe('complete');
      expect(described().sort()).toEqual([...OBJECTS, 'ContentDocumentLink', 'ProcessInstance'].sort());
      expect(report.descriptions).toMatchObject({ state: 'partial', asked: 10, described: 9, unknown: 1, failed: 0 });
      expect(ofReading(report).filter((issue) => issue.code === 'DESCRIPTIONS_PARTIAL')).toEqual([
        expect.objectContaining({
          message:
            'The org did not describe 1 of the 10 objects the snapshot holds a file of or its flows read: it does not know 1.',
          details: expect.objectContaining({
            asked: 10,
            unknown: 1,
            unknownObjects: ['ContentDocumentLink'],
          }) as unknown,
        }),
      ]);
      const totals = events.flatMap((event) => (event.step === 'describing' ? [event.total] : []));
      expect(new Set(totals)).toEqual(new Set([10]));
      reading(dir, (store) => {
        // The objects of which the snapshot holds a file are those they were.
        expect(objectsWithFiles(store, 1)).toEqual(OBJECTS);
        const kept = readDescriptions(store, 1);
        expect(kept.map((one) => one.name)).toEqual([...OBJECTS, 'ProcessInstance'].sort());
        expect(kept.find((one) => one.name === 'ProcessInstance')?.fields).toContainEqual({
          name: 'TargetObjectId',
          type: 'reference',
          referenceTo: ['Invoice__c', 'Tax_Code__c'],
          relationshipName: 'TargetObject',
        });
      });

      // Where the org gives no list, no object a flow reads is asked for, as the snapshot does not know which it has.
      mock.requests.length = 0;
      mock.intercept = (request) =>
        LIST.test(`${request.method} ${request.path}`)
          ? { status: 500, body: JSON.stringify([{ errorCode: 'UNKNOWN_EXCEPTION', message: 'Something broke.' }]) }
          : undefined;
      const without = await snap(workspaceDir());
      expect(without.descriptions).toMatchObject({ state: 'whole', asked: 8, described: 8 });
      expect(described().sort()).toEqual(OBJECTS);
    });

    it('asks for the descriptions also without the cross-check, and keeps them for an analysis without the org', async () => {
      const dir = workspaceDir();
      const report = await snap(dir, { crossCheck: false });
      expect(report.crossCheck).toBeNull();
      expect(report.descriptions).toMatchObject({ state: 'whole', asked: 8 });

      mock.requests.length = 0;
      const again = await (await openWorkspace({ root: dir, env })).analyse('prod');
      expect(mock.requests).toEqual([]);
      expect(again.descriptions).toEqual(report.descriptions);
      expect(reading(dir, (store) => readDescriptions(store, 1).map((one) => one.name))).toEqual(OBJECTS);
    });

    it('takes the snapshot all the same when the org does not know an object or describes none, and says so', async () => {
      metadata.descriptions.delete('Tax_Code__c');
      metadata.descriptions.delete('Invoice_Paid__e');
      const report = await snap(workspaceDir());
      expect(report.snapshot.status).toBe('complete');
      expect(report.analysis?.complete).toBe(true);
      expect(report.descriptions).toMatchObject({ state: 'partial', asked: 8, described: 6, unknown: 2, failed: 0 });
      expect(ofReading(report).filter((issue) => issue.code === 'DESCRIPTIONS_PARTIAL')).toEqual([
        {
          stage: 'read',
          severity: 'warning',
          code: 'DESCRIPTIONS_PARTIAL',
          message:
            'The org did not describe 2 of the 8 objects the snapshot holds a file of or its flows read: it does not know 2.',
          component: null,
          details: {
            asked: 8,
            unknown: 2,
            failed: 0,
            code: null,
            requests: 8,
            unknownObjects: ['Invoice_Paid__e', 'Tax_Code__c'],
            failedObjects: [],
          },
        },
      ]);

      // The org refuses one object, and then loses the session: the objects that are left are not asked for.
      mock.requests.length = 0;
      let answered = 0;
      mock.intercept = (request) => {
        if (!DESCRIBE.test(`${request.method} ${request.path}`)) return undefined;
        answered += 1;
        if (answered === 1) {
          return {
            status: 500,
            body: JSON.stringify([{ errorCode: 'UNKNOWN_EXCEPTION', message: 'Something broke.' }]),
          };
        }
        if (answered === 3) mock.sessions.clear();
        return undefined;
      };
      const stopped = await snap(workspaceDir(), { tuning: { descriptions: { parallel: 1 } } });
      expect(stopped.snapshot.status).toBe('complete');
      expect(stopped.descriptions).toMatchObject({
        state: 'partial',
        described: 1,
        unknown: 0,
        failed: 7,
        code: 'UNKNOWN_EXCEPTION',
      });
      expect(ofReading(stopped).find((issue) => issue.code === 'DESCRIPTIONS_PARTIAL')?.message).toBe(
        'The org did not describe 7 of the 8 objects the snapshot holds a file of or its flows read: it gave no description of 7 (UNKNOWN_EXCEPTION).',
      );
      expect(described()).toHaveLength(3);
    });

    it('gives the analysis no object of the model of the standard objects that the org was asked to describe', async () => {
      // The org does not describe the account, of which the snapshot holds a file. It lists the contact, of which the
      // snapshot holds none (decision record 0187).
      metadata.descriptions.delete('Account');
      const dir = workspaceDir();
      const report = await snap(dir);
      expect(report.descriptions).toMatchObject({ state: 'partial', unknown: 1 });
      const tiers = reading(dir, (store) =>
        storedReferences(store, 1)
          .filter((one) => one.origin === 'parser:apex' && one.attrs?.['via'] !== 'text')
          .filter((one) => one.to === 'CustomField:account.name' || one.to === 'CustomField:contact.email')
          .map((one) => `${String(one.to)} ${one.confidence}`),
      );
      // The model does not check the name of the account, which is as in a repository without the model.
      expect(new Set(tiers)).toEqual(
        new Set(['CustomField:account.name probable', 'CustomField:contact.email confirmed']),
      );
    });

    it('gives the analysis the model of an object it asked for only because a flow reads it, which the org did not describe', async () => {
      // A flow reads the contact, of which the snapshot holds no file and which the org lists and does not describe:
      // its silence does not hide the object from the user, since the list named it (decision record 0207, point 6).
      const copy = join(dirs.next(), 'force-app');
      cpSync(WHOLE, copy, { recursive: true });
      writeFileSync(
        join(copy, 'main', 'default', 'flows', 'Lantern_Approval.flow-meta.xml'),
        flowThatReads(['Contact']),
      );
      metadata = await metadataFromSource(copy);
      mock.metadata = metadata;
      mock.dependencies = mockDependencies(fixtureDependencyRows(metadata));
      const dir = workspaceDir();
      const report = await snap(dir);
      expect(report.descriptions).toMatchObject({ state: 'partial', asked: 9, described: 8, unknown: 1 });
      expect(ofReading(report).filter((issue) => issue.code === 'DESCRIPTIONS_PARTIAL')).toEqual([
        expect.objectContaining({
          details: expect.objectContaining({ unknownObjects: ['Contact'] }) as unknown,
        }),
      ]);
      const tiers = reading(dir, (store) =>
        storedReferences(store, 1)
          .filter((one) => one.origin === 'parser:apex' && one.attrs?.['via'] !== 'text')
          .filter((one) => one.to === 'CustomField:contact.email')
          .map((one) => `${String(one.to)} ${one.confidence}`),
      );
      // The model checks the field of the contact, as where the org was not asked about it.
      expect(new Set(tiers)).toEqual(new Set(['CustomField:contact.email confirmed']));
    });

    it('takes the snapshot all the same when the org gives no list of its objects, and says so', async () => {
      mock.intercept = (request) =>
        LIST.test(`${request.method} ${request.path}`)
          ? { status: 500, body: JSON.stringify([{ errorCode: 'UNKNOWN_EXCEPTION', message: 'Something broke.' }]) }
          : undefined;
      const dir = workspaceDir();
      const report = await snap(dir);
      expect(report.snapshot.status).toBe('complete');
      expect(report.analysis?.complete).toBe(true);
      // The list is asked for before the descriptions and once more after them, and each object is described once
      // (decision record 0211).
      expect(report.descriptions).toMatchObject({
        state: 'whole',
        asked: 8,
        list: { state: 'none', requests: 2, objects: 0, code: 'UNKNOWN_EXCEPTION' },
      });
      expect(ofReading(report).filter((issue) => issue.code === 'OBJECT_LIST_NOT_READ')).toEqual([
        {
          stage: 'read',
          severity: 'warning',
          code: 'OBJECT_LIST_NOT_READ',
          message:
            'The org gave no list of its objects (UNKNOWN_EXCEPTION). An object of Salesforce that the snapshot holds no file of is known to the analysis only where the short lists of OrgLens name it.',
          component: null,
          details: { code: 'UNKNOWN_EXCEPTION', requests: 2 },
        },
      ]);
      expect(reading(dir, (store) => readObjectList(store, 1))).toMatchObject({ state: 'none', objects: [] });
      const asked = mock.asked().filter((request) => LIST.test(request) || DESCRIBE.test(request));
      expect(asked.map((request) => (LIST.test(request) ? 'list' : 'describe'))).toEqual([
        'list',
        ...OBJECTS.map(() => 'describe'),
        'list',
      ]);
    });

    it('asks for the list once more after the descriptions where the org could not be reached for it, and then describes the objects the flows read', async () => {
      // As a snapshot of a large org showed: the org could not be reached for the list three times in a row, and
      // answered every description after it (decision record 0211).
      const copy = join(dirs.next(), 'force-app');
      cpSync(WHOLE, copy, { recursive: true });
      writeFileSync(
        join(copy, 'main', 'default', 'flows', 'Lantern_Approval.flow-meta.xml'),
        flowThatReads(['ProcessInstance', 'ContentDocumentLink', 'Glimmer__c']),
      );
      metadata = await metadataFromSource(copy);
      metadata.descriptions.set('ProcessInstance', { ...PROCESS_INSTANCE });
      metadata.listedObjects.add('ContentDocumentLink');
      mock.metadata = metadata;
      mock.dependencies = mockDependencies(fixtureDependencyRows(metadata));
      // The org refuses the description of the account, so that both parts of the reading leave something out.
      let lists = 0;
      mock.intercept = (request) => {
        const asked = `${request.method} ${request.path}`;
        if (DESCRIBE.exec(asked)?.[1] === 'Account') {
          return {
            status: 500,
            body: JSON.stringify([{ errorCode: 'UNKNOWN_EXCEPTION', message: 'Something broke.' }]),
          };
        }
        if (!LIST.test(asked)) return undefined;
        lists += 1;
        return lists <= 3 ? { status: 200, body: JSON.stringify({ sobjects: [] }), halfway: 'cut' } : undefined;
      };
      const events: SnapshotProgress[] = [];
      const dir = workspaceDir();
      const report = await snap(dir, {
        tuning: { descriptions: { repeatAfterMs: 1 } },
        onProgress: (event) => events.push(event),
      });

      expect(report.snapshot.status).toBe('complete');
      // The reading counts both parts: what the first did not get and what the second did not.
      expect(report.descriptions).toMatchObject({
        state: 'partial',
        requests: 10,
        asked: 10,
        described: 8,
        unknown: 1,
        failed: 1,
        code: 'UNKNOWN_EXCEPTION',
        list: { state: 'whole', requests: 4, objects: LISTED.length + 2, code: null },
      });
      expect(ofReading(report).filter((issue) => issue.code === 'OBJECT_LIST_NOT_READ')).toEqual([]);
      expect(ofReading(report).filter((issue) => issue.code === 'DESCRIPTIONS_PARTIAL')).toEqual([
        expect.objectContaining({
          message:
            'The org did not describe 2 of the 10 objects the snapshot holds a file of or its flows read: it does not know 1, and gave no description of 1 (UNKNOWN_EXCEPTION).',
          details: {
            asked: 10,
            unknown: 1,
            failed: 1,
            code: 'UNKNOWN_EXCEPTION',
            requests: 10,
            unknownObjects: ['ContentDocumentLink'],
            failedObjects: ['Account'],
          },
        }),
      ]);
      // Three requests for the list, the objects of the files, the list again, and the objects the flows read.
      const asked = mock.asked().filter((request) => LIST.test(request) || DESCRIBE.test(request));
      expect(asked.slice(0, 3).every((request) => LIST.test(request))).toBe(true);
      expect(
        asked
          .slice(3, 3 + OBJECTS.length)
          .map((request) => DESCRIBE.exec(request)?.[1])
          .sort(),
      ).toEqual(OBJECTS);
      expect(LIST.test(asked[3 + OBJECTS.length] ?? '')).toBe(true);
      expect(
        asked
          .slice(4 + OBJECTS.length)
          .map((request) => DESCRIBE.exec(request)?.[1])
          .sort(),
      ).toEqual(['ContentDocumentLink', 'ProcessInstance']);
      // The progress counts the objects of the files, and then all of them.
      const describing = events.flatMap((event) => (event.step === 'describing' ? [event] : []));
      expect(new Set(describing.map((event) => event.total))).toEqual(new Set([8, 10]));
      expect(describing.at(-1)).toMatchObject({ done: 10, total: 10 });
      reading(dir, (store) => {
        expect(readDescriptions(store, 1).map((one) => one.name)).toEqual(
          [...OBJECTS.filter((object) => object !== 'Account'), 'ProcessInstance'].sort(),
        );
        expect(readObjectList(store, 1)).toMatchObject({ state: 'whole', requests: 4 });
      });

      // Where the flows read no object of the list besides those of the files, nothing more is described.
      mock.requests.length = 0;
      lists = 0;
      const cutting = mock.intercept;
      mock.intercept = (request) => (DESCRIBE.test(`${request.method} ${request.path}`) ? undefined : cutting(request));
      metadata = await metadataFromSource(WHOLE);
      mock.metadata = metadata;
      mock.dependencies = mockDependencies(fixtureDependencyRows(metadata));
      const plain = await snap(workspaceDir(), { tuning: { descriptions: { repeatAfterMs: 1 } } });
      expect(plain.descriptions).toMatchObject({
        state: 'whole',
        requests: 8,
        asked: 8,
        list: { state: 'whole', requests: 4, objects: LISTED.length },
      });
      expect(described().sort()).toEqual(OBJECTS);
    });

    it('gives the analysis the objects the org lists, also again without the org', async () => {
      // A project of one class that uses an object of which the org hands out no file, and which the org lists, and the
      // type of the rows of a query with an aggregate function, which the org lists too and which holds no metadata
      // (decision record 0172).
      const project = dirs.next();
      const classes = join(project, 'force-app', 'main', 'default', 'classes');
      mkdirSync(classes, { recursive: true });
      writeFileSync(
        join(classes, 'Lit.cls'),
        'public class Lit {\n    Lantern held;\n    List<AggregateResult> tally;\n}\n',
      );
      writeFileSync(
        join(classes, 'Lit.cls-meta.xml'),
        '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">\n    <apiVersion>66.0</apiVersion>\n    <status>Active</status>\n</ApexClass>\n',
      );
      metadata = await metadataFromSource(project);
      mock.metadata = metadata;
      mock.dependencies = null;
      metadata.listedObjects.add('Lantern');
      const dir = workspaceDir();
      const targets = (): string[] =>
        reading(dir, (store) =>
          store
            .all(
              `SELECT DISTINCT c.key FROM snapshot_component s JOIN reference r ON r.version_id = s.version_id
                 JOIN component c ON c.id = r.target_id WHERE s.snapshot_id = 1 ORDER BY c.key`,
            )
            .map((row) => String(row['key'])),
        );
      const report = await snap(dir);
      // The two, and the three standard objects every mock org lists.
      expect(report.descriptions).toMatchObject({ asked: 0, list: { state: 'whole', objects: 5 } });
      expect(targets()).toEqual(['CustomObject:lantern']);

      mock.requests.length = 0;
      await (await openWorkspace({ root: dir, env })).analyse('prod');
      expect(mock.requests).toEqual([]);
      expect(targets()).toEqual(['CustomObject:lantern']);

      // An analysis of a snapshot without the list does not know the object.
      const store = openStore({ path: databaseOf(dir), driver });
      store.write(() => {
        store.run('DELETE FROM snapshot_object_list WHERE snapshot_id = 1');
      });
      store.close();
      await (await openWorkspace({ root: dir, env })).analyse('prod');
      expect(targets()).toEqual([]);
    });

    it('asks for an object of a package by the name the org lists it with', async () => {
      // The org lists the object and its field with the prefix of the package, and hands them out without it.
      metadata.packaged.set('CustomObject:Tax_Code__c', 'pkg');
      metadata.packaged.set('CustomField:Tax_Code__c.Rate__c', 'pkg');
      const report = await snap(workspaceDir());
      expect(report.descriptions).toMatchObject({ state: 'whole', asked: 8, described: 8 });
      expect(described()).toContain('pkg__Tax_Code__c');
      expect(described()).not.toContain('Tax_Code__c');
      expect(report.descriptions?.list).toMatchObject({ state: 'whole', objects: LISTED.length });
    });

    it('asks when a snapshot that was interrupted is continued, not before, and replaces an earlier reading and its warning', async () => {
      metadata.maxFiles = 1;
      const dir = workspaceDir();
      await expect(snap(dir, { tuning: { failuresInARow: 3 } })).rejects.toMatchObject({ code: 'SOURCE_READ_FAILED' });
      expect(described()).toEqual([]);

      // As if the snapshot had been interrupted after a reading that described nothing.
      const store = openStore({ path: databaseOf(dir), driver });
      store.write(() => {
        writeDescriptions(
          store,
          1,
          { descriptions: [], state: 'none', requests: 1, unknown: [], failed: ['Account'], code: 'TIMEOUT' },
          { startedAt: '2026-01-31T09:30:00.000Z', readAt: '2026-01-31T09:30:00.000Z' },
        );
        addIssue(store, 1, {
          severity: 'warning',
          code: 'DESCRIPTIONS_PARTIAL',
          message: 'The org did not describe 1 of the 1 object the snapshot holds a file of or its flows read.',
          componentKey: null,
          details: { asked: 1, unknown: 0, failed: 1, code: 'TIMEOUT', requests: 1 },
        });
        writeObjectList(
          store,
          1,
          { objects: [], state: 'none', requests: 3, code: 'TIMEOUT' },
          { startedAt: '2026-01-31T09:30:01.000Z', readAt: '2026-01-31T09:33:01.000Z' },
        );
        addIssue(store, 1, {
          severity: 'warning',
          code: 'OBJECT_LIST_NOT_READ',
          message: 'The org gave no list of its objects (TIMEOUT).',
          componentKey: null,
          details: { code: 'TIMEOUT', requests: 3 },
        });
      });
      store.close();

      metadata.maxFiles = 10_000;
      const report = await snap(dir);
      expect(report.snapshot).toMatchObject({ id: 1, status: 'complete' });
      expect(report.descriptions).toMatchObject({
        state: 'whole',
        asked: 8,
        described: 8,
        list: { state: 'whole', requests: 1, objects: LISTED.length },
      });
      expect(ofReading(report).filter((issue) => issue.code === 'DESCRIPTIONS_PARTIAL')).toEqual([]);
      expect(ofReading(report).filter((issue) => issue.code === 'OBJECT_LIST_NOT_READ')).toEqual([]);
      expect(described().sort()).toEqual(OBJECTS);
    });
  },
);
