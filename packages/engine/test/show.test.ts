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
import { shippedStandardModel } from '../src/api/standard-model.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import type { JsonValue } from '../src/core/errors.ts';
import { parentKey, type ComponentKey } from '../src/core/keys.ts';
import type { ShownElement } from '../src/engines/view.ts';
import { addInventory } from '../src/store/journal.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';
import { DRIVERS, tempDirs } from './helpers/store.ts';
import { xml } from './helpers/written-source.ts';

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
  ['a flow', 'Invoice_Recalculate', 'flow'],
  ['an element of a flow', 'Invoice_After_Save.Update_Account', 'flow-element'],
  ['the start of a flow', 'Flow:Invoice_After_Save#element:flow-start', 'flow-start'],
  ['a label, which stands in the file of all labels', 'CustomLabel:Overdue_Notice', 'label'],
  ['a field', 'Invoice__c.Status__c', 'field'],
  ['a field whose values another field controls', 'Invoice__c.Sub_Status__c', 'field-controlled'],
  ['a field with the values of a global value set', 'Account.Billing_Region__c', 'field-global-values'],
  ['a standard field, which has no file', 'Account.Name', 'field-standard'],
  ['an object, here a custom setting', 'Billing_Settings__c', 'object'],
  ['a custom metadata type with its records', 'Billing_Rule__mdt', 'metadata-type'],
  ['a record of a custom metadata type', 'Billing_Rule.Invoice_Amount', 'record'],
  ['a record type', 'RecordType:Invoice__c.Credit_Note', 'record-type'],
  ['a validation rule', 'Invoice__c.Tax_Rate_Matches_Code', 'validation-rule'],
  ['a field set', 'Invoice__c.Invoice_Summary', 'field-set'],
  ['the workflow rules of an object', 'Workflow:Invoice__c', 'workflow'],
  ['a rule in the file of the workflow rules of its object', 'Invoice__c.Remind_When_Sent', 'workflow-rule'],
  ['a Lightning web component', 'invoiceBadge', 'lightning'],
  ['a Lightning web component with a template and code', 'LightningComponentBundle:invoiceSummary', 'lightning-code'],
  ['an Aura component', 'AuraDefinitionBundle:invoicePanel', 'aura'],
  ['a Visualforce page', 'ApexPage:InvoiceDetail', 'page'],
  ['a Visualforce component', 'ApexComponent:InvoiceLinesTable', 'visualforce-component'],
  ['a profile', 'Profile:Billing_Clerk', 'profile'],
  ['a permission set', 'PermissionSet:Invoice_Manager', 'permission-set'],
  ['a muting permission set', 'MutingPermissionSet:Invoice_No_Create', 'muting-permission-set'],
  ['a permission set group', 'PermissionSetGroup:Billing_Team', 'permission-set-group'],
  ['a page layout', 'Layout:Invoice__c-Invoice Layout', 'layout'],
  ['an email template whose body is Visualforce', 'EmailTemplate:Billing/Invoice_Lines_Summary', 'email-template'],
  ['a report type', 'ReportType:Invoices_with_Lines', 'report-type'],
  ['a quick action', 'QuickAction:Invoice__c.New_Line', 'quick-action'],
  ['an application', 'CustomApplication:Billing', 'application'],
  ['a named credential', 'NamedCredential:Billing_Gateway', 'named-credential'],
  ['an external credential', 'ExternalCredential:Billing_Gateway_Auth', 'external-credential'],
  ['the file of all labels', 'CustomLabels:CustomLabels', 'labels'],
  ['a global value set', 'GlobalValueSet:Billing_Region', 'value-set'],
  ['a custom permission', 'CustomPermission:Approve_Large_Invoices', 'custom-permission'],
];

/** The characters XML writes as entities. */
const ENTITIES: Readonly<Record<string, string>> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&amp;': '&',
};

/** Values of an answer as `name=value`, those in a list and in an object among them. */
const pairs = (name: string, value: JsonValue): string[] => {
  if (Array.isArray(value)) return (value as readonly JsonValue[]).flatMap((one) => pairs(name, one));
  if (typeof value === 'object' && value !== null)
    return Object.entries(value).flatMap(([inside, one]) => pairs(inside, one));
  return value === null ? [] : [`${name}=${String(value)}`];
};

/** The elements that name an entry of a section, in the files of the project. */
const NAMES_AN_ENTRY: ReadonlySet<string> = new Set([
  'actionName',
  'apexClass',
  'apexPage',
  'application',
  'field',
  'flow',
  'fullName',
  'label',
  'layout',
  'masterLabel',
  'name',
  'object',
  'page',
  'parameterName',
  'picklist',
  'recordType',
  'relatedList',
  'relationship',
  'tab',
  'valueName',
]);

