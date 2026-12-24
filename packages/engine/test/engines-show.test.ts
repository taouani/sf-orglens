/**
 * What is inside a component (decision record 0243), read from files that a test writes: the forms of Apex the fixture
 * project does not have, the files that cannot be shown, the values that are masked, and the lists of types that are
 * held against the Salesforce library.
 */
import { registry } from '@salesforce/source-deploy-retrieve';
import { describe, expect, it } from 'vitest';
import { buildKey, type SubComponent } from '../src/core/keys.ts';
import { PARTS } from '../src/engines/defaults.ts';
import { BUNDLES, filesOf, MIXED_CONTENT, OTHER_PARTS, showComponent } from '../src/engines/show.ts';
import type { ComponentView, ShownElement, SnapshotFiles } from '../src/engines/view.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import { xml } from './helpers/written-source.ts';

const apex = await loadApexReader();

/** A snapshot that holds the given files. */
const snapshot = (files: Readonly<Record<string, string | Uint8Array>>): SnapshotFiles => ({
  below: (folder) =>
    Object.keys(files)
      .filter((path) => path.startsWith(folder))
      .sort(),
  read: (path) => {
    const content = files[path];
    if (content === undefined) throw new Error(`no file ${path}`);
    return typeof content === 'string' ? new TextEncoder().encode(content) : content;
  },
});

const META = xml('ApexClass', '<apiVersion>65.0</apiVersion>', '<status>Active</status>');

/** Shows a class, or one of its members, from its code. */
function shownClass(
  code: string | Uint8Array,
  name = 'Shop',
  member?: { name: string; subs: SubComponent[] },
): ComponentView {
  const key = buildKey({ type: 'ApexClass', fullName: name, ...(member === undefined ? {} : { subs: member.subs }) });
  const files = { [`classes/${name}.cls`]: code, [`classes/${name}.cls-meta.xml`]: META };
  const path = member === undefined ? `classes/${name}.cls-meta.xml` : `classes/${name}.cls`;
  return showComponent({ key, name: member?.name ?? name, path }, snapshot(files), apex);
}

/** The entries of a section, each as its line, its name and the attributes that say something. */
const entries = (view: ComponentView, section: string): unknown[] =>
  (view.sections.find((one) => one.name === section)?.items ?? []).map(({ line, name, attributes }) => ({
    line,
    name,
    ...Object.fromEntries(
      Object.entries(attributes).filter(([, value]) => value !== null && !(Array.isArray(value) && value.length === 0)),
    ),
  }));

/** Shows a component of any other type from its file of metadata. */
const shownFile = (type: string, fullName: string, path: string, content: string | Uint8Array): ComponentView =>
  showComponent({ key: buildKey({ type, fullName }), name: fullName, path }, snapshot({ [path]: content }), null);

/** Elements as `name=value`, with what stands in one in brackets. */
const said = (elements: readonly ShownElement[]): string[] =>
  elements.map(({ name, value, elements: inside }) =>
    inside.length > 0 ? `${name}(${said(inside).join(' ')})` : `${name}=${String(value)}`,
  );

