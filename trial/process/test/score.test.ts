/**
 * The scorer on reports made by hand. Each test says the numbers in its name or beside them, and they were worked out
 * by hand from the rules 1 to 6 of the plan, not taken from the output.
 */
import { describe, expect, it } from 'vitest';
import { readAnswerKey, type AnswerKey } from '../src/answer-key.ts';
import { labelKey, meansComponent } from '../src/names.ts';
import { START_KINDS, type ProcessReport } from '../src/report.ts';
import { score } from '../src/score.ts';
import { keyOf, listed, reportOf, start, variant } from './helpers.ts';

const UPHELD = 'Waiver__c.Waiver_Stage__c=Upheld';
const TURNED_DOWN = 'Waiver__c.Waiver_Stage__c=Turned_Down';
const ASK = start('screen-flow', 'Flow:ask_for_a_waiver');

/** The four variants of a waiver, as the rows of the export files give them. */
const FOUR = [
  variant('a', { Waiver_Kind__c: 'Goodwill', Amount_Band__c: 'Under_100' }, ['Billing_Lead']),
  variant('b', { Waiver_Kind__c: 'Goodwill', Amount_Band__c: 'From_100' }, ['Billing_Controller']),
  variant('c', { Waiver_Kind__c: 'Hardship', Amount_Band__c: 'Under_100' }, ['Billing_Lead']),
  variant('d', { Waiver_Kind__c: 'Hardship', Amount_Band__c: 'From_100' }, ['Billing_Lead', 'Billing_Controller']),
];

const WAIVER = listed({
  key: 'waiver',
  mainRecord: 'Waiver__c',
  starts: [ASK],
  outcomes: [UPHELD, TURNED_DOWN],
  variants: FOUR,
});

/** A key of processes on `Waiver__c`, each with the lines of YAML that a test is about. */
const keyWith = (...processes: string[]): AnswerKey =>
  readAnswerKey(
    'key.yaml',
    [
      'version: 1',
      'project: by-hand',
      'processes:',
      ...processes.map((lines, index) =>
        [`- id: P${String(index + 1)}`, '  name: A process', '  family: other', '  source: read by hand', lines].join(
          '\n',
        ),
      ),
    ].join('\n'),
  ).key;

const START = '  starts: [{ where: Ask_For_A_Waiver, kind: screen-flow }]';
const ON_WAIVER = '  main_record: Waiver__c';
const NO_OUTCOME = '  outcomes: []';
const ONE_PATH = '  variants: { count: 0 }';
const ends = (...values: string[]): string =>
  [
    '  outcomes:',
    ...values.map(
      (value) => `  - { name: ${value}, proof: { object: Waiver__c, field: Waiver_Stage__c, value: ${value} } }`,
    ),
  ].join('\n');

/** The score in few words: for each process of the key what matches it and its variants, then what is left over. */
function scored(key: AnswerKey, report: ProcessReport) {
  const { processes, splits, merges } = score(key, report);
  return {
    found: Object.fromEntries(processes.map(({ process, listed: match }) => [process.id, match?.key ?? null])),
    variants: processes.map(({ foundWrittenOut, foundByNumber, beyond }) => [
      foundWrittenOut.size,
      foundByNumber,
      beyond,
    ]),
    splits: splits.map(({ listed: left, process }) => `${left.key} of ${process.id}`),
    merges: merges.map(({ process, listed: into }) => `${process.id} into ${into.key}`),
  };
}

