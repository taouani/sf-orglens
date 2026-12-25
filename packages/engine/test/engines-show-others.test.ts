/**
 * What is inside the types whose facts stand in their file one by one, and inside a component written in markup and code
 * (decision record 0243), read from files that a test writes: the forms the fixture project does not have, and the
 * tables of the views held against the Salesforce library.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { showComponent } from '../src/engines/show.ts';
import { ACCESS_VIEWS } from '../src/engines/view-access.ts';
import { MARKUP_TYPES } from '../src/engines/view-markup.ts';
import {
  HELD_BY_ITEM,
  OTHER_TYPES,
  OTHER_VIEWS,
  OWN_NAMES,
  SHOWN_BY_ITEM,
  VALUE_SETS,
} from '../src/engines/view-others.ts';
import type { ViewTable } from '../src/engines/view-table.ts';
import type { ComponentView } from '../src/engines/view.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { elementsOf, entryType, typesBelow } from './helpers/library-types.ts';
import { entries, held, said, saying, snapshot } from './helpers/views.ts';
import { xml } from './helpers/written-source.ts';

/** Shows a component of a type from the files of a test. The first file is the one that defines it. */
const show = (named: string, files: Readonly<Record<string, string | Uint8Array>>): ComponentView => {
  const [path = ''] = Object.keys(files);
  const component = held(named, path);
  return showComponent(component, snapshot(files, [component]), null);
};

const entry = (list: string, ...inside: string[]): string => `<${list}>${inside.join('')}</${list}>`;
const of = (name: string, value: string | number | boolean): string => `<${name}>${String(value)}</${name}>`;
const names = (view: ComponentView, section: string): string[] =>
  (view.sections.find((one) => one.name === section)?.items ?? []).map((item) => item.name);

describe('what gives access', () => {
  it('lists every entry of a profile as its file says it, also one that gives nothing', () => {
    const view = show('Profile:Clerks', {
      'profiles/Clerks.profile-meta.xml': xml(
        'Profile',
        of('custom', true),
        of('userLicense', 'Salesforce'),
        entry('objectPermissions', of('object', 'Stall__c'), of('allowRead', true), of('allowEdit', false)),
        entry('fieldPermissions', of('field', 'Stall__c.Hatch__c'), of('readable', false), of('editable', false)),
        entry('layoutAssignments', of('layout', 'Stall__c-Stall Layout')),
        entry('layoutAssignments', of('layout', 'Stall__c-Stall Layout'), of('recordType', 'Stall__c.Awning')),
        entry('loginIpRanges', of('startAddress', '10.0.0.1'), of('endAddress', '10.0.0.9')),
        entry('loginFlows', of('friendlyName', 'Greeting'), of('flow', 'Gate_Open'), of('flowType', 'UI')),
        entry('loginHours', of('mondayStart', 480), of('mondayEnd', 1080)),
        entry(
          'categoryGroupVisibilities',
          of('dataCategoryGroup', 'Timber'),
          of('visibility', 'CUSTOM'),
          of('dataCategories', 'Birch'),
        ),
        entry(
          'profileActionOverrides',
          of('actionName', 'View'),
          of('pageOrSobjectType', 'Stall__c'),
          of('type', 'Flexipage'),
        ),
        entry('userPermissions', of('name', 'ViewSetup'), of('enabled', true)),
        entry('externalDataSourceAccesses', of('externalDataSource', 'Larder'), of('enabled', true)),
        // The name of the profile, which the answer has already, is no element of it.
        of('fullName', 'Clerks'),
      ),
    });
    expect(saying(view.attributes)).toEqual({
      userLicense: 'Salesforce',
      custom: true,
      loginHours: { mondayStart: '480', mondayEnd: '1080' },
    });
    expect(entries(view, 'objectPermissions')).toEqual([
      { line: 5, name: 'Stall__c', allowRead: true, allowEdit: false },
    ]);
    expect(entries(view, 'fieldPermissions')).toEqual([
      { line: 6, name: 'Stall__c.Hatch__c', readable: false, editable: false },
    ]);
    expect(entries(view, 'layoutAssignments')).toEqual([
      { line: 7, name: 'Stall__c-Stall Layout' },
      { line: 8, name: 'Stall__c-Stall Layout', recordType: 'Stall__c.Awning' },
    ]);
    expect(entries(view, 'loginIpRanges')).toEqual([{ line: 9, name: '10.0.0.1', endAddress: '10.0.0.9' }]);
    expect(entries(view, 'loginFlows')).toEqual([{ line: 10, name: 'Greeting', flowType: 'UI', flow: 'Gate_Open' }]);
    expect(entries(view, 'categoryGroupVisibilities')).toEqual([
      { line: 12, name: 'Timber', visibility: 'CUSTOM', dataCategories: ['Birch'] },
    ]);
    expect(entries(view, 'profileActionOverrides')).toEqual([
      { line: 13, name: 'View', pageOrSobjectType: 'Stall__c', type: 'Flexipage' },
    ]);
    expect(entries(view, 'userPermissions')).toEqual([{ line: 14, name: 'ViewSetup', enabled: true }]);
    expect(entries(view, 'externalDataSourceAccesses')).toEqual([{ line: 15, name: 'Larder', enabled: true }]);
    expect(view.elements).toEqual([]);
    // The same sections for every profile, also those its file does not have, and none that only a permission set has.
    expect(view.sections.map((one) => one.name)).toEqual(Object.keys(ACCESS_VIEWS['Profile']?.sections ?? {}));
    expect(view.sections.map((one) => one.name)).not.toContain('tabSettings');
  });

  it('shows what an entry says beside what its table names, and what it cannot read as a fact', () => {
    const view = show('PermissionSet:Keepers', {
      'permissionsets/Keepers.permissionset-meta.xml': xml(
        'PermissionSet',
        of('label', 'Keepers'),
        of('hasActivationRequired', 'perhaps'),
        entry('objectPermissions', of('object', 'Stall__c'), of('allowRead', 'yes'), of('shade', 'dark')),
        entry('tabSettings', of('tab', 'Stall__c'), of('visibility', 'Visible')),
        entry('classAccesses', of('apexClass', 'Tally'), of('enabled', true), of('enabled', false)),
        entry('awnings', of('name', 'Awning'), of('open', true)),
        entry('awnings', of('name', 'Bell')),
      ),
    });
    expect(saying(view.attributes)).toEqual({ label: 'Keepers' });
    // A flag that is no flag stays as the file writes it, and so does a fact the file gives twice.
    expect(entries(view, 'objectPermissions')).toEqual([
      { line: 5, name: 'Stall__c', allowRead: 'yes', shade: 'dark' },
    ]);
    expect(entries(view, 'classAccesses')).toEqual([{ line: 7, name: 'Tally', enabled: [true, false] }]);
    expect(entries(view, 'tabSettings')).toEqual([{ line: 6, name: 'Stall__c', visibility: 'Visible' }]);
    // A list the view does not know is with what else the file says.
    expect(said(view.elements)).toEqual([
      'hasActivationRequired=perhaps',
      'awnings(name=Awning open=true)',
      'awnings(name=Bell)',
    ]);
    expect(view.sections.map((one) => one.name)).not.toContain('layoutAssignments');
  });

  it('shows what a muting permission set names, and the sets of a group', () => {
    const muting = show('MutingPermissionSet:Hush', {
      'mutingpermissionsets/Hush.mutingpermissionset-meta.xml': xml(
        'MutingPermissionSet',
        of('label', 'Hush'),
        entry('userPermissions', of('name', 'ViewSetup'), of('enabled', true)),
      ),
    });
    expect(saying(muting.attributes)).toEqual({ label: 'Hush' });
    expect(entries(muting, 'userPermissions')).toEqual([{ line: 4, name: 'ViewSetup', enabled: true }]);

    const group = show('PermissionSetGroup:Crew', {
      'permissionsetgroups/Crew.permissionsetgroup-meta.xml': xml(
        'PermissionSetGroup',
        of('label', 'Crew'),
        of('status', 'Outdated'),
        of('permissionSets', 'Keepers'),
        of('permissionSets', 'Clerks_Extra'),
        of('mutingPermissionSets', 'Hush'),
      ),
    });
    expect(saying(group.attributes)).toEqual({
      label: 'Crew',
      status: 'Outdated',
      permissionSets: ['Keepers', 'Clerks_Extra'],
      mutingPermissionSets: ['Hush'],
    });
    expect(group.sections).toEqual([]);
    expect(group.elements).toEqual([]);
  });
});

describe('what is inside a page layout', () => {
  const item = (...inside: string[]): string => entry('layoutItems', ...inside);
  const view = show('Layout:Stall__c-Stall Layout', {
    'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
      'Layout',
      of('excludeButtons', 'Submit'),
      of('customButtons', 'Stamp'),
      entry(
        'layoutSections',
        of('label', 'Twin'),
        of('style', 'TwoColumnsLeftToRight'),
        of('detailHeading', true),
        entry(
          'layoutColumns',
          item(of('behavior', 'Required'), of('field', 'Name')),
          item(of('emptySpace', true)),
          item(of('customLink', 'Print_Slip')),
        ),
        entry('layoutColumns', item(of('component', 'sfa:socialPanel'), of('height', 240))),
      ),
      entry(
        'layoutSections',
        of('label', 'Twin'),
        of('style', 'OneColumn'),
        entry(
          'layoutColumns',
          of('reserved', 'later'),
          item(entry('reportChartComponent', of('reportName', 'Stalls_By_Month'), of('cacheData', true))),
          item(of('canvas', 'Ledger_Canvas')),
          item(of('scontrol', 'Old_Totals'), of('showLabel', false)),
        ),
      ),
      entry('layoutSections', of('style', 'CustomLinks'), entry('layoutColumns'), entry('layoutColumns')),
      entry(
        'relatedLists',
        of('relatedList', 'Crate__c.Stall__c'),
        of('fields', 'NAME'),
        of('fields', 'Kind__c'),
        of('sortField', 'Kind__c'),
        of('sortOrder', 'Asc'),
        of('excludeButtons', 'New'),
        of('customButtons', 'Tidy'),
      ),
      entry('quickActionList', entry('quickActionListItems', of('quickActionName', 'Stall__c.Sweep'))),
      entry(
        'platformActionList',
        of('actionListContext', 'Record'),
        entry(
          'platformActionListItems',
          of('actionName', 'Edit'),
          of('actionType', 'StandardButton'),
          of('sortOrder', 0),
        ),
      ),
      entry('summaryLayout', of('masterLabel', 'Crest'), of('sizeX', 4)),
    ),
  });

  it('gives the sections with how many items each of their columns holds, also two of one label', () => {
    expect(entries(view, 'layoutSections')).toEqual([
      { line: 5, name: 'Twin', style: 'TwoColumnsLeftToRight', detailHeading: true, itemsInColumns: [3, 1] },
      // A column that says more than its items keeps what it says.
      { line: 6, name: 'Twin', style: 'OneColumn', itemsInColumns: [3], layoutColumns: [{ reserved: 'later' }] },
      { line: 7, name: '', style: 'CustomLinks', itemsInColumns: [0, 0] },
    ]);
  });

  it('says what a column says beside its items at the place of the column', () => {
    const columns = show('Layout:Stall__c-Stall Layout', {
      'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
        'Layout',
        entry(
          'layoutSections',
          of('label', 'Twin'),
          entry('layoutColumns', item(of('field', 'Name')), of('reserved', 'later'), of('fields', 'Due__c')),
          entry('layoutColumns'),
          `<layoutColumns side="left">${item(of('field', 'Kind__c'))}</layoutColumns>`,
        ),
        entry(
          'layoutSections',
          of('label', 'Bare'),
          entry('layoutColumns', item(of('field', 'Due__c'))),
          '<layoutColumns/>',
        ),
      ),
    });
    expect(entries(columns, 'layoutSections')).toEqual([
      // An entry for each column, so that the second column is not taken for the third.
      {
        line: 3,
        name: 'Twin',
        itemsInColumns: [1, 0, 1],
        // What a layout can say more than once is a list also where a column says it once.
        layoutColumns: [{ reserved: 'later', fields: ['Due__c'] }, {}, { side: 'left' }],
      },
      // Where no column says more than its items, nothing is said of the columns.
      { line: 4, name: 'Bare', itemsInColumns: [1, 0] },
    ]);
    expect(entries(columns, 'layoutItems')).toMatchObject([
      { name: 'Name', column: 1 },
      { name: 'Kind__c', column: 3 },
      { name: 'Due__c', column: 1 },
    ]);
    expect(columns.elements).toEqual([]);

    const action = show('QuickAction:Stall__c.Sweep', {
      'quickActions/Stall__c.Sweep.quickAction-meta.xml': xml(
        'QuickAction',
        entry(
          'quickActionLayout',
          entry('quickActionLayoutColumns', entry('quickActionLayoutItems', of('field', 'Kind__c'))),
          '<quickActionLayoutColumns side="right"/>',
        ),
      ),
    });
    expect(action.attributes['quickActionLayout']).toEqual({
      layoutSectionStyle: null,
      itemsInColumns: [1, 0],
      quickActionLayoutColumns: [{}, { side: 'right' }],
    });
    expect(action.elements).toEqual([]);

    // The name of the columns is one the answer says something of its own under. What the tag of a section writes
    // under it is no list of the columns, and is kept apart whether or not a column says more than its items.
    const tagged = show('Layout:Stall__c-Stall Layout', {
      'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
        'Layout',
        `<layoutSections layoutColumns="3">${of('label', 'Bare')}${entry('layoutColumns', item(of('field', 'Name')))}</layoutSections>`,
        `<layoutSections layoutColumns="3">${of('label', 'Twin')}<layoutColumns side="left"/></layoutSections>`,
      ),
    });
    expect(entries(tagged, 'layoutSections')).toEqual([
      { line: 3, name: 'Bare', itemsInColumns: [1], '(written)': { layoutColumns: ['3'] } },
      {
        line: 4,
        name: 'Twin',
        itemsInColumns: [0],
        layoutColumns: [{ side: 'left' }],
        '(written)': { layoutColumns: ['3'] },
      },
    ]);
    const taggedAction = (...columns: string[]): unknown =>
      show('QuickAction:Stall__c.Sweep', {
        'quickActions/Stall__c.Sweep.quickAction-meta.xml': xml(
          'QuickAction',
          `<quickActionLayout quickActionLayoutColumns="3">${columns.join('')}</quickActionLayout>`,
        ),
      }).attributes['quickActionLayout'] ?? null;
    expect(taggedAction('<quickActionLayoutColumns/>')).toEqual({
      layoutSectionStyle: null,
      itemsInColumns: [0],
      '(written)': { quickActionLayoutColumns: ['3'] },
    });
    expect(taggedAction('<quickActionLayoutColumns side="right"/>')).toEqual({
      layoutSectionStyle: null,
      itemsInColumns: [0],
      quickActionLayoutColumns: [{ side: 'right' }],
      '(written)': { quickActionLayoutColumns: ['3'] },
    });
  });

  it('gives each item with its section, its column and what it shows', () => {
    expect(entries(view, 'layoutItems')).toEqual([
      { line: 5, name: 'Name', section: 'Twin', column: 1, shows: 'field', behavior: 'Required' },
      { line: 5, name: '', section: 'Twin', column: 1, emptySpace: true },
      { line: 5, name: 'Print_Slip', section: 'Twin', column: 1, shows: 'customLink' },
      { line: 5, name: 'sfa:socialPanel', section: 'Twin', column: 2, shows: 'component', height: '240' },
      {
        line: 6,
        name: 'Stalls_By_Month',
        section: 'Twin',
        column: 1,
        shows: 'reportChartComponent',
        // The element that names the item is its name, and is not said a second time.
        reportChartComponent: { cacheData: true },
      },
      { line: 6, name: 'Ledger_Canvas', section: 'Twin', column: 1, shows: 'canvas' },
      { line: 6, name: 'Old_Totals', section: 'Twin', column: 1, shows: 'scontrol', showLabel: false },
    ]);
  });

  it('gives the related lists, the actions and the buttons, and what else the file says', () => {
    expect(saying(view.attributes)).toEqual({
      object: 'Stall__c',
      customButtons: ['Stamp'],
      excludeButtons: ['Submit'],
      platformActionList: { actionListContext: 'Record' },
    });
    expect(entries(view, 'relatedLists')).toEqual([
      {
        line: 8,
        name: 'Crate__c.Stall__c',
        fields: ['NAME', 'Kind__c'],
        sortField: 'Kind__c',
        sortOrder: 'Asc',
        customButtons: ['Tidy'],
        excludeButtons: ['New'],
      },
    ]);
    expect(entries(view, 'quickActionListItems')).toEqual([{ line: 9, name: 'Stall__c.Sweep' }]);
    expect(entries(view, 'platformActionListItems')).toEqual([
      { line: 10, name: 'Edit', actionType: 'StandardButton', sortOrder: 0 },
    ]);
    expect(said(view.elements)).toEqual(['summaryLayout(masterLabel=Crest sizeX=4)']);
  });

  it('names the object of a layout by its name, and none for a layout of no object', () => {
    const global = show('Layout:Global-Global Layout', {
      'layouts/Global-Global Layout.layout-meta.xml': xml('Layout', of('showEmailCheckbox', false)),
    });
    expect(global.attributes).toMatchObject({ object: null, showEmailCheckbox: false, platformActionList: null });
    expect(global.sections.map((one) => [one.name, one.items.length])).toEqual([
      ['layoutSections', 0],
      ['layoutItems', 0],
      ['relatedLists', 0],
      ['quickActionListItems', 0],
      ['platformActionListItems', 0],
    ]);
  });
});

