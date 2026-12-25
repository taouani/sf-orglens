/** The readers of a key, a manifest, a report and a CSV file: what they give, and what they say is wrong. */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readAnswerKey } from '../src/answer-key.ts';
import { readCsv, writeCsv } from '../src/csv.ts';
import { readManifest } from '../src/manifest.ts';
import { readReport, type ProcessReport } from '../src/report.ts';
import { score } from '../src/score.ts';
import { keyOf, keyPath, listed, remove, reportOf, temporaryFolder, variant } from './helpers.ts';

/** The message a reader throws, line by line. */
function problems(read: () => unknown): string[] {
  try {
    read();
  } catch (error) {
    return (error as Error).message.split('\n');
  }
  return [];
}

describe('the reader of a key', () => {
  it('reads both keys of the development data without a note', () => {
    for (const project of ['waiver-sfdx', 'billing-sfdx'] as const) {
      const { key, notes } = readAnswerKey(project, readFileSync(keyPath(project), 'utf8'));
      expect(key.project).toBe(project);
      expect(notes).toEqual([]);
    }
    expect(keyOf('waiver-sfdx').processes.map(({ id, variantCount }) => [id, variantCount])).toEqual([
      ['P1', 4],
      ['P2', 0],
    ]);
    expect(keyOf('billing-sfdx').processes.map(({ id, variantCount }) => [id, variantCount])).toEqual([
      ['P1', 2],
      ['P2', 0],
      ['P3', 3],
      ['P4', 0],
    ]);
  });

  it('keeps every value as the file writes it', () => {
    const { key } = readAnswerKey(
      'key.yaml',
      `version: 1
project: by-hand
processes:
  - id: P1
    family: care
    name: No
    source: documentation
    starts: []
    main_record: Dispute__c
    outcomes: [{ name: one, proof: { object: Dispute__c, field: Step_Order__c, value: 1.0 } }]
    variants: { count: 0 }
`,
    );
    expect(key.processes[0]?.name).toBe('No');
    expect(key.processes[0]?.outcomes[0]?.proof).toEqual({
      object: 'Dispute__c',
      field: 'Step_Order__c',
      value: '1.0',
    });
  });

  it('says everything that is wrong, each with its line', () => {
    const text = `version: 2
project: by-hand
processes:
  - id: P1
    family: aproval
    name: One
    source: documentation
    start: []
    main_record: Waiver__c
    outcomes: [{ name: up, proof: { object: Waiver__c, value: Upheld } }]
    variants:
      count: 1
      written_out:
        - { id: P1, name: a, path: [Billing_Lead] }
        - { id: V2, name: b, selects: [Goodwill] }
`;
    expect(problems(() => readAnswerKey('key.yaml', text))).toEqual([
      'key.yaml has 8 problems.',
      '  line 1: version: Expected the version 1.',
      '  line 8: processes[0].start: Unknown field. Known are id, family, name, source, starts, main_record, outcomes, variants, roles.',
      '  line 4: processes[0]: The field "starts" is missing.',
      '  line 14: processes[0].variants.written_out[0].id: The id "P1" is given twice.',
      '  line 15: processes[0].variants.written_out[1].selects: Expected a mapping of names to values.',
      '  line 12: processes[0].variants: 2 variants are written out, and "count" is 1.',
      '  line 10: processes[0].outcomes[0].proof: The field "field" is missing.',
      '  line 5: processes[0].family: "aproval" is none of approval, care, other.',
    ]);
  });

  it('notes what may not be meant', () => {
    const { key, notes } = readAnswerKey(
      'key.yaml',
      `version: 1
project: by-hand
processes:
  - id: P1
    family: care
    name: One
    source: documentation
    starts: [{ who: a customer, where: a call, kind: outside }]
    main_record: Dispute__c
    outcomes: [{ name: told, proof: { words: the customer is told } }]
    variants: { count: 2, written_out: [{ id: V1, name: a }] }
  - id: P2
    family: care
    name: Two
    source: documentation
    starts: [{ where: Waiver_Sweep, kind: schedule }]
    main_record: Waiver__c
    outcomes: []
    variants: { count: 0 }
not_processes: [{ what: waiver_sweep, why: housekeeping }]
`,
    );
    expect(key.processes[0]?.writtenOut).toEqual([]);
    expect(notes).toEqual([
      'V1 has neither "selects" nor "path". It counts by number, as one that is not written out.',
      'P1 has no start inside the org and no outcome in a field, so no listed process can match it.',
      'P2 starts at Waiver_Sweep, and "not_processes" names waiver_sweep. A listed process that starts at a component of that name is judged as not recognised.',
    ]);
  });

  /** A key with one process on `Waiver__c`, from the lines a test is about. */
  const keyText = (starts: string, outcomes: string, variants: string, notProcesses = ''): string => `version: 1
project: by-hand
processes:
  - id: P1
    family: care
    name: One
    source: documentation
    starts: [${starts}]
    main_record: Waiver__c
    outcomes: [${outcomes}]
    variants: { count: 1, written_out: [{ id: V1, name: a, ${variants} }] }
not_processes: [${notProcesses}]
`;
  const START = '{ where: Ask_For_A_Waiver, kind: screen-flow }';

  it('notes an entry of "not_processes" that can mean the component of a start, with or without its object', () => {
    const conflicts = (start: string, what: string): number =>
      readAnswerKey('key.yaml', keyText(start, '', 'path: [Billing_Lead]', `{ what: ${what}, why: no process }`)).notes
        .length;
    const desk = '{ where: Dispute_Desk, kind: button }';
    const ofDispute = '{ where: Dispute__c.Dispute_Desk, kind: button }';
    expect(conflicts(desk, 'Dispute__c.Dispute_Desk')).toBe(1);
    expect(conflicts(ofDispute, 'dispute_desk')).toBe(1);
    expect(conflicts(ofDispute, 'Dispute__c.Dispute_Desk')).toBe(1);
    // An approval process of another object is another component. So is a start in words.
    expect(conflicts(ofDispute, 'Waiver__c.Dispute_Desk')).toBe(0);
    expect(conflicts(`${START}, { where: Dispute_Desk, kind: outside }`, 'Dispute_Desk')).toBe(0);
  });

  it('refuses a variant that names one field twice', () => {
    const twice = (selects: string): string[] =>
      problems(() => readAnswerKey('key.yaml', keyText(START, '', `selects: { ${selects} }`))).slice(1);
    expect(twice('Waiver_Kind__c: Goodwill, waiver__c.WAIVER_KIND__c: Hardship')).toEqual([
      '  line 11: processes[0].variants.written_out[0].selects.waiver__c.WAIVER_KIND__c: The variant names the field waiver__c.WAIVER_KIND__c twice.',
    ]);
    expect(twice('RecordType: Courtesy, Waiver__c.RecordType.DeveloperName: Goodwill')).toHaveLength(1);
    expect(twice('Waiver_Kind__c: Goodwill, Dispute__c.Waiver_Kind__c: Hardship')).toEqual([]);
  });

  it('takes a blank selecting value, and no blank value of a proof', () => {
    const { key, notes } = readAnswerKey('key.yaml', keyText(START, '', "selects: { Amount_Band__c: '' }"));
    expect(key.processes[0]?.writtenOut[0]?.selects).toEqual([['Amount_Band__c', '']]);
    expect(notes).toEqual([]);
    const proof = "{ name: up, proof: { object: Waiver__c, field: Waiver_Stage__c, value: '' } }";
    expect(problems(() => readAnswerKey('key.yaml', keyText(START, proof, 'path: [Billing_Lead]')))[1]).toBe(
      '  line 10: processes[0].outcomes[0].proof.value: Expected a text that is not empty.',
    );
  });

  it('compares a value without quotes as the text a file would hold', () => {
    const proof = (value: string): string =>
      `{ name: up, proof: { object: Waiver__c, field: Waiver_Stage__c, value: ${value} } }`;
    const report = (value: string): ProcessReport =>
      reportOf([
        listed({
          key: 'x',
          mainRecord: 'Waiver__c',
          outcomes: [`Waiver__c.Waiver_Stage__c=${value}`],
          variants: [variant('a', { Waiver_Kind__c: value })],
        }),
      ]);
    /** How many outcomes and written-out variants are found where the key and the file have these values. */
    const found = (written: string, held: string): (number | undefined)[] => {
      const { key } = readAnswerKey(
        'key.yaml',
        keyText(START, proof(written), `selects: { Waiver_Kind__c: ${written} }`),
      );
      const [first] = score(key, report(held)).processes;
      return [first?.outcomesHeld, first?.foundWrittenOut.size];
    };
    for (const value of ['true', '1', '1.0', '007', 'No', 'null', '2026-12-25']) {
      expect([value, ...found(value, value)]).toEqual([value, 1, 1]);
    }
    expect(found('True', 'true')).toEqual([1, 1]);
    expect(found('1.0', '1')).toEqual([0, 0]);
  });
});

