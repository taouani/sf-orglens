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
import { addIssue, readIssues, readSnapshot, removeIssues } from '../src/store/snapshots.ts';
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
const DATED = 59;
/**
 * The profiles, permission sets, permission set groups and muting permission sets of the fixture project, which a
 * refresh takes over where nothing that gives access changed (decision record 0177).
 */
const ACCESS = [
  'MutingPermissionSet:Invoice_No_Create',
  'PermissionSet:Invoice_Manager',
  'PermissionSet:Invoice_Viewer',
  'PermissionSetGroup:Billing_Team',
  'Profile:Billing_Clerk',
];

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

/** The four types that give access. */
const ACCESS_TYPES = [...new Set(ACCESS.map((one) => one.slice(0, one.indexOf(':'))))];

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

      // The changes of the step "dates" of "Live org", each with a new date, as the test org gave them in run 63, but
      // the global value set, whose date did not move there. The date of the object of a changed field or rule does not
      // move. A flow changes too, without a new date. A global value set and a flow are retrieved every time. A profile,
      // the permission sets, the muting permission set and the group changed, so they are retrieved again with what
      // they give access to (decision record 0177).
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
        components: 192,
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
        message: `The snapshot refreshes snapshot #1. ${String(unchanged)} components that the org lists with the id and the date of change they had then were taken over from it and not retrieved again: 35 of the type ApexClass, 1 of the type ApexPage, 2 of the type ApexTrigger, 1 of the type AuraDefinitionBundle, 1 of the type EmailTemplate, 1 of the type LightningComponentBundle and 3 of the type ReportType. What else the org lists was retrieved. The profiles, permission sets, permission set groups and muting permission sets are retrieved again with what they give access to: the org lists MutingPermissionSet Invoice_No_Create with another id or date of change.`,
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
            ReportType: 3,
          },
          access: 'retrieved',
          accessWhy: 'changed',
          accessFirst: 'MutingPermissionSet Invoice_No_Create',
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

    it('keeps a refresh whole where the snapshot it refreshed is deleted, and refreshes it next (decision record 0250)', async () => {
      const dir = workspaceDir();
      await snap(dir);
      changeFile('classes/InvoiceService.cls', commented);
      metadata.modifiedAt.set('ApexClass:InvoiceService', LATER);
      await orgChanged();
      const second = await snap(dir);
      expect(second.snapshot).toMatchObject({ id: 2, refreshedFrom: 1 });
      expect(second.snapshot.takenOver).toBeGreaterThan(30);
      const workspace = await openWorkspace({ root: dir, env });
      const held = async (): Promise<unknown> => ({
        files: filesOf(dir, 2),
        analysis: analysisOf(dir, 2),
        takenOver: takenOver(dir, 2),
        impact: await workspace.impact('prod', 'Invoice__c.Amount__c', { change: { kind: 'delete' } }),
        access: await workspace.access('prod', 'Invoice__c.Amount__c'),
        show: await workspace.show('prod', 'ApexClass:InvoiceBatch'),
      });
      const before = await held();

      expect(await workspace.snapshots.delete({ snapshots: [1] })).toMatchObject({
        deleted: true,
        sources: [{ source: 'prod', left: 1, latest: 2 }],
      });
      expect(await held()).toEqual(before);
      expect((await workspace.coverage('prod')).snapshot).toMatchObject({
        id: 2,
        refreshedFrom: null,
        takenOver: second.snapshot.takenOver,
      });
      // Analysed again, from its own files, it is the same.
      await workspace.analyse('prod');
      expect(await held()).toEqual(before);

      // The next snapshot takes over from it as it would have, also what it had taken over itself.
      const third = await snap(dir);
      expect(third.snapshot).toMatchObject({ id: 3, refreshedFrom: 2 });
      expect(takenOver(dir, 3)).toEqual(expect.arrayContaining(takenOver(dir, 2)));
      expect(takenOver(dir, 3)).toContain('ApexClass:InvoiceService');
      await workspace.snapshots.delete({ snapshots: [2] });
      await expectSameAsWhole(dir, third);
    });

    it('takes over the profiles, permission sets and their groups where nothing that gives access changed', async () => {
      const dir = workspaceDir();
      const first = await snap(dir);
      expect(issueOf(first, 'ACCESS_RETRIEVED')).toMatchObject({ details: { asked: ACCESS.length, retrieves: 1 } });
      // A profile names a class by its name, so a class that changed leaves its entries as they were.
      changeFile('classes/InvoiceService.cls', commented);
      metadata.modifiedAt.set('ApexClass:InvoiceService', LATER);
      metadata.retrieves.length = 0;
      const steps: string[] = [];
      const refresh = await snap(dir, { onProgress: (event) => steps.push(event.step) });
      expect(refresh.snapshot).toMatchObject({
        id: 2,
        status: 'complete',
        refreshedFrom: 1,
        takenOver: DATED - 1 + ACCESS.length,
      });
      expect(takenOver(dir, 2)).toEqual(expect.arrayContaining(ACCESS));
      // Nothing of the four types is asked for, in a chunk or in a retrieve of their own, which is not made.
      expect(accessRetrieves()).toEqual([]);
      expect(ofTypes(metadata.retrieves.flat(), ACCESS_TYPES)).toEqual([]);
      expect(steps).not.toContain('access');
      expect(issueOf(refresh, 'SNAPSHOT_REFRESHED')).toEqual({
        message: `The snapshot refreshes snapshot #1. ${String(DATED - 1 + ACCESS.length)} components that the org lists with the id and the date of change they had then were taken over from it and not retrieved again: 35 of the type ApexClass, 1 of the type ApexComponent, 2 of the type ApexPage, 3 of the type ApexTrigger, 2 of the type AuraDefinitionBundle, 1 of the type CustomApplication, 1 of the type CustomPermission, 1 of the type EmailFolder, 2 of the type EmailTemplate, 1 of the type ExternalCredential, 1 of the type FlexiPage, 2 of the type LightningComponentBundle, 1 of the type MutingPermissionSet, 1 of the type NamedCredential, 2 of the type PermissionSet, 1 of the type PermissionSetGroup, 1 of the type Profile, 1 of the type QuickAction and 4 of the type ReportType. What else the org lists was retrieved. The profiles, permission sets, permission set groups and muting permission sets are among them, and are not retrieved again with what they give access to: the org lists each of them, and each component they can give access to, as it did then.`,
        details: expect.objectContaining({
          snapshot: 1,
          takenOver: DATED - 1 + ACCESS.length,
          access: 'taken-over',
        }) as unknown,
      });
      const note = issueOf(refresh, 'ACCESS_RETRIEVED') as { message: string; details: Record<string, unknown> };
      expect(note.message.replace(/ It took [^.]*\.$/, '')).toBe(
        '5 components of the four types were taken over from snapshot #1, which the snapshot refreshes, and not asked for again. Each holds every access setting it held there.',
      );
      expect(note.details).toMatchObject({
        takenOverFrom: 1,
        takenOver: ACCESS.length,
        asked: 0,
        granted: 0,
        definitions: 0,
        retrieves: 0,
        whole: ACCESS.length,
        held: ACCESS.length,
        translations: 0,
      });
      expect(refresh.types.find((type) => type.type === 'Profile')).toMatchObject({
        listed: 1,
        retrieved: 1,
        note: '1 component was taken over from the snapshot this one refreshes, where the org lists it as unchanged since.',
      });
      await expectSameAsWhole(dir, refresh);
    });

    it('retrieves the settings of the profile again with the profile it took over, and holds what a whole snapshot holds (decision record 0178)', async () => {
      // The password policy and the settings of a session of the profile. The org hands a setting out without the
      // element that names its profile where the retrieve holds no profile: a stand-in for what runs 45 and 65 of "Live
      // org" showed, a setting of a profile that comes back otherwise from a chunk without the profiles.
      const POLICY = 'profilePasswordPolicies/Billing_Clerk.profilePasswordPolicy';
      const SESSION = 'profileSessionSettings/Billing_Clerk.profileSessionSetting';
      /** The file of each setting, by its type, as the org hands it out, and its text as the project holds it. */
      const SETTINGS: Readonly<Record<string, readonly [string, string]>> = {
        ProfilePasswordPolicy: [
          POLICY,
          '<?xml version="1.0" encoding="UTF-8"?>\n<ProfilePasswordPolicy xmlns="http://soap.sforce.com/2006/04/metadata">\n    <maxLoginAttempts>10</maxLoginAttempts>\n    <profile>Billing_Clerk</profile>\n</ProfilePasswordPolicy>\n',
        ],
        ProfileSessionSetting: [
          SESSION,
          '<?xml version="1.0" encoding="UTF-8"?>\n<ProfileSessionSetting xmlns="http://soap.sforce.com/2006/04/metadata">\n    <profile>Billing_Clerk</profile>\n    <sessionTimeout>120</sessionTimeout>\n</ProfileSessionSetting>\n',
        ],
      };
      for (const [path, text] of Object.values(SETTINGS)) {
        mkdirSync(join(FOLDER, 'main/default', path.slice(0, path.indexOf('/'))), { recursive: true });
        writeFileSync(join(FOLDER, 'main/default', `${path}-meta.xml`), text);
      }
      await orgChanged();
      metadata.handOutIn = (member, members) => {
        const [path, text] = SETTINGS[member.type] ?? [];
        if (path === undefined || text === undefined) return undefined;
        const withProfile = members.some((one) => one.type === 'Profile');
        return { path, text: withProfile ? text : text.replace(/ {4}<profile>[^<]*<\/profile>\n/u, '') };
      };
      const SETTING_MEMBERS = [
        'ProfilePasswordPolicy:Billing_Clerk',
        'ProfileSessionSetting:Billing_Clerk',
        'Profile:Billing_Clerk',
      ];
      const dir = workspaceDir();
      const first = await snap(dir);
      expect(metadata.retrieves.at(-1)).toEqual(SETTING_MEMBERS);
      expect(issueOf(first, 'ACCESS_RETRIEVED')).toMatchObject({
        details: { asked: ACCESS.length, retrieves: 2, settings: 2, settingsHeld: 2, settingsWhole: 2 },
      });
      changeFile('classes/InvoiceService.cls', commented);
      metadata.modifiedAt.set('ApexClass:InvoiceService', LATER);
      metadata.retrieves.length = 0;
      const steps: string[] = [];
      const refresh = await snap(dir, { onProgress: (event) => steps.push(event.step) });
      expect(refresh.snapshot).toMatchObject({ refreshedFrom: 1, takenOver: DATED - 1 + ACCESS.length });
      expect(takenOver(dir, 2)).toEqual(expect.arrayContaining(ACCESS));
      // The chunks hold the settings without the profile, which was taken over. They are asked for again with it, as
      // the one retrieve of their own, and the profile is not kept from it.
      expect(chunkRetrieves().slice(0, -1).flat()).toEqual(expect.arrayContaining(SETTING_MEMBERS.slice(0, 2)));
      expect(metadata.retrieves.at(-1)).toEqual(SETTING_MEMBERS);
      expect(accessRetrieves()).toEqual([]);
      expect(steps).toContain('access');
      const files = filesOf(dir, 2);
      for (const [path, text] of Object.values(SETTINGS)) expect(files[`${path}-meta.xml`], path).toBe(text);
      const note = issueOf(refresh, 'ACCESS_RETRIEVED') as { message: string; details: Record<string, unknown> };
      expect(note.message.replace(/ It took [^.]*\.$/, '')).toBe(
        '5 components of the four types were taken over from snapshot #1, which the snapshot refreshes, and not asked for again. Each holds every access setting it held there. 2 settings of profiles of the types ProfilePasswordPolicy and ProfileSessionSetting were asked for again with the 1 profile the snapshot holds, in 1 retrieve. Each came back.',
      );
      expect(note.details).toMatchObject({ takenOverFrom: 1, asked: 0, retrieves: 1, settings: 2, settingsWhole: 2 });
      await expectSameAsWhole(dir, refresh);
    });

    it('keeps what the snapshot before said of the access of a profile to a flow whose definition did not come back', async () => {
      metadata.withheld.add('FlowDefinition:Invoice_Object_Name');
      const dir = workspaceDir();
      const first = await snap(dir);
      const gapOf = (report: CoverageReport): unknown =>
        report.issues.filter((one) => one.code === 'FLOW_ACCESS_UNKNOWN').map((one) => [one.message, one.details]);
      expect(gapOf(first)).toHaveLength(1);
      const refresh = await snap(dir);
      expect(issueOf(refresh, 'SNAPSHOT_REFRESHED')).toMatchObject({ details: { access: 'taken-over' } });
      expect(gapOf(refresh)).toEqual(gapOf(first));
      expect((issueOf(refresh, 'ACCESS_RETRIEVED') as { message: string }).message).toContain(
        'Each holds every access setting it held there, but 1 profile may lack its access to 1 flow.',
      );
      const whole = await expectSameAsWhole(dir, refresh);
      expect(gapOf(whole)).toEqual(gapOf(first));
    });

    it('retrieves the profiles, permission sets and their groups again where it retrieved other components they can give access to', async () => {
      // The org did not hand out a class for the first snapshot, so a profile was retrieved without it.
      metadata.withheld.add('ApexClass:InvoiceBatch');
      const dir = workspaceDir();
      await snap(dir);
      // It hands the class out now: a profile retrieved with it can hold an entry for it. The org lists all as it did.
      metadata.withheld.delete('ApexClass:InvoiceBatch');
      metadata.retrieves.length = 0;
      const refresh = await snap(dir);
      const note = issueOf(refresh, 'SNAPSHOT_REFRESHED') as { message: string; details: Record<string, unknown> };
      expect(note.details).toMatchObject({
        snapshot: 1,
        takenOver: DATED - 1,
        access: 'retrieved',
        accessWhy: 'retrieved-apart',
        accessFirst: 'ApexClass InvoiceBatch',
      });
      expect(Object.keys(note.details['types'] as object).filter((type) => ACCESS_TYPES.includes(type))).toEqual([]);
      expect(note.message).toContain(
        ' and 4 of the type ReportType. What else the org lists was retrieved. The profiles, permission sets, permission set groups and muting permission sets are retrieved again with what they give access to: only one of the snapshot and snapshot #1 retrieved ApexClass InvoiceBatch, which they can give access to.',
      );
      expect(note.message).not.toContain('of the type Profile');
      expect(refresh.snapshot).toMatchObject({ refreshedFrom: 1, takenOver: DATED - 1 });
      expect(takenOver(dir, 2).filter((one) => ACCESS.includes(one))).toEqual([]);
      // They were retrieved with the class, as a whole snapshot retrieves them.
      const [retrieve = [], ...others] = accessRetrieves();
      expect(others).toEqual([]);
      expect(ofTypes(retrieve, ACCESS_TYPES)).toEqual(ACCESS);
      expect(retrieve).toContain('ApexClass:InvoiceBatch');
      const retrieved = issueOf(refresh, 'ACCESS_RETRIEVED') as { details: Record<string, unknown> };
      expect(retrieved.details).toMatchObject({ asked: ACCESS.length, whole: ACCESS.length });
      expect(retrieved.details).not.toHaveProperty('takenOverFrom');
      expect(refresh.types.find((type) => type.type === 'Profile')?.note ?? '').not.toContain('taken over');
      await expectSameAsWhole(dir, refresh);

      // The org changed the class and does not hand it out now, which it did for the whole snapshot.
      metadata.modifiedAt.set('ApexClass:InvoiceBatch', LATER);
      metadata.withheld.add('ApexClass:InvoiceBatch');
      const missing = await snap(dir);
      expect(missing.snapshot.refreshedFrom).toBe(3);
      expect(issueOf(missing, 'SNAPSHOT_REFRESHED')).toMatchObject({
        details: { access: 'retrieved', accessWhy: 'retrieved-apart', accessFirst: 'ApexClass InvoiceBatch' },
      });
      // Nothing changed since: they are taken over again.
      const again = await snap(dir);
      expect(issueOf(again, 'SNAPSHOT_REFRESHED')).toMatchObject({ details: { access: 'taken-over' } });
      expect(takenOver(dir, again.snapshot.id).filter((one) => ACCESS.includes(one))).toEqual(ACCESS);
    });

    /**
     * The limit of each of the two tests of the reasons, which take a dozen snapshots each: about 8 seconds on a machine
     * of the author, and 20 on the Linux runner of CI that measures the coverage, where the limit of 20 seconds of every
     * test stopped them. A Windows runner is slower still.
     */
    const REASONS_LIMIT_MS = 120_000;

    /** What a refresh did with the four types that give access, as the test of the reasons follows it. */
    interface Refreshes {
      readonly dir: string;
      /** The latest snapshot. */
      latest: number;
      /** Takes a refresh, and says what it did with the four types and why, as its note says it. */
      readonly refreshed: () => Promise<unknown>;
      /** The org lists each component with the id and the date it listed it with for the latest snapshot. */
      readonly pinListing: () => void;
    }

    /** A first snapshot of the org with an installed package, which it lists with a date that an upgrade can move. */
    async function withPackage(): Promise<Refreshes> {
      const installed = join(FOLDER, 'main/default/installedPackages');
      mkdirSync(installed);
      writeFileSync(
        join(installed, 'Lantern.installedPackage-meta.xml'),
        '<?xml version="1.0" encoding="UTF-8"?>\n<InstalledPackage xmlns="http://soap.sforce.com/2006/04/metadata">\n    <activateRSS>false</activateRSS>\n    <securityType>AdminsOnly</securityType>\n    <versionNumber>1.0</versionNumber>\n</InstalledPackage>\n',
      );
      await orgChanged();
      const dir = workspaceDir();
      const first = await snap(dir);
      expect(first.types.find((type) => type.type === 'InstalledPackage')).toMatchObject({ listed: 1 });
      const state: Refreshes = {
        dir,
        latest: first.snapshot.id,
        refreshed: async () => {
          metadata.retrieves.length = 0;
          const report = await snap(dir);
          expect(report.snapshot.refreshedFrom).toBe(state.latest);
          state.latest = report.snapshot.id;
          const { details } = issueOf(report, 'SNAPSHOT_REFRESHED') as { details: Record<string, unknown> };
          const lent = details['access'] === 'taken-over';
          // They are taken over all together, or asked for again in a retrieve of their own, as a whole snapshot does.
          expect(takenOver(dir, state.latest).filter((one) => ACCESS.includes(one))).toEqual(lent ? ACCESS : []);
          expect(accessRetrieves().map((members) => ofTypes(members, ACCESS_TYPES))).toEqual(lent ? [] : [ACCESS]);
          return lent ? 'taken-over' : [details['accessWhy'], details['accessFirst']];
        },
        pinListing: () => {
          reading(dir, (store) => {
            for (const row of store.all(
              'SELECT type, full_name, salesforce_id, last_modified_at FROM inventory_item WHERE snapshot_id = ? AND listed = 1',
              state.latest,
            )) {
              const id = `${String(row['type'])}:${String(row['full_name'])}`;
              metadata.ids.set(id, String(row['salesforce_id']));
              metadata.modifiedAt.set(id, String(row['last_modified_at']));
            }
          });
        },
      };
      return state;
    }

    it(
      'retrieves the profiles, permission sets and their groups again where one of them or what they can give access to changed',
      async () => {
        const state = await withPackage();
        const { dir, refreshed, pinListing } = state;
        // One of them is listed with no date, which cannot tell a change, and then with a date again.
        metadata.modifiedAt.set('Profile:Billing_Clerk', NO_DATE);
        expect(await refreshed()).toEqual(['changed', 'Profile Billing_Clerk']);
        metadata.modifiedAt.set('Profile:Billing_Clerk', LATER);
        expect(await refreshed()).toEqual(['changed', 'Profile Billing_Clerk']);
        // One of them was deleted and made again under its name.
        metadata.ids.set('PermissionSetGroup:Billing_Team', '0PGxx0000000999AAA');
        expect(await refreshed()).toEqual(['changed', 'PermissionSetGroup Billing_Team']);
        // A class they can give access to was deleted and made again under its name: a profile loses its entry.
        metadata.ids.set('ApexClass:InvoiceController', '01pxx0000000999AAA');
        expect(await refreshed()).toEqual(['added-or-removed', 'ApexClass InvoiceController']);
        // The package was upgraded, which can change what a permission set of it gives.
        metadata.modifiedAt.set('InstalledPackage:Lantern', LATER);
        expect(await refreshed()).toEqual(['added-or-removed', 'InstalledPackage Lantern']);
        // The org lists the package with no date, which cannot tell an upgrade, and then with a date again.
        metadata.modifiedAt.set('InstalledPackage:Lantern', NO_DATE);
        expect(await refreshed()).toEqual(['changed', 'InstalledPackage Lantern']);
        metadata.modifiedAt.set('InstalledPackage:Lantern', LATER);
        expect(await refreshed()).toEqual(['added-or-removed', 'InstalledPackage Lantern']);
        // The definition of a flow, which goes with their retrieve, was made again.
        metadata.ids.set('FlowDefinition:Invoice_Object_Name', '300xx0000000999AAA');
        expect(await refreshed()).toEqual(['added-or-removed', 'FlowDefinition Invoice_Object_Name']);
        // A field was added, which a profile can hold an entry for.
        pinListing();
        const fields = join(FOLDER, 'main/default/objects/Invoice__c/fields');
        writeFileSync(
          join(fields, 'Wick__c.field-meta.xml'),
          readFileSync(join(fields, 'Amount__c.field-meta.xml'), 'utf8').replaceAll('Amount', 'Wick'),
        );
        metadata.ids.set('CustomField:Invoice__c.Wick__c', '00Nxx0000000999AAA');
        await orgChanged();
        expect(await refreshed()).toEqual(['added-or-removed', 'CustomField Invoice__c.Wick__c']);
        // One of them was deleted.
        pinListing();
        rmSync(join(FOLDER, 'main/default/permissionsets/Invoice_Viewer.permissionset-meta.xml'));
        await orgChanged();
        metadata.retrieves.length = 0;
        const removed = await snap(dir);
        expect(removed.snapshot.refreshedFrom).toBe(state.latest);
        expect(issueOf(removed, 'SNAPSHOT_REFRESHED')).toMatchObject({
          details: { access: 'retrieved', accessWhy: 'added-or-removed', accessFirst: 'PermissionSet Invoice_Viewer' },
        });
        // Nothing changed since: they are taken over again.
        const again = await snap(dir);
        expect(issueOf(again, 'SNAPSHOT_REFRESHED')).toMatchObject({ details: { access: 'taken-over' } });
        expect(takenOver(dir, again.snapshot.id).filter((one) => ACCESS.includes(one))).toHaveLength(ACCESS.length - 1);
        await expectSameAsWhole(dir, again);
      },
      REASONS_LIMIT_MS,
    );

    it(
      'retrieves the profiles, permission sets and their groups again where the org or the snapshot before cannot tell whether they changed',
      async () => {
        const state = await withPackage();
        const { dir, refreshed } = state;
        // The source leaves the installed packages out, also for the snapshot before, and then reads them again.
        writeFileSync(join(dir, 'orglens.toml'), `${CONFIG}exclude_types = ["InstalledPackage"]\n`);
        expect(await refreshed()).toEqual(['not-listed', 'InstalledPackage']);
        expect(await refreshed()).toEqual(['not-listed', 'InstalledPackage']);
        writeFileSync(join(dir, 'orglens.toml'), CONFIG);
        expect(await refreshed()).toEqual(['not-listed', 'InstalledPackage']);
        // The org refused to list the tabs, also for the snapshot before, and then listed them again.
        metadata.failing.add('CustomTab');
        expect(await refreshed()).toEqual(['not-listed', 'CustomTab']);
        expect(await refreshed()).toEqual(['not-listed', 'CustomTab']);
        metadata.failing.delete('CustomTab');
        expect(await refreshed()).toEqual(['not-listed', 'CustomTab']);
        // The snapshot before did not hold every access setting of them, or did not retrieve them again.
        writing(dir, (store) => {
          addIssue(store, state.latest, {
            severity: 'warning',
            code: 'ACCESS_INCOMPLETE',
            message: 'Made up by the test.',
            componentKey: null,
            details: null,
          });
        });
        expect(await refreshed()).toEqual(['not-retrieved-before', 'MutingPermissionSet Invoice_No_Create']);
        writing(dir, (store) => {
          removeIssues(store, state.latest, ['ACCESS_RETRIEVED']);
        });
        expect(await refreshed()).toEqual(['not-retrieved-before', 'MutingPermissionSet Invoice_No_Create']);
        // The snapshot before holds a profile the org did not list, as a whole snapshot keeps one that came back.
        writing(dir, (store) => {
          store.run(
            `INSERT INTO inventory_item (snapshot_id, type, full_name, listed, retrieved)
            VALUES (?, 'Profile', 'Some_Profile_Of_The_Org', 0, 1)`,
            state.latest,
          );
        });
        expect(await refreshed()).toEqual(['not-retrieved-before', 'Profile Some_Profile_Of_The_Org']);
        // The snapshot before holds one of them under another name than the org lists it with.
        writing(dir, (store) => {
          store.run(
            `UPDATE inventory_item SET came_back_as = 'Wick'
            WHERE snapshot_id = ? AND type = 'Profile' AND full_name = 'Billing_Clerk'`,
            state.latest,
          );
        });
        expect(await refreshed()).toEqual(['not-retrieved-before', 'Profile Billing_Clerk']);
        // The snapshot before holds no file of one of them.
        writing(dir, (store) => {
          store.run(
            'DELETE FROM snapshot_file WHERE snapshot_id = ? AND path = ?',
            state.latest,
            'mutingpermissionsets/Invoice_No_Create.mutingpermissionset-meta.xml',
          );
        });
        expect(await refreshed()).toEqual(['not-retrieved-before', 'MutingPermissionSet Invoice_No_Create']);
        // Nothing changed since: they are taken over again.
        expect(await refreshed()).toBe('taken-over');
      },
      REASONS_LIMIT_MS,
    );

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
      // Nothing that gives access changed, so the profile, the permission sets and their group are taken over too.
      expect(refresh.snapshot).toMatchObject({ id: 2, refreshedFrom: 1, takenOver: DATED - 1 + ACCESS.length });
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
      expect(unsized.snapshot).toMatchObject({ refreshedFrom: whole.snapshot.id, takenOver: DATED + ACCESS.length });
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
      expect(refresh.snapshot).toMatchObject({ id: 2, refreshedFrom: 1, takenOver: DATED + ACCESS.length });
      expect(filesOf(dir, 2)['classes/InvoiceService.cls']).toBe(before);
      // A refresh of a refresh takes over the profile, the permission sets and their group from it.
      const again = await snap(dir);
      expect(again.snapshot).toMatchObject({ id: 3, refreshedFrom: 2, takenOver: DATED + ACCESS.length });
      expect(filesOf(dir, 3)['classes/InvoiceService.cls']).toBe(before);
      expect(filesOf(dir, 3)).toEqual(filesOf(dir, 1));

      const whole = await snap(dir, { full: true });
      expect(whole.snapshot).toMatchObject({ id: 4, refreshedFrom: null, takenOver: 0 });
      expect(codesOf(whole).filter((code) => code.includes('REFRESHED'))).toEqual([]);
      expect(filesOf(dir, 4)['classes/InvoiceService.cls']).toBe(
        readFileSync(join(FOLDER, 'main/default/classes/InvoiceService.cls'), 'utf8'),
      );
      // The next refresh takes over from the whole snapshot.
      expect((await snap(dir)).snapshot).toMatchObject({ id: 5, refreshedFrom: 4, takenOver: DATED + ACCESS.length });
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
      expect(takenOver(dir, 2)).toHaveLength(DATED - 1 + ACCESS.length);
      metadata.hold = false;
      metadata.retrieves.length = 0;
      const events: string[] = [];
      const refresh = await snap(dir, { onProgress: (event) => events.push(event.step) });
      expect(events).toContain('resumed');
      expect(events).not.toContain('planned');
      // The job of the chunk was asked for again: nothing was started for it, and nothing for a class taken over. The
      // refresh that is continued keeps the profile, the permission sets and their group it took over.
      expect(chunkRetrieves()).toEqual([]);
      expect(accessRetrieves()).toEqual([]);
      expect(refresh.snapshot).toMatchObject({
        id: 2,
        status: 'complete',
        refreshedFrom: 1,
        takenOver: DATED - 1 + ACCESS.length,
      });
      expect(issueOf(refresh, 'ACCESS_RETRIEVED')).toMatchObject({ details: { takenOverFrom: 1, asked: 0 } });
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
      const asked = mock.dependencies.queries.length;
      const refresh = await snap(dir, { crossCheck: true });
      expect(refresh.snapshot).toMatchObject({ id: 2, refreshedFrom: 1, takenOver: DATED - 1 + ACCESS.length });
      const ofRefresh = mock.dependencies.queries.slice(asked);
      // The refresh keeps the rows of the components it took over, and asks for every type as a whole snapshot does
      // (decision record 0179): an answer that is not near the limit holds the rows of the changed class, and the rows
      // kept are held against it.
      expect(issueOf(refresh, 'CROSS_CHECK_KEPT')).toEqual({
        message:
          'The cross-check kept 204 rows of the Dependency API of snapshot #1, which the snapshot refreshes, of 49 components the refresh took over whose rows that snapshot read whole: ApexClass 35, ApexComponent 1, ApexPage 2, ApexTrigger 3, AuraDefinitionBundle 2, EmailTemplate 2, FlexiPage 1, LightningComponentBundle 2 and QuickAction 1. It asked the org for every type as a whole snapshot does, and where the rows of one of these types are near the limit, for those of its other components and of one it kept.',
        details: {
          keptFrom: 1,
          rows: 204,
          components: 49,
          types: {
            ApexClass: 35,
            ApexComponent: 1,
            ApexPage: 2,
            ApexTrigger: 3,
            AuraDefinitionBundle: 2,
            EmailTemplate: 2,
            FlexiPage: 1,
            LightningComponentBundle: 2,
            QuickAction: 1,
          },
          why: null,
        },
      });
      expect(ofRefresh.filter((soql) => soql.includes("MetadataComponentType = 'ApexClass'"))).toEqual([
        expect.stringMatching(/ WHERE MetadataComponentType = 'ApexClass'$/),
      ]);
      expect(ofRefresh.length).toBe(asked);
      expect(refresh.crossCheck).toMatchObject({ state: 'whole', queriesCutOff: 0, queriesFailed: 0 });
      const whole = await snap(dir, { crossCheck: true, full: true });
      expect(whole.snapshot).toMatchObject({ id: 3, refreshedFrom: null });
      expect(refresh.crossCheck?.rows).toBe(whole.crossCheck?.rows);
      expect(refresh.crossCheck?.comparison).toEqual(whole.crossCheck?.comparison);
      expect(refresh.crossCheck?.comparison?.agreed).toBeGreaterThan(0);
      expect(refresh.crossCheck?.comparison?.missed).toEqual([]);
      expect(issueOf(whole, 'CROSS_CHECK_KEPT')).toBeUndefined();
      // A refresh of the refresh keeps the rows the refresh kept or read, of every class now.
      const again = await snap(dir, { crossCheck: true });
      expect(again.snapshot).toMatchObject({ id: 4, refreshedFrom: 3 });
      expect(issueOf(again, 'CROSS_CHECK_KEPT')).toMatchObject({ details: { keptFrom: 3, types: { ApexClass: 36 } } });
      expect(again.crossCheck?.comparison).toEqual(whole.crossCheck?.comparison);
    });

    it('reads the Dependency API of a refresh again where the org could not be reached, with the rows it keeps (decision record 0212)', async () => {
      mock.dependencies = mockDependencies(fixtureDependencyRows(metadata));
      const dir = workspaceDir();
      const before = await snap(dir, { crossCheck: true });
      changeFile('classes/InvoiceService.cls', commented);
      metadata.modifiedAt.set('ApexClass:InvoiceService', LATER);
      // The first query for the rows of one type, and its repetition, are cut before the descriptions.
      let describing = false;
      let cutAt: string | null = null;
      mock.intercept = (request) => {
        if (/\/sobjects\/[^/]+\/describe$/.test(request.path)) describing = true;
        const soql = request.query.get('q') ?? '';
        if (describing || !soql.includes(' FROM MetadataComponentDependency WHERE ')) return undefined;
        cutAt ??= soql;
        return soql === cutAt ? { status: 200, body: '{"records": [', halfway: 'cut' } : undefined;
      };
      const refresh = await snap(dir, { crossCheck: true, tuning: { dependencies: { repeatAfterMs: 1 } } });
      expect(refresh.snapshot).toMatchObject({ id: 2, refreshedFrom: 1, takenOver: DATED - 1 + ACCESS.length });
      expect(issueOf(refresh, 'CROSS_CHECK_READ_AGAIN')).toMatchObject({ details: { kept: 'second' } });
      // One note of what it kept, of the reading it holds, as a refresh writes it where nothing fails.
      expect(refresh.issues.filter((issue) => issue.code === 'CROSS_CHECK_KEPT')).toHaveLength(1);
      expect(issueOf(refresh, 'CROSS_CHECK_KEPT')).toMatchObject({
        details: { keptFrom: 1, rows: 204, components: 49, why: null },
      });
      expect(refresh.crossCheck).toMatchObject({ state: 'whole', queriesCutOff: 0, queriesFailed: 0 });
      expect(refresh.crossCheck?.rows).toBe(before.crossCheck?.rows);
      expect(refresh.crossCheck?.comparison?.missed).toEqual([]);
    });

    it('keeps no row of the Dependency API where the snapshot before did not read them whole, and says why (decision record 0179)', async () => {
      mock.dependencies = mockDependencies(fixtureDependencyRows(metadata));
      const dir = workspaceDir();
      // The snapshot before did not ask the Dependency API.
      await snap(dir);
      const unasked = await snap(dir, { crossCheck: true });
      expect(issueOf(unasked, 'CROSS_CHECK_KEPT')).toMatchObject({
        message:
          'The cross-check kept no row of the Dependency API of snapshot #1, which the snapshot refreshes: that snapshot holds no rows of the Dependency API that the org gave. It asked the org for every row, as a whole snapshot does.',
        details: { keptFrom: 1, rows: 0, components: 0, types: {}, why: 'not-read' },
      });
      // A reading that an earlier version stored without its scope, and that is not whole.
      writing(dir, (store) => {
        store.run(
          "UPDATE snapshot_dependency_reading SET state = 'partial', cut_off = 1, scope = NULL WHERE snapshot_id = 2",
        );
      });
      const unscoped = await snap(dir, { crossCheck: true });
      expect(issueOf(unscoped, 'CROSS_CHECK_KEPT')).toMatchObject({ details: { keptFrom: 2, why: 'not-scoped' } });
      // The same reading, whole: it read every row whole, also of the types it did not ask for by name, which have none.
      writing(dir, (store) => {
        store.run(
          "UPDATE snapshot_dependency_reading SET state = 'whole', cut_off = 0, scope = NULL WHERE snapshot_id = 3",
        );
      });
      const whole = await snap(dir, { crossCheck: true });
      expect(issueOf(whole, 'CROSS_CHECK_KEPT')).toMatchObject({
        details: { keptFrom: 3, components: 64, why: null },
      });
      // A reading that read no type of the components taken over to the end, or each of them in doubt.
      writing(dir, (store) => {
        store.run(
          `UPDATE snapshot_dependency_reading SET scope = json_object('wholeTypes', json_array('CustomField'),
             'doubtful', json_array(), 'unproven', json_array()) WHERE snapshot_id = 4`,
        );
      });
      const none = await snap(dir, { crossCheck: true });
      expect(issueOf(none, 'CROSS_CHECK_KEPT')).toMatchObject({ details: { keptFrom: 4, why: 'none-whole' } });
      // One class in doubt is not kept, the others are, and are held against the answer for the type.
      const id = metadata.idOf('ApexClass', 'InvoiceService') ?? '';
      writing(dir, (store) => {
        store.run(
          `UPDATE snapshot_dependency_reading SET scope = json_object('wholeTypes', json_array('ApexClass'),
             'doubtful', json_array(?), 'unproven', json_array()) WHERE snapshot_id = 5`,
          id.slice(0, 15),
        );
      });
      const asked = mock.dependencies.queries.length;
      const doubted = await snap(dir, { crossCheck: true });
      expect(issueOf(doubted, 'CROSS_CHECK_KEPT')).toMatchObject({
        details: { keptFrom: 5, types: { ApexClass: 35 } },
      });
      expect(
        mock.dependencies.queries.slice(asked).filter((soql) => soql.includes("MetadataComponentType = 'ApexClass'")),
      ).toEqual([expect.stringMatching(/ WHERE MetadataComponentType = 'ApexClass'$/)]);
      for (const report of [unasked, unscoped, whole, none, doubted]) {
        expect(report.crossCheck?.comparison?.missed).toEqual([]);
        expect(report.crossCheck?.state).toBe('whole');
      }
      // Where the org answers no query, nothing is kept.
      mock.dependencies.refuse = () => 'INVALID_TYPE';
      const refused = await snap(dir, { crossCheck: true });
      expect(refused.crossCheck?.state).toBe('none');
      expect(issueOf(refused, 'CROSS_CHECK_KEPT')).toMatchObject({
        message:
          'The cross-check kept no row of the Dependency API of snapshot #6, which the snapshot refreshes: the org answered no query. It asked the org for every row, as a whole snapshot does.',
        details: { keptFrom: 6, rows: 0, components: 0, types: {}, why: 'not-answered' },
      });
    });

    it('keeps the components of which the snapshot before read no row (decision record 0179)', async () => {
      // The org reports no row: every type it was asked for is whole, with none.
      const dir = workspaceDir();
      await snap(dir, { crossCheck: true });
      const refresh = await snap(dir, { crossCheck: true });
      expect(refresh.crossCheck).toMatchObject({ state: 'whole', rows: 0 });
      expect(issueOf(refresh, 'CROSS_CHECK_KEPT')).toMatchObject({
        message: expect.stringMatching(
          /^The cross-check kept 0 rows of the Dependency API of snapshot #1, which the snapshot refreshes, of \d+ components the refresh took over /,
        ) as string,
        details: { keptFrom: 1, rows: 0, why: null },
      });
      expect(refresh.issues.find((one) => one.code === 'CROSS_CHECK_KEPT')?.details['components']).toBeGreaterThan(0);
    });

    it('gives up an interrupted refresh with --full, and takes a whole snapshot', async () => {
      const dir = workspaceDir();
      await snap(dir);
      metadata.hold = true;
      await expect(snap(dir, { tuning: { jobMs: 20 } })).rejects.toThrow(/did not end/);
      expect(takenOver(dir, 2)).toHaveLength(DATED + ACCESS.length);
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
      expect((await snap(dir)).snapshot).toMatchObject({ id: 4, refreshedFrom: 3, takenOver: DATED + ACCESS.length });
    });
  },
);
