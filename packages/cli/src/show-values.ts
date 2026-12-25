/**
 * The values of an answer of `orglens show` as text (decision record 0243).
 *
 * Metadata writes a condition, an assignment and a value as an object of several elements. Here each is a phrase as a
 * person writes it: `Status__c = "Sent"`. What a phrase does not say follows it in brackets, so that nothing is lost.
 */
import type { JsonValue } from '@sf-orglens/engine';

export type JsonObject = Readonly<Record<string, JsonValue>>;

export const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The entries of a list, or none. */
export const listOf = (value: JsonValue | undefined): readonly JsonValue[] =>
  Array.isArray(value) ? (value as readonly JsonValue[]) : [];
/** The entries of a list that are objects. */
export const objectsOf = (value: JsonValue | undefined): readonly JsonObject[] => listOf(value).filter(isObject);

/** How the operators of flows and of criteria are written. Any other is written as its words. */
const OPERATORS: Readonly<Record<string, string>> = {
  Add: '+=',
  Assign: '=',
  EqualTo: '=',
  GreaterThan: '>',
  GreaterThanOrEqualTo: '>=',
  LessThan: '<',
  LessThanOrEqualTo: '<=',
  NotEqualTo: '!=',
  Subtract: '-=',
  equals: '=',
  greaterOrEqual: '>=',
  greaterThan: '>',
  lessOrEqual: '<=',
  lessThan: '<',
  notEqual: '!=',
};
/** An operator that asks for a state, whose right side says whether it holds: `IsNull`, `WasSet`, and not `IsAfter`. */
const OF_STATE = /^(?:Is|Was|Has)(?!(?:On|Before|After)$)[A-Z]/;
/** What a comparison or an assignment says to which the file gives no value. */
const NO_VALUE = '(no value)';

/** The elements that name what a phrase is about, those that compare or set it, and those with what it is set to. */
const LEFT = ['leftValueReference', 'assignToReference', 'assignToFieldReference', 'field', 'objectFieldName', 'name'];
const OPERATOR = ['operator', 'operation'];
const RIGHT = ['rightValue', 'value', 'valueField'];

/** The elements that hold a value by its type. */
const TYPED = new Set([
  'apexValue',
  'booleanValue',
  'dateTimeValue',
  'dateValue',
  'elementReference',
  'numberValue',
  'sobjectValue',
  'stringValue',
  'timeValue',
]);

/** A value that says its type, as a person writes it: `"Draft"` for a text, `varRate.Id` for a name. */
function typedValue(value: JsonObject): string | null {
  const [entry, second] = Object.entries(value);
  if (entry === undefined || second !== undefined) return null;
  const [name, of] = entry;
  if (!TYPED.has(name) || (typeof of === 'object' && of !== null)) return null;
  return name === 'stringValue' && of !== null ? `"${String(of)}"` : String(of);
}

/** The words of an operator: `starts with` of `StartsWith`. */
const words = (operator: string): string => operator.replace(/(?<=[a-z])(?=[A-Z])/g, ' ').toLowerCase();
/** The words of a state that does not hold: `is not null`, `has no error`, and `has value` of `has no value`. */
function denied(state: string): string {
  if (/^(?:is not|has no) /.test(state)) return state.replace(/ (?:not|no) /, ' ');
  return state.replace(' ', state.startsWith('has ') ? ' no ' : ' not ');
}

/** The object without the names of a phrase, as text in brackets. */
function beside(value: JsonObject, said: readonly (string | undefined)[]): string {
  const rest = shownValue(Object.fromEntries(Object.entries(value).filter(([name]) => !said.includes(name))));
  return rest === '' ? '' : ` (${rest})`;
}

