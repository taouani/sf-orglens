/**
 * The conditions of a query of a custom metadata type choose the records whose texts the resolver of Apex follows
 * (decision record 0223). Every test asks which fields of `Swatch__c` a method reads by the names that the records of
 * `Tint_Rule__mdt` hold in `Aim__c`: `Warm` holds `Red__c`, `Cold` holds `Blue__c`, `Mild` holds `Green__c`, and
 * `Bare`, whose file leaves out every other field, holds `Grey__c`. Then come the conditions that compare a field with what
 * the code gives (decision record 0230). The last tests are of a field of the type that no file defines, which is read
 * by what the file of each record says of its value (decision record 0224).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { ApexSource, HEAD, XMLNS } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const EVERY = ['blue__c', 'green__c', 'grey__c', 'red__c'];
/** What a method reads besides, where a text it reads a field by is not known. */
const NOT_KNOWN = '(a field that is not known)';
const SELECT = 'SELECT Aim__c FROM Tint_Rule__mdt';

/** A field with its value, and the type its element is written with where that is not the type of `TYPES`. */
type Pair = readonly [field: string, value: string | null, type?: string];
type Values = Readonly<Record<string, string | null>> | readonly Pair[];

const STRING = ' xsi:type="xsd:string"';
const DOUBLE = ' xsi:type="xsd:double"';

/** The type that the file of a record gives the value of a field that is no text. An empty one is no type at all. */
const TYPES: Readonly<Record<string, string>> = {
  Lit__c: ' xsi:type="xsd:boolean"',
  Mark__c: ' xsi:type="xsd:boolean"',
  Weight__c: DOUBLE,
  Plain__c: '',
};

/**
 * A record as an org hands it out: a checkbox is of the type `xsd:boolean`, and a field without a value is nil. Pairs
 * write a file that no org hands out, which gives a field more than one element, or a value of another type than the
 * other records give it.
 */
const record = (source: ApexSource, name: string, values: Values): void => {
  const pairs: readonly Pair[] = Array.isArray(values) ? values : Object.entries(values);
  const lines = [
    HEAD,
    `<CustomMetadata xmlns="${XMLNS}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">`,
    `    <label>${name}</label>`,
    '    <protected>false</protected>',
    ...pairs.flatMap(([field, value, type]) => [
      '    <values>',
      `        <field>${field}</field>`,
      value === null
        ? '        <value xsi:nil="true"/>'
        : `        <value${type ?? TYPES[field] ?? STRING}>${value}</value>`,
      '    </values>',
    ]),
    '</CustomMetadata>',
    '',
  ];
  const path = source.file(`customMetadata/Tint_Rule.${name}.md-meta.xml`, lines.join('\n'));
  source.listed.push({ type: 'CustomMetadata', fullName: `Tint_Rule.${name}`, files: [path] });
};

const written = (): ApexSource => {
  const source = new ApexSource();
  source.object('Swatch__c', '<label>Swatch</label>');
  for (const field of ['Red__c', 'Blue__c', 'Green__c', 'Grey__c'])
    source.field('Swatch__c', field, '<type>Text</type>');
  source.object('Tint_Rule__mdt', '<label>Tint Rule</label>');
  source.field('Tint_Rule__mdt', 'Aim__c', '<type>Text</type>');
  source.field('Tint_Rule__mdt', 'Hue__c', '<type>Text</type>');
  source.field('Tint_Rule__mdt', 'Tone__c', '<type>Picklist</type>');
  source.field('Tint_Rule__mdt', 'Lit__c', '<type>Checkbox</type>');
  source.field('Tint_Rule__mdt', 'Depth__c', '<type>Number</type>');
  source.field('Tint_Rule__mdt', 'Note__c', '<type>LongTextArea</type>');
  source.field(
    'Tint_Rule__mdt',
    'Of__c',
    '<referenceTo>EntityDefinition</referenceTo>',
    '<type>MetadataRelationship</type>',
  );
  // `Loose__c` has no file: only the files of the records say that its values are texts.
  record(source, 'Warm', {
    Aim__c: 'Red__c',
    Hue__c: 'warm',
    Tone__c: 'Soft',
    Lit__c: 'true',
    Depth__c: '1',
    Note__c: 'first',
    Of__c: 'Swatch__c',
    Loose__c: 'x',
  });
  record(source, 'Cold', {
    Aim__c: 'Blue__c',
    Hue__c: 'cold',
    Tone__c: 'Hard',
    Lit__c: 'false',
    Depth__c: '2',
    Note__c: 'second',
    Of__c: 'Account',
    Loose__c: 'y',
  });
  record(source, 'Mild', { Aim__c: 'Green__c', Hue__c: 'warm', Lit__c: '0' });
  record(source, 'Bare', { Aim__c: 'Grey__c' });
  return source;
};

/**
 * The fields of `Swatch__c` that each method of the class `Sorter` reads by a name in a text, by the name of the
 * method. `members` are the lines of the class.
 */
const fieldsRead = (
  members: readonly string[],
  more?: (source: ApexSource) => void,
  duplicates: readonly { type: string; fullName: string }[] = [],
  errors: readonly string[] = [],
): Record<string, string[]> => {
  const source = written();
  more?.(source);
  source.apexClass('Sorter', ['public class Sorter {', ...members.map((line) => `    ${line}`), '}', ''].join('\n'));
  const analysis = analyseSource(source.tree, source.listed, { apex: reader, duplicates });
  expect(analysis.issues.flatMap((issue) => (issue.severity === 'error' ? [issue.code] : []))).toEqual(errors);
  const read: Record<string, string[]> = {};
  for (const component of analysis.components) {
    const method = /^ApexClass:sorter#method:([a-z0-9]+)\(/.exec(component.key)?.[1];
    if (method === undefined) continue;
    const fields = component.references.flatMap((reference) => {
      if (reference.attrs?.['via'] !== 'text') return [];
      // A text that is not known is a `possible` reference to the object.
      if (reference.to === 'CustomObject:swatch__c' && reference.confidence === 'possible') return [NOT_KNOWN];
      const field = /^CustomField:swatch__c\.(.+)$/.exec(reference.to ?? '')?.[1];
      return field === undefined ? [] : [field];
    });
    read[method] = [...new Set(fields)].sort();
  }
  return read;
};

/** A method that loops over the query with the clause `where`, and reads the field each record names. */
const loop = (name: string, where: string, params = ''): string =>
  `void ${name}(Swatch__c s${params}) { for (Tint_Rule__mdt rule : [${SELECT} ${where}]) s.get(rule.Aim__c); }`;

