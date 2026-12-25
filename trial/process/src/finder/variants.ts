/**
 * The ways a process can go for different records: rule 7 of the section "The finder from flows". They come from one
 * source, the first of these that says something: the rows of a configuration object that the chain looks up, the first
 * decision on a field of the main record, or its record types.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { all, decide, limitsOf, testedPaths, type Condition, type Known } from '../facts/conditions.ts';
import type { ExportRow } from '../facts/exports.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import type { LookupTest } from '../facts/flows.ts';
import { canonical } from '../facts/links.ts';
import { fieldOf, type Place } from '../facts/model.ts';
import type { Value } from '../facts/values.ts';
import type { Act, Piece } from './acts.ts';
import type { Process } from './entries.ts';

interface FoundVariant {
  readonly key: string;
  /** The values that select it, by the names of their fields. An empty text is a row that holds for every value. */
  readonly selects: ReadonlyMap<string, string>;
  /** Who works on it, in order. */
  readonly path: readonly string[];
  readonly from: string;
  readonly places: readonly Place[];
}

export interface Variants {
  readonly variants: readonly FoundVariant[];
  /** The configuration objects whose rows give them. */
  readonly rowsOf: readonly ComponentKey[];
}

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
/** The name of a field in what selects a variant. */
const nameOfPath = (path: string): string => (canonical(path) === canonical(RECORD_TYPE) ? RECORD_TYPE : path);

