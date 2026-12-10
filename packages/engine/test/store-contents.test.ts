/**
 * What a comparison reads of a snapshot (decision record 0114): its files, whether it was analysed, the components of
 * its analysis, and the references of the versions it asks for, by their two ends, their kind and their `op`.
 */
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildKey, type ComponentKey } from '../src/core/keys.ts';
import { validateReference, type Reference } from '../src/core/references.ts';
import { writeAnalysis, type AnalysedComponent } from '../src/store/analysis.ts';
import { readReferences, readSnapshotContents } from '../src/store/contents.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { addSnapshotFile, ensureSource, insertSnapshot } from '../src/store/snapshots.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const T0 = '2026-01-31T09:30:00.000Z';
const FILE = 'classes/InvoiceService.cls';
const SERVICE = buildKey({ type: 'ApexClass', fullName: 'InvoiceService' });
const AMOUNT = buildKey({ type: 'CustomField', fullName: 'Invoice__c.Amount__c' });
const sha = (text: string): Uint8Array => new Uint8Array(createHash('sha256').update(text).digest());

/** A reference of the class, found by the parser of Apex at the given line. */
function reference(line: number, more: Partial<Reference>): Reference {
  return validateReference({
    from: SERVICE,
    to: AMOUNT,
    toType: 'CustomField',
    toNameRaw: 'Amount__c',
    kind: 'reads',
    origin: 'parser:apex',
    confidence: 'confirmed',
    resolution: 'resolved',
    location: { file: FILE, line, column: 5 },
    ...more,
  });
}

/** A name that was not found: it has no key, and keeps its type and its spelling. */
const unresolved = (line: number, toType: string, toNameRaw: string, more: Partial<Reference> = {}): Reference =>
  reference(line, { to: null, toType, toNameRaw, resolution: 'unresolved', ...more });

function component(key: ComponentKey, name: string, references: readonly Reference[]): AnalysedComponent {
  return {
    key,
    name,
    definition: { path: FILE, contentHash: sha(`${name} ${String(references.length)}`) },
    attrs: null,
    references,
  };
}

describe.each(DRIVERS)('what a comparison reads of a snapshot, with $name', (driver) => {
  const temp = tempDirs();
  afterEach(temp.cleanUp);
  const open = (): Store => openStore({ path: join(temp.next(), 'orglens.sqlite'), driver });
  const snapshot = (store: Store, name: string): number =>
    store.write(() => {
      const id = insertSnapshot(store, {
        sourceId: ensureSource(store, { name, kind: 'git', createdAt: T0 }),
        status: 'complete',
        startedAt: T0,
        finishedAt: T0,
        engineVersion: '0.2.0',
        orgId: null,
        gitCommit: 'a'.repeat(40),
      });
      addSnapshotFile(store, id, FILE, Buffer.from('class InvoiceService {}'));
      return id;
    });
  const analyse = (store: Store, id: number, references: readonly Reference[]): void => {
    writeAnalysis(store, id, {
      engineVersion: '0.2.0',
      analysedAt: T0,
      types: ['ApexClass'],
      components: [component(SERVICE, 'InvoiceService', references)],
      work: [{ origin: 'parser:apex', components: 1, failedFiles: 0 }],
      issues: [],
    });
  };

  it('says that a snapshot was not analysed, and by which version of the engine it was', () => {
    const store = open();
    const id = snapshot(store, 'repo');
    const before = readSnapshotContents(store, id);
    expect(before.analysedBy).toBeNull();
    expect(before.components.size).toBe(0);
    expect([...before.files.keys()]).toEqual([FILE]);
    analyse(store, id, []);
    const after = readSnapshotContents(store, id);
    expect(after.analysedBy).toBe('0.2.0');
    expect([...after.components]).toEqual([
      [
        SERVICE,
        {
          version: expect.any(Number) as number,
          name: 'InvoiceService',
          // What the version holds of its own, in hex (decision record 0119).
          content: Buffer.from(sha('InvoiceService 0')).toString('hex').toUpperCase(),
        },
      ],
    ]);
    store.close();
  });

  it('gives each reference once by its two ends, its kind and its op, with a key wherever a name can have one', () => {
    const store = open();
    const id = snapshot(store, 'repo');
    analyse(store, id, [
      reference(1, { kind: 'writes', attrs: { via: 'dml', op: 'update' } }),
      // The same write at another place is the same reference.
      reference(9, { kind: 'writes', attrs: { op: 'update' } }),
      // Without attributes, and with attributes without an op.
      reference(2, {}),
      reference(3, { attrs: { via: 'soql' } }),
      // A field the org did not describe, looked for on its object, has the key a field of that name would have.
      unresolved(4, 'CustomField', 'Region__c', { attrs: { object: 'Account' } }),
      unresolved(5, 'ApexClass', 'Missing'),
      // A name that no key can hold keeps its type and its spelling.
      unresolved(6, 'CustomField', 'Bad\tName'),
      // A call of a method or a constructor a class does not declare names the class, the method or `new`, and the
      // number of arguments (decision record 0152).
      unresolved(7, 'ApexClass', 'Wobble', {
        kind: 'calls',
        confidence: 'probable',
        attrs: { via: 'call', class: 'ApexClass:pebble', method: 'Wobble', arguments: 2 },
      }),
      unresolved(8, 'ApexClass', 'Pebble', {
        kind: 'calls',
        confidence: 'probable',
        attrs: { via: 'new', class: 'ApexClass:pebble', arguments: 0 },
      }),
    ]);
    const version = readSnapshotContents(store, id).components.get(SERVICE)?.version ?? 0;
    const references = readReferences(store, [version, version + 1000]);
    expect(references.get(version)).toEqual([
      { from: SERVICE, to: 'ApexClass:missing', kind: 'reads', op: null },
      { from: SERVICE, to: 'ApexClass:pebble new/0', kind: 'calls', op: null },
      { from: SERVICE, to: 'ApexClass:pebble wobble/2', kind: 'calls', op: null },
      { from: SERVICE, to: 'CustomField Bad\tName', kind: 'reads', op: null },
      { from: SERVICE, to: 'CustomField:account.region__c', kind: 'reads', op: null },
      { from: SERVICE, to: AMOUNT, kind: 'reads', op: null },
      { from: SERVICE, to: AMOUNT, kind: 'writes', op: 'update' },
    ]);
    // A version without references, or that the store does not hold, has none.
    expect(references.get(version + 1000)).toEqual([]);
    expect(readReferences(store, []).size).toBe(0);
    store.close();
  });
});
