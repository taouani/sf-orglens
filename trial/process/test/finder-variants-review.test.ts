/**
 * What the review of the variants found, each finding on a small project of the form it describes: what is listed as a
 * kind of case and is none, and the true kinds that this hid.
 */
import { describe, expect, it } from 'vitest';
import { findFromFlows } from '../src/finder/flows.ts';
import type { ListedProcess } from '../src/report.ts';
import {
  PATH,
  WAIVER,
  decide,
  filter,
  flow,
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
import { FIELDS, LODGE, UPDATES, answers, approvals, asked, choicesOf, creates, metadata, process } from './ways.ts';

type Parts = Readonly<Record<string, Made>>;
type Files = Readonly<Record<string, string>>;

const KINDS = ['Goodwill', 'Hardship', 'Courtesy'];
const ofKinds = (...kinds: readonly string[]): unknown[] => kinds.map((one) => ({ Waiver_Kind__c: one }));
const TYPES = ['By_Letter', 'By_Telephone', 'By_Word_Of_Mouth'];
const recordTypes = (...names: readonly string[]): Files =>
  Object.fromEntries(
    names.map((one) => [
      `objects/Waiver__c/recordTypes/${one}.recordType-meta.xml`,
      xml('RecordType', { fullName: one, active: true, label: one.replaceAll('_', ' ') }),
    ]),
  );
/** Several groups of files as one. */
const together = (groups: readonly Files[]): Files => Object.fromEntries(groups.flatMap((one) => Object.entries(one)));
const ofTypes = TYPES.map((one) => ({ 'RecordType.DeveloperName': one }));

const selected = ({ variants }: ListedProcess): unknown[] => variants.map(({ selects }) => selects);
/** The process that starts with the flow `Ask_For_A_Waiver`, on the waiver with its fields. */
const askedFor = async (files: Files): Promise<ListedProcess> =>
  startingAt(await madeReport({ ...WAIVER, ...FIELDS, ...files }), 'Ask_For_A_Waiver');

const tells = (name: string, next: string | null = null): Parts =>
  step(name, next, { actionName: 'emailSimple', actionType: 'emailSimple' });
/** A task about nothing in particular. */
const leavesATask = (name: string, next: string | null = null): Parts =>
  step(name, next, { object: 'Task', inputAssignments: [setTo('Subject', name)] });
/** A screen flow that creates a waiver with these fields, and does nothing else. `kind` is what it is handed. */
const lodges = (...fields: readonly Parts[]): Files => ({
  [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
    variables: given('kind'),
    screens: step('Say_More', 'Create_It'),
    recordCreates: creates('Create_It', fields),
  }),
});
const lodgesAKind = lodges(setTo('Waiver_Kind__c', '@kind'));
/** A flow on a waiver that tells somebody, or does what `parts` say. */
const onWaiver = (start: Parts, parts: Parts = { actionCalls: tells('Tell_Them') }, first = 'Tell_Them'): string =>
  flowOn('Waiver__c', { ...start, connector: to(first) }, parts);
const where = (field: string, value: string): Parts => ({ filterLogic: 'and', filters: filter(field, value) });
/** A step that sets fields of the record that set the flow off. */
const sets = (name: string, next: string | null, ...fields: readonly Parts[]): Parts =>
  step(name, next, { inputReference: '$Record', inputAssignments: fields });

