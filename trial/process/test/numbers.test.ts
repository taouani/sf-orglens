/**
 * The sheets and the file of numbers, on two runs made by hand. The numbers beside each test were worked out by hand.
 *
 * The first run is of the waiver project. Its key counts 2 processes and 4 variants. The report lists 4 processes:
 *
 *   waiver   matches P1, with 2 of its 4 variants: goodwill under 100, which the key writes out, and one more
 *   again    shares the start of P1 and is left over: a split
 *   sweep    starts at Waiver_Sweep, which the key calls no process
 *   stray    shares nothing with the key
 *
 * So 1 of 2 processes and 2 of 4 variants are found: mark 1 is 3 of 6.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readCsv, writeCsv, type Row } from '../src/csv.ts';
import type { Manifest } from '../src/manifest.ts';
import type { ProcessReport } from '../src/report.ts';
import { outputFolder, writeRun } from '../src/run-folder.ts';
import { drawSample, type Judged } from '../src/sheets.ts';
import { differenceOf } from '../src/tally.ts';
import { keyPath, listed, remove, reportOf, start, temporaryFolder, variant } from './helpers.ts';

const SOURCE = join(import.meta.dirname, '../src');

let root = '';
beforeEach(() => {
  root = temporaryFolder();
});
afterEach(() => {
  remove(root);
});

const manifest = (more: Partial<Manifest> = {}): Manifest => ({
  project: 'waiver-sfdx',
  workspace: root,
  source: 'waiver',
  key: keyPath('waiver-sfdx'),
  families: ['approval', 'care', 'other'],
  configuration: [],
  ...more,
});

const MEASURED = { seconds: 1.5, peakMiB: 200, components: 57 };

const ASK = start('screen-flow', 'Flow:ask_for_a_waiver');
const WAIVER = listed({
  key: 'waiver',
  name: 'Ask for a waiver',
  mainRecord: 'Waiver__c',
  starts: [ASK, start('record-change', 'Flow:waiver_moves_on')],
  outcomes: ['Waiver__c.Waiver_Stage__c=Upheld', 'Waiver__c.Waiver_Stage__c='],
  variants: [
    variant('a', { Waiver_Kind__c: 'Goodwill', Amount_Band__c: 'Under_100' }),
    variant('b', { Waiver_Kind__c: 'Goodwill', Amount_Band__c: 'From_100' }),
  ],
  links: [
    { kind: 'flow-to-flow', tier: 'confirmed', count: 2 },
    { kind: 'configuration-rows', tier: 'probable', count: 1 },
  ],
  unknowns: [{ kind: 'element-not-read', count: 2 }],
});
const AGAIN = listed({ key: 'again', mainRecord: 'Waiver__c', starts: [ASK] });
const SWEEP = listed({ key: 'sweep', mainRecord: 'Waiver__c', starts: [start('schedule', 'Flow:waiver_sweep')] });
const STRAY = listed({
  key: 'stray',
  mainRecord: 'Waiver_Step__c',
  starts: [start('record-change', 'Flow:step_left')],
  links: [{ kind: 'flow-to-flow', tier: 'confirmed', count: 9 }],
  unknowns: [{ kind: 'element-not-read', count: 1 }],
});
const REPORT = reportOf([WAIVER, AGAIN, SWEEP, STRAY], {
  housekeeping: [{ component: 'Flow:waiver_sweep', path: 'flows/Waiver_Sweep.flow-meta.xml', line: 3 }],
});

/** Writes a run into a folder of its own and gives the folder. */
function run(name: string, report: ProcessReport = REPORT, more: Partial<Manifest> = {}): string {
  const folder = join(root, name);
  writeRun(folder, manifest(more), report, MEASURED);
  return folder;
}

const read = (folder: string, file: string): string => readFileSync(join(folder, file), 'utf8');

