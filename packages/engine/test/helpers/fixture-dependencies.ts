/**
 * What the Dependency API of a mock org that holds the fixture project reports.
 *
 * The rows are made from the answer key of the project, which is written by hand: every reference the key has
 * for a formula or for the filter of a roll-up summary, where the target is something the project defines, and of
 * Apex, the Lightning components and the Visualforce pages what the test org reports. A row names a class and a
 * flow, not a member or an element of one, at either end. To these come three rows to an object that the probe of
 * the test org saw (`docs/research/phase-1/real-org.md`, section 4, and `docs/research/phase-2/real-org.md`,
 * section 3) and that the key has no entry for, six rows from Apex, a page and an Aura component that the test org
 * reported and the key has no entry for (`docs/research/phase-3/real-org.md`, section 3), two rows from Apex to
 * `AggregateResult` that runs 34 to 37 showed (section 10), and three rows of the class `InvoiceLineTally` that run 58
 * showed (`docs/research/gate/test-org.md`, section 8). The rows are written the way Salesforce writes them
 * (`mock-dependencies.ts`).
 *
 * Of the files of Phase 2, the mock reports what the test org reports (`docs/research/phase-2/real-org.md`,
 * section 3): of a flow, every custom field and custom object and what an action starts, but not a flow it starts,
 * not a record type a condition names in a text, and not a field of a custom setting or a custom permission that
 * only a formula of the flow names; of the workflow rules, the custom fields the formula of a field update reads,
 * and nothing else of a rule or an action; of a record of a custom metadata type, the type it is a record of, and
 * nothing else; of a field set, its custom fields; of a record type, nothing; of an email template, the custom
 * fields of its merge fields and the object they are of. What the API reports of a report type and of a quick
 * action was not measured, and the mock reports nothing of them. A row from a flow carries the id the org lists
 * the flow with, which is that of its latest version: the project has one version of each flow.
 *
 * Of Apex, the mock reports what the test org reported in run 31 of "Live org" (`docs/research/phase-3/real-org.md`,
 * section 3): what the code names, a standard object among it, but no standard field, no name that only a text holds
 * and no named credential, and not the four pairs that the run names besides: a base class to the class whose
 * override it calls, a trigger to the class that declares the method it calls on a class below it, a field whose
 * token another class holds and a describe names, and an object that is only the type of a `when`. Of a Lightning web
 * component and an Aura component, everything but a standard field and a field that only an attribute names, and of
 * a page everything. Of a named credential, nothing. The two classes of Phase 4 follow the same rules, which no run
 * has held against them yet, and so do the four classes of the correctness gate whose aggregate query groups the lines
 * of invoices by the status of their invoice (`InvoiceLineTally`), whose helper picks the field of a query by the
 * object it is handed (`InvoiceAccountFilter`), whose loop over the records of a custom metadata type takes the field
 * of a query from one field of a record and the object from another (`BillingRuleRows`), and whose methods build the
 * fields of a query by a flag a call hands them (`InvoiceColumns`). Run 58 read the first two, run 59 the third and
 * run 61 the fourth. Of the first, the test org reported besides the object a path passes, `AggregateResult` and the
 * field of the line of the name of the field the query reads through the lookup, which the code does not read
 * (decision record 0172). The second and the fourth name every field and object in texts, and the test org reported
 * nothing of them, as the mock does. Of the third, the test org reported only the type and the two fields it reads, as
 * the mock does.
 *
 * Of the files of Phase 4, a profile, a permission set, a muting permission set and a permission set group, the mock
 * reports nothing: what the test org reports of them is measured in work package 2 of Phase 4.
 *
 * Of the page layout of the correctness gate, the mock reports what the test org reported in run 83 (decision record
 * 0228, `docs/research/gate/test-org.md`, section 21): the page in a section, the custom fields of the invoice that a
 * section or the mini view shows, the lookup field whose record the mini view shows, and the lookup or master-detail
 * field that makes a related list, but no standard field and no column of a related list.
 *
 * The mock reports more than Salesforce does in two places that the engine treats as "not reported": the
 * formula of a rule that is not active, and the formula in a default value. A test that needs the difference
 * takes rows out.
 */
import { loadAnswerKey, type KeyReference } from './answer-key.ts';
import { dependencyRow, type MockDependencyRow, type MockEnd } from './mock-dependencies.ts';
import type { MockMetadata } from './mock-metadata.ts';

/** The roll-up summaries of the project. Salesforce reports the fields in the filter of one. */
const SUMMARIES: ReadonlySet<string> = new Set([
  'CustomField:invoice__c.lines_total__c',
  'CustomField:invoice__c.open_billable_total__c',
]);

/**
 * A pair of components that the mock org reports. `phase`: the phase whose types the one that refers is of, 3 for
 * Apex, the Lightning components and the pages.
 */
export interface KeyedPair {
  readonly from: MockEnd;
  readonly to: MockEnd;
  readonly phase: number;
}

