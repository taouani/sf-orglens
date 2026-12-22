/**
 * What the components of a type that no analyser reads can name, where the Metadata API shows it (decision
 * record 0073). An impact answer about what refers to a component leaves a type of this table out of the types it
 * does not cover when the components of the type can name nothing the answer is about.
 *
 * Each line is read from the type of the Metadata API as `@jsforce/jsforce-node` 3.13.1 declares it, in
 * `lib/api/metadata/schema.d.ts`, which is made from the description of the Metadata API (its WSDL). Version 3.13.4,
 * which the engine uses now, has the same file, byte for byte. `fields` are the paths of every field of the type, of
 * the types it is built on and of the types of its fields, as declared there. A test holds them against that file, so a
 * version of the library that changes one of these types fails it. `names` are the types of component that a value of
 * those fields can name. Where a field can name something that is no type of component, such as a user, `why` says so.
 * Where it was not plain whether a field names a component, its type is in `names`: a type too many keeps a type on the
 * list, and a type too few would drop it. One type is in `names` by the documentation of the Metadata API and by no
 * field the library declares: the email template of an asset file (decision record 0229), and its `why` says so.
 *
 * A type that is not here stays in the list for every question. A type that is analysed is never in that list,
 * and a test fails when a type of the table is analysed. A line can name a type that is analysed, as a sharing
 * reason names its object: `namingTypes` is told which types are analysed.
 */

/** A line of the table. */
export interface NameableType {
  /** The types of component that the components of this type can name. Empty: none. */
  readonly names: readonly string[];
  /** Every field of the type, as a path, in the order of the code units. */
  readonly fields: readonly string[];
  /** Why the fields name these types and no other, in a sentence or two. */
  readonly why: string;
}

/** The fields of a folder, which the four types of folders share: `Folder` and nothing more. */
const FOLDER_FIELDS = [
  'accessType',
  'folderShares',
  'folderShares.accessLevel',
  'folderShares.sharedTo',
  'folderShares.sharedToType',
  'fullName',
  'name',
  'publicFolderAccess',
  'sharedTo',
  'sharedTo.allCustomerPortalUsers',
  'sharedTo.allInternalUsers',
  'sharedTo.allPartnerUsers',
  'sharedTo.channelProgramGroup',
  'sharedTo.channelProgramGroups',
  'sharedTo.group',
  'sharedTo.groups',
  'sharedTo.guestUser',
  'sharedTo.managerSubordinates',
  'sharedTo.managers',
  'sharedTo.portalRole',
  'sharedTo.portalRoleAndSubordinates',
  'sharedTo.queue',
  'sharedTo.role',
  'sharedTo.roleAndSubordinates',
  'sharedTo.roleAndSubordinatesInternal',
  'sharedTo.roles',
  'sharedTo.rolesAndSubordinates',
  'sharedTo.territories',
  'sharedTo.territoriesAndSubordinates',
  'sharedTo.territory',
  'sharedTo.territoryAndSubordinates',
];

/** What a folder can name through those it is shared with. */
const SHARED_WITH = ['CustomSite', 'Group', 'Network', 'Queue', 'Role', 'Territory', 'Territory2'];

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The line of a type of folder. A folder names folders of its own type too, `why` says how. */
function folder(type: string, why: string): NameableType {
  return {
    names: [...SHARED_WITH, type].sort(byCodeUnit),
    fields: FOLDER_FIELDS,
    why: `A folder names those it is shared with: groups, queues, roles and territories, and the guest user of a site. A user, a manager and a group of a channel programme are no components. ${why}`,
  };
}

/** A folder of reports or dashboards in a folder has the path of the folders around it in its name (record 0072). */
const NESTED = 'A folder in a folder has the names of the folders around it in its own.';
/**
 * A folder of Lightning email templates can lie in another (decision record 0227). Whether its name then holds the
 * folders around it was not measured, and it names its own type either way.
 */
const MAY_BE_NESTED =
  'A folder of Lightning email templates can lie in another, so it names its own type, whatever its name then holds.';
/** Of the other folders, the author does not know that one can lie in another, and does not rule it out. */
const NOT_KNOWN = 'Whether a folder of this type can lie in another is not known here, so it names its own type.';

