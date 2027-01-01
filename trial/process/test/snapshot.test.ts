/** The reader of a stored snapshot, on a workspace the test makes from both projects for development. */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { engineVersion } from '../../../packages/engine/src/core/version.ts';
import { MIGRATIONS } from '../../../packages/engine/src/store/migrate.ts';
import { openStore, type Store } from '../../../packages/engine/src/store/open.ts';
import { readCsv } from '../src/csv.ts';
import { labelKey, meansComponent } from '../src/names.ts';
import type { StartKind } from '../src/report.ts';
import { openSnapshot, type StoredSnapshot } from '../src/snapshot.ts';
import { developmentWorkspace, keyOf, remove, temporaryFolder } from './helpers.ts';

/** Every store that is opened, so that a test can try to write through the one the reader opened. */
const opened = vi.hoisted((): { stores: Store[] } => ({ stores: [] }));
vi.mock('../../../packages/engine/src/store/open.ts', async (importOriginal) => {
  const actual = await importOriginal<{ openStore: typeof openStore }>();
  return {
    ...actual,
    openStore: (...options: Parameters<typeof openStore>): Store => {
      const store = actual.openStore(...options);
      opened.stores.push(store);
      return store;
    },
  };
});

let root = '';
let errors: string[] = [];
beforeAll(async () => {
  ({ root, errors } = await developmentWorkspace());
});
afterAll(() => {
  remove(root);
});

const database = (): string => join(root, '.orglens', 'orglens.db');
const databaseHash = (): string => createHash('sha256').update(readFileSync(database())).digest('hex');

function withSnapshot<T>(source: string, work: (snapshot: StoredSnapshot) => T): T {
  const snapshot = openSnapshot(root, source);
  try {
    return work(snapshot);
  } finally {
    snapshot.close();
  }
}

