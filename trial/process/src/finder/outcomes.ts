/**
 * What a process comes to: rule 6 of the section "The finder from flows". A value of a state field of the main record is
 * an outcome where the chain sets no other value after it, and so is what the last answer of an approval process sets.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import { limitsOf, type Known } from '../facts/conditions.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import { canonical } from '../facts/links.ts';
import { weakest, type FieldWrite, type Place } from '../facts/model.ts';
import { isRecordType } from '../facts/objects.ts';
import { literal, type Value } from '../facts/values.ts';
import { comesAfter, type Act } from './acts.ts';
import type { Taken, Walker } from './chain.ts';
import type { Process } from './entries.ts';
import { rowsOfLookup } from './variants.ts';

export interface FoundOutcome {
  readonly field: ComponentKey;
  /** `null` where the source does not write the value out. */
  readonly value: string | null;
  readonly tier: ConfidenceTier;
  readonly places: readonly Place[];
}

/** A value that an act gives a field of the main record. */
interface Setting {
  readonly taken: Taken;
  readonly write: FieldWrite;
  readonly value: Value;
}

export function outcomesOf({ chain, mainRecord }: Process, facts: ProjectFacts, walker: Walker): FoundOutcome[] {
  const { objects, stateFields } = facts;
  const taken = chain.visits.flatMap(({ acts }) => [...acts.values()].filter(({ aside }) => !aside));
  const sets = taken.flatMap((one): Setting[] => {
    const { act, piece } = one;
    if (act.effect?.object !== mainRecord) return [];
    return act.effect.fields.flatMap((write) => {
      if (isRecordType(write.path) || (!act.isFinal && !stateFields.has(write.field))) return [];
      // A value that comes from the row of a configuration object is one of those the rows hold.
      const values = write.values.flatMap((value) => cellsOf(value, act, piece) ?? [value]);
      return (values.length === 0 ? [null] : values).map((value) => ({
        taken: one,
        write,
        value: value ?? { is: 'not-known', text: '' },
      }));
    });
  });

  function cellsOf(value: Value, act: Act, piece: Taken['piece']): Value[] | null {
    const lookup = value.is === 'field' && value.of === 'row' ? lookupOf(value, piece) : null;
    if (lookup === null || value.is !== 'field') return null;
    const rows = rowsOfLookup(lookup, facts);
    if (rows === null) return null;
    const cells = rows.map((row) => facts.exports.value(row, value.path));
    return cells.includes(undefined) || act.effect === null
      ? null
      : [...new Set(cells)].map((cell) => literal(cell ?? ''));
  }
  const lookupOf = (value: Extract<Value, { is: 'field' }>, piece: Taken['piece']): Act | null => {
    const rows = value.of === 'row' ? (value.rows ?? '') : '';
    return piece.acts.find((one) => one.rows !== null && one.rows === (piece.lookups.get(rows) ?? rows)) ?? null;
  };

  const isSame = (path: string, one: string, other: string): boolean =>
    objects.same(mainRecord, path, one, other) !== false;
  /** Whether the chain can go on from a value of a field to another one. */
  const isFollowed = (set: Setting, value: string): boolean => {
    const { act, piece } = set.taken;
    const { effect } = act;
    if (effect === null) return false;
    const { path } = set.write;
    const name = canonical(path);
    const withValue = {
      ...effect,
      before: new Map([...effect.before]),
      fields: effect.fields.map((one) =>
        canonical(one.path) === name ? { ...one, values: [literal(value)], always: true } : one,
      ),
    };
    return sets.some((other) => {
      if (canonical(other.write.path) !== name) return false;
      if (other.value.is === 'literal' && isSame(path, other.value.text, value)) return false;
      const next = other.taken;
      if (next.act.effect === null) return false;
      // The rows of a lookup that asks for the value say themselves whether one goes on from it.
      const asks = asksRowsFor(next, name);
      if (asks !== null) return asks.some((one) => one !== null && isSame(path, one, value));
      const known = beforeOf(next.act, name);
      if (known !== null) return known.some((one) => one !== null && isSame(path, one, value));
      if (next.act === act) return walker.setsOff(withValue, act, piece);
      if (next.piece === piece) {
        const isOneRecord = act.record !== null && act.record === next.act.record;
        if (isOneRecord && comesAfter(piece, act, next.act)) return true;
      }
      if (next.piece.listener === null) return next.piece !== piece && comesTo(set.taken, next);
      return walker.setsOff(withValue, next.act, next.piece);
    });
  };
  /** Whether a chain goes from an act into an approval process: by a user, or by a submit later in the same flow. */
  const comesTo = ({ act, piece }: Taken, next: Taken): boolean =>
    chain.links.some(
      ({ from, to, aside }) =>
        to === next.piece.key &&
        !aside &&
        (from === act || (from.piece === piece.key && from.record === act.record && comesAfter(piece, act, from))),
    );
  /** What the field held before an act, as far as the conditions on the way to it say so. */
  const beforeOf = ({ effect, record, when }: Act, name: string): Known | null => {
    for (const [path, values] of effect?.before ?? []) if (canonical(path) === name) return values;
    if (record !== 'record') return null;
    for (const [field, values] of limitsOf(when))
      if (field.startsWith('record:') && canonical(field.slice('record:'.length)) === name) return values;
    return null;
  };
  /** The values of the field that the rows ask for, where the act sets it from a row that is looked up by it. */
  const asksRowsFor = ({ act, piece }: Taken, name: string): (string | null)[] | null => {
    for (const { path, values } of act.effect?.fields ?? []) {
      if (canonical(path) !== name) continue;
      for (const value of values) {
        const lookup = value.is === 'field' && value.of === 'row' ? lookupOf(value, piece) : null;
        const test = lookup?.tests.find(
          (one) =>
            one.operator === 'EqualTo' &&
            one.values.some((each) => each.is === 'field' && each.of === 'record' && canonical(each.path) === name),
        );
        const rows = lookup === null || test === undefined ? null : rowsOfLookup(lookup, facts);
        if (rows !== null && test !== undefined) return rows.map((row) => facts.exports.value(row, test.field) ?? null);
      }
    }
    return null;
  };

  const found = new Map<string, FoundOutcome>();
  for (const set of sets) {
    const { act, tier } = set.taken;
    // A field that is emptied is in no state.
    if (set.value.is === 'empty') continue;
    const value = set.value.is === 'literal' ? set.value.text : null;
    if (value === null && !stateFields.has(set.write.field)) continue;
    if (value !== null && !act.isFinal && isFollowed(set, value)) continue;
    const key = JSON.stringify([set.write.field, value]);
    const before = found.get(key);
    const place = set.write.place ?? act.place;
    found.set(key, {
      field: set.write.field,
      value,
      // The surest of the ways to it counts.
      tier: before === undefined || weakest(before.tier, tier) === before.tier ? tier : before.tier,
      places: [...(before?.places ?? []), ...(before?.places.includes(place) === true ? [] : [place])],
    });
  }
  return [...found.values()];
}
