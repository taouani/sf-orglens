/**
 * The Apex actions of flows (work package 8 of the Phase 3 plan, decision record 0102): an action calls the invocable
 * method of its class, a parameter is an invocable variable of the class of its requests or its results, and what
 * the flow stores of the results is followed where the class says what a result holds.
 */
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Reference } from '../src/core/references.ts';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { FIXTURES_DIR, loadAnswerKey } from './helpers/answer-key.ts';
import { ApexSource, viaOf } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const FLOWS = 'force-app/main/default/flows/';

describe('the flows of the fixture project, with the analysis of Apex', () => {
  const answers = loadAnswerKey();
  const keyed = answers.references.filter((one) => one.file.startsWith(FLOWS));
  let analysis: SourceAnalysis;

  beforeAll(async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    analysis = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components, { apex: reader });
  });

  it('give every reference of the key, those of Phase 3 among them, and no other', () => {
    const opOf = (one: Reference): string => {
      const op = one.attrs?.['op'];
      return typeof op === 'string' ? ` ${op}` : '';
    };
    const idOf = (one: Reference): string => {
      const { file, line, column } = one.location ?? { file: '', line: 0, column: 0 };
      return `${one.from} ${file}:${String(line)}:${String(column)}:${one.kind}:${String(one.to)} ${viaOf(one)}${opOf(one)} ${one.confidence}`;
    };
    const found = analysis.components
      .filter((one) => one.key.startsWith('Flow:'))
      .flatMap((one) => one.references)
      .map(idOf)
      .sort();
    const all = keyed.map(
      (one) => `${one.from} ${one.id} ${one.via}${one.op === undefined ? '' : ` ${one.op}`} ${one.tier}`,
    );
    // The three entries of Phase 3: the two invocable methods and the one variable a flow sets.
    expect(keyed.filter((one) => one.phase === 3)).toHaveLength(3);
    expect(all.filter((id) => !found.includes(id))).toEqual([]);
    expect(found.filter((id) => !all.includes(id))).toEqual([]);
    expect(found).toHaveLength(keyed.length);
  });
});

