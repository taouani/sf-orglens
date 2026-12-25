/**
 * The values that automation asks for in the fields of a record. A state that some flow waits for and that no automation
 * sets is one that people bring the record to.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { Condition } from '../facts/conditions.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import { fieldOf, type Place } from '../facts/model.ts';
import type { Value } from '../facts/values.ts';

interface Asked {
  readonly value: string;
  readonly place: Place;
}

type Field = Extract<Value, { is: 'field' }>;

/** Each text that a condition compares a field with and that the field has to be, whatever else it asks for. */
function comparisons(condition: Condition, holds = true): { readonly field: Field; readonly text: string }[] {
  switch (condition.is) {
    case 'all':
    case 'any':
      return condition.of.flatMap((one) => comparisons(one, holds));
    case 'not':
      return comparisons(condition.of, !holds);
    case 'came':
      return holds ? comparisons(condition.of) : [];
    case 'test': {
      const { left, operator, right } = condition;
      const [field, value] = left.is === 'field' ? [left, right] : [right, left];
      const isAsked = operator === (holds ? 'equals' : 'differs');
      return isAsked && field.is === 'field' && value.is === 'literal' ? [{ field, text: value.text }] : [];
    }
    default:
      return [];
  }
}

/** What the active automation asks for, by the field, of records that are there already. */
export function askedValues(facts: ProjectFacts): ReadonlyMap<ComponentKey, readonly Asked[]> {
  const found = new Map<ComponentKey, Asked[]>();
  const add = (object: ComponentKey, path: string, value: string, place: Place): void => {
    const field = fieldOf(object, path);
    if (field !== null) found.set(field, [...(found.get(field) ?? []), { value, place }]);
  };
  /** `rows`: the objects of the rows that a flow looks up, by the names of the lookups. */
  const read = (
    object: ComponentKey | null,
    condition: Condition,
    place: Place,
    rows: ReadonlyMap<string, ComponentKey> = new Map(),
  ): void => {
    for (const { field, text } of comparisons(condition)) {
      const of = field.of === 'record' ? object : field.of === 'row' ? (rows.get(field.rows ?? '') ?? null) : null;
      if (of !== null) add(of, field.path, text, place);
    }
  };
  // What only a new record sets off asks how the record starts, and not how far it has come.
  const hearsUpdates = (events: readonly string[]): boolean => events.includes('update');
  for (const { object, condition, events, place } of facts.listeners)
    if (hearsUpdates(events)) read(object, condition, place);
  for (const { active, hidden, listener, schedule, steps, place } of facts.flows.values()) {
    if (active === false || hidden) continue;
    const object = listener?.object ?? schedule?.object ?? null;
    if (schedule !== null) read(object, schedule.condition, place);
    const isOfNew = listener !== null && !hearsUpdates(listener.events);
    const rows = new Map(
      steps.flatMap(({ name, lookup }) => (lookup?.object == null ? [] : [[foldName(name), lookup.object] as const])),
    );
    for (const step of steps) {
      if (!step.reached) continue;
      for (const { condition } of step.rules) read(isOfNew ? null : object, condition, step.place, rows);
      if (step.lookup?.object != null)
        read(null, step.lookup.filters, step.place, new Map([['', step.lookup.object], ...rows]));
    }
  }
  const ofNew = new Set<string>(
    facts.listeners.flatMap(({ component, events }) => (hearsUpdates(events) ? [] : [component])),
  );
  for (const { from, object, before, events, ofTrigger, place } of facts.effects) {
    if (object === null || events.includes('create')) continue;
    if (ofTrigger && ofNew.has(from.split('#')[0] ?? from)) continue;
    for (const [path, values] of before)
      for (const value of values) if (value !== null) add(object, path, value, place);
  }
  for (const { active, object, entry, steps, place } of facts.approvals.values()) {
    if (!active) continue;
    for (const condition of [entry, ...steps.map((one) => one.condition)]) read(object, condition, place);
  }
  return found;
}
