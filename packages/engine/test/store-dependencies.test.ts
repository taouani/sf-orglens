/**
 * The rows of the Dependency API in the store: written with a snapshot, read back as they were written, and
 * kept apart from the references of the analysis.
 */
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  DependencyCut,
  DependencyQuery,
  DependencyReading,
  DependencyRow,
  FlowVersionIds,
} from '../src/sources/dependency-api.ts';
import { readAnalysis, writeAnalysis } from '../src/store/analysis.ts';
import {
  readDependencyReading,
  readDependencyRows,
  readFlowVersionIds,
  readListedIds,
  writeDependencies,
  writeFlowVersions,
} from '../src/store/dependencies.ts';
import { addInventory, markRetrieved } from '../src/store/journal.ts';
import { MIGRATIONS } from '../src/store/migrate.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { ensureSource } from '../src/store/snapshots.ts';
import { codeOf, DRIVERS, tempDirs } from './helpers/store.ts';
import { insertSnapshotOfItsSchema } from './helpers/old-store.ts';

const T0 = '2026-01-31T09:30:00.000Z';
const T1 = '2026-01-31T09:31:10.500Z';
const T2 = '2026-01-31T09:40:00.000Z';

const row = (from: readonly [string, string, string], to: readonly [string, string, string]): DependencyRow => ({
  from: { type: from[0], id: from[1], name: from[2], namespace: null },
  to: { type: to[0], id: to[1], name: to[2], namespace: null },
});

const ROWS: DependencyRow[] = [
  row(['ValidationRule', '03dxx0000000001AAA', 'Amount_Positive'], ['CustomField', '00Nxx0000000001AAA', 'Amount']),
  // A standard object has its name in the place of an id.
  row(['CustomField', '00Nxx0000000002AAA', 'Total'], ['StandardEntity', 'Account', 'Account']),
  {
    from: { type: 'ApexClass', id: '01pxx0000000001AAA', name: 'Billing', namespace: 'pkg' },
    to: { type: 'CustomField', id: '00Nxx0000000001AAA', name: 'Amount', namespace: null },
  },
];

const reading = (more: Partial<DependencyReading> = {}): DependencyReading => ({
  rows: ROWS,
  state: 'whole',
  requests: 1,
  cutOff: 0,
  disagreed: 0,
  failed: 0,
  unproven: 0,
  code: null,
  scope: { wholeTypes: ['ApexClass', 'CustomField'], doubtful: [], unproven: [] },
  kept: 0,
  cuts: [],
  notAsWritten: [],
  ...more,
});

/** What the condition of a query names, with nothing but `more`. */
const query = (more: Partial<DependencyQuery> = {}): DependencyQuery => ({
  from: null,
  notFrom: 0,
  to: null,
  notTo: 0,
  components: 0,
  notComponents: 0,
  ...more,
});

/** Queries a reading did not take as whole, one of each kind of condition (decision record 0184). */
const CUTS: DependencyCut[] = [
  {
    why: 'lacking',
    query: query({ from: 'ApexClass', to: 'CustomField' }),
    rows: 12,
    total: 12,
    lacking: 2,
    code: null,
  },
  {
    why: 'near-limit',
    query: query({ from: 'ApexClass', components: 1 }),
    rows: 1000,
    total: 1000,
    lacking: 0,
    code: null,
  },
  { why: 'failed', query: query({ notFrom: 3 }), rows: 0, total: 0, lacking: 0, code: 'TIMEOUT' },
  { why: 'not-listed', query: query({ from: 'ApexClass', notTo: 2 }), rows: 1500, total: 0, lacking: 1, code: null },
  { why: 'unproven', query: query({ from: 'Flow', notComponents: 250 }), rows: 900, total: 0, lacking: 0, code: null },
];

/** Rows the org filters by another type of target than it writes, per type (decision record 0185). */
const NOT_AS_WRITTEN = [
  { type: 'Profile', rows: 14 },
  { type: 'User', rows: 36 },
];