/** The types of Phase 3 that refer to something. */
const OF_PHASE_3: ReadonlySet<string> = new Set([
  'ApexClass',
  'ApexTrigger',
  'LightningComponentBundle',
  'AuraDefinitionBundle',
  'ApexPage',
]);

/**
 * The pairs of the key from Apex that the test org did not report, though no rule above leaves them out
 * (`docs/research/phase-3/real-org.md`, section 3).
 */
const APEX_NOT_REPORTED: ReadonlySet<string> = new Set([
  'ApexClass:triggerhandler ApexClass:invoicetriggerhandler',
  'ApexTrigger:invoicetrigger ApexClass:triggerhandler',
  'ApexClass:dynamicaccess CustomField:invoice__c.amount__c',
  'ApexClass:parsertorture CustomObject:invoice_line__c',
]);

/**
 * Whether the test org reports a pair of Phase 3, from all the references the key has for it. `standard`: whether
 * the target is something Salesforce provides.
 */
function reportedOfPhase3(from: string, to: string, references: readonly KeyReference[], standard: boolean): boolean {
  const type = from.slice(0, from.indexOf(':'));
  const field = to.startsWith('CustomField:');
  if (standard && field) return false;
  const all = (via: string): boolean => references.every((reference) => reference.via === via);
  if (type === 'ApexClass' || type === 'ApexTrigger') {
    // A name in a text, and DML on records that only a text names the object of (decision record 0157), are taken for
    // what the compiler does not see. Whether the test org reports such DML was not measured.
    const ofText = (reference: KeyReference): boolean =>
      reference.via === 'text' || (reference.via === 'dml' && reference.tier !== 'confirmed');
    return !references.every(ofText) && !all('credential') && !APEX_NOT_REPORTED.has(`${from} ${to}`);
  }
  if (type === 'ApexPage') return true;
  return !(field && all('attribute'));
}

/** The custom setting of the project. A flow reads its fields through `$Setup`. */
const SETTING = 'CustomField:billing_settings__c.';

/**
 * Of the references of a flow in the key, those the test org reports, where their target is custom: not to a flow
 * it starts, not a name in a text, and not to a field of the custom setting or a custom permission in a formula.
 * A pair is reported where one of its references is.
 */
const reportedOfFlow = (reference: { readonly to: string; readonly via: string }): boolean =>
  !reference.to.startsWith('Flow:') &&
  reference.via !== 'text' &&
  !(reference.via === 'formula' && (reference.to.startsWith(SETTING) || reference.to.startsWith('CustomPermission:')));

/**
 * Of the references of a page layout in the key, those the test org reports, where their target is custom: not a field
 * of another object that a related list shows as a column or is sorted by.
 */
const reportedOfLayout = (reference: { readonly from: string; readonly to: string; readonly via: string }): boolean => {
  const object = reference.from.slice('Layout:'.length, reference.from.indexOf('-'));
  const column = reference.via === 'listed-field' || reference.via === 'sort';
  return !column || reference.to.startsWith(`CustomField:${object}.`);
};

/** Of the references of Phase 2 in the key, those the test org reports, where their target is custom. */
const reportedOfPhase2 = (reference: { readonly from: string; readonly to: string; readonly via: string }): boolean =>
  (reference.from.startsWith('Flow:') && reportedOfFlow(reference)) ||
  (reference.from.startsWith('Layout:') && reportedOfLayout(reference)) ||
  (reference.from.startsWith('WorkflowFieldUpdate:') && reference.via === 'formula') ||
  (reference.from.startsWith('CustomMetadata:') && reference.via === 'record-of') ||
  reference.from.startsWith('FieldSet:') ||
  reference.from.startsWith('EmailTemplate:');

/** The pairs of the answer key the mock org reports. A pair is reported once. */
export function keyedPairs(): KeyedPair[] {
  const key = loadAnswerKey();
  const components = new Map(key.components.map((one) => [one.key as string, one]));
  const standard = new Set<string>(key.standard);
  const endOf = (componentKey: string): MockEnd | undefined => {
    const component = components.get(componentKey);
    if (component !== undefined) return [component.type, component.fullName];
    // A standard object, which Salesforce names by its name, as the key does in lower case: `Account`.
    if (!standard.has(componentKey) || !componentKey.startsWith('CustomObject:')) return undefined;
    const name = componentKey.slice(componentKey.indexOf(':') + 1);
    return ['CustomObject', `${name.charAt(0).toUpperCase()}${name.slice(1)}`];
  };
  // Salesforce counts a class, not a method of it, and a flow, not an element of it, at either end of a row.
  const whole = (key: string): string => (key.includes('#') ? key.slice(0, key.indexOf('#')) : key);
  const pairs = new Map<string, KeyedPair>();
  const ofPhase3 = new Map<string, { from: string; to: string; references: KeyReference[] }>();
  for (const reference of key.references) {
    const from = whole(reference.from);
    const to = whole(reference.to);
    if (from === to) continue;
    if (OF_PHASE_3.has(from.slice(0, from.indexOf(':')))) {
      const pair = ofPhase3.get(`${from} ${to}`) ?? { from, to, references: [] };
      pair.references.push(reference);
      ofPhase3.set(`${from} ${to}`, pair);
      continue;
    }
    if (reference.phase === 2 && !reportedOfPhase2(reference)) continue;
    const reported =
      reference.phase === 2 ||
      reference.via === 'formula' ||
      (reference.via === 'filter' && SUMMARIES.has(reference.from));
    const ends = [endOf(from), endOf(to)] as const;
    if (!reported || ends[0] === undefined || ends[1] === undefined || standard.has(to)) continue;
    pairs.set(`${from} ${to}`, { from: ends[0], to: ends[1], phase: reference.phase });
  }
  for (const { from, to, references } of ofPhase3.values()) {
    const ends = [endOf(from), endOf(to)] as const;
    if (ends[0] === undefined || ends[1] === undefined) continue;
    if (!reportedOfPhase3(from, to, references, standard.has(to))) continue;
    pairs.set(`${from} ${to}`, { from: ends[0], to: ends[1], phase: 3 });
  }
  return [...pairs.values()];
}

