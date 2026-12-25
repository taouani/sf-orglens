/**
 * Which effect sets off which listener, on a project made for the test: workflow rules, flows, an approval process and
 * Apex on one object, and a standard object with record types.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { linksFrom } from '../src/facts/facts.ts';
import { linkOfUser } from '../src/facts/links.ts';
import type { Effect } from '../src/facts/model.ts';
import { filter, flowOn, madeProject, objectFiles, picklist, to, xml, type Made, type MadeProject } from './made.ts';

const sets = (field: string, stringValue: string) => ({ field, value: { stringValue } });

/** A flow that nothing sets off, with one element that writes records. */
const writer = (group: string, name: string, says: Readonly<Record<string, Made>>): string =>
  xml('Flow', {
    label: name,
    processType: 'AutoLaunchedFlow',
    status: 'Active',
    start: { connector: to(name) },
    [group]: { name, label: name, object: 'Dispute__c', ...says },
    variables: { name: 'Typed_Status', dataType: 'String', isInput: true },
  });
/** A flow on a dispute that only listens. */
const listens = (start: Readonly<Record<string, Made>>): string => flowOn('Dispute__c', start);
/** A flow that sets a field before the record is stored. */
const setsBefore = (order: number | null, stage: string, value: string): string =>
  flowOn(
    'Dispute__c',
    {
      triggerType: 'RecordBeforeSave',
      filters: filter('Dispute_Status__c', stage),
      connector: to('Move_It'),
    },
    {
      ...(order === null ? {} : { triggerOrder: order }),
      assignments: {
        name: 'Move_It',
        label: 'Move it',
        assignmentItems: {
          assignToReference: '$Record.Dispute_Status__c',
          operator: 'Assign',
          value: { stringValue: value },
        },
      },
    },
  );

const update = (fullName: string, field: string, literalValue: string, more: Readonly<Record<string, Made>> = {}) => ({
  fullName,
  field,
  literalValue,
  name: fullName,
  notifyAssignee: false,
  operation: 'Literal',
  protected: false,
  ...more,
});
const rule = (
  fullName: string,
  criterion: readonly [field: string, value: string],
  action: string | null,
  triggerType: string,
) => ({
  fullName,
  ...(action === null ? {} : { actions: { name: action, type: 'FieldUpdate' } }),
  active: true,
  criteriaItems: { field: criterion[0], operation: 'equals', value: criterion[1] },
  triggerType,
});
const meta = (type: string, status = 'Active'): string => xml(type, { apiVersion: '65.0', status });