describe('what is inside a report type, a quick action and an email template', () => {
  it('gives the objects a report type joins, each to the one before, and its columns by section', () => {
    const column = (field: string, table: string, more = ''): string =>
      entry('columns', of('checkedByDefault', false), of('field', field), of('table', table), more);
    const view = show('ReportType:Stalls_With_Crates', {
      'reportTypes/Stalls_With_Crates.reportType-meta.xml': xml(
        'ReportType',
        of('baseObject', 'Stall__c'),
        of('deployed', false),
        entry(
          'join',
          of('outerJoin', false),
          of('relationship', 'Crates__r'),
          entry('join', of('outerJoin', true), of('relationship', 'Planks__r')),
        ),
        entry('sections', of('masterLabel', 'Stalls'), column('Name', 'Stall__c')),
        entry(
          'sections',
          of('masterLabel', 'Stalls'),
          column('Kind__c', 'Stall__c.Crates__r', of('displayNameOverride', 'Kind of crate')),
          column('Name', 'Stall__c.Crates__r.Planks__r'),
        ),
        entry('sections', of('masterLabel', 'Bare')),
      ),
    });
    expect(saying(view.attributes)).toEqual({ baseObject: 'Stall__c', deployed: false });
    expect(entries(view, 'joins')).toEqual([
      { line: 5, name: 'Crates__r', outerJoin: false },
      { line: 5, name: 'Planks__r', outerJoin: true },
    ]);
    expect(entries(view, 'sections')).toEqual([
      { line: 6, name: 'Stalls', numberOfColumns: 1 },
      { line: 7, name: 'Stalls', numberOfColumns: 2 },
      { line: 8, name: 'Bare', numberOfColumns: 0 },
    ]);
    expect(entries(view, 'columns')).toEqual([
      { line: 6, name: 'Name', section: 'Stalls', table: 'Stall__c', checkedByDefault: false },
      {
        line: 7,
        name: 'Kind__c',
        section: 'Stalls',
        table: 'Stall__c.Crates__r',
        checkedByDefault: false,
        displayNameOverride: 'Kind of crate',
      },
      { line: 7, name: 'Name', section: 'Stalls', table: 'Stall__c.Crates__r.Planks__r', checkedByDefault: false },
    ]);
    expect(view.elements).toEqual([]);
  });

  it('gives the layout of a quick action by its columns, and the object of an action by its name', () => {
    const view = show('QuickAction:Stall__c.Sweep', {
      'quickActions/Stall__c.Sweep.quickAction-meta.xml': xml(
        'QuickAction',
        of('type', 'Update'),
        entry(
          'quickActionLayout',
          of('layoutSectionStyle', 'TwoColumnsLeftToRight'),
          entry('quickActionLayoutColumns', entry('quickActionLayoutItems', of('emptySpace', true))),
          entry(
            'quickActionLayoutColumns',
            entry('quickActionLayoutItems', of('field', 'Kind__c'), of('uiBehavior', 'Readonly')),
          ),
        ),
        entry('fieldOverrides', of('field', 'Shop_Password__c'), of('literalValue', 'abc')),
        entry('fieldOverrides', of('field', 'Kind__c'), of('formula', '"Late"')),
      ),
    });
    expect(saying(view.attributes)).toEqual({
      object: 'Stall__c',
      type: 'Update',
      quickActionLayout: { layoutSectionStyle: 'TwoColumnsLeftToRight', itemsInColumns: [1, 1] },
    });
    expect(entries(view, 'quickActionLayoutItems')).toEqual([
      { line: 4, name: '', column: 1, emptySpace: true },
      { line: 4, name: 'Kind__c', column: 2, uiBehavior: 'Readonly' },
    ]);
    // A value of a field that is named like a secret is masked.
    expect(entries(view, 'fieldOverrides')).toEqual([
      { line: 5, name: 'Shop_Password__c', literalValue: '[REDACTED]' },
      { line: 6, name: 'Kind__c', formula: '"Late"' },
    ]);

    const global = show('QuickAction:Sweep_All', {
      'quickActions/Sweep_All.quickAction-meta.xml': xml(
        'QuickAction',
        of('type', 'Flow'),
        of('flowDefinition', 'Sweep'),
      ),
    });
    expect(saying(global.attributes)).toEqual({ type: 'Flow', flowDefinition: 'Sweep' });
    expect(global.attributes).toMatchObject({ object: null, quickActionLayout: null });
  });

  it('says how long the content of an attachment of a template is, and not the content', () => {
    const view = show('EmailTemplate:Jottings/Howdy', {
      'email/Jottings/Howdy.email-meta.xml': xml(
        'EmailTemplate',
        of('name', 'Howdy'),
        of('type', 'text'),
        of('available', true),
        entry('attachments', of('name', 'slip.txt'), of('content', ' QUJD\nREVG ')),
      ),
      'email/Jottings/Howdy.email': 'Hello {!Contact.Name}',
    });
    expect(saying(view.attributes)).toEqual({ folder: 'Jottings', name: 'Howdy', type: 'text', available: true });
    expect(entries(view, 'attachments')).toEqual([{ line: 6, name: 'slip.txt', contentLength: 11 }]);
    expect(view.elements).toEqual([]);
    expect(view.notShown).toBeNull();
    // The folder is what stands before the name, also where it lies in another folder.
    const inner = show('EmailTemplate:Jottings/Later/Howdy', {
      'email/Jottings/Later/Howdy.email-meta.xml': xml('EmailTemplate', of('name', 'Howdy')),
    });
    expect(inner.attributes).toMatchObject({ folder: 'Jottings/Later', name: 'Howdy' });
  });

  it('reads whom a Visualforce template is sent to and what it is about in the first tag of its body', () => {
    const meta = xml('EmailTemplate', of('name', 'Slip'), of('type', 'visualforce'));
    const shown = (body: string | Uint8Array): ComponentView =>
      show('EmailTemplate:Jottings/Slip', {
        'email/Jottings/Slip.email-meta.xml': meta,
        'email/Jottings/Slip.email': body,
      });
    const view = shown(
      '<!-- a slip -->\n<messaging:emailTemplate subject="Slip" RecipientType="Contact" relatedToType="Stall__c">\n</messaging:emailTemplate>',
    );
    expect(view.attributes).toMatchObject({ recipientType: 'Contact', relatedToType: 'Stall__c' });
    expect(view.notShown).toBeNull();
    // The name of the tag is compared without case, as those of its attributes are.
    expect(shown('<Messaging:EmailTemplate recipienttype="Lead"/>').attributes).toMatchObject({
      recipientType: 'Lead',
      relatedToType: null,
    });
    // A body that starts with another tag, and one of a template of another kind, says neither.
    expect(shown('<p recipientType="Contact"/>').attributes).toMatchObject({
      recipientType: null,
      relatedToType: null,
    });
    const text = show('EmailTemplate:Jottings/Slip', {
      'email/Jottings/Slip.email-meta.xml': xml('EmailTemplate', of('name', 'Slip'), of('type', 'text')),
      'email/Jottings/Slip.email': '<messaging:emailTemplate recipientType="Contact" relatedToType="Stall__c"/>',
    });
    expect(text.attributes).toMatchObject({ recipientType: null, relatedToType: null });
    const hidden = shown('(hidden)');
    expect(hidden.attributes).toMatchObject({ recipientType: null, relatedToType: null });
    expect(hidden.notShown).toMatchObject({ reason: 'code-hidden' });
    expect(shown(Uint8Array.of(0x3c, 0xff, 0xfe)).notShown).toMatchObject({ reason: 'not-read' });
  });
});