describe('a state of the record', () => {
  const VALUES = ['Lodged', 'Upheld', 'Turned_Down', 'Withdrawn'];
  const NAMES = ['Waiver_Is_Upheld', 'Waiver_Is_Dismissed', 'Waiver_Is_Withdrawn'];
  /** A flow for each value but the first that leaves a task behind when a waiver gets it. */
  const reactTo = (field: string, start: Parts = {}): Files =>
    Object.fromEntries(
      NAMES.map((name, at) => [
        flow(name),
        onWaiver(
          { ...start, ...where(field, VALUES[at + 1] ?? '') },
          { recordCreates: leavesATask('Leave_A_Task') },
          'Leave_A_Task',
        ),
      ]),
    );
  const withField = (name: string, more: Parts = {}): Files => ({
    ...objectFiles('Waiver__c', { [name]: { ...picklist(VALUES), ...more } }, { enableHistory: true }),
    ...recordTypes(...TYPES),
  });

  it('that people change is no variant, where flows react to its values', async () => {
    // Its history and the tests make it a state field, whatever it is called. The user chooses it on the screen.
    const progress = 'Waiver_Progress__c';
    const tracked = { ...withField(progress, { trackHistory: true }), ...reactTo(progress) };
    expect(selected(await askedFor({ ...tracked, ...lodges(setTo(progress, '@kind')) }))).toEqual(ofTypes);
    // Without the screen the flows are one process of the state, and its values are where it goes and not which way.
    expect(selected(startingAt(await madeReport({ ...WAIVER, ...tracked }), 'Waiver_Is_Upheld'))).toEqual(ofTypes);
    // One sign makes none. Its name says that it is one all the same, and so do flows that wait for its values.
    const status = 'Waiver_Status__c';
    const named = { ...withField(status), ...reactTo(status), ...lodges(setTo(status, '@kind')) };
    expect(selected(await askedFor(named))).toEqual(ofTypes);
    const awaited = { recordTriggerType: 'Update', doesRequireRecordChangedToMeetCriteria: true };
    const waited = await madeReport({ ...WAIVER, ...withField(progress), ...reactTo(progress, awaited) });
    expect(selected(startingAt(waited, 'Waiver_Is_Upheld'))).toEqual(ofTypes);
    // The same flows on a new waiver ask which kind it is.
    const kinds = Object.fromEntries(
      KINDS.map((one, at) => [
        flow(NAMES[at] ?? ''),
        onWaiver({ recordTriggerType: 'Create', ...where('Waiver_Kind__c', one) }),
      ]),
    );
    expect(selected(await askedFor({ ...lodgesAKind, ...recordTypes(...TYPES), ...kinds }))).toEqual(
      ofKinds('Hardship', 'Goodwill', 'Courtesy'),
    );
  });

  it('that people change is no variant, where workflow rules react to its values', async () => {
    const rules = {
      'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
        rules: ['Upheld', 'Turned_Down'].map((value) => ({
          fullName: `Waiver_Is_${value}`,
          actions: { name: 'Call_Them', type: 'Task' },
          active: true,
          criteriaItems: { field: 'Waiver__c.Waiver_Status__c', operation: 'equals', value },
          triggerType: 'onCreateOrTriggeringUpdate',
        })),
        tasks: { fullName: 'Call_Them', assignedToType: 'owner', dueDateOffset: 1, priority: 'Normal', status: 'Open' },
      }),
    };
    const lodged = lodges(setTo('Waiver_Status__c', '@kind'));
    expect(selected(await askedFor({ ...withField('Waiver_Status__c'), ...lodged, ...rules }))).toEqual(ofTypes);
  });

  it('is moved by a flow that runs for new and for changed records, and a field that is only filled in is not', async () => {
    /** A flow before the save that sets a field to one of two values, and one after it that asks for them. */
    const project = (field: string, rule: Parts): Files => ({
      ...recordTypes(...TYPES),
      ...objectFiles('Waiver__c', { Waiver_Progress__c: { ...picklist(VALUES), trackHistory: true } }),
      ...lodges(),
      [flow('Waiver_Is_Sorted')]: flowOn(
        'Waiver__c',
        { triggerType: 'RecordBeforeSave', connector: to('Sort_It') },
        {
          decisions: { ...decide('Sort_It', [], null), rules: rule },
          assignments: step('Set_It', null, {
            assignmentItems: {
              assignToReference: `$Record.${field}`,
              operator: 'Assign',
              value: valueOf(rule['set'] as string),
            },
          }),
        },
      ),
      [flow('Waiver_Has_Arrived')]: onWaiver(
        { recordTriggerType: 'Create' },
        {
          decisions: decide('Which_One', [[`$Record.${field}`, rule['asks'] as string, 'Tell_One']], 'Tell_Other'),
          actionCalls: [tells('Tell_One'), tells('Tell_Other')],
        },
        'Which_One',
      ),
    });
    const is = (left: string, operator: string, right: Parts): Parts => ({
      name: 'It_Is',
      label: 'It is',
      conditionLogic: 'and',
      conditions: { leftValueReference: `$Record.${left}`, operator, rightValue: right },
      connector: to('Set_It'),
    });
    const large = is('Waiver_Amount__c', 'GreaterThan', { numberValue: 1000 });
    const moved = { ...large, set: 'Upheld', asks: 'Upheld' };
    expect(selected(await askedFor(project('Waiver_Progress__c', moved)))).toEqual(ofTypes);
    // A kind that is changed for what the amount says is no kind that the waiver keeps.
    const changed = { ...large, set: 'Hardship', asks: 'Hardship' };
    expect(selected(await askedFor(project('Waiver_Kind__c', changed)))).toEqual(ofTypes);
    // A kind that gets a value only where it has none is the kind of the waiver.
    const filled = { ...is('Waiver_Kind__c', 'IsNull', { booleanValue: true }), set: 'Goodwill', asks: 'Hardship' };
    expect(selected(await askedFor(project('Waiver_Kind__c', filled)))).toEqual(ofKinds('Hardship', 'Goodwill'));
  });

  it('of another record is no variant either', async () => {
    const site = (field: string): Files => ({
      ...recordTypes(),
      ...objectFiles('Waiver__c', {
        Waiver_Site__c: { type: 'Lookup', referenceTo: 'Waiver_Site__c', relationshipName: 'Waivers' },
      }),
      ...objectFiles('Waiver_Site__c', { [field]: picklist(['Main', 'Branch']) }),
      ...lodges(),
      [flow('Waiver_Has_Arrived')]: onWaiver(
        { recordTriggerType: 'Create' },
        {
          decisions: decide('Which_One', [[`$Record.Waiver_Site__r.${field}`, 'Main', 'Tell_One']], 'Tell_Other'),
          actionCalls: [tells('Tell_One'), tells('Tell_Other')],
        },
        'Which_One',
      ),
    });
    expect((await askedFor(site('Site_Kind__c'))).variants).toHaveLength(2);
    expect((await askedFor(site('Site_Status__c'))).variants).toEqual([]);
  });
});

