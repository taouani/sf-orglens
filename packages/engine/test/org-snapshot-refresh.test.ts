/**
 * A snapshot of an org that refreshes the one before (decision records 0106 and 0133), against a mock org that holds
 * the fixture project (`helpers/mock-org.ts`, `helpers/mock-metadata.ts`). The mock lists each component with an id
 * and a date of change, which a test sets to say what changed in the org, and hands out the files of a folder, which
 * a test changes as the org would change.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { workspacePaths } from '../src/api/layout.ts';
import { takeOrgSnapshot, type OrgSnapshotTuning, type SnapshotProgress } from '../src/api/org-snapshot.ts';
import { DATED_TYPES } from '../src/api/refresh.ts';
import type { CoverageReport } from '../src/api/snapshot.ts';
import { openWorkspace } from '../src/api/workspace.ts';
import type { OrgSource } from '../src/core/config/config.ts';
import { getBlob } from '../src/store/blobs.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { readIssues, readSnapshot } from '../src/store/snapshots.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { forgetCliLogins, seedCliLogin } from './helpers/cli-logins.ts';
import { fixtureDependencyRows } from './helpers/fixture-dependencies.ts';
import { mockDependencies } from './helpers/mock-dependencies.ts';
import { metadataFromSource, type MockMetadata } from './helpers/mock-metadata.ts';
import { startMockOrg, type MockOrg } from './helpers/mock-org.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';
import { storedComponents, storedReferences } from './helpers/stored-analysis.ts';
import { CHANGES } from './live/measure-dates.ts';

const WHOLE = join(FIXTURES_DIR, 'billing-sfdx', 'force-app');
const ORG_ID = '00Dxx0000000001EAA';
const CONFIG = `schema_version = 1\n\n[sources.prod]\nkind = "org"\norg_id = "${ORG_ID}"\n`;
/** A date of change after every date the mock org makes up. */
const LATER = '2026-03-01T10:00:00.000Z';
/** The date the test org gives a component it has no date for. */
const NO_DATE = '1970-01-01T00:00:00.000Z';
/** The classes of the fixture project, which the org lists. */
const CLASSES = 36;
/** The components of the fixture project of the types a refresh takes over (`DATED_TYPES`), the classes among them. */
const DATED = 56;

const dirs = tempDirs();
const copies = tempDirs();
let mock: MockOrg;
let metadata: MockMetadata;
/** A copy of the fixture project, which the mock org hands out and a test changes. */
let FOLDER: string;

beforeAll(async () => {
  mock = await startMockOrg();
});
afterAll(async () => {
  await mock.close();
  copies.cleanUp();
});
beforeEach(async () => {
  FOLDER = join(copies.next(), 'force-app');
  cpSync(WHOLE, FOLDER, { recursive: true });
  metadata = await metadataFromSource(FOLDER);
  mock.metadata = metadata;
  mock.dependencies = mockDependencies([]);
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
  await forgetCliLogins();
  dirs.cleanUp();
});

function workspaceDir(): string {
  const dir = dirs.next();
  writeFileSync(join(dir, 'orglens.toml'), CONFIG);
  mkdirSync(join(dir, '.orglens'), { recursive: true });
  return dir;
}

const databaseOf = (dir: string): string => join(dir, '.orglens', 'orglens.db');

/** Changes a file of the org, below `main/default`. */
function changeFile(path: string, change: (text: string) => string): void {
  const file = join(FOLDER, 'main/default', path);
  writeFileSync(file, change(readFileSync(file, 'utf8')));
}

/**
 * Makes the mock org again from its folder, with the dates, ids, packages and withheld components a test set: the org
 * after its files changed. The mock reads a field of a standard object once, when it is made. The org lists the same
 * components in the same order, so each keeps its id.
 */
async function orgChanged(): Promise<void> {
  const changed = await metadataFromSource(FOLDER);
  for (const [key, value] of metadata.modifiedAt) changed.modifiedAt.set(key, value);
  for (const [key, value] of metadata.ids) changed.ids.set(key, value);
  for (const [key, value] of metadata.packaged) changed.packaged.set(key, value);
  for (const key of metadata.withheld) changed.withheld.add(key);
  metadata = changed;
  mock.metadata = changed;
}

/** A line of Apex or JavaScript more at the end of a file. */
const commented = (text: string): string => `${text}// Changed in the org.\n`;

