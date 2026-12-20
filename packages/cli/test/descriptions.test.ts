/**
 * What `snapshot` and `coverage` say about the descriptions of the objects of a snapshot of an org, and about the list
 * of its objects (decision records 0085 and 0168), and that the Dependency API is read again after them (decision record
 * 0212).
 *
 * The mock org of the tests of the command line holds Apex classes and no object, so a snapshot of it asks for no
 * description. A test of the command line reaches the database only through the engine. So the engine is wrapped
 * here: it hands out the report of a real snapshot of a repository as one of an org, with the descriptions a test
 * sets, and tells the progress of describing a test sets. The tests of the engine show that a snapshot of an org
 * asks for them (`org-descriptions.test.ts`).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Engine from '@sf-orglens/engine';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

const engineState = vi.hoisted(() => ({
  descriptions: undefined as Engine.DescriptionsReport | null | undefined,
  /**
   * The progress of describing that a snapshot tells, as `[done, total]`, with the time that passes before each in
   * ms. The time is moved on: `Date.now` gives it.
   */
  progress: [] as (readonly [number, number, number])[],
  /** How far the clock was moved on, in ms. */
  later: 0,
  /** The status the report gives the snapshot, where it is not the one the snapshot has. */
  status: undefined as Engine.CoverageReport['snapshot']['status'] | undefined,
  /** Steps of the progress the snapshot tells before the descriptions and after them. */
  before: [] as Engine.SnapshotProgress[],
  after: [] as Engine.SnapshotProgress[],
}));

vi.mock('@sf-orglens/engine', async (original) => {
  const engine = await original<typeof Engine>();
  const asOrg = <Report extends Engine.CoverageReport>(report: Report): Report => {
    const { descriptions } = engineState;
    if (descriptions === undefined) return report;
    const status = engineState.status ?? report.snapshot.status;
    return { ...report, snapshot: { ...report.snapshot, kind: 'org', commit: null, status }, descriptions, issues: [] };
  };
  return {
    ...engine,
    openWorkspace: async (locator?: Engine.WorkspaceLocator): Promise<Engine.Workspace> => {
      const workspace = await engine.openWorkspace(locator);
      return {
        ...workspace,
        snapshot: async (source, options) => {
          for (const step of engineState.before) options?.onProgress?.(step);
          for (const [done, total, after] of engineState.progress) {
            engineState.later += after;
            options?.onProgress?.({ step: 'describing', snapshot: 1, done, total });
          }
          for (const step of engineState.after) options?.onProgress?.(step);
          // A snapshot of an org always takes one (decision record 0215).
          return { ...asOrg(await workspace.snapshot(source, options)), unchanged: false };
        },
        coverage: async (source, options) => asOrg(await workspace.coverage(source, options)),
      };
    },
  };
});

const dirs = tempDirs();
const realNow = Date.now.bind(Date);
afterEach(() => {
  engineState.descriptions = undefined;
  engineState.progress = [];
  engineState.later = 0;
  engineState.status = undefined;
  engineState.before = [];
  engineState.after = [];
  vi.restoreAllMocks();
  dirs.cleanUp();
});

const FILES: Readonly<Record<string, string>> = {
  'orglens.toml': 'schema_version = 1\n[sources.work]\nkind = "git"\n',
  'sfdx-project.json': '{ "packageDirectories": [{ "path": "force-app" }] }\n',
  'force-app/main/default/classes/Parcel.cls': 'public class Parcel {}\n',
  'force-app/main/default/classes/Parcel.cls-meta.xml':
    '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">\n    <apiVersion>66.0</apiVersion>\n    <status>Active</status>\n</ApexClass>\n',
};

function project(): string {
  const dir = dirs.next();
  for (const [path, content] of Object.entries(FILES)) {
    mkdirSync(join(dir, ...path.split('/').slice(0, -1)), { recursive: true });
    writeFileSync(join(dir, ...path.split('/')), content);
  }
  return dir;
}

const LISTED: Engine.ObjectListReport = {
  state: 'whole',
  startedAt: '2026-02-01T08:30:00.000Z',
  readAt: '2026-02-01T08:30:01.400Z',
  requests: 1,
  objects: 1204,
  code: null,
};

const WHOLE: Engine.DescriptionsReport = {
  state: 'whole',
  startedAt: '2026-02-01T08:29:18.000Z',
  readAt: '2026-02-01T08:30:00.000Z',
  requests: 12,
  asked: 12,
  described: 12,
  unknown: 0,
  failed: 0,
  code: null,
  list: LISTED,
};

