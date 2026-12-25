/** The four signs of a state field, one field for each case, and the rows of configuration objects. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { remove, temporaryFolder } from './helpers.ts';
import { filter, flowOn, madeProject, objectFiles, picklist, to, xml, type MadeProject } from './made.ts';

const DISPUTE = 'CustomObject:dispute__c' as ComponentKey;
const STEP = 'CustomObject:waiver_step__c' as ComponentKey;

const tracked = { trackHistory: true };
const rule = (name: string, active: boolean, errorConditionFormula: string): Record<string, string> => ({
  [`objects/Dispute__c/validationRules/${name}.validationRule-meta.xml`]: xml('ValidationRule', {
    fullName: name,
    active,
    errorConditionFormula,
    errorMessage: 'No.',
  }),
});
/** A flow that sets a field of its own record to one of two values. */
const setsTwo = (field: string, tests = 'Is_Goodwill__c'): string =>
  flowOn(
    'Dispute__c',
    { triggerType: 'RecordBeforeSave', connector: to('Kind_Of_Case') },
    {
      decisions: {
        name: 'Kind_Of_Case',
        label: 'Which one',
        defaultConnector: to('Set_Withdrawn'),
        defaultConnectorLabel: 'No',
        rules: {
          name: 'Is_Lodged',
          conditionLogic: 'and',
          conditions: {
            leftValueReference: `$Record.${tests}`,
            operator: 'EqualTo',
            rightValue: { stringValue: 'x' },
          },
          connector: to('Set_Upheld'),
          label: 'Yes',
        },
      },
      assignments: ['Set_Upheld', 'Set_Withdrawn'].map((name) => ({
        name,
        label: name,
        assignmentItems: {
          assignToReference: `$Record.${field}`,
          operator: 'Assign',
          value: { stringValue: name.slice(4) },
        },
      })),
    },
  );

const FILES = {
  ...objectFiles('Dispute__c', {
    Is_Goodwill__c: { type: 'Text', length: 5 },
    // One case each. The names say nothing about it.
    Dispute_Status__c: picklist(['Lodged', 'Settled']),
    Dispute_Kind__c: { ...picklist(['Goodwill', 'Hardship']), ...tracked },
    Waiver_Stage__c: picklist(['Upheld', 'Withdrawn']),
    Waiver_Kind__c: { type: 'Text', length: 20, ...tracked },
    Amount_Band__c: { ...picklist(['Under_100', 'From_100']), ...tracked },
  }),
  'pathAssistants/Dispute_Steps.pathAssistant-meta.xml': xml('PathAssistant', {
    active: true,
    entityName: 'Dispute__c',
    fieldName: 'Dispute_Status__c',
    masterLabel: 'Steps',
    recordTypeName: '__MASTER__',
  }),
  ...rule('Rule_On_Lodged', true, 'ISPICKVAL(Dispute_Kind__c, "Goodwill")'),
  ...rule('Rule_On_Upheld', false, 'ISPICKVAL(Amount_Band__c, "Under_100")'),
  'flows/Set_Stage.flow-meta.xml': setsTwo('Waiver_Stage__c'),
  'flows/Set_Kind.flow-meta.xml': setsTwo('Waiver_Kind__c'),
  // No file holds these two, so nobody knows whether they are picklists.
  'flows/Set_Outcome.flow-meta.xml': setsTwo('Dispute_Weight__c', 'Dispute_Weight__c'),
  'flows/Set_Foreign.flow-meta.xml': setsTwo('foreign__Dispute_Status__c', 'foreign__Dispute_Status__c'),
  // The shipped description of the standard objects says that this one is a picklist.
  'flows/Case_Goes_On.flow-meta.xml': flowOn(
    'Case',
    { filters: filter('Status', 'New'), connector: to('Close_It') },
    {
      recordUpdates: [
        {
          name: 'Close_It',
          label: 'Close it',
          inputReference: '$Record',
          inputAssignments: [
            { field: 'Status', value: { stringValue: 'Closed' } },
            { field: 'Priority', value: { stringValue: 'Low' } },
          ],
          connector: to('Uphold_It'),
        },
        { name: 'Save_It', label: 'Save it', inputReference: '$Record' },
      ],
      assignments: {
        name: 'Uphold_It',
        label: 'Uphold it',
        assignmentItems: {
          assignToReference: '$Record.Status',
          operator: 'Assign',
          value: { stringValue: 'Escalated' },
        },
        connector: to('Save_It'),
      },
    },
  ),
};

