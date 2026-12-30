/**
 * The comparison of two snapshots as a client asks for it (decision records 0103, 0114 and 0115).
 *
 * The engine holds the components of two snapshots against each other (`engines/compare.ts`). This module finds the
 * two snapshots, reads what the comparison needs of each, and keeps apart what one side holds and the other did not
 * read: a component an org listed and did not hand out, one of a type the snapshot did not list or read, one of a type
 * that errors of its reading name, and, where a snapshot has errors of its reading that name no type, everything the
 * other side holds alone. Such a component is no difference, and the report lists it apart. The report says too
 * whether the comparison is complete: where a side is partial, its analysis had errors, or files or components of it
 * cannot be placed, something may be missing that it does not show.
 */
import { buildKey, parentKey, parseKey, type ComponentKey } from '../core/keys.ts';
import type { ReferenceKind } from '../core/references.ts';
import { engineVersion } from '../core/version.ts';
import { accessChanges, type AccessChanges, type AccessSide } from '../engines/access-changes.ts';
import { compareSnapshots, type ComparedComponent, type ComparedSide } from '../engines/compare.ts';
import { kindOfLine } from '../engines/defaults.ts';
import type { Difference } from '../engines/meaning.ts';
import { RETRIEVE_DEPENDENT_PARTS, RETRIEVE_DEPENDENT_TYPES } from '../sources/chunks.ts';
import { resolveComponents } from '../sources/resolve.ts';
import type { DefinitionsFrom } from '../store/analysis.ts';
import { readReferences, readSnapshotContents } from '../store/contents.ts';
import { sqlGraph } from '../store/graph.ts';
import { notHandedOut } from '../store/journal.ts';
import type { Store } from '../store/open.ts';
import { readResolution } from '../store/resolution.ts';
import {
  countAnalysisErrors,
  readCoverage,
  readIssuesOf,
  readReadingIssues,
  snapshotTree,
  type SnapshotRecord,
  type StoredIssue,
} from '../store/snapshots.ts';
import { finishedSnapshot } from './impact.ts';

/** One side of a comparison: a source, and one of its snapshots. */
export interface CompareSide {
  /** The name of the source. */
  readonly source: string;
  /** The number of the snapshot. Default: the latest snapshot of the source that ended as complete or partial. */
  readonly snapshot?: number | undefined;
}

/** A snapshot of a comparison. */
export interface ComparedSnapshot {
  readonly id: number;
  /** The name of the source. */
  readonly source: string;
  readonly kind: 'org' | 'sandbox' | 'git';
  /** `partial`: something of the source is missing in the snapshot. */
  readonly status: 'complete' | 'partial';
  readonly finishedAt: string | null;
  /**
   * The id of the org the snapshot was read from. `null` for a Git source. Two snapshots of one sandbox can be of two
   * orgs: one before a refresh of the sandbox and one after it (decision record 0109).
   */
  readonly orgId: string | null;
  /** The commit whose content a snapshot of a Git source holds, if it holds exactly that. */
  readonly commit: string | null;
  /** The version of the engine that analysed the snapshot. `null`: it is not analysed. */
  readonly analysedBy: string | null;
  /**
   * Of a repository: the snapshot of the org it tracks that its analysis looked up what no file of the repository
   * defines in (decision record 0253). `null` where there was none.
   */
  readonly definitionsFrom: DefinitionsFrom | null;
  /**
   * The errors of its reading that name no type, and whose cost what the org listed does not tell, such as a folder of
   * a repository that could not be read. What is missing for them is not known.
   */
  readonly readErrors: number;
  /**
   * The types that the other errors of its reading name, sorted: a file of the type could not be read as metadata, or
   * an Apex file has no file of metadata. A warning that says the same outside the logic tier counts too. What is
   * missing of them is not known. An error whose cost what the org listed tells names no type here: a type the org did
   * not list, components it listed and did not hand out, and a retrieve that failed, whose components are such.
   */
  readonly readErrorTypes: readonly string[];
  /**
   * The errors of its analysis, but for `REFERENCE_MISSED`: a pair the Dependency API reports that the analysis lacks
   * is lacked in the same files on the other side too.
   */
  readonly analysisErrors: number;
  /**
   * The files of the snapshot that belong to no component as the engine places them now, with those in a file or a
   * folder the Salesforce library cannot read. They are not compared.
   */
  readonly filesNotPlaced: number;
  /** The components whose parts or files the Salesforce library cannot read as the engine places them now. */
  readonly componentsNotPlaced: number;
}

