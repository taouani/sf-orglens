/**
 * The ways a process can go for different records: rule 7 of the section "The finder from flows". They come from one
 * source. The rows of a configuration object that the manifest names come first. After them comes the first source that
 * tells two to ten ways apart by values of a record (`isTelling`), and before all others one that names a kind or who
 * works on it, and not only yes and no: records of custom metadata, the steps of the approval
 * processes it submits to or the decisions on the main record, whichever tells more, what a user chooses, automation that
 * asks for different values of one field, and the record types. Where none does, the first that says anything is taken.
 * The README says which of them the plan names, and which were added.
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
import { does, wayFrom, type Act, type Piece } from './acts.ts';
import { approvalWays } from './approval-ways.ts';
import { goesWith, type Process } from './entries.ts';
import {
  columnOfPeople,
  compared,
  isOneUser,
  isSameId,
  keyOfSelects,
  keysOnce,
  rowsReadByApex,
  type Variants,
} from './read-rows.ts';
import {
  areOfTheCourse,
  fieldsComeTo,
  isTelling,
  MOST_WAYS,
  nameKinds,
  namesKind,
  namesState,
  toldApart,
} from './telling.ts';
import { isLog } from './words.ts';

/** An act with the piece it is in. */
interface Held {
  readonly act: Act;
  readonly piece: Piece;
}

