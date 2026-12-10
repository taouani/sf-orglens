import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BUSY_PAUSES_MS } from '../src/api/atomic-write.ts';
import { holdLock, type SnapshotLockSystem } from '../src/api/snapshot-lock.ts';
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
): { system: SnapshotLockSystem; pauses: number[] } {
  const pauses: number[] = [];
  const left: Record<Step, number> = { read: 0, write: 0, remove: 0, ...times };
  const refuse = (step: Step, file: string): void => {
    if (left[step] === 0) return;
    left[step] -= 1;
    throw Object.assign(new Error(`${code}: operation not permitted, ${step} '${file}'`), { code });
  };
  return {
    pauses,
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

const [first, second] = BUSY_PAUSES_MS as [number, number];

describe('the lock of a snapshot (issue 49)', () => {
  it('is taken and given back on Windows although Windows refuses each step on it at first', () => {
    const lock = join(dirs.next(), 'prod.lock');
    const { system, pauses } = refusing('win32', 'EPERM', { read: 2, write: 1, remove: 2 });
    const release = holdLock(store, lock, 'prod', system);
    expect(readFileSync(lock, 'utf8')).toBe(`${String(process.pid)}\n`);
    // The read of the file that is not there was refused twice, and the write once.
    expect(pauses).toEqual([first, second, first]);

    release();
    expect(existsSync(lock)).toBe(false);
    expect(pauses).toEqual([first, second, first, first, second]);
  });

  it('passes a refusal on at once on another system', () => {
    const lock = join(dirs.next(), 'prod.lock');
    const { system, pauses } = refusing('linux', 'EPERM', { read: 1 });
    expect(() => holdLock(store, lock, 'prod', system)).toThrow(/^EPERM/u);
    expect(existsSync(lock)).toBe(false);
    expect(pauses).toEqual([]);
    // The refusal left no lock of this process behind.
    holdLock(store, lock, 'prod', system)();
    expect(existsSync(lock)).toBe(false);
  });

  it('stays where Windows refuses its removal for a third of a second, and is taken again by this process', () => {
    const lock = join(dirs.next(), 'prod.lock');
    const { system, pauses } = refusing('win32', 'EBUSY', { remove: BUSY_PAUSES_MS.length + 1 });
    holdLock(store, lock, 'prod', system)();
    expect(pauses).toEqual(BUSY_PAUSES_MS);
    expect(readFileSync(lock, 'utf8')).toBe(`${String(process.pid)}\n`);
    // The lock holds the id of this process, which another process waits for until this one ends.
    holdLock(store, lock, 'prod', system)();
    expect(existsSync(lock)).toBe(false);
  });
});
