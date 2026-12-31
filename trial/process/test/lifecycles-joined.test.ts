/**
 * One entry for each record and group of record types, whatever the number of its state fields (`src/lifecycles/join.ts`,
 * work package 4 of docs/plans/process-draft.md).
 */
import { describe, expect, it } from 'vitest';
import type { ProcessReport } from '../src/report.ts';
import { ANSWERED, apartOf, ASKED, ASSESSED, cls, endsOf, lifecyclesOf, STAGE, startsOf, writing } from './lives.ts';
import { filter, flow, keysOf, objectFiles, picklist, setTo, WAIVER, xml } from './made.ts';

/** A waiver with a stage and an answer, each with a life of its own. */
const FILES = {
  ...WAIVER,
  ...objectFiles(
    'Waiver__c',
    { Waiver_Answer__c: { ...picklist(['Open', 'For', 'Against']), trackHistory: true } },
    { enableHistory: true },
  ),
  ...ASKED,
  ...ASSESSED,
  ...ANSWERED,
};
const answering = (from: string, answer: string, ...more: readonly ReturnType<typeof filter>[]): string =>
  writing([setTo('Waiver_Answer__c', answer)], {
    filterLogic: 'and',
    filters: [filter('Waiver_Answer__c', from), ...more],
  });
const type = (name: string) => ({
  [`objects/Waiver__c/recordTypes/${name}.recordType-meta.xml`]: xml('RecordType', {
    fullName: name,
    active: true,
    label: `Of ${name.toLowerCase()}`,
  }),
});
/** The files that the parts of the first entry stand in. */
const filesOf = ({ processes: [one] }: ProcessReport): string[] => [
  ...new Set((one?.evidence ?? []).map(({ path }) => path.split('/').at(-1) ?? '')),
];

describe('two state fields of one record', () => {
  it('are told by one entry, which holds the starts, the moves and the ends of both', async () => {
    const report = await lifecyclesOf({
      ...FILES,
      [flow('Waiver_Gets_An_Answer')]: answering('Open', 'For'),
      [flow('Waiver_Changes_Its_Answer')]: answering('For', 'Against'),
    });
    expect([keysOf(report), apartOf(report)]).toEqual([
      [STAGE],
      ['waiver__c.waiver_answer__c told-with-another-field'],
    ]);
    const [one] = report.processes;
    if (one === undefined) throw new Error('no entry');
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Upheld', 'Waiver_Answer__c=Against']);
    expect(startsOf(one)).toContain('screen-flow ask_for_a_waiver');
    expect(new Set(startsOf(one)).size).toBe(one.starts.length);
    expect(new Set(one.steps.map(({ key, kind }) => `${key} ${kind}`)).size).toBe(one.steps.length);
    // Each part still says where it was read, by its place in the one list of the entry.
    const places = [one.starts, one.steps, one.outcomes].flatMap((parts) => parts.flatMap(({ at }) => at));
    expect(places.every((at) => one.evidence[at] !== undefined)).toBe(true);
    expect(filesOf(report)).toEqual(
      expect.arrayContaining(['Waiver_Is_Answered.flow-meta.xml', 'Waiver_Changes_Its_Answer.flow-meta.xml']),
    );
  });

  it('give one entry every line, doubt, link and unknown that they have', async () => {
    const service = (body: string): Record<string, string> => ({
      ...cls(
        'WaiverService',
        `global class WaiverService {\n    webservice static void work(String how) {\n${body}    }\n}`,
      ),
    });
    const stage = "        update new Waiver__c(Id = null, Waiver_Stage__c = 'Upheld');\n";
    const answer = "        update new Waiver__c(Id = null, Waiver_Answer__c = 'For');\n";
    const own = '        update new Waiver__c(Id = null, Waiver_Answer__c = how);\n';
    const other = {
      [flow('Waiver_Gets_An_Answer')]: answering('Open', 'Against'),
      [flow('Waiver_Changes_Its_Answer')]: answering('For', 'Against'),
    };
    const oneOf = async (body: string) => {
      const [one] = (await lifecyclesOf({ ...FILES, ...other, ...service(body) }, [], { apex: true })).processes;
      if (one === undefined) throw new Error('no entry');
      return one;
    };
    const both = await oneOf(stage + answer + own);
    const step = both.steps.find(({ key }) => key.startsWith('ApexClass:waiverservice#'));
    expect(step?.writes?.map(({ field, value }) => [field, value])).toEqual([
      ['Waiver__c.Waiver_Stage__c', 'Upheld'],
      ['Waiver__c.Waiver_Answer__c', 'For'],
      ['Waiver__c.Waiver_Answer__c', null],
    ]);
    // Each of the two lifecycles names the first of its places in a method.
    expect(step?.at.map((at) => both.evidence[at]?.line)).toEqual([3, 4]);
    expect([both.outcomesInDoubt, both.nameFrom]).toEqual([1, 'label']);
    expect(both.links?.map(({ kind, tier }) => `${kind} ${tier}`)).toEqual([
      'apex-to-record probable',
      'flow-to-flow confirmed',
    ]);
    // The value that Apex works out is one of the answer, whose lifecycle does not give the entry its name.
    expect(both.unknowns).toEqual([{ kind: 'apex-value-no-literal', count: 1 }]);
  });

  it('are told by the entry of the same record types, where only one of them differs by these', async () => {
    const report = await lifecyclesOf({
      ...FILES,
      ...type('Goodwill'),
      ...type('Hardship'),
      [flow('Waiver_Gets_An_Answer')]: answering('Open', 'For'),
      [flow('Goodwill_Gets_Another')]: answering('For', 'Against', filter('RecordType.DeveloperName', 'Goodwill')),
    });
    expect(report.processes.map((one) => [one.key, endsOf(one)])).toEqual([
      ['CustomField:waiver__c.waiver_answer__c>RecordType:waiver__c.goodwill', ['Waiver_Answer__c=Against']],
      [STAGE, ['Waiver_Stage__c=Upheld', 'Waiver_Answer__c=For']],
    ]);
    // The answer has an entry of its own as well, so it is not said to be told with another field.
    expect(apartOf(report)).toEqual([]);
  });
});
