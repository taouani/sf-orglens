/**
 * The answer to what is inside a component of one snapshot (decision record 0243).
 *
 * The engine reads the files (`engines/show.ts`). This module finds the snapshot and the component, says where the
 * source listed a component that the snapshot does not hold, and keeps one section of the answer where one is asked for.
 */
import { EngineError, isEngineError } from '../core/errors.ts';
import { foldName, parseKey, type ComponentKey } from '../core/keys.ts';
import { findComponent, impactComponent } from '../engines/impact.ts';
import { showComponent } from '../engines/show.ts';
import type { ComponentView, SnapshotFiles } from '../engines/view.ts';
import { loadApexReader } from '../extraction/apex-reader.ts';
import type { SourceTree } from '../sources/tree.ts';
import { sqlGraph, type GraphComponent } from '../store/graph.ts';
import { listedUnderName } from '../store/journal.ts';
import type { Store } from '../store/open.ts';
import { readPackages } from '../store/packages.ts';
import { readCoverage, readIssuesOf, snapshotTree, snapshotTreeBelow } from '../store/snapshots.ts';
import { analysedSnapshot, type ImpactReport, type ImpactReportComponent } from './impact.ts';

export interface ShowQuery {
  /** The snapshot to ask. Default: the latest finished snapshot of the source. */
  readonly snapshot?: number | undefined;
  /**
   * The one thing to show of the component: the name of a section, such as `methods`, `attributes` or `elements`, in
   * any case. Default: all of them.
   */
  readonly only?: string | undefined;
}

/** A component with what is inside it. */
export interface ShownComponent extends ComponentView {
  readonly key: ComponentKey;
  /** The name as the source spells it. `null` for a component the snapshot does not hold. */
  readonly name: string | null;
  /**
   * The files of a repository that define the component once more, in another folder, sorted. OrgLens reads a component
   * from its first definition (decision record 0214), and what these say of it is not shown.
   */
  readonly otherDefinitions: readonly string[];
}

/** What is inside a component in one snapshot. */
export interface ShowReport {
  readonly snapshot: ImpactReport['snapshot'];
  /** The component that was asked about, as in the answer of `impact`. */
  readonly component: ImpactReportComponent;
  /**
   * The keys of the other components of the same name, sorted, where the component was named by its name alone and the
   * name fits an object and more, or a flow and its definition: the object or the flow is shown.
   */
  readonly sameName: readonly ComponentKey[];
  /**
   * What the question asked to see alone, as the answer spells it. `null` where everything is shown, and for a component
   * that no file defines.
   */
  readonly only: string | null;
  /**
   * The component. Where a method or a constructor was named without its parameters, each of its overloads, sorted by
   * key.
   */
  readonly shown: readonly ShownComponent[];
  /**
   * True if everything the snapshot holds of it is shown: `notShown` is `null` and `otherDefinitions` is empty for every
   * component of `shown`.
   */
  readonly complete: boolean;
}

/** The files of a snapshot. A folder is read once. */
function filesOfSnapshot(store: Store, snapshotId: number): SnapshotFiles {
  const trees = new Map<string, SourceTree>();
  const treeOf = (folder: string): SourceTree => {
    let tree = trees.get(folder);
    if (tree === undefined) {
      tree = folder === '' ? snapshotTree(store, snapshotId) : snapshotTreeBelow(store, snapshotId, folder);
      trees.set(folder, tree);
    }
    return tree;
  };
  return {
    below: (folder) => treeOf(folder).files,
    read: (path) => treeOf(path.slice(0, path.lastIndexOf('/') + 1)).read(path),
  };
}

/**
 * The error for a name no component of the snapshot has, with what the org listed under the name: a component that
 * Salesforce did not hand out, or one that came back under another name. The same error where it listed nothing.
 */
function notFoundAsListed(
  store: Store,
  snapshot: { readonly id: number; readonly source: string },
  asked: string,
  error: EngineError,
): EngineError {
  const colon = asked.indexOf(':');
  const listed = listedUnderName(
    store,
    snapshot.id,
    asked.slice(colon + 1),
    colon === -1 ? null : asked.slice(0, colon),
  );
  const [first] = listed;
  if (first === undefined) return error;
  const said = listed.map(({ type, fullName, cameBackAs }) =>
    cameBackAs === null
      ? `${type}:${fullName}, which Salesforce did not hand out`
      : `${type}:${fullName}, which came back as ${type}:${cameBackAs}`,
  );
  return new EngineError(
    'COMPONENT_NOT_FOUND',
    `The snapshot holds no component "${asked}". The org lists ${said.join(', and ')}.`,
    {
      hint:
        first.cameBackAs === null
          ? `What the snapshot holds of each type, and what went wrong, is shown by: orglens coverage ${snapshot.source} --snapshot ${String(snapshot.id)}`
          : `Name it as it came back: ${first.type}:${first.cameBackAs}`,
      details: {
        component: asked,
        snapshot: snapshot.id,
        listed: listed.map(({ type, fullName, cameBackAs }) => ({ type, name: fullName, cameBackAs })),
      },
    },
  );
}

