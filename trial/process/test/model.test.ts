/** The check of what a language model claims, and the sheets that hide who wrote a draft. */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { draftOf } from '../src/draft/draft.ts';
import { InputError } from '../src/checked.ts';
import { isFirst } from '../src/draft/order.ts';
import { blindSheet, unblinded } from '../src/model/blind.ts';
import { checkClaims, isOnlyDefined, readClaims, type ClaimedEntry } from '../src/model/claims.ts';
import { factsPage, shortFactsPage } from '../src/model/facts-page.ts';
import { readReport, type ListedProcess, type ProcessReport } from '../src/report.ts';
import { openSnapshot, type StoredSnapshot } from '../src/snapshot.ts';
import { writeSource } from '../src/model/source-files.ts';
import { developmentWorkspace, keyPath, listed, remove, start } from './helpers.ts';

let root = '';
let snapshot: StoredSnapshot;
beforeAll(async () => {
  ({ root } = await developmentWorkspace());
  snapshot = openSnapshot(root, 'waiver-sfdx');
});
afterAll(() => {
  snapshot.close();
  remove(root);
});

/** The first file whose path ends so, with the first line that holds a text. */
function cite(end: string, text: string): { path: string; line: number } {
  const path = snapshot.files.files.find((one) => one.endsWith(end)) ?? '';
  const lines = new TextDecoder().decode(snapshot.files.read(path)).split('\n');
  return { path, line: lines.findIndex((one) => one.includes(text)) + 1 };
}

const entry = (parts: Partial<ClaimedEntry> = {}): ClaimedEntry => {
  const flow = cite('Ask_For_A_Waiver.flow-meta.xml', '<label>');
  return {
    title: 'Ask for a waiver',
    first: true,
    starts: [{ kind: 'screen-flow', component: 'Flow:Ask_For_A_Waiver', ...flow }],
    record: { object: 'Waiver__c', ...cite('Ask_For_A_Waiver.flow-meta.xml', 'Waiver__c</object>') },
    writes: [],
    results: [],
    ...parts,
  };
};

