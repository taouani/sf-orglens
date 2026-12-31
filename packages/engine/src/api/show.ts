/**
 * The answer to what is inside a component of one snapshot (decision record 0243).
 *
 * The engine reads the files (`engines/show.ts`). This module finds the snapshot and the component, says where the
 * source listed a component that the snapshot does not hold, and keeps one section of the answer where one is asked for.
 */
import { EngineError, isEngineError } from '../core/errors.ts';
import { buildKey, foldName, parentKey, parseKey, type ComponentKey } from '../core/keys.ts';
import { findComponent, impactComponent, type FoundComponent } from '../engines/impact.ts';
import { showComponent } from '../engines/show.ts';
import type {
  ComponentToShow,
  ComponentView,
  DescribedObject,
  SnapshotContents,
  SnapshotFiles,
} from '../engines/view.ts';
import { loadApexReader } from '../extraction/apex-reader.ts';
import type { SourceTree } from '../sources/tree.ts';
import { objectsWithFiles, readDescription, readObjectList } from '../store/descriptions.ts';
import { sqlGraph, type GraphComponent, type SnapshotGraph } from '../store/graph.ts';
import { listedUnderName } from '../store/journal.ts';
import type { Store } from '../store/open.ts';
import { readPackages } from '../store/packages.ts';
import { readCoverage, readIssuesOf, snapshotTree, snapshotTreeBelow } from '../store/snapshots.ts';
import { analysedSnapshot, type ImpactReport, type ImpactReportComponent } from './impact.ts';
import { shippedStandardModel, standardObjectsFor } from './standard-model.ts';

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
  /**
   * The name as the source spells it, or for an object or a field without a file as its description does. `null` for
   * any other component the snapshot does not hold.
   */
  readonly name: string | null;
  /**
   * The files of a repository that define the component once more, or for an object a part of it, sorted. OrgLens reads a
   * component from one definition (decision record 0214), and what these say of it is not shown.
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
   * Whether the snapshot knows the component itself: a file defines it, or something in the snapshot refers to it or
   * stands below it. False for a standard object or field that only its description knows, which the other commands do
   * not find.
   */
  readonly inSnapshot: boolean;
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

/**
 * What is known of an object beside the files of a snapshot: what the org said when it described the object for the
 * snapshot, or the model of the standard objects the engine ships. Which of the two speaks is decided as for an analysis
 * (`standard-model.ts`): of an object the org was asked about, only the org does.
 */
function describedObject(
  store: Store,
  snapshot: { readonly id: number; readonly kind: 'org' | 'sandbox' | 'git' },
  object: string,
): DescribedObject | null {
  const ofOrg = snapshot.kind !== 'git';
  const described = ofOrg ? readDescription(store, snapshot.id, object) : undefined;
  if (described !== undefined) return { by: 'org', name: described.name, fields: described.fields };
  const objects = shippedStandardModel().objects.filter((one) => foldName(one.name) === object);
  if (objects.length === 0) return null;
  const list = ofOrg ? readObjectList(store, snapshot.id) : undefined;
  const listed = list?.state === 'whole' ? list.objects : undefined;
  const [one] = standardObjectsFor(
    { objects },
    ofOrg ? { described: [], withFiles: objectsWithFiles(store, snapshot.id), listed } : undefined,
  );
  return one === undefined ? null : { by: 'standard-model', name: one.name, fields: one.fields };
}

const toShow = ({ key, version }: GraphComponent): ComponentToShow => ({
  key,
  name: version?.name ?? null,
  path: version?.path ?? null,
});

/** What a view asks a snapshot for. What is known of an object beside its files is read once. */
function contentsOf(
  store: Store,
  snapshot: { readonly id: number; readonly kind: 'org' | 'sandbox' | 'git' },
  graph: SnapshotGraph,
): SnapshotContents {
  const objects = new Map<string, DescribedObject | null>();
  return {
    ...filesOfSnapshot(store, snapshot.id),
    component: (key) => {
      const found = graph.find(key);
      return found === undefined ? null : toShow(found);
    },
    partsOf: (key) => {
      const found = graph.find(key);
      return found === undefined ? [] : graph.childrenOf(found.id).map(toShow);
    },
    described: (object) => {
      let known = objects.get(object);
      if (known === undefined) {
        known = describedObject(store, snapshot, object);
        objects.set(object, known);
      }
      return known;
    },
  };
}

/** The number of a component that the snapshot does not know. */
const NOT_IN_SNAPSHOT = -1;

/** The name of an object or a field that no file defines, as its description spells it. `null` where nothing knows it. */
function describedName(contents: SnapshotContents, key: ComponentKey): string | null {
  const { type, name } = parseKey(key);
  const [object = '', field] = name.split('.');
  if (type === 'CustomObject') return contents.described(object)?.name ?? null;
  if (type !== 'CustomField' || field === undefined) return null;
  const known = contents.described(object);
  const said = known?.fields.find((one) => foldName(one.name) === field);
  return known === null || said === undefined ? null : `${known.name}.${said.name}`;
}

/**
 * The object or the field of a name that no component of the snapshot has, where the org or the model of the standard
 * objects knows it: nothing in the snapshot defines it or refers to it, and what is known of it can be shown.
 */
function knownBeside(contents: SnapshotContents, asked: string): GraphComponent | undefined {
  const match = /^(?:(customobject|customfield):)?(\w+)(?:\.(\w+))?$/i.exec(asked);
  const [, type, object = '', field] = match ?? [];
  if (match === null || (type !== undefined && (foldName(type) === 'customfield') !== (field !== undefined))) return;
  const key = buildKey(
    field === undefined
      ? { type: 'CustomObject', fullName: object }
      : { type: 'CustomField', fullName: `${object}.${field}` },
  );
  return describedName(contents, key) === null
    ? undefined
    : { id: NOT_IN_SNAPSHOT, key, parentId: null, version: null };
}

