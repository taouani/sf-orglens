/**
 * What is known of a record when something is asked of it: how many ways an effect can fall out, a value that is a copy
 * of another field, what an approval process has set so far, and what the files of an object say of its fields.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import type { ApprovalEffect } from '../src/facts/approvals.ts';
import { linksFrom } from '../src/facts/facts.ts';
import { linksOfSubmit } from '../src/facts/links.ts';
import {
  fieldUpdate,
  filter,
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
  type Made,
  type MadeProject,
} from './made.ts';

type Parts = Readonly<Record<string, Made>>;

const KINDS = ['Goodwill', 'Hardship', 'Courtesy', 'Settled'];
/** Three fields that a user chooses a value for, and what a flow does with them. The last one has `last` choices. */
const chooses = (last: number): string => {
  const kinds = [...KINDS, 'Withdrawn'];
  const offered = [KINDS.length, KINDS.length, last];
  return screenFlow('Choose three', 'Ask', {
    screens: step('Ask', 'Lodge_It', {
      fields: offered.map((count, index) => ({
        name: `Answer_${String(index)}`,
        choiceReferences: kinds.slice(0, count),
        dataType: 'String',
        fieldType: 'RadioButtons',
        isRequired: true,
      })),
    }),
    recordCreates: step('Lodge_It', null, {
      inputAssignments: ['Waiver_Kind__c', 'Waiver_Stage__c', 'Amount_Band__c'].map((field, index) =>
        setTo(field, `@Answer_${String(index)}`),
      ),
      object: 'Waiver__c',
    }),
    choices: kinds.map((name) => ({ name, choiceText: name, dataType: 'String', value: valueOf(name) })),
  });
};
/** A flow on a dispute that creates a waiver, whose kind is a copy of what another resource holds. */
const copies = (start: Parts, from: string, more: Parts = {}): string =>
  flowOn(
    'Dispute__c',
    { connector: to(more['recordLookups'] === undefined ? 'Lodge_It' : 'Find_It'), ...start },
    {
      recordCreates: step('Lodge_It', null, { inputAssignments: setTo('Waiver_Kind__c', from), object: 'Waiver__c' }),
      ...more,
    },
  );
const hears = (fields: Readonly<Record<string, string>>, object = 'Waiver__c'): string =>
  flowOn(object, { filterLogic: 'and', filters: Object.entries(fields).map(([field, value]) => filter(field, value)) });

const NOTE = 'Dispute_Note__c';
const updates = (...names: readonly string[]): Parts => ({
  action: names.map((name) => ({ name, type: 'FieldUpdate' })),
});
/** An approval process of a dispute, with what stands in its file beside the elements that every one has. */
const process = (order: number, more: Parts): string =>
  xml('ApprovalProcess', {
    active: true,
    allowedSubmitters: { type: 'owner' },
    label: `Process ${String(order)}`,
    processOrder: order,
    ...more,
  });
const answers = (name: string, more: Parts): Parts => ({
  assignedApprover: { approver: { name: 'Waiver_Desk', type: 'queue' } },
  label: name,
  name,
  ...more,
});
const enters = (field: string, value: string): Parts => ({
  entryCriteria: { criteriaItems: { field: `Dispute__c.${field}`, operation: 'equals', value } },
});
const onSteps = (name: string): string => `approvalProcesses/Dispute__c.${name}.approvalProcess-meta.xml`;

const recordType = (fullName: string, label: string): Record<string, string> => ({
  [`objects/Waiver__c/recordTypes/${fullName}.recordType-meta.xml`]: xml('RecordType', {
    fullName,
    active: true,
    label,
  }),
});
/** A text field with a default, as its file writes it. */
const startsAs = (defaultValue: string): Parts => ({ type: 'Text', length: 80, defaultValue });