describe('the check of claims', () => {
  it('keeps what the files show, as a report that can be read again', () => {
    const checked = checkClaims([entry()], snapshot);
    expect(checked).toMatchObject({ starts: { claimed: 1, dropped: {} }, records: { dropped: {} }, entriesDropped: 0 });
    const [process] = readReport('it', JSON.stringify(checked.report)).processes;
    expect(process).toMatchObject({
      name: 'Ask for a waiver',
      mainRecord: 'Waiver__c',
      starts: [{ kind: 'screen-flow', component: 'Flow:ask_for_a_waiver' }],
    });
  });

  it.each([
    ['a component that is not there', { component: 'Flow:Ask_For_Money' }, 'no such component'],
    ['a flow with screens as one that a time starts', { kind: 'schedule' }, 'not started that way'],
    ['a file that is not there', { path: 'force-app/nowhere.flow-meta.xml' }, 'no such place'],
    ['a line behind the end', { line: 1_000_000 }, 'no such place'],
  ] as const)('drops %s', (_, wrong, why) => {
    const [claimed] = entry().starts;
    if (claimed === undefined) throw new Error('The entry has no start.');
    const { starts, entriesDropped, report } = checkClaims([entry({ starts: [{ ...claimed, ...wrong }] })], snapshot);
    expect(starts.dropped).toEqual({ [why]: 1 });
    // An entry of which no start is left says nothing that can be looked up.
    expect(entriesDropped).toBe(1);
    expect(report.processes).toEqual([]);
  });

  it('drops a result of an unknown field, and one that does not stand where it is said to', () => {
    const place = cite('Ask_For_A_Waiver.flow-meta.xml', '<label>');
    const known = [...snapshot.components.keys()].find((key) => key.startsWith('CustomField:waiver__c.')) ?? '';
    const field = known.split('.')[1] ?? '';
    const { results, report } = checkClaims(
      [
        entry({
          results: [
            { object: 'Waiver__c', field: 'Not_There__c', value: 'Yes', ...place },
            { object: 'Waiver__c', field, value: 'A value nobody wrote', ...place },
          ],
        }),
      ],
      snapshot,
    );
    expect(results).toEqual({ claimed: 2, dropped: { 'no such field': 1, 'not at that place': 1 } });
    expect(report.processes[0]?.outcomes).toEqual([]);
  });

  const stage = (): { path: string; line: number } => cite('Ask_For_A_Waiver.flow-meta.xml', 'Lodged</stringValue>');
  const lodged = { object: 'Waiver__c', field: 'Waiver_Stage__c', value: 'Lodged' };

  it('counts apart a result that stands only where its field is defined', () => {
    const defined = cite('Waiver_Stage__c.field-meta.xml', 'Lodged</fullName>');
    const { results, resultsOnlyDefined, report } = checkClaims(
      [
        entry({
          results: [
            { ...lodged, ...stage() },
            { ...lodged, ...defined },
          ],
        }),
      ],
      snapshot,
    );
    expect(results).toEqual({ claimed: 2, dropped: {} });
    expect(resultsOnlyDefined).toBe(1);
    expect(report.processes[0]?.outcomes).toMatchObject([{ value: 'Lodged' }, { value: 'Lodged' }]);
  });

  it.each([
    ['a value that is a part of a longer one', { value: 'Lodge' }, 0],
    ['a value whose field stands elsewhere', { field: 'Step_Answer__c' }, 0],
    ['a place of the same file that is too far away', {}, -40],
  ])('drops %s', (_, wrong, moved) => {
    const { path, line } = stage();
    const { results } = checkClaims(
      [entry({ results: [{ ...lodged, ...wrong, path, line: line + moved }] })],
      snapshot,
    );
    expect(results.dropped).toEqual({ 'not at that place': 1 });
  });

  it('drops a record that is no object, and one that does not stand where it is said to', () => {
    const elsewhere = cite('WaiverMoves.cls-meta.xml', '<ApexClass');
    const { records, entriesDropped } = checkClaims(
      [
        entry({ record: { ...elsewhere, object: 'Nobody__c' } }),
        entry({ record: { object: 'Waiver__c', ...elsewhere } }),
      ],
      snapshot,
    );
    expect(records.dropped).toEqual({ 'no such object': 1, 'not at that place': 1 });
    expect(entriesDropped).toBe(2);
  });

  it('drops a start that does not stand where it is said to', () => {
    const elsewhere = cite('WaiverMoves.cls-meta.xml', '<ApexClass');
    const { starts } = checkClaims(
      [entry({ starts: [{ kind: 'screen-flow', component: 'Flow:Ask_For_A_Waiver', ...elsewhere }] })],
      snapshot,
    );
    expect(starts.dropped).toEqual({ 'not at that place': 1 });
  });

  it.each([
    ['Flow:Waiver_Moves_On', 'Waiver_Moves_On.flow-meta.xml', 'record-change', ['api', 'schedule', 'screen-flow']],
    ['Flow:Waiver_Sweep', 'Waiver_Sweep.flow-meta.xml', 'schedule', ['api', 'record-change', 'screen-flow']],
    ['ApexClass:WaiverMoves', 'WaiverMoves.cls', null, ['api', 'schedule', 'component', 'page']],
    ['ApexClass:LodgeADisputeController', 'LodgeADisputeController.cls', null, ['api', 'schedule', 'component']],
  ] as const)('takes %s only as what its file says starts it', (component, file, right, wrong) => {
    const kept = (kind: ClaimedEntry['starts'][number]['kind']): number => {
      const place = { path: cite(file, '').path, line: 1 };
      return checkClaims([entry({ starts: [{ kind, component, ...place }] })], snapshot).report.processes.length;
    };
    if (right !== null) expect(kept(right)).toBe(1);
    expect(wrong.map(kept)).toEqual(wrong.map(() => 0));
  });

  /** The snapshot with one file more, or with another text in one of its files. */
  const withFile = (path: string, text: string): StoredSnapshot => ({
    ...snapshot,
    files: {
      files: [...new Set([...snapshot.files.files, path])],
      read: (one) => (one === path ? new TextEncoder().encode(text) : snapshot.files.read(one)),
    },
  });

  it.each([
    ['schedule', 'public class WaiverMoves implements Schedulable {}', 1],
    ['api', 'public class WaiverMoves { @InvocableMethod public static void move() {} }', 1],
    ['component', 'public class WaiverMoves { @AuraEnabled public static void move() {} }', 1],
    ['schedule', '// Schedulable one day\npublic class WaiverMoves {}', 0],
    ['api', '/* a webservice\n once */ public class WaiverMoves {}', 0],
    ['api', 'global class WaiverMoves implements Database.Batchable<SObject> {}', 0],
  ] as const)('reads in the code of a class whether it starts as %s: %s', (kind, text, kept) => {
    const { path } = cite('WaiverMoves.cls', '');
    const starts = [{ kind, component: 'ApexClass:WaiverMoves', path, line: 1 }];
    expect(checkClaims([entry({ starts })], withFile(path, text)).report.processes).toHaveLength(kept);
  });

  it.each([
    ['<x>Waiver__c</x>', 1],
    ['<x>kiln__Waiver__c</x>', 1],
    ['<x>Waiver__cs</x>', 1],
    ['<x>My_Waiver__c</x>', 0],
    ['<x>Waiver__c_Old</x>', 0],
  ])('finds the object Waiver__c in %s: %i', (text, kept) => {
    const record = { object: 'Waiver__c', path: 'notes.xml', line: 1 };
    expect(checkClaims([entry({ record })], withFile('notes.xml', text)).report.processes).toHaveLength(kept);
  });

  it.each([
    ['Waiver_Stage__c = Upheld', 'Upheld', 1],
    ['Waiver_Stage__c = Upheld &amp; Settled', 'Upheld & Settled', 1],
    ['Waiver_Stage__c = NotUpheld', 'Upheld', 0],
    ['Waiver_Stage__c = Upheldish', 'Upheld', 0],
  ])('finds in "%s" the value %s: %i', (text, value, kept) => {
    const result = { ...lodged, value, path: 'notes.xml', line: 1 };
    const { report } = checkClaims([entry({ results: [result] })], withFile('notes.xml', text));
    expect(report.processes[0]?.outcomes).toHaveLength(kept);
  });

  it.each([
    ['objects/a/fields/b.field-meta.xml', true],
    ['objects/a/a.object-meta.xml', true],
    ['objects/a/recordTypes/b.recordType-meta.xml', true],
    ['globalValueSets/a.globalValueSet-meta.xml', true],
    ['standardValueSets/a.standardValueSet-meta.xml', true],
    ['flows/a.flow-meta.xml', false],
    ['classes/a.cls', false],
  ])('says of a result that is cited in %s whether it is only defined: %s', (path, only) => {
    expect(isOnlyDefined({ at: [0] }, [{ component: 'Flow:a', path, line: 1 }])).toBe(only);
  });

  it('refuses a file of another form, with every fault', () => {
    expect(() => readClaims('it', '{"schema":"process-model/0-trial","entries":[{"title":"x"}]}')).toThrow(InputError);
    expect(readClaims('it', JSON.stringify({ schema: 'process-model/0-trial', entries: [entry()] }))).toHaveLength(1);
  });
});

