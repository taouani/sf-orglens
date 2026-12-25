/**
 * What is inside the other types whose facts stand in their file of metadata one by one (decision record 0243): a page
 * layout, an email template, a report type, a quick action, an application, a named and an external credential, the
 * custom labels, a value set and a custom permission.
 *
 * Each has a table: the attributes every component of the type has in its answer, the lists of its file that are
 * sections, and the names that are lists in what the two hold. Whatever else a file says follows by the names of its
 * elements, so a table that names too little hides nothing.
 */
import { buildKey } from '../core/keys.ts';
import { objectOfLayout } from '../extraction/layouts.ts';
import { saidByTemplateBody } from './view-markup.ts';
import { picklistValues } from './view-objects.ts';
import {
  attributesBy,
  entries,
  flag,
  group,
  groupWithout,
  number,
  text,
  texts,
  viewBy,
  type AttributeTable,
  type ViewTable,
} from './view-table.ts';
import type {
  ComponentToShow,
  ComponentView,
  Facts,
  NotShown,
  ShownAttributes,
  ShownItem,
  ShownSection,
  SnapshotContents,
} from './view.ts';

/** The elements of a page layout that can stand more than once in what holds them. A test holds each such list. */
const LAYOUT_LISTS: ReadonlySet<string> = new Set([
  'containers',
  'customButtons',
  'excludeButtons',
  'feedFilters',
  'fields',
  'headers',
  'layoutColumns',
  'layoutItems',
  'layoutSections',
  'leftComponents',
  'multilineLayoutFields',
  'platformActionListItems',
  'quickActionListItems',
  'quickActions',
  'relatedContentItems',
  'relatedLists',
  'relatedObjects',
  'rightComponents',
  'sidebarComponents',
  'summaryLayoutItems',
]);
const OF_AN_APPLICATION: ReadonlySet<string> = new Set([
  'actionOverrides',
  'components',
  'customShortcuts',
  'defaultShortcuts',
  'fieldNames',
  'formFactors',
  'mappings',
  'pageNamesToOpen',
  'profileActionOverrides',
  'pushNotifications',
  'subscriberTabs',
  'tabs',
  'whitelistedDomains',
]);
const OF_AN_EMAIL_TEMPLATE: ReadonlySet<string> = new Set(['attachedDocuments', 'attachments', 'packageVersions']);
const OF_A_REPORT_TYPE: ReadonlySet<string> = new Set(['columns', 'sections']);
const OF_A_QUICK_ACTION: ReadonlySet<string> = new Set([
  'fieldOverrides',
  'quickActionLayoutColumns',
  'quickActionLayoutItems',
]);
const NONE: ReadonlySet<string> = new Set();

/** What overrides an action, for an application and for a profile of one. */
const OVERRIDE: AttributeTable = {
  pageOrSobjectType: text,
  recordType: text,
  formFactor: text,
  type: text,
  content: text,
};

/** What a label of the file of the custom labels says. */
const LABEL: AttributeTable = {
  language: text,
  value: text,
  shortDescription: text,
  categories: text,
  protected: flag,
};

/** A parameter of a named or an external credential. */
const PARAMETER: AttributeTable = {
  parameterType: text,
  parameterGroup: text,
  parameterValue: text,
  externalCredential: text,
  authProvider: text,
  certificate: text,
  outboundNetworkConnection: text,
  description: text,
  sequenceNumber: number,
};

