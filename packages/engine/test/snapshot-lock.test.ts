import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BUSY_PAUSES_MS } from '../src/api/atomic-write.ts';
import type { LockRefusals } from '../src/api/config-lock.ts';
import { holdLock, type SnapshotLockOptions, type SnapshotLockSystem } from '../src/api/snapshot-lock.ts';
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
