/**
 * The finder from flows and its command on the two projects for development, held against their keys, in a run without
 * Apex and in one with it. What starts at a page or a component is found with Apex only.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFacts } from '../src/facts/facts.ts';
import { findFromFlows } from '../src/finder/flows.ts';
import { readManifest } from '../src/manifest.ts';
import { meansComponent } from '../src/names.ts';
import { readReport, type ProcessReport } from '../src/report.ts';
import { readRun, type Run } from '../src/run-folder.ts';
import { openSnapshot, type StoredSnapshot } from '../src/snapshot.ts';
import { developmentWorkspace, keyOf, keyPath, remove } from './helpers.ts';

const TRIAL = join(import.meta.dirname, '..');
const REPOSITORY = join(TRIAL, '../..');
const PROJECTS = ['waiver-sfdx', 'billing-sfdx'] as const;
type Project = (typeof PROJECTS)[number];

let root = '';
const path = (name: string): string => join(root, name);

/** Writes the manifest of a project, with its key and its export files where it has some. */
function writeManifest(name: string, project: Project, withKey: boolean): string {
  const rows =
    project === 'waiver-sfdx'
      ? ['configuration:'].concat(
          ['Waiver_Rule__c', 'Waiver_Step__c'].map(
            (object) =>
              `  - { object: ${object}, export: ${JSON.stringify(join(TRIAL, `fixture/waiver-sfdx/exports/${object}.csv`))} }`,
          ),
        )
      : [];
  writeFileSync(
    path(name),
    [
      'version: 1',
      `project: ${project}`,
      'workspace: .',
      `source: ${project}`,
      ...(withKey ? [`key: ${JSON.stringify(keyPath(project))}`] : []),
      ...rows,
      '',
    ].join('\n'),
  );
  return path(name);
}

const run = (...args: string[]): { status: number | null; stdout: string; stderr: string } => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(TRIAL, 'src/run.ts'), ...args], {
    encoding: 'utf8',
  });
  return { status, stdout, stderr };
};

