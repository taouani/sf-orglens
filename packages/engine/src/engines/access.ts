/**
 * Who is given access to a component, and the code that reads or writes it (decision records 0014, 0108 and 0131).
 *
 * The grants are the references `grants` of profiles and permission sets to the component (decision record 0125).
 * A permission set gives what it grants also through each permission set group that holds it, less what a muting
 * permission set of that group takes away. Which users hold a profile or a set is not read: they are records, and no
 * user is ever named (record 0014).
 *
 * Some user permissions and object permissions give access to an object or a field without a grant on it, by the
 * documentation of Salesforce: "View All Data" and "Modify All Data" to every object, and "View All Fields" of an
 * object to each of its fields. The answer names the profiles and the sets that hold one, and does not decide what it
 * gives: how they meet the grants of a field is not verified on an org. "Run Flows" and "Manage Flow" each let a user run
 * every active flow whose file does not restrict who runs it (decision records 0247 and 0248).
 *
 * For an object or a field, the answer names each read and write of it in Apex, with the keyword of sharing of the
 * class of the member and the version of the API its file is saved at, and how the statement runs where the code says
 * so (decision record 0130).
 */
import type { JsonValue } from '../core/errors.ts';
import { parentKey, type ComponentKey } from '../core/keys.ts';
import type { ConfidenceTier } from '../core/references.ts';
import { holdsNoContent } from '../extraction/flows.ts';
import { textOf } from '../extraction/values.ts';
import { childOf, readXml } from '../extraction/xml.ts';
import type { GraphComponent, GraphReference, SnapshotGraph } from '../store/graph.ts';
import { impactComponent } from './impact.ts';

/** The types whose components give access: what an answer about access reads. */
export const ACCESS_TYPES = ['Profile', 'PermissionSet', 'PermissionSetGroup', 'MutingPermissionSet'] as const;

/** The types of what a profile or a permission set can grant, of which an answer about access can be asked. */
export const GRANTED_TYPES = [
  'ApexClass',
  'ApexPage',
  'CustomApplication',
  'CustomField',
  'CustomObject',
  'CustomPermission',
  'CustomTab',
  'Flow',
  'RecordType',
] as const;

/** The types whose answer names the code that reads and writes the component. */
export const CODE_TYPES: ReadonlySet<string> = new Set(['CustomObject', 'CustomField']);

/** The types of Apex, whose reads and writes an answer about an object or a field names. */
export const APEX_TYPES = ['ApexClass', 'ApexTrigger'] as const;

/**
 * What gives access to a component of a type without a grant on it, by the documentation of Salesforce: user
 * permissions, by their names in the Metadata API, and what a grant of the object of a field gives (decision records
 * 0131, 0247 and 0248). Those of a flow, "Run Flows" and "Manage Flow" in Setup, are looked for only where they can let a
 * user run it (`permissionLetsRun`).
 */
const WITHOUT_A_GRANT: ReadonlyMap<string, { readonly user: readonly string[]; readonly ofObject: readonly string[] }> =
  new Map([
    ['CustomObject', { user: ['ViewAllData', 'ModifyAllData'], ofObject: [] }],
    ['CustomField', { user: ['ViewAllData', 'ModifyAllData'], ofObject: ['view-all-fields'] }],
    ['Flow', { user: ['RunFlow', 'ManageInteraction'], ofObject: [] }],
  ]);

/** What the file of a flow says of who runs it. */
export interface FlowRun {
  /**
   * True where only a profile or a permission set that grants the flow lets a user run it, false where that is not so.
   * `null` where the snapshot does not tell.
   */
  readonly restricted: boolean | null;
  /** The status of the version the snapshot holds, such as `Active` or `Draft`. `null` where the snapshot does not tell. */
  readonly status: string | null;
  /**
   * What starts the flow where Salesforce does and no user: the type of its trigger, such as `RecordAfterSave`, or
   * for a process of Process Builder the type of the process. `null` for any other flow, and where the snapshot does not
   * tell.
   */
  readonly trigger: string | null;
}

/** What is known of a flow whose file the snapshot does not hold, or holds of a version that may not be the active one. */
export const NOT_TOLD: FlowRun = { restricted: null, status: null, trigger: null };

/** The types of the processes that a change of a record or an event starts. */
const STARTED_PROCESSES: ReadonlySet<string> = new Set(['Workflow', 'CustomEvent']);

const FLAG: ReadonlyMap<string, boolean> = new Map([
  ['true', true],
  ['1', true],
  ['false', false],
  ['0', false],
]);

