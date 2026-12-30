/**
 * The comparison of two snapshots (decision records 0103 and 0114).
 *
 * A comparison holds two snapshots against each other, whatever their sources: an org and its repository, a sandbox
 * and its org, two commits. It joins their components by key, which never holds the org, the source or the snapshot.
 * A component is a component the source resolves its files into, such as a class with its two files, a field, or a
 * label inside the file of the labels. What the analysis found below it, the members of a class or the elements of a
 * flow, belongs to it. What the analysis holds and no file defines, such as a standard object of which a repository
 * holds only fields, is a component of its own, without files.
 *
 * A component that one side defines and the other does not is `added` or `removed`. One that both define is
 * `changed` where they differ in what a file means (`meaning.ts`) and no line of the table of defaults explains it,
 * where a file is only on one side, or where the analysis holds a part of it on one side only. Else it is `same`, and a
 * file the table explains still says where it differs. A reference that the analysis found on one side only does not
 * make it changed, and is listed (decision record 0117): the same files mean the same, and a reference can differ
 * because what it names differs, as where a commit deletes a field that a class names.
 *
 * Where both files of a pair have the same content, their hashes decide and neither is read. A part inside the file
 * of another, such as a label, is compared by its own entry of that file on each side, and the file of its component
 * without the entries of parts. That component is changed with each part inside its file that is added, removed or
 * changed, and lists it (decision record 0118): its file differs by the entry. Where both snapshots hold the same
 * version of what the analysis found, the references are not read. A reference is held by its two ends, its kind and its `op`, and not by its place, its tier or its
 * origin: an org adds elements, which moves the places, and checks names against its descriptions, which changes the
 * tiers. What the analyses found is compared only where both sides were analysed by one version of the engine.
 */
import { buildKey, parentKey, parseKey, type ComponentKey } from '../core/keys.ts';
import { FLOW_START, NO_ELEMENTS } from '../extraction/flows.ts';
import type { ResolvedComponent } from '../sources/resolve.ts';
import type { ReferenceEnds, SnapshotContents } from '../store/contents.ts';
import {
  compareFiles,
  comparePart,
  fileMeaning,
  recordTypeContext,
  withoutParts,
  type Difference,
  type FileMeaning,
  type PartFile,
  type SideContext,
} from './meaning.ts';

/** One side of a comparison: a snapshot as the comparison reads it. */
export interface ComparedSide {
  /**
   * True for a snapshot of an org or a sandbox, which writes an entry of a list of permissions for each component it
   * was read with (`fromOrg` of `SideContext`, decision record 0117).
   */
  readonly fromOrg: boolean;
  /** The components the source resolves the files of the snapshot into, with their files. */
  readonly components: readonly ResolvedComponent[];
  /** The content of each file, and what the analysis holds of each component. */
  readonly contents: SnapshotContents;
  /** The bytes of a file of the snapshot. */
  read(path: string): Uint8Array;
  /** The references of versions of components, by version (`readReferences` of `store/contents.ts`). */
  references(versions: readonly number[]): ReadonlyMap<number, readonly ReferenceEnds[]>;
}

type Side = 'first' | 'second';

/** A file of a component that differs, or that only one side holds. */
interface FileComparison {
  /** The path in the first snapshot. `null` where only the second holds the file. */
  readonly first: string | null;
  /** The path in the second snapshot. `null` where only the first holds the file. */
  readonly second: string | null;
  /** Where the two differ in what they mean, the second held against the first. Empty where one side has no file. */
  readonly differences: readonly Difference[];
}

