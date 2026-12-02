/**
 * The table of what Salesforce writes into a file of metadata where the file gives nothing (decision records 0103
 * and 0113).
 *
 * An org writes back more than it was given. A field comes back with `trackTrending`, an object with thirty
 * `actionOverrides` that override nothing, a record of custom metadata with a `values` element for each field it
 * leaves out. Each line of the table names one such element of one type of component, and the value Salesforce
 * writes. Where a file holds that value, or holds no such element, the two mean the same.
 *
 * The page of its type in the Metadata API Developer Guide documents each element. Which value Salesforce writes where
 * a file gives none, the guide mostly does not say. So each line says where the test org showed that it writes the
 * element (`source`): a note of the runs of the workflow "Live org", which names the element and never its value. The
 * value is the reading of the author until a run shows it (`confirmedBy`): the step "read" of the workflow compares the
 * files of the fixture project that the org hands back with the repository, and says of each element that differs
 * whether a line of this table explains it, without its value.
 *
 * A type and an element are named as the Metadata API names them. The element is a path of names below the element
 * of the component: `trackTrending` is a child of the element `CustomField`, and `actionOverrides` one of
 * `CustomObject`. A name `**` stands for any number of elements. A component that stands inside the file of
 * another, such as a field inside the file of its object in the form of the Metadata API, has the element of its
 * own type: `PARTS` says which.
 *
 * Some elements Salesforce works out itself, whatever a file gives: the place of an element of a flow that is laid out
 * automatically, and the precision of a field with a formula. Their lines explain any text where the component is so
 * (`anyWhere`). An entry of a list of permissions that gives nothing means the same as no entry (`nothing`). Three more
 * tables say how other elements are read (decision record 0117): `OUTSIDE`, the lists of permissions whose entries
 * name components, `FORMULAS`, the elements that hold a formula, and `SETS`, the lists whose order Salesforce does not
 * keep.
 */

/** What Salesforce writes where a file gives nothing. */
export type DefaultValue =
  /** An element with this text, and no attribute. */
  | { readonly text: string }
  /** An element with nothing in it. */
  | { readonly empty: true }
  /** An element with the text of the element `sameAs` beside it, such as the name of an action written twice. */
  | { readonly sameAs: string }
  /**
   * An element whose text follows that of the element `after` beside it: the text `texts` gives for it, else
   * `otherwise`.
   */
  | { readonly after: string; readonly texts: Readonly<Record<string, string>>; readonly otherwise: string }
  /**
   * An entry of a list in which the elements `with` hold these texts, or say that they have no value where the text
   * is `null` (`xsi:nil="true"`), and that holds no element but those of `only`.
   */
  | { readonly with: Readonly<Record<string, string | null>>; readonly only: readonly string[] }
  /**
   * An entry of `picklistValues` of a record type that makes every value of its picklist available, and none of
   * them the default: what a record type says of a picklist it does not name. The values of the picklist are those
   * the same side defines for the field.
   */
  | { readonly everyValue: true }
  /**
   * An entry of a list of permissions that gives nothing: each element in it but `key`, which names what it is about,
   * is `false`, and each stands once. A profile retrieved with a component holds such an entry for it where it gives
   * no access to it.
   */
  | { readonly nothing: true; readonly key: string }
  /**
   * Any text, where the component is a flow laid out automatically (`autoLayout`) or a field with a formula
   * (`formula`): Salesforce works the element out itself, whatever a file gives. A difference of it is explained where
   * both sides are so.
   */
  | { readonly anyWhere: 'autoLayout' | 'formula' }
  /**
   * An entry of a list of permissions that names a component of the type `names` by its element `key`, where the side
   * without the entry does not define that component: a line of `OUTSIDE`, which the comparison of the list checks.
   */
  | { readonly names: string; readonly key: string };

/** A line of the table. */
export interface DefaultLine {
  /** The metadata type of the component. */
  readonly type: string;
  /** The element, by the names of the elements below the element of the component, joined by `/`. */
  readonly element: string;
  readonly value: DefaultValue;
  /**
   * The note of the runs of "Live org" that names the element as one the test org writes into a file of the fixture
   * project that does not have it, with the number of its section: `docs/research/phase-0/real-org.md#3`.
   */
  readonly source: string;
  /**
   * The run of "Live org" whose step "read" showed the value: every difference it counted in the element, this line
   * explained. `null` while no run has: the value is then the reading of the author.
   */
  readonly confirmedBy: number | null;
}

/**
 * What a line explains (decision record 0117): what Salesforce writes where a file gives nothing (`default`), any value
 * of what Salesforce works out itself (`anyValue`), an entry of permissions that gives nothing (`nothing`), or an entry
 * of permissions of an org for a component the other side does not define (`outside`).
 */
