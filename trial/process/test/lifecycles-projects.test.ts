/**
 * The finder from lifecycles and its command on the two projects for development, held against their keys, in a run
 * without Apex and in one with it.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFacts } from '../src/facts/facts.ts';
import { findFromLifecycles } from '../src/lifecycles/lifecycles.ts';
import { readManifest } from '../src/manifest.ts';
import { meansComponent } from '../src/names.ts';
import { readRun, type Run } from '../src/run-folder.ts';
import { openSnapshot, type StoredSnapshot } from '../src/snapshot.ts';
import { developmentWorkspace, keyOf, keyPath, remove } from './helpers.ts';

const TRIAL = join(import.meta.dirname, '..');
const PROJECTS = ['waiver-sfdx', 'billing-sfdx'] as const;
type Project = (typeof PROJECTS)[number];
const CASES = PROJECTS.flatMap((project) => [false, true].map((apex) => [project, apex] as const));

let root = '';
const runs = new Map<string, Run>();
const folderOf = (project: Project, apex: boolean): string => join(root, `run-${project}-${String(apex)}`);
const runOf = (project: Project, apex: boolean): Run => {
  const found = runs.get(folderOf(project, apex));
  if (found === undefined) throw new Error(`There is no run of ${project}.`);
  return found;
};
const manifestOf = (project: Project): string => join(root, `${project}.yaml`);

beforeAll(async () => {
  ({ root } = await developmentWorkspace());
  const rows = (object: string): string =>
    `  - { object: ${object}, export: ${JSON.stringify(join(TRIAL, `fixture/waiver-sfdx/exports/${object}.csv`))} }`;
  for (const project of PROJECTS) {
    writeFileSync(
      manifestOf(project),
      [
        'version: 1',
        `project: ${project}`,
        'workspace: .',
        `source: ${project}`,
        `key: ${JSON.stringify(keyPath(project))}`,
        ...(project === 'waiver-sfdx' ? ['configuration:', rows('Waiver_Rule__c'), rows('Waiver_Step__c')] : []),
        '',
      ].join('\n'),
    );
  }
  for (const [project, apex] of CASES) {
    const out = folderOf(project, apex);
    const command = [join(TRIAL, 'src/run.ts'), manifestOf(project), '--finder', 'lifecycles', '--out', out];
    const { status, stderr } = spawnSync(process.execPath, [...command, ...(apex ? [] : ['--no-apex'])], {
      encoding: 'utf8',
    });
    if (status !== 0) throw new Error(stderr);
    runs.set(out, readRun(out));
  }
}, 240_000);
afterAll(() => {
  remove(root);
});

/** What became of each process of the key: the listed one that matches it, and how much of its variants and outcomes. */
const matched = ({ scored }: Run): unknown[] =>
  (scored?.score.processes ?? []).map(({ process, listed, foundWrittenOut, foundByNumber, beyond, outcomesHeld }) => [
    process.id,
    listed?.key ?? null,
    { variants: foundWrittenOut.size + foundByNumber, of: process.variantCount, beyond, outcomes: outcomesHeld },
  ]);
const NOTHING = { variants: 0, of: 0, beyond: 0, outcomes: 0 };