/** The three rows to an object that Salesforce reports and that the key has no entry for. */
const TO_AN_OBJECT: readonly (readonly [MockEnd, MockEnd])[] = [
  // The object behind $ObjectType in VLOOKUP, and the custom metadata type behind $CustomMetadata.
  [
    ['ValidationRule', 'Invoice__c.Tax_Rate_Matches_Code'],
    ['CustomObject', 'Tax_Code__c'],
  ],
  [
    ['ValidationRule', 'Invoice__c.Large_Amount_Needs_Permission'],
    ['CustomObject', 'Billing_Rule__mdt'],
  ],
  // The object whose fields the merge fields of the email template name (`docs/research/phase-2/real-org.md`,
  // section 3).
  [
    ['EmailTemplate', 'Billing/Invoice_Overdue'],
    ['CustomObject', 'Invoice__c'],
  ],
];

/**
 * The rows from Apex, a page and an Aura component that the test org reported and the key has no entry for
 * (`docs/research/phase-3/real-org.md`, sections 3 and 10, and `docs/research/gate/test-org.md`, section 8).
 */
const NOT_IN_THE_KEY: readonly (readonly [MockEnd, MockEnd])[] = [
  // The objects that a path across relationships passes: the key has the lookups and the field at the end.
  [
    ['ApexClass', 'InvoiceBatch'],
    ['CustomObject', 'Account'],
  ],
  [
    ['ApexClass', 'InvoiceBatch'],
    ['CustomObject', 'Contact'],
  ],
  [
    ['ApexClass', 'InvoiceLineService'],
    ['CustomObject', 'Account'],
  ],
  // What a merge field of a column of a page names, and the object of the records of its table.
  [
    ['ApexPage', 'InvoiceList'],
    ['CustomField', 'Invoice__c.Amount__c'],
  ],
  [
    ['ApexPage', 'InvoiceList'],
    ['CustomObject', 'Invoice__c'],
  ],
  // What the path of an attribute in an expression of an Aura component names.
  [
    ['AuraDefinitionBundle', 'invoicePanel'],
    ['CustomField', 'Invoice__c.Status__c'],
  ],
  // The type of the rows of a query with an aggregate function, which each of the two classes names once and which
  // Salesforce reports as a standard object, as the author reads the public log of run 37 of "Live org"
  // (`docs/research/phase-3/real-org.md`, section 10). The analysis gives nothing for it on purpose (decision record
  // 0087), and the cross-check counts the pair apart (decision record 0110). Run 58 showed the row of
  // `InvoiceLineTally` (`docs/research/gate/test-org.md`, section 8).
  [
    ['ApexClass', 'InvoiceTriggerHandler'],
    ['CustomObject', 'AggregateResult'],
  ],
  [
    ['ApexClass', 'ParserTorture'],
    ['CustomObject', 'AggregateResult'],
  ],
  [
    ['ApexClass', 'InvoiceLineTally'],
    ['CustomObject', 'AggregateResult'],
  ],
  // The object the lookup of the line leads to, which the aggregate query passes, and the field of the line of the
  // name of the field it reads there, which the code does not read and the test org reported in run 58 (decision
  // record 0172).
  [
    ['ApexClass', 'InvoiceLineTally'],
    ['CustomObject', 'Invoice__c'],
  ],
  [
    ['ApexClass', 'InvoiceLineTally'],
    ['CustomField', 'Invoice_Line__c.Status__c'],
  ],
];

/** How many rows the mock org has besides those of the pairs of the key. */
export const BESIDES_THE_KEY = TO_AN_OBJECT.length + NOT_IN_THE_KEY.length;

/** The rows, with the ids the mock org lists the components with. */
export function fixtureDependencyRows(metadata: MockMetadata): MockDependencyRow[] {
  return [
    ...keyedPairs().map(({ from, to }) => dependencyRow(metadata, from, to)),
    ...TO_AN_OBJECT.map(([from, to]) => dependencyRow(metadata, from, to)),
    ...NOT_IN_THE_KEY.map(([from, to]) => dependencyRow(metadata, from, to)),
  ];
}
