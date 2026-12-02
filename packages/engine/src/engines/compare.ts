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
 * A component that one side holds and the other does not is `added` or `removed`. One that both hold is `changed`
 * where they differ in what a file means (`meaning.ts`) and no line of the table of defaults explains it, where a
 * file is only on one side, where the analysis found a reference on one side only, or where it holds a part on one
 * side only. Else it is `same`, and a file the table explains still says where it differs.
 *
 * Where both files of a pair have the same content, their hashes decide and neither is read. Where both snapshots
 * hold the same version of what the analysis found, the references are not compared one by one. A reference is held
 * by its two ends, its kind and its `op`, and not by its place, its tier or its origin: an org adds elements, which
 * moves the places, and checks names against its descriptions, which changes the tiers.
 */
import { buildKey, parentKey, parseKey, type ComponentKey } from '../core/keys.ts';
import type { ResolvedComponent } from '../sources/resolve.ts';
import type { ReferenceEnds, SnapshotContents } from '../store/contents.ts';
import { compareFiles, fileMeaning, recordTypeContext, type Difference } from './meaning.ts';

/** One side of a comparison: a snapshot as the comparison reads it. */
export interface ComparedSide {
  /** The components the source resolves the files of the snapshot into, with their files. */
  readonly components: readonly ResolvedComponent[];
  /** The content of each file, and what the analysis holds of each component. */
  readonly contents: SnapshotContents;
  /** The bytes of a file of the snapshot. */
  read(path: string): Uint8Array;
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
  /** The full name as the first side spells it, or the second where only it holds the component. */
  readonly fullName: string;
  readonly change: 'added' | 'removed' | 'changed' | 'same';
  /**
   * The files that differ, also where the table explains every difference, and those only one side holds. A part
   * inside the file of another, such as a label, has the differences of its own element of that file. Empty for a
   * component that one side does not hold.
   */
  readonly files: readonly FileComparison[];
  /** The references of the component and of its parts that the analysis found on one side only. */
  readonly references: readonly { readonly side: Side; readonly reference: ReferenceEnds }[];
  /** The component or a part of it, such as a method, that the analysis holds on one side only. */
  readonly analysed: readonly { readonly side: Side; readonly key: ComponentKey }[];
  /** True for a changed component that differs only where a file may hold a default the table does not know. */
  readonly mayBeDefault: boolean;
}

/** What two snapshots hold against each other. */
export interface Comparison {
  /** Every component of either side, sorted by key. */
  readonly components: readonly ComparedComponent[];
  /** The components the source resolves that cannot be given a key, and so are not compared. */
  readonly notCompared: readonly { readonly side: Side; readonly type: string; readonly fullName: string }[];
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

const byText = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);

/** The components of one side, by key, with what the analysis holds of each. */
function unitsOf(
  side: ComparedSide,
  which: Side,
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
    // Two components of one key, such as a class in two folders, are compared as one with all their files.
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
  // A key the analysis holds belongs to the nearest component up its chain, itself first. One with none is a
  // component of its own. The keys are taken in order, so a component comes before its parts.
  for (const key of [...side.contents.components.keys()].sort(byText)) {
    let unit: Unit | undefined;
    for (let at: ComponentKey | undefined = key; at !== undefined && unit === undefined; at = parentKey(at)) {
      unit = units.get(at);
    }
    if (unit === undefined) {
      const { type, name } = parseKey(key);
      unit = { key, type, fullName: name, files: [], analysed: new Set() };
      units.set(key, unit);
    }
    unit.analysed.add(key);
  }
  return units;
}

/**
 * The name of a file within its component: its path from the folder that holds all files of the component. Two
 * sides lay out a component the same way below that folder, wherever the folder is.
 */
function namesOf(files: readonly string[]): Map<string, string> {
  const folders = files.map((file) => file.slice(0, file.lastIndexOf('/') + 1));
  let common = folders[0] ?? '';
  for (const folder of folders)
    while (!folder.startsWith(common)) common = common.slice(0, common.slice(0, -1).lastIndexOf('/') + 1);
  return new Map(files.map((file) => [file.slice(common.length), file]));
}

/** The first name in brackets of `at`, with the element it stands in: `labels[Thanks]/value` gives both. */
const ENTRY = /^([^/[]+)\[([^\]]+)\]/;

/** The components inside a file of a side, by the element that holds each and its name in that element. */
function partsIn(units: ReadonlyMap<ComponentKey, Unit>): Map<string, Map<string, ComponentKey>> {
  const parts = new Map<string, Map<string, ComponentKey>>();
  for (const unit of units.values()) {
    if (unit.within === undefined) continue;
    const byEntry = parts.get(unit.within.file) ?? new Map<string, ComponentKey>();
    // The full name of a part starts with the name of its component, and the file does not repeat it.
    const dot = unit.fullName.indexOf('.');
    byEntry.set(`${unit.within.element}\n${unit.fullName}`, unit.key);
    if (dot !== -1) byEntry.set(`${unit.within.element}\n${unit.fullName.slice(dot + 1)}`, unit.key);
    parts.set(unit.within.file, byEntry);
  }
  return parts;
}