describe('what is inside a class', () => {
  it('gives annotations as they are written, with their arguments', () => {
    const view = shownClass(
      [
        '@IsTest(SeeAllData = true) // a note (with a bracket',
        'private class Shop {',
        "    @AuraEnabled(cacheable=true scope='it(s) \\' own') @TestVisible",
        '    private static String open(String day) { return day; }',
        '    @InvocableMethod /* one */ (',
        "        label='Close // not a note'",
        '    )',
        '    public static void shut(List<Id> ids) {}',
        '    @InvocableVariable public Id plain;',
        '}',
      ].join('\n'),
    );
    expect(view.attributes['annotations']).toEqual(['@IsTest(SeeAllData = true)']);
    expect(entries(view, 'methods')).toEqual([
      {
        line: 4,
        name: 'open',
        access: 'private',
        modifiers: ['static'],
        returns: 'String',
        parameters: [{ type: 'String', name: 'day' }],
        annotations: ["@AuraEnabled(cacheable=true scope='it(s) \\' own')", '@TestVisible'],
        lastLine: 4,
      },
      {
        line: 8,
        name: 'shut',
        access: 'public',
        modifiers: ['static'],
        returns: 'void',
        parameters: [{ type: 'List<Id>', name: 'ids' }],
        annotations: ["@InvocableMethod ( label='Close // not a note' )"],
        lastLine: 8,
      },
    ]);
    expect(entries(view, 'variables')).toEqual([
      { line: 9, name: 'plain', access: 'public', type: 'Id', annotations: ['@InvocableVariable'], lastLine: 9 },
    ]);
  });

  it('gives the accessors of a property without their code', () => {
    const view = shownClass(
      [
        'public class Shop {',
        '    public Integer both { get; set; }',
        '    public Integer half { get { return half == null ? 0 : half; } private set; }',
        "    global static String one { get { if (one == '}') { one = null; } return one; } /* no set; */ }",
        '    protected Map<String, List<Id>> two {',
        '        // get;',
        '        get;',
        '        protected set { two = value; }',
        '    }',
        '}',
      ].join('\n'),
    );
    expect(entries(view, 'properties')).toEqual([
      { line: 2, name: 'both', access: 'public', type: 'Integer', accessors: ['get', 'set'], lastLine: 2 },
      { line: 3, name: 'half', access: 'public', type: 'Integer', accessors: ['get', 'private set'], lastLine: 3 },
      {
        line: 4,
        name: 'one',
        access: 'global',
        modifiers: ['static'],
        type: 'String',
        accessors: ['get'],
        lastLine: 4,
      },
      {
        line: 5,
        name: 'two',
        access: 'protected',
        type: 'Map<String, List<Id>>',
        accessors: ['get', 'protected set'],
        lastLine: 9,
      },
    ]);
  });

  it('lists every member in the section of its kind, in the order of the file', () => {
    const view = shownClass(
      [
        'public abstract inherited sharing class Shop extends Place implements Comparable, Database.Batchable<SObject> {',
        '    static { first = 1; }',
        '    static Integer first, second = 2;',
        '    { third = 3; }',
        '    transient Integer third;',
        '    static { second = 4; }',
        '    public Shop() { this(null); }',
        '    public Shop(Id[] ids) {}',
        '    abstract Integer count();',
        '    public virtual override String toString() { return null; }',
        '    interface Shelf extends Iterable<Id> { Integer size(); }',
        '    enum Size { SMALL, LARGE }',
        '    without sharing virtual class Box { Integer width; Integer area(Integer depth) { return width * depth; } }',
        '}',
      ].join('\n'),
    );
    expect(view.attributes).toEqual({
      kind: 'class',
      access: 'public',
      modifiers: ['abstract'],
      sharing: 'inherited',
      extends: ['Place'],
      implements: ['Comparable', 'Database.Batchable<SObject>'],
      annotations: [],
      apiVersion: '65.0',
      status: 'Active',
    });
    expect(view.sections.map((section) => section.name)).toEqual([
      'variables',
      'properties',
      'constructors',
      'methods',
      'initializers',
      'types',
    ]);
    expect(entries(view, 'variables')).toEqual([
      { line: 3, name: 'first', modifiers: ['static'], type: 'Integer', lastLine: 3 },
      { line: 3, name: 'second', modifiers: ['static'], type: 'Integer', lastLine: 3 },
      { line: 5, name: 'third', modifiers: ['transient'], type: 'Integer', lastLine: 5 },
    ]);
    expect(entries(view, 'properties')).toEqual([]);
    expect(entries(view, 'constructors')).toEqual([
      { line: 7, name: 'Shop', access: 'public', lastLine: 7 },
      { line: 8, name: 'Shop', access: 'public', parameters: [{ type: 'Id[]', name: 'ids' }], lastLine: 8 },
    ]);
    expect(entries(view, 'methods')).toEqual([
      { line: 9, name: 'count', modifiers: ['abstract'], returns: 'Integer', lastLine: 9 },
      {
        line: 10,
        name: 'toString',
        access: 'public',
        modifiers: ['virtual', 'override'],
        returns: 'String',
        lastLine: 10,
      },
    ]);
    // The blocks of one kind run as one, so they are one component of the snapshot.
    expect(entries(view, 'initializers')).toEqual([
      { line: 2, name: 'static {}', modifiers: ['static'], blocks: 2, lastLine: 6 },
      { line: 4, name: '{}', blocks: 1, lastLine: 4 },
    ]);
    const none = { variables: 0, properties: 0, constructors: 0, methods: 0, initializers: 0, types: 0 };
    expect(entries(view, 'types')).toEqual([
      {
        line: 11,
        name: 'Shelf',
        kind: 'interface',
        extends: ['Iterable<Id>'],
        holds: { ...none, methods: 1 },
        lastLine: 11,
      },
      {
        line: 12,
        name: 'Size',
        kind: 'enum',
        values: ['SMALL', 'LARGE'],
        holds: none,
        lastLine: 12,
      },
      {
        line: 13,
        name: 'Box',
        modifiers: ['virtual'],
        kind: 'class',
        sharing: 'without',
        holds: { ...none, variables: 1, methods: 1 },
        lastLine: 13,
      },
    ]);
  });

  it('shows a member alone, and an inner class with its members', () => {
    const code =
      'public class Shop {\n    class Box {\n        Integer width;\n        void fill(Integer by) {}\n    }\n}\n';
    const box = shownClass(code, 'Shop', { name: 'Shop.Box', subs: [{ kind: 'inner', name: 'Box' }] });
    expect(box).toMatchObject({ file: 'classes/Shop.cls', line: 2, notShown: null, elements: [] });
    expect(box.attributes).toMatchObject({ kind: 'class', lastLine: 5 });
    expect(box.attributes).not.toHaveProperty('apiVersion');
    expect(entries(box, 'variables')).toEqual([{ line: 3, name: 'width', type: 'Integer', lastLine: 3 }]);
    expect(box.sections.flatMap((section) => section.items.map((item) => item.key))).toEqual([
      'ApexClass:shop#inner:box/var:width',
      'ApexClass:shop#inner:box/method:fill(integer)',
    ]);

    const fill = shownClass(code, 'Shop', {
      name: 'Shop.Box.fill(Integer)',
      subs: [
        { kind: 'inner', name: 'Box' },
        { kind: 'method', name: 'fill(Integer)' },
      ],
    });
    expect(fill).toMatchObject({ line: 4, sections: [], elements: [], notShown: null });
    expect(fill.attributes).toMatchObject({ returns: 'void', parameters: [{ type: 'Integer', name: 'by' }] });
  });

  it('shows what the file of metadata says beside the version and the status', () => {
    const meta = xml(
      'ApexClass',
      '<apiVersion>65.0</apiVersion>',
      '<packageVersions><majorNumber>1</majorNumber><minorNumber>2</minorNumber><namespace>acme</namespace></packageVersions>',
      '<status>Active</status>',
    );
    const files = snapshot({ 'classes/Shop.cls': 'class Shop {}', 'classes/Shop.cls-meta.xml': meta });
    const view = showComponent(
      { key: buildKey({ type: 'ApexClass', fullName: 'Shop' }), name: 'Shop', path: 'classes/Shop.cls-meta.xml' },
      files,
      apex,
    );
    expect(said(view.elements)).toEqual(['packageVersions(majorNumber=1 minorNumber=2 namespace=acme)']);
  });
});