/** Where two files of a component differ in what they mean. */
export interface ComparisonDifference {
  /** The type of the component the element is of. Empty where neither file is read as XML. */
  readonly type: string;
  /**
   * The names of the elements from the root of the file down, joined by `/`, with the name or the place of an entry
   * of a list in brackets (`fields[Amount__c]/label`). Empty for the whole file.
   */
  readonly at: string;
  /** `at` without what stands in brackets. */
  readonly element: string;
  /**
   * The second file held against the first: it has the element and the first has not (`added`), the other way round
   * (`removed`), both have it with other values (`changed`), or both have the entries of a list in another order
   * (`order`).
   */
  readonly change: 'added' | 'removed' | 'changed' | 'order';
  /**
   * The value in the first file: the text of an element, or the element as XML. `null` where it has none, and for
   * `order`, where both files have the same entries.
   */
  readonly first: string | null;
  readonly second: string | null;
  /**
   * The line of the table of defaults that explains the difference (decision records 0113 and 0117). `null` where no
   * line does.
   */
  readonly explained: {
    /**
     * What the line explains: what Salesforce writes where a file gives nothing (`default`), any value of what
     * Salesforce works out itself, such as the place of an element of a flow laid out automatically (`anyValue`), an
     * entry of permissions that gives nothing (`nothing`), or an entry of permissions of an org for a component the
     * other side does not define, which may give access (`outside`).
     */
    readonly kind: 'default' | 'anyValue' | 'nothing' | 'outside';
    readonly element: string;
    /** The note of the runs of the test org that names the element. */
    readonly source: string;
    /** The run of the test org that showed the value, or `null` while none has. */
    readonly confirmedBy: number | null;
  } | null;
  /** True where the difference may be a default all the same, which no line of the table knows. */
  readonly mayBeDefault: boolean;
}

/** A file of a component that differs, or that only one side holds. */
interface ComparisonFile {
  /** The path in the first snapshot. `null` where only the second holds the file. */
  readonly first: string | null;
  /** The path in the second snapshot. `null` where only the first holds the file. */
  readonly second: string | null;
  /** Empty where one side has no file. */
  readonly differences: readonly ComparisonDifference[];
}

/**
 * A component that differs, one whose files differ only where the table of defaults explains it, or one with references
 * that the analysis found on one side only.
 */
export interface ComparisonComponent {
  readonly key: ComponentKey;
  readonly type: string;
  readonly fullName: string;
  /**
   * `added`: the second snapshot defines it, the first does not. `removed`: the other way round. `changed`: both
   * define it, and they differ in what a file means, in a file only one holds, in a part only one holds, or in a part
   * inside its file that is added, removed or changed (`parts`, decision record 0118). `same`:
   * their files differ only where the table of defaults explains it, and the analyses may have found other references
   * (decision record 0117).
   */
  readonly change: 'added' | 'removed' | 'changed' | 'same';
  readonly files: readonly ComparisonFile[];
  /**
   * The references of the component and of its parts that the analysis found on one side only. They do not make it
   * changed: a reference can differ where what it names differs, as where a field it names is deleted.
   */
  readonly references: readonly {
    readonly side: 'first' | 'second';
    readonly from: ComponentKey;
    readonly to: string;
    readonly kind: ReferenceKind;
    readonly op: string | null;
  }[];
  /** The component or a part of it that the analysis of one side holds and that of the other not. */
  readonly analysed: readonly { readonly side: 'first' | 'second'; readonly key: ComponentKey }[];
  /**
   * The parts that are added, removed or changed, sorted by key. A part inside its files, such as a label of the file
   * of the labels, makes it changed and is in `components` too (decision record 0118). A part that the other side may
   * lack only because it did not read it (`notRead`) is not here. A member of a class or a trigger is here where its
   * own lines differ, and an element of a flow where a difference of the file that is not explained is in its entry
   * (decision record 0119). Members and elements are here only where the analyses are compared.
   */
  readonly parts: readonly { readonly key: ComponentKey; readonly change: 'added' | 'removed' | 'changed' }[];
  /**
   * True where the component differs outside the parts it lists: a class or a trigger in its lines outside every
   * member or in its other files, a flow outside every element, a file of labels or of workflow rules outside the
   * entries of its parts (decision record 0119). True for a component that is added or removed, and for a changed one
   * none of whose parts differs. False for one that is the same.
   */
  readonly itself: boolean;
  /** True for a changed component that differs only where a file may hold a default the table does not know. */
  readonly mayBeDefault: boolean;
}

