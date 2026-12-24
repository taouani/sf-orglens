/**
 * `show`: what is inside a component of a snapshot (decision record 0243), asked through the workspace.
 *
 * The answers for the fixture project are golden files, which a person reviews. What the fixture does not hold, such as
 * a component in two folders, is written into a copy of it here.
 */
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ShowReport } from '../src/api/show.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import type { ShownElement } from '../src/engines/view.ts';
import { addInventory } from '../src/store/journal.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterEach(temp.cleanUp);

const DEFAULT = 'project/force-app/main/default';

async function failure(run: () => Promise<unknown>): Promise<Record<string, unknown>> {
  try {
    await run();
  } catch (error) {
    return (error as { toJSON: () => Record<string, unknown> }).toJSON();
  }
  throw new Error('did not throw');
}

/** A report without the moment its snapshot was taken and the version of the engine that analysed it. */
const timeless = (report: ShowReport): unknown => ({
  ...report,
  snapshot: { ...report.snapshot, finishedAt: 'TIME', analysedBy: 'VERSION' },
});

const GOLDEN: readonly (readonly [string, string, string])[] = [
  ['a class with an inner class', 'InvoiceBatch', 'class'],
  ['a class with an enum, an interface and a property', 'ParserTorture', 'class-forms'],
  ['a trigger with a class in it', 'InvoiceLineTrigger', 'trigger'],
  ['every overload of a method', 'InvoicePricing.round', 'overloads'],
  ['an inner class', 'ApexClass:InvoiceBatch#inner:Result', 'inner-class'],
  ['an element of a flow', 'Invoice_After_Save.Update_Account', 'flow-element'],
  ['the start of a flow', 'Flow:Invoice_After_Save#element:flow-start', 'flow-start'],
  ['a label, which stands in the file of all labels', 'CustomLabel:Overdue_Notice', 'label'],
  ['a field', 'Invoice__c.Status__c', 'field'],
  ['a rule in the file of the workflow rules of its object', 'Invoice__c.Remind_When_Sent', 'workflow-rule'],
  ['a Lightning web component', 'invoiceBadge', 'lightning'],
];

/** The characters XML writes as entities. */
const ENTITIES: Readonly<Record<string, string>> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&amp;': '&',
};

/** The leaves among elements. */
const leaves = (elements: readonly ShownElement[]): ShownElement[] =>
  elements.flatMap((element) => (element.elements.length === 0 ? [element] : leaves(element.elements)));