const runs = new Map<Project, Run>();
const withApex = new Map<Project, Run>();
const runOf = (project: Project, apex = false): Run => {
  const found = (apex ? withApex : runs).get(project);
  if (found === undefined) throw new Error(`There is no run of ${project}.`);
  return found;
};
beforeAll(async () => {
  ({ root } = await developmentWorkspace());
  for (const project of PROJECTS) {
    const manifest = writeManifest(`${project}.yaml`, project, true);
    const { status, stderr } = run(manifest, '--finder', 'flows', '--out', path(`run-${project}`), '--no-apex');
    if (status !== 0) throw new Error(stderr);
    runs.set(project, readRun(path(`run-${project}`)));
    // A run without the switch reads Apex.
    const second = run(manifest, '--finder', 'flows', '--out', path(`run-apex-${project}`));
    if (second.status !== 0) throw new Error(second.stderr);
    withApex.set(project, readRun(path(`run-apex-${project}`)));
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

describe('the finder from flows', () => {
  it('finds both processes of the project for waivers, with every variant, and nothing else', () => {
    const { report, scored } = runOf('waiver-sfdx');
    expect(matched(runOf('waiver-sfdx'))).toEqual([
      ['P1', 'Flow:ask_for_a_waiver>CustomObject:waiver__c', { variants: 4, of: 4, beyond: 0, outcomes: 2 }],
      [
        'P2',
        'ApprovalProcess:dispute__c.dispute_desk>CustomObject:dispute__c',
        { variants: 0, of: 0, beyond: 0, outcomes: 2 },
      ],
    ]);
    expect(report.processes).toHaveLength(2);
    expect([scored?.score.splits, scored?.score.merges]).toEqual([[], []]);
    expect(report.housekeeping.map(({ component }) => component)).toEqual(['Flow:waiver_sweep']);
  });

  it('finds the processes of the billing project that need no Apex', () => {
    const { report, scored } = runOf('billing-sfdx');
    expect(matched(runOf('billing-sfdx'))).toEqual([
      // What a new invoice sets off neither writes nor asks for a state field. An invoice has one, so it is a process of
      // the object. Its variants are the record types, since its first decision only goes by a threshold.
      ['P1', 'CustomObject:invoice__c', { variants: 2, of: 2, beyond: 0, outcomes: 0 }],
      ['P2', 'CustomField:invoice__c.sub_status__c', { variants: 0, of: 0, beyond: 2, outcomes: 1 }],
      ['P3', 'Flow:invoice_review_screen>CustomObject:invoice__c', { variants: 3, of: 3, beyond: 0, outcomes: 0 }],
      // It starts at a component of a page, and its steps are of Apex.
      ['P4', null, { variants: 0, of: 0, beyond: 0, outcomes: 0 }],
    ]);
    expect(report.processes).toHaveLength(3);
    expect([scored?.score.splits, scored?.score.merges]).toEqual([[], []]);
    expect(
      report.processes.find(({ key }) => key === 'CustomObject:invoice__c')?.starts.map((one) => one.component),
    ).toEqual([
      'Flow:invoice_before_save',
      'Flow:invoice_ledger_notice',
      'WorkflowRule:invoice__c.stamp_code_when_paid',
    ]);
    expect(report.housekeeping).toEqual([]);
  });

  it('finds with Apex what it finds of the project for waivers without it, and the trigger as a later step', () => {
    const { report, scored } = runOf('waiver-sfdx', true);
    expect(report.apex).toBe(true);
    const [waiver] = matched(runOf('waiver-sfdx'));
    expect(matched(runOf('waiver-sfdx', true))).toEqual([
      waiver,
      // The page is where a dispute starts. Without Apex it starts with the button that submits it for approval.
      ['P2', 'ApexPage:lodge_a_dispute>CustomObject:dispute__c', { variants: 0, of: 0, beyond: 0, outcomes: 2 }],
    ]);
    expect(report.processes).toHaveLength(2);
    const dispute = report.processes.find(({ key }) => key.startsWith('ApexPage:'));
    expect([dispute?.name, dispute?.starts.map(({ kind, who }) => [kind, who]), dispute?.tier]).toEqual([
      'Lodge a dispute',
      [['page', { permissionSets: 1 }]],
      'probable',
    ]);
    // The controller lodges it, a user submits it, and the desk answers.
    expect(dispute?.steps.slice(0, 6).map(({ kind }) => kind)).toEqual([
      'create',
      'submit',
      'update',
      'approve',
      'update',
      'update',
    ]);
    expect([scored?.score.splits, scored?.score.merges]).toEqual([[], []]);
    expect(report.coverage?.triggers).toEqual({ listed: 1, of: 1 });
    const asked = report.processes.find(({ key }) => key.startsWith('Flow:'));
    expect(asked?.steps.map(({ key, kind, tier }) => [key, kind, tier])).toContainEqual([
      'ApexTrigger:waiver_has_arrived',
      'update',
      'possible',
    ]);
  });

  it('finds with Apex the processes of the billing project whose chain passes Apex or that a class goes on with', () => {
    const { report, scored } = runOf('billing-sfdx', true);
    expect(matched(runOf('billing-sfdx', true))).toEqual([
      // With the values that Apex writes the status is a state field, and the flow before the save asks for it. What
      // tells the ledger is still of the object, and its variants are the record types.
      ['P1', 'CustomObject:invoice__c', { variants: 2, of: 2, beyond: 0, outcomes: 0 }],
      // The batch class voids invoices, so it is a start of the process of the status, of the kind `schedule`.
      ['P2', 'CustomField:invoice__c.status__c', { variants: 0, of: 0, beyond: 2, outcomes: 2 }],
      // The screen calls a method that marks the invoice as paid.
      ['P3', 'Flow:invoice_review_screen>CustomObject:invoice__c', { variants: 3, of: 3, beyond: 0, outcomes: 1 }],
      // Two components pay an invoice with the same method. Each is a start, so each is a process of its own.
      [
        'P4',
        'AuraDefinitionBundle:invoicepanel>CustomObject:invoice__c',
        { variants: 0, of: 0, beyond: 2, outcomes: 1 },
      ],
    ]);
    expect(report.processes).toHaveLength(7);
    // The process of the other state field shares with P2, as the class that reminds does, and the second component
    // with P4.
    expect([scored?.score.splits.length, scored?.score.merges.length]).toEqual([3, 0]);
    const ofStatus = report.processes.find(({ key }) => key === 'CustomField:invoice__c.status__c');
    expect(ofStatus?.starts.map(({ kind, component }) => [kind, component])).toEqual([
      ['record-change', 'Flow:invoice_before_save'],
      ['schedule', 'ApexClass:invoicebatch'],
    ]);
    expect(ofStatus?.outcomes.map(({ field, value, tier }) => [field, value, tier])).toContainEqual([
      'Status__c',
      'Void',
      'probable',
    ]);
    // The class that reminds writes no state field. It leaves a task for somebody, so it is a process of its own, and
    // the key has it as a start of P2.
    const reminds = report.processes.find(({ key }) => key.startsWith('ApexClass:invoicereminderschedule'));
    expect([reminds?.mainRecord, reminds?.starts.map(({ kind }) => kind)]).toEqual(['Invoice__c', ['schedule']]);
    expect(report.housekeeping).toEqual([]);
    expect(report.coverage?.triggers).toEqual({ listed: 2, of: 3 });
  });

  it('writes the sample report of the trial from the project for waivers, byte for byte', async () => {
    // The command wrote it for the snapshot of this test. `vitest -u` writes the sample anew.
    const written = readFileSync(path('run-apex-waiver-sfdx/process-report.json'), 'utf8');
    await expect(written).toMatchFileSnapshot('../sample/process-report.json');
  });

  it.each(PROJECTS)('gives the same bytes of %s from a second run with Apex', (project) => {
    const { status, stderr } = run(path(`${project}.yaml`), '--finder', 'flows', '--out', path(`run-again-${project}`));
    expect([status, stderr]).toEqual([0, '']);
    expect(readFileSync(path(`run-again-${project}/process-report.json`), 'utf8')).toBe(
      readFileSync(path(`run-apex-${project}/process-report.json`), 'utf8'),
    );
  });

  it.each(PROJECTS)('lists nothing of %s that its key calls no process', (project) => {
    for (const apex of [false, true]) {
      const { report } = runOf(project, apex);
      const starts = report.processes.flatMap((one) => one.starts.map(({ component }) => component));
      const named = keyOf(project).notProcesses.filter(({ what }) =>
        starts.some((component) => meansComponent(what, component, report.labels ?? {})),
      );
      expect(named).toEqual([]);
    }
  });

  it.each(PROJECTS)('leaves Apex out of %s and says how much of it no process holds', (project) => {
    const { report } = runOf(project);
    expect(report.apex).toBe(false);
    const { coverage, ...rest } = report;
    expect(JSON.stringify(rest)).not.toMatch(/Apex(Class|Trigger):/);
    expect(coverage?.triggers.listed).toBe(0);
    expect(coverage?.callersOfApex.listed).toBe(0);
  });

  const SWITCH = [
    [false, 'run'],
    [true, 'run-apex'],
  ] as const;
  it.each(PROJECTS.flatMap((project) => SWITCH.map(([apex, folder]) => [project, apex, folder] as const)))(
    'gives the same report of %s whatever the order of its components and references, with Apex: %s',
    (project, apex, folder) => {
      const manifest = readManifest(path(`${project}.yaml`), readFileSync(path(`${project}.yaml`), 'utf8'));
      const held = openSnapshot(root, project);
      const reportOf = (snapshot: StoredSnapshot): ProcessReport =>
        findFromFlows(readFacts(snapshot, manifest.configuration, { apex }));
      try {
        const turned: StoredSnapshot = {
          ...held,
          components: new Map([...held.components].reverse()),
          references: [...held.references].reverse(),
        };
        const text = JSON.stringify(reportOf(held));
        expect(JSON.stringify(reportOf(turned))).toBe(text);
        expect(readReport(project, text)).toEqual(JSON.parse(text));
        // Another process read the same snapshot for the folder of the run.
        expect(`${JSON.stringify(JSON.parse(text), null, 2)}\n`).toBe(
          readFileSync(path(`${folder}-${project}/process-report.json`), 'utf8'),
        );
      } finally {
        held.close();
      }
    },
  );
});

describe('the command of a run', () => {
  it('writes what it measured, and prints no name of the project', () => {
    const { record } = runOf('waiver-sfdx');
    expect(record).toMatchObject({ project: 'waiver-sfdx', variantHints: 0 });
    expect(record.seconds).toBeGreaterThan(0);
    expect(record.peakMiB).toBeGreaterThan(0);
    expect(record.components).toBeGreaterThan(0);
  });

  it('runs without a key, and reads Apex unless it is told not to', () => {
    const manifest = writeManifest('no-key.yaml', 'waiver-sfdx', false);
    const { status, stdout, stderr } = run(manifest, '--finder', 'flows', '--out', path('run-no-key'));
    expect([status, stderr]).toEqual([0, '']);
    expect(stdout).toMatch(/\(2 processes\)\n$/);
    expect(existsSync(path('run-no-key/misses.csv'))).toBe(false);
    const { scored, report } = readRun(path('run-no-key'));
    expect(scored).toBeNull();
    expect(report.apex).toBe(true);
    expect(report).toEqual(runOf('waiver-sfdx', true).report);
    expect(runOf('waiver-sfdx').report.apex).toBe(false);
  });

  it('says in one sentence what is wrong with what it was given', () => {
    const manifest = path('waiver-sfdx.yaml');
    const refusals = [
      [manifest, '--finder', 'flows'],
      [manifest, '--finder', 'words', '--out', path('new')],
      [path('none.yaml'), '--finder', 'flows', '--out', path('new')],
      [manifest, '--finder', 'flows', '--out', path('run-waiver-sfdx')],
      [manifest, '--finder', 'flows', '--out', join(REPOSITORY, 'trial/process/out')],
      [manifest, '--finder', 'flows', '--colour'],
    ].map((args) => {
      const { status, stdout, stderr } = run(...args);
      expect([status, stdout]).toEqual([1, '']);
      return stderr.trimEnd().split('\n');
    });
    expect(refusals.every(({ length }) => length === 1)).toBe(true);
    expect(refusals.map(([only]) => only?.replaceAll(root, '<root>').replaceAll('\\', '/'))).toEqual([
      'usage: run.ts <manifest.yaml> --finder <flows|lifecycles> --out <folder> [--no-apex] [--no-words]',
      'There is no finder "words". Those there are: flows, lifecycles.',
      'There is no manifest <root>/none.yaml.',
      '<root>/run-waiver-sfdx already holds a run. Give this one a folder of its own.',
      expect.stringContaining('is inside the repository') as string,
      expect.stringContaining("Unknown option '--colour'") as string,
    ]);
    expect(existsSync(path('new'))).toBe(false);
  });

  it('checks the workspace, the key, the export files and the folder before the work', () => {
    mkdirSync(path('empty'));
    writeFileSync(path('a-file'), 'held\n');
    const manifestWith = (name: string, lines: readonly string[]): string => {
      writeFileSync(path(name), ['version: 1', 'project: waiver-sfdx', 'source: waiver-sfdx', ...lines, ''].join('\n'));
      return path(name);
    };
    const refusals = [
      [manifestWith('no-workspace.yaml', ['workspace: nowhere'])],
      [manifestWith('no-database.yaml', ['workspace: empty'])],
      [manifestWith('no-key-file.yaml', ['workspace: .', 'key: none.yaml'])],
      [
        manifestWith('no-export.yaml', [
          'workspace: .',
          'configuration:',
          '  - { object: Waiver_Rule__c, export: none.csv }',
        ]),
      ],
      [path('waiver-sfdx.yaml'), path('a-file')],
    ].map(([manifest = '', out = path('new')]) => {
      const { status, stdout, stderr } = run(manifest, '--finder', 'flows', '--out', out, '--no-apex');
      expect([status, stdout]).toEqual([1, '']);
      return stderr.trimEnd().split('\n');
    });
    expect(refusals.every(({ length }) => length === 1)).toBe(true);
    expect(refusals.map(([only]) => only?.replaceAll(root, '<root>').replaceAll('\\', '/'))).toEqual([
      'There is no workspace <root>/nowhere.',
      'The workspace <root>/empty holds no database. Take a snapshot of the source first.',
      'There is no key <root>/none.yaml.',
      'There is no export file <root>/none.csv, which the manifest names for Waiver_Rule__c.',
      '<root>/a-file is a file. A run writes into a folder.',
    ]);
    expect(existsSync(path('new'))).toBe(false);
  });
});