describe('the command that checks a key', () => {
  let folder = '';
  beforeEach(() => {
    folder = temporaryFolder();
  });
  afterEach(() => {
    remove(folder);
  });
  const check = (text: string) => {
    const path = join(folder, 'key.yaml');
    writeFileSync(path, text);
    const command = join(import.meta.dirname, '../src/check-key.ts');
    const { status, stdout, stderr } = spawnSync(process.execPath, [command, path], { encoding: 'utf8' });
    return { status, stderr, lines: stdout.replaceAll(path, 'key.yaml').trimEnd().split('\n') };
  };
  const text = (value: string, band: string, kind: string): string => `version: 1
project: by-hand
processes:
  - id: P1
    family: care
    name: One
    source: documentation
    starts: [{ where: Ask_For_A_Waiver, kind: screen-flow }]
    main_record: Waiver__c
    outcomes: [{ name: up, proof: { object: Waiver__c, field: Step_Order__c, value: ${value} } }]
    variants: { count: 1, written_out: [{ id: V1, name: a, selects: { Amount_Band__c: ${band}, Waiver_Kind__c: ${kind} } }] }
`;

  it('says where YAML would make another value of a text without quotes', () => {
    const note = (owner: string, field: string, value: string, read: string): string =>
      `  note: ${owner} gives ${field} the value "${value}" without quotes, which YAML reads as ${read}. ` +
      'It is compared as the text between these quotes.';
    expect(check(text('1.0', '007', '~'))).toEqual({
      status: 0,
      stderr: '',
      lines: [
        'key.yaml: 1 processes, 1 variants.',
        note('V1', 'Amount_Band__c', '007', '7'),
        note('V1', 'Waiver_Kind__c', '~', 'nothing'),
        note('P1', 'Step_Order__c', '1.0', '1'),
      ],
    });
    // Nothing is lost of these, and quotes say that the text is meant.
    expect(check(text('1', 'True', 'No')).lines).toHaveLength(1);
    expect(check(text("'1.0'", '"007"', "''")).lines).toHaveLength(1);
  });

  it('ends with 1 for a key that is wrong', () => {
    const ran = check(text("''", '1', '2'));
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain('outcomes[0].proof.value: Expected a text that is not empty.');
  });

  it('says where a file is not YAML', () => {
    expect(problems(() => readAnswerKey('key.yaml', 'version: 1\nproject: [\n'))[0]).toBe('key.yaml is not YAML.');
  });
});

