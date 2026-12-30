/**
 * Taking a snapshot of a source, and reporting what a snapshot covers.
 *
 * A snapshot of a Git source is written in one transaction: it is in the
 * database with all its files, or not at all. A snapshot of an org is
 * written chunk by chunk (`org-snapshot.ts`). A reading that could not get
 * everything is stored as `partial`, with an issue for each thing that is
 * missing, so that an incomplete picture is never taken for a complete one.
 *
 * A snapshot that is stored is analysed (`analysis.ts`). The analysis is a
 * second step with a transaction of its own: if it fails, the snapshot stays.
 */
import { createHash } from 'node:crypto';
import type { GitSource } from '../core/config/config.ts';
import { EngineError, type JsonValue } from '../core/errors.ts';
import { engineVersion } from '../core/version.ts';
import { hiddenCodeOf, type HiddenCode } from '../engines/warnings.ts';
import { readLocalSource, type LocalReading } from '../sources/local.ts';
import { byCodeUnit, pathDetails, systemCode } from '../sources/tree.ts';
import { PARTS_NOTE } from '../store/analysis.ts';
import { readDescriptionReading, readObjectList } from '../store/descriptions.ts';
import type { Store } from '../store/open.ts';
import { countPackaged } from '../store/packages.ts';
import {
  addCoverage,
  addIssue,
  addSnapshotFile,
  ensureSource,
  finishSnapshot,
  hidesCode,
  insertSnapshot,
  listSnapshots,
  readCoverage,
  readIssues,
  readSnapshot,
  snapshotFileDigests,
  type SnapshotIssue as RecordedIssue,
  type StoredIssue,
} from '../store/snapshots.ts';
import {
  analyseStored,
  analysisReport,
  crossCheckReport,
  type AnalysisReport,
  type CrossCheckReport,
} from './analysis.ts';

export interface SnapshotInfo {
  readonly id: number;
  /** The name of the source. */
  readonly source: string;
  readonly kind: 'org' | 'sandbox' | 'git';
  /**
   * - `complete`: everything the source holds was read.
   * - `partial`: something is missing. The issues of severity `error` say what.
   * - `running`, `failed`: a snapshot of an org that has not ended, or that ended without a result.
   */
  readonly status: 'running' | 'complete' | 'partial' | 'failed';
  readonly startedAt: string;
  readonly finishedAt: string | null;
  /** The version of the engine that took it. */
  readonly engineVersion: string;
  /** The version of the Metadata API an org was read with, such as `66.0`. Null for a Git source. */
  readonly apiVersion: string | null;
  /** The commit whose content a snapshot of a Git source holds, if it holds exactly that. */
  readonly commit: string | null;
  readonly files: number;
  /** The size of the files together, in bytes. */
  readonly bytes: number;
  /**
   * The snapshot of the same source whose files this snapshot of an org took over for the components the org lists
   * as unchanged since (decision record 0133). `null` where that one was deleted since, and where it refreshes none: with `full`, for the first snapshot of
   * a source, where the snapshot before is of another org or version, and for a Git source.
   */
  readonly refreshedFrom: number | null;
  /** How many components the org listed whose files were taken over from that snapshot. */
  readonly takenOver: number;
}

export interface TypeCoverage {
  /** The metadata type, as Salesforce names it. */
  readonly type: string;
  /** How many components of the type the source says it has. */
  readonly listed: number;
  /** How many of them are in the snapshot with all their files. */
  readonly retrieved: number;
  /**
   * How many components of the type the analysis read. It counts what the analysis found, so it can be more
   * than `retrieved`: a part inside the file of another component, such as a field in the file of its object,
   * and a component that came back although the source had not listed it. `0` for a type that no analyser
   * reads yet, and for a snapshot that was not analysed.
   */
  readonly analysed: number;
  /**
   * - `ok`: the source said which components of the type it has.
   * - `failed`: an org refused to say. `listed` counts what it had said before it refused, and the true number
   *   is not known.
   * - `unlistable`: Salesforce never lists components of this type, and they are not read yet.
   * - `excluded`: the configuration of the source leaves the type out (`exclude_types`). The org was not asked
   *   which components of it there are, and none was read. `note` says which type the configuration names.
   */
  readonly listing: 'ok' | 'failed' | 'unlistable' | 'excluded';
  readonly note: string | null;
  /**
   * How many of the components the org listed of the type are of a managed package installed in the org, as the
   * org says (decision record 0076). Always `0` for a snapshot of a repository.
   */
  readonly packaged: number;
}

