/**
 * Conditions that the code itself puts on a record of custom metadata or on the variable of a loop through texts
 * (decision record 0255): a name goes with the ways of the code that its record or its round can take, and with no other.
 * `Warm` is of `Swatch__c` and holds `Red__c`, `Cold` is of `Swatch__c` and holds `Blue__c`, and `Mild` is of `Account`
 * and holds `Green__c`. `Warm` and `Mild` are warm, and `Cold` is cold.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { SourceAnalysis } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { analysisOf, fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const EACH = 'for (Tint_Rule__mdt rule : Tint_Rule__mdt.getAll().values())';
const READS = 's.get(rule.Aim__c);';

/** The fields of `Swatch__c` that a method `find` with this body reads. */
const found = (body: string, ...more: readonly string[]): string[] | undefined =>
  fieldsReadBy(reader, [`void find(Swatch__c s, Boolean b) { ${body} }`, ...more])['find'];

/** What a method of the class names by texts, as the code writes it. */
const namesReadBy = (analysis: SourceAnalysis, method: string): string[] =>
  analysis.components
    .filter(({ key }) => key.startsWith(`ApexClass:sorter#method:${method}(`))
    .flatMap(({ references }) =>
      references.flatMap(({ toNameRaw, attrs }) => (attrs?.['via'] === 'text' ? [toNameRaw] : [])),
    );