describe('small flows with Apex actions', () => {
  /** An object with two fields, and the classes of the test. */
  const project = (classes: Readonly<Record<string, string>>): ApexSource => {
    const source = new ApexSource();
    source.object('Invoice__c', '<label>Invoice</label>');
    source.field('Invoice__c', 'Amount__c', '<type>Number</type>');
    source.field('Invoice__c', 'Status__c', '<type>Picklist</type>');
    for (const [name, code] of Object.entries(classes)) source.apexClass(name, code);
    return source;
  };
  /** An action that rates invoices: a request with an invoice and a rate, a result with an invoice and a text. */
  const RATE = [
    'public class Rate {',
    '    public class Request {',
    '        @InvocableVariable public Invoice__c invoice;',
    '        @InvocableVariable public Decimal rate;',
    '        public String notAParameter;',
    '    }',
    '    public class Result {',
    '        @InvocableVariable public Invoice__c invoice;',
    '        @InvocableVariable public SObject record;',
    '        @InvocableVariable public String note;',
    '        @InvocableVariable public List<Invoice__c> others;',
    '    }',
    "    @InvocableMethod(label='Rate')",
    '    public static List<Result> rate(List<Request> requests) { return new List<Result>(); }',
    '    public static void other(List<Request> requests) {}',
    '}',
    '',
  ].join('\n');
  /** An Apex action of the class `action`, with the lines `inside` it. It stands from line 3 of the file. */
  const action = (name: string, of: string, ...inside: string[]): string[] => [
    '<actionCalls>',
    `    <name>${name}</name>`,
    `    <actionName>${of}</actionName>`,
    '    <actionType>apex</actionType>',
    ...inside.map((line) => `    ${line}`),
    '</actionCalls>',
  ];
  const parameter = (group: string, name: string, value: string): string[] => [
    `<${group}>`,
    `    <name>${name}</name>`,
    `    ${value}`,
    `</${group}>`,
  ];
  const analysed = (classes: Readonly<Record<string, string>>, ...lines: string[]): SourceAnalysis => {
    const source = project(classes);
    source.flow('F', ...lines);
    return analyseSource(source.tree, source.listed, { apex: reader });
  };
  /** The references of an element of the flow, as `line:column kind target [name] via tier`. */
  const from = (analysis: SourceAnalysis, element: string): string[] =>
    (analysis.components.find((one) => one.key === `Flow:f#element:${element.toLowerCase()}`)?.references ?? []).map(
      (one) =>
        `${String(one.location?.line)}:${String(one.location?.column)} ${one.kind} ${one.to ?? one.resolution} [${one.toNameRaw}] ${viaOf(one)} ${one.confidence}`,
    );
  const issuesOf = (analysis: SourceAnalysis): string[] =>
    analysis.issues.map((issue) => `${issue.severity} ${issue.code} ${issue.message}`);

  it('finds a class that Salesforce names by the first 15 characters of its id and NotFound (decision record 0202)', () => {
    const lines = [
      ...action(
        'Rate_It',
        '01pxx0000000999NotFound',
        ...parameter('inputParameters', 'invoice', '<value><elementReference>$Record</elementReference></value>'),
        ...parameter('outputParameters', 'note', '<assignToReference>varNote</assignToReference>'),
      ),
      ...action('Stray', '01pxx0000000998NotFound'),
      ...action('Spool', '01pxx0000000999AAANotFound'),
      ...action('Askew', '01pXX0000000999NotFound'),
      '<apexPluginCalls>',
      '    <name>Bobbin</name>',
      '    <apexClass>01pxx0000000999NotFound</apexClass>',
      '</apexPluginCalls>',
      '<variables><name>varNote</name><dataType>String</dataType></variables>',
      '<start><object>Invoice__c</object><triggerType>RecordAfterSave</triggerType></start>',
    ];
    const source = project({ Rate: RATE });
    source.flow('F', ...lines);
    // The org lists the class `Rate` with the id `01pxx0000000999AAA`.
    const classIds = new Map([['01pxx0000000999', 'Rate']]);
    const analysis = analyseSource(source.tree, source.listed, { apex: reader, classIds });
    expect(from(analysis, 'Rate_It')).toEqual([
      '5:21 calls ApexClass:rate [01pxx0000000999NotFound] action confirmed',
      '5:21 calls ApexClass:rate#method:rate(list<rate.request>) [01pxx0000000999NotFound] action confirmed',
      '8:19 writes ApexClass:rate#inner:request/var:invoice [invoice] parameter confirmed',
      '12:19 reads ApexClass:rate#inner:result/var:note [note] parameter confirmed',
    ]);
    // A plug-in names its class so too, as far as the reader goes, and calls no method of it.
    expect(from(analysis, 'Bobbin')).toEqual(['33:20 calls ApexClass:rate [01pxx0000000999NotFound] action confirmed']);
    // An id the org does not list names no class, also one that differs only in case, as an id of Salesforce is read
    // with its case. A whole id of 18 characters, which Salesforce was not seen to write, is not read as a name.
    expect(from(analysis, 'Stray')).toEqual([]);
    expect(from(analysis, 'Spool')).toEqual([]);
    expect(from(analysis, 'Askew')).toEqual([]);
    expect(issuesOf(analysis)).toEqual([
      'warning NAME_NOT_READ flows/F.flow-meta.xml, line 18: "01pxx0000000998NotFound" names a class by its id, and the snapshot lists no class with that id. It is not read.',
      'warning NAME_NOT_READ flows/F.flow-meta.xml, line 23: the element "actionName" holds "01pxx0000000999AAANotFound", which is not read as a name.',
      'warning NAME_NOT_READ flows/F.flow-meta.xml, line 28: "01pXX0000000999NotFound" names a class by its id, and the snapshot lists no class with that id. It is not read.',
    ]);
    // Without the ids of the org, as for a repository, the name is that of no class.
    const repository = analyseSource(source.tree, source.listed, { apex: reader });
    expect(from(repository, 'Rate_It')).toEqual([]);
    expect(issuesOf(repository)).toContain(
      'warning NAME_NOT_READ flows/F.flow-meta.xml, line 5: "01pxx0000000999NotFound" names a class by its id, and the snapshot lists no class with that id. It is not read.',
    );
  });

  it('follows what the flow stores of the results of a class it names by its id (decision record 0202)', () => {
    const source = project({ Rate: RATE });
    source.flow(
      'F',
      ...action(
        'Rate_It',
        '01pxx0000000999NotFound',
        '<dataTypeMappings>',
        '    <typeName>U__record</typeName>',
        '    <typeValue>Invoice__c</typeValue>',
        '</dataTypeMappings>',
        '<storeOutputAutomatically>true</storeOutputAutomatically>',
      ),
      '<assignments>',
      '    <name>Take</name>',
      '    <assignmentItems>',
      '        <assignToReference>varAmount</assignToReference>',
      '        <operator>Assign</operator>',
      '        <value><elementReference>Rate_It.invoice.Amount__c</elementReference></value>',
      '    </assignmentItems>',
      '</assignments>',
      '<variables><name>varAmount</name><dataType>Number</dataType></variables>',
    );
    const classIds = new Map([['01pxx0000000999', 'Rate']]);
    const analysis = analyseSource(source.tree, source.listed, { apex: reader, classIds });
    expect(from(analysis, 'Rate_It')).toEqual([
      '5:21 calls ApexClass:rate [01pxx0000000999NotFound] action confirmed',
      '5:21 calls ApexClass:rate#method:rate(list<rate.request>) [01pxx0000000999NotFound] action confirmed',
      '9:24 references CustomObject:invoice__c [Invoice__c] object confirmed',
    ]);
    expect(from(analysis, 'Take')).toEqual([
      '18:46 reads ApexClass:rate#inner:result/var:invoice [invoice] path confirmed',
      '18:54 reads CustomField:invoice__c.amount__c [Amount__c] path confirmed',
    ]);
    expect(issuesOf(analysis)).toEqual([]);
  });

  it('calls the invocable method beside the class, writes the requests it sets and reads the results it takes', () => {
    const analysis = analysed(
      { Rate: RATE },
      ...action(
        'Rate_It',
        'Rate',
        ...parameter('inputParameters', 'invoice', '<value><elementReference>$Record</elementReference></value>'),
        ...parameter('inputParameters', 'Rate', '<value><numberValue>2.0</numberValue></value>'),
        ...parameter('inputParameters', 'notAParameter', '<value><stringValue>x</stringValue></value>'),
        ...parameter('outputParameters', 'note', '<assignToReference>varNote</assignToReference>'),
      ),
      '<variables><name>varNote</name><dataType>String</dataType></variables>',
      '<start><object>Invoice__c</object><triggerType>RecordAfterSave</triggerType></start>',
    );
    expect(from(analysis, 'Rate_It')).toEqual([
      '5:21 calls ApexClass:rate [Rate] action confirmed',
      '5:21 calls ApexClass:rate#method:rate(list<rate.request>) [Rate] action confirmed',
      '8:19 writes ApexClass:rate#inner:request/var:invoice [invoice] parameter confirmed',
      '12:19 writes ApexClass:rate#inner:request/var:rate [Rate] parameter confirmed',
      '20:19 reads ApexClass:rate#inner:result/var:note [note] parameter confirmed',
    ]);
    expect(issuesOf(analysis)).toEqual([]);
  });

  it('follows what the flow stores of the results where the class says which record a result holds', () => {
    const analysis = analysed(
      { Rate: RATE },
      ...action(
        'Rate_It',
        'Rate',
        '<dataTypeMappings>',
        '    <typeName>U__record</typeName>',
        '    <typeValue>Invoice__c</typeValue>',
        '</dataTypeMappings>',
        '<storeOutputAutomatically>true</storeOutputAutomatically>',
      ),
      '<assignments>',
      '    <name>Take</name>',
      '    <assignmentItems>',
      '        <assignToReference>varAmount</assignToReference>',
      '        <operator>Assign</operator>',
      '        <value><elementReference>Rate_It.invoice.Amount__c</elementReference></value>',
      '    </assignmentItems>',
      '    <assignmentItems>',
      '        <assignToReference>varAmount</assignToReference>',
      '        <operator>Assign</operator>',
      '        <value><elementReference>Rate_It.record.Status__c</elementReference></value>',
      '    </assignmentItems>',
      '    <assignmentItems>',
      '        <assignToReference>varNote</assignToReference>',
      '        <operator>Assign</operator>',
      '        <value><elementReference>Rate_It.note</elementReference></value>',
      '    </assignmentItems>',
      '</assignments>',
      '<variables><name>varAmount</name><dataType>Number</dataType></variables>',
      '<variables><name>varNote</name><dataType>String</dataType></variables>',
      '<formulas>',
      '    <name>Doubled</name>',
      '    <dataType>Number</dataType>',
      '    <expression>{!Rate_It.invoice.Amount__c} * 2</expression>',
      '</formulas>',
    );
    expect(from(analysis, 'Rate_It')).toEqual([
      '5:21 calls ApexClass:rate [Rate] action confirmed',
      '5:21 calls ApexClass:rate#method:rate(list<rate.request>) [Rate] action confirmed',
      '9:24 references CustomObject:invoice__c [Invoice__c] object confirmed',
    ]);
    expect(from(analysis, 'Take')).toEqual([
      '18:46 reads ApexClass:rate#inner:result/var:invoice [invoice] path confirmed',
      '18:54 reads CustomField:invoice__c.amount__c [Amount__c] path confirmed',
      '23:46 reads ApexClass:rate#inner:result/var:record [record] path confirmed',
      '23:53 reads CustomField:invoice__c.status__c [Status__c] path confirmed',
      '28:46 reads ApexClass:rate#inner:result/var:note [note] path confirmed',
    ]);
    expect(from(analysis, 'Doubled')).toEqual([
      '36:31 reads ApexClass:rate#inner:result/var:invoice [invoice] formula confirmed',
      '36:39 reads CustomField:invoice__c.amount__c [Amount__c] formula confirmed',
    ]);
    expect(issuesOf(analysis)).toEqual([]);
  });

  it('takes the record a result holds as the record of an element that writes or deletes it', () => {
    const lines = [
      ...action(
        'Rate_It',
        'Rate',
        '<dataTypeMappings>',
        '    <typeName>U__record</typeName>',
        '    <typeValue>Invoice__c</typeValue>',
        '</dataTypeMappings>',
        '<storeOutputAutomatically>true</storeOutputAutomatically>',
      ),
      ...action('Other', 'NotHere', '<storeOutputAutomatically>true</storeOutputAutomatically>'),
      '<recordUpdates>',
      '    <name>Save</name>',
      '    <inputAssignments><field>Status__c</field><value><stringValue>Rated</stringValue></value></inputAssignments>',
      '    <inputReference>Rate_It.invoice</inputReference>',
      '</recordUpdates>',
      '<recordDeletes>',
      '    <name>Drop</name>',
      '    <inputReference>Rate_It.record</inputReference>',
      '</recordDeletes>',
      '<recordUpdates>',
      '    <name>Not_A_Record</name>',
      '    <inputAssignments><field>Status__c</field><value><stringValue>Rated</stringValue></value></inputAssignments>',
      '    <inputReference>Rate_It.note</inputReference>',
      '</recordUpdates>',
      '<recordUpdates>',
      '    <name>Elsewhere</name>',
      '    <inputAssignments><field>Status__c</field><value><stringValue>Rated</stringValue></value></inputAssignments>',
      '    <inputReference>Other.invoice</inputReference>',
      '</recordUpdates>',
    ];
    const analysis = analysed({ Rate: RATE }, ...lines);
    expect(from(analysis, 'Save')).toEqual([
      '22:33 reads ApexClass:rate#inner:result/var:invoice [invoice] path confirmed',
      '22:33 references CustomObject:invoice__c [invoice] record confirmed',
      '21:34 writes CustomField:invoice__c.status__c [Status__c] assignment confirmed',
    ]);
    expect(from(analysis, 'Drop')).toEqual([
      '26:33 reads ApexClass:rate#inner:result/var:record [record] path confirmed',
      '26:33 references CustomObject:invoice__c [record] record confirmed',
    ]);
    const ops = analysis.components
      .flatMap((one) => one.references)
      .flatMap((one) => {
        const op = one.attrs?.['op'];
        return typeof op === 'string' ? [`${one.from} ${op}`] : [];
      });
    expect(ops).toEqual(['Flow:f#element:drop delete', 'Flow:f#element:save update']);
    // A result that holds no record, and one of a class the snapshot does not hold.
    expect(from(analysis, 'Not_A_Record')).toEqual([
      '31:33 reads ApexClass:rate#inner:result/var:note [note] path confirmed',
    ]);
    expect(from(analysis, 'Elsewhere')).toEqual([]);
    const notFollowed = (line: number, holder: string, what: string): string =>
      `warning PATH_NOT_FOLLOWED flows/F.flow-meta.xml, line ${String(line)}: it is not known which object "${holder}" holds, so ${what}.`;
    expect(issuesOf(analysis)).toEqual([
      notFollowed(31, 'note', 'the record it names is of no known object'),
      notFollowed(31, 'note', '"Status__c" after it was not followed'),
      notFollowed(36, 'Other', '"invoice" after it was not followed'),
      notFollowed(36, 'invoice', '"Status__c" after it was not followed'),
    ]);
    // Without the analysis of Apex, the record a result holds is of no known object, as before.
    const source = project({ Rate: RATE });
    source.flow('F', ...lines);
    expect(issuesOf(analyseSource(source.tree, source.listed))).toEqual([
      notFollowed(22, 'Rate_It', '"invoice" after it was not followed'),
      notFollowed(22, 'invoice', '"Status__c" after it was not followed'),
      notFollowed(26, 'Rate_It', '"record" after it was not followed'),
      notFollowed(31, 'Rate_It', '"note" after it was not followed'),
      notFollowed(31, 'note', '"Status__c" after it was not followed'),
      notFollowed(36, 'Other', '"invoice" after it was not followed'),
      notFollowed(36, 'invoice', '"Status__c" after it was not followed'),
    ]);
  });

  it('does not follow a result whose record is not known, and says so as before', () => {
    const analysis = analysed(
      { Rate: RATE },
      ...action('Rate_It', 'Rate', '<storeOutputAutomatically>true</storeOutputAutomatically>'),
      ...action('Other', 'NotHere', '<storeOutputAutomatically>true</storeOutputAutomatically>'),
      '<decisions>',
      '    <name>Check</name>',
      '    <rules>',
      '        <name>Yes</name>',
      '        <conditionLogic>or</conditionLogic>',
      '        <conditions><leftValueReference>Rate_It.record.Status__c</leftValueReference><operator>IsNull</operator></conditions>',
      '        <conditions><leftValueReference>Rate_It.note.Length</leftValueReference><operator>IsNull</operator></conditions>',
      '        <conditions><leftValueReference>Rate_It.missing.Status__c</leftValueReference><operator>IsNull</operator></conditions>',
      '        <conditions><leftValueReference>Rate_It.missing</leftValueReference><operator>IsNull</operator></conditions>',
      '        <conditions><leftValueReference>Other.invoice.Status__c</leftValueReference><operator>IsNull</operator></conditions>',
      '        <conditions><leftValueReference>Other.invoice</leftValueReference><operator>IsNull</operator></conditions>',
      '    </rules>',
      '</decisions>',
    );
    expect(from(analysis, 'Check')).toEqual([
      '20:53 reads ApexClass:rate#inner:result/var:record [record] path confirmed',
      '21:53 reads ApexClass:rate#inner:result/var:note [note] path confirmed',
    ]);
    expect(issuesOf(analysis)).toEqual([
      'warning PATH_NOT_FOLLOWED flows/F.flow-meta.xml, line 20: it is not known which object "record" holds, so "Status__c" after it was not followed.',
      'warning PATH_NOT_FOLLOWED flows/F.flow-meta.xml, line 21: it is not known which object "note" holds, so "Length" after it was not followed.',
      'warning PATH_NOT_FOLLOWED flows/F.flow-meta.xml, line 22: it is not known which object "Rate_It" holds, so "missing.Status__c" after it was not followed.',
      'warning PATH_NOT_FOLLOWED flows/F.flow-meta.xml, line 24: it is not known which object "Other" holds, so "invoice.Status__c" after it was not followed.',
    ]);
  });

  it('calls no method of a class with no invocable method, or with two, and of the class of a plug-in', () => {
    const none = ['public class None {', '    public static void run(List<Id> ids) {}', '}', ''].join('\n');
    const two = [
      'public class Two {',
      '    @InvocableMethod public static void one(List<Id> ids) {}',
      '    @InvocableMethod public static void two(List<Id> ids) {}',
      '}',
      '',
    ].join('\n');
    const plugin = [
      'public class Plugin implements Process.Plugin {',
      '    @InvocableMethod public static void run(List<Id> ids) {}',
      '}',
      '',
    ].join('\n');
    const analysis = analysed(
      { None: none, Two: two, Plugin: plugin },
      ...action('A', 'None', ...parameter('inputParameters', 'ids', '<value><stringValue>x</stringValue></value>')),
      ...action('B', 'Two'),
      '<apexPluginCalls>',
      '    <name>C</name>',
      '    <apexClass>Plugin</apexClass>',
      ...parameter('inputParameters', 'ids', '<value><stringValue>x</stringValue></value>').map(
        (line) => `    ${line}`,
      ),
      '</apexPluginCalls>',
    );
    expect(from(analysis, 'A')).toEqual(['5:21 calls ApexClass:none [None] action confirmed']);
    expect(from(analysis, 'B')).toEqual(['14:21 calls ApexClass:two [Two] action confirmed']);
    expect(from(analysis, 'C')).toEqual(['19:20 calls ApexClass:plugin [Plugin] action confirmed']);
  });

  it('finds the classes of the requests and the results as the code names them, and every name in any case', () => {
    const bill = [
      'public class Bill {',
      '    public class Result {',
      '        @InvocableVariable public Invoice__c invoice;',
      '    }',
      '    @InvocableMethod',
      '    public static Result[] bill(System.List<BillRequest> requests) { return null; }',
      '}',
      '',
    ].join('\n');
    const request = ['public class BillRequest {', '    @InvocableVariable public Decimal amount;', '}', ''].join('\n');
    const analysis = analysed(
      { Bill: bill, BillRequest: request },
      ...action(
        'Bill_It',
        'bill',
        ...parameter('inputParameters', 'AMOUNT', '<value><numberValue>1.0</numberValue></value>'),
        '<storeOutputAutomatically>true</storeOutputAutomatically>',
      ),
      '<actionCalls>',
      '    <name>Quick</name>',
      '    <actionName>Invoice__c.Pay</actionName>',
      '    <actionType>quickAction</actionType>',
      ...parameter('inputParameters', 'amount', '<value><numberValue>1.0</numberValue></value>').map(
        (line) => `    ${line}`,
      ),
      '</actionCalls>',
      '<textTemplates>',
      '    <name>Body</name>',
      '    <text>Paid {!BILL_IT.Invoice.Amount__c}</text>',
      '</textTemplates>',
    );
    // The request is a class of its own, the result an inner class, as an array.
    expect(from(analysis, 'Bill_It')).toEqual([
      '5:21 calls ApexClass:bill [bill] action confirmed',
      '5:21 calls ApexClass:bill#method:bill(list<billrequest>) [bill] action confirmed',
      '8:19 writes ApexClass:billrequest#var:amount [AMOUNT] parameter confirmed',
    ]);
    // A parameter of an action of another type is no variable of a class. The action refers to the quick action,
    // which no file of the source defines (decision record 0164).
    expect(from(analysis, 'Quick')).toEqual(['15:32 references unresolved [Pay] action confirmed']);
    // A result in a merge field of a text.
    expect(from(analysis, 'Body')).toEqual([
      '24:30 reads ApexClass:bill#inner:result/var:invoice [Invoice] merge-field confirmed',
      '24:38 reads CustomField:invoice__c.amount__c [Amount__c] merge-field confirmed',
    ]);
    expect(issuesOf(analysis)).toEqual([]);
  });

  it('writes no variable where the method takes a list of something that is no class, such as ids', () => {
    const ids = [
      'public class Ids {',
      '    @InvocableMethod public static List<String> names(List<Id> ids) { return null; }',
      '}',
      '',
    ].join('\n');
    const analysis = analysed(
      { Ids: ids },
      ...action(
        'A',
        'Ids',
        ...parameter('inputParameters', 'ids', '<value><stringValue>x</stringValue></value>'),
        '<storeOutputAutomatically>true</storeOutputAutomatically>',
      ),
      '<assignments>',
      '    <name>Take</name>',
      '    <assignmentItems>',
      '        <assignToReference>A</assignToReference>',
      '        <operator>Assign</operator>',
      '        <value><elementReference>A</elementReference></value>',
      '    </assignmentItems>',
      '</assignments>',
    );
    expect(from(analysis, 'A')).toEqual([
      '5:21 calls ApexClass:ids [Ids] action confirmed',
      '5:21 calls ApexClass:ids#method:names(list<id>) [Ids] action confirmed',
    ]);
    expect(from(analysis, 'Take')).toEqual([]);
  });
});