export interface SnapshotIssue {
  readonly severity: 'error' | 'warning' | 'info';
  /** A stable code in upper case. */
  readonly code: string;
  readonly message: string;
  /**
   * - `read`: observed while the source was read. An error of this step makes the snapshot `partial`.
   * - `analysis`: observed by the analysis. An error of this step makes the analysis incomplete.
   */
  readonly stage: 'read' | 'analysis';
  /** The key of the component the issue is about, if it is about one. */
  readonly component: string | null;
  readonly details: Readonly<Record<string, JsonValue>>;
}

/**
 * What a snapshot holds, per metadata type, what its analysis found, and everything that was observed while
 * it was taken and analysed.
 */
export interface CoverageReport {
  readonly snapshot: SnapshotInfo;
  /** Sorted by type. */
  readonly types: readonly TypeCoverage[];
  /** `null`: the snapshot was not analysed. A snapshot taken by a version before the analysis existed is not. */
  readonly analysis: AnalysisReport | null;
  /**
   * What the Dependency API of Salesforce said about the org, held against the analysis. `null`: the API was
   * not asked for this snapshot. It is never asked for a snapshot of a repository.
   */
  readonly crossCheck: CrossCheckReport | null;
  /**
   * How the org described the objects of which the snapshot holds a file (decision record 0085) and those its flows
   * read (decision record 0207), and listed its objects (decision record 0168). `null`: it was not asked for this
   * snapshot. It is never asked for a snapshot of a repository.
   */
  readonly descriptions: DescriptionsReport | null;
  /** What was not read and nobody can change, which no issue of the severity `warning` is about. */
  readonly outOfReach: OutOfReach;
  /** Those of the reading first, then those of the analysis. */
  readonly issues: readonly SnapshotIssue[];
}

/**
 * What a snapshot does not hold or does not show, and what no change of the org, of the source or of its configuration
 * would make OrgLens read (decision record 0252). It is counted here, and each has an issue of the severity `info`.
 */
export interface OutOfReach {
  /**
   * The components of managed packages whose code Salesforce does not show, per type and sorted by it. What they refer to
   * is not known, or only in part, and an answer it can matter to counts them (`ImpactGaps.hiddenCode`).
   */
  readonly hiddenCode: readonly HiddenCode[];
  /**
   * What the org handed out of types that the Salesforce library OrgLens reads metadata with does not know, outside the
   * logic tier, by the types the org keeps in the folder, sorted by them. It is not in the snapshot.
   */
  readonly unknownTypes: readonly {
    readonly types: readonly string[];
    /** The files, folders and components that could not be read, each counted once, as the library names them. */
    readonly places: number;
  }[];
}

/** How an org described its objects for a snapshot (decision record 0085). */
export interface DescriptionsReport {
  /**
   * - `whole`: every object that was asked for is described.
   * - `partial`: some are not: the org did not know them, or gave no description of them.
   * - `none`: objects were asked for, and none is described.
   */
  readonly state: 'whole' | 'partial' | 'none';
  /**
   * When the first request was sent, and when the reading ended: the time of the reading is the difference. UTC, as
   * `Date.prototype.toISOString` writes it.
   */
  readonly startedAt: string;
  readonly readAt: string;
  /** The requests that were sent, with those sent again. */
  readonly requests: number;
  /**
   * The objects that were asked for: those of which the snapshot holds a file, and those its flows read that the org
   * lists (decision record 0207). A snapshot that an earlier version took asked only for the first.
   */
  readonly asked: number;
  readonly described: number;
  /** The objects the org said it does not know. */
  readonly unknown: number;
  /** The objects of which no description came, for another reason. */
  readonly failed: number;
  /** The code of the first failure, or `null`. */
  readonly code: string | null;
  /**
   * How the org listed its objects (decision record 0168). `null`: it was not asked for this snapshot, which an
   * earlier version took.
   */
  readonly list: ObjectListReport | null;
}