/** The table, by the name of the type in the Metadata API. */
export const WHAT_A_TYPE_CAN_NAME: ReadonlyMap<string, NameableType> = new Map<string, NameableType>([
  [
    'ApexTestSuite',
    { names: ['ApexClass'], fields: ['fullName', 'testClassName'], why: 'A suite names the test classes it runs.' },
  ],
  [
    'ContentAsset',
    {
      names: ['EmailTemplate', 'Network', 'WaveApplication'],
      fields: [
        'content',
        'format',
        'fullName',
        'isVisibleByExternalUsers',
        'language',
        'masterLabel',
        'originNetwork',
        'relationships',
        'relationships.insightsApplication',
        'relationships.insightsApplication.access',
        'relationships.insightsApplication.isManagingWorkspace',
        'relationships.insightsApplication.name',
        'relationships.network',
        'relationships.network.access',
        'relationships.network.isManagingWorkspace',
        'relationships.network.name',
        'relationships.organization',
        'relationships.organization.access',
        'relationships.organization.isManagingWorkspace',
        'relationships.organization.name',
        'relationships.workspace',
        'relationships.workspace.access',
        'relationships.workspace.isManagingWorkspace',
        'relationships.workspace.name',
        'versions',
        'versions.version',
        'versions.version.number',
        'versions.version.pathOnClient',
        'versions.version.zipEntry',
      ],
      why: 'An asset is a file. Its relationships name the sites and the apps of analytics it is shared with, a library and the org. A library and the org are no components. The documentation of the Metadata API lists the email templates an asset is related to as well, from version 51.0, which the library does not declare (decision record 0229).',
    },
  ],
  [
    'CspTrustedSite',
    {
      names: [],
      fields: ['context', 'description', 'endpointUrl', 'fullName', 'isActive'],
      why: 'An address on the web that pages may load from.',
    },
  ],
  [
    'CustomLabel',
    {
      names: [],
      fields: ['categories', 'fullName', 'language', 'protected', 'shortDescription', 'value'],
      why: 'A label is a text and words about it.',
    },
  ],
  [
    'CustomLabels',
    {
      names: ['CustomLabel'],
      fields: [
        'fullName',
        'labels',
        'labels.categories',
        'labels.fullName',
        'labels.language',
        'labels.protected',
        'labels.shortDescription',
        'labels.value',
      ],
      why: 'The file holds the labels and nothing else.',
    },
  ],
  [
    'CustomNotificationType',
    {
      names: [],
      fields: ['customNotifTypeName', 'description', 'desktop', 'fullName', 'masterLabel', 'mobile'],
      why: 'A name, and where a notification of the type is shown.',
    },
  ],
  [
    'CustomPermission',
    {
      names: ['ConnectedApp', 'CustomPermission'],
      fields: [
        'connectedApp',
        'description',
        'fullName',
        'label',
        'requiredPermission',
        'requiredPermission.customPermission',
        'requiredPermission.dependency',
      ],
      why: 'A permission names the connected app it belongs to and the custom permissions it needs.',
    },
  ],
  ['DashboardFolder', folder('DashboardFolder', NESTED)],
  [
    'Document',
    {
      names: ['DocumentFolder'],
      fields: ['content', 'description', 'fullName', 'internalUseOnly', 'keywords', 'name', 'public'],
      why: 'A document is a file and words about it. Its full name begins with the name of its folder.',
    },
  ],
  ['DocumentFolder', folder('DocumentFolder', NOT_KNOWN)],
  ['EmailFolder', folder('EmailFolder', MAY_BE_NESTED)],
  [
    'GlobalValueSet',
    {
      names: [],
      fields: [
        'customValue',
        'customValue.color',
        'customValue.default',
        'customValue.description',
        'customValue.fullName',
        'customValue.isActive',
        'customValue.label',
        'description',
        'fullName',
        'masterLabel',
        'sorted',
      ],
      why: 'A value set holds its values, which are its own.',
    },
  ],
  [
    'GlobalValueSetTranslation',
    {
      names: ['GlobalValueSet'],
      fields: ['fullName', 'valueTranslation', 'valueTranslation.masterLabel', 'valueTranslation.translation'],
      why: 'A translation is named after the global value set whose values it translates.',
    },
  ],
  [
    'Group',
    {
      names: [],
      fields: ['doesIncludeBosses', 'fullName', 'name'],
      why: 'A name, and whether the managers of its members belong to the group. Who is in it is no metadata.',
    },
  ],
  [
    'Letterhead',
    {
      names: ['Document'],
      fields: [
        'available',
        'backgroundColor',
        'bodyColor',
        'bottomLine',
        'bottomLine.color',
        'bottomLine.height',
        'description',
        'footer',
        'footer.backgroundColor',
        'footer.height',
        'footer.horizontalAlignment',
        'footer.logo',
        'footer.verticalAlignment',
        'fullName',
        'header',
        'header.backgroundColor',
        'header.height',
        'header.horizontalAlignment',
        'header.logo',
        'header.verticalAlignment',
        'middleLine',
        'middleLine.color',
        'middleLine.height',
        'name',
        'topLine',
        'topLine.color',
        'topLine.height',
      ],
      why: 'Colours and sizes, and the logo of the header and the footer, which can be a document.',
    },
  ],
  [
    'PlatformCachePartition',
    {
      names: [],
      fields: [
        'description',
        'fullName',
        'isDefaultPartition',
        'masterLabel',
        'platformCachePartitionTypes',
        'platformCachePartitionTypes.allocatedCapacity',
        'platformCachePartitionTypes.allocatedPurchasedCapacity',
        'platformCachePartitionTypes.allocatedTrialCapacity',
        'platformCachePartitionTypes.cacheType',
      ],
      why: 'Sizes of the cache.',
    },
  ],
  [
    'RemoteSiteSetting',
    {
      names: [],
      fields: ['description', 'disableProtocolSecurity', 'fullName', 'isActive', 'url'],
      why: 'An address on the web that the org may call.',
    },
  ],
  ['ReportFolder', folder('ReportFolder', NESTED)],
  [
    'SharingReason',
    {
      names: ['CustomObject'],
      fields: ['fullName', 'label'],
      why: 'A label. A reason belongs to the object it is named after.',
    },
  ],
  [
    'StaticResource',
    {
      names: [],
      fields: ['cacheControl', 'content', 'contentType', 'description', 'fullName'],
      why: 'A static resource is a file and words about it.',
    },
  ],
]);