/** Compares two snapshots: every component either holds, joined by key. */
export function compareSnapshots(first: ComparedSide, second: ComparedSide): Comparison {
  const notCompared: Comparison['notCompared'][number][] = [];
  const sides = { first, second };
  const units = { first: unitsOf(first, 'first', notCompared), second: unitsOf(second, 'second', notCompared) };
  const parts = { first: partsIn(units.first), second: partsIn(units.second) };
  const contextOf = (side: Side, path: string): ReturnType<typeof recordTypeContext> =>
    recordTypeContext(path, (file) => (sides[side].contents.files.has(file) ? sides[side].read(file) : null));

  // The files of each component both sides hold, and the differences in a part that belong to the part.
  const files = new Map<ComponentKey, FileComparison[]>();
  const add = (key: ComponentKey, file: FileComparison): void => {
    files.set(key, [...(files.get(key) ?? []), file]);
  };
  for (const [key, one] of units.first) {
    const other = units.second.get(key);
    if (other === undefined) continue;
    const mine = namesOf(one.files);
    const theirs = namesOf(other.files);
    for (const [name, path] of mine) {
      const match = theirs.get(name);
      if (match === undefined) {
        add(key, { first: path, second: null, differences: [] });
        continue;
      }
      if (first.contents.files.get(path) === second.contents.files.get(match)) continue;
      const differences = compareFiles(fileMeaning(path, first.read(path)), fileMeaning(match, second.read(match)), {
        first: contextOf('first', path),
        second: contextOf('second', match),
      });
      if (differences.length === 0) continue;
      const own: Difference[] = [];
      const routed = new Map<ComponentKey, Difference[]>();
      for (const difference of differences) {
        const entry = ENTRY.exec(difference.at);
        const named = entry === null ? null : `${entry[1] ?? ''}\n${entry[2] ?? ''}`;
        const part =
          named === null ? undefined : (parts.first.get(path)?.get(named) ?? parts.second.get(match)?.get(named));
        if (part === undefined || part === key) own.push(difference);
        // A part that only one side holds is added or removed, which says all its differences.
        else if (units.first.has(part) && units.second.has(part))
          routed.set(part, [...(routed.get(part) ?? []), difference]);
      }
      if (own.length > 0) add(key, { first: path, second: match, differences: own });
      for (const [part, held] of routed) add(part, { first: path, second: match, differences: held });
    }
    for (const [name, path] of theirs) if (!mine.has(name)) add(key, { first: null, second: path, differences: [] });
  }

  const keys = [...new Set([...units.first.keys(), ...units.second.keys()])].sort(byText);
  const components = keys.map((key): ComparedComponent => {
    const one = units.first.get(key);
    const other = units.second.get(key);
    const held = one ?? other;
    if (held === undefined) throw new Error('A key of the comparison has a component on neither side.');
    const base = { key, type: held.type, fullName: held.fullName };
    if (one === undefined || other === undefined) {
      const change = one === undefined ? 'added' : 'removed';
      return { ...base, change, files: [], references: [], analysed: [], mayBeDefault: false };
    }
    const found = files.get(key) ?? [];
    const analysed: { side: Side; key: ComponentKey }[] = [];
    for (const part of one.analysed) if (!other.analysed.has(part)) analysed.push({ side: 'first', key: part });
    for (const part of other.analysed) if (!one.analysed.has(part)) analysed.push({ side: 'second', key: part });
    const references: { side: Side; reference: ReferenceEnds }[] = [];
    for (const part of one.analysed) {
      const mine = first.contents.components.get(part);
      const theirs = second.contents.components.get(part);
      // The same version holds the same references.
      if (mine === undefined || theirs === undefined || mine.version === theirs.version) continue;
      const textOf = (reference: ReferenceEnds): string => JSON.stringify([reference.to, reference.kind, reference.op]);
      const inSecond = new Set(theirs.references.map(textOf));
      const inFirst = new Set(mine.references.map(textOf));
      for (const reference of mine.references) {
        if (!inSecond.has(textOf(reference))) references.push({ side: 'first', reference });
      }
      for (const reference of theirs.references) {
        if (!inFirst.has(textOf(reference))) references.push({ side: 'second', reference });
      }
    }
    const unexplained = found.flatMap((file) => file.differences.filter((one) => one.explained === null));
    const oneSided = found.some((file) => file.first === null || file.second === null);
    const changed = oneSided || unexplained.length > 0 || references.length > 0 || analysed.length > 0;
    return {
      ...base,
      change: changed ? 'changed' : 'same',
      files: found,
      references,
      analysed,
      mayBeDefault:
        changed &&
        !oneSided &&
        references.length === 0 &&
        analysed.length === 0 &&
        unexplained.every((difference) => difference.mayBeDefault),
    };
  });
  return { components, notCompared };
}