describe('a class whose code cannot be shown', () => {
  const only = (files: Record<string, string>): ComponentView =>
    showComponent(
      { key: buildKey({ type: 'ApexClass', fullName: 'Shop' }), name: 'Shop', path: 'classes/Shop.cls-meta.xml' },
      snapshot(files),
      apex,
    );

  it('says that Salesforce hides the code of a managed package, and shows its metadata', () => {
    const view = shownClass('(hidden)');
    expect(view.notShown).toEqual({
      reason: 'code-hidden',
      message:
        'Salesforce hides the code of this class, as it does for a managed package: classes/Shop.cls holds "(hidden)" in its place.',
    });
    expect(view.attributes).toEqual({ apiVersion: '65.0', status: 'Active' });
    // The sections are there and empty, so that a program finds the same ones for every class.
    expect(view.sections).toHaveLength(6);
    expect(view.sections.every((section) => section.items.length === 0)).toBe(true);
  });

  it('says that the snapshot holds no code', () => {
    expect(only({ 'classes/Shop.cls-meta.xml': META }).notShown).toEqual({
      reason: 'code-missing',
      message: 'The snapshot holds classes/Shop.cls-meta.xml and no file with the code of the class.',
    });
  });

  it('says where the parser stops', () => {
    const view = shownClass('public class Shop {\n    void open( {}\n}\n');
    expect(view).toMatchObject({ line: 2, notShown: { reason: 'not-read' } });
    expect(view.notShown?.message).toMatch(/^classes\/Shop\.cls, line 2, column \d+: .+ The parser of Apex cannot/);
  });

  it('says that the code is not text', () => {
    expect(shownClass(Uint8Array.from([0xff, 0xfe, 0x00])).notShown).toEqual({
      reason: 'not-read',
      message: 'classes/Shop.cls is not text in UTF-8.',
    });
  });

  it('says that the file holds no member of the name', () => {
    const view = shownClass('class Shop {}', 'Shop', {
      name: 'Shop.open()',
      subs: [{ kind: 'method', name: 'open()' }],
    });
    expect(view.notShown).toMatchObject({ reason: 'not-found' });
  });
});

