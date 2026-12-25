/**
 * What a flow knows of the records its subflows made, found or changed, on a project made for the test. The names of the
 * records are those the finder gives them, with the step that calls the subflow in front.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import type { FlowFacts } from '../src/facts/flows.ts';
import { linksOfSubmit } from '../src/facts/links.ts';
import {
  approval,
  decide,
  flow,
  flowOf,
  given,
  input,
  madeProject,
  setTo,
  step,
  valueOf,
  WAIVER,
  xml,
  type Made,
  type MadeProject,
} from './made.ts';

type Parts = Readonly<Record<string, Made>>;
const output = (name: string, parts: Parts = {}): Parts => given(name, { isInput: false, isOutput: true, ...parts });
const RECORD = { dataType: 'SObject', objectType: 'Waiver__c' };
/** A step that calls a flow. `keeps` are its outputs, each with the variable that gets it. */
const call = (
  name: string,
  next: string | null,
  flowName: string,
  inputs: readonly (readonly [string, string])[],
  keeps: readonly (readonly [string, string])[] = [],
): Parts =>
  step(name, next, {
    flowName,
    inputAssignments: inputs.map(([one, value]) => input(one, value)),
    ...(keeps.length === 0
      ? { storeOutputAutomatically: true }
      : { outputAssignments: keeps.map(([one, assignToReference]) => ({ assignToReference, name: one })) }),
  });
const submit = (name: string, id: string): Parts =>
  step(name, null, { actionName: 'submit', actionType: 'submit', inputParameters: input('objectId', id) });
const update = (name: string, next: string | null, id: string, stage: string): Parts =>
  step(name, next, {
    object: 'Waiver__c',
    filterLogic: 'and',
    filters: { field: 'Id', operator: 'EqualTo', value: valueOf(id) },
    inputAssignments: setTo('Waiver_Stage__c', stage),
  });
const lodge = (parts: Parts): Parts =>
  step('Lodge_It', null, {
    object: 'Waiver__c',
    inputAssignments: [setTo('Waiver_Stage__c', '@stage'), setTo('Waiver_Kind__c', 'Goodwill')],
    ...parts,
  });