/** Where a value comes from. */
type Origin =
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
/** The steps of a flow that do nothing with what they are about. */
const SHOWS_OR_ASKS: ReadonlySet<string> = new Set(['screen', 'decision', 'loop']);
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
  /**
   * What the chain writes into a field of the main record. Where a flow looks a record type up by its name, the facts
   * hold a write of the id and one of the name. They are one write, and only the name says which it is.
   */
  const writesOf = (path: string): { readonly value: Value; readonly by: Held; readonly moves: boolean }[] =>
    held.flatMap((by) => {
      const { effect } = by.act;
      if (effect?.object !== mainRecord) return [];
      const all = effect.fields.filter((one) => canonical(one.path) === canonical(path));
      const named = all.filter((one) => foldName(one.path) === canonical(RECORD_TYPE));
      return (named.length > 0 ? named : all).flatMap(({ values }) =>
        values.map((value) => ({ value, by, moves: movesTo(value, path, effect) })),
      );
    });
  /**
   * Whether a write changes what a record is, and does not only fill it in. What may be a new record is only filled in
   * where the field was empty, or where the value is not the automation's own: the one a user gives it.
   */
  const movesTo = (value: Value, path: string, effect: Act['effect']): boolean => {
    if (effect === null || effect.events.every((one) => one === 'create')) return false;
    if (!effect.events.includes('create')) return true;
    const [before, more] = effect.before.get(foldName(path)) ?? [];
    return value.is === 'literal' && (before !== null || more !== undefined);
  };
  /** The fields of which some automation asks whether a stored record has come to hold a value: people change them. */
  const comeTo = fieldsComeTo(facts.listeners);
  /** Whether a field tells how far a record has come, and not which kind it is. */
  const isStateField = (field: ComponentKey): boolean => {
    if (field === process.field) return true;
    const state = stateFields.get(field);
    // A field that automation only fills in new records, and with one of several values, says what a record is.
    if (state !== undefined && (state.paths.length > 0 || state.moves || state.written.length < 2)) return true;
    // No automation that was read changes the field, so either nobody does or only people do. That people do is said by
    // its name and by what waits for it, whether the field has one sign of a state or two values in new records.
    const { kind, name } = objects.field(field);
    return kind === 'picklist' && (namesState(name) || comeTo.has(field));
  };
  const isState = (path: string): boolean => {
    const field = fieldOf(mainRecord, path);
    return field !== null && isStateField(field);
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
  const sourceOf = (value: Value, { act, piece }: Held): Origin | null => {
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
  const writtenAs = (value: Value, { piece }: Held): Origin | null => {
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
  const rowBehind = (path: string): Extract<Origin, { is: 'row' }> | null => {
    for (const { value, by } of writesOf(path)) {
      const source = value.is === 'field' && value.of === 'row' ? sourceOf(value, by) : null;
      if (source?.is === 'row') return source;
    }
    return null;
  };
  /** Whether a filter says where a record stands among the rows: by its state, or by what an earlier row gave it. */
  const isPosition = ({ values }: LookupTest, source: Origin | null, object: ComponentKey): boolean => {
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
  const columnOfPath = (table: Table, { act, piece }: Held): string => {
    const { choices, columns } = table;
    const names = [...new Set(choices.flatMap(({ row }) => [...row.values.keys()]))].sort();
    const who = columnOfPeople(choicesRows(table), columns, people.approvers);
    if (who !== null) return who;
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

  const choicesRows = ({ choices }: Table): readonly ExportRow[] => choices.map(({ row }) => row);
  /** The rows that a flow looks up: those the manifest names, or the records of a custom metadata type. */
  const fromRows = (ofMetadata: boolean): Variants | null => {
    const tables = held.flatMap((one) => {
      const object = one.act.step?.lookup?.object;
      if (one.act.kind !== 'lookup' || object == null || exports.of(object)?.isMetadata !== ofMetadata) return [];
      const table = tableOf(one);
      const selectors = Math.max(0, ...(table?.choices ?? []).map(({ selects }) => selects.size));
      return table === null || selectors === 0 ? [] : [{ table, selectors, lookup: one }];
    });
    // The rows that say the most: those behind the most other rows, and those with the most values that select them.
    const [best] = tables.sort((one, other) => other.table.joins - one.table.joins || other.selectors - one.selectors);
    if (best === undefined || best.table.choices.length === 0) return null;
    const { object } = best.table;
    // Where no file says what selects a row, nothing tells a person which variant it is.
    const known = best.table.choices.filter(({ selects }) => selects.size > 0);
    const column = columnOfPath({ ...best.table, choices: known }, best.lookup);
    const groups = new Map<string, Choice[]>();
    for (const choice of known) {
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
          return cell == null || cell.trim() === '' || isOneUser(cell) ? [] : [cell.trim()];
        }),
        from: `rows of ${objects.nameOf(object)}`,
        places: choices.flatMap(({ places }) => places),
      })),
      rowsOf: [...new Set([object, ...known.flatMap(({ places }) => places.map((one) => one.component))])],
    };
  };

  /**
   * The records of custom metadata types that say the ways of a process. Nobody named them, and most of them are settings
   * of the code. So their values have to be those of a picklist or a record type of the main record, or they have to say
   * who works on it, and what they select has to be something that a record can hold.
   */
  function* fromRowsOfMetadata(): Generator<Variants> {
    for (const found of [fromRows(true), rowsReadByApex(process, facts, tellsApart, true)]) {
      if (found === null) continue;
      const isHeld = ([name, value]: readonly [string, string]): boolean => {
        const values = hasKinds(name) ? valuesOfField(name) : [];
        return (
          value === '' ||
          values.length === 0 ||
          values.some((one) => objects.same(mainRecord, name, one, value) !== false)
        );
      };
      const variants = found.variants.filter(({ selects }) => [...selects].every(isHeld));
      const namesKinds = [...new Set(variants.flatMap(({ selects }) => [...selects.keys()]))].some(
        (name) => hasKinds(name) && new Set(variants.map(({ selects }) => selects.get(name) ?? '')).size > 1,
      );
      const namesPeople = variants.some(({ path }) => path.some((one) => people.approvers.has(foldName(one))));
      if (namesKinds || namesPeople) yield { ...found, variants };
    }
  }
  /** Whether a field of the main record says by its values which kind of record it is: a picklist or the record type. */
  const hasKinds = (name: string): boolean => {
    if (canonical(name) === canonical(RECORD_TYPE)) return true;
    const field = fieldOf(mainRecord, name);
    return field !== null && objects.field(field).kind === 'picklist';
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
    if (kept === undefined) return `${CHOICE}${foldName(value.asked ?? '')}`;
    return isStateField(kept.key) ? null : `${objects.nameOf(kept.object)}.${kept.name}`;
  };
  const otherField = (value: Value, by: Held): string | null => {
    const source = sourceOf(value, by);
    if (source === null || source.is === 'row') return null;
    /** The name of a field with its object. How far another record has come is no kind of case, and neither is an id. */
    const named = (object: ComponentKey | null, name: string): string | null => {
      const field = object === null ? null : fieldOf(object, name);
      if (object === null || field === null || foldName(name) === 'id' || isStateField(field)) return null;
      return `${objects.nameOf(object)}.${name}`;
    };
    if (source.is === 'other') {
      const [object = '', name = '', more] = source.name.split('.');
      return name === '' || more !== undefined ? null : named(keyOf('CustomObject', object), name);
    }
    // `Waiver_Site__r.Site_Kind__c` is the field `Site_Kind__c` of the object that the lookup field leads to.
    const [relation = '', name = '', more] = source.path.split('.');
    if (name === '' || more !== undefined || canonical(source.path) === canonical(RECORD_TYPE)) return null;
    // The field behind a custom relationship ends with `__c`, and that behind a standard one, such as `Account`, with `Id`.
    const isCustom = /__r$/i.test(relation);
    const lookup = fieldOf(mainRecord, isCustom ? relation.replace(/__r$/i, '__c') : `${relation}Id`);
    const [object, others] = lookup === null ? [] : objects.field(lookup).leadsTo;
    return object === undefined || others !== undefined ? null : named(object, name);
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

  /** A way out of a decision. */
  interface AskedWay {
    readonly name: string;
    readonly of: Held;
    readonly values: ReadonlyMap<string, readonly string[]>;
    /** What the flow comes to on this way, of that what does something, and of that what is done on no other one. */
    readonly on: readonly Act[];
    readonly acts: readonly Act[];
    readonly own: readonly Act[];
    /** Whether it gets something ready that no other way does: it looks a record up or fills a variable. */
    readonly prepares: boolean;
    /** Whether it only shows a screen, such as one that says what is wrong. */
    readonly onlyShows: boolean;
  }
  /** A decision with the ways that lead out of it. */
  interface Asked {
    readonly by: Held;
    readonly rules: ReturnType<typeof rulesOf>;
    readonly ways: readonly AskedWay[];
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
    const all = [
      ...rules.map(({ name, to, values, by: of }) => ({ name: name ?? '', of, to, values })),
      { name: 'otherwise', of: last, to: otherwise, values: whatIsLeft(rules, question) },
    ].map((one) => ({ ...one, way: wayFrom(one.of.piece, one.of.act, one.to, passed) }));
    const ways = all.flatMap(({ name, of, values, to, way: { acts: on, steps, ends } }): AskedWay[] => {
      // "Add another line?" leads back to the question. That is the course of the work and no kind of case.
      if (!ends) return [];
      const others = all.filter((one) => one.to !== to).map(({ way }) => way);
      const acts = on.filter((act) => isDone({ act, piece: of.piece }));
      return [
        {
          name,
          of,
          values,
          on,
          acts,
          own: acts.filter((act) => !others.some((one) => one.acts.includes(act))),
          prepares: steps.some(
            (step) => !SHOWS_OR_ASKS.has(step.kind) && !others.some((one) => one.steps.includes(step)),
          ),
          onlyShows: acts.length === 0 && on.some(({ kind }) => kind === 'screen'),
        },
      ];
    });
    return ways.length < 2 ? null : { by, rules, ways };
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
    const keyFor = keysOnce();
    return {
      variants: ways.map(({ name, of, values, on }) => {
        const selects = new Map(
          [...values].flatMap(([path, [only, more]]) =>
            only === undefined || more !== undefined || path.startsWith(CHOICE) ? [] : [[spelled(path), only] as const],
          ),
        );
        // A branch that no one value selects, as one by a threshold, is known by its decision and its rule.
        return {
          key: keyFor(selects.size === 0 ? null : keyOfSelects(selects), `${of.act.key}>${foldName(name)}`),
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
   * Whether an act is more than the answer at the end of some work. An answer puts the main record into a state, submits
   * it, tells somebody or leaves a task behind, and no kind of case is needed for that.
   */
  const isMoreThanAnswer = ({ kind, effect, submit }: Act): boolean => {
    if (kind === 'send') return false;
    if (kind === 'submit') return submit?.process != null;
    if (effect?.object == null) return true;
    if (effect.object !== mainRecord) return !goesWith(effect.object) && !isLog(objects.nameOf(effect.object));
    return kind !== 'update' || !effect.fields.some(({ field }) => isStateField(field));
  };

  let ofMain: readonly Asked[] | null = null;
  /** The decisions on a field of the main record, in the order of the chain. Several sources ask for them. */
  const decisionsOnMain = (): readonly Asked[] => (ofMain ??= held.flatMap((by) => askedAt(by, onMain) ?? []));
  const withOwn = ({ ways }: Asked): number => ways.filter(({ own }) => own.length > 0).length;
  /** The variants of a decision: its ways that do something. */
  const ofWays = (asked: Asked): Variants =>
    variantsAt(
      asked,
      asked.ways.filter(({ acts }) => acts.length > 0),
    );
  /**
   * Those that send records different ways: at least two do something that the others do not. A check that only lets a
   * user go on, or shows what is wrong, sends no record another way, and neither does one that fills in what is missing.
   */
  function* fromDecisions(): Generator<Variants> {
    for (const asked of decisionsOnMain()) if (withOwn(asked) > 1) yield ofWays(asked);
  }
  /** Those whose ways get different things ready for what all of them do, such as who gets the record. */
  function* fromPreparations(): Generator<Variants> {
    for (const asked of decisionsOnMain()) {
      if (withOwn(asked) > 1) continue;
      const ways = asked.ways.filter(({ own, prepares }) => own.length > 0 || prepares);
      if (ways.length > 1 && ways.some(({ values }) => values.size > 0)) yield variantsAt(asked, ways);
    }
  }
  /** Those that do something for some records and nothing for the others. */
  function* fromSingleWays(): Generator<Variants> {
    for (const asked of decisionsOnMain())
      if (withOwn(asked) === 1 && !asked.ways.some(({ onlyShows }) => onlyShows)) yield variantsAt(asked, asked.ways);
  }
  /** The decisions on what a user chose and no field of the main record keeps, where two of the ways are work of their own. */
  function* fromChoices(): Generator<Variants> {
    for (const by of held) {
      const asked = askedAt(by, onChoice);
      if (asked === null || areOfTheCourse(textsOf(asked), offeredTo(asked))) continue;
      if (asked.ways.filter(({ own }) => own.some(isMoreThanAnswer)).length > 1) yield ofWays(asked);
    }
  }
  /** The same of a decision on a field of another record, or else on a word from outside, which say less of the process. */
  function* fromOthers(): Generator<Variants> {
    for (const question of [onOther, onWord]) {
      for (const by of held) {
        const asked = askedAt(by, question);
        // A flow that asks for yes or no, for a number or for a value at all asks for a note it made for itself.
        if (asked !== null && textsOf(asked).some(namesKind) && withOwn(asked) > 1) yield ofWays(asked);
      }
    }
  }
  /** What a user could choose in the fields of a screen that a decision asks for. Mostly no rule names the last choice. */
  const offeredTo = ({ rules }: Asked): readonly string[] =>
    rules.flatMap(({ condition, by }) => {
      const names = new Set(askedIn(condition).map(foldName));
      return by.piece.acts.flatMap(({ step }) =>
        (step?.asks ?? []).flatMap(({ name, offers }) => (names.has(foldName(name)) ? offers : [])),
      );
    });
  /** The texts that the rules of a decision ask for. */
  const textsOf = ({ rules }: Asked): readonly string[] => rules.flatMap(({ values }) => [...values.values()].flat());

  /** Automation that asks for different values of one field, each for something of its own: one way for each value. */
  function* fromConditions(): Generator<Variants> {
    const asked = new Map<string, Map<string, { readonly value: string; readonly places: Place[] }>>();
    for (const by of held) {
      if (!does(by.act)) continue;
      for (const [path, [only, more]] of valuesIn(aboutMain(by.act.when, by))) {
        if (only === undefined || more !== undefined) continue;
        const values = asked.get(path) ?? new Map<string, { value: string; places: Place[] }>();
        const known = values.get(foldName(only)) ?? { value: only, places: [] };
        known.places.push(by.act.place);
        asked.set(path, values.set(foldName(only), known));
      }
    }
    // The field that tells the most ways apart says the most, up to as many as a person would tell apart.
    const [best] = [...asked]
      .filter(([, { size }]) => size > 1 && size <= MOST_WAYS)
      .sort(([one, some], [other, others]) => others.size - some.size || (one < other ? -1 : 1));
    if (best === undefined) return;
    const [path, values] = best;
    yield {
      variants: [...values.values()].map(({ value, places }) => {
        const selects = new Map([[spelled(path), value]]);
        return { key: keyOfSelects(selects), selects, path: [], from: `conditions on ${spelled(path)}`, places };
      }),
      rowsOf: [],
    };
  }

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
    const keyFor = keysOnce();
    return {
      variants: ways.map(({ process: { key: component, label, name, place }, steps, selects: values }) => {
        const selects = new Map(
          [...values].flatMap(([path, value]) => {
            const field = path.includes('.') && canonical(path) !== canonical(RECORD_TYPE) ? null : spelled(path);
            return field === null ? [] : [[field, value] as const];
          }),
        );
        const own = `${component}>${steps.map((one) => foldName(one.name)).join('>')}`;
        return {
          key: keyFor(selects.size === 0 ? null : keyOfSelects(selects), own),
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

  function* fromRecordTypes(): Generator<Variants> {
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
    if (left.length < 2) return;
    yield {
      variants: left.map(({ name, place }) => {
        const selects = new Map([[RECORD_TYPE, name]]);
        const from = `record types of ${objects.nameOf(mainRecord)}`;
        return { key: keyOfSelects(selects), selects, path: [], from, places: [place] };
      }),
      rowsOf: [],
    };
  }

  // What the manifest names comes first, whatever it says: rule 7 of the plan.
  const named = fromRows(false) ?? rowsReadByApex(process, facts, tellsApart, false);
  if (named !== null) return named;

  const steps = fromApprovals();
  // The first decision counts, but where it names no kind and a later one does.
  const decision = first([fromDecisions], (one) => isTelling(one) && nameKinds(one)) ?? first([fromDecisions]);
  // The steps and a decision both ask what a record holds, so what names more of it says more. Only the steps say who
  // works on it.
  const isDecisionFirst = decision !== null && (steps === null || toldApart(decision) > toldApart(steps));
  const byRecord = (isDecisionFirst ? [decision, steps] : [steps, decision]).flatMap((one) => one ?? []);
  const sources = [
    fromRowsOfMetadata,
    () => byRecord,
    fromPreparations,
    fromSingleWays,
    fromChoices,
    fromConditions,
    fromRecordTypes,
  ];
  return (
    // A tick, such as "Urgent?", tells two ways apart and says little. Where another source names a kind or who works on
    // it, that one counts.
    first(sources, (one) => isTelling(one) && (nameKinds(one) || one.variants.some(({ path }) => path.length > 0))) ??
    first(sources, isTelling) ??
    first([() => byRecord, fromChoices, fromSingleWays, fromConditions, fromRecordTypes, fromOthers]) ?? {
      variants: [],
      rowsOf: [],
    }
  );
}

/** What gives variants: the ways of one decision after another, or one group of ways alone. */
type Source = () => Iterable<Variants>;
/** The first that some sources give, one source after the other, of those that hold a test. */
function first(sources: readonly Source[], holds: (one: Variants) => boolean = () => true): Variants | null {
  for (const source of sources) for (const one of source()) if (holds(one)) return one;
  return null;
}

/** Who answers a step of an approval process: the queues, the roles and the fields it names, or else its own label. */
function peopleOfStep({ approvers, label, name }: ApprovalFacts['steps'][number]): string[] {
  const names = approvers.flatMap((who) => who.name ?? []);
  return names.length > 0 ? names : [label ?? name];
}

/** The tests that all have to hold where a condition does. */
const testsIn = (condition: Condition): Extract<Condition, { is: 'test' }>[] =>
  condition.is === 'test' ? [condition] : condition.is === 'all' ? condition.of.flatMap(testsIn) : [];

/** The fields of screens that a condition asks for. */
function askedIn(condition: Condition): string[] {
  const names: string[] = [];
  withSides(condition, (value) => {
    if (value.asked !== undefined) names.push(value.asked);
    return value;
  });
  return names;
}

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