/** Fills cells of a sheet, as a person would: by what the row is named by, and the name of the column. */
function fill(folder: string, file: string, cells: Readonly<Record<string, Row>>): void {
  const { columns, rows } = readCsv(file, read(folder, file));
  const named = (row: Row): Row => cells[row['process'] ?? row['id'] ?? ''] ?? {};
  writeFileSync(
    join(folder, file),
    writeCsv(
      columns,
      rows.map(({ values }) => ({ ...values, ...named(values) })),
    ),
  );
}

const RECOGNISED = { verdict: 'recognised' };

/** The judge recognises the first process, the second in part and the last not. The sheet already judges the sweep. */
const judge = (folder: string, more: Readonly<Record<string, Row>> = {}): void => {
  fill(folder, 'judging-sheet.csv', {
    waiver: RECOGNISED,
    again: { verdict: 'partly recognised' },
    stray: { verdict: 'not recognised' },
    ...more,
  });
};

/** Runs the command as a person would. */
function numbers(...args: string[]): { status: number | null; stdout: string; stderr: string } {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(SOURCE, 'numbers.ts'), ...args], {
    encoding: 'utf8',
  });
  return { status, stdout, stderr };
}

/** The file of numbers in a folder, as far as a test looks at it. */
interface Numbers {
  readonly [name: string]: unknown;
  readonly key: Readonly<Record<string, unknown>>;
  readonly judging: Readonly<Record<string, unknown>> | null;
}
function numbersIn(folder: string, ...args: string[]): Numbers {
  const ran = numbers(...(args.length === 0 ? [folder] : args));
  expect(ran).toMatchObject({ status: 0, stderr: '' });
  return JSON.parse(read(folder, 'numbers.json')) as Numbers;
}

describe('the sheets of a run', () => {
  it('propose the matches, and judge what starts at no process', () => {
    expect(read(run('one'), 'judging-sheet.csv').split('\n')).toEqual([
      'process,name,start,main record,outcomes,proposed match,by rule,verdict,changed match,remark',
      'waiver,Ask for a waiver,screen-flow Flow:ask_for_a_waiver; record-change Flow:waiver_moves_on,Waiver__c,' +
        'Waiver__c.Waiver_Stage__c = Upheld; Waiver__c.Waiver_Stage__c = (no literal),P1,,,,',
      'again,again,screen-flow Flow:ask_for_a_waiver,Waiver__c,,,a split of P1,,,',
      'sweep,sweep,schedule Flow:waiver_sweep,Waiver__c,,,"starts at Waiver_Sweep, which the key calls no process",' +
        'not recognised,,',
      'stray,stray,record-change Flow:step_left,Waiver_Step__c,,,,,,',
      '',
    ]);
  });

  it('list a row for each process and variant that was not found', () => {
    // Of P1 the written-out variant "hardship from 100" is missing, and one of the two that count by number.
    expect(read(run('one'), 'misses.csv').split('\n')).toEqual([
      'what,id,name,family,source,start kind,by rule,cause',
      'variant,P1-V2,hardship from 100,approval,documentation,screen-flow,,',
      'variant,P1 by number 1,a variant the key does not write out,approval,documentation,screen-flow,,',
      'process,P2,Dispute of a customer,care,documentation,page,,',
      '',
    ]);
  });

  it('are written without a proposal and without misses for a run that has no key', () => {
    const folder = run('one', REPORT, { key: null });
    expect(existsSync(join(folder, 'misses.csv'))).toBe(false);
    expect(read(folder, 'judging-sheet.csv')).not.toContain('P1');
    judge(folder);
    fill(folder, 'judging-sheet.csv', { sweep: { verdict: 'not recognised' } });
    // 2 of 4 are not recognised.
    expect(numbersIn(folder)).toMatchObject({ key: null, judging: { mark2: { count: 2, of: 4, met: false } } });
  });
});

