/**
 * `orglens snapshots delete` and `orglens snapshots compact`: the text a person reads, the JSON a script reads, and the
 * exit codes (decision record 0250).
 *
 * What a delete removes and what it leaves is tested in the engine. A repository gives the snapshots here. What the
 * command says where the file could not be made smaller, of a snapshot that has not ended and of a large database is
 * asked of the engine wrapped here, since a test of the command line reaches the database only through it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Engine from '@sf-orglens/engine';
import { argument } from '../src/show-lines.ts';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

type Change = (removal: Engine.SnapshotRemoval) => Engine.SnapshotRemoval;
const engineState = vi.hoisted(() => ({ change: null as Change | null, size: null as number | null }));

vi.mock('@sf-orglens/engine', async (original) => {
  const engine = await original<typeof Engine>();
  return {
    ...engine,
    openWorkspace: async (locator?: Engine.WorkspaceLocator): Promise<Engine.Workspace> => {
      const workspace = await engine.openWorkspace(locator);
      return {
        ...workspace,
        snapshots: {
          ...workspace.snapshots,
          delete: async (query) => {
            const { size } = engineState;
            const removal = await workspace.snapshots.delete({
              ...query,
              onProgress: (event) =>
                query.onProgress?.(
                  event.step === 'compacting' && size !== null ? { ...event, sizeBytes: size } : event,
                ),
            });
            return engineState.change?.(removal) ?? removal;
          },
        },
      };
    },
  };
});

const dirs = tempDirs();
afterEach(() => {
  engineState.change = null;
  engineState.size = null;
  dirs.cleanUp();
});

/** A workspace with the folders `one` and `two` as sources, and with a snapshot of the sources that are named. */
async function workspaceWith(...sources: readonly ('one' | 'two')[]): Promise<string> {
  const dir = dirs.next();
  writeFileSync(
    join(dir, 'orglens.toml'),
    'schema_version = 1\n[sources.one]\nkind = "git"\nrepo = "one"\n[sources.two]\nkind = "git"\nrepo = "two"\n',
  );
  for (const [at, source] of sources.entries()) {
    const classes = join(dir, source, 'force-app/main/default/classes');
    mkdirSync(classes, { recursive: true });
    writeFileSync(join(dir, source, 'sfdx-project.json'), '{ "packageDirectories": [{ "path": "force-app" }] }\n');
    writeFileSync(join(classes, 'Greeter.cls'), `public class Greeter { Integer count = ${String(at)}; }\n`);
    writeFileSync(
      join(classes, 'Greeter.cls-meta.xml'),
      '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata"/>\n',
    );
    expect((await orglens(dir, ['snapshot', source])).code).toBe(0);
  }
  return dir;
}

/** The text with each time, size and gap between columns written the same way. */
const plain = (text: string): string[] =>
  text
    .replaceAll(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g, 'TIME')
    .replaceAll(/\d+(\.\d)? [KM]iB/g, 'SIZE')
    .replaceAll(/ {2,}/g, '  ')
    .split('\n');

const numbers = async (dir: string): Promise<number[]> => {
  const { data } = await orglensJson(dir, ['snapshots', 'list']);
  return (data as Engine.SnapshotList).snapshots.map(({ id }) => id);
};

