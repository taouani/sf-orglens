/**
 * The tables of `orglens show` for the types whose facts stand in their file one by one, and for the components that
 * are written in markup and code (decision record 0243): what gives access, a page layout, an email template, a report
 * type, a quick action, an application, a credential, the custom labels, and a Lightning, an Aura and a Visualforce
 * component.
 */
import type { JsonValue, ShownItem } from '@sf-orglens/engine';
import { also, LINE, NAME, of, shortened, type Column } from './show-columns.ts';
import { isObject, listOf, objectsOf, shownValue, type JsonObject } from './show-values.ts';

/** What one thing and several things of a section are called. */
export const OTHERS_CALLED: Readonly<Record<string, readonly [one: string, many: string]>> = {
  objectPermissions: ['object permission', 'object permissions'],
  fieldPermissions: ['field permission', 'field permissions'],
  recordTypeVisibilities: ['record type setting', 'record type settings'],
  layoutAssignments: ['layout assignment', 'layout assignments'],
  applicationVisibilities: ['application setting', 'application settings'],
  tabVisibilities: ['tab setting', 'tab settings'],
  tabSettings: ['tab setting', 'tab settings'],
  classAccesses: ['Apex class', 'Apex classes'],
  pageAccesses: ['Visualforce page', 'Visualforce pages'],
  flowAccesses: ['flow', 'flows'],
  customPermissions: ['custom permission', 'custom permissions'],
  customMetadataTypeAccesses: ['custom metadata type', 'custom metadata types'],
  customSettingAccesses: ['custom setting', 'custom settings'],
  externalDataSourceAccesses: ['external data source', 'external data sources'],
  externalCredentialPrincipalAccesses: ['external credential principal', 'external credential principals'],
  emailRoutingAddressAccesses: ['email routing address', 'email routing addresses'],
  agentAccesses: ['agent', 'agents'],
  servicePresenceStatusAccesses: ['presence status', 'presence statuses'],
  genComputingSummaryDefAccesses: ['computing summary definition', 'computing summary definitions'],
  userPermissions: ['user permission', 'user permissions'],
  categoryGroupVisibilities: ['data category group', 'data category groups'],
  profileActionOverrides: ['action override of a profile', 'action overrides of a profile'],
  loginFlows: ['login flow', 'login flows'],
  loginIpRanges: ['login IP range', 'login IP ranges'],
  layoutSections: ['section', 'sections'],
  layoutItems: ['item in the sections', 'items in the sections'],
  relatedLists: ['related list', 'related lists'],
  quickActionListItems: ['quick action', 'quick actions'],
  platformActionListItems: ['action of the action bar', 'actions of the action bar'],
  attachments: ['attachment', 'attachments'],
  joins: ['joined object', 'joined objects'],
  sections: ['section', 'sections'],
  columns: ['column', 'columns'],
  quickActionLayoutItems: ['item of its layout', 'items of its layout'],
  fieldOverrides: ['predefined field value', 'predefined field values'],
  mappings: ['console mapping', 'console mappings'],
  namedCredentialParameters: ['parameter', 'parameters'],
  externalCredentialParameters: ['parameter', 'parameters'],
  labels: ['label', 'labels'],
  targetConfigs: ['target configuration', 'target configurations'],
  imports: ['import', 'imports'],
  auraImports: ['import', 'imports'],
  tokens: ['token', 'tokens'],
  components: ['component in its markup', 'components in its markup'],
  auraAttributes: ['attribute', 'attributes'],
  auraMethods: ['method', 'methods'],
  apexAttributes: ['attribute', 'attributes'],
  handlers: ['handler', 'handlers'],
  registeredEvents: ['registered event', 'registered events'],
  dependencies: ['dependency', 'dependencies'],
  designAttributes: ['design attribute', 'design attributes'],
};

/**
 * What a person has to know to read the answer about a component of a type, said below where it stands. The file of a
 * muting permission set says `true` for what the set takes away, so the tables say "yes" there.
 */
export const READ_AS: Readonly<Record<string, string>> = {
  MutingPermissionSet:
    'It takes away what it names from the permission set groups that hold it: "yes" below is what it mutes.',
};

/** An attribute that reads better in words of its own: the layout of a quick action, with its items by column. */
export const OTHER_ATTRIBUTES: Readonly<Record<string, (value: JsonValue) => string | null>> = {
  quickActionLayout: (value) => {
    if (!isObject(value)) return null;
    const { layoutSectionStyle: style, itemsInColumns: items, ...others } = value;
    const columns = listOf(items).map(shownValue);
    return [
      shownValue(style ?? null),
      columns.length === 0
        ? 'no columns'
        : `${columns.join(' + ')} ${columns.join('') === '1' ? 'item' : 'items'} in its columns`,
      shownValue(others),
    ]
      .filter((part) => part !== '')
      .join(', ');
  },
};

