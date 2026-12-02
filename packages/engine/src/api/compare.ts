/**
 * The comparison of two snapshots as a client asks for it (decision records 0103, 0114 and 0115).
 *
 * The engine holds the components of two snapshots against each other (`engines/compare.ts`). This module finds the
 * two snapshots, reads what the comparison needs of each, and keeps apart what one side holds and the other did not
 * read: a component an org listed and did not hand out, one of a type the snapshot did not list or read, and, where a
 * snapshot has errors of its reading that name no type, everything the other side holds alone. Such a component is no
 * difference, and the report lists it apart. The report says too whether the comparison is complete: where a side is
 * partial, its analysis had errors, or files of it belong to no component, something may be missing that it does not
 * show.
 */
import { buildKey, parentKey, parseKey, type ComponentKey } from '../core/keys.ts';
import type { ReferenceKind } from '../core/references.ts';
import { compareSnapshots, type ComparedComponent, type ComparedSide } from '../engines/compare.ts';
import type { Difference } from '../engines/meaning.ts';
import { resolveComponents } from '../sources/resolve.ts';
import { readReferences, readSnapshotContents } from '../store/contents.ts';
import { missingComponents } from '../store/journal.ts';
import type { Store } from '../store/open.ts';
import { countIssues, readCoverage, snapshotTree } from '../store/snapshots.ts';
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
  /** The commit whose content a snapshot of a Git source holds, if it holds exactly that. */
  readonly commit: string | null;
  /** The version of the engine that analysed the snapshot. `null`: it is not analysed. */
  readonly analysedBy: string | null;
  /** The errors of its reading that name no type, so that what is missing for them is not known. */
  readonly readErrors: number;
  /** The errors of its analysis. */
  readonly analysisErrors: number;
  /** The files of the snapshot that belong to no component as the engine places them now. They are not compared. */
  readonly filesNotPlaced: number;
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
  /** The value in the first file: the text of an element, or the element as XML. `null` where it has none. */
  readonly first: string | null;
  readonly second: string | null;
  /**
   * The line of the table of defaults that says the side that has the element holds only what Salesforce writes for
   * it (decision record 0113). `null` where no line does.
   */
  readonly explained: {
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
export interface ComparisonFile {
  /** The path in the first snapshot. `null` where only the second holds the file. */
  readonly first: string | null;
  /** The path in the second snapshot. `null` where only the first holds the file. */
  readonly second: string | null;
  /** Empty where one side has no file. */
  readonly differences: readonly ComparisonDifference[];
}

/** A component that differs, or whose files differ only where the table of defaults explains it. */
export interface ComparisonComponent {
  readonly key: ComponentKey;
  readonly type: string;
  readonly fullName: string;
  /**
   * `added`: the second snapshot defines it, the first does not. `removed`: the other way round. `changed`: both
   * define it, and they differ. `same`: they differ only where the table of defaults explains it.
   */
  readonly change: 'added' | 'removed' | 'changed' | 'same';
  readonly files: readonly ComparisonFile[];
  /** The references of the component and of its parts that the analysis found on one side only. */
  readonly references: readonly {
    readonly side: 'first' | 'second';
    readonly from: ComponentKey;
    readonly to: string;
    readonly kind: ReferenceKind;
    readonly op: string | null;
  }[];
  /** The component or a part of it that the analysis of one side holds and that of the other not. */
  readonly analysed: readonly { readonly side: 'first' | 'second'; readonly key: ComponentKey }[];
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
   * - `readErrors`: the snapshot has errors of its reading that name no type.
   */
  readonly reason: 'notRetrieved' | 'typeNotRead' | 'readErrors';
}

/** How many components of a type are the same, differ, or are not compared. */
export interface ComparisonType {
  readonly type: string;
  /** The same on both sides, those of `sameButForDefaults` with them. */
  readonly same: number;
  /** The same, with a file that differs where the table of defaults explains each difference. */
  readonly sameButForDefaults: number;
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
   * too. Else only the files are: a snapshot is not analysed (`notAnalysed`), or two versions of the engine analysed
   * them (`otherEngines`).
   */
  readonly analysis: 'compared' | 'notAnalysed' | 'otherEngines';
  /**
   * False where something may be missing that the comparison does not show: a snapshot is partial, files of it
   * belong to no component, or, where the analyses are compared, an analysis had errors.
   */
  readonly complete: boolean;
  /** Sorted by type. A type is here where a component of it is held by either side. */
  readonly types: readonly ComparisonType[];
  /**
   * Sorted by key: every component that is not the same, and every one that is the same with a file that differs
   * where the table of defaults explains it.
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
}

/** What a snapshot did not read: why it may lack a component that the other side holds. */
interface NotHeld {
  /** The components it listed and that did not come back. */
  readonly notRetrieved: ReadonlySet<ComponentKey>;
  /** The types it did not list or read. */
  readonly typesNotRead: ReadonlySet<string>;
  readonly readErrors: number;
}

/** A snapshot as a comparison reads it, with what it did not read. */
interface ReadSide {
  readonly snapshot: ComparedSnapshot;
  readonly side: ComparedSide;
  readonly notHeld: NotHeld;
}

/** The key of a component the source lists, or `undefined` where its name cannot have one. */
function keyOf(type: string, fullName: string): ComponentKey | undefined {
  try {
    return buildKey({ type, fullName });
  } catch {
    return undefined;
  }
}

/** Finds a snapshot, and reads what the comparison needs of it. */
async function readSide(store: Store, asked: CompareSide): Promise<ReadSide> {
  const record = finishedSnapshot(store, asked.source, asked.snapshot, 'asked');
  const tree = snapshotTree(store, record.id);
  // The files are placed with the layout the snapshot keeps, as its analysis placed them.
  const resolution = await resolveComponents(tree, [''], record.layout);
  const contents = readSnapshotContents(store, record.id);
  const issues = countIssues(store, record.id, []);

  const notRetrieved = new Set<ComponentKey>();
  const typesNotRead = new Set<string>();
  for (const coverage of readCoverage(store, record.id)) {
    if (coverage.listing !== 'ok') typesNotRead.add(coverage.type);
    if (coverage.retrieved >= coverage.listed) continue;
    for (const fullName of missingComponents(store, record.id, coverage.type)) {
      const key = keyOf(coverage.type, fullName);
      if (key !== undefined) notRetrieved.add(key);
    }
  }

  return {
    snapshot: {
      id: record.id,
      source: record.source,
      kind: record.kind,
      status: record.status,
      finishedAt: record.finishedAt,
      commit: record.gitCommit,
      analysedBy: contents.analysedBy,
      readErrors: issues.read,
      analysisErrors: issues.analysis,
      filesNotPlaced: resolution.unresolved.length + resolution.problems.length,
    },
    side: {
      components: resolution.components,
      contents,
      read: (path) => tree.read(path),
      references: (versions) => readReferences(store, versions),
    },
    notHeld: { notRetrieved, typesNotRead, readErrors: issues.read },
  };
}

/** Why a snapshot may lack a component only because it did not read it, or `undefined` where it read it. */
function notReadBy(notHeld: NotHeld, key: ComponentKey): ComparisonNotRead['reason'] | undefined {
  // A part goes with the component it is part of: a field of an object that was not handed out was not either.
  for (let at: ComponentKey | undefined = key; at !== undefined; at = parentKey(at)) {
    if (notHeld.notRetrieved.has(at)) return 'notRetrieved';
    if (notHeld.typesNotRead.has(parseKey(at).type)) return 'typeNotRead';
  }
  return notHeld.readErrors > 0 ? 'readErrors' : undefined;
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
  mayBeDefault: component.mayBeDefault,
});

/** Holds the second snapshot against the first. Reads only. */
export async function compareOf(store: Store, first: CompareSide, second: CompareSide): Promise<ComparisonReport> {
  const one = await readSide(store, first);
  const other = await readSide(store, second);
  const comparison = compareSnapshots(one.side, other.side);

  const types = new Map<string, { -readonly [count in keyof Omit<ComparisonType, 'type'>]: number }>();
  const countOf = (type: string): { -readonly [count in keyof Omit<ComparisonType, 'type'>]: number } => {
    let counts = types.get(type);
    if (counts === undefined) {
      counts = { same: 0, sameButForDefaults: 0, changed: 0, added: 0, removed: 0, notRead: 0 };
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
      if (component.files.length === 0) continue;
      counts.sameButForDefaults += 1;
    }
    components.push(componentOf(component));
  }

  const analysed = comparison.analysis === 'compared';
  const complete = [one.snapshot, other.snapshot].every(
    (snapshot) =>
      snapshot.status === 'complete' && snapshot.filesNotPlaced === 0 && (!analysed || snapshot.analysisErrors === 0),
  );
  return {
    first: one.snapshot,
    second: other.snapshot,
    analysis: comparison.analysis,
    complete,
    types: [...types].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([type, counts]) => ({ type, ...counts })),
    components,
    notRead,
    notCompared: comparison.notCompared,
  };
}
