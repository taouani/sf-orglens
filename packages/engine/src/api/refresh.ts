/**
 * A snapshot of an org that refreshes the one before it (decision records 0106 and 0133).
 *
 * The org lists each component with an id and a date of change. Where it lists a component with the id and the date
 * the snapshot before holds, and the date is of a type that the test org showed to move with each change, the
 * component is not retrieved again: its files are taken over from the snapshot before. That costs nothing in the
 * store, which keeps each content once. The profiles, permission sets, their groups and the muting permission sets are
 * taken over all together, where the org lists none of them changed and none of what they can give access to added or
 * removed, and the refresh retrieved what they can give access to as the snapshot before did (decision record 0177). Every other component is retrieved, as in a whole snapshot, and the analysis runs
 * over the whole new snapshot.
 */
import type { DependencyRow, KeptDependencies } from '../sources/dependency-api.ts';
import type { Inventory } from '../sources/inventory.ts';
import type { ListedComponent } from '../sources/metadata-api.ts';
import { sameOrg } from '../sources/logins.ts';
import { resolveTypes } from '../sources/resolve.ts';
import { byCodeUnit } from '../sources/tree.ts';
import {
  heldAsListed,
  heldComponents,
  listedAs,
  retrievedComponents,
  type ChunkMember,
  type InventoryRow,
} from '../store/journal.ts';
import {
  readDependencyReading,
  readDependencyRows,
  readListedIds,
  readTakenOverIds,
  type ListedId,
} from '../store/dependencies.ts';
import type { Store } from '../store/open.ts';
import { ofInstalledPackage } from '../store/packages.ts';
import { readCoverage, readIssuesOf, readSnapshot, snapshotTree, type SnapshotRecord } from '../store/snapshots.ts';

/**
 * The types whose components a refresh takes over where the org lists them unchanged, sorted. The test org showed the
 * date of change of each to move with a change of the component, and back with the deploy that put it as it was: a
 * class and a Lightning web component in run 39 of "Live org" (`docs/research/phase-4/real-org.md`, section 4), and
 * the others in run 60 (`docs/research/gate/test-org.md`, decision record 0175). Each is retrieved on its own, not as
 * a part of the file of another. The dates of a field, a validation rule, a label and a field update of workflow rules
 * moved too, but each comes with the file of its object, its labels or its workflow rules in a retrieve, which holds
 * parts that were not measured, and the date of an object did not move with its fields. A global value set kept its
 * date with a change, a record of custom metadata has none, and a profile and a permission set are retrieved again
 * with what they give access to (decision record 0126). Every type that is not here is retrieved every time.
 */
export const DATED_TYPES: readonly string[] = [
  'ApexClass',
  'ApexComponent',
  'ApexPage',
  'ApexTrigger',
  'AuraDefinitionBundle',
  'CustomApplication',
  'CustomPermission',
  'EmailFolder',
  'EmailTemplate',
  'ExternalCredential',
  'FlexiPage',
  'LightningComponentBundle',
  'NamedCredential',
  'QuickAction',
  'ReportType',
];

/** The date the org lists a component with that it has no date for, such as a standard object. It is no date. */
const NO_DATE = /^1970-01-01T00:00:00(?:\.0+)?Z$/;

/**
 * Why a snapshot is not taken as a refresh of the one before:
 *
 * - `org`: the one before was read from another org, as a sandbox is after it was refreshed (decision record 0109).
 * - `engine`: the one before was taken by another version of OrgLens, which may read a file otherwise.
 * - `api`: the one before was read with another version of the Metadata API, in which a file can differ.
 */
export type NotRefreshed = 'org' | 'engine' | 'api';

export interface SnapshotBefore {
  readonly snapshot: SnapshotRecord;
  /** Why a snapshot taken now cannot refresh it, or `null` where it can. */
  readonly notRefreshed: NotRefreshed | null;
}

/**
 * The latest snapshot of a source that ended, complete or partial, and whether a snapshot taken now can refresh it:
 * only one read from the same org, by the same version of OrgLens, with the same version of the Metadata API.
 * `undefined` where the source has none.
 */
export function snapshotBefore(
  store: Store,
  source: string,
  now: { readonly orgId: string; readonly engineVersion: string; readonly apiVersion: string },
): SnapshotBefore | undefined {
  const snapshot = readSnapshot(store, source);
  if (snapshot === undefined) return undefined;
  const notRefreshed: NotRefreshed | null =
    snapshot.orgId === null || !sameOrg(snapshot.orgId, now.orgId)
      ? 'org'
      : snapshot.engineVersion !== now.engineVersion
        ? 'engine'
        : snapshot.apiVersion !== now.apiVersion
          ? 'api'
          : null;
  return { snapshot, notRefreshed };
}