export function kindOfLine(line: DefaultLine): 'default' | 'anyValue' | 'nothing' | 'outside' {
  const { value } = line;
  if ('anyWhere' in value) return 'anyValue';
  if ('nothing' in value) return 'nothing';
  if ('names' in value) return 'outside';
  return 'default';
}

/** A line of `OUTSIDE`: a list of permissions, the type of the components its entries name and the element that does. */
export type OutsideLine = DefaultLine & { readonly value: { readonly names: string; readonly key: string } };

/** A list whose order Salesforce does not keep, so that it is compared as a set. */
export interface SetLine {
  readonly type: string;
  readonly element: string;
  /** The child element whose text names an entry, where it is not `fullName` or `name`. */
  readonly key?: string;
}

const FALSE = { text: 'false' } as const;
const TRUE = { text: 'true' } as const;

/** The notes that name the elements, by the section that does. */
const PHASE_0 = 'docs/research/phase-0/real-org.md#3';
const PHASE_1 = 'docs/research/phase-1/real-org.md#3';
const PHASE_2 = 'docs/research/phase-2/real-org.md#2';
const PHASE_3 = 'docs/research/phase-3/real-org.md#2';
const PHASE_4 = 'docs/research/phase-4/real-org.md#2';
const PHASE_4_ACCESS = 'docs/research/phase-4/real-org.md#3';
const RUN_40 = 'docs/research/phase-4/real-org.md#8';

const FIELD = 'CustomField';
const OBJECT = 'CustomObject';
const APPLICATION = 'CustomApplication';

/**
 * The lists of permissions of a profile, a permission set and a muting permission set, each with the element that
 * names an entry. Salesforce writes the entries sorted by that name, whatever order the file it was given has.
 */
const PERMISSION_LISTS: Readonly<Record<string, string | undefined>> = {
  applicationVisibilities: 'application',
  classAccesses: 'apexClass',
  customMetadataTypeAccesses: 'name',
  customPermissions: 'name',
  customSettingAccesses: 'name',
  externalDataSourceAccesses: 'externalDataSource',
  fieldPermissions: 'field',
  flowAccesses: 'flow',
  layoutAssignments: undefined,
  objectPermissions: 'object',
  pageAccesses: 'apexPage',
  recordTypeVisibilities: 'recordType',
  tabSettings: 'tab',
  tabVisibilities: 'tab',
  userPermissions: 'name',
};

/**
 * The type of the component an entry of a list of permissions names, by the list. The user permissions name no
 * component.
 */
const PERMISSION_TARGETS: Readonly<Record<string, { readonly type: string; readonly key: string }>> = {
  applicationVisibilities: { type: APPLICATION, key: 'application' },
  classAccesses: { type: 'ApexClass', key: 'apexClass' },
  customMetadataTypeAccesses: { type: OBJECT, key: 'name' },
  customPermissions: { type: 'CustomPermission', key: 'name' },
  customSettingAccesses: { type: OBJECT, key: 'name' },
  externalDataSourceAccesses: { type: 'ExternalDataSource', key: 'externalDataSource' },
  fieldPermissions: { type: FIELD, key: 'field' },
  flowAccesses: { type: 'Flow', key: 'flow' },
  layoutAssignments: { type: 'Layout', key: 'layout' },
  objectPermissions: { type: OBJECT, key: 'object' },
  pageAccesses: { type: 'ApexPage', key: 'apexPage' },
  recordTypeVisibilities: { type: 'RecordType', key: 'recordType' },
  tabSettings: { type: 'CustomTab', key: 'tab' },
  tabVisibilities: { type: 'CustomTab', key: 'tab' },
};

const ACCESS_TYPES = ['MutingPermissionSet', 'PermissionSet', 'Profile'];

/**
 * The generated lines that a run showed alone, by type and element: every difference the run counted in the element,
 * that line explained, and no other line could (section 9 of the note of the runs of Phase 4). An entry of the
 * repository that the org left out is explained only by a line of an entry that gives nothing, since `OUTSIDE` holds an
 * entry of an org alone; a list without such a line is explained only by `OUTSIDE`. Where both lines hold an element,
 * the log does not say which one explained an entry, and they stay `null`.
 */
const NOTHING_CONFIRMED_BY: Readonly<Record<string, number>> = {
  'PermissionSet classAccesses': 41,
  'PermissionSet customPermissions': 41,
  'PermissionSet fieldPermissions': 41,
};
const OUTSIDE_CONFIRMED_BY: Readonly<Record<string, number>> = {
  'Profile layoutAssignments': 41,
  'Profile tabVisibilities': 41,
};

/**
 * The lines for the entries of permissions that give nothing: of every list of permissions whose entries hold only
 * flags beside their name. A visibility of a tab and the assignment of a layout hold more.
 */