/**
 * Where an entry stands that another file than that of the metadata holds: `invoiceSummary.js:3`. The file is named
 * from the folder of the component on, since a component can hold two files of one name in two folders.
 */
const AT: Column = {
  header: 'AT',
  cell: ({ attributes }, folder) => {
    const { file, fileLine } = attributes;
    if (typeof file !== 'string') return '';
    const within = folder !== '' && file.startsWith(folder) ? file.slice(folder.length) : file;
    return `${within}${typeof fileLine === 'number' ? `:${String(fileLine)}` : ''}`;
  },
};
/** What an entry of another file says beside the attributes of the other columns. */
const alsoAt = (...known: readonly string[]): Column => also('file', 'fileLine', ...known);

/** An entry that says whether something is turned on. */
const ENABLED: readonly Column[] = [LINE, NAME, of('ENABLED', 'enabled'), also('enabled')];

/** What overrides an action, of an application and of a profile. */
const OVERRIDE: readonly Column[] = [
  LINE,
  NAME,
  of('PROFILE', 'profile'),
  of('OBJECT', 'pageOrSobjectType'),
  of('RECORD TYPE', 'recordType'),
  of('TYPE', 'type'),
  of('CONTENT', 'content'),
  of('FORM FACTOR', 'formFactor'),
  also('profile', 'pageOrSobjectType', 'recordType', 'type', 'content', 'formFactor'),
];

/** Whether an item of a layout is an empty space: it shows nothing, and its file says that it is one. */
const isEmptySpace = ({ name, attributes }: ShownItem): boolean => name === '' && attributes['emptySpace'] === true;
/** The name of an item of a layout, which is an empty space where it shows nothing. */
const ITEM: Column = { header: 'NAME', cell: (item) => (isEmptySpace(item) ? '(empty space)' : item.name) };
/**
 * What an item says beside the other columns. Whether it is an empty space is said by its name where the two agree: an
 * item that shows something is none, and one that shows nothing is one. Where they do not, the file says it here.
 */
const alsoOfItem = (...known: readonly string[]): Column => ({
  header: 'ALSO',
  cell: (item, folder) => {
    const agrees = item.attributes['emptySpace'] === (item.name === '');
    return also(...known, ...(agrees ? ['emptySpace'] : [])).cell(item, folder);
  },
});

/** A parameter as the markup writes it, with what else its tag says in brackets: `amount (Decimal) [default 0]`. */
function parameterText({ name, type, ...others }: JsonObject): string {
  const more = shownValue(others);
  const typed = type === undefined || type === null ? '' : ` (${shownValue(type)})`;
  return `${shownValue(name) || '(no name)'}${typed}${more === '' ? '' : ` [${more}]`}`;
}

/** How many items each column of a section holds: `4 + 5`. */
const IN_COLUMNS: Column = {
  header: 'ITEMS IN ITS COLUMNS',
  cell: ({ attributes }) => listOf(attributes['itemsInColumns']).map(shownValue).join(' + '),
};

/** Where the heading of a section of a layout is shown. */
const HEADING: Column = {
  header: 'HEADING ON',
  cell: ({ attributes }) => {
    const on = [
      [attributes['detailHeading'], 'detail'],
      [attributes['editHeading'], 'edit'],
    ] as const;
    const pages = on.flatMap(([shown, page]) => (shown === true ? [page] : []));
    // A file that says of neither page whether the heading shows there says nothing of the heading.
    if (on.every(([shown]) => typeof shown !== 'boolean')) return '';
    return pages.length === 0 ? 'no page' : pages.join(' and ');
  },
};

/** The field a related list is sorted by, with the direction. */
const SORTED_BY: Column = {
  header: 'SORTED BY',
  cell: ({ attributes }) =>
    [attributes['sortField'], attributes['sortOrder']]
      .map(shownValue)
      .filter((one) => one !== '')
      .join(' '),
};

const PARAMETERS: readonly Column[] = [
  LINE,
  NAME,
  of('TYPE', 'parameterType'),
  of('GROUP', 'parameterGroup'),
  of('SEQUENCE', 'sequenceNumber'),
  of('VALUE', 'parameterValue'),
  also('parameterType', 'parameterGroup', 'sequenceNumber', 'parameterValue'),
];

