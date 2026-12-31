/**
 * The keyword of sharing of each Apex class, and how each query, search and DML statement runs (decision records 0108
 * and 0130): with the access of the user, after a check of it on the object of the statement in its member, or in
 * system mode as the code asks. The first part holds the analysis of the fixture project against `sharing` and
 * `modes` of key v4. The second holds small classes written here, for what the fixture does not have.
 */
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Reference } from '../src/core/references.ts';
import { analyseSource, type SourceAnalysis } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { FIXTURES_DIR, loadAnswerKey } from './helpers/answer-key.ts';
import { ApexSource, viaOf } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const isApex = (key: string): boolean => key.startsWith('ApexClass:') || key.startsWith('ApexTrigger:');

/** How a reference says its statement runs: `runs how line:column`, or `null` where it says nothing. */
const modeOf = (reference: Reference): string | null => {
  const { runs, how, mark } = reference.attrs ?? {};
  if (runs === undefined) return null;
  const at = mark as { line: number; column: number; file?: string };
  return `${text(runs)} ${text(how)} ${at.file === undefined ? '' : `${at.file}:`}${String(at.line)}:${String(at.column)}`;
};

/** A value of the attributes as a text: a text as it is, anything else as JSON. */
const text = (value: unknown): string =>
  typeof value === 'string' ? value : value === undefined ? 'undefined' : JSON.stringify(value);

describe('the sharing and the modes of the Apex of the fixture project', () => {
  const answers = loadAnswerKey();
  let analysis: SourceAnalysis;
  let references: readonly Reference[];

  beforeAll(async () => {
    const tree = readFolders(join(FIXTURES_DIR, answers.project), ['force-app']).tree;
    analysis = analyseSource(tree, (await resolveComponents(tree, ['force-app'])).components, { apex: reader });
    references = analysis.components.filter((one) => isApex(one.key)).flatMap((one) => one.references);
  });

  it('gives every class its keyword of sharing, as the key says, and an interface and an enum none', () => {
    const classes = analysis.components.filter((one) => isApex(one.key) && one.attrs?.['kind'] === 'class');
    expect(answers.sharing).toHaveLength(40);
    expect(classes.map((one) => `${one.key} ${text(one.attrs?.['sharing'])}`).sort()).toEqual(
      answers.sharing.map((one) => `${one.class} ${one.sharing}`).sort(),
    );
    const others = analysis.components.filter(
      (one) => isApex(one.key) && (one.attrs?.['kind'] === 'interface' || one.attrs?.['kind'] === 'enum'),
    );
    expect(others.length).toBeGreaterThan(0);
    expect(others.filter((one) => one.attrs !== null && 'sharing' in one.attrs)).toEqual([]);
  });

  it('marks the statement of each mode of the key at the reference to its object, and no other statement', () => {
    expect(answers.modes).toHaveLength(13);
    const at = (file: string, line: number, column: number): string => `${file}:${String(line)}:${String(column)}`;
    // The reference of the key to the object of each statement.
    const marked = answers.modes.map((mode) => {
      const reference = references.find(
        (one) =>
          one.from === mode.from &&
          (one.kind === 'reads' || one.kind === 'writes') &&
          one.location !== undefined &&
          at(one.location.file, one.location.line, one.location.column ?? 0) === at(mode.file, mode.line, mode.column),
      );
      return `${mode.from} ${at(mode.file, mode.line, mode.column)} ${reference === undefined ? 'missing' : String(modeOf(reference))}`;
    });
    expect(marked).toEqual(
      answers.modes.map(
        (mode) =>
          `${mode.from} ${at(mode.file, mode.line, mode.column)} ${mode.how === undefined ? 'null' : `${mode.runs} ${mode.how} ${String(mode.mark.line)}:${String(mode.mark.column)}`}`,
      ),
    );
    // Every reference that says how its statement runs is of a statement of the key, by its member and its mark.
    const keyed = new Set(
      answers.modes
        .filter((mode) => mode.how !== undefined)
        .map(
          (mode) => `${mode.from} ${mode.runs} ${mode.how ?? ''} ${String(mode.mark.line)}:${String(mode.mark.column)}`,
        ),
    );
    const found = references.filter((one) => modeOf(one) !== null).map((one) => `${one.from} ${String(modeOf(one))}`);
    expect(found.length).toBeGreaterThan(keyed.size);
    expect([...new Set(found)].sort()).toEqual([...keyed].sort());
    // Only the reads and writes of the statements take the mode: the object and the fields a query reads, and what DML
    // writes.
    expect(
      [...new Set(references.filter((one) => modeOf(one) !== null).map((one) => `${one.kind} ${viaOf(one)}`))].sort(),
    ).toEqual(['reads soql', 'reads text', 'writes dml']);
  });

  it('marks the fields a statement reads as it marks its object', () => {
    const enforced = references.filter(
      (one) => one.from === 'ApexClass:invoiceaccess#method:enforced()' && one.kind === 'reads',
    );
    expect(enforced.map((one) => `${one.kind} ${String(one.to)} ${String(modeOf(one))}`)).toEqual([
      'reads CustomField:invoice__c.amount__c user security-enforced 7:59',
      'reads CustomObject:invoice__c user security-enforced 7:59',
    ]);
  });
});