/** A component one side holds and the other did not read, so that it is not compared. */
export interface ComparisonNotRead {
  readonly key: ComponentKey;
  readonly type: string;
  readonly fullName: string;
  /** The side that holds it. */
  readonly heldBy: 'first' | 'second';
  /**
   * Why the other side may lack it only because it did not read it:
   * - `notRetrieved`: the org listed it, or the component it is part of, and did not hand it out.
   * - `typeNotRead`: the snapshot did not list or read its type, or the type of the component it is part of: the
   *   org refused to list it, the configuration leaves it out, or Salesforce never lists it.
   * - `readErrors`: the snapshot has errors of its reading that name its type or the type of the component it is part
   *   of (`readErrorTypes`), or that name no type (`readErrors`).
   */
  readonly reason: 'notRetrieved' | 'typeNotRead' | 'readErrors';
}

/** How many components of a type are the same, differ, or are not compared. */
interface ComparisonType {
  readonly type: string;
  /** The same on both sides, those of `sameButForDefaults` and of `sameButForReferences` with them. */
  readonly same: number;
  /** The same, with a file that differs where the table of defaults explains each difference. */
  readonly sameButForDefaults: number;
  /** The same, with references that the analysis found on one side only. Such a component may count in both. */
  readonly sameButForReferences: number;
  readonly changed: number;
  readonly added: number;
  readonly removed: number;
  /** Held by one side and not read by the other (`notRead`). */
  readonly notRead: number;
}

/** Two snapshots held against each other: the second against the first. */
export interface ComparisonReport {
  readonly first: ComparedSnapshot;
  readonly second: ComparedSnapshot;
  /**
   * `compared`: both snapshots were analysed by one version of the engine, and what the analyses found is compared
   * too. Else only the files are: a snapshot is not analysed (`notAnalysed`), two versions of the engine analysed them
   * (`otherEngines`), or they are of one repository, and their analyses looked up what the files do not define in other
   * snapshots of the org it tracks, or one of them in none (`otherOrgDefinitions`, decision record 0253).
   */
  readonly analysis: 'compared' | 'notAnalysed' | 'otherEngines' | 'otherOrgDefinitions';
  /**
   * False where something may be missing that the comparison does not show: a snapshot is partial, files or
   * components of it cannot be placed, or, where the analyses are compared, an analysis had errors.
   */
  readonly complete: boolean;
  /** Sorted by type. A type is here where a component of it is held by either side. */
  readonly types: readonly ComparisonType[];
  /**
   * Sorted by key: every component that is not the same, and every one that is the same with a file that differs
   * where the table of defaults explains it, or with references that the analysis found on one side only.
   */
  readonly components: readonly ComparisonComponent[];
  /** Sorted by key. */
  readonly notRead: readonly ComparisonNotRead[];
  /** The components the source resolves that cannot be given a key, and so are not compared. */
  readonly notCompared: readonly {
    readonly side: 'first' | 'second';
    readonly type: string;
    readonly fullName: string;
  }[];
  /**
   * Where a side is a snapshot of an org or a sandbox that holds a translation as its chunk gave it: each type of
   * `RETRIEVE_DEPENDENT_TYPES` of which components differ, with how many, sorted by type (decision record 0154). A
   * component counts where it is changed, and one of `RETRIEVE_DEPENDENT_PARTS` also where it is added or removed. As
   * far as is known, an org hands out a file of such a type with only the entries of what else its retrieve asks for,
   * so such a difference may come from the chunks alone. Empty between two repositories, and of a type of which no side
   * may hold a component as its chunk gave it, since a snapshot of an org retrieves every translation again with what
   * it translates (decision record 0161).
   */
  readonly retrieveDependent: readonly { readonly type: string; readonly components: number }[];
  /**
   * With `access`: the access the second snapshot gives and the first does not, and the other way round (decision
   * record 0132). `null` without it.
   */
  readonly access: ComparisonAccess | null;
}