describe('the folder of a run', () => {
  it('is refused inside the repository, and where it already holds a run', () => {
    for (const inside of ['.', '..', '../../../some/new/folder']) {
      expect(() => outputFolder(join(SOURCE, inside))).toThrow('is inside the repository');
    }
    const folder = run('one');
    expect(outputFolder(folder)).toContain('one');
    expect(() => run('one')).toThrow('already holds a run');
  });

  it('is refused for the key of another project', () => {
    expect(() => run('one', REPORT, { key: keyPath('billing-sfdx') })).toThrow(
      'The key is of the project "billing-sfdx", and the manifest of "waiver-sfdx".',
    );
  });
});

describe('the numbers of a run', () => {
  it('hold mark 1 and leave mark 2 open before the judging', () => {
    const found = numbersIn(run('one'));
    expect(found).toMatchObject({ project: 'waiver-sfdx', finder: 'flows', apex: true, judging: null, sample: null });
    expect(found.key).toMatchObject({
      mark1: { count: 3, of: 6, share: 0.5, met: false },
      processesFound: { count: 1, of: 2, share: 0.5 },
      variantsFound: { count: 2, of: 4, share: 0.5 },
      splits: 1,
      merges: 0,
      variantsBeyondTheKey: 0,
      // P1 has two outcomes in fields, and the listed process holds one with a value. P2 has two more.
      outcomes: { heldByFoundProcesses: { count: 1, of: 2, share: 0.5 }, inFields: 4, inWords: 0 },
      byFamily: {
        approval: { mark1: { count: 3, of: 5 }, splits: 1 },
        care: { mark1: { count: 0, of: 1 }, splits: 0 },
        other: { mark1: { count: 0, of: 0, share: null, met: null } },
      },
      bySource: { documentation: { mark1: { count: 3, of: 6 } }, 'read by hand': { mark1: { count: 0, of: 0 } } },
      afterTheJudging: null,
      misses: [
        { what: 'process', startKind: 'page', cause: null, count: 1 },
        { what: 'variant', startKind: 'screen-flow', cause: null, count: 2 },
      ],
    });
    expect(found).toMatchObject({
      listed: { processes: 4, housekeeping: 1, variants: 2 },
      // `waiver` has two kinds of start and counts under both.
      startsByKind: { 'screen-flow': 2, 'record-change': 2, schedule: 1, page: 0, component: 0, api: 0, button: 0 },
      // Only the links of `waiver` count, since `stray` matches nothing. The unknowns are of every listed process.
      evidence: [
        { kind: 'configuration-rows', tier: 'probable', count: 1 },
        { kind: 'flow-to-flow', tier: 'confirmed', count: 2 },
      ],
      unknowns: { 'element-not-read': 3 },
      coverage: null,
      orgAgainstGit: null,
      variantHints: 0,
      run: MEASURED,
    });
  });

  it('count only the families the run measures', () => {
    const found = numbersIn(run('one', REPORT, { families: ['approval'] }));
    expect(found.key).toMatchObject({ mark1: { count: 3, of: 5, share: 0.6 }, processesFound: { count: 1, of: 1 } });
    expect(Object.keys(found.key['byFamily'] as object)).toEqual(['approval']);
    expect(found.key['misses']).toEqual([{ what: 'variant', startKind: 'screen-flow', cause: null, count: 2 }]);
  });

  it('hold mark 2, and mark 1 as the matches of the judge would make it', () => {
    const folder = run('one');
    judge(folder, { stray: { verdict: 'recognised', 'changed match': 'P2' } });
    fill(folder, 'misses.csv', { P2: { cause: 'no-start-found' }, 'P1-V2': { cause: 'Variants-Not-Exported' } });
    const found = numbersIn(folder);
    // Only the sweep is not recognised: 1 of 4, and at most 1 of 5 may be.
    expect(found.judging).toEqual({
      mark2: { count: 1, of: 4, share: 0.25, met: false },
      recognised: { count: 2, of: 4, share: 0.5 },
      partlyRecognised: { count: 1, of: 4, share: 0.25 },
      notRecognisedByRule7: 1,
      notRecognisedByRule7AndMatched: 0,
    });
    // Mark 1 stays as the rules give it. With `stray` for P2 it would be 2 processes and 2 variants of 6.
    expect(found.key).toMatchObject({
      mark1: { count: 3, of: 6 },
      afterTheJudging: { matchesChanged: 1, mark1: { count: 4, of: 6, share: 0.6667, met: false } },
      misses: [
        { what: 'process', startKind: 'page', cause: 'no-start-found', count: 1 },
        { what: 'variant', startKind: 'screen-flow', cause: 'variants-not-exported', count: 1 },
        { what: 'variant', startKind: 'screen-flow', cause: null, count: 1 },
      ],
    });
  });

  it('take a match away where the judge writes "none"', () => {
    const folder = run('one');
    judge(folder, { waiver: { verdict: 'not recognised', 'changed match': 'none' } });
    // Nothing is matched any more: `again` was left over by the rules, and the judge gave it no match.
    expect(numbersIn(folder).key).toMatchObject({
      mark1: { count: 3, of: 6 },
      afterTheJudging: { matchesChanged: 1, mark1: { count: 0, of: 6 } },
    });
  });

  it('give a variant of a process that was not found the cause of its process', () => {
    const folder = run('one', reportOf([STRAY]));
    fill(folder, 'misses.csv', { P1: { cause: 'no-start-found' }, 'P1-V1': { cause: 'other' } });
    // P1 and 3 of its variants have its cause, P1-V1 its own, and P2 none yet.
    expect(numbersIn(folder).key['misses']).toEqual([
      { what: 'process', startKind: 'page', cause: null, count: 1 },
      { what: 'process', startKind: 'screen-flow', cause: 'no-start-found', count: 1 },
      { what: 'variant', startKind: 'screen-flow', cause: 'no-start-found', count: 3 },
      { what: 'variant', startKind: 'screen-flow', cause: 'other', count: 1 },
    ]);
  });

  it('meet each mark at its limit', () => {
    const variants = ['b', 'c', 'd'].map((name) => variant(name, { Waiver_Kind__c: name }));
    const five = [WAIVER, SWEEP, ...['x', 'y', 'z'].map((key) => listed({ key, mainRecord: 'Waiver__c' }))];
    const dispute = listed({
      key: 'dispute',
      mainRecord: 'Dispute__c',
      starts: [start('page', 'ApexPage:lodge_a_dispute')],
    });
    const goodwill = WAIVER.variants.slice(0, 1);
    // 2 processes, 1 variant written out and 2 by number are 5 of 6: 83%.
    const folder = run(
      'one',
      reportOf([{ ...WAIVER, variants: [...goodwill, ...variants] }, dispute, ...five.slice(1)]),
    );
    fill(
      folder,
      'judging-sheet.csv',
      Object.fromEntries(['waiver', 'dispute', 'x', 'y', 'z'].map((name) => [name, RECOGNISED])),
    );
    const above = numbersIn(folder);
    expect(above.key).toMatchObject({ mark1: { count: 5, of: 6, met: true } });
    // 1 of 6 is not recognised. With one less recognised listed, 1 of 5 is the limit itself.
    expect(above.judging).toMatchObject({ mark2: { count: 1, of: 6, met: true } });
    const limit = run('two', reportOf(five));
    fill(limit, 'judging-sheet.csv', Object.fromEntries(['waiver', 'x', 'y', 'z'].map((name) => [name, RECOGNISED])));
    expect(numbersIn(limit).judging).toMatchObject({ mark2: { count: 1, of: 5, share: 0.2, met: true } });
  });

  it('hold no name of a process, a component or a field', () => {
    const folder = run('one');
    judge(folder);
    const { project, ...others } = numbersIn(folder);
    expect(project).toBe('waiver-sfdx');
    expect(JSON.stringify(others)).not.toMatch(/__c|flow:|waiver|dispute|"again|stray|sweep/i);
  });

  it('refuse a sheet that is filled in half, or wrongly', () => {
    const cases: [cells: Record<string, Row>, message: string][] = [
      [{ waiver: RECOGNISED }, 'judging-sheet.csv has no verdict for 2 of 3 processes.\n  again\n  stray'],
      [{ waiver: { verdict: 'yes' } }, 'line 2: "yes" is none of recognised, partly recognised, not recognised.'],
      [{ stray: { verdict: 'recognised', 'changed match': 'P9' } }, 'line 5: "P9" is the id of no process of the key.'],
      [{ sweep: RECOGNISED }, 'line 4: the process starts at what the key calls no process'],
    ];
    for (const [index, [cells, message]] of cases.entries()) {
      const folder = run(`case-${String(index)}`);
      fill(folder, 'judging-sheet.csv', cells);
      const ran = numbers(folder);
      expect(ran.status).toBe(1);
      expect(ran.stderr).toContain(message);
      expect(existsSync(join(folder, 'numbers.json'))).toBe(false);
    }
  });

  it('say how the report differs from the one of another run', () => {
    const there = run('there', reportOf([WAIVER, { ...AGAIN, name: 'Another name', starts: [] }]));
    const here = run('here');
    // `sweep` and `stray` are only here, and `again` differs in its name and its start.
    expect(numbersIn(here, here, '--against', there)['orgAgainstGit']).toMatchObject({
      onlyHere: 2,
      onlyThere: 0,
      inBoth: 2,
      same: 1,
      differingIn: { name: 1, starts: 1, outcomes: 0 },
    });
  });
});

describe('the difference of two reports', () => {
  it('counts what only one lists and what differs, and leaves the places out', () => {
    const moved = { ...WAIVER, starts: WAIVER.starts.map((one) => ({ ...one, at: [0] })) };
    const renamed = { ...AGAIN, name: 'Another name', starts: [] };
    expect(differenceOf(REPORT, reportOf([moved, renamed, listed({ key: 'new', mainRecord: 'Waiver__c' })]))).toEqual({
      onlyHere: 2,
      onlyThere: 1,
      inBoth: 2,
      same: 1,
      differingIn: {
        name: 1,
        mainRecord: 0,
        starts: 1,
        steps: 0,
        branches: 0,
        outcomes: 0,
        variants: 0,
        tier: 0,
      },
    });
  });
});

describe('the sample of the judged processes', () => {
  const judged = (project: string, key: string): { project: string; judged: Judged } => ({
    project,
    judged: {
      listed: listed({ key, mainRecord: 'Waiver__c' }),
      verdict: 'recognised',
      byRule: false,
      match: null,
      changed: false,
    },
  });
  const drawn = (list: { project: string; judged: Judged }[]): string[] =>
    drawSample(list).map(({ project, judged: one }) => `${project} ${one.listed.key}`);

  it('is the first fifth, rounded up, in the order of the SHA-256 of the keys', () => {
    // The hashes start with a: ca97, b: 3e23, c: 2e7d, d: 18ac, e: 3f79, f: 252f (sha256sum).
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => judged('one', key));
    expect(drawn(six)).toEqual(['one d', 'one f']);
    expect(drawn([...six].reverse())).toEqual(['one d', 'one f']);
    expect(drawn(six.slice(0, 5))).toEqual(['one d']);
    expect(drawn([])).toEqual([]);
    expect(drawn([judged('two', 'd'), judged('one', 'd')])).toEqual(['one d']);
  });
});