describe('the steps of an approval process', () => {
  const lodged = async (files: Files): Promise<ListedProcess> =>
    startingAt(await madeReport({ ...WAIVER, ...FIELDS, ...LODGE, ...UPDATES, ...files }), 'Lodge_The_Waiver');
  const paths = ({ variants }: ListedProcess): (readonly string[])[] => variants.map(({ path }) => path);
  /** Fields that a user ticks, each for a step of its own. */
  const ticks = (count: number): string[] =>
    Array.from({ length: count }, (_, at) => `Waiver_Check_${String(at + 1)}__c`);
  const tickFields = (count: number): Files =>
    objectFiles(
      'Waiver__c',
      Object.fromEntries(ticks(count).map((one) => [one, { type: 'Checkbox', defaultValue: false }])),
    );

  it('are no variants where they make a product of choices', async () => {
    const withTicks = (count: number): Files => ({
      ...tickFields(count),
      [approvals('Waiver_Desk')]: process(
        1,
        ticks(count).map((one, at) => ({
          ...answers('Waiver_Desk', [one, 'equals', 'True']),
          name: `Step_${String(at)}`,
        })),
      ),
    });
    expect((await lodged(withTicks(3))).variants).toHaveLength(8);
    expect((await lodged(withTicks(5))).variants).toEqual([]);
  });

  it('are none where the criteria name more values than are tried', async () => {
    // One step for whoever ticked all of them: two ways, and too many records to try.
    const withTicks = (count: number): Files => ({
      ...tickFields(count),
      [approvals('Waiver_Desk')]: process(1, [
        answers('Billing_Lead', null),
        {
          ...answers('Billing_Controller', null),
          entryCriteria: {
            criteriaItems: ticks(count).map((one) => ({
              field: `Waiver__c.${one}`,
              operation: 'equals',
              value: 'True',
            })),
          },
          ifCriteriaNotMet: 'GotoNextStep',
        },
      ]),
    });
    expect((await lodged(withTicks(8))).variants).toHaveLength(2);
    expect((await lodged(withTicks(9))).variants).toEqual([]);
  });

  it('make no way of their own where their criteria cannot be decided, however many there are', async () => {
    const byFormula = (queue: string, at: number): Parts => ({
      ...answers(queue, null),
      name: `Step_${String(at)}`,
      entryCriteria: { formula: 'WEEKDAY(TODAY()) = 2' },
      ifCriteriaNotMet: 'GotoNextStep',
    });
    const many = Array.from({ length: 25 }, (_, at) => byFormula('Billing_Clerk', at));
    const found = await lodged({
      [approvals('Waiver_Desk')]: process(1, [
        ...many,
        answers('Billing_Controller', ['Waiver_Kind__c', 'equals', 'Hardship']),
      ]),
    });
    expect(found.variants.map(({ selects, path }) => [selects, path.length])).toEqual([
      [{ Waiver_Kind__c: 'Hardship' }, 26],
      [{}, 25],
    ]);
  }, 20_000);

  it('are told apart by a field that has a value and one that has none', async () => {
    const found = await lodged({
      ...objectFiles('Waiver__c', { Second_Approver__c: { type: 'Text', length: 40 } }),
      [approvals('Waiver_Desk')]: process(1, [
        answers('Billing_Lead', null),
        answers('Billing_Controller', ['Second_Approver__c', 'notEqual', '']),
      ]),
    });
    expect(paths(found)).toEqual([['Billing_Lead', 'Billing_Controller'], ['Billing_Lead']]);
  });

  it('end where a step approves or rejects what it is not for', async () => {
    const withWord = (otherwise: string): Files => ({
      [approvals('Waiver_Desk')]: process(1, [
        answers('Billing_Lead', ['Waiver_Kind__c', 'equals', 'Hardship'], otherwise),
        answers('Billing_Controller', null),
      ]),
    });
    const whole = ['Billing_Lead', 'Billing_Controller'];
    expect(paths(await lodged(withWord('ApproveRecord')))).toEqual([whole, []]);
    expect(paths(await lodged(withWord('RejectRecord')))).toEqual([whole, []]);
    expect(paths(await lodged(withWord('GotoNextStep')))).toEqual([whole, ['Billing_Controller']]);
  });

  it('are those of the first process whose criteria a record meets, by their order and not by their names', async () => {
    const withOrder = (first: number, second: number): Files => ({
      [approvals('Waiver_Desk_First')]: process(first, [answers('Billing_Lead', null)]),
      [approvals('Waiver_Desk_Last')]: process(
        second,
        [answers('Billing_Controller', null)],
        ['Waiver_Kind__c', 'equals', 'Hardship'],
      ),
    });
    expect(paths(await lodged(withOrder(2, 1)))).toEqual([['Billing_Controller'], ['Billing_Lead']]);
    // A process that takes every waiver leaves none for the one behind it.
    expect(paths(await lodged(withOrder(1, 2)))).toEqual([]);
  });

  it('do not ask for the state, which only says when a record is submitted', async () => {
    const found = await lodged({
      ...PATH,
      // The user says how far the waiver has come, so it can hold any value where it is submitted.
      [flow('Lodge_The_Waiver')]: screenFlow('Lodge the waiver', 'Say_More', {
        choices: choicesOf(['Lodged', 'Under_Assessment']),
        screens: step('Say_More', 'Create_It', { fields: asked('How_Far', ['Lodged', 'Under_Assessment']) }),
        recordCreates: creates('Create_It', [setTo('Waiver_Stage__c', '@How_Far')]),
      }),
      [approvals('Waiver_Desk')]: process(1, [
        answers('Billing_Lead', null),
        answers('Billing_Controller', ['Waiver_Stage__c', 'equals', 'Under_Assessment']),
      ]),
    });
    expect(found.variants).toEqual([]);
  });
});

