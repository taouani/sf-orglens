/** The variants of a process on projects made for a test: which source gives them, what selects them, who works on them. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Manifest } from '../src/manifest.ts';
import type { Variant } from '../src/report.ts';
import { remove, temporaryFolder } from './helpers.ts';
import {
  PATH,
  WAIVER,
  decide,
  filter,
  flow,
  flowOn,
  given,
  madeReport,
  objectFiles,
  picklist,
  screenFlow,
  setTo,
  startingAt,
  step,
  to,
  valueOf,
  valuesOf,
  xml,
  type Made,
} from './made.ts';

const folder = temporaryFolder();
afterAll(() => {
  remove(folder);
});
/** The rows of a configuration object, as the manifest names them. */
function rowsOf(object: string, lines: readonly string[]): Manifest['configuration'][number] {
  const file = join(folder, `${object}.csv`);
  writeFileSync(file, `${lines.join('\n')}\n`);
  return { object, export: file, selects: [] };
}
const shown = (variants: readonly Variant[]): unknown[] => variants.map(({ selects, path }) => [selects, path]);

/** A flow with screens that creates a waiver after some elements of its own. The first is the one it starts with. */
const asks = (first: string, parts: Readonly<Record<string, Made>>, kind: string | null = null): string =>
  screenFlow('Ask for a waiver', first, {
    ...parts,
    recordCreates: step('Lodge_It', null, {
      object: 'Waiver__c',
      inputAssignments: [setTo('Waiver_Stage__c', 'Lodged'), ...(kind === null ? [] : [setTo('Waiver_Kind__c', kind)])],
    }),
  });

describe('variants from a decision', () => {
  it('are its branches, with the one value that no rule names for the way that is left', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      [flow('Waiver_Moves_On')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', connector: to('Which_Kind') },
        {
          decisions: decide(
            'Which_Kind',
            [
              ['$Record.Waiver_Kind__c', 'Goodwill', 'Uphold_It'],
              ['$Record.Waiver_Kind__c', 'Courtesy', 'Take_It_On'],
            ],
            'Turn_It_Down',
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
            step('Turn_It_Down', null, {
              inputReference: '$Record',
              inputAssignments: setTo('Waiver_Stage__c', 'Turned_Down'),
            }),
          ],
        },
      ),
    });
    const { variants } = startingAt(report, 'Waiver_Moves_On');
    expect(variants.map(({ key, from }) => [key, from])).toEqual([
      ['waiver_kind__c=goodwill', 'branches of Which_Kind'],
      ['waiver_kind__c=courtesy', 'branches of Which_Kind'],
      ['waiver_kind__c=hardship', 'branches of Which_Kind'],
    ]);
    expect(variants[2]?.selects).toEqual({ Waiver_Kind__c: 'Hardship' });
    expect(report.labels).toMatchObject({ 'CustomField:waiver__c.waiver_kind__c#value:hardship': 'Hardship' });
  });

  it('come from what a user chooses for the record, and not from a choice that no field keeps', async () => {
    const choices = [
      { name: 'Goodwill_Choice', choiceText: 'Goodwill', dataType: 'String', value: { stringValue: 'Goodwill' } },
      { name: 'Hardship_Choice', choiceText: 'Hardship', dataType: 'String', value: { stringValue: 'Hardship' } },
    ];
    const chooses = (first: string, kind: string | null): string =>
      asks(
        'Pick_A_Kind',
        {
          choices,
          decisions: decide('Which_Kind', [['Kind_Asked', 'Goodwill', 'Tell_Them']], 'Lodge_It'),
          actionCalls: step('Tell_Them', 'Lodge_It', { actionName: 'emailSimple', actionType: 'emailSimple' }),
          screens: step(first, 'Which_Kind', {
            fields: {
              name: 'Kind_Asked',
              choiceReferences: ['Goodwill_Choice', 'Hardship_Choice'],
              dataType: 'String',
              fieldText: 'Which kind?',
              fieldType: 'RadioButtons',
              isRequired: true,
            },
          }),
        },
        kind,
      );
    const kept = await madeReport({ ...WAIVER, [flow('Ask_For_A_Waiver')]: chooses('Pick_A_Kind', '@Kind_Asked') });
    expect(startingAt(kept, 'Ask_For_A_Waiver').variants.map(({ selects }) => selects)).toEqual([
      { Waiver_Kind__c: 'Goodwill' },
      { Waiver_Kind__c: 'Hardship' },
    ]);
    const lost = await madeReport({ ...WAIVER, [flow('Ask_For_A_Waiver')]: chooses('Pick_A_Kind', null) });
    expect(startingAt(lost, 'Ask_For_A_Waiver').variants).toEqual([]);
  });

  it('pass over a decision about something else, or one that asks for the state of the record', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      ...objectFiles('Dispute__c', { Dispute_Kind__c: picklist(['Lodged', 'Settled']) }),
      [flow('Waiver_Moves_On')]: flowOn(
        'Waiver__c',
        { connector: to('Look_It_Up') },
        {
          recordLookups: step('Look_It_Up', 'Is_It_Settled', {
            object: 'Dispute__c',
            getFirstRecordOnly: true,
            storeOutputAutomatically: true,
          }),
          decisions: [
            decide('Is_It_Settled', [['Look_It_Up.Dispute_Kind__c', 'Settled', 'Is_New']], null),
            decide('Is_New', [['$Record.Waiver_Stage__c', 'Lodged', 'Which_Kind']], null),
            decide('Which_Kind', [['$Record.Waiver_Kind__c', 'Goodwill', 'Uphold_It']], 'Turn_It_Down'),
          ],
          recordUpdates: [
            step('Uphold_It', null, {
              inputReference: '$Record',
              inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
            }),
            step('Turn_It_Down', null, {
              inputReference: '$Record',
              inputAssignments: setTo('Waiver_Stage__c', 'Turned_Down'),
            }),
          ],
        },
      ),
    });
    const { variants, branches } = startingAt(report, 'Waiver_Moves_On');
    expect(variants.map(({ key, selects }) => [key, selects])).toEqual([
      ['waiver_kind__c=goodwill', { Waiver_Kind__c: 'Goodwill' }],
      // Two kinds are left, so no value selects the other branch.
      ['Flow:waiver_moves_on#element:which_kind>otherwise', {}],
    ]);
    expect(branches).toHaveLength(3);
  });
});