/** An object that compares or sets something, as a phrase. `null` for any other object. */
function phraseOf(value: JsonObject): string | null {
  const named = (names: readonly string[]): string | undefined =>
    names.find((name) => value[name] !== undefined && value[name] !== null);
  const left = named(LEFT);
  if (left === undefined || typeof value[left] !== 'string') return null;
  const about = value[left];
  const into = value['assignToReference'];
  const from = named(['field', 'name']);
  // What an element of a flow gives back, and the variable that takes it.
  if (typeof into === 'string' && from !== undefined && left !== from) {
    return `${shownValue(value[from])} into ${into}${beside(value, [from, left])}`;
  }
  const operator = named(OPERATOR);
  // The value of a criterion of a rule says no type. It is a text, and `valueField` is the name of another field.
  const right = RIGHT.find((name) => value[name] !== undefined);
  if (operator === undefined && right === undefined) return null;
  const by = operator === undefined ? 'Assign' : shownValue(value[operator]);
  const to = right === undefined ? undefined : value[right];
  const rest = beside(value, [left, operator, right]);
  const written = right === 'value' && typeof to === 'string' ? `"${to}"` : shownValue(to);
  if (OF_STATE.test(by)) {
    const state = stateOf(to);
    if (state !== null) return `${about} ${state ? words(by) : denied(words(by))}${rest}`;
    return `${about} ${words(by)}${written === '' ? '' : ` = ${written}`}${rest}`;
  }
  return `${about} ${OPERATORS[by] ?? words(by)} ${written === '' ? NO_VALUE : written}${rest}`;
}
/** Whether a state holds, by the right side of its operator. `null` where that is not `true` or `false`. */
function stateOf(value: JsonValue | undefined): boolean | null {
  if (!isObject(value)) return null;
  const { booleanValue, elementReference } = value;
  if (typeof booleanValue === 'boolean') return booleanValue;
  return elementReference === '$GlobalConstant.True'
    ? true
    : elementReference === '$GlobalConstant.False'
      ? false
      : null;
}

/** The elements that say how the conditions of a list go together, by the name of the list. */
export const LOGIC: Readonly<Record<string, readonly string[]>> = {
  conditions: ['conditionLogic', 'logicalOperator', 'filterLogic'],
  criteriaItems: ['booleanFilter'],
  entryConditions: ['entryConditionLogic'],
  exitConditions: ['exitConditionLogic'],
  filters: ['filterLogic'],
};
/** The name of the element of an object that says how the conditions of one of its lists go together. */
const logicOf = (value: JsonObject, list: string): string | undefined =>
  LOGIC[list]?.find(
    (name) =>
      typeof value[name] === 'string' &&
      // What stands beside filters is said of them.
      !(name === 'filterLogic' && list === 'conditions' && objectsOf(value['filters']).length > 0),
  );

/** A condition, or a group of them in brackets. */
function conditionText(value: JsonValue): string {
  if (!isObject(value) || objectsOf(value['conditions']).length === 0) return shownValue(value);
  const logic = logicOf(value, 'conditions');
  const said = ['conditions', logic, value['conditionType'] === 'GROUP' ? 'conditionType' : undefined];
  return `(${conditionsText(value['conditions'], value[logic ?? ''])})${beside(value, said)}`;
}
/** Conditions with how they go together: `a = b and c > d`, or `1 AND (2 OR 3), where 1 is a = b, 2 is c > d`. */
export function conditionsText(conditions: JsonValue | undefined, logic: JsonValue | undefined): string {
  const all = listOf(conditions).map(conditionText);
  const by = typeof logic === 'string' ? logic.trim() : 'and';
  if (all.length === 0) return '';
  if (/^(?:and|or)$/i.test(by) || (all.length === 1 && /^\(*1\)*$/.test(by))) return all.join(` ${by.toLowerCase()} `);
  return `${by}, where ${all.map((one, at) => `${String(at + 1)} is ${one}`).join(', ')}`;
}

/** An object with its conditions as text in the place of their lists, and without what says how they go together. */
export function withConditions(value: JsonObject): JsonObject {
  const joined = new Map<string, JsonValue>();
  const said = new Set<string>();
  for (const list of Object.keys(LOGIC)) {
    if (objectsOf(value[list]).length === 0) continue;
    const logic = logicOf(value, list);
    joined.set(list, conditionsText(value[list], value[logic ?? '']));
    if (logic !== undefined) said.add(logic);
  }
  if (joined.size === 0) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, one]) => (said.has(name) ? [] : [[name, joined.get(name) ?? one]])),
  );
}

/** Whether the text of a value has parts of its own, so that it stands in brackets inside another. */
const hasParts = (value: JsonValue | undefined): boolean =>
  Array.isArray(value) ? listOf(value).some(isObject) : isObject(value) && typedValue(value) === null;

/** A value as text. Empty for a value that says nothing: `null`, an empty list, an empty text. */
export function shownValue(value: JsonValue | undefined): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (Array.isArray(value)) {
    const all = value as readonly JsonValue[];
    return all.map(shownValue).join(all.some(isObject) ? '; ' : ', ');
  }
  if (isObject(value)) {
    return (
      typedValue(value) ??
      phraseOf(value) ??
      Object.entries(withConditions(value))
        .map(([name, one]) => [name, shownValue(one)] as const)
        .filter(([, one]) => one !== '')
        .map(([name, one]) => `${name} ${hasParts(value[name]) ? `[${one}]` : one}`)
        .join(', ')
    );
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}