/** A screen flow in which a user chooses, and that goes one way for each choice. */
const chooses = (
  choices: readonly string[],
  ways: readonly (readonly [string, string, string])[],
  otherwise: string | null,
  parts: Parts,
  screens: readonly Parts[] = [],
): Files => ({
  [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'What_To_Do', {
    choices: choicesOf(choices),
    screens: [step('What_To_Do', 'Which_Way', { fields: asked('Way_Asked', choices) }), ...screens],
    decisions: decide('Which_Way', ways, otherwise),
    ...parts,
  }),
});

describe('the source of the variants', () => {
  const keeps = setTo('Waiver_Kind__c', '@Way_Asked');
  const submits = step('Hand_It_In', null, { actionName: 'submit', actionType: 'submit', inputParameters: [] });
  const SUBMITTED = {
    [flow('Waiver_Has_Arrived')]: onWaiver({ recordTriggerType: 'Create' }, { actionCalls: submits }, 'Hand_It_In'),
  };
  const byAmount = process(1, [
    answers('Billing_Lead', null),
    answers('Billing_Controller', ['Waiver_Amount__c', 'greaterThan', '1000']),
  ]);
  /** What a user chooses is kept in the waiver, and each kind does something else before it. */
  const threeKinds = chooses(
    KINDS,
    [
      ['Way_Asked', 'Goodwill', 'Leave_A_Task'],
      ['Way_Asked', 'Hardship', 'Tell_The_Desk'],
    ],
    'Create_It',
    {
      actionCalls: tells('Tell_The_Desk', 'Create_It'),
      recordCreates: [leavesATask('Leave_A_Task', 'Create_It'), creates('Create_It', [keeps])],
    },
  );

  it('is a decision that names the kinds, and not the steps of an approval that go by an amount', async () => {
    const found = await askedFor({ ...threeKinds, ...SUBMITTED, ...UPDATES, [approvals('Waiver_Desk')]: byAmount });
    expect(selected(found)).toEqual(ofKinds(...KINDS));
    // Steps that name one kind say less than a decision that names three.
    const one = process(1, [
      answers('Billing_Lead', null),
      answers('Billing_Controller', ['Waiver_Kind__c', 'equals', 'Courtesy']),
    ]);
    const less = await askedFor({ ...threeKinds, ...SUBMITTED, ...UPDATES, [approvals('Waiver_Desk')]: one });
    expect(selected(less)).toEqual(ofKinds(...KINDS));
  });

  it('is the steps where they name as many kinds as a decision, since they say who works on each', async () => {
    const found = await askedFor({
      ...threeKinds,
      ...SUBMITTED,
      ...UPDATES,
      [approvals('Waiver_Desk')]: process(1, [
        answers('Billing_Clerk', ['Waiver_Kind__c', 'equals', 'Goodwill']),
        answers('Billing_Lead', ['Waiver_Kind__c', 'equals', 'Hardship']),
        answers('Billing_Controller', ['Waiver_Kind__c', 'equals', 'Courtesy']),
      ]),
    });
    expect(found.variants.map(({ path }) => path)).toEqual([
      ['Billing_Clerk'],
      ['Billing_Lead'],
      ['Billing_Controller'],
    ]);
  });

  it('is the record types where the steps or a decision only go by an amount', async () => {
    const steps = { ...lodges(), ...recordTypes(...TYPES), ...SUBMITTED, ...UPDATES };
    expect(selected(await askedFor({ ...steps, [approvals('Waiver_Desk')]: byAmount }))).toEqual(ofTypes);
    // Without them the steps are what there is.
    const alone = await askedFor({ ...lodges(), ...SUBMITTED, ...UPDATES, [approvals('Waiver_Desk')]: byAmount });
    expect(alone.variants.map(({ path }) => path)).toEqual([['Billing_Lead'], ['Billing_Lead', 'Billing_Controller']]);
  });

  it('is a later decision that names the kinds, and not a first one that asks for a tick', async () => {
    const tick = { type: 'Checkbox', defaultValue: false };
    const both = (second: string, asks: string): Files => ({
      ...objectFiles('Waiver__c', { Waiver_Check_1__c: tick, Waiver_Check_2__c: tick }),
      ...lodgesAKind,
      [flow('Waiver_Has_Arrived')]: onWaiver(
        { recordTriggerType: 'Create' },
        {
          decisions: [
            decide('Is_Ticked', [['$Record.Waiver_Check_1__c', 'true', 'Tell_One']], 'Leave_A_Task'),
            decide('Which_Kind', [[`$Record.${second}`, asks, 'Tell_Two']], 'Tell_Three'),
          ],
          actionCalls: [tells('Tell_One', 'Which_Kind'), tells('Tell_Two'), tells('Tell_Three')],
          recordCreates: leavesATask('Leave_A_Task', 'Which_Kind'),
        },
        'Is_Ticked',
      ),
    });
    expect((await askedFor(both('Waiver_Kind__c', 'Goodwill'))).variants.map(({ from }) => from)).toEqual([
      'branches of Which_Kind',
      'branches of Which_Kind',
    ]);
    // Where the later one names no kind either, the first one counts.
    expect((await askedFor(both('Waiver_Check_2__c', 'true'))).variants.map(({ from }) => from)).toEqual([
      'branches of Is_Ticked',
      'branches of Is_Ticked',
    ]);
  });

  it('is automation that asks for the kinds, and not the record types', async () => {
    const onKind = (kind: string): string =>
      onWaiver({ recordTriggerType: 'Create', ...where('Waiver_Kind__c', kind) });
    const found = await askedFor({
      ...lodgesAKind,
      ...recordTypes(...TYPES),
      [flow('Waiver_Has_Arrived')]: onKind('Goodwill'),
      [flow('Waiver_Moves_On')]: onKind('Hardship'),
    });
    expect(selected(found)).toEqual(ofKinds('Goodwill', 'Hardship'));
  });
});

