/**
 * The comparison of the rows of the Dependency API with the references of an analysis (`engines/cross-check.ts`).
 *
 * The rows are written here the way Salesforce writes them: a field and a rule without their object, a custom
 * object without its ending, a standard object as `StandardEntity` with its name as its id, and a record of a
 * custom metadata type with the name of that type as its type.
 */
import { describe, expect, it } from 'vitest';
import type { JsonValue } from '../src/core/errors.ts';
import { buildKey, type ComponentKey } from '../src/core/keys.ts';
import { validateReference, type Reference } from '../src/core/references.ts';
import {
  crossCheck,
  crossCheckIssues,
  flowsNotNamed,
  relationshipsNotFollowed,
  versionMatcher,
  type CrossCheck,
  type CrossCheckInput,
} from '../src/engines/cross-check.ts';
import type { AnalysedComponent, AnalysisIssue } from '../src/extraction/analysed.ts';
import type { DependencyEnd, DependencyRow } from '../src/sources/dependency-api.ts';
import type { ListedId } from '../src/store/dependencies.ts';

const key = (type: string, fullName: string): ComponentKey => buildKey({ type, fullName });

/** What the org lists, with the ids it gives. Two objects have a field of the same name. */
const LISTED: ListedId[] = [
  { type: 'CustomObject', fullName: 'Invoice__c', id: '01Ixx0000000001AAA' },
  { type: 'CustomObject', fullName: 'Payment__c', id: '01Ixx0000000002AAA' },
  { type: 'CustomObject', fullName: 'Billing_Rule__mdt', id: '01Ixx0000000003AAA' },
  { type: 'CustomObject', fullName: 'Account', id: null },
  { type: 'CustomField', fullName: 'Invoice__c.Amount__c', id: '00Nxx0000000001AAA' },
  { type: 'CustomField', fullName: 'Invoice__c.Total__c', id: '00Nxx0000000002AAA' },
  { type: 'CustomField', fullName: 'Invoice__c.Account__c', id: '00Nxx0000000003AAA' },
  { type: 'CustomField', fullName: 'Payment__c.Amount__c', id: '00Nxx0000000004AAA' },
  { type: 'CustomField', fullName: 'Invoice__c.Status__c', id: '00Nxx0000000005AAA' },
  { type: 'CustomField', fullName: 'Billing_Rule__mdt.Rate__c', id: '00Nxx0000000006AAA' },
  { type: 'CustomField', fullName: 'Payment__c.Invoice__c', id: '00Nxx0000000007AAA' },
  { type: 'CustomField', fullName: 'Payment__c.Total__c', id: '00Nxx0000000008AAA' },
  { type: 'ValidationRule', fullName: 'Invoice__c.Amount_Positive', id: '03dxx0000000001AAA' },
  { type: 'ValidationRule', fullName: 'Invoice__c.Old_Rule', id: '03dxx0000000002AAA' },
  { type: 'CustomMetadata', fullName: 'Billing_Rule.Default', id: 'm00xx0000000001AAA' },
  { type: 'ApexClass', fullName: 'InvoiceService', id: '01pxx0000000001AAA' },
  { type: 'ApexClass', fullName: 'Handler', id: '01pxx0000000002AAA' },
  { type: 'ApexClass', fullName: 'AccountHandler', id: '01pxx0000000003AAA' },
  { type: 'ApexClass', fullName: 'Dispatcher', id: '01pxx0000000004AAA' },
  { type: 'ApexClass', fullName: 'Runnable', id: '01pxx0000000005AAA' },
  { type: 'ApexTrigger', fullName: 'AccountTrigger', id: '01qxx0000000001AAA' },
  { type: 'NamedCredential', fullName: 'Gateway', id: '0XAxx0000000101AAA' },
  { type: 'LightningComponentBundle', fullName: 'summary', id: '0Rbxx0000000001AAA' },
  { type: 'AuraDefinitionBundle', fullName: 'panel', id: '0Abxx0000000001AAA' },
  { type: 'ApexPage', fullName: 'InvoiceList', id: '066xx0000000101AAA' },
  { type: 'CustomApplication', fullName: 'Billing', id: '02uxx0000000001AAA' },
  { type: 'FlexiPage', fullName: 'Invoice_Record_Page', id: '0M0xx0000000001AAA' },
  { type: 'FlexiPage', fullName: 'Billing_Utility_Bar', id: '0M0xx0000000002AAA' },
  { type: 'CustomTab', fullName: 'Invoice__c', id: '01rxx0000000001AAA' },
];

const INVOICE = key('CustomObject', 'Invoice__c');
const PAYMENT = key('CustomObject', 'Payment__c');
const ACCOUNT = key('CustomObject', 'Account');
const AMOUNT = key('CustomField', 'Invoice__c.Amount__c');
const TOTAL = key('CustomField', 'Invoice__c.Total__c');
const LOOKUP = key('CustomField', 'Invoice__c.Account__c');
const STATUS = key('CustomField', 'Invoice__c.Status__c');
const PAYMENT_AMOUNT = key('CustomField', 'Payment__c.Amount__c');
const RATE = key('CustomField', 'Billing_Rule__mdt.Rate__c');
const ACCOUNT_NAME = key('CustomField', 'Account.Name');
const POSITIVE = key('ValidationRule', 'Invoice__c.Amount_Positive');
const OLD_RULE = key('ValidationRule', 'Invoice__c.Old_Rule');
const RECORD = key('CustomMetadata', 'Billing_Rule.Default');

const TYPES = ['CustomField', 'CustomObject', 'ValidationRule'];

/** The end of a row for a component the org lists, as Salesforce writes it. */
function end(type: string, fullName: string, more: Partial<DependencyEnd> = {}): DependencyEnd {
  const id = LISTED.find((one) => one.type === type && one.fullName === fullName)?.id ?? null;
  const last = fullName.slice(fullName.lastIndexOf('.') + 1);
  if (type === 'CustomObject' && id === null)
    return { type: 'StandardEntity', id: fullName, name: fullName, namespace: null };
  const written =
    type === 'CustomMetadata'
      ? { type: `${fullName.slice(0, fullName.indexOf('.'))}__mdt`, name: last }
      : { type, name: last.replace(/__(?:c|mdt)$/, '') };
  return { ...written, id: id ?? '0Zzxx0000000000AAA', namespace: null, ...more };
}
const row = (from: DependencyEnd, to: DependencyEnd): DependencyRow => ({ from, to });

function reference(from: ComponentKey, to: ComponentKey, more: Partial<Reference> = {}): Reference {
  return validateReference({
    from,
    to,
    toType: to.slice(0, to.indexOf(':')),
    toNameRaw: to.slice(to.indexOf(':') + 1),
    kind: 'reads',
    origin: 'parser:formula',
    confidence: 'confirmed',
    resolution: 'resolved',
    location: { file: 'objects/x.xml', line: 1, column: 1 },
    ...more,
  });
}
/** A reference from the definition of a component, such as the object a lookup goes to. */
const defined = (from: ComponentKey, to: ComponentKey, via: string): Reference =>
  reference(from, to, { kind: 'references', origin: 'parser:xml', attrs: { via } });

function component(
  componentKey: ComponentKey,
  attrs: Record<string, JsonValue> | null,
  references: readonly Reference[] = [],
  held = true,
): AnalysedComponent {
  return {
    key: componentKey,
    name: componentKey,
    definition: held ? { path: 'objects/x.xml', contentHash: new Uint8Array(32) } : null,
    attrs,
    references,
  };
}

const input = (rows: readonly DependencyRow[], components: readonly AnalysedComponent[]): CrossCheckInput => ({
  rows,
  listed: LISTED,
  components,
  analysedTypes: TYPES,
  flowVersions: [],
  newerVersions: [],
});

