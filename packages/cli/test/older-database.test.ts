/**
 * What the commands say where an older version of OrgLens wrote the database of the workspace (decision record 0262).
 *
 * A test of the command line cannot make such a database: it reaches the database only through the engine, which
 * writes the form of today. So the engine is wrapped here. It tells a command that it brought the database up to
 * date, or reports a database that it could not bring up to date, the way the tests of the engine show that it does
 * (`workspace.test.ts`, `store-open.test.ts`).
 */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Engine from '@sf-orglens/engine';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

const engineState = vi.hoisted(() => ({
  /** What the engine says it migrated, or `null` where the database is of today. */
  migrated: null as { from: number; to: number } | null,
  /** Why the database could not be brought up to date, where `status` finds it so. */
  refused: null as string | null,
}));

vi.mock('@sf-orglens/engine', async (original) => {
  const engine = await original<typeof Engine>();
  return {
    ...engine,
    initWorkspace: async (options: Engine.InitOptions): Promise<Engine.InitResult> => ({
      ...(await engine.initWorkspace(options)),
      migrated: engineState.migrated,
    }),
    openWorkspace: async (
      locator?: Engine.WorkspaceLocator,
      options?: Engine.WorkspaceOptions,
    ): Promise<Engine.Workspace> => {
      const workspace = await engine.openWorkspace(locator, options);
      /** The engine tells the client before the command answers, or fails for another reason. */
      const telling = <T>(command: () => Promise<T>): Promise<T> => {
        if (engineState.migrated !== null) options?.onStoreMigrated?.(engineState.migrated);
        return command();
      };
      const { snapshots } = workspace;
      return {
        ...workspace,
        status: () =>
          telling(async () => {
            const report = await workspace.status();
            const problem = engineState.refused;
            if (problem === null) return report;
            return {
              ...report,
              store: { ...report.store, state: 'outdated', schemaVersion: null, problem },
              sources: report.sources.map((source) => ({
                ...source,
                snapshots: null,
                latestSnapshot: null,
                unfinishedSnapshot: null,
              })),
            };
          }),
        snapshot: (...args) => telling(() => workspace.snapshot(...args)),
        coverage: (...args) => telling(() => workspace.coverage(...args)),
        analyse: (...args) => telling(() => workspace.analyse(...args)),
        list: (...args) => telling(() => workspace.list(...args)),
        impact: (...args) => telling(() => workspace.impact(...args)),
        impactOfChanges: (...args) => telling(() => workspace.impactOfChanges(...args)),
        access: (...args) => telling(() => workspace.access(...args)),
        show: (...args) => telling(() => workspace.show(...args)),
        compare: (...args) => telling(() => workspace.compare(...args)),
        snapshots: {
          ...snapshots,
          list: (...args) => telling(() => snapshots.list(...args)),
          delete: (...args) => telling(() => snapshots.delete(...args)),
          compact: (...args) => telling(() => snapshots.compact(...args)),
        },
      };
    },
  };
});

const dirs = tempDirs();
afterEach(() => {
  engineState.migrated = null;
  engineState.refused = null;
  dirs.cleanUp();
});

/** A workspace named "test" with one source, in a new folder. */
async function workspace(): Promise<string> {
  const dir = dirs.next();
  expect((await orglens(dir, ['init', '--name', 'test'])).code).toBe(0);
  expect((await orglens(dir, ['source', 'add', 'prod', '--kind', 'org'])).code).toBe(0);
  return dir;
}

const MIGRATED =
  'The workspace database was written by an older version of OrgLens. It was brought up to date: schema version 24 to 25.';