describe.each(DRIVERS)('the rows of the Dependency API of a snapshot with $name', (driver) => {
  const temp = tempDirs();
  afterEach(temp.cleanUp);
  const open = (): Store => openStore({ path: join(temp.next(), 'orglens.sqlite'), driver });
  const snapshot = (store: Store, name = 'prod'): number =>
    store.write(() =>
      insertSnapshotOfItsSchema(store, {
        sourceId: ensureSource(store, { name, kind: 'org', createdAt: T0 }),
        status: 'complete',
        startedAt: T0,
        finishedAt: T0,
        engineVersion: '0.2.0',
        orgId: null,
        gitCommit: null,
      }),
    );
  const count = (store: Store, table: string): number => Number(store.get(`SELECT count(*) AS n FROM ${table}`)?.['n']);

  it('reads back what was written: how the API was read, and the rows in their order', () => {
    const store = open();
    const id = snapshot(store);
    // A snapshot the API was not asked for has neither.
    expect(readDependencyReading(store, id)).toBeUndefined();
    expect(readDependencyRows(store, id)).toEqual([]);

    store.write(() => {
      writeDependencies(
        store,
        id,
        reading({
          state: 'partial',
          requests: 12,
          cutOff: 2,
          failed: 1,
          unproven: 3,
          code: 'TIMEOUT',
          scope: { wholeTypes: ['CustomField'], doubtful: ['01pxx0000000001'], unproven: ['ApexClass'] },
          cuts: CUTS,
          notAsWritten: NOT_AS_WRITTEN,
        }),
        T1,
      );
    });
    expect(readDependencyReading(store, id)).toEqual({
      state: 'partial',
      readAt: T1,
      requests: 12,
      cutOff: 2,
      failed: 1,
      unproven: 3,
      code: 'TIMEOUT',
      rows: 3,
      // Of which components the rows were read whole, for a refresh (decision record 0179).
      scope: { wholeTypes: ['CustomField'], doubtful: ['01pxx0000000001'], unproven: ['ApexClass'] },
      // Why each query was not taken as whole, in the order of the reading (decision record 0184).
      cuts: CUTS,
      // The rows the org filters by another type of target than it writes, per type (decision record 0185).
      notAsWritten: NOT_AS_WRITTEN,
    });
    expect(readDependencyRows(store, id)).toEqual(ROWS);
    store.close();
  });

  it('reads no account of why queries were not taken as whole that it cannot read', () => {
    const store = open();
    const id = snapshot(store);
    store.write(() => {
      writeDependencies(store, id, reading({ state: 'partial', cutOff: 5, cuts: CUTS }), T1);
    });
    const stored = (cuts: unknown): unknown => {
      store.write(() => {
        store.run('UPDATE snapshot_dependency_reading SET cuts = ? WHERE snapshot_id = ?', JSON.stringify(cuts), id);
      });
      return readDependencyReading(store, id)?.cuts;
    };
    expect(stored(CUTS)).toEqual(CUTS);
    // A reason, a number or a name this version does not know: the account is not read, rather than read in part.
    expect(stored([{ ...CUTS[0], why: 'odd' }])).toBeNull();
    expect(stored([{ ...CUTS[0], rows: -1 }])).toBeNull();
    expect(stored([{ ...CUTS[0], total: 1.5 }])).toBeNull();
    expect(stored([{ ...CUTS[0], code: 7 }])).toBeNull();
    expect(stored([{ ...CUTS[0], query: { ...query(), from: 7 } }])).toBeNull();
    // A type is read back only in the form a condition of the reading names one.
    expect(stored([{ ...CUTS[0], query: { ...query(), to: "Apex' OR 'x" } }])).toBeNull();
    expect(stored([{ ...CUTS[0], query: { ...query(), notTo: null } }])).toBeNull();
    expect(stored([{ ...CUTS[0], query: null }])).toBeNull();
    expect(stored(['near-limit'])).toBeNull();
    // A caller that hands no account leaves none: the reading does not say that nothing was cut off.
    store.write(() => {
      const handed: Parameters<typeof writeDependencies>[2] = { ...reading({ state: 'partial', cutOff: 5 }) };
      writeDependencies(store, id, { ...handed, cuts: undefined }, T1);
    });
    expect(readDependencyReading(store, id)?.cuts).toBeNull();
    // The table takes only an array.
    expect(
      codeOf(() => {
        stored({ why: 'lacking' });
      }),
    ).toBe('STORE_FAILED');
    store.close();
  });

  it('reads no count of rows filtered by another type that it cannot read', () => {
    const store = open();
    const id = snapshot(store);
    store.write(() => {
      writeDependencies(store, id, reading({ notAsWritten: NOT_AS_WRITTEN }), T1);
    });
    const stored = (counts: unknown): unknown => {
      store.write(() => {
        store.run(
          'UPDATE snapshot_dependency_reading SET not_as_written = ? WHERE snapshot_id = ?',
          JSON.stringify(counts),
          id,
        );
      });
      return readDependencyReading(store, id)?.notAsWritten;
    };
    expect(stored(NOT_AS_WRITTEN)).toEqual(NOT_AS_WRITTEN);
    expect(stored([])).toEqual([]);
    // A type that is not built as a name, a count that is no count or of no row: nothing is read, rather than a part.
    expect(stored([{ type: "User' OR 'x", rows: 1 }])).toBeNull();
    expect(stored([{ type: 'User', rows: 0 }])).toBeNull();
    expect(stored([{ type: 'User', rows: 1.5 }])).toBeNull();
    expect(stored([{ type: 'User' }])).toBeNull();
    expect(stored(['User'])).toBeNull();
    // A caller that hands no count leaves none: the reading does not say that it met no such row.
    store.write(() => {
      const handed: Parameters<typeof writeDependencies>[2] = { ...reading() };
      writeDependencies(store, id, { ...handed, notAsWritten: undefined }, T1);
    });
    expect(readDependencyReading(store, id)?.notAsWritten).toBeNull();
    // The table takes only an array.
    expect(
      codeOf(() => {
        stored({ type: 'User', rows: 1 });
      }),
    ).toBe('STORE_FAILED');
    store.close();
  });

  it('replaces what a snapshot held when it is written again, and leaves another snapshot alone', () => {
    const store = open();
    const first = snapshot(store);
    const second = snapshot(store, 'sandbox');
    store.write(() => {
      writeDependencies(store, first, reading(), T1);
      writeDependencies(store, second, reading({ rows: ROWS.slice(0, 2) }), T1);
    });
    // A snapshot that was interrupted while the API was read asks again when it is continued.
    store.write(() => {
      writeDependencies(store, first, reading({ rows: ROWS.slice(2), requests: 4 }), T2);
    });
    expect(readDependencyReading(store, first)).toMatchObject({ readAt: T2, requests: 4, rows: 1 });
    expect(readDependencyRows(store, first)).toEqual(ROWS.slice(2));
    expect(readDependencyReading(store, second)).toMatchObject({ readAt: T1, rows: 2 });
    expect(readDependencyRows(store, second)).toEqual(ROWS.slice(0, 2));
    store.close();
  });

  it('keeps that the org gave no answer, with the code, and no row', () => {
    const store = open();
    const id = snapshot(store);
    store.write(() => {
      writeDependencies(
        store,
        id,
        reading({ rows: [], state: 'none', requests: 3, failed: 2, code: 'INVALID_TYPE' }),
        T1,
      );
    });
    expect(readDependencyReading(store, id)).toEqual({
      state: 'none',
      readAt: T1,
      requests: 3,
      cutOff: 0,
      failed: 2,
      unproven: 0,
      code: 'INVALID_TYPE',
      rows: 0,
      scope: { wholeTypes: ['ApexClass', 'CustomField'], doubtful: [], unproven: [] },
      cuts: [],
      notAsWritten: [],
    });
    // A state the table does not know is refused by it.
    expect(
      codeOf(() => {
        store.write(() => {
          writeDependencies(store, id, reading({ state: 'most' as never }), T1);
        });
      }),
    ).toBe('STORE_FAILED');
    expect(readDependencyReading(store, id)?.state).toBe('none');
    store.close();
  });

  it('is written inside the write of its caller: a write that fails afterwards leaves nothing of it', () => {
    const store = open();
    const id = snapshot(store);
    // The caller writes the issues of the reading in the same step.
    expect(() =>
      store.write(() => {
        writeDependencies(store, id, reading(), T1);
        throw new Error('the step failed');
      }),
    ).toThrow('the step failed');
    expect(readDependencyReading(store, id)).toBeUndefined();
    expect(readDependencyRows(store, id)).toEqual([]);
    store.close();
  });

  it('holds the rows apart from the references: no component, no version and no reference is written for them', () => {
    const store = open();
    const id = snapshot(store);
    store.write(() => {
      writeDependencies(store, id, reading(), T1);
    });
    for (const table of ['component', 'component_version', 'reference', 'snapshot_component']) {
      expect(count(store, table), table).toBe(0);
    }
    // An analysis that replaces the one before does not touch them.
    const analysis = { engineVersion: '0.2.0', analysedAt: T1, types: [], components: [], work: [], issues: [] };
    writeAnalysis(store, id, analysis);
    writeAnalysis(store, id, { ...analysis, analysedAt: T2 });
    expect(readDependencyRows(store, id)).toEqual(ROWS);
    expect(readDependencyReading(store, id)?.rows).toBe(3);
    store.close();
  });

  it('keeps the versions of the flows with the reading, sorted by flow, and replaces them with it', () => {
    const store = open();
    const id = snapshot(store);
    const other = snapshot(store, 'sandbox');
    const versions: FlowVersionIds[] = [
      // A flow with two versions that are neither active nor the latest, sorted by their ids (decision record 0078).
      {
        flow: 'Renew',
        active: '301xx0000000002AAA',
        latest: '301xx0000000003AAA',
        others: ['301xx0000000005AAA', '301xx0000000006AAA'],
      },
      // A flow of a package, and a flow of which no version is active.
      { flow: 'acme__Approve', active: '301xx0000000001AAA', latest: '301xx0000000001AAA', others: [] },
      { flow: 'Draft_Only', active: null, latest: '301xx0000000004AAA', others: ['301xx0000000007AAA'] },
    ];
    expect(readFlowVersionIds(store, id)).toEqual([]);
    store.write(() => {
      writeDependencies(store, id, reading(), T1);
      // The other versions are written in any order, and an id given twice is kept once.
      writeFlowVersions(store, id, [
        {
          flow: 'Renew',
          active: '301xx0000000002AAA',
          latest: '301xx0000000003AAA',
          others: ['301xx0000000006AAA', '301xx0000000005AAA', '301xx0000000006AAA'],
        },
        ...versions.slice(1),
      ]);
      writeDependencies(store, other, reading(), T1);
      writeFlowVersions(store, other, versions.slice(0, 1));
    });
    expect(readFlowVersionIds(store, id)).toEqual([versions[2], versions[0], versions[1]]);
    expect(count(store, 'snapshot_flow_other_version')).toBe(5);
    // A snapshot that is continued reads the API again, and keeps the versions of that reading only.
    store.write(() => {
      writeDependencies(store, id, reading({ requests: 2 }), T2);
      writeFlowVersions(store, id, versions.slice(2));
    });
    expect(readFlowVersionIds(store, id)).toEqual(versions.slice(2));
    expect(readFlowVersionIds(store, other)).toEqual(versions.slice(0, 1));
    expect(count(store, 'snapshot_flow_other_version')).toBe(3);
    // They go with the snapshot, as the rows do.
    store.write(() => store.run('DELETE FROM snapshot WHERE id = ?', id));
    expect(count(store, 'snapshot_flow_version')).toBe(1);
    expect(count(store, 'snapshot_flow_other_version')).toBe(2);
    // An other version belongs to a flow the reading names.
    expect(() =>
      store.write(() =>
        store.run(
          'INSERT INTO snapshot_flow_other_version (snapshot_id, flow, version_id) VALUES (?, ?, ?)',
          other,
          'Unknown',
          '301xx0000000008AAA',
        ),
      ),
    ).toThrow();
    store.close();
  });

  it('goes with its snapshot when the snapshot is removed', () => {
    const store = open();
    const id = snapshot(store);
    const other = snapshot(store, 'sandbox');
    store.write(() => {
      writeDependencies(store, id, reading(), T1);
      writeDependencies(store, other, reading(), T1);
    });
    store.write(() => store.run('DELETE FROM snapshot WHERE id = ?', id));
    expect(count(store, 'snapshot_dependency_reading')).toBe(1);
    expect(count(store, 'snapshot_dependency')).toBe(3);
    expect(readDependencyRows(store, other)).toEqual(ROWS);
    store.close();
  });

  it('gives what the org listed with the id of each component, under the name it came back with, and nothing that only came back', () => {
    const store = open();
    const id = snapshot(store);
    const listed = (type: string, fullName: string, salesforceId: string | null) => ({
      type,
      fullName,
      salesforceId,
      lastModifiedAt: null,
      namespacePrefix: null,
      manageableState: null,
    });
    store.write(() => {
      addInventory(store, id, [
        listed('CustomField', 'Invoice__c.Total__c', '00Nxx0000000002AAA'),
        listed('CustomField', 'Invoice__c.Amount__c', '00Nxx0000000001AAA'),
        // A standard object is listed without an id.
        listed('CustomObject', 'Account', null),
      ]);
      addInventory(store, id, [
        { ...listed('ApexClass', 'pkg__Billing', '01pxx0000000001AAA'), namespacePrefix: 'pkg' },
      ]);
      // A component that came back although the org had not listed it has no id of the org.
      markRetrieved(store, id, [{ type: 'CustomObject', fullName: 'Invoice__c' }]);
      // A component of a package that came back without its prefix has the id under the name it came back with,
      // which is the name the snapshot holds it under (decision record 0076).
      const billing = { type: 'ApexClass', fullName: 'pkg__Billing' };
      markRetrieved(store, id, [{ type: 'ApexClass', fullName: 'Billing' }], { asked: [billing], notFound: [] });
    });
    expect(readListedIds(store, id)).toEqual([
      { type: 'ApexClass', fullName: 'Billing', listedAs: 'pkg__Billing', id: '01pxx0000000001AAA' },
      { type: 'CustomField', fullName: 'Invoice__c.Amount__c', id: '00Nxx0000000001AAA' },
      { type: 'CustomField', fullName: 'Invoice__c.Total__c', id: '00Nxx0000000002AAA' },
      { type: 'CustomObject', fullName: 'Account', id: null },
    ]);
    expect(readListedIds(store, snapshot(store, 'repo'))).toEqual([]);
    store.close();
  });

  it('keeps the comparison with the analysis it was made for, and loses it with the next analysis that has none', () => {
    const store = open();
    const id = snapshot(store);
    const analysis = { engineVersion: '0.2.0', analysedAt: T1, types: [], components: [], work: [], issues: [] };
    const comparison = { rows: 3, missed: [{ from: 'ValidationRule:a.b', to: 'CustomField:a.c' }], agreed: 0 };
    writeAnalysis(store, id, { ...analysis, crossCheck: comparison });
    expect(readAnalysis(store, id)?.crossCheck).toEqual(comparison);
    writeAnalysis(store, id, analysis);
    expect(readAnalysis(store, id)?.crossCheck).toBeNull();
    // What is stored is an object. The table refuses anything else.
    expect(
      codeOf(() =>
        store.write(() => store.run(`UPDATE snapshot_analysis SET cross_check = '[1]' WHERE snapshot_id = ?`, id)),
      ),
    ).toBe('STORE_FAILED');
    store.close();
  });

  it('migrates a database of schema version 5: its snapshots and analyses are there, without a cross-check', () => {
    const path = join(temp.next(), 'orglens.sqlite');
    const old = openStore({ path, driver, migrations: MIGRATIONS.slice(0, 5) });
    const id = snapshot(old);
    writeAnalysisBeforeCrossCheck(old, id);
    old.close();

    const store = openStore({ path, driver });
    expect(store.migrated).toEqual({ from: 5, to: MIGRATIONS.length });
    expect(readAnalysis(store, id)).toMatchObject({ engineVersion: '0.2.0', crossCheck: null });
    expect(readDependencyReading(store, id)).toBeUndefined();
    expect(readDependencyRows(store, id)).toEqual([]);
    store.write(() => {
      writeDependencies(store, id, reading(), T1);
    });
    expect(readDependencyRows(store, id)).toEqual(ROWS);
    store.close();
  });

  it('migrates a database of schema version 10: its versions of flows are there, with no other version', () => {
    const path = join(temp.next(), 'orglens.sqlite');
    const old = openStore({ path, driver, migrations: MIGRATIONS.slice(0, 10) });
    const id = snapshot(old);
    const before: FlowVersionIds = {
      flow: 'Renew',
      active: '301xx0000000002AAA',
      latest: '301xx0000000003AAA',
      others: [],
    };
    old.write(() => {
      writeDependenciesBeforeScope(old, id);
      writeFlowVersions(old, id, [before]);
    });
    old.close();

    const store = openStore({ path, driver });
    expect(store.migrated).toEqual({ from: 10, to: MIGRATIONS.length });
    // A reading from before migration 22 says nothing of which rows it read whole (decision record 0179), nor, before
    // migration 23, why a query was not taken as whole (decision record 0184), nor, before migration 24, which rows the
    // org filters by another type (decision record 0185).
    expect(readDependencyReading(store, id)).toMatchObject({
      state: 'whole',
      rows: ROWS.length,
      scope: null,
      cuts: null,
      notAsWritten: null,
    });
    // A snapshot taken before decision record 0078 keeps the active and the latest version, and no other one.
    expect(readFlowVersionIds(store, id)).toEqual([before]);
    expect(readDependencyRows(store, id)).toEqual(ROWS);
    // A reading after the migration keeps the other versions, and they go with the snapshot.
    const after = { ...before, others: ['301xx0000000005AAA'] };
    store.write(() => {
      writeDependencies(store, id, reading({ requests: 2 }), T2);
      writeFlowVersions(store, id, [after]);
    });
    expect(readFlowVersionIds(store, id)).toEqual([after]);
    store.write(() => store.run('DELETE FROM snapshot WHERE id = ?', id));
    expect(count(store, 'snapshot_flow_other_version')).toBe(0);
    store.close();
  });
});