const HELD: readonly Column[] = [AT, NAME, of('TIMES', 'times'), alsoAt('times')];

/** The columns of the sections of these types, by the name of the section. */
export const OTHER_COLUMNS: Readonly<Record<string, readonly Column[]>> = {
  objectPermissions: [
    LINE,
    NAME,
    of('READ', 'allowRead'),
    of('CREATE', 'allowCreate'),
    of('EDIT', 'allowEdit'),
    of('DELETE', 'allowDelete'),
    of('VIEW ALL', 'viewAllRecords'),
    of('MODIFY ALL', 'modifyAllRecords'),
    of('VIEW ALL FIELDS', 'viewAllFields'),
    also('allowRead', 'allowCreate', 'allowEdit', 'allowDelete', 'viewAllRecords', 'modifyAllRecords', 'viewAllFields'),
  ],
  fieldPermissions: [LINE, NAME, of('READ', 'readable'), of('EDIT', 'editable'), also('readable', 'editable')],
  recordTypeVisibilities: [
    LINE,
    NAME,
    of('VISIBLE', 'visible'),
    of('DEFAULT', 'default'),
    of('DEFAULT FOR PERSON ACCOUNTS', 'personAccountDefault'),
    also('visible', 'default', 'personAccountDefault'),
  ],
  layoutAssignments: [LINE, NAME, of('FOR RECORD TYPE', 'recordType'), also('recordType')],
  applicationVisibilities: [LINE, NAME, of('VISIBLE', 'visible'), of('DEFAULT', 'default'), also('visible', 'default')],
  tabVisibilities: [LINE, NAME, of('VISIBILITY', 'visibility'), also('visibility')],
  tabSettings: [LINE, NAME, of('VISIBILITY', 'visibility'), also('visibility')],
  classAccesses: ENABLED,
  pageAccesses: ENABLED,
  flowAccesses: ENABLED,
  customPermissions: ENABLED,
  customMetadataTypeAccesses: ENABLED,
  customSettingAccesses: ENABLED,
  externalDataSourceAccesses: ENABLED,
  externalCredentialPrincipalAccesses: ENABLED,
  emailRoutingAddressAccesses: ENABLED,
  agentAccesses: ENABLED,
  servicePresenceStatusAccesses: ENABLED,
  genComputingSummaryDefAccesses: ENABLED,
  userPermissions: ENABLED,
  categoryGroupVisibilities: [
    LINE,
    NAME,
    of('VISIBILITY', 'visibility'),
    of('DATA CATEGORIES', 'dataCategories'),
    also('visibility', 'dataCategories'),
  ],
  profileActionOverrides: OVERRIDE,
  loginFlows: [
    LINE,
    NAME,
    of('TYPE', 'flowType'),
    of('SHOWN IN', 'uiLoginFlowType'),
    of('FLOW', 'flow'),
    of('PAGE', 'vfFlowPage'),
    also('flowType', 'uiLoginFlowType', 'flow', 'vfFlowPage'),
  ],
  loginIpRanges: [
    LINE,
    { ...NAME, header: 'FROM' },
    of('TO', 'endAddress'),
    of('DESCRIPTION', 'description'),
    also('endAddress', 'description'),
  ],
  layoutSections: [
    LINE,
    NAME,
    of('STYLE', 'style'),
    IN_COLUMNS,
    HEADING,
    of('CUSTOM LABEL', 'customLabel'),
    also('style', 'itemsInColumns', 'detailHeading', 'editHeading', 'customLabel'),
  ],
  layoutItems: [
    LINE,
    of('SECTION', 'section'),
    of('COLUMN', 'column'),
    of('SHOWS', 'shows'),
    ITEM,
    of('BEHAVIOR', 'behavior'),
    alsoOfItem('section', 'column', 'shows', 'behavior'),
  ],
  relatedLists: [
    LINE,
    NAME,
    of('FIELDS', 'fields'),
    SORTED_BY,
    of('BUTTONS', 'customButtons'),
    of('BUTTONS LEFT OUT', 'excludeButtons'),
    of('ACTIONS', 'quickActions'),
    also('fields', 'sortField', 'sortOrder', 'customButtons', 'excludeButtons', 'quickActions'),
  ],
  quickActionListItems: [LINE, NAME, also()],
  platformActionListItems: [
    LINE,
    of('ORDER', 'sortOrder'),
    of('TYPE', 'actionType'),
    NAME,
    of('SUBTYPE', 'subtype'),
    also('sortOrder', 'actionType', 'subtype'),
  ],
  attachments: [LINE, NAME, of('CHARACTERS OF CONTENT', 'contentLength'), also('contentLength')],
  joins: [LINE, NAME, of('OUTER JOIN', 'outerJoin'), also('outerJoin')],
  sections: [LINE, NAME, of('COLUMNS', 'numberOfColumns'), also('numberOfColumns')],
  columns: [
    LINE,
    of('SECTION', 'section'),
    of('TABLE', 'table'),
    NAME,
    of('CHECKED', 'checkedByDefault'),
    of('SHOWN AS', 'displayNameOverride'),
    also('section', 'table', 'checkedByDefault', 'displayNameOverride'),
  ],
  quickActionLayoutItems: [
    LINE,
    of('COLUMN', 'column'),
    ITEM,
    of('BEHAVIOR', 'uiBehavior'),
    alsoOfItem('column', 'uiBehavior'),
  ],
  fieldOverrides: [LINE, NAME, of('FORMULA', 'formula'), of('VALUE', 'literalValue'), also('formula', 'literalValue')],
  mappings: [LINE, NAME, of('FIELD', 'fieldName'), also('fieldName')],
  namedCredentialParameters: PARAMETERS,
  externalCredentialParameters: PARAMETERS,
  labels: [
    LINE,
    NAME,
    of('LANGUAGE', 'language'),
    of('PROTECTED', 'protected'),
    of('CATEGORIES', 'categories'),
    of('SHORT DESCRIPTION', 'shortDescription'),
    { header: 'VALUE', cell: ({ attributes }: ShownItem) => shortened(shownValue(attributes['value'])) },
    also('language', 'protected', 'categories', 'shortDescription', 'value'),
  ],
  targetConfigs: [
    LINE,
    NAME,
    of('OBJECTS', 'objects'),
    of('FORM FACTORS', 'supportedFormFactors'),
    also('objects', 'supportedFormFactors'),
  ],
  imports: [AT, NAME, alsoAt()],
  auraImports: [AT, NAME, of('PROPERTY', 'property'), alsoAt('property')],
  tokens: [AT, NAME, of('VALUE', 'value'), alsoAt('value')],
  components: HELD,
  auraAttributes: [
    AT,
    NAME,
    of('TYPE', 'type'),
    of('DEFAULT', 'default'),
    of('REQUIRED', 'required'),
    of('ACCESS', 'access'),
    of('DESCRIPTION', 'description'),
    alsoAt('type', 'default', 'required', 'access', 'description'),
  ],
  auraMethods: [
    AT,
    NAME,
    of('ACTION', 'action'),
    of('ACCESS', 'access'),
    {
      header: 'PARAMETERS',
      cell: ({ attributes }: ShownItem) => objectsOf(attributes['parameters']).map(parameterText).join(', '),
    },
    of('DESCRIPTION', 'description'),
    alsoAt('action', 'access', 'parameters', 'description'),
  ],
  apexAttributes: [
    AT,
    NAME,
    of('TYPE', 'type'),
    of('DEFAULT', 'default'),
    of('REQUIRED', 'required'),
    of('ACCESS', 'access'),
    of('DESCRIPTION', 'description'),
    alsoAt('type', 'default', 'required', 'access', 'description'),
  ],
  handlers: [
    AT,
    NAME,
    of('EVENT', 'event'),
    of('VALUE', 'value'),
    of('ACTION', 'action'),
    alsoAt('event', 'value', 'action'),
  ],
  registeredEvents: [AT, NAME, of('TYPE', 'type'), alsoAt('type')],
  dependencies: [AT, NAME, of('TYPE', 'type'), alsoAt('type')],
  designAttributes: [
    AT,
    NAME,
    of('LABEL', 'label'),
    of('DATASOURCE', 'datasource'),
    of('DEFAULT', 'default'),
    of('DESCRIPTION', 'description'),
    alsoAt('label', 'datasource', 'default', 'description'),
  ],
};

/** The columns of the sections whose name a section of another type has too, by the type. */
export const OTHER_COLUMNS_OF: Readonly<Record<string, Readonly<Record<string, readonly Column[]>>>> = {
  CustomApplication: { actionOverrides: OVERRIDE },
  LightningComponentBundle: {
    properties: [
      LINE,
      NAME,
      of('TYPE', 'type'),
      of('LABEL', 'label'),
      of('DEFAULT', 'default'),
      of('REQUIRED', 'required'),
      of('ON', 'targets'),
      of('DESCRIPTION', 'description'),
      also('type', 'label', 'default', 'required', 'targets', 'description'),
    ],
  },
};