describe('orglens snapshots delete', () => {
  it('shows what it would delete and how, and deletes it only with --yes', async () => {
    const dir = await workspaceWith('one', 'two', 'one', 'one');
    const asked = await orglens(dir, ['snapshots', 'delete', '1', '4']);
    expect(asked).toMatchObject({ code: 0, stderr: '' });
    expect(plain(asked.stdout)).toEqual([
      '2 snapshots would be deleted. Nothing is deleted yet.',
      '',
      'SNAPSHOT  SOURCE  KIND  STATUS  ENDED  READ FROM',
      '#1  one  git  complete  TIME  working tree',
      '#4  one  git  complete, latest  TIME  working tree',
      '',
      '1 snapshot of "one" stays. The latest is #3 in place of #4.',
      'The database file has SIZE now.',
      'A deleted snapshot cannot be brought back. To delete them, run: orglens snapshots delete 1 4 --yes',
      '',
    ]);
    expect(await numbers(dir)).toEqual([1, 2, 3, 4]);

    const done = await orglens(dir, ['snapshots', 'delete', '1', '4', '--yes']);
    expect(done.code).toBe(0);
    expect(plain(done.stderr)).toEqual([
      'Deleting 2 snapshots.',
      'Making the database file smaller, which has SIZE now.',
      '',
    ]);
    expect(plain(done.stdout).slice(0, 2)).toEqual([
      'Deleted 2 snapshots: #1, #4.',
      '1 snapshot of "one" stays. The latest is #3 in place of #4.',
    ]);
    expect(plain(done.stdout)[2]).toMatch(/^The database file has SIZE( now\. It had SIZE|, as before)\.$/);
    expect(await numbers(dir)).toEqual([2, 3]);

    // One snapshot is an "it", and the last of a source leaves none.
    expect(plain((await orglens(dir, ['snapshots', 'delete', '2'])).stdout).slice(-4)).toEqual([
      'No snapshot of "two" stays.',
      'The database file has SIZE now.',
      'A deleted snapshot cannot be brought back. To delete it, run: orglens snapshots delete 2 --yes',
      '',
    ]);
  });

  it('keeps the last ones of each source, or of one, with --keep', async () => {
    const dir = await workspaceWith('one', 'two', 'one', 'two', 'one');
    const last = async (...args: string[]): Promise<string | undefined> =>
      plain((await orglens(dir, ['snapshots', 'delete', ...args])).stdout).at(-2);
    expect(await last('--keep', '2', '--source', 'one')).toBe(
      'A deleted snapshot cannot be brought back. To delete it, run: orglens snapshots delete --keep 2 --source one --yes',
    );
    expect(await last('--keep', '1')).toBe(
      'A deleted snapshot cannot be brought back. To delete them, run: orglens snapshots delete --keep 1 --yes',
    );
    expect(await last('--keep', '3')).toBe(
      'There is nothing to delete: no source has more than 3 snapshots that ended, and none was given up.',
    );
    expect(await last('--keep', '3', '--source', 'one', '--yes')).toBe(
      'There is nothing to delete: "one" has no more than 3 snapshots that ended, and none was given up.',
    );

    const planned = await orglensJson(dir, ['snapshots', 'delete', '--keep', '1']);
    expect(planned).toMatchObject({
      code: 0,
      command: 'snapshots delete',
      ok: true,
      data: {
        deleted: false,
        snapshots: [
          { id: 1, source: 'one', latest: false },
          { id: 2, source: 'two', latest: false },
          { id: 3, source: 'one', latest: false },
        ],
        sources: [
          { source: 'one', declared: true, left: 1, latest: 5 },
          { source: 'two', declared: true, left: 1, latest: 4 },
        ],
        database: { problem: null },
      },
    });
    const done = await orglensJson(dir, ['snapshots', 'delete', '--keep', '1', '--yes']);
    expect(done).toMatchObject({ code: 0, data: { deleted: true } });
    const { snapshots, sources } = planned.data as Engine.SnapshotRemoval;
    expect(done.data).toMatchObject({ snapshots, sources });
    expect(await numbers(dir)).toEqual([4, 5]);
  });

  it('names the workspace in the command it prints, where it was given one, so that it deletes nothing elsewhere', async () => {
    const here = await workspaceWith('one', 'one');
    const there = await workspaceWith('one', 'one', 'one');
    const asked = await orglens(here, ['--workspace', relative(here, there), 'snapshots', 'delete', '--keep', '1']);
    const command = plain(asked.stdout).at(-2)?.split('run: ').at(-1) ?? '';
    expect(command).toBe(`orglens snapshots delete --keep 1 --workspace ${argument(there)} --yes`);
    // Run as it is printed, in the other workspace.
    const [, ...args] = command.replace(argument(there), there).split(' ');
    expect((await orglens(here, args)).code).toBe(0);
    expect(await numbers(there)).toEqual([3]);
    expect(await numbers(here)).toEqual([1, 2]);
  });

  it('takes numbers as PowerShell hands on a list and as the list of the snapshots shows them', async () => {
    const dir = await workspaceWith('one', 'one', 'one');
    const asked = await orglensJson(dir, ['snapshots', 'delete', '1,#3', '2 1']);
    expect((asked.data as Engine.SnapshotRemoval).snapshots.map(({ id }) => id)).toEqual([1, 2, 3]);
  });

  it('refuses a command line that does not say which snapshots, or says it twice', async () => {
    const dir = await workspaceWith('one');
    const list = 'Every snapshot is listed by: orglens snapshots list';
    const wrong: readonly (readonly [readonly string[], string, string | null])[] = [
      [
        [],
        'Say which snapshots to delete: by their numbers, or with --keep <number> all but the last ones of each source.',
        list,
      ],
      [
        ['--yes', ' , '],
        'Say which snapshots to delete: by their numbers, or with --keep <number> all but the last ones of each source.',
        list,
      ],
      [['one', '--yes'], 'A snapshot is deleted by its number, and "one" is not one.', list],
      [['0', '--yes'], 'A snapshot is deleted by its number, and "0" is not one.', list],
      [['1', '--keep', '1', '--yes'], 'Give the numbers of snapshots or --keep, and not both.', null],
      [['--keep', '0', '--yes'], '--keep takes a whole number from 1, and "0" is not one.', null],
      [
        ['1', '--source', 'one', '--yes'],
        '--source goes with --keep. A number names one snapshot, whatever its source is.',
        null,
      ],
    ];
    for (const [args, message, hint] of wrong) {
      expect(await orglensJson(dir, ['snapshots', 'delete', ...args])).toMatchObject({
        code: 2,
        error: { code: 'USAGE', message, hint },
      });
    }
    expect(await orglens(dir, ['snapshots', 'delete', '1', '7', '--yes'])).toEqual({
      code: 2,
      stdout: '',
      stderr: `error: There is no snapshot #7 in this workspace. Nothing was deleted.\nhint: ${list}\n`,
    });
    expect(await orglensJson(dir, ['snapshots', 'delete', '--keep', '1', '--source', 'three'])).toMatchObject({
      code: 2,
      error: { code: 'SOURCE_NOT_FOUND' },
    });
    expect(await numbers(dir)).toEqual([1]);
  });

  it('ends with 5 and says why, where the snapshots are deleted and the file could not be made smaller', async () => {
    const dir = await workspaceWith('one', 'one');
    engineState.size = 3 * 1024 ** 3;
    engineState.change = (removal) => ({
      ...removal,
      database: {
        sizeBefore: 3 * 1024 ** 3,
        sizeAfter: 3 * 1024 ** 3,
        problem: {
          code: 'STORE_NO_SPACE',
          message: 'Making the database file smaller needs 5000 MiB of free space, and 12 MiB are free.',
          hint: 'Free some space.',
          details: { free: 12 },
        },
      },
    });
    const done = await orglens(dir, ['snapshots', 'delete', '1', '--yes']);
    expect(done).toEqual({
      code: 5,
      stderr: 'Deleting 1 snapshot.\nMaking the database file smaller, which has 3.0 GiB now. This can take minutes.\n',
      stdout: [
        'Deleted 1 snapshot: #1.',
        '1 snapshot of "one" stays. The latest is still #2.',
        'The database file was not made smaller: Making the database file smaller needs 5000 MiB of free space, and 12 MiB are free.',
        'The database file has 3.0 GiB, as before.',
        'Free some space.',
        '',
      ].join('\n'),
    });
    expect(await orglensJson(dir, ['snapshots', 'delete', '2', '--yes'])).toMatchObject({
      code: 5,
      ok: true,
      error: null,
      data: { deleted: true, database: { problem: { code: 'STORE_NO_SPACE', details: { free: 12 } } } },
    });

    // Another command that began to read in the middle of it leaves the log as large as the file.
    engineState.change = (removal) => ({
      ...removal,
      deleted: true,
      snapshots: [{ id: 1, source: 'one', latest: true } as Engine.ListedSnapshot],
      database: {
        sizeBefore: 2 * 1024 ** 2,
        sizeAfter: 3 * 1024 ** 2,
        problem: { code: 'STORE_FAILED', message: 'It failed.', hint: null, details: {} },
      },
    });
    expect((await orglens(dir, ['snapshots', 'delete', '--keep', '1', '--yes'])).stdout.split('\n').slice(-5)).toEqual([
      'Deleted 1 snapshot: #1.',
      'The database file was not made smaller: It failed.',
      'The database takes 3.0 MiB now, with the log beside its file. It took 2.0 MiB.',
      'To make it smaller later, run: orglens snapshots compact',
      '',
    ]);
  });

  it('says that a snapshot which has not ended could still be continued, and that none is left to read', async () => {
    const dir = await workspaceWith('one', 'one');
    engineState.change = (removal) => ({
      ...removal,
      snapshots: removal.snapshots.map((snapshot) => ({
        ...snapshot,
        status: 'running',
        finishedAt: null,
        latest: false,
      })),
      sources: removal.sources.map((source) => ({ ...source, latest: null })),
    });
    const asked = plain((await orglens(dir, ['snapshots', 'delete', '1'])).stdout);
    expect(asked.slice(3, 7)).toEqual([
      '#1  one  git  running  not yet  working tree',
      '',
      'Snapshot #1 has not ended, and "orglens snapshot one" would still continue it.',
      '1 snapshot of "one" stays, and none that a command reads.',
    ]);
  });
});

describe('orglens snapshots compact', () => {
  it('makes the file smaller without deleting a snapshot, and says what became of it', async () => {
    const dir = dirs.next();
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n');
    expect(await orglens(dir, ['snapshots', 'compact'])).toEqual({
      code: 0,
      stdout: 'The workspace has no database yet.\n',
      stderr: '',
    });
    const full = await workspaceWith('one', 'one');
    await orglens(full, ['snapshots', 'compact']);
    const again = await orglens(full, ['snapshots', 'compact']);
    expect(again.code).toBe(0);
    expect(plain(again.stdout)).toEqual(['The database file has SIZE, as before.', '']);
    expect(plain(again.stderr)).toEqual(['Making the database file smaller, which has SIZE now.', '']);
    const json = await orglensJson(full, ['snapshots', 'compact']);
    const { sizeBefore, sizeAfter } = json.data as Engine.DatabaseSize;
    expect(json).toMatchObject({ code: 0, command: 'snapshots compact' });
    expect(sizeAfter).toBe(sizeBefore);
    expect(await numbers(full)).toEqual([1, 2]);
  });
});
