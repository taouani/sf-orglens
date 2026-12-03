/**
 * What a profile, a permission set, a muting permission set and a permission set group say (decision records 0105
 * and 0125).
 *
 * A profile and a permission set `grants` each component an entry of theirs gives access to: an object with its
 * actions, a field with read and edit, a record type, an application and a tab with how they are shown, and a class,
 * a page, a custom permission, a flow, a custom metadata type and a custom setting, which give the one access there
 * is. An entry that gives nothing, such as a field that is neither read nor edited or a tab that is hidden, is no
 * reference: an org writes such entries into a profile for every component of a retrieve. A muting permission set is
 * written as a permission set is, and `grants` what it takes away from the permission sets of its group, with
 * `muted`. A permission set group refers to each permission set and muting permission set it holds.
 *
 * The user permissions that an entry turns on, such as `ViewAllData`, name no component: they are the attribute
 * `userPermissions` of the profile or the permission set, in the order of the file, and `mutedUserPermissions` of a
 * muting permission set. A profile names a page layout for the records of an object or of a record type, which is read
 * as its name alone where it is built as the name of a layout, the page or component that overrides an action for its
 * users, as an object does, and the flow or the Visualforce page of a login flow. A standard tab, such as `standard-Account`, is no component of the Metadata
 * API and gives nothing. The other entries, such as the hours and the addresses a user can log in from, the data
 * categories, the external data sources, the principals of an external credential, the agents and the statuses of
 * presence, are not read.
 */
import type { JsonValue } from '../core/errors.ts';
import { Reader, readActionOverride, type ElementReading } from './objects.ts';
import type { RawReference } from './raw-references.ts';
import { textOf, valueOf, type NameAt } from './values.ts';
import { childOf, childrenOf, type XmlDocument, type XmlElement } from './xml.ts';

/**
 * What a grant can give, in the order the answers list it. Of an object its actions, of a field read and edit, of
 * a tab, an application and a record type how it is shown.
 */
export const ACCESS = [
  'create',
  'read',
  'edit',
  'delete',
  'view-all',
  'modify-all',
  'view-all-fields',
  'visible',
  'available',
  'default',
  'default-on',
  'default-off',
] as const;
type Access = (typeof ACCESS)[number];

/** The flags of an entry of an object, each with what it gives. */
const OF_AN_OBJECT: readonly (readonly [string, Access])[] = [
  ['allowCreate', 'create'],
  ['allowRead', 'read'],
  ['allowEdit', 'edit'],
  ['allowDelete', 'delete'],
  ['viewAllRecords', 'view-all'],
  ['modifyAllRecords', 'modify-all'],
  ['viewAllFields', 'view-all-fields'],
];
const OF_A_FIELD: readonly (readonly [string, Access])[] = [
  ['readable', 'read'],
  ['editable', 'edit'],
];
const SHOWN: readonly (readonly [string, Access])[] = [
  ['visible', 'visible'],
  ['default', 'default'],
];

/** How a tab is shown, as a profile (`tabVisibilities`) and a permission set (`tabSettings`) write it. */
const TAB_SHOWN: ReadonlyMap<string, Access> = new Map([
  ['DefaultOn', 'default-on'],
  ['DefaultOff', 'default-off'],
  ['Visible', 'visible'],
  ['Available', 'available'],
]);

/**
 * The entries that give the one access there is, when `enabled` is true, each with the element that names the
 * component and its type. A custom metadata type and a custom setting are objects.
 */
const ENABLED: ReadonlyMap<string, { readonly local: string; readonly type: string }> = new Map([
  ['classAccesses', { local: 'apexClass', type: 'ApexClass' }],
  ['pageAccesses', { local: 'apexPage', type: 'ApexPage' }],
  ['customPermissions', { local: 'name', type: 'CustomPermission' }],
  ['flowAccesses', { local: 'flow', type: 'Flow' }],
  ['customMetadataTypeAccesses', { local: 'name', type: 'CustomObject' }],
  ['customSettingAccesses', { local: 'name', type: 'CustomObject' }],
]);

/** What an entry of the login flows of a profile names, each with its type. */
const LOGIN_FLOW: readonly (readonly [string, string])[] = [
  ['flow', 'Flow'],
  ['vfFlowPage', 'ApexPage'],
];

const isTrue = (entry: XmlElement, local: string): boolean => textOf(childOf(entry, local)) === 'true';

/**
 * Whether a text can be the name of a page layout: the name of its object before a hyphen, and a name of its own in
 * which the Metadata API writes a character such as a bracket as `%` and two hexadecimal digits (`Case-Case %28Support%29
 * Layout`). A token of a build tool, such as `%%%NAMESPACE%%%`, is neither (decision record 0127).
 */
const isLayoutName = (text: string): boolean => {
  const hyphen = text.indexOf('-');
  return hyphen > 0 && LAYOUT_OBJECT.test(text.slice(0, hyphen)) && !/%(?![0-9A-Fa-f]{2})/.test(text);
};
const LAYOUT_OBJECT = /^[A-Za-z][A-Za-z0-9_]*$/;

/** What the flags of an entry give, in the order of `ACCESS`. */
const accessOf = (entry: XmlElement, flags: readonly (readonly [string, Access])[]): Access[] =>
  flags
    .filter(([local]) => isTrue(entry, local))
    .map(([, access]) => access)
    .sort((a, b) => ACCESS.indexOf(a) - ACCESS.indexOf(b));

/**
 * What the element of a profile, a permission set or a muting permission set says. `muted`: it is a muting
 * permission set.
 */
