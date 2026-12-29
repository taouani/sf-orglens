/**
 * Deletes snapshots, and makes the file of the workspace database smaller (decision record 0250).
 *
 * A snapshot goes only where somebody names it, or asks to keep the last ones of each source: nothing deletes one by
 * itself. The snapshots and what no other uses go in one transaction. Only then is the database built anew without
 * its free pages, which is what makes the file smaller. That step can fail for want of space or because another command
 * reads, and the delete stays all the same: the report says why the file kept its size.
 */
import { accessSync, constants, statfsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import { EngineError, isEngineError, type JsonValue } from '../core/errors.ts';
import type { Store } from '../store/open.ts';
import { orgSources, removeSnapshots, removeUnused, usedBytes } from '../store/removal.ts';
import { snapshotList, type ListedSnapshot } from './snapshot.ts';

/** Which snapshots are deleted: those with the given numbers, or all but the last ones of each source. */
export type SnapshotRemovalQuery = (
  | {
      /** The numbers of the snapshots. One that the database does not hold is refused, and nothing is deleted. */
      readonly snapshots: readonly number[];
    }
  | {
      /**
       * How many snapshots of each source stay, from 1: the last ones that ended complete or partial. The others are
       * deleted, and with them every one that was given up. One that has not ended stays.
       */
      readonly keep: number;
      /** Only the snapshots of the source with this name. By default those of every source the database holds. */
      readonly source?: string | undefined;
    }
) & {
  /** True to delete nothing, and to get the report of what would be deleted. */
  readonly dryRun?: boolean | undefined;
  readonly onProgress?: ((event: RemovalProgress) => void) | undefined;
};

/** What a delete is doing. It can take minutes on a database of several gigabytes, and nothing is told in between. */
export type RemovalProgress =
  | { readonly step: 'deleting'; readonly snapshots: number }
  /** The file is made smaller. `sizeBytes` is what it has before. */
  | { readonly step: 'compacting'; readonly sizeBytes: number };

/** What becomes of a source of which snapshots are deleted. */
export interface SourceAfterRemoval {
  readonly source: string;
  /** False where `orglens.toml` no longer declares the source. */
  readonly declared: boolean;
  /** How many snapshots of the source stay, also one that has not ended. */
  readonly left: number;
  /** The latest that ended complete or partial of those that stay, which a command reads, or `null`. */
  readonly latest: number | null;
}

/** The size of the workspace database on the disk: its file with the write-ahead log beside it. */
export interface DatabaseSize {
  readonly sizeBefore: number;
  readonly sizeAfter: number;
}

/** An engine error as a report holds it. */
export interface RemovalProblem {
  readonly code: string;
  readonly message: string;
  readonly hint: string | null;
  readonly details: Readonly<Record<string, JsonValue>>;
}

export interface SnapshotRemoval {
  /** False where nothing was deleted: with `dryRun`, or where there was nothing to delete. */
  readonly deleted: boolean;
  /** The snapshots that were deleted, or with `dryRun` those that would be, as they were, by their numbers. */
  readonly snapshots: readonly ListedSnapshot[];
  /** The sources they are of, by name, with what is left of each afterwards. */
  readonly sources: readonly SourceAfterRemoval[];
  readonly database: DatabaseSize & {
    /**
     * Why the file was not made smaller although snapshots were deleted, or `null`. `compact` makes it smaller later.
     * `sizeAfter` can be more than `sizeBefore` then, where another command began to read in the middle of it.
     */
    readonly problem: RemovalProblem | null;
  };
}

/** What making the database smaller asks of the system. A test puts its own in. */
export interface DiskSystem {
  /** The bytes this user can still write on the disk a folder is on. */
  readonly free: (folder: string) => number;
  /** What tells one disk from another. */
  readonly disk: (folder: string) => number | bigint;
  /** The folder SQLite writes its temporary files into. */
  readonly temporary: () => string;
}

const isFolder = (path: string): boolean => {
  try {
    accessSync(path, constants.W_OK | constants.X_OK);
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

export const DISK: DiskSystem = {
  free: (folder) => {
    const { bavail, bsize } = statfsSync(folder);
    return bavail * bsize;
  },
  disk: (folder) => statSync(folder).dev,
  // As SQLite chooses it. On Windows it asks the system, as Node.js does.
  temporary: () =>
    process.platform === 'win32'
      ? tmpdir()
      : ([process.env['SQLITE_TMPDIR'], process.env['TMPDIR'], '/var/tmp', '/usr/tmp', '/tmp'].find(
          (folder) => folder !== undefined && folder !== '' && isFolder(folder),
        ) ?? tmpdir()),
};

const mebibytes = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(0)} MiB`;

/** The size of the database file and of the log beside it. */
export function sizeOnDisk(file: string): number {
  const size = (path: string): number => statSync(path, { throwIfNoEntry: false })?.size ?? 0;
  return size(file) + size(`${file}-wal`);
}

/**
 * Refuses to build the database anew where a disk cannot hold what that takes: a copy in the temporary folder of SQLite
 * and one beside the database. A disk that does not say what is free is not checked, and SQLite says it is full.
 */
function checkSpace(store: Store, system: DiskSystem): void {
  const beside = dirname(store.path);
  // The log holds a little more than the pages: a head for each of them.
  const copy = Math.ceil(usedBytes(store) * 1.01);
  let short: { folder: string; needed: number; free: number } | undefined;
  try {
    const temporary = system.temporary();
    const needs =
      system.disk(beside) === system.disk(temporary)
        ? [{ folder: beside, needed: 2 * copy }]
        : [
            { folder: beside, needed: copy },
            { folder: temporary, needed: copy },
          ];
    short = needs
      .map(({ folder, needed }) => ({ folder, needed, free: system.free(folder) }))
      .find(({ needed, free }) => free < needed);
  } catch {
    return;
  }
  if (short === undefined) return;
  throw new EngineError(
    'STORE_NO_SPACE',
    `Making the database file smaller needs ${mebibytes(short.needed)} of free space for a while on the disk of ${short.folder}, and ${mebibytes(short.free)} are free.`,
    {
      hint: 'Free some space on that disk, then run: orglens snapshots compact',
      details: { path: store.path, ...short },
    },
  );
}

/** What to do where the file could not be made smaller: free what stood in the way, and make it smaller then. */
const COMPACT_LATER: Readonly<Record<string, string>> = {
  STORE_BUSY: 'When no other command uses the workspace, run: orglens snapshots compact',
  STORE_NO_SPACE:
    'Free some space on the disk of the workspace and on that of the folder for temporary files, then run: orglens snapshots compact',
};

/** Makes the file of the database smaller. It is called outside a write, under the locks of every org. */
function compactStore(store: Store, system: DiskSystem, onProgress?: (event: RemovalProgress) => void): void {
  // What was deleted stands in the log until now, and the log takes space of its own.
  store.checkpoint();
  checkSpace(store, system);
  onProgress?.({ step: 'compacting', sizeBytes: sizeOnDisk(store.path) });
  try {
    store.compact();
  } catch (error) {
    // What a full disk left of the copy in the log is no part of the database, and goes with this.
    if (isEngineError(error)) store.checkpoint();
    const hint = isEngineError(error) ? COMPACT_LATER[error.code] : undefined;
    if (!isEngineError(error) || hint === undefined) throw error;
    throw new EngineError(error.code, error.message, {
      hint,
      ...(error.details === undefined ? {} : { details: error.details }),
      cause: error,
    });
  }
}

/** The error for numbers of which the database holds no snapshot. */
export function unknownSnapshots(numbers: readonly number[]): EngineError {
  const named = numbers.map((number) => `#${String(number)}`).join(', ');
  return new EngineError(
    'SNAPSHOT_NOT_FOUND',
    `There is no snapshot ${named} in this workspace. Nothing was deleted.`,
    {
      hint: 'Every snapshot is listed by: orglens snapshots list',
      details: { source: null, snapshot: numbers[0] ?? null, snapshots: [...numbers] },
    },
  );
}

/** The snapshots a delete is about, by their numbers. */
function chosen(all: readonly ListedSnapshot[], query: SnapshotRemovalQuery): ListedSnapshot[] {
  if ('snapshots' in query) {
    const numbers = new Set(query.snapshots);
    const known = new Set(all.map(({ id }) => id));
    const unknown = [...numbers].filter((number) => !known.has(number));
    if (unknown.length > 0) throw unknownSnapshots(unknown);
    return all.filter(({ id }) => numbers.has(id));
  }
  const { keep, source } = query;
  if (!Number.isSafeInteger(keep) || keep < 1) {
    throw new EngineError('INTERNAL', 'The number of snapshots to keep is a whole number from 1.');
  }
  const kept = new Set<number>();
  const seen = new Map<string, number>();
  for (const { id, source: name, status } of [...all].reverse()) {
    if (status === 'running') {
      kept.add(id);
    } else if (status !== 'failed' && (seen.get(name) ?? 0) < keep) {
      seen.set(name, (seen.get(name) ?? 0) + 1);
      kept.add(id);
    }
  }
  return all.filter((one) => !kept.has(one.id) && (source === undefined || one.source === source));
}

/** Refuses to delete a snapshot that one which has not ended refreshes, and which stays. */
function checkNotRefreshed(all: readonly ListedSnapshot[], doomed: ReadonlySet<number>): void {
  for (const { id, source, status, refreshedFrom } of all) {
    if (status !== 'running' || doomed.has(id) || refreshedFrom === null || !doomed.has(refreshedFrom)) continue;
    throw new EngineError(
      'SNAPSHOT_IN_USE',
      `Snapshot #${String(refreshedFrom)} cannot be deleted: #${String(id)} of "${source}", which has not ended, refreshes it. Nothing was deleted.`,
      {
        hint: `Let #${String(id)} end first with: orglens snapshot ${source}. Or delete both.`,
        details: { snapshot: refreshedFrom, source, refreshedBy: id },
      },
    );
  }
}

/** What a delete is about, and what it leaves of each source. */
function planOf(
  store: Store,
  declared: ReadonlySet<string>,
  query: SnapshotRemovalQuery,
): Pick<SnapshotRemoval, 'snapshots' | 'sources'> {
  const all = snapshotList(store, declared).snapshots;
  const snapshots = chosen(all, query);
  const doomed = new Set(snapshots.map(({ id }) => id));
  checkNotRefreshed(all, doomed);
  const names = [...new Set(snapshots.map(({ source }) => source))].sort();
  const sources = names.map((source) => {
    const left = all.filter((one) => one.source === source && !doomed.has(one.id));
    const ended = left.filter(({ status }) => status === 'complete' || status === 'partial');
    return { source, declared: declared.has(source), left: left.length, latest: ended.at(-1)?.id ?? null };
  });
  return { snapshots, sources };
}

/** What a delete would do. Reads only. */
export function plannedRemoval(
  store: Store,
  declared: ReadonlySet<string>,
  query: SnapshotRemovalQuery,
): SnapshotRemoval {
  const size = sizeOnDisk(store.path);
  return {
    deleted: false,
    ...planOf(store, declared, query),
    database: { sizeBefore: size, sizeAfter: size, problem: null },
  };
}

/**
 * Runs work on the whole database while no org is read. A snapshot of an org writes for minutes, in many steps, and one
 * of them would find the database taken. `hold` takes the lock of a source, and gives back what gives it back.
 */
function whileNoOrgIsRead<T>(
  store: Store,
  declaredOrgs: readonly string[],
  hold: (source: string) => () => void,
  work: () => T,
): T {
  const release: (() => void)[] = [];
  try {
    for (const source of [...new Set([...declaredOrgs, ...orgSources(store)])].sort()) release.push(hold(source));
    return work();
  } finally {
    for (const give of release) give();
  }
}

/** What a change of the whole database is given besides the store. */
export interface RemovalOptions {
  /** The names of the sources `orglens.toml` declares, and those of them that are an org or a sandbox. */
  readonly declared: ReadonlySet<string>;
  readonly declaredOrgs: readonly string[];
  /** Takes the lock of a source, and gives back what gives it back. */
  readonly hold: (source: string) => () => void;
  /** Removes what an interrupted snapshot of a source left on the disk beside the database. */
  readonly clean: (source: string) => void;
  readonly system?: DiskSystem | undefined;
}

/** Writes in one transaction. Where the database cannot be written, the error says that nothing was deleted. */
function writeOrNothing<T>(store: Store, work: () => T): T {
  try {
    return store.write(work);
  } catch (error) {
    if (!isEngineError(error) || !error.code.startsWith('STORE_')) throw error;
    const { code, message, hint, details } = error;
    throw new EngineError(code, `${message} Nothing was deleted.`, {
      ...(hint === undefined ? {} : { hint }),
      ...(details === undefined ? {} : { details }),
      cause: error,
    });
  }
}

/** Deletes snapshots, and then makes the file of the database smaller. */
export function removeOf(store: Store, query: SnapshotRemovalQuery, options: RemovalOptions): SnapshotRemoval {
  return whileNoOrgIsRead(store, options.declaredOrgs, options.hold, () => {
    const sizeBefore = sizeOnDisk(store.path);
    const plan = writeOrNothing(store, () => {
      const found = planOf(store, options.declared, query);
      if (found.snapshots.length > 0) {
        query.onProgress?.({ step: 'deleting', snapshots: found.snapshots.length });
        removeSnapshots(
          store,
          found.snapshots.map(({ id }) => id),
        );
      }
      return found;
    });
    for (const { source, status } of plan.snapshots) if (status === 'running') options.clean(source);
    if (plan.snapshots.length === 0) {
      return { deleted: false, ...plan, database: { sizeBefore, sizeAfter: sizeBefore, problem: null } };
    }
    let problem: RemovalProblem | null = null;
    try {
      compactStore(store, options.system ?? DISK, query.onProgress);
    } catch (error) {
      // The snapshots are gone. What is left to say is why the file is as large as before.
      if (!isEngineError(error)) throw error;
      const { code, message, hint, details } = error;
      problem = { code, message, hint: hint ?? null, details: details ?? {} };
    }
    return { deleted: true, ...plan, database: { sizeBefore, sizeAfter: sizeOnDisk(store.path), problem } };
  });
}

/** Deletes what no snapshot uses, and makes the file of the database smaller. */
export function compactOf(
  store: Store,
  options: Omit<RemovalOptions, 'declared' | 'clean'>,
  onProgress?: (event: RemovalProgress) => void,
): DatabaseSize {
  return whileNoOrgIsRead(store, options.declaredOrgs, options.hold, () => {
    const sizeBefore = sizeOnDisk(store.path);
    store.write(() => {
      removeUnused(store);
    });
    compactStore(store, options.system ?? DISK, onProgress);
    return { sizeBefore, sizeAfter: sizeOnDisk(store.path) };
  });
}
