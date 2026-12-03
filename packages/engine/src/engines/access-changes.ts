/**
 * The access one snapshot gives and another does not (decision record 0132): for each profile, permission set and
 * muting permission set, the grants and the user permissions one side has and the other lacks, and for each permission
 * set group the sets one side holds and the other not.
 *
 * A grant is a reference `grants` of the analysis (decision record 0125), held by its two ends. Its access is
 * `attrs.access`, or the one access there is. No user is named: which users hold a profile or a set is kept in records,
 * which OrgLens does not read (decision record 0014).
 */
import type { JsonValue } from '../core/errors.ts';
import type { ComponentKey } from '../core/keys.ts';
import { ACCESS } from '../extraction/permissions.ts';
import type { GraphComponent, GraphReference, SnapshotGraph } from '../store/graph.ts';
import type { AccessNamed } from './access.ts';

/** The types whose grants are compared, in the order an answer lists them. */
const HOLDER_TYPES = ['Profile', 'PermissionSet', 'MutingPermissionSet'] as const;
type HolderType = (typeof HOLDER_TYPES)[number];

type Side = 'first' | 'second';

/** What a comparison knows of one side beside its graph. */
export interface AccessSide {
  /**
   * True for a snapshot of an org or a sandbox, which writes an entry of a list of permissions for each component it
   * was read with (decision record 0117).
   */
  readonly fromOrg: boolean;
  /** Whether the side defines a component: with files of its own, or with an entry in the file of another. */
  defines(key: ComponentKey): boolean;
  /** Whether the side may lack a component only because it did not read it (`notRead` of `orglens compare`). */
  mayLack(key: ComponentKey): boolean;
}

/** A grant that one side has and the other lacks, or that gives on one side what it does not give on the other. */
export interface AccessGrantChange {
  /** The component the grant gives access to. */
  readonly key: ComponentKey;
  readonly type: string;
  /** `added`: only the second side grants it. `removed`: only the first does. `changed`: both, with other access. */
  readonly change: 'added' | 'removed' | 'changed';
  /**
   * What the grant of the second side gives and that of the first not, in the order of `attrs.access`. `null` for the
   * one access there is, of a grant that only the second side has, such as that of a class.
   */
  readonly gained: readonly string[] | null;
  /** What the grant of the first side gives and that of the second not, in the same way. */
  readonly lost: readonly string[] | null;
  /**
   * `removed` where the first side defines the component and the second does not, and `added` the other way round:
   * the grant goes or comes with it. A grant of a component a side does not hold gives nothing, and is no grant of
   * the analysis. `null` where both sides define it, or neither does.
   */
  readonly component: 'added' | 'removed' | null;
}

/** A profile, a permission set or a muting permission set whose access differs. */
export interface AccessHolderChange {
  readonly key: ComponentKey;
  readonly type: HolderType;
  /** The name as the second side spells it, or the first where only the first holds it. */
  readonly name: string | null;
  /** `added`: only the second side holds it. `removed`: only the first does. `changed`: both. */
  readonly change: 'added' | 'removed' | 'changed';
  /**
   * The grants that differ, sorted by the key of the component. Of a muting permission set, what it takes away from the
   * permission sets of its groups.
   */
  readonly grants: readonly AccessGrantChange[];
  /**
   * The user permissions the second side turns on and the first not (`gained`), and the other way round (`lost`), in
   * the order of the file. Of a muting permission set, those it takes away (`mutedUserPermissions`).
   */
  readonly userPermissions: { readonly gained: readonly string[]; readonly lost: readonly string[] };
}

/** A permission set group whose sets differ. */
export interface AccessGroupChange {
  readonly key: ComponentKey;
  readonly name: string | null;
  readonly change: 'added' | 'removed' | 'changed';
  /** The permission sets and the muting permission sets the second side holds in it and the first not, by key. */
  readonly gained: readonly AccessNamed[];
  /** Those the first side holds in it and the second not. */
  readonly lost: readonly AccessNamed[];
}