/**
 * The component a name means, as `findComponent` finds it, and beside it an object or a field that only its description
 * knows. A name alone that fits an object and more means the object, also one that the snapshot knows only so.
 */
function findShown(
  graph: SnapshotGraph,
  contents: SnapshotContents,
  asked: string,
  types: readonly string[],
  notFound: (error: EngineError) => EngineError,
): FoundComponent {
  const known = knownBeside(contents, asked);
  const besides = (sameName: readonly ComponentKey[]): FoundComponent | undefined =>
    known === undefined ? undefined : { component: known, sameName: [...sameName].sort(), overloads: [] };
  const isObject = /^\w+$/.test(asked);
  try {
    const found = findComponent(graph, asked, types);
    if (!isObject || parseKey(found.component.key).type === 'CustomObject') return found;
    return besides([found.component.key, ...found.sameName, ...found.overloads.map((one) => one.key)]) ?? found;
  } catch (error) {
    if (!isEngineError(error)) throw error;
    if (error.code === 'COMPONENT_NOT_FOUND') {
      const found = besides([]);
      if (found !== undefined) return found;
      throw notFound(error);
    }
    const candidates = error.details?.['candidates'];
    const found = isObject && Array.isArray(candidates) ? besides(candidates as readonly ComponentKey[]) : undefined;
    if (found !== undefined) return found;
    throw error;
  }
}

/** The files of a snapshot. A folder is read once. */
export function filesOfSnapshot(store: Store, snapshotId: number): SnapshotFiles {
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

/** The files that define a component, or for an object a part of it, beside the definition that is read. */
function otherDefinitions(
  store: Store,
  snapshotId: number,
  key: ComponentKey,
  path: string,
  files: SnapshotFiles,
): string[] {
  const { type, name, subs } = parseKey(key);
  const others = new Set<string>();
  if (IN_ANY_FOLDER.has(type) && subs.length === 0) {
    const [folder = '', file = ''] = path.split('/').slice(-2);
    for (const one of files.below('')) if (one !== path && one.endsWith(`/${folder}/${file}`)) others.add(one);
  }
  const isPart = (one: ComponentKey): boolean => type === 'CustomObject' && parentKey(one) === key;
  for (const { details } of readIssuesOf(store, snapshotId, 'COMPONENT_DEFINED_TWICE')) {
    const components = details?.['components'];
    for (const one of Array.isArray(components) ? (components as readonly unknown[]) : []) {
      if (typeof one !== 'object' || one === null) continue;
      const { type: ofType, fullName, paths } = one as Readonly<Record<string, unknown>>;
      if (typeof ofType !== 'string' || typeof fullName !== 'string' || !Array.isArray(paths)) continue;
      const same = ofType === type && foldName(fullName) === name;
      if (!same && !(type === 'CustomObject' && isPart(buildKey({ type: ofType, fullName })))) continue;
      // The first one is the definition that is read.
      for (const other of paths.slice(1)) if (typeof other === 'string') others.add(other);
    }
  }
  // A component that stands in a file of its own and in the file of another one, or twice in one file.
  for (const { componentKey, details } of readIssuesOf(store, snapshotId, 'KEY_COLLISION')) {
    const file = details?.['droppedIn'];
    if (componentKey === null || typeof file !== 'string') continue;
    // What the file of the object says of a part that was read elsewhere is shown with what the file says.
    if (componentKey === key || (isPart(componentKey as ComponentKey) && file !== path)) others.add(file);
  }
  return [...others].sort();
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
  const contents = contentsOf(store, snapshot, graph);
  const types = readCoverage(store, snapshot.id).map((one) => one.type);
  const found = findShown(graph, contents, component.trim(), types, (error) =>
    notFoundAsListed(store, { id: snapshot.id, source }, component.trim(), error),
  );
  const { component: asked, overloads } = found;
  const { type } = parseKey(asked.key);
  const apex = type === 'ApexClass' || type === 'ApexTrigger' ? await loadApexReader() : null;
  let only: string | null = null;
  const show = (one: GraphComponent): ShownComponent => {
    const component = toShow(one);
    const { key, name, path } = component;
    let view = showComponent(component, contents, apex);
    if (view.notShown?.reason === 'not-held' && isListed(store, snapshot.id, key)) {
      const message = `The org lists it, and Salesforce did not hand it out. ${view.notShown.message}`;
      view = { ...view, notShown: { reason: 'not-held', message } };
    }
    // A component that no file defines mostly has no sections to choose from: the answer says why nothing is shown.
    if (query.only !== undefined && (view.notShown?.reason !== 'not-held' || view.sections.length > 0))
      ({ view, name: only } = onlyPart(view, query.only));
    return {
      key,
      name: name ?? describedName(contents, key),
      ...view,
      otherDefinitions: path === null ? [] : otherDefinitions(store, snapshot.id, key, path, contents),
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
      definitionsFrom: analysis.definitionsFrom,
    },
    component: { ...impactComponent(asked), package: readPackages(store, snapshot.id).of(asked.key) },
    sameName: found.sameName,
    inSnapshot: asked.id !== NOT_IN_SNAPSHOT,
    only,
    shown,
    complete: shown.every((one) => one.notShown === null && one.otherDefinitions.length === 0),
  };
}
