/**
 * What a file means, and where two files differ in what they mean (decision records 0103 and 0113), with the table of
 * what Salesforce writes where a file gives nothing: each line of the table explains what it says, and only that.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULTS,
  FORMULAS,
  OUTSIDE,
  PARTS,
  pathMatches,
  SETS,
  type DefaultLine,
  type SetLine,
} from '../src/engines/defaults.ts';
import {
  compareFiles,
  differ,
  fileMeaning,
  recordTypeContext,
  type Difference,
  type SideContext,
} from '../src/engines/meaning.ts';
import { OBJECT_PARTS } from '../src/extraction/analyse.ts';

const bytes = (text: string): Uint8Array => Buffer.from(text);
const ROOT = join(import.meta.dirname, '..', '..', '..');
/** Where two files differ, the second held against the first. */
const compare = (
  path: string,
  first: string,
  second: string,
  sides: { first?: SideContext; second?: SideContext } = {},
): Difference[] => compareFiles(fileMeaning(path, bytes(first)), fileMeaning(path, bytes(second)), sides);
/** The differences in short: where, how, and the element of the line that explains it. */
const briefly = (differences: readonly Difference[]): string[] =>
  differences.map(
    (one) =>
      `${one.type} ${one.at} ${one.change}${one.explained === null ? '' : ` explained by ${one.explained.element}`}` +
      (one.mayBeDefault ? ' may be a default' : ''),
  );