/** A component as two snapshots hold it. */
export interface ComparedComponent {
  readonly key: ComponentKey;
  readonly type: string;
  /** The full name as the first side spells it, or the second where only the second defines the component. */
  readonly fullName: string;
  /**
   * `added` or `removed` where one side defines the component and the other does not: it does not hold it, or
   * holds it only because the analysis found parts of it, as a repository does with a standard object of which it
   * holds only fields.
   */
  readonly change: 'added' | 'removed' | 'changed' | 'same';
  /**
   * The files that differ, also where the table explains every difference, and those only one side holds. A part
   * inside the file of another, such as a label, has the differences of its own entry of that file, and the file of
   * its component has the others. Empty for a component that one side does not define.
   */
  readonly files: readonly FileComparison[];
  /**
   * The references of the component and of its parts that the analysis found on one side only. They do not make the
   * component changed.
   */
  readonly references: readonly { readonly side: Side; readonly reference: ReferenceEnds }[];
  /** The component or a part of it, such as a method, that the analysis of one side holds and that of the other not. */
  readonly analysed: readonly { readonly side: Side; readonly key: ComponentKey }[];
  /**
   * The parts that are added, removed or changed, sorted by key. A part inside its files, such as a label of the file
   * of the labels or a rule of a file of workflow rules, makes it changed: its file differs by the entry of the part
   * (decision record 0118). Such a part counts as added where the second side holds it inside a file of the component,
   * as removed where the first does, and as changed where both do and its entry differs. One that a side may lack only
   * because it did not read it (`mayLack`) does not count. A member of a class or a trigger counts where its own lines
   * differ, and an element of a flow where a difference of the file that the table does not explain is in its entry
   * (decision record 0119). The members of an inner class that is added or removed come and go with it and are not
   * listed. Empty for a component that one side does not define, and members and elements only where the analyses
   * are compared.
   */
  readonly parts: readonly { readonly key: ComponentKey; readonly change: 'added' | 'removed' | 'changed' }[];
  /**
   * True where the component differs outside the parts it lists: for a class or a trigger in its lines outside every
   * member, or in its other files, and for a flow outside every element (decision record 0119). True for a component
   * that is added or removed, and for a changed one none of whose parts differs. False for one that is the same.
   */
  readonly itself: boolean;
  /** True for a changed component that differs only where a file may hold a default the table does not know. */
  readonly mayBeDefault: boolean;
}

/** How a comparison is made. */
export interface CompareOptions {
  /**
   * Whether a side may lack a component only because it did not read it, as where an org listed a label and did not
   * hand it out. Such a part does not change the component whose file holds it on the other side. By default no side
   * may.
   */
  readonly mayLack?: ((key: ComponentKey, side: Side) => boolean) | undefined;
  /**
   * True where the analyses of the two sides took what the files do not define from other snapshots of an org, so that
   * they can differ where the files do not (decision record 0253). The analyses are not compared then.
   */
  readonly otherOrgDefinitions?: boolean | undefined;
}

/** What two snapshots hold against each other. */
export interface Comparison {
  /** Every component of either side, sorted by key. */
  readonly components: readonly ComparedComponent[];
  /** The components the source resolves that cannot be given a key, and so are not compared. */
  readonly notCompared: readonly { readonly side: Side; readonly type: string; readonly fullName: string }[];
  /**
   * Whether what the analyses found is compared: where both sides were analysed by one version of the engine
   * (`compared`). Else only the files are, and a component that only an analysis holds is in no list: a side was
   * not analysed (`notAnalysed`), or two versions of the engine analysed them, which may find other references in
   * the same files (`otherEngines`), or they took what the files do not define from other snapshots of an org
   * (`otherOrgDefinitions`, decision record 0253).
   */
  readonly analysis: 'compared' | 'notAnalysed' | 'otherEngines' | 'otherOrgDefinitions';
}

/** A component of one side, with its files and what the analysis holds of it and of its parts. */
interface Unit {
  readonly key: ComponentKey;
  readonly type: string;
  readonly fullName: string;
  readonly files: string[];
  /** For a component inside the file of another: that file, and the element of the file that holds it. */
  readonly within?: NonNullable<ResolvedComponent['within']>;
  /** The keys the analysis holds of the component and of its parts. */
  readonly analysed: Set<ComponentKey>;
}