describe('rule 1, a match', () => {
  it('finds both processes and all four variants of the waiver project in a report that holds them', () => {
    const dispute = listed({
      key: 'dispute',
      mainRecord: 'Dispute__c',
      starts: [start('page', 'ApexPage:lodge_a_dispute')],
      outcomes: ['Dispute__c.Dispute_Status__c=Upheld'],
    });
    // P1: goodwill under 100 and hardship from 100 are written out, the two others count by number. P2 has none.
    expect(scored(keyOf('waiver-sfdx'), reportOf([WAIVER, dispute]))).toEqual({
      found: { P1: 'waiver', P2: 'dispute' },
      variants: [
        [2, 2, 0],
        [0, 0, 0],
      ],
      splits: [],
      merges: [],
    });
  });

  it('takes a start alone or an outcome alone, and nothing on another main record', () => {
    const key = keyWith([START, ON_WAIVER, ends('Upheld'), ONE_PATH].join('\n'));
    const byStart = listed({ key: 'x', mainRecord: 'Waiver__c', starts: [ASK] });
    const byOutcome = listed({ key: 'x', mainRecord: 'Waiver__c', outcomes: [UPHELD] });
    const neither = listed({ key: 'x', mainRecord: 'Waiver__c', outcomes: [TURNED_DOWN] });
    const elsewhere = listed({ key: 'x', mainRecord: 'Dispute__c', starts: [ASK], outcomes: [UPHELD] });
    expect(scored(key, reportOf([byStart])).found).toEqual({ P1: 'x' });
    expect(scored(key, reportOf([byOutcome])).found).toEqual({ P1: 'x' });
    expect(scored(key, reportOf([neither])).found).toEqual({ P1: null });
    expect(scored(key, reportOf([elsewhere])).found).toEqual({ P1: null });
  });

  it('never shares an outcome in words, nor one whose value is no literal', () => {
    const key = keyWith(
      [START, ON_WAIVER, "  outcomes: [{ name: told, proof: { words: 'Upheld' } }]", ONE_PATH].join('\n'),
      ['  starts: []', ON_WAIVER, ends('Upheld'), ONE_PATH].join('\n'),
    );
    const report = reportOf([listed({ key: 'x', mainRecord: 'Waiver__c', outcomes: ['Waiver__c.Waiver_Stage__c='] })]);
    expect(scored(key, report).found).toEqual({ P1: null, P2: null });
    // With its start, the first process is found all the same. It holds none of its outcomes in a field.
    const started = score(key, reportOf([listed({ key: 'x', mainRecord: 'Waiver__c', starts: [ASK] })]));
    expect(started.processes[0]?.listed?.key).toBe('x');
    expect(started.processes[0]?.outcomesHeld).toBe(0);
  });

  it('never shares a start outside the org, so its process is matched by its outcomes', () => {
    const outside = '  starts: [{ who: a customer, where: Ask_For_A_Waiver, kind: outside }]';
    const key = keyWith([outside, ON_WAIVER, ends('Upheld'), ONE_PATH].join('\n'));
    expect(scored(key, reportOf([listed({ key: 'x', mainRecord: 'Waiver__c', starts: [ASK] })])).found).toEqual({
      P1: null,
    });
    expect(scored(key, reportOf([WAIVER])).found).toEqual({ P1: 'waiver' });
  });

  it('compares names without regard to case, and by label', () => {
    const key = keyWith(
      [
        '  starts: [{ where: ask for a WAIVER, kind: screen-flow }]',
        '  main_record: waiver',
        '  outcomes: [{ name: up, proof: { object: WAIVER__C, field: waiver stage, value: upheld in FULL } }]',
        '  variants:',
        '    count: 1',
        '    written_out: [{ id: V1, name: one, selects: { waiver kind: GOODWILL, AMOUNT_BAND__C: under 100 } }]',
      ].join('\n'),
    );
    const report = reportOf([{ ...WAIVER, variants: FOUR.slice(0, 1) }], {
      labels: {
        [labelKey('Flow', 'Ask_For_A_Waiver')]: 'Ask for a waiver',
        [labelKey('CustomObject', 'Waiver__c')]: 'Waiver',
        [labelKey('CustomField', 'Waiver__c.Waiver_Stage__c')]: 'Waiver Stage',
        [labelKey('CustomField', 'Waiver__c.Waiver_Stage__c', 'Upheld')]: 'Upheld in full',
        [labelKey('CustomField', 'Waiver__c.Waiver_Kind__c')]: 'Waiver Kind',
        [labelKey('CustomField', 'Waiver__c.Amount_Band__c', 'Under_100')]: 'Under 100',
      },
    });
    const { processes } = score(key, report);
    // One start, one outcome and one variant are shared, each through a label or another case.
    expect(processes[0]?.listed?.key).toBe('waiver');
    expect(processes[0]?.outcomesHeld).toBe(1);
    expect(processes[0]?.foundWrittenOut.size).toBe(1);
    // Without the labels only the object of the outcome is known, and its main record is not.
    expect(scored(key, { ...report, labels: {} }).found).toEqual({ P1: null });
  });

  it('knows an approval process and a workflow rule without the object in front of their names', () => {
    const key = keyWith(
      ['  starts: [{ where: Dispute_Desk, kind: button }]', '  main_record: Dispute__c', NO_OUTCOME, ONE_PATH].join(
        '\n',
      ),
      [
        '  starts: [{ where: Dispute__c.Dispute_Goes_Quiet, kind: record-change }]',
        ON_WAIVER,
        NO_OUTCOME,
        ONE_PATH,
      ].join('\n'),
    );
    const report = reportOf([
      listed({
        key: 'x',
        mainRecord: 'Dispute__c',
        starts: [start('button', 'ApprovalProcess:dispute__c.dispute_desk')],
      }),
      listed({
        key: 'y',
        mainRecord: 'Waiver__c',
        starts: [start('record-change', 'WorkflowRule:dispute__c.dispute_goes_quiet')],
      }),
    ]);
    expect(scored(key, report).found).toEqual({ P1: 'x', P2: 'y' });
  });

  it('compares a component and not its name alone: a page is not the class of the same name', () => {
    const lines = (kind: string): string =>
      [`  starts: [{ where: LodgeADispute, kind: ${kind} }]`, ON_WAIVER, NO_OUTCOME, ONE_PATH].join('\n');
    const report = reportOf([
      listed({ key: 'class', mainRecord: 'Waiver__c', starts: [start('api', 'ApexClass:lodgeadispute')] }),
      listed({ key: 'page', mainRecord: 'Waiver__c', starts: [start('page', 'ApexPage:lodgeadispute')] }),
    ]);
    expect(scored(keyWith(lines('page')), report)).toMatchObject({ found: { P1: 'page' }, splits: [] });
    expect(scored(keyWith(lines('api')), report)).toMatchObject({ found: { P1: 'class' }, splits: [] });
    // Nothing of the report is a flow or a component.
    expect(scored(keyWith(lines('screen-flow')), report).found).toEqual({ P1: null });
    expect(scored(keyWith(lines('component')), report).found).toEqual({ P1: null });
  });

  it('knows the types that can stand behind each kind of start', () => {
    const types = [
      'ApexClass',
      'ApexPage',
      'ApexTrigger',
      'ApprovalProcess',
      'AssignmentRule',
      'AuraDefinitionBundle',
      'EscalationRule',
      'Flow',
      'LightningComponentBundle',
      'QuickAction',
      'WebLink',
      'WorkflowRule',
    ];
    const behind = START_KINDS.map((kind) => [
      kind,
      types.filter((type) => meansComponent('Sweep', `${type}:sweep`, {}, kind)).join(' '),
    ]);
    expect(Object.fromEntries(behind)).toEqual({
      'screen-flow': 'Flow',
      component: 'AuraDefinitionBundle LightningComponentBundle',
      page: 'ApexPage',
      api: 'ApexClass',
      'record-change': 'ApexTrigger AssignmentRule EscalationRule Flow WorkflowRule',
      button:
        'ApexClass ApexPage ApprovalProcess AuraDefinitionBundle Flow LightningComponentBundle QuickAction WebLink',
      schedule: 'ApexClass EscalationRule Flow WorkflowRule',
    });
  });
});

