/**
 * The reader of Apex (`extraction/apex-reader.ts`): what it makes of a file, where it says that it cannot read
 * one, and that its grammar is loaded once. A second parser holds the whole model in
 * `extraction-apex-adapters.test.ts`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader, Expr, Member, Query, Stmt, TypeDecl, Unit } from '../src/extraction/apex-syntax.ts';
import { PROBES, probeSource, readApexFiles } from './helpers/apex-sources.ts';
import { FIXTURES_DIR } from './helpers/answer-key.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** The place of the `nth` occurrence of a word in a text of one line, as the model gives it. */
const at = (source: string, word: string, nth = 1): { line: number; column: number } => {
  let index = -1;
  for (let found = 0; found < nth; found += 1) index = source.indexOf(word, index + 1);
  if (index === -1) throw new Error(`"${word}" is not in the text.`);
  return { line: 1, column: index + 1 };
};

const onlyType = (unit: Unit): TypeDecl => {
  expect(unit.problems).toEqual([]);
  const [type] = unit.types;
  if (type === undefined || unit.types.length !== 1) throw new Error('The file has not one type.');
  return type;
};

const methodBody = (member: Member | undefined): readonly Stmt[] => {
  if (member?.kind !== 'method' || member.body?.kind !== 'block') throw new Error('No method with a body.');
  return member.body.stmts;
};

/** An expression in a few words, for a comparison that does not hold every place. */
const shown = (expr: Expr): string => {
  if (expr.kind === 'name') return expr.name.text;
  if (expr.kind === 'string') return `'${expr.raw}'`;
  if (expr.kind === 'literal') return expr.text.toLowerCase();
  return expr.kind;
};

