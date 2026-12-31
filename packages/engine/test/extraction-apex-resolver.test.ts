/**
 * What the code of Apex refers to (decision record 0087): fields of records, also through relationships, the
 * variables and properties of classes, tokens and DML, checked against the files and the descriptions.
 *
 * The first part runs on the fixture project and is measured with its answer key. The second runs on small classes
 * that are written here, for what the fixture does not have.
 */
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { shippedStandardModel, standardObjectsFor } from '../src/api/standard-model.ts';
import type { Reference } from '../src/core/references.ts';
import type { AnalysisIssue } from '../src/extraction/analysed.ts';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { MOST_HELD } from '../src/extraction/apex-texts.ts';
import type { ObjectDescription } from '../src/sources/describe.ts';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { FIXTURES_DIR, loadAnswerKey, ofMetadata, tierInRepository as repositoryTier } from './helpers/answer-key.ts';
import { ApexSource, viaOf, xml } from './helpers/written-source.ts';

/** The ways of naming a target that this part of the resolver reads. */
const VIAS: ReadonlySet<string> = new Set(['field', 'token', 'dml', 'soql', 'sosl', 'call', 'new']);
/** The way of naming a target in a text (decision record 0090). */
const TEXT: ReadonlySet<string> = new Set(['text']);
const isApexFile = (file: string): boolean => /\.(?:cls|trigger)$/.test(file);
const isApex = (key: string): boolean => key.startsWith('ApexClass:') || key.startsWith('ApexTrigger:');

const idOf = (reference: Reference): string => {
  const { file, line, column } = reference.location ?? { file: '', line: 0, column: 0 };
  const op = reference.attrs?.['op'];
  return `${reference.from} ${file}:${String(line)}:${String(column)}:${reference.kind}:${String(reference.to)} ${viaOf(reference)} ${reference.confidence}${typeof op === 'string' ? ` ${op}` : ''}`;
};

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

describe('the code of the Apex of the fixture project', () => {
  const answers = loadAnswerKey();
  /** The tier of the key as an analysis of a repository gives it: a field of Salesforce is checked by nothing. */
  const tierInRepository = repositoryTier(answers);
  const keyed = answers.references.filter((one) => isApexFile(one.file) && VIAS.has(one.via));
  const idOfKeyed = (one: (typeof keyed)[number]): string =>
    `${one.from} ${one.id} ${one.via} ${tierInRepository(one)}${one.op === undefined ? '' : ` ${one.op}`}`;
  let analysis: SourceAnalysis;
  let references: readonly Reference[];

  beforeAll(async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    // As `orglens snapshot` analyses a repository: with the model of the standard objects the engine ships (decision
    // record 0187).
    analysis = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components, {
      apex: reader,
      standard: standardObjectsFor(shippedStandardModel(), undefined),
    });
    references = analysis.components
      .filter((one) => isApex(one.key))
      .flatMap((one) => one.references)
      .filter((one) => VIAS.has(viaOf(one)));
  });

  it('takes the 16 references of the key to a standard field the model holds as confirmed, and the 13 of the invoice as probable', () => {
    // The pass mark of work package 9 of the plan of the gate: the key says `confirmed`, and a repository checks a
    // field of Salesforce against the model of the standard objects alone (decision record 0187).
    const standard = new Set<string>(answers.standard);
    const ofSalesforce = answers.references.filter(
      (one) =>
        isApexFile(one.file) && one.tier === 'confirmed' && one.to.startsWith('CustomField:') && standard.has(one.to),
    );
    const kept = ofSalesforce.filter((one) => tierInRepository(one) === 'confirmed');
    expect([ofSalesforce.length, kept.length]).toEqual([29, 16]);
    expect([...new Set(kept.map((one) => one.to))].sort()).toEqual([
      'CustomField:account.name',
      'CustomField:contact.accountid',
      'CustomField:contact.email',
      'CustomField:contact.lastname',
      'CustomField:event.whatid',
      'CustomField:task.ownerid',
      'CustomField:task.subject',
      'CustomField:task.whatid',
    ]);
    // The invoice is no standard object: its standard fields stay `probable` in a repository.
    expect([...new Set(ofSalesforce.filter((one) => !kept.includes(one)).map((one) => one.to))].sort()).toEqual([
      'CustomField:invoice__c.createddate',
      'CustomField:invoice__c.name',
      'CustomField:invoice__c.ownerid',
    ]);
  });

  it('gives every reference of the key of a field, a variable, a token, DML, a query and a call, at its place, and no other', () => {
    expect(keyed).toHaveLength(384);
    expect(keyed.filter((one) => one.stretch)).toEqual([]);
    const found = references.map(idOf).sort();
    expect(keyed.map(idOfKeyed).filter((id) => !found.includes(id))).toEqual([]);
    const all = new Set(keyed.map(idOfKeyed));
    expect(found.filter((id) => !all.has(id))).toEqual([]);
    expect(new Set(found).size).toBe(found.length);
  });

  it('gives every reference of the key of a name in a text, at its place and tier, and no other', () => {
    const texts = answers.references.filter((one) => isApexFile(one.file) && one.via === 'text');
    const found = analysis.components
      .filter((one) => isApex(one.key))
      .flatMap((one) => one.references)
      .filter((one) => viaOf(one) === 'text')
      .map(idOf)
      .sort();
    const wanted = texts.filter((one) => !one.stretch).map(idOfKeyed);
    expect(wanted).toHaveLength(73);
    // Of them, the names that a record of custom metadata and a field set hold (decision record 0092).
    expect(texts.filter((one) => !one.stretch && ofMetadata(one))).toHaveLength(11);
    expect(wanted.filter((id) => !found.includes(id))).toEqual([]);
    const all = new Set(texts.map(idOfKeyed));
    expect(found.filter((id) => !all.has(id))).toEqual([]);
    // The key calls a stretch only the object of a query whose fields are a list, which an analyser that does not
    // follow the list reports. This one follows a list constant of another class and a list that the code fills in,
    // and reports their fields instead (decision record 0180).
    expect(texts.filter((one) => one.stretch).map(idOfKeyed)).toEqual([
      'ApexClass:invoiceselector#method:summaries() force-app/main/default/classes/InvoiceSelector.cls:19:43:reads:CustomObject:invoice__c text possible',
      'ApexClass:invoicequeries#method:matching(string,string) force-app/main/default/classes/InvoiceQueries.cls:20:72:reads:CustomObject:invoice__c text possible',
    ]);
    expect(texts.filter((one) => one.stretch && found.includes(idOfKeyed(one)))).toEqual([]);
    expect(new Set(found).size).toBe(found.length);
  });

  it('reports none of them where the key forbids a reference', () => {
    const forbidden = answers.negatives.filter((one) => isApexFile(one.file));
    expect(forbidden.length).toBeGreaterThan(20);
    for (const negative of forbidden) {
      const hit = references.filter(
        (one) => one.location?.file === negative.file && one.location.line === negative.line && one.to === negative.not,
      );
      expect(hit.map(idOf), `${negative.file}:${String(negative.line)}`).toEqual([]);
    }
  });

  it('warns at each place of Apex that the key does not know, and nowhere else', () => {
    const unknown = answers.unknowns.filter((one) => isApexFile(one.file));
    const warned = analysis.issues.filter((one) => one.componentKey !== null && isApex(one.componentKey));
    const placeOf = (one: AnalysisIssue): string => {
      const { path, line, column } = one.details as { path: string; line: number; column: number };
      return `${path}:${String(line)}:${String(column)}`;
    };
    expect(warned.map(placeOf).sort()).toEqual(
      unknown.map((one) => `${one.file}:${String(one.line)}:${String(one.column)}`).sort(),
    );
    const classes = 'force-app/main/default/classes';
    const at = (file: string, line: number, column: number): Record<string, unknown> => ({
      path: `${classes}/${file}`,
      line,
      column,
    });
    expect(warned.map((one) => [one.componentKey, one.code, one.details])).toEqual([
      // A name of a field read on a record of no known object.
      [
        'ApexClass:dynamicaccess#method:fieldof(sobject)',
        'PATH_NOT_FOLLOWED',
        {
          ...at('DynamicAccess.cls', 10, 28),
          notFollowed: ['Risk_Score__c'],
          endsAt: 'field',
          origin: 'parser:apex',
          via: 'text',
        },
      ],
      // A field the caller names, of a record of no known object: it can be any field.
      [
        'ApexClass:dynamicaccess#method:copyfield(sobject,sobject,string)',
        'PATH_NOT_FOLLOWED',
        { ...at('DynamicAccess.cls', 26, 35), notFollowed: [], origin: 'parser:apex', via: 'text' },
      ],
      [
        'ApexClass:dynamicaccess#method:copyfield(sobject,sobject,string)',
        'PATH_NOT_FOLLOWED',
        { ...at('DynamicAccess.cls', 27, 20), notFollowed: [], origin: 'parser:apex', via: 'text' },
      ],
      // DML on a list of `SObject`.
      [
        'ApexClass:invoiceevents#method:saveall(list<sobject>)',
        'PATH_NOT_FOLLOWED',
        { ...at('InvoiceEvents.cls', 7, 9), op: 'update', notFollowed: [], endsAt: 'object', origin: 'parser:apex' },
      ],
      // An object the caller names.
      [
        'ApexClass:invoiceevents#method:describebyname(string)',
        'PATH_NOT_FOLLOWED',
        { ...at('InvoiceEvents.cls', 40, 47), notFollowed: [], endsAt: 'object', origin: 'parser:apex', via: 'text' },
      ],
      // A class the caller names.
      [
        'ApexClass:invoicenotifications#method:byname(string)',
        'PATH_NOT_FOLLOWED',
        { ...at('InvoiceNotifications.cls', 27, 47), notFollowed: [], origin: 'parser:apex', via: 'text' },
      ],
      // A query of an object and a field that the caller names: each where it enters the text.
      [
        'ApexClass:invoiceselector#method:anyobject(string,string)',
        'PATH_NOT_FOLLOWED',
        { ...at('InvoiceSelector.cls', 28, 66), notFollowed: [], endsAt: 'object', origin: 'parser:apex', via: 'text' },
      ],
      [
        'ApexClass:invoiceselector#method:anyobject(string,string)',
        'PATH_NOT_FOLLOWED',
        { ...at('InvoiceSelector.cls', 28, 43), notFollowed: [], origin: 'parser:apex', via: 'text' },
      ],
    ]);
  });
});

describe('the resolver of Apex', () => {
  const lookup = (to: string, relationship: string): string[] => [
    `<referenceTo>${to}</referenceTo>`,
    `<relationshipName>${relationship}</relationshipName>`,
    '<type>Lookup</type>',
  ];
  /**
   * The analysis of a source of classes and triggers, with the object `Invoice__c`, its fields `Amount__c` and
   * `Status__c`, and its lookup `Account__c` to the account, whose child relationship is `Invoices__r`.
   */
  const analysed = (
    write: (source: ApexSource) => void,
    descriptions?: readonly ObjectDescription[],
    objects?: readonly string[],
  ): SourceAnalysis => {
    const source = new ApexSource();
    source.object('Invoice__c', '<label>Invoice</label>');
    source.field('Invoice__c', 'Amount__c', '<type>Currency</type>');
    source.field('Invoice__c', 'Status__c', '<type>Picklist</type>');
    source.field('Invoice__c', 'Account__c', ...lookup('Account', 'Invoices'));
    write(source);
    return analyseSource(source.tree, source.listed, {
      apex: reader,
      ...(descriptions === undefined ? {} : { descriptions }),
      ...(objects === undefined ? {} : { objects }),
    });
  };
  const code = (...lines: string[]): string => [...lines, ''].join('\n');
  /**
   * What the members refer to beyond the types they use, by the ways of `vias`: `line:column kind target [name] via
   * tier resolution`. A class a text names is used as a type.
   */
  const said = (analysis: SourceAnalysis, vias: ReadonlySet<string> = VIAS): string[] =>
    analysis.components
      .filter((one) => isApex(one.key))
      .flatMap((one) => one.references)
      .filter((one) => vias.has(viaOf(one)) && (one.kind !== 'uses-type' || viaOf(one) === 'text'))
      .map((one) => {
        const op = one.attrs?.['op'];
        const object = one.attrs?.['object'];
        return [
          `${String(one.location?.line)}:${String(one.location?.column)} ${one.kind} ${String(one.to)} [${one.toNameRaw}]`,
          `${viaOf(one)} ${one.confidence} ${one.resolution}`,
          ...(typeof op === 'string' ? [op] : []),
          ...(typeof object === 'string' ? [`of ${object}`] : []),
        ].join(' ');
      });
  /** The warnings as `CODE line:column` with their details but the place. */
  const warned = (issues: readonly AnalysisIssue[]): string[] =>
    issues.map((one) => {
      const { path, line, column, ...rest } = one.details ?? {};
      expect(one.severity).toBe('warning');
      expect(typeof path).toBe('string');
      return `${one.code} ${JSON.stringify(line)}:${JSON.stringify(column)} ${JSON.stringify(rest)}`;
    });

  it('reads and writes a field of a record, also through a relationship, with the tier of what checks it', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Fields',
        code(
          'public class Fields {',
          '    void m(Invoice__c inv, Contact c, Account acc) {',
          '        Decimal a = inv.Amount__c;',
          '        inv.Amount__c = 2;',
          '        inv.Amount__c += 1;',
          '        String n = inv.Account__r.Name;',
          '        String m = inv.Missing__c;',
          '        Id parent = c.AccountId;',
          '        String o = c.Account.Industry;',
          '        String p = inv.Owner.Name;',
          '        Id i = inv.Id;',
          '        Integer j = acc.Contacts.size();',
          '        String q = acc.Industry;',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      '3:25 reads CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
      '4:13 writes CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
      '5:13 reads CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
      '5:13 writes CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
      '6:24 reads CustomField:invoice__c.account__c [Account__r] field confirmed resolved',
      // A field that no file defines is `probable`: in a repository nothing checks it (decision record 0087).
      '6:35 reads CustomField:account.name [Name] field probable external',
      '7:24 reads null [Missing__c] field probable unresolved of Invoice__c',
      // Also one that the short lists name, which says only that it is a field and not a child relationship.
      '8:23 reads CustomField:contact.accountid [AccountId] field probable external',
      '9:22 reads CustomField:contact.accountid [Account] field probable external',
      '9:30 reads CustomField:account.industry [Industry] field probable external',
      // `Owner` is the field `OwnerId` of every object, and leads to a user.
      '10:24 reads CustomField:invoice__c.ownerid [Owner] field probable external',
      '10:30 reads CustomField:user.name [Name] field probable external',
      // The field `Id` gives nothing. A child relationship refers to the lookup field behind it.
      '12:25 references CustomField:contact.accountid [Contacts] field probable external',
      '13:24 reads CustomField:account.industry [Industry] field probable external',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('warns where a relationship leads to no known object, and where a child relationship nothing defines is a list', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Children',
        code(
          'public class Children {',
          '    List<SObject> rows;',
          '    void m(Account acc, Task t) {',
          '        for (Invoice__c inv : acc.Invoices__r) { Decimal a = inv.Amount__c; }',
          '        String w = t.What.Name;',
          '        Id what = t.WhatId;',
          '        Id who = t.Who.Id;',
          '        String g = acc.Partner__r.Name;',
          '        for (SObject one : acc.Things__r) { }',
          '        SObject first = acc.Others__r[0];',
          '        List<SObject> copy = new List<SObject>(acc.Copies__r);',
          '        Boolean has = acc.Checked__r != null;',
          '        rows.addAll(acc.Added__r);',
          '        List<SObject> given = acc.Given__r;',
          '        rows = acc.Assigned__r;',
          '        take(acc.Taken__r);',
          '        Integer n = acc.Partners.size();',
          '        List<List<SObject>> nested = new List<List<SObject>>{ acc.Nested__r };',
          '        Map<Id, List<SObject>> byId = new Map<Id, List<SObject>>{ acc.Id => acc.Mapped__r };',
          '        String o = t.What.Owner.Name;',
          '        acc.Agent__r.Owner.Name = null;',
          "        Object f = acc.Guessed__r.get('Name');",
          '        acc.Cleared__r.clear();',
          '    }',
          '    List<SObject> back(Account acc) { return acc.Returned__r; }',
          '    void take(List<SObject> rows) { }',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      '4:35 references CustomField:invoice__c.account__c [Invoices__r] field confirmed resolved',
      '4:66 reads CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
      // `What` can lead to records of many objects: the field is read, and what stands after it is not followed.
      '5:22 reads CustomField:task.whatid [What] field probable external',
      '6:21 reads CustomField:task.whatid [WhatId] field probable external',
      '7:20 reads CustomField:task.whoid [Who] field probable external',
      // A name of a relationship that nothing defines is taken for the lookup the rule names.
      '8:24 reads null [Partner__r] field probable unresolved of Account',
      '12:27 reads null [Checked__r] field probable unresolved of Account',
      '13:9 reads ApexClass:children#var:rows [rows] field confirmed resolved',
      '15:9 writes ApexClass:children#var:rows [rows] field confirmed resolved',
      '16:9 calls ApexClass:children#method:take(list<sobject>) [take] call confirmed resolved',
      '20:22 reads CustomField:task.whatid [What] field probable external',
      '21:13 reads null [Agent__r] field probable unresolved of Account',
      // `get` with a text and `clear` are methods of a record too: they say nothing of a list.
      '22:24 reads null [Guessed__r] field probable unresolved of Account',
      '23:13 reads null [Cleared__r] field probable unresolved of Account',
    ]);
    const child = (line: number, column: number, name: string): string =>
      `PATH_NOT_FOLLOWED ${String(line)}:${String(column)} {"relationship":"${name}","notFollowed":[],"origin":"parser:apex"}`;
    expect(warned(analysis.issues)).toEqual([
      'PATH_NOT_FOLLOWED 5:22 {"relationship":"What","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex"}',
      'RELATIONSHIP_GUESSED 8:24 {"relationship":"Partner__r","object":"Account","field":"Partner__c"}',
      'PATH_NOT_FOLLOWED 8:24 {"relationship":"Partner__r","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex"}',
      // Where the code uses the name as a list, it is a child relationship: it is no lookup, and nothing of it is
      // followed. A loop, an index, a constructor, a method of a list, a list it is given to, as a value, to a
      // variable, to a parameter or as what a method gives back.
      child(9, 32, 'Things__r'),
      child(10, 29, 'Others__r'),
      child(11, 52, 'Copies__r'),
      'RELATIONSHIP_GUESSED 12:27 {"relationship":"Checked__r","object":"Account","field":"Checked__c"}',
      child(13, 25, 'Added__r'),
      child(14, 35, 'Given__r'),
      child(15, 20, 'Assigned__r'),
      child(16, 18, 'Taken__r'),
      // So is a name of Salesforce that nothing checks.
      child(17, 25, 'Partners'),
      // And a value of a list of lists or of a map of lists.
      child(18, 67, 'Nested__r'),
      child(19, 81, 'Mapped__r'),
      // Every name after a relationship that is not followed is one of the warning, as for a flow.
      'PATH_NOT_FOLLOWED 20:22 {"relationship":"What","notFollowed":["Owner","Name"],"endsAt":"field","origin":"parser:apex"}',
      'RELATIONSHIP_GUESSED 21:13 {"relationship":"Agent__r","object":"Account","field":"Agent__c"}',
      'PATH_NOT_FOLLOWED 21:13 {"relationship":"Agent__r","notFollowed":["Owner","Name"],"endsAt":"field","origin":"parser:apex"}',
      'RELATIONSHIP_GUESSED 22:24 {"relationship":"Guessed__r","object":"Account","field":"Guessed__c"}',
      // The field that `get` names in a text is read after the relationship, as one after a dot.
      'PATH_NOT_FOLLOWED 22:24 {"relationship":"Guessed__r","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex","via":"text"}',
      'RELATIONSHIP_GUESSED 23:13 {"relationship":"Cleared__r","object":"Account","field":"Cleared__c"}',
      child(25, 50, 'Returned__r'),
    ]);
    expect(analysis.issues.find((one) => one.details?.['line'] === 20)?.message).toBe(
      'classes/Children.cls, line 20: it is not known which object "What" of "Task" leads to, so "Owner.Name" after it was not followed.',
    );
  });

  it('writes the object of DML, with the field an upsert tells records apart by, and warns where nothing says it', () => {
    const analysis = analysed((source) => {
      source.field('Invoice__c', 'External_Id__c', '<externalId>true</externalId>', '<type>Text</type>');
      // A lookup names the object `Vendor__c`, which no file defines.
      source.field('Invoice__c', 'Vendor__c', ...lookup('Vendor__c', 'Invoices'));
      source.apexClass(
        'Writes',
        code(
          'public class Writes {',
          '    void m(Invoice__c inv, List<Invoice__c> invs, List<SObject> rows, Invoice_Event__e evt) {',
          '        insert inv;',
          '        update as user invs;',
          '        upsert invs Invoice__c.External_Id__c;',
          '        delete [SELECT Id FROM PermissionSetAssignment WHERE Id = null];',
          "        insert new PermissionSet(Name = 'x', Label = 'y');",
          '        PermissionSet ps = new PermissionSet();',
          '        undelete ps;',
          '        update rows;',
          '        Database.insert(invs, false);',
          '        Database.upsert(invs, Invoice__c.Status__c, true);',
          '        Database.deleteImmediate(rows);',
          '        EventBus.publish(evt);',
          '        List<Database.SaveResult> results = Database.update(invs);',
          '        merge inv invs[0];',
          '        String error = results[0].getErrors()[0].getMessage();',
          '        Database.delete(new List<Id>{ inv.Id });',
          '        upsert invs Id;',
          '        upsert invs KEY;',
          '        Schema.SObjectField f = Invoice__c.External_Id__c;',
          '        upsert invs f;',
          '        SObject one = new Invoice__c();',
          '        insert one;',
          '        SObject two = new Invoice__c();',
          '        two = rows[0];',
          '        insert two;',
          "        insert new Vendor__c(Name = 'x');",
          '        Database.upsert(invs, Invoice__c.fields.Id);',
          '        System.Database.insert(inv);',
          '        System.EventBus.publish(evt);',
          '        Database.LeadConvert lc = null; insert lc;',
          '    }',
          '    static final Schema.SObjectField KEY = Invoice__c.External_Id__c;',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      '3:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved insert',
      '4:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
      '5:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved upsert',
      '5:32 references CustomField:invoice__c.external_id__c [External_Id__c] dml confirmed resolved',
      // A type of Salesforce that DML writes is an object, which nothing checks.
      '6:9 writes CustomObject:permissionsetassignment [PermissionSetAssignment] dml probable external delete',
      '6:32 reads CustomObject:permissionsetassignment [PermissionSetAssignment] soql probable external',
      '7:9 writes CustomObject:permissionset [PermissionSet] dml probable external insert',
      '7:34 writes CustomField:permissionset.name [Name] field probable external',
      '7:46 writes CustomField:permissionset.label [Label] field probable external',
      '9:9 writes CustomObject:permissionset [PermissionSet] dml probable external undelete',
      '11:18 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved insert',
      '12:18 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved upsert',
      '12:31 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '12:42 references CustomField:invoice__c.status__c [Status__c] token confirmed resolved',
      // An object that no file defines keeps its name.
      '14:18 writes null [Invoice_Event__e] dml probable unresolved publish of Invoice_Event__e',
      '15:54 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
      '16:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved merge',
      // `Database.delete` of a list of `Id` writes records of an object nothing says, and the field `Id` gives
      // nothing as the field an upsert tells records apart by.
      '19:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved upsert',
      // A constant and a variable that hold the token of the field stand for it.
      '20:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved upsert',
      '20:21 reads ApexClass:writes#var:key [KEY] field confirmed resolved',
      '20:21 references CustomField:invoice__c.external_id__c [KEY] token confirmed resolved',
      '21:33 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '21:44 references CustomField:invoice__c.external_id__c [External_Id__c] token confirmed resolved',
      '22:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved upsert',
      '22:21 references CustomField:invoice__c.external_id__c [f] token confirmed resolved',
      // A variable that is never assigned again keeps the type of its value, and one that is does not.
      '24:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved insert',
      // Of the records that the variable can hold, one is known, and the other is a warning (decision record 0257).
      '27:9 writes CustomObject:invoice__c [Invoice__c] dml probable resolved insert',
      // An object that a lookup names keeps the tier of its syntax, though no file of the snapshot defines it.
      '28:9 writes null [Vendor__c] dml confirmed unresolved insert of Vendor__c',
      '28:30 writes null [Name] field probable unresolved of Vendor__c',
      '29:18 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved upsert',
      '29:31 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      // `System.Database` and `System.EventBus` are `Database` and `EventBus`.
      '30:25 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved insert',
      '31:25 writes null [Invoice_Event__e] dml probable unresolved publish of Invoice_Event__e',
      '34:44 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '34:55 references CustomField:invoice__c.external_id__c [External_Id__c] token confirmed resolved',
    ]);
    // A list of `SObject`: the warning bears on an answer that holds an object (decision record 0074).
    expect(warned(analysis.issues)).toEqual([
      'PATH_NOT_FOLLOWED 10:9 {"op":"update","notFollowed":[],"endsAt":"object","origin":"parser:apex"}',
      'PATH_NOT_FOLLOWED 13:18 {"op":"delete","notFollowed":[],"endsAt":"object","origin":"parser:apex"}',
      'PATH_NOT_FOLLOWED 18:18 {"op":"delete","notFollowed":[],"endsAt":"object","origin":"parser:apex"}',
      'PATH_NOT_FOLLOWED 27:9 {"op":"insert","notFollowed":[],"endsAt":"object","origin":"parser:apex"}',
      // A type of Salesforce of a namespace is no object.
      'PATH_NOT_FOLLOWED 32:41 {"op":"insert","notFollowed":[],"endsAt":"object","origin":"parser:apex"}',
    ]);
  });

  it('reads the tokens of objects and fields, with get and put, and the records of a custom setting', () => {
    const analysis = analysed((source) => {
      source.object('Billing_Settings__c', '<customSettingsType>Hierarchy</customSettingsType>', '<label>B</label>');
      source.field('Billing_Settings__c', 'Enabled__c', '<type>Checkbox</type>');
      source.apexClass(
        'Tokens',
        code(
          'public class Tokens {',
          '    void m(Invoice__c inv, Lead l) {',
          '        Schema.SObjectField amount = Invoice__c.Amount__c;',
          '        SObjectType type = Invoice__c.SObjectType;',
          '        Schema.DescribeFieldResult d = Schema.SObjectType.Invoice__c.fields.Status__c;',
          '        Object c = Lead.fields.Company;',
          '        Object v = inv.get(Invoice__c.Amount__c);',
          "        inv.put(Invoice__c.Status__c, 'Paid');",
          '        Object w = l.get(amount);',
          '        Boolean on = Billing_Settings__c.getInstance().Enabled__c;',
          '        Billing_Settings__c org = Billing_Settings__c.getOrgDefaults();',
          '        org.Enabled__c = true;',
          '        for (Rule__mdt r : Rule__mdt.getAll().values()) { String x = r.Label__c; }',
          '        Map<String, Schema.SObjectField> all = Invoice__c.SObjectType.getDescribe().fields.getMap();',
          '        Object z = Invoice__c.SObjectType.getDescribe().fields.Amount__c;',
          '        SObject made = Invoice__c.SObjectType.newSObject();',
          "        made.put('Amount__c', 1);",
          '        Integer y = inv.Status__c.length();',
          '        Object s = SObjectType.Invoice__c.fields.Amount__c;',
          '    }',
          '    void n(Invoice__c sObjectType) { Object a = sObjectType.Amount__c; }',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      '3:38 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '3:49 references CustomField:invoice__c.amount__c [Amount__c] token confirmed resolved',
      '4:28 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '5:59 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '5:77 references CustomField:invoice__c.status__c [Status__c] token confirmed resolved',
      '6:20 references CustomObject:lead [Lead] token confirmed external',
      '6:32 references CustomField:lead.company [Company] token probable external',
      // `get` and `put` with a token read and write the field.
      '7:28 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '7:39 reads CustomField:invoice__c.amount__c [Amount__c] token confirmed resolved',
      '8:17 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '8:28 writes CustomField:invoice__c.status__c [Status__c] token confirmed resolved',
      // Also a token a variable holds, which stands for it.
      '9:26 reads CustomField:invoice__c.amount__c [amount] token confirmed resolved',
      '10:22 references CustomObject:billing_settings__c [Billing_Settings__c] token confirmed resolved',
      '10:56 reads CustomField:billing_settings__c.enabled__c [Enabled__c] field confirmed resolved',
      '11:35 references CustomObject:billing_settings__c [Billing_Settings__c] token confirmed resolved',
      '12:13 writes CustomField:billing_settings__c.enabled__c [Enabled__c] field confirmed resolved',
      // A custom metadata type that no file defines: nothing checks it.
      '13:28 references null [Rule__mdt] token probable unresolved',
      '13:72 reads null [Label__c] field probable unresolved of Rule__mdt',
      '14:48 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '15:20 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '15:64 references CustomField:invoice__c.amount__c [Amount__c] token confirmed resolved',
      // A name in a text is read as a name in a text (decision record 0090).
      '16:24 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '18:25 reads CustomField:invoice__c.status__c [Status__c] field confirmed resolved',
      // `SObjectType` without `Schema` is `Schema.SObjectType`.
      '19:32 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '19:50 references CustomField:invoice__c.amount__c [Amount__c] token confirmed resolved',
      // A local of that name hides it.
      '21:61 reads CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
    ]);
    expect(said(analysis, TEXT)).toEqual([
      '17:19 writes CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads a variable and a property of a class, of a class it extends and of a class around it, unless a local hides it', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Base',
        code(
          'public virtual class Base {',
          '    protected Invoice__c current;',
          '    public static Integer count = 0;',
          '}',
        ),
      );
      source.apexClass(
        'Child',
        code(
          'public class Child extends Base {',
          '    Invoice__c own;',
          '    public Decimal total {',
          '        get { return own.Amount__c; }',
          '        set { own.Amount__c = value; }',
          '    }',
          '    public class Inner {',
          '        void bump() { count++; Child.count = 2; }',
          '    }',
          '    void m(Invoice__c current) {',
          "        current.Status__c = 'Paid';",
          '        this.current.Amount__c = 1;',
          '        own = current;',
          '        if (true) { Account own = null; String n = own.Name; }',
          '        Decimal t = total;',
          '        total = 3;',
          "        new Child().own.Status__c = 'Draft';",
          '        String s = super.current.Status__c;',
          '    }',
          '}',
        ),
      );
    });
    const from = (analysis2: SourceAnalysis): string[] =>
      analysis2.components
        .filter((one) => isApex(one.key))
        .flatMap((one) =>
          one.references
            .filter((reference) => VIAS.has(viaOf(reference)))
            .map(
              (reference) =>
                `${one.key} ${String(reference.location?.line)}:${String(reference.location?.column)} ${reference.kind} ${String(reference.to)}`,
            ),
        );
    expect(from(analysis)).toEqual([
      'ApexClass:child#inner:inner/method:bump() 8:23 reads ApexClass:base#var:count',
      'ApexClass:child#inner:inner/method:bump() 8:23 writes ApexClass:base#var:count',
      'ApexClass:child#inner:inner/method:bump() 8:38 writes ApexClass:base#var:count',
      // The parameter hides the variable of the class it extends, and `this` does not.
      'ApexClass:child#method:m(invoice__c) 11:17 writes CustomField:invoice__c.status__c',
      'ApexClass:child#method:m(invoice__c) 12:14 reads ApexClass:base#var:current',
      'ApexClass:child#method:m(invoice__c) 12:22 writes CustomField:invoice__c.amount__c',
      'ApexClass:child#method:m(invoice__c) 13:9 writes ApexClass:child#var:own',
      // A local variable of a block hides the variable of the class, with its type.
      'ApexClass:child#method:m(invoice__c) 14:56 reads CustomField:account.name',
      'ApexClass:child#method:m(invoice__c) 15:21 reads ApexClass:child#prop:total',
      'ApexClass:child#method:m(invoice__c) 16:9 writes ApexClass:child#prop:total',
      'ApexClass:child#method:m(invoice__c) 17:13 calls ApexClass:child',
      'ApexClass:child#method:m(invoice__c) 17:21 reads ApexClass:child#var:own',
      'ApexClass:child#method:m(invoice__c) 17:25 writes CustomField:invoice__c.status__c',
      'ApexClass:child#method:m(invoice__c) 18:26 reads ApexClass:base#var:current',
      'ApexClass:child#method:m(invoice__c) 18:34 reads CustomField:invoice__c.status__c',
      // The setter of a property is given the value under the name `value`.
      'ApexClass:child#prop:total 4:22 reads ApexClass:child#var:own',
      'ApexClass:child#prop:total 4:26 reads CustomField:invoice__c.amount__c',
      'ApexClass:child#prop:total 5:15 reads ApexClass:child#var:own',
      'ApexClass:child#prop:total 5:19 writes CustomField:invoice__c.amount__c',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads the records of a trigger as those of its object', () => {
    const analysis = analysed((source) => {
      source.apexTrigger(
        'InvoiceTrigger',
        code(
          'trigger InvoiceTrigger on Invoice__c (before update) {',
          '    for (Invoice__c inv : Trigger.new) { inv.Amount__c = 0; }',
          '    Invoice__c old = Trigger.oldMap.get(Trigger.new[0].Id);',
          '    String was = old.Status__c;',
          '    for (SObject one : Trigger.newMap.values()) { Object s = one.get(Invoice__c.Status__c); }',
          '    Integer n = Trigger.new.size();',
          '    Decimal d = Trigger.new[0].Amount__c + Trigger.oldMap.get(old.Id).Amount__c;',
          '    String s = Trigger.old[0].Status__c;',
          '    Decimal v = Trigger.newMap.values()[0].Amount__c;',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      '2:46 writes CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
      '4:22 reads CustomField:invoice__c.status__c [Status__c] field confirmed resolved',
      '5:70 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '5:81 reads CustomField:invoice__c.status__c [Status__c] token confirmed resolved',
      '7:32 reads CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
      '7:71 reads CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
      '8:31 reads CustomField:invoice__c.status__c [Status__c] field confirmed resolved',
      '9:44 reads CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('takes a name the org lists for an object, also one the snapshot holds no file of', () => {
    const write = (source: ApexSource): void => {
      source.apexClass(
        'Lit',
        code(
          'public class Lit {',
          '    Lantern held;',
          '    void m() {',
          '        List<Lantern> all = [SELECT Name, Wick__c FROM Lantern];',
          "        Lantern one = new Lantern(Name = 'x');",
          '        insert new Invoice__Share(ParentId = null);',
          '        Object tok = Lantern.Name;',
          "        Lantern.shine('x');",
          '    }',
          '}',
        ),
      );
    };
    const shown = (analysis: SourceAnalysis): string[] =>
      analysis.components
        .filter((one) => isApex(one.key))
        .flatMap((one) => one.references)
        .map(
          (one) =>
            `${String(one.location?.line)}:${String(one.location?.column)} ${one.kind} ${String(one.to)} [${one.toNameRaw}] ${viaOf(one)} ${one.confidence} ${one.resolution}`,
        );
    const listed = analysed(write, undefined, ['Account', 'Invoice__Share', 'Invoice__c', 'Lantern']);
    const inRepository = analysed(write);
    // An object only the list knows by a name without a suffix is `probable`: Salesforce has classes of some such
    // names, such as `Site`, and a call of a method on the name is one of such a class, which gives nothing. A share
    // object the org lists keeps the tier of its syntax.
    expect(shown(listed)).toEqual([
      '4:14 uses-type CustomObject:lantern [Lantern] type probable external',
      '5:9 uses-type CustomObject:lantern [Lantern] type probable external',
      '5:27 uses-type CustomObject:lantern [Lantern] new probable external',
      '6:20 uses-type CustomObject:invoice__share [Invoice__Share] new confirmed external',
      // A standard field of an object no file defines and the org did not describe is not checked, as in a
      // repository, and a custom name that no file defines is unresolved, as on any object.
      '4:37 reads CustomField:lantern.name [Name] soql probable external',
      '4:43 reads null [Wick__c] soql probable unresolved',
      '4:56 reads CustomObject:lantern [Lantern] soql probable external',
      '5:35 writes CustomField:lantern.name [Name] field probable external',
      '6:9 writes CustomObject:invoice__share [Invoice__Share] dml confirmed external',
      '6:35 writes CustomField:invoice__share.parentid [ParentId] field probable external',
      '7:22 references CustomObject:lantern [Lantern] token probable external',
      '7:30 references CustomField:lantern.name [Name] token probable external',
      '2:5 uses-type CustomObject:lantern [Lantern] type probable external',
    ]);
    // Without the list, a name that is no custom one and that nothing else knows is no object: a type or a token of it
    // gives nothing, and only a query takes it for one, which nothing checks. A share object that no file defines
    // is not known.
    expect(shown(inRepository)).toEqual([
      '6:20 uses-type null [Invoice__Share] new probable unresolved',
      '4:37 reads CustomField:lantern.name [Name] soql probable external',
      '4:43 reads null [Wick__c] soql probable unresolved',
      '4:56 reads CustomObject:lantern [Lantern] soql probable external',
      '5:35 writes CustomField:lantern.name [Name] field probable external',
      '6:9 writes null [Invoice__Share] dml probable unresolved',
      '6:35 writes null [ParentId] field probable unresolved',
    ]);
    expect(warned(listed.issues)).toEqual([]);
    expect(warned(inRepository.issues)).toEqual([]);
    // A description of such an object, which a snapshot asks for where a flow reads the object (decision record
    // 0207), checks its fields, but the name stays as the list makes it, `probable`, and the call still gives nothing.
    const lantern: ObjectDescription = {
      name: 'Lantern',
      fields: [
        { name: 'Id', type: 'id', referenceTo: [], relationshipName: null },
        { name: 'Name', type: 'string', referenceTo: [], relationshipName: null },
      ],
      childRelationships: [],
    };
    const described = analysed(write, [lantern], ['Account', 'Invoice__Share', 'Invoice__c', 'Lantern']);
    expect(shown(described)).toEqual([
      '4:14 uses-type CustomObject:lantern [Lantern] type probable external',
      '5:9 uses-type CustomObject:lantern [Lantern] type probable external',
      '5:27 uses-type CustomObject:lantern [Lantern] new probable external',
      '6:20 uses-type CustomObject:invoice__share [Invoice__Share] new confirmed external',
      '4:37 reads CustomField:lantern.name [Name] soql confirmed external',
      '4:43 reads null [Wick__c] soql probable unresolved',
      '4:56 reads CustomObject:lantern [Lantern] soql probable external',
      '5:35 writes CustomField:lantern.name [Name] field confirmed external',
      '6:9 writes CustomObject:invoice__share [Invoice__Share] dml confirmed external',
      '6:35 writes CustomField:invoice__share.parentid [ParentId] field probable external',
      '7:22 references CustomObject:lantern [Lantern] token probable external',
      '7:30 references CustomField:lantern.name [Name] token confirmed external',
      '2:5 uses-type CustomObject:lantern [Lantern] type probable external',
    ]);
    // A custom name that the description lacks is a field the object does not have.
    expect(warned(described.issues)).toEqual(['FIELD_NOT_DESCRIBED 4:43 {"object":"Lantern","name":"Wick__c"}']);
  });

  it('checks a name against the descriptions of an org, and warns where a described object lacks it', () => {
    const field = (
      name: string,
      type = 'string',
      referenceTo: readonly string[] = [],
      relationshipName: string | null = null,
    ): ObjectDescription['fields'][number] => ({ name, type, referenceTo, relationshipName });
    const descriptions: ObjectDescription[] = [
      {
        name: 'Account',
        fields: [
          field('Id', 'id'),
          field('Industry'),
          field('Name'),
          field('OwnerId', 'reference', ['User'], 'Owner'),
          field('pkg__Partner__c', 'reference', ['pkg__Partner__c'], 'pkg__Partner__r'),
        ],
        childRelationships: [
          { relationshipName: 'Contacts', childSObject: 'Contact', field: 'AccountId' },
          { relationshipName: 'Invoices__r', childSObject: 'Invoice__c', field: 'Account__c' },
          { relationshipName: 'pkg__Things__r', childSObject: 'pkg__Thing__c', field: 'pkg__Account__c' },
        ],
      },
      {
        name: 'Invoice__c',
        fields: [
          field('Account__c', 'reference', ['Account'], 'Account__r'),
          field('Amount__c', 'currency'),
          field('Id', 'id'),
          field('Name'),
          field('Status__c', 'picklist'),
        ],
        childRelationships: [],
      },
      {
        name: 'pkg__Thing__c',
        fields: [
          field('Id', 'id'),
          field('pkg__Account__c', 'reference', ['Account'], 'pkg__Account__r'),
          field('pkg__Size__c', 'double'),
        ],
        childRelationships: [],
      },
    ];
    const write = (source: ApexSource): void => {
      source.apexClass(
        'Described',
        code(
          'public class Described {',
          '    void m(Invoice__c inv, Account acc, Contact c) {',
          '        String a = inv.Account__r.Name;',
          '        String b = acc.Industry;',
          '        String d = acc.Rating;',
          '        String e = acc.pkg__Partner__r.Name;',
          '        for (pkg__Thing__c t : acc.pkg__Things__r) { Decimal z = t.pkg__Size__c; }',
          '        Id x = c.AccountId;',
          '        String y = c.Department;',
          '        String o = acc.Owner.Name;',
          '        Object tok = Account.Rating;',
          '        Integer n = acc.Contacts.size();',
          '        String g = inv.Ghost__c;',
          '        insert new pkg__Thing__c(pkg__Size__c = 1);',
          '    }',
          '}',
        ),
      );
    };
    const analysis = analysed(write, descriptions);
    expect(said(analysis)).toEqual([
      '3:24 reads CustomField:invoice__c.account__c [Account__r] field confirmed resolved',
      // What a description defines keeps the tier of its syntax.
      '3:35 reads CustomField:account.name [Name] field confirmed external',
      '4:24 reads CustomField:account.industry [Industry] field confirmed external',
      '5:24 reads null [Rating] field probable unresolved of Account',
      '6:24 reads CustomField:account.pkg__partner__c [pkg__Partner__r] field confirmed external',
      // The org did not describe the object the relationship leads to: as in a repository.
      '6:40 reads CustomField:pkg__partner__c.name [Name] field probable external',
      '7:36 references CustomField:pkg__thing__c.pkg__account__c [pkg__Things__r] field confirmed external',
      '7:68 reads CustomField:pkg__thing__c.pkg__size__c [pkg__Size__c] field confirmed external',
      '8:18 reads CustomField:contact.accountid [AccountId] field probable external',
      '9:22 reads CustomField:contact.department [Department] field probable external',
      '10:24 reads CustomField:account.ownerid [Owner] field confirmed external',
      '10:30 reads CustomField:user.name [Name] field probable external',
      '11:22 references CustomObject:account [Account] token confirmed external',
      '11:30 references null [Rating] token probable unresolved of Account',
      // The description of the account names the field behind its child relationship, also of an object the org
      // did not describe.
      '12:25 references CustomField:contact.accountid [Contacts] field confirmed external',
      '13:24 reads null [Ghost__c] field probable unresolved of Invoice__c',
      '14:9 writes CustomObject:pkg__thing__c [pkg__Thing__c] dml confirmed external insert',
      '14:34 writes CustomField:pkg__thing__c.pkg__size__c [pkg__Size__c] field confirmed external',
    ]);
    const missing = (line: number, column: number, object: string, name: string): string =>
      `FIELD_NOT_DESCRIBED ${String(line)}:${String(column)} {"object":"${object}","name":"${name}"}`;
    expect(warned(analysis.issues)).toEqual([
      missing(5, 24, 'Account', 'Rating'),
      missing(11, 30, 'Account', 'Rating'),
      missing(13, 24, 'Invoice__c', 'Ghost__c'),
    ]);
    // Without the descriptions, nothing checks a name that no file defines, and a relationship of a package that no
    // file defines is guessed: it is used as a list in the loop, so it is a child relationship that is not followed.
    const inRepository = analysed(write);
    expect(said(inRepository)).toEqual([
      '3:24 reads CustomField:invoice__c.account__c [Account__r] field confirmed resolved',
      '3:35 reads CustomField:account.name [Name] field probable external',
      '4:24 reads CustomField:account.industry [Industry] field probable external',
      '5:24 reads CustomField:account.rating [Rating] field probable external',
      '6:24 reads CustomField:account.pkg__partner__c [pkg__Partner__r] field probable external',
      '7:68 reads CustomField:pkg__thing__c.pkg__size__c [pkg__Size__c] field probable external',
      '8:18 reads CustomField:contact.accountid [AccountId] field probable external',
      '9:22 reads CustomField:contact.department [Department] field probable external',
      '10:24 reads CustomField:account.ownerid [Owner] field probable external',
      '10:30 reads CustomField:user.name [Name] field probable external',
      '11:22 references CustomObject:account [Account] token confirmed external',
      '11:30 references CustomField:account.rating [Rating] token probable external',
      '12:25 references CustomField:contact.accountid [Contacts] field probable external',
      '13:24 reads null [Ghost__c] field probable unresolved of Invoice__c',
      '14:9 writes CustomObject:pkg__thing__c [pkg__Thing__c] dml probable external insert',
      '14:34 writes CustomField:pkg__thing__c.pkg__size__c [pkg__Size__c] field probable external',
    ]);
    expect(warned(inRepository.issues)).toEqual([
      'RELATIONSHIP_GUESSED 6:24 {"relationship":"pkg__Partner__r","object":"Account","field":"pkg__Partner__c"}',
      'PATH_NOT_FOLLOWED 6:24 {"relationship":"pkg__Partner__r","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex"}',
      'PATH_NOT_FOLLOWED 7:36 {"relationship":"pkg__Things__r","notFollowed":[],"origin":"parser:apex"}',
    ]);
  });

  it('takes a name before a dot for a relationship, and a field of the short lists never for a child relationship', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Steps',
        code(
          'public class Steps {',
          '    void m(Lead l, Contact c) {',
          '        String n = l.ConvertedAccount.Name;',
          '        Integer k = c.AccountId.size();',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      '3:22 reads CustomField:lead.convertedaccountid [ConvertedAccount] field probable external',
      '4:23 reads CustomField:contact.accountid [AccountId] field probable external',
    ]);
    expect(warned(analysis.issues)).toEqual([
      'PATH_NOT_FOLLOWED 3:22 {"relationship":"ConvertedAccount","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex"}',
    ]);
  });

  it('takes a file before a description, names the field a described object lacks, and stops at an owner that can be a group', () => {
    const field = (
      name: string,
      type = 'string',
      referenceTo: readonly string[] = [],
      relationshipName: string | null = null,
    ): ObjectDescription['fields'][number] => ({ name, type, referenceTo, relationshipName });
    const descriptions: ObjectDescription[] = [
      {
        name: 'Account',
        fields: [field('Id', 'id'), field('Name')],
        childRelationships: [
          { relationshipName: 'Contacts', childSObject: 'Contact', field: 'AccountId' },
          // The file of the field `Account__c` of the invoice names the relationship, and comes first.
          { relationshipName: 'Invoices__r', childSObject: 'Payment__c', field: 'Account__c' },
        ],
      },
      { name: 'Contact', fields: [field('Id', 'id'), field('LastName')], childRelationships: [] },
      {
        name: 'Invoice__c',
        fields: [
          field('Account__c', 'reference', ['Account'], 'Account__r'),
          field('Id', 'id'),
          field('OwnerId', 'reference', ['Group', 'User'], 'Owner'),
        ],
        childRelationships: [],
      },
    ];
    const analysis = analysed((source) => {
      source.apexClass(
        'Owners',
        code(
          'public class Owners {',
          '    void m(Invoice__c inv, Account acc) {',
          '        String o = inv.Owner.Name;',
          '        Integer c = acc.Contacts.size();',
          '        for (Invoice__c i : acc.Invoices__r) { }',
          '        String p = inv.Partner__r.Name;',
          '    }',
          '}',
        ),
      );
    }, descriptions);
    expect(said(analysis)).toEqual([
      '3:24 reads CustomField:invoice__c.ownerid [Owner] field confirmed external',
      '4:25 references null [Contacts] field probable unresolved of Contact',
      '5:33 references CustomField:invoice__c.account__c [Invoices__r] field confirmed resolved',
      '6:24 reads null [Partner__r] field probable unresolved of Invoice__c',
    ]);
    expect(warned(analysis.issues)).toEqual([
      'PATH_NOT_FOLLOWED 3:24 {"relationship":"Owner","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex"}',
      // The name of the field the description lacks: behind a relationship, the lookup field.
      'FIELD_NOT_DESCRIBED 4:25 {"object":"Contact","name":"AccountId"}',
      'FIELD_NOT_DESCRIBED 6:24 {"object":"Invoice__c","name":"Partner__c"}',
      'PATH_NOT_FOLLOWED 6:24 {"relationship":"Partner__r","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex"}',
    ]);
  });

  it('reads no field for an alias of a query that a row is read by, unless the object has a field of that name', () => {
    const field = (name: string, type = 'string'): ObjectDescription['fields'][number] => ({
      name,
      type,
      referenceTo: [],
      relationshipName: null,
    });
    const descriptions: ObjectDescription[] = [
      {
        name: 'Account',
        fields: [field('Id', 'id'), field('Name'), field('Industry'), field('Type'), field('CreatedDate', 'datetime')],
        childRelationships: [],
      },
      { name: 'Contact', fields: [field('Id', 'id'), field('AccountId', 'reference')], childRelationships: [] },
    ];
    const analysis = analysed((source) => {
      source.apexClass(
        'Labels',
        code(
          'public class Labels {',
          '    void m() {',
          '        for (Account a : [SELECT toLabel(Industry) IndustryLabel, FORMAT(CreatedDate) n FROM Account]) {',
          "            Object l = a.get('IndustryLabel');",
          "            Object k = a.get('n');",
          "            Object r = a.get('Rating');",
          "            Object m = a.get('Name');",
          "            a.put('n', 'x');",
          '        }',
          '        Contact c = [SELECT Id FROM Contact WHERE AccountId IN (SELECT Id FROM Account) LIMIT 1];',
          "        Object x = c.get('IndustryLabel');",
          '    }',
          "    void n(Account b) { Object y = b.get('industrylabel'); }",
          "    void p(Account d) { Object z = d.get('Industry'); List<Account> q = [SELECT toLabel(Type) Industry FROM Account]; }",
          '}',
        ),
      );
    }, descriptions);
    // `IndustryLabel` and `n` are keys of the rows of a query of the account, in any member, and no field of it. A
    // name that is no alias of a query of the object is a field, as before, also where the description lacks it, and
    // so is a name `put` writes, which a row does not gain as an alias.
    expect(said(analysis, TEXT)).toEqual([
      '6:31 reads null [Rating] text probable unresolved of Account',
      '7:31 reads CustomField:account.name [Name] text probable external',
      '8:20 writes null [n] text probable unresolved of Account',
      '11:27 reads null [IndustryLabel] text probable unresolved of Contact',
      '14:43 reads CustomField:account.industry [Industry] text probable external',
    ]);
    expect(warned(analysis.issues)).toEqual([
      'FIELD_NOT_DESCRIBED 6:31 {"object":"Account","name":"Rating"}',
      'FIELD_NOT_DESCRIBED 8:20 {"object":"Account","name":"n"}',
      'FIELD_NOT_DESCRIBED 11:27 {"object":"Contact","name":"IndustryLabel"}',
    ]);
  });

  it('takes the aliases of subqueries of the select list and of bound queries, and not those of aggregate rows', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Rows',
        code(
          'public class Rows {',
          '    void m(Account a, Contact c, Account b, Case k, Contact d) {',
          '        List<AggregateResult> rows = [SELECT MAX(AnnualRevenue) AnnualRevenue FROM Account];',
          "        Object r = a.get('AnnualRevenue');",
          '        List<Account> l = [SELECT Id, (SELECT toLabel(LeadSource) SourceLabel FROM Contacts) FROM Account];',
          "        Object s = c.get('SourceLabel');",
          "        List<List<SObject>> f = [FIND 'x' RETURNING Contact(Id WHERE AccountId = :[SELECT Id, toLabel(Rating) RatingLabel FROM Account LIMIT 1].Id)];",
          "        Object t = b.get('RatingLabel');",
          '        List<Account> g = [SELECT Id, (SELECT Id, (SELECT toLabel(Status) CaseLabel FROM Cases) FROM Contacts) FROM Account];',
          "        Object u = k.get('CaseLabel');",
          '        List<Account> h = [SELECT Id FROM Account WHERE Id = :[SELECT Id, toLabel(Salutation) SalutationLabel FROM Contact LIMIT 1].AccountId];',
          "        Object v = d.get('SalutationLabel');",
          '    }',
          '}',
        ),
      );
    });
    // A row of a query with an aggregate function is no record of its object, so its alias does not hide the field
    // that `get` of an account reads, which nothing here knows. The alias of a subquery counts for the object its child
    // relationship leads to, the contact and the case below it, and that of a query a search or a query binds for its
    // object.
    expect(said(analysis, TEXT)).toEqual([
      '4:27 reads CustomField:account.annualrevenue [AnnualRevenue] text probable external',
    ]);
  });

  it('takes the description where the file of a standard lookup does not say where it leads', () => {
    const field = (
      name: string,
      type = 'string',
      referenceTo: readonly string[] = [],
      relationshipName: string | null = null,
    ): ObjectDescription['fields'][number] => ({ name, type, referenceTo, relationshipName });
    const descriptions: ObjectDescription[] = [
      {
        name: 'Account',
        fields: [
          field('Id', 'id'),
          field('Name'),
          field('PersonIndividualId', 'reference', ['Individual'], 'PersonIndividual'),
        ],
        childRelationships: [],
      },
      { name: 'Individual', fields: [field('Id', 'id'), field('Consent__c', 'picklist')], childRelationships: [] },
      // The short lists take `Parent` for the object itself, which is wrong for a message: its parent is a case.
      {
        name: 'EmailMessage',
        fields: [field('Id', 'id'), field('ParentId', 'reference', ['Case'], 'Parent')],
        childRelationships: [],
      },
      // The owner of a case can be a queue: the description says so, and the path stops there, as for any owner that
      // can be a group, though the short lists take an owner for a user.
      {
        name: 'Case',
        fields: [
          field('Id', 'id'),
          field('OwnerId', 'reference', ['Group', 'User'], 'Owner'),
          field('Reason__c', 'picklist'),
        ],
        childRelationships: [],
      },
      // A description that does not name the relationship leaves it to the short lists, after the file.
      { name: 'Lead', fields: [field('Id', 'id')], childRelationships: [] },
    ];
    const analysis = analysed((source) => {
      // An org hands out the file of a standard lookup with its type and without the object it points at.
      source.object('Account', '<label>Account</label>');
      source.field('Account', 'PersonIndividualId', '<type>Lookup</type>');
      source.object('EmailMessage', '<label>Email Message</label>');
      source.field('EmailMessage', 'ParentId', '<type>Lookup</type>');
      // An object the org did not describe still takes the short lists.
      source.object('Contact', '<label>Contact</label>');
      source.field('Contact', 'AccountId', '<type>Lookup</type>');
      source.object('Case', '<label>Case</label>');
      source.field('Case', 'OwnerId', '<type>Lookup</type>');
      source.object('Lead', '<label>Lead</label>');
      source.field('Lead', 'OwnerId', '<type>Lookup</type>');
      source.apexClass(
        'Consents',
        code(
          'public class Consents {',
          '    void m(Account acc, EmailMessage mail, Contact con, Case cs, Lead ld) {',
          '        String c = acc.PersonIndividual.Consent__c;',
          '        String r = mail.Parent.Reason__c;',
          '        String n = con.Account.Name;',
          '        String q = cs.Owner.Email;',
          '        String u = ld.Owner.Email;',
          '    }',
          '}',
        ),
      );
    }, descriptions);
    expect(said(analysis)).toEqual([
      '3:24 reads CustomField:account.personindividualid [PersonIndividual] field confirmed resolved',
      '3:41 reads CustomField:individual.consent__c [Consent__c] field confirmed external',
      '4:25 reads CustomField:emailmessage.parentid [Parent] field confirmed resolved',
      '4:32 reads CustomField:case.reason__c [Reason__c] field confirmed external',
      '5:24 reads CustomField:contact.accountid [Account] field confirmed resolved',
      '5:32 reads CustomField:account.name [Name] field confirmed external',
      '6:23 reads CustomField:case.ownerid [Owner] field confirmed resolved',
      '7:23 reads CustomField:lead.ownerid [Owner] field confirmed resolved',
      '7:29 reads CustomField:user.email [Email] field probable external',
    ]);
    expect(warned(analysis.issues)).toEqual([
      'PATH_NOT_FOLLOWED 6:23 {"relationship":"Owner","notFollowed":["Email"],"endsAt":"field","origin":"parser:apex"}',
    ]);
  });

  /** The line `Line__c`, whose lookup `Invoice__c` gives the invoice the child relationship `Lines__r`. */
  const withLines = (source: ApexSource): void => {
    source.object('Line__c', '<label>Line</label>');
    source.field('Line__c', 'Invoice__c', ...lookup('Invoice__c', 'Lines'));
    source.field('Line__c', 'Quantity__c', '<type>Number</type>');
  };

  it('reads the object and every field of a query, with a prefix, in subqueries, and what it binds', () => {
    const analysis = analysed((source) => {
      withLines(source);
      source.apexClass(
        'Queries',
        code(
          'public class Queries {',
          '    Set<Id> ids;',
          '    static final Integer MOST = 10;',
          '    void m(Invoice__c inv, String term) {',
          '        List<Account> a = [SELECT a.Name, Account.Industry FROM Account a WHERE Id IN :ids];',
          '        List<Account> b = [SELECT Id, (SELECT Amount__c, (SELECT Quantity__c FROM Lines__r) FROM Invoices__r) FROM Account];',
          '        List<Invoice__c> c = [SELECT Id FROM Invoice__c WHERE Account__c IN (SELECT Id FROM Account WHERE Industry = :term)];',
          '        List<Invoice__c> d = [SELECT Id FROM Invoice__c WHERE Status__c = :inv.Status__c ORDER BY Account__r.Name LIMIT :MOST];',
          '        update [SELECT Id FROM Invoice__c WHERE Amount__c > 0];',
          '        String n = [SELECT Name FROM Account LIMIT 1].Name;',
          '        List<Invoice__c> o = [SELECT TYPEOF Owner WHEN Group THEN Type ELSE Name END FROM Invoice__c];',
          '        String s = [SELECT Status FROM AsyncApexJob LIMIT 1].Status;',
          '        List<Account> g = [SELECT (SELECT Amount__c FROM a.Invoices__r), (SELECT Status__c FROM Account.Invoices__r) FROM Account a];',
          '        List<Event> w = [SELECT TYPEOF e.What WHEN Account THEN Industry END, e.CreatedBy.Name FROM Event e];',
          '        SObject one = [SELECT Id FROM Invoice__c LIMIT 1];',
          '        update one;',
          '        for (List<SObject> batch : [SELECT Id FROM Invoice__c]) {',
          '            delete batch;',
          '        }',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      // The alias and the name of the object in front of a field are no relationship.
      '5:37 reads CustomField:account.name [Name] soql probable external',
      '5:51 reads CustomField:account.industry [Industry] soql probable external',
      '5:65 reads CustomObject:account [Account] soql confirmed external',
      // A variable that a query binds is named in the query.
      '5:88 reads ApexClass:queries#var:ids [ids] soql confirmed resolved',
      // A subquery through a child relationship reads the object of the relationship, also inside another one.
      '6:47 reads CustomField:invoice__c.amount__c [Amount__c] soql confirmed resolved',
      '6:66 reads CustomField:line__c.quantity__c [Quantity__c] soql confirmed resolved',
      '6:83 reads CustomObject:line__c [Lines__r] soql confirmed resolved',
      '6:83 references CustomField:line__c.invoice__c [Lines__r] soql confirmed resolved',
      '6:98 reads CustomObject:invoice__c [Invoices__r] soql confirmed resolved',
      '6:98 references CustomField:invoice__c.account__c [Invoices__r] soql confirmed resolved',
      '6:116 reads CustomObject:account [Account] soql confirmed external',
      '7:46 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      '7:63 reads CustomField:invoice__c.account__c [Account__c] soql confirmed resolved',
      // A subquery of the filter reads its own object.
      '7:93 reads CustomObject:account [Account] soql confirmed external',
      '7:107 reads CustomField:account.industry [Industry] soql probable external',
      '8:46 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      '8:63 reads CustomField:invoice__c.status__c [Status__c] soql confirmed resolved',
      // A bound expression is code, whose names stand in the query.
      '8:80 reads CustomField:invoice__c.status__c [Status__c] soql confirmed resolved',
      '8:99 reads CustomField:invoice__c.account__c [Account__r] soql confirmed resolved',
      '8:110 reads CustomField:account.name [Name] soql probable external',
      '8:122 reads ApexClass:queries#var:most [MOST] soql confirmed resolved',
      // The records a query gives are of its object.
      '9:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
      '9:32 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      '9:49 reads CustomField:invoice__c.amount__c [Amount__c] soql confirmed resolved',
      '10:28 reads CustomField:account.name [Name] soql probable external',
      '10:38 reads CustomObject:account [Account] soql confirmed external',
      '10:55 reads CustomField:account.name [Name] field probable external',
      // The fields after ELSE are of the one object the relationship leads to, which no WHEN names.
      '11:45 reads CustomField:invoice__c.ownerid [Owner] soql probable external',
      '11:56 reads CustomObject:group [Group] soql probable external',
      '11:67 reads CustomField:group.type [Type] soql probable external',
      '11:77 reads CustomField:user.name [Name] soql probable external',
      '11:91 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      // The records of an object the analysis does not know are kept by its name, as a declared type of it is: a
      // field of them is read in the query, and not after it.
      '12:28 reads CustomField:asyncapexjob.status [Status] soql probable external',
      '12:40 reads CustomObject:asyncapexjob [AsyncApexJob] soql probable external',
      // The alias and the name of the object in front of the relationship of a subquery are no relationship.
      '13:43 reads CustomField:invoice__c.amount__c [Amount__c] soql confirmed resolved',
      '13:60 reads CustomObject:invoice__c [Invoices__r] soql confirmed resolved',
      '13:60 references CustomField:invoice__c.account__c [Invoices__r] soql confirmed resolved',
      '13:82 reads CustomField:invoice__c.status__c [Status__c] soql confirmed resolved',
      '13:105 reads CustomObject:invoice__c [Invoices__r] soql confirmed resolved',
      '13:105 references CustomField:invoice__c.account__c [Invoices__r] soql confirmed resolved',
      '13:123 reads CustomObject:account [Account] soql confirmed external',
      // Nor in front of the relationship of a TYPEOF. A relationship that every org has is followed in a query too.
      '14:42 reads CustomField:event.whatid [What] soql probable external',
      '14:52 reads CustomObject:account [Account] soql confirmed external',
      '14:65 reads CustomField:account.industry [Industry] soql probable external',
      '14:81 reads CustomField:event.createdbyid [CreatedBy] soql probable external',
      '14:91 reads CustomField:user.name [Name] soql probable external',
      '14:101 reads CustomObject:event [Event] soql confirmed external',
      // A query given to one record gives a record of its object, and a loop over it a list of them for each batch.
      '15:39 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      '16:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
      '17:52 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      '18:13 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved delete',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('warns where a query names what nothing says, and gives rows of no object where it groups them', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Unknowns',
        code(
          'public class Unknowns {',
          '    void m() {',
          '        List<Account> a = [SELECT Id, (SELECT Name, Owner.Name FROM Things__r) FROM Account];',
          '        List<Event> e = [SELECT TYPEOF What WHEN Account THEN Industry ELSE Name, Id END FROM Event];',
          '        List<Event> f = [SELECT TYPEOF What WHEN Account THEN Industry ELSE Id END FROM Event];',
          '        List<Task> t = [SELECT What.Name FROM Task];',
          '        List<SObject> rows = [SELECT Account__c, SUM(Amount__c) total FROM Invoice__c GROUP BY Account__c];',
          '        update rows;',
          '        List<SObject> records = [SELECT Id FROM Invoice__c];',
          '        update records;',
          '        Integer n = [SELECT COUNT() FROM Invoice__c];',
          '        List<Invoice__c> o = [SELECT TYPEOF Owner WHEN User THEN Username ELSE Name END FROM Invoice__c];',
          '        List<Invoice__c> all = [SELECT FIELDS(ALL) FROM Invoice__c LIMIT 200];',
          '        List<Account> s = [SELECT (SELECT Id FROM Ghosts__r WHERE Amount__c > :all[0].Amount__c AND Id IN (SELECT Account__c FROM Invoice__c)) FROM Account];',
          '        List<Contact> c = [SELECT Sponsor.Email FROM Contact];',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      '3:85 reads CustomObject:account [Account] soql confirmed external',
      '4:40 reads CustomField:event.whatid [What] soql probable external',
      '4:50 reads CustomObject:account [Account] soql confirmed external',
      '4:63 reads CustomField:account.industry [Industry] soql probable external',
      '4:95 reads CustomObject:event [Event] soql confirmed external',
      '5:40 reads CustomField:event.whatid [What] soql probable external',
      '5:50 reads CustomObject:account [Account] soql confirmed external',
      '5:63 reads CustomField:account.industry [Industry] soql probable external',
      '5:89 reads CustomObject:event [Event] soql confirmed external',
      '6:32 reads CustomField:task.whatid [What] soql probable external',
      '6:47 reads CustomObject:task [Task] soql confirmed external',
      // The alias of an aggregate is no field.
      '7:38 reads CustomField:invoice__c.account__c [Account__c] soql confirmed resolved',
      '7:54 reads CustomField:invoice__c.amount__c [Amount__c] soql confirmed resolved',
      '7:76 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      '7:96 reads CustomField:invoice__c.account__c [Account__c] soql confirmed resolved',
      '9:49 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      '10:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
      '11:42 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      '12:45 reads CustomField:invoice__c.ownerid [Owner] soql probable external',
      '12:56 reads CustomObject:user [User] soql confirmed external',
      '12:66 reads CustomField:user.username [Username] soql probable external',
      '12:94 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      '13:57 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      // Of a subquery through a child relationship that nothing defines, what it binds and its subqueries of the
      // filter are read.
      '14:87 reads CustomField:invoice__c.amount__c [Amount__c] soql confirmed resolved',
      '14:115 reads CustomField:invoice__c.account__c [Account__c] soql confirmed resolved',
      '14:131 reads CustomObject:invoice__c [Invoice__c] soql confirmed resolved',
      '14:149 reads CustomObject:account [Account] soql confirmed external',
      // A name before a dot is a relationship, also one that nothing names as one.
      '15:35 reads CustomField:contact.sponsorid [Sponsor] soql probable external',
      '15:54 reads CustomObject:contact [Contact] soql confirmed external',
    ]);
    expect(warned(analysis.issues)).toEqual([
      // The lookup field behind a child relationship that nothing defines can have any name.
      'PATH_NOT_FOLLOWED 3:69 {"relationship":"Things__r","notFollowed":["Name","Owner"],"origin":"parser:apex"}',
      // The fields after ELSE are of objects nothing names. `Id` gives no reference where the object is known.
      'PATH_NOT_FOLLOWED 4:40 {"relationship":"What","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex"}',
      'PATH_NOT_FOLLOWED 6:32 {"relationship":"What","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex"}',
      // A row of a query that groups its rows is an `AggregateResult`, of no object.
      'PATH_NOT_FOLLOWED 8:9 {"op":"update","notFollowed":[],"endsAt":"object","origin":"parser:apex"}',
      // The relationship leads to one object the analysis knows, and the WHEN names it: ELSE is of others.
      'PATH_NOT_FOLLOWED 12:45 {"relationship":"Owner","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex"}',
      // FIELDS(ALL) reads fields the query does not name, and the warning bears on every answer.
      'PATH_NOT_FOLLOWED 13:40 {"object":"Invoice__c","notFollowed":[],"origin":"parser:apex"}',
      'PATH_NOT_FOLLOWED 14:51 {"relationship":"Ghosts__r","notFollowed":["Amount__c"],"origin":"parser:apex"}',
      'PATH_NOT_FOLLOWED 15:35 {"relationship":"Sponsor","notFollowed":["Email"],"endsAt":"field","origin":"parser:apex"}',
    ]);
    const messages = analysis.issues.map((one) => one.message);
    expect([...messages.slice(0, 2), messages[5]]).toEqual([
      'classes/Unknowns.cls, line 3: it is not known which object the child relationship "Things__r" of "Account" leads to, so the subquery through it was not followed.',
      'classes/Unknowns.cls, line 4: the fields after ELSE are of the objects that "What" of "Event" leads to beside those after WHEN, which are not known, so "Name" was not followed.',
      'classes/Unknowns.cls, line 13: "FIELDS(ALL)" reads fields of "Invoice__c" that the query does not name, so they were not followed.',
    ]);
  });

  it('reads the objects of a search, with their fields and what the search binds', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Searches',
        code(
          'public class Searches {',
          '    String term;',
          '    void m() {',
          "        List<List<SObject>> r = [FIND :term IN ALL FIELDS RETURNING Invoice__c(Amount__c WHERE Status__c = 'Sent' ORDER BY Account__r.Name), Account, Contact(Contact.LastName)];",
          "        List<List<SObject>> s = [FIND 'x' RETURNING Account(Name WHERE Name != :term)];",
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      '4:40 reads ApexClass:searches#var:term [term] sosl confirmed resolved',
      '4:69 reads CustomObject:invoice__c [Invoice__c] sosl confirmed resolved',
      '4:80 reads CustomField:invoice__c.amount__c [Amount__c] sosl confirmed resolved',
      '4:96 reads CustomField:invoice__c.status__c [Status__c] sosl confirmed resolved',
      '4:124 reads CustomField:invoice__c.account__c [Account__r] sosl confirmed resolved',
      '4:135 reads CustomField:account.name [Name] sosl probable external',
      '4:142 reads CustomObject:account [Account] sosl confirmed external',
      '4:151 reads CustomObject:contact [Contact] sosl confirmed external',
      '4:167 reads CustomField:contact.lastname [LastName] sosl probable external',
      // What the filter of a returned object binds is read too.
      '5:53 reads CustomObject:account [Account] sosl confirmed external',
      '5:61 reads CustomField:account.name [Name] sosl probable external',
      '5:72 reads CustomField:account.name [Name] sosl probable external',
      '5:81 reads ApexClass:searches#var:term [term] sosl confirmed resolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('checks the names of a query against the descriptions of an org', () => {
    const descriptions: ObjectDescription[] = [
      {
        name: 'Account',
        fields: [
          { name: 'Id', type: 'id', referenceTo: [], relationshipName: null },
          { name: 'Name', type: 'string', referenceTo: [], relationshipName: null },
        ],
        childRelationships: [
          { relationshipName: 'Cases', childSObject: 'Case', field: 'AccountId' },
          { relationshipName: 'Opportunities', childSObject: 'Opportunity', field: 'AccountId' },
        ],
      },
      // The description of the child object lacks the field behind the relationship.
      {
        name: 'Opportunity',
        fields: [{ name: 'Id', type: 'id', referenceTo: [], relationshipName: null }],
        childRelationships: [],
      },
    ];
    const analysis = analysed((source) => {
      source.apexClass(
        'DescribedQueries',
        code(
          'public class DescribedQueries {',
          '    void m() {',
          '        List<Account> a = [SELECT Name, Rating, (SELECT Id FROM Cases), (SELECT Id FROM Ghosts__r) FROM Account];',
          '        List<Account> b = [SELECT (SELECT Id FROM Opportunities) FROM Account];',
          '    }',
          '}',
        ),
      );
    }, descriptions);
    expect(said(analysis)).toEqual([
      '3:35 reads CustomField:account.name [Name] soql confirmed external',
      '3:41 reads null [Rating] soql probable unresolved of Account',
      // The description of the parent names the field behind the child relationship.
      '3:65 reads CustomObject:case [Cases] soql confirmed external',
      '3:65 references CustomField:case.accountid [Cases] soql confirmed external',
      '3:105 reads CustomObject:account [Account] soql confirmed external',
      // The description of the child object lacks the field behind the child relationship.
      '4:51 reads CustomObject:opportunity [Opportunities] soql confirmed external',
      '4:51 references null [Opportunities] soql probable unresolved of Opportunity',
      '4:71 reads CustomObject:account [Account] soql confirmed external',
    ]);
    expect(warned(analysis.issues)).toEqual([
      'FIELD_NOT_DESCRIBED 3:41 {"object":"Account","name":"Rating"}',
      'PATH_NOT_FOLLOWED 3:89 {"relationship":"Ghosts__r","notFollowed":[],"origin":"parser:apex"}',
      'FIELD_NOT_DESCRIBED 4:51 {"object":"Opportunity","name":"AccountId"}',
    ]);
  });

  /** The calls of the members: `from line:column target via tier`, and the method a call names in a class not read. */
  const called = (analysis: SourceAnalysis): string[] =>
    analysis.components
      .filter((one) => isApex(one.key))
      .flatMap((one) => one.references)
      .filter((one) => one.kind === 'calls')
      .map((one) => {
        const method = one.attrs?.['method'];
        const missing = one.attrs?.['class'];
        const count = one.attrs?.['arguments'];
        const at = `${String(one.location?.line)}:${String(one.location?.column)}`;
        // A call of a method or a constructor a class of the snapshot does not declare names the class and the number
        // of its arguments (decision record 0152).
        const of =
          typeof missing === 'string'
            ? ` of ${missing} with ${typeof count === 'number' ? String(count) : '?'} ${one.resolution} [${one.toNameRaw}]${one.attrs?.['outside'] === true ? ' outside' : ''}`
            : '';
        return `${one.from} ${at} ${String(one.to)} ${viaOf(one)} ${one.confidence}${typeof method === 'string' ? ` ${method}` : ''}${of}`;
      });

  it('calls the method that the name, the number and the types of the arguments choose', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Pricing',
        code(
          'public class Pricing {',
          '    public Decimal round(Decimal amount) { return amount; }',
          '    public Decimal round(Integer amount) { return amount; }',
          '    public String label(Id id) { return null; }',
          '    public String label(String text) { return text; }',
          '    public void take(List<Id> ids) {}',
          '    public void take(Set<Id> ids) {}',
          '    public void take(Invoice__c one) {}',
          '    public void two(Integer a, Decimal b) {}',
          '    public void two(Decimal a, Integer b) {}',
          '    public static void util() {}',
          '    public void util(Integer n) {}',
          '    void m(Invoice__c inv, Id id, Set<Id> ids, Pricing other) {',
          '        Decimal d = 1.5;',
          '        round(1); round(d); round(d * 2 - 1); round(2.5); round(10L);',
          '        round(inv.Amount__c); round(null);',
          "        label(id); label('text'); label(id + 'x');",
          '        take(ids); take(new List<Id>{ id }); take(inv); take(ids.size() > 0 ? null : inv);',
          '        two(1, 1); two(1, 1.5);',
          '        this.round(1); other.label(id); Pricing.util(); util(); util(1);',
          '        Decimal r = round(round(1));',
          '        pick(null, 1); tok(Schema.SObjectType.Invoice__c.fields.Amount__c); tok(Invoice__c.Amount__c);',
          '    }',
          '    public void pick(String a, Integer n) {}',
          '    public void pick(Invoice__c a, Invoice__c b) {}',
          '    public void tok(Schema.SObjectField f) {}',
          '    public void tok(String s) {}',
          '}',
        ),
      );
    });
    const from = 'ApexClass:pricing#method:m(invoice__c,id,set<id>,pricing)';
    const to = (sub: string): string => `ApexClass:pricing#method:${sub}`;
    expect(called(analysis)).toEqual([
      `${from} 15:9 ${to('round(integer)')} call confirmed`,
      `${from} 15:19 ${to('round(decimal)')} call confirmed`,
      // A number with a number gives the wider of them.
      `${from} 15:29 ${to('round(decimal)')} call confirmed`,
      `${from} 15:47 ${to('round(decimal)')} call confirmed`,
      // A Long fits a Decimal and no Integer.
      `${from} 15:59 ${to('round(decimal)')} call confirmed`,
      // The type of a field is not known here, and `null` fits both.
      `${from} 16:9 ${to('round(decimal)')} call probable`,
      `${from} 16:9 ${to('round(integer)')} call probable`,
      `${from} 16:31 ${to('round(decimal)')} call probable`,
      `${from} 16:31 ${to('round(integer)')} call probable`,
      `${from} 17:9 ${to('label(id)')} call confirmed`,
      `${from} 17:20 ${to('label(string)')} call confirmed`,
      // An Id and a text give a text.
      `${from} 17:35 ${to('label(string)')} call confirmed`,
      `${from} 18:9 ${to('take(set<id>)')} call confirmed`,
      `${from} 18:20 ${to('take(list<id>)')} call confirmed`,
      `${from} 18:46 ${to('take(invoice__c)')} call confirmed`,
      `${from} 18:57 ${to('take(invoice__c)')} call confirmed`,
      // Neither fits the arguments as they are, and neither has parameters that fit those of the other.
      `${from} 19:9 ${to('two(decimal,integer)')} call probable`,
      `${from} 19:9 ${to('two(integer,decimal)')} call probable`,
      `${from} 19:20 ${to('two(integer,decimal)')} call confirmed`,
      `${from} 20:14 ${to('round(integer)')} call confirmed`,
      `${from} 20:30 ${to('label(id)')} call confirmed`,
      `${from} 20:49 ${to('util()')} call confirmed`,
      `${from} 20:57 ${to('util()')} call confirmed`,
      `${from} 20:65 ${to('util(integer)')} call confirmed`,
      // What a method gives back chooses the method it is given to.
      `${from} 21:21 ${to('round(decimal)')} call confirmed`,
      `${from} 21:27 ${to('round(integer)')} call confirmed`,
      // `null` fits both, and the other argument only one. The field of a describe is a token or its describe, as
      // the code takes it, and no text.
      `${from} 22:9 ${to('pick(string,integer)')} call confirmed`,
      `${from} 22:24 ${to('tok(schema.sobjectfield)')} call confirmed`,
      `${from} 22:77 ${to('tok(schema.sobjectfield)')} call confirmed`,
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('calls each override and implementation of a method that a value of a class or an interface calls', () => {
    const analysis = analysed((source) => {
      source.apexClass('Notifier', code('public interface Notifier {', '    void send(Invoice__c inv);', '}'));
      source.apexClass(
        'LoudNotifier',
        code('public interface LoudNotifier extends Notifier {', '    void shout();', '}'),
      );
      source.apexClass(
        'Base',
        code(
          'public virtual class Base implements Notifier {',
          '    public virtual void send(Invoice__c inv) {}',
          '    public void fixed() {}',
          '    public static void tool() {}',
          '    public virtual void run() { send(null); fixed(); }',
          '}',
        ),
      );
      source.apexClass(
        'Child',
        code(
          'public class Child extends Base {',
          '    public override void send(Invoice__c inv) { super.send(inv); }',
          '    public void fixed(Integer n) {}',
          '}',
        ),
      );
      source.apexClass(
        'Loud',
        code(
          'public class Loud implements LoudNotifier {',
          '    public void send(Invoice__c inv) {}',
          '    public void shout() {}',
          '}',
        ),
      );
      source.apexClass(
        'Caller',
        code(
          'public class Caller {',
          '    void m(Notifier n, Base b, Child c, LoudNotifier l, Invoice__c inv) {',
          '        n.send(inv);',
          '        b.send(inv);',
          '        c.send(inv);',
          '        b.fixed(); c.fixed(); c.fixed(1); Base.tool();',
          '        l.send(inv); l.shout();',
          '    }',
          '}',
        ),
      );
    });
    expect(called(analysis)).toEqual([
      'ApexClass:base#method:run() 5:33 ApexClass:base#method:send(invoice__c) call confirmed',
      // A call without anything in front is a call on the value the method runs on.
      'ApexClass:base#method:run() 5:33 ApexClass:child#method:send(invoice__c) call probable',
      'ApexClass:base#method:run() 5:45 ApexClass:base#method:fixed() call confirmed',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 3:11 ApexClass:base#method:send(invoice__c) call probable',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 3:11 ApexClass:child#method:send(invoice__c) call probable',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 3:11 ApexClass:loud#method:send(invoice__c) call probable',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 3:11 ApexClass:notifier#method:send(invoice__c) call confirmed',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 4:11 ApexClass:base#method:send(invoice__c) call confirmed',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 4:11 ApexClass:child#method:send(invoice__c) call probable',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 5:11 ApexClass:child#method:send(invoice__c) call confirmed',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 6:11 ApexClass:base#method:fixed() call confirmed',
      // A method that is not virtual is overridden by none, and one of a class it extends is called on the class.
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 6:22 ApexClass:base#method:fixed() call confirmed',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 6:33 ApexClass:child#method:fixed(integer) call confirmed',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 6:48 ApexClass:base#method:tool() call confirmed',
      // A method of an interface that the interface extends.
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 7:11 ApexClass:loud#method:send(invoice__c) call probable',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 7:11 ApexClass:notifier#method:send(invoice__c) call confirmed',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 7:24 ApexClass:loud#method:shout() call probable',
      'ApexClass:caller#method:m(notifier,base,child,loudnotifier,invoice__c) 7:24 ApexClass:loudnotifier#method:shout() call confirmed',
      // `super` calls the method of the class it extends, and no override.
      'ApexClass:child#method:send(invoice__c) 2:55 ApexClass:base#method:send(invoice__c) call confirmed',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('chooses a method among those of the type the code declares, and runs it as the class of the value has it', () => {
    const analysis = analysed((source) => {
      source.apexClass('Shape', code('public interface Shape {', '    String area(Object o);', '}'));
      source.apexClass(
        'Square',
        code(
          'public virtual class Square implements Shape {',
          '    public virtual String area(Object o) { return null; }',
          '    public String area(String s) { return s; }',
          '}',
        ),
      );
      source.apexClass(
        'Tiny',
        code('public class Tiny extends Square {', '    public override String area(Object o) { return null; }', '}'),
      );
      source.apexClass(
        'Circle',
        code('public class Circle implements Shape {', '    public String area(Object o) { return null; }', '}'),
      );
      source.apexClass(
        'Draw',
        code(
          'public class Draw {',
          '    void m() {',
          "        Shape s = new Square(); s.area('x');",
          '        Square q = new Tiny(); q.area(1);',
          '        Shape again = new Circle(); again = new Square(); again.area(1);',
          '    }',
          '}',
        ),
      );
    });
    const from = 'ApexClass:draw#method:m()';
    expect(called(analysis)).toEqual([
      `${from} 3:23 ApexClass:square new confirmed`,
      // `Shape` has one `area`, which a text fits as an `Object`: the object is a `Square`, or of a class that extends
      // it, so its method runs, or the one of `Tiny`, and never that of `Circle`.
      `${from} 3:35 ApexClass:shape#method:area(object) call confirmed`,
      `${from} 3:35 ApexClass:square#method:area(object) call probable`,
      `${from} 3:35 ApexClass:tiny#method:area(object) call probable`,
      `${from} 4:24 ApexClass:tiny new confirmed`,
      `${from} 4:34 ApexClass:square#method:area(object) call confirmed`,
      `${from} 4:34 ApexClass:tiny#method:area(object) call probable`,
      `${from} 5:27 ApexClass:circle new confirmed`,
      `${from} 5:49 ApexClass:square new confirmed`,
      // A variable that is given a value twice is of the type it declares.
      `${from} 5:65 ApexClass:circle#method:area(object) call probable`,
      `${from} 5:65 ApexClass:shape#method:area(object) call confirmed`,
      `${from} 5:65 ApexClass:square#method:area(object) call probable`,
      `${from} 5:65 ApexClass:tiny#method:area(object) call probable`,
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('runs a method that a class has from the class it extends, and keeps the declared type of a value it is given', () => {
    const analysis = analysed((source) => {
      source.apexClass('Shape', code('public interface Shape {', '    String area();', '}'));
      source.apexClass(
        'Square',
        code(
          'public virtual class Square implements Shape {',
          '    public virtual String area() { return null; }',
          '}',
        ),
      );
      source.apexClass(
        'Tiny',
        code(
          'public virtual class Tiny extends Square {',
          '    public override String area() { return super.area(); }',
          '}',
        ),
      );
      source.apexClass(
        'Micro',
        code('public class Micro extends Tiny {', '    public override String area() { return null; }', '}'),
      );
      source.apexClass(
        'Circle',
        code('public class Circle implements Shape {', '    public String area() { return null; }', '}'),
      );
      // Apex refuses a static method of the signature of one it would override, and none is taken for one.
      source.apexClass(
        'Odd',
        code('public class Odd extends Square {', '    public static String area() { return null; }', '}'),
      );
      source.apexClass('Factory', '(hidden)');
      source.apexClass('Selector', code('public interface Selector {', '    List<SObject> byId(Set<Id> ids);', '}'));
      source.apexClass('AccountSelector', code('public interface AccountSelector extends Selector {', '}'));
      source.apexClass(
        'BaseSelector',
        code(
          'public abstract class BaseSelector implements Selector {',
          '    public virtual List<SObject> byId(Set<Id> ids) { return null; }',
          '}',
        ),
      );
      source.apexClass(
        'Accounts',
        code('public class Accounts extends BaseSelector implements AccountSelector {', '}'),
      );
      source.apexClass(
        'Draw',
        code(
          'public class Draw {',
          '    void desc(Shape x) {}',
          '    void desc(Square x) {}',
          '    void keep(SObject one) {}',
          '    void keep(Account one) {}',
          '    void m(Boolean flag, AccountSelector sel, Set<Id> ids, List<Square> squares, Square maybe, Shape any) {',
          '        sel.byId(ids);',
          '        Shape s = flag ? new Square() : new Circle(); s.area();',
          '        Shape u = new Square(); desc(flag ? u : null); desc(u ?? null);',
          '        List<SObject> recs = [SELECT Id FROM Account]; keep(recs[0]); keep(recs.get(0));',
          '        Map<Id, SObject> byId = new Map<Id, Account>(); keep(byId.get(null)); keep(byId.values()[0]);',
          '        for (Shape each : squares) { each = new Circle(); each.area(); }',
          '        Shape w = flag ? new Square() : Factory.make(); w.area();',
          '        Shape v = maybe ?? new Circle(); v.area();',
          '        Square q = (Square) any; q.area();',
          '    }',
          '}',
        ),
      );
    });
    const from = 'ApexClass:draw#method:m(boolean,accountselector,set<id>,list<square>,square,shape)';
    expect(called(analysis)).toEqual([
      // The object of a class that implements the interface runs the method of the class it extends.
      `${from} 7:13 ApexClass:baseselector#method:byid(set<id>) call probable`,
      `${from} 7:13 ApexClass:selector#method:byid(set<id>) call confirmed`,
      // A conditional is of the closest type both of its values are of.
      `${from} 8:30 ApexClass:square new confirmed`,
      `${from} 8:45 ApexClass:circle new confirmed`,
      `${from} 8:57 ApexClass:circle#method:area() call probable`,
      `${from} 8:57 ApexClass:micro#method:area() call probable`,
      `${from} 8:57 ApexClass:shape#method:area() call confirmed`,
      `${from} 8:57 ApexClass:square#method:area() call probable`,
      `${from} 8:57 ApexClass:tiny#method:area() call probable`,
      // Apex chooses by the type the code declares, also of a conditional, an item of a list and a value of a map.
      `${from} 9:23 ApexClass:square new confirmed`,
      `${from} 9:33 ApexClass:draw#method:desc(shape) call confirmed`,
      `${from} 9:56 ApexClass:draw#method:desc(shape) call confirmed`,
      `${from} 10:56 ApexClass:draw#method:keep(sobject) call confirmed`,
      `${from} 10:71 ApexClass:draw#method:keep(sobject) call confirmed`,
      `${from} 11:57 ApexClass:draw#method:keep(sobject) call confirmed`,
      `${from} 11:79 ApexClass:draw#method:keep(sobject) call confirmed`,
      // The variable of a loop that the loop assigns is of the type it declares.
      `${from} 12:49 ApexClass:circle new confirmed`,
      `${from} 12:64 ApexClass:circle#method:area() call probable`,
      `${from} 12:64 ApexClass:micro#method:area() call probable`,
      `${from} 12:64 ApexClass:shape#method:area() call confirmed`,
      `${from} 12:64 ApexClass:square#method:area() call probable`,
      `${from} 12:64 ApexClass:tiny#method:area() call probable`,
      // A value of a class and one of no known type are of no known class, so the variable is of the type it declares.
      `${from} 13:30 ApexClass:square new confirmed`,
      `${from} 13:49 ApexClass:factory call confirmed make`,
      `${from} 13:59 ApexClass:circle#method:area() call probable`,
      `${from} 13:59 ApexClass:micro#method:area() call probable`,
      `${from} 13:59 ApexClass:shape#method:area() call confirmed`,
      `${from} 13:59 ApexClass:square#method:area() call probable`,
      `${from} 13:59 ApexClass:tiny#method:area() call probable`,
      `${from} 14:32 ApexClass:circle new confirmed`,
      `${from} 14:44 ApexClass:circle#method:area() call probable`,
      `${from} 14:44 ApexClass:micro#method:area() call probable`,
      `${from} 14:44 ApexClass:shape#method:area() call confirmed`,
      `${from} 14:44 ApexClass:square#method:area() call probable`,
      `${from} 14:44 ApexClass:tiny#method:area() call probable`,
      // A cast to a class keeps the class, not the type of what it casts.
      `${from} 15:36 ApexClass:micro#method:area() call probable`,
      `${from} 15:36 ApexClass:square#method:area() call confirmed`,
      `${from} 15:36 ApexClass:tiny#method:area() call probable`,
      // `super` calls the method of the class it extends, and none that overrides it below.
      'ApexClass:tiny#method:area() 2:50 ApexClass:square#method:area() call confirmed',
    ]);
    expect(analysis.issues.map((one) => one.code)).toEqual(['APEX_NO_CODE']);
  });

  it('takes the types of Salesforce, a cast, a class literal, a field that get reads and the name of an enum value', () => {
    const analysis = analysed((source) => {
      source.apexClass('Level', code('public enum Level { LOW, HIGH }'));
      source.apexClass(
        'Log',
        code(
          'public class Log {',
          '    public void add(Database.SaveResult r) {}',
          '    public void add(Database.DeleteResult r) {}',
          '    public void err(String m, Exception e) {}',
          '    public void err(String m, Database.SaveResult r) {}',
          '    public void put(List<SObject> rows) {}',
          '    public void put(List<Invoice__c> rows) {}',
          '    public void rec(Id id) {}',
          '    public void rec(SObject one) {}',
          '    public void kind(Type t) {}',
          '    public void kind(List<Type> ts) {}',
          '    public void text(Object o) {}',
          '    public void text(String s) {}',
          '    public void desc(Schema.SObjectType t) {}',
          '    public void desc(String name) {}',
          '    public void level(Level lv) {}',
          '    public void level(String lv) {}',
          '    public void note(Set<Id> ids, String m) {}',
          '    public void note(Set<String> ids, String m) {}',
          '    void m(System.Database.SaveResult saved, List<Invoice__c> rows, Map<String, Object> input, Invoice__c inv, Level lv) {',
          '        add(saved);',
          "        try { add(saved); } catch (System.Exception e) { err('x', e); }",
          '        put((List<SObject>) rows); put(rows);',
          "        rec((String) input.get('id'));",
          '        kind(Invoice__c.class);',
          "        text(inv.get('Status__c'));",
          '        desc(inv.getSObjectType());',
          '        level(lv.name()); level(lv); level(Level.values()[0]);',
          '        note(new Set<Id>(), inv.Status__c); text(Label.Saved); text(System.Label.Saved);',
          '    }',
          '}',
        ),
      );
    });
    const from = 'ApexClass:log#method:m(database.saveresult,list<invoice__c>,map<string,object>,invoice__c,level)';
    const to = (sub: string): string => `ApexClass:log#method:${sub}`;
    expect(called(analysis)).toEqual([
      // A type of Salesforce of a namespace fits itself, and the one that fits as it is is chosen over others, of
      // which it is not known whether they take it.
      `${from} 21:9 ${to('add(database.saveresult)')} call confirmed`,
      `${from} 22:15 ${to('add(database.saveresult)')} call confirmed`,
      `${from} 22:58 ${to('err(string,exception)')} call confirmed`,
      // A cast says the type an overload is chosen by.
      `${from} 23:9 ${to('put(list<sobject>)')} call confirmed`,
      `${from} 23:36 ${to('put(list<invoice__c>)')} call confirmed`,
      // A text can be an `Id`, and is no record.
      `${from} 24:9 ${to('rec(id)')} call confirmed`,
      `${from} 25:9 ${to('kind(type)')} call confirmed`,
      // `get` of a record gives an `Object`.
      `${from} 26:9 ${to('text(object)')} call confirmed`,
      `${from} 27:9 ${to('desc(schema.sobjecttype)')} call confirmed`,
      `${from} 28:9 ${to('level(string)')} call confirmed`,
      `${from} 28:27 ${to('level(level)')} call confirmed`,
      `${from} 28:38 ${to('level(level)')} call confirmed`,
      // A parameter that both take as a text does not tell them apart, and a custom label is a text.
      `${from} 29:9 ${to('note(set<id>,string)')} call confirmed`,
      `${from} 29:45 ${to('text(string)')} call confirmed`,
      `${from} 29:64 ${to('text(string)')} call confirmed`,
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('refers to the DataWeave resource a new makes the script of, and to the sharing reason a token names (decision record 0183)', () => {
    const analysis = analysed((source) => {
      const script = source.file('dw/Lantern.dwl', '%dw 2.0\noutput application/json\n---\npayload\n');
      const meta = source.file('dw/Lantern.dwl-meta.xml', xml('DataWeaveResource', '<apiVersion>65.0</apiVersion>'));
      source.listed.push({ type: 'DataWeaveResource', fullName: 'Lantern', files: [meta, script] });
      const reason = source.file(
        'objects/Invoice__c/sharingReasons/Keeper__c.sharingReason-meta.xml',
        xml('SharingReason', '<label>Keeper</label>'),
      );
      source.listed.push({ type: 'SharingReason', fullName: 'Invoice__c.Keeper__c', files: [reason] });
      source.apexClass(
        'Lights',
        code(
          'public class Lights {',
          '    public static Object run() {',
          '        DataWeave.Script one = new DataWeaveScriptResource.Lantern();',
          '        DataWeave.Script two = new dataweavescriptresource.Wick();',
          '        return one.execute(new Map<String, Object>()).getValue();',
          '    }',
          '    public static Invoice__Share share(Id invoice, Id user) {',
          '        Invoice__Share given = new Invoice__Share(ParentId = invoice, UserOrGroupId = user);',
          '        given.RowCause = Schema.Invoice__Share.RowCause.Keeper__c;',
          '        Object manual = Invoice__Share.RowCause.Manual;',
          '        Object other = Invoice__Share.RowCause.Wick__c;',
          '        Object packaged = ns__Invoice__Share.RowCause.ns__Keeper__c;',
          '        Object standard = AccountShare.RowCause.Wick__c;',
          '        return given;',
          '    }',
          '}',
        ),
      );
    });
    const ours = said(analysis).filter(
      (line) => / (?:new|token) /.test(line) && !/\[(?:ns__)?Invoice__Share\]/.test(line),
    );
    expect(ours).toEqual([
      // The script of a resource is a type Salesforce makes for it, which it checks when it saves the code. The
      // reference stands where the name of the resource does.
      '3:60 references DataWeaveResource:lantern [Lantern] new confirmed resolved',
      '4:60 references null [Wick] new probable unresolved',
      // `RowCause` is a field of the share, which no file defines.
      '9:48 references null [RowCause] token probable unresolved of Invoice__Share',
      '9:57 references SharingReason:invoice__c.keeper__c [Keeper__c] token confirmed resolved',
      // A reason of Salesforce, such as `Manual`, is no component.
      '10:40 references null [RowCause] token probable unresolved of Invoice__Share',
      '11:39 references null [RowCause] token probable unresolved of Invoice__Share',
      '11:48 references null [Wick__c] token probable unresolved',
      // A share and a reason of a package are of the package.
      '12:46 references CustomField:ns__invoice__share.rowcause [RowCause] token probable external',
      '12:55 references SharingReason:ns__invoice__c.ns__keeper__c [ns__Keeper__c] token probable external',
      // The share of a standard object, `AccountShare`, gives no sharing reason.
    ]);
  });

  it('takes a new of an inner class of a class of the snapshot named DataWeaveScriptResource for that class', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'DataWeaveScriptResource',
        code('public class DataWeaveScriptResource {', '    public class Lantern {}', '}'),
      );
      source.apexClass(
        'Lights',
        code(
          'public class Lights {',
          '    public static Object run() {',
          '        return new DataWeaveScriptResource.Lantern();',
          '    }',
          '}',
        ),
      );
    });
    // The class of the snapshot comes first, as for any type: no DataWeave resource.
    expect(said(analysis).filter((line) => line.includes(' new '))).toEqual([
      '3:20 calls ApexClass:dataweavescriptresource#inner:lantern [DataWeaveScriptResource.Lantern] new confirmed resolved',
    ]);
  });

  it('refers to a custom label and a Visualforce page the code names, also of a package, unless the code hides them', () => {
    const analysis = analysed((source) => {
      source.labels('Overdue_Notice');
      source.page('InvoiceDetail', '<apex:page standardController="Invoice__c"></apex:page>');
      source.apexClass(
        'Links',
        code(
          'public class Links {',
          '    public static String notice() {',
          '        return Label.Overdue_Notice + System.Label.overdue_notice + Label.Missing_Notice;',
          '    }',
          '    public static String packaged() {',
          '        return Label.billing.Reminder + System.Label.c.Overdue_Notice + LABEL.Overdue_Notice.toUpperCase();',
          '    }',
          '    public static PageReference detail() {',
          '        PageReference link = Page.InvoiceDetail;',
          "        link.getParameters().put('id', '001');",
          '        return link == null ? Page.Missing : System.Page.billing__Statement;',
          '    }',
          '    public static void hidden(Invoice__c page) {',
          "        String label = 'x';",
          '        Integer n = label.length();',
          '        Object status = Page.Status__c;',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Texts',
        code('public class Texts {', "    static String m() { return Label.get('c', 'Overdue_Notice'); }", '}'),
      );
    });
    expect(said(analysis)).toEqual([
      // A page is a `PageReference` to it, which the code names as it is, also with the prefix of a package.
      '9:35 references ApexPage:invoicedetail [InvoiceDetail] token confirmed resolved',
      '11:36 references null [Missing] token probable unresolved',
      '11:58 references ApexPage:billing__statement [billing__Statement] token probable external',
      // A parameter that has the name of a namespace hides it, as a local does: `Page.Status__c` is a field of it.
      '16:30 reads CustomField:invoice__c.status__c [Status__c] field confirmed resolved',
      // A label is a token of its text: the code names the label itself, and Salesforce keeps it while code names it.
      '3:22 references CustomLabel:overdue_notice [Overdue_Notice] token confirmed resolved',
      '3:52 references CustomLabel:overdue_notice [overdue_notice] token confirmed resolved',
      // A label the snapshot does not define is not checked by anything.
      '3:75 references null [Missing_Notice] token probable unresolved',
      // `Label.ns.Name` is the label `ns__Name` of a package, and `c` the namespace of the org.
      '6:22 references CustomLabel:billing__reminder [billing.Reminder] token probable external',
      '6:54 references CustomLabel:overdue_notice [c.Overdue_Notice] token confirmed resolved',
      '6:79 references CustomLabel:overdue_notice [Overdue_Notice] token confirmed resolved',
    ]);
    // `Label.get(...)` names a label by a text, which is not read, where the namespace is not hidden (record 0136).
    expect(called(analysis)).toEqual([]);
    expect(analysis.issues).toEqual([]);

    // A parameter `label` and a class `Label` hide the namespace, also before a second dot. So `Label.get` is a method
    // the class does not declare: the call refers to the class (decision record 0143).
    const hidden = analysed((source) => {
      source.labels('Overdue_Notice');
      source.apexClass('Label', code('public class Label {', '    public static Invoice__c inv;', '}'));
      source.apexClass(
        'Hides',
        code(
          'public class Hides {',
          '    static String m(Invoice__c label) {',
          '        return label.Account__r.Name;',
          '    }',
          '    static String n() {',
          '        return Label.inv.Amount__c + System.Label.Overdue_Notice;',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Texts',
        code('public class Texts {', "    static String m() { return Label.get('c', 'Overdue_Notice'); }", '}'),
      );
    });
    expect(said(hidden)).toEqual([
      '3:22 reads CustomField:invoice__c.account__c [Account__r] field confirmed resolved',
      '3:33 reads CustomField:account.name [Name] field probable external',
      '6:22 reads ApexClass:label#var:inv [inv] field confirmed resolved',
      '6:26 reads CustomField:invoice__c.amount__c [Amount__c] field confirmed resolved',
      // `System.Label` is the namespace whatever the snapshot holds.
      '6:51 references CustomLabel:overdue_notice [Overdue_Notice] token confirmed resolved',
      '2:38 calls ApexClass:label [get] call confirmed resolved',
    ]);
    expect(hidden.issues).toEqual([]);
  });

  it('knows the types that choose an overload: of a class, an enum, a text, a date, a collection and an operation', () => {
    const analysis = analysed((source) => {
      source.apexClass('Level', code('public enum Level { LOW, HIGH }'));
      source.apexClass('Base', code('public virtual class Base {', '}'));
      source.apexClass('Child', code('public class Child extends Base {', '}'));
      source.apexClass(
        'Nightly',
        code(
          'public class Nightly implements Schedulable {',
          '    public void execute(SchedulableContext ctx) {}',
          '}',
        ),
      );
      source.apexClass(
        'Pick',
        code(
          'public class Pick {',
          '    public void base(Base b) {}',
          '    public void base(String s) {}',
          '    public void num(Integer n) {}',
          '    public void num(String s) {}',
          '    public void lvl(Level l) {}',
          '    public void lvl(String s) {}',
          '    public void text(Object o) {}',
          '    public void text(String s) {}',
          '    public void at(Datetime t) {}',
          '    public void at(String s) {}',
          '    public void walk(Iterable<Invoice__c> rows) {}',
          '    public void walk(List<Invoice__c> rows) {}',
          '    public void keyed(Map<Id, Invoice__c> rows) {}',
          '    public void keyed(Map<Id, Account> rows) {}',
          '    public Integer pair(Integer n) { return n; }',
          '    public String pair(Long n) { return null; }',
          '    public void flag(Boolean b) {}',
          '    public void flag(String s) {}',
          '    public void tok(Schema.SObjectType t) {}',
          '    public void tok(String s) {}',
          '    void m(Level lv, Date d, List<Invoice__c> rows, Map<Id, Invoice__c> byId, Invoice__c inv, String s, List<String> names, PermissionSet ps) {',
          '        base(new Child()); Schedulable job = new Nightly(); job.execute(null);',
          "        num(lv.ordinal()); lvl(Level.valueOf('LOW'));",
          "        text(String.format('{0}', names)); text(String.join(names, ','));",
          '        at(d); at(d + 1);',
          '        walk(rows); keyed(byId);',
          '        num(pair(inv.Amount__c)); flag(!String.isBlank(s)); tok(Invoice__c.getSObjectType());',
          '        obj(ps); two(null, s);',
          '    }',
          '    public void obj(SObject o) {}',
          '    public void obj(String s) {}',
          '    public void two(String a, String b) {}',
          '    public void two(Id a, Id b) {}',
          '}',
        ),
      );
    });
    const from =
      'ApexClass:pick#method:m(level,date,list<invoice__c>,map<id,invoice__c>,invoice__c,string,list<string>,permissionset)';
    const to = (sub: string): string => `ApexClass:pick#method:${sub}`;
    expect(called(analysis)).toEqual([
      // An object of a class fits a class it extends, and a variable of an interface of Salesforce runs the class of
      // the object it is given.
      `${from} 23:9 ${to('base(base)')} call confirmed`,
      `${from} 23:18 ApexClass:child new confirmed`,
      `${from} 23:50 ApexClass:nightly new confirmed`,
      `${from} 23:65 ApexClass:nightly#method:execute(schedulablecontext) call confirmed`,
      // `ordinal()` of an enum is a number, `valueOf` a value of the enum, and `format` and `join` of `String` texts.
      `${from} 24:9 ${to('num(integer)')} call confirmed`,
      `${from} 24:28 ${to('lvl(level)')} call confirmed`,
      `${from} 25:9 ${to('text(string)')} call confirmed`,
      `${from} 25:44 ${to('text(string)')} call confirmed`,
      // A date fits a time, and a date with a number is a date.
      `${from} 26:9 ${to('at(datetime)')} call confirmed`,
      `${from} 26:16 ${to('at(datetime)')} call confirmed`,
      // A list fits an `Iterable` as a wider type, and a map the map of its types.
      `${from} 27:9 ${to('walk(list<invoice__c>)')} call confirmed`,
      `${from} 27:21 ${to('keyed(map<id,invoice__c>)')} call confirmed`,
      // Methods that give back types of their own give a value of no known type.
      `${from} 28:9 ${to('num(integer)')} call probable`,
      `${from} 28:9 ${to('num(string)')} call probable`,
      `${from} 28:13 ${to('pair(integer)')} call probable`,
      `${from} 28:13 ${to('pair(long)')} call probable`,
      // `!` gives a Boolean, and `getSObjectType()` of an object its token.
      `${from} 28:35 ${to('flag(boolean)')} call confirmed`,
      `${from} 28:61 ${to('tok(schema.sobjecttype)')} call confirmed`,
      // A type of Salesforce that is no object the analysis knows can be one, and no text. `null` makes no method
      // more specific, so where a text may be an `Id` it is not known which is chosen.
      `${from} 29:9 ${to('obj(sobject)')} call confirmed`,
      `${from} 29:18 ${to('two(id,id)')} call probable`,
      `${from} 29:18 ${to('two(string,string)')} call probable`,
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('calls the constructor that a new chooses, or the class where it declares none', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Made',
        code(
          'public class Made {',
          '    public Made() {}',
          '    public Made(String name) { this(); }',
          "    public Made(Integer size) { this('x'); }",
          '}',
        ),
      );
      source.apexClass('Plain', code('public class Plain {', '}'));
      source.apexClass('Parent', code('public virtual class Parent {', '    public Parent(Integer n) {}', '}'));
      source.apexClass('Kid', code('public class Kid extends Parent {', '    public Kid() { super(1); }', '}'));
      source.apexClass('Bare', code('public virtual class Bare {', '}'));
      source.apexClass('OnBare', code('public class OnBare extends Bare {', '    public OnBare() { super(); }', '}'));
      source.apexClass(
        'Maker',
        code(
          'public class Maker {',
          '    public class Inner {}',
          '    Plain kept = new Plain();',
          '    void m() {',
          "        Made a = new Made(); Made b = new Made('n'); Made c = new Made(3);",
          '        Inner i = new Inner(); Maker.Inner j = new Maker.Inner();',
          '        List<Plain> l = new List<Plain>(); Http h = new Http(); Account acc = new Account();',
          '        new Made().toString();',
          '    }',
          '}',
        ),
      );
      source.apexTrigger(
        'OnInvoice',
        code(
          'trigger OnInvoice on Invoice__c (before insert) {',
          '    class Totals {}',
          '    Totals t = new Totals();',
          '}',
        ),
      );
    });
    expect(called(analysis)).toEqual([
      'ApexClass:kid#ctor:() 2:20 ApexClass:parent#ctor:(integer) call confirmed',
      'ApexClass:made#ctor:(integer) 4:33 ApexClass:made#ctor:(string) call confirmed',
      'ApexClass:made#ctor:(string) 3:32 ApexClass:made#ctor:() call confirmed',
      'ApexClass:maker#method:m() 5:22 ApexClass:made#ctor:() new confirmed',
      'ApexClass:maker#method:m() 5:43 ApexClass:made#ctor:(string) new confirmed',
      'ApexClass:maker#method:m() 5:67 ApexClass:made#ctor:(integer) new confirmed',
      'ApexClass:maker#method:m() 6:23 ApexClass:maker#inner:inner new confirmed',
      'ApexClass:maker#method:m() 6:52 ApexClass:maker#inner:inner new confirmed',
      'ApexClass:maker#method:m() 8:13 ApexClass:made#ctor:() new confirmed',
      'ApexClass:maker#var:kept 3:22 ApexClass:plain new confirmed',
      // A class that declares no constructor is called itself, also by `super()`.
      'ApexClass:onbare#ctor:() 2:23 ApexClass:bare call confirmed',
      'ApexTrigger:oninvoice 3:20 ApexTrigger:oninvoice#inner:totals new confirmed',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('calls an exception for the constructors that every exception has, beside those it declares', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Failed',
        code(
          'public virtual class Failed extends Exception {',
          '    public Failed(Integer code) { this(String.valueOf(code)); }',
          '    public Failed(String m, Integer code) { this(m); }',
          '}',
        ),
      );
      source.apexClass(
        'Worse',
        code('public class Worse extends Failed {', "    public Worse(Boolean b) { super('x'); }", '}'),
      );
      source.apexClass(
        'Coded',
        code('public class Coded extends Exception {', '    public Coded(String m, Integer code) {}', '}'),
      );
      source.apexClass('Named', code('public class Named extends Exception {', '    public Named(String m) {}', '}'));
      source.apexClass(
        'Raises',
        code(
          'public class Raises {',
          '    void m(Exception cause) {',
          "        Exception a = new Failed('text'); Exception b = new Failed(1); Exception c = new Failed(cause);",
          "        Exception d = new Failed('m', 2); Exception e = new Failed('m', cause); Exception f = new Worse('x');",
          "        Exception g = new Coded(cause.getMessage()); Exception h = new Named('m');",
          '    }',
          '}',
        ),
      );
    });
    const from = 'ApexClass:raises#method:m(exception)';
    expect(called(analysis)).toEqual([
      // A message, a cause, or both choose a constructor of Salesforce, which calls the class.
      `${from} 3:27 ApexClass:failed new confirmed`,
      `${from} 3:61 ApexClass:failed#ctor:(integer) new confirmed`,
      `${from} 3:90 ApexClass:failed new confirmed`,
      `${from} 4:27 ApexClass:failed#ctor:(string,integer) new confirmed`,
      `${from} 4:61 ApexClass:failed new confirmed`,
      `${from} 4:99 ApexClass:worse new confirmed`,
      // `this(message)` of an exception calls a constructor of Salesforce, and `super(message)` the class it extends.
      // Whichever constructor of Salesforce the arguments choose, it calls the class, and one the exception declares
      // stands for the one of Salesforce of its signature.
      `${from} 5:27 ApexClass:coded new confirmed`,
      `${from} 5:72 ApexClass:named#ctor:(string) new confirmed`,
      'ApexClass:worse#ctor:(boolean) 2:31 ApexClass:failed call confirmed',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('calls a class whose code is not there by its name, and names the method', () => {
    const analysis = analysed((source) => {
      source.apexClass('Hidden', '(hidden)');
      source.apexClass('ns__Packaged', '(hidden)');
      source.apexClass(
        'OnHidden',
        code(
          'public class OnHidden extends Hidden {',
          '    public OnHidden() { super(1); }',
          '    void x() { super.go(); }',
          '}',
        ),
      );
      source.apexClass('Broken', code('public class Broken {', '    void x( {', '}'));
      source.apexClass('ns__Open', code('public class Open {', '    public static void go() {}', '}'));
      // A variable of the name of the prefix is a variable.
      source.apexClass(
        'KeepsNs',
        code('public class KeepsNs {', '    Object ns;', '    void n() { ns.Packaged.start(); }', '}'),
      );
      source.apexClass(
        'UsesHidden',
        code(
          'public class UsesHidden {',
          '    void m() {',
          '        Hidden.run(); Hidden h = new Hidden(); h.go(1);',
          '        ns.Packaged.start(); ns.Packaged p = new ns.Packaged(); p.stop();',
          '        Unknown.run(); other.Packaged.start();',
          '        Broken.run(); ns.Open.go();',
          '    }',
          '    void n(Object ns) { ns.Packaged.start(); }',
          '}',
        ),
      );
    });
    const from = 'ApexClass:useshidden#method:m()';
    expect(called(analysis)).toEqual([
      // `super` of a class whose code is not read calls the class.
      'ApexClass:onhidden#ctor:() 2:25 ApexClass:hidden call confirmed',
      'ApexClass:onhidden#method:x() 3:22 ApexClass:hidden call confirmed go',
      `${from} 3:16 ApexClass:hidden call confirmed run`,
      `${from} 3:38 ApexClass:hidden new confirmed`,
      `${from} 3:50 ApexClass:hidden call confirmed go`,
      `${from} 4:21 ApexClass:ns__packaged call confirmed start`,
      `${from} 4:50 ApexClass:ns__packaged new confirmed`,
      `${from} 4:67 ApexClass:ns__packaged call confirmed stop`,
      // A class that the parser cannot read is called as one whose code is not there.
      `${from} 6:16 ApexClass:broken call confirmed run`,
      // A class of a package whose code is read is named so too.
      `${from} 6:31 ApexClass:ns__open#method:go() call confirmed`,
    ]);
    // Code names a class of a managed package after the prefix of its namespace, as a type too.
    const uses = analysis.components
      .filter((one) => one.key === from)
      .flatMap((one) => one.references)
      .filter((one) => one.kind === 'uses-type')
      .map((one) => `${String(one.location?.line)}:${String(one.location?.column)} ${String(one.to)}`);
    expect(uses).toEqual(['3:23 ApexClass:hidden', '4:30 ApexClass:ns__packaged']);
    expect(analysis.issues.map((one) => one.code).sort()).toEqual(['APEX_MALFORMED', 'APEX_NO_CODE', 'APEX_NO_CODE']);
  });

  it('calls a class by its name where it declares no method of the name and the number of arguments', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Pebble',
        code(
          'public class Pebble extends Exception {',
          '    public static void polish(Integer times) {}',
          '    void x() { Pebble.wobble(); }',
          '}',
        ),
      );
      source.apexClass(
        'Caller',
        code(
          'public class Caller {',
          '    void m(Pebble p) {',
          '        Pebble.polish(1); Pebble.polish(); Pebble.wobble(1, 2);',
          '        p.wobble(); p.getMessage();',
          '    }',
          '}',
        ),
      );
    });
    const from = 'ApexClass:caller#method:m(pebble)';
    expect(called(analysis)).toEqual([
      `${from} 3:16 ApexClass:pebble#method:polish(integer) call confirmed`,
      // The code of the class changed after the code that calls it, which does not compile: the call refers to the
      // class and names the method.
      `${from} 3:34 ApexClass:pebble call confirmed polish`,
      `${from} 3:51 ApexClass:pebble call confirmed wobble`,
      // A call on a value of the class, and the class's own call by its name, are kept with the class, the method and
      // the number of arguments, as no reference to the class (decision record 0152). `getMessage` is a method of
      // Salesforce that every exception has: it gives nothing.
      `${from} 4:11 null call probable wobble of ApexClass:pebble with 0 unresolved [wobble]`,
      'ApexClass:pebble#method:x() 3:23 null call probable wobble of ApexClass:pebble with 0 unresolved [wobble]',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('calls a class that does not declare the method only where the code can name the class so', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Lantern',
        code(
          'public class Lantern {',
          '    public static void glow() {}',
          '    public class Wick { public static void stitch() {} }',
          '    public class Glass { void m() { Lantern.shine(); Lantern.Wick.snuff(); } }',
          '}',
        ),
      );
      source.apexClass('Quill', code('public virtual class Quill {', '    public static void dip(Integer n) {}', '}'));
      source.apexClass('Nib', code('public class Nib extends Quill {', '}'));
      source.apexClass('alpha__Thimble', code('global class Thimble {', '    void m() { Thimble.prick(); }', '}'));
      source.apexClass(
        'alpha__Needle',
        code('global class Needle {', '    void m() { Thimble.prick(); alpha.Thimble.prick(); Nib.dip(); }', '}'),
      );
      source.apexClass(
        'Sewing',
        code(
          'public class Sewing {',
          '    void m() {',
          '        Lantern.Wick.stitch(); Lantern.Wick.snuff(); Nib.dip(1); Nib.dip();',
          '        Thimble.prick(); alpha.Thimble.prick(); alpha__Thimble.prick();',
          '    }',
          '    void n(alpha.Thimble t, Thimble u) { t.prick(); u.prick(); }',
          '}',
        ),
      );
      source.apexTrigger(
        'SewingTrigger',
        code('trigger SewingTrigger on Invoice__c (before insert) {', '    Quill.dip(); Quill.dip(1);', '}'),
      );
    });
    expect(called(analysis)).toEqual([
      // Code of a package names a class of its own package by the name its code declares, also with the prefix, and
      // names no class of the org's own: `Nib.dip()` gives nothing.
      'ApexClass:alpha__needle#method:m() 2:24 ApexClass:alpha__thimble call confirmed prick',
      'ApexClass:alpha__needle#method:m() 2:47 ApexClass:alpha__thimble call confirmed prick',
      // The class's own call is kept with the class, the method and the number of arguments (decision record 0152).
      'ApexClass:alpha__thimble#method:m() 2:24 null call probable prick of ApexClass:alpha__thimble with 0 unresolved [prick]',
      // A class around the code is no reference, an inner class beside it is.
      'ApexClass:lantern#inner:glass/method:m() 4:45 null call probable shine of ApexClass:lantern with 0 unresolved [shine]',
      'ApexClass:lantern#inner:glass/method:m() 4:67 ApexClass:lantern#inner:wick call confirmed snuff',
      'ApexClass:sewing#method:m() 3:22 ApexClass:lantern#inner:wick/method:stitch() call confirmed',
      'ApexClass:sewing#method:m() 3:45 ApexClass:lantern#inner:wick call confirmed snuff',
      // A static method of the class it extends is the method where the number of arguments fits, else the class.
      'ApexClass:sewing#method:m() 3:58 ApexClass:quill#method:dip(integer) call confirmed',
      'ApexClass:sewing#method:m() 3:70 ApexClass:nib call confirmed dip',
      // Code of the org's own names a class of a package only with its prefix: `Thimble.prick()` gives nothing.
      'ApexClass:sewing#method:m() 4:40 ApexClass:alpha__thimble call confirmed prick',
      'ApexClass:sewing#method:m() 4:64 ApexClass:alpha__thimble call confirmed prick',
      'ApexTrigger:sewingtrigger 2:11 ApexClass:quill call confirmed dip',
      'ApexTrigger:sewingtrigger 2:24 ApexClass:quill#method:dip(integer) call confirmed',
      // A call on a value of a class of a package, from code of another namespace, is not kept (decision record 0152).
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('keeps a call of a method or a constructor a class does not declare, where nothing of Salesforce can run', () => {
    const analysis = analysed((source) => {
      source.apexClass('Hidden', '(hidden)');
      source.apexClass(
        'Kettle',
        code(
          'public virtual class Kettle {',
          '    public Kettle() {}',
          '    public void boil(Integer degrees) {}',
          '    public class Spout { void m() { pourOut(); boil(1); } }',
          '    void n() { this.whistle(2); steep(); }',
          '}',
        ),
      );
      source.apexClass(
        'Teacup',
        code('public class Teacup extends Kettle {', '    void m() { super.whistle(); }', '}'),
      );
      source.apexClass('Saucer', code('public interface Saucer {', '    void hold();', '}'));
      source.apexClass('Ladle', code('public class Ladle extends Hidden {', '    void m() { stir(); }', '}'));
      source.apexClass(
        'Whisk',
        code('public abstract class Whisk implements Schedulable {', '    void m() { simmer(); }', '}'),
      );
      source.apexClass(
        'Skillet',
        code(
          'public class Skillet implements Schedulable {',
          '    public void execute(SchedulableContext context) {}',
          '    void m() { sizzle(); }',
          '}',
        ),
      );
      source.apexClass(
        'Griddle',
        code('public class Griddle extends Teacup {', '    public Griddle() { super(2); }', '}'),
      );
      source.apexClass('Simmer', code('public enum Simmer { LOW, HIGH }'));
      source.apexClass('Spatula', code('public virtual class Spatula extends Hidden {', '}'));
      source.apexClass('Trowel', code('public class Trowel extends Spatula {', '}'));
      source.apexClass(
        'Teapot',
        code(
          'public class Teapot extends Kettle {',
          '    public Teapot() { super(5); }',
          '    public Teapot(Integer a) { this(a, a); }',
          '}',
        ),
      );
      source.apexClass('Matcher', code('public class Matcher {', '    public Matcher(Integer n) {}', '}'));
      source.apexTrigger(
        'KettleTrigger',
        code('trigger KettleTrigger on Invoice__c (before insert) {', '    pourOut();', '}'),
      );
      source.apexClass(
        'Brew',
        code('public class Brew extends Exception {', '    void m() { getMessage(); brewed(); }', '}'),
      );
      source.apexClass(
        'Stove',
        code(
          'public class Stove {',
          '    void m(Kettle k, Teacup t, Saucer s, Whisk w, Ladle l, Brew b) {',
          '        k.boil(1); k.boil(); t.boil(1, 2); s.hold(); s.spill(); w.simmer(); l.stir();',
          '        b.getMessage(); b.getLineNumber(); b.brewed(3); Simmer.LOW.name(); Simmer.LOW.stir();',
          '        k.equals(t); k.hashCode(); k.toString(); k.clone();',
          "        new Kettle(); new Kettle(1, 2); new Brew(); new Brew('a', b, 3); new Teacup(4);",
          '    }',
          '    void n(Trowel r, Kettle k, System.Matcher x) {',
          '        r.stir(); k.getMessage(); x.matches(); new System.Matcher();',
          '    }',
          '}',
        ),
      );
    });
    const from = 'ApexClass:stove#method:m(kettle,teacup,saucer,whisk,ladle,brew)';
    expect(called(analysis)).toEqual([
      // A call with nothing in front is of the class or a class around it, and names the class of the code.
      'ApexClass:brew#method:m() 2:30 null call probable brewed of ApexClass:brew with 0 unresolved [brewed]',
      // So is a `super(...)` with arguments of a class that declares no constructor.
      'ApexClass:griddle#ctor:() 2:24 ApexClass:teacup call confirmed',
      'ApexClass:griddle#ctor:() 2:24 null call probable of ApexClass:teacup with 1 unresolved [super]',
      'ApexClass:kettle#inner:spout/method:m() 4:37 null call probable pourOut of ApexClass:kettle#inner:spout with 0 unresolved [pourOut]',
      'ApexClass:kettle#inner:spout/method:m() 4:48 ApexClass:kettle#method:boil(integer) call confirmed',
      'ApexClass:kettle#method:n() 5:21 null call probable whistle of ApexClass:kettle with 1 unresolved [whistle]',
      'ApexClass:kettle#method:n() 5:33 null call probable steep of ApexClass:kettle with 0 unresolved [steep]',
      // A class that extends a class whose code is not read, or an abstract class that implements an interface of
      // Salesforce, can have the method from it: the call is kept, and says so (decision record 0153).
      'ApexClass:ladle#method:m() 2:16 null call probable stir of ApexClass:ladle with 0 unresolved [stir] outside',
      // A class that is not abstract declares every method of an interface it implements: the interface gives it none.
      'ApexClass:skillet#method:m() 3:16 null call probable sizzle of ApexClass:skillet with 0 unresolved [sizzle]',
      `${from} 3:11 ApexClass:kettle#method:boil(integer) call confirmed`,
      `${from} 3:22 null call probable boil of ApexClass:kettle with 0 unresolved [boil]`,
      // A method a class has from the class it extends counts, with the number of its arguments.
      `${from} 3:32 null call probable boil of ApexClass:teacup with 2 unresolved [boil]`,
      `${from} 3:46 ApexClass:saucer#method:hold() call confirmed`,
      `${from} 3:56 null call probable spill of ApexClass:saucer with 0 unresolved [spill]`,
      `${from} 3:67 null call probable simmer of ApexClass:whisk with 0 unresolved [simmer] outside`,
      `${from} 3:79 null call probable stir of ApexClass:ladle with 0 unresolved [stir] outside`,
      // An exception has the methods of every exception: they give nothing. So do the methods of a value of an enum
      // and those every value has.
      `${from} 4:46 null call probable brewed of ApexClass:brew with 1 unresolved [brewed]`,
      // A class that declares constructors and none with the number of arguments is kept so. A `new` of a class that
      // declares none calls the class, as before, and is kept too where it has more arguments than such a class takes:
      // none, or two for an exception, which has the constructors of every exception (decision record 0153).
      `${from} 6:13 ApexClass:kettle#ctor:() new confirmed`,
      `${from} 6:27 null new probable of ApexClass:kettle with 2 unresolved [Kettle]`,
      `${from} 6:45 ApexClass:brew new confirmed`,
      `${from} 6:57 ApexClass:brew new confirmed`,
      `${from} 6:57 null new probable of ApexClass:brew with 3 unresolved [Brew]`,
      `${from} 6:78 ApexClass:teacup new confirmed`,
      `${from} 6:78 null new probable of ApexClass:teacup with 1 unresolved [Teacup]`,
      // A class whose class it extends extends a class whose code is not read can have the method from it too. A type
      // written with `System.` is of Salesforce whatever the snapshot holds, and gives nothing. A method every
      // exception has is kept where the class is no exception.
      'ApexClass:stove#method:n(trowel,kettle,matcher) 9:11 null call probable stir of ApexClass:trowel with 0 unresolved [stir] outside',
      'ApexClass:stove#method:n(trowel,kettle,matcher) 9:21 null call probable getMessage of ApexClass:kettle with 0 unresolved [getMessage]',
      // `super` is a value of the class the class extends.
      'ApexClass:teacup#method:m() 2:22 null call probable whistle of ApexClass:kettle with 0 unresolved [whistle]',
      // `super(...)` and `this(...)` that no constructor of the class they call fits are kept as a `new` is.
      'ApexClass:teapot#ctor:() 2:23 null call probable of ApexClass:kettle with 1 unresolved [super]',
      'ApexClass:teapot#ctor:(integer) 3:32 null call probable of ApexClass:teapot with 2 unresolved [this]',
      // A call with nothing in front, in a class that implements an interface of Salesforce.
      'ApexClass:whisk#method:m() 2:16 null call probable simmer of ApexClass:whisk with 0 unresolved [simmer] outside',
      // A call with nothing in front in a trigger names the trigger.
      'ApexTrigger:kettletrigger 2:5 null call probable pourOut of ApexTrigger:kettletrigger with 0 unresolved [pourOut]',
    ]);
    expect(analysis.issues.map((one) => one.code)).toEqual(['APEX_NO_CODE']);
  });

  it('reads and writes a class whose code is not there where the code names a variable of it', () => {
    const analysis = analysed((source) => {
      source.apexClass('Hidden', '(hidden)');
      source.apexClass('ns__Packaged', '(hidden)');
      source.apexClass(
        'Broken',
        code('public class Broken {', '    public static Boolean bypass;', '    void x( {', '}'),
      );
      source.apexClass(
        'UsesHidden',
        code(
          'public class UsesHidden {',
          '    void m(Hidden h) {',
          '        Broken.bypass = true; Broken.count++;',
          '        Object one = ns.Packaged.LIMIT; Object two = h.size; Object three = Hidden.Kind.A;',
          '    }',
          '}',
        ),
      );
    });
    // What a variable of such a class holds is not known: the code reads or writes the class, as a value of an enum
    // reads its enum (decision record 0136).
    expect(said(analysis)).toEqual([
      '3:16 writes ApexClass:broken [bypass] field confirmed resolved',
      '3:38 reads ApexClass:broken [count] field confirmed resolved',
      '3:38 writes ApexClass:broken [count] field confirmed resolved',
      '4:34 reads ApexClass:ns__packaged [LIMIT] field confirmed resolved',
      '4:56 reads ApexClass:hidden [size] field confirmed resolved',
      '4:84 reads ApexClass:hidden [Kind] field confirmed resolved',
    ]);
  });

  it('reads and writes a class by its name where it declares no variable of the name the code names (decision record 0200)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Hatch',
        code(
          'public virtual class Hatch {',
          '    public static Boolean swung;',
          '    public class Latch { public static Integer spins; }',
          '    void x() { Hatch.hinges = true; Latch.creaks = 1; }',
          '}',
        ),
      );
      source.apexClass('Wicket', code('public class Wicket extends Hatch {', '}'));
      source.apexClass('kiln__Tinder', code('global class Tinder {', '    global static Integer flare;', '}'));
      source.apexClass(
        'Ajar',
        code(
          '@IsTest',
          'class Ajar {',
          '    static void m(Hatch h) {',
          '        Hatch.swung = true; Hatch.hinges = true; Wicket.swung = false; Wicket.hinges = false;',
          '        Integer n = Hatch.Latch.spins + Hatch.Latch.creaks; Hatch.creaks++;',
          '        Boolean b = h.hinges;',
          '        Tinder.spark = 1; kiln.Tinder.spark = 1; kiln__Tinder.flare = 2;',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      '4:15 writes ApexClass:hatch#var:swung [swung] field confirmed resolved',
      // The class changed after the code that names a variable of it, which does not compile: the code writes the
      // class, as one whose code is not read.
      '4:35 writes ApexClass:hatch [hinges] field confirmed resolved',
      // A variable of the class it extends is the variable, and any other name is the class named.
      '4:57 writes ApexClass:hatch#var:swung [swung] field confirmed resolved',
      '4:79 writes ApexClass:wicket [hinges] field confirmed resolved',
      '5:33 reads ApexClass:hatch#inner:latch/var:spins [spins] field confirmed resolved',
      '5:53 reads ApexClass:hatch#inner:latch [creaks] field confirmed resolved',
      '5:67 reads ApexClass:hatch [creaks] field confirmed resolved',
      '5:67 writes ApexClass:hatch [creaks] field confirmed resolved',
      // A value of the class gives nothing: its declaration refers to the class already, and the type the resolver
      // gives a value can be narrower than the one Apex checks. Code of the org's own names a class of a package only
      // with its prefix.
      '7:39 writes ApexClass:kiln__tinder [spark] field confirmed resolved',
      '7:63 writes ApexClass:kiln__tinder#var:flare [flare] field confirmed resolved',
      // The class's own code gives nothing, and an inner class is no class around the code of the class it is in, as
      // for a call (decision record 0143): the code names the inner class.
      '4:43 writes ApexClass:hatch#inner:latch [creaks] field confirmed resolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads the class only where nothing follows and its name can be no variable (decision record 0200)', () => {
    const analysis = analysed((source) => {
      source.apexClass('Hatch', code('public virtual class Hatch {', '    public static Integer swung;', '}'));
      source.apexClass('Sconce', '(hidden)');
      source.apexClass(
        'Flint',
        code(
          'public class Flint extends Sconce {',
          '    void x() { hatch.hinges = 1; hatch.swing(); }',
          '    class Soot { void y() { hatch.hinges = 1; } }',
          '}',
        ),
      );
      source.apexClass(
        'Cinder',
        code('public class Cinder extends Brazier {', '    void x() { hatch.hinges = 1; }', '}'),
      );
      source.apexClass(
        'Kindling',
        code('public class Kindling extends Exception {', '    void x() { hatch.hinges = 1; Hatch.flare(); }', '}'),
      );
      source.apexClass(
        'Ajar',
        code(
          'public class Ajar {',
          '    void x() {',
          '        Hatch.hinges += 2; Hatch.hinges.size(); Hatch.Shut.flare = 1; Hatch.Shut.flare(); Hatch.hinges[0] = 1;',
          '        kiln__Tinder.spark = 3; kiln.Tinder.spark = 4;',
          '    }',
          '}',
        ),
      );
      source.apexClass('kiln__Tinder', code('global class Tinder {', '    void w() { Hatch.hinges = 1; }', '}'));
      source.apexClass('kiln', code('public class kiln {', '}'));
      source.apexTrigger(
        'Lighter',
        code('trigger Lighter on Invoice__c (before insert) {', '    Hatch.hinges = 1;', '}'),
      );
    });
    expect(said(analysis)).toEqual([
      // A compound assignment reads and writes the class.
      '3:15 reads ApexClass:hatch [hinges] field confirmed resolved',
      '3:15 writes ApexClass:hatch [hinges] field confirmed resolved',
      // An element is set of what the variable holds, which reads it.
      '3:97 reads ApexClass:hatch [hinges] field confirmed resolved',
      // Where a name or a call follows, Apex reads the name of the class as a namespace: nothing is given, also where
      // the org holds a class of the name of a namespace. Code of the org's own names a class of a package by its
      // prefix.
      '4:22 writes ApexClass:kiln__tinder [spark] field confirmed resolved',
      // `Exception` gives a class no variable, unlike a class the snapshot does not hold or whose code is not read,
      // whose variable Apex reads before a class: nothing is given in `Flint`, in a class inside it, or in `Cinder`.
      '2:22 writes ApexClass:hatch [hinges] field confirmed resolved',
      '2:40 calls ApexClass:hatch [flare] call confirmed resolved',
      // A trigger names the class as a class does, and code of a package names no class of the org's own.
      '2:11 writes ApexClass:hatch [hinges] field confirmed resolved',
    ]);
    expect(
      analysis.components
        .flatMap((one) => one.references)
        .filter((one) => one.to === 'ApexClass:hatch' || one.to === 'ApexClass:kiln__tinder')
        .map((one) => `${one.from} ${String(one.location?.line)}:${String(one.location?.column)} ${one.kind}`),
    ).toEqual([
      // From the member that names the variable.
      'ApexClass:ajar#method:x() 3:15 reads',
      'ApexClass:ajar#method:x() 3:15 writes',
      'ApexClass:ajar#method:x() 3:97 reads',
      'ApexClass:ajar#method:x() 4:22 writes',
      'ApexClass:kindling#method:x() 2:22 writes',
      'ApexClass:kindling#method:x() 2:40 calls',
      'ApexTrigger:lighter 2:11 writes',
    ]);
    // The class whose code is not read is the only issue.
    expect(analysis.issues.map((one) => `${one.code} ${String(one.componentKey)}`)).toEqual([
      'APEX_NO_CODE ApexClass:sconce',
    ]);
  });

  it('marks each name a query in brackets that gives rows of AggregateResult reads with its place (decision record 0201)', () => {
    const analysis = analysed((source) => {
      source.object('Invoice_Line__c', '<label>Invoice line</label>');
      source.field('Invoice_Line__c', 'Invoice__c', ...lookup('Invoice__c', 'Lines'));
      source.apexClass(
        'Abacus',
        code(
          'public class Abacus {',
          '    void x(Invoice__c wisp) {',
          '        List<AggregateResult> a = [SELECT Status__c, COUNT(Id) FROM Invoice__c GROUP BY Status__c];',
          '        List<AggregateResult> b = [SELECT MAX(Amount__c) FROM Invoice__c WHERE Amount__c > :wisp.Amount__c',
          '            AND Id IN (SELECT Invoice__c FROM Invoice_Line__c)];',
          '        List<AggregateResult> c = [SELECT Invoice__r.Status__c FROM Invoice_Line__c GROUP BY Invoice__r.Status__c];',
          '        List<Invoice__c> d = [SELECT Status__c FROM Invoice__c];',
          '        Integer e = [SELECT COUNT() FROM Invoice__c];',
          "        List<AggregateResult> f = Database.query('SELECT Status__c, COUNT(Id) FROM Invoice__c GROUP BY Status__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(
      analysis.components
        .flatMap((one) => one.references)
        .filter((one) => one.kind === 'reads' && one.origin === 'parser:apex')
        .map((one) => {
          const aggregate = one.attrs?.['aggregate'];
          return `${String(one.location?.line)}:${String(one.location?.column)} ${String(one.to)} ${viaOf(one)} ${typeof aggregate === 'string' ? aggregate : '-'}`;
        }),
    ).toEqual([
      // An aggregate function and a group of rows: each name of the query holds the place of its object.
      '3:43 CustomField:invoice__c.status__c soql 3:69',
      '3:69 CustomObject:invoice__c soql 3:69',
      '3:89 CustomField:invoice__c.status__c soql 3:69',
      // An aggregate function alone. What the query binds and a subquery of its filter are not of it.
      '4:47 CustomField:invoice__c.amount__c soql 4:63',
      '4:63 CustomObject:invoice__c soql 4:63',
      '4:80 CustomField:invoice__c.amount__c soql 4:63',
      '4:98 CustomField:invoice__c.amount__c soql -',
      '5:31 CustomField:invoice_line__c.invoice__c soql -',
      '5:47 CustomObject:invoice_line__c soql -',
      // A group of rows alone, through the lookup of the line: the lookup and the status of the invoice.
      '6:43 CustomField:invoice_line__c.invoice__c soql 6:69',
      '6:54 CustomField:invoice__c.status__c soql 6:69',
      '6:69 CustomObject:invoice_line__c soql 6:69',
      '6:94 CustomField:invoice_line__c.invoice__c soql 6:69',
      '6:105 CustomField:invoice__c.status__c soql 6:69',
      // Records, and the number of `COUNT()`, which is no row of `AggregateResult`.
      '7:38 CustomField:invoice__c.status__c soql -',
      '7:53 CustomObject:invoice__c soql -',
      '8:42 CustomObject:invoice__c soql -',
      // A query of a text is not marked: the texts it can be are not one query.
      '9:58 CustomField:invoice__c.status__c text -',
      '9:84 CustomObject:invoice__c text -',
      '9:104 CustomField:invoice__c.status__c text -',
    ]);
  });

  it('reads an enum where code names a value of it, also in a switch on it', () => {
    const analysis = analysed((source) => {
      source.apexClass('Color', code('public enum Color {', '    RED, GREEN', '}'));
      source.apexClass(
        'Modes',
        code(
          'public class Modes {',
          '    public enum Mode { FAST, SAFE }',
          '    static Integer FAST = 1;',
          '    void m(Mode mo, Color co) {',
          '        Mode a = Mode.FAST; Color c = Color.RED; Integer n = Modes.FAST; Integer o = Mode.values().size();',
          '        switch on mo {',
          '            when FAST { }',
          '            when SAFE { }',
          '            when else { }',
          '        }',
          '        switch on co { when RED, GREEN { } }',
          '        switch on Trigger.operationType { when BEFORE_INSERT { } }',
          '        switch on n { when 1, 2 { } when null { } }',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis)).toEqual([
      '5:23 reads ApexClass:modes#inner:mode [FAST] field confirmed resolved',
      '5:45 reads ApexClass:color [RED] field confirmed resolved',
      '5:68 reads ApexClass:modes#var:fast [FAST] field confirmed resolved',
      // A value of an enum stands alone after `when`, also beside a variable of its name.
      '7:18 reads ApexClass:modes#inner:mode [FAST] field confirmed resolved',
      '8:18 reads ApexClass:modes#inner:mode [SAFE] field confirmed resolved',
      '11:29 reads ApexClass:color [RED] field confirmed resolved',
      '11:34 reads ApexClass:color [GREEN] field confirmed resolved',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('calls in what a query binds, and not itself, a method of Salesforce or a value of no known class', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Misc',
        code(
          'public class Misc {',
          '    public class Oops extends Exception {}',
          '    static Set<Id> ids() { return null; }',
          '    static Integer depth(Integer n) { return n == 0 ? 0 : depth(n - 1); }',
          '    public class Inner {',
          '        void m() { ids(); }',
          '    }',
          '    void m(Oops e, Object o) {',
          '        List<Account> a = [SELECT Id FROM Account WHERE Id IN :ids()];',
          '        String s = e.getMessage() + o.toString();',
          '        new Http().send(null);',
          "        throw new Oops('x');",
          '    }',
          '}',
        ),
      );
    });
    expect(called(analysis)).toEqual([
      'ApexClass:misc#inner:inner/method:m() 6:20 ApexClass:misc#method:ids() call confirmed',
      // A call that a query binds is a call.
      'ApexClass:misc#method:m(misc.oops,object) 9:64 ApexClass:misc#method:ids() call confirmed',
      // A class that declares no constructor is called itself, also where the class it extends has some.
      'ApexClass:misc#method:m(misc.oops,object) 12:19 ApexClass:misc#inner:oops new confirmed',
    ]);
    expect(analysis.issues).toEqual([]);
  });

  it('reads a query that the code builds as a text, each name where the code writes it, and follows its branches', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Texts',
        code(
          'public class Texts {',
          "    static final String FIELDS = 'Amount__c, Status__c';",
          "    static String objectName() { return 'Invoice__c'; }",
          '    void m(Boolean late) {',
          "        String q = 'SELECT Id, ' + FIELDS;",
          "        q += ' FROM ' + objectName();",
          '        if (late) {',
          "            q += ' WHERE Account__r.Name != null';",
          '        } else {',
          "            q += ' WHERE Status__c = \\'Paid\\'';",
          '        }',
          '        List<SObject> rows = Database.query(q);',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, TEXT)).toEqual([
      // The names of a constant stand where the member uses it, and so do those of a text a method gives back.
      '5:36 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '5:36 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '6:25 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // Each branch adds its own text, and the query can be either.
      '8:26 reads CustomField:invoice__c.account__c [Account__r] text probable resolved',
      '8:37 reads CustomField:account.name [Name] text probable external',
      '10:26 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([]);
  });

  it('follows the items of a list of texts that a query joins, where nothing changes them unseen (decision record 0180)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Sheaf',
        code(
          'public class Sheaf {',
          "    public static final List<String> QUIVER = new List<String>{ 'Amount__c', 'Status__c' };",
          "    public static final List<String> HAMPER = new List<String>{ 'Amount__c' };",
          "    public static final String STATUS = 'Status__c';",
          "    static void cram() { HAMPER.add('Status__c'); }",
          '}',
        ),
      );
      source.apexClass(
        'Satchel',
        code(
          'public class Satchel {',
          '    void m(Boolean b) {',
          "        String f = String.join(Sheaf.QUIVER, ', ');",
          "        List<SObject> a = Database.query('SELECT ' + f + ' FROM Invoice__c');",
          "        List<SObject> c = Database.query('SELECT ' + String.join(Sheaf.QUIVER, ', ') + ' FROM Invoice__c');",
          "        List<String> w = new List<String>{ 'Amount__c > 0' };",
          '        if (b) {',
          "            w.add('Account__r.Name != null');",
          '        }',
          "        w.add(Sheaf.STATUS + ' != null');",
          "        List<SObject> d = Database.query('SELECT Id FROM Invoice__c WHERE ' + String.join(w, ' AND '));",
          '        Set<String> s = new Set<String>();',
          '        s.addAll(Sheaf.QUIVER);',
          "        List<SObject> e = Database.query('SELECT ' + String.join(new List<String>(s), ', ') + ' FROM Invoice__c');",
          '        List<String> h = new List<String>();',
          '        for (Invoice__c i : [SELECT Status__c FROM Invoice__c]) {',
          '            h.add(i.Status__c);',
          '        }',
          "        List<SObject> g = Database.query('SELECT Id, ' + String.join(h, ', ') + ' FROM Invoice__c');",
          "        List<SObject> l = Database.query('SELECT ' + String.join(Sheaf.HAMPER, ', ') + ' FROM Invoice__c');",
          "        List<String> k = new List<String>{ 'Amount__c' };",
          '        tuck(k);',
          "        List<SObject> n = Database.query('SELECT ' + String.join(k, ', ') + ' FROM Invoice__c');",
          "        List<String> o = new List<String>{ 'Amount__c' };",
          '        o.sort();',
          "        List<SObject> p = Database.query('SELECT ' + String.join(o, ', ') + ' FROM Invoice__c');",
          '    }',
          "    void tuck(List<String> x) { x.add('Status__c'); }",
          '}',
        ),
      );
    });
    expect(said(analysis, TEXT)).toEqual([
      // The items of a constant stand where the text `String.join` makes of them enters the query, and the
      // characters of a literal of the member where the member writes them.
      '4:54 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '4:54 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '4:65 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '5:72 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '5:72 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '5:95 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // An item of a branch is an item of one way of the list, and the text of a constant in an item stands where the
      // list enters the query.
      '6:45 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '8:20 reads CustomField:invoice__c.account__c [Account__r] text probable resolved',
      '8:31 reads CustomField:account.name [Name] text probable external',
      '11:58 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '11:91 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      // A set that copies the items of a constant, and a list that copies the set.
      '14:70 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '14:70 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '14:102 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // Items that are not known stand where the list enters the query, as the list did before.
      '19:70 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '19:88 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // A constant list that only the code of its class adds to holds what any of it adds (decision record 0235).
      '20:72 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '20:72 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '20:95 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // A list holds what a method adds that it is handed to (decision record 0231).
      '21:45 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '23:66 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '23:84 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // A sorted list is not followed.
      '26:66 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '26:84 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([]);
  });

  it('does not follow a list that a cast, another class or a second name can change unseen (decision record 0180)', () => {
    const analysis = analysed((source) => {
      source.apexClass('Brim', code('public class Brim {', '    public void addAll(List<String> x) { }', '}'));
      source.apexClass(
        'Ferry',
        code(
          'public class Ferry {',
          '    void m() {',
          "        List<String> a = new List<String>{ 'Amount__c' };",
          "        ((List<String>) a).add('Status__c');",
          "        List<SObject> q = Database.query('SELECT ' + String.join(a, ', ') + ' FROM Invoice__c');",
          "        List<String> c = new List<String>{ 'Amount__c' };",
          '        new Brim().addAll(c);',
          "        List<SObject> r = Database.query('SELECT ' + String.join(c, ', ') + ' FROM Invoice__c');",
          '        List<String> d;',
          "        List<String> e = d = new List<String>{ 'Amount__c' };",
          "        d.add('Status__c');",
          "        List<SObject> t = Database.query('SELECT ' + String.join(e, ', ') + ' FROM Invoice__c');",
          '    }',
          '}',
        ),
      );
    });
    // Each list stands for items that are not known, as a list that is not followed did before.
    expect(said(analysis, TEXT)).toEqual([
      '5:66 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '5:84 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '8:66 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '8:84 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '12:66 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '12:84 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([]);
  });

  it('writes by DML the object of records that only a text names as the text reads it (decision record 0157)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Toucher',
        code(
          'public class Toucher {',
          '    void m() {',
          "        List<SObject> rows = Database.query('SELECT Id FROM Invoice__c');",
          '        update rows;',
          "        for (SObject row : Database.query('SELECT Id FROM Invoice__c')) {",
          '            delete row;',
          '        }',
          "        List<Invoice__c> typed = Database.query('SELECT Id FROM Invoice__c');",
          '        update typed;',
          "        SObject made = Schema.getGlobalDescribe().get('Invoice__c').newSObject();",
          '        insert made;',
          '        Database.insert(made.getSObjectType().getDescribe().getSObjectType().newSObject());',
          '        update Security.stripInaccessible(AccessType.UPDATABLE, rows).getRecords();',
          '        List<Invoice__c> written = [SELECT Id FROM Invoice__c];',
          '        update written;',
          '        insert Invoice__c.SObjectType.newSObject();',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, new Set(['dml']))).toEqual([
      // Only the text names the object of the records, so the write is no surer than the read of the text.
      '4:9 writes CustomObject:invoice__c [Invoice__c] dml probable resolved update',
      '6:13 writes CustomObject:invoice__c [Invoice__c] dml probable resolved delete',
      // The type the code declares names the object.
      '9:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
      // A record that the token of an object of a text makes, and the token and the describe of that record.
      '11:9 writes CustomObject:invoice__c [Invoice__c] dml probable resolved insert',
      '12:18 writes CustomObject:invoice__c [Invoice__c] dml probable resolved insert',
      // The records that stripInaccessible gives back of such records.
      '13:9 writes CustomObject:invoice__c [Invoice__c] dml probable resolved update',
      // A query in brackets and a token in the code name the object.
      '15:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
      '16:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved insert',
    ]);
  });

  it('writes by DML as a text reads the records of a describe, a relationship and a branch it names (decision record 0157)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Wicket',
        code(
          'public class Wicket {',
          '    void m(Invoice__c inv, Account acc, Boolean flag) {',
          "        SObject made = Schema.describeSObjects(new List<String>{ 'Invoice__c' })[0].getSObjectType().newSObject();",
          '        insert made;',
          "        SObject parent = inv.getSObject('Account__r');",
          '        update parent;',
          "        List<SObject> kids = acc.getSObjects('Invoices__r');",
          '        update kids;',
          "        List<SObject> either = flag ? Database.query('SELECT Id FROM Invoice__c') : [SELECT Id FROM Invoice__c];",
          '        update either;',
          "        List<SObject> other = flag ? [SELECT Id FROM Invoice__c] : Database.query('SELECT Id FROM Invoice__c');",
          '        update other;',
          "        List<SObject> texts = flag ? Database.query('SELECT Id FROM Invoice__c') : Database.query('SELECT Id FROM Invoice__c');",
          '        update texts;',
          "        Invoice__c one = Database.query('SELECT Id FROM Invoice__c LIMIT 1');",
          '        update one;',
          "        update (List<Invoice__c>) Database.query('SELECT Id FROM Invoice__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, new Set(['dml']))).toEqual([
      // The object of a describe of a text, of a relationship and a child relationship a text names.
      '4:9 writes CustomObject:invoice__c [Invoice__c] dml probable resolved insert',
      '6:9 writes CustomObject:account [Account] dml probable external update',
      '8:9 writes CustomObject:invoice__c [Invoice__c] dml probable resolved update',
      // Where one way of the condition names the object in the code, in either order, the code says which it is.
      '10:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
      '12:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
      '14:9 writes CustomObject:invoice__c [Invoice__c] dml probable resolved update',
      // A declared record and a cast name the object.
      '16:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
      '17:9 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved update',
    ]);
  });

  it('follows a text through the branches of the code, and not past a branch that returns', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Ways',
        code(
          'public class Ways {',
          '    void m(Invoice__c inv, Boolean b, List<Integer> items, String other) {',
          "        String name = 'Amount__c';",
          "        if (b) { name = 'Status__c'; return; }",
          '        Object one = inv.get(name);',
          "        for (Integer i : items) { name = 'Account__c'; }",
          '        Object two = inv.get(name);',
          "        try { name = 'Name'; } catch (Exception e) { name += ''; }",
          '        Object three = inv.get(name);',
          '        switch on other {',
          "            when 'a' { name = 'Id'; }",
          '        }',
          '        Object four = inv.get(name);',
          '        name = other;',
          '        Object five = inv.get(name);',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, TEXT)).toEqual([
      // `Status__c` is the text only in a branch that returns, so it is read nowhere.
      '3:24 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      // A loop runs once or not at all, and a clause of a `try` can start before or after the block.
      '6:43 reads CustomField:invoice__c.account__c [Account__c] text probable resolved',
      '8:23 reads CustomField:invoice__c.name [Name] text probable external',
      // A text that is not known names a field of the object, which is not known either.
      '15:31 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([]);
  });

  it('reads the names that get, put and their relatives, the map of fields and the describe calls are given', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'ByName',
        code(
          'public class ByName {',
          '    void m(Invoice__c inv, SObject any, String field) {',
          "        Object a = inv.get('Amount__c');",
          "        inv.put('Status__c', 'Paid');",
          "        SObject acc = inv.getSObject('Account__r');",
          "        Object n = acc.get('Name');",
          "        inv.putSObject('Account__r', null);",
          "        List<SObject> lines = inv.getSObjects('Lines__r');",
          '        Object b = inv.get(field);',
          "        Object c = any.get('Amount__c');",
          '        Object d = any.get(field);',
          "        Schema.SObjectField f = Schema.SObjectType.Invoice__c.fields.getMap().get('Status__c');",
          '        Schema.SObjectField g = Invoice__c.SObjectType.getDescribe().fields.getMap().get(field);',
          "        Schema.SObjectType t = Schema.getGlobalDescribe().get('Invoice__c');",
          '        Schema.SObjectType u = Schema.getGlobalDescribe().get(field);',
          "        List<Schema.DescribeSObjectResult> r = Schema.describeSObjects(new List<String>{ 'Account', field });",
          '        List<Schema.DescribeSObjectResult> s = Schema.describeSObjects(new List<String>(any.getPopulatedFieldsAsMap().keySet()));',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, TEXT)).toEqual([
      '3:29 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '4:18 writes CustomField:invoice__c.status__c [Status__c] text probable resolved',
      // A relationship by its name, and what is read of the record it leads to.
      '5:39 reads CustomField:invoice__c.account__c [Account__r] text probable resolved',
      '6:29 reads CustomField:account.name [Name] text probable external',
      '7:25 writes CustomField:invoice__c.account__c [Account__r] text probable resolved',
      '9:28 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '12:84 references CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '13:90 references CustomObject:invoice__c [Invoice__c] text possible resolved',
      '14:64 references CustomObject:invoice__c [Invoice__c] text probable resolved',
      '16:91 references CustomObject:account [Account] text probable external',
    ]);
    expect(warned(analysis.issues)).toEqual([
      // A child relationship nothing defines, of a record of no known object, and of a name of no known field.
      'PATH_NOT_FOLLOWED 8:48 {"relationship":"Lines__r","notFollowed":[],"origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 10:29 {"notFollowed":["Amount__c"],"endsAt":"field","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 11:28 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      // An object of no known name, also in a list that the code does not write out.
      'PATH_NOT_FOLLOWED 15:63 {"notFollowed":[],"endsAt":"object","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 16:101 {"notFollowed":[],"endsAt":"object","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 17:76 {"notFollowed":[],"endsAt":"object","origin":"parser:apex","via":"text"}',
    ]);
  });

  it('reads a text that a method gives back with what each call gives for its parameters, and a class a text names', () => {
    const analysis = analysed((source) => {
      source.apexClass('Handler', 'public class Handler { }\n');
      source.apexClass(
        'Queries',
        code(
          'public class Queries {',
          "    public static final String OBJ = 'Invoice__c';",
          "    static final String HANDLER = 'Handler';",
          "    static String select(String fields) { return 'SELECT ' + fields + ' FROM ' + OBJ; }",
          '    void m(String f) {',
          "        List<SObject> a = Database.query(select('Amount__c'));",
          '        List<SObject> b = Database.query(select(f));',
          "        String names = String.join(new List<String>{ 'Amount__c', 'Status__c' }, ', ');",
          "        List<SObject> c = Database.query('SELECT ' + names + ' FROM Invoice__c');",
          "        String format = 'SELECT {0} FROM {1} WHERE Name = \\'\\'{2}\\'\\'';",
          "        List<SObject> d = Database.query(String.format(format, new List<Object>{ 'Status__c', OBJ, f }));",
          "        List<SObject> e = Database.query('SELECT Id FROM ' + OBJ.toLowerCase() + ' WHERE Name = \\'' + String.escapeSingleQuotes(f) + '\\'');",
          '        Type one = Type.forName(HANDLER);',
          '        Type two = Type.forName(f);',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, TEXT)).toEqual([
      // The text of the method stands at the call, and what a call gives for a parameter where it gives it.
      '6:42 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '6:50 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '7:42 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '7:49 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      // The items of a list that is joined, and of one that a format is given. Two quotes are one in a format.
      '8:55 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '8:68 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '9:69 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '10:52 reads CustomField:invoice__c.name [Name] text probable external',
      '11:83 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '11:95 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // A text in other letters, and a value in quotes, which names nothing.
      '12:62 reads CustomObject:invoice__c [invoice__c] text probable resolved',
      '12:90 reads CustomField:invoice__c.name [Name] text probable external',
      '13:33 uses-type ApexClass:handler [Handler] text probable resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([
      'PATH_NOT_FOLLOWED 14:33 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
    ]);
  });

  it('fills what is not known of a query by what stands around it, and says where it cannot follow one', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Holes',
        code(
          'public class Holes {',
          '    void m(String f, String ns, Integer n, String cond, String dir) {',
          "        List<SObject> a = Database.query('SELECT ' + f + ' FROM Invoice__c');",
          "        List<SObject> b = Database.query('SELECT Id FROM Invoice__c WHERE ' + cond);",
          "        List<SObject> c = Database.query('SELECT Id FROM Invoice__c WHERE Status__c = ' + f + ' LIMIT ' + n);",
          "        List<SObject> d = Database.query('SELECT Id FROM Invoice__c WHERE ' + ns + '__Amount__c > 0');",
          "        List<SObject> e = Database.query('SELECT Id FROM Invoice__c ORDER BY Status__c ' + dir);",
          "        List<SObject> g = Database.query('SELECT Amount__c FROM ' + f + ' WHERE Status__c = null');",
          "        List<SObject> h = Database.query('SELECT Id, (SELECT Id FROM ' + f + ') FROM Invoice__c');",
          "        List<SObject> i = Database.query('SELECT Id FROM Invoice__c WHERE');",
          '        List<SObject> j = Database.query(f);',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, TEXT)).toEqual([
      // A field of the select list, a condition and a prefix of a name: each a field of the object.
      '3:54 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '3:65 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '4:58 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '4:79 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      // A value, a number and a direction name nothing.
      '5:58 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '5:75 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '6:58 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '6:79 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '7:58 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '7:78 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '9:86 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // A text that is no query: the object after `FROM` is read, with what is not known of it.
      '10:58 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([
      // The object of a query, the child relationship of a subquery and a whole query that are not known.
      'PATH_NOT_FOLLOWED 8:69 {"notFollowed":["Amount__c","Status__c"],"endsAt":"object","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 9:74 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      // A text that is known and no query, also where its object is known (decision record 0255).
      'PATH_NOT_FOLLOWED 10:43 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 11:42 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
    ]);
  });

  it('reads a search built as a text, and what a query of a text binds unless the code hands the binds over', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Searches',
        code(
          'public class Searches {',
          '    Decimal least;',
          '    void m(String term) {',
          "        List<List<SObject>> s = Search.query('FIND :term RETURNING Invoice__c(Amount__c WHERE Status__c = :term)');",
          "        List<SObject> a = Database.query('SELECT Id FROM Invoice__c WHERE Amount__c > :least');",
          "        Map<String, Object> binds = new Map<String, Object>{ 'least' => least };",
          "        List<SObject> b = Database.queryWithBinds('SELECT Id FROM Invoice__c WHERE Amount__c > :least', binds, AccessLevel.USER_MODE);",
          '        List<List<SObject>> c = Search.query(term);',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, new Set(['text', 'field']))).toEqual([
      '4:68 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '4:79 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '4:95 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '5:58 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '5:75 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      // What the query binds is read as code, with the via of the text.
      '5:88 reads ApexClass:searches#var:least [least] text probable resolved',
      // The binds of `queryWithBinds` are the map the code hands over, which is read as code.
      '6:73 reads ApexClass:searches#var:least [least] field confirmed resolved',
      '7:67 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '7:84 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([
      'PATH_NOT_FOLLOWED 8:46 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
    ]);
  });

  it('reads a search in braces, and a token that a text names as a name in a text, also in get, put and upsert', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Braces',
        code(
          'public class Braces {',
          '    void m(Invoice__c inv, String term, List<Invoice__c> rows) {',
          "        List<List<SObject>> a = Search.query('FIND {Acme} IN ALL FIELDS RETURNING Invoice__c(Amount__c)');",
          "        List<List<SObject>> b = Search.query('FIND {' + term + '} RETURNING Invoice__c(Status__c)');",
          "        Object c = inv.get(Schema.SObjectType.Invoice__c.fields.getMap().get('Amount__c'));",
          "        Schema.SObjectField f = Schema.SObjectType.Invoice__c.fields.getMap().get('Status__c');",
          "        inv.put(f, 'Paid');",
          '        Database.upsert(rows, f);',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, new Set([...VIAS, 'text']))).toEqual([
      // The braces of a search hold its words, whether the code knows them or not.
      '3:83 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '3:94 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '4:77 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '4:88 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      // A token that a text names is a name in a text where the code reads or writes it: where the text stands, or
      // where the code uses the token.
      '5:47 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '5:79 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '6:52 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '6:84 references CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '7:17 writes CustomField:invoice__c.status__c [f] text probable resolved',
      '8:18 writes CustomObject:invoice__c [Invoice__c] dml confirmed resolved upsert',
      '8:31 references CustomField:invoice__c.status__c [f] text probable resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([]);
  });

  it('keeps what a branch knows of a text where another way does not know it, and a null names nothing', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Nulls',
        code(
          'public class Nulls {',
          "    static String pick(Boolean b) { if (b) return null; return 'Amount__c'; }",
          '    void m(Invoice__c inv, Boolean b, String other) {',
          "        String q = 'SELECT Id FROM Invoice__c';",
          '        if (b) q = inv.Account__r.Name;',
          '        List<SObject> a = Database.query(q);',
          '        String w;',
          "        if (b) w = ' WHERE Amount__c > 0';",
          "        List<SObject> c = Database.query('SELECT Id FROM Invoice__c' + w);",
          '        String n = null;',
          "        List<SObject> d = Database.query('SELECT Status__c FROM Invoice__c' + n);",
          '        Object e = inv.get(pick(b));',
          '        Object g = inv.get(null);',
          '        Integer i = 5;',
          '        i++;',
          "        Object h = inv.get('Field' + i + '__c');",
          '        Integer k = 1;',
          '        k += 2;',
          "        Object l = inv.get('Field' + k + '__c');",
          "        Object o = inv.get(-k + '__c');",
          '        Integer m = 3;',
          "        Object p = inv.get('Field' + -m + '__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, TEXT)).toEqual([
      // The way that knows the text is read, and a warning stands for the other.
      '4:36 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // A variable that is null adds nothing, and a method that gives null gives its other text.
      '8:28 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '9:58 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '11:50 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '11:65 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '12:28 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      // A number that the code works out with `++`, `+=` or `-` is not known.
      '16:38 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '19:38 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '20:29 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '22:39 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([
      'PATH_NOT_FOLLOWED 6:42 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
    ]);
  });

  it('reads each body of a property, a clause of a try from where its block stops, and do once at least', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Bodies',
        code(
          'public class Bodies {',
          '    Invoice__c inv;',
          '    public Object v {',
          '        get { return null; }',
          "        set { String f = 'Amount__c'; if (value != null) { f = 'Status__c'; } Object x = inv.get(f); }",
          '    }',
          '    void m(Boolean b) {',
          "        String f = 'Amount__c';",
          '        try {',
          "            f = 'Status__c';",
          "            f = 'Name';",
          '            m(b);',
          '        } catch (Exception e) {',
          '            Object x = inv.get(f);',
          '        }',
          "        String g = 'Amount__c';",
          '        try {',
          '            return;',
          '        } catch (Exception e) {',
          "            g = 'Status__c';",
          '        }',
          '        Object y = inv.get(g);',
          '    }',
          '    void n(Boolean b) {',
          "        String f = 'Amount__c';",
          "        do { f = 'Status__c'; } while (b);",
          '        Object x = inv.get(f);',
          "        String g = 'Amount__c';",
          "        while (b) { g = 'Status__c'; }",
          '        Object y = inv.get(g);',
          "        String h = 'Amount__c';",
          "        for (Integer i = 0; i < 2; i++) { h = 'Status__c'; }",
          '        Object z = inv.get(h);',
          "        String s = 'Amount__c';",
          '        switch on s {',
          "            when 'a' { s = 'Status__c'; }",
          "            when else { s = 'Name'; }",
          '        }',
          '        Object w = inv.get(s);',
          "        String t = 'Amount__c';",
          "        if (b) { t = 'Status__c'; throw new IllegalArgumentException(); }",
          '        Object u = inv.get(t);',
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, TEXT)).toEqual([
      // A clause of a try starts from the texts before the block or after any statement of it: here each of three.
      '8:21 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '10:18 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '11:18 reads CustomField:invoice__c.name [Name] text probable external',
      // A block that returns goes on only in its clause.
      '20:18 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      // `do` runs its body once at least, `while` and `for` once or not at all.
      '26:19 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '28:21 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '29:26 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '31:21 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '32:48 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      // A switch with `when else` runs one of its ways, and a way that throws does not go on.
      '36:29 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '37:30 reads CustomField:invoice__c.name [Name] text probable external',
      '40:21 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      // The setter starts with nothing of the getter, which returns.
      '5:27 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '5:65 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([]);
  });

  it('reads the methods of a text, a ternary, a cast, overrides that give a text, and more than a value can be', () => {
    const analysis = analysed((source) => {
      source.apexClass('Base', "public virtual class Base { public virtual String name() { return 'Amount__c'; } }\n");
      source.apexClass(
        'Child',
        "public class Child extends Base { public override String name() { return 'Status__c'; } }\n",
      );
      source.apexClass(
        'Methods',
        code(
          'public class Methods {',
          '    void m(Invoice__c inv, Boolean a, Boolean b, Boolean c, Boolean d, Boolean e, String f, Base base) {',
          "        Object o1 = inv.get(' Amount__c '.trim());",
          "        Object o2 = inv.get('status__c'.toUpperCase());",
          "        Object o3 = inv.get('Amount__cX'.removeEnd('X'));",
          "        Object o4 = inv.get('XStatus__c'.removeStart('X'));",
          "        Object o5 = inv.get(String.valueOf('Amount__c'));",
          "        Object o6 = inv.get(String.escapeSingleQuotes('Status__c'));",
          "        Object o7 = inv.get(a ? 'Amount__c' : 'Status__c');",
          "        Object o8 = inv.get(f ?? 'Status__c');",
          "        Object o9 = inv.get((String) 'Amount__c');",
          '        Object o10 = inv.get(base.name());',
          "        String many = 'SELECT Id FROM Invoice__c WHERE Id != null';",
          "        many += a ? ' AND Amount__c > 0' : ' AND Amount__c = null';",
          "        many += b ? ' AND Status__c > 0' : ' AND Status__c = null';",
          "        many += c ? ' AND Account__c > 0' : ' AND Account__c = null';",
          "        many += d ? ' AND Name > 0' : ' AND Name = null';",
          "        many += e ? ' AND Id > 0' : ' AND Id = null';",
          '        List<SObject> o11 = Database.query(many);',
          "        Object o12 = inv.Account__r.get('Na' + f);",
          "        Object o13 = inv.Thing__r.get('Na' + f);",
          "        Object o14 = inv.get('' + + 'Amount__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, TEXT)).toEqual([
      '3:31 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '4:30 reads CustomField:invoice__c.status__c [STATUS__C] text probable resolved',
      '5:30 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '6:31 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '7:45 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '8:56 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '9:34 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '9:48 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '10:29 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '10:35 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '11:39 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      // Each override that the value can run gives its text, at the call.
      '12:35 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '12:35 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      // Of a value of more texts than are followed, the first are read, and a warning stands for the others.
      '13:39 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '14:27 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '15:27 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '15:50 reads CustomField:invoice__c.status__c [Status__c] text probable resolved',
      '16:27 reads CustomField:invoice__c.account__c [Account__c] text probable resolved',
      '16:51 reads CustomField:invoice__c.account__c [Account__c] text probable resolved',
      '17:27 reads CustomField:invoice__c.name [Name] text probable external',
      '17:45 reads CustomField:invoice__c.name [Name] text probable external',
      '20:48 reads CustomObject:account [Account] text possible external',
      // `+` before a text changes nothing.
      '22:38 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([
      'PATH_NOT_FOLLOWED 19:44 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      // A text put together with `+` is a text that `get` of a record takes, so the relationship is a lookup.
      'RELATIONSHIP_GUESSED 21:26 {"relationship":"Thing__r","object":"Invoice__c","field":"Thing__c"}',
      'PATH_NOT_FOLLOWED 21:46 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
    ]);
  });

  it('reads what a query of an object it does not know names, and a text it cannot read as a query', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Unread',
        code(
          'public class Unread {',
          '    Decimal least;',
          '    void m(String f, String rel, String obj, Boolean b) {',
          "        List<SObject> a = Database.query('SELECT Amount__c, (SELECT Status__c FROM Lines__r) FROM ' + f);",
          "        List<SObject> c = Database.query('SELECT Id, (SELECT Id FROM Account) FROM Invoice__c WHERE');",
          "        List<SObject> d = Database.query('SELECT Id FROM');",
          "        List<SObject> e = Database.query('SELECT Id FROM ' + f + ' WHERE');",
          "        List<SObject> g = Database.query('SELECT Id FROM Nothing__c WHERE');",
          "        String tail = b ? ' FROM Invoice__c' : ' FROM';",
          "        List<SObject> h = Database.query('SELECT ' + f + tail);",
          "        String w = b ? ' WHERE Amount__c > 0' : ' WHERE';",
          "        List<SObject> i = Database.query('SELECT Id FROM Invoice__c' + w);",
          "        List<SObject> j = Database.query('SELECT TYPEOF ' + rel + ' WHEN Account THEN Name END FROM Invoice__c');",
          "        List<SObject> k = Database.query('SELECT Account__r.' + f + ' FROM Invoice__c');",
          "        List<List<SObject>> l = Search.query('FIND \\'x\\' RETURNING ' + obj + '(Name)');",
          "        List<List<SObject>> n = Search.query('FIND :f RETURNING Invoice__c(Id WHERE Amount__c > :least)');",
          "        Object o = ((SObject) null).get('Id');",
          "        List<SObject> p = Database.query('SELECT TYPEOF What WHEN Account THEN Name END FROM ' + obj);",
          "        List<SObject> q = Database.query('SELECT Id, (SELECT ' + f + ', Name FROM Things__r) FROM Invoice__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(said(analysis, TEXT)).toEqual([
      // The object after the `FROM` outside brackets of a text that is no query.
      '5:84 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      // A text that is no query, where another text of the same value is one with the same part that is not known.
      '9:34 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '10:54 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      // The higher tier of two texts.
      '11:32 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '12:58 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // A part that is not known in a TYPEOF, and after a relationship, names a field of the object.
      '13:61 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '13:101 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '14:50 reads CustomField:invoice__c.account__c [Account__r] text probable resolved',
      '14:65 reads CustomObject:account [Account] text possible external',
      '14:76 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      // What a search of a text binds is read as code.
      '16:65 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
      '16:85 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '16:98 reads ApexClass:unread#var:least [least] text probable resolved',
      '19:99 reads CustomObject:invoice__c [Invoice__c] text probable resolved',
    ]);
    expect(warned(analysis.issues)).toEqual([
      // What a query of an object that is not known names, also in a subquery and a TYPEOF.
      'PATH_NOT_FOLLOWED 4:103 {"notFollowed":["Amount__c","Lines__r","Status__c"],"endsAt":"object","origin":"parser:apex","via":"text"}',
      // A text the code shows that is no query, also one of a known object, and one that is known in part.
      'PATH_NOT_FOLLOWED 5:43 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 6:43 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 7:62 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 8:43 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 15:72 {"notFollowed":["Name"],"endsAt":"object","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 18:98 {"notFollowed":["What","Name"],"endsAt":"object","origin":"parser:apex","via":"text"}',
      // A subquery through a child relationship nothing defines keeps its names, and not what fills a part of it.
      'PATH_NOT_FOLLOWED 19:83 {"relationship":"Things__r","notFollowed":["Name"],"origin":"parser:apex","via":"text"}',
    ]);
    const message = (line: number): string | undefined =>
      analysis.issues.find((one) => one.details?.['line'] === line)?.message;
    expect(message(6)).toContain('the text of the query could not be read as a query');
    expect(message(7)).toContain('the text of the query is known only in part here');
    expect(message(11)).toBeUndefined();
  });

  it('widens a warning that meets another at one place, as the parts of a text a method gives back', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Builder',
        code(
          'public class Builder {',
          '    static String fieldName;',
          "    static String build() { return 'SELECT ' + fieldName + ' FROM ' + Builder.class.getName(); }",
          '    void m() {',
          '        List<SObject> rows = Database.query(build());',
          '    }',
          '}',
        ),
      );
    });
    // The field and the object stand both at the call: what the query reads can be anything.
    expect(warned(analysis.issues)).toEqual([
      'PATH_NOT_FOLLOWED 5:45 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
    ]);
  });

  it('takes back nothing of the member it reads where a method it works a text out of uses a child relationship', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'GuessA',
        code(
          'public class GuessA {',
          '    void m(Invoice__c inv) {',
          '        Object xxxxxxx = inv.Thing__r.Name; Object y = inv.get(GuessB.f(inv));',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'GuessB',
        code(
          'public class GuessB {',
          '    public static String f(Invoice__c inv) {',
          "        for (SObject x : inv.Thing__r) { } return 'Amount__c';",
          '    }',
          '}',
        ),
      );
    });
    expect(warned(analysis.issues)).toEqual([
      'RELATIONSHIP_GUESSED 3:30 {"relationship":"Thing__r","object":"Invoice__c","field":"Thing__c"}',
      'PATH_NOT_FOLLOWED 3:30 {"relationship":"Thing__r","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex"}',
      'PATH_NOT_FOLLOWED 3:30 {"relationship":"Thing__r","notFollowed":[],"origin":"parser:apex"}',
    ]);
    // The guess stays with the member that made it, and the warning about the list with the method that has it.
    const of = (code: string, notFollowed: number): unknown =>
      analysis.issues.find(
        (one) =>
          one.code === code &&
          (code !== 'PATH_NOT_FOLLOWED' ||
            (Array.isArray(one.details?.['notFollowed']) && one.details['notFollowed'].length === notFollowed)),
      )?.details?.['path'];
    expect(of('RELATIONSHIP_GUESSED', 0)).toMatch(/GuessA\.cls$/);
    expect(of('PATH_NOT_FOLLOWED', 0)).toMatch(/GuessB\.cls$/);
  });

  /** What each member names in a text, and what each warns about: `member line:column ...` (decision record 0091). */
  const byMember = (analysis: SourceAnalysis): string[] => [
    ...analysis.components
      .filter((one) => isApex(one.key))
      .flatMap((one) =>
        one.references
          .filter((reference) => viaOf(reference) === 'text')
          .map(
            (reference) =>
              `${one.key.replace(/^ApexClass:/, '')} ${String(reference.location?.line)}:${String(reference.location?.column)} ${reference.kind} ${String(reference.to)} ${reference.confidence}`,
          ),
      ),
    ...analysis.issues.map((one) => {
      const { line, column, notFollowed } = one.details ?? {};
      return `${String(one.componentKey).replace(/^ApexClass:/, '')} ${one.code} ${JSON.stringify(line)}:${JSON.stringify(column)} ${JSON.stringify(notFollowed)}`;
    }),
  ];

  it('reads at each call what a method does with a text it is given, and reports it where the call gives the text', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Reader',
        code(
          'public class Reader {',
          '    public static Object read(Invoice__c inv, String field) {',
          '        return inv.get(field);',
          '    }',
          '    public static Object any(SObject record, String field) {',
          '        return record.get(field);',
          '    }',
          '    public static List<SObject> rows(String fields) {',
          "        return Database.query('SELECT ' + fields + ' FROM Invoice__c');",
          '    }',
          '    public static List<SObject> of(String objectName) {',
          "        return Database.query('SELECT Amount__c FROM ' + objectName);",
          '    }',
          '    public static Object twice(Invoice__c inv, String field) {',
          '        return read(inv, field);',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Caller',
        code(
          'public class Caller {',
          '    void m(Invoice__c inv, String unknown) {',
          "        Reader.read(inv, 'Amount__c');",
          "        Reader.any(inv, 'Status__c');",
          "        Reader.rows('Amount__c, Status__c');",
          "        Reader.of('Invoice__c');",
          "        Reader.twice(inv, 'Status__c');",
          '        Reader.read(inv, unknown);',
          '        Reader.read(inv, null);',
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // The names a call gives are the caller's, where their characters stand.
      'caller#method:m(invoice__c,string) 3:27 reads CustomField:invoice__c.amount__c probable',
      // The call gives the record too, and a method that takes any (decision record 0257).
      'caller#method:m(invoice__c,string) 4:26 reads CustomField:invoice__c.status__c probable',
      'caller#method:m(invoice__c,string) 5:22 reads CustomField:invoice__c.amount__c probable',
      'caller#method:m(invoice__c,string) 5:33 reads CustomField:invoice__c.status__c probable',
      // Of an object the call names, what the method writes is the caller's too, and stands at the call.
      'caller#method:m(invoice__c,string) 6:16 reads CustomField:invoice__c.amount__c probable',
      'caller#method:m(invoice__c,string) 6:20 reads CustomObject:invoice__c probable',
      // Also through a method that hands the text on.
      'caller#method:m(invoice__c,string) 7:28 reads CustomField:invoice__c.status__c probable',
      // A text the caller does not know is a part not known where it enters: of the object of the record.
      'caller#method:m(invoice__c,string) 8:26 reads CustomObject:invoice__c possible',
      // A method keeps the names it writes itself, and says nothing of a text every call gives it.
      'reader#method:rows(string) 9:59 reads CustomObject:invoice__c probable',
    ]);
  });

  it('reads a text a method makes in a branch of a condition on a parameter only where a call takes the branch', () => {
    // Decision record 0170.
    const analysis = analysed((source) => {
      source.apexClass(
        'Sifter',
        code(
          'public class Sifter {',
          "    private static final String THE_INVOICE = 'Invoice__c';",
          '    public static String fieldFor(String whichObject) {',
          "        if (whichObject == 'Invoice__c') {",
          "            return 'Account__c';",
          "        } else if (whichObject.equalsIgnoreCase('account')) {",
          "            return 'Name';",
          '        }',
          "        return 'Status__c';",
          '    }',
          '    public static String whereFor(String whichObject) {',
          "        String f = whichObject != THE_INVOICE ? 'Name' : 'Status__c';",
          "        return ' WHERE ' + f + ' != null';",
          '    }',
          '    public static List<SObject> rowsFor(String whichObject) {',
          '        String f;',
          '        switch on whichObject {',
          "            when 'Invoice__c' { f = 'Amount__c'; }",
          "            when else { f = 'Name'; }",
          '        }',
          "        return Database.query('SELECT ' + f + ' FROM ' + whichObject);",
          '    }',
          '    public static List<SObject> passedOn(String whichObject) {',
          "        return Database.query('SELECT ' + fieldFor(whichObject) + ' FROM ' + whichObject);",
          '    }',
          '    public static String trimmedFirst(String whichObject) {',
          '        whichObject = whichObject.trim();',
          "        return whichObject == 'Invoice__c' ? 'Amount__c' : 'Name';",
          '    }',
          '    public static List<SObject> guardedRows(String whichObject) {',
          "        if (!whichObject.equals('Invoice__c') && whichObject != 'Account') {",
          '            return null;',
          '        }',
          "        String f = whichObject == 'Account' || whichObject == 'Contact' ? 'Name' : 'Status__c';",
          "        return Database.query('SELECT ' + f + ' FROM ' + whichObject);",
          '    }',
          '    public static List<SObject> paired(String mode) {',
          "        String o = mode == 'tally' ? 'Invoice__c' : 'Account';",
          "        String f = mode == 'tally' ? 'Amount__c' : 'Name';",
          "        return Database.query('SELECT ' + f + ' FROM ' + o);",
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Caller',
        code(
          'public class Caller {',
          '    void m(String whatever) {',
          "        Database.query('SELECT ' + Sifter.fieldFor('Invoice__c') + ' FROM Invoice__c');",
          "        Database.query('SELECT ' + Sifter.fieldFor('ACCOUNT') + ' FROM Account');",
          "        Database.query('SELECT Id FROM Invoice__c' + Sifter.whereFor('invoice__c'));",
          "        Sifter.rowsFor('Invoice__c');",
          "        Sifter.rowsFor('Account');",
          "        Sifter.passedOn('Account');",
          "        Database.query('SELECT ' + Sifter.trimmedFirst('Invoice__c') + ' FROM Invoice__c');",
          "        Database.query('SELECT ' + Sifter.fieldFor(whatever) + ' FROM Invoice__c');",
          "        Sifter.guardedRows('Invoice__c');",
          "        Sifter.guardedRows('account');",
          "        Sifter.guardedRows('ACCOUNT');",
          "        Sifter.guardedRows('Contact');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // The field of the branch the object takes, of `==` in any case, of `equalsIgnoreCase` and of a constant.
      'caller#method:m(string) 3:43 reads CustomField:invoice__c.account__c probable',
      'caller#method:m(string) 3:75 reads CustomObject:invoice__c probable',
      'caller#method:m(string) 4:43 reads CustomField:account.name probable',
      'caller#method:m(string) 4:72 reads CustomObject:account probable',
      'caller#method:m(string) 5:40 reads CustomObject:invoice__c probable',
      'caller#method:m(string) 5:61 reads CustomField:invoice__c.status__c probable',
      // Of a `switch`, and of a query the method runs, which each call reads again.
      'caller#method:m(string) 6:16 reads CustomField:invoice__c.amount__c probable',
      'caller#method:m(string) 6:25 reads CustomObject:invoice__c probable',
      'caller#method:m(string) 7:16 reads CustomField:account.name probable',
      'caller#method:m(string) 7:25 reads CustomObject:account probable',
      // Through a method that hands the parameter on to the method that picks the field.
      'caller#method:m(string) 8:16 reads CustomField:account.name probable',
      'caller#method:m(string) 8:26 reads CustomObject:account probable',
      // A parameter the method assigns says nothing, and nor does a text the call does not know.
      'caller#method:m(string) 9:43 reads CustomField:invoice__c.amount__c probable',
      'caller#method:m(string) 9:43 reads CustomField:invoice__c.name probable',
      'caller#method:m(string) 9:79 reads CustomObject:invoice__c probable',
      'caller#method:m(string) 10:43 reads CustomField:invoice__c.account__c probable',
      'caller#method:m(string) 10:43 reads CustomField:invoice__c.name probable',
      'caller#method:m(string) 10:43 reads CustomField:invoice__c.status__c probable',
      'caller#method:m(string) 10:71 reads CustomObject:invoice__c probable',
      // `!`, `&&` and `||`, and what runs after a branch that returns: the contact never reaches the query.
      'caller#method:m(string) 11:16 reads CustomField:invoice__c.status__c probable',
      'caller#method:m(string) 11:29 reads CustomObject:invoice__c probable',
      'caller#method:m(string) 12:16 reads CustomField:account.name probable',
      'caller#method:m(string) 12:29 reads CustomObject:account probable',
      'caller#method:m(string) 13:16 reads CustomField:account.name probable',
      'caller#method:m(string) 13:29 reads CustomObject:account probable',
      // Two values of one branch go together in the method itself too, whatever its calls give.
      'sifter#method:paired(string) 38:39 reads CustomObject:invoice__c probable',
      'sifter#method:paired(string) 38:54 reads CustomObject:account probable',
      'sifter#method:paired(string) 39:39 reads CustomField:invoice__c.amount__c probable',
      'sifter#method:paired(string) 39:53 reads CustomField:account.name probable',
    ]);
  });

  it('keeps a way of a method where the code can take it, though the texts that are followed do not show it', () => {
    // Decision record 0170: a `catch`, a parameter a method of a text changed, a variable that can be `null` or that
    // a loop builds, and a comparison with a variable.
    const analysis = analysed((source) => {
      source.apexClass(
        'Kettle',
        code(
          'public class Kettle {',
          '    public static String afterTry(String whichObject, String mode) {',
          '        try {',
          '            Integer i = 1;',
          '        } catch (Exception e) {',
          "            if (mode == 'strict') {",
          '                throw e;',
          '            }',
          '        }',
          "        return 'Status__c';",
          '    }',
          '    public static String inCatch(String whichObject) {',
          '        try {',
          "            if (whichObject == 'Invoice__c') {",
          '                throw new DmlException();',
          '            }',
          "            return 'Amount__c';",
          '        } catch (Exception e) {',
          "            return 'Name';",
          '        }',
          '    }',
          '    public static String plainPick(String whichObject) {',
          "        if (whichObject.equals('invoice__c')) {",
          "            return 'Amount__c';",
          '        }',
          "        return 'Name';",
          '    }',
          '    public static List<SObject> lowered(String whichObject) {',
          "        return Database.query('SELECT ' + plainPick(whichObject.toLowerCase()) + ' FROM ' + whichObject);",
          '    }',
          '    public static List<SObject> byLocal(String whichObject, Boolean looped) {',
          '        String t;',
          '        if (looped) {',
          "            t = 'Invoice__c';",
          '        }',
          "        String f = whichObject == t ? 'Amount__c' : 'Name';",
          "        return Database.query('SELECT ' + f + ' FROM ' + whichObject);",
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Skewer',
        code(
          'public class Skewer {',
          '    void m(Boolean looped) {',
          "        Database.query('SELECT ' + Kettle.afterTry('Invoice__c', 'strict') + ' FROM Invoice__c');",
          "        Database.query('SELECT ' + Kettle.inCatch('Invoice__c') + ' FROM Invoice__c');",
          "        Kettle.lowered('Invoice__c');",
          '        String o;',
          '        if (looped) {',
          "            o = 'invoice__c';",
          '        }',
          "        Database.query('SELECT ' + Kettle.plainPick(o) + ' FROM Invoice__c');",
          "        String s = 'invoice';",
          '        do {',
          "            s += '__c';",
          '        } while (looped);',
          "        Database.query('SELECT ' + Kettle.plainPick(s) + ' FROM Invoice__c');",
          "        Kettle.byLocal('Invoice__c', looped);",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis).filter((line) => line.startsWith('skewer#'))).toEqual([
      // What follows a `try` whose `catch` goes on only for one mode runs for every mode.
      'skewer#method:m(boolean) 3:43 reads CustomField:invoice__c.status__c probable',
      'skewer#method:m(boolean) 3:85 reads CustomObject:invoice__c probable',
      // A `catch` runs from any statement of its block, also from the one that throws for the invoice.
      'skewer#method:m(boolean) 4:43 reads CustomField:invoice__c.name probable',
      'skewer#method:m(boolean) 4:74 reads CustomObject:invoice__c probable',
      // `toLowerCase()` changed the parameter, which `equals` compares: both ways stay.
      'skewer#method:m(boolean) 5:16 reads CustomField:invoice__c.amount__c probable',
      'skewer#method:m(boolean) 5:16 reads CustomField:invoice__c.name probable',
      'skewer#method:m(boolean) 5:25 reads CustomObject:invoice__c probable',
      // A variable that can be `null`, and one that a loop builds, rule no way out.
      'skewer#method:m(boolean) 10:43 reads CustomField:invoice__c.amount__c probable',
      'skewer#method:m(boolean) 10:43 reads CustomField:invoice__c.name probable',
      'skewer#method:m(boolean) 10:65 reads CustomObject:invoice__c probable',
      'skewer#method:m(boolean) 15:43 reads CustomField:invoice__c.amount__c probable',
      'skewer#method:m(boolean) 15:43 reads CustomField:invoice__c.name probable',
      'skewer#method:m(boolean) 15:65 reads CustomObject:invoice__c probable',
      // A comparison with a variable, which can be `null`, says nothing.
      'skewer#method:m(boolean) 16:16 reads CustomField:invoice__c.amount__c probable',
      'skewer#method:m(boolean) 16:16 reads CustomField:invoice__c.name probable',
      'skewer#method:m(boolean) 16:25 reads CustomObject:invoice__c probable',
    ]);
  });

  it('rules out a way of a flag only by what Apex does with `null`, and by nothing but the flag itself', () => {
    // Decision record 0173.
    const analysis = analysed((source) => {
      source.apexClass(
        'Loose',
        code(
          'public class Loose {',
          '    public static String ifFlag(Boolean b) {',
          "        if (b) return 'Name';",
          "        return 'Amount__c';",
          '    }',
          '    public static String notFalse(Boolean b) {',
          "        if (b != false) return 'Amount__c';",
          "        return 'Name';",
          '    }',
          '    public static String yesOnly(Boolean b) {',
          "        if (b == true) return 'Name';",
          "        return 'Amount__c';",
          '    }',
          '    public static String byEquals(Boolean b) {',
          "        if ('true'.equals(b)) return 'Name';",
          "        return 'Amount__c';",
          '    }',
          '    public static String byVariable(Boolean b, Boolean c) {',
          "        if (b == c) return 'Name';",
          "        return 'Amount__c';",
          '    }',
          '    public static String andAssigned(Boolean b) {',
          '        b &= true;',
          "        if (b) return 'Name';",
          "        return 'Amount__c';",
          '    }',
          '    public static Object inGet(Invoice__c inv, String f, Boolean active) {',
          '        return inv.get(f + active);',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'LooseCaller',
        code(
          'public class LooseCaller {',
          '    void m(Invoice__c inv) {',
          "        Database.query('SELECT ' + Loose.ifFlag(null) + ' FROM Invoice__c');",
          "        Database.query('SELECT ' + Loose.notFalse(null) + ' FROM Invoice__c');",
          "        Database.query('SELECT ' + Loose.yesOnly(null) + ' FROM Invoice__c');",
          "        Database.query('SELECT ' + Loose.byEquals(true) + ' FROM Invoice__c');",
          "        Database.query('SELECT ' + Loose.byVariable(true, true) + ' FROM Invoice__c');",
          "        Database.query('SELECT ' + Loose.andAssigned(false) + ' FROM Invoice__c');",
          "        Loose.inGet(inv, 'Amount__', TRUE);",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // The flag stands in no text at a call: the method reports what it does not know of it, once, and the call adds
      // nothing beside it.
      'loose#method:inget(invoice__c,string,boolean) 28:24 reads CustomObject:invoice__c possible',
      // `null` is not `true`: `if (b)` and `b == true` keep only the way where they do not hold, and `b != false` only
      // the way where it holds.
      'loosecaller#method:m(invoice__c) 3:42 reads CustomField:invoice__c.amount__c probable',
      'loosecaller#method:m(invoice__c) 3:64 reads CustomObject:invoice__c probable',
      'loosecaller#method:m(invoice__c) 4:42 reads CustomField:invoice__c.amount__c probable',
      'loosecaller#method:m(invoice__c) 4:66 reads CustomObject:invoice__c probable',
      'loosecaller#method:m(invoice__c) 5:42 reads CustomField:invoice__c.amount__c probable',
      'loosecaller#method:m(invoice__c) 5:65 reads CustomObject:invoice__c probable',
      // `equals` with a text, a comparison with another parameter and a flag the method assigns with `&=` say nothing:
      // both ways.
      'loosecaller#method:m(invoice__c) 6:42 reads CustomField:invoice__c.amount__c probable',
      'loosecaller#method:m(invoice__c) 6:42 reads CustomField:invoice__c.name probable',
      'loosecaller#method:m(invoice__c) 6:66 reads CustomObject:invoice__c probable',
      'loosecaller#method:m(invoice__c) 7:42 reads CustomField:invoice__c.amount__c probable',
      'loosecaller#method:m(invoice__c) 7:42 reads CustomField:invoice__c.name probable',
      'loosecaller#method:m(invoice__c) 7:74 reads CustomObject:invoice__c probable',
      'loosecaller#method:m(invoice__c) 8:42 reads CustomField:invoice__c.amount__c probable',
      'loosecaller#method:m(invoice__c) 8:42 reads CustomField:invoice__c.name probable',
      'loosecaller#method:m(invoice__c) 8:70 reads CustomObject:invoice__c probable',
    ]);
  });

  it('reads a text a method makes in a branch of a flag only where a call gives the flag that takes the branch', () => {
    // Decision record 0173.
    const analysis = analysed((source) => {
      source.apexClass(
        'Folio',
        code(
          'public class Folio {',
          '    public static final Boolean ENTIRE = true;',
          '    public static String columnsOf(Boolean wholeQuery) {',
          "        String columns = 'Id, Status__c';",
          '        if (wholeQuery) {',
          "            return 'SELECT ' + columns + ' FROM Invoice__c';",
          '        }',
          '        return columns;',
          '    }',
          '    public static String flipped(Boolean asQuery) {',
          "        return !asQuery ? 'Amount__c' : 'SELECT Amount__c FROM Invoice__c';",
          '    }',
          '    public static String viaEquals(Boolean asQuery) {',
          "        if (asQuery == false) return 'Name';",
          "        return 'SELECT Name FROM Account';",
          '    }',
          '    public static String passedOn(Boolean asQuery) {',
          '        return columnsOf(asQuery);',
          '    }',
          '    public static String afterReset(Boolean asQuery) {',
          '        asQuery = !asQuery;',
          "        return asQuery ? 'SELECT Name FROM Account' : 'Name';",
          '    }',
          '    public static List<SObject> sifted(String whichObject, Boolean asQuery) {',
          "        String f = asQuery ? 'Amount__c' : 'Name';",
          "        return Database.query('SELECT ' + f + ' FROM ' + whichObject);",
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Caller',
        code(
          'public class Caller {',
          '    void m(Boolean whatever) {',
          '        Database.query(Folio.columnsOf(true));',
          "        Database.query('SELECT ' + Folio.columnsOf(false) + ' FROM Invoice__c');",
          '        Database.query(Folio.columnsOf(Folio.ENTIRE));',
          "        Database.query('SELECT ' + Folio.flipped(FALSE) + ' FROM Invoice__c');",
          '        Database.query(Folio.viaEquals(true));',
          "        Database.query('SELECT ' + Folio.passedOn(false) + ' FROM Invoice__c');",
          "        Database.query('SELECT ' + Folio.afterReset(false) + ' FROM Account');",
          "        Database.query('SELECT ' + Folio.columnsOf(whatever) + ' FROM Invoice__c');",
          "        Folio.sifted('Invoice__c', true);",
          "        Folio.sifted('Account', false);",
          '        n(false);',
          '    }',
          '    void n(Boolean whole) {',
          "        Database.query('SELECT ' + Folio.columnsOf(whole) + ' FROM Invoice__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // The whole query where the call gives `true`, a literal of any case or a constant of one, and the list of fields
      // where it gives `false`: the list is never read as a query, and the query never as a list.
      'caller#method:m(boolean) 3:30 reads CustomField:invoice__c.status__c probable',
      'caller#method:m(boolean) 3:30 reads CustomObject:invoice__c probable',
      'caller#method:m(boolean) 4:42 reads CustomField:invoice__c.status__c probable',
      'caller#method:m(boolean) 4:68 reads CustomObject:invoice__c probable',
      'caller#method:m(boolean) 5:30 reads CustomField:invoice__c.status__c probable',
      'caller#method:m(boolean) 5:30 reads CustomObject:invoice__c probable',
      // `!` of the flag, and `==` of it and `false`.
      'caller#method:m(boolean) 6:42 reads CustomField:invoice__c.amount__c probable',
      'caller#method:m(boolean) 6:66 reads CustomObject:invoice__c probable',
      'caller#method:m(boolean) 7:30 reads CustomField:account.name probable',
      'caller#method:m(boolean) 7:30 reads CustomObject:account probable',
      // Through a method that hands the flag on to the method that gives the text back.
      'caller#method:m(boolean) 8:42 reads CustomField:invoice__c.status__c probable',
      'caller#method:m(boolean) 8:67 reads CustomObject:invoice__c probable',
      // A flag the method assigns says nothing, and nor does one the call does not know: the whole query of the
      // account and of the invoice is read as a list of fields too, which names an object that is not known.
      'caller#method:m(boolean) 9:42 reads CustomField:account.name probable',
      'caller#method:m(boolean) 9:42 reads CustomObject:account possible',
      'caller#method:m(boolean) 9:69 reads CustomObject:account probable',
      'caller#method:m(boolean) 10:42 reads CustomField:invoice__c.status__c probable',
      'caller#method:m(boolean) 10:42 reads CustomObject:invoice__c possible',
      'caller#method:m(boolean) 10:71 reads CustomObject:invoice__c probable',
      // A query the method runs, which each call reads again with the flag it gives.
      'caller#method:m(boolean) 11:15 reads CustomField:invoice__c.amount__c probable',
      'caller#method:m(boolean) 11:23 reads CustomObject:invoice__c probable',
      'caller#method:m(boolean) 12:15 reads CustomField:account.name probable',
      'caller#method:m(boolean) 12:23 reads CustomObject:account probable',
      // A method that hands a flag it is handed on and puts the text into a query of its own reads both ways, whatever
      // its calls give: the flag is no part of the text, so the calls do not read the query again.
      'caller#method:n(boolean) 16:42 reads CustomField:invoice__c.status__c probable',
      'caller#method:n(boolean) 16:42 reads CustomObject:invoice__c possible',
      'caller#method:n(boolean) 16:68 reads CustomObject:invoice__c probable',
    ]);
  });

  it('keeps the warnings of a method that code outside the snapshot can call, or that no call is known of', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Open',
        code(
          'public class Open {',
          '    @AuraEnabled public static Object lightning(Invoice__c inv, String field) { return inv.get(field); }',
          '    public static Object alone(Invoice__c inv, String field) { return inv.get(field); }',
          '    public Object hidden(Invoice__c inv, String field) { return inv.get(field); }',
          '    public static Object typed(Invoice__c inv, Object field, String o) { return inv.get((String) field); }',
          '}',
        ),
      );
      source.apexClass(
        'Job',
        code(
          'public class Job implements Schedulable {',
          '    public void execute(SchedulableContext context) { }',
          '    public Object run(Invoice__c inv, String field) { return inv.get(field); }',
          '}',
        ),
      );
      source.apexClass(
        'World',
        code(
          'global class World {',
          '    public static Object read(Invoice__c inv, String field) { return inv.get(field); }',
          '}',
        ),
      );
      source.apexClass('Hinged', code('public class Hinged implements Handler {', '}'));
      source.apexClass(
        'OpenCaller',
        code(
          'public class OpenCaller {',
          '    void m(Invoice__c inv, Handler handler) {',
          "        Open.lightning(inv, 'Amount__c');",
          "        new Open().hidden(inv, 'Amount__c');",
          "        handler.hidden(inv, 'Status__c');",
          "        Open.typed(inv, 'Amount__c', null);",
          "        new Job().run(inv, 'Status__c');",
          "        World.read(inv, 'Status__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A method of Lightning, one no call is known of, one that takes the text as an object, one of a class Salesforce
      // runs and one of a global class keep theirs. So does `hidden`, which a call on a value of `Handler` has the name
      // of: a class of the snapshot implements `Handler`, and the comparison by name does not ask which, though `Open`
      // does not and the call can never run its method (decision record 0156).
      'job#method:run(invoice__c,string) 3:70 reads CustomObject:invoice__c possible',
      'open#method:alone(invoice__c,string) 3:79 reads CustomObject:invoice__c possible',
      'open#method:hidden(invoice__c,string) 4:73 reads CustomObject:invoice__c possible',
      'open#method:lightning(invoice__c,string) 2:96 reads CustomObject:invoice__c possible',
      'open#method:typed(invoice__c,object,string) 5:98 reads CustomObject:invoice__c possible',
      // Each call of the snapshot still reports what it gives, but a text given as an object.
      'opencaller#method:m(invoice__c,handler) 3:30 reads CustomField:invoice__c.amount__c probable',
      'opencaller#method:m(invoice__c,handler) 4:33 reads CustomField:invoice__c.amount__c probable',
      'opencaller#method:m(invoice__c,handler) 7:29 reads CustomField:invoice__c.status__c probable',
      'opencaller#method:m(invoice__c,handler) 8:26 reads CustomField:invoice__c.status__c probable',
      'world#method:read(invoice__c,string) 2:78 reads CustomObject:invoice__c possible',
    ]);
  });

  it('lets a call on a value reach no static method, and a call from another class no private one (decision record 0156)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Shut',
        code(
          'public class Shut {',
          '    public static Object once(Invoice__c inv, String field) { return inv.get(field); }',
          '    Object twice(Invoice__c inv, String field) { return inv.get(field); }',
          '    public Object setHeader(Invoice__c inv, String field) { return inv.get(field); }',
          '    Object inside(Invoice__c inv, String field) { return inv.get(field); }',
          '    public static Object named(Invoice__c inv, String field) { return inv.get(field); }',
          '    void m(Invoice__c inv) {',
          "        once(inv, 'Amount__c');",
          "        twice(inv, 'Amount__c');",
          "        new Shut().setHeader(inv, 'Amount__c');",
          "        inside(inv, 'Amount__c');",
          "        named(inv, 'Amount__c');",
          '    }',
          '    class Latch {',
          "        void m(Invoice__c inv, Hatch.Lid.Ajar value) { value.inside(inv, 'Status__c'); }",
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'ShutCaller',
        code(
          'public class ShutCaller {',
          '    void m(Invoice__c inv, Hatch.Lid.Ajar value, HttpRequest request) {',
          "        value.once(inv, 'Status__c');",
          "        value.twice(inv, 'Status__c');",
          "        request.setHeader('Latch', 'Sealed');",
          "        value.inside(inv, 'Status__c');",
          "        Hatch.named(inv, 'Status__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A call on a value of no known class reaches neither the static method nor, from another class, the private
      // one, and no class of the snapshot extends `HttpRequest`: their calls read what they do with the text. A call
      // on such a value inside the class still reaches the private method, and a call of a class not known here any
      // method of its name, so those two keep theirs.
      'shut#method:inside(invoice__c,string) 5:66 reads CustomObject:invoice__c possible',
      'shut#method:m(invoice__c) 8:20 reads CustomField:invoice__c.amount__c probable',
      'shut#method:m(invoice__c) 9:21 reads CustomField:invoice__c.amount__c probable',
      'shut#method:m(invoice__c) 10:36 reads CustomField:invoice__c.amount__c probable',
      'shut#method:m(invoice__c) 11:22 reads CustomField:invoice__c.amount__c probable',
      'shut#method:m(invoice__c) 12:21 reads CustomField:invoice__c.amount__c probable',
      'shut#method:named(invoice__c,string) 6:79 reads CustomObject:invoice__c possible',
    ]);
  });

  it('lets a test reach a private method that is @TestVisible from another class (decision record 0156)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Tinder',
        code(
          'public class Tinder {',
          '    @TestVisible private Object glow(Invoice__c inv, String field) { return inv.get(field); }',
          '    private Object shade(Invoice__c inv, String field) { return inv.get(field); }',
          '    void m(Invoice__c inv) {',
          "        glow(inv, 'Amount__c');",
          "        shade(inv, 'Amount__c');",
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'TinderTest',
        code(
          '@IsTest',
          'private class TinderTest {',
          '    @IsTest static void m() {',
          '        Hatch.Lid.Ajar value = null;',
          "        value.glow(new Invoice__c(), 'Status__c');",
          "        value.shade(new Invoice__c(), 'Status__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A test can call the method that is @TestVisible from its own class, so the call on a value of no known class
      // can reach it, and it keeps its warning. The other private method it cannot reach.
      'tinder#method:glow(invoice__c,string) 2:85 reads CustomObject:invoice__c possible',
      'tinder#method:m(invoice__c) 5:20 reads CustomField:invoice__c.amount__c probable',
      'tinder#method:m(invoice__c) 6:21 reads CustomField:invoice__c.amount__c probable',
    ]);
  });

  it('counts a type the resolver does not find as a class of the snapshot of its name or of a type one implements (decision record 0156)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Sconce',
        code(
          'public virtual class Sconce {',
          '    public class Wick {',
          '        public Object glow(Invoice__c inv, String field) { return inv.get(field); }',
          '    }',
          '    void m(Invoice__c inv) {',
          "        new Wick().glow(inv, 'Amount__c');",
          "        new Spark().shade(inv, 'Amount__c');",
          "        new Spark().taper(inv, 'Amount__c');",
          "        new Spark().beacon(inv, 'Amount__c');",
          "        new Spark().lantern(inv, 'Amount__c');",
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Spark',
        code(
          'public class Spark {',
          '    public Object shade(Invoice__c inv, String field) { return inv.get(field); }',
          '    public Object taper(Invoice__c inv, String field) { return inv.get(field); }',
          '    public Object beacon(Invoice__c inv, String field) { return inv.get(field); }',
          '    public Object lantern(Invoice__c inv, String field) { return inv.get(field); }',
          '}',
        ),
      );
      source.apexClass(
        'Keeper',
        code(
          'public class Keeper implements System.Comparable {',
          '    public Integer compareTo(Object other) { return 0; }',
          '}',
        ),
      );
      source.apexClass(
        'Tender',
        code(
          'public class Tender implements Queueable {',
          '    public void execute(QueueableContext context) { }',
          '}',
        ),
      );
      source.apexClass(
        'Glimmer',
        code(
          'public class Glimmer extends Sconce {',
          '    void m(Invoice__c inv, Wick wick, Lamp.Spark spark, Comparable one, System.Queueable two, System.Callable three) {',
          "        wick.glow(inv, 'Status__c');",
          "        spark.shade(inv, 'Status__c');",
          "        one.taper(inv, 'Status__c');",
          "        two.beacon(inv, 'Status__c');",
          "        three.lantern(inv, 'Status__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A value of `Wick`, which names the inner class of the class `Glimmer` extends, and one of `Lamp.Spark`, which
      // names a class of the snapshot behind a prefix, can be of those classes, and a value of `Comparable` and one of
      // `System.Queueable` of a class that implements `System.Comparable` or `Queueable`: the methods keep their
      // warnings. No class of the snapshot implements `System.Callable`, so `lantern` says nothing.
      'sconce#inner:wick/method:glow(invoice__c,string) 3:75 reads CustomObject:invoice__c possible',
      'sconce#method:m(invoice__c) 6:31 reads CustomField:invoice__c.amount__c probable',
      'sconce#method:m(invoice__c) 7:33 reads CustomField:invoice__c.amount__c probable',
      'sconce#method:m(invoice__c) 8:33 reads CustomField:invoice__c.amount__c probable',
      'sconce#method:m(invoice__c) 9:34 reads CustomField:invoice__c.amount__c probable',
      'sconce#method:m(invoice__c) 10:35 reads CustomField:invoice__c.amount__c probable',
      'spark#method:beacon(invoice__c,string) 4:73 reads CustomObject:invoice__c possible',
      'spark#method:shade(invoice__c,string) 2:72 reads CustomObject:invoice__c possible',
      'spark#method:taper(invoice__c,string) 3:72 reads CustomObject:invoice__c possible',
    ]);
  });

  it('reads what a constructor, an override and a method that calls itself do with a text, and a class a text names', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Base',
        code(
          'public virtual class Base {',
          '    public Base(Invoice__c inv, String field) { inv.put(field, 1); }',
          '    public virtual Object read(Invoice__c inv, String field) { return null; }',
          '}',
        ),
      );
      source.apexClass(
        'Child',
        code(
          'public class Child extends Base {',
          "    public Child() { super(null, 'Status__c'); }",
          '    public override Object read(Invoice__c inv, String field) { return inv.get(field); }',
          '}',
        ),
      );
      source.apexClass(
        'Again',
        code(
          'public class Again {',
          '    static Object walk(Invoice__c inv, String field, Integer depth) {',
          "        if (depth > 0) return walk(inv, 'Amount__c', depth - 1);",
          '        return inv.get(field);',
          '    }',
          '    public static Object make(String name) { return Type.forName(name).newInstance(); }',
          '}',
        ),
      );
      source.apexClass(
        'Uses',
        code(
          'public class Uses {',
          '    void m(Invoice__c inv, Base base) {',
          "        new Base(inv, 'Amount__c');",
          "        base.read(inv, 'Status__c');",
          "        Again.make('Child');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A method that calls itself reports what it gives itself, and keeps its own warning: no other call is known.
      'again#method:walk(invoice__c,string,integer) 3:42 reads CustomField:invoice__c.amount__c probable',
      'again#method:walk(invoice__c,string,integer) 4:24 reads CustomObject:invoice__c possible',
      // A constructor that calls the one of the class it extends.
      'child#ctor:() 2:35 writes CustomField:invoice__c.status__c probable',
      'uses#method:m(invoice__c,base) 3:24 writes CustomField:invoice__c.amount__c probable',
      // The override that the value can run reads the text too.
      'uses#method:m(invoice__c,base) 4:25 reads CustomField:invoice__c.status__c probable',
      'uses#method:m(invoice__c,base) 5:21 uses-type ApexClass:child probable',
    ]);
  });

  it('reads again what a relationship, a token, an object, a search and a query of a text are given', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Sinks',
        code(
          'public class Sinks {',
          '    public static Object rel(Invoice__c inv, String name) { return inv.getSObject(name); }',
          '    public static Object token(String name) { return Schema.SObjectType.Invoice__c.fields.getMap().get(name); }',
          '    public static Object type(String name) { return Schema.getGlobalDescribe().get(name); }',
          "    public static Object found(String obj) { return Search.query('FIND {x} RETURNING ' + obj + '(Amount__c)'); }",
          "    public static Object what(String field) { return Database.query('SELECT What.' + field + ' FROM Task'); }",
          '    public static Object items(String name) { return Schema.describeSObjects(new List<String>{ name }); }',
          '}',
        ),
      );
      source.apexClass(
        'SinkCaller',
        code(
          'public class SinkCaller {',
          '    void m(Invoice__c inv) {',
          "        Sinks.rel(inv, 'Account__r');",
          "        Sinks.token('Status__c');",
          "        Sinks.type('Invoice__c');",
          "        Sinks.found('Invoice__c');",
          "        Sinks.what('Name');",
          "        Sinks.items('Invoice__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      'sinkcaller#method:m(invoice__c) 3:25 reads CustomField:invoice__c.account__c probable',
      'sinkcaller#method:m(invoice__c) 4:22 references CustomField:invoice__c.status__c probable',
      'sinkcaller#method:m(invoice__c) 5:21 references CustomObject:invoice__c probable',
      // The object of the search is the caller's, so the field the method names after it is too, at the call.
      'sinkcaller#method:m(invoice__c) 6:15 reads CustomField:invoice__c.amount__c probable',
      'sinkcaller#method:m(invoice__c) 6:22 reads CustomObject:invoice__c probable',
      'sinkcaller#method:m(invoice__c) 8:22 references CustomObject:invoice__c probable',
      'sinks#method:what(string) 6:77 reads CustomField:task.whatid probable',
      'sinks#method:what(string) 6:101 reads CustomObject:task probable',
      // A name the caller gives after a relationship of the method that leads to no known object.
      'sinkcaller#method:m(invoice__c) PATH_NOT_FOLLOWED 7:15 ["Name"]',
    ]);
  });

  it('names an object once in a warning, also where the code looks for it in small letters too', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Describer',
        code(
          'public class Describer {',
          '    private static Map<String, Schema.SObjectType> gd = Schema.getGlobalDescribe();',
          '    public static Object either(String name) {',
          '        Object found = gd.get(name);',
          '        return found == null ? gd.get(name.toLowerCase()) : found;',
          '    }',
          "    static void go() { either('Invoice__c'); }",
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual(['describer#method:go() PATH_NOT_FOLLOWED 7:32 ["Invoice__c"]']);
  });

  it('warns where a text names an object of the map of every object that a class keeps', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Describer',
        code(
          'public class Describer {',
          '    private static Map<String, Schema.SObjectType> gd;',
          '    private Map<String, Schema.SObjectType> mine = Schema.getGlobalDescribe();',
          '    private static Map<String, Schema.SObjectType> other = new Map<String, Schema.SObjectType>();',
          '    private static final Map<String, Schema.SObjectType> ALL = Schema.getGlobalDescribe();',
          '    static void fill(String objectName) {',
          '        if (gd == null) gd = Schema.getGlobalDescribe();',
          '        if (gd.containsKey(objectName)) Schema.SObjectType t = gd.get(objectName);',
          '    }',
          '    public static String label(String objectName) {',
          '        objectName = objectName.toLowerCase();',
          '        fill(objectName);',
          '        return objectName;',
          '    }',
          "    public Object direct() { return this.mine.get('Invoice__c'); }",
          '    public static Object notKept(String name) { return other.get(name); }',
          "    public static Object constant() { return ALL.get('Invoice__c'); }",
          '    public static Object local() {',
          '        Map<String, Schema.SObjectType> m = Schema.getGlobalDescribe();',
          "        return m.get('Invoice__c');",
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'DescriberCaller',
        code(
          'public class DescriberCaller {',
          '    void m(String any) {',
          "        Describer.label('Invoice__c');",
          "        Describer.label('Invoice' + '__c');",
          '        Describer.label(any);',
          "        Describer.notKept('Invoice__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A variable that a constant holds, and a local, are the map itself: the text names the object.
      'describer#method:constant() 17:55 references CustomObject:invoice__c probable',
      'describer#method:local() 20:23 references CustomObject:invoice__c probable',
      // A variable that the class fills with it, in its value or in a method, keeps it: the object is not followed.
      'describer#method:direct() PATH_NOT_FOLLOWED 15:52 ["Invoice__c"]',
      // The calls report what they hand the method, where their characters stand, and the method nothing.
      // The method that is handed the name puts it in lower case.
      'describercaller#method:m(string) PATH_NOT_FOLLOWED 3:26 ["invoice__c"]',
      'describercaller#method:m(string) PATH_NOT_FOLLOWED 4:26 ["invoice__c"]',
      // A text that is not known is not known here either.
      'describercaller#method:m(string) PATH_NOT_FOLLOWED 5:25 []',
    ]);
    const [first] = analysis.issues.filter((one) => one.componentKey === 'ApexClass:describercaller#method:m(string)');
    expect(first?.message).toBe(
      'classes/DescriberCaller.cls, line 3: the object "invoice__c" is taken from the map of every object that the class keeps in "Describer.gd", so it was not followed.',
    );
    // A text that is not known names no object.
    expect(
      analysis.issues.find((one) => one.componentKey === first?.componentKey && one.details?.['line'] === 5)?.message,
    ).toBe(
      'classes/DescriberCaller.cls, line 5: an object that a text names is taken from the map of every object that the class keeps in "Describer.gd", so it was not followed.',
    );
    expect(first?.details).toEqual({
      path: 'classes/DescriberCaller.cls',
      line: 3,
      column: 26,
      notFollowed: ['invoice__c'],
      endsAt: 'object',
      keptIn: 'ApexClass:describer#var:gd',
      origin: 'parser:apex',
      via: 'text',
    });
  });

  it('knows where code fills a variable with the map of every object, and names every object of one place', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Keeper',
        code(
          'public class Keeper {',
          '    private static Map<String, Schema.SObjectType> byCast;',
          '    private static Map<String, Schema.SObjectType> byChoice;',
          '    private static Map<String, Schema.SObjectType> byDefault;',
          '    private static Map<String, Schema.SObjectType> hiddenByParam;',
          '    private static Map<String, Schema.SObjectType> hiddenByLocal;',
          '    private static Map<String, Schema.SObjectType> scoped;',
          '    private Map<String, Schema.SObjectType> byThis;',
          '    public static Map<String, Schema.SObjectType> byOther;',
          '    static void fill(Boolean flag, Map<String, Schema.SObjectType> hiddenByParam) {',
          '        byCast = (Map<String, Schema.SObjectType>) Schema.getGlobalDescribe();',
          '        byChoice = flag ? Schema.getGlobalDescribe() : null;',
          '        byDefault = byDefault ?? Schema.getGlobalDescribe();',
          '        hiddenByParam = Schema.getGlobalDescribe();',
          '        Map<String, Schema.SObjectType> hiddenByLocal;',
          '        hiddenByLocal = Schema.getGlobalDescribe();',
          '        if (flag) {',
          '            Map<String, Schema.SObjectType> scoped;',
          '            scoped = Schema.getGlobalDescribe();',
          '        }',
          '        scoped = Schema.getGlobalDescribe();',
          '    }',
          '    void setThis(Map<String, Schema.SObjectType> byThis) { this.byThis = Schema.getGlobalDescribe(); }',
          "    static String which(Boolean b) { return b ? 'Invoice__c' : 'Account'; }",
          '    static List<Object> use(Boolean b) {',
          '        return new List<Object>{',
          "            byCast.get('Invoice__c'), byChoice.get('Invoice__c'), byDefault.get('Invoice__c'),",
          "            hiddenByParam.get('Invoice__c'), hiddenByLocal.get('Invoice__c'), scoped.get('Invoice__c'),",
          "            byOther.get('Invoice__c'), byCast.get(which(b))",
          '        };',
          '    }',
          "    Object viaThis() { return byThis.get('Invoice__c'); }",
          '    public class Inner {',
          '        Map<String, Schema.SObjectType> gd;',
          '        Inner() { gd = Schema.getGlobalDescribe(); }',
          "        Object one() { return gd.get('Invoice__c'); }",
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'KeeperFiller',
        code(
          'public class KeeperFiller {',
          '    static void fill() { Keeper.byOther = Schema.getGlobalDescribe(); }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A cast, a choice and `??` fill the variable, and so does `this.byThis` beside a parameter of that name, and
      // `Keeper.byOther` in another class. A parameter or a local of the name hides the variable, a local only in its
      // block. Each object is not followed.
      'keeper#method:use(boolean) PATH_NOT_FOLLOWED 27:25 ["Invoice__c"]',
      'keeper#method:use(boolean) PATH_NOT_FOLLOWED 27:53 ["Invoice__c"]',
      'keeper#method:use(boolean) PATH_NOT_FOLLOWED 27:82 ["Invoice__c"]',
      'keeper#method:use(boolean) PATH_NOT_FOLLOWED 28:91 ["Invoice__c"]',
      'keeper#method:use(boolean) PATH_NOT_FOLLOWED 29:26 ["Invoice__c"]',
      // The two texts a method gives back stand at its call: one warning names both.
      'keeper#method:use(boolean) PATH_NOT_FOLLOWED 29:51 ["Invoice__c","Account"]',
      'keeper#method:viathis() PATH_NOT_FOLLOWED 32:43 ["Invoice__c"]',
      'keeper#inner:inner/method:one() PATH_NOT_FOLLOWED 36:39 ["Invoice__c"]',
    ]);
    const message = (line: number, column: number): string | undefined =>
      analysis.issues.find(
        (one) => one.code === 'PATH_NOT_FOLLOWED' && one.details?.['line'] === line && one.details['column'] === column,
      )?.message;
    expect(message(29, 26)).toBe(
      'classes/Keeper.cls, line 29: the object "Invoice__c" is taken from the map of every object that the class keeps in "Keeper.byOther", so it was not followed.',
    );
    expect(message(29, 51)).toBe(
      'classes/Keeper.cls, line 29: the objects "Invoice__c" and "Account" are taken from the map of every object that the class keeps in "Keeper.byCast", so they were not followed.',
    );
    expect(message(36, 39)).toBe(
      'classes/Keeper.cls, line 36: the object "Invoice__c" is taken from the map of every object that the class keeps in "Keeper.Inner.gd", so it was not followed.',
    );
  });

  it('leaves to a method what it names and warns about itself, and gives the caller what its text makes of it', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Own',
        code(
          'public class Own {',
          "    public static Object pre(Invoice__c inv, String rest) { return inv.get('Status' + rest); }",
          "    public static Object either(Invoice__c inv, String field, Boolean flag) { return inv.get(flag ? 'Amount__c' : field); }",
          '    public static Object of(Task t, String field) { return t.What.get(field); }',
          "    public static Object guessed(String cond) { return Database.query('SELECT What.Name FROM Task WHERE ' + cond); }",
          "    public static Object bound(String obj, String term) { return Database.query('SELECT Id FROM ' + obj + ' WHERE Name = :term'); }",
          "    public static Object rest(String clause) { return Database.query('SELECT Id FROM Invoice__c ' + clause); }",
          '}',
        ),
      );
      source.apexClass(
        'OwnCaller',
        code(
          'public class OwnCaller {',
          '    static String term;',
          '    void m(Invoice__c inv, Task t) {',
          "        Own.pre(inv, '__c');",
          "        Own.either(inv, 'Status__c', false);",
          "        Own.of(t, 'Name');",
          "        Own.guessed('Subject = null');",
          "        Own.bound('Invoice__c', 'x');",
          "        Own.rest('WHERE');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      'own#method:either(invoice__c,string,boolean) 3:102 reads CustomField:invoice__c.amount__c probable',
      'own#method:guessed(string) 5:79 reads CustomField:task.whatid probable',
      'own#method:guessed(string) 5:94 reads CustomObject:task probable',
      'own#method:rest(string) 7:86 reads CustomObject:invoice__c probable',
      // A name that the method starts and the call ends is the caller's, at the call.
      'owncaller#method:m(invoice__c,task) 4:13 reads CustomField:invoice__c.status__c probable',
      // Of the texts a value can be, the caller reports the one it gives.
      'owncaller#method:m(invoice__c,task) 5:26 reads CustomField:invoice__c.status__c probable',
      'owncaller#method:m(invoice__c,task) 7:22 reads CustomField:task.subject probable',
      // Of an object the caller names, the field the method names is the caller's too. What the query binds is code
      // of the method: the caller reads none of it.
      'owncaller#method:m(invoice__c,task) 8:13 reads CustomField:invoice__c.name probable',
      'owncaller#method:m(invoice__c,task) 8:20 reads CustomObject:invoice__c probable',
      // A text the call makes into one that is no query: the object after FROM, with what is not known of it.
      'owncaller#method:m(invoice__c,task) 9:13 reads CustomObject:invoice__c possible',
      // The method keeps its own warning, which the caller does not repeat.
      'own#method:guessed(string) PATH_NOT_FOLLOWED 5:79 ["Name"]',
      // The relationship of the method stands at the call, with the name the caller gives after it.
      'owncaller#method:m(invoice__c,task) PATH_NOT_FOLLOWED 6:13 ["Name"]',
      // The caller knows the whole of the text that is no query.
      'owncaller#method:m(invoice__c,task) PATH_NOT_FOLLOWED 9:13 []',
    ]);
  });

  it('keeps what a method does not know itself, also where a parameter stands at the same place', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Dflt',
        code(
          'public class Dflt {',
          '    public static Object read(Invoice__c inv, String field) {',
          '        if (field == null) field = inv.Status__c;',
          '        return inv.get(field);',
          '    }',
          '    public static Object any(SObject rec, String field) {',
          '        String f = field;',
          "        if (f == null) f = String.valueOf(rec.get('Name'));",
          '        return rec.get(f);',
          '    }',
          '    public static Object suffix(Invoice__c inv, String field) {',
          '        return inv.get(field + inv.Status__c);',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'DfltCaller',
        code(
          'public class DfltCaller {',
          '    void m(Invoice__c inv, SObject rec) {',
          "        Dflt.read(inv, 'Amount__c');",
          "        Dflt.any(rec, 'Amount__c');",
          "        Dflt.suffix(inv, 'Amount');",
          "        DfltMid.pass(inv, 'Amount');",
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'DfltMid',
        code(
          'public class DfltMid {',
          '    public static Object pass(Invoice__c inv, String g) { return Dflt.suffix(inv, g); }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // On one way the method knows nothing of the field, whatever a call gives: it says so itself.
      'dflt#method:read(invoice__c,string) 4:24 reads CustomObject:invoice__c possible',
      // A name that holds a parameter and a part of the method that is not known: the method says it, the call not.
      'dflt#method:suffix(invoice__c,string) 12:24 reads CustomObject:invoice__c possible',
      'dfltcaller#method:m(invoice__c,sobject) 3:25 reads CustomField:invoice__c.amount__c probable',
      'dflt#method:any(sobject,string) PATH_NOT_FOLLOWED 8:52 ["Name"]',
      'dflt#method:any(sobject,string) PATH_NOT_FOLLOWED 9:24 []',
      'dfltcaller#method:m(invoice__c,sobject) PATH_NOT_FOLLOWED 4:24 ["Amount__c"]',
    ]);
  });

  it('reads a method that calls itself, or that methods call each other, without what they do again', () => {
    const write =
      (first: string, second: string) =>
      (source: ApexSource): void => {
        source.apexClass(
          'Rec',
          code(
            'public class Rec {',
            '    public static Object read(Invoice__c inv, String f) {',
            "        if (!f.endsWith('__c')) return read(inv, f + '__c');",
            '        return inv.get(f);',
            '    }',
            '}',
          ),
        );
        source.apexClass(
          'Mut',
          code(
            'public class Mut {',
            '    public static Object a(Invoice__c inv, String f, Boolean again) {',
            '        if (again) return b(inv, f);',
            '        return inv.get(f);',
            '    }',
            '    public static Object b(Invoice__c inv, String f) { return a(inv, f, false); }',
            '}',
          ),
        );
        // Which of the two methods is worked out first changes nothing.
        source.apexClass(
          first,
          code(`public class ${first} {`, "    void m(Invoice__c inv) { Mut.a(inv, 'Amount__c', true); }", '}'),
        );
        source.apexClass(
          second,
          code(`public class ${second} {`, "    void m(Invoice__c inv) { Mut.b(inv, 'Status__c'); }", '}'),
        );
        source.apexClass(
          'RecCaller',
          code('public class RecCaller {', "    void m(Invoice__c inv) { Rec.read(inv, 'Amount'); }", '}'),
        );
        // The same group with a condition on a text: the call chooses no way of a method of the group either.
        source.apexClass(
          'Volley',
          code(
            'public class Volley {',
            '    public static Object a(Invoice__c inv, String f, String mode) {',
            "        if (mode == 'again') return b(inv, f);",
            '        return inv.get(f);',
            '    }',
            "    public static Object b(Invoice__c inv, String f) { return a(inv, f, 'once'); }",
            '}',
          ),
        );
        source.apexClass(
          'VolleyCaller',
          code(
            'public class VolleyCaller {',
            "    void m(Invoice__c inv) { Volley.a(inv, 'Status__c', 'again'); }",
            '}',
          ),
        );
        source.apexClass(
          'Tri',
          code(
            'public class Tri {',
            '    public static Object a(Invoice__c inv, String f, Integer n) {',
            '        if (n > 0) return b(inv, f, n);',
            '        return inv.get(f);',
            '    }',
            '    public static Object b(Invoice__c inv, String f, Integer n) { inv.get(f); return c(inv, f, n); }',
            '    public static Object c(Invoice__c inv, String f, Integer n) { return a(inv, f, n - 1); }',
            '}',
          ),
        );
        source.apexClass(
          'TriCaller',
          code('public class TriCaller {', "    void m(Invoice__c inv) { Tri.a(inv, 'Amount__c', 1); }", '}'),
        );
      };
    const one = byMember(analysed(write('ACaller', 'BCaller')));
    const other = byMember(analysed(write('BCaller', 'ACaller')));
    expect(one).toEqual([
      // The call of a, as a reads the text without b. Its flag `true` chooses no way of a, which reads the field
      // through b (decision record 0173).
      'acaller#method:m(invoice__c) 2:42 reads CustomField:invoice__c.amount__c probable',
      // a and b call each other: each says what it does not know, and b hands its text to a, which the call of b
      // does not follow.
      'mut#method:a(invoice__c,string,boolean) 4:24 reads CustomObject:invoice__c possible',
      'mut#method:b(invoice__c,string) 6:70 reads CustomObject:invoice__c possible',
      // A method that calls itself reads again what it does at its own call, and says what it does not know there.
      'rec#method:read(invoice__c,string) 3:50 reads CustomObject:invoice__c possible',
      'rec#method:read(invoice__c,string) 4:24 reads CustomObject:invoice__c possible',
      'reccaller#method:m(invoice__c) 2:45 reads CustomField:invoice__c.amount probable',
      // Three methods in a ring are one group, whichever of them closes it.
      'tri#method:a(invoice__c,string,integer) 3:34 reads CustomObject:invoice__c possible',
      'tri#method:a(invoice__c,string,integer) 4:24 reads CustomObject:invoice__c possible',
      'tri#method:b(invoice__c,string,integer) 6:75 reads CustomObject:invoice__c possible',
      'tri#method:c(invoice__c,string,integer) 7:81 reads CustomObject:invoice__c possible',
      'tricaller#method:m(invoice__c) 2:42 reads CustomField:invoice__c.amount__c probable',
      // A condition on a text of a method of the group: the call that gives 'again' reads the field all the same, as
      // a reads it through b (decision record 0173).
      'volley#method:a(invoice__c,string,string) 4:24 reads CustomObject:invoice__c possible',
      'volley#method:b(invoice__c,string) 6:70 reads CustomObject:invoice__c possible',
      'volleycaller#method:m(invoice__c) 2:45 reads CustomField:invoice__c.status__c probable',
    ]);
    expect(
      other
        .map((line) =>
          line
            .replace(/^acaller/, 'X')
            .replace(/^bcaller/, 'acaller')
            .replace(/^X/, 'bcaller'),
        )
        .sort(),
    ).toEqual([...one].sort());
  });

  it('keeps the warnings of a method that code outside the snapshot can reach in every way the record names', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'More',
        code(
          'public class More {',
          '    @RemoteAction public static Object remote(Invoice__c inv, String field) { return inv.get(field); }',
          '    @HttpPost public static Object posted(Invoice__c inv, String field) { return inv.get(field); }',
          '    @NamespaceAccessible public static Object shared(Invoice__c inv, String field) { return inv.get(field); }',
          '    @InvocableMethod public static Object flow(Invoice__c inv, String field) { return inv.get(field); }',
          '    webservice static Object soap(Invoice__c inv, String field) { return inv.get(field); }',
          '    global static Object everywhere(Invoice__c inv, String field) { return inv.get(field); }',
          '    public void setField(String value) { Invoice__c inv; inv.get(value); }',
          '}',
        ),
      );
      source.apexClass(
        'Outer',
        code(
          'global class Outer {',
          '    public class Inner {',
          '        public Object read(Invoice__c inv, String field) { return inv.get(field); }',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'JobBase',
        code(
          'public virtual class JobBase implements Schedulable {',
          '    public void execute(SchedulableContext c) { }',
          '}',
        ),
      );
      source.apexClass(
        'JobChild',
        code(
          'public class JobChild extends JobBase {',
          '    public Object run(Invoice__c inv, String field) { return inv.get(field); }',
          '    Object hidden(Invoice__c inv, String field) { return inv.get(field); }',
          "    public Object go(Invoice__c inv) { return hidden(inv, 'Status__c'); }",
          '    public static Object stat(Invoice__c inv, String field) { return inv.get(field); }',
          '}',
        ),
      );
      source.apexClass(
        'SvcBase',
        code(
          'public virtual class SvcBase {',
          '    public virtual Object call(String action, Map<String, Object> args) {',
          '        return Schema.getGlobalDescribe().get(action);',
          '    }',
          '}',
        ),
      );
      source.apexClass('Svc', code('public class Svc extends SvcBase implements Callable {', '}'));
      source.apexClass(
        'Plugin',
        code('global interface Plugin {', '    Object run(Invoice__c inv, String field);', '}'),
      );
      source.apexClass(
        'Impl',
        code(
          'public class Impl implements Plugin {',
          '    public Object run(Invoice__c inv, String field) { return inv.get(field); }',
          '}',
        ),
      );
      source.apexClass(
        'MoreCaller',
        code(
          'public class MoreCaller {',
          '    void m(Invoice__c inv, SvcBase base, Plugin plugin) {',
          "        More.remote(inv, 'Amount__c');",
          "        More.posted(inv, 'Amount__c');",
          "        More.shared(inv, 'Amount__c');",
          "        More.flow(inv, 'Amount__c');",
          "        More.soap(inv, 'Amount__c');",
          "        More.everywhere(inv, 'Amount__c');",
          "        new More().setField('Amount__c');",
          "        new Outer.Inner().read(inv, 'Amount__c');",
          "        new JobChild().run(inv, 'Amount__c');",
          "        base.call('Invoice__c', null);",
          "        plugin.run(inv, 'Amount__c');",
          '    }',
          '    void n(Invoice__c inv, SvcBase2 base) {',
          "        JobChild.stat(inv, 'Amount__c');",
          "        base.call('Invoice__c', null);",
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'SvcBase2',
        code(
          'public virtual class SvcBase2 {',
          '    public virtual Object call(String action, Map<String, Object> args) {',
          '        return Schema.getGlobalDescribe().get(action);',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Svc2',
        code(
          'public class Svc2 extends SvcBase2 implements Callable {',
          '    public override Object call(String action, Map<String, Object> args) { return null; }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A method of a class that implements a global interface, of a class that extends one Salesforce runs, a
      // method of each annotation, of `webservice` and `global`, a public setter, a method of an inner class of a
      // global class and a method that a class offers to code outside, which extends its class and implements
      // Callable: each keeps what it says.
      'impl#method:run(invoice__c,string) 2:70 reads CustomObject:invoice__c possible',
      // A private method only its class calls.
      'jobchild#method:go(invoice__c) 4:60 reads CustomField:invoice__c.status__c probable',
      'jobchild#method:run(invoice__c,string) 2:70 reads CustomObject:invoice__c possible',
      'more#method:everywhere(invoice__c,string) 7:84 reads CustomObject:invoice__c possible',
      'more#method:flow(invoice__c,string) 5:95 reads CustomObject:invoice__c possible',
      'more#method:posted(invoice__c,string) 3:90 reads CustomObject:invoice__c possible',
      'more#method:remote(invoice__c,string) 2:94 reads CustomObject:invoice__c possible',
      'more#method:setfield(string) 8:66 reads CustomObject:invoice__c possible',
      'more#method:shared(invoice__c,string) 4:101 reads CustomObject:invoice__c possible',
      'more#method:soap(invoice__c,string) 6:82 reads CustomObject:invoice__c possible',
      // Each call of the snapshot still reports what it gives, also through an interface.
      'morecaller#method:m(invoice__c,svcbase,plugin) 3:27 reads CustomField:invoice__c.amount__c probable',
      'morecaller#method:m(invoice__c,svcbase,plugin) 4:27 reads CustomField:invoice__c.amount__c probable',
      'morecaller#method:m(invoice__c,svcbase,plugin) 5:27 reads CustomField:invoice__c.amount__c probable',
      'morecaller#method:m(invoice__c,svcbase,plugin) 6:25 reads CustomField:invoice__c.amount__c probable',
      'morecaller#method:m(invoice__c,svcbase,plugin) 7:25 reads CustomField:invoice__c.amount__c probable',
      'morecaller#method:m(invoice__c,svcbase,plugin) 8:31 reads CustomField:invoice__c.amount__c probable',
      'morecaller#method:m(invoice__c,svcbase,plugin) 9:30 reads CustomField:invoice__c.amount__c probable',
      'morecaller#method:m(invoice__c,svcbase,plugin) 10:38 reads CustomField:invoice__c.amount__c probable',
      'morecaller#method:m(invoice__c,svcbase,plugin) 11:34 reads CustomField:invoice__c.amount__c probable',
      'morecaller#method:m(invoice__c,svcbase,plugin) 12:20 references CustomObject:invoice__c probable',
      'morecaller#method:m(invoice__c,svcbase,plugin) 13:26 reads CustomField:invoice__c.amount__c probable',
      // A static method of a class that Salesforce runs, and a method that the class which offers it declares again:
      // only the snapshot calls them.
      'morecaller#method:n(invoice__c,svcbase2) 16:29 reads CustomField:invoice__c.amount__c probable',
      'morecaller#method:n(invoice__c,svcbase2) 17:20 references CustomObject:invoice__c probable',
      'outer#inner:inner/method:read(invoice__c,string) 3:75 reads CustomObject:invoice__c possible',
      'svcbase#method:call(string,map<string,object>) PATH_NOT_FOLLOWED 3:47 []',
    ]);
  });

  it('says nothing of a parameter that every call gives, also through this(...), a bind and a call of another number', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Ctor',
        code(
          'public class Ctor {',
          "    public Ctor(Invoice__c inv) { this(inv, 'Amount__c'); }",
          '    public Ctor(Invoice__c inv, String field) { inv.put(field, 1); }',
          '}',
        ),
      );
      source.apexClass(
        'Bound',
        code(
          'public class Bound {',
          '    static Integer depth(Invoice__c inv, String field) { inv.get(field); return 1; }',
          "    void m(Invoice__c inv) { List<Invoice__c> rows = [SELECT Id FROM Invoice__c LIMIT :depth(inv, 'Status__c')]; }",
          '}',
        ),
      );
      source.apexClass(
        'Other',
        code(
          'public class Other {',
          '    public static Object shown(Invoice__c inv, String field) { return inv.get(field); }',
          '    public static Object make(String space, String name) { return Type.forName(space, name).newInstance(); }',
          '    public static Object twice(Invoice__c inv, String field) { inv.get(field); return inv.get(field); }',
          '}',
        ),
      );
      source.apexClass('Child2', code('public class Child2 {', '}'));
      source.apexClass(
        'OtherCaller',
        code(
          'public class OtherCaller {',
          '    void m(Invoice__c inv, Handler handler) {',
          '        new Ctor(inv);',
          "        Other.shown(inv, 'Amount__c');",
          '        handler.shown(inv);',
          "        Other.make('', 'Child2');",
          "        Other.twice(inv, 'Status__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A method called only in a bind of a query, a constructor called only through this(...), a method of which
      // a call of another number of arguments is made on a value of no known class, and a namespace and a class
      // that a call gives: each method says nothing, and the calls say what they give.
      'bound#method:m(invoice__c) 3:100 reads CustomField:invoice__c.status__c probable',
      'ctor#ctor:(invoice__c) 2:46 writes CustomField:invoice__c.amount__c probable',
      'othercaller#method:m(invoice__c,handler) 4:27 reads CustomField:invoice__c.amount__c probable',
      'othercaller#method:m(invoice__c,handler) 6:25 uses-type ApexClass:child2 probable',
      // Two uses of the method that are one at the call.
      'othercaller#method:m(invoice__c,handler) 7:27 reads CustomField:invoice__c.status__c probable',
    ]);
  });

  /**
   * The custom metadata type `Rule__mdt`, with fields of a text, a long text, a number and a relationship to an object,
   * and three records: `Late`, `Open`, and `Blank`, which gives its field of a text no value.
   */
  const rules = (source: ApexSource): void => {
    source.object('Rule__mdt', '<label>Rule</label>');
    source.field('Rule__mdt', 'Field__c', '<type>Text</type>');
    source.field('Rule__mdt', 'Note__c', '<type>LongTextArea</type>');
    source.field('Rule__mdt', 'Label__c', '<type>TextArea</type>');
    source.field('Rule__mdt', 'Kind__c', '<type>Picklist</type>');
    source.field('Rule__mdt', 'Count__c', '<type>Number</type>');
    source.field(
      'Rule__mdt',
      'Object__c',
      '<referenceTo>EntityDefinition</referenceTo>',
      '<type>MetadataRelationship</type>',
    );
    source.metadataRecord('Rule', 'Late', {
      Field__c: 'Amount__c',
      Count__c: '3',
      Object__c: 'Invoice__c',
      Note__c: 'Handler',
      Kind__c: 'Status__c',
    });
    source.metadataRecord('Rule', 'Open', { Field__c: 'Status__c', Label__c: 'Status__c' });
    source.metadataRecord('Rule', 'Blank', {});
    // A few sources name a record after its type with the suffix.
    source.metadataRecord('Rule__mdt', 'Suffixed', { Field__c: 'Amount__c' });
    source.apexClass('Handler', code('public class Handler {', '}'));
  };

  it('reads the texts that records of a custom metadata type hold, of the record the code names or of every one', () => {
    const analysis = analysed((source) => {
      rules(source);
      source.apexClass(
        'Reads',
        code(
          'public class Reads {',
          '    Object one(Invoice__c inv) {',
          "        return inv.get(Rule__mdt.getInstance('Late').Field__c);",
          '    }',
          '    void every(Invoice__c inv) {',
          '        for (Rule__mdt rule : Rule__mdt.getAll().values()) inv.get(rule.Field__c);',
          '    }',
          '    void queried(Invoice__c inv) {',
          '        for (Rule__mdt rule : [SELECT Field__c FROM Rule__mdt]) inv.get(rule.Field__c);',
          '    }',
          '    void mapped(Invoice__c inv, Boolean flag) {',
          '        Map<String, Rule__mdt> rules = Rule__mdt.getAll();',
          "        Rule__mdt rule = flag ? rules.get('Open') : Rule__mdt.getInstance('Late');",
          '        inv.get(rule.Field__c);',
          '    }',
          '    void missing(Invoice__c inv) {',
          "        inv.get(Rule__mdt.getInstance('Gone').Field__c);",
          "        inv.get(Rule__mdt.getInstance('Blank').Field__c);",
          "        inv.get(Rule__mdt.getInstance('Not a name').Field__c);",
          '    }',
          '    void notText(Invoice__c inv) {',
          "        inv.get(String.valueOf(Rule__mdt.getInstance('Late').Count__c));",
          "        Schema.getGlobalDescribe().get(Rule__mdt.getInstance('Late').Object__c);",
          "        Type.forName(Rule__mdt.getInstance('Late').Note__c);",
          '    }',
          '    void setting(Invoice__c inv) {',
          "        inv.get(Settings__c.getInstance('Late').Field__c);",
          '    }',
          '    void more(Invoice__c inv, Boolean flag, Rule__mdt any) {',
          "        Rule__mdt open = Rule__mdt.getInstance('Open');",
          '        inv.get(open.Field__c);',
          "        Rule__mdt either = flag ? Rule__mdt.getInstance('Open') : any;",
          '        inv.get(either.Field__c);',
          "        Rule__mdt half = flag ? Rule__mdt.getInstance('Late') : Rule__mdt.getInstance('Gone');",
          '        inv.get(half.Field__c);',
          "        inv.get(Rule__mdt.getInstance('Late').Field__c.toLowerCase());",
          '    }',
          '    void chained(Invoice__c inv, Id id) {',
          '        inv.get(Rule__mdt.getAll().values()[0].Field__c);',
          "        inv.get(Rule__mdt.getInstance('Open').Label__c);",
          "        inv.get(Rule__mdt.getInstance('Suffixed').Field__c);",
          '        inv.get(Rule__mdt.getInstance(id).Field__c);',
          "        Rule__mdt made = new Rule__mdt(Field__c = 'Amount__c');",
          '        inv.get(made.Field__c);',
          "        Rule__mdt mixed = id == null ? made : Rule__mdt.getInstance('Open');",
          '        inv.get(mixed.Field__c);',
          "        Rule__mdt late = Rule__mdt.getInstance('Late');",
          "        late.Field__c = 'Status__c';",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // Of every record, of a list of `getAll()` and of an id. A long text and a text area hold names, and a record
      // named after its type with the suffix is found.
      'reads#method:chained(invoice__c,id) 39:48 reads CustomField:invoice__c.amount__c probable',
      'reads#method:chained(invoice__c,id) 39:48 reads CustomField:invoice__c.status__c probable',
      'reads#method:chained(invoice__c,id) 40:40 references CustomMetadata:rule.open probable',
      'reads#method:chained(invoice__c,id) 40:47 reads CustomField:invoice__c.status__c probable',
      'reads#method:chained(invoice__c,id) 41:40 references CustomMetadata:rule__mdt.suffixed probable',
      'reads#method:chained(invoice__c,id) 41:51 reads CustomField:invoice__c.amount__c probable',
      'reads#method:chained(invoice__c,id) 42:43 reads CustomField:invoice__c.amount__c probable',
      'reads#method:chained(invoice__c,id) 42:43 reads CustomField:invoice__c.status__c probable',
      // A record the code makes holds what the code puts in it, which is not followed, also beside a named one. A
      // field that is written reads nothing.
      'reads#method:chained(invoice__c,id) 44:22 reads CustomObject:invoice__c possible',
      'reads#method:chained(invoice__c,id) 45:70 references CustomMetadata:rule.open probable',
      'reads#method:chained(invoice__c,id) 46:23 reads CustomField:invoice__c.status__c probable',
      'reads#method:chained(invoice__c,id) 46:23 reads CustomObject:invoice__c possible',
      'reads#method:chained(invoice__c,id) 47:49 references CustomMetadata:rule.late probable',
      // Of every record, where the code reads them all, from `getAll()` or from a query. `Blank` gives no value.
      'reads#method:every(invoice__c) 6:73 reads CustomField:invoice__c.amount__c probable',
      'reads#method:every(invoice__c) 6:73 reads CustomField:invoice__c.status__c probable',
      // Of each record the code names, through a map of `getAll()` and a branch.
      'reads#method:mapped(invoice__c,boolean) 13:44 references CustomMetadata:rule.open probable',
      'reads#method:mapped(invoice__c,boolean) 13:76 references CustomMetadata:rule.late probable',
      'reads#method:mapped(invoice__c,boolean) 14:22 reads CustomField:invoice__c.amount__c probable',
      'reads#method:mapped(invoice__c,boolean) 14:22 reads CustomField:invoice__c.status__c probable',
      // A record the snapshot does not hold, and one that gives the field no value, hold a text that is not known. A
      // text that is no name names no record, and the code gets none.
      'reads#method:missing(invoice__c) 17:40 references null probable',
      'reads#method:missing(invoice__c) 17:47 reads CustomObject:invoice__c possible',
      'reads#method:missing(invoice__c) 18:40 references CustomMetadata:rule.blank probable',
      'reads#method:missing(invoice__c) 18:48 reads CustomObject:invoice__c possible',
      // A local keeps the record its value names. Of a branch, a record that is not named can be any, and a record
      // the snapshot does not hold holds a text that is not known. A method of a text keeps the names it holds.
      'reads#method:more(invoice__c,boolean,rule__mdt) 30:49 references CustomMetadata:rule.open probable',
      'reads#method:more(invoice__c,boolean,rule__mdt) 31:22 reads CustomField:invoice__c.status__c probable',
      'reads#method:more(invoice__c,boolean,rule__mdt) 32:58 references CustomMetadata:rule.open probable',
      'reads#method:more(invoice__c,boolean,rule__mdt) 33:24 reads CustomField:invoice__c.amount__c probable',
      'reads#method:more(invoice__c,boolean,rule__mdt) 33:24 reads CustomField:invoice__c.status__c probable',
      'reads#method:more(invoice__c,boolean,rule__mdt) 34:56 references CustomMetadata:rule.late probable',
      'reads#method:more(invoice__c,boolean,rule__mdt) 34:88 references null probable',
      'reads#method:more(invoice__c,boolean,rule__mdt) 35:22 reads CustomField:invoice__c.amount__c probable',
      'reads#method:more(invoice__c,boolean,rule__mdt) 35:22 reads CustomObject:invoice__c possible',
      'reads#method:more(invoice__c,boolean,rule__mdt) 36:40 references CustomMetadata:rule.late probable',
      'reads#method:more(invoice__c,boolean,rule__mdt) 36:47 reads CustomField:invoice__c.amount__c probable',
      // A number and a relationship to an object hold no name by the files of their fields. A long text does.
      'reads#method:nottext(invoice__c) 22:55 references CustomMetadata:rule.late probable',
      'reads#method:nottext(invoice__c) 22:62 reads CustomObject:invoice__c possible',
      'reads#method:nottext(invoice__c) 23:63 references CustomMetadata:rule.late probable',
      'reads#method:nottext(invoice__c) 24:45 references CustomMetadata:rule.late probable',
      'reads#method:nottext(invoice__c) 24:52 uses-type ApexClass:handler probable',
      // The record is named where its name stands, and what it holds stands where the code reads the field.
      'reads#method:one(invoice__c) 3:47 references CustomMetadata:rule.late probable',
      'reads#method:one(invoice__c) 3:54 reads CustomField:invoice__c.amount__c probable',
      'reads#method:queried(invoice__c) 9:78 reads CustomField:invoice__c.amount__c probable',
      'reads#method:queried(invoice__c) 9:78 reads CustomField:invoice__c.status__c probable',
      // A record of a custom setting is data, which the snapshot does not hold.
      'reads#method:setting(invoice__c) 27:49 reads CustomObject:invoice__c possible',
      'reads#method:nottext(invoice__c) PATH_NOT_FOLLOWED 23:70 []',
    ]);
    // A record the snapshot does not hold keeps its type.
    const gone = (line: number): unknown[] => {
      const one = analysis.components
        .flatMap((component) => component.references)
        .find((reference) => reference.toType === 'CustomMetadata' && reference.location?.line === line);
      return [one?.toNameRaw, one?.to, one?.resolution, one?.attrs?.['object']];
    };
    expect(gone(17)).toEqual(['Gone', null, 'unresolved', 'Rule__mdt']);
    expect(gone(34)).toEqual(['Late', 'CustomMetadata:rule.late', 'resolved', undefined]);
  });

  it('puts the texts of two fields together only as one record holds them, where a variable holds one record', () => {
    // Decision record 0171.
    const analysis = analysed((source) => {
      source.object('Pairing__mdt', '<label>Pairing</label>');
      source.field('Pairing__mdt', 'Field__c', '<type>Text</type>');
      source.field('Pairing__mdt', 'Whence__c', '<type>Text</type>');
      source.metadataRecord('Pairing', 'Sums', { Field__c: 'Amount__c', Whence__c: 'Invoice__c' });
      source.metadataRecord('Pairing', 'Titles', { Field__c: 'Name', Whence__c: 'Account' });
      source.apexClass(
        'Yoked',
        code(
          'public class Yoked {',
          '    void rounds() {',
          '        for (Pairing__mdt p : Pairing__mdt.getAll().values()) {',
          "            Database.query('SELECT ' + p.Field__c + ' FROM ' + p.Whence__c);",
          '        }',
          '    }',
          '    void byParameter(Pairing__mdt p) {',
          "        Database.query('SELECT ' + p.Field__c + ' FROM ' + p.Whence__c);",
          '    }',
          '    void reassigned() {',
          "        Pairing__mdt p = Pairing__mdt.getInstance('Sums');",
          '        String f = p.Field__c;',
          "        p = Pairing__mdt.getInstance('Titles');",
          "        Database.query('SELECT ' + f + ' FROM ' + p.Whence__c);",
          '    }',
          '    void inRounds() {',
          '        String f;',
          '        String w;',
          '        for (Pairing__mdt p : Pairing__mdt.getAll().values()) {',
          '            if (f == null) f = p.Field__c;',
          '            w = p.Whence__c;',
          '        }',
          "        Database.query('SELECT ' + f + ' FROM ' + w);",
          '    }',
          '    void viaCall() {',
          '        for (Pairing__mdt p : Pairing__mdt.getAll().values()) {',
          "            Database.query('SELECT ' + fieldOf(p) + ' FROM ' + p.Whence__c);",
          '        }',
          '    }',
          '    static String fieldOf(Pairing__mdt p) {',
          '        return p.Field__c;',
          '    }',
          '    void ofList() {',
          '        List<Pairing__mdt> rowsOfType = Pairing__mdt.getAll().values();',
          "        Database.query('SELECT ' + rowsOfType[0].Field__c + ' FROM ' + rowsOfType[0].Whence__c);",
          '    }',
          '    void inBody() {',
          '        String w;',
          '        for (Pairing__mdt p : Pairing__mdt.getAll().values()) {',
          '            if (p.Whence__c != null) w = p.Whence__c;',
          "            Database.query('SELECT ' + p.Field__c + ' FROM ' + w);",
          '        }',
          '    }',
          '    void setOnRecord() {',
          "        Pairing__mdt spareRow = Pairing__mdt.getInstance('Sums');",
          '        for (Pairing__mdt p : Pairing__mdt.getAll().values()) {',
          '            if (p.Whence__c == null) p.Whence__c = spareRow.Whence__c;',
          "            Database.query('SELECT ' + p.Field__c + ' FROM ' + p.Whence__c);",
          '        }',
          '    }',
          '    void nestedRounds() {',
          '        for (Pairing__mdt p : Pairing__mdt.getAll().values()) {',
          '            String w;',
          '            for (Integer i = 0; i < 2; i++) w = p.Whence__c;',
          "            Database.query('SELECT ' + p.Field__c + ' FROM ' + w);",
          '        }',
          '    }',
          '    void whileRounds(List<Pairing__mdt> rowsOfType) {',
          '        Integer i = 0;',
          '        String f;',
          '        while (i < rowsOfType.size()) {',
          '            Pairing__mdt q = rowsOfType[i++];',
          "            Database.query('SELECT ' + q.Field__c + ' FROM ' + q.Whence__c);",
          '            f = q.Field__c;',
          '        }',
          '        do {',
          '            Pairing__mdt q = rowsOfType[0];',
          "            Database.query('SELECT ' + f + ' FROM ' + q.Whence__c);",
          '        } while (i < 0);',
          '    }',
          '    void handsOn() {',
          '        for (Pairing__mdt p : Pairing__mdt.getAll().values()) runBoth(p.Field__c, p.Whence__c);',
          '    }',
          '    static void runBoth(String f, String o) {',
          "        Database.query('SELECT ' + f + ' FROM ' + o);",
          '    }',
          '}',
        ),
      );
    });
    const pairs = (field: string, object: string): string[] => [
      `${field} reads CustomField:account.name [Name] text probable external`,
      `${field} reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved`,
      `${object} reads CustomObject:account [Account] text probable external`,
      `${object} reads CustomObject:invoice__c [Invoice__c] text probable resolved`,
    ];
    // The field of each record and the object of any record: the name of one on the object of the other as well.
    const every = (field: string, object: string): string[] => [
      `${field} reads CustomField:account.name [Name] text probable external`,
      `${field} reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved`,
      `${field} reads CustomField:invoice__c.name [Name] text probable external`,
      `${field} reads null [Amount__c] text probable unresolved of Account`,
      `${object} reads CustomObject:account [Account] text probable external`,
      `${object} reads CustomObject:invoice__c [Invoice__c] text probable resolved`,
    ];
    expect(said(analysis, TEXT)).toEqual([
      // A parameter holds one record: the field goes only with the object of the same record.
      ...pairs('8:38', '8:62'),
      // Two fields of one record that a call hands a method go together there as the record holds them.
      ...pairs('72:73', '72:85'),
      // A variable declared before a loop can hold a text of an earlier round, also in the body.
      ...every('41:42', '40:44').slice(4),
      ...every('41:42', '40:44').slice(0, 4),
      // What a loop leaves in variables declared before it can be of two rounds.
      ...every('20:34', '21:19'),
      // A variable of the body of a loop that an inner loop sets keeps the record of the round of the outer one.
      ...pairs('55:42', '54:51').slice(2),
      ...pairs('55:42', '54:51').slice(0, 2),
      // A record of a list is any record, at each read.
      ...every('35:50', '35:86'),
      // A variable that the code assigns again holds another record after it, and its texts go with any other.
      '11:52 references CustomMetadata:pairing.sums [Sums] text probable resolved',
      ...every('12:22', '').slice(0, 4),
      '13:39 references CustomMetadata:pairing.titles [Titles] text probable resolved',
      ...every('', '14:53').slice(4),
      // The variable of a loop holds one record at each round.
      ...pairs('4:42', '4:66'),
      // A field the code sets need not hold what a record holds: the variable holds no record of the snapshot.
      '45:59 references CustomMetadata:pairing.sums [Sums] text probable resolved',
      ...every('48:42', '48:66'),
      // A call drops what a text remembers of the variables of the method it calls.
      ...every('27:40', '27:66'),
      // A variable of the body of a `while` holds one record at each round. What the loop leaves goes with any record.
      ...pairs('63:42', '63:66'),
      ...every('64:19', '68:57'),
    ]);
    expect(warned(analysis.issues)).toEqual([]);
  });

  it('follows the lists of a map of texts that the code fills by key from records of custom metadata (decision record 0217)', () => {
    const analysis = analysed((source) => {
      source.object('Pick__mdt', '<label>Pick</label>');
      source.field('Pick__mdt', 'Target__c', '<type>Text</type>');
      source.field('Pick__mdt', 'Field__c', '<type>Text</type>');
      source.metadataRecord('Pick', 'Due', { Target__c: 'Invoice__c', Field__c: 'Amount__c' });
      source.metadataRecord('Pick', 'Firm', { Target__c: 'Account', Field__c: 'Name' });
      source.metadataRecord('Pick', 'State', { Target__c: 'Invoice__c', Field__c: 'Status__c' });
      source.apexClass(
        'Bins',
        code(
          'public class Bins {',
          '    void written() {',
          "        Map<String, String[]> fields = new Map<String, String[]>{ 'Invoice__c' => new String[]{}, 'Account' => new String[]{} };",
          '        for (Pick__mdt p : [SELECT Target__c, Field__c FROM Pick__mdt])',
          '            fields.get(p.Target__c).add(p.Field__c);',
          "        List<SObject> a = Database.query('SELECT ' + String.join(fields.get('Invoice__c'), ', ') + ' FROM Invoice__c');",
          "        List<SObject> b = Database.query('SELECT ' + String.join(fields.get('Account'), ', ') + ' FROM Account');",
          "        List<SObject> c = Database.query('SELECT ' + String.join(fields.get('Contact'), ', ') + ' FROM Contact');",
          '    }',
          '    void put() {',
          '        Map<String, List<String>> byObject = new Map<String, List<String>>();',
          '        List<Pick__mdt> picks = [SELECT Target__c, Field__c FROM Pick__mdt];',
          '        for (Pick__mdt p : picks) {',
          '            if (!byObject.containsKey(p.Target__c)) byObject.put(p.Target__c, new List<String>());',
          '            byObject.get(p.Target__c).add(p.Field__c);',
          '        }',
          "        List<SObject> b = Database.query('SELECT ' + String.join(byObject.get('Account'), ', ') + ' FROM Account');",
          '    }',
          '    void literal(Boolean flag) {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          "        if (flag) m.get('Invoice__c').add('Status__c');",
          "        List<SObject> c = Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + ' FROM Invoice__c');",
          '    }',
          '    void lost(String key) {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          "        m.get(key).add('Status__c');",
          "        List<SObject> d = Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + ' FROM Invoice__c');",
          '    }',
          '    void handed() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          '        keep(m);',
          "        List<SObject> e = Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + ' FROM Invoice__c');",
          '    }',
          '    void aliased() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          "        List<String> l = m.get('Invoice__c');",
          "        l.add('Status__c');",
          "        List<SObject> f = Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + ' FROM Invoice__c');",
          '    }',
          '    void keep(Map<String, List<String>> m) {}',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A list that another name holds can change unseen, and is not followed.
      'bins#method:aliased() 38:68 reads CustomObject:invoice__c possible',
      'bins#method:aliased() 38:102 reads CustomObject:invoice__c probable',
      // A method that does nothing with the map it is handed leaves it as it is (decision record 0231).
      'bins#method:handed() 30:105 reads CustomField:invoice__c.amount__c probable',
      'bins#method:handed() 32:102 reads CustomObject:invoice__c probable',
      // A list the code writes out, which a branch adds to: each item where the code writes it.
      'bins#method:literal(boolean) 20:105 reads CustomField:invoice__c.amount__c probable',
      'bins#method:literal(boolean) 21:44 reads CustomField:invoice__c.status__c probable',
      'bins#method:literal(boolean) 22:102 reads CustomObject:invoice__c probable',
      // A key that is not known can be any, so no list of the map is known after it.
      'bins#method:lost(string) 27:68 reads CustomObject:invoice__c possible',
      'bins#method:lost(string) 27:102 reads CustomObject:invoice__c probable',
      // A key that `put` gives a list, as a record names it.
      'bins#method:put() 17:75 reads CustomField:account.name probable',
      'bins#method:put() 17:106 reads CustomObject:account probable',
      // The list of each key holds the field of each record that names that key, where the joined text enters the
      // query, and a key the map does not hold gives no list that is known.
      'bins#method:written() 6:73 reads CustomField:invoice__c.amount__c probable',
      'bins#method:written() 6:73 reads CustomField:invoice__c.status__c probable',
      'bins#method:written() 6:107 reads CustomObject:invoice__c probable',
      'bins#method:written() 7:73 reads CustomField:account.name probable',
      'bins#method:written() 7:104 reads CustomObject:account probable',
      'bins#method:written() 8:73 reads CustomObject:contact possible',
      'bins#method:written() 8:104 reads CustomObject:contact probable',
    ]);
  });

  it('follows a map of lists of fields into a query with a subquery and a part a loop builds (decision record 0217)', () => {
    // A made-up copy of the form of a class of the maintainer's org.
    const analysis = analysed((source) => {
      source.field('Contact', 'Glow__c', '<type>Text</type>');
      source.object('Beacon__mdt', '<label>Beacon</label>');
      source.field('Beacon__mdt', 'Target__c', '<type>Text</type>');
      source.field('Beacon__mdt', 'Field__c', '<type>Text</type>');
      source.field('Beacon__mdt', 'Lit__c', '<type>Checkbox</type>');
      source.metadataRecord('Beacon', 'Lamp', { Target__c: 'Account', Field__c: 'Glow__pc' });
      source.metadataRecord('Beacon', 'Taper', { Target__c: 'Invoices__r', Field__c: 'Amount__c' });
      source.apexClass(
        'Relay',
        code(
          'public class Relay {',
          "    static List<String> extra() { return new List<String>{ 'Name' }; }",
          '    static Account send(Id id, String kind) {',
          "        Map<String, String[]> fields = new Map<String, String[]>{ 'Account' => new String[]{}, 'Invoices__r' => new String[]{} };",
          '        List<Beacon__mdt> rows = [SELECT Target__c, Field__c FROM Beacon__mdt WHERE Lit__c = true];',
          '        for (Beacon__mdt row : rows)',
          '            fields.get(row.Target__c).add(row.Field__c);',
          "        String query = 'SELECT (SELECT ' + String.join(fields.get('Invoices__r'), ',') + ' FROM Invoices__r WHERE Status__c = \\'' + kind + '\\'),';",
          '        for (String field : extra())',
          "            query += 'Owner.' + field + ',';",
          "        return Database.query(query + String.join(fields.get('Account'), ',') + ' FROM Account WHERE Id = :id');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // The list of the child relationship holds the field of the record that names it, in the subquery.
      'relay#method:send(id,string) 8:63 reads CustomField:invoice__c.amount__c probable',
      'relay#method:send(id,string) 8:97 reads CustomObject:invoice__c probable',
      'relay#method:send(id,string) 8:97 references CustomField:invoice__c.account__c probable',
      'relay#method:send(id,string) 8:115 reads CustomField:invoice__c.status__c probable',
      // What the list a method gives holds is not followed: the part that the loop builds is not known.
      'relay#method:send(id,string) 10:23 reads CustomField:account.ownerid probable',
      'relay#method:send(id,string) 10:33 reads CustomObject:user possible',
      // The list of the account holds the field of the contact as an account shows it, where the joined text enters
      // the query.
      'relay#method:send(id,string) 11:58 reads CustomField:contact.glow__c probable',
      'relay#method:send(id,string) 11:88 reads CustomObject:account probable',
    ]);
  });

  it('reads at each call what a method does with a list of texts it is handed and only reads (decision record 0219)', () => {
    // A made-up copy of the form of a class of the maintainer's org: a list of fields that the records of a custom
    // metadata type hold, handed to a method that reads each field it names on two records.
    const analysis = analysed((source) => {
      source.field('Contact', 'Glow__c', '<type>Text</type>');
      source.object('Beacon__mdt', '<label>Beacon</label>');
      source.field('Beacon__mdt', 'Target__c', '<type>Text</type>');
      source.field('Beacon__mdt', 'Field__c', '<type>Text</type>');
      source.field('Beacon__mdt', 'Lit__c', '<type>Checkbox</type>');
      source.metadataRecord('Beacon', 'Lamp', { Target__c: 'Account', Field__c: 'Glow__pc' });
      source.metadataRecord('Beacon', 'Taper', { Target__c: 'Account', Field__c: 'Rating' });
      source.apexClass(
        'Lantern',
        code(
          'public class Lantern {',
          '    public static void sync(List<Account> recs, Map<Id, Account> old) {',
          '        List<String> fields = new List<String>();',
          '        if (old != null)',
          "            for (Beacon__mdt row : [SELECT Field__c FROM Beacon__mdt WHERE Target__c = 'Account' AND Lit__c = true])",
          '                fields.add(row.Field__c);',
          '        for (Account rec : recs)',
          '            if (changed(rec, old, fields))',
          '                System.debug(rec);',
          '    }',
          '    static Boolean changed(Account rec, Map<Id, Account> old, List<String> fields) {',
          '        if (old == null) return true;',
          '        Account prev = old.get(rec.Id);',
          '        for (String f : fields)',
          '            if (rec.get(f) != prev.get(f))',
          '                return true;',
          '        return false;',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Torch',
        code(
          'public class Torch {',
          '    static List<Invoice__c> fetch(Set<String> fields) {',
          "        return Database.query('SELECT ' + String.join(new List<String>(fields), ',') + ' FROM Invoice__c');",
          '    }',
          '    static List<Invoice__c> passOn(Set<String> fields, String extra) {',
          '        return fetch(fields);',
          '    }',
          '    static List<Invoice__c> fetchWith(Set<String> fields) {',
          '        List<String> all = new List<String>(fields);',
          "        all.add('Name');",
          "        return Database.query('SELECT ' + String.join(all, ',') + ' FROM Invoice__c');",
          '    }',
          '    static void run() {',
          "        Torch.fetch(new Set<String>{ 'Amount__c' });",
          "        Set<String> more = new Set<String>{ 'Status__c' };",
          "        more.add('Name');",
          "        passOn(more, 'x');",
          "        fetchWith(new Set<String>{ 'Status__c' });",
          "        for (String name : new List<String>{ 'Amount__c', 'Account__c' })",
          '            System.debug(new Invoice__c().get(name));',
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // Each field the records hold is read where the list is handed over, once for each record; the method that
      // reads them says nothing of the list on its own, as only calls of the snapshot reach it.
      'lantern#method:sync(list<account>,map<id,account>) 8:35 reads CustomField:account.rating probable',
      'lantern#method:sync(list<account>,map<id,account>) 8:35 reads CustomField:contact.glow__c probable',
      'torch#method:fetch(set<string>) 3:95 reads CustomObject:invoice__c probable',
      // A method that adds a name to a copy of the list reads that name itself, and its calls the names they give.
      'torch#method:fetchwith(set<string>) 10:18 reads CustomField:invoice__c.name probable',
      'torch#method:fetchwith(set<string>) 11:74 reads CustomObject:invoice__c probable',
      // A call by the name of the class, a set that is added to before the call, a list handed on by a method that
      // only hands it on, a list a method adds to, and a loop through a list written in the code: each name where its
      // characters stand.
      'torch#method:run() 14:39 reads CustomField:invoice__c.amount__c probable',
      'torch#method:run() 15:46 reads CustomField:invoice__c.status__c probable',
      'torch#method:run() 16:19 reads CustomField:invoice__c.name probable',
      'torch#method:run() 18:37 reads CustomField:invoice__c.status__c probable',
      'torch#method:run() 19:47 reads CustomField:invoice__c.amount__c probable',
      'torch#method:run() 19:60 reads CustomField:invoice__c.account__c probable',
    ]);
  });

  it('lets a list go where a method it is handed to can change it or keep it (decision record 0219)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Kindle',
        code(
          'public class Kindle {',
          '    static List<String> kept;',
          "    static void more(List<String> fields) { fields.add('Status__c'); }",
          '    static void keep(List<String> fields) { kept = fields; }',
          '    static void swap(List<String> fields) { fields = new List<String>(); }',
          "    void check(List<String> fields) { System.debug(String.join(fields, ',')); }",
          '    static void read(List<String> fields) { System.debug(fields.size()); }',
          '    static void print(List<String> fields) { System.debug(fields); }',
          '    static void added() {',
          "        List<String> f = new List<String>{ 'Amount__c' };",
          '        more(f);',
          "        Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c');",
          '    }',
          '    static void held() {',
          "        List<String> f = new List<String>{ 'Amount__c' };",
          '        keep(f);',
          "        Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c');",
          '    }',
          '    static void swapped() {',
          "        List<String> f = new List<String>{ 'Amount__c' };",
          '        swap(f);',
          "        Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c');",
          '    }',
          '    static void onValue() {',
          "        List<String> f = new List<String>{ 'Amount__c' };",
          '        new Kindle().check(f);',
          "        Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c');",
          '    }',
          '    static void shadowed() {',
          "        List<String> f = new List<String>{ 'Amount__c' };",
          '        Kindle kindle = new Kindle();',
          '        kindle.check(f);',
          "        Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c');",
          '    }',
          '    static void outside() {',
          "        List<String> f = new List<String>{ 'Amount__c' };",
          '        read(f);',
          "        Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c');",
          '    }',
          '    static void printed() {',
          "        List<String> f = new List<String>{ 'Amount__c' };",
          '        print(f);',
          "        Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A list holds what a method adds that it is handed to (decision record 0231).
      'kindle#method:added() 10:45 reads CustomField:invoice__c.amount__c probable',
      'kindle#method:added() 12:48 reads CustomField:invoice__c.status__c probable',
      'kindle#method:added() 12:65 reads CustomObject:invoice__c probable',
      // A method that keeps the list or assigns to its parameter lets it go, and so does a call on a value, also on a
      // variable named like the class: what the list holds is then not known, and the query reads its object
      // `possible`.
      'kindle#method:held() 17:48 reads CustomObject:invoice__c possible',
      'kindle#method:held() 17:65 reads CustomObject:invoice__c probable',
      'kindle#method:onvalue() 27:48 reads CustomObject:invoice__c possible',
      'kindle#method:onvalue() 27:65 reads CustomObject:invoice__c probable',
      // A method that only reads the list keeps it.
      'kindle#method:outside() 36:45 reads CustomField:invoice__c.amount__c probable',
      'kindle#method:outside() 38:65 reads CustomObject:invoice__c probable',
      // A method that hands the list to something the snapshot does not hold, here System.debug, lets it go too.
      'kindle#method:printed() 43:48 reads CustomObject:invoice__c possible',
      'kindle#method:printed() 43:65 reads CustomObject:invoice__c probable',
      'kindle#method:shadowed() 33:48 reads CustomObject:invoice__c possible',
      'kindle#method:shadowed() 33:65 reads CustomObject:invoice__c probable',
      'kindle#method:swapped() 22:48 reads CustomObject:invoice__c possible',
      'kindle#method:swapped() 22:65 reads CustomObject:invoice__c probable',
    ]);
  });

  it('reads a list a method copies, keeps the rule of 0091 for a list it changes, and reads a later round (decision records 0219 and 0232)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Cinder',
        code(
          'public class Cinder {',
          '    static List<Invoice__c> fetch(Set<String> extra) {',
          "        Set<String> all = new Set<String>{ 'Id' };",
          '        all.addAll(extra);',
          "        return Database.query('SELECT ' + String.join(new List<String>(all), ',') + ' FROM Invoice__c');",
          '    }',
          '    static void scan(List<String> extra) {',
          "        List<String> all = new List<String>{ 'Name' };",
          '        all.addAll(extra);',
          '        for (String f : all) System.debug(new Invoice__c().get(f));',
          '    }',
          '    static void more(List<String> fields) {',
          "        fields.add('Id');",
          "        Database.query('SELECT ' + String.valueOf(fields) + ' FROM Invoice__c');",
          '    }',
          "    static void sjoin(List<String> fields) { Database.query('SELECT ' + String.join(fields, ',') + ' FROM Invoice__c'); }",
          '    void read(List<String> fields) { for (String f : fields) System.debug(new Invoice__c().get(f)); }',
          '    static void run() {',
          "        Set<String> f = new Set<String>{ 'Amount__c' };",
          '        fetch(f);',
          "        scan(new List<String>{ 'Status__c' });",
          "        more(new List<String>{ 'Amount__c' });",
          '    }',
          '    void named() {',
          "        List<String> a = new List<String>{ 'Amount__c' };",
          "        List<String> b = new List<String>{ 'Status__c' };",
          '        Cinder.sjoin(a);',
          '        this.read(b);',
          '    }',
          '    static void nested() {',
          "        List<String> fs = new List<String>{ 'Amount__c' };",
          '        for (Integer i = 0; i < 2; i++) {',
          '            for (String f : fs) System.debug(new Invoice__c().get(f));',
          "            fs.add('Status__c');",
          '        }',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Flare',
        code(
          'global virtual class Flare {',
          "    global virtual void look(List<String> fields) { System.debug(String.join(fields, ',')); }",
          '    void call() {',
          "        List<String> f = new List<String>{ 'Amount__c' };",
          '        look(f);',
          "        Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A set the method declares, to which it adds what it is given, is joined: the call reads what it gives, where
      // its characters stand, and the loop through such a list goes through the items the call gives too.
      'cinder#method:fetch(set<string>) 5:92 reads CustomObject:invoice__c probable',
      // A method that changes the list it is given says what it does with it, as before the record, and its calls
      // read nothing of it.
      'cinder#method:more(list<string>) 14:51 reads CustomObject:invoice__c possible',
      'cinder#method:more(list<string>) 14:68 reads CustomObject:invoice__c probable',
      // A call by the name of the class and one on `this` hand on a list the member follows.
      'cinder#method:named() 25:45 reads CustomField:invoice__c.amount__c probable',
      'cinder#method:named() 26:45 reads CustomField:invoice__c.status__c probable',
      // A later round of the loop around goes through the items that a round adds, too.
      'cinder#method:nested() 31:46 reads CustomField:invoice__c.amount__c probable',
      'cinder#method:nested() 34:21 reads CustomField:invoice__c.status__c probable',
      'cinder#method:run() 19:43 reads CustomField:invoice__c.amount__c probable',
      'cinder#method:run() 21:33 reads CustomField:invoice__c.status__c probable',
      'cinder#method:scan(list<string>) 8:47 reads CustomField:invoice__c.name probable',
      'cinder#method:sjoin(list<string>) 16:107 reads CustomObject:invoice__c probable',
      // Code outside the snapshot can override a virtual method of a global class and keep the list.
      'flare#method:call() 6:48 reads CustomObject:invoice__c possible',
      'flare#method:call() 6:65 reads CustomObject:invoice__c probable',
    ]);
  });

  it('reports at the call a list the caller does not follow, and the items a later round finds (decision records 0219 and 0232)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Ash',
        code(
          'public class Ash {',
          '    List<String> fields;',
          '    Ash(List<String> fields) { for (String f : fields) System.debug(new Invoice__c().get(f)); }',
          '    static Boolean changed(Invoice__c rec, List<String> fields) {',
          '        for (String f : fields) if (rec.get(f) != null) return true;',
          '        return false;',
          '    }',
          '    static void described(Invoice__c rec) {',
          '        List<String> fs = new List<String>(Schema.SObjectType.Invoice__c.fields.getMap().keySet());',
          '        changed(rec, fs);',
          '    }',
          '    static void printed(Invoice__c rec) {',
          "        List<String> fs = new List<String>{ 'Amount__c' };",
          '        System.debug(fs);',
          '        changed(rec, fs);',
          '    }',
          '    static void made() {',
          "        List<String> fs = new List<String>{ 'Amount__c' };",
          '        new Ash(fs);',
          '    }',
          '    static void rounds(Invoice__c rec) {',
          "        List<String> fs = new List<String>{ 'Amount__c' };",
          '        for (Integer i = 0; i < 2; i++) {',
          '            changed(rec, fs);',
          "            fs.add('Status__c');",
          '        }',
          '    }',
          '    static void copied() {',
          "        List<String> fs = new List<String>{ 'Amount__c' };",
          '        while (fs.size() < 3) {',
          '            for (String f : new List<String>(fs)) System.debug(new Invoice__c().get(f));',
          "            fs.add('Status__c');",
          '        }',
          '    }',
          '    static void none(Invoice__c rec) {',
          '        changed(rec, null);',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'Lintel',
        code(
          'public virtual class Lintel {',
          "    public virtual void look(List<String> fields) { System.debug(String.join(fields, ',')); }",
          '}',
        ),
      );
      source.apexClass(
        'Porch',
        code(
          'global virtual class Porch extends Lintel {',
          "    global override void look(List<String> fields) { System.debug(String.join(fields, ',')); }",
          '    void call() {',
          "        List<String> f = new List<String>{ 'Amount__c' };",
          '        look(f);',
          "        Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c');",
          '    }',
          '}',
        ),
      );
      // Whether a call only reads a list is the same whichever class is read first.
      source.apexClass(
        'Xeno',
        code(
          'public class Xeno {',
          "    static void a(List<String> f) { b(f); Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c'); }",
          '    static void b(List<String> f) { System.debug(f.size()); }',
          "    static void run() { List<String> fs = new List<String>{ 'Amount__c' }; a(fs); }",
          '}',
        ),
      );
      source.apexClass(
        'Yarrow',
        code(
          'public class Yarrow {',
          '    static void b(List<String> f) { a(new List<String>()); System.debug(f.size()); }',
          '    static void a(List<String> f) { System.debug(f.size()); }',
          '}',
        ),
      );
      // The same two classes, of which the other is read first.
      source.apexClass(
        'Umber',
        code(
          'public class Umber {',
          '    static void d(List<String> f) { c(new List<String>()); System.debug(f.size()); }',
          '    static void c(List<String> f) { System.debug(f.size()); }',
          '}',
        ),
      );
      source.apexClass(
        'Vetch',
        code(
          'public class Vetch {',
          "    static void c(List<String> f) { d(f); Database.query('SELECT ' + String.join(f, ',') + ' FROM Invoice__c'); }",
          '    static void d(List<String> f) { System.debug(f.size()); }',
          "    static void run() { List<String> fs = new List<String>{ 'Amount__c' }; c(fs); }",
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A constructor is not read again at its calls: it says what it does not know of its parameter itself.
      'ash#ctor:(list<string>) 3:90 reads CustomObject:invoice__c possible',
      // A copy of a list that a loop around the loop adds to: a later round goes through its items too.
      'ash#method:copied() 29:46 reads CustomField:invoice__c.amount__c probable',
      'ash#method:copied() 32:21 reads CustomField:invoice__c.status__c probable',
      // A list the caller does not follow, or lets go before the call, is a part that is not known where the call
      // gives it, which the caller reports. A list the call gives as `null` holds no item: `none` reports nothing.
      'ash#method:described(invoice__c) 10:22 reads CustomObject:invoice__c possible',
      'ash#method:printed(invoice__c) 15:22 reads CustomObject:invoice__c possible',
      // A call in a loop that adds to the list after it hands on in a later round what the loop added by then.
      'ash#method:rounds(invoice__c) 22:46 reads CustomField:invoice__c.amount__c probable',
      'ash#method:rounds(invoice__c) 25:21 reads CustomField:invoice__c.status__c probable',
      // Code outside the snapshot can override an overriding method of a global class too.
      'porch#method:call() 6:48 reads CustomObject:invoice__c possible',
      'porch#method:call() 6:65 reads CustomObject:invoice__c probable',
      'vetch#method:c(list<string>) 2:99 reads CustomObject:invoice__c probable',
      'vetch#method:run() 4:62 reads CustomField:invoice__c.amount__c probable',
      'xeno#method:a(list<string>) 2:99 reads CustomObject:invoice__c probable',
      'xeno#method:run() 4:62 reads CustomField:invoice__c.amount__c probable',
    ]);
  });

  it('answers together the methods that hand a list on to each other (decision record 0219)', () => {
    // Each of twelve methods hands the list on to all the others. Asked one by one, without answering them together, the
    // questions took about twenty minutes.
    const names = Array.from({ length: 12 }, (_, at) => `m${String(at)}`);
    const methods = names.map(
      (name) =>
        `    static void ${name}(List<String> f) { ${names
          .filter((other) => other !== name)
          .map((other) => `${other}(f);`)
          .join(' ')} }`,
    );
    const analysis = analysed((source) => {
      source.apexClass(
        'Ladle',
        code(
          'public class Ladle {',
          ...methods,
          "    static void run() { List<String> fs = new List<String>{ 'Amount__c' }; m0(fs); Database.query('SELECT ' + String.join(fs, ',') + ' FROM Invoice__c'); }",
          '}',
        ),
      );
    });
    // They hand it on to each other, so they let it go.
    expect(byMember(analysis)).toEqual([
      'ladle#method:run() 14:123 reads CustomObject:invoice__c possible',
      'ladle#method:run() 14:141 reads CustomObject:invoice__c probable',
    ]);
  });

  it('finds in a later round what a list of a map holds by then, not a list each round makes anew (decision records 0219 and 0232)', () => {
    const analysis = analysed((source) => {
      source.apexClass(
        'Kettle',
        code(
          'public class Kettle {',
          '    static Boolean changed(Invoice__c rec, List<String> fields) {',
          '        for (String f : fields) if (rec.get(f) != null) return true;',
          '        return false;',
          '    }',
          '    static void byKey(Invoice__c rec) {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          '        for (Integer i = 0; i < 2; i++) {',
          "            changed(rec, m.get('Invoice__c'));",
          "            m.get('Invoice__c').add('Status__c');",
          '        }',
          '    }',
          '    static void through(Invoice__c rec) {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          '        for (Integer i = 0; i < 2; i++) {',
          "            for (String f : m.get('Invoice__c')) System.debug(rec.get(f));",
          "            m.get('Invoice__c').add('Status__c');",
          '        }',
          '    }',
          '    static void fresh(List<Invoice__c> recs) {',
          '        for (Invoice__c rec : recs) {',
          "            List<String> fs = new List<String>{ 'Amount__c' };",
          '            changed(rec, fs);',
          "            fs.add('Status__c');",
          '        }',
          '    }',
          '    static void cast(Invoice__c rec) {',
          '        changed(rec, (List<String>) null);',
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // A list of a map that the loop adds to after the call, or after a loop through it: a later round finds the item too.
      'kettle#method:bykey(invoice__c) 7:105 reads CustomField:invoice__c.amount__c probable',
      'kettle#method:bykey(invoice__c) 10:38 reads CustomField:invoice__c.status__c probable',
      // A list the loop makes anew in each round has the items of the first, and `null`, also cast, holds none.
      'kettle#method:fresh(list<invoice__c>) 22:50 reads CustomField:invoice__c.amount__c probable',
      'kettle#method:through(invoice__c) 14:105 reads CustomField:invoice__c.amount__c probable',
      'kettle#method:through(invoice__c) 17:38 reads CustomField:invoice__c.status__c probable',
    ]);
  });

  it('follows the text of every record of a custom metadata type, of more records than texts of a value (decision record 0220)', () => {
    // A made-up copy of the form of a class of the maintainer's org, with a type that maps more fields than the texts
    // a value was followed as: 40 fields of the contact as an account shows them, and 30 of the invoice.
    const [glows, tallies] = [40, 30];
    const numbered = (count: number): string[] => Array.from({ length: count }, (_, index) => String(index));
    const analysis = analysed((source) => {
      source.object('Beacon__mdt', '<label>Beacon</label>');
      source.field('Beacon__mdt', 'Target__c', '<type>Text</type>');
      source.field('Beacon__mdt', 'Home__c', '<type>Text</type>');
      source.field('Beacon__mdt', 'Field__c', '<type>Text</type>');
      source.field('Beacon__mdt', 'Lit__c', '<type>Checkbox</type>');
      for (const index of numbered(glows)) {
        source.field('Contact', `Glow${index}__c`, '<type>Text</type>');
        source.metadataRecord('Beacon', `Lamp${index.padStart(2, '0')}`, {
          Target__c: 'Account',
          Home__c: 'Account',
          Field__c: `Glow${index}__pc`,
        });
      }
      for (const index of numbered(tallies)) {
        source.field('Invoice__c', `Tally${index}__c`, '<type>Number</type>');
        source.metadataRecord('Beacon', `Taper${index.padStart(2, '0')}`, {
          Target__c: 'Invoices__r',
          Home__c: 'Invoice__c',
          Field__c: `Tally${index}__c`,
        });
      }
      source.apexClass(
        'Mantel',
        code(
          'public class Mantel {',
          '    static Account send(Id id) {',
          "        Map<String, String[]> fields = new Map<String, String[]>{ 'Account' => new String[]{}, 'Invoices__r' => new String[]{} };",
          '        for (Beacon__mdt row : [SELECT Target__c, Field__c FROM Beacon__mdt WHERE Lit__c = true])',
          '            fields.get(row.Target__c).add(row.Field__c);',
          "        String inner = String.join(fields.get('Invoices__r'), ',');",
          "        return Database.query('SELECT (SELECT ' + inner + ' FROM Invoices__r), ' + String.join(fields.get('Account'), ',') + ' FROM Account WHERE Id = :id');",
          '    }',
          '    static void track(List<Account> news, Map<Id, Account> olds) {',
          '        List<String> tracked = new List<String>();',
          "        for (Beacon__mdt row : [SELECT Field__c FROM Beacon__mdt WHERE Home__c = 'Account']) tracked.add(row.Field__c);",
          '        for (Account one : news) if (changed(one, olds.get(one.Id), tracked)) System.debug(one);',
          '    }',
          '    static Boolean changed(Account one, Account old, List<String> tracked) {',
          '        for (String f : tracked) if (one.get(f) != old.get(f)) return true;',
          '        return false;',
          '    }',
          '    static void each() {',
          '        for (Beacon__mdt row : Beacon__mdt.getAll().values())',
          "            System.debug(Database.query('SELECT ' + row.Field__c + ' FROM ' + row.Home__c));",
          '    }',
          '    static void own() {',
          '        List<String> common = new List<String>();',
          '        for (Beacon__mdt row : [SELECT Field__c FROM Beacon__mdt]) common.add(row.Field__c);',
          '        for (Beacon__mdt row : Beacon__mdt.getAll().values())',
          "            System.debug(Database.query('SELECT ' + row.Field__c + ',' + String.join(common, ',') + ' FROM ' + row.Home__c));",
          '    }',
          '}',
        ),
      );
    });
    const found = byMember(analysis);
    const of = (member: string): string[] =>
      found.filter((one) => one.startsWith(`mantel#method:${member}`)).map((one) => one.slice(one.indexOf(' ') + 1));
    const glow = (at: string): string[] =>
      numbered(glows).map((index) => `${at} reads CustomField:contact.glow${index}__c probable`);
    const tally = (at: string): string[] =>
      numbered(tallies).map((index) => `${at} reads CustomField:invoice__c.tally${index}__c probable`);
    const sorted = (lines: string[]): string[] => [...lines].sort();
    // The list of each key holds the field of each record that names the key, and of no other: the text of a record
    // goes with the key the same record names. The two lists are in one query, which makes more pairs than are held
    // each against each: each field is read in a text all the same, beside a part that is not known where the list of
    // the other key enters the text, which is a `possible` reference to the object it is read of.
    expect(sorted(of('send(id)'))).toEqual(
      sorted([
        ...tally('7:51'),
        '7:51 reads CustomObject:invoice__c possible',
        '7:66 reads CustomObject:invoice__c probable',
        '7:66 references CustomField:invoice__c.account__c probable',
        ...glow('7:103'),
        '7:103 reads CustomObject:account possible',
        '7:133 reads CustomObject:account probable',
      ]),
    );
    // A list of the fields of the records the query asks for, handed to a method that reads each on a record
    // (decision record 0219): at the call. The condition of the query leaves out the records of the invoice (decision
    // record 0223), so no field of the invoice is read on the account.
    expect(sorted(of('track(list<account>,map<id,account>)'))).toEqual(sorted(glow('12:69')));
    expect(of('changed(account,account,list<string>)')).toEqual([]);
    // Two fields of one record go together, by record (decision record 0171): no field is read on the object of
    // another record.
    expect(sorted(of('each()'))).toEqual(
      sorted([
        ...glow('20:57'),
        ...tally('20:57'),
        '20:83 reads CustomObject:account probable',
        '20:83 reads CustomObject:invoice__c probable',
      ]),
    );
    // A field of a record beside a long list that no record ties it to, in a query of the object the same record
    // names: the field is read on the object of its record alone, and each field of the list on each of the objects,
    // where a file defines it there. Where the field or the list enters the text, a part that is not known stands for
    // the pairs that are not made.
    expect(sorted(of('own()'))).toEqual(
      sorted([
        ...glow('26:57'),
        ...tally('26:57'),
        '26:57 reads CustomObject:account possible',
        '26:57 reads CustomObject:invoice__c possible',
        ...glow('26:86'),
        ...tally('26:86'),
        ...numbered(glows + tallies).map(() => '26:86 reads null probable'),
        '26:86 reads CustomObject:account possible',
        '26:86 reads CustomObject:invoice__c possible',
        '26:116 reads CustomObject:account probable',
        '26:116 reads CustomObject:invoice__c probable',
      ]),
    );
    expect(found.filter((one) => !one.startsWith('mantel#method:'))).toEqual([]);
  });

  it('follows each text of two long lists in one query, and two fields of a record by record (decision record 0220)', () => {
    // More records than make as many pairs as are held each against each, twice over: only the first and the last
    // field of each kind have a file.
    const records = 600;
    const last = String(records - 1);
    const analysis = analysed((source) => {
      source.object('Beacon__mdt', '<label>Beacon</label>');
      source.field('Beacon__mdt', 'Field__c', '<type>Text</type>');
      source.field('Beacon__mdt', 'Second__c', '<type>Text</type>');
      for (let index = 0; index < records; index += 1) {
        source.metadataRecord('Beacon', `Lamp${String(index).padStart(4, '0')}`, {
          Field__c: `Glow${String(index)}__c`,
          Second__c: `Tally${String(index)}__c`,
        });
      }
      for (const name of ['Glow0__c', `Glow${last}__c`, 'Tally0__c', `Tally${last}__c`]) {
        source.field('Invoice__c', name, '<type>Text</type>');
      }
      source.apexClass(
        'Trivet',
        code(
          'public class Trivet {',
          '    static void lists() {',
          '        List<String> first = new List<String>();',
          '        List<String> second = new List<String>();',
          '        for (Beacon__mdt row : Beacon__mdt.getAll().values()) {',
          '            first.add(row.Field__c);',
          '            second.add(row.Second__c);',
          '        }',
          "        System.debug(Database.query('SELECT ' + String.join(first, ',') + ',' + String.join(second, ',') + ' FROM Invoice__c'));",
          '    }',
          '    static void rows() {',
          '        for (Beacon__mdt row : Beacon__mdt.getAll().values())',
          "            System.debug(Database.query('SELECT ' + row.Field__c + ',' + row.Second__c + ' FROM Invoice__c'));",
          '    }',
          '}',
        ),
      );
    });
    const found = byMember(analysis);
    // Each field of both lists is read, the last as the first, beside a part that is not known where the other list
    // enters the text, which is a `possible` reference to the object of the query.
    expect(found.filter((one) => one.includes('#method:lists()') && !one.includes(' null '))).toEqual([
      'trivet#method:lists() 9:61 reads CustomField:invoice__c.glow0__c probable',
      `trivet#method:lists() 9:61 reads CustomField:invoice__c.glow${last}__c probable`,
      'trivet#method:lists() 9:61 reads CustomObject:invoice__c possible',
      'trivet#method:lists() 9:93 reads CustomField:invoice__c.tally0__c probable',
      `trivet#method:lists() 9:93 reads CustomField:invoice__c.tally${last}__c probable`,
      'trivet#method:lists() 9:93 reads CustomObject:invoice__c possible',
      'trivet#method:lists() 9:115 reads CustomObject:invoice__c probable',
    ]);
    // Two fields of one record are more pairs than are held each against each too: they go together by record
    // (decision record 0171), and nothing stands for a pair that is not made, since no record makes it.
    expect(found.filter((one) => one.includes('#method:rows()') && !one.includes(' null '))).toEqual([
      'trivet#method:rows() 13:57 reads CustomField:invoice__c.glow0__c probable',
      `trivet#method:rows() 13:57 reads CustomField:invoice__c.glow${last}__c probable`,
      'trivet#method:rows() 13:78 reads CustomField:invoice__c.tally0__c probable',
      `trivet#method:rows() 13:78 reads CustomField:invoice__c.tally${last}__c probable`,
      'trivet#method:rows() 13:97 reads CustomObject:invoice__c probable',
    ]);
    // A field no file defines is read as a name that is not resolved, once for each record and list.
    expect(found.filter((one) => one.includes(' null ')).map((one) => one.slice(0, one.indexOf(' reads')))).toEqual([
      ...Array.from({ length: records - 2 }, () => 'trivet#method:lists() 9:61'),
      ...Array.from({ length: records - 2 }, () => 'trivet#method:lists() 9:93'),
      ...Array.from({ length: records - 2 }, () => 'trivet#method:rows() 13:57'),
      ...Array.from({ length: records - 2 }, () => 'trivet#method:rows() 13:78'),
    ]);
  });

  it('puts what stands for the texts of a field beside a text of a record that holds nothing in the field (decision record 0220)', () => {
    // A list of the texts of a field, and the field of each record again beside it, on the object the record names.
    // The record `Odd` names an object of its own and holds nothing in the field.
    const read = (records: number): string[] => {
      const last = String(records - 1);
      const analysis = analysed((source) => {
        source.object('Beacon__mdt', '<label>Beacon</label>');
        source.field('Beacon__mdt', 'Field__c', '<type>Text</type>');
        source.field('Beacon__mdt', 'Home__c', '<type>Text</type>');
        for (let index = 0; index < records; index += 1) {
          source.metadataRecord('Beacon', `Lamp${String(index).padStart(4, '0')}`, {
            Field__c: `Glow${String(index)}__c`,
            Home__c: 'Invoice__c',
          });
        }
        source.metadataRecord('Beacon', 'Odd', { Home__c: 'Wick__c' });
        source.field('Invoice__c', 'Glow0__c', '<type>Text</type>');
        source.field('Invoice__c', `Glow${last}__c`, '<type>Text</type>');
        source.field('Wick__c', 'Glow0__c', '<type>Text</type>');
        source.apexClass(
          'Sconce',
          code(
            'public class Sconce {',
            '    static void each() {',
            '        List<String> names = new List<String>();',
            '        for (Beacon__mdt row : Beacon__mdt.getAll().values()) names.add(row.Field__c);',
            '        for (Beacon__mdt row : Beacon__mdt.getAll().values())',
            "            System.debug(Database.query('SELECT ' + String.join(names, ',') + ',' + row.Field__c + ' FROM ' + row.Home__c));",
            '    }',
            '}',
          ),
        );
      });
      return byMember(analysis).filter((one) => one.includes('#method:each()'));
    };
    const named = (lines: readonly string[]): string[] => lines.filter((one) => !one.includes(' null '));
    const notResolved = (lines: readonly string[]): string[] =>
      lines.filter((one) => one.includes(' null ')).map((one) => one.slice(0, one.indexOf(' reads')));
    // Few records are held each against each: no text is made of the list, the field of one record and the object of
    // another, so nothing is read on the object of the record that holds nothing in the field.
    const few = read(5);
    expect(named(few)).toEqual([
      'sconce#method:each() 6:65 reads CustomField:invoice__c.glow0__c probable',
      'sconce#method:each() 6:65 reads CustomField:invoice__c.glow4__c probable',
      'sconce#method:each() 6:89 reads CustomField:invoice__c.glow0__c probable',
      'sconce#method:each() 6:89 reads CustomField:invoice__c.glow4__c probable',
      'sconce#method:each() 6:115 reads CustomObject:invoice__c probable',
    ]);
    expect(notResolved(few)).toEqual([
      ...Array.from({ length: 3 }, () => 'sconce#method:each() 6:65'),
      ...Array.from({ length: 3 }, () => 'sconce#method:each() 6:89'),
    ]);
    // More pairs than are held each against each: each text of the list goes beside what stands for the texts of the
    // field, which is under no condition on the record, and so with the object of the record that holds nothing in
    // the field too. The names of the list are read on that object, with a `possible` reference to it where the field
    // stands. Each with each reads nothing there. The code makes that text when it runs, with `null` where the field
    // stands.
    const many = read(40);
    expect(named(many)).toEqual([
      'sconce#method:each() 6:65 reads CustomField:invoice__c.glow0__c probable',
      'sconce#method:each() 6:65 reads CustomField:invoice__c.glow39__c probable',
      'sconce#method:each() 6:65 reads CustomField:wick__c.glow0__c probable',
      'sconce#method:each() 6:65 reads CustomObject:invoice__c possible',
      'sconce#method:each() 6:89 reads CustomField:invoice__c.glow0__c probable',
      'sconce#method:each() 6:89 reads CustomField:invoice__c.glow39__c probable',
      'sconce#method:each() 6:89 reads CustomObject:invoice__c possible',
      'sconce#method:each() 6:89 reads CustomObject:wick__c possible',
      'sconce#method:each() 6:115 reads CustomObject:invoice__c probable',
      'sconce#method:each() 6:115 reads CustomObject:wick__c probable',
    ]);
    // The fields no file defines: those of the list on either object, and those of the field on the first.
    expect(notResolved(many)).toEqual([
      ...Array.from({ length: 38 + 39 }, () => 'sconce#method:each() 6:65'),
      ...Array.from({ length: 38 }, () => 'sconce#method:each() 6:89'),
    ]);
  });

  it('follows the first texts of more records than are followed, as before (decision record 0220)', () => {
    const analysis = analysed((source) => {
      source.object('Beacon__mdt', '<label>Beacon</label>');
      source.field('Beacon__mdt', 'Field__c', '<type>Text</type>');
      for (let index = 0; index < MOST_HELD + 1; index += 1) {
        source.metadataRecord('Beacon', `Lamp${String(index).padStart(4, '0')}`, {
          Field__c: `Glow${String(index)}__c`,
        });
      }
      source.field('Invoice__c', 'Glow0__c', '<type>Text</type>');
      source.field('Invoice__c', `Glow${String(MOST_HELD - 1)}__c`, '<type>Text</type>');
      source.field('Invoice__c', `Glow${String(MOST_HELD)}__c`, '<type>Text</type>');
      source.apexClass(
        'Fender',
        code(
          'public class Fender {',
          '    static void read(Invoice__c rec) {',
          '        for (Beacon__mdt row : Beacon__mdt.getAll().values()) System.debug(rec.get(row.Field__c));',
          '    }',
          '}',
        ),
      );
    });
    // The fields that a file defines, of those of the first records, and a part that is not known for the others.
    expect(byMember(analysis).filter((one) => !one.includes(' null '))).toEqual([
      'fender#method:read(invoice__c) 3:88 reads CustomField:invoice__c.glow0__c probable',
      `fender#method:read(invoice__c) 3:88 reads CustomField:invoice__c.glow${String(MOST_HELD - 1)}__c probable`,
      'fender#method:read(invoice__c) 3:88 reads CustomObject:invoice__c possible',
    ]);
  });

  it('lets a map of texts to lists go where the code can change a list of it unseen (decision record 0217)', () => {
    const analysis = analysed((source) => {
      source.object('Pick__mdt', '<label>Pick</label>');
      source.field('Pick__mdt', 'Target__c', '<type>Text</type>');
      source.field('Pick__mdt', 'Field__c', '<type>Text</type>');
      source.metadataRecord('Pick', 'Due', { Target__c: 'Invoice__c', Field__c: 'Amount__c' });
      source.metadataRecord('Pick', 'Firm', { Target__c: 'Account', Field__c: 'Name' });
      source.apexClass(
        'Kiln',
        code(
          'public class Kiln {',
          "    static final String Q = ' FROM Invoice__c';",
          '    static Boolean isEmpty(Map<String, List<String>> m) { return m.isEmpty(); }',
          '    static List<String> get(Map<String, List<String>> m) { return m.values()[0]; }',
          '    Map<String, List<String>> fresh() {',
          "        return new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          '    }',
          '    void byClass() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          '        Kiln.isEmpty(m);',
          "        Kiln.get(m).add('Status__c');",
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void cast() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          "        List<String> l = ((Map<String, List<String>>) m).get('Invoice__c');",
          "        l.add('Status__c');",
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void either(Boolean flag) {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          '        Map<String, List<String>> other = fresh();',
          "        List<String> l = (flag ? m : other).get('Invoice__c');",
          "        l.add('Status__c');",
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void orPut(Boolean flag) {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          "        Boolean b = flag || m.put('Invoice__c', new List<String>()) == null;",
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void putItems() {',
          '        Map<String, List<String>> m = new Map<String, List<String>>();',
          "        m.put('Invoice__c', new List<String>{ 'Status__c' });",
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void replaced() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          "        m.get('Invoice__c').add('Status__c');",
          "        m.put('Invoice__c', new List<String>());",
          "        m.get('Invoice__c').add('Account__c');",
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void anyKey(String key) {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          '        m.put(key, new List<String>());',
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void cased() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' }, 'INVOICE__C' => new List<String>() };",
          "        m.get('INVOICE__C').add('Status__c');",
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          "        Database.query('SELECT ' + String.join(m.get('INVOICE__C'), ', ') + Q);",
          '    }',
          '    void values() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          "        for (List<String> l : m.values()) l.add('Status__c');",
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void removed() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          "        m.remove('Invoice__c');",
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void putAll() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          '        m.putAll(fresh());',
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void reassigned() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          '        m = fresh();',
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void twoLoops() {',
          '        Map<String, List<String>> m = new Map<String, List<String>>();',
          '        List<Pick__mdt> picks = [SELECT Target__c, Field__c FROM Pick__mdt];',
          '        for (Pick__mdt p : picks) m.put(p.Target__c, new List<String>());',
          '        for (Pick__mdt q : picks) m.get(q.Target__c).add(q.Field__c);',
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void keyBefore() {',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>(), 'Account' => new List<String>() };",
          '        String key;',
          '        for (Pick__mdt p : [SELECT Target__c, Field__c FROM Pick__mdt]) {',
          '            key = p.Target__c;',
          '            m.get(key).add(p.Field__c);',
          '        }',
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void addFirst() {',
          '        Map<String, List<String>> m = new Map<String, List<String>>();',
          '        for (Pick__mdt p : [SELECT Target__c, Field__c FROM Pick__mdt]) {',
          '            if (m.containsKey(p.Target__c)) m.get(p.Target__c).add(p.Field__c);',
          "            else m.put(p.Target__c, new List<String>{ 'Id' });",
          '        }',
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void addFirstKnown(Integer n) {',
          '        Map<String, List<String>> m = new Map<String, List<String>>();',
          '        Integer i = 0;',
          '        while (i < n) {',
          "            if (i > 0) m.get('Invoice__c').add('Status__c');",
          "            else m.put('Invoice__c', new List<String>{ 'Amount__c' });",
          '            i++;',
          '        }',
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void shadowed() {',
          '        if (true) {',
          '            Map<String, List<String>> kiln = new Map<String, List<String>>();',
          '            kiln.size();',
          '        }',
          "        Map<String, List<String>> m = new Map<String, List<String>>{ 'Invoice__c' => new List<String>{ 'Amount__c' } };",
          "        Kiln.get(m).add('Status__c');",
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void inCondition() {',
          '        Map<String, Set<String>> m = new Map<String, Set<String>>();',
          "        while (!m.containsKey('Invoice__c') || m.get('Invoice__c').add('Status__c')) {",
          "            m.put('Invoice__c', new Set<String>{ 'Amount__c' });",
          '        }',
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '    void addedOnce() {',
          '        Map<String, List<String>> m = new Map<String, List<String>>();',
          '        for (Pick__mdt p : [SELECT Target__c, Field__c FROM Pick__mdt]) {',
          '            if (m.containsKey(p.Target__c)) m.get(p.Target__c).add(p.Field__c);',
          '            else m.put(p.Target__c, new List<String>());',
          '        }',
          "        m.put('Invoice__c', new List<String>{ 'Status__c' });",
          '        for (Pick__mdt q : [SELECT Target__c, Field__c FROM Pick__mdt]) {',
          "            if (m.containsKey('Contact')) m.get('Contact').add(q.Field__c);",
          "            else m.put('Contact', new List<String>());",
          '        }',
          "        Database.query('SELECT ' + String.join(m.get('Invoice__c'), ', ') + Q);",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // What an `add` in a loop that finds no list puts in a later list is added once: not again by a later loop,
      // after `put` replaced the list.
      'kiln#method:addedonce() 131:48 reads CustomField:invoice__c.status__c probable',
      'kiln#method:addedonce() 136:77 reads CustomObject:invoice__c probable',
      // An `add` in a loop that finds no list of its key: a later round finds the list that the `put` after it gives.
      'kiln#method:addfirst() 97:50 reads CustomField:invoice__c.amount__c probable',
      'kiln#method:addfirst() 97:77 reads CustomObject:invoice__c probable',
      'kiln#method:addfirstknown(integer) 103:49 reads CustomField:invoice__c.status__c probable',
      'kiln#method:addfirstknown(integer) 104:57 reads CustomField:invoice__c.amount__c probable',
      'kiln#method:addfirstknown(integer) 107:77 reads CustomObject:invoice__c probable',
      // A key that is not known can be any key.
      'kiln#method:anykey(string) 47:50 reads CustomObject:invoice__c possible',
      'kiln#method:anykey(string) 47:77 reads CustomObject:invoice__c probable',
      // A map handed to a method, also by the name of the class, and a list that a `get` of it gives where a cast or a
      // condition stands around it, can change unseen: the map is let go.
      'kiln#method:byclass() 12:50 reads CustomObject:invoice__c possible',
      'kiln#method:byclass() 12:77 reads CustomObject:invoice__c probable',
      // A key counts the case of its letters.
      'kiln#method:cased() 50:105 reads CustomField:invoice__c.amount__c probable',
      'kiln#method:cased() 51:34 reads CustomField:invoice__c.status__c probable',
      'kiln#method:cased() 52:77 reads CustomObject:invoice__c probable',
      'kiln#method:cased() 53:77 reads CustomObject:invoice__c probable',
      'kiln#method:cast() 18:50 reads CustomObject:invoice__c possible',
      'kiln#method:cast() 18:77 reads CustomObject:invoice__c probable',
      'kiln#method:either(boolean) 25:50 reads CustomObject:invoice__c possible',
      'kiln#method:either(boolean) 25:77 reads CustomObject:invoice__c probable',
      // The condition of a `while` runs before each round.
      'kiln#method:incondition() 120:73 reads CustomField:invoice__c.status__c probable',
      'kiln#method:incondition() 121:51 reads CustomField:invoice__c.amount__c probable',
      'kiln#method:incondition() 123:77 reads CustomObject:invoice__c probable',
      // A key that a variable declared before the loop holds is no longer bound to the record of the round: the field
      // of each record goes in the list of each key, which is too much, never too little.
      'kiln#method:keybefore() 89:50 reads CustomField:invoice__c.amount__c probable',
      'kiln#method:keybefore() 89:50 reads CustomField:invoice__c.name probable',
      'kiln#method:keybefore() 89:77 reads CustomObject:invoice__c probable',
      // A `put` that is no statement of its own may not run, and what it gives can be kept.
      'kiln#method:orput(boolean) 30:50 reads CustomObject:invoice__c possible',
      'kiln#method:orput(boolean) 30:77 reads CustomObject:invoice__c probable',
      // `putAll`, `remove`, `values()` and an assignment to the name let the map go.
      'kiln#method:putall() 68:50 reads CustomObject:invoice__c possible',
      'kiln#method:putall() 68:77 reads CustomObject:invoice__c probable',
      // A list the code writes out, with its items, which `put` gives the key.
      'kiln#method:putitems() 34:48 reads CustomField:invoice__c.status__c probable',
      'kiln#method:putitems() 35:77 reads CustomObject:invoice__c probable',
      'kiln#method:reassigned() 73:50 reads CustomObject:invoice__c possible',
      'kiln#method:reassigned() 73:77 reads CustomObject:invoice__c probable',
      'kiln#method:removed() 63:50 reads CustomObject:invoice__c possible',
      'kiln#method:removed() 63:77 reads CustomObject:invoice__c probable',
      // `put` of a key the code knows replaces its list.
      'kiln#method:replaced() 41:34 reads CustomField:invoice__c.account__c probable',
      'kiln#method:replaced() 42:77 reads CustomObject:invoice__c probable',
      // The name of the class is no map that a block the code left declares.
      'kiln#method:shadowed() 116:50 reads CustomObject:invoice__c possible',
      'kiln#method:shadowed() 116:77 reads CustomObject:invoice__c probable',
      // A key that one loop gives a list and another fills, each from the record of its round.
      'kiln#method:twoloops() 80:50 reads CustomField:invoice__c.amount__c probable',
      'kiln#method:twoloops() 80:77 reads CustomObject:invoice__c probable',
      'kiln#method:values() 58:50 reads CustomObject:invoice__c possible',
      'kiln#method:values() 58:77 reads CustomObject:invoice__c probable',
    ]);
  });

  it('reads a record that a method is handed the name of at each call, and what a method gives of any record', () => {
    const analysis = analysed((source) => {
      rules(source);
      source.fieldSet('Invoice__c', 'Summary', ['Amount__c']);
      source.fieldSet('Invoice__c', 'Other', ['Status__c']);
      source.apexClass(
        'Lookup',
        code(
          'public class Lookup {',
          '    static Rule__mdt rule(String name) { return Rule__mdt.getInstance(name); }',
          '    static Schema.FieldSet fieldSet(String name) {',
          '        return Schema.SObjectType.Invoice__c.fieldSets.getMap().get(name);',
          '    }',
          '    static String fieldOf(String name) { return Rule__mdt.getInstance(name).Field__c; }',
          "    static Rule__mdt orLate(String name) { return Rule__mdt.getInstance(name != null ? name : 'Late'); }",
          '    static Schema.FieldSet orSummary(String name) {',
          "        return Schema.SObjectType.Invoice__c.fieldSets.getMap().get(name != null ? name : 'Summary');",
          '    }',
          "    static Rule__mdt prefixed(String name) { return Rule__mdt.getInstance('La' + name); }",
          '    static Schema.FieldSet prefixedSet(String name) {',
          "        return Schema.SObjectType.Invoice__c.fieldSets.getMap().get('Sum' + name);",
          '    }',
          '    static Schema.FieldSet mixed(Invoice__c inv, String name) {',
          '        return Schema.SObjectType.Invoice__c.fieldSets.getMap().get(inv.Status__c + name);',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'LookupCaller',
        code(
          'public class LookupCaller {',
          '    void m(Invoice__c inv) {',
          "        Lookup.rule('Late');",
          "        Lookup.fieldSet('Summary');",
          "        inv.get(Lookup.fieldOf('Open'));",
          "        Lookup.orLate('Open');",
          "        Lookup.orSummary('Other');",
          "        Lookup.prefixed('te');",
          "        Lookup.prefixedSet('mary');",
          "        Lookup.mixed(inv, 'Other');",
          '    }',
          '}',
        ),
      );
    });
    expect(byMember(analysis)).toEqual([
      // What a method names itself beside what a call hands it is the method's, once, and so is what it does not know
      // itself in front of what a call hands it.
      'lookup#method:mixed(invoice__c,string) 16:73 reads CustomObject:invoice__c possible',
      'lookup#method:orlate(string) 7:96 references CustomMetadata:rule.late probable',
      'lookup#method:orsummary(string) 9:92 reads CustomField:invoice__c.amount__c probable',
      'lookup#method:orsummary(string) 9:92 references FieldSet:invoice__c.summary probable',
      // The record and the field set a call names are the caller's, where the call names them.
      'lookupcaller#method:m(invoice__c) 3:22 references CustomMetadata:rule.late probable',
      'lookupcaller#method:m(invoice__c) 4:26 reads CustomField:invoice__c.amount__c probable',
      'lookupcaller#method:m(invoice__c) 4:26 references FieldSet:invoice__c.summary probable',
      // What a method gives back of a record it is handed the name of is what any record of the type holds.
      'lookupcaller#method:m(invoice__c) 5:24 reads CustomField:invoice__c.amount__c probable',
      'lookupcaller#method:m(invoice__c) 5:24 reads CustomField:invoice__c.status__c probable',
      'lookupcaller#method:m(invoice__c) 5:33 references CustomMetadata:rule.open probable',
      'lookupcaller#method:m(invoice__c) 6:24 references CustomMetadata:rule.open probable',
      'lookupcaller#method:m(invoice__c) 7:27 reads CustomField:invoice__c.status__c probable',
      'lookupcaller#method:m(invoice__c) 7:27 references FieldSet:invoice__c.other probable',
      // A name that the characters of a call and of the method make is the caller's, where the call stands.
      'lookupcaller#method:m(invoice__c) 8:16 references CustomMetadata:rule.late probable',
      'lookupcaller#method:m(invoice__c) 9:16 reads CustomField:invoice__c.amount__c probable',
      'lookupcaller#method:m(invoice__c) 9:16 references FieldSet:invoice__c.summary probable',
    ]);
  });

  it('reads a field set that the code names, with the fields it holds, where the code names it', () => {
    const analysis = analysed((source) => {
      source.fieldSet('Invoice__c', 'Summary', ['Amount__c', 'Account__r.Name'], ['Status__c']);
      source.apexClass(
        'Sets',
        code(
          'public class Sets {',
          '    void byName() {',
          "        Schema.FieldSet one = Schema.SObjectType.Invoice__c.fieldSets.getMap().get('Summary');",
          "        Schema.FieldSet two = Schema.SObjectType.Invoice__c.fieldSets.getMap().get('summary');",
          '    }',
          '    void byToken() {',
          '        List<Schema.FieldSetMember> members = Schema.SObjectType.Invoice__c.FieldSets.Summary.getFields();',
          '    }',
          '    void described(String name) {',
          '        Map<String, Schema.FieldSet> sets = Invoice__c.SObjectType.getDescribe().fieldSets.getMap();',
          '        sets.get(name);',
          "        sets.get('Gone');",
          '    }',
          '    void unknownObject(String objectName, String name) {',
          "        Schema.getGlobalDescribe().get(objectName).getDescribe().fieldSets.getMap().get('Summary');",
          '        Schema.getGlobalDescribe().get(objectName).getDescribe().fieldSets.getMap().get(name);',
          '        Schema.FieldSet one = Schema.getGlobalDescribe().get(objectName).getDescribe().fieldSets.Summary;',
          '    }',
          '}',
        ),
      );
    });
    expect([...said(analysis, new Set(['text', 'token'])), ...warned(analysis.issues)]).toEqual([
      // The fields the field set holds, not those it offers, are read where the code names it, also through a
      // relationship, whichever case its name has.
      '3:50 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '3:85 reads CustomField:account.name [Name] text probable external',
      '3:85 reads CustomField:invoice__c.account__c [Account__r] text probable resolved',
      '3:85 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '3:85 references FieldSet:invoice__c.summary [Summary] text probable resolved',
      '4:50 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '4:85 reads CustomField:account.name [Name] text probable external',
      '4:85 reads CustomField:invoice__c.account__c [Account__r] text probable resolved',
      '4:85 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '4:85 references FieldSet:invoice__c.summary [summary] text probable resolved',
      // A field set named as a token is referred to as a token. What it holds are names in texts.
      '7:66 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '7:87 reads CustomField:account.name [Name] text probable external',
      '7:87 reads CustomField:invoice__c.account__c [Account__r] text probable resolved',
      '7:87 reads CustomField:invoice__c.amount__c [Amount__c] text probable resolved',
      '7:87 references FieldSet:invoice__c.summary [Summary] token confirmed resolved',
      // A name that is not known, and a field set the snapshot does not hold, read fields of the object.
      '10:45 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '11:18 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '12:19 reads CustomObject:invoice__c [Invoice__c] text possible resolved',
      '12:19 references null [Gone] text probable unresolved of Invoice__c',
      // Of an object nothing says, a field set is not followed: by a name in a text, by one that is not known, and by
      // a token.
      'PATH_NOT_FOLLOWED 15:40 {"notFollowed":[],"endsAt":"object","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 15:90 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 16:40 {"notFollowed":[],"endsAt":"object","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 16:89 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 17:62 {"notFollowed":[],"endsAt":"object","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 17:98 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
    ]);
  });

  it('reads every record where a way of a branch is of no known type, and a map of records as a map', () => {
    const analysis = analysed((source) => {
      rules(source);
      source.object('Other__mdt', '<label>Other</label>');
      source.field('Other__mdt', 'Field__c', '<type>Text</type>');
      source.apexClass(
        'Branches',
        code(
          'public class Branches {',
          '    static void process(Map<String, Rule__mdt> rules) {}',
          '    static void process(List<String> names) {}',
          '    void m(Invoice__c inv, Boolean flag, pkg.Provider p) {',
          "        Rule__mdt a = flag ? Rule__mdt.getInstance('Open') : p.rule();",
          '        inv.get(a.Field__c);',
          "        Rule__mdt b = flag ? p.rule() : Rule__mdt.getInstance('Open');",
          '        inv.get(b.Field__c);',
          "        Rule__mdt c = Rule__mdt.getInstance('Open') ?? p.rule();",
          '        inv.get(c.Field__c);',
          "        Rule__mdt twice = Rule__mdt.getInstance('Open');",
          "        twice = Rule__mdt.getInstance('Late');",
          '        inv.get(twice.Field__c);',
          '        inv.get(Rule__mdt.getInstance(null).Field__c);',
          "        inv.get(Rule__mdt.getInstance('Late').Kind__c);",
          "        inv.get(Other__mdt.getInstance('Any').Field__c);",
          '        process(Rule__mdt.getAll());',
          '        sets(Schema.SObjectType.Invoice__c.fieldSets.getMap());',
          '    }',
          '    static void sets(Map<String, Schema.FieldSet> sets) {}',
          '    static void sets(List<String> names) {}',
          '}',
        ),
      );
    });
    expect([...byMember(analysis), ...said(analysis, new Set(['call']))]).toEqual([
      // A way of a branch that is of no known type can be any record, in either order and with `??`.
      'branches#method:m(invoice__c,boolean,pkg.provider) 5:53 references CustomMetadata:rule.open probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 6:19 reads CustomField:invoice__c.amount__c probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 6:19 reads CustomField:invoice__c.status__c probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 7:64 references CustomMetadata:rule.open probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 8:19 reads CustomField:invoice__c.amount__c probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 8:19 reads CustomField:invoice__c.status__c probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 9:46 references CustomMetadata:rule.open probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 10:19 reads CustomField:invoice__c.amount__c probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 10:19 reads CustomField:invoice__c.status__c probable',
      // A local assigned twice keeps its declared type: any record. `null` names none.
      'branches#method:m(invoice__c,boolean,pkg.provider) 11:50 references CustomMetadata:rule.open probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 12:40 references CustomMetadata:rule.late probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 13:23 reads CustomField:invoice__c.amount__c probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 13:23 reads CustomField:invoice__c.status__c probable',
      // A picklist holds no text that is read, and a type the snapshot holds no record of gives none.
      'branches#method:m(invoice__c,boolean,pkg.provider) 15:40 references CustomMetadata:rule.late probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 15:47 reads CustomObject:invoice__c possible',
      'branches#method:m(invoice__c,boolean,pkg.provider) 16:41 references null probable',
      'branches#method:m(invoice__c,boolean,pkg.provider) 16:47 reads CustomObject:invoice__c possible',
      // The map of `getAll()` is a map of records by their names, and that of field sets a map of field sets.
      '17:9 calls ApexClass:branches#method:process(map<string,rule__mdt>) [process] call confirmed resolved',
      '18:9 calls ApexClass:branches#method:sets(map<string,schema.fieldset>) [sets] call confirmed resolved',
    ]);
  });

  it('reads what a method makes of an empty text that a call hands it, and the field sets of a map', () => {
    const analysis = analysed((source) => {
      rules(source);
      source.fieldSet('Invoice__c', 'Summary', ['Amount__c']);
      source.apexClass(
        'Empty',
        code(
          'public class Empty {',
          "    static Object lit(Invoice__c inv, String prefix) { return inv.get(prefix + 'Amount__c'); }",
          '    static Object held(Invoice__c inv, String prefix) {',
          "        return inv.get(prefix + Rule__mdt.getInstance('Open').Field__c);",
          '    }',
          '    void sets() {',
          '        Map<String, Schema.FieldSet> all = Schema.SObjectType.Invoice__c.fieldSets.getMap();',
          '        for (Schema.FieldSet one : all.values()) one.getFields();',
          "        all.get('');",
          "        all.get('No such set');",
          '        all.keySet();',
          '        Schema.FieldSet gone = Schema.SObjectType.Invoice__c.fieldSets.Gone;',
          '    }',
          '}',
        ),
      );
      source.apexClass(
        'EmptyCaller',
        code(
          'public class EmptyCaller {',
          '    void m(Invoice__c inv) {',
          "        Empty.lit(inv, '');",
          "        Empty.held(inv, '');",
          '    }',
          '}',
        ),
      );
    });
    expect([...byMember(analysis), ...said(analysis, new Set(['token']))]).toEqual([
      // The method names the record itself.
      'empty#method:held(invoice__c,string) 4:56 references CustomMetadata:rule.open probable',
      // Every field set of a map can be read. A known text that is no name names none, and the names of the field
      // sets are no field set.
      'empty#method:sets() 8:40 reads CustomObject:invoice__c possible',
      // A field set the snapshot does not hold, named by a token.
      'empty#method:sets() 12:72 reads CustomObject:invoice__c possible',
      // A name the method makes of an empty text that a call hands it is the caller's, where the call stands.
      'emptycaller#method:m(invoice__c) 3:15 reads CustomField:invoice__c.amount__c probable',
      'emptycaller#method:m(invoice__c) 4:15 reads CustomField:invoice__c.status__c probable',
      '4:33 references CustomObject:rule__mdt [Rule__mdt] token confirmed resolved',
      '7:63 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '12:51 references CustomObject:invoice__c [Invoice__c] token confirmed resolved',
      '12:72 references null [Gone] token probable unresolved of Invoice__c',
    ]);
  });

  it('says which step found each name of a text, and which warnings a text leads to', () => {
    const analysis = analysed((source) => {
      rules(source);
      source.fieldSet('Invoice__c', 'Summary', ['Amount__c']);
      source.apexClass(
        'Steps',
        code(
          'public class Steps {',
          "    static final String FIELD = 'Amount__c';",
          "    static String given() { return 'Status__c'; }",
          '    static Object take(Invoice__c inv, String f) { return inv.get(f); }',
          '    void written(Invoice__c inv) {',
          "        inv.get('Amount__c');",
          "        String local = 'Status__c';",
          '        inv.get(local);',
          "        Database.query('SELECT Amount__c FROM Invoice__c');",
          "        Type.forName('Steps');",
          '    }',
          '    void built(Invoice__c inv, Boolean flag) {',
          "        inv.get('Amount' + '__c');",
          '        inv.get(FIELD);',
          '        inv.get(given());',
          "        take(inv, 'Amount__c');",
          "        inv.get(flag ? 'Amount__c' : 'Status__c');",
          '    }',
          '    void held(Invoice__c inv) {',
          "        inv.get(Rule__mdt.getInstance('Late').Field__c);",
          "        Database.query('SELECT ' + Rule__mdt.getInstance('Open').Field__c + ' FROM Invoice__c');",
          "        take(inv, Rule__mdt.getInstance('Late').Field__c);",
          "        Schema.SObjectType.Invoice__c.fieldSets.getMap().get('Summary');",
          '        Schema.SObjectType.Invoice__c.FieldSets.Summary.getFields();',
          '        inv.get(rule());',
          '    }',
          "    static String rule() { return Rule__mdt.getInstance('Late').Field__c; }",
          '    void unknown(Invoice__c inv, String any, List<SObject> rows, Task t) {',
          "        Database.query('SELECT ' + any + ' FROM Invoice__c');",
          '        Database.query(any);',
          "        Schema.getGlobalDescribe().get(any).getDescribe().fieldSets.getMap().get('Summary');",
          '        insert rows;',
          '        SObject what = t.What;',
          '        Object name = what.Name;',
          "        Object subject = what.get('Subject');",
          '        SObject who = t.Who;',
          "        Object title = who.get('Title');",
          '        Object called = who.Name;',
          '        SObject same = t.What;',
          '        Object one = same.Name;',
          "        Object two = same.get('Name');",
          "        Database.query('SELECT Guess__r.Name FROM Account');",
          '    }',
          '    void mixed(Invoice__c inv) {',
          "        inv.getSObject('Account' + '__r');",
          "        inv.getSObject('Account__r');",
          "        Schema.SObjectType.Invoice__c.fields.getMap().get('Amount' + '__c');",
          "        Schema.SObjectType.Invoice__c.fields.getMap().get('Amount__c');",
          "        Schema.getGlobalDescribe().get('Invoice' + '__c');",
          "        Schema.getGlobalDescribe().get('Invoice__c');",
          "        Type.forName('Ste' + 'ps');",
          "        String cls = 'Steps';",
          '        Type.forName(cls);',
          "        Type.forName('Ste' + 'ps');",
          '    }',
          '}',
        ),
      );
    });
    const stepped = [
      ...analysis.components
        .filter((one) => isApex(one.key))
        .flatMap((one) => one.references)
        .filter((one) => viaOf(one) === 'text')
        .map(
          (one) =>
            `${String(one.location?.line)}:${String(one.location?.column)} ${one.kind} ${String(one.to)} ${one.confidence} ${JSON.stringify(one.attrs?.['step'])}`,
        ),
      ...warned(analysis.issues),
    ];
    expect(stepped).toEqual([
      // A text the code builds of more than one literal, a constant, a text a method gives back and a text a call
      // hands a method are built, also where the parts are literals.
      '13:18 reads CustomField:invoice__c.amount__c probable "built"',
      '14:17 reads CustomField:invoice__c.amount__c probable "built"',
      '15:17 reads CustomField:invoice__c.status__c probable "built"',
      '16:20 reads CustomField:invoice__c.amount__c probable "built"',
      // Each way of a branch that is one literal is written.
      '17:25 reads CustomField:invoice__c.amount__c probable "written"',
      '17:39 reads CustomField:invoice__c.status__c probable "written"',
      // A name that a field of a record of custom metadata holds is of metadata where the code reads the field, also
      // in a query and in a text a call hands a method. The name of the record is written.
      '20:40 references CustomMetadata:rule.late probable "written"',
      '20:47 reads CustomField:invoice__c.amount__c probable "metadata"',
      '21:59 references CustomMetadata:rule.open probable "written"',
      '21:66 reads CustomField:invoice__c.status__c probable "metadata"',
      '21:84 reads CustomObject:invoice__c probable "built"',
      '22:42 references CustomMetadata:rule.late probable "written"',
      '22:49 reads CustomField:invoice__c.amount__c probable "metadata"',
      // The fields a field set shows are of metadata, whether a text or a token names the field set.
      '23:63 reads CustomField:invoice__c.amount__c probable "metadata"',
      '23:63 references FieldSet:invoice__c.summary probable "written"',
      '24:49 reads CustomField:invoice__c.amount__c probable "metadata"',
      // So is a text of metadata that a method gives back, where the code uses it.
      '25:17 reads CustomField:invoice__c.amount__c probable "metadata"',
      // Each text has its own step, also one after another of the other step: a relationship, a field of a describe,
      // an object of the org and a class.
      '45:25 reads CustomField:invoice__c.account__c probable "built"',
      '46:25 reads CustomField:invoice__c.account__c probable "written"',
      '47:60 references CustomField:invoice__c.amount__c probable "built"',
      '48:60 references CustomField:invoice__c.amount__c probable "written"',
      '49:41 references CustomObject:invoice__c probable "built"',
      '50:41 references CustomObject:invoice__c probable "written"',
      '51:23 uses-type ApexClass:steps probable "built"',
      '52:23 uses-type ApexClass:steps probable "written"',
      '54:23 uses-type ApexClass:steps probable "built"',
      '27:58 references CustomMetadata:rule.late probable "written"',
      // A part that is not known is a possible reference, which the analysis counts apart.
      '29:36 reads CustomObject:invoice__c possible "built"',
      '29:49 reads CustomObject:invoice__c probable "built"',
      '42:32 reads null probable "written"',
      '42:51 reads CustomObject:account probable "written"',
      // A class that `Type.forName` is given as a literal is written, and so is a literal of a variable or a query.
      '10:23 uses-type ApexClass:steps probable "written"',
      '6:18 reads CustomField:invoice__c.amount__c probable "written"',
      '7:25 reads CustomField:invoice__c.status__c probable "written"',
      '9:32 reads CustomField:invoice__c.amount__c probable "written"',
      '9:47 reads CustomObject:invoice__c probable "written"',
      // A path that a text leads to and is not followed says so, and DML on records of no known object does not.
      'PATH_NOT_FOLLOWED 30:24 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 31:40 {"notFollowed":[],"endsAt":"object","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 31:83 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 32:9 {"op":"insert","notFollowed":[],"endsAt":"object","origin":"parser:apex"}',
      // A warning that a name of a text and a name of the code meet at says so, whichever comes first, also where the
      // text adds no name to it.
      'PATH_NOT_FOLLOWED 33:26 {"relationship":"What","notFollowed":["Name","Subject"],"endsAt":"field","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 36:25 {"relationship":"Who","notFollowed":["Title","Name"],"endsAt":"field","origin":"parser:apex","via":"text"}',
      'PATH_NOT_FOLLOWED 39:26 {"relationship":"What","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex","via":"text"}',
      // Another warning of a text does not.
      'RELATIONSHIP_GUESSED 42:32 {"relationship":"Guess__r","object":"Account","field":"Guess__c"}',
      'PATH_NOT_FOLLOWED 42:32 {"relationship":"Guess__r","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex","via":"text"}',
    ]);
    // A reference of another way has no step.
    expect(
      analysis.components
        .flatMap((one) => one.references)
        .filter((one) => viaOf(one) !== 'text' && one.attrs?.['step'] !== undefined),
    ).toEqual([]);
    // The analysis counts them: a name of each step, and the possible references and the paths of texts apart.
    expect(analysis.work.find((row) => row.origin === 'parser:apex')?.texts).toEqual({
      written: 18,
      metadata: 6,
      built: 11,
      possible: 1,
      pathsNotFollowed: 7,
    });
  });

  it('takes the step of a name from the characters of its own text, whatever the code reads in between', () => {
    const analysis = analysed((source) => {
      rules(source);
      source.metadataRecord('Rule', 'Pre', { Field__c: 'Status' });
      source.metadataRecord('Rule', 'Suf', { Field__c: '__c' });
      source.metadataRecord('Rule', 'Fmt', { Field__c: 'SELECT Amount__c FROM {0}' });
      source.apexClass('Aaa', code('public class Aaa {', '    void a() { String s = Held.q(); }', '}'));
      source.apexClass(
        'Held',
        code(
          'public class Held {',
          "    static final String Q = 'SELECT Field__c, Label__c FROM Rule__mdt';",
          "    static final String KIND = Rule__mdt.getInstance('Late').Field__c;",
          "    static final String TERM = Rule__mdt.getInstance('Open').Field__c;",
          "    public static String q() { Database.query('SELECT Field__c, Label__c FROM Rule__mdt'); return ''; }",
          '    void constant() { Database.query(Q); }',
          '    void bound() {',
          "        String q = 'SELECT Amount__c FROM Invoice__c';",
          "        q += ' WHERE Status__c = :KIND';",
          '        Database.query(q);',
          '    }',
          '    void searched(String more) {',
          "        Search.query('FIND :TERM IN ALL FIELDS RETURNING Invoice__c(Amount__c)' + more);",
          '    }',
          '    void joined(Invoice__c inv) {',
          "        inv.get(Rule__mdt.getInstance('Pre').Field__c + '__c');",
          "        inv.get('Status' + Rule__mdt.getInstance('Suf').Field__c);",
          '    }',
          '    void sets() { Schema.SObjectType.Invoice__c.fieldSets.getMap().values(); }',
          "    void relationship(Task t) { SObject w = t.getSObject('What'); Object n = w.Name; }",
          '    static Object take(Invoice__c inv, String f) { return inv.get(f); }',
          "    void readFirst(Invoice__c inv) { String f = 'Amount__c'; inv.get(f); take(inv, f); }",
          "    void handedFirst(Invoice__c inv) { String f = 'Status__c'; take(inv, f); inv.get(f); }",
          "    void format() { Database.query(String.format(Rule__mdt.getInstance('Fmt').Field__c, new List<String>{ 'Invoice__c' })); }",
          '}',
        ),
      );
    });
    const stepped = [
      ...analysis.components
        .filter((one) => isApex(one.key))
        .flatMap((one) => one.references.map((reference) => ({ from: one.key, reference })))
        .filter(({ reference }) => viaOf(reference) === 'text')
        .map(
          ({ from, reference }) =>
            `${from.replace(/^ApexClass:held#/, '')} ${String(reference.location?.line)}:${String(reference.location?.column)} ${reference.kind} ${String(reference.to)} ${reference.confidence} ${JSON.stringify(reference.attrs?.['step'])}`,
        ),
      ...warned(analysis.issues),
    ];
    expect(stepped).toEqual([
      // What a query binds is read as code in the middle of its text, also a constant that reads metadata: the names of
      // the text after it keep the step of the text, as the variable the text binds does.
      'method:bound() 8:28 reads CustomField:invoice__c.amount__c probable "built"',
      'method:bound() 8:43 reads CustomObject:invoice__c probable "built"',
      'method:bound() 9:22 reads CustomField:invoice__c.status__c probable "built"',
      'method:bound() 9:35 reads ApexClass:held#var:kind probable "built"',
      // A field of a record of custom metadata that a query names holds no text there.
      'method:constant() 6:38 reads CustomField:rule__mdt.field__c probable "built"',
      'method:constant() 6:38 reads CustomField:rule__mdt.label__c probable "built"',
      'method:constant() 6:38 reads CustomObject:rule__mdt probable "built"',
      // The characters of a field keep their mark when the code cuts the text, here as the format of String.format.
      'method:format() 24:73 references CustomMetadata:rule.fmt probable "written"',
      'method:format() 24:79 reads CustomField:invoice__c.amount__c probable "metadata"',
      'method:format() 24:108 reads CustomObject:invoice__c probable "built"',
      // A reference made twice at one place keeps the step of the first.
      'method:handedfirst(invoice__c) 23:52 reads CustomField:invoice__c.status__c probable "built"',
      // A name that metadata holds only a part of is built, whichever part comes first.
      'method:joined(invoice__c) 16:40 references CustomMetadata:rule.pre probable "written"',
      'method:joined(invoice__c) 16:46 reads CustomField:invoice__c.status__c probable "built"',
      'method:joined(invoice__c) 17:18 reads CustomField:invoice__c.status__c probable "built"',
      'method:joined(invoice__c) 17:51 references CustomMetadata:rule.suf probable "written"',
      // A method that another class works out first is the same.
      'method:q() 5:55 reads CustomField:rule__mdt.field__c probable "written"',
      'method:q() 5:65 reads CustomField:rule__mdt.label__c probable "written"',
      'method:q() 5:79 reads CustomObject:rule__mdt probable "written"',
      'method:readfirst(invoice__c) 22:50 reads CustomField:invoice__c.amount__c probable "written"',
      'method:relationship(task) 20:59 reads CustomField:task.whatid probable "written"',
      // So does what a search binds.
      'method:searched(string) 13:29 reads ApexClass:held#var:term probable "built"',
      'method:searched(string) 13:58 reads CustomObject:invoice__c probable "built"',
      'method:searched(string) 13:69 reads CustomField:invoice__c.amount__c probable "built"',
      // Every field set of the object is metadata too.
      'method:sets() 19:68 reads CustomObject:invoice__c possible "metadata"',
      'var:kind 3:55 references CustomMetadata:rule.late probable "written"',
      'var:term 4:55 references CustomMetadata:rule.open probable "written"',
      'PATH_NOT_FOLLOWED 13:83 {"notFollowed":[],"origin":"parser:apex","via":"text"}',
      // A path after a relationship that a text names is of a text, also where the code names what comes after it.
      'PATH_NOT_FOLLOWED 20:59 {"relationship":"What","notFollowed":["Name"],"endsAt":"field","origin":"parser:apex","via":"text"}',
    ]);
  });

  it('keeps each use of a text once, so that a chain of calls is read in time', () => {
    const lines = ['public class Chain {', '    static Object c0(Invoice__c inv, String f) { return inv.get(f); }'];
    for (let depth = 1; depth <= 24; depth += 1) {
      lines.push(
        `    static void c${String(depth)}(Invoice__c inv, String f) { c${String(depth - 1)}(inv, f); c${String(depth - 1)}(inv, f); }`,
      );
    }
    lines.push("    void m(Invoice__c inv) { c24(inv, 'Amount__c'); }", '}');
    const analysis = analysed((source) => {
      source.apexClass('Chain', code(...lines));
    });
    expect(byMember(analysis)).toEqual([
      // 24 methods, each of which calls the next twice: what the first does is read once at the call.
      'chain#method:m(invoice__c) 27:40 reads CustomField:invoice__c.amount__c probable',
    ]);
  });
});