describe('variants from record types', () => {
  const type = (name: string): Record<string, string> => ({
    [`objects/Waiver__c/recordTypes/${name}.recordType-meta.xml`]: xml('RecordType', {
      fullName: name,
      active: true,
      label: `A waiver ${name.replaceAll('_', ' ').toLowerCase()}`,
    }),
  });
  const types = { ...type('By_Letter'), ...type('By_Word_Of_Mouth') };

  it('are those that the start leaves open', async () => {
    const files = {
      ...WAIVER,
      ...types,
      [flow('Ask_For_A_Waiver')]: asks('Say_More', { screens: step('Say_More', 'Lodge_It') }),
    };
    const report = await madeReport(files);
    expect(startingAt(report, 'Ask_For_A_Waiver').variants.map(({ key, from }) => [key, from])).toEqual([
      ['recordtype.developername=by_letter', 'record types of Waiver__c'],
      ['recordtype.developername=by_word_of_mouth', 'record types of Waiver__c'],
    ]);
    expect(report.labels).toMatchObject({ 'RecordType:waiver__c.by_letter': 'A waiver by letter' });
    // A start that is for one record type alone has one way to go.
    const one = await madeReport({
      ...WAIVER,
      ...PATH,
      ...types,
      [flow('Waiver_Opens')]: flowOn(
        'Waiver__c',
        {
          filterFormula: '{!$Record.RecordType.DeveloperName} = "By_Letter"',
          recordTriggerType: 'Create',
          connector: to('Go_On'),
        },
        {
          recordUpdates: step('Go_On', null, {
            inputReference: '$Record',
            inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
          }),
        },
      ),
    });
    expect(startingAt(one, 'Waiver_Opens').variants).toEqual([]);
  });
});

