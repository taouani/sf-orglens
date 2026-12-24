/**
 * The rules of what breaks (`engines/rules.ts`) held against what the test org said of the deletes and the change of
 * type of the history of the fixture project (decision records 0107 and 0124, pass mark 7 of the Phase 4 plan).
 *
 * Run 39 of "Live org" asked the test org to validate each of them without making it (`live/validate-changes.ts`,
 * section 5 of `docs/research/phase-4/real-org.md`), and run 51 those of the commits that came after it (section 4 of
 * `docs/research/gate/test-org.md`). Run 55 made every validation again, while the org held every component of the
 * fixture project (section 6 of that note), and run 83 made them all and those of the page layout (section 21). `SAID`
 * holds what Salesforce answered, as the public log of the run says it:
 * whether it would take the change, and which components of the fixture project that refer to what the validation takes
 * away its problems named. The test judges each reference of the key to what a validation takes away, from a component
 * the org still holds while the validation is made, by the rules, and holds the verdicts against the answer:
 *
 * - Salesforce would take the change: no reference is `refused`, and each line that judged one is held.
 * - Salesforce would refuse it, and its problems name components: each is `refused`. The line that judged its
 *   references so is held, or each such line in part where they are of more than one line. Another component that is
 *   `refused` holds nothing and contradicts nothing, since a problem of Salesforce need not name every component that
 *   refuses a change (record 0124).
 * - Salesforce would refuse it, and its problems name none: a reference is `refused`, and each line that judged one so
 *   is held in part, since the problems do not say which component refuses it.
 * - Salesforce would refuse it whatever refers to it: the answer says nothing of the lines.
 */
import { describe, expect, it } from 'vitest';
import { buildKey, parentKey, parseKey, type ComponentKey } from '../src/core/keys.ts';
import {
  judgeReference,
  RULES,
  ruleFor,
  strongest,
  type ImpactChange,
  type Judgement,
  type VerdictRule,
} from '../src/engines/rules.ts';
import { loadAnswerKey } from './helpers/answer-key.ts';
import { componentOf, historyValidations, validationTitle, type Validation } from './live/validate-changes.ts';

const component = (type: string, fullName: string): ComponentKey => buildKey({ type, fullName });

/** What Salesforce answered to a validation. */
interface Said {
  readonly title: string;
  /**
   * `took`: it would take the change. `refused`: it would refuse it. `itself`: it would refuse it whatever refers to
   * it, by what the problem says of the type.
   */
  readonly answer: 'took' | 'refused' | 'itself';
  /**
   * The components of the fixture project that refer to it and that the problems named, each by a name that fits it
   * alone.
   */
  readonly named?: readonly ComponentKey[];
}

const INVOICE_SUMMARY = component('LightningComponentBundle', 'invoiceSummary');
const INVOICE_PANEL = component('AuraDefinitionBundle', 'invoicePanel');
const OVERDUE_ALERT = component('WorkflowAlert', 'Invoice__c.Invoice_Overdue_Alert');

/**
 * What run 55 said, in the order of the validations. It answered as runs 39 and 51 did, but for validation 14, which
 * the flow of decision record 0164 now refuses, and the two validations of the commit that came later, and its problems
 * named the same components, but for validation 3, of which they named none (section 6 of the note of the gate). Run 83
 * answered as run 55, and its problems named the same components, but for validation 23, of which they named another,
 * and 27, of which they named none (section 21). A component that any of the runs named is kept. The logs name some
 * more components, which are not listed here: what the validation takes away, the type of the record of custom
 * metadata, the value set of validation 4 with its two fields by one label, the components that share the name of the
 * email folder, and in run 55 the template of the lines, which the folder holds and which refers to no part of it.
 */