describe('the conditions of a query of a custom metadata type', () => {
  it('leave out the records whose file shows that they do not meet a condition on a text', () => {
    expect(
      fieldsRead([
        loop('none', ''),
        loop('equal', "WHERE Hue__c = 'warm'"),
        loop('loosely', "WHERE Hue__c = ' WARM'"),
        loop('unequal', "WHERE Hue__c != 'warm'"),
        loop('angled', "WHERE Hue__c <> 'warm'"),
        loop('unequalcase', "WHERE Hue__c != 'Warm'"),
        loop('listed', "WHERE Hue__c IN ('cold', 'none')"),
        loop('unlisted', "WHERE Hue__c NOT IN ('cold', 'none')"),
        loop('picked', "WHERE Tone__c = 'hard'"),
        loop('ordered', "WHERE Hue__c = 'cold' ORDER BY Aim__c DESC NULLS LAST LIMIT 1"),
        loop('nomatch', "WHERE Hue__c = 'cold' AND Tone__c = 'Soft' AND Lit__c = true AND DeveloperName != 'Bare'"),
      ]),
    ).toEqual({
      none: EVERY,
      // The file of `Bare` leaves the field out: what it holds in the org is not known here, so it is kept.
      equal: ['green__c', 'grey__c', 'red__c'],
      loosely: ['green__c', 'grey__c', 'red__c'],
      unequal: ['blue__c', 'grey__c'],
      angled: ['blue__c', 'grey__c'],
      // Only a record that holds exactly the text is sure not to meet `!=`.
      unequalcase: EVERY,
      listed: ['blue__c', 'grey__c'],
      unlisted: ['green__c', 'grey__c', 'red__c'],
      // The file of `Mild` leaves the picklist out as well.
      picked: ['blue__c', 'green__c', 'grey__c'],
      ordered: ['blue__c', 'grey__c'],
      // No record of the snapshot can meet all four: the loop reads nothing.
      nomatch: [],
    });
  });

  it('read a checkbox as the file of a record writes it, and the name of a record', () => {
    expect(
      fieldsRead([
        loop('lit', 'WHERE Lit__c = TRUE'),
        loop('unlit', 'WHERE Lit__c = false'),
        loop('notlit', 'WHERE Lit__c != true'),
        loop('named', "WHERE DeveloperName = 'cold'"),
        loop('names', "WHERE DeveloperName IN ('Cold', 'Bare', 'Gone')"),
        loop('notnamed', "WHERE DeveloperName != 'Cold'"),
        loop('gone', "WHERE DeveloperName = 'Gone'"),
        loop('notgone', "WHERE DeveloperName != 'Gone'"),
        loop('nonegone', "WHERE DeveloperName NOT IN ('Gone', 'Cold')"),
        loop('allandgone', "WHERE DeveloperName IN ('Warm', 'Cold', 'Mild', 'Bare', 'Gone')"),
      ]),
    ).toEqual({
      lit: ['grey__c', 'red__c'],
      // `Mild` writes `0`.
      unlit: ['blue__c', 'green__c', 'grey__c'],
      notlit: ['blue__c', 'green__c', 'grey__c'],
      named: ['blue__c'],
      // A record that the query asks for by its name and the snapshot does not hold can name any field, as one that
      // `getInstance` names.
      names: [NOT_KNOWN, 'blue__c', 'grey__c'],
      notnamed: ['green__c', 'grey__c', 'red__c'],
      gone: [NOT_KNOWN],
      // A name the query does not want names no record that is lacking.
      notgone: EVERY,
      nonegone: ['green__c', 'grey__c', 'red__c'],
      // Every record of the snapshot is asked for, and one more.
      allandgone: [NOT_KNOWN, ...EVERY],
    });
  });

  it('read a text area as a text, a checkbox that is written as 1 or in capitals, and not a field given twice', () => {
    const read = fieldsRead(
      [
        loop('area', "WHERE Span__c = 'broad'"),
        loop('lit', 'WHERE Lit__c = true'),
        loop('unlit', 'WHERE Lit__c = false'),
        loop('twinwarm', "WHERE Hue__c = 'warm'"),
        loop('twincold', "WHERE Hue__c = 'cold'"),
        loop('twinnotwarm', "WHERE Hue__c != 'warm'"),
      ],
      (source) => {
        source.field('Tint_Rule__mdt', 'Span__c', '<type>TextArea</type>');
        for (const field of ['Black__c', 'White__c', 'Pink__c', 'Teal__c', 'Plum__c'])
          source.field('Swatch__c', field, '<type>Text</type>');
        record(source, 'Wide', { Aim__c: 'Black__c', Span__c: 'broad', Lit__c: '1', Hue__c: 'none' });
        record(source, 'Slim', { Aim__c: 'White__c', Span__c: 'thin', Lit__c: 'TRUE', Hue__c: 'none' });
        // A file that gives a field two values that differ: which one the org holds is not known here.
        record(source, 'Twin', [
          ['Aim__c', 'Pink__c'],
          ['Hue__c', 'warm'],
          ['Hue__c', 'cold'],
          ['Span__c', 'thin'],
          ['Span__c', 'thin'],
        ]);
        // And two that give a field a value and none, in either order.
        record(source, 'Faint', [
          ['Aim__c', 'Teal__c'],
          ['Hue__c', null],
          ['Hue__c', 'cold'],
          ['Span__c', null],
          ['Span__c', null],
        ]);
        record(source, 'Pale', [
          ['Aim__c', 'Plum__c'],
          ['Hue__c', 'cold'],
          ['Hue__c', null],
        ]);
      },
    );
    // The file of `Faint` leaves `Span__c` empty. The four records of every test and `Pale` leave it out. `Twin` gives it the same value twice,
    // which is one.
    expect(read['area']).toEqual(['black__c', 'blue__c', 'green__c', 'grey__c', 'plum__c', 'red__c']);
    expect(read['lit']).toEqual(['black__c', 'grey__c', 'pink__c', 'plum__c', 'red__c', 'teal__c', 'white__c']);
    expect(read['unlit']).toEqual(['blue__c', 'green__c', 'grey__c', 'pink__c', 'plum__c', 'teal__c']);
    // `Twin` gives `Hue__c` two values, and `Faint` and `Pale` a value and none, so no condition on it leaves one of
    // them out.
    expect(read['twinwarm']).toEqual(['green__c', 'grey__c', 'pink__c', 'plum__c', 'red__c', 'teal__c']);
    expect(read['twincold']).toEqual(['blue__c', 'grey__c', 'pink__c', 'plum__c', 'teal__c']);
    expect(read['twinnotwarm']).toEqual([
      'black__c',
      'blue__c',
      'grey__c',
      'pink__c',
      'plum__c',
      'teal__c',
      'white__c',
    ]);
  });

  it('keep a record that the source defines in a second place, whatever the definition that is read gives it', () => {
    const members = [
      loop('warm', "WHERE Hue__c = 'warm'"),
      loop('cold', "WHERE Hue__c = 'cold'"),
      loop('lit', 'WHERE Lit__c = true'),
      loop('named', "WHERE DeveloperName = 'Warm'"),
    ];
    expect(fieldsRead(members)).toEqual({
      warm: ['green__c', 'grey__c', 'red__c'],
      cold: ['blue__c', 'grey__c'],
      lit: ['grey__c', 'red__c'],
      named: ['red__c'],
    });
    // Two folders define `Cold`: the other definition can give `Hue__c` and `Lit__c` another value, and the org can
    // hold that one (decision record 0214). The name is the same in both. A component of another type that is defined
    // twice says nothing of the record `Mild`.
    const twice = [
      { type: 'CustomMetadata', fullName: 'Tint_Rule.Cold' },
      { type: 'Flow', fullName: 'Tint_Rule.Mild' },
    ];
    const kept = {
      warm: EVERY,
      cold: ['blue__c', 'grey__c'],
      lit: ['blue__c', 'grey__c', 'red__c'],
      named: ['red__c'],
    };
    expect(fieldsRead(members, undefined, twice)).toEqual(kept);
    // A second record whose name differs only in case is the same record to Salesforce. The analysis reads the first
    // and refuses the second, which is no duplicate of the resolution.
    const lower = (source: ApexSource): void => {
      record(source, 'cold', { Aim__c: 'Blue__c', Hue__c: 'warm' });
    };
    expect(fieldsRead(members, lower, [], ['KEY_COLLISION'])).toEqual(kept);
  });

  it('are those the clause joins with AND, also beside a condition that is not read', () => {
    expect(
      fieldsRead([
        loop('both', "WHERE Hue__c = 'warm' AND Lit__c = false"),
        loop('three', "WHERE Hue__c = 'warm' AND Lit__c = false AND DeveloperName != 'Bare'"),
        loop('bracketed', "WHERE (Hue__c = 'cold')"),
        loop('bound', 'WHERE Hue__c = :hue AND Lit__c = true', ', String hue'),
        loop('grouped', "WHERE (Hue__c = 'warm' OR Hue__c = 'cold') AND Lit__c = true"),
        loop('alike', "WHERE Hue__c LIKE 'w%' AND Hue__c != 'cold'"),
      ]),
    ).toEqual({
      both: ['green__c', 'grey__c'],
      three: ['green__c'],
      bracketed: ['blue__c', 'grey__c'],
      bound: ['grey__c', 'red__c'],
      grouped: ['grey__c', 'red__c'],
      alike: ['green__c', 'grey__c', 'red__c'],
    });
  });

  it('say nothing where the clause joins them with OR or starts with NOT, or where a condition is not read', () => {
    const read = fieldsRead([
      loop('either', "WHERE Hue__c = 'warm' OR Lit__c = true"),
      loop('negated', "WHERE NOT Hue__c = 'warm'"),
      loop('inside', "WHERE (Hue__c = 'warm' AND Lit__c = true) OR DeveloperName = 'Cold'"),
      loop('bound', 'WHERE Hue__c = :hue', ', String hue'),
      loop('boundlist', 'WHERE Hue__c IN :hues', ', List<String> hues'),
      loop('alike', "WHERE Hue__c LIKE 'w\\'%'"),
      loop('empty', 'WHERE Hue__c = null'),
      loop('number', 'WHERE Depth__c = 1'),
      loop('greater', "WHERE Hue__c > 'cold'"),
      loop('escaped', "WHERE Hue__c = 'wa\\'rm'"),
      loop('nofile', "WHERE Loose__c = 'x'"),
      loop('longtext', "WHERE Note__c = 'first'"),
      loop('related', "WHERE Of__c = 'Account'"),
      loop('textofbox', "WHERE Lit__c = 'true'"),
      loop('boxoftext', 'WHERE Hue__c = true'),
      loop('label', "WHERE MasterLabel = 'Cold'"),
      loop('qualified', "WHERE QualifiedApiName = 'Cold'"),
      loop('prefix', "WHERE NamespacePrefix = 'tints'"),
      loop('textofnumber', "WHERE Depth__c = '1'"),
      loop('function', "WHERE toLabel(Tone__c) = 'Hard'"),
      `void aliased(Swatch__c s) { for (Tint_Rule__mdt rule : [SELECT t.Aim__c FROM Tint_Rule__mdt t WHERE t.Hue__c = 'warm']) s.get(rule.Aim__c); }`,
    ]);
    expect(Object.keys(read)).toHaveLength(21);
    for (const [method, fields] of Object.entries(read)) expect([method, fields]).toEqual([method, EVERY]);
  });

  it('keep every record of a list that the member can change, and of a list or a map a constant holds', () => {
    const cold = `[${SELECT} WHERE Hue__c = 'cold']`;
    const warm = `[${SELECT} WHERE DeveloperName = 'Warm']`;
    const each = 'for (Tint_Rule__mdt rule : rules) s.get(rule.Aim__c);';
    expect(
      fieldsRead([
        `void kept(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; if (rules.isEmpty() || rules.size() > 9 || !rules.contains(rules[0]) || rules.indexOf(rules[0]) > 0) return; s.get(rules[0].Aim__c); s.get(rules.get(1).Aim__c); ${each} }`,
        `void copied(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; List<Tint_Rule__mdt> more = new List<Tint_Rule__mdt>(rules); more.addAll(${warm}); ${each} }`,
        `void added(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; rules.add(Tint_Rule__mdt.getInstance('Warm')); ${each} }`,
        `void addedall(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; rules.addAll(${warm}); ${each} }`,
        `void addedlater(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; ${each} rules.addAll(${warm}); }`,
        `void assigned(Swatch__c s, Boolean flag) { List<Tint_Rule__mdt> rules = ${cold}; if (flag) rules = ${warm}; ${each} }`,
        `void later(Swatch__c s) { List<Tint_Rule__mdt> rules; rules = ${cold}; ${each} }`,
        `void handed(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; fill(rules); ${each} }`,
        `void fill(List<Tint_Rule__mdt> rules) { rules.addAll(${warm}); }`,
        `void aliased(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; List<Tint_Rule__mdt> more = rules; more.addAll(${warm}); ${each} }`,
        `void cast(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; ((List<Tint_Rule__mdt>) rules).addAll(${warm}); ${each} }`,
        `void stored(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; this.held = rules; grow(); ${each} }`,
        `void grow() { held.addAll(${warm}); }`,
        `void returned(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; ${each} give(rules); }`,
        `List<Tint_Rule__mdt> give(List<Tint_Rule__mdt> rules) { return rules; }`,
        `void removed(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; rules.remove(0); ${each} }`,
        `void put(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; rules.set(0, Tint_Rule__mdt.getInstance('Warm')); ${each} }`,
        `void indexed(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; rules[0] = Tint_Rule__mdt.getInstance('Warm'); ${each} }`,
        `void inner(Swatch__c s, Boolean flag) { List<Tint_Rule__mdt> rules = ${cold}; if (flag) { for (Integer i = 0; i < 2; i++) { rules.addAll(${warm}); } } ${each} }`,
        `void array(Swatch__c s) { Tint_Rule__mdt[] rules = ${cold}; ${each} }`,
        `void arrayadded(Swatch__c s) { Tint_Rule__mdt[] rules = ${cold}; rules.add(Tint_Rule__mdt.getInstance('Warm')); ${each} }`,
        `void copyadded(Swatch__c s) { List<Tint_Rule__mdt> first = ${cold}; List<Tint_Rule__mdt> rules = new List<Tint_Rule__mdt>(first); rules.addAll(${warm}); ${each} }`,
        `void setkept(Swatch__c s) { Set<Tint_Rule__mdt> rules = new Set<Tint_Rule__mdt>(${cold}); ${each} }`,
        `void setadded(Swatch__c s) { Set<Tint_Rule__mdt> rules = new Set<Tint_Rule__mdt>(${cold}); rules.addAll(${warm}); ${each} }`,
        `void cloned(Swatch__c s) { List<Tint_Rule__mdt> first = ${cold}; List<Tint_Rule__mdt> rules = first.clone(); rules.addAll(${warm}); ${each} }`,
        `void sorted(Swatch__c s) { List<Tint_Rule__mdt> rules = ${cold}; rules.sort(); ${each} }`,
        `void mapped(Swatch__c s) { Map<Id, Tint_Rule__mdt> byId = new Map<Id, Tint_Rule__mdt>(${cold}); byId.putAll(${warm}); for (Tint_Rule__mdt rule : byId.values()) s.get(rule.Aim__c); }`,
        `void batches(Swatch__c s) { for (List<Tint_Rule__mdt> rules : ${cold}) { ${each} } }`,
        `void batchadded(Swatch__c s) { for (List<Tint_Rule__mdt> rules : ${cold}) { rules.addAll(${warm}); ${each} } }`,
        `void loopassigned(Swatch__c s) { for (Tint_Rule__mdt rule : ${cold}) { rule = Tint_Rule__mdt.getInstance('Warm'); s.get(rule.Aim__c); } }`,
        `static final List<Tint_Rule__mdt> COLD = ${cold};`,
        `static final Map<Id, Tint_Rule__mdt> BY_ID = new Map<Id, Tint_Rule__mdt>(${cold});`,
        `List<Tint_Rule__mdt> held = ${cold};`,
        `void constant(Swatch__c s) { for (Tint_Rule__mdt rule : COLD) s.get(rule.Aim__c); }`,
        `void constantmap(Swatch__c s) { for (Tint_Rule__mdt rule : BY_ID.values()) s.get(rule.Aim__c); }`,
        `void variable(Swatch__c s) { for (Tint_Rule__mdt rule : held) s.get(rule.Aim__c); }`,
      ]),
    ).toEqual({
      kept: ['blue__c', 'grey__c'],
      // The list is only copied, and the copy is another list.
      copied: ['blue__c', 'grey__c'],
      added: EVERY,
      addedall: EVERY,
      addedlater: EVERY,
      // Each assignment gives the variable the records of its own query (decision record 0259).
      assigned: ['blue__c', 'grey__c', 'red__c'],
      later: ['blue__c', 'grey__c'],
      handed: EVERY,
      fill: [],
      aliased: EVERY,
      cast: EVERY,
      stored: EVERY,
      grow: [],
      returned: EVERY,
      give: [],
      removed: EVERY,
      put: EVERY,
      indexed: EVERY,
      inner: EVERY,
      array: ['blue__c', 'grey__c'],
      arrayadded: EVERY,
      copyadded: EVERY,
      // A set or a list that is made of the list is of the type it declares.
      setkept: ['blue__c', 'grey__c'],
      setadded: EVERY,
      cloned: EVERY,
      sorted: EVERY,
      mapped: EVERY,
      batches: ['blue__c', 'grey__c'],
      batchadded: EVERY,
      // A variable the loop assigns is of the type it declares.
      loopassigned: EVERY,
      // A constant that nothing changes holds what its query gives (decision record 0259).
      constant: ['blue__c', 'grey__c'],
      constantmap: EVERY,
      variable: EVERY,
    });
  });

  it('give one record, an item and each way of a conditional the records its query can give', () => {
    const cold = `[${SELECT} WHERE Hue__c = 'cold']`;
    const warm = `[${SELECT} WHERE DeveloperName = 'Warm']`;
    expect(
      fieldsRead([
        `void one(Swatch__c s) { Tint_Rule__mdt rule = [${SELECT} WHERE DeveloperName = 'Cold' LIMIT 1]; s.get(rule.Aim__c); }`,
        `void item(Swatch__c s) { s.get(${cold}[0].Aim__c); s.get(${warm}.get(0).Aim__c); }`,
        `void direct(Swatch__c s) { s.get([${SELECT} WHERE DeveloperName = 'Cold' LIMIT 1].Aim__c); }`,
        `void oneofways(Swatch__c s, Boolean flag) { Tint_Rule__mdt rule = flag ? [${SELECT} WHERE DeveloperName = 'Cold'] : [${SELECT} WHERE DeveloperName = 'Warm']; s.get(rule.Aim__c); }`,
        `void oneorany(Swatch__c s, Tint_Rule__mdt given) { Tint_Rule__mdt rule = given ?? [${SELECT} WHERE DeveloperName = 'Cold']; s.get(rule.Aim__c); }`,
        `void oneagain(Swatch__c s, Boolean flag) { Tint_Rule__mdt rule = [${SELECT} WHERE DeveloperName = 'Cold' LIMIT 1]; if (flag) rule = [${SELECT} WHERE DeveloperName = 'Warm' LIMIT 1]; s.get(rule.Aim__c); }`,
        `void onelater(Swatch__c s) { Tint_Rule__mdt rule; rule = [${SELECT} WHERE DeveloperName = 'Cold' LIMIT 1]; s.get(rule.Aim__c); }`,
        `void oneof(Swatch__c s, Tint_Rule__mdt rule) { s.get(rule.Aim__c); }`,
        `void onehanded(Swatch__c s) { oneof(s, [${SELECT} WHERE DeveloperName = 'Cold' LIMIT 1]); }`,
        `void coalesced(Swatch__c s, List<Tint_Rule__mdt> given) { for (Tint_Rule__mdt rule : given ?? ${cold}) s.get(rule.Aim__c); }`,
        `void coalescedboth(Swatch__c s) { List<Tint_Rule__mdt> none = null; for (Tint_Rule__mdt rule : ${warm} ?? ${cold}) s.get(rule.Aim__c); }`,
        `void ways(Swatch__c s, Boolean flag) { for (Tint_Rule__mdt rule : flag ? ${cold} : ${warm}) s.get(rule.Aim__c); }`,
        `void waylist(Swatch__c s, Boolean flag) { List<Tint_Rule__mdt> rules = flag ? ${cold} : ${warm}; for (Tint_Rule__mdt rule : rules) s.get(rule.Aim__c); }`,
        `void otherway(Swatch__c s, Boolean flag) { for (Tint_Rule__mdt rule : flag ? ${cold} : Tint_Rule__mdt.getAll().values()) s.get(rule.Aim__c); }`,
        `void unknownway(Swatch__c s, Boolean flag) { for (Tint_Rule__mdt rule : flag ? ${cold} : (List<Tint_Rule__mdt>) JSON.deserialize('[]', List<Tint_Rule__mdt>.class)) s.get(rule.Aim__c); }`,
        `void nullway(Swatch__c s, Boolean flag) { List<Tint_Rule__mdt> rules = flag ? ${cold} : null; for (Tint_Rule__mdt rule : rules) s.get(rule.Aim__c); }`,
        `void noway(Swatch__c s, Boolean flag) { List<Tint_Rule__mdt> rules = flag ? ${cold} : Elsewhere.fetch(); for (Tint_Rule__mdt rule : rules) s.get(rule.Aim__c); }`,
        `void nowayfirst(Swatch__c s, Boolean flag) { for (Tint_Rule__mdt rule : flag ? Elsewhere.fetch() : ${cold}) s.get(rule.Aim__c); }`,
        `void nowaynull(Swatch__c s) { List<Tint_Rule__mdt> rules = Elsewhere.fetch() ?? ${cold}; for (Tint_Rule__mdt rule : rules) s.get(rule.Aim__c); }`,
        `void nowayone(Swatch__c s, Boolean flag) { Tint_Rule__mdt rule = flag ? [${SELECT} WHERE DeveloperName = 'Cold' LIMIT 1] : Elsewhere.one(); s.get(rule.Aim__c); }`,
        `static final Tint_Rule__mdt ONE = [${SELECT} WHERE DeveloperName = 'Cold' LIMIT 1];`,
        `void constant(Swatch__c s) { s.get(ONE.Aim__c); }`,
        `List<Tint_Rule__mdt> chosen() { return ${cold}; }`,
        `void given(Swatch__c s) { for (Tint_Rule__mdt rule : chosen()) s.get(rule.Aim__c); }`,
      ]),
    ).toEqual({
      one: ['blue__c'],
      item: ['blue__c', 'grey__c', 'red__c'],
      direct: ['blue__c'],
      oneofways: ['blue__c', 'red__c'],
      oneorany: EVERY,
      oneagain: EVERY,
      onelater: EVERY,
      // The record that its call gives (decision record 0259).
      oneof: ['blue__c'],
      onehanded: [],
      coalesced: EVERY,
      coalescedboth: ['blue__c', 'grey__c', 'red__c'],
      ways: ['blue__c', 'grey__c', 'red__c'],
      waylist: ['blue__c', 'grey__c', 'red__c'],
      otherway: EVERY,
      unknownway: EVERY,
      nullway: ['blue__c', 'grey__c'],
      // A way of no known type, as what a class outside the snapshot gives, can give any record.
      noway: EVERY,
      nowayfirst: EVERY,
      nowaynull: EVERY,
      nowayone: EVERY,
      constant: ['blue__c'],
      chosen: [],
      // The records a method gives back are those its query gives (decision record 0230).
      given: ['blue__c', 'grey__c'],
    });
  });

  it('are not read in a query in a text, which gives every record', () => {
    const each = (text: string): string => `for (Tint_Rule__mdt rule : Database.query(${text})) s.get(rule.Aim__c);`;
    const COLD = `'${SELECT} WHERE Hue__c = \\'cold\\''`;
    const query = (name: string, where: string): string =>
      `void ${name}(Swatch__c s) { ${each(`'${SELECT} WHERE ${where}'`)} }`;
    const read = fieldsRead(
      [
        `void whole(Swatch__c s) { ${each(COLD)} }`,
        `void built(Swatch__c s) { String hue = 'cold'; String text = '${SELECT} WHERE Hue__c = \\'' + hue + '\\''; ${each('text')} }`,
        `static final String HUE = 'cold';`,
        `void ofconstant(Swatch__c s) { ${each(`'${SELECT} WHERE Hue__c = \\'' + HUE + '\\''`)} }`,
        `void either(Swatch__c s, Boolean flag) { String hue = flag ? 'cold' : 'none'; ${each(`'${SELECT} WHERE Hue__c = \\'' + hue + '\\''`)} }`,
        `void value(Swatch__c s, String hue) { ${each(`'${SELECT} WHERE Hue__c = \\'' + hue + '\\''`)} }`,
        `void more(Swatch__c s, String more) { ${each(`${COLD} + more`)} }`,
        `void handed(Swatch__c s) { run(s, ${COLD}); run(s, '${SELECT} WHERE DeveloperName = \\'Warm\\''); }`,
        `void run(Swatch__c s, String text) { ${each('text')} }`,
        // A loop is followed as if it ran once (decision record 0090): the text that is read is the one of the first
        // round, and a later round runs another.
        `void later(Swatch__c s) { String q = ${COLD}; for (Integer i = 0; i < 2; i++) { ${each('q')} q = '${SELECT}'; } }`,
        `void longer(Swatch__c s, Integer n) { String q = ${COLD}; while (n-- > 0) { ${each('q')} q += ' OR Lit__c = true'; } }`,
        `void other(Swatch__c s, List<String> hues) { String hue = 'cold'; for (String one : hues) { ${each(`'${SELECT} WHERE Hue__c = \\'' + hue + '\\''`)} hue = 'warm'; } }`,
        // The text is put on one line to be read, so the white space between its quotes is not the code's.
        query('spaced', "Hue__c != \\'two words\\'"),
        query('tabbed', "Hue__c != \\'two\\twords\\'"),
        query('broken', "Hue__c NOT IN (\\'two\\nwords\\')"),
        query('slashed', "Hue__c != \\'two\\\\\\\\\\' AND Tone__c != \\'two\\twords\\'"),
        // In a query in brackets the text is as the code writes it. Whether Salesforce takes two spaces for one is not
        // known, so a record that holds the text with one space can meet either condition.
        loop('wide', "WHERE Hue__c = 'two  words'"),
        loop('notwide', "WHERE Hue__c != 'two  words'"),
      ],
      (source) => {
        source.field('Swatch__c', 'White__c', '<type>Text</type>');
        record(source, 'Wide', { Aim__c: 'White__c', Hue__c: 'two words', Tone__c: 'two words' });
      },
    );
    const all = [...EVERY, 'white__c'];
    expect(read).toEqual({
      whole: all,
      built: all,
      ofconstant: all,
      either: all,
      value: all,
      more: all,
      // The names are of the records, and not of the characters of the call.
      handed: [],
      run: all,
      later: all,
      longer: all,
      other: all,
      spaced: all,
      tabbed: all,
      broken: all,
      slashed: all,
      wide: ['grey__c', 'white__c'],
      notwide: all,
    });
  });

  it('read a condition that the code checks itself as one of the query', () => {
    // `Warm` and `Mild` hold `warm`, which name the red and the green field, and `Bare` holds no value.
    expect(
      fieldsRead([
        `void incode(Swatch__c s) { for (Tint_Rule__mdt rule : [${SELECT}]) { if (rule.Hue__c != 'cold') continue; s.get(rule.Aim__c); } }`,
        `void inbranch(Swatch__c s) { for (Tint_Rule__mdt rule : Tint_Rule__mdt.getAll().values()) if (rule.Hue__c == 'cold') s.get(rule.Aim__c); }`,
      ]),
    ).toEqual({ incode: ['blue__c', 'grey__c'], inbranch: ['blue__c', 'grey__c'] });
  });

  it('read a checkbox that the code checks itself', () => {
    const each = (condition: string): string =>
      `for (Tint_Rule__mdt rule : Tint_Rule__mdt.getAll().values()) if (${condition}) s.get(rule.Aim__c);`;
    expect(
      fieldsRead([
        `void lit(Swatch__c s) { ${each('rule.Lit__c')} }`,
        `void unlit(Swatch__c s) { ${each('!rule.Lit__c')} }`,
        `void both(Swatch__c s) { ${each("rule.Lit__c && rule.Hue__c == 'warm'")} }`,
        `void istrue(Swatch__c s) { ${each('rule.Lit__c == true')} }`,
        `void isfalse(Swatch__c s) { ${each('false == rule.Lit__c')} }`,
        `void nottrue(Swatch__c s) { ${each('rule.Lit__c != TRUE')} }`,
      ]),
    ).toEqual({
      // `Bare` gives the box no value, so it can be on either side.
      lit: ['grey__c', 'red__c'],
      unlit: ['blue__c', 'green__c', 'grey__c'],
      both: ['grey__c', 'red__c'],
      istrue: ['grey__c', 'red__c'],
      isfalse: ['blue__c', 'green__c', 'grey__c'],
      nottrue: ['blue__c', 'green__c', 'grey__c'],
    });
  });

  it('take a text with a character outside ASCII for one that can be equal to any text', () => {
    const read = fieldsRead(
      [
        loop('marked', "WHERE Hue__c = 'cafe'"),
        loop('asked', "WHERE Hue__c = 'caf\u00e9'"),
        loop('exactly', "WHERE Hue__c != 'caf\u00e9'"),
        loop('other', "WHERE Hue__c != 'cafe'"),
      ],
      (source) => {
        source.field('Swatch__c', 'Black__c', '<type>Text</type>');
        record(source, 'Dark', { Aim__c: 'Black__c', Hue__c: 'caf\u00e9' });
      },
    );
    // `Warm` and `Mild` hold `warm`, `Cold` holds `cold`, and `Bare` holds no value.
    expect(read['marked']).toEqual(['black__c', 'grey__c']);
    expect(read['asked']).toEqual(['black__c', ...EVERY]);
    expect(read['exactly']).toEqual(EVERY);
    expect(read['other']).toEqual(['black__c', ...EVERY]);
  });

  it('keep the fields of one record together, and leave a record of a package by its name without the prefix', () => {
    const read = fieldsRead(
      [
        // The name is made of two fields of one record. `Stern` is lit and `Helm` is not.
        `void pairs(Swatch__c s) { for (Tint_Rule__mdt rule : [SELECT Fore__c, Aft__c FROM Tint_Rule__mdt WHERE Lit__c = true]) s.get(rule.Fore__c + rule.Aft__c); }`,
        `void allpairs(Swatch__c s) { for (Tint_Rule__mdt rule : [SELECT Fore__c, Aft__c FROM Tint_Rule__mdt]) s.get(rule.Fore__c + rule.Aft__c); }`,
        loop('packaged', "WHERE DeveloperName = 'Dusk'"),
        loop('unpackaged', "WHERE DeveloperName != 'Dusk'"),
        loop('dawn', "WHERE DeveloperName = 'Dawn'"),
        loop('whole', "WHERE DeveloperName = 'tints__Dusk'"),
      ],
      (source) => {
        source.field('Swatch__c', 'Black__c', '<type>Text</type>');
        source.field('Swatch__c', 'White__c', '<type>Text</type>');
        source.field('Tint_Rule__mdt', 'Fore__c', '<type>Text</type>');
        source.field('Tint_Rule__mdt', 'Aft__c', '<type>Text</type>');
        record(source, 'Stern', { Fore__c: 'Bla', Aft__c: 'ck__c', Lit__c: 'true' });
        record(source, 'Helm', { Fore__c: 'Whi', Aft__c: 'te__c', Lit__c: 'false' });
        record(source, 'tints__Dusk', { Aim__c: 'Black__c' });
        // The prefix of a package can hold a single `_`.
        record(source, 'my_tints__Dawn', { Aim__c: 'White__c' });
      },
    );
    // No name is made of the fields of two records, such as `Blate__c`.
    expect(read['allpairs']).toEqual(['black__c', 'white__c']);
    expect(read['pairs']).toEqual(['black__c']);
    expect(read['packaged']).toEqual(['black__c']);
    expect(read['unpackaged']).toEqual([...EVERY, 'white__c'].sort());
    expect(read['dawn']).toEqual(['white__c']);
    // The name with its prefix is not what `DeveloperName` holds, as far as is known: the record is kept all the same.
    expect(read['whole']).toEqual(['black__c']);
  });
});

