/**
 * Taking a snapshot of an org or a sandbox.
 *
 * The org is asked what it holds (the inventory), the components are
 * retrieved by name in chunks, and the files of each chunk are stored as
 * soon as they arrive. The database says at every moment how far the
 * snapshot is: a snapshot that was interrupted, by a closed laptop or a
 * network that went away, is picked up by the next run where it stopped.
 *
 * The snapshot is measured against the inventory, and judged over the logic
 * tier (`core/tiers.ts`, decision record 0046). Whatever the org listed of
 * a type of that tier and did not hand out, and every such type it refused
 * to list, is an issue of severity `error`, and the snapshot is `partial`.
 * The same in another type is a warning, and the snapshot stays `complete`.
 *
 * Only metadata is read. Nothing here queries records.
 */
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { OrgSource, SandboxSource } from '../core/config/config.ts';
import { EngineError, isEngineError, type JsonValue } from '../core/errors.ts';
import { buildKey, foldName } from '../core/keys.ts';
import { tierOf, tierOfAny, type Tier } from '../core/tiers.ts';
import { engineVersion } from '../core/version.ts';
import { flowsNotNamed } from '../engines/cross-check.ts';
import {
  DEFAULT_CHUNK_BYTES,
  DEFAULT_CHUNK_WEIGHT,
  membersOf,
  partsWithOwnFiles,
  planChunks,
  RETRIEVE_DEPENDENT_PARTS,
  RETRIEVE_DEPENDENT_TYPES,
  splitMembers,
  type WeighedMember,
} from '../sources/chunks.ts';
import {
  dependencyLimits,
  readDependencies,
  readFlowVersions,
  type DependencyLimits,
  type DependencyQuery,
  type DependencyReading,
  type DependencyStop,
  type FlowVersionReading,
} from '../sources/dependency-api.ts';
import { takeInventory, type NotExcluded } from '../sources/inventory.ts';
import {
  DEFAULT_LIMITS,
  isAboutTheOrg,
  metadataApi,
  MetadataRequestError,
  notFoundIn,
  type MetadataApi,
  type MetadataApiLimits,
  type RetrieveState,
} from '../sources/metadata-api.ts';
import { sameOrg } from '../sources/logins.ts';
import { loginFailed, saidBy, unreachable } from '../sources/org-errors.ts';
import { describeObjects, listObjects, type DescribeLimits, type DescriptionReading } from '../sources/describe.ts';
import { connectToOrg, type OrgSession } from '../sources/org.ts';
import { foldersUnderName, pathUnderName, unpackRetrieve, type Unpacked } from '../sources/retrieved.ts';
import { byCodeUnit } from '../sources/tree.ts';
import { readListedIds, writeDependencies, writeFlowVersions, type ListedId } from '../store/dependencies.ts';
import { objectsWithFiles, readObjectList, writeDescriptions, writeObjectList } from '../store/descriptions.ts';
import {
  addChunk,
  addChunks,
  addInventory,
  chunkEnded,
  chunkForgotten,
  chunkStarted,
  countChunks,
  countInventory,
  countTakenOver,
  heldComponents,
  heldUnderListedName,
  heldNames,
  isListed,
  isRetrieved,
  listedComponents,
  markNoLongerHeld,
  markNotRetrieved,
  markNotTakenOver,
  markRetrieved,
  markTakenOver,
  sizesOf,
  missingComponents,
  missingPartsOf,
  nextChunk,
  refreshCoverage,
  retrievedComponents,
  splitChunk,
  unlistedComponents,
  type Chunk,
  type ChunkMember,
  type FoundUnderAnotherName,
  type OtherNameRule,
} from '../store/journal.ts';
import type { Store } from '../store/open.ts';
import { missingOfPackages } from '../store/packages.ts';
import {
  addCoverage,
  addIssue,
  checkSource,
  ensureSource,
  finishSnapshot,
  insertSnapshot,
  putSnapshotFile,
  readCoverage,
  readIssues,
  readIssuesOf,
  readRunningSnapshot,
  readSnapshot,
  removeIssues,
  removeIssuesWhere,
  removeSnapshotFile,
  rewriteIssues,
  snapshotFilesBelow,
  snapshotTree,
  snapshotTreeBelow,
  takeOverFiles,
} from '../store/snapshots.ts';
import { analyseStored } from './analysis.ts';
import { objectsFlowsRead } from './flow-objects.ts';
import { activeVersionIn, flowPath, flowsNotActive, versionName, type FlowToFetch } from './flow-versions.ts';
import type { WorkspacePaths } from './layout.ts';
import {
  keptDependencies,
  retrievedApart,
  snapshotBefore,
  takenOverSince,
  type AccessRetrievedWhy,
  type AccessSince,
  type KeptRows,
  type NothingKept,
  type NotRefreshed,
  type SnapshotBefore,
  type Unchanged,
} from './refresh.ts';
import { holdLock, type SnapshotLockOptions } from './snapshot-lock.ts';
import { snapshotReport, type CoverageReport } from './snapshot.ts';

type Environment = Readonly<Record<string, string | undefined>>;

/**
 * What a snapshot of an org is doing, told while it is taken.
 *
 * - `connected`: the login worked. `apiVersion` is the version the org is read with.
 * - `listing`: the org is asked what it holds. `done` of `total` requests are answered. `total` grows while
 *   folders are found.
 * - `planned`: the inventory is stored. The snapshot has a number and a number of chunks to retrieve. A refresh names
 *   the snapshot before and how many components it takes over from it.
 * - `resumed`: a snapshot that was interrupted is continued. `done` of its `chunks` are stored already.
 * - `retrieved`: a chunk is stored. `chunks` grows when a chunk has to be split.
 * - `access`: every chunk is stored. The profiles, permission sets, groups and muting permission sets are retrieved
 *   again, with what they can give access to. It comes once, before the first retrieve, and not where the org lists
 *   none of them.
 * - `cross-checking`: every chunk is done. The org is asked what its Dependency API knows about references.
 *   It comes once before the first request, and then after every query, with the requests sent and the
 *   different rows read so far. Where the reading stopped because the org could not be reached, it comes again after
 *   the descriptions with `again`, for the second reading (decision record 0212).
 * - `describing`: the org is asked to describe the objects of which the snapshot holds a file, and those its flows
 *   read that the org lists (decision record 0207). `done` of `total` objects are done. It comes once before the first
 *   request, and then after every object.
 * - `analysing`: the snapshot has ended. Its files are analysed now.
 */
export type SnapshotProgress =
  | { readonly step: 'connected'; readonly apiVersion: string }
  | { readonly step: 'listing'; readonly done: number; readonly total: number }
  /**
   * `refreshes`: the snapshot whose files are taken over for the `takenOver` components the org lists unchanged since,
   * or `null` where the snapshot refreshes none (decision record 0133).
   */
  | {
      readonly step: 'planned';
      readonly snapshot: number;
      readonly components: number;
      readonly chunks: number;
      readonly refreshes: number | null;
      readonly takenOver: number;
    }
  | { readonly step: 'resumed'; readonly snapshot: number; readonly done: number; readonly chunks: number }
  | { readonly step: 'retrieved'; readonly snapshot: number; readonly done: number; readonly chunks: number }
  /**
   * Every chunk is stored, and the `components` profiles, permission sets, groups and muting permission sets and the
   * `translations` translations are retrieved again with the `granted` components they can give access to or
   * translate (decision records 0126 and 0161), and the `settings` settings of profiles with the profiles (decision
   * record 0178). Not sent where nothing is asked for: a refresh that took the four types over and finds no translation
   * and no setting of a profile (decision record 0177).
   */
  | {
      readonly step: 'access';
      readonly snapshot: number;
      readonly components: number;
      readonly translations: number;
      readonly granted: number;
      readonly settings: number;
    }
  /** Every chunk is stored, and the active versions of `flows` flows are asked for by their numbers. */
  | { readonly step: 'flow-versions'; readonly snapshot: number; readonly flows: number }
  /**
   * The Dependency API is asked, with the requests and rows so far. `again`: it is asked once more, after the
   * descriptions, since the first reading stopped where the org could not be reached (decision record 0212).
   */
  | {
      readonly step: 'cross-checking';
      readonly snapshot: number;
      readonly requests: number;
      readonly rows: number;
      readonly again?: boolean;
    }
  | { readonly step: 'describing'; readonly snapshot: number; readonly done: number; readonly total: number }
  | { readonly step: 'analysing'; readonly snapshot: number };

/** The numbers a snapshot of an org works with. A test sets them to make things happen that are rare. */
export interface OrgSnapshotTuning {
  /** The weight a chunk is filled up to (`sources/chunks.ts`). */
  readonly chunkWeight: number;
  /** The bytes a chunk is filled up to, of the members whose sizes are known (`sources/chunks.ts`). */
  readonly chunkBytes: number;
  /**
   * Whether the chunks are planned by the sizes of the latest snapshot of the source (decision record 0165). The step
   * `chunks` of "Live org" plans each of its snapshots by the estimates, so that two of them ask for the same components
   * in the same retrieves.
   */
  readonly sizedChunks: boolean;
  /** The pause before the state of a retrieve is asked for the first time. It doubles up to `pollMaxMs`. */
  readonly pollFirstMs: number;
  readonly pollMaxMs: number;
  /** How long this process waits for one retrieve to end. */
  readonly jobMs: number;
  /** After this many retrieves in a row that failed, the snapshot stops and can be resumed. */
  readonly failuresInARow: number;
  /**
   * How often a retrieve is started in all, when its job gives no result: Salesforce no longer knows it, or it
   * never ends. Also how often the start of a retrieve is asked for when the org refuses it, with a pause of
   * `pollMaxMs` in between.
   */
  readonly startsPerChunk: number;
  /** At most this many active versions of flows are asked for in one retrieve (decision record 0062). */
  readonly flowsPerRetrieve: number;
  readonly requests: MetadataApiLimits;
  /** The numbers the Dependency API is read with (`sources/dependency-api.ts`). */
  readonly dependencies: Partial<DependencyLimits>;
  /** The numbers the descriptions of the objects are read with (`sources/describe.ts`). */
  readonly descriptions: Partial<DescribeLimits>;
}

const DEFAULT_TUNING: OrgSnapshotTuning = {
  chunkWeight: DEFAULT_CHUNK_WEIGHT,
  chunkBytes: DEFAULT_CHUNK_BYTES,
  sizedChunks: true,
  pollFirstMs: 250,
  pollMaxMs: 5_000,
  jobMs: 30 * 60_000,
  // Halving a chunk of 3,000 members down to the one that fails takes 12 failures in a row.
  failuresInARow: 20,
  startsPerChunk: 3,
  flowsPerRetrieve: 100,
  requests: DEFAULT_LIMITS,
  dependencies: {},
  descriptions: {},
};

export interface OrgSnapshotJob {
  readonly paths: WorkspacePaths;
  readonly source: OrgSource | SandboxSource;
  /** The login the personal file names for the source, if it names one. */
  readonly linked: string | undefined;
  readonly env: Environment;
  /** Called once the org has accepted the login, so that a login that fails leaves the database as it was. */
  readonly openStore: () => Store;
  /** True to give up a snapshot that was interrupted and start a new one. */
  readonly restart?: boolean | undefined;
  /**
   * True to retrieve every component. By default a new snapshot refreshes the one before, where it can: it takes over
   * the files of what the org lists unchanged since (decision record 0133).
   */
  readonly full?: boolean | undefined;
  /** False to leave the Dependency API of the org unasked. Default: it is asked. */
  readonly crossCheck?: boolean | undefined;
  readonly onProgress?: ((event: SnapshotProgress) => void) | undefined;
  /** What the lock of the source tells, for the log of the workspace (issue 49). */
  readonly lock?: SnapshotLockOptions | undefined;
  readonly tuning?: Partial<OrgSnapshotTuning> | undefined;
}

/**
 * The types whose components hold the access to other components, sorted. Salesforce hands out such a component
 * with the access to the components of the same retrieve only, so what a chunk gets of it is a part. After the
 * chunks they are retrieved again in a retrieve of their own (decision records 0105 and 0126).
 */
const ACCESS_TYPES: readonly string[] = ['MutingPermissionSet', 'PermissionSet', 'PermissionSetGroup', 'Profile'];
/**
 * What they can give access to, which the retrieve of their own asks for with them: the types record 0105 lists, a
 * custom metadata type and a custom setting being objects, and the page layouts a profile assigns (decision record
 * 0126).
 */
const GRANTED_TYPES: readonly string[] = [
  'ApexClass',
  'ApexPage',
  'CustomApplication',
  'CustomObject',
  'CustomPermission',
  'CustomTab',
  'Flow',
  'Layout',
  'RecordType',
];
/**
 * What the retrieve of their own asks for besides, though no entry names it: the definition of each flow. A profile
 * came back with no entry `flowAccesses` from a retrieve that held the flows without their definitions, in runs 39 and
 * 43 of "Live org", and with its entries from one that held them too, in run 44, as an issue of the Salesforce command
 * line reports (decision record 0128).
 */
const BESIDE_TYPES: readonly string[] = ['FlowDefinition'];
/**
 * What a refresh needs the org to list as it did for the snapshot before, to take over the components of the four
 * types (decision record 0177), sorted: what they can give access to, the fields, whose entries a profile holds with
 * its object, the definitions of flows, and the installed packages, also by their dates.
 */
const WATCHED_TYPES: readonly string[] = [...GRANTED_TYPES, ...BESIDE_TYPES, 'CustomField', 'InstalledPackage'].sort(
  byCodeUnit,
);
/** Those of `WATCHED_TYPES` whose components a refresh watches by their dates too: an upgrade of a package moves it. */
const WATCHED_BY_DATE: readonly string[] = ['InstalledPackage'];
const ACCESS_NOTE = 'Holds only a part of the access settings.';
/**
 * The translations the org lists, sorted: the types of `RETRIEVE_DEPENDENT_TYPES` that are no part of another.
 * Salesforce hands out a translation with only the entries of the components of the same retrieve, as it hands out a
 * profile, so the retrieve of the access components asks for them again with what they translate (decision record
 * 0161). The translation of a field comes as a part of the translation of its object.
 */
const TRANSLATION_TYPES: readonly string[] = [...RETRIEVE_DEPENDENT_TYPES]
  .filter((type) => !RETRIEVE_DEPENDENT_PARTS.has(type))
  .sort(byCodeUnit);
/**
 * What a translation can translate, which its retrieve asks for with it, sorted: the applications, labels, objects with
 * their fields, record types, validation rules, field sets and links, links of pages, tabs, flows, value sets, page
 * layouts, actions, report types, s-controls, and the files of workflow rules, whose tasks the translation of an object
 * names. The definitions of flows of `BESIDE_TYPES` go with them too (decision record 0161).
 */
const TRANSLATED_TYPES: readonly string[] = [
  'CustomApplication',
  'CustomLabel',
  'CustomObject',
  'CustomPageWebLink',
  'CustomTab',
  'Flow',
  'GlobalValueSet',
  'Layout',
  'QuickAction',
  'RecordType',
  'ReportType',
  'Scontrol',
  'StandardValueSet',
  'Workflow',
];
const TRANSLATION_NOTE = 'May hold only the entries of what its chunk asked for.';
/**
 * The settings of a profile the org lists, sorted: its password policy and its settings of a session. Runs 45 and 65 of
 * "Live org" showed one of each come back otherwise from a chunk that did not hold the profiles, so a snapshot of an
 * org asks for them again with every profile it holds, and keeps only them (decision record 0178).
 */
const PROFILE_SETTING_TYPES: readonly string[] = ['ProfilePasswordPolicy', 'ProfileSessionSetting'];
const SETTINGS_NOTE = 'May be held as its chunk gave it, without the profiles.';
/**
 * The type of what a translation of one component translates, by the type of the translation. Such a translation is
 * named after it, `Name-language`, and is kept from a retrieve only where it came back with it (decision record 0161).
 */
const TRANSLATION_OF: Readonly<Record<string, string>> = {
  CustomObjectTranslation: 'CustomObject',
  GlobalValueSetTranslation: 'GlobalValueSet',
  StandardValueSetTranslation: 'StandardValueSet',
};
/** The translation that holds the translations of the fields of its object, each a file in its folder. */
const WITH_PARTS = 'CustomObjectTranslation';

/**
 * Whether a problem of a retrieve, or a file that belongs to no component, is of a translation: a problem of the
 * translation or of a translation of a field of it, one of its files, or a path through its folder or a file named
 * after it, in the form of a project or of the retrieve (decision record 0161).
 */
