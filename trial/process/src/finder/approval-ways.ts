/**
 * The ways through the approval processes of an object: the chains of steps that different records go through.
 *
 * An approval process says for each step which records it is for, and what happens to the others. So the steps a record
 * comes to follow from what it holds. The fields that the criteria ask for are given the values that make a difference
 * to them, each with each, and every chain of steps that comes out of it is one way. Where that makes more ways than a
 * person would tell apart, the steps are a product of several choices and no kinds of case, and there are none.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ApprovalFacts } from '../facts/approvals.ts';
import { ALWAYS, decide, testedPaths, type Condition } from '../facts/conditions.ts';
import { canonical } from '../facts/links.ts';
import type { Objects } from '../facts/objects.ts';
import { MOST_WAYS } from './telling.ts';

type ApprovalStep = ApprovalFacts['steps'][number];

interface ApprovalWay {
  readonly process: ApprovalFacts;
  /** The steps that somebody answers, in their order. */
  readonly steps: readonly ApprovalStep[];
  /** The values that every record of this way has, by the folded paths of their fields. */
  readonly selects: ReadonlyMap<string, string>;
}

/** A value that a field is given, with its name where it stands for itself, and not for many others. */
interface Tried {
  readonly text: string | null;
  readonly name: string | null;
}

/** The most combinations of values that are tried. Criteria on more fields than that say no ways a person would list. */
const MOST_TRIED = 500;
/** What stands for every text that no criterion names. No field holds it. */
const ANY_OTHER = '\u0001';

/** The condition without the tests of some fields. `null` where nothing else is in it. */
function without(condition: Condition, isLeftOut: (path: string) => boolean): Condition | null {
  switch (condition.is) {
    case 'all':
    case 'any': {
      const of = condition.of.flatMap((one) => without(one, isLeftOut) ?? []);
      return of.length === 0 && condition.of.length > 0 ? null : { ...condition, of };
    }
    case 'not':
    case 'came': {
      const of = without(condition.of, isLeftOut);
      return of === null ? null : { ...condition, of };
    }
    case 'open':
      return condition;
    default:
      return testedPaths(condition).some(isLeftOut) ? null : condition;
  }
}

type Compared = ReadonlySet<string | null>;
/** What a condition compares a field with, by the canonical path of the field. `null` stands for no value. */
function comparedWith(
  condition: Condition,
  texts = new Map<string, Set<string | null>>(),
): ReadonlyMap<string, Compared> {
  if (condition.is === 'all' || condition.is === 'any') for (const one of condition.of) comparedWith(one, texts);
  else if (condition.is === 'not' || condition.is === 'came') comparedWith(condition.of, texts);
  else if (condition.is === 'test') {
    const [path] = testedPaths(condition);
    const known = texts.get(canonical(path ?? '')) ?? new Set();
    for (const side of [condition.left, condition.right]) {
      if (side.is === 'literal') known.add(side.text);
      else if (side.is === 'empty') known.add(null);
    }
    if (path !== undefined) texts.set(canonical(path), known);
  }
  return texts;
}

const isNumber = (text: string): boolean => /^[-+]?\d+(\.\d+)?$/.test(text);

/**
 * The values that make a difference to what a field is compared with. `allowed` are those the field can have at all. A
 * criterion that asks for no value, as "the second approver is not blank" does, makes one of an empty field.
 */
function valuesToTry(compared: Compared, allowed: readonly string[]): readonly Tried[] {
  const texts = new Set([...compared].flatMap((one) => one ?? []));
  const tried = textsToTry(texts, allowed);
  return texts.size === compared.size ? tried : [...tried, { text: null, name: null }];
}
function textsToTry(texts: ReadonlySet<string>, allowed: readonly string[]): readonly Tried[] {
  if (allowed.length > 0) {
    const folded = new Set([...texts].map(foldName));
    const named = allowed.filter((one) => folded.has(foldName(one))).map((text) => ({ text, name: text }));
    const [rest, more] = allowed.filter((one) => !folded.has(foldName(one)));
    // The values that no criterion names go one way, whichever of them a record holds.
    return rest === undefined ? named : [...named, { text: rest, name: more === undefined ? rest : null }];
  }
  if (texts.size > 0 && [...texts].every(isNumber)) {
    const borders = [...new Set([...texts].map(Number))].sort((one, other) => one - other);
    const between = borders.flatMap((one, index) => {
      const next = borders[index + 1];
      return [one, next === undefined ? one + 1 : (one + next) / 2];
    });
    return [(borders[0] ?? 0) - 1, ...between].map((one) => ({ text: String(one), name: null }));
  }
  return [...[...texts].map((text) => ({ text, name: text })), { text: ANY_OTHER, name: null }];
}