describe('a condition on a field of a record of custom metadata', () => {
  it('sorts the names that the records hold into the lists of two queries', () => {
    const members = [
      'void find() {',
      '    List<String> ofSwatch = new List<String>();',
      '    List<String> others = new List<String>();',
      `    ${EACH} {`,
      "        if (rule.Of__c == 'Swatch__c') ofSwatch.add(rule.Aim__c);",
      '        else others.add(rule.Aim__c);',
      '    }',
      "    Database.query('SELECT ' + String.join(ofSwatch, ',') + ' FROM Swatch__c');",
      "    Database.query('SELECT ' + String.join(others, ',') + ' FROM Account');",
      '}',
    ];
    const fields = analysisOf(reader, members).components.flatMap(({ references }) =>
      references.flatMap(({ to, toNameRaw, attrs }) =>
        attrs?.['via'] !== 'text' || (to ?? '').startsWith('CustomObject:') ? [] : [to ?? toNameRaw],
      ),
    );
    expect(fields.sort()).toEqual(['CustomField:swatch__c.blue__c', 'CustomField:swatch__c.red__c', 'Green__c']);
  });

  it('is read in each form that compares the field with a text the code knows', () => {
    const cold = ['blue'];
    const warm = ['green', 'red'];
    expect(found(`${EACH} if (rule.Hue__c == 'COLD') ${READS}`)).toEqual(cold);
    expect(found(`${EACH} if ('cold' == rule.Hue__c) ${READS}`)).toEqual(cold);
    expect(found(`${EACH} if (rule.Hue__c.equalsIgnoreCase('COLD')) ${READS}`)).toEqual(cold);
    expect(found(`${EACH} if ('cold'.equals(rule.Hue__c)) ${READS}`)).toEqual(cold);
    expect(found(`${EACH} if (rule.Hue__c != COLD) ${READS}`, "static final String COLD = 'cold';")).toEqual(warm);
    expect(found(`${EACH} if (!(rule.Hue__c == 'cold')) ${READS}`)).toEqual(warm);
    expect(found(`${EACH} { if (rule.Hue__c != 'cold') continue; ${READS} }`)).toEqual(cold);
    expect(found(`${EACH} { String hue = rule.Hue__c; if (hue == 'cold') ${READS} }`)).toEqual(cold);
    expect(found(`${EACH} s.get(rule.Hue__c == 'cold' ? rule.Aim__c : 'Grey__c');`)).toEqual(['blue', 'grey']);
    expect(found(`${EACH} switch on rule.Hue__c { when 'cold' { ${READS} } }`)).toEqual(cold);
    expect(found(`${EACH} switch on rule.Hue__c { when 'cold' { } when else { ${READS} } }`)).toEqual(warm);
    // `equals` counts the case, and a value that differs only in it is on neither side for sure.
    expect(found(`${EACH} if (rule.Hue__c.equals('COLD')) ${READS}`)).toEqual(cold);
    expect(found(`${EACH} if (!rule.Hue__c.equals('COLD')) ${READS}`)).toEqual(['blue', ...warm]);
  });

  it('sorts the records themselves into two lists, also by a value of `? :`', () => {
    const lists =
      'List<Tint_Rule__mdt> first = new List<Tint_Rule__mdt>(); List<Tint_Rule__mdt> second = first.clone();';
    const ofTwo = lists.replace('first.clone()', 'new List<Tint_Rule__mdt>()');
    const reads = "for (Tint_Rule__mdt one : first) s.get(one.Aim__c); for (Tint_Rule__mdt one : second) s.get('x');";
    const chosen = "(rule.Hue__c == 'cold' ? first : second).add(rule);";
    expect(
      found(`${ofTwo} ${EACH} { if (rule.Hue__c == 'cold') first.add(rule); else second.add(rule); } ${reads}`),
    ).toEqual(['blue']);
    expect(found(`${ofTwo} ${EACH} { ${chosen} } ${reads}`)).toEqual(['blue']);
    // Two lists that can be one are not told apart.
    expect(found(`${lists} ${EACH} { ${chosen} } ${reads}`)).toEqual(['blue', 'green', 'red']);
    const texts = 'List<String> first = new List<String>(); List<String> second = new List<String>();';
    const ofTexts = "(rule.Hue__c == 'cold' ? first : second).add(rule.Aim__c);";
    expect(found(`${texts} ${EACH} { ${ofTexts} } for (String one : second) s.get(one);`)).toEqual(['green', 'red']);
  });

  it('goes together with others', () => {
    const both = "rule.Of__c == 'Swatch__c' && rule.Hue__c == 'warm'";
    const either = "rule.Of__c == 'Account' || rule.Hue__c == 'cold'";
    expect(found(`${EACH} if (${both}) ${READS}`)).toEqual(['red']);
    expect(found(`${EACH} if (${either}) ${READS}`)).toEqual(['blue', 'green']);
    expect(found(`${EACH} if (${either}) continue; else ${READS}`)).toEqual(['red']);
    expect(found(`${EACH} if (b && rule.Hue__c == 'cold') ${READS}`)).toEqual(['blue']);
    expect(found(`${EACH} if (b || rule.Hue__c == 'cold') ${READS}`)).toEqual(['blue', 'green', 'red']);
  });

  it('chooses the text that a loop puts together, and what a method gives back', () => {
    const adds = "{ if (rule.Of__c != 'Swatch__c') continue; q += rule.Aim__c + ', '; }";
    expect(found(`String q = ''; ${EACH} ${adds} Database.query('SELECT ' + q + 'Id FROM Swatch__c');`)).toEqual([
      'blue',
      'red',
    ]);
    const gives = `String aim() { ${EACH} if (rule.Hue__c == 'cold') return rule.Aim__c; return null; }`;
    expect(found('s.get(aim());', gives)).toEqual(['blue']);
  });

  it('says nothing where the value can be another than that of the record', () => {
    const every = ['blue', 'green', 'red'];
    const other = `${EACH} { String hue = rule.Hue__c; if (b) hue = 'cold';`;
    expect(found(`${other} if (hue == 'cold') ${READS} }`)).toEqual(every);
    // A variable that is given a value twice can be `null` too, which is no `cold`.
    expect(found(`${other} if (hue != 'cold') ${READS} }`)).toEqual(every);
    // So can one that is given what the record holds only sometimes.
    expect(found(`${EACH} { String hue; if (b) hue = rule.Hue__c; if (hue != 'cold') ${READS} }`)).toEqual(every);
    expect(found(`${EACH} { String hue = b ? rule.Hue__c : null; if (hue != 'cold') ${READS} }`)).toEqual(every);
    expect(found(`${EACH} switch on rule.Hue__c { when 'warm', null { ${READS} } }`)).toEqual(every);
    const again = "Tint_Rule__mdt rule = Tint_Rule__mdt.getInstance('Warm');";
    expect(
      found(`${again} if (rule.Hue__c == 'cold') { rule = Tint_Rule__mdt.getInstance('Cold'); ${READS} }`),
    ).toEqual(every);
  });

  it('leaves code that no record of the snapshot leads to as not known', () => {
    expect(found(`${EACH} if (rule.Hue__c == 'mauve') ${READS}`)).toEqual([NOT_KNOWN]);
    const inQuery = "Database.query('SELECT ' + rule.Aim__c + ' FROM Swatch__c');";
    expect(found(`${EACH} if (rule.Hue__c == 'mauve') ${inQuery}`)).toEqual([NOT_KNOWN]);
    // What the code writes itself stays, and what only such a record adds to a list or a text is not in it.
    expect(found(`${EACH} if (rule.Hue__c == 'mauve') s.get('Grey__c');`)).toEqual(['grey']);
    const own = "if (rule.Hue__c == 'mauve') q += ', Grey__c';";
    expect(found(`String q = 'Id'; ${EACH} { ${own} } Database.query('SELECT ' + q + ' FROM Swatch__c');`)).toEqual([
      'grey',
    ]);
    const gives = "String aim(Tint_Rule__mdt one) { if (one.Hue__c == 'mauve') return 'Grey__c'; return 'Red__c'; }";
    expect(found(`${EACH} s.get(aim(rule));`, gives)).toEqual(['grey', 'red']);
    const adds = "names.add('Grey__c'); if (rule.Hue__c == 'mauve') names.add(rule.Aim__c);";
    const list = `List<String> names = new List<String>(); ${EACH} { ${adds} }`;
    expect(found(`${list} Database.query('SELECT ' + String.join(names, ',') + ' FROM Swatch__c');`)).toEqual(['grey']);
    const more = adds.replace('rule.Aim__c', "'toLabel(' + rule.Aim__c + ')' + rule.Hue__c + 'Blue__c'");
    expect(
      found(`${list.replace(adds, more)} Database.query('SELECT ' + String.join(names, ',') + ' FROM Swatch__c');`),
    ).toEqual(['grey']);
    const text = `String q = 'Grey__c'; ${EACH} { if (rule.Hue__c == 'mauve') q += ', ' + rule.Aim__c; }`;
    expect(found(`${text} Database.query('SELECT ' + q + ' FROM Swatch__c');`)).toEqual(['grey']);
  });
});