// What a condition of a query compares a field with, where that is no text of the query but what the code gives (decision
// record 0230).
describe('a condition with a bind of a query of a custom metadata type', () => {
  it('chooses the records by a value that the code writes', () => {
    /** A method that declares `value` first, where it is given, and reads the field each record of the query names. */
    const by = (name: string, where: string, value = ''): string =>
      `void ${name}(Swatch__c s) { ${value} for (Tint_Rule__mdt rule : [${SELECT} WHERE ${where}]) s.get(rule.Aim__c); }`;
    expect(
      fieldsRead(
        [
          `static final String COLD = 'cold';`,
          `static final String BUILT = 'co' + 'ld';`,
          `static final Boolean LIT = true;`,
          `static final String FETCHED = Elsewhere.hue();`,
          `static final Object ANY = 'cold';`,
          `static final Id KEY = 'cold';`,
          `static String open = 'cold';`,
          by('constant', 'Hue__c = :COLD'),
          by('ofclass', 'Hue__c = :Tints.WARM'),
          by('built', 'Hue__c = :BUILT'),
          by('plain', "Hue__c = :'cold'"),
          by('loose', "Hue__c = :' COLD'"),
          by('ways', "Hue__c = :(s == null ? 'cold' : 'none')"),
          by('local', 'Hue__c = :hue', `String hue = 'cold';`),
          by('oflocal', 'Hue__c = :hue', `String first = COLD; final String hue = first;`),
          by('unequal', 'Hue__c != :COLD'),
          by('angled', "Hue__c <> :'Cold'"),
          by('unequalways', "Hue__c != :(s == null ? 'cold' : 'warm')"),
          by('lit', 'Lit__c = :LIT'),
          by('unlit', 'Lit__c != :lit', 'Boolean lit = TRUE;'),
          by('named', "DeveloperName = :'Cold'"),
          by('gone', "DeveloperName = :'Gone'"),
          by('notgone', "DeveloperName != :'Gone'"),
          by('beside', "Hue__c = :hue AND Lit__c = true AND Tone__c LIKE 'x%'", `String hue = 'warm';`),
          // The value is one of the texts a variable can be (decision record 0259), is not known, or is none of the kind
          // of the field.
          by('again', 'Hue__c = :hue', `String hue = 'cold'; hue = 'warm';`),
          by('later', 'Hue__c = :hue', `String hue; hue = 'cold';`),
          by('nothing', 'Hue__c = :hue', `String hue = null;`),
          by('fetched', 'Hue__c = :FETCHED'),
          by('ofobject', 'Hue__c = :ANY'),
          by('ofid', 'Hue__c = :KEY'),
          by('member', 'Hue__c = :open'),
          by('called', "Hue__c = :'cold'.trim()"),
          by('lookup', 'Hue__c = :s.Name'),
          by('wrongtext', "Lit__c = :'true'"),
          by('wrongflag', 'Hue__c = :LIT'),
          by('number', "Depth__c = :'1'"),
          by('nofile', "Loose__c = :'x'"),
          by('list', 'Hue__c IN :hues', `List<String> hues = new List<String>{ 'cold' };`),
          by('setof', 'Hue__c IN :(new Set<String>{ COLD })'),
          by('like', 'Hue__c LIKE :COLD'),
          by('either', "Hue__c = :COLD OR Hue__c = 'warm'"),
          by('not', 'NOT Hue__c = :COLD'),
          `void intext(Swatch__c s) { String hue = 'cold'; for (Tint_Rule__mdt rule : Database.query('${SELECT} WHERE Hue__c = :hue')) s.get(rule.Aim__c); }`,
        ],
        (source) => {
          source.apexClass('Tints', `public class Tints { public static final String WARM = 'warm'; }\n`);
        },
      ),
    ).toEqual({
      constant: ['blue__c', 'grey__c'],
      ofclass: ['green__c', 'grey__c', 'red__c'],
      built: ['blue__c', 'grey__c'],
      plain: ['blue__c', 'grey__c'],
      loose: ['blue__c', 'grey__c'],
      ways: ['blue__c', 'grey__c'],
      local: ['blue__c', 'grey__c'],
      oflocal: ['blue__c', 'grey__c'],
      unequal: ['green__c', 'grey__c', 'red__c'],
      // Only a record that holds exactly the text is sure not to meet `!=`.
      angled: EVERY,
      // A record that holds one of the two values meets the condition where the code gives the other.
      unequalways: EVERY,
      lit: ['grey__c', 'red__c'],
      unlit: ['blue__c', 'green__c', 'grey__c'],
      named: ['blue__c'],
      gone: [NOT_KNOWN],
      notgone: EVERY,
      beside: ['grey__c'],
      again: ['green__c', 'grey__c', 'red__c'],
      later: ['blue__c', 'grey__c'],
      nothing: EVERY,
      fetched: EVERY,
      ofobject: EVERY,
      ofid: EVERY,
      member: ['blue__c', 'grey__c'],
      called: ['blue__c', 'grey__c'],
      lookup: EVERY,
      wrongtext: EVERY,
      wrongflag: EVERY,
      number: EVERY,
      nofile: EVERY,
      list: ['blue__c', 'grey__c'],
      setof: ['blue__c', 'grey__c'],
      like: ['blue__c', 'grey__c'],
      either: EVERY,
      not: EVERY,
      intext: EVERY,
    });
  });

  it('chooses them by what every call of the method gives its parameter', () => {
    const HUE = 'WHERE Hue__c = :hue';
    const read = fieldsRead([
      loop('once', HUE, ', String hue'),
      loop('twice', HUE, ', String hue'),
      loop('unlike', 'WHERE Hue__c != :hue', ', String hue'),
      loop('unliketwo', 'WHERE Hue__c != :hue', ', String hue'),
      loop('flagged', 'WHERE Lit__c = :lit', ', Boolean lit'),
      loop('nested', HUE, ', String hue'),
      loop('asked', 'WHERE DeveloperName = :name', ', String name'),
      `private void through(Swatch__c s, String hue) { nested(s, hue); }`,
      `void calls(Swatch__c s) {`,
      `  once(s, 'cold');`,
      `  twice(s, 'cold'); twice(s, 'none');`,
      `  unlike(s, 'cold');`,
      `  unliketwo(s, 'cold'); unliketwo(s, 'warm');`,
      `  flagged(s, true);`,
      `  through(s, 'cold');`,
      `  asked(s, 'Warm'); asked(s, 'Gone');`,
      `}`,
      // A value is not known, the method assigns the parameter, code outside the snapshot or none calls it, or it calls
      // itself.
      loop('unsure', HUE, ', String hue'),
      loop('withnull', HUE, ', String hue'),
      `void changed(Swatch__c s, String hue) { hue = hue.trim(); for (Tint_Rule__mdt rule : [${SELECT} ${HUE}]) s.get(rule.Aim__c); }`,
      `@AuraEnabled public static void offered(Swatch__c s, String hue) { for (Tint_Rule__mdt rule : [${SELECT} ${HUE}]) s.get(rule.Aim__c); }`,
      loop('uncalled', HUE, ', String hue'),
      `void again(Swatch__c s, String hue) { for (Tint_Rule__mdt rule : [${SELECT} ${HUE}]) s.get(rule.Aim__c); if (hue == null) again(s, hue); }`,
      loop('unsuretoo', HUE, ', String hue'),
      `void sure(Swatch__c s) { unsuretoo(s, 'cold'); throughany(s, 'cold'); }`,
      // A record that nothing is known to ask for is none that the snapshot lacks.
      loop('uncallednamed', 'WHERE DeveloperName = :name', ', String name'),
      // A flag that a method hands to itself, also through another or as a constructor, is the one that the others give.
      `void lit(Swatch__c s, Boolean lit) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Lit__c = :lit]) s.get(rule.Aim__c); if (s != null) lit(s, lit); }`,
      `void there(Swatch__c s, Boolean lit) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Lit__c = :lit]) s.get(rule.Aim__c); back(s, lit); }`,
      `void back(Swatch__c s, Boolean lit) { there(s, lit); }`,
      // A method is given what its caller is given and what others give it, whichever of the two is read first.
      loop('nearer', 'WHERE Lit__c = :lit', ', Boolean lit'),
      `void on(Swatch__c s, Boolean lit) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Lit__c = :lit]) s.get(rule.Aim__c); nearer(s, lit); onward(s, lit); onwardboth(s, lit); }`,
      loop('onward', 'WHERE Lit__c = :lit', ', Boolean lit'),
      loop('onwardboth', 'WHERE Lit__c = :lit', ', Boolean lit'),
      `void onany(Swatch__c s, Boolean lit) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Lit__c = :lit]) s.get(rule.Aim__c); onwardany(s, lit); }`,
      loop('onwardany', 'WHERE Lit__c = :lit', ', Boolean lit'),
      `void ons(Swatch__c s) { on(s, true); onwardboth(s, false); onany(s, s.IsDeleted); onwardany(s, true); }`,
      // Nothing says what methods that only call each other are given, and they say nothing of what they give another.
      `void hither(Swatch__c s, Boolean lit) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Lit__c = :lit]) s.get(rule.Aim__c); thither(s, lit); apart(s, lit); wide(s, lit); }`,
      loop('apart', 'WHERE Lit__c = :lit', ', Boolean lit'),
      loop('wide', 'WHERE Lit__c = :lit', ', Boolean lit'),
      `void aparts(Swatch__c s) { apart(s, true); wide(s, true); }`,
      `void thither(Swatch__c s, Boolean lit) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Lit__c = :lit]) s.get(rule.Aim__c); hither(s, lit); }`,
      `void turned(Swatch__c s, Boolean lit) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Lit__c = :lit]) s.get(rule.Aim__c); if (s != null) turned(s, !lit); }`,
      `class Rounds { Rounds(Swatch__c s, Boolean lit) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Lit__c = :lit]) s.get(rule.Aim__c); if (s != null) new Rounds(s, lit); } }`,
      `void flags(Swatch__c s) { lit(s, true); back(s, false); turned(s, true); new Rounds(s, true); }`,
      loop('throughany', HUE, ', String hue'),
      `public void open(Swatch__c s, String hue) { throughany(s, hue); }`,
      `void others(Swatch__c s) {`,
      `  unsure(s, 'cold'); unsure(s, s.Name); unsuretoo(s, s.Name);`,
      `  withnull(s, 'cold'); withnull(s, null);`,
      `  changed(s, 'cold'); offered(s, 'cold'); again(s, 'cold');`,
      `}`,
    ]);
    expect(read).toEqual({
      once: ['blue__c', 'grey__c'],
      twice: ['blue__c', 'grey__c'],
      unlike: ['green__c', 'grey__c', 'red__c'],
      unliketwo: EVERY,
      flagged: ['grey__c', 'red__c'],
      nested: ['blue__c', 'grey__c'],
      asked: [NOT_KNOWN, 'red__c'],
      through: [],
      calls: [],
      unsure: EVERY,
      unsuretoo: EVERY,
      sure: [],
      uncallednamed: EVERY,
      lit: ['grey__c', 'red__c'],
      there: ['blue__c', 'green__c', 'grey__c'],
      back: [],
      nearer: ['grey__c', 'red__c'],
      on: ['grey__c', 'red__c'],
      onward: ['grey__c', 'red__c'],
      onwardboth: EVERY,
      onany: EVERY,
      onwardany: EVERY,
      ons: [],
      apart: ['grey__c', 'red__c'],
      wide: ['grey__c', 'red__c'],
      aparts: [],
      hither: EVERY,
      thither: EVERY,
      turned: EVERY,
      flags: [],
      withnull: EVERY,
      changed: EVERY,
      offered: EVERY,
      uncalled: EVERY,
      again: EVERY,
      throughany: EVERY,
      open: [],
      others: [],
    });
  });

  it('chooses those that a method gives back by what the call gives it', () => {
    const all = (call: string): string => `for (Tint_Rule__mdt rule : ${call}) s.get(rule.Aim__c);`;
    const read = fieldsRead(
      [
        `List<Tint_Rule__mdt> fetch(String hue) { return [${SELECT} WHERE Hue__c = :hue]; }`,
        `List<Tint_Rule__mdt> held(String hue) { List<Tint_Rule__mdt> rules = [${SELECT} WHERE Hue__c = :hue]; System.debug(rules.size()); return rules; }`,
        `Tint_Rule__mdt one(String name) { return [${SELECT} WHERE DeveloperName = :name LIMIT 1]; }`,
        `Tint_Rule__mdt first(String hue) { List<Tint_Rule__mdt> rules = [${SELECT} WHERE Hue__c = :hue]; if (rules.isEmpty()) return null; return rules[0]; }`,
        `List<Tint_Rule__mdt> both(String hue, Boolean lit) { if (lit) return [${SELECT} WHERE Hue__c = :hue AND Lit__c = :lit]; return [${SELECT} WHERE Hue__c = :hue]; }`,
        `List<Tint_Rule__mdt> through(String hue) { return fetch(hue); }`,
        `Tint_Rule__mdt byName() { return Tint_Rule__mdt.getInstance('Cold'); }`,
        `List<Tint_Rule__mdt> alsolit(String hue) { return [${SELECT} WHERE Lit__c = true AND Hue__c = :hue]; }`,
        `void cold(Swatch__c s) { ${all("fetch('cold')")} }`,
        `void warm(Swatch__c s) { ${all("fetch('warm')")} }`,
        `void inlist(Swatch__c s) { List<Tint_Rule__mdt> rules = held('warm'); ${all('rules')} }`,
        `void byone(Swatch__c s) { s.get(one('Warm').Aim__c); }`,
        `void bygone(Swatch__c s) { s.get(one('Gone').Aim__c); }`,
        `void byfirst(Swatch__c s) { s.get(first('cold').Aim__c); }`,
        `void byboth(Swatch__c s) { ${all("both('cold', true)")} }`,
        `void bythrough(Swatch__c s) { ${all("through('cold')")} }`,
        `void byinstance(Swatch__c s) { s.get(byName().Aim__c); }`,
        `void byalsolit(Swatch__c s) { ${all("alsolit('warm')")} }`,
        // The value a call gives is a parameter of the member that calls, of which its own calls say what it is.
        `void handed(Swatch__c s, String hue) { ${all('fetch(hue)')} }`,
        `void hands(Swatch__c s) { handed(s, 'cold'); }`,
        `void unknown(Swatch__c s) { ${all('fetch(s.Name)')} }`,
        // What the list that is given back can hold is not known, or not every way gives back what a query chose.
        `List<Tint_Rule__mdt> added(String hue) { List<Tint_Rule__mdt> rules = [${SELECT} WHERE Hue__c = :hue]; rules.add(null); return rules; }`,
        `List<Tint_Rule__mdt> either(String hue) { if (hue == null) return Tint_Rule__mdt.getAll().values(); return [${SELECT} WHERE Hue__c = :hue]; }`,
        `static List<Tint_Rule__mdt> cache;`,
        `List<Tint_Rule__mdt> cached(String hue) { return cache = [${SELECT} WHERE Hue__c = :hue]; }`,
        `void more() { cache.addAll([${SELECT}]); }`,
        `void bycached(Swatch__c s) { List<Tint_Rule__mdt> rules = cached('cold'); more(); ${all('rules')} }`,
        `void bycache(Swatch__c s) { List<Tint_Rule__mdt> rules = cache = [${SELECT} WHERE Hue__c = 'cold']; more(); ${all('rules')} }`,
        `void byadded(Swatch__c s) { ${all("added('cold')")} }`,
        `void byeither(Swatch__c s) { ${all("either('cold')")} }`,
        `void byadding(Swatch__c s) { List<Tint_Rule__mdt> rules = held('warm'); rules.addAll(fetch('cold')); ${all('rules')} }`,
        // Each method that can run for the call says what it gives.
        `void ofshelf(Swatch__c s, Shelf shelf) { ${all("shelf.rules('cold')")} }`,
        `void oftop(Swatch__c s, Shelf.Brim shelf) { ${all("shelf.rules('cold')")} }`,
        `void ofopen(Swatch__c s, OpenShelf shelf) { ${all("shelf.rules('cold')")} }`,
        `void ofledge(Swatch__c s, Ledge ledge) { ${all("ledge.rules('cold')")} }`,
        // A method that calls itself, also through another.
        `List<Tint_Rule__mdt> itself(String hue) { if (hue == 'none') return itself('cold'); return [${SELECT} WHERE Hue__c = :hue]; }`,
        `List<Tint_Rule__mdt> there(String hue) { if (hue == 'none') back(hue); return [${SELECT} WHERE Hue__c = :hue]; }`,
        `List<Tint_Rule__mdt> back(String hue) { return there(hue); }`,
        `void byitself(Swatch__c s) { ${all("itself('cold')")} }`,
        `void bythere(Swatch__c s) { ${all("there('cold')")} }`,
        `void byback(Swatch__c s) { ${all("back('cold')")} }`,
      ],
      (source) => {
        const rules = (head: string, where: string): string =>
          `${head} List<Tint_Rule__mdt> rules(String hue) { return [${SELECT} WHERE ${where}]; }`;
        source.apexClass(
          'Shelf',
          `public virtual class Shelf implements Ledge { ${rules('public virtual', 'Hue__c = :hue')} public class Brim extends Shelf { ${rules('public override', "DeveloperName = 'Warm'")} } }\n`,
        );
        // A method without a body says nothing of what it gives, though one that has a body runs for it.
        source.apexClass('Ledge', `public interface Ledge { List<Tint_Rule__mdt> rules(String hue); }\n`);
        // Code outside the snapshot can override a virtual method of a global class.
        source.apexClass(
          'OpenShelf',
          `global virtual class OpenShelf { ${rules('global virtual', 'Hue__c = :hue')} }\n`,
        );
      },
    );
    expect(read).toEqual({
      ...Object.fromEntries(
        [
          ...['fetch', 'held', 'one', 'first', 'both', 'through', 'byname', 'hands', 'added', 'either'],
          ...['itself', 'there', 'back', 'alsolit', 'cached', 'more'],
        ].map((name) => [name, []]),
      ),
      cold: ['blue__c', 'grey__c'],
      warm: ['green__c', 'grey__c', 'red__c'],
      inlist: ['green__c', 'grey__c', 'red__c'],
      byone: ['red__c'],
      bygone: [NOT_KNOWN],
      byfirst: ['blue__c', 'grey__c'],
      // Both ways ask for the hue, and only one for the flag.
      byboth: ['blue__c', 'grey__c'],
      bythrough: ['blue__c', 'grey__c'],
      byinstance: ['blue__c'],
      byalsolit: ['grey__c', 'red__c'],
      bycached: EVERY,
      bycache: EVERY,
      handed: ['blue__c', 'grey__c'],
      unknown: EVERY,
      byadded: EVERY,
      byeither: EVERY,
      byadding: EVERY,
      ofshelf: ['blue__c', 'grey__c', 'red__c'],
      oftop: ['red__c'],
      ofopen: EVERY,
      ofledge: EVERY,
      byitself: EVERY,
      bythere: EVERY,
      byback: EVERY,
    });
  });

  it('goes with the text that a method gives back of a record, by what the call gives it', () => {
    const read = fieldsRead([
      `String aim(String hue) { return [${SELECT} WHERE Hue__c = :hue LIMIT 1].Aim__c; }`,
      `String aimOf(String name) { Tint_Rule__mdt rule = [${SELECT} WHERE DeveloperName = :name LIMIT 1]; return rule.Aim__c; }`,
      `String notOf(String name) { return [${SELECT} WHERE DeveloperName != :name LIMIT 1].Aim__c; }`,
      `String litAim(Boolean lit) { return [${SELECT} WHERE Lit__c = :lit LIMIT 1].Aim__c; }`,
      `String warmOnly(String hue) { if (hue == 'warm') return [${SELECT} WHERE Hue__c = :hue LIMIT 1].Aim__c; return 'Blue__c'; }`,
      `void cold(Swatch__c s) { s.get(aim('cold')); }`,
      `void loosely(Swatch__c s) { s.get(aim(' COLD')); }`,
      `void marked(Swatch__c s) { s.get(aim('caf\u00e9')); }`,
      `void named(Swatch__c s) { s.get(aimOf('Mild')); }`,
      `void gone(Swatch__c s) { s.get(aimOf('Gone')); }`,
      `void none(Swatch__c s) { s.get(aimOf(null)); }`,
      `void any(Swatch__c s) { s.get(aimOf(s.Name)); }`,
      `void namedloosely(Swatch__c s) { s.get(aimOf(' mild')); }`,
      `void unnamed(Swatch__c s) { s.get(notOf('Mild')); }`,
      `void unnamedgone(Swatch__c s) { s.get(notOf('Gone')); }`,
      `void lit(Swatch__c s) { s.get(litAim(true)); }`,
      `void warm(Swatch__c s) { s.get(warmOnly('warm')); }`,
      `void other(Swatch__c s) { s.get(warmOnly('cold')); }`,
      `void otherloosely(Swatch__c s) { s.get(warmOnly(' WARM')); }`,
      // The text the code asks for is one that the query takes for that of two records.
      `String spaced(String hue) { if (hue == ' warm') return [${SELECT} WHERE Hue__c = :hue LIMIT 1].Aim__c; return 'Blue__c'; }`,
      `void byspaced(Swatch__c s) { s.get(spaced(' warm')); }`,
      `String joined(String hue) { String name = hue == ' warm' ? [${SELECT} WHERE Hue__c = :hue LIMIT 1].Aim__c : 'Blue__'; return name + (hue == null ? 'x' : ''); }`,
      `void byjoined(Swatch__c s) { s.get(joined(' warm')); }`,
      // A variable that the code only ever gives texts it writes holds the one it was given last.
      `void oflocal(Swatch__c s) { String hue = 'cold'; s.get(aim(hue)); }`,
      `void ofgone(Swatch__c s) { String name = 'Gone'; s.get(aimOf(name)); }`,
      `void ofchanged(Swatch__c s) { String hue = 'cold'; hue = 'none'; s.get(aim(hue)); }`,
      // A parameter of the member that calls: only the calls that name a record the snapshot lacks give a text that is
      // not known.
      `void handed(Swatch__c s, String name) { s.get(aimOf(name)); }`,
      `void hands(Swatch__c s) { handed(s, 'Cold'); }`,
      `void handedgone(Swatch__c s, String name) { s.get(aimOf(name)); }`,
      `void handsgone(Swatch__c s) { handedgone(s, 'Cold'); handedgone(s, 'Gone'); }`,
      `void handedother(Swatch__c s, String name) { s.get(notOf(name)); }`,
      `void handsother(Swatch__c s) { handedother(s, 'Cold'); }`,
      `public void open(Swatch__c s, String name) { s.get(aimOf(name)); }`,
      // The value can be `null`, or a text that is not shown.
      `void ornull(Swatch__c s, Boolean flag) { s.get(notOf(flag ? 'Mild' : null)); }`,
      `void nullor(Swatch__c s, Boolean flag) { s.get(warmOnly(flag ? null : 'warm')); }`,
      `void litornull(Swatch__c s, Boolean flag) { s.get(litAim(flag ? true : null)); }`,
      `void withnull(Swatch__c s) { s.get(warmOnly('warm' + null)); }`,
      `void nulls(Swatch__c s, Boolean flag) { s.get(warmOnly(flag ? null : null)); }`,
      `void nullsor(Swatch__c s, Boolean flag) { s.get(warmOnly(flag ? (s == null ? null : null) : 'warm')); }`,
      // Not every call of the method is known, and one that is names a record the snapshot lacks: the method says so.
      `void shared(Swatch__c s, String name, String end) { s.get(aimOf(name) + end); }`,
      `void sharedgone(Swatch__c s) { shared(s, 'Gone', ''); }`,
      `public void sharedopen(Swatch__c s, String name) { shared(s, name, ''); }`,
    ]);
    expect(read).toEqual({
      ...Object.fromEntries(
        [
          ...['aim', 'aimof', 'notof', 'litaim', 'warmonly', 'hands', 'handsgone', 'handsother', 'spaced', 'joined'],
          'sharedgone',
        ].map((name) => [name, []]),
      ),
      cold: ['blue__c', 'grey__c'],
      loosely: ['blue__c', 'grey__c'],
      // How Salesforce compares the letter is not known here, so every record stays.
      marked: EVERY,
      named: ['green__c'],
      gone: [NOT_KNOWN],
      none: [],
      any: EVERY,
      namedloosely: ['green__c'],
      unnamed: ['blue__c', 'grey__c', 'red__c'],
      unnamedgone: EVERY,
      lit: ['grey__c', 'red__c'],
      warm: ['green__c', 'grey__c', 'red__c'],
      other: ['blue__c'],
      otherloosely: ['blue__c'],
      byspaced: ['green__c', 'grey__c', 'red__c'],
      byjoined: ['green__c', 'grey__c', 'red__c'],
      oflocal: ['blue__c', 'grey__c'],
      ofgone: [NOT_KNOWN],
      // No record holds `none`, and one of them holds no value that is known.
      ofchanged: ['grey__c'],
      handed: ['blue__c'],
      handedgone: [NOT_KNOWN, 'blue__c'],
      handedother: ['green__c', 'grey__c', 'red__c'],
      open: EVERY,
      ornull: EVERY,
      nullor: EVERY,
      litornull: EVERY,
      withnull: EVERY,
      nulls: ['blue__c'],
      nullsor: EVERY,
      shared: [NOT_KNOWN],
      // The call gives the end of the name, though it is empty.
      sharedopen: EVERY,
    });
  });

  it('is not one on the record that a variable holds, whatever the number of the variable', () => {
    // The first variable of the first method that is read has the number of the second parameter (record 0171).
    expect(
      fieldsRead([
        `private void first(Tint_Rule__mdt rule, String hue, Swatch__c s) { s.get(same(rule.Aim__c)); }`,
        `private String same(String text) { return text; }`,
        `void calls(Swatch__c s) { first(null, 'cold', s); }`,
      ]),
    ).toEqual({ first: EVERY, same: [], calls: [] });
  });

  it('gives the same for methods that call each other in whatever order the class declares them', () => {
    const orders = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    const inEach = (members: readonly string[]): Record<string, string[]>[] =>
      orders.map((order) => fieldsRead(order.map((index) => members[index] ?? '')));
    // The records that a method gives back, and the texts.
    const records = inEach([
      `private static Tint_Rule__mdt first(Swatch__c s) { s.get(second(s)); return [${SELECT} WHERE DeveloperName = 'Cold' LIMIT 1]; }`,
      `private static String second(Swatch__c s) { return third(s); }`,
      `private static String third(Swatch__c s) { return first(s).Aim__c; }`,
    ]);
    for (const one of records) expect(one).toEqual({ first: EVERY, second: [], third: [] });
    const texts = inEach([
      `private static String first(Swatch__c s, Integer count) { s.get(second(s, count)); return count > 1 ? 'Red__c' : second(s, count); }`,
      `private static String second(Swatch__c s, Integer count) { return count > 2 ? 'Blue__c' : third(s, count); }`,
      `private static String third(Swatch__c s, Integer count) { s.get(second(s, count)); return first(s, count); }`,
    ]);
    const both = [NOT_KNOWN, 'blue__c', 'red__c'];
    for (const one of texts) expect(one).toEqual({ first: both, second: [], third: both });
    // A text that is longer each time the methods call each other: a name is made after two calls, or after four.
    const longer = inEach([
      `private static String first(Integer count) { return count > 1 ? 'e__c' : 'lu' + second(count); }`,
      `private static String second(Integer count) { return count > 2 ? 'B' + first(count) : first(count); }`,
      `void reads(Swatch__c s) { s.get(second(1)); }`,
    ]);
    for (const one of longer) expect(one).toEqual({ first: [], second: [], reads: [NOT_KNOWN, 'blue__c'] });
    // Five that call each other in a circle: each gives back what all of them name.
    const circle = fieldsRead([
      `private static String a(Integer count) { return count > 1 ? 'Red__c' : b(count); }`,
      `private static String b(Integer count) { return count > 2 ? 'Blue__c' : c(count); }`,
      `private static String c(Integer count) { return count > 3 ? 'Green__c' : d(count); }`,
      `private static String d(Integer count) { return count > 4 ? 'Grey__c' : e(count); }`,
      `private static String e(Integer count) { return count > 5 ? 'Grey__c' : a(count); }`,
      ...['a', 'b', 'c', 'd', 'e'].map((name) => `void of${name}(Swatch__c s) { s.get(${name}(1)); }`),
    ]);
    for (const name of ['ofa', 'ofb', 'ofc', 'ofd', 'ofe']) {
      expect([name, circle[name]]).toEqual([name, [NOT_KNOWN, ...EVERY]]);
    }
  });

  it('takes an argument for the parameter of its caller only where it is that parameter', () => {
    const handing = (name: string, argument: string, before = ''): string =>
      `private void ${name}(Swatch__c s, String hue, Boolean flag) { ${before} s.get(way(${argument})); }`;
    const names = ['asitis', 'oflocal', 'ornull', 'nulled', 'maybeset', 'withnull', 'fromlist', 'fromcall'];
    const read = fieldsRead([
      `private String way(String hue) { if (hue == 'warm') return 'Red__c'; return 'Blue__c'; }`,
      `private String orNull(String hue, Boolean flag) { if (flag) return null; return hue; }`,
      handing('asItIs', 'hue'),
      handing('ofLocal', 'same', 'final String same = hue;'),
      // Each of these can be `null`, which the texts of the argument do not show.
      handing('orNull', 'flag ? hue : null'),
      handing('nulled', 'same', 'String same = hue; if (flag) same = null;'),
      handing('maybeSet', 'same', 'String same; if (flag) same = hue;'),
      handing('withNull', 'hue + null'),
      handing('fromList', 'same', 'for (String same : new List<String>{ hue, null })'),
      handing('fromCall', 'orNull(hue, flag)'),
      `void calls(Swatch__c s, Boolean flag) { ${names.map((name) => `${name}(s, 'warm', flag);`).join(' ')} }`,
      // The same in a method that stands between, for a text it gives back and for one it uses.
      `private String between(String hue, Boolean flag) { return way(flag ? hue : null); }`,
      `private void put(Swatch__c s, String hue, String name) { if (hue == 'warm') return; s.get(name); }`,
      `private void puts(Swatch__c s, String hue, Boolean flag) { put(s, flag ? hue : null, 'Green__c'); }`,
      `void byBetween(Swatch__c s, Boolean flag) { s.get(between('warm', flag)); puts(s, 'warm', flag); }`,
    ]);
    const both = ['blue__c', 'red__c'];
    expect(read).toEqual({
      ...Object.fromEntries(['way', 'between', 'put', 'calls', 'bybetween'].map((name) => [name, []])),
      ...Object.fromEntries(names.map((name) => [name, both])),
      asitis: ['red__c'],
      oflocal: ['red__c'],
      bybetween: both,
      puts: ['green__c'],
    });
  });

  it('rules out no way of a method that calls itself, whatever the call gives it', () => {
    const read = fieldsRead([
      `private String aim(String hue) { if (hue == '') return aim('warm'); if (hue == 'warm') return 'Red__c'; return 'Blue__c'; }`,
      `private String handed(String hue) { return aim(hue); }`,
      `private void fill(Swatch__c s, String hue) { s.get(aim(hue)); }`,
      `private void fillBy(Swatch__c s, String hue) { s.get(handed(hue)); }`,
      `void calls(Swatch__c s) { fill(s, ''); fillBy(s, ''); s.get(handed('')); }`,
    ]);
    const both = [NOT_KNOWN, 'blue__c', 'red__c'];
    expect(read).toEqual({ aim: [], handed: [], fill: both, fillby: both, calls: both });
  });

  it('keeps the names of methods that put their own texts together again and again', () => {
    // Each time the two are worked out, the second gives back every text of the first with every other one: soon more
    // than are followed, of which the name that the code writes is the last.
    const read = fieldsRead([
      `private String one(Integer count) { if (count == 0) return two(count); return 'Red__c'; }`,
      `private String two(Integer count) { return one(count) + one(count); }`,
      `private String leaf(Integer count) { if (count == 0) return both(count); return count == 1 ? 'Blue__c' : 'Green__c'; }`,
      `private String both(Integer count) { return leaf(count) + '.' + leaf(count); }`,
      `void ofone(Swatch__c s) { s.get(one(1)); }`,
      `void ofleaf(Swatch__c s) { s.get(leaf(1)); }`,
    ]);
    expect(read['ofone']).toEqual(expect.arrayContaining([NOT_KNOWN, 'red__c']));
    expect(read['ofleaf']).toEqual([NOT_KNOWN, 'blue__c', 'green__c']);
  });

  /** A class whose code is read before that of `Sorter`, and asks about a method of it first. */
  const asks = (method: string): ((source: ApexSource) => void) => {
    const code = `Swatch__c s = new Swatch__c(); s.get(Sorter.${method});`;
    return (source) => {
      source.apexClass('Earliest', `public class Earliest { public static void run() { ${code} } }\n`);
    };
  };

  /**
   * Two methods that call each other. Which `pick` runs hangs on a text that they give back: it is known where `turn` is
   * asked about first, and not where `again` is, as when the two are worked out again. Another `pick` can run then.
   */
  const circle = [
    `public static String again(Swatch__c s, String hue) { if (hue == 'x') turn(s, 'y'); return 'Swatch__c'; }`,
    `public static String turn(Swatch__c s, String hue) { pick(Database.query('SELECT Id FROM ' + again(s, hue))[0], 'Red__c'); return 'Blue__c'; }`,
    `private static void pick(Swatch__c s, String name) { s.get(name); }`,
  ];

  it('gives the same for methods that call each other whichever of them is asked about first', () => {
    // Each time the two are worked out, the texts they give back are longer.
    const members = [
      `public static String first(Integer count) { return count == 1 ? 'Red__c' : 'x' + second(count); }`,
      `public static String second(Integer count) { return count == 2 ? 'Blue__c' : 'y' + first(count); }`,
      `void reads(Swatch__c s) { s.get(first(1)); s.get(second(1)); }`,
    ];
    const longer = ['x', 'yx', 'xyx', 'yxyx', 'xyxyx', 'yxyxyx'].flatMap((start) => [
      `${start}Blue__c`,
      `${start.replaceAll('x', '-').replaceAll('y', 'x').replaceAll('-', 'y')}Red__c`,
    ]);
    const inFirst = (method: string): Record<string, string[]> =>
      fieldsRead(members, (source) => {
        for (const name of longer) source.field('Swatch__c', name, '<type>Text</type>');
        asks(`${method}(1)`)(source);
      });
    const read = inFirst('first');
    expect(read['reads']).toEqual(expect.arrayContaining([NOT_KNOWN, 'blue__c', 'red__c', 'xblue__c', 'yred__c']));
    expect(inFirst('second')).toEqual(read);
  });

  it('takes a method into the circle that is found to call back only when the circle is worked out again', () => {
    const inEach = (more: readonly string[], methods: readonly string[]): Record<string, string[]>[] =>
      methods.map((method) => fieldsRead([...circle, ...more], asks(`${method}(s, 'z')`)));
    const readers = ['again', 'turn'].map((name) => `void of${name}(Swatch__c s) { s.get(${name}(s, 'z')); }`);
    const same = { again: [], ofagain: expect.anything() as unknown, ofturn: ['blue__c'] };
    // The second `pick` is in a circle of its own.
    const own = [
      `private static void pick(Account s, String name) { s.get(name); other(s, name); }`,
      `private static void other(Account s, String name) { if (name == 'x') pick(s, 'y'); }`,
      ...readers,
    ];
    for (const read of inEach(own, ['again', 'turn'])) {
      expect(read).toEqual({ ...same, turn: ['red__c'], pick: [], other: [] });
    }
    // It calls back into the circle.
    const back = [
      `private static String pick(Account t, String name) { return turn(new Swatch__c(), name); }`,
      `void ofpick(Swatch__c s) { s.get(pick(new Account(), 'z')); }`,
      ...readers,
    ];
    for (const read of inEach(back, ['again', 'turn'])) {
      expect(read).toEqual({ ...same, turn: ['red__c'], pick: [], ofpick: ['blue__c'] });
    }
    // It calls one that is still being worked out, since it called the circle: they are one circle then.
    const outer = [
      `private static String outset(Swatch__c s, String hue) { s.get(turn(s, hue)); return hue == 'x' ? 'Green__c' : 'Grey__c'; }`,
      `private static void pick(Account t, String name) { put(new Swatch__c(), name); }`,
      `private static void put(Swatch__c s, String name) { s.get(outset(s, name)); }`,
      ...readers,
    ];
    for (const read of inEach(outer, ['again', 'turn', 'outset'])) {
      expect(read).toEqual({ ...same, turn: ['red__c'], pick: [], put: ['green__c', 'grey__c'], outset: ['blue__c'] });
    }
    // The circle gives back what that one does, which is not known until all of them are worked out together.
    const giving = [
      `public static String again(Swatch__c s, String hue) { if (hue == 'x') return begin(s, 'y'); return 'Swatch__c'; }`,
      `public static String begin(Swatch__c s, String hue) { return turn(s, hue); }`,
      `public static String turn(Swatch__c s, String hue) { return pick(Database.query('SELECT Id FROM ' + again(s, hue))[0], hue); }`,
      `private static String pick(Swatch__c s, String hue) { return 'Blue__c'; }`,
      `private static String pick(Account t, String hue) { return outset(new Swatch__c(), hue); }`,
      // It reaches the circle through one method, and then again through another.
      `public static String outset(Swatch__c s, String hue) { s.get(near(s, hue)); s.get(far(s, hue)); return hue == 'x' ? 'Green__c' : 'Grey__c'; }`,
      `private static String near(Swatch__c s, String hue) { return begin(s, hue); }`,
      `private static String far(Swatch__c s, String hue) { return begin(s, hue); }`,
      `void ofnear(Swatch__c s) { s.get(near(s, 'z')); }`,
      `void offar(Swatch__c s) { s.get(far(s, 'z')); }`,
      `void ofturn(Swatch__c s) { s.get(turn(s, 'z')); }`,
    ];
    const three = ['blue__c', 'green__c', 'grey__c'];
    for (const method of ['again', 'begin', 'turn', 'outset']) {
      const { ofnear, offar, ofturn } = fieldsRead(giving, asks(`${method}(s, 'z')`));
      expect({ method, ofnear, offar, ofturn }).toEqual({ method, ofnear: three, offar: three, ofturn: three });
    }
  });

  it('keeps what a circle does where working it out again fails', () => {
    // The other `pick` starts more calls than the resolver can follow, so what asks first about the circle is not read.
    const count = 1500;
    const steps = Array.from({ length: count }, (_, index) => {
      const next = index + 1 === count ? '' : `step${String(index + 1)}(name);`;
      return `private static void step${String(index)}(String name) { ${next} }`;
    });
    const source = written();
    asks("turn(s, 'z')")(source);
    const readers = `void ofturn(Swatch__c s) { s.get(turn(s, 'z')); }`;
    const pick = `private static void pick(Account t, String name) { step0(name); }`;
    source.apexClass('Sorter', `public class Sorter {\n${[...circle, pick, ...steps, readers].join('\n')}\n}\n`);
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    const read = (key: string): (string | null)[] =>
      analysis.components.find((one) => one.key.startsWith(key))?.references.map((one) => one.to) ?? [];
    expect(analysis.issues.some((issue) => issue.code === 'ANALYSIS_FAILED')).toBe(true);
    expect(read('ApexClass:earliest#method:run(')).toEqual([]);
    expect(read('ApexClass:sorter#method:ofturn(')).toContain('CustomField:swatch__c.blue__c');
  });

  it('works a circle out again that is longer than a call can be deep', () => {
    const count = 600;
    const step = (index: number): string => `step${String(index).padStart(3, '0')}`;
    const all = Array.from({ length: count }, (_, index) => index);
    const read = fieldsRead(
      [
        ...all.map(
          (index) =>
            `public static String ${step(index)}(Integer n) { if (n == 1) return 'Red__c'; return ${index + 1 === count ? 'whorl' : step(index + 1)}(n); }`,
        ),
        `public static String whorl(Integer n) { ${all.map((index) => `if (n == ${String(index)}) ${step(count - 1 - index)}(n);`).join(' ')} return 'Blue__c'; }`,
        `void ofwhorl(Swatch__c s) { s.get(whorl(1)); }`,
        `void ofstep(Swatch__c s) { s.get(step100(1)); }`,
      ],
      // `whorl` asks about the last step first, so no step asks about one that is not known yet. By the keys, the first
      // step comes first, and asks about every other one.
      asks('whorl(1)'),
    );
    expect(read['ofwhorl']).toEqual(['blue__c']);
    expect(read['ofstep']).toEqual(['blue__c', 'red__c']);
  });

  it('goes with a text that several records hold where the call asks for one of them', () => {
    const read = fieldsRead(
      [
        `String aim(String hue) { return [${SELECT} WHERE Hue__c = :hue LIMIT 1].Aim__c; }`,
        `String notAim(String hue) { return [${SELECT} WHERE Hue__c != :hue LIMIT 1].Aim__c; }`,
        `void cold(Swatch__c s) { s.get(aim('cold')); }`,
        `void warm(Swatch__c s) { s.get(aim('warm')); }`,
        `void none(Swatch__c s) { s.get(aim('none')); }`,
        `void cafe(Swatch__c s) { s.get(aim('cafe')); }`,
        `void notcold(Swatch__c s) { s.get(notAim('cold')); }`,
        `void notwarm(Swatch__c s) { s.get(notAim('warm')); }`,
      ],
      (source) => {
        source.field('Swatch__c', 'Black__c', '<type>Text</type>');
        // `Cold` holds the same field, for another hue.
        record(source, 'Anew', { Aim__c: 'Blue__c', Hue__c: 'warm' });
        record(source, 'Dark', { Aim__c: 'Black__c', Hue__c: 'caf\u00e9' });
      },
    );
    expect(read).toEqual({
      aim: [],
      notaim: [],
      cold: ['black__c', 'blue__c', 'grey__c'],
      warm: ['black__c', ...EVERY],
      none: ['black__c', 'grey__c'],
      cafe: ['black__c', 'grey__c'],
      // `Anew` holds the field too, and is warm.
      notcold: ['black__c', ...EVERY],
      notwarm: ['black__c', 'blue__c', 'grey__c'],
    });
  });
});

