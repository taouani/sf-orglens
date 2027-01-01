/**
 * The workspace: the one object a client works with.
 *
 * Everything that goes in and comes out is plain data that survives
 * `JSON.stringify`, and every failure is an `EngineError`. A client never
 * opens the database or reads the configuration files itself.
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import {
  diagnosticsJson,
  formatDiagnostic,
  LOCAL_CONFIG_FILE,
  readConfig,
  SHARED_CONFIG_FILE,
  type ConfigDiagnostic,
  type SourceDeclaration,
  type StoreDriverName,
  type WorkspaceConfig,
} from '../core/config/config.ts';
import { addSourceText, linkLoginText, removeSourceText, unlinkLoginText } from '../core/config/edit.ts';
import { EngineError, isEngineError } from '../core/errors.ts';
import { createFileSink, createLogger, type Logger } from '../core/logger.ts';
import { commitOfSource } from '../sources/local.ts';
import { chooseCliLogin, listCliLogins, sameOrg } from '../sources/logins.ts';
import { orgMismatch } from '../sources/org.ts';
import { loadBetterSqlite3Driver } from '../store/better-sqlite3.ts';
import type { SqlDriver } from '../store/driver.ts';
import { nodeSqliteDriver } from '../store/node-sqlite.ts';
import { openStore, type Store } from '../store/open.ts';
import { analyseStored, isAnalysisFailure } from './analysis.ts';
import { whileBusyOnWindows, writeFileAtomically } from './atomic-write.ts';
import { boundary } from './boundary.ts';
import { checkSource, type SourceCheck } from './check.ts';
// The modules that answer a question, and the one that takes a snapshot of an org, are loaded by the function that needs
// them, not here: every command loads this module, and most need none of them (decision record 0134).
import type { AccessQuery, AccessReport } from './access.ts';
import type { ListQuery, ListReport } from './list.ts';
import type { ShowQuery, ShowReport } from './show.ts';
import type { CompareQuery, CompareSide, ComparisonReport } from './compare.ts';
import { systemCode } from '../sources/tree.ts';
import { withConfigLock, type LockOptions } from './config-lock.ts';
import {
  compactOf,
  plannedRemoval,
  removeOf,
  unknownSnapshots,
  type DatabaseSize,
  type RemovalOptions,
  type RemovalProgress,
  type SnapshotRemoval,
  type SnapshotRemovalQuery,
} from './removal.ts';
import { holdLock, refuseMigrationWhileHeld, type SnapshotLockOptions } from './snapshot-lock.ts';
import type { ChangesQuery, ChangesReport } from './changes.ts';
import type { ImpactQuery, ImpactReport } from './impact.ts';
import { definitionsWanted, type DefinitionsWanted } from './org-definitions.ts';
import type { SnapshotProgress } from './org-snapshot.ts';
import {
  coverageOf,
  noSnapshot,
  snapshotList,
  takeSnapshot,
  type CoverageReport,
  type SnapshotList,
  type SnapshotReport,
} from './snapshot.ts';
import {
  DATABASE_FILE,
  IGNORE_FILE,
  isFile,
  searchWorkspaceRoot,
  snapshotLockFiles,
  WORKSPACE_VARIABLE,
  workspacePaths,
  type WorkspacePaths,
} from './layout.ts';

type Environment = Readonly<Record<string, string | undefined>>;

/** How a workspace is located. With nothing set, it is searched from the current folder upwards. */
export interface WorkspaceLocator {
  /** The workspace folder itself. It wins over everything else. */
  readonly root?: string | undefined;
  /** Where the search starts. Default: the current folder of the process. */
  readonly cwd?: string | undefined;
  /** The environment. Default: the environment of the process. */
  readonly env?: Environment | undefined;
}

/** The schema versions of the workspace database before and after a command brought it up to date. */
export interface StoreMigration {
  readonly from: number;
  readonly to: number;
}

/** What a client asks of a workspace it opens. */
export interface WorkspaceOptions {
  /**
   * Called once a command has brought a database that an older version of OrgLens wrote up to date, before the
   * command answers. Every command does so that opens such a database (decision record 0262).
   */
  readonly onStoreMigrated?: ((migration: StoreMigration) => void) | undefined;
}

/** A source to declare. What is left out is not written to the file. */
export type SourceInput =
  | {
      readonly name: string;
      readonly kind: 'org';
      readonly description?: string | undefined;
      readonly orgId?: string | undefined;
      readonly loginUrl?: string | undefined;
    }
  | {
      readonly name: string;
      readonly kind: 'sandbox';
      readonly description?: string | undefined;
      readonly orgId?: string | undefined;
      readonly loginUrl?: string | undefined;
      readonly sandboxOf?: string | undefined;
      readonly sandboxName?: string | undefined;
    }
  | {
      readonly name: string;
      readonly kind: 'git';
      readonly description?: string | undefined;
      readonly repo?: string | undefined;
      readonly ref?: string | undefined;
      readonly paths?: readonly string[] | undefined;
      readonly tracks?: string | undefined;
    };

/** What is known about the workspace database. */
export interface StoreStatus {
  /** The database file, relative to the workspace. */
  readonly file: string;
  /**
   * - `ready`: the database can be used as it is.
   * - `missing`: it does not exist yet. `orglens init` or the first snapshot creates it.
   * - `outdated`: an older version of OrgLens wrote it, and it was not brought up to date: `doctor` never changes it,
   *   and `status` could not, as `problem` says. The next command that can brings it up to date.
   * - `newer`: a newer version of OrgLens wrote it. This version must not touch it.
   * - `foreign`: the file is not an OrgLens database.
   * - `busy`: another process holds it and it could not be read in time.
   * - `unusable`: it could not be opened for another reason, which `problem` states.
   */
  readonly state: 'ready' | 'missing' | 'outdated' | 'newer' | 'foreign' | 'busy' | 'unusable';
  /** The SQLite binding in use. */
  readonly driver: StoreDriverName;
  readonly schemaVersion: number | null;
  readonly sizeBytes: number | null;
  /** What is wrong, in one sentence, when the state is not `ready`. */
  readonly problem: string | null;
}

export interface SnapshotSummary {
  readonly id: number;
  readonly status: string;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  /** When the snapshot was analysed, and by which version of the engine. `null`: it was not analysed. */
  readonly analysis: { readonly engineVersion: string; readonly analysedAt: string } | null;
}

/** A snapshot of an org that was begun and has not ended. */
export interface UnfinishedSnapshot {
  readonly id: number;
  readonly startedAt: string;
  /** How many chunks of the retrieve are stored or were given up, and how many there are. */
  readonly chunksDone: number;
  readonly chunks: number;
}