function isOfTranslation(
  at: string,
  component: { readonly type: string; readonly fullName: string; readonly files: readonly string[] },
): boolean {
  const name = component.fullName;
  if (at === `${component.type} ${name}`) return true;
  if ([...RETRIEVE_DEPENDENT_PARTS].some((part) => at.startsWith(`${part} ${name}.`))) return true;
  if (component.files.includes(at)) return true;
  return at.split('/').some((segment) => segment === name || segment.startsWith(`${name}.`));
}

/** At most this many names or messages are listed in the details of one issue. The count is always exact. */
const NAMES_PER_ISSUE = 50;

const now = (): string => new Date().toISOString();
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const plural = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;
const minutes = (ms: number): string => plural(Math.round(ms / 60_000), 'minute', 'minutes');
/** `a`, `a and b`, `a, b and c`. */
const andList = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;

/** What Salesforce said about a retrieve that failed, in one line. */
function saidAbout(state: RetrieveState): string {
  const code = state.errorCode ?? 'UNKNOWN';
  if (state.errorMessage === null) return code;
  return state.errorMessage.startsWith(code) ? state.errorMessage : `${code}: ${state.errorMessage}`;
}

/**
 * True if the org answered a request with a refusal that is about what was asked for, not about the org as a
 * whole. The snapshot goes on with its other requests.
 */
const isRefusal = (error: unknown): error is MetadataRequestError =>
  error instanceof MetadataRequestError && error.kind === 'refused' && !isAboutTheOrg(error);

/**
 * The codes of a zip file that OrgLens could not take: one too long to be read as one text (decision record 0137),
 * and one that did not arrive and that Salesforce no longer holds, since it hands a zip file out once (decision
 * record 0221). Asking for the same retrieve again would end the same way.
 */
const ZIP_NOT_TAKEN: ReadonlySet<string | null> = new Set(['ANSWER_TOO_LARGE', 'ZIP_NOT_RECEIVED']);

/** True for an answer of the org that holds a zip file OrgLens could not take. */
const isNotTaken = (error: unknown): error is MetadataRequestError =>
  error instanceof MetadataRequestError && ZIP_NOT_TAKEN.has(error.code);

/** What the org said when it refused, with its code. */
const saidIn = (error: MetadataRequestError): string =>
  `${error.code === null ? '' : `${error.code}: `}${error.message}`;

/** True for the failure of a job that did not end in the time this process waits for one. */
const isTooSlow = (error: unknown): boolean =>
  isEngineError(error) && error.code === 'SOURCE_READ_FAILED' && error.details?.['reason'] === 'RETRIEVE_TOO_SLOW';

/** True for a failure of the file system of this machine: no permission, a full disk. It is not about the org. */
const isSystemFailure = (error: unknown): boolean => {
  const { code, syscall } = (error ?? {}) as { code?: unknown; syscall?: unknown };
  return error instanceof Error && typeof code === 'string' && typeof syscall === 'string';
};

/**
 * Turns what stopped a snapshot into the error the caller gets. With the
 * number of a snapshot that was begun, the hint says that it is resumed.
 */
function stopped(error: unknown, source: string, snapshot: number | undefined): unknown {
  let known: EngineError;
  if (isEngineError(error)) {
    known = error;
  } else if (!(error instanceof MetadataRequestError)) {
    return error;
  } else if (error.kind === 'unreachable') {
    known = unreachable(source, error.code ?? 'UNKNOWN', error);
  } else if (error.kind === 'session') {
    known = loginFailed(
      'SESSION_EXPIRED',
      source,
      `The org of the source "${source}" no longer accepts the login, and it could not be renewed.`,
      { hint: 'Log in again.', cause: error },
    );
  } else {
    known = new EngineError(
      'SOURCE_READ_FAILED',
      `The org of the source "${source}" refused a request for its metadata. ${error.code === null ? '' : `${error.code}: `}${error.message}`,
      { details: { reason: 'REQUEST_REFUSED', source, code: error.code }, cause: error },
    );
  }
  if (snapshot === undefined || known.code === 'SNAPSHOT_RUNNING') return known;
  const again = `Run the command again: snapshot #${String(snapshot)} is picked up where it stopped. With --restart it is given up and a new one is taken.`;
  return new EngineError(known.code, known.message, {
    hint: known.hint === undefined ? again : `${known.hint} ${again}`,
    details: { ...known.details, snapshot },
    cause: known.cause,
  });
}

/** Asks for the state of a retrieve until it has ended. */
async function ended(
  api: MetadataApi,
  jobId: string,
  source: string,
  tuning: OrgSnapshotTuning,
): Promise<RetrieveState> {
  const deadline = Date.now() + tuning.jobMs;
  for (let wait = tuning.pollFirstMs; ; wait = Math.min(wait * 2, tuning.pollMaxMs)) {
    await pause(wait);
    const state = await api.retrieveState(jobId, false);
    if (state.done) return state;
    if (Date.now() >= deadline) {
      throw new EngineError(
        'SOURCE_READ_FAILED',
        `A retrieve from the org of the source "${source}" did not end within ${minutes(tuning.jobMs)}.`,
        { details: { reason: 'RETRIEVE_TOO_SLOW', source } },
      );
    }
  }
}

function issue(
  store: Store,
  snapshotId: number,
  severity: 'error' | 'warning' | 'info',
  code: string,
  message: string,
  details: Readonly<Record<string, JsonValue>>,
): void {
  addIssue(store, snapshotId, { severity, code, message, componentKey: null, details });
}

const named = (names: readonly string[]): Readonly<Record<string, JsonValue>> => ({
  count: names.length,
  components: names.slice(0, NAMES_PER_ISSUE),
});

/**
 * A file that holds nothing but parts of one type, by its type, with the type of the parts. An org lists the
 * file of custom labels also when it has no label, and then hands out nothing: the test org did so until it got
 * a label (`docs/research/phase-1/real-org.md`). Such a file is not missing when the org lists no part of it.
 */
const HOLDS_ONLY: Readonly<Record<string, string>> = { CustomLabels: 'CustomLabel' };

/** Why a type that exclude_types of the source names is read all the same, by the reason the inventory gives. */
const NOT_EXCLUDED: Readonly<Record<NotExcluded['reason'], (type: string, of: string) => string>> = {
  unknown: (type) =>
    `exclude_types of the source names ${type}, and the org describes no metadata type of that name. Nothing was left out for it.`,
  part: (type, of) =>
    `exclude_types of the source names ${type}. Its components are parts of a component of the type ${of} and come with it, so it cannot be left out alone. It was read.`,
  folder: (type, of) =>
    `exclude_types of the source names ${type}. Its components are the folders of the type ${of}, so it cannot be left out alone. It was read.`,
  'logic-part': (type, of) =>
    `exclude_types of the source names ${type}. Its part ${of} is of the logic tier, which a snapshot is judged by, so it cannot be left out. It was read.`,
  logic: (type) =>
    `exclude_types of the source names ${type}, which is of the logic tier. A snapshot is judged by that tier, so the type cannot be left out. It was read.`,
};

/**
 * The types the org describes, by the folder a retrieve puts their files in, each with its parts. The org is
 * asked once per run, and only when a file came back in a folder the Salesforce library knows no type for: the
 * library can be older than the org. `refused` holds what the org said if it did not answer: then no folder has
 * a type, and a file in it counts against the logic tier.
 */
interface FoldersOfOrg {
  readonly types: ReadonlyMap<string, readonly string[]>;
  readonly refused: string | null;
}
const foldersOfOrg = new WeakMap<MetadataApi, Promise<FoldersOfOrg>>();
function typesOfFolder(
  api: MetadataApi,
  folder: string,
): Promise<{ readonly types: readonly string[]; readonly refused: string | null }> {
  let folders = foldersOfOrg.get(api);
  if (folders === undefined) {
    folders = api.describe().then(
      (described): FoldersOfOrg => {
        const found = new Map<string, Set<string>>();
        for (const type of described) {
          if (type.directory === null) continue;
          const names = found.get(type.directory) ?? new Set<string>();
          found.set(type.directory, names);
          for (const name of [type.name, ...type.children]) names.add(name);
        }
        return {
          types: new Map([...found].map(([directory, names]) => [directory, [...names].sort(byCodeUnit)])),
          refused: null,
        };
      },
      (error: unknown): FoldersOfOrg => {
        if (isRefusal(error)) return { types: new Map(), refused: saidIn(error) };
        throw error;
      },
    );
    foldersOfOrg.set(api, folders);
  }
  return folders.then((known) => ({ types: known.types.get(folder) ?? [], refused: known.refused }));
}

/** The rules by which a component counts as one the org listed under another name, in the order of their notes. */
const OTHER_NAME_RULES: readonly OtherNameRule[] = ['prefix', 'file-ending', 'person-account', 'folder-path'];

/**
 * The note about components that came back under another name than the org lists them with, per rule: its code,
 * and what it says after their number and type. `one`: it is about a single component.
 */
const UNDER_ANOTHER_NAME: Readonly<
  Record<OtherNameRule, { readonly code: string; readonly said: (one: boolean) => string }>
> = {
  prefix: {
    code: 'RETRIEVED_WITHOUT_PREFIX',
    said: (one) =>
      `came back under ${one ? 'its' : 'their'} name without the prefix of ${one ? 'its' : 'their'} package. The org lists ${one ? 'it' : 'them'} with the prefix, and the files of the snapshot are named without it.`,
  },
  'file-ending': {
    code: 'RETRIEVED_UNDER_ANOTHER_NAME',
    said: (one) =>
      `came back under ${one ? 'its' : 'their'} name without the ending of ${one ? 'its' : 'their'} file. The org lists ${one ? 'it' : 'them'} with the ending, and the snapshot names ${one ? 'it' : 'them'} without it.`,
  },
  'person-account': {
    code: 'RETRIEVED_UNDER_ANOTHER_NAME',
    said: (one) =>
      `came back under the object PersonAccount. The org lists ${one ? 'it' : 'them'} under the object Account, and the snapshot names ${one ? 'it' : 'them'} after PersonAccount.`,
  },
  'folder-path': {
    code: 'RETRIEVED_UNDER_ANOTHER_NAME',
    said: (one) =>
      `came back under the whole path of the folders ${one ? 'it lies' : 'they lie'} in. The org lists ${one ? 'it' : 'them'} without the outer folders, and the snapshot names ${one ? 'it' : 'them'} with the whole path.`,
  },
};

/**
 * Writes a note for the components that came back under another name than the org lists them with, per rule and
 * type, as `markRetrieved` found them.
 */
function noteOtherNames(store: Store, snapshotId: number, otherNames: readonly FoundUnderAnotherName[]): void {
  for (const rule of OTHER_NAME_RULES) {
    const found = otherNames.filter((component) => component.rule === rule);
    for (const type of [...new Set(found.map((component) => component.type))].sort(byCodeUnit)) {
      // In the order of the listed names, which is not always the order of the names that came back.
      const names = found
        .filter((component) => component.type === type)
        .map((one) => one.fullName)
        .sort(byCodeUnit);
      const { code, said } = UNDER_ANOTHER_NAME[rule];
      issue(
        store,
        snapshotId,
        'info',
        code,
        `${plural(names.length, 'component', 'components')} of the type ${type} ${said(names.length === 1)} The first: ${names[0] ?? ''}`,
        { type, ...(code === 'RETRIEVED_WITHOUT_PREFIX' ? {} : { reason: rule }), ...named(names) },
      );
    }
  }
}

/**
 * Writes a note for the components of a retrieve that came back without the prefix of their package and are held
 * under the name the org lists them with, per type (decision record 0138).
 */
function noteHeldUnderListedName(store: Store, snapshotId: number, held: readonly ChunkMember[]): void {
  for (const type of [...new Set(held.map((component) => component.type))].sort(byCodeUnit)) {
    const names = held
      .filter((component) => component.type === type)
      .map((one) => one.fullName)
      .sort(byCodeUnit);
    const one = names.length === 1;
    issue(
      store,
      snapshotId,
      'info',
      'RETRIEVED_WITHOUT_PREFIX',
      `${plural(names.length, 'component', 'components')} of the type ${type} came back under ${one ? 'its' : 'their'} name without the prefix of ${one ? 'its' : 'their'} package, which another component of the type comes back under too. The snapshot holds ${one ? 'it' : 'them'} under the name the org lists ${one ? 'it' : 'them'} with, with the prefix. The first: ${names[0] ?? ''}`,
      { type, heldAs: 'listed', ...named(names) },
    );
  }
}

/** What the message of a file says that is counted by the word of the org. */
const DESCRIBED_BY_ORG =
  'The org describes a type that keeps its files in this folder, and the Salesforce library OrgLens reads with does not know it.';

/** Something missing in the logic tier is an error, which makes the snapshot partial. Elsewhere it is a warning. */
const severityIn = (tier: Tier): 'error' | 'warning' => (tier === 'logic' ? 'error' : 'warning');

/** A text that ends as a sentence does, so that another sentence can follow it. */
function asSentence(text: string): string {
  const trimmed = text.trimEnd();
  return `${trimmed}${/[.!?]$/.test(trimmed) ? '' : '.'}`;
}

/**
 * What the message of an issue says of something that is missing, with the tier it counts against. `of` names
 * the types it is counted with, where the message does not name its type.
 */
function missingIn(tier: Tier, message: string, of: readonly string[] = []): string {
  if (tier === 'logic') return message;
  const sentence = asSentence(message);
  if (of.length === 0) return `${sentence} This is outside the logic tier and does not make the snapshot partial.`;
  const types = of.length === 1 ? `the type ${of[0] ?? ''}, which is` : `the types ${of.join(', ')}, which are`;
  return `${sentence} It is counted with ${types} outside the logic tier, and does not make the snapshot partial.`;
}

/** Why a refresh retrieved the access components again, as the note of the refresh says it (decision record 0177). */
const ACCESS_RETRIEVED_WHY: Readonly<Record<AccessRetrievedWhy, (before: number, first: string) => string>> = {
  'not-retrieved-before': (before, first) =>
    `snapshot #${String(before)} did not retrieve them whole, or does not hold ${first} as the org lists it now`,
  'not-listed': (_before, first) => `the org did not list the type ${first} as it did then`,
  changed: (_before, first) => `the org lists ${first} with another id or date of change`,
  'added-or-removed': (_before, first) =>
    `the org lists ${first}, which it did not list then, or no longer lists it, or lists it with another id or date`,
  'retrieved-apart': (before, first) =>
    `only one of the snapshot and snapshot #${String(before)} retrieved ${first}, which they can give access to`,
};

/**
 * The note of a refresh: which snapshot it refreshes, how many components it takes over from it, per type (decision
 * record 0133), and whether it takes over the profiles, permission sets, their groups and the muting permission sets,
 * or why not (decision record 0177).
 */
function noteRefresh(
  store: Store,
  snapshotId: number,
  before: number,
  unchanged: readonly Unchanged[],
  access: AccessSince,
): void {
  const byType = new Map<string, number>();
  for (const { member } of unchanged) byType.set(member.type, (byType.get(member.type) ?? 0) + 1);
  const { message, details } = refreshNote(before, byType, access);
  issue(store, snapshotId, 'info', 'SNAPSHOT_REFRESHED', message, details);
}

/** The message and the details of the note of a refresh, from how many components of each type it took over. */
function refreshNote(
  before: number,
  byType: ReadonlyMap<string, number>,
  access: AccessSince,
): { readonly message: string; readonly details: Readonly<Record<string, JsonValue>> } {
  const total = [...byType.values()].reduce((sum, count) => sum + count, 0);
  const types = [...byType.keys()].sort(byCodeUnit);
  const counted = types.map((type) => `${String(byType.get(type) ?? 0)} of the type ${type}`);
  const ofAccess =
    access.kind === 'taken-over'
      ? ' The profiles, permission sets, permission set groups and muting permission sets are among them, and are not retrieved again with what they give access to: the org lists each of them, and each component they can give access to, as it did then.'
      : access.kind === 'retrieved'
        ? ` The profiles, permission sets, permission set groups and muting permission sets are retrieved again with what they give access to: ${ACCESS_RETRIEVED_WHY[access.why](before, access.first)}.`
        : '';
  return {
    message:
      (total === 0
        ? `The snapshot refreshes snapshot #${String(before)}. The org lists no component as unchanged since then whose date of change OrgLens trusts, so every component was retrieved.`
        : `The snapshot refreshes snapshot #${String(before)}. ${plural(total, 'component', 'components')} that the org lists with the id and the date of change ${total === 1 ? 'it' : 'they'} had then ${total === 1 ? 'was' : 'were'} taken over from it and not retrieved again: ${andList(counted)}. What else the org lists was retrieved.`) +
      ofAccess,
    details: {
      snapshot: before,
      takenOver: total,
      types: Object.fromEntries(types.map((type) => [type, byType.get(type) ?? 0])),
      access: access.kind,
      ...(access.kind === 'retrieved' ? { accessWhy: access.why, accessFirst: access.first } : {}),
    },
  };
}

