/**
 * Deleting snapshots, and making the file of the database smaller (decision record 0250).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DISK, removeOf, sizeOnDisk, type DiskSystem, type RemovalProgress } from '../src/api/removal.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { putBlob } from '../src/store/blobs.ts';
import { MIGRATIONS } from '../src/store/migrate.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { ensureSource, insertSnapshot, type SnapshotStatus } from '../src/store/snapshots.ts';
import { createRepo, PROJECT_JSON, projectFiles, type TestRepo } from './helpers/git-repo.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(temp.cleanUp);

const CLASS = 'force-app/main/default/classes/Greeter.cls';
const T0 = '2026-01-31T09:30:00.000Z';
const T1 = '2026-01-31T09:45:00.000Z';

/** Text of a length that hardly gets smaller when it is compressed, and that differs by its seed. */
const noise = (length: number, seed: string): string => {
  let text = '';
  for (let at = 0; text.length < length; at += 1) {
    text += createHash('sha256')
      .update(`${seed} ${String(at)}`)
      .digest('base64');
  }
  return text.slice(0, length);
};

async function failure(run: () => Promise<unknown>): Promise<Record<string, unknown>> {
  try {
    await run();
  } catch (error) {
    return (error as { toJSON: () => Record<string, unknown> }).toJSON();
  }
  throw new Error('did not throw');
}

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'deleting snapshots with %s',
  (driverName, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: driverName };

    /** A repository that is also the workspace. It declares the folder as `work` and as `twin`, and the org `prod`. */
    async function setUp(): Promise<{ repo: TestRepo; workspace: Workspace; database: string }> {
      const repo = createRepo(temp.next());
      for (const [path, content] of Object.entries({ ...projectFiles(), 'sfdx-project.json': PROJECT_JSON })) {
        repo.write(path, content);
      }
      repo.write(
        'orglens.toml',
        'schema_version = 1\n[sources.work]\nkind = "git"\n[sources.twin]\nkind = "git"\n[sources.prod]\nkind = "org"\n',
      );
      const workspace = await openWorkspace({ root: repo.dir, env });
      return { repo, workspace, database: join(repo.dir, '.orglens', 'orglens.db') };
    }

    /** Takes a snapshot of a source in which the class has a method of its own, which no other snapshot holds. */
    const take = async (repo: TestRepo, workspace: Workspace, source: string, method: string): Promise<number> => {
      repo.write(
        CLASS,
        `// ${noise(20_000, method)}\npublic class Greeter {\n    public String greet() { return ${method}(); }\n    String ${method}() { return 'x'; }\n}\n`,
      );
      return (await workspace.snapshot(source)).snapshot.id;
    };

    const using = <T>(database: string, work: (store: Store) => T): T => {
      const store = openStore({ path: database, driver });
      try {
        return work(store);
      } finally {
        store.close();
      }
    };

    /** Writes a snapshot of an org as it is while the org is read, or after that was given up. */
    const ofAnOrg = (
      store: Store,
      source: string,
      status: SnapshotStatus,
      refreshedFrom: number | null = null,
      kind: 'org' | 'sandbox' = 'org',
    ): number =>
      store.write(() => {
        const id = insertSnapshot(store, {
          sourceId: ensureSource(store, { name: source, kind, orgId: '00D000000000001AAA', createdAt: T0 }),
          status,
          startedAt: T0,
          finishedAt: status === 'running' ? null : T1,
          engineVersion: '0.0.0',
          apiVersion: '65.0',
          orgId: '00D000000000001AAA',
          gitCommit: null,
          refreshedFrom,
        });
        store.run("INSERT INTO retrieve_chunk (snapshot_id, seq, status, members) VALUES (?, 0, 'pending', '[]')", id);
        return id;
      });

    const count = (store: Store, table: string): number =>
      Number(store.get(`SELECT COUNT(*) AS n FROM ${table}`)?.['n']);

    const ids = async (workspace: Workspace): Promise<number[]> =>
      (await workspace.snapshots.list()).snapshots.map(({ id }) => id);

    /** What every command that reads a snapshot says of it. */
    const answers = async (workspace: Workspace, source: string, snapshot: number): Promise<unknown> => ({
      coverage: await workspace.coverage(source, { snapshot }),
      list: await workspace.list(source, 'ApexClass', { snapshot }),
      show: await workspace.show(source, 'ApexClass:Greeter', { snapshot }),
      impact: await workspace.impact(source, 'ApexClass:Greeter', { snapshot, outgoing: true }),
    });

    it('deletes the snapshots it is given, with what only they hold, and every other answer stays as it was', async () => {
      const { repo, workspace, database } = await setUp();
      await take(repo, workspace, 'work', 'first');
      await take(repo, workspace, 'work', 'second');
      await take(repo, workspace, 'twin', 'third');
      await take(repo, workspace, 'work', 'fourth');
      const before = [await answers(workspace, 'work', 2), await answers(workspace, 'twin', 3)];
      const compared = await workspace.compare({ source: 'work', snapshot: 2 }, { source: 'twin', snapshot: 3 });
      const held = using(database, (store) => [count(store, 'blob'), count(store, 'component_version')]);

      const events: RemovalProgress[] = [];
      const removal = await workspace.snapshots.delete({
        snapshots: [4, 1, 4],
        onProgress: (event) => {
          events.push(event);
        },
      });
      expect(removal).toMatchObject({
        deleted: true,
        snapshots: [
          { id: 1, source: 'work', latest: false },
          { id: 4, source: 'work', latest: true },
        ],
        sources: [{ source: 'work', declared: true, left: 1, latest: 2 }],
        database: { problem: null },
      });
      expect(events.map(({ step }) => step)).toEqual(['deleting', 'compacting']);
      expect(events[0]).toEqual({ step: 'deleting', snapshots: 2 });
      expect(await ids(workspace)).toEqual([2, 3]);

      expect([await answers(workspace, 'work', 2), await answers(workspace, 'twin', 3)]).toEqual(before);
      expect(await workspace.compare({ source: 'work', snapshot: 2 }, { source: 'twin', snapshot: 3 })).toEqual(
        compared,
      );
      expect(await failure(() => workspace.coverage('work', { snapshot: 4 }))).toMatchObject({
        code: 'SNAPSHOT_NOT_FOUND',
      });
      using(database, (store) => {
        // Each of the two held a class of its own, and the analysis of it: three members and what it resolved into.
        expect(count(store, 'blob')).toBeLessThan(held[0] ?? 0);
        expect(count(store, 'component_version')).toBeLessThan(held[1] ?? 0);
        const unused = [
          'SELECT COUNT(*) AS n FROM blob WHERE id NOT IN (SELECT blob_id FROM snapshot_file) AND id NOT IN (SELECT blob_id FROM snapshot_resolution)',
          'SELECT COUNT(*) AS n FROM component_version WHERE id NOT IN (SELECT version_id FROM snapshot_component)',
        ];
        for (const query of unused) expect(store.get(query)).toEqual({ n: 0 });
        expect(store.all('PRAGMA foreign_key_check')).toEqual([]);
        expect(store.all('PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }]);
      });

      // The number of a deleted snapshot is never used again, and the source is read and analysed as before.
      expect(await take(repo, workspace, 'work', 'fifth')).toBe(5);
      expect((await workspace.analyse('work')).snapshot.id).toBe(5);
    });

    it('leaves no row of a deleted snapshot, and every table that shares something with others is known to it', async () => {
      const { repo, workspace, database } = await setUp();
      await take(repo, workspace, 'work', 'first');
      const { snapshot: rows, references } = using(database, (store) => {
        const tables = store
          .all("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
          .map((row) => String(row['name']));
        return {
          snapshot: tables.filter((table) =>
            store.all(`PRAGMA table_info(${table})`).some((column) => column['name'] === 'snapshot_id'),
          ),
          references: tables.flatMap((table) =>
            store
              .all(`PRAGMA foreign_key_list(${table})`)
              .map((key) => `${table}.${String(key['from'])} -> ${String(key['table'])}, ${String(key['on_delete'])}`),
          ),
        };
      });
      // A table that a later version adds goes with its snapshot, or `store/removal.ts` has to learn of it.
      expect(references.filter((one) => !one.endsWith('CASCADE')).sort()).toEqual([
        'component.parent_id -> component, NO ACTION',
        'component_version.component_id -> component, NO ACTION',
        'component_version.path_id -> file_path, NO ACTION',
        'reference.path_id -> file_path, NO ACTION',
        'reference.target_id -> component, NO ACTION',
        'snapshot.refreshed_from -> snapshot, SET NULL',
        'snapshot.source_id -> source, NO ACTION',
        'snapshot_component.component_id -> component, NO ACTION',
        'snapshot_component.version_id -> component_version, NO ACTION',
        'snapshot_file.blob_id -> blob, NO ACTION',
        'snapshot_resolution.blob_id -> blob, NO ACTION',
      ]);
      const withoutKey = rows.filter((table) => !references.some((one) => one.startsWith(`${table}.snapshot_id ->`)));
      expect(withoutKey).toEqual([]);

      await workspace.snapshots.delete({ snapshots: [1] });
      using(database, (store) => {
        for (const table of [...rows, 'snapshot', 'source', 'blob', 'component_version', 'reference']) {
          expect([table, count(store, table)]).toEqual([table, 0]);
        }
      });
    });

    it('says what it would delete, and changes nothing, with dryRun', async () => {
      const { repo, workspace, database } = await setUp();
      await take(repo, workspace, 'work', 'first');
      await take(repo, workspace, 'work', 'second');
      const bytes = readFileSync(database);
      const planned = await workspace.snapshots.delete({ snapshots: [2], dryRun: true });
      expect(planned).toMatchObject({
        deleted: false,
        snapshots: [{ id: 2, latest: true }],
        sources: [{ source: 'work', declared: true, left: 1, latest: 1 }],
        database: { sizeBefore: sizeOnDisk(database), sizeAfter: sizeOnDisk(database), problem: null },
      });
      expect(readFileSync(database).equals(bytes)).toBe(true);
      expect(await ids(workspace)).toEqual([1, 2]);
      const { snapshots, sources } = await workspace.snapshots.delete({ snapshots: [2] });
      expect({ snapshots, sources }).toEqual({ snapshots: planned.snapshots, sources: planned.sources });
    });

    it('keeps the last snapshots of each source that ended, and deletes the older ones and those given up', async () => {
      const { repo, workspace, database } = await setUp();
      await take(repo, workspace, 'work', 'first');
      await take(repo, workspace, 'twin', 'second');
      using(database, (store) => {
        ofAnOrg(store, 'prod', 'complete');
        ofAnOrg(store, 'prod', 'failed');
        ofAnOrg(store, 'prod', 'partial', 3);
        ofAnOrg(store, 'prod', 'complete', 5);
        ofAnOrg(store, 'prod', 'failed');
        ofAnOrg(store, 'prod', 'running', 6);
      });
      await take(repo, workspace, 'work', 'ninth');
      await take(repo, workspace, 'work', 'tenth');

      const plan = async (query: { keep: number; source?: string }): Promise<number[]> =>
        (await workspace.snapshots.delete({ ...query, dryRun: true })).snapshots.map(({ id }) => id);
      expect(await plan({ keep: 1 })).toEqual([1, 3, 4, 5, 7, 9]);
      expect(await plan({ keep: 2 })).toEqual([1, 3, 4, 7]);
      expect(await plan({ keep: 3 })).toEqual([4, 7]);
      expect(await plan({ keep: 1, source: 'work' })).toEqual([1, 9]);
      expect(await plan({ keep: 1, source: 'twin' })).toEqual([]);

      const removal = await workspace.snapshots.delete({ keep: 2 });
      expect(removal.sources).toEqual([
        // One that has not ended stays too, and is not the latest.
        { source: 'prod', declared: true, left: 3, latest: 6 },
        { source: 'work', declared: true, left: 2, latest: 10 },
      ]);
      expect(await ids(workspace)).toEqual([2, 5, 6, 8, 9, 10]);
      // The one that refreshed a deleted snapshot names none any more.
      expect((await workspace.snapshots.list()).snapshots.map(({ id, refreshedFrom }) => [id, refreshedFrom])).toEqual(
        [2, 5, 6, 8, 9, 10].map((id) => [id, { 6: 5, 8: 6 }[id] ?? null]),
      );

      // Nothing is left to delete. The file is not built anew for that.
      const events: RemovalProgress[] = [];
      const again = await workspace.snapshots.delete({
        keep: 2,
        onProgress: (event) => {
          events.push(event);
        },
      });
      expect(again).toMatchObject({ deleted: false, snapshots: [], sources: [], database: { problem: null } });
      expect(events).toEqual([]);
      expect((await failure(() => workspace.snapshots.delete({ keep: 0 })))['code']).toBe('INTERNAL');
      expect(await ids(workspace)).toEqual([2, 5, 6, 8, 9, 10]);
    });

    it('refuses a number the database does not hold, and a source it does not know, and deletes nothing', async () => {
      const { repo, workspace, database } = await setUp();
      const unknown = {
        code: 'SNAPSHOT_NOT_FOUND',
        message: 'There is no snapshot #1 in this workspace. Nothing was deleted.',
        hint: 'Every snapshot is listed by: orglens snapshots list',
        details: { source: null, snapshot: 1, snapshots: [1] },
      };
      // Without a database there is none, and none is created.
      expect(await failure(() => workspace.snapshots.delete({ snapshots: [1] }))).toEqual(unknown);
      expect(await workspace.snapshots.delete({ keep: 1 })).toEqual({
        deleted: false,
        snapshots: [],
        sources: [],
        database: { sizeBefore: 0, sizeAfter: 0, problem: null },
      });
      expect(await workspace.snapshots.compact()).toEqual({ sizeBefore: 0, sizeAfter: 0 });
      const nowhere = { code: 'SOURCE_NOT_FOUND', details: { source: 'nowhere' } };
      const ofNowhere = { keep: 1, source: 'nowhere' };
      expect(await failure(() => workspace.snapshots.delete(ofNowhere))).toMatchObject(nowhere);
      expect(existsSync(database)).toBe(false);

      await take(repo, workspace, 'work', 'first');
      for (const dryRun of [true, false]) {
        expect(await failure(() => workspace.snapshots.delete({ snapshots: [9, 1, 3], dryRun }))).toMatchObject({
          code: 'SNAPSHOT_NOT_FOUND',
          message: 'There is no snapshot #9, #3 in this workspace. Nothing was deleted.',
          details: { snapshots: [9, 3] },
        });
        expect(await failure(() => workspace.snapshots.delete({ ...ofNowhere, dryRun }))).toMatchObject(nowhere);
      }
      expect(await ids(workspace)).toEqual([1]);
    });

    it('deletes the snapshots of a source that is no longer declared, and frees its name for another source', async () => {
      const { repo, database } = await setUp();
      let workspace = await openWorkspace({ root: repo.dir, env });
      await take(repo, workspace, 'twin', 'first');
      await workspace.sources.remove('twin');
      workspace = await openWorkspace({ root: repo.dir, env });
      const removal = await workspace.snapshots.delete({ snapshots: [1] });
      expect(removal.sources).toEqual([{ source: 'twin', declared: false, left: 0, latest: null }]);
      // The database knew the name as a repository, and takes it for an org now.
      using(database, (store) => {
        expect(ofAnOrg(store, 'twin', 'complete')).toBe(2);
      });
      expect((await workspace.snapshots.delete({ keep: 1, source: 'twin' })).snapshots).toEqual([]);
    });

    it('keeps a snapshot that one which has not ended refreshes, unless both go', async () => {
      const { workspace, database } = await setUp();
      await workspace.snapshot('work');
      using(database, (store) => {
        ofAnOrg(store, 'prod', 'complete');
        ofAnOrg(store, 'prod', 'running', 2);
      });
      for (const dryRun of [true, false]) {
        expect(await failure(() => workspace.snapshots.delete({ snapshots: [1, 2], dryRun }))).toEqual({
          code: 'SNAPSHOT_IN_USE',
          message:
            'Snapshot #2 cannot be deleted: #3 of "prod", which has not ended, refreshes it. Nothing was deleted.',
          hint: 'Let #3 end first with: orglens snapshot prod. Or delete both.',
          details: { snapshot: 2, source: 'prod', refreshedBy: 3 },
        });
      }
      expect(await ids(workspace)).toEqual([1, 2, 3]);
      expect((await workspace.snapshots.delete({ snapshots: [2, 3] })).sources).toEqual([
        { source: 'prod', declared: true, left: 0, latest: null },
      ]);
      expect(await ids(workspace)).toEqual([1]);
    });

    it('deletes nothing while another process reads an org, declared or not, and gives every lock back', async () => {
      const { workspace, database } = await setUp();
      await workspace.snapshot('work');
      using(database, (store) => {
        ofAnOrg(store, 'gone', 'complete');
      });
      const folder = join(workspace.root, '.orglens');
      const locks = (): string[] => readdirSync(folder).filter((file) => file.endsWith('.lock'));
      for (const source of ['prod', 'gone']) {
        const lock = join(folder, `snapshot-${source}.lock`);
        // The process that runs the tests is alive and not this one.
        writeFileSync(lock, `${String(process.ppid)}\n`);
        for (const run of [
          () => workspace.snapshots.delete({ snapshots: [1] }),
          () => workspace.snapshots.delete({ keep: 1 }),
          () => workspace.snapshots.compact(),
        ]) {
          expect(await failure(run)).toMatchObject({
            code: 'SNAPSHOT_RUNNING',
            message: `Another process is taking a snapshot of the source "${source}", or is deleting snapshots.`,
          });
        }
        // The other org was locked and is free again.
        expect(locks()).toEqual([`snapshot-${source}.lock`]);
        // What would be deleted is said all the same: that only reads.
        expect((await workspace.snapshots.delete({ snapshots: [1], dryRun: true })).snapshots).toHaveLength(1);
        // A process that is gone left the lock. It is taken over.
        writeFileSync(lock, '2147483646\n');
        expect(await workspace.snapshots.compact()).toMatchObject({ sizeAfter: expect.any(Number) as number });
        expect(locks()).toEqual([]);
      }
      expect(await ids(workspace)).toEqual([1, 2]);
    });

    it('holds the lock of every org and sandbox, declared or not, until the file is smaller', async () => {
      const { repo, database } = await setUp();
      repo.write(
        'orglens.toml',
        'schema_version = 1\n[sources.work]\nkind = "git"\n[sources.prod]\nkind = "org"\n[sources.uat]\nkind = "sandbox"\nsandbox_of = "prod"\n',
      );
      const workspace = await openWorkspace({ root: repo.dir, env });
      await workspace.snapshot('work');
      using(database, (store) => {
        ofAnOrg(store, 'gone', 'complete');
        ofAnOrg(store, 'old', 'complete', null, 'sandbox');
      });
      const folder = join(workspace.root, '.orglens');
      const held = (): string[] =>
        readdirSync(folder)
          .filter((file) => file.endsWith('.lock'))
          .filter((file) => readFileSync(join(folder, file), 'utf8') === `${String(process.pid)}\n`)
          .sort();
      const seen: [string, string[]][] = [];
      const onProgress = ({ step }: RemovalProgress): void => {
        seen.push([step, held()]);
      };
      const all = ['gone', 'old', 'prod', 'uat'].map((source) => `snapshot-${source}.lock`);
      await workspace.snapshots.compact({ onProgress });
      await workspace.snapshots.delete({ snapshots: [1], onProgress });
      expect(seen).toEqual([
        ['compacting', all],
        ['deleting', all],
        ['compacting', all],
      ]);
      expect(held()).toEqual([]);
    });

    it('deletes everything it was asked to or nothing, and says that it was nothing', async () => {
      const { repo, workspace, database } = await setUp();
      await take(repo, workspace, 'work', 'first');
      await take(repo, workspace, 'work', 'second');
      // The contents are the last that goes.
      const connection = driver.open(database, { readOnly: false, busyTimeoutMs: 1000 });
      connection.exec("CREATE TRIGGER no_delete BEFORE DELETE ON blob BEGIN SELECT RAISE(ABORT, 'not now'); END");
      connection.close();
      const answered = await answers(workspace, 'work', 1);
      expect(await failure(() => workspace.snapshots.delete({ snapshots: [1] }))).toMatchObject({
        code: 'STORE_FAILED',
        message: 'A statement on the workspace database failed. SQLite says: not now Nothing was deleted.',
      });
      expect(await ids(workspace)).toEqual([1, 2]);
      expect(await answers(workspace, 'work', 1)).toEqual(answered);
    });

    it('brings a database of an older version up to date before it says what it would delete', async () => {
      const { workspace, database } = await setUp();
      mkdirSync(join(database, '..'), { recursive: true });
      openStore({ path: database, driver, migrations: MIGRATIONS.slice(0, -1) }).close();
      // Saying what would be deleted only reads, and reads as every command that only reads (decision record 0262).
      expect(await failure(() => workspace.snapshots.delete({ snapshots: [1], dryRun: true }))).toMatchObject({
        code: 'SNAPSHOT_NOT_FOUND',
      });
      expect(using(database, (store) => store.migrated)).toEqual({ from: MIGRATIONS.length, to: MIGRATIONS.length });
    });

    it('removes the files an interrupted snapshot of an org left beside the database', async () => {
      const { workspace, database } = await setUp();
      await workspace.snapshot('work');
      using(database, (store) => {
        ofAnOrg(store, 'prod', 'complete');
        ofAnOrg(store, 'prod', 'running');
      });
      const left = join(workspace.root, '.orglens', 'tmp', 'snapshot-prod');
      mkdirSync(left, { recursive: true });
      writeFileSync(join(left, 'half.zip'), 'half');
      await workspace.snapshots.delete({ snapshots: [2] });
      expect(existsSync(left)).toBe(true);
      await workspace.snapshots.delete({ snapshots: [3] });
      expect(existsSync(left)).toBe(false);
    });

    it('makes the file smaller, and says how much', async () => {
      const { repo, workspace, database } = await setUp();
      // Half a megabyte, in one snapshot only.
      const large = 'force-app/main/default/staticresources/Noise.bin';
      repo.write(large, noise(700 * 1024, 'large'));
      repo.write(
        'force-app/main/default/staticresources/Noise.resource-meta.xml',
        '<?xml version="1.0" encoding="UTF-8"?>\n<StaticResource xmlns="http://soap.sforce.com/2006/04/metadata">\n    <contentType>application/octet-stream</contentType>\n</StaticResource>\n',
      );
      await workspace.snapshot('work');
      repo.write(large, 'small');
      await workspace.snapshot('work');
      const before = statSync(database).size;
      expect(before).toBeGreaterThan(512 * 1024);
      const { database: size } = await workspace.snapshots.delete({ keep: 1 });
      expect(size).toEqual({ sizeBefore: before, sizeAfter: statSync(database).size, problem: null });
      expect(size.sizeAfter).toBeLessThan(before - 512 * 1024);
      expect(existsSync(`${database}-wal`) ? statSync(`${database}-wal`).size : 0).toBe(0);
    });

    it('removes what no snapshot uses, and gives back the free space of the file, with compact', async () => {
      const { repo, workspace, database } = await setUp();
      await take(repo, workspace, 'work', 'first');
      const small = (await workspace.snapshots.compact()).sizeAfter;
      const held = using(database, (store) => {
        store.write(() => {
          for (let at = 0; at < 200; at += 1) {
            putBlob(store, Buffer.from(Array.from({ length: 900 }, (_, n) => (at * 7919 + n * n * 31) % 251)));
          }
        });
        return count(store, 'blob');
      });
      const answered = await answers(workspace, 'work', 1);
      const size = await workspace.snapshots.compact();
      expect(size.sizeBefore).toBeGreaterThan(small);
      expect(size.sizeAfter).toBe(small);
      expect(using(database, (store) => count(store, 'blob'))).toBe(held - 200);
      expect(await answers(workspace, 'work', 1)).toEqual(answered);
      expect(await ids(workspace)).toEqual([1]);
    });

    describe('on a disk', () => {
      const GIB = 1024 ** 3;
      const free = (bytes: Record<string, number>, temporary: string): DiskSystem => ({
        free: (folder) => bytes[folder] ?? 0,
        disk: (folder) => Object.keys(bytes).indexOf(folder),
        temporary: () => temporary,
      });

      /** Deletes the first of two snapshots on such a disk. */
      async function deleteOn(system: (folder: string) => DiskSystem) {
        const { repo, workspace, database } = await setUp();
        await take(repo, workspace, 'work', 'first');
        await take(repo, workspace, 'work', 'second');
        const store = openStore({ path: database, driver });
        try {
          const removal = removeOf(
            store,
            { snapshots: [1] },
            {
              declared: new Set(['work']),
              declaredOrgs: [],
              hold: () => () => undefined,
              clean: () => undefined,
              system: system(join(workspace.root, '.orglens')),
            },
          );
          return { removal, database, left: count(store, 'snapshot') };
        } finally {
          store.close();
        }
      }

      it('keeps the delete and says why the file did not get smaller, where a disk has too little space', async () => {
        const beside = await deleteOn((folder) => free({ [folder]: 1000, '/elsewhere': GIB }, '/elsewhere'));
        const { problem } = beside.removal.database;
        expect(problem).toMatchObject({
          code: 'STORE_NO_SPACE',
          hint: 'Free some space on that disk, then run: orglens snapshots compact',
          details: { free: 1000, needed: expect.any(Number) as number, path: beside.database },
        });
        expect(problem?.message).toMatch(
          /^Making the database file smaller needs \d+ MiB of free space for a while on the disk of .+\.orglens, and 0 MiB are free\.$/,
        );
        expect(beside.removal).toMatchObject({ deleted: true, snapshots: [{ id: 1 }] });
        expect(beside.removal.database.sizeAfter).toBe(beside.removal.database.sizeBefore);
        expect(beside.left).toBe(1);

        const away = await deleteOn((folder) => free({ [folder]: GIB, '/elsewhere': 1000 }, '/elsewhere'));
        expect(away.removal.database.problem?.details).toMatchObject({ folder: '/elsewhere' });
        // On one disk both copies have to fit.
        const needed = Number(problem?.details['needed']);
        const both = await deleteOn((folder) => free({ [folder]: Math.floor(needed * 1.5) }, folder));
        expect(both.removal.database.problem?.code).toBe('STORE_NO_SPACE');
        const two = await deleteOn((folder) =>
          free({ [folder]: Math.floor(needed * 1.5), '/elsewhere': Math.floor(needed * 1.5) }, '/elsewhere'),
        );
        expect(two.removal.database.problem).toBeNull();
        // What is needed is what is left, without what the delete made free.
        const { sizeBefore, sizeAfter } = two.removal.database;
        expect(needed).toBeGreaterThan(sizeAfter);
        expect(needed).toBeLessThan((sizeAfter + sizeBefore) / 2);
      });

      it('makes the file smaller where a disk does not say what is free', async () => {
        const { removal } = await deleteOn(() => ({
          ...DISK,
          free: () => {
            throw new Error('ENOSYS');
          },
        }));
        expect(removal.database.problem).toBeNull();
        expect(removal.database.sizeAfter).toBeLessThan(removal.database.sizeBefore);
      });

      it('asks the disk of this machine', () => {
        const folder = temp.next();
        expect(DISK.free(folder)).toBeGreaterThan(0);
        expect(DISK.disk(folder)).toBe(DISK.disk(folder));
        expect(statSync(DISK.temporary()).isDirectory()).toBe(true);
      });

      it.skipIf(process.platform === 'win32')('looks at the folder SQLite writes its temporary files into', () => {
        const [first, second] = [temp.next(), temp.next()];
        vi.stubEnv('SQLITE_TMPDIR', first);
        vi.stubEnv('TMPDIR', second);
        expect(DISK.temporary()).toBe(first);
        vi.stubEnv('SQLITE_TMPDIR', join(first, 'missing'));
        expect(DISK.temporary()).toBe(second);
        vi.stubEnv('TMPDIR', '');
        expect(['/var/tmp', '/usr/tmp', '/tmp']).toContain(DISK.temporary());
        vi.unstubAllEnvs();
      });

      it('counts the log beside the file', () => {
        const file = join(temp.next(), 'some.db');
        writeFileSync(file, 'x'.repeat(100));
        expect(sizeOnDisk(file)).toBe(100);
        writeFileSync(`${file}-wal`, 'x'.repeat(20));
        expect(sizeOnDisk(file)).toBe(120);
      });
    });

    it('says that another command reads the database where that keeps the file from getting smaller', async () => {
      const { repo, workspace, database } = await setUp();
      await take(repo, workspace, 'work', 'first');
      await take(repo, workspace, 'work', 'second');
      const reader = driver.open(database, { readOnly: true, busyTimeoutMs: 0 });
      reader.exec('BEGIN');
      reader.prepare('SELECT COUNT(*) AS n FROM snapshot').get();
      const store = openStore({ path: database, driver, busyTimeoutMs: 50 });
      const options = {
        declared: new Set(['work']),
        declaredOrgs: [],
        hold: () => () => undefined,
        clean: () => undefined,
      };
      const removal = removeOf(store, { snapshots: [1] }, options);
      expect(removal).toMatchObject({
        deleted: true,
        database: {
          problem: {
            code: 'STORE_BUSY',
            message: 'Another command is using the database of this workspace.',
            hint: 'When no other command uses the workspace, run: orglens snapshots compact',
          },
        },
      });
      // Nothing was built anew: the log holds what the delete wrote, and no second copy of the database.
      expect(removal.database.sizeAfter).toBe(sizeOnDisk(database));
      expect(statSync(database).size).toBe(removal.database.sizeBefore);
      reader.exec('COMMIT');
      reader.close();
      store.close();
      expect(await ids(workspace)).toEqual([2]);
      const { sizeAfter } = await workspace.snapshots.compact();
      expect(sizeAfter).toBeLessThan(removal.database.sizeBefore);
    });
  },
);
