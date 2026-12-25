/**
 * One form for the conditions of flows, workflow rules and approval processes, and what can be said of one.
 *
 * A condition is decided against what is known of a record. The answer is yes, no, or open, and an open answer names
 * the parts that could not be decided. Nothing is guessed: a part the trial cannot read, a value it does not know and
 * two texts that differ in the case of their letters alone leave the answer open.
 */
import { foldName } from './folded.ts';
import { EMPTY, literal, wordsOf, type Value } from './values.ts';

/** What a test compares by. `starts`, `ends`, `contains` and `includes` are tests of a text. */
export type Operator =
  | 'equals'
  | 'differs'
  | 'greater'
  | 'less'
  | 'greater-or-equal'
  | 'less-or-equal'
  | 'starts'
  | 'ends'
  | 'contains'
  /** One of the values of a picklist with several. */
  | 'includes';

export type Condition =
  | { readonly is: 'all' | 'any'; readonly of: readonly Condition[] }
  | { readonly is: 'not'; readonly of: Condition }
  | {
      readonly is: 'test';
      readonly left: Value;
      readonly operator: Operator;
      readonly right: Value;
      /** The test as the file writes it. */
      readonly written: string;
    }
  /**
   * The field at `path` is not what it was before. `onCreate` is the answer for a record that is new: `ISCHANGED` of a
   * formula is false then, as Salesforce documents it, and of the operator of a flow it is not known here.
   */
  | { readonly is: 'changed'; readonly path: string; readonly onCreate: false | null; readonly written: string }
  /** The record is new. */
  | { readonly is: 'new'; readonly written: string }
  /** The condition holds, and it did not before the change, or the record is new. */
  | { readonly is: 'came'; readonly of: Condition }
  /** Something the trial cannot decide. */
  | { readonly is: 'open'; readonly written: string };

/** The condition of what always runs, and of what never does. */
export const ALWAYS: Condition = { is: 'all', of: [] };
export const NEVER: Condition = { is: 'any', of: [] };

export const all = (of: readonly Condition[]): Condition => {
  const parts = of.flatMap((one) => (one.is === 'all' ? one.of : [one]));
  return parts.length === 1 && parts[0] !== undefined ? parts[0] : { is: 'all', of: parts };
};
export const any = (of: readonly Condition[]): Condition => {
  const parts = of.flatMap((one) => (one.is === 'any' ? one.of : [one]));
  return parts.length === 1 && parts[0] !== undefined ? parts[0] : { is: 'any', of: parts };
};
export const not = (of: Condition): Condition => (of.is === 'not' ? of.of : { is: 'not', of });
export const came = (of: Condition): Condition => ({ is: 'came', of });
export const open = (written: string): Condition => ({ is: 'open', written });

export const test = (left: Value, operator: Operator, right: Value, written: string): Condition => ({
  is: 'test',
  left,
  operator,
  right,
  written,
});

/** A condition as a person reads it. Its single tests are written as the file writes them. */
export function conditionText(condition: Condition): string {
  switch (condition.is) {
    case 'all':
    case 'any': {
      if (condition.of.length === 0) return condition.is === 'all' ? 'always' : 'never';
      const word = condition.is === 'all' ? ' AND ' : ' OR ';
      return condition.of
        .map((one) =>
          (one.is === 'all' || one.is === 'any') && one.of.length > 1 ? `(${conditionText(one)})` : conditionText(one),
        )
        .join(word);
    }
    case 'not':
      return `NOT (${conditionText(condition.of)})`;
    case 'came':
      return `NEWLY (${conditionText(condition.of)})`;
    default:
      return condition.written;
  }
}

/**
 * The logic between numbered conditions, as a flow, a workflow rule and an approval process write it: `and`, `or`, or
 * numbers with `AND`, `OR`, `NOT` and brackets, such as `1 AND (2 OR 3)`. `null` where the logic cannot be read. Where
 * the file gives none, all of them have to hold.
 */