describe('what is inside an application, a credential, the labels and a value set', () => {
  it('gives the overrides of an application, of every user and of a profile, and the tabs of a console', () => {
    const override = (list: string, ...more: string[]): string =>
      entry(list, of('actionName', 'View'), of('content', 'Stall_Page'), of('pageOrSobjectType', 'Stall__c'), ...more);
    const view = show('CustomApplication:Bazaar', {
      'applications/Bazaar.app-meta.xml': xml(
        'CustomApplication',
        of('label', 'Bazaar'),
        of('tabs', 'Stall__c'),
        of('tabs', 'standard-Account'),
        of('utilityBar', 'Bazaar_UtilityBar'),
        entry('brand', of('headerColor', '#0070D2'), of('shouldOverrideOrgTheme', false)),
        override('actionOverrides', of('type', 'Flexipage'), of('skipRecordTypeSelect', false)),
        override('profileActionOverrides', of('profile', 'Clerks'), of('recordType', 'Stall__c.Awning')),
        entry('workspaceConfig', entry('mappings', of('tab', 'Crate__c'), of('fieldName', 'Stall__c'))),
        entry('preferences', of('enableKeyboardShortcuts', true)),
      ),
    });
    expect(saying(view.attributes)).toEqual({
      label: 'Bazaar',
      tabs: ['Stall__c', 'standard-Account'],
      utilityBar: 'Bazaar_UtilityBar',
      brand: { headerColor: '#0070D2', shouldOverrideOrgTheme: false },
    });
    expect(entries(view, 'actionOverrides')).toEqual([
      {
        line: 8,
        name: 'View',
        pageOrSobjectType: 'Stall__c',
        type: 'Flexipage',
        content: 'Stall_Page',
        skipRecordTypeSelect: false,
      },
    ]);
    expect(entries(view, 'profileActionOverrides')).toEqual([
      {
        line: 9,
        name: 'View',
        profile: 'Clerks',
        pageOrSobjectType: 'Stall__c',
        recordType: 'Stall__c.Awning',
        content: 'Stall_Page',
      },
    ]);
    expect(entries(view, 'mappings')).toEqual([{ line: 10, name: 'Crate__c', fieldName: 'Stall__c' }]);
    expect(said(view.elements)).toEqual(['preferences(enableKeyboardShortcuts=true)']);
  });

  it('masks what a credential keeps under a name of a secret, in either form of its file', () => {
    const parameter = (name: string, type: string, value: string): string =>
      entry(
        'namedCredentialParameters',
        of('parameterName', name),
        of('parameterType', type),
        of('parameterValue', value),
      );
    const newer = show('NamedCredential:Ledger', {
      'namedCredentials/Ledger.namedCredential-meta.xml': xml(
        'NamedCredential',
        of('label', 'Ledger'),
        of('namedCredentialType', 'SecuredEndpoint'),
        parameter('Url', 'Url', 'https://ledger.example.com'),
        parameter('ApiToken', 'HttpHeader', 'abc'),
      ),
    });
    expect(entries(newer, 'namedCredentialParameters')).toEqual([
      { line: 5, name: 'Url', parameterType: 'Url', parameterValue: 'https://ledger.example.com' },
      { line: 6, name: 'ApiToken', parameterType: 'HttpHeader', parameterValue: '[REDACTED]' },
    ]);

    const older = show('NamedCredential:Old_Ledger', {
      'namedCredentials/Old_Ledger.namedCredential-meta.xml': xml(
        'NamedCredential',
        of('endpoint', 'https://ledger.example.com'),
        of('principalType', 'NamedUser'),
        of('protocol', 'Password'),
        of('username', 'clerk'),
        of('password', 'abc'),
      ),
    });
    expect(saying(older.attributes)).toEqual({
      endpoint: 'https://ledger.example.com',
      principalType: 'NamedUser',
      protocol: 'Password',
      username: 'clerk',
      password: '[REDACTED]',
    });

    const external = show('ExternalCredential:Ledger_Auth', {
      'externalCredentials/Ledger_Auth.externalCredential-meta.xml': xml(
        'ExternalCredential',
        of('authenticationProtocol', 'Custom'),
        entry(
          'externalCredentialParameters',
          of('parameterName', 'Clerk'),
          of('parameterType', 'NamedPrincipal'),
          of('sequenceNumber', 2),
        ),
      ),
    });
    expect(saying(external.attributes)).toEqual({ authenticationProtocol: 'Custom' });
    expect(entries(external, 'externalCredentialParameters')).toEqual([
      { line: 4, name: 'Clerk', parameterType: 'NamedPrincipal', sequenceNumber: 2 },
    ]);
  });

  it('gives each label of the file of the labels, with its key where the snapshot knows it', () => {
    const file = 'labels/CustomLabels.labels-meta.xml';
    const label = (name: string, value: string): string =>
      entry('labels', of('fullName', name), of('language', 'en_US'), of('protected', true), of('value', value));
    const files = { [file]: xml('CustomLabels', label('Shut_Out', 'Closed'), label('Soon', 'Opens soon')) };
    const whole = held('CustomLabels:CustomLabels', file);
    const known = held('CustomLabel:Shut_Out', file);
    const view = showComponent(whole, snapshot(files, [whole, known]), null);
    expect(view.sections.map((one) => one.items.map((item) => [item.key, item.name, item.line]))).toEqual([
      [
        ['CustomLabel:shut_out', 'Shut_Out', 3],
        [null, 'Soon', 4],
      ],
    ]);
    expect(entries(view, 'labels')[1]).toEqual({
      line: 4,
      name: 'Soon',
      language: 'en_US',
      value: 'Opens soon',
      protected: true,
    });
    // A label alone says the same, as attributes.
    const alone = showComponent(known, snapshot(files, [whole, known]), null);
    expect(saying(alone.attributes)).toEqual({ language: 'en_US', value: 'Closed', protected: true });
    expect(alone).toMatchObject({ line: 3, sections: [], elements: [], notShown: null });
    // A label the file does not hold: the snapshot can know one that a newer file lost.
    expect(showComponent(held('CustomLabel:Later', file), snapshot(files), null).notShown).toEqual({
      reason: 'not-found',
      message: `${file} holds no CustomLabel of the name Later.`,
    });
  });

  it('gives the values of a value set, of the org and of Salesforce, and what a custom permission needs', () => {
    const value = (list: string, name: string, more = ''): string =>
      entry(list, of('fullName', name), of('default', false), of('label', name), more);
    const own = show('GlobalValueSet:Bench_Kind', {
      'globalValueSets/Bench_Kind.globalValueSet-meta.xml': xml(
        'GlobalValueSet',
        of('masterLabel', 'Bench Kind'),
        of('sorted', true),
        value('customValue', 'Oak_Tree', of('isActive', false)),
        value('customValue', 'Birch', of('controllingFieldValues', 'Oak_Tree')),
      ),
    });
    expect(saying(own.attributes)).toEqual({ masterLabel: 'Bench Kind', sorted: true });
    // No field controls the values of a set that is shown alone, so nothing is said of that, and a value keeps what
    // its file says of it in the words of a field.
    expect(own.sections.map((one) => one.items.map((item) => item.attributes))).toEqual([
      [
        { label: 'Oak_Tree', default: false, isActive: false },
        { label: 'Birch', default: false, isActive: null, controllingFieldValues: 'Oak_Tree' },
      ],
    ]);
    expect(names(own, 'values')).toEqual(['Oak_Tree', 'Birch']);
    // So a value of such a set says nothing of its own under the name that says when a value of a field can be
    // chosen: what a file writes there is a fact of the file as any other.
    const written = show('GlobalValueSet:Bench_Kind', {
      'globalValueSets/Bench_Kind.globalValueSet-meta.xml': xml(
        'GlobalValueSet',
        value('customValue', 'Birch', of('controlledBy', 'hand')),
      ),
    });
    expect(entries(written, 'values')).toEqual([
      { line: 3, name: 'Birch', label: 'Birch', default: false, controlledBy: 'hand' },
    ]);

    const standard = show('StandardValueSet:LeadSource', {
      'standardValueSets/LeadSource.standardValueSet-meta.xml': xml(
        'StandardValueSet',
        of('sorted', false),
        value('standardValue', 'Web', of('converted', true)),
      ),
    });
    expect(saying(standard.attributes)).toEqual({ sorted: false });
    expect(entries(standard, 'values')).toEqual([
      { line: 4, name: 'Web', label: 'Web', default: false, converted: true },
    ]);

    const permission = show('CustomPermission:Open_Gate', {
      'customPermissions/Open_Gate.customPermission-meta.xml': xml(
        'CustomPermission',
        of('label', 'Open Gate'),
        of('isLicensed', false),
        entry('requiredPermission', of('customPermission', 'Keep_Gate'), of('dependency', true)),
      ),
    });
    expect(saying(permission.attributes)).toEqual({
      label: 'Open Gate',
      isLicensed: false,
      requiredPermission: [{ customPermission: 'Keep_Gate', dependency: true }],
    });
  });
});

describe('what is inside a Lightning web component', () => {
  const META = 'lwc/stallCard/stallCard.js-meta.xml';
  const meta = xml(
    'LightningComponentBundle',
    of('apiVersion', '65.0'),
    of('isExposed', true),
    entry('targets', of('target', 'lightning__RecordPage'), of('target', 'lightning__FlowScreen')),
    entry(
      'targetConfigs',
      '<targetConfig targets="lightning__RecordPage">' +
        '<property name="heading" type="String" label="Heading" default="Stalls" required="true"/>' +
        '<property name="apiToken" type="String" default="abc" placeholder="none"/>' +
        '<objects><object>Stall__c</object><object>Crate__c</object></objects>' +
        '<supportedFormFactors><supportedFormFactor type="Large"/><supportedFormFactor type="Small"/></supportedFormFactors>' +
        '</targetConfig>',
      '<targetConfig targets="lightning__FlowScreen" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        '<property name="rows" type="Integer" min="1" role="inputOnly"/>' +
        '<property name="shade" type="Boolean" required="false"/>' +
        '<property name="width" type="Integer" required="sometimes"/>' +
        '<propertyType name="T" extends="SObject" label="Kind"/>' +
        '</targetConfig>',
    ),
    entry('capabilities', of('capability', 'lightningCommunity__RelaxedCSP')),
  );

  it('gives where it can be used and what can be set there, from the attributes of the tags', () => {
    const view = show('LightningComponentBundle:stallCard', { [META]: meta });
    expect(saying(view.attributes)).toEqual({
      apiVersion: '65.0',
      isExposed: true,
      targets: ['lightning__RecordPage', 'lightning__FlowScreen'],
      capabilities: ['lightningCommunity__RelaxedCSP'],
    });
    expect(entries(view, 'targetConfigs')).toEqual([
      {
        line: 6,
        name: 'lightning__RecordPage',
        objects: ['Stall__c', 'Crate__c'],
        supportedFormFactors: ['Large', 'Small'],
      },
      {
        line: 6,
        name: 'lightning__FlowScreen',
        propertyType: { name: 'T', extends: 'SObject', label: 'Kind' },
      },
    ]);
    expect(entries(view, 'properties')).toEqual([
      {
        line: 6,
        name: 'heading',
        targets: 'lightning__RecordPage',
        type: 'String',
        label: 'Heading',
        default: 'Stalls',
        required: true,
      },
      // The default of a property that is named like a secret is masked, and what else its tag says is kept.
      {
        line: 6,
        name: 'apiToken',
        targets: 'lightning__RecordPage',
        type: 'String',
        default: '[REDACTED]',
        placeholder: 'none',
      },
      { line: 6, name: 'rows', targets: 'lightning__FlowScreen', type: 'Integer', min: '1', role: 'inputOnly' },
      // Whether a property is required is a flag, and a text where the file writes neither `true` nor `false`.
      { line: 6, name: 'shade', targets: 'lightning__FlowScreen', type: 'Boolean', required: false },
      { line: 6, name: 'width', targets: 'lightning__FlowScreen', type: 'Integer', required: 'sometimes' },
    ]);
    expect(view.elements).toEqual([]);
    expect(view.notShown).toBeNull();
  });

  it('lists the modules its code imports and the components its templates hold, with the file and the line', () => {
    const view = show('LightningComponentBundle:stallCard', {
      [META]: meta,
      'lwc/stallCard/stallCard.js':
        "import { LightningElement } from 'lwc';\n// import x from 'no';\nimport rows from '@salesforce/apex/Tally.rows';\n",
      'lwc/stallCard/helper.js': "export { sum } from './sums';\n",
      'lwc/stallCard/__tests__/stallCard.test.js': "import { createElement } from 'lwc';\n",
      'lwc/stallCard/stallCard.html':
        '<template>\n<c-stall-row></c-stall-row>\n<lightning-card>\n<c-stall-row></c-stall-row>\n</lightning-card>\n<svg><font-face/></svg>\n<p>none</p>\n</template>',
      'lwc/stallCard/stallCard.css': 'c-stall-row { color: red; }',
    });
    const helper = { line: null, file: 'lwc/stallCard/helper.js' };
    const code = { line: null, file: 'lwc/stallCard/stallCard.js' };
    const template = { line: null, file: 'lwc/stallCard/stallCard.html' };
    expect(entries(view, 'imports')).toEqual([
      { ...helper, name: './sums', fileLine: 1 },
      { ...code, name: 'lwc', fileLine: 1 },
      { ...code, name: '@salesforce/apex/Tally.rows', fileLine: 3 },
    ]);
    expect(entries(view, 'components')).toEqual([
      { ...template, name: 'c-stall-row', fileLine: 2, times: 2 },
      { ...template, name: 'lightning-card', fileLine: 3, times: 1 },
    ]);
    expect(view.notShown).toBeNull();
  });

  it('says what it does not list: a file whose content is hidden, and what a reader does not read', () => {
    const hidden = show('LightningComponentBundle:stallCard', {
      [META]: meta,
      'lwc/stallCard/stallCard.js': '(hidden)',
      'lwc/stallCard/stallCard.html': '(hidden)\n',
    });
    expect(hidden.notShown).toEqual({
      reason: 'code-hidden',
      message:
        'Salesforce hides the content of its files, as it does for a managed package: lwc/stallCard/stallCard.js and 1 more hold "(hidden)" and nothing else.',
    });
    expect(names(hidden, 'imports')).toEqual([]);
    expect(names(hidden, 'properties')).toEqual(['heading', 'apiToken', 'rows', 'shade', 'width']);

    const open = show('LightningComponentBundle:stallCard', {
      [META]: meta,
      'lwc/stallCard/stallCard.js': "import a from 'lwc';\nconst late = import('c/later');\nconst text = 'open\n",
      'lwc/stallCard/stallCard.html': '<template>\n<c-one></c-one>\n<!-- never closed\n<c-two></c-two>',
    });
    expect(names(open, 'imports')).toEqual(['lwc']);
    expect(names(open, 'components')).toEqual(['c-one']);
    expect(open.notShown).toEqual({
      reason: 'not-read',
      message:
        'lwc/stallCard/stallCard.js, line 2: a module that the code imports while it runs is not listed. 2 more places of its files are not shown either.',
    });

    // Where one file is hidden and another is not read to its end, the answer says both.
    const both = show('LightningComponentBundle:stallCard', {
      [META]: meta,
      'lwc/stallCard/stallCard.js': '(hidden)',
      'lwc/stallCard/stallCard.html': '<template>\n<c-one></c-one>\n<c-two',
    });
    expect(both.notShown).toEqual({
      reason: 'code-hidden',
      message:
        'Salesforce hides the content of its files, as it does for a managed package: lwc/stallCard/stallCard.js holds "(hidden)" and nothing else. lwc/stallCard/stallCard.html, line 3: a tag is not closed, so what the file holds after it is not shown.',
    });
  });
});