const SAID: readonly Said[] = [
  // "Cannot … type … to existing …": the words do not say why.
  { title: 'the change of CustomField Invoice__c.Due_Date__c from Date to Text', answer: 'refused' },
  // "This custom field is referenced … in …", twice, without a name.
  { title: 'the delete of CustomField Invoice__c.Amount__c', answer: 'refused' },
  {
    title: 'the delete of CustomObject Tax_Code__c',
    answer: 'refused',
    named: [component('ValidationRule', 'Invoice__c.Tax_Rate_Matches_Code')],
  },
  // The problems name "Billing Region", the label of the value set and of both fields that use it, so the step finds
  // each of the three as a name of more than one: they name nothing that tells them apart.
  { title: 'the delete of GlobalValueSet Billing_Region', answer: 'refused' },
  { title: 'the delete of ApexClass InvoiceController', answer: 'refused', named: [INVOICE_SUMMARY, INVOICE_PANEL] },
  { title: 'the delete of ApexTrigger InvoiceLineTrigger', answer: 'took' },
  { title: 'the delete of ApexPage InvoiceList', answer: 'took' },
  {
    title: 'the delete of LightningComponentBundle invoiceBadge',
    answer: 'refused',
    named: [INVOICE_SUMMARY, INVOICE_PANEL],
  },
  { title: 'the delete of NamedCredential Billing_Gateway', answer: 'took' },
  // "insufficient access … on … id": the words do not say why.
  { title: 'the delete of Flow Invoice_Recalculate', answer: 'refused' },
  // The alert is named in words.
  { title: 'the delete of EmailTemplate Billing/Invoice_Overdue', answer: 'refused', named: [OVERDUE_ALERT] },
  {
    title: 'the delete of CustomMetadata Billing_Rule.Default',
    answer: 'refused',
    named: [component('ValidationRule', 'Invoice__c.Large_Amount_Needs_Permission')],
  },
  { title: 'the delete of FieldSet Invoice__c.Invoice_Summary', answer: 'took' },
  // Runs 39 and 51 took it: the org did not hold the flow then.
  {
    title: 'the delete of QuickAction Invoice__c.New_Line',
    answer: 'refused',
    named: [component('Flow', 'Invoice_Desk_Actions')],
  },
  // "Cannot … record type … API": the Metadata API does not delete a record type, whatever refers to it.
  { title: 'the delete of RecordType Invoice__c.Credit_Note', answer: 'itself' },
  { title: 'the delete of ReportType Invoices_with_Lines', answer: 'took' },
  { title: 'the delete of ValidationRule Invoice_Line__c.Quantity_Positive', answer: 'took' },
  {
    title:
      'the delete of WorkflowRule Invoice_Line__c.Stamp_When_Billed and WorkflowFieldUpdate Invoice_Line__c.Stamp_Tax_Code_Of_Invoice',
    answer: 'took',
  },
  { title: 'the delete of WorkflowFieldUpdate Invoice__c.Stamp_Legacy_Code', answer: 'took' },
  { title: 'the delete of WorkflowOutboundMessage Invoice__c.Notify_Ledger', answer: 'took' },
  { title: 'the delete of WorkflowTask Invoice__c.Follow_Up_On_Void', answer: 'took' },
  {
    title: 'the delete of EmailFolder Billing and EmailTemplate Billing/Invoice_Overdue',
    answer: 'refused',
    named: [OVERDUE_ALERT],
  },
  // Runs 39 and 55 named the first, and run 83 the second.
  { title: 'the delete of CustomLabel Overdue_Notice', answer: 'refused', named: [INVOICE_SUMMARY, INVOICE_PANEL] },
  { title: 'the delete of PermissionSet Invoice_Viewer', answer: 'took' },
  { title: 'the delete of MutingPermissionSet Invoice_No_Create', answer: 'took' },
  { title: 'the delete of Profile Billing_Clerk', answer: 'took' },
  { title: 'the delete of CustomPermission Approve_Large_Invoices', answer: 'refused', named: [INVOICE_SUMMARY] },
  { title: 'the delete of AuraDefinitionBundle invoicePanel', answer: 'took' },
  {
    title: 'the delete of WorkflowAlert Invoice__c.Invoice_Overdue_Alert',
    answer: 'refused',
    named: [component('Flow', 'Invoice_After_Save')],
  },
  { title: 'the delete of PermissionSetGroup Billing_Team', answer: 'took' },
  // "This … is referenced … in … the … and … Named … Parameter …", without a name of the project.
  { title: 'the delete of ExternalCredential Billing_Gateway_Auth', answer: 'refused' },
  { title: 'the delete of CustomTab Invoice__c', answer: 'took' },
  { title: 'the delete of CustomApplication Billing', answer: 'took' },
  // Run 51, of the commit `delete-page` (decision records 0160 and 0162). "You … an … the … in … and … to … it. … in
  // …", which names the page and nothing that refers to it. The application that assigns the page is in the org.
  { title: 'the delete of FlexiPage Invoice_Record_Page', answer: 'refused' },
  { title: 'the delete of CustomApplication Billing', answer: 'took' },
  // Run 55, of the commit `delete-component` (decision record 0163). The first problem, "A … access … must be set to …
  // when it is being used by a …", names nothing. The template that holds the component is in the org.
  {
    title: 'the delete of ApexComponent InvoiceLinesTable',
    answer: 'refused',
    named: [component('EmailTemplate', 'Billing/Invoice_Lines_Summary')],
  },
  { title: 'the delete of EmailTemplate Billing/Invoice_Lines_Summary', answer: 'took' },
  // Run 83, of the commits `delete-layout` and `layout-fields` (decision record 0228). "Cannot … the only …": the
  // layout is the only one of its object, and Salesforce keeps one, whatever refers to it.
  { title: 'the delete of Layout Invoice__c-Invoice Layout', answer: 'itself' },
  { title: 'the change of CustomField Invoice__c.Footnote__c from Text to LongTextArea', answer: 'took' },
  { title: 'the delete of CustomField Invoice__c.Replaces__c', answer: 'took' },
  { title: 'the delete of CustomField Invoice__c.Status_Rank__c', answer: 'took' },
  { title: 'the delete of CustomField Invoice_Line__c.Value_Text__c', answer: 'took' },
];

