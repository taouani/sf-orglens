/**
 * The moves of a record from one state to another: rule 2 of the section "The finder from lifecycles". A move is an
 * effect that sets a state field to one value, with the state it leaves where a condition on the same field says so.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import { limitsOf, type Condition, type Known } from '../facts/conditions.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import { canonical } from '../facts/links.ts';
import { fieldOf, weakest } from '../facts/model.ts';
import type { FieldFacts, RecordTypeFacts } from '../facts/objects.ts';
import type { Value } from '../facts/values.ts';
import type { Act, Piece } from '../finder/acts.ts';
import { rowsOfLookup } from '../finder/variants.ts';
import { canCreate, isBirth, type Deed } from './origins.ts';

/** What a move leads to where the source does not write the value out. */
export const UNKNOWN = null;
/** What a move leads to that empties the field. A record without a value is in no state. */
export const NO_STATE = '';

export interface Move {
  readonly deed: Deed;
  /** A state by its name in the picklist, `NO_STATE` or `UNKNOWN`. */
  readonly to: string | null;
  /** The states it can leave, as a condition on the field says. `null`: no condition does. */
  readonly from: readonly string[] | null;
  /** Whether a new record can get the value in the save that creates it, for all that the conditions say. */
  readonly atBirth: boolean;
  /** How sure it is that the save holds the value. In Apex that can be less sure than the save. */
  readonly tier: ConfidenceTier;
}

const RECORD_TYPE = canonical('RecordTypeId');

/** The name of a state as the picklist writes it. A file can hold the label of a value, or other letters. */
export function stateNamed({ values }: FieldFacts, text: string): string {
  const same = (one: string | null): boolean => one !== null && foldName(one) === foldName(text);
  return (
    values?.find(({ name }) => name === text) ??
    values?.find(({ name }) => same(name)) ??
    values?.find(({ label }) => same(label)) ?? { name: text }
  ).name;
}

/** What a field of the record holds before an act, as far as the conditions on the way to it say so. */
function heldBefore({ effect, record, when }: Act, field: string): Known | null {
  for (const [path, values] of effect?.before ?? []) if (canonical(path) === field) return values;
  if (record !== 'record') return null;
  const limits = [...limitsOf(when)];
  for (const whose of ['record:', 'before:'])
    for (const [name, values] of limits)
      if (name.startsWith(whose) && canonical(name.slice(whose.length)) === field) return values;
  return null;
}

/** The values that a new record has in a field where nothing gives it another. None where the files name none. */
export const defaultsOf = (field: FieldFacts): string[] =>
  [
    ...(field.unset ?? []).flatMap((one) => one ?? []),
    ...(field.values ?? []).flatMap(({ isDefault, name }) => (isDefault ? [name] : [])),
  ].map((one) => stateNamed(field, one));

/**
 * Whether a file lists the values of a picklist. Where none does, or only record types name some of them, nothing says
 * which ones close the record. Only a list of its own has labels.
 */
export const listsValues = ({ unset, values }: FieldFacts): boolean =>
  values !== null && (unset !== null || values.some(({ label }) => label !== null));
/** Whether the source says what a new record has in a picklist, be it nothing. A default can also be a formula. */
export const saysDefault = (field: FieldFacts): boolean =>
  listsValues(field) && (field.place === null || field.unset !== null);

/**
 * Whether what a condition asks of the record rules a new one out: a picklist and a checkbox hold their default in a new
 * record, or what the automation that creates one writes. A user can choose another value there, but that is not how a
 * record starts. `first` are the states a record starts in, of the fields for which they are worked out.
 */
export function rulesOutNew(
  when: Condition,
  all: readonly Deed[],
  { objects }: ProjectFacts,
  object: ComponentKey,
  first: ReadonlyMap<ComponentKey, ReadonlySet<string>> = new Map(),
): boolean {
  return [...limitsOf(when)].some(([name, values]) => {
    if (!name.startsWith('record:')) return false;
    const path = name.slice('record:'.length);
    const key = fieldOf(object, path);
    const field = key === null ? null : objects.field(key);
    if (field?.kind !== 'picklist' && field?.kind !== 'checkbox') return false;
    const writtenBy = (which: (deed: Deed) => boolean): Value[] =>
      all
        .filter(which)
        .flatMap(({ effect }) => effect.fields.flatMap((one) => (one.field === field.key ? one.values : [])));
    if (writtenBy(canCreate).some(({ is }) => is !== 'literal')) return false;
    const textsOf = (some: readonly Value[]): string[] =>
      some.flatMap((one) => (one.is === 'literal' ? [stateNamed(field, one.text)] : []));
    let possible = [...(first.get(field.key) ?? []), ...defaultsOf(field), ...textsOf(writtenBy(isBirth))];
    // What saves a new record and a stored one alike says how one starts only where nothing else does.
    if (possible.length === 0) possible = textsOf(writtenBy(canCreate));
    const isPossible = (one: string): boolean =>
      possible.includes(stateNamed(field, one)) ||
      (field.kind === 'checkbox' && possible.some((other) => objects.same(object, path, one, other) !== false));
    return possible.length > 0 && !values.some((one) => one !== null && isPossible(one));
  });
}

