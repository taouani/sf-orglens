/**
 * The comparison of two snapshots (decision records 0103 and 0114): components joined by key, the files of each by
 * what they mean, and what the analysis found on one side only. The first part holds the rules on sides written for
 * them, the second the fixture project read twice into one workspace.
 */
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openWorkspace } from '../src/api/workspace.ts';
import { isComponentKey, type ComponentKey } from '../src/core/keys.ts';
import { compareSnapshots, type ComparedComponent, type ComparedSide } from '../src/engines/compare.ts';
import type { ResolvedComponent } from '../src/sources/resolve.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { readSnapshotContents, type HeldComponent, type ReferenceEnds } from '../src/store/contents.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { readSnapshot, snapshotTree } from '../src/store/snapshots.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(temp.cleanUp);

const META = 'xmlns="http://soap.sforce.com/2006/04/metadata"';
const key = (text: string): ComponentKey => text as ComponentKey;

/** The blobs of the sides of a test, which share them as the snapshots of one store do. */
const blobs = new Map<string, number>();

/** A side made of files, the components they are, and what the analysis holds. Equal texts share a blob. */
function side(
  files: Readonly<Record<string, string>>,
  components: readonly ResolvedComponent[],
  analysed: Readonly<Record<string, HeldComponent>> = {},
  reads: string[] = [],
): ComparedSide {
  const ids = new Map<string, number>();
  for (const [path, text] of Object.entries(files)) {
    if (!blobs.has(text)) blobs.set(text, blobs.size + 1);
    ids.set(path, blobs.get(text) ?? 0);
  }
  return {
    components,
    contents: { files: ids, components: new Map(Object.entries(analysed).map(([one, held]) => [key(one), held])) },
    read: (path) => {
      reads.push(path);
      return Buffer.from(files[path] ?? '');
    },
  };
}

const field = (inner = ''): string =>
  `<CustomField ${META}><fullName>Amount__c</fullName><label>Amount</label>${inner}</CustomField>`;
const AMOUNT: ResolvedComponent = {
  type: 'CustomField',
  fullName: 'Invoice__c.Amount__c',
  files: ['force-app/main/default/objects/Invoice__c/fields/Amount__c.field-meta.xml'],
};
/** The same field where an org lays it out, without the folders of the package. */
const AMOUNT_IN_ORG: ResolvedComponent = { ...AMOUNT, files: ['objects/Invoice__c/fields/Amount__c.field-meta.xml'] };
const CLASS: ResolvedComponent = {
  type: 'ApexClass',
  fullName: 'InvoiceService',
  files: ['classes/InvoiceService.cls', 'classes/InvoiceService.cls-meta.xml'],
};
const CLASS_META = `<ApexClass ${META}><apiVersion>62.0</apiVersion><status>Active</status></ApexClass>`;

/** The change of each component, by key. */
const changes = (components: readonly ComparedComponent[]): Record<string, string> =>
  Object.fromEntries(components.map((one) => [one.key, one.change]));