describe('rule 2, one for one', () => {
  it('counts a split: two listed for one of the key, and the one with more outcomes matches', () => {
    const byStart = listed({ key: 'a', mainRecord: 'Waiver__c', starts: [ASK], outcomes: [UPHELD], variants: FOUR });
    const byOutcomes = listed({ key: 'b', mainRecord: 'Waiver__c', outcomes: [UPHELD, TURNED_DOWN] });
    // 1 of 2 processes is found, and none of the 4 variants: they stand at the listed process that is left over.
    expect(scored(keyOf('waiver-sfdx'), reportOf([byStart, byOutcomes]))).toEqual({
      found: { P1: 'b', P2: null },
      variants: [
        [0, 0, 0],
        [0, 0, 0],
      ],
      splits: ['a of P1'],
      merges: [],
    });
  });

  it('counts a merge: one listed for two of the key, and the second is not found', () => {
    const key = keyWith(
      [START, ON_WAIVER, ends('Upheld', 'Turned_Down'), '  variants: { count: 1 }'].join('\n'),
      ['  starts: []', ON_WAIVER, ends('Upheld'), '  variants: { count: 2 }'].join('\n'),
    );
    // The listed process shares 2 outcomes with P1 and 1 with P2. Its 4 variants are 3 beyond the count of P1.
    expect(scored(key, reportOf([WAIVER]))).toEqual({
      found: { P1: 'waiver', P2: null },
      variants: [
        [0, 1, 3],
        [0, 0, 0],
      ],
      splits: [],
      merges: ['P2 into waiver'],
    });
  });

  it('takes the most starts where the outcomes are equal, then the key that sorts first', () => {
    const key = keyWith([START, ON_WAIVER, ends('Upheld'), ONE_PATH].join('\n'));
    const one = (name: string, starts = false) =>
      listed({ key: name, mainRecord: 'Waiver__c', outcomes: [UPHELD], starts: starts ? [ASK] : [] });
    expect(scored(key, reportOf([one('a'), one('b', true)]))).toMatchObject({
      found: { P1: 'b' },
      splits: ['a of P1'],
    });
    expect(scored(key, reportOf([one('b'), one('a')]))).toMatchObject({ found: { P1: 'a' }, splits: ['b of P1'] });
  });

  it('takes the id that sorts first where one listed process fits two of the key equally', () => {
    const same = [START, ON_WAIVER, ends('Upheld'), ONE_PATH].join('\n');
    const key = keyWith(same, same);
    // The key gives P2 before P1, so the order of the file does not decide.
    const turned: AnswerKey = { ...key, processes: [...key.processes].reverse() };
    const report = reportOf([listed({ key: 'x', mainRecord: 'Waiver__c', starts: [ASK], outcomes: [UPHELD] })]);
    for (const one of [key, turned]) {
      expect(scored(one, report)).toMatchObject({ found: { P1: 'x', P2: null }, merges: ['P2 into x'] });
    }
  });

  it('gives a process the next best where the best matches another one better', () => {
    const key = keyWith(
      ['  starts: []', ON_WAIVER, ends('Upheld'), ONE_PATH].join('\n'),
      ['  starts: []', ON_WAIVER, ends('Upheld', 'Turned_Down'), ONE_PATH].join('\n'),
    );
    // `a` sorts first for P1, and shares 2 outcomes with P2. So P1 gets `b`, and nothing is left over.
    const report = reportOf([
      listed({ key: 'a', mainRecord: 'Waiver__c', outcomes: [UPHELD, TURNED_DOWN] }),
      listed({ key: 'b', mainRecord: 'Waiver__c', outcomes: [UPHELD] }),
    ]);
    expect(scored(key, report)).toMatchObject({ found: { P1: 'b', P2: 'a' }, splits: [], merges: [] });
    // It is told that P1 did not get its first choice. The match of P2 is the best of both of its sides.
    const later = (listing: ProcessReport): string[] =>
      score(key, listing).notFirstChoice.map(({ process, listed: match }) => `${process.id} ${match.key}`);
    expect(later(report)).toEqual(['P1 b']);
    // Now the best of `b` is P2 as well. A match that is the second choice of both of its sides counts once.
    const both = reportOf(report.processes.map((one) => ({ ...one, outcomes: report.processes[0]?.outcomes ?? [] })));
    expect(scored(key, both).found).toEqual({ P1: 'b', P2: 'a' });
    expect(later(both)).toEqual(['P1 b']);
    // Alone, each match is the first choice.
    expect(later(reportOf(report.processes.slice(0, 1)))).toEqual([]);
  });

  it('counts a component that two roles start at, and an outcome that is given twice, once', () => {
    const twice = keyWith(
      [
        '  starts:',
        '  - { who: Billing_Lead, where: Ask_For_A_Waiver, kind: screen-flow }',
        '  - { who: Billing_Clerk, where: ask_for_a_waiver, kind: screen-flow }',
        ON_WAIVER,
        ends('Upheld', 'upheld'),
        ONE_PATH,
      ].join('\n'),
    );
    const pair = score(twice, reportOf([WAIVER, { ...WAIVER, key: 'z' }])).splits[0];
    expect([pair?.outcomes, pair?.starts]).toEqual([1, 1]);
  });

  it('counts what the listed process holds: a name and its label are one start, and a value and its label one', () => {
    const key = keyWith(
      [
        '  starts:',
        '  - { where: Ask_For_A_Waiver, kind: screen-flow }',
        '  - { where: Ask for a waiver, kind: screen-flow }',
        ON_WAIVER,
        '  outcomes:',
        '  - { name: a, proof: { object: Waiver__c, field: Waiver_Stage__c, value: Upheld } }',
        '  - { name: b, proof: { object: Waiver__c, field: Waiver_Stage__c, value: Upheld in full } }',
        '  - { name: c, proof: { object: Waiver__c, field: Waiver_Stage__c, value: Turned_Down } }',
        ONE_PATH,
      ].join('\n'),
    );
    const labels = {
      [labelKey('Flow', 'Ask_For_A_Waiver')]: 'Ask for a waiver',
      [labelKey('CustomField', 'Waiver__c.Waiver_Stage__c', 'Upheld')]: 'Upheld in full',
    };
    const down = listed({ key: 'a', mainRecord: 'Waiver__c', starts: [ASK], outcomes: [TURNED_DOWN] });
    // It names the flow under two kinds of start, and its outcome twice.
    const flow = [ASK, start('record-change', ASK.component)];
    const up = listed({ key: 'b', mainRecord: 'Waiver__c', starts: flow, outcomes: [UPHELD, UPHELD] });
    // Each shares 1 outcome and 1 start, so the key that sorts first decides. `Upheld` counted twice would give `b`.
    const found = score(key, reportOf([down, up], { labels }));
    expect(found.processes[0]?.listed?.key).toBe('a');
    expect(found.splits.map(({ outcomes, starts }) => [outcomes, starts])).toEqual([[1, 1]]);
    expect(score(key, reportOf([up], { labels })).processes[0]?.outcomesHeld).toBe(1);
  });

  it('counts one start of the key once, also where it can mean two components', () => {
    const key = keyWith(
      ['  starts: [{ where: Dispute_Desk, kind: button }]', ON_WAIVER, NO_OUTCOME, ONE_PATH].join('\n'),
    );
    const starts = [start('button', 'ApprovalProcess:dispute__c.dispute_desk'), start('button', 'Flow:dispute_desk')];
    const report = reportOf([
      listed({ key: 'a', mainRecord: 'Waiver__c', starts: starts.slice(0, 1) }),
      listed({ key: 'b', mainRecord: 'Waiver__c', starts }),
    ]);
    expect(scored(key, report)).toMatchObject({ found: { P1: 'a' }, splits: ['b of P1'] });
  });
});