describe('a question about the course of the work', () => {
  const nothing = async (files: Files): Promise<void> => {
    expect((await askedFor(files)).variants).toEqual([]);
  };
  const create = creates('Create_It', [setTo('Waiver_Stage__c', 'Lodged')]);

  it('that leads back to itself is no variant', async () => {
    const line = { type: 'Lookup', referenceTo: 'Waiver__c', relationshipName: 'Lines' };
    await nothing({
      ...objectFiles('Waiver_Line__c', { Waiver__c: line }),
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Create_It', {
        choices: choicesOf(['One_Line', 'Whole_Waiver']),
        screens: step('What_To_Do', 'Which_Way', { fields: asked('Way_Asked', ['One_Line', 'Whole_Waiver']) }),
        decisions: decide('Which_Way', [['Way_Asked', 'One_Line', 'Add_A_Line']], 'Close_It'),
        recordCreates: [
          { ...create, connector: to('What_To_Do') },
          step('Add_A_Line', 'What_To_Do', {
            object: 'Waiver_Line__c',
            inputAssignments: setTo('Waiver__c', '@Create_It'),
          }),
          creates('Close_It', [], 'Waiver_Ledger__c'),
        ],
      }),
      ...objectFiles('Waiver_Ledger__c', { Waiver_Mail__c: { type: 'Text', length: 80 } }),
    });
  });

  it('such as now or later, or new or existing, is no variant and hides none', async () => {
    const two = (one: string, other: string, more: Files = {}): Files => ({
      ...chooses([one, other], [['Way_Asked', one, 'Create_One']], 'Create_Other', {
        recordCreates: [creates('Create_One', []), creates('Create_Other', [])],
      }),
      ...more,
    });
    await nothing(two('Now', 'Later'));
    await nothing(two('New', 'Existing'));
    await nothing(two('Yes', 'No'));
    expect((await askedFor(two('Goodwill', 'Later'))).variants).toHaveLength(2);
    // A later decision on what the waiver is counts before any choice that no field keeps.
    const kinds = onWaiver(
      { recordTriggerType: 'Create' },
      {
        decisions: decide('Which_Kind', [['$Record.Waiver_Kind__c', 'Goodwill', 'Tell_One']], 'Tell_Other'),
        actionCalls: [tells('Tell_One'), tells('Tell_Other')],
      },
      'Which_Kind',
    );
    const both = two('Lead', 'Clerk', { [flow('Waiver_Has_Arrived')]: kinds });
    expect(selected(await askedFor(both))).toEqual([{ Waiver_Kind__c: 'Goodwill' }, {}]);
  });

  it('that is the answer is no variant, also where one answer leaves a task behind', async () => {
    const answer = (name: string, stage: string, next: string | null = null): Parts =>
      step(name, next, {
        object: 'Waiver__c',
        filterLogic: 'and',
        filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: 'recordId' } },
        inputAssignments: setTo('Waiver_Stage__c', stage),
      });
    await nothing({
      ...PATH,
      ...chooses(['Uphold', 'Dismiss'], [['Way_Asked', 'Uphold', 'Uphold_It']], 'Turn_It_Down', {
        variables: given('recordId'),
        recordUpdates: [answer('Uphold_It', 'Upheld'), answer('Turn_It_Down', 'Turned_Down', 'Leave_A_Task')],
        recordCreates: leavesATask('Leave_A_Task'),
      }),
    });
  });

  it('about how many records there are, or whether one has a value, is no variant', async () => {
    const found = (rule: Parts): Files => ({
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        variables: given('Records_Found', { dataType: 'Number', scale: 0 }),
        screens: step('Say_More', 'Look_Them_Up'),
        recordLookups: step('Look_Them_Up', 'Which_Way', {
          object: 'Contact',
          getFirstRecordOnly: true,
          storeOutputAutomatically: true,
        }),
        decisions: {
          ...decide('Which_Way', [], 'Create_Other'),
          rules: {
            name: 'It_Is',
            label: 'It is',
            conditionLogic: 'and',
            conditions: rule,
            connector: to('Create_One'),
          },
        },
        recordCreates: [creates('Create_One', []), creates('Create_Other', [])],
      }),
    });
    const is = (leftValueReference: string, operator: string, rightValue: Parts): Parts => ({
      leftValueReference,
      operator,
      rightValue,
    });
    await nothing(found(is('Records_Found', 'EqualTo', { numberValue: 1 })));
    await nothing(found(is('Records_Found', 'EqualTo', valueOf('Yes'))));
    await nothing(found(is('Look_Them_Up.LastName', 'IsNull', { booleanValue: true })));
    await nothing(found(is('Look_Them_Up.NumberOfEmployees__c', 'EqualTo', { numberValue: 1 })));
    expect((await askedFor(found(is('Look_Them_Up.LeadSource', 'EqualTo', valueOf('Web'))))).variants).toHaveLength(2);
  });
});