export function withLogic(logic: string | null, conditions: readonly Condition[]): Condition | null {
  const words = (logic ?? 'and').toLowerCase().trim();
  if (words === 'and' || words === '') return all(conditions);
  if (words === 'or') return any(conditions);
  if (words === 'no_conditions') return conditions.length === 0 ? ALWAYS : null;
  const tokens = words.match(/\d+|[a-z_]+|\S/g) ?? [];
  let next = 0;
  /** Reads one side after another. `AND` binds before `OR`, though Salesforce asks for brackets where both stand. */
  const series = (word: 'and' | 'or', side: () => Condition | null, join: typeof all): Condition | null => {
    const sides: Condition[] = [];
    do {
      const one = side();
      if (one === null) return null;
      sides.push(one);
    } while (tokens[next] === word && ++next > 0);
    return join(sides);
  };
  const either = (): Condition | null => series('or', both, any);
  const both = (): Condition | null => series('and', single, all);
  const single = (): Condition | null => {
    const token = tokens[next++];
    if (token === undefined) return null;
    if (token === 'not') {
      const one = single();
      return one === null ? null : not(one);
    }
    if (token === '(') {
      const inner = either();
      return tokens[next++] === ')' ? inner : null;
    }
    return /^\d+$/.test(token) ? (conditions[Number(token) - 1] ?? null) : null;
  };
  const read = either();
  return next === tokens.length ? read : null;
}

/** What is known of the values a field can have. `null` in the list stands for no value. */
export type Known = readonly (string | null)[];

/** What is known of a record when a condition is asked of it. */
export interface RecordState {
  /** Whether the record is new. `null`: not known. */
  readonly created: boolean | null;
  /** The values the field at a path can have. `null` where nothing is known of it. */
  readonly now: (path: string) => Known | null;
  /** The values it can have had before the change. */
  readonly before: (path: string) => Known | null;
  /** Whether the field is another than before. `null`: not known. */
  readonly changed: (path: string) => boolean | null;
  /** Whether two texts are the same value of the field at a path. `null`: not known. */
  readonly same: (path: string, one: string, other: string) => boolean | null;
  /** Whether the field at a path holds a percentage, which a formula sees as a fraction. */
  readonly isPercent?: (path: string) => boolean;
  /** The one value that a field is known not to have, where nothing else is known of it. */
  readonly isNot?: (path: string) => string | null | undefined;
}

export interface Decision {
  readonly holds: boolean | null;
  /** The parts that could not be decided, as the file writes them. Empty where the answer is yes or no. */
  readonly open: readonly string[];
}

const NUMBER = /^[-+]?\d+(\.\d+)?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[-+]\d{2}:?\d{2})$/;

/**
 * The day or the moment that a text of the ISO form names. `null` for any other text, such as `1/31/2027` or `TODAY`,
 * which a criterion can hold in the place of a date.
 */
export function momentOf(text: string): { readonly form: 'day' | 'time'; readonly at: number } | null {
  const form = DAY.test(text) ? 'day' : TIME.test(text) ? 'time' : null;
  const at = form === null ? NaN : Date.parse(text.replace(/([-+]\d{2})(\d{2})$/, form === 'time' ? '$1:$2' : '$&'));
  return form === null || Number.isNaN(at) ? null : { form, at };
}

/** Whether two values stand in an order. `null` where they are neither two numbers nor two dates of the same form. */
function inOrder(operator: Operator, one: string | null, other: string | null): boolean | null {
  if (one === null || other === null) return null;
  const [first, second] = [momentOf(one), momentOf(other)];
  let difference: number;
  if (NUMBER.test(one) && NUMBER.test(other)) difference = Number(one) - Number(other);
  else if (first !== null && first.form === second?.form) difference = first.at - second.at;
  else return null;
  if (operator === 'greater') return difference > 0;
  if (operator === 'less') return difference < 0;
  return operator === 'greater-or-equal' ? difference >= 0 : difference <= 0;
}

