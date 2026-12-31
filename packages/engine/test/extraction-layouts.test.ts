/**
 * What a page layout says (`extraction/layouts.ts`, decision record 0228): the fields of its sections and of its
 * other parts, the related lists with their columns and buttons, the buttons and links of its object, its quick
 * actions, and the pages it holds.
 *
 * The first part runs on the layout of the fixture project and is measured with its answer key. The others run on
 * small files that are written here, for what the fixture does not have.
 */
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Reference } from '../src/core/references.ts';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import type { AnalysedComponent } from '../src/extraction/analysed.ts';
import { objectOfLayout } from '../src/extraction/layouts.ts';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import type { SourceTree } from '../src/sources/tree.ts';
import { FIXTURES_DIR, loadAnswerKey } from './helpers/answer-key.ts';
import { historyTrees } from './helpers/fixture-history.ts';
import { codes, key, Source, viaOf, xml } from './helpers/written-source.ts';

/** The file of the layout of the fixture project. */
const FILE = 'force-app/main/default/layouts/Invoice__c-Invoice Layout.layout-meta.xml';

/** A reference as the answer key says one: where it starts, where it stands, what it is, and how sure. */
const idOf = (reference: Reference): string => {
  const { file, line, column } = reference.location ?? { file: '', line: 0, column: 0 };
  const where = `${file}:${String(line)}:${String(column)}`;
  return `${reference.from} ${where}:${reference.kind}:${String(reference.to)} ${viaOf(reference)} ${reference.confidence}`;
};

/** A reference as `kind target via line resolution`, a target the source does not hold as written. */
const said = (one: Reference): string =>
  [one.kind, one.to ?? `${one.toType}:${one.toNameRaw}`, viaOf(one), String(one.location?.line), one.resolution].join(
    ' ',
  );

/**
 * An invoice with two fields, a button and an action, its lines with a lookup, a field and a button, a Visualforce
 * page, and a layout of the name `layout` with the lines of its file.
 */
const written = (layout: string, ...lines: string[]): Source => {
  const source = new Source();
  source.object('Invoice__c', '<label>Invoice</label>');
  source.field('Invoice__c', 'Amount__c', '<type>Currency</type>');
  source.field('Invoice__c', 'Due_Date__c', '<type>Date</type>');
  source.object('Invoice_Line__c', '<label>Invoice Line</label>');
  source.field(
    'Invoice_Line__c',
    'Invoice__c',
    '<type>MasterDetail</type>',
    '<referenceTo>Invoice__c</referenceTo>',
    '<relationshipName>Lines</relationshipName>',
  );
  source.field('Invoice_Line__c', 'Quantity__c', '<type>Number</type>');
  for (const [object, name] of [
    ['Invoice__c', 'Print_Invoice'],
    ['Invoice_Line__c', 'Stamp_Lines'],
  ] as const) {
    const path = source.file(
      `objects/${object}/webLinks/${name}.webLink-meta.xml`,
      xml('WebLink', `<fullName>${name}</fullName>`, '<linkType>url</linkType>', '<url>/apex/InvoiceList</url>'),
    );
    source.listed.push({ type: 'WebLink', fullName: `${object}.${name}`, files: [path] });
  }
  const action = source.file(
    'quickActions/Invoice__c.New_Line.quickAction-meta.xml',
    xml('QuickAction', '<label>New Line</label>', '<type>LogACall</type>'),
  );
  source.listed.push({ type: 'QuickAction', fullName: 'Invoice__c.New_Line', files: [action] });
  const page = source.file(
    'pages/Invoice_Summary.page-meta.xml',
    xml('ApexPage', '<apiVersion>62.0</apiVersion>', '<label>Invoice Summary</label>'),
  );
  source.listed.push({ type: 'ApexPage', fullName: 'Invoice_Summary', files: [page] });
  const path = source.file(`layouts/${layout}.layout-meta.xml`, xml('Layout', ...lines));
  source.listed.push({ type: 'Layout', fullName: layout, files: [path] });
  return source;
};

const INVOICE = 'Invoice__c-Invoice Layout';
const told = (analysis: SourceAnalysis, layout: string = INVOICE): string[] =>
  (analysis.components.find((one) => one.key === key('Layout', layout))?.references ?? []).map(said);
/** The issues of an analysis as `CODE: message`, without the path of the file. */
const issues = (analysis: SourceAnalysis): string[] =>
  analysis.issues.map((one) => `${one.code}: ${one.message.slice(one.message.indexOf(', line ') + 2)}`);

/** A section of one column with these items. */
const section = (...items: string[]): string =>
  `<layoutSections><layoutColumns>${items.map((one) => `<layoutItems>${one}</layoutItems>`).join('')}</layoutColumns><style>OneColumn</style></layoutSections>`;