/** Whether the org lists a component that the snapshot does not hold: Salesforce did not hand it out then. */
const isListed = (store: Store, snapshotId: number, key: ComponentKey): boolean => {
  const { type, name, subs } = parseKey(key);
  return subs.length === 0 && listedUnderName(store, snapshotId, name, type).some((one) => !one.retrieved);
};

/** The types whose component is made of the files of one name in every folder, as an object of two packages is. */
const IN_ANY_FOLDER: ReadonlySet<string> = new Set(['CustomObject', 'CustomObjectTranslation']);

/** The files that define a component beside the definition that is read. */
function otherDefinitions(
  store: Store,
  snapshotId: number,
  key: ComponentKey,
  path: string,
  files: SnapshotFiles,
): string[] {
  const { type, name, subs } = parseKey(key);
  if (IN_ANY_FOLDER.has(type) && subs.length === 0) {
    const [folder = '', file = ''] = path.split('/').slice(-2);
    return files.below('').filter((one) => one !== path && one.endsWith(`/${folder}/${file}`));
  }
  return readIssuesOf(store, snapshotId, 'COMPONENT_DEFINED_TWICE').flatMap(({ details }) => {
    const components = details?.['components'];
    if (!Array.isArray(components)) return [];
    return (components as readonly unknown[]).flatMap((one) => {
      if (typeof one !== 'object' || one === null) return [];
      const { type: ofType, fullName, paths } = one as Readonly<Record<string, unknown>>;
      if (ofType !== type || typeof fullName !== 'string' || foldName(fullName) !== name) return [];
      // The first one is the definition that is read.
      return Array.isArray(paths) ? paths.slice(1).filter((other) => typeof other === 'string') : [];
    });
  });
}

/** Keeps the one thing that was asked for, or refuses a name that the component has no section of. */
function onlyPart(view: ComponentView, only: string): { readonly view: ComponentView; readonly name: string } {
  const names = ['attributes', ...view.sections.map((section) => section.name), 'elements'];
  const wanted = foldName(only.trim());
  const name = names.find((one) => foldName(one) === wanted);
  if (name === undefined) {
    throw new EngineError('SECTION_UNKNOWN', `The component has no section "${only.trim()}".`, {
      hint: `Name one of ${names.join(', ')}.`,
      details: { section: only.trim(), sections: names },
    });
  }
  return {
    name,
    view: {
      ...view,
      attributes: name === 'attributes' ? view.attributes : {},
      sections: view.sections.filter((section) => section.name === name),
      elements: name === 'elements' ? view.elements : [],
    },
  };
}

/** Shows what is inside a component, from the files the snapshot holds. Reads only. */
export async function showOf(
  store: Store,
  source: string,
  component: string,
  query: ShowQuery = {},
): Promise<ShowReport> {
  const { snapshot, analysis } = analysedSnapshot(store, source, query.snapshot);
  const graph = sqlGraph(store, snapshot.id);
  let found: ReturnType<typeof findComponent>;
  try {
    found = findComponent(
      graph,
      component,
      readCoverage(store, snapshot.id).map((one) => one.type),
    );
  } catch (error) {
    throw isEngineError(error) && error.code === 'COMPONENT_NOT_FOUND'
      ? notFoundAsListed(store, { id: snapshot.id, source }, component.trim(), error)
      : error;
  }

  const { component: asked, overloads } = found;
  const { type } = parseKey(asked.key);
  const apex = type === 'ApexClass' || type === 'ApexTrigger' ? await loadApexReader() : null;
  const files = filesOfSnapshot(store, snapshot.id);
  let only: string | null = null;
  const show = ({ key, version }: GraphComponent): ShownComponent => {
    let view = showComponent({ key, name: version?.name ?? null, path: version?.path ?? null }, files, apex);
    if (view.notShown?.reason === 'not-held' && isListed(store, snapshot.id, key)) {
      const message = `The org lists it, and Salesforce did not hand it out. ${view.notShown.message}`;
      view = { ...view, notShown: { reason: 'not-held', message } };
    }
    // A component that no file defines has no sections to choose from: the answer says why nothing of it is shown.
    if (query.only !== undefined && view.notShown?.reason !== 'not-held')
      ({ view, name: only } = onlyPart(view, query.only));
    const path = version?.path ?? null;
    return {
      key,
      name: version?.name ?? null,
      ...view,
      otherDefinitions: path === null ? [] : otherDefinitions(store, snapshot.id, key, path, files),
    };
  };
  const shown = [asked, ...overloads].sort((one, other) => (one.key < other.key ? -1 : 1)).map(show);
  return {
    snapshot: {
      id: snapshot.id,
      source: snapshot.source,
      kind: snapshot.kind,
      status: snapshot.status,
      finishedAt: snapshot.finishedAt,
      analysedBy: analysis.engineVersion,
    },
    component: { ...impactComponent(asked), package: readPackages(store, snapshot.id).of(asked.key) },
    sameName: found.sameName,
    only,
    shown,
    complete: shown.every((one) => one.notShown === null && one.otherDefinitions.length === 0),
  };
}
