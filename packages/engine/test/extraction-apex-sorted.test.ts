/**
 * Conditions that the code itself puts on a record of custom metadata or on the variable of a loop through texts
 * (decision record 0254): a name goes with the ways of the code that its record or its round can take, and with no other.
 * `Warm` is of `Swatch__c` and holds `Red__c`, `Cold` is of `Swatch__c` and holds `Blue__c`, and `Mild` is of `Account`
 * and holds `Green__c`. `Warm` and `Mild` are warm, and `Cold` is cold.
 */
import { beforeAll, describe, expect, it } from 'vitest';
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
    // Where it is no `cold`, it is what the record holds.
    expect(found(`${other} if (hue != 'cold') ${READS} }`)).toEqual(['green', 'red']);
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
    const adds = "names.add('Grey__c'); if (rule.Hue__c == 'mauve') names.add(rule.Aim__c);";
    const list = `List<String> names = new List<String>(); ${EACH} { ${adds} }`;
    expect(found(`${list} Database.query('SELECT ' + String.join(names, ',') + ' FROM Swatch__c');`)).toEqual(['grey']);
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

  it('is one of the class that holds the text, and not one that the object has as a field', () => {
    const analysis = analysisOf(reader, ["void one(Swatch__c row) { row.get('Hue__x'); row.get('Red__c'); }"], {
      Other: ["public class Other { void find() { Database.query('SELECT toLabel(Red__c) Hue__x FROM Swatch__c'); } }"],
    });
    const names = analysis.components
      .filter(({ key }) => key.startsWith('ApexClass:sorter#method:'))
      .flatMap(({ references }) =>
        references.flatMap(({ toNameRaw, attrs }) => (attrs?.['via'] === 'text' ? [toNameRaw] : [])),
      );
    expect(names).toEqual(['Hue__x', 'Red__c']);
    expect(fieldsReadBy(reader, [`void find() { ${rows('toLabel(Red__c) Blue__c')} row.get('Blue__c'); }`])).toEqual({
      find: ['blue', 'red'],
    });
  });
});