/**
 * The ways through approval processes of one object. `allowed` gives the values that a record of the process can have in
 * a field, and `isState` says which fields only tell how far a record has come: their criteria say when it is submitted.
 * Empty where every record goes one way, or where the criteria ask for too much. A step whose criteria cannot be decided
 * stands in every chain that comes to it: that some records pass it over is not known, so it makes no way of its own.
 */
export function approvalWays(
  found: readonly ApprovalFacts[],
  object: ComponentKey,
  objects: Objects,
  allowed: (path: string) => readonly string[],
  isState: (path: string) => boolean,
): ApprovalWay[] {
  const of = (condition: Condition): Condition => without(condition, isState) ?? ALWAYS;
  // Salesforce takes the first process whose criteria a record meets.
  const processes = [...found]
    .sort((one, other) => (one.order ?? Infinity) - (other.order ?? Infinity) || (one.key < other.key ? -1 : 1))
    .map((process) => ({
      process,
      entry: of(process.entry),
      steps: process.steps.map((step) => ({ step, condition: of(step.condition) })),
    }));
  const texts = new Map<string, Set<string | null>>();
  for (const { entry, steps } of processes)
    for (const one of [entry, ...steps.map(({ condition }) => condition)]) comparedWith(one, texts);
  const fields = [...texts]
    .sort(([one], [other]) => (one < other ? -1 : 1))
    .map(([path, compared]) => ({ path, tried: valuesToTry(compared, allowed(path)) }));
  if (fields.reduce((product, { tried }) => product * tried.length, 1) > MOST_TRIED) return [];

  let records: ReadonlyMap<string, Tried>[] = [new Map()];
  for (const { path, tried } of fields)
    records = records.flatMap((record) => tried.map((one) => new Map([...record, [path, one]])));

  const ways = new Map<string, { process: ApprovalFacts; steps: ApprovalStep[]; of: ReadonlyMap<string, Tried>[] }>();
  for (const record of records) {
    /** Whether a condition holds for the record. `null`: something in it is not known. */
    const holds = (condition: Condition): boolean | null =>
      decide(condition, {
        created: false,
        now: (path) => {
          const held = record.get(canonical(path));
          return held === undefined ? null : [held.text];
        },
        before: () => null,
        changed: () => null,
        same: (path, one, other) => objects.same(object, path, one, other),
      }).holds;
    for (const { process, entry, steps } of processes) {
      const enters = holds(entry);
      if (enters === false) continue;
      const chain: ApprovalStep[] = [];
      for (const { step, condition } of steps) {
        if (holds(condition) !== false) chain.push(step);
        // Without a word for the others, a record goes on to the next step. Any other word ends the process for them.
        else if (step.otherwise !== null && step.otherwise !== 'GotoNextStep') break;
      }
      const name = JSON.stringify([process.key, chain.map((one) => one.name)]);
      const way = ways.get(name) ?? { process, steps: chain, of: [] };
      way.of.push(record);
      ways.set(name, way);
      if (enters === true) break;
    }
  }
  if (ways.size < 2 || ways.size > MOST_WAYS) return [];
  const place = new Map(processes.map(({ process }, index) => [process, index]));
  return [...ways.values()]
    .sort((one, other) => (place.get(one.process) ?? 0) - (place.get(other.process) ?? 0))
    .map(({ process, steps, of: held }) => ({
      process,
      steps,
      selects: new Map(
        fields.flatMap(({ path, tried }) => {
          const [only, more] = new Set(held.map((record) => record.get(path)?.name ?? null));
          return tried.length < 2 || only == null || more !== undefined ? [] : [[path, only] as const];
        }),
      ),
    }));
}
