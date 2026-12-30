import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { takeSnapshot } from '../src/api/snapshot.ts';
import { initWorkspace, openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { getBlob } from '../src/store/blobs.ts';
import { openStore } from '../src/store/open.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { withoutGit } from './helpers/environment.ts';
import { createRepo, folderFingerprint, PROJECT_JSON, projectFiles, type TestRepo } from './helpers/git-repo.ts';
import { canLoseAccess, DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(temp.cleanUp);

const UTC = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const CLASS = 'force-app/main/default/classes/Greeter.cls';
const FILES = Object.keys(projectFiles()).sort();

async function failure(
  run: () => Promise<unknown>,
): Promise<{ code: string; message: string; hint?: string; details?: Record<string, unknown> }> {
  try {
    await run();
  } catch (error) {
    return (error as { toJSON: () => { code: string; message: string } }).toJSON();
  }
  throw new Error('did not throw');
}

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))('snapshots with %s', (driverName, driver) => {
  const env = { ORGLENS_SQLITE_DRIVER: driverName };

  /**
   * A repository that is also the workspace: the small project with one commit, and a configuration that declares
   * the folder as `work`, its branch as `main`, and an org as `prod`.
   */
  async function setUp(
    extra: Record<string, string> = {},
  ): Promise<{ repo: TestRepo; commit: string; workspace: Workspace; database: string }> {
    const repo = createRepo(temp.next());
    for (const [path, content] of Object.entries({ ...projectFiles(), 'sfdx-project.json': PROJECT_JSON, ...extra })) {
      repo.write(path, content);
    }
    const commit = repo.commit();
    repo.write(
      'orglens.toml',
      [
        'schema_version = 1',
        '[sources.work]',
        'kind = "git"',
        '[sources.main]',
        'kind = "git"',
        'ref = "main"',
        '[sources.prod]',
        'kind = "org"',
        '',
      ].join('\n'),
    );
    const workspace = await openWorkspace({ root: repo.dir, env });
    return { repo, commit, workspace, database: join(repo.dir, '.orglens', 'orglens.db') };
  }

  /** The files a snapshot holds in the database, with the SHA-256 of what is stored for each. */
  function stored(database: string, snapshot: number): Record<string, string> {
    const store = openStore({ path: database, driver, readOnly: true });
    try {
      const rows = store.all('SELECT path, blob_id FROM snapshot_file WHERE snapshot_id = ? ORDER BY path', snapshot);
      return Object.fromEntries(
        rows.map((row) => [
          String(row['path']),
          createHash('sha256')
            .update(getBlob(store, Number(row['blob_id'])))
            .digest('hex'),
        ]),
      );
    } finally {
      store.close();
    }
  }

  const count = (database: string, table: string): number => {
    const store = openStore({ path: database, driver, readOnly: true });
    try {
      return Number(store.get(`SELECT COUNT(*) AS n FROM ${table}`)?.['n']);
    } finally {
      store.close();
    }
  };

  /** Runs one statement on the database, as an older build of OrgLens would have written it. */
  const change = (database: string, statement: string): void => {
    const store = openStore({ path: database, driver });
    try {
      store.run(statement);
    } finally {
      store.close();
    }
  };

  const onDisk = (repo: TestRepo): Record<string, string> =>
    Object.fromEntries(
      FILES.map((path) => [
        path,
        createHash('sha256')
          .update(readFileSync(join(repo.dir, ...path.split('/'))))
          .digest('hex'),
      ]),
    );

  it('stores the folders as they are on disk, creates the database for it, and reports what it stored', async () => {
    const { repo, commit, workspace, database } = await setUp();
    expect(existsSync(database)).toBe(false);

    const report = await workspace.snapshot('work');
    expect(report).toEqual({
      snapshot: {
        id: 1,
        source: 'work',
        kind: 'git',
        status: 'complete',
        startedAt: expect.stringMatching(UTC) as string,
        finishedAt: expect.stringMatching(UTC) as string,
        engineVersion: expect.stringMatching(/^\d+\.\d+\.\d+/) as string,
        apiVersion: null,
        commit,
        files: 4,
        bytes: FILES.reduce((sum, path) => sum + readFileSync(join(repo.dir, ...path.split('/'))).byteLength, 0),
        refreshedFrom: null,
        takenOver: 0,
      },
      // The object and its field are analysed, and so are the class and its one method, which uses no type.
      types: [
        { type: 'ApexClass', listed: 1, retrieved: 1, analysed: 2, listing: 'ok', note: null, packaged: 0 },
        { type: 'CustomField', listed: 1, retrieved: 1, analysed: 1, listing: 'ok', note: null, packaged: 0 },
        { type: 'CustomObject', listed: 1, retrieved: 1, analysed: 1, listing: 'ok', note: null, packaged: 0 },
      ],
      analysis: {
        engineVersion: report.snapshot.engineVersion,
        analysedAt: expect.stringMatching(UTC) as string,
        components: 4,
        references: 0,
        complete: true,
        definitionsFrom: null,
        origins: [
          {
            origin: 'parser:xml',
            components: 2,
            failedFiles: 0,
            references: 0,
            unresolved: 0,
            pathsNotFollowed: 0,
            texts: null,
          },
          {
            origin: 'parser:formula',
            components: 0,
            failedFiles: 0,
            references: 0,
            unresolved: 0,
            pathsNotFollowed: 0,
            texts: null,
          },
          {
            origin: 'parser:flow',
            components: 0,
            failedFiles: 0,
            references: 0,
            unresolved: 0,
            pathsNotFollowed: 0,
            texts: null,
          },
          {
            origin: 'parser:apex',
            components: 2,
            failedFiles: 0,
            references: 0,
            unresolved: 0,
            pathsNotFollowed: 0,
            texts: { written: 0, metadata: 0, built: 0, possible: 0, pathsNotFollowed: 0 },
          },
          ...(['parser:javascript', 'parser:markup'] as const).map((origin) => ({
            origin,
            components: 0,
            failedFiles: 0,
            references: 0,
            unresolved: 0,
            pathsNotFollowed: 0,
            texts: null,
          })),
        ],
      },
      // The Dependency API and the descriptions of objects are of an org. A repository has neither.
      crossCheck: null,
      descriptions: null,
      outOfReach: { hiddenCode: [], unknownTypes: [] },
      issues: [],
      // A snapshot was taken: the database held none of the source.
      unchanged: false,
    });
    // The snapshot had ended before it was analysed.
    expect(report.analysis !== null && report.analysis.analysedAt >= (report.snapshot.finishedAt ?? '')).toBe(true);
    // Plain data: nothing is lost on the way through JSON.
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
    expect(stored(database, 1)).toEqual(onDisk(repo));
    expect(readFileSync(join(repo.dir, '.orglens', '.gitignore'), 'utf8')).toBe('*\n');

    // The same report again from the database, and the source in the status. Only `snapshot` says whether it took a
    // snapshot.
    const { unchanged, ...covered } = report;
    expect(unchanged).toBe(false);
    expect(await workspace.coverage('work')).toEqual(covered);
    expect(await workspace.coverage('work', { snapshot: 1 })).toEqual(covered);
    const status = await workspace.status();
    expect(status.sources.find((source) => source.name === 'work')).toMatchObject({
      snapshots: 1,
      latestSnapshot: {
        id: 1,
        status: 'complete',
        analysis: { engineVersion: report.snapshot.engineVersion, analysedAt: report.analysis?.analysedAt },
      },
    });
  });

  it('stores a commit to the same files as the folder it was made from, and shares their content', async () => {
    const { commit, workspace, database } = await setUp();
    const fromDisk = await workspace.snapshot('work');
    const blobs = count(database, 'blob');
    const fromCommit = await workspace.snapshot('main');

    expect(fromCommit.snapshot).toMatchObject({ id: 2, source: 'main', status: 'complete', commit, files: 4 });
    expect(fromCommit.snapshot.bytes).toBe(fromDisk.snapshot.bytes);
    expect(fromCommit.types).toEqual(fromDisk.types);
    expect(stored(database, 2)).toEqual(stored(database, 1));
    expect(count(database, 'blob')).toBe(blobs);
  });

  it('keeps earlier snapshots as they are, and stores only what changed', async () => {
    const { repo, commit, workspace, database } = await setUp();
    await workspace.snapshot('work');
    const before = stored(database, 1);
    const blobs = count(database, 'blob');

    repo.write(CLASS, 'public class Greeter {}\n');
    const second = await workspace.snapshot('work');
    // The folder no longer holds exactly the commit, so the snapshot does not name it.
    expect(second.snapshot).toMatchObject({ id: 2, status: 'complete', commit: null, files: 4 });
    expect(second.issues.map((issue) => `${issue.severity} ${issue.code}`)).toEqual(['info WORKING_TREE_MODIFIED']);
    expect(count(database, 'blob')).toBe(blobs + 1);
    expect(stored(database, 1)).toEqual(before);
    expect(stored(database, 2)).toEqual(onDisk(repo));
    expect(stored(database, 2)[CLASS]).not.toBe(before[CLASS]);

    // The branch still gives what was committed.
    const third = await workspace.snapshot('main');
    expect(third.snapshot).toMatchObject({ id: 3, commit });
    expect(stored(database, 3)).toEqual(before);

    expect((await workspace.coverage('work')).snapshot.id).toBe(2);
    expect((await workspace.coverage('work', { snapshot: 1 })).snapshot).toMatchObject({ id: 1, commit });
  });

  it('takes no new snapshot where the source holds what its latest one holds, and analyses that one again', async () => {
    const { commit, workspace, database } = await setUp();
    const first = await workspace.snapshot('main');
    expect(first).toMatchObject({ snapshot: { id: 1, commit }, unchanged: false });
    // An older build of OrgLens analysed it, under a version of its own.
    change(database, "UPDATE snapshot_analysis SET engine_version = '0.0.0-older'");
    expect((await workspace.coverage('main')).analysis?.engineVersion).toBe('0.0.0-older');

    const again = await workspace.snapshot('main');
    expect(again).toMatchObject({ snapshot: { id: 1, commit, files: 4 }, unchanged: true, issues: [] });
    // The snapshot is analysed again by this build, and is the same as before.
    expect(again.analysis?.engineVersion).toBe(first.analysis?.engineVersion);
    expect(Date.parse(again.analysis?.analysedAt ?? '')).toBeGreaterThanOrEqual(
      Date.parse(first.analysis?.analysedAt ?? ''),
    );
    expect({ ...again.analysis, analysedAt: null }).toEqual({ ...first.analysis, analysedAt: null });
    expect(again.types).toEqual(first.types);
    expect((await workspace.snapshots.list({ source: 'main' })).snapshots.map((one) => one.id)).toEqual([1]);
    expect(count(database, 'snapshot')).toBe(1);

    // `full` takes a new snapshot all the same.
    const full = await workspace.snapshot('main', { full: true });
    expect(full).toMatchObject({ snapshot: { id: 2, commit }, unchanged: false });
    expect(stored(database, 2)).toEqual(stored(database, 1));
  });

  it('takes a new snapshot where the commit, a file or what the reading says differs from the latest one', async () => {
    const { repo, commit, workspace, database } = await setUp();
    expect((await workspace.snapshot('work')).snapshot).toMatchObject({ id: 1, commit });

    // A file that changed on disk.
    repo.write(CLASS, 'public class Greeter {}\n');
    const changed = await workspace.snapshot('work');
    expect(changed).toMatchObject({ snapshot: { id: 2, commit: null }, unchanged: false });
    // The same change read again is the same snapshot, which names no commit either.
    expect(await workspace.snapshot('work')).toMatchObject({ snapshot: { id: 2, commit: null }, unchanged: true });

    // A file the snapshot does not hold, which only the issues of the reading show.
    repo.write('force-app/main/default/classes/notes.txt', 'not metadata\n');
    const noted = await workspace.snapshot('work');
    expect(noted).toMatchObject({ snapshot: { id: 3, commit: null, files: 4 }, unchanged: false });
    expect(noted.issues.map((issue) => issue.code)).toContain('FILES_NOT_METADATA');
    expect(stored(database, 3)).toEqual(stored(database, 2));
    rmSync(join(repo.dir, 'force-app', 'main', 'default', 'classes', 'notes.txt'));

    // The folder holds the commit again: the files differ from the latest snapshot, and it names the commit.
    repo.git('checkout', '--quiet', '--', CLASS);
    expect(await workspace.snapshot('work')).toMatchObject({ snapshot: { id: 4, commit }, unchanged: false });
    expect(stored(database, 4)).toEqual(stored(database, 1));

    // A new commit of the same files: the snapshot names the commit it holds.
    const next = repo.commit('the same files');
    expect(next).not.toBe(commit);
    expect(await workspace.snapshot('main')).toMatchObject({ snapshot: { id: 5, commit: next }, unchanged: false });
    expect(await workspace.snapshot('main')).toMatchObject({ snapshot: { id: 5, commit: next }, unchanged: true });
    expect(await workspace.snapshot('work')).toMatchObject({ snapshot: { id: 6, commit: next }, unchanged: false });

    // A snapshot that another version of OrgLens read is not taken for one this version reads.
    change(database, "UPDATE snapshot SET engine_version = '0.0.0-older' WHERE id = 6");
    expect(await workspace.snapshot('work')).toMatchObject({ snapshot: { id: 7, commit: next }, unchanged: false });
    expect(await workspace.snapshot('work')).toMatchObject({ snapshot: { id: 7, commit: next }, unchanged: true });
  });

  it('stores a reading with something missing as partial, and says what is missing', async () => {
    const { repo, workspace, database } = await setUp();
    // The body of the class is gone. Its description is still there, and belongs to nothing.
    rmSync(join(repo.dir, ...CLASS.split('/')));
    const report = await workspace.snapshot('work');
    expect(report.snapshot).toMatchObject({ status: 'partial', files: 2, commit: null });
    // What is missing is the class, and only the class: the object and its field are in the snapshot.
    expect(report.types).toEqual([
      { type: 'CustomField', listed: 1, retrieved: 1, analysed: 1, listing: 'ok', note: null, packaged: 0 },
      { type: 'CustomObject', listed: 1, retrieved: 1, analysed: 1, listing: 'ok', note: null, packaged: 0 },
    ]);
    // What was not read makes the snapshot partial. The analysis of what was read is complete.
    expect(report.analysis).toMatchObject({ components: 2, complete: true });
    expect(report.issues.map((issue) => issue.stage)).toEqual(['read', 'read']);
    expect(Object.keys(stored(database, 1))).toEqual(FILES.filter((path) => !path.includes('/classes/')));
    const errors = report.issues.filter((issue) => issue.severity === 'error');
    expect(errors).toMatchObject([{ code: 'RESOLVE_FAILED', details: { at: `${CLASS}-meta.xml` } }]);
    expect(report.issues.map((issue) => issue.code)).toEqual(['RESOLVE_FAILED', 'WORKING_TREE_MODIFIED']);
    for (const issue of report.issues) {
      expect(issue.message).not.toBe('');
      // No path of this machine is stored: the place is given inside the source.
      expect(JSON.stringify(issue)).not.toContain(repo.dir);
    }
    expect((await workspace.coverage('work')).snapshot.status).toBe('partial');
  });

  it('names no commit when a file changes between the comparison with the commit and the moment it is stored', async () => {
    const { repo, commit, database } = await setUp();
    const declared = {
      kind: 'git',
      name: 'work',
      description: null,
      repo: '.',
      ref: null,
      paths: null,
      tracks: null,
      orgDefinitions: false,
    } as const;
    const open = (change: () => void) => () => {
      // The source has been read and compared with the commit by now. The file changes before it is stored.
      change();
      mkdirSync(join(repo.dir, '.orglens'), { recursive: true });
      return openStore({ path: database, driver });
    };

    const untouched = await takeSnapshot(
      repo.dir,
      declared,
      open(() => undefined),
    );
    expect(untouched.snapshot).toMatchObject({ status: 'complete', commit });
    expect(untouched.issues).toEqual([]);

    const changed = await takeSnapshot(
      repo.dir,
      declared,
      open(() => {
        repo.write(CLASS, 'public class Greeter { /* not the commit */ }\n');
      }),
    );
    // What is on disk now is stored, and the snapshot does not claim to be the commit.
    expect(changed.snapshot).toMatchObject({ status: 'complete', commit: null, files: 4 });
    expect(changed.issues).toEqual([
      {
        severity: 'info',
        code: 'CHANGED_WHILE_READ',
        message: 'The snapshot names no commit: 1 file was changed or removed while the snapshot was taken.',
        stage: 'read',
        component: null,
        details: { count: 1, paths: [CLASS] },
      },
    ]);
    expect(stored(database, changed.snapshot.id)).toEqual(onDisk(repo));
    expect(stored(database, changed.snapshot.id)).not.toEqual(stored(database, untouched.snapshot.id));

    repo.git('checkout', '--quiet', '--', CLASS);
    const removed = await takeSnapshot(
      repo.dir,
      declared,
      open(() => {
        rmSync(join(repo.dir, ...CLASS.split('/')));
      }),
    );
    expect(removed.snapshot).toMatchObject({ status: 'partial', commit: null, files: 3 });
    // The snapshot holds the description of the class without its body. The analysis cannot place that file,
    // says so, and is not complete. The class has no row.
    expect(removed.issues.map((issue) => `${issue.stage} ${issue.severity} ${issue.code}`)).toEqual([
      'read error FILE_UNREADABLE',
      'read info CHANGED_WHILE_READ',
      'analysis error RESOLVE_FAILED',
    ]);
    expect(removed.issues[2]).toMatchObject({ component: null, details: { at: `${CLASS}-meta.xml` } });
    expect(removed.analysis).toMatchObject({ components: 2, complete: false });
  });

  it('takes a snapshot of the folders without a git program, and names no commit', async () => {
    const { workspace } = await setUp();
    const report = await withoutGit(temp.next(), () => workspace.snapshot('work'));
    expect(report.snapshot).toMatchObject({ status: 'complete', files: 4, commit: null });
    expect(report.issues).toMatchObject([{ code: 'COMMIT_UNKNOWN', details: { reason: 'GIT_NOT_INSTALLED' } }]);
    const failed = await withoutGit(temp.next(), () => failure(() => workspace.snapshot('main')));
    expect(failed).toMatchObject({ code: 'SOURCE_READ_FAILED', details: { reason: 'GIT_NOT_INSTALLED' } });
  });

  it.runIf(canLoseAccess)(
    'stores what it can when a file may not be read, and counts the component as not retrieved',
    async () => {
      const { repo, workspace, database } = await setUp();
      const file = join(repo.dir, ...CLASS.split('/'));
      chmodSync(file, 0o000);
      try {
        const report = await workspace.snapshot('work');
        expect(report.snapshot).toMatchObject({ status: 'partial', files: 3 });
        expect(report.types.find((one) => one.type === 'ApexClass')).toMatchObject({ listed: 1, retrieved: 0 });
        expect(report.types.find((one) => one.type === 'CustomObject')).toMatchObject({ listed: 1, retrieved: 1 });
        const issue = report.issues.find((one) => one.code === 'FILE_UNREADABLE');
        expect(issue).toMatchObject({
          severity: 'error',
          message: `${CLASS} could not be read (EACCES).`,
          details: { path: CLASS, reason: 'EACCES' },
        });
        expect(issue?.message).not.toContain(repo.dir);
        expect(Object.keys(stored(database, 1))).toEqual(FILES.filter((path) => path !== CLASS));
      } finally {
        chmodSync(file, 0o644);
      }
    },
  );

  it('stores every file once when one package directory lies in another', async () => {
    const { workspace, database } = await setUp({
      'sfdx-project.json': '{ "packageDirectories": [{ "path": "force-app" }, { "path": "force-app/main" }] }\n',
    });
    const report = await workspace.snapshot('work');
    expect(report.snapshot).toMatchObject({ status: 'complete', files: 4 });
    expect(Object.keys(stored(database, 1))).toEqual(FILES);
    expect((await workspace.snapshot('main')).snapshot).toMatchObject({ status: 'complete', files: 4 });
  });

  it('leaves the database as it was when the source cannot be read', async () => {
    const { repo, workspace, database } = await setUp();
    rmSync(join(repo.dir, 'sfdx-project.json'));
    const failed = await failure(() => workspace.snapshot('work'));
    expect(failed).toMatchObject({ code: 'SOURCE_READ_FAILED', details: { reason: 'PROJECT_FILE_MISSING' } });
    // Not even the file is created for a snapshot that was not taken.
    expect(existsSync(database)).toBe(false);

    writeFileSync(join(repo.dir, 'sfdx-project.json'), PROJECT_JSON);
    await workspace.snapshot('work');
    rmSync(join(repo.dir, 'sfdx-project.json'));
    expect((await failure(() => workspace.snapshot('work'))).code).toBe('SOURCE_READ_FAILED');
    expect(count(database, 'snapshot')).toBe(1);
  });

  it('stores nothing of a snapshot that fails while it is written', async () => {
    const { workspace, database } = await setUp();
    await initWorkspace({ dir: workspace.root, env });
    // The name `work` belongs to an org in this database: it was declared as one when its snapshots were taken.
    const store = openStore({ path: database, driver });
    store.run("INSERT INTO source (name, kind, created_at) VALUES ('work', 'org', '2026-01-31T09:30:00.000Z')");
    store.close();

    const failed = await failure(() => workspace.snapshot('work'));
    expect(failed.code).toBe('SOURCE_INVALID');
    expect(count(database, 'snapshot')).toBe(0);
    expect(count(database, 'snapshot_file')).toBe(0);
    expect(count(database, 'blob')).toBe(0);
  });

  it('says that an org has no login, and that a source is not declared, and creates no database for either', async () => {
    const { workspace, database } = await setUp();
    // Snapshots of an org are in org-snapshot.test.ts.
    expect(await failure(() => workspace.snapshot('prod'))).toMatchObject({
      code: 'LOGIN_FAILED',
      details: { reason: 'NO_LOGIN', source: 'prod' },
    });
    expect(await failure(() => workspace.snapshot('nowhere'))).toMatchObject({
      code: 'SOURCE_NOT_FOUND',
      details: { source: 'nowhere' },
    });
    expect(await failure(() => workspace.coverage('nowhere'))).toMatchObject({ code: 'SOURCE_NOT_FOUND' });
    expect(existsSync(database)).toBe(false);
  });

  it('says that there is no snapshot: without a database, in an empty one, and for a number that is not there', async () => {
    const { workspace, database } = await setUp();
    const none = {
      code: 'SNAPSHOT_NOT_FOUND',
      message: 'There is no snapshot of the source "work" yet.',
      hint: 'Take one with: orglens snapshot work',
      details: { source: 'work', snapshot: null },
    };
    expect(await failure(() => workspace.coverage('work'))).toMatchObject(none);
    // Asking does not create the database.
    expect(existsSync(database)).toBe(false);

    await initWorkspace({ dir: workspace.root, env });
    expect(await failure(() => workspace.coverage('work'))).toMatchObject(none);

    await workspace.snapshot('work');
    expect(await failure(() => workspace.coverage('work', { snapshot: 7 }))).toMatchObject({
      code: 'SNAPSHOT_NOT_FOUND',
      message: 'The source "work" has no snapshot 7.',
      details: { source: 'work', snapshot: 7 },
    });
    // A snapshot belongs to its source. The number of another source's snapshot does not find it.
    await workspace.snapshot('main');
    expect((await failure(() => workspace.coverage('work', { snapshot: 2 }))).code).toBe('SNAPSHOT_NOT_FOUND');
    expect((await workspace.coverage('main', { snapshot: 2 })).snapshot.source).toBe('main');
  });

  it('lists every snapshot: none without a database, those of every source or of one, and of a source removed', async () => {
    const { repo, commit, workspace, database } = await setUp();
    expect(await workspace.snapshots.list()).toEqual({ snapshots: [] });
    expect(await workspace.snapshots.list({ source: 'work' })).toEqual({ snapshots: [] });
    // Asking does not create the database.
    expect(existsSync(database)).toBe(false);
    expect(await failure(() => workspace.snapshots.list({ source: 'nowhere' }))).toMatchObject({
      code: 'SOURCE_NOT_FOUND',
      details: { source: 'nowhere' },
    });

    await workspace.snapshot('work');
    await workspace.snapshot('main');
    repo.write(CLASS, 'public class Greeter {}\n');
    await workspace.snapshot('work');
    const { snapshots } = await workspace.snapshots.list();
    expect(snapshots.map(({ id, source, latest, commit: of }) => ({ id, source, latest, commit: of }))).toEqual([
      { id: 1, source: 'work', latest: false, commit },
      { id: 2, source: 'main', latest: true, commit },
      { id: 3, source: 'work', latest: true, commit: null },
    ]);
    expect(snapshots[0]).toMatchObject({
      kind: 'git',
      declared: true,
      status: 'complete',
      apiVersion: null,
      orgId: null,
      refreshedFrom: null,
      analysis: { components: expect.any(Number) as number, references: expect.any(Number) as number },
    });
    expect((await workspace.snapshots.list({ source: 'work' })).snapshots.map(({ id }) => id)).toEqual([1, 3]);
    // The hint of a number that is not one of the source names the list.
    expect(await failure(() => workspace.coverage('work', { snapshot: 2 }))).toMatchObject({
      hint: 'Every snapshot of the source is listed by: orglens snapshots list work',
    });

    // The snapshots of a source that is no longer declared stay, and are listed with the others.
    await workspace.sources.remove('main');
    const after = await openWorkspace({ root: workspace.root, env });
    expect((await after.snapshots.list()).snapshots.map(({ id, declared }) => [id, declared])).toEqual([
      [1, true],
      [2, false],
      [3, true],
    ]);
    // The list names it by its snapshots, which every other command refuses.
    expect(
      (await after.snapshots.list({ source: 'main' })).snapshots.map(({ id, declared }) => [id, declared]),
    ).toEqual([[2, false]]);
    expect((await failure(() => after.coverage('main'))).code).toBe('SOURCE_NOT_FOUND');
    // A name that is neither declared nor known to the database.
    expect(await failure(() => after.snapshots.list({ source: 'nowhere' }))).toMatchObject({
      code: 'SOURCE_NOT_FOUND',
      details: { source: 'nowhere' },
    });
  });

  it('never changes the source: not the working tree, not the repository', async () => {
    const { repo, workspace } = await setUp({ '.gitignore': '.orglens/\norglens.toml\n' });
    const before = folderFingerprint(join(repo.dir, '.git'));
    await workspace.snapshot('work');
    await workspace.snapshot('main');
    // Not one file of the repository is new, gone or different, and the working tree is as it was.
    expect(folderFingerprint(join(repo.dir, '.git'))).toBe(before);
    expect(repo.git('status', '--porcelain')).toBe('');
  });

  it('finds a component for every Apex file of the fixture project, and stores it complete', async () => {
    // This is the completeness test of the plan: an Apex file of the fixture that no component claims fails here.
    const root = temp.next();
    cpSync(join(FIXTURES_DIR, 'billing-sfdx'), join(root, 'project'), { recursive: true });
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n',
    );
    const workspace = await openWorkspace({ root, env });
    const report = await workspace.snapshot('fixture');
    expect(report.snapshot.status).toBe('complete');
    // One path of a flow is not followed, the write of a list of `SObject` and the names in texts the code does not
    // know, as the answer key says. Nothing else is said.
    expect(
      report.issues
        .filter((issue) => issue.severity !== 'info')
        .map((issue) => `${issue.severity} ${issue.code} ${String(issue.component)}`),
    ).toEqual([
      'warning PATH_NOT_FOLLOWED ApexClass:dynamicaccess#method:fieldof(sobject)',
      'warning PATH_NOT_FOLLOWED ApexClass:dynamicaccess#method:copyfield(sobject,sobject,string)',
      'warning PATH_NOT_FOLLOWED ApexClass:dynamicaccess#method:copyfield(sobject,sobject,string)',
      'warning PATH_NOT_FOLLOWED ApexClass:invoiceevents#method:saveall(list<sobject>)',
      'warning PATH_NOT_FOLLOWED ApexClass:invoiceevents#method:describebyname(string)',
      'warning PATH_NOT_FOLLOWED ApexClass:invoicenotifications#method:byname(string)',
      'warning PATH_NOT_FOLLOWED ApexClass:invoiceselector#method:anyobject(string,string)',
      'warning PATH_NOT_FOLLOWED ApexClass:invoiceselector#method:anyobject(string,string)',
      'warning PATH_NOT_FOLLOWED Flow:invoice_after_save#element:check_result',
    ]);

    const apex = (dir: string): string[] =>
      readdirSync(join(FIXTURES_DIR, 'billing-sfdx', dir), { recursive: true })
        .map(String)
        .filter((file) => /\.(?:cls|trigger)$/.test(file))
        .map((file) => `${dir}/${file.replaceAll('\\', '/')}`);
    const expected = apex('force-app').sort();
    expect(expected.length).toBeGreaterThan(10);
    const database = join(root, '.orglens', 'orglens.db');
    expect(Object.keys(stored(database, 1)).filter((path) => /\.(?:cls|trigger)$/.test(path))).toEqual(expected);
    const classes = report.types.filter((one) => one.type === 'ApexClass' || one.type === 'ApexTrigger');
    expect(classes.reduce((sum, one) => sum + one.retrieved, 0)).toBe(expected.length);
  });
});