/** Whether a side defines a component: with files of its own, or with an entry in the file of another. */
const definesUnit = (unit: Unit): boolean => unit.files.length > 0 || unit.within !== undefined;

const byText = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);

/**
 * The component each key is part of (`parentKey`), each worked out once: a side holds hundreds of thousands of keys,
 * and the chain of a part is walked more than once.
 */
function parentsOf(): (key: ComponentKey) => ComponentKey | undefined {
  const parents = new Map<ComponentKey, ComponentKey | null>();
  return (key) => {
    let parent = parents.get(key);
    if (parent === undefined) {
      parent = parentKey(key) ?? null;
      parents.set(key, parent);
    }
    return parent ?? undefined;
  };
}

/** The components of one side, by key, with what the analysis holds of each where it is compared. */
function unitsOf(
  side: ComparedSide,
  which: Side,
  analysed: boolean,
  notCompared: Comparison['notCompared'][number][],
): Map<ComponentKey, Unit> {
  const units = new Map<ComponentKey, Unit>();
  for (const component of side.components) {
    let key: ComponentKey;
    try {
      key = buildKey({ type: component.type, fullName: component.fullName });
    } catch {
      notCompared.push({ side: which, type: component.type, fullName: component.fullName });
      continue;
    }
    const held = units.get(key);
    // Two components of one key, whose names differ only in case, are compared as one with all their files.
    if (held !== undefined) held.files.push(...component.files);
    else {
      units.set(key, {
        key,
        type: component.type,
        fullName: component.fullName,
        files: [...component.files],
        ...(component.within === undefined ? {} : { within: component.within }),
        analysed: new Set(),
      });
    }
  }
  if (!analysed) return units;
  // A key the analysis holds belongs to the nearest component up its chain, itself first. One with none is a
  // component of its own, without files. The keys are taken from the top down, so that such a component is there
  // before its parts look for it.
  const parentOf = parentsOf();
  /** The number of components above a key: 0 for a component that is part of none. */
  const depthOf = (key: ComponentKey): number => {
    let depth = 0;
    for (let at = parentOf(key); at !== undefined; at = parentOf(at)) depth += 1;
    return depth;
  };
  const keys = [...side.contents.components.keys()]
    .map((key) => ({ key, depth: depthOf(key) }))
    .sort((one, other) => one.depth - other.depth || byText(one.key, other.key));
  for (const { key } of keys) {
    let unit: Unit | undefined;
    for (let at: ComponentKey | undefined = key; at !== undefined && unit === undefined; at = parentOf(at)) {
      unit = units.get(at);
    }
    if (unit === undefined) {
      const { type, name } = parseKey(key);
      unit = { key, type, fullName: side.contents.components.get(key)?.name ?? name, files: [], analysed: new Set() };
      units.set(key, unit);
    }
    unit.analysed.add(key);
  }
  return units;
}

/** The folder of a path, with its slash at the end. `''` for a path at the top. */
const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('/') + 1);

/**
 * The name of each file within its component. A file is named by its path below the folder of the file of metadata
 * (`-meta.xml`) of the component that it lies in, or else below the folder that holds all files of the component. Two
 * sides lay out a component alike below that folder, wherever it is: a repository in the folders of a package, an org
 * without them. A file of metadata is named without `-meta.xml` where the component has no other file of that name,
 * as an object has none: so it is named as the file of the format of the Metadata API (`.object`). A component whose
 * files lie in two folders, such as an object whose own file a project has in two folders of packages, has files of
 * the same name.
 */