/** A component the org lists as it listed it for the snapshot before, with the files that snapshot holds of it. */
export interface Unchanged {
  readonly member: ChunkMember;
  /** The paths of its files, sorted. */
  readonly files: readonly string[];
}

const idOf = (member: ChunkMember): string => `${member.type}\n${member.fullName}`;

/** Whether a listed date is a date of change: one the org gave, other than the one it gives where it has none. */
const isDate = (date: string | null): date is string => date !== null && !NO_DATE.test(date);

/**
 * Why a refresh retrieves the components of the four types that give access again (decision record 0177):
 *
 * - `not-retrieved-before`: the snapshot before holds no note `ACCESS_RETRIEVED`, or the warning `ACCESS_INCOMPLETE`, or
 *   does not hold one of them under the name the org lists it with now, with files of its own, or holds one the org
 *   does not list.
 * - `not-listed`: the org did not list a type of them, or of what they can give access to, as it did then, or the
 *   snapshot leaves the installed packages out (`exclude_types`), also where the snapshot before did.
 * - `changed`: the org lists one of them with another id or date of change, or with no id or no date, or an installed
 *   package with no date.
 * - `added-or-removed`: the org lists one of them, or of what they can give access to, that it did not list then, or
 *   no longer lists one it did, or lists one of the latter with another id, or an installed package with another date.
 * - `retrieved-apart`: the refresh took them over, and then retrieved other components of what they can give access to
 *   than the snapshot it took them over from, such as one the org did not hand out for one of the two. A profile
 *   retrieved with other components can hold other entries, so they are retrieved again after all.
 */
export type AccessRetrievedWhy =
  'not-retrieved-before' | 'not-listed' | 'changed' | 'added-or-removed' | 'retrieved-apart';

/**
 * What a refresh does with the components of the four types that give access: takes them all over with their files
 * (`taken-over`), retrieves them again as a whole snapshot does, for the reason `why`, of which `first` names the first
 * component, as `Type Name`, or the type (`retrieved`), or nothing, since the org lists none of them (`none`).
 */
export type AccessSince =
  | { readonly kind: 'taken-over' }
  | { readonly kind: 'retrieved'; readonly why: AccessRetrievedWhy; readonly first: string }
  | { readonly kind: 'none' };

/** What a refresh takes over of the snapshot before. */
export interface TakenOverSince {
  /** The components it takes over, in the order of the listing: those of `DATED_TYPES`, and those that give access. */
  readonly unchanged: readonly Unchanged[];
  readonly access: AccessSince;
}

/** The types of the access components and of what they can give access to, as `org-snapshot.ts` names them. */
export interface AccessTypes {
  /** The four types that give access. */
  readonly access: readonly string[];
  /**
   * What the org must list as it did then for them to be taken over: the types they can give access to, the parts of
   * an object that an entry names, the definitions of flows that go with their retrieve, and the installed packages.
   */
  readonly watched: readonly string[];
  /**
   * Those of `watched` whose components are watched by their dates too: the installed packages. None of these types may
   * be left out of the snapshot (`exclude_types`), and the org must list each of their components with a date.
   */
  readonly byDate: readonly string[];
}

/** The listing of each type as the org gave it, `absent` where the org describes no such type. */
function listingsOf(types: readonly { readonly type: string; readonly listing: string }[]): Map<string, string> {
  return new Map(types.map((one) => [one.type, one.listing]));
}

/** The first, by code unit, of what one of two lists holds and the other does not. */
function firstApart(now: ReadonlySet<string>, then: ReadonlySet<string>): string | undefined {
  return [...now, ...then].filter((one) => !(now.has(one) && then.has(one))).sort(byCodeUnit)[0];
}

/**
 * Whether the four types that give access are taken over, all of them or none (decision record 0177): where the
 * snapshot before retrieved them whole, holds each under the name the org lists it with now and with files of its own,
 * holds none the org does not list, the org lists each of them with the id and the date of change it listed it with
 * then, a date that is one, also of a package, and lists the same components of what they can give access to, by type,
 * name and id, and the installed packages, each with the date it had then, and each of these types as it listed it
 * then. Whether the refresh then retrieves what they can give access to as the snapshot before did is known only after
 * its chunks (`retrievedApart`).
 */