describe('the layout of the fixture project', () => {
  const answers = loadAnswerKey();
  const keyed = answers.references.filter((one) => one.file === FILE);
  let analysis: SourceAnalysis;
  let layout: AnalysedComponent | undefined;

  beforeAll(async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    analysis = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components);
    layout = analysis.components.find((one) => one.key === key('Layout', INVOICE));
  });

  it('gives every reference of the key, and no other', () => {
    // The fields of its sections and its mini view, a page, the columns and the field to sort by of its related lists,
    // the lookup fields that make them, and the one whose record the mini view shows.
    expect(keyed).toHaveLength(23);
    expect(layout?.references.map(idOf).sort()).toEqual(
      keyed.map((one) => `${one.from} ${one.id} ${one.via} ${one.tier}`).sort(),
    );
  });

  it('is read by the reader of XML, names what the project or Salesforce holds, and is no issue', () => {
    expect(layout?.attrs).toEqual({});
    const standard = new Set<string>();
    for (const one of layout?.references ?? []) {
      expect(one.origin, idOf(one)).toBe('parser:xml');
      if (one.resolution !== 'resolved') standard.add(`${String(one.to)} ${one.resolution}`);
    }
    expect([...standard].sort()).toEqual([
      'CustomField:invoice__c.createdbyid external',
      'CustomField:invoice__c.lastmodifiedbyid external',
      'CustomField:invoice__c.name external',
      'CustomField:invoice__c.ownerid external',
    ]);
    expect(analysis.issues.filter((one) => one.componentKey === layout?.key)).toEqual([]);
  });

  it('has beside it, in the commit "layouts" of the history, one of the lines that names what the project holds', async () => {
    const files = historyTrees().get('layouts') ?? new Map<string, Buffer>();
    const tree: SourceTree = { files: [...files.keys()], read: (path) => files.get(path) ?? Buffer.alloc(0) };
    const after = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components);
    expect(told(after, 'Invoice_Line__c-Invoice Line Layout')).toEqual([
      'reads CustomField:invoice_line__c.name listed-field 11 external',
      'reads CustomField:invoice_line__c.invoice__c listed-field 15 resolved',
      'reads CustomField:invoice_line__c.status__c listed-field 19 resolved',
      'reads CustomField:invoice_line__c.quantity__c listed-field 25 resolved',
      'reads CustomField:invoice_line__c.unit_price__c listed-field 29 resolved',
    ]);
    // The layout of the invoice changes, and names what it named.
    expect(told(after)).toEqual(told(analysis));
  });
});

describe('the object whose records a layout shows', () => {
  it('is the name before the first hyphen', () => {
    expect(objectOfLayout('Invoice__c-Invoice Layout')).toBe('Invoice__c');
    expect(objectOfLayout('Account-Account Layout - Keeper')).toBe('Account');
    expect(objectOfLayout('ns__Invoice__c-ns__Invoice Layout')).toBe('ns__Invoice__c');
  });

  it('is the object behind a name that is none', () => {
    expect(objectOfLayout('PersonAccount-Lodger Layout')).toBe('Account');
    expect(objectOfLayout('CaseClose-Closing Layout')).toBe('Case');
    expect(objectOfLayout('caseinteraction-Feed Layout')).toBe('Case');
    expect(objectOfLayout('UserAlt-Roster Profile Layout')).toBe('User');
  });

  it('is not known for the layout of the global actions, and for a name without a hyphen', () => {
    expect(objectOfLayout('Global-Global Layout')).toBeNull();
    expect(objectOfLayout('Loose')).toBeNull();
    expect(objectOfLayout('-Loose')).toBeNull();
  });
});