const reportOf = (...processes: ListedProcess[]): ProcessReport => ({
  schema: 'process-report/0-trial',
  finder: 'flows',
  apex: true,
  processes,
  housekeeping: [],
});

describe('a draft of a model', () => {
  it('says itself what stands in the first part', () => {
    const process = listed({ key: 'one', mainRecord: 'Waiver__c' });
    expect([isFirst(process), isFirst({ ...process, first: true })]).toEqual([false, true]);
    const signed = { ...process, starts: [start('page', 'ApexPage:a')], sets: ['A__c'] };
    expect([isFirst(signed), isFirst({ ...signed, first: false })]).toEqual([true, false]);
    // The page has the same first part as the marks.
    const { first, others } = draftOf(reportOf({ ...process, first: true }, { ...signed, key: 'two', first: false }));
    const keysIn = (groups: typeof first): string[] =>
      groups.flatMap(({ entries }) => entries.map(({ process: { key } }) => key));
    expect([keysIn(first), keysIn(others)]).toEqual([['one'], ['two']]);
  });
});

describe('the blind sheets', () => {
  const report = reportOf(
    listed({
      key: 'one',
      mainRecord: 'Waiver__c',
      starts: [start('page', 'ApexPage:a')],
      sets: ['Kind__c'],
      outcomes: ['Waiver__c.Stage__c=Lodged'],
    }),
    listed({ key: 'two', mainRecord: 'Case', starts: [start('button', 'QuickAction:b')] }),
  );

  it('say of both sides the same things, and not who made them', () => {
    const { page, entries } = blindSheet('B', report, 'seed');
    expect([...entries.keys()]).toEqual(['B-01', 'B-02']);
    expect(page).toContain('- Results: Stage__c = Lodged');
    expect(page).not.toMatch(/Kind__c|first|flows|model/i);
  });

  it('show no result that something else sets off, and shuffle the entries by draft', () => {
    const [outcome] = report.processes[0]?.outcomes ?? [];
    if (outcome === undefined) throw new Error('There is no outcome.');
    const setOff = reportOf(listed({ key: 'one', mainRecord: 'Waiver__c' }));
    const off = { ...setOff, processes: [{ ...setOff.processes[0], outcomes: [{ ...outcome, setOff: true }] }] };
    expect(blindSheet('A', off as ProcessReport, 'seed').page).toContain('- Results: none shown');
    const many = reportOf(
      ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((key) => listed({ key, mainRecord: 'Case' })),
    );
    const order = (letter: string): string =>
      [...blindSheet(letter, many, 'seed').entries.values()].map(({ key }) => key).join('');
    expect(new Set(['abcdefghij', order('A'), order('B')]).size).toBe(3);
  });

  it('come back with the verdicts at the entries they are of', () => {
    const { entries } = blindSheet('B', report, 'seed');
    const rows = [...entries.keys()].map((name) => `${name},partly recognised,p1`);
    const text = unblinded('it', ['entry,verdict,process', ...rows].join('\n'), 'waiver-sfdx', entries, ['p1']);
    expect(text).toContain('waiver-sfdx,one,page ApexPage:a,partly recognised,p1');
    expect(text).toContain('waiver-sfdx,two,button QuickAction:b,partly recognised,p1');
  });

  it('are refused where a verdict is missing', () => {
    const { entries } = blindSheet('B', report, 'seed');
    const refused = (...rows: string[]): (() => string) => {
      const text = ['entry,verdict,process', ...rows].join('\n');
      return () => unblinded('it', text, 'x', entries, ['p1']);
    };
    expect(refused('B-01,,')).toThrow(/1 rows .* 1 are missing/);
    expect(refused('B-01,recognised,p1', 'B-01,recognised,p1')).toThrow(/two rows/);
    expect(refused('B-01,recognised,p1', 'B-02,recognised,p2')).toThrow(/no process "p2"/);
    expect(refused('B-01,recognised,p1', 'B-02,recognised,p1', 'B-03,recognised,p1')).toThrow(/no entry "B-03"/);
  });
});

