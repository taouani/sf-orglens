/**
 * The ways a process can go for different records: rule 7 of the section "The finder from flows". They come from one
 * source, the first of these that says something: the rows of a configuration object that the chain reads, the steps of
 * the approval processes it submits to, the first decision that does something else for different records or for what a
 * user chooses, automation that asks for different values of one field, the record types of the main record, and a
 * decision on a field of another record. The README says which of them the plan names, and which were added.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ApprovalFacts } from '../facts/approvals.ts';
import { all, decide, limitsOf, testedPaths, type Condition, type Known } from '../facts/conditions.ts';
import type { ExportRow } from '../facts/exports.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import type { LookupTest } from '../facts/flows.ts';
import { canonical } from '../facts/links.ts';
import { fieldOf, keyOf, type Place } from '../facts/model.ts';
import type { Value } from '../facts/values.ts';
import { actsOnWay, does, type Act, type Piece } from './acts.ts';
import { approvalWays } from './approval-ways.ts';
import type { Process } from './entries.ts';
import { compared, isSameId, keyOfSelects, rowsReadByApex, type Variants } from './read-rows.ts';

/** An act with the piece it is in. */
interface Held {
  readonly act: Act;
  readonly piece: Piece;
}

/** Where a value comes from. */
type Source =
  | { readonly is: 'main'; readonly path: string }
  | { readonly is: 'row'; readonly of: Held; readonly path: string }
  | { readonly is: 'other'; readonly name: string };

/** A row that a lookup can find, with what a record has to hold for it. */
interface Choice {
  readonly row: ExportRow;
  readonly selects: ReadonlyMap<string, string>;
  readonly places: readonly Place[];
}
interface Table {
  readonly object: ComponentKey;
  readonly choices: readonly Choice[];
  /** How many lookups stand behind each other. */
  readonly joins: number;
  /** The columns that filter or order the rows, folded. They are no answer to who works on it. */
  readonly columns: ReadonlySet<string>;
}

const RECORD_TYPE = 'RecordType.DeveloperName';
/** What the name of a field of a screen starts with where it stands in a condition as a field of the record would. */
const CHOICE = 'choice:';
/** The name of a field in what selects a variant. */
const nameOfPath = (path: string): string => (canonical(path) === canonical(RECORD_TYPE) ? RECORD_TYPE : path);

/** A condition on the rows of a lookup as one on a record. What it compares them with is written out, or not known. */
const ofRow = (condition: Condition): Condition =>
  withSides(condition, (value) =>
    value.is !== 'field'
      ? value
      : value.of === 'row' && value.rows === undefined
        ? { is: 'field', of: 'record', path: value.path }
        : { is: 'not-known', text: value.path },
  );

/**
 * The rows of the configuration object that a lookup can find, by what its filters write out and the logic between
 * them: a row stays unless it is known that it does not meet them. `null`: no file has the rows.
 */
export function rowsOfLookup(
  { step, filters, tests }: Act,
  { exports, objects }: ProjectFacts,
): readonly ExportRow[] | null {
  const lookup = step?.lookup;
  const object = lookup?.object;
  const read = object == null ? null : exports.of(object);
  if (object == null || lookup == null || read === null) return null;
  const same = (path: string, one: string, other: string): boolean | null => objects.same(object, path, one, other);
  const condition = ofRow(filters);
  return read.rows.filter((row) => {
    const now = (path: string): Known | null => {
      const cell = exports.value(row, path);
      return cell === undefined ? null : [cell];
    };
    const state = { created: null, now, before: () => null, changed: () => null, same };
    if (decide(condition, state).holds === false) return false;
    // A filter by one of several values, such as those that several callers hand over, is open in the condition.
    return (
      !lookup.allOf ||
      tests.every(({ field, operator, values }) => {
        const wanted = values.flatMap((one) => (one.is === 'literal' ? [one.text] : []));
        const [cell] = now(field) ?? [];
        if (operator !== 'EqualTo' || wanted.length === 0 || wanted.length < values.length || cell === undefined)
          return true;
        return cell !== null && wanted.some((one) => same(field, one, cell) !== false);
      })
    );
  });
}