export type SourceStatus = SourceDeclaration & {
  /**
   * How many finished snapshots of this source the database holds: complete ones and partial ones. `null` where the
   * database could not be read, as the `state` of the store says: then nothing is known of the snapshots, and
   * `latestSnapshot` and `unfinishedSnapshot` are `null` too.
   */
  readonly snapshots: number | null;
  /** The latest finished snapshot. This is the one `coverage` shows. */
  readonly latestSnapshot: SnapshotSummary | null;
  /**
   * The snapshot of an org that is being taken, or that was interrupted. The next `snapshot` of the source
   * continues it.
   */
  readonly unfinishedSnapshot: UnfinishedSnapshot | null;
};

export interface WorkspaceStatus {
  readonly root: string;
  readonly name: string | null;
  /** The configuration files that were read, relative to the workspace. */
  readonly configFiles: readonly string[];
  readonly store: StoreStatus;
  readonly sources: readonly SourceStatus[];
}

/** The Salesforce CLI login that was set for a source. */
export interface SourceLink {
  readonly source: string;
  /** What was written to the personal file: the alias or the user name that was given. */
  readonly login: string;
  readonly username: string;
  /** The id of the org the login belongs to, if the Salesforce CLI knows it. */
  readonly orgId: string | null;
  /** The org id the source declares. With `null`, nothing says which org is meant. */
  readonly declaredOrgId: string | null;
}

export interface Workspace {
  readonly root: string;
  readonly name: string | null;
  /** The configuration, the database and the sources with their latest snapshot. Reads only. */
  status(): Promise<WorkspaceStatus>;
  readonly sources: {
    list(): Promise<SourceDeclaration[]>;
    /** Declares a source in `orglens.toml`. Nothing is connected or read yet. */
    add(source: SourceInput): Promise<SourceDeclaration>;
    /**
     * Removes the declaration of a source from `orglens.toml`, and the login that was set for it from
     * `.orglens/local.toml`. Snapshots already taken stay in the database.
     */
    remove(name: string): Promise<{ readonly removed: string }>;
    /**
     * Sets the Salesforce CLI login this person uses for an org or a sandbox: an alias or a user name. It is
     * written to `.orglens/local.toml`. The login has to exist, and it has to belong to the org the source
     * declares. Nothing is connected.
     */
    link(name: string, login: string): Promise<SourceLink>;
    /**
     * Checks that a source can be read as things are: logs in to an org and asks it who is logged in, or reads
     * the folders of a repository. Nothing is stored.
     */
    check(name: string): Promise<SourceCheck>;
  };
  /**
   * Reads a source now and stores what it holds as a new snapshot. Earlier snapshots stay as they are. The source
   * itself is never changed.
   *
   * A snapshot of an org or a sandbox takes minutes. If one was interrupted, this call continues it and takes no
   * new one. A Git source that holds what its latest snapshot holds gets no new one either: that snapshot is analysed
   * again, and the report says so (`unchanged`, decision record 0215), unless `full` is set.
   */
  snapshot(source: string, options?: SnapshotOptions): Promise<SnapshotReport>;
  readonly snapshots: {
    /**
     * Every snapshot the database holds, or every snapshot of the source with the given name, in the order of their
     * numbers: also one that has not ended, one that was given up, and one of a source that `orglens.toml` no longer
     * declares (decision record 0135). A workspace without a database holds none. A name that is not declared, and of
     * which the database holds no snapshot, is refused with `SOURCE_NOT_FOUND`. Reads only.
     */
    list(options?: { readonly source?: string | undefined }): Promise<SnapshotList>;
    /**
     * Deletes snapshots, with what no other snapshot uses, and then makes the file of the database smaller (decision
     * record 0250): those with the given numbers, or with `keep` all but the last ones of each source. With `dryRun`
     * nothing is deleted, and the report says what would be. A deleted snapshot cannot be brought back, and its number
     * is not used again.
     *
     * A number the database does not hold is refused with `SNAPSHOT_NOT_FOUND`, a snapshot that one which has not ended
     * refreshes with `SNAPSHOT_IN_USE`, and everything with `SNAPSHOT_RUNNING` while another process reads an org.
     * Nothing is deleted then. The free space that building the file anew takes is up to twice its new size.
     */
    delete(query: SnapshotRemovalQuery): Promise<SnapshotRemoval>;
    /**
     * Makes the file of the database smaller without deleting a snapshot: it removes what no snapshot uses, and gives
     * back the space that a delete or another analysis left free in the file. Refused with `STORE_NO_SPACE` where a disk
     * has too little free space for it.
     */
    compact(options?: { readonly onProgress?: ((event: RemovalProgress) => void) | undefined }): Promise<DatabaseSize>;
  };
  /** What the latest snapshot of a source holds, or the snapshot with the given id. Reads only. */
  coverage(source: string, options?: { readonly snapshot?: number | undefined }): Promise<CoverageReport>;
  /**
   * Analyses the latest snapshot of a source again, or the snapshot with the given id, from the files it holds.
   * The source is not read. The analysis the snapshot had is replaced, and nothing else of the snapshot changes.
   */
  analyse(source: string, options?: { readonly snapshot?: number | undefined }): Promise<CoverageReport>;
  /**
   * What refers to a component in the latest snapshot of a source, directly or through other components, or in
   * the snapshot with the given id. The component is named by its key, by its type and name
   * (`CustomField:Account.Industry`) or by its name alone (`Account.Industry`). Reads only.
   *
   * The answer says what it does not cover. A snapshot that was never analysed gives no answer.
   */
  impact(source: string, component: string, query?: ImpactQuery): Promise<ImpactReport>;
  /**
   * What refers to the changes between two commits of a source of the kind `git` (decision record 0120). It takes a
   * snapshot of the source at each commit, the first one first, holds the two against each other, and asks for each
   * component that the second adds, removes or changes, and for each member and element of one that differs, what
   * refers to it: a removed one in the snapshot of the first commit, any other in that of the second, or in the latest
   * snapshot of the source of `in` where that holds it. The two snapshots stay, as any other snapshot does.
   *
   * A source of another kind is refused with `SOURCE_INVALID`, and so is `in` where it names the source itself.
   */
  impactOfChanges(source: string, query: ChangesQuery): Promise<ChangesReport>;
  /**
   * Holds a snapshot of one source against a snapshot of another, or of the same source: which components the second
   * adds, removes and changes, by what their files mean and by what the analyses found (decision records 0103, 0114
   * and 0115). Each side is the latest snapshot of its source, or the one with the given number. What one side holds
   * and the other did not read is listed apart. With `access`, the report holds the access the second gives and the
   * first does not, and the other way round (decision record 0132). Reads only.
   */
  compare(first: CompareSide, second: CompareSide, query?: CompareQuery): Promise<ComparisonReport>;
  /**
   * Who is given access to a component in the latest snapshot of a source, or in the snapshot with the given id: the
   * profiles and the permission sets that grant it, through which groups, what muting permission sets take away, the
   * profiles and sets with a permission that can give access without a grant, and for an object or a field the code of
   * Apex that reads or writes it (decision record 0131). The component is named as for `impact`. Reads only.
   *
   * A component of a type that nothing grants, or a part of one, is refused with `ACCESS_NOT_GRANTED`.
   */
  access(source: string, component: string, query?: AccessQuery): Promise<AccessReport>;
  /**
   * What is inside a component in the latest snapshot of a source, or in the snapshot with the given id: the members of
   * a class or a trigger, and for a component of any other type what its file of metadata holds (decision record 0243).
   * The component is named as for `impact`. Read from the files the snapshot holds. Reads only.
   *
   * A name of a section that the component does not have (`only`) is refused with `SECTION_UNKNOWN`.
   */
  show(source: string, component: string, query?: ShowQuery): Promise<ShowReport>;
  /**
   * The components of a type in the latest snapshot of a source, or in the snapshot with the given id, sorted by key:
   * all of them, or with `match` those whose names hold a text, in any case (decision record 0243). The type is named in
   * any case. A part of a component, such as a method of a class, is not listed. Reads only.
   *
   * A name that is no type the source said something of when the snapshot was taken, and none the snapshot holds a
   * component of, is refused with `TYPE_UNKNOWN`.
   */
  list(source: string, type: string, query?: ListQuery): Promise<ListReport>;
}