/** How an org listed its objects for a snapshot (decision record 0168). */
export interface ObjectListReport {
  /** `whole`: the org gave its list. `none`: it gave none, and `code` says why. */
  readonly state: 'whole' | 'none';
  /** When the request was sent, and when the reading ended. UTC, as `Date.prototype.toISOString` writes it. */
  readonly startedAt: string;
  readonly readAt: string;
  /** The requests that were sent, with those sent again. */
  readonly requests: number;
  /** How many objects the org listed. */
  readonly objects: number;
  /** The code of the failure, or `null`. */
  readonly code: string | null;
}

/** How the org described and listed its objects for a snapshot, or `null` for a snapshot it was not asked for. */
function descriptionsReport(store: Store, snapshotId: number): DescriptionsReport | null {
  const reading = readDescriptionReading(store, snapshotId);
  if (reading === undefined) return null;
  const { state, startedAt, readAt, requests, asked, unknown, failed, code } = reading;
  const listed = readObjectList(store, snapshotId);
  const list =
    listed === undefined
      ? null
      : {
          state: listed.state,
          startedAt: listed.startedAt,
          readAt: listed.readAt,
          requests: listed.requests,
          objects: listed.objects.length,
          code: listed.code,
        };
  return {
    state,
    startedAt,
    readAt,
    requests,
    asked,
    described: asked - unknown - failed,
    unknown,
    failed,
    code,
    list,
  };
}

/** The coverage of each type of a snapshot, with how many of its listed components are of a package. */
function typesOf(store: Store, snapshotId: number): TypeCoverage[] {
  const packaged = countPackaged(store, snapshotId);
  return readCoverage(store, snapshotId).map((type) => ({ ...type, packaged: packaged.get(type.type) ?? 0 }));
}

/** Whether an issue is about a file of a type that the Salesforce library does not know and the snapshot can do without. */
const isOfUnknownType = ({ stage, code, severity, details }: StoredIssue): boolean =>
  stage === 'read' &&
  code === 'RESOLVE_FAILED' &&
  severity === 'warning' &&
  details?.['tier'] === 'other' &&
  details['describedByOrg'] === true;

/** Whether an issue is about a component whose code Salesforce does not show. */
const isOfHiddenCode = ({ stage, code, severity, componentKey, details }: StoredIssue): boolean =>
  stage === 'analysis' && severity === 'warning' && componentKey !== null && hidesCode(code, details?.['path']);

/** What the issues of a snapshot say that nobody can change (decision record 0252). */
function outOfReachOf(issues: readonly StoredIssue[]): OutOfReach {
  const unknown = new Map<string, { types: string[]; places: Set<string> }>();
  for (const { details, message } of issues.filter(isOfUnknownType)) {
    const named = details?.['types'];
    const types = Array.isArray(named) ? named.map(String) : [];
    const id = JSON.stringify(types);
    const seen = unknown.get(id) ?? { types, places: new Set() };
    // An org can hand out one file with several retrieves, each of which leaves an issue about it.
    const at = details?.['at'];
    seen.places.add(typeof at === 'string' ? at : message);
    unknown.set(id, seen);
  }
  return {
    hiddenCode: hiddenCodeOf(issues.filter(isOfHiddenCode).map((issue) => issue.componentKey)),
    unknownTypes: [...unknown]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, { types, places }]) => ({ types, places: places.size })),
  };
}

/** The report of the latest finished snapshot of a source, or of the one with the given id. */
export function snapshotReport(store: Store, source: string, id?: number): CoverageReport | undefined {
  const snapshot = readSnapshot(store, source, id);
  if (snapshot === undefined) return undefined;
  const issues = readIssues(store, snapshot.id);
  const ofReading = (issue: { readonly stage: string }): boolean => issue.stage === 'read';
  return {
    snapshot: {
      id: snapshot.id,
      source: snapshot.source,
      kind: snapshot.kind,
      status: snapshot.status,
      startedAt: snapshot.startedAt,
      finishedAt: snapshot.finishedAt,
      engineVersion: snapshot.engineVersion,
      apiVersion: snapshot.apiVersion,
      commit: snapshot.gitCommit,
      files: snapshot.files,
      bytes: snapshot.bytes,
      refreshedFrom: snapshot.refreshedFrom,
      takenOver: snapshot.takenOver,
    },
    types: typesOf(store, snapshot.id),
    analysis: analysisReport(store, snapshot.id, issues),
    crossCheck: crossCheckReport(store, snapshot.id),
    descriptions: descriptionsReport(store, snapshot.id),
    outOfReach: outOfReachOf(issues),
    // The store keeps a warning for what nobody can change, as the answers judge it by. Here it is none: a warning is
    // for somebody to look at (decision record 0252). A snapshot of an earlier version reads the same way.
    issues: [...issues.filter(ofReading), ...issues.filter((issue) => !ofReading(issue))].map((issue) => ({
      severity: isOfUnknownType(issue) || isOfHiddenCode(issue) ? 'info' : issue.severity,
      code: issue.code,
      message: issue.message,
      stage: issue.stage,
      component: issue.componentKey,
      details: issue.details ?? {},
    })),
  };
}