const META = 'xmlns="http://soap.sforce.com/2006/04/metadata"';
const NIL = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';
const field = (inner: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<CustomField ${META}>\n    <fullName>A__c</fullName>\n${inner}</CustomField>\n`;

describe('what a file that is no XML means', () => {
  it('is its text with every line end one LF and without the line ends at its end', () => {
    expect(compare('classes/A.cls', 'class A {\n}\n', 'class A {\r\n}')).toEqual([]);
    expect(compare('classes/A.cls', 'class A {\n}\n\n\n', 'class A {\r}')).toEqual([]);
  });

  it('differs as a whole where the text differs, white space at the end of a line too', () => {
    expect(compare('classes/A.cls', 'class A {\n}\n', 'class A { \n}\n')).toEqual([
      {
        type: '',
        at: '',
        element: '',
        change: 'changed',
        first: 'class A {\n}',
        second: 'class A { \n}',
        explained: null,
        mayBeDefault: false,
      },
    ]);
  });

  it('leaves out a byte order mark', () => {
    expect(compare('classes/A.cls', '\uFEFFclass A {\n}\n', 'class A {\n}')).toEqual([]);
    expect(compare('a-meta.xml', '\uFEFF<a><b>1</b></a>', '<a><b>1</b></a>')).toEqual([]);
  });

  it('is its bytes where it is not UTF-8, and where XML cannot be read', () => {
    const latin = new Uint8Array([0x63, 0xe9]);
    expect(fileMeaning('email/a.email', latin)).toEqual({ form: 'bytes', bytes: latin });
    expect(fileMeaning('a-meta.xml', bytes('<a><b></a>')).form).toBe('bytes');
    expect(fileMeaning('objects/X__c.object', bytes(`<CustomObject ${META}><label>`)).form).toBe('bytes');
    expect(compareFiles(fileMeaning('a-meta.xml', bytes('<a>')), fileMeaning('a-meta.xml', bytes('<a>')))).toEqual([]);
    expect(
      briefly(compareFiles(fileMeaning('a-meta.xml', bytes('<a>')), fileMeaning('a-meta.xml', bytes('<b>')))),
    ).toEqual(['  changed']);
    expect(briefly(compare('a-meta.xml', '<a/>', '<b/>'))).toEqual(['a  changed']);
  });

  it('is its bytes where it is no metadata, such as the content of a static resource or a document', () => {
    const swapped = compare('staticresources/R.resource', '<a><b>1</b><c>2</c></a>', '<a><c>2</c><b>1</b></a>');
    expect(briefly(swapped)).toEqual(['  changed']);
    expect(briefly(compare('staticresources/R.xml', '<a><b>1</b></a>', '<a> <b>1</b></a>'))).toEqual(['  changed']);
    expect(briefly(compare('documents/D/notes.txt', 'x\n', 'x\n\n\n'))).toEqual(['  changed']);
    expect(compare('documents/D/notes.txt', 'x\n', 'x\n')).toEqual([]);
    // A file of the format of the Metadata API is metadata by the namespace of its first element.
    expect(fileMeaning('objects/X__c.object', bytes(`<CustomObject ${META}/>`)).form).toBe('xml');
    expect(fileMeaning('objects/X__c.object', bytes('<CustomObject/>')).form).toBe('bytes');
    expect(fileMeaning('objects/X__c/X__c.object-meta.xml', bytes('<CustomObject/>')).form).toBe('xml');
  });
});

describe('what a file of XML means', () => {
  it('leaves out how a character is written, white space around texts and between elements, and comments', () => {
    expect(
      compare(
        'objects/X__c/fields/A__c.field-meta.xml',
        field('    <formula>IF(a, \'b\', "c")</formula>\n    <label>A</label>\n'),
        `<CustomField ${META}><!-- a comment --><fullName> A__c </fullName><formula>IF(a, &apos;b&apos;, &quot;c&quot;)</formula>` +
          '<label><![CDATA[A]]></label></CustomField>',
      ),
    ).toEqual([]);
  });

  it('means by an "&" that starts no reference what "&amp;" means in its place (decision record 0213)', () => {
    const path = 'objects/X__c/fields/A__c.field-meta.xml';
    expect(
      compare(
        path,
        field('    <label>Wick & Taper &nbsp;</label>\n'),
        field('    <label>Wick &amp; Taper &amp;nbsp;</label>\n'),
      ),
    ).toEqual([]);
    expect(
      briefly(compare(path, field('    <label>Wick & Taper</label>\n'), field('    <label>Wick Taper</label>\n'))),
    ).toEqual(['CustomField label changed']);
  });

  it('leaves out the namespace and the order of elements of different names', () => {
    expect(compare('a-meta.xml', `<a ${META}><b>1</b><c>2</c></a>`, '<a><c>2</c><b>1</b></a>')).toEqual([]);
  });

  it('keeps the order of the entries of a list, and of a set it does not', () => {
    expect(briefly(compare('a-meta.xml', '<a><b>1</b><b>2</b></a>', '<a><b>2</b><b>1</b></a>'))).toEqual(['a b order']);
    const profile = (first: string, second: string): string =>
      `<Profile><classAccesses><apexClass>${first}</apexClass><enabled>true</enabled></classAccesses>` +
      `<classAccesses><apexClass>${second}</apexClass><enabled>true</enabled></classAccesses></Profile>`;
    expect(compare('profiles/P.profile-meta.xml', profile('A', 'B'), profile('B', 'A'))).toEqual([]);
    const group = (first: string, second: string): string =>
      `<PermissionSetGroup><permissionSets>${first}</permissionSets><permissionSets>${second}</permissionSets></PermissionSetGroup>`;
    expect(compare('a-meta.xml', group('A', 'B'), group('B', 'A'))).toEqual([]);
  });

  it('matches the entries of a list by their names, and says where one is new or gone', () => {
    const flow = (decisions: string): string => `<Flow>${decisions}</Flow>`;
    const decision = (name: string, label: string): string =>
      `<decisions><name>${name}</name><label>${label}</label></decisions>`;
    expect(
      briefly(
        compare(
          'flows/F.flow-meta.xml',
          flow(decision('One', 'One') + decision('Two', 'Two')),
          flow(decision('Two', 'Second') + decision('Three', 'Three') + decision('One', 'One')),
        ),
      ),
    ).toEqual(['Flow decisions[Two]/label changed', 'Flow decisions[Three] added', 'Flow decisions order']);
    const [changed] = compare('flows/F.flow-meta.xml', flow(decision('One', 'One')), flow(decision('One', 'First')));
    expect(changed).toEqual({
      type: 'Flow',
      at: 'decisions[One]/label',
      element: 'decisions/label',
      change: 'changed',
      first: 'One',
      second: 'First',
      explained: null,
      mayBeDefault: false,
    });
  });

  it('matches the entries without names by what they hold, and the others in their order', () => {
    const rule = (conditions: string): string => `<a>${conditions}</a>`;
    const condition = (field: string, value: string): string =>
      `<conditions><field>${field}</field><value>${value}</value></conditions>`;
    expect(
      briefly(
        compare(
          'a-meta.xml',
          rule(condition('A', '1') + condition('B', '2') + condition('C', '3')),
          rule(condition('A', '1') + condition('B', '9') + condition('C', '3') + condition('D', '4')),
        ),
      ),
    ).toEqual(['a conditions[2]/value changed', 'a conditions[4] added may be a default']);
    // Where a name stands twice, the entries are matched by what they hold.
    const twice = (one: string, other: string): string =>
      `<a><b><name>X</name><v>${one}</v></b><b><name>X</name><v>${other}</v></b></a>`;
    expect(briefly(compare('a-meta.xml', twice('1', '2'), twice('2', '1')))).toEqual(['a b order']);
    // The pairs left over count for the order as the others do.
    const values = (...texts: string[]): string => `<a>${texts.map((text) => `<b><c>${text}</c></b>`).join('')}</a>`;
    expect(briefly(compare('a-meta.xml', values('1', '2', '3'), values('2', '9', '3')))).toEqual([
      'a b[1]/c changed',
      'a b order',
    ]);
  });

  it('matches one entry on each side by its name, where both have one', () => {
    const object = (name: string): string =>
      `<CustomObject ${META}><label>X</label><fields><fullName>${name}</fullName><label>L</label></fields></CustomObject>`;
    expect(briefly(compare('objects/X__c.object', object('A__c'), object('B__c')))).toEqual([
      'CustomField fields[A__c] removed',
      'CustomField fields[B__c] added',
    ]);
    // An entry that a set names by another element names a component. The table knows what such an entry holds where
    // Salesforce writes it, and one that gives something is no default.
    const profile = (name: string): string =>
      `<Profile><fieldPermissions><field>${name}</field><readable>true</readable></fieldPermissions></Profile>`;
    expect(briefly(compare('profiles/P.profile-meta.xml', profile('X.A__c'), profile('X.B__c')))).toEqual([
      'Profile fieldPermissions[X.A__c] removed',
      'Profile fieldPermissions[X.B__c] added',
    ]);
  });

  it('gives an entry without a name its place in the list of its file, defaults among them', () => {
    const record = (...values: string[]): string =>
      `<CustomMetadata ${NIL}><label>R</label>${values.join('')}</CustomMetadata>`;
    const nil = '<values><field>A__c</field><value xsi:nil="true"/></values>';
    const value = (text: string): string => `<values><field>B__c</field><value>${text}</value></values>`;
    expect(briefly(compare('customMetadata/T.R.md-meta.xml', record(nil, value('1')), record(value('2'))))).toEqual([
      'CustomMetadata values removed explained by values',
      'CustomMetadata values[2]/value changed',
    ]);
  });

  it('says where entries that mean the same differ by defaults the table explains', () => {
    const flow = (inner: string): string => `<Flow><foo><x>2</x>${inner}</foo><foo><x>3</x></foo></Flow>`;
    expect(briefly(compare('flows/F.flow-meta.xml', flow('<filterLogic>and</filterLogic>'), flow('')))).toEqual([
      'Flow foo[1]/filterLogic removed explained by **/filterLogic',
    ]);
    // An element with attributes and nothing in it means the same as one that holds only defaults.
    expect(
      compare(
        'flows/F.flow-meta.xml',
        '<Flow><foo x="1"/></Flow>',
        '<Flow><foo x="1"><filterLogic>and</filterLogic></foo></Flow>',
      ),
    ).toEqual([]);
  });

  it('says that an element only one side has may be a default where no line of the table knows it', () => {
    const [added] = compare('a-meta.xml', '<a><b>1</b></a>', '<a><b>1</b><c>2</c></a>');
    expect(added).toEqual({
      type: 'a',
      at: 'c',
      element: 'c',
      change: 'added',
      first: null,
      second: '2',
      explained: null,
      mayBeDefault: true,
    });
    // A line knows the element, and the value is not the default.
    expect(
      briefly(
        compare('objects/X__c/fields/A__c.field-meta.xml', field(''), field('<trackTrending>true</trackTrending>')),
      ),
    ).toEqual(['CustomField trackTrending added']);
    expect(
      briefly(
        compare(
          'objects/X__c/fields/A__c.field-meta.xml',
          field('<trackTrending>false</trackTrending>'),
          field('<trackTrending>true</trackTrending>'),
        ),
      ),
    ).toEqual(['CustomField trackTrending changed']);
  });

  it('gives an element of a component inside the file of another the type of that component', () => {
    const object = (inner: string): string =>
      `<CustomObject ${META}><label>X</label><fields><fullName>A__c</fullName>${inner}</fields></CustomObject>`;
    const differences = compare('objects/X__c.object', object(''), object('<trackTrending>false</trackTrending>'));
    expect(briefly(differences)).toEqual(['CustomField fields[A__c]/trackTrending added explained by trackTrending']);
    expect(differences[0]?.element).toBe('fields/trackTrending');
    expect(differ(differences)).toBe(false);
    const workflow = (active: string): string =>
      `<Workflow><rules><fullName>R</fullName><active>${active}</active></rules></Workflow>`;
    expect(briefly(compare('workflows/X__c.workflow-meta.xml', workflow('true'), workflow('false')))).toEqual([
      'WorkflowRule rules[R]/active changed',
    ]);
    const labels = (value: string): string =>
      `<CustomLabels><labels><fullName>L</fullName><value>${value}</value></labels></CustomLabels>`;
    expect(briefly(compare('labels/CustomLabels.labels-meta.xml', labels('A'), labels('B')))).toEqual([
      'CustomLabel labels[L]/value changed',
    ]);
  });

  it('takes the values of an element as XML, with its children by their names, where they differ', () => {
    expect(compare('a-meta.xml', '<a><b><c>1</c><d>2</d></b></a>', '<a><b>text</b></a>')).toEqual([
      {
        type: 'a',
        at: 'b',
        element: 'b',
        change: 'changed',
        first: '<b><c>1</c><d>2</d></b>',
        second: '<b>text</b>',
        explained: null,
        mayBeDefault: false,
      },
    ]);
    expect(briefly(compare('a-meta.xml', '<a><b x="1">t</b></a>', '<a><b x="2">t</b></a>'))).toEqual(['a b changed']);
    expect(compare('a-meta.xml', '<a><b x="1">t</b></a>', '<a><b x="1">t</b></a>')).toEqual([]);
  });
});

/**
 * Two files of the type of a line: one without the element and one with it, holding the value of the line, or another
 * value where `other` is true. A name `**` of the element stands for none. `sameAs` and `after` get the element they
 * need beside, in both files.
 */
function filesOf(
  line: DefaultLine,
  other = false,
): { readonly without: string; readonly with: string; readonly path: string } {
  const names = line.element.split('/').filter((name) => name !== '**');
  const value = line.value;
  let leaf: string;
  let beside = '';
  // What the component has to be, for a line that explains any text where it is so.
  let top = '';
  if ('text' in value) leaf = other ? (value.text === 'false' ? 'true' : 'Other') : value.text;
  else if ('empty' in value) leaf = other ? '<x>1</x>' : '';
  else if ('sameAs' in value) {
    leaf = other ? 'Other' : 'Same';
    beside = `<${value.sameAs}>Same</${value.sameAs}>`;
  } else if ('after' in value) {
    const [on = '', text = ''] = Object.entries(value.texts)[0] ?? [];
    leaf = other ? 'Other' : text;
    beside = `<${value.after}>${on}</${value.after}>`;
  } else if ('with' in value) {
    leaf = value.only
      .map((name) => {
        const text = value.with[name];
        if (text === null) return other ? `<${name}>Other</${name}>` : `<${name} xsi:nil="true"/>`;
        return `<${name}>${text === undefined ? 'X' : other ? 'Other' : text}</${name}>`;
      })
      .join('');
  } else if ('nothing' in value) {
    leaf = `<${value.key}>A</${value.key}><enabled>${String(other)}</enabled>`;
  } else if ('anyWhere' in value) {
    leaf = '1';
    if (!other) {
      top =
        value.anyWhere === 'autoLayout'
          ? '<processMetadataValues><name>CanvasMode</name><value><stringValue>AUTO_LAYOUT_CANVAS</stringValue></value></processMetadataValues>'
          : '<formula>A__c + B__c</formula>';
    }
  } else if ('names' in value) {
    throw new Error('A line of OUTSIDE is not in the table of defaults.');
  } else {
    leaf = `<picklist>Status__c</picklist><values><fullName>Open</fullName><default>${String(other)}</default></values>`;
  }
  const last = names.length - 1;
  const nested = (inner: string, upTo: number): string =>
    names.slice(0, upTo).reduceRight((held, name, index) => {
      const around = index === upTo - 1 ? beside : '';
      return `<${name}>${held}${around}</${name}>`;
    }, inner);
  const element = `<${names[last] ?? ''}>${leaf}</${names[last] ?? ''}>`;
  const root = (inner: string): string =>
    `<${line.type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><fullName>X</fullName>${top}${inner}</${line.type}>`;
  // Where nothing has to stand beside it, the elements around it are not there either.
  const withIt = names.length === 1 ? beside + element : nested(element, last);
  const withoutIt = beside === '' ? '' : names.length === 1 ? beside : nested('', last);
  return {
    path: line.type === 'RecordType' ? 'objects/X__c/recordTypes/R.recordType-meta.xml' : 'a-meta.xml',
    without: root(withoutIt),
    with: root(withIt),
  };
}

describe('the table of what Salesforce writes where a file gives nothing', () => {
  const statuses: SideContext = { picklistValues: (name) => (name === 'Status__c' ? ['Open'] : null) };

  it.each(DEFAULTS.map((line) => [`${line.type} ${line.element}`, line] as const))(
    'explains %s, whichever side has it',
    (_, line) => {
      const files = filesOf(line);
      const sides = { first: statuses, second: statuses };
      const added = compare(files.path, files.without, files.with, sides);
      expect(added.map((one) => [one.change, one.explained])).toEqual([['added', line]]);
      const removed = compare(files.path, files.with, files.without, sides);
      expect(removed.map((one) => [one.change, one.explained])).toEqual([['removed', line]]);
      expect(compare(files.path, files.with, files.with, sides)).toEqual([]);
    },
  );

  it.each(DEFAULTS.map((line) => [`${line.type} ${line.element}`, line] as const))(
    'does not explain %s with another value',
    (_, line) => {
      const files = filesOf(line, true);
      const sides = { first: statuses, second: statuses };
      const added = compare(files.path, files.without, files.with, sides);
      expect(added.length).toBeGreaterThan(0);
      expect(added.map((one) => one.explained)).toEqual(added.map(() => null));
    },
  );

  it.each(DEFAULTS.map((line) => [`${line.type} ${line.element}`, line] as const))(
    'says where the org showed that it writes %s',
    (_, line) => {
      const [path = '', section = ''] = line.source.split('#');
      expect(path).toMatch(/^docs\/research\/phase-\d+\/real-org\.md$/);
      const note = readFileSync(join(ROOT, path), 'utf8');
      expect(note).toContain(`\n## ${section}. `);
      expect(line.confirmedBy === null || (Number.isInteger(line.confirmedBy) && line.confirmedBy > 0)).toBe(true);
    },
  );

  it('does not explain another value, more elements in an entry, or a value that does not follow its element', () => {
    const path = 'objects/X__c/X__c.object-meta.xml';
    const object = (inner: string): string => `<CustomObject><label>X</label>${inner}</CustomObject>`;
    expect(briefly(compare(path, object(''), object('<enableSearch>true</enableSearch>')))).toEqual([
      'CustomObject enableSearch added',
    ]);
    const override = (inner: string): string =>
      object(`<actionOverrides><actionName>View</actionName>${inner}</actionOverrides>`);
    expect(briefly(compare(path, object(''), override('<type>Default</type>')))).toEqual([
      'CustomObject actionOverrides added explained by actionOverrides',
    ]);
    expect(briefly(compare(path, object(''), override('<content>Page</content><type>Visualforce</type>')))).toEqual([
      'CustomObject actionOverrides added',
    ]);
    expect(briefly(compare(path, object(''), override('<comment>A</comment><type>Default</type>')))).toEqual([
      'CustomObject actionOverrides added',
    ]);
    expect(briefly(compare(path, object(''), override('<type>Default</type><type>Default</type>')))).toEqual([
      'CustomObject actionOverrides added',
    ]);
    const record = (inner: string): string => `<CustomMetadata ${NIL}><label>R</label>${inner}</CustomMetadata>`;
    expect(
      briefly(
        compare(
          'customMetadata/T.R.md-meta.xml',
          record(''),
          record('<values><field>A__c</field><value xsi:nil="true"/><value>B</value></values>'),
        ),
      ),
    ).toEqual(['CustomMetadata values added']);
    const sharing = (internal: string, external: string): string =>
      object(`<sharingModel>${internal}</sharingModel><externalSharingModel>${external}</externalSharingModel>`);
    expect(compare(path, object('<sharingModel>ReadWrite</sharingModel>'), sharing('ReadWrite', 'Private'))).toEqual([
      expect.objectContaining({ change: 'added', explained: expect.anything() as unknown }),
    ]);
    expect(
      briefly(compare(path, object('<sharingModel>ReadWrite</sharingModel>'), sharing('ReadWrite', 'ReadWrite'))),
    ).toEqual(['CustomObject externalSharingModel added']);
    // Thirty overrides that override nothing on one side, none on the other.
    const many = object('<actionOverrides><actionName>A</actionName><type>Default</type></actionOverrides>'.repeat(30));
    const differences = compare(path, object(''), many);
    expect(differences).toHaveLength(30);
    expect(differ(differences)).toBe(false);
  });

  it('explains an element that holds only defaults, and not one that holds something else', () => {
    const flow = (inner: string): string =>
      `<Flow><screens><name>S</name><fields><name>F</name>${inner}</fields></screens></Flow>`;
    const style = (width: string): string =>
      `<styleProperties><verticalAlignment><stringValue>top</stringValue></verticalAlignment><width><stringValue>${width}</stringValue></width></styleProperties>`;
    expect(briefly(compare('flows/F.flow-meta.xml', flow(''), flow(style('12'))))).toEqual([
      'Flow screens[S]/fields[F]/styleProperties added explained by **/styleProperties/verticalAlignment/stringValue',
    ]);
    expect(briefly(compare('flows/F.flow-meta.xml', flow(''), flow(style('6'))))).toEqual([
      'Flow screens[S]/fields[F]/styleProperties added',
    ]);
  });

  it('explains the entry of a record type for a picklist it does not name by the values the side defines', () => {
    const path = 'objects/X__c/recordTypes/R.recordType-meta.xml';
    const values = (...names: string[]): string =>
      names.map((name) => `<values><fullName>${name}</fullName><default>false</default></values>`).join('');
    const type = (inner: string): string => `<RecordType><fullName>R</fullName>${inner}</RecordType>`;
    const entry = (...names: string[]): string =>
      `<picklistValues><picklist>Status__c</picklist>${values(...names)}</picklistValues>`;
    const both = { first: statuses, second: statuses };
    expect(briefly(compare(path, type(''), type(entry('Open')), both))).toEqual([
      'RecordType picklistValues added explained by picklistValues',
    ]);
    expect(briefly(compare(path, type(''), type(entry('Open', 'Closed')), both))).toEqual([
      'RecordType picklistValues added',
    ]);
    const signs: SideContext = { picklistValues: () => ['A/B', '100%'] };
    expect(compare(path, type(''), type(entry('A%2FB', '100%')), { second: signs })).toEqual([
      expect.objectContaining({ explained: expect.anything() as unknown }),
    ]);
    // A side that does not define the picklist cannot say.
    expect(briefly(compare(path, type(''), type(entry('Open'))))).toEqual([
      'RecordType picklistValues added may be a default',
    ]);
  });
});