describe('what is inside an Aura component', () => {
  const META = 'aura/stallPanel/stallPanel.cmp-meta.xml';
  const meta = xml('AuraDefinitionBundle', of('apiVersion', '65.0'), of('description', 'A panel.'));

  it('gives what its first tag says, and what its markup and its design declare', () => {
    const view = show('AuraDefinitionBundle:stallPanel', {
      [META]: meta,
      'aura/stallPanel/stallPanel.cmp': [
        '<aura:component Controller="Tally" implements="force:hasRecordId, flexipage:availableForAllPageTypes" access="global" access="public" extensible="true" Extensible="false">',
        '  <aura:attribute name="rows" type="Stall__c[]" default="[]"/>',
        '  <aura:attribute name="shopPassword" type="String" default="abc"/>',
        '  <aura:method name="reload" action="{!c.reload}" access="public">',
        '    <aura:attribute name="force" type="Boolean" default="false"/>',
        '  </aura:method>',
        '  <aura:handler name="init" value="{!this}" action="{!c.init}"/>',
        '  <aura:handler event="c:stallSaved" action="{!c.saved}"/>',
        '  <aura:registerEvent name="closed" type="c:stallClosed" apiToken="abc"/>',
        '  <aura:dependency resource="markup://c:stallRow" type="COMPONENT"/>',
        '  <aura:if isTrue="{!v.rows}"><c:stallRow/><lightning:card><c:stallRow/></lightning:card><Aura:text value="none"/></aura:if>',
        '</aura:component>',
      ].join('\n'),
      'aura/stallPanel/stallPanel.design':
        '<design:component label="Stalls">\n<design:attribute name="heading" label="Heading" default="Stalls"/>\n</design:component>',
      'aura/stallPanel/stallPanelController.js': "({ init: function (cmp) { cmp.get('c.rows'); } })",
    });
    expect(saying(view.attributes)).toEqual({
      description: 'A panel.',
      apiVersion: '65.0',
      element: 'aura:component',
      controller: 'Tally',
      implements: ['force:hasRecordId', 'flexipage:availableForAllPageTypes'],
      // Of two attributes of one name, in any case of letters, the first counts.
      access: 'global',
      inTag: { extensible: 'true' },
      design: { element: 'design:component', inTag: { label: 'Stalls' }, objects: [], supportedFormFactors: [] },
    });
    const at = (fileLine: number, file = 'aura/stallPanel/stallPanel.cmp') => ({ line: null, file, fileLine });
    // A parameter of a method is no attribute of the component, and a default named like a secret is masked.
    expect(entries(view, 'auraAttributes')).toEqual([
      { ...at(2), name: 'rows', type: 'Stall__c[]', default: '[]' },
      { ...at(3), name: 'shopPassword', type: 'String', default: '[REDACTED]' },
    ]);
    expect(entries(view, 'auraMethods')).toEqual([
      {
        ...at(4),
        name: 'reload',
        action: '{!c.reload}',
        access: 'public',
        parameters: [{ name: 'force', type: 'Boolean', default: 'false' }],
      },
    ]);
    expect(entries(view, 'handlers')).toEqual([
      { ...at(7), name: 'init', value: '{!this}', action: '{!c.init}' },
      { ...at(8), name: 'c:stallSaved', action: '{!c.saved}' },
    ]);
    // What a tag says under the name of a secret is masked too.
    expect(entries(view, 'registeredEvents')).toEqual([
      { ...at(9), name: 'closed', type: 'c:stallClosed', apiToken: '[REDACTED]' },
    ]);
    expect(entries(view, 'dependencies')).toEqual([{ ...at(10), name: 'markup://c:stallRow', type: 'COMPONENT' }]);
    expect(entries(view, 'designAttributes')).toEqual([
      { ...at(2, 'aura/stallPanel/stallPanel.design'), name: 'heading', label: 'Heading', default: 'Stalls' },
    ]);
    expect(entries(view, 'components')).toEqual([
      { ...at(11), name: 'c:stallRow', times: 2 },
      { ...at(11), name: 'lightning:card', times: 1 },
    ]);
    expect(view.notShown).toBeNull();
  });

  it('reads what the component is in the file of its own name, and what it declares in every file of markup', () => {
    const files = {
      [META]: meta,
      'aura/stallPanel/stallPanel.cmp':
        '<aura:component controller="Tally" access="global">\n<aura:attribute name="heading"/>\n</aura:component>',
      // A file that sorts before that of the component, as one of a folder in its folder does.
      'aura/stallPanel/kit/easel.cmp':
        '<aura:component controller="Ledger" extends="c:easel">\n<aura:attribute name="spare"/>\n</aura:component>',
      'aura/stallPanel/kit/easel.design':
        '<design:component label="Spare">\n<design:attribute name="spare"/>\n<sfdc:objects><sfdc:object>Crate__c</sfdc:object></sfdc:objects>\n</design:component>',
    };
    const view = show('AuraDefinitionBundle:stallPanel', files);
    expect(view.attributes).toMatchObject({ controller: 'Tally', extends: null, access: 'global', design: null });
    // Each entry says in which file it is declared.
    expect(entries(view, 'auraAttributes')).toMatchObject([
      { name: 'spare', file: 'aura/stallPanel/kit/easel.cmp' },
      { name: 'heading', file: 'aura/stallPanel/stallPanel.cmp' },
    ]);
    expect(entries(view, 'designAttributes')).toMatchObject([
      { name: 'spare', file: 'aura/stallPanel/kit/easel.design' },
    ]);

    const designed = show('AuraDefinitionBundle:stallPanel', {
      ...files,
      'aura/stallPanel/stallPanel.design':
        '<design:component label="Stalls"><sfdc:objects><sfdc:object>Stall__c</sfdc:object></sfdc:objects></design:component>',
    });
    expect(designed.attributes['design']).toEqual({
      element: 'design:component',
      inTag: { label: 'Stalls' },
      objects: ['Stall__c'],
      supportedFormFactors: [],
    });

    // A component whose folder holds no markup of its name says nothing of a first tag, as one without markup.
    const others = Object.fromEntries(Object.entries(files).filter(([path]) => !path.endsWith('/stallPanel.cmp')));
    const without = show('AuraDefinitionBundle:stallPanel', others);
    expect(without.attributes).toMatchObject({ element: null, controller: null, extends: null, design: null });
    expect(names(without, 'auraAttributes')).toEqual(['spare']);
  });

  it('reads the text of an entry of a design file around a comment, and in a section of character data', () => {
    const view = show('AuraDefinitionBundle:stallPanel', {
      [META]: meta,
      'aura/stallPanel/stallPanel.cmp': '<aura:component/>',
      'aura/stallPanel/stallPanel.design': [
        '<design:component>',
        '<sfdc:objects>',
        '<sfdc:object><!-- the first -->Stall__c</sfdc:object>',
        '<sfdc:object><![CDATA[Crate__c]]></sfdc:object>',
        '<sfdc:object> Kind<!-- cut -->__c </sfdc:object>',
        '<sfdc:object><!-- none --></sfdc:object>',
        '<sfdc:object><b/>Stall__c</sfdc:object>',
        '<sfdc:object><!-- open</sfdc:object>',
        '</sfdc:objects>',
        '</design:component>',
      ].join('\n'),
    });
    // An entry that holds no text before its first tag, or none at all, is an empty name.
    expect(view.attributes['design']).toMatchObject({ objects: ['Stall__c', 'Crate__c', 'Kind__c', '', '', ''] });
    expect(view.notShown).toEqual({
      reason: 'not-read',
      message:
        'aura/stallPanel/stallPanel.design, line 8: a comment is not closed, so what the file holds after it is not shown.',
    });

    // Of a section that is never closed nothing is read: the text before it is the text of the entry.
    const open = show('AuraDefinitionBundle:stallPanel', {
      [META]: meta,
      'aura/stallPanel/stallPanel.cmp': '<aura:component/>',
      'aura/stallPanel/stallPanel.design': '<design:component><sfdc:objects><sfdc:object>Stall__c<![CDATA[ and more',
    });
    expect(open.attributes['design']).toMatchObject({ objects: ['Stall__c'] });
    expect(open.notShown).toMatchObject({ reason: 'not-read' });
  });

  it('shows an event and a component without markup, and says where the markup is not read', () => {
    const event = show('AuraDefinitionBundle:stallSaved', {
      'aura/stallSaved/stallSaved.evt-meta.xml': meta,
      'aura/stallSaved/stallSaved.evt':
        '<aura:event type="APPLICATION">\n<aura:attribute name="stallId" type="Id"/>\n</aura:event>',
    });
    expect(event.attributes).toMatchObject({ element: 'aura:event', controller: null, inTag: { type: 'APPLICATION' } });
    expect(names(event, 'auraAttributes')).toEqual(['stallId']);

    const bare = show('AuraDefinitionBundle:stallPanel', { [META]: meta });
    expect(bare.attributes).toMatchObject({ element: null, implements: [], inTag: {} });
    expect(bare.notShown).toBeNull();

    const open = show('AuraDefinitionBundle:stallPanel', {
      [META]: meta,
      'aura/stallPanel/stallPanel.cmp': '<aura:component>\n<c:one/>\n<c:two',
    });
    expect(names(open, 'components')).toEqual(['c:one']);
    expect(open.notShown).toEqual({
      reason: 'not-read',
      message:
        'aura/stallPanel/stallPanel.cmp, line 3: a tag is not closed, so what the file holds after it is not shown.',
    });
  });
});

describe('what is inside a Visualforce page and component', () => {
  it('gives the controller, the extensions and what else the first tag says, whatever the case of the names', () => {
    const view = show('ApexPage:StallList', {
      'pages/StallList.page-meta.xml': xml('ApexPage', of('apiVersion', '65.0'), of('label', 'Stall List')),
      'pages/StallList.page':
        '<apex:page standardcontroller="Stall__c" Extensions="Tally, Ledger" recordSetVar="stalls" sidebar="false">\n<c:StallRows rows="{!stalls}"/>\n<chatter:feed entityId="{!Stall__c.Id}"/>\n<apex:form><c:StallRows/></apex:form>\n</apex:page>',
    });
    expect(saying(view.attributes)).toEqual({
      label: 'Stall List',
      apiVersion: '65.0',
      element: 'apex:page',
      standardController: 'Stall__c',
      extensions: ['Tally', 'Ledger'],
      inTag: { recordSetVar: 'stalls', sidebar: 'false' },
    });
    const at = { line: null, file: 'pages/StallList.page' };
    expect(entries(view, 'components')).toEqual([
      { ...at, name: 'c:StallRows', fileLine: 2, times: 2 },
      { ...at, name: 'chatter:feed', fileLine: 3, times: 1 },
    ]);
    expect(view.sections.map((one) => one.name)).toEqual(['components']);
  });

  it('gives the attributes a Visualforce component declares', () => {
    const view = show('ApexComponent:StallRows', {
      'components/StallRows.component-meta.xml': xml('ApexComponent', of('label', 'Stall Rows')),
      'components/StallRows.component':
        '<apex:component controller="Tally" access="global">\n<apex:attribute name="rows" type="Stall__c[]" required="true" description="The stalls." assignTo="{!shown}"/>\n</apex:component>',
    });
    expect(saying(view.attributes)).toEqual({
      label: 'Stall Rows',
      element: 'apex:component',
      controller: 'Tally',
      access: 'global',
      inTag: {},
    });
    expect(entries(view, 'apexAttributes')).toEqual([
      {
        line: null,
        name: 'rows',
        file: 'components/StallRows.component',
        fileLine: 2,
        type: 'Stall__c[]',
        required: 'true',
        description: 'The stalls.',
        assignTo: '{!shown}',
      },
    ]);
  });

  it('shows the metadata of a page whose markup the snapshot does not hold or cannot read', () => {
    const meta = { 'pages/StallList.page-meta.xml': xml('ApexPage', of('label', 'Stall List')) };
    const none = show('ApexPage:StallList', meta);
    expect(none.attributes).toMatchObject({ label: 'Stall List', element: null, controller: null, extensions: [] });
    expect(none.notShown).toBeNull();
    const hidden = show('ApexPage:StallList', { ...meta, 'pages/StallList.page': '(hidden)' });
    expect(hidden.notShown).toMatchObject({ reason: 'code-hidden' });
    expect(hidden.notShown?.message).toContain('pages/StallList.page holds "(hidden)" and nothing else.');
  });
});