/** Whether a test of a text holds. One that holds only without regard to the case of the letters is not decided. */
function ofText(
  one: string | null,
  holds: (text: string) => boolean,
  folded: (text: string) => boolean,
): boolean | null {
  if (one === null) return false;
  return holds(one) ? true : folded(foldName(one)) ? null : false;
}

function compared(
  operator: Operator,
  one: string | null,
  other: string | null,
  same: (one: string, other: string) => boolean | null,
): boolean | null {
  switch (operator) {
    case 'equals':
    case 'differs': {
      const equal = one === null || other === null ? one === other : same(one, other);
      return equal === null ? null : equal === (operator === 'equals');
    }
    case 'starts':
    case 'ends':
    case 'contains': {
      if (other === null) return null;
      const by = { starts: 'startsWith', ends: 'endsWith', contains: 'includes' } as const;
      const method = by[operator];
      return ofText(
        one,
        (text) => text[method](other),
        (text) => text[method](foldName(other)),
      );
    }
    case 'includes': {
      if (other === null) return null;
      const answers = (one ?? '').split(';').map((value) => same(value.trim(), other));
      return answers.includes(true) ? true : answers.includes(null) ? null : false;
    }
    default:
      return inOrder(operator, one, other);
  }
}

/** The values one side of a test can have. `null` where nothing is known. */
function valuesOf(value: Value, state: RecordState): Known | null {
  if (value.is === 'literal') return [value.text];
  if (value.is === 'empty') return [null];
  if (value.is === 'not-known' || value.of === 'row') return null;
  const isNow = value.of === 'record' || (value.elseNow === true && state.created === true);
  return isNow ? state.now(value.path) : state.before(value.path);
}

/** The record before a change, as far as what is known of it after the change says so. */
const beforeChange = (state: RecordState): RecordState => ({
  ...state,
  created: false,
  now: (path) => state.before(path) ?? (state.changed(path) === false ? state.now(path) : null),
  before: () => null,
  changed: () => null,
  // A field that changes held something else than it does now.
  isNot: (path) => {
    const [now, more] = state.before(path) === null && state.changed(path) === true ? (state.now(path) ?? []) : [];
    return more === undefined ? now : undefined;
  },
});

/** Decides a test of which both sides are known, or of which it is known what one side is not. */
function decideTest({ left, operator, right }: Extract<Condition, { is: 'test' }>, state: RecordState): boolean | null {
  const asksEqual = operator === 'equals' ? true : operator === 'differs' ? false : null;
  const ofChange = comparesWithBefore(left, right);
  const isSelf = [left, right].some((side) => side.is === 'field' && side.of === 'before' && side.elseNow === true);
  // A new record that is compared with itself.
  if (ofChange && isSelf && state.created === true && asksEqual !== null) return asksEqual;
  const isPercent = (side: Value): boolean =>
    side.is === 'field' && side.of !== 'row' && side.inFormula === true && state.isPercent?.(side.path) === true;
  if ((isPercent(left) && right.is !== 'empty') || (isPercent(right) && left.is !== 'empty')) return null;

  const [ones, others] = [valuesOf(left, state), valuesOf(right, state)];
  const path = left.is === 'field' ? left.path : right.is === 'field' ? right.path : '';
  const same = (one: string, other: string): boolean | null => state.same(path, one, other);
  if (ones !== null && others !== null) {
    // Whether a flow takes a field without a value for the empty text is not known here.
    const asText = [left, right].some((side) => side.is === 'empty' && side.asText === true) && asksEqual !== null;
    return agreed(
      ones.flatMap((one) =>
        others.map((other) => (asText && one === null && other === null ? null : compared(operator, one, other, same))),
      ),
    );
  }
  if (asksEqual === null) return null;
  // A field that is compared with what it was before asks whether it has changed.
  const changed = ofChange ? state.changed(left.path) : null;
  if (changed !== null) return changed !== asksEqual;
  const [asked, wanted] = ones === null ? [left, others] : [right, ones];
  if (asked.is !== 'field' || asked.of !== 'record' || wanted === null) return null;
  const not = state.isNot?.(asked.path);
  const isExcluded = (one: string | null): boolean =>
    not !== undefined && (one === null || not === null ? one === not : same(one, not) === true);
  return wanted.every(isExcluded) ? !asksEqual : null;
}