describe('an element that Salesforce works out itself', () => {
  const AUTO =
    '<processMetadataValues><name>CanvasMode</name><value><stringValue>AUTO_LAYOUT_CANVAS</stringValue></value></processMetadataValues>';
  const flow = (canvas: string, x: string): string =>
    `<Flow ${META}>${canvas}<decisions><name>D</name><label>D</label><locationX>${x}</locationX><locationY>5</locationY></decisions></Flow>`;

  it('explains the place of an element of a flow where both sides lay it out automatically', () => {
    const path = 'flows/F.flow-meta.xml';
    expect(briefly(compare(path, flow(AUTO, '176'), flow(AUTO, '50')))).toEqual([
      'Flow decisions[D]/locationX changed explained by **/locationX',
    ]);
    // A flow laid out by hand keeps its places, which mean something to whoever drew it.
    expect(briefly(compare(path, flow('', '176'), flow('', '50')))).toEqual(['Flow decisions[D]/locationX changed']);
    expect(briefly(compare(path, flow(AUTO, '176'), flow('', '50')))).toEqual([
      'Flow decisions[D]/locationX changed',
      'Flow processMetadataValues[CanvasMode] removed',
    ]);
  });

  it('explains the precision of a field with a formula, and not of another field', () => {
    const path = 'objects/X__c/fields/A__c.field-meta.xml';
    const formula = '<formula>B__c * 2</formula>';
    expect(
      briefly(
        compare(path, field(`${formula}<precision>16</precision>`), field(`${formula}<precision>18</precision>`)),
      ),
    ).toEqual(['CustomField precision changed explained by precision']);
    expect(briefly(compare(path, field(formula), field(`${formula}<precision>18</precision>`)))).toEqual([
      'CustomField precision added explained by precision',
    ]);
    expect(briefly(compare(path, field('<precision>16</precision>'), field('<precision>18</precision>')))).toEqual([
      'CustomField precision changed',
    ]);
  });
});