describe('a stored snapshot', () => {
  it('of both projects is taken and analysed without an error', () => {
    expect(errors).toEqual([]);
  });

  it('gives the components with their parents, files and attributes', () => {
    withSnapshot('waiver-sfdx', ({ components }) => {
      const flows = [...components.values()].filter(({ key }) => /^Flow:[^#]+$/.test(key));
      expect(flows.map(({ name }) => name).sort()).toEqual(['Ask_For_A_Waiver', 'Waiver_Moves_On', 'Waiver_Sweep']);
      expect(components.get('Flow:waiver_moves_on#element:step_left' as never)).toMatchObject({
        parent: 'Flow:waiver_moves_on',
        name: 'Waiver_Moves_On.Step_Left',
        path: 'force-app/main/default/flows/Waiver_Moves_On.flow-meta.xml',
      });
      expect(components.get('ApexClass:lodgeadisputecontroller#method:lodge()' as never)?.parent).toBe(
        'ApexClass:lodgeadisputecontroller',
      );
      // The three field updates of the dispute, which stand in the file of its workflow rules.
      expect([...components.keys()].filter((key) => key.startsWith('WorkflowFieldUpdate:'))).toHaveLength(3);
    });
  });

  it('gives the references with their kinds and places', () => {
    withSnapshot('waiver-sfdx', ({ references }) => {
      expect(references).toContainEqual(
        expect.objectContaining({
          from: 'ApexClass:lodgeadisputecontroller#method:lodge()',
          to: 'CustomField:dispute__c.dispute_status__c',
          kind: 'writes',
        }),
      );
      expect(references).toContainEqual(
        expect.objectContaining({ from: 'ApexPage:lodge_a_dispute', to: 'ApexClass:lodgeadisputecontroller' }),
      );
    });
  });

  it('gives the files as the project holds them, also of a type no analyser reads', () => {
    withSnapshot('waiver-sfdx', ({ files }) => {
      const path = 'force-app/main/default/approvalProcesses/Dispute__c.Dispute_Desk.approvalProcess-meta.xml';
      expect(files.files).toContain(path);
      expect(Buffer.from(files.read(path))).toEqual(readFileSync(join(root, 'waiver-sfdx', path)));
    });
  });

  it('gives every component of the billing project, also those that stand below others', () => {
    withSnapshot('billing-sfdx', ({ components, references }) => {
      expect([...components.keys()].filter((key) => /^Flow:[^#]+$/.test(key))).toHaveLength(10);
      expect(components.has('ApexTrigger:invoicelinetrigger#inner:linetotals/var:total' as never)).toBe(true);
      expect(references.length).toBeGreaterThan(components.size);
    });
  });

  it('gives every component of an org that has more on one level than a call takes arguments', () => {
    // Node.js gives a call room for about 125,000 arguments. The snapshot of a large org had more components than that
    // which nothing contains, and the reader ended with "Maximum call stack size exceeded".
    const more = 130_000;
    const large = temporaryFolder();
    try {
      cpSync(root, large, { recursive: true });
      const store = openStore({ path: join(large, '.orglens', 'orglens.db') });
      store.run(
        `WITH RECURSIVE made (number) AS (SELECT 1 UNION ALL SELECT number + 1 FROM made WHERE number < ?)
         INSERT INTO component (key) SELECT 'CustomLabel:made_' || number FROM made`,
        more,
      );
      store.run(
        `INSERT INTO component_version (component_id, digest, name)
         SELECT id, randomblob(32), 'Made' FROM component WHERE key LIKE 'CustomLabel:made\\_%' ESCAPE '\\'`,
      );
      store.run(
        `INSERT INTO snapshot_component (snapshot_id, component_id, version_id)
         SELECT a.snapshot_id, v.component_id, v.id FROM snapshot_analysis a CROSS JOIN component_version v
          WHERE v.name = 'Made'`,
      );
      store.run('UPDATE snapshot_analysis SET components = components + ?', more);
      store.close();
      const before = withSnapshot('waiver-sfdx', ({ components }) => components.size);
      const snapshot = openSnapshot(large, 'waiver-sfdx');
      try {
        expect(snapshot.components.size).toBe(before + more);
      } finally {
        snapshot.close();
      }
    } finally {
      remove(large);
    }
  });

  it('changes nothing in the database', () => {
    const before = databaseHash();
    withSnapshot('billing-sfdx', ({ files }) => files.files.map((path) => files.read(path).byteLength));
    expect(databaseHash()).toBe(before);
  });

  it('is opened so that nothing can be written through it', () => {
    opened.stores.length = 0;
    withSnapshot('waiver-sfdx', () => {
      expect(opened.stores).toHaveLength(1);
      const [store] = opened.stores;
      expect(() => store?.run('UPDATE snapshot_analysis SET engine_version = engine_version')).toThrow(
        'The workspace database, or the folder it is in, cannot be written.',
      );
    });
  });

  it('is refused where there is none, or where another version analysed it', () => {
    const empty = temporaryFolder();
    expect(() => openSnapshot(empty, 'waiver-sfdx')).toThrow('There is no workspace database here yet.');
    remove(empty);
    expect(() => openSnapshot(root, 'no-such-source')).toThrow('no finished snapshot of the source "no-such-source"');

    const change = (version: string): void => {
      const store = openStore({ path: database() });
      store.run('UPDATE snapshot_analysis SET engine_version = ?', version);
      store.close();
    };
    change('0.0.1');
    expect(() => openSnapshot(root, 'waiver-sfdx')).toThrow('an analysis of version 0.0.1');
    change(engineVersion());
    withSnapshot('waiver-sfdx', ({ components }) => {
      expect(components.size).toBeGreaterThan(0);
    });
  });
});

describe('a workspace that an older version of OrgLens wrote', () => {
  it('is refused and stays as it is, where a command of OrgLens would bring it up to date', () => {
    const older = temporaryFolder();
    mkdirSync(join(older, '.orglens'));
    const path = join(older, '.orglens', 'orglens.db');
    openStore({ path, migrations: MIGRATIONS.slice(0, -1) }).close();
    const before = readFileSync(path);
    expect(() => openSnapshot(older, 'waiver-sfdx')).toThrow('was written by an older version of OrgLens.');
    expect(readFileSync(path).equals(before)).toBe(true);
    remove(older);
  });
});

describe('the keys of the development data', () => {
  it.each(['waiver-sfdx', 'billing-sfdx'] as const)('name only what the project %s holds', (project) => {
    const key = keyOf(project);
    withSnapshot(project, ({ components, files }) => {
      const held = [...components.keys()];
      const lost = (name: string, kind?: StartKind): boolean =>
        !held.some((one) => meansComponent(name, one, {}, kind));
      // Each start is a component of a type that can stand behind its kind.
      for (const { where, kind } of key.processes.flatMap(({ starts }) => starts)) {
        expect([where, kind === 'outside' || lost(where, kind)]).toEqual([where, false]);
      }
      expect(key.notProcesses.map(({ what }) => what).filter((what) => lost(what))).toEqual([]);
      expect(
        key.processes.filter(({ mainRecord }) => !held.includes(labelKey('CustomObject', mainRecord) as never)),
      ).toEqual([]);

      const proofs = key.processes.flatMap(({ outcomes }) => outcomes.map(({ proof }) => proof));
      for (const proof of proofs) {
        if ('words' in proof) continue;
        const { path } = components.get(labelKey('CustomField', `${proof.object}.${proof.field}`) as never) ?? {};
        const field = Buffer.from(files.read(path ?? '')).toString('utf8');
        expect(field).toContain(`<fullName>${proof.value}</fullName>`);
      }
    });
  });

  it('give each variant of a waiver the path its rows have', () => {
    const rows = (object: string) => {
      const path = join(import.meta.dirname, '../fixture/waiver-sfdx/exports', `${object}.csv`);
      return readCsv(path, readFileSync(path, 'utf8')).rows.map(({ values }) => values);
    };
    const chains = rows('Waiver_Rule__c').map((rule) => ({
      selects: [
        ['Waiver_Kind__c', rule['Waiver_Kind__c']],
        ['Amount_Band__c', rule['Amount_Band__c']],
      ],
      path: rows('Waiver_Step__c')
        .filter((step) => step['Waiver_Rule__c'] === rule['Id'])
        .sort((one, other) => Number(one['Step_Order__c']) - Number(other['Step_Order__c']))
        .map((step) => step['Approver_Role__c']),
    }));
    const [waiver] = keyOf('waiver-sfdx').processes;
    expect(chains).toHaveLength(waiver?.variantCount ?? 0);
    for (const { selects, path } of waiver?.writtenOut ?? []) expect(chains).toContainEqual({ selects, path });
  });
});