async function accessSince(
  store: Store,
  before: number,
  inventory: Pick<Inventory, 'types' | 'items'>,
  types: AccessTypes,
): Promise<{ readonly access: AccessSince; readonly unchanged: readonly Unchanged[] }> {
  const accessTypes = new Set(types.access);
  const now = inventory.items.filter((item) => accessTypes.has(item.type));
  if (now.length === 0) return { access: { kind: 'none' }, unchanged: [] };
  const retrieved = (why: AccessRetrievedWhy, first: string): { access: AccessSince; unchanged: Unchanged[] } => ({
    access: { kind: 'retrieved', why, first },
    unchanged: [],
  });
  const named = (member: ChunkMember): string => `${member.type} ${member.fullName}`;

  if (
    readIssuesOf(store, before, 'ACCESS_RETRIEVED').length === 0 ||
    readIssuesOf(store, before, 'ACCESS_INCOMPLETE').length > 0
  ) {
    return retrieved('not-retrieved-before', named(now[0] ?? { type: '', fullName: '' }));
  }
  const listingNow = listingsOf(inventory.types);
  const listingThen = listingsOf(readCoverage(store, before));
  for (const type of [...types.access, ...types.watched].sort(byCodeUnit)) {
    const nowListing = listingNow.get(type) ?? 'absent';
    if (nowListing !== (listingThen.get(type) ?? 'absent') || nowListing === 'failed' || nowListing === 'unlistable') {
      return retrieved('not-listed', type);
    }
  }
  // The installed packages left out of the snapshot cannot tell an upgrade. An org that describes no such type has none.
  for (const type of types.byDate) {
    if (listingNow.get(type) === 'excluded') return retrieved('not-listed', type);
  }

  const listedThen = listedAs(store, before, types.access);
  const apart = firstApart(new Set(now.map(idOf)), new Set(listedThen.map(idOf)));
  if (apart !== undefined) return retrieved('added-or-removed', apart.replace('\n', ' '));
  const heldThen = new Map(heldAsListed(store, before, types.access).map((row) => [idOf(row), row]));
  for (const item of now) {
    const row = heldThen.get(idOf(item));
    if (row === undefined) return retrieved('not-retrieved-before', named(item));
    if (
      item.id === null ||
      item.id !== row.salesforceId ||
      !isDate(item.lastModifiedAt) ||
      item.lastModifiedAt !== row.lastModifiedAt
    ) {
      return retrieved('changed', named(item));
    }
  }
  // One the org did not list, which came back for the snapshot before, as a whole snapshot keeps it.
  const heldListed = new Set(heldThen.keys());
  const heldElse = heldComponents(store, before, types.access)
    .filter((member) => !heldListed.has(idOf(member)))
    .sort((a, b) => byCodeUnit(a.type, b.type) || byCodeUnit(a.fullName, b.fullName))[0];
  if (heldElse !== undefined) return retrieved('not-retrieved-before', named(heldElse));
  // An installed package the org lists with no date, which cannot tell an upgrade.
  const byDate = new Set(types.byDate);
  const undated = inventory.items.find((item) => byDate.has(item.type) && !isDate(item.lastModifiedAt));
  if (undated !== undefined) return retrieved('changed', named(undated));

  // A component of what they can give access to, by its name and id, and an installed package also by its date.
  const watched = new Set(types.watched);
  const asWatched = (item: InventoryRow | ListedComponent): string => {
    const id = 'salesforceId' in item ? item.salesforceId : item.id;
    return `${idOf(item)}\n${id ?? ''}${byDate.has(item.type) ? `\n${item.lastModifiedAt ?? ''}` : ''}`;
  };
  const watchedApart = firstApart(
    new Set(inventory.items.filter((item) => watched.has(item.type)).map(asWatched)),
    new Set(listedAs(store, before, types.watched).map(asWatched)),
  );
  if (watchedApart !== undefined) {
    const [type = '', fullName = ''] = watchedApart.split('\n');
    return retrieved('added-or-removed', `${type} ${fullName}`);
  }

  // The files of each are those the snapshot before stored for it, as for the dated types.
  const resolution = await resolveTypes(snapshotTree(store, before), types.access);
  const files = new Map(resolution.components.map((component) => [idOf(component), component.files]));
  const unchanged: Unchanged[] = [];
  for (const item of now) {
    const held = files.get(idOf(item)) ?? [];
    if (held.length === 0) return retrieved('not-retrieved-before', named(item));
    unchanged.push({ member: { type: item.type, fullName: item.fullName }, files: held });
  }
  return { access: { kind: 'taken-over' }, unchanged };
}