/** The answer that several cases give together: theirs where they agree, and none otherwise. */
function agreed(answers: readonly (boolean | null)[]): boolean | null {
  const [first = null] = answers;
  return answers.every((one) => one === first) ? first : null;
}

/** Whether a condition holds for a record of which some things are known. */
export function decide(condition: Condition, state: RecordState): Decision {
  const answer = (holds: boolean | null, written: string): Decision => ({
    holds,
    open: holds === null ? [written] : [],
  });
  switch (condition.is) {
    case 'all':
    case 'any': {
      const settles = condition.is === 'any';
      const parts = condition.of.map((one) => decide(one, state));
      if (parts.some(({ holds }) => holds === settles)) return { holds: settles, open: [] };
      const left = parts.flatMap((one) => one.open);
      return parts.some(({ holds }) => holds === null)
        ? { holds: null, open: [...new Set(left)] }
        : { holds: !settles, open: [] };
    }
    case 'not': {
      const { holds, open: left } = decide(condition.of, state);
      return { holds: holds === null ? null : !holds, open: left };
    }
    case 'test':
      return answer(decideTest(condition, state), condition.written);
    case 'changed':
      if (state.created === true) return answer(condition.onCreate, condition.written);
      return answer(state.created === null ? null : state.changed(condition.path), condition.written);
    case 'new':
      return answer(state.created, condition.written);
    case 'came': {
      const now = decide(condition.of, state);
      if (now.holds === false || state.created === true) return now;
      const written = conditionText(condition);
      if (state.created === null) return answer(null, written);
      const { holds: did } = decide(condition.of, beforeChange(state));
      if (did === true) return answer(false, written);
      if (did === false) return now;
      const changes = testedPaths(condition.of).map((path) => state.changed(path));
      // Nothing it tests changes, so it held before or does not hold now.
      if (restsOnRecord(condition.of) && changes.every((one) => one === false)) return answer(false, written);
      return now.holds === null && changes.includes(true) ? now : answer(null, written);
    }
    case 'open':
      return answer(null, condition.written);
  }
}

function comparesWithBefore(left: Value, right: Value): left is Extract<Value, { is: 'field' }> {
  return (
    left.is === 'field' &&
    right.is === 'field' &&
    foldName(left.path) === foldName(right.path) &&
    left.of !== right.of &&
    left.of !== 'row' &&
    right.of !== 'row'
  );
}

/** The fields a condition says something of, by whose they are, with the path folded: `record:waiver_stage__c`. */
type FieldName = `${'record' | 'before' | 'row'}:${string}`;
const fieldName = (field: Extract<Value, { is: 'field' }>): FieldName =>
  `${field.of}:${field.of === 'row' && field.rows !== undefined ? `${field.rows}>` : ''}${foldName(field.path)}`;

/**
 * The values that fields can have where a condition holds: `Waiver_Stage__c` of `Stage = A AND Kind = B` is `A`, and of
 * `Stage = A OR Stage = B` it is one of the two. A field of which the condition does not say it is left out.
 */
