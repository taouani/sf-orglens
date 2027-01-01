import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BUSY_PAUSES_MS } from '../src/api/atomic-write.ts';
import type { LockRefusals } from '../src/api/config-lock.ts';
import { snapshotLockFiles, workspacePaths } from '../src/api/layout.ts';
import {
  holdLock,
  refuseMigrationWhileHeld,
  type SnapshotLockOptions,
  type SnapshotLockSystem,
} from '../src/api/snapshot-lock.ts';
import { tempDirs } from './helpers/store.ts';

const dirs = tempDirs();
afterEach(dirs.cleanUp);

/** A store whose transaction only runs the work: one process plays here. */
const store = { write: <T>(work: () => T): T => work() };

type Step = 'read' | 'write' | 'remove';

/** A system that refuses the steps on the lock file as often as `times` says, with `code`, as Windows can. */
function refusing(
  platform: string,
  code: string,
  times: Partial<Record<Step, number>>,
): { system: SnapshotLockSystem; pauses: number[]; more: (again: Partial<Record<Step, number>>) => void } {
  const pauses: number[] = [];
  const left: Record<Step, number> = { read: 0, write: 0, remove: 0, ...times };
  const refuse = (step: Step, file: string): void => {
    if (left[step] === 0) return;
    left[step] -= 1;
    throw Object.assign(new Error(`${code}: operation not permitted, ${step} '${file}'`), { code });
  };
  return {
    pauses,
    more: (again) => {
      for (const [step, count] of Object.entries(again) as [Step, number][]) left[step] += count;
    },
    system: {
      platform,
      pause: (milliseconds) => pauses.push(milliseconds),
      read: (file) => {
        refuse('read', file);
        return readFileSync(file, 'utf8');
      },
      write: (file, text) => {
        refuse('write', file);
        writeFileSync(file, text);
      },
      remove: (file) => {
        refuse('remove', file);
        rmSync(file, { force: true });
      },
    },
  };
}

const [first, second, third] = BUSY_PAUSES_MS as [number, number, number];

/** What the lock told its caller. */
function told(): { options: SnapshotLockOptions; refused: LockRefusals[]; left: string[] } {
  const refused: LockRefusals[] = [];
  const left: string[] = [];
  return {
    refused,
    left,
    options: {
      refused: (refusals) => refused.push(refusals),
      left: (code) => left.push(code),
    },
  };
}

describe('the lock of a snapshot (issue 49)', () => {
  it('is taken and given back on Windows although Windows refuses each step on it at first', () => {
    const lock = join(dirs.next(), 'prod.lock');
    const { system, pauses, more } = refusing('win32', 'EPERM', { read: 2, write: 1 });
    const { options, refused, left } = told();
    const release = holdLock(store, lock, 'prod', options, system);
    expect(readFileSync(lock, 'utf8')).toBe(`${String(process.pid)}\n`);
    // The read of the file that is not there was refused twice, and the write once.
    expect(pauses).toEqual([first, second, first]);
    expect(refused).toEqual([{ refusals: 3, codes: ['EPERM'] }]);

    more({ read: 1, remove: 2 });
    release();
    expect(existsSync(lock)).toBe(false);
    // The read before the removal was refused once, and the removal twice: the file is read again before each try.
    expect(pauses).toEqual([first, second, first, first, second, third]);
    expect(refused).toEqual([
      { refusals: 3, codes: ['EPERM'] },
      { refusals: 3, codes: ['EPERM'] },
    ]);
    expect(left).toEqual([]);
  });

  it('is refused at once where another process holds it, without waiting for the database that process writes', () => {
    const file = join(dirs.next(), 'snapshot-prod.lock');
    writeFileSync(file, `${String(process.ppid)}\n`);
    let writes = 0;
    const busy = {
      write: <T>(work: () => T): T => {
        writes += 1;
        return work();
      },
    };
    expect(() => holdLock(busy, file, 'prod')).toThrow('or is deleting snapshots.');
    expect(writes).toBe(0);
  });

  it('passes a refusal on at once on another system', () => {
    const lock = join(dirs.next(), 'prod.lock');
    const { system, pauses } = refusing('linux', 'EPERM', { read: 1 });
    const { options, refused } = told();
    expect(() => holdLock(store, lock, 'prod', options, system)).toThrow(/^EPERM/u);
    expect(existsSync(lock)).toBe(false);
    expect(pauses).toEqual([]);
    expect(refused).toEqual([]);
    // The refusal left no lock of this process behind.
    holdLock(store, lock, 'prod', options, system)();
    expect(existsSync(lock)).toBe(false);
  });

  it('stays where Windows refuses its removal for a third of a second, and says so', () => {
    const lock = join(dirs.next(), 'prod.lock');
    const { system, pauses } = refusing('win32', 'EBUSY', { remove: BUSY_PAUSES_MS.length + 1 });
    const { options, refused, left } = told();
    holdLock(store, lock, 'prod', options, system)();
    expect(pauses).toEqual(BUSY_PAUSES_MS);
    expect(readFileSync(lock, 'utf8')).toBe(`${String(process.pid)}\n`);
    expect(refused).toEqual([{ refusals: BUSY_PAUSES_MS.length, codes: ['EBUSY'] }]);
    expect(left).toEqual(['EBUSY']);
    // The lock holds the id of this process, so this process takes it again.
    holdLock(store, lock, 'prod', options, system)();
    expect(existsSync(lock)).toBe(false);
  });

  it('is not removed where another process took it while Windows refused the removal', () => {
    const lock = join(dirs.next(), 'prod.lock');
    const other = String(process.pid + 1);
    const { system: refusingSystem, pauses } = refusing('win32', 'EPERM', { remove: 1 });
    // The file is deleted by hand and another process takes the lock during the pause after the refusal.
    const system: SnapshotLockSystem = {
      ...refusingSystem,
      pause: (milliseconds) => {
        refusingSystem.pause(milliseconds);
        writeFileSync(lock, `${other}\n`);
      },
    };
    const { options, left } = told();
    holdLock(store, lock, 'prod', options, system)();
    expect(pauses).toEqual([first]);
    expect(readFileSync(lock, 'utf8')).toBe(`${other}\n`);
    expect(left).toEqual([]);
  });
});