/**
 * The types of the retrieve of the access components (decision records 0126 and 0128): the four types, what they can
 * give access to, and the definitions of the flows.
 */
const OF_ACCESS = new Set([
  'MutingPermissionSet',
  'PermissionSet',
  'PermissionSetGroup',
  'Profile',
  'ApexClass',
  'ApexPage',
  'CustomApplication',
  'CustomObject',
  'CustomPermission',
  'CustomTab',
  'Flow',
  'Layout',
  'RecordType',
  'FlowDefinition',
]);
/**
 * The members of each retrieve of the chunks: not of the retrieve of the access components, which holds a profile, a
 * class and nothing else than its types. A chunk that holds a class and a profile holds the triggers too.
 */
const chunkRetrieves = (): string[][] =>
  metadata.retrieves.filter(
    (members) =>
      !members.some((member) => member.startsWith('Profile:')) ||
      !members.some((member) => member.startsWith('ApexClass:')) ||
      !members.every((member) => OF_ACCESS.has(member.slice(0, member.indexOf(':')))),
  );

/** The members of each retrieve of the access components, sorted. */
const accessRetrieves = (): string[][] => {
  const chunks = chunkRetrieves();
  return metadata.retrieves.filter((members) => !chunks.includes(members)).map((members) => [...members].sort());
};

/** The members of these types among a list of members. */
const ofTypes = (members: readonly string[], types: readonly string[]): string[] =>
  members.filter((member) => types.includes(member.slice(0, member.indexOf(':'))));

/** What a report says of each type, without the note, which names what a refresh took over. */
const counts = (report: CoverageReport): unknown[] => report.types.map((type) => ({ ...type, note: null }));
/** The issues of the reading, as `severity CODE`. */
const codesOf = (report: CoverageReport): string[] =>
  report.issues.filter((issue) => issue.stage === 'read').map((issue) => `${issue.severity} ${issue.code}`);
