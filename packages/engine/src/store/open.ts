/**
 * Opening the workspace database.
 *
 * The order of the steps matters:
 *
 * 1. Look at a file that exists through a connection that cannot write, and
 *    refuse a file that is not an OrgLens database or was written by a newer
 *    version. A connection that can write completes what a crashed program
 *    left behind, and that would change a file before it is identified.
 * 2. Open the connection the store works with, and check again: the file
 *    can have changed in between.
 * 3. Only then switch to write-ahead logging and run the migrations.
 *
 * Opening a database that is already current changes nothing in it. A
 * read-only open of a database that still needs a migration migrates it
 * first, through a connection of its own that writes, and reads only then
 * (decision record 0262). It refuses such a database only where the file
 * cannot be written, or where it was asked to leave the database as it is.
 * SQLite itself may create the `-wal` and `-shm` files next to a database,
 * also for a connection that only reads.
 *
 * Whatever a connection throws leaves the store as an `EngineError` with a
 * `STORE_` code.
 */
import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { EngineError } from '../core/errors.ts';
import type { SqlDatabase, SqlDriver, SqlRow, SqlStatement, SqlValue } from './driver.ts';
import {
  APPLICATION_ID,
  busy,
  checkSchemaState,
  migrate,
  MIGRATIONS,
  readSchemaState,
  type Migration,
  type SchemaState,
} from './migrate.ts';
import { nodeSqliteDriver } from './node-sqlite.ts';

const DEFAULT_BUSY_TIMEOUT_MS = 5000;
/** The smallest SQLite database: one page of the smallest page size. */
const SMALLEST_DATABASE_BYTES = 512;
/**
 * The most that a connection keeps of the database in memory: 64 MiB, in KiB. SQLite takes the memory only as
 * it reads pages. Its own default is 2 MiB, with which writing the references of a large org is slower.
 */
const PAGE_CACHE_KIB = 64 * 1024;
/** How many prepared statements a store keeps. The statements of a bulk write are few and run very often. */
const STATEMENT_CACHE_SIZE = 64;

export interface OpenStoreOptions {
  /** The database file. It is created if it does not exist, unless `readOnly` is set. */
  readonly path: string;
  /** Default: the SQLite binding built into Node.js. */
  readonly driver?: SqlDriver;
  readonly readOnly?: boolean;
  /**
   * For a read-only open: leaves a database that an older version of OrgLens wrote as it is, and refuses it with
   * `STORE_OUTDATED`. Without it such a database is migrated before it is read.
   */
  readonly asItIs?: boolean;
  /**
   * Called before this open migrates a database that an older version of OrgLens wrote, with the schema version it
   * found and the one of this build. What it throws ends the open, and the database stays as it was. It is not called
   * for a database that is created.
   */
  readonly beforeMigration?: ((versions: { readonly from: number; readonly to: number }) => void) | undefined;
  /** How long to wait for a lock held by another process, in milliseconds. Default 5 seconds. */
  readonly busyTimeoutMs?: number;
  /** For tests. Default: the migrations of this build. */
  readonly migrations?: readonly Migration[];
}

export interface Store {
  readonly path: string;
  readonly driverName: string;
  /**
   * True where the store only reads. It then sees one state of the database, that of its opening, until it is closed,
   * whatever another process writes or deletes meanwhile.
   */
  readonly readOnly: boolean;
  readonly schemaVersion: number;
  /** The schema versions before and after the migrations this open applied. They are equal if it applied none. */
  readonly migrated: { readonly from: number; readonly to: number };
  /** Runs a statement that returns no rows. */
  run(sql: string, ...parameters: SqlValue[]): { changes: number; lastInsertRowid: number };
  /** The first row of a statement that returns rows. */
  get(sql: string, ...parameters: SqlValue[]): SqlRow | undefined;
  all(sql: string, ...parameters: SqlValue[]): SqlRow[];
  /**
   * Runs `work` in one write transaction. It takes the write lock at the
   * start, so two writers never interleave: the second one waits for the
   * busy timeout and then fails with `STORE_BUSY`. If `work` throws, nothing
   * it wrote is kept. `work` must not be asynchronous.
   */
  write<T>(work: () => T): T;
  /**
   * Moves the write-ahead log into the database file. Call it after a large
   * write has been committed. It does not wait: it returns false if another
   * connection kept a part of the log in use, or if the store is read-only.
   */
  checkpoint(): boolean;
  /**
   * Builds the database anew without its free pages, and makes its file smaller by them. Until it is done it takes
   * disk space twice: for a copy of what the database holds in the temporary folder of SQLite, and for another in the
   * write-ahead log beside the file. It fails with `STORE_BUSY`, and changes nothing, where another connection writes or
   * reads for longer than the busy timeout. Where one begins to read in the middle of it and does not end, it fails with
   * `STORE_BUSY` too, and the log keeps its copy until the next `compact` or a checkpoint moves it into the file.
   */
  compact(): void;
  close(): void;
}