describe('what a file of any type says in the tags of its elements', () => {
  it('gives an attribute of a tag as an element in it, and the text beside one as an element too', () => {
    const view = show('CustomTab:Tray', {
      'tabs/Tray.tab-meta.xml': xml(
        'CustomTab',
        '<spout side="left" length="3">narrow</spout>',
        '<latch on="true"/>',
        '<handle xsi:nil="true" grip="firm"/>',
        '<body xsi:type="xsd:string">round</body>',
        '<base shape="flat"><foot count="3"/><note>steady</note></base>',
        '<apiToken kind="plain" grade="3">abc</apiToken>',
        '<shopPassword value="abc"/>',
        '<clientSecret kind="plain"><part><value>abc</value><size>3</size></part></clientSecret>',
        '<passwordPolicy kind="plain"><lockout>none</lockout></passwordPolicy>',
        '<vent password="abc"/>',
      ).replace('<CustomTab ', '<CustomTab xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '),
    });
    expect(said(view.elements)).toEqual([
      'spout(side=left length=3 (text)=narrow)',
      'latch(on=true)',
      // That an element has no value is no element: it keeps its other attributes.
      'handle(grip=firm)',
      // The type of a value is what its tag says, as any other attribute.
      'body(xsi:type=xsd:string (text)=round)',
      'base(shape=flat foot(count=3) note=steady)',
      // What an element named like a secret holds is masked whole: its text, what its tag says and what is in it.
      'apiToken(kind=[REDACTED] grade=3 (text)=[REDACTED])',
      'shopPassword(value=[REDACTED])',
      'clientSecret(kind=[REDACTED] part(value=[REDACTED] size=3))',
      // A name that only holds such a word names no secret.
      'passwordPolicy(kind=plain lockout=none)',
      'vent(password=[REDACTED])',
    ]);
    expect(view.elements.map((element) => element.line)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('keeps what an element holds whose tag says that it has no value', () => {
    const view = show('CustomTab:Tray', {
      'tabs/Tray.tab-meta.xml': xml(
        'CustomTab',
        '<spout xsi:nil="true">narrow</spout>',
        '<base xsi:nil="true" shape="flat"><note>steady</note></base>',
        '<handle xsi:nil="true"/>',
        '<latch xsi:nil="false">shut</latch>',
        '<apiToken xsi:nil="true">abc</apiToken>',
      ).replace('<CustomTab ', '<CustomTab xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '),
    });
    expect(said(view.elements)).toEqual([
      // The tag and what it is around say two things that do not go together. Both are shown, as the file writes them.
      'spout(xsi:nil=true (text)=narrow)',
      'base(xsi:nil=true shape=flat note=steady)',
      // An element that has no value and holds nothing says one thing, and so does one that says it has a value.
      'handle=null',
      'latch=shut',
      'apiToken(xsi:nil=true (text)=[REDACTED])',
    ]);

    // Only the white space of XML is nothing: a space, a tab and a line end. A no-break space is a text as any other.
    const spaces = show('CustomTab:Tray', {
      'tabs/Tray.tab-meta.xml': xml(
        'CustomTab',
        '<wick xsi:nil="true">&#160;</wick>',
        '<sconce xsi:nil="true"> \t\r\n&#32;&#9;&#13;&#10;</sconce>',
        '<quill grip="firm">&#160;</quill>',
        '<nib grip="firm"> \t\r\n&#32;&#9;&#13;&#10;</nib>',
        // What says neither that the element has no value nor that it has one is one more thing its tag says.
        '<hinge xsi:nil="maybe">kept</hinge>',
        '<gauge xsi:nil="maybe"/>',
        '<latch xsi:nil=" 0 ">shut</latch>',
        '<handle xsi:nil=" 1 "/>',
        '<spout xsi:nil="TRUE">narrow</spout>',
        '<ledge xsi:nil="FALSE">kept</ledge>',
      ).replace('<CustomTab ', '<CustomTab xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '),
    });
    expect(said(spaces.elements)).toEqual([
      'wick(xsi:nil=true (text)=\u00a0)',
      'sconce=null',
      'quill(grip=firm (text)=\u00a0)',
      'nib(grip=firm)',
      'hinge(xsi:nil=maybe (text)=kept)',
      'gauge(xsi:nil=maybe)',
      'latch=shut',
      'handle=null',
      // XML Schema writes `true` and `false` in small letters, so these say neither.
      'spout(xsi:nil=TRUE (text)=narrow)',
      'ledge(xsi:nil=FALSE (text)=kept)',
    ]);
  });

  it('keeps what a tag says under the name of an element that is read in another place', () => {
    const layout = show('Layout:Stall__c-Stall Layout', {
      'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
        'Layout',
        '<platformActionList platformActionListItems="odd" side="left"><actionListContext>Record</actionListContext>' +
          '<platformActionListItems><actionName>Edit</actionName></platformActionListItems></platformActionList>',
      ),
    });
    // The entries of the list are a section. What the tag says under their name is of the list, and is said with it.
    expect(layout.attributes['platformActionList']).toEqual({
      platformActionListItems: ['odd'],
      side: 'left',
      actionListContext: 'Record',
    });
    expect(names(layout, 'platformActionListItems')).toEqual(['Edit']);
    expect(layout.elements).toEqual([]);

    const report = show('ReportType:Stalls_With_Crates', {
      'reportTypes/Stalls_With_Crates.reportType-meta.xml': xml(
        'ReportType',
        '<join join="odd" grip="firm"><relationship>Crates__r</relationship>' +
          '<join><relationship>Lids__r</relationship></join></join>',
      ),
    });
    // A join holds the next one, which is an entry of its own.
    expect(entries(report, 'joins')).toEqual([
      { line: 3, name: 'Crates__r', join: 'odd', grip: 'firm' },
      { line: 3, name: 'Lids__r' },
    ]);
    expect(report.elements).toEqual([]);

    // A join that holds two is no chain that is understood. The first stays an entry, and what it leaves stays said.
    const forked = show('ReportType:Stalls_With_Crates', {
      'reportTypes/Stalls_With_Crates.reportType-meta.xml': xml(
        'ReportType',
        '<join><relationship>Crates__r</relationship><join><relationship>Lids__r</relationship></join>' +
          '<join><relationship>Hinges__r</relationship></join></join>',
      ),
    });
    expect(entries(forked, 'joins')).toEqual([{ line: 3, name: 'Crates__r' }]);
    expect(said(forked.elements)).toEqual(['join(join(relationship=Lids__r) join(relationship=Hinges__r))']);
  });

  it('keeps the text of an entry of a list that holds a text in the place of elements', () => {
    const view = show('PermissionSet:Keepers', {
      'permissionsets/Keepers.permissionset-meta.xml': xml('PermissionSet', entry('classAccesses', 'Tally')),
    });
    expect(view.sections.find((one) => one.name === 'classAccesses')?.items).toEqual([
      { key: null, name: '', line: 3, attributes: { enabled: null, '(text)': 'Tally' } },
    ]);
    expect(view.elements).toEqual([]);
  });

  it('says once what the tag of a group says whose entries are a section', () => {
    const view = show('Layout:Stall__c-Stall Layout', {
      'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
        'Layout',
        '<platformActionList side="left"><actionListContext>Record</actionListContext>' +
          '<platformActionListItems><actionName>Edit</actionName></platformActionListItems></platformActionList>',
      ),
    });
    expect(view.attributes['platformActionList']).toEqual({ side: 'left', actionListContext: 'Record' });
    expect(names(view, 'platformActionListItems')).toEqual(['Edit']);
    expect(view.elements).toEqual([]);
  });
});

describe('what a file says in a form that a view does not read', () => {
  it('leaves a fact that the tag of its element says more of to what the file says', () => {
    const view = show('CustomPermission:Open_Gate', {
      'customPermissions/Open_Gate.customPermission-meta.xml': xml(
        'CustomPermission',
        '<label lang="en">Open Gate</label>',
        '<isLicensed grip="firm">false</isLicensed>',
        of('description', 'Opens the gate.'),
      ),
    });
    expect(view.attributes).toMatchObject({ label: null, isLicensed: null, description: 'Opens the gate.' });
    expect(said(view.elements)).toEqual(['label(lang=en (text)=Open Gate)', 'isLicensed(grip=firm (text)=false)']);

    // In an entry, the attribute has what the file writes.
    const layout = show('Layout:Stall__c-Stall Layout', {
      'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
        'Layout',
        of('customButtons', 'Stamp'),
        '<customButtons side="left">Tidy</customButtons>',
        entry(
          'relatedLists',
          of('relatedList', 'Crate__c.Stall__c'),
          of('fields', 'NAME'),
          '<fields case="upper">Kind__c</fields>',
          '<sortField grip="firm">Kind__c</sortField>',
        ),
        entry(
          'platformActionList',
          entry('platformActionListItems', of('actionName', 'Edit'), '<sortOrder unit="place">2</sortOrder>'),
        ),
      ),
    });
    expect(layout.attributes).toMatchObject({ customButtons: [] });
    expect(said(layout.elements)).toEqual(['customButtons=Stamp', 'customButtons(side=left (text)=Tidy)']);
    expect(entries(layout, 'relatedLists')).toEqual([
      {
        line: 5,
        name: 'Crate__c.Stall__c',
        fields: ['NAME', { case: 'upper', '(text)': 'Kind__c' }],
        sortField: { grip: 'firm', '(text)': 'Kind__c' },
      },
    ]);
    expect(entries(layout, 'platformActionListItems')).toEqual([
      { line: 6, name: 'Edit', sortOrder: { unit: 'place', '(text)': '2' } },
    ]);
  });

  it('reads a number only where the file writes it plainly, so that the number says what the file says', () => {
    const parameter = (name: string, sequence: string): string =>
      entry('namedCredentialParameters', of('parameterName', name), of('sequenceNumber', sequence));
    const view = show('NamedCredential:Ledger', {
      'namedCredentials/Ledger.namedCredential-meta.xml': xml(
        'NamedCredential',
        parameter('One', '7'),
        parameter('Two', '07'),
        parameter('Three', '1e3'),
        parameter('Four', ' 12 '),
        parameter('Five', '-1'),
        parameter('Six', '0'),
        parameter('Seven', '1234567890'),
        parameter('Eight', '123456789'),
      ),
    });
    const numbers = view.sections[0]?.items.map((item) => item.attributes['sequenceNumber']);
    expect(numbers).toEqual([7, '07', '1e3', 12, '-1', 0, '1234567890', 123456789]);
  });

  it('shows a list of a configuration as the file writes it where its element holds more than the list', () => {
    const view = show('LightningComponentBundle:stallCard', {
      'lwc/stallCard/stallCard.js-meta.xml': xml(
        'LightningComponentBundle',
        entry(
          'targetConfigs',
          '<targetConfig targets="lightning__RecordPage">' +
            '<objects><object>Stall__c</object><note>kept</note></objects>' +
            '<supportedFormFactors><supportedFormFactor type="Large" grip="firm"/></supportedFormFactors>' +
            '</targetConfig>',
          '<targetConfig targets="lightning__AppPage">' +
            '<objects><object>Stall__c</object></objects><objects><object>Crate__c</object></objects>' +
            '<supportedFormFactors><supportedFormFactor type="Small"/></supportedFormFactors>' +
            '</targetConfig>',
          '<targetConfig targets="lightning__HomePage"><objects/><supportedFormFactors/></targetConfig>',
        ),
      ),
    });
    expect(entries(view, 'targetConfigs')).toEqual([
      {
        line: 3,
        name: 'lightning__RecordPage',
        objects: { object: 'Stall__c', note: 'kept' },
        supportedFormFactors: { supportedFormFactor: { type: 'Large', grip: 'firm' } },
      },
      {
        line: 3,
        name: 'lightning__AppPage',
        objects: [{ object: 'Stall__c' }, { object: 'Crate__c' }],
        supportedFormFactors: ['Small'],
      },
      // An element that holds nothing is a list of nothing.
      { line: 3, name: 'lightning__HomePage' },
    ]);
    expect(view.sections[0]?.items[2]?.attributes).toEqual({ objects: [], supportedFormFactors: [] });
    expect(view.elements).toEqual([]);
  });

  it('shows where a Lightning web component can be used as the file writes it where the list holds more', () => {
    const view = show('LightningComponentBundle:stallCard', {
      'lwc/stallCard/stallCard.js-meta.xml': xml(
        'LightningComponentBundle',
        entry('targets', of('target', 'lightning__AppPage'), of('note', 'kept')),
        '<capabilities grip="firm"><capability>lightningCommunity__RelaxedCSP</capability></capabilities>',
      ),
    });
    // A list is read whole or not at all, so nothing of it is said in two places.
    expect(view.attributes).toMatchObject({ targets: [], capabilities: [] });
    expect(said(view.elements)).toEqual([
      'targets(target=lightning__AppPage note=kept)',
      'capabilities(grip=firm capability=lightningCommunity__RelaxedCSP)',
    ]);

    const plain = show('LightningComponentBundle:stallCard', {
      'lwc/stallCard/stallCard.js-meta.xml': xml(
        'LightningComponentBundle',
        entry('targets', of('target', 'lightning__AppPage'), of('target', 'lightning__HomePage')),
        entry('capabilities', of('capability', 'lightningCommunity__RelaxedCSP')),
      ),
    });
    expect(plain.attributes).toMatchObject({
      targets: ['lightning__AppPage', 'lightning__HomePage'],
      capabilities: ['lightningCommunity__RelaxedCSP'],
    });
    expect(plain.elements).toEqual([]);
  });

  it('puts an answer together only of facts in the form that is understood', () => {
    const layout = show('Layout:Stall__c-Stall Layout', {
      'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
        'Layout',
        entry(
          'layoutSections',
          entry(
            'layoutColumns',
            entry('layoutItems', '<field kind="odd">Name</field>'),
            entry('layoutItems', of('customLink', 'Print_Slip'), of('customLink', 'Tidy')),
            entry('layoutItems', '<field kind="odd">Name</field>', of('customLink', 'Print_Slip')),
          ),
        ),
      ),
    });
    // What an item shows is the first fact of a known name that is understood, and the entry has the others as written.
    expect(entries(layout, 'layoutItems')).toEqual([
      { line: 3, name: '', column: 1, field: { kind: 'odd', '(text)': 'Name' } },
      { line: 3, name: '', column: 1, customLink: ['Print_Slip', 'Tidy'] },
      {
        line: 3,
        name: 'Print_Slip',
        column: 1,
        shows: 'customLink',
        field: { kind: 'odd', '(text)': 'Name' },
      },
    ]);

    // The body of a template is read as the kind of template and in the encoding that its file says in that form.
    const body = {
      'email/Jottings/Howdy.email':
        '<messaging:emailTemplate recipientType="Contact" relatedToType="Stall__c"></messaging:emailTemplate>',
    };
    const odd = show('EmailTemplate:Jottings/Howdy', {
      'email/Jottings/Howdy.email-meta.xml': xml('EmailTemplate', '<type kind="odd">visualforce</type>'),
      ...body,
    });
    expect(odd.attributes).toMatchObject({ type: null, recipientType: null, relatedToType: null });
    expect(said(odd.elements)).toEqual(['type(kind=odd (text)=visualforce)']);
    const known = show('EmailTemplate:Jottings/Howdy', {
      'email/Jottings/Howdy.email-meta.xml': xml(
        'EmailTemplate',
        of('type', 'visualforce'),
        '<encodingKey kind="odd">UTF-16</encodingKey>',
      ),
      ...body,
    });
    // An encoding that is not understood is none, and the body is read as most are written.
    expect(known.attributes).toMatchObject({ type: 'visualforce', encodingKey: null, recipientType: 'Contact' });
    expect(said(known.elements)).toEqual(['encodingKey(kind=odd (text)=UTF-16)']);
  });

  it('gives what can stand more than once as a list, also where it stands once in an entry that has none', () => {
    const view = show('Layout:Stall__c-Stall Layout', {
      'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
        'Layout',
        entry('relatedLists', of('relatedList', 'Crate__c.Stall__c'), of('relatedObjects', 'Crate__c')),
      ),
    });
    // No related list has related objects. The name is that of a list of a layout, so what it holds is a list here too.
    expect(entries(view, 'relatedLists')).toEqual([
      { line: 3, name: 'Crate__c.Stall__c', relatedObjects: ['Crate__c'] },
    ]);
  });

  it('keeps what an entry writes under a name that the answer uses for something of its own', () => {
    const layout = show('Layout:Stall__c-Stall Layout', {
      'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
        'Layout',
        entry(
          'layoutSections',
          of('label', 'Twin'),
          of('itemsInColumns', 'many'),
          entry(
            'layoutColumns',
            entry('layoutItems', of('field', 'Name'), of('section', 'other'), of('column', 7), of('shows', 'all')),
          ),
        ),
      ),
    });
    expect(entries(layout, 'layoutSections')).toEqual([
      { line: 3, name: 'Twin', itemsInColumns: [1], '(written)': { itemsInColumns: 'many' } },
    ]);
    expect(entries(layout, 'layoutItems')).toEqual([
      {
        line: 3,
        name: 'Name',
        section: 'Twin',
        column: 1,
        shows: 'field',
        '(written)': { section: 'other', column: '7', shows: 'all' },
      },
    ]);
    expect(layout.elements).toEqual([]);

    const action = show('QuickAction:Stall__c.Sweep', {
      'quickActions/Stall__c.Sweep.quickAction-meta.xml': xml(
        'QuickAction',
        entry(
          'quickActionLayout',
          of('itemsInColumns', 'few'),
          entry('quickActionLayoutColumns', entry('quickActionLayoutItems', of('field', 'Kind__c'), of('column', 9))),
        ),
      ),
    });
    expect(action.attributes['quickActionLayout']).toEqual({
      layoutSectionStyle: null,
      itemsInColumns: [1],
      '(written)': { itemsInColumns: 'few' },
    });
    expect(entries(action, 'quickActionLayoutItems')).toEqual([
      { line: 3, name: 'Kind__c', column: 1, '(written)': { column: '9' } },
    ]);

    const report = show('ReportType:Stalls_With_Crates', {
      'reportTypes/Stalls_With_Crates.reportType-meta.xml': xml(
        'ReportType',
        entry(
          'sections',
          of('masterLabel', 'Stalls'),
          of('numberOfColumns', 'some'),
          entry('columns', of('field', 'Name'), of('section', 'other')),
        ),
      ),
    });
    expect(entries(report, 'sections')).toEqual([
      { line: 3, name: 'Stalls', numberOfColumns: 1, '(written)': { numberOfColumns: 'some' } },
    ]);
    expect(entries(report, 'columns')).toEqual([
      { line: 3, name: 'Name', section: 'Stalls', '(written)': { section: 'other' } },
    ]);

    const component = show('LightningComponentBundle:stallCard', {
      'lwc/stallCard/stallCard.js-meta.xml': xml(
        'LightningComponentBundle',
        entry(
          'targetConfigs',
          '<targetConfig targets="lightning__RecordPage"><property name="heading" targets="all"/></targetConfig>',
        ),
      ),
    });
    expect(entries(component, 'properties')).toEqual([
      { line: 3, name: 'heading', targets: 'lightning__RecordPage', '(written)': { targets: 'all' } },
    ]);

    const panel = show('AuraDefinitionBundle:stallPanel', {
      'aura/stallPanel/stallPanel.cmp-meta.xml': xml('AuraDefinitionBundle'),
      'aura/stallPanel/stallPanel.cmp':
        '<aura:component>\n<aura:attribute name="heading" file="other.cmp" fileLine="9"/>\n<aura:method name="reload" parameters="none"/>\n</aura:component>',
    });
    const at = { line: null, file: 'aura/stallPanel/stallPanel.cmp' };
    expect(entries(panel, 'auraAttributes')).toEqual([
      { ...at, name: 'heading', fileLine: 2, '(written)': { file: 'other.cmp', fileLine: '9' } },
    ]);
    expect(entries(panel, 'auraMethods')).toEqual([
      { ...at, name: 'reload', fileLine: 3, '(written)': { parameters: 'none' } },
    ]);
  });

  it('keeps it apart also where the answer says nothing under that name', () => {
    const layout = show('Layout:Stall__c-Stall Layout', {
      'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
        'Layout',
        // A section without a label and without a column, and one whose item shows nothing.
        entry('layoutSections', of('itemsInColumns', 'many')),
        entry(
          'layoutSections',
          entry('layoutColumns', entry('layoutItems', of('section', 'other'), of('shows', 'all'))),
        ),
      ),
    });
    expect(entries(layout, 'layoutSections')).toEqual([
      { line: 3, name: '', '(written)': { itemsInColumns: 'many' } },
      { line: 4, name: '', itemsInColumns: [1] },
    ]);
    expect(entries(layout, 'layoutItems')).toEqual([
      { line: 4, name: '', column: 1, '(written)': { section: 'other', shows: 'all' } },
    ]);

    const action = show('QuickAction:Stall__c.Sweep', {
      'quickActions/Stall__c.Sweep.quickAction-meta.xml': xml(
        'QuickAction',
        entry('quickActionLayout', of('itemsInColumns', 'few')),
      ),
    });
    expect(action.attributes['quickActionLayout']).toEqual({
      layoutSectionStyle: null,
      itemsInColumns: [],
      '(written)': { itemsInColumns: 'few' },
    });

    const report = show('ReportType:Stalls_With_Crates', {
      'reportTypes/Stalls_With_Crates.reportType-meta.xml': xml(
        'ReportType',
        entry('sections', entry('columns', of('field', 'Name'), of('section', 'other'))),
      ),
    });
    expect(entries(report, 'columns')).toEqual([{ line: 3, name: 'Name', '(written)': { section: 'other' } }]);

    const template = show('EmailTemplate:Jottings/Howdy', {
      'email/Jottings/Howdy.email-meta.xml': xml(
        'EmailTemplate',
        entry(
          'attachments',
          of('name', 'odd.txt'),
          '<content kind="plain">QUJD</content>',
          of('contentLength', 'long'),
        ),
      ),
    });
    expect(entries(template, 'attachments')).toEqual([
      {
        line: 3,
        name: 'odd.txt',
        content: { kind: 'plain', '(text)': 'QUJD' },
        '(written)': { contentLength: 'long' },
      },
    ]);
  });

  it('says how long each content of an attachment is, and none of the contents', () => {
    const view = show('EmailTemplate:Jottings/Howdy', {
      'email/Jottings/Howdy.email-meta.xml': xml(
        'EmailTemplate',
        entry('attachments', of('name', 'slip.txt'), of('content', 'QUJD'), of('contentLength', 'long')),
        entry('attachments', of('name', 'twice.txt'), of('content', 'QUJD'), of('content', 'REVGRw==')),
        entry('attachments', of('name', 'none.txt')),
        entry('attachments', of('name', 'empty.txt'), of('content', '')),
        entry('attachments', of('name', 'odd.txt'), '<content kind="plain">QUJD</content>'),
        entry(
          'attachments',
          of('name', 'nil.txt'),
          '<content xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>',
        ),
      ),
    });
    expect(entries(view, 'attachments')).toEqual([
      { line: 3, name: 'slip.txt', contentLength: 4, '(written)': { contentLength: 'long' } },
      { line: 4, name: 'twice.txt', contentLength: [4, 8] },
      { line: 5, name: 'none.txt' },
      { line: 6, name: 'empty.txt', contentLength: 0 },
      // A content whose tag says more is not understood as one, and is what the file writes.
      { line: 7, name: 'odd.txt', content: { kind: 'plain', '(text)': 'QUJD' } },
      // A content that says it has no value has no length.
      { line: 8, name: 'nil.txt' },
    ]);
    expect(view.elements).toEqual([]);
  });

  it('lists a label without a name, and one whose name can be the name of no component', () => {
    const file = 'labels/CustomLabels.labels-meta.xml';
    const whole = held('CustomLabels:CustomLabels', file);
    const files = {
      [file]: xml(
        'CustomLabels',
        entry('labels', of('value', 'Closed')),
        entry('labels', of('fullName', 'Shut\tOut'), of('value', 'Opens soon')),
      ),
    };
    const view = showComponent(whole, snapshot(files, [whole]), null);
    expect(view.sections.map((one) => one.items.map((item) => [item.key, item.name, item.line]))).toEqual([
      [
        [null, '', 3],
        [null, 'Shut\tOut', 4],
      ],
    ]);
    expect(view.notShown).toBeNull();

    // A name that its tag says more of is not understood as one, so the entry has none, and the file's form is kept.
    const odd = {
      [file]: xml('CustomLabels', entry('labels', '<fullName kind="odd">Sorry</fullName>', of('value', 'Closed'))),
    };
    const one = held('CustomLabel:Sorry', file);
    const list = showComponent(whole, snapshot(odd, [whole, one]), null);
    expect(list.sections[0]?.items).toEqual([
      {
        key: null,
        name: '',
        line: 3,
        attributes: expect.objectContaining({
          value: 'Closed',
          fullName: { kind: 'odd', '(text)': 'Sorry' },
        }) as unknown,
      },
    ]);
    // The label alone is found as the analysis reads its name, and says what the file writes of the name too.
    const alone = showComponent(one, snapshot(odd, [whole, one]), null);
    expect(alone.attributes).toMatchObject({ value: 'Closed' });
    expect(said(alone.elements)).toEqual(['fullName(kind=odd (text)=Sorry)']);
    expect(alone.notShown).toBeNull();

    // A field that names a value set by such a name has its values in no set of the snapshot.
    const field = show('CustomField:Stall__c.Kind__c', {
      'objects/Stall__c/fields/Kind__c.field-meta.xml': xml(
        'CustomField',
        of('type', 'Picklist'),
        entry('valueSet', of('valueSetName', 'Bench\tKind')),
      ),
    });
    expect(field.notShown).toEqual({
      reason: 'values-not-known',
      message: 'Its values are those of the global value set Bench\tKind, which no file of the snapshot defines.',
    });
  });
});

