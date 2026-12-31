/**
 * The draft of a report: the order of its entries, the questions it asks, the answers it uses and the page it writes,
 * and the marks that are counted on it (docs/plans/process-draft.md).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { readAnswers, writeAnswers, type Answer } from '../src/draft/answers.ts';
import { draftOf, spelledOut, type Draft, type RecordGroup } from '../src/draft/draft.ts';
import { isReadable, judgedOf, marksOf, readJudged, together } from '../src/draft/marks.ts';
import { isFirst, pointsOf, signsOf } from '../src/draft/order.ts';
import { draftPage } from '../src/draft/page.ts';
import type { ListedProcess } from '../src/report.ts';
import { keyOf, listed, remove, reportOf, start, temporaryFolder, variant } from './helpers.ts';

const LODGE = listed({
  key: 'ApexPage:lodge_a_dispute>CustomObject:dispute__c',
  name: 'Lodge a dispute',
  nameFrom: 'label',
  mainRecord: 'Dispute__c',
  starts: [{ ...start('page', 'ApexPage:lodge_a_dispute'), who: { profiles: 2, permissionSets: 1 }, at: [0] }],
  outcomes: ['Dispute__c.Dispute_Status__c=Lodged'],
  evidence: [{ component: 'ApexPage:lodge_a_dispute', path: 'pages/Lodge_A_Dispute.page', line: 1 }],
});
const ANSWER = listed({
  key: 'LightningComponentBundle:disputedesk>CustomObject:dispute__c',
  name: 'disputeDesk',
  nameFrom: 'component',
  mainRecord: 'Dispute__c',
  starts: [{ ...start('component', 'LightningComponentBundle:disputedesk'), at: [0] }],
  outcomes: ['Dispute__c.Dispute_Status__c=Upheld'],
  evidence: [
    { component: 'LightningComponentBundle:disputedesk', path: 'lwc/disputeDesk/disputeDesk.js-meta.xml', line: 1 },
  ],
});
const LOOK = listed({
  key: 'ApexPage:waiver_look>CustomObject:waiver__c',
  name: 'Waiver_Look',
  nameFrom: 'component',
  mainRecord: 'Waiver__c',
  starts: [start('page', 'ApexPage:waiver_look')],
});
const MOVES = listed({
  key: 'CustomField:waiver__c.waiver_stage__c',
  name: 'Waiver: Stage',
  nameFrom: 'label',
  mainRecord: 'Waiver__c',
  starts: [start('record-change', 'Flow:waiver_moves_on')],
  outcomes: ['Waiver__c.Waiver_Stage__c=Upheld'],
});
const REPORT = reportOf([LODGE, ANSWER, LOOK, MOVES], { labels: { 'CustomObject:dispute__c': 'Dispute' } });

const inGroups = (groups: readonly RecordGroup[]): unknown[] =>
  groups.map(({ label, entries }) => [label, ...entries.map(({ title }) => title)]);
const open = ({ questions }: Draft): string[] =>
  questions.flatMap(({ asks, about, answer }) => (answer === null ? [`${asks} ${about}`] : []));
const say = (asks: Answer['asks'], about: string, answer: string): Answer => ({
  asks,
  about,
  answer,
  question: 'As it was asked?',
});

describe('the order of a draft', () => {
  it('gives one point for a start by a person and one for a change of the record by the start itself', () => {
    expect(
      [LODGE, LOOK, MOVES, listed({ key: 'one', mainRecord: 'Waiver__c' })].map((one) => pointsOf(signsOf(one))),
    ).toEqual([2, 1, 1, 0]);
    expect([LODGE, LOOK, MOVES].map(isFirst)).toEqual([true, false, false]);
    // A picklist or a checkbox that the start sets counts as a result does, and what something else sets off does not.
    const [result] = MOVES.outcomes;
    const later = result === undefined ? [] : [{ ...result, setOff: true as const }];
    const looks = [
      { ...LOOK, sets: ['Waiver_Kind__c'] },
      { ...LOOK, sets: [] },
      { ...LOOK, outcomes: later },
    ];
    expect(looks.map(isFirst)).toEqual([true, false, false]);
    const made = { ...start('component', 'ApexClass:waivertally'), byName: true as const };
    expect(signsOf({ starts: [made], outcomes: [] }).byPerson).toBe(false);
    // A call from outside and a time are no person.
    for (const kind of ['api', 'schedule', 'record-change'] as const)
      expect(signsOf({ starts: [start(kind, 'ApexClass:waiverservice')], outcomes: [] }).byPerson).toBe(false);
  });

  it('puts the entries with both signs first, record by record, and writes technical names in words', () => {
    const draft = draftOf(REPORT);
    expect([inGroups(draft.first), inGroups(draft.others), draft.leftOut]).toEqual([
      [['Dispute', 'Lodge a dispute', 'Dispute Desk']],
      // Of two with one point each, the one that shows a result comes first.
      [['Waiver', 'Waiver: Stage', 'Waiver Look']],
      [],
    ]);
    expect(['Lodge_A_Dispute__c', 'lodgeADispute', 'PDFWaiver2Go'].map(spelledOut)).toEqual([
      'Lodge A Dispute',
      'Lodge A Dispute',
      'PDF Waiver2 Go',
    ]);
  });
});

describe('the title of an entry', () => {
  it('is that of what runs, where automation is about a record without a state', () => {
    const tidies = listed({
      key: 'CustomObject:waiver__c',
      name: 'Waiver',
      mainRecord: 'Waiver__c',
      starts: [start('record-change', 'Flow:one'), start('record-change', 'Flow:two')],
    });
    const titleWith = (labels: Record<string, string>): unknown[] =>
      inGroups(draftOf(reportOf([tidies], { labels })).others);
    expect(titleWith({ 'Flow:one': 'Tell the desk', 'Flow:two': 'Ask again' })).toEqual([
      ['Waiver', 'Waiver: Tell the desk and 1 more'],
    ]);
    expect(titleWith({ 'Flow:two': 'Ask again' })).toEqual([['Waiver', 'Waiver: Ask again']]);
    expect(titleWith({})).toEqual([['Waiver', 'Waiver']]);
  });

  it('is a label as it stands, whatever its letters are', () => {
    const labels = ['B2B Waiver: Stage', 'PDFs: Status', '申請: 状態', 'Case (Complaint): Status'];
    const all = labels.map((name, index) => ({ ...MOVES, key: `CustomField:a.b${String(index)}`, name }));
    const { others } = draftOf(reportOf(all));
    expect(others[0]?.entries.map(({ title, isNamed }) => [title, isNamed])).toEqual(labels.map((one) => [one, true]));
  });
});

describe('the questions of a draft', () => {
  it('stand in the order of what they settle', () => {
    expect(open(draftOf(REPORT))).toEqual([
      'record CustomObject:waiver__c',
      'same CustomObject:dispute__c',
      'name LightningComponentBundle:disputedesk',
    ]);
  });

  it('ask for each entry of a record of which some are work', () => {
    const some = draftOf(REPORT, [say('record', 'CustomObject:waiver__c', 'some')]);
    expect(open(some)).toEqual([
      'same CustomObject:dispute__c',
      'entry ApexPage:waiver_look',
      'entry CustomField:waiver__c.waiver_stage__c',
      'name LightningComponentBundle:disputedesk',
    ]);
  });
});

describe('the answers to a draft', () => {
  it('move entries, join them, name them and leave them out, and stay in the file', () => {
    const answers = [
      say('record', 'CustomObject:waiver__c', 'no'),
      say('entry', 'CustomField:waiver__c.waiver_stage__c', 'yes'),
      say('same', 'CustomObject:dispute__c', 'one'),
      say('name', 'LightningComponentBundle:disputedesk', 'Answer a dispute'),
      say('entry', 'Flow:gone_since', 'no'),
    ];
    const draft = draftOf(REPORT, answers);
    // What is said of an entry counts more than what is said of its record.
    expect(inGroups(draft.first)).toEqual([
      ['Dispute', 'Lodge a dispute'],
      ['Waiver', 'Waiver: Stage'],
    ]);
    expect(draft.first[0]?.entries[0]?.parts.map(({ title }) => title)).toEqual(['Answer a dispute']);
    expect([draft.others, draft.leftOut.map(({ title }) => title)]).toEqual([[], ['Waiver Look']]);
    expect(draft.questions).toEqual(answers);
  });

  it('put a part below the work it belongs to, also from the second part', () => {
    const draft = draftOf(reportOf([LODGE, { ...MOVES, mainRecord: 'Dispute__c' }]), [
      say('entry', 'CustomField:waiver__c.waiver_stage__c', 'part'),
    ]);
    expect([inGroups(draft.first), draft.others]).toEqual([[['Dispute', 'Lodge a dispute']], []]);
    expect(draft.first[0]?.entries[0]?.parts.map(({ title }) => title)).toEqual(['Waiver: Stage']);
  });

  it('are read as they were written, and hold after the entry is put to another record', () => {
    const filled = draftOf(REPORT).questions.map((one, index) => (index === 0 ? { ...one, answer: 'yes' } : one));
    const text = writeAnswers(filled);
    expect(readAnswers('answers.yaml', text)).toEqual(filled);
    expect(text).toContain('choices: yes / some / no');
    const moved = draftOf(reportOf([{ ...LOOK, key: 'ApexPage:waiver_look>CustomObject:dispute__c' }]), [
      say('entry', 'ApexPage:waiver_look', 'no'),
    ]);
    expect(moved.leftOut).toHaveLength(1);
  });

  it('are about one entry each, also where two differ in the record or in the record types alone', () => {
    const [stage, type] = ['CustomField:waiver__c.waiver_stage__c', 'RecordType:waiver__c.goodwill'];
    const report = reportOf([
      { ...MOVES, starts: [], outcomes: [] },
      { ...MOVES, key: `${stage}>${type}`, starts: [], outcomes: [] },
      LOOK,
      { ...LOOK, key: 'ApexPage:waiver_look>CustomObject:dispute__c', mainRecord: 'Dispute__c' },
    ]);
    const some = draftOf(report, [say('record', 'CustomObject:waiver__c', 'some')]);
    expect(some.questions.map(({ about }) => about).filter((about) => !about.startsWith('CustomObject:'))).toEqual([
      'ApexPage:waiver_look>CustomObject:dispute__c',
      'ApexPage:waiver_look>CustomObject:waiver__c',
      stage,
      `${stage}>${type}`,
    ]);
    expect(readAnswers('answers.yaml', writeAnswers(some.questions))).toEqual(some.questions);
    const one = draftOf(report, [say('entry', `${stage}>${type}`, 'no')]);
    expect(one.leftOut.map(({ process }) => process.key)).toEqual([`${stage}>${type}`]);
  });

  it('hold where another entry of the same start is gone', () => {
    const other = { ...LOOK, key: 'ApexPage:waiver_look>CustomObject:dispute__c', mainRecord: 'Dispute__c' };
    const asked = draftOf(reportOf([ANSWER, LOOK, other])).questions.map(({ about }) => about);
    expect(asked).toContain(LOOK.key);
    const later = reportOf([ANSWER, LOOK]);
    const named = draftOf(later, [say('entry', LOOK.key, 'yes'), say('name', LOOK.key, 'Check a waiver')]);
    expect(inGroups(named.first)).toContainEqual(['Waiver', 'Check a waiver']);
    expect(open(named).filter((one) => one.includes('waiver_look'))).toEqual([]);
    expect(draftOf(later, [say('entry', LOOK.key, 'no')]).leftOut).toHaveLength(1);
  });

  it('about a record change nothing that they were not asked about', () => {
    const second = { ...LOOK, key: 'ApexPage:dispute_look>CustomObject:dispute__c', mainRecord: 'Dispute__c' };
    const report = reportOf([LODGE, ANSWER, second]);
    const one = draftOf(report, [say('same', 'CustomObject:dispute__c', 'one')]);
    expect(inGroups(one.others)).toEqual([['Dispute', 'Waiver Look']]);
    expect(open(one)).toContain('entry ApexPage:dispute_look');
    // What a person starts and what has a result was no part of the question whether a record is work.
    const no = draftOf(report, [say('record', 'CustomObject:dispute__c', 'no')]);
    expect([no.leftOut.map(({ title }) => title), inGroups(no.first)]).toEqual([
      ['Waiver Look'],
      [['Dispute', 'Lodge a dispute', 'Dispute Desk']],
    ]);
    // A part keeps what starts it and where it ends.
    const page = draftPage(one, report);
    expect(page).toContain(
      '  - Dispute Desk: a person uses the component `disputeDesk`; ends in Dispute Status = Upheld; `lwc/',
    );
  });

  it('can be a name that YAML reads as a number', () => {
    const text = writeAnswers([say('name', 'ApexPage:waiver_look', '2027')]).replace('"2027"', '2027');
    expect(readAnswers('answers.yaml', text)[0]?.answer).toBe('2027');
  });

  it('are refused with every mistake and its line', () => {
    const text = `schema: process-answers/0-trial
answers:
  - { question: One?, answer: perhaps, asks: record, about: 'CustomObject:waiver__c' }
  - { question: Two?, answer: '', asks: name, about: 'ApexPage:waiver_look' }
  - { question: Two?, answer: '', asks: name, about: 'ApexPage:waiver_look' }
  - { question: Three?, answer: [Waiver desk], asks: name, about: 'ApexPage:waiver_desk' }
`;
    expect(() => readAnswers('answers.yaml', text)).toThrow(
      /3 problems[\s\S]*line 3: answers\[0\]\.answer: "perhaps" is none of yes, some, no[\s\S]*line 5: .*is there twice[\s\S]*line 6: answers\[3\]\.answer: It has to be one text/,
    );
  });
});

describe('the page of a draft', () => {
  const page = (processes: ListedProcess[], more: Parameters<typeof reportOf>[1] = {}): string => {
    const report = reportOf(processes, more);
    return draftPage(draftOf(report), report);
  };

  it('says of an entry what starts it, where it ends, what it does and what something else does', () => {
    const text = page(
      [
        {
          ...LODGE,
          steps: [
            { key: 'one', kind: 'create', object: 'Dispute__c', tier: 'probable', at: [] },
            { key: 'two', kind: 'update', tier: 'probable', at: [] },
            { key: 'three', kind: 'create', object: 'Task', setOff: true, tier: 'probable', at: [] },
          ],
          outcomes: [
            ...LODGE.outcomes,
            {
              object: 'Dispute__c',
              field: 'Dispute_Status__c',
              value: 'Upheld',
              checkable: true,
              setOff: true,
              tier: 'probable',
              at: [],
            },
          ],
          variants: [variant('a', { RecordType: 'Late_One' }), variant('b', { Is_Urgent__c: 'true' })],
          unknowns: [{ kind: 'apex-condition-not-read', count: 3 }],
        },
      ],
      { labels: { 'CustomField:dispute__c.dispute_status__c#value:lodged': 'Has been lodged' } },
    );
    expect(text.slice(text.indexOf('### '), text.includes('## Questions') ? text.indexOf('## Questions') : undefined))
      .toBe(`### Dispute

Saving these records may set off more, and the tool does not see when: creates Task; ends in Dispute Status = Upheld. Not read here: conditions in Apex.

#### Lodge a dispute

- **Starts:** a person opens the page \`Lodge_A_Dispute\` (2 profiles and 1 permission set may)
- **Ends in:** Dispute Status = Has been lodged
- **Does:** creates Dispute; updates records of an object that is not known
- **Goes different ways for:** Late One, Is Urgent: yes
- **Files:** \`pages/Lodge_A_Dispute.page:1\`
`);
  });

  it('marks a technical name, and lets no sign of a label change the page', () => {
    const labels = { 'ApexPage:lodge_a_dispute': 'Lodge `it`\n## Second part' };
    const text = page([ANSWER, { ...LODGE, name: 'Lodge | <b>a</b>\n# dispute' }], { labels });
    expect(text).toContain("a person opens the page `Lodge 'it' ## Second part`");
    expect(text).not.toContain('\n## Second part');
    expect(text).toContain('#### Dispute Desk (technical name)');
    expect(text).toContain('#### Lodge \\| \\<b\\>a\\</b\\> \\# dispute\n');
    for (const [name, written] of [
      ['1. Lodge', '1\\. Lodge'],
      ['- Lodge', '\\- Lodge'],
      ['+ Lodge', '\\+ Lodge'],
      ['2 - Lodge 3.', '2 - Lodge 3.'],
    ] as const)
      expect(page([{ ...LODGE, name }], {})).toContain(`#### ${written}\n`);
  });

  it('lists apart what nothing starts and what nobody can open', () => {
    const place = (component: string) => ({ component, path: `flows/${component}`, line: 1 });
    const text = page([], {
      notStarted: [place('Flow:one')],
      unreachable: [place('LightningComponentBundle:two')],
      withoutRecord: [place('ApexClass:three')],
      housekeeping: [{ ...place('Flow:four'), path: '' }],
    });
    expect(text).toContain('## Starts that nothing leads to');
    expect(text).toContain('## Starts that nobody can open');
    expect(text).toContain('- `three` in `flows/ApexClass:three:1`');
    expect(text).toContain('- `four` in a file that is not known');
    expect(text).not.toContain('## First part');
  });
});

describe('the marks of a draft', () => {
  const JUDGED = readJudged(
    'judged.csv',
    `project,entry,starts,verdict,process
waiver-sfdx,ApexPage:lodge_a_dispute>CustomObject:dispute__c,page ApexPage:lodge_a_dispute,recognised,P9
waiver-sfdx,Flow:old>CustomObject:waiver__c,screen-flow Flow:old; page ApexPage:waiver_look,not recognised,
`,
  );

  it('take the verdict of the same entry, or of the one with the most starts in common', () => {
    expect([LODGE, LOOK, MOVES].map((one) => judgedOf(one, JUDGED)?.verdict)).toEqual([
      'recognised',
      'not recognised',
      undefined,
    ]);
  });

  it('count a share of what was judged, and add up over projects', () => {
    const key = keyOf('waiver-sfdx');
    const one = marksOf(REPORT, { ...key, processes: key.processes.slice(0, 1) }, JUDGED);
    expect([one.entries, one.notJudged, one.firstNotRecognised, one.allNotRecognised]).toEqual([
      4,
      2,
      { is: 0, of: 1 },
      { is: 1, of: 2 },
    ]);
    expect(together([one, one]).allNotRecognised).toEqual({ is: 2, of: 4 });
  });

  it('call a name readable that is a label or plain words', () => {
    const named = (name: string, nameFrom: ListedProcess['nameFrom']): boolean =>
      isReadable({ ...LOOK, name, nameFrom: nameFrom ?? 'component' });
    expect([
      named('Waiver_Look', 'component'),
      named('Waiver', 'component'),
      named('Case: Status', 'component'),
      named('waiverLook', 'component'),
      named('waiverLook', 'label'),
      named('Look at it', 'opener'),
    ]).toEqual([false, true, true, false, true, true]);
  });
});

describe('the command of a draft', () => {
  const command = (...given: string[]) => {
    const { stdout, stderr, status } = spawnSync(
      process.execPath,
      [join(import.meta.dirname, '../src/draft.ts'), ...given],
      { encoding: 'utf8' },
    );
    return { text: (stdout + stderr).trim(), status };
  };

  it('writes the page and the questions into the folder of a run, and keeps the answers', () => {
    const root = temporaryFolder();
    try {
      const folder = join(root, 'run');
      mkdirSync(folder);
      writeFileSync(join(folder, 'process-report.json'), JSON.stringify(REPORT));
      writeFileSync(join(folder, 'judging-sheet.csv'), '');
      const record = {
        schema: 'process-run/0-trial',
        project: 'made',
        families: ['other'],
        seconds: 1,
        peakMiB: 1,
        components: 1,
        variantHints: 0,
      };
      writeFileSync(join(folder, 'run.json'), JSON.stringify(record));
      const file = join(folder, 'answers.yaml');
      expect(command(folder)).toMatchObject({
        status: 0,
        text: expect.stringContaining('(3 open questions)') as string,
      });
      expect(readFileSync(join(folder, 'draft.md'), 'utf8')).toContain('2 entries in the second part');
      writeFileSync(file, readFileSync(file, 'utf8').replace('answer: ""', 'answer: no'));
      expect(command(folder)).toMatchObject({
        status: 0,
        text: expect.stringContaining('(2 open questions)') as string,
      });
      expect(readFileSync(join(folder, 'draft.md'), 'utf8')).toContain('## Left out by an answer');
      expect(readFileSync(file, 'utf8')).toContain('answer: no');
      expect(command(folder, '--answers', file)).toMatchObject({ status: 1 });
      expect(command()).toEqual({ status: 1, text: 'usage: draft.ts <folder of a run> [--answers <answers.yaml>]' });
    } finally {
      remove(root);
    }
  }, 60_000);
});