describe('a check of what was typed', () => {
  const missing = (field: string): Parts => ({
    name: 'Is_Blank',
    label: 'Is blank',
    conditionLogic: 'and',
    conditions: { leftValueReference: field, operator: 'IsNull', rightValue: { booleanValue: true } },
    connector: to('Fill_It_In'),
  });
  const setsText = (name: string, value: string, next: string): Parts =>
    step(name, next, {
      assignmentItems: { assignToReference: 'Mail_Used', operator: 'Assign', value: valueOf(value) },
    });
  const record = given('record', { dataType: 'SObject', objectType: 'Waiver__c' });
  const used = given('Mail_Used', { isInput: false });

  it('that fills in what is missing hides no later decision', async () => {
    const found = await askedFor({
      ...recordTypes(...TYPES),
      ...objectFiles('Waiver__c', { Waiver_Mail__c: { type: 'Text', length: 80 } }),
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        variables: [record, used],
        screens: step('Say_More', 'Is_Mail_Blank'),
        decisions: [
          { ...decide('Is_Mail_Blank', [], 'Which_Kind'), rules: missing('record.Waiver_Mail__c') },
          decide(
            'Which_Kind',
            [
              ['record.Waiver_Kind__c', 'Goodwill', 'Tell_One'],
              ['record.Waiver_Kind__c', 'Hardship', 'Tell_Other'],
            ],
            'Create_It',
          ),
        ],
        assignments: setsText('Fill_It_In', 'none', 'Which_Kind'),
        actionCalls: [tells('Tell_One', 'Create_It'), tells('Tell_Other', 'Create_It')],
        recordCreates: creates('Create_It', []),
      }),
    });
    expect(selected(found)).toEqual(ofKinds(...KINDS));
  });

  it('is told from a decision that gets something ready for each kind', async () => {
    const found = async (rule: Parts, otherwise: string): Promise<unknown[]> =>
      selected(
        await askedFor({
          [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
            variables: [record, used],
            screens: step('Say_More', 'Which_One'),
            decisions: { ...decide('Which_One', [], otherwise), rules: rule },
            assignments: [setsText('Fill_It_In', 'one', 'Create_It'), setsText('Fill_Other', 'other', 'Create_It')],
            recordCreates: creates('Create_It', [setTo('Step_Answer__c', '@Mail_Used')]),
          }),
        }),
      );
    const isGoodwill = {
      ...missing(''),
      conditions: { leftValueReference: 'record.Waiver_Kind__c', operator: 'EqualTo', rightValue: valueOf('Goodwill') },
    };
    expect(await found(isGoodwill, 'Fill_Other')).toEqual([{ Waiver_Kind__c: 'Goodwill' }, {}]);
    expect(await found(missing('record.Step_Answer__c'), 'Fill_Other')).toEqual([]);
    expect(await found(missing('record.Step_Answer__c'), 'Create_It')).toEqual([]);
  });
});

