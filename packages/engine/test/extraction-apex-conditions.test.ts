/**
 * The conditions of a query of a custom metadata type choose the records whose texts the resolver of Apex follows
 * (decision record 0223). Every test asks which fields of `Swatch__c` a method reads by the names that the records of
 * `Tint_Rule__mdt` hold in `Aim__c`: `Warm` holds `Red__c`, `Cold` holds `Blue__c`, `Mild` holds `Green__c`, and
 * `Bare`, which gives no other field a value, holds `Grey__c`.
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

/** A record as an org hands it out: a checkbox is of the type `xsd:boolean`, and a field without a value is nil. */
const record = (source: ApexSource, name: string, values: Readonly<Record<string, string | null>>): void => {
  const lines = [
    HEAD,
    `<CustomMetadata xmlns="${XMLNS}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">`,
    `    <label>${name}</label>`,
    '    <protected>false</protected>',
    ...Object.entries(values).flatMap(([field, value]) => [
      '    <values>',
      `        <field>${field}</field>`,
      value === null
        ? '        <value xsi:nil="true"/>'
        : `        <value xsi:type="xsd:${field === 'Lit__c' ? 'boolean' : 'string'}">${value}</value>`,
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
  // `Loose__c` has no file: nothing says what it holds.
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
  record(source, 'Mild', { Aim__c: 'Green__c', Hue__c: 'warm', Tone__c: null, Lit__c: '0' });
  record(source, 'Bare', { Aim__c: 'Grey__c', Hue__c: null });
  return source;
};

/**
 * The fields of `Swatch__c` that each method of the class `Sorter` reads by a name in a text, by the name of the
 * method. `members` are the lines of the class.
 */
const fieldsRead = (members: readonly string[], more?: (source: ApexSource) => void): Record<string, string[]> => {
  const source = written();
  more?.(source);
  source.apexClass('Sorter', ['public class Sorter {', ...members.map((line) => `    ${line}`), '}', ''].join('\n'));
  const analysis = analyseSource(source.tree, source.listed, { apex: reader });
  expect(analysis.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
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
      // `Bare` gives the field no value: what it holds in the org is not known here, so it is kept.
      equal: ['green__c', 'grey__c', 'red__c'],
      loosely: ['green__c', 'grey__c', 'red__c'],
      unequal: ['blue__c', 'grey__c'],
      angled: ['blue__c', 'grey__c'],
      // Only a record that holds exactly the text is sure not to meet `!=`.
      unequalcase: EVERY,
      listed: ['blue__c', 'grey__c'],
      unlisted: ['green__c', 'grey__c', 'red__c'],
      // `Mild` holds no value of the picklist either.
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
        for (const field of ['Black__c', 'White__c', 'Pink__c']) source.field('Swatch__c', field, '<type>Text</type>');
        record(source, 'Wide', { Aim__c: 'Black__c', Span__c: 'broad', Lit__c: '1', Hue__c: 'none' });
        record(source, 'Slim', { Aim__c: 'White__c', Span__c: 'thin', Lit__c: 'TRUE', Hue__c: 'none' });
        // A file that gives a field two values that differ: which one the org holds is not known here.
        const twin = [
          HEAD,
          `<CustomMetadata xmlns="${XMLNS}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">`,
          '    <label>Twin</label>',
          '    <protected>false</protected>',
          ...[
            ['Aim__c', 'Pink__c'],
            ['Hue__c', 'warm'],
            ['Hue__c', 'cold'],
            ['Span__c', 'thin'],
            ['Span__c', 'thin'],
          ].flatMap(([field, value]) => [
            '    <values>',
            `        <field>${field ?? ''}</field>`,
            `        <value xsi:type="xsd:string">${value ?? ''}</value>`,
            '    </values>',
          ]),
          '</CustomMetadata>',
          '',
        ];
        const path = source.file('customMetadata/Tint_Rule.Twin.md-meta.xml', twin.join('\n'));
        source.listed.push({ type: 'CustomMetadata', fullName: 'Tint_Rule.Twin', files: [path] });
      },
    );
    // The four records of every test give `Span__c` no value. `Twin` gives it the same value twice, which is one.
    expect(read['area']).toEqual(['black__c', ...EVERY]);
    expect(read['lit']).toEqual(['black__c', 'grey__c', 'pink__c', 'red__c', 'white__c']);
    expect(read['unlit']).toEqual(['blue__c', 'green__c', 'grey__c', 'pink__c']);
    // `Twin` gives `Hue__c` two values, so no condition on it leaves the record out.
    expect(read['twinwarm']).toEqual(['green__c', 'grey__c', 'pink__c', 'red__c']);
    expect(read['twincold']).toEqual(['blue__c', 'grey__c', 'pink__c']);
    expect(read['twinnotwarm']).toEqual(['black__c', 'blue__c', 'grey__c', 'pink__c', 'white__c']);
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
      loop('alike', "WHERE Hue__c LIKE 'w%'"),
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
      assigned: EVERY,
      later: EVERY,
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
      setkept: EVERY,
      setadded: EVERY,
      cloned: EVERY,
      sorted: EVERY,
      mapped: EVERY,
      batches: ['blue__c', 'grey__c'],
      batchadded: EVERY,
      // A variable the loop assigns is of the type it declares.
      loopassigned: EVERY,
      constant: EVERY,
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
      oneof: EVERY,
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
      // The type a method declares says nothing of the records it gives.
      given: EVERY,
    });
  });

  it('are read in a text that is a query as a whole, and not in one with a part that is not known', () => {
    expect(
      fieldsRead([
        `void whole(Swatch__c s) { for (Tint_Rule__mdt rule : Database.query('${SELECT} WHERE Hue__c = \\'cold\\'')) s.get(rule.Aim__c); }`,
        `void built(Swatch__c s) { String hue = 'cold'; String text = '${SELECT} WHERE Hue__c = \\'' + hue + '\\''; for (Tint_Rule__mdt rule : Database.query(text)) s.get(rule.Aim__c); }`,
        `static final String HUE = 'cold';`,
        `void ofconstant(Swatch__c s) { for (Tint_Rule__mdt rule : Database.query('${SELECT} WHERE Hue__c = \\'' + HUE + '\\'')) s.get(rule.Aim__c); }`,
        `void either(Swatch__c s, Boolean flag) { String hue = flag ? 'cold' : 'none'; for (Tint_Rule__mdt rule : Database.query('${SELECT} WHERE Hue__c = \\'' + hue + '\\'')) s.get(rule.Aim__c); }`,
        `void value(Swatch__c s, String hue) { for (Tint_Rule__mdt rule : Database.query('${SELECT} WHERE Hue__c = \\'' + hue + '\\'')) s.get(rule.Aim__c); }`,
        `void more(Swatch__c s, String more) { for (Tint_Rule__mdt rule : Database.query('${SELECT} WHERE Hue__c = \\'cold\\' ' + more)) s.get(rule.Aim__c); }`,
        `void handed(Swatch__c s) { run(s, '${SELECT} WHERE Hue__c = \\'cold\\''); run(s, '${SELECT} WHERE DeveloperName = \\'Warm\\''); }`,
        `void run(Swatch__c s, String text) { for (Tint_Rule__mdt rule : Database.query(text)) s.get(rule.Aim__c); }`,
      ]),
    ).toEqual({
      whole: ['blue__c', 'grey__c'],
      built: ['blue__c', 'grey__c'],
      ofconstant: ['blue__c', 'grey__c'],
      either: ['blue__c', 'grey__c'],
      value: EVERY,
      more: EVERY,
      handed: [],
      run: EVERY,
    });
  });

  it('are not read in a text whose quotes hold white space that is no space', () => {
    const run = (name: string, where: string): string =>
      `void ${name}(Swatch__c s) { for (Tint_Rule__mdt rule : Database.query('${SELECT} WHERE ${where}')) s.get(rule.Aim__c); }`;
    const read = fieldsRead(
      [
        run('spaced', "Hue__c != \\'two words\\'"),
        run('tabbed', "Hue__c != \\'two\\twords\\'"),
        run('broken', "Hue__c NOT IN (\\'two\\nwords\\')"),
        run('hard', "Hue__c != \\'two\u00a0words\\'"),
        run('ended', "Hue__c = \\'warm\u00a0\\'"),
        run('outside', "Hue__c\\t!=\\n\\'two words\\'"),
        // In a query in brackets the text is as the code writes it, and two spaces are compared as one.
        loop('wide', "WHERE Hue__c = 'two  words'"),
        loop('notwide', "WHERE Hue__c != 'two  words'"),
      ],
      (source) => {
        source.field('Swatch__c', 'White__c', '<type>Text</type>');
        record(source, 'Wide', { Aim__c: 'White__c', Hue__c: 'two words' });
      },
    );
    const all = [...EVERY, 'white__c'];
    // `Wide` holds exactly the text.
    expect(read['spaced']).toEqual(EVERY);
    // The text is put on one line, so a tab, a line end or a hard space between the quotes is read as a space: the
    // conditions of such a text say nothing.
    expect(read['tabbed']).toEqual(all);
    expect(read['broken']).toEqual(all);
    expect(read['hard']).toEqual(all);
    expect(read['ended']).toEqual(all);
    expect(read['outside']).toEqual(EVERY);
    expect(read['wide']).toEqual(['grey__c', 'white__c']);
    expect(read['notwide']).toEqual(all);
  });

  it('do not read a condition that the code checks itself, or one with a bind', () => {
    expect(
      fieldsRead([
        `void incode(Swatch__c s) { for (Tint_Rule__mdt rule : [${SELECT}]) { if (rule.Hue__c != 'cold') continue; s.get(rule.Aim__c); } }`,
        `void inbranch(Swatch__c s) { for (Tint_Rule__mdt rule : Tint_Rule__mdt.getAll().values()) if (rule.Hue__c == 'cold') s.get(rule.Aim__c); }`,
        `static final String COLD = 'cold';`,
        `void bound(Swatch__c s) { for (Tint_Rule__mdt rule : [${SELECT} WHERE Hue__c = :COLD]) s.get(rule.Aim__c); }`,
        `void boundlocal(Swatch__c s) { String hue = 'cold'; for (Tint_Rule__mdt rule : [${SELECT} WHERE Hue__c = :hue]) s.get(rule.Aim__c); }`,
      ]),
    ).toEqual({ incode: EVERY, inbranch: EVERY, bound: EVERY, boundlocal: EVERY });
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
        // `Warm` is the only record that is lit: its hue is the only one that is read with it.
        `void pairs(Swatch__c s) { for (Tint_Rule__mdt rule : [SELECT Aim__c, Hue__c FROM Tint_Rule__mdt WHERE Lit__c = true AND DeveloperName != 'Bare']) s.get(rule.Aim__c + rule.Hue__c); }`,
        loop('packaged', "WHERE DeveloperName = 'Dusk'"),
        loop('unpackaged', "WHERE DeveloperName != 'Dusk'"),
        loop('dawn', "WHERE DeveloperName = 'Dawn'"),
        loop('whole', "WHERE DeveloperName = 'tints__Dusk'"),
      ],
      (source) => {
        source.field('Swatch__c', 'Black__c', '<type>Text</type>');
        source.field('Swatch__c', 'White__c', '<type>Text</type>');
        record(source, 'tints__Dusk', { Aim__c: 'Black__c' });
        // The prefix of a package can hold a single `_`.
        record(source, 'my_tints__Dawn', { Aim__c: 'White__c' });
      },
    );
    expect(read['pairs']).toEqual([]);
    expect(read['packaged']).toEqual(['black__c']);
    expect(read['unpackaged']).toEqual([...EVERY, 'white__c'].sort());
    expect(read['dawn']).toEqual(['white__c']);
    // The name with its prefix is not what `DeveloperName` holds, as far as is known: the record is kept all the same.
    expect(read['whole']).toEqual(['black__c']);
  });
});