const FILES = {
  ...objectFiles(
    'Waiver__c',
    {
      Waiver_Kind__c: picklist([...KINDS, 'Withdrawn']),
      Waiver_Stage__c: { ...picklist([...KINDS, 'Withdrawn']), trackHistory: true },
      Amount_Band__c: picklist([...KINDS, 'Withdrawn']),
      Text_Written__c: startsAs('"Goodwill"'),
      Text_In_Function__c: startsAs('TEXT("Goodwill")'),
      Text_By_Formula__c: startsAs('"Goodwill" & TEXT(TODAY())'),
      Is_By_Formula__c: { type: 'Checkbox', defaultValue: 'NOT(ISNEW())' },
      Is_Left_Out__c: { type: 'Checkbox' },
      Is_Computed__c: { type: 'Text', formula: 'Name' },
      Is_Of_No_Type__c: {},
      Waiver_Weight__c: { type: 'Number', precision: 5, scale: 1 },
    },
    { enableHistory: true },
  ),
  ...objectFiles(
    'Dispute__c',
    {
      Dispute_Status__c: { ...picklist(KINDS), trackHistory: true },
      [NOTE]: { type: 'Text', length: 80 },
    },
    { enableHistory: false },
  ),
  ...recordType('With_Lead', 'Billing desk'),
  ...recordType('With_Controller', 'Billing desk'),
  ...recordType('Hardship', 'Hardship'),

  [flow('Chooses_Of_Four')]: chooses(4),
  [flow('Chooses_Of_Five')]: chooses(5),
  [flow('Hears_Three')]: hears({ Waiver_Kind__c: 'Hardship', Waiver_Stage__c: 'Courtesy', Amount_Band__c: 'Settled' }),
  [flow('Hears_Goodwill')]: hears({ Waiver_Kind__c: 'Goodwill' }),
  [flow('Hears_Hardship')]: hears({ Waiver_Kind__c: 'Hardship' }),

  [flow('Copies_The_Record')]: copies(
    { filterLogic: 'and', filters: filter('Dispute_Status__c', 'Goodwill') },
    '@$Record.Dispute_Status__c',
  ),
  [flow('Copies_What_Was')]: copies(
    {
      filterFormula:
        'AND(ISPICKVAL({!$Record.Dispute_Status__c}, "Goodwill"), ISPICKVAL({!$Record__Prior.Dispute_Status__c}, "Hardship"))',
      recordTriggerType: 'Update',
    },
    '@$Record__Prior.Dispute_Status__c',
  ),
  [flow('Copies_A_Row')]: copies(
    { filterLogic: 'and', filters: filter('Dispute_Status__c', 'Goodwill') },
    '@Find_It.Dispute_Status__c',
    {
      recordLookups: step('Find_It', 'Lodge_It', {
        filterLogic: 'and',
        filters: filter(NOTE, 'Settled'),
        getFirstRecordOnly: true,
        object: 'Dispute__c',
        storeOutputAutomatically: true,
      }),
    },
  ),

  // The code names the field at another place than the one at which it is set, so nothing shows the value.
  'classes/WaiverMoves.cls': `public class WaiverMoves {
  @AuraEnabled public static void run(Waiver__c waiver) {
    String field = 'Waiver_Kind__c';
    waiver.put(field, 'Goodwill');
    update waiver;
  }
}`,
  'classes/WaiverMoves.cls-meta.xml': xml('ApexClass', { apiVersion: '62.0', status: 'Active' }),
  [flow('Hears_A_Change')]: flowOn('Waiver__c', { filterFormula: 'ISCHANGED({!$Record.Waiver_Kind__c})' }),

  // An update that writes the number the record has, in another form.
  [flow('Weighs_Again')]: flowOf('Weighs again', 'Weigh_It', {
    recordUpdates: step('Weigh_It', null, {
      filterLogic: 'and',
      filters: { field: 'Waiver_Weight__c', operator: 'EqualTo', value: { numberValue: '100' } },
      inputAssignments: { field: 'Waiver_Weight__c', value: { numberValue: '100.0' } },
      object: 'Waiver__c',
    }),
  }),
  [flow('Hears_A_Weight')]: flowOn('Waiver__c', { filterFormula: 'ISCHANGED({!$Record.Waiver_Weight__c})' }),
  [flow('Hears_Another_Record')]: flowOn('Waiver__c', {
    filterFormula: '{!$Record.Dispute__r.Dispute_Note__c} <> {!$Record__Prior.Dispute__r.Dispute_Note__c}',
  }),

  // The type of record, by the name in the flow and by the label in the rules.
  [flow('Lodges_With_Lead')]: flowOf('Lodges', 'Find_Type', {
    recordLookups: step('Find_Type', 'Lodge_It', {
      filterLogic: 'and',
      filters: [filter('SobjectType', 'Waiver__c'), filter('DeveloperName', 'With_Lead')],
      getFirstRecordOnly: true,
      object: 'RecordType',
      storeOutputAutomatically: true,
    }),
    recordCreates: step('Lodge_It', null, {
      inputAssignments: setTo('RecordTypeId', '@Find_Type.Id'),
      object: 'Waiver__c',
    }),
  }),
  'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
    rules: ['Billing desk', 'Hardship', 'With_Controller', 'Courtesy'].map((value) => ({
      fullName: `Rule_On_${value.replace(' ', '_')}`,
      active: true,
      criteriaItems: { field: 'Waiver__c.RecordTypeId', operation: 'equals', value },
      triggerType: 'onAllChanges',
    })),
  }),

  // Three processes in their order. A submit names none of them.
  [flow('Hand_In')]: flowOf('Hand in', 'Hand_It_In', {
    actionCalls: step('Hand_It_In', null, {
      actionName: 'submit',
      actionType: 'submit',
      inputParameters: input('objectId', '@recordId'),
    }),
    variables: given('recordId'),
  }),
  [onSteps('Round_One')]: process(1, {
    ...enters(NOTE, 'Goodwill'),
    initialSubmissionActions: updates('Note_Lodged'),
    approvalStep: [
      answers('Lead_Answers', {
        approvalActions: updates('Note_Upheld'),
        rejectionActions: updates('Note_Dismissed'),
      }),
      answers('Controller_Answers', {
        rejectBehavior: { type: 'BackToPrevious' },
        rejectionActions: updates('Note_Overruled'),
      }),
    ],
    finalRejectionActions: updates('Note_Withdrawn'),
    recallActions: updates('Note_Withdrawn'),
  }),
  [onSteps('Round_Two')]: process(2, {
    ...enters(NOTE, 'Hardship'),
    initialSubmissionActions: updates('Note_Lodged'),
    finalRejectionActions: updates('Note_Withdrawn'),
  }),
  [onSteps('Round_Three')]: process(3, {
    ...enters('Dispute_Status__c', 'Settled'),
    initialSubmissionActions: updates('Note_Lodged', 'Note_By_Formula'),
    finalRejectionActions: updates('Note_Withdrawn'),
  }),
  // A record that does not meet the condition of a step ends there: with a no at the first, with a yes at the second.
  [onSteps('Round_Four')]: process(4, {
    ...enters('Dispute_Status__c', 'Settled'),
    initialSubmissionActions: updates('Note_Lodged'),
    approvalStep: [
      answers('Lead_Answers', {
        ...enters(NOTE, 'Hardship'),
        ifCriteriaNotMet: 'RejectRecord',
        approvalActions: updates('Note_Upheld'),
        rejectionActions: updates('Note_Dismissed'),
      }),
      answers('Controller_Answers', {
        ...enters(NOTE, 'Goodwill'),
        ifCriteriaNotMet: 'ApproveRecord',
        approvalActions: updates('Note_Overruled'),
        rejectionActions: updates('Note_Dismissed'),
      }),
    ],
    finalApprovalActions: updates('Note_Withdrawn'),
    finalRejectionActions: updates('Note_Withdrawn'),
  }),
  'workflows/Dispute__c.workflow-meta.xml': xml('Workflow', {
    fieldUpdates: [
      ...['Lodged', 'Upheld', 'Dismissed', 'Overruled', 'Withdrawn'].map((value) =>
        fieldUpdate(`Note_${value}`, NOTE, value),
      ),
      { ...fieldUpdate('Note_By_Formula', NOTE, ''), operation: 'Formula', formula: 'TEXT(TODAY())' },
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

/** What the records that a flow creates set off: each listener with the tier of the link and what is open. */
const setsOff = (name: string): Record<string, string> =>
  Object.fromEntries(
    made.facts.effects
      .filter(({ from }) => from.startsWith(`Flow:${name.toLowerCase()}#`))
      .flatMap((one) => linksFrom(made.facts, one))
      .map(({ to: { component }, tier, open }) => [component.replace(/^.*[:.]/, ''), [tier, ...open].join(' | ')]),
  );
const fieldOf = (name: string) => made.facts.objects.field(`CustomField:${name.toLowerCase()}` as ComponentKey);

describe('the ways an effect can fall out', () => {
  it('are taken apart up to 64, and a field beyond that is not known', () => {
    expect(setsOff('Chooses_Of_Four')).toMatchObject({ hears_three: 'confirmed' });
    expect(setsOff('Chooses_Of_Five')).toMatchObject({
      hears_three: 'probable | Amount_Band__c EqualTo Settled',
      // A condition on one field asks for the ways of that field alone.
      hears_hardship: 'confirmed',
    });
  });
});

describe('a value that nobody read', () => {
  it('is another one than before, though not known', () => {
    const [moved] = made.facts.effects.filter(({ by }) => by === 'apex');
    if (moved === undefined) throw new Error('The class moves no waiver.');
    expect(moved.fields.map(({ path, values }) => [path, values])).toEqual([['Waiver_Kind__c', []]]);
    const links = linksFrom(made.facts, moved).map(({ to: { component }, open }) => [component, open]);
    expect(Object.fromEntries(links)).toMatchObject({
      'Flow:hears_a_change': [],
      'Flow:hears_goodwill': ['Waiver_Kind__c EqualTo Goodwill'],
    });
  });
});

describe('what an update changes', () => {
  it('is no field that it gives the value it has, and nothing that is known of another record', () => {
    const links = setsOff('Weighs_Again');
    expect(links).not.toHaveProperty('hears_a_weight');
    expect(links['hears_another_record']).toMatch(/^probable \| /);
  });
});

describe('a copy of another field', () => {
  it('holds what the conditions say of that field, as it is and as it was', () => {
    expect(setsOff('Copies_The_Record')).toMatchObject({ hears_goodwill: 'confirmed' });
    expect(setsOff('Copies_The_Record')).not.toHaveProperty('hears_hardship');
    expect(setsOff('Copies_What_Was')).toMatchObject({ hears_hardship: 'confirmed' });
    expect(setsOff('Copies_What_Was')).not.toHaveProperty('hears_goodwill');
  });

  it('is not known where it is the field of a row, whatever the record holds', () => {
    expect(setsOff('Copies_A_Row')).toMatchObject({
      hears_goodwill: 'probable | Waiver_Kind__c EqualTo Goodwill',
      hears_hardship: 'probable | Waiver_Kind__c EqualTo Hardship',
    });
  });
});

describe('an approval process', () => {
  it('is entered where those before it do not take the record, which each says once', () => {
    const [submit] = made.facts.flows.get('Flow:hand_in' as ComponentKey)?.submits ?? [];
    if (submit === undefined) throw new Error('The flow submits nothing.');
    const known = { ...submit, object: 'CustomObject:dispute__c' as ComponentKey };
    const settled = { ...known, before: new Map([['dispute_status__c', ['Settled']]]) };
    const links = linksOfSubmit(settled, [...made.facts.approvals.values()], made.facts.objects);
    const [one, two] = [`$Record.${NOTE} equals Goodwill`, `$Record.${NOTE} equals Hardship`];
    expect(links.map(({ to: { name }, tier, open }) => [name, tier, open])).toEqual([
      ['Round_One', 'probable', [one]],
      ['Round_Two', 'probable', [two, one]],
      ['Round_Three', 'probable', [one, two]],
    ]);
  });

  it('goes on after an answer that sends it back, so only a recall can find what that answer set', () => {
    /** What the note can hold when the process as a whole comes to an answer. */
    const heldAt = (on: ApprovalEffect['moment']['on'], of = 'round_one'): unknown =>
      made.facts.effects
        .filter((one): one is ApprovalEffect => 'moment' in one && one.from.endsWith(of))
        .filter(({ moment }) => moment.on === on && moment.step === null)
        .map(({ before }) => before.get('dispute_note__c'));
    expect(heldAt('reject')).toEqual([['Dismissed']]);
    expect(heldAt('recall')).toEqual([['Lodged', 'Upheld', 'Overruled']]);
    // Without a step, nothing was set but at the submit.
    expect(heldAt('reject', 'round_two')).toEqual([['Lodged']]);
    // A record that no step takes is rejected or approved with what it holds then.
    expect(heldAt('reject', 'round_four')).toEqual([['Lodged', 'Dismissed']]);
    expect(heldAt('approve', 'round_four')).toEqual([['Overruled', 'Upheld']]);
    // What a formula gives is not known, and takes the place of what was.
    expect(heldAt('reject', 'round_three')).toEqual([undefined]);
  });
});

describe('what the files of an object say of its fields', () => {
  it('keeps no history of a field where the object keeps none', () => {
    expect(fieldOf('Waiver__c.Waiver_Stage__c').tracked).toBe(true);
    expect(fieldOf('Dispute__c.Dispute_Status__c').tracked).toBe(false);
  });

  it('knows a default that is written out, and none that is a formula', () => {
    expect(fieldOf('Waiver__c.Text_Written__c').unset).toEqual(['Goodwill', null]);
    expect(fieldOf('Waiver__c.Text_In_Function__c').unset).toEqual(['Goodwill', null]);
    expect(fieldOf('Waiver__c.Is_Left_Out__c').unset).toEqual(['false']);
    expect(fieldOf('Waiver__c.Text_By_Formula__c').unset).toBeNull();
    expect(fieldOf('Waiver__c.Is_By_Formula__c').unset).toBeNull();
    // Nor of a field that Salesforce fills, or whose type its file leaves out.
    expect(fieldOf('Waiver__c.Is_Computed__c').unset).toBeNull();
    expect(fieldOf('Waiver__c.Is_Of_No_Type__c').unset).toBeNull();
  });

  it('leaves a name open that two record types have, and one that none has', () => {
    expect(setsOff('Lodges_With_Lead')).toMatchObject({
      rule_on_billing_desk: 'probable | $Record.RecordTypeId equals Billing desk',
      rule_on_courtesy: 'probable | $Record.RecordTypeId equals Courtesy',
    });
    expect(setsOff('Lodges_With_Lead')).not.toHaveProperty('rule_on_hardship');
    expect(setsOff('Lodges_With_Lead')).not.toHaveProperty('rule_on_with_controller');
  });
});
