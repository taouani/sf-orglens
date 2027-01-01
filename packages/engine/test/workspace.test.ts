import { spawn } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { doctor } from '../src/api/doctor.ts';
import { workspacePaths } from '../src/api/layout.ts';
import { initWorkspace, inspectConfig, inspectStore, openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { MIGRATIONS } from '../src/store/migrate.ts';
import { openStore } from '../src/store/open.ts';
import { canLoseAccess, codeOf, DRIVERS, tempDirs } from './helpers/store.ts';

/** Links and file permissions as on Linux and macOS. Windows has neither in this form. */
const posix = process.platform !== 'win32';

const dirs = tempDirs();
afterEach(dirs.cleanUp);

/** The lines of the log of a workspace. */
function logLines(dir: string): string[] {
  const logs = join(dir, '.orglens', 'logs');
  if (!existsSync(logs)) return [];
  return readdirSync(logs)
    .sort()
    .flatMap((file) => readFileSync(join(logs, file), 'utf8').split('\n'))
    .filter((line) => line !== '');
}

/** The engine error thrown by `run`, as its JSON form. */
async function failure(run: () => Promise<unknown>): Promise<{ code: string; message: string; hint?: string }> {
  try {
    await run();
  } catch (error) {
    return (error as { toJSON: () => { code: string; message: string; hint?: string } }).toJSON();
  }
  throw new Error('did not throw');
}

const read = (dir: string, file: string): string => readFileSync(join(dir, file), 'utf8');

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))('workspace with %s', (driverName, driver) => {
  const env = { ORGLENS_SQLITE_DRIVER: driverName };

  it('creates a workspace in an empty folder', async () => {
    const dir = join(dirs.next(), 'client-a');
    const result = await initWorkspace({ dir, env });
    expect(result).toEqual({
      root: dir,
      created: ['orglens.toml', '.orglens/.gitignore', '.orglens/orglens.db'],
      existing: false,
      migrated: null,
    });
    expect(read(dir, 'orglens.toml')).toContain('name = "client-a"');
    expect(read(dir, '.orglens/.gitignore')).toBe('*\n');

    const status = await (await openWorkspace({ root: dir, env })).status();
    expect(status).toEqual({
      root: dir,
      name: 'client-a',
      configFiles: ['orglens.toml'],
      store: {
        file: '.orglens/orglens.db',
        state: 'ready',
        driver: driverName,
        schemaVersion: 25,
        sizeBytes: expect.any(Number) as number,
        problem: null,
      },
      sources: [],
    });
  });

  it('completes a workspace that has only its configuration, and changes nothing the second time', async () => {
    const dir = dirs.next();
    const config = '# ours\nschema_version = 1\n\n[sources.prod]\nkind = "org"\n';
    writeFileSync(join(dir, 'orglens.toml'), config);
    const first = await initWorkspace({ dir, env });
    expect(first).toEqual({
      root: dir,
      created: ['.orglens/.gitignore', '.orglens/orglens.db'],
      existing: true,
      migrated: null,
    });
    expect(read(dir, 'orglens.toml')).toBe(config);
    const second = await initWorkspace({ dir, env });
    expect(second).toEqual({ root: dir, created: [], existing: true, migrated: null });
    expect(read(dir, 'orglens.toml')).toBe(config);
    // A name cannot be given to a workspace that has its configuration: the file is never changed by init.
    const named = await failure(() => initWorkspace({ dir, name: 'other', env }));
    expect(named).toMatchObject({
      code: 'WORKSPACE_EXISTS',
      message: expect.stringContaining('already a workspace') as string,
    });
    expect(read(dir, 'orglens.toml')).toBe(config);
  });

  it('tells a database of a newer version from a broken one', async () => {
    const dir = dirs.next();
    await initWorkspace({ dir, env });
    const paths = workspacePaths(dir);
    const config = inspectConfig(paths, env);
    if (!config.ok) throw new Error('The configuration must be valid.');
    await (await openWorkspace({ root: dir, env })).sources.add({ name: 'prod', kind: 'org' });
    const database = new DatabaseSync(paths.databaseFile);
    database.exec('PRAGMA user_version = 99');
    database.close();
    const newer = (await inspectStore(paths, config.config)).store;
    expect(newer).toMatchObject({
      state: 'newer',
      schemaVersion: null,
      problem: expect.stringContaining('schema version 99') as string,
    });
    const status = await (await openWorkspace({ root: dir, env })).status();
    expect(status.store.state).toBe('newer');
    expect(status.sources).toMatchObject([{ name: 'prod', snapshots: null, latestSnapshot: null }]);
  });

  /** A workspace with one source whose database is as the version before the last migration left it, with no snapshot. */
  const olderWorkspace = (): { dir: string; database: string; older: number } => {
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n\n[sources.prod]\nkind = "org"\n');
    const paths = workspacePaths(dir);
    mkdirSync(paths.dataDir);
    openStore({ path: paths.databaseFile, driver, migrations: MIGRATIONS.slice(0, -1) }).close();
    return { dir, database: paths.databaseFile, older: MIGRATIONS.length - 1 };
  };
  /** True while the database is as the older version left it. Looking changes nothing, and leaves no file open. */
  const isOlder = (database: string): boolean =>
    codeOf(() => {
      openStore({ path: database, driver, readOnly: true, asItIs: true }).close();
    }) === 'STORE_OUTDATED';
  /** What the log of a workspace says of migrations. */
  const migrationsLogged = (dir: string): unknown[] =>
    logLines(dir)
      .map((line) => JSON.parse(line) as { event?: string; from?: number; to?: number })
      .filter((line) => line.event === 'store.migrated')
      .map(({ from, to }) => ({ from, to }));

  it('brings a database of an older version up to date for a command that only reads, and says so (record 0262)', async () => {
    const { dir, database, older } = olderWorkspace();
    const told: unknown[] = [];
    const options = { onStoreMigrated: (migration: unknown) => told.push(migration) };
    const workspace = await openWorkspace({ root: dir, env }, options);

    // `doctor` looks and changes nothing.
    const check = (await doctor({ root: dir, env })).checks.find(({ id }) => id === 'store');
    expect(check).toMatchObject({
      status: 'warning',
      summary:
        'The database was written by an older version of OrgLens. The next command that reads or writes the workspace brings it up to date.',
      details: { state: 'outdated', schemaVersion: null },
    });
    expect(isOlder(database)).toBe(true);
    expect(told).toEqual([]);

    // The first command that reads migrates, says so once, and answers.
    expect(await workspace.snapshots.list()).toEqual({ snapshots: [] });
    const migration = { from: older, to: MIGRATIONS.length };
    expect(told).toEqual([migration]);
    expect(migrationsLogged(dir)).toEqual([migration]);
    expect(isOlder(database)).toBe(false);
    const status = await workspace.status();
    expect(status.store).toMatchObject({ state: 'ready', schemaVersion: MIGRATIONS.length, problem: null });
    expect(status.sources).toMatchObject([{ name: 'prod', snapshots: 0, latestSnapshot: null }]);
    expect(told).toEqual([migration]);

    // A client that fails on being told leaves no connection open: Windows could not remove the folder then.
    const failing = olderWorkspace();
    const refusal = new Error('not written');
    const client = await openWorkspace(
      { root: failing.dir, env },
      {
        onStoreMigrated: () => {
          throw refusal;
        },
      },
    );
    await expect(client.snapshots.list()).rejects.toThrow('not written');
    expect(await client.snapshots.list()).toEqual({ snapshots: [] });

    // `status` does so too, and so does a command that writes.
    for (const command of ['status', 'compact', 'snapshot'] as const) {
      const other = olderWorkspace();
      const again: unknown[] = [];
      const opened = await openWorkspace({ root: other.dir, env }, { onStoreMigrated: (one) => again.push(one) });
      if (command === 'status') {
        const { store } = await opened.status();
        // The size is that of the database as it is now.
        expect(store).toMatchObject({ state: 'ready', sizeBytes: statSync(other.database).size });
      }
      if (command === 'compact') await opened.snapshots.compact();
      if (command === 'snapshot') {
        mkdirSync(join(other.dir, 'project', 'force-app'), { recursive: true });
        writeFileSync(join(other.dir, 'project', 'sfdx-project.json'), '{"packageDirectories":[{"path":"force-app"}]}');
        await opened.sources.add({ name: 'work', kind: 'git', repo: 'project' });
        expect(await opened.snapshot('work')).toMatchObject({ snapshot: { id: 1, files: 0 } });
      }
      expect(again).toEqual([migration]);
      expect(migrationsLogged(other.dir)).toEqual([migration]);
    }
  });

  it('brings it up to date for each command that needs the database, and not for the list of sources', async () => {
    const commands: Readonly<Record<string, (workspace: Workspace) => Promise<unknown>>> = {
      coverage: (workspace) => workspace.coverage('prod'),
      list: (workspace) => workspace.list('prod', 'ApexClass'),
      impact: (workspace) => workspace.impact('prod', 'Invoice__c'),
      access: (workspace) => workspace.access('prod', 'Invoice__c'),
      show: (workspace) => workspace.show('prod', 'Invoice__c'),
      compare: (workspace) => workspace.compare({ source: 'prod' }, { source: 'prod' }),
      analyse: (workspace) => workspace.analyse('prod'),
      delete: (workspace) => workspace.snapshots.delete({ snapshots: [1], dryRun: true }),
    };
    for (const [name, command] of Object.entries(commands)) {
      const { dir, database, older } = olderWorkspace();
      const told: unknown[] = [];
      const workspace = await openWorkspace({ root: dir, env }, { onStoreMigrated: (one) => told.push(one) });
      await workspace.sources.list();
      expect(isOlder(database), name).toBe(true);
      // The database holds no snapshot, and that is the answer: not that an older version wrote it.
      expect((await failure(() => command(workspace))).code, name).toBe('SNAPSHOT_NOT_FOUND');
      expect(told, name).toEqual([{ from: older, to: MIGRATIONS.length }]);
      expect(isOlder(database), name).toBe(false);
    }
  });

  it('does not bring a database up to date while another process takes a snapshot of an org (record 0262)', async () => {
    const { dir, database } = olderWorkspace();
    const told: unknown[] = [];
    const workspace = await openWorkspace({ root: dir, env }, { onStoreMigrated: (one) => told.push(one) });
    // The process that started the tests is alive, and is not this one.
    const lock = workspacePaths(dir).snapshotLockFile('uat');
    writeFileSync(lock, `${String(process.ppid)}\n`);

    const refused = {
      code: 'SNAPSHOT_RUNNING',
      message: expect.stringContaining('cannot be brought up to date now') as string,
      details: { source: 'uat' },
    };
    expect(await failure(() => workspace.snapshots.list())).toMatchObject(refused);
    expect(await failure(() => workspace.snapshots.compact())).toMatchObject(refused);
    expect(await failure(() => initWorkspace({ dir, env }))).toMatchObject(refused);
    // `status` says what it found, and that nothing is known of the snapshots: not that there are none.
    const status = await workspace.status();
    expect(status.store).toMatchObject({
      state: 'outdated',
      schemaVersion: null,
      problem: expect.stringContaining('Another process is taking a snapshot of the source "uat"') as string,
    });
    expect(status.sources).toMatchObject([
      { name: 'prod', snapshots: null, latestSnapshot: null, unfinishedSnapshot: null },
    ]);
    expect(isOlder(database)).toBe(true);
    expect(told).toEqual([]);

    rmSync(lock);
    expect(await initWorkspace({ dir, env })).toEqual({
      root: dir,
      // The file that keeps the data folder out of Git was written by the call that was refused.
      created: [],
      existing: true,
      migrated: { from: MIGRATIONS.length - 1, to: MIGRATIONS.length },
    });
    expect(await initWorkspace({ dir, env })).toMatchObject({ created: [], migrated: null });
    expect((await workspace.status()).sources).toMatchObject([{ name: 'prod', snapshots: 0 }]);
  });

  it('reports the snapshots of each source', async () => {
    const dir = dirs.next();
    await initWorkspace({ dir, env });
    const workspace = await openWorkspace({ root: dir, env });
    await workspace.sources.add({ name: 'prod', kind: 'org' });
    await workspace.sources.add({ name: 'repo', kind: 'git', paths: ['force-app'] });

    const store = openStore({ path: join(dir, '.orglens', 'orglens.db'), driver });
    store.write(() => {
      store.run(
        `INSERT INTO source (id, name, kind, created_at) VALUES (1, 'prod', 'org', '2026-01-01T00:00:00.000Z')`,
      );
      // A finished snapshot, one that was given up, and one that is under way with one of its two chunks stored.
      for (const [status, finished] of [
        ['complete', '2026-01-02T00:05:00.000Z'],
        ['failed', '2026-01-02T00:06:00.000Z'],
        ['running', null],
      ] as const) {
        store.run(
          `INSERT INTO snapshot (source_id, status, started_at, finished_at, engine_version) VALUES (1, ?, ?, ?, '0.0.0')`,
          status,
          '2026-01-02T00:00:00.000Z',
          finished,
        );
      }
      for (const [seq, state] of [
        [0, 'done'],
        [1, 'pending'],
      ] as const) {
        store.run("INSERT INTO retrieve_chunk (snapshot_id, seq, status, members) VALUES (3, ?, ?, '[]')", seq, state);
      }
    });
    store.close();

    const status = await workspace.status();
    expect(status.sources).toEqual([
      {
        name: 'prod',
        kind: 'org',
        description: null,
        orgId: null,
        loginUrl: null,
        excludeTypes: [],
        // The latest snapshot is the latest that is finished. What is under way is told beside it.
        snapshots: 1,
        latestSnapshot: {
          id: 1,
          status: 'complete',
          startedAt: '2026-01-02T00:00:00.000Z',
          finishedAt: '2026-01-02T00:05:00.000Z',
          // Nothing wrote an analysis for it.
          analysis: null,
        },
        unfinishedSnapshot: { id: 3, startedAt: '2026-01-02T00:00:00.000Z', chunksDone: 1, chunks: 2 },
      },
      {
        name: 'repo',
        kind: 'git',
        description: null,
        repo: '.',
        ref: null,
        paths: ['force-app'],
        tracks: null,
        orgDefinitions: false,
        snapshots: 0,
        latestSnapshot: null,
        unfinishedSnapshot: null,
      },
    ]);

    // Once the snapshot has an analysis, the status says when it was made and by which version.
    const again = openStore({ path: join(dir, '.orglens', 'orglens.db'), driver });
    again.run(
      `INSERT INTO snapshot_analysis (snapshot_id, engine_version, analysed_at, components, refs)
       VALUES (1, '0.3.0', '2026-01-03T00:00:00.000Z', 0, 0)`,
    );
    again.close();
    expect((await workspace.status()).sources[0]?.latestSnapshot?.analysis).toEqual({
      engineVersion: '0.3.0',
      analysedAt: '2026-01-03T00:00:00.000Z',
    });
  });

  it('reports a database that is missing or is not one of OrgLens', async () => {
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n\n[sources.prod]\nkind = "org"\n');
    const workspace = await openWorkspace({ root: dir, env });
    const missing = await workspace.status();
    expect(missing.store).toMatchObject({ state: 'missing', schemaVersion: null, sizeBytes: null });
    expect(missing.store.problem).not.toBeNull();
    // A database that does not exist holds no snapshot.
    expect(missing.sources).toMatchObject([{ name: 'prod', snapshots: 0, latestSnapshot: null }]);
    expect(existsSync(join(dir, '.orglens'))).toBe(false);

    mkdirSync(join(dir, '.orglens'));
    writeFileSync(join(dir, '.orglens', 'orglens.db'), 'This is a text file, not a database. '.repeat(40));
    const foreign = await workspace.status();
    expect(['foreign', 'unusable']).toContain(foreign.store.state);
    expect(foreign.store.sizeBytes).toBeGreaterThan(1000);
    // Of a file that could not be read, nothing is known.
    expect(foreign.sources).toMatchObject([{ name: 'prod', snapshots: null, latestSnapshot: null }]);

    const report = await doctor({ root: dir, env });
    expect(report.ok).toBe(false);
    expect(report.checks.find((check) => check.id === 'store')?.status).toBe('failed');
  });

  it('gives a full doctor report for a healthy workspace', async () => {
    const dir = dirs.next();
    await initWorkspace({ dir, name: 'Client A', env });
    const report = await doctor({ root: dir, env });
    expect(report.ok).toBe(true);
    expect(report.checks.map((check) => [check.id, check.status])).toEqual([
      ['node', 'ok'],
      ['sqlite', 'ok'],
      ['sqlite-fallback', 'ok'],
      ['git', 'ok'],
      ['workspace', 'ok'],
      ['config', 'ok'],
      ['store', 'ok'],
      ['logins', 'ok'],
    ]);
    expect(report.checks[5]?.details).toEqual({ sources: [], driver: driverName });
    expect(report.checks[6]?.summary).toBe('The database is at schema version 25.');
    // The report is plain data.
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
  });
});