function nothingLines(): DefaultLine[] {
  return ACCESS_TYPES.flatMap((type) =>
    Object.entries(PERMISSION_LISTS).flatMap(([element, key]) =>
      key === undefined || element === 'tabSettings' || element === 'tabVisibilities'
        ? []
        : [
            {
              type,
              element,
              value: { nothing: true, key } as const,
              source: PHASE_4_ACCESS,
              confirmedBy: NOTHING_CONFIRMED_BY[`${type} ${element}`] ?? null,
            },
          ],
    ),
  );
}

/** The lines of the table, by type. */
export const DEFAULTS: readonly DefaultLine[] = [
  {
    type: OBJECT,
    element: 'actionOverrides',
    value: { with: { type: 'Default' }, only: ['actionName', 'formFactor', 'type'] },
    source: PHASE_0,
    confirmedBy: 40,
  },
  { type: OBJECT, element: 'allowInChatterGroups', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'compactLayoutAssignment', value: { text: 'SYSTEM' }, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'enableActivities', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'enableBulkApi', value: TRUE, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'enableFeeds', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'enableHistory', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'enableLicensing', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'enableReports', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'enableSearch', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'enableSharing', value: TRUE, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'enableStreamingApi', value: TRUE, source: PHASE_0, confirmedBy: 40 },
  {
    type: OBJECT,
    element: 'externalSharingModel',
    value: { after: 'sharingModel', texts: { ControlledByParent: 'ControlledByParent' }, otherwise: 'Private' },
    source: PHASE_0,
    confirmedBy: 40,
  },
  { type: OBJECT, element: 'searchLayouts', value: { empty: true }, source: PHASE_0, confirmedBy: 40 },
  { type: OBJECT, element: 'visibility', value: { text: 'Public' }, source: PHASE_0, confirmedBy: 40 },
  { type: FIELD, element: 'externalId', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: FIELD, element: 'isFilteringDisabled', value: FALSE, source: PHASE_3, confirmedBy: 40 },
  { type: FIELD, element: 'isNameField', value: FALSE, source: PHASE_3, confirmedBy: 40 },
  { type: FIELD, element: 'isSortingDisabled', value: FALSE, source: PHASE_3, confirmedBy: 40 },
  { type: FIELD, element: 'required', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: FIELD, element: 'restrictedAdminField', value: FALSE, source: PHASE_1, confirmedBy: 40 },
  { type: FIELD, element: 'trackFeedHistory', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: FIELD, element: 'trackHistory', value: FALSE, source: PHASE_1, confirmedBy: 40 },
  { type: FIELD, element: 'trackTrending', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: FIELD, element: 'unique', value: FALSE, source: PHASE_0, confirmedBy: 40 },
  { type: APPLICATION, element: 'isNavAutoTempTabsDisabled', value: FALSE, source: PHASE_4, confirmedBy: 40 },
  { type: APPLICATION, element: 'isNavPersonalizationDisabled', value: FALSE, source: PHASE_4, confirmedBy: 40 },
  { type: APPLICATION, element: 'isNavTabPersistenceDisabled', value: FALSE, source: PHASE_4, confirmedBy: 40 },
  { type: APPLICATION, element: 'isOmniPinnedViewEnabled', value: FALSE, source: PHASE_4, confirmedBy: 40 },
  {
    type: 'CustomMetadata',
    element: 'values',
    value: { with: { value: null }, only: ['field', 'value'] },
    source: PHASE_2,
    confirmedBy: 40,
  },
  { type: 'Flow', element: 'areMetricsLoggedToDataCloud', value: FALSE, source: PHASE_2, confirmedBy: 40 },
  {
    type: 'Flow',
    element: 'actionCalls/nameSegment',
    value: { sameAs: 'actionName' },
    source: PHASE_2,
    confirmedBy: 40,
  },
  { type: 'Flow', element: '**/filterLogic', value: { text: 'and' }, source: PHASE_2, confirmedBy: 40 },
  {
    type: 'Flow',
    element: '**/styleProperties/verticalAlignment/stringValue',
    value: { text: 'top' },
    source: PHASE_2,
    confirmedBy: 40,
  },
  {
    type: 'Flow',
    element: '**/styleProperties/width/stringValue',
    value: { text: '12' },
    source: PHASE_2,
    confirmedBy: 40,
  },
  { type: 'RecordType', element: 'picklistValues', value: { everyValue: true }, source: PHASE_2, confirmedBy: 40 },
  { type: 'Flow', element: '**/locationX', value: { anyWhere: 'autoLayout' }, source: RUN_40, confirmedBy: 41 },
  { type: 'Flow', element: '**/locationY', value: { anyWhere: 'autoLayout' }, source: RUN_40, confirmedBy: 41 },
  { type: FIELD, element: 'precision', value: { anyWhere: 'formula' }, source: RUN_40, confirmedBy: 41 },
  { type: 'WorkflowFieldUpdate', element: 'reevaluateOnChange', value: FALSE, source: RUN_40, confirmedBy: 41 },
  ...nothingLines(),
];