export function readPermissions(document: XmlDocument, element: XmlElement, muted: boolean): ElementReading {
  const reader = new Reader(document);
  /** A grant that gives `access`, with the list where it can say more than the one access there is. */
  const grant = (access: readonly Access[] | null): Pick<RawReference, 'via' | 'access' | 'muted'> => ({
    via: 'permission',
    ...(access === null ? {} : { access }),
    ...(muted ? { muted: true } : {}),
  });

  /** An entry that gives the one access there is, when `enabled` is true: a class, a page, an object. */
  const enabled = (entry: XmlElement, local: string, type: string): void => {
    if (!isTrue(entry, 'enabled')) return;
    if (type === 'CustomObject') {
      reader.name(childOf(entry, local), (at) => ({ form: 'object', at, kind: 'grants', ...grant(null) }));
    } else
      reader.name(childOf(entry, local), (at) => ({ form: 'component', type, at, kind: 'grants', ...grant(null) }));
  };
  /** An entry that names a component with its object, as `Invoice__c.Amount__c`: the reference is at the second. */
  const ofObject = (named: XmlElement | null): readonly [NameAt, NameAt] | null => {
    const [object, name, ...more] = reader.namesIn(named) ?? [];
    if (object !== undefined && name !== undefined && more.length === 0) return [object, name];
    reader.refuse(named);
    return null;
  };

  // In the order of the file, so that the references keep it.
  for (const entry of element.children) {
    const local = entry.local;
    const one = ENABLED.get(local);
    if (one !== undefined) enabled(entry, one.local, one.type);
    else if (local === 'objectPermissions') {
      const access = accessOf(entry, OF_AN_OBJECT);
      if (access.length === 0) continue;
      reader.name(childOf(entry, 'object'), (at) => ({ form: 'object', at, kind: 'grants', ...grant(access) }));
    } else if (local === 'fieldPermissions') {
      const access = accessOf(entry, OF_A_FIELD);
      const named = access.length === 0 ? null : ofObject(childOf(entry, 'field'));
      if (named === null) continue;
      const [object, field] = named;
      reader.references.push({ form: 'path', start: object.name, names: [field], kind: 'grants', ...grant(access) });
    } else if (local === 'recordTypeVisibilities') {
      const access = accessOf(entry, SHOWN);
      const named = access.includes('visible') ? ofObject(childOf(entry, 'recordType')) : null;
      if (named === null) continue;
      const [object, recordType] = named;
      reader.references.push({
        form: 'component',
        type: 'RecordType',
        at: recordType,
        fullName: `${object.name}.${recordType.name}`,
        kind: 'grants',
        ...grant(access),
      });
    } else if (local === 'applicationVisibilities') {
      const access = accessOf(entry, SHOWN);
      if (!access.includes('visible')) continue;
      reader.name(childOf(entry, 'application'), (at) => ({
        form: 'component',
        type: 'CustomApplication',
        at,
        kind: 'grants',
        ...grant(access),
      }));
    } else if (local === 'tabVisibilities' || local === 'tabSettings') {
      const shown = TAB_SHOWN.get(textOf(childOf(entry, 'visibility')) ?? '');
      const tab = childOf(entry, 'tab');
      if (shown === undefined || textOf(tab)?.startsWith('standard-') !== false) continue;
      reader.name(tab, (at) => ({ form: 'component', type: 'CustomTab', at, kind: 'grants', ...grant([shown]) }));
    } else if (local === 'layoutAssignments') {
      const layout = childOf(entry, 'layout');
      if (isLayoutName(textOf(layout) ?? '')) {
        reader.wholeName(layout, (at) => ({ form: 'component', type: 'Layout', at, via: 'layout' }));
      } else reader.refuse(layout);
    } else if (local === 'profileActionOverrides') readActionOverride(reader, entry);
    else if (local === 'loginFlows') {
      // The flow or the Visualforce page a user of the profile goes through when logging in.
      for (const [named, type] of LOGIN_FLOW)
        reader.name(childOf(entry, named), (at) => ({ form: 'component', type, at, via: 'login-flow' }));
    }
  }

  const userPermissions: JsonValue[] = childrenOf(element, 'userPermissions')
    .filter((entry) => isTrue(entry, 'enabled'))
    .flatMap((entry) => {
      const name = valueOf(childOf(entry, 'name'))?.value;
      return name === undefined ? [] : [name];
    });
  // A muting permission set takes them away, so they are kept under another name.
  return {
    attrs:
      userPermissions.length === 0 ? {} : { [muted ? 'mutedUserPermissions' : 'userPermissions']: userPermissions },
    facts: null,
    references: reader.references,
    unread: reader.unread,
    formulas: reader.formulas,
  };
}

/** What a permission set group holds, by the element that names it. */
const GROUP_HOLDS: ReadonlyMap<string, string> = new Map([
  ['permissionSets', 'PermissionSet'],
  ['mutingPermissionSets', 'MutingPermissionSet'],
]);

/** What the element of a permission set group says: the permission sets and muting permission sets it holds. */
export function readGroup(document: XmlDocument, element: XmlElement): ElementReading {
  const reader = new Reader(document);
  // In the order of the file, as the entries of a permission set.
  for (const held of element.children) {
    const type = GROUP_HOLDS.get(held.local);
    if (type !== undefined) reader.name(held, (at) => ({ form: 'component', type, at, via: 'group' }));
  }
  return { attrs: {}, facts: null, references: reader.references, unread: reader.unread, formulas: reader.formulas };
}