describe('initWorkspace', () => {
  it('refuses a folder inside another workspace', async () => {
    const outer = dirs.next();
    await initWorkspace({ dir: outer });
    const inner = join(outer, 'packages', 'sales');
    mkdirSync(inner, { recursive: true });
    const error = await failure(() => initWorkspace({ dir: inner }));
    expect(error.code).toBe('WORKSPACE_EXISTS');
    // The workspace above is named by its real path: on macOS the folder for temporary files is a link.
    expect(error.message).toBe(`This folder is inside the workspace at ${realpathSync(outer)}.`);
    expect(existsSync(join(inner, 'orglens.toml'))).toBe(false);
  });

  it('refuses a name the configuration does not allow, and writes nothing', async () => {
    const dir = join(dirs.next(), 'new');
    const error = await failure(() => initWorkspace({ dir, name: 'x'.repeat(65) }));
    expect(error).toMatchObject({
      code: 'CONFIG_INVALID',
      message: 'The name cannot be used. A workspace name has 1 to 64 characters.',
    });
    expect(existsSync(dir)).toBe(false);
  });

  it('writes a name with quotes and backslashes so that it reads back unchanged', async () => {
    const dir = dirs.next();
    const name = 'North "A" \\ South';
    await initWorkspace({ dir, name });
    expect((await openWorkspace({ root: dir })).name).toBe(name);
  });

  it('checks the environment before it writes anything', async () => {
    const dir = join(dirs.next(), 'new');
    const error = await failure(() => initWorkspace({ dir, env: { ORGLENS_SQLITE_DRIVER: 'bogus' } }));
    expect(error).toMatchObject({
      code: 'CONFIG_INVALID',
      message: expect.stringContaining('ORGLENS_SQLITE_DRIVER') as string,
    });
    expect(existsSync(dir)).toBe(false);
  });

  it.skipIf(!posix)(
    'refuses a folder that lies inside another workspace when it is reached through a link',
    async () => {
      const outer = dirs.next();
      await initWorkspace({ dir: outer, env: {} });
      mkdirSync(join(outer, 'sub', 'deep'), { recursive: true });
      const link = join(dirs.next(), 'link');
      symlinkSync(join(outer, 'sub', 'deep'), link);
      expect(await failure(() => initWorkspace({ dir: link, env: {} }))).toMatchObject({ code: 'WORKSPACE_EXISTS' });
      expect(existsSync(join(outer, 'sub', 'deep', 'orglens.toml'))).toBe(false);
    },
  );

  it('stops at an invalid configuration and leaves the folder as it is', async () => {
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\nsurprise = true\n');
    const error = await failure(() => initWorkspace({ dir }));
    expect(error.code).toBe('CONFIG_INVALID');
    expect(error.message).toMatch(/^orglens\.toml:2:1: surprise: /);
    expect(readdirSync(dir)).toEqual(['orglens.toml']);
  });
});