describe('a component of which a file hides its content or cannot be read', () => {
  const HIDDEN = 'Salesforce hides the content of its files, as it does for a managed package:';
  const code = {
    'lwc/stallCard/stallCard.js': "import { LightningElement } from 'lwc';\n",
    'lwc/stallCard/stallCard.html': '<template>\n<c-stall-row></c-stall-row>\n</template>',
  };

  it('shows what the other files of a Lightning web component say where its file of metadata is hidden', () => {
    const view = show('LightningComponentBundle:stallCard', {
      'lwc/stallCard/stallCard.js-meta.xml': '(hidden)\n',
      ...code,
    });
    expect(view.notShown).toEqual({
      reason: 'code-hidden',
      message: `${HIDDEN} lwc/stallCard/stallCard.js-meta.xml holds "(hidden)" and nothing else.`,
    });
    expect(view).toMatchObject({ file: 'lwc/stallCard/stallCard.js-meta.xml', line: null, elements: [] });
    // Every attribute of the type is there, and says nothing.
    expect(view.attributes).toEqual({
      masterLabel: null,
      description: null,
      apiVersion: null,
      isExposed: null,
      runtimeNamespace: null,
      targets: [],
      capabilities: [],
    });
    expect(view.sections.map((one) => [one.name, one.items.map((item) => item.name)])).toEqual([
      ['targetConfigs', []],
      ['properties', []],
      ['imports', ['lwc']],
      ['components', ['c-stall-row']],
    ]);

    // Where the code is hidden too, the file of metadata is named first.
    const all = show('LightningComponentBundle:stallCard', {
      'lwc/stallCard/stallCard.js-meta.xml': '(hidden)',
      'lwc/stallCard/stallCard.js': '(hidden)',
    });
    expect(all.notShown?.message).toBe(
      `${HIDDEN} lwc/stallCard/stallCard.js-meta.xml and 1 more hold "(hidden)" and nothing else.`,
    );
  });

  it('shows them also where the file of metadata is no XML, and says where its reader stopped', () => {
    const view = show('LightningComponentBundle:stallCard', {
      'lwc/stallCard/stallCard.js-meta.xml': '<LightningComponentBundle>\n<isExposed></LightningComponentBundle>',
      ...code,
      'lwc/stallCard/tools.js': "const late = import('c/later');\n",
    });
    expect(view.notShown?.reason).toBe('not-read');
    expect(view.notShown?.message).toMatch(
      /^lwc\/stallCard\/stallCard\.js-meta\.xml, line 2: .* One more place of its files is not shown either\.$/,
    );
    expect(view.line).toBeNull();
    expect(names(view, 'imports')).toEqual(['lwc']);
    expect(names(view, 'components')).toEqual(['c-stall-row']);
  });

  it('shows the markup of a page and of an Aura component whose file of metadata is hidden', () => {
    const page = show('ApexPage:StallList', {
      'pages/StallList.page-meta.xml': '(hidden)',
      'pages/StallList.page': '<apex:page controller="Tally">\n<c:StallRows/>\n</apex:page>',
    });
    expect(page.notShown).toMatchObject({ reason: 'code-hidden' });
    expect(page.attributes).toMatchObject({ label: null, element: 'apex:page', controller: 'Tally' });
    expect(names(page, 'components')).toEqual(['c:StallRows']);

    const panel = show('AuraDefinitionBundle:stallPanel', {
      'aura/stallPanel/stallPanel.cmp-meta.xml': '(hidden)',
      'aura/stallPanel/stallPanel.cmp':
        '<aura:component>\n<aura:attribute name="heading" type="String"/>\n</aura:component>',
    });
    expect(panel.notShown).toMatchObject({ reason: 'code-hidden' });
    expect(names(panel, 'auraAttributes')).toEqual(['heading']);
  });

  it('says that the content of a file of metadata is hidden for a component of any type', () => {
    const tab = show('CustomTab:Tray', { 'tabs/Tray.tab-meta.xml': ' (hidden) ' });
    expect(tab).toMatchObject({
      file: 'tabs/Tray.tab-meta.xml',
      line: null,
      attributes: {},
      sections: [],
      elements: [],
      notShown: {
        reason: 'code-hidden',
        message: `${HIDDEN} tabs/Tray.tab-meta.xml holds "(hidden)" and nothing else.`,
      },
    });
    // A field is known by its name, and says that its file is one that is not read.
    const field = show('CustomField:Stall__c.Kind__c', {
      'objects/Stall__c/fields/Kind__c.field-meta.xml': '(hidden)',
    });
    expect(field.notShown).toMatchObject({ reason: 'code-hidden' });
    expect(field.attributes).toMatchObject({ type: null, from: ['unread-file'] });
    // A file that holds the word among others is a file that cannot be read as XML.
    expect(show('CustomTab:Tray', { 'tabs/Tray.tab-meta.xml': '(hidden) and more' }).notShown).toMatchObject({
      reason: 'not-read',
    });
  });

  it('reads the first tag of the body of a template in the encoding the template names', () => {
    const body =
      '<messaging:emailTemplate subject="Caf\u00e9" recipientType="Contact" relatedToType="Stall__c">\n</messaging:emailTemplate>';
    // One byte for a character, as ISO-8859-1 writes it.
    const latin = Uint8Array.from({ length: body.length }, (_, at) => body.charCodeAt(at));
    const shown = (...more: string[]): ComponentView =>
      show('EmailTemplate:Jottings/Slip', {
        'email/Jottings/Slip.email-meta.xml': xml('EmailTemplate', of('type', 'visualforce'), ...more),
        'email/Jottings/Slip.email': latin,
      });
    const read = shown(of('encodingKey', 'ISO-8859-1'));
    expect(read.notShown).toBeNull();
    expect(read.attributes).toMatchObject({ recipientType: 'Contact', relatedToType: 'Stall__c' });
    // The same bytes are no text in UTF-8, which a template is read in that names no encoding, or names one in a form
    // that is not understood.
    const odd = '<encodingKey kind="odd">ISO-8859-1</encodingKey>';
    for (const other of [shown(of('encodingKey', 'UTF-8')), shown(), shown(odd)]) {
      expect(other.notShown).toMatchObject({ reason: 'not-read' });
      expect(other.attributes).toMatchObject({ recipientType: null, relatedToType: null });
    }
  });

  it('says that the first tag of the body of a template is not read where it is not closed', () => {
    const view = show('EmailTemplate:Jottings/Slip', {
      'email/Jottings/Slip.email-meta.xml': xml('EmailTemplate', of('type', 'visualforce')),
      'email/Jottings/Slip.email': '<!-- a slip -->\n<messaging:emailTemplate recipientType="Contact"\n',
    });
    expect(view.notShown).toEqual({
      reason: 'not-read',
      message: 'email/Jottings/Slip.email, line 2: a tag is not closed, so the first tag of the body is not read.',
    });
    expect(view.attributes).toMatchObject({ recipientType: null, relatedToType: null });
  });
});

