import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { writeAnalysis } from '../src/store/analysis.ts';
import { openStore } from '../src/store/open.ts';
import {
  addCoverage,
  addIssue,
  addSnapshotFile,
  checkSource,
  ensureSource,
  finishSnapshot,
  insertSnapshot,
  listSnapshots,
  putSnapshotFile,
  readCoverage,
  readIssues,
  readRunningSnapshot,
  readSnapshot,
  snapshotFilesBelow,
  snapshotTreeBelow,
} from '../src/store/snapshots.ts';
import { codeOf, DRIVERS, tempDirs } from './helpers/store.ts';

const T0 = '2026-01-31T09:30:00.000Z';
const T1 = '2026-01-31T09:30:05.250Z';
const ORG = '00Dxx0000000001EAA';
const text = (value: string): Uint8Array => new TextEncoder().encode(value);

describe.each(DRIVERS)('snapshots with $name', (driver) => {
  const temp = tempDirs();
  afterEach(temp.cleanUp);
  const open = () => openStore({ path: join(temp.next(), 'orglens.sqlite'), driver });

  /** A snapshot that is finished, as every snapshot of a Git source is by the end of its transaction. */
  const begin = (store: ReturnType<typeof open>, name = 'repo', status: 'running' | 'complete' = 'complete'): number =>
    insertSnapshot(store, {
      sourceId: ensureSource(store, { name, kind: 'git', createdAt: T0 }),
      status,
      startedAt: T0,
      finishedAt: null,
      engineVersion: '1.2.3',
      orgId: null,
      gitCommit: 'a'.repeat(40),
    });

  it('creates the row of a source once and finds it again', () => {
    const store = open();
    const first = ensureSource(store, { name: 'repo', kind: 'git', createdAt: T0 });
    expect(ensureSource(store, { name: 'repo', kind: 'git', createdAt: T1 })).toBe(first);
    expect(ensureSource(store, { name: 'other', kind: 'git', createdAt: T1 })).not.toBe(first);
    expect(store.all('SELECT name, kind, created_at FROM source ORDER BY id')).toEqual([
      { name: 'repo', kind: 'git', created_at: T0 },
      { name: 'other', kind: 'git', created_at: T1 },
    ]);
    store.close();
  });

  it('refuses a name that belongs to a source of another kind', () => {
    const store = open();
    ensureSource(store, { name: 'prod', kind: 'org', createdAt: T0 });
    expect(codeOf(() => ensureSource(store, { name: 'prod', kind: 'git', createdAt: T0 }))).toBe('SOURCE_INVALID');
    store.close();
  });

  it('stores a snapshot with its files, and reads it back with their number and size', () => {
    const store = open();
    const id = begin(store, 'repo', 'running');
    addSnapshotFile(store, id, 'force-app/classes/A.cls', text('class A {}'));
    addSnapshotFile(store, id, 'force-app/classes/B.cls', text('class B { }'));
    addSnapshotFile(store, id, 'force-app/classes/Empty.cls', new Uint8Array(0));
    // Until it has ended, it is found by its number and as the snapshot that is being taken.
    expect(readSnapshot(store, 'repo')).toBeUndefined();
    expect(readRunningSnapshot(store, 'repo')).toEqual(readSnapshot(store, 'repo', id));
    expect(readSnapshot(store, 'repo', id)).toEqual({
      id,
      source: 'repo',
      kind: 'git',
      status: 'running',
      startedAt: T0,
      finishedAt: null,
      engineVersion: '1.2.3',
      apiVersion: null,
      orgId: null,
      gitCommit: 'a'.repeat(40),
      layout: null,
      files: 3,
      bytes: 21,
      refreshedFrom: null,
      takenOver: 0,
    });
    // How it ended is set at the end, and so is the commit: whether it holds one is known only then.
    finishSnapshot(store, id, { status: 'complete', finishedAt: T1, gitCommit: 'c'.repeat(40) });
    expect(readSnapshot(store, 'repo')).toMatchObject({
      status: 'complete',
      finishedAt: T1,
      gitCommit: 'c'.repeat(40),
    });
    expect(readRunningSnapshot(store, 'repo')).toBeUndefined();
    finishSnapshot(store, id, { status: 'partial', finishedAt: T1, gitCommit: null });
    expect(readSnapshot(store, 'repo')).toMatchObject({ status: 'partial', gitCommit: null });
    store.close();
  });

  it('keeps the layout the files of a snapshot were read with', () => {
    const store = open();
    const layout = {
      presets: ['decomposeCustomLabelsBeta2'],
      customizations: { types: { thing: { id: 'thing', name: 'Thing', suffix: 'thing', directoryName: 'things' } } },
    };
    const id = insertSnapshot(store, {
      sourceId: ensureSource(store, { name: 'repo', kind: 'git', createdAt: T0 }),
      status: 'complete',
      startedAt: T0,
      finishedAt: T1,
      engineVersion: '1.2.3',
      orgId: null,
      gitCommit: null,
      layout,
    });
    expect(readSnapshot(store, 'repo', id)?.layout).toEqual(layout);
    // Only an object is a layout.
    expect(() => store.run("UPDATE snapshot SET layout = '[]' WHERE id = ?", id)).toThrow(/CHECK/);
    expect(() => store.run("UPDATE snapshot SET layout = 'x' WHERE id = ?", id)).toThrow(/CHECK/);
    store.close();
  });

  it('takes the latest finished snapshot for the latest, not one that is being taken or was given up', () => {
    const store = open();
    const finished = begin(store);
    const givenUp = begin(store, 'repo', 'running');
    finishSnapshot(store, givenUp, { status: 'failed', finishedAt: T1, gitCommit: null });
    const running = begin(store, 'repo', 'running');
    expect(readSnapshot(store, 'repo')?.id).toBe(finished);
    expect(readRunningSnapshot(store, 'repo')?.id).toBe(running);
    expect(readSnapshot(store, 'repo', givenUp)?.status).toBe('failed');
    // A source has one snapshot that is being taken at most. Another source has its own.
    expect(codeOf(() => begin(store, 'repo', 'running'))).toBe('STORE_FAILED');
    begin(store, 'other', 'running');
    finishSnapshot(store, running, { status: 'complete', finishedAt: T1, gitCommit: null });
    expect(readSnapshot(store, 'repo')?.id).toBe(running);
    begin(store, 'repo', 'running');
    store.close();
  });

  it('lists every snapshot in the order of its number, with the latest of each source, its analysis and its org', () => {
    const store = open();
    const prod = ensureSource(store, { name: 'prod', kind: 'org', createdAt: T0, orgId: ORG });
    const ofOrg = { startedAt: T0, engineVersion: '1.2.3', apiVersion: '66.0', orgId: ORG, gitCommit: null };
    const first = begin(store);
    finishSnapshot(store, first, { status: 'complete', finishedAt: T1, gitCommit: 'a'.repeat(40) });
    writeAnalysis(store, first, {
      engineVersion: '1.2.4',
      analysedAt: T1,
      types: [],
      components: [],
      work: [],
      issues: [],
    });
    const whole = insertSnapshot(store, { ...ofOrg, sourceId: prod, status: 'partial', finishedAt: T1 });
    const givenUp = begin(store, 'repo', 'running');
    finishSnapshot(store, givenUp, { status: 'failed', finishedAt: T1, gitCommit: null });
    const refresh = insertSnapshot(store, {
      ...ofOrg,
      sourceId: prod,
      status: 'complete',
      finishedAt: T1,
      refreshedFrom: whole,
    });
    const running = insertSnapshot(store, { ...ofOrg, sourceId: prod, status: 'running', finishedAt: null });
    const other = begin(store, 'other');
    // A source whose latest snapshot ended partial, after one that ended complete.
    const half = ensureSource(store, { name: 'half', kind: 'git', createdAt: T0 });
    const ofHalf = {
      sourceId: half,
      startedAt: T0,
      finishedAt: T1,
      engineVersion: '1.2.3',
      orgId: null,
      gitCommit: null,
    };
    const halfComplete = insertSnapshot(store, { ...ofHalf, status: 'complete' });
    const halfPartial = insertSnapshot(store, { ...ofHalf, status: 'partial' });
    const listed = listSnapshots(store);
    expect(listed.map(({ id, source, status, latest }) => [id, source, status, latest])).toEqual([
      [first, 'repo', 'complete', true],
      [whole, 'prod', 'partial', false],
      [givenUp, 'repo', 'failed', false],
      [refresh, 'prod', 'complete', true],
      [running, 'prod', 'running', false],
      [other, 'other', 'complete', true],
      [halfComplete, 'half', 'complete', false],
      [halfPartial, 'half', 'partial', true],
    ]);
    // The latest of each source is the one a command reads where no number is given.
    for (const name of ['repo', 'prod', 'other', 'half']) {
      expect(
        listSnapshots(store, name)
          .filter(({ latest }) => latest)
          .map(({ id }) => id),
      ).toEqual([readSnapshot(store, name)?.id]);
    }
    expect(listed[0]).toEqual({
      id: first,
      source: 'repo',
      kind: 'git',
      status: 'complete',
      startedAt: T0,
      finishedAt: T1,
      engineVersion: '1.2.3',
      apiVersion: null,
      orgId: null,
      gitCommit: 'a'.repeat(40),
      refreshedFrom: null,
      latest: true,
      analysis: { engineVersion: '1.2.4', analysedAt: T1, components: 0, references: 0 },
    });
    expect(listed[3]).toEqual({
      id: refresh,
      source: 'prod',
      kind: 'org',
      status: 'complete',
      startedAt: T0,
      finishedAt: T1,
      engineVersion: '1.2.3',
      apiVersion: '66.0',
      orgId: ORG,
      gitCommit: null,
      refreshedFrom: whole,
      latest: true,
      analysis: null,
    });
    // One source alone, and a name the database does not know.
    expect(listSnapshots(store, 'prod').map(({ id }) => id)).toEqual([whole, refresh, running]);
    expect(listSnapshots(store, 'unknown')).toEqual([]);
    store.close();
  });

  it('lists no snapshot of a database that holds none', () => {
    const store = open();
    ensureSource(store, { name: 'repo', kind: 'git', createdAt: T0 });
    expect(listSnapshots(store)).toEqual([]);
    store.close();
  });

  it('records the API version an org was read with', () => {
    const store = open();
    const id = insertSnapshot(store, {
      sourceId: ensureSource(store, { name: 'prod', kind: 'org', createdAt: T0, orgId: ORG }),
      status: 'complete',
      startedAt: T0,
      finishedAt: T1,
      engineVersion: '1.2.3',
      apiVersion: '66.0',
      orgId: ORG,
      gitCommit: null,
    });
    expect(readSnapshot(store, 'prod', id)).toMatchObject({
      kind: 'org',
      apiVersion: '66.0',
      orgId: ORG,
      gitCommit: null,
    });
    store.close();
  });

  it('ties the name of an org source to the org of its first snapshot', () => {
    const store = open();
    // Nothing is known about a name that has no row, and looking changes nothing.
    expect(checkSource(store, { name: 'prod', kind: 'org', orgId: ORG })).toBeUndefined();
    expect(store.get('SELECT COUNT(*) AS sources FROM source')).toEqual({ sources: 0 });

    const id = ensureSource(store, { name: 'prod', kind: 'org', createdAt: T0, orgId: ORG });
    expect(checkSource(store, { name: 'prod', kind: 'org', orgId: ORG })).toEqual({ id, orgId: ORG });
    expect(ensureSource(store, { name: 'prod', kind: 'org', createdAt: T1, orgId: ORG })).toBe(id);
    const other = '00Dxx0000000002EAA';
    for (const refused of [
      () => checkSource(store, { name: 'prod', kind: 'org', orgId: other }),
      () => ensureSource(store, { name: 'prod', kind: 'org', createdAt: T1, orgId: other }),
    ]) {
      expect(codeOf(refused)).toBe('ORG_MISMATCH');
    }
    expect(store.get("SELECT org_id FROM source WHERE name = 'prod'")).toEqual({ org_id: ORG });

    // A row that names no org yet takes the org of the first snapshot that states one.
    const late = ensureSource(store, { name: 'uat', kind: 'sandbox', createdAt: T0 });
    expect(checkSource(store, { name: 'uat', kind: 'sandbox', orgId: other })).toEqual({ id: late, orgId: null });
    expect(ensureSource(store, { name: 'uat', kind: 'sandbox', createdAt: T1, orgId: other })).toBe(late);
    expect(store.get("SELECT org_id FROM source WHERE name = 'uat'")).toEqual({ org_id: other });
    expect(codeOf(() => checkSource(store, { name: 'uat', kind: 'org', orgId: other }))).toBe('SOURCE_INVALID');
    store.close();
  });

  it('lets a sandbox take a new org only where the configuration names it, and keeps the org of each snapshot', () => {
    // A sandbox gets a new org id when it is refreshed (decision record 0109).
    const store = open();
    const refreshed = '00Dxx0000000003EAA';
    const take = (orgId: string, declaredOrgId: string | null, kind: 'org' | 'sandbox' = 'sandbox'): number => {
      const sourceId = ensureSource(store, {
        name: kind === 'org' ? 'prod' : 'uat',
        kind,
        createdAt: T0,
        orgId,
        declaredOrgId,
      });
      return insertSnapshot(store, {
        sourceId,
        status: 'complete',
        startedAt: T0,
        finishedAt: T1,
        engineVersion: '1.2.3',
        apiVersion: '66.0',
        orgId,
        gitCommit: null,
      });
    };
    const before = take(ORG, null);
    // Without `org_id` the sandbox stands for the org of its last snapshot, and the hint gives the line to write.
    let refused: unknown;
    try {
      checkSource(store, { name: 'uat', kind: 'sandbox', orgId: refreshed });
    } catch (error) {
      refused = error;
    }
    expect(refused).toMatchObject({
      code: 'ORG_MISMATCH',
      hint: `A sandbox gets a new org id when it is refreshed. If this is the sandbox after its refresh, set org_id = "${refreshed}" for the source in orglens.toml: it then takes the new org and keeps the snapshots of the old one. Otherwise give the other org a source of its own.`,
      details: { source: 'uat', declared: ORG, found: refreshed },
    });
    // An `org_id` that names another org than the one read takes nothing either.
    const naming = (declaredOrgId: string): unknown =>
      checkSource(store, { name: 'uat', kind: 'sandbox', orgId: refreshed, declaredOrgId });
    expect(codeOf(() => naming(ORG))).toBe('ORG_MISMATCH');
    expect(codeOf(() => naming('00Dxx0000000004EAA'))).toBe('ORG_MISMATCH');
    // One that names it, also by its 15 characters, lets the sandbox take it, and checking takes nothing.
    expect(naming(refreshed)).toEqual({ id: expect.any(Number) as number, orgId: ORG });
    expect(naming(refreshed.slice(0, 15))).toEqual({ id: expect.any(Number) as number, orgId: ORG });
    expect(store.get("SELECT org_id FROM source WHERE name = 'uat'")).toEqual({ org_id: ORG });

    // Once `org_id` names the new org, the next snapshot takes it, and the one before keeps its own.
    const after = take(refreshed, refreshed);
    expect(store.get("SELECT org_id FROM source WHERE name = 'uat'")).toEqual({ org_id: refreshed });
    expect(readSnapshot(store, 'uat', before)?.orgId).toBe(ORG);
    expect(readSnapshot(store, 'uat', after)?.orgId).toBe(refreshed);
    expect(readSnapshot(store, 'uat')?.id).toBe(after);
    // The old org is now the other one.
    expect(codeOf(() => checkSource(store, { name: 'uat', kind: 'sandbox', orgId: ORG }))).toBe('ORG_MISMATCH');

    // The same org in 15 characters is no other org, and changes nothing.
    expect(checkSource(store, { name: 'uat', kind: 'sandbox', orgId: refreshed.slice(0, 15) })).toEqual({
      id: expect.any(Number) as number,
      orgId: refreshed,
    });

    // An org keeps its org, also where the configuration names another.
    take(ORG, ORG, 'org');
    expect(codeOf(() => take(refreshed, refreshed, 'org'))).toBe('ORG_MISMATCH');
    expect(store.get("SELECT org_id FROM source WHERE name = 'prod'")).toEqual({ org_id: ORG });
    // A Git source has no org.
    expect(readSnapshot(store, 'repo', begin(store))?.orgId).toBeNull();
    store.close();
  });

  it('adds a file to a snapshot that is being taken, or replaces it, and says which', () => {
    const store = open();
    const id = begin(store, 'repo', 'running');
    expect(putSnapshotFile(store, id, 'classes/A.cls', text('one'))).toBe(false);
    expect(putSnapshotFile(store, id, 'classes/B.cls', text('one'))).toBe(false);
    expect(putSnapshotFile(store, id, 'classes/A.cls', text('three'))).toBe(true);
    expect(readSnapshot(store, 'repo', id)).toMatchObject({ files: 2, bytes: 8 });
    store.close();
  });

  it('lists the files below a folder, and none of a folder whose name only starts the same (decision records 0161 and 0207)', () => {
    const store = open();
    const id = begin(store, 'repo', 'running');
    for (const path of [
      'objectTranslations/Thing__c-fr/Size__c.fieldTranslation-meta.xml',
      'objectTranslations/Thing__c-fr/Thing__c-fr.objectTranslation-meta.xml',
      'objectTranslations/Thing__c-fr/deeper/Note.txt',
      'objectTranslations/Thing__c-fr_CA/Size__c.fieldTranslation-meta.xml',
      'objectTranslations/Thing__c-fr-x/Size__c.fieldTranslation-meta.xml',
      'objectTranslations/Thing__c-fr.txt',
    ]) {
      putSnapshotFile(store, id, path, text('one'));
    }
    const below = [
      'objectTranslations/Thing__c-fr/Size__c.fieldTranslation-meta.xml',
      'objectTranslations/Thing__c-fr/Thing__c-fr.objectTranslation-meta.xml',
      'objectTranslations/Thing__c-fr/deeper/Note.txt',
    ];
    expect(snapshotFilesBelow(store, id, 'objectTranslations/Thing__c-fr/')).toEqual(below);
    expect(snapshotFilesBelow(store, id, 'objectTranslations/Thing__c-fr')).toEqual(below);
    expect(snapshotFilesBelow(store, id, 'objectTranslations/Other__c-fr/')).toEqual([]);
    // The tree of the files below a folder holds the same files and reads them (decision record 0207).
    const tree = snapshotTreeBelow(store, id, 'objectTranslations/Thing__c-fr');
    expect(tree.files).toEqual(below);
    expect(new TextDecoder().decode(tree.read('objectTranslations/Thing__c-fr/deeper/Note.txt'))).toBe('one');
    expect(() => tree.read('objectTranslations/Thing__c-fr.txt')).toThrow('is not a file of this snapshot');
    expect(snapshotTreeBelow(store, id, 'flows').files).toEqual([]);
    store.close();
  });

  it('refuses the same path twice in one snapshot', () => {
    const store = open();
    const id = begin(store);
    addSnapshotFile(store, id, 'a.cls', text('one'));
    expect(
      codeOf(() => {
        addSnapshotFile(store, id, 'a.cls', text('two'));
      }),
    ).toBe('STORE_FAILED');
    store.close();
  });

  it('stores the content of a file once for all snapshots that hold it', () => {
    const store = open();
    const first = begin(store);
    const second = begin(store);
    for (const id of [first, second]) {
      addSnapshotFile(store, id, 'a.cls', text('the same content'));
      addSnapshotFile(store, id, 'copy.cls', text('the same content'));
    }
    addSnapshotFile(store, second, 'b.cls', text('other content'));
    expect(store.get('SELECT COUNT(*) AS blobs FROM blob')).toEqual({ blobs: 2 });
    expect(readSnapshot(store, 'repo', first)).toMatchObject({ files: 2, bytes: 32 });
    expect(readSnapshot(store, 'repo', second)).toMatchObject({ files: 3, bytes: 45 });
    store.close();
  });

  it('reads the latest snapshot of a source, or the one with a given id, and none of another source', () => {
    const store = open();
    const first = begin(store);
    const second = begin(store);
    const other = begin(store, 'other');
    expect(readSnapshot(store, 'repo')?.id).toBe(second);
    expect(readSnapshot(store, 'repo', first)?.id).toBe(first);
    expect(readSnapshot(store, 'repo', other)).toBeUndefined();
    expect(readSnapshot(store, 'repo', 999)).toBeUndefined();
    expect(readSnapshot(store, 'unknown')).toBeUndefined();
    store.close();
  });

  it('stores coverage and reads it sorted by type', () => {
    const store = open();
    const id = begin(store);
    addCoverage(store, id, { type: 'CustomField', listed: 31, retrieved: 30, analysed: 0, listing: 'ok', note: null });
    addCoverage(store, id, {
      type: 'ApexClass',
      listed: 12,
      retrieved: 12,
      analysed: 0,
      listing: 'ok',
      note: 'a note',
    });
    expect(readCoverage(store, id)).toEqual([
      { type: 'ApexClass', listed: 12, retrieved: 12, analysed: 0, listing: 'ok', note: 'a note' },
      { type: 'CustomField', listed: 31, retrieved: 30, analysed: 0, listing: 'ok', note: null },
    ]);
    expect(readCoverage(store, begin(store))).toEqual([]);
    store.close();
  });

  it('stores issues and reads them in the order they were recorded, with their details', () => {
    const store = open();
    const id = begin(store);
    const issues = [
      {
        severity: 'warning' as const,
        code: 'FILES_NOT_METADATA',
        message: '2 files are not part of a metadata component.',
        componentKey: null,
        details: { count: 2, paths: ['a.txt', 'b.txt'] },
      },
      {
        severity: 'error' as const,
        code: 'FILE_UNREADABLE',
        message: 'x could not be read.',
        componentKey: 'ApexClass:x',
        details: null,
      },
    ];
    for (const issue of issues) addIssue(store, id, issue);
    // An issue belongs to the reading unless an analysis wrote it.
    expect(readIssues(store, id)).toEqual(issues.map((issue) => ({ ...issue, stage: 'read' })));
    store.close();
  });

  it('removes files, coverage and issues with their snapshot, and keeps the contents', () => {
    const store = open();
    const id = begin(store);
    addSnapshotFile(store, id, 'a.cls', text('content'));
    addCoverage(store, id, { type: 'ApexClass', listed: 1, retrieved: 1, analysed: 0, listing: 'ok', note: null });
    addIssue(store, id, { severity: 'info', code: 'X', message: 'x', componentKey: null, details: null });
    store.run('DELETE FROM snapshot WHERE id = ?', id);
    expect(readCoverage(store, id)).toEqual([]);
    expect(readIssues(store, id)).toEqual([]);
    expect(store.get('SELECT COUNT(*) AS files FROM snapshot_file')).toEqual({ files: 0 });
    expect(store.get('SELECT COUNT(*) AS blobs FROM blob')).toEqual({ blobs: 1 });
    store.close();
  });
});