describe('the page of facts', () => {
  it('leaves out the order and the signs of the rules', () => {
    const page = factsPage(
      reportOf(
        listed({ key: 'two', mainRecord: 'Case', sets: ['Kind__c'] }),
        listed({ key: 'one', mainRecord: 'Case' }),
      ),
    );
    expect(page.indexOf('## one')).toBeLessThan(page.indexOf('## two'));
    expect(page).not.toContain('Kind__c');
  });

  it('says of a step that only a record leads to it', () => {
    const step = { key: 'Flow:a#element:b', kind: 'create', object: 'Task', tier: 'probable', at: [] } as const;
    const page = factsPage(
      reportOf(listed({ key: 'one', mainRecord: 'Case', steps: [step, { ...step, object: 'Case', setOff: true }] })),
    );
    expect(page.match(/^does: .*$/gm)).toEqual([
      'does: create Task Flow:a#element:b ()',
      'does: create Case Flow:a#element:b () [only through a record, if at all]',
    ]);
  });
});

describe('the short page of facts', () => {
  it('counts the entries of each record, and says each thing of an entry once', () => {
    const step = { key: 'Flow:a#element:b', kind: 'create', object: 'Task', tier: 'probable', at: [0] } as const;
    const steps = [step, { ...step, key: 'Flow:a#element:c' }, { ...step, object: 'Lead', setOff: true as const }];
    const evidence = [{ component: 'Flow:a', path: 'flows/a.flow', line: 7 }];
    const page = shortFactsPage(
      reportOf(
        listed({ key: 'one', mainRecord: 'Case', starts: [start('screen-flow', 'Flow:a')], steps, evidence }),
        listed({ key: 'two', mainRecord: 'Case', starts: [start('record-change', 'ApexTrigger:b')] }),
      ),
    );
    expect(page).toContain('| Case | 2 | 1 |');
    expect(page.match(/^(does|may set off).*$/gm)).toEqual([
      'does: create Task',
      'may set off through a record: create Lead',
    ]);
  });
});

