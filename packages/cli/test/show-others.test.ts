/**
 * What the tables of `orglens show` say of what gives access, of what is laid out and of what is written in markup
 * (decision record 0243), in the forms the fixture project does not have.
 */
import { describe, expect, it } from 'vitest';
import type { ShownAttributes, ShownItem } from '@sf-orglens/engine';
import type { Column } from '../src/show-columns.ts';
import { OTHER_ATTRIBUTES, OTHER_COLUMNS, OTHER_COLUMNS_OF, OTHERS_CALLED, READ_AS } from '../src/show-others.ts';

const item = (attributes: ShownAttributes, name = 'Tray', line: number | null = 3): ShownItem => ({
  key: null,
  name,
  line,
  attributes,
});
/** What the columns of a section say of an entry, as `HEADER=cell` for each column that says something. */
const row = (columns: readonly Column[] | undefined, entry: ShownItem): string[] =>
  (columns ?? []).flatMap(({ header, cell }) => (cell(entry) === '' ? [] : [`${header}=${cell(entry)}`]));
const said = (section: string, attributes: ShownAttributes, name?: string, line?: number | null): string[] =>
  row(OTHER_COLUMNS[section], item(attributes, name, line));

describe('the tables of what gives access', () => {
  it('say what an entry gives, and what else its file says of it', () => {
    expect(
      said('objectPermissions', {
        allowRead: true,
        allowCreate: false,
        allowEdit: null,
        allowDelete: false,
        viewAllRecords: false,
        modifyAllRecords: false,
        viewAllFields: true,
        shade: 'dark',
      }),
    ).toEqual([
      'LINE=3',
      'NAME=Tray',
      'READ=yes',
      'CREATE=no',
      'DELETE=no',
      'VIEW ALL=no',
      'MODIFY ALL=no',
      'VIEW ALL FIELDS=yes',
      'ALSO=shade dark',
    ]);
    expect(said('fieldPermissions', { readable: true, editable: false })).toEqual([
      'LINE=3',
      'NAME=Tray',
      'READ=yes',
      'EDIT=no',
    ]);
    expect(said('recordTypeVisibilities', { visible: true, default: false, personAccountDefault: true })).toEqual([
      'LINE=3',
      'NAME=Tray',
      'VISIBLE=yes',
      'DEFAULT=no',
      'DEFAULT FOR PERSON ACCOUNTS=yes',
    ]);
    expect(said('layoutAssignments', { recordType: 'Stall__c.Awning' })).toContain('FOR RECORD TYPE=Stall__c.Awning');
    expect(said('tabSettings', { visibility: 'Visible' })).toEqual(said('tabVisibilities', { visibility: 'Visible' }));
    // Each list that turns something on has the same columns.
    for (const section of [
      'classAccesses',
      'pageAccesses',
      'flowAccesses',
      'customPermissions',
      'customMetadataTypeAccesses',
      'customSettingAccesses',
      'externalDataSourceAccesses',
      'externalCredentialPrincipalAccesses',
      'emailRoutingAddressAccesses',
      'agentAccesses',
      'servicePresenceStatusAccesses',
      'genComputingSummaryDefAccesses',
      'userPermissions',
    ]) {
      expect(said(section, { enabled: false, note: 'kept' }), section).toEqual([
        'LINE=3',
        'NAME=Tray',
        'ENABLED=no',
        'ALSO=note kept',
      ]);
    }
  });

  it('say what only a profile holds', () => {
    expect(said('categoryGroupVisibilities', { visibility: 'CUSTOM', dataCategories: ['Birch', 'Timber'] })).toEqual([
      'LINE=3',
      'NAME=Tray',
      'VISIBILITY=CUSTOM',
      'DATA CATEGORIES=Birch, Timber',
    ]);
    expect(
      said('profileActionOverrides', {
        pageOrSobjectType: 'Stall__c',
        recordType: 'Stall__c.Awning',
        formFactor: 'Large',
        type: 'Flexipage',
        content: 'Stall_Page',
      }),
    ).toEqual([
      'LINE=3',
      'NAME=Tray',
      'OBJECT=Stall__c',
      'RECORD TYPE=Stall__c.Awning',
      'TYPE=Flexipage',
      'CONTENT=Stall_Page',
      'FORM FACTOR=Large',
    ]);
    expect(
      said('loginFlows', {
        flowType: 'UI',
        uiLoginFlowType: 'VisualForce',
        flow: null,
        vfFlowPage: 'Greeting',
        vfFlowPageTitle: 'Howdy',
        useLightningRuntime: false,
      }),
    ).toEqual([
      'LINE=3',
      'NAME=Tray',
      'TYPE=UI',
      'SHOWN IN=VisualForce',
      'PAGE=Greeting',
      'ALSO=vfFlowPageTitle Howdy, useLightningRuntime no',
    ]);
    expect(said('loginIpRanges', { endAddress: '10.0.0.9', description: null }, '10.0.0.1')).toEqual([
      'LINE=3',
      'FROM=10.0.0.1',
      'TO=10.0.0.9',
    ]);
  });

  it('say how a muting permission set is read, and nothing of the kind of a set that gives', () => {
    expect(READ_AS['MutingPermissionSet']).toBe(
      'It takes away what it names from the permission set groups that hold it: "yes" below is what it mutes.',
    );
    expect(Object.keys(READ_AS)).toEqual(['MutingPermissionSet']);
  });
});

