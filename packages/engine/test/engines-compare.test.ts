/**
 * The comparison of two snapshots (decision records 0103 and 0114): components joined by key, the files of each by
 * what they mean, and what the analysis found on one side only. The first part holds the rules on sides written for
 * them, the second the fixture project read twice into one workspace.
 */
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openWorkspace } from '../src/api/workspace.ts';
import { type ComponentKey } from '../src/core/keys.ts';
import { compareSnapshots, type ComparedComponent, type ComparedSide } from '../src/engines/compare.ts';
import { resolveComponents, type ResolvedComponent } from '../src/sources/resolve.ts';
import { byCodeUnit, type SourceTree } from '../src/sources/tree.ts';
import { readReferences, readSnapshotContents, type ReferenceEnds } from '../src/store/contents.ts';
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

/** What the analysis of a side holds of a component: its version, its name and the references of the version. */
interface Analysed {
  readonly version: number;
  readonly name?: string;
  /** What the version holds of its own. Default: not known. */
  readonly content?: string | null;
  readonly references?: readonly ReferenceEnds[];
}

interface SideOptions {
  /** What the analysis holds, by key. */
  readonly analysed?: Readonly<Record<string, Analysed>>;
  /** The version of the engine that analysed the side, `null` for a side that was not analysed. */
  readonly engine?: string | null;
  /** Gets the path of every file the comparison reads. */
  readonly reads?: string[];
  /** Gets every version whose references the comparison asks for. */
  readonly asked?: number[];
  /** True for a side read from an org. */
  readonly fromOrg?: boolean;
}

/** A side made of files, the components they are, and what the analysis holds. Equal texts share a blob. */
function side(
  files: Readonly<Record<string, string>>,
  components: readonly ResolvedComponent[],
  options: SideOptions = {},
): ComparedSide {
  const ids = new Map<string, number>();
  for (const [path, text] of Object.entries(files)) {
    if (!blobs.has(text)) blobs.set(text, blobs.size + 1);
    ids.set(path, blobs.get(text) ?? 0);
  }
  const analysed = Object.entries(options.analysed ?? {});
  return {
    fromOrg: options.fromOrg ?? false,
    components,
    contents: {
      files: ids,
      analysedBy: options.engine === undefined ? '1.0.0' : options.engine,
      definitionsFrom: null,
      components: new Map(
        analysed.map(([one, held]) => [
          key(one),
          { version: held.version, name: held.name ?? one, content: held.content ?? null },
        ]),
      ),
    },
    read: (path) => {
      options.reads?.push(path);
      return Buffer.from(files[path] ?? '');
    },
    references: (versions) => {
      options.asked?.push(...versions);
      return new Map(
        versions.map((version) => [
          version,
          analysed.find(([, held]) => held.version === version)?.[1].references ?? [],
        ]),
      );
    },
  };
}

