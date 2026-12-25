/**
 * The finder from flows on projects made for a test: small rules of it, each on a project whose report is another one
 * without the rule.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Manifest } from '../src/manifest.ts';
import type { ListedProcess } from '../src/report.ts';
import { remove, temporaryFolder } from './helpers.ts';
import {
  PATH,
  WAIVER,
  approval,
  decide,
  fieldUpdate,
  filter,
  flow,
  flowOf,
  flowOn,
  given,
  input,
  madeReport,
  objectFiles,
  onStage,
  screenFlow,
  setTo,
  startingAt,
  step,
  stepsOf,
  to,
  valueOf,
  valuesOf,
  xml,
  type Made,
} from './made.ts';

type Parts = Readonly<Record<string, Made>>;

const folder = temporaryFolder();
afterAll(() => {
  remove(folder);
});
/** The rows of the rules for waivers, as a manifest names them. */
function rulesOf(...lines: readonly string[]): Manifest['configuration'] {
  const file = join(folder, 'Waiver_Rule__c.csv');
  writeFileSync(file, `${lines.join('\n')}\n`);
  return [{ object: 'Waiver_Rule__c', export: file, selects: [] }];
}
const text = { type: 'Text', length: 80 };
const RULE = objectFiles('Waiver_Rule__c', { Waiver_Kind__c: text, Amount_Band__c: text, Approver_Role__c: text });

/** A screen flow with these elements after its first screen, which leads to the first of them. */
const asking = (parts: Parts, next: string): string =>
  screenFlow('Ask for a waiver', 'Say_More', { screens: step('Say_More', next), ...parts });
const lodges = (...fields: readonly Parts[]): Parts => ({
  recordCreates: step('Lodge_It', null, {
    object: 'Waiver__c',
    inputAssignments: [setTo('Waiver_Stage__c', 'Lodged'), ...fields],
  }),
});
/** Sets a field of the record that sets a flow off. */
const sets = (name: string, next: string | null, field: string, value: string): Parts =>
  step(name, next, { inputReference: '$Record', inputAssignments: setTo(field, value) });
const mails = (name: string): Parts =>
  step(name, null, {
    actionName: 'emailSimple',
    actionType: 'emailSimple',
    inputParameters: input('emailBody', 'Hello'),
  });
const desk = (entry: Parameters<typeof approval>[1], updates: Parameters<typeof approval>[2]) => ({
  'approvalProcesses/Waiver__c.Waiver_Desk.approvalProcess-meta.xml': approval('Waiver desk', entry, updates),
});
/** The process that starts at the screen flow "Ask_For_A_Waiver". */
const asked = async (
  files: Readonly<Record<string, string>>,
  configuration: Manifest['configuration'] = [],
): Promise<ListedProcess> => startingAt(await madeReport(files, configuration), 'Ask_For_A_Waiver');

