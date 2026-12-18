/**
 * What an analysis resolved the files of a snapshot into, kept with the analysis (decision record 0151): read back as
 * it was written, only for the version of OrgLens that analysed the snapshot, and gone with the analysis.
 */
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Resolution } from '../src/sources/resolve.ts';
import { writeAnalysis, type Analysis } from '../src/store/analysis.ts';
import { putBlob } from '../src/store/blobs.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { readResolution } from '../src/store/resolution.ts';
import { ensureSource, insertSnapshot } from '../src/store/snapshots.ts';
import { codeOf, DRIVERS, tempDirs } from './helpers/store.ts';

const T0 = '2026-01-31T09:30:00.000Z';
const VERSION = '0.2.0';

const LEDGER = {
  type: 'ApexClass',
  fullName: 'Ledger',
  files: ['classes/Ledger.cls', 'classes/Ledger.cls-meta.xml'],
};
/** Every field a resolution can hold: a component with files, one inside the file of another, and the problems. */
const RESOLUTION: Resolution = {
  components: [
    LEDGER,
    {
      type: 'CustomLabel',
      fullName: 'Gizmo',
      files: [],
      within: { file: 'labels/CustomLabels.labels-meta.xml', element: 'labels', nameElement: 'fullName' },
    },
  ],
  unresolved: ['stray/notes.txt'],
  problems: [
    { at: 'objects/Broken__c', message: 'The library could not read it.' },
    { at: 'flows/Quill.flow-meta.xml', message: 'Not a flow.', type: 'Flow' },
  ],
  duplicates: [{ type: 'ApexClass', fullName: 'Ledger', paths: ['a/Ledger.cls', 'b/Ledger.cls'] }],
  notRead: ['b/Ledger.cls'],
};

const OTHER: Resolution = { components: [LEDGER], unresolved: [], problems: [], duplicates: [], notRead: [] };

