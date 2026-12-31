/**
 * `orglens show`: the text a person reads, the JSON a script reads, and the exit codes (decision record 0243).
 *
 * What a component holds is tested in the engine. Here the fixture project is asked through the command line, and what
 * is printed is held against golden files.
 */
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { JsonValue, ShownAttributes, ShownItem, ShowReport } from '@sf-orglens/engine';
import { showLines } from '../src/show-lines.ts';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

const dirs = tempDirs();
afterEach(dirs.cleanUp);

const FIXTURE = fileURLToPath(new URL('../../../fixtures/billing-sfdx', import.meta.url));

/** A workspace with a copy of the fixture project as its only source, `fixture`, and one snapshot of it. */
async function fixtureWorkspace(change?: (folder: string) => void): Promise<string> {
  const dir = dirs.next();
  cpSync(FIXTURE, join(dir, 'project'), { recursive: true });
  change?.(join(dir, 'project/force-app/main/default'));
  writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n');
  const taken = await orglens(dir, ['snapshot', 'fixture']);
  expect(taken.stderr).toBe('');
  return dir;
}

const xml = (root: string, ...lines: string[]): string =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<${root} xmlns="http://soap.sforce.com/2006/04/metadata">`,
    ...lines.map((line) => `    ${line}`),
    `</${root}>`,
    '',
  ].join('\n');

/** An answer about one component that says nothing, to lay out what a test puts in it. */
const report = (shown: Partial<ShowReport['shown'][number]>, only: string | null = null): ShowReport => ({
  snapshot: {
    id: 7,
    source: 'prod',
    kind: 'org',
    status: 'complete',
    finishedAt: '2026-12-24T00:00:00.000Z',
    analysedBy: '0.0.0',
    definitionsFrom: null,
  },
  component: {
    key: 'ApexClass:kiosk' as ShowReport['component']['key'],
    type: 'ApexClass',
    name: 'Kiosk',
    file: 'classes/Kiosk.cls-meta.xml',
    test: false,
    package: null,
  },
  sameName: [],
  inSnapshot: true,
  only,
  shown: [
    {
      key: 'ApexClass:kiosk' as ShowReport['component']['key'],
      name: 'Kiosk',
      file: 'classes/Kiosk.cls',
      line: 1,
      files: ['classes/Kiosk.cls'],
      notShown: null,
      attributes: {},
      sections: [],
      elements: [],
      otherDefinitions: [],
      ...shown,
    },
  ],
  complete: true,
});

/** Prints a component as text and as JSON, which the helper holds against the schema, and the text as its golden file. */
async function printed(dir: string, args: readonly string[], file: string): Promise<void> {
  const shown = await orglens(dir, ['show', ...args]);
  expect(shown, file).toMatchObject({ code: 0, stderr: '' });
  await expect(shown.stdout).toMatchFileSnapshot(`./golden/show-${file}.txt`);
  const json = await orglensJson(dir, ['show', ...args]);
  expect(json, file).toMatchObject({ code: 0, command: 'show', ok: true, error: null, data: { complete: true } });
  // The text has words of its own for each section the answer can have, also one that is empty here: a section it does
  // not know is laid out as "entries of" its name.
  for (const { key, sections } of (json.data as ShowReport).shown) {
    for (const { name } of sections) {
      const entry = { key: null, name: 'Tray', line: 9, attributes: { ledge: 1 } };
      const lines = showLines(report({ key, sections: [{ name, items: [entry] }] }));
      const header = lines.find((line) => line.startsWith('1 '));
      expect(header, `${file}: ${name}`).toBeDefined();
      expect(header, `${file}: ${name}`).not.toMatch(/^1 entry of /);
    }
  }
  // A command that the text names is one that works.
  for (const [, command = ''] of shown.stdout.matchAll(/ is shown by: orglens (show .*)$/gm)) {
    expect(await orglens(dir, command.split(' ')), command).toMatchObject({ code: 0, stderr: '' });
  }
}

describe('orglens show', () => {
  it('prints components as their golden files say, and the same as JSON that fits the schema', async () => {
    const dir = await fixtureWorkspace();
    for (const [args, file] of [
      [['InvoiceBatch'], 'class'],
      [['ParserTorture'], 'class-forms'],
      [['InvoiceLineTrigger'], 'trigger'],
      [['InvoicePricing.round'], 'overloads'],
      [['InvoiceBatch', '--only', 'methods'], 'only-methods'],
      [['Invoice__c.Status__c'], 'field'],
      [['Invoice__c.Sub_Status__c'], 'field-controlled'],
      [['Invoice__c.Tax_Rate_Matches_Code'], 'validation-rule'],
      [['RecordType:Invoice__c.Credit_Note'], 'record-type'],
      [['Invoice__c.Invoice_Summary'], 'field-set'],
      [['Billing_Rule__mdt'], 'metadata-type'],
      [['Billing_Rule.Invoice_Amount'], 'record'],
      [['Invoice_After_Save'], 'flow'],
      [['Invoice_Review_Screen', '--only', 'flowElements'], 'only-flow-elements'],
      [['Invoice_After_Save.Update_Account'], 'flow-element'],
      [['Invoice_Recalculate.Compare_Totals'], 'flow-decision'],
      [['Workflow:Invoice__c'], 'workflow'],
      [['WorkflowRule:Invoice__c.Remind_When_Sent'], 'workflow-rule'],
      [['invoiceBadge'], 'lightning'],
      // The name alone means the object, and the answer names the tab and the file of workflow rules of the name.
      [['Invoice__c'], 'object'],
    ] as const) {
      await printed(dir, args, file);
    }
  });

  it('prints what gives access, what is laid out and what is written in markup as their golden files say', async () => {
    const dir = await fixtureWorkspace();
    for (const [component, file] of [
      ['Profile:Billing_Clerk', 'profile'],
      ['PermissionSet:Invoice_Manager', 'permission-set'],
      ['MutingPermissionSet:Invoice_No_Create', 'muting-permission-set'],
      ['PermissionSetGroup:Billing_Team', 'permission-set-group'],
      ['Layout:Invoice__c-Invoice Layout', 'layout'],
      ['EmailTemplate:Billing/Invoice_Lines_Summary', 'email-template'],
      ['ReportType:Invoices_with_Lines', 'report-type'],
      ['QuickAction:Invoice__c.New_Line', 'quick-action'],
      ['CustomApplication:Billing', 'application'],
      ['NamedCredential:Billing_Gateway', 'named-credential'],
      ['ExternalCredential:Billing_Gateway_Auth', 'external-credential'],
      ['CustomLabels:CustomLabels', 'labels'],
      ['GlobalValueSet:Billing_Region', 'value-set'],
      ['CustomPermission:Approve_Large_Invoices', 'custom-permission'],
      ['LightningComponentBundle:invoiceSummary', 'lightning-code'],
      ['AuraDefinitionBundle:invoicePanel', 'aura'],
      ['ApexPage:InvoiceDetail', 'page'],
      ['ApexComponent:InvoiceLinesTable', 'visualforce-component'],
    ] as const) {
      await printed(dir, [component], file);
    }
  });

  it('shows the flows and the workflow rules of forms the fixture project does not have', async () => {
    const to = (name: string): string => `<connector><targetReference>${name}</targetReference></connector>`;
    const step = (name: string, next = ''): string => `<assignments><name>${name}</name>${next}</assignments>`;
    const dir = await fixtureWorkspace((folder) => {
      const write = (path: string, text: string): void => {
        mkdirSync(join(folder, path, '..'), { recursive: true });
        writeFileSync(join(folder, path), text);
      };
      write(
        'flows/Stall.flow-meta.xml',
        xml(
          'Flow',
          step('Second'),
          step('First', to('Second')),
          step('Hello'),
          '<status>Draft</status>',
          `<start>${to('Hello')}</start>`,
        ),
      );
      write('flows/kiln__Shut.flow-meta.xml', xml('Flow', '<apiVersion>65.0</apiVersion>', '<label>Shut</label>'));
      // A rule and an action of one name, and an entry that is no component, since it has the name of another.
      write(
        'workflows/Stall__c.workflow-meta.xml',
        xml(
          'Workflow',
          '<fieldUpdates><fullName>Shut</fullName><field>Hatch__c</field><operation>Null</operation></fieldUpdates>',
          '<rules><fullName>Shut</fullName><active>true</active><triggerType>onAllChanges</triggerType></rules>',
        ),
      );
    });
    const flow = await orglens(dir, ['show', 'Stall']);
    expect(flow).toMatchObject({ code: 0, stderr: '' });
    expect(flow.stdout).toContain(
      '4 elements, in the order they run. No way from the start leads to 2 of them (First, Second):',
    );
    expect(flow.stdout).toMatch(/^7 +start +flow-start +-> Hello$/m);
    expect(flow.stdout).toMatch(/^5 +assignment +Hello +\(ends\)$/m);
    const apart = await orglens(dir, ['show', 'Stall.First']);
    expect(apart.stdout).toMatch(/^reached +no$/m);
    expect((await orglens(dir, ['show', 'Stall.Hello'])).stdout).not.toMatch(/^reached/m);

    const hidden = await orglens(dir, ['show', 'kiln__Shut']);
    expect(hidden).toMatchObject({ code: 5, stderr: '' });
    expect(hidden.stdout).toContain(
      'Not everything of it is shown. Its file holds no element and no status of the flow, as Salesforce hands out a flow of a managed package that does not show its content.',
    );
    expect(hidden.stdout).not.toContain('It has none of these');
    expect(await orglensJson(dir, ['show', 'kiln__Shut'])).toMatchObject({
      code: 5,
      data: { complete: false, shown: [{ notShown: { reason: 'content-hidden' }, attributes: { label: 'Shut' } }] },
    });

    // The name alone fits the rule and the action, so the text names one of them with its type.
    expect(await orglensJson(dir, ['show', 'Stall__c.Shut'])).toMatchObject({
      code: 2,
      error: { code: 'COMPONENT_AMBIGUOUS' },
    });
    const rules = await orglens(dir, ['show', 'Workflow:Stall__c']);
    const [, command = ''] = / is shown by: orglens (show WorkflowRule:Stall__c\.Shut .*)$/m.exec(rules.stdout) ?? [];
    expect(await orglens(dir, command.split(' '))).toMatchObject({ code: 0, stderr: '' });
  });

  it('shows the workflow rules of a project that keeps each rule and action in a file of its own', async () => {
    const dir = await fixtureWorkspace((folder) => {
      const project = join(folder, '../../../sfdx-project.json');
      writeFileSync(
        project,
        JSON.stringify({
          packageDirectories: [{ path: 'force-app', default: true }],
          sourceApiVersion: '65.0',
          sourceBehaviorOptions: ['decomposeWorkflowBeta'],
        }),
      );
      const rules = join(folder, 'workflows/Stall__c');
      mkdirSync(join(rules, 'workflowRules'), { recursive: true });
      mkdirSync(join(rules, 'workflowTasks'), { recursive: true });
      writeFileSync(join(rules, 'Stall__c.workflow-meta.xml'), xml('Workflow'));
      writeFileSync(
        join(rules, 'workflowRules/Late.workflowRule-meta.xml'),
        xml(
          'WorkflowRule',
          '<fullName>Late</fullName>',
          '<actions><name>Call</name><type>Task</type></actions>',
          '<active>true</active>',
          '<triggerType>onAllChanges</triggerType>',
        ),
      );
      writeFileSync(
        join(rules, 'workflowTasks/Call.workflowTask-meta.xml'),
        xml(
          'WorkflowTask',
          '<fullName>Call</fullName>',
          '<assignedToType>owner</assignedToType>',
          '<subject>Call</subject>',
        ),
      );
    });
    const shown = await orglens(dir, ['show', 'Workflow:Stall__c']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    expect(shown.stdout).toContain(
      '1 workflow rule:\nNAME  ACTIVE  TRIGGER       ACTIONS\nLate  yes     onAllChanges  Task Call\n',
    );
    expect(shown.stdout).toContain('1 task:\nNAME  SUBJECT  ASSIGNED TO\nCall  Call     owner\n');
    expect(shown.stdout).not.toContain('It has none of these');
    const rule = await orglens(dir, ['show', 'WorkflowRule:Stall__c.Late']);
    expect(rule).toMatchObject({ code: 0, stderr: '' });
    expect(rule.stdout).toContain('workflows/Stall__c/workflowRules/Late.workflowRule-meta.xml:2');
  });

  it('prints a standard object and its fields, and ends with 5 as no file defines them', async () => {
    const dir = await fixtureWorkspace();
    for (const [asked, file] of [
      ['User', 'standard-object'],
      ['Account.Name', 'standard-field'],
      ['Account.Fax', 'standard-field-unnamed'],
    ] as const) {
      const shown = await orglens(dir, ['show', asked]);
      expect(shown, file).toMatchObject({ code: 5, stderr: '' });
      await expect(shown.stdout).toMatchFileSnapshot(`./golden/show-${file}.txt`);
      expect(await orglensJson(dir, ['show', asked]), file).toMatchObject({ code: 5, ok: true });
    }
  });

  it('ends with 5 and says why where something is not shown', async () => {
    const dir = await fixtureWorkspace((folder) => {
      writeFileSync(join(folder, 'classes/InvoiceBatch.cls'), 'public class InvoiceBatch {\n    void run( {\n}\n');
      rmSync(join(folder, 'globalValueSets'), { recursive: true });
    });
    const broken = await orglens(dir, ['show', 'InvoiceBatch']);
    expect(broken).toMatchObject({ code: 5, stderr: '' });
    expect(broken.stdout).toMatch(/^Not everything of it is shown\. .*InvoiceBatch\.cls, line 2, column \d+: /m);
    expect(await orglensJson(dir, ['show', 'InvoiceBatch'])).toMatchObject({
      code: 5,
      ok: true,
      data: { complete: false, shown: [{ notShown: { reason: 'not-read' }, attributes: { apiVersion: '65.0' } }] },
    });
    const standard = await orglens(dir, ['show', 'Account', '--only', 'fields']);
    expect(standard).toMatchObject({ code: 5, stderr: '' });
    expect(standard.stdout).toContain(
      'Not everything of it is shown. No file of the snapshot defines it, so its settings are not known.',
    );
    expect(await orglensJson(dir, ['show', 'Account.Billing_Region__c'])).toMatchObject({
      code: 5,
      ok: true,
      data: {
        complete: false,
        shown: [{ notShown: { reason: 'values-not-known' }, attributes: { type: 'Picklist' } }],
      },
    });
  });

  it('names a file below the folder of a component with its folder, and shows what a hidden file leaves', async () => {
    const dir = await fixtureWorkspace((folder) => {
      mkdirSync(join(folder, 'lwc/invoiceSummary/tools'));
      writeFileSync(join(folder, 'lwc/invoiceSummary/tools/sums.js'), "import { later } from 'c/invoiceBadge';\n");
      writeFileSync(join(folder, 'pages/InvoiceDetail.page-meta.xml'), '(hidden)\n');
    });
    const imports = await orglens(dir, ['show', 'LightningComponentBundle:invoiceSummary', '--only', 'imports']);
    expect(imports).toMatchObject({ code: 0, stderr: '' });
    expect(imports.stdout).toMatch(/^invoiceSummary\.js:1 +lwc$/m);
    expect(imports.stdout).toMatch(/^tools\/sums\.js:1 +c\/invoiceBadge$/m);
    // The page says that Salesforce hides its file of metadata, and what its markup says all the same.
    const page = await orglens(dir, ['show', 'ApexPage:InvoiceDetail']);
    expect(page).toMatchObject({ code: 5, stderr: '' });
    expect(page.stdout).toContain(
      'Not everything of it is shown. Salesforce hides the content of its files, as it does for a managed package: force-app/main/default/pages/InvoiceDetail.page-meta.xml holds "(hidden)" and nothing else.',
    );
    expect(page.stdout).toMatch(/^standardController +Invoice__c$/m);
    expect(await orglensJson(dir, ['show', 'ApexPage:InvoiceDetail'])).toMatchObject({
      code: 5,
      ok: true,
      data: {
        complete: false,
        shown: [{ line: null, notShown: { reason: 'code-hidden' }, attributes: { label: null, element: 'apex:page' } }],
      },
    });
  });

  it('refuses a section the component does not have and a name no component has with the exit code 2', async () => {
    const dir = await fixtureWorkspace();
    const section = await orglens(dir, ['show', 'InvoiceBatch', '--only', 'method']);
    expect(section).toMatchObject({ code: 2, stdout: '' });
    expect(section.stderr).toBe(
      'error: The component has no section "method".\nhint: Name one of attributes, variables, properties, constructors, methods, initializers, types, elements.\n',
    );
    expect(await orglensJson(dir, ['show', 'InvoiceBatch', '--only', 'method'])).toMatchObject({
      code: 2,
      ok: false,
      error: { code: 'SECTION_UNKNOWN' },
    });
    expect(await orglensJson(dir, ['show', 'Nowhere'])).toMatchObject({
      code: 2,
      ok: false,
      error: { code: 'COMPONENT_NOT_FOUND' },
    });
  });
});

describe('the text of a component', () => {
  it('keeps the lines of a value, and tells a value that is empty from one that is none', () => {
    const element = { line: 1, elements: [] };
    const lines = showLines(
      report({
        attributes: { formula: 'IF(a,\n  b,\n  c)\n', none: null, nothing: [], sorted: false },
        elements: [
          { ...element, name: 'text', value: 'one\r\n  two' },
          { ...element, name: 'blank', value: ' ' },
          { ...element, name: 'nil', value: null },
          { ...element, name: 'deep', value: null, elements: [{ ...element, name: 'er', value: '1' }] },
        ],
      }),
    );
    expect(lines.slice(0, -2)).toEqual([
      'ApexClass:kiosk (Kiosk), in snapshot #7 of "prod".',
      'File: classes/Kiosk.cls:1',
      '',
      'formula  IF(a,',
      '           b,',
      '           c)',
      'sorted   no',
      '',
      'Its file of metadata also says:',
      'text   one',
      '         two',
      'blank  (empty)',
      'nil    (no value)',
      'deep',
      '  er  1',
      '',
    ]);
    // Both questions are for the snapshot that was shown.
    expect(lines.slice(-2)).toEqual([
      'What refers to it is shown by: orglens impact ApexClass:Kiosk --source prod --snapshot 7',
      'Who is given access to it is shown by: orglens access ApexClass:Kiosk --source prod --snapshot 7',
    ]);
  });

  it('counts the action overrides that override nothing, and lists the others with all they say', () => {
    const override = (name: string, type: string, more = {}): ShownItem => ({
      key: null,
      name,
      line: 3,
      attributes: { type, content: null, formFactor: null, ...more },
    });
    const text = (...items: ShownItem[]): string[] =>
      showLines(report({ sections: [{ name: 'actionOverrides', items }] })).slice(3, -3);
    const nothing = [override('New', 'Default'), override('Edit', 'Default')];
    expect(text(...nothing)).toEqual(['2 action overrides, 2 of type Default, which override nothing.']);
    expect(text(...nothing, override('View', 'Flexipage', { content: 'Stall_Page', comment: 'ours' }))).toEqual([
      '3 action overrides, 2 of type Default, which override nothing:',
      'LINE  NAME  TYPE       CONTENT     ALSO',
      '3     View  Flexipage  Stall_Page  comment ours',
    ]);
  });

  it('says of a value what the other columns do not, and tells a value that is none from one that is empty', () => {
    const value = (name: string, attributes: ShownItem['attributes']): ShownItem => ({
      key: null,
      name,
      line: null,
      attributes,
    });
    const text = (...items: ShownItem[]): string[] =>
      showLines(report({ sections: [{ name: 'values', items }] })).slice(3, -3);
    expect(
      text(
        value('Birch', { label: 'Birch', default: true, isActive: null, controlledBy: [], color: '#00FF00' }),
        value('Timber', { label: 'Wood', default: false, isActive: null, controlledBy: ['A', 'B'] }),
      ),
    ).toEqual([
      '2 values:',
      'NAME    LABEL  DEFAULT  CONTROLLED BY  ALSO',
      'Birch   Birch  yes      -              color #00FF00',
      'Timber  Wood   no       A, B           -',
    ]);
    expect(
      text(value('One__c', { type: 'string', value: 'a\n  b' }), value('Two__c', { type: null, value: null })),
    ).toEqual(['2 values:', 'NAME    TYPE    VALUE', 'One__c  string  a b', 'Two__c  -       (no value)']);
  });

  it('says who described the fields without a file, which are known by name only, and shortens a long list of objects', () => {
    const field = (name: string, from: string[], more: ShownItem['attributes'] = {}): ShownItem => ({
      key: `CustomField:stall__c.${name.toLowerCase()}` as ShownItem['key'] & string,
      name,
      line: null,
      attributes: { type: null, length: null, precision: null, scale: null, referenceTo: [], ...more, from },
    });
    const text = (name: string, ...items: ShownItem[]): string[] =>
      showLines(report({ sections: [{ name, items }] })).slice(3, -3);
    const many = { type: 'reference', referenceTo: ['Awning', 'Birch', 'Crate', 'Lantern', 'Plank__c'] };
    expect(
      text(
        'fields',
        field('Birch__c', ['file'], { type: 'Text', length: 12 }),
        field('Hatch__c', ['unread-file']),
        field('Id', ['org'], { type: 'id' }),
        field('Latch__c', ['file', 'org'], many),
        field('Name', ['standard-model'], { type: 'string' }),
        field('ownerid', []),
      ),
    ).toEqual([
      '6 fields, 1 without a file, as the org described them, 1 without a file, from the list of standard fields that OrgLens ships, 1 known by name only:',
      'NAME      TYPE                                        FROM',
      'Birch__c  Text(12)                                    file',
      'Hatch__c  -                                           file (not read)',
      'Id        id                                          org',
      'Latch__c  reference(Awning, Birch, Crate and 2 more)  file, org',
      'Name      string                                      standard list',
      'ownerid   -                                           -',
    ]);
    const key = 'ValidationRule:stall__c.shut_out' as ShownItem['key'] & string;
    const rule = (attributes: ShownItem['attributes']): ShownItem => ({
      key,
      name: 'Shut_Out',
      line: null,
      attributes,
    });
    // What a file leaves out is not what no file says.
    expect(text('validationRules', rule({ active: null }), rule({}))[0]).toBe(
      '2 validation rules, 1 known by name only:',
    );
  });

  it('lays out a file of any length', () => {
    const element = { line: 1, elements: [] };
    const many = Array.from({ length: 200_000 }, (_, at) => ({ ...element, name: 'item', value: String(at) }));
    expect(showLines(report({ elements: many }))).toHaveLength(many.length + 7);
    const items = many.map(({ value }) => ({ key: null, line: 1, name: value, attributes: {} }));
    expect(showLines(report({ sections: [{ name: 'shelves', items }] }))).toHaveLength(items.length + 8);
  });

  it('lays out in a time that grows with its length a section of which very many entries are left out', () => {
    // Salesforce writes an override for each action of an object. One of the type Default is counted, and not listed.
    const many = 400_000;
    const items = Array.from({ length: many }, (_, at): ShownItem => ({
      key: null,
      name: `Act${String(at)}`,
      line: 3,
      attributes: { type: 'Default' },
    }));
    const started = performance.now();
    expect(showLines(report({ sections: [{ name: 'actionOverrides', items }] })).slice(3, -3)).toEqual([
      `${String(many)} action overrides, ${String(many)} of type Default, which override nothing.`,
    ]);
    // A fraction of a second, and half a minute where the time grows with the square of the length.
    expect(performance.now() - started).toBeLessThan(10_000);
  });

  it('writes an attribute in a way of its own only where it has the form in which the answer gives it', () => {
    const lines = (attributes: ShownAttributes): string[] => showLines(report({ attributes })).slice(3, -3);
    // Where an element of a flow leads is written as its ways, and that the flow comes to it goes without saying.
    const to = (target: string): JsonValue => ({ way: 'next', name: null, label: null, to: target });
    expect(lines({ kind: 'assignment', next: [to('Crate')], reached: true })).toEqual([
      'kind  assignment',
      'next  -> Crate',
    ]);
    expect(lines({ kind: 'assignment', next: [], reached: false })).toEqual(['kind     assignment', 'reached  no']);
    // A resource of a flow says neither, so what its file writes under such a name is a fact of the file as any other,
    // and the text leaves out nothing of it.
    expect(lines({ kind: 'variable', next: 'Crate', reached: 'yes', from: 'file', parameters: 'Tray' })).toEqual([
      'kind        variable',
      'next        Crate',
      'reached     yes',
      'from        file',
      'parameters  Tray',
    ]);
    expect(
      lines({
        kind: 'variable',
        next: [{ to: 'Crate' }, { to: 'Shelf' }],
        from: ['file', 'file'],
        parameters: [{ type: 'String', name: 'tray', more: 'x' }],
      }),
    ).toEqual([
      'kind        variable',
      'next        to Crate',
      '            to Shelf',
      'from        file, file',
      'parameters  type String, name tray, more x',
    ]);
    // That a field is read from its file goes without saying, and what else says something of it does not.
    expect(lines({ type: 'Text', from: ['file'] })).toEqual(['type  Text']);
    expect(lines({ type: 'Text', from: ['unread-file'] })).toEqual(['type  Text', 'from  unread-file']);
    // The parameters of a method are written as a declaration writes them.
    const parameters = [
      { type: 'Id', name: 'crateId' },
      { type: 'Integer', name: 'most' },
    ];
    expect(lines({ parameters })).toEqual(['parameters  Id crateId, Integer most']);
  });

  it('says that a file says nothing, and that the body of a trigger can declare variables', () => {
    expect(showLines(report({}))).toContain('Its file of metadata says nothing.');
    const empty = [
      { name: 'variables', items: [] },
      { name: 'methods', items: [] },
    ];
    expect(showLines(report({ sections: empty }))).toContain('It has none of these: variables, methods.');
    const key = 'ApexTrigger:kiosk' as ShowReport['component']['key'];
    expect(showLines(report({ key, sections: empty }))).toContain(
      'It has none of these: variables, methods. The variables that the body of a trigger declares are not listed.',
    );
  });

  it('lays out a section it has no columns for as names with their attributes', () => {
    const item = { key: null, line: null };
    const lines = showLines(
      report({
        sections: [
          {
            name: 'shelves',
            items: [
              { ...item, name: 'Top', attributes: { width: 2, books: ['a', 'b'], empty: null } },
              { ...item, name: 'Low', attributes: {} },
            ],
          },
        ],
      }),
    );
    expect(lines).toEqual(
      expect.arrayContaining(['2 entries of shelves:', 'NAME  WITH', 'Top   width 2, books a, b', 'Low   -']),
    );
  });

  it('says that a section is empty, that a part is of a package, and where the component is defined once more', () => {
    expect(showLines(report({ sections: [{ name: 'methods', items: [] }] }, 'methods'))).toContain(
      'It has no methods.',
    );
    // A set of values is its values and nothing else, so one that holds none says so beside its attributes. A field
    // that holds none does not: its values can stand in another place, and most fields have none.
    const empty = { attributes: { masterLabel: 'Bench Kind' }, sections: [{ name: 'values', items: [] }] };
    const of = (key: string): string[] => showLines(report({ ...empty, key: key as ShowReport['component']['key'] }));
    expect(of('GlobalValueSet:bench_kind')).toContain('It has no values.');
    expect(of('StandardValueSet:bench_kind')).toContain('It has no values.');
    expect(of('CustomField:stall__c.kind__c').join('\n')).not.toMatch(/It has no|says nothing/);
    const given = report({ otherDefinitions: ['more/classes/Kiosk.cls-meta.xml'] });
    const lines = showLines({ ...given, component: { ...given.component, package: 'acme' } });
    expect(lines).toContain('It is of the managed package acme, which is installed in the org.');
    expect(lines).toContain(
      'It is defined in more than one place. OrgLens reads one definition of each, so this is not shown: more/classes/Kiosk.cls-meta.xml',
    );
  });
});