function namesOf(files: readonly string[]): Map<string, string> {
  const all = new Set(files);
  // Only the highest folders: a file of a static resource can end with `-meta.xml` and is no file of metadata.
  const metadata = [...new Set(files.filter((file) => file.endsWith('-meta.xml')).map(folderOf))].sort(byText);
  const anchors = metadata
    .filter((folder) => !metadata.some((other) => other !== folder && folder.startsWith(other)))
    .sort((one, other) => other.length - one.length);
  let common = folderOf(files[0] ?? '');
  for (const file of files) {
    while (!file.startsWith(common)) common = folderOf(common.slice(0, -1));
  }
  const names = new Map<string, string>();
  for (const file of files) {
    const anchor = anchors.find((folder) => file.startsWith(folder)) ?? common;
    const name = file.slice(anchor.length);
    const bare = name.endsWith('-meta.xml') ? file.slice(0, -'-meta.xml'.length) : null;
    names.set(file, bare !== null && !all.has(bare) ? name.slice(0, -'-meta.xml'.length) : name);
  }
  return names;
}

/**
 * The files of a component on two sides, in pairs. A file at the same path on both sides is a pair. The others are
 * paired by their names within the component (`namesOf`). A name that one side holds once is paired with every file of
 * that name of the other side, so that each of two files of an object in two folders is held against the object of
 * an org. A name that both sides hold more than once, or one side only, gives files of one side only.
 */
function pairsOf(
  mine: readonly string[],
  theirs: readonly string[],
): { pairs: (readonly [string, string])[]; first: string[]; second: string[] } {
  const inMine = new Set(mine);
  const inTheirs = new Set(theirs);
  const pairs: (readonly [string, string])[] = mine.filter((path) => inTheirs.has(path)).map((path) => [path, path]);
  const byName = (files: readonly string[], paired: ReadonlySet<string>): Map<string, string[]> => {
    const grouped = new Map<string, string[]>();
    for (const [path, name] of namesOf(files)) {
      if (!paired.has(path)) grouped.set(name, [...(grouped.get(name) ?? []), path]);
    }
    return grouped;
  };
  const left = byName(mine, inTheirs);
  const right = byName(theirs, inMine);
  const first: string[] = [];
  const second: string[] = [];
  for (const name of [...new Set([...left.keys(), ...right.keys()])].sort(byText)) {
    const one = left.get(name) ?? [];
    const other = right.get(name) ?? [];
    if (one.length > 0 && other.length > 0 && (one.length === 1 || other.length === 1)) {
      for (const path of one) for (const match of other) pairs.push([path, match]);
    } else {
      first.push(...one);
      second.push(...other);
    }
  }
  return { pairs, first, second };
}

/** What a comparison reads of a side: what a file means, and what the side knows beside a file. */
interface Reader {
  meaning(path: string): FileMeaning;
  context(path: string): SideContext;
}

/**
 * Reads a side. A file that holds parts, such as the file of the labels, is read once for all of them, and kept. Any
 * other file is read for its pair alone, so that what a comparison keeps does not grow with the files that differ.
 * `units` are the components of the side, which say what it defines.
 */
function readerOf(
  side: ComparedSide,
  partsIn: ReadonlyMap<string, unknown>,
  units: ReadonlyMap<ComponentKey, Unit>,
): Reader {
  const meanings = new Map<string, FileMeaning>();
  const contexts = new Map<string, SideContext>();
  const held = (path: string): Uint8Array | null => (side.contents.files.has(path) ? side.read(path) : null);
  // A name that no key can hold counts as defined, so that an entry that names it is compared.
  const defines = (type: string, fullName: string): boolean => {
    let key: ComponentKey;
    try {
      key = buildKey({ type, fullName });
    } catch {
      return true;
    }
    const unit = units.get(key);
    return unit !== undefined && definesUnit(unit);
  };
  const plain: SideContext = { defines, fromOrg: side.fromOrg };
  return {
    meaning(path: string): FileMeaning {
      const kept = meanings.get(path);
      if (kept !== undefined) return kept;
      const meaning = fileMeaning(path, side.read(path));
      if (partsIn.has(path)) meanings.set(path, meaning);
      return meaning;
    },
    // The record types of an object share what they need to know: the values of its picklists.
    context(path: string): SideContext {
      const folder = folderOf(path);
      let context = contexts.get(folder);
      if (context === undefined) {
        const values = recordTypeContext(path, held);
        if (values === undefined) return plain;
        context = { ...values, defines, fromOrg: side.fromOrg };
        contexts.set(folder, context);
      }
      return context;
    },
  };
}