describe('the chain', () => {
  it('leaves a record to a user who submits it only where it sets a field that the entry criteria name', async () => {
    const changes = (field: string, value: string): string =>
      asking(
        {
          recordUpdates: step('Change_It', null, {
            object: 'Waiver__c',
            filters: filter('Name', 'A name'),
            inputAssignments: setTo(field, value),
          }),
        },
        'Change_It',
      );
    const files = { ...WAIVER, ...PATH, ...desk(['Waiver__c.Waiver_Stage__c', 'Lodged'], {}) };
    const submits = async (made: string): Promise<boolean> =>
      (await asked({ ...files, [flow('Ask_For_A_Waiver')]: made })).steps.some(({ kind }) => kind === 'submit');
    expect(await submits(changes('Waiver_Stage__c', 'Lodged'))).toBe(true);
    expect(await submits(changes('Name', 'Another name'))).toBe(false);
  });

  it('leaves out automation that it comes to and that does nothing', async () => {
    const files = {
      ...WAIVER,
      ...PATH,
      [flow('Ask_For_A_Waiver')]: asking(lodges(), 'Lodge_It'),
      [flow('Waiver_Note')]: flowOn(
        'Waiver__c',
        { connector: to('Which_Kind') },
        { decisions: decide('Which_Kind', [['$Record.Waiver_Kind__c', 'Goodwill', 'Look_It_Up']], null) },
      ),
    };
    const report = await madeReport(files);
    const { branches, links } = startingAt(report, 'Ask_For_A_Waiver');
    expect([branches, links]).toEqual([[], []]);
    expect(report.coverage?.activeFlows).toEqual({ listed: 1, of: 2 });
  });

  it('knows for three links what kind of record it began, where nothing changes the kind', async () => {
    const files = {
      ...WAIVER,
      ...PATH,
      [flow('Ask_For_A_Waiver')]: asking(lodges(setTo('Waiver_Kind__c', 'Goodwill')), 'Lodge_It'),
      [flow('Waiver_Moves_On')]: flowOn(
        'Waiver__c',
        { filters: onStage('Lodged'), connector: to('Take_It_On') },
        { recordUpdates: sets('Take_It_On', null, 'Waiver_Stage__c', 'Under_Assessment') },
      ),
      ...Object.fromEntries(
        ['Goodwill', 'Hardship'].map((kind) => [
          flow(`Tell_${kind}`),
          flowOn(
            'Waiver__c',
            { filters: [onStage('Under_Assessment'), filter('Waiver_Kind__c', kind)], connector: to('Tell_It') },
            { actionCalls: mails('Tell_It') },
          ),
        ]),
      ),
    };
    const steps = stepsOf(await asked(files));
    expect(steps.filter((one) => one.startsWith('send'))).toEqual(['send tell_goodwill.tell_it']);
  });

  it('gives no branch of a decision that it comes to only by the way', async () => {
    const files = {
      ...WAIVER,
      ...PATH,
      [flow('Ask_For_A_Waiver')]: asking(
        {
          recordUpdates: step('Change_It', null, {
            object: 'Waiver__c',
            filters: filter('Name', 'A name'),
            inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
          }),
        },
        'Change_It',
      ),
      [flow('Waiver_Moves_On')]: flowOn(
        'Waiver__c',
        { connector: to('Name_It') },
        {
          recordUpdates: sets('Name_It', 'Which_Kind', 'Name', 'A name'),
          decisions: [
            decide('Which_Kind', [['$Record.Waiver_Kind__c', 'Goodwill', 'Which_Answer']], null),
            decide('Which_Answer', [['$Record.Step_Answer__c', 'Yes', 'Tell_It']], null),
          ],
          actionCalls: mails('Tell_It'),
        },
      ),
    };
    const { branches, steps } = await asked(files);
    expect(steps.map(({ key }) => key)).toContain('Flow:waiver_moves_on#element:tell_it');
    expect(branches.map(({ key }) => key)).toEqual(['Flow:waiver_moves_on#element:which_kind']);
  });

  it('enters a flow that calls itself once, and follows at most 500 calls', async () => {
    const calls = (name: string, times = 1): string =>
      flowOf('Made for a test', 'Call_0', {
        subflows: Array.from({ length: times }, (_, index) =>
          step(`Call_${String(index)}`, index + 1 < times ? `Call_${String(index + 1)}` : null, { flowName: name }),
        ),
      });
    const files = { ...WAIVER, ...PATH };
    const start = asking(
      { ...lodges(), subflows: step('Hand_On', 'Lodge_It', { flowName: 'Waiver_Round' }) },
      'Hand_On',
    );
    const countOf = ({ links }: ListedProcess): number | undefined =>
      links?.find(({ kind }) => kind === 'flow-to-flow')?.count;
    const itself = await asked({
      ...files,
      [flow('Ask_For_A_Waiver')]: start,
      [flow('Waiver_Round')]: calls('Waiver_Round'),
    });
    expect(countOf(itself)).toBe(1);
    const many = await asked({
      ...files,
      [flow('Ask_For_A_Waiver')]: start,
      [flow('Waiver_Round')]: calls('Waiver_Round_One', 24),
      [flow('Waiver_Round_One')]: calls('Waiver_Note', 24),
      [flow('Waiver_Note')]: flowOf('Made for a test', 'Tell_It', { actionCalls: mails('Tell_It') }),
    });
    expect(countOf(many)).toBe(500);
  });
});