describe('a database that an older version of OrgLens wrote', () => {
  it('is brought up to date by a command that only reads, which says so beside its answer', async () => {
    const dir = await workspace();
    engineState.migrated = { from: 24, to: 25 };
    expect(await orglens(dir, ['snapshots', 'list'])).toEqual({
      code: 0,
      stderr: `${MIGRATED}\n`,
      stdout: 'No snapshot has been taken yet. Take one with "orglens snapshot <source>".\n',
    });
    const status = await orglens(dir, ['status']);
    expect(status).toMatchObject({ code: 0, stderr: `${MIGRATED}\n` });
    expect(status.stdout.split('\n').slice(3)).toEqual([
      '',
      'SOURCE  KIND  SNAPSHOTS  LATEST SNAPSHOT  ANALYSED',
      'prod    org   0          none',
      '',
    ]);

    // A database of today is read without a word.
    engineState.migrated = null;
    expect((await orglens(dir, ['snapshots', 'list'])).stderr).toBe('');
  });

  it.each([
    ['status'],
    ['snapshot', 'work'],
    ['snapshots', 'list'],
    ['snapshots', 'delete', '1'],
    ['snapshots', 'compact'],
    ['analyse', 'work'],
    ['coverage', 'work'],
    ['list', 'ApexClass'],
    ['impact', 'ApexClass:Invoice'],
    ['impact', '--base', 'main', '--head', 'HEAD'],
    ['access', 'ApexClass:Invoice'],
    ['show', 'ApexClass:Invoice'],
    ['compare', 'work', 'work'],
  ])('is said by every command that opens the database: %s %s %s', async (...args) => {
    const dir = dirs.next();
    expect((await orglens(dir, ['init', '--name', 'test'])).code).toBe(0);
    expect((await orglens(dir, ['source', 'add', 'work', '--kind', 'git'])).code).toBe(0);
    engineState.migrated = { from: 24, to: 25 };
    // Most of them find no snapshot, and fail after they said it.
    expect((await orglens(dir, args.filter(Boolean))).stderr.split('\n')[0]).toBe(MIGRATED);
  });

  it('leaves the answer of --json as it is, and writes nothing beside it', async () => {
    const dir = await workspace();
    engineState.migrated = { from: 24, to: 25 };
    // `orglensJson` refuses an output with anything on the standard error stream, and one the schema does not allow.
    expect(await orglensJson(dir, ['snapshots', 'list'])).toMatchObject({
      code: 0,
      ok: true,
      data: { snapshots: [] },
      warnings: [],
    });
    expect(await orglensJson(dir, ['status'])).toMatchObject({
      code: 0,
      data: { store: { state: 'ready' }, sources: [{ name: 'prod', snapshots: 0 }] },
    });
  });

  it('is brought up to date by init, which does not say that nothing was changed', async () => {
    const dir = await workspace();
    expect((await orglens(dir, ['init'])).stdout).toBe(`The workspace in ${dir} is complete. Nothing was changed.\n`);
    expect((await orglensJson(dir, ['init'])).data).toEqual({ root: dir, created: [], existing: true, migrated: null });

    engineState.migrated = { from: 24, to: 25 };
    expect(await orglens(dir, ['init'])).toEqual({
      code: 0,
      stderr: '',
      stdout: [`The workspace in ${dir} is complete.`, MIGRATED, 'Nothing else was changed.', ''].join('\n'),
    });
    expect((await orglensJson(dir, ['init'])).data).toEqual({
      root: dir,
      created: [],
      existing: true,
      migrated: { from: 24, to: 25 },
    });
    // It says so too where it also creates a file that was missing.
    rmSync(join(dir, '.orglens', '.gitignore'));
    expect((await orglens(dir, ['init'])).stdout).toBe(
      [
        `Completed the workspace in ${dir}. orglens.toml was not changed.`,
        '  created .orglens/.gitignore',
        MIGRATED,
        '',
      ].join('\n'),
    );
  });

  it('is shown by status without a count of snapshots where it could not be brought up to date', async () => {
    const dir = await workspace();
    engineState.refused =
      'The workspace database was written by an older version of OrgLens, and it cannot be brought up to date: the database, or the folder it is in, cannot be written.';
    expect(await orglens(dir, ['status'])).toEqual({
      code: 0,
      stderr: '',
      stdout: [
        `Workspace  test (${dir})`,
        'Config     orglens.toml',
        `Database   .orglens/orglens.db: outdated. ${engineState.refused}`,
        '',
        'SOURCE  KIND  SNAPSHOTS  LATEST SNAPSHOT  ANALYSED',
        // Not "0" and "none": nothing is known of the snapshots.
        'prod    org   not read',
        '',
      ].join('\n'),
    });
    expect(await orglensJson(dir, ['status'])).toMatchObject({
      code: 0,
      data: {
        store: { state: 'outdated', schemaVersion: null, problem: engineState.refused },
        sources: [{ name: 'prod', snapshots: null, latestSnapshot: null, unfinishedSnapshot: null }],
      },
    });
  });
});
