/**
 * The way through Apex: from a trigger, or from a method that something outside Apex calls or Salesforce runs, over the
 * stored calls to every record it writes, every field it sets, every record it submits and every flow it starts.
 *
 * No condition is read, so a walk has no branch and holds everything the code can reach. It ends where methods call
 * each other, since a member is walked from once.
 */
import { parentKey, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import {
  linesOf,
  type ApexEffect,
  type ApexFacts,
  type ApexMember,
  type ApexSubmit,
  type ApexWrite,
  type Call,
  type ClassRole,
} from './apex.ts';
import { byTurn, dealOut, partsOf, placeOf, turnOfWrite, type Node, type SaveIn } from './apex-saves.ts';
import { open } from './conditions.ts';
import { keyOf, nameIn, weakest, type Place } from './model.ts';
import type { ScreenFacts } from './pages.ts';

/** What Salesforce runs of an instance that it is handed. */
const RUN_LATER: ReadonlySet<ClassRole> = new Set(['queueable', 'batch', 'schedulable']);

/** Where a walk through Apex can begin. */
export interface ApexStart {
  /** The trigger, or the method. For `page` and `component`, the page or the component itself. */
  readonly member: ComponentKey;
  /** The class whose instance runs the method, where that is not the one that declares it: a job below a base class. */
  readonly of: ComponentKey | null;
  /** Where the trigger, the method, the page or the component is declared. `null` where the snapshot shows no code of it. */
  readonly place: Place | null;
  /**
   * `trigger`: a record sets it off. `caller`: something outside Apex calls it. `open`: its class offers it. `page` and
   * `component`: a user opens it, and it runs the methods of `screen`. `name`: code of the starts `from` makes an
   * instance of its class by a name that no code writes out, and calls the method of it.
   */
  readonly by: 'trigger' | 'caller' | 'open' | 'page' | 'component' | 'name';
  /** The flows, components and pages that call it, as the snapshot stores them. */
  readonly callers: readonly Call[];
  /** What it is open as: to a caller outside the org, to a component, or to Salesforce, which runs it. */
  readonly as: readonly ClassRole[];
  /** Of a page or a component: the methods it runs, what it holds, what it writes with no Apex, and who can open it. */
  readonly screen?: ScreenFacts;
  readonly from?: readonly ApexStart[];
}

/** A platform event that the code publishes, with the triggers it sets off. The flows are found by `linksFrom`. */
interface Published {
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
  /** The records it writes, each save with the fields that `dealOut` gives it. */
  readonly effects: readonly ApexEffect[];
  /** The platform events among the effects. Nothing keeps such a record: it only sets off what listens to it. */
  readonly published: readonly Published[];
  /** The fields set on records that nothing on the way is seen to store. */
  readonly unstored: readonly ApexWrite[];
  readonly submits: readonly (ApexSubmit & { readonly later: boolean })[];
  readonly flows: ApexMember['flows'];
  /** The instances handed to Salesforce of which the class is not known, where the walk ends. */
  readonly notFollowed: number;
  /** The calls of a method that other classes override, where no instance of any of them is seen, so none is followed. */
  readonly noOverride: readonly Place[];
  /**
   * The methods of `noOverride` that can run all the same, each with the class: the walk comes by a `Type.forName`, so
   * the instance is made by a name that data holds, such as that of a trigger handler in a row of a configuration object.
   */
  readonly byName: readonly Pick<ApexStart, 'member' | 'of'>[];
}

/**
 * Every trigger that is active, every method that something outside Apex calls, and every method a class offers. After
 * them every page and component that no other holds and that runs a method or writes with no Apex: `reachFrom` takes
 * its key and walks from all its methods, those of what it holds too. The last are the classes that any of these makes
 * by a name.
 */
export function startsOf(apex: ApexFacts): ApexStart[] {
  const starts = writtenStarts(apex);
  const named = new Map<string, ApexStart & { readonly from: ApexStart[] }>();
  // A class made by a name can make others in the same way, so the list grows while it is read.
  for (const from of starts) {
    for (const { member, of } of reachFrom(apex, from.member, from.of).byName) {
      const name = `${member} ${String(of)}`;
      const known = named.get(name);
      if (known !== undefined) {
        known.from.push(from);
        continue;
      }
      const start = {
        member,
        of,
        place: apex.declared.get(member) ?? null,
        by: 'name' as const,
        callers: [],
        as: [],
        from: [from],
      };
      named.set(name, start);
      // One that is a start in any case is walked from already.
      if (!starts.some((one) => one.member === member && one.of === of)) starts.push(start);
    }
  }
  return starts;
}

function writtenStarts({ triggers, callers, classes, declared, screens }: ApexFacts): ApexStart[] {
  type Found = Pick<ApexStart, 'member' | 'of' | 'by'> & { readonly callers: Call[]; readonly as: Set<ClassRole> };
  const found = new Map<string, Found>();
  const at = (member: ComponentKey, by: ApexStart['by'], of: ComponentKey | null = null): Found => {
    const name = of === null ? member : `${member} ${of}`;
    const known = found.get(name) ?? { member, of, by, callers: [], as: new Set<ClassRole>() };
    found.set(name, known);
    return known;
  };
  for (const { component, active } of triggers) if (active) at(component, 'trigger');
  // A call that names only the class, as a page does, starts at no method: `pages.ts` says which methods a page runs.
  for (const call of callers) if (call.to.includes('#')) at(call.to, 'caller').callers.push(call);
  for (const { key, test, abstract, open } of classes.values()) {
    if (test) continue;
    for (const { method, as } of open) {
      // Salesforce runs a job of a class that it can make an instance of, and not of the base class with the method.
      if (abstract && RUN_LATER.has(as)) continue;
      at(method, 'open', parentKey(method) === key ? null : key).as.add(as);
    }
  }
  const opened = [...screens.values()].flatMap((screen): ApexStart[] =>
    screen.outermost && screen.methods.length + screen.direct.length > 0
      ? [{ member: screen.key, of: null, place: screen.place, by: screen.kind, callers: [], as: [], screen }]
      : [],
  );
  return [
    ...[...found.values()].map(({ member, of, by, callers: calling, as }) => ({
      member,
      of,
      place: declared.get(member) ?? null,
      by,
      callers: calling,
      as: [...as],
    })),
    ...opened,
  ];
}

const ownerOf = (field: ComponentKey): ComponentKey | null => keyOf('CustomObject', nameIn(field).split('.')[0] ?? '');
/** A member on the way, as the walk builds it. */
interface OpenNode extends Node, Reached {
  readonly next: Node['next'][number][];
}

const REACHES = new WeakMap<ApexFacts, Map<string, ApexReach>>();

/**
 * Everything Apex reaches from a trigger or a method, or from the methods that a page or a component runs. `of` is the
 * class whose instance runs the method, where a class above it declares that. Each walk is made once.
 */
export function reachFrom(apex: ApexFacts, start: ComponentKey, of: ComponentKey | null = null): ApexReach {
  const known = REACHES.get(apex) ?? new Map<string, ApexReach>();
  REACHES.set(apex, known);
  const name = `${start} ${of ?? ''}`;
  let reach = known.get(name);
  if (reach === undefined) known.set(name, (reach = walkFrom(apex, start, of)));
  return reach;
}

const INNER = new WeakMap<ApexFacts, ReadonlyMap<ComponentKey, readonly ComponentKey[]>>();

/** The classes that stand in another one, by that one. They are gathered once: many walks ask for them. */
function innerClasses(apex: ApexFacts, of: ComponentKey): readonly ComponentKey[] {
  let known = INNER.get(apex);
  if (known === undefined) {
    const found = new Map<ComponentKey, ComponentKey[]>();
    for (const key of apex.classes.keys()) {
      const parent = parentKey(key);
      if (parent === undefined) continue;
      const beside = found.get(parent);
      if (beside === undefined) found.set(parent, [key]);
      else beside.push(key);
    }
    INNER.set(apex, (known = found));
  }
  return known.get(of) ?? [];
}

/**
 * The members on the way from a start. A call that can run the method of any class that overrides it goes on only into
 * those of which the walk made an instance: a handler calls `run` of its base class, which calls `this.after`, and the
 * stored calls lead from there to the method of every handler of the project. An instance is made with `new`, handed to
 * Salesforce, or made of a class that the code names as a type. An instance made later in the walk than the call counts
 * too, since the order of work is not read.
 */
function membersFrom(
  apex: ApexFacts,
  start: ComponentKey,
  of: ComponentKey | null,
): Pick<ApexReach, 'notFollowed' | 'noOverride' | 'byName'> & { readonly nodes: readonly OpenNode[] } {
  const { members, classes, supertypes } = apex;
  const nodes = new Map<string, OpenNode>();
  const queue: OpenNode[] = [];
  const made = new Set<ComponentKey>();
  const named = new Set<ComponentKey>();
  const waiting = new Set<{
    readonly node: OpenNode;
    readonly call: Call;
    readonly runsFor: readonly ComponentKey[];
  }>();
  const jobs: { readonly node: OpenNode; readonly to: ComponentKey }[] = [];
  const touched = new Set<string>();
  let isByName = false;
  let notFollowed = 0;

  const enter = (
    member: ComponentKey,
    by: ConfidenceTier,
    from: OpenNode | null,
    isLater = false,
    { hands = [], gets = [] }: Pick<Call, 'hands' | 'gets'> = {},
  ): OpenNode => {
    const later = isLater || from?.later === true;
    const name = `${later ? 'later' : 'now'} ${member}`;
    let node = nodes.get(name);
    if (node === undefined) {
      node = {
        member,
        tier: weakest(from?.tier ?? 'probable', by),
        later,
        from: from?.member ?? null,
        gives: members.get(member)?.gives ?? [],
        next: [],
      };
      nodes.set(name, node);
      queue.push(node);
    }
    // What a job does later is no part of the save that came before it.
    if (from?.later === later) from.next.push({ to: node, hands, gets });
    return node;
  };
  /** The start values and the initialisers of a class run once something of it does. */
  const touch = (one: ComponentKey | undefined, from: OpenNode): void => {
    const name = `${String(from.later)} ${String(one)}`;
    if (one === undefined || touched.has(name)) return;
    touched.add(name);
    for (const each of classes.get(one)?.initialisers ?? []) if (members.has(each)) enter(each, 'confirmed', from);
  };
  const make = (one: ComponentKey, from: OpenNode): void => {
    made.add(one);
    for (const each of linesOf(supertypes, one)) touch(each, from);
  };
  /** Salesforce runs these methods of an instance, which no stored call shows. */
  const run = (one: ComponentKey, from: OpenNode): boolean => {
    const own = (classes.get(one)?.open ?? []).filter(({ as }) => RUN_LATER.has(as));
    for (const { method } of own) enter(method, 'probable', from, true);
    return own.length > 0;
  };

  const screen = apex.screens.get(start);
  if (screen === undefined) {
    const first = enter(start, 'confirmed', null);
    const own = of ?? parentKey(start);
    if (own !== undefined) make(own, first);
  } else {
    // The constructors run when the page opens, before any of its methods.
    for (const one of screen.opens) {
      const node = members.has(one.member) ? enter(one.member, 'probable', null) : null;
      made.add(one.of);
      if (node !== null) touch(one.of, node);
    }
    for (const { method, tier } of screen.methods) {
      const node = enter(method, tier, null);
      const own = parentKey(method);
      if (own !== undefined) make(own, node);
    }
  }
  for (;;) {
    for (let node = queue.shift(); node !== undefined; node = queue.shift()) {
      const said = members.get(node.member);
      touch(parentKey(node.member), node);
      for (const one of said?.uses ?? []) {
        touch(parentKey(one), node);
        // The code of a property runs where it is read or set.
        if (one.includes('property:') && members.has(one)) enter(one, 'confirmed', node);
      }
      for (const one of said?.named ?? []) {
        named.add(one);
        make(one, node);
      }
      if (said?.byName === true) isByName = true;
      for (const call of said?.calls ?? []) {
        // A constructor makes an instance of its class, and so does `new` of a class that declares none.
        if (call.via === 'new') make(/[#/]ctor:/.test(call.to) ? (parentKey(call.to) ?? call.to) : call.to, node);
        if (call.runsFor === undefined) enter(call.to, call.tier, node, false, call);
        else waiting.add({ node, call, runsFor: call.runsFor });
      }
      for (const { to } of said?.handsOn ?? []) {
        if (to === null || !run(to, node)) notFollowed += 1;
        if (to === null) continue;
        if (classes.get(to)?.abstract !== true) make(to, node);
        jobs.push({ node, to });
      }
    }
    // Code that puts the name of a class together makes one of a class it was given, or one that stands in that.
    if (isByName) for (const one of named) for (const inner of innerClasses(apex, one)) made.add(inner);
    for (const { node, to } of jobs)
      for (const one of made) if (one !== to && linesOf(supertypes, one).includes(to)) run(one, node);
    for (const one of waiting) {
      if (!one.runsFor.some((each) => made.has(each))) continue;
      waiting.delete(one);
      enter(one.call.to, one.call.tier, one.node, false, one.call);
    }
    if (queue.length === 0) break;
  }

  // A call that names a method of a class of which no instance is seen can run any override, and none was followed.
  const noOverride = new Map<string, Place>();
  const byName = new Map<string, Pick<ApexStart, 'member' | 'of'>>();
  for (const { node, call } of waiting) {
    const method = methodIn(call.to);
    const beside = (members.get(node.member)?.calls ?? []).filter(
      ({ to, place, runsFor }) =>
        runsFor === undefined && place.line === call.place.line && methodIn(to) === method && to !== call.to,
    );
    const isKnown = beside.some(({ to }) => {
      const base = parentKey(to);
      return base !== undefined && [...made].some((one) => linesOf(supertypes, one).includes(base));
    });
    if (isKnown) continue;
    noOverride.set(`${call.place.component} ${String(call.place.line)} ${method}`, call.place);
    for (const one of isByName ? (call.runsFor ?? []) : []) {
      if (classes.get(one)?.test !== false || classes.get(one)?.abstract !== false) continue;
      byName.set(`${call.to} ${one}`, { member: call.to, of: parentKey(call.to) === one ? null : one });
    }
  }
  return {
    nodes: [...nodes.values()],
    notFollowed,
    noOverride: [...noOverride.values()],
    byName: [...byName.values()],
  };
}

/** The name of a method with its parameters, as an override has it too. */
const methodIn = (key: ComponentKey): string => /method:[^#]*$/.exec(key)?.[0] ?? '';

function walkFrom(apex: ApexFacts, start: ComponentKey, of: ComponentKey | null): ApexReach {
  const { members, triggers, supertypes } = apex;
  const { nodes, notFollowed, noOverride, byName } = membersFrom(apex, start, of);
  const trigger = triggers.find(({ component }) => component === start) ?? null;
  const runsBefore = trigger?.runs.includes('before') === true;
  /** What some members do that also runs later. One that runs at once does it there too. */
  const atOnce = new Set(nodes.flatMap(({ member, later }) => (later ? [] : [member])));
  const each = nodes.filter(({ member, later }) => !later || !atOnce.has(member));

  const writes = byTurn(
    nodes.flatMap((node) =>
      (members.get(node.member)?.writes ?? []).map((write) => {
        const object = ownerOf(write.field);
        // A trigger sets fields of its own records before they are stored, with no statement that saves them.
        const isStored =
          runsBefore &&
          !node.later &&
          object === trigger.object &&
          write.record !== 'made' &&
          write.record !== 'stored';
        return { node, write, object, isStored };
      }),
    ),
    ({ node, write }) => `${String(node.later)} ${turnOfWrite(write)}`,
  );
  const page = apex.screens.get(start)?.object ?? null;
  const saves = byTurn(
    nodes.flatMap((node): SaveIn[] => {
      const said = members.get(node.member);
      return [
        ...(said?.effects ?? []).map((effect) => ({ node, effect })),
        ...(said?.savesOfPage ?? []).map((one) => ({ node, effect: saveOfPage(node.member, page, one) })),
      ];
    }),
    ({ node, effect }) =>
      [String(node.later), placeOf(effect.place), String(effect.object), effect.events.join('+')].join(' '),
  );
  const isRelated = (one: ComponentKey, other: ComponentKey): boolean =>
    linesOf(supertypes, one).includes(other) || linesOf(supertypes, other).includes(one);
  const dealt = dealOut(
    nodes,
    // A record of `Trigger.new` is stored by the save that goes on.
    writes.filter(({ isStored, write }) => !isStored || write.record !== 'trigger'),
    saves,
    isRelated,
  );
  const tierOf = new Map<Node, ConfidenceTier>(nodes.map((node) => [node, node.tier]));
  const effects: ApexEffect[] = [];
  const known = new Set<string>();
  for (const save of saves) {
    const { node, effect } = save;
    const fields = dealt.get(save) ?? [];
    const moved = { ...effect, later: node.later, fields, tier: weakest(effect.tier, tierOf.get(node) ?? 'possible') };
    // A save of no known object is one of each object whose fields it holds, and says so only where it is in the member
    // that sets them all.
    const isOwn = fields.every(({ place }) => place?.component === node.member);
    const found: ApexEffect[] =
      effect.object !== null || fields.length === 0
        ? [moved]
        : [...Map.groupBy(fields, ({ field }) => ownerOf(field))].flatMap(([object, all]) =>
            partsOf(effect.events, all).map((part) => ({
              ...moved,
              ...part,
              object,
              tier: isOwn ? moved.tier : ('possible' as const),
            })),
          );
    for (const one of found) {
      const turns = one.fields.map(turnOfWrite);
      const at = placeOf(one.place);
      const name = [at, String(one.object), one.events.join('+')].join(' ');
      // What runs at once and later as well is told a second time only for the fields that it holds only then.
      const isTold = known.has(one.object === null ? at : name) && turns.every((turn) => known.has(`${name} ${turn}`));
      if (one.later && isTold) continue;
      known.add(at).add(name);
      for (const turn of turns) known.add(`${name} ${turn}`);
      effects.push(one);
    }
  }
  const before = writes.flatMap(({ write, isStored }) => (isStored ? [write] : []));
  const [first] = before;
  if (trigger !== null && first?.place !== undefined) {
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
      spot: null,
      records: ['trigger'],
    });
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
  const stored = new Set([...dealt.values()].flat().map(turnOfWrite));
  for (const one of before) stored.add(turnOfWrite(one));
  const unstored = new Map(
    writes.flatMap(({ write }) => (stored.has(turnOfWrite(write)) ? [] : [[turnOfWrite(write), write] as const])),
  );
  return {
    start,
    members: each.map(({ member, tier, later, from }) => ({ member, tier, later, from })),
    effects,
    published,
    unstored: [...unstored.values()],
    submits: each.flatMap(({ member, later }) =>
      (members.get(member)?.submits ?? []).map((one) => ({
        ...one,
        // The records of the trigger are of its object, in whatever method they are submitted.
        object: one.ofTrigger && one.object === null ? (trigger?.object ?? null) : one.object,
        later,
      })),
    ),
    flows: each.flatMap(({ member }) => members.get(member)?.flows ?? []),
    notFollowed,
    noOverride,
    byName,
  };
}

/**
 * What a class behind a page saves through the standard controller: the record that the page is open on. The object is
 * that of the page, which a walk from one method alone does not know.
 */
const saveOfPage = (
  from: ComponentKey,
  object: ComponentKey | null,
  { action, place, spot }: ApexMember['savesOfPage'][number],
): ApexEffect => ({
  from,
  place,
  by: 'apex',
  object,
  published: false,
  events: action === 'delete' ? ['delete'] : ['update'],
  save: 'own',
  fields: [],
  complete: false,
  ofTrigger: false,
  when: open('Apex'),
  before: new Map(),
  later: false,
  reevaluates: false,
  tier: 'probable',
  spot,
  records: [],
});