describe('a formula', () => {
  const path = 'objects/X__c/fields/A__c.field-meta.xml';
  const formula = (text: string): string => field(`<formula>${text}</formula>`);

  it('means its tokens, without comments and white space and with names in any case', () => {
    expect(compare(path, formula('ACCOUNT__R.Parent.Name'), formula('Account__r.Parent.Name'))).toEqual([]);
    expect(
      compare(
        path,
        formula("/* a comment */\nName &amp; ' - ' &amp; TEXT(amount__C)"),
        formula('Name &amp; " - " &amp;\n  text(Amount__c)'),
      ),
    ).toEqual([]);
    expect(briefly(compare(path, formula('Amount__c * 2'), formula('Amount__c * 3')))).toEqual([
      'CustomField formula changed',
    ]);
    // A text keeps its case.
    expect(briefly(compare(path, formula('"Paid"'), formula('"paid"')))).toEqual(['CustomField formula changed']);
  });

  it('is its text where the reader of formulas cannot read it', () => {
    expect(briefly(compare(path, formula('AND(A__c, '), formula('and(a__c, ')))).toEqual([
      'CustomField formula changed',
    ]);
  });

  it('is read in each element of the table, in a flow with its merge fields', () => {
    const rule = (text: string): string =>
      `<CustomObject ${META}><validationRules><fullName>R</fullName><errorConditionFormula>${text}</errorConditionFormula></validationRules></CustomObject>`;
    expect(compare('objects/X__c.object', rule('ISBLANK(A__c)'), rule('isblank( a__c )'))).toEqual([]);
    const expression = (text: string): string =>
      `<Flow ${META}><formulas><name>F</name><expression>${text}</expression></formulas></Flow>`;
    expect(
      compare('flows/F.flow-meta.xml', expression('{!$Record.Amount__c} * 2'), expression('{!$record.amount__c}*2')),
    ).toEqual([]);
    // A name in a merge field is not the same name written bare.
    expect(briefly(compare('flows/F.flow-meta.xml', expression('{!Amount} * 2'), expression('Amount * 2')))).toEqual([
      'Flow formulas[F]/expression changed',
    ]);
    // Braces that hold a formula hold it together as brackets do (decision record 0256).
    const flow = (first: string, second: string): string[] =>
      briefly(compare('flows/F.flow-meta.xml', expression(first), expression(second)));
    expect(flow('{!$Record.Amount__c - Paid}', '{!$Record.Amount__c  -  paid}')).toEqual([]);
    expect(flow('{!$Record.Amount__c - Paid}', '({!$Record.Amount__c} - {!Paid})')).toEqual([]);
    expect(flow('{!Name &amp; "X"}', '{!Name &amp; "x"}')).toEqual(['Flow formulas[F]/expression changed']);
    expect(FORMULAS.map((line) => `${line.type} ${line.element}`)).toEqual([
      'CustomField formula',
      'CustomField defaultValue',
      'ValidationRule errorConditionFormula',
      'WorkflowRule formula',
      'WorkflowFieldUpdate formula',
      'Flow formulas/expression',
    ]);
  });
});

