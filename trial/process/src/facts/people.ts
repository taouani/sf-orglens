/**
 * What a snapshot says of who takes part: how many profiles and permission sets let somebody start a flow or write the
 * records of an object, the names that somebody can approve under, and the flows that something else than a flow opens.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { StoredSnapshot } from '../snapshot.ts';
import type { Files } from './files.ts';
import { Part } from './part.ts';

/** How many of each let someone do something. A type that the snapshot holds none of is left out. */
export interface Grants {
  readonly profiles?: number;
  readonly permissionSets?: number;
}

/** A role, a queue, a group, a permission set or a profile: what an approver can be named by. */
export interface Approver {
  readonly key: ComponentKey;
  readonly name: string;
  readonly label: string | null;
}

export interface PeopleFacts {
  /** The profiles and the permission sets that give access to a component, by its key and what they allow. */
  readonly access: ReadonlyMap<
    ComponentKey,
    readonly { readonly from: ComponentKey; readonly allows: readonly string[] }[]
  >;
  readonly has: { readonly profiles: boolean; readonly permissionSets: boolean };
  /** By the folded name. Two types can share one. */
  readonly approvers: ReadonlyMap<string, readonly Approver[]>;
  /** The flows that a quick action, an application or anything else but a flow and Apex names. */
  readonly opened: ReadonlySet<ComponentKey>;
}

/** The element with the label a user sees, by the type of an approver. The name of a profile is what a user sees. */
const LABEL_OF: Readonly<Record<string, string | null>> = {
  Group: 'name',
  PermissionSet: 'label',
  Profile: null,
  Queue: 'name',
  Role: 'name',
};

const typeOf = (key: ComponentKey): string => key.slice(0, key.indexOf(':'));

export function readPeople({ components, references }: StoredSnapshot, files: Files): PeopleFacts {
  const access = new Map<ComponentKey, { from: ComponentKey; allows: string[] }[]>();
  const opened = new Set<ComponentKey>();
  for (const { from, to, toType, kind, attrs } of references) {
    if (to === null) continue;
    const type = typeOf(from);
    if (kind === 'grants') {
      if (type !== 'Profile' && type !== 'PermissionSet') continue;
      const allows = Array.isArray(attrs?.['access']) ? attrs['access'].map(String) : [];
      access.set(to, [...(access.get(to) ?? []), { from, allows }]);
    } else if (toType === 'Flow' && !/^(Flow|ApexClass|ApexTrigger)/.test(type)) opened.add(to);
  }
  const approvers = new Map<string, Approver[]>();
  const types = new Set<string>();
  for (const component of components.values()) {
    const type = typeOf(component.key);
    types.add(type);
    if (!Object.hasOwn(LABEL_OF, type)) continue;
    const element = LABEL_OF[type] ?? null;
    const label =
      element === null ? null : files.read(component, (entry) => new Part(entry.document, entry.element).text(element));
    const name = foldName(component.name);
    approvers.set(name, [...(approvers.get(name) ?? []), { key: component.key, name: component.name, label }]);
  }
  return {
    access,
    has: { profiles: types.has('Profile'), permissionSets: types.has('PermissionSet') },
    approvers,
    opened,
  };
}

/** How many profiles and permission sets give access to a component. `allows`: what one of has to be given. */
export function whoCan({ access, has }: PeopleFacts, key: ComponentKey, allows: readonly string[] = []): Grants {
  const given = (access.get(key) ?? []).filter(
    (one) => allows.length === 0 || one.allows.some((each) => allows.includes(each)),
  );
  const count = (type: string): number =>
    new Set(given.flatMap(({ from }) => (typeOf(from) === type ? [from] : []))).size;
  return {
    ...(has.profiles ? { profiles: count('Profile') } : {}),
    ...(has.permissionSets ? { permissionSets: count('PermissionSet') } : {}),
  };
}