/**
 * What the file of a flow says of who runs it. Salesforce takes a file that does not say whether the flow is restricted
 * as one of a flow that is not, but a flow of a managed package can hand out only settings (`holdsNoContent`), which
 * need not be all there are.
 */
export function whoRuns(file: Uint8Array): FlowRun {
  const { document } = readXml(file);
  if (document?.root.local !== 'Flow') return NOT_TOLD;
  const { root } = document;
  const flag = childOf(root, 'isAdditionalPermissionRequiredToRun');
  const start = childOf(root, 'start');
  const triggerType = start === null ? null : textOf(childOf(start, 'triggerType'));
  const processType = textOf(childOf(root, 'processType'));
  const process = processType !== null && STARTED_PROCESSES.has(processType) ? processType : null;
  return {
    restricted: flag === null ? (holdsNoContent(document) ? null : false) : (FLAG.get(textOf(flag) ?? '') ?? null),
    status: textOf(childOf(root, 'status')),
    trigger: triggerType === null || triggerType === 'None' ? process : triggerType,
  };
}

/**
 * Whether a user permission can let a user run a flow without a grant: Salesforce does not start it, and it is not known to
 * be restricted.
 */
const permissionLetsRun = (flow: FlowRun | null): boolean => flow?.restricted !== true && flow?.trigger === null;

/** The order of the holders of an answer: profiles first. */
const HOLDER_ORDER = ['Profile', 'PermissionSet', 'MutingPermissionSet'];

/** A profile, a permission set, a muting permission set or a group, as an answer names it. */
export interface AccessHolder {
  readonly key: ComponentKey;
  readonly type: string;
  /** The name as the source spells it. `null` for one the snapshot does not hold. */
  readonly name: string | null;
  /** The file that defines it. */
  readonly file: string | null;
}

/** A component an answer names beside its key: a group or a muting permission set. */
export interface AccessNamed {
  readonly key: ComponentKey;
  /** The name as the source spells it. `null` for one the snapshot does not hold. */
  readonly name: string | null;
}

/** What a permission set gives through a group that holds it. */
export interface AccessThroughGroup {
  readonly group: ComponentKey;
  readonly name: string | null;
  /** The muting permission sets of the group that take something of it away, sorted by key. */
  readonly mutedBy: readonly AccessNamed[];
  /**
   * What they take away, in the order of what the set gives: the access of a grant, or the names of user permissions
   * and the access of the grant of the object. Empty for a grant that gives the one access there is.
   */
  readonly takesAway: readonly string[];
  /** True where the group gives none of it: the muting permission sets take all of it away. */
  readonly nothingLeft: boolean;
}

/** A grant of the component by a profile or a permission set. */
export interface AccessGrant extends AccessHolder {
  /** What it gives, in the order of `ACCESS`, or `null` for a grant of the one access there is, such as of a class. */
  readonly access: readonly string[] | null;
  /** Where the grant stands. */
  readonly line: number | null;
  readonly column: number | null;
  /** The groups that hold the permission set, sorted, with what each gives of it. Empty for a profile. */
  readonly groups: readonly AccessThroughGroup[];
}

/** What a muting permission set takes away of the component from the permission sets of its groups. */
export interface AccessMuted extends AccessHolder {
  readonly access: readonly string[] | null;
  readonly line: number | null;
  readonly column: number | null;
  /** The groups that hold it, sorted by key. */
  readonly groups: readonly AccessNamed[];
}

/** A profile or a permission set with a permission that can give access to the component without a grant on it. */
export interface AccessWithoutGrant extends AccessHolder {
  /** Its user permissions that can, by their names in the Metadata API, in the order of `WITHOUT_A_GRANT`. */
  readonly userPermissions: readonly string[];
  /** For a field: what its grant of the object of the field gives that can, such as `view-all-fields`. */
  readonly ofObject: readonly string[];
  /** The groups that hold the permission set, with what each takes away of these. Empty for a profile. */
  readonly groups: readonly AccessThroughGroup[];
}