describe('how a statement of Apex runs', () => {
  const code = (...lines: string[]): string => [...lines, ''].join('\n');
  /** The references of each member of a class `C` written with these lines, with how their statements run. */
  const modes = (...lines: string[]): string[] => modesWith({}, ...lines);
  /** The same, with more classes, by their names, whose references come with those of `C`. */
  const modesWith = (classes: Readonly<Record<string, string>>, ...lines: string[]): string[] =>
    analysed(classes, ...lines)
      .components.flatMap((one) => one.references)
      .filter((one) => one.kind === 'reads' || one.kind === 'writes')
      .map(
        (one) =>
          `${String(one.location?.line)}:${String(one.location?.column)} ${one.kind} ${String(one.to)} ${String(modeOf(one))}`,
      );
  /** The analysis of a class `C` written with these lines, and of more classes, by their names. */
  const analysed = (classes: Readonly<Record<string, string>>, ...lines: string[]): SourceAnalysis => {
    const source = new ApexSource();
    for (const [name, body] of Object.entries(classes)) source.apexClass(name, body);
    source.object('Invoice__c', '<label>Invoice</label>');
    source.field('Invoice__c', 'Amount__c', '<type>Currency</type>');
    source.object('Tax_Code__c', '<label>Tax code</label>');
    source.apexClass('C', code('public with sharing class C {', ...lines, '}'));
    source.apexClass(
      'Runner',
      code(
        'public class Runner {',
        '    public static List<SObject> run(String text) {',
        '        return Database.query(text, AccessLevel.USER_MODE);',
        '    }',
        '}',
      ),
    );
    const analysis = analyseSource(source.tree, source.listed, { apex: reader });
    expect(analysis.issues.filter((one) => one.severity === 'error')).toEqual([]);
    return analysis;
  };

  it('takes a text that Database runs with AccessLevel, and a query the call is given as it is', () => {
    expect(
      modes(
        '    List<Invoice__c> a() {',
        "        return Database.query('SELECT Amount__c FROM Invoice__c', AccessLevel.USER_MODE);",
        '    }',
        '    Database.QueryLocator b() {',
        '        return Database.getQueryLocator([SELECT Id FROM Invoice__c], System.AccessLevel.SYSTEM_MODE);',
        '    }',
        '    List<Invoice__c> c() {',
        "        return Database.query('SELECT Amount__c FROM Invoice__c WITH USER_MODE');",
        '    }',
      ),
    ).toEqual([
      '3:39 reads CustomField:invoice__c.amount__c user access-level 3:79',
      '3:54 reads CustomObject:invoice__c user access-level 3:79',
      '6:57 reads CustomObject:invoice__c system system-mode 6:89',
      '9:39 reads CustomField:invoice__c.amount__c user user-mode 9:70',
      '9:54 reads CustomObject:invoice__c user user-mode 9:70',
    ]);
  });

  it('takes the DML of Database with AccessLevel, and a statement as user or as system', () => {
    expect(
      modes(
        '    void a(List<Invoice__c> rows) {',
        '        Database.insert(rows, false, AccessLevel.USER_MODE);',
        '        upsert as user rows;',
        '        delete as system rows;',
        '        Database.update(rows);',
        '    }',
      ),
    ).toEqual([
      '3:18 writes CustomObject:invoice__c user access-level 3:50',
      '4:9 writes CustomObject:invoice__c user as-user 4:19',
      '5:9 writes CustomObject:invoice__c system system-mode 5:19',
      '6:18 writes CustomObject:invoice__c null',
    ]);
  });

  it('takes stripInaccessible only for the access the statement needs, and records that are not given again', () => {
    expect(
      modes(
        '    void a(List<Invoice__c> rows) {',
        '        insert (List<Invoice__c>) Security.stripInaccessible(AccessType.CREATABLE, rows).getRecords();',
        '        SObjectAccessDecision readable = Security.stripInaccessible(AccessType.READABLE, rows);',
        '        update (List<Invoice__c>) readable.getRecords();',
        '        SObjectAccessDecision again = Security.stripInaccessible(AccessType.UPDATABLE, rows);',
        '        List<Invoice__c> changed = again.getRecords();',
        '        changed = rows;',
        '        update changed;',
        '        List<Invoice__c> read = (List<Invoice__c>) Security.stripInaccessible(',
        '            AccessType.UPDATABLE,',
        '            [SELECT Id FROM Invoice__c]',
        '        ).getRecords();',
        '    }',
      ),
    ).toEqual([
      '3:9 writes CustomObject:invoice__c user strip-inaccessible 3:44',
      '5:9 writes CustomObject:invoice__c null',
      '9:9 writes CustomObject:invoice__c null',
      '12:29 reads CustomObject:invoice__c null',
    ]);
  });

  it('takes records that stripInaccessible gave also where the code added to them since, which it does not follow', () => {
    expect(
      modes(
        '    void a(List<Invoice__c> rows, Invoice__c extra) {',
        '        List<Invoice__c> kept = (List<Invoice__c>) Security.stripInaccessible(AccessType.UPDATABLE, rows).getRecords();',
        '        kept.add(extra);',
        '        update kept;',
        '    }',
      ),
    ).toEqual(['5:9 writes CustomObject:invoice__c user strip-inaccessible 3:61']);
  });

  it('takes the records that stripInaccessible gives back as of the object of those it was handed, without a cast', () => {
    expect(
      modes(
        '    void a(List<Invoice__c> rows, List<SObject> any) {',
        '        insert Security.stripInaccessible(AccessType.CREATABLE, rows).getRecords();',
        '        SObjectAccessDecision decision = Security.stripInaccessible(AccessType.UPDATABLE, rows);',
        '        update as user decision.getRecords();',
        '        Database.upsert(Security.stripInaccessible(AccessType.UPSERTABLE, rows).getRecords(), false);',
        '        delete Security.stripInaccessible(AccessType.UPDATABLE, rows).getRecords();',
        '        insert Security.stripInaccessible(AccessType.CREATABLE, any).getRecords();',
        '    }',
      ),
    ).toEqual([
      '3:9 writes CustomObject:invoice__c user strip-inaccessible 3:25',
      '5:9 writes CustomObject:invoice__c user as-user 5:19',
      '6:18 writes CustomObject:invoice__c user strip-inaccessible 6:34',
      '7:9 writes CustomObject:invoice__c null',
    ]);
  });

  it('warns about records that stripInaccessible gives back of no known object, and only about those', () => {
    const analysis = analysed(
      {},
      '    void a(List<Invoice__c> rows, List<SObject> any) {',
      '        update as user Security.stripInaccessible(AccessType.UPDATABLE, rows).getRecords();',
      '        update as user Security.stripInaccessible(AccessType.UPDATABLE, any).getRecords();',
      '    }',
    );
    expect(
      analysis.issues
        .filter((one) => one.code === 'PATH_NOT_FOLLOWED' && one.componentKey?.startsWith('ApexClass:c#') === true)
        .map((one) => one.message),
    ).toEqual([
      'classes/C.cls, line 4: nothing says which object the records that "update" writes are of, so the write was not followed.',
    ]);
  });

  it('gives the records that stripInaccessible gives back to a method as a list of SObject, as Apex declares them', () => {
    const analysis = analysed(
      {},
      '    void save(List<SObject> records) {}',
      '    void save(List<Invoice__c> records) {}',
      '    void one(SObject record) {}',
      '    void one(Invoice__c record) {}',
      '    void a(List<Invoice__c> rows) {',
      '        SObjectAccessDecision decision = Security.stripInaccessible(AccessType.READABLE, rows);',
      '        save(decision.getRecords());',
      '        one(decision.getRecords()[0]);',
      "        Object amount = decision.getRecords()[0].get('Amount__c');",
      "        for (SObject record : decision.getRecords()) record.put('Amount__c', 1);",
      '    }',
    );
    const of = (key: string): string[] =>
      (analysis.components.find((one) => one.key === key)?.references ?? [])
        .filter((one) => one.kind !== 'uses-type')
        .map(
          (one) =>
            `${String(one.location?.line)}:${String(one.location?.column)} ${one.kind} ${String(one.to)} ${one.confidence}`,
        );
    // The call goes to the overload of `SObject`, as in Apex, and what the records hold is of their object.
    expect(of('ApexClass:c#method:a(list<invoice__c>)')).toEqual([
      '8:9 calls ApexClass:c#method:save(list<sobject>) confirmed',
      '9:9 calls ApexClass:c#method:one(sobject) confirmed',
      '10:55 reads CustomField:invoice__c.amount__c probable',
      '11:66 writes CustomField:invoice__c.amount__c probable',
    ]);
  });

  it('takes a check of the object before the statement in its member, and not one of a field, after it or elsewhere', () => {
    expect(
      modes(
        '    List<Invoice__c> a() {',
        '        if (!Invoice__c.SObjectType.getDescribe().isAccessible()) return null;',
        '        return [SELECT Id FROM Invoice__c];',
        '    }',
        '    void b(Invoice__c row) {',
        '        if (Schema.sObjectType.Invoice__c.fields.Amount__c.isUpdateable()) update row;',
        '        insert row;',
        '        Boolean late = Schema.SObjectType.Invoice__c.isCreateable();',
        '        delete row;',
        '    }',
        '    void c(Invoice__c row) {',
        '        if (Schema.sObjectType.Tax_Code__c.isDeletable()) delete row;',
        '    }',
      ),
    ).toEqual([
      '4:32 reads CustomObject:invoice__c checked check 3:51',
      '7:76 writes CustomObject:invoice__c null',
      '8:9 writes CustomObject:invoice__c null',
      // Any of the four checks of the object counts, whichever access the statement needs.
      '10:9 writes CustomObject:invoice__c checked check 9:54',
      '13:59 writes CustomObject:invoice__c null',
    ]);
  });

  it('gives a query in the filter of another its mode, and what a query binds none', () => {
    expect(
      modes(
        '    List<Invoice__c> a(Invoice__c row) {',
        '        return [SELECT Id FROM Invoice__c WHERE Id IN (SELECT Id FROM Invoice__c) AND Amount__c = :row.Amount__c WITH USER_MODE];',
        '    }',
      ),
    ).toEqual([
      '3:32 reads CustomObject:invoice__c user user-mode 3:119',
      '3:71 reads CustomObject:invoice__c user user-mode 3:119',
      '3:87 reads CustomField:invoice__c.amount__c user user-mode 3:119',
      '3:104 reads CustomField:invoice__c.amount__c null',
    ]);
  });

  it('gives what a call names in a text that a method runs as a query the mode of that query, or of a check of the method', () => {
    expect(
      modes(
        '    List<Invoice__c> run(String text) {',
        '        return Database.query(text, AccessLevel.USER_MODE);',
        '    }',
        '    List<Invoice__c> checked(String text) {',
        '        Boolean can = Schema.sObjectType.Invoice__c.isAccessible();',
        '        return Database.query(text);',
        '    }',
        '    void a() {',
        "        run('SELECT Amount__c FROM Invoice__c');",
        "        checked('SELECT Amount__c FROM Invoice__c');",
        '    }',
      ),
    ).toEqual([
      '10:21 reads CustomField:invoice__c.amount__c user access-level 3:49',
      '10:36 reads CustomObject:invoice__c user access-level 3:49',
      '11:25 reads CustomField:invoice__c.amount__c checked check 6:53',
      '11:40 reads CustomObject:invoice__c checked check 6:53',
    ]);
    // A method of another class: the mark says the file it stands in.
    expect(modes('    void a() {', "        Runner.run('SELECT Id FROM Invoice__c');", '    }')).toEqual([
      '3:36 reads CustomObject:invoice__c user access-level classes/Runner.cls:3:49',
    ]);
    // The text that the call gives says how the query runs.
    expect(
      modes(
        '    List<Invoice__c> plain(String text) {',
        '        return Database.query(text);',
        '    }',
        '    void a() {',
        "        plain('SELECT Id FROM Invoice__c WITH USER_MODE');",
        '    }',
      ),
    ).toEqual(['6:31 reads CustomObject:invoice__c user user-mode 6:47']);
  });

  it('says nothing of the mode that a method gives back with only some of its texts (record 0259)', () => {
    const runs = 'reads CustomObject:invoice__c user';
    expect(
      modesWith(
        {
          // It adds the word where it is asked to, and whether it was is not followed.
          Spool: code(
            'public class Spool {',
            '    Boolean isEnforced = false;',
            '    public Spool enforced() { isEnforced = true; return this; }',
            "    public String words() { if (!isEnforced) { return ''; } return ' WITH SECURITY_ENFORCED '; }",
            "    public static String always() { return ' WITH SECURITY_ENFORCED '; }",
            '}',
          ),
        },
        "    void a() { Database.query('SELECT Amount__c FROM Invoice__c' + new Spool().words()); }",
        "    void b() { Database.query('SELECT Id FROM Invoice__c' + Spool.always()); }",
        // The ways of the member that runs the query are told apart.
        '    void c(Boolean asUser) {',
        "        String text = 'SELECT Id FROM Invoice__c';",
        "        if (asUser) text += ' WITH USER_MODE';",
        '        Database.query(text);',
        '    }',
        // So it is where another method runs the text.
        "    void d() { search('SELECT Id FROM Invoice__c' + new Spool().words()); }",
        "    void e() { search('SELECT Id FROM Invoice__c' + Spool.always()); }",
        '    void search(String text) { Database.query(text); }',
      ).filter((one) => !one.includes('#var:')),
    ).toEqual([
      '2:39 reads CustomField:invoice__c.amount__c null',
      '2:54 reads CustomObject:invoice__c null',
      `3:47 ${runs} security-enforced 3:67`,
      `5:39 ${runs} user-mode 6:36`,
      '5:39 reads CustomObject:invoice__c null',
      '9:39 reads CustomObject:invoice__c null',
      `10:39 ${runs} security-enforced 10:59`,
    ]);
  });

  it('keeps a reference of a text that two statements run for each, as each runs', () => {
    expect(
      modes(
        '    void a() {',
        "        String q = 'SELECT Amount__c FROM Invoice__c';",
        '        List<Invoice__c> one = Database.query(q, AccessLevel.USER_MODE);',
        '        List<Invoice__c> two = Database.query(q);',
        '    }',
      ),
    ).toEqual([
      '3:28 reads CustomField:invoice__c.amount__c user access-level 4:62',
      '3:28 reads CustomField:invoice__c.amount__c null',
      '3:43 reads CustomObject:invoice__c user access-level 4:62',
      '3:43 reads CustomObject:invoice__c null',
    ]);
  });

  it('takes a check that stands before the call that runs a text, wherever the text was written, and the nearest one', () => {
    expect(
      modes(
        '    List<Invoice__c> a() {',
        "        String q = 'SELECT Id FROM Invoice__c';",
        '        if (!Schema.sObjectType.Invoice__c.isAccessible()) return null;',
        '        return Database.query(q);',
        '    }',
        '    List<Invoice__c> b() {',
        "        String q = 'SELECT Id FROM Invoice__c';",
        '        List<Invoice__c> rows = Database.query(q);',
        '        Boolean late = Schema.sObjectType.Invoice__c.isAccessible();',
        '        return rows;',
        '    }',
        '    void c(Invoice__c row) {',
        '        Boolean one = Schema.sObjectType.Invoice__c.isAccessible();',
        '        Boolean two = Schema.sObjectType.Invoice__c.isUpdateable();',
        '        update row;',
        '    }',
        '    List<Invoice__c> checked(String text) {',
        '        Boolean one = Schema.sObjectType.Invoice__c.isAccessible();',
        '        Boolean two = Schema.sObjectType.Invoice__c.isAccessible();',
        '        return Database.query(text);',
        '    }',
        '    void d() {',
        "        checked('SELECT Id FROM Invoice__c');",
        '    }',
      ),
    ).toEqual([
      '3:36 reads CustomObject:invoice__c checked check 4:44',
      '8:36 reads CustomObject:invoice__c null',
      '16:9 writes CustomObject:invoice__c checked check 15:53',
      '24:33 reads CustomObject:invoice__c checked check 20:53',
    ]);
  });

  it('marks a word of WITH that a method writes in its own text where the method writes it, also through another method', () => {
    const own = code(
      'public class Own {',
      '    public static List<SObject> go(String f) {',
      "        return Database.query('SELECT ' + f + ' FROM Invoice__c WITH USER_MODE');",
      '    }',
      '}',
    );
    expect(
      modesWith(
        { Own: own },
        '    List<Invoice__c> inner(String text) {',
        '        return Database.query(text, AccessLevel.USER_MODE);',
        '    }',
        '    List<Invoice__c> outer(String text) {',
        '        return inner(text);',
        '    }',
        '    List<SObject> through(String f) {',
        '        return Own.go(f);',
        '    }',
        '    void a() {',
        "        Own.go('Amount__c');",
        "        outer('SELECT Id FROM Invoice__c');",
        "        through('Amount__c');",
        '    }',
      ),
    ).toEqual([
      '12:17 reads CustomField:invoice__c.amount__c user user-mode classes/Own.cls:3:70',
      '13:31 reads CustomObject:invoice__c user access-level 3:49',
      '14:18 reads CustomField:invoice__c.amount__c user user-mode classes/Own.cls:3:70',
      '3:54 reads CustomObject:invoice__c user user-mode 3:70',
    ]);
  });

  it('marks such a word also of a method that is worked out while a statement of another is read (record 0230)', () => {
    // Whether the calls of `a` give it all it is given is asked while its query is read, and that reads `b`, which
    // calls it. Whether those of `b` do is asked while the query of `a` is read again for the call, and that reads `c`.
    expect(
      modes(
        "    void a(String f) { Database.query('SELECT ' + f + ' FROM Invoice__c WITH USER_MODE'); }",
        "    void b(String f) { a(f); Database.query('SELECT ' + f + ' FROM Invoice__c WITH USER_MODE'); }",
        "    void c(String f) { b(f); Database.query('SELECT ' + f + ' FROM Invoice__c WITH USER_MODE'); }",
        '    void d() {',
        "        c('Amount__c');",
        '    }',
      ).filter((one) => one.startsWith('6:')),
    ).toEqual([
      '6:12 reads CustomField:invoice__c.amount__c user user-mode 2:78',
      '6:12 reads CustomField:invoice__c.amount__c user user-mode 3:84',
      '6:12 reads CustomField:invoice__c.amount__c user user-mode 4:84',
    ]);
  });

  it('takes a search that Search runs with AccessLevel, and a check of each object it returns', () => {
    expect(
      modes(
        '    List<List<SObject>> a() {',
        "        return Search.query('FIND \\'x\\' RETURNING Invoice__c(Amount__c)', AccessLevel.USER_MODE);",
        '    }',
        '    List<List<SObject>> b() {',
        '        Boolean can = Schema.sObjectType.Invoice__c.isAccessible();',
        "        return [FIND 'x' RETURNING Invoice__c(Amount__c), Tax_Code__c];",
        '    }',
      ),
    ).toEqual([
      '3:51 reads CustomObject:invoice__c user access-level 3:87',
      '3:62 reads CustomField:invoice__c.amount__c user access-level 3:87',
      '7:36 reads CustomObject:invoice__c checked check 6:53',
      '7:47 reads CustomField:invoice__c.amount__c checked check 6:53',
      '7:59 reads CustomObject:tax_code__c null',
    ]);
  });

  it('takes the mode a search names after WITH, in brackets and in a text, before a check (decision record 0139)', () => {
    expect(
      modes(
        '    List<List<SObject>> a() {',
        '        Boolean can = Schema.sObjectType.Invoice__c.isAccessible();',
        "        return [FIND 'x' RETURNING Invoice__c(Amount__c), Tax_Code__c WITH /* how */ USER_MODE];",
        '    }',
        '    List<List<SObject>> b() {',
        "        return Search.query('FIND \\'x\\' RETURNING Invoice__c(Amount__c) WITH SYSTEM_MODE');",
        '    }',
      ),
    ).toEqual([
      '4:36 reads CustomObject:invoice__c user user-mode 4:86',
      '4:47 reads CustomField:invoice__c.amount__c user user-mode 4:86',
      '4:59 reads CustomObject:tax_code__c user user-mode 4:86',
      '7:51 reads CustomObject:invoice__c system system-mode 7:78',
      '7:62 reads CustomField:invoice__c.amount__c system system-mode 7:78',
    ]);
  });
});
