/**
 * Which picklists hold the state of a record.
 *
 * The plan names four signs: automation writes at least two of the values, a rule or a decision tests the field, a path
 * shows it, and its history is tracked. Two of them make a state field, and a path alone does. There is no score.
 * Automation that asks for one value and writes another one is a fifth sign: it takes the record from here to there. The
 * test in that same automation says nothing beside it, or every correction of a value would make a state.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { Reference } from '../../../../packages/engine/src/core/references.ts';
import type { StoredComponent } from '../snapshot.ts';
import type { ApprovalFacts } from './approvals.ts';
import { testedPaths } from './conditions.ts';
import type { FlowFacts } from './flows.ts';
import { fieldOf, type Effect, type FieldWrite } from './model.ts';
import type { FieldFacts, Objects } from './objects.ts';

export interface StateField {
  readonly field: FieldFacts;
  /** The values that automation writes, as the source writes them. The sign needs two. */
  readonly written: readonly string[];
  /** Whether automation sets it in a record that is there already, and not only in a new one. */
  readonly moves: boolean;
  /** The rules, the decisions and the starts of flows that test it. */
  readonly testedBy: readonly ComponentKey[];
  /** The paths that show it. */
  readonly paths: readonly ComponentKey[];
  readonly tracked: boolean;
}

/** What the signs are read from. Everything that is not active has been left out. */
export interface Automation {
  readonly flows: readonly FlowFacts[];
  readonly approvals: readonly ApprovalFacts[];
  readonly effects: readonly Effect[];
  /** The writes of flows that get the value from a caller, with what callers give them. */
  readonly handedOn: readonly FieldWrite[];
  readonly objects: Objects;
  readonly components: ReadonlyMap<ComponentKey, StoredComponent>;
  readonly references: readonly Reference[];
}

/** The fields that something tests, with what does. */
function tests({ flows, approvals, components, references }: Automation): Map<ComponentKey, Set<ComponentKey>> {
  const tested = new Map<ComponentKey, Set<ComponentKey>>();
  const add = (field: ComponentKey | null, by: ComponentKey): void => {
    if (field !== null) tested.set(field, (tested.get(field) ?? new Set()).add(by));
  };
  /** The elements of flows whose fields the analysis stores as tests: starts and decisions. */
  const elements = new Set<ComponentKey>();
  for (const { key, listener, schedule, steps } of flows) {
    const start = `${key}#element:flow-start` as ComponentKey;
    elements.add(start);
    const object = listener?.object ?? schedule?.object ?? null;
    const lookups = new Map(steps.map((step) => [foldName(step.name), step.lookup?.object ?? null]));
    const condition = listener?.condition ?? schedule?.condition;
    if (object !== null && condition !== undefined) {
      for (const path of testedPaths(condition)) add(fieldOf(object, path), start);
    }
    for (const step of steps) {
      if (step.kind !== 'decision' || step.key === null || !step.reached) continue;
      elements.add(step.key);
      for (const { condition: rule } of step.rules) {
        if (object !== null) for (const path of testedPaths(rule)) add(fieldOf(object, path), step.key);
        for (const [rows, looked] of lookups) {
          if (looked !== null) for (const path of testedPaths(rule, rows)) add(fieldOf(looked, path), step.key);
        }
      }
    }
  }
  for (const { from, to, toType, kind, attrs } of references) {
    if (to === null || toType !== 'CustomField' || kind !== 'reads' || attrs?.['via'] === 'time') continue;
    const isRule = from.startsWith('WorkflowRule:') || from.startsWith('ValidationRule:');
    if (elements.has(from) || (isRule && components.get(from)?.attrs['active'] === true)) add(to, from);
  }
  for (const { key, object, entry, steps } of approvals) {
    for (const condition of [entry, ...steps.map((one) => one.condition)]) {
      for (const path of testedPaths(condition)) add(fieldOf(object, path), key);
    }
  }
  return tested;
}

/** The state fields, by key, and the fields that would be one if they were picklists, of which nothing says it. */
export function stateFieldsOf(automation: Automation): {
  readonly fields: ReadonlyMap<ComponentKey, StateField>;
  readonly notKnown: readonly StateField[];
} {
  const { objects, effects, handedOn } = automation;
  const tested = tests(automation);
  // What a flow is handed over is written by a flow that others call, which can do it to any record.
  const moved = new Set(handedOn.map(({ field }) => field));
  /** The fields that automation takes from one value it asks for to another one it writes out, with what does. */
  const taken = new Map<ComponentKey, Set<string>>();
  const automationOf = (key: ComponentKey): string => key.split('#')[0] ?? key;
  for (const { from: by, object, events, fields, before } of effects) {
    // An upsert, and a flow that runs for new and for changed records, does both.
    if (events.every((event) => event === 'create')) continue;
    for (const { field, path, values } of fields) {
      moved.add(field);
      const [from, more] = before.get(foldName(path)) ?? [];
      const [to, others] = values;
      if (from == null || more !== undefined || to?.is !== 'literal' || others !== undefined || object === null)
        continue;
      if (objects.same(object, path, from, to.text) === false)
        taken.set(field, (taken.get(field) ?? new Set()).add(automationOf(by)));
    }
  }
  const written = new Map<ComponentKey, Map<string, string>>();
  for (const { field, values } of [...effects.flatMap((one) => one.fields), ...handedOn]) {
    const known = written.get(field) ?? new Map<string, string>();
    for (const one of values) if (one.is === 'literal') known.set(foldName(one.text), one.text);
    written.set(field, known);
  }
  const paths = objects.paths.filter(({ active }) => active);
  const candidates = new Set([
    ...tested.keys(),
    ...written.keys(),
    ...paths.map(({ field }) => field),
    ...objects.fieldsWithFiles().flatMap(({ key, tracked }) => (tracked ? [key] : [])),
  ]);
  const fields = new Map<ComponentKey, StateField>();
  const notKnown: StateField[] = [];
  for (const key of [...candidates].sort()) {
    const field = objects.field(key);
    const found: StateField = {
      field,
      written: [...(written.get(key)?.values() ?? [])],
      moves: moved.has(key),
      testedBy: [...(tested.get(key) ?? [])],
      paths: paths.flatMap((one) => (one.field === key ? [one.key] : [])),
      tracked: field.tracked,
    };
    const takenBy = taken.get(key);
    const isTested = (by: ReadonlySet<string> = new Set()): boolean =>
      found.testedBy.some((one) => by.size !== 1 || !by.has(automationOf(one)));
    const others = [found.written.length > 1, found.tracked];
    const signs = Math.max(
      [...others, isTested()].filter(Boolean).length,
      takenBy === undefined ? 0 : 1 + [...others, isTested(takenBy)].filter(Boolean).length,
    );
    // Only a picklist has a path.
    if (found.paths.length === 0 && signs < 2) continue;
    if (field.kind === 'picklist' || found.paths.length > 0) fields.set(key, found);
    else if (field.kind === null) notKnown.push(found);
  }
  return { fields, notKnown };
}
