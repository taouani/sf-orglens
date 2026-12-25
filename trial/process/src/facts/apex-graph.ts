/**
 * The way through Apex: from a trigger, or from a method that something outside Apex calls or Salesforce runs, over the
 * stored calls to every record it writes, every field it sets, every record it submits and every flow it starts.
 *
 * No condition is read, so a walk has no branch and holds everything the code can reach. It ends where methods call
 * each other, since a member is walked from once.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import type { ApexEffect, ApexFacts, ApexMember, ApexSubmit, ApexWrite, Call, ClassRole } from './apex.ts';
import { keyOf, nameIn, weakest, type Place, type RecordEvent } from './model.ts';
import type { ScreenFacts } from './pages.ts';

/** Where a walk through Apex can begin. */
export interface ApexStart {
  /** The trigger, or the method. For `page` and `component`, the page or the component itself. */
  readonly member: ComponentKey;
  /** Where the trigger, the method, the page or the component is declared. `null` where the snapshot shows no code of it. */
  readonly place: Place | null;
  /**
   * `trigger`: a record sets it off. `caller`: something outside Apex calls it. `open`: its class offers it. `page` and
   * `component`: a user opens it, and it runs the methods of `screen`.
   */
  readonly by: 'trigger' | 'caller' | 'open' | 'page' | 'component';
  /** The flows, components and pages that call it, as the snapshot stores them. */
  readonly callers: readonly Call[];
  /** What it is open as: to a caller outside the org, to a component, or to Salesforce, which runs it. */
  readonly as: readonly ClassRole[];
  /** Of a page or a component: the methods it runs, what it holds, what it writes with no Apex, and who can open it. */
  readonly screen?: ScreenFacts;
}

/** A platform event that the code publishes, with the triggers it sets off. The flows are found by `linksFrom`. */
export interface Published {
  readonly object: ComponentKey;
  readonly place: Place;
  readonly later: boolean;
  readonly triggers: readonly ComponentKey[];
}

interface Reached {
  readonly member: ComponentKey;
  /** The weakest tier of the calls that lead to it, and `probable` at most, as no condition on the way is read. */
  readonly tier: ConfidenceTier;
  /** Whether it runs later than the start: in a job that is queued or scheduled, or in a batch. */
  readonly later: boolean;
  /** The member it was reached from. `null` for the start. */
  readonly from: ComponentKey | null;
}

export interface ApexReach {
  readonly start: ComponentKey;
  readonly members: readonly Reached[];
  /**
   * The records it writes. The fields of an effect are those that any member on the way sets on a record of the object
   * that the effect can be about: none of a record with an id where it only creates, none of a new one where it does not.
   */
  readonly effects: readonly ApexEffect[];
  /** The platform events among the effects. Nothing keeps such a record: it only sets off what listens to it. */
  readonly published: readonly Published[];
  /** The fields set on records that nothing on the way is seen to store. */
  readonly unstored: readonly ApexWrite[];
  readonly submits: readonly (ApexSubmit & { readonly later: boolean })[];
  readonly flows: ApexMember['flows'];
  /** The instances handed to Salesforce of which the class is not known, where the walk ends. */
  readonly notFollowed: number;
}

/**
 * Every trigger that is active, every method that something outside Apex calls, and every method a class offers. After
 * them every page and component that no other holds and that runs a method or writes with no Apex: `reachFrom` takes
 * its key and walks from all its methods, those of what it holds too.
 */
export function startsOf({ triggers, callers, classes, declared, screens }: ApexFacts): ApexStart[] {
  const found = new Map<ComponentKey, { by: ApexStart['by']; callers: Call[]; as: Set<ClassRole> }>();
  const at = (member: ComponentKey, by: ApexStart['by']): { callers: Call[]; as: Set<ClassRole> } => {
    const known = found.get(member) ?? { by, callers: [], as: new Set<ClassRole>() };
    found.set(member, known);
    return known;
  };
  for (const { component, active } of triggers) if (active) at(component, 'trigger');
  // A call that names only the class, as a page does, starts at no method: `pages.ts` says which methods a page runs.
  for (const call of callers) if (call.to.includes('#')) at(call.to, 'caller').callers.push(call);
  for (const { test, open } of classes.values()) {
    if (!test) for (const { method, as } of open) at(method, 'open').as.add(as);
  }
  const opened = [...screens.values()].flatMap((screen): ApexStart[] =>
    screen.outermost && screen.methods.length + screen.direct.length > 0
      ? [{ member: screen.key, place: screen.place, by: screen.kind, callers: [], as: [], screen }]
      : [],
  );
  return [
    ...[...found].map(([member, { by, callers: calling, as }]) => ({
      member,
      place: declared.get(member) ?? null,
      by,
      callers: calling,
      as: [...as],
    })),
    ...opened,
  ];
}

const ownerOf = (field: ComponentKey): ComponentKey | null => keyOf('CustomObject', nameIn(field).split('.')[0] ?? '');
const creates = (events: readonly RecordEvent[]): boolean => events.includes('create');