const FILES = {
  ...WAIVER,
  'approvalProcesses/Waiver__c.Waiver_Desk.approvalProcess-meta.xml': approval(
    'Waiver desk',
    ['Waiver__c.Waiver_Stage__c', 'Lodged'],
    {},
  ),
  // Creates a waiver in the stage it is given, on one of two ways, and gives its id back.
  [flow('Lodge_The_Waiver')]: flowOf('Lodge the waiver', 'Is_It_Meant', {
    decisions: decide('Is_It_Meant', [['stage', 'Lodged', 'Lodge_It']], null),
    recordCreates: lodge({ assignRecordIdToReference: 'waiverId' }),
    variables: [given('stage'), output('waiverId')],
  }),
  // Builds the record in a variable, and gives another one back that an assignment puts it into.
  [flow('Waiver_Details')]: flowOf('Waiver details', 'Fill_It', {
    assignments: [
      step('Fill_It', 'Lodge_It', {
        assignmentItems: {
          assignToReference: 'built.Waiver_Stage__c',
          operator: 'Assign',
          value: valueOf('Under_Assessment'),
        },
      }),
      step('Hand_It_Over', null, {
        assignmentItems: { assignToReference: 'waiver', operator: 'Assign', value: valueOf('@built') },
      }),
    ],
    recordCreates: step('Lodge_It', 'Hand_It_Over', { inputReference: 'built' }),
    variables: [given('built', { isInput: false, ...RECORD }), output('waiver', RECORD)],
  }),
  // Calls the first one, and gives back what that gave it.
  [flow('Waiver_Follows')]: flowOf('Waiver follows', 'Pass_On', {
    subflows: call('Pass_On', null, 'Lodge_The_Waiver', [['stage', '@stage']], [['waiverId', 'waiverId']]),
    variables: [given('stage'), output('waiverId')],
  }),
  // Changes the waiver it is given, and gives it back in the same variable.
  [flow('Waiver_Moves_On')]: flowOf('Waiver moves on', 'Move_It', {
    recordUpdates: update('Move_It', null, '@waiverId', '@stage'),
    variables: [given('waiverId', { isOutput: true }), given('stage')],
  }),
  // Finds an open waiver, and gives it back.
  [flow('Waiver_Step_Ahead')]: flowOf('Waiver step ahead', 'Look_It_Up', {
    recordLookups: step('Look_It_Up', null, {
      object: 'Waiver__c',
      filterLogic: 'and',
      filters: { field: 'Waiver_Stage__c', operator: 'EqualTo', value: valueOf('Lodged') },
      getFirstRecordOnly: true,
      outputReference: 'found',
      queriedFields: 'Id',
    }),
    variables: output('found', RECORD),
  }),

  [flow('Keeps_The_Id')]: flowOf('Keeps the id', 'Go_On', {
    subflows: call('Go_On', 'Hand_In', 'Lodge_The_Waiver', [['stage', 'Lodged']], [['waiverId', 'newId']]),
    actionCalls: submit('Hand_In', '@newId'),
    variables: given('newId', { isInput: false }),
  }),
  [flow('Names_The_Step')]: flowOf('Names the step', 'Go_On', {
    subflows: call('Go_On', 'Close_It', 'Waiver_Follows', [['stage', 'Lodged']]),
    recordUpdates: update('Close_It', 'Hand_In', '@Go_On.waiverId', 'Withdrawn'),
    actionCalls: submit('Hand_In', '@Go_On.waiverId'),
  }),
  [flow('Hands_It_On')]: flowOf('Hands it on', 'Go_On', {
    subflows: [
      call('Go_On', 'Then_Move', 'Lodge_The_Waiver', [['stage', 'Lodged']], [['waiverId', 'newId']]),
      call('Then_Move', 'Hand_In', 'Waiver_Moves_On', [
        ['waiverId', '@newId'],
        ['stage', 'Upheld'],
      ]),
    ],
    actionCalls: submit('Hand_In', '@Then_Move.waiverId'),
    variables: given('newId', { isInput: false }),
  }),
  [flow('Takes_The_Record')]: flowOf('Takes the record', 'Go_On', {
    subflows: call('Go_On', 'Hand_In', 'Waiver_Details', []),
    actionCalls: submit('Hand_In', '@Go_On.waiver.Id'),
  }),
  [flow('Takes_What_Is_Found')]: flowOf('Takes what is found', 'Go_On', {
    subflows: call('Go_On', 'Close_It', 'Waiver_Step_Ahead', []),
    recordUpdates: update('Close_It', null, '@Go_On.found.Id', 'Withdrawn'),
  }),
  // Its own waiver goes to a flow that nobody knows, once it holds a stage.
  [flow('Asks_A_Stranger')]: flowOf('Asks a stranger', 'Lodge_It', {
    recordCreates: step('Lodge_It', 'Go_On', {
      object: 'Waiver__c',
      inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
      storeOutputAutomatically: true,
    }),
    subflows: call('Go_On', 'Hand_In', 'Is_In_No_File', [['waiverId', '@Lodge_It']], [['more', 'newId']]),
    actionCalls: submit('Hand_In', '@Lodge_It'),
    variables: given('newId', { isInput: false }),
  }),
  // Two flows that call each other, the one that is read first and the one that is read last.
  [flow('Round_One')]: flowOf('Round one', 'Go_On', {
    subflows: call('Go_On', 'Hand_In', 'Round_Two', [['stage', 'Lodged']], [['waiverId', 'waiverId']]),
    actionCalls: submit('Hand_In', '@waiverId'),
    variables: output('waiverId'),
  }),
  [flow('Round_Two')]: flowOf('Round two', 'Lodge_It', {
    recordCreates: { ...lodge({ assignRecordIdToReference: 'waiverId' }), connector: { targetReference: 'Go_On' } },
    subflows: call('Go_On', null, 'Round_One', [], [['waiverId', 'other']]),
    variables: [given('stage'), given('other', { isInput: false }), output('waiverId')],
  }),
  'classes/Waiver_Desk.cls-meta.xml': xml('ApexClass', { apiVersion: '64.0', status: 'Active' }),
  'classes/Waiver_Desk.cls': 'public class Waiver_Desk {}\n',
};

