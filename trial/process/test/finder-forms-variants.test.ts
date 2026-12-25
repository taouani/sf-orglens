/**
 * The ways of a process in the forms in which projects of Salesforce hold them, each on the least project that shows it.
 * The first measured run said which kinds of start lost their variants. These forms were made for it.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { findFromFlows } from '../src/finder/flows.ts';
import type { Manifest } from '../src/manifest.ts';
import type { ListedProcess } from '../src/report.ts';
import { remove, temporaryFolder } from './helpers.ts';
import {
  PATH,
  WAIVER,
  decide,
  fieldUpdate,
  filter,
  flow,
  flowOf,
  flowOn,
  given,
  madeProject,
  madeReport,
  objectFiles,
  picklist,
  screenFlow,
  setTo,
  startingAt,
  step,
  to,
  valueOf,
  xml,
  type Made,
} from './made.ts';

type Parts = Readonly<Record<string, Made>>;

const folder = temporaryFolder();
afterAll(() => {
  remove(folder);
});
/** The rows of a configuration object, as a manifest names them. */
function exported(
  object: string,
  selects: readonly string[],
  lines: readonly string[],
): Manifest['configuration'][number] {
  const path = join(folder, `${object}-${String(lines.length)}.csv`);
  writeFileSync(path, `${lines.join('\n')}\n`);
  return { object, export: path, selects };
}

/** What a variant says of itself: what selects it, and who works on it. */
const waysOf = ({ variants }: ListedProcess): [Readonly<Record<string, string>>, readonly string[]][] =>
  variants.map(({ selects, path }) => [selects, path]);

const FIELDS = objectFiles('Waiver__c', {
  Waiver_Amount__c: { type: 'Number', precision: 8, scale: 0 },
  Waiver_Region__c: picklist(['North', 'South', 'West']),
});
const submits = (next: string | null = null): Parts =>
  step('Hand_It_In', next, { actionName: 'submit', actionType: 'submit', inputParameters: [] });
/** A screen flow that creates a waiver and submits it. */
const LODGE = {
  [flow('Lodge_The_Waiver')]: screenFlow('Lodge the waiver', 'Say_More', {
    screens: step('Say_More', 'Create_It'),
    recordCreates: step('Create_It', null, {
      object: 'Waiver__c',
      inputAssignments: [setTo('Waiver_Stage__c', 'Lodged')],
    }),
  }),
  [flow('Waiver_Has_Arrived')]: flowOn(
    'Waiver__c',
    { recordTriggerType: 'Create', connector: to('Hand_It_In') },
    { actionCalls: submits() },
  ),
};

/** A step of an approval process that a queue answers, for records that meet a criterion. */
const answers = (
  queue: string,
  criterion: readonly [field: string, operation: string, value: string] | null,
  otherwise = 'GotoNextStep',
): Parts => ({
  assignedApprover: { approver: { name: queue, type: 'queue' }, whenMultipleApprovers: 'FirstResponse' },
  ...(criterion === null
    ? {}
    : {
        entryCriteria: {
          criteriaItems: { field: `Waiver__c.${criterion[0]}`, operation: criterion[1], value: criterion[2] },
        },
        ifCriteriaNotMet: otherwise,
      }),
  label: `${queue.replaceAll('_', ' ')} answers`,
  name: `${queue}_Answers`,
});
const process = (
  order: number,
  steps: readonly Parts[],
  entry: readonly [field: string, operation: string, value: string] | null = null,
): string =>
  xml('ApprovalProcess', {
    active: true,
    approvalStep: steps,
    ...(entry === null
      ? {}
      : { entryCriteria: { criteriaItems: { field: `Waiver__c.${entry[0]}`, operation: entry[1], value: entry[2] } } }),
    finalApprovalActions: { action: { name: 'Uphold_It', type: 'FieldUpdate' } },
    label: `Waiver desk ${String(order)}`,
    processOrder: order,
  });