// Decision record 0259. `Bare` leaves the hue out, so it can meet each condition on it.
describe('a condition with a list of values or a text known in part', () => {
  const by = (name: string, where: string, value = '', params = ''): string =>
    `void ${name}(Swatch__c s${params}) { ${value} for (Tint_Rule__mdt rule : [${SELECT} WHERE ${where}]) s.get(rule.Aim__c); }`;

  it('chooses the records that hold one of the values of the list', () => {
    expect(
      fieldsRead([
        `static final Set<String> COLD = new Set<String>{ 'cold', 'none' };`,
        `static final Map<String, String> BY_HUE = new Map<String, String>{ 'cold' => 'a', 'none' => 'b' };`,
        by('constant', 'Hue__c IN :COLD'),
        by('keys', 'Hue__c IN :BY_HUE.keySet()'),
        by('filled', 'Hue__c IN :hues', `List<String> hues = new List<String>(); hues.add('cold');`),
        by('part', 'Hue__c IN :hues', `List<String> hues = new List<String>{ 'co' + part };`, ', String part'),
        by('names', "DeveloperName IN :new List<String>{ 'Mild', 'Gone' }"),
        by(
          'either',
          'Hue__c IN :hues',
          `List<String> hues = new List<String>{ 'cold' }; if (s == null) hues.add('warm');`,
        ),
        // An item that is not known, a list that the code hands on or empties, and one without an item.
        by('unknown', 'Hue__c IN :hues', `List<String> hues = new List<String>{ 'cold', hue };`, ', String hue'),
        by('handed', 'Hue__c IN :hues', `List<String> hues = new List<String>{ 'cold' }; Elsewhere.fill(hues);`),
        by('empty', 'Hue__c IN :hues', `List<String> hues = new List<String>();`),
      ]),
    ).toEqual({
      constant: ['blue__c', 'grey__c'],
      keys: ['blue__c', 'grey__c'],
      filled: ['blue__c', 'grey__c'],
      part: ['blue__c', 'grey__c'],
      names: [NOT_KNOWN, 'green__c'],
      either: EVERY,
      unknown: EVERY,
      handed: EVERY,
      empty: EVERY,
    });
  });

  it('leaves out the records that hold a value that is sure to be in the list, after NOT IN', () => {
    expect(
      fieldsRead([
        by('sure', 'Hue__c NOT IN :hues', `Set<String> hues = new Set<String>{ 'cold' };`),
        by('beside', 'Hue__c NOT IN :hues', `Set<String> hues = new Set<String>{ 'cold', hue };`, ', String hue'),
        by(
          'one',
          'Hue__c NOT IN :hues',
          `Set<String> hues = new Set<String>{ 'cold' }; if (s == null) hues.add('warm');`,
        ),
        by('taken', 'Hue__c NOT IN :hues', `Set<String> hues = new Set<String>{ 'cold' }; hues.remove('cold');`),
        by('part', 'Hue__c NOT IN :hues', `Set<String> hues = new Set<String>{ 'co' + part };`, ', String part'),
        `void handed(Swatch__c s, Set<String> hues) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Hue__c NOT IN :hues]) s.get(rule.Aim__c); }`,
      ]),
    ).toEqual({
      sure: ['green__c', 'grey__c', 'red__c'],
      beside: ['green__c', 'grey__c', 'red__c'],
      one: EVERY,
      taken: EVERY,
      part: EVERY,
      handed: EVERY,
    });
  });

  it('counts of a list of a class only what no code can take out again, after NOT IN', () => {
    const own = (list: string, more = ''): string[] => [
      `${list} = new Set<String>{ 'cold' };`,
      by('own', 'Hue__c NOT IN :kept'),
      ...(more === '' ? [] : [`void more(Set<String> given) { ${more} }`]),
    ];
    const LEFT = { own: ['green__c', 'grey__c', 'red__c'] };
    expect(fieldsRead(own('static final Set<String> kept'))).toMatchObject(LEFT);
    expect(fieldsRead(own('static final Set<String> kept', "if (kept.contains('warm')) given.clear();"))).toMatchObject(
      LEFT,
    );
    expect(fieldsRead(own('static final Set<String> kept', 'kept.clear();'))).toMatchObject({ own: EVERY });
    expect(fieldsRead(own('Set<String> kept', 'kept = given;'))).toMatchObject({ own: EVERY });
    // What a list of the member holds of a variable of the class is as little sure.
    const copied = (value: string): string[] => [
      "String hue = 'cold';",
      'void more() { hue = null; }',
      by('own', 'Hue__c NOT IN :hues', `Set<String> hues = new Set<String>{ ${value} };`),
    ];
    expect(fieldsRead(copied('hue'))).toMatchObject({ own: EVERY });
    expect(fieldsRead(copied("'' + hue"))).toMatchObject({ own: EVERY });
  });

  it('chooses the records that leave the field empty where an item of the list can be null', () => {
    const more = (source: ApexSource): void => {
      record(source, 'Pale', { Aim__c: 'Black__c', Hue__c: null });
      source.field('Swatch__c', 'Black__c', '<type>Text</type>');
    };
    const members = [
      by('one', 'Hue__c IN :hues', `List<String> hues = new List<String>{ null, 'cold' };`),
      by('way', 'Hue__c IN :hues', `List<String> hues = new List<String>{ s == null ? 'cold' : null };`),
      `void calls(Swatch__c s) { handed(s, new List<String>{ null, 'cold' }); }`,
      `void handed(Swatch__c s, List<String> hues) { for (Tint_Rule__mdt rule : ofHues(hues)) s.get(rule.Aim__c); }`,
      `List<Tint_Rule__mdt> ofHues(List<String> hues) { return [${SELECT} WHERE Hue__c IN :hues]; }`,
    ];
    const COLD = ['black__c', 'blue__c', 'grey__c'];
    expect(fieldsRead(members, more)).toMatchObject({ one: COLD, way: COLD, handed: COLD });
  });

  it('chooses the records whose text a pattern or a text known in part can be', () => {
    expect(
      fieldsRead([
        by('starts', "Hue__c LIKE 'WA%'"),
        by('ends', "Hue__c LIKE '%ld'"),
        by('holds', "Hue__c LIKE '%ol%'"),
        by('whole', "Hue__c LIKE 'cold'"),
        by('one', "Hue__c LIKE '_old'"),
        by('signs', "Hue__c LIKE 'c.l(%'"),
        by('bound', 'Hue__c LIKE :hue', `String hue = 'c' + part + '%';`, ', String part'),
        by('any', "Hue__c LIKE :('%' + part + '%')", '', ', String part'),
        by('part', 'Hue__c = :hue', `String hue = 'co' + part;`, ', String part'),
        by('name', "DeveloperName = :('Co' + part)", '', ', String part'),
        by('noname', "DeveloperName LIKE 'Gone%'"),
        by('unequal', "Hue__c != :('co' + part)", '', ', String part'),
        // What one round adds does not say what a text is that a loop puts together.
        by('built', 'Hue__c = :hue', `String hue = ''; for (String one : new List<String>{ 'co', 'ld' }) hue += one;`),
        by('beside', 'Hue__c = :hue', `String hue = 'cold'; for (Integer i = 0; i < 2; i++) System.debug(hue);`),
      ]),
    ).toEqual({
      starts: ['green__c', 'grey__c', 'red__c'],
      ends: ['blue__c', 'grey__c'],
      holds: ['blue__c', 'grey__c'],
      whole: ['blue__c', 'grey__c'],
      one: ['blue__c', 'grey__c'],
      signs: ['grey__c'],
      bound: ['blue__c', 'grey__c'],
      any: EVERY,
      part: ['blue__c', 'grey__c'],
      name: ['blue__c'],
      noname: [NOT_KNOWN],
      unequal: EVERY,
      built: EVERY,
      beside: ['blue__c', 'grey__c'],
    });
  });

  it('takes a character of a pattern that stands after a backslash as itself', () => {
    const more = (source: ApexSource): void => {
      record(source, 'Pale', { Aim__c: 'Black__c', Hue__c: 'co_d' });
      source.field('Swatch__c', 'Black__c', '<type>Text</type>');
    };
    const like = (name: string, pattern: string): string =>
      by(name, 'Hue__c LIKE :hue', `String hue = s == null ? '${pattern}' : 'none';`);
    const members = [like('itself', String.raw`co\\_%`), like('any', 'co_%'), like('other', String.raw`co\\x%`)];
    expect(fieldsRead(members, more)).toEqual({
      itself: ['black__c', 'grey__c'],
      any: ['black__c', 'blue__c', 'grey__c'],
      other: ['black__c', 'blue__c', 'grey__c'],
    });
  });

  it('keeps the records that leave the field empty where the variable can be null', () => {
    const more = (source: ApexSource): void => {
      record(source, 'Pale', { Aim__c: 'Black__c', Hue__c: null });
      source.field('Swatch__c', 'Black__c', '<type>Text</type>');
    };
    const members = [
      by('sure', 'Hue__c = :hue', `String hue = 'cold';`),
      by('open', 'Hue__c = :hue', `String hue; if (s == null) hue = 'cold';`),
    ];
    expect(fieldsRead(members, more)).toEqual({
      sure: ['blue__c', 'grey__c'],
      open: ['black__c', 'blue__c', 'grey__c'],
    });
  });

  it('asks a list that a method is handed at each call of the method that gives the records back', () => {
    const loops = (name: string, hues: string): string =>
      `void ${name}(Swatch__c s) { for (Tint_Rule__mdt rule : ofHues(${hues})) s.get(rule.Aim__c); }`;
    expect(
      fieldsRead([
        loops('cold', `new Set<String>{ 'cold' }`),
        loops('both', `new Set<String>{ 'cold', 'warm' }`),
        `List<Tint_Rule__mdt> ofHues(Set<String> hues) { return [${SELECT} WHERE Hue__c IN :hues]; }`,
        `void reads(Swatch__c s, List<String> hues) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Hue__c IN :hues]) s.get(rule.Aim__c); }`,
        `void calls(Swatch__c s) { reads(s, new List<String>{ 'cold' }); }`,
      ]),
    ).toEqual({ cold: ['blue__c', 'grey__c'], both: EVERY, ofhues: [], reads: ['blue__c', 'grey__c'], calls: [] });
  });
});