/** The tables of the types with a view here. A test holds their lists against the Salesforce library. */
export const OTHER_VIEWS: Readonly<Record<string, ViewTable>> = {
  Layout: {
    attributes: {
      customButtons: texts,
      excludeButtons: texts,
      relatedObjects: texts,
      multilineLayoutFields: texts,
      headers: texts,
      miniLayout: group(LAYOUT_LISTS),
      platformActionList: groupWithout(LAYOUT_LISTS, new Set(['platformActionListItems'])),
      emailDefault: flag,
      runAssignmentRulesDefault: flag,
      showEmailCheckbox: flag,
      showHighlightsPanel: flag,
      showInteractionLogPanel: flag,
      showKnowledgeComponent: flag,
      showRunAssignmentRulesCheckbox: flag,
      showSolutionSection: flag,
      showSubmitAndAttachButton: flag,
    },
    sections: {
      relatedLists: {
        path: ['relatedLists'],
        named: 'relatedList',
        attributes: {
          fields: texts,
          sortField: text,
          sortOrder: text,
          customButtons: texts,
          excludeButtons: texts,
          quickActions: texts,
        },
      },
      quickActionListItems: {
        path: ['quickActionList', 'quickActionListItems'],
        named: 'quickActionName',
        attributes: {},
      },
      platformActionListItems: {
        path: ['platformActionList', 'platformActionListItems'],
        named: 'actionName',
        attributes: { actionType: text, subtype: text, sortOrder: number },
      },
    },
    lists: LAYOUT_LISTS,
  },
  EmailTemplate: {
    attributes: {
      name: text,
      description: text,
      type: text,
      uiType: text,
      subject: text,
      available: flag,
      relatedEntityType: text,
      letterhead: text,
      style: text,
      encodingKey: text,
      apiVersion: text,
      pageDevName: text,
      textOnly: text,
      attachedDocuments: texts,
      packageVersions: entries(OF_AN_EMAIL_TEMPLATE),
    },
    sections: {},
    lists: OF_AN_EMAIL_TEMPLATE,
  },
  ReportType: {
    attributes: {
      label: text,
      description: text,
      baseObject: text,
      category: text,
      deployed: flag,
      autogenerated: flag,
    },
    sections: {},
    lists: OF_A_REPORT_TYPE,
  },
  QuickAction: {
    attributes: {
      label: text,
      standardLabel: text,
      description: text,
      type: text,
      actionSubtype: text,
      targetObject: text,
      targetRecordType: text,
      targetParentField: text,
      quickActionSendEmailOptions: group(OF_A_QUICK_ACTION),
      lightningComponent: text,
      lightningWebComponent: text,
      flowDefinition: text,
      page: text,
      canvas: text,
      flexiPage: text,
      icon: text,
      successMessage: text,
      optionsCreateFeedItem: flag,
      isProtected: flag,
    },
    sections: {
      fieldOverrides: { path: ['fieldOverrides'], named: 'field', attributes: { formula: text, literalValue: text } },
    },
    lists: OF_A_QUICK_ACTION,
  },
  CustomApplication: {
    attributes: {
      label: text,
      description: text,
      navType: text,
      uiType: text,
      formFactors: texts,
      tabs: texts,
      subscriberTabs: texts,
      defaultLandingTab: text,
      utilityBar: text,
      logo: text,
      brand: group(OF_AN_APPLICATION),
      setupExperience: text,
      isServiceCloudConsole: flag,
    },
    sections: {
      actionOverrides: {
        path: ['actionOverrides'],
        named: 'actionName',
        attributes: { ...OVERRIDE, skipRecordTypeSelect: flag },
      },
      profileActionOverrides: {
        path: ['profileActionOverrides'],
        named: 'actionName',
        attributes: { profile: text, ...OVERRIDE },
      },
      mappings: { path: ['workspaceConfig', 'mappings'], named: 'tab', attributes: { fieldName: text } },
    },
    lists: OF_AN_APPLICATION,
  },
  NamedCredential: {
    attributes: {
      label: text,
      description: text,
      namedCredentialType: text,
      calloutStatus: text,
      endpoint: text,
      principalType: text,
      protocol: text,
      authProvider: text,
      certificate: text,
      username: text,
      password: text,
      oauthScope: text,
      outboundNetworkConnection: text,
      allowMergeFieldsInBody: flag,
      allowMergeFieldsInHeader: flag,
      generateAuthorizationHeader: flag,
    },
    sections: {
      namedCredentialParameters: {
        path: ['namedCredentialParameters'],
        named: 'parameterName',
        attributes: PARAMETER,
      },
    },
    lists: new Set(['namedCredentialParameters']),
  },
  ExternalCredential: {
    attributes: { label: text, description: text, authenticationProtocol: text },
    sections: {
      externalCredentialParameters: {
        path: ['externalCredentialParameters'],
        named: 'parameterName',
        attributes: PARAMETER,
      },
    },
    lists: new Set(['externalCredentialParameters']),
  },
  CustomLabels: {
    attributes: {},
    sections: { labels: { path: ['labels'], named: 'fullName', attributes: LABEL } },
    lists: new Set(['labels']),
  },
  CustomLabel: { attributes: LABEL, sections: {}, lists: NONE },
  CustomPermission: {
    attributes: {
      label: text,
      description: text,
      connectedApp: text,
      externalClientApplication: text,
      isLicensed: flag,
      requiredPermission: entries(new Set(['requiredPermission'])),
    },
    sections: {},
    lists: new Set(['requiredPermission']),
  },
};

/** What an item of a section of a layout shows by a text, in the order that says which one names it. */
const SHOWN_BY_ITEM: readonly string[] = ['field', 'customLink', 'page', 'component', 'canvas', 'scontrol'];
/** What an item shows by an element that holds elements, with the one of them that names it. */
const HELD_BY_ITEM: readonly (readonly [shows: string, named: string])[] = [
  ['analyticsCloudComponent', 'devName'],
  ['reportChartComponent', 'reportName'],
];