const key = loadAnswerKey();
const validations = historyValidations();

/** A line of the rules, as the tests of the rules name it. */
const lineOf = (rule: VerdictRule): string =>
  [rule.change, rule.from, rule.via ?? '(any way)', rule.to ?? '(any type)'].join(' ');

/** Whether `of` is `outer` or lies inside it, by the parents of keys: a method in its class, a field in its object. */
function isIn(of: ComponentKey, outer: ComponentKey): boolean {
  for (let at: ComponentKey | undefined = of; at !== undefined; at = parentKey(at)) if (at === outer) return true;
  return false;
}

/** A reference of the key judged by the rules, with the line that judged it, where one did and gave a verdict. */
interface Judged {
  readonly judgement: Judgement;
  readonly line: string | null;
}

/**
 * The references of key v5 to what a validation takes away, or to a part of it, from components outside it, judged by
 * the rules on its change, by the component that refers. These components are in the org while the validation is
 * made, also one that the commit takes away as well.
 */
function judgedReferences(validation: Validation): Map<ComponentKey, Judged[]> {
  const change: ImpactChange =
    validation.change === 'delete' ? { kind: 'delete' } : { kind: 'type', to: validation.types?.to ?? '' };
  const byComponent = new Map<ComponentKey, Judged[]>();
  for (const reference of key.references) {
    if (!validation.covers.some((covered) => isIn(reference.to, covered))) continue;
    if (validation.covers.some((covered) => isIn(reference.from, covered))) continue;
    const shape = { from: reference.from, toType: parseKey(reference.to).type, attrs: { via: reference.via } };
    const rule = ruleFor(change, shape);
    const judgement = judgeReference(change, shape);
    const line = rule === undefined || judgement.verdict === 'unknown' ? null : lineOf(rule);
    const of = componentOf(reference.from);
    byComponent.set(of, [...(byComponent.get(of) ?? []), { judgement, line }]);
  }
  return byComponent;
}

