/**
 * `orglens show`: the text a person reads, the JSON a script reads, and the exit codes (decision record 0243).
 *
 * What a component holds is tested in the engine. Here the fixture project is asked through the command line, and what
 * is printed is held against golden files.
 */
import { cpSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ShownItem, ShowReport } from '@sf-orglens/engine';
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

/** An answer about one component that says nothing, to lay out what a test puts in it. */
const report = (shown: Partial<ShowReport['shown'][number]>, only: string | null = null): ShowReport => ({
  snapshot: {
    id: 7,
    source: 'prod',
    kind: 'org',
    status: 'complete',
    finishedAt: '2026-12-24T00:00:00.000Z',
    analysedBy: '0.0.0',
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
      [['Invoice_After_Save.Update_Account'], 'flow-element'],
      [['invoiceBadge'], 'lightning'],
      // The name alone means the object, and the answer names the tab and the file of workflow rules of the name.
      [['Invoice__c'], 'object'],
    ] as const) {
      const shown = await orglens(dir, ['show', ...args]);
      expect(shown, file).toMatchObject({ code: 0, stderr: '' });
      await expect(shown.stdout).toMatchFileSnapshot(`./golden/show-${file}.txt`);
      const json = await orglensJson(dir, ['show', ...args]);
      expect(json, file).toMatchObject({ code: 0, command: 'show', ok: true, error: null, data: { complete: true } });
    }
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

  it('lays out a file of any length', () => {
    const element = { line: 1, elements: [] };
    const many = Array.from({ length: 200_000 }, (_, at) => ({ ...element, name: 'item', value: String(at) }));
    expect(showLines(report({ elements: many }))).toHaveLength(many.length + 7);
    const items = many.map(({ value }) => ({ key: null, line: 1, name: value, attributes: {} }));
    expect(showLines(report({ sections: [{ name: 'shelves', items }] }))).toHaveLength(items.length + 8);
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
    const given = report({ otherDefinitions: ['more/classes/Kiosk.cls-meta.xml'] });
    const lines = showLines({ ...given, component: { ...given.component, package: 'acme' } });
    expect(lines).toContain('It is of the managed package acme, which is installed in the org.');
    expect(lines).toContain(
      'It is defined in more than one place. OrgLens reads the first definition, so this is not shown: more/classes/Kiosk.cls-meta.xml',
    );
  });
});