describe('rules 4 and 5, the variants', () => {
  const variants = (count: number, ...writtenOut: string[]): string =>
    ['  variants:', `    count: ${String(count)}`, '    written_out:', ...writtenOut.map((one) => `    - ${one}`)].join(
      '\n',
    );
  const found = (lines: string, variantsListed = FOUR, labels: Record<string, string> = {}) =>
    scored(
      keyWith([START, ON_WAIVER, NO_OUTCOME, lines].join('\n')),
      reportOf([{ ...WAIVER, variants: variantsListed }], { labels }),
    ).variants[0];

  it('reports the variants beyond the count of the key, and adds none of them', () => {
    const more = [5, 6, 7].map((number) => variant(`v${String(number)}`, { Waiver_Kind__c: `Kind ${String(number)}` }));
    // 7 are listed and the key counts 4: 2 written out, 2 by number, 3 beyond.
    expect(scored(keyOf('waiver-sfdx'), reportOf([{ ...WAIVER, variants: [...FOUR, ...more] }])).variants[0]).toEqual([
      2, 2, 3,
    ]);
    // Neither of the written-out ones is among these 3, so only the 2 that are not written out are covered.
    expect(scored(keyOf('waiver-sfdx'), reportOf([{ ...WAIVER, variants: more }])).variants[0]).toEqual([0, 2, 0]);
  });

  it('counts no variant for a process with the count 0, and every listed one is beyond it', () => {
    expect(found(ONE_PATH)).toEqual([0, 0, 4]);
    expect(found(ONE_PATH, [])).toEqual([0, 0, 0]);
  });

  it('matches a variant by its path in the same order, where the key gives no selecting values', () => {
    expect(found(variants(1, '{ id: V1, name: both, path: [billing_lead, Billing_Controller] }'))).toEqual([1, 0, 3]);
    expect(found(variants(1, '{ id: V1, name: turned, path: [Billing_Controller, Billing_Lead] }'))).toEqual([0, 0, 3]);
    // Two with the same path need two listed ones. `a` and `c` have it, so a third is not found.
    const lead = (id: string): string => `{ id: ${id}, name: lead, path: [Billing_Lead] }`;
    expect(found(variants(3, lead('V1'), lead('V2'), lead('V3')))).toEqual([2, 0, 1]);
  });

  it('goes by the selecting values alone where the key gives them, whatever the path', () => {
    const selects = 'selects: { Waiver_Kind__c: Goodwill, Amount_Band__c: Under_100 }';
    expect(found(variants(1, `{ id: V1, name: one, ${selects}, path: [Billing_Controller] }`))).toEqual([1, 0, 3]);
  });

  it('wants the same selecting values, no more and no fewer', () => {
    // One value of two: none is the same. 4 are listed, and the one variant of the key is written out.
    expect(found(variants(1, '{ id: V1, name: one, selects: { Waiver_Kind__c: Goodwill } }'))).toEqual([0, 0, 3]);
  });

  it('takes a field with its object in front as the field, and each way to write a record type as one', () => {
    const withObject = '{ id: V1, name: one, selects: { waiver__c.Waiver_Kind__c: Goodwill } }';
    expect(found(variants(1, withObject), [variant('a', { Waiver_Kind__c: 'Goodwill' })])).toEqual([1, 0, 0]);
    const recordType = '{ id: V1, name: one, selects: { RecordType: Courtesy } }';
    expect(found(variants(1, recordType), [variant('a', { 'RecordType.DeveloperName': 'Courtesy' })])).toEqual([
      1, 0, 0,
    ]);
    const other = '{ id: V1, name: one, selects: { Dispute__c.Dispute_Status__c: Lodged } }';
    expect(found(variants(1, other), [variant('a', { Dispute_Status__c: 'Lodged' })])).toEqual([0, 0, 0]);
    expect(found(variants(1, other), [variant('a', { 'Dispute__c.Dispute_Status__c': 'Lodged' })])).toEqual([1, 0, 0]);
  });

  it('knows a record type by its label, which stands under the key of the record type', () => {
    const labels = { 'RecordType:waiver__c.courtesy': 'By courtesy' };
    const byLabel = '{ id: V1, name: one, selects: { RecordType: by COURTESY } }';
    const courtesy = [variant('a', { 'RecordType.DeveloperName': 'Courtesy' })];
    expect(found(variants(1, byLabel), courtesy, labels)).toEqual([1, 0, 0]);
    expect(found(variants(1, byLabel), courtesy)).toEqual([0, 0, 0]);
    // The record type of another object has its label there, and the main record is no way to it.
    const other = '{ id: V1, name: one, selects: { Dispute__c.RecordTypeId: by courtesy } }';
    const otherCourtesy = [variant('a', { 'Dispute__c.RecordType.DeveloperName': 'Courtesy' })];
    expect(found(variants(1, other), otherCourtesy, labels)).toEqual([0, 0, 0]);
    expect(found(variants(1, other), otherCourtesy, { 'RecordType:dispute__c.courtesy': 'By courtesy' })).toEqual([
      1, 0, 0,
    ]);
  });

  it('finds as many written-out variants as can be, in whatever order the key and the report give them', () => {
    const lead = '{ id: V1, name: by path, path: [Billing_Lead] }';
    const goodwill = '{ id: V2, name: by value, selects: { Waiver_Kind__c: Goodwill } }';
    const both = (first: Record<string, string>, second: Record<string, string>, path: string) => [
      variant('a', first, ['Billing_Lead']),
      variant('b', second, [path]),
    ];
    const cases = [
      // V1 fits both and V2 only one of them.
      both({ Waiver_Kind__c: 'Goodwill' }, { Waiver_Kind__c: 'Hardship' }, 'Billing_Lead'),
      // V2 fits both and V1 only one of them, so to give out the selecting values first would not be enough.
      both({ Waiver_Kind__c: 'Goodwill' }, { Waiver_Kind__c: 'Goodwill' }, 'Billing_Controller'),
    ];
    for (const list of cases) {
      for (const named of [
        [lead, goodwill],
        [goodwill, lead],
      ]) {
        expect(found(variants(2, ...named), list)).toEqual([2, 0, 0]);
        expect(found(variants(2, ...named), [...list].reverse())).toEqual([2, 0, 0]);
      }
    }
  });

  it('takes a blank value for a blank value, and for no other', () => {
    const blank = "{ id: V1, name: every amount, selects: { Waiver_Kind__c: Goodwill, Amount_Band__c: '' } }";
    const every = variant('a', { Waiver_Kind__c: 'Goodwill', Amount_Band__c: '' });
    expect(found(variants(1, blank), [every])).toEqual([1, 0, 0]);
    expect(found(variants(1, blank))).toEqual([0, 0, 3]);
    const goodwill = '{ id: V1, name: one, selects: { Waiver_Kind__c: Goodwill } }';
    expect(found(variants(1, goodwill), [every])).toEqual([0, 0, 0]);
  });

  it('takes a value that no key can hold, such as one with a line end, as its text', () => {
    const lines = '{ id: V1, name: one, selects: { Waiver_Kind__c: "Goodwill\\nor hardship" } }';
    expect(found(variants(1, lines), [variant('a', { Waiver_Kind__c: 'goodwill\nor hardship' })])).toEqual([1, 0, 0]);
    expect(found(variants(1, lines), [variant('a', { Waiver_Kind__c: 'other\nlines' })])).toEqual([0, 0, 0]);
    const path = '{ id: V1, name: one, path: ["Billing\\nLead"] }';
    expect(found(variants(1, path), [variant('a', {}, ['Billing\nLead'])])).toEqual([1, 0, 0]);
  });

  it('does not take one listed value for two fields of the key', () => {
    // By its label the second field is the first one again, and the band of the listed variant is another one.
    const twice = '{ id: V1, name: one, selects: { Waiver_Kind__c: Goodwill, Kind: Goodwill } }';
    const labels = { [labelKey('CustomField', 'Waiver__c.Waiver_Kind__c')]: 'Kind' };
    expect(found(variants(1, twice), FOUR, labels)).toEqual([0, 0, 3]);
  });

  it('counts a variant that is listed several times once', () => {
    const goodwill = (key: string) => variant(key, { Waiver_Kind__c: 'Goodwill' }, ['Billing_Lead']);
    const four = '  variants: { count: 4 }';
    // By the key, and by the selecting values with the path, in whatever order and case.
    expect(found(four, ['a', 'a', 'A', 'a'].map(goodwill))).toEqual([0, 1, 0]);
    expect(found(four, ['a', 'b', 'c', 'd'].map(goodwill))).toEqual([0, 1, 0]);
    const turned = variant('e', { Amount_Band__c: 'under_100', Waiver_Kind__c: 'GOODWILL' }, ['Billing_Lead']);
    expect(found(four, [...FOUR, turned])).toEqual([0, 4, 0]);
    // The count of the key is 0, so what is beyond it are the variants, each once.
    expect(found(ONE_PATH, ['a', 'b'].map(goodwill))).toEqual([0, 0, 1]);
    // Two without selecting values are told apart by their keys, and two paths of one value are two variants.
    expect(
      found(
        four,
        ['a', 'b'].map((key) => variant(key, {}, ['Billing_Lead'])),
      ),
    ).toEqual([0, 2, 0]);
    expect(found(four, [goodwill('a'), variant('b', { Waiver_Kind__c: 'Goodwill' }, [])])).toEqual([0, 2, 0]);
  });

  it('counts a variant that has only a name by number', () => {
    expect(found(variants(2, '{ id: V1, name: one }'), FOUR.slice(0, 1))).toEqual([0, 1, 0]);
  });
});
