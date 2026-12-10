/**
 * What an application says (`extraction/applications.ts`, decision record 0160): the page or component of each
 * override of an action, the object and the record type it is for, the profile it is for as a note, the utility bar,
 * the logo, the tabs and the fields of the mappings of a console.
 *
 * The first part runs on the fixture project and is measured with its answer key. The second runs on small files
 * that are written here, for what the fixture does not have.
 */
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Reference } from '../src/core/references.ts';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import type { AnalysedComponent } from '../src/extraction/analysed.ts';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { FIXTURES_DIR, loadAnswerKey } from './helpers/answer-key.ts';
import { key, Source, viaOf, xml } from './helpers/written-source.ts';

/** The file of the application of the fixture project. */
const FILE = 'force-app/main/default/applications/Billing.app-meta.xml';

/** A reference as the answer key says one: where it starts, where it stands, what it is, and how sure. */
const idOf = (reference: Reference): string => {
  const { file, line, column } = reference.location ?? { file: '', line: 0, column: 0 };
  const where = `${file}:${String(line)}:${String(column)}`;
  return `${reference.from} ${where}:${reference.kind}:${String(reference.to)} ${viaOf(reference)} ${reference.confidence}`;
};

describe('the application of the fixture project', () => {
  const answers = loadAnswerKey();
  const keyed = answers.references.filter((one) => one.file === FILE);
  let analysis: SourceAnalysis;
  let application: AnalysedComponent | undefined;

  beforeAll(async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    analysis = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components);
    application = analysis.components.find((one) => one.key === key('CustomApplication', 'Billing'));
  });

  it('gives every reference of the key, and no other', () => {
    // The page it assigns to invoices, the object of the override, and the tab of invoices.
    expect(keyed).toHaveLength(3);
    expect(application?.references.map(idOf).sort()).toEqual(
      keyed.map((one) => `${one.from} ${one.id} ${one.via} ${one.tier}`).sort(),
    );
  });

  it('is read by the reader of XML, names what the project holds, and is no issue', () => {
    expect(application?.attrs).toEqual({});
    for (const one of application?.references ?? []) {
      expect(one.origin, idOf(one)).toBe('parser:xml');
      expect(one.resolution, idOf(one)).toBe('resolved');
    }
    expect(analysis.issues.filter((one) => one.componentKey === application?.key)).toEqual([]);
  });
});

