/** The readers of a key, a manifest, a report and a CSV file: what they give, and what they say is wrong. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readAnswerKey } from '../src/answer-key.ts';
import { readCsv, writeCsv } from '../src/csv.ts';
import { readManifest } from '../src/manifest.ts';
import { readReport } from '../src/report.ts';
import { keyOf, keyPath } from './helpers.ts';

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
      'P2 starts at waiver_sweep, which "not_processes" names. A listed process that starts there is judged as not recognised.',
    ]);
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
    const more = { ...(JSON.parse(example()) as object), withoutRecord: [place] };
    expect(readReport('report', JSON.stringify(more)).withoutRecord).toEqual([place]);
    expect(
      problems(() => readReport('report', JSON.stringify({ ...more, withoutRecord: [{ ...place, line: 'one' }] }))),
    ).toEqual(['report has 1 problem.', expect.stringContaining('withoutRecord[0].line') as string]);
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