export function limitsOf(condition: Condition, holds = true): ReadonlyMap<FieldName, Known> {
  if (!holds) return limitsWhere(condition, holds);
  let limits = limitsKnown.get(condition);
  if (limits === undefined) limitsKnown.set(condition, (limits = limitsWhere(condition, holds)));
  return limits;
}
/** What each condition says of fields, worked out once. */
const limitsKnown = new WeakMap<Condition, ReadonlyMap<FieldName, Known>>();
function limitsWhere(condition: Condition, holds: boolean): ReadonlyMap<FieldName, Known> {
  const limits = new Map<FieldName, Known>();
  if (condition.is === 'not') return limitsOf(condition.of, !holds);
  // One that did not come to hold can have held before, so its opposite says nothing.
  if (condition.is === 'came') return holds ? limitsOf(condition.of) : limits;
  if (condition.is === 'test') {
    const { left, operator, right } = condition;
    if (operator !== (holds ? 'equals' : 'differs')) return limits;
    const [field, value] = left.is === 'field' ? [left, right] : [right, left];
    if (field.is !== 'field' || (value.is !== 'literal' && value.is !== 'empty')) return limits;
    // The number of a formula can be the fraction that a percent field is seen as, and nothing here knows the field.
    if (field.inFormula === true && value.is === 'literal' && value.inFormula === true) return limits;
    return limits.set(fieldName(field), [value.is === 'empty' ? null : value.text]);
  }
  if (condition.is !== 'all' && condition.is !== 'any') return limits;
  const parts = condition.of.map((one) => limitsOf(one, holds));
  if ((condition.is === 'all') === holds) {
    // Every part holds, so each says what it says, and two that speak of one field leave what both allow.
    for (const [name, values] of parts.flatMap((one) => [...one])) {
      const before = limits.get(name);
      limits.set(name, before === undefined ? values : before.filter((one) => values.includes(one)));
    }
    return limits;
  }
  // One part holds, and it is not known which.
  const [first, ...others] = parts;
  for (const [name, values] of first ?? []) {
    const more = others.map((one) => one.get(name));
    if (more.every((one) => one !== undefined)) limits.set(name, [...new Set([values, ...more].flat())]);
  }
  return limits;
}

/**
 * The fields that a condition tests, folded, each once: those of the record itself, or those of the rows that the step
 * with the folded name `rows` found.
 */
export function testedPaths(condition: Condition, rows?: string): readonly string[] {
  if (rows !== undefined) return pathsIn(condition, rows);
  let paths = testedOf.get(condition);
  if (paths === undefined) testedOf.set(condition, (paths = pathsIn(condition)));
  return paths;
}
/** The fields of the record that each condition tests. A walk asks for those of the same conditions again and again. */
const testedOf = new WeakMap<Condition, readonly string[]>();
function pathsIn(condition: Condition, rows?: string): readonly string[] {
  const paths = (one: Condition): string[] => {
    if (one.is === 'all' || one.is === 'any') return one.of.flatMap(paths);
    if (one.is === 'not' || one.is === 'came') return paths(one.of);
    if (one.is === 'changed') return rows === undefined ? [one.path] : [];
    if (one.is !== 'test') return [];
    return [one.left, one.right].flatMap((side) => {
      if (side.is !== 'field') return [];
      return (side.of === 'row' ? rows !== undefined && side.rows === rows : rows === undefined) ? [side.path] : [];
    });
  };
  return [...new Set(paths(condition).map(foldName))];
}

/** Whether a condition rests on nothing but fields of the record itself, so that no other change can make it hold. */
function restsOnRecord(condition: Condition): boolean {
  if (condition.is === 'all' || condition.is === 'any') return condition.of.every(restsOnRecord);
  if (condition.is === 'not' || condition.is === 'came') return restsOnRecord(condition.of);
  if (condition.is === 'open') return false;
  if (condition.is !== 'test') return true;
  return [condition.left, condition.right].every(
    (side) => side.is === 'literal' || side.is === 'empty' || (side.is === 'field' && !side.path.includes('.')),
  );
}

