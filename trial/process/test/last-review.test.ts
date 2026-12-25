/**
 * What the last review before the last measured run found, in both finders, each finding on a small project of the form
 * it describes: a report that nobody could read, processes and lifecycles that were lost, and kinds of case that were
 * hidden by something that says less.
 */
import { describe, expect, it } from 'vitest';
import { findFromFlows } from '../src/finder/flows.ts';
import { readReport, type ListedProcess, type ProcessReport } from '../src/report.ts';
import { cls } from './lives.ts';
import {
  WAIVER,
  flow,
  keysOf,
  madeProject,
  madeReport,
  screenFlow,
  setTo,
  startingAt,
  step,
  to,
  type Made,
} from './made.ts';
import { FIELDS, creates } from './ways.ts';

type Parts = Readonly<Record<string, Made>>;
type Files = Readonly<Record<string, string>>;

const selected = ({ variants }: ListedProcess): unknown[] => variants.map(({ selects }) => selects);
/** The process that starts with the flow `Ask_For_A_Waiver`, on the waiver with its fields. */
const askedFor = async (files: Files): Promise<ListedProcess> =>
  startingAt(await madeReport({ ...WAIVER, ...FIELDS, ...files }), 'Ask_For_A_Waiver');
const tells = (name: string, next: string | null = null): Parts =>
  step(name, next, { actionName: 'emailSimple', actionType: 'emailSimple' });
/** The report of the finder from flows with Apex, as its reader gives it back. */
const apexReport = async (files: Files): Promise<ProcessReport> => {
  const { facts, close } = await madeProject(files, [], { apex: true });
  try {
    return readReport('made', JSON.stringify(findFromFlows(facts)));
  } finally {
    close();
  }
};

describe('a report', () => {
  /** A rule of a decision that asks for an amount from a border on. */
  const from = (name: string, border: number, next: string): Parts => ({
    name,
    label: name,
    conditionLogic: 'and',
    conditions: {
      leftValueReference: 'The_Amount',
      operator: 'GreaterThanOrEqualTo',
      rightValue: { numberValue: border },
    },
    connector: to(next),
  });
  /** Rules by their names, each with a mail of its own, and a mail where none holds. */
  const byAmount = (...names: readonly string[]): Files => ({
    [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
      screens: step('Say_More', 'Lodge_It', {
        fields: { name: 'The_Amount', dataType: 'Number', fieldType: 'InputField', isRequired: true },
      }),
      recordCreates: {
        ...creates('Lodge_It', [setTo('Waiver_Amount__c', '@The_Amount')]),
        connector: to('How_Much'),
      },
      decisions: step('How_Much', null, {
        defaultConnector: to('Tell_The_Rest'),
        defaultConnectorLabel: 'Anything else',
        rules: names.map((name, at) => from(name, 1000 - at, `Tell_${String(at)}`)),
      }),
      actionCalls: [tells('Tell_The_Rest'), ...names.map((_, at) => tells(`Tell_${String(at)}`))],
    }),
  });

  it('can be read where a rule has the name of the way that is left over', async () => {
    const { variants } = await askedFor(byAmount('Otherwise'));
    const decision = 'Flow:ask_for_a_waiver#element:how_much';
    expect(variants.map(({ key }) => key)).toEqual([`${decision}>otherwise`, `${decision}>otherwise 2`]);
    // No name that a rule can have stands in the way.
    const more = await askedFor(byAmount('otherwise', 'Otherwise_2', 'Upheld'));
    expect(new Set(more.variants.map(({ key }) => key)).size).toBe(4);
  });

  it('has a class that is open to a caller and scheduled as two processes', async () => {
    const files = {
      ...WAIVER,
      ...cls(
        'WaiverDoor',
        `@RestResource(urlMapping='/waivers/*')
global class WaiverDoor implements Schedulable {
  @HttpPost
  global static void lodge() { insert new Waiver__c(Name = 'By a caller'); }
  global void execute(SchedulableContext context) { insert new Waiver__c(Name = 'By the clock'); }
}`,
      ),
    };
    const report = await apexReport(files);
    expect(report.processes.map(({ starts }) => starts.map(({ kind }) => kind))).toEqual([['api'], ['schedule']]);
    expect(new Set(keysOf(report)).size).toBe(2);
  });
});

void selected;
