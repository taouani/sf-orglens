/**
 * What flows write that get the value from their caller. A subflow that sets the status it is given writes every status
 * that some flow gives it, which counts where a field is asked for the values that automation writes.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { FlowFacts } from './flows.ts';
import { keyOf, type FieldWrite } from './model.ts';
import { distinct, type Value } from './values.ts';

/** The writes of the flows whose value is a variable that a caller fills, with the values that callers write out. */
export function writesOfCalled(flows: readonly FlowFacts[]): FieldWrite[] {
  const given = new Map<ComponentKey, Map<string, readonly Value[]>>();
  /** The values that a value of a flow stands for: itself, or what the callers hand over in its place. */
  const meant = ({ key, inputs }: FlowFacts, value: Value): readonly Value[] => {
    const name = value.is === 'not-known' ? foldName(value.text) : null;
    return name === null || !inputs.includes(name) ? [value] : (given.get(key)?.get(name) ?? []);
  };
  const calls = flows.flatMap((caller) =>
    caller.steps.flatMap(({ action, stageSteps }) =>
      [action, ...stageSteps.map((one) => one.action)].flatMap((called) => {
        const to = called?.name == null ? null : keyOf('Flow', called.name);
        return called === null || to === null ? [] : [{ caller, to, inputs: called.inputs }];
      }),
    ),
  );
  // A value can be handed on through several flows, so this goes on until nothing new comes.
  for (let isNew = true; isNew;) {
    isNew = false;
    for (const { caller, to, inputs } of calls) {
      const known = given.get(to) ?? new Map<string, readonly Value[]>();
      given.set(to, known);
      for (const { name, values } of inputs) {
        const before = known.get(foldName(name)) ?? [];
        const written = values.flatMap((one) => meant(caller, one)).filter(({ is }) => is === 'literal');
        const after = distinct([...before, ...written]);
        if (after.length === before.length) continue;
        known.set(foldName(name), after);
        isNew = true;
      }
    }
  }
  return flows.flatMap((flow) =>
    flow.effects.flatMap(({ fields }) =>
      fields.flatMap((one) => {
        const values = one.values.flatMap((value) => meant(flow, value).filter((meaning) => meaning !== value));
        return values.length === 0 ? [] : [{ ...one, values }];
      }),
    ),
  );
}