function foreign(path: string, cause?: unknown): EngineError {
  return new EngineError('STORE_FOREIGN', 'This file is not an OrgLens workspace database.', {
    hint: 'Point OrgLens at a workspace folder of its own. It never changes a database it did not create.',
    details: { path },
    cause,
  });
}

const CANNOT_WRITE = 'The workspace database, or the folder it is in, cannot be written.';
const OLDER = 'The workspace database was written by an older version of OrgLens';
const WRITE_HINT =
  'Check that you may write to the folder of the database and to the files in it. SQLite creates files next to the database, also when it only reads.';

function reasonOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** Turns what a connection threw into the error the store reports. */
function storeError(driver: SqlDriver, path: string, message: string, cause: unknown): EngineError {
  if (cause instanceof EngineError) return cause;
  if (driver.isBusy(cause)) return busy(path, cause);
  if (driver.isNotADatabase(cause)) return foreign(path, cause);
  if (driver.isReadOnly(cause)) {
    return new EngineError('STORE_FAILED', CANNOT_WRITE, {
      hint: WRITE_HINT,
      details: { path, reason: reasonOf(cause) },
      cause,
    });
  }
  if (driver.isFull(cause)) {
    return new EngineError('STORE_NO_SPACE', 'A disk has no space left for what the workspace database has to write.', {
      hint: 'Free some space on the disk of the workspace and on the disk of the folder for temporary files, then try again.',
      details: { path, reason: reasonOf(cause) },
      cause,
    });
  }
  return new EngineError('STORE_FAILED', `${message} SQLite says: ${reasonOf(cause)}`, {
    details: { path, reason: reasonOf(cause) },
    cause,
  });
}

function timeoutOf(value: number | undefined): number {
  if (value === undefined) return DEFAULT_BUSY_TIMEOUT_MS;
  if (!Number.isFinite(value) || value < 0) {
    throw new EngineError('INTERNAL', `A busy timeout of ${String(value)} milliseconds was asked for.`);
  }
  return Math.trunc(value);
}

/** How long an open that was told "busy" at once waits before it tries again. */
const RETRY_PAUSE_MS = 15;