export interface SnapshotOptions {
  /**
   * True to give up a snapshot of an org that was interrupted, and to take a new one. A snapshot of a Git source
   * is never interrupted, so this changes nothing for one.
   */
  readonly restart?: boolean | undefined;
  /**
   * True to retrieve every component of an org. By default a snapshot of an org refreshes the latest snapshot of the
   * source where that is of the same org, version of OrgLens and version of the Metadata API: it takes over the files
   * of each component whose date of change OrgLens trusts and that the org lists with the id and the date it had then,
   * and retrieves the rest (decision record 0133). A Git source is always read whole: there it takes a new snapshot
   * also where the source holds what its latest snapshot holds, which otherwise is analysed again and is the answer
   * (decision record 0215).
   */
  readonly full?: boolean | undefined;
  /**
   * False to leave the Dependency API of the org unasked. By default a snapshot of an org or a sandbox asks it
   * what Salesforce knows about references, and the analysis is held against the answer. A Git source has none.
   */
  readonly crossCheck?: boolean | undefined;
  /** Called while an org is read. It is not called for a Git source. */
  readonly onProgress?: ((event: SnapshotProgress) => void) | undefined;
  /**
   * A source of the kind `git` only: the branch, tag or commit to read, in place of the `ref` the source declares, or
   * of its working tree where it declares none. The snapshot holds that commit and names it, and is a snapshot of the
   * source like any other: the latest one afterwards (decision record 0118). A source of another kind is refused with
   * `SOURCE_INVALID`.
   */
  readonly ref?: string | undefined;
}

export interface InitOptions {
  /** The folder that becomes the workspace. It is created if it does not exist. */
  readonly dir: string;
  /** The label of the workspace. Default: the name of the folder. */
  readonly name?: string | undefined;
  readonly env?: Environment | undefined;
}

export interface InitResult {
  readonly root: string;
  /** The files this call created, relative to the workspace, with forward slashes. */
  readonly created: readonly string[];
  /** True if `orglens.toml` was already there. It is never overwritten. */
  readonly existing: boolean;
  /**
   * The schema versions of the database before and after, where an older version of OrgLens wrote it and this call
   * brought it up to date. `null` where it did not.
   */
  readonly migrated: StoreMigration | null;
}

function invalidConfig(diagnostics: readonly ConfigDiagnostic[]): EngineError {
  const first = diagnostics[0];
  const more = diagnostics.length > 1 ? ` (and ${String(diagnostics.length - 1)} more)` : '';
  return new EngineError(
    'CONFIG_INVALID',
    first === undefined ? 'The configuration has a problem.' : `${formatDiagnostic(first)}${more}`,
    {
      details: { diagnostics: diagnosticsJson(diagnostics) },
    },
  );
}

// The byte order mark stays part of the text, so that a file that starts with one is written back with it.
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/**
 * Reads a configuration file as text. A file that is not UTF-8 is a problem of the configuration: decoding it
 * loosely would replace the bytes that are wrong, and the next edit would write the replacements back.
 */
function readText(file: string, label: string): string | ConfigDiagnostic {
  try {
    // Another command may be replacing the file at this moment.
    return UTF8.decode(whileBusyOnWindows(() => readFileSync(file)));
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return {
      file: label,
      line: null,
      column: null,
      path: '',
      message: 'The file is not UTF-8 text. Save it as UTF-8.',
    };
  }
}

/** Reads both configuration files of a workspace. */
function loadConfig(paths: WorkspacePaths, env: Environment): WorkspaceConfig {
  const result = inspectConfig(paths, env);
  if (!result.ok) throw invalidConfig(result.diagnostics);
  return result.config;
}

/** Like `loadConfig`, with the problems returned and not thrown. */
export function inspectConfig(paths: WorkspacePaths, env: Environment): ReturnType<typeof readConfig> {
  const shared = readText(paths.configFile, SHARED_CONFIG_FILE);
  const local = isFile(paths.localConfigFile) ? readText(paths.localConfigFile, LOCAL_CONFIG_FILE) : undefined;
  const unreadable = [shared, local].filter((one) => typeof one === 'object');
  if (typeof shared !== 'string' || typeof local === 'object') return { ok: false, diagnostics: unreadable };
  return readConfig({ shared, local, env });
}