describe('the reader of Apex', () => {
  it('is loaded once', async () => {
    expect(await loadApexReader()).toBe(reader);
    expect(reader.name).toBe('web-tree-sitter-sfapex');
  });

  it('reads every Apex file of the fixture project without a problem', () => {
    const files = readApexFiles(join(FIXTURES_DIR, 'billing-sfdx'));
    expect(files.map((file) => file.kind).sort()).toEqual([
      ...Array<string>(36).fill('class'),
      'trigger',
      'trigger',
      'trigger',
    ]);
    for (const file of files) expect(reader.parseUnit(file.source, file.kind).problems, file.path).toEqual([]);
  });

  it.each(PROBES)('reads $name', (probe) => {
    const { source, kind } = probeSource(probe);
    expect(reader.parseUnit(source, kind).problems).toEqual([]);
  });

  it('says that it has a problem with a file that is not Apex, and does not throw', () => {
    const folder = join(FIXTURES_DIR, 'parser-negative');
    const files = readdirSync(folder).filter((file) => file.endsWith('.cls'));
    expect(files).toHaveLength(5);
    for (const file of files) {
      const unit = reader.parseUnit(readFileSync(join(folder, file), 'utf8'), 'class');
      expect(unit.problems.length, file).toBeGreaterThan(0);
    }
  });

  it('keeps the class a class extends, the interfaces it implements, and those an interface extends', () => {
    const source =
      'public virtual class A extends Base implements I1, Outer.I2 { interface J extends K, L { void m(); } enum Color { RED, GREEN } }';
    const type = onlyType(reader.parseUnit(source, 'class'));
    expect(type.name).toEqual({ text: 'A', at: at(source, 'A') });
    expect(type.extends).toEqual([{ name: 'Base', args: [], array: 0, at: at(source, 'Base') }]);
    expect(type.implements).toEqual([
      { name: 'I1', args: [], array: 0, at: at(source, 'I1') },
      { name: 'Outer.I2', args: [], array: 0, at: at(source, 'Outer') },
    ]);
    const [inner, color] = type.members;
    if (inner?.kind !== 'type' || color?.kind !== 'type') throw new Error('The class holds no inner types.');
    expect(inner.decl).toMatchObject({ kind: 'interface', implements: [] });
    expect(inner.decl.extends.map((one) => one.name)).toEqual(['K', 'L']);
    expect(color.decl).toMatchObject({ kind: 'enum', extends: [], implements: [] });
    expect(color.decl.values.map((value) => value.text)).toEqual(['RED', 'GREEN']);
  });

  it('gives a class without extends and implements empty lists', () => {
    const type = onlyType(reader.parseUnit('public class A { }', 'class'));
    expect({ extends: type.extends, implements: type.implements }).toEqual({ extends: [], implements: [] });
  });

  it('keeps the values of a when beside the type it binds', () => {
    const source =
      "public class S { void m(Object o, String s, Color c) { switch on s { when 'a', 'b' { } when null { } when else { } } switch on o { when Account a { } } switch on c { when RED, GREEN { } } } }";
    const [onText, onObject, onEnum] = methodBody(onlyType(reader.parseUnit(source, 'class')).members[0]);
    if (onText?.kind !== 'switch' || onObject?.kind !== 'switch' || onEnum?.kind !== 'switch')
      throw new Error('The method holds no three switches.');
    expect(onText.whens.map((when) => when.values.map(shown))).toEqual([["'a'", "'b'"], ['null'], []]);
    expect(onText.whens.map((when) => when.binding)).toEqual([undefined, undefined, undefined]);
    expect(onObject.whens).toHaveLength(1);
    expect(onObject.whens[0]?.values).toEqual([]);
    expect(onObject.whens[0]?.binding).toEqual({
      type: { name: 'Account', args: [], array: 0, at: at(source, 'Account') },
      name: { text: 'a', at: at(source, 'a {') },
    });
    expect(onEnum.whens.map((when) => when.values.map(shown))).toEqual([['RED', 'GREEN']]);
  });

  it('keeps a class that a trigger declares', () => {
    const unit = reader.parseUnit(
      'trigger InvoiceTrigger on Invoice__c (before insert) { Helper.run(); class Inner { void m() { } } }',
      'trigger',
    );
    expect(unit.problems).toEqual([]);
    expect(unit.types).toEqual([]);
    expect(unit.trigger?.name.text).toBe('InvoiceTrigger');
    expect(unit.trigger?.object.text).toBe('Invoice__c');
    expect(unit.trigger?.body.map((stmt) => stmt.kind)).toEqual(['expr']);
    expect(
      unit.trigger?.members.map((member) => (member.kind === 'type' ? member.decl.name.text : member.kind)),
    ).toEqual(['Inner']);
  });

  it('counts a column in UTF-16 units, also behind a character of two units', () => {
    const source = "public class C { void m(Invoice__c inv) { String e = '\u{1F600}\u{1F600}'; inv.Amount__c = 1; } }";
    const [, assignment] = methodBody(onlyType(reader.parseUnit(source, 'class')).members[0]);
    if (assignment?.kind !== 'expr' || assignment.expr.kind !== 'assign' || assignment.expr.left.kind !== 'dot')
      throw new Error('No assignment to a field.');
    expect(assignment.expr.left.name).toEqual({ text: 'Amount__c', at: at(source, 'Amount__c') });
  });

  it('reads a file that starts with a byte order mark, with the places of the text without it', () => {
    const type = onlyType(reader.parseUnit('﻿public class Marked { }', 'class'));
    expect(type.name).toEqual({ text: 'Marked', at: { line: 1, column: 14 } });
  });

  it('gives the problems in the order of the text, without quoting the source', () => {
    const source = [
      'public class Broken {',
      '    void first() {',
      '        Integer secretValue = ;',
      '    }',
      '    void second() {',
      '        if (secretCondition {',
      '    }',
      '}',
      '',
    ].join('\n');
    const { problems } = reader.parseUnit(source, 'class');
    expect(problems.length).toBeGreaterThanOrEqual(2);
    expect(problems[0]?.at.line).toBe(3);
    const places = problems.map(({ at: place }) => place.line * 1000 + place.column);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    for (const problem of problems) expect(problem.message).not.toMatch(/secret/i);
  });

  it('says that a file holds something beside the one type or trigger it declares', () => {
    const cases = [
      { source: "public class A { } System.debug('x');", kind: 'class', word: 'System' },
      { source: 'Integer i = 1; public class A { }', kind: 'class', word: 'Integer' },
      { source: 'public class A { } public class B { }', kind: 'class', word: 'public class B' },
      { source: 'public class A { } trigger T on Account (before insert) { }', kind: 'trigger', word: 'public' },
    ] as const;
    for (const { source, kind, word } of cases) {
      const message = `The file holds something beside the ${kind === 'class' ? 'type' : 'trigger'} it declares.`;
      expect(reader.parseUnit(source, kind).problems, source).toEqual([{ at: at(source, word), message }]);
    }
    // A comment is no declaration.
    expect(reader.parseUnit('/* head */ public class A { } // tail', 'class').problems).toEqual([]);
  });

  it('reads an operator that is written with a space inside it', () => {
    const source = 'public class C { void m(Integer a) { Boolean b = a > = 0; } }';
    const [local] = methodBody(onlyType(reader.parseUnit(source, 'class')).members[0]);
    if (local?.kind !== 'local' || local.vars[0]?.init?.kind !== 'binary') throw new Error('No comparison.');
    expect(local.vars[0].init.op).toBe('>=');
  });

  it('repairs the forms of Apex its grammar does not read, and keeps the text and the places as written', () => {
    const source =
      "public class C { Integer n; void m() { (n) = 1; Boolean b = boolean.valueOf('true'); List<List<SObject>> l = [FIND 'x' RETURNING Account(Name) WITH USER_MODE]; } }";
    const unit = reader.parseUnit(source, 'class');
    const [assign, local, search] = methodBody(onlyType(unit).members[1]);
    expect(assign).toEqual({
      kind: 'expr',
      expr: {
        kind: 'assign',
        op: '=',
        left: { kind: 'name', name: { text: 'n', at: at(source, 'n)') } },
        right: { kind: 'literal', at: at(source, '1;'), text: '1' },
      },
    });
    // The name keeps the small letter it was written with, though the parser read a capital.
    if (local?.kind !== 'local' || local.vars[0]?.init?.kind !== 'call') throw new Error('No call.');
    expect(local.vars[0].init.target).toEqual({ kind: 'name', name: { text: 'boolean', at: at(source, 'boolean') } });
    expect(local.vars[0].init.name).toEqual({ text: 'valueOf', at: at(source, 'valueOf') });
    if (search?.kind !== 'local' || search.vars[0]?.init?.kind !== 'sosl') throw new Error('No search.');
    expect(search.vars[0].init.search.returning).toEqual([
      { object: { text: 'Account', at: at(source, 'Account') }, fields: [[{ text: 'Name', at: at(source, 'Name)') }]] },
    ]);
    // The mode the repair took out of the text is the mode of the search, where it was written.
    expect(search.vars[0].init.search.mode).toEqual({ text: 'USER_MODE', at: at(source, 'USER_MODE') });
    // A search that is built as text is repaired too, and the place is one in the text.
    const text = "FIND 'x' RETURNING Account(Name) WITH /* how */ user_mode";
    const { mode, ...rest } = reader.parseSearch(text) ?? { mode: undefined };
    expect(mode).toEqual({ text: 'user_mode', at: { line: 1, column: 49 } });
    expect({ ...rest, mode: undefined }).toEqual(reader.parseSearch("FIND 'x' RETURNING Account(Name)"));
  });

  it('repairs a mode of WITH in a search only, and brackets only where a statement or an expression can start', () => {
    // A query reads its mode before ORDER BY: one after it is not Apex, and is left a problem.
    const query =
      'public class C { List<Account> m() { return [SELECT Id FROM Account ORDER BY Name WITH USER_MODE]; } }';
    expect(reader.parseUnit(query, 'class').problems.map((problem) => problem.at)).toEqual([at(query, 'WITH')]);
    // A bracket after an operator does not hold the target of an assignment.
    const operator = 'public class C { Integer n; void m() { Integer y = 1 + (n) = 2; } }';
    expect(reader.parseUnit(operator, 'class').problems).not.toEqual([]);
  });

  it('reads a statement that starts with Trigger, and keeps the name as written (record 0155)', () => {
    const source =
      "trigger T on Account (before insert) { Trigger.new[0].addError('x'); if (true) trigger.old.clear(); }";
    const unit = reader.parseUnit(source, 'trigger');
    expect(unit.problems).toEqual([]);
    const [first, second] = unit.trigger?.body ?? [];
    expect(first).toEqual({
      kind: 'expr',
      expr: {
        kind: 'call',
        target: {
          kind: 'index',
          target: {
            kind: 'dot',
            target: { kind: 'name', name: { text: 'Trigger', at: at(source, 'Trigger.') } },
            name: { text: 'new', at: at(source, 'new[') },
            safe: false,
          },
          index: { kind: 'literal', at: at(source, '0]'), text: '0' },
        },
        name: { text: 'addError', at: at(source, 'addError') },
        args: [{ kind: 'string', at: at(source, "'x'"), raw: 'x' }],
      },
    });
    // After an `if`, and in small letters, it is the same.
    if (second?.kind !== 'if' || second.then.kind !== 'expr' || second.then.expr.kind !== 'call')
      throw new Error('No call after the if.');
    const { target } = second.then.expr;
    if (target?.kind !== 'dot') throw new Error('No dot.');
    expect(target.target).toEqual({ kind: 'name', name: { text: 'trigger', at: at(source, 'trigger.old') } });
    // In a class the grammar reads it as the keyword too, and the statement is repaired the same way.
    const inClass = 'public class C { void m() { Trigger.new.clear(); } }';
    const [statement] = methodBody(onlyType(reader.parseUnit(inClass, 'class')).members[0]);
    if (statement?.kind !== 'expr' || statement.expr.kind !== 'call' || statement.expr.target?.kind !== 'dot')
      throw new Error('No call in the class.');
    expect(statement.expr.target.target).toEqual({
      kind: 'name',
      name: { text: 'Trigger', at: at(inClass, 'Trigger') },
    });
  });

  it('says where an error is that the repairs leave, and not where a form they repaired stands', () => {
    // The parser of the text as written gives up at the first target in brackets. The class lacks its last brace.
    const source = 'public class C { Integer n; void m() { (n) = 1; { (n) = 1; } }';
    expect(reader.parseUnit(source, 'class').problems).toEqual([
      { at: { line: 1, column: 63 }, message: 'The parser expected "}" here.' },
    ]);
  });

  it('repairs nothing in a string or a comment, and leaves an error beside a repair a problem', () => {
    // The same text with the brackets as spaces says where the parser cannot read the other.
    const broken =
      "public class C { Integer n; void m() { String s = '(n) = 1'; /* (n) = 1 */ (n) = 1; Integer y = ; } }";
    const plain =
      "public class C { Integer n; void m() { String s = '(n) = 1'; /* (n) = 1 */  n  = 1; Integer y = ; } }";
    const unit = reader.parseUnit(broken, 'class');
    expect(unit.problems).toHaveLength(1);
    expect(unit.problems).toEqual(reader.parseUnit(plain, 'class').problems);
    const [local] = methodBody(unit.types[0]?.members[1]);
    if (local?.kind !== 'local' || local.vars[0]?.init?.kind !== 'string') throw new Error('No string.');
    expect(local.vars[0].init.raw).toBe('(n) = 1');
  });

  it('says that a file declares nothing', () => {
    expect(reader.parseUnit('', 'class').problems).toEqual([
      { at: { line: 1, column: 1 }, message: 'The file declares no type.' },
    ]);
    expect(reader.parseUnit('// only a comment\n', 'class').problems).toEqual([
      { at: { line: 1, column: 1 }, message: 'The file declares no type.' },
    ]);
    expect(reader.parseUnit('public class C { }', 'trigger').problems).toContainEqual({
      at: { line: 1, column: 1 },
      message: 'The file declares no trigger.',
    });
  });

  it('reads a query that is built as text, and refuses text that is not one query', () => {
    const query = reader.parseQuery(
      'SELECT Id, Account__r.Name FROM Invoice__c WHERE Status__c = :status ORDER BY Name',
    );
    expect(query?.from.map((part) => part.text)).toEqual(['Invoice__c']);
    expect(query?.fields.map((path) => path.map((part) => part.text).join('.'))).toEqual([
      'Id',
      'Account__r.Name',
      'Status__c',
      'Name',
    ]);
    expect(query?.binds.map(shown)).toEqual(['status']);
    // The places are places in the text: the first line, and the column of the word.
    expect(query?.from[0]?.at).toEqual({ line: 1, column: 33 });
    expect(reader.parseQuery('SELECT Id FROM Account WHERE Name = ')).toBeUndefined();
    expect(reader.parseQuery('SELECT Id FROM Account]; delete [SELECT Id FROM Contact')).toBeUndefined();
    expect(reader.parseQuery('SELECT Id FROM Account];} class Z{Object z=[SELECT Name FROM Contact')).toBeUndefined();
    expect(reader.parseQuery('this is not a query')).toBeUndefined();
    // A file read after a query has the places of its own text.
    expect(onlyType(reader.parseUnit('public class After { }', 'class')).name.at).toEqual({ line: 1, column: 14 });
  });

  it('reads a search that is built as text, and refuses text that is not one search', () => {
    const search = reader.parseSearch(
      'FIND :term IN NAME FIELDS RETURNING Account(Name, Owner.Name WHERE Tier__c = :tier), Invoice__c LIMIT 10',
    );
    expect(search?.returning.map((one) => one.object.text)).toEqual(['Account', 'Invoice__c']);
    expect(search?.returning.map((one) => one.fields.map((path) => path.map((part) => part.text).join('.')))).toEqual([
      ['Name', 'Owner.Name', 'Tier__c'],
      [],
    ]);
    expect(search?.binds.map(shown)).toEqual(['term', 'tier']);
    // The places are places in the text.
    expect(search?.returning[0]?.object.at).toEqual({ line: 1, column: 37 });
    expect(reader.parseSearch('FIND :term IN ALL FIELDS RETURNING')).toBeUndefined();
    expect(reader.parseSearch('SELECT Id FROM Account')).toBeUndefined();
    expect(
      reader.parseSearch('FIND :t RETURNING Account];} class Z{Object z=[FIND :u RETURNING Contact'),
    ).toBeUndefined();
  });

  it('keeps the conditions of a WHERE that every record of the query meets (record 0223)', () => {
    const read = (where: string): string[] | undefined =>
      reader
        .parseQuery(`SELECT Id FROM Rule__mdt WHERE ${where}`)
        ?.conditions.map(
          (one) =>
            `${one.field.text} ${one.holds ? 'is' : 'is not'} ${one.ofBoolean ? 'the flag ' : ''}${one.like === true ? 'like ' : ''}${JSON.stringify(one.values)}`,
        );
    // The only condition, or those joined with `AND`: a text or a flag by `=`, `!=` or `<>`, a list of texts by `IN` or
    // `NOT IN`. A text is as it stands between its quotes, and a flag in small letters.
    expect(read("Kind__c = 'a B'")).toEqual(['Kind__c is ["a B"]']);
    expect(read("Kind__c != 'a' AND Lit__c = TRUE and Lit__c <> False AND Kind__c = ''")).toEqual([
      'Kind__c is not ["a"]',
      'Lit__c is the flag ["true"]',
      'Lit__c is not the flag ["false"]',
      'Kind__c is [""]',
    ]);
    expect(read("Kind__c IN ('a', 'b') AND Kind__c NOT  IN ('c') AND Kind__c in('d')")).toEqual([
      'Kind__c is ["a","b"]',
      'Kind__c is not ["c"]',
      'Kind__c is ["d"]',
    ]);
    // Brackets around one condition, or around the whole clause, change nothing. What follows the clause does not.
    expect(read("((Kind__c = 'a') AND (Lit__c = true)) ORDER BY Kind__c LIMIT 2")).toEqual([
      'Kind__c is ["a"]',
      'Lit__c is the flag ["true"]',
    ]);
    // The pattern of a `LIKE` is kept as it is written (record 0259).
    expect(read("Kind__c LIKE 'a%' AND Kind__c like '_b'")).toEqual([
      'Kind__c is like ["a%"]',
      'Kind__c is like ["_b"]',
    ]);
    // A condition that is not read is left out, and the others stay: every record still meets them.
    expect(
      read(
        "Kind__c = :kind AND Kind__c IN :kinds AND Kind__c LIKE 'a\\'%' AND Kind__c = null AND Step__c = 1 AND Kind__c > 'a' " +
          "AND Kind__c IN ('a', :kind) AND Kind__c IN (SELECT Name FROM Account) AND Kind__c = 'it\\'s' AND " +
          "Day__c = TODAY AND toLabel(Kind__c) = 'a' AND Kinds__c INCLUDES ('a') AND r.Kind__c = 'a' AND " +
          "Parent__r.Kind__c = 'a' AND Lit__c IN (true) AND (Kind__c = 'a' OR Lit__c = true) AND " +
          "(Kind__c = 'b' AND Lit__c = true) AND (NOT Kind__c = 'c') AND Last__c = 'z'",
      ),
    ).toEqual(['Last__c is ["z"]']);
    // What is joined with `OR`, or stands after `NOT`, says nothing of every record.
    expect(read("Kind__c = 'a' OR Lit__c = true")).toEqual([]);
    expect(read("NOT Kind__c = 'a'")).toEqual([]);
    expect(read("(Kind__c = 'a' AND Lit__c = true) OR Kind__c = 'b'")).toEqual([]);
    expect(reader.parseQuery('SELECT Id FROM Rule__mdt')?.conditions).toEqual([]);
    // The field of a condition has its place in the text.
    const placed = "SELECT Id FROM Rule__mdt WHERE (Kind__c = 'a') AND\n  Lit__c = true";
    expect(reader.parseQuery(placed)?.conditions.map((one) => one.field.at)).toEqual([
      { line: 1, column: placed.indexOf('Kind__c') + 1 },
      { line: 2, column: 3 },
    ]);
    // A subquery has its own.
    const nested = reader.parseQuery(
      "SELECT Id FROM Account WHERE Id IN (SELECT Account__c FROM Invoice__c WHERE Status__c = 'Paid')",
    );
    expect([nested?.conditions.length, nested?.nested[0]?.conditions.map((one) => one.values)]).toEqual([
      0,
      [['Paid']],
    ]);
  });

  it('keeps apart the conditions that compare a field with what the code gives (record 0230)', () => {
    const query = (where: string): Query | undefined => reader.parseQuery(`SELECT Id FROM Rule__mdt WHERE ${where}`);
    const read = (where: string): string[] | undefined =>
      query(where)?.bound.map((one) => `${one.field.text} ${one.holds ? 'is' : 'is not'} ${one.bind.kind}`);
    expect(read('Kind__c = :kind')).toEqual(['Kind__c is name']);
    expect(read("Kind__c != :Kinds.OLD AND Lit__c = true AND Kind__c <> :('a' + b) AND (Kind__c=:of(1))")).toEqual([
      'Kind__c is not dot',
      'Kind__c is not binary',
      'Kind__c is call',
    ]);
    // The conditions of a text or a flag beside them are where they were, and each bind is among those of the query.
    const beside = query("Kind__c = :kind AND Kind__c = 'a' AND Last__c = :last.trim()");
    expect(beside?.conditions.map((one) => one.values)).toEqual([['a']]);
    expect(beside?.binds.map(shown)).toEqual(['kind', 'call']);
    expect(beside?.bound.map((one) => [shown(one.bind), one.field.at.column])).toEqual([
      ['kind', 32],
      ['call', 70],
    ]);
    // A list of values and the pattern of a `LIKE` are told apart from a value (record 0259).
    const by = query('Kind__c IN :kinds AND Kind__c NOT IN :kinds AND Kind__c LIKE :kind AND Kind__c = :kind');
    expect(by?.bound.map((one) => [one.holds, one.by])).toEqual([
      [true, 'in'],
      [false, 'in'],
      [true, 'like'],
      [true, undefined],
    ]);
    // Any other comparison with a bind, a field that is not named alone, and what `OR` or `NOT` joins give none.
    expect(
      read(
        'Step__c > :step AND ' +
          'Kind__c IN (:kind) AND toLabel(Kind__c) = :kind AND r.Kind__c = :kind AND Parent__r.Kind__c = :kind AND ' +
          '(Kind__c = :kind OR Lit__c = :lit) AND (Kind__c = :kind AND Lit__c = :lit) AND (NOT Kind__c = :kind)',
      ),
    ).toEqual([]);
    expect(read('Kind__c = :kind OR Lit__c = :lit')).toEqual([]);
    expect(read('NOT Kind__c = :kind')).toEqual([]);
    expect(reader.parseQuery('SELECT Id FROM Rule__mdt')?.bound).toEqual([]);
  });

  it('says whether a query gives records, rows of aggregates or a number, and that an alias is no field', () => {
    const read = (text: string): unknown => {
      const query = reader.parseQuery(text);
      return [query?.gives, query?.fields.map((path) => path.map((part) => part.text).join('.'))];
    };
    expect(read('SELECT Id, toLabel(Status__c) FROM Invoice__c')).toEqual(['records', ['Id', 'Status__c']]);
    expect(read('SELECT COUNT() FROM Invoice__c WHERE Amount__c > 0')).toEqual(['count', ['Amount__c']]);
    expect(read('SELECT COUNT(Id) n FROM Invoice__c')).toEqual(['aggregates', ['Id']]);
    expect(read('SELECT FORMAT(SUM(Amount__c)) total FROM Invoice__c')).toEqual(['aggregates', ['Amount__c']]);
    expect(read('SELECT Account__c a FROM Invoice__c GROUP BY Account__c')).toEqual([
      'aggregates',
      ['Account__c', 'Account__c'],
    ]);
    // The aliases are kept apart, as written, with their places.
    expect(
      reader.parseQuery('SELECT toLabel(Status__c) StatusLabel, FORMAT(Amount__c) amount FROM Invoice__c')?.aliases,
    ).toEqual([
      { text: 'StatusLabel', at: { line: 1, column: 27 } },
      { text: 'amount', at: { line: 1, column: 58 } },
    ]);
    // `FIELDS()` names no field: it is kept apart, with its parameter in upper case.
    const every = reader.parseQuery('SELECT Name, FIELDS(custom) FROM Invoice__c LIMIT 200');
    expect([every?.fields.length, every?.everyField]).toEqual([1, [{ text: 'CUSTOM', at: { line: 1, column: 14 } }]]);
    // A subquery of the filter gives what its own select list says.
    const nested = reader.parseQuery('SELECT COUNT() FROM Account WHERE Id IN (SELECT AccountId FROM Contact)');
    expect([nested?.gives, nested?.nested[0]?.gives]).toEqual(['count', 'records']);
  });
});