describe('small applications that are written here', () => {
  /** An invoice with a record type, and an application with the lines of its file. */
  const written = (...lines: string[]): Source => {
    const source = new Source();
    source.object('Invoice__c', '<label>Invoice</label>');
    const recordType = source.file(
      'objects/Invoice__c/recordTypes/Standard_Invoice.recordType-meta.xml',
      xml('RecordType', '<fullName>Standard_Invoice</fullName>', '<active>true</active>', '<label>Standard</label>'),
    );
    source.listed.push({ type: 'RecordType', fullName: 'Invoice__c.Standard_Invoice', files: [recordType] });
    const path = source.file('applications/Lantern.app-meta.xml', xml('CustomApplication', ...lines));
    source.listed.push({ type: 'CustomApplication', fullName: 'Lantern', files: [path] });
    return source;
  };
  /** The references of the application as `kind target via line`, a target the source does not hold as written. */
  const told = (analysis: SourceAnalysis): string[] =>
    (analysis.components.find((one) => one.key === key('CustomApplication', 'Lantern'))?.references ?? []).map(
      (one) => `${one.kind} ${one.to ?? `${one.toType}:${one.toNameRaw}`} ${viaOf(one)} ${String(one.location?.line)}`,
    );

  it('reads the page of each override of both kinds, and what it is for', () => {
    const analysis = written(
      '<actionOverrides><actionName>View</actionName><content>Invoice_Credit_Page</content><formFactor>Large</formFactor><skipRecordTypeSelect>false</skipRecordTypeSelect><type>Flexipage</type><pageOrSobjectType>Invoice__c</pageOrSobjectType></actionOverrides>',
      // The home page names no object.
      '<actionOverrides><actionName>Tab</actionName><content>Lantern_Home</content><formFactor>Large</formFactor><skipRecordTypeSelect>false</skipRecordTypeSelect><type>Flexipage</type><pageOrSobjectType>standard-home</pageOrSobjectType></actionOverrides>',
      '<profileActionOverrides><actionName>View</actionName><content>Invoice_Credit_Page</content><formFactor>Large</formFactor><pageOrSobjectType>Invoice__c</pageOrSobjectType><recordType>Invoice__c.Standard_Invoice</recordType><type>Flexipage</type><profile>Custom: Keeper Profile</profile></profileActionOverrides>',
    ).analyse();
    expect(told(analysis)).toEqual([
      'references FlexiPage:Invoice_Credit_Page action-override 3',
      'references CustomObject:invoice__c action-override 3',
      'references FlexiPage:Lantern_Home action-override 4',
      'references FlexiPage:Invoice_Credit_Page action-override 5',
      'references CustomObject:invoice__c action-override 5',
      'references RecordType:invoice__c.standard_invoice action-override 5',
    ]);
    // The profile is no reference, so that a walk does not go through it: each reference of its override keeps it.
    const application = analysis.components.find((one) => one.key === key('CustomApplication', 'Lantern'));
    expect(application?.references.map((one) => one.attrs?.['profile'] ?? null)).toEqual([
      null,
      null,
      null,
      'Custom: Keeper Profile',
      'Custom: Keeper Profile',
      'Custom: Keeper Profile',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads nothing of an override that assigns no page', () => {
    const analysis = written(
      '<actionOverrides><actionName>View</actionName><formFactor>Large</formFactor><skipRecordTypeSelect>false</skipRecordTypeSelect><type>Default</type><pageOrSobjectType>Invoice__c</pageOrSobjectType></actionOverrides>',
      '<profileActionOverrides><actionName>View</actionName><formFactor>Large</formFactor><pageOrSobjectType>Invoice__c</pageOrSobjectType><recordType>Invoice__c.Standard_Invoice</recordType><type>Standard</type><profile>Admin</profile></profileActionOverrides>',
    ).analyse();
    expect(told(analysis)).toEqual([]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads the utility bar, the asset of the logo and the tabs of each kind, and no standard tab', () => {
    const analysis = written(
      '<brand><headerColor>#0070D2</headerColor><logo>lanternLogo</logo><logoVersion>1</logoVersion><shouldOverrideOrgTheme>false</shouldOverrideOrgTheme></brand>',
      '<defaultLandingTab>Wick</defaultLandingTab>',
      '<subscriberTabs>Taper</subscriberTabs>',
      '<tabs>standard-Account</tabs>',
      '<tabs>Invoice__c</tabs>',
      '<utilityBar>Lantern_Utility_Bar</utilityBar>',
      '<workspaceConfig><mappings><tab>standard-Case</tab></mappings><mappings><tab>Invoice__c</tab></mappings></workspaceConfig>',
    ).analyse();
    expect(told(analysis)).toEqual([
      'references FlexiPage:Lantern_Utility_Bar utility-bar 8',
      'references ContentAsset:lanternLogo logo 3',
      'references CustomTab:Invoice__c tab 7',
      'references CustomTab:Taper tab 5',
      'references CustomTab:Wick tab 4',
      'references CustomTab:Invoice__c tab 9',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads the tabs and the document of the logo of an older file', () => {
    const source = written(
      '<logo>Lantern_Documents/Lantern_Logo.gif</logo>',
      '<tab>Wick</tab>',
      '<tab>standard-Contact</tab>',
      '<tab>Invoice__c</tab>',
    );
    // The name of a document holds its folder and its own name, without the ending of its file.
    const logo = source.file('documents/Lantern_Documents/Lantern_Logo.gif', 'GIF89a');
    source.listed.push({ type: 'Document', fullName: 'Lantern_Documents/Lantern_Logo', files: [logo] });
    const analysis = source.analyse();
    expect(told(analysis)).toEqual([
      'references Document:lantern_documents/lantern_logo logo 3',
      'references CustomTab:Wick tab 4',
      'references CustomTab:Invoice__c tab 6',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads the field by which a console opens a record of a tab under another, from the object of the tab', () => {
    const source = written(
      '<workspaceConfig>',
      '<mappings><fieldName>AccountId</fieldName><tab>standard-Contact</tab></mappings>',
      '<mappings><fieldName>Account__c</fieldName><tab>Invoice__c</tab></mappings>',
      '<mappings><tab>standard-Account</tab></mappings>',
      '</workspaceConfig>',
    );
    source.field(
      'Invoice__c',
      'Account__c',
      '<label>Account</label>',
      '<referenceTo>Account</referenceTo>',
      '<relationshipName>Invoices</relationshipName>',
      '<type>Lookup</type>',
    );
    const analysis = source.analyse();
    expect(told(analysis)).toEqual([
      'references CustomTab:Invoice__c tab 5',
      'references CustomField:contact.accountid console-field 4',
      'references CustomField:invoice__c.account__c console-field 5',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('says that a field of a console is not read where its tab is no tab of an object', () => {
    const analysis = written(
      '<workspaceConfig><mappings><fieldName>Account__c</fieldName><tab>Wick</tab></mappings></workspaceConfig>',
    ).analyse();
    expect(told(analysis)).toEqual(['references CustomTab:Wick tab 3']);
    expect(analysis.issues.map((one) => `${one.severity} ${one.code} ${one.message}`)).toEqual([
      'warning NAME_NOT_READ applications/Lantern.app-meta.xml, line 3: the element "fieldName" holds "Account__c", a field of the records of the tab of the mapping, and the tab is no tab of an object. It is not read.',
    ]);
  });

  it('says that the settings of a console of the older kind are not read where they name something', () => {
    const named = written(
      '<consoleConfig><componentList><alignment>left</alignment><components>LanternView</components></componentList><headerColor>#0070D2</headerColor></consoleConfig>',
    ).analyse();
    expect(told(named)).toEqual([]);
    expect(named.issues.map((one) => [one.severity, one.code, one.details?.['element']])).toEqual([
      ['warning', 'NAME_NOT_READ', 'components'],
    ]);
    const notified = written(
      '<consoleConfig><pushNotifications><fieldNames>Status__c</fieldNames><objectName>Invoice__c</objectName></pushNotifications></consoleConfig>',
    ).analyse();
    expect(notified.issues.map((one) => one.message)).toEqual([
      'applications/Lantern.app-meta.xml, line 3: the element "objectName" holds "Invoice__c", which stands in the settings of a console of the older kind of application (consoleConfig). They can name objects, fields and components, and are not read.',
    ]);
    // Colours, the side of the list of components and the ways a list is refreshed name nothing.
    const colours = written(
      '<consoleConfig><componentList><alignment>left</alignment></componentList><headerColor>#0070D2</headerColor><listRefreshMethod>none</listRefreshMethod></consoleConfig>',
    ).analyse();
    expect(colours.issues).toEqual([]);
  });

  it('says that a record type without its object is not read', () => {
    const analysis = written(
      '<profileActionOverrides><actionName>View</actionName><content>Invoice_Credit_Page</content><formFactor>Large</formFactor><pageOrSobjectType>Invoice__c</pageOrSobjectType><recordType>Standard_Invoice</recordType><type>Flexipage</type><profile>Admin</profile></profileActionOverrides>',
    ).analyse();
    expect(told(analysis)).toEqual([
      'references FlexiPage:Invoice_Credit_Page action-override 3',
      'references CustomObject:invoice__c action-override 3',
    ]);
    expect(analysis.issues.map((one) => `${one.severity} ${one.code} ${String(one.componentKey)}`)).toEqual([
      'warning NAME_NOT_READ CustomApplication:lantern',
    ]);
  });

  it('reads an application with nothing to read as no issue', () => {
    const analysis = written(
      '<label>Lantern</label>',
      '<navType>Standard</navType>',
      '<uiType>Lightning</uiType>',
    ).analyse();
    expect(told(analysis)).toEqual([]);
    expect(analysis.issues).toEqual([]);
    expect(analysis.components.find((one) => one.key === key('CustomApplication', 'Lantern'))?.attrs).toEqual({});
  });
});