describe('an entry of a list of permissions', () => {
  const path = 'profiles/P.profile-meta.xml';
  const profile = (...entries: string[]): string =>
    `<Profile ${META}><custom>true</custom>${entries.join('')}</Profile>`;
  const access = (name: string, enabled: string): string =>
    `<classAccesses><apexClass>${name}</apexClass><enabled>${enabled}</enabled></classAccesses>`;
  const layout = (name: string): string => `<layoutAssignments><layout>${name}</layout></layoutAssignments>`;

  it('means nothing where it gives nothing, as a permission set from the org leaves it out', () => {
    expect(briefly(compare(path, profile(access('A', 'false')), profile()))).toEqual([
      'Profile classAccesses[A] removed explained by classAccesses',
    ]);
    const field = (readable: string): string =>
      `<fieldPermissions><editable>false</editable><field>X__c.A__c</field><readable>${readable}</readable></fieldPermissions>`;
    expect(briefly(compare(path, profile(), profile(field('false'))))).toEqual([
      'Profile fieldPermissions[X__c.A__c] added explained by fieldPermissions',
    ]);
    expect(briefly(compare(path, profile(), profile(field('true'))))).toEqual([
      'Profile fieldPermissions[X__c.A__c] added',
    ]);
    // A flag that stands twice, or an entry without its name, says more than nothing.
    const twice =
      '<classAccesses><apexClass>A</apexClass><enabled>false</enabled><enabled>false</enabled></classAccesses>';
    expect(briefly(compare(path, profile(), profile(twice)))).toEqual(['Profile classAccesses[A] added']);
  });

  it('is explained where only a side read from an org has it and it names a component the other side does not define', () => {
    const defines: SideContext = { defines: (type, name) => type === 'ApexClass' && name === 'Mine' };
    const org: SideContext = { fromOrg: true };
    const differences = compare(
      path,
      profile(access('Mine', 'true')),
      profile(access('Mine', 'true'), access('Theirs', 'true'), access('Mine2', 'true')),
      { first: defines, second: org },
    );
    expect(briefly(differences)).toEqual([
      'Profile classAccesses[Theirs] added explained by classAccesses',
      'Profile classAccesses[Mine2] added explained by classAccesses',
    ]);
    expect(differences[0]?.explained).toEqual(
      OUTSIDE.find((line) => line.type === 'Profile' && line.element === 'classAccesses'),
    );
    expect(briefly(compare(path, profile(), profile(access('Mine', 'true')), { first: defines, second: org }))).toEqual(
      ['Profile classAccesses[Mine] added'],
    );
    // A repository writes an entry because it means it, as the grant of a class it adds.
    expect(
      briefly(compare(path, profile(), profile(access('Theirs', 'true')), { first: defines, second: defines })),
    ).toEqual(['Profile classAccesses[Theirs] added']);
    // Where the other side gives the same entry, the two are held against each other.
    expect(
      briefly(
        compare(
          path,
          profile(access('Theirs', 'false'), access('Mine', 'true')),
          profile(access('Theirs', 'true'), access('Mine', 'true')),
          { first: { ...defines, fromOrg: true }, second: { ...defines, fromOrg: true } },
        ),
      ),
    ).toEqual([
      'Profile classAccesses[Theirs] removed explained by classAccesses',
      'Profile classAccesses[Theirs] added',
    ]);
    // Another org would have written an entry, had it held the component: between two orgs, an entry that only one
    // holds is a difference.
    expect(
      briefly(
        compare(path, profile(access('Mine', 'true')), profile(access('Mine', 'true'), access('Theirs', 'true')), {
          first: { ...defines, fromOrg: true },
          second: org,
        }),
      ),
    ).toEqual(['Profile classAccesses[Theirs] added']);
    // A side that cannot say what it defines explains nothing.
    expect(briefly(compare(path, profile(), profile(access('Theirs', 'true')), { second: org }))).toEqual([
      'Profile classAccesses[Theirs] added',
    ]);
    // An entry without a name, such as the assignment of a layout, is explained by the component it names too.
    const layouts: SideContext = { defines: (type, name) => type === 'Layout' && name === 'X__c-Mine' };
    expect(
      briefly(
        compare(path, profile(layout('X__c-Mine')), profile(layout('X__c-Mine'), layout('X__c-Theirs')), {
          first: layouts,
          second: org,
        }),
      ),
    ).toEqual(['Profile layoutAssignments[2] added explained by layoutAssignments']);
  });

  it('has a line of OUTSIDE for each list of permissions that names components, and none for the user permissions', () => {
    for (const type of ['MutingPermissionSet', 'PermissionSet', 'Profile']) {
      const lists = OUTSIDE.filter((line) => line.type === type).map((line) => line.element);
      const named = SETS.filter((line) => line.type === type).map((line) => line.element);
      expect(lists).toEqual(named.filter((element) => element !== 'userPermissions'));
    }
    for (const line of OUTSIDE) {
      const [path = '', section = ''] = line.source.split('#');
      expect(readFileSync(join(ROOT, path), 'utf8')).toContain(`\n## ${section}. `);
    }
  });

  it('confirms only the lines made for every list of permissions that a run showed alone', () => {
    const named = (line: { type: string; element: string; confirmedBy: number | null }): string =>
      `${line.type} ${line.element} ${String(line.confirmedBy)}`;
    const nothing = DEFAULTS.filter((line) => 'nothing' in line.value && line.confirmedBy !== null);
    expect(nothing.map(named)).toEqual([
      'PermissionSet classAccesses 41',
      'PermissionSet customPermissions 41',
      'PermissionSet fieldPermissions 41',
    ]);
    expect(OUTSIDE.filter((line) => line.confirmedBy !== null).map(named)).toEqual([
      'Profile layoutAssignments 41',
      'Profile tabVisibilities 41',
    ]);
  });
});