/** A read or a write of the component in Apex. */
export interface AccessCode {
  /** The member, or the trigger, the reference is of. */
  readonly from: ComponentKey;
  readonly name: string | null;
  /** The class the member is of, also an inner class, or `null` for a trigger. */
  readonly class: ComponentKey | null;
  /** The keyword of sharing of that class: `with`, `without`, `inherited` or `none`. `null` where it has none. */
  readonly sharing: string | null;
  /** The version of the API the file of the class or the trigger is saved at. */
  readonly apiVersion: string | null;
  readonly test: boolean;
  readonly kind: 'reads' | 'writes';
  /** How the code names it: `soql`, `dml`, `field`, `text` and the others of the resolver of Apex. */
  readonly via: string | null;
  /** What a DML statement does: `insert`, `update` and the others. */
  readonly op: string | null;
  readonly confidence: ConfidenceTier;
  /** How the statement runs where the code says so: `user`, `checked` or `system` (decision record 0130). */
  readonly runs: string | null;
  readonly how: string | null;
  /** Where the code says so. */
  readonly mark: { readonly file: string; readonly line: number; readonly column: number } | null;
  readonly file: string | null;
  readonly line: number | null;
  readonly column: number | null;
}

/** What gives access to a component, and the code that reads or writes it. */
export interface AccessFound {
  readonly grants: readonly AccessGrant[];
  readonly muted: readonly AccessMuted[];
  /** The user permissions and object permissions that are looked for, or empty for a component of another type. */
  readonly withoutGrantLookedFor: { readonly user: readonly string[]; readonly ofObject: readonly string[] };
  readonly withoutGrant: readonly AccessWithoutGrant[];
  /** For an object or a field, else empty. */
  readonly code: readonly AccessCode[];
  /** The members and triggers of `code`, each once: what the warnings of the analysis can bear on. */
  readonly codeFrom: readonly ComponentKey[];
}

const typeOf = (key: string): string => key.slice(0, key.indexOf(':'));
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const textsOf = (value: JsonValue | undefined): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : [];
const holderOf = (component: GraphComponent | undefined, key: ComponentKey): AccessHolder => ({
  key,
  type: typeOf(key),
  name: component?.version?.name ?? null,
  file: component?.version?.path ?? null,
});
const byHolder = (a: AccessHolder, b: AccessHolder): number =>
  HOLDER_ORDER.indexOf(a.type) - HOLDER_ORDER.indexOf(b.type) || compareText(a.key, b.key);

/** The permission set groups of a snapshot, with the permission sets and the muting permission sets each holds. */
interface Groups {
  /** The groups that hold a permission set or a muting permission set, sorted by key. */
  readonly of: (set: ComponentKey) => readonly GraphComponent[];
  /** The muting permission sets a group holds. */
  readonly muting: (group: ComponentKey) => readonly ComponentKey[];
  /** The name of a muting permission set, as the source spells it. */
  readonly nameOf: (key: ComponentKey) => string | null;
}

function groupsOf(graph: SnapshotGraph): Groups {
  const holding = new Map<ComponentKey, GraphComponent[]>();
  const muting = new Map<ComponentKey, ComponentKey[]>();
  for (const group of graph.ofType('PermissionSetGroup')) {
    for (const reference of graph.referencesFrom(group.id)) {
      const to = reference.to;
      if (reference.kind !== 'references' || reference.attrs?.['via'] !== 'group' || to === null) continue;
      if (typeOf(to) === 'MutingPermissionSet') muting.set(group.key, [...(muting.get(group.key) ?? []), to]);
      holding.set(to, [...(holding.get(to) ?? []), group]);
    }
  }
  const names = new Map<ComponentKey, string | null>();
  return {
    of: (set) => (holding.get(set) ?? []).slice().sort((a, b) => compareText(a.key, b.key)),
    muting: (group) => muting.get(group) ?? [],
    nameOf: (key) => {
      if (!names.has(key)) names.set(key, graph.find(key)?.version?.name ?? null);
      return names.get(key) ?? null;
    },
  };
}

/**
 * What a group gives of what a permission set holds, where `takenBy` says what each muting permission set of the
 * group takes away of it: the list of what it takes, or `null` where it takes the one access there is.
 */
function throughGroups(
  set: ComponentKey,
  gives: readonly string[] | null,
  groups: Groups,
  takenBy: (muting: ComponentKey) => readonly string[] | null | undefined,
): AccessThroughGroup[] {
  return groups.of(set).map((group) => {
    const taken = groups
      .muting(group.key)
      .map((muting) => ({ muting, takes: takenBy(muting) }))
      .filter(
        (one): one is { muting: ComponentKey; takes: readonly string[] | null } =>
          one.takes !== undefined && (one.takes === null || one.takes.some((what) => gives?.includes(what) ?? true)),
      );
    const all = taken.some((one) => one.takes === null);
    const away = gives === null ? [] : gives.filter((what) => all || taken.some((one) => one.takes?.includes(what)));
    return {
      group: group.key,
      name: group.version?.name ?? null,
      mutedBy: taken
        .map((one) => one.muting)
        .sort(compareText)
        .map((key) => ({ key, name: groups.nameOf(key) })),
      takesAway: away,
      nothingLeft: gives === null ? taken.length > 0 : away.length === gives.length && gives.length > 0,
    };
  });
}

