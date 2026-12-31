/**
 * What a process comes to: rule 6 of the section "The finder from flows". A value of a state field of the main record is
 * an outcome where the chain sets no other value after it, and so is what the last answer of an approval process sets.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import { limitsOf, testedPaths, type Known } from '../facts/conditions.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import { canonical } from '../facts/links.ts';
import { weakest, type Effect, type FieldWrite, type Place } from '../facts/model.ts';
import { isRecordType } from '../facts/objects.ts';
import { literal, type Value } from '../facts/values.ts';
import { comesAfter, type Act, type Piece } from './acts.ts';
import type { Taken, Walker } from './chain.ts';
import type { Process } from './entries.ts';
import { rowsOfLookup } from './variants.ts';

export interface FoundOutcome {
  readonly field: ComponentKey;
  /** `null` where the source does not write the value out. */
  readonly value: string | null;
  readonly tier: ConfidenceTier;
  readonly places: readonly Place[];
  /** Whether only something that the process sets off through a record comes to it, and not the start itself. */
  readonly setOff: boolean;
}

/** A value that an act gives a field of the main record. */
interface Setting {
  readonly taken: Taken;
  readonly write: FieldWrite;
  readonly value: Value;
}

/**
 * The picklists and checkboxes of the main record that the start itself sets, whatever the value is, and the state
 * fields that a record it creates gets by default. Such a field says how far a record has come or what kind it is, so
 * setting one is a sign of work. It is no result: which value the work comes to is not said, and often not known.
 */
export function setByStart({ chain, mainRecord }: Process, { objects, stateFields }: ProjectFacts): ComponentKey[] {
  const found = new Set<ComponentKey>();
  for (const { acts } of chain.visits)
    for (const { act, aside, depth } of acts.values()) {
      const { effect } = act;
      if (aside || depth > 0 || effect?.object !== mainRecord) continue;
      for (const { field, path } of effect.fields) {
        const { kind } = objects.field(field);
        if (!isRecordType(path) && (kind === 'picklist' || kind === 'checkbox')) found.add(field);
      }
      if (!effect.events.includes('create')) continue;
      for (const [key, { field }] of stateFields)
        if (field.object === mainRecord && (field.unset ?? []).some((one) => one !== null && one !== ''))
          found.add(key);
    }
  return [...found];
}

export function outcomesOf({ chain, mainRecord }: Process, facts: ProjectFacts, walker: Walker): FoundOutcome[] {
  const { objects, stateFields } = facts;
  const lookupOf = (value: Extract<Value, { is: 'field' }>, piece: Piece): Act | null => {
    const rows = value.of === 'row' ? (value.rows ?? '') : '';
    return piece.acts.find((one) => one.rows !== null && one.rows === (piece.lookups.get(rows) ?? rows)) ?? null;
  };
  /** What the exported rows of a configuration object hold in the field a value comes from. */
  const cellsOf = (value: Value, act: Act, piece: Piece): Value[] | null => {
    const lookup = value.is === 'field' && value.of === 'row' ? lookupOf(value, piece) : null;
    if (lookup === null || value.is !== 'field') return null;
    const rows = rowsOfLookup(lookup, facts);
    if (rows === null) return null;
    const cells = rows.map((row) => facts.exports.value(row, value.path));
    return cells.includes(undefined) || act.effect === null
      ? null
      : [...new Set(cells)].map((cell) => literal(cell ?? ''));
  };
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

  const isSame = (path: string, one: string, other: string): boolean =>
    objects.same(mainRecord, path, one, other) !== false;
  /** Whether the chain can go on from a value of a field to another one. */
  const isFollowed = (set: Setting, value: string): boolean => {
    const { effect } = set.taken.act;
    if (effect === null) return false;
    const { path } = set.write;
    const name = canonical(path);
    const withValue = walker.withValue(set.taken.act, effect, name, value);
    // The walk behind a value is long in a chain through many triggers, so it is made only where something asks for it.
    let followers: ReadonlySet<Taken> | null = null;
    const behind = {
      has: (one: Taken): boolean => (followers ??= followersOf(set.taken, withValue)).has(one),
    };
    return sets.some((other) => {
      if (canonical(other.write.path) !== name) return false;
      // No condition of Apex is read, so nothing says that its code sets a value after this one and not instead of it.
      if (other.taken.act.shared > 0) return false;
      if (other.value.is === 'literal' && isSame(path, other.value.text, value)) return false;
      const next = other.taken;
      if (next.act.effect === null) return false;
      // The rows of a lookup that asks for the value say themselves whether one goes on from it.
      const asks = asksRowsFor(next, name);
      if (asks !== null) return asks.some((one) => one !== null && isSame(path, one, value));
      const known = beforeOf(next.act, name);
      if (known !== null) return known.some((one) => one !== null && isSame(path, one, value));
      // An act that sets itself off again chooses as it did before, unless its flow asks for what it has set.
      if (next.act === set.taken.act && !asksFor(next.piece, name)) return false;
      return behind.has(next);
    });
  };
  const takenIn = Map.groupBy(taken, ({ piece }) => piece.key);
  const linksOf = Map.groupBy(
    chain.links.filter(({ aside }) => !aside),
    ({ from }) => from,
  );
  /**
   * What the chain can go on with on the same record once an act has had its effect: the acts after it in its own flow,
   * those the effect sets off, and those behind them. `effect` has the one value that the question is about.
   */
  const followersOf = (first: Taken, effect: Effect): ReadonlySet<Taken> => {
    const found = new Set<Taken>();
    const open: Taken[] = [];
    const add = (one: Taken): void => {
      if (found.has(one)) return;
      found.add(one);
      // What an act does to another record says nothing of this one.
      const same = one.piece === first.piece ? first.act.record : 'record';
      if (one.act.record !== null && one.act.record === same) open.push(one);
    };
    for (const one of taken) if (isDoing(one) && walker.setsOff(effect, one.act, one.piece)) add(one);
    for (let next: Taken | undefined = first; next !== undefined; next = open.pop()) {
      const { act, piece } = next;
      for (const one of takenIn.get(piece.key) ?? [])
        if (act.record !== null && one.act.record === act.record && comesAfter(piece, act, one.act)) add(one);
      for (const { to, kind } of linksOf.get(act) ?? []) {
        for (const one of takenIn.get(to) ?? []) {
          if (one.piece.listener === null) add(one);
          // Behind another act, a step that is left to a user would be a guess on a guess.
          else if (next === first || kind === 'step-left-to-a-user' || act.effect === null || !isDoing(one)) continue;
          else if (walker.setsOffAtOnce(act.effect, one.act, one.piece)) add(one);
        }
      }
    }
    return found;
  };
  const isDoing = ({ act }: Taken): boolean => act.kind !== 'decision' && act.kind !== 'lookup';
  /** Whether anything in a piece asks for a field of the record that sets it off. */
  const asksFor = ({ acts }: Piece, name: string): boolean =>
    acts.some(
      ({ when, rules, tests }) =>
        [when, ...rules.map(({ condition }) => condition)].some((one) =>
          testedPaths(one).map(canonical).includes(name),
        ) ||
        tests.some(({ values }) =>
          values.some((one) => one.is === 'field' && one.of !== 'row' && canonical(one.path) === name),
        ),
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
    const { act } = set.taken;
    const tier = weakest(set.taken.tier, set.write.tier ?? 'confirmed');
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
      setOff: before?.setOff !== false && set.taken.depth > 0,
      places: [...(before?.places ?? []), ...(before?.places.includes(place) === true ? [] : [place])],
    });
  }
  return [...found.values()];
}