const UPDATES = {
  'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
    fieldUpdates: [fieldUpdate('Uphold_It', 'Waiver_Stage__c', 'Upheld')],
  }),
};
const approvals = (name: string): string => `approvalProcesses/Waiver__c.${name}.approvalProcess-meta.xml`;

describe('variants from the steps of an approval process', () => {
  const lodged = async (files: Readonly<Record<string, string>>): Promise<ListedProcess> =>
    startingAt(await madeReport({ ...WAIVER, ...FIELDS, ...LODGE, ...UPDATES, ...files }), 'Lodge_The_Waiver');

  it('are the chains of steps that a record can go through', async () => {
    const found = await lodged({
      [approvals('Waiver_Desk')]: process(1, [
        answers('Billing_Lead', null),
        answers('Billing_Controller', ['Waiver_Amount__c', 'greaterThan', '1000']),
      ]),
    });
    expect(waysOf(found)).toEqual([
      [{}, ['Billing_Lead']],
      [{}, ['Billing_Lead', 'Billing_Controller']],
    ]);
  });

  it('are told by the value that alone leads to a chain', async () => {
    const found = await lodged({
      [approvals('Waiver_Desk')]: process(1, [
        answers('Billing_Clerk', ['Waiver_Kind__c', 'equals', 'Courtesy']),
        answers('Billing_Lead', ['Waiver_Kind__c', 'equals', 'Hardship']),
        answers('Billing_Controller', ['Waiver_Kind__c', 'equals', 'Hardship']),
        answers('Waiver_Desk', ['Waiver_Kind__c', 'equals', 'Goodwill'], 'ApproveRecord'),
      ]),
    });
    expect(waysOf(found)).toEqual([
      [{ Waiver_Kind__c: 'Goodwill' }, ['Waiver_Desk']],
      [{ Waiver_Kind__c: 'Hardship' }, ['Billing_Lead', 'Billing_Controller']],
      [{ Waiver_Kind__c: 'Courtesy' }, ['Billing_Clerk']],
    ]);
  });

  it('are the approval processes of one object that ask for different records, the first of them first', async () => {
    const found = await lodged({
      [approvals('Small_Waivers')]: process(2, [answers('Billing_Lead', null)]),
      [approvals('Large_Waivers')]: process(
        1,
        [answers('Billing_Lead', null), answers('Billing_Controller', null)],
        ['Waiver_Kind__c', 'equals', 'Hardship'],
      ),
    });
    expect(waysOf(found)).toEqual([
      [{ Waiver_Kind__c: 'Hardship' }, ['Billing_Lead', 'Billing_Controller']],
      [{}, ['Billing_Lead']],
    ]);
  });

  it('are none where every record goes the same way', async () => {
    const found = await lodged({
      [approvals('Waiver_Desk')]: process(1, [answers('Billing_Lead', null), answers('Billing_Controller', null)]),
    });
    expect(found.variants).toEqual([]);
  });
});

const asked = (name: string, choices: readonly string[]): Parts => ({
  name,
  choiceReferences: choices.map((one) => `${one}_Choice`),
  dataType: 'String',
  fieldText: 'Which one?',
  fieldType: 'RadioButtons',
  isRequired: true,
});
const choicesOf = (names: readonly string[]): Parts[] =>
  names.map((one) => ({ name: `${one}_Choice`, choiceText: one, dataType: 'String', value: { stringValue: one } }));
const creates = (name: string, fields: readonly Parts[], object = 'Waiver__c'): Parts =>
  step(name, null, { object, inputAssignments: [setTo('Name', 'A name'), ...fields] });

/** A screen flow in which a user chooses the kind of the waiver it creates. */
const LODGE_A_KIND = {
  [flow('Lodge_The_Waiver')]: screenFlow('Lodge the waiver', 'Say_More', {
    choices: choicesOf(['Goodwill', 'Hardship']),
    screens: step('Say_More', 'Create_It', { fields: asked('Kind_Asked', ['Goodwill', 'Hardship']) }),
    recordCreates: creates('Create_It', [setTo('Waiver_Kind__c', '@Kind_Asked'), setTo('Waiver_Stage__c', 'Lodged')]),
  }),
};