const FILES = {
  ...objectFiles('Dispute__c', {
    Dispute_Status__c: {
      ...picklist(['Lodged', 'Under_Assessment', 'Upheld', 'Withdrawn', 'Settled'], true),
      trackHistory: true,
    },
    Dispute_Kind__c: picklist(['Goodwill', 'Hardship']),
    Dispute_Weight__c: { type: 'Number', precision: 5, scale: 1 },
    Is_Goodwill__c: { type: 'Checkbox', defaultValue: 'false' },
  }),

  // What writes a dispute.
  'flows/Open_It.flow-meta.xml': writer('recordCreates', 'Open_It', {
    inputAssignments: [
      sets('Dispute_Status__c', 'Lodged'),
      { field: 'Dispute_Weight__c', value: { numberValue: 100 } },
    ],
  }),
  'flows/Open_Quietly.flow-meta.xml': writer('recordCreates', 'Open_Quietly', {}),
  'flows/Open_As_Typed.flow-meta.xml': writer('recordCreates', 'Open_As_Typed', {
    inputAssignments: { field: 'Dispute_Status__c', value: { elementReference: 'Typed_Status' } },
  }),
  'flows/Uphold_All.flow-meta.xml': writer('recordUpdates', 'Uphold_All', {
    filters: filter('Dispute_Status__c', 'Lodged'),
    inputAssignments: sets('Dispute_Status__c', 'Upheld'),
  }),
  'flows/Uphold_Again.flow-meta.xml': writer('recordUpdates', 'Uphold_Again', {
    filters: filter('Dispute_Status__c', 'Upheld'),
    inputAssignments: sets('Dispute_Status__c', 'Upheld'),
  }),
  'flows/In_Other_Letters.flow-meta.xml': writer('recordUpdates', 'In_Other_Letters', {
    inputAssignments: sets('Dispute_Status__c', 'upheld'),
  }),
  'flows/Remove_Disputes.flow-meta.xml': writer('recordDeletes', 'Remove_Disputes', {
    filters: filter('Dispute_Status__c', 'Withdrawn'),
  }),

  // What listens to a dispute.
  'flows/Dispute_Is_Lodged.flow-meta.xml': listens({
    filters: filter('Dispute_Status__c', 'Lodged'),
    recordTriggerType: 'Create',
  }),
  'flows/Dispute_Is_Upheld.flow-meta.xml': listens({
    filters: filter('Dispute_Status__c', 'Upheld'),
    doesRequireRecordChangedToMeetCriteria: true,
  }),
  'flows/Goodwill_Disputes.flow-meta.xml': listens({ filters: filter('Dispute_Kind__c', 'Goodwill') }),
  'flows/Goodwill_Is_Marked.flow-meta.xml': listens({
    filters: { field: 'Is_Goodwill__c', operator: 'EqualTo', value: { booleanValue: true } },
  }),
  'flows/Heavy_Disputes.flow-meta.xml': listens({
    filters: { field: 'Dispute_Weight__c', operator: 'EqualTo', value: { numberValue: '100.0' } },
  }),
  'flows/First_Look.flow-meta.xml': setsBefore(1, 'Settled', 'Withdrawn'),
  'flows/Later_Look.flow-meta.xml': setsBefore(2, 'Withdrawn', 'Settled'),
  'flows/Unordered_Look.flow-meta.xml': setsBefore(null, 'Under_Assessment', 'Withdrawn'),
  'flows/Other_Look.flow-meta.xml': setsBefore(null, 'Withdrawn', 'Under_Assessment'),

  'workflows/Dispute__c.workflow-meta.xml': xml('Workflow', {
    fieldUpdates: [
      update('Set_Upheld', 'Dispute_Status__c', 'Upheld'),
      update('Set_Upheld_And_Look', 'Dispute_Status__c', 'Upheld', { reevaluateOnChange: true }),
      update('Mark_Goodwill', 'Is_Goodwill__c', '1'),
    ],
    rules: [
      rule('Rule_On_Hardship', ['Dispute__c.Dispute_Kind__c', 'Hardship'], 'Set_Upheld', 'onCreateOrTriggeringUpdate'),
      rule('Rule_Looks_Again', ['Dispute__c.Dispute_Kind__c', 'Goodwill'], 'Set_Upheld_And_Look', 'onAllChanges'),
      rule('Rule_On_Upheld', ['Dispute__c.Dispute_Status__c', 'Upheld'], 'Mark_Goodwill', 'onAllChanges'),
    ],
  }),
  'approvalProcesses/Dispute__c.Dispute_Desk.approvalProcess-meta.xml': xml('ApprovalProcess', {
    active: true,
    allowedSubmitters: { type: 'owner' },
    approvalStep: [
      {
        approvalActions: { action: { name: 'Mark_Goodwill', type: 'FieldUpdate' } },
        assignedApprover: { approver: { name: 'Invoice_Desk', type: 'queue' } },
        entryCriteria: { formula: 'Dispute_Weight__c > 10' },
        ifCriteriaNotMet: 'GotoNextStep',
        label: 'Desk looks',
        name: 'Desk_Looks',
      },
      {
        assignedApprover: { approver: { name: 'someone@example.com', type: 'user' } },
        label: 'Desk decides',
        name: 'Desk_Decides',
        rejectBehavior: { type: 'RejectRequest' },
      },
    ],
    entryCriteria: { criteriaItems: { field: 'Dispute__c.Dispute_Status__c', operation: 'equals', value: 'Lodged' } },
    finalApprovalActions: { action: { name: 'Set_Upheld', type: 'FieldUpdate' } },
    label: 'Dispute Desk',
    processOrder: 1,
  }),

  'triggers/Dispute_Watcher.trigger': 'trigger Dispute_Watcher on Dispute__c (before delete, after insert) {}\n',
  'triggers/Dispute_Watcher.trigger-meta.xml': meta('ApexTrigger'),
  'triggers/Dispute_Sleeper.trigger': 'trigger Dispute_Sleeper on Dispute__c (after insert) {}\n',
  'triggers/Dispute_Sleeper.trigger-meta.xml': meta('ApexTrigger', 'Inactive'),
  'classes/DisputeSaver.cls': `public class DisputeSaver {
  public static void lodge(List<SObject> others) {
    Dispute__c dispute = new Dispute__c(Dispute_Status__c = 'Lodged');
    insert dispute;
    update others;
  }
}
`,
  'classes/DisputeSaver.cls-meta.xml': meta('ApexClass'),

  // A standard object: its values stand in a standard value set, and its record types take some of them.
  'standardValueSets/CaseStatus.standardValueSet-meta.xml': xml('StandardValueSet', {
    sorted: false,
    standardValue: [
      { fullName: 'New', default: true, label: 'New', closed: false },
      { fullName: 'In/Out', default: false, label: 'In or out', closed: false },
      { fullName: 'Closed', default: false, label: 'Closed', closed: true },
    ],
  }),
  'standardValueSets/Sorted_By_Hand.standardValueSet-meta.xml': xml('StandardValueSet', {
    sorted: false,
    standardValue: { fullName: 'One', default: true, label: 'One' },
  }),
  ...objectFiles('Case', { Status: { type: 'Picklist', trackHistory: true } }),
  'objects/Case/businessProcesses/Billing_Cases.businessProcess-meta.xml': xml('BusinessProcess', {
    fullName: 'Billing_Cases',
    isActive: true,
    values: [
      { fullName: 'New', default: true },
      { fullName: 'In%2FOut', default: false },
    ],
  }),
  ...Object.fromEntries(
    (
      [
        ['Billing_Dispute', 'Billing dispute'],
        ['Service_Dispute', 'Service dispute'],
      ] as const
    ).map(([fullName, label]) => [
      `objects/Case/recordTypes/${fullName}.recordType-meta.xml`,
      xml('RecordType', {
        fullName,
        active: true,
        ...(fullName === 'Billing_Dispute' ? { businessProcess: 'Billing_Cases' } : {}),
        label,
      }),
    ]),
  ),
  'flows/Open_Billing_Case.flow-meta.xml': xml('Flow', {
    label: 'Open a case',
    processType: 'AutoLaunchedFlow',
    status: 'Active',
    start: { connector: to('Kind_Of_Case') },
    recordLookups: {
      name: 'Kind_Of_Case',
      label: 'Kind of case',
      connector: to('Open_The_Case'),
      filterLogic: 'and',
      filters: [filter('SobjectType', 'Case'), filter('DeveloperName', 'Billing_Dispute')],
      getFirstRecordOnly: true,
      object: 'RecordType',
      storeOutputAutomatically: true,
    },
    recordCreates: {
      name: 'Open_The_Case',
      label: 'Open the case',
      object: 'Case',
      inputAssignments: { field: 'RecordTypeId', value: { elementReference: 'Kind_Of_Case.Id' } },
    },
  }),
  'workflows/Case.workflow-meta.xml': xml('Workflow', {
    fieldUpdates: update('Set_Closed', 'Status', 'Closed'),
    rules: [
      rule('Rule_Of_Billing', ['Case.RecordTypeId', 'Billing dispute'], 'Set_Closed', 'onCreateOnly'),
      rule('Rule_Of_Service', ['Case.RecordTypeId', 'Service dispute'], null, 'onCreateOnly'),
      rule('Rule_Of_Users', ['User.Department', 'Billing'], null, 'onCreateOnly'),
    ],
  }),
};