/** The access a grant lists, or `null` for one of the one access there is. */
const accessOf = (reference: GraphReference): string[] | null => {
  const access = reference.attrs?.['access'];
  return Array.isArray(access) ? textsOf(access) : null;
};

/** The class a member of Apex is of: the nearest class around it, or itself. `undefined` for a trigger. */
function classOf(graph: SnapshotGraph, key: ComponentKey, seen: Map<ComponentKey, GraphComponent | undefined>) {
  const find = (one: ComponentKey): GraphComponent | undefined => {
    if (!seen.has(one)) seen.set(one, graph.find(one));
    return seen.get(one);
  };
  for (let at: ComponentKey | undefined = key; at !== undefined; at = parentKey(at)) {
    const component = find(at);
    if (component?.version?.attrs?.['kind'] === 'class') return component;
    if (!at.includes('#')) return undefined;
  }
  return undefined;
}

/** The top-level class or trigger of a key of Apex, which the file and its version of the API are of. */
const topOf = (key: ComponentKey): ComponentKey =>
  (key.includes('#') ? key.slice(0, key.indexOf('#')) : key) as ComponentKey;

/**
 * What gives access to a component and the code that reads or writes it, from the references of a snapshot. The
 * component is of one of `GRANTED_TYPES`. `flow`: for a flow, what its file says of who runs it.
 */
export function findAccess(graph: SnapshotGraph, component: GraphComponent, flow: FlowRun | null): AccessFound {
  const type = typeOf(component.key);
  const references = graph.referencesTo(component.id);
  const groups = groupsOf(graph);
  const holders = new Map<ComponentKey, GraphComponent | undefined>();
  const holder = (key: ComponentKey): GraphComponent | undefined => {
    if (!holders.has(key)) holders.set(key, graph.find(key));
    return holders.get(key);
  };
  const place = (reference: GraphReference) => ({
    line: reference.location?.line ?? null,
    column: reference.location?.column ?? null,
  });

  const granting = references.filter((reference) => reference.kind === 'grants');
  // What each muting permission set takes away of the component.
  const mutedOf = new Map<ComponentKey, string[] | null>();
  for (const reference of granting) {
    if (typeOf(reference.from) === 'MutingPermissionSet') mutedOf.set(reference.from, accessOf(reference));
  }
  const grants: AccessGrant[] = granting
    .filter((reference) => typeOf(reference.from) === 'Profile' || typeOf(reference.from) === 'PermissionSet')
    .map((reference) => {
      const access = accessOf(reference);
      return {
        ...holderOf(holder(reference.from), reference.from),
        access,
        ...place(reference),
        groups:
          typeOf(reference.from) === 'PermissionSet'
            ? throughGroups(reference.from, access, groups, (muting) => mutedOf.get(muting))
            : [],
      };
    })
    .sort(byHolder);
  const muted: AccessMuted[] = granting
    .filter((reference) => typeOf(reference.from) === 'MutingPermissionSet')
    .map((reference) => ({
      ...holderOf(holder(reference.from), reference.from),
      access: accessOf(reference),
      ...place(reference),
      groups: groups.of(reference.from).map((group) => ({ key: group.key, name: group.version?.name ?? null })),
    }))
    .sort(byHolder);

  const lookedFor = (type === 'Flow' && !permissionLetsRun(flow) ? undefined : WITHOUT_A_GRANT.get(type)) ?? {
    user: [],
    ofObject: [],
  };
  const withoutGrant = withoutAGrant(graph, component, lookedFor, groups);
  const code = CODE_TYPES.has(type) ? codeOf(graph, references) : [];
  return {
    grants,
    muted,
    withoutGrantLookedFor: lookedFor,
    withoutGrant,
    code,
    codeFrom: [...new Set(code.map((one) => one.from))],
  };
}