describe('a condition on the variable of a loop through texts', () => {
  const through = (names: string, body: string): string => `for (String name : new List<String>{ ${names} }) ${body}`;

  it('chooses what a round makes of its text', () => {
    const makes = "{ String full = name; if (name != 'Id') full = name + '__c'; s.get(full); }";
    expect(found(through("'Red', 'Blue', 'Id'", makes))).toEqual(['blue', 'red']);
    const chosen = "if (name == 'Red__c' || name == 'BLUE__C') s.get(name);";
    expect(found(through("'Red__c', 'Blue__c', 'Green__c'", chosen))).toEqual(['blue', 'red']);
    const switched = "switch on name { when 'Red__c' { } when else { s.get(name); } }";
    expect(found(through("'Red__c', 'Blue__c', 'Green__c'", switched))).toEqual(['blue', 'green']);
  });
});

describe('a name that a round of a loop leaves for the next one', () => {
  it('is in the list that the next round adds it to, however many ways the list can be', () => {
    // Each round adds two names of four, so that the list is more ways than are followed after the first round.
    const names = "'Red__c', 'Blue__c', 'Green__c', 'Id'";
    const adds = "{ names.add(one); names.add(last); names.add(one); last = 'Grey__c'; }";
    const body = `String last; List<String> names = new List<String>(); for (String one : new List<String>{ ${names} }) ${adds}`;
    const every = ['blue', 'green', 'grey', 'red'];
    expect(found(`${body} for (String name : names) s.get(name);`)).toEqual(every);
    expect(found(`${body} Database.query('SELECT ' + String.join(names, ',') + ' FROM Swatch__c');`)).toEqual(every);
  });

  it('is no name where it is an ending alone', () => {
    // No round of the code gives `__c` alone, which OrgLens does not see, and no field has that name.
    const code =
      "{ String code = '__c'; if (name != 'Id') code = name + code; Database.query('SELECT ' + code + ' FROM Swatch__c'); }";
    const analysis = analysisOf(reader, [
      `void find() { for (String name : new List<String>{ 'Red', 'Blue' }) ${code} }`,
    ]);
    expect(analysis.issues).toEqual([]);
  });
});