describe('the reader of a manifest', () => {
  const folder = resolve('/runs');

  it('takes paths from the folder of the manifest, and every family where none is named', () => {
    const text = `version: 1
project: waiver-sfdx
workspace: ../workspace
source: waiver
key: keys/waiver-sfdx.yaml
configuration:
  - { object: Waiver_Step__c, export: exports/Waiver_Step__c.csv }
  - { object: Waiver_Rule__c, export: exports/Waiver_Rule__c.csv, selects: [Waiver_Kind__c] }
`;
    expect(readManifest(join(folder, 'waiver.yaml'), text)).toEqual({
      project: 'waiver-sfdx',
      workspace: resolve('/workspace'),
      source: 'waiver',
      key: join(folder, 'keys', 'waiver-sfdx.yaml'),
      families: ['approval', 'care', 'other'],
      configuration: [
        { object: 'Waiver_Step__c', export: join(folder, 'exports', 'Waiver_Step__c.csv'), selects: [] },
        {
          object: 'Waiver_Rule__c',
          export: join(folder, 'exports', 'Waiver_Rule__c.csv'),
          selects: ['Waiver_Kind__c'],
        },
      ],
    });
  });

  it('needs no key, and says what is wrong', () => {
    const start = 'version: 1\nproject: a\nworkspace: .\nsource: b\n';
    expect(readManifest('m.yaml', start).key).toBeNull();
    expect(problems(() => readManifest('m.yaml', `${start}families: []\nkeys: x\n`))).toEqual([
      'm.yaml has 2 problems.',
      '  line 6: keys: Unknown field. Known are version, project, workspace, source, key, families, configuration.',
      '  line 5: families: The list names no family.',
    ]);
  });
});