let made: MadeProject;
beforeAll(async () => {
  made = await madeProject(FILES);
}, 60_000);
afterAll(() => {
  made.close();
});

/** What the effects of a component set off: the name of each listener, the tier of the link, and what is open. */
function sets_off(from: string, on: 'dispute__c' | 'case' = 'dispute__c'): Record<string, string> {
  const effects = made.facts.effects.filter((one) => one.from.startsWith(from) && one.object === `CustomObject:${on}`);
  if (effects.length === 0) throw new Error(`${from} has no effect.`);
  return Object.fromEntries(
    effects.flatMap((one) =>
      linksFrom(made.facts, one).map((link) => [
        link.to.component.replace(/^.*[:.]/, ''),
        [link.tier, ...link.open].join(' | '),
      ]),
    ),
  );
}
const effectOf = (from: string): Effect => {
  const found = made.facts.effects.find((one) => one.from.startsWith(from));
  if (found === undefined) throw new Error(`${from} has no effect.`);
  return found;
};

describe('a record that a flow creates', () => {
  it('sets off what its values meet, and nothing they are known not to meet', () => {
    expect(sets_off('Flow:open_it#')).toEqual({
      dispute_is_lodged: 'confirmed',
      heavy_disputes: 'confirmed',
      dispute_watcher: 'probable | the code of the trigger',
    });
  });

  it('has its default where the flow leaves a field out, which is not certain', () => {
    expect(sets_off('Flow:open_quietly#')).toEqual({
      dispute_is_lodged: 'probable | Dispute_Status__c EqualTo Lodged',
      dispute_watcher: 'probable | the code of the trigger',
    });
  });

  it('is probable where nobody knows the value', () => {
    expect(sets_off('Flow:open_as_typed#')).toMatchObject({
      dispute_is_lodged: 'probable | Dispute_Status__c EqualTo Lodged',
      dispute_is_upheld: 'probable | Dispute_Status__c EqualTo Upheld',
      first_look: 'probable | Dispute_Status__c EqualTo Settled',
      rule_on_upheld: 'probable | $Record.Dispute_Status__c equals Upheld',
    });
  });

  it('can be submitted by a user where it can meet the entry criteria', () => {
    const [desk] = made.facts.approvals.values();
    if (desk === undefined) throw new Error('There is no approval process.');
    const link = (from: string): string | undefined => linkOfUser(effectOf(from), desk, made.facts.objects)?.tier;
    expect([link('Flow:open_it#'), link('Flow:open_quietly#'), link('Flow:uphold_all#')]).toEqual([
      'probable',
      'probable',
      undefined,
    ]);
  });
});