/** The error for a source without a snapshot, or without the snapshot that was asked for. */
export function noSnapshot(source: string, id?: number): EngineError {
  return new EngineError(
    'SNAPSHOT_NOT_FOUND',
    id === undefined
      ? `There is no snapshot of the source "${source}" yet.`
      : `The source "${source}" has no snapshot ${String(id)}.`,
    {
      hint:
        id === undefined
          ? `Take one with: orglens snapshot ${source}`
          : `Every snapshot of the source is listed by: orglens snapshots list ${source}`,
      details: { source, snapshot: id ?? null },
    },
  );
}

/** The coverage of the latest snapshot of a source, or of the one with the given id. */
export function coverageOf(store: Store, source: string, id?: number): CoverageReport {
  const found = snapshotReport(store, source, id);
  if (found === undefined) throw noSnapshot(source, id);
  return found;
}

/** One snapshot of the list of every snapshot the database holds (decision record 0135). */
export interface ListedSnapshot {
  /** The number of the snapshot, which `--snapshot` and `source@number` take. */
  readonly id: number;
  /** The name of the source. */
  readonly source: string;
  readonly kind: 'org' | 'sandbox' | 'git';
  /** False where `orglens.toml` no longer declares the source. Its snapshots stay in the database. */
  readonly declared: boolean;
  /** As in `SnapshotInfo`: `running` has not ended, and `failed` was given up. */
  readonly status: 'running' | 'complete' | 'partial' | 'failed';
  readonly startedAt: string;
  readonly finishedAt: string | null;
  /** The version of the engine that took it. */
  readonly engineVersion: string;
  /** The version of the Metadata API an org was read with. `null` for a Git source. */
  readonly apiVersion: string | null;
  /**
   * The id of the org it was read from. `null` for a Git source, and for a snapshot of an org whose source named no org
   * when the database was brought to schema 16 (decision record 0116).
   */
  readonly orgId: string | null;
  /** The commit whose content a snapshot of a Git source holds, if it holds exactly that. */
  readonly commit: string | null;
  /** The snapshot of the same source that this snapshot of an org refreshed, or `null` (decision record 0133). */
  readonly refreshedFrom: number | null;
  /**
   * True for the latest snapshot of its source that ended complete or partial: the one `coverage`, `impact`, `access`,
   * `analyse` and `compare` read where no number is given.
   */
  readonly latest: boolean;
  /** The analysis the snapshot has, or `null` where it has none. */
  readonly analysis: {
    readonly engineVersion: string;
    readonly analysedAt: string;
    readonly components: number;
    readonly references: number;
  } | null;
}

export interface SnapshotList {
  /** In the order of their numbers, which is the order they were begun in. */
  readonly snapshots: readonly ListedSnapshot[];
}

/**
 * Every snapshot the database holds, or every snapshot of one source, with whether `orglens.toml` still declares its
 * source.
 */
export function snapshotList(store: Store, declared: ReadonlySet<string>, source?: string): SnapshotList {
  return {
    snapshots: listSnapshots(store, source).map((snapshot) => ({
      id: snapshot.id,
      source: snapshot.source,
      kind: snapshot.kind,
      declared: declared.has(snapshot.source),
      status: snapshot.status,
      startedAt: snapshot.startedAt,
      finishedAt: snapshot.finishedAt,
      engineVersion: snapshot.engineVersion,
      apiVersion: snapshot.apiVersion,
      orgId: snapshot.orgId,
      commit: snapshot.gitCommit,
      refreshedFrom: snapshot.refreshedFrom,
      latest: snapshot.latest,
      analysis: snapshot.analysis,
    })),
  };
}