/**
 * What a file says in an element that an answer has under another name: the name of an entry, what controls the value of
 * a picklist, of a record type the values of a picklist with those that are chosen at first, where an element of a
 * flow leads, and where a Lightning web component can be used.
 */
const saidAs = (element: string, value: string): string[] => [
  `${element}=${value}`,
  ...(NAMES_AN_ENTRY.has(element) ? [`an entry=${value}`] : []),
  ...(element === 'target' ? [`targets=${value}`] : []),
  ...(element === 'controllingFieldValue' ? [`controlledBy=${value}`] : []),
  ...(element === 'targetReference' ? [`to=${value}`] : []),
  ...(element === 'defaultConnectorLabel' ? [`label=${value}`] : []),
  ...(element === 'fullName' ? [`values=${value}`, `the component=${value}`] : []),
];

/** What the builder of flows keeps in an element of a flow, which stands at the second level of its file. */
const OF_THE_BUILDER = /^ {8}<(processMetadataValues|location[XY])>[\s\S]*?<\/\1>$/gm;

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
      const isPart = (key: string): boolean => {
        // A custom label stands in the file of the labels, whose key is not built from its own.
        if (key.startsWith('CustomLabel:')) return true;
        const parent = parentKey(key as ComponentKey);
        return (
          parent !== undefined &&
          /^(?:Apex(?:Class|Trigger)|CustomObject|Flow|Workflow):/.test(parent) &&
          components.includes(parent)
        );
      };
      /** A type whose parts stand in the file of what holds them. */
      const inFlowOrWorkflow = (key: string): boolean => /^(?:Flow|Workflow)/.test(key);
      // What the answers about each file say: those about what it defines, and those about the parts in that.
      const inWhole = new Map<string, string[]>();
      const inParts = new Map<string, string[]>();
      const entries: string[] = [];
      const alone = new Map<string, unknown>();
      const inside = new Map<string, unknown>();
      for (const key of components) {
        const [one] = (await workspace.show('fixture', key)).shown;
        if (one === undefined) throw new Error(`${key} is not shown`);
        const given = [
          ...leaves(one.elements).map((element) => `${element.name}=${element.value ?? ''}`),
          ...pairs('', one.attributes),
          `the component=${(one.name ?? '').replace(/^\w+\./, '')}`,
        ];
        alone.set(key, one.attributes);
        for (const { items } of one.sections) {
          given.push(...items.flatMap((item) => [`an entry=${item.name}`, ...pairs('', item.attributes)]));
          // A field that something refers to has a key, also where no file defines it.
          const defined = items.filter(({ attributes: { from } }) => !Array.isArray(from) || from[0] === 'file');
          entries.push(...defined.flatMap((item) => (item.key === null ? [] : [item.key])));
          for (const item of items) if (item.key !== null) inside.set(item.key, item.attributes);
          // The answer lists the values of a record type, and those among them that it chooses at first.
          if (key.startsWith('RecordType:')) {
            for (const { attributes } of items) {
              const [all = 0, chosen = 0] = [attributes['values'], attributes['default']].map((list) =>
                Array.isArray(list) ? list.length : 0,
              );
              given.push(...Array<string>(chosen).fill('default=true'));
              given.push(...Array<string>(all - chosen).fill('default=false'));
            }
          }
        }
        const file = one.files.find((path) => path.endsWith('-meta.xml'));
        const to = inFlowOrWorkflow(key) && isPart(key) ? inParts : inWhole;
        if (file !== undefined) to.set(file, [...(to.get(file) ?? []), ...given]);
      }
      // Every member and every part the analysis found is an entry of what holds it.
      const parts = components.filter(isPart);
      expect(entries.sort()).toEqual(parts.sort());
      // A part of a flow or of a file of workflow rules says the same in what holds it as alone.
      const same = parts.filter(inFlowOrWorkflow);
      expect(same.map((key) => [key, inside.get(key)])).toEqual(same.map((key) => [key, alone.get(key)]));
      const files = readdirSync(project, { recursive: true, encoding: 'utf8' })
        .map((path) => path.split(sep).join('/'))
        .filter((path) => path.endsWith('-meta.xml'));
      expect([...inWhole.keys()].sort()).toEqual(files.sort());
      // A second reading of each file, by its text alone. What a file says several times is in the answers as often.
      const missed: string[] = [];
      const hold = (file: string, text: string, answers: readonly string[] = []): void => {
        const given = new Map<string, number>();
        for (const one of answers) given.set(one, (given.get(one) ?? 0) + 1);
        const asked = new Map<string, number>();
        for (const [, element = '', value = ''] of text.matchAll(/<(\w+)(?:\s[^>]*)?>([^<]*)<\/\1>/g)) {
          const plain = value.replace(/&(?:lt|gt|quot|apos|amp);/g, (entity) => ENTITIES[entity] ?? entity);
          const said = `${element}=${plain}`;
          const count = (asked.get(said) ?? 0) + 1;
          asked.set(said, count);
          const held = saidAs(element, plain).reduce((sum, one) => sum + (given.get(one) ?? 0), 0);
          if (held < count) missed.push(`${file}: ${said}, ${String(count)} times, and ${String(held)} in the answers`);
        }
      };
      for (const file of files) {
        const text = readFileSync(join(project, file), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
        // What the builder of flows keeps in an element is in the answer about the element alone.
        const ofBuilder = file.endsWith('.flow-meta.xml') ? OF_THE_BUILDER : /$^/g;
        hold(file, text.replace(ofBuilder, ''), inWhole.get(file));
        hold(file, (text.match(ofBuilder) ?? []).join('\n'), inParts.get(file));
      }
      expect(missed).toEqual([]);
    });

    it('shows one section, the attributes or the elements alone', async () => {
      const workspace = await setUp((folder) => {
        writeFileSync(
          join(folder, 'classes/Kiosk.cls'),
          'public class Kiosk {\n    String shut = Label.kiln.Shut_Out;\n}\n',
        );
        cpSync(join(folder, 'classes/InvoiceBatch.cls-meta.xml'), join(folder, 'classes/Kiosk.cls-meta.xml'));
      });
      const only = async (component: string, section: string): Promise<ShowReport> =>
        workspace.show('fixture', component, { only: section });
      const methods = await only('InvoiceBatch', ' METHODS ');
      expect(methods).toMatchObject({ only: 'methods', complete: true });
      expect(methods.shown[0]).toMatchObject({ attributes: {}, elements: [] });
      expect(methods.shown[0]?.sections.map((section) => section.name)).toEqual(['methods']);
      const attributes = await only('InvoiceBatch', 'attributes');
      expect(attributes.shown[0]).toMatchObject({ attributes: { kind: 'class' }, sections: [], elements: [] });
      const elements = await only('Invoice__c', 'elements');
      expect(elements.shown[0]?.elements).not.toHaveLength(0);

      expect(await failure(async () => only('Invoice__c.Status__c', 'methods'))).toEqual({
        code: 'SECTION_UNKNOWN',
        message: 'The component has no section "methods".',
        hint: 'Name one of attributes, values, elements.',
        details: { section: 'methods', sections: ['attributes', 'values', 'elements'] },
      });
      // No file defines the object, and its fields are shown all the same.
      const account = await only('Account', 'fields');
      expect(account).toMatchObject({
        only: 'fields',
        complete: false,
        shown: [{ name: 'Account', notShown: { reason: 'not-held' }, attributes: {}, sections: [{ name: 'fields' }] }],
      });
      // Of a component of another type nothing is known without its file, so the answer says that, whatever section it
      // was asked for.
      expect(await only('CustomLabel:kiln__Shut_Out', 'fields')).toMatchObject({
        only: null,
        complete: false,
        shown: [{ name: null, notShown: { reason: 'not-held' }, sections: [] }],
      });
    });

    it('shows a standard object and a field of it that nothing in the snapshot names', async () => {
      const workspace = await setUp();
      const model = shippedStandardModel().objects;
      for (const asked of ['Opportunity', 'customobject:opportunity']) {
        const report = await workspace.show('fixture', asked);
        const [shown] = report.shown;
        expect(report).toMatchObject({
          component: { key: 'CustomObject:opportunity', name: null, file: null, package: null },
          inSnapshot: false,
          complete: false,
        });
        expect(shown).toMatchObject({ name: 'Opportunity', attributes: { kind: 'standard-object', label: null } });
        expect(shown?.sections[0]?.items.map((field) => [field.key, field.name, field.attributes['type']])).toEqual(
          model.find((one) => one.name === 'Opportunity')?.fields.map((field) => [null, field.name, field.type]),
        );
      }
      expect(await workspace.show('fixture', 'account.FAX')).toMatchObject({
        component: { key: 'CustomField:account.fax' },
        inSnapshot: false,
        shown: [{ name: 'Account.Fax', attributes: { type: 'phone', from: ['standard-model'] } }],
      });
      // The snapshot knows a standard field that its code reads, and names it by its key.
      const account = await workspace.show('fixture', 'Account', { only: 'fields' });
      expect(account.inSnapshot).toBe(true);
      const fields = account.shown[0]?.sections[0]?.items ?? [];
      const about = (name: string): unknown => {
        const field = fields.find((one) => one.name === name);
        return [field?.key, field?.attributes['type'], field?.attributes['referenceTo'], field?.attributes['from']];
      };
      expect(about('Industry')).toEqual(['CustomField:account.industry', 'picklist', [], ['standard-model']]);
      expect(about('Fax')).toEqual([null, 'phone', [], ['standard-model']]);
      expect(about('Tier__c')).toEqual(['CustomField:account.tier__c', 'Picklist', [], ['file']]);
      expect(about('ParentId')).toMatchObject({ 1: 'reference', 2: ['Account'] });
      // A name of the form that no standard object has, and one of another type.
      for (const asked of [
        'Opportunity.Nowhere',
        'CustomField:Opportunity',
        'CustomObject:Account.Fax',
        'Profile:Case',
      ])
        expect(await failure(() => workspace.show('fixture', asked)), asked).toMatchObject({
          code: 'COMPONENT_NOT_FOUND',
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

    it('names the other definitions of a part of an object, in either form of its files', async () => {
      const entry = (type: string): string => `<fields><fullName>Hatch__c</fullName><type>${type}</type></fields>`;
      const field = '<fullName>Hatch__c</fullName><type>Text</type>';
      const workspace = await setUp((folder) => {
        const files = {
          'one/objects/Booth__c/Booth__c.object-meta.xml': xml('CustomObject', '<label>Booth</label>'),
          'one/objects/Booth__c/fields/Hatch__c.field-meta.xml': xml('CustomField', field),
          'two/objects/Booth__c/fields/Hatch__c.field-meta.xml': xml('CustomField', field),
          'one/objects/Stall__c/Stall__c.object-meta.xml': xml('CustomObject', entry('Text'), entry('Number')),
          'one/objects/Trunk__c/fields/Hatch__c.field-meta.xml': xml('CustomField', field),
          'two/objects/Trunk__c.object': xml('CustomObject', entry('Number')),
        };
        for (const [path, text] of Object.entries(files)) {
          mkdirSync(join(folder, path, '..'), { recursive: true });
          writeFileSync(join(folder, path), text);
        }
      });
      const others = async (component: string): Promise<unknown> => {
        const { complete, shown } = await workspace.show('fixture', component);
        const [one] = shown;
        expect(complete, component).toBe(one?.otherDefinitions.length === 0);
        return one?.otherDefinitions.map((path) => path.replace('force-app/main/default/', ''));
      };
      const booth = 'two/objects/Booth__c/fields/Hatch__c.field-meta.xml';
      expect(await others('Booth__c.Hatch__c')).toEqual([booth]);
      expect(await others('CustomObject:Booth__c')).toEqual([booth]);
      // Two entries in one file: the object shows what its file says of the second one.
      expect(await others('Stall__c.Hatch__c')).toEqual(['one/objects/Stall__c/Stall__c.object-meta.xml']);
      expect(await others('CustomObject:Stall__c')).toEqual([]);
      const stall = (await workspace.show('fixture', 'Stall__c')).shown[0];
      expect(stall?.elements.map(({ name, line }) => [name, line])).toEqual([['fields', 4]]);
      expect(await others('Trunk__c.Hatch__c')).toHaveLength(1);
    });

    it('takes a name alone for a standard object, also where only a component of another type has it', async () => {
      const rules = (type: string): string => xml(type, '<label>Lead</label>');
      const workspace = await setUp((folder) => {
        mkdirSync(join(folder, 'assignmentRules'));
        writeFileSync(join(folder, 'assignmentRules/Lead.assignmentRules-meta.xml'), rules('AssignmentRules'));
      });
      const one = await workspace.show('fixture', 'lead');
      expect(one).toMatchObject({ inSnapshot: false, sameName: ['AssignmentRules:lead'] });
      expect(one.shown[0]).toMatchObject({ key: 'CustomObject:lead', name: 'Lead' });
      expect((await workspace.show('fixture', 'AssignmentRules:Lead')).shown[0]?.key).toBe('AssignmentRules:lead');

      const both = await setUp((folder) => {
        for (const type of ['assignmentRules', 'escalationRules']) {
          mkdirSync(join(folder, type));
          const root = `${type.charAt(0).toUpperCase()}${type.slice(1)}`;
          writeFileSync(join(folder, `${type}/Lead.${type}-meta.xml`), rules(root));
        }
      });
      expect(await both.show('fixture', 'Lead')).toMatchObject({
        component: { key: 'CustomObject:lead' },
        sameName: ['AssignmentRules:lead', 'EscalationRules:lead'],
      });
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
        'The org lists it, and Salesforce did not hand it out. No file of the snapshot defines it, so its settings are not known. Its fields that have no file are from the list of standard fields that OrgLens ships, from which an org can differ.',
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
