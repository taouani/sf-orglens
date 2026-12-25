/** The facts of the two projects for development, held against what was read in their files by hand. */
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { foldName, type ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { conditionText } from '../src/facts/conditions.ts';
import { linksFrom, readFacts, type ProjectFacts } from '../src/facts/facts.ts';
import type { FlowFacts, FlowStep } from '../src/facts/flows.ts';
import { linkOfUser } from '../src/facts/links.ts';
import type { Effect } from '../src/facts/model.ts';
import { openSnapshot } from '../src/snapshot.ts';
import { developmentWorkspace, keyOf, remove } from './helpers.ts';

const EXPORTS = join(import.meta.dirname, '../fixture/waiver-sfdx/exports');

let root = '';
let waiver: ProjectFacts;
let billing: ProjectFacts;
beforeAll(async () => {
  ({ root } = await developmentWorkspace());
  const read = (source: string, configuration: Parameters<typeof readFacts>[1] = []): ProjectFacts => {
    const snapshot = openSnapshot(root, source);
    try {
      return readFacts(snapshot, configuration);
    } finally {
      snapshot.close();
    }
  };
  waiver = read('waiver-sfdx', [
    { object: 'Waiver_Rule__c', export: join(EXPORTS, 'Waiver_Rule__c.csv'), selects: [] },
    { object: 'Waiver_Step__c', export: join(EXPORTS, 'Waiver_Step__c.csv'), selects: [] },
  ]);
  billing = read('billing-sfdx');
}, 60_000);
afterAll(() => {
  remove(root);
});

const flowOf = ({ flows }: ProjectFacts, name: string): FlowFacts => {
  const found = flows.get(`Flow:${foldName(name)}` as ComponentKey);
  if (found === undefined) throw new Error(`There is no flow ${name}.`);
  return found;
};
const stepOf = (flow: FlowFacts, name: string): FlowStep => {
  const found = flow.steps.find((one) => one.name === name);
  if (found === undefined) throw new Error(`There is no step ${name}.`);
  return found;
};
const effectOf = ({ effects }: ProjectFacts, from: string): Effect => {
  const found = effects.find((one) => one.from === from);
  if (found === undefined) throw new Error(`${from} has no effect.`);
  return found;
};
/** The links from the effects of one kind of source, as `from -> to`. */
const linksBy = (facts: ProjectFacts, by: Effect['by'], tier: string): string[] =>
  facts.effects
    .filter((one) => one.by === by)
    .flatMap((one) =>
      linksFrom(facts, one).flatMap((link) =>
        link.tier === tier ? [`${one.from.replace(/^\w+:/, '')} -> ${link.to.component.replace(/^\w+:/, '')}`] : [],
      ),
    );
const counts = ({ unknowns }: ProjectFacts): Record<string, number> => {
  const found: Record<string, number> = {};
  for (const { kind, what } of unknowns) found[`${kind} ${what}`] = (found[`${kind} ${what}`] ?? 0) + 1;
  return found;
};

describe('the waiver project', () => {
  it('asks for a waiver on a screen, which sets off the flow that hands it on', () => {
    const asks = flowOf(waiver, 'Ask_For_A_Waiver');
    expect(asks).toMatchObject({ active: true, onScreen: true, listener: null, schedule: null });
    expect(stepOf(asks, 'Waiver_Details').asks.map(({ label, required, fills }) => [label, required, fills])).toEqual([
      ['Kind of waiver', true, ['CustomField:waiver__c.waiver_kind__c']],
      ['Amount to waive', true, ['CustomField:waiver__c.waiver_amount__c']],
      ['Why the customer asks', false, ['CustomField:waiver__c.waiver_reason__c']],
    ]);
    expect(linksBy(waiver, 'flow', 'confirmed')).toEqual([
      'ask_for_a_waiver#element:lodge_the_waiver -> waiver_moves_on',
    ]);
    // What the flow writes itself does not set it off again: the condition of its start says so.
    // The trigger on a waiver hears every new one, and what it does then is in its code.
    expect(linksBy(waiver, 'flow', 'probable')).toEqual([
      'ask_for_a_waiver#element:lodge_the_waiver -> waiver_has_arrived',
    ]);
  });

  it('finds the next approver by the rule of the waiver and the order of its steps', () => {
    const moves = flowOf(waiver, 'Waiver_Moves_On');
    const lookup = stepOf(moves, 'Waiver_Step_Ahead').lookup;
    expect(lookup).toMatchObject({
      object: 'CustomObject:waiver_step__c',
      sort: [{ field: 'Step_Order__c', descending: false }],
      firstOnly: true,
    });
    expect(lookup === null ? null : conditionText(lookup.filters)).toBe(
      'Waiver_Rule__c EqualTo Waiver_Rule_That_Fits.Id AND Step_Order__c GreaterThan $Record.Step_Order__c',
    );
    const start =
      '(Waiver_Stage__c EqualTo Lodged OR (Waiver_Stage__c EqualTo Under_Assessment AND Step_Answer__c IsNull false))';
    const goesOn = `${start} AND NOT ($Record.Step_Answer__c EqualTo Against)`;
    expect(['Turn_It_Down', 'Move_It_On', 'Uphold_It'].map((name) => conditionText(stepOf(moves, name).when))).toEqual([
      `${start} AND $Record.Step_Answer__c EqualTo Against`,
      `${goesOn} AND Waiver_Step_Ahead.Id IsNull false`,
      `${goesOn} AND NOT (Waiver_Step_Ahead.Id IsNull false)`,
    ]);
    // Both ways and the one between them end with the message to the requester.
    expect(conditionText(stepOf(moves, 'Tell_The_Requester').when)).toBe(start.slice(1, -1));
  });

  it('leads a dispute from Apex into the approval process, and from there to its two ends', () => {
    const [desk] = waiver.approvals.values();
    if (desk === undefined) throw new Error('There is no approval process.');
    const lodge = effectOf(waiver, 'ApexClass:lodgeadisputecontroller#method:lodge()');
    expect(linkOfUser(lodge, desk, waiver.objects)).toEqual({
      tier: 'probable',
      // The status that the controller writes is read at the place of the write.
      open: [],
    });
    expect(waiver.apex.callers.map(({ from, to }) => [from, to])).toEqual([
      ['ApexPage:lodge_a_dispute', 'ApexClass:lodgeadisputecontroller'],
    ]);
    const all = waiver.effects.filter(({ by }) => by === 'approval-process');
    // An answer also leaves a task, which is a record that is created, in a save of its own.
    const tasks = all.filter(({ object }) => object === 'CustomObject:task');
    expect(tasks.map(({ events, save, later, complete }) => [events, save, later, complete])).toEqual([
      [['create'], 'own', true, false],
      [['create'], 'own', true, false],
    ]);
    expect(tasks[0]?.fields.map(({ path, values }) => [path, ...values])).toEqual([
      ['Status', { is: 'literal', text: 'Not Started' }],
      ['Priority', { is: 'literal', text: 'Normal' }],
    ]);
    const answers = all.filter((one) => !tasks.includes(one));
    expect(
      answers.map(({ before, later, fields }) => [
        Object.fromEntries(before),
        later,
        fields.map(({ path, values }) => [path, ...values]),
      ]),
    ).toEqual([
      [{ dispute_status__c: ['Lodged'] }, false, [status('Under_Assessment')]],
      [{ dispute_status__c: ['Under_Assessment'] }, true, [status('Upheld')]],
      [{ dispute_status__c: ['Under_Assessment'] }, true, [status('Dismissed')]],
    ]);
    function status(text: string): unknown[] {
      return ['Dispute_Status__c', { is: 'literal', text }];
    }
  });

  it('removes old waivers at a time of its own', () => {
    const { schedule, effects } = flowOf(waiver, 'Waiver_Sweep');
    expect(schedule).toMatchObject({ frequency: 'Weekly', object: 'CustomObject:waiver__c' });
    expect(effects.map(({ events }) => events)).toEqual([['delete']]);
  });

  it('has the state fields that its key ends its processes with, and the values of its variants', () => {
    expect([...waiver.stateFields.keys()]).toEqual([
      'CustomField:dispute__c.dispute_status__c',
      'CustomField:waiver__c.waiver_stage__c',
    ]);
    const { processes } = keyOf('waiver-sfdx');
    const valuesOf = (object: string, field: string): (string | null)[] =>
      (waiver.objects.field(`CustomField:${foldName(object)}.${foldName(field)}` as ComponentKey).values ?? []).map(
        ({ name }) => name,
      );
    for (const { mainRecord, outcomes, writtenOut } of processes) {
      for (const { proof } of outcomes) {
        if (!('field' in proof)) throw new Error('An outcome of this key has no field.');
        const written = waiver.stateFields.get(
          `CustomField:${foldName(proof.object)}.${foldName(proof.field)}` as ComponentKey,
        )?.written;
        expect(written).toContain(proof.value);
        expect(valuesOf(proof.object, proof.field)).toContain(proof.value);
      }
      for (const { selects } of writtenOut) {
        for (const [field, value] of selects) expect(valuesOf(mainRecord, field)).toContain(value);
      }
    }
  });

  it('has the rows of its rules and steps, which lead to each other', () => {
    const steps = waiver.exports.of('CustomObject:waiver_step__c' as ComponentKey)?.rows ?? [];
    const chain = steps
      .filter((row) => waiver.exports.value(row, 'Waiver_Rule__r.Name') === 'Hardship from 100')
      .map((row) => [row.values.get('step_order__c'), row.values.get('approver_role__c')]);
    // In the order of the file, which is not that of the steps.
    expect(chain).toEqual([
      ['2', 'Billing_Controller'],
      ['1', 'Billing_Lead'],
    ]);
  });

  it('is read whole, but for the condition in the class of its trigger and the choices of a picklist', () => {
    expect(counts(waiver)).toEqual({
      'apex-condition-not-read ApexTrigger': 1,
      'element-not-read Flow.dynamicChoiceSets.picklistField': 1,
    });
  });
});

describe('the billing project', () => {
  it('links its flows and workflow rules as their conditions say', () => {
    expect([...linksBy(billing, 'flow', 'confirmed'), ...linksBy(billing, 'workflow-rule', 'confirmed')]).toEqual([
      'invoice_after_save#element:save_lines -> invoice_line_orphan',
      'invoice_review_screen#element:add_fee_line -> invoice_line_orphan',
      // Nothing in its condition keeps the process from running once more on what it wrote.
      'invoice_sent_process#element:myrule_1_a1 -> invoice_sent_process',
    ]);
    // The rule on a sent invoice sets a field, which leads to the process where the account is a key account.
    const reminded = linksFrom(billing, effectOf(billing, 'WorkflowRule:invoice__c.remind_when_sent'));
    expect(reminded.map(({ to, tier, open }) => [to.component, tier, open])).toEqual([
      ['Flow:invoice_sent_process', 'probable', ['$Record.Account__r.Is_Key_Account__c']],
      ['ApexTrigger:invoicetrigger', 'probable', ['the code of the trigger']],
    ]);
  });

  it('leaves out what is not active', () => {
    expect(flowOf(billing, 'Invoice_Purge_Void').active).toBe(false);
    expect(billing.rules.get('WorkflowRule:invoice__c.follow_up_when_void' as ComponentKey)?.active).toBe(false);
    const all = [...billing.effects.map(({ from }) => from), ...billing.listeners.map(({ component }) => component)];
    expect(all.filter((one) => /purge_void|follow_up/.test(one))).toEqual([]);
  });

  it('knows who calls Apex, and what a trigger hears', () => {
    expect(billing.apex.triggers.map(({ name, events, runs }) => [name, events, runs])).toEqual([
      ['InvoiceLineLimit', ['create'], ['before']],
      ['InvoiceLineTrigger', ['create', 'update'], ['before']],
      ['InvoiceTrigger', ['create', 'update'], ['before', 'after']],
    ]);
    const pay = billing.apex.callers.filter(({ to }) => to === 'ApexClass:invoicecontroller#method:pay(id)');
    // The two components with the button "Pay", which its key takes for one process.
    expect(pay.map(({ from, tier }) => [from, tier])).toEqual([
      ['AuraDefinitionBundle:invoicepanel', 'probable'],
      ['LightningComponentBundle:invoicesummary', 'confirmed'],
    ]);
    const paid = effectOf(billing, 'ApexClass:invoiceservice#method:markpaid(id)');
    expect([paid.tier, paid.fields.map(({ path, values }) => [path, values])]).toEqual([
      'probable',
      [
        ['Status__c', [{ is: 'literal', text: 'Paid' }]],
        ['Paid_Date__c', [{ is: 'not-known', text: 'today' }]],
      ],
    ]);
  });

  it('has three state fields, two of them since Apex moves the status with values it writes out', () => {
    expect([...billing.stateFields.values()].map(({ field, written }) => [field.name, written])).toEqual([
      ['Status__c', ['Void', 'Paid', 'Draft']],
      ['Sub_Status__c', ['Awaiting Approval', 'Reminder Sent']],
      ['Status__c', ['Billed', 'Open']],
    ]);
  });

  it('counts what was not read', () => {
    expect(counts(billing)).toEqual({
      'element-not-read QuickAction': 1,
      'element-not-read analysis:PATH_NOT_FOLLOWED': 8,
      'element-not-read screens.fields.validationRule': 1,
      ...Object.fromEntries(
        ['filters', 'object', 'outputAssignments', 'sortField'].map((name) => [
          `element-not-read Flow.dynamicChoiceSets.${name}`,
          1,
        ]),
      ),
      'apex-condition-not-read ApexTrigger': 3,
      'apex-value-no-literal Apex.writes': 19,
      'element-not-read Apex.Type.forName': 2,
    });
    for (const { place } of [...waiver.unknowns, ...billing.unknowns]) {
      expect(place).toMatchObject({ path: expect.stringMatching(/^force-app\//) as unknown });
      expect(place.line).toBeGreaterThan(0);
    }
  });
});