/**
 * The components a refresh of the snapshot `before` takes over, in the order of `listed`: each of `DATED_TYPES` that
 * the org lists now with the id and the date of change it listed it with then, where that is a date, and that the
 * snapshot before holds under that name, with files that are its own. A component of a managed package installed in
 * the org is retrieved every time: no run measured whether its date moves where the package is upgraded. The
 * components of the four types that give access are taken over too where `accessSince` says so, also those of a
 * package (decision record 0177).
 */
export async function takenOverSince(
  store: Store,
  before: number,
  inventory: Pick<Inventory, 'types' | 'items'>,
  types: AccessTypes,
): Promise<TakenOverSince> {
  const { access, unchanged: accessUnchanged } = await accessSince(store, before, inventory, types);
  const then = new Map(heldAsListed(store, before, DATED_TYPES).map((row) => [idOf(row), row]));
  const same = inventory.items.filter((item) => {
    const row = then.get(idOf(item));
    return (
      row !== undefined &&
      item.id !== null &&
      item.id === row.salesforceId &&
      isDate(item.lastModifiedAt) &&
      item.lastModifiedAt === row.lastModifiedAt &&
      !ofInstalledPackage(item.namespacePrefix, item.manageableState) &&
      !ofInstalledPackage(row.namespacePrefix, row.manageableState)
    );
  });
  let dated: Unchanged[] = [];
  if (same.length > 0) {
    // The files of a component are those the snapshot stored for it: what the Salesforce library resolves them into.
    const resolution = await resolveTypes(snapshotTree(store, before), DATED_TYPES);
    const files = new Map(resolution.components.map((component) => [idOf(component), component.files]));
    dated = same.flatMap((item) => {
      const held = files.get(idOf(item)) ?? [];
      return held.length === 0 ? [] : [{ member: { type: item.type, fullName: item.fullName }, files: held }];
    });
  }
  if (accessUnchanged.length === 0) return { unchanged: dated, access };
  // In the order of the listing.
  const order = new Map(inventory.items.map((item, index) => [idOf(item), index]));
  const unchanged = [...dated, ...accessUnchanged].sort(
    (a, b) => (order.get(idOf(a.member)) ?? 0) - (order.get(idOf(b.member)) ?? 0),
  );
  return { unchanged, access };
}

/**
 * Where a refresh took over the four types that give access, the first component of what they can give access to that
 * only one of the refresh and the snapshot `before` it took them over from retrieved, as `Type Name`, by code unit, or
 * `undefined` where both retrieved the same (decision record 0177). The retrieve of their own asks for them with what
 * the snapshot retrieved of these types, so a profile retrieved with other components can hold other entries: one of
 * a class the org did not hand out for the snapshot before, and does now. It is known only once the chunks of the
 * refresh are done. A refresh that took them over retrieved, by this, what the snapshot it took them over from did.
 */
export function retrievedApart(
  store: Store,
  snapshotId: number,
  before: number,
  types: readonly string[],
): string | undefined {
  const retrieved = (id: number): Set<string> => new Set(retrievedComponents(store, id, types).map(idOf));
  return firstApart(retrieved(snapshotId), retrieved(before))?.replace('\n', ' ');
}

/**
 * Why a refresh keeps no row of the Dependency API of the snapshot before (decision record 0179):
 *
 * - `not-read`: the snapshot before holds no reading of the Dependency API, or one in which the org answered nothing.
 * - `not-scoped`: its reading is not `whole`, and an earlier version stored it without saying which rows it read whole.
 * - `none-whole`: no component the refresh took over is one whose rows that reading read whole, of a type whose rows it
 *   read from listed components only, with every row of the component to a component listed then and now or to a
 *   standard object.
 */
export type NothingKept = 'not-read' | 'not-scoped' | 'none-whole';

/** What a refresh keeps of the rows of the Dependency API of the snapshot before, or why it keeps nothing. */
export type KeptRows =
  | {
      readonly from: number;
      readonly keep: KeptDependencies;
      /** Per type, how many components keep their rows, sorted by type. */
      readonly components: readonly { readonly type: string; readonly components: number }[];
    }
  | { readonly from: number; readonly keep: null; readonly why: NothingKept };

const short = (id: string): string => id.slice(0, 15);