describe('variants from decisions', () => {
  const KINDS = ['Goodwill', 'Hardship', 'Courtesy'];
  const startOf = async (files: Readonly<Record<string, string>>): Promise<ListedProcess> =>
    startingAt(await madeReport({ ...WAIVER, ...FIELDS, ...files }), 'Ask_For_A_Waiver');

  it('pass over a check that only lets a user go on or shows what is wrong', async () => {
    const found = await startOf({
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Look_It_Up', {
        variables: { name: 'recordId', dataType: 'String', isCollection: false, isInput: true, isOutput: false },
        recordLookups: step('Look_It_Up', 'Is_It_Large', {
          object: 'Waiver__c',
          getFirstRecordOnly: true,
          filterLogic: 'and',
          filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: 'recordId' } },
        }),
        decisions: [
          {
            ...decide('Is_It_Large', [], 'Which_Kind'),
            rules: {
              name: 'Above_Our_Limit',
              label: 'Above our limit',
              conditionLogic: 'and',
              conditions: {
                leftValueReference: 'Look_It_Up.Waiver_Amount__c',
                operator: 'GreaterThan',
                rightValue: { numberValue: 5000 },
              },
              connector: to('Tell_Them'),
            },
          },
          decide(
            'Which_Kind',
            [
              ['Look_It_Up.Waiver_Kind__c', 'Goodwill', 'Uphold_It'],
              ['Look_It_Up.Waiver_Kind__c', 'Hardship', 'Take_It_On'],
            ],
            'Tell_Them',
          ),
        ],
        screens: step('Tell_Them', null),
        recordUpdates: [
          step('Uphold_It', null, {
            object: 'Waiver__c',
            filterLogic: 'and',
            filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: 'recordId' } },
            inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
          }),
          step('Take_It_On', null, {
            object: 'Waiver__c',
            filterLogic: 'and',
            filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: 'recordId' } },
            inputAssignments: setTo('Waiver_Stage__c', 'Under_Assessment'),
          }),
        ],
      }),
    });
    expect(waysOf(found)).toEqual([
      [{ Waiver_Kind__c: 'Goodwill' }, []],
      [{ Waiver_Kind__c: 'Hardship' }, []],
    ]);
  });

  it('come from what a user chooses though no field keeps it, where each choice does something of its own', async () => {
    const found = await startOf({
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'What_To_Lodge', {
        choices: choicesOf(KINDS),
        screens: step('What_To_Lodge', 'Which_Way', { fields: asked('Route_Asked', KINDS) }),
        decisions: decide(
          'Which_Way',
          [
            ['Route_Asked', 'Goodwill', 'Create_Small'],
            ['Route_Asked', 'Hardship', 'Create_Large'],
          ],
          'Create_Other',
        ),
        recordCreates: [
          creates('Create_Small', [setTo('Waiver_Stage__c', 'Waived')]),
          creates('Create_Large', [setTo('Waiver_Stage__c', 'Under_Assessment')]),
          creates('Create_Other', [setTo('Waiver_Stage__c', 'Lodged')]),
        ],
      }),
    });
    expect(found.variants.map(({ key, selects }) => [key.replace(/^.*#/, ''), selects])).toEqual([
      ['element:which_way>which_way_1', {}],
      ['element:which_way>which_way_2', {}],
      ['element:which_way>otherwise', {}],
    ]);
  });

  it('are none where what a user chooses is the answer, and only sets the state', async () => {
    const answer = (name: string, stage: string): Parts =>
      step(name, null, {
        object: 'Waiver__c',
        filterLogic: 'and',
        filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: 'recordId' } },
        inputAssignments: setTo('Waiver_Stage__c', stage),
      });
    const found = await startOf({
      ...PATH,
      [flow('Ask_For_A_Waiver')]: screenFlow('Review the waiver', 'What_To_Lodge', {
        variables: { name: 'recordId', dataType: 'String', isCollection: false, isInput: true, isOutput: false },
        choices: choicesOf(['Uphold', 'Dismiss']),
        screens: step('What_To_Lodge', 'Which_Way', { fields: asked('Answer_Asked', ['Uphold', 'Dismiss']) }),
        decisions: decide('Which_Way', [['Answer_Asked', 'Uphold', 'Uphold_It']], 'Turn_It_Down'),
        recordUpdates: [answer('Uphold_It', 'Upheld'), answer('Turn_It_Down', 'Turned_Down')],
      }),
    });
    expect(found.variants).toEqual([]);
  });

  it('come from the record that a flow is handed, by the object its variable is of', async () => {
    const found = await startOf({
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        variables: {
          name: 'record',
          dataType: 'SObject',
          objectType: 'Waiver__c',
          isCollection: false,
          isInput: true,
          isOutput: false,
        },
        screens: step('Say_More', 'Which_Kind'),
        decisions: decide(
          'Which_Kind',
          [
            ['record.Waiver_Kind__c', 'Goodwill', 'Uphold_It'],
            ['record.Waiver_Kind__c', 'Hardship', 'Take_It_On'],
          ],
          null,
        ),
        recordUpdates: ['Uphold_It', 'Take_It_On'].map((one) =>
          step(one, null, {
            object: 'Waiver__c',
            filterLogic: 'and',
            filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: 'record.Id' } },
            inputAssignments: setTo('Step_Answer__c', one),
          }),
        ),
      }),
    });
    expect(waysOf(found)).toEqual([
      [{ Waiver_Kind__c: 'Goodwill' }, []],
      [{ Waiver_Kind__c: 'Hardship' }, []],
    ]);
  });

  it('come from a choice that a flow hands to the one it calls, which decides', async () => {
    const found = await startOf({
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'What_To_Lodge', {
        choices: choicesOf(['Goodwill', 'Hardship']),
        screens: step('What_To_Lodge', 'Route_It', { fields: asked('Kind_Asked', ['Goodwill', 'Hardship']) }),
        subflows: step('Route_It', null, {
          flowName: 'Waiver_Route',
          inputAssignments: { name: 'Kind_Given', value: valueOf('@Kind_Asked') },
        }),
      }),
      [flow('Waiver_Route')]: flowOf('Waiver route', 'Which_Way', {
        variables: given('Kind_Given'),
        decisions: decide('Which_Way', [['Kind_Given', 'Goodwill', 'Create_Small']], 'Create_Large'),
        recordCreates: [creates('Create_Small', []), creates('Create_Large', [])],
      }),
    });
    expect(found.variants.map(({ from }) => from)).toEqual(['branches of Which_Way', 'branches of Which_Way']);
  });

  it('come from a word that a flow is handed from outside, where nothing else tells its ways apart', async () => {
    const byWord = (one: string, other: string): Record<string, string> => ({
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        variables: given('Route_Given'),
        screens: step('Say_More', 'Which_Way'),
        decisions: decide(
          'Which_Way',
          [
            ['Route_Given', one, 'Create_Small'],
            ['Route_Given', other, 'Create_Large'],
          ],
          null,
        ),
        recordCreates: [creates('Create_Small', []), creates('Create_Large', [])],
      }),
    });
    expect((await startOf(byWord('short', 'long'))).variants).toHaveLength(2);
    // Yes or no is how the flow keeps a note for itself.
    expect((await startOf(byWord('true', 'false'))).variants).toEqual([]);
  });

  it('say who works on each way, by the approval process that it submits to', async () => {
    const submitsTo = (name: string, process: string): Parts =>
      step(name, null, {
        actionName: 'submit',
        actionType: 'submit',
        inputParameters: [
          { name: 'objectId', value: valueOf('@$Record.Id') },
          { name: 'processDefinitionNameOrId', value: valueOf(process) },
        ],
      });
    const found = startingAt(
      await madeReport({
        ...WAIVER,
        [approvals('Small_Waivers')]: process(1, [answers('Billing_Lead', null)]),
        [approvals('Large_Waivers')]: process(2, [answers('Billing_Lead', null), answers('Billing_Controller', null)]),
        [flow('Waiver_Has_Arrived')]: flowOn(
          'Waiver__c',
          { recordTriggerType: 'Create', connector: to('Which_Kind') },
          {
            decisions: decide('Which_Kind', [['$Record.Waiver_Kind__c', 'Goodwill', 'Submit_Small']], 'Submit_Large'),
            actionCalls: [submitsTo('Submit_Small', 'Small_Waivers'), submitsTo('Submit_Large', 'Large_Waivers')],
          },
        ),
      }),
      'Waiver_Has_Arrived',
    );
    expect(waysOf(found)).toEqual([
      [{ Waiver_Kind__c: 'Goodwill' }, ['Billing_Lead']],
      [{}, ['Billing_Lead', 'Billing_Controller']],
    ]);
  });

  it('come from a choice that the flow asks for as chosen, and keeps in a field', async () => {
    const chosen = (name: string, choice: string, next: string): Parts => ({
      name,
      label: name,
      conditionLogic: 'and',
      conditions: {
        leftValueReference: `${choice}_Choice`,
        operator: 'WasSelected',
        rightValue: { booleanValue: true },
      },
      connector: to(next),
    });
    const found = await startOf({
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'What_To_Lodge', {
        choices: choicesOf(KINDS),
        screens: step('What_To_Lodge', 'Which_Way', { fields: asked('Kind_Asked', KINDS) }),
        decisions: {
          ...decide('Which_Way', [], 'Create_Other'),
          rules: [chosen('Is_Goodwill', 'Goodwill', 'Create_Small'), chosen('Is_Hardship', 'Hardship', 'Create_Large')],
        },
        recordCreates: [
          creates('Create_Small', [setTo('Waiver_Stage__c', 'Waived'), setTo('Waiver_Kind__c', '@Kind_Asked')]),
          creates('Create_Large', [
            setTo('Waiver_Stage__c', 'Under_Assessment'),
            setTo('Waiver_Kind__c', '@Kind_Asked'),
          ]),
          creates('Create_Other', [setTo('Waiver_Stage__c', 'Lodged'), setTo('Waiver_Kind__c', '@Kind_Asked')]),
        ],
      }),
    });
    expect(waysOf(found)).toEqual([
      [{ Waiver_Kind__c: 'Goodwill' }, []],
      [{ Waiver_Kind__c: 'Hardship' }, []],
      [{ Waiver_Kind__c: 'Courtesy' }, []],
    ]);
  });

  it('come from a kind that no path holds and that automation only gives to a new record', async () => {
    // Two signs speak for a state: a decision tests the kind, and its history is kept. Nothing moves it later, so it says
    // what a waiver is, and not how far it has come.
    const found = startingAt(
      await madeReport({
        ...objectFiles('Waiver__c', {
          Waiver_Kind__c: { ...picklist(KINDS), trackHistory: true },
          Waiver_Stage__c: picklist(['Lodged', 'Upheld', 'Waived']),
        }),
        ...LODGE_A_KIND,
        [flow('Waiver_Has_Arrived')]: flowOn(
          'Waiver__c',
          { recordTriggerType: 'Create', connector: to('Which_Kind') },
          {
            decisions: decide(
              'Which_Kind',
              [
                ['$Record.Waiver_Kind__c', 'Goodwill', 'Uphold_It'],
                ['$Record.Waiver_Kind__c', 'Hardship', 'Waive_It'],
              ],
              null,
            ),
            recordUpdates: [
              step('Uphold_It', null, {
                inputReference: '$Record',
                inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
              }),
              step('Waive_It', null, {
                inputReference: '$Record',
                inputAssignments: setTo('Waiver_Stage__c', 'Waived'),
              }),
            ],
          },
        ),
      }),
      'Lodge_The_Waiver',
    );
    expect(waysOf(found)).toEqual([
      [{ Waiver_Kind__c: 'Goodwill' }, []],
      [{ Waiver_Kind__c: 'Hardship' }, []],
    ]);
  });

  it('name a field behind a relationship by the object it is of', async () => {
    const found = startingAt(
      await madeReport({
        ...WAIVER,
        ...objectFiles('Waiver__c', {
          Waiver_Site__c: { type: 'Lookup', referenceTo: 'Waiver_Site__c', relationshipName: 'Waivers' },
        }),
        ...objectFiles('Waiver_Site__c', { Site_Kind__c: picklist(['Main', 'Branch']) }),
        [flow('Waiver_Has_Arrived')]: flowOn(
          'Waiver__c',
          { recordTriggerType: 'Create', connector: to('Which_Site') },
          {
            decisions: decide(
              'Which_Site',
              [
                ['$Record.Waiver_Site__r.Site_Kind__c', 'Main', 'Uphold_It'],
                ['$Record.Waiver_Site__r.Site_Kind__c', 'Branch', 'Take_It_On'],
              ],
              null,
            ),
            recordUpdates: [
              step('Uphold_It', null, {
                inputReference: '$Record',
                inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
              }),
              step('Take_It_On', null, {
                inputReference: '$Record',
                inputAssignments: setTo('Waiver_Stage__c', 'Under_Assessment'),
              }),
            ],
          },
        ),
      }),
      'Waiver_Has_Arrived',
    );
    expect(waysOf(found)).toEqual([
      [{ 'Waiver_Site__c.Site_Kind__c': 'Main' }, []],
      [{ 'Waiver_Site__c.Site_Kind__c': 'Branch' }, []],
    ]);
  });
});