const now = (): string => new Date().toISOString();

/** What reading every file of a source once has shown. */
interface FilesRead {
  /** Everything that was observed: what the reading of the source found, then what was found here. */
  readonly issues: RecordedIssue[];
  /** The files that were listed and could not be read. */
  readonly unreadable: ReadonlySet<string>;
  /** True if folders that named a commit no longer hold exactly that commit. */
  readonly moved: boolean;
}

/**
 * Reads every file of a source once and hands each content on. This is
 * what a snapshot stores, and what a check of the source goes through
 * without storing anything.
 */
export function readEveryFile(reading: LocalReading, each: (path: string, content: Uint8Array) => void): FilesRead {
  const issues: RecordedIssue[] = reading.issues.map((issue) => ({
    ...issue,
    componentKey: null,
    details: issue.details ?? null,
  }));
  const unreadable = new Set<string>();
  const changed: string[] = [];
  for (const path of reading.tree.files) {
    try {
      const content = reading.tree.read(path);
      // The file was compared with the commit earlier and is read again here. What is handed on decides.
      if (reading.holds?.(path, content) === false) changed.push(path);
      each(path, content);
    } catch (error) {
      // A file that was listed and cannot be read: it was deleted in the meantime, or may not be read.
      if (error instanceof EngineError) throw error;
      unreadable.add(path);
      const reason = systemCode(error);
      issues.push({
        severity: 'error',
        code: 'FILE_UNREADABLE',
        // The message of the system names the file by its path on this machine, so only its code is kept.
        message: `${path} could not be read${reason === null ? '' : ` (${reason})`}.`,
        componentKey: null,
        details: { path, reason },
      });
    }
  }

  // Folders that named a commit hold it only if every file that was read is still the file of the commit.
  const moved = reading.holds !== null && (changed.length > 0 || unreadable.size > 0);
  if (moved) {
    const count = changed.length + unreadable.size;
    issues.push({
      severity: 'info',
      code: 'CHANGED_WHILE_READ',
      message: `The snapshot names no commit: ${String(count)} ${count === 1 ? 'file was' : 'files were'} changed or removed while the snapshot was taken.`,
      componentKey: null,
      details: pathDetails([...changed, ...unreadable].sort(byCodeUnit)),
    });
  }
  return { issues, unreadable, moved };
}

/**
 * The report of `snapshot`: that of the snapshot it took, or of the latest one where a Git source held what that one
 * holds and no snapshot was taken (decision record 0215).
 */
export interface SnapshotReport extends CoverageReport {
  /**
   * True where the source, of the kind `git`, held what its latest snapshot holds: the same commit, files of the same
   * paths and contents, and the same issues of the reading. No snapshot was taken, and the report is of that one,
   * which was analysed again. Always false for an org or a sandbox.
   */
  readonly unchanged: boolean;
}

/** How many components of each type a reading lists and holds with every file, sorted by type. */
function countsOf(
  reading: LocalReading,
  unreadable: ReadonlySet<string>,
): { type: string; listed: number; retrieved: number }[] {
  const types = new Map<string, { listed: number; retrieved: number }>();
  for (const component of reading.components) {
    const count = types.get(component.type) ?? { listed: 0, retrieved: 0 };
    types.set(component.type, count);
    count.listed += 1;
    if (!component.files.some((file) => unreadable.has(file))) count.retrieved += 1;
  }
  return [...types].map(([type, count]) => ({ type, ...count })).sort((a, b) => byCodeUnit(a.type, b.type));
}

/**
 * The latest snapshot of a Git source, where what was read now is what it holds: read by this version of OrgLens, with
 * the same layout, the same commit, files of the same paths and contents, the same issues of the reading and the same
 * components of each type (decision record 0215). The files are read to tell, but only where the commit is the same.
 */