/**
 * What a refresh keeps of the rows of the Dependency API that the snapshot it refreshes holds (decision record 0179),
 * or `undefined` where the snapshot is no refresh. A component the refresh took over keeps its rows where all of this
 * holds:
 *
 * 1. The reading of the snapshot before read the rows of its type to the end and the component's whole: its type is of
 *    `wholeTypes` of the scope of that reading, and the component is not `doubtful`. A reading an earlier version
 *    stored without its scope counts only where it is `whole`.
 * 2. Every row that reading holds of its type is from a component the org listed then with that type, so that the ids
 *    the org lists are those the API writes, and a component the org does not list has no row there.
 * 3. Every row it holds of the component is to a standard object, or to a component the org lists now and listed then
 *    with that id: a row to a component that went away, or to a version of a flow that is no longer the latest, may be
 *    another now, though the component itself did not change.
 *
 * A component without a row is kept with none. A reading asks for each type as a whole snapshot does, and only where the
 * rows of a type are near the limit are they asked for per component, of those whose rows are not kept and of one whose
 * rows are, which have to come again.
 */
export function keptDependencies(store: Store, snapshotId: number, before: number | null): KeptRows | undefined {
  if (before === null) return undefined;
  const reading = readDependencyReading(store, before);
  if (reading === undefined || reading.state === 'none') return { from: before, keep: null, why: 'not-read' };
  const scope = reading.scope;
  if (scope === null && reading.state !== 'whole') return { from: before, keep: null, why: 'not-scoped' };
  const whole = (type: string): boolean => scope === null || scope.wholeTypes.includes(type);
  const doubtful = new Set(scope?.doubtful ?? []);
  const listedNow = readListedIds(store, snapshotId);
  const listedThen = readListedIds(store, before);
  const idsOf = (listed: readonly ListedId[]): Set<string> =>
    new Set(listed.flatMap((item) => (item.id === null ? [] : [short(item.id)])));
  const now = idsOf(listedNow);
  const then = idsOf(listedThen);
  const thenOfType = new Map<string, Set<string>>();
  for (const item of listedThen) {
    if (item.id === null) continue;
    const ofType = thenOfType.get(item.type) ?? new Set<string>();
    ofType.add(short(item.id));
    thenOfType.set(item.type, ofType);
  }
  const rowsOfType = new Map<string, DependencyRow[]>();
  for (const row of readDependencyRows(store, before)) {
    const ofType = rowsOfType.get(row.from.type) ?? [];
    ofType.push(row);
    rowsOfType.set(row.from.type, ofType);
  }
  const takenOver = new Map<string, Set<string>>();
  for (const { type, id } of readTakenOverIds(store, snapshotId)) {
    const ofType = takenOver.get(type) ?? new Set<string>();
    ofType.add(short(id));
    takenOver.set(type, ofType);
  }
  const stable = (row: DependencyRow): boolean =>
    row.to.type === 'StandardEntity' || (now.has(short(row.to.id)) && then.has(short(row.to.id)));
  const rows: DependencyRow[] = [];
  const components: string[] = [];
  const types = new Map<string, { readonly ask: readonly string[]; readonly keep: readonly string[] }>();
  const counts: { type: string; components: number }[] = [];
  for (const [type, ids] of [...takenOver].sort(([a], [b]) => byCodeUnit(a, b))) {
    const ofType = rowsOfType.get(type) ?? [];
    const listed = thenOfType.get(type) ?? new Set<string>();
    if (!whole(type) || ofType.some((row) => !listed.has(short(row.from.id)))) continue;
    const ofComponent = new Map<string, DependencyRow[]>();
    for (const row of ofType)
      ofComponent.set(short(row.from.id), [...(ofComponent.get(short(row.from.id)) ?? []), row]);
    const keptIds = [...ids].filter(
      (id) => !doubtful.has(id) && (ofComponent.get(id) ?? []).every((row) => stable(row)),
    );
    if (keptIds.length === 0) continue;
    const kept = new Set(keptIds);
    for (const id of keptIds) rows.push(...(ofComponent.get(id) ?? []));
    components.push(...keptIds);
    const ofTypeNow = listedNow.flatMap((item) => (item.type === type && item.id !== null ? [item.id] : []));
    types.set(type, {
      ask: ofTypeNow.filter((id) => !kept.has(short(id))),
      keep: ofTypeNow.filter((id) => kept.has(short(id))),
    });
    counts.push({ type, components: keptIds.length });
  }
  if (types.size === 0) return { from: before, keep: null, why: 'none-whole' };
  return { from: before, keep: { rows, components: components.sort(byCodeUnit), types }, components: counts };
}