/** Resolves the workspace folder, or returns `null` if there is none. A folder that was named must be one. */
export function locateWorkspace(locator: WorkspaceLocator = {}): WorkspacePaths | null {
  const env = locator.env ?? process.env;
  const named = locator.root ?? (env[WORKSPACE_VARIABLE] === '' ? undefined : env[WORKSPACE_VARIABLE]);
  if (named !== undefined) {
    const paths = workspacePaths(resolve(locator.cwd ?? process.cwd(), named));
    if (!isFile(paths.configFile)) {
      throw new EngineError('WORKSPACE_NOT_FOUND', `There is no ${SHARED_CONFIG_FILE} in ${paths.root}.`, {
        hint: 'Create a workspace there with: orglens init',
        details: { root: paths.root },
      });
    }
    return paths;
  }
  const root = searchWorkspaceRoot(locator.cwd ?? process.cwd());
  return root === null ? null : workspacePaths(root);
}

/** Returns the driver the configuration asks for. The fallback is loaded only here. */
async function resolveDriver(name: StoreDriverName): Promise<SqlDriver> {
  return name === 'better-sqlite3' ? loadBetterSqlite3Driver() : nodeSqliteDriver;
}

/** A logger that writes to the workspace, or to nowhere if the log file cannot be set up. */
function workspaceLogger(paths: WorkspacePaths): Logger {
  try {
    return createLogger({ sink: createFileSink({ dir: paths.logsDir }).sink }).child({ pid: process.pid });
  } catch {
    return createLogger({ sink: () => undefined });
  }
}

/**
 * Opens the database of a workspace for a command. A database that an older version of OrgLens wrote is brought up
 * to date first, also for a command that only reads, unless `asItIs` is set (decision record 0262). That is refused
 * while another process holds the lock of an org or a sandbox. It is written to the log of the workspace
 * and told to `onMigrated`.
 */
function openDatabase(
  paths: WorkspacePaths,
  driver: SqlDriver,
  options: {
    readonly readOnly?: boolean | undefined;
    readonly asItIs?: boolean | undefined;
    readonly onMigrated?: ((migration: StoreMigration) => void) | undefined;
  } = {},
): Store {
  const store = openStore({
    path: paths.databaseFile,
    driver,
    readOnly: options.readOnly ?? false,
    asItIs: options.asItIs ?? false,
    beforeMigration: () => {
      refuseMigrationWhileHeld(snapshotLockFiles(paths));
    },
  });
  const { from, to } = store.migrated;
  // A database that was created has no older form.
  if (from > 0 && from < to) {
    try {
      workspaceLogger(paths).info('store.migrated', { from, to });
      options.onMigrated?.({ from, to });
    } catch (error) {
      store.close();
      throw error;
    }
  }
  return store;
}

/** Creates the data folder if it is missing, and first of all the file that keeps it out of Git. */
function ensureDataDir(paths: WorkspacePaths): boolean {
  mkdirSync(paths.dataDir, { recursive: true });
  if (existsSync(paths.ignoreFile)) return false;
  writeFileSync(paths.ignoreFile, '*\n');
  return true;
}

const STORE_STATES: Readonly<Record<string, StoreStatus['state']>> = {
  STORE_NOT_FOUND: 'missing',
  STORE_OUTDATED: 'outdated',
  STORE_NEWER: 'newer',
  STORE_FOREIGN: 'foreign',
  STORE_BUSY: 'busy',
  // The refusal to bring a database up to date while a snapshot of an org is taken.
  SNAPSHOT_RUNNING: 'outdated',
};

/** What `status` shows of the snapshots of one source. */
interface SourceSnapshots {
  readonly count: number;
  readonly latest: SnapshotSummary | null;
  readonly unfinished: UnfinishedSnapshot | null;
}

/**
 * Looks at the database, and reads what `status` shows from it. A database that an older version of OrgLens wrote is
 * brought up to date first, as for every command that reads, unless `asItIs` is set: then nothing is changed, and
 * its state is `outdated`. `snapshots` is `null` where the database could not be read.
 */
export async function inspectStore(
  paths: WorkspacePaths,
  config: WorkspaceConfig,
  options: {
    readonly asItIs?: boolean | undefined;
    readonly onMigrated?: ((migration: StoreMigration) => void) | undefined;
  } = {},
): Promise<{ store: StoreStatus; snapshots: ReadonlyMap<string, SourceSnapshots> | null }> {
  const base = { file: DATABASE_FILE, driver: config.store.driver };
  const snapshots = new Map<string, SourceSnapshots>();
  /** Read where it is reported: bringing the database up to date can change it. */
  const sizeOf = (): number | null => (existsSync(paths.databaseFile) ? statSync(paths.databaseFile).size : null);
  try {
    const store = openDatabase(paths, await resolveDriver(config.store.driver), { ...options, readOnly: true });
    try {
      // A snapshot that has not ended, or that was given up, is not the latest one: it holds a part at most.
      const rows = store.all(
        `SELECT s.name AS name, n.id AS id, n.status AS status, n.started_at AS started_at, n.finished_at AS finished_at,
                a.engine_version AS analysed_by, a.analysed_at AS analysed_at,
                (SELECT COUNT(*) FROM snapshot c WHERE c.source_id = s.id AND c.status IN ('complete', 'partial')) AS count,
                r.id AS running, r.started_at AS running_since,
                (SELECT COUNT(*) FROM retrieve_chunk k WHERE k.snapshot_id = r.id) AS chunks,
                (SELECT COUNT(*) FROM retrieve_chunk k WHERE k.snapshot_id = r.id AND k.status IN ('done', 'failed')) AS chunks_done
           FROM source s
           LEFT JOIN snapshot n ON n.id = (SELECT MAX(m.id) FROM snapshot m
                                            WHERE m.source_id = s.id AND m.status IN ('complete', 'partial'))
           LEFT JOIN snapshot_analysis a ON a.snapshot_id = n.id
           LEFT JOIN snapshot r ON r.source_id = s.id AND r.status = 'running'`,
      );
      for (const row of rows) {
        snapshots.set(String(row['name']), {
          count: Number(row['count']),
          latest:
            row['id'] === null
              ? null
              : {
                  id: Number(row['id']),
                  status: String(row['status']),
                  startedAt: String(row['started_at']),
                  finishedAt: row['finished_at'] === null ? null : String(row['finished_at']),
                  analysis:
                    row['analysed_at'] === null
                      ? null
                      : { engineVersion: String(row['analysed_by']), analysedAt: String(row['analysed_at']) },
                },
          unfinished:
            row['running'] === null
              ? null
              : {
                  id: Number(row['running']),
                  startedAt: String(row['running_since']),
                  chunksDone: Number(row['chunks_done']),
                  chunks: Number(row['chunks']),
                },
        });
      }
      return {
        store: { ...base, state: 'ready', schemaVersion: store.schemaVersion, sizeBytes: sizeOf(), problem: null },
        snapshots,
      };
    } finally {
      store.close();
    }
  } catch (error) {
    if (!isEngineError(error)) throw error;
    const state = STORE_STATES[error.code] ?? 'unusable';
    return {
      store: { ...base, state, schemaVersion: null, sizeBytes: sizeOf(), problem: error.message },
      // A database that does not exist holds no snapshot. Of any other that could not be read, nothing is known.
      snapshots: state === 'missing' ? snapshots : null,
    };
  }
}