describe('the finder from lifecycles', () => {
  it.each([false, true])('finds both processes of the project for waivers, with Apex: %s', (apex) => {
    const { report, scored } = runOf('waiver-sfdx', apex);
    expect([report.finder, report.apex]).toEqual(['lifecycles', apex]);
    expect(matched(runOf('waiver-sfdx', apex))).toEqual([
      ['P1', 'CustomField:waiver__c.waiver_stage__c', { variants: 4, of: 4, beyond: 0, outcomes: 2 }],
      ['P2', 'CustomField:dispute__c.dispute_status__c', { ...NOTHING, outcomes: 2 }],
    ]);
    expect(report.processes.map(({ name, starts }) => [name, starts.map(({ kind }) => kind)])).toEqual([
      // Without Apex nothing creates a dispute. It begins with the button that puts one before the desk.
      ['Dispute: Dispute Status', [apex ? 'page' : 'button']],
      ['Waiver: Waiver Stage', ['screen-flow']],
    ]);
    expect([scored?.score.splits, scored?.score.merges]).toEqual([[], []]);
    expect(report.leftApart).toEqual([]);
    // It empties a field once a week and brings no waiver on.
    expect(report.housekeeping.map(({ component }) => component)).toEqual(['Flow:waiver_sweep']);
  });

  it('puts the moves of a waiver in the order of its stages, with a branch for each way out of one', () => {
    const waiver = runOf('waiver-sfdx', false).report.processes.find(({ name }) => name.startsWith('Waiver'));
    expect(waiver?.steps.map(({ key }) => key)).toEqual([
      'Flow:ask_for_a_waiver#element:lodge_the_waiver',
      'Flow:waiver_moves_on#element:move_it_on',
      'Flow:waiver_moves_on#element:uphold_it',
      'Flow:waiver_moves_on#element:turn_it_down',
    ]);
    expect(new Set(waiver?.branches.map(({ when }) => when.split(':')[0]))).toEqual(
      new Set([
        'Lodged to Under_Assessment',
        'Lodged to Upheld',
        'Lodged to Turned_Down',
        'Under_Assessment to Upheld',
        'Under_Assessment to Turned_Down',
      ]),
    );
  });

  it('finds one process of the billing project without Apex, whose other state field only Apex writes', () => {
    const { report, scored } = runOf('billing-sfdx', false);
    expect(matched(runOf('billing-sfdx', false))).toEqual([
      ['P1', null, { ...NOTHING, of: 2 }],
      ['P2', 'CustomField:invoice__c.sub_status__c', { ...NOTHING, beyond: 2, outcomes: 2 }],
      ['P3', null, { ...NOTHING, of: 3 }],
      ['P4', null, NOTHING],
    ]);
    expect(report.processes).toHaveLength(1);
    expect(report.leftApart).toEqual([]);
    expect([scored?.score.splits, scored?.score.merges]).toEqual([[], []]);
  });

  it('finds with Apex the payment of an invoice as the end of its status', () => {
    const { report, scored } = runOf('billing-sfdx', true);
    expect(matched(runOf('billing-sfdx', true))).toEqual([
      // What a new invoice sets off moves no state, and the screen ends in the same state as the payment.
      ['P1', null, { ...NOTHING, of: 2 }],
      // An invoice has two state fields, and one entry tells of both. It is the reminders by their starts.
      ['P2', 'CustomField:invoice__c.status__c', { ...NOTHING, beyond: 3, outcomes: 3 }],
      ['P3', null, { ...NOTHING, of: 3 }],
      ['P4', null, NOTHING],
    ]);
    const [status, more] = report.processes;
    expect(more).toBeUndefined();
    // A credit note does not know the state Paid. That is one state less of the same life, and no life of its own.
    expect([status?.name, status?.outcomes.map(({ field, value }) => `${field}=${String(value)}`)]).toEqual([
      'Invoice: Status',
      ['Status__c=Paid', 'Status__c=Void', 'Sub_Status__c=Awaiting Approval', 'Sub_Status__c=Reminder Sent'],
    ]);
    expect(status?.starts.map(({ kind, component }) => `${kind} ${component}`)).toEqual([
      'schedule ApexClass:invoicebatch',
      'component AuraDefinitionBundle:invoicepanel',
      'screen-flow Flow:invoice_review_screen',
      'component LightningComponentBundle:invoicesummary',
      'record-change Flow:invoice_after_save',
      'record-change Flow:invoice_sent_process',
    ]);
    // One method pays for three of the starts, and is one way out of the state.
    expect(status?.branches.map(({ when }) => when.split(':')[0]).sort()).toEqual(['Draft to Paid', 'Draft to Void']);
    // The review and the payment share the status of an invoice, and the reminders are told with it, so one entry holds
    // work of all three.
    expect(scored?.score.splits).toEqual([]);
    expect(scored?.score.merges).toHaveLength(2);
    expect(report.leftApart?.map(({ component, why }) => [component, why])).toEqual([
      ['CustomField:invoice__c.sub_status__c', 'told-with-another-field'],
      ['CustomField:invoice_line__c.status__c', 'part-of-its-master'],
    ]);
    expect(report.housekeeping.map(({ component }) => component)).toEqual(['ApexClass:invoicereminderschedule']);
  });

  it.each(CASES)('lists nothing of %s that its key calls no process, with Apex: %s', (project, apex) => {
    const { report } = runOf(project, apex);
    const starts = report.processes.flatMap((one) => one.starts.map(({ component }) => component));
    const named = keyOf(project).notProcesses.filter(({ what }) =>
      starts.some((component) => meansComponent(what, component, report.labels ?? {})),
    );
    expect(named).toEqual([]);
  });

  it.each(PROJECTS)('leaves Apex out of %s where it is told to', (project) => {
    const { coverage, ...rest } = runOf(project, false).report;
    expect(JSON.stringify(rest)).not.toMatch(/Apex(Class|Trigger):/);
    expect([coverage?.triggers.listed, coverage?.callersOfApex.listed]).toEqual([0, 0]);
  });

  it.each(CASES)('gives the same report of %s whatever the order of what is stored, with Apex: %s', (project, apex) => {
    const manifest = readManifest(manifestOf(project), readFileSync(manifestOf(project), 'utf8'));
    const held = openSnapshot(root, project);
    const textOf = (snapshot: StoredSnapshot): string =>
      `${JSON.stringify(findFromLifecycles(readFacts(snapshot, manifest.configuration, { apex })), null, 2)}\n`;
    try {
      const turned: StoredSnapshot = {
        ...held,
        components: new Map([...held.components].reverse()),
        references: [...held.references].reverse(),
      };
      // Another process wrote the report of the run.
      const written = readFileSync(join(folderOf(project, apex), 'process-report.json'), 'utf8');
      expect(textOf(held)).toBe(written);
      expect(textOf(turned)).toBe(written);
    } finally {
      held.close();
    }
  });
});