/**
 * The items of the columns of something laid out in columns, in the order of the file, each with the number of its
 * column, and how many items each column holds. A column that says more than its items is not taken, so that what
 * holds it says the rest.
 */
function itemsInColumns(
  holder: Facts,
  columns: string,
  items: string,
  entry: (item: Facts, column: number) => ShownItem,
): { readonly counts: number[]; readonly shown: ShownItem[] } {
  const counts: number[] = [];
  const shown: ShownItem[] = [];
  holder.each(columns).forEach((column, at) => {
    const held = column.each(items);
    counts.push(held.length);
    shown.push(...held.map((item) => entry(item, at + 1)));
    if (column.rest().length === 0) column.take();
  });
  return { counts, shown };
}

/**
 * The sections of a page layout and the items in their columns. An item is in the section the answer names before it,
 * which says how many items each of its columns holds.
 */
function sectionsOfLayout(facts: Facts): ShownSection[] {
  const sections: ShownItem[] = [];
  const all: ShownItem[] = [];
  for (const section of facts.each('layoutSections')) {
    const label = section.text('label');
    const { counts, shown } = itemsInColumns(section, 'layoutColumns', 'layoutItems', (item, column) => {
      const text = SHOWN_BY_ITEM.find((name) => item.peek(name) !== null);
      const [held, named] = HELD_BY_ITEM.find(([name]) => item.group(name) !== null) ?? [];
      return {
        key: null,
        name: (text === undefined ? item.group(held ?? '')?.peek(named ?? '') : item.text(text)) ?? '',
        line: item.line,
        attributes: {
          section: label,
          column,
          shows: text ?? held ?? null,
          behavior: item.text('behavior'),
          ...item.others(LAYOUT_LISTS),
        },
      };
    });
    all.push(...shown);
    sections.push({
      key: null,
      name: label ?? '',
      line: section.line,
      attributes: {
        style: section.text('style'),
        customLabel: section.flag('customLabel'),
        detailHeading: section.flag('detailHeading'),
        editHeading: section.flag('editHeading'),
        itemsInColumns: counts,
        ...section.others(LAYOUT_LISTS),
      },
    });
  }
  return [
    { name: 'layoutSections', items: sections },
    { name: 'layoutItems', items: all },
  ];
}

/** The layout of a quick action: its style, how many items each column holds, and the items. */
function layoutOfAction(facts: Facts): { readonly attributes: ShownAttributes; readonly sections: ShownSection[] } {
  const layout = facts.group('quickActionLayout');
  const { counts, shown } =
    layout === null
      ? { counts: [], shown: [] }
      : itemsInColumns(layout, 'quickActionLayoutColumns', 'quickActionLayoutItems', (item, column) => ({
          key: null,
          name: item.text('field') ?? '',
          line: item.line,
          attributes: { column, uiBehavior: item.text('uiBehavior'), ...item.others(OF_A_QUICK_ACTION) },
        }));
  return {
    attributes: {
      quickActionLayout:
        layout === null
          ? null
          : {
              layoutSectionStyle: layout.text('layoutSectionStyle'),
              itemsInColumns: counts,
              ...layout.others(OF_A_QUICK_ACTION),
            },
    },
    sections: [{ name: 'quickActionLayoutItems', items: shown }],
  };
}

/**
 * The objects a report type joins to its first one, each to the one before it, and its sections with their columns. A
 * column is in the section the answer names before it, which says how many columns it holds.
 */
function sectionsOfReportType(facts: Facts): ShownSection[] {
  const joins: ShownItem[] = [];
  for (let join = facts.group('join'); join !== null;) {
    const next = join.group('join');
    joins.push({
      key: null,
      name: join.text('relationship') ?? '',
      line: join.line,
      attributes: { outerJoin: join.flag('outerJoin'), ...join.others(OF_A_REPORT_TYPE, new Set(['join'])) },
    });
    join = next;
  }
  const sections: ShownItem[] = [];
  const columns: ShownItem[] = [];
  for (const section of facts.each('sections')) {
    const label = section.text('masterLabel');
    const held = section.each('columns');
    columns.push(
      ...held.map((column): ShownItem => ({
        key: null,
        name: column.text('field') ?? '',
        line: column.line,
        attributes: {
          section: label,
          table: column.text('table'),
          checkedByDefault: column.flag('checkedByDefault'),
          displayNameOverride: column.text('displayNameOverride'),
          ...column.others(OF_A_REPORT_TYPE),
        },
      })),
    );
    sections.push({
      key: null,
      name: label ?? '',
      line: section.line,
      attributes: { numberOfColumns: held.length, ...section.others(OF_A_REPORT_TYPE) },
    });
  }
  return [
    { name: 'joins', items: joins },
    { name: 'sections', items: sections },
    { name: 'columns', items: columns },
  ];
}