describe('the names of markup, which are compared without case', () => {
  it('give a declaring tag and its attributes the names the answers have, however the markup writes them', () => {
    const view = show('AuraDefinitionBundle:stallPanel', {
      'aura/stallPanel/stallPanel.cmp-meta.xml': xml('AuraDefinitionBundle'),
      'aura/stallPanel/stallPanel.cmp': [
        '<aura:component>',
        '<AURA:ATTRIBUTE NAME="shouted" TYPE="String" Default="loud" Grip="firm"/>',
        '<aura:method NAME="reload"><Aura:Attribute Name="force" Type="Boolean" DEFAULT="false"/></aura:method>',
        '<aura:handler EVENT="c:stallSaved" Action="{!c.saved}"/>',
        '<c:stallRow/><C:StallRow/><c:STALLROW/>',
        '<AURA:ATTRIBUTE NAME="apiToken" DEFAULT="abc"/>',
        '<aura:handler NAME="saved" EVENT="c:stallSaved"/>',
        '</aura:component>',
      ].join('\n'),
    });
    const at = { line: null, file: 'aura/stallPanel/stallPanel.cmp' };
    expect(entries(view, 'auraAttributes')).toEqual([
      // An attribute that no table names has the name the markup writes.
      { ...at, name: 'shouted', fileLine: 2, type: 'String', default: 'loud', Grip: 'firm' },
      // The default of what is declared under the name of a secret is masked, however its tag is written.
      { ...at, name: 'apiToken', fileLine: 6, default: '[REDACTED]' },
    ]);
    expect(entries(view, 'auraMethods')).toEqual([
      { ...at, name: 'reload', fileLine: 3, parameters: [{ name: 'force', type: 'Boolean', default: 'false' }] },
    ]);
    expect(entries(view, 'handlers')).toEqual([
      { ...at, name: 'c:stallSaved', fileLine: 4, action: '{!c.saved}' },
      // An attribute that can name an entry and does not name this one has its name of the answers too.
      { ...at, name: 'saved', fileLine: 7, event: 'c:stallSaved' },
    ]);
    // A tag that the markup writes in three ways is one component, under the name of the first.
    expect(entries(view, 'components')).toEqual([{ ...at, name: 'c:stallRow', fileLine: 5, times: 3 }]);
  });

  it('take no element of SVG for a component, and no other tag in a method for a parameter', () => {
    const card = show('LightningComponentBundle:stallCard', {
      'lwc/stallCard/stallCard.js-meta.xml': xml('LightningComponentBundle'),
      'lwc/stallCard/stallCard.html':
        '<template><svg><FONT-FACE/><font-face-src/></svg><C-STALL-ROW/><c-stall-row/></template>',
    });
    expect(entries(card, 'components')).toEqual([
      { line: null, file: 'lwc/stallCard/stallCard.html', name: 'C-STALL-ROW', fileLine: 1, times: 2 },
    ]);

    const panel = show('AuraDefinitionBundle:stallPanel', {
      'aura/stallPanel/stallPanel.cmp-meta.xml': xml('AuraDefinitionBundle'),
      'aura/stallPanel/stallPanel.cmp':
        '<aura:component>\n<aura:method name="reload"><aura:attribute name="force"/><c:stallRow/></aura:method>\n</aura:component>',
    });
    const [method] = panel.sections.find((one) => one.name === 'auraMethods')?.items ?? [];
    expect(method?.attributes['parameters']).toEqual([{ name: 'force' }]);
    expect(names(panel, 'components')).toEqual(['c:stallRow']);

    // Only an attribute in a method is its parameter. Another tag that declares something there declares it.
    const declaring = show('AuraDefinitionBundle:stallPanel', {
      'aura/stallPanel/stallPanel.cmp-meta.xml': xml('AuraDefinitionBundle'),
      'aura/stallPanel/stallPanel.cmp': [
        '<aura:component>',
        '<aura:method name="reload">',
        '<aura:attribute name="force"/>',
        '<aura:handler name="init" value="{!this}"/>',
        '<aura:registerEvent name="saved" type="c:stallSaved"/>',
        '</aura:method>',
        '</aura:component>',
      ].join('\n'),
    });
    expect(names(declaring, 'auraAttributes')).toEqual([]);
    expect(entries(declaring, 'auraMethods')).toMatchObject([{ name: 'reload', parameters: [{ name: 'force' }] }]);
    expect(entries(declaring, 'handlers')).toMatchObject([{ name: 'init', fileLine: 4 }]);
    expect(entries(declaring, 'registeredEvents')).toMatchObject([{ name: 'saved', fileLine: 5 }]);
  });

  it('find the markup and the design of a component in files named in another case than its file of metadata', () => {
    const files = {
      'aura/stallPanel/stallPanel.cmp-meta.xml': xml('AuraDefinitionBundle'),
      'aura/stallPanel/StallPanel.cmp': '<aura:component controller="Tally" access="global"/>',
      'aura/stallPanel/StallPanel.design': '<design:component label="Stalls"/>',
    };
    const view = show('AuraDefinitionBundle:stallPanel', files);
    expect(view.notShown).toBeNull();
    expect(view.attributes).toMatchObject({ element: 'aura:component', controller: 'Tally', access: 'global' });
    expect(view.attributes['design']).toMatchObject({ element: 'design:component', inTag: { label: 'Stalls' } });

    // Of two files whose names differ only in case, the one that is written as the file of metadata is the component.
    const both = show('AuraDefinitionBundle:stallPanel', {
      ...files,
      'aura/stallPanel/stallPanel.cmp': '<aura:component controller="Ledger"/>',
      'aura/stallPanel/stallPanel.design': '<design:component label="Spare"/>',
    });
    expect(both.attributes).toMatchObject({ controller: 'Ledger', access: null });
    expect(both.attributes['design']).toMatchObject({ inTag: { label: 'Spare' } });

    // A file of another name is still no file of the component itself, in whatever case it is written.
    const other = show('AuraDefinitionBundle:stallPanel', {
      'aura/stallPanel/stallPanel.cmp-meta.xml': xml('AuraDefinitionBundle'),
      'aura/stallPanel/StallPanels.cmp': '<aura:component controller="Tally"/>',
      'aura/stallPanel/StallPane.design': '<design:component label="Stalls"/>',
    });
    expect(other.attributes).toMatchObject({ element: null, controller: null, design: null });
  });

  it('show the tokens of a bundle of tokens, what it imports, and what a design file says beside its attributes', () => {
    const tokens = show('AuraDefinitionBundle:shades', {
      'aura/shades/shades.tokens-meta.xml': xml('AuraDefinitionBundle', of('type', 'Tokens')),
      'aura/shades/shades.tokens': [
        '<aura:tokens extends="force:base">',
        '<aura:import name="c:baseShades"/>',
        '<aura:token name="ink" value="#16325c"/>',
        '<aura:token name="apiToken" value="abc" property="color"/>',
        '</aura:tokens>',
      ].join('\n'),
    });
    const at = { line: null, file: 'aura/shades/shades.tokens' };
    expect(tokens.attributes).toMatchObject({ type: 'Tokens', element: 'aura:tokens', extends: 'force:base' });
    expect(entries(tokens, 'auraImports')).toEqual([{ ...at, name: 'c:baseShades', fileLine: 2 }]);
    // The value of a token whose name says that it is a secret is masked.
    expect(entries(tokens, 'tokens')).toEqual([
      { ...at, name: 'ink', fileLine: 3, value: '#16325c' },
      { ...at, name: 'apiToken', fileLine: 4, value: '[REDACTED]', property: 'color' },
    ]);
    expect(tokens.attributes['design']).toBeNull();

    const panel = show('AuraDefinitionBundle:stallPanel', {
      'aura/stallPanel/stallPanel.cmp-meta.xml': xml('AuraDefinitionBundle'),
      'aura/stallPanel/stallPanel.cmp':
        '<aura:component>\n<aura:import library="c:stallTools" property="tools"/>\n<aura:handler name="refreshToken" value="{!this}" action="{!c.init}"/>\n</aura:component>',
      'aura/stallPanel/stallPanel.design': [
        '<design:component label="Stalls">',
        '<design:attribute name="heading" label="Heading"/>',
        '<sfdc:objects><sfdc:object>Stall__c</sfdc:object><sfdc:object> Crate__c </sfdc:object><sfdc:object/></sfdc:objects>',
        '<design:supportedFormFactors><design:supportedFormFactor type="Large"/><design:supportedFormFactor/></design:supportedFormFactors>',
        '</design:component>',
      ].join('\n'),
    });
    expect(entries(panel, 'auraImports')).toEqual([
      { line: null, file: 'aura/stallPanel/stallPanel.cmp', name: 'c:stallTools', fileLine: 2, property: 'tools' },
    ]);
    // The value of a handler is an expression, and no value of what the handler is named after.
    expect(entries(panel, 'handlers')).toMatchObject([{ name: 'refreshToken', value: '{!this}' }]);
    expect(panel.attributes['design']).toEqual({
      element: 'design:component',
      inTag: { label: 'Stalls' },
      objects: ['Stall__c', 'Crate__c', ''],
      supportedFormFactors: ['Large', ''],
    });
    expect(names(panel, 'designAttributes')).toEqual(['heading']);
  });

  it('show an import as the code writes it where it writes a character with an escape', () => {
    const view = show('LightningComponentBundle:stallCard', {
      'lwc/stallCard/stallCard.js-meta.xml': xml('LightningComponentBundle'),
      'lwc/stallCard/stallCard.js': "import a from 'lwc';\nimport late from 'c/\\u006cater';\n",
    });
    expect(names(view, 'imports')).toEqual(['lwc', 'c/\\u006cater']);
  });

  it('read the files of a component whose project lies below a folder of tests, and not its own tests', () => {
    const folder = 'kit/__tests__/force-app/lwc/stallCard';
    const view = show('LightningComponentBundle:stallCard', {
      [`${folder}/stallCard.js-meta.xml`]: xml('LightningComponentBundle'),
      [`${folder}/stallCard.js`]: "import a from 'lwc';\n",
      [`${folder}/tools/sums.js`]: "import b from 'c/later';\n",
      [`${folder}/__tests__/stallCard.test.js`]: "import { createElement } from 'lwc';\n",
      [`${folder}/tools/__tests__/sums.test.js`]: "import c from 'c/sums';\n",
    });
    expect(view.sections.find((one) => one.name === 'imports')?.items.map((item) => item.attributes['file'])).toEqual([
      `${folder}/stallCard.js`,
      `${folder}/tools/sums.js`,
    ]);
    expect(view.notShown).toBeNull();

    // Only a Lightning web component has tests in its folder, as the analysis reads it.
    const panel = show('AuraDefinitionBundle:stallPanel', {
      'aura/stallPanel/stallPanel.cmp-meta.xml': xml('AuraDefinitionBundle'),
      'aura/stallPanel/__tests__/stallPanel.cmp': '<aura:component><aura:attribute name="heading"/></aura:component>',
    });
    expect(names(panel, 'auraAttributes')).toEqual(['heading']);
  });
});