function sameAsLatest(store: Store, source: string, reading: LocalReading): number | undefined {
  const latest = readSnapshot(store, source);
  if (latest?.kind !== 'git' || latest.engineVersion !== engineVersion() || latest.gitCommit !== reading.commit) {
    return undefined;
  }
  if (JSON.stringify(latest.layout) !== JSON.stringify(reading.layout)) return undefined;
  const held = snapshotFileDigests(store, latest.id);
  if (held.size !== reading.tree.files.length || reading.tree.files.some((path) => !held.has(path))) return undefined;
  const differing = new Set<string>();
  const read = readEveryFile(reading, (path, content) => {
    if (differing.size === 0 && held.get(path) !== createHash('sha256').update(content).digest('hex')) {
      differing.add(path);
    }
  });
  if (differing.size > 0 || read.unreadable.size > 0 || (read.moved ? null : reading.commit) !== latest.gitCommit) {
    return undefined;
  }
  const said = (issues: readonly RecordedIssue[]): string =>
    JSON.stringify(issues.map(({ severity, code, message, details }) => [severity, code, message, details ?? null]));
  const issues = readIssues(store, latest.id).filter((issue) => issue.stage === 'read');
  if (said(issues) !== said(read.issues)) return undefined;
  // The rows that an analysis adds for the types it found inside the files of others are not of the reading.
  const types = readCoverage(store, latest.id)
    .filter(({ listed, retrieved, note }) => !(listed === 0 && retrieved === 0 && note === PARTS_NOTE))
    .map(({ type, listed, retrieved }) => ({ type, listed, retrieved }));
  if (JSON.stringify(types) !== JSON.stringify(countsOf(reading, read.unreadable))) return undefined;
  return latest.id;
}

/**
 * Reads a Git source and stores what was read as a new snapshot. Where the source holds what its latest snapshot
 * holds, no snapshot is taken: the latest one is analysed again, and its report says so (`unchanged`, decision record
 * 0215). `full` takes a new snapshot all the same.
 *
 * `openStore` is called once the source has been read, so a source that
 * cannot be read leaves the database as it was.
 */
export async function takeSnapshot(
  workspaceRoot: string,
  source: GitSource,
  openStore: () => Store,
  options: { readonly full?: boolean | undefined } = {},
): Promise<SnapshotReport> {
  const startedAt = now();
  const reading = await readLocalSource(workspaceRoot, source);

  const store = openStore();
  try {
    const same = options.full === true ? undefined : sameAsLatest(store, source.name, reading);
    if (same !== undefined) {
      // A build of OrgLens can analyse what the one before analysed otherwise, under the same version.
      await analyseStored(store, source.name, { id: same, kind: 'git', layout: reading.layout });
      store.checkpoint();
      const report = snapshotReport(store, source.name, same);
      if (report === undefined) throw new EngineError('INTERNAL', 'The latest snapshot cannot be found.');
      return { ...report, unchanged: true };
    }
    const id = store.write(() => {
      const sourceId = ensureSource(store, { name: source.name, kind: source.kind, createdAt: startedAt });
      const snapshotId = insertSnapshot(store, {
        sourceId,
        // Set for good below, in the same transaction.
        status: 'running',
        startedAt,
        finishedAt: null,
        engineVersion: engineVersion(),
        orgId: null,
        gitCommit: null,
        layout: reading.layout,
      });

      const read = readEveryFile(reading, (path, content) => {
        addSnapshotFile(store, snapshotId, path, content);
      });
      const { issues, unreadable, moved } = read;

      for (const count of countsOf(reading, unreadable)) {
        addCoverage(store, snapshotId, { ...count, analysed: 0, listing: 'ok', note: null });
      }
      for (const issue of issues) addIssue(store, snapshotId, issue);

      const complete = !issues.some((issue) => issue.severity === 'error');
      finishSnapshot(store, snapshotId, {
        status: complete ? 'complete' : 'partial',
        finishedAt: now(),
        gitCommit: moved ? null : reading.commit,
      });
      return snapshotId;
    });
    await analyseStored(store, source.name, { id, kind: 'git', layout: reading.layout });
    // A snapshot is a large write. The log is moved into the database file now, not by a later reader.
    store.checkpoint();
    const taken = snapshotReport(store, source.name, id);
    if (taken === undefined) throw new EngineError('INTERNAL', 'The snapshot was stored and cannot be found.');
    return { ...taken, unchanged: false };
  } finally {
    store.close();
  }
}