/** A reading of the rows as the engine wrote it before schema version 22, without its scope. */
function writeDependenciesBeforeScope(store: Store, snapshotId: number): void {
  store.run(
    `INSERT INTO snapshot_dependency_reading (snapshot_id, state, read_at, requests, cut_off, failed, unproven, code)
     VALUES (?, 'whole', ?, 1, 0, 0, 0, NULL)`,
    snapshotId,
    T1,
  );
  ROWS.forEach(({ from, to }, seq) => {
    store.run(
      `INSERT INTO snapshot_dependency
         (snapshot_id, seq, from_type, from_id, from_name, from_namespace, to_type, to_id, to_name, to_namespace)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      snapshotId,
      seq,
      from.type,
      from.id,
      from.name,
      from.namespace,
      to.type,
      to.id,
      to.name,
      to.namespace,
    );
  });
}

/** The row of an analysis as the engine wrote it at schema version 5, before an analysis kept a comparison. */
function writeAnalysisBeforeCrossCheck(store: Store, snapshotId: number): void {
  store.write(() =>
    store.run(
      `INSERT INTO snapshot_analysis (snapshot_id, engine_version, analysed_at, components, refs, types)
       VALUES (?, '0.2.0', ?, 0, 0, '[]')`,
      snapshotId,
      T1,
    ),
  );
}
