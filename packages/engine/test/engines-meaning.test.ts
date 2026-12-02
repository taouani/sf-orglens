/**
 * What a file means, and where two files differ in what they mean (decision records 0103 and 0113), with the table of
 * what Salesforce writes where a file gives nothing: each line of the table explains what it says, and only that.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULTS, PARTS, pathMatches, SETS, type DefaultLine } from '../src/engines/defaults.ts';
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

  it('is its bytes where it is not UTF-8, and where XML cannot be read', () => {
    const latin = new Uint8Array([0x63, 0xe9]);
    expect(fileMeaning('email/a.email', latin)).toEqual({ form: 'bytes', bytes: latin });
    expect(fileMeaning('a.xml', bytes('<a><b></a>')).form).toBe('bytes');
    expect(compareFiles(fileMeaning('a.xml', bytes('<a>')), fileMeaning('a.xml', bytes('<a>')))).toEqual([]);
    expect(briefly(compareFiles(fileMeaning('a.xml', bytes('<a>')), fileMeaning('a.xml', bytes('<b>'))))).toEqual([
      '  changed',
    ]);
    expect(briefly(compare('a.xml', '<a/>', '<b/>'))).toEqual(['a  changed']);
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

  it('leaves out the namespace and the order of elements of different names', () => {
    expect(compare('a.xml', `<a ${META}><b>1</b><c>2</c></a>`, '<a><c>2</c><b>1</b></a>')).toEqual([]);
  });

  it('keeps the order of the entries of a list, and of a set it does not', () => {
    expect(briefly(compare('a.xml', '<a><b>1</b><b>2</b></a>', '<a><b>2</b><b>1</b></a>'))).toEqual(['a b order']);
    const profile = (first: string, second: string): string =>
      `<Profile><classAccesses><apexClass>${first}</apexClass><enabled>true</enabled></classAccesses>` +
      `<classAccesses><apexClass>${second}</apexClass><enabled>true</enabled></classAccesses></Profile>`;
    expect(compare('profiles/P.profile-meta.xml', profile('A', 'B'), profile('B', 'A'))).toEqual([]);
    const group = (first: string, second: string): string =>
      `<PermissionSetGroup><permissionSets>${first}</permissionSets><permissionSets>${second}</permissionSets></PermissionSetGroup>`;
    expect(compare('a.xml', group('A', 'B'), group('B', 'A'))).toEqual([]);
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
      at: 'decisions/label',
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
          'a.xml',
          rule(condition('A', '1') + condition('B', '2') + condition('C', '3')),
          rule(condition('A', '1') + condition('B', '9') + condition('C', '3') + condition('D', '4')),
        ),
      ),
    ).toEqual(['a conditions[2]/value changed', 'a conditions[4] added may be a default']);
  });

  it('says that an element only one side has may be a default where no line of the table knows it', () => {
    const [added] = compare('a.xml', '<a><b>1</b></a>', '<a><b>1</b><c>2</c></a>');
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
      `<CustomObject><label>X</label><fields><fullName>A__c</fullName>${inner}</fields></CustomObject>`;
    const differences = compare('objects/X__c.object', object(''), object('<trackTrending>false</trackTrending>'));
    expect(briefly(differences)).toEqual(['CustomField fields/trackTrending added explained by trackTrending']);
    expect(differences[0]?.element).toBe('fields/trackTrending');
    expect(differ(differences)).toBe(false);
  });

  it('takes the values of an element as XML, with its children by their names, where they differ', () => {
    expect(compare('a.xml', '<a><b><c>1</c><d>2</d></b></a>', '<a><b>text</b></a>')).toEqual([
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
    expect(briefly(compare('a.xml', '<a><b x="1">t</b></a>', '<a><b x="2">t</b></a>'))).toEqual(['a b changed']);
    expect(compare('a.xml', '<a><b x="1">t</b></a>', '<a><b x="1">t</b></a>')).toEqual([]);
  });
});

/**
 * Two files of the type of a line: one without the element and one with it, holding the value of the line. A name
 * `**` of the element stands for none. `sameAs` and `after` get the element they need beside, in both files.
 */
function filesOf(line: DefaultLine): { readonly without: string; readonly with: string; readonly path: string } {
  const names = line.element.split('/').filter((name) => name !== '**');
  const value = line.value;
  let leaf: string;
  let beside = '';
  if ('text' in value) leaf = value.text;
  else if ('empty' in value) leaf = '';
  else if ('sameAs' in value) {
    leaf = 'Same';
    beside = `<${value.sameAs}>Same</${value.sameAs}>`;
  } else if ('after' in value) {
    const [on = '', text = ''] = Object.entries(value.texts)[0] ?? [];
    leaf = text;
    beside = `<${value.after}>${on}</${value.after}>`;
  } else if ('with' in value) {
    leaf = value.only
      .map((name) => {
        const text = value.with[name];
        if (text === null) return `<${name} xsi:nil="true"/>`;
        return `<${name}>${text ?? 'X'}</${name}>`;
      })
      .join('');
  } else leaf = '<picklist>Status__c</picklist><values><fullName>Open</fullName><default>false</default></values>';
  const last = names.length - 1;
  const nested = (inner: string, upTo: number): string =>
    names.slice(0, upTo).reduceRight((held, name, index) => {
      const around = index === upTo - 1 ? beside : '';
      return `<${name}>${held}${around}</${name}>`;
    }, inner);
  const element = `<${names[last] ?? ''}>${leaf}</${names[last] ?? ''}>`;
  const root = (inner: string): string =>
    `<${line.type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><fullName>X</fullName>${inner}</${line.type}>`;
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
      'Flow screens/fields/styleProperties added explained by **/styleProperties/verticalAlignment/stringValue',
    ]);
    expect(briefly(compare('flows/F.flow-meta.xml', flow(''), flow(style('6'))))).toEqual([
      'Flow screens/fields/styleProperties added',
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