/**
 * A file of the type of a set with two entries of its list, the first with another value where `changed`. An entry
 * that is named by another element holds a label as well, so that it never gives nothing.
 */
function setFile(line: SetLine, names: readonly string[], changed = false): string {
  const entries = names.map((name, index) => {
    const value = changed && index === 0 ? 'false' : 'true';
    if (line.key !== undefined) {
      return `<${line.element}><${line.key}>${name}</${line.key}><enabled>${value}</enabled><label>L</label></${line.element}>`;
    }
    if (line.element === 'layoutAssignments') return `<layoutAssignments><layout>${name}</layout></layoutAssignments>`;
    return `<${line.element}>${name}</${line.element}>`;
  });
  return `<${line.type}><label>X</label>${entries.join('')}</${line.type}>`;
}

describe('the sets of the table', () => {
  it.each(SETS.map((line) => [`${line.type} ${line.element}`, line] as const))(
    'compares %s as a set, its entries matched by their names',
    (_, line) => {
      expect(compare('a-meta.xml', setFile(line, ['A', 'B']), setFile(line, ['B', 'A']))).toEqual([]);
      if (line.key !== undefined) {
        expect(briefly(compare('a-meta.xml', setFile(line, ['A', 'B']), setFile(line, ['B', 'A'], true)))).toEqual([
          `${line.type} ${line.element}[B]/enabled changed`,
        ]);
      }
      // The same list in a type that has no such set keeps its order.
      const other = { ...line, type: 'Other' };
      expect(briefly(compare('a-meta.xml', setFile(other, ['A', 'B']), setFile(other, ['B', 'A'])))).toEqual([
        `Other ${line.element} order`,
      ]);
    },
  );
});