/** A line of the table of what is not read of a type that the analysis reads in part. */
export interface NotReadLine {
  /** The types of component that what is not read of a component of the type can name. */
  readonly names: readonly string[];
  /** What is not read, and what it can name, in a sentence or two. */
  readonly why: string;
}

/**
 * What is not read of the types the analysis reads in part can name (decision record 0101). An answer about what
 * refers to a component keeps such a type among those it does not cover where this can name a type of the answer,
 * as for a type of the table above. The lines are read from what each reader leaves out (decision records 0094 to
 * 0096) and from the forms Salesforce documents for expressions, global variables and modules, not from a schema:
 * where it was not plain whether a form names a component of a type, the type is in `names`.
 */
export const WHAT_IS_NOT_READ_CAN_NAME: ReadonlyMap<string, NotReadLine> = new Map<string, NotReadLine>([
  [
    'ApexComponent',
    {
      names: [
        'ApexClass',
        'ApexComponent',
        'ApexPage',
        'AuraDefinitionBundle',
        'ContentAsset',
        'CustomField',
        'CustomLabel',
        'CustomMetadata',
        'CustomObject',
        'CustomPermission',
        'FieldSet',
        'Flow',
        'LightningComponentBundle',
        'LightningMessageChannel',
        'StaticResource',
      ],
      why: 'Of a Visualforce component its first element is read, as of a page (decision record 0198), and of the rest the components it holds as `c:name`, the static resources, pages and labels of `$Resource`, `$Page` and `$Label` (decision records 0205 and 0208) and the pages that `apex:include` and `apex:composition` name (decision record 0208), and the Lightning components that `$Lightning.use` and `$Lightning.createComponent` start where a string names them (decision record 0209). Its other merge fields name fields and objects, also through `$ObjectType`, `$Setup`, `$Action` and `$CustomMetadata`, the field sets of an object through `$ObjectType`, the properties and the methods of its controller and its extensions, the attributes it is given, labels, pages and static resources in another form, custom permissions, assets and message channels. Its other elements name Visualforce components of another namespace and flows (`flow:interview`), and its scripts the Lightning components that a call of Lightning Out names in another form, as by a variable.',
    },
  ],
  [
    'ApexPage',
    {
      names: [
        'ApexClass',
        'ApexComponent',
        'ApexPage',
        'AuraDefinitionBundle',
        'ContentAsset',
        'CustomField',
        'CustomLabel',
        'CustomMetadata',
        'CustomObject',
        'CustomPermission',
        'FieldSet',
        'Flow',
        'LightningComponentBundle',
        'LightningMessageChannel',
        'StaticResource',
      ],
      why: 'Of a page its first element is read, and of the rest the Visualforce components it holds as `c:name`, the static resources, pages and labels of `$Resource`, `$Page` and `$Label` (decision records 0205 and 0208) and the pages that `apex:include` and `apex:composition` name (decision record 0208), and the Lightning components that `$Lightning.use` and `$Lightning.createComponent` start where a string names them (decision record 0209). Its other merge fields name fields and objects, also through `$ObjectType`, `$Setup`, `$Action` and `$CustomMetadata`, the field sets of an object through `$ObjectType`, the properties and the methods of its controller and its extensions, labels, pages and static resources in another form, custom permissions, assets and message channels. Its other elements name Visualforce components of another namespace and flows (`flow:interview`), and its scripts the Lightning components that a call of Lightning Out names in another form, as by a variable.',
    },
  ],
  [
    'AuraDefinitionBundle',
    {
      names: [
        'ApexClass',
        'AuraDefinitionBundle',
        'ContentAsset',
        'CustomField',
        'CustomLabel',
        'CustomObject',
        'Flow',
        'LightningComponentBundle',
        'LightningMessageChannel',
        'QuickAction',
        'StaticResource',
      ],
      why: 'Of an expression only the names of labels and static resources are read, of the design only the class of a data source and its objects, of the JavaScript only the strings that name a method of the controller, a label, a static resource, a component or an event, and the labels its comments name, and of a style sheet only whether it uses a token. An expression names fields through the records of attributes, and assets. The JavaScript can build the name of a method of the controller, a label, a static resource or a component, and a text of it can name a field, an object, the flow that `lightning:flow` starts or the quick action that `lightning:quickActionAPI` opens. The type of an attribute can be an Apex class, and `lightning:messageChannel` names a message channel.',
    },
  ],
  [
    'LightningComponentBundle',
    {
      names: [
        'ApexClass',
        'AuraDefinitionBundle',
        'ContentAsset',
        'CustomField',
        'CustomObject',
        'Flow',
        'LightningComponentBundle',
        'LightningMessageChannel',
        'StaticResource',
      ],
      why: 'Of the JavaScript only what it imports is read, of a style sheet only what it imports and the components its selectors name, of a template only its tags and the attributes of the base components that name an object or a field, and of the file of metadata of a bundle only the Apex class that gives the values of a property (`datasource`) and the objects of its targets. A text of the JavaScript and an expression of a template name fields and objects, as the fields of a wire adapter or of `lightning-record-form` do, an attribute such as `flow-api-name` names a flow, a navigation names an Aura component, `import(...)` imports a component while the code runs, and a text or the `url(...)` of a style sheet can hold the address of a static resource or of an asset file. The file of metadata can name an Apex class as the type of a property. A message channel is named only by an import, which an analysis of OrgLens 0.1.0-next.4 or earlier did not read, and the table is that of the version that answers.',
    },
  ],
]);

