/**
 * A snapshot of an org that refreshes the one before it (decision records 0106 and 0133).
 *
 * The org lists each component with an id and a date of change. Where it lists a component with the id and the date
 * the snapshot before holds, and the date is of a type that the test org showed to move with each change, the
 * component is not retrieved again: its files are taken over from the snapshot before. That costs nothing in the
 * store, which keeps each content once. Every other component is retrieved, as in a whole snapshot, and the analysis
 * runs over the whole new snapshot.
 */
import type { ListedComponent } from '../sources/metadata-api.ts';
import { sameOrg } from '../sources/logins.ts';
import { resolveTypes } from '../sources/resolve.ts';
import { heldAsListed, type ChunkMember } from '../store/journal.ts';
import type { Store } from '../store/open.ts';
import { ofInstalledPackage } from '../store/packages.ts';
import { readSnapshot, snapshotTree, type SnapshotRecord } from '../store/snapshots.ts';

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

/**
 * The components a refresh of the snapshot `before` takes over, in the order of `listed`: each of `DATED_TYPES` that
 * the org lists now with the id and the date of change it listed it with then, where that is a date, and that the
 * snapshot before holds under that name, with files that are its own. A component of a managed package installed in
 * the org is retrieved every time: no run measured whether its date moves where the package is upgraded.
 */
export async function unchangedSince(
  store: Store,
  before: number,
  listed: readonly ListedComponent[],
): Promise<Unchanged[]> {
  const then = new Map(heldAsListed(store, before, DATED_TYPES).map((row) => [idOf(row), row]));
  const same = listed.filter((item) => {
    const row = then.get(idOf(item));
    return (
      row !== undefined &&
      item.id !== null &&
      item.id === row.salesforceId &&
      item.lastModifiedAt !== null &&
      !NO_DATE.test(item.lastModifiedAt) &&
      item.lastModifiedAt === row.lastModifiedAt &&
      !ofInstalledPackage(item.namespacePrefix, item.manageableState) &&
      !ofInstalledPackage(row.namespacePrefix, row.manageableState)
    );
  });
  if (same.length === 0) return [];
  // The files of a component are those the snapshot stored for it: what the Salesforce library resolves them into.
  const resolution = await resolveTypes(snapshotTree(store, before), DATED_TYPES);
  const files = new Map(resolution.components.map((component) => [idOf(component), component.files]));
  return same.flatMap((item) => {
    const held = files.get(idOf(item)) ?? [];
    return held.length === 0 ? [] : [{ member: { type: item.type, fullName: item.fullName }, files: held }];
  });
}