/**
 * The note of chunks planned by sizes: which snapshot the sizes are of, and how many of the members to retrieve it
 * measured (decision record 0165).
 */
function noteSizes(store: Store, snapshotId: number, sizedBy: number, members: readonly WeighedMember[]): void {
  const measured = members.filter((member) => member.measured).length;
  const others = members.length - measured;
  issue(
    store,
    snapshotId,
    'info',
    'CHUNKS_SIZED',
    `The chunks were planned by the sizes the components had in snapshot #${String(sizedBy)}: ${
      others === 0
        ? `${members.length === 1 ? 'the one component' : `each of the ${String(members.length)} components`} to retrieve by name came back there.`
        : `${String(measured)} of the ${plural(members.length, 'component', 'components')} to retrieve by name came back there, and ${others === 1 ? 'the other is weighed by what its type is' : `the other ${String(others)} are weighed by what their types are`} estimated at.`
    }`,
    { snapshot: sizedBy, members: members.length, measured },
  );
}

/** Why a snapshot that could not refresh the one before retrieved every component. */
function noteNotRefreshed(
  store: Store,
  snapshotId: number,
  before: SnapshotBefore,
  reason: NotRefreshed,
  apiVersion: string,
): void {
  const { id, orgId, engineVersion: taker, apiVersion: readWith } = before.snapshot;
  const why: Readonly<Record<NotRefreshed, string>> = {
    org: `was read from another org (${orgId ?? 'none'})`,
    engine: `was taken by another version of OrgLens (${taker}), which may read a file otherwise`,
    api: `was read with version ${readWith ?? 'none'} of the Metadata API, and the org is read with version ${apiVersion} now, in which a file can differ`,
  };
  issue(
    store,
    snapshotId,
    'info',
    'SNAPSHOT_NOT_REFRESHED',
    `The snapshot before this one, #${String(id)}, ${why[reason]}. So this snapshot does not refresh it, and retrieved every component.`,
    {
      snapshot: id,
      reason,
      ...(reason === 'engine' ? { engineVersion: taker } : {}),
      ...(reason === 'api' ? { apiVersion: readWith } : {}),
      ...(reason === 'org' ? { orgId } : {}),
    },
  );
}

/**
 * Reads an org or a sandbox and stores what was read as a snapshot, or
 * continues the snapshot of the source that was interrupted.
 *
 * Fails with `LOGIN_FAILED`, `ORG_MISMATCH`, `SNAPSHOT_RUNNING` or
 * `SOURCE_READ_FAILED`. After a failure the snapshot stays in the database
 * as `running`, and the next call continues it.
 */
export async function takeOrgSnapshot(job: OrgSnapshotJob): Promise<CoverageReport> {
  const { source, paths } = job;
  const tuning: OrgSnapshotTuning = { ...DEFAULT_TUNING, ...job.tuning };
  const progress = job.onProgress ?? ((): void => undefined);
  const startedAt = now();

  const session = await connectToOrg(source, job.linked, job.env);
  progress({ step: 'connected', apiVersion: session.apiVersion });

  const store = job.openStore();
  const workDir = paths.temporaryDir(source.name);
  let release: (() => void) | undefined;
  let snapshotId: number | undefined;
  let finished = false;
  let api: MetadataApi | undefined;
  try {
    release = holdLock(store, paths.snapshotLockFile(source.name), source.name, job.lock);
    // Whatever an earlier run left behind is of a chunk that was not stored.
    rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });

    // A sandbox whose `org_id` names the org it reads takes it, also after a refresh (decision record 0109).
    const declared = { name: source.name, kind: source.kind, orgId: session.orgId, declaredOrgId: source.orgId };
    // The snapshot that was interrupted, if it is to be continued. One that is not is ended as failed.
    const interrupted = store.write(() => {
      checkSource(store, declared);
      const running = readRunningSnapshot(store, source.name);
      if (running === undefined) return undefined;
      const sameEngine = running.engineVersion === engineVersion();
      // A snapshot of the sandbox before its refresh is never continued with the new org.
      const ofTheOrg = running.orgId === null || sameOrg(running.orgId, session.orgId);
      // With --full, a refresh is not continued: it took over what a whole snapshot retrieves (decision record 0133).
      const refreshNotWanted = job.full === true && running.refreshedFrom !== null;
      if (job.restart !== true && sameEngine && ofTheOrg && !refreshNotWanted) return running;
      issue(
        store,
        running.id,
        'info',
        'SNAPSHOT_GIVEN_UP',
        !ofTheOrg
          ? `The snapshot was interrupted and was given up, because it was begun in the org ${running.orgId}, and the source now stands for the org ${session.orgId}.`
          : !sameEngine
            ? `The snapshot was interrupted and was given up, because it was begun by another version of OrgLens (${running.engineVersion}).`
            : job.restart === true
              ? 'The snapshot was interrupted and was given up, because a new one was asked for with --restart.'
              : `The snapshot was interrupted and was given up, because it refreshes snapshot #${String(running.refreshedFrom)}, and a whole snapshot was asked for with --full.`,
        ofTheOrg
          ? { engineVersion: running.engineVersion }
          : { engineVersion: running.engineVersion, orgId: running.orgId, found: session.orgId },
      );
      finishSnapshot(store, running.id, { status: 'failed', finishedAt: now(), gitCommit: null });
      return undefined;
    });

    if (interrupted === undefined) {
      api = await metadataApi(session.connection, session.apiVersion, tuning.requests);
      // The snapshot before is the latest that ended. A snapshot that is given up is not one. With --full, nothing is
      // taken over from it, but its sizes plan the chunks all the same.
      const latest = snapshotBefore(store, source.name, {
        orgId: session.orgId,
        engineVersion: engineVersion(),
        apiVersion: session.apiVersion,
      });
      const before = job.full === true ? undefined : latest;
      const inventory = await takeInventory(api, {
        exclude: source.excludeTypes,
        onProgress: (done, total) => {
          progress({ step: 'listing', done, total });
        },
      });
      const refreshes = before?.notRefreshed === null ? before.snapshot.id : null;
      // The components of `DATED_TYPES` the org lists unchanged, and the access components where nothing that gives
      // access changed (decision record 0177).
      const { unchanged, access } =
        refreshes === null
          ? { unchanged: [], access: { kind: 'none' } as const }
          : await takenOverSince(store, refreshes, inventory, {
              access: ACCESS_TYPES,
              watched: WATCHED_TYPES,
              byDate: WATCHED_BY_DATE,
            });
      // The chunks are planned of what is not taken over, by the sizes the components had in the latest snapshot of the
      // source, where it was read from the same org (decision record 0165). A translation is retrieved again with what
      // it translates (decision record 0161), so a chunk can start anywhere: run 52 of "Live org" found no component
      // that differs for the chunks alone.
      const takenOver = new Set(unchanged.map(({ member }) => `${member.type}\n${member.fullName}`));
      const toRetrieve =
        takenOver.size === 0
          ? inventory
          : { ...inventory, items: inventory.items.filter((item) => !takenOver.has(`${item.type}\n${item.fullName}`)) };
      const sizedBy =
        tuning.sizedChunks && latest !== undefined && latest.notRefreshed !== 'org' ? latest.snapshot.id : null;
      const measured = sizedBy === null ? [] : sizesOf(store, sizedBy);
      const chunks = planChunks(toRetrieve, tuning.chunkWeight, measured, tuning.chunkBytes);
      const listed = new Map<string, number>();
      for (const item of inventory.items) listed.set(item.type, (listed.get(item.type) ?? 0) + 1);

      snapshotId = store.write(() => {
        const id = insertSnapshot(store, {
          sourceId: ensureSource(store, { ...declared, createdAt: startedAt }),
          status: 'running',
          startedAt,
          finishedAt: null,
          engineVersion: engineVersion(),
          apiVersion: session.apiVersion,
          orgId: session.orgId,
          gitCommit: null,
          refreshedFrom: refreshes,
        });
        addInventory(
          store,
          id,
          inventory.items.map((item) => ({
            type: item.type,
            fullName: item.fullName,
            salesforceId: item.id,
            lastModifiedAt: item.lastModifiedAt,
            namespacePrefix: item.namespacePrefix,
            manageableState: item.manageableState,
          })),
        );
        for (const type of inventory.types) {
          addCoverage(store, id, {
            type: type.type,
            listed: listed.get(type.type) ?? 0,
            retrieved: 0,
            analysed: 0,
            listing: type.listing,
            note: type.reason,
          });
          if (type.listing === 'failed') {
            const tier = tierOf(type.type);
            issue(
              store,
              id,
              severityIn(tier),
              'LISTING_FAILED',
              missingIn(
                tier,
                `The org did not say which components of the type ${type.type} it has. ${type.reason ?? ''}`.trimEnd(),
              ),
              { type: type.type, code: type.code, tier },
            );
          } else if (type.listing === 'unlistable') {
            issue(
              store,
              id,
              'warning',
              'TYPE_NOT_READ',
              `Components of the type ${type.type} are not in the snapshot. ${type.reason ?? ''}`.trimEnd(),
              { type: type.type },
            );
          }
        }
        const leftOut = inventory.types.filter((type) => type.listing === 'excluded').map((type) => type.type);
        if (leftOut.length > 0) {
          issue(
            store,
            id,
            'info',
            'TYPES_EXCLUDED',
            `${plural(leftOut.length, 'type is', 'types are')} left out of the snapshot, as exclude_types of the source says: ${leftOut.join(', ')}. The org was not asked for ${leftOut.length === 1 ? 'its' : 'their'} components.`,
            { count: leftOut.length, types: leftOut },
          );
        }
        for (const { type, reason, of } of inventory.notExcluded) {
          issue(store, id, 'warning', 'TYPE_NOT_EXCLUDED', NOT_EXCLUDED[reason](type, of ?? ''), { type, reason, of });
        }
        if (refreshes !== null) {
          // In the same transaction as the plan of the chunks, so that a snapshot that is continued has both.
          const paths = unchanged.flatMap(({ files }) => files);
          // Each path is a file the snapshot before holds, so each is taken over: a row marked retrieved has its files.
          if (takeOverFiles(store, id, refreshes, paths) !== paths.length) {
            throw new EngineError('INTERNAL', `Snapshot #${String(id)} did not take over every file it planned to.`);
          }
          markTakenOver(
            store,
            id,
            refreshes,
            unchanged.map(({ member }) => member),
          );
          refreshCoverage(store, id);
          noteRefresh(store, id, refreshes, unchanged, access);
        } else if (before !== undefined && before.notRefreshed !== null) {
          noteNotRefreshed(store, id, before, before.notRefreshed, session.apiVersion);
        }
        const weighed = measured.length === 0 ? [] : membersOf(toRetrieve, measured);
        if (sizedBy !== null && weighed.some((member) => member.measured)) noteSizes(store, id, sizedBy, weighed);
        addChunks(store, id, chunks);
        return id;
      });
      progress({
        step: 'planned',
        snapshot: snapshotId,
        components: inventory.items.length,
        chunks: chunks.length,
        refreshes,
        takenOver: unchanged.length,
      });
    } else {
      snapshotId = interrupted.id;
      // A snapshot is of one API version from start to end, also if the org has a newer one by now.
      api = await metadataApi(session.connection, interrupted.apiVersion ?? session.apiVersion, tuning.requests);
      const counts = countChunks(store, snapshotId);
      store.write(() => {
        issue(
          store,
          interrupted.id,
          'info',
          'SNAPSHOT_RESUMED',
          `The snapshot was interrupted and continued at ${now()}. What it holds was read from the org at more than one time.`,
          { chunksDone: counts.done + counts.failed, chunks: counts.total },
        );
      });
      progress({ step: 'resumed', snapshot: snapshotId, done: counts.done + counts.failed, chunks: counts.total });
    }

    await retrieveChunks(store, snapshotId, api, source.name, workDir, tuning, progress);
    await retrieveAccess(store, snapshotId, api, source.name, workDir, tuning, progress);
    await fetchActiveFlows(store, snapshotId, api, source.name, workDir, tuning, progress);
    let crossCheck: CrossCheck | null = null;
    if (job.crossCheck !== false) {
      // Before the snapshot ends, so that a snapshot that is interrupted here is continued here.
      const snapshot = snapshotId;
      progress({ step: 'cross-checking', snapshot, requests: 0, rows: 0 });
      crossCheck = await readCrossCheck(
        store,
        snapshot,
        source.name,
        session,
        api.apiVersion,
        tuning,
        (requests, rows) => {
          progress({ step: 'cross-checking', snapshot, requests, rows });
        },
      );
      keepCrossCheck(store, snapshot, crossCheck, null);
    }
    // The list first: the objects the flows read are asked for where the org lists them (decision record 0207).
    await askForObjectList(store, snapshotId, session, api.apiVersion, tuning);
    const described = await readObjectDescriptions(store, snapshotId, session, api.apiVersion, tuning, progress);
    // A list the org did not give is asked for once more after the descriptions, which take minutes, and the objects
    // the flows read are described then (decision record 0211).
    const first = readObjectList(store, snapshotId);
    if (first?.state !== 'whole') {
      await askForObjectList(store, snapshotId, session, api.apiVersion, tuning, first?.requests ?? 0);
      if (readObjectList(store, snapshotId)?.state === 'whole') {
        await describeWhatFlowsRead(store, snapshotId, session, api.apiVersion, tuning, progress, described);
      }
    }
    // A reading of the Dependency API that stopped because the org could not be reached is read once more after the
    // descriptions, and the snapshot keeps the second unless it stopped as well and holds fewer rows (decision record
    // 0212).
    const left = dependencyLimits(tuning.dependencies).requestsInAll - (crossCheck?.requests ?? 0);
    if (crossCheck?.reading.stopped?.why === 'unreachable' && left > 0) {
      const first = crossCheck;
      const snapshot = snapshotId;
      progress({ step: 'cross-checking', snapshot, requests: 0, rows: 0, again: true });
      const second = await readCrossCheck(
        store,
        snapshot,
        source.name,
        session,
        api.apiVersion,
        tuning,
        (requests, rows) => {
          progress({ step: 'cross-checking', snapshot, requests, rows, again: true });
        },
        first.requests,
      );
      const keepFirst = second.reading.stopped !== undefined && second.reading.rows.length < first.reading.rows.length;
      keepCrossCheck(store, snapshot, keepFirst ? first : second, {
        first,
        second,
        kept: keepFirst ? 'first' : 'second',
      });
    }
    finish(store, snapshotId);
    finished = true;
    // A snapshot is a large write. The log is moved into the database file now, not by a later reader.
    store.checkpoint();
    progress({ step: 'analysing', snapshot: snapshotId });
    await analyseStored(store, source.name, { id: snapshotId, kind: source.kind, layout: null });
    store.checkpoint();
    const taken = snapshotReport(store, source.name, snapshotId);
    if (taken === undefined) throw new EngineError('INTERNAL', 'The snapshot was stored and cannot be found.');
    return taken;
  } catch (error) {
    // A snapshot that has ended is not picked up again, whatever happened to its analysis.
    throw finished ? error : stopped(error, source.name, snapshotId);
  } finally {
    try {
      // Requests that are still under way, such as listings beside the one that failed, end here.
      await api?.close();
    } catch {
      // The connections end with the process at the latest.
    }
    // The work folder belongs to the process that holds the lock. A command that was refused the lock leaves it
    // alone: it is the folder of the snapshot that runs.
    if (release !== undefined) {
      rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      release();
    }
    store.close();
  }
}

/**
 * What became of one retrieve.
 *
 * - `stored`: its files are in the snapshot.
 * - `failed`: it gave no files, and asking for the same again would give none: Salesforce failed the job or
 *   refused to start it, or what it handed out cannot be read. The chunk is tried in two halves. A zip file that
 *   did not arrive is of this kind too, with the code `ZIP_NOT_RECEIVED`: the chunk is tried in two halves, and where
 *   it has none, or its job is of an earlier run and a start is left, it is started again as one that is `lost`
 *   (decision record 0221).
 * - `lost`: its job gave no result: Salesforce no longer knows it, cannot be asked about it, or never ended it.
 *   The chunk is started again, a few times.
 */