/** How the validations hold the lines of the rules: by number, held, and held in part. */
interface Holding {
  readonly held: number[];
  readonly inPart: number[];
}

/** The lines the validations hold, and what does not agree. */
function holdRules(): { holding: Map<string, Holding>; wrong: string[] } {
  const holding = new Map<string, Holding>();
  const hold = (line: string | null, number: number, how: keyof Holding): void => {
    if (line === null) return;
    const entry = holding.get(line) ?? { held: [], inPart: [] };
    if (!entry[how].includes(number)) entry[how].push(number);
    holding.set(line, entry);
  };
  const wrong: string[] = [];
  for (const [index, validation] of validations.entries()) {
    const number = index + 1;
    const said = SAID[index];
    if (said?.title !== validationTitle(validation))
      throw new Error(`No run says anything of validation ${String(number)}, ${validationTitle(validation)}.`);
    const byComponent = judgedReferences(validation);
    const refusedBy = (list: readonly Judged[]): Judged[] => list.filter((one) => one.judgement.verdict === 'refused');
    const refusing = [...byComponent].filter(([, list]) => refusedBy(list).length > 0);
    if (said.answer === 'took') {
      for (const [of, list] of byComponent) {
        for (const one of list) {
          if (one.judgement.verdict === 'refused')
            wrong.push(`${String(number)}: ${of} is refused by ${String(one.line)}`);
          else hold(one.line, number, 'held');
        }
      }
    } else if (said.answer === 'refused') {
      const named = said.named ?? [];
      for (const of of named) {
        const list = byComponent.get(of);
        if (list === undefined) wrong.push(`${String(number)}: ${of} is named, and has no reference to it`);
        else if (strongest(list.map((one) => one.judgement))?.verdict !== 'refused')
          wrong.push(`${String(number)}: ${of} is named, and is not refused`);
      }
      if (refusing.length === 0) wrong.push(`${String(number)}: Salesforce refuses it, and no line does`);
      if (named.length === 0) {
        for (const [, list] of refusing) for (const one of refusedBy(list)) hold(one.line, number, 'inPart');
      }
      // A refused component that the problems leave out holds nothing and contradicts nothing (record 0124).
      for (const of of named) {
        const lines = new Set(refusedBy(byComponent.get(of) ?? []).map((one) => one.line));
        for (const line of lines) hold(line, number, lines.size === 1 ? 'held' : 'inPart');
      }
    }
  }
  return { holding, wrong };
}