describe('a record that a flow changes or removes', () => {
  it('sets off a flow that waits for the change, once', () => {
    expect(sets_off('Flow:uphold_all#')).toMatchObject({
      dispute_is_upheld: 'confirmed',
      rule_on_upheld: 'confirmed',
    });
    // The record had the value before, so it does not come to it.
    expect(sets_off('Flow:uphold_again#')).toMatchObject({ rule_on_upheld: 'confirmed' });
    expect(sets_off('Flow:uphold_again#')).not.toHaveProperty('dispute_is_upheld');
  });

  it('says nothing of the fields it does not set', () => {
    expect(sets_off('Flow:uphold_all#')).toMatchObject({
      goodwill_disputes: 'probable | Dispute_Kind__c EqualTo Goodwill',
    });
    // It hears a record that is created, and only that.
    expect(sets_off('Flow:uphold_all#')).not.toHaveProperty('dispute_is_lodged');
  });

  it('leaves open whether two texts in other letters are the same', () => {
    expect(sets_off('Flow:in_other_letters#')).toMatchObject({
      dispute_is_upheld: 'probable | Dispute_Status__c EqualTo Upheld',
    });
  });

  it('sets off only what hears that it is deleted', () => {
    expect(sets_off('Flow:remove_disputes#')).toEqual({ dispute_watcher: 'probable | the code of the trigger' });
  });
});

describe('a field that is set while the record is saved', () => {
  it('reaches the flows that run after it, by their order', () => {
    expect(sets_off('Flow:first_look#')).toEqual({ later_look: 'confirmed', other_look: 'confirmed' });
    // The flow before it has run by then, and so has one whose condition asks for what it sets.
    expect(sets_off('Flow:later_look#')).toEqual({});
    expect(sets_off('Flow:unordered_look#')).toEqual({ other_look: 'probable | the order in the save' });
  });

  it('reaches flows after a field update, and rules only where the update asks for it', () => {
    expect(sets_off('WorkflowRule:dispute__c.rule_on_hardship')).toEqual({ dispute_is_upheld: 'confirmed' });
    expect(sets_off('WorkflowRule:dispute__c.rule_looks_again')).toEqual({
      dispute_is_upheld: 'confirmed',
      rule_on_upheld: 'confirmed',
    });
  });

  it('knows a checkbox in each of its forms', () => {
    expect(sets_off('WorkflowRule:dispute__c.rule_on_upheld')).toEqual({ goodwill_is_marked: 'confirmed' });
  });
});