describe('an outcome', () => {
  it('is what the final actions of an approval process set, also where automation goes on from it', async () => {
    const closes = (from: string, value: string): string =>
      flowOn(
        'Waiver__c',
        { filters: onStage(from), connector: to('Close_It') },
        { recordUpdates: sets('Close_It', null, 'Waiver_Stage__c', value) },
      );
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      ...desk(null, { approve: 'Uphold_It', reject: 'Turn_It_Down' }),
      'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
        fieldUpdates: [
          fieldUpdate('Uphold_It', 'Waiver_Stage__c', 'Upheld'),
          fieldUpdate('Turn_It_Down', 'Waiver_Stage__c', 'Turned_Down'),
        ],
      }),
      [flow('Waiver_Closes')]: closes('Upheld', 'Waived'),
      [flow('Waiver_Goes')]: closes('Turned_Down', 'Withdrawn'),
    });
    const process = startingAt(report, 'Waiver__c.Waiver_Desk');
    expect(valuesOf(process)).toEqual(['Turned_Down', 'Upheld', 'Waived', 'Withdrawn']);
  });

  it('is no field that is emptied, and no record type that is set', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      'objects/Waiver__c/recordTypes/By_Letter.recordType-meta.xml': xml('RecordType', {
        fullName: 'By_Letter',
        active: true,
        label: 'By letter',
      }),
      ...desk(null, { approve: 'Turn_To_Letter', reject: 'Empty_It' }),
      'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
        fieldUpdates: [
          {
            fullName: 'Turn_To_Letter',
            field: 'RecordTypeId',
            lookupValue: 'By_Letter',
            lookupValueType: 'RecordType',
            name: 'Turn to letter',
            operation: 'LookupValue',
          },
          { fullName: 'Empty_It', field: 'Waiver_Stage__c', name: 'Empty it', operation: 'Null' },
        ],
      }),
    });
    const process = startingAt(report, 'Waiver__c.Waiver_Desk');
    expect(stepsOf(process).filter((one) => one.startsWith('update'))).toHaveLength(2);
    expect(process.outcomes).toEqual([]);
  });
});