/** The operators of flows, and those of the criteria of workflow rules and approval processes. */
const FLOW_OPERATORS: Readonly<Record<string, Operator>> = {
  EqualTo: 'equals',
  NotEqualTo: 'differs',
  GreaterThan: 'greater',
  LessThan: 'less',
  GreaterThanOrEqualTo: 'greater-or-equal',
  LessThanOrEqualTo: 'less-or-equal',
  StartsWith: 'starts',
  EndsWith: 'ends',
  Contains: 'contains',
};
/** Operators that ask whether there is a value. Their right side says whether the answer has to be yes. */
const NO_VALUE: Readonly<Record<string, boolean>> = {
  IsNull: true,
  IsBlank: true,
  IsEmpty: true,
  HasNoValue: true,
  HasValue: false,
};

/** Operators that ask what a user did, or how a step went. They are read, and nothing in the files can answer them. */
const LEFT_OPEN: ReadonlySet<string> = new Set(['HasError', 'WasSelected', 'WasSet', 'WasVisited']);

/**
 * A condition of a flow, from its two sides, its operator and the words of the file. `null` for an operator that is not known here: the
 * condition is then open, and the caller counts it.
 */
export function flowTest(left: Value, operator: string | null, right: Value, written: string): Condition | null {
  const known = operator === null ? undefined : FLOW_OPERATORS[operator];
  if (known !== undefined) return test(left, known, right, written);
  const empty = operator === null ? undefined : NO_VALUE[operator];
  if (empty !== undefined) {
    const wanted = right.is === 'literal' ? right.text.toLowerCase() : 'true';
    if (wanted !== 'true' && wanted !== 'false') return open(written);
    return test(left, (wanted === 'true') === empty ? 'equals' : 'differs', EMPTY, written);
  }
  if (operator !== null && LEFT_OPEN.has(operator)) return open(written);
  if (operator === 'IsChanged') {
    const wanted = right.is === 'literal' ? right.text.toLowerCase() : null;
    if (left.is !== 'field' || left.of !== 'record' || (wanted !== 'true' && wanted !== 'false')) return open(written);
    const words = `${wordsOf(left)} IsChanged true`;
    const changed: Condition = { is: 'changed', path: left.path, onCreate: null, written: words };
    return wanted === 'true' ? changed : not(changed);
  }
  return null;
}

/** The operations of the criteria of workflow rules and approval processes, each with whether it asks for the opposite. */
const CRITERIA: Readonly<Record<string, readonly [operator: Operator, opposite: boolean]>> = {
  equals: ['equals', false],
  notEqual: ['equals', true],
  lessThan: ['less', false],
  greaterThan: ['greater', false],
  lessOrEqual: ['less-or-equal', false],
  greaterOrEqual: ['greater-or-equal', false],
  contains: ['contains', false],
  notContain: ['contains', true],
  startsWith: ['starts', false],
  includes: ['includes', false],
  excludes: ['includes', true],
};

/** The values of a criterion: `Open,Closed` is one or the other, and quotes keep a comma inside a value. */
const listed = (value: string): string[] =>
  [...value.matchAll(/\s*(?:"((?:[^"]|"")*)"|([^,]*))\s*(?:,|$)/g)]
    .map(([, quoted, plain]) => quoted?.replaceAll('""', '"') ?? plain?.trim() ?? '')
    .filter((one) => one !== '');

/**
 * One criterion of a workflow rule or an approval process. `null` for an operation that is not known here, or that asks
 * for something else than a value.
 */
export function criterion(
  left: Value,
  operation: string | null,
  value: string | null,
  field: Value | null,
): Condition | null {
  const known = operation === null ? undefined : CRITERIA[operation];
  if (known === undefined) return null;
  const [operator, opposite] = known;
  const rights: Value[] = field !== null ? [field] : listed(value ?? '').map(literal);
  if (rights.length === 0) rights.push(EMPTY);
  const tests = (by: Operator, word: string): Condition[] =>
    rights.map((right) => test(left, by, right, `${wordsOf(left)} ${word} ${wordsOf(right)}`));
  if (!opposite) return any(tests(operator, operation ?? ''));
  // The opposite of "is one of" is "is none of".
  return operator === 'equals' ? all(tests('differs', operation ?? '')) : not(any(tests(operator, operator)));
}