/**
 * The access the second snapshot gives and the first does not, and the other way round: for each profile, permission
 * set and muting permission set, the grants and the user permissions, and for each permission set group, the sets it
 * holds (decision record 0132). No user is named.
 */
export interface ComparisonAccess extends AccessChanges {
  /**
   * True where what the analyses found is compared (`analysis`). Else nothing is listed: the grants are references of
   * the analysis.
   */
  readonly compared: boolean;
  /**
   * The warnings of the reading of a side that say its profiles and permission sets may hold less than the org gives:
   * `ACCESS_INCOMPLETE` and `FLOW_ACCESS_UNKNOWN`, each code once a side.
   */
  readonly warnings: readonly { readonly side: 'first' | 'second'; readonly code: string }[];
  /** True where the access is compared and no side has such a warning. */
  readonly complete: boolean;
}

/** How a comparison is asked for. */
export interface CompareQuery {
  /** Whether the report holds the access one side gives and the other not (`access`). Default: false. */
  readonly access?: boolean | undefined;
}

/** The warnings of a reading that say the profiles and the permission sets of a snapshot may hold less than the org. */
const ACCESS_WARNINGS: readonly string[] = ['ACCESS_INCOMPLETE', 'FLOW_ACCESS_UNKNOWN'];

/** What a snapshot did not read: why it may lack a component that the other side holds. */
interface NotHeld {
  /** Whether it lacks a component because the org listed it and did not hand it out. */
  readonly notHandedOut: (key: ComponentKey) => boolean;
  /** The types it did not list or read. */
  readonly typesNotRead: ReadonlySet<string>;
  /** The types errors of its reading name. */
  readonly errorTypes: ReadonlySet<string>;
  /** How many errors of its reading name no type. */
  readonly untypedErrors: number;
}

/** A snapshot as a comparison reads it, with what it did not read. */
interface ReadSide {
  readonly snapshot: ComparedSnapshot;
  readonly side: ComparedSide;
  readonly notHeld: NotHeld;
  /** The warnings of its reading of `ACCESS_WARNINGS`, each code once. */
  readonly accessWarnings: readonly string[];
  /**
   * The types of `RETRIEVE_DEPENDENT_TYPES` of which it may hold a component as its chunk gave it: none for a snapshot
   * of a repository, and for one of an org that retrieved every translation again with what it translates, those
   * `TRANSLATIONS_INCOMPLETE` names (decision record 0161).
   */
  readonly chunkedTranslations: ReadonlySet<string>;
}

/**
 * The errors of a reading whose cost what the org listed tells: a type it could not list, and components it listed
 * that did not come back, also those of a retrieve that failed. Each such component is listed and not retrieved.
 */
const TOLD_BY_THE_LISTING: ReadonlySet<string> = new Set(['LISTING_FAILED', 'NOT_RETRIEVED', 'RETRIEVE_FAILED']);
/** The errors of a reading that name no type in their details and cost only components of these types. */
const TYPES_OF_ERROR: ReadonlyMap<string, readonly string[]> = new Map([
  // An Apex file without its file of metadata.
  ['APEX_FILE_UNRESOLVED', ['ApexClass', 'ApexTrigger']],
]);
/** The errors of an analysis that leave the comparison complete: the same files on the other side lack the same. */
const ANALYSIS_ERRORS_THAT_BEAR_ON_NO_SIDE = ['REFERENCE_MISSED'];

/**
 * What the issues of a reading say a snapshot may lack: the types errors name, how many errors name no type, and the
 * types of which the org listed a file of parts and no part, which is not missing (the warning `NOT_RETRIEVED` with
 * `holdsNothing`).
 */
function gapsOf(issues: readonly StoredIssue[]): {
  readonly errorTypes: ReadonlySet<string>;
  readonly untypedErrors: number;
  readonly holdNothing: ReadonlySet<string>;
} {
  const errorTypes = new Set<string>();
  const holdNothing = new Set<string>();
  let untypedErrors = 0;
  for (const issue of issues) {
    const details = issue.details ?? {};
    const type = typeof details['type'] === 'string' ? details['type'] : null;
    if (issue.code === 'NOT_RETRIEVED' && details['holdsNothing'] === true && type !== null) holdNothing.add(type);
    const types = typesAReadingErrorCosts(issue);
    if (types === null) continue;
    if (types.length === 0) untypedErrors += 1;
    for (const one of types) errorTypes.add(one);
  }
  return { errorTypes, untypedErrors, holdNothing };
}