function pause(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

/** Opens the workspace database, and creates or migrates it unless `readOnly` is set. Every failure is an `EngineError`. */
export function openStore(options: OpenStoreOptions): Store {
  const busyTimeoutMs = timeoutOf(options.busyTimeoutMs);
  const deadline = Date.now() + busyTimeoutMs;
  const applied: Applied = { from: undefined };
  for (;;) {
    try {
      return openOnce(options, busyTimeoutMs, applied);
    } catch (error) {
      // SQLite waits for most locks, but in a few moments it says "busy" at once, for example while the last
      // other connection closes and tidies up. Opening is safe to repeat, so "busy" is reported only once the
      // timeout has really passed.
      if (!(error instanceof EngineError) || error.code !== 'STORE_BUSY' || Date.now() >= deadline) throw error;
      pause(RETRY_PAUSE_MS);
    }
  }
}

/** The version the first try found that migrated: a later try of the same open finds the database up to date. */
interface Applied {
  from: number | undefined;
}

function openOnce(options: OpenStoreOptions, busyTimeoutMs: number, applied: Applied): Store {
  const { path } = options;
  const driver = options.driver ?? nodeSqliteDriver;
  const readOnly = options.readOnly ?? false;
  const migrations = options.migrations ?? MIGRATIONS;
  const cannotOpen = 'The workspace database cannot be opened.';

  const connect = (withoutWriting: boolean): SqlDatabase => {
    try {
      return driver.open(path, { readOnly: withoutWriting, busyTimeoutMs });
    } catch (cause) {
      throw storeError(driver, path, cannotOpen, cause);
    }
  };
  /** Reads and checks the state of the file, and closes the connection if the file is refused. */
  const identify = (connection: SqlDatabase): SchemaState => {
    try {
      const state = readSchemaState(connection);
      checkSchemaState(state, migrations.length, path);
      return state;
    } catch (cause) {
      connection.close();
      throw storeError(driver, path, cannotOpen, cause);
    }
  };

  const exists = existsSync(path);
  if (readOnly && !exists) {
    throw new EngineError('STORE_NOT_FOUND', 'There is no workspace database here yet.', {
      hint: 'Take a snapshot first.',
      details: { path },
    });
  }
  if (exists) {
    const size = statSync(path).size;
    // SQLite takes a file shorter than a database page for an empty database, and would overwrite it.
    if (size > 0 && size < SMALLEST_DATABASE_BYTES) throw foreign(path);
    if (!readOnly) {
      try {
        accessSync(path, constants.W_OK);
      } catch (cause) {
        // SQLite would open such a file without the ability to write, and say so only at the first write.
        throw new EngineError('STORE_FAILED', CANNOT_WRITE, {
          hint: WRITE_HINT,
          details: { path, reason: reasonOf(cause) },
          cause,
        });
      }
      if (size > 0) {
        const look = connect(true);
        const found = identify(look);
        look.close();
        // A database that is created has no older form, and nothing else can be using it.
        if (found.version > 0 && found.version < migrations.length) {
          options.beforeMigration?.({ from: found.version, to: migrations.length });
        }
      }
    }
  }

  let database = connect(readOnly);
  let migrated: { from: number; to: number };
  let state = identify(database);
  if (readOnly && !(state.empty && state.version === 0) && state.version < migrations.length) {
    // The database is brought up to date before it is read. The connection that reads is closed meanwhile: it would
    // hold the log of the other one in use.
    database.close();
    const found = state.version;
    const outdated = (message: string, hint: string, reason?: string, cause?: unknown): EngineError =>
      new EngineError('STORE_OUTDATED', message, {
        hint,
        details: { path, found, current: migrations.length, ...(reason === undefined ? {} : { reason }) },
        cause,
      });
    if (options.asItIs === true) {
      throw outdated(`${OLDER}.`, 'The next command that reads or writes the workspace brings it up to date.');
    }
    const cannotUpdate = `${OLDER}, and it cannot be brought up to date: the database, or the folder it is in, cannot be written.`;
    let written: Store;
    try {
      written = openOnce({ ...options, readOnly: false }, busyTimeoutMs, applied);
    } catch (cause) {
      // Why a command that only reads has to write is said with the refusal.
      if (cause instanceof EngineError && cause.code === 'STORE_FAILED' && cause.message === CANNOT_WRITE) {
        const reason = cause.details?.['reason'];
        throw outdated(cannotUpdate, WRITE_HINT, typeof reason === 'string' ? reason : undefined, cause);
      }
      throw cause;
    }
    // Where another process migrated in between, this open applied nothing.
    migrated = written.migrated;
    written.close();
    database = connect(true);
    state = identify(database);
  } else {
    migrated = { from: state.version, to: state.version };
  }
  try {
    if (readOnly) {
      if (state.empty && state.version === 0) {
        throw new EngineError('STORE_NOT_FOUND', 'There is no workspace database here yet.', {
          hint: 'Take a snapshot first.',
          details: { path },
        });
      }
    } else {
      const mode = database.prepare('PRAGMA journal_mode = WAL').get()?.['journal_mode'];
      if (mode !== 'wal') {
        throw new EngineError('STORE_FAILED', 'SQLite cannot use write-ahead logging for this database.', {
          hint: 'Keep the workspace in a folder on a local disk.',
          details: { path, journalMode: typeof mode === 'string' ? mode : null },
        });
      }
      database.exec('PRAGMA synchronous = NORMAL');
      migrated = migrate(database, driver, path, migrations);
    }
    if (migrated.from < migrated.to) applied.from ??= migrated.from;
    migrated = { from: applied.from ?? migrated.from, to: migrated.to };
    database.exec('PRAGMA foreign_keys = ON');
    database.exec(`PRAGMA cache_size = -${String(PAGE_CACHE_KIB)}`);
    if (readOnly) {
      // The first read of a transaction fixes what all its reads see. A command asks many questions, and another process
      // can delete the snapshot it reads in between: its answer is about the database as it was opened.
      database.exec('BEGIN');
      database.prepare('SELECT COUNT(*) AS n FROM sqlite_schema').get();
    }
  } catch (cause) {
    database.close();
    throw storeError(driver, path, cannotOpen, cause);
  }

  const statements = new Map<string, SqlStatement>();
  const prepared = (sql: string): SqlStatement => {
    let statement = statements.get(sql);
    if (statement === undefined) {
      statement = database.prepare(sql);
      const oldest = statements.keys().next();
      if (statements.size >= STATEMENT_CACHE_SIZE && oldest.done !== true) statements.delete(oldest.value);
      statements.set(sql, statement);
    }
    return statement;
  };
  const guarded = <T>(action: () => T): T => {
    try {
      return action();
    } catch (cause) {
      throw storeError(driver, path, 'A statement on the workspace database failed.', cause);
    }
  };

  let writing = false;
  return {
    path,
    driverName: driver.name,
    readOnly,
    schemaVersion: migrated.to,
    migrated,
    run: (sql, ...parameters) => guarded(() => prepared(sql).run(...parameters)),
    get: (sql, ...parameters) => guarded(() => prepared(sql).get(...parameters)),
    all: (sql, ...parameters) => guarded(() => prepared(sql).all(...parameters)),
    write: (work) => {
      if (readOnly) throw new EngineError('INTERNAL', 'A write was attempted on a read-only workspace database.');
      if (writing) throw new EngineError('INTERNAL', 'A write transaction was started inside another one.');
      guarded(() => {
        database.exec('BEGIN IMMEDIATE');
      });
      writing = true;
      try {
        const result = work();
        if (typeof (result as { then?: unknown } | null)?.then === 'function') {
          throw new EngineError(
            'INTERNAL',
            'A write transaction was given an asynchronous function. It would end before the work does.',
          );
        }
        guarded(() => {
          database.exec('COMMIT');
        });
        return result;
      } catch (error) {
        try {
          database.exec('ROLLBACK');
        } catch {
          // The transaction is already gone. The original failure is the one to report.
        }
        throw error;
      } finally {
        writing = false;
      }
    },
    checkpoint: () => {
      if (readOnly) return false;
      if (writing) throw new EngineError('INTERNAL', 'A checkpoint was asked for inside a write transaction.');
      // A checkpoint is housekeeping and waits for nobody: a connection that reads holds it up, and the next
      // checkpoint or the last connection to close does the work then.
      return (
        guarded(() => {
          database.exec('PRAGMA busy_timeout = 0');
          try {
            return prepared('PRAGMA wal_checkpoint(TRUNCATE)').get();
          } finally {
            database.exec(`PRAGMA busy_timeout = ${String(busyTimeoutMs)}`);
          }
        })?.['busy'] === 0
      );
    },
    compact: () => {
      if (readOnly) throw new EngineError('INTERNAL', 'A read-only workspace database was to be made smaller.');
      if (writing) throw new EngineError('INTERNAL', 'The database was to be made smaller inside a write transaction.');
      // Unlike `checkpoint`, this waits for a connection that reads.
      const moved = (): boolean => prepared('PRAGMA wal_checkpoint(TRUNCATE)').get()?.['busy'] === 0;
      guarded(() => {
        // A connection that reads keeps the log from being moved into the file, and the log would hold a second copy of
        // the database until it is. So nothing begins while one reads. A checkpoint notices it only where the log
        // holds something: the mark of the file is written as it is, which puts a page there. It is not the schema
        // version, which a newer OrgLens can have raised since this store was opened.
        database.exec(`PRAGMA application_id = ${String(APPLICATION_ID)}`);
        if (!moved()) throw busy(path, undefined);
        database.exec('VACUUM');
        // The new content stands in the log. The file is written, and cut, when the log is moved into it.
        if (!moved()) {
          throw new EngineError(
            'STORE_BUSY',
            'Another command began to read the database while it was built anew, so its file could not be cut. Until it is, the new content stands in the log beside the file, and both take space.',
            { hint: 'Wait for it to finish, then try again.', details: { path } },
          );
        }
      });
    },
    close: () => {
      statements.clear();
      database.close();
    },
  };
}
