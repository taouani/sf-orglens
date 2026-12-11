/**
 * What refers to the changes of each commit of the history of the fixture project (decision record 0120).
 *
 * The history (`fixtures/history`) is written into a repository with a branch for each commit. For each commit,
 * `impactOfChanges` takes a snapshot of its parent and one of the commit, as `orglens impact --base --head` does, and
 * has to name exactly the components the commit adds, removes and changes, with the members and elements of key v5,
 * and to find each component that a verdict of the key says the change reaches.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ChangesReport } from '../src/api/changes.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { MIGRATIONS } from '../src/store/migrate.ts';
import { openStore } from '../src/store/open.ts';
import { ensureSource, insertSnapshot } from '../src/store/snapshots.ts';
import { loadAnswerKey } from './helpers/answer-key.ts';
import { readHistory, writeHistory } from './helpers/fixture-history.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
const key = loadAnswerKey();
const history = readHistory();

const sorted = (keys: Iterable<string>): string[] => [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const refOf = (name: string): string => (name === 'base' ? 'main' : name);

/** The error a piece of work fails with. */
async function failure(work: () => Promise<unknown>): Promise<unknown> {
  try {
    await work();
  } catch (error) {
    return error;
  }
  throw new Error('It did not fail.');
}

describe('what refers to the changes of the history of the fixture project', () => {
  let workspace: Workspace;
  /** The report of each commit against its parent. */
  const reports = new Map<string, ChangesReport>();

  beforeAll(async () => {
    const root = temp.next();
    writeHistory(join(root, 'project'));
    // The same repository a second time, as the org the project is deployed to would hold it: at its first commit.
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n' +
        '[sources.deployed]\nkind = "git"\nrepo = "project"\nref = "main"\n',
    );
    workspace = await openWorkspace({ root, env: {} });
  }, 60_000);
  afterAll(temp.cleanUp);

  it.each(history.map((commit) => [commit.name, commit.parent] as const))(
    'names for the commit %s, against %s, exactly the changes of the key',
    async (name, parent) => {
      const report = await workspace.impactOfChanges('project', { base: refOf(parent), head: refOf(name) });
      reports.set(name, report);
      const change = key.changes.find((one) => one.commit === name);
      expect(report.base.commit).not.toBeNull();
      expect(report.head.commit).not.toBeNull();
      expect(report.comparisonComplete).toBe(true);
      expect([report.notRead, report.notCompared]).toEqual([[], []]);
      expect(report.mayMiss).toBe(false);

      const components = report.changes.filter((one) => one.partOf === null);
      const of = (kind: string): string[] =>
        sorted(components.filter((one) => one.change === kind).map((one) => one.key));
      expect({ added: of('added'), removed: of('removed'), changed: of('changed') }).toEqual({
        added: sorted(change?.added ?? []),
        removed: sorted(change?.removed ?? []),
        changed: sorted((change?.changed ?? []).map((one) => one.component)),
      });
      expect(report.counts).toMatchObject({
        added: change?.added.length ?? 0,
        removed: change?.removed.length ?? 0,
        changed: change?.changed.length ?? 0,
      });
      // The members and elements of the key, each after the component it is part of.
      const parts = new Map<string, string[]>();
      report.changes.forEach((one, at) => {
        if (one.partOf === null) return;
        expect(report.changes.slice(0, at).some((before) => before.key === one.partOf)).toBe(true);
        parts.set(one.partOf, [...(parts.get(one.partOf) ?? []), one.key]);
      });
      expect(Object.fromEntries(parts)).toEqual(
        Object.fromEntries(
          (change?.changed ?? [])
            .filter((one) => one.parts.length > 0)
            .map((one) => [one.component, sorted(one.parts)]),
        ),
      );
      expect(report.counts.parts).toBe([...parts.values()].flat().length);
      // The members a changed class loses, which the key lists as `removed` (version 5).
      const changedKeys = new Set(components.filter((one) => one.change === 'changed').map((one) => one.key));
      expect(
        sorted(
          report.changes
            .filter((one) => one.partOf !== null && changedKeys.has(one.partOf) && one.change === 'removed')
            .map((one) => one.key),
        ),
      ).toEqual(sorted((change?.changed ?? []).flatMap((one) => one.removed)));

      // A component is asked about where it differs itself, a removed one in the first commit and any other in the
      // second. One that differs only through its parts is not, and they are.
      for (const one of report.changes) {
        expect({ key: one.key, askedIn: one.askedIn, about: one.answer?.component.key }).toEqual({
          key: one.key,
          askedIn: one.itself ? (one.change === 'removed' ? 'base' : 'head') : null,
          about: one.itself ? one.key : undefined,
        });
        if (one.answer === null) continue;
        expect(one.answer.snapshot.id).toBe(one.askedIn === 'base' ? report.base.id : report.head.id);
        expect(one.answer.direction).toBe('incoming');
      }
      const listed = new Set(report.changes.map((one) => one.key));
      for (const one of change?.changed ?? []) {
        const held = report.changes.find((reported) => reported.key === one.component);
        expect({ key: one.component, itself: held?.itself }).toEqual({
          key: one.component,
          // A file of labels or of workflow rules changes through its entries, which are changes of their own.
          itself:
            one.parts.length === 0 &&
            !one.component.startsWith('CustomLabels:') &&
            !one.component.startsWith('Workflow:'),
        });
      }
      expect(listed.size).toBe(report.changes.length);
      expect(report.counts.asked).toBe(report.changes.filter((one) => one.answer !== null).length);
      expect(report.counts.results).toBe(
        new Set(report.changes.flatMap((one) => one.answer?.results.map((result) => result.key) ?? [])).size,
      );
    },
    120_000,
  );

  it('finds each component a verdict of the key says a change reaches, or says why not', () => {
    const typeOf = (component: string): string => component.slice(0, component.indexOf(':'));
    const missing: string[] = [];
    const notAnalysed = new Set<string>();
    for (const change of key.changes) {
      const report = reports.get(change.commit);
      for (const verdict of change.verdicts) {
        const answer = report?.changes.find((one) => one.key === verdict.of)?.answer;
        expect(answer, `${change.commit}: ${verdict.of}`).toBeDefined();
        if (answer?.results.some((result) => result.key === verdict.from) === true) continue;
        // The answer says that it does not cover the type of the component. Since permissions are read (decision
        // record 0125), no verdict of the key is of such a type.
        if (answer?.notCovered.notAnalysed.some((gap) => gap.type === typeOf(verdict.from)) === true) {
          notAnalysed.add(typeOf(verdict.from));
          continue;
        }
        missing.push(`${change.commit}: ${verdict.from} -> ${verdict.of}`);
      }
    }
    expect(sorted(notAnalysed)).toEqual([]);
    // The one reference the key marks as a stretch: the names are a list constant of another class, joined into the
    // query, and the analysis reports the object of the query instead.
    expect(missing).toEqual([
      'delete-schema: ApexClass:invoiceselector#method:summaries() -> CustomField:invoice__c.amount__c',
    ]);
    expect(
      key.references
        .filter(
          (one) =>
            one.from === 'ApexClass:invoiceselector#method:summaries()' &&
            one.to === 'CustomField:invoice__c.amount__c',
        )
        .map((one) => one.stretch),
    ).toEqual([true]);
  });

  it('gives each component a verdict of the key says a change reaches that verdict, asked about the change alone', async () => {
    // Asked alone, nothing reads the second commit: a verdict that reads it is the verdict `alone` of the key.
    const wrong: string[] = [];
    let given = 0;
    for (const change of key.changes) {
      const report = reports.get(change.commit);
      const retyped = new Map(
        change.changed.flatMap((one) => (one.type === undefined ? [] : [[one.component, one.type.to]])),
      );
      for (const of of new Set(change.verdicts.map((verdict) => verdict.of))) {
        const to = retyped.get(of);
        const answer = await workspace.impact('project', of, {
          snapshot: report?.base.id,
          change: to === undefined ? { kind: 'delete' } : { kind: 'type', to },
        });
        for (const verdict of change.verdicts.filter((one) => one.of === of)) {
          const result = answer.results.find((one) => one.key === verdict.from);
          if (result === undefined) continue;
          given += 1;
          const expected = verdict.alone ?? verdict.verdict;
          if (result.verdict !== expected)
            wrong.push(
              `${change.commit}: ${verdict.from} on ${of} is ${String(result.verdict)}, the key says ${expected}: ${String(result.why)}`,
            );
        }
      }
    }
    expect(wrong).toEqual([]);
    // The verdicts of the components the answers find: all but the one of the stretch reference. Those of the
    // profile, the permission sets and the group are 21 of them, 6, 13 and 2 (decision record 0125), 3 of them of the
    // application the commit `delete-page` deletes (decision record 0160), 6 are of the members a commit takes away
    // from classes it keeps (decision record 0153), 2 are of the two flows that run the quick action and send the
    // outbound message the commit `delete-configuration` deletes (decision record 0164), and 1 is of the class whose
    // query a flag chooses, which names the amount the commit `delete-schema` deletes (decision record 0173).
    expect(given).toBe(130);
  });

  it('judges a removed component on its delete and a field whose type changed on that change, as the key says', () => {
    const wrong: string[] = [];
    let given = 0;
    for (const change of key.changes) {
      const report = reports.get(change.commit);
      const retyped = new Map(
        change.changed.flatMap((one) => (one.type === undefined ? [] : [[one.component, one.type]])),
      );
      for (const one of report?.changes ?? []) {
        if (one.answer === null) continue;
        const type = retyped.get(one.key);
        // Each part of a removed component is removed too, and asked about on its own.
        expect({ key: one.key, change: one.answer.change }).toEqual({
          key: one.key,
          change:
            one.change === 'removed'
              ? { kind: 'delete' }
              : type === undefined
                ? null
                : { kind: 'type', to: type.to, from: type.from },
        });
        expect(one.answer.verdicts === null).toBe(one.answer.change === null);
      }
      for (const verdict of change.verdicts) {
        const result = report?.changes
          .find((one) => one.key === verdict.of)
          ?.answer?.results.find((one) => one.key === verdict.from);
        if (result === undefined) continue;
        given += 1;
        if (result.verdict !== verdict.verdict)
          wrong.push(
            `${change.commit}: ${verdict.from} on ${verdict.of} is ${String(result.verdict)}: ${String(result.why)}`,
          );
      }
      // The counts of the report are those of its answers, answer by answer.
      const answers = (report?.changes ?? []).flatMap((one) =>
        one.answer?.verdicts === null || one.answer === null ? [] : [one.answer.verdicts],
      );
      expect(report?.counts.verdicts).toEqual({
        refused: answers.reduce((sum, one) => sum + one.refused, 0),
        breaks: answers.reduce((sum, one) => sum + one.breaks, 0),
        unknown: answers.reduce((sum, one) => sum + one.unknown, 0),
        reached: answers.reduce((sum, one) => sum + one.reached, 0),
      });
    }
    expect(wrong).toEqual([]);
    // As asked about the change alone: all but the verdict of the one stretch reference. Of the 6 of the members a
    // commit takes away, 5 read the second commit.
    expect(given).toBe(130);
  });

  it('asks about a change in the snapshot of another source where that holds it', async () => {
    await workspace.snapshot('deployed');
    const report = await workspace.impactOfChanges('project', { base: 'main', head: 'add', in: 'deployed' });
    const deployed = await workspace.coverage('deployed');
    expect(report.in).toMatchObject({ id: deployed.snapshot.id, source: 'deployed', kind: 'git' });
    // What the commit adds the deployed project does not hold, and the file of labels it does.
    for (const one of report.changes) {
      const where = one.answer === null ? null : one.change === 'added' ? 'head' : 'in';
      expect({ key: one.key, askedIn: one.askedIn }).toEqual({ key: one.key, askedIn: where });
    }
    const label = report.changes.find((one) => one.key === 'CustomLabel:discount_too_high');
    expect(label?.askedIn).toBe('head');
    // A removed component is asked about in the deployed project, which holds it as the first commit does.
    const removed = await workspace.impactOfChanges('project', { base: 'main', head: 'delete-schema', in: 'deployed' });
    const alone = reports.get('delete-schema');
    for (const one of removed.changes) {
      expect(one.askedIn).toBe('in');
      expect(one.answer?.snapshot.source).toBe('deployed');
      const before = alone?.changes.find((other) => other.key === one.key)?.answer;
      expect(one.answer?.results.map((result) => result.key)).toEqual(before?.results.map((result) => result.key));
    }
  }, 120_000);

  it('takes no snapshot where Git does not know a commit, so that the latest one stays as it was', async () => {
    const latest = (await workspace.coverage('project')).snapshot.id;
    for (const query of [
      { base: 'main', head: 'no-such-branch' },
      { base: 'no-such-branch', head: 'add' },
    ]) {
      expect(await failure(() => workspace.impactOfChanges('project', query))).toMatchObject({
        code: 'SOURCE_READ_FAILED',
        details: { reason: 'REF_NOT_FOUND', ref: 'no-such-branch' },
      });
    }
    expect((await workspace.coverage('project')).snapshot.id).toBe(latest);
  }, 60_000);

  it('brings an older database up to date for in, and refuses a snapshot of in that was not analysed', async () => {
    const root = temp.next();
    writeHistory(join(root, 'project'));
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n' +
        '[sources.deployed]\nkind = "git"\nrepo = "project"\nref = "main"\n',
    );
    // A database as the version before migration 17 left it, with no snapshot.
    mkdirSync(join(root, '.orglens'));
    const path = join(root, '.orglens', 'orglens.db');
    const [driver] = DRIVERS;
    if (driver === undefined) throw new Error('no driver');
    openStore({ path, driver, migrations: MIGRATIONS.slice(0, 16) }).close();
    const other = await openWorkspace({ root, env: {} });
    expect((await other.status()).store.state).toBe('outdated');
    const changes = (): Promise<unknown> =>
      other.impactOfChanges('project', { base: 'main', head: 'add', in: 'deployed' });
    expect(await failure(changes)).toMatchObject({ code: 'SNAPSHOT_NOT_FOUND', details: { source: 'deployed' } });
    expect((await other.status()).store).toMatchObject({ state: 'ready', schemaVersion: MIGRATIONS.length });

    // A snapshot of the other source as a version before the analysis left it: finished, and not analysed.
    const at = '2026-12-02T09:00:00.000Z';
    const store = openStore({ path, driver });
    try {
      store.write(() =>
        insertSnapshot(store, {
          sourceId: ensureSource(store, { name: 'deployed', kind: 'git', createdAt: at }),
          status: 'complete',
          startedAt: at,
          finishedAt: at,
          engineVersion: '0.0.0',
          orgId: null,
          gitCommit: null,
        }),
      );
    } finally {
      store.close();
    }
    expect(await failure(changes)).toMatchObject({ code: 'SNAPSHOT_NOT_ANALYSED', details: { source: 'deployed' } });
    // Nothing of the project was taken.
    expect(await failure(() => other.coverage('project'))).toMatchObject({ code: 'SNAPSHOT_NOT_FOUND' });
  }, 60_000);

  it('says the error of the analysis alone where only the analysis of the second snapshot fails', async () => {
    const root = temp.next();
    writeHistory(join(root, 'project'));
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n',
    );
    mkdirSync(join(root, '.orglens'));
    const path = join(root, '.orglens', 'orglens.db');
    const [driver] = DRIVERS;
    if (driver === undefined) throw new Error('no driver');
    openStore({ path, driver }).close();
    // From the second snapshot on, the database refuses to store an analysis.
    const direct = new DatabaseSync(path);
    direct.exec(
      `CREATE TRIGGER refuse_analysis BEFORE INSERT ON snapshot_analysis WHEN NEW.snapshot_id > 1
       BEGIN SELECT RAISE(ABORT, 'refused for the test'); END`,
    );
    direct.close();
    const other = await openWorkspace({ root, env: {} });
    // The snapshot of the second commit is stored and is the latest, as the error of the analysis says: the error
    // does not say that the first is.
    expect(await failure(() => other.impactOfChanges('project', { base: 'main', head: 'add' }))).toMatchObject({
      code: 'STORE_FAILED',
      message: expect.stringMatching(
        /^Snapshot #2 of the source "project" is stored, and its analysis failed\. /,
      ) as string,
      details: { source: 'project', snapshot: 2 },
    });
  }, 60_000);

  it('refuses a source of another kind, the source itself with in, and a source of in without a snapshot', async () => {
    const root = temp.next();
    writeHistory(join(root, 'project'));
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n[sources.prod]\nkind = "org"\n',
    );
    const other = await openWorkspace({ root, env: {} });
    expect(await failure(() => other.impactOfChanges('prod', { base: 'main', head: 'add' }))).toMatchObject({
      code: 'SOURCE_INVALID',
    });
    expect(
      await failure(() => other.impactOfChanges('project', { base: 'main', head: 'add', in: 'project' })),
    ).toMatchObject({ code: 'SOURCE_INVALID' });
    expect(
      await failure(() => other.impactOfChanges('project', { base: 'main', head: 'add', in: 'prod' })),
    ).toMatchObject({ code: 'SNAPSHOT_NOT_FOUND', details: { source: 'prod' } });
    // Nothing was taken: the snapshot of the other source is looked for first.
    expect(await failure(() => other.coverage('project'))).toMatchObject({ code: 'SNAPSHOT_NOT_FOUND' });
    expect(
      await failure(() => other.impactOfChanges('project', { base: 'main', head: 'add', depth: 0 })),
    ).toMatchObject({ code: 'INTERNAL' });
  }, 60_000);
});
