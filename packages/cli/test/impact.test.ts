/**
 * `orglens impact`: the text a person reads, the JSON a script reads, and the exit codes.
 *
 * The answers themselves are tested in the engine. Here the fixture project is asked through the command line,
 * and what is printed is held against golden files.
 */
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as Engine from '@sf-orglens/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { orglens, orglensJson, tempDirs } from './helpers/run.ts';

const dirs = tempDirs();
afterEach(dirs.cleanUp);

const FIXTURE = fileURLToPath(new URL('../../../fixtures/billing-sfdx', import.meta.url));
const OBJECTS = 'project/force-app/main/default/objects';
const AMOUNT = 'CustomField:invoice__c.amount__c';

/**
 * Takes away the one flow of the fixture project whose analysis has a warning: a path it does not follow, which
 * the answer key lists among what is not known. A warning counts for every answer of a snapshot, so a test of
 * an answer that is complete, or of a number of warnings, asks a project without that flow.
 */
const withoutTheWarning = (dir: string): void => {
  rmSync(join(dir, 'project/force-app/main/default/flows/Invoice_After_Save.flow-meta.xml'));
};

/** A workspace with a copy of the fixture project as its only source, `fixture`, and one snapshot of it. */
async function fixtureWorkspace(change: (dir: string) => void = () => undefined, more = ''): Promise<string> {
  const dir = dirs.next();
  cpSync(FIXTURE, join(dir, 'project'), { recursive: true });
  writeFileSync(
    join(dir, 'orglens.toml'),
    `schema_version = 1\n[sources.fixture]\nkind = "git"\nrepo = "project"\n${more}`,
  );
  change(dir);
  const taken = await orglens(dir, ['snapshot', 'fixture']);
  expect(taken.stderr).toBe('');
  return dir;
}

/**
 * The types of the fixture project that no analyser reads yet, or reads only in part, and that can name a field, as
 * an answer about a field prints them. A label, the file of labels, a custom permission, a folder and a global value
 * set cannot (decision record 0073). The table of the engine has no line for an external credential or a Lightning page
 * yet. What is not read of a page and of the two kinds of component can name a field (decision record 0101), and so can
 * what is not read of a Visualforce component (decision record 0198). The application is read since decision record
 * 0160.
 */
const NOT_ANALYSED = [
  'TYPE                      LISTED  RETRIEVED  ANALYSED',
  'ApexComponent             1       1          in part',
  'ApexPage                  2       2          in part',
  'AuraDefinitionBundle      2       2          in part',
  'CustomTab                 1       1          no',
  'ExternalCredential        1       1          no',
  'FlexiPage                 1       1          no',
  'LightningComponentBundle  2       2          in part',
  'Of a Visualforce component, the merge fields and every element after the first are not read. Of a Visualforce page, the merge fields and every element after the first are not read. Of an Aura component, the expressions but for its labels and most texts of its JavaScript are not read. Of a Lightning web component, the texts of its JavaScript, the expressions of its templates and the file of metadata of its bundle are not read.',
];

