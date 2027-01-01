/**
 * The lock a snapshot of an org holds on its source while it runs (decision record 0032). A command that deletes
 * snapshots holds the lock of every org and sandbox, so that none is read meanwhile (decision record 0250).
 *
 * The lock is a file with the id of the process that holds it. Looking at the file and writing it happen inside a
 * write transaction of the database, which only one process can be in, so two processes that find the lock of a
 * dead process cannot both take it. Each step on the file is tried again for a third of a second where Windows
 * refuses it, as a step on the lock of the configuration is (`config-lock.ts`): Windows can refuse to read or write
 * a file that the process in front of this one is removing at that moment (issue 49). Such refusals, and a lock that
 * could not be given back, are told to the caller, which writes them to the log of the workspace.
 */
import { readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { EngineError } from '../core/errors.ts';
import { systemCode } from '../sources/tree.ts';
import type { Store } from '../store/open.ts';
import { pause, whileBusyOnWindows, type BusySystem } from './atomic-write.ts';
import type { LockRefusals } from './config-lock.ts';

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
  return new EngineError(
    'SNAPSHOT_RUNNING',
    `Another process is taking a snapshot of the source "${source}", or is deleting snapshots.`,
    {
      hint: `Wait for it to end. If no other OrgLens command is running, delete ${file}.`,
      details: { source },
    },
  );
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
 * Refuses to bring the database up to date while a process other than this one, which is alive, holds one of these
 * locks (decision record 0262). Such a process takes a snapshot of an org or deletes snapshots, keeps the database
 * open for as long as that takes, and can be of the older version of OrgLens that wrote the database: it would go on
 * writing into a database of another form. No lock is taken here.
 */
export function refuseMigrationWhileHeld(
  locks: readonly { readonly source: string; readonly file: string }[],
  system: SnapshotLockSystem = SYSTEM,
): void {
  for (const { source, file } of locks) {
    let holder: string | undefined;
    let cause: unknown;
    try {
      holder = whileBusyOnWindows(() => system.read(file), system).trim();
    } catch (error) {
      // The lock was given back in between.
      if (systemCode(error) === 'ENOENT') continue;
      // A lock that cannot be read, such as one of another user, can be held.
      cause = error;
    }
    if (
      holder === undefined ||
      (/^[1-9][0-9]*$/.test(holder) && Number(holder) !== process.pid && isAlive(Number(holder)))
    ) {
      throw new EngineError(
        'SNAPSHOT_RUNNING',
        `Another process is taking a snapshot of the source "${source}", or is deleting snapshots, so the workspace database, which an older version of OrgLens wrote, cannot be brought up to date now.`,
        {
          hint: `Wait for it to end. If no other OrgLens command is running, delete ${file}.`,
          details: { source },
          cause,
        },
      );
    }
  }
}

/** What the lock tells its caller, which writes it to the log of the workspace. */
export interface SnapshotLockOptions {
  /**
   * Called once the lock is taken, or refused, and once it is given back, if Windows refused a step on its file and
   * the step was tried again, whether the tries ended well or not.
   */
  readonly refused?: ((refusals: LockRefusals) => void) | undefined;
  /**
   * Called with the code of the error where the lock could not be given back: the file stays, with the id of this
   * process, and a snapshot of the source is refused while a process of that id runs.
   */
  readonly left?: ((code: string) => void) | undefined;
}

/**
 * Takes the lock of a source, and gives back the function that gives it back. A file left by a process that no
 * longer exists is taken over.
 */
export function holdLock(
  store: Pick<Store, 'write'>,
  file: string,
  source: string,
  options: SnapshotLockOptions = {},
  system: SnapshotLockSystem = SYSTEM,
): () => void {
  // One workspace can be reached by two paths, through a link. The lock is one.
  const id = join(realpathSync(dirname(file)), basename(file));
  if (heldHere.has(id)) throw alreadyRunning(source, file);
  /** Runs steps on the file, and tells the refusals of Windows once they are done. */
  const busy = <T>(steps: (on: BusySystem) => T): T => {
    const codes: string[] = [];
    try {
      return steps({ ...system, refused: (code) => codes.push(code) });
    } finally {
      if (codes.length > 0) options.refused?.({ refusals: codes.length, codes: [...new Set(codes)].sort() });
    }
  };
  /** The id the file holds, or `null` where there is no file. */
  const holderOf = (): string | null => {
    try {
      return system.read(file).trim();
    } catch (error) {
      if (systemCode(error) === 'ENOENT') return null;
      throw error;
    }
  };
  /** Refuses a lock that another process holds which is alive. */
  const checkFree = (on: BusySystem): void => {
    const holder = whileBusyOnWindows(holderOf, on);
    if (holder !== null && /^[1-9][0-9]*$/.test(holder) && Number(holder) !== process.pid && isAlive(Number(holder))) {
      throw alreadyRunning(source, file);
    }
  };
  busy((on) => {
    // A process that deletes snapshots holds the lock and writes for a long time. Who comes second is told so at once,
    // and does not wait for the database first.
    checkFree(on);
    store.write(() => {
      checkFree(on);
      whileBusyOnWindows(() => {
        system.write(file, `${String(process.pid)}\n`);
      }, on);
    });
  });
  heldHere.add(id);
  return () => {
    heldHere.delete(id);
    try {
      busy((on) => {
        // Only the lock of this process is removed, and the file is read again before each try. If the file was
        // deleted by hand and another process has taken the lock since, the file is the lock of that process.
        whileBusyOnWindows(() => {
          if (holderOf() === String(process.pid)) system.remove(file);
        }, on);
      });
    } catch (error) {
      // A lock that stays holds the id of this process, which ends: the next snapshot takes it over.
      options.left?.(systemCode(error) ?? 'UNKNOWN');
    }
  };
}