/** The lines of the coverage after the one about the cross-check: those about the descriptions and the list. */
async function lastLines(dir: string): Promise<string[]> {
  const shown = await orglens(dir, ['coverage', 'work']);
  expect(shown).toMatchObject({ code: 0, stderr: '' });
  // The output ends with a line end, and a blank line stands before the lines about the descriptions.
  const lines = shown.stdout.split('\n').slice(0, -1);
  return lines.slice(lines.lastIndexOf('') + 1);
}

/** The line about the descriptions, which comes before the one about the list. */
async function lastLine(dir: string): Promise<string | undefined> {
  return (await lastLines(dir)).at(-2);
}

describe('the descriptions of the objects of a snapshot, as the command line shows them', () => {
  it('says how many objects the org described, and what it did not describe', async () => {
    const dir = project();
    expect(await orglens(dir, ['snapshot', 'work'])).toMatchObject({ code: 0 });
    // A snapshot of a repository says nothing about descriptions.
    expect((await lastLines(dir)).join('\n')).not.toMatch(/describ|Objects:/);

    engineState.descriptions = WHOLE;
    expect(await lastLine(dir)).toBe(
      'Descriptions: the org described the 12 objects the snapshot holds a file of or its flows read. It took 42 seconds.',
    );
    engineState.descriptions = { ...WHOLE, asked: 1, described: 1, requests: 1, startedAt: WHOLE.readAt };
    expect(await lastLine(dir)).toBe(
      'Descriptions: the org described the object the snapshot holds a file of or its flows read. It took less than a second.',
    );

    engineState.descriptions = { ...WHOLE, state: 'partial', described: 9, unknown: 1, failed: 2, code: 'TIMEOUT' };
    expect(await lastLine(dir)).toBe(
      'Descriptions: the org described 9 of the 12 objects the snapshot holds a file of or its flows read: it does not know 1, and gave no description of 2 (TIMEOUT). It took 42 seconds.',
    );
    engineState.descriptions = {
      ...WHOLE,
      state: 'none',
      described: 0,
      unknown: 12,
      startedAt: '2026-02-01T08:27:48.000Z',
    };
    expect(await lastLine(dir)).toBe(
      'Descriptions: the org described 0 of the 12 objects the snapshot holds a file of or its flows read: it does not know 12. It took 2 minutes and 12 seconds.',
    );
    engineState.descriptions = {
      ...WHOLE,
      state: 'partial',
      described: 11,
      failed: 1,
      code: 'INVALID_SESSION_ID',
      startedAt: '2026-02-01T08:29:00.000Z',
    };
    expect(await lastLine(dir)).toBe(
      'Descriptions: the org described 11 of the 12 objects the snapshot holds a file of or its flows read: it gave no description of 1 (INVALID_SESSION_ID). It took 1 minute.',
    );

    // A snapshot that an earlier version took was not described. One that holds no object asked for nothing.
    engineState.descriptions = null;
    expect(await lastLines(dir)).toEqual([
      'The org was not asked to describe its objects for this snapshot: an earlier version of OrgLens took it.',
    ]);
    engineState.descriptions = { ...WHOLE, asked: 0, described: 0, requests: 0 };
    expect(await lastLines(dir)).toEqual(['Objects: the org listed 1204 objects. It took 1 second.']);

    // The JSON output has the report as the engine gives it.
    engineState.descriptions = WHOLE;
    expect(await orglensJson(dir, ['coverage', 'work'])).toMatchObject({ data: { descriptions: WHOLE } });
  });

  it('says how many objects the org listed, why it gave no list, and that an earlier version did not ask for it', async () => {
    const dir = project();
    expect(await orglens(dir, ['snapshot', 'work'])).toMatchObject({ code: 0 });
    engineState.descriptions = WHOLE;
    expect(await lastLines(dir)).toEqual([
      'Descriptions: the org described the 12 objects the snapshot holds a file of or its flows read. It took 42 seconds.',
      'Objects: the org listed 1204 objects. It took 1 second.',
    ]);
    engineState.descriptions = { ...WHOLE, list: { ...LISTED, objects: 1, readAt: LISTED.startedAt } };
    expect((await lastLines(dir)).at(-1)).toBe('Objects: the org listed 1 object. It took less than a second.');
    engineState.descriptions = {
      ...WHOLE,
      list: { ...LISTED, state: 'none', objects: 0, requests: 3, code: 'TIMEOUT', readAt: '2026-02-01T08:33:00.000Z' },
    };
    expect((await lastLines(dir)).at(-1)).toBe(
      'Objects: the org gave no list of its objects (TIMEOUT). An object of Salesforce that the snapshot holds no file of is known only where the short lists of OrgLens name it. It took 3 minutes.',
    );
    engineState.descriptions = { ...WHOLE, list: null };
    expect((await lastLines(dir)).at(-1)).toBe(
      'The org was not asked for the list of its objects: an earlier version of OrgLens took this snapshot.',
    );
    expect(await orglensJson(dir, ['coverage', 'work'])).toMatchObject({ data: { descriptions: { list: null } } });
    // A snapshot that has not ended, or that failed, may not have got so far, and says nothing of the list it lacks.
    for (const status of ['running', 'failed'] as const) {
      engineState.status = status;
      expect(await lastLines(dir)).toEqual([
        'Descriptions: the org described the 12 objects the snapshot holds a file of or its flows read. It took 42 seconds.',
      ]);
    }
  });

  it('says on the standard error stream when it asks the org to describe the objects, and how far it is', async () => {
    const dir = project();
    engineState.descriptions = WHOLE;
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + engineState.later);
    // A line about how far it is comes once five seconds have passed since the line before, and not before.
    engineState.progress = [
      [0, 12, 0],
      [1, 12, 0],
      [2, 12, 4_000],
      [3, 12, 1_500],
      [4, 12, 0],
      [12, 12, 2_000],
    ];
    const run = await orglens(dir, ['snapshot', 'work']);
    expect(run.code).toBe(0);
    expect(run.stderr.split('\n').filter((line) => line.includes('describ'))).toEqual([
      'Snapshot #1: asking the org to describe the 12 objects the snapshot holds a file of or its flows read.',
      'Snapshot #1: 3 of 12 objects are described.',
    ]);

    // Where the org gave the list of its objects only when it was asked again after the descriptions, a line says that
    // the objects the flows read are described too, and the count goes on from there (decision record 0211).
    engineState.progress = [
      [0, 12, 0],
      [12, 12, 0],
      [12, 14, 0],
      [13, 14, 2_000],
      [14, 14, 6_000],
    ];
    const again = await orglens(project(), ['snapshot', 'work']);
    expect(again.stderr.split('\n').filter((line) => line.includes('describ'))).toEqual([
      'Snapshot #1: asking the org to describe the 12 objects the snapshot holds a file of or its flows read.',
      'Snapshot #1: the org gave the list of its objects when asked again. Asking it to describe the 2 objects its flows read too.',
      'Snapshot #1: 14 of 14 objects are described.',
    ]);
    // Where the snapshot holds no file of an object, the objects the flows read are asked for as the first.
    engineState.progress = [
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ];
    expect(
      (await orglens(project(), ['snapshot', 'work'])).stderr.split('\n').filter((line) => line.includes('describ')),
    ).toEqual(['Snapshot #1: asking the org to describe the object the snapshot holds a file of or its flows read.']);

    // A snapshot of an org that holds no object says nothing of it.
    engineState.progress = [[0, 0, 0]];
    const none = await orglens(project(), ['snapshot', 'work']);
    expect(none.stderr).not.toMatch(/describ/);
  });

  it('says on the standard error stream when it reads the Dependency API again after the descriptions', async () => {
    engineState.descriptions = WHOLE;
    engineState.progress = [
      [0, 12, 0],
      [12, 12, 0],
    ];
    engineState.before = [{ step: 'cross-checking', snapshot: 1, requests: 0, rows: 0 }];
    // The reading stopped where the org could not be reached, and is read again (decision record 0212).
    engineState.after = [{ step: 'cross-checking', snapshot: 1, requests: 0, rows: 0, again: true }];
    const run = await orglens(project(), ['snapshot', 'work']);
    expect(run.code).toBe(0);
    expect(
      run.stderr.split('\n').filter((line) => line.includes('Dependency API') || line.includes('describe the')),
    ).toEqual([
      'Snapshot #1: every chunk is done. Asking the Dependency API of Salesforce which references it knows.',
      'Snapshot #1: asking the org to describe the 12 objects the snapshot holds a file of or its flows read.',
      'Snapshot #1: the reading of the Dependency API stopped where the org could not be reached or did not answer in time. Asking it again.',
    ]);
  });
});