/** A condition on the rows of a lookup as one on a record. What it compares them with is written out, or not known. */
function ofRow(condition: Condition): Condition {
  const side = (value: Value): Value =>
    value.is !== 'field'
      ? value
      : value.of === 'row' && value.rows === undefined
        ? { is: 'field', of: 'record', path: value.path }
        : { is: 'not-known', text: value.path };
  switch (condition.is) {
    case 'all':
    case 'any':
      return { ...condition, of: condition.of.map(ofRow) };
    case 'not':
    case 'came':
      return { ...condition, of: ofRow(condition.of) };
    case 'test':
      return { ...condition, left: side(condition.left), right: side(condition.right) };
    default:
      return condition;
  }
}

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
  const { exports, objects, people, stateFields } = facts;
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
    return state !== undefined && (state.paths.length > 0 || state.written.length > 0);
  };

  const lookupIn = ({ acts, lookups }: Piece, rows: string): Act | null =>
    acts.find((one) => one.rows !== null && one.rows === (lookups.get(rows) ?? rows)) ?? null;

  /** Where a value of an act comes from. `null` where nothing says it. */
  const sourceOf = (value: Value, { act, piece }: Held): Source | null => {
    if (value.asked !== undefined) {
      const asked = foldName(value.asked);
      const fields = piece.acts
        .filter(({ component }) => component === act.component)
        .flatMap(({ step }) => (step?.asks ?? []).filter(({ name }) => foldName(name) === asked))
        .flatMap(({ fills }) => fills);
      const main = fields.find((field) => objects.field(field).object === mainRecord);
      if (main !== undefined) return { is: 'main', path: objects.field(main).name };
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
    for (const test of act.tests) {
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
  const aboutMain = (condition: Condition, by: Held): Condition => {
    const side = (value: Value): Value => {
      const source = sourceOf(value, by);
      if (source?.is === 'main') return { is: 'field', of: 'record', path: source.path };
      // What is of another record has to say nothing of the main one.
      return value.is === 'field' ? { is: 'not-known', text: value.path } : value;
    };
    switch (condition.is) {
      case 'all':
      case 'any':
        return { ...condition, of: condition.of.map((one) => aboutMain(one, by)) };
      case 'not':
      case 'came':
        return { ...condition, of: aboutMain(condition.of, by) };
      case 'test':
        return { ...condition, left: side(condition.left), right: side(condition.right) };
      default:
        return condition;
    }
  };
  /** The values that fields of the main record have where a condition holds, but for its state. */
  const valuesIn = (condition: Condition): Map<string, readonly string[]> =>
    new Map(
      [...limitsOf(condition)].flatMap(([name, values]) => {
        const path = name.slice(name.indexOf(':') + 1);
        const texts = values.flatMap((one) => one ?? []);
        if (!name.startsWith('record:') || path.includes('.') !== (canonical(path) === canonical(RECORD_TYPE)))
          return [];
        if (texts.length === 0 || texts.length < values.length || isState(path)) return [];
        return writesOf(path).some(({ moves }) => moves) ? [] : [[path, texts] as const];
      }),
    );

  /** Whether a field of the main record can tell records apart: it is no state of theirs, and the chain does not move it. */
  const tellsApart = (path: string): boolean =>
    path.includes('.') === (canonical(path) === canonical(RECORD_TYPE)) &&
    !isState(path) &&
    !writesOf(path).some(({ moves }) => moves);
  /** The rules of a decision that can be taken, each with what it asks of the main record. */
  const rulesOf = (by: Held) =>
    by.act.rules.flatMap((rule) => {
      const holds = aboutMain(rule.condition, by);
      // A branch that asks for something else than the way to it leaves open is never taken.
      const isTaken = [...limitsOf(all([aboutMain(by.act.when, by), holds])).values()].every((one) => one.length > 0);
      return isTaken ? [{ ...rule, by, values: valuesIn(holds), tested: testedPaths(holds).filter(tellsApart) }] : [];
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

  const fromDecision = (): Variants | null => {
    for (const by of held) {
      const { act } = by;
      if (act.kind !== 'decision' || act.step === null) continue;
      let rules = rulesOf(by);
      // The first decision on a field of the main record counts, whatever its operators are.
      const fields = new Set(rules.flatMap(({ tested }) => tested));
      if (fields.size === 0) continue;
      // "If, else if": a decision on the default way that asks for the same field goes on with the same question, as
      // each criterion of a process of Process Builder does.
      let last = by;
      let otherwise = otherwiseOf(by);
      const passed = new Set([act]);
      while (otherwise !== null) {
        const next = decisionAt(last, otherwise);
        if (next === null || passed.has(next.act)) break;
        const more = rulesOf(next);
        if (!more.some(({ tested }) => tested.some((path) => fields.has(path)))) break;
        passed.add(next.act);
        rules = [...rules, ...more];
        last = next;
        otherwise = otherwiseOf(next);
      }
      const leads = new Set([...rules.map(({ to }) => to), otherwise].filter((one) => one !== null));
      if (leads.size < 2) continue;
      const selectsOf = (values: ReadonlyMap<string, readonly string[]>): Map<string, string> =>
        new Map(
          [...values].flatMap(([path, [only, more]]) =>
            only === undefined || more !== undefined ? [] : [[spelled(path), only] as const],
          ),
        );
      const branches = [
        ...rules.map(({ name, values, by: of }) => ({ name: name ?? '', of, selects: selectsOf(values) })),
        { name: 'otherwise', of: last, selects: selectsOf(whatIsLeft(rules)) },
      ];
      const taken = new Set<string>();
      return {
        variants: branches.map(({ name, of, selects }) => {
          // A branch that no one value selects, as one by a threshold, is known by its decision and its rule.
          const own = `${of.act.key}>${foldName(name)}`;
          const key = selects.size === 0 || taken.has(keyOfSelects(selects)) ? own : keyOfSelects(selects);
          taken.add(key);
          return { key, selects, path: [], from: `branches of ${act.step?.name ?? ''}`, places: [of.act.place] };
        }),
        rowsOf: [],
      };
    }
    return null;
  };
  /** The name of a field as the project writes it. A condition gives it folded. */
  const spelled = (path: string): string => {
    const field = path.includes('.') ? null : fieldOf(mainRecord, path);
    return field === null ? nameOfPath(path) : objects.field(field).name;
  };
  /** The one value of a picklist or a record type that no rule names, where every rule names some of one field. */
  const whatIsLeft = (
    rules: readonly { readonly condition: Condition; readonly values: ReadonlyMap<string, readonly string[]> }[],
  ): ReadonlyMap<string, readonly string[]> => {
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

  return fromRows() ?? fromDecision() ?? fromRecordTypes();
}

const keyOfSelects = (selects: ReadonlyMap<string, string>): string =>
  [...selects].map(([field, value]) => `${foldName(field)}=${foldName(value)}`).join(';');

/** Whether two cells hold the same id. One export can hold the 15 characters that another one holds with 3 more. */
function isSameId(one: string | null | undefined, other: string): boolean {
  if (one == null) return false;
  const [short, long] = one.length < other.length ? [one, other] : [other, one];
  return one === other || (/^[a-z0-9]{15}$/i.test(short) && /^[a-z0-9]{18}$/i.test(long) && long.startsWith(short));
}

/** Whether a condition is one test, or several of which one has to hold. */
const isPlain = (condition: Condition): boolean =>
  condition.is === 'test' || (condition.is === 'any' && condition.of.every(isPlain));

/** Which of two cells comes first: as numbers where both are, and as texts otherwise. */
function compared(one: string, other: string): number {
  const difference = one.trim() === '' || other.trim() === '' ? NaN : Number(one) - Number(other);
  if (!Number.isNaN(difference)) return difference;
  return one < other ? -1 : one > other ? 1 : 0;
}