/**
 * Of the types an answer about what refers to a component does not cover, the ones that matter for it: a type
 * whose components can name a type of the answer, or about which the table says nothing. A type the analysis read in
 * part is looked up in the table of what is not read of it (`WHAT_IS_NOT_READ_CAN_NAME`). The types of the answer
 * are those of the component asked about, of what it contains and of the results, and every type that stays. The
 * last holds for a chain through components that are not analysed: what can name such a component can refer to
 * the component asked about through it. Once a type stays, every type of `analysed` is of the answer too: a
 * component that is analysed, or read in part, and is no result can refer to a component of the type that stays, and
 * through it to the component asked about. The order of `types` is kept.
 */
export function namingTypes<T extends { readonly type: string; readonly readInPart?: boolean }>(
  types: readonly T[],
  answer: Iterable<string>,
  analysed: Iterable<string>,
): T[] {
  const near = new Set(answer);
  const behind = [...analysed];
  const kept = new Set<string>();
  let more = true;
  while (more) {
    more = false;
    for (const { type, readInPart } of types) {
      if (kept.has(type)) continue;
      const line = readInPart === true ? WHAT_IS_NOT_READ_CAN_NAME.get(type) : WHAT_A_TYPE_CAN_NAME.get(type);
      if (line === undefined || line.names.some((one) => near.has(one))) {
        if (kept.size === 0) for (const one of behind) near.add(one);
        kept.add(type);
        near.add(type);
        more = true;
      }
    }
  }
  return types.filter(({ type }) => kept.has(type));
}