const issueOf = (report: CoverageReport, code: string): unknown => {
  const found = report.issues.find((issue) => issue.code === code);
  return found === undefined ? undefined : { message: found.message, details: found.details };
};

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'a refresh of a snapshot of an org with %s',
  (driverName, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: driverName };

    /** Takes a snapshot the way the workspace does, with pauses a test can afford. */
    async function snap(
      dir: string,
      options: {
        full?: boolean;
        crossCheck?: boolean;
        tuning?: Partial<OrgSnapshotTuning>;
        onProgress?: (event: SnapshotProgress) => void;
      } = {},
    ): Promise<CoverageReport> {
      const workspace = await openWorkspace({ root: dir, env });
      const source = (await workspace.sources.list()).find((one) => one.name === 'prod') as OrgSource;
      return takeOrgSnapshot({
        paths: workspacePaths(dir),
        source,
        linked: undefined,
        env,
        openStore: () => openStore({ path: databaseOf(dir), driver }),
        full: options.full,
        crossCheck: options.crossCheck ?? false,
        onProgress: options.onProgress,
        tuning: { pollFirstMs: 5, pollMaxMs: 5, ...options.tuning },
      });
    }

    function reading<T>(dir: string, work: (store: Store) => T): T {
      const store = openStore({ path: databaseOf(dir), driver, readOnly: true });
      try {
        return work(store);
      } finally {
        store.close();
      }
    }

    function writing(dir: string, work: (store: Store) => void): void {
      const store = openStore({ path: databaseOf(dir), driver });
      try {
        work(store);
      } finally {
        store.close();
      }
    }

    /** The files of a snapshot, each with its content. */
    const filesOf = (dir: string, snapshot: number): Record<string, string> =>
      reading(dir, (store) =>
        Object.fromEntries(
          store
            .all('SELECT path, blob_id FROM snapshot_file WHERE snapshot_id = ? ORDER BY path', snapshot)
            .map((row) => [String(row['path']), Buffer.from(getBlob(store, Number(row['blob_id']))).toString('utf8')]),
        ),
      );

    /** What the analysis of a snapshot holds: its components and its references, with their places. */
    const analysisOf = (dir: string, snapshot: number): unknown =>
      reading(dir, (store) => ({
        components: storedComponents(store, snapshot),
        references: storedReferences(store, snapshot),
      }));

    /** The listed components whose files a snapshot took over. */
    const takenOver = (dir: string, snapshot: number): string[] =>
      reading(dir, (store) =>
        store
          .all(
            `SELECT type, full_name FROM inventory_item
              WHERE snapshot_id = ? AND taken_over = 1 ORDER BY type, full_name`,
            snapshot,
          )
          .map((row) => `${String(row['type'])}:${String(row['full_name'])}`),
      );

    /** Holds a refresh against a whole snapshot taken right after it: the same files, the same analysis. */
    async function expectSameAsWhole(dir: string, refresh: CoverageReport): Promise<CoverageReport> {
      const whole = await snap(dir, { full: true });
      expect(whole.snapshot).toMatchObject({ refreshedFrom: null, takenOver: 0 });
      expect(filesOf(dir, refresh.snapshot.id)).toEqual(filesOf(dir, whole.snapshot.id));
      expect(analysisOf(dir, refresh.snapshot.id)).toEqual(analysisOf(dir, whole.snapshot.id));
      expect(counts(refresh)).toEqual(counts(whole));
      expect(refresh.snapshot.status).toBe(whole.snapshot.status);
      const workspace = await openWorkspace({ root: dir, env });
      const compared = await workspace.compare(
        { source: 'prod', snapshot: refresh.snapshot.id },
        { source: 'prod', snapshot: whole.snapshot.id },
      );
      expect(compared.components).toEqual([]);
      return whole;
    }

    it('takes over what the org lists unchanged of the types whose dates move, and holds what a whole snapshot holds', async () => {
      const dir = workspaceDir();
      const first = await snap(dir);
      expect(first.snapshot).toMatchObject({ id: 1, status: 'complete', refreshedFrom: null, takenOver: 0 });
      expect(codesOf(first).filter((code) => code.includes('REFRESHED'))).toEqual([]);
      const [wholeChunk = []] = chunkRetrieves();
      const wholeAccess = accessRetrieves();
      expect(wholeAccess).toHaveLength(1);

      // The changes of the step "dates" of "Live org", each with a new date, as the test org gave them in run 60, but
      // the global value set, whose date did not move there. Run 60 did not change the permission sets and their group,
      // whose dates are measured next (decision record 0176): they are retrieved again in any case. The date of the
      // object of a changed field or rule does not move. A flow changes too, without a new date. A global value set and
      // a flow are retrieved every time.
      for (const one of CHANGES) {
        changeFile(one.path, one.change);
        if (one.type !== 'GlobalValueSet') metadata.modifiedAt.set(`${one.type}:${one.fullName}`, LATER);
      }
      changeFile('flows/Invoice_After_Save.flow-meta.xml', (text) =>
        text.replace('<label>Invoice After Save</label>', '<label>Invoice After Save (changed)</label>'),
      );
      await orgChanged();
      const events: SnapshotProgress[] = [];
      const refresh = await snap(dir, { onProgress: (event) => events.push(event) });

      // A component of each type a refresh takes over changed.
      const changedDated = CHANGES.filter((one) => DATED_TYPES.includes(one.type));
      const unchanged = DATED - changedDated.length;
      expect(refresh.snapshot).toMatchObject({ id: 2, status: 'complete', refreshedFrom: 1, takenOver: unchanged });
      expect(events.find((event) => event.step === 'planned')).toEqual({
        step: 'planned',
        snapshot: 2,
        components: 186,
        chunks: 1,
        refreshes: 1,
        takenOver: unchanged,
      });
      // The chunk asks for the changed components of the types a refresh takes over, and for no other of those types: the
      // rest it asks for as a whole snapshot does.
      const [chunk = [], ...others] = chunkRetrieves();
      expect(others).toEqual([]);
      // A retrieve names the folder as a template, as a manifest does.
      expect(ofTypes(chunk, DATED_TYPES).sort()).toEqual(
        changedDated.map((one) => one.namedAs ?? `${one.type}:${one.fullName}`).sort(),
      );
      expect(ofTypes(wholeChunk, DATED_TYPES)).toHaveLength(DATED);
      expect(chunk).toEqual(
        wholeChunk.filter(
          (member) => !DATED_TYPES.includes(member.slice(0, member.indexOf(':'))) || chunk.includes(member),
        ),
      );
      expect(takenOver(dir, 2)).toHaveLength(unchanged);
      expect(takenOver(dir, 2)).not.toContain('ApexClass:InvoiceService');
      expect(issueOf(refresh, 'SNAPSHOT_REFRESHED')).toEqual({
        message: `The snapshot refreshes snapshot #1. ${String(unchanged)} components that the org lists with the id and the date of change they had then were taken over from it and not retrieved again: 35 of the type ApexClass, 1 of the type ApexPage, 2 of the type ApexTrigger, 1 of the type AuraDefinitionBundle, 1 of the type EmailTemplate and 1 of the type LightningComponentBundle. What else the org lists was retrieved.`,
        details: {
          snapshot: 1,
          takenOver: unchanged,
          types: {
            ApexClass: 35,
            ApexPage: 1,
            ApexTrigger: 2,
            AuraDefinitionBundle: 1,
            EmailTemplate: 1,
            LightningComponentBundle: 1,
          },
        },
      });
      // The retrieve of the access components asks for what a whole snapshot asks for, also for the classes and the
      // page that were taken over, so that the profile holds their entries.
      expect(accessRetrieves()).toEqual(wholeAccess);
      expect(wholeAccess[0]).toContain('ApexPage:InvoiceDetail');
      expect(takenOver(dir, 2)).toContain('ApexPage:InvoiceDetail');
      expect(refresh.types.find((type) => type.type === 'ApexClass')).toMatchObject({
        listed: CLASSES,
        retrieved: CLASSES,
        note: '35 components were taken over from the snapshot this one refreshes, where the org lists them as unchanged since.',
      });
      expect(refresh.types.find((type) => type.type === 'CustomObject')?.note).toBeNull();

      // Every change is in the refresh: it holds what the org holds now.
      const files = filesOf(dir, 2);
      for (const path of [
        'classes/InvoiceService.cls',
        'lwc/invoiceBadge/invoiceBadge.js',
        'triggers/InvoiceLineTrigger.trigger',
        'pages/InvoiceList.page',
        'aura/invoiceNudge/invoiceNudgeController.js',
        'email/Billing/Invoice_Overdue.email',
      ]) {
        expect(files[path], path).toBe(readFileSync(join(FOLDER, 'main/default', path), 'utf8'));
      }
      expect(files['objects/Invoice__c/fields/Amount__c.field-meta.xml']).toContain('<label>Amount (changed)</label>');
      expect(files['flows/Invoice_After_Save.flow-meta.xml']).toContain('<label>Invoice After Save (changed)</label>');
      const workspace = await openWorkspace({ root: dir, env });
      const changes = await workspace.compare({ source: 'prod', snapshot: 1 }, { source: 'prod', snapshot: 2 });
      expect(changes.components.filter((one) => one.change === 'changed').map((one) => one.key)).toEqual(
        expect.arrayContaining([
          'ApexClass:invoiceservice',
          'ApexTrigger:invoicelinetrigger',
          'CustomField:account.credit_limit__c',
          'CustomField:invoice__c.amount__c',
          'Flow:invoice_after_save',
          'GlobalValueSet:billing_region',
          'LightningComponentBundle:invoicebadge',
          'ValidationRule:invoice__c.paid_requires_paid_date',
        ]),
      );

      // Pass mark 4 of the Phase 4 plan, on the mock org.
      await expectSameAsWhole(dir, refresh);
    });

    it('plans the chunks of what it does not take over by the sizes of the snapshot before, as a whole one does', async () => {
      // A translation is retrieved again with what it translates (decision record 0161), so a chunk can start anywhere,
      // and the chunks of a refresh hold only what it does not take over (decision record 0165).
      const tuning = { chunkWeight: 40 };
      const dir = workspaceDir();
      const first = await snap(dir, { tuning });
      const estimated = chunkRetrieves();
      // The first snapshot of the source plans by the estimates, and keeps what each component came back with.
      expect(issueOf(first, 'CHUNKS_SIZED')).toBeUndefined();
      const sizeOf = (snapshot: number, type: string, fullName: string): unknown =>
        reading(dir, (store) =>
          store.get(
            'SELECT files, bytes FROM inventory_item WHERE snapshot_id = ? AND type = ? AND full_name = ?',
            snapshot,
            type,
            fullName,
          ),
        );
      const firstFiles = filesOf(dir, 1);
      const bytesOf = (...paths: string[]): number =>
        paths.reduce((sum, path) => sum + Buffer.byteLength(firstFiles[path] ?? ''), 0);
      expect(sizeOf(1, 'ApexClass', 'InvoiceService')).toEqual({
        files: 2,
        bytes: bytesOf('classes/InvoiceService.cls', 'classes/InvoiceService.cls-meta.xml'),
      });
      expect(sizeOf(1, 'CustomObject', 'Invoice__c')).toEqual({
        files: 1,
        bytes: bytesOf('objects/Invoice__c/Invoice__c.object-meta.xml'),
      });

      changeFile('classes/InvoiceService.cls', commented);
      metadata.modifiedAt.set('ApexClass:InvoiceService', LATER);
      metadata.retrieves.length = 0;
      const refresh = await snap(dir, { tuning });
      expect(refresh.snapshot).toMatchObject({ id: 2, refreshedFrom: 1, takenOver: DATED - 1 });
      const sized = chunkRetrieves();
      // A retrieve names the folder of email templates as a template, as a manifest does.
      const taken = new Set(takenOver(dir, 2).map((id) => id.replace(/^EmailFolder:/, 'EmailTemplate:')));
      // Each member that is not taken over is asked for once, and the chunks are fewer: a profile, a layout and a flow
      // are one file each, which the estimates put at more.
      expect(sized.flat().sort()).toEqual(
        estimated
          .flat()
          .filter((member) => !taken.has(member))
          .sort(),
      );
      expect(sized.length).toBeLessThan(estimated.filter((chunk) => chunk.some((one) => !taken.has(one))).length);
      expect(issueOf(refresh, 'CHUNKS_SIZED')).toEqual({
        message: `The chunks were planned by the sizes the components had in snapshot #1: each of the ${String(sized.flat().length)} components to retrieve by name came back there.`,
        details: { snapshot: 1, members: sized.flat().length, measured: sized.flat().length },
      });
      // What is taken over keeps its size, so that the next snapshot can plan by it.
      expect(sizeOf(2, 'ApexClass', 'InvoiceController')).toEqual(sizeOf(1, 'ApexClass', 'InvoiceController'));
      expect(sizeOf(2, 'ApexClass', 'InvoiceService')).not.toEqual(sizeOf(1, 'ApexClass', 'InvoiceService'));

      // A whole snapshot plans by the sizes of the refresh.
      const whole = await expectSameAsWhole(dir, refresh);
      expect(issueOf(whole, 'CHUNKS_SIZED')).toMatchObject({
        details: { snapshot: 2, members: sized.flat().length + taken.size },
      });

      // Where the snapshot before holds the size of none of the components to retrieve by name, only of those taken
      // over, the chunks are planned by the estimates, and no note speaks of sizes.
      writing(dir, (store) =>
        store.run(
          "UPDATE inventory_item SET files = NULL, bytes = NULL WHERE snapshot_id = ? AND type NOT IN ('ApexClass', 'LightningComponentBundle')",
          whole.snapshot.id,
        ),
      );
      metadata.retrieves.length = 0;
      const unsized = await snap(dir, { tuning });
      expect(unsized.snapshot).toMatchObject({ refreshedFrom: whole.snapshot.id, takenOver: DATED });
      expect(issueOf(unsized, 'CHUNKS_SIZED')).toBeUndefined();
      expect(chunkRetrieves().length).toBeGreaterThan(sized.length);
    });

    it('takes over a class whose file changed where the org lists it with the date it had, until --full', async () => {
      const dir = workspaceDir();
      await snap(dir);
      const before = filesOf(dir, 1)['classes/InvoiceService.cls'];
      // The date of change is trusted: a class whose date did not move is not retrieved, also by a refresh of a refresh.
      changeFile('classes/InvoiceService.cls', commented);
      const refresh = await snap(dir);
      expect(refresh.snapshot).toMatchObject({ id: 2, refreshedFrom: 1, takenOver: DATED });
      expect(filesOf(dir, 2)['classes/InvoiceService.cls']).toBe(before);
      const again = await snap(dir);
      expect(again.snapshot).toMatchObject({ id: 3, refreshedFrom: 2, takenOver: DATED });
      expect(filesOf(dir, 3)['classes/InvoiceService.cls']).toBe(before);
      expect(filesOf(dir, 3)).toEqual(filesOf(dir, 1));

      const whole = await snap(dir, { full: true });
      expect(whole.snapshot).toMatchObject({ id: 4, refreshedFrom: null, takenOver: 0 });
      expect(codesOf(whole).filter((code) => code.includes('REFRESHED'))).toEqual([]);
      expect(filesOf(dir, 4)['classes/InvoiceService.cls']).toBe(
        readFileSync(join(FOLDER, 'main/default/classes/InvoiceService.cls'), 'utf8'),
      );
      // The next refresh takes over from the whole snapshot.
      expect((await snap(dir)).snapshot).toMatchObject({ id: 5, refreshedFrom: 4, takenOver: DATED });
      expect(filesOf(dir, 5)).toEqual(filesOf(dir, 4));
    });

    it('retrieves what has a new id or no date, did not come back before or is of a package, and drops what is gone', async () => {
      // A class the org has no date for, a class of an installed package, and a class the org does not hand out.
      metadata.modifiedAt.set('ApexClass:TriggerHandler', NO_DATE);
      metadata.packaged.set('ApexClass:InvoiceConstants', 'billing');
      metadata.withheld.add('ApexClass:InvoiceBatch');
      const dir = workspaceDir();
      const first = await snap(dir);
      expect(first.snapshot.status).toBe('partial');
      expect(codesOf(first)).toContain('error NOT_RETRIEVED');

      // The org hands the class out now, and another class was deleted and made again under its name.
      metadata.withheld.delete('ApexClass:InvoiceBatch');
      metadata.ids.set('ApexClass:InvoiceController', '01pxx0000000999AAA');
      metadata.retrieves.length = 0;
      const refresh = await snap(dir);
      const asked = [
        'ApexClass:InvoiceBatch',
        'ApexClass:InvoiceController',
        'ApexClass:TriggerHandler',
        'ApexClass:billing__InvoiceConstants',
      ];
      expect(ofTypes(chunkRetrieves().flat(), DATED_TYPES)).toEqual(asked);
      expect(refresh.snapshot).toMatchObject({
        status: 'complete',
        refreshedFrom: 1,
        takenOver: DATED - asked.length,
      });
      // A partial snapshot is refreshed as any other.
      expect(codesOf(refresh)).not.toContain('error NOT_RETRIEVED');
      await expectSameAsWhole(dir, refresh);

      // A class the org no longer lists is not in the refresh. Without it, the mock org lists the others with other
      // ids, so they are retrieved again: what matters here is that nothing of the class stays.
      rmSync(join(FOLDER, 'main/default/classes/InvoiceArchive.cls'));
      rmSync(join(FOLDER, 'main/default/classes/InvoiceArchive.cls-meta.xml'));
      await orgChanged();
      const gone = await snap(dir);
      expect(gone.snapshot.refreshedFrom).toBe(3);
      expect(Object.keys(filesOf(dir, gone.snapshot.id)).filter((path) => path.includes('InvoiceArchive'))).toEqual([]);
      expect(takenOver(dir, gone.snapshot.id)).not.toContain('ApexClass:InvoiceArchive');
      await expectSameAsWhole(dir, gone);
    });

    it('retrieves everything where the snapshot before is of another version of OrgLens or of the Metadata API', async () => {
      const dir = workspaceDir();
      await snap(dir);
      writing(dir, (store) => store.run("UPDATE snapshot SET engine_version = '0.0.1' WHERE id = 1"));
      const otherEngine = await snap(dir);
      expect(otherEngine.snapshot).toMatchObject({ id: 2, refreshedFrom: null, takenOver: 0 });
      expect(issueOf(otherEngine, 'SNAPSHOT_NOT_REFRESHED')).toEqual({
        message:
          'The snapshot before this one, #1, was taken by another version of OrgLens (0.0.1), which may read a file otherwise. So this snapshot does not refresh it, and retrieved every component.',
        details: { snapshot: 1, reason: 'engine', engineVersion: '0.0.1' },
      });
      writing(dir, (store) => store.run("UPDATE snapshot SET api_version = '65.0' WHERE id = 2"));
      const otherApi = await snap(dir);
      expect(otherApi.snapshot).toMatchObject({ id: 3, refreshedFrom: null, takenOver: 0 });
      expect(issueOf(otherApi, 'SNAPSHOT_NOT_REFRESHED')).toEqual({
        message:
          'The snapshot before this one, #2, was read with version 65.0 of the Metadata API, and the org is read with version 66.0 now, in which a file can differ. So this snapshot does not refresh it, and retrieved every component.',
        details: { snapshot: 2, reason: 'api', apiVersion: '65.0' },
      });
      expect(ofTypes(chunkRetrieves().at(-1) ?? [], DATED_TYPES)).toHaveLength(DATED);
      // A snapshot that was given up is no snapshot before: the one before it is.
      writing(dir, (store) => store.run("UPDATE snapshot SET status = 'failed' WHERE id = 3"));
      const afterGivenUp = await snap(dir);
      expect(afterGivenUp.snapshot).toMatchObject({ id: 4, refreshedFrom: null });
      expect(issueOf(afterGivenUp, 'SNAPSHOT_NOT_REFRESHED')).toMatchObject({
        details: { snapshot: 2, reason: 'api' },
      });
    });

    it('continues a refresh that was interrupted, with what it took over', async () => {
      const dir = workspaceDir();
      await snap(dir);
      changeFile('classes/InvoiceService.cls', commented);
      metadata.modifiedAt.set('ApexClass:InvoiceService', LATER);
      metadata.hold = true;
      await expect(snap(dir, { tuning: { jobMs: 20 } })).rejects.toThrow(/did not end/);
      expect(takenOver(dir, 2)).toHaveLength(DATED - 1);
      metadata.hold = false;
      metadata.retrieves.length = 0;
      const events: string[] = [];
      const refresh = await snap(dir, { onProgress: (event) => events.push(event.step) });
      expect(events).toContain('resumed');
      expect(events).not.toContain('planned');
      // The job of the chunk was asked for again: nothing was started for it, and nothing for a class taken over.
      expect(chunkRetrieves()).toEqual([]);
      expect(refresh.snapshot).toMatchObject({
        id: 2,
        status: 'complete',
        refreshedFrom: 1,
        takenOver: DATED - 1,
      });
      expect(codesOf(refresh)).toEqual(expect.arrayContaining(['info SNAPSHOT_REFRESHED', 'info SNAPSHOT_RESUMED']));
      await expectSameAsWhole(dir, refresh);
    });

    it('holds the rows of the Dependency API against a refresh as against a whole snapshot', async () => {
      // The rows name the classes by the ids the org lists them with, which a class taken over keeps.
      mock.dependencies = mockDependencies(fixtureDependencyRows(metadata));
      const dir = workspaceDir();
      await snap(dir, { crossCheck: true });
      changeFile('classes/InvoiceService.cls', commented);
      metadata.modifiedAt.set('ApexClass:InvoiceService', LATER);
      const refresh = await snap(dir, { crossCheck: true });
      expect(refresh.snapshot).toMatchObject({ id: 2, refreshedFrom: 1, takenOver: DATED - 1 });
      const whole = await snap(dir, { crossCheck: true, full: true });
      expect(whole.snapshot).toMatchObject({ id: 3, refreshedFrom: null });
      expect(refresh.crossCheck?.rows).toBe(whole.crossCheck?.rows);
      expect(refresh.crossCheck?.comparison).toEqual(whole.crossCheck?.comparison);
      expect(refresh.crossCheck?.comparison?.agreed).toBeGreaterThan(0);
      expect(refresh.crossCheck?.comparison?.missed).toEqual([]);
    });

    it('gives up an interrupted refresh with --full, and takes a whole snapshot', async () => {
      const dir = workspaceDir();
      await snap(dir);
      metadata.hold = true;
      await expect(snap(dir, { tuning: { jobMs: 20 } })).rejects.toThrow(/did not end/);
      expect(takenOver(dir, 2)).toHaveLength(DATED);
      metadata.hold = false;
      metadata.retrieves.length = 0;
      const events: string[] = [];
      const whole = await snap(dir, { full: true, onProgress: (event) => events.push(event.step) });
      expect(events).toContain('planned');
      expect(events).not.toContain('resumed');
      expect(whole.snapshot).toMatchObject({ id: 3, status: 'complete', refreshedFrom: null, takenOver: 0 });
      expect(ofTypes(chunkRetrieves().flat(), DATED_TYPES)).toHaveLength(DATED);
      reading(dir, (store) => {
        expect(readSnapshot(store, 'prod', 2)?.status).toBe('failed');
        expect(
          readIssues(store, 2)
            .filter((one) => one.code === 'SNAPSHOT_GIVEN_UP')
            .map((one) => one.message),
        ).toEqual([
          'The snapshot was interrupted and was given up, because it refreshes snapshot #1, and a whole snapshot was asked for with --full.',
        ]);
      });
      // Without --full, the next snapshot refreshes the whole one, not the one that was given up.
      expect((await snap(dir)).snapshot).toMatchObject({ id: 4, refreshedFrom: 3, takenOver: DATED });
    });
  },
);