/** Everything Apex reaches from a trigger or a method, or from the methods that a page or a component runs. */
export function reachFrom(apex: ApexFacts, start: ComponentKey): ApexReach {
  const { members, classes, triggers } = apex;
  const reached = new Map<ComponentKey, Reached>();
  let notFollowed = 0;
  const screen = apex.screens.get(start);
  const queue: Reached[] =
    screen === undefined
      ? [{ member: start, tier: 'probable', later: false, from: null }]
      : screen.methods.map(({ method, tier }) => ({
          member: method,
          tier: weakest(tier, 'probable'),
          later: false,
          from: null,
        }));
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const { member, tier, later } = next;
    // A member that runs at once and was reached as one that runs later is walked from again, once.
    const known = reached.get(member);
    if (known !== undefined && (!known.later || later)) continue;
    reached.set(member, next);
    const said = members.get(member);
    const go = (to: ComponentKey, by: ConfidenceTier, isLater: boolean): void => {
      queue.push({ member: to, tier: weakest(tier, by), later: later || isLater, from: member });
    };
    for (const call of said?.calls ?? []) {
      go(call.to, call.tier, false);
      // Making an instance also runs the start values of the variables of its class, and its initialisers.
      const made = call.via === 'new' ? (call.to.replace(/[#/]ctor:[^/]*$/, '') as ComponentKey) : null;
      for (const one of made === null ? [] : (classes.get(made)?.initialisers ?? [])) go(one, call.tier, false);
    }
    for (const { to } of said?.handsOn ?? []) {
      // Salesforce runs these methods of the instance, which no stored call shows.
      const run = to === null ? [] : (classes.get(to)?.open ?? []);
      if (run.length === 0) notFollowed += 1;
      for (const { method, as } of run) {
        if (as === 'queueable' || as === 'batch' || as === 'schedulable') go(method, 'probable', true);
      }
    }
  }

  const all = [...reached.values()];
  const trigger = triggers.find(({ component }) => component === start) ?? null;
  const writes = all.flatMap((one) => (members.get(one.member)?.writes ?? []).map((write) => ({ ...one, write })));
  const stored = new Set<ApexWrite>();
  /** The members that store records of an object themselves. */
  const storing = new Set(
    all.flatMap(({ member }) =>
      (members.get(member)?.effects ?? []).map(({ object }) => `${member} ${String(object)}`),
    ),
  );
  const fieldsOf = (
    from: ComponentKey,
    object: ComponentKey | null,
    events: readonly RecordEvent[],
    later: boolean,
  ): ApexWrite[] => {
    const fit = writes.filter(({ write, later: isLater }) => {
      // What a job does later is not part of a save that came before it, nor the other way round.
      if (ownerOf(write.field) !== object || isLater !== later) return false;
      const isNew = write.record === 'made';
      const isOld = write.record === 'stored' || write.record === 'trigger';
      return !((isNew && !creates(events)) || (isOld && events.length === 1 && creates(events)));
    });
    // A member that sets fields of a record it made or read itself stores that record, and not what others set.
    const ownRecord = fit.filter(({ member, write }) => member === from && /^(made|stored)$/.test(write.record));
    const taken = (
      ownRecord.length > 0
        ? ownRecord
        : fit.filter(
            ({ member, write }) =>
              member === from || !/^(made|stored)$/.test(write.record) || !storing.has(`${member} ${String(object)}`),
          )
    ).map(({ write }) => write);
    for (const one of taken) stored.add(one);
    return taken;
  };
  const effects: ApexEffect[] = [];
  const ofNoObject: ApexEffect[] = [];
  for (const { member, tier, later } of all) {
    for (const effect of members.get(member)?.effects ?? []) {
      const moved = { ...effect, later, tier: weakest(effect.tier, tier) };
      if (effect.object === null) ofNoObject.push(moved);
      else effects.push({ ...moved, fields: fieldsOf(member, effect.object, effect.events, later) });
    }
  }
  // A trigger sets fields of its own records before they are stored, with no statement that saves them.
  const own = writes.filter(
    ({ write, later }) =>
      !later && trigger?.runs.includes('before') === true && ownerOf(write.field) === trigger.object,
  );
  const before = own.flatMap(({ write }) => (write.record === 'made' || write.record === 'stored' ? [] : [write]));
  const [first] = before;
  if (trigger !== null && first?.place !== undefined) {
    for (const one of before) stored.add(one);
    effects.push({
      from: start,
      place: first.place,
      by: 'apex',
      object: trigger.object,
      published: false,
      events: trigger.events.filter((one) => one === 'create' || one === 'update'),
      save: 'before',
      fields: before,
      complete: false,
      ofTrigger: true,
      when: trigger.condition,
      before: new Map(),
      later: false,
      reevaluates: false,
      // Only a record that the code takes from `Trigger.new` itself is surely one of the trigger.
      tier: before.every(({ record }) => record === 'trigger') ? 'probable' : 'possible',
    });
  }
  // A statement that stores records of no known object, as a unit of work does, may store what was set elsewhere.
  const loose = writes.flatMap(({ write }) => (stored.has(write) ? [] : [write]));
  const [wrapper] = ofNoObject;
  if (wrapper !== undefined) {
    const events = [...new Set(ofNoObject.flatMap((one) => one.events))];
    for (const object of new Set(loose.map(({ field }) => ownerOf(field)))) {
      if (object === null) continue;
      const fields = fieldsOf(wrapper.from, object, events, wrapper.later);
      if (fields.length > 0) effects.push({ ...wrapper, object, events, fields, tier: 'possible' });
    }
    if (loose.length === 0) effects.push(...ofNoObject);
  }
  const published = effects.flatMap(({ object, published: is, place, later }): Published[] =>
    is && object !== null
      ? [
          {
            object,
            place,
            later,
            triggers: triggers.flatMap((one) => (one.active && one.object === object ? [one.component] : [])),
          },
        ]
      : [],
  );
  return {
    start,
    members: all,
    effects,
    published,
    unstored: writes.flatMap(({ write }) => (stored.has(write) ? [] : [write])),
    submits: all.flatMap(({ member, later }) =>
      (members.get(member)?.submits ?? []).map((one) => ({
        ...one,
        // The records of the trigger are of its object, in whatever method they are submitted.
        object: one.ofTrigger && one.object === null ? (trigger?.object ?? null) : one.object,
        later,
      })),
    ),
    flows: all.flatMap(({ member }) => members.get(member)?.flows ?? []),
    notFollowed,
  };
}