/** The elements of each file of a side that hold parts, such as `labels` in the file of the labels. */
function partElementsOf(units: ReadonlyMap<ComponentKey, Unit>): Map<string, Set<string>> {
  const elements = new Map<string, Set<string>>();
  for (const unit of units.values()) {
    if (unit.within === undefined) continue;
    const held = elements.get(unit.within.file) ?? new Set<string>();
    held.add(unit.within.element);
    elements.set(unit.within.file, held);
  }
  return elements;
}

/** What a side has of a part in a file: where its entry stands, by its full name or that without its component. */
function partFile(unit: Unit, meaning: FileMeaning): PartFile {
  if (unit.within === undefined) return { meaning };
  const dot = unit.fullName.indexOf('.');
  const names = dot === -1 ? [unit.fullName] : [unit.fullName, unit.fullName.slice(dot + 1)];
  return { meaning, part: { element: unit.within.element, nameElement: unit.within.nameElement, names } };
}

/** The component whose files hold each file of a side, by path. */
function ownersOf(units: ReadonlyMap<ComponentKey, Unit>): Map<string, ComponentKey> {
  const owners = new Map<string, ComponentKey>();
  for (const unit of units.values()) for (const file of unit.files) owners.set(file, unit.key);
  return owners;
}

/** Compares two snapshots: every component either holds, joined by key. */
export function compareSnapshots(first: ComparedSide, second: ComparedSide, options: CompareOptions = {}): Comparison {
  const notCompared: Comparison['notCompared'][number][] = [];
  const [one, other] = [first.contents.analysedBy, second.contents.analysedBy];
  const analysis =
    one === null || other === null
      ? 'notAnalysed'
      : one !== other
        ? 'otherEngines'
        : options.otherOrgDefinitions === true
          ? 'otherOrgDefinitions'
          : 'compared';
  const units = {
    first: unitsOf(first, 'first', analysis === 'compared', notCompared),
    second: unitsOf(second, 'second', analysis === 'compared', notCompared),
  };
  const partElements = { first: partElementsOf(units.first), second: partElementsOf(units.second) };
  const readers = {
    first: readerOf(first, partElements.first, units.first),
    second: readerOf(second, partElements.second, units.second),
  };
  const sameBlob = (path: string, match: string): boolean => {
    const blob = first.contents.files.get(path);
    return blob !== undefined && blob === second.contents.files.get(match);
  };

  /** The files of a component both sides define that differ, or that one side holds. */
  const filesOf = (mine: Unit, theirs: Unit): FileComparison[] => {
    const found: FileComparison[] = [];
    if (mine.within !== undefined || theirs.within !== undefined) {
      // A part inside a file is compared by its own entry, with its own file where the other side gives it one.
      const left = mine.within === undefined ? mine.files : [mine.within.file];
      const right = theirs.within === undefined ? theirs.files : [theirs.within.file];
      for (const path of left) {
        for (const match of right) {
          if (mine.within !== undefined && theirs.within !== undefined && sameBlob(path, match)) continue;
          const differences = comparePart(
            partFile(mine, readers.first.meaning(path)),
            partFile(theirs, readers.second.meaning(match)),
            { first: readers.first.context(path), second: readers.second.context(match) },
          );
          if (differences.length > 0) found.push({ first: path, second: match, differences });
        }
      }
      return found;
    }
    const { pairs, first: alone, second: added } = pairsOf(mine.files, theirs.files);
    for (const [path, match] of pairs) {
      if (sameBlob(path, match)) continue;
      // The entries of parts, such as the labels, are compared as the parts, and their order means nothing.
      const parts = new Set([...(partElements.first.get(path) ?? []), ...(partElements.second.get(match) ?? [])]);
      const differences = compareFiles(
        withoutParts(readers.first.meaning(path), parts),
        withoutParts(readers.second.meaning(match), parts),
        { first: readers.first.context(path), second: readers.second.context(match) },
      );
      if (differences.length > 0) found.push({ first: path, second: match, differences });
    }
    for (const path of alone) found.push({ first: path, second: null, differences: [] });
    for (const path of added) found.push({ first: null, second: path, differences: [] });
    return found.sort((a, b) => byText(a.first ?? a.second ?? '', b.first ?? b.second ?? ''));
  };

  // A component that one side holds only through its parts, such as a standard object of which it holds a field, and
  // the other side does not hold at all, is defined by neither: it is no component of the comparison, and its parts
  // are added or removed.
  const keys = [...new Set([...units.first.keys(), ...units.second.keys()])]
    .filter((key) => {
      const held = [units.first.get(key), units.second.get(key)].filter((unit) => unit !== undefined);
      return held.length === 2 || held.some(definesUnit);
    })
    .sort(byText);
  /** Whether both sides define a component, or neither does, so that it is compared. */
  const compared = (key: ComponentKey): boolean => {
    const mine = units.first.get(key);
    const theirs = units.second.get(key);
    return mine !== undefined && theirs !== undefined && definesUnit(mine) === definesUnit(theirs);
  };

  // The references of the versions that differ, read at once for each side.
  const versions = { first: new Set<number>(), second: new Set<number>() };
  for (const key of keys) {
    if (!compared(key)) continue;
    for (const part of units.first.get(key)?.analysed ?? []) {
      const mine = first.contents.components.get(part);
      const theirs = second.contents.components.get(part);
      if (mine === undefined || theirs === undefined || mine.version === theirs.version) continue;
      versions.first.add(mine.version);
      versions.second.add(theirs.version);
    }
  }
  const referencesOf = {
    first:
      versions.first.size === 0 ? new Map<number, readonly ReferenceEnds[]>() : first.references([...versions.first]),
    second:
      versions.second.size === 0
        ? new Map<number, readonly ReferenceEnds[]>()
        : second.references([...versions.second]),
  };
  const textOf = (reference: ReferenceEnds): string => JSON.stringify([reference.to, reference.kind, reference.op]);

  const components = keys.map((key): ComparedComponent => {
    const mine = units.first.get(key);
    const theirs = units.second.get(key);
    if (!compared(key) || mine === undefined || theirs === undefined) {
      const added = mine === undefined || (theirs !== undefined && !definesUnit(mine));
      const held = added ? theirs : mine;
      if (held === undefined) throw new Error('A key of the comparison has a component on neither side.');
      const change = added ? 'added' : 'removed';
      const base = { key, type: held.type, fullName: held.fullName };
      return { ...base, change, files: [], references: [], analysed: [], parts: [], itself: true, mayBeDefault: false };
    }
    const found = filesOf(mine, theirs);
    const analysed: { side: Side; key: ComponentKey }[] = [];
    for (const part of mine.analysed) {
      if (!second.contents.components.has(part)) analysed.push({ side: 'first', key: part });
    }
    for (const part of theirs.analysed) {
      if (!first.contents.components.has(part)) analysed.push({ side: 'second', key: part });
    }
    const references: { side: Side; reference: ReferenceEnds }[] = [];
    for (const part of mine.analysed) {
      const held = first.contents.components.get(part);
      const match = second.contents.components.get(part);
      // The same version holds the same references.
      if (held === undefined || match === undefined || held.version === match.version) continue;
      const left = referencesOf.first.get(held.version) ?? [];
      const right = referencesOf.second.get(match.version) ?? [];
      const inLeft = new Set(left.map(textOf));
      const inRight = new Set(right.map(textOf));
      for (const reference of left) if (!inRight.has(textOf(reference))) references.push({ side: 'first', reference });
      for (const reference of right) if (!inLeft.has(textOf(reference))) references.push({ side: 'second', reference });
    }
    const unexplained = found.flatMap((file) => file.differences.filter((difference) => difference.explained === null));
    const oneSided = found.some((file) => file.first === null || file.second === null);
    const changed = oneSided || unexplained.length > 0 || analysed.length > 0;
    const below =
      changed && analysis === 'compared'
        ? partsBelow(key, mine, theirs, unexplained, analysed, first.contents, second.contents)
        : { parts: [], itself: changed };
    return {
      key,
      type: mine.type,
      fullName: mine.fullName,
      change: changed ? 'changed' : 'same',
      files: found,
      references,
      analysed,
      parts: below.parts,
      itself: below.itself || (changed && below.parts.length === 0),
      mayBeDefault:
        changed && !oneSided && analysed.length === 0 && unexplained.every((difference) => difference.mayBeDefault),
    };
  });
  return { components: withParts(components, units, options.mayLack ?? (() => false)), notCompared, analysis };
}