let made: MadeProject;
const folder = temporaryFolder();
beforeAll(async () => {
  const write = (name: string, text: string): string => {
    const path = join(folder, name);
    writeFileSync(path, text);
    return path;
  };
  made = await madeProject(FILES, [
    {
      object: 'Waiver_Rule__c',
      export: write('rules.csv', 'Id,Name,OwnerId\nRULE-1,Goodwill,USER-1\n'),
      selects: ['name', 'Amount_Band__c'],
    },
    {
      object: 'Waiver_Step__c',
      export: write('steps.csv', 'Id,Waiver_Rule__c,Step_Order__c\nSTEP-1,RULE-1,\nSTEP-2,RULE-9,2\n'),
      selects: [],
    },
    { object: 'Dispute__c', export: join(folder, 'missing.csv'), selects: [] },
  ]);
}, 60_000);
afterAll(() => {
  made.close();
  remove(folder);
});

describe('a state field', () => {
  it('has two of the four signs, or a path', () => {
    const found = [...made.facts.stateFields.values()].map(({ field, written, testedBy, paths, tracked }) => ({
      field: field.name,
      written,
      testedBy,
      paths,
      tracked,
    }));
    expect(found).toEqual([
      {
        field: 'Status',
        written: ['Closed', 'Escalated'],
        testedBy: ['Flow:case_goes_on#element:flow-start'],
        paths: [],
        tracked: false,
      },
      {
        field: 'Dispute_Kind__c',
        written: [],
        testedBy: ['ValidationRule:dispute__c.rule_on_lodged'],
        paths: [],
        tracked: true,
      },
      {
        field: 'Dispute_Status__c',
        written: [],
        testedBy: [],
        paths: ['PathAssistant:dispute_steps'],
        tracked: false,
      },
    ]);
  });

  it('is counted where it has the signs and nobody knows its type', () => {
    const types = made.facts.unknowns.filter(({ what }) => what === 'type of a field');
    expect(types.map(({ kind, place }) => [kind, place.component])).toEqual([
      ['element-not-read', 'CustomField:dispute__c.dispute_weight__c'],
      ['managed-package', 'CustomField:dispute__c.foreign__dispute_status__c'],
    ]);
  });
});