describe('openWorkspace', () => {
  it('finds the workspace from a folder below it', async () => {
    const root = dirs.next();
    await initWorkspace({ dir: root });
    const below = join(root, 'force-app', 'main');
    mkdirSync(below, { recursive: true });
    expect((await openWorkspace({ cwd: below, env: {} })).root).toBe(root);
  });

  it('fails with a hint where there is no workspace', async () => {
    const error = await failure(() => openWorkspace({ cwd: dirs.next(), env: {} }));
    expect(error).toEqual({
      code: 'WORKSPACE_NOT_FOUND',
      message: 'No orglens.toml in this folder or in a folder above it.',
      hint: 'Create a workspace with: orglens init',
    });
  });

  it('takes the folder from ORGLENS_WORKSPACE, and the folder that is passed wins over it', async () => {
    const one = dirs.next();
    const two = dirs.next();
    await initWorkspace({ dir: one, name: 'one' });
    await initWorkspace({ dir: two, name: 'two' });
    const env = { ORGLENS_WORKSPACE: one };
    expect((await openWorkspace({ cwd: two, env })).name).toBe('one');
    expect((await openWorkspace({ root: two, env })).name).toBe('two');
    // An empty variable is the same as none: the workspace is searched from the current folder upwards.
    const below = join(two, 'force-app');
    mkdirSync(below);
    expect((await openWorkspace({ cwd: below, env: { ORGLENS_WORKSPACE: '' } })).name).toBe('two');
  });

  it('does not search upwards from a folder that was named', async () => {
    const root = dirs.next();
    await initWorkspace({ dir: root });
    const below = join(root, 'below');
    mkdirSync(below);
    const error = await failure(() => openWorkspace({ root: below }));
    expect(error.code).toBe('WORKSPACE_NOT_FOUND');
    expect(error.message).toBe(`There is no orglens.toml in ${below}.`);
  });

  it('reports every problem of the configuration with its position', async () => {
    const dir = dirs.next();
    writeFileSync(
      join(dir, 'orglens.toml'),
      'schema_version = 1\n[sources.prod]\nkind = "org"\norg_id = "x"\nextra = 1\n',
    );
    try {
      await openWorkspace({ root: dir });
      expect.unreachable();
    } catch (error) {
      const json = (
        error as { toJSON: () => { code: string; message: string; details: { diagnostics: unknown[] } } }
      ).toJSON();
      expect(json.code).toBe('CONFIG_INVALID');
      expect(json.message).toMatch(/^orglens\.toml:4:1: sources\.prod\.org_id: .* \(and 1 more\)$/);
      expect(json.details.diagnostics).toHaveLength(2);
      expect(json.details.diagnostics[1]).toMatchObject({ file: 'orglens.toml', line: 5, column: 1 });
    }
  });

  it('does not take a folder named orglens.toml for a workspace', async () => {
    const dir = dirs.next();
    mkdirSync(join(dir, 'orglens.toml'));
    mkdirSync(join(dir, 'below'));
    expect(await failure(() => openWorkspace({ root: dir, env: {} }))).toMatchObject({ code: 'WORKSPACE_NOT_FOUND' });
    expect(await failure(() => openWorkspace({ cwd: join(dir, 'below'), env: {} }))).toMatchObject({
      code: 'WORKSPACE_NOT_FOUND',
    });
    // A workspace can be created below it: the folder above is none.
    expect((await initWorkspace({ dir: join(dir, 'below'), env: {} })).existing).toBe(false);
  });

  it('reports a failure of the file system as a problem of the workspace, without what looks like a secret', async () => {
    const dir = dirs.next();
    // Made up, and assembled from pieces so that no scanner takes this file for a leak.
    const token = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiJtYWRlLXVwIn0', 'bm90LWEtc2lnbmF0dXJl'].join('.');
    writeFileSync(join(dir, token), 'a file where a folder is expected');
    const error = await failure(() => initWorkspace({ dir: join(dir, token, 'workspace'), env: {} }));
    expect(error.code).toBe('WORKSPACE_IO');
    expect(error.message).toMatch(/ENOTDIR|EEXIST|ENOENT/);
    expect(error.message).not.toContain(token);
  });

  it.skipIf(!canLoseAccess)('reports a configuration that cannot be read', async () => {
    const dir = dirs.next();
    await initWorkspace({ dir, env: {} });
    chmodSync(join(dir, 'orglens.toml'), 0o000);
    try {
      expect(await failure(() => openWorkspace({ root: dir, env: {} }))).toMatchObject({ code: 'WORKSPACE_IO' });
      const report = await doctor({ root: dir, env: {} });
      expect(report.ok).toBe(false);
      expect(report.checks.find((check) => check.id === 'config')?.summary).toMatch(
        /^The configuration could not be read\. EACCES/,
      );
    } finally {
      chmodSync(join(dir, 'orglens.toml'), 0o600);
    }
  });

  it('refuses a configuration that is not UTF-8, and does not rewrite it', async () => {
    const dir = dirs.next();
    await initWorkspace({ dir, env: {} });
    // "café" in Latin-1: the byte E9 is not UTF-8.
    const bytes = Buffer.concat([Buffer.from('# caf'), Buffer.from([0xe9]), Buffer.from('\nschema_version = 1\n')]);
    writeFileSync(join(dir, 'orglens.toml'), bytes);
    const error = await failure(() => openWorkspace({ root: dir, env: {} }));
    expect(error).toMatchObject({
      code: 'CONFIG_INVALID',
      message: 'orglens.toml: The file is not UTF-8 text. Save it as UTF-8.',
    });
    expect(readFileSync(join(dir, 'orglens.toml')).equals(bytes)).toBe(true);
    const report = await doctor({ root: dir, env: {} });
    expect(report.checks.find((check) => check.id === 'config')).toMatchObject({ status: 'failed' });
  });

  it('reads the personal settings and names both files', async () => {
    const dir = dirs.next();
    await initWorkspace({ dir });
    writeFileSync(join(dir, '.orglens', 'local.toml'), '[store]\ndriver = "better-sqlite3"\n');
    const status = await (await openWorkspace({ root: dir, env: {} })).status();
    expect(status.configFiles).toEqual(['orglens.toml', '.orglens/local.toml']);
    expect(status.store).toMatchObject({ state: 'ready', driver: 'better-sqlite3' });
  });
});