describe('an alias that a text gives a value in the list of a query', () => {
  const rows = (list: string): string => `for (Swatch__c row : Database.query('SELECT ${list} FROM Swatch__c'))`;
  const said = (members: readonly string[]): string[] => analysisOf(reader, members).issues.map(({ code }) => code);

  it('is no field that `get` of a row reads', () => {
    const body = "{ row.get('Hue'); row.get('Tone'); }";
    expect(
      said([`void find() { ${rows('toLabel(Red__c) Hue, FORMAT(convertCurrency(Blue__c)) Tone')} ${body} }`]),
    ).toEqual([]);
    // Also where another member of the class reads the row, and where the function is around a name the code holds.
    const read = "void one(Swatch__c row) { row.get('Hue'); }";
    expect(
      said([read, "void find(String of) { Database.query('SELECT toLabel(' + of + ') Hue FROM Swatch__c'); }"]),
    ).toEqual([]);
  });

  it('is one of the object that the query is of', () => {
    const query = "List<Swatch__c> rows() { return Database.query('SELECT toLabel(Red__c) Hue__x FROM Swatch__c'); }";
    const read = (type: string): string[] =>
      namesReadBy(analysisOf(reader, [query, `Object read(${type} row) { return row.get('Hue__x'); }`]), 'read');
    expect(read('Swatch__c')).toEqual([]);
    expect(read('Tint_Rule__mdt')).toEqual(['Hue__x']);
  });

  it('is each name that begins and ends as the code writes an alias that it puts together', () => {
    const query = (alias: string, object: string): string =>
      `Object rows(String hue) { return Database.query('SELECT toLabel(Red__c) ${alias} FROM ${object}'); }`;
    const read = (alias: string, object = 'Swatch__c'): string[] =>
      namesReadBy(
        analysisOf(reader, [
          query(alias, object),
          "void read(Swatch__c row) { row.get('Pale_Hue__x'); row.get('Hue__x'); row.get('Pale__x'); }",
        ]),
        'read',
      );
    expect(read("' + hue + 'Hue__x")).toEqual(['Pale__x']);
    expect(read("Pale' + hue + '__x")).toEqual(['Hue__x']);
    // An alias of which the code writes nothing says nothing, and one of another object nothing of this one.
    expect(read("' + hue + '")).toEqual(['Pale_Hue__x', 'Hue__x', 'Pale__x']);
    expect(read("' + hue + 'Hue__x", 'Tile__c')).toEqual(['Pale_Hue__x', 'Hue__x', 'Pale__x']);
  });

  it('is one also where another class puts it together, for a name that the code puts together too', () => {
    const analysis = analysisOf(
      reader,
      [
        "void read(Swatch__c row, String hue) { row.get(hue + 'Hue__x'); }",
        "void one(Swatch__c row) { read(row, 'Pale'); }",
        "void two(Swatch__c row) { row.get('PaleHue__x'); }",
      ],
      { Other: ["public class Other { String list(String hue) { return 'toLabel(Red__c)' + hue + 'Hue__x'; } }"] },
    );
    // Of a name that the code writes whole, nothing says that it stands for the alias of a query of another class.
    expect(namesReadBy(analysis, 'one')).toEqual([]);
    expect(namesReadBy(analysis, 'two')).toEqual(['PaleHue__x']);
  });

  it('is one of the class that holds the text, and not one that the object has as a field', () => {
    const analysis = analysisOf(reader, ["void one(Swatch__c row) { row.get('Hue__x'); row.get('Red__c'); }"], {
      Other: ["public class Other { void find() { Database.query('SELECT toLabel(Red__c) Hue__x FROM Swatch__c'); } }"],
    });
    expect(namesReadBy(analysis, 'one')).toEqual(['Hue__x', 'Red__c']);
    expect(fieldsReadBy(reader, [`void find() { ${rows('toLabel(Red__c) Blue__c')} row.get('Blue__c'); }`])).toEqual({
      find: ['blue', 'red'],
    });
  });
});