describe('variants from the rows of configuration objects', () => {
  const text = { type: 'Text', length: 80 };
  const RULE = objectFiles('Waiver_Rule__c', { Waiver_Kind__c: text, Amount_Band__c: text });
  const STEP = objectFiles('Waiver_Step__c', {
    Waiver_Rule__c: { type: 'Lookup', referenceTo: 'Waiver_Rule__c' },
    Step_Order__c: { type: 'Number', precision: 3, scale: 0 },
    Approver_Role__c: text,
  });
  const files = {
    ...objectFiles('Waiver__c', {
      Waiver_Stage__c: picklist(['Lodged', 'Upheld']),
      Waiver_Kind__c: text,
      Waiver_Amount__c: { type: 'Currency', precision: 18, scale: 2 },
      Waiver_Rule__c: { type: 'Lookup', referenceTo: 'Waiver_Rule__c' },
      Waiver_Team__c: text,
    }),
    ...RULE,
    ...STEP,
    'queues/Waiver_Desk.queue-meta.xml': xml('Queue', { doesSendEmailToMembers: false, name: 'The waiver desk' }),
    'queues/Dispute_Desk.queue-meta.xml': xml('Queue', { doesSendEmailToMembers: false, name: 'The dispute desk' }),
  };
  const RULES = [
    'Id,Name,Waiver_Kind__c,Amount_Band__c',
    'R1,First,Goodwill,Under_100',
    'R2,Second,Goodwill,',
    'R3,Third,Hardship,Under_100',
  ];
  /** Not in the order of their numbers, which are compared as numbers. */
  const STEPS = [
    'Id,Name,Waiver_Rule__c,Step_Order__c,Approver_Role__c',
    'S1,Last,R1,10,Dispute_Desk',
    'S2,First,R1,2,Waiver_Desk',
    'S3,Only,R2,1,Waiver_Desk',
    'S4,Only,R3,1,Dispute_Desk',
  ];
  const looksUp = (name: string, next: string, object: string, more: Readonly<Record<string, Made>>): Made =>
    step(name, next, { object, getFirstRecordOnly: true, storeOutputAutomatically: true, filterLogic: 'and', ...more });

  /** Finds the rule by the kind and a band that a formula works out, and the first step of the rule. */
  const finds = asks(
    'Say_More',
    {
      screens: step('Say_More', 'Find_The_Rule'),
      formulas: {
        name: 'Band_Of_It',
        dataType: 'String',
        expression: 'IF({!amount} < 100, "Under_100", "Over_100")',
      },
      recordLookups: [
        looksUp('Find_The_Rule', 'Find_The_Step', 'Waiver_Rule__c', {
          // A row that leaves the band open holds for every band.
          filterLogic: '1 AND (2 OR 3)',
          filters: [
            { field: 'Waiver_Kind__c', operator: 'EqualTo', value: valueOf('@kind') },
            { field: 'Amount_Band__c', operator: 'EqualTo', value: valueOf('@Band_Of_It') },
            { field: 'Amount_Band__c', operator: 'IsNull', value: { booleanValue: true } },
          ],
        }),
        looksUp('Find_The_Step', 'Lodge_It', 'Waiver_Step__c', {
          filters: { field: 'Waiver_Rule__c', operator: 'EqualTo', value: valueOf('@Find_The_Rule.Id') },
          sortField: 'Step_Order__c',
          sortOrder: 'Asc',
        }),
      ],
      variables: [given('kind'), given('amount', { dataType: 'Currency', scale: 2 })],
    },
    '@kind',
  );

  it('are one where the cells of two rows differ in white space alone', async () => {
    const rules = [...RULES, 'R4,Fourth,Goodwill, ', 'R5,Fifth,Hardship,Under_100 '];
    const steps = [...STEPS, 'S5,Only,R4,1,Waiver_Desk', 'S6,Only,R5,1,Dispute_Desk'];
    const report = await madeReport({ ...files, [flow('Ask_For_A_Waiver')]: finds }, [
      rowsOf('Waiver_Rule__c', rules),
      rowsOf('Waiver_Step__c', steps),
    ]);
    expect(startingAt(report, 'Ask_For_A_Waiver').variants.map(({ key }) => key)).toEqual([
      'waiver_kind__c=goodwill;waiver_rule__c.amount_band__c=',
      'waiver_kind__c=hardship;waiver_rule__c.amount_band__c=under_100',
      'waiver_kind__c=goodwill;waiver_rule__c.amount_band__c=under_100',
    ]);
  });

  it('are the rows behind two lookups, with an empty text where a row leaves a filter open', async () => {
    const report = await madeReport({ ...files, [flow('Ask_For_A_Waiver')]: finds }, [
      rowsOf('Waiver_Rule__c', RULES),
      rowsOf('Waiver_Step__c', STEPS),
    ]);
    const { variants, evidence, links } = startingAt(report, 'Ask_For_A_Waiver');
    // The flow keeps the kind on the waiver, and the band nowhere.
    expect(shown(variants)).toEqual([
      [{ Waiver_Kind__c: 'Goodwill', 'Waiver_Rule__c.Amount_Band__c': '' }, ['Waiver_Desk']],
      [{ Waiver_Kind__c: 'Hardship', 'Waiver_Rule__c.Amount_Band__c': 'Under_100' }, ['Dispute_Desk']],
      [{ Waiver_Kind__c: 'Goodwill', 'Waiver_Rule__c.Amount_Band__c': 'Under_100' }, ['Waiver_Desk', 'Dispute_Desk']],
    ]);
    expect(new Set(variants.map(({ from }) => from))).toEqual(new Set(['rows of Waiver_Step__c']));
    expect(evidence.map(({ path }) => path)).toEqual(
      expect.arrayContaining(['Waiver_Rule__c.csv', 'Waiver_Step__c.csv']),
    );
    expect(links?.find(({ kind }) => kind === 'configuration-rows')?.count).toBeGreaterThan(0);
  });

  it('are only those that every way of the logic between the filters allows', async () => {
    /** The names of the rows that select a variant where the rows are filtered so, beside the kind that is asked for. */
    const found = async (filterLogic: string, filters: readonly Made[]): Promise<string[]> => {
      const rules = asks(
        'Say_More',
        {
          screens: step('Say_More', 'Find_The_Rule'),
          recordLookups: looksUp('Find_The_Rule', 'Lodge_It', 'Waiver_Rule__c', {
            filterLogic,
            filters: [{ field: 'Waiver_Kind__c', operator: 'EqualTo', value: valueOf('@kind') }, ...filters],
          }),
          variables: given('kind'),
        },
        '@kind',
      );
      const report = await madeReport(
        {
          ...files,
          ...objectFiles('Waiver_Rule__c', {
            Waiver_Kind__c: text,
            Amount_Band__c: text,
            Step_Active__c: { type: 'Checkbox', defaultValue: true },
          }),
          [flow('Ask_For_A_Waiver')]: rules,
        },
        [
          rowsOf('Waiver_Rule__c', [
            'Id,Name,Waiver_Kind__c,Amount_Band__c,Step_Active__c',
            'R1,First,Goodwill,Under_100,true',
            'R2,Second,Hardship,,true',
            'R3,Third,Courtesy,From_100,true',
            'R4,Fourth,Dismissed,Under_100,false',
          ]),
        ],
      );
      return startingAt(report, 'Ask_For_A_Waiver')
        .variants.map(({ path }) => path.join())
        .sort();
    };
    const isActive = { field: 'Step_Active__c', operator: 'EqualTo', value: { booleanValue: true } };
    const isUnder = filter('Amount_Band__c', 'Under_100');
    const isOpen = { field: 'Amount_Band__c', operator: 'IsNull', value: { booleanValue: true } };
    // An inactive row is found on no way.
    expect(await found('1 AND 2 AND (3 OR 4)', [isActive, isUnder, isOpen])).toEqual(['First', 'Second']);
    expect(await found('1 AND (2 OR 3)', [isActive, isUnder])).toEqual(['First', 'Fourth', 'Second', 'Third']);
    expect(await found('1 AND NOT(2)', [isActive])).toEqual(['Fourth']);
    // The same operators where every filter has to hold.
    expect(await found('and', [isOpen])).toEqual(['Second']);
    expect(await found('and', [filter('Amount_Band__c', 'Under_100', 'NotEqualTo')])).toEqual(['Second', 'Third']);
  });

  /** The flow that asks for the waiver keeps the rule on it, and another one goes through the steps of the rule. */
  const goesThrough = {
    ...files,
    ...objectFiles('Waiver__c', {
      Waiver_Stage__c: picklist(['Lodged', 'Upheld']),
      Waiver_Kind__c: text,
      Waiver_Rule__c: { type: 'Lookup', referenceTo: 'Waiver_Rule__c' },
      Current_Step__c: { type: 'Number', precision: 3, scale: 0 },
      Waiver_Team__c: text,
    }),
    [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
      screens: step('Say_More', 'Find_The_Rule', {
        fields: {
          name: 'kind',
          dataType: 'String',
          fieldText: 'Which kind?',
          fieldType: 'InputField',
          isRequired: true,
        },
      }),
      recordLookups: looksUp('Find_The_Rule', 'Lodge_It', 'Waiver_Rule__c', {
        filters: { field: 'Waiver_Kind__c', operator: 'EqualTo', value: valueOf('@kind') },
      }),
      recordCreates: step('Lodge_It', null, {
        object: 'Waiver__c',
        inputAssignments: [
          setTo('Waiver_Stage__c', 'Lodged'),
          setTo('Waiver_Kind__c', '@kind'),
          setTo('Waiver_Rule__c', '@Find_The_Rule.Id'),
          { field: 'Current_Step__c', value: { numberValue: 1 } },
        ],
      }),
    }),
    [flow('Waiver_Moves_On')]: flowOn(
      'Waiver__c',
      {
        filters: { field: 'Waiver_Stage__c', operator: 'EqualTo', value: valueOf('Lodged') },
        connector: to('Find_The_Step'),
      },
      {
        recordLookups: looksUp('Find_The_Step', 'Go_On', 'Waiver_Step__c', {
          filters: [
            { field: 'Waiver_Rule__c', operator: 'EqualTo', value: valueOf('@$Record.Waiver_Rule__c') },
            { field: 'Step_Order__c', operator: 'EqualTo', value: valueOf('@$Record.Current_Step__c') },
          ],
          sortField: 'Step_Order__c',
          sortOrder: 'Asc',
        }),
        recordUpdates: step('Go_On', null, {
          inputReference: '$Record',
          inputAssignments: setTo('Waiver_Team__c', '@Find_The_Step.Approver_Role__c'),
        }),
      },
    ),
  };
  const PLAIN = ['Id,Name,Waiver_Kind__c', 'R1,First,Goodwill', 'R3,Third,Hardship'];

  it('are put together across flows, by the row that the record keeps, and not by the step it is at', async () => {
    const report = await madeReport(goesThrough, [rowsOf('Waiver_Rule__c', PLAIN), rowsOf('Waiver_Step__c', STEPS)]);
    const { variants } = startingAt(report, 'Ask_For_A_Waiver');
    expect(shown(variants)).toEqual([
      [{ Waiver_Kind__c: 'Hardship' }, ['Dispute_Desk']],
      [{ Waiver_Kind__c: 'Goodwill' }, ['Waiver_Desk', 'Dispute_Desk']],
    ]);
  });

  it('are put together by an id that one export holds with 15 characters and another one with 18', async () => {
    const long = (line: string): string => line.replace(/\bR(\d)\b/, 'a0000000000000$1AAQ');
    const short = (line: string): string => line.replace(/\bR(\d)\b/, 'a0000000000000$1');
    const pathsOf = async (rules: readonly string[], steps: readonly string[]): Promise<string[][]> => {
      const rows = [rowsOf('Waiver_Rule__c', rules), rowsOf('Waiver_Step__c', steps)];
      const { variants } = startingAt(await madeReport(goesThrough, rows), 'Ask_For_A_Waiver');
      return variants.map(({ path }) => [...path]);
    };
    const whole = [['Dispute_Desk'], ['Waiver_Desk', 'Dispute_Desk']];
    expect(await pathsOf(PLAIN.map(long), STEPS.map(short))).toEqual(whole);
    expect(await pathsOf(PLAIN.map(short), STEPS.map(long))).toEqual(whole);
    // The case of the letters tells two ids apart.
    const other = STEPS.map((line) => short(line).replace('a000', 'A000'));
    expect(await pathsOf(PLAIN.map(long), other)).not.toEqual(whole);
  });

  it('leave out a row whose lookup leads to none that a file holds, and have an empty value where it is empty', async () => {
    const above = { Waiver_Kind__c: text, Waiver_Rule__c: { type: 'Lookup', referenceTo: 'Waiver_Rule__c' } };
    const through = asks(
      'Say_More',
      {
        screens: step('Say_More', 'Find_The_Rule'),
        recordLookups: looksUp('Find_The_Rule', 'Lodge_It', 'Waiver_Rule__c', {
          filters: { field: 'Waiver_Rule__r.Waiver_Kind__c', operator: 'EqualTo', value: valueOf('@kind') },
        }),
        variables: given('kind'),
      },
      '@kind',
    );
    const project = { ...files, ...objectFiles('Waiver_Rule__c', above), [flow('Ask_For_A_Waiver')]: through };
    const rules = ['Id,Name,Waiver_Kind__c,Waiver_Rule__c', 'R1,First,Goodwill,', 'R2,Second,,R1', 'R3,Third,,R9'];
    const { variants } = startingAt(await madeReport(project, [rowsOf('Waiver_Rule__c', rules)]), 'Ask_For_A_Waiver');
    expect(variants.map(({ selects }) => selects)).toEqual([{ Waiver_Kind__c: '' }, { Waiver_Kind__c: 'Goodwill' }]);
  });

  it('name no user, and are left out where no file has the rows', async () => {
    const users = STEPS.map((line) => line.replace(/(Waiver|Dispute)_Desk$/, 'someone@example.com'));
    const report = await madeReport(goesThrough, [rowsOf('Waiver_Rule__c', PLAIN), rowsOf('Waiver_Step__c', users)]);
    expect(shown(startingAt(report, 'Ask_For_A_Waiver').variants)).toEqual([
      [{ Waiver_Kind__c: 'Hardship' }, []],
      [{ Waiver_Kind__c: 'Goodwill' }, []],
    ]);
    expect(JSON.stringify(report)).not.toContain('example.com');
    expect(startingAt(await madeReport(goesThrough), 'Ask_For_A_Waiver').variants).toEqual([]);
  });
});