it('variants come from several flows that each ask for another value of one field', async () => {
  const on = (kind: string, stage: string): string =>
    flowOn(
      'Waiver__c',
      {
        recordTriggerType: 'Create',
        filterLogic: 'and',
        filters: filter('Waiver_Kind__c', kind),
        connector: to('Move_It'),
      },
      {
        recordUpdates: step('Move_It', null, {
          inputReference: '$Record',
          inputAssignments: setTo('Waiver_Stage__c', stage),
        }),
      },
    );
  const report = await madeReport({
    ...WAIVER,
    ...LODGE_A_KIND,
    [flow('Waiver_Has_Arrived')]: on('Goodwill', 'Upheld'),
    [flow('Waiver_Moves_On')]: on('Hardship', 'Under_Assessment'),
  });
  expect(waysOf(startingAt(report, 'Lodge_The_Waiver'))).toEqual([
    [{ Waiver_Kind__c: 'Goodwill' }, []],
    [{ Waiver_Kind__c: 'Hardship' }, []],
  ]);
});

/** A record of a custom metadata type. */
const metadata = (type: string, name: string, values: Readonly<Record<string, string>>): Record<string, string> => ({
  [`customMetadata/${type}.${name}.md-meta.xml`]: `<?xml version="1.0" encoding="UTF-8"?>
<CustomMetadata xmlns="http://soap.sforce.com/2006/04/metadata" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
    <label>${name.replaceAll('_', ' ')}</label>
    <protected>false</protected>
${Object.entries(values)
  .map(([field, value]) => `    <values><field>${field}</field><value xsi:type="xsd:string">${value}</value></values>`)
  .join('\n')}
</CustomMetadata>
`,
});

