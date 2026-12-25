/**
 * The facts that a chain is followed by, on a project made for the test: what a flow looks up and hands on, what a
 * record holds once a step has run, what somebody fills in by hand, and who can start what.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { foldName, type ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { writesOfCalled } from '../src/facts/calls.ts';
import { test as testOf, type Condition } from '../src/facts/conditions.ts';
import type { FlowFacts, FlowStep } from '../src/facts/flows.ts';
import { isByTheWay, leftBy, linkByHand } from '../src/facts/links.ts';
import type { Effect } from '../src/facts/model.ts';
import { whoCan } from '../src/facts/people.ts';
import { literal } from '../src/facts/values.ts';
import {
  flow,
  flowOf,
  flowOn,
  given,
  input,
  madeProject,
  objectFiles,
  picklist,
  screenFlow,
  setTo,
  step,
  to,
  valueOf,
  xml,
  type MadeProject,
} from './made.ts';

const WAIVER = 'CustomObject:waiver__c' as ComponentKey;
const classFile = xml('ApexClass', { apiVersion: '64.0', status: 'Active' });

const FILES = {
  ...objectFiles('Waiver__c', {
    Waiver_Stage__c: picklist(['Lodged', 'Upheld', 'Withdrawn'], true),
    Step_Answer__c: { type: 'Text', length: 80 },
    Dispute__c: { type: 'MasterDetail', referenceTo: 'Dispute__c' },
  }),
  ...objectFiles('Dispute__c', { Asked_By__c: { type: 'Lookup', referenceTo: 'User' } }),
  // Finds a waiver by its kind of answer, goes through the disputes, and hands on what it holds.
  [flow('Waiver_Round')]: screenFlow('Waiver round', 'Say_More', {
    screens: step('Say_More', 'Look_It_Up', {
      fields: [
        {
          name: 'Kind_Asked',
          choiceReferences: ['For_It', 'Against_It'],
          dataType: 'String',
          fieldText: 'Which?',
          fieldType: 'RadioButtons',
          isRequired: true,
        },
      ],
    }),
    choices: ['For', 'Against'].map((one) => ({
      name: `${one}_It`,
      choiceText: one,
      dataType: 'String',
      value: valueOf(one),
    })),
    recordLookups: [
      step('Look_It_Up', 'Open_Disputes', {
        object: 'Waiver__c',
        filterLogic: '1 AND (2 OR 3)',
        filters: [
          { field: 'Id', operator: 'EqualTo', value: valueOf('@recordId') },
          { field: 'Step_Answer__c', operator: 'EqualTo', value: valueOf('@Kind_Asked') },
          { field: 'Dispute__r.Name', operator: 'EqualTo', value: valueOf('First') },
        ],
        getFirstRecordOnly: true,
        storeOutputAutomatically: true,
      }),
      step('Open_Disputes', 'Each_One', {
        object: 'Dispute__c',
        filterLogic: 'and',
        filters: { field: 'Id', operator: 'EqualTo', value: valueOf('@disputeId') },
        getFirstRecordOnly: false,
        storeOutputAutomatically: true,
      }),
    ],
    loops: {
      name: 'Each_One',
      label: 'Each one',
      collectionReference: 'Open_Disputes',
      nextValueConnector: to('Go_On'),
      noMoreValuesConnector: to('Is_It_For'),
    },
    decisions: {
      name: 'Is_It_For',
      label: 'Is it for?',
      defaultConnectorLabel: 'No',
      rules: {
        name: 'Yes_It_Is',
        label: 'Yes',
        conditionLogic: 'and',
        conditions: { leftValueReference: 'Kind_Asked', operator: 'EqualTo', rightValue: valueOf('For') },
        connector: to('Lodge_It'),
      },
    },
    recordCreates: step('Lodge_It', 'Tell_Them', {
      object: 'Waiver__c',
      inputAssignments: setTo('Step_Answer__c', '@Kind_Asked'),
    }),
    subflows: [
      step('Go_On', 'Each_One', {
        flowName: 'Waiver_Closes',
        inputAssignments: [input('waiver', '@Look_It_Up'), input('dispute', '@Each_One'), input('stage', 'Withdrawn')],
      }),
      step('Tell_Them', null, {
        flowName: 'Waiver_Closes',
        inputAssignments: [input('waiverId', '@Lodge_It'), input('dispute', '@disputeId'), input('stage', 'Upheld')],
      }),
    ],
    variables: [given('recordId'), given('disputeId')],
  }),
  [flow('Waiver_Closes')]: flowOf('Waiver closes', 'Go_On', {
    subflows: step('Go_On', null, {
      flowName: 'Waiver_Follows',
      inputAssignments: [input('stage', '@stage'), input('waiver', '@waiver')],
    }),
    variables: [
      given('waiver', { dataType: 'SObject', objectType: 'Waiver__c' }),
      given('dispute'),
      given('stage'),
      given('waiverId'),
    ],
  }),
  // Sets the stage it is given, and changes one of its own inputs on the way.
  [flow('Waiver_Follows')]: flowOf('Waiver follows', 'Set_It', {
    assignments: step('Set_It', 'Close_It', {
      assignmentItems: { assignToReference: 'note', operator: 'Assign', value: valueOf('Any') },
    }),
    recordUpdates: step('Close_It', null, {
      object: 'Waiver__c',
      filters: { field: 'Id', operator: 'EqualTo', value: valueOf('@waiver.Id') },
      inputAssignments: setTo('Waiver_Stage__c', '@stage'),
    }),
    variables: [given('waiver', { dataType: 'SObject', objectType: 'Waiver__c' }), given('stage'), given('note')],
  }),
  [flow('Waiver_Notice')]: flowOn(
    'Waiver__c',
    { connector: to('Go_On') },
    {
      subflows: step('Go_On', null, {
        flowName: 'Waiver_Closes',
        inputAssignments: [input('waiver', '@$Record'), input('waiverId', '@$Record.Id')],
      }),
    },
  ),
  'classes/Waiver_Desk.cls':
    "public class Waiver_Desk {\n  void close(Waiver__c one) {\n    one.Waiver_Stage__c = 'Upheld';\n    update one;\n  }\n}\n",
  'classes/Waiver_Desk.cls-meta.xml': classFile,
  'triggers/Waiver_Handling.trigger': 'trigger Waiver_Handling on Waiver__c (after insert) {\n}\n',
  'triggers/Waiver_Handling.trigger-meta.xml': xml('ApexTrigger', { apiVersion: '64.0', status: 'Active' }),
  'roles/Waiver_Clerk.role-meta.xml': xml('Role', { mayForecastManagerShare: false, name: 'A clerk' }),
  'queues/Waiver_Clerk.queue-meta.xml': xml('Queue', { doesSendEmailToMembers: false, name: 'The clerks' }),
  'permissionsets/Waiver_Reader.permissionset-meta.xml': xml('PermissionSet', {
    label: 'Reads waivers',
    hasActivationRequired: false,
    objectPermissions: {
      allowCreate: false,
      allowDelete: false,
      allowEdit: false,
      allowRead: true,
      modifyAllRecords: false,
      object: 'Waiver__c',
      viewAllRecords: false,
    },
  }),
  'permissionsets/Waiver_Clerk.permissionset-meta.xml': xml('PermissionSet', {
    label: 'Handles waivers',
    flowAccesses: { enabled: true, flow: 'Waiver_Round' },
    hasActivationRequired: false,
    objectPermissions: {
      allowCreate: true,
      allowDelete: false,
      allowEdit: true,
      allowRead: true,
      modifyAllRecords: false,
      object: 'Waiver__c',
      viewAllRecords: false,
    },
  }),
  'quickActions/Waiver__c.Waiver_Round.quickAction-meta.xml': xml('QuickAction', {
    flowDefinition: 'Waiver_Round',
    label: 'Go through them',
    optionsCreateFeedItem: false,
    type: 'Flow',
  }),
};

let made: MadeProject;
let plain: MadeProject;
beforeAll(async () => {
  made = await madeProject(FILES);
  plain = await madeProject(FILES, [], { apex: false });
}, 60_000);
afterAll(() => {
  made.close();
  plain.close();
});

const flowNamed = (name: string): FlowFacts => {
  const found = made.facts.flows.get(`Flow:${foldName(name)}` as ComponentKey);
  if (found === undefined) throw new Error(`There is no flow ${name}.`);
  return found;
};
const stepNamed = (of: string, name: string): FlowStep => {
  const found = flowNamed(of).steps.find((one) => one.name === name);
  if (found === undefined) throw new Error(`There is no step ${name}.`);
  return found;
};
const handed = (of: string, name: string): unknown[] =>
  (stepNamed(of, name).action?.inputs ?? []).map((one) => [one.name, one.hands]);

describe('a flow', () => {
  it('has the filters of a lookup one by one, also where one of several has to hold', () => {
    const { lookup } = stepNamed('Waiver_Round', 'Look_It_Up');
    expect(lookup?.allOf).toBe(false);
    expect(
      lookup?.tests.map(({ field, values }) => [field, values.map((one) => ('text' in one ? one.text : ''))]),
    ).toEqual([
      ['Id', ['recordId']],
      ['Step_Answer__c', ['For', 'Against']],
      ['Dispute__r.Name', ['First']],
    ]);
    expect(stepNamed('Waiver_Round', 'Open_Disputes').lookup?.allOf).toBe(true);
  });

  it('asks in a decision for what the user chose, whatever the choices are', () => {
    const [rule] = stepNamed('Waiver_Round', 'Is_It_For').rules;
    expect(rule?.condition).toMatchObject({
      is: 'test',
      left: { is: 'not-known', text: 'Kind_Asked', asked: 'Kind_Asked' },
      right: { is: 'literal', text: 'For' },
    });
  });

  it('says which record it hands to another flow: one it found, goes through or created, or the one that set it off', () => {
    expect(handed('Waiver_Round', 'Go_On')).toEqual([
      ['waiver', { rows: 'look_it_up' }],
      ['dispute', { rows: 'each_one' }],
      ['stage', null],
    ]);
    expect(stepNamed('Waiver_Round', 'Each_One').rowsOf).toBe('open_disputes');
    expect(handed('Waiver_Round', 'Tell_Them')).toEqual([
      ['waiverId', { created: 'lodge_it' }],
      // A lookup asks for the record with this id.
      ['dispute', { rows: 'open_disputes' }],
      ['stage', null],
    ]);
    expect(handed('Waiver_Notice', 'Go_On')).toEqual([
      ['waiver', 'record'],
      ['waiverId', 'record'],
    ]);
  });

  it('names the variable with the record it changes, and what a caller fills and nobody changes', () => {
    expect(stepNamed('Waiver_Follows', 'Close_It').record).toEqual({ name: 'waiver', is: null });
    expect(flowNamed('Waiver_Follows').inputs).toEqual(['waiver', 'stage']);
  });

  it('writes what its callers hand over, also through a flow between them', () => {
    const [write, more] = writesOfCalled([...made.facts.flows.values()]);
    expect(more).toBeUndefined();
    expect(write?.field).toBe('CustomField:waiver__c.waiver_stage__c');
    expect(write?.values.map((one) => ('text' in one ? one.text : '')).sort()).toEqual(['Upheld', 'Withdrawn']);
  });
});

describe('a record that an effect leaves', () => {
  const condition = (field: string, text: string): Condition =>
    testOf({ is: 'field', of: 'record', path: field }, 'equals', literal(text), `${field} is ${text}`);
  const effect = (events: Effect['events'], fields: Readonly<Record<string, string>>): Effect => {
    const [like] = flowNamed('Waiver_Follows').effects;
    if (like === undefined) throw new Error('The flow has no effect.');
    return {
      ...like,
      events,
      fields: Object.entries(fields).map(([path, text]) => ({
        field: `CustomField:waiver__c.${path.toLowerCase()}` as ComponentKey,
        path,
        values: [literal(text)],
        always: true,
        place: like.place,
      })),
    };
  };

  it('holds what was set, and the defaults of a new one', () => {
    const paths = ['Waiver_Stage__c', 'Step_Answer__c'];
    const { objects } = made.facts;
    expect(leftBy(effect(['create'], { Waiver_Stage__c: 'Upheld' }), paths, objects)).toEqual(
      new Map([
        ['waiver_stage__c', ['Upheld']],
        ['step_answer__c', [null]],
      ]),
    );
    // What an update does not set stays what it was, which nobody knows.
    expect(leftBy(effect(['update'], { Step_Answer__c: 'For' }), paths, objects)).toEqual(
      new Map([['step_answer__c', ['For']]]),
    );
  });

  it('meets a condition by the way where it sets nothing that the condition asks for', () => {
    const { objects } = made.facts;
    const [stage, answer] = [condition('Waiver_Stage__c', 'Lodged'), condition('Step_Answer__c', 'For')];
    const answers = effect(['update'], { Step_Answer__c: 'For' });
    expect(isByTheWay(answers, stage, objects)).toBe(true);
    expect(isByTheWay(answers, { is: 'all', of: [stage, answer] }, objects)).toBe(false);
    expect(isByTheWay(answers, answer, objects)).toBe(false);
    expect(isByTheWay(effect(['create'], {}), stage, objects)).toBe(false);
    // It asks for nothing, so every update brings it about.
    expect(isByTheWay(answers, { is: 'all', of: [] }, objects)).toBe(false);
  });

  it('can be filled in by hand where it is empty, and nowhere else', () => {
    const { objects } = made.facts;
    const link = (known: Readonly<Record<string, string | null>>, asked: Condition): string | null =>
      linkByHand(WAIVER, new Map(Object.entries(known).map(([path, one]) => [path, [one]])), asked, objects)?.tier ??
      null;
    const both: Condition = {
      is: 'all',
      of: [condition('Waiver_Stage__c', 'Lodged'), condition('Step_Answer__c', 'For')],
    };
    expect(link({ waiver_stage__c: 'Lodged', step_answer__c: null }, both)).toBe('probable');
    expect(link({ waiver_stage__c: 'Upheld', step_answer__c: null }, both)).toBeNull();
    // Nothing is empty that it asks for, or nobody knows whether it is.
    expect(link({ waiver_stage__c: 'Lodged', step_answer__c: 'For' }, both)).toBeNull();
    expect(link({ waiver_stage__c: 'Lodged' }, both)).toBeNull();
  });
});

describe('objects and people', () => {
  it('know what a lookup leads to, and whether the record is a detail of it', () => {
    const { objects } = made.facts;
    const field = (name: string): unknown => {
      const { leadsTo, isDetail } = objects.field(`CustomField:${name}` as ComponentKey);
      return [leadsTo, isDetail];
    };
    expect(field('waiver__c.dispute__c')).toEqual([['CustomObject:dispute__c'], true]);
    expect(field('dispute__c.asked_by__c')).toEqual([['CustomObject:user'], false]);
    expect(field('waiver__c.step_answer__c')).toEqual([[], false]);
    expect(
      [WAIVER, 'CustomObject:case', 'CustomObject:waiver_note__c'].map((one) => objects.nameOf(one as ComponentKey)),
    ).toEqual([
      'Waiver__c',
      'Case',
      // Nothing names it, so its name is the one of its key.
      'waiver_note__c',
    ]);
  });

  it('count who may start a flow or write an object, and leave out a type the snapshot holds none of', () => {
    const { people } = made.facts;
    expect(whoCan(people, 'Flow:waiver_round' as ComponentKey)).toEqual({ permissionSets: 1 });
    expect(whoCan(people, WAIVER)).toEqual({ permissionSets: 2 });
    expect(whoCan(people, WAIVER, ['create', 'edit'])).toEqual({ permissionSets: 1 });
    expect(whoCan(people, 'Flow:waiver_closes' as ComponentKey)).toEqual({ permissionSets: 0 });
  });

  it('name what an approver can be, by one name for several, and the flows that a page or an action opens', () => {
    const { approvers, opened } = made.facts.people;
    expect(
      approvers
        .get('waiver_clerk')
        ?.map(({ key, label }) => [key, label])
        .sort(),
    ).toEqual([
      ['PermissionSet:waiver_clerk', 'Handles waivers'],
      ['Queue:waiver_clerk', 'The clerks'],
      ['Role:waiver_clerk', 'A clerk'],
    ]);
    expect([...opened]).toEqual(['Flow:waiver_round']);
  });
});

it('leaves out everything of Apex with the switch off, and still knows how much there is', () => {
  const by = ({ facts }: MadeProject, of: 'effects' | 'listeners'): number =>
    of === 'effects'
      ? facts.effects.filter(({ from }) => from.startsWith('Apex')).length
      : facts.listeners.filter(({ component }) => component.startsWith('Apex')).length;
  expect([by(made, 'effects'), by(made, 'listeners')]).toEqual([1, 1]);
  expect([by(plain, 'effects'), by(plain, 'listeners')]).toEqual([0, 0]);
  expect([made.facts.usesApex, plain.facts.usesApex]).toEqual([true, false]);
  expect(plain.facts.apex.triggers).toHaveLength(1);
  expect(plain.facts.unknowns.filter(({ place }) => place.component.startsWith('Apex'))).toEqual([]);
});