describe('a migration of the database while a snapshot of an org is taken (decision record 0262)', () => {
  /** A workspace folder with these files in its data folder. */
  const workspace = (files: Readonly<Record<string, string>>): ReturnType<typeof workspacePaths> => {
    const paths = workspacePaths(dirs.next());
    mkdirSync(paths.dataDir);
    for (const [name, text] of Object.entries(files)) writeFileSync(join(paths.dataDir, name), text);
    return paths;
  };

  it('finds the locks of a workspace by their files, and none where it has no data folder yet', () => {
    const paths = workspace({
      'snapshot-uat.lock': '1\n',
      'snapshot-prod.lock': '1\n',
      'config.lock': '',
      'orglens.db': '',
    });
    expect(snapshotLockFiles(paths)).toEqual([
      { source: 'prod', file: paths.snapshotLockFile('prod') },
      { source: 'uat', file: paths.snapshotLockFile('uat') },
    ]);
    expect(snapshotLockFiles(workspacePaths(join(dirs.next(), 'nothing-here')))).toEqual([]);
  });

  it('is refused where another process that is alive holds a lock, and names the source and the file', () => {
    const paths = workspace({ 'snapshot-prod.lock': '999999999\n', 'snapshot-uat.lock': `${String(process.ppid)}\n` });
    let thrown: unknown;
    try {
      refuseMigrationWhileHeld(snapshotLockFiles(paths));
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      code: 'SNAPSHOT_RUNNING',
      message:
        'Another process is taking a snapshot of the source "uat", or is deleting snapshots, so the workspace database, which an older version of OrgLens wrote, cannot be brought up to date now.',
      hint: `Wait for it to end. If no other OrgLens command is running, delete ${paths.snapshotLockFile('uat')}.`,
      details: { source: 'uat' },
    });
    // Nothing was taken or removed.
    expect(readFileSync(paths.snapshotLockFile('uat'), 'utf8')).toBe(`${String(process.ppid)}\n`);
    expect(existsSync(paths.snapshotLockFile('prod'))).toBe(true);
  });

  it('is made where a lock is of a process that is gone, of this process, or holds no id of a process', () => {
    const paths = workspace({
      'snapshot-gone.lock': '999999999\n',
      'snapshot-here.lock': `${String(process.pid)}\n`,
      'snapshot-odd.lock': 'not a number\n',
    });
    expect(() => {
      refuseMigrationWhileHeld(snapshotLockFiles(paths));
    }).not.toThrow();
    expect(() => {
      refuseMigrationWhileHeld([]);
    }).not.toThrow();
  });

  it('takes a lock that was given back in between for none, and reads one again that Windows refuses at first', () => {
    const paths = workspace({ 'snapshot-prod.lock': `${String(process.ppid)}\n` });
    const locks = snapshotLockFiles(paths);
    const { system, pauses } = refusing('win32', 'EPERM', { read: 2 });
    expect(() => {
      refuseMigrationWhileHeld(locks, system);
    }).toThrow('cannot be brought up to date now.');
    expect(pauses).toEqual([first, second]);
    rmSync(paths.snapshotLockFile('prod'));
    expect(() => {
      refuseMigrationWhileHeld(locks, system);
    }).not.toThrow();
    // A lock that cannot be read, such as one of another user, is not taken for a free one.
    writeFileSync(paths.snapshotLockFile('prod'), '999999999\n');
    expect(() => {
      refuseMigrationWhileHeld(locks, refusing('linux', 'EACCES', { read: 1 }).system);
    }).toThrow('cannot be brought up to date now.');
    expect(() => {
      refuseMigrationWhileHeld(locks, refusing('linux', 'EACCES', {}).system);
    }).not.toThrow();
  });
});