const orNull = <T>(value: T | undefined): T | null => value ?? null;

/** A folder as the configuration returns it: without the slashes at its end. */
const withoutTrailingSlash = (path: string): string => path.replace(/\/+$/, '') || path;

function declaration(input: SourceInput): SourceDeclaration {
  const common = { name: input.name, description: orNull(input.description) };
  if (input.kind === 'git') {
    return {
      ...common,
      kind: 'git',
      repo: input.repo === undefined ? '.' : withoutTrailingSlash(input.repo),
      ref: orNull(input.ref),
      paths: input.paths === undefined ? null : input.paths.map(withoutTrailingSlash),
      tracks: orNull(input.tracks),
      // It is written into the file by hand.
      orgDefinitions: false,
    };
  }
  // The types a snapshot leaves out are written into the file by hand.
  const org = { ...common, orgId: orNull(input.orgId), loginUrl: orNull(input.loginUrl), excludeTypes: [] };
  if (input.kind === 'org') return { ...org, kind: 'org' };
  return { ...org, kind: 'sandbox', sandboxOf: orNull(input.sandboxOf), sandboxName: orNull(input.sandboxName) };
}

/**
 * Opens the workspace a folder belongs to. The configuration is read and
 * checked. The database is not opened until something needs it.
 */
export function openWorkspace(locator: WorkspaceLocator = {}, options: WorkspaceOptions = {}): Promise<Workspace> {
  return boundary(() => {
    const onMigrated = options.onStoreMigrated;
    const env = locator.env ?? process.env;
    const paths = locateWorkspace(locator);
    if (paths === null) {
      throw new EngineError('WORKSPACE_NOT_FOUND', `No ${SHARED_CONFIG_FILE} in this folder or in a folder above it.`, {
        hint: 'Create a workspace with: orglens init',
      });
    }
    let config = loadConfig(paths, env);

    /**
     * Changes the configuration files. `change` gets the text of the shared file and of the personal file, which
     * may not exist, and returns the new text of each file it changes.
     */
    const edit = (
      change: (shared: string, local: string | undefined) => { shared?: string; local?: string | undefined },
    ): void => {
      // The folder may be a fresh clone that has the configuration and nothing else. The file that keeps the data
      // folder out of Git comes first, before the lock, the log and the personal file are written into it.
      ensureDataDir(paths);
      // A lock that was slow is the only trace of what made a command wait, so it goes to the log. So does a
      // step on the lock that Windows refused and that was tried again.
      const slowLock: LockOptions = {
        slow: (times) => {
          workspaceLogger(paths).warn('config.lock.slow', { ...times });
        },
        refused: (refusals) => {
          workspaceLogger(paths).warn('config.lock.refused', { ...refusals });
        },
      };
      withConfigLock(
        paths.configLockFile,
        () => {
          const shared = readText(paths.configFile, SHARED_CONFIG_FILE);
          if (typeof shared !== 'string') throw invalidConfig([shared]);
          const local = isFile(paths.localConfigFile) ? readText(paths.localConfigFile, LOCAL_CONFIG_FILE) : undefined;
          if (typeof local === 'object') throw invalidConfig([local]);
          const changed = change(shared, local);
          // The shared file first. If the second write fails, a login is left for a source that is no longer
          // declared. That is a valid configuration, and `doctor` names it. The other order would remove the login
          // of a source that is still there.
          if (changed.shared !== undefined && changed.shared !== shared) {
            writeFileAtomically(paths.configFile, changed.shared);
          }
          if (changed.local !== undefined && changed.local !== local) {
            writeFileAtomically(paths.localConfigFile, changed.local);
          }
        },
        slowLock,
      );
      config = loadConfig(paths, env);
    };

    const declared = (name: string): SourceDeclaration => {
      const source = config.sources.find((one) => one.name === name);
      if (source !== undefined) return source;
      throw new EngineError('SOURCE_NOT_FOUND', `No source "${name}" is declared in ${SHARED_CONFIG_FILE}.`, {
        hint: 'See the sources with: orglens source list',
        details: { source: name },
      });
    };

    /** Writes into the log that a snapshot is stored and that its analysis failed as a whole. */
    const notAnalysed = (name: string, error: EngineError): void => {
      const { snapshot } = error.details ?? {};
      workspaceLogger(paths).warn('snapshot.not_analysed', {
        source: name,
        code: error.code,
        snapshot: typeof snapshot === 'number' ? snapshot : null,
      });
    };

    /** A step on the lock of a source that Windows refused, and a lock that could not be given back, go to the log. */
    const lockLog = (name: string): SnapshotLockOptions => ({
      refused: (refusals) => {
        workspaceLogger(paths).warn('snapshot.lock.refused', { source: name, ...refusals });
      },
      left: (code) => {
        workspaceLogger(paths).warn('snapshot.lock.left', { source: name, code });
      },
    });

    /** What a change of the whole database takes the locks of: every org and sandbox. */
    const wholeDatabase = (store: Store): Omit<RemovalOptions, 'declared'> => ({
      declaredOrgs: config.sources.filter(({ kind }) => kind !== 'git').map(({ name }) => name),
      hold: (name) => holdLock(store, paths.snapshotLockFile(name), name, lockLog(name)),
      clean: (name) => {
        try {
          rmSync(paths.temporaryDir(name), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
        } catch (error) {
          // The snapshot is deleted. The next one of the source empties the folder.
          workspaceLogger(paths).warn('snapshot.files.left', { source: name, code: systemCode(error) ?? 'UNKNOWN' });
        }
      },
    });

    /**
     * Takes a snapshot of a source, as `snapshot` does. `definitions` says which snapshot of the org the definitions of
     * a repository are taken from, where it is not the latest.
     */
    const takeOne = async (
      name: string,
      options: SnapshotOptions,
      definitions?: DefinitionsWanted,
    ): Promise<SnapshotReport> => {
      const source = declared(name);
      const { ref } = options;
      if (ref !== undefined && source.kind !== 'git') {
        throw new EngineError(
          'SOURCE_INVALID',
          `The source "${name}" is of the kind "${source.kind}". Only a source of the kind "git" is read at a commit.`,
          {
            hint: `Take a snapshot of the org as it is now with: orglens snapshot ${name}`,
            details: { source: name, problems: [] },
          },
        );
      }
      const driver = await resolveDriver(config.store.driver);
      const open = (): Store => {
        ensureDataDir(paths);
        return openDatabase(paths, driver, { onMigrated });
      };
      try {
        // A Git source that holds what its latest snapshot holds takes none (decision record 0215). An org always
        // takes one, or continues the one that was interrupted.
        const taken: SnapshotReport =
          source.kind === 'git'
            ? await takeSnapshot(paths.root, ref === undefined ? source : { ...source, ref }, open, {
                full: options.full,
                definitions,
              })
            : {
                unchanged: false,
                ...(await (
                  await import('./org-snapshot.ts')
                ).takeOrgSnapshot({
                  paths,
                  source,
                  linked: config.logins[name],
                  env,
                  openStore: open,
                  restart: options.restart,
                  full: options.full,
                  crossCheck: options.crossCheck,
                  onProgress: options.onProgress,
                  lock: lockLog(name),
                })),
              };
        const { id, status, files, commit } = taken.snapshot;
        workspaceLogger(paths).info('snapshot.taken', {
          source: name,
          snapshot: id,
          status,
          files,
          commit,
          unchanged: taken.unchanged,
        });
        return taken;
      } catch (error) {
        // Only what OrgLens itself says about the failure goes into the log: its code and its reason. A run
        // that stopped before it created the data folder, for want of a login, does not create it for the log.
        if (isAnalysisFailure(error)) {
          notAnalysed(name, error);
        } else if (source.kind !== 'git' && isEngineError(error) && existsSync(paths.dataDir)) {
          const { reason, snapshot } = error.details ?? {};
          workspaceLogger(paths).warn('snapshot.stopped', {
            source: name,
            code: error.code,
            reason: typeof reason === 'string' ? reason : null,
            snapshot: typeof snapshot === 'number' ? snapshot : null,
          });
        }
        throw error;
      }
    };

    return {
      root: paths.root,
      name: config.name,
      snapshot: (name, options = {}) => boundary(() => takeOne(name, options)),
      snapshots: {
        list: (options = {}) =>
          boundary(async () => {
            const { source } = options;
            const names = new Set(config.sources.map((one) => one.name));
            if (!existsSync(paths.databaseFile)) {
              if (source !== undefined) declared(source);
              return { snapshots: [] };
            }
            const driver = await resolveDriver(config.store.driver);
            const store = openDatabase(paths, driver, { readOnly: true, onMigrated });
            try {
              const list = snapshotList(store, names, source);
              // A source that is no longer declared is named by its snapshots, which the database keeps.
              if (source !== undefined && !names.has(source) && list.snapshots.length === 0) declared(source);
              return list;
            } finally {
              store.close();
            }
          }),
        delete: (query) =>
          boundary(async () => {
            const names = new Set(config.sources.map((one) => one.name));
            const source = 'keep' in query ? query.source : undefined;
            const nothing = (): SnapshotRemoval => ({
              deleted: false,
              snapshots: [],
              sources: [],
              database: { sizeBefore: 0, sizeAfter: 0, problem: null },
            });
            if (!existsSync(paths.databaseFile)) {
              if ('snapshots' in query) throw unknownSnapshots(query.snapshots);
              if (source !== undefined) declared(source);
              return nothing();
            }
            const dryRun = query.dryRun === true;
            const driver = await resolveDriver(config.store.driver);
            const store = openDatabase(paths, driver, { readOnly: dryRun, onMigrated });
            try {
              if (
                source !== undefined &&
                !names.has(source) &&
                snapshotList(store, names, source).snapshots.length === 0
              ) {
                declared(source);
              }
              if (dryRun) return plannedRemoval(store, names, query);
              const removal = removeOf(store, query, { declared: names, ...wholeDatabase(store) });
              if (removal.deleted) {
                workspaceLogger(paths).info('snapshots.deleted', {
                  snapshots: removal.snapshots.map(({ id }) => id),
                  sizeBefore: removal.database.sizeBefore,
                  sizeAfter: removal.database.sizeAfter,
                  problem: removal.database.problem?.code ?? null,
                });
              }
              return removal;
            } finally {
              store.close();
            }
          }),
        compact: (options = {}) =>
          boundary(async () => {
            if (!existsSync(paths.databaseFile)) return { sizeBefore: 0, sizeAfter: 0 };
            const driver = await resolveDriver(config.store.driver);
            const store = openDatabase(paths, driver, { onMigrated });
            try {
              const size = compactOf(store, wholeDatabase(store), options.onProgress);
              workspaceLogger(paths).info('store.compacted', { ...size });
              return size;
            } finally {
              store.close();
            }
          }),
      },
      coverage: (name, options = {}) =>
        boundary(async () => {
          declared(name);
          const driver = await resolveDriver(config.store.driver);
          // A workspace without a database has no snapshot. That is said in the same words as for an empty one.
          if (!existsSync(paths.databaseFile)) throw noSnapshot(name, options.snapshot);
          const store = openDatabase(paths, driver, { readOnly: true, onMigrated });
          try {
            return coverageOf(store, name, options.snapshot);
          } finally {
            store.close();
          }
        }),
      analyse: (name, options = {}) =>
        boundary(async () => {
          const definitions = definitionsWanted(declared(name));
          const { finishedSnapshot } = await import('./impact.ts');
          const driver = await resolveDriver(config.store.driver);
          if (!existsSync(paths.databaseFile)) throw noSnapshot(name, options.snapshot);
          const store = openDatabase(paths, driver, { onMigrated });
          try {
            const snapshot = finishedSnapshot(store, name, options.snapshot, 'analysed');
            try {
              await analyseStored(store, name, { ...snapshot, definitions });
            } catch (error) {
              if (isAnalysisFailure(error)) notAnalysed(name, error);
              throw error;
            }
            store.checkpoint();
            const report = coverageOf(store, name, snapshot.id);
            workspaceLogger(paths).info('snapshot.analysed', {
              source: name,
              snapshot: snapshot.id,
              components: report.analysis?.components ?? null,
              references: report.analysis?.references ?? null,
              complete: report.analysis?.complete ?? null,
            });
            return report;
          } finally {
            store.close();
          }
        }),
      impact: (name, component, query = {}) =>
        boundary(async () => {
          declared(name);
          const { impactOf } = await import('./impact.ts');
          const driver = await resolveDriver(config.store.driver);
          if (!existsSync(paths.databaseFile)) throw noSnapshot(name, query.snapshot);
          const store = openDatabase(paths, driver, { readOnly: true, onMigrated });
          try {
            return impactOf(store, name, component, query);
          } finally {
            store.close();
          }
        }),
      access: (name, component, query = {}) =>
        boundary(async () => {
          declared(name);
          const { accessOf } = await import('./access.ts');
          const driver = await resolveDriver(config.store.driver);
          if (!existsSync(paths.databaseFile)) throw noSnapshot(name, query.snapshot);
          const store = openDatabase(paths, driver, { readOnly: true, onMigrated });
          try {
            return accessOf(store, name, component, query);
          } finally {
            store.close();
          }
        }),
      show: (name, component, query = {}) =>
        boundary(async () => {
          declared(name);
          const { showOf } = await import('./show.ts');
          const driver = await resolveDriver(config.store.driver);
          if (!existsSync(paths.databaseFile)) throw noSnapshot(name, query.snapshot);
          const store = openDatabase(paths, driver, { readOnly: true, onMigrated });
          try {
            return await showOf(store, name, component, query);
          } finally {
            store.close();
          }
        }),
      list: (name, type, query = {}) =>
        boundary(async () => {
          declared(name);
          const { listOf } = await import('./list.ts');
          const driver = await resolveDriver(config.store.driver);
          if (!existsSync(paths.databaseFile)) throw noSnapshot(name, query.snapshot);
          const store = openDatabase(paths, driver, { readOnly: true, onMigrated });
          try {
            return listOf(store, name, type, query);
          } finally {
            store.close();
          }
        }),
      impactOfChanges: (name, query) =>
        boundary(async () => {
          const source = declared(name);
          if (source.kind !== 'git') {
            throw new EngineError(
              'SOURCE_INVALID',
              `The source "${name}" is of the kind "${source.kind}". The changes between two commits are asked of a source of the kind "git".`,
              {
                hint: 'Name the repository with --source, and the org to ask in with --in.',
                details: { source: name, problems: [] },
              },
            );
          }
          if (query.in === name) {
            throw new EngineError(
              'SOURCE_INVALID',
              `The changes of the source "${name}" are asked about in its own snapshots, and --in names another source.`,
              {
                hint: 'Name the org or the sandbox the repository is deployed to with --in, or leave it out.',
                details: { source: name, problems: [] },
              },
            );
          }
          const { analysedSnapshot, checkImpactQuery } = await import('./impact.ts');
          const { changesOf } = await import('./changes.ts');
          checkImpactQuery(query);
          const driver = await resolveDriver(config.store.driver);
          // The two commits and the snapshot of the other source are found first, so that a name Git does not know or
          // a missing snapshot is said before any snapshot is taken. The snapshots are taken of the commits found
          // here, whatever a branch points at by then.
          const commits = {
            base: commitOfSource(paths.root, source, query.base),
            head: commitOfSource(paths.root, source, query.head),
          };
          let other: { readonly source: string; readonly snapshot: number } | null = null;
          if (query.in !== undefined) {
            declared(query.in);
            if (!existsSync(paths.databaseFile)) throw noSnapshot(query.in, undefined);
            // The command writes the database anyway, so it is opened to write, which brings an older one up to date.
            const store = openDatabase(paths, driver, { onMigrated });
            try {
              other = { source: query.in, snapshot: analysedSnapshot(store, query.in, undefined).snapshot.id };
            } finally {
              store.close();
            }
          }
          /**
           * The error of the snapshot of a commit, which names the commit. Where only the analysis failed, the snapshot
           * of the commit is stored and is the latest of the source, and the error says so itself.
           */
          const ofCommit =
            (commit: string, said: string) =>
            (error: unknown): never => {
              if (isAnalysisFailure(error) || !isEngineError(error)) throw error;
              throw new EngineError(error.code, `${said} ${error.message}`, {
                ...(error.hint === undefined ? {} : { hint: error.hint }),
                details: { ...error.details, commit },
                cause: error,
              });
            };
          const base = await takeOne(name, { ref: commits.base }).catch(
            ofCommit(commits.base, `The snapshot of the first commit, ${commits.base.slice(0, 10)}, failed.`),
          );
          // The snapshot of the first commit is stored by now, and is the latest of the source: the error says so.
          // Both commits are analysed with the definitions of one snapshot of the org the repository tracks, also where
          // another command takes a snapshot of the org in the meantime (decision record 0254).
          const wanted = definitionsWanted(declared(name));
          const used = base.analysis?.definitionsFrom?.snapshot ?? null;
          const head = await takeOne(
            name,
            { ref: commits.head },
            wanted === undefined ? undefined : { ...wanted, snapshot: used },
          ).catch(
            ofCommit(
              commits.head,
              `The snapshot of the second commit, ${commits.head.slice(0, 10)}, failed, and snapshot #${String(base.snapshot.id)} of the first commit is the latest of "${name}" now.`,
            ),
          );
          const store = openDatabase(paths, driver, { readOnly: true, onMigrated });
          try {
            return await changesOf(
              store,
              { source: name, base: base.snapshot.id, head: head.snapshot.id, in: other },
              query,
            );
          } finally {
            store.close();
          }
        }),
      compare: (first, second, query) =>
        boundary(async () => {
          declared(first.source);
          declared(second.source);
          const { compareOf } = await import('./compare.ts');
          const driver = await resolveDriver(config.store.driver);
          if (!existsSync(paths.databaseFile)) throw noSnapshot(first.source, first.snapshot);
          const store = openDatabase(paths, driver, { readOnly: true, onMigrated });
          try {
            return await compareOf(store, first, second, query);
          } finally {
            store.close();
          }
        }),
      status: () =>
        boundary(async () => {
          const { store, snapshots } = await inspectStore(paths, config, { onMigrated });
          return {
            root: paths.root,
            name: config.name,
            configFiles: existsSync(paths.localConfigFile)
              ? [SHARED_CONFIG_FILE, LOCAL_CONFIG_FILE]
              : [SHARED_CONFIG_FILE],
            store,
            sources: config.sources.map((source) => ({
              ...source,
              snapshots: snapshots === null ? null : (snapshots.get(source.name)?.count ?? 0),
              latestSnapshot: snapshots?.get(source.name)?.latest ?? null,
              unfinishedSnapshot: snapshots?.get(source.name)?.unfinished ?? null,
            })),
          };
        }),
      sources: {
        list: () => Promise.resolve([...config.sources]),
        add: (input) =>
          boundary(() => {
            let added: SourceDeclaration | undefined;
            edit((text) => {
              const result = addSourceText(text, declaration(input));
              added = result.source;
              return { shared: result.text };
            });
            if (added === undefined) throw new EngineError('INTERNAL', 'The source was not added.');
            workspaceLogger(paths).info('source.add', { source: added.name, kind: added.kind });
            return added;
          }),
        remove: (name) =>
          boundary(() => {
            edit((shared, local) => ({
              shared: removeSourceText(shared, name),
              // The login of a source that is no longer declared would make the personal file invalid.
              local: local === undefined ? undefined : unlinkLoginText(shared, local, name),
            }));
            workspaceLogger(paths).info('source.remove', { source: name });
            return { removed: name };
          }),
        link: (name, login) =>
          boundary(() => {
            const source = declared(name);
            if (source.kind === 'git') {
              throw new EngineError('SOURCE_INVALID', `The source "${name}" is of the kind "git" and has no login.`, {
                details: { source: name, problems: [] },
              });
            }
            const choice = chooseCliLogin(source, login, listCliLogins());
            if (choice.via === 'none') {
              throw new EngineError(
                'LOGIN_FAILED',
                `"${login}" is not a login of the Salesforce CLI on this machine.`,
                {
                  hint: 'The Salesforce CLI lists its logins with: sf org list. It adds one with: sf org login web --alias <alias>',
                  details: { reason: 'LOGIN_UNKNOWN', source: name },
                },
              );
            }
            const { orgId, username } = choice.login;
            if (source.orgId !== null && orgId !== null && !sameOrg(source.orgId, orgId)) {
              throw orgMismatch(source, orgId, `login "${login}"`);
            }
            edit((shared, local) => ({ local: linkLoginText(shared, local, name, login) }));
            workspaceLogger(paths).info('source.link', { source: name });
            return { source: name, login, username, orgId, declaredOrgId: source.orgId };
          }),
        check: (name) =>
          boundary(async () => {
            const source = declared(name);
            const checked = await checkSource(paths.root, source, config.logins[name], env);
            // A job in a fresh clone is the main user of this command. The log must not be the first file of a
            // data folder that Git does not ignore yet.
            ensureDataDir(paths);
            workspaceLogger(paths).info('source.check', {
              source: name,
              kind: checked.kind,
              ...(checked.kind === 'git' ? { complete: checked.complete } : { via: checked.login.via }),
            });
            return checked;
          }),
      },
    };
  });
}

const TEMPLATE = (
  name: string,
): string => `# orglens.toml: the shared configuration of this OrgLens workspace. Commit this file.
# It never holds a password, a token or a key. Personal settings go in ${LOCAL_CONFIG_FILE}.

schema_version = 1

[workspace]
name = ${JSON.stringify(name)}

# Sources are the orgs, sandboxes and repository folders that OrgLens reads.
# Add one with "orglens source add", or write it here:
#
# [sources.prod]
# kind = "org"
# org_id = "00D000000000000AAA"
`;

/**
 * Makes a folder a workspace, or completes one.
 *
 * In a folder without `orglens.toml` it writes that file and the data
 * folder. In a folder that has one (a fresh clone of a repository that
 * carries it) it only creates what is missing in the data folder, and never
 * touches the configuration.
 */
export function initWorkspace(options: InitOptions): Promise<InitResult> {
  return boundary(() => createWorkspace(options));
}

/** The path with its links resolved, as far as it exists. */
function realPath(path: string): string {
  const rest: string[] = [];
  let existing = resolve(path);
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return resolve(path);
    rest.unshift(basename(existing));
    existing = parent;
  }
  return join(realpathSync(existing), ...rest);
}

