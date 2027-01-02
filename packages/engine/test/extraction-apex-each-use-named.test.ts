/**
 * The name of a record, or of a way, that an object keeps in a variable of its class (decision record 0263): what the
 * class does for that name is of the objects that hold it, and is said by the class where it gives the name itself and by
 * each use where that one does. Beside it, what makes an object of such a class without `new`.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** Each object has each of the fields: nothing but the name says which goes with which. */
const FIELDS = ['Red__c', 'Blue__c', 'Brim__c', 'Crest__c'];
const OBJECTS = { Swatch__c: FIELDS, Tile__c: FIELDS };
const SWATCH = ['swatch', 'swatch.red'];
const TILE = ['tile', 'tile.brim'];
const EACH = [...SWATCH, ...TILE];

const RUN = "Database.query('SELECT ' + rule.Aim__c + ' FROM ' + rule.Of__c);";
const ASK = `Tint_Rule__mdt rule = [SELECT Of__c, Aim__c FROM Tint_Rule__mdt WHERE DeveloperName = :chosen]; ${RUN}`;
const ASKED = `static void alike(String name) { ${ASK.replace(':chosen', ':name')} }`;
const WAYS = "return name == 'Warm' ? 'Red__c FROM Swatch__c' : 'Brim__c FROM Tile__c';";
const SWITCH =
  "switch on name { when 'Warm' { return 'Red__c FROM Swatch__c'; } when else { return 'Brim__c FROM Tile__c'; } }";

/** What the methods name where the class `Hue` has `members` and its method `run` does `body`. */
const namedBy = (members: readonly string[], body: string, ...sorter: readonly string[]): Record<string, string[]> =>
  namedByText(
    reader,
    sorter,
    undefined,
    {},
    { Hue: ['public class Hue {', ...members, `public void run() { ${body} }`, '}'] },
    OBJECTS,
  );

const GIVEN = ['private String chosen;', 'public Hue(String name) { chosen = name; }'];
const USES = ["static void go() { new Hue('Warm').run(); }", "static void other() { new Hue('Edge').run(); }"];
const ONE = 'static void go() { new Hue().run(); }';

describe('a name that a variable of a class holds, and that the class asks a record by', () => {
  it.each([
    ['is declared with', ["private String chosen = 'Warm';"]],
    ['holds in a constant', ["static final String chosen = 'Warm';"]],
  ])('is said once, by the class, where the variable %s it', (_, members) => {
    expect(namedBy(members, ASK, ONE)).toEqual({ run: SWATCH });
    // The same where no code makes an object of the class.
    expect(namedBy(members, ASK)).toEqual({ run: SWATCH });
  });

  it('is said by each use where a constructor gives it, and nothing by the class', () => {
    expect(namedBy(GIVEN, ASK, ...USES)).toEqual({ go: SWATCH, other: TILE });
    const own = ['private String chosen;', "public Hue() { chosen = 'Warm'; }"];
    expect(namedBy(own, ASK, ONE)).toEqual({ go: SWATCH });
  });

  it('is of every record where a use does not know it, and of none where a use gives none', () => {
    const more = 'static void unsure(String name) { new Hue(name).run(); }';
    expect(namedBy(GIVEN, ASK, USES[0] ?? '', more)).toEqual({ go: SWATCH, unsure: EACH });
    expect(namedBy(GIVEN, ASK, USES[0] ?? '', 'static void none() { new Hue(null).run(); }')).toEqual({ go: SWATCH });
  });

  it('is of the records of the names that the uses give where a method with a parameter asks for the record', () => {
    const body = 'alike(chosen);';
    expect(namedBy([...GIVEN, ASKED], body, ...USES)).toEqual({ alike: EACH });
    expect(namedBy([...GIVEN, ASKED], body, USES[0] ?? '')).toEqual({ alike: SWATCH });
    expect(namedBy(["private String chosen = 'Edge';", ASKED], body, ONE)).toEqual({ alike: TILE });
  });
});

describe('a name that a variable of a class holds, and that a method chooses a way by', () => {
  it.each([
    ['with two values', WAYS],
    ['with a `switch`', SWITCH],
  ])('leaves the way of each use, %s', (_, ways) => {
    const columnsIn = `static String columnsIn(String name) { ${ways} }`;
    const body = "Database.query('SELECT ' + columnsIn(chosen));";
    expect(namedBy([...GIVEN, columnsIn], body, ...USES)).toEqual({ go: SWATCH, other: TILE });
    expect(namedBy(["private String chosen = 'Warm';", columnsIn], body, ONE)).toEqual({ run: SWATCH });
  });
});

describe('an object of such a class that the code makes by the name of its type', () => {
  const spool = [
    'public class Spool {',
    'String chosen; String rim;',
    'public Spool of(String name) { chosen = name; return this; }',
    'public Spool add(String name) { rim = name; return this; }',
    "public void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen); }",
    '}',
  ];
  const named = (...sorter: readonly string[]): Record<string, string[]> =>
    namedByText(
      reader,
      ["final Spool own = new Spool().of('Swatch__c');", "void go() { own.add('Red__c').run(); }", ...sorter],
      undefined,
      {},
      { Spool: spool },
      OBJECTS,
    );

  it.each([
    "static Object other() { return Type.forName('Spool').newInstance(); }",
    'static Object other() { return Spool.class.newInstance(); }',
    'static String other() { return Spool.class.getName(); }',
    'static String other() { return String.valueOf(Spool.class); }',
  ])('leaves what the other objects hold as it is: %s', (other) => {
    expect(named(other)['go']).toEqual(SWATCH);
  });

  it('can hold anything where JSON makes the object: the class says so', () => {
    const other = 'static void other(String text) { ((Spool) JSON.deserialize(text, Spool.class)).run(); }';
    expect(named(other)['go']).toEqual(SWATCH);
    expect(named(other)['run']).toEqual(expect.arrayContaining(['! ?']));
  });
});