/** What the rows of a configuration object give where a value comes from one, each with the state it is looked up by. */
function fromRows(
  value: Value,
  { acts, lookups }: Piece,
  field: string,
  facts: ProjectFacts,
): readonly { readonly to: string | null; readonly from: string | null }[] | null {
  if (value.is !== 'field' || value.of !== 'row') return null;
  const name = value.rows ?? '';
  const lookup = acts.find(({ rows }) => rows !== null && rows === (lookups.get(name) ?? name));
  const rows = lookup === undefined ? null : rowsOfLookup(lookup, facts);
  if (lookup === undefined || rows === null) return null;
  const asks = lookup.tests.find(
    ({ operator, values }) =>
      operator === 'EqualTo' &&
      values.some((one) => one.is === 'field' && one.of === 'record' && canonical(one.path) === field),
  );
  return rows.map((row) => {
    const cell = facts.exports.value(row, value.path);
    return {
      to: cell === undefined ? UNKNOWN : (cell ?? NO_STATE),
      from: asks === undefined ? null : (facts.exports.value(row, asks.field) ?? null),
    };
  });
}

/** Every move of a state field that the automation of a project makes, in the order of the deeds. */
export function movesOf(key: ComponentKey, deeds: readonly Deed[], facts: ProjectFacts): Move[] {
  const field = facts.objects.field(key);
  const name = canonical(field.name);
  const state = (text: string): string => stateNamed(field, text);
  return deeds.flatMap((deed) => {
    const { act, piece, effect } = deed;
    // An effect of Apex has a write for each place that sets the field.
    const writes = effect.fields.filter((one) => one.field === key);
    if (writes.length === 0) return [];
    const held = isBirth(deed) ? null : heldBefore(act, name);
    const from = held === null ? null : held.map((one) => (one === null ? NO_STATE : state(one)));
    const isOfNew =
      (effect.events.includes('create') && (isBirth(deed) || !canCreate(deed))) ||
      (act.record === 'record' && !act.later && piece.listener?.events.includes('create') === true);
    const isNew = isOfNew && !(act.record === 'record' && rulesOutNew(act.when, deeds, facts, field.object));
    const found = new Map<string, Move>();
    const add = (to: string | null, left: readonly string[] | null, tier: ConfidenceTier): void => {
      const key = JSON.stringify([to, left]);
      const known = found.get(key);
      // The surest of the places that set the value counts.
      if (known !== undefined && weakest(known.tier, tier) === tier) return;
      found.set(key, { deed, to, from: left, atBirth: isNew && (left === null || left.includes(NO_STATE)), tier });
    };
    for (const { values, tier = 'confirmed' } of writes) {
      for (const value of values.length === 0 ? [null] : values) {
        if (value?.is === 'literal') add(state(value.text), from, tier);
        else if (value?.is === 'empty') add(NO_STATE, from, tier);
        else {
          const cells = value === null ? null : fromRows(value, piece, name, facts);
          if (cells === null) add(UNKNOWN, from, tier);
          for (const cell of cells ?? [])
            add(cell.to === null ? UNKNOWN : state(cell.to), cell.from === null ? from : [state(cell.from)], tier);
        }
      }
    }
    return [...found.values()];
  });
}

/** The record types that an act is about, by their names. `null`: any, as far as its conditions say. */
function typesNamed({ act, effect }: Deed): readonly string[] | null {
  const written = effect.fields.find(({ path }) => path.includes('.') && canonical(path) === RECORD_TYPE)?.values ?? [];
  const names = written.flatMap((one) => (one.is === 'literal' ? [one.text] : []));
  if (names.length > 0 && names.length === written.length) return names;
  const held = heldBefore(act, RECORD_TYPE)?.flatMap((one) => one ?? []) ?? [];
  return held.length === 0 ? null : held;
}

/** Whether a deed can be about a record of a type, as far as what it writes and its conditions say. */
export function isForType(deed: Deed, type: RecordTypeFacts, { objects }: ProjectFacts): boolean {
  const names = typesNamed(deed);
  return names === null || names.some((one) => objects.same(deed.object, RECORD_TYPE, one, type.name) !== false);
}

/** The states that a record type allows for a field. `null`: its file does not say. */
export const allowedBy = (type: RecordTypeFacts, field: FieldFacts): ReadonlySet<string> | null => {
  const values = type.values.get(field.key);
  return values === undefined ? null : new Set(values.map((one) => stateNamed(field, one)));
};
