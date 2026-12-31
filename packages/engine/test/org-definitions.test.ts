/**
 * A repository that takes missing definitions from the org it tracks (`org_definitions`, decision record 0254): which
 * snapshot of the org an analysis uses, that every answer names it, and that two commits are compared with the same one.
 *
 * What the readers make of the definitions is held by `extraction-org-definitions.test.ts`. Here the snapshots of the
 * org are written into the database as a snapshot of an org stores its files, and nothing reaches an org.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { definitionsWanted, readOrgDefinitions } from '../src/api/org-definitions.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import type { GitSource } from '../src/core/config/config.ts';
import { writeDescriptions, writeObjectList } from '../src/store/descriptions.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { addSnapshotFile, ensureSource, insertSnapshot } from '../src/store/snapshots.ts';
import { createRepo, PROJECT_JSON, type TestRepo } from './helpers/git-repo.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(temp.cleanUp);

const ORG_ID = '00Dxx0000000001EAA';
const DIR = 'force-app/main/default';
const meta = (type: string, body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<${type} xmlns="http://soap.sforce.com/2006/04/metadata">${body}</${type}>\n`;
const lookup = (to: string): string =>
  meta(
    'CustomField',
    `<fullName>Below__c</fullName><label>Below</label><type>Lookup</type><referenceTo>${to}</referenceTo>`,
  );
const rig = (more = ''): string =>
  `public class Rig { public static Object depth(Halyard__c h) { return h.Below__r.Depth__c; }${more} }\n`;

/** The files of an org whose lookup field `Below__c` leads to the object `to`. */
const orgFiles = (to: string): Readonly<Record<string, string>> => ({
  'objects/Halyard__c/Halyard__c.object-meta.xml': meta('CustomObject', '<label>Halyard</label>'),
  'objects/Halyard__c/fields/Below__c.field-meta.xml': lookup(to),
  [`objects/${to}/fields/Depth__c.field-meta.xml`]: meta(
    'CustomField',
    '<fullName>Depth__c</fullName><label>Depth</label><type>Number</type>',
  ),
});

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'definitions of an org with %s',
  (name, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: name };

    /** A workspace whose repository holds one class and tracks the org `prod`, with `setting` as the last line of it. */
    async function setUp(setting = 'org_definitions = true'): Promise<{
      repo: TestRepo;
      database: string;
      workspace: Workspace;
      reopen: (setting: string) => Promise<Workspace>;
    }> {
      const root = temp.next();
      const repo = createRepo(root);
      repo.write('sfdx-project.json', PROJECT_JSON);
      repo.write('.gitignore', '.orglens/\n');
      repo.write(`${DIR}/classes/Rig.cls`, rig());
      repo.write(`${DIR}/classes/Rig.cls-meta.xml`, meta('ApexClass', '<apiVersion>65.0</apiVersion>'));
      const config = (last: string): string =>
        `schema_version = 1\n[sources.prod]\nkind = "org"\n[sources.repo]\nkind = "git"\npaths = ["force-app"]\ntracks = "prod"\n${last}\n`;
      const reopen = (last: string): Promise<Workspace> => {
        writeFileSync(join(root, 'orglens.toml'), config(last));
        return openWorkspace({ root, env });
      };
      const workspace = await reopen(setting);
      repo.commit();
      return { repo, database: join(root, '.orglens', 'orglens.db'), workspace, reopen };
    }

    function inStore<T>(database: string, work: (store: Store) => T): T {
      const store = openStore({ path: database, driver });
      try {
        return store.write(() => work(store));
      } finally {
        store.close();
      }
    }

    /** Writes a snapshot of the org whose lookup field leads to `to`, and gives its number. */
    const orgSnapshot = (
      database: string,
      to: string,
      status: 'complete' | 'partial' | 'failed' = 'complete',
      more: (store: Store, id: number) => void = () => undefined,
    ): number =>
      inStore(database, (store) => {
        const at = '2026-01-31T09:30:00.000Z';
        const id = insertSnapshot(store, {
          sourceId: ensureSource(store, { name: 'prod', kind: 'org', createdAt: at, orgId: ORG_ID }),
          status,
          startedAt: at,
          finishedAt: at,
          engineVersion: '0.0.0',
          apiVersion: '66.0',
          orgId: ORG_ID,
          gitCommit: null,
        });
        for (const [path, text] of Object.entries(orgFiles(to))) addSnapshotFile(store, id, path, Buffer.from(text));
        more(store, id);
        return id;
      });

    const from = (snapshot: number): object => ({ source: 'prod', snapshot, finishedAt: '2026-01-31T09:30:00.000Z' });
    const codesOf = (report: { issues: readonly { code: string }[] }): string[] =>
      report.issues.map((issue) => issue.code).sort();
    const GUESSED = ['PATH_NOT_FOLLOWED', 'RELATIONSHIP_GUESSED'];

    it('are used only where the source asks for them', async () => {
      const { database, workspace, reopen } = await setUp('');
      await workspace.snapshot('repo');
      const org = orgSnapshot(database, 'Kedge__c');
      const without = await workspace.analyse('repo');
      expect(without.analysis?.definitionsFrom).toBeNull();
      expect(codesOf(without)).toEqual(GUESSED);
      const said = await (await reopen('org_definitions = false')).analyse('repo');
      expect(said.analysis?.definitionsFrom).toBeNull();
      const used = await (await reopen('org_definitions = true')).analyse('repo');
      expect(used.analysis?.definitionsFrom).toEqual(from(org));
      expect(codesOf(used)).toEqual([]);
    });

    it('are none where the org has no snapshot, which a note says', async () => {
      const { database, workspace } = await setUp();
      const report = await workspace.snapshot('repo');
      expect(report.analysis).toMatchObject({ definitionsFrom: null, complete: true });
      expect(codesOf(report)).toEqual(['ORG_DEFINITIONS_NOT_FOUND', ...GUESSED].sort());
      expect(report.issues.find((issue) => issue.code === 'ORG_DEFINITIONS_NOT_FOUND')).toMatchObject({
        severity: 'info',
        stage: 'analysis',
        details: { source: 'prod' },
      });
      // The note bears on no answer: what the analysis did not follow has warnings of its own.
      const { notCovered } = await workspace.impact('repo', 'Rig', { outgoing: true });
      expect(notCovered).toMatchObject({ analysisErrors: 0, analysisWarnings: GUESSED.length });
      // A snapshot that was given up holds a part of the org at most.
      orgSnapshot(database, 'Kedge__c', 'failed');
      expect((await workspace.analyse('repo')).analysis?.definitionsFrom).toBeNull();
    });

    it('are those of the latest snapshot of the org, also for a commit that did not change', async () => {
      const { database, workspace } = await setUp();
      await workspace.snapshot('repo');
      const first = orgSnapshot(database, 'Kedge__c');
      const again = await workspace.snapshot('repo');
      expect(again).toMatchObject({ unchanged: true, analysis: { definitionsFrom: from(first) } });
      const depth = async (object: string): Promise<string[]> =>
        (await workspace.impact('repo', `${object}.Depth__c`)).results.map((result) => result.key);
      expect(await depth('Kedge__c')).toEqual(['ApexClass:rig', 'ApexClass:rig#method:depth(halyard__c)']);

      // The org changed: the lookup leads to another object now. A partial snapshot counts too.
      const second = orgSnapshot(database, 'Mast__c', 'partial');
      expect((await workspace.analyse('repo')).analysis?.definitionsFrom).toEqual(from(second));
      expect(await depth('Mast__c')).toHaveLength(2);
      await expect(depth('Kedge__c')).rejects.toThrow('knows no component');
    });

    it('are named by every answer, also once the snapshot of the org is deleted', async () => {
      const { database, workspace } = await setUp();
      await workspace.snapshot('repo');
      const org = orgSnapshot(database, 'Kedge__c');
      await workspace.analyse('repo');
      const named = async (): Promise<unknown[]> => [
        (await workspace.coverage('repo')).analysis?.definitionsFrom,
        (await workspace.impact('repo', 'Rig')).snapshot.definitionsFrom,
        (await workspace.access('repo', 'Rig')).snapshot.definitionsFrom,
        (await workspace.show('repo', 'Rig')).snapshot.definitionsFrom,
        (await workspace.list('repo', 'ApexClass')).snapshot.definitionsFrom,
        (await workspace.compare({ source: 'prod' }, { source: 'repo' })).second.definitionsFrom,
      ];
      expect(await named()).toEqual(Array.from({ length: 6 }, () => from(org)));
      // A snapshot of an org takes definitions from no other.
      expect((await workspace.analyse('prod')).analysis?.definitionsFrom).toBeNull();

      await workspace.snapshots.delete({ snapshots: [org] });
      expect((await workspace.impact('repo', 'Rig')).snapshot.definitionsFrom).toEqual(from(org));
      expect((await workspace.analyse('repo')).analysis?.definitionsFrom).toBeNull();
    });

    it('are those of one snapshot for two commits, and two analyses with others are not compared', async () => {
      const { repo, database, workspace } = await setUp();
      const base = repo.git('rev-parse', 'HEAD');
      await workspace.snapshot('repo');
      repo.write(`${DIR}/classes/Rig.cls`, rig(' public static void more() {}'));
      const head = repo.commit();
      const org = orgSnapshot(database, 'Kedge__c');
      const changes = await workspace.impactOfChanges('repo', { base, head });
      expect([changes.base.definitionsFrom, changes.head.definitionsFrom]).toEqual([from(org), from(org)]);
      expect(changes.changes.map((one) => [one.key, one.change])).toEqual([
        ['ApexClass:rig', 'changed'],
        ['ApexClass:rig#method:more()', 'added'],
      ]);

      // Only the second is analysed again, with a newer snapshot of the org.
      const newer = orgSnapshot(database, 'Mast__c');
      const [one, two] = [
        { source: 'repo', snapshot: changes.base.id },
        { source: 'repo', snapshot: changes.head.id },
      ];
      await workspace.analyse('repo', { snapshot: two.snapshot });
      const compared = await workspace.compare(one, two);
      expect(compared).toMatchObject({
        analysis: 'otherOrgDefinitions',
        complete: true,
        first: { definitionsFrom: from(org) },
        second: { definitionsFrom: from(newer) },
      });
      // The files are compared all the same, and no reference.
      expect(compared.components.map((each) => [each.key, each.change, each.references.length])).toEqual([
        ['ApexClass:rig', 'changed', 0],
      ]);
      await workspace.analyse('repo', { snapshot: one.snapshot });
      expect((await workspace.compare(one, two)).analysis).toBe('compared');
    });

    describe('between two commits, one of which removes a field', () => {
      const RIG = 'ApexClass:rig#method:go()';
      const rigOf = (body: string): string => `public class Rig { public static Object go() { ${body} } }\n`;
      const FIELDS = `${DIR}/objects/Halyard__c/fields`;

      /**
       * The verdict of the method `go` in the answer about the removed field, with the definitions of the org and
       * without: the first commit holds `file` and the class with the body `before`, and the second the class with the
       * body `after`.
       */
      async function verdicts(
        [file, text]: readonly [string, string],
        [before, after]: readonly [string, string],
        more?: (store: Store, id: number) => void,
      ): Promise<Record<'without' | 'with', string | null | undefined>> {
        const { repo, database, workspace, reopen } = await setUp();
        repo.write(file, text);
        repo.write(`${DIR}/classes/Rig.cls`, rigOf(before));
        const base = repo.commit();
        repo.git('rm', '-q', file);
        repo.write(`${DIR}/classes/Rig.cls`, rigOf(after));
        const head = repo.commit();
        await workspace.snapshot('repo');
        orgSnapshot(database, 'Kedge__c', 'complete', more);
        const verdict = async (of: Workspace): Promise<string | null | undefined> => {
          const { changes } = await of.impactOfChanges('repo', { base, head });
          const removed = changes.filter((one) => one.type === 'CustomField' && one.change === 'removed');
          expect(removed).toHaveLength(1);
          return removed[0]?.answer?.results.find((one) => one.key === RIG)?.verdict;
        };
        return { with: await verdict(workspace), without: await verdict(await reopen('')) };
      }

      it.each([
        ['still names it', 'Halyard__c h; Integer i = 1; return h.Below__c;', 'refused'],
        ['names nothing of it any more', 'return null;', 'reached'],
      ])(
        'judge the class that %s as without the org, also where the org still has the field',
        async (_, after, verdict) => {
          const file = [`${FIELDS}/Below__c.field-meta.xml`, lookup('Kedge__c')] as const;
          expect(await verdicts(file, ['Halyard__c h; return h.Below__c;', after])).toEqual({
            with: verdict,
            without: verdict,
          });
        },
      );

      it('see that the class names another field, which only the org defines', async () => {
        const text = meta('CustomField', '<fullName>Draft__c</fullName><label>Draft</label><type>Number</type>');
        const file = [`${DIR}/objects/Kedge__c/fields/Draft__c.field-meta.xml`, text] as const;
        // Without the org, a name that nothing defines can be that of the removed field.
        expect(await verdicts(file, ['Kedge__c k; return k.Draft__c;', 'Kedge__c k; return k.Depth__c;'])).toEqual({
          with: 'reached',
          without: 'refused',
        });
      });

      it('see that the class still names it by its child relationship, which the org defines', async () => {
        const named = '<relationshipName>Lines</relationshipName></CustomField>';
        const text = lookup('Kedge__c').replace('</CustomField>', named);
        const query = 'return [SELECT Id, (SELECT Id FROM Lines__r) FROM Kedge__c];';
        const file = [`${FIELDS}/Below__c.field-meta.xml`, text] as const;
        const child = (store: Store, id: number): void => {
          const times = { startedAt: '2026-01-31T09:30:00.000Z', readAt: '2026-01-31T09:30:00.000Z' };
          const childRelationships = [{ relationshipName: 'Lines__r', childSObject: 'Halyard__c', field: 'Below__c' }];
          const descriptions = [{ name: 'Kedge__c', fields: [], childRelationships }];
          writeDescriptions(
            store,
            id,
            { state: 'whole', descriptions, requests: 1, code: null, unknown: [], failed: [] },
            times,
          );
        };
        expect(await verdicts(file, [query, `Integer i = 1; ${query}`], child)).toEqual({
          with: 'refused',
          without: 'reached',
        });
      });

      it('see that the class still names a field of the contact as the account shows it', async () => {
        const text = meta('CustomField', '<fullName>Level__c</fullName><label>Level</label><type>Number</type>');
        const file = [`${DIR}/objects/Contact/fields/Level__c.field-meta.xml`, text] as const;
        // The org described the account with the field, and the snapshot holds no file of the contact.
        const described = (store: Store, id: number): void => {
          const times = { startedAt: '2026-01-31T09:30:00.000Z', readAt: '2026-01-31T09:30:00.000Z' };
          const fields = [{ name: 'Level__pc', type: 'double', referenceTo: [], relationshipName: null }];
          const descriptions = [{ name: 'Account', fields, childRelationships: [] }];
          writeDescriptions(
            store,
            id,
            { state: 'whole', descriptions, requests: 1, code: null, unknown: [], failed: [] },
            times,
          );
        };
        const names = 'Account a; return a.Level__pc;';
        expect(await verdicts(file, [names, `Integer i = 1; ${names}`], described)).toEqual({
          with: 'refused',
          without: 'refused',
        });
      });

      it('say so where the org has no snapshot', async () => {
        const { repo, workspace, reopen } = await setUp();
        const base = repo.git('rev-parse', 'HEAD');
        repo.write(`${DIR}/classes/Rig.cls`, rigOf('return null;'));
        const head = repo.commit();
        expect((await workspace.impactOfChanges('repo', { base, head })).definitionsNotFound).toBe('prod');
        const without = await reopen('');
        expect((await without.impactOfChanges('repo', { base, head })).definitionsNotFound).toBeNull();
      });
    });

    it('are those of the snapshot of the first commit, where another snapshot of the org is taken in the meantime', async () => {
      const { database, workspace } = await setUp();
      await workspace.snapshot('repo');
      const first = orgSnapshot(database, 'Kedge__c');
      orgSnapshot(database, 'Mast__c');
      const store = openStore({ path: database, driver, readOnly: true });
      try {
        const read = await readOrgDefinitions(store, { source: 'prod', snapshot: first });
        expect(read?.from).toEqual(from(first));
        // The first commit was analysed without any, so the second is too.
        expect(await readOrgDefinitions(store, { source: 'prod', snapshot: null })).toBeNull();
        // A name that was a repository before is of no org.
        expect(await readOrgDefinitions(store, { source: 'repo' })).toBeNull();
      } finally {
        store.close();
      }
    });

    it('hold what the org said of its objects and the list of them', async () => {
      const { database, workspace } = await setUp();
      await workspace.snapshot('repo');
      const times = { startedAt: '2026-01-31T09:30:00.000Z', readAt: '2026-01-31T09:30:00.000Z' };
      const description = { name: 'Halyard__c', fields: [], childRelationships: [] };
      const listing = (state: 'whole' | 'none') => (store: Store, id: number) => {
        writeObjectList(
          store,
          id,
          { state, objects: ['Halyard__c', 'Halyard__Share'], requests: 1, code: null },
          times,
        );
        writeDescriptions(
          store,
          id,
          { state: 'whole', descriptions: [description], requests: 1, code: null, unknown: [], failed: [] },
          times,
        );
      };
      const read = async (id: number) => {
        const store = openStore({ path: database, driver, readOnly: true });
        try {
          return (await readOrgDefinitions(store, { source: 'prod', snapshot: id }))?.definitions;
        } finally {
          store.close();
        }
      };
      const whole = orgSnapshot(database, 'Kedge__c', 'complete', listing('whole'));
      expect(await read(whole)).toMatchObject({
        descriptions: [description],
        listed: ['Halyard__c', 'Halyard__Share'],
      });
      expect((await read(orgSnapshot(database, 'Kedge__c', 'complete', listing('none'))))?.listed).toEqual([]);
      // The components that the analysis of the org kept give the same files as the files alone.
      const before = await read(whole);
      await workspace.analyse('prod', { snapshot: whole });
      expect(await read(whole)).toEqual(before);
    });
  },
);

describe('where a repository takes definitions from', () => {
  const source: GitSource = {
    name: 'repo',
    kind: 'git',
    description: null,
    repo: '.',
    ref: null,
    paths: null,
    tracks: 'prod',
    orgDefinitions: true,
  };

  it('is the source it tracks, where it asks for them', () => {
    expect(definitionsWanted(source)).toEqual({ source: 'prod' });
    expect(definitionsWanted({ ...source, orgDefinitions: false })).toBeUndefined();
    expect(definitionsWanted({ ...source, tracks: null })).toBeUndefined();
    expect(
      definitionsWanted({
        name: 'prod',
        kind: 'org',
        description: null,
        orgId: null,
        loginUrl: null,
        excludeTypes: [],
      }),
    ).toBeUndefined();
  });
});