describe('a comparison of two snapshots', () => {
  it('joins the components by key, and says which only one side holds', () => {
    const removed: ResolvedComponent = { ...AMOUNT, fullName: 'Invoice__c.Old__c', files: ['f/Old__c.field-meta.xml'] };
    const added: ResolvedComponent = { ...AMOUNT, fullName: 'Invoice__c.New__c', files: ['f/New__c.field-meta.xml'] };
    const { components, notCompared } = compareSnapshots(
      side({ [AMOUNT.files[0] ?? '']: field(), 'f/Old__c.field-meta.xml': field() }, [AMOUNT, removed]),
      side({ [AMOUNT_IN_ORG.files[0] ?? '']: field(), 'f/New__c.field-meta.xml': field() }, [AMOUNT_IN_ORG, added]),
    );
    expect(changes(components)).toEqual({
      'CustomField:invoice__c.amount__c': 'same',
      'CustomField:invoice__c.new__c': 'added',
      'CustomField:invoice__c.old__c': 'removed',
    });
    expect(components.map((one) => one.fullName)).toEqual([
      'Invoice__c.Amount__c',
      'Invoice__c.New__c',
      'Invoice__c.Old__c',
    ]);
    expect(notCompared).toEqual([]);
  });

  it('reads no file where both have the same content, and pairs the files of a component by their names', () => {
    const reads: string[] = [];
    const first = side({ [AMOUNT.files[0] ?? '']: field() }, [AMOUNT], {}, reads);
    const second = side({ [AMOUNT_IN_ORG.files[0] ?? '']: field() }, [AMOUNT_IN_ORG], {}, reads);
    expect(compareSnapshots(first, second).components[0]?.files).toEqual([]);
    expect(reads).toEqual([]);
  });

  it('is the same where the table explains every difference, and says where the files differ', () => {
    const { components } = compareSnapshots(
      side({ [AMOUNT.files[0] ?? '']: field() }, [AMOUNT]),
      side({ [AMOUNT_IN_ORG.files[0] ?? '']: field('<trackTrending>false</trackTrending>') }, [AMOUNT_IN_ORG]),
    );
    const [amount] = components;
    expect(amount?.change).toBe('same');
    expect(amount?.files.map((file) => [file.first, file.second, file.differences.map((one) => one.at)])).toEqual([
      [AMOUNT.files[0], AMOUNT_IN_ORG.files[0], ['trackTrending']],
    ]);
  });

  it('is changed where a file differs otherwise, and says where a difference may be a default', () => {
    const compare = (text: string): ComparedComponent | undefined =>
      compareSnapshots(
        side({ [AMOUNT.files[0] ?? '']: field() }, [AMOUNT]),
        side({ [AMOUNT_IN_ORG.files[0] ?? '']: text }, [AMOUNT_IN_ORG]),
      ).components[0];
    expect(compare(field('<somethingNew>1</somethingNew>'))).toMatchObject({ change: 'changed', mayBeDefault: true });
    // Another value is no default, also beside an element that may be one.
    expect(compare(field('<somethingNew>1</somethingNew>').replace('>Amount<', '>Total<'))).toMatchObject({
      change: 'changed',
      mayBeDefault: false,
    });
  });

  it('says which file only one side holds', () => {
    const lone: ResolvedComponent = { ...CLASS, files: ['classes/InvoiceService.cls'] };
    const { components } = compareSnapshots(
      side({ 'classes/InvoiceService.cls': 'class A {}', 'classes/InvoiceService.cls-meta.xml': CLASS_META }, [CLASS]),
      side({ 'other/InvoiceService.cls': 'class A {}' }, [{ ...lone, files: ['other/InvoiceService.cls'] }]),
    );
    expect(components[0]).toMatchObject({
      change: 'changed',
      mayBeDefault: false,
      files: [{ first: 'classes/InvoiceService.cls-meta.xml', second: null, differences: [] }],
    });
  });

  it('compares what the analysis found by the two ends, the kind and the op of each reference', () => {
    const reference = (to: string, kind: ReferenceEnds['kind'] = 'reads', op: string | null = null): ReferenceEnds => ({
      from: key('ApexClass:invoiceservice#method:run()'),
      to,
      kind,
      op,
    });
    const files = { 'classes/InvoiceService.cls': 'class A {}', 'classes/InvoiceService.cls-meta.xml': CLASS_META };
    const held = (version: number, ...references: ReferenceEnds[]): HeldComponent => ({ version, references });
    const amount = reference('CustomField:invoice__c.amount__c');
    const write = reference('CustomObject:invoice__c', 'writes', 'update');
    const { components } = compareSnapshots(
      side(files, [CLASS], {
        'ApexClass:invoiceservice': held(1),
        'ApexClass:invoiceservice#method:run()': held(2, amount, write),
        'ApexClass:invoiceservice#method:old()': held(3),
      }),
      side(files, [CLASS], {
        'ApexClass:invoiceservice': held(1),
        'ApexClass:invoiceservice#method:run()': held(
          4,
          amount,
          reference('CustomObject:invoice__c', 'writes', 'insert'),
        ),
        'ApexClass:invoiceservice#method:new()': held(5),
      }),
    );
    const [service] = components;
    expect(service?.change).toBe('changed');
    expect(service?.references.map(({ side: which, reference: one }) => [which, one.kind, one.op])).toEqual([
      ['first', 'writes', 'update'],
      ['second', 'writes', 'insert'],
    ]);
    expect(service?.analysed).toEqual([
      { side: 'first', key: 'ApexClass:invoiceservice#method:old()' },
      { side: 'second', key: 'ApexClass:invoiceservice#method:new()' },
    ]);
    // Two versions with the same references, at other places, are the same.
    const moved = compareSnapshots(
      side(files, [CLASS], { 'ApexClass:invoiceservice#method:run()': held(2, amount) }),
      side(files, [CLASS], { 'ApexClass:invoiceservice#method:run()': held(6, amount) }),
    );
    expect(moved.components[0]?.change).toBe('same');
  });

  it('gives a part inside the file of another the differences of its own element', () => {
    const labels = (...entries: string[]): string =>
      `<CustomLabels ${META}>${entries.map((entry) => `<labels><fullName>${entry}</fullName><value>${entry === 'A' ? 'Hello' : 'Bye'}</value></labels>`).join('')}</CustomLabels>`;
    const file = 'labels/CustomLabels.labels-meta.xml';
    const within = { file, element: 'labels', nameElement: 'fullName' };
    const parts = (...names: string[]): ResolvedComponent[] => [
      { type: 'CustomLabels', fullName: 'CustomLabels', files: [file] },
      ...names.map((name): ResolvedComponent => ({ type: 'CustomLabel', fullName: name, files: [], within })),
    ];
    const { components } = compareSnapshots(
      side({ [file]: labels('A', 'B') }, parts('A', 'B')),
      side({ [file]: labels('A', 'C').replace('Hello', 'Hi') }, parts('A', 'C')),
    );
    expect(changes(components)).toEqual({
      'CustomLabel:a': 'changed',
      'CustomLabel:b': 'removed',
      'CustomLabel:c': 'added',
      'CustomLabels:customlabels': 'same',
    });
    expect(components[0]?.files.flatMap((one) => one.differences.map((difference) => difference.at))).toEqual([
      'labels[A]/value',
    ]);
  });

  it('takes what the analysis holds and no file defines as a component of its own', () => {
    const held: HeldComponent = { version: 1, references: [] };
    const { components } = compareSnapshots(
      side({}, [], { 'CustomObject:account': held }),
      side({}, [], { 'CustomObject:account': { version: 2, references: [] } }),
    );
    expect(components).toEqual([
      {
        key: 'CustomObject:account',
        type: 'CustomObject',
        fullName: 'account',
        change: 'same',
        files: [],
        references: [],
        analysed: [],
        mayBeDefault: false,
      },
    ]);
  });

  it('says which components cannot be given a key', () => {
    const bad: ResolvedComponent = { type: 'CustomField', fullName: 'A\nB', files: ['x.field-meta.xml'] };
    expect(compareSnapshots(side({ 'x.field-meta.xml': field() }, [bad]), side({}, [])).notCompared).toEqual([
      { side: 'first', type: 'CustomField', fullName: 'A\nB' },
    ]);
  });
});

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'the fixture project read twice, with %s',
  (driverName, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: driverName };

    /** A workspace that holds two snapshots of the fixture project, with `change` made to its files in between. */
    async function twice(
      change: (project: string) => void = () => undefined,
    ): Promise<{ components: readonly ComparedComponent[]; first: ComparedSide }> {
      const root = temp.next();
      const project = join(root, 'project');
      cpSync(join(FIXTURES_DIR, 'billing-sfdx'), project, { recursive: true });
      writeFileSync(
        join(root, 'orglens.toml'),
        'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n',
      );
      const workspace = await openWorkspace({ root, env });
      await workspace.snapshot('fixture');
      change(join(project, 'force-app', 'main', 'default'));
      await workspace.snapshot('fixture');
      const store = openStore({ path: join(root, '.orglens', 'orglens.db'), driver });
      try {
        const first = await sideOf(store, 1);
        return { components: compareSnapshots(first, await sideOf(store, 2)).components, first };
      } finally {
        store.close();
      }
    }

    async function sideOf(store: Store, id: number): Promise<ComparedSide> {
      const record = readSnapshot(store, 'fixture', id);
      if (record === undefined) throw new Error(`no snapshot ${String(id)}`);
      const tree = snapshotTree(store, id);
      const { components } = await resolveComponents(tree, [''], record.layout);
      return { components, contents: readSnapshotContents(store, id), read: (path) => tree.read(path) };
    }

    it('compares a source with itself as the same, component by component', async () => {
      const { components, first } = await twice();
      expect(components.length).toBeGreaterThan(150);
      expect(components.filter((one) => one.change !== 'same' || one.files.length > 0)).toEqual([]);
      // What the store gives of a reference: a write keeps its op, and a target is a key, or a type and a name.
      const references = [...first.contents.components.values()].flatMap((one) => one.references);
      expect(references.some((one) => one.kind === 'writes' && one.op !== null)).toBe(true);
      expect(references.every((one) => isComponentKey(one.to) || /^[A-Z]\w* \S/.test(one.to))).toBe(true);
      expect(first.contents.files.size).toBeGreaterThan(150);
    });

    it('says what changed between the two', async () => {
      const { components } = await twice((folder) => {
        const fields = join(folder, 'objects', 'Invoice__c', 'fields');
        const amount = join(fields, 'Amount__c.field-meta.xml');
        writeFileSync(amount, readFileSync(amount, 'utf8').replace('<label>Amount</label>', '<label>Total</label>'));
        const paid = join(fields, 'Paid_Date__c.field-meta.xml');
        writeFileSync(
          paid,
          readFileSync(paid, 'utf8').replace(
            '</CustomField>',
            '    <trackTrending>false</trackTrending>\n</CustomField>',
          ),
        );
        rmSync(join(fields, 'Owner_Label__c.field-meta.xml'));
        const service = join(folder, 'classes', 'InvoiceService.cls');
        writeFileSync(service, `// A line that moves every place below it.\n${readFileSync(service, 'utf8')}`);
      });
      const byKey = new Map(components.map((one) => [one.key, one]));
      expect(byKey.get(key('CustomField:invoice__c.amount__c'))).toMatchObject({
        change: 'changed',
        mayBeDefault: false,
      });
      expect(byKey.get(key('CustomField:invoice__c.paid_date__c'))?.change).toBe('same');
      expect(byKey.get(key('CustomField:invoice__c.owner_label__c'))?.change).toBe('removed');
      // The class differs as a text, and every reference of it is still there, at another place.
      expect(byKey.get(key('ApexClass:invoiceservice'))).toMatchObject({
        change: 'changed',
        references: [],
        analysed: [],
      });
      const differing = components.filter((one) => one.change !== 'same').map((one) => one.key);
      expect(differing.filter((one) => !one.startsWith('ApexClass:invoiceservice'))).toEqual(
        expect.arrayContaining(['CustomField:invoice__c.amount__c', 'CustomField:invoice__c.owner_label__c']),
      );
    });
  },
);