describe('a list of custom metadata records that no code but a test fills (decision record 0257)', () => {
  const COLD_ONES = "[SELECT Aim__c FROM Tint_Rule__mdt WHERE Hue__c = 'cold']";
  const EVERY = ['blue', 'green', 'red'];
  /** What a method reads that takes the list of a variable of the class or the records of a query. */
  const either = (declared: string, ...more: readonly string[]): string[] | undefined =>
    found(
      `List<Tint_Rule__mdt> all = chosen != null ? chosen : ${COLD_ONES}; for (Tint_Rule__mdt rule : all) ${READS}`,
      declared,
      ...more,
    );

  it('adds none to the records of the query that stands beside it', () => {
    expect(either('@TestVisible private static List<Tint_Rule__mdt> chosen;')).toEqual(['blue']);
    expect(either('List<Tint_Rule__mdt> chosen = null;')).toEqual(['blue']);
    expect(either('static List<Tint_Rule__mdt> chosen = new List<Tint_Rule__mdt>();')).toEqual(['blue']);
    expect(either('static List<Tint_Rule__mdt> chosen;', 'void forget() { chosen = null; chosen.size(); }')).toEqual([
      'blue',
    ]);
    // A local of the same name is another variable.
    const hidden = 'void other(List<Tint_Rule__mdt> chosen) { chosen = Tint_Rule__mdt.getAll().values(); }';
    expect(either('static List<Tint_Rule__mdt> chosen;', hidden)).toEqual(['blue']);
  });

  it('holds any record where code can give it one', () => {
    expect(either('public static List<Tint_Rule__mdt> chosen;')).toEqual(EVERY);
    expect(either('static List<Tint_Rule__mdt> chosen = Tint_Rule__mdt.getAll().values();')).toEqual(EVERY);
    const declared = 'static List<Tint_Rule__mdt> chosen = new List<Tint_Rule__mdt>();';
    expect(either(declared, 'void fill(Tint_Rule__mdt rule) { chosen.add(rule); }')).toEqual(EVERY);
    expect(either(declared, 'void fill(List<Tint_Rule__mdt> all) { Sorter.chosen = all; }')).toEqual(EVERY);
    expect(either(declared, 'void fill() { pour(chosen); }', 'void pour(List<Tint_Rule__mdt> all) { }')).toEqual(EVERY);
  });

  it('adds none as a new list beside the query, and as one that a method gives back', () => {
    const reads = `for (Tint_Rule__mdt rule : all) ${READS}`;
    expect(found(`List<Tint_Rule__mdt> all = b ? new List<Tint_Rule__mdt>() : ${COLD_ONES}; ${reads}`)).toEqual([
      'blue',
    ]);
    const gives = `List<Tint_Rule__mdt> cold(Boolean b) { if (b) return new List<Tint_Rule__mdt>(); return ${COLD_ONES}; }`;
    expect(found(`List<Tint_Rule__mdt> all = cold(b); ${reads}`, gives)).toEqual(['blue']);
  });
});