/** The profiles and the permission sets with a permission that can give access without a grant on the component. */
function withoutAGrant(
  graph: SnapshotGraph,
  component: GraphComponent,
  lookedFor: { readonly user: readonly string[]; readonly ofObject: readonly string[] },
  groups: Groups,
): AccessWithoutGrant[] {
  if (lookedFor.user.length === 0 && lookedFor.ofObject.length === 0) return [];
  const found = new Map<ComponentKey, { holder: GraphComponent | undefined; user: string[]; ofObject: string[] }>();
  for (const type of ['Profile', 'PermissionSet']) {
    for (const holder of graph.ofType(type)) {
      const held = new Set(textsOf(holder.version?.attrs?.['userPermissions']));
      const user = lookedFor.user.filter((name) => held.has(name));
      if (user.length > 0) found.set(holder.key, { holder, user, ofObject: [] });
    }
  }
  // What a grant of the object of a field gives to every field of it, such as "View All Fields".
  const objectKey = lookedFor.ofObject.length === 0 ? undefined : parentKey(component.key);
  const object = objectKey === undefined ? undefined : graph.find(objectKey);
  const mutedOfObject = new Map<ComponentKey, string[]>();
  for (const reference of object === undefined ? [] : graph.referencesTo(object.id)) {
    if (reference.kind !== 'grants') continue;
    const gives = (accessOf(reference) ?? []).filter((what) => lookedFor.ofObject.includes(what));
    if (gives.length === 0) continue;
    const from = typeOf(reference.from);
    if (from === 'MutingPermissionSet') mutedOfObject.set(reference.from, gives);
    else if (from === 'Profile' || from === 'PermissionSet') {
      const before = found.get(reference.from);
      found.set(reference.from, {
        holder: before?.holder ?? graph.find(reference.from),
        user: before?.user ?? [],
        ofObject: gives,
      });
    }
  }
  const mutedUser = (muting: ComponentKey): string[] =>
    textsOf(graph.find(muting)?.version?.attrs?.['mutedUserPermissions']);
  return [...found.entries()]
    .map(([key, one]) => {
      const gives = [...one.user, ...one.ofObject];
      return {
        ...holderOf(one.holder, key),
        userPermissions: one.user,
        ofObject: one.ofObject,
        groups:
          typeOf(key) === 'PermissionSet'
            ? throughGroups(key, gives, groups, (muting) => {
                const takes = [...mutedUser(muting), ...(mutedOfObject.get(muting) ?? [])];
                return takes.length === 0 ? undefined : takes;
              })
            : [],
      };
    })
    .sort(byHolder);
}

/** The place `attrs.mark` of a reference holds, in the file of the reference where it names none. */
function markOf(mark: JsonValue | undefined, file: string | null): AccessCode['mark'] {
  if (typeof mark !== 'object' || mark === null || Array.isArray(mark)) return null;
  const at = mark as Readonly<Record<string, JsonValue>>;
  const { line, column } = at;
  if (typeof line !== 'number' || typeof column !== 'number') return null;
  return { file: typeof at['file'] === 'string' ? at['file'] : (file ?? ''), line, column };
}

/** The reads and writes of a component in Apex, by member and place. */
function codeOf(graph: SnapshotGraph, references: readonly GraphReference[]): AccessCode[] {
  const seen = new Map<ComponentKey, GraphComponent | undefined>();
  const find = (key: ComponentKey): GraphComponent | undefined => {
    if (!seen.has(key)) seen.set(key, graph.find(key));
    return seen.get(key);
  };
  return references
    .filter(
      (reference): reference is GraphReference & { kind: 'reads' | 'writes' } =>
        (reference.kind === 'reads' || reference.kind === 'writes') &&
        (APEX_TYPES as readonly string[]).includes(typeOf(reference.from)),
    )
    .map((reference) => {
      const member = find(reference.from);
      const cls = classOf(graph, reference.from, seen);
      const sharing = cls?.version?.attrs?.['sharing'];
      const apiVersion = find(topOf(reference.from))?.version?.attrs?.['apiVersion'];
      const attrs = reference.attrs ?? {};
      const { via, op, runs, how, mark } = attrs;
      const file = reference.location?.file ?? null;
      return {
        from: reference.from,
        name: member?.version?.name ?? null,
        class: cls?.key ?? null,
        sharing: typeof sharing === 'string' ? sharing : null,
        apiVersion: typeof apiVersion === 'string' ? apiVersion : null,
        test: member === undefined ? false : impactComponent(member).test,
        kind: reference.kind,
        via: typeof via === 'string' ? via : null,
        op: typeof op === 'string' ? op : null,
        confidence: reference.confidence,
        runs: typeof runs === 'string' ? runs : null,
        how: typeof how === 'string' ? how : null,
        mark: markOf(mark, file),
        file,
        line: reference.location?.line ?? null,
        column: reference.location?.column ?? null,
      };
    });
}