export function variantsOf(process: Process, facts: ProjectFacts): Variants {
  const { chain, mainRecord } = process;
  const { approvals, exports, objects, people, stateFields } = facts;
  const held = chain.visits.flatMap(({ piece, acts }) =>
    [...acts.values()].flatMap(({ act, aside }) => (aside ? [] : [{ act, piece }])),
  );
  /** What the chain writes into a field of the main record. */
  const writesOf = (path: string): { readonly value: Value; readonly by: Held; readonly moves: boolean }[] =>
    held.flatMap((by) =>
      by.act.effect?.object !== mainRecord
        ? []
        : by.act.effect.fields
            .filter((one) => canonical(one.path) === canonical(path))
            .flatMap(({ values }) =>
              values.map((value) => ({ value, by, moves: by.act.effect?.events.includes('create') === false })),
            ),
    );
  /** Whether a field tells how far a record has come, and not which kind it is. */
  const isState = (path: string): boolean => {
    const field = fieldOf(mainRecord, path);
    const state = field === null ? undefined : stateFields.get(field);
    if (state === undefined) return false;
    // A field that automation only fills in new records, and with one of several values, says what a record is.
    return state.paths.length > 0 || (state.written.length > 0 && (state.moves || state.written.length === 1));
  };

  const lookupIn = ({ acts, lookups }: Piece, rows: string): Act | null =>
    acts.find((one) => one.rows !== null && one.rows === (lookups.get(rows) ?? rows)) ?? null;

  /**
   * The fields of records that get what a user put into a field of a screen, given by its name: in the flow of the act,
   * or else in the one that called it and handed the answer over.
   */
  const filledBy = (asked: string, { act, piece }: Held): readonly ComponentKey[] => {
    const all = piece.acts.flatMap(({ component, step }) =>
      (step?.asks ?? []).flatMap(({ name, fills }) =>
        foldName(name) === foldName(asked) ? [{ component, fills }] : [],
      ),
    );
    const own = all.filter(({ component }) => component === act.component);
    return (own.length > 0 ? own : all).flatMap(({ fills }) => fills);
  };

  /** Where a value of an act comes from. `null` where nothing says it. */
  const sourceOf = (value: Value, { act, piece }: Held): Source | null => {
    if (value.asked !== undefined) {
      const main = filledBy(value.asked, { act, piece }).find((field) => objects.field(field).object === mainRecord);
      if (main !== undefined) return { is: 'main', path: objects.field(main).name };
    }
    if (value.is === 'not-known') {
      // `record.Waiver_Kind__c`: a field of the record that a variable holds.
      const [head = '', ...path] = value.text.split('.');
      const flow = piece.flows.get(act.position.slice(0, -1).join('>'));
      const held = path.length === 0 ? undefined : flow?.records.get(foldName(head));
      if (held === undefined) return null;
      return held === mainRecord
        ? { is: 'main', path: path.join('.') }
        : { is: 'other', name: `${objects.nameOf(held)}.${path.join('.')}` };
    }
    if (value.is !== 'field') return null;
    const lookup = value.of === 'row' ? lookupIn(piece, value.rows ?? '') : null;
    const object = value.of === 'row' ? (lookup?.step?.lookup?.object ?? null) : piece.object;
    if (object === null) return null;
    if (object === mainRecord) return { is: 'main', path: value.path };
    if (lookup !== null && exports.of(object) !== null)
      return { is: 'row', of: { act: lookup, piece }, path: value.path };
    return { is: 'other', name: `${objects.nameOf(object)}.${value.path}` };
  };

  /**
   * The field of the main record that the flow of an act writes a value to as well: a kind that a caller hands over, and
   * that both selects the row and stands in the new record. The rows are then selected by that field.
   */
  const writtenAs = (value: Value, { piece }: Held): Source | null => {
    const name = JSON.stringify(value);
    for (const { effect } of piece.acts) {
      if (effect?.object !== mainRecord) continue;
      const field = effect.fields.find(({ values }) => values.length === 1 && JSON.stringify(values[0]) === name);
      if (field !== undefined) return { is: 'main', path: field.path };
    }
    return null;
  };

  /**
   * What decisions ask of the rows of a lookup: a flow that has read every row goes through them, and takes the one that
   * fits the record. A decision that compares a row with something else than a record says nothing here.
   */
  const testsInLoops = ({ act, piece }: Held): LookupTest[] =>
    piece.acts.flatMap(({ kind, rules, ...one }) =>
      kind !== 'decision'
        ? []
        : rules.flatMap(({ condition }) =>
            testsIn(condition).flatMap(({ left, operator, right }) => {
              const isRow = (value: Value): value is Extract<Value, { is: 'field' }> =>
                value.is === 'field' && value.of === 'row' && lookupIn(piece, value.rows ?? '') === act;
              const [row, other] = isRow(left) ? [left, right] : [right, left];
              if (!isRow(row) || sourceOf(other, { act: { kind, rules, ...one }, piece })?.is !== 'main') return [];
              return [{ field: row.path, operator: operator === 'equals' ? 'EqualTo' : operator, values: [other] }];
            }),
          ),
    );

  /** The rows a lookup finds, each with the values that lead to it. */
  const tableOf = (lookup: Held, within: readonly Act[] = []): Table | null => {
    const { act } = lookup;
    const { step } = act;
    const object = step?.lookup?.object;
    const rows = rowsOfLookup(act, facts);
    if (rows === null || object == null || step?.lookup == null || within.includes(act)) return null;
    const sorted = new Set(step.lookup.sort.map(({ field }) => foldName(field)));
    const columns = new Set(['id', 'name', ...sorted]);
    let joins = 1;
    let choices: Choice[] = rows.map((row) => ({ row, selects: new Map<string, string>(), places: [row.place] }));
    for (const test of [...act.tests, ...testsInLoops(lookup)]) {
      const { field } = test;
      const sources = test.values.map((value) => {
        const source = sourceOf(value, lookup);
        return source === null || source.is === 'other' ? (writtenAs(value, lookup) ?? source) : source;
      });
      // One value that the flow writes out is the same for every record. What a user chooses is not.
      const [only, more] = test.values;
      if (only?.asked === undefined && more === undefined && (only?.is === 'literal' || only?.is === 'empty')) continue;
      columns.add(foldName(field));
      const [first] = sources.flatMap((one) => one ?? []);
      const behind = first?.is === 'row' ? first : first?.is === 'main' ? rowBehind(first.path) : null;
      // What a record has reached of the rows, such as the number of its step, does not select them.
      if (sorted.has(foldName(field)) || isPosition(test, first ?? null, object)) continue;
      const other = behind === null || test.operator !== 'EqualTo' ? null : tableOf(behind.of, [...within, act]);
      if (behind !== null && other !== null) {
        joins = Math.max(joins, other.joins + 1);
        choices = choices.flatMap((one) => {
          const cell = exports.value(one.row, field);
          return other.choices
            .filter(({ row }) => cell != null && isSameId(exports.value(row, behind.path), cell))
            .map((from) => ({
              row: one.row,
              selects: new Map([...one.selects, ...from.selects]),
              places: [...one.places, ...from.places],
            }));
        });
        continue;
      }
      // A border, such as the least amount a row holds for, is no value of the record. The row names it.
      const name =
        first === undefined || first.is === 'row' || test.operator !== 'EqualTo'
          ? `${objects.nameOf(object)}.${field}`
          : first.is === 'main'
            ? nameOfPath(first.path)
            : first.name;
      choices = choices.map((one) => {
        const cell = exports.value(one.row, field);
        // No column says what the row holds there.
        return cell === undefined ? one : { ...one, selects: new Map([...one.selects, [name, cell ?? '']]) };
      });
    }
    return { object, choices: inOrder(choices, step.lookup.sort), joins, columns };
  };
  /** The lookup whose row gave a field of the main record its value, where one did. */
  const rowBehind = (path: string): Extract<Source, { is: 'row' }> | null => {
    for (const { value, by } of writesOf(path)) {
      const source = value.is === 'field' && value.of === 'row' ? sourceOf(value, by) : null;
      if (source?.is === 'row') return source;
    }
    return null;
  };
  /** Whether a filter says where a record stands among the rows: by its state, or by what an earlier row gave it. */
  const isPosition = ({ values }: LookupTest, source: Source | null, object: ComponentKey): boolean => {
    if (source?.is !== 'main') return false;
    if (isState(source.path) && writesOf(source.path).length > 0) return true;
    const behind = rowBehind(source.path);
    return behind?.of.act.step?.lookup?.object === object && values.length > 0;
  };
  const inOrder = (choices: readonly Choice[], sort: readonly { field: string; descending: boolean }[]): Choice[] =>
    [...choices].sort((one, other) => {
      for (const { field, descending } of sort) {
        const order = compared(exports.value(one.row, field) ?? '', exports.value(other.row, field) ?? '');
        if (order !== 0) return descending ? -order : order;
      }
      return 0;
    });

  /** The column that says who works on a row: the one with names of roles, queues and the like, or else one in use. */
  const columnOfPath = ({ choices, columns }: Table, { act, piece }: Held): string => {
    const names = [...new Set(choices.flatMap(({ row }) => [...row.values.keys()]))].sort();
    const [who] = names.flatMap((name) => {
      const cells = choices.flatMap(({ row }) => row.values.get(name) ?? []);
      const areNames = cells.length > 0 && cells.every((one) => people.approvers.has(foldName(one)));
      return columns.has(name) || !areNames ? [] : [name];
    });
    if (who !== undefined) return who;
    const used = piece.acts.flatMap(({ effect, hands }) => [
      ...(effect?.fields ?? []).flatMap(({ values }) => values),
      ...hands,
    ]);
    for (const value of used) {
      if (value.is !== 'field' || value.of !== 'row' || lookupIn(piece, value.rows ?? '') !== act) continue;
      const name = foldName(value.path);
      if (!columns.has(name) && names.includes(name)) return name;
    }
    return 'name';
  };

  const fromRows = (): Variants | null => {
    const tables = held.flatMap((one) => {
      const table = one.act.kind === 'lookup' ? tableOf(one) : null;
      const selectors = Math.max(0, ...(table?.choices ?? []).map(({ selects }) => selects.size));
      return table === null || selectors === 0 ? [] : [{ table, selectors, lookup: one }];
    });
    // The rows that say the most: those behind the most other rows, and those with the most values that select them.
    const [best] = tables.sort((one, other) => other.table.joins - one.table.joins || other.selectors - one.selectors);
    if (best === undefined) return null;
    const { object } = best.table;
    const column = columnOfPath(best.table, best.lookup);
    const groups = new Map<string, Choice[]>();
    for (const choice of best.table.choices) {
      const key = keyOfSelects(choice.selects);
      groups.set(key, [...(groups.get(key) ?? []), choice]);
    }
    return {
      variants: [...groups].map(([key, choices]) => ({
        key,
        selects: choices[0]?.selects ?? new Map(),
        path: choices.flatMap(({ row }) => {
          const cell = exports.value(row, column);
          // One user is no role, and has no place in a report.
          return cell == null || cell.trim() === '' || /@|^005\w{12}(\w{3})?$/.test(cell) ? [] : [cell.trim()];
        }),
        from: `rows of ${objects.nameOf(object)}`,
        places: choices.flatMap(({ places }) => places),
      })),
      rowsOf: [...new Set([object, ...best.table.choices.flatMap(({ places }) => places.map((one) => one.component))])],
    };
  };

  /** A condition in which everything that means a field of the main record is written as one. */
  const aboutMain = (condition: Condition, by: Held): Condition =>
    withSides(condition, (value) => {
      const source = sourceOf(value, by);
      if (source?.is === 'main') return { is: 'field', of: 'record', path: source.path };
      // What is of another record has to say nothing of the main one.
      return value.is === 'field' ? { is: 'not-known', text: value.path } : value;
    });
  /** The values that fields have where a condition holds. */
  const textsIn = (condition: Condition): Map<string, readonly string[]> =>
    new Map(
      [...limitsOf(condition)].flatMap(([name, values]) => {
        const texts = values.flatMap((one) => one ?? []);
        if (!name.startsWith('record:') || texts.length === 0 || texts.length < values.length) return [];
        return [[name.slice(name.indexOf(':') + 1), texts] as const];
      }),
    );
  /** The same of fields of the main record that tell records apart. */
  const valuesIn = (condition: Condition): Map<string, readonly string[]> =>
    new Map([...textsIn(condition)].filter(([path]) => tellsApart(path)));

  /** Whether a field of the main record can tell records apart: it is no state of theirs, and the chain does not move it. */
  const tellsApart = (path: string): boolean =>
    path.includes('.') === (canonical(path) === canonical(RECORD_TYPE)) &&
    !isState(path) &&
    !writesOf(path).some(({ moves }) => moves);

  /** What a decision is asked about: how its conditions read then, and which of the fields in them count. */
  interface Question {
    readonly about: (condition: Condition, by: Held) => Condition;
    readonly counts: (path: string) => boolean;
  }
  const onMain: Question = { about: aboutMain, counts: tellsApart };
  /** What a user chose on a screen and no field of the main record keeps. */
  const onChoice: Question = {
    about: (condition, by) => renamed(condition, (value) => (value.asked === undefined ? null : choiceOf(value, by))),
    counts: () => true,
  };
  /** A field of another record, also of one that the main record names. */
  const onOther: Question = {
    about: (condition, by) => renamed(condition, (value) => otherField(value, by)),
    counts: () => true,
  };
  /** Anything else that a flow compares with a word, such as a variable that is filled from outside. */
  const onWord: Question = {
    about: (condition, by) =>
      renamed(condition, (value) =>
        value.is === 'not-known' && value.asked === undefined && sourceOf(value, by) === null
          ? `${CHOICE}${foldName(value.text)}`
          : null,
      ),
    counts: () => true,
  };
  /** A condition in which some values stand for the field of a name, and every other field for nothing that is known. */
  const renamed = (condition: Condition, nameOf: (value: Value) => string | null): Condition =>
    withSides(condition, (value) => {
      const name = nameOf(value);
      if (name !== null) return { is: 'field', of: 'record', path: name };
      return value.is === 'field' ? { is: 'not-known', text: value.path } : value;
    });
  /** The field of another object that keeps what a user chose, or else the name of the field of the screen. */
  const choiceOf = (value: Value, by: Held): string | null => {
    const fields = filledBy(value.asked ?? '', by).map((field) => objects.field(field));
    if (fields.some(({ object }) => object === mainRecord)) return null;
    const [kept] = fields;
    return kept === undefined
      ? `${CHOICE}${foldName(value.asked ?? '')}`
      : `${objects.nameOf(kept.object)}.${kept.name}`;
  };
  const otherField = (value: Value, by: Held): string | null => {
    const source = sourceOf(value, by);
    if (source === null || source.is === 'row') return null;
    if (source.is === 'other') {
      const [object = '', ...path] = source.name.split('.');
      return path.length === 1 && foldName(path[0] ?? '') !== 'id' ? `${object}.${path[0] ?? ''}` : null;
    }
    // `Waiver_Site__r.Site_Kind__c` is the field `Site_Kind__c` of the object that the lookup field leads to.
    const [relation = '', name = '', more] = source.path.split('.');
    if (name === '' || more !== undefined || canonical(source.path) === canonical(RECORD_TYPE)) return null;
    const lookup = fieldOf(mainRecord, relation.replace(/__r$/i, '__c'));
    const [object, others] = lookup === null ? [] : objects.field(lookup).leadsTo;
    return object === undefined || others !== undefined || foldName(name) === 'id'
      ? null
      : `${objects.nameOf(object)}.${name}`;
  };

  /** The rules of a decision that can be taken, each with what it asks for. */
  const rulesOf = (by: Held, { about, counts }: Question) =>
    by.act.rules.flatMap((rule) => {
      const holds = about(rule.condition, by);
      // A branch that asks for something else than the way to it leaves open is never taken.
      const isTaken = [...limitsOf(all([about(by.act.when, by), holds])).values()].every((one) => one.length > 0);
      const tested = testedPaths(holds).filter(counts);
      const values = about === aboutMain ? valuesIn(holds) : textsIn(holds);
      return isTaken ? [{ ...rule, by, values, tested }] : [];
    });
  const otherwiseOf = ({ act }: Held): string | null =>
    act.step?.ways.find(({ way }) => way === 'otherwise')?.to ?? null;
  /** The decision that the default way of another one leads to at once, in the same run of the same flow. */
  const decisionAt = ({ act, piece }: Held, name: string): Held | null =>
    held.find(
      (one) =>
        one.piece === piece &&
        one.act.kind === 'decision' &&
        one.act.position.length === act.position.length &&
        one.act.position.at(-1) === name &&
        one.act.position.slice(0, -1).every((part, index) => part === act.position[index]),
    ) ?? null;
  /** Whether an act does something. A call does where what it calls is not read. */
  const isDone = ({ act, piece }: { readonly act: Act; readonly piece: Piece }): boolean =>
    does(act) ||
    (act.kind === 'call' &&
      !piece.flows.has(act.position.join('>')) &&
      !piece.acts.some((one) => one !== act && does(one) && one.position.join('>') === act.position.join('>')));

  /** A decision with the ways that lead out of it. */
  interface Asked {
    readonly by: Held;
    readonly rules: ReturnType<typeof rulesOf>;
    readonly ways: readonly {
      readonly name: string;
      readonly of: Held;
      readonly values: ReadonlyMap<string, readonly string[]>;
      /** What the flow comes to on this way, of that what does something, and of that what is done on no other one. */
      readonly on: readonly Act[];
      readonly acts: readonly Act[];
      readonly own: readonly Act[];
      /** Whether it only shows a screen, such as one that says what is wrong. */
      readonly onlyShows: boolean;
    }[];
  }
  /** What a decision asks, where it asks for something that counts. */
  const askedAt = (by: Held, question: Question): Asked | null => {
    if (by.act.kind !== 'decision' || by.act.step === null) return null;
    let rules = rulesOf(by, question);
    // The decision counts, whatever its operators are.
    const fields = new Set(rules.flatMap(({ tested }) => tested));
    if (fields.size === 0) return null;
    // "If, else if": a decision on the default way that asks for the same field goes on with the same question, as
    // each criterion of a process of Process Builder does.
    let last = by;
    let otherwise = otherwiseOf(by);
    const passed = new Set([by.act]);
    while (otherwise !== null) {
      const next = decisionAt(last, foldName(otherwise));
      if (next === null || passed.has(next.act)) break;
      const more = rulesOf(next, question);
      if (!more.some(({ tested }) => tested.some((path) => fields.has(path)))) break;
      passed.add(next.act);
      rules = [...rules, ...more];
      last = next;
      otherwise = otherwiseOf(next);
    }
    const leads = new Set([...rules.map(({ to }) => to), otherwise].filter((one) => one !== null));
    if (leads.size < 2) return null;
    const ways = [
      ...rules.map(({ name, to, values, by: of }) => ({ name: name ?? '', of, to, values })),
      { name: 'otherwise', of: last, to: otherwise, values: whatIsLeft(rules, question) },
    ].map((one) => ({ ...one, on: actsOnWay(one.of.piece, one.of.act, one.to, passed) }));
    return {
      by,
      rules,
      ways: ways.map(({ name, of, values, on, to }) => {
        const acts = on.filter((act) => isDone({ act, piece: of.piece }));
        const others = new Set(ways.filter((one) => one.to !== to).flatMap((one) => one.on));
        const own = acts.filter((act) => !others.has(act));
        return {
          name,
          of,
          values,
          on,
          acts,
          own,
          onlyShows: acts.length === 0 && on.some(({ kind }) => kind === 'screen'),
        };
      }),
    };
  };
  /**
   * Who works on what some acts of a flow do, in their order: those who answer in it, the steps of the approval process
   * that it submits to, and the roles, queues and groups that it names to hand something to.
   */
  const peopleOn = (acts: readonly Act[]): string[] => {
    const named = (values: readonly Value[]): string[] =>
      values.flatMap((one) => (one.is === 'literal' && people.approvers.has(foldName(one.text)) ? [one.text] : []));
    const all = acts.flatMap((act) => {
      const process = act.submit?.process ?? null;
      const submitted =
        process === null || act.submit?.object == null
          ? undefined
          : [...approvals.values()].find(
              ({ object, name }) => object === act.submit?.object && foldName(name) === foldName(process),
            );
      return [
        ...act.approvers,
        ...(submitted?.steps ?? []).flatMap(peopleOfStep),
        ...act.tests.flatMap(({ values }) => named(values)),
        ...(act.effect?.fields ?? []).flatMap(({ values }) => named(values)),
        ...named(act.hands),
      ];
    });
    return all.filter((one, index) => foldName(one) !== foldName(all[index - 1] ?? ''));
  };
  const variantsAt = ({ by }: Asked, ways: Asked['ways']): Variants => {
    const taken = new Set<string>();
    return {
      variants: ways.map(({ name, of, values, on }) => {
        const selects = new Map(
          [...values].flatMap(([path, [only, more]]) =>
            only === undefined || more !== undefined || path.startsWith(CHOICE) ? [] : [[spelled(path), only] as const],
          ),
        );
        // A branch that no one value selects, as one by a threshold, is known by its decision and its rule.
        const own = `${of.act.key}>${foldName(name)}`;
        const key = selects.size === 0 || taken.has(keyOfSelects(selects)) ? own : keyOfSelects(selects);
        taken.add(key);
        return {
          key,
          selects,
          path: peopleOn(on),
          from: `branches of ${by.act.step?.name ?? ''}`,
          places: [of.act.place],
        };
      }),
      rowsOf: [],
    };
  };

  /**
   * Whether all that the ways do is to put the main record into one state or another, and to tell somebody. That is the
   * answer a user gives at the end of one way, and no other kind of case.
   */
  const isAnswer = (ways: Asked['ways']): boolean =>
    ways.every(({ own }) =>
      own.every(
        ({ kind, effect }) =>
          kind === 'send' ||
          (kind === 'update' &&
            effect?.object === mainRecord &&
            effect.fields.some(({ field }) => stateFields.has(field))),
      ),
    );

  /**
   * The first decision that sends records different ways: one that asks for a field of the main record, where at least
   * two of its ways do something, or one that asks for what a user chose, where at least two do something of their own.
   * A check that only lets a user go on, or shows what is wrong, sends no record another way.
   */
  const fromDecision = (): Variants | null => {
    for (const by of held) {
      const main = askedAt(by, onMain);
      const doing = main?.ways.filter(({ acts }) => acts.length > 0) ?? [];
      if (main !== null && doing.length > 1) return variantsAt(main, doing);
      const choice = main === null ? askedAt(by, onChoice) : null;
      const chosen = choice?.ways.filter(({ own }) => own.length > 0) ?? [];
      if (choice !== null && chosen.length > 1 && !isAnswer(chosen)) return variantsAt(choice, chosen);
    }
    // Where no decision has two such ways, one that does something for some records and nothing for the others counts.
    for (const by of held) {
      const main = askedAt(by, onMain);
      if (main === null || main.ways.some(({ onlyShows }) => onlyShows)) continue;
      if (main.ways.some(({ acts }) => acts.length > 0)) return variantsAt(main, main.ways);
    }
    return null;
  };
  /** The same of a decision on a field of another record, or else on a word from outside, which say less of the process. */
  const fromOthers = (): Variants | null => {
    for (const question of [onOther, onWord]) {
      for (const by of held) {
        const asked = askedAt(by, question);
        const doing = asked?.ways.filter(({ own }) => own.length > 0) ?? [];
        if (asked === null || doing.length < 2) continue;
        // A flow that asks for yes or no, or for a value at all, asks for a note it made for itself.
        const words = asked.rules.flatMap(({ values }) => [...values.values()].flat());
        if (question === onOther || words.some((one) => !/^(true|false)$/i.test(one))) return variantsAt(asked, doing);
      }
    }
    return null;
  };

  /** Automation that asks for different values of one field, each for something of its own: one way for each value. */
  const fromConditions = (): Variants | null => {
    const asking = new Map<string, Map<string, { readonly value: string; readonly places: Place[] }>>();
    for (const by of held) {
      if (!does(by.act)) continue;
      for (const [path, [only, more]] of valuesIn(aboutMain(by.act.when, by))) {
        if (only === undefined || more !== undefined) continue;
        const values = asking.get(path) ?? new Map<string, { value: string; places: Place[] }>();
        const known = values.get(foldName(only)) ?? { value: only, places: [] };
        known.places.push(by.act.place);
        asking.set(path, values.set(foldName(only), known));
      }
    }
    // The field that tells the most ways apart says the most.
    const [best] = [...asking]
      .filter(([, values]) => values.size > 1)
      .sort(([one, some], [other, others]) => others.size - some.size || (one < other ? -1 : 1));
    if (best === undefined) return null;
    const [path, values] = best;
    return {
      variants: [...values.values()].map(({ value, places }) => {
        const selects = new Map([[spelled(path), value]]);
        return { key: keyOfSelects(selects), selects, path: [], from: `conditions on ${spelled(path)}`, places };
      }),
      rowsOf: [],
    };
  };

  /** The chains of steps that different records go through in the approval processes of the main record. */
  const fromApprovals = (): Variants | null => {
    const processes = new Set(held.flatMap(({ piece }) => approvals.get(piece.key) ?? []));
    const ways = approvalWays(
      [...processes].filter(({ object }) => object === mainRecord),
      mainRecord,
      objects,
      (path) => (path.includes('.') && canonical(path) !== canonical(RECORD_TYPE) ? [] : valuesInChain(path)),
      (path) => isState(path) || writesOf(path).some(({ moves }) => moves),
    );
    if (ways.length === 0) return null;
    const taken = new Set<string>();
    return {
      variants: ways.map(({ process: { key: component, label, name, place }, steps, selects: values }) => {
        const selects = new Map(
          [...values].flatMap(([path, value]) => {
            const field = path.includes('.') && canonical(path) !== canonical(RECORD_TYPE) ? null : spelled(path);
            return field === null ? [] : [[field, value] as const];
          }),
        );
        const own = `${component}>${steps.map((one) => foldName(one.name)).join('>')}`;
        const key = selects.size === 0 || taken.has(keyOfSelects(selects)) ? own : keyOfSelects(selects);
        taken.add(key);
        return {
          key,
          selects,
          path: steps.flatMap(peopleOfStep),
          from: `steps of ${label ?? name}`,
          places: steps.length === 0 ? [place] : steps.map((one) => one.place),
        };
      }),
      rowsOf: [],
    };
  };

  /** The name of a field as the project writes it, that of another object with its name. A condition gives it folded. */
  const spelled = (path: string): string => {
    if (canonical(path) === canonical(RECORD_TYPE)) return RECORD_TYPE;
    const [object = '', name] = path.split('.');
    const of = name === undefined ? mainRecord : keyOf('CustomObject', object);
    const field = of === null ? null : fieldOf(of, name ?? path);
    if (of === null || field === null) return path;
    return name === undefined ? objects.field(field).name : `${objects.nameOf(of)}.${objects.field(field).name}`;
  };
  /** The one value of a picklist or a record type that no rule names, where every rule names some of one field. */
  const whatIsLeft = (
    rules: readonly { readonly condition: Condition; readonly values: ReadonlyMap<string, readonly string[]> }[],
    question: Question,
  ): ReadonlyMap<string, readonly string[]> => {
    if (question !== onMain) return new Map();
    const [path, more] = new Set(rules.flatMap(({ values }) => [...values.keys()]));
    const areTests = rules.every(({ condition, values }) => values.size === 1 && isPlain(condition));
    if (path === undefined || more !== undefined || !areTests) return new Map();
    const named = rules.flatMap(({ values }) => values.get(path) ?? []);
    const left = valuesInChain(path).filter((one) =>
      named.every((other) => objects.same(mainRecord, path, one, other) === false),
    );
    return left.length === 1 ? new Map([[path, left]]) : new Map();
  };
  /** The values that a record of the process can have there: those its start gives it, or else those the field allows. */
  const valuesInChain = (path: string): string[] => {
    const given = writesOf(path).flatMap(({ value }) => (value.is === 'literal' ? [value.text] : [null]));
    const isNew = process.starts.every(({ piece }) => piece.acts.some((one) => createsMain(one)));
    return given.length === 0 || !isNew || given.includes(null)
      ? valuesOfField(path)
      : [...new Set(given.flatMap((one) => one ?? []))];
  };
  const createsMain = ({ effect }: Act): boolean => effect?.object === mainRecord && effect.events.includes('create');
  const valuesOfField = (path: string): string[] => {
    if (canonical(path) === canonical(RECORD_TYPE)) return objects.typesOf(mainRecord).map(({ name }) => name);
    const field = fieldOf(mainRecord, path);
    const { kind, values } = field === null ? { kind: null, values: null } : objects.field(field);
    if (kind === 'checkbox') return ['true', 'false'];
    return (values ?? []).filter(({ active }) => active).map(({ name }) => name);
  };

  const fromRecordTypes = (): Variants => {
    const types = objects.typesOf(mainRecord).sort((one, other) => (one.key < other.key ? -1 : 1));
    /** The record types that a start allows. `null`: any. */
    const allowedBy = ({ kind, piece }: Process['starts'][number]): readonly string[] | null => {
      if (kind === 'record-change' || kind === 'button') {
        const conditions = kind === 'button' ? piece.acts.slice(0, 1).map(({ when }) => when) : [];
        const asked = [...conditions, ...(piece.listener === null ? [] : [piece.listener.condition])];
        const found = asked
          .flatMap((one) => [...limitsOf(one)])
          .find(
            ([name]) =>
              name.startsWith('record:') && canonical(name.slice('record:'.length)) === canonical(RECORD_TYPE),
          );
        return found?.[1].flatMap((one) => one ?? []) ?? null;
      }
      const made = writesOf(RECORD_TYPE).filter(({ by }) => by.piece === piece);
      const names = made.flatMap(({ value }) => (value.is === 'literal' ? [value.text] : []));
      return made.length === 0 || names.length < made.length ? null : names;
    };
    const allowed = process.starts.map(allowedBy);
    const left = types.filter(({ name }) =>
      allowed.some(
        (names) => names === null || names.some((one) => objects.same(mainRecord, RECORD_TYPE, one, name) !== false),
      ),
    );
    return {
      variants:
        left.length < 2
          ? []
          : left.map(({ name, place }) => {
              const selects = new Map([[RECORD_TYPE, name]]);
              const from = `record types of ${objects.nameOf(mainRecord)}`;
              return { key: keyOfSelects(selects), selects, path: [], from, places: [place] };
            }),
      rowsOf: [],
    };
  };

  const types = (): Variants | null => {
    const found = fromRecordTypes();
    return found.variants.length === 0 ? null : found;
  };
  const found =
    fromRows() ??
    rowsReadByApex(process, facts, tellsApart) ??
    fromApprovals() ??
    fromDecision() ??
    fromConditions() ??
    types() ??
    fromOthers();
  return found ?? { variants: [], rowsOf: [] };
}

/** Who answers a step of an approval process: the queues, the roles and the fields it names, or else its own label. */
function peopleOfStep({ approvers, label, name }: ApprovalFacts['steps'][number]): string[] {
  const names = approvers.flatMap((who) => who.name ?? []);
  return names.length > 0 ? names : [label ?? name];
}

/** The tests that all have to hold where a condition does. */
const testsIn = (condition: Condition): Extract<Condition, { is: 'test' }>[] =>
  condition.is === 'test' ? [condition] : condition.is === 'all' ? condition.of.flatMap(testsIn) : [];

/** A condition with other values on the sides of its tests. */
function withSides(condition: Condition, side: (value: Value) => Value): Condition {
  switch (condition.is) {
    case 'all':
    case 'any':
      return { ...condition, of: condition.of.map((one) => withSides(one, side)) };
    case 'not':
    case 'came':
      return { ...condition, of: withSides(condition.of, side) };
    case 'test':
      return { ...condition, left: side(condition.left), right: side(condition.right) };
    default:
      return condition;
  }
}

/** Whether a condition is one test, or several of which one has to hold. */
const isPlain = (condition: Condition): boolean =>
  condition.is === 'test' || (condition.is === 'any' && condition.of.every(isPlain));