/**
 * The types of which an issue of a reading says the snapshot may lack components. An empty list for an error that names
 * no type: what is missing can be of any. `null` for an issue that says no such thing, and for one whose cost the
 * listing tells.
 */
export function typesAReadingErrorCosts(issue: StoredIssue): readonly string[] | null {
  const details = issue.details ?? {};
  const type = typeof details['type'] === 'string' ? details['type'] : null;
  // Outside the logic tier, a snapshot of an org writes as a warning what is an error in it (decision record 0046).
  if (issue.severity !== 'error' && details['tier'] !== 'other') return null;
  if (TOLD_BY_THE_LISTING.has(issue.code) && (type !== null || issue.code === 'RETRIEVE_FAILED')) return null;
  const listed = details['types'];
  return [
    ...(type === null ? [] : [type]),
    ...(Array.isArray(listed) ? listed.filter((one): one is string => typeof one === 'string') : []),
    ...(TYPES_OF_ERROR.get(issue.code) ?? []),
  ];
}

/**
 * Whether two snapshots of one repository were analysed with the definitions of other snapshots of an org, or one of
 * them with none (decision record 0253). An analysis of each again gives both the same ones. Two sources can track two
 * orgs, so their analyses are compared, and each side says which definitions it has.
 */
const otherOrgDefinitions = (one: ComparedSnapshot, other: ComparedSnapshot): boolean =>
  one.kind === 'git' &&
  one.source === other.source &&
  one.definitionsFrom?.snapshot !== other.definitionsFrom?.snapshot;