describe('variants from rows', () => {
  const RULES = {
    ...objectFiles('Waiver_Rule__mdt', {
      Waiver_Kind__c: { type: 'Text', length: 40 },
      Approver_Role__c: { type: 'Text', length: 40 },
    }),
    ...metadata('Waiver_Rule', 'For_Goodwill', { Waiver_Kind__c: 'Goodwill', Approver_Role__c: 'Billing_Lead' }),
    ...metadata('Waiver_Rule', 'For_Hardship', { Waiver_Kind__c: 'Hardship', Approver_Role__c: 'Billing_Controller' }),
  };

  it('are read from the records of a custom metadata type, which no manifest names', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      ...RULES,
      [flow('Waiver_Has_Arrived')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', connector: to('Find_The_Rule') },
        {
          recordLookups: step('Find_The_Rule', 'Tell_The_Desk', {
            object: 'Waiver_Rule__mdt',
            getFirstRecordOnly: true,
            filterLogic: 'and',
            filters: { field: 'Waiver_Kind__c', operator: 'EqualTo', value: valueOf('@$Record.Waiver_Kind__c') },
          }),
          recordUpdates: step('Tell_The_Desk', null, {
            inputReference: '$Record',
            inputAssignments: [
              setTo('Waiver_Stage__c', 'Under_Assessment'),
              setTo('Step_Answer__c', '@Find_The_Rule.Approver_Role__c'),
            ],
          }),
        },
      ),
    });
    expect(waysOf(startingAt(report, 'Waiver_Has_Arrived'))).toEqual([
      [{ Waiver_Kind__c: 'Goodwill' }, ['Billing_Lead']],
      [{ Waiver_Kind__c: 'Hardship' }, ['Billing_Controller']],
    ]);
  });

  it('are read from rows that a flow goes through to find the one for a record', async () => {
    // The column has another name than the field, so only the decision says what the two have to do with each other.
    const rules = Object.fromEntries(
      Object.entries(RULES).map(([path, text]) => [
        path.replace('Waiver_Kind__c', 'Rule_Kind__c'),
        text.replaceAll('Waiver_Kind__c', 'Rule_Kind__c'),
      ]),
    );
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      ...rules,
      [flow('Waiver_Has_Arrived')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', connector: to('Find_The_Rules') },
        {
          recordLookups: step('Find_The_Rules', 'Each_Rule', {
            object: 'Waiver_Rule__mdt',
            getFirstRecordOnly: false,
            storeOutputAutomatically: true,
          }),
          loops: {
            name: 'Each_Rule',
            label: 'Each rule',
            collectionReference: 'Find_The_Rules',
            iterationOrder: 'Asc',
            nextValueConnector: to('Is_It_This_One'),
            noMoreValuesConnector: to('Take_It_On'),
          },
          decisions: decide(
            'Is_It_This_One',
            [['Each_Rule.Rule_Kind__c', '@$Record.Waiver_Kind__c', 'Keep_It']],
            'Each_Rule',
          ),
          assignments: step('Keep_It', 'Each_Rule', {
            assignmentItems: {
              assignToReference: 'Role_Found',
              operator: 'Assign',
              value: valueOf('@Each_Rule.Approver_Role__c'),
            },
          }),
          recordUpdates: step('Take_It_On', null, {
            inputReference: '$Record',
            inputAssignments: [setTo('Waiver_Stage__c', 'Under_Assessment'), setTo('Step_Answer__c', '@Role_Found')],
          }),
          variables: { name: 'Role_Found', dataType: 'String', isCollection: false, isInput: false, isOutput: false },
        },
      ),
    });
    expect(startingAt(report, 'Waiver_Has_Arrived').variants.map(({ selects }) => selects)).toEqual([
      { Waiver_Kind__c: 'Goodwill' },
      { Waiver_Kind__c: 'Hardship' },
    ]);
  });

  const ROUTER = {
    ...PATH,
    ...Object.fromEntries(
      ['Billing_Lead', 'Billing_Controller'].map((one) => [
        `roles/${one}.role-meta.xml`,
        xml('Role', { name: one.replaceAll('_', ' '), mayForecastManagerShare: false }),
      ]),
    ),
    'classes/WaiverRouter.cls-meta.xml': xml('ApexClass', { apiVersion: '62.0', status: 'Active' }),
    [flow('Waiver_Has_Arrived')]: flowOn(
      'Waiver__c',
      { recordTriggerType: 'Create', connector: to('Route_It') },
      { actionCalls: step('Route_It', null, { actionName: 'WaiverRouter', actionType: 'apex' }) },
    ),
  };
  const router = (query: string): Record<string, string> => ({
    'classes/WaiverRouter.cls': `public class WaiverRouter {
  @InvocableMethod
  public static void route(List<Id> ids) {
    List<Waiver__c> waivers = [SELECT Id, Waiver_Kind__c FROM Waiver__c WHERE Id IN :ids];
    ${query}
    for (Waiver__c one : waivers) {
      one.Waiver_Stage__c = 'Under_Assessment';
    }
    update waivers;
  }
}
`,
  });
  const routed = async (
    files: Readonly<Record<string, string>>,
    configuration: Manifest['configuration'] = [],
  ): Promise<ListedProcess> => {
    const made = await madeProject({ ...WAIVER, ...ROUTER, ...files }, configuration, { apex: true });
    try {
      return startingAt(findFromFlows(made.facts), 'Waiver_Has_Arrived');
    } finally {
      made.close();
    }
  };

  it('are those a manifest says the fields of, where Apex reads the rows', async () => {
    const rows = {
      ...objectFiles('Waiver_Rule__c', {
        Waiver_Kind__c: { type: 'Text', length: 40 },
        Step_Order__c: { type: 'Number', precision: 3, scale: 0 },
        Approver_Role__c: { type: 'Text', length: 40 },
      }),
      ...router(
        'List<Waiver_Rule__c> rules = [SELECT Waiver_Kind__c, Step_Order__c, Approver_Role__c FROM Waiver_Rule__c];',
      ),
    };
    const lines = [
      'Id,Name,Waiver_Kind__c,Step_Order__c,Approver_Role__c',
      'a01000000000001AAA,R1,Hardship,2,Billing_Controller',
      'a01000000000002AAA,R2,Hardship,1,Billing_Lead',
      'a01000000000003AAA,R3,Goodwill,1,Billing_Lead',
    ];
    const found = await routed(rows, [exported('Waiver_Rule__c', ['Waiver_Kind__c'], lines)]);
    expect(waysOf(found)).toEqual([
      [{ Waiver_Kind__c: 'Hardship' }, ['Billing_Lead', 'Billing_Controller']],
      [{ Waiver_Kind__c: 'Goodwill' }, ['Billing_Lead']],
    ]);
    // Without the word of the manifest nothing says what selects a row that code reads.
    const without = await routed(rows, [exported('Waiver_Rule__c', [], lines)]);
    expect(without.variants).toEqual([]);
  });

  it('are the rows a manifest says the fields of, with the steps of another object that belong to them', async () => {
    const rows = {
      ...objectFiles('Waiver_Rule__c', { Waiver_Kind__c: { type: 'Text', length: 40 } }),
      ...objectFiles('Waiver_Step__c', {
        Waiver_Rule__c: { type: 'Lookup', referenceTo: 'Waiver_Rule__c', relationshipName: 'Steps' },
        Step_Order__c: { type: 'Number', precision: 3, scale: 0 },
        Approver_Role__c: { type: 'Text', length: 40 },
      }),
      ...router(
        `List<Waiver_Rule__c> rules = [SELECT Waiver_Kind__c FROM Waiver_Rule__c];
    List<Waiver_Step__c> steps = [SELECT Waiver_Rule__c, Step_Order__c, Approver_Role__c FROM Waiver_Step__c];`,
      ),
    };
    const found = await routed(rows, [
      exported(
        'Waiver_Rule__c',
        ['Waiver_Kind__c'],
        ['Id,Name,Waiver_Kind__c', 'a01000000000001AAA,R1,Hardship', 'a01000000000002AAA,R2,Goodwill'],
      ),
      exported(
        'Waiver_Step__c',
        [],
        [
          'Id,Name,Waiver_Rule__c,Step_Order__c,Approver_Role__c',
          'a02000000000001AAA,S1,a01000000000001AAA,2,Billing_Controller',
          'a02000000000002AAA,S2,a01000000000001AAA,1,Billing_Lead',
          'a02000000000003AAA,S3,a01000000000002AAA,1,Billing_Lead',
        ],
      ),
    ]);
    expect(waysOf(found)).toEqual([
      [{ Waiver_Kind__c: 'Hardship' }, ['Billing_Lead', 'Billing_Controller']],
      [{ Waiver_Kind__c: 'Goodwill' }, ['Billing_Lead']],
    ]);
  });
});