/** The types whose parts the analysis finds below them, and whose parts a comparison tells (decision record 0119). */
const BY_LINES: ReadonlySet<string> = new Set(['ApexClass', 'ApexTrigger']);

/**
 * The name of the element of a flow that a difference of its file is in, from where it is. `undefined`: none. A group
 * of values of the builder, such as `processMetadataValues`, holds no element, as the reader of flows reads it.
 */
function elementAt(at: string): string | undefined {
  const match = /^([^[/]+)(?:\[([^\]]*)\])?(?:\/|$)/.exec(at);
  if (match === null || NO_ELEMENTS.has(match[1] ?? '')) return undefined;
  if (match[2] !== undefined) return match[2];
  return match[1] === 'start' ? FLOW_START : undefined;
}

/**
 * The members of a class or a trigger, or the elements of a flow, that differ, and whether the component differs
 * outside them (decision record 0119). A part that one analysis holds and the other not is added or removed. A member
 * both hold differs where the lines it holds of its own differ, and the class or the trigger itself where its lines
 * outside every member do, or a file other than its code. An element both hold differs where a difference of the
 * file that the table does not explain is in its entry, and the flow itself where one is outside every element. Any
 * other component has no such parts, and differs itself.
 */
function partsBelow(
  key: ComponentKey,
  mine: Unit,
  theirs: Unit,
  unexplained: readonly Difference[],
  analysed: readonly { readonly side: Side; readonly key: ComponentKey }[],
  first: SnapshotContents,
  second: SnapshotContents,
): { readonly parts: ComparedComponent['parts']; readonly itself: boolean } {
  const lines = BY_LINES.has(mine.type);
  if (!lines && mine.type !== 'Flow') return { parts: [], itself: true };
  const parts = new Map<ComponentKey, ComparedComponent['parts'][number]>();
  let itself = false;
  for (const one of analysed) {
    if (one.key === key) itself = true;
    else parts.set(one.key, { key: one.key, change: one.side === 'first' ? 'removed' : 'added' });
  }
  /** Whether the two versions of a key hold other content of their own. Where a side does not know, its version. */
  const differs = (part: ComponentKey): boolean => {
    const held = first.components.get(part);
    const match = second.components.get(part);
    if (held === undefined || match === undefined) return false;
    if (held.content === null || match.content === null) return held.version !== match.version;
    return held.content !== match.content;
  };
  if (lines) {
    for (const part of mine.analysed) {
      if (part !== key && theirs.analysed.has(part) && differs(part)) parts.set(part, { key: part, change: 'changed' });
    }
    // A text file is the code, which the lines of the members and of the class tell. Any other file is of the class.
    itself ||= differs(key) || unexplained.some((difference) => difference.type !== '');
  } else {
    for (const difference of unexplained) {
      const name = elementAt(difference.at);
      const part =
        name === undefined
          ? undefined
          : buildKey({ type: 'Flow', fullName: mine.fullName, subs: [{ kind: 'element', name }] });
      if (part !== undefined && mine.analysed.has(part) && theirs.analysed.has(part)) {
        parts.set(part, { key: part, change: 'changed' });
      } else if (part === undefined || (!mine.analysed.has(part) && !theirs.analysed.has(part))) itself = true;
    }
  }
  // A part inside one that is added or removed comes and goes with it, and is not listed again.
  const comesWith = (part: ComponentKey): boolean => {
    for (let up = parentKey(part); up !== undefined && up !== key; up = parentKey(up)) {
      const change = parts.get(up)?.change;
      if (change === 'added' || change === 'removed') return true;
    }
    return false;
  };
  const listed = [...parts.values()].filter((part) => !comesWith(part.key));
  return { parts: listed.sort((one, other) => byText(one.key, other.key)), itself };
}