describe('what the file of a component of any other type says', () => {
  it('gives every element with its line and its text', () => {
    const view = shownFile(
      'CustomTab',
      'Shop',
      'tabs/Shop.tab-meta.xml',
      xml(
        'CustomTab',
        '<label>A &amp; B</label>',
        '<empty/>',
        '<none xsi:nil="true"/>',
        '<deep><er>1</er><er>2</er></deep>',
      ).replace('<CustomTab ', '<CustomTab xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '),
    );
    expect(view).toMatchObject({
      file: 'tabs/Shop.tab-meta.xml',
      line: 2,
      notShown: null,
      attributes: {},
      sections: [],
    });
    expect(said(view.elements)).toEqual(['label=A & B', 'empty=', 'none=null', 'deep(er=1 er=2)']);
    expect(view.elements.map((element) => element.line)).toEqual([3, 4, 5, 6]);
  });

  it('shows of a part of another component its own entry', () => {
    const labels = xml(
      'CustomLabels',
      '<labels><fullName>One</fullName><value>1</value></labels>',
      '<labels><fullName>Two</fullName><value>2</value></labels>',
    );
    const path = 'labels/CustomLabels.labels-meta.xml';
    const two = shownFile('CustomLabel', 'Two', path, labels);
    expect(two).toMatchObject({ line: 4, files: [path], notShown: null });
    expect(said(two.elements)).toEqual(['fullName=Two', 'value=2']);
    expect(shownFile('CustomLabel', 'Three', path, labels).notShown).toEqual({
      reason: 'not-found',
      message: `${path} holds no CustomLabel of the name Three.`,
    });

    // A part whose name has that of its parent in front, in the file of an object as an org hands it out.
    const object = xml(
      'CustomObject',
      '<fields><fullName>Name</fullName></fields>',
      '<fields><fullName>Colour__c</fullName><type>Text</type></fields>',
    );
    const colour = shownFile('CustomField', 'Shop__c.Colour__c', 'objects/Shop__c.object', object);
    expect(said(colour.elements)).toEqual(['fullName=Colour__c', 'type=Text']);
  });

  it('masks the values that are named like a secret', () => {
    const values = (field: string, value: string): string =>
      `<values><field>${field}</field><value xsi:type="xsd:string">${value}</value></values>`;
    const view = shownFile(
      'CustomMetadata',
      'Shop.Main',
      'customMetadata/Shop.Main.md-meta.xml',
      xml(
        'CustomMetadata',
        '<label>Main</label>',
        values('Api_Token__c', 'abc123'),
        values('Client_Secret__c', ''),
        values('Password_Length__c', '12'),
        values('Colour__c', 'red'),
        '<consumerSecret>xyz</consumerSecret>',
        '<parameters><parameterName>Password</parameterName><parameterValue>hunter2</parameterValue></parameters>',
        '<inputs><name>accessToken</name><value><stringValue>abc</stringValue></value></inputs>',
        '<inputs><name>accessToken</name><value><elementReference>varToken</elementReference></value></inputs>',
      ).replace('<CustomMetadata ', '<CustomMetadata xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '),
    );
    expect(said(view.elements)).toEqual([
      'label=Main',
      'values(field=Api_Token__c value=[REDACTED])',
      'values(field=Client_Secret__c value=)',
      // A number is no secret, and says how long one has to be.
      'values(field=Password_Length__c value=12)',
      'values(field=Colour__c value=red)',
      'consumerSecret=[REDACTED]',
      'parameters(parameterName=Password parameterValue=[REDACTED])',
      'inputs(name=accessToken value(stringValue=[REDACTED]))',
      'inputs(name=accessToken value(elementReference=varToken))',
    ]);
  });

  it('says why a file is not shown', () => {
    const broken = shownFile('CustomTab', 'Shop', 'tabs/Shop.tab-meta.xml', '<CustomTab>\n<label></CustomTab>');
    expect(broken).toMatchObject({ files: ['tabs/Shop.tab-meta.xml'], notShown: { reason: 'not-read' } });
    expect(broken.notShown?.message).toMatch(/^tabs\/Shop\.tab-meta\.xml, line 2: /);
    expect(shownFile('DigitalExperience', 'site/Shop.page/home', 'sites/home/_meta.json', '{"a": 1}').notShown).toEqual(
      {
        reason: 'not-read',
        message: 'sites/home/_meta.json is not XML, so what it holds is not shown.',
      },
    );
  });

  it('says that no file defines a component', () => {
    const key = buildKey({ type: 'CustomObject', fullName: 'Account' });
    const view = showComponent({ key, name: null, path: null }, snapshot({}), null);
    expect(view).toMatchObject({ file: null, line: null, files: [], notShown: { reason: 'not-held' } });
  });
});

