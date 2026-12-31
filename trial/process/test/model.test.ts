/** The check of what a language model claims, and the sheets that hide who wrote a draft. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InputError } from '../src/checked.ts';
import { isFirst } from '../src/draft/order.ts';
import { blindSheet, unblinded } from '../src/model/blind.ts';
import { checkClaims, readClaims, type ClaimedEntry } from '../src/model/claims.ts';
import { factsPage } from '../src/model/facts-page.ts';
import { readReport, type ListedProcess, type ProcessReport } from '../src/report.ts';
import { openSnapshot, type StoredSnapshot } from '../src/snapshot.ts';
import { developmentWorkspace, listed, remove, start } from './helpers.ts';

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

  it('come back with the verdicts at the entries they are of', () => {
    const { entries } = blindSheet('B', report, 'seed');
    const rows = [...entries.keys()].map((name) => `${name},partly recognised,p1`);
    const text = unblinded('it', ['entry,verdict,process', ...rows].join('\n'), 'waiver-sfdx', entries);
    expect(text).toContain('waiver-sfdx,one,page ApexPage:a,partly recognised,p1');
    expect(text).toContain('waiver-sfdx,two,button QuickAction:b,partly recognised,p1');
  });

  it('are refused where a verdict is missing', () => {
    const { entries } = blindSheet('B', report, 'seed');
    expect(() => unblinded('it', 'entry,verdict,process\nB-01,,\n', 'x', entries)).toThrow(/1 rows .* 1 are missing/);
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
});