describe('the numbers of a set', () => {
  /** A second project, whose key is that of the waiver project under another name. It finds everything. */
  function second(name: string): string {
    const key = join(root, `${name}.yaml`);
    writeFileSync(
      key,
      readFileSync(keyPath('waiver-sfdx'), 'utf8').replace('project: waiver-sfdx', `project: ${name}`),
    );
    const four = [...WAIVER.variants, variant('c', { Waiver_Kind__c: 'Hardship', Amount_Band__c: 'From_100' })];
    const report = reportOf([
      { ...WAIVER, variants: [...four, variant('d', { Waiver_Kind__c: 'Hardship', Amount_Band__c: 'Under_100' })] },
      listed({ key: 'dispute', mainRecord: 'Dispute__c', starts: [start('page', 'ApexPage:lodge_a_dispute')] }),
    ]);
    const folder = run(name, report, { project: name, key });
    fill(folder, 'judging-sheet.csv', { waiver: RECOGNISED, dispute: RECOGNISED });
    return folder;
  }

  it('add up the counts of its projects, draw the sample, and let the word of the maintainer stand', () => {
    const one = run('one');
    judge(one);
    const two = second('two');
    const out = join(root, 'set');
    const args = ['--set', 'flows', '--out', out, one, two];
    // 3 of 6 and 6 of 6 are 9 of 12. Not recognised are the sweep and the stray: 2 of 6.
    const first = numbersIn(out, ...args);
    expect(first).toMatchObject({
      set: 'flows',
      passes: false,
      together: {
        key: { mark1: { count: 9, of: 12, share: 0.75, met: false }, processesFound: { count: 3, of: 4 }, splits: 1 },
        judging: { mark2: { count: 2, of: 6, share: 0.3333, met: false } },
        // A fifth of 6 is 1.2, so 2 are drawn.
        sample: { drawn: 2, checked: 0, verdictsChanged: 0 },
      },
      projects: [{ project: 'waiver-sfdx' }, { project: 'two', key: { mark1: { count: 6, of: 6, met: true } } }],
    });

    // The hashes start with again: b4c9, dispute: caea, sweep: dfd3, stray: e224, waiver: e87e (sha256sum).
    expect(readCsv('sample.csv', read(out, 'sample.csv')).rows.map(({ values }) => values)).toMatchObject([
      { project: 'waiver-sfdx', process: 'again', match: '', verdict: 'partly recognised', 'your verdict': '' },
      { project: 'two', process: 'dispute', match: 'P2 Dispute of a customer', verdict: 'recognised' },
    ]);
    // The maintainer agrees with the second and not with the first, so 3 of 6 are not recognised now.
    fill(out, 'sample.csv', {
      again: { 'your verdict': 'not recognised' },
      dispute: { 'your verdict': 'recognised' },
    });
    expect(numbersIn(out, ...args)).toMatchObject({
      together: {
        judging: { mark2: { count: 3, of: 6, share: 0.5 } },
        sample: { drawn: 2, checked: 2, verdictsChanged: 1 },
      },
      projects: [
        { judging: { mark2: { count: 3, of: 4 } }, sample: { drawn: 1, checked: 1, verdictsChanged: 1 } },
        { judging: { mark2: { count: 0, of: 2 } }, sample: { drawn: 1, checked: 1, verdictsChanged: 0 } },
      ],
    });
  });

  it('leave mark 2 and the sample open as long as one of its runs is not judged', () => {
    const out = join(root, 'set');
    const found = numbersIn(out, '--set', 'flows', '--out', out, run('one'), second('two'));
    // Mark 1 is missed, so the set does not pass, whatever the judging says.
    expect(found).toMatchObject({ passes: false, together: { judging: null, sample: null } });
    expect(existsSync(join(out, 'sample.csv'))).toBe(false);
  });

  it('are refused for one project twice, and for a folder that is no run', () => {
    const one = run('one');
    const copy = join(root, 'copy');
    mkdirSync(copy);
    for (const file of ['process-report.json', 'judging-sheet.csv', 'misses.csv', 'key.yaml', 'run.json']) {
      copyFileSync(join(one, file), join(copy, file));
    }
    const refused = (...folders: string[]): string =>
      numbers('--set', 'flows', '--out', join(root, 'set'), ...folders).stderr;
    expect(refused(one, copy)).toContain('The project "waiver-sfdx" stands in the set twice.');
    expect(refused(join(root, 'nothing'))).toContain('is not the folder of a run: it holds no process-report.json.');
    expect(numbers().stderr).toContain('usage: numbers.ts <folder>');
    expect(numbers('--what').stderr).toContain("Unknown option '--what'");
  });
});