describe('a variant', () => {
  /** Looks a rule up by these filters, and then does what `parts` say. */
  const finds = (filters: readonly Parts[], next: string, parts: Parts): Parts => ({
    recordLookups: step('Find_The_Rule', next, {
      object: 'Waiver_Rule__c',
      filterLogic: 'and',
      filters,
      getFirstRecordOnly: true,
      storeOutputAutomatically: true,
    }),
    ...parts,
  });
  const by = (field: string, value: string): Parts => ({ field, operator: 'EqualTo', value: valueOf(value) });
  const ROWS = [
    'Id,Name,Waiver_Kind__c,Amount_Band__c,Approver_Role__c',
    'R1,First,Goodwill,Under_100,005000000000001AAA',
    'R2,Second,Hardship,Under_100,005000000000002AAA',
    'R3,Third,Courtesy,From_100,005000000000003AAA',
    'R4,Fourth,Courtesy,,005000000000004AAA',
  ];
  const selected = ({ variants }: ListedProcess): unknown[] => variants.map(({ selects }) => selects);
  const files = { ...WAIVER, ...PATH, ...RULE };
  const kind = setTo('Waiver_Kind__c', '@kind');
  const start = (filters: readonly Parts[], more: Parts = {}): string =>
    asking(
      {
        ...finds(filters, 'Lodge_It', lodges(kind, setTo('Step_Answer__c', '@Find_The_Rule.Approver_Role__c'))),
        variables: given('kind'),
        ...more,
      },
      'Find_The_Rule',
    );

  it('is selected by no filter whose value the flow writes out, and shows no id of a user', async () => {
    const made = start([by('Waiver_Kind__c', '@kind'), by('Amount_Band__c', 'Under_100')]);
    const process = await asked({ ...files, [flow('Ask_For_A_Waiver')]: made }, rulesOf(...ROWS));
    expect(selected(process)).toEqual([{ Waiver_Kind__c: 'Goodwill' }, { Waiver_Kind__c: 'Hardship' }]);
    expect(process.variants.map(({ path }) => path)).toEqual([[], []]);
    expect(JSON.stringify(process)).not.toContain('005000000000001');
  });

  it('is a row that one of the several values of a filter can find', async () => {
    const made = asking(
      {
        ...finds([by('Amount_Band__c', '@band')], 'Lodge_It', lodges()),
        variables: [given('kind'), given('band', { isInput: false })],
        decisions: decide('Which_Kind', [['kind', 'Goodwill', 'Take_One']], 'Take_Other'),
        assignments: [
          ['Take_One', 'Under_100'],
          ['Take_Other', 'Over_100'],
        ].map(([name = '', value = '']) =>
          step(name, 'Find_The_Rule', {
            assignmentItems: { assignToReference: 'band', operator: 'Assign', value: valueOf(value) },
          }),
        ),
      },
      'Which_Kind',
    );
    const process = await asked({ ...files, [flow('Ask_For_A_Waiver')]: made }, rulesOf(...ROWS));
    expect(selected(process)).toEqual([{ 'Waiver_Rule__c.Amount_Band__c': 'Under_100' }]);
  });

  it('comes from rows before a decision, and from no filter by the state of the record', async () => {
    const uses = finds(
      [by('Waiver_Kind__c', '@$Record.Waiver_Kind__c'), by('Amount_Band__c', '@$Record.Waiver_Stage__c')],
      'Go_On',
      {
        decisions: decide('Which_Kind', [['$Record.Waiver_Kind__c', 'Goodwill', 'Find_The_Rule']], 'Name_It'),
        recordUpdates: [
          sets('Go_On', null, 'Waiver_Stage__c', 'Under_Assessment'),
          sets('Name_It', null, 'Name', 'A name'),
        ],
      },
    );
    const moves = {
      ...files,
      [flow('Waiver_Moves_On')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', connector: to('Which_Kind') },
        uses,
      ),
    };
    const [process] = (await madeReport(moves, rulesOf(...ROWS))).processes;
    expect(process?.variants.map(({ key, from }) => [key, from])).toEqual([
      ['waiver_kind__c=goodwill', 'rows of Waiver_Rule__c'],
      ['waiver_kind__c=hardship', 'rows of Waiver_Rule__c'],
      ['waiver_kind__c=courtesy', 'rows of Waiver_Rule__c'],
    ]);
  });

  it('comes from no filter by what an earlier row gave the record', async () => {
    const goesOn = finds(
      [by('Waiver_Kind__c', '@$Record.Waiver_Kind__c'), by('Amount_Band__c', '@$Record.Step_Answer__c')],
      'Go_On',
      { recordUpdates: sets('Go_On', null, 'Step_Answer__c', '@Find_The_Rule.Approver_Role__c') },
    );
    const made = {
      ...files,
      [flow('Waiver_Moves_On')]: flowOn('Waiver__c', { connector: to('Find_The_Rule') }, goesOn),
    };
    const [process] = (await madeReport(made, rulesOf(...ROWS))).processes;
    expect(process && selected(process)).toEqual([
      { Waiver_Kind__c: 'Goodwill' },
      { Waiver_Kind__c: 'Hardship' },
      { Waiver_Kind__c: 'Courtesy' },
    ]);
  });

  it('comes from no decision on the state of the record, or on a field that the chain changes', async () => {
    const decides = (field: string, value: string, more: readonly Parts[] = []): Record<string, string> => ({
      ...WAIVER,
      ...PATH,
      [flow('Waiver_Moves_On')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', connector: to('Which_One') },
        {
          decisions: decide('Which_One', [[`$Record.${field}`, value, 'Go_On']], 'Name_It'),
          recordUpdates: [
            sets('Go_On', null, 'Waiver_Stage__c', 'Under_Assessment'),
            sets('Name_It', more.length === 0 ? null : 'Change_It', 'Name', 'A name'),
            ...more,
          ],
        },
      ),
    });
    const countOf = async (made: Record<string, string>): Promise<number> =>
      startingAt(await madeReport(made), 'Waiver_Moves_On').variants.length;
    expect(await countOf(decides('Waiver_Kind__c', 'Goodwill'))).toBe(2);
    expect(await countOf(decides('Waiver_Stage__c', 'Lodged'))).toBe(0);
    const changes = sets('Change_It', null, 'Waiver_Kind__c', 'Courtesy');
    expect(await countOf(decides('Waiver_Kind__c', 'Goodwill', [changes]))).toBe(0);

    // Of a rule that asks for the kind as well, only the kind selects the branch.
    const both = (field: string, value: string, more: readonly Parts[] = []): Record<string, string> => {
      const made = decides('Waiver_Kind__c', 'Goodwill', more);
      const name = flow('Waiver_Moves_On');
      const condition = xml('conditions', {
        leftValueReference: `$Record.${field}`,
        operator: 'EqualTo',
        rightValue: valueOf(value),
      }).replace(/^.*\n/, '');
      return { ...made, [name]: (made[name] ?? '').replace('</conditions>', `</conditions>\n${condition}`) };
    };
    const selects = async (made: Record<string, string>): Promise<unknown> =>
      startingAt(await madeReport(made), 'Waiver_Moves_On').variants[0]?.selects;
    expect(await selects(both('Waiver_Stage__c', 'Lodged'))).toEqual({ Waiver_Kind__c: 'Goodwill' });
    const answers = sets('Change_It', null, 'Step_Answer__c', 'No');
    expect(await selects(both('Step_Answer__c', 'Yes'))).toEqual({ Waiver_Kind__c: 'Goodwill', Step_Answer__c: 'Yes' });
    expect(await selects(both('Step_Answer__c', 'Yes', [answers]))).toEqual({ Waiver_Kind__c: 'Goodwill' });
  });

  it('comes from no state that the record is only given, and never changed to', async () => {
    const told = (tests: readonly Parts[]): Record<string, string> => ({
      ...WAIVER,
      ...PATH,
      [flow('Ask_For_A_Waiver')]: asking({ ...lodges(kind), variables: given('kind') }, 'Lodge_It'),
      [flow('Waiver_Note')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', connector: to('Which_One') },
        {
          decisions: {
            ...decide('Which_One', [], 'Tell_Them'),
            rules: {
              name: 'Is_It',
              label: 'It is',
              conditionLogic: 'and',
              conditions: tests,
              connector: to('Tell_It'),
            },
          },
          actionCalls: [mails('Tell_It'), mails('Tell_Them')],
        },
      ),
    });
    const is = (field: string, value: string): Parts => ({
      leftValueReference: `$Record.${field}`,
      operator: 'EqualTo',
      rightValue: valueOf(value),
    });
    const [isLodged, isGoodwill] = [is('Waiver_Stage__c', 'Lodged'), is('Waiver_Kind__c', 'Goodwill')];
    expect((await asked(told([isLodged]))).variants).toEqual([]);
    expect(selected(await asked(told([isLodged, isGoodwill])))).toEqual([{ Waiver_Kind__c: 'Goodwill' }, {}]);
  });
});