let made: MadeProject;
beforeAll(async () => {
  made = await madeProject(FILES);
}, 60_000);
afterAll(() => {
  made.close();
});

const flowNamed = (name: string): FlowFacts => {
  const found = made.facts.flows.get(`Flow:${name.toLowerCase()}` as ComponentKey);
  if (found === undefined) throw new Error(`${name} is not there.`);
  return found;
};
const stepOf = (name: string, called: string): unknown =>
  flowNamed(name).steps.find((one) => one.name === called)?.record;
/** What a flow knows of the record it submits, and which approval process that leads into. */
const submitted = (name: string): unknown => {
  const [one] = flowNamed(name).submits;
  if (one === undefined) throw new Error(`${name} submits nothing.`);
  const links = linksOfSubmit(one, [...made.facts.approvals.values()], made.facts.objects);
  return {
    object: one.object,
    before: Object.fromEntries(one.before),
    links: links.map(({ to, tier }) => [to.name, tier]),
  };
};
const leftOut = (name: string): string[] => flowNamed(name).notRead.map(({ what }) => what);
const OBJECT = 'CustomObject:waiver__c';

describe('a record that a subflow created', () => {
  it('is the one the caller submits, with what the caller had it set', () => {
    expect(submitted('Keeps_The_Id')).toEqual({
      object: OBJECT,
      before: { waiver_stage__c: ['Lodged'], waiver_kind__c: ['Goodwill'] },
      links: [['Waiver_Desk', 'confirmed']],
    });
    expect(stepOf('Keeps_The_Id', 'Hand_In')).toEqual({ name: 'newid', is: { created: 'go_on>lodge_it' } });
    expect(leftOut('Keeps_The_Id')).toEqual([]);
  });

  it('is known by the name of the step, through two subflows, and holds what the caller saved in it since', () => {
    const [change] = flowNamed('Names_The_Step').effects;
    expect(Object.fromEntries(change?.before ?? [])).toEqual({
      waiver_stage__c: ['Lodged'],
      waiver_kind__c: ['Goodwill'],
    });
    expect(stepOf('Names_The_Step', 'Close_It')).toEqual({ name: 'go_on', is: { created: 'go_on>pass_on>lodge_it' } });
    expect(submitted('Names_The_Step')).toMatchObject({ before: { waiver_stage__c: ['Withdrawn'] }, links: [] });
  });

  it('holds what another subflow saved in it, which it was handed to', () => {
    expect(submitted('Hands_It_On')).toMatchObject({
      object: OBJECT,
      before: { waiver_stage__c: ['Upheld'], waiver_kind__c: ['Goodwill'] },
      links: [],
    });
    expect(stepOf('Hands_It_On', 'Hand_In')).toEqual({ name: 'then_move', is: { created: 'go_on>lodge_it' } });
  });

  it('is followed out of a variable that an assignment put it into', () => {
    expect(submitted('Takes_The_Record')).toEqual({
      object: OBJECT,
      before: { waiver_stage__c: ['Under_Assessment'] },
      links: [],
    });
  });
});

it('knows of a record that a subflow found what the filters asked for', () => {
  const [change] = flowNamed('Takes_What_Is_Found').effects;
  expect(Object.fromEntries(change?.before ?? [])).toEqual({ waiver_stage__c: ['Lodged'] });
  expect(stepOf('Takes_What_Is_Found', 'Close_It')).toEqual({ name: 'go_on', is: { rows: 'go_on>look_it_up' } });
});

describe('a subflow that nobody can follow', () => {
  it('leaves the record open that it was handed, and is counted', () => {
    expect(submitted('Asks_A_Stranger')).toEqual({ object: OBJECT, before: {}, links: [['Waiver_Desk', 'probable']] });
    expect(leftOut('Asks_A_Stranger')).toEqual(['subflows.outputAssignments', 'subflows.inputAssignments']);
  });

  it('gives nothing back where it calls the caller again, whichever of the two is read first', () => {
    expect(submitted('Round_One')).toEqual({ object: null, before: {}, links: [] });
    expect(leftOut('Round_One')).toEqual(['subflows.outputAssignments', 'actionCalls.objectId']);
    expect(leftOut('Round_Two')).toEqual(['subflows.outputAssignments']);
  });
});