async function createWorkspace(options: InitOptions): Promise<InitResult> {
  const env = options.env ?? process.env;
  const paths = workspacePaths(options.dir);
  const created: string[] = [];
  const existing = isFile(paths.configFile);

  if (existing && options.name !== undefined) {
    throw new EngineError(
      'WORKSPACE_EXISTS',
      `This folder is already a workspace. Its name is set in ${SHARED_CONFIG_FILE}.`,
      {
        hint: 'Leave out the name to complete the workspace, or change the name in the file.',
        details: { root: paths.root },
      },
    );
  }

  if (!existing) {
    // The folder is looked at where it really is. Reached through a link, it can lie inside a workspace.
    const outer = searchWorkspaceRoot(dirname(realPath(paths.root)));
    if (outer !== null) {
      throw new EngineError('WORKSPACE_EXISTS', `This folder is inside the workspace at ${outer}.`, {
        hint: 'One workspace covers all folders below it. Declare the sources there.',
        details: { root: outer },
      });
    }
    // Control characters cannot be part of a name, and a name has at most 64 characters.
    const fallback = basename(paths.root)
      .replace(/\p{Cc}/gu, '')
      .slice(0, 64);
    const name = options.name ?? (fallback.trim() === '' ? 'workspace' : fallback);
    const text = TEMPLATE(name);
    // Everything that can be wrong is found before the first file is written: the name, a personal file that is
    // already there, and the environment.
    const local = isFile(paths.localConfigFile) ? readText(paths.localConfigFile, LOCAL_CONFIG_FILE) : undefined;
    if (typeof local === 'object') throw invalidConfig([local]);
    const check = readConfig({ shared: text, local, env });
    if (!check.ok) {
      const ofName = check.diagnostics.find((one) => one.file === SHARED_CONFIG_FILE);
      if (ofName === undefined) throw invalidConfig(check.diagnostics);
      // The file does not exist yet, so its line numbers would mean nothing to the reader.
      throw new EngineError('CONFIG_INVALID', `The name cannot be used. ${ofName.message}`, {
        details: { name, diagnostics: diagnosticsJson(check.diagnostics) },
      });
    }
    mkdirSync(paths.root, { recursive: true });
    writeFileSync(paths.configFile, text, { flag: 'wx' });
    created.push(SHARED_CONFIG_FILE);
  }

  const config = loadConfig(paths, env);
  if (ensureDataDir(paths)) created.push(IGNORE_FILE);
  const hadDatabase = existsSync(paths.databaseFile);
  let migrated: StoreMigration | null = null;
  openDatabase(paths, await resolveDriver(config.store.driver), {
    onMigrated: (migration) => {
      migrated = migration;
    },
  }).close();
  if (!hadDatabase) created.push(DATABASE_FILE);

  workspaceLogger(paths).info('workspace.init', { created, existing });
  return { root: paths.root, created, existing, migrated };
}