describe('the records of a custom metadata type', () => {
  /** A flow that finds a record by a field of the waiver, and writes on the waiver what the record says. */
  const looksUp = (type: string, column: string, field: string, says: string): Files => ({
    ...lodges(),
    ...recordTypes(...TYPES),
    [flow('Waiver_Has_Arrived')]: onWaiver(
      { recordTriggerType: 'Create' },
      {
        recordLookups: step('Find_It', 'Keep_It', {
          object: `${type}__mdt`,
          getFirstRecordOnly: true,
          filterLogic: 'and',
          filters: { field: column, operator: 'EqualTo', value: valueOf(`@$Record.${field}`) },
        }),
        recordUpdates: sets('Keep_It', null, setTo('Step_Answer__c', `@Find_It.${says}`)),
      },
      'Find_It',
    ),
  });
  const TEXT = { type: 'Text', length: 80 };

  it('are variants for the kinds that the waiver can be of, and for no others', async () => {
    const texts = [...KINDS.slice(0, 2), 'Third_Kind'];
    const found = await askedFor({
      ...looksUp('Waiver_Text', 'DeveloperName', 'Waiver_Kind__c', 'Waiver_Mail__c'),
      ...objectFiles('Waiver_Text__mdt', { Waiver_Mail__c: TEXT }),
      ...together(texts.map((one) => metadata('Waiver_Text', one, { Waiver_Mail__c: 'Good day' }))),
    });
    expect(selected(found)).toEqual(ofKinds('Goodwill', 'Hardship'));
  });

  it('are none where there is one, or where they are a table of data', async () => {
    const rate = (countries: readonly string[], field: Parts): Files => ({
      ...looksUp('Waiver_Rate', 'Waiver_Country__c', 'Waiver_Country__c', 'Waiver_Mail__c'),
      ...objectFiles('Waiver__c', { Waiver_Country__c: field }),
      ...objectFiles('Waiver_Rate__mdt', { Waiver_Country__c: TEXT, Waiver_Mail__c: TEXT }),
      ...together(
        countries.map((one) => metadata('Waiver_Rate', one, { Waiver_Country__c: one, Waiver_Mail__c: '7' })),
      ),
    });
    const sixty = Array.from({ length: 60 }, (_, at) => `Country_${String(at)}`);
    expect(selected(await askedFor(rate(sixty, picklist(sixty))))).toEqual(ofTypes);
    expect(selected(await askedFor(rate(sixty.slice(0, 1), picklist(sixty))))).toEqual(ofTypes);
    // A few rows by a text that is no picklist, and that name nobody, are data as well.
    expect(selected(await askedFor(rate(sixty.slice(0, 3), TEXT)))).toEqual(ofTypes);
    const five = sixty.slice(0, 5).map((one) => ({ Waiver_Country__c: one }));
    expect(selected(await askedFor(rate(sixty.slice(0, 5), picklist(sixty))))).toEqual(five);
  });

  /** A trigger with a class that reads every record of a type and sets the stage. */
  const readsAll = (type: string, columns: readonly string[]): Files => ({
    ...lodges(),
    ...recordTypes(...TYPES),
    ...PATH,
    'classes/WaiverRouter.cls-meta.xml': xml('ApexClass', { apiVersion: '62.0', status: 'Active' }),
    'classes/WaiverRouter.cls': `public class WaiverRouter {
  public static void route(List<Waiver__c> waivers) {
    List<${type}__mdt> all_of_them = [SELECT ${columns.join(', ')} FROM ${type}__mdt];
    for (Waiver__c one : waivers) one.Waiver_Stage__c = 'Under_Assessment';
  }
}
`,
    'triggers/Waiver_Has_Arrived.trigger-meta.xml': xml('ApexTrigger', { apiVersion: '62.0', status: 'Active' }),
    'triggers/Waiver_Has_Arrived.trigger':
      'trigger Waiver_Has_Arrived on Waiver__c (before insert) { WaiverRouter.route(Trigger.new); }\n',
  });
  const withApex = async (files: Files): Promise<unknown[]> => {
    const made = await madeProject({ ...WAIVER, ...FIELDS, ...files }, [], { apex: true });
    try {
      return selected(startingAt(findFromFlows(made.facts), 'Ask_For_A_Waiver'));
    } finally {
      made.close();
    }
  };

  it('are none where code reads them for its own settings', async () => {
    const own = {
      Row_In_Use__c: { type: 'Checkbox', defaultValue: true },
      Row_Order__c: { type: 'Number', precision: 3, scale: 0 },
    };
    const queues = ['Billing_Controller', 'Billing_Lead'];
    /** Two rows that name a queue each, and hold a cell of one more column. */
    const byColumn = (column: string, cells: readonly [string, string]): Files => ({
      ...readsAll('Waiver_Setup', [column, 'Row_Queue__c']),
      ...objectFiles('Waiver__c', own),
      ...objectFiles('Waiver_Setup__mdt', { ...own, Row_Queue__c: TEXT }),
      ...together(
        queues.map((one, at) => ({
          [`queues/${one}.queue-meta.xml`]: xml('Queue', { doesSendEmailToMembers: false, name: one }),
          ...metadata('Waiver_Setup', `For_${one}`, { [column]: cells[at] ?? '', Row_Queue__c: one }),
        })),
      ),
    });
    // The rows say who works on a waiver, but not on which one, whether they are in use or numbered.
    expect(await withApex(byColumn('Row_In_Use__c', ['true', 'false']))).toEqual(ofTypes);
    expect(await withApex(byColumn('Row_Order__c', ['1', '2']))).toEqual(ofTypes);
    // Any other column of the waiver says on which.
    expect(await withApex(byColumn('Waiver_Kind__c', ['Goodwill', 'Hardship']))).toEqual(
      ofKinds('Goodwill', 'Hardship'),
    );
    // Rows that name nobody say what they are for only by a field with a list of values.
    const numbered = {
      ...readsAll('Waiver_Setup', ['Row_Order__c']),
      ...objectFiles('Waiver__c', own),
      ...objectFiles('Waiver_Setup__mdt', own),
      ...together(['10', '20'].map((one) => metadata('Waiver_Setup', `Row_${one}`, { Row_Order__c: one }))),
    };
    expect(await withApex(numbered)).toEqual(ofTypes);
  });

  it('are none by a column that has the name of a state', async () => {
    const byColumn = (column: string, values: readonly string[]): Files => ({
      ...readsAll('Waiver_Rule', [column]),
      ...objectFiles('Waiver_Rule__mdt', { [column]: TEXT }),
      ...together(values.map((one) => metadata('Waiver_Rule', `For_${one}`, { [column]: one }))),
    });
    expect(await withApex(byColumn('Waiver_Kind__c', ['Goodwill', 'Hardship']))).toEqual(
      ofKinds('Goodwill', 'Hardship'),
    );
    expect(await withApex(byColumn('Waiver_Stage__c', ['Lodged', 'Upheld']))).toEqual(ofTypes);
  });
});

it('the kind of the customer is followed behind a standard relationship', async () => {
  const report = await madeReport({
    ...objectFiles('Case', { Step_Answer__c: { type: 'Text', length: 80 } }),
    'pathAssistants/Case_Path.pathAssistant-meta.xml': xml('PathAssistant', {
      active: true,
      entityName: 'Case',
      fieldName: 'Status',
      masterLabel: 'Case path',
      recordTypeName: '__MASTER__',
    }),
    [flow('Waiver_Has_Arrived')]: flowOn(
      'Case',
      { recordTriggerType: 'Create', connector: to('Which_Customer') },
      {
        decisions: decide(
          'Which_Customer',
          [
            ['$Record.Account.Type', 'Partner', 'Close_It'],
            ['$Record.Account.Type', 'Customer', 'Take_It_On'],
          ],
          null,
        ),
        recordUpdates: [
          sets('Close_It', null, setTo('Status', 'Closed')),
          sets('Take_It_On', null, setTo('Status', 'Working')),
        ],
      },
    ),
  });
  expect(selected(startingAt(report, 'Waiver_Has_Arrived'))).toEqual([
    { 'Account.Type': 'Partner' },
    { 'Account.Type': 'Customer' },
  ]);
});