describe('a file of any length', () => {
  // More entries than a call of a function takes as arguments.
  const count = 200_000;

  it('is read where one column of a layout or one section of a report type holds very many entries', () => {
    const layout = show('Layout:Stall__c-Stall Layout', {
      'layouts/Stall__c-Stall Layout.layout-meta.xml': xml(
        'Layout',
        entry('layoutSections', entry('layoutColumns', '<layoutItems/>'.repeat(count))),
      ),
    });
    expect(layout.sections.map((one) => one.items.length).slice(0, 2)).toEqual([1, count]);
    expect(layout.sections[0]?.items[0]?.attributes['itemsInColumns']).toEqual([count]);

    const report = show('ReportType:Stalls_With_Crates', {
      'reportTypes/Stalls_With_Crates.reportType-meta.xml': xml(
        'ReportType',
        entry('sections', '<columns/>'.repeat(count)),
      ),
    });
    expect(entries(report, 'sections')).toEqual([{ line: 3, name: '', numberOfColumns: count }]);
    expect(report.sections.find((one) => one.name === 'columns')?.items).toHaveLength(count);
  });

  it('is read in a time that grows with its length where a tag says very much, or very many tags hold one', () => {
    const many = 40_000;
    const numbered = (text: (at: number) => string): string =>
      Array.from({ length: many }, (_, at) => text(at)).join('');
    const shown = (markup: string): ComponentView =>
      show('AuraDefinitionBundle:stallPanel', {
        'aura/stallPanel/stallPanel.cmp-meta.xml': xml('AuraDefinitionBundle'),
        'aura/stallPanel/stallPanel.cmp': `<aura:component>\n${markup}\n</aura:component>`,
      });
    const wide = `<aura:attribute name="heading" ${numbered((at) => `a${String(at)}="x" `)}/>`;
    const deep = numbered((at) => `<aura:method name="m${String(at)}"><aura:attribute name="first"/></aura:method>\n`);
    const started = performance.now();
    const [attribute] = shown(wide).sections[0]?.items ?? [];
    expect(Object.keys(attribute?.attributes ?? {})).toHaveLength(many + 2);
    const methods = shown(deep).sections.find((one) => one.name === 'auraMethods')?.items ?? [];
    expect(methods).toHaveLength(many);
    expect(methods.at(-1)?.attributes['parameters']).toEqual([{ name: 'first' }]);
    // Both take a fraction of a second, and more than half a minute where the time grows with the square of the length.
    expect(performance.now() - started).toBeLessThan(10_000);
  });
});

describe('what the views know of the files', () => {
  const lists = (type: string): string[] =>
    [
      ...new Set([...typesBelow(type).values()].flat().flatMap((one) => (one.type.endsWith('[]') ? [one.name] : []))),
    ].sort();
  const namesOf = (type: string): string[] => elementsOf(type).map((one) => one.name);
  /** The type of an entry at the end of a path of elements, from a type down. */
  const typeAt = (type: string, path: readonly string[]): string =>
    path.reduce((holder, step) => entryType(elementsOf(holder).find((one) => one.name === step)?.type ?? ''), type);
  const tables: readonly (readonly [string, ViewTable])[] = [
    ...Object.entries(ACCESS_VIEWS),
    ...Object.entries(OTHER_VIEWS),
  ];

  it.each(tables)('is each list of a %s, and each element its table names', (type, table) => {
    expect([...table.lists].sort(), 'lists').toEqual(lists(type));
    expect(namesOf(type), 'attributes').toEqual(expect.arrayContaining(Object.keys(table.attributes)));
    for (const [name, { path, named, attributes }] of Object.entries(table.sections)) {
      const inEntry = namesOf(typeAt(type, path));
      expect(inEntry.length, `${name} is a list of ${type}`).toBeGreaterThan(0);
      // A table names nothing its type cannot say: an answer would hold an attribute that is always empty.
      const known = [...(named === null ? [] : [named]), ...Object.keys(attributes)];
      expect(inEntry, `${type}.${name}`).toEqual(expect.arrayContaining(known));
    }
  });

  it('is the names its tables give an answer, which a script reads', async () => {
    // The names of the attributes and of the sections are part of the contract of the JSON: a change shows here.
    const listed = (names: readonly string[]): string => (names.length === 0 ? '(none)' : names.join(', '));
    const lines = tables.flatMap(([type, { attributes, sections, lists }]) => [
      type,
      `  attributes: ${listed(Object.keys(attributes))}`,
      ...Object.entries(sections).map(
        ([name, { path, named, attributes: ofEntry }]) =>
          `  section ${name}, at ${path.join('/')}, named by ${named ?? '(nothing)'}: ${listed(Object.keys(ofEntry))}`,
      ),
      `  lists: ${listed([...lists].sort())}`,
    ]);
    for (const [type, [value, attributes]] of Object.entries(VALUE_SETS)) {
      lines.push(type, `  attributes: ${listed(Object.keys(attributes))}`, `  values: at ${value}`);
    }
    lines.push(
      'An item of a layout',
      `  shows by a text: ${listed(SHOWN_BY_ITEM)}`,
      `  shows by a group: ${listed(HELD_BY_ITEM.map(([shows, named]) => `${shows} (${named})`))}`,
    );
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./golden/show/tables.txt');
  });

  it.each(tables.filter(([type]) => type !== 'CustomLabel'))(
    'gives every attribute its table names for a %s whose file says nothing of it',
    (type, table) => {
      // One entry for each list, which says its name and nothing else.
      const inside = Object.values(table.sections).map(({ path, named }) =>
        path.reduceRight((within, step) => entry(step, within), named === null ? '' : of(named, 'Tray')),
      );
      const view = show(`${type}:Tray`, { 'trays/Tray.tray-meta.xml': xml(type, ...inside) });
      expect(Object.keys(view.attributes)).toEqual(expect.arrayContaining(Object.keys(table.attributes)));
      for (const [name, { attributes }] of Object.entries(table.sections)) {
        const [first] = view.sections.find((one) => one.name === name)?.items ?? [];
        expect(first?.name, name).toBe('Tray');
        expect(Object.keys(first?.attributes ?? {}), name).toEqual(Object.keys(attributes));
      }
      expect(view.elements).toEqual([]);
    },
  );

  it('is every name of its tables in the document of the command', () => {
    const document = readFileSync(join(FIXTURES_DIR, '..', 'docs', 'cli.md'), 'utf8');
    const chapter = document.slice(document.indexOf('### What a component holds'), document.indexOf('### Comparison'));
    const names = new Set<string>([...SHOWN_BY_ITEM, ...HELD_BY_ITEM.map(([shows]) => shows)]);
    for (const [, { attributes, sections }] of tables) {
      for (const name of Object.keys(attributes)) names.add(name);
      for (const [name, { attributes: ofEntry }] of Object.entries(sections)) {
        names.add(name);
        for (const one of Object.keys(ofEntry)) names.add(one);
      }
    }
    for (const [, attributes] of Object.values(VALUE_SETS)) for (const name of Object.keys(attributes)) names.add(name);
    expect([...names].filter((name) => !chapter.includes(`\`${name}\``))).toEqual([]);
  });

  it('is each list of a profile and of a permission set as a section', () => {
    const listsOf = (type: string): string[] =>
      elementsOf(type)
        .flatMap((one) => (one.type.endsWith('[]') ? [one.name] : []))
        .sort();
    expect(Object.keys(ACCESS_VIEWS['Profile']?.sections ?? {}).sort()).toEqual(listsOf('Profile'));
    expect(Object.keys(ACCESS_VIEWS['PermissionSet']?.sections ?? {}).sort()).toEqual(listsOf('PermissionSet'));
  });

  it('is what an item of a layout can show, and what the views read by code name', () => {
    const ofItem = elementsOf('LayoutItem');
    const texts = ofItem.filter((one) => one.type === 'string' && !['behavior', 'width'].includes(one.name));
    expect(texts.map((one) => one.name).sort()).toEqual([...SHOWN_BY_ITEM].sort());
    const groups = ofItem.filter((one) => elementsOf(one.type).length > 0);
    expect(groups.map((one) => one.name).sort()).toEqual(HELD_BY_ITEM.map(([shows]) => shows).sort());
    for (const [shows, named] of HELD_BY_ITEM) {
      expect(namesOf(ofItem.find((one) => one.name === shows)?.type ?? ''), shows).toContain(named);
    }
    for (const [type, [value, attributes]] of Object.entries(VALUE_SETS)) {
      expect(namesOf(type), type).toEqual(expect.arrayContaining([value, ...Object.keys(attributes)]));
    }
    expect(namesOf('LayoutSection')).toEqual(
      expect.arrayContaining(['label', 'style', 'customLabel', 'layoutColumns']),
    );
    expect(namesOf('QuickActionLayout')).toEqual(['layoutSectionStyle', 'quickActionLayoutColumns']);
    expect(namesOf('QuickActionLayoutItem')).toEqual(['emptySpace', 'field', 'uiBehavior']);
    expect(namesOf('ObjectRelationship')).toEqual(['join', 'outerJoin', 'relationship']);
    expect(namesOf('ReportLayoutSection')).toEqual(['columns', 'masterLabel']);
    expect(namesOf('ReportTypeColumn')).toEqual(['checkedByDefault', 'displayNameOverride', 'field', 'table']);
    expect(namesOf('Attachment')).toEqual(['content', 'name']);
    // No element has a name under which an entry says something of its own, so `(written)` is for a file of another form.
    for (const [type, own] of Object.entries<readonly string[]>(OWN_NAMES)) {
      expect(namesOf(type).length, type).toBeGreaterThan(0);
      expect(
        namesOf(type).filter((name) => own.includes(name)),
        type,
      ).toEqual([]);
    }
  });

  it('is a view for each type the engine reads, beside those of the other modules', () => {
    expect([...OTHER_TYPES].sort()).toEqual([
      'CustomApplication',
      'CustomLabel',
      'CustomLabels',
      'CustomPermission',
      'EmailTemplate',
      'ExternalCredential',
      'GlobalValueSet',
      'Layout',
      'NamedCredential',
      'QuickAction',
      'ReportType',
      'StandardValueSet',
    ]);
    expect([...MARKUP_TYPES].sort()).toEqual([
      'ApexComponent',
      'ApexPage',
      'AuraDefinitionBundle',
      'LightningComponentBundle',
    ]);
    expect(Object.keys(ACCESS_VIEWS).sort()).toEqual([
      'MutingPermissionSet',
      'PermissionSet',
      'PermissionSetGroup',
      'Profile',
    ]);
  });
});