describe.each(DRIVERS)('what an analysis resolved the files of a snapshot into, with $name', (driver) => {
  const temp = tempDirs();
  afterEach(temp.cleanUp);
  const open = (): Store => openStore({ path: join(temp.next(), 'orglens.sqlite'), driver });
  const snapshot = (store: Store, name = 'repo'): number =>
    store.write(() =>
      insertSnapshot(store, {
        sourceId: ensureSource(store, { name, kind: 'git', createdAt: T0 }),
        status: 'complete',
        startedAt: T0,
        finishedAt: T0,
        engineVersion: VERSION,
        orgId: null,
        gitCommit: null,
      }),
    );
  const analysis = (more: Partial<Analysis> = {}): Analysis => ({
    engineVersion: VERSION,
    analysedAt: T0,
    types: [],
    components: [],
    work: [],
    issues: [],
    ...more,
  });
  const count = (store: Store): number => Number(store.get('SELECT count(*) AS n FROM snapshot_resolution')?.['n']);

  it('reads back what the analysis kept, only for the version that analysed the snapshot', () => {
    const store = open();
    const id = snapshot(store);
    // A snapshot without an analysis has none.
    expect(readResolution(store, id, VERSION)).toBeUndefined();
    writeAnalysis(store, id, analysis({ resolution: RESOLUTION }));
    expect(readResolution(store, id, VERSION)).toEqual(RESOLUTION);
    // Another version resolves the files itself.
    expect(readResolution(store, id, '0.3.0')).toBeUndefined();
    store.close();
  });

  it('is kept only where the analysis hands it over, and goes when another analysis replaces it', () => {
    const store = open();
    const id = snapshot(store);
    const other = snapshot(store, 'sandbox');
    writeAnalysis(store, id, analysis({ resolution: RESOLUTION }));
    writeAnalysis(store, other, analysis({ resolution: RESOLUTION }));
    // An analysis that keeps none leaves the comparison to resolve the files.
    writeAnalysis(store, id, analysis());
    expect(readResolution(store, id, VERSION)).toBeUndefined();
    writeAnalysis(store, id, analysis({ resolution: OTHER }));
    expect(readResolution(store, id, VERSION)).toEqual(OTHER);
    expect(readResolution(store, other, VERSION)).toEqual(RESOLUTION);
    expect(count(store)).toBe(2);
    store.close();
  });

  it('keeps only the fields of a resolution', () => {
    const store = open();
    const id = snapshot(store);
    const more = {
      ...RESOLUTION,
      components: RESOLUTION.components.map((component) => ({ ...component, path: 'somewhere' })),
      extra: true,
    } as Resolution;
    writeAnalysis(store, id, analysis({ resolution: more }));
    expect(readResolution(store, id, VERSION)).toEqual(RESOLUTION);
    expect(JSON.stringify(readResolution(store, id, VERSION))).not.toContain('somewhere');
    store.close();
  });

  it('reads a stored text that is no resolution as none, and refuses a blob that is not there', () => {
    const store = open();
    const id = snapshot(store);
    writeAnalysis(store, id, analysis({ resolution: RESOLUTION }));
    const set = (text: string): unknown =>
      store.write(() =>
        store.run(
          'UPDATE snapshot_resolution SET blob_id = ? WHERE snapshot_id = ?',
          putBlob(store, new TextEncoder().encode(text)).id,
          id,
        ),
      );
    for (const text of [
      'not json',
      '[1]',
      '{}',
      '{"components":[{"type":"ApexClass","fullName":"Ledger"}],"unresolved":[],"problems":[],"duplicates":[]}',
      '{"components":[],"unresolved":[1],"problems":[],"duplicates":[]}',
      '{"components":[],"unresolved":[],"problems":[{"at":"x","message":"y","type":2}],"duplicates":[]}',
      '{"components":[],"unresolved":[],"problems":[],"duplicates":[{"type":"ApexClass","fullName":"A"}]}',
      '{"components":[{"type":"A","fullName":"B","files":[],"within":{"file":"f"}}],"unresolved":[],"problems":[],"duplicates":[]}',
      '{"components":[],"unresolved":[],"problems":[],"duplicates":[],"notRead":[1]}',
      // Kept before decision record 0214: a component defined twice held the files of every definition.
      '{"components":[],"unresolved":[],"problems":[],"duplicates":[{"type":"ApexClass","fullName":"A","paths":["a","b"]}]}',
    ]) {
      set(text);
      expect(readResolution(store, id, VERSION)).toBeUndefined();
    }
    // One kept before decision record 0214 without a component defined twice is read, with no file that is not read.
    set('{"components":[],"unresolved":[],"problems":[],"duplicates":[]}');
    expect(readResolution(store, id, VERSION)).toEqual({
      components: [],
      unresolved: [],
      problems: [],
      duplicates: [],
      notRead: [],
    });
    expect(
      codeOf(() =>
        store.write(() => store.run('UPDATE snapshot_resolution SET blob_id = 9999 WHERE snapshot_id = ?', id)),
      ),
    ).toBe('STORE_FAILED');
    store.close();
  });

  it('is kept as a blob, once for snapshots whose files resolve alike', () => {
    const store = open();
    const id = snapshot(store);
    const other = snapshot(store, 'sandbox');
    const blobs = (): number => Number(store.get('SELECT count(*) AS n FROM blob')?.['n']);
    writeAnalysis(store, id, analysis({ resolution: RESOLUTION }));
    expect(blobs()).toBe(1);
    writeAnalysis(store, other, analysis({ resolution: RESOLUTION }));
    expect(blobs()).toBe(1);
    expect(count(store)).toBe(2);
    writeAnalysis(store, other, analysis({ resolution: OTHER }));
    expect(blobs()).toBe(2);
    expect(readResolution(store, id, VERSION)).toEqual(RESOLUTION);
    expect(readResolution(store, other, VERSION)).toEqual(OTHER);
    store.close();
  });

  it('is written in the write of the analysis: an analysis is kept with it or not at all', () => {
    const store = open();
    const id = snapshot(store);
    // What cannot be written as JSON fails the write of the resolution, after the analysis was written.
    const unwritable = {
      ...RESOLUTION,
      components: [{ ...LEDGER, files: [1n] }],
    } as unknown as Resolution;
    expect(() => writeAnalysis(store, id, analysis({ resolution: unwritable }))).toThrow(TypeError);
    expect(store.get('SELECT count(*) AS n FROM snapshot_analysis')).toEqual({ n: 0 });
    expect(count(store)).toBe(0);
    // An analysis the tables refuse, or one of a snapshot that is not there, keeps none either.
    expect(codeOf(() => writeAnalysis(store, id, analysis({ resolution: RESOLUTION, analysedAt: 'yesterday' })))).toBe(
      'STORE_FAILED',
    );
    expect(codeOf(() => writeAnalysis(store, id + 1, analysis({ resolution: RESOLUTION })))).toBe('INTERNAL');
    expect(count(store)).toBe(0);
    store.close();
  });

  it('goes with its snapshot when the snapshot is removed', () => {
    const store = open();
    const id = snapshot(store);
    const other = snapshot(store, 'sandbox');
    writeAnalysis(store, id, analysis({ resolution: RESOLUTION }));
    writeAnalysis(store, other, analysis({ resolution: OTHER }));
    store.write(() => store.run('DELETE FROM snapshot WHERE id = ?', id));
    expect(count(store)).toBe(1);
    expect(readResolution(store, other, VERSION)).toEqual(OTHER);
    store.close();
  });
});