describe('a project made for one rule', () => {
  it('has a state field that only a trigger before the save writes', async () => {
    const trigger = (event: string, active = true): Record<string, string> => ({
      ...objectFiles('Waiver__c', { Waiver_Stage__c: picklist(['Lodged', 'Upheld', 'Withdrawn']) }),
      'triggers/Waiver_Handling.trigger': `trigger Waiver_Handling on Waiver__c (${event}) {
        for (Waiver__c one : Trigger.new) {
          if (one.Name == 'A') one.Waiver_Stage__c = 'Upheld';
          else one.Waiver_Stage__c = 'Withdrawn';
        }
      }\n`,
      'triggers/Waiver_Handling.trigger-meta.xml': xml('ApexTrigger', {
        apiVersion: '65.0',
        status: active ? 'Active' : 'Inactive',
      }),
      [`objects/Waiver__c/validationRules/Not_Withdrawn.validationRule-meta.xml`]: xml('ValidationRule', {
        fullName: 'Not_Withdrawn',
        active: true,
        errorConditionFormula: 'ISPICKVAL(Waiver_Stage__c, "Withdrawn")',
        errorMessage: 'No.',
      }),
    });
    const written = async (files: Record<string, string>, apex = true): Promise<(readonly string[])[]> => {
      const { facts, close } = await madeProject(files, [], { apex });
      close();
      return [...facts.stateFields.values()].map((one) => one.written);
    };
    expect(await written(trigger('before insert, before update'))).toEqual([['Upheld', 'Withdrawn']]);
    // What it sets after the save is not saved, and one that is not active, or a run without Apex, sets nothing.
    expect(await written(trigger('after update'))).toEqual([]);
    expect(await written(trigger('before update', false))).toEqual([]);
    expect(await written(trigger('before update'), false)).toEqual([]);
  });

  it('is one that a flow takes from one value to another, also where the flow runs for new records too', async () => {
    const found = async (recordTriggerType: string, more: Record<string, string>): Promise<boolean[]> => {
      const { facts, close } = await madeProject({
        ...objectFiles('Dispute__c', { Dispute_Kind__c: picklist(['Goodwill', 'Hardship']) }),
        'flows/Dispute_Goes_On.flow-meta.xml': flowOn(
          'Dispute__c',
          {
            triggerType: 'RecordBeforeSave',
            recordTriggerType,
            filters: filter('Dispute_Kind__c', 'Goodwill'),
            connector: to('Change_It'),
          },
          {
            recordUpdates: {
              name: 'Change_It',
              label: 'Change it',
              inputReference: '$Record',
              inputAssignments: { field: 'Dispute_Kind__c', value: { stringValue: 'Hardship' } },
            },
          },
        ),
        ...more,
      });
      close();
      return [...facts.stateFields.values()].map(({ moves }) => moves);
    };
    // The rule asks for the field, which is one sign. That the flow takes it from here to there is the second one.
    const asked = rule('Rule_On_Lodged', true, 'ISPICKVAL(Dispute_Kind__c, "Goodwill")');
    for (const events of ['Update', 'CreateAndUpdate']) {
      expect(await found(events, asked)).toEqual([true]);
      // Without the rule the flow may only correct a value, whichever records it runs for.
      expect(await found(events, {})).toEqual([]);
    }
    // A flow for new records only takes nothing from anywhere.
    expect(await found('Create', asked)).toEqual([]);
  });

  it('is read where it adds fields to standard objects and has no file of an object', async () => {
    const { snapshot, close } = await madeProject(
      objectFiles('Account', { Waiver_Stage__c: picklist(['Lodged', 'Upheld']) }),
    );
    close();
    expect([...snapshot.components.keys()]).toEqual(['CustomObject:account', 'CustomField:account.waiver_stage__c']);
  });
});

describe('the rows of configuration objects', () => {
  it('have their cells by the names of the columns, and the line they stand on', () => {
    const steps = made.facts.exports.of(STEP);
    expect(steps?.rows.map(({ place, values }) => [place.path, place.line, Object.fromEntries(values)])).toEqual([
      ['steps.csv', 2, { id: 'STEP-1', waiver_rule__c: 'RULE-1', step_order__c: null }],
      ['steps.csv', 3, { id: 'STEP-2', waiver_rule__c: 'RULE-9', step_order__c: '2' }],
    ]);
  });

  it('lead to the row that a lookup names', () => {
    const { exports } = made.facts;
    const [first, second] = exports.of(STEP)?.rows ?? [];
    if (first === undefined || second === undefined) throw new Error('A row is missing.');
    expect(exports.value(first, 'Waiver_Rule__r.Name')).toBe('Goodwill');
    // An empty cell is an empty field. A column or a row that no file has is not known.
    expect(exports.value(first, 'step_order__c')).toBeNull();
    expect(exports.value(first, 'Approver_Role__c')).toBeUndefined();
    expect(exports.value(second, 'Waiver_Rule__r.Name')).toBeUndefined();
    expect(exports.value(exports.row('RULE-1') ?? second, 'Owner.Name')).toBeUndefined();
  });

  it('are counted where a file or a column is missing, without the folder of the machine', () => {
    expect(made.facts.exports.of(DISPUTE)).toBeNull();
    const counted = made.facts.unknowns.filter(({ place }) => place.path.endsWith('.csv'));
    expect(counted.map(({ kind, what, place }) => [kind, what, place.component, place.path])).toEqual([
      ['element-not-read', 'selects Amount_Band__c', 'CustomObject:waiver_rule__c', 'rules.csv'],
      ['element-not-read', 'export', DISPUTE, 'missing.csv'],
    ]);
  });
});