describe('an approval process', () => {
  const effects = (): readonly Effect[] => made.facts.effects.filter(({ by }) => by === 'approval-process');

  it('knows what the record holds at each answer', () => {
    expect(effects().map(({ later, before }) => [later, Object.fromEntries(before)])).toEqual([
      [true, { dispute_status__c: ['Lodged'] }],
      // The step with the checkbox can be passed over, so its field is not known.
      [true, { dispute_status__c: ['Lodged'] }],
    ]);
  });

  it('sets off flows and triggers with its answer, and no workflow rule', () => {
    const last = effects().at(-1);
    const links = last === undefined ? [] : linksFrom(made.facts, last);
    // The values meet the flow as written, and no org confirmed that it runs after an answer: probable at most.
    expect(links.find(({ to }) => to.component === 'Flow:dispute_is_upheld')?.open).toEqual([
      'the order after an answer in an approval process',
    ]);
    expect(links.map(({ to: listener, tier }) => [listener.component, tier])).toEqual([
      ['Flow:dispute_is_upheld', 'probable'],
      ['Flow:goodwill_disputes', 'probable'],
      ['Flow:goodwill_is_marked', 'probable'],
      ['Flow:heavy_disputes', 'probable'],
    ]);
  });

  it('names a queue, and no person', () => {
    const [desk] = made.facts.approvals.values();
    expect(desk?.steps.map(({ approvers, otherwise }) => [approvers, otherwise])).toEqual([
      [[{ type: 'queue', name: 'Invoice_Desk' }], 'GotoNextStep'],
      [[{ type: 'user', name: null }], null],
    ]);
  });
});

describe('Apex', () => {
  it('is probable at most', () => {
    const links = sets_off('ApexClass:disputesaver');
    expect(Object.values(links).every((one) => one.startsWith('probable'))).toBe(true);
    // The status it writes is read in its code, so nothing of the condition is open. Its own conditions are not read.
    expect(links).toMatchObject({ dispute_is_lodged: 'probable' });
  });

  it('writes a record of an object that nobody knows, which sets off nothing and is counted', () => {
    const others = made.facts.effects.filter(({ object }) => object === null);
    expect(others.map(({ by, events }) => [by, events])).toEqual([['apex', ['update']]]);
    expect(others.flatMap((one) => linksFrom(made.facts, one))).toEqual([]);
    expect(made.facts.unknowns).toContainEqual(
      expect.objectContaining({ kind: 'element-not-read', what: 'analysis:PATH_NOT_FOLLOWED' }),
    );
  });

  it('leaves out a trigger that is turned off', () => {
    expect(made.facts.apex.triggers.map(({ name, active }) => [name, active])).toEqual([
      ['Dispute_Sleeper', false],
      ['Dispute_Watcher', true],
    ]);
    expect(made.facts.listeners.some(({ component }) => component === 'ApexTrigger:dispute_sleeper')).toBe(false);
  });
});

describe('a standard object with record types', () => {
  it('knows a record type by its name and by its label', () => {
    expect(sets_off('Flow:open_billing_case#', 'case')).toEqual({
      rule_of_billing: 'confirmed',
      rule_of_users: 'probable | User.Department equals Billing',
    });
  });

  it('has the values of its standard value set, and those of each record type', () => {
    const { objects } = made.facts;
    const status = objects.field('CustomField:case.status' as ComponentKey);
    expect(status).toMatchObject({ name: 'Status', kind: 'picklist', tracked: true });
    expect(status.values?.map(({ name, closed }) => [name, closed])).toEqual([
      ['New', false],
      ['In/Out', false],
      ['Closed', true],
    ]);
    const types = objects.typesOf('CustomObject:case' as ComponentKey);
    expect(types.map(({ name, label, values }) => [name, label, ...values.values()])).toEqual([
      ['Billing_Dispute', 'Billing dispute', ['New', 'In/Out']],
      ['Service_Dispute', 'Service dispute'],
    ]);
  });

  it('counts a standard value set that is of no field known here', () => {
    expect(made.facts.unknowns).toContainEqual(
      expect.objectContaining({
        what: 'StandardValueSet',
        place: expect.objectContaining({ component: 'StandardValueSet:sorted_by_hand' }) as unknown,
      }),
    );
  });
});

describe('the state fields', () => {
  it('are the picklists with two signs', () => {
    const states = [...made.facts.stateFields.values()];
    expect(states.map(({ field, written, paths, tracked }) => [field.key, written, paths, tracked])).toEqual([
      [
        'CustomField:dispute__c.dispute_status__c',
        // One flow writes "Upheld" in other letters, which is the same value to the count.
        ['Withdrawn', 'Upheld', 'Settled', 'Lodged', 'Under_Assessment'],
        [],
        true,
      ],
    ]);
  });
});