describe('the files of a component', () => {
  const paths = [
    'aura/shop/shop.cmp',
    'aura/shop/shop.cmp-meta.xml',
    'aura/shopping/shopping.cmp',
    'classes/Shop.cls',
    'classes/Shop.cls-meta.xml',
    'classes/ShopTest.cls',
    'lwc/shop/__tests__/shop.test.js',
    'lwc/shop/shop.js',
    'lwc/shop/shop.js-meta.xml',
    'sites/shop/home/_meta.json',
    'sites/shop/home/content.json',
    'staticresources/logo.png',
    'staticresources/logo.resource-meta.xml',
    'staticresources/logo2.png',
    'staticresources/pack.resource-meta.xml',
    'staticresources/pack/a/b.js',
    'staticresources/pack/c.css',
    'staticresources/packer/d.css',
  ];
  const below = (folder: string): string[] => paths.filter((path) => path.startsWith(folder));

  it.each([
    ['ApexClass', 'Shop', 'classes/Shop.cls-meta.xml', ['classes/Shop.cls', 'classes/Shop.cls-meta.xml']],
    [
      'AuraDefinitionBundle',
      'shop',
      'aura/shop/shop.cmp-meta.xml',
      ['aura/shop/shop.cmp', 'aura/shop/shop.cmp-meta.xml'],
    ],
    [
      'LightningComponentBundle',
      'shop',
      'lwc/shop/shop.js-meta.xml',
      ['lwc/shop/__tests__/shop.test.js', 'lwc/shop/shop.js', 'lwc/shop/shop.js-meta.xml'],
    ],
    [
      'DigitalExperience',
      'site/shop.page/home',
      'sites/shop/home/_meta.json',
      ['sites/shop/home/_meta.json', 'sites/shop/home/content.json'],
    ],
    [
      'StaticResource',
      'logo',
      'staticresources/logo.resource-meta.xml',
      ['staticresources/logo.png', 'staticresources/logo.resource-meta.xml'],
    ],
    [
      'StaticResource',
      'pack',
      'staticresources/pack.resource-meta.xml',
      ['staticresources/pack.resource-meta.xml', 'staticresources/pack/a/b.js', 'staticresources/pack/c.css'],
    ],
    // As an org hands it out, without an ending of a file of metadata.
    ['CustomTab', 'Shop', 'tabs/Shop.tab', ['tabs/Shop.tab']],
  ])('are those of the %s %s', (type, name, path, files) => {
    expect(filesOf(type, name, path, { below })).toEqual(files);
  });
});

describe('the lists of types', () => {
  const types = Object.values(registry.types);

  it('know every type whose component is a folder', () => {
    const bundles = types.filter((type) => type.strategies?.adapter === 'bundle').map((type) => type.name);
    // The content of an enhanced site is a folder too, below the bundle of the site.
    expect([...BUNDLES].sort()).toEqual([...bundles, 'DigitalExperience'].sort());
  });

  it('know every type whose content has any name', () => {
    const mixed = types.filter((type) => type.strategies?.adapter === 'mixedContent').map((type) => type.name);
    expect([...MIXED_CONTENT].sort()).toEqual(mixed.sort());
  });

  it('know the element of every type that stands in the file of another', () => {
    const children = types.flatMap((type) =>
      Object.values(type.children?.types ?? {}).map((child) => ({ type: type.name, child })),
    );
    // The parts of an object and of its translation have files of their own in the source format, so the library names
    // no element for them. The folder of each has the name of its element.
    const known = children.filter(
      ({ type, child }) => child.xmlElementName !== undefined || type.startsWith('CustomObject'),
    );
    const listed = [PARTS, OTHER_PARTS].flatMap((table) =>
      Object.entries(table).flatMap(([type, parts]) =>
        Object.entries(parts).map(([element, part]) => `${type}.${element} ${part}`),
      ),
    );
    expect(listed.sort()).toEqual(
      known.map(({ type, child }) => `${type}.${child.xmlElementName ?? child.directoryName} ${child.name}`).sort(),
    );

    // The library does not find these in the file of another. A new one here has to be looked at.
    const others = children.filter((one) => !known.includes(one)).map(({ child }) => child.name);
    expect(others.sort()).toEqual([
      'BotVersion',
      'DigitalExperience',
      'FormSection',
      'ManagedTopic',
      'MktDataTranField',
      'WorkSkillRoutingAttribute',
      'extDataTranFieldTemplate',
    ]);
  });
});
