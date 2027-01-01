/**
 * Reads a stored snapshot of a workspace: its components, its references and its files.
 *
 * The workspace database is opened read-only, so nothing in it changes. The modules of the engine are imported by path,
 * as its own tests do: the trial is no client of the engine and adds nothing to its public API.
 */
import { workspacePaths } from '../../../packages/engine/src/api/layout.ts';
import { shippedStandardModel } from '../../../packages/engine/src/api/standard-model.ts';
import { EngineError, type JsonValue } from '../../../packages/engine/src/core/errors.ts';
import { foldName, type ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import type { Reference } from '../../../packages/engine/src/core/references.ts';
import { engineVersion } from '../../../packages/engine/src/core/version.ts';
import type { ObjectDescription } from '../../../packages/engine/src/sources/describe.ts';
import type { SourceTree } from '../../../packages/engine/src/sources/tree.ts';
import { readAnalysis } from '../../../packages/engine/src/store/analysis.ts';
import { readDescriptions } from '../../../packages/engine/src/store/descriptions.ts';
import { sqlGraph, typesOfKeys, type GraphComponent } from '../../../packages/engine/src/store/graph.ts';
import { openStore, type Store } from '../../../packages/engine/src/store/open.ts';
import {
  readCoverage,
  readIssues,
  readSnapshot,
  snapshotTree,
  type StoredIssue,
} from '../../../packages/engine/src/store/snapshots.ts';
import { InputError } from './checked.ts';

/** A component the snapshot holds. */
export interface StoredComponent {
  readonly key: ComponentKey;
  /** The component that contains this one, such as the class of a method. */
  readonly parent: ComponentKey | null;
  /** The name as the source spells it. */
  readonly name: string;
  /** The file that defines it, or `null` where the source names it and does not define it. */
  readonly path: string | null;
  readonly attrs: Readonly<Record<string, JsonValue>>;
}

export interface StoredSnapshot {
  readonly source: string;
  /** The components, by key, each after the one that contains it. */
  readonly components: ReadonlyMap<ComponentKey, StoredComponent>;
  /** The references, in the order of the components they start from, and of their places in each. */
  readonly references: readonly Reference[];
  /** What the analysis says it did not read or follow, in the order it says so. */
  readonly issues: readonly StoredIssue[];
  /** The files. Each is read from the database when it is asked for, so not after `close`. */
  readonly files: SourceTree;
  /**
   * The fields of an object with their types, by its folded name: as the org described it, or as the engine ships it for
   * a standard object. No file of a project lists every standard field.
   */
  readonly described: ReadonlyMap<string, ObjectDescription>;
  close(): void;
}

/** Every component the snapshot holds. The graph gives those of a type, and then the parts of the ones it gave. */
function componentsOf(store: Store, snapshotId: number): GraphComponent[] {
  const graph = sqlGraph(store, snapshotId);
  // Joined at the end and not given to one `push`: the arguments of a call stand on the stack, and the first level of a
  // large org has more components than fit there.
  const levels: GraphComponent[][] = [];
  // The coverage lists the types of what the source defines. An object that has fields and no file is not among them.
  const types = new Set([...readCoverage(store, snapshotId).map(({ type }) => type), ...typesOfKeys(store)]);
  let level = [...types].sort().flatMap((type) => graph.ofType(type));
  while (level.length > 0) {
    levels.push(level);
    level = graph.partsOf(level.map(({ id }) => id));
  }
  return levels.flat();
}

/**
 * Opens the latest finished snapshot of a source. It is refused where the snapshot has no analysis, or one that another
 * version of OrgLens made: the finders would then read other facts than the ones they are written for.
 */
export function openSnapshot(workspace: string, source: string): StoredSnapshot {
  const store = openStore({ path: workspacePaths(workspace).databaseFile, readOnly: true, asItIs: true });
  try {
    const snapshot = readSnapshot(store, source);
    if (snapshot === undefined) {
      throw new InputError(`The workspace has no finished snapshot of the source "${source}".`);
    }
    const analysis = readAnalysis(store, snapshot.id);
    if (analysis?.engineVersion !== engineVersion()) {
      const found = analysis === undefined ? 'no analysis' : `an analysis of version ${analysis.engineVersion}`;
      throw new InputError(
        `The snapshot of "${source}" has ${found}, and the trial reads those of version ${engineVersion()}. ` +
          `Run "orglens analyse ${source}" of that version first.`,
      );
    }
    const held = componentsOf(store, snapshot.id);
    if (held.length !== analysis.components) {
      // Every component is below one of a type that was asked for. If that is no longer so, nothing may go on silently.
      throw new EngineError(
        'INTERNAL',
        `The snapshot holds ${String(analysis.components)} components, and ${String(held.length)} were read.`,
      );
    }
    const keys = new Map(held.map(({ id, key }) => [id, key]));
    const graph = sqlGraph(store, snapshot.id);
    // What the org said of an object stands before what the engine ships.
    const described = [...shippedStandardModel().objects, ...readDescriptions(store, snapshot.id)];
    return {
      source,
      components: new Map(
        held.map(({ key, parentId, version }) => [
          key,
          {
            key,
            parent: parentId === null ? null : (keys.get(parentId) ?? null),
            name: version?.name ?? '',
            path: version?.path ?? null,
            attrs: version?.attrs ?? {},
          },
        ]),
      ),
      references: held.flatMap(({ id }) => graph.referencesFrom(id)),
      issues: readIssues(store, snapshot.id).filter(({ stage }) => stage === 'analysis'),
      files: snapshotTree(store, snapshot.id),
      described: new Map(described.map((one) => [foldName(one.name), one])),
      close: () => {
        store.close();
      },
    };
  } catch (error) {
    store.close();
    throw error;
  }
}