describe('the comparison of the rows of the Dependency API with an analysis', () => {
  it('finds the pairs both have, and names the pair the analysis lacks', () => {
    const rows = [
      row(end('ValidationRule', 'Invoice__c.Amount_Positive'), end('CustomField', 'Invoice__c.Amount__c')),
      row(end('CustomField', 'Invoice__c.Total__c'), end('CustomField', 'Invoice__c.Amount__c')),
      row(end('CustomField', 'Invoice__c.Total__c'), end('CustomField', 'Invoice__c.Status__c')),
    ];
    const result = crossCheck(
      input(rows, [
        component(POSITIVE, { active: true }, [reference(POSITIVE, AMOUNT)]),
        // The analysis read the formula of the field and found one of the two fields it names.
        component(TOTAL, { type: 'Currency', formula: true }, [reference(TOTAL, AMOUNT)]),
        component(AMOUNT, { type: 'Currency' }),
        component(STATUS, { type: 'Picklist' }),
      ]),
    );
    expect(result).toEqual({
      rows: 3,
      rowsNotAnalysed: 0,
      notAnalysed: [],
      rowsNotMatched: 0,
      notListed: [],
      fromNotListed: [],
      rowsNotHeld: 0,
      rowsOtherVersion: 0,
      rowsCompared: 3,
      pairs: 3,
      agreed: 2,
      coveredByPart: 0,
      missed: [{ from: TOTAL, to: STATUS }],
      notRead: [],
      throughComponent: [],
      throughBundle: [],
      noMetadata: [],
      throughLookup: [],
      byApplication: [],
      ofAggregate: [],
      polymorphic: [],
      recordPage: [],
      notFollowed: [],
      onlyOrgLens: [],
      notReported: [],
    });
    expect(crossCheckIssues(result, TYPES)).toEqual([
      {
        severity: 'error',
        code: 'REFERENCE_MISSED',
        message: `Salesforce reports that ${TOTAL} refers to ${STATUS}, and the analysis found no such reference.`,
        componentKey: TOTAL,
        details: { from: TOTAL, to: STATUS, origin: 'dependency-api' },
      },
    ]);
  });

  it('matches an end by the id the org listed, in either length, and never by the name of a field alone', () => {
    // Two objects have a field `Amount`. The row names the one of the payment by its id.
    const toPayment = end('CustomField', 'Payment__c.Amount__c');
    const analysis = [component(TOTAL, { formula: true }, [reference(TOTAL, AMOUNT)]), component(PAYMENT_AMOUNT, {})];
    expect(crossCheck(input([row(end('CustomField', 'Invoice__c.Total__c'), toPayment)], analysis))).toMatchObject({
      rowsCompared: 1,
      agreed: 0,
      missed: [{ from: TOTAL, to: PAYMENT_AMOUNT }],
      // What the analysis has instead is a reference Salesforce has no row for.
      onlyOrgLens: [{ from: TOTAL, to: AMOUNT }],
    });
    // The id with 15 characters is the same component.
    const short = { ...toPayment, id: toPayment.id.slice(0, 15) };
    expect(crossCheck(input([row(end('CustomField', 'Invoice__c.Total__c'), short)], analysis)).missed).toEqual([
      { from: TOTAL, to: PAYMENT_AMOUNT },
    ]);
    // An id the org did not list is no component, whatever the name says: `Amount` is the name of two fields.
    const unknown = { ...toPayment, id: '00Nxx0000000999AAA' };
    expect(crossCheck(input([row(end('CustomField', 'Invoice__c.Total__c'), unknown)], analysis))).toMatchObject({
      rowsNotMatched: 1,
      rowsCompared: 0,
      pairs: 0,
      missed: [],
    });
    // The same for the component that refers.
    const from = { ...end('CustomField', 'Invoice__c.Total__c'), id: '00Nxx0000000998AAA' };
    expect(crossCheck(input([row(from, end('CustomField', 'Invoice__c.Amount__c'))], analysis))).toMatchObject({
      rowsNotMatched: 1,
      rowsNotAnalysed: 0,
      rowsCompared: 0,
    });
  });

  it('tells apart the components the org did not list, and what they refer to (decision record 0226)', () => {
    const amount = end('CustomField', 'Invoice__c.Amount__c');
    const total = end('CustomField', 'Invoice__c.Total__c');
    const template = (id: string, name: string, namespace: string | null = null): DependencyEnd => ({
      type: 'EmailTemplate',
      id,
      name,
      namespace,
    });
    const reminder = template('00Xxx0000000901AAA', 'Reminder_Note');
    const receipt = template('00Xxx0000000902AAA', 'Receipt_Note', 'tint');
    const rows = [
      // Two rows of one template the org did not list, one of them with the short form of its id.
      row(reminder, amount),
      row({ ...reminder, id: reminder.id.slice(0, 15) }, total),
      // The same pair twice is one pair.
      row(reminder, amount),
      // A template of a package, and what it refers to that the org did not list either.
      row(receipt, amount),
      row(receipt, { ...amount, id: '00Nxx0000000997AAA' }),
      // A second template of the same name, with another id: two components, one pair.
      row(template('00Xxx0000000903AAA', 'Reminder_Note'), amount),
      // A component the org listed, to a component it did not list: no component is missing from the snapshot.
      row(total, { ...amount, id: '00Nxx0000000996AAA' }),
      // A type the analysis does not read is counted with its type, and is none of these.
      row({ type: 'FlexiPage', id: '0M0xx0000000901AAA', name: 'Invoice_Board', namespace: null }, amount),
      // A row from a flow carries the id of a version. One the org did not name can be of a flow it listed.
      row({ type: 'Flow', id: '301xx0000000901AAA', name: 'Invoice_After_Save', namespace: null }, amount),
      // A field that came with its object and that the org did not list: the snapshot holds it, and the row names it
      // without its object and its ending. So does a template of a folder that the org listed without an id.
      row({ type: 'CustomField', id: '00Nxx0000000995AAA', name: 'Late', namespace: null }, amount),
      row(template('00Xxx0000000904AAA', 'Slow_Note'), amount),
      // Such a field that the row names with its ending, and such a template of a package, with its prefix apart.
      row({ type: 'CustomField', id: '00Nxx0000000994AAA', name: 'Wane__c', namespace: null }, amount),
      row(template('00Xxx0000000905AAA', 'Pale_Note', 'tint'), amount),
      // A class the org listed with another id: a type has one component of a name, so the row is of that class.
      row({ type: 'ApexClass', id: '01pxx0000000990AAA', name: 'Handler', namespace: null }, amount),
      // The same of a custom object, which the API names without its ending.
      row({ type: 'CustomObject', id: '01Ixx0000000990AAA', name: 'Parcel', namespace: null }, amount),
      // A class of a package under a name the snapshot holds without the prefix: a component of a package can come
      // back without it, and is held under the name it came back with.
      row({ type: 'ApexClass', id: '01pxx0000000991AAA', name: 'Handler', namespace: 'tint' }, amount),
      // A text in the place of an id that has not the form of one is no id of a component.
      row(template('AReminderNoteOfAFolderText', 'Wick_Note'), amount),
      // A row without an id says nothing of its component: two of them are not one component.
      row(template('', 'Faint_Note'), amount),
      row(template('', 'Blend_Note'), total),
    ];
    // The reading read every row of the templates, also of those the org did not list.
    const whole = { wholeTypes: ['CustomField', 'EmailTemplate'], doubtful: [], unproven: ['CustomField'] };
    const held = [
      component(key('CustomField', 'Invoice__c.Late__c'), {}),
      component(key('CustomField', 'Invoice__c.Wane__c'), {}),
      component(key('EmailTemplate', 'Notices/Slow_Note'), {}),
      component(key('EmailTemplate', 'Notices/tint__Pale_Note'), {}),
      component(key('ApexClass', 'Handler'), {}),
      component(key('CustomObject', 'Parcel__c'), {}),
      // A template the org listed with an id, in a folder: one of its name in another folder is another component.
      component(key('EmailTemplate', 'Notices/Reminder_Note'), {}),
    ];
    const base = {
      ...input(rows, held),
      listed: [
        ...LISTED,
        { type: 'EmailTemplate', fullName: 'Notices/Slow_Note', id: null },
        { type: 'EmailTemplate', fullName: 'Notices/tint__Pale_Note', id: null },
        { type: 'EmailTemplate', fullName: 'Notices/Reminder_Note', id: '00Xxx0000000950AAA' },
        { type: 'CustomObject', fullName: 'Parcel__c', id: '01Ixx0000000050AAA' },
      ],
      analysedTypes: [...TYPES, 'ApexClass', 'EmailTemplate', 'Flow'],
    };
    const result = crossCheck({ ...base, scope: whole });
    expect(result).toMatchObject({
      rows: 19,
      rowsNotAnalysed: 1,
      rowsNotMatched: 18,
      rowsCompared: 0,
      notListed: [{ type: 'EmailTemplate', components: 3, rows: 6, whole: true }],
      fromNotListed: [
        { type: 'EmailTemplate', name: 'Reminder_Note', to: AMOUNT },
        { type: 'EmailTemplate', name: 'Reminder_Note', to: TOTAL },
        { type: 'EmailTemplate', name: 'tint__Receipt_Note', to: AMOUNT },
      ],
    });
    // Each pair is a warning of no component, which names the target.
    const warnings = crossCheckIssues(result, ['EmailTemplate']);
    expect(warnings[0]).toEqual({
      severity: 'warning',
      code: 'NOT_LISTED',
      message: `Salesforce reports that a component of the type EmailTemplate, which it names "Reminder_Note", refers to ${AMOUNT}. The org listed no component with its id, so the snapshot does not hold it.`,
      componentKey: null,
      details: { type: 'EmailTemplate', name: 'Reminder_Note', to: AMOUNT, origin: 'dependency-api' },
    });
    expect(
      warnings.map(({ severity, code, componentKey, details }) => [severity, code, componentKey, details]),
    ).toEqual([
      [
        'warning',
        'NOT_LISTED',
        null,
        { type: 'EmailTemplate', name: 'Reminder_Note', to: AMOUNT, origin: 'dependency-api' },
      ],
      [
        'warning',
        'NOT_LISTED',
        null,
        { type: 'EmailTemplate', name: 'Reminder_Note', to: TOTAL, origin: 'dependency-api' },
      ],
      [
        'warning',
        'NOT_LISTED',
        null,
        { type: 'EmailTemplate', name: 'tint__Receipt_Note', to: AMOUNT, origin: 'dependency-api' },
      ],
    ]);

    // Where the reading does not show that it read every row of such templates, Salesforce may report more of them:
    // a warning of the type, of no component and no target, follows those of the pairs. A reading that kept nothing of
    // what it read whole shows it for no type.
    for (const scope of [
      { wholeTypes: ['EmailTemplate'], doubtful: [], unproven: ['EmailTemplate'] },
      { wholeTypes: ['CustomField'], doubtful: [], unproven: [] },
      null,
      undefined,
    ]) {
      const cut = crossCheck({ ...base, scope });
      expect(cut.notListed).toEqual([{ type: 'EmailTemplate', components: 3, rows: 6, whole: false }]);
      expect(cut.fromNotListed).toEqual(result.fromNotListed);
      expect(crossCheckIssues(cut, ['EmailTemplate']).slice(3)).toEqual([
        {
          severity: 'warning',
          code: 'NOT_LISTED',
          message:
            'The org did not list 3 components of the type EmailTemplate that Salesforce reports references of, and the reading of the Dependency API does not show that it read every row of such components. More of them may refer to a component of the snapshot.',
          componentKey: null,
          details: { type: 'EmailTemplate', components: 3, rows: 6, cutOff: true, origin: 'dependency-api' },
        },
      ]);
    }
    // A snapshot that holds none of them tells them apart. The flow and the rows without an id stay out.
    expect(crossCheck({ ...base, components: [], listed: LISTED, scope: whole })).toMatchObject({
      rowsNotMatched: 18,
      notListed: [
        { type: 'ApexClass', components: 2, rows: 2, whole: false },
        { type: 'CustomField', components: 2, rows: 2, whole: false },
        { type: 'CustomObject', components: 1, rows: 1, whole: false },
        { type: 'EmailTemplate', components: 5, rows: 8, whole: true },
      ],
    });
    // A reading that kept nothing of what it read whole, and that is whole, read every type whole. One that kept it
    // goes by what it kept.
    expect(crossCheck({ ...base, scope: null, readingWhole: true }).notListed).toEqual([
      { type: 'EmailTemplate', components: 3, rows: 6, whole: true },
    ]);
    expect(
      crossCheck({ ...base, scope: { wholeTypes: [], doubtful: [], unproven: [] }, readingWhole: true }).notListed,
    ).toEqual([{ type: 'EmailTemplate', components: 3, rows: 6, whole: false }]);
    const one = crossCheck({ ...input([row(reminder, amount)], []), analysedTypes: ['EmailTemplate'] });
    expect(crossCheckIssues(one, ['EmailTemplate'])[1]?.message).toBe(
      'The org did not list a component of the type EmailTemplate that Salesforce reports references of, and the reading of the Dependency API does not show that it read every row of such components. More of them may refer to a component of the snapshot.',
    );

    // An id the org listed for two components stands for neither, and is still an id it listed.
    const twice: ListedId[] = [
      ...LISTED,
      { type: 'CustomField', fullName: 'Payment__c.Other__c', id: '00Nxx0000000001AAA' },
      { type: 'ValidationRule', fullName: 'Payment__c.Other', id: '00Nxx0000000001AAA' },
    ];
    const stray = row({ ...amount, type: 'ApexClass' }, total);
    expect(crossCheck({ ...input([stray], []), listed: twice, analysedTypes: ['ApexClass'] })).toMatchObject({
      rowsNotMatched: 1,
      notListed: [],
      fromNotListed: [],
    });
    // A record of a custom metadata type that the org did not list is of the type `CustomMetadata`. The reading
    // names its rows by the name of its type, as the API writes it, and the records of two types are whole only where
    // those of both are.
    const record = { ...end('CustomMetadata', 'Billing_Rule.Default'), id: 'm00xx0000000778AAA', name: 'Late' };
    const second = { ...record, type: 'Shipping_Rule__mdt', id: 'm01xx0000000779AAA', name: 'Slow' };
    const records = [row(record, amount), row(second, total)];
    const ofRecords = (wholeTypes: string[]): CrossCheck =>
      crossCheck({
        ...input(records, []),
        analysedTypes: [...TYPES, 'CustomMetadata'],
        scope: { wholeTypes, doubtful: [], unproven: [] },
      });
    expect(ofRecords(['Billing_Rule__mdt', 'Shipping_Rule__mdt'])).toMatchObject({
      notListed: [{ type: 'CustomMetadata', components: 2, rows: 2, whole: true }],
      fromNotListed: [
        { type: 'CustomMetadata', name: 'Late', to: AMOUNT },
        { type: 'CustomMetadata', name: 'Slow', to: TOTAL },
      ],
    });
    expect(ofRecords(['Billing_Rule__mdt']).notListed).toEqual([
      { type: 'CustomMetadata', components: 2, rows: 2, whole: false },
    ]);
    expect(ofRecords(['CustomMetadata']).notListed).toMatchObject([{ whole: false }]);
    // A record the snapshot holds, under another id than the row has: the row names it by its type and its name.
    const sameName = row({ ...record, name: 'Default' }, amount);
    expect(
      crossCheck({ ...input([sameName], [component(RECORD, {})]), analysedTypes: [...TYPES, 'CustomMetadata'] }),
    ).toMatchObject({ rowsNotMatched: 1, notListed: [], fromNotListed: [] });
    expect(crossCheck({ ...input([sameName], []), analysedTypes: [...TYPES, 'CustomMetadata'] }).fromNotListed).toEqual(
      [{ type: 'CustomMetadata', name: 'Default', to: AMOUNT }],
    );
    // So does a row of a record of a package, whose prefix the API writes apart.
    const packaged = row({ ...record, name: 'Default', namespace: 'tint' }, amount);
    const ofPackage = (components: AnalysedComponent[]): CrossCheck =>
      crossCheck({
        ...input([packaged], components),
        // The org listed the record of the package with an id, so only its whole name stands for it.
        listed: [
          ...LISTED,
          { type: 'CustomMetadata', fullName: 'Billing_Rule.tint__Default', id: 'm00xx0000000050AAA' },
        ],
        analysedTypes: [...TYPES, 'CustomMetadata'],
      });
    expect(ofPackage([component(key('CustomMetadata', 'Billing_Rule.tint__Default'), {})])).toMatchObject({
      rowsNotMatched: 1,
      notListed: [],
      fromNotListed: [],
    });
    // A record of the org of that name holds the row back too, as a class does: a component of a package can come
    // back without its prefix.
    expect(ofPackage([component(RECORD, {})]).fromNotListed).toEqual([]);
    expect(ofPackage([component(key('CustomMetadata', 'Billing_Rule.Other'), {})]).fromNotListed).toEqual([
      { type: 'CustomMetadata', name: 'tint__Default', to: AMOUNT },
    ]);
    // Nothing is told apart where every row is matched.
    expect(crossCheck(input([row(total, amount)], []))).toMatchObject({ notListed: [], fromNotListed: [] });
  });

  it('takes a standard object by its name, and a record of a custom metadata type by its id', () => {
    const rule = end('ValidationRule', 'Invoice__c.Amount_Positive');
    const record = end('CustomMetadata', 'Billing_Rule.Default');
    expect(record).toMatchObject({ type: 'Billing_Rule__mdt', name: 'Default' });
    const analysis = [
      component(POSITIVE, { active: true }, [reference(POSITIVE, ACCOUNT), reference(POSITIVE, RECORD)]),
      component(TOTAL, { formula: true }, [reference(TOTAL, RECORD)]),
    ];
    const rows = [row(rule, end('CustomObject', 'Account')), row(rule, record)];
    expect(crossCheck(input(rows, analysis))).toMatchObject({ rowsCompared: 2, pairs: 2, agreed: 2, missed: [] });

    // A component the org listed with an id is found by that id or not at all. A row with another id is no row
    // about it, whatever its type and its name say.
    const other = row(end('CustomField', 'Invoice__c.Total__c'), { ...record, id: 'm00xx0000000777AAA' });
    expect(crossCheck(input([other], analysis))).toMatchObject({ rowsNotMatched: 1, rowsCompared: 0 });
    const service = { type: 'ApexClass', id: '01pxx0000000777AAA', name: 'InvoiceService', namespace: null };
    expect(
      crossCheck({
        ...input([row(service, end('CustomField', 'Invoice__c.Amount__c'))], []),
        analysedTypes: ['ApexClass'],
      }),
    ).toMatchObject({ rowsNotMatched: 1, rowsNotHeld: 0 });

    // A record the org listed without an id has its type and its name, and nothing else.
    const listed: ListedId[] = [...LISTED, { type: 'CustomMetadata', fullName: 'Billing_Rule.Other', id: null }];
    const unlisted = { type: 'Billing_Rule__mdt', id: 'm00xx0000000778AAA', name: 'Other', namespace: null };
    expect(crossCheck({ ...input([row(rule, unlisted)], analysis), listed })).toMatchObject({
      rowsCompared: 1,
      missed: [{ from: POSITIVE, to: key('CustomMetadata', 'Billing_Rule.Other') }],
    });
    // One that came back under another name than the org listed it with is found by either name, as the
    // component the snapshot holds (decision record 0076).
    const cameBack: ListedId[] = [
      ...LISTED,
      { type: 'CustomMetadata', fullName: 'Billing_Rule.Other', listedAs: 'Billing_Rule.pkg__Other', id: null },
    ];
    const byListedName = { ...unlisted, namespace: 'pkg' };
    for (const named of [unlisted, byListedName]) {
      expect(crossCheck({ ...input([row(rule, named)], analysis), listed: cameBack })).toMatchObject({
        rowsCompared: 1,
        missed: [{ from: POSITIVE, to: key('CustomMetadata', 'Billing_Rule.Other') }],
      });
    }
    expect(crossCheck({ ...input([row(rule, byListedName)], analysis), listed })).toMatchObject({
      rowsNotMatched: 1,
      rowsCompared: 0,
    });
  });

  it('never takes a custom object by its name, which can be the name of a standard object', () => {
    // The org has the standard object `Order` and a custom object `Order__c`. The API names the custom one
    // without its ending.
    const listed: ListedId[] = [
      ...LISTED,
      { type: 'CustomObject', fullName: 'Order', id: null },
      { type: 'CustomObject', fullName: 'Order__c', id: '01Ixx0000000009AAA' },
    ];
    const rule = end('ValidationRule', 'Invoice__c.Amount_Positive');
    const analysis = [component(POSITIVE, { active: true }, [reference(POSITIVE, key('CustomObject', 'Order__c'))])];
    const custom = { type: 'CustomObject', id: '01Ixx0000000009AAA', name: 'Order', namespace: null };
    expect(crossCheck({ ...input([row(rule, custom)], analysis), listed })).toMatchObject({ agreed: 1, missed: [] });
    // With an id the org did not list, it is no component: not the custom object, and not the standard one.
    const unknown = { ...custom, id: '01Ixx0000000010AAA' };
    expect(crossCheck({ ...input([row(rule, unknown)], analysis), listed })).toMatchObject({
      rowsNotMatched: 1,
      rowsCompared: 0,
      missed: [],
    });
    // The standard object is named as one.
    const standard = { type: 'StandardEntity', id: 'Order', name: 'Order', namespace: null };
    expect(crossCheck({ ...input([row(rule, standard)], analysis), listed })).toMatchObject({
      missed: [{ from: POSITIVE, to: key('CustomObject', 'Order') }],
    });
  });

  it('lets the type of the row decide where the org lists one id under two types', () => {
    const listed: ListedId[] = [
      ...LISTED,
      { type: 'CustomTab', fullName: 'Invoice__c', id: '00Nxx0000000001AAA' },
      { type: 'Layout', fullName: 'Invoice__c-Invoice Layout', id: '00Nxx0000000002AAA' },
    ];
    const analysis = [component(TOTAL, { formula: true }, [reference(TOTAL, AMOUNT)])];
    const rows = [row(end('CustomField', 'Invoice__c.Total__c'), end('CustomField', 'Invoice__c.Amount__c'))];
    expect(crossCheck({ ...input(rows, analysis), listed })).toMatchObject({ rowsCompared: 1, agreed: 1, missed: [] });
    // A row whose type is neither of the two says nothing about which it is.
    const odd = [
      row(end('CustomField', 'Invoice__c.Total__c'), { ...end('CustomField', 'Invoice__c.Amount__c'), type: 'Odd' }),
    ];
    expect(crossCheck({ ...input(odd, analysis), listed })).toMatchObject({ rowsNotMatched: 1, rowsCompared: 0 });
  });

  it('compares the rows from a page layout, and counts what no row reports of one (decision record 0228)', () => {
    const LAYOUT = key('Layout', 'Invoice__c-Invoice Layout');
    const LINK = key('WebLink', 'Invoice__c.Print_Slip');
    const listed: ListedId[] = [
      ...LISTED,
      { type: 'Layout', fullName: 'Invoice__c-Invoice Layout', id: '00hxx0000000001AAA' },
      { type: 'WebLink', fullName: 'Invoice__c.Print_Slip', id: '00bxx0000000001AAA' },
    ];
    const layout: DependencyEnd = { type: 'Layout', id: '00hxx0000000001AAA', name: 'Invoice Layout', namespace: null };
    const link: DependencyEnd = { type: 'WebLink', id: '00bxx0000000001AAA', name: 'Print_Slip', namespace: null };
    const shown = (to: ComponentKey, via: string, more: Partial<Reference> = {}): Reference =>
      reference(LAYOUT, to, { origin: 'parser:xml', attrs: { via }, ...more });
    const read = component(LAYOUT, {}, [
      shown(AMOUNT, 'listed-field'),
      shown(TOTAL, 'sort'),
      shown(LINK, 'button', { kind: 'references' }),
      shown(ACCOUNT_NAME, 'listed-field', { resolution: 'external' }),
    ]);
    const types = [...TYPES, 'Layout'];
    const compare = (rows: readonly DependencyRow[]): CrossCheck =>
      crossCheck({ ...input(rows, [read]), listed, analysedTypes: types });
    // A row for a field the layout shows and for a link agrees.
    const result = compare([
      row(layout, end('CustomField', 'Invoice__c.Amount__c')),
      row(layout, link),
      row(layout, end('CustomField', 'Invoice__c.Status__c')),
    ]);
    expect(result).toMatchObject({
      rowsCompared: 3,
      agreed: 2,
      // A field that Salesforce reports and the reader gave no reference to: a column of a related list of
      // Salesforce, for one.
      missed: [{ from: LAYOUT, to: STATUS }],
      onlyOrgLens: [],
    });
    // What no row reports of a layout is counted, not listed: an org reported a row for some fields a layout shows
    // and none for others.
    expect(result.notReported).toEqual([
      { reason: 'other', pairs: 1 },
      { reason: 'standard-field', pairs: 1 },
    ]);
    // The type is one the analysis reads, so the pair it lacks is an error of the analysis.
    expect(
      crossCheckIssues(result, types).map(({ severity, code, details }) => ({ severity, code, ...details })),
    ).toEqual([{ severity: 'error', code: 'REFERENCE_MISSED', from: LAYOUT, to: STATUS, origin: 'dependency-api' }]);
  });

  it('counts a row to an object as covered when the analysis has a reference to a part of that object', () => {
    const rule = end('ValidationRule', 'Invoice__c.Amount_Positive');
    const rows = [
      // The object in $ObjectType, the custom metadata type behind $CustomMetadata, and a standard object.
      row(rule, end('CustomObject', 'Invoice__c')),
      row(rule, end('CustomObject', 'Billing_Rule__mdt')),
      row(rule, end('CustomObject', 'Account')),
      // An object of which the analysis has no part for this rule.
      row(rule, end('CustomObject', 'Payment__c')),
    ];
    expect(end('CustomObject', 'Billing_Rule__mdt')).toMatchObject({ type: 'CustomObject', name: 'Billing_Rule' });
    const result = crossCheck(
      input(rows, [
        component(POSITIVE, { active: true }, [
          reference(POSITIVE, AMOUNT),
          reference(POSITIVE, RECORD),
          reference(POSITIVE, ACCOUNT_NAME, { resolution: 'external' }),
        ]),
      ]),
    );
    expect(result).toMatchObject({
      rowsCompared: 4,
      pairs: 4,
      agreed: 0,
      coveredByPart: 3,
      missed: [{ from: POSITIVE, to: PAYMENT }],
    });
    // The reference to the part is one of a kind Salesforce reports, and it has no row of its own here.
    expect(result.onlyOrgLens).toEqual([
      { from: POSITIVE, to: AMOUNT },
      { from: POSITIVE, to: RECORD },
    ]);
    expect(result.notReported).toEqual([{ reason: 'standard-field', pairs: 1 }]);
    // A reference to the object itself agrees, and is not counted as covered.
    const direct = crossCheck(
      input(rows.slice(0, 1), [component(POSITIVE, { active: true }, [reference(POSITIVE, INVOICE)])]),
    );
    expect(direct).toMatchObject({ agreed: 1, coveredByPart: 0, missed: [] });
  });

  it('counts the rows of a type the analysis does not read under that type, and compares none of them', () => {
    const service = end('ApexClass', 'InvoiceService');
    const rows = [
      row(service, end('CustomField', 'Invoice__c.Amount__c')),
      row(service, end('CustomField', 'Invoice__c.Total__c')),
      // A class the org did not list: its type is still the one the API writes.
      row({ ...service, id: '01pxx0000000999AAA', name: 'Other' }, end('CustomField', 'Invoice__c.Amount__c')),
      // A record of a custom metadata type that refers to its type: its type is a name of the org.
      row(end('CustomMetadata', 'Billing_Rule.Default'), end('CustomObject', 'Billing_Rule__mdt')),
      row(
        { type: 'Other_Setting__mdt', id: 'm01xx0000000001AAA', name: 'One', namespace: null },
        end('CustomObject', 'Billing_Rule__mdt'),
      ),
      row({ type: 'Flow', id: '301xx0000000001AAA', name: 'Remind', namespace: null }, end('CustomObject', 'Account')),
    ];
    const result = crossCheck(input(rows, [component(AMOUNT, {}), component(TOTAL, {})]));
    expect(result).toMatchObject({
      rows: 6,
      rowsNotAnalysed: 6,
      // Sorted by type. No name of a custom metadata type stands in the place of a type.
      notAnalysed: [
        { type: 'ApexClass', rows: 3 },
        { type: 'CustomMetadata', rows: 2 },
        { type: 'Flow', rows: 1 },
      ],
      rowsCompared: 0,
      pairs: 0,
      missed: [],
    });
  });

  describe('of a flow', () => {
    const REMIND = key('Flow', 'Remind');
    const DECIDE = buildKey({ type: 'Flow', fullName: 'Remind', subs: [{ kind: 'element', name: 'Decide' }] });
    /** The active version of the flow, whose id the org does not list, and a newer draft, which it lists. */
    const ACTIVE_ID = '301xx0000000001AAA';
    const DRAFT_ID = '301xx0000000002AAA';
    const VERSIONS = [{ flow: 'Remind', active: ACTIVE_ID, latest: DRAFT_ID, others: [] }];
    const version = (id: string): DependencyEnd => ({ type: 'Flow', id, name: 'Remind', namespace: null });
    const ofFlow = (to: ComponentKey, via: string, more: Partial<Reference> = {}): Reference =>
      reference(DECIDE, to, { origin: 'parser:flow', attrs: { via }, ...more });
    const flowInput = (
      rows: readonly DependencyRow[],
      components: readonly AnalysedComponent[],
      more: Partial<CrossCheckInput> = {},
    ): CrossCheckInput => ({
      ...input(rows, components),
      listed: [...LISTED, { type: 'Flow', fullName: 'Remind', id: DRAFT_ID }],
      analysedTypes: [...TYPES, 'Flow'],
      ...more,
    });
    // The active version reads the amount. The draft reads the total as well.
    const rows = [
      row(version(ACTIVE_ID), end('CustomField', 'Invoice__c.Amount__c')),
      row(version(DRAFT_ID), end('CustomField', 'Invoice__c.Amount__c')),
      row(version(DRAFT_ID), end('CustomField', 'Invoice__c.Total__c')),
    ];
    // The analysis of the version the snapshot holds. Its references stand at an element, and are of the flow:
    // Salesforce counts a flow, not an element of it.
    const analysis = [component(REMIND, { status: 'Active' }), component(DECIDE, {}, [ofFlow(AMOUNT, 'path')])];

    it('compares the rows of the version the snapshot holds, and counts those of another version', () => {
      // The snapshot holds the active version, as the note of a newer one says.
      const held = crossCheck(flowInput(rows, analysis, { flowVersions: VERSIONS, newerVersions: [REMIND] }));
      expect(held).toMatchObject({
        rows: 3,
        rowsNotAnalysed: 0,
        rowsNotMatched: 0,
        rowsNotHeld: 0,
        rowsOtherVersion: 2,
        rowsCompared: 1,
        pairs: 1,
        agreed: 1,
        missed: [],
        onlyOrgLens: [],
      });
      // Without that note, the snapshot holds the version that came for the name of the flow, the latest one: here
      // the draft. A reference of the draft that the analysis lacks is then an error of it.
      const latest = crossCheck(flowInput(rows, analysis, { flowVersions: VERSIONS }));
      expect(latest).toMatchObject({
        rowsOtherVersion: 1,
        rowsCompared: 2,
        pairs: 2,
        agreed: 1,
        missed: [{ from: REMIND, to: TOTAL }],
      });
    });

    it('counts a pair to the object a lookup field the flow names leads to apart, as no issue (decision record 0159)', () => {
      const PAYMENT_LOOKUP = key('CustomField', 'Invoice__c.Payment__c');
      const RULES = key('CustomObject', 'Billing_Rule__mdt');
      const fields = [
        // The lookup field of the invoice says in its file that it leads to the account.
        component(LOOKUP, { type: 'Lookup' }, [defined(LOOKUP, ACCOUNT, 'lookup')]),
        component(PAYMENT_LOOKUP, { type: 'Lookup' }, [defined(PAYMENT_LOOKUP, PAYMENT, 'lookup')]),
      ];
      const result = crossCheck(
        flowInput(
          [
            row(version(ACTIVE_ID), end('CustomField', 'Invoice__c.Account__c')),
            row(version(ACTIVE_ID), end('CustomObject', 'Account')),
            // The flow names a field of the payment as well, so the pair to the payment is covered by that part.
            row(version(ACTIVE_ID), end('CustomObject', 'Payment__c')),
            // Nothing the flow names leads to the custom metadata type.
            row(version(ACTIVE_ID), end('CustomObject', 'Billing_Rule__mdt')),
            // A rule that names the lookup field does not reach the object so: only a flow is known to.
            row(end('ValidationRule', 'Invoice__c.Amount_Positive'), end('CustomObject', 'Account')),
          ],
          [
            component(REMIND, { status: 'Active' }),
            component(DECIDE, {}, [
              ofFlow(LOOKUP, 'path'),
              ofFlow(PAYMENT_LOOKUP, 'path', { kind: 'writes' }),
              ofFlow(PAYMENT_AMOUNT, 'path'),
            ]),
            component(POSITIVE, { active: true }, [reference(POSITIVE, LOOKUP)]),
            ...fields,
          ],
          { flowVersions: VERSIONS, newerVersions: [REMIND] },
        ),
      );
      expect(result).toMatchObject({
        rowsCompared: 5,
        pairs: 5,
        agreed: 1,
        // The pair to the payment, of which the flow names a field.
        coveredByPart: 1,
        throughLookup: [{ from: REMIND, to: ACCOUNT }],
        missed: [
          { from: REMIND, to: RULES },
          { from: POSITIVE, to: ACCOUNT },
        ],
      });
      expect(
        result.agreed +
          result.coveredByPart +
          result.missed.length +
          result.notRead.length +
          result.throughComponent.length +
          result.throughBundle.length +
          result.noMetadata.length +
          result.throughLookup.length +
          result.byApplication.length +
          result.ofAggregate.length +
          result.polymorphic.length +
          result.recordPage.length +
          result.notFollowed.length,
      ).toBe(result.pairs);
      expect(crossCheckIssues(result, [...TYPES, 'Flow']).map(({ details }) => details)).toEqual([
        { from: REMIND, to: RULES, origin: 'dependency-api' },
        { from: POSITIVE, to: ACCOUNT, origin: 'dependency-api' },
      ]);
      // Without the file of the field, nothing says where it leads, and the pair stays missed.
      const unknown = crossCheck(
        flowInput(
          [row(version(ACTIVE_ID), end('CustomObject', 'Account'))],
          [component(REMIND, { status: 'Active' }), component(DECIDE, {}, [ofFlow(LOOKUP, 'path')])],
          { flowVersions: VERSIONS, newerVersions: [REMIND] },
        ),
      );
      expect(unknown).toMatchObject({ throughLookup: [], missed: [{ from: REMIND, to: ACCOUNT }] });
    });

    it('counts apart a pair to an object a lookup of several objects leads to, where no file of the flow names it (decision record 0193)', () => {
      const TASK = key('CustomObject', 'Task');
      const WHAT = key('CustomField', 'Task.WhatId');
      // The description of the task gives `WhatId` the account and the invoice, and no other lookup more than one object.
      const several = new Map([[WHAT, new Set<string>([ACCOUNT, INVOICE])]]);
      /** The file of the flow names the task, and the invoice where `naming` says so. */
      const namesOf =
        (naming: readonly string[] = []) =>
        (component: string, name: string): boolean =>
          component === REMIND && ['task', ...naming].includes(name.toLowerCase());
      const rows = [
        row(version(ACTIVE_ID), end('CustomObject', 'Invoice__c')),
        // `WhatId` does not lead to the payment.
        row(version(ACTIVE_ID), end('CustomObject', 'Payment__c')),
        // A rule that refers to the field: only a flow is known to be reported so.
        row(end('ValidationRule', 'Invoice__c.Amount_Positive'), end('CustomObject', 'Account')),
      ];
      const ofTheFlow = (references: readonly Reference[], more: Partial<CrossCheckInput> = {}): CrossCheckInput =>
        flowInput(
          rows,
          [
            component(REMIND, { status: 'Active' }),
            component(DECIDE, {}, references),
            component(POSITIVE, { active: true }, [reference(POSITIVE, WHAT)]),
            // The lookup field of the invoice says in its file that it leads to the account.
            component(LOOKUP, { type: 'Lookup' }, [defined(LOOKUP, ACCOUNT, 'lookup')]),
          ],
          { flowVersions: VERSIONS, newerVersions: [REMIND], several, names: namesOf(), ...more },
        );
      // The flow sets the field of the task, and refers to nothing else.
      const result = crossCheck(ofTheFlow([ofFlow(WHAT, 'path', { kind: 'writes' })]));
      expect(result).toMatchObject({
        rowsCompared: 3,
        pairs: 3,
        agreed: 0,
        polymorphic: [{ from: REMIND, to: INVOICE }],
        missed: [
          { from: REMIND, to: PAYMENT },
          { from: POSITIVE, to: ACCOUNT },
        ],
      });
      expect(
        result.agreed +
          result.coveredByPart +
          result.missed.length +
          result.notRead.length +
          result.throughComponent.length +
          result.throughBundle.length +
          result.noMetadata.length +
          result.throughLookup.length +
          result.byApplication.length +
          result.ofAggregate.length +
          result.polymorphic.length +
          result.recordPage.length +
          result.notFollowed.length,
      ).toBe(result.pairs);
      expect(crossCheckIssues(result, [...TYPES, 'Flow']).map(({ details }) => details)).toEqual([
        { from: REMIND, to: PAYMENT, origin: 'dependency-api' },
        { from: POSITIVE, to: ACCOUNT, origin: 'dependency-api' },
      ]);
      // The flow names the task alone, as a flow that gets records of it does: no field of it leads to the invoice.
      expect(crossCheck(ofTheFlow([ofFlow(TASK, 'object')]))).toMatchObject({
        polymorphic: [],
        missed: [
          { from: REMIND, to: INVOICE },
          { from: REMIND, to: PAYMENT },
          { from: POSITIVE, to: ACCOUNT },
        ],
      });
      // A file of the flow names the invoice, in a way no reader reads: the pair stays an error.
      const named = crossCheck(ofTheFlow([ofFlow(WHAT, 'path')], { names: namesOf(['invoice__c']) }));
      expect(named).toMatchObject({
        polymorphic: [],
        missed: [
          { from: REMIND, to: INVOICE },
          { from: REMIND, to: PAYMENT },
          { from: POSITIVE, to: ACCOUNT },
        ],
      });
      // Without the descriptions, or without the files, nothing shows it.
      for (const without of [{ several: undefined }, { names: undefined }]) {
        expect(crossCheck(ofTheFlow([ofFlow(WHAT, 'path')], without))).toMatchObject({
          polymorphic: [],
          missed: [
            { from: REMIND, to: INVOICE },
            { from: REMIND, to: PAYMENT },
            { from: POSITIVE, to: ACCOUNT },
          ],
        });
      }
      // A flow that refers to a field of an object of no pair, which leads to no object.
      expect(crossCheck(ofTheFlow([ofFlow(ACCOUNT_NAME, 'path')]))).toMatchObject({
        polymorphic: [],
        missed: [
          { from: REMIND, to: INVOICE },
          { from: REMIND, to: PAYMENT },
          { from: POSITIVE, to: ACCOUNT },
        ],
      });
      // A pair that a lookup field whose file says where it leads explains is counted by that reason first.
      const both = crossCheck(
        flowInput(
          [row(version(ACTIVE_ID), end('CustomObject', 'Account'))],
          [
            component(REMIND, { status: 'Active' }),
            component(DECIDE, {}, [ofFlow(WHAT, 'path'), ofFlow(LOOKUP, 'path')]),
            component(LOOKUP, { type: 'Lookup' }, [defined(LOOKUP, ACCOUNT, 'lookup')]),
          ],
          { flowVersions: VERSIONS, newerVersions: [REMIND], several, names: namesOf() },
        ),
      );
      expect(both).toMatchObject({ throughLookup: [{ from: REMIND, to: ACCOUNT }], polymorphic: [], missed: [] });
    });

    it('takes the id the org listed a flow with for its latest version where the org named no version', () => {
      // The rows of the active version name an id that nothing names: they cannot be matched.
      const held = crossCheck(flowInput(rows, analysis, { newerVersions: [REMIND] }));
      expect(held).toMatchObject({ rowsOtherVersion: 2, rowsNotMatched: 1, rowsCompared: 0, missed: [] });
      // A flow without a newer version: the version the org listed is the one the snapshot holds.
      expect(crossCheck(flowInput(rows.slice(1, 2), analysis))).toMatchObject({ rowsCompared: 1, agreed: 1 });
    });

    it('finds a flow by the id of any of its versions, in either length, and knows which one the snapshot holds', () => {
      const versionOf = versionMatcher(flowInput([], []).listed, VERSIONS, [REMIND]);
      expect(versionOf(version(ACTIVE_ID))).toEqual({ key: REMIND, held: true });
      expect(versionOf(version(ACTIVE_ID.slice(0, 15)))).toEqual({ key: REMIND, held: true });
      expect(versionOf(version(DRAFT_ID))).toEqual({ key: REMIND, held: false });
      // The listed id is that of the latest version, also where the org named no version.
      expect(versionMatcher(flowInput([], []).listed, [], [])(version(DRAFT_ID))).toEqual({ key: REMIND, held: true });
      // Only an end of the type Flow is a version of a flow.
      expect(versionOf({ ...version(ACTIVE_ID), type: 'ApexClass' })).toBeNull();
      expect(versionOf(version('301xx0000000009AAA'))).toBeNull();
      // An id the org names for two flows stands for neither.
      const twice = [...VERSIONS, { flow: 'Other', active: ACTIVE_ID, latest: null, others: [] }];
      expect(versionMatcher([], twice, [])(version(ACTIVE_ID))).toEqual({ key: null, held: false });
      expect(crossCheck(flowInput(rows.slice(0, 1), analysis, { flowVersions: twice }))).toMatchObject({
        rowsNotMatched: 1,
        rowsCompared: 0,
      });
      // Also where the org listed a flow with that id: the rows of the draft are not matched, and so are not held
      // against the analysis of the active version.
      const listedTwice = [...VERSIONS, { flow: 'Other', active: DRAFT_ID, latest: null, others: [] }];
      expect(
        crossCheck(flowInput(rows, analysis, { flowVersions: listedTwice, newerVersions: [REMIND] })),
      ).toMatchObject({ rowsNotMatched: 2, rowsOtherVersion: 0, rowsCompared: 1, agreed: 1, missed: [] });
    });

    it('counts the rows of a version that is neither active nor the latest as of another version', () => {
      // An older version that a deploy left behind, which reads the total.
      const OLD_ID = '301xx0000000003AAA';
      const old = row(version(OLD_ID), end('CustomField', 'Invoice__c.Total__c'));
      const withOld = [{ flow: 'Remind', active: ACTIVE_ID, latest: DRAFT_ID, others: [OLD_ID] }];
      const { listed } = flowInput([], []);
      // Without its id, the row names a component the org did not list.
      expect(
        crossCheck(flowInput([...rows, old], analysis, { flowVersions: VERSIONS, newerVersions: [REMIND] })),
      ).toMatchObject({ rowsNotMatched: 1, rowsOtherVersion: 2, rowsCompared: 1, missed: [] });
      // With it, the row is of another version, whichever version the snapshot holds, and nothing is missed.
      expect(
        crossCheck(flowInput([...rows, old], analysis, { flowVersions: withOld, newerVersions: [REMIND] })),
      ).toMatchObject({ rowsNotMatched: 0, rowsOtherVersion: 3, rowsCompared: 1, agreed: 1, missed: [] });
      expect(crossCheck(flowInput([...rows, old], analysis, { flowVersions: withOld }))).toMatchObject({
        rowsNotMatched: 0,
        rowsOtherVersion: 2,
        rowsCompared: 2,
        missed: [{ from: REMIND, to: TOTAL }],
      });
      for (const held of [[], [REMIND]]) {
        expect(versionMatcher(listed, withOld, held)(version(OLD_ID))).toEqual({ key: REMIND, held: false });
        expect(versionMatcher(listed, withOld, held)(version(OLD_ID.slice(0, 15)))).toEqual({
          key: REMIND,
          held: false,
        });
      }
      // A row to the old version is a row to the flow.
      const caller: DependencyEnd = { type: 'Flow', id: '301xx0000000005AAA', name: 'Caller', namespace: null };
      expect(versionMatcher(listed, withOld, [])(version(OLD_ID))?.key).toBe(REMIND);
      expect(
        crossCheck(
          flowInput([row(caller, version(OLD_ID))], [component(key('Flow', 'Caller'), { status: 'Active' })], {
            listed: [...listed, { type: 'Flow', fullName: 'Caller', id: caller.id }],
            flowVersions: withOld,
          }),
        ),
      ).toMatchObject({ rowsNotMatched: 0, rowsCompared: 1, missed: [{ from: key('Flow', 'Caller'), to: REMIND }] });
    });

    it('takes the id the org listed a flow with for its latest version where the org names it as another one', () => {
      const NEW_ID = '301xx0000000004AAA';
      const { listed } = flowInput([], []);
      // `FlowDefinition` gave no latest version, so every version but the active one came as another version.
      const noLatest = [{ flow: 'Remind', active: ACTIVE_ID, latest: null, others: [DRAFT_ID] }];
      // A version was made after the listing: the org listed the flow with the id of the draft, which the snapshot
      // holds.
      const madeAfter = [{ flow: 'Remind', active: ACTIVE_ID, latest: NEW_ID, others: [DRAFT_ID] }];
      for (const flowVersions of [noLatest, madeAfter]) {
        expect(versionMatcher(listed, flowVersions, [])(version(DRAFT_ID))).toEqual({ key: REMIND, held: true });
        expect(versionMatcher(listed, flowVersions, [REMIND])(version(DRAFT_ID))).toEqual({ key: REMIND, held: false });
        expect(crossCheck(flowInput(rows, analysis, { flowVersions }))).toEqual(
          crossCheck(flowInput(rows, analysis, { flowVersions: VERSIONS })),
        );
      }
      // The latest version that `FlowDefinition` names is held as well, as before a version was named as another
      // one. Another version that is not the one the org listed stays another version.
      expect(versionMatcher(listed, madeAfter, [])(version(NEW_ID))).toEqual({ key: REMIND, held: true });
      const older = [{ flow: 'Remind', active: ACTIVE_ID, latest: DRAFT_ID, others: [NEW_ID] }];
      expect(versionMatcher(listed, older, [])(version(NEW_ID))).toEqual({ key: REMIND, held: false });
    });

    it('takes a flow under the name the org listed it with, where FlowDefinition writes its name otherwise', () => {
      // `FlowDefinition` gives the prefix of a package in a field of its own, and the listing need not write it.
      const prefixed = [{ flow: 'acme__Remind', active: ACTIVE_ID, latest: DRAFT_ID, others: [] }];
      const { listed } = flowInput([], []);
      expect(versionMatcher(listed, prefixed, [REMIND])(version(ACTIVE_ID))).toEqual({ key: REMIND, held: true });
      expect(crossCheck(flowInput(rows, analysis, { flowVersions: prefixed, newerVersions: [REMIND] }))).toEqual(
        crossCheck(flowInput(rows, analysis, { flowVersions: VERSIONS, newerVersions: [REMIND] })),
      );
      // A flow the org did not list with the id of its latest version goes by the name the org named it with, and
      // the id it listed a flow with is that of the latest version of the flow it listed.
      const elsewhere = [{ flow: 'acme__Remind', active: ACTIVE_ID, latest: '301xx0000000003AAA', others: [] }];
      expect(versionMatcher(listed, elsewhere, [])(version(ACTIVE_ID))).toEqual({
        key: key('Flow', 'acme__Remind'),
        held: false,
      });
      expect(versionMatcher(listed, elsewhere, [])(version(DRAFT_ID))).toEqual({ key: REMIND, held: true });
    });

    it('counts the flows the org listed and named no version of, by the id it listed them with or their name', () => {
      const listed: ListedId[] = [
        { type: 'Flow', fullName: 'Remind', id: DRAFT_ID },
        { type: 'Flow', fullName: 'Caller', id: '301xx0000000005AAA' },
        { type: 'ApexClass', fullName: 'InvoiceService', id: '01pxx0000000001AAA' },
      ];
      expect(flowsNotNamed(listed, [])).toBe(2);
      expect(flowsNotNamed(listed, VERSIONS)).toBe(1);
      expect(
        flowsNotNamed(listed, [{ flow: 'acme__Remind', active: null, latest: DRAFT_ID.slice(0, 15), others: [] }]),
      ).toBe(1);
      expect(flowsNotNamed(listed, [...VERSIONS, { flow: 'Caller', active: null, latest: null, others: [] }])).toBe(0);
    });

    it('takes a row to a flow as a row to the flow, whichever version of it the row names', () => {
      // A flow that starts the flow above as a subflow. It has one version, which the org lists.
      const CALLER = key('Flow', 'Caller');
      const CALL = buildKey({ type: 'Flow', fullName: 'Caller', subs: [{ kind: 'element', name: 'Call' }] });
      const caller: DependencyEnd = { type: 'Flow', id: '301xx0000000005AAA', name: 'Caller', namespace: null };
      const result = crossCheck(
        flowInput(
          [row(caller, version(ACTIVE_ID)), row(caller, version(DRAFT_ID))],
          [
            ...analysis,
            component(CALLER, { status: 'Active' }),
            component(CALL, {}, [
              reference(CALL, REMIND, { kind: 'calls', origin: 'parser:flow', attrs: { via: 'action' } }),
            ]),
          ],
          {
            listed: [...flowInput([], []).listed, { type: 'Flow', fullName: 'Caller', id: caller.id }],
            flowVersions: VERSIONS,
            newerVersions: [REMIND],
          },
        ),
      );
      expect(result).toMatchObject({ rowsOtherVersion: 0, rowsCompared: 2, pairs: 1, agreed: 1, missed: [] });
    });

    it('counts the rows of a flow the snapshot does not hold as such, of whichever version', () => {
      const result = crossCheck(
        flowInput(rows, [component(REMIND, null, [], false)], { flowVersions: VERSIONS, newerVersions: [REMIND] }),
      );
      expect(result).toMatchObject({ rowsNotHeld: 3, rowsOtherVersion: 0, rowsCompared: 0, missed: [] });
    });

    it('counts the rows of a flow the snapshot holds and did not analyse as such, of whichever version', () => {
      // Its file holds no content, as Salesforce hands out a flow of a managed package (decision record 0144).
      const result = crossCheck(
        flowInput(rows, [component(REMIND, null)], { flowVersions: VERSIONS, newerVersions: [REMIND] }),
      );
      expect(result).toMatchObject({ rowsNotHeld: 3, rowsOtherVersion: 0, rowsCompared: 0, missed: [] });
      expect(crossCheckIssues(result, TYPES)).toEqual([]);
    });

    it('says of every reference of a flow without a row whether Salesforce reports that kind', () => {
      const SETTING = key('CustomObject', 'Settings__c');
      const GRACE = key('CustomField', 'Settings__c.Grace__c');
      const FEE = key('CustomField', 'Settings__c.Fee__c');
      const PERMISSION = key('CustomPermission', 'Approve');
      const CREDIT_NOTE = key('RecordType', 'Invoice__c.Credit_Note');
      const components = [
        component(REMIND, { status: 'Active' }),
        component(DECIDE, {}, [
          // A custom field in a formula, a subflow, and a record type a condition compares a text with.
          ofFlow(AMOUNT, 'formula'),
          ofFlow(key('Flow', 'Other'), 'action', { kind: 'calls' }),
          ofFlow(CREDIT_NOTE, 'text', { kind: 'references', confidence: 'probable' }),
          // A custom permission and a field of a custom setting that only a formula names.
          ofFlow(PERMISSION, 'formula', { kind: 'references' }),
          ofFlow(FEE, 'formula'),
          // A field of the custom setting that a condition names as well.
          ofFlow(GRACE, 'formula'),
          ofFlow(GRACE, 'path'),
          ofFlow(ACCOUNT_NAME, 'path', { resolution: 'external' }),
        ]),
        component(SETTING, { customSettingsType: 'Hierarchy' }),
      ];
      const result = crossCheck(flowInput([], components));
      expect(result.onlyOrgLens).toEqual([
        { from: REMIND, to: AMOUNT },
        { from: REMIND, to: GRACE },
      ]);
      expect(result.notReported).toEqual([
        { reason: 'global-variable', pairs: 2 },
        { reason: 'name-in-text', pairs: 1 },
        { reason: 'standard-field', pairs: 1 },
        { reason: 'subflow', pairs: 1 },
      ]);
      expect(crossCheckIssues(result, TYPES)).toEqual([]);
    });
  });

  it('does not compare a row from a component the snapshot does not hold or that was not analysed', () => {
    const rows = [
      row(end('CustomField', 'Invoice__c.Total__c'), end('CustomField', 'Invoice__c.Amount__c')),
      row(end('CustomField', 'Invoice__c.Status__c'), end('CustomField', 'Invoice__c.Amount__c')),
      row(end('ValidationRule', 'Invoice__c.Amount_Positive'), end('CustomField', 'Invoice__c.Amount__c')),
    ];
    const result = crossCheck(
      input(rows, [
        // Named by another component and not in the snapshot.
        component(TOTAL, null, [], false),
        // In the snapshot, and its file could not be analysed.
        component(STATUS, null),
        // The rule is no component of the analysis at all.
        component(AMOUNT, {}),
      ]),
    );
    expect(result).toMatchObject({ rowsNotHeld: 3, rowsCompared: 0, pairs: 0, missed: [] });
    expect(crossCheckIssues(result, TYPES)).toEqual([]);
  });

  it('counts a pair once however many rows give it, and no pair of a component with itself', () => {
    const total = end('CustomField', 'Invoice__c.Total__c');
    const amount = end('CustomField', 'Invoice__c.Amount__c');
    const result = crossCheck(
      input(
        [row(total, amount), row(total, { ...amount, id: amount.id.slice(0, 15) }), row(total, total)],
        [component(TOTAL, { formula: true }, [reference(TOTAL, AMOUNT), reference(TOTAL, TOTAL)])],
      ),
    );
    expect(result).toMatchObject({ rows: 3, rowsCompared: 3, pairs: 1, agreed: 1, missed: [], onlyOrgLens: [] });
  });

  it('says of every reference without a row whether Salesforce reports that kind, and counts the others by reason', () => {
    const components = [
      // A formula field: its formula is reported. A standard field and a standard object in it are not.
      component(TOTAL, { type: 'Currency', formula: true }, [
        reference(TOTAL, AMOUNT),
        reference(TOTAL, ACCOUNT_NAME, { resolution: 'external' }),
        reference(TOTAL, ACCOUNT, { resolution: 'external' }),
      ]),
      // A field without a formula has one in its default value.
      component(AMOUNT, { type: 'Currency' }, [reference(AMOUNT, RATE)]),
      // A lookup: the object it goes to, the field its filter reads, and the field it shows.
      component(LOOKUP, { type: 'Lookup' }, [
        defined(LOOKUP, INVOICE, 'lookup'),
        defined(LOOKUP, STATUS, 'filter'),
        defined(LOOKUP, AMOUNT, 'display-field'),
      ]),
      // A roll-up summary: the field it sums is not reported, the field in its filter is.
      component(PAYMENT_AMOUNT, { type: 'Summary' }, [
        defined(PAYMENT_AMOUNT, AMOUNT, 'summary'),
        defined(PAYMENT_AMOUNT, STATUS, 'filter'),
      ]),
      // A picklist: its controlling field and its value set.
      component(STATUS, { type: 'Picklist' }, [
        defined(STATUS, LOOKUP, 'controlling-field'),
        defined(STATUS, RATE, 'value-set'),
        defined(STATUS, TOTAL, 'something-else'),
      ]),
      // A rule that is active is reported, one that is not active is not.
      component(POSITIVE, { active: true }, [reference(POSITIVE, AMOUNT)]),
      component(OLD_RULE, { active: false }, [reference(OLD_RULE, AMOUNT)]),
    ];
    const result = crossCheck(input([], components));
    expect(result.onlyOrgLens).toEqual([
      { from: TOTAL, to: AMOUNT },
      { from: PAYMENT_AMOUNT, to: STATUS },
      { from: POSITIVE, to: AMOUNT },
    ]);
    expect(result.notReported).toEqual([
      { reason: 'controlling-field', pairs: 1 },
      { reason: 'default-value', pairs: 1 },
      { reason: 'display-field', pairs: 1 },
      { reason: 'inactive-rule', pairs: 1 },
      { reason: 'lookup', pairs: 1 },
      { reason: 'lookup-filter', pairs: 1 },
      { reason: 'other', pairs: 1 },
      { reason: 'roll-up-summary', pairs: 1 },
      { reason: 'standard-field', pairs: 1 },
      { reason: 'standard-object', pairs: 1 },
      { reason: 'value-set', pairs: 1 },
    ]);
    // Nothing that only the analysis has is an error of it.
    expect(result.missed).toEqual([]);
    expect(crossCheckIssues(result, TYPES)).toEqual([]);
  });

  it('compares the type of a record and the custom fields of a field set, and nothing else of the three', () => {
    const TYPE = key('CustomObject', 'Billing_Rule__mdt');
    const SET = key('FieldSet', 'Invoice__c.Summary');
    const KIND = key('RecordType', 'Invoice__c.Credit_Note');
    const listedField = { origin: 'parser:xml', attrs: { via: 'listed-field' } } as const;
    const components = [
      // A record: its type is reported. The field it gives a value, the object a value names and a name in a
      // text are not.
      component(RECORD, {}, [
        defined(RECORD, TYPE, 'record-of'),
        defined(RECORD, RATE, 'listed-field'),
        defined(RECORD, INVOICE, 'value'),
        reference(RECORD, AMOUNT, {
          kind: 'references',
          origin: 'parser:xml',
          confidence: 'probable',
          attrs: { via: 'text' },
        }),
      ]),
      // A field set: its custom fields are reported, a standard one is not.
      component(SET, {}, [
        reference(SET, AMOUNT, listedField),
        reference(SET, ACCOUNT_NAME, { ...listedField, resolution: 'external' }),
      ]),
      // A record type: nothing, not the picklist whose values it limits.
      component(KIND, { active: true }, [defined(KIND, STATUS, 'listed-field')]),
    ];
    const analysedTypes = [...TYPES, 'CustomMetadata', 'FieldSet', 'RecordType'];
    const result = crossCheck({ ...input([], components), analysedTypes });
    expect(result.onlyOrgLens).toEqual([
      { from: RECORD, to: TYPE },
      { from: SET, to: AMOUNT },
    ]);
    expect(result.notReported).toEqual([
      { reason: 'custom-metadata', pairs: 3 },
      { reason: 'record-type', pairs: 1 },
      { reason: 'standard-field', pairs: 1 },
    ]);
    // The row from the record to its type, which Salesforce writes with the name of the type as its type.
    const rows = [row(end('CustomMetadata', 'Billing_Rule.Default'), end('CustomObject', 'Billing_Rule__mdt'))];
    expect(crossCheck({ ...input(rows, components), analysedTypes })).toMatchObject({
      rowsNotAnalysed: 0,
      rowsCompared: 1,
      agreed: 1,
      missed: [],
      onlyOrgLens: [{ from: SET, to: AMOUNT }],
    });
  });

  it('compares the Lightning page that overrides an action of an object, and counts the other overrides', () => {
    const PAGE = key('FlexiPage', 'Invoice_Record_Page');
    const EDIT = key('ApexPage', 'Invoice_Edit');
    const CREATE = key('AuraDefinitionBundle', 'createInvoice');
    // `LISTED` has the Lightning page.
    const listed: ListedId[] = [...LISTED, { type: 'ApexPage', fullName: 'Invoice_Edit', id: '066xx0000000001AAA' }];
    const components = [
      component(INVOICE, {}, [
        defined(INVOICE, PAGE, 'action-override'),
        defined(INVOICE, EDIT, 'action-override'),
        defined(INVOICE, CREATE, 'action-override'),
      ]),
    ];
    // Without a row, the page is a pair of a kind Salesforce reports. Whether it reports the other two is not known.
    const alone = crossCheck({ ...input([], components), listed });
    expect(alone.onlyOrgLens).toEqual([{ from: INVOICE, to: PAGE }]);
    expect(alone.notReported).toEqual([{ reason: 'action-override', pairs: 2 }]);
    // With the rows Salesforce writes for the two pages, both agree.
    const rows = [
      row(end('CustomObject', 'Invoice__c'), end('FlexiPage', 'Invoice_Record_Page', { id: '0M0xx0000000001AAA' })),
      row(end('CustomObject', 'Invoice__c'), end('ApexPage', 'Invoice_Edit', { id: '066xx0000000001AAA' })),
    ];
    expect(crossCheck({ ...input(rows, components), listed })).toMatchObject({
      rowsCompared: 2,
      agreed: 2,
      missed: [],
      onlyOrgLens: [],
      notReported: [{ reason: 'action-override', pairs: 1 }],
    });
  });

  it('counts every pair of a profile, a permission set, a muting permission set and a group with the reason permission', () => {
    const PROFILE = key('Profile', 'Billing_Clerk');
    const SET = key('PermissionSet', 'Invoice_Viewer');
    const MUTING = key('MutingPermissionSet', 'Invoice_No_Create');
    const GROUP = key('PermissionSetGroup', 'Billing_Team');
    const grant = (from: ComponentKey, to: ComponentKey, more: Partial<Reference> = {}): Reference =>
      reference(from, to, { kind: 'grants', origin: 'parser:xml', attrs: { via: 'permission' }, ...more });
    const components = [
      // A grant on a standard field and on a standard object counts as a grant, not as a standard field or object.
      component(PROFILE, {}, [
        grant(PROFILE, AMOUNT),
        grant(PROFILE, ACCOUNT_NAME, { resolution: 'external' }),
        grant(PROFILE, ACCOUNT, { resolution: 'external' }),
      ]),
      component(SET, {}, [grant(SET, INVOICE)]),
      component(MUTING, {}, [grant(MUTING, INVOICE, { attrs: { via: 'permission', muted: true } })]),
      component(GROUP, {}, [defined(GROUP, SET, 'group'), defined(GROUP, MUTING, 'group')]),
    ];
    const analysedTypes = [...TYPES, 'Profile', 'PermissionSet', 'MutingPermissionSet', 'PermissionSetGroup'];
    expect(crossCheck({ ...input([], components), analysedTypes })).toMatchObject({
      rowsCompared: 0,
      missed: [],
      onlyOrgLens: [],
      notReported: [{ reason: 'permission', pairs: 7 }],
    });
  });

  it('compares the custom fields of an email template, and counts what a report type and a quick action name', () => {
    const TEMPLATE = key('EmailTemplate', 'Billing/Overdue');
    const REPORT_TYPE = key('ReportType', 'Invoices');
    const ACTION = key('QuickAction', 'Invoice__c.Mark_Paid');
    const mergeField = { origin: 'parser:xml', attrs: { via: 'merge-field' } } as const;
    const components = [
      // The template: its custom field is reported, a standard one is not.
      component(TEMPLATE, {}, [
        reference(TEMPLATE, AMOUNT, mergeField),
        reference(TEMPLATE, ACCOUNT_NAME, { ...mergeField, resolution: 'external' }),
      ]),
      // What the API reports of a report type and of a quick action was not measured (decision record 0077).
      component(REPORT_TYPE, {}, [
        defined(REPORT_TYPE, INVOICE, 'object'),
        defined(REPORT_TYPE, AMOUNT, 'listed-field'),
      ]),
      component(ACTION, {}, [
        reference(ACTION, STATUS, { kind: 'writes', origin: 'parser:xml', attrs: { via: 'assignment' } }),
      ]),
    ];
    const analysedTypes = [...TYPES, 'EmailTemplate', 'QuickAction', 'ReportType'];
    const result = crossCheck({ ...input([], components), analysedTypes });
    expect(result.onlyOrgLens).toEqual([{ from: TEMPLATE, to: AMOUNT }]);
    expect(result.notReported).toEqual([
      { reason: 'quick-action', pairs: 1 },
      { reason: 'report-type', pairs: 2 },
      { reason: 'standard-field', pairs: 1 },
    ]);
    expect(crossCheckIssues(result, TYPES)).toEqual([]);
  });

  it('counts the external credential of a named credential, which the test org did not report', () => {
    const GATEWAY = key('NamedCredential', 'Billing_Gateway');
    const AUTH = key('ExternalCredential', 'Billing_Gateway_Auth');
    const components = [component(GATEWAY, {}, [defined(GATEWAY, AUTH, 'credential')])];
    const analysedTypes = [...TYPES, 'NamedCredential'];
    const result = crossCheck({ ...input([], components), analysedTypes });
    expect(result).toMatchObject({ onlyOrgLens: [], notReported: [{ reason: 'credential', pairs: 1 }], missed: [] });
    expect(crossCheckIssues(result, TYPES)).toEqual([]);
    // A row for the pair, should an org report it, agrees.
    const listed: ListedId[] = [
      ...LISTED,
      { type: 'NamedCredential', fullName: 'Billing_Gateway', id: '0XAxx0000000001AAA' },
      { type: 'ExternalCredential', fullName: 'Billing_Gateway_Auth', id: '0pTxx0000000001AAA' },
    ];
    const rows = [
      row(
        end('NamedCredential', 'Billing_Gateway', { id: '0XAxx0000000001AAA' }),
        end('ExternalCredential', 'Billing_Gateway_Auth', { id: '0pTxx0000000001AAA' }),
      ),
    ];
    expect(crossCheck({ ...input(rows, components), analysedTypes, listed })).toMatchObject({
      rowsCompared: 1,
      agreed: 1,
      missed: [],
      onlyOrgLens: [],
      notReported: [],
    });
  });

  it('leaves out of both lists what a component of a type that was not analysed refers to, and a name without a target', () => {
    const record = component(RECORD, {}, [reference(RECORD, RATE)]);
    const unresolved = validateReference({
      from: TOTAL,
      to: null,
      toType: 'CustomField',
      toNameRaw: 'Dicsount__c',
      kind: 'reads',
      origin: 'parser:formula',
      confidence: 'confirmed',
      resolution: 'unresolved',
      location: { file: 'objects/x.xml', line: 1, column: 1 },
    });
    const result = crossCheck(input([], [record, component(TOTAL, { formula: true }, [unresolved])]));
    expect(result).toMatchObject({ onlyOrgLens: [], notReported: [] });
  });

  describe('of an application', () => {
    const BILLING = key('CustomApplication', 'Billing');
    const PAGE = key('FlexiPage', 'Invoice_Record_Page');
    const UTILITY = key('FlexiPage', 'Billing_Utility_Bar');
    const TAB = key('CustomTab', 'Invoice__c');
    const LOGO = key('ContentAsset', 'billingLogo');
    const WITH_APPLICATIONS = [...TYPES, 'CustomApplication'];
    const ofApplication = (rows: readonly DependencyRow[], references: readonly Reference[]): CrossCheckInput => ({
      ...input(rows, [component(INVOICE, {}), component(PAYMENT, {}), component(BILLING, {}, references)]),
      analysedTypes: WITH_APPLICATIONS,
    });

    it('counts apart a pair from an object to the page an application assigns to it, and gives a tab its reason', () => {
      const result = crossCheck(
        ofApplication(
          [
            row(end('CustomObject', 'Invoice__c'), end('FlexiPage', 'Invoice_Record_Page')),
            row(end('CustomApplication', 'Billing'), end('FlexiPage', 'Invoice_Record_Page')),
            // The application assigns the page to invoices, not to payments.
            row(end('CustomObject', 'Payment__c'), end('FlexiPage', 'Invoice_Record_Page')),
          ],
          [
            defined(BILLING, PAGE, 'action-override'),
            defined(BILLING, INVOICE, 'action-override'),
            defined(BILLING, TAB, 'tab'),
          ],
        ),
      );
      expect(result).toMatchObject({
        rowsCompared: 3,
        pairs: 3,
        agreed: 1,
        byApplication: [{ from: INVOICE, to: PAGE }],
        missed: [{ from: PAYMENT, to: PAGE }],
        onlyOrgLens: [],
        // The object of the override, as the object of an override of an object is, and the tab, as run 48 showed.
        notReported: [
          { reason: 'action-override', pairs: 1 },
          { reason: 'application-tab', pairs: 1 },
        ],
      });
      expect(
        result.agreed +
          result.coveredByPart +
          result.missed.length +
          result.notRead.length +
          result.throughComponent.length +
          result.throughBundle.length +
          result.noMetadata.length +
          result.throughLookup.length +
          result.byApplication.length +
          result.ofAggregate.length +
          result.polymorphic.length +
          result.recordPage.length +
          result.notFollowed.length,
      ).toBe(result.pairs);
      // Only the pair of the page and the object the application does not join is an issue.
      expect(crossCheckIssues(result, WITH_APPLICATIONS).map(({ details }) => details)).toEqual([
        { from: PAYMENT, to: PAGE, origin: 'dependency-api' },
      ]);
    });

    it('ties a page to an object only where the application names both in its overrides', () => {
      // The utility bar is a page the application names, but assigns to no object. The object of the override is
      // named, and the page of it is not.
      const result = crossCheck(
        ofApplication(
          [row(end('CustomObject', 'Invoice__c'), end('FlexiPage', 'Billing_Utility_Bar'))],
          [
            defined(BILLING, UTILITY, 'utility-bar'),
            defined(BILLING, INVOICE, 'action-override'),
            defined(BILLING, LOGO, 'logo'),
          ],
        ),
      );
      expect(result).toMatchObject({
        byApplication: [],
        missed: [{ from: INVOICE, to: UTILITY }],
        // The utility bar and the logo are compared, and without a row they are listed.
        onlyOrgLens: [
          { from: BILLING, to: LOGO },
          { from: BILLING, to: UTILITY },
        ],
        notReported: [{ reason: 'action-override', pairs: 1 }],
      });
    });

    it('counts apart a pair from a knowledge article type to the record page of it that no file assigns (decision record 0193)', () => {
      const ALMANAC = key('CustomObject', 'Almanac__kav');
      const ALMANAC_PAGE = key('FlexiPage', 'Almanac_Record_Page');
      const listed: ListedId[] = [
        ...LISTED,
        { type: 'CustomObject', fullName: 'Almanac__kav', id: '01Ixx0000000009AAA' },
        { type: 'FlexiPage', fullName: 'Almanac_Record_Page', id: '0M0xx0000000009AAA' },
      ];
      const pages = new Map<string, string>([
        [ALMANAC_PAGE, ALMANAC],
        [PAGE, INVOICE],
      ]);
      const rows = [
        row(
          { type: 'CustomObject', id: '01Ixx0000000009AAA', name: 'Almanac', namespace: null },
          {
            type: 'FlexiPage',
            id: '0M0xx0000000009AAA',
            name: 'Almanac_Record_Page',
            namespace: null,
          },
        ),
        // The record page of the invoice, which nothing assigns: only a knowledge article type is known to be reported so.
        row(end('CustomObject', 'Invoice__c'), end('FlexiPage', 'Invoice_Record_Page')),
        // A page that is the record page of another object.
        row(
          { type: 'CustomObject', id: '01Ixx0000000009AAA', name: 'Almanac', namespace: null },
          end('FlexiPage', 'Invoice_Record_Page'),
        ),
      ];
      const of = (more: Partial<CrossCheckInput> = {}): CrossCheckInput => ({
        ...input(rows, [component(INVOICE, {}), component(ALMANAC, {})]),
        listed,
        recordPageOf: (page) => pages.get(page) ?? null,
        ...more,
      });
      const result = crossCheck(of());
      expect(result).toMatchObject({
        rowsCompared: 3,
        pairs: 3,
        recordPage: [{ from: ALMANAC, to: ALMANAC_PAGE }],
        missed: [
          { from: ALMANAC, to: PAGE },
          { from: INVOICE, to: PAGE },
        ],
      });
      expect(crossCheckIssues(result, TYPES).map(({ details }) => details)).toEqual([
        { from: ALMANAC, to: PAGE, origin: 'dependency-api' },
        { from: INVOICE, to: PAGE, origin: 'dependency-api' },
      ]);
      // Without the files of the pages, nothing shows it.
      expect(crossCheck(of({ recordPageOf: undefined }))).toMatchObject({ recordPage: [] });
      // Only a Lightning page is a record page, whatever is said of another component.
      const tab = crossCheck({
        ...of({ recordPageOf: () => ALMANAC }),
        rows: [
          row(
            { type: 'CustomObject', id: '01Ixx0000000009AAA', name: 'Almanac', namespace: null },
            end('CustomTab', 'Invoice__c'),
          ),
        ],
      });
      expect(tab).toMatchObject({ recordPage: [], missed: [{ from: ALMANAC, to: TAB }] });
      // A page that an application assigns to the object in an override is counted by that reason first.
      const assigned = crossCheck({
        ...of(),
        components: [
          component(INVOICE, {}),
          component(ALMANAC, {}),
          component(BILLING, {}, [
            defined(BILLING, ALMANAC, 'action-override'),
            defined(BILLING, ALMANAC_PAGE, 'action-override'),
          ]),
        ],
        analysedTypes: WITH_APPLICATIONS,
      });
      expect(assigned).toMatchObject({ byApplication: [{ from: ALMANAC, to: ALMANAC_PAGE }], recordPage: [] });
    });

    it('counts apart a Visualforce page an override assigns, as of an object, and compares the field of a console', () => {
      const VISUALFORCE = key('ApexPage', 'LanternView');
      const result = crossCheck(
        ofApplication(
          [],
          [
            defined(BILLING, VISUALFORCE, 'action-override'),
            defined(BILLING, INVOICE, 'action-override'),
            defined(BILLING, LOOKUP, 'console-field'),
          ],
        ),
      );
      expect(result).toMatchObject({
        missed: [],
        byApplication: [],
        // The field of a mapping of a console is compared, and without a row it is listed.
        onlyOrgLens: [{ from: BILLING, to: LOOKUP }],
        notReported: [{ reason: 'action-override', pairs: 2 }],
      });
    });

    it('takes each page of an application with each object of its overrides', () => {
      // An application that assigns a page to invoices and a page to payments joins each page with each object.
      const OTHER = key('FlexiPage', 'Billing_Utility_Bar');
      const result = crossCheck(
        ofApplication(
          [
            row(end('CustomObject', 'Invoice__c'), end('FlexiPage', 'Invoice_Record_Page')),
            row(end('CustomObject', 'Payment__c'), end('FlexiPage', 'Invoice_Record_Page')),
          ],
          [
            defined(BILLING, PAGE, 'action-override'),
            defined(BILLING, INVOICE, 'action-override'),
            defined(BILLING, OTHER, 'action-override'),
            defined(BILLING, PAYMENT, 'action-override'),
          ],
        ),
      );
      expect(result).toMatchObject({
        missed: [],
        byApplication: [
          { from: INVOICE, to: PAGE },
          { from: PAYMENT, to: PAGE },
        ],
      });
    });

    it('compares nothing of an application where the analysis did not read applications', () => {
      const result = crossCheck({
        ...ofApplication(
          [row(end('CustomObject', 'Invoice__c'), end('FlexiPage', 'Invoice_Record_Page'))],
          [defined(BILLING, PAGE, 'action-override'), defined(BILLING, INVOICE, 'action-override')],
        ),
        analysedTypes: TYPES,
      });
      // The pair from the object is still counted apart: the application of the snapshot assigns the page.
      expect(result).toMatchObject({ byApplication: [{ from: INVOICE, to: PAGE }], onlyOrgLens: [], notReported: [] });
    });
  });

  describe('of Apex, the Lightning components and the pages', () => {
    const SERVICE = key('ApexClass', 'InvoiceService');
    const HANDLER = key('ApexClass', 'Handler');
    const ACCOUNT_HANDLER = key('ApexClass', 'AccountHandler');
    const TRIGGER = key('ApexTrigger', 'AccountTrigger');
    const GATEWAY = key('NamedCredential', 'Gateway');
    const SUMMARY = key('LightningComponentBundle', 'summary');
    const PANEL = key('AuraDefinitionBundle', 'panel');
    const PAGE = key('ApexPage', 'InvoiceList');
    const member = (of: ComponentKey, name: string): ComponentKey => `${of}#method:${name}()` as ComponentKey;
    const code = (from: ComponentKey, to: ComponentKey, via: string, kind: Reference['kind'] = 'reads'): Reference =>
      reference(from, to, { kind, origin: 'parser:apex', attrs: { via } });
    /** A read of a query in brackets that gives rows of `AggregateResult`, whose object stands at `query`. */
    const aggregated = (from: ComponentKey, to: ComponentKey, query = '3:20'): Reference =>
      reference(from, to, { kind: 'reads', origin: 'parser:apex', attrs: { via: 'soql', aggregate: query } });
    const markup = (from: ComponentKey, to: ComponentKey, via: string): Reference =>
      reference(from, to, { kind: 'references', origin: 'parser:markup', attrs: { via } });
    const compare = (rows: readonly DependencyRow[], components: readonly AnalysedComponent[]) =>
      crossCheck({
        ...input(rows, components),
        analysedTypes: [
          ...TYPES,
          'ApexClass',
          'ApexTrigger',
          'LightningComponentBundle',
          'AuraDefinitionBundle',
          'ApexPage',
        ],
      });

    it('compares a class as a whole, and counts what Salesforce does not report of Apex by its reason', () => {
      const total = member(SERVICE, 'total');
      const run = member(HANDLER, 'run');
      const line = `${SERVICE}#inner:line` as ComponentKey;
      const result = compare(
        [
          // A row names the class, and a member of it has the reference.
          row(end('ApexClass', 'InvoiceService'), end('CustomField', 'Invoice__c.Amount__c')),
          row(end('ApexClass', 'InvoiceService'), end('CustomField', 'Invoice__c.Account__c')),
          row(end('ApexClass', 'AccountHandler'), end('ApexClass', 'Handler')),
          row(end('ApexTrigger', 'AccountTrigger'), end('ApexClass', 'AccountHandler')),
          row(end('ApexClass', 'InvoiceService'), end('ApexClass', 'Handler')),
        ],
        [
          component(SERVICE, {}),
          // An inner class extends the base class, and the class around it answers for it.
          component(line, {}, [code(line, HANDLER, 'declaration', 'extends')]),
          component(total, {}, [
            code(total, AMOUNT, 'field'),
            // A name that only a text holds, a named credential, and a field of a query without a row.
            code(total, STATUS, 'text'),
            code(total, GATEWAY, 'credential', 'references'),
            code(total, TOTAL, 'soql'),
          ]),
          // The base class calls the override of the class below it, which it does not name.
          component(HANDLER, {}),
          component(run, {}, [
            code(run, member(ACCOUNT_HANDLER, 'before'), 'call', 'calls'),
            code(run, `${line}/method:before()` as ComponentKey, 'call', 'calls'),
          ]),
          component(ACCOUNT_HANDLER, {}, [code(ACCOUNT_HANDLER, HANDLER, 'declaration', 'extends')]),
          // The trigger makes the class below and calls the method the base class declares.
          component(TRIGGER, {}, [code(TRIGGER, ACCOUNT_HANDLER, 'new', 'calls'), code(TRIGGER, run, 'call', 'calls')]),
        ],
      );
      expect(result).toMatchObject({
        rowsNotAnalysed: 0,
        rowsCompared: 5,
        agreed: 4,
        missed: [{ from: SERVICE, to: LOOKUP }],
        notRead: [],
        onlyOrgLens: [{ from: SERVICE, to: TOTAL }],
        notReported: [
          { reason: 'credential', pairs: 1 },
          { reason: 'inherited', pairs: 1 },
          { reason: 'name-in-text', pairs: 1 },
          { reason: 'override', pairs: 2 },
        ],
      });
      // An answer reads classes (decision record 0101): the pair a class lacks is an error. From a type an answer
      // reads only in part, it is a warning.
      expect(
        crossCheckIssues(result, [...TYPES, 'ApexClass']).map(({ severity, componentKey }) => [severity, componentKey]),
      ).toEqual([['error', SERVICE]]);
      expect(crossCheckIssues(result, [...TYPES, 'ApexClass'])[0]?.message).toBe(
        `Salesforce reports that ${SERVICE} refers to ${LOOKUP}, and the analysis found no such reference.`,
      );
      const card = key('LightningComponentBundle', 'invoiceCard');
      expect(crossCheckIssues({ ...result, missed: [{ from: card, to: LOOKUP }] }, [...TYPES, 'ApexClass'])).toEqual([
        {
          severity: 'warning',
          code: 'REFERENCE_MISSED',
          message: `Salesforce reports that ${card} refers to ${LOOKUP}, and the analysis found no such reference. An answer counts the type LightningComponentBundle as read only in part.`,
          componentKey: card,
          details: { from: card, to: LOOKUP, origin: 'dependency-api' },
        },
      ]);
    });

    it('counts the overrides a call through a base class or an interface reaches, which the code does not name', () => {
      const DISPATCHER = key('ApexClass', 'Dispatcher');
      const RUNNABLE = key('ApexClass', 'Runnable');
      const dispatch = member(DISPATCHER, 'dispatch');
      const result = compare(
        [
          row(end('ApexClass', 'Dispatcher'), end('ApexClass', 'Handler')),
          row(end('ApexClass', 'Dispatcher'), end('ApexClass', 'Runnable')),
          row(end('ApexClass', 'AccountHandler'), end('ApexClass', 'Handler')),
          row(end('ApexClass', 'InvoiceService'), end('ApexClass', 'Runnable')),
        ],
        [
          component(DISPATCHER, {}),
          // A call of a method of the base class and of the interface, which reaches each override below them.
          component(dispatch, {}, [
            code(dispatch, HANDLER, 'type', 'uses-type'),
            code(dispatch, RUNNABLE, 'type', 'uses-type'),
            code(dispatch, member(ACCOUNT_HANDLER, 'before'), 'call', 'calls'),
            code(dispatch, member(SERVICE, 'total'), 'call', 'calls'),
          ]),
          component(HANDLER, {}),
          component(RUNNABLE, {}),
          component(ACCOUNT_HANDLER, {}, [code(ACCOUNT_HANDLER, HANDLER, 'declaration', 'extends')]),
          component(SERVICE, {}, [code(SERVICE, RUNNABLE, 'declaration', 'implements')]),
        ],
      );
      expect(result).toMatchObject({
        agreed: 4,
        missed: [],
        onlyOrgLens: [],
        notReported: [{ reason: 'override', pairs: 2 }],
      });
    });

    it('counts a field an attribute names, and puts apart what an expression of a page or an Aura component names', () => {
      const result = compare(
        [
          row(end('LightningComponentBundle', 'summary'), end('CustomField', 'Invoice__c.Amount__c')),
          row(end('AuraDefinitionBundle', 'panel'), end('ApexClass', 'InvoiceService')),
          row(end('ApexPage', 'InvoiceList'), end('ApexClass', 'InvoiceService')),
          // What the analysis lacks: a merge field of the page and its object, and an expression of the Aura component
          // are not read. A class the page names elsewhere, and a field the template names, are missed.
          row(end('ApexPage', 'InvoiceList'), end('CustomField', 'Invoice__c.Amount__c')),
          row(end('ApexPage', 'InvoiceList'), end('CustomObject', 'Invoice__c')),
          row(end('AuraDefinitionBundle', 'panel'), end('CustomField', 'Invoice__c.Total__c')),
          row(end('ApexPage', 'InvoiceList'), end('ApexClass', 'Handler')),
          // The object of an attribute of an Aura component is read, so a pair to an object is missed.
          row(end('AuraDefinitionBundle', 'panel'), end('CustomObject', 'Payment__c')),
          row(end('LightningComponentBundle', 'summary'), end('CustomField', 'Invoice__c.Total__c')),
        ],
        [
          component(SUMMARY, {}, [markup(SUMMARY, AMOUNT, 'import'), markup(SUMMARY, STATUS, 'attribute')]),
          component(PANEL, {}, [
            markup(PANEL, SERVICE, 'attribute'),
            markup(PANEL, LOOKUP, 'attribute'),
            markup(PANEL, RATE, 'text'),
          ]),
          component(PAGE, {}, [markup(PAGE, SERVICE, 'attribute'), markup(PAGE, ACCOUNT_HANDLER, 'attribute')]),
        ],
      );
      expect(result).toMatchObject({
        rowsCompared: 9,
        agreed: 3,
        missed: [
          { from: PAGE, to: HANDLER },
          { from: PANEL, to: PAYMENT },
          { from: SUMMARY, to: TOTAL },
        ],
        notRead: [
          { from: PAGE, to: AMOUNT },
          { from: PAGE, to: INVOICE },
          { from: PANEL, to: TOTAL },
        ],
        // A class of a page is of a kind Salesforce reports. Whether it reports a name that only a text of the
        // JavaScript of an Aura component holds was not measured, so such a pair is listed as well.
        onlyOrgLens: [
          { from: PAGE, to: ACCOUNT_HANDLER },
          { from: PANEL, to: RATE },
        ],
        notReported: [{ reason: 'field-attribute', pairs: 2 }],
      });
      // A pair that is not read is no issue. A pair missed from a type an answer does not count as read is a
      // warning.
      expect(crossCheckIssues(result, TYPES).map(({ severity, details }) => [severity, details])).toEqual([
        ['warning', { from: PAGE, to: HANDLER, origin: 'dependency-api' }],
        ['warning', { from: PANEL, to: PAYMENT, origin: 'dependency-api' }],
        ['warning', { from: SUMMARY, to: TOTAL, origin: 'dependency-api' }],
      ]);
    });

    it('counts apart what a Visualforce component an email template holds names, and does not read a field or an object of such a template (decision record 0198)', () => {
      const LAMP = key('ApexComponent', 'Lamp');
      const TAPER = key('ApexComponent', 'Taper');
      const BEACON = key('ApexComponent', 'Beacon');
      const AGGREGATE = key('CustomObject', 'AggregateResult');
      const WICK = key('CustomField', 'Invoice__c.Wick__c');
      // The files of the template hold the name of one field as a word.
      const names = (component: string, name: string): boolean => component === TEMPLATE && name === 'wick__c';
      const TEMPLATE = key('EmailTemplate', 'Billing/Overdue');
      const GLIMMER = key('EmailTemplate', 'Billing/Glimmer');
      const total = member(SERVICE, 'total');
      const listed: ListedId[] = [
        ...LISTED,
        { type: 'ApexComponent', fullName: 'Lamp', id: '099xx0000000001AAA' },
        { type: 'EmailTemplate', fullName: 'Billing/Overdue', id: '00Xxx0000000001AAA' },
        { type: 'EmailTemplate', fullName: 'Billing/Glimmer', id: '00Xxx0000000002AAA' },
        { type: 'CustomField', fullName: 'Invoice__c.Wick__c', id: '00Nxx0000000099AAA' },
      ];
      const lamp = end('ApexComponent', 'Lamp', { id: '099xx0000000001AAA' });
      const template = end('EmailTemplate', 'Billing/Overdue', { id: '00Xxx0000000001AAA' });
      const glimmer = end('EmailTemplate', 'Billing/Glimmer', { id: '00Xxx0000000002AAA' });
      const mergeField = { origin: 'parser:xml', attrs: { via: 'merge-field' } } as const;
      const result = crossCheck({
        ...input(
          [
            row(template, lamp),
            // The controller of the component, a field and an object its code reads, which the template does not name.
            row(template, end('ApexClass', 'InvoiceService')),
            row(template, end('CustomField', 'Invoice__c.Total__c')),
            row(template, end('CustomObject', 'Payment__c')),
            // A field that only an expression of the component can name, which is not read.
            row(template, end('CustomField', 'Invoice__c.Amount__c')),
            // A field that the files of the template name, which the reader of templates read: it stays missed.
            row(template, end('CustomField', 'Invoice__c.Wick__c', { id: '00Nxx0000000099AAA' })),
            // A class that only a component the component holds names: the steps go on (decision record 0208).
            row(template, end('ApexClass', 'Handler')),
            // An object that holds no metadata is counted as such, also from such a template.
            row(template, end('CustomObject', 'AggregateResult')),
            // A template that holds only a component the snapshot does not hold.
            row(glimmer, end('CustomField', 'Invoice__c.Amount__c')),
            // A page that holds the component, which is reported for what its components name too (decision record
            // 0208).
            row(end('ApexPage', 'InvoiceList'), end('ApexClass', 'InvoiceService')),
            // The rows of the component are compared, as those of a page, and what a component it holds names is
            // counted as for a template (decision record 0208).
            row(lamp, end('ApexClass', 'InvoiceService')),
            row(lamp, end('CustomField', 'Invoice__c.Status__c')),
            row(lamp, end('ApexClass', 'Handler')),
          ],
          [
            component(TEMPLATE, {}, [markup(TEMPLATE, LAMP, 'tag'), reference(TEMPLATE, STATUS, mergeField)]),
            component(GLIMMER, {}, [markup(GLIMMER, TAPER, 'tag'), reference(GLIMMER, STATUS, mergeField)]),
            component(LAMP, {}, [markup(LAMP, SERVICE, 'attribute'), markup(LAMP, BEACON, 'tag')]),
            component(BEACON, {}, [markup(BEACON, HANDLER, 'attribute')]),
            component(SERVICE, {}),
            component(total, {}, [code(total, TOTAL, 'field'), code(total, PAYMENT_AMOUNT, 'soql')]),
            component(PAGE, {}, [markup(PAGE, LAMP, 'tag')]),
          ],
        ),
        listed,
        analysedTypes: [...TYPES, 'ApexClass', 'ApexComponent', 'ApexPage', 'EmailTemplate'],
        names,
      });
      expect(result).toMatchObject({
        rowsCompared: 13,
        pairs: 13,
        agreed: 2,
        throughComponent: [
          { from: LAMP, to: HANDLER },
          { from: PAGE, to: SERVICE },
          { from: TEMPLATE, to: HANDLER },
          { from: TEMPLATE, to: SERVICE },
          { from: TEMPLATE, to: TOTAL },
          { from: TEMPLATE, to: PAYMENT },
        ],
        notRead: [
          { from: LAMP, to: STATUS },
          { from: TEMPLATE, to: AMOUNT },
        ],
        missed: [
          { from: GLIMMER, to: AMOUNT },
          { from: TEMPLATE, to: WICK },
        ],
        noMetadata: [{ from: TEMPLATE, to: AGGREGATE }],
      });
      // A pair missed from a template is an error.
      expect(
        crossCheckIssues(result, [...TYPES, 'ApexClass', 'EmailTemplate']).map(({ severity, details }) => [
          severity,
          details?.['from'],
          details?.['to'],
        ]),
      ).toEqual([
        ['error', GLIMMER, AMOUNT],
        ['error', TEMPLATE, WICK],
      ]);
      // A component held other than as a tag is not held.
      const attribute = crossCheck({
        ...input(
          [
            row(template, end('ApexClass', 'InvoiceService')),
            row(template, end('CustomField', 'Invoice__c.Amount__c')),
          ],
          [
            component(TEMPLATE, {}, [markup(TEMPLATE, LAMP, 'attribute')]),
            component(LAMP, {}, [markup(LAMP, SERVICE, 'attribute')]),
          ],
        ),
        listed,
        analysedTypes: [...TYPES, 'ApexClass', 'ApexComponent', 'EmailTemplate'],
        names,
      });
      expect(attribute).toMatchObject({
        throughComponent: [],
        notRead: [],
        missed: [
          { from: TEMPLATE, to: SERVICE },
          { from: TEMPLATE, to: AMOUNT },
        ],
      });
      // Where nothing says which names the files of the template hold, a field of it is not counted as not read.
      const unknown = crossCheck({
        ...input(
          [row(template, end('CustomField', 'Invoice__c.Amount__c'))],
          [component(TEMPLATE, {}, [markup(TEMPLATE, LAMP, 'tag')]), component(LAMP, {})],
        ),
        listed,
        analysedTypes: [...TYPES, 'ApexClass', 'ApexComponent', 'EmailTemplate'],
      });
      expect(unknown).toMatchObject({ notRead: [], missed: [{ from: TEMPLATE, to: AMOUNT }] });
    });

    it('counts apart what a page or a Visualforce component reaches through the pages it includes and the components it holds (decision record 0208)', () => {
      const LAMP = key('ApexComponent', 'Lamp');
      const WICK = key('ApexComponent', 'Wick');
      const TAPER = key('ApexPage', 'Taper');
      const BEACON = key('ApexPage', 'Beacon');
      const GLOW = key('ApexPage', 'Glow');
      const HINT = key('CustomLabel', 'Lantern_Hint');
      const NOTE = key('CustomLabel', 'Glow_Note');
      const CANDLE = key('StaticResource', 'Candle');
      const TEMPLATE = key('EmailTemplate', 'Billing/Overdue');
      const listed: ListedId[] = [
        ...LISTED,
        { type: 'ApexComponent', fullName: 'Lamp', id: '099xx0000000001AAA' },
        { type: 'ApexComponent', fullName: 'Wick', id: '099xx0000000002AAA' },
        { type: 'ApexPage', fullName: 'Taper', id: '066xx0000000102AAA' },
        { type: 'ApexPage', fullName: 'Beacon', id: '066xx0000000103AAA' },
        { type: 'ApexPage', fullName: 'Glow', id: '066xx0000000104AAA' },
        { type: 'CustomLabel', fullName: 'Lantern_Hint', id: '101xx0000000001AAA' },
        { type: 'CustomLabel', fullName: 'Glow_Note', id: '101xx0000000002AAA' },
        { type: 'StaticResource', fullName: 'Candle', id: '081xx0000000001AAA' },
        { type: 'EmailTemplate', fullName: 'Billing/Overdue', id: '00Xxx0000000001AAA' },
      ];
      const ends = new Map(listed.map((one) => [`${one.type}:${one.fullName}`, one.id]));
      const at = (type: string, name: string): DependencyEnd =>
        end(type, name, { id: ends.get(`${type}:${name}`) ?? '0Zzxx0000000000AAA' });
      const result = crossCheck({
        ...input(
          [
            // The page includes Taper, which names the label and holds Lamp, whose controller is InvoiceService and
            // which holds Wick, which names the resource.
            row(at('ApexPage', 'InvoiceList'), at('ApexPage', 'Taper')),
            row(at('ApexPage', 'InvoiceList'), at('CustomLabel', 'Lantern_Hint')),
            row(at('ApexPage', 'InvoiceList'), at('ApexClass', 'InvoiceService')),
            row(at('ApexPage', 'InvoiceList'), at('StaticResource', 'Candle')),
            // A page that the page links to with `$Page` is not included: what it names stays missed.
            row(at('ApexPage', 'InvoiceList'), at('CustomLabel', 'Glow_Note')),
            // A component reaches what the components it holds name.
            row(at('ApexComponent', 'Lamp'), at('StaticResource', 'Candle')),
            // A page that only holds what the snapshot does not hold.
            row(at('ApexPage', 'Beacon'), at('CustomLabel', 'Lantern_Hint')),
            // Two components that hold each other and two pages that include each other: the steps end, and what is
            // found on the way back counts.
            row(at('ApexComponent', 'Wick'), at('ApexClass', 'InvoiceService')),
            row(at('ApexPage', 'Taper'), at('ApexPage', 'Glow')),
            // A template reaches a label and a resource through the components it holds.
            row(at('EmailTemplate', 'Billing/Overdue'), at('CustomLabel', 'Lantern_Hint')),
            row(at('EmailTemplate', 'Billing/Overdue'), at('StaticResource', 'Candle')),
          ],
          [
            component(PAGE, {}, [markup(PAGE, TAPER, 'attribute'), markup(PAGE, GLOW, 'merge-field')]),
            component(TAPER, {}, [
              markup(TAPER, HINT, 'merge-field'),
              markup(TAPER, LAMP, 'tag'),
              markup(TAPER, PAGE, 'attribute'),
            ]),
            component(LAMP, {}, [
              markup(LAMP, SERVICE, 'attribute'),
              markup(LAMP, WICK, 'tag'),
              markup(LAMP, HINT, 'merge-field'),
            ]),
            component(WICK, {}, [markup(WICK, CANDLE, 'merge-field'), markup(WICK, LAMP, 'tag')]),
            component(TEMPLATE, {}, [markup(TEMPLATE, LAMP, 'tag')]),
            component(GLOW, {}, [markup(GLOW, NOTE, 'merge-field')]),
            component(BEACON, {}, [markup(BEACON, key('ApexPage', 'Snuff'), 'attribute')]),
            component(SERVICE, {}),
            component(HINT, {}),
            component(NOTE, {}),
            component(CANDLE, {}),
          ],
        ),
        listed,
        analysedTypes: [...TYPES, 'ApexClass', 'ApexComponent', 'ApexPage', 'EmailTemplate'],
      });
      expect(result).toMatchObject({
        rowsCompared: 11,
        agreed: 1,
        throughComponent: [
          { from: LAMP, to: CANDLE },
          { from: WICK, to: SERVICE },
          { from: PAGE, to: SERVICE },
          { from: PAGE, to: HINT },
          { from: PAGE, to: CANDLE },
          { from: TAPER, to: GLOW },
          { from: TEMPLATE, to: HINT },
          { from: TEMPLATE, to: CANDLE },
        ],
        missed: [
          { from: BEACON, to: HINT },
          { from: PAGE, to: NOTE },
        ],
      });
      expect(
        crossCheckIssues(result, [...TYPES, 'ApexClass', 'EmailTemplate']).map(({ severity, details }) => [
          severity,
          details?.['from'],
          details?.['to'],
        ]),
      ).toEqual([
        ['warning', BEACON, HINT],
        ['warning', PAGE, NOTE],
      ]);
    });

    it('counts apart what an Aura component reaches through the components it holds, extends or names (decision record 0199)', () => {
      const LAMP = key('AuraDefinitionBundle', 'lamp');
      const WICK = key('AuraDefinitionBundle', 'wick');
      const TAPER = key('AuraDefinitionBundle', 'taper');
      const GLOW = key('AuraDefinitionBundle', 'glow');
      const BEACON = key('LightningComponentBundle', 'beacon');
      const ids: Record<string, string> = { lamp: '0Abxx0000000011AAA', wick: '0Abxx0000000012AAA' };
      const listed: ListedId[] = [
        ...LISTED,
        { type: 'AuraDefinitionBundle', fullName: 'lamp', id: '0Abxx0000000011AAA' },
        { type: 'AuraDefinitionBundle', fullName: 'wick', id: '0Abxx0000000012AAA' },
        { type: 'AuraDefinitionBundle', fullName: 'taper', id: '0Abxx0000000013AAA' },
        { type: 'AuraDefinitionBundle', fullName: 'glow', id: '0Abxx0000000014AAA' },
        { type: 'LightningComponentBundle', fullName: 'beacon', id: '0Rbxx0000000011AAA' },
      ];
      const bundle = (type: string, name: string): DependencyEnd =>
        end(type, name, { id: listed.find((one) => one.fullName === name)?.id ?? ids[name] ?? '' });
      const lamp = bundle('AuraDefinitionBundle', 'lamp');
      const result = crossCheck({
        ...input(
          [
            // The component the component holds, and what that one extends, and holds there: two steps and three.
            row(lamp, bundle('AuraDefinitionBundle', 'wick')),
            row(lamp, bundle('AuraDefinitionBundle', 'taper')),
            row(lamp, bundle('LightningComponentBundle', 'beacon')),
            // A class is no component: what the class names is not reached through it.
            row(lamp, end('ApexClass', 'InvoiceService')),
            row(lamp, bundle('AuraDefinitionBundle', 'glow')),
            // Only an Aura component is counted so.
            row(bundle('LightningComponentBundle', 'beacon'), bundle('AuraDefinitionBundle', 'wick')),
          ],
          [
            component(LAMP, {}, [markup(LAMP, WICK, 'tag')]),
            component(WICK, {}, [markup(WICK, TAPER, 'attribute')]),
            component(TAPER, {}, [markup(TAPER, BEACON, 'tag'), markup(TAPER, SERVICE, 'attribute')]),
            component(BEACON, {}, [markup(BEACON, TAPER, 'tag')]),
            component(SERVICE, {}, [code(SERVICE, GLOW, 'text')]),
            component(GLOW, {}),
          ],
        ),
        listed,
        analysedTypes: [...TYPES, 'ApexClass', 'AuraDefinitionBundle', 'LightningComponentBundle'],
      });
      expect(result).toMatchObject({
        rowsCompared: 6,
        pairs: 6,
        agreed: 1,
        throughBundle: [
          { from: LAMP, to: TAPER },
          { from: LAMP, to: BEACON },
        ],
        missed: [
          { from: LAMP, to: SERVICE },
          { from: LAMP, to: GLOW },
          { from: BEACON, to: WICK },
        ],
      });
      expect(result.agreed + result.throughBundle.length + result.missed.length).toBe(result.pairs);
      // The pairs counted apart are no issue, and those missed from a type read in part are warnings.
      expect(crossCheckIssues(result, [...TYPES, 'ApexClass']).map(({ severity }) => severity)).toEqual([
        'warning',
        'warning',
        'warning',
      ]);
    });

    it('counts a pair to AggregateResult or Name apart, as no issue, and still misses one to another standard object', () => {
      const AGGREGATE = key('CustomObject', 'AggregateResult');
      const NAME = key('CustomObject', 'Name');
      const total = member(SERVICE, 'total');
      const result = compare(
        [
          // Salesforce reports the type of the rows of a query with an aggregate function as a standard object, which
          // the analysis gives nothing for on purpose (decision records 0087 and 0110).
          row(end('ApexClass', 'InvoiceService'), end('CustomObject', 'AggregateResult')),
          row(end('ApexTrigger', 'AccountTrigger'), end('CustomObject', 'AggregateResult')),
          // And the object of the record that `Owner` leads to in a query, where a queue can own it (decision record
          // 0166).
          row(end('ApexClass', 'InvoiceService'), end('CustomObject', 'Name')),
          row(end('ApexClass', 'InvoiceService'), end('CustomObject', 'Account')),
          row(end('ApexClass', 'InvoiceService'), end('CustomField', 'Invoice__c.Amount__c')),
        ],
        [component(SERVICE, {}), component(total, {}, [code(total, AMOUNT, 'field')]), component(TRIGGER, {})],
      );
      expect(result).toMatchObject({
        rowsCompared: 5,
        pairs: 5,
        agreed: 1,
        missed: [{ from: SERVICE, to: ACCOUNT }],
        notRead: [],
        noMetadata: [
          { from: SERVICE, to: AGGREGATE },
          { from: SERVICE, to: NAME },
          { from: TRIGGER, to: AGGREGATE },
        ],
      });
      expect(
        result.agreed +
          result.coveredByPart +
          result.missed.length +
          result.notRead.length +
          result.throughComponent.length +
          result.throughBundle.length +
          result.noMetadata.length +
          result.throughLookup.length +
          result.byApplication.length +
          result.ofAggregate.length +
          result.polymorphic.length +
          result.recordPage.length +
          result.notFollowed.length,
      ).toBe(result.pairs);
      // Only the pair to another standard object is an issue.
      expect(crossCheckIssues(result, TYPES).map(({ details }) => details)).toEqual([
        { from: SERVICE, to: ACCOUNT, origin: 'dependency-api' },
      ]);
      // A reference the analysis has to such an object would agree, and the pair would not be counted apart.
      const agreed = compare(
        [row(end('ApexClass', 'InvoiceService'), end('CustomObject', 'AggregateResult'))],
        [component(SERVICE, {}, [code(SERVICE, AGGREGATE, 'declaration', 'uses-type')])],
      );
      expect(agreed).toMatchObject({ pairs: 1, agreed: 1, noMetadata: [] });
      // A pair the analysis has through a part of the object, and one from a page, which an expression can name, are
      // counted as before (decision record 0110, point 2).
      const before = compare(
        [
          row(end('ApexClass', 'InvoiceService'), end('CustomObject', 'AggregateResult')),
          row(end('ApexPage', 'InvoiceList'), end('CustomObject', 'AggregateResult')),
        ],
        [
          component(SERVICE, {}, [code(SERVICE, key('CustomField', 'AggregateResult.Total__c'), 'field')]),
          component(PAGE, {}),
        ],
      );
      expect(before).toMatchObject({
        pairs: 2,
        coveredByPart: 1,
        notRead: [{ from: PAGE, to: AGGREGATE }],
        noMetadata: [],
        missed: [],
      });
    });

    it('counts apart a field of the object of an aggregate query of the name of one it reads through a lookup (decision record 0172)', () => {
      const AGGREGATE = key('CustomObject', 'AggregateResult');
      const PAYMENT_INVOICE = key('CustomField', 'Payment__c.Invoice__c');
      const PAYMENT_TOTAL = key('CustomField', 'Payment__c.Total__c');
      // `SELECT Invoice__r.Amount__c, COUNT(Id) FROM Payment__c GROUP BY Invoice__r.Amount__c`: Salesforce reports the
      // amount of the payment too, which the query does not name, as run 58 of "Live org" showed of the fixture class
      // `InvoiceLineTally`. Each name of the query holds the place of its object (decision record 0201).
      const sums = member(SERVICE, 'sums');
      const query = [aggregated(sums, PAYMENT), aggregated(sums, PAYMENT_INVOICE), aggregated(sums, AMOUNT)];
      // The file of the lookup of the payment says that it leads to the invoice.
      const lookup = (to: ComponentKey = INVOICE): AnalysedComponent =>
        component(PAYMENT_INVOICE, { type: 'Lookup' }, [defined(PAYMENT_INVOICE, to, 'lookup')]);
      const service = (...to: DependencyEnd[]): DependencyRow[] =>
        to.map((one) => row(end('ApexClass', 'InvoiceService'), one));
      const rows = service(
        end('CustomObject', 'AggregateResult'),
        end('CustomObject', 'Payment__c'),
        end('CustomField', 'Payment__c.Invoice__c'),
        end('CustomField', 'Invoice__c.Amount__c'),
        end('CustomObject', 'Invoice__c'),
        end('CustomField', 'Payment__c.Amount__c'),
      );
      const result = compare(rows, [component(SERVICE, {}), component(sums, {}, query), lookup()]);
      expect(result).toMatchObject({
        pairs: 6,
        agreed: 3,
        coveredByPart: 1,
        noMetadata: [{ from: SERVICE, to: AGGREGATE }],
        ofAggregate: [{ from: SERVICE, to: PAYMENT_AMOUNT }],
        missed: [],
      });
      expect(crossCheckIssues(result, TYPES)).toEqual([]);
      // A trigger is read as a class is.
      const trigger = compare(
        [
          row(end('ApexTrigger', 'AccountTrigger'), end('CustomObject', 'AggregateResult')),
          row(end('ApexTrigger', 'AccountTrigger'), end('CustomField', 'Payment__c.Amount__c')),
        ],
        [
          component(TRIGGER, {}, [
            aggregated(TRIGGER, PAYMENT),
            aggregated(TRIGGER, PAYMENT_INVOICE),
            aggregated(TRIGGER, AMOUNT),
          ]),
          lookup(),
        ],
      );
      expect(trigger).toMatchObject({ ofAggregate: [{ from: TRIGGER, to: PAYMENT_AMOUNT }], missed: [] });

      const missed = (
        rowsOf: readonly DependencyRow[],
        references: readonly Reference[],
        field: AnalysedComponent = lookup(),
      ): readonly object[] => compare(rowsOf, [component(SERVICE, {}), component(sums, {}, references), field]).missed;
      const amountOfPayment = [{ from: SERVICE, to: PAYMENT_AMOUNT }];
      // The pair to `AggregateResult` is not enough: a query of records reads no field of the kind (decision record
      // 0201).
      const records = [code(sums, PAYMENT, 'soql'), code(sums, PAYMENT_INVOICE, 'soql'), code(sums, AMOUNT, 'soql')];
      expect(missed(rows, records)).toEqual(amountOfPayment);
      // Where the analysis does not read the object in a query, or the field of the same name not in a query.
      expect(missed(rows, [code(sums, PAYMENT, 'declaration', 'uses-type'), ...query.slice(1)])).toEqual(
        amountOfPayment,
      );
      expect(missed(rows, [...query.slice(0, 2), code(sums, AMOUNT, 'field')])).toEqual(amountOfPayment);
      // Where the query reads the field of the same name through no lookup field of the payment that the analysis has,
      // as through a standard relationship (point 3).
      const withoutLookup = rows.filter(({ to }) => to.type !== 'CustomField' || to.name !== 'Invoice');
      expect(missed(withoutLookup, [aggregated(sums, PAYMENT), aggregated(sums, AMOUNT)])).toEqual(amountOfPayment);
      // Where the lookup it reads leads to another object than that of the field of the same name.
      expect(missed(rows, query, lookup(ACCOUNT))).toEqual(amountOfPayment);
      // A field of the object of another name than any field the query reads.
      expect(missed([...rows, ...service(end('CustomField', 'Payment__c.Total__c'))], query)).toEqual([
        { from: SERVICE, to: PAYMENT_TOTAL },
      ]);
      // A pair from a type other than a class or a trigger stays missed, however its references read.
      const bundle = compare(
        [
          row(end('LightningComponentBundle', 'summary'), end('CustomObject', 'AggregateResult')),
          row(end('LightningComponentBundle', 'summary'), end('CustomField', 'Payment__c.Amount__c')),
        ],
        [
          component(SUMMARY, {}, [
            aggregated(SUMMARY, PAYMENT),
            aggregated(SUMMARY, PAYMENT_INVOICE),
            aggregated(SUMMARY, AMOUNT),
          ]),
          lookup(),
        ],
      );
      expect(bundle).toMatchObject({ ofAggregate: [], missed: [{ from: SUMMARY, to: PAYMENT_AMOUNT }] });
    });

    it('counts apart such a field where one query in brackets that gives rows of AggregateResult reads all three (decision record 0201)', () => {
      const PAYMENT_INVOICE = key('CustomField', 'Payment__c.Invoice__c');
      const sums = member(SERVICE, 'sums');
      const lookup = component(PAYMENT_INVOICE, { type: 'Lookup' }, [defined(PAYMENT_INVOICE, INVOICE, 'lookup')]);
      // Salesforce reports no pair to `AggregateResult`, as the org of work package 5 did for a class that names it.
      const rows = [
        end('CustomObject', 'Payment__c'),
        end('CustomField', 'Payment__c.Invoice__c'),
        end('CustomField', 'Invoice__c.Amount__c'),
        end('CustomField', 'Payment__c.Amount__c'),
      ].map((one) => row(end('ApexClass', 'InvoiceService'), one));
      const compared = (references: readonly Reference[], rowsOf = rows) =>
        compare(rowsOf, [component(SERVICE, {}), component(sums, {}, references), lookup]);
      /** `SELECT Invoice__r.Amount__c, COUNT(Id) FROM Payment__c GROUP BY Invoice__r.Amount__c` at each place. */
      const query = (object = '3:20', invoice = object, amount = object): Reference[] => [
        aggregated(sums, PAYMENT, object),
        aggregated(sums, PAYMENT_INVOICE, invoice),
        aggregated(sums, AMOUNT, amount),
      ];
      expect(compared(query())).toMatchObject({
        pairs: 4,
        agreed: 3,
        noMetadata: [],
        ofAggregate: [{ from: SERVICE, to: PAYMENT_AMOUNT }],
        missed: [],
      });
      expect(crossCheckIssues(compared(query()), TYPES)).toEqual([]);
      // One query of the three among others: the object is read in two queries of aggregates.
      expect(compared([...query('5:20'), aggregated(sums, PAYMENT)]).ofAggregate).toEqual([
        { from: SERVICE, to: PAYMENT_AMOUNT },
      ]);
      const amountOfPayment = [{ from: SERVICE, to: PAYMENT_AMOUNT }];
      // Not where the three are of two queries, as `SELECT Invoice__c, COUNT(Id) FROM Payment__c GROUP BY Invoice__c`
      // beside `SELECT Invoice__r.Amount__c FROM Payment__c GROUP BY Invoice__r.Amount__c`, or beside a query of
      // records, also where Salesforce reports a pair to `AggregateResult`.
      expect(compared(query('3:20', '3:20', '5:20')).missed).toEqual(amountOfPayment);
      expect(compared(query('3:20', '5:20', '5:20')).missed).toEqual(amountOfPayment);
      const records = [...query().slice(0, 2), code(sums, AMOUNT, 'soql')];
      expect(compared(records).missed).toEqual(amountOfPayment);
      const withAggregate = [...rows, row(end('ApexClass', 'InvoiceService'), end('CustomObject', 'AggregateResult'))];
      expect(compared(records, withAggregate).missed).toEqual(amountOfPayment);
      // Not where a query of records of the object stands beside a query of aggregates of another object.
      const ofInvoice = [code(sums, PAYMENT, 'soql'), ...query().slice(1), aggregated(sums, INVOICE)];
      expect(compared(ofInvoice).missed).toEqual(amountOfPayment);
      // A mark counts only on a reference of a query in brackets, which the resolver gives no query of a text.
      const text = (to: ComponentKey): Reference =>
        reference(sums, to, { kind: 'reads', origin: 'parser:apex', attrs: { via: 'text', aggregate: '3:20' } });
      expect(compared([text(PAYMENT), ...query().slice(1)]).missed).toEqual(amountOfPayment);
      expect(compared([text(PAYMENT), text(PAYMENT_INVOICE), text(AMOUNT)]).missed).toEqual(amountOfPayment);
    });

    it('counts apart an object behind a relationship that a class or a trigger did not follow (decision record 0183)', () => {
      const HISTORY = key('CustomObject', 'LoginHistory');
      // `AuthSession.LoginHistory.Application` of a query: nothing says where `LoginHistory` leads, and the analysis
      // warns about the path of a member of the class, which a row does not name.
      const sessions = member(SERVICE, 'sessions');
      const rows = [
        row(end('ApexClass', 'InvoiceService'), end('CustomObject', 'LoginHistory')),
        row(end('ApexClass', 'InvoiceService'), end('CustomField', 'Invoice__c.Status__c')),
        row(end('ApexTrigger', 'AccountTrigger'), end('CustomObject', 'LoginHistory')),
        row(end('LightningComponentBundle', 'summary'), end('CustomObject', 'LoginHistory')),
        row(end('ApexClass', 'InvoiceService'), end('CustomObject', 'AggregateResult')),
      ];
      const components = [
        component(SERVICE, {}),
        component(sessions, {}),
        component(TRIGGER, {}),
        component(SUMMARY, {}),
      ];
      const notFollowed = [SERVICE, TRIGGER, SUMMARY];
      const result = crossCheck({
        ...input(rows, components),
        analysedTypes: [...TYPES, 'ApexClass', 'ApexTrigger', 'LightningComponentBundle'],
        notFollowed,
      });
      expect(result).toMatchObject({
        pairs: 5,
        // A reason before this one counts first.
        noMetadata: [{ from: SERVICE, to: key('CustomObject', 'AggregateResult') }],
        notFollowed: [
          { from: SERVICE, to: HISTORY },
          { from: TRIGGER, to: HISTORY },
        ],
        // Not a field, which the path would name, and not from a type whose code is not Apex.
        missed: [
          { from: SERVICE, to: STATUS },
          { from: SUMMARY, to: HISTORY },
        ],
      });
      // A pair counted apart is a warning, which bears on an answer that holds an end of it.
      expect(crossCheckIssues(result, TYPES).map(({ severity, details }) => ({ severity, ...details }))).toEqual([
        { severity: 'warning', from: SERVICE, to: STATUS, origin: 'dependency-api' },
        { severity: 'warning', from: SUMMARY, to: HISTORY, origin: 'dependency-api' },
        { severity: 'warning', from: SERVICE, to: HISTORY, origin: 'dependency-api', apart: 'notFollowed' },
        { severity: 'warning', from: TRIGGER, to: HISTORY, origin: 'dependency-api', apart: 'notFollowed' },
      ]);
      expect(
        crossCheckIssues(result, [...TYPES, 'ApexClass', 'ApexTrigger']).map(
          ({ severity, code }) => `${severity} ${code}`,
        ),
      ).toEqual([
        'error REFERENCE_MISSED',
        'warning REFERENCE_MISSED',
        'warning REFERENCE_MISSED',
        'warning REFERENCE_MISSED',
      ]);
      // Without such a warning, the pairs stay missed.
      expect(compare(rows, components)).toMatchObject({ notFollowed: [], missed: { length: 4 } });

      // The classes and the triggers come from the warnings of the analysis that name a relationship, as whole
      // components. A path that a text holds is left out: the API reports no name that only a text holds.
      const warning = (componentKey: string | null, details: Record<string, JsonValue>): AnalysisIssue => ({
        severity: 'warning',
        code: 'PATH_NOT_FOLLOWED',
        message: 'A path was not followed.',
        componentKey,
        details,
      });
      expect(
        relationshipsNotFollowed([
          warning(sessions, { relationship: 'LoginHistory', notFollowed: ['Application'], endsAt: 'field' }),
          warning(member(SERVICE, 'other'), {
            relationship: 'LoginHistory',
            notFollowed: ['Browser'],
            endsAt: 'field',
          }),
          warning(TRIGGER, { relationship: 'Owner', notFollowed: ['Name'], endsAt: 'field' }),
          warning(member(HANDLER, 'run'), {
            relationship: 'Owner',
            notFollowed: ['Name'],
            endsAt: 'field',
            via: 'text',
          }),
          warning(member(HANDLER, 'other'), { notFollowed: [], endsAt: 'object', via: 'text' }),
          warning(null, { relationship: 'LoginHistory' }),
          { ...warning(member(ACCOUNT_HANDLER, 'run'), { relationship: 'LoginHistory' }), code: 'FIELD_NOT_DESCRIBED' },
        ]),
      ).toEqual([SERVICE, TRIGGER]);
    });
  });

  it('adds up: every row is counted once, and every pair is agreed, covered, missed or counted apart', () => {
    const rule = end('ValidationRule', 'Invoice__c.Amount_Positive');
    const rows = [
      row(rule, end('CustomField', 'Invoice__c.Amount__c')),
      row(rule, end('CustomObject', 'Invoice__c')),
      row(rule, end('CustomField', 'Invoice__c.Status__c')),
      row(rule, { ...end('CustomField', 'Invoice__c.Status__c'), id: '00Nxx0000000999AAA' }),
      row(end('ValidationRule', 'Invoice__c.Old_Rule'), end('CustomField', 'Invoice__c.Amount__c')),
      row(end('ApexClass', 'InvoiceService'), end('CustomField', 'Invoice__c.Amount__c')),
    ];
    const result = crossCheck(input(rows, [component(POSITIVE, { active: true }, [reference(POSITIVE, AMOUNT)])]));
    expect(result).toMatchObject({ rows: 6, rowsNotAnalysed: 1, rowsNotMatched: 1, rowsNotHeld: 1, rowsCompared: 3 });
    const { rowsNotAnalysed, rowsNotMatched, rowsNotHeld, rowsOtherVersion, rowsCompared } = result;
    expect(rowsNotAnalysed + rowsNotMatched + rowsNotHeld + rowsOtherVersion + rowsCompared).toBe(result.rows);
    expect(
      result.agreed +
        result.coveredByPart +
        result.missed.length +
        result.notRead.length +
        result.throughComponent.length +
        result.throughBundle.length +
        result.noMetadata.length +
        result.throughLookup.length +
        result.byApplication.length +
        result.ofAggregate.length +
        result.polymorphic.length +
        result.recordPage.length +
        result.notFollowed.length,
    ).toBe(result.pairs);
    expect(result).toMatchObject({ pairs: 3, agreed: 1, coveredByPart: 1, missed: [{ from: POSITIVE, to: STATUS }] });
    // The same rows in another order give the same result.
    expect(
      crossCheck(input([...rows].reverse(), [component(POSITIVE, { active: true }, [reference(POSITIVE, AMOUNT)])])),
    ).toEqual(result);
    // The result is plain data, as it is stored.
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it('names a component of a package with the prefix of the package', () => {
    const listed: ListedId[] = [
      { type: 'CustomObject', fullName: 'pkg__Order__c', id: null },
      { type: 'ApexClass', fullName: 'pkg__Service', id: null },
    ];
    // Without an id, a row finds only what the org listed under exactly the type and the name the row gives.
    const rows = [
      row(
        { type: 'ApexClass', id: '01pxx0000000042AAA', name: 'Service', namespace: 'pkg' },
        end('CustomField', 'Invoice__c.Amount__c'),
      ),
    ];
    expect(
      crossCheck({
        rows,
        listed: [...LISTED, ...listed],
        components: [],
        analysedTypes: [...TYPES, 'ApexClass'],
        flowVersions: [],
        newerVersions: [],
      }),
    ).toMatchObject({
      // The class is found by its name with the prefix, and the snapshot holds no analysis of it.
      rowsNotMatched: 0,
      rowsNotHeld: 1,
    });
  });
});
