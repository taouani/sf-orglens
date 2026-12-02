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
 * a file gives none, the guide mostly does not say, so the value of a line is the one the test org writes: the step
 * "read" of the workflow "Live org" compares the files of the fixture project that the org hands back with the
 * repository, and says of each element that differs whether a line of this table explains it, without its value.
 *
 * A type and an element are named as the Metadata API names them. The element is a path of names below the element
 * of the component: `trackTrending` is a child of the element `CustomField`, and `actionOverrides` one of
 * `CustomObject`. A name `**` stands for any number of elements. A component that stands inside the file of
 * another, such as a field inside the file of its object in the form of the Metadata API, has the element of its
 * own type: `PARTS` says which.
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
  | { readonly everyValue: true };

/** A line of the table. */
export interface DefaultLine {
  /** The metadata type of the component. */
  readonly type: string;
  /** The element, by the names of the elements below the element of the component, joined by `/`. */
  readonly element: string;
  readonly value: DefaultValue;
}

/** A list whose order Salesforce does not keep, so that it is compared as a set. */
export interface SetLine {
  readonly type: string;
  readonly element: string;
  /** The child element whose text names an entry, where it is not `fullName` or `name`. */
  readonly key?: string;
}

const FALSE = { text: 'false' } as const;
const TRUE = { text: 'true' } as const;

const FIELD = 'CustomField';
const OBJECT = 'CustomObject';
const APPLICATION = 'CustomApplication';

/** The lines of the table, by type. */
export const DEFAULTS: readonly DefaultLine[] = [
  {
    type: OBJECT,
    element: 'actionOverrides',
    value: { with: { type: 'Default' }, only: ['actionName', 'formFactor', 'type'] },
  },
  { type: OBJECT, element: 'allowInChatterGroups', value: FALSE },
  { type: OBJECT, element: 'compactLayoutAssignment', value: { text: 'SYSTEM' } },
  { type: OBJECT, element: 'enableActivities', value: FALSE },
  { type: OBJECT, element: 'enableBulkApi', value: TRUE },
  { type: OBJECT, element: 'enableFeeds', value: FALSE },
  { type: OBJECT, element: 'enableHistory', value: FALSE },
  { type: OBJECT, element: 'enableLicensing', value: FALSE },
  { type: OBJECT, element: 'enableReports', value: FALSE },
  { type: OBJECT, element: 'enableSearch', value: FALSE },
  { type: OBJECT, element: 'enableSharing', value: TRUE },
  { type: OBJECT, element: 'enableStreamingApi', value: TRUE },
  {
    type: OBJECT,
    element: 'externalSharingModel',
    value: { after: 'sharingModel', texts: { ControlledByParent: 'ControlledByParent' }, otherwise: 'Private' },
  },
  { type: OBJECT, element: 'searchLayouts', value: { empty: true } },
  { type: OBJECT, element: 'visibility', value: { text: 'Public' } },
  { type: FIELD, element: 'externalId', value: FALSE },
  { type: FIELD, element: 'isFilteringDisabled', value: FALSE },
  { type: FIELD, element: 'isNameField', value: FALSE },
  { type: FIELD, element: 'isSortingDisabled', value: FALSE },
  { type: FIELD, element: 'required', value: FALSE },
  { type: FIELD, element: 'restrictedAdminField', value: FALSE },
  { type: FIELD, element: 'trackFeedHistory', value: FALSE },
  { type: FIELD, element: 'trackHistory', value: FALSE },
  { type: FIELD, element: 'trackTrending', value: FALSE },
  { type: FIELD, element: 'unique', value: FALSE },
  { type: APPLICATION, element: 'isNavAutoTempTabsDisabled', value: FALSE },
  { type: APPLICATION, element: 'isNavPersonalizationDisabled', value: FALSE },
  { type: APPLICATION, element: 'isNavTabPersistenceDisabled', value: FALSE },
  { type: APPLICATION, element: 'isOmniPinnedViewEnabled', value: FALSE },
  {
    type: 'CustomMetadata',
    element: 'values',
    value: { with: { value: null }, only: ['field', 'value'] },
  },
  { type: 'Flow', element: 'areMetricsLoggedToDataCloud', value: FALSE },
  { type: 'Flow', element: 'actionCalls/nameSegment', value: { sameAs: 'actionName' } },
  { type: 'Flow', element: '**/filterLogic', value: { text: 'and' } },
  { type: 'Flow', element: '**/styleProperties/verticalAlignment/stringValue', value: { text: 'top' } },
  { type: 'Flow', element: '**/styleProperties/width/stringValue', value: { text: '12' } },
  { type: 'RecordType', element: 'picklistValues', value: { everyValue: true } },
];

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

/** The lists whose order Salesforce does not keep. */
export const SETS: readonly SetLine[] = [
  ...['MutingPermissionSet', 'PermissionSet', 'Profile'].flatMap((type) =>
    Object.entries(PERMISSION_LISTS).map(([element, key]) =>
      key === undefined ? { type, element } : { type, element, key },
    ),
  ),
  { type: 'PermissionSetGroup', element: 'mutingPermissionSets' },
  { type: 'PermissionSetGroup', element: 'permissionSets' },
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

/** The line that says a list is a set, if there is one. */
export function setFor(type: string, path: readonly string[]): SetLine | undefined {
  return SETS.find((line) => line.type === type && pathMatches(line.element, path));
}