describe('outcomes from the row of a configuration object', () => {
  const text = { type: 'Text', length: 80 };
  const files = {
    ...PATH,
    ...objectFiles('Waiver__c', { Waiver_Stage__c: picklist(['Lodged', 'Upheld']), Waiver_Kind__c: text }),
    ...objectFiles('Waiver_Rule__c', { Waiver_Kind__c: text, Opening_Stage__c: text }),
    [flow('Waiver_Is_Opened')]: flowOn(
      'Waiver__c',
      { recordTriggerType: 'Create', connector: to('Look_The_Rule_Up') },
      {
        recordLookups: step('Look_The_Rule_Up', 'Set_The_Stage', {
          object: 'Waiver_Rule__c',
          getFirstRecordOnly: true,
          storeOutputAutomatically: true,
          filterLogic: 'and',
          filters: { field: 'Waiver_Kind__c', operator: 'EqualTo', value: valueOf('@$Record.Waiver_Kind__c') },
        }),
        recordUpdates: step('Set_The_Stage', null, {
          inputReference: '$Record',
          inputAssignments: { field: 'Waiver_Stage__c', value: valueOf('@Look_The_Rule_Up.Opening_Stage__c') },
        }),
      },
    ),
  };
  const outcomesWith = async (configuration: Manifest['configuration']): Promise<(string | null)[]> =>
    valuesOf(startingAt(await madeReport(files, configuration), 'Waiver_Is_Opened'));

  it('are the values the exported rows hold', async () => {
    const rows = ['Id,Name,Waiver_Kind__c,Opening_Stage__c', 'R1,First,Goodwill,Upheld', 'R2,Second,Hardship,Lodged'];
    expect(await outcomesWith([rowsOf('Waiver_Rule__c', rows)])).toEqual(['Lodged', 'Upheld']);
  });

  it('have no known value where no file has the rows', async () => {
    expect(await outcomesWith([])).toEqual([null]);
  });

  it('are named without the white space around them, and white space alone is none', async () => {
    const rows = ['Id,Name,Waiver_Kind__c,Opening_Stage__c', 'R1,First,Goodwill,  ', 'R2,Second,Hardship, Lodged '];
    expect(await outcomesWith([rowsOf('Waiver_Rule__c', rows)])).toEqual(['Lodged']);
  });
});
