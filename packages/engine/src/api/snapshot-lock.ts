/**
 * The lock a snapshot of an org holds on its source while it runs (decision record 0032).
 *
 * The lock is a file with the id of the process that holds it. Looking at the file and writing it happen inside a
 * write transaction of the database, which only one process can be in, so two processes that find the lock of a
 * dead process cannot both take it. Each step on the file is tried again for a third of a second where Windows
 * refuses it, as a step on the lock of the configuration is (`config-lock.ts`): Windows can refuse to read or write
 * a file that the process in front of this one is removing at that moment (issue 49).
 */
import { readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { EngineError } from '../core/errors.ts';
import { systemCode } from '../sources/tree.ts';
import type { Store } from '../store/open.ts';
import { pause, whileBusyOnWindows, type BusySystem } from './atomic-write.ts';

/** What the lock takes from the system. A test puts its own in. */
export interface SnapshotLockSystem extends BusySystem {
  readonly read: (file: string) => string;
  readonly write: (file: string, text: string) => void;
  readonly remove: (file: string) => void;
}

const SYSTEM: SnapshotLockSystem = {
  platform: process.platform,
  pause,
  read: (file) => readFileSync(file, 'utf8'),
  write: (file, text) => {
    writeFileSync(file, text);
  },
  remove: (file) => {
    rmSync(file, { force: true });
  },
};

/** The locks this process holds. A second snapshot of a source in the same process is refused like one of another process. */
const heldHere = new Set<string>();

function alreadyRunning(source: string, file: string): EngineError {
  return new EngineError('SNAPSHOT_RUNNING', `Another process is taking a snapshot of the source "${source}".`, {
    hint: `Wait for it to end. If no other OrgLens command is running, delete ${file}.`,
    details: { source },
  });
}

/** True if a process with this id exists on this machine. */
function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // The process exists and belongs to another user.
    return systemCode(error) === 'EPERM';
  }
}

/**
 * Takes the lock of a source, and gives back the function that gives it back. A file left by a process that no
 * longer exists is taken over.
 */
export function holdLock(
  store: Pick<Store, 'write'>,
  file: string,
  source: string,
  system: SnapshotLockSystem = SYSTEM,
): () => void {
  // One workspace can be reached by two paths, through a link. The lock is one.
  const id = join(realpathSync(dirname(file)), basename(file));
  if (heldHere.has(id)) throw alreadyRunning(source, file);
  const read = (): string => whileBusyOnWindows(() => system.read(file), system).trim();
  store.write(() => {
    let holder: string | null = null;
    try {
      holder = read();
    } catch (error) {
      if (systemCode(error) !== 'ENOENT') throw error;
    }
    if (holder !== null && /^[1-9][0-9]*$/.test(holder) && Number(holder) !== process.pid && isAlive(Number(holder))) {
      throw alreadyRunning(source, file);
    }
    whileBusyOnWindows(() => {
      system.write(file, `${String(process.pid)}\n`);
    }, system);
  });
  heldHere.add(id);
  return () => {
    heldHere.delete(id);
    // Only the lock of this process is removed. If the file was deleted by hand and another process has taken
    // the lock since, the file is the lock of that process.
    let holder: string | null = null;
    try {
      holder = read();
    } catch {
      // The file is gone, or cannot be read: there is nothing of this process to remove.
    }
    if (holder === String(process.pid)) {
      try {
        whileBusyOnWindows(() => {
          system.remove(file);
        }, system);
      } catch {
        // A lock that stays holds the id of this process, which ends: the next snapshot takes it over.
      }
    }
  };
}