describe('the files of a snapshot', () => {
  it('are written as they are, without uploads, translations and what would land outside', () => {
    const files = [
      'classes/A.cls',
      'classes/a.cls',
      'staticresources/x.js',
      'objectTranslations/A-de/A.xml',
      '../B.cls',
      '../source-2/C.cls',
    ];
    const out = join(root, 'source');
    const tree = { files, read: (path: string) => new TextEncoder().encode(path) };
    expect(writeSource(tree, out)).toEqual({ written: 1, left: 5 });
    expect(readFileSync(join(out, 'classes/A.cls'), 'utf8')).toBe('classes/A.cls');
    expect([readdirSync(out), readdirSync(join(out, 'classes'))]).toEqual([['classes'], ['A.cls']]);
    expect([existsSync(join(root, 'B.cls')), existsSync(join(root, 'source-2'))]).toEqual([false, false]);
  });
});

describe('the command', () => {
  const run = (name: string, ...given: string[]): { status: number | null; said: string } => {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [join(import.meta.dirname, '../src', name), ...given],
      {
        encoding: 'utf8',
      },
    );
    return { status, said: stdout + stderr };
  };

  it('goes the whole way, from the facts to the marks of both sides', () => {
    const at = (name: string): string => join(root, 'model', name);
    const manifest = join(root, 'model.yaml');
    writeFileSync(
      manifest,
      `version: "1"\nproject: waiver-sfdx\nworkspace: ${JSON.stringify(root)}\nsource: waiver-sfdx\nkey: ${JSON.stringify(keyPath('waiver-sfdx'))}\n`,
    );
    const claims = join(root, 'claims.json');
    const state = { object: 'Waiver__c', field: 'Waiver_Stage__c' };
    const results = [
      { ...state, value: 'Lodged', ...cite('Ask_For_A_Waiver.flow-meta.xml', 'Lodged</stringValue>') },
      { ...state, value: 'Upheld', ...cite('Waiver_Stage__c.field-meta.xml', 'Upheld</fullName>') },
    ];
    writeFileSync(claims, JSON.stringify({ schema: 'process-model/0-trial', entries: [entry({ results })] }));
    expect(run('run.ts', manifest, '--finder', 'flows', '--out', at('rules')).status).toBe(0);
    expect(run('model.ts', 'facts', at('rules'), '--out', at('facts.md')).status).toBe(0);
    expect(readFileSync(at('facts.md'), 'utf8')).toContain('Flow:ask_for_a_waiver');
    expect(run('model.ts', 'facts', at('rules'), '--short', '--out', at('short.md')).status).toBe(0);
    expect(readFileSync(at('short.md'), 'utf8')).toContain('| Waiver__c |');
    expect(run('model.ts', 'source', manifest, '--out', at('source')).said).toMatch(/^Written: \d+ files/);
    const { path } = cite('Ask_For_A_Waiver.flow-meta.xml', 'Lodged</stringValue>');
    expect(readFileSync(join(at('source'), path), 'utf8')).toContain('Lodged');
    const checked = run('model.ts', 'check', manifest, '--claims', claims, '--out', at('run-1'));
    expect(checked).toMatchObject({ status: 0, said: expect.stringMatching(/^1 entries kept/) as string });

    const which = at('which.json');
    expect(
      run('model.ts', 'blind', at('rules'), at('run-1'), '--seed', 'x', '--out', at('sheets'), '--which', which).status,
    ).toBe(0);
    const { runs } = JSON.parse(readFileSync(which, 'utf8')) as { runs: { letter: string; run: string }[] };
    for (const { letter } of runs) {
      const sheet = join(at('sheets'), `${letter}.csv`);
      writeFileSync(sheet, readFileSync(sheet, 'utf8').replaceAll(/,,/g, ',not recognised,'));
    }
    const opened = run('model.ts', 'open', '--which', which, '--judged', at('sheets'), '--out', at('judged'));
    expect(opened.status).toBe(0);
    const own = String(runs.findIndex(({ run: folder }) => folder.endsWith('run-1')) + 1);
    const marks = run('marks.ts', '--judged', join(at('judged'), `${own}.csv`), at('run-1'));
    expect(marks.said).toContain('entries 1 (0 not judged) | A 1/1 100.0%');
    expect(run('model.ts', 'blind').status).toBe(1);
    // The page says who wrote it, and which result is only a value that exists.
    expect(run('draft.ts', at('run-1')).status).toBe(0);
    const page = readFileSync(join(at('run-1'), 'draft.md'), 'utf8');
    expect(page).toContain('A language model wrote this draft');
    expect(page.match(/^- \*\*Ends in.*$/gm)).toEqual([
      '- **Ends in:** Waiver Stage = Lodged, Waiver Stage = Upheld (seen only as a value of the field)',
    ]);
  });
});