describe('orglens impact', () => {
  it.each([
    ['a field that formulas and rules read', 'Invoice__c.Amount__c', 'amount'],
    ['a field of a standard object', 'Account.Tier__c', 'account-tier'],
    ['a standard field', 'User.Department', 'standard-field'],
    // The file of workflow rules of the object has the name of the object. The name alone means the object.
    ['an object', 'Invoice__c', 'object'],
    ['a field that nothing refers to', 'Invoice__c.Unused_Field__c', 'unreferenced'],
    ['a field that is reached through a chain of formulas', 'Invoice_Line__c.Quantity__c', 'chain'],
    // A flow is found beside its elements, and what calls it after them.
    ['a flow', 'Invoice_Recalculate', 'flow'],
    // An element is named after its flow. What calls the flow runs the element.
    ['an element of a flow', 'Invoice_Recalculate.Set_Amount', 'element'],
  ])('prints the answer for %s as its golden file says', async (_what, component, file) => {
    const dir = await fixtureWorkspace();
    const shown = await orglens(dir, ['impact', component]);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    await expect(shown.stdout).toMatchFileSnapshot(`./golden/impact-${file}.txt`);
    // The same answer as JSON, which is checked against the schema.
    const json = await orglensJson(dir, ['impact', component]);
    expect(json).toMatchObject({ code: 0, command: 'impact', ok: true, error: null });
    const data = json.data as { results: { key: string; depth: number }[] };
    // A key of a method holds brackets, which a pattern must not read as a group.
    const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const result of data.results) {
      expect(shown.stdout).toMatch(new RegExp(`^${String(result.depth)} +${literal(result.key)} `, 'm'));
    }
  });

  // A limit, and the text without what is reached through a call (decision record 0111).
  it.each([
    ['the first ten of what refers to a field', ['Invoice__c.Amount__c', '--limit', '10'], 'amount-limit'],
    [
      'what refers to a field, without what is reached through a call',
      ['Invoice__c.Paid_Date__c', '--no-calls'],
      'paid-date-no-calls',
    ],
    [
      'what a method refers to, without what it reaches through a call',
      ['InvoiceController.pay', '--outgoing', '--no-calls'],
      'pay-outgoing-no-calls',
    ],
    // The counts of a limited answer are of what it lists, and a test the table leaves out is said to be left out.
    [
      'the first twenty of what refers to a field, without what a call leads to',
      ['Invoice__c.Paid_Date__c', '--limit', '20', '--no-calls'],
      'paid-date-limit-no-calls',
    ],
    // A class among the first is listed with the member whose reference it holds, past the limit.
    ['the first of what refers to a field', ['Invoice__c.Amount__c', '--limit', '1'], 'amount-limit-one'],
    // A limit that leaves nothing out still says that the answer lists more than it.
    ['what refers to a method, with a limit it passes', ['InvoicePricing.round', '--limit', '4'], 'round-limit-passed'],
    // One result is named as one.
    [
      'the first of what a method refers to, without what a call leads to',
      ['InvoiceController.pay', '--outgoing', '--limit', '1', '--no-calls'],
      'pay-outgoing-limit-one',
    ],
  ])('prints %s as its golden file says', async (_what, args, file) => {
    const dir = await fixtureWorkspace();
    const shown = await orglens(dir, ['impact', ...args]);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    await expect(shown.stdout).toMatchFileSnapshot(`./golden/impact-${file}.txt`);
    // --no-calls changes the text only: the JSON holds every result, and marks those the text leaves out.
    const json = await orglensJson(dir, ['impact', ...args]);
    expect(json).toMatchObject({ code: 0, command: 'impact', ok: true, error: null });
    const without = args.filter((arg) => arg !== '--no-calls');
    expect((await orglensJson(dir, ['impact', ...without])).data).toEqual(json.data);
    const data = json.data as { results: { key: string; depth: number; viaCalls: boolean }[] };
    const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const hidden = data.results.filter((result) => args.includes('--no-calls') && result.viaCalls);
    // Each case of --no-calls that lists more than one result leaves one out of the text.
    if (args.includes('--no-calls') && data.results.length > 1) expect(hidden.length).toBeGreaterThan(0);
    for (const result of data.results) {
      const line = new RegExp(`^${String(result.depth)} +${literal(result.key)} `, 'm');
      expect([result.key, line.test(shown.stdout)]).toEqual([result.key, !hidden.includes(result)]);
    }
  });

  it('names the other components that have the name of the object, in the text and in the JSON', async () => {
    // A custom tab of an object has the name of the object too, as the file of its workflow rules has. The fixture
    // project holds the tab of the invoice since Phase 4.
    const dir = await fixtureWorkspace();
    expect((await orglens(dir, ['impact', 'Invoice__c'])).stdout.split('\n')[1]).toBe(
      'The name also fits CustomTab:invoice__c, Workflow:invoice__c. The answer is about the object. To ask about another, name it by its key.',
    );
    expect((await orglensJson(dir, ['impact', 'Invoice__c'])).data).toMatchObject({
      component: { key: 'CustomObject:invoice__c' },
      sameName: ['CustomTab:invoice__c', 'Workflow:invoice__c'],
    });
    // Named by its key, the object is all the question names, and the line is not there.
    const byKey = await orglens(dir, ['impact', 'CustomObject:Invoice__c']);
    expect(byKey.stdout).not.toMatch(/also fits/);
    expect((await orglensJson(dir, ['impact', 'CustomObject:Invoice__c'])).data).toMatchObject({ sameName: [] });
  });

  it('says that the answer is about the flow where a name fits a flow and its definition', async () => {
    // An org lists a definition of every flow under the name of the flow (decision record 0082). A repository can
    // hold one too, as a file.
    const dir = await fixtureWorkspace((at) => {
      const definitions = join(at, 'project/force-app/main/default/flowDefinitions');
      mkdirSync(definitions);
      writeFileSync(
        join(definitions, 'Invoice_Recalculate.flowDefinition-meta.xml'),
        [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<FlowDefinition xmlns="http://soap.sforce.com/2006/04/metadata">',
          '    <activeVersionNumber>1</activeVersionNumber>',
          '</FlowDefinition>',
          '',
        ].join('\n'),
      );
    });
    expect((await orglens(dir, ['impact', 'Invoice_Recalculate'])).stdout.split('\n')[1]).toBe(
      'The name also fits FlowDefinition:invoice_recalculate. The answer is about the flow. To ask about the other, name it by its key.',
    );
    expect((await orglensJson(dir, ['impact', 'Invoice_Recalculate'])).data).toMatchObject({
      component: { key: 'Flow:invoice_recalculate' },
      sameName: ['FlowDefinition:invoice_recalculate'],
    });
  });

  it('answers for every method of a name, and says which; refuses a name that fits a variable and a class', async () => {
    // Decision record 0098.
    const dir = await fixtureWorkspace();
    const round = (await orglens(dir, ['impact', 'InvoicePricing.round'])).stdout.split('\n');
    expect(round.slice(0, 2)).toEqual([
      'What refers to ApexClass:invoicepricing#method:round(decimal) (InvoicePricing.round(Decimal)), in snapshot #1 of "fixture".',
      'The name also fits ApexClass:invoicepricing#method:round(integer), of the same name. The answer is about it too.',
    ]);
    expect((await orglensJson(dir, ['impact', 'InvoicePricing.round'])).data).toMatchObject({
      component: { key: 'ApexClass:invoicepricing#method:round(decimal)' },
      overloads: ['ApexClass:invoicepricing#method:round(integer)'],
      sameName: [],
    });
    expect((await orglensJson(dir, ['impact', 'InvoicePricing.round(Integer)'])).data).toMatchObject({
      component: { key: 'ApexClass:invoicepricing#method:round(integer)' },
      overloads: [],
    });
    // --no-calls leaves out the tests that are reached through a call, and the text says so (decision record 0111).
    const quiet = (await orglens(dir, ['impact', 'InvoicePricing.round', '--no-calls'])).stdout;
    expect(quiet).toMatch(
      /^\d+ of them (is a test|are tests), in \d+ test class(es)?\. (--no-calls leaves (it|them) out of the table|TEST marks the (one|\d+) the table shows, and --no-calls leaves out the other( \d+)?)\.$/m,
    );
    const header = quiet.split('\n').find((line) => line.startsWith('DEPTH'));
    const marks = (await orglensJson(dir, ['impact', 'InvoicePricing.round'])).data as {
      results: { test: boolean; viaCalls: boolean }[];
    };
    expect(header?.includes(' TEST ')).toBe(marks.results.some((result) => result.test && !result.viaCalls));
    // `private Result result`: an inner class and a variable that Apex tells apart, and a name does not.
    const both = ['ApexClass:invoicebatch#inner:result', 'ApexClass:invoicebatch#var:result'];
    expect(await orglens(dir, ['impact', 'InvoiceBatch.Result'])).toEqual({
      code: 2,
      stdout: '',
      stderr:
        `error: "InvoiceBatch.Result" names 2 components: ${both.join(', ')}.\n` +
        `hint: Name the one you mean by its type and its name, or by its key: ${both.join(', ')}.\n`,
    });
    // What the variable refers to: the inner class, and what its members refer to, which have no line.
    const used = (await orglens(dir, ['impact', both[1] ?? '', '--outgoing'])).stdout.split('\n');
    expect(used).toContain(
      'A class refers to what its members refer to: REFERRED TO BY can name a member of a listed class, which is not listed itself.',
    );
    expect(
      used.filter((line) => /^2 .* ApexClass:invoicebatch#inner:result\/method:add\(invoice__c\) /.test(line)),
    ).toHaveLength(2);
  });

  it('says that a field as an account shows it is the field of the contact the answer is about', async () => {
    // Decision record 0218. `access` takes the name the same way.
    const dir = await fixtureWorkspace((at) => {
      const fields = join(at, OBJECTS, 'Contact', 'fields');
      mkdirSync(fields, { recursive: true });
      writeFileSync(
        join(fields, 'Glow__c.field-meta.xml'),
        '<?xml version="1.0" encoding="UTF-8"?>\n<CustomField xmlns="http://soap.sforce.com/2006/04/metadata">\n' +
          '    <fullName>Glow__c</fullName>\n    <label>Glow</label>\n    <type>Text</type>\n</CustomField>\n',
      );
    });
    const field = 'CustomField:contact.glow__c';
    const said =
      'Account.Glow__pc is a field of the contact as an account shows it: the answer is about Contact.Glow__c.';
    const impact = (await orglens(dir, ['impact', ' Account.Glow__pc'])).stdout.split('\n');
    expect(impact.slice(0, 2)).toEqual([
      `What refers to ${field} (Contact.Glow__c), in snapshot #1 of "fixture".`,
      said,
    ]);
    const access = (await orglens(dir, ['access', 'Account.Glow__pc'])).stdout.split('\n');
    expect(access.slice(0, 2)).toEqual([
      `Who is given access to ${field} (Contact.Glow__c), in snapshot #1 of "fixture".`,
      said,
    ]);
    expect((await orglensJson(dir, ['impact', 'Account.Glow__pc'])).data).toMatchObject({ component: { key: field } });
    // Asked by the name of the contact, the answer has no such line.
    expect((await orglens(dir, ['impact', 'Contact.Glow__c'])).stdout).not.toContain('as an account shows it');
  });

  it('says how an initialiser is followed, through the constructors of its class or the class', async () => {
    // Decision record 0098. The fixture project has no initialiser: four classes are written for it. A static
    // initialiser of a class with a constructor and an instance initialiser of a class without one read a variable.
    const classes = {
      Settings: 'public class Settings {\n    public static Integer level = 1;\n}\n',
      Config:
        'public class Config {\n    static {\n        Integer seen = Settings.level;\n    }\n    public Config() {\n    }\n}\n',
      Bare: 'public class Bare {\n    {\n        Integer seen = Settings.level;\n    }\n}\n',
      Maker:
        'public class Maker {\n    public static Config make() {\n        return new Config();\n    }\n    public static Bare bare() {\n        return new Bare();\n    }\n}\n',
    };
    const dir = await fixtureWorkspace((at) => {
      for (const [name, code] of Object.entries(classes)) {
        const file = join(at, 'project/force-app/main/default/classes', name);
        writeFileSync(`${file}.cls`, code);
        writeFileSync(
          `${file}.cls-meta.xml`,
          '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">\n    <apiVersion>65.0</apiVersion>\n    <status>Active</status>\n</ApexClass>\n',
        );
      }
    });
    const level = (await orglens(dir, ['impact', 'Settings.level'])).stdout.split('\n');
    expect(level).toEqual(
      expect.arrayContaining([
        '8 components refer to it, 5 of them directly.',
        'A class is listed with the reference of one of its members, which is listed after it. What refers to the class itself is not followed: a member runs alone. But where a class declares no constructor and is listed with the reference of an initialiser, what makes an object of it is followed, since that runs the initialiser.',
        'A constructor is listed with the reference of an initialiser of its class: making an object of the class runs its initialisers, a static one only the first time. A static initialiser also runs when a static member of its class is first used, which is not followed.',
      ]),
    );
    const results = (await orglensJson(dir, ['impact', 'Settings.level'])).data as Engine.ImpactReport;
    expect(results.results.map((result) => [result.key, result.depth, result.reference.from])).toEqual([
      ['ApexClass:bare', 1, 'ApexClass:bare#init:instance'],
      ['ApexClass:bare#init:instance', 1, 'ApexClass:bare#init:instance'],
      ['ApexClass:config', 1, 'ApexClass:config#init:static'],
      ['ApexClass:config#ctor:()', 1, 'ApexClass:config#init:static'],
      ['ApexClass:config#init:static', 1, 'ApexClass:config#init:static'],
      ['ApexClass:maker', 2, 'ApexClass:maker#method:bare()'],
      ['ApexClass:maker#method:bare()', 2, 'ApexClass:maker#method:bare()'],
      ['ApexClass:maker#method:make()', 2, 'ApexClass:maker#method:make()'],
    ]);
    // An initialiser that is asked about: what makes an object of its class runs it.
    const once = (await orglens(dir, ['impact', 'ApexClass:config#init:static'])).stdout.split('\n');
    expect(once.slice(1, 2)).toEqual([
      'It is an initialiser of ApexClass:config. Making an object of the class runs it, so what calls a constructor of the class refers to it too, or what refers to the class where it declares none. A static initialiser also runs when a static member of the class is first used, which is not followed.',
    ]);
    expect(once.filter((line) => line.startsWith('1 '))).toHaveLength(2);
  });

  it('marks a test and counts each test class once, also where the answer holds only a member of it', async () => {
    // Decision records 0081 and 0099. A class that is no test, with a method of the older form `testMethod`.
    const dir = await fixtureWorkspace((at) => {
      const file = join(at, 'project/force-app/main/default/classes/Legacy');
      writeFileSync(
        `${file}.cls`,
        'public class Legacy {\n    static testMethod void check() {\n        Decimal seen = new InvoicePricing().round(1);\n    }\n}\n',
      );
      writeFileSync(
        `${file}.cls-meta.xml`,
        '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">\n    <apiVersion>27.0</apiVersion>\n    <status>Active</status>\n</ApexClass>\n',
      );
      // Two classes of test data, and a test that calls two methods of the one and one of the other.
      const classes = {
        TestFactory:
          '@isTest\npublic class TestFactory {\n    public static Account account() {\n        return null;\n    }\n    public static Invoice__c invoice() {\n        return null;\n    }\n}\n',
        LineFactory:
          '@isTest\npublic class LineFactory {\n    public static Invoice_Line__c line() {\n        return null;\n    }\n}\n',
        FactoryUserTest:
          '@isTest\nprivate class FactoryUserTest {\n    @isTest\n    static void uses() {\n        Object made = TestFactory.account();\n        made = TestFactory.invoice();\n        made = LineFactory.line();\n    }\n}\n',
      };
      for (const [name, code] of Object.entries(classes)) {
        const into = join(at, 'project/force-app/main/default/classes', name);
        writeFileSync(`${into}.cls`, code);
        writeFileSync(
          `${into}.cls-meta.xml`,
          '<?xml version="1.0" encoding="UTF-8"?>\n<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata">\n    <apiVersion>62.0</apiVersion>\n    <status>Active</status>\n</ApexClass>\n',
        );
      }
    });
    // The method is a test, and its class is none. A method of the fixture project calls the same method.
    const round = (await orglensJson(dir, ['impact', 'InvoicePricing.round(Integer)'])).data as Engine.ImpactReport;
    expect(round.results.map((result) => [result.key, result.test])).toEqual([
      ['ApexClass:legacy', false],
      ['ApexClass:legacy#method:check()', true],
      ['ApexClass:standardpricing', false],
      ['ApexClass:standardpricing#method:minimum()', false],
    ]);
    expect(round).toMatchObject({ component: { test: false }, testClasses: 0 });
    const lines = (await orglens(dir, ['impact', 'InvoicePricing.round(Integer)'])).stdout.split('\n');
    expect(lines).toContain('1 of them is a test, and TEST marks it.');
    expect(lines.filter((line) => /^1 +ApexClass:legacy#method:check\(\) +yes /.test(line))).toHaveLength(1);
    // What a test method calls is a method of its test class, which the answer holds without the class.
    const called = (
      await orglensJson(dir, [
        'impact',
        'ApexClass:invoicepricingtest#method:pricesthelineslessthediscount()',
        '--outgoing',
        '--depth',
        '1',
      ])
    ).data as Engine.ImpactReport;
    expect(called).toMatchObject({ component: { test: true }, testClasses: 1 });
    expect(called.results.filter((result) => result.test).map((result) => result.key)).toEqual([
      'ApexClass:invoicepricingtest#method:invoicewithlines()',
    ]);
    // A test that calls two methods of one class of test data and one of another. The answer holds the methods
    // without their classes, which are not that of the test, and counts each class once.
    const factories = (await orglensJson(dir, ['impact', 'FactoryUserTest.uses', '--outgoing', '--depth', '1']))
      .data as Engine.ImpactReport;
    expect(factories.results.map((result) => [result.key, result.test])).toEqual([
      ['ApexClass:linefactory#method:line()', true],
      ['ApexClass:testfactory#method:account()', true],
      ['ApexClass:testfactory#method:invoice()', true],
    ]);
    expect(factories).toMatchObject({ component: { test: true }, testClasses: 2 });
    expect((await orglens(dir, ['impact', 'FactoryUserTest.uses', '--outgoing', '--depth', '1'])).stdout).toContain(
      '\n3 of them are tests, in 2 test classes, and TEST marks them.\n',
    );
  });

  it('says that an answer is complete where every type was analysed and no warning bears on it', async () => {
    // A project of one object with two fields, one of which reads the other and follows a path that nothing
    // says where it leads. The path ends in a field named Width__c, which is not what is asked about.
    const dir = dirs.next();
    const fields = join(dir, OBJECTS, 'Parcel__c', 'fields');
    mkdirSync(fields, { recursive: true });
    writeFileSync(join(dir, 'orglens.toml'), 'schema_version = 1\n[sources.work]\nkind = "git"\nrepo = "project"\n');
    writeFileSync(join(dir, 'project', 'sfdx-project.json'), '{ "packageDirectories": [{ "path": "force-app" }] }\n');
    const xml = (type: string, body: string): string =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<${type} xmlns="http://soap.sforce.com/2006/04/metadata">\n${body}</${type}>\n`;
    writeFileSync(
      join(dir, OBJECTS, 'Parcel__c', 'Parcel__c.object-meta.xml'),
      xml('CustomObject', '    <label>Parcel</label>\n'),
    );
    writeFileSync(
      join(fields, 'Weight__c.field-meta.xml'),
      xml('CustomField', '    <fullName>Weight__c</fullName>\n    <type>Number</type>\n'),
    );
    writeFileSync(
      join(fields, 'Heavy__c.field-meta.xml'),
      xml(
        'CustomField',
        '    <fullName>Heavy__c</fullName>\n    <formula>Weight__c &gt; Mystery__r.Width__c</formula>\n    <type>Checkbox</type>\n',
      ),
    );
    expect((await orglens(dir, ['snapshot', 'work'])).stderr).toBe('');
    const lines = (await orglens(dir, ['impact', 'Parcel__c.Weight__c'])).stdout.split('\n');
    expect(lines.slice(0, 3)).toEqual([
      'What refers to CustomField:parcel__c.weight__c (Parcel__c.Weight__c), in snapshot #1 of "work".',
      'The answer is complete: every type that can refer to it was analysed, and the analysis had no error and no warning that bears on it.',
      '',
    ]);
    // What Heavy__c refers to may lack the field of the path.
    expect((await orglens(dir, ['impact', 'Parcel__c.Heavy__c', '--outgoing'])).stdout.split('\n')[1]).toBe(
      'The answer is not complete: 1 warning of the analysis bears on the answer. The details are below the answer.',
    );
  });

  it('says in its first lines that the answer is not complete, before the answer', async () => {
    const dir = await fixtureWorkspace();
    const lines = (await orglens(dir, ['impact', 'Account.Tier__c'])).stdout.split('\n');
    expect(lines.slice(0, 10)).toEqual([
      'What refers to CustomField:account.tier__c (Account.Tier__c), in snapshot #1 of "fixture".',
      'The answer is not complete: 3 types are not analysed yet, and 4 types are read only in part, and 4 warnings of the analysis bear on the answer. The details are below the answer.',
      '',
      '40 components refer to it, 29 of them directly.',
      '5 of them are tests, in 2 test classes, and TEST marks them.',
      'A flow is listed with the reference of one of its elements, which is listed after it.',
      'A class is listed with the reference of one of its members, which is listed after it. What refers to the class itself is not followed: a member runs alone.',
      'The direct ones, by type: 8 ApexClass with 12 members, 2 CustomField, 1 FieldSet, 1 Flow with 1 element, 1 LightningComponentBundle, 3 ReportType.',
      'The table is sorted by depth and then by component.',
      '',
    ]);
    // Of the warnings of the analysis, a path that ends in a field named Amount__c, the write of records of an object
    // nothing says, a field named Risk_Score__c of a record of no known object and two objects whose names a method is
    // handed do not bear on it: the answer holds no such field and no object (decision record 0074). Four names in
    // texts of Apex do: two fields and a class whose names a method is handed, and a field of a query whose object it
    // is handed too.
    expect(lines.slice(-(NOT_ANALYSED.length + 4))).toEqual([
      'Not analysed yet, or only in part. A component of these types may refer to it and not be in the answer:',
      ...NOT_ANALYSED,
      '',
      '4 warnings of the analysis bear on the answer: a name was not read, a path was not followed, or a part of a file was not found. A reference may be missing for each. See: orglens coverage fixture --snapshot 1',
      '',
    ]);
  });

  it('takes a depth, a least confidence and a direction, and says what it was asked', async () => {
    const dir = await fixtureWorkspace();
    const near = await orglens(dir, ['impact', 'invoice_line__c.quantity__c', '--depth', '2']);
    expect(near.code).toBe(0);
    const lines = near.stdout.split('\n');
    expect(lines[0]).toBe(
      'What refers to CustomField:invoice_line__c.quantity__c (Invoice_Line__c.Quantity__c), in snapshot #1 of "fixture", to a depth of 2.',
    );
    expect(lines).toContain('42 components refer to it, 26 of them directly.');
    expect(lines).toContain(
      'The answer stops at depth 2, and references lead further. Ask again with a larger --depth, or without it.',
    );
    expect(await orglensJson(dir, ['impact', 'Invoice_Line__c.Quantity__c', '--depth=2'])).toMatchObject({
      data: { depth: 2, beyondDepth: true, minConfidence: 'possible', direction: 'incoming' },
    });

    const strict = await orglens(dir, ['impact', AMOUNT, '--min-confidence', 'confirmed', '--depth', '1']);
    expect(strict.stdout.split('\n')[0]).toBe(
      `What refers to ${AMOUNT} (Invoice__c.Amount__c), in snapshot #1 of "fixture", to a depth of 1, over references that are at least confirmed.`,
    );
    expect(strict.stdout).toContain('67 components refer to it, all of them directly.');

    const quiet = await fixtureWorkspace(withoutTheWarning);
    const outgoing = await orglens(quiet, ['impact', 'Invoice__c.Total__c', '--outgoing']);
    expect(outgoing).toMatchObject({ code: 0, stderr: '' });
    expect(outgoing.stdout.split('\n')).toEqual([
      'What CustomField:invoice__c.total__c (Invoice__c.Total__c) refers to, in snapshot #1 of "fixture".',
      'The answer is complete: the snapshot holds every component in it, and each was analysed, without an error or a warning.',
      '',
      'It refers to 2 components, directly.',
      'The table is sorted by depth and then by component.',
      '',
      'DEPTH  COMPONENT                           CONFIDENCE  KIND   REFERRED TO BY                   WHERE',
      `1      CustomField:invoice__c.amount__c    confirmed   reads  CustomField:invoice__c.total__c  force-app/main/default/objects/Invoice__c/fields/Total__c.field-meta.xml:4`,
      `1      CustomField:invoice__c.tax_rate__c  confirmed   reads  CustomField:invoice__c.total__c  force-app/main/default/objects/Invoice__c/fields/Total__c.field-meta.xml:4`,
      '',
    ]);

    // An element that calls a flow refers to what the elements of that flow refer to. They have no line.
    const called = (await orglens(dir, ['impact', 'Invoice_After_Save.Recalculate', '--outgoing'])).stdout.split('\n');
    expect(called).toContain(
      'A flow refers to what its elements refer to: REFERRED TO BY can name an element of a listed flow, which is not listed itself.',
    );
    expect(called.some((line) => /^2 .* Flow:invoice_recalculate#element:\S+ /.test(line))).toBe(true);
    expect(called.filter((line) => /^\d+ +Flow:invoice_recalculate#element:/.test(line))).toEqual([]);
    expect(outgoing.stdout).not.toContain('REFERRED TO BY can name');

    // A class is analysed: the answer holds the objects its members use as a type and the fields and constants their
    // code reads, writes and queries (decision record 0101). The name of an invoice is a standard field, which the
    // snapshot does not hold.
    const where = 'force-app/main/default/classes/InvoiceService.cls';
    const apex = await orglens(quiet, ['impact', 'InvoiceService', '--outgoing']);
    expect(apex.stdout.split('\n')).toEqual([
      'What ApexClass:invoiceservice (InvoiceService) refers to, in snapshot #1 of "fixture".',
      'It contains 7 components of the snapshot. The answer is about them too.',
      'The answer is not complete: the snapshot does not hold 1 component of the answer, so what it refers to is not known. The details are below the answer.',
      '',
      'It refers to 20 components, directly.',
      'The direct ones, by type: 2 members of ApexClass, 15 CustomField, 3 CustomObject.',
      'The table is sorted by depth and then by component.',
      '',
      'DEPTH  COMPONENT                                    CONFIDENCE  KIND        REFERRED TO BY                                                WHERE',
      `1      ApexClass:invoiceconstants#var:status_draft  confirmed   reads       ApexClass:invoiceservice#method:createdraft(account,decimal)  ${where}:34`,
      `1      ApexClass:invoiceconstants#var:status_paid   confirmed   reads       ApexClass:invoiceservice#method:markpaid(id)                  ${where}:22`,
      `1      CustomField:account.credit_limit__c          confirmed   reads       ApexClass:invoiceservice#method:createdraft(account,decimal)  ${where}:36`,
      `1      CustomField:account.risk_score__c            confirmed   writes      ApexClass:invoiceservice#method:createdraft(account,decimal)  ${where}:38`,
      `1      CustomField:account.tier__c                  confirmed   reads       ApexClass:invoiceservice#method:countbytier(string)           ${where}:61`,
      `1      CustomField:invoice__c.account__c            confirmed   reads       ApexClass:invoiceservice#method:countbytier(string)           ${where}:61`,
      `1      CustomField:invoice__c.amount__c             confirmed   writes      ApexClass:invoiceservice#method:createdraft(account,decimal)  ${where}:33`,
      `1      CustomField:invoice__c.due_date__c           confirmed   reads       ApexClass:invoiceservice#method:openinvoices(id)              ${where}:9`,
      `1      CustomField:invoice__c.name                  probable    reads       ApexClass:invoiceservice#method:openinvoices(id)              ${where}:9`,
      `1      CustomField:invoice__c.paid_date__c          confirmed   reads       ApexClass:invoiceservice#method:markpaid(id)                  ${where}:21`,
      `1      CustomField:invoice__c.status__c             confirmed   writes      ApexClass:invoiceservice#method:createdraft(account,decimal)  ${where}:34`,
      `1      CustomField:invoice__c.tax_rate__c           confirmed   reads       ApexClass:invoiceservice#method:raisetax(set<id>,decimal)     ${where}:53`,
      `1      CustomField:invoice__c.total__c              confirmed   reads       ApexClass:invoiceservice#method:totaldue(list<invoice__c>)    ${where}:47`,
      `1      CustomField:invoice_line__c.invoice__c       confirmed   references  ApexClass:invoiceservice#method:openinvoices(id)              ${where}:11`,
      `1      CustomField:invoice_line__c.is_billable__c   confirmed   reads       ApexClass:invoiceservice#method:openinvoices(id)              ${where}:11`,
      `1      CustomField:invoice_line__c.quantity__c      confirmed   reads       ApexClass:invoiceservice#method:openinvoices(id)              ${where}:11`,
      `1      CustomField:invoice_line__c.unit_price__c    confirmed   reads       ApexClass:invoiceservice#method:openinvoices(id)              ${where}:11`,
      `1      CustomObject:account                         confirmed   uses-type   ApexClass:invoiceservice#method:createdraft(account,decimal)  ${where}:30`,
      `1      CustomObject:invoice__c                      confirmed   reads       ApexClass:invoiceservice#method:countbytier(string)           ${where}:61`,
      `1      CustomObject:invoice_line__c                 confirmed   reads       ApexClass:invoiceservice#method:openinvoices(id)              ${where}:11`,
      '',
      'The snapshot does not hold 1 component of the answer, such as a standard field or a component of a package. What it refers to is not known.',
      '',
    ]);

    // A page is read in part: the answer holds its controller, and says what is not read of it.
    const page = (await orglens(quiet, ['impact', 'ApexPage:InvoiceList', '--outgoing'])).stdout.split('\n');
    expect(page.slice(0, 4)).toEqual([
      'What ApexPage:invoicelist (InvoiceList) refers to, in snapshot #1 of "fixture".',
      'The answer is not complete: 1 type is read only in part, and the snapshot does not hold 1 component of the answer, so what it refers to is not known. The details are below the answer.',
      'ApexPage is read only in part: what the component itself refers to may be missing from the answer.',
      '',
    ]);
    expect(page.slice(-8, -2)).toEqual([
      '',
      'Not analysed yet, or only in part. What the components of these types in the answer refer to may be missing:',
      'TYPE      LISTED  RETRIEVED  ANALYSED',
      'ApexPage  2       2          in part',
      // Only the type that is listed is said.
      'Of a Visualforce page, the merge fields and every element after the first are not read.',
      '',
    ]);
  });

  it('lists the names a component refers to that have no component, and says what the analysis did not follow', async () => {
    const dir = await fixtureWorkspace((root) => {
      withoutTheWarning(root);
      // A field that no file defines, a standard field, and a relationship that no file defines: the path
      // behind it is not followed, which is the warning.
      writeFileSync(
        join(root, OBJECTS, 'Invoice__c', 'fields', 'Guess__c.field-meta.xml'),
        '<?xml version="1.0" encoding="UTF-8"?>\n<CustomField xmlns="http://soap.sforce.com/2006/04/metadata">\n' +
          '    <fullName>Guess__c</fullName>\n    <formula>Gone__c + Amount__c + LEN(Name) + Mystery__r.Size__c</formula>\n' +
          '    <label>Guess</label>\n    <precision>16</precision>\n    <scale>2</scale>\n    <type>Number</type>\n</CustomField>\n',
      );
    });
    const shown = await orglens(dir, ['impact', 'Invoice__c.Guess__c', '--outgoing']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    const lines = shown.stdout.split('\n');
    expect(lines.slice(0, 2)).toEqual([
      'What CustomField:invoice__c.guess__c (Invoice__c.Guess__c) refers to, in snapshot #1 of "fixture".',
      'The answer is not complete: 1 warning of the analysis bears on the answer, and the snapshot does not hold 1 component of the answer, so what it refers to is not known. The details are below the answer.',
    ]);
    const guess = 'force-app/main/default/objects/Invoice__c/fields/Guess__c.field-meta.xml:4';
    expect(lines.slice(3)).toEqual([
      'It refers to 2 components, directly.',
      'The table is sorted by depth and then by component.',
      '',
      'DEPTH  COMPONENT                         CONFIDENCE  KIND   REFERRED TO BY                   WHERE',
      `1      CustomField:invoice__c.amount__c  confirmed   reads  CustomField:invoice__c.guess__c  ${guess}`,
      `1      CustomField:invoice__c.name       confirmed   reads  CustomField:invoice__c.guess__c  ${guess}`,
      '',
      '2 references name something that has no component in the snapshot:',
      'DEPTH  FROM                             KIND   TYPE         NAME        WHERE',
      `1      CustomField:invoice__c.guess__c  reads  CustomField  Gone__c     ${guess}`,
      `1      CustomField:invoice__c.guess__c  reads  CustomField  Mystery__r  ${guess}`,
      '',
      '1 warning of the analysis bears on the answer: a name was not read, a path was not followed, or a part of a file was not found. A reference may be missing for each. See: orglens coverage fixture --snapshot 1',
      '',
      'The snapshot does not hold 1 component of the answer, such as a standard field or a component of a package. What it refers to is not known.',
      '',
    ]);
    // The same as JSON, which is checked against the schema.
    const json = await orglensJson(dir, ['impact', 'Invoice__c.Guess__c', '--outgoing']);
    expect(json).toMatchObject({
      code: 0,
      ok: true,
      data: {
        direction: 'outgoing',
        unresolved: [
          { from: 'CustomField:invoice__c.guess__c', type: 'CustomField', name: 'Gone__c', depth: 1, line: 4 },
          { from: 'CustomField:invoice__c.guess__c', type: 'CustomField', name: 'Mystery__r', depth: 1, line: 4 },
        ],
        complete: false,
        mayMiss: false,
        notCovered: { notAnalysed: [], partial: [], analysisWarnings: 1, notHeld: 1 },
      },
    });
    // The path that was not followed ends in a field named Size__c, so what refers to Amount__c lacks nothing for
    // it. Nor does what refers to the object Invoice_Line__c, which has no field of that name: the path of a
    // formula ends at a field, never at an object (decision record 0074). Both answers can lack what four names in
    // texts of Apex name, of which nothing says what they are. What the object lacks besides is for the write of
    // records of an object nothing says and for two objects whose names a method is handed, warnings of the code of
    // Apex.
    expect((await orglens(dir, ['impact', 'Invoice__c.Amount__c'])).stdout.split('\n')[1]).toBe(
      'The answer is not complete: 3 types are not analysed yet, and 4 types are read only in part, and 4 warnings of the analysis bear on the answer. The details are below the answer.',
    );
    const object = (await orglens(dir, ['impact', 'CustomObject:Invoice_Line__c'])).stdout.split('\n');
    expect(object.find((line) => line.startsWith('The answer is not complete'))).toBe(
      'The answer is not complete: 3 types are not analysed yet, and 4 types are read only in part, and 7 warnings of the analysis bear on the answer. The details are below the answer.',
    );
  });

  it('counts the code that Salesforce hides on a line of its own, in a report and in an answer', async () => {
    const dir = await fixtureWorkspace((root) => {
      withoutTheWarning(root);
      const classes = join(root, 'project', 'force-app', 'main', 'default', 'classes');
      for (const name of ['Barge', 'Ferry']) {
        writeFileSync(join(classes, `${name}.cls`), '(hidden)');
        writeFileSync(
          join(classes, `${name}.cls-meta.xml`),
          '<ApexClass xmlns="http://soap.sforce.com/2006/04/metadata"><apiVersion>65.0</apiVersion></ApexClass>\n',
        );
      }
    });
    const report = await orglens(dir, ['coverage', 'fixture']);
    expect(report).toMatchObject({ code: 0, stderr: '' });
    expect(report.stdout).toContain(
      [
        '',
        'Out of reach, and no warnings: no change of the source or of orglens.toml makes OrgLens read these. --json names each of them.',
        '- Salesforce hides the code or a file of 2 components of managed packages: 2 ApexClass. What they refer to is not known or only in part, and an answer it can matter to says so.',
        '',
      ].join('\n'),
    );
    expect(report.stdout).not.toContain('APEX_NO_CODE');
    const shown = await orglens(dir, ['impact', 'Invoice__c.Amount__c']);
    expect(shown).toMatchObject({ code: 0, stderr: '' });
    expect(shown.stdout.split('\n')[1]).toBe(
      'The answer is not complete: 3 types are not analysed yet, and 4 types are read only in part, and 4 warnings of the analysis bear on the answer, and Salesforce hides the code or a file of 2 components of managed packages. The details are below the answer.',
    );
    expect(shown.stdout).toContain(
      '\n\nSalesforce hides the code or a file of 2 components of managed packages: 2 ApexClass. What they refer to is not known or only in part, so a reference may be missing. No change of the org or of OrgLens can show it. For their names, see: orglens coverage fixture --snapshot 1 --json\n',
    );
    // One of them on its own, whose answer lacks nothing else.
    const own = await orglens(dir, ['impact', 'Barge', '--outgoing']);
    expect(own.stdout.split('\n')[1]).toBe(
      'The answer is not complete: Salesforce hides the code or a file of 1 component of managed packages. The details are below the answer.',
    );
    expect(own.stdout).toContain('managed packages: 1 ApexClass. What it refers to is not known or only in part,');
    expect(await orglensJson(dir, ['impact', 'Barge', '--outgoing'])).toMatchObject({
      code: 0,
      data: {
        complete: false,
        mayMiss: false,
        notCovered: { analysisWarnings: 0, hiddenCode: [{ type: 'ApexClass', components: 1 }] },
      },
    });
  });

  it('ends with 5 when the answer may miss something of a type it covers', async () => {
    const dir = await fixtureWorkspace((root) => {
      writeFileSync(
        join(root, OBJECTS, 'Invoice__c', 'fields', 'Total__c.field-meta.xml'),
        '<CustomField xmlns="x"><label>Total',
      );
    });
    const shown = await orglens(dir, ['impact', 'Invoice__c.Amount__c']);
    expect(shown).toMatchObject({ code: 5, stderr: '' });
    const lines = shown.stdout.split('\n');
    expect(lines[1]).toBe(
      'The answer is not complete: 3 types are not analysed yet, and 4 types are read only in part, and the analysis had 1 error, and 5 of its warnings bear on the answer. The details are below the answer.',
    );
    // The 106 of the project without the field that could not be read, without the one that reads it, without the 5
    // methods that read only those, without the 3 that reach them only through calls of those methods, and without 3
    // classes and an inner class of which only such methods were found.
    expect(lines.find((line) => line.endsWith('of them directly.'))).toBe(
      '92 components refer to it, 75 of them directly.',
    );
    expect(lines.slice(-5)).toEqual([
      '',
      'The analysis had 1 error: something of an analysed type was not read. See: orglens coverage fixture --snapshot 1',
      '',
      '5 warnings of the analysis bear on the answer: a name was not read, a path was not followed, or a part of a file was not found. A reference may be missing for each. See: orglens coverage fixture --snapshot 1',
      '',
    ]);
    expect(await orglensJson(dir, ['impact', 'Invoice__c.Amount__c'])).toMatchObject({
      code: 5,
      ok: true,
      error: null,
      data: { complete: false, mayMiss: true, notCovered: { analysisErrors: 1, readErrors: 0, partial: [] } },
    });
  });

  it('ends with 5 when a folder of the source was not read', async () => {
    const dir = await fixtureWorkspace(withoutTheWarning, 'paths = ["force-app", "not-there"]\n');
    const shown = await orglens(dir, ['impact', 'Invoice__c.Amount__c']);
    expect(shown).toMatchObject({ code: 5, stderr: '' });
    const lines = shown.stdout.split('\n');
    expect(lines[1]).toBe(
      'The answer is not complete: 3 types are not analysed yet, and 4 types are read only in part, and 1 error of the reading names no type, so what is missing may be of an analysed type, and 4 warnings of the analysis bear on the answer. The details are below the answer.',
    );
    expect(lines.slice(-5)).toEqual([
      '',
      '1 error of the reading names no type: a file or a folder could not be read. See: orglens coverage fixture --snapshot 1',
      '',
      '4 warnings of the analysis bear on the answer: a name was not read, a path was not followed, or a part of a file was not found. A reference may be missing for each. See: orglens coverage fixture --snapshot 1',
      '',
    ]);
  });

  it('ends with 2 for a name that fits no component, or several', async () => {
    const dir = await fixtureWorkspace((root) => {
      // A rule with the name of a field.
      const rules = join(root, OBJECTS, 'Invoice__c', 'validationRules');
      cpSync(join(rules, 'Locked_When_Paid.validationRule-meta.xml'), join(rules, 'Amount__c.validationRule-meta.xml'));
    });
    expect(await orglens(dir, ['impact', 'Invoice__c.Nope__c'])).toEqual({
      code: 2,
      stdout: '',
      stderr:
        'error: The snapshot knows no component "Invoice__c.Nope__c".\n' +
        'hint: Name a component by its name, such as Account.Industry or InvoicePricing.round, or by its type and name, such as CustomField:Account.Industry.\n',
    });
    expect(await orglens(dir, ['impact', 'Invoice__c.Amount__c'])).toEqual({
      code: 2,
      stdout: '',
      stderr:
        `error: "Invoice__c.Amount__c" names 2 components: ${AMOUNT}, ValidationRule:invoice__c.amount__c.\n` +
        'hint: Name the one you mean by its type and its name, or by its key: CustomField:Invoice__c.Amount__c, ValidationRule:Invoice__c.Amount__c.\n',
    });
    expect(await orglensJson(dir, ['impact', 'Invoice__c.Amount__c'])).toMatchObject({
      code: 2,
      command: 'impact',
      ok: false,
      data: null,
      error: {
        code: 'COMPONENT_AMBIGUOUS',
        details: { candidates: [AMOUNT, 'ValidationRule:invoice__c.amount__c'], snapshot: 1 },
      },
    });
    // The key says which one is meant.
    expect((await orglens(dir, ['impact', AMOUNT])).code).toBe(0);
    expect(await orglensJson(dir, ['impact', 'NotAType?:x'])).toMatchObject({
      code: 2,
      error: { code: 'KEY_INVALID' },
    });
  });

  it('asks the only source of the workspace, and wants to be told which one when there are several', async () => {
    const dir = await fixtureWorkspace();
    expect((await orglens(dir, ['impact', AMOUNT, '--source', 'fixture'])).stdout).toBe(
      (await orglens(dir, ['impact', AMOUNT])).stdout,
    );
    expect(await orglens(dir, ['impact', AMOUNT, '--source', 'nowhere'])).toMatchObject({
      code: 2,
      stderr:
        'error: No source "nowhere" is declared in orglens.toml.\nhint: See the sources with: orglens source list\n',
    });
    expect((await orglens(dir, ['source', 'add', 'prod', '--kind', 'org'])).code).toBe(0);
    expect(await orglens(dir, ['impact', AMOUNT])).toEqual({
      code: 2,
      stdout: '',
      stderr:
        'error: The workspace declares 2 sources. Say which one is meant with --source <name>.\n' +
        'hint: The sources: fixture, prod\n',
    });
    expect((await orglens(dir, ['impact', AMOUNT, '--source', 'fixture'])).code).toBe(0);
    expect(await orglens(dir, ['impact', AMOUNT, '--source', 'prod'])).toMatchObject({
      code: 2,
      stderr: 'error: There is no snapshot of the source "prod" yet.\nhint: Take one with: orglens snapshot prod\n',
    });

    const empty = dirs.next();
    await orglens(empty, ['init']);
    expect(await orglens(empty, ['impact', AMOUNT])).toEqual({
      code: 2,
      stdout: '',
      stderr: 'error: The workspace declares no source.\nhint: Declare one with: orglens source add\n',
    });
  });

  it('asks the snapshot that is named', async () => {
    const dir = await fixtureWorkspace();
    expect(await orglensJson(dir, ['impact', AMOUNT, '--snapshot', '1'])).toMatchObject({
      code: 0,
      data: { snapshot: { id: 1, source: 'fixture', kind: 'git', status: 'complete' } },
    });
    expect(await orglensJson(dir, ['impact', AMOUNT, '--snapshot', '2'])).toMatchObject({
      code: 2,
      error: { code: 'SNAPSHOT_NOT_FOUND', details: { source: 'fixture', snapshot: 2 } },
    });
  });

  it('rejects a command line it cannot act on, before anything is read', async () => {
    const dir = await fixtureWorkspace();
    for (const [args, message] of [
      [['--depth', '0'], '--depth takes a whole number from 1, and "0" is not one.'],
      [['--depth', 'all'], '--depth takes a whole number from 1, and "all" is not one.'],
      [['--depth', '1.5'], '--depth takes a whole number from 1, and "1.5" is not one.'],
      [['--limit', '0'], '--limit takes a whole number from 1, and "0" is not one.'],
      [['--limit', 'ten'], '--limit takes a whole number from 1, and "ten" is not one.'],
      [['--snapshot', 'latest'], '--snapshot takes the number of a snapshot, and "latest" is not one.'],
    ] as const) {
      const usage = await orglensJson(dir, ['impact', AMOUNT, ...args]);
      expect(usage).toMatchObject({ code: 2, command: 'impact', ok: false, error: { code: 'USAGE', message } });
    }
    const tier = await orglens(dir, ['impact', AMOUNT, '--min-confidence', 'certain']);
    expect(tier).toMatchObject({ code: 2, stdout: '' });
    expect(tier.stderr).toMatch(/^error: option '--min-confidence <tier>' argument 'certain' is invalid/);
    // Without a component, the command asks about the changes between two commits, which it needs then (decision
    // record 0120).
    const nothing = await orglens(dir, ['impact']);
    expect(nothing).toMatchObject({ code: 2, stdout: '' });
    expect(nothing.stderr).toContain(
      'Name the component to ask about, or the two commits whose changes to ask about with --base and --head.',
    );
  });
});