/** Reads what the comparison needs of a snapshot. */
async function readSide(
  store: Store,
  record: SnapshotRecord & { readonly status: 'complete' | 'partial' },
): Promise<ReadSide> {
  const tree = snapshotTree(store, record.id);
  // The components the analysis of this version resolved the files into, or the files are placed again with the layout
  // the snapshot keeps, as its analysis placed them (decision record 0151).
  const resolution =
    readResolution(store, record.id, engineVersion()) ?? (await resolveComponents(tree, [''], record.layout));
  const contents = readSnapshotContents(store, record.id);
  const issues = readReadingIssues(store, record.id);
  const gaps = gapsOf(issues);
  const typesNotRead = new Set(
    readCoverage(store, record.id)
      .filter((coverage) => coverage.listing !== 'ok')
      .map((coverage) => coverage.type),
  );
  // A problem without a type is a file or a folder the library cannot read, and one with a type a component.
  const failed = resolution.problems.filter((problem) => problem.type === undefined).map((problem) => problem.at);
  const inFailed = (file: string): boolean =>
    failed.some((at) => at === '' || file === at || file.startsWith(`${at}/`));

  return {
    snapshot: {
      id: record.id,
      source: record.source,
      kind: record.kind,
      status: record.status,
      finishedAt: record.finishedAt,
      orgId: record.orgId,
      commit: record.gitCommit,
      analysedBy: contents.analysedBy,
      definitionsFrom: contents.definitionsFrom,
      readErrors: gaps.untypedErrors,
      readErrorTypes: [...gaps.errorTypes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
      analysisErrors: countAnalysisErrors(store, record.id, ANALYSIS_ERRORS_THAT_BEAR_ON_NO_SIDE),
      filesNotPlaced: resolution.unresolved.length + tree.files.filter(inFailed).length,
      componentsNotPlaced: new Set(
        resolution.problems.filter((problem) => problem.type !== undefined).map((problem) => problem.at),
      ).size,
    },
    side: {
      fromOrg: record.kind !== 'git',
      components: resolution.components,
      contents,
      read: (path) => tree.read(path),
      references: (versions) => readReferences(store, versions),
    },
    notHeld: {
      notHandedOut: notHandedOut(store, record.id, gaps.holdNothing),
      typesNotRead,
      errorTypes: gaps.errorTypes,
      untypedErrors: gaps.untypedErrors,
    },
    accessWarnings: ACCESS_WARNINGS.filter((code) => issues.some((issue) => issue.code === code)),
    chunkedTranslations:
      record.kind === 'git'
        ? new Set()
        : chunkedTranslationsOf(
            issues,
            readIssuesOf(store, record.id, 'ACCESS_RETRIEVED'),
            resolution.components.some((component) => RETRIEVE_DEPENDENT_TYPES.has(component.type)),
          ),
  };
}

/**
 * The types of `RETRIEVE_DEPENDENT_TYPES` of which a snapshot of an org may hold a component as its chunk gave it
 * (decision record 0161). Where its note `ACCESS_RETRIEVED` counts the translations, which an earlier version did not,
 * every translation was retrieved again but those `TRANSLATIONS_INCOMPLETE` names, by their types, and the translation
 * of a field with that of its object. A snapshot without the note retrieved nothing again, and one of an earlier
 * version retrieved no translation again: every type, where it holds a translation.
 */
function chunkedTranslationsOf(
  issues: readonly StoredIssue[],
  notes: readonly StoredIssue[],
  holdsTranslations: boolean,
): ReadonlySet<string> {
  if (notes.length === 0 || !notes.every((note) => typeof note.details?.['translations'] === 'number')) {
    return holdsTranslations ? RETRIEVE_DEPENDENT_TYPES : new Set();
  }
  const named = new Set<string>();
  for (const issue of issues) {
    if (issue.code !== 'TRANSLATIONS_INCOMPLETE') continue;
    const types = issue.details?.['types'];
    if (!Array.isArray(types)) return RETRIEVE_DEPENDENT_TYPES;
    for (const type of types) if (typeof type === 'string') named.add(type);
  }
  if (named.has('CustomObjectTranslation')) for (const part of RETRIEVE_DEPENDENT_PARTS) named.add(part);
  return named;
}

/**
 * Why a snapshot may lack a component only because it did not read it, or `undefined` where it read it: the first of
 * the reasons that holds for the component or for a component it is part of. A part goes with the component it is
 * part of: a field of an object that was not handed out was not either.
 */
function notReadBy(notHeld: NotHeld, key: ComponentKey): ComparisonNotRead['reason'] | undefined {
  const levels: ComponentKey[] = [];
  for (let at: ComponentKey | undefined = key; at !== undefined; at = parentKey(at)) levels.push(at);
  if (levels.some((at) => notHeld.notHandedOut(at))) return 'notRetrieved';
  const types = levels.map((at) => parseKey(at).type);
  if (types.some((type) => notHeld.typesNotRead.has(type))) return 'typeNotRead';
  if (notHeld.untypedErrors > 0 || types.some((type) => notHeld.errorTypes.has(type))) return 'readErrors';
  return undefined;
}

const differenceOf = (difference: Difference): ComparisonDifference => ({
  type: difference.type,
  at: difference.at,
  element: difference.element,
  change: difference.change,
  first: difference.first,
  second: difference.second,
  explained:
    difference.explained === null
      ? null
      : {
          kind: kindOfLine(difference.explained),
          element: difference.explained.element,
          source: difference.explained.source,
          confirmedBy: difference.explained.confirmedBy,
        },
  mayBeDefault: difference.mayBeDefault,
});

const componentOf = (component: ComparedComponent): ComparisonComponent => ({
  key: component.key,
  type: component.type,
  fullName: component.fullName,
  change: component.change,
  files: component.files.map((file) => ({
    first: file.first,
    second: file.second,
    differences: file.differences.map(differenceOf),
  })),
  references: component.references.map(({ side, reference }) => ({ side, ...reference })),
  analysed: component.analysed,
  parts: component.parts,
  itself: component.itself,
  mayBeDefault: component.mayBeDefault,
});

/** What a side of a comparison defines and may lack, as the comparison of access asks it. */
function accessSide(read: ReadSide): AccessSide {
  const defined = new Set<ComponentKey>();
  for (const component of read.side.components) {
    if (component.files.length === 0 && component.within === undefined) continue;
    try {
      defined.add(buildKey(component));
    } catch {
      // A name that no key can hold names no component a grant can name either.
    }
  }
  return {
    fromOrg: read.side.fromOrg,
    defines: (key) => defined.has(key),
    mayLack: (key) => notReadBy(read.notHeld, key) !== undefined,
  };
}

/**
 * The access the second snapshot gives and the first does not, and the other way round, where the analyses are
 * compared (decision record 0132).
 */
function accessOfComparison(store: Store, one: ReadSide, other: ReadSide, compared: boolean): ComparisonAccess {
  const warnings = (['first', 'second'] as const).flatMap((side) =>
    // A snapshot held against itself is named once.
    side === 'second' && other.snapshot.id === one.snapshot.id
      ? []
      : (side === 'first' ? one : other).accessWarnings.map((code) => ({ side, code })),
  );
  const changes = compared
    ? accessChanges(
        { first: sqlGraph(store, one.snapshot.id), second: sqlGraph(store, other.snapshot.id) },
        { first: accessSide(one), second: accessSide(other) },
      )
    : { holders: [], groups: [], outside: 0, notRead: 0 };
  return { ...changes, compared, warnings, complete: compared && warnings.length === 0 };
}

/** Holds the second snapshot against the first. Reads only. */
export async function compareOf(
  store: Store,
  first: CompareSide,
  second: CompareSide,
  query: CompareQuery = {},
): Promise<ComparisonReport> {
  const firstRecord = finishedSnapshot(store, first.source, first.snapshot, 'asked');
  const secondRecord = finishedSnapshot(store, second.source, second.snapshot, 'asked');
  const one = await readSide(store, firstRecord);
  // A snapshot held against itself is read once.
  const other = secondRecord.id === firstRecord.id ? one : await readSide(store, secondRecord);
  const comparison = compareSnapshots(one.side, other.side, {
    mayLack: (key, side) => notReadBy(side === 'first' ? one.notHeld : other.notHeld, key) !== undefined,
    otherOrgDefinitions: otherOrgDefinitions(one.snapshot, other.snapshot),
  });

  const types = new Map<string, { -readonly [count in keyof Omit<ComparisonType, 'type'>]: number }>();
  const countOf = (type: string): { -readonly [count in keyof Omit<ComparisonType, 'type'>]: number } => {
    let counts = types.get(type);
    if (counts === undefined) {
      counts = {
        same: 0,
        sameButForDefaults: 0,
        sameButForReferences: 0,
        changed: 0,
        added: 0,
        removed: 0,
        notRead: 0,
      };
      types.set(type, counts);
    }
    return counts;
  };
  const components: ComparisonComponent[] = [];
  const notRead: ComparisonNotRead[] = [];
  for (const component of comparison.components) {
    const counts = countOf(component.type);
    const { key, type, fullName, change } = component;
    if (change === 'added' || change === 'removed') {
      // The side that does not define it may lack it only because it did not read it.
      const reason = notReadBy(change === 'added' ? one.notHeld : other.notHeld, key);
      if (reason !== undefined) {
        counts.notRead += 1;
        notRead.push({ key, type, fullName, heldBy: change === 'added' ? 'second' : 'first', reason });
        continue;
      }
    }
    counts[change] += 1;
    if (change === 'same') {
      if (component.files.length === 0 && component.references.length === 0) continue;
      if (component.files.length > 0) counts.sameButForDefaults += 1;
      if (component.references.length > 0) counts.sameButForReferences += 1;
    }
    components.push(componentOf(component));
  }

  const analysed = comparison.analysis === 'compared';
  const complete = [one.snapshot, other.snapshot].every(
    (snapshot) =>
      snapshot.status === 'complete' &&
      snapshot.filesNotPlaced === 0 &&
      snapshot.componentsNotPlaced === 0 &&
      (!analysed || snapshot.analysisErrors === 0),
  );
  const sorted = [...types].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const chunked = new Set([...one.chunkedTranslations, ...other.chunkedTranslations]);
  return {
    first: one.snapshot,
    second: other.snapshot,
    analysis: comparison.analysis,
    complete,
    types: sorted.map(([type, counts]) => ({ type, ...counts })),
    components,
    notRead,
    notCompared: comparison.notCompared,
    retrieveDependent: sorted.flatMap(([type, counts]) => {
      if (!chunked.has(type)) return [];
      const components = counts.changed + (RETRIEVE_DEPENDENT_PARTS.has(type) ? counts.added + counts.removed : 0);
      return components > 0 ? [{ type, components }] : [];
    }),
    access: query.access === true ? accessOfComparison(store, one, other, analysed) : null,
  };
}