type Outcome =
  | { readonly kind: 'stored' }
  | { readonly kind: 'failed'; readonly said: string; readonly code: string | null }
  | { readonly kind: 'lost'; readonly said: string; readonly code: string | null };

/**
 * Retrieves one chunk and stores its files. Throws what stops the whole snapshot: an org that cannot be reached,
 * a session that is not accepted, a refusal that holds for the whole org, a job of this run that does not end, a
 * failure of this machine.
 */
async function retrieveChunk(
  store: Store,
  snapshotId: number,
  chunk: Chunk,
  api: MetadataApi,
  source: string,
  workDir: string,
  tuning: OrgSnapshotTuning,
): Promise<Outcome> {
  const { seq, members } = chunk;
  // A job of an earlier run. This process has not waited for it yet.
  const resumed = chunk.jobId !== null;
  let jobId = chunk.jobId;
  // A start the org refuses is asked for again after a pause: the org may be busy for a moment. A refusal that
  // stays is taken for one of this retrieve, and its halves are tried.
  for (let attempt = 1; jobId === null; attempt += 1) {
    try {
      jobId = await api.startRetrieve(members);
    } catch (error) {
      if (!isRefusal(error)) throw error;
      if (attempt >= tuning.startsPerChunk) {
        return { kind: 'failed', said: `Salesforce did not start the retrieve. ${saidIn(error)}`, code: error.code };
      }
      await pause(tuning.pollMaxMs);
      continue;
    }
    const started = jobId;
    store.write(() => {
      chunkStarted(store, snapshotId, seq, started, now());
    });
  }

  let state: RetrieveState;
  let zip: Uint8Array | null = null;
  try {
    state = await ended(api, jobId, source, tuning);
    if (state.succeeded) zip = (await api.retrieveState(jobId, true)).zip;
  } catch (error) {
    // The zip file is too large to be read, or did not arrive and is no longer to be had: its halves are tried, as
    // for a retrieve that Salesforce fails for its size (decision records 0137 and 0221). Where one that did not
    // arrive has no halves, `retrieveChunks` starts the retrieve again.
    if (isNotTaken(error)) return { kind: 'failed', said: saidIn(error), code: error.code };
    if (isRefusal(error)) {
      // The job ended long ago, or the org was refreshed since, or the org says something else about it. In
      // every case its result is not to be had.
      return {
        kind: 'lost',
        said:
          error.code === 'INVALID_CROSS_REFERENCE_KEY'
            ? 'Salesforce no longer knows the retrieve.'
            : `Salesforce did not say how far the retrieve is. ${saidIn(error)}`,
        code: error.code,
      };
    }
    // A job that did not end in an earlier run and does not end in this one either is not waited for a third time.
    if (resumed && isTooSlow(error)) {
      return {
        kind: 'lost',
        said: `The retrieve did not end within ${minutes(tuning.jobMs)}, also after the snapshot was continued.`,
        code: null,
      };
    }
    throw error;
  }
  if (!state.succeeded) return { kind: 'failed', said: saidAbout(state), code: state.errorCode };
  if (zip === null) {
    return { kind: 'lost', said: 'Salesforce gave no zip file for a retrieve that succeeded.', code: null };
  }

  const dir = join(workDir, `chunk-${String(seq)}`);
  mkdirSync(dir, { recursive: true });
  let unpacked: Unpacked;
  try {
    unpacked = await unpackRetrieve(zip, dir);
  } catch (error) {
    if (isEngineError(error) || isSystemFailure(error)) throw error;
    // Something that is not a zip file, for example. The next run would get the same, so the chunk does not stay
    // in the way: it is handled like a retrieve that Salesforce failed.
    return { kind: 'failed', said: `What Salesforce handed out could not be read. ${saidBy(error)}`, code: null };
  }
  // The files of a definition that is not read stay with the snapshot, as those of a Git source do (decision record
  // 0214).
  const owned = new Set([...unpacked.components.flatMap((component) => component.files), ...unpacked.notRead]);
  const messages = state.problems.map((problem) => saidBy(problem));
  const notFound = notFoundIn(state.problems);
  const parentOf = notFound.length > 0 ? await partsWithOwnFiles() : new Map<string, string>();
  // A file in a folder the library knows no type for is placed by what the org says about its types.
  const problems: { at: string; message: string; types: readonly string[]; byOrg: boolean }[] = [];
  for (const problem of unpacked.problems) {
    if (problem.types.length > 0 || problem.folder === null) {
      problems.push({ ...problem, byOrg: false });
      continue;
    }
    const org = await typesOfFolder(api, problem.folder);
    if (org.types.length > 0) {
      // What the Salesforce library says of a file ends without a full stop.
      const message = `${asSentence(problem.message)} ${DESCRIBED_BY_ORG}`;
      problems.push({ ...problem, message, types: org.types, byOrg: true });
    } else if (org.refused !== null) {
      const message = `${asSentence(problem.message)} The org was asked which type keeps its files in this folder, and did not say: ${org.refused}`;
      problems.push({ ...problem, message, byOrg: false });
    } else problems.push({ ...problem, byOrg: false });
  }
  store.write(() => {
    // A component that came back without the prefix of its package under a name another component comes back under
    // too is held under the name the org lists it with, and its files with it (decision record 0138).
    const retrieved = { asked: members, notFound };
    const held = heldUnderListedName(store, snapshotId, unpacked.components, retrieved);
    const moved = new Map<string, string>();
    const underListed: ChunkMember[] = [];
    const components = unpacked.components.map((component) => {
      const listed = held.get(`${component.type}\n${component.fullName}`);
      if (listed === undefined) return component;
      const files = component.files.map((path) => pathUnderName(path, component.fullName, listed));
      // Only where its files take the listed name, and no other component has files in a folder that does, such as
      // the parts of an object: their names would have to change too.
      const folders = foldersUnderName(component.files, component.fullName);
      const parts = unpacked.components.some(
        (other) => other !== component && other.files.some((path) => folders.some((folder) => path.startsWith(folder))),
      );
      if (parts || files.every((path, at) => path === component.files[at])) return component;
      component.files.forEach((path, at) => moved.set(path, files[at] ?? path));
      underListed.push({ type: component.type, fullName: listed });
      return { ...component, fullName: listed, files };
    });
    const twice: string[] = [];
    const bytesAt = new Map<string, number>();
    for (const path of unpacked.tree.files) {
      if (!owned.has(path)) continue;
      const to = moved.get(path) ?? path;
      const content = unpacked.tree.read(path);
      bytesAt.set(to, content.byteLength);
      if (putSnapshotFile(store, snapshotId, to, content)) twice.push(to);
    }
    // The size each component came back with, which plans the chunks of the next snapshot (decision record 0165).
    const sizes = new Map(
      components.map((component) => [
        `${component.type}\n${component.fullName}`,
        {
          files: component.files.length,
          bytes: component.files.reduce((sum, path) => sum + (bytesAt.get(path) ?? 0), 0),
        },
      ]),
    );
    noteOtherNames(store, snapshotId, markRetrieved(store, snapshotId, components, retrieved, sizes));
    noteHeldUnderListedName(store, snapshotId, underListed);
    for (const problem of problems) {
      // What nothing tells the type of counts against the logic tier.
      const tier = tierOfAny(problem.types);
      issue(
        store,
        snapshotId,
        severityIn(tier),
        'RESOLVE_FAILED',
        missingIn(tier, `${problem.at} could not be read as metadata: ${problem.message}`, problem.types),
        { at: problem.at, types: [...problem.types], tier, ...(problem.byOrg ? { describedByOrg: true } : {}) },
      );
    }
    // A parent the org does not list is asked for because the org lists parts of it. If Salesforce cannot find
    // the parent, the parts that did not come back are asked for by their own names, in a retrieve of their own
    // (decision record 0049). Only for a parent whose parts are stored in files of their own: the retrieve of
    // the parts can be split like any other.
    const asked = new Set(members.map((member) => `${member.type}\n${member.fullName}`));
    const parents: string[] = [];
    const byName: ChunkMember[] = [];
    for (const parent of notFound) {
      // Salesforce can make a remark twice. And a remark about a name this retrieve did not ask for, such as
      // the parent of a part that was asked for by its own name, starts nothing.
      const id = `${parent.type}\n${parent.fullName}`;
      if (!asked.delete(id)) continue;
      const partTypes = [...parentOf].filter(([, of]) => of === parent.type).map(([type]) => type);
      const missing = partTypes.length === 0 ? [] : missingPartsOf(store, snapshotId, parent, partTypes);
      if (missing.length === 0) continue;
      parents.push(`${parent.type} ${parent.fullName}`);
      byName.push(...missing);
    }
    if (byName.length > 0) {
      const parts = byName.length;
      byName.sort((a, b) => byCodeUnit(a.type, b.type) || byCodeUnit(a.fullName, b.fullName));
      addChunk(store, snapshotId, byName);
      issue(
        store,
        snapshotId,
        'info',
        'PARTS_ASKED_BY_NAME',
        `Salesforce cannot find ${plural(parents.length, 'component', 'components')} that the org does not list and lists parts of. ${plural(parts, 'part is', 'parts are')} asked for by ${parts === 1 ? 'its' : 'their'} own ${parts === 1 ? 'name' : 'names'} in another retrieve. The first component: ${parents[0] ?? ''}`,
        { ...named(parents), parts },
      );
    }
    const other = unpacked.tree.files.filter((path) => !owned.has(path));
    if (other.length > 0) {
      issue(
        store,
        snapshotId,
        'warning',
        'FILES_NOT_METADATA',
        `${plural(other.length, 'file is', 'files are')} not part of a metadata component and not in the snapshot.`,
        { count: other.length, paths: other.slice(0, NAMES_PER_ISSUE) },
      );
    }
    if (twice.length > 0) {
      issue(
        store,
        snapshotId,
        'warning',
        'FILE_RETRIEVED_TWICE',
        `${plural(twice.length, 'file', 'files')} came back in two retrieves. The snapshot holds what came last.`,
        { count: twice.length, paths: twice.slice(0, NAMES_PER_ISSUE) },
      );
    }
    if (messages.length > 0) {
      issue(
        store,
        snapshotId,
        'warning',
        'RETRIEVE_MESSAGES',
        `Salesforce made ${plural(messages.length, 'remark', 'remarks')} about a retrieve. The first: ${messages[0] ?? ''}`,
        { count: messages.length, messages: messages.slice(0, NAMES_PER_ISSUE) },
      );
    }
    refreshCoverage(store, snapshotId);
    chunkEnded(store, snapshotId, seq, { status: 'done', at: now(), error: null });
  });
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  return { kind: 'stored' };
}

/** Retrieves every chunk of a snapshot that is not stored yet, one after the other. */
async function retrieveChunks(
  store: Store,
  snapshotId: number,
  api: MetadataApi,
  source: string,
  workDir: string,
  tuning: OrgSnapshotTuning,
  progress: (event: SnapshotProgress) => void,
): Promise<void> {
  let failures = 0;
  for (let chunk = nextChunk(store, snapshotId); chunk !== undefined; chunk = nextChunk(store, snapshotId)) {
    const { seq, members } = chunk;
    /** Gives the chunk up: its components are not in the snapshot, and an issue says why. */
    const fail = (said: string, code: string | null): void => {
      store.write(() => {
        chunkEnded(store, snapshotId, seq, { status: 'failed', at: now(), error: said });
        const first = members[0];
        // One component of the logic tier among them is enough.
        const tier = tierOfAny(members.map((member) => member.type));
        issue(
          store,
          snapshotId,
          severityIn(tier),
          'RETRIEVE_FAILED',
          missingIn(
            tier,
            // Salesforce handed out a zip file that is too large, and OrgLens could not read it, or one that did
            // not arrive.
            `${code === 'ANSWER_TOO_LARGE' ? 'OrgLens could not read the zip file of' : code === 'ZIP_NOT_RECEIVED' ? 'OrgLens did not receive the zip file of' : 'Salesforce did not hand out'} ${
              members.length === 1 && first !== undefined
                ? `${first.type} ${first.fullName}`
                : plural(members.length, 'component', 'components')
            }. ${said}`,
          ),
          {
            ...named(members.map((member) => `${member.type} ${member.fullName}`)),
            types: [...new Set(members.map((member) => member.type))].sort(byCodeUnit),
            said,
            code,
            tier,
          },
        );
      });
    };
    // How often a retrieve is started for the chunk, with the one of this turn.
    const starts = chunk.attempts + (chunk.jobId === null ? 1 : 0);

    const outcome = await retrieveChunk(store, snapshotId, chunk, api, source, workDir, tuning);
    if (outcome.kind === 'stored') {
      failures = 0;
    } else {
      const { said, code } = outcome;
      const [first, second] = splitMembers(members);
      // A zip file that did not arrive (decision record 0221) is asked for again by a new retrieve of the same where
      // the retrieve has no halves, since a connection that broke once may hold the next time, and where its job is
      // of an earlier run, which may have been handed the zip file then, while a start is left: after the last one
      // its halves are tried. Each such retrieve counts as one that failed, so that an org whose zip files do not
      // arrive stops the snapshot as one whose retrieves fail.
      const ofEarlierRun = chunk.jobId !== null && starts < tuning.startsPerChunk;
      const again = outcome.kind === 'lost' || (code === 'ZIP_NOT_RECEIVED' && (second.length === 0 || ofEarlierRun));
      if (outcome.kind === 'failed') failures += 1;
      let forgotten = false;
      if (again) {
        if (starts >= tuning.startsPerChunk) {
          fail(`The retrieve was started ${plural(starts, 'time', 'times')} and gave no result. ${said}`, code);
        } else {
          store.write(() => {
            chunkForgotten(store, snapshotId, seq);
          });
          forgotten = true;
        }
      } else if (second.length === 0) {
        fail(said, code);
      } else {
        // Salesforce says how large a retrieve is only by failing it. Half of it is tried, down to the one
        // component that cannot be handed out.
        store.write(() => {
          splitChunk(store, snapshotId, seq, [first, second]);
          issue(
            store,
            snapshotId,
            'info',
            'CHUNK_SPLIT',
            `A retrieve of ${plural(members.length, 'component', 'components')} failed and was tried again in two halves. ${said}`,
            { members: members.length, said, code },
          );
        });
      }
      if (failures >= tuning.failuresInARow) {
        throw new EngineError(
          'SOURCE_READ_FAILED',
          `${String(failures)} retrieves in a row from the org of the source "${source}" failed. The last: ${said}`,
          { details: { reason: 'RETRIEVES_FAILING', source, said, code } },
        );
      }
      if (forgotten) continue;
    }
    const counts = countChunks(store, snapshotId);
    progress({ step: 'retrieved', snapshot: snapshotId, done: counts.done + counts.failed, chunks: counts.total });
  }
}

/**
 * What became of a retrieve of members that are not chunks of the snapshot.
 *
 * - `got`: what came back, with the remarks Salesforce made about members it did not hand out.
 * - `failed`: nothing that can be read came back, and asking for the same again would give nothing either:
 *   Salesforce failed the job, or refused to start it also when it was asked again, or what it handed out cannot
 *   be read. The members are tried in two halves.
 * - `lost`: the job gave no result, also when it was started again: Salesforce no longer knows it, cannot be
 *   asked about it, or did not end it in time.
 *
 * A zip file that did not arrive is `failed`, with the code `ZIP_NOT_RECEIVED` (decision record 0221).
 */
type BesideOutcome =
  | { readonly kind: 'got'; readonly unpacked: Unpacked; readonly remarks: readonly string[] }
  | { readonly kind: 'failed' | 'lost'; readonly said: string; readonly code: string | null };