describe('the sections and the other parts of a layout that show fields', () => {
  it('reads each field of a section as a field of the object of the layout', () => {
    const analysis = written(
      INVOICE,
      section(
        '<behavior>Required</behavior><field>Name</field>',
        '<behavior>Edit</behavior><field>Amount__c</field>',
        '<emptySpace>true</emptySpace>',
        '<behavior>Readonly</behavior><field>Due_Date__c</field>',
        '<behavior>Edit</behavior><field>Shade__c</field>',
      ),
    ).analyse();
    expect(told(analysis)).toEqual([
      'reads CustomField:invoice__c.name listed-field 3 external',
      'reads CustomField:invoice__c.amount__c listed-field 3 resolved',
      'reads CustomField:invoice__c.due_date__c listed-field 3 resolved',
      // A custom field that no file defines.
      'reads CustomField:Shade__c listed-field 3 unresolved',
    ]);
    const layout = analysis.components.find((one) => one.key === key('Layout', INVOICE));
    expect(layout?.attrs).toEqual({});
    for (const one of layout?.references ?? []) {
      expect(one.origin, said(one)).toBe('parser:xml');
      expect(one.confidence, said(one)).toBe('confirmed');
    }
    expect(analysis.issues).toEqual([]);
  });

  it('reads the fields of the related content, the mini view, the lines, the highlights and the lookups', () => {
    const analysis = written(
      INVOICE,
      '<relatedContent><relatedContentItems><layoutItem><behavior>Readonly</behavior><field>Amount__c</field></layoutItem></relatedContentItems></relatedContent>',
      '<miniLayout><fields>Due_Date__c</fields><relatedLists><fields>Quantity__c</fields><relatedList>Invoice_Line__c.Invoice__c</relatedList></relatedLists></miniLayout>',
      '<multilineLayoutFields>Amount__c</multilineLayoutFields>',
      '<relatedObjects>OwnerId</relatedObjects>',
      '<summaryLayout><masterLabel>00h000000000001</masterLabel><sizeX>4</sizeX><sizeY>0</sizeY><summaryLayoutItems><field>Due_Date__c</field><posX>0</posX><posY>0</posY></summaryLayoutItems><summaryLayoutItems><customLink>Print_Invoice</customLink><posX>1</posX><posY>0</posY></summaryLayoutItems><summaryLayoutStyle>Default</summaryLayoutStyle></summaryLayout>',
    ).analyse();
    expect(told(analysis)).toEqual([
      'reads CustomField:invoice__c.amount__c listed-field 3 resolved',
      'reads CustomField:invoice__c.due_date__c listed-field 4 resolved',
      'references CustomField:invoice_line__c.invoice__c related-list 4 resolved',
      'reads CustomField:invoice_line__c.quantity__c listed-field 4 resolved',
      'reads CustomField:invoice__c.amount__c listed-field 5 resolved',
      // A lookup field whose record the mini view shows is not a field the layout shows the value of.
      'references CustomField:invoice__c.ownerid related-record 6 external',
      'reads CustomField:invoice__c.due_date__c listed-field 7 resolved',
      'references WebLink:invoice__c.print_invoice button 7 resolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('does not read a value that is no name of a field', () => {
    const analysis = written(
      INVOICE,
      section('<behavior>Edit</behavior><field>Amount__c, Due_Date__c</field>'),
    ).analyse();
    expect(told(analysis)).toEqual([]);
    expect(codes(analysis.issues)).toEqual(['warning NAME_NOT_READ']);
  });
});

describe('what a layout holds besides fields', () => {
  it('reads a link, a Visualforce page, an s-control and a canvas app of an item', () => {
    const analysis = written(
      INVOICE,
      section(
        '<customLink>Print_Invoice</customLink>',
        '<height>200</height><page>Invoice_Summary</page><showLabel>false</showLabel><showScrollbars>false</showScrollbars><width>100%</width>',
        '<scontrol>Old_Totals</scontrol>',
        '<canvas>Ledger_Canvas</canvas>',
      ),
      '<customButtons>Print_Invoice</customButtons>',
      '<customButtons>Mark_Paid</customButtons>',
      '<excludeButtons>Submit</excludeButtons>',
    ).analyse();
    expect(told(analysis)).toEqual([
      'references WebLink:invoice__c.print_invoice button 3 resolved',
      'references ApexPage:invoice_summary layout-item 3 resolved',
      // What the source does not hold.
      'references Scontrol:Old_Totals layout-item 3 unresolved',
      'references ConnectedApp:Ledger_Canvas layout-item 3 unresolved',
      'references WebLink:invoice__c.print_invoice button 4 resolved',
      'references WebLink:Mark_Paid button 5 unresolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads nothing of the panel of Salesforce, and warns of another component, a chart and an asset', () => {
    const analysis = written(
      INVOICE,
      section(
        '<component>runtime_sales_social:socialPanel</component><height>300</height>',
        '<component>sfa:socialPanel</component>',
        '<component>sfa:socialCard</component>',
        '<component>c:invoiceGauge</component>',
        '<reportChartComponent><cacheData>true</cacheData><contextFilterableField>CUST_ID</contextFilterableField><reportName>Invoices_By_Month</reportName></reportChartComponent>',
        '<analyticsCloudComponent><assetType>Dashboard</assetType><devName>Invoice_Board</devName></analyticsCloudComponent>',
      ),
    ).analyse();
    expect(told(analysis)).toEqual([]);
    expect(issues(analysis)).toEqual([
      'NAME_NOT_READ: line 3: the element "component" holds "c:invoiceGauge", which is not read as a name.',
      'NAME_NOT_READ: line 3: the element "reportName" holds "Invoices_By_Month", which names the report of a chart, which a layout names without its folder. It is not read.',
      'NAME_NOT_READ: line 3: the element "devName" holds "Invoice_Board", which names an asset of Analytics. It is not read.',
    ]);
  });

  it('reads the pages beside the feed and the parts of a console', () => {
    const analysis = written(
      INVOICE,
      '<feedLayout><autocollapsePublisher>false</autocollapsePublisher><feedFilters><feedFilterName>Late_Posts</feedFilterName><feedFilterType>Custom</feedFilterType></feedFilters><feedFilters><feedFilterType>AllUpdates</feedFilterType></feedFilters><leftComponents><componentType>Following</componentType></leftComponents><leftComponents><componentType>Visualforce</componentType><page>Invoice_Summary</page></leftComponents><rightComponents><componentType>Visualforce</componentType><page>Invoice_List</page></rightComponents></feedLayout>',
      '<customConsoleComponents><primaryTabComponents><containers><region>right</region><sidebarComponents><componentType>RelatedList</componentType><relatedLists><name>Invoice_Line__c.Invoice__c</name></relatedLists><relatedLists><name>RelatedNoteList</name></relatedLists></sidebarComponents><sidebarComponents><componentType>Lookup</componentType><createAction>Invoice__c.New_Line</createAction><lookup>OwnerId</lookup><updateAction>Invoice__c.Mark_Paid</updateAction></sidebarComponents></containers></primaryTabComponents><subtabComponents><containers><region>left</region><sidebarComponents><componentType>VisualforcePage</componentType><page>Invoice_Summary</page></sidebarComponents></containers></subtabComponents></customConsoleComponents>',
    ).analyse();
    expect(told(analysis)).toEqual([
      // On both sides of the feed.
      'references ApexPage:invoice_summary layout-item 3 resolved',
      'references ApexPage:Invoice_List layout-item 3 unresolved',
      'references CustomField:invoice_line__c.invoice__c related-list 4 resolved',
      'references CustomField:invoice__c.ownerid related-record 4 external',
      'references QuickAction:invoice__c.new_line action 4 resolved',
      'references QuickAction:Invoice__c.Mark_Paid action 4 unresolved',
      'references ApexPage:invoice_summary layout-item 4 resolved',
    ]);
    expect(issues(analysis)).toEqual([
      'NAME_NOT_READ: line 3: the element "feedFilterName" holds "Late_Posts", which names a filter of the feed. It is not read.',
    ]);
  });
});

describe('the related lists of a layout', () => {
  it('reads the list of a lookup: the field, the columns, the field it is sorted by and the buttons', () => {
    const analysis = written(
      INVOICE,
      '<relatedLists><customButtons>Stamp_Lines</customButtons><excludeButtons>New</excludeButtons><fields>NAME</fields><fields>Quantity__c</fields><fields>CreatedDate</fields><fields>Invoice__c.Due_Date__c</fields><fields>Invoice__c.NAME</fields><fields>Shade__c</fields><relatedList>Invoice_Line__c.Invoice__c</relatedList><sortField>Quantity__c</sortField><sortOrder>Desc</sortOrder></relatedLists>',
    ).analyse();
    expect(told(analysis)).toEqual([
      'references CustomField:invoice_line__c.invoice__c related-list 3 resolved',
      // A column of capitals names no field, also after the name of an object.
      'reads CustomField:invoice_line__c.quantity__c listed-field 3 resolved',
      'reads CustomField:invoice_line__c.createddate listed-field 3 external',
      // A field of the object of the layout itself, which the list shows through the field it is made of.
      'reads CustomField:invoice__c.due_date__c listed-field 3 resolved',
      'reads CustomField:Shade__c listed-field 3 unresolved',
      'reads CustomField:invoice_line__c.quantity__c sort 3 resolved',
      'references WebLink:invoice_line__c.stamp_lines button 3 resolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('follows no custom column and no button of a list of Salesforce, and says so', () => {
    const analysis = written(
      INVOICE,
      '<relatedLists><customButtons>Stamp_Lines</customButtons><fields>FULL_NAME</fields><fields>CONTACT.EMAIL</fields><fields>Title</fields><fields>Nickname__c</fields><fields>Account.NAME</fields><fields>Invoice__c.Due_Date__c</fields><relatedList>RelatedContactList</relatedList><sortField>Nickname__c</sortField></relatedLists>',
      '<relatedLists><relatedList>RelatedNoteList</relatedList></relatedLists>',
    ).analyse();
    // The column with an object in front says which object its field is of.
    expect(told(analysis)).toEqual(['reads CustomField:invoice__c.due_date__c listed-field 3 resolved']);
    expect(issues(analysis)).toEqual([
      'NAME_NOT_READ: line 3: the element "customButtons" holds "Stamp_Lines", a button of a related list whose name does not say which object it shows. The button is not read.',
      'PATH_NOT_FOLLOWED: line 3: it is not known which object "RelatedContactList" holds, so "Nickname__c" after it was not followed.',
      'PATH_NOT_FOLLOWED: line 3: it is not known which object "RelatedContactList" holds, so "Nickname__c" after it was not followed.',
    ]);
    const column = analysis.issues.find((one) => one.code === 'PATH_NOT_FOLLOWED');
    expect(column?.details).toMatchObject({ resource: 'RelatedContactList', notFollowed: ['Nickname__c'] });
  });

  it('reads a custom column of a list of Salesforce on the object in its name, where that has the field', () => {
    const list = (name: string, ...columns: string[]): string =>
      `<relatedLists>${columns.map((one) => `<fields>${one}</fields>`).join('')}<relatedList>${name}</relatedList></relatedLists>`;
    const source = written(
      'Campaign-Campaign Layout',
      list('RelatedCampaignMemberList', 'LAST_NAME', 'Nickname__c', 'Absent__c'),
      list('RelatedContactList', 'Nickname__c'),
      list('RelatedCampaignList', 'Nickname__c'),
      list('RelatedContactRoleList', 'Nickname__c'),
    );
    source.field('CampaignMember', 'Nickname__c', '<type>Text</type>', '<length>40</length>');
    source.field('Campaign', 'Nickname__c', '<type>Text</type>', '<length>40</length>');
    const analysis = source.analyse();
    expect(told(analysis, 'Campaign-Campaign Layout')).toEqual([
      'reads CustomField:campaignmember.nickname__c listed-field 3 resolved',
    ]);
    const layout = analysis.components.find((one) => one.key.startsWith('Layout:'));
    expect(layout?.references.map((one) => one.confidence)).toEqual(['probable']);
    // The description of an org says it as a file does.
    const alone = written('Campaign-Campaign Layout', list('RelatedCampaignMemberList', 'Absent__c'));
    const absent = { name: 'Absent__c', type: 'string', referenceTo: [], relationshipName: null };
    const descriptions = [{ name: 'CampaignMember', fields: [absent], childRelationships: [] }];
    const described = analyseSource(alone.tree, alone.listed, { descriptions });
    expect(told(described, 'Campaign-Campaign Layout')).toEqual([
      'reads CustomField:campaignmember.absent__c listed-field 3 external',
    ]);
    expect(described.issues).toEqual([]);
    // A field the object is not known to have, and the campaigns of a person, whose columns can be of either object.
    expect(issues(analysis)).toEqual([
      'PATH_NOT_FOLLOWED: line 3: it is not known which object "RelatedCampaignMemberList" holds, so "Absent__c" after it was not followed.',
      'PATH_NOT_FOLLOWED: line 4: it is not known which object "RelatedContactList" holds, so "Nickname__c" after it was not followed.',
      'PATH_NOT_FOLLOWED: line 5: it is not known which object "RelatedCampaignList" holds, so "Nickname__c" after it was not followed.',
      'PATH_NOT_FOLLOWED: line 6: it is not known which object "RelatedContactRoleList" holds, so "Nickname__c" after it was not followed.',
    ]);
  });

  it('takes an action whose name starts with an underscore for one of Salesforce', () => {
    const analysis = written(
      'EmailMessage-Email Message Layout',
      `<platformActionList><actionListContext>Record</actionListContext>${[
        'EmailMessage._Reply',
        'Case._LightningUpdateCase',
        'EmailMessage.-Reply',
      ]
        .map(
          (name) =>
            `<platformActionListItems><actionName>${name}</actionName><actionType>QuickAction</actionType></platformActionListItems>`,
        )
        .join('')}</platformActionList>`,
    ).analyse();
    expect(told(analysis, 'EmailMessage-Email Message Layout')).toEqual([]);
    expect(issues(analysis)).toEqual([
      'NAME_NOT_READ: line 3: the element "actionName" holds "EmailMessage.-Reply", which is not read as a name.',
    ]);
  });

  it('does not read a list whose name is of no form it knows, and follows no column of it', () => {
    const analysis = written(
      INVOICE,
      '<relatedLists><fields>Quantity__c</fields><fields>NAME</fields><relatedList>Lines.Of.Invoices</relatedList></relatedLists>',
    ).analyse();
    expect(told(analysis)).toEqual([]);
    expect(codes(analysis.issues).sort()).toEqual(['warning NAME_NOT_READ', 'warning PATH_NOT_FOLLOWED']);
  });
});

describe('a column of a related list that shows a field of another object', () => {
  /** A field of `object` that leads to the object `to`: a lookup field, or one of another `type`. */
  const leading = (source: Source, object: string, name: string, to: string, type = 'Lookup'): void => {
    source.field(
      object,
      name,
      `<type>${type}</type>`,
      `<referenceTo>${to}</referenceTo>`,
      `<relationshipName>${name.replace(/__c$/, '')}_Of_${object.replace(/__c$/, '')}</relationshipName>`,
    );
  };
  /** A layout of the invoice that lists what `list` names with these columns. */
  const listing = (list: string, ...columns: string[]): Source =>
    written(
      INVOICE,
      `<relatedLists>${columns.map((one) => `<fields>${one}</fields>`).join('')}<relatedList>${list}</relatedList><sortField>${columns[0] ?? 'NAME'}</sortField></relatedLists>`,
    );
  /**
   * The lines of an invoice in a crate, each the detail of both, and a layout of the invoice that lists them with
   * these columns.
   */
  const inCrates = (list: string, ...columns: string[]): Source => {
    const source = listing(list, ...columns);
    source.object('Crate__c', '<label>Crate</label>');
    source.field('Crate__c', 'Colour__c', '<type>Text</type>', '<length>20</length>');
    leading(source, 'Invoice_Line__c', 'Crate__c', 'Crate__c', 'MasterDetail');
    return source;
  };
  const LINES = 'Invoice_Line__c.Invoice__c';
  /** The references of the layout to a field whose record it shows, as `target confidence resolution`. */
  const through = (analysis: SourceAnalysis): string[] =>
    (analysis.components.find((one) => one.key === key('Layout', INVOICE))?.references ?? [])
      .filter((one) => viaOf(one) === 'related-record')
      .map((one) => [one.kind, one.to, one.confidence, one.resolution, one.toNameRaw].join(' '));

  it('refers to the one master-detail field of the child object that leads to that object, once for a list', () => {
    const analysis = inCrates(LINES, 'Crate__c.Colour__c', 'Crate__c.NAME', 'Quantity__c').analyse();
    expect(told(analysis)).toEqual([
      'references CustomField:invoice_line__c.invoice__c related-list 3 resolved',
      'reads CustomField:crate__c.colour__c listed-field 3 resolved',
      // The file of the field says where it leads: the layout names the object only.
      'references CustomField:invoice_line__c.crate__c related-record 3 resolved',
      'reads CustomField:invoice_line__c.quantity__c listed-field 3 resolved',
      'reads CustomField:crate__c.colour__c sort 3 resolved',
    ]);
    expect(through(analysis)).toEqual(['references CustomField:invoice_line__c.crate__c probable resolved Crate__c']);
    expect(analysis.issues).toEqual([]);
  });

  it('refers to each of several fields that lead there, as possible', () => {
    const source = inCrates(LINES, 'Crate__c.NAME');
    leading(source, 'Invoice_Line__c', 'Spare_Crate__c', 'Crate__c');
    const analysis = source.analyse();
    expect(through(analysis)).toEqual([
      'references CustomField:invoice_line__c.crate__c possible resolved Crate__c',
      'references CustomField:invoice_line__c.spare_crate__c possible resolved Crate__c',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('takes a lookup field that leads there, which is no master-detail field, as possible', () => {
    // Salesforce documents such a column for the other master-detail field of the child object only.
    const source = listing(LINES, 'Pallet__c.NAME');
    source.object('Pallet__c', '<label>Pallet</label>');
    leading(source, 'Invoice_Line__c', 'Pallet__c', 'Pallet__c');
    const analysis = source.analyse();
    expect(through(analysis)).toEqual(['references CustomField:invoice_line__c.pallet__c possible resolved Pallet__c']);
    // The child object has no other field the list could show the column through.
    expect(analysis.issues).toEqual([]);
  });

  it('says through which other field the list can show it where only a lookup field leads there', () => {
    // The crate of a line can have a pallet of its own: the column can be the pallet of the crate.
    const source = inCrates(LINES, 'Pallet__c.NAME');
    source.object('Pallet__c', '<label>Pallet</label>');
    leading(source, 'Invoice_Line__c', 'Pallet__c', 'Pallet__c');
    const analysis = source.analyse();
    expect(through(analysis)).toEqual(['references CustomField:invoice_line__c.pallet__c possible resolved Pallet__c']);
    expect(issues(analysis)).toEqual([
      'PATH_NOT_FOLLOWED: line 3: no master-detail field of "Invoice_Line__c" leads to "Pallet__c", so it is not known whether the related list shows it through a lookup field that leads there or through another of its fields.',
    ]);
    expect(analysis.issues[0]?.details).toMatchObject({
      object: 'Invoice_Line__c',
      leadsTo: 'Pallet__c',
      notFollowed: ['crate__c'],
      endsAt: 'field',
    });
  });

  it('adds nothing for a column of the object the list is made of a field to', () => {
    const analysis = inCrates(LINES, 'Invoice__c.Due_Date__c', 'Invoice__c.NAME').analyse();
    expect(through(analysis)).toEqual([]);
    expect(analysis.issues).toEqual([]);
    // Nor where the list is made of a lookup field, of an object with another field that leads elsewhere.
    const source = inCrates('Crate__c.Invoice__c', 'Invoice__c.NAME');
    source.object('Pallet__c', '<label>Pallet</label>');
    leading(source, 'Crate__c', 'Invoice__c', 'Invoice__c');
    leading(source, 'Crate__c', 'Pallet__c', 'Pallet__c');
    expect(through(source.analyse())).toEqual([]);
    expect(source.analyse().issues).toEqual([]);
  });

  it('adds nothing for a column written with the name of the object of the list in front', () => {
    const analysis = inCrates(LINES, 'Invoice_Line__c.Quantity__c').analyse();
    expect(told(analysis)).toEqual([
      'references CustomField:invoice_line__c.invoice__c related-list 3 resolved',
      'reads CustomField:invoice_line__c.quantity__c listed-field 3 resolved',
      'reads CustomField:invoice_line__c.quantity__c sort 3 resolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('says which fields are not followed where no file says that one leads to the object', () => {
    const analysis = inCrates(LINES, 'Account.NAME', 'Account.Shade__c').analyse();
    expect(through(analysis)).toEqual([]);
    expect(issues(analysis)).toEqual([
      'PATH_NOT_FOLLOWED: line 3: no file says that a field of "Invoice_Line__c" leads to "Account", so it is not known through which of its fields the related list shows it.',
    ]);
    // The warning bears on an answer that holds a field of one of these names (`engines/warnings.ts`). The field the
    // list is made of is none of them: the layout refers to it.
    expect(analysis.issues[0]?.details).toMatchObject({
      object: 'Invoice_Line__c',
      leadsTo: 'Account',
      notFollowed: ['crate__c'],
      endsAt: 'field',
    });
  });

  it('says nothing where the child object has no other field that leads to an object', () => {
    const analysis = listing(LINES, 'Account.NAME').analyse();
    expect(through(analysis)).toEqual([]);
    expect(analysis.issues).toEqual([]);
  });

  it('says nothing of a list of an object of Salesforce, whose fields can lead there without a file', () => {
    const source = inCrates('Opportunity.Invoice__c', 'Account.NAME');
    leading(source, 'Opportunity', 'Invoice__c', 'Invoice__c');
    expect(through(source.analyse())).toEqual([]);
    expect(source.analyse().issues).toEqual([]);
    // A custom field of it that leads there is one of several that can: `AccountId` of an opportunity has no file.
    leading(source, 'Opportunity', 'Keeper__c', 'Account');
    const analysis = source.analyse();
    expect(through(analysis)).toEqual(['references CustomField:opportunity.keeper__c possible resolved Account']);
    expect(analysis.issues).toEqual([]);
  });

  it('takes the fields of an object of a package for not all there, where the field of the list has no file', () => {
    // A repository holds the fields it adds to an object of a package, and not the fields of the package.
    const source = inCrates('kiln__Thing__c.kiln__Invoice__c', 'Crate__c.NAME', 'Account.NAME');
    leading(source, 'kiln__Thing__c', 'Minder__c', 'Crate__c', 'MasterDetail');
    const analysis = source.analyse();
    expect(through(analysis)).toEqual(['references CustomField:kiln__thing__c.minder__c possible resolved Crate__c']);
    expect(analysis.issues).toEqual([]);
  });

  it('takes a user for an object that a field of Salesforce of every object leads to', () => {
    // The owner of a line and who created it are users, and no file says so.
    const source = inCrates(LINES, 'User.Nickname__c');
    expect(through(source.analyse())).toEqual([]);
    expect(source.analyse().issues).toEqual([]);
    leading(source, 'Invoice_Line__c', 'Checker__c', 'User');
    const analysis = source.analyse();
    expect(through(analysis)).toEqual(['references CustomField:invoice_line__c.checker__c possible resolved User']);
    expect(analysis.issues).toEqual([]);
  });
});

describe('the actions of a layout', () => {
  it('reads the quick actions of both lists and the buttons among them', () => {
    const source = written(
      INVOICE,
      '<platformActionList><actionListContext>Record</actionListContext><platformActionListItems><actionName>Invoice__c.New_Line</actionName><actionType>QuickAction</actionType><sortOrder>0</sortOrder></platformActionListItems><platformActionListItems><actionName>Edit</actionName><actionType>StandardButton</actionType><sortOrder>1</sortOrder></platformActionListItems><platformActionListItems><actionName>Print_Invoice</actionName><actionType>CustomButton</actionType><sortOrder>2</sortOrder></platformActionListItems><platformActionListItems><actionName>CallHighlightAction</actionName><actionType>ProductivityAction</actionType><sortOrder>3</sortOrder></platformActionListItems></platformActionList>',
      '<quickActionList><quickActionListItems><quickActionName>FeedItem.TextPost</quickActionName></quickActionListItems><quickActionListItems><quickActionName>Invoice__c.New_Line</quickActionName></quickActionListItems><quickActionListItems><quickActionName>Mark_Paid</quickActionName></quickActionListItems><quickActionListItems><quickActionName>FeedItem.Jot_Note</quickActionName></quickActionListItems></quickActionList>',
    );
    const jot = source.file(
      'quickActions/FeedItem.Jot_Note.quickAction-meta.xml',
      xml('QuickAction', '<label>Jot a note</label>', '<type>Create</type>'),
    );
    source.listed.push({ type: 'QuickAction', fullName: 'FeedItem.Jot_Note', files: [jot] });
    const analysis = source.analyse();
    expect(told(analysis)).toEqual([
      // An action of the feed is one of Salesforce, and gives nothing, unless a file of the snapshot defines it.
      'references QuickAction:invoice__c.new_line action 4 resolved',
      'references QuickAction:Mark_Paid action 4 unresolved',
      'references QuickAction:feeditem.jot_note action 4 resolved',
      'references QuickAction:invoice__c.new_line action 3 resolved',
      'references WebLink:invoice__c.print_invoice button 3 resolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads an action of the feed among the actions of Lightning Experience the same way', () => {
    const items = ['FeedItem.Jot_Note', 'FeedItem.TextPost']
      .map(
        (name, index) =>
          `<platformActionListItems><actionName>${name}</actionName><actionType>QuickAction</actionType><sortOrder>${String(index)}</sortOrder></platformActionListItems>`,
      )
      .join('');
    const source = written(
      INVOICE,
      `<platformActionList><actionListContext>Record</actionListContext>${items}</platformActionList>`,
    );
    const jot = source.file(
      'quickActions/FeedItem.Jot_Note.quickAction-meta.xml',
      xml('QuickAction', '<label>Jot a note</label>', '<type>Create</type>'),
    );
    source.listed.push({ type: 'QuickAction', fullName: 'FeedItem.Jot_Note', files: [jot] });
    const analysis = source.analyse();
    expect(told(analysis)).toEqual(['references QuickAction:feeditem.jot_note action 3 resolved']);
    expect(analysis.issues).toEqual([]);
  });

  it('warns of an action of a type it does not know, of one without a type, and of a name that is none', () => {
    const analysis = written(
      INVOICE,
      '<platformActionList><actionListContext>Record</actionListContext><platformActionListItems><actionName>Tidy</actionName><actionType>Wonder</actionType><sortOrder>0</sortOrder></platformActionListItems><platformActionListItems><actionName>Sweep</actionName><sortOrder>1</sortOrder></platformActionListItems><platformActionListItems><actionName>Polish</actionName><actionType/><sortOrder>2</sortOrder></platformActionListItems></platformActionList>',
      '<quickActionList><quickActionListItems><quickActionName>New Line!</quickActionName></quickActionListItems></quickActionList>',
    ).analyse();
    expect(told(analysis)).toEqual([]);
    expect(issues(analysis)).toEqual([
      'NAME_NOT_READ: line 4: the element "quickActionName" holds "New Line!", which is not read as a name.',
      'NAME_NOT_READ: line 3: the element "actionType" holds "Wonder", which is no type of action of a page layout that is known here. The action is not read.',
      'NAME_NOT_READ: line 3: the element "actionName" holds "Sweep", and the action has no type. The action is not read.',
      // An element of the type that holds nothing says no more than none.
      'NAME_NOT_READ: line 3: the element "actionName" holds "Polish", and the action has no type. The action is not read.',
    ]);
  });

  it('reads the actions of a related list: the list as the layout names it, and a button of its object', () => {
    const actions = (list: string): string =>
      `<platformActionList><actionListContext>RelatedList</actionListContext><platformActionListItems><actionName>Stamp_Lines</actionName><actionType>CustomButton</actionType><sortOrder>0</sortOrder></platformActionListItems><platformActionListItems><actionName>New</actionName><actionType>StandardButton</actionType><sortOrder>1</sortOrder></platformActionListItems><relatedSourceEntity>${list}</relatedSourceEntity></platformActionList>`;
    const ofLookup = written(INVOICE, actions('Invoice_Line__c.Invoice__c')).analyse();
    expect(told(ofLookup)).toEqual([
      'references CustomField:invoice_line__c.invoice__c related-list 3 resolved',
      'references WebLink:invoice_line__c.stamp_lines button 3 resolved',
    ]);
    expect(ofLookup.issues).toEqual([]);
    // The name of a list of Salesforce does not say which object the button is of.
    const ofSalesforce = written(INVOICE, actions('RelatedNoteList')).analyse();
    expect(told(ofSalesforce)).toEqual([]);
    expect(issues(ofSalesforce)).toEqual([
      'NAME_NOT_READ: line 3: the element "actionName" holds "Stamp_Lines", a button of a related list whose name does not say which object it shows. The button is not read.',
    ]);
  });
});

describe('a layout that is not named after the object whose fields it shows', () => {
  /** A contact and an account with a field each, an activity with one, and a layout. */
  const people = (layout: string, ...lines: string[]): SourceAnalysis => {
    const source = written(layout, ...lines);
    source.object('Contact', '<label>Contact</label>');
    source.field('Contact', 'Nickname__c', '<type>Text</type>', '<length>40</length>');
    source.object('Account', '<label>Account</label>');
    source.field('Account', 'Outcome__c', '<type>Text</type>', '<length>40</length>');
    source.object('Activity', '<label>Activity</label>');
    source.field('Activity', 'Shade__c', '<type>Text</type>', '<length>40</length>');
    return source.analyse();
  };

  it('reads the fields of a person account on the account, and those of its contact with their ending', () => {
    const layout = 'PersonAccount-Lodger Layout';
    const analysis = people(
      layout,
      section(
        '<behavior>Edit</behavior><field>Outcome__c</field>',
        '<behavior>Edit</behavior><field>Nickname__pc</field>',
      ),
      '<customButtons>Print_Invoice</customButtons>',
    );
    expect(told(analysis, layout)).toEqual([
      'reads CustomField:account.outcome__c listed-field 3 resolved',
      'reads CustomField:contact.nickname__c listed-field 3 resolved',
      'references WebLink:Print_Invoice button 4 unresolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads the custom fields of a task and of an event on the activity', () => {
    for (const layout of ['Task-Call Layout', 'Event-Desk Layout']) {
      const analysis = people(layout, section('<behavior>Edit</behavior><field>Shade__c</field>'));
      expect(told(analysis, layout), layout).toEqual(['reads CustomField:activity.shade__c listed-field 3 resolved']);
      expect(analysis.issues, layout).toEqual([]);
    }
  });

  it('follows no field and reads no button of the layout of the global actions', () => {
    const layout = 'Global-Global Layout';
    const analysis = people(
      layout,
      section('<behavior>Edit</behavior><field>Outcome__c</field>'),
      '<customButtons>Print_Invoice</customButtons>',
      '<quickActionList><quickActionListItems><quickActionName>Mark_Paid</quickActionName></quickActionListItems></quickActionList>',
    );
    expect(told(analysis, layout)).toEqual(['references QuickAction:Mark_Paid action 5 unresolved']);
    expect(issues(analysis)).toEqual([
      'NAME_NOT_READ: line 4: the element "customButtons" holds "Print_Invoice", a button of a layout whose name does not say which object it shows. The button is not read.',
      'PATH_NOT_FOLLOWED: line 3: nothing says which object "Outcome__c" is a field of, so it was not followed.',
    ]);
  });
});