describe('what a record type needs to know beside its file', () => {
  const files = new Map(
    Object.entries({
      'force-app/objects/X__c/fields/Status__c.field-meta.xml':
        '<CustomField><valueSet><valueSetDefinition><value><fullName>Open</fullName></value>' +
        '<value><fullName>Old</fullName><isActive>false</isActive></value><value><fullName>Closed</fullName></value>' +
        '</valueSetDefinition></valueSet></CustomField>',
      'force-app/objects/X__c/fields/Region__c.field-meta.xml':
        '<CustomField><valueSet><valueSetName>Regions</valueSetName></valueSet></CustomField>',
      'force-app/globalValueSets/Regions.globalValueSet-meta.xml':
        '<GlobalValueSet><customValue><fullName>North</fullName></customValue><customValue><fullName>South</fullName></customValue></GlobalValueSet>',
      'force-app/objects/X__c/fields/Plain__c.field-meta.xml': '<CustomField><type>Text</type></CustomField>',
    }).map(([path, text]) => [path, bytes(text)]),
  );
  const read = (path: string): Uint8Array | null => files.get(path) ?? null;

  it('gives the values of a picklist of the object that are not inactive, or those of its global value set', () => {
    const context = recordTypeContext('force-app/objects/X__c/recordTypes/R.recordType-meta.xml', read);
    expect(context?.picklistValues('Status__c')).toEqual(['Open', 'Closed']);
    expect(context?.picklistValues('Region__c')).toEqual(['North', 'South']);
    expect(context?.picklistValues('Plain__c')).toBeNull();
    expect(context?.picklistValues('Missing__c')).toBeNull();
    expect(recordTypeContext('objects/X__c/fields/A__c.field-meta.xml', read)).toBeUndefined();
    expect(
      recordTypeContext('objects/X__c/recordTypes/R.recordType-meta.xml', read)?.picklistValues('Status__c'),
    ).toBeNull();
  });
});

describe('the parts of the table', () => {
  it('names the components inside the file of an object as the analysis reads them', () => {
    expect(PARTS['CustomObject']).toEqual(OBJECT_PARTS);
  });

  it('reads `**` as any number of elements', () => {
    expect(pathMatches('**/filterLogic', ['filterLogic'])).toBe(true);
    expect(pathMatches('**/filterLogic', ['start', 'filterLogic'])).toBe(true);
    expect(pathMatches('**/filterLogic', ['start', 'filterLogic', 'x'])).toBe(false);
    expect(pathMatches('a/b', ['a'])).toBe(false);
    expect(pathMatches('a', ['a', 'b'])).toBe(false);
  });

  it('has one line for each element of a type, and one set for each list', () => {
    const lines = DEFAULTS.map((line) => `${line.type} ${line.element}`);
    expect(new Set(lines).size).toBe(lines.length);
    const sets = SETS.map((line) => `${line.type} ${line.element}`);
    expect(new Set(sets).size).toBe(sets.length);
  });
});