describe('the reader of a report', () => {
  /** The example of the plan, without its fences. */
  const example = (): string => {
    const plan = readFileSync(join(import.meta.dirname, '../../../docs/plans/process-trial.md'), 'utf8');
    return /```json\n(.*?)```/s.exec(plan)?.[1] ?? '';
  };

  it('reads the example of the plan as it stands there', () => {
    const report = readReport('example', example());
    expect(report).toEqual(JSON.parse(example()));
  });

  it('takes an empty text for a row that leaves a filter open and for a field that is emptied, and nowhere else', () => {
    const [selects, value] = [/"selects": \{ "[^"]+": "([^"]+)"/, /"value": "([^"]+)"/].map(
      (one) => one.exec(example())?.[1] ?? '',
    );
    const emptied = example()
      .replaceAll(`"${selects ?? ''}"`, '""')
      .replaceAll(`"value": "${value ?? ''}"`, '"value": ""');
    expect(emptied).not.toBe(example());
    expect(readReport('report', emptied)).toEqual(JSON.parse(emptied));
    expect(problems(() => readReport('report', example().replace(/"name": "[^"]+"/, '"name": ""')))).toHaveLength(2);
  });

  it('can count the starts of which no record is known', () => {
    const place = { component: 'Flow:tell_the_requester', path: 'a.flow-meta.xml', line: 1 };
    const more = { ...(JSON.parse(example()) as object), withoutRecord: [place], notStarted: [place] };
    const read = readReport('report', JSON.stringify(more));
    expect([read.withoutRecord, read.notStarted]).toEqual([[place], [place]]);
    expect(
      problems(() => readReport('report', JSON.stringify({ ...more, withoutRecord: [{ ...place, line: 'one' }] }))),
    ).toEqual(['report has 1 problem.', expect.stringContaining('withoutRecord[0].line') as string]);
  });

  it('knows why the finder from lifecycles leaves a state field apart', () => {
    const field = { component: 'CustomField:waiver__c.waiver_kind__c', path: 'a.field-meta.xml', line: 1, why: 'kind' };
    const more = JSON.parse(example()) as object;
    expect(readReport('report', JSON.stringify({ ...more, leftApart: [field] })).leftApart).toEqual([field]);
    expect(
      problems(() => readReport('report', JSON.stringify({ ...more, leftApart: [{ ...field, why: 'size' }] }))),
    ).toEqual(['report has 1 problem.', expect.stringContaining('leftApart[0].why') as string]);
  });

  it('says what is wrong with one', () => {
    const wrong = example()
      .replace('"kind": "screen-flow"', '"kind": "flow"')
      .replace('"at": [6]', '"at": [7]')
      .replace('"value": "Upheld",', '');
    expect(problems(() => readReport('report', wrong))).toEqual([
      'report has 3 problems.',
      '  processes[0].starts[0].kind: "flow" is none of screen-flow, component, page, api, record-change, button, schedule.',
      '  processes[0].outcomes[0]: The field "value" is missing.',
      '  processes[0].variants[0].at[0]: The list "evidence" has no place 7.',
    ]);
    expect(problems(() => readReport('report', '{'))[0]).toMatch(/^report is not JSON\./);
  });

  it('takes a blank selecting value, and refuses a variant that is given twice', () => {
    const read = (...keys: string[]) =>
      readReport(
        'report',
        JSON.stringify(
          reportOf([
            listed({
              key: 'x',
              mainRecord: 'Waiver__c',
              variants: keys.map((key) => variant(key, { Waiver_Kind__c: key, Amount_Band__c: '' })),
            }),
          ]),
        ),
      );
    expect(read('a', 'b').processes[0]?.variants[1]?.selects).toEqual({ Waiver_Kind__c: 'b', Amount_Band__c: '' });
    expect(problems(() => read('a', 'b', 'A'))).toEqual([
      'report has 1 problem.',
      '  processes[0].variants[2].key: The variant "A" is given twice.',
    ]);
  });
});

describe('CSV', () => {
  it('reads what it writes, with commas, quotes and line ends in a cell', () => {
    const rows = [
      { one: 'a, b', two: 'she said "no"' },
      { one: 'two\nlines', two: '' },
    ];
    const text = writeCsv(['one', 'two'], rows);
    expect(text).toBe('one,two\n"a, b","she said ""no"""\n"two\nlines",\n');
    expect(readCsv('file', text)).toEqual({
      columns: ['one', 'two'],
      rows: [
        { line: 2, values: rows[0] },
        { line: 3, values: rows[1] },
      ],
    });
  });

  it('reads the line ends, the byte order mark and the empty lines a program for tables leaves', () => {
    expect(readCsv('file', '\uFEFFone,two\r\n1,2\r\n,\r\n\r\n3,4').rows).toEqual([
      { line: 2, values: { one: '1', two: '2' } },
      { line: 5, values: { one: '3', two: '4' } },
    ]);
  });

  it('says what is wrong with a file', () => {
    expect(problems(() => readCsv('file', ''))).toEqual([
      'file is empty. Expected a row with the names of the columns.',
    ]);
    expect(problems(() => readCsv('file', 'a,b\n1\n'))).toEqual(['file, line 2: 1 cells, and 2 columns.']);
    expect(problems(() => readCsv('file', 'a,a\n'))).toEqual(['file has two columns with the name "a".']);
    expect(problems(() => readCsv('file', 'a\n"1\n'))).toEqual([
      'file is not CSV: the quote of the row in line 2 does not end.',
    ]);
  });
});