describe('workspace sources', () => {
  async function workspaceIn(dir: string): ReturnType<typeof openWorkspace> {
    await initWorkspace({ dir, name: 'test' });
    return openWorkspace({ root: dir });
  }

  it('adds sources to the file and lists them', async () => {
    const dir = dirs.next();
    const workspace = await workspaceIn(dir);
    const before = read(dir, 'orglens.toml');
    const prod = await workspace.sources.add({ name: 'prod', kind: 'org', orgId: '00D000000000009' });
    expect(prod).toEqual({
      name: 'prod',
      kind: 'org',
      description: null,
      orgId: '00D000000000009',
      loginUrl: null,
      excludeTypes: [],
    });
    await workspace.sources.add({ name: 'uat', kind: 'sandbox', sandboxOf: 'prod', sandboxName: 'uat' });
    await workspace.sources.add({ name: 'repo', kind: 'git', ref: 'main', paths: ['force-app'], tracks: 'prod' });

    const text = read(dir, 'orglens.toml');
    expect(text.startsWith(before)).toBe(true);
    expect(text).toContain('[sources.uat]\nkind = "sandbox"\nsandbox_of = "prod"\nsandbox_name = "uat"\n');
    expect((await workspace.sources.list()).map((source) => source.name)).toEqual(['prod', 'uat', 'repo']);
    // A second reader of the same folder sees the same.
    expect((await (await openWorkspace({ root: dir })).sources.list()).map((source) => source.kind)).toEqual([
      'org',
      'sandbox',
      'git',
    ]);
    expect(readdirSync(dir).sort()).toEqual(['.orglens', 'orglens.toml']);
  });

  it('refuses a source that exists, one that breaks a rule and one that is in use, and leaves the file alone', async () => {
    const dir = dirs.next();
    const workspace = await workspaceIn(dir);
    await workspace.sources.add({ name: 'prod', kind: 'org' });
    await workspace.sources.add({ name: 'repo', kind: 'git', tracks: 'prod' });
    const text = read(dir, 'orglens.toml');

    expect((await failure(() => workspace.sources.add({ name: 'prod', kind: 'org' }))).code).toBe('SOURCE_EXISTS');
    expect((await failure(() => workspace.sources.add({ name: 'Bad Name', kind: 'org' }))).code).toBe('SOURCE_INVALID');
    expect((await failure(() => workspace.sources.add({ name: 'x', kind: 'org', orgId: 'nope' }))).code).toBe(
      'SOURCE_INVALID',
    );
    expect((await failure(() => workspace.sources.remove('prod'))).code).toBe('SOURCE_IN_USE');
    expect((await failure(() => workspace.sources.remove('nobody'))).code).toBe('SOURCE_NOT_FOUND');
    expect(read(dir, 'orglens.toml')).toBe(text);
    expect(readdirSync(dir).sort()).toEqual(['.orglens', 'orglens.toml']);
  });

  it('removes a source and keeps every other line', async () => {
    const dir = dirs.next();
    const workspace = await workspaceIn(dir);
    const before = read(dir, 'orglens.toml');
    await workspace.sources.add({ name: 'prod', kind: 'org', description: 'Production' });
    expect(await workspace.sources.remove('prod')).toEqual({ removed: 'prod' });
    expect(read(dir, 'orglens.toml')).toBe(before);
    expect(await workspace.sources.list()).toEqual([]);
  });

  it('works on the file as it is now, not as it was when the workspace was opened', async () => {
    const dir = dirs.next();
    const workspace = await workspaceIn(dir);
    writeFileSync(join(dir, 'orglens.toml'), `${read(dir, 'orglens.toml')}\n[sources.byhand]\nkind = "org"\n`);
    await workspace.sources.add({ name: 'second', kind: 'org' });
    expect((await workspace.sources.list()).map((source) => source.name)).toEqual(['byhand', 'second']);
  });

  it('writes what it did to the log of the workspace, without throwing when the log cannot be written', async () => {
    const dir = dirs.next();
    const workspace = await workspaceIn(dir);
    await workspace.sources.add({ name: 'prod', kind: 'org' });
    const logs = readdirSync(join(dir, '.orglens', 'logs'));
    expect(logs).toHaveLength(1);
    const lines = read(dir, `.orglens/logs/${logs[0] ?? ''}`)
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { msg?: string; message?: string; source?: string });
    expect(lines.at(-1)).toMatchObject({ source: 'prod' });

    // A file stands where the log folder should be: the command still does its work.
    const blocked = dirs.next();
    writeFileSync(join(blocked, 'orglens.toml'), 'schema_version = 1\n');
    mkdirSync(join(blocked, '.orglens'));
    writeFileSync(join(blocked, '.orglens', 'logs'), 'not a folder');
    const second = await openWorkspace({ root: blocked, env: {} });
    expect(await second.sources.add({ name: 'prod', kind: 'org' })).toMatchObject({ name: 'prod' });
    expect(read(blocked, '.orglens/logs')).toBe('not a folder');
  });

  it('keeps the data folder out of Git before it writes anything into it', async () => {
    // A fresh clone: the configuration is there, the data folder is not.
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n');
    const workspace = await openWorkspace({ root: dir, env: {} });
    await workspace.sources.add({ name: 'repo', kind: 'git', paths: ['force-app/'] });
    expect(read(dir, '.orglens/.gitignore')).toBe('*\n');
    expect(readdirSync(dir).sort()).toEqual(['.orglens', 'orglens.toml']);
    // The default repository is not written, and a folder is written as the configuration returns it.
    expect(read(dir, 'orglens.toml')).toBe(
      'schema_version = 1\n\n[sources.repo]\nkind = "git"\npaths = ["force-app"]\n',
    );
  });

  it('does not change the file while another command holds the lock, and takes over a lock that was left behind', async () => {
    const dir = dirs.next();
    const workspace = await workspaceIn(dir);
    const before = read(dir, 'orglens.toml');
    const lock = join(dir, '.orglens', 'config.lock');
    writeFileSync(lock, '1\n');
    // A command waits while the lock is younger than ten seconds (`config-lock.test.ts`). This one is older.
    const held = new Date(Date.now() - 15_000);
    utimesSync(lock, held, held);
    const error = await failure(() => workspace.sources.add({ name: 'prod', kind: 'org' }));
    expect(error).toMatchObject({
      code: 'WORKSPACE_IO',
      message: 'Another OrgLens command is changing the configuration.',
    });
    expect(error.hint).toContain(lock);
    expect(read(dir, 'orglens.toml')).toBe(before);

    // A lock from a minute ago belongs to a command that did not end properly.
    const past = new Date(Date.now() - 60_000);
    utimesSync(lock, past, past);
    await workspace.sources.add({ name: 'prod', kind: 'org' });
    expect(existsSync(lock)).toBe(false);
    expect((await workspace.sources.list()).map((source) => source.name)).toEqual(['prod']);
  });

  it('loses no source when several processes add one at the same moment', async () => {
    const dir = dirs.next();
    await workspaceIn(dir);
    const helper = fileURLToPath(new URL('./helpers/add-source.ts', import.meta.url));
    const names = Array.from({ length: 8 }, (_unused, index) => `s${String(index)}`);
    const results = await Promise.all(
      names.map(
        (name) =>
          new Promise<string>((done) => {
            const child = spawn(process.execPath, [helper, dir, name], { stdio: ['ignore', 'ignore', 'pipe'] });
            let errors = '';
            child.stderr.on('data', (chunk: Buffer) => (errors += chunk.toString()));
            child.on('close', (code) => {
              done(code === 0 ? '' : errors);
            });
          }),
      ),
    );
    // A command that held the lock for a second or longer wrote that to the log. One run on Windows failed
    // here because one command held it for more than two seconds, and nothing said how long. This says it,
    // whether the test passes or not.
    const slow = logLines(dir).filter((line) => line.includes('"config.lock.slow"'));
    if (slow.length > 0) console.warn(`Slow locks of the configuration:\n${slow.join('\n')}`);
    // A second run on Windows failed here because Windows refused to create the lock. The step is tried again
    // since then, and a command that was refused wrote that to the log. Nothing else says that it happened.
    const refused = logLines(dir).filter((line) => line.includes('"config.lock.refused"'));
    if (refused.length > 0) console.warn(`Refused steps on the lock of the configuration:\n${refused.join('\n')}`);
    expect(results).toEqual(names.map(() => ''));
    const workspace = await openWorkspace({ root: dir, env: {} });
    expect((await workspace.sources.list()).map((source) => source.name).sort()).toEqual(names);
    expect(readdirSync(dir).sort()).toEqual(['.orglens', 'orglens.toml']);
    // Longer than a command waits in all, so that a command that gives up says so before the test ends.
  }, 60_000);

  it('writes to the log that it waited for the lock when it waited for a second or longer', async () => {
    const dir = dirs.next();
    const workspace = await workspaceIn(dir);
    const lock = join(dir, '.orglens', 'config.lock');
    writeFileSync(lock, '1\n');
    // Another process gives the lock back after more than a second. This one waits meanwhile and can do
    // nothing else, so the other process has to be a process of its own.
    const other = spawn(process.execPath, [
      '--eval',
      `setTimeout(() => require('node:fs').rmSync(${JSON.stringify(lock)}), 1200)`,
    ]);
    const ended = new Promise((done) => other.on('close', done));
    await workspace.sources.add({ name: 'prod', kind: 'org' });
    await ended;
    const slow = logLines(dir)
      .filter((line) => line.includes('"config.lock.slow"'))
      .map((line) => JSON.parse(line) as { level: string; waitedMs: number; heldMs: number });
    expect(slow).toHaveLength(1);
    expect(slow[0]).toMatchObject({ level: 'warn' });
    expect(slow[0]?.waitedMs).toBeGreaterThanOrEqual(1000);
    expect((await workspace.sources.list()).map((source) => source.name)).toEqual(['prod']);
  });

  it('replaces the file in one step and leaves no other file behind', async () => {
    const dir = dirs.next();
    const workspace = await workspaceIn(dir);
    const file = join(dir, 'orglens.toml');
    // A byte order mark at the start of the file stays where it is.
    writeFileSync(file, `\ufeff${read(dir, 'orglens.toml')}`);
    const before = statSync(file);
    await workspace.sources.add({ name: 'prod', kind: 'org' });
    expect(readdirSync(dir).sort()).toEqual(['.orglens', 'orglens.toml']);
    expect(readFileSync(file).subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    // A new file was moved over the old one. Writing into the old one could leave half a file after a crash.
    if (posix) expect(statSync(file).ino).not.toBe(before.ino);
  });

  it.skipIf(!posix)('keeps the permissions of the file, and a link that leads to it', async () => {
    const dir = dirs.next();
    const workspace = await workspaceIn(dir);
    const real = join(dirs.next(), 'shared.toml');
    writeFileSync(real, read(dir, 'orglens.toml'), { mode: 0o600 });
    chmodSync(real, 0o600);
    const link = join(dir, 'orglens.toml');
    rmSync(link);
    symlinkSync(real, link);
    await workspace.sources.add({ name: 'prod', kind: 'org' });
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readFileSync(real, 'utf8')).toContain('[sources.prod]');
    expect(statSync(real).mode & 0o777).toBe(0o600);
  });
});