describe('the rules against the validations of the test org', () => {
  it('has what the runs said of each validation of the history, in their order', () => {
    expect(SAID.map((said) => said.title)).toEqual(validations.map(validationTitle));
    expect(SAID.filter((said) => said.answer === 'took')).toHaveLength(23);
    expect(SAID.filter((said) => said.answer === 'refused')).toHaveLength(17);
    // The tool that makes the validations knows the same two of which Salesforce refuses the component itself.
    expect(SAID.map((said) => said.answer === 'itself')).toEqual(
      validations.map((one) => one.refusedByItself !== null),
    );
  });

  it('agrees with every line the validations hold (pass mark 7)', () => {
    const { holding, wrong } = holdRules();
    expect(wrong).toEqual([]);
    const said = [...holding]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([line, { held, inPart }]) => {
        const numbers = (list: readonly number[]): string => [...list].sort((a, b) => a - b).join(', ');
        const partly = inPart.filter((number) => !held.includes(number));
        return [
          line,
          held.length === 0 ? '' : ` held by ${numbers(held)}`,
          held.length === 0 || partly.length === 0 ? '' : ',',
          partly.length === 0 ? '' : ` in part by ${numbers(partly)}`,
        ].join('');
      });
    expect(said).toEqual([
      'delete Apex credential (any type) held by 9',
      'delete Apex field (any type) in part by 2',
      'delete Apex soql (any type) in part by 2',
      'delete Apex text (any type) held by 13',
      'delete Apex token (any type) in part by 2',
      'delete AuraDefinitionBundle attribute ApexClass held by 5',
      'delete AuraDefinitionBundle merge-field (any type) held by 23',
      'delete AuraDefinitionBundle tag (any type) held by 8',
      'delete CustomApplication action-override FlexiPage in part by 34',
      'delete CustomApplication tab (any type) held by 32',
      'delete CustomField formula (any type) in part by 2',
      'delete CustomField value-set (any type) in part by 4',
      'delete CustomMetadata value (any type) in part by 2',
      'delete EmailTemplate tag (any type) held by 36',
      'delete FieldSet listed-field (any type) in part by 2',
      'delete Flow (any way) (any type) held by 14, 29, in part by 2, 10',
      'delete Flow action WorkflowOutboundMessage held by 20',
      'delete Layout listed-field (any type) held by 40, 41, 42',
      'delete Layout related-list (any type) held by 40',
      'delete Layout related-record (any type) held by 40',
      'delete Layout sort (any type) held by 42',
      'delete LightningComponentBundle import (any type) held by 5, 23, 27, in part by 2',
      'delete LightningComponentBundle tag (any type) held by 8',
      'delete NamedCredential credential (any type) in part by 31',
      'delete PermissionSet permission (any type) held by 7, 32, 33, 35',
      'delete PermissionSetGroup group (any type) held by 24, 25',
      'delete Profile permission (any type) held by 32, 33, 35',
      'delete QuickAction formula (any type) in part by 2',
      'delete ValidationRule display-field (any type) in part by 2',
      'delete ValidationRule formula (any type) held by 3, 12, in part by 2',
      'delete WorkflowAlert template (any type) held by 11, 22',
      'delete WorkflowOutboundMessage listed-field (any type) in part by 2',
      'delete WorkflowRule action (any type) held by 19, 20, 21',
      'delete WorkflowRule filter (any type) in part by 2',
      'delete WorkflowRule formula (any type) in part by 2',
      'type Apex field (any type) in part by 1',
      'type Apex soql (any type) in part by 1',
      'type CustomField formula (any type) in part by 1',
      'type Flow (any way) (any type) in part by 1',
      'type Layout listed-field (any type) held by 39',
      'type WorkflowRule time (any type) in part by 1',
      'type WorkflowTask time (any type) in part by 1',
    ]);
    // The lines that no validation holds, as record 0124 lists them.
    expect(RULES.map(lineOf).filter((line) => !holding.has(line))).toEqual([
      'delete Apex sosl (any type)',
      'delete Apex type (any type)',
      'delete Apex new (any type)',
      'delete Apex call (any type)',
      'delete Apex dml (any type)',
      'delete Apex declaration (any type)',
      'delete AuraDefinitionBundle attribute CustomField',
      'delete AuraDefinitionBundle text (any type)',
      'delete EmailTemplate merge-field (any type)',
      'delete Flow text (any type)',
      'delete ReportType listed-field (any type)',
      'delete RecordType listed-field (any type)',
      'delete MutingPermissionSet permission (any type)',
      'type Apex sosl (any type)',
      'type Apex token (any type)',
      'type Apex text (any type)',
      'type EmailTemplate merge-field (any type)',
      'type FieldSet listed-field (any type)',
      'type LightningComponentBundle attribute (any type)',
      'type WorkflowOutboundMessage listed-field (any type)',
      'type Profile permission (any type)',
      'type PermissionSet permission (any type)',
      'type MutingPermissionSet permission (any type)',
    ]);
  });
});