describe('the tables of what is laid out', () => {
  it('say how a section of a layout is made up, and where its heading shows', () => {
    const section = (attributes: ShownAttributes): string[] => said('layoutSections', attributes, 'Twin');
    expect(
      section({ style: 'TwoColumnsLeftToRight', itemsInColumns: [3, 0], detailHeading: true, editHeading: true }),
    ).toEqual([
      'LINE=3',
      'NAME=Twin',
      'STYLE=TwoColumnsLeftToRight',
      'ITEMS IN ITS COLUMNS=3 + 0',
      'HEADING ON=detail and edit',
    ]);
    const heading = (detailHeading: boolean | null, editHeading: boolean | null): string | undefined =>
      section({ detailHeading, editHeading }).find((cell) => cell.startsWith('HEADING ON='));
    expect(heading(false, false)).toBe('HEADING ON=no page');
    expect(heading(null, true)).toBe('HEADING ON=edit');
    // A file that says nothing of the heading leaves the column empty.
    expect(heading(null, null)).toBeUndefined();
    expect(section({ itemsInColumns: [], customLabel: true, layoutColumns: [{ reserved: 'later' }] })).toEqual([
      'LINE=3',
      'NAME=Twin',
      'CUSTOM LABEL=yes',
      'ALSO=layoutColumns [reserved later]',
    ]);
  });

  it('say what an item shows and where, and name an empty space', () => {
    expect(
      said('layoutItems', { section: 'Twin', column: 2, shows: 'field', behavior: 'Required', height: '3' }, 'Kind__c'),
    ).toEqual([
      'LINE=3',
      'SECTION=Twin',
      'COLUMN=2',
      'SHOWS=field',
      'NAME=Kind__c',
      'BEHAVIOR=Required',
      'ALSO=height 3',
    ]);
    expect(said('layoutItems', { section: 'Twin', column: 1, shows: null, emptySpace: true }, '')).toEqual([
      'LINE=3',
      'SECTION=Twin',
      'COLUMN=1',
      'NAME=(empty space)',
    ]);
    // An item that names nothing and is no empty space has no name.
    expect(said('layoutItems', { section: 'Twin', column: 1, emptySpace: false }, '')).toEqual([
      'LINE=3',
      'SECTION=Twin',
      'COLUMN=1',
    ]);
    expect(said('quickActionLayoutItems', { column: 2, uiBehavior: 'Edit', emptySpace: false }, 'Kind__c')).toEqual([
      'LINE=3',
      'COLUMN=2',
      'NAME=Kind__c',
      'BEHAVIOR=Edit',
    ]);
    expect(said('quickActionLayoutItems', { column: 1, uiBehavior: null, emptySpace: true }, '')).toEqual([
      'LINE=3',
      'COLUMN=1',
      'NAME=(empty space)',
    ]);
  });

  it('say the fields, the order and the buttons of a related list, and the actions of a layout', () => {
    expect(
      said('relatedLists', {
        fields: ['NAME', 'Kind__c'],
        sortField: 'Kind__c',
        sortOrder: 'Asc',
        customButtons: ['Tidy'],
        excludeButtons: ['New'],
        quickActions: [],
      }),
    ).toEqual([
      'LINE=3',
      'NAME=Tray',
      'FIELDS=NAME, Kind__c',
      'SORTED BY=Kind__c Asc',
      'BUTTONS=Tidy',
      'BUTTONS LEFT OUT=New',
    ]);
    expect(said('relatedLists', { fields: [], sortField: 'Kind__c', sortOrder: null })).toContain('SORTED BY=Kind__c');
    expect(said('quickActionListItems', {})).toEqual(['LINE=3', 'NAME=Tray']);
    expect(said('platformActionListItems', { actionType: 'QuickAction', subtype: null, sortOrder: 0 })).toEqual([
      'LINE=3',
      'ORDER=0',
      'TYPE=QuickAction',
      'NAME=Tray',
    ]);
  });

  it('word the layout of a quick action with the items of its columns', () => {
    const layout = OTHER_ATTRIBUTES['quickActionLayout'];
    expect(layout?.({ layoutSectionStyle: 'TwoColumnsLeftToRight', itemsInColumns: [2, 0] })).toBe(
      'TwoColumnsLeftToRight, 2 + 0 items in its columns',
    );
    expect(layout?.({ layoutSectionStyle: 'OneColumn', itemsInColumns: [1], shade: 'dark' })).toBe(
      'OneColumn, 1 item in its columns, shade dark',
    );
    // An action without a layout says nothing of one.
    expect(layout?.(null)).toBeNull();
    expect(Object.keys(OTHER_ATTRIBUTES)).toEqual(['quickActionLayout']);
  });

  it('say what a report type joins and lists, and what a quick action sets', () => {
    expect(said('joins', { outerJoin: true }, 'Crates__r')).toEqual(['LINE=3', 'NAME=Crates__r', 'OUTER JOIN=yes']);
    expect(said('sections', { numberOfColumns: 0 }, 'Bare')).toEqual(['LINE=3', 'NAME=Bare', 'COLUMNS=0']);
    expect(
      said(
        'columns',
        {
          section: 'Stalls',
          table: 'Stall__c.Crates__r',
          checkedByDefault: false,
          displayNameOverride: 'Kind of crate',
        },
        'Kind__c',
      ),
    ).toEqual([
      'LINE=3',
      'SECTION=Stalls',
      'TABLE=Stall__c.Crates__r',
      'NAME=Kind__c',
      'CHECKED=no',
      'SHOWN AS=Kind of crate',
    ]);
    expect(said('fieldOverrides', { formula: '"Late"', literalValue: null }, 'Kind__c')).toEqual([
      'LINE=3',
      'NAME=Kind__c',
      'FORMULA="Late"',
    ]);
    expect(said('attachments', { contentLength: 11 }, 'slip.txt')).toEqual([
      'LINE=3',
      'NAME=slip.txt',
      'CHARACTERS OF CONTENT=11',
    ]);
  });

  it('say what overrides an action of an application, what a console opens under what, and a parameter', () => {
    const ofApplication = OTHER_COLUMNS_OF['CustomApplication']?.['actionOverrides'];
    expect(
      row(
        ofApplication,
        item({ pageOrSobjectType: 'Stall__c', type: 'Flexipage', content: 'Stall_Page', skipRecordTypeSelect: false }),
      ),
    ).toEqual([
      'LINE=3',
      'NAME=Tray',
      'OBJECT=Stall__c',
      'TYPE=Flexipage',
      'CONTENT=Stall_Page',
      'ALSO=skipRecordTypeSelect no',
    ]);
    expect(said('profileActionOverrides', { profile: 'Clerks', content: 'Stall_Page' })).toContain('PROFILE=Clerks');
    expect(said('mappings', { fieldName: 'Stall__c' }, 'Crate__c')).toEqual([
      'LINE=3',
      'NAME=Crate__c',
      'FIELD=Stall__c',
    ]);
    const parameter = { parameterType: 'Url', parameterValue: 'https://ledger.example.com', sequenceNumber: 2 };
    expect(said('namedCredentialParameters', { ...parameter, externalCredential: 'Ledger_Auth' }, 'Url')).toEqual([
      'LINE=3',
      'NAME=Url',
      'TYPE=Url',
      'SEQUENCE=2',
      'VALUE=https://ledger.example.com',
      'ALSO=externalCredential Ledger_Auth',
    ]);
    expect(said('externalCredentialParameters', { ...parameter, parameterGroup: 'Clerk' }, 'Clerk')).toContain(
      'GROUP=Clerk',
    );
  });

  it('shorten the text of a long label on one line', () => {
    const value = `Closed\n  for ${'a very long '.repeat(12)}time`;
    const [, , language, text] = said('labels', { language: 'en_US', value, protected: null }, 'Shut_Out');
    expect(language).toBe('LANGUAGE=en_US');
    expect(text).toMatch(/^VALUE=Closed for a very long .*\.\.\.$/);
    expect(text?.length).toBe('VALUE='.length + 120);
  });
});