/** One retrieve of members that are not chunks of the snapshot, with one job. */
async function retrieveOnce(
  api: MetadataApi,
  members: readonly ChunkMember[],
  source: string,
  dir: string,
  tuning: OrgSnapshotTuning,
): Promise<BesideOutcome> {
  let jobId: string | null = null;
  // A start the org refuses is asked for again after a pause, as for a chunk.
  for (let attempt = 1; jobId === null; attempt += 1) {
    try {
      jobId = await api.startRetrieve(members);
    } catch (error) {
      if (!isRefusal(error)) throw error;
      if (attempt >= tuning.startsPerChunk) {
        return { kind: 'failed', said: `Salesforce did not start the retrieve. ${saidIn(error)}`, code: error.code };
      }
      await pause(tuning.pollMaxMs);
    }
  }
  let zip: Uint8Array | null;
  let remarks: readonly string[];
  try {
    const state = await ended(api, jobId, source, tuning);
    if (!state.succeeded) return { kind: 'failed', said: saidAbout(state), code: state.errorCode };
    remarks = state.problems.map((problem) => saidBy(problem));
    zip = (await api.retrieveState(jobId, true)).zip;
  } catch (error) {
    if (isNotTaken(error)) return { kind: 'failed', said: saidIn(error), code: error.code };
    if (isRefusal(error)) {
      return {
        kind: 'lost',
        said:
          error.code === 'INVALID_CROSS_REFERENCE_KEY'
            ? 'Salesforce no longer knows the retrieve.'
            : `Salesforce did not say how far the retrieve is. ${saidIn(error)}`,
        code: error.code,
      };
    }
    // The job is not kept with the snapshot, so a snapshot that is continued could not wait for it again. A job
    // that does not end in time is started again here, where the job of a chunk stops the snapshot.
    if (isTooSlow(error)) {
      return { kind: 'lost', said: `The retrieve did not end within ${minutes(tuning.jobMs)}.`, code: null };
    }
    throw error;
  }
  if (zip === null)
    return { kind: 'lost', said: 'Salesforce gave no zip file for a retrieve that succeeded.', code: null };
  mkdirSync(dir, { recursive: true });
  try {
    return { kind: 'got', unpacked: await unpackRetrieve(zip, dir), remarks };
  } catch (error) {
    if (isEngineError(error) || isSystemFailure(error)) throw error;
    return { kind: 'failed', said: `What Salesforce handed out could not be read. ${saidBy(error)}`, code: null };
  }
}

/**
 * Retrieves members that are not chunks of the snapshot, with the care a chunk gets: a start the org refuses is
 * asked for again, and a job that gives no result is started again, each up to `startsPerChunk` times. So is a
 * retrieve whose zip file did not arrive, where the caller has no `halves` of it to try: a connection that broke
 * once may hold the next time. It stays `failed` after the last start, so that the caller goes on with its other
 * retrieves (decision record 0221). Throws what stops the whole snapshot: an org that cannot be reached, a session
 * that is not accepted, a refusal that holds for the whole org, a failure of this machine.
 */
async function retrieveBeside(
  api: MetadataApi,
  members: readonly ChunkMember[],
  source: string,
  dir: string,
  tuning: OrgSnapshotTuning,
  halves: boolean,
): Promise<BesideOutcome> {
  for (let starts = 1; ; starts += 1) {
    const outcome = await retrieveOnce(api, members, source, dir, tuning);
    if (outcome.kind === 'got') return outcome;
    const again = outcome.kind === 'lost' || (outcome.code === 'ZIP_NOT_RECEIVED' && !halves);
    if (!again) return outcome;
    if (starts >= tuning.startsPerChunk) {
      const said = `The retrieve was started ${plural(starts, 'time', 'times')} and gave no result. ${outcome.said}`;
      return { kind: outcome.kind, said, code: outcome.code };
    }
  }
}

/** How long something took, in whole seconds, from two times as `Date.prototype.toISOString` writes them. */
function took(startedAt: string, endedAt: string): string {
  const seconds = Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000);
  return seconds >= 1 ? `It took ${plural(seconds, 'second', 'seconds')}.` : 'It took less than a second.';
}

/**
 * The snapshot a refresh took the components of the four types over from, where its note `SNAPSHOT_REFRESHED` says
 * it did (decision record 0177), else `null`.
 */
function accessTakenOverFrom(store: Store, snapshotId: number): number | null {
  for (const note of readIssuesOf(store, snapshotId, 'SNAPSHOT_REFRESHED')) {
    const from = note.details?.['snapshot'];
    if (note.details?.['access'] === 'taken-over' && typeof from === 'number') return from;
  }
  return null;
}

/**
 * The snapshot a refresh took the components of the four types over from, where it retrieved what they can give access
 * to as that snapshot did, else `null` (decision record 0177). Where it retrieved other components of those, they are
 * retrieved again after all, as a whole snapshot does: they are no longer taken over, and the note `SNAPSHOT_REFRESHED`
 * says why, in the same transaction, so that a snapshot that is continued retrieves them.
 */
function keptLent(store: Store, snapshotId: number): number | null {
  const lentBy = accessTakenOverFrom(store, snapshotId);
  if (lentBy === null) return null;
  const apart = retrievedApart(store, snapshotId, lentBy, [...GRANTED_TYPES, ...BESIDE_TYPES]);
  if (apart === undefined) return lentBy;
  store.write(() => {
    markNotTakenOver(store, snapshotId, ACCESS_TYPES);
    refreshCoverage(store, snapshotId);
    const { message, details } = refreshNote(lentBy, countTakenOver(store, snapshotId), {
      kind: 'retrieved',
      why: 'retrieved-apart',
      first: apart,
    });
    rewriteIssues(store, snapshotId, 'SNAPSHOT_REFRESHED', message, details);
  });
  return null;
}

/**
 * Retrieves every profile, permission set, permission set group and muting permission set again, with every
 * component they can give access to, and keeps what came back of the four types in the place of what the chunks
 * held (decision records 0105 and 0126). What came back of the other components is not kept.
 *
 * The members are the components of the four types the org listed, and with each retrieve every component of
 * `GRANTED_TYPES` the snapshot holds: those the org listed, by their listed names, and those it did not list and that
 * came back for the sake of their parts, such as a standard object. Every component of `BESIDE_TYPES` the snapshot
 * holds is asked for as well: the definition of a flow, without which a profile came back with no access to a flow
 * (decision record 0128). A component the chunks did not bring is not asked for, as it would fail every retrieve it is
 * in. Where a flow the snapshot holds has no definition among what the retrieves of their own gave back, the warning
 * `FLOW_ACCESS_UNKNOWN` names the profiles that came back, which may lack their access to it, and the flows (decision
 * record 0129). A retrieve that fails is tried again with the components of the four types in two halves, each with
 * all the others, down to one. After `failuresInARow` such retrieves in a row, or one that gave no result after
 * `startsPerChunk` starts, the rest is not asked for: halving the four types barely makes the retrieve smaller. The
 * same holds after `startsPerChunk` retrieves in a row whose zip file is too large to be read (decision record 0137)
 * or did not arrive (decision record 0221): what makes it large may be what goes with every retrieve, and each of them
 * is downloaded as far as it can be read. A retrieve of one of them whose zip file did not arrive is started again
 * first, up to `startsPerChunk` times. A
 * component of the four types that did not come back keeps what its chunk held, and the warning `ACCESS_INCOMPLETE`
 * names it. One whose chunk failed and that came back here is in the snapshot, and the failure of its chunk is no
 * longer an issue. The note `ACCESS_RETRIEVED` says what was asked for and how long it took. It is written last, with
 * the warning, so a snapshot that is interrupted before it does the retrieve again when it is continued: each retrieve
 * replaces the same files.
 *
 * Then the translations the org listed are asked for in retrieves of their own, with every component of
 * `TRANSLATED_TYPES` and `BESIDE_TYPES` the snapshot holds, in halves where one fails and with a count of failures of
 * their own, so that they cannot cost the four types their retrieve (decision record 0161). What comes back of a
 * translation takes the place of what its chunk gave, also of a translation of a field that its chunk gave and that did
 * not come back, unless the component a translation of one component translates did not come back with it, or a file
 * of it could not be read. One that did not come back so keeps what its chunk gave, and the warning
 * `TRANSLATIONS_INCOMPLETE` names it.
 *
 * Then the settings of profiles the org listed (`PROFILE_SETTING_TYPES`) are asked for again in retrieves of their own,
 * with every profile the snapshot holds, also one that a refresh took over, in halves where one fails and with a count
 * of failures of their own (decision record 0178). What comes back of them takes the place of what their chunk gave, and
 * nothing else of those retrieves is kept. One that did not come back keeps what its chunk gave, and the warning
 * `PROFILE_SETTINGS_INCOMPLETE` names it. Where the org lists no profile, they are not asked for, and where it lists one
 * and the snapshot holds none, as where every retrieve of a profile failed, neither, and the warning names them.
 *
 * A refresh that took the components of the four types over from the snapshot before asks only for the translations
 * and the settings of profiles (decision record 0177), where its chunks retrieved what they can give access to as the
 * snapshot before did (`keptLent`). Each holds every access setting it held there, where the snapshot before had no
 * `ACCESS_INCOMPLETE`, and its `FLOW_ACCESS_UNKNOWN` is kept. The note `ACCESS_RETRIEVED` says so. One that took them
 * over and retrieved other components retrieves them here as a whole snapshot does: one that does not come back keeps
 * what it took over, and `ACCESS_INCOMPLETE` names it.
 */