describe('a snapshot of a repository folder', () => {
  it('writes nothing into the home folder of the user', () => {
    const repo = createRepo(temp.next());
    for (const [path, content] of Object.entries({ ...projectFiles(), 'sfdx-project.json': PROJECT_JSON })) {
      repo.write(path, content);
    }
    repo.commit();
    repo.write(
      'orglens.toml',
      'schema_version = 1\n[sources.work]\nkind = "git"\n[sources.main]\nkind = "git"\nref = "main"\n',
    );

    // The process gets an empty home folder, and nothing that tells the Salesforce libraries to stay quiet.
    const home = temp.next();
    const environment: Record<string, string | undefined> = { ...process.env, HOME: home, USERPROFILE: home };
    for (const name of Object.keys(environment)) {
      if (/^(SF_|SFDX_|XDG_)/.test(name)) environment[name] = undefined;
    }
    const helper = fileURLToPath(new URL('./helpers/take-snapshot.ts', import.meta.url));
    for (const source of ['work', 'main']) {
      const run = spawnSync(process.execPath, [helper, repo.dir, source], { env: environment, encoding: 'utf8' });
      expect(`${run.stdout}${run.stderr}`).toBe('complete 4\n');
      expect(run.status).toBe(0);
    }
    expect(readdirSync(home)).toEqual([]);
    // Also when the environment asks the Salesforce libraries for their log file.
    const asked = spawnSync(process.execPath, [helper, repo.dir, 'work'], {
      env: { ...environment, SF_DISABLE_LOG_FILE: 'false' },
      encoding: 'utf8',
    });
    expect(`${asked.stdout}${asked.stderr}`).toBe('complete 4\n');
    expect(readdirSync(home)).toEqual([]);
  }, 60_000);
});