describe('a field of a custom metadata type that no file of the snapshot defines', () => {
  /**
   * What each method of `Sorter` reads by a name in a text: a field of `Swatch__c`, with the tier and the step, or the
   * object, with the tier. And the methods `take` it calls.
   */
  const read = (
    members: readonly string[],
    more: (source: ApexSource) => void,
    errors: readonly string[] = [],
  ): Record<string, string[]> => {
    const source = written();
    source.field('Swatch__c', 'Black__c', '<type>Text</type>');
    source.field('Swatch__c', 'White__c', '<type>Text</type>');
    more(source);
    source.apexClass('Sorter', ['public class Sorter {', ...members.map((line) => `    ${line}`), '}', ''].join('\n'));
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    const failed = analysis.issues.filter((issue) => issue.severity === 'error');
    expect(failed.map((issue) => issue.code)).toEqual(errors);
    const found: Record<string, string[]> = {};
    for (const component of analysis.components) {
      const method = /^ApexClass:sorter#method:([a-z0-9]+)\(/.exec(component.key)?.[1];
      if (method === undefined) continue;
      found[method] = component.references
        .flatMap((reference) => {
          const taken = /#method:(take\(.*\))$/.exec(reference.to ?? '')?.[1];
          if (reference.kind === 'calls' && taken !== undefined) return [`calls ${taken} ${reference.confidence}`];
          if (reference.attrs?.['via'] !== 'text') return [];
          const field = /^CustomField:swatch__c\.(.+)$/.exec(reference.to ?? '')?.[1];
          const step = reference.attrs['step'];
          if (field !== undefined) return [`${field} ${reference.confidence} ${typeof step === 'string' ? step : '?'}`];
          return reference.to === 'CustomObject:swatch__c' ? [`the object ${reference.confidence}`] : [];
        })
        .sort();
    }
    return found;
  };
  /** A method that reads the field of `Swatch__c` that each record names in `field`. */
  const each = (name: string, field: string): string =>
    `void ${name}(Swatch__c s) { for (Tint_Rule__mdt rule : [SELECT ${field} FROM Tint_Rule__mdt]) s.get(rule.${field}); }`;
  /** A method that reads the field of `Swatch__c` that one record names in `Path__c`. */
  const one = (name: string, of: string): string =>
    `void ${name}(Swatch__c s) { s.get(Tint_Rule__mdt.${of}.Path__c); }`;
  /**
   * `Path__c`, `Plain__c`, `Mark__c`, `Weight__c` and `Blend__c` have no file. Each record says what it holds in
   * them, and each has a hue, which has a file, so that a condition on the hue can leave it out.
   */
  const records = (source: ApexSource): void => {
    const hue: Pair = ['Hue__c', 'plain'];
    record(source, 'Lone', {
      Path__c: 'Black__c',
      Plain__c: 'White__c',
      Mark__c: 'true',
      Weight__c: '2',
      Hue__c: 'plain',
    });
    record(source, 'Trio', { Path__c: 'White__c', Plain__c: null, Hue__c: 'plain' });
    // Files that no org hands out. A value that is a number, where the other records hold a text, also of a field
    // that has a file.
    record(source, 'Stray', [['Path__c', 'Grey__c', DOUBLE], ['Aim__c', 'Black__c', DOUBLE], hue]);
    // Two values of one field, of which the first is the value of the field.
    record(source, 'Solo', [['Path__c', 'Red__c', DOUBLE], ['Path__c', 'Blue__c', STRING], hue]);
    record(source, 'Quad', [['Path__c', 'Green__c', STRING], ['Path__c', 'Red__c', DOUBLE], hue]);
    // A value of no type beside a text.
    record(source, 'Pale', [['Blend__c', 'Black__c', STRING], hue]);
    // The same record gives a field that has a file a value of no type, which is a text by the file of the field.
    record(source, 'Faint', [['Blend__c', 'White__c', ''], ['Aim__c', 'White__c', ''], hue]);
    // A text and then a value of no type: the first is the value of the field.
    record(source, 'Wane', [['Blend__c', 'Black__c', STRING], ['Blend__c', 'Grey__c', ''], hue]);
  };
  const probable = (...fields: string[]): string[] => fields.map((field) => `${field} probable metadata`);
  /**
   * Conditions that no record can meet: each record of `records` has another hue, and each other record another aim. A
   * record that gives a field no value can meet any condition on it (decision record 0223).
   */
  const NONE = `WHERE Hue__c = 'none' AND Aim__c = 'none'`;
  /** Nothing says which field the code reads: a part that is not known is a `possible` reference to the object. */
  const NOT_SAID = ['the object possible'];

  it('holds the values that the files of the records give the type xsd:string, and no other', () => {
    const found = read(
      [
        each('nofile', 'Path__c'),
        each('untyped', 'Plain__c'),
        each('flag', 'Mark__c'),
        each('number', 'Weight__c'),
        // The file of a field says what it holds, whatever the file of a record says of the value.
        each('byfile', 'Depth__c'),
        each('withfile', 'Aim__c'),
        `void all(Swatch__c s) { for (Tint_Rule__mdt rule : Tint_Rule__mdt.getAll().values()) s.get(rule.Path__c); }`,
        // A condition on a field that no file defines is not read (decision record 0223).
        `void asked(Swatch__c s) { for (Tint_Rule__mdt rule : [SELECT Path__c FROM Tint_Rule__mdt WHERE Path__c = 'Black__c']) s.get(rule.Path__c); }`,
        one('named', `getInstance('Lone')`),
        one('got', `getAll().get('Lone')`),
        one('absent', `getInstance('Absent')`),
        one('stray', `getInstance('Stray')`),
        one('second', `getInstance('Solo')`),
        one('first', `getInstance('Quad')`),
        each('mixed', 'Blend__c'),
        `void typed(Swatch__c s) { s.get(Tint_Rule__mdt.getInstance('Pale').Blend__c); }`,
        `void loose(Swatch__c s) { s.get(Tint_Rule__mdt.getInstance('Faint').Blend__c); }`,
        `void twofold(Swatch__c s) { s.get(Tint_Rule__mdt.getInstance('Wane').Blend__c); }`,
        // No record can meet both conditions, so the query gives none.
        `void unlit(Swatch__c s) { for (Tint_Rule__mdt rule : [SELECT Weight__c FROM Tint_Rule__mdt ${NONE}]) s.get(rule.Weight__c); }`,
        `void unseen(Swatch__c s) { for (Tint_Rule__mdt rule : [SELECT Path__c FROM Tint_Rule__mdt ${NONE}]) s.get(rule.Path__c); }`,
        `void unseenfile(Swatch__c s) { for (Tint_Rule__mdt rule : [SELECT Aim__c FROM Tint_Rule__mdt ${NONE}]) s.get(rule.Aim__c); }`,
      ],
      records,
    );
    // `Lone`, `Trio` and `Quad` give the field a text. `Stray` gives it a number, which is no value of the field, the
    // first value of `Solo` is a number too, and no other record gives it a value.
    const texts = probable('black__c', 'green__c', 'white__c');
    expect(found['nofile']).toEqual(texts);
    expect(found['all']).toEqual(texts);
    expect(found['asked']).toEqual(texts);
    expect(found['named']).toEqual(probable('black__c'));
    expect(found['got']).toEqual(probable('black__c'));
    expect(found['first']).toEqual(probable('green__c'));
    // A record that the snapshot does not hold can hold any text, and one whose value is no text gives none: nothing
    // says what the code reads the field of the swatch by.
    expect(found['absent']).toEqual(NOT_SAID);
    expect(found['stray']).toEqual(NOT_SAID);
    expect(found['second']).toEqual(NOT_SAID);
    // A value of no type, a flag and a number are not said to be texts, as before.
    expect(found['untyped']).toEqual(NOT_SAID);
    expect(found['flag']).toEqual(NOT_SAID);
    expect(found['number']).toEqual(NOT_SAID);
    // Beside a record that gives the field a text, a value of no type is still not read: it can be a text, so a part
    // of what the code reads is not known. The record that gives the text alone leaves nothing open.
    expect(found['mixed']).toEqual([...probable('black__c'), ...NOT_SAID]);
    expect(found['typed']).toEqual(probable('black__c'));
    expect(found['loose']).toEqual(NOT_SAID);
    expect(found['twofold']).toEqual(probable('black__c'));
    // A query that gives no record reads nothing by a field whose values are texts. Of a field that nothing says
    // holds a text, the query says nothing, as before.
    expect(found['unseenfile']).toEqual([]);
    expect(found['unseen']).toEqual([]);
    expect(found['unlit']).toEqual(NOT_SAID);
    // `Depth__c` is a number by its file, though the file of each record writes its value as a text, and `Aim__c` is
    // a text by its file, though `Stray` writes its value as a number and `Faint` gives it no type.
    expect(found['byfile']).toEqual(NOT_SAID);
    expect(found['withfile']).toEqual(probable('black__c', ...EVERY, 'white__c').sort());
  });

  it('leaves the type of such a field not known, so that no method is chosen by it', () => {
    const LONE = `Tint_Rule__mdt.getInstance('Lone')`;
    const TRIO = `Tint_Rule__mdt.getInstance('Trio')`;
    // No record can meet both conditions, so the query gives none.
    const none = (field: string, taken: string): string =>
      `for (Tint_Rule__mdt rule : [SELECT ${field} FROM Tint_Rule__mdt ${NONE}]) take(${taken});`;
    const members = [
      'void take(Boolean flag) {}',
      'void take(String text) {}',
      'void take(Decimal count) {}',
      `void nofile() { take(${LONE}.Path__c); }`,
      `void flag() { take(${LONE}.Mark__c); }`,
      // A method that only a text has says nothing of a value that holds no text.
      `void trimmed() { take(${LONE}.Mark__c.trim()); }`,
      `void withfile() { take(Tint_Rule__mdt.getInstance('Warm').Aim__c); }`,
      `void none() { ${none('Path__c', 'rule.Path__c')} }`,
      `void nonefile() { ${none('Aim__c', 'rule.Aim__c')} }`,
      // A method that only a text has, and a plus, say that the field is a text, also where the query gives no record.
      `void nonetrim() { ${none('Path__c', 'rule.Path__c.trim()')} }`,
      `void noneplus() { ${none('Path__c', 'rule.Path__c + 1')} }`,
      // A plus with such a field gives a text, whatever stands on the other side.
      `void before() { take(${LONE}.Path__c + Blender.make()); }`,
      `void after() { take(Blender.make() + ${LONE}.Path__c); }`,
      `void plusone() { take(${LONE}.Path__c + 1); }`,
      // Two values that hold no text say nothing of what a plus makes of them, two numbers add up, and a comparison
      // of two such fields is a flag.
      `void summed() { take(Blender.make() + Blender.make()); }`,
      `void added() { take(5 + 6); }`,
      `void same() { take(${LONE}.Path__c == ${TRIO}.Path__c); }`,
      // Such a field stays one beside `null`, beside another and beside a value of no known type.
      `void ornull(Boolean flag) { take((flag ? ${LONE}.Path__c : null).trim()); }`,
      `void ortwo(Boolean flag) { take((flag ? ${LONE}.Path__c : ${TRIO}.Path__c) + 1); }`,
      `void orother() { take((${LONE}.Path__c ?? Blender.make()).trim()); }`,
      // A value of no known type beside `null` holds the texts of `null` and is no such field: a number adds up.
      `void nulled(Boolean flag) { take((flag ? Blender.count() : null) + 1); }`,
      `void nulledleft(Boolean flag) { take(1 + (flag ? null : Blender.count())); }`,
      `void coalesced() { take((Blender.count() ?? null) + 1); }`,
      `void nulltrim(Boolean flag) { take((flag ? Blender.make() : null).trim()); }`,
      // A class that the snapshot does not hold can have a method of that name of its own, also beside such a field.
      `void outside(Boolean flag) { Tinter one = null; if (flag) one = Blender.make(); take(one.trim()); }`,
      `void ornamed(Boolean flag, Tinter one) { take((flag ? ${LONE}.Path__c : one).trim()); }`,
    ];
    const found = read(members, records);
    const withFile = read(members, (source) => {
      source.field('Tint_Rule__mdt', 'Path__c', '<type>Text</type>');
      records(source);
    });
    // A relationship to a record of another type is written as a text too, and the code reads it as an id.
    const any = ['calls take(boolean) probable', 'calls take(decimal) probable', 'calls take(string) probable'];
    const text = ['calls take(string) confirmed'];
    for (const name of ['nofile', 'flag', 'trimmed', 'none', 'summed', 'outside', 'ornamed']) {
      expect([name, found[name]]).toEqual([name, any]);
    }
    for (const name of ['nulled', 'nulledleft', 'coalesced', 'nulltrim']) {
      expect([name, found[name]]).toEqual([name, any]);
    }
    for (const name of ['withfile', 'nonefile', 'nonetrim', 'noneplus', 'before', 'after', 'plusone']) {
      expect([name, found[name]]).toEqual([name, text]);
    }
    for (const name of ['ornull', 'ortwo', 'orother']) expect([name, found[name]]).toEqual([name, text]);
    expect(found['added']).toEqual(['calls take(decimal) confirmed']);
    expect(found['same']).toEqual(['calls take(boolean) confirmed']);
    // With the file of the field, the field is a text for the choice of a method, and nothing else differs.
    const byType = new Set(['nofile', 'none', 'ornamed']);
    for (const name of Object.keys(found)) {
      expect([name, withFile[name]]).toEqual([name, byType.has(name) ? text : found[name]]);
    }
  });

  it('takes a method that only a text has for the word of the code that the field is one', () => {
    const kept = ['trim()', 'toLowerCase()', 'toUpperCase()', `removeEnd('x')`, `removeStart('x')`];
    const members = [
      ...kept.map(
        (call, index) =>
          `void kept${String(index)}(Swatch__c s) { for (Tint_Rule__mdt rule : [SELECT Path__c FROM Tint_Rule__mdt]) s.get(rule.Path__c.${call}); }`,
      ),
      // A method that a text has and that keeps no name, and one that nothing known has.
      `void cut(Swatch__c s) { s.get(Tint_Rule__mdt.getInstance('Lone').Path__c.reverse()); }`,
      `void other(Swatch__c s) { s.get(Tint_Rule__mdt.getInstance('Lone').Path__c.shade()); }`,
    ];
    const mapping = (source: ApexSource): void => {
      record(source, 'Lone', { Path__c: ' Black__c ' });
      record(source, 'Trio', { Path__c: 'White__c' });
    };
    const without = read(members, mapping);
    const withFile = read(members, (source) => {
      source.field('Tint_Rule__mdt', 'Path__c', '<type>Text</type>');
      mapping(source);
    });
    for (const index of kept.keys()) {
      expect(without[`kept${String(index)}`]).toEqual(probable('black__c', 'white__c'));
    }
    expect(without['cut']).toEqual(NOT_SAID);
    expect(without['other']).toEqual(NOT_SAID);
    expect(without).toEqual(withFile);
  });

  it('takes a plus with such a field for one that makes a text', () => {
    const rule = `Tint_Rule__mdt rule = Tint_Rule__mdt.getInstance('Lone');`;
    const members = [
      `void direct(Swatch__c s) { ${rule} s.get(rule.Head__c + rule.Tail__c); }`,
      `void named(Swatch__c s) { ${rule} String name = rule.Head__c + rule.Tail__c; s.get(name); }`,
      `Swatch__c asked() { ${rule} return Database.query('SELECT ' + (rule.Head__c + rule.Tail__c) + ' FROM Swatch__c'); }`,
      // A value that holds no text is a part that is not known beside the text, on either side of the plus.
      `void flagged(Swatch__c s) { ${rule} s.get(rule.Head__c + rule.Mark__c); }`,
      `Swatch__c after() { ${rule} return Database.query('SELECT ' + (rule.Head__c + Blender.make()) + ' FROM Swatch__c'); }`,
      `Swatch__c before() { ${rule} return Database.query('SELECT ' + (Blender.make() + rule.Tail__c) + ' FROM Swatch__c'); }`,
    ];
    const mapping = (source: ApexSource): void => {
      record(source, 'Lone', { Head__c: 'Bl', Tail__c: 'ack__c', Mark__c: 'true' });
    };
    const without = read(members, mapping);
    const withFiles = read(members, (source) => {
      source.field('Tint_Rule__mdt', 'Head__c', '<type>Text</type>');
      source.field('Tint_Rule__mdt', 'Tail__c', '<type>Text</type>');
      mapping(source);
    });
    // A name that the code puts together of two texts is of the step `built`, whatever holds the two.
    expect(without['direct']).toEqual(['black__c probable built']);
    expect(without['named']).toEqual(['black__c probable built']);
    expect(without['asked']).toEqual(['black__c probable built', 'the object probable']);
    expect(without['flagged']).toEqual(NOT_SAID);
    // The name ends at the part that is not known, and one that begins with it is not read.
    expect(without['after']).toEqual(['bl probable metadata', 'the object possible', 'the object probable']);
    expect(without['before']).toEqual(['the object possible', 'the object probable']);
    expect(without).toEqual(withFiles);
  });

  it('keeps what a name that can be a child relationship held', () => {
    // A name that is built like no custom field, which only a file written by hand gives a value.
    const source = written();
    record(source, 'Lone', [['Shades', 'Black__c', STRING]]);
    source.apexClass(
      'Sorter',
      [
        'public class Sorter {',
        `    void listed() { for (SObject one : Tint_Rule__mdt.getInstance('Lone').Shades) {} }`,
        '}',
        '',
      ].join('\n'),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    const paths = analysis.issues.filter((issue) => issue.code === 'PATH_NOT_FOLLOWED');
    expect(paths).toHaveLength(1);
  });

  it('reads a field whose file cannot be read as one that has no file', () => {
    const found = read(
      [each('nofile', 'Path__c')],
      (source) => {
        source.fieldFile('Tint_Rule__mdt', 'Path__c', '<CustomField');
        records(source);
      },
      ['XML_MALFORMED'],
    );
    expect(found['nofile']).toEqual(probable('black__c', 'green__c', 'white__c'));
  });

  it('follows the names into a query and a get of a record as it does with the files of the fields', () => {
    // The names of fields that a class keeps in a list it hands to a method (decision record 0219), and in the lists of
    // a map that it joins into a query (decision record 0217).
    const members = [
      'public static Boolean track(Swatch__c now, Swatch__c before) {',
      '    List<String> tracked = new List<String>();',
      '    for (Tint_Rule__mdt rule : [SELECT Path__c FROM Tint_Rule__mdt WHERE Lit__c = true]) tracked.add(rule.Path__c);',
      '    return changed(now, before, tracked);',
      '}',
      'static Boolean changed(Swatch__c now, Swatch__c before, List<String> tracked) {',
      '    for (String name : tracked) if (now.get(name) != before.get(name)) return true;',
      '    return false;',
      '}',
      'public static Swatch__c load(Id id) {',
      `    Map<String, String[]> fields = new Map<String, String[]>{ 'Swatch__c' => new String[]{} };`,
      '    for (Tint_Rule__mdt rule : [SELECT Kind__c, Path__c FROM Tint_Rule__mdt]) fields.get(rule.Kind__c).add(rule.Path__c);',
      `    return Database.query('SELECT ' + String.join(fields.get('Swatch__c'), ',') + ' FROM Swatch__c WHERE Id = :id');`,
      '}',
    ];
    const mapping = (source: ApexSource): void => {
      record(source, 'Lone', { Kind__c: 'Swatch__c', Path__c: 'Black__c', Lit__c: 'true' });
      record(source, 'Trio', { Kind__c: 'Swatch__c', Path__c: 'White__c', Lit__c: 'false' });
    };
    const without = read(members, mapping);
    const withFiles = read(members, (source) => {
      source.field('Tint_Rule__mdt', 'Kind__c', '<type>Text</type>');
      source.field('Tint_Rule__mdt', 'Path__c', '<type>Text</type>');
      mapping(source);
    });
    // The flag has a file in both, so its condition chooses the record: only `Lone` is lit. The method that is handed
    // the list says nothing of it, since the call does.
    expect(without['track']).toEqual(probable('black__c'));
    expect(without['changed']).toEqual([]);
    // Both records are of the swatch, which the text of the query names.
    expect(without['load']).toEqual([
      'black__c probable metadata',
      'the object probable',
      'white__c probable metadata',
    ]);
    expect(without).toEqual(withFiles);
  });
});