/** The access the second side gives and the first does not, and the other way round. */
export interface AccessChanges {
  /** Profiles first, then permission sets and muting permission sets, each sorted by key. */
  readonly holders: readonly AccessHolderChange[];
  /** Sorted by key. */
  readonly groups: readonly AccessGroupChange[];
  /**
   * The grants and the sets of groups that only a snapshot of an org or a sandbox holds, of a component that a
   * repository on the other side does not define: an org writes an entry for every component it was read with, and the
   * repository cannot say anything of a component it does not hold (decision record 0117). They are no difference.
   * Between two orgs, a grant goes or comes with its component, and is listed.
   */
  readonly outside: number;
  /**
   * The grants, the holders, the groups and the sets of groups that one side has and the other may lack only because it
   * did not read them: a holder, a group, a set or the component of a grant that it listed and did not hand out, of a
   * type it did not read, or that errors of its reading name. They are no difference.
   */
  readonly notRead: number;
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const typeOf = (key: string): string => key.slice(0, key.indexOf(':'));
const textsOf = (value: JsonValue | undefined): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : [];

/** What a holder gives on one side: its grants by component, and its user permissions. */
interface Held {
  readonly component: GraphComponent;
  /** The access of each grant, or `null` for the one access there is. Two entries of one component add up. */
  readonly grants: Map<ComponentKey, string[] | null>;
  readonly userPermissions: readonly string[];
}

/** The access a grant lists, or `null` for one of the one access there is. */
const accessOf = (reference: GraphReference): string[] | null => {
  const access = reference.attrs?.['access'];
  return Array.isArray(access) ? textsOf(access) : null;
};

/** The holders of one type that a side holds, with what each grants. */
function heldOf(graph: SnapshotGraph, type: HolderType): Map<ComponentKey, Held> {
  const held = new Map<ComponentKey, Held>();
  for (const component of graph.ofType(type)) {
    const grants = new Map<ComponentKey, string[] | null>();
    for (const reference of graph.referencesFrom(component.id)) {
      if (reference.kind !== 'grants' || reference.to === null) continue;
      const access = accessOf(reference);
      const before = grants.get(reference.to);
      // A file that names a component twice gives what both entries give, in the order of `ACCESS`. Where one entry
      // lists what it gives and the other is of the one access there is, the list stands, in whatever order they come.
      grants.set(reference.to, before === undefined ? access : together(before, access));
    }
    const attrs = component.version?.attrs ?? {};
    held.set(component.key, {
      component,
      grants,
      userPermissions: textsOf(attrs[type === 'MutingPermissionSet' ? 'mutedUserPermissions' : 'userPermissions']),
    });
  }
  return held;
}

/** The sets each permission set group of a side holds. */
function groupsOf(graph: SnapshotGraph): Map<ComponentKey, { component: GraphComponent; sets: Set<ComponentKey> }> {
  const groups = new Map<ComponentKey, { component: GraphComponent; sets: Set<ComponentKey> }>();
  for (const component of graph.ofType('PermissionSetGroup')) {
    const sets = new Set<ComponentKey>();
    for (const reference of graph.referencesFrom(component.id)) {
      // A set the side does not define is not held, as a grant of such a component gives nothing.
      if (reference.kind === 'references' && reference.attrs?.['via'] === 'group' && reference.to !== null) {
        sets.add(reference.to);
      }
    }
    groups.set(component.key, { component, sets });
  }
  return groups;
}

/** What two entries of one component give together. */
function together(one: readonly string[] | null, other: readonly string[] | null): string[] | null {
  if (one === null || other === null) return one === null ? (other === null ? null : [...other]) : [...one];
  const both = new Set([...one, ...other]);
  const known: readonly string[] = ACCESS;
  return [...known.filter((word) => both.has(word)), ...[...both].filter((word) => !known.includes(word))];
}

/**
 * What `of` holds and `other` lacks, in the order of `of`. `null` stands for the one access there is, which a list
 * gives too, as two entries of one component add up (`together`).
 */
function beyond(of: readonly string[] | null, other: readonly string[] | null): string[] {
  if (of === null) return [];
  if (other === null) return [...of];
  return of.filter((one) => !other.includes(one));
}

/**
 * Holds the access of the second side against that of the first. Reads only. `sides` say which components each side
 * defines and may lack, which decide what is no difference (`outside`, `notRead`).
 */
export function accessChanges(
  graphs: Readonly<Record<Side, SnapshotGraph>>,
  sides: Readonly<Record<Side, AccessSide>>,
): AccessChanges {
  const other = (side: Side): Side => (side === 'first' ? 'second' : 'first');
  let outside = 0;
  let notRead = 0;
  /** Whether a grant that only `side` has is no difference. Counts it where it is not. */
  const noDifference = (side: Side, component: ComponentKey): boolean => {
    if (sides[other(side)].mayLack(component)) {
      notRead += 1;
      return true;
    }
    // Only against a repository: between two orgs, a grant comes and goes with its component (point 5).
    if (sides[side].fromOrg && !sides[other(side)].fromOrg && !sides[other(side)].defines(component)) {
      outside += 1;
      return true;
    }
    return false;
  };

  /** Whether the second side adds or removes a component itself. */
  const changeOf = (component: ComponentKey): AccessGrantChange['component'] => {
    const defined = { first: sides.first.defines(component), second: sides.second.defines(component) };
    return defined.first === defined.second ? null : defined.second ? 'added' : 'removed';
  };

  const holders: AccessHolderChange[] = [];
  for (const type of HOLDER_TYPES) {
    const held = { first: heldOf(graphs.first, type), second: heldOf(graphs.second, type) };
    const keys = [...new Set([...held.first.keys(), ...held.second.keys()])].sort(compareText);
    for (const key of keys) {
      const first = held.first.get(key);
      const second = held.second.get(key);
      const only: Side | null = first === undefined ? 'second' : second === undefined ? 'first' : null;
      // A holder that the other side may lack only because it did not read it is no difference, nor anything it grants.
      if (only !== null && sides[other(only)].mayLack(key)) {
        notRead += 1;
        continue;
      }
      const grants: AccessGrantChange[] = [];
      const components = [...new Set([...(first?.grants.keys() ?? []), ...(second?.grants.keys() ?? [])])].sort(
        compareText,
      );
      for (const component of components) {
        const before = first?.grants.get(component);
        const after = second?.grants.get(component);
        const grant = (
          change: AccessGrantChange['change'],
          gained: AccessGrantChange['gained'],
          lost: AccessGrantChange['lost'],
        ): AccessGrantChange => ({
          key: component,
          type: typeOf(component),
          change,
          gained,
          lost,
          component: changeOf(component),
        });
        if (before === undefined && after !== undefined) {
          if (!noDifference('second', component)) grants.push(grant('added', after, []));
        } else if (after === undefined && before !== undefined) {
          if (!noDifference('first', component)) grants.push(grant('removed', [], before));
        } else if (before !== undefined && after !== undefined) {
          const gained = beyond(after, before);
          const lost = beyond(before, after);
          if (gained.length + lost.length > 0) grants.push(grant('changed', gained, lost));
        }
      }
      const permissions = { first: first?.userPermissions ?? [], second: second?.userPermissions ?? [] };
      const userPermissions = {
        gained: permissions.second.filter((one) => !permissions.first.includes(one)),
        lost: permissions.first.filter((one) => !permissions.second.includes(one)),
      };
      const change = only === 'second' ? 'added' : only === 'first' ? 'removed' : 'changed';
      // A holder both sides hold is listed where its access differs. One that a side adds or removes is listed in any
      // case: the comparison lists it as well.
      if (change === 'changed' && grants.length + userPermissions.gained.length + userPermissions.lost.length === 0) {
        continue;
      }
      holders.push({
        key,
        type,
        name: (second ?? first)?.component.version?.name ?? null,
        change,
        grants,
        userPermissions,
      });
    }
  }

  const groups: AccessGroupChange[] = [];
  const grouped = { first: groupsOf(graphs.first), second: groupsOf(graphs.second) };
  const named = (key: ComponentKey): AccessNamed => ({
    key,
    name: graphs.second.find(key)?.version?.name ?? graphs.first.find(key)?.version?.name ?? null,
  });
  for (const key of [...new Set([...grouped.first.keys(), ...grouped.second.keys()])].sort(compareText)) {
    const first = grouped.first.get(key);
    const second = grouped.second.get(key);
    const only: Side | null = first === undefined ? 'second' : second === undefined ? 'first' : null;
    if (only !== null && sides[other(only)].mayLack(key)) {
      notRead += 1;
      continue;
    }
    const sets = { first: first?.sets ?? new Set<ComponentKey>(), second: second?.sets ?? new Set<ComponentKey>() };
    // A set that one side holds in the group and the other not is no difference by the rules of a grant.
    const gained = [...sets.second]
      .filter((set) => !sets.first.has(set) && !noDifference('second', set))
      .sort(compareText);
    const lost = [...sets.first]
      .filter((set) => !sets.second.has(set) && !noDifference('first', set))
      .sort(compareText);
    const change = only === 'second' ? 'added' : only === 'first' ? 'removed' : 'changed';
    if (change === 'changed' && gained.length + lost.length === 0) continue;
    groups.push({
      key,
      name: (second ?? first)?.component.version?.name ?? null,
      change,
      gained: gained.map(named),
      lost: lost.map(named),
    });
  }
  return { holders, groups, outside, notRead };
}