describe('the tables of what is written in markup and code', () => {
  const at = { file: 'force-app/main/default/lwc/stallCard/stallCard.js', fileLine: 4 };

  it('say in which file and on which line an entry stands', () => {
    expect(said('imports', at, 'lwc', null)).toEqual(['AT=stallCard.js:4', 'NAME=lwc']);
    expect(said('components', { ...at, times: 2 }, 'c-stall-row', null)).toEqual([
      'AT=stallCard.js:4',
      'NAME=c-stall-row',
      'TIMES=2',
    ]);
    // An entry of which only the file is known, and one of no file.
    expect(said('imports', { file: 'stallCard.js', fileLine: null }, 'lwc', null)).toEqual([
      'AT=stallCard.js',
      'NAME=lwc',
    ]);
    expect(said('imports', {}, 'lwc', null)).toEqual(['NAME=lwc']);
  });

  it('say where a Lightning web component can be used and what can be set there', () => {
    expect(
      said('targetConfigs', { objects: ['Stall__c'], supportedFormFactors: ['Large', 'Small'], shade: 'dark' }),
    ).toEqual(['LINE=3', 'NAME=Tray', 'OBJECTS=Stall__c', 'FORM FACTORS=Large, Small', 'ALSO=shade dark']);
    const properties = OTHER_COLUMNS_OF['LightningComponentBundle']?.['properties'];
    expect(
      row(
        properties,
        item(
          {
            targets: 'lightning__RecordPage',
            type: 'String',
            label: 'Heading',
            default: 'Stalls',
            required: true,
            description: null,
            placeholder: 'none',
          },
          'heading',
        ),
      ),
    ).toEqual([
      'LINE=3',
      'NAME=heading',
      'TYPE=String',
      'LABEL=Heading',
      'DEFAULT=Stalls',
      'REQUIRED=yes',
      'ON=lightning__RecordPage',
      'ALSO=placeholder none',
    ]);
  });

  it('say what an Aura component declares, with the parameters of a method', () => {
    const markup = { file: 'aura/stallPanel/stallPanel.cmp', fileLine: 2 };
    expect(
      said('auraAttributes', { ...markup, type: 'String', default: '[]', access: 'public' }, 'rows', null),
    ).toEqual(['AT=stallPanel.cmp:2', 'NAME=rows', 'TYPE=String', 'DEFAULT=[]', 'ACCESS=public']);
    expect(
      said(
        'auraMethods',
        {
          ...markup,
          action: '{!c.reload}',
          access: 'public',
          parameters: [{ name: 'force', type: 'Boolean', default: 'false' }, { name: 'bare' }],
        },
        'reload',
        null,
      ),
    ).toEqual([
      'AT=stallPanel.cmp:2',
      'NAME=reload',
      'ACTION={!c.reload}',
      'ACCESS=public',
      'PARAMETERS=force (Boolean), bare',
    ]);
    expect(
      said('handlers', { ...markup, event: 'c:stallSaved', action: '{!c.saved}', phase: 'capture' }, 'saved', null),
    ).toEqual(['AT=stallPanel.cmp:2', 'NAME=saved', 'EVENT=c:stallSaved', 'ACTION={!c.saved}', 'ALSO=phase capture']);
    expect(said('registeredEvents', { ...markup, type: 'c:stallClosed' }, 'closed', null)).toContain(
      'TYPE=c:stallClosed',
    );
    expect(said('dependencies', { ...markup, type: 'COMPONENT' }, 'markup://c:stallRow', null)).toEqual([
      'AT=stallPanel.cmp:2',
      'NAME=markup://c:stallRow',
      'TYPE=COMPONENT',
    ]);
    expect(
      said('designAttributes', { ...markup, label: 'Heading', datasource: 'One,Two', default: 'One' }, 'heading', null),
    ).toEqual(['AT=stallPanel.cmp:2', 'NAME=heading', 'LABEL=Heading', 'DATASOURCE=One,Two', 'DEFAULT=One']);
    expect(
      said('apexAttributes', { ...markup, type: 'Id', required: 'true', description: 'The stall.' }, 'stallId', null),
    ).toEqual(['AT=stallPanel.cmp:2', 'NAME=stallId', 'TYPE=Id', 'REQUIRED=true', 'DESCRIPTION=The stall.']);
  });
});

describe('the words and the columns of the sections', () => {
  /** The sections with columns here, with those that are of one type alone. */
  const tables: readonly (readonly [string, readonly Column[]])[] = [
    ...Object.entries(OTHER_COLUMNS),
    ...Object.values(OTHER_COLUMNS_OF).flatMap((ofType) => Object.entries(ofType)),
  ];

  it('are there for the same sections', () => {
    // The two sections whose words stand with those of the other types, as a class and an object have one of the name.
    const elsewhere = ['actionOverrides', 'properties'];
    const withColumns = tables.map(([section]) => section).sort();
    expect(withColumns.filter((name) => !elsewhere.includes(name))).toEqual(Object.keys(OTHERS_CALLED).sort());
    expect(withColumns.filter((name) => elsewhere.includes(name))).toEqual(elsewhere);
  });

  it('end with what an entry says beside the other columns, so that nothing an answer holds is left out', () => {
    for (const [section, columns] of tables) {
      expect(row(columns, item({ ledge: 1 })), section).toContain('ALSO=ledge 1');
      expect(columns.at(-1)?.header, section).toBe('ALSO');
    }
  });
});