async function retrieveAccess(
  store: Store,
  snapshotId: number,
  api: MetadataApi,
  source: string,
  workDir: string,
  tuning: OrgSnapshotTuning,
  progress: (event: SnapshotProgress) => void,
): Promise<void> {
  if (readIssuesOf(store, snapshotId, 'ACCESS_RETRIEVED').length > 0) return;
  const byName = (a: ChunkMember, b: ChunkMember): number =>
    byCodeUnit(a.type, b.type) || byCodeUnit(a.fullName, b.fullName);
  // A refresh that took them over asks only for the translations (decision record 0177).
  const lentBy = keptLent(store, snapshotId);
  const access = lentBy === null ? listedComponents(store, snapshotId, ACCESS_TYPES).sort(byName) : [];
  const translations = listedComponents(store, snapshotId, TRANSLATION_TYPES).sort(byName);
  // The settings of profiles, where the org lists a profile, which they go with (decision record 0178).
  const settings =
    listedComponents(store, snapshotId, ['Profile']).length === 0
      ? []
      : listedComponents(store, snapshotId, PROFILE_SETTING_TYPES).sort(byName);
  if (lentBy === null && access.length === 0 && translations.length === 0 && settings.length === 0) return;
  const granted = access.length === 0 ? [] : retrievedComponents(store, snapshotId, GRANTED_TYPES).sort(byName);
  const translated =
    translations.length === 0 ? [] : retrievedComponents(store, snapshotId, TRANSLATED_TYPES).sort(byName);
  // A refresh that took them over and has no translation to ask for asks for nothing.
  const beside =
    access.length + translations.length === 0 ? [] : retrievedComponents(store, snapshotId, BESIDE_TYPES).sort(byName);
  /** What is asked for with them besides the definitions of flows, each component once. */
  const besides = new Set([...granted, ...translated].map((one) => `${one.type}\n${one.fullName}`)).size;
  if (access.length + translations.length + settings.length > 0) {
    progress({
      step: 'access',
      snapshot: snapshotId,
      components: access.length,
      translations: translations.length,
      granted: besides,
      settings: settings.length,
    });
  }
  const startedAt = now();

  /** The components of the four types, the translations and the settings of profiles that came back, as `Type\nName`. */
  const cameBack = new Set<string>();
  /** The definitions of flows that came back with the four types, by the names they came back with. */
  const definitions = new Set<string>();
  let seq = 0;
  /**
   * One kind of retrieve: the components of the four types, the translations, or the settings of profiles, each with
   * what goes with every retrieve of it, what is kept of it, how many retrieves it made, and how many of them failed in a
   * row, so that the translations cannot cost the four types their retrieve (decision records 0161 and 0178).
   */
  interface Pass {
    readonly with: readonly ChunkMember[];
    readonly keeps: ReadonlySet<string>;
    readonly split: (members: number, said: string) => string;
    retrieves: number;
    failures: number;
    /** The retrieves in a row whose zip file was too large to be read, or did not arrive (`ZIP_NOT_TAKEN`). */
    tooLarge: number;
    /** What the last retrieve that failed said, and whether the retrieves were given up after it. */
    failed: { said: string; code: string | null } | null;
    givenUp: boolean;
  }
  const accessPass: Pass = {
    with: [...granted, ...beside],
    keeps: new Set(ACCESS_TYPES),
    split: (members, said) =>
      `A retrieve of ${plural(members, 'profile, permission set or group', 'profiles, permission sets and groups')} with the components they can give access to failed and was tried again in two halves, each with all those components. ${said}`,
    retrieves: 0,
    failures: 0,
    tooLarge: 0,
    failed: null,
    givenUp: false,
  };
  const translationPass: Pass = {
    with: [...translated, ...beside],
    keeps: RETRIEVE_DEPENDENT_TYPES,
    split: (members, said) =>
      `A retrieve of ${plural(members, 'translation', 'translations')} with the components they translate failed and was tried again in two halves, each with all those components. ${said}`,
    retrieves: 0,
    failures: 0,
    tooLarge: 0,
    failed: null,
    givenUp: false,
  };
  const idOf = (component: ChunkMember): string => `${component.type}\n${component.fullName}`;
  /**
   * Each name of each component the snapshot holds that a translation of one component translates, by each of them:
   * the name the org listed it with and the one it came back with (decision record 0161).
   */
  const translatedNames = new Map<string, readonly string[]>();
  if (translations.length > 0) {
    for (const type of Object.values(TRANSLATION_OF)) {
      for (const names of heldNames(store, snapshotId, [type])) {
        for (const name of names) translatedNames.set(`${type}\n${name}`, names);
      }
    }
  }
  const take = async (pass: Pass, part: readonly ChunkMember[]): Promise<void> => {
    if (pass.givenUp || part.length === 0) return;
    seq += 1;
    pass.retrieves += 1;
    const dir = join(workDir, `access-${String(seq)}`);
    const got = await retrieveBeside(api, [...part, ...pass.with], source, dir, tuning, part.length > 1);
    if (got.kind !== 'got') {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      pass.failures += 1;
      pass.tooLarge = ZIP_NOT_TAKEN.has(got.code) ? pass.tooLarge + 1 : 0;
      pass.failed = { said: got.said, code: got.code };
      if (got.kind === 'lost' || pass.failures >= tuning.failuresInARow || pass.tooLarge >= tuning.startsPerChunk) {
        pass.givenUp = true;
        return;
      }
      if (part.length === 1) return;
      store.write(() => {
        issue(store, snapshotId, 'info', 'CHUNK_SPLIT', pass.split(part.length, got.said), {
          members: part.length,
          said: got.said,
          code: got.code,
        });
      });
      const half = Math.ceil(part.length / 2);
      await take(pass, part.slice(0, half));
      await take(pass, part.slice(half));
      return;
    }
    pass.failures = 0;
    pass.tooLarge = 0;
    const all = new Set(got.unpacked.components.map(idOf));
    const kept = got.unpacked.components.filter((component) => pass.keeps.has(component.type));
    const unread = [...got.unpacked.problems.map((problem) => problem.at), ...got.unpacked.unresolved];
    // A translation of one component is kept only where that component came back with it, or the snapshot holds none
    // of that name, and where nothing the library could not read is of it: otherwise it may lack the entries of that
    // component, or of its fields.
    const notWhole = new Set(
      kept
        .filter((component) => {
          if (!TRANSLATION_TYPES.includes(component.type)) return false;
          if (unread.some((at) => isOfTranslation(at, component))) return true;
          const of = TRANSLATION_OF[component.type];
          const dash = component.fullName.lastIndexOf('-');
          if (of === undefined || dash <= 0) return false;
          const names = translatedNames.get(`${of}\n${component.fullName.slice(0, dash)}`);
          return names !== undefined && !names.some((name) => all.has(`${of}\n${name}`));
        })
        .map(idOf),
    );
    // The translation of a field goes with that of its object.
    const objectsNotWhole = new Set(
      kept.filter((one) => one.type === WITH_PARTS && notWhole.has(idOf(one))).map((one) => one.fullName),
    );
    const came = kept.filter(
      (component) =>
        !notWhole.has(idOf(component)) &&
        !(
          RETRIEVE_DEPENDENT_PARTS.has(component.type) &&
          objectsNotWhole.has(component.fullName.slice(0, component.fullName.indexOf('.')))
        ),
    );
    const cameIds = new Set(came.map(idOf));
    const files = new Set(came.flatMap((component) => component.files));
    store.write(() => {
      // A translation of an object holds a file of each field it translates in its folder. A file its chunk gave that
      // did not come back now is of a field the chunk asked for and this retrieve gave no entry of: it goes, and so does
      // the translation of the field (decision record 0161).
      const partsOf = new Map<string, ChunkMember[]>();
      if (came.some((component) => component.type === WITH_PARTS)) {
        for (const one of heldComponents(store, snapshotId, [...RETRIEVE_DEPENDENT_PARTS])) {
          const parent = one.fullName.slice(0, one.fullName.indexOf('.'));
          const list = partsOf.get(parent);
          if (list === undefined) partsOf.set(parent, [one]);
          else list.push(one);
        }
      }
      for (const component of came) {
        if (component.type !== WITH_PARTS) continue;
        for (const folder of foldersUnderName(component.files, component.fullName)) {
          for (const path of snapshotFilesBelow(store, snapshotId, folder)) {
            if (!files.has(path)) removeSnapshotFile(store, snapshotId, path);
          }
        }
        for (const one of partsOf.get(component.fullName) ?? []) {
          if (!cameIds.has(idOf(one))) markNoLongerHeld(store, snapshotId, one);
        }
      }
      for (const component of came) {
        for (const path of component.files) putSnapshotFile(store, snapshotId, path, got.unpacked.tree.read(path));
      }
      // A component of the four types, a translation or a setting of a profile that its chunk did not bring is in the
      // snapshot now.
      noteOtherNames(store, snapshotId, markRetrieved(store, snapshotId, came, { asked: part, notFound: [] }));
      refreshCoverage(store, snapshotId);
    });
    for (const component of came) cameBack.add(`${component.type}\n${component.fullName}`);
    if (pass === accessPass) {
      for (const component of got.unpacked.components) {
        if (BESIDE_TYPES.includes(component.type)) definitions.add(component.fullName);
      }
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  };
  await take(accessPass, access);
  await take(translationPass, translations);
  // The profiles the snapshot holds now: those a refresh took over, those its chunks brought, and one whose chunk failed
  // and that the retrieve of the access components brought (decision record 0178).
  const profiles = settings.length === 0 ? [] : retrievedComponents(store, snapshotId, ['Profile']).sort(byName);
  const settingsPass: Pass = {
    with: profiles,
    keeps: new Set(PROFILE_SETTING_TYPES),
    split: (members, said) =>
      `A retrieve of ${plural(members, 'setting of a profile', 'settings of profiles')} with the profiles failed and was tried again in two halves, each with all the profiles. ${said}`,
    retrieves: 0,
    failures: 0,
    tooLarge: 0,
    failed: null,
    givenUp: false,
  };
  // Without a profile they would be asked for as their chunks asked for them: they keep what the chunks gave, and the
  // warning names them.
  if (profiles.length > 0) await take(settingsPass, settings);
  // What is kept of a retrieve: the four types, the translations with the translations of fields, and the settings of
  // profiles.
  const ofAccess = new Set([...ACCESS_TYPES, ...RETRIEVE_DEPENDENT_TYPES, ...PROFILE_SETTING_TYPES]);

  const { failed, givenUp } = accessPass;
  store.write(() => {
    removeIssues(store, snapshotId, [
      'ACCESS_INCOMPLETE',
      'FLOW_ACCESS_UNKNOWN',
      'TRANSLATIONS_INCOMPLETE',
      'PROFILE_SETTINGS_INCOMPLETE',
    ]);
    // The failure of a chunk that named only components of the four types, translations and settings of profiles, each
    // of which the snapshot holds now.
    removeIssuesWhere(store, snapshotId, 'RETRIEVE_FAILED', (one) => {
      const names = one.details?.['components'];
      if (!Array.isArray(names) || names.length === 0 || one.details?.['count'] !== names.length) return false;
      return names.every((name) => {
        if (typeof name !== 'string') return false;
        const space = name.indexOf(' ');
        const member = { type: name.slice(0, space), fullName: name.slice(space + 1) };
        return space > 0 && ofAccess.has(member.type) && isRetrieved(store, snapshotId, member);
      });
    });
    const held = heldComponents(store, snapshotId, ACCESS_TYPES).sort(byName);
    // Those a refresh took over hold what they held in the snapshot before, which had no `ACCESS_INCOMPLETE`.
    const partial =
      lentBy !== null
        ? []
        : held
            .filter((one) => !cameBack.has(`${one.type}\n${one.fullName}`))
            .map((one) => `${one.type} ${one.fullName}`);
    const types = [...new Set(access.map((one) => one.type))].sort(byCodeUnit);
    if (partial.length > 0) {
      const partialTypes = [...new Set(partial.map((one) => one.slice(0, one.indexOf(' '))))].sort(byCodeUnit);
      const one = partial.length === 1;
      const why =
        (failed === null ? '' : ` The last retrieve that failed: ${asSentence(failed.said)}`) +
        (givenUp ? ' After it, the rest was not asked for.' : '');
      // A file of an earlier run of a snapshot that is continued can hold more than its chunk let through.
      issue(
        store,
        snapshotId,
        'warning',
        'ACCESS_INCOMPLETE',
        `${plural(partial.length, 'component', 'components')} of the ${partialTypes.length === 1 ? 'type' : 'types'} ${andList(partialTypes)} did not come back in the retrieve of the access components, so ${one ? 'it' : 'they'} may hold only the part of the access settings that ${one ? 'its' : 'their'} chunk let through.${why} The first: ${partial[0] ?? ''}`,
        {
          types: partialTypes,
          ...named(partial),
          givenUp,
          ...(failed === null ? {} : { said: failed.said, code: failed.code }),
        },
      );
    }
    // A profile of the test org came back with its entries for flows only where the retrieve held their definitions
    // (decision records 0128 and 0129). A permission set holds them also without. A flow is matched to a definition
    // that came back by the name the org listed it with or the one it came back with, and named by the latter, the
    // name of its key.
    const withoutDefinition = heldNames(store, snapshotId, ['Flow'])
      .filter((names) => !names.some((name) => definitions.has(name)))
      .map((names) => names.at(-1) ?? '')
      .sort(byCodeUnit);
    const profilesBack = held
      .filter((one) => one.type === 'Profile' && cameBack.has(`${one.type}\n${one.fullName}`))
      .map((one) => `${one.type} ${one.fullName}`);
    const flowGap = withoutDefinition.length > 0 && profilesBack.length > 0;
    // A translation that did not come back holds what its chunk gave (decision record 0161).
    const heldTranslations = heldComponents(store, snapshotId, TRANSLATION_TYPES).sort(byName);
    const staleTranslations = heldTranslations
      .filter((one) => !cameBack.has(`${one.type}\n${one.fullName}`))
      .map((one) => `${one.type} ${one.fullName}`);
    if (staleTranslations.length > 0) {
      const staleTypes = [...new Set(staleTranslations.map((one) => one.slice(0, one.indexOf(' '))))].sort(byCodeUnit);
      const one = staleTranslations.length === 1;
      const { failed: lastFailed, givenUp: gaveUp } = translationPass;
      const why =
        (lastFailed === null ? '' : ` The last retrieve that failed: ${asSentence(lastFailed.said)}`) +
        (gaveUp ? ' After it, the rest was not asked for.' : '');
      issue(
        store,
        snapshotId,
        'warning',
        'TRANSLATIONS_INCOMPLETE',
        `${plural(staleTranslations.length, 'translation', 'translations')} of the ${staleTypes.length === 1 ? 'type' : 'types'} ${andList(staleTypes)} did not come back with what ${one ? 'it translates' : 'they translate'} in a retrieve of the translations, so ${one ? 'it' : 'they'} may hold only the entries of the components ${one ? 'its' : 'their'} chunk asked for.${why} The first: ${staleTranslations[0] ?? ''}`,
        {
          types: staleTypes,
          ...named(staleTranslations),
          givenUp: gaveUp,
          ...(lastFailed === null ? {} : { said: lastFailed.said, code: lastFailed.code }),
        },
      );
    }
    // A setting of a profile that did not come back holds what its chunk gave (decision record 0178).
    const heldSettings =
      settings.length === 0 ? [] : heldComponents(store, snapshotId, PROFILE_SETTING_TYPES).sort(byName);
    const staleSettings = heldSettings
      .filter((one) => !cameBack.has(`${one.type}\n${one.fullName}`))
      .map((one) => `${one.type} ${one.fullName}`);
    if (staleSettings.length > 0) {
      const staleTypes = [...new Set(staleSettings.map((one) => one.slice(0, one.indexOf(' '))))].sort(byCodeUnit);
      const one = staleSettings.length === 1;
      const { failed: lastFailed, givenUp: gaveUp } = settingsPass;
      const why =
        profiles.length === 0
          ? ' The snapshot holds no profile to ask for them with.'
          : (lastFailed === null ? '' : ` The last retrieve that failed: ${asSentence(lastFailed.said)}`) +
            (gaveUp ? ' After it, the rest was not asked for.' : '');
      issue(
        store,
        snapshotId,
        'warning',
        'PROFILE_SETTINGS_INCOMPLETE',
        `${plural(staleSettings.length, 'setting of a profile', 'settings of profiles')} of the ${staleTypes.length === 1 ? 'type' : 'types'} ${andList(staleTypes)} did not come back with the profiles in a retrieve of the settings, so ${one ? 'it' : 'they'} may be held as ${one ? 'its' : 'their'} chunk gave ${one ? 'it' : 'them'}, which the org may hand out otherwise without the profiles.${why} The first: ${staleSettings[0] ?? ''}`,
        {
          types: staleTypes,
          ...named(staleSettings),
          givenUp: gaveUp,
          ...(lastFailed === null ? {} : { said: lastFailed.said, code: lastFailed.code }),
        },
      );
    }
    if (flowGap) {
      const one = profilesBack.length === 1;
      const leftOut = readCoverage(store, snapshotId).some(
        (type) => type.type === 'FlowDefinition' && type.listing === 'excluded',
      );
      const why = leftOut
        ? 'The source leaves the type FlowDefinition out (exclude_types).'
        : `No definition of ${withoutDefinition.length === 1 ? 'it' : 'them'} came back with them.`;
      issue(
        store,
        snapshotId,
        'warning',
        'FLOW_ACCESS_UNKNOWN',
        `${plural(profilesBack.length, 'profile', 'profiles')} came back from the retrieve of the access components without the ${withoutDefinition.length === 1 ? 'definition' : 'definitions'} of ${plural(withoutDefinition.length, 'flow', 'flows')}, so ${one ? 'it' : 'they'} may lack ${one ? 'its' : 'their'} access to ${withoutDefinition.length === 1 ? 'it' : 'them'}: a profile of the test org came back with its entries for flows only where the retrieve held their definitions. ${why} The first flow: ${withoutDefinition[0] ?? ''}`,
        {
          types: ['Profile'],
          ...named(profilesBack),
          flows: withoutDefinition.slice(0, NAMES_PER_ISSUE),
          flowCount: withoutDefinition.length,
          excluded: leftOut,
        },
      );
    }
    // A refresh that took them over keeps what the snapshot before said of their access to flows.
    const lentGaps = lentBy === null ? [] : readIssuesOf(store, lentBy, 'FLOW_ACCESS_UNKNOWN');
    for (const gap of lentGaps) issue(store, snapshotId, gap.severity, gap.code, gap.message, gap.details ?? {});
    const endedAt = now();
    const whole = held.length - partial.length;
    const gapOf = (profileCount: number, flowCount: number): string =>
      `, but ${plural(profileCount, 'profile', 'profiles')} may lack ${profileCount === 1 ? 'its' : 'their'} access to ${plural(flowCount, 'flow', 'flows')}`;
    const lentGap = lentGaps[0]?.details;
    const but = flowGap
      ? gapOf(profilesBack.length, withoutDefinition.length)
      : lentGap !== undefined && lentGap !== null
        ? gapOf(Number(lentGap['count'] ?? 0), Number(lentGap['flowCount'] ?? 0))
        : '';
    const holds =
      lentBy !== null
        ? held.length === 0
          ? ''
          : ` ${held.length === 1 ? 'It holds' : 'Each holds'} every access setting it held there${but}.`
        : access.length === 0
          ? ''
          : held.length === 0
            ? ` The snapshot holds ${access.length === 1 ? 'no such component' : 'none of them'}.`
            : partial.length === 0 && held.length === access.length
              ? ` ${held.length === 1 ? 'It holds' : 'Each holds'} every access setting${but}.`
              : ` Of the ${plural(held.length, 'component', 'components')} of the four types the snapshot holds, ${String(whole)} ${whole === 1 ? 'holds' : 'hold'} every access setting${but}.`;
    const translationsWhole = heldTranslations.length - staleTranslations.length;
    const translationsCame =
      translations.length === 0
        ? ''
        : heldTranslations.length === 0
          ? ` The snapshot holds ${translations.length === 1 ? 'no such translation' : 'none of the translations'}.`
          : staleTranslations.length === 0 && heldTranslations.length === translations.length
            ? ` ${heldTranslations.length === 1 ? 'The translation' : 'Each translation'} came back.`
            : ` Of the ${plural(heldTranslations.length, 'translation', 'translations')} the snapshot holds, ${String(translationsWhole)} came back.`;
    const translationTypes = [...new Set(translations.map((one) => one.type))].sort(byCodeUnit);
    const ofTypes = (count: number, what: [string, string], typeNames: readonly string[]): string =>
      `${plural(count, what[0], what[1])} of the ${typeNames.length === 1 ? 'type' : 'types'} ${andList(typeNames)}`;
    const askedFor = [
      ...(access.length === 0 ? [] : [ofTypes(access.length, ['component', 'components'], types)]),
      ...(translations.length === 0
        ? []
        : [ofTypes(translations.length, ['translation', 'translations'], translationTypes)]),
    ].join(' and ');
    const count = access.length + translations.length;
    const they = count === 1 ? 'it' : 'they';
    const does =
      access.length === 0
        ? count === 1
          ? 'translates'
          : 'translate'
        : translations.length === 0
          ? 'can give access to'
          : 'can give access to or translate';
    const asked =
      count === 0
        ? ''
        : `${askedFor} ${count === 1 ? 'was' : 'were'} asked for again with the ${plural(besides, 'component', 'components')} ${they} ${does}${beside.length === 0 ? '' : ` and ${plural(beside.length, 'definition of a flow', 'definitions of flows')}`}, in ${plural(accessPass.retrieves + translationPass.retrieves, 'retrieve', 'retrieves')}.`;
    const settingTypes = [...new Set(settings.map((one) => one.type))].sort(byCodeUnit);
    const settingsWhole = heldSettings.length - staleSettings.length;
    const settingsCame =
      heldSettings.length === 0
        ? ` The snapshot holds ${settings.length === 1 ? 'no such setting' : 'none of them'}.`
        : staleSettings.length === 0 && heldSettings.length === settings.length
          ? ` ${heldSettings.length === 1 ? 'It' : 'Each'} came back.`
          : ` Of the ${plural(heldSettings.length, 'setting', 'settings')} the snapshot holds, ${String(settingsWhole)} came back.`;
    const settingsAsked =
      settings.length === 0
        ? ''
        : profiles.length === 0
          ? `${ofTypes(settings.length, ['setting of a profile', 'settings of profiles'], settingTypes)} ${settings.length === 1 ? 'was' : 'were'} not asked for again, since the snapshot holds no profile.${settingsCame}`
          : `${ofTypes(settings.length, ['setting of a profile', 'settings of profiles'], settingTypes)} ${settings.length === 1 ? 'was' : 'were'} asked for again with the ${plural(profiles.length, 'profile', 'profiles')} the snapshot holds, in ${plural(settingsPass.retrieves, 'retrieve', 'retrieves')}.${settingsCame}`;
    const lent =
      lentBy === null
        ? ''
        : `${plural(held.length, 'component', 'components')} of the four types ${held.length === 1 ? 'was' : 'were'} taken over from snapshot #${String(lentBy)}, which the snapshot refreshes, and not asked for again.`;
    const said = `${lent}${lent !== '' && asked !== '' ? ' ' : ''}${asked}${holds}${translationsCame}`;
    issue(
      store,
      snapshotId,
      'info',
      'ACCESS_RETRIEVED',
      `${settingsAsked === '' ? said : said === '' ? settingsAsked : `${said} ${settingsAsked}`} ${took(startedAt, endedAt)}`,
      {
        ...(lentBy === null ? {} : { takenOverFrom: lentBy, takenOver: held.length }),
        asked: access.length,
        granted: besides,
        definitions: beside.length,
        retrieves: seq,
        whole,
        held: held.length,
        translations: translations.length,
        translationsHeld: heldTranslations.length,
        translationsWhole,
        settings: settings.length,
        settingsHeld: heldSettings.length,
        settingsWhole,
        startedAt,
        endedAt,
      },
    );
  });
}

/** Why the snapshot is not asked for the active version of a flow, by the reason `FLOW_VERSION_UNKNOWN` gives. */
const NOT_ASKED: Readonly<Record<string, string>> = {
  'no-definition': 'The snapshot holds no definition of the flow, which would name its active version.',
  excluded:
    'The snapshot holds no definition of the flow, which would name its active version: the source leaves the type FlowDefinition out (exclude_types).',
  'definition-unreadable': 'The file of its definition cannot be read, or names no number that can be read.',
};

/**
 * Puts the active version of a flow in the place of a version that is not active (decision records 0060 and
 * 0062).
 *
 * A flow whose file says that it is not active, and whose definition names an active version, is asked for once
 * more by its name with that number. The file that comes back is taken if it says that it is active, under the
 * path of the flow. The note `FLOW_NEWER_VERSION` says that the flow has a newer version that is not analysed,
 * unless the file came back as the latest version: the flow was made active since its chunk was read. If no such
 * file comes back, the file of the newer version is taken out of the snapshot too: the flow counts as listed and
 * not handed out, and the note `ACTIVE_FLOW_NOT_RETRIEVED` says why. A flow without a definition, and one the org
 * listed under another name than that of its file, is kept as it came, with the warning `FLOW_VERSION_UNKNOWN`.
 *
 * The retrieves are made with the care a chunk gets (`retrieveBeside`). A retrieve that fails is tried in two
 * halves, down to the one flow, and the note `CHUNK_SPLIT` says so. After `failuresInARow` retrieves in a row
 * that gave nothing, the snapshot stops, as it does for chunks.
 *
 * What is done is written with the file it is about, so a snapshot that is interrupted here does not do it twice:
 * the file is active then, or not there.
 */
async function fetchActiveFlows(
  store: Store,
  snapshotId: number,
  api: MetadataApi,
  source: string,
  workDir: string,
  tuning: OrgSnapshotTuning,
  progress: (event: SnapshotProgress) => void,
): Promise<void> {
  const { fetch, unknown } = flowsNotActive(snapshotTree(store, snapshotId));
  const leftOut = readCoverage(store, snapshotId).some(
    (type) => type.type === 'FlowDefinition' && type.listing === 'excluded',
  );
  const asked: FlowToFetch[] = [];
  const notKnown: { message: string; details: Record<string, JsonValue>; flow: string }[] = unknown.map((one) => {
    const reason = one.reason === 'no-definition' && leftOut ? 'excluded' : one.reason;
    return {
      flow: one.flow,
      message: `The flow ${one.flow} came back as a version that is ${one.state}. ${NOT_ASKED[reason] ?? ''} It is analysed as it came, and it is not known whether another version of it is active.`,
      details: { flow: one.flow, state: one.state, reason },
    };
  });
  for (const flow of fetch) {
    // A flow of a package that came back without its prefix is asked for by no name the org was seen to answer.
    if (isListed(store, snapshotId, { type: 'Flow', fullName: flow.flow })) asked.push(flow);
    else {
      notKnown.push({
        flow: flow.flow,
        message: `The flow ${flow.flow} came back as a version that is ${flow.state}. Its definition names version ${String(flow.version)} as active, and the org lists no flow under the name of its file, so that version is not asked for by its number. The flow is analysed as it came, which is not its active version.`,
        details: { flow: flow.flow, state: flow.state, reason: 'not-listed', version: flow.version },
      });
    }
  }
  store.write(() => {
    removeIssues(store, snapshotId, ['FLOW_VERSION_UNKNOWN']);
    for (const { flow, message, details } of notKnown) {
      addIssue(store, snapshotId, {
        severity: 'warning',
        code: 'FLOW_VERSION_UNKNOWN',
        message,
        componentKey: buildKey({ type: 'Flow', fullName: flow }),
        // The type lets an impact answer that covers flows count the warning (`countIssues`).
        details: { ...details, types: ['Flow'] },
      });
    }
  });
  if (asked.length === 0) return;
  progress({ step: 'flow-versions', snapshot: snapshotId, flows: asked.length });

  let seq = 0;
  let failures = 0;
  /** Stops the snapshot after too many retrieves in a row that gave nothing, as `retrieveChunks` does. */
  const stopIfFailing = (said: string, code: string | null): void => {
    if (failures < tuning.failuresInARow) return;
    throw new EngineError(
      'SOURCE_READ_FAILED',
      `${String(failures)} retrieves in a row from the org of the source "${source}" failed. The last: ${said}`,
      { details: { reason: 'RETRIEVES_FAILING', source, said, code } },
    );
  };
  const take = async (flows: readonly FlowToFetch[]): Promise<void> => {
    seq += 1;
    const dir = join(workDir, `flows-${String(seq)}`);
    const members = flows.map(({ flow, version }) => ({ type: 'Flow', fullName: versionName(flow, version) }));
    const got = await retrieveBeside(api, members, source, dir, tuning, flows.length > 1);
    failures = got.kind === 'got' ? 0 : failures + 1;
    if (got.kind === 'failed' && flows.length > 1) {
      // One version that cannot be handed out fails the retrieve of all. Each half is tried, down to the one.
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      store.write(() => {
        issue(
          store,
          snapshotId,
          'info',
          'CHUNK_SPLIT',
          `A retrieve of the active versions of ${plural(flows.length, 'flow', 'flows')} failed and was tried again in two halves. ${got.said}`,
          { members: flows.length, said: got.said, code: got.code },
        );
      });
      stopIfFailing(got.said, got.code);
      const half = Math.ceil(flows.length / 2);
      await take(flows.slice(0, half));
      await take(flows.slice(half));
      return;
    }
    store.write(() => {
      let takenOut = false;
      for (const { flow, state, version } of flows) {
        const found = got.kind === 'got' ? activeVersionIn(got.unpacked.tree, flow, version) : null;
        const componentKey = buildKey({ type: 'Flow', fullName: flow });
        if (found !== null && found.content !== null) {
          putSnapshotFile(store, snapshotId, flowPath(flow), found.content);
          // A file that came back as the latest version is the active one: the flow was made active since its
          // chunk was read, and has no newer version.
          if (found.latest) continue;
          addIssue(store, snapshotId, {
            severity: 'info',
            code: 'FLOW_NEWER_VERSION',
            message: `The flow ${flow} has a version that is newer than its active version ${String(version)}, and is ${state}. The snapshot holds the active version, and the newer one is not analysed.`,
            componentKey,
            details: { flow, version, newer: state },
          });
          continue;
        }
        removeSnapshotFile(store, snapshotId, flowPath(flow));
        markNotRetrieved(store, snapshotId, { type: 'Flow', fullName: flow });
        takenOut = true;
        const said = got.kind === 'got' ? notActiveSaid(got, flow, version, found) : got.said;
        addIssue(store, snapshotId, {
          severity: 'info',
          code: 'ACTIVE_FLOW_NOT_RETRIEVED',
          message: `The flow ${flow} came back as a version that is ${state}, and its active version ${String(version)} did not come back when it was asked for by its number. ${asSentence(said)} The flow is not in the snapshot, and the newer version is not analysed in its place.`,
          componentKey,
          details: { flow, version, newer: state, said },
        });
      }
      if (takenOut) refreshCoverage(store, snapshotId);
    });
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    if (got.kind !== 'got') stopIfFailing(got.said, got.code);
  };
  for (let at = 0; at < asked.length; at += tuning.flowsPerRetrieve) {
    await take(asked.slice(at, at + tuning.flowsPerRetrieve));
  }
}

/**
 * What a retrieve that came back says about a flow whose active version is not among its files: the states of
 * the files of the flow that did come back, or the remark of Salesforce about the name with the number, and the
 * files it handed out that could not be read as metadata.
 */
function notActiveSaid(
  got: Extract<BesideOutcome, { kind: 'got' }>,
  flow: string,
  version: number,
  found: ReturnType<typeof activeVersionIn> | null,
): string {
  if (found !== null && found.content === null && found.states.length > 0) {
    return `What came back is ${found.states.join(' and ')}.`;
  }
  // A remark of Salesforce names the member it is about. The one about this flow is given, if there is one.
  const remark = got.remarks.find((one) => one.includes(`'${versionName(flow, version)}'`));
  const [problem] = got.unpacked.problems;
  return [
    'No file of it came back.',
    ...(remark === undefined ? [] : [asSentence(`Salesforce remarked: ${remark}`)]),
    ...(problem === undefined
      ? []
      : [
          `${plural(got.unpacked.problems.length, 'file', 'files')} of the retrieve could not be read as metadata. The first: ${problem.at}: ${problem.message}`,
        ]),
  ].join(' ');
}

/** What a snapshot asked the org to describe, in the order it asked, what the org said, and when it was asked. */
interface Described {
  readonly objects: readonly string[];
  readonly reading: DescriptionReading;
  readonly startedAt: string;
}

/**
 * Asks the org to describe every object of which the snapshot holds a file, and every object its flows read that the
 * list of the objects of the org names and the snapshot holds no file of (decision record 0207), and stores the
 * descriptions with the snapshot (decision record 0085), so that every analysis of the snapshot checks names against
 * the org without the org. The snapshot does not depend on them: an org that does not describe an object leaves a
 * warning, and the snapshot goes on. It comes after the list of the objects and before the snapshot ends, so that a
 * snapshot that is interrupted here asks again.
 */
async function readObjectDescriptions(
  store: Store,
  snapshot: number,
  session: OrgSession,
  apiVersion: string,
  tuning: OrgSnapshotTuning,
  progress: (event: SnapshotProgress) => void,
): Promise<Described> {
  const withFiles = objectsWithFiles(store, snapshot);
  const objects = [...withFiles, ...flowObjectsOf(store, snapshot, withFiles)];
  progress({ step: 'describing', snapshot, done: 0, total: objects.length });
  const startedAt = now();
  const reading = await describeObjects(session, objects, {
    apiVersion,
    limits: tuning.descriptions,
    onProgress: (done, total) => {
      progress({ step: 'describing', snapshot, done, total });
    },
  });
  keepDescriptions(store, snapshot, objects, reading, { startedAt, readAt: now() });
  return { objects, reading, startedAt };
}

/**
 * Describes the objects the flows read that the list of the objects of the org names, where the list came only after
 * the descriptions, and keeps them with those (decision record 0211). One reading of the descriptions, as if they had
 * been asked for at once.
 */
async function describeWhatFlowsRead(
  store: Store,
  snapshot: number,
  session: OrgSession,
  apiVersion: string,
  tuning: OrgSnapshotTuning,
  progress: (event: SnapshotProgress) => void,
  before: Described,
): Promise<void> {
  const asked = new Set(before.objects.map((object) => foldName(object)));
  const more = flowObjectsOf(store, snapshot, objectsWithFiles(store, snapshot)).filter(
    (object) => !asked.has(foldName(object)),
  );
  if (more.length === 0) return;
  const objects = [...before.objects, ...more];
  progress({ step: 'describing', snapshot, done: before.objects.length, total: objects.length });
  const reading = await describeObjects(session, more, {
    apiVersion,
    limits: tuning.descriptions,
    onProgress: (done) => {
      progress({ step: 'describing', snapshot, done: before.objects.length + done, total: objects.length });
    },
  });
  const descriptions = [...before.reading.descriptions, ...reading.descriptions];
  const together: DescriptionReading = {
    descriptions,
    state: descriptions.length === objects.length ? 'whole' : descriptions.length === 0 ? 'none' : 'partial',
    requests: before.reading.requests + reading.requests,
    unknown: [...before.reading.unknown, ...reading.unknown],
    failed: [...before.reading.failed, ...reading.failed],
    code: before.reading.code ?? reading.code,
  };
  keepDescriptions(store, snapshot, objects, together, { startedAt: before.startedAt, readAt: now() });
}

/** Stores a reading of the descriptions of `objects`, and the warning of one that is not whole. */
function keepDescriptions(
  store: Store,
  snapshot: number,
  objects: readonly string[],
  reading: DescriptionReading,
  times: { readonly startedAt: string; readonly readAt: string },
): void {
  store.write(() => {
    writeDescriptions(store, snapshot, reading, times);
    // A snapshot that was interrupted after an earlier reading has the warning of that reading.
    removeIssues(store, snapshot, ['DESCRIPTIONS_PARTIAL']);
    if (reading.state === 'whole') return;
    const { unknown, failed } = { unknown: reading.unknown.length, failed: reading.failed.length };
    const parts = [
      ...(unknown === 0 ? [] : [`it does not know ${String(unknown)}`]),
      ...(failed === 0
        ? []
        : [`${unknown === 0 ? 'it ' : ''}gave no description of ${String(failed)} (${reading.code ?? 'NO_CODE'})`]),
    ];
    issue(
      store,
      snapshot,
      'warning',
      'DESCRIPTIONS_PARTIAL',
      `The org did not describe ${String(unknown + failed)} of the ${plural(objects.length, 'object', 'objects')} the snapshot holds a file of or its flows read: ${parts.join(', and ')}.`,
      {
        asked: objects.length,
        unknown: reading.unknown.length,
        failed: reading.failed.length,
        code: reading.code,
        requests: reading.requests,
        // The first of them by name, so that a user can look them up.
        unknownObjects: reading.unknown.slice(0, NAMES_PER_ISSUE),
        failedObjects: reading.failed.slice(0, NAMES_PER_ISSUE),
      },
    );
  });
}

/**
 * The objects the flows of a snapshot of an org read that the list of the objects of the org names and the snapshot
 * holds no file of (decision record 0207). The files of the flows are those of the folder `flows`, as the Metadata API
 * hands them out. None where the org gave no list.
 */
function flowObjectsOf(store: Store, snapshot: number, withFiles: readonly string[]): string[] {
  const list = readObjectList(store, snapshot);
  if (list?.state !== 'whole') return [];
  const tree = snapshotTreeBelow(store, snapshot, 'flows');
  // One file at a time, so that the files of the flows of a large org are not held at once.
  function* flows(): Generator<Uint8Array> {
    for (const path of tree.files) yield tree.read(path);
  }
  return objectsFlowsRead(flows(), list.objects, withFiles);
}

/**
 * Asks the org for the list of its objects, and stores their names with the snapshot (decision records 0168 and
 * 0169), so that every analysis of the snapshot knows an object of Salesforce of which the snapshot holds no file,
 * without the org. The snapshot does not depend on it: an org that gives no list leaves a warning, and the snapshot
 * goes on. It comes after the cross-check and before the descriptions, which ask for the objects the flows read that
 * it names (decision record 0207), and where the org gave none, once more after them (decision record 0211), before
 * the snapshot ends, so that a snapshot that is interrupted here asks again. `earlier` is the number of requests a
 * reading before it sent, which the one stored counts with its own.
 */
async function askForObjectList(
  store: Store,
  snapshot: number,
  session: OrgSession,
  apiVersion: string,
  tuning: OrgSnapshotTuning,
  earlier = 0,
): Promise<void> {
  const startedAt = now();
  const answer = await listObjects(session, { apiVersion, limits: tuning.descriptions });
  const reading = { ...answer, requests: answer.requests + earlier };
  store.write(() => {
    writeObjectList(store, snapshot, reading, { startedAt, readAt: now() });
    // A snapshot that was interrupted after an earlier reading has the warning of that reading.
    removeIssues(store, snapshot, ['OBJECT_LIST_NOT_READ']);
    if (reading.state === 'whole') return;
    issue(
      store,
      snapshot,
      'warning',
      'OBJECT_LIST_NOT_READ',
      `The org gave no list of its objects (${reading.code ?? 'NO_CODE'}). An object of Salesforce that the snapshot holds no file of is known to the analysis only where the short lists of OrgLens name it.`,
      { code: reading.code, requests: reading.requests },
    );
  });
}

/** Why a refresh kept no row of the Dependency API of the snapshot before, in the words of the note. */
const NOTHING_KEPT: Readonly<Record<NothingKept, string>> = {
  'not-read': 'that snapshot holds no rows of the Dependency API that the org gave',
  'not-scoped': 'an earlier version of OrgLens read them without saying which of them it read whole, and not all',
  'none-whole':
    'it read the rows of none of the components the refresh took over whole, or of none whose rows are to components the org lists now as it did then',
};

/**
 * The note of a refresh about the rows of the Dependency API (decision record 0179): how many it kept of the snapshot
 * it refreshes, of how many components of which types, and how many requests it sent for the rest. Where it kept none,
 * it says why.
 */
function noteKept(store: Store, snapshotId: number, kept: KeptRows, reading: DependencyReading): void {
  const from = `snapshot #${String(kept.from)}`;
  // The org answered no query, and the rows were not kept (`null`): a component it kept may have had none.
  if (kept.keep === null || reading.kept === null) {
    const why = kept.keep === null ? NOTHING_KEPT[kept.why] : 'the org answered no query';
    issue(
      store,
      snapshotId,
      'info',
      'CROSS_CHECK_KEPT',
      `The cross-check kept no row of the Dependency API of ${from}, which the snapshot refreshes: ${why}. It asked the org for every row, as a whole snapshot does.`,
      { keptFrom: kept.from, rows: 0, components: 0, types: {}, why: kept.keep === null ? kept.why : 'not-answered' },
    );
    return;
  }
  const total = kept.components.reduce((sum, one) => sum + one.components, 0);
  const counted = kept.components.map((one) => `${one.type} ${String(one.components)}`);
  issue(
    store,
    snapshotId,
    'info',
    'CROSS_CHECK_KEPT',
    `The cross-check kept ${plural(reading.kept, 'row', 'rows')} of the Dependency API of ${from}, which the snapshot refreshes, of ${plural(total, 'component', 'components')} the refresh took over whose rows that snapshot read whole: ${andList(counted)}. It asked the org for every type as a whole snapshot does, and where the rows of one of these types are near the limit, for those of its other components and of one it kept.`,
    {
      keptFrom: kept.from,
      rows: reading.kept,
      components: total,
      types: Object.fromEntries(kept.components.map((one) => [one.type, one.components])),
      why: null,
    },
  );
}

/**
 * Asks the org what its Dependency API knows about references, and stores the rows with the snapshot (decision
 * record 0045). They are a second opinion on what the analysis finds, and the snapshot does not depend on
 * them: an org that does not answer leaves a warning, and the snapshot goes on.
 *
 * A row from a flow carries the id of a version of the flow, and the org lists a flow with the id of its latest
 * version only. An org that lists a flow is therefore asked first for the ids of the active and the latest version
 * of each flow (decision record 0067), and of every other version (decision record 0078), which are stored with the
 * rows.
 *
 * `spent`: the requests a reading before it sent, which the limit of requests of this reading leaves out, so that the
 * two together send no more than one reading may (decision record 0212).
 */
async function readCrossCheck(
  store: Store,
  snapshotId: number,
  source: string,
  session: OrgSession,
  apiVersion: string,
  tuning: OrgSnapshotTuning,
  onProgress: (requests: number, rows: number) => void,
  spent = 0,
): Promise<CrossCheck> {
  const listed = readListedIds(store, snapshotId);
  // A refresh keeps the rows of the components it took over, where the reading before read them whole, and asks the
  // org for the others (decision record 0179).
  const kept = keptDependencies(store, snapshotId, readSnapshot(store, source, snapshotId)?.refreshedFrom ?? null);
  const limits = dependencyLimits(tuning.dependencies);
  const versions = listed.some((item) => item.type === 'Flow')
    ? await readFlowVersions(session, {
        apiVersion,
        limits: { ...limits, requestsInAll: limits.requestsInAll - spent },
      })
    : null;
  // With the ids the org listed its components with, a query that is near the limit of rows can be asked again
  // for a part of the components. The ids of the versions of flows are among them: the org does not list the id
  // of an active version that has a newer one.
  const ids = new Map<string, string[]>();
  const add = (type: string, id: string): void => {
    const ofType = ids.get(type);
    if (ofType === undefined) ids.set(type, [id]);
    else ofType.push(id);
  };
  for (const item of listed) if (item.id !== null) add(item.type, item.id);
  for (const flow of versions?.flows ?? []) {
    for (const id of [flow.active, flow.latest, ...flow.others]) if (id !== null) add('Flow', id);
  }
  // Both readings count against the daily limit of requests of the org. They are counted together, and the rows
  // are read with the requests that are left.
  const before = versions?.requests ?? 0;
  const reading = await readDependencies(session, {
    apiVersion,
    limits: { ...limits, requestsInAll: limits.requestsInAll - spent - before },
    idsOfType: (type) => ids.get(type) ?? [],
    onProgress: (requests, rows) => {
      onProgress(before + requests, rows);
    },
    keep: kept?.keep ?? undefined,
  });
  return { reading, versions, kept, listed, requests: before + reading.requests, readAt: now() };
}

/**
 * Stores a reading of the Dependency API and its warnings. `again` is the reading before it and the one after it,
 * where the first stopped because the org could not be reached and was read again (decision record 0212): the
 * requests of both count, and a note says which is kept.
 */
function keepCrossCheck(store: Store, snapshotId: number, read: CrossCheck, again: ReadAgain | null): void {
  const { reading, versions, kept, listed } = read;
  const requests = again === null ? read.requests : again.first.requests + again.second.requests;
  store.write(() => {
    writeDependencies(store, snapshotId, { ...reading, requests }, read.readAt);
    writeFlowVersions(store, snapshotId, versions?.flows ?? []);
    // A snapshot that was interrupted after an earlier reading has the warning of that reading.
    removeIssues(store, snapshotId, [
      'CROSS_CHECK_NOT_READ',
      'CROSS_CHECK_PARTIAL',
      'FLOW_VERSIONS_NOT_READ',
      'CROSS_CHECK_KEPT',
      'CROSS_CHECK_READ_AGAIN',
    ]);
    if (again !== null) noteReadAgain(store, snapshotId, again);
    if (kept !== undefined) noteKept(store, snapshotId, kept, reading);
    if (reading.state === 'none') {
      issue(
        store,
        snapshotId,
        'warning',
        'CROSS_CHECK_NOT_READ',
        `The Dependency API of the org gave no answer (${reading.code ?? 'NO_CODE'}). What the analysis of this snapshot finds is not held against what Salesforce knows.`,
        { code: reading.code, requests },
      );
      return;
    }
    // An answer can also be whole and leave out a flow the org listed.
    const notNamed = versions === null ? 0 : flowsNotNamed(listed, versions.flows);
    if (versions !== null) {
      const said: string[] = [];
      if (versions.state !== 'whole' || notNamed > 0) {
        const which =
          versions.state === 'whole'
            ? `${plural(notNamed, 'flow', 'flows')} it listed`
            : `${versions.state === 'none' ? 'its flows' : 'all of its flows'} (${versions.code ?? 'NO_CODE'})`;
        said.push(
          `The org did not name the versions of ${which}. A row of the Dependency API from the active version of a flow that has a newer version is not compared: the org does not list the id of that version.`,
        );
      }
      // The org is asked for every version only where it named a flow.
      if (versions.flows.length > 0 && versions.versions.state !== 'whole') {
        said.push(
          `The org did not name ${versions.versions.state === 'none' ? 'the' : 'all the'} other versions of its flows (${versions.versions.code ?? 'NO_CODE'}). A row of the Dependency API from a version that is neither active nor the latest names a component the org did not list, and a query of the rows of flows that is near the limit of rows can be taken as cut off.`,
        );
      }
      if (said.length > 0) {
        issue(store, snapshotId, 'warning', 'FLOW_VERSIONS_NOT_READ', said.join(' '), {
          code: versions.code,
          state: versions.state,
          flows: versions.flows.length,
          notNamed,
          versionsCode: versions.versions.code,
          versionsState: versions.versions.state,
          requests: versions.requests,
        });
      }
    }
    if (reading.state === 'partial') {
      const left = reading.cutOff + reading.failed;
      const said: string[] = [];
      if (left > 0) {
        said.push(
          `${plural(left, 'query', 'queries')} of the Dependency API ${left === 1 ? 'was' : 'were'} cut off or failed. Rows are missing, or may be.`,
        );
      }
      const stop = reading.stopped;
      if (stop !== undefined) said.push(stoppedAt(stop));
      if (reading.unproven > 0) {
        said.push(
          `${plural(reading.unproven, 'query', 'queries')} near the limit of rows, or that failed, ${reading.unproven === 1 ? 'was' : 'were'} asked again component by component. The rows of a component the org did not list may be missing.`,
        );
      }
      issue(
        store,
        snapshotId,
        'warning',
        'CROSS_CHECK_PARTIAL',
        `${said.join(' ')} A reference that Salesforce knows and the analysis missed may go unseen.`,
        {
          cutOff: reading.cutOff,
          failed: reading.failed,
          unproven: reading.unproven,
          code: reading.code,
          rows: reading.rows.length,
          ...(stop === undefined
            ? {}
            : { stopped: { why: stop.why, code: stop.code, query: { ...stop.query }, notAsked: [...stop.notAsked] } }),
        },
      );
    }
  });
}

/** What a reading of the Dependency API asked and got, before it is stored. */
interface CrossCheck {
  readonly reading: DependencyReading;
  readonly versions: FlowVersionReading | null;
  readonly kept: KeptRows | undefined;
  readonly listed: readonly ListedId[];
  /** The requests of the reading, with those for the versions of flows. */
  readonly requests: number;
  /** When it ended. */
  readonly readAt: string;
}

/** A reading of the Dependency API that stopped because the org could not be reached, and the reading after it. */
interface ReadAgain {
  readonly first: CrossCheck;
  readonly second: CrossCheck;
  /** The reading the snapshot keeps. */
  readonly kept: 'first' | 'second';
}

/** Where a reading stopped because of the failure `code` of the kind `unreachable`, in words. */
const whereUnreachable = (code: string): string =>
  code === 'TIMEOUT' ? 'where the org did not answer in time' : 'where the org could not be reached';

/** Where and why a reading of the Dependency API stopped, and what it did not ask for, in a sentence. */
function stoppedAt(stop: DependencyStop): string {
  const { notAsked } = stop;
  const why = stop.why === 'unreachable' ? whereUnreachable(stop.code) : 'at a failure that holds for every query';
  const rows =
    notAsked.length === 0
      ? 'the rows'
      : `the rows of ${plural(notAsked.length, 'type', 'types')} it asks for by name (${notAsked.join(', ')}) and those`;
  return `The reading stopped ${why} (${stop.code}), at ${queryInWords(stop.query)}, and did not ask the queries after it: ${rows} of the other types were not asked for to the end.`;
}

/** A query of the Dependency API in words, by the types its condition names. */
function queryInWords(query: DependencyQuery): string {
  const from = query.from !== null ? ` from ${query.from}` : query.notFrom > 0 ? ' from the other types' : '';
  const to = query.to !== null ? ` to ${query.to}` : query.notTo > 0 ? ' to the types it does not name' : '';
  return from === '' && to === '' ? 'the first query, of every row' : `the query of the rows${from}${to}`;
}

/** The note that the reading of the Dependency API was read again, and which reading the snapshot keeps. */
function noteReadAgain(store: Store, snapshotId: number, again: ReadAgain): void {
  const { first, second } = again;
  const kept = again.kept === 'first' ? first : second;
  const code = first.reading.stopped?.code ?? 'NO_CODE';
  const twice = second.reading.stopped;
  issue(
    store,
    snapshotId,
    'info',
    'CROSS_CHECK_READ_AGAIN',
    `The reading of the Dependency API stopped ${whereUnreachable(code)} (${code}), and was read again after the descriptions${twice === undefined ? '' : `, and stopped again (${twice.code})`}. The snapshot holds the ${again.kept} reading, of ${plural(kept.reading.rows.length, 'row', 'rows')}${again.kept === 'first' ? ', which holds more rows' : ''}.`,
    {
      code,
      kept: again.kept,
      first: { requests: first.requests, rows: first.reading.rows.length },
      second: {
        requests: second.requests,
        rows: second.reading.rows.length,
        stopped: twice?.why ?? null,
        code: twice?.code ?? null,
      },
    },
  );
}

/**
 * Ends a snapshot whose chunks are all done: counts what came back against
 * what the org listed, names what is missing, and sets the status. The
 * snapshot is partial if something of the logic tier is missing.
 */
function finish(store: Store, snapshotId: number): void {
  store.write(() => {
    const coverage = new Map(readCoverage(store, snapshotId).map((row) => [row.type, row]));
    const counts = countInventory(store, snapshotId);
    const takenOver = countTakenOver(store, snapshotId);
    // The types of the access components that did not come back in the retrieve of their own.
    const typesOf = (code: string): Set<string> =>
      new Set(
        readIssuesOf(store, snapshotId, code).flatMap((one) => {
          const types = one.details?.['types'];
          return Array.isArray(types) ? types.filter((type) => typeof type === 'string') : [];
        }),
      );
    const incomplete = typesOf('ACCESS_INCOMPLETE');
    // The types of the translations that did not come back in that retrieve (decision record 0161).
    const untranslated = typesOf('TRANSLATIONS_INCOMPLETE');
    // The types of the settings of profiles that did not come back with the profiles (decision record 0178).
    const unsettled = typesOf('PROFILE_SETTINGS_INCOMPLETE');
    for (const [type, count] of [...counts].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const row = coverage.get(type);
      const notes = [row?.note ?? null];
      if (count.listed > count.retrieved) {
        const missing = missingComponents(store, snapshotId, type);
        const tier = tierOf(type);
        const said = (names: readonly string[]): string =>
          `${plural(names.length, 'component', 'components')} of the type ${type} that the org listed did not come back. The first: ${names[0] ?? ''}`;
        // A file of parts that the org lists and has no part for. Whether its parts could be listed is told by
        // the listing of their type, which is an error of its own if it failed.
        const parts = HOLDS_ONLY[type];
        if (parts !== undefined && (counts.get(parts)?.listed ?? 0) === 0) {
          issue(
            store,
            snapshotId,
            'warning',
            'NOT_RETRIEVED',
            `${said(missing)}. The org lists no component of the type ${parts}, and such a file holds nothing else, so the snapshot is not partial for it.`,
            { type, ...named(missing), tier, holdsNothing: true },
          );
        } else {
          // A component of a managed package installed in the org does not make the snapshot partial: Salesforce
          // does not hand out a protected one, and an answer leaves it out as the thing that refers. An answer
          // counts it as missing where a reference names it (decision record 0076).
          const ofPackages = missingOfPackages(store, snapshotId, type);
          const packaged = new Set(ofPackages);
          const own = missing.filter((name) => !packaged.has(name));
          if (own.length > 0) {
            issue(store, snapshotId, severityIn(tier), 'NOT_RETRIEVED', missingIn(tier, said(own)), {
              type,
              ...named(own),
              tier,
            });
          }
          if (ofPackages.length > 0) {
            issue(
              store,
              snapshotId,
              'warning',
              'NOT_RETRIEVED',
              `${plural(ofPackages.length, 'component', 'components')} of the type ${type} that the org listed as of a managed package installed in it did not come back. A component of a package does not make the snapshot partial: Salesforce does not hand out one that is protected. The first: ${ofPackages[0] ?? ''}`,
              { type, ...named(ofPackages), tier, ofPackages: true },
            );
          }
        }
      }
      if (count.unlisted > 0) {
        const unlisted = unlistedComponents(store, snapshotId, type);
        notes.push(`${plural(unlisted.length, 'component', 'components')} more came back that the org had not listed.`);
        issue(
          store,
          snapshotId,
          'info',
          'UNLISTED_COMPONENTS',
          `${plural(unlisted.length, 'component', 'components')} of the type ${type} came back that the org had not listed. ${unlisted.length === 1 ? 'It is' : 'They are'} in the snapshot. The first: ${unlisted[0] ?? ''}`,
          { type, ...named(unlisted) },
        );
      }
      const taken = takenOver.get(type) ?? 0;
      if (taken > 0) {
        notes.push(
          `${plural(taken, 'component was', 'components were')} taken over from the snapshot this one refreshes, where the org lists ${taken === 1 ? 'it' : 'them'} as unchanged since.`,
        );
      }
      if (incomplete.has(type)) notes.push(ACCESS_NOTE);
      // The translation of a field is a part of that of its object.
      if (
        untranslated.has(type) ||
        (RETRIEVE_DEPENDENT_PARTS.has(type) && untranslated.has('CustomObjectTranslation'))
      ) {
        notes.push(TRANSLATION_NOTE);
      }
      if (unsettled.has(type)) notes.push(SETTINGS_NOTE);
      const note = notes.filter((one) => one !== null).join(' ');
      addCoverage(store, snapshotId, {
        type,
        listed: count.listed,
        retrieved: count.retrieved,
        analysed: 0,
        listing: row?.listing ?? 'ok',
        note: note === '' ? null : note,
      });
    }
    // What was read decides, and of that what counts against the logic tier: only that is an error. An issue of
    // an analysis says nothing about the reading.
    const complete = !readIssues(store, snapshotId).some((one) => one.stage === 'read' && one.severity === 'error');
    finishSnapshot(store, snapshotId, {
      status: complete ? 'complete' : 'partial',
      finishedAt: now(),
      gitCommit: null,
    });
  });
}