/** The components of files as the resolver of the engine finds them below the given folders. */
async function resolved(
  files: Readonly<Record<string, string>>,
  dirs: readonly string[],
): Promise<ResolvedComponent[]> {
  const tree: SourceTree = {
    files: Object.keys(files).sort(byCodeUnit),
    read: (path) => Buffer.from(files[path] ?? ''),
  };
  return [...(await resolveComponents(tree, dirs)).components];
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
const CLASS_FILES = { 'classes/InvoiceService.cls': 'class A {}', 'classes/InvoiceService.cls-meta.xml': CLASS_META };

/** A reference of the method `run` of the class. */
const reference = (to: string, kind: ReferenceEnds['kind'] = 'reads', op: string | null = null): ReferenceEnds => ({
  from: key('ApexClass:invoiceservice#method:run()'),
  to,
  kind,
  op,
});
const READS_AMOUNT = reference('CustomField:invoice__c.amount__c');

/** The change of each component, by key. */
const changes = (components: readonly ComparedComponent[]): Record<string, string> =>
  Object.fromEntries(components.map((one) => [one.key, one.change]));

/** Each file of a component that differs, with the places where it differs. */
const placesOf = (component: ComparedComponent | undefined): (string | null | string[])[][] =>
  (component?.files ?? []).map((file) => [file.first, file.second, file.differences.map((one) => one.at)]);

describe('a comparison of two snapshots', () => {
  it('joins the components by key, and says which only one side holds', () => {
    const removed: ResolvedComponent = { ...AMOUNT, fullName: 'Invoice__c.Old__c', files: ['f/Old__c.field-meta.xml'] };
    const added: ResolvedComponent = { ...AMOUNT, fullName: 'Invoice__c.New__c', files: ['f/New__c.field-meta.xml'] };
    const { components, notCompared, analysis } = compareSnapshots(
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
    expect(analysis).toBe('compared');
  });

  it('reads no file where both have the same content, and pairs the files of a component by their names', () => {
    const reads: string[] = [];
    const first = side({ [AMOUNT.files[0] ?? '']: field() }, [AMOUNT], { reads });
    const second = side({ [AMOUNT_IN_ORG.files[0] ?? '']: field() }, [AMOUNT_IN_ORG], { reads });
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
    expect(placesOf(amount)).toEqual([[AMOUNT.files[0], AMOUNT_IN_ORG.files[0], ['trackTrending']]]);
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

  it('says which file only one side holds, the first or the second', () => {
    const lone: ResolvedComponent = { ...CLASS, files: ['other/InvoiceService.cls'] };
    const [removed] = compareSnapshots(
      side(CLASS_FILES, [CLASS]),
      side({ 'other/InvoiceService.cls': 'class A {}' }, [lone]),
    ).components;
    expect(removed).toMatchObject({
      change: 'changed',
      mayBeDefault: false,
      files: [{ first: 'classes/InvoiceService.cls-meta.xml', second: null, differences: [] }],
    });
    const [added] = compareSnapshots(
      side({ 'other/InvoiceService.cls': 'class A {}' }, [lone]),
      side(CLASS_FILES, [CLASS]),
    ).components;
    expect(added?.files).toEqual([{ first: null, second: 'classes/InvoiceService.cls-meta.xml', differences: [] }]);
  });

  it('pairs the files of a component that a project has in two folders with those of an org', async () => {
    const object = (label: string): string => `<CustomObject ${META}><label>${label}</label></CustomObject>`;
    const repository = {
      'a/objects/Account/Account.object-meta.xml': object('Account'),
      'b/objects/Account/Account.object-meta.xml': object('Customer'),
      'a/classes/InvoiceService.cls': 'class A {}',
      'a/classes/InvoiceService.cls-meta.xml': CLASS_META,
      'b/classes/Other.cls': 'class B {}',
      'b/classes/Other.cls-meta.xml': CLASS_META,
    };
    const org = {
      'objects/Account/Account.object-meta.xml': object('Account'),
      'classes/InvoiceService.cls': 'class A {}',
      'classes/InvoiceService.cls-meta.xml': CLASS_META,
      'classes/Other.cls': 'class B {}',
      'classes/Other.cls-meta.xml': CLASS_META,
    };
    const { components } = compareSnapshots(
      side(repository, await resolved(repository, ['a', 'b'])),
      side(org, await resolved(org, [''])),
    );
    expect(changes(components)).toEqual({
      'ApexClass:invoiceservice': 'same',
      'ApexClass:other': 'same',
      'CustomObject:account': 'changed',
    });
    // Each file of the object is held against the one of the org: one of them has another label.
    expect(placesOf(components[2])).toEqual([
      ['b/objects/Account/Account.object-meta.xml', 'objects/Account/Account.object-meta.xml', ['label']],
    ]);
  });

  it('pairs a file of metadata with the file of the format of the Metadata API', () => {
    const labels = `<CustomLabels ${META}></CustomLabels>`;
    const component = (file: string): ResolvedComponent => ({
      type: 'CustomLabels',
      fullName: 'CustomLabels',
      files: [file],
    });
    const { components } = compareSnapshots(
      side({ 'src/labels/CustomLabels.labels': labels }, [component('src/labels/CustomLabels.labels')]),
      side({ 'labels/CustomLabels.labels-meta.xml': `${labels}\n` }, [
        component('labels/CustomLabels.labels-meta.xml'),
      ]),
    );
    expect(components[0]).toMatchObject({ change: 'same', files: [] });
  });

  it('compares two components of one key as one, with all their files', () => {
    const lower: ResolvedComponent = { ...CLASS, fullName: 'invoiceservice', files: ['classes/invoiceservice.cls'] };
    const files = { ...CLASS_FILES, 'classes/invoiceservice.cls': 'class B {}' };
    const { components } = compareSnapshots(side(files, [CLASS, lower]), side(CLASS_FILES, [CLASS]));
    expect(components).toHaveLength(1);
    expect(components[0]).toMatchObject({
      fullName: 'InvoiceService',
      change: 'changed',
      files: [{ first: 'classes/invoiceservice.cls', second: null, differences: [] }],
    });
  });

  it('compares what the analysis found by the two ends, the kind and the op of each reference', () => {
    const write = reference('CustomObject:invoice__c', 'writes', 'update');
    const { components } = compareSnapshots(
      side(CLASS_FILES, [CLASS], {
        analysed: {
          'ApexClass:invoiceservice': { version: 1 },
          'ApexClass:invoiceservice#method:run()': { version: 2, references: [READS_AMOUNT, write] },
          'ApexClass:invoiceservice#method:old()': { version: 3 },
        },
      }),
      side(CLASS_FILES, [CLASS], {
        analysed: {
          'ApexClass:invoiceservice': { version: 1 },
          'ApexClass:invoiceservice#method:run()': {
            version: 4,
            references: [READS_AMOUNT, reference('CustomObject:invoice__c', 'writes', 'insert')],
          },
          'ApexClass:invoiceservice#method:new()': { version: 5 },
        },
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
    // Neither side knows what a version holds of its own, as a version stored before the column was there: a member
    // whose versions differ is changed, and the class, whose version is the same, does not differ itself.
    expect(service?.parts).toEqual([
      { key: 'ApexClass:invoiceservice#method:new()', change: 'added' },
      { key: 'ApexClass:invoiceservice#method:old()', change: 'removed' },
      { key: 'ApexClass:invoiceservice#method:run()', change: 'changed' },
    ]);
    expect(service?.itself).toBe(false);
    // Two versions with the same references, at other places, are the same.
    const moved = compareSnapshots(
      side(CLASS_FILES, [CLASS], {
        analysed: { 'ApexClass:invoiceservice#method:run()': { version: 2, references: [READS_AMOUNT] } },
      }),
      side(CLASS_FILES, [CLASS], {
        analysed: { 'ApexClass:invoiceservice#method:run()': { version: 6, references: [READS_AMOUNT] } },
      }),
    );
    expect(moved.components[0]?.change).toBe('same');
    // A reference on one side only does not make a component changed whose files mean the same: what it names can
    // differ, as where a commit deletes a field the class reads (decision record 0117). It is listed all the same.
    const referring = compareSnapshots(
      side(CLASS_FILES, [CLASS], {
        analysed: { 'ApexClass:invoiceservice#method:run()': { version: 2, references: [READS_AMOUNT, write] } },
      }),
      side(CLASS_FILES, [CLASS], {
        analysed: { 'ApexClass:invoiceservice#method:run()': { version: 4, references: [READS_AMOUNT] } },
      }),
    );
    expect(referring.components[0]).toMatchObject({ change: 'same', files: [], mayBeDefault: false });
    expect(referring.components[0]?.references.map(({ side: which, reference: one }) => [which, one.op])).toEqual([
      ['first', 'update'],
    ]);
  });

  it('reads no references of a version both sides hold', () => {
    const asked: number[] = [];
    // The sides say other references for the one version, which a store never does: they are not asked for.
    const { components } = compareSnapshots(
      side(CLASS_FILES, [CLASS], {
        analysed: { 'ApexClass:invoiceservice': { version: 7, references: [READS_AMOUNT] } },
        asked,
      }),
      side(CLASS_FILES, [CLASS], { analysed: { 'ApexClass:invoiceservice': { version: 7 } }, asked }),
    );
    expect(components[0]?.change).toBe('same');
    expect(asked).toEqual([]);
  });

  it('says a change may be a default only where no part is on one side only', () => {
    const meta = CLASS_META.replace('</ApexClass>', '<somethingNew>1</somethingNew></ApexClass>');
    const files = { ...CLASS_FILES, 'classes/InvoiceService.cls-meta.xml': meta };
    const compare = (second: Readonly<Record<string, Analysed>>): ComparedComponent | undefined =>
      compareSnapshots(
        side(CLASS_FILES, [CLASS], { analysed: { 'ApexClass:invoiceservice': { version: 1 } } }),
        side(files, [CLASS], { analysed: second }),
      ).components[0];
    expect(compare({ 'ApexClass:invoiceservice': { version: 1 } })).toMatchObject({
      change: 'changed',
      mayBeDefault: true,
    });
    // A reference on one side only makes no difference.
    expect(compare({ 'ApexClass:invoiceservice': { version: 2, references: [READS_AMOUNT] } })).toMatchObject({
      change: 'changed',
      mayBeDefault: true,
    });
    const withPart = {
      'ApexClass:invoiceservice': { version: 1 },
      'ApexClass:invoiceservice#method:run()': { version: 3 },
    };
    expect(compare(withPart)).toMatchObject({ change: 'changed', mayBeDefault: false });
  });

  describe('a part inside the file of another', () => {
    const labels = (...entries: string[]): string =>
      `<CustomLabels ${META}>${entries.map((entry) => `<labels><fullName>${entry}</fullName><value>${entry === 'A' ? 'Hello' : 'Bye'}</value></labels>`).join('')}</CustomLabels>`;
    const file = 'labels/CustomLabels.labels-meta.xml';
    const within = { file, element: 'labels', nameElement: 'fullName' };
    const parts = (...names: string[]): ResolvedComponent[] => [
      { type: 'CustomLabels', fullName: 'CustomLabels', files: [file] },
      ...names.map((name): ResolvedComponent => ({ type: 'CustomLabel', fullName: name, files: [], within })),
    ];

    it('has the differences of its own entry, and the file of its component the others', () => {
      const { components } = compareSnapshots(
        side({ [file]: labels('A', 'B') }, parts('A', 'B')),
        side({ [file]: labels('A', 'C').replace('Hello', 'Hi') }, parts('A', 'C')),
      );
      expect(changes(components)).toEqual({
        'CustomLabel:a': 'changed',
        'CustomLabel:b': 'removed',
        'CustomLabel:c': 'added',
        'CustomLabels:customlabels': 'changed',
      });
      expect(placesOf(components[0])).toEqual([[file, file, ['labels[A]/value']]]);
      // The file of the labels differs by their entries only, and changes with them (decision record 0118).
      expect(components[3]?.files).toEqual([]);
      expect(components[3]?.parts).toEqual([
        { key: 'CustomLabel:a', change: 'changed' },
        { key: 'CustomLabel:b', change: 'removed' },
        { key: 'CustomLabel:c', change: 'added' },
      ]);
      expect(components[3]?.mayBeDefault).toBe(false);
    });

    it('leaves its component the same where it is the same, also in another order', () => {
      const { components } = compareSnapshots(
        side({ [file]: labels('A', 'B') }, parts('A', 'B')),
        side({ [file]: labels('B', 'A') }, parts('A', 'B')),
      );
      expect(changes(components)).toEqual({
        'CustomLabel:a': 'same',
        'CustomLabel:b': 'same',
        'CustomLabels:customlabels': 'same',
      });
      expect(components.map((component) => component.parts)).toEqual([[], [], []]);
    });

    it('does not change its component where the other side may lack it only because it did not read it', () => {
      const mayLack = (key: ComponentKey, which: 'first' | 'second'): boolean =>
        key === 'CustomLabel:c' && which === 'first';
      const { components } = compareSnapshots(
        side({ [file]: labels('A') }, parts('A')),
        side({ [file]: labels('A', 'C') }, parts('A', 'C')),
        { mayLack },
      );
      expect(changes(components)).toEqual({
        'CustomLabel:a': 'same',
        'CustomLabel:c': 'added',
        'CustomLabels:customlabels': 'same',
      });
      expect(components[2]?.parts).toEqual([]);
      // The other way round, the first side holds it and the second may lack it.
      const other = compareSnapshots(
        side({ [file]: labels('A', 'C') }, parts('A', 'C')),
        side({ [file]: labels('A') }, parts('A')),
        { mayLack: (key, which) => key === 'CustomLabel:c' && which === 'second' },
      );
      expect(changes(other.components)['CustomLabels:customlabels']).toBe('same');
    });

    it('calls its component a default it may not know only where every part is changed and may be one', () => {
      // An element of a label that the table does not know, which only the second side has.
      const unknown = (...entries: string[]): string =>
        labels(...entries).replace('Hello</value>', 'Hello</value><categories>Billing</categories>');
      const changed = compareSnapshots(
        side({ [file]: labels('A') }, parts('A')),
        side({ [file]: unknown('A') }, parts('A')),
      );
      expect(changes(changed.components)).toEqual({
        'CustomLabel:a': 'changed',
        'CustomLabels:customlabels': 'changed',
      });
      expect(changed.components.map((component) => component.mayBeDefault)).toEqual([true, true]);
      // A part that one side holds alone is no default.
      const added = compareSnapshots(
        side({ [file]: labels('A') }, parts('A')),
        side({ [file]: unknown('A', 'B') }, parts('A', 'B')),
      );
      expect(added.components.find((component) => component.key === key('CustomLabels:customlabels'))).toMatchObject({
        change: 'changed',
        parts: [
          { key: 'CustomLabel:a', change: 'changed' },
          { key: 'CustomLabel:b', change: 'added' },
        ],
        mayBeDefault: false,
      });
    });

    it('is compared by its own entry wherever each side has it, and its order in the file means nothing', async () => {
      const repository = {
        'a/labels/CustomLabels.labels-meta.xml': labels('A'),
        'b/labels/CustomLabels.labels-meta.xml': labels('B').replace('Bye', 'Changed'),
      };
      const org = { [file]: labels('B', 'A') };
      const { components } = compareSnapshots(
        side(repository, await resolved(repository, ['a', 'b'])),
        side(org, await resolved(org, [''])),
      );
      expect(changes(components)).toEqual({
        'CustomLabel:a': 'same',
        'CustomLabel:b': 'changed',
        'CustomLabels:customlabels': 'changed',
      });
      expect(placesOf(components[1])).toEqual([['b/labels/CustomLabels.labels-meta.xml', file, ['labels[B]/value']]]);
      expect(components[2]?.parts).toEqual([{ key: 'CustomLabel:b', change: 'changed' }]);
    });

    it('is found by its name without that of its component, as a rule of workflow is', () => {
      const workflow = (active: string): string =>
        `<Workflow ${META}><rules><fullName>Follow_Up</fullName><active>${active}</active></rules></Workflow>`;
      const path = 'workflows/Invoice__c.workflow-meta.xml';
      const components: ResolvedComponent[] = [
        { type: 'Workflow', fullName: 'Invoice__c', files: [path] },
        {
          type: 'WorkflowRule',
          fullName: 'Invoice__c.Follow_Up',
          files: [],
          within: { file: path, element: 'rules', nameElement: 'fullName' },
        },
      ];
      const compared = compareSnapshots(
        side({ [path]: workflow('true') }, components),
        side({ [path]: workflow('false') }, components),
      ).components;
      expect(changes(compared)).toEqual({
        'Workflow:invoice__c': 'changed',
        'WorkflowRule:invoice__c.follow_up': 'changed',
      });
      expect(compared[0]?.parts).toEqual([{ key: 'WorkflowRule:invoice__c.follow_up', change: 'changed' }]);
      expect(placesOf(compared[1])).toEqual([[path, path, ['rules[Follow_Up]/active']]]);
    });

    it('is compared with a file of its own on the other side', () => {
      const own = 'labels/A.label-meta.xml';
      const { components } = compareSnapshots(
        side({ [file]: labels('A') }, parts('A')),
        side({ [own]: `<CustomLabel ${META}><fullName>A</fullName><value>Hi</value></CustomLabel>` }, [
          { type: 'CustomLabel', fullName: 'A', files: [own] },
        ]),
      );
      expect(placesOf(components[0])).toEqual([[file, own, ['labels[A]/value']]]);
    });

    it('does not change the component of a side where it has a file of its own on the other', () => {
      const own = 'labels/A.label-meta.xml';
      const { components } = compareSnapshots(
        side({ [file]: labels('A', 'B') }, parts('A', 'B')),
        side(
          {
            [file]: labels('B'),
            [own]: `<CustomLabel ${META}><fullName>A</fullName><value>Hi</value></CustomLabel>`,
          },
          [...parts('B'), { type: 'CustomLabel', fullName: 'A', files: [own] }],
        ),
      );
      // The label differs, and the file of the labels of the second side does not hold it.
      expect(changes(components)).toEqual({
        'CustomLabel:a': 'changed',
        'CustomLabel:b': 'same',
        'CustomLabels:customlabels': 'same',
      });
    });

    it('does not change its component where only an analysis holds the part on one side', () => {
      // The files are the same. The analysis of the first side holds the label B, and that of the second does not.
      const { components } = compareSnapshots(
        side({ [file]: labels('A', 'B') }, parts('A', 'B'), { analysed: { 'CustomLabel:b': { version: 1 } } }),
        side({ [file]: labels('A', 'B') }, parts('A', 'B')),
      );
      expect(changes(components)).toEqual({
        'CustomLabel:a': 'same',
        'CustomLabel:b': 'changed',
        'CustomLabels:customlabels': 'same',
      });
      expect(components[1]?.analysed).toEqual([{ side: 'first', key: 'CustomLabel:b' }]);
      expect(components[2]?.parts).toEqual([]);
    });
  });

  describe('an entry of a list of permissions that only one side holds', () => {
    const path = 'profiles/P.profile-meta.xml';
    const PROFILE: ResolvedComponent = { type: 'Profile', fullName: 'P', files: [path] };
    const profile = (...entries: string[]): string =>
      `<Profile ${META}><custom>true</custom>${entries.join('')}</Profile>`;
    const grant = (name: string): string =>
      `<classAccesses><apexClass>${name}</apexClass><enabled>true</enabled></classAccesses>`;
    /** The entries of the profile that differ, each with whether the table explains it. */
    const entriesOf = (components: readonly ComparedComponent[]): string[] =>
      (components.find((one) => one.key === key('Profile:p'))?.files ?? []).flatMap((file) =>
        file.differences.map((one) => `${one.at} ${one.change}${one.explained === null ? '' : ' explained'}`),
      );

    it('is a difference where a repository grants a component it adds', () => {
      const before = side({ [path]: profile() }, [PROFILE]);
      const after = side({ [path]: profile(grant('InvoiceService')), ...CLASS_FILES }, [PROFILE, CLASS]);
      const { components } = compareSnapshots(before, after);
      expect(changes(components)).toEqual({ 'ApexClass:invoiceservice': 'added', 'Profile:p': 'changed' });
      expect(entriesOf(components)).toEqual(['classAccesses[InvoiceService] added']);
    });

    it('of an org is explained where it names what the other side does not define', () => {
      const object = 'objects/X__c.object';
      const repository = side(
        {
          [path]: profile(),
          [object]: `<CustomObject ${META}><fields><fullName>A__c</fullName></fields></CustomObject>`,
        },
        [
          PROFILE,
          { type: 'CustomObject', fullName: 'X__c', files: [object] },
          // A field in the file of its object, in the format of the Metadata API, is defined there.
          {
            type: 'CustomField',
            fullName: 'X__c.A__c',
            files: [],
            within: { file: object, element: 'fields', nameElement: 'fullName' },
          },
        ],
        // The analysis holds the object Account, which no file of the repository defines.
        { analysed: { 'CustomObject:account': { version: 1, name: 'Account' } } },
      );
      const org = side(
        {
          [path]: profile(
            grant('InvoiceService'),
            grant('A&#9;B'),
            '<fieldPermissions><editable>true</editable><field>X__c.A__c</field><readable>true</readable></fieldPermissions>',
            '<objectPermissions><allowRead>true</allowRead><object>Account</object></objectPermissions>',
          ),
        },
        [PROFILE],
        { fromOrg: true, analysed: { 'CustomObject:account': { version: 1, name: 'Account' } } },
      );
      expect(entriesOf(compareSnapshots(repository, org).components)).toEqual([
        'classAccesses[InvoiceService] added explained',
        // A name that no key can hold counts as defined.
        'classAccesses[A\tB] added',
        'fieldPermissions[X__c.A__c] added',
        'objectPermissions[Account] added explained',
      ]);
      // The same entries from a repository are differences.
      expect(entriesOf(compareSnapshots(repository, { ...org, fromOrg: false }).components)).toEqual([
        'classAccesses[InvoiceService] added',
        'classAccesses[A\tB] added',
        'fieldPermissions[X__c.A__c] added',
        'objectPermissions[Account] added',
      ]);
    });
  });

  describe('what the analysis holds and no file defines', () => {
    it('is a component of its own, with the name the source spells', () => {
      const { components } = compareSnapshots(
        side({}, [], { analysed: { 'CustomObject:account': { version: 1, name: 'Account' } } }),
        side({}, [], { analysed: { 'CustomObject:account': { version: 1, name: 'Account' } } }),
      );
      expect(components).toEqual([
        {
          key: 'CustomObject:account',
          type: 'CustomObject',
          fullName: 'Account',
          change: 'same',
          files: [],
          references: [],
          analysed: [],
          parts: [],
          itself: false,
          mayBeDefault: false,
        },
      ]);
    });

    it('is added where the other side defines it in a file', () => {
      const object = 'objects/Account/Account.object-meta.xml';
      const { components } = compareSnapshots(
        side({}, [], { analysed: { 'CustomObject:account': { version: 1, name: 'Account' } } }),
        side(
          { [object]: `<CustomObject ${META}/>` },
          [{ type: 'CustomObject', fullName: 'Account', files: [object] }],
          {
            analysed: { 'CustomObject:account': { version: 2, name: 'Account', references: [READS_AMOUNT] } },
          },
        ),
      );
      expect(components).toEqual([
        {
          key: 'CustomObject:account',
          type: 'CustomObject',
          fullName: 'Account',
          change: 'added',
          files: [],
          references: [],
          analysed: [],
          parts: [],
          itself: true,
          mayBeDefault: false,
        },
      ]);
    });

    it('is no component where only one side holds it and neither defines it, and its field is added or removed', () => {
      // A second commit adds the first field of a standard object, whose object no file of either side defines.
      const path = 'objects/Contact/fields/Nickname__c.field-meta.xml';
      const withField = side(
        { [path]: field() },
        [{ type: 'CustomField', fullName: 'Contact.Nickname__c', files: [path] }],
        {
          analysed: {
            'CustomObject:contact': { version: 1, name: 'Contact' },
            'CustomField:contact.nickname__c': { version: 2, name: 'Contact.Nickname__c' },
          },
        },
      );
      expect(changes(compareSnapshots(side({}, []), withField).components)).toEqual({
        'CustomField:contact.nickname__c': 'added',
      });
      expect(changes(compareSnapshots(withField, side({}, [])).components)).toEqual({
        'CustomField:contact.nickname__c': 'removed',
      });
    });
  });

  it('compares only the files where a side was not analysed, or two versions of the engine analysed them', () => {
    const analysed = { 'CustomObject:account': { version: 1 }, 'ApexClass:invoiceservice': { version: 2 } };
    const other = { 'ApexClass:invoiceservice': { version: 3, references: [READS_AMOUNT] } };
    for (const [engine, said] of [
      [null, 'notAnalysed'],
      ['2.0.0', 'otherEngines'],
    ] as const) {
      const comparison = compareSnapshots(
        side(CLASS_FILES, [CLASS], { analysed }),
        side(CLASS_FILES, [CLASS], { engine, analysed: engine === null ? {} : other }),
      );
      expect(comparison.analysis).toBe(said);
      expect(changes(comparison.components)).toEqual({ 'ApexClass:invoiceservice': 'same' });
    }
  });

  it('gives a record type what the picklists of its object are on its side', () => {
    const object = 'objects/Invoice__c';
    const status = `${object}/fields/Status__c.field-meta.xml`;
    const recordType = `${object}/recordTypes/Standard.recordType-meta.xml`;
    const picklist =
      `<CustomField ${META}><fullName>Status__c</fullName><valueSet><valueSetDefinition>` +
      '<value><fullName>Open</fullName></value></valueSetDefinition></valueSet></CustomField>';
    const record = (inner: string): string =>
      `<RecordType ${META}><fullName>Standard</fullName><label>Standard</label>${inner}</RecordType>`;
    const every =
      '<picklistValues><picklist>Status__c</picklist><values><fullName>Open</fullName></values></picklistValues>';
    const components: ResolvedComponent[] = [
      { type: 'CustomField', fullName: 'Invoice__c.Status__c', files: [status] },
      { type: 'RecordType', fullName: 'Invoice__c.Standard', files: [recordType] },
    ];
    const { components: compared } = compareSnapshots(
      side({ [status]: picklist, [recordType]: record('') }, components),
      side({ [status]: picklist, [recordType]: record(every) }, components),
    );
    expect(changes(compared)).toEqual({
      'CustomField:invoice__c.status__c': 'same',
      'RecordType:invoice__c.standard': 'same',
    });
    expect(compared[1]?.files[0]?.differences[0]?.explained?.element).toBe('picklistValues');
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

    interface Twice {
      readonly components: readonly ComparedComponent[];
      readonly first: ComparedSide;
      /** The files the comparison read, and the versions whose references it read. */
      readonly reads: string[];
      readonly asked: number[];
    }

    /** A workspace that holds two snapshots of the fixture project, with `change` made to its files in between. */
    async function twice(change: (project: string) => void = () => undefined): Promise<Twice> {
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
      // A change can leave the project as it was: only `full` takes a second snapshot of it then (decision record 0215).
      await workspace.snapshot('fixture', { full: true });
      const store = openStore({ path: join(root, '.orglens', 'orglens.db'), driver });
      const reads: string[] = [];
      const asked: number[] = [];
      try {
        const first = await sideOf(store, 1, reads, asked);
        const components = compareSnapshots(first, await sideOf(store, 2, reads, asked)).components;
        return { components, first, reads, asked };
      } finally {
        store.close();
      }
    }

    async function sideOf(store: Store, id: number, reads: string[], asked: number[]): Promise<ComparedSide> {
      const record = readSnapshot(store, 'fixture', id);
      if (record === undefined) throw new Error(`no snapshot ${String(id)}`);
      const tree = snapshotTree(store, id);
      const { components } = await resolveComponents(tree, [''], record.layout);
      return {
        fromOrg: false,
        components,
        contents: readSnapshotContents(store, id),
        read: (path) => {
          reads.push(path);
          return tree.read(path);
        },
        references: (versions) => {
          asked.push(...versions);
          return readReferences(store, versions);
        },
      };
    }

    it('compares a source with itself as the same, component by component, without a file read', async () => {
      const { components, first, reads, asked } = await twice();
      expect(components.length).toBeGreaterThan(150);
      expect(components.filter((one) => one.change !== 'same' || one.files.length > 0)).toEqual([]);
      expect(reads).toEqual([]);
      expect(asked).toEqual([]);
      // The analysis holds the standard objects of which the project holds only fields, with their names.
      expect(components.find((one) => one.key === key('CustomObject:account'))?.fullName).toBe('Account');
      expect(first.contents.files.size).toBeGreaterThan(150);
      expect(first.contents.analysedBy).not.toBeNull();
    });

    it('says what changed between the two', async () => {
      const { components, asked } = await twice((folder) => {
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
      // The class differs as a text, and every reference of it is still there, at another place. The line is outside
      // every member, which hold the same lines (decision record 0119).
      expect(byKey.get(key('ApexClass:invoiceservice'))).toMatchObject({
        change: 'changed',
        references: [],
        analysed: [],
        parts: [],
        itself: true,
      });
      expect(asked.length).toBeGreaterThan(0);
      expect(components.filter((one) => one.change !== 'same').map((one) => one.key)).toEqual([
        'ApexClass:invoiceservice',
        'CustomField:invoice__c.amount__c',
        'CustomField:invoice__c.owner_label__c',
      ]);
    });

    it('says which members of a class and which elements of a flow change, and what changes outside them', async () => {
      const edit = (path: string, from: string, to: string): void => {
        const text = readFileSync(path, 'utf8');
        if (!text.includes(from)) throw new Error(`${path} does not hold ${from}`);
        writeFileSync(path, text.replace(from, to));
      };
      const { components } = await twice((folder) => {
        // A member of an inner class, which leaves the lines of the inner class of its own as they are, and a new
        // method.
        const batch = join(folder, 'classes', 'InvoiceBatch.cls');
        edit(batch, 'processed++;', 'processed += 1;');
        edit(
          batch,
          '    private Result result',
          '    public Integer count() {\n        return 1;\n    }\n\n    private Result result',
        );
        // The events of a trigger are outside every member.
        edit(join(folder, 'triggers', 'InvoiceLineTrigger.trigger'), 'before update)', 'before update, after insert)');
        // An element of a flow, and the description of another flow.
        const flows = join(folder, 'flows');
        edit(join(flows, 'Invoice_Purge_Void.flow-meta.xml'), '<label>Never Paid</label>', '<label>Not Paid</label>');
        edit(
          join(flows, 'Invoice_Recalculate.flow-meta.xml'),
          '</Flow>',
          '    <description>Sums the lines.</description>\n</Flow>',
        );
      });
      const changed = components
        .filter((one) => one.change !== 'same')
        .map(({ key: changedKey, parts, itself }) => ({ key: changedKey, parts, itself }));
      expect(changed).toEqual([
        {
          key: 'ApexClass:invoicebatch',
          parts: [
            { key: 'ApexClass:invoicebatch#inner:result/method:add(invoice__c)', change: 'changed' },
            { key: 'ApexClass:invoicebatch#method:count()', change: 'added' },
          ],
          itself: false,
        },
        { key: 'ApexTrigger:invoicelinetrigger', parts: [], itself: true },
        {
          key: 'Flow:invoice_purge_void',
          parts: [{ key: 'Flow:invoice_purge_void#element:was_never_paid', change: 'changed' }],
          itself: false,
        },
        { key: 'Flow:invoice_recalculate', parts: [], itself: true },
      ]);
    });

    it('takes a value of the builder of a flow for no element, also where it has the name of one', async () => {
      const { components } = await twice((folder) => {
        const path = join(folder, 'flows', 'Invoice_Recalculate.flow-meta.xml');
        const text = readFileSync(path, 'utf8');
        expect(text).toContain('<name>Set_Amount</name>');
        const value = '<processMetadataValues><name>Set_Amount</name><value><stringValue>X</stringValue></value>';
        writeFileSync(path, text.replace('</Flow>', `    ${value}</processMetadataValues>\n</Flow>`));
      });
      expect(
        components
          .filter((one) => one.change !== 'same')
          .map(({ key: changedKey, parts, itself }) => ({ key: changedKey, parts, itself })),
      ).toEqual([{ key: 'Flow:invoice_recalculate', parts: [], itself: true }]);
    });

    it('lists the one member that changes in a file written with other line ends', async () => {
      const { components } = await twice((folder) => {
        const batch = join(folder, 'classes', 'InvoiceBatch.cls');
        const text = readFileSync(batch, 'utf8');
        expect(text).toContain('processed++;');
        writeFileSync(batch, text.replace('processed++;', 'processed += 1;').replaceAll('\n', '\r\n'));
        // Only the line ends of this class change.
        const service = join(folder, 'classes', 'InvoiceService.cls');
        writeFileSync(service, readFileSync(service, 'utf8').replaceAll('\n', '\r\n'));
      });
      expect(
        components
          .filter((one) => one.change !== 'same')
          .map(({ key: changedKey, parts, itself }) => ({ key: changedKey, parts, itself })),
      ).toEqual([
        {
          key: 'ApexClass:invoicebatch',
          parts: [{ key: 'ApexClass:invoicebatch#inner:result/method:add(invoice__c)', change: 'changed' }],
          itself: false,
        },
      ]);
    });

    it('says that a class whose members only move differs itself, and lists an added inner class alone', async () => {
      const { components } = await twice((folder) => {
        const pricing = join(folder, 'classes', 'InvoicePricing.cls');
        const text = readFileSync(pricing, 'utf8');
        const decimal = '    public Decimal round(Decimal amount) {\n        return amount.setScale(2);\n    }\n';
        const integer = '    public Decimal round(Integer amount) {\n        return Decimal.valueOf(amount);\n    }\n';
        expect(text).toContain(`${decimal}\n${integer}`);
        writeFileSync(pricing, text.replace(`${decimal}\n${integer}`, `${integer}\n${decimal}`));
        const batch = join(folder, 'classes', 'InvoiceBatch.cls');
        const inner = '\n    class Extra {\n        void go() { }\n    }\n}\n';
        writeFileSync(batch, readFileSync(batch, 'utf8').replace(/\n\}\n$/, `\n${inner}`));
      });
      expect(
        components
          .filter((one) => one.change !== 'same')
          .map(({ key: changedKey, parts, itself }) => ({ key: changedKey, parts, itself })),
      ).toEqual([
        // The method of the inner class comes with it, and an answer about the inner class covers it.
        {
          key: 'ApexClass:invoicebatch',
          parts: [{ key: 'ApexClass:invoicebatch#inner:extra', change: 'added' }],
          itself: false,
        },
        // No member and no line of its own differs, and the class is changed: it differs itself, so that the change
        // is not lost.
        { key: 'ApexClass:invoicepricing', parts: [], itself: true },
      ]);
    });

    it('keeps what each version holds of its own, and gives it to a version stored before', async () => {
      const root = temp.next();
      cpSync(join(FIXTURES_DIR, 'billing-sfdx'), join(root, 'project'), { recursive: true });
      writeFileSync(
        join(root, 'orglens.toml'),
        'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n',
      );
      const workspace = await openWorkspace({ root, env });
      await workspace.snapshot('fixture');
      const path = join(root, '.orglens', 'orglens.db');
      const contents = (): Map<string, string | null> => {
        const store = openStore({ path, driver });
        try {
          const held = readSnapshotContents(store, 1).components;
          return new Map([...held].map(([one, component]) => [one, component.content]));
        } finally {
          store.close();
        }
      };
      const written = contents();
      expect([...written.values()].filter((content) => content === null).length).toBeLessThan(written.size / 10);
      expect(written.get('ApexClass:invoicebatch')).toMatch(/^[0-9A-F]{64}$/);
      // A version stored before the column was there gets it from the next analysis that holds it.
      const store = openStore({ path, driver });
      try {
        store.run('UPDATE component_version SET content_hash = NULL');
      } finally {
        store.close();
      }
      expect([...contents().values()].every((content) => content === null)).toBe(true);
      await workspace.analyse('fixture');
      expect(contents()).toEqual(written);
    }, 120_000);
  },
);