/**
 * The attachments of an email template. The content of one is the bytes of a file as a text, which is no fact about
 * the template: the answer says how long it is.
 */
const attachmentsOf = (facts: Facts): ShownSection => ({
  name: 'attachments',
  items: facts.each('attachments').map((attachment): ShownItem => {
    const content = attachment.written('content');
    return {
      key: null,
      name: attachment.text('name') ?? '',
      line: attachment.line,
      attributes: { contentLength: content === null ? null : content.length, ...attachment.others() },
    };
  }),
});

/** What a type shows that its table does not say: attributes and sections that are read before those of the table. */
function readByCode(
  type: string,
  facts: Facts,
  files: readonly string[],
  snapshot: SnapshotContents,
): { readonly attributes: ShownAttributes; readonly sections: ShownSection[]; readonly notShown?: NotShown | null } {
  if (type === 'Layout') return { attributes: {}, sections: sectionsOfLayout(facts) };
  if (type === 'QuickAction') return layoutOfAction(facts);
  if (type === 'ReportType') return { attributes: {}, sections: sectionsOfReportType(facts) };
  if (type === 'EmailTemplate') {
    // The body of a Visualforce template is markup, whose first tag says what the file of metadata does not.
    const body = saidByTemplateBody(facts.peek('type') === 'visualforce', files, snapshot);
    return { ...body, sections: [attachmentsOf(facts)] };
  }
  return { attributes: {}, sections: [] };
}

/** The value sets: the element that holds a value, and the attributes of the set. */
const VALUE_SETS: Readonly<Record<string, readonly [value: string, attributes: AttributeTable]>> = {
  GlobalValueSet: ['customValue', { masterLabel: text, description: text, sorted: flag }],
  StandardValueSet: ['standardValue', { sorted: flag, groupingStringEnum: text }],
};

/** The types with a view here. */
export const OTHER_TYPES: ReadonlySet<string> = new Set([...Object.keys(OTHER_VIEWS), ...Object.keys(VALUE_SETS)]);

/** The types whose sections hold components of their own, by the name of the section: the type of an entry. */
const HOLDS: Readonly<Record<string, Readonly<Record<string, string>>>> = { CustomLabels: { labels: 'CustomLabel' } };

/** What the name of a component says that its file does not. */
function saidByName(type: string, name: string): ShownAttributes {
  // The object whose records a layout shows, and that an action is of. A global action has no object.
  if (type === 'Layout') return { object: objectOfLayout(name) };
  if (type === 'QuickAction') return { object: name.includes('.') ? name.slice(0, name.indexOf('.')) : null };
  // A template lies in a folder, which its name starts with.
  if (type === 'EmailTemplate') return { folder: name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : null };
  return {};
}

/** Shows a component of one of the types with a table here. */
export function viewOfOther(
  type: string,
  { name, path }: ComponentToShow,
  files: readonly string[],
  facts: Facts,
  snapshot: SnapshotContents,
): ComponentView {
  facts.named(name);
  const first = saidByName(type, name ?? '');
  const set = VALUE_SETS[type];
  if (set !== undefined) {
    const [value, table] = set;
    const attributes = attributesBy(facts, table);
    const sections = [{ name: 'values', items: picklistValues(facts.each(value), [], true) }];
    return { file: path, line: facts.line, files, notShown: null, attributes, sections, elements: facts.rest() };
  }
  const own = readByCode(type, facts, files, snapshot);
  const byTable = viewBy(OTHER_VIEWS[type] ?? { attributes: {}, sections: {}, lists: NONE }, facts, path, files, first);
  const view: ComponentView = {
    ...byTable,
    notShown: own.notShown ?? null,
    attributes: { ...byTable.attributes, ...own.attributes },
    sections: [...own.sections, ...byTable.sections],
  };
  const held = HOLDS[type];
  if (held === undefined) return view;
  // An entry that is a component of its own has its key, where the snapshot knows it.
  return {
    ...view,
    sections: view.sections.map((section) => {
      const of = held[section.name];
      if (of === undefined) return section;
      const keyOf = (own: string): ComponentToShow | null => snapshot.component(buildKey({ type: of, fullName: own }));
      return { ...section, items: section.items.map((item) => ({ ...item, key: keyOf(item.name)?.key ?? null })) };
    }),
  };
}
