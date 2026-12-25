/**
 * What is inside a profile, a permission set, a muting permission set and a permission set group (decision record
 * 0243): what each gives access to, entry by entry as its file says it, and the sets a group holds.
 *
 * It shows what the file says, and judges nothing: an entry that gives nothing is an entry, and what a muting permission
 * set names is what it takes away. Who is given access to a component is the question of `orglens access`.
 */
import { flag, group, text, texts, type SectionTable, type ViewTable } from './view-table.ts';

const section = (named: string, attributes: SectionTable['attributes']): ((name: string) => SectionTable) => {
  return (name) => ({ path: [name], named, attributes });
};
const enabled = (named: string): ((name: string) => SectionTable) => section(named, { enabled: flag });

/**
 * The lists of the four types, in the order an answer has them: the element of an entry that names it, and the
 * attributes every entry has, as a permission set has them. A test holds them against the Salesforce library.
 */
const LISTS: Readonly<Record<string, (name: string) => SectionTable>> = {
  objectPermissions: section('object', {
    allowRead: flag,
    allowCreate: flag,
    allowEdit: flag,
    allowDelete: flag,
    viewAllRecords: flag,
    modifyAllRecords: flag,
    viewAllFields: flag,
  }),
  fieldPermissions: section('field', { readable: flag, editable: flag }),
  recordTypeVisibilities: section('recordType', { visible: flag }),
  layoutAssignments: section('layout', { recordType: text }),
  applicationVisibilities: section('application', { visible: flag }),
  tabVisibilities: section('tab', { visibility: text }),
  tabSettings: section('tab', { visibility: text }),
  classAccesses: enabled('apexClass'),
  pageAccesses: enabled('apexPage'),
  flowAccesses: enabled('flow'),
  customPermissions: enabled('name'),
  customMetadataTypeAccesses: enabled('name'),
  customSettingAccesses: enabled('name'),
  externalDataSourceAccesses: enabled('externalDataSource'),
  externalCredentialPrincipalAccesses: enabled('externalCredentialPrincipal'),
  emailRoutingAddressAccesses: enabled('name'),
  agentAccesses: enabled('agentName'),
  servicePresenceStatusAccesses: enabled('servicePresenceStatus'),
  genComputingSummaryDefAccesses: enabled('configName'),
  categoryGroupVisibilities: section('dataCategoryGroup', { visibility: text, dataCategories: texts }),
  profileActionOverrides: section('actionName', {
    pageOrSobjectType: text,
    recordType: text,
    formFactor: text,
    type: text,
    content: text,
  }),
  loginFlows: section('friendlyName', {
    flowType: text,
    uiLoginFlowType: text,
    flow: text,
    vfFlowPage: text,
    vfFlowPageTitle: text,
    useLightningRuntime: flag,
  }),
  loginIpRanges: section('startAddress', { endAddress: text, description: text }),
  userPermissions: enabled('name'),
};

/** The lists a profile has and a permission set has not, and the other way round. */
const OF_PROFILE: ReadonlySet<string> = new Set([
  'categoryGroupVisibilities',
  'layoutAssignments',
  'loginFlows',
  'loginIpRanges',
  'profileActionOverrides',
  'tabVisibilities',
]);
const OF_PERMISSION_SET: ReadonlySet<string> = new Set([
  'emailRoutingAddressAccesses',
  'externalCredentialPrincipalAccesses',
  'tabSettings',
]);

/** What an entry of a profile says that the same entry of a permission set cannot: which one a user starts with. */
const OF_A_PROFILE: Readonly<Record<string, (name: string) => SectionTable>> = {
  recordTypeVisibilities: section('recordType', { visible: flag, default: flag, personAccountDefault: flag }),
  applicationVisibilities: section('application', { visible: flag, default: flag }),
};

const sectionsWithout = (
  left: ReadonlySet<string>,
  own: Readonly<Record<string, (name: string) => SectionTable>> = {},
): ViewTable['sections'] =>
  Object.fromEntries(
    Object.entries(LISTS)
      .filter(([name]) => !left.has(name))
      .map(([name, of]) => [name, (own[name] ?? of)(name)]),
  );

/** A table whose lists are its sections, and the lists `inside` their entries. */
const tableOf = (
  attributes: ViewTable['attributes'],
  sections: ViewTable['sections'],
  ...inside: readonly string[]
): ViewTable => ({ attributes, sections, lists: new Set([...Object.keys(sections), ...inside]) });

const PERMISSION_SET = tableOf(
  { label: text, description: text, license: text, hasActivationRequired: flag },
  sectionsWithout(OF_PROFILE),
);

/** The types with a view here. */
export const ACCESS_VIEWS: Readonly<Record<string, ViewTable>> = {
  Profile: tableOf(
    { description: text, userLicense: text, custom: flag, loginHours: group(new Set()) },
    sectionsWithout(OF_PERMISSION_SET, OF_A_PROFILE),
    'dataCategories',
  ),
  PermissionSet: PERMISSION_SET,
  MutingPermissionSet: PERMISSION_SET,
  PermissionSetGroup: {
    attributes: {
      label: text,
      description: text,
      status: text,
      hasActivationRequired: flag,
      permissionSets: texts,
      mutingPermissionSets: texts,
    },
    sections: {},
    lists: new Set(['mutingPermissionSets', 'permissionSets']),
  },
};