describe('doctor', () => {
  it('skips the workspace checks where there is no workspace', async () => {
    const report = await doctor({ cwd: dirs.next(), env: {} });
    expect(report.ok).toBe(true);
    expect(report.checks.slice(3).map((check) => [check.id, check.status])).toEqual([
      ['git', 'ok'],
      ['workspace', 'skipped'],
      ['config', 'skipped'],
      ['store', 'skipped'],
      ['logins', 'ok'],
    ]);
    expect(report.checks[3]?.details).toMatchObject({ installed: true, required: '2.30' });
    expect(report.checks[7]).toMatchObject({
      summary: '0 Salesforce CLI logins on this machine. No workspace configuration says which are needed.',
      details: { cliLogins: 0, sources: [] },
    });
    expect(report.checks[0]?.details).toMatchObject({ version: process.versions.node, required: '24.15' });
  });

  it('fails the workspace check for a named folder that is no workspace', async () => {
    const dir = dirs.next();
    const report = await doctor({ root: dir });
    expect(report.ok).toBe(false);
    expect(report.checks.find((check) => check.id === 'workspace')).toMatchObject({
      status: 'failed',
      summary: `There is no orglens.toml in ${dir}.`,
    });
  });

  it('reports the problems of the configuration and skips the database', async () => {
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 2\n');
    const report = await doctor({ root: dir });
    expect(report.ok).toBe(false);
    const config = report.checks.find((check) => check.id === 'config');
    expect(config?.status).toBe('failed');
    expect(config?.summary).toMatch(/^1 problem in the configuration\. First: orglens\.toml:1:1: schema_version: /);
    expect(report.checks.find((check) => check.id === 'store')?.status).toBe('skipped');
  });

  it('warns about a database that does not exist yet', async () => {
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n');
    const report = await doctor({ root: dir });
    expect(report.ok).toBe(true);
    expect(report.checks.find((check) => check.id === 'store')).toMatchObject({
      status: 'warning',
      summary: 'The database does not exist yet. Create it with: orglens init',
    });
  });
});