/**
 * Each component changed with the parts inside its files that are added, removed or changed (decision record 0118).
 * A part counts where it stands inside a file of the component: an added part on the second side, a removed one on
 * the first, and a changed one where both sides hold it inside a file and its entry differs. A part that is changed
 * only because one analysis holds something below it that the other does not leaves its component as it is, and so
 * does a part that the other side may lack only because it did not read it. `mayBeDefault` is true only where the
 * component itself is the same or may be a default, and every part is changed and may be a default.
 */
function withParts(
  components: readonly ComparedComponent[],
  units: { readonly first: ReadonlyMap<ComponentKey, Unit>; readonly second: ReadonlyMap<ComponentKey, Unit> },
  mayLack: NonNullable<CompareOptions['mayLack']>,
): ComparedComponent[] {
  const owners = { first: ownersOf(units.first), second: ownersOf(units.second) };
  type Part = ComparedComponent['parts'][number] & { readonly mayBeDefault: boolean };
  const partsOf = new Map<ComponentKey, Map<ComponentKey, Part>>();
  /** The component whose file holds the part on a side, or `undefined` where the part has a file of its own there. */
  const ownerOn = (side: Side, key: ComponentKey): ComponentKey | undefined => {
    const within = units[side].get(key)?.within;
    return within === undefined ? undefined : owners[side].get(within.file);
  };
  for (const { key, change, mayBeDefault, files } of components) {
    if (change === 'same') continue;
    let held: (ComponentKey | undefined)[] = [];
    if (change === 'added') held = mayLack(key, 'first') ? [] : [ownerOn('second', key)];
    else if (change === 'removed') held = mayLack(key, 'second') ? [] : [ownerOn('first', key)];
    else {
      const [mine, theirs] = [ownerOn('first', key), ownerOn('second', key)];
      // The file differs by the entry of the part, and not by what an analysis holds below it.
      const entryDiffers = files.some(
        (file) =>
          file.first === null ||
          file.second === null ||
          file.differences.some((difference) => difference.explained === null),
      );
      if (mine !== undefined && theirs !== undefined && entryDiffers) held = [mine, theirs];
    }
    for (const owner of held) {
      if (owner === undefined || owner === key) continue;
      const parts = partsOf.get(owner) ?? new Map<ComponentKey, Part>();
      parts.set(key, { key, change, mayBeDefault });
      partsOf.set(owner, parts);
    }
  }
  return components.map((component) => {
    const parts = partsOf.get(component.key);
    if (parts === undefined || component.change === 'added' || component.change === 'removed') return component;
    const sorted = [...parts.values()].sort((one, other) => byText(one.key, other.key));
    const all = [...component.parts, ...sorted.map(({ key, change }) => ({ key, change }))];
    return {
      ...component,
      change: 'changed',
      parts: all.sort((one, other) => byText(one.key, other.key)),
      itself: component.change === 'changed' && component.itself,
      mayBeDefault:
        (component.change === 'same' || component.mayBeDefault) &&
        sorted.every((part) => part.change === 'changed' && part.mayBeDefault),
    };
  });
}