/**
 * The lists of permissions whose entries name components. An entry that one side holds and the other does not, and
 * that names a component the other side does not define, says nothing that the comparison can hold against it: a side
 * writes an entry for each component it was read with, and the other was not read with that one (decision record
 * 0117). Such an entry is a difference these lines explain.
 */
export const OUTSIDE: readonly OutsideLine[] = ACCESS_TYPES.flatMap((type) =>
  Object.entries(PERMISSION_TARGETS).map(([element, target]) => ({
    type,
    element,
    value: { names: target.type, key: target.key },
    source: PHASE_4_ACCESS,
    confirmedBy: OUTSIDE_CONFIRMED_BY[`${type} ${element}`] ?? null,
  })),
);

/** The lists whose order Salesforce does not keep. */
export const SETS: readonly SetLine[] = [
  ...ACCESS_TYPES.flatMap((type) =>
    Object.entries(PERMISSION_LISTS).map(([element, key]) =>
      key === undefined ? { type, element } : { type, element, key },
    ),
  ),
  { type: 'PermissionSetGroup', element: 'mutingPermissionSets' },
  { type: 'PermissionSetGroup', element: 'permissionSets' },
  // An email alert sends its mail to each of its recipients, in no order.
  { type: 'WorkflowAlert', element: 'recipients' },
];

/**
 * The components that stand inside the file of a component of another type, in the form of the Metadata API: the
 * name of the element that holds each, by the type of the file. Those of an object are those the analysis reads
 * (`OBJECT_PARTS` of `extraction/analyse.ts`, which a test holds this against).
 */
export const PARTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  CustomLabels: { labels: 'CustomLabel' },
  CustomObject: {
    businessProcesses: 'BusinessProcess',
    compactLayouts: 'CompactLayout',
    fields: FIELD,
    fieldSets: 'FieldSet',
    indexes: 'Index',
    listViews: 'ListView',
    recordTypes: 'RecordType',
    sharingReasons: 'SharingReason',
    validationRules: 'ValidationRule',
    webLinks: 'WebLink',
  },
  Workflow: {
    alerts: 'WorkflowAlert',
    fieldUpdates: 'WorkflowFieldUpdate',
    outboundMessages: 'WorkflowOutboundMessage',
    rules: 'WorkflowRule',
    tasks: 'WorkflowTask',
  },
};

/** True if the path of names of an element below the element of its component is that of a line. */
export function pathMatches(pattern: string, path: readonly string[]): boolean {
  const parts = pattern.split('/');
  const match = (at: number, from: number): boolean => {
    if (at === parts.length) return from === path.length;
    if (parts[at] === '**') {
      for (let next = from; next <= path.length; next += 1) if (match(at + 1, next)) return true;
      return false;
    }
    return from < path.length && parts[at] === path[from] && match(at + 1, from + 1);
  };
  return match(0, 0);
}

/** The lines of the table for an element of a component of a type. */
export function linesFor(type: string, path: readonly string[]): DefaultLine[] {
  return DEFAULTS.filter((line) => line.type === type && pathMatches(line.element, path));
}

/** The line that says what the entries of a list of permissions name, if there is one. */
export function outsideFor(type: string, path: readonly string[]): OutsideLine | undefined {
  return OUTSIDE.find((line) => line.type === type && pathMatches(line.element, path));
}

/**
 * The elements whose text is a formula, by type: they are compared by their tokens (decision record 0117). A flow
 * writes a merge field where a field has a name (`flow`).
 */
export const FORMULAS: readonly {
  readonly type: string;
  readonly element: string;
  readonly writing: 'field' | 'flow';
}[] = [
  { type: FIELD, element: 'formula', writing: 'field' },
  { type: FIELD, element: 'defaultValue', writing: 'field' },
  { type: 'ValidationRule', element: 'errorConditionFormula', writing: 'field' },
  { type: 'WorkflowRule', element: 'formula', writing: 'field' },
  { type: 'WorkflowFieldUpdate', element: 'formula', writing: 'field' },
  { type: 'Flow', element: 'formulas/expression', writing: 'flow' },
];

/** How the text of an element is written where it is a formula, if it is one. */
export function formulaFor(type: string, path: readonly string[]): 'field' | 'flow' | undefined {
  return FORMULAS.find((line) => line.type === type && pathMatches(line.element, path))?.writing;
}

/** The line that says a list is a set, if there is one. */
export function setFor(type: string, path: readonly string[]): SetLine | undefined {
  return SETS.find((line) => line.type === type && pathMatches(line.element, path));
}