describe.each(DRIVERS.map((driver) => [driver.name, driver] as const))(
  'showing a component with %s',
  (name, driver) => {
    const env = { ORGLENS_SQLITE_DRIVER: name };
    let database = '';
    let project = '';

    /** A workspace with a copy of the fixture project as the source `fixture`, changed by `change`, and a snapshot. */
    async function setUp(change: (folder: string) => void = () => undefined): Promise<Workspace> {
      const root = temp.next();
      project = join(root, 'project');
      cpSync(join(FIXTURES_DIR, 'billing-sfdx'), project, { recursive: true });
      writeFileSync(
        join(root, 'orglens.toml'),
        'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n',
      );
      change(join(root, DEFAULT));
      database = join(root, '.orglens', 'orglens.db');
      const workspace = await openWorkspace({ root, env });
      await workspace.snapshot('fixture');
      return workspace;
    }

    function inStore(work: (store: Store) => void): void {
      const store = openStore({ path: database, driver });
      try {
        store.write(() => {
          work(store);
        });
      } finally {
        store.close();
      }
    }

    it('answers as the golden files say', async () => {
      const workspace = await setUp();
      for (const [, component, file] of GOLDEN) {
        const report = await workspace.show('fixture', component);
        await expect(`${JSON.stringify(timeless(report), null, 2)}\n`).toMatchFileSnapshot(
          `./golden/show/${file}.json`,
        );
      }
    });

    it('shows everything the files of metadata of the project say', async () => {
      const workspace = await setUp();
      const components: string[] = [];
      inStore((store) => {
        const rows = store.all(
          'SELECT c.key FROM snapshot_component s JOIN component c ON c.id = s.component_id WHERE s.snapshot_id = 1',
        );
        components.push(...rows.map((row) => String(row['key'])));
      });
      const shown = new Map<string, string[]>();
      const entries: string[] = [];
      for (const key of components) {
        const [one] = (await workspace.show('fixture', key)).shown;
        if (one === undefined) throw new Error(`${key} is not shown`);
        const given = leaves(one.elements).map((element) => `${element.name}=${element.value ?? ''}`);
        for (const attribute of ['apiVersion', 'status']) {
          const value = one.attributes[attribute];
          if (typeof value === 'string') given.push(`${attribute}=${value}`);
        }
        entries.push(...one.sections.flatMap((section) => section.items.map((item) => String(item.key))));
        const file = one.files.find((path) => path.endsWith('-meta.xml'));
        if (file !== undefined && !key.includes('#')) shown.set(file, [...(shown.get(file) ?? []), ...given]);
      }
      // Every member the analysis found is an entry of what holds it.
      expect(entries.sort()).toEqual(components.filter((key) => /^Apex(?:Class|Trigger):.*#/.test(key)).sort());
      const files = readdirSync(project, { recursive: true, encoding: 'utf8' })
        .map((path) => path.split(sep).join('/'))
        .filter((path) => path.endsWith('-meta.xml'));
      expect([...shown.keys()].sort()).toEqual(files.sort());
      // A second reading of each file, by its text alone.
      for (const file of files) {
        const text = readFileSync(join(project, file), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
        const given = new Set(shown.get(file));
        for (const [, element = '', value = ''] of text.matchAll(/<(\w+)(?:\s[^>]*)?>([^<]*)<\/\1>/g)) {
          const plain = value.replace(/&(?:lt|gt|quot|apos|amp);/g, (entity) => ENTITIES[entity] ?? entity);
          expect(given, `${file}: ${element}`).toContain(`${element}=${plain}`);
        }
      }
    });

    it('shows one section, the attributes or the elements alone', async () => {
      const workspace = await setUp();
      const only = async (component: string, section: string): Promise<ShowReport> =>
        workspace.show('fixture', component, { only: section });
      const methods = await only('InvoiceBatch', ' METHODS ');
      expect(methods).toMatchObject({ only: 'methods', complete: true });
      expect(methods.shown[0]).toMatchObject({ attributes: {}, elements: [] });
      expect(methods.shown[0]?.sections.map((section) => section.name)).toEqual(['methods']);
      const attributes = await only('InvoiceBatch', 'attributes');
      expect(attributes.shown[0]).toMatchObject({ attributes: { kind: 'class' }, sections: [], elements: [] });
      const elements = await only('Invoice__c.Status__c', 'elements');
      expect(elements.shown[0]?.elements).not.toHaveLength(0);

      expect(await failure(async () => only('Invoice__c.Status__c', 'methods'))).toEqual({
        code: 'SECTION_UNKNOWN',
        message: 'The component has no section "methods".',
        hint: 'Name one of attributes, elements.',
        details: { section: 'methods', sections: ['attributes', 'elements'] },
      });
      // Nothing of the object is in the snapshot, so the answer says that, whatever section it was asked for.
      expect(await only('Account', 'fields')).toMatchObject({
        only: null,
        complete: false,
        shown: [{ notShown: { reason: 'not-held' } }],
      });
    });

    it('names the other definitions of a component that lies in two folders', async () => {
      const workspace = await setUp((folder) => {
        for (const path of ['classes/InvoiceBatch.cls', 'classes/InvoiceBatch.cls-meta.xml']) {
          mkdirSync(join(folder, 'more/classes'), { recursive: true });
          cpSync(join(folder, path), join(folder, 'more', path));
        }
        mkdirSync(join(folder, 'more/objects/Invoice__c'), { recursive: true });
        const object = 'objects/Invoice__c/Invoice__c.object-meta.xml';
        cpSync(join(folder, object), join(folder, 'more', object));
      });
      // The definition whose path sorts first is read: of the class that of the project, of the object the copy.
      for (const [component, other] of [
        ['InvoiceBatch', 'more/classes/InvoiceBatch.cls-meta.xml'],
        ['InvoiceBatch.execute', 'more/classes/InvoiceBatch.cls-meta.xml'],
        ['CustomObject:Invoice__c', 'objects/Invoice__c/Invoice__c.object-meta.xml'],
      ] as const) {
        const report = await workspace.show('fixture', component);
        expect(report.complete, component).toBe(false);
        expect(report.shown[0], component).toMatchObject({
          notShown: null,
          otherDefinitions: [`force-app/main/default/${other}`],
        });
      }
      expect((await workspace.show('fixture', 'InvoicePricing')).complete).toBe(true);
    });

    it('says what the org lists and did not hand out, or handed out under another name', async () => {
      const workspace = await setUp();
      inStore((store) => {
        const row = { salesforceId: null, lastModifiedAt: null, namespacePrefix: null, manageableState: null };
        addInventory(store, 1, [
          { ...row, type: 'Layout', fullName: 'Shut_Out-Shut Out Layout' },
          { ...row, type: 'CustomObject', fullName: 'Account' },
          { ...row, type: 'Document', fullName: 'Papers/Terms.pdf' },
        ]);
        store.run(
          "UPDATE inventory_item SET retrieved = 1, came_back_as = 'Papers/Terms' WHERE full_name = 'Papers/Terms.pdf'",
        );
      });
      const listed = (type: string, fullName: string, cameBackAs: string | null): unknown => ({
        component: expect.any(String) as string,
        snapshot: 1,
        listed: [{ type, name: fullName, cameBackAs }],
      });
      for (const asked of ['shut_out-shut out layout', 'Layout:Shut_Out-Shut Out Layout']) {
        expect(await failure(() => workspace.show('fixture', asked))).toEqual({
          code: 'COMPONENT_NOT_FOUND',
          message: `The snapshot holds no component "${asked}". The org lists Layout:Shut_Out-Shut Out Layout, which Salesforce did not hand out.`,
          hint: 'What the snapshot holds of each type, and what went wrong, is shown by: orglens coverage fixture --snapshot 1',
          details: listed('Layout', 'Shut_Out-Shut Out Layout', null),
        });
      }
      expect(await failure(() => workspace.show('fixture', 'Papers/Terms.pdf'))).toMatchObject({
        message:
          'The snapshot holds no component "Papers/Terms.pdf". The org lists Document:Papers/Terms.pdf, which came back as Document:Papers/Terms.',
        hint: 'Name it as it came back: Document:Papers/Terms',
        details: listed('Document', 'Papers/Terms.pdf', 'Papers/Terms'),
      });
      expect((await workspace.show('fixture', 'Account')).shown[0]?.notShown?.message).toBe(
        'The org lists it, and Salesforce did not hand it out. No file of the snapshot defines it. The snapshot knows its name from what refers to it or from what it contains.',
      );
      // A row of the listing is about the component and not about a part of it.
      inStore((store) => {
        const row = { salesforceId: null, lastModifiedAt: null, namespacePrefix: null, manageableState: null };
        addInventory(store, 1, [{ ...row, type: 'ApexClass', fullName: 'InvoiceBatch' }]);
      });
      expect((await workspace.show('fixture', 'InvoiceBatch.execute')).shown[0]?.notShown).toBeNull();
      // What nothing lists is refused as for every other question.
      expect(await failure(() => workspace.show('fixture', 'Nowhere'))).toEqual(
        await failure(() => workspace.impact('fixture', 'Nowhere')),
      );
    });
  },
);
