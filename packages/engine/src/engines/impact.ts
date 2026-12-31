/**
 * The impact engine: what refers to a component, directly or through others (decision record 0044).
 *
 * The walk goes level by level. The first level holds what refers to the component, the second what refers to
 * the first, and so on. A component is found once, at the level where it is first met, so the chain that is
 * kept for it is a shortest one. Among the shortest chains the most certain one is kept, and among those the
 * first in an order that depends on keys and places only, never on a number of the database. The same snapshot
 * gives the same answer on every machine.
 *
 * A result holds one reference, the one it is found by, and not its whole chain: the other end of that
 * reference is a result too, one level nearer, and holds the next. An answer with all chains written out grows
 * with the number of results times their depth, which was 443 MB of JSON for the largest answer measured.
 *
 * Each level is one question to the graph for all its components together. A walk from a field that half of an
 * org refers to asks a handful of questions, not one per component.
 *
 * A flow runs its elements, so a walk takes a flow and its elements together (decision record 0066). What an
 * element refers to, its flow refers to: where the walk finds an element, it finds the flow beside it, by the
 * same reference, and goes on from the flow to what calls it. The other way round, where a walk of what a
 * component refers to finds a flow, it goes on from the elements of the flow.
 *
 * A method of Apex runs alone (decision record 0098). Where the walk finds a member of a class, it finds the class
 * beside it, by the same reference, and goes on from the member only: what refers to the class does not run the
 * member. Where a reference of the class's own reaches it later, the class takes that way, and the walk goes on from
 * it. Making an object of a class runs its initialisers, so the walk goes on from an initialiser to the constructors
 * of its class. Where a walk of what a component refers to finds a class, it goes on from all its members.
 */
import { EngineError } from '../core/errors.ts';
import {
  apexSignature,
  buildKey,
  canonicalType,
  foldName,
  isComponentKey,
  KNOWN_TYPES,
  parseKey,
  type ComponentKey,
} from '../core/keys.ts';
import {
  CONFIDENCE_TIERS,
  REFERENCE_KINDS,
  REFERENCE_ORIGINS,
  RESOLUTIONS,
  type ConfidenceTier,
  type Reference,
} from '../core/references.ts';
import { PERSON_ACCOUNT_OBJECTS } from '../extraction/model.ts';
import type { GraphComponent, GraphEdge, GraphLink, SnapshotGraph } from '../store/graph.ts';
import type { HiddenCode } from './warnings.ts';

/** A component as an answer names it. */
export interface ImpactComponent {
  readonly key: ComponentKey;
  /** The metadata type, as Salesforce names it. */
  readonly type: string;
  /** The name as the source spells it. `null` for a component the snapshot refers to and does not hold. */
  readonly name: string | null;
  /** The file that defines it. `null` for a component no file of the snapshot defines, such as a standard field. */
  readonly file: string | null;
  /**
   * Whether it is test code: a test class, a member of one, or a method marked as a test in another class (decision
   * record 0081).
   */
  readonly test: boolean;
}

/** One reference of a chain: the component it stands in, the component it names, and where it stands. */
export interface ImpactStep {
  readonly from: ComponentKey;
  readonly to: ComponentKey;
  readonly kind: Reference['kind'];
  readonly origin: Reference['origin'];
  readonly confidence: ConfidenceTier;
  readonly resolution: Reference['resolution'];
  /** The place of the reference. All three are `null` for a reference that Salesforce reported without a place. */
  readonly file: string | null;
  readonly line: number | null;
  readonly column: number | null;
}

/** A component the walk found. */
export interface ImpactResult extends ImpactComponent {
  /** How many references lie between it and the component that was asked about. `1`: it refers to it directly. */
  readonly depth: number;
  /** The weakest confidence among the references of the chain that leads to it. */
  readonly confidence: ConfidenceTier;
  /**
   * True where the chain that leads to it holds a reference of the kind `calls` that does not end at the start: on the
   * one chain the answer holds, the component reaches the one that was asked about through code it calls or starts,
   * directly or further along (decision record 0111). For what refers to a component, a call of the component, of
   * something it contains or of the rest of the start names it. For what a component refers to, the reference the
   * result is found by does not count: what the component calls, it names.
   */
  readonly viaCalls: boolean;
  /**
   * The reference the component is found by: the one at its end of a shortest chain of references between it
   * and the component that was asked about. For what refers to a component, `from` is this component and `to`
   * is one reference nearer. For what a component refers to, it is the other way round.
   *
   * A flow is found by a reference of one of its elements, so for a flow `from` can be that element, which is a
   * result too. In the same way, for a class `from` can be a member of it, and for a constructor an initialiser of
   * its class. For what a component refers to, the nearer end can be an element of a flow or a member of a class
   * that is a result of the depth before.
   *
   * The nearer end is a result of the depth before. At depth 1 it is the component that was asked about, or
   * something it contains, or the flow of an element that was asked about. Going from result to result gives
   * the whole chain.
   */
  readonly reference: ImpactStep;
}

/** A reference of an outgoing walk whose target has no key, so that no component stands for it. */
export interface ImpactUnresolved {
  readonly from: ComponentKey;
  /** The metadata type of the target, and the target as the source writes it. */
  readonly type: string;
  readonly name: string;
  readonly kind: Reference['kind'];
  readonly origin: Reference['origin'];
  readonly confidence: ConfidenceTier;
  readonly resolution: Reference['resolution'];
  readonly file: string | null;
  readonly line: number | null;
  readonly column: number | null;
  /** The depth a component with this name would have. */
  readonly depth: number;
}

export interface ImpactOptions {
  /** `incoming`: what refers to the component. `outgoing`: what the component refers to. Default: `incoming`. */
  readonly direction?: 'incoming' | 'outgoing' | undefined;
  /** How many references away from the component the walk goes at most. Default: as far as references lead. */
  readonly depth?: number | undefined;
  /** References less certain than this are not followed. Default: `possible`, which follows all of them. */
  readonly minConfidence?: ConfidenceTier | undefined;
  /**
   * True to keep, for what refers to a component, every way by which a level found a result (`ways`), which the
   * verdicts of a change read (decision record 0122). It reads the references of those ways once more.
   */
  readonly ways?: boolean | undefined;
}

/** A way by which the walk found a result: a reference of it to a component the level before found or started from. */
interface ImpactWay {
  readonly to: ComponentKey;
  readonly kind: GraphEdge['kind'];
  readonly via: string | null;
}

export interface ImpactWalk {
  /** How many components of the snapshot the component contains. The walk starts from them too. */
  readonly parts: number;
  /** The metadata types of the component and of the components of the snapshot it contains, sorted. */
  readonly startTypes: readonly string[];
  /**
   * For an outgoing walk: how many of the component and the results the snapshot refers to and does not hold,
   * such as a standard field. What they refer to is not known. Always 0 for an incoming walk: a component
   * that refers to something is held.
   */
  readonly notHeld: number;
  /**
   * The keys of what the walk starts from, sorted: the components asked about, what they contain, and for an
   * incoming walk from an element of a flow, the flow, and from an initialiser, the constructors of its class, or the
   * class where it declares none.
   */
  readonly start: readonly ComponentKey[];
  /**
   * The keys of what the start holds besides the components asked about and what they contain, sorted: for an
   * incoming walk from an element of a flow, the flow, and from an initialiser, the constructors of its class, or the
   * class where it declares none. Empty otherwise.
   */
  readonly brought: readonly ComponentKey[];
  /**
   * With the option `ways`, for what refers to a component: each way by which the level of a result that a reference
   * of its own found reached it, by the key of the result, one for each component and kind, sorted. Empty otherwise.
   */
  readonly ways: ReadonlyMap<ComponentKey, readonly ImpactWay[]>;
  /**
   * For an outgoing walk: the keys of the elements of the flows and of the members of the classes it found, which it
   * went on from, or would have gone on from beyond the depth of the answer, and which are no results, sorted. Always
   * empty for an incoming walk.
   */
  readonly through: readonly ComponentKey[];
  /** Sorted by depth, then by key. */
  readonly results: readonly ImpactResult[];
  /** Sorted by depth, then by the key they start from, then by place. Always empty for an incoming walk. */
  readonly unresolved: readonly ImpactUnresolved[];
  /** True if the walk stopped at the depth that was asked for and references lead further. */
  readonly beyondDepth: boolean;
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const typeOf = (key: ComponentKey): string => key.slice(0, key.indexOf(':'));
/** True for an element of a flow, which the key writes `Flow:<flow>#element:<name>`. */
const isElementOfFlow = (component: GraphComponent): boolean =>
  component.parentId !== null && typeOf(component.key) === 'Flow' && component.key.includes('#element:');
/** True for a flow, and not for an element of one. */
const isFlow = (component: GraphComponent): boolean => typeOf(component.key) === 'Flow' && !component.key.includes('#');
/** True for a key of Apex: a class or a trigger, or what is below one. */
const isApex = (key: ComponentKey): boolean => typeOf(key) === 'ApexClass' || typeOf(key) === 'ApexTrigger';
/**
 * The kind of the last part of a key of a member, such as `method` for `ApexClass:a#inner:b/method:c()`, or `null`
 * for a key without one.
 */
function memberKindOf(key: ComponentKey): string | null {
  const hash = key.indexOf('#');
  if (hash === -1) return null;
  const last = key.slice(Math.max(hash, key.lastIndexOf('/')) + 1);
  return last.slice(0, last.indexOf(':'));
}
/** True for a member of a class or a trigger, an inner class included (decision record 0084). */
const isMember = (component: GraphComponent): boolean => component.parentId !== null && isApex(component.key);
/** True for a class, an interface, an enum or a trigger, an inner one included: what holds members. */
const holdsMembers = (component: GraphComponent): boolean =>
  isApex(component.key) && [null, 'inner'].includes(memberKindOf(component.key));

/** A component of the graph, as an answer names it. */
export const impactComponent = (component: GraphComponent): ImpactComponent => ({
  key: component.key,
  type: typeOf(component.key),
  name: component.version?.name ?? null,
  file: component.version?.path ?? null,
  test: component.version?.attrs?.['test'] === true,
});

const placeOf = (edge: GraphEdge): Pick<ImpactStep, 'file' | 'line' | 'column'> => ({
  file: edge.location?.file ?? null,
  line: edge.location?.line ?? null,
  column: edge.location?.column ?? null,
});

/**
 * Orders two references between the same two components. Negative: `a` comes first. The more certain one
 * first, then one with a place before one without, then by where they stand and what they say.
 */
function compareEdges(a: GraphEdge, b: GraphEdge): number {
  return (
    CONFIDENCE_TIERS.indexOf(a.confidence) - CONFIDENCE_TIERS.indexOf(b.confidence) ||
    Number(a.location === undefined) - Number(b.location === undefined) ||
    compareText(a.location?.file ?? '', b.location?.file ?? '') ||
    (a.location?.line ?? 0) - (b.location?.line ?? 0) ||
    (a.location?.column ?? 0) - (b.location?.column ?? 0) ||
    REFERENCE_KINDS.indexOf(a.kind) - REFERENCE_KINDS.indexOf(b.kind) ||
    REFERENCE_ORIGINS.indexOf(a.origin) - REFERENCE_ORIGINS.indexOf(b.origin) ||
    RESOLUTIONS.indexOf(a.resolution) - RESOLUTIONS.indexOf(b.resolution) ||
    compareText(a.toNameRaw, b.toNameRaw)
  );
}

/** A component the walk has reached, and how. */
interface Reached {
  readonly depth: number;
  /** The weakest confidence on the way here, as its place in `CONFIDENCE_TIERS`. */
  readonly confidence: number;
  /** The reference that led here, and the id of the component at its other end, which is one level nearer. */
  readonly link: GraphLink | null;
  readonly near: number | null;
}

/** The best way to a component that a level has shown so far: the references that are equally good. */
interface Candidate {
  readonly confidence: number;
  readonly near: number;
  readonly links: GraphLink[];
}

/**
 * Walks the references of a snapshot from a component and everything it contains. Several components can be
 * asked about together, such as the overloads of a method: the walk starts from all of them.
 *
 * A component that is found is continued from itself, not from what it contains. What the start contains is
 * part of the start and never a result. A flow and its elements are taken together: for what refers to a
 * component, an element that is found brings its flow, which is a result beside it, and an element that is
 * asked about brings its flow into the start. For what a component refers to, a flow that is found brings its
 * elements, which are walked from and are no results.
 *
 * A member of a class runs alone. For what refers to a component, a member that is found brings the class it is
 * of, and the class around that for a member of an inner class: each is a result beside it, and the walk does not
 * go on from them, until a later level finds one by a reference of its own, which gives it that way and that depth.
 * An initialiser that is found brings the constructors of its class, which are results beside it and are walked
 * from, or where the class declares none, the class, which is walked from: a `new` of it calls the class. An
 * initialiser that is asked about brings them into the start. For what a component refers to, a class that is
 * found brings its members, which are walked from and are no results, as the elements of a flow.
 *
 * A level reads the two ends and the confidence of every reference it meets, which is enough to say what is
 * found and how certain the way to it is. The rest of a reference is read for the references that are kept,
 * and for those between which only their places can choose.
 */
export function walkImpact(
  graph: SnapshotGraph,
  asked: GraphComponent | readonly GraphComponent[],
  options: ImpactOptions = {},
): ImpactWalk {
  const incoming = options.direction !== 'outgoing';
  const weakest = options.minConfidence ?? 'possible';
  const limit = options.depth;
  const starts: readonly GraphComponent[] = 'id' in asked ? [asked] : asked;

  const reached = new Map<number, Reached>();
  const known = new Map<number, GraphComponent>();
  const origin: Reached = { depth: 0, confidence: 0, link: null, near: null };
  let frontier = [...new Set(starts.flatMap((start) => [start.id, ...graph.below(start.id)]))];
  for (const id of frontier) reached.set(id, origin);
  let parts = 0;
  const startIds = new Set(starts.map((start) => start.id));
  const startTypes = new Set(starts.map((start) => typeOf(start.key)));
  for (const component of graph.components(frontier)) {
    known.set(component.id, component);
    if (startIds.has(component.id) || component.version === null) continue;
    parts += 1;
    startTypes.add(typeOf(component.key));
  }
  // What calls the flow of an element runs the element. The flow is no part of the element, and no result.
  const brought: number[] = [];
  for (const start of starts) {
    if (incoming && isElementOfFlow(start) && start.parentId !== null && !reached.has(start.parentId)) {
      reached.set(start.parentId, origin);
      frontier.push(start.parentId);
      brought.push(start.parentId);
      for (const component of graph.components([start.parentId])) known.set(component.id, component);
    }
  }
  // What makes an object of a class runs its initialisers: the constructors of the class of an initialiser, or the
  // class where it declares none, are of the start too. They are no part of the initialiser, and no result.
  const classesOfInitialisers = new Set<number>();
  for (const start of starts) {
    if (incoming && isMember(start) && memberKindOf(start.key) === 'init' && start.parentId !== null) {
      classesOfInitialisers.add(start.parentId);
    }
  }
  if (classesOfInitialisers.size > 0) {
    const constructors = graph.partsOf([...classesOfInitialisers]).filter((part) => memberKindOf(part.key) === 'ctor');
    for (const at of classesOfInitialisers) {
      const own = constructors.filter((constructor) => constructor.parentId === at);
      for (const constructor of own) known.set(constructor.id, constructor);
      if (own.length === 0) for (const component of graph.components([at])) known.set(component.id, component);
      for (const id of own.length === 0 ? [at] : own.map((constructor) => constructor.id)) {
        if (reached.has(id)) continue;
        reached.set(id, origin);
        frontier.push(id);
        brought.push(id);
      }
    }
  }
  /**
   * The classes the walk found beside a member and does not go on from. A way the walk goes on with that reaches one
   * later gives it that way and that depth: a reference of its own, or an initialiser where it declares no
   * constructor. What refers to it is reached through that way, which the answer shows.
   */
  const beside = new Set<number>();
  /** Whether a level can give a component its way: one the walk has not reached, or a class found beside a member. */
  const open = (id: number): boolean => !reached.has(id) || beside.has(id);

  const componentOf = (id: number | null): GraphComponent => {
    const component = id === null ? undefined : known.get(id);
    if (component === undefined) throw new EngineError('INTERNAL', 'A reference names a component that is not there.');
    return component;
  };
  const keyOf = (id: number | null): ComponentKey => componentOf(id).key;
  const nameless: { link: GraphLink; depth: number }[] = [];
  let beyondDepth = false;
  const keepWays = incoming && options.ways === true;
  /** Every way by which its level found a component, with the option `ways`. */
  const waysOf = new Map<number, GraphLink[]>();

  /**
   * The flows of the elements a level found, which the level finds as well. A flow is found by the most certain
   * of its elements, and among those by the one whose key comes first, with the way and the reference of that
   * element. A flow that an earlier level found keeps its way. One that this level found by a reference of its
   * own keeps it, unless the way through an element is more certain. Gives the flows that are new to the walk.
   */
  const flowsOfElements = (level: readonly number[], depth: number): number[] => {
    const ways = new Map<number, { readonly element: ComponentKey; readonly how: Reached }>();
    for (const id of level) {
      const element = known.get(id);
      const how = reached.get(id);
      if (element === undefined || how === undefined || !isElementOfFlow(element)) continue;
      const flow = element.parentId;
      if (flow === null) continue;
      const before = reached.get(flow);
      if (before !== undefined && (before.depth < depth || before.confidence <= how.confidence)) continue;
      const best = ways.get(flow);
      if (
        best === undefined ||
        how.confidence < best.how.confidence ||
        (how.confidence === best.how.confidence && compareText(element.key, best.element) < 0)
      ) {
        ways.set(flow, { element: element.key, how });
      }
    }
    const added = [...ways.keys()].filter((flow) => !reached.has(flow));
    for (const [flow, { how }] of ways) reached.set(flow, how);
    for (const component of graph.components(added)) known.set(component.id, component);
    return added;
  };

  /**
   * The elements of the flows a level found. What they refer to, their flow refers to, so the next level walks
   * from them, with the depth and the confidence of their flow. They are no results.
   */
  const elementsOfFlows = (level: readonly number[], depth: number): number[] => {
    const flows = level.filter((id) => {
      const component = known.get(id);
      return component !== undefined && isFlow(component);
    });
    const added: number[] = [];
    for (const element of graph.partsOf(flows)) {
      const flow = element.parentId === null ? undefined : reached.get(element.parentId);
      if (flow === undefined || reached.has(element.id)) continue;
      reached.set(element.id, { depth, confidence: flow.confidence, link: null, near: element.parentId });
      known.set(element.id, element);
      added.push(element.id);
    }
    return added;
  };

  /**
   * The classes of the members a level found, which the level finds as well, and the constructors of the classes of
   * the initialisers it found. A class is found by the most certain of its members, and among those by the one whose
   * key comes first, with the way and the reference of that member. A class that is reached already keeps its way:
   * one found by a reference of its own at this level is walked from as any result. The classes are not walked from,
   * but for a class without a constructor of which an initialiser is found: it takes the way of the initialiser, as
   * a constructor would, also where it was found beside a member before. A constructor is found with the way of the
   * initialiser, and walked from. One that this level found by a reference of its own keeps it, unless the way of the
   * initialiser is more certain. Gives what the walk goes on from that it did not go on from yet.
   */
  const classesOfMembers = (level: readonly number[], depth: number): number[] => {
    interface Way {
      readonly member: ComponentKey;
      readonly how: Reached;
    }
    /** Whether a way through a member is better than another: more certain, then through the first member by key. */
    const better = (how: Reached, member: ComponentKey, than: Way | undefined): boolean =>
      than === undefined ||
      how.confidence < than.how.confidence ||
      (how.confidence === than.how.confidence && compareText(member, than.member) < 0);
    const best = (ways: Map<number, Way>, at: number, member: GraphComponent): void => {
      const how = reached.get(member.id);
      if (how === undefined || reached.has(at)) return;
      if (better(how, member.key, ways.get(at))) ways.set(at, { member: member.key, how });
    };
    const members: GraphComponent[] = [];
    for (const id of level) {
      const component = known.get(id);
      if (component !== undefined && isMember(component)) members.push(component);
    }
    const ways = new Map<number, Way>();
    // Up from each member, one class at a time: an inner class is a member of the class around it.
    let around = members.map((member) => ({ member, at: member.parentId }));
    while (around.length > 0) {
      const unknown = new Set<number>();
      for (const { at } of around) if (at !== null && !known.has(at)) unknown.add(at);
      for (const component of graph.components([...unknown])) known.set(component.id, component);
      const next: typeof around = [];
      for (const { member, at } of around) {
        const holder = at === null ? undefined : known.get(at);
        if (holder === undefined) continue;
        best(ways, holder.id, member);
        if (isMember(holder)) next.push({ member, at: holder.parentId });
      }
      around = next;
    }
    // Making an object of a class runs its initialisers, an instance initialiser each time and a static one the first
    // time the class is used: the walk goes on from its constructors, or from the class where it declares none.
    const initialisers = members.filter((member) => memberKindOf(member.key) === 'init');
    const ofInitialisers = new Set<number>();
    for (const { parentId } of initialisers) if (parentId !== null) ofInitialisers.add(parentId);
    const constructors = graph.partsOf([...ofInitialisers]).filter((part) => memberKindOf(part.key) === 'ctor');
    const made = new Map<number, Way>();
    const take = (at: number, initialiser: GraphComponent): void => {
      const how = reached.get(initialiser.id);
      const before = reached.get(at);
      if (how === undefined) return;
      // A way of an earlier level is nearer, and one of this level as certain is kept. A class found beside a member
      // is not walked from, and takes the way.
      if (before !== undefined && !beside.has(at) && (before.depth < depth || before.confidence <= how.confidence)) {
        return;
      }
      if (better(how, initialiser.key, made.get(at))) made.set(at, { member: initialiser.key, how });
    };
    for (const initialiser of initialisers) {
      const at = initialiser.parentId;
      if (at === null) continue;
      const own = constructors.filter((one) => one.parentId === at);
      for (const constructor of own) take(constructor.id, initialiser);
      if (own.length === 0) take(at, initialiser);
    }
    for (const at of made.keys()) ways.delete(at);
    const added = [...made.keys()].filter(open);
    for (const [id, { how }] of ways) {
      reached.set(id, how);
      beside.add(id);
    }
    for (const [id, { how }] of made) {
      reached.set(id, how);
      beside.delete(id);
    }
    for (const constructor of constructors) known.set(constructor.id, constructor);
    return added;
  };

  /**
   * The members of the classes a level found, at any depth: what they refer to, their class refers to, so the next
   * level walks from them, with the depth and the confidence of their class. They are no results.
   */
  const membersOfClasses = (level: readonly number[], depth: number): number[] => {
    let classes = level.filter((id) => {
      const component = known.get(id);
      return component !== undefined && holdsMembers(component);
    });
    const added: number[] = [];
    while (classes.length > 0) {
      const inner: number[] = [];
      for (const member of graph.partsOf(classes)) {
        const holder = member.parentId === null ? undefined : reached.get(member.parentId);
        if (holder === undefined || reached.has(member.id)) continue;
        reached.set(member.id, { depth, confidence: holder.confidence, link: null, near: member.parentId });
        known.set(member.id, member);
        added.push(member.id);
        if (holdsMembers(member)) inner.push(member.id);
      }
      classes = inner;
    }
    return added;
  };

  for (let depth = 1; frontier.length > 0; depth += 1) {
    const links = incoming ? graph.linksTo(frontier, weakest) : graph.linksFrom(frontier, weakest);
    const far = (link: GraphLink): number | null => (incoming ? link.fromId : link.toId);
    if (limit !== undefined && depth > limit) {
      beyondDepth = links.some((link) => {
        const id = far(link);
        return id === null || open(id);
      });
      break;
    }
    const found = new Map<number, Candidate>();
    const every = new Map<number, GraphLink[]>();
    for (const link of links) {
      const id = far(link);
      if (id === null) {
        nameless.push({ link, depth });
        continue;
      }
      if (!open(id)) continue;
      const near = incoming ? link.toId : link.fromId;
      const before = near === null ? undefined : reached.get(near);
      if (near === null || before === undefined) continue;
      if (keepWays) every.set(id, [...(every.get(id) ?? []), link]);
      const confidence = Math.max(before.confidence, CONFIDENCE_TIERS.indexOf(link.confidence));
      const best = found.get(id);
      // The most certain way first, then the one through the component whose key comes first.
      const order =
        best === undefined
          ? -1
          : confidence - best.confidence || (near === best.near ? 0 : compareText(keyOf(near), keyOf(best.near)));
      if (order < 0) found.set(id, { confidence, near, links: [link] });
      else if (order === 0) best?.links.push(link);
    }
    // Several references between the same two components that make the chain equally certain: the most
    // certain of them is kept, then the first by its place.
    const tied = [...found.values()].filter((candidate) => candidate.links.length > 1);
    const places = new Map<GraphLink, GraphEdge>();
    const details = graph.edges(tied.flatMap((candidate) => candidate.links));
    tied
      .flatMap((candidate) => candidate.links)
      .forEach((link, at) => {
        const edge = details[at];
        if (edge !== undefined) places.set(link, edge);
      });
    frontier = [...found.keys()];
    for (const [id, { confidence, near, links: equal }] of found) {
      let link = equal[0];
      for (const other of equal.slice(1)) {
        const [a, b] = [places.get(other), link === undefined ? undefined : places.get(link)];
        if (a !== undefined && b !== undefined && compareEdges(a, b) < 0) link = other;
      }
      reached.set(id, { depth, confidence, link: link ?? null, near });
      beside.delete(id);
      // A class found beside a member that a later level reaches by a reference of its own takes the ways of that level.
      const ways = every.get(id);
      if (ways !== undefined) waysOf.set(id, ways);
    }
    for (const component of graph.components(frontier)) known.set(component.id, component);
    if (incoming) {
      frontier.push(...flowsOfElements(frontier, depth));
      frontier.push(...classesOfMembers(frontier, depth));
    } else {
      frontier.push(...elementsOfFlows(frontier, depth), ...membersOfClasses(frontier, depth));
    }
  }

  // The rest of the references that are part of the answer, read once.
  const kept: GraphLink[] = [];
  for (const how of reached.values()) if (how.link !== null) kept.push(how.link);
  for (const { link } of nameless) kept.push(link);
  const edges = new Map<GraphLink, GraphEdge>();
  graph.edges(kept).forEach((edge, at) => {
    const link = kept[at];
    if (link !== undefined) edges.set(link, edge);
  });
  const edgeOf = (link: GraphLink): GraphEdge => {
    const edge = edges.get(link);
    if (edge === undefined) throw new EngineError('INTERNAL', 'A reference of the answer was not read.');
    return edge;
  };

  /**
   * Whether the chain from a component the walk reached holds a call (decision record 0111). For what refers to a
   * component, the chain from it to the start, without a call of the start itself. For what a component refers to,
   * the chain from the start to it, with the reference it was reached by: a result is reached through a call where the
   * nearer end of its own reference is. Each component is looked at once, up the nearer ends.
   */
  const throughCall = new Map<number, boolean>();
  const isCall = (how: Reached): boolean => how.link !== null && edgeOf(how.link).kind === 'calls';
  const ownCall = (how: Reached): boolean =>
    isCall(how) && (!incoming || (how.near !== null && reached.get(how.near) !== origin));
  const viaCall = (id: number | null): boolean => {
    const path: number[] = [];
    let at = id;
    let value = false;
    while (at !== null) {
      const memo = throughCall.get(at);
      if (memo !== undefined) {
        value = memo;
        break;
      }
      const how = reached.get(at);
      if (how === undefined || how === origin) break;
      path.push(at);
      if (ownCall(how)) {
        value = true;
        break;
      }
      at = how.near;
    }
    for (const one of path) throughCall.set(one, value);
    return value;
  };

  const stepOf = (edge: GraphEdge): ImpactStep => ({
    from: keyOf(edge.fromId),
    to: keyOf(edge.toId),
    kind: edge.kind,
    origin: edge.origin,
    confidence: edge.confidence,
    resolution: edge.resolution,
    ...placeOf(edge),
  });

  // The references of the ways, read once, and each way once for each component, kind and `via`.
  const waysLinks = [...waysOf.values()].flat();
  const waysEdges = graph.edges(waysLinks);
  const ways = new Map<ComponentKey, ImpactWay[]>();
  waysLinks.forEach((link, at) => {
    const edge = waysEdges[at];
    if (edge === undefined || edge.toId === null) return;
    const from = keyOf(link.fromId);
    const way = { to: keyOf(edge.toId), kind: edge.kind, via: edge.via };
    const listed = ways.get(from) ?? [];
    if (!listed.some((one) => one.to === way.to && one.kind === way.kind && one.via === way.via)) {
      ways.set(from, [...listed, way]);
    }
  });
  for (const list of ways.values()) {
    list.sort(
      (a, b) => compareText(a.to, b.to) || compareText(a.kind, b.kind) || compareText(a.via ?? '', b.via ?? ''),
    );
  }

  const results: ImpactResult[] = [];
  const begins: ComponentKey[] = [];
  const through: ComponentKey[] = [];
  let notHeld = incoming ? 0 : starts.filter((start) => start.version === null).length;
  for (const [id, how] of reached) {
    if (how === origin) begins.push(keyOf(id));
    else if (how.link === null) through.push(keyOf(id));
    if (how.link === null) continue;
    if (!incoming && componentOf(id).version === null) notHeld += 1;
    results.push({
      ...impactComponent(componentOf(id)),
      depth: how.depth,
      confidence: CONFIDENCE_TIERS[how.confidence] ?? 'possible',
      viaCalls: viaCall(incoming ? id : how.near),
      reference: stepOf(edgeOf(how.link)),
    });
  }
  results.sort((a, b) => a.depth - b.depth || compareText(a.key, b.key));

  const unresolved = nameless
    .map(({ link, depth }): ImpactUnresolved => {
      const edge = edgeOf(link);
      return {
        from: keyOf(edge.fromId),
        type: edge.toType,
        name: edge.toNameRaw,
        kind: edge.kind,
        origin: edge.origin,
        confidence: edge.confidence,
        resolution: edge.resolution,
        ...placeOf(edge),
        depth,
      };
    })
    .sort(
      (a, b) =>
        a.depth - b.depth ||
        compareText(a.from, b.from) ||
        compareText(a.file ?? '', b.file ?? '') ||
        (a.line ?? 0) - (b.line ?? 0) ||
        (a.column ?? 0) - (b.column ?? 0) ||
        compareText(a.name, b.name) ||
        compareText(a.kind, b.kind),
    );

  return {
    parts,
    startTypes: [...startTypes].sort(compareText),
    notHeld,
    start: begins.sort(compareText),
    brought: brought.map(keyOf).sort(compareText),
    ways,
    through: through.sort(compareText),
    results,
    unresolved,
    beyondDepth,
  };
}

/** The component a person named, and the other components its name alone fits. */
export interface FoundComponent {
  readonly component: GraphComponent;
  /**
   * The keys of the other components that the name fits, sorted, where it was a name alone that fits an object
   * and more, or a flow and its definition. Empty for a name that fits one component, and for a key or a type with
   * a name.
   */
  readonly sameName: readonly ComponentKey[];
  /**
   * The other methods of the same name of the class, or its other constructors, sorted by key, where a method or a
   * constructor was named without its parameters (decision record 0098): the answer is about all of them. Empty for
   * any other name.
   */
  readonly overloads: readonly GraphComponent[];
}

/**
 * The key of an element of a flow that is named after its flow, `Invoice_After_Save.Update_Account`, or `null`
 * for a name of another form. Neither the name of a flow nor that of an element can hold a dot.
 */
function elementKeyOf(name: string): ComponentKey | null {
  const parts = name.split('.');
  const [flow = '', element = ''] = parts;
  if (parts.length !== 2 || flow === '' || element === '') return null;
  try {
    return buildKey({ type: 'Flow', fullName: flow, subs: [{ kind: 'element', name: element }] });
  } catch {
    return null;
  }
}

/**
 * The key a text is, written in any case, or `null` for a text that is no key in any case:
 * `Flow:Invoice_After_Save#element:Update_Account` is the key `Flow:invoice_after_save#element:update_account`.
 */
function keyOfText(text: string): ComponentKey | null {
  const colon = text.indexOf(':');
  if (colon < 1) return null;
  try {
    // Folding writes the escape of a slash in a key in lower case, and a key writes it in upper case.
    const key = `${canonicalType(text.slice(0, colon))}:${foldName(text.slice(colon + 1)).replaceAll('%2f', '%2F')}`;
    return isComponentKey(key) ? key : null;
  } catch {
    return null;
  }
}

/** The types whose members a name can name, as `InvoicePricing.round`. */
const APEX_TYPES = ['ApexClass', 'ApexTrigger'] as const;

/**
 * The types of the parameters in a text such as `(List<Id>, Map<Id, String>)`, as written, or `null` for a text
 * that is not in parentheses. A comma between angle brackets is of a type.
 */
function parametersOf(text: string): string[] | null {
  if (!text.startsWith('(') || !text.endsWith(')')) return null;
  const inside = text.slice(1, -1);
  if (inside.trim() === '') return [];
  const parameters: string[] = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at < inside.length; at += 1) {
    const character = inside[at];
    if (character === '<') depth += 1;
    else if (character === '>') depth -= 1;
    else if (character === ',' && depth === 0) {
      parameters.push(inside.slice(from, at));
      from = at + 1;
    }
  }
  parameters.push(inside.slice(from));
  return parameters;
}

/**
 * A signature as it is compared: as `apexSignature` writes it, without the namespace `System` in front of a type, as
 * the key of a member has it (decision record 0084). `null` for types that are none.
 */
function signatureOf(parameters: readonly string[]): string | null {
  try {
    return apexSignature(parameters.map((one) => one.trim())).replace(/(?<=[(<,])system\./g, '');
  } catch {
    return null;
  }
}

/** The signature of a method or a constructor as its name writes it, `Batch.add(Result)`, or `null`. */
function signatureInName(component: GraphComponent): string | null {
  const name = component.version?.name;
  const open = name?.indexOf('(') ?? -1;
  const parameters = name === undefined || open === -1 ? null : parametersOf(name.slice(open));
  return parameters === null ? null : signatureOf(parameters);
}

/**
 * The members of a class or a trigger of the type that a name names: `InvoicePricing.round` names every
 * method of that name, `InvoicePricing.round(Integer)` one of them, `InvoiceNotifications.InvoiceNotifications` every
 * constructor, `InvoiceBatch.Result` an inner class and `InvoiceBatch.Result.add` a method of it. A property, a
 * variable or an inner class is named without parentheses. The types of a signature are compared as the key writes
 * them, and as the name of the member writes them: an inner type can be written without its class.
 */
function membersNamed(graph: SnapshotGraph, name: string, type: string): GraphComponent[] {
  const open = name.indexOf('(');
  const parameters = open === -1 ? null : parametersOf(name.slice(open));
  const path = (open === -1 ? name : name.slice(0, open)).split('.').map((part) => part.trim());
  const [top = '', ...rest] = path;
  const member = rest.pop();
  if (member === undefined || path.some((part) => part === '') || (open !== -1 && parameters === null)) return [];
  const wanted = parameters === null ? null : signatureOf(parameters);
  if (parameters !== null && wanted === null) return [];
  let holder: GraphComponent | undefined;
  try {
    holder = graph.find(buildKey({ type, fullName: top, subs: rest.map((inner) => ({ kind: 'inner', name: inner })) }));
  } catch {
    return [];
  }
  if (holder === undefined) return [];
  const own = foldName(member);
  // A constructor has the name of its class. A trigger has none.
  const isConstructor = own === foldName(path.at(-2) ?? '') && (type === 'ApexClass' || rest.length > 0);
  return graph.childrenOf(holder.id).filter((child) => {
    const kind = memberKindOf(child.key);
    const sub = parseKey(child.key).subs.at(-1)?.name ?? '';
    const signature = sub.slice(sub.indexOf('('));
    const fits = wanted === null || signature === wanted || signatureInName(child) === wanted;
    if (kind === 'method') return sub.slice(0, sub.indexOf('(')) === own && fits;
    if (kind === 'ctor') return isConstructor && fits;
    return parameters === null && (kind === 'prop' || kind === 'var' || kind === 'inner') && sub === own;
  });
}

/** A component a name fits, with the other overloads of the same method or constructor. */
interface NameFit {
  readonly type: string;
  readonly found: GraphComponent;
  readonly overloads: readonly GraphComponent[];
}

/** The members a name fits, with the methods of one name and the constructors each taken as one. */
function candidatesOfMembers(members: readonly GraphComponent[], type: string): NameFit[] {
  const groups = new Map<string, GraphComponent[]>();
  for (const member of [...members].sort((a, b) => compareText(a.key, b.key))) {
    const kind = memberKindOf(member.key);
    // The key of a method or a constructor without its signature: the overloads share it.
    const group = kind === 'method' || kind === 'ctor' ? member.key.slice(0, member.key.lastIndexOf('(')) : member.key;
    groups.set(group, [...(groups.get(group) ?? []), member]);
  }
  return [...groups.values()].flatMap(([found, ...overloads]) =>
    found === undefined ? [] : [{ type, found, overloads }],
  );
}

/**
 * Whether a key can hold a type. The Salesforce library has types that no key can hold, with a dot in their name such
 * as `CustomObject.PilotAIGeneratedDescriptionEnrichment`: the analysis makes no component of them, so a name alone
 * looks for none.
 */
function holdsKeys(type: string): boolean {
  try {
    canonicalType(type);
    return true;
  } catch {
    return false;
  }
}

/**
 * `Account.Level__pc`, also after `CustomField:`: a custom field of the contact as an account, a person account or a
 * business account shows it, which the snapshot holds as the field of the contact, `Contact.Level__c` (decision records
 * 0041, 0075 and 0218). The name of that field, or `null` for any other name.
 */
function contactFieldOf(text: string): string | null {
  const match = /^(?:customfield:)?(\w+)\.(\w+)__pc$/i.exec(text);
  const [, object, field] = match ?? [];
  return object === undefined || field === undefined || !PERSON_ACCOUNT_OBJECTS.has(foldName(object))
    ? null
    : `Contact.${field}__c`;
}

/**
 * Every component a name fits, as `findComponent` reads the name, sorted by key. A name with a type is looked for
 * in that type only, and a key is the component it names.
 */
function candidatesOf(graph: SnapshotGraph, text: string, types: readonly string[]): NameFit[] {
  const one = (found: GraphComponent | undefined): NameFit[] =>
    found === undefined ? [] : [{ type: typeOf(found.key), found, overloads: [] }];
  const key = keyOfText(text);
  const byKey = key === null ? undefined : graph.find(key);
  if (byKey !== undefined) return one(byKey);
  const colon = text.indexOf(':');
  if (colon !== -1) {
    // A type and a name. A type that is none is said by the error of the key.
    const name = text.slice(colon + 1);
    const typed = buildKey({ type: text.slice(0, colon), fullName: name });
    const element = typeOf(typed) === 'Flow' ? elementKeyOf(name) : null;
    const found = graph.find(typed) ?? (element === null ? undefined : graph.find(element));
    if (found !== undefined) return one(found);
    const type = typeOf(typed);
    return (APEX_TYPES as readonly string[]).includes(type)
      ? candidatesOfMembers(membersNamed(graph, name, type), type)
      : [];
  }
  const candidates: NameFit[] = [];
  for (const type of [...new Set([...types, ...KNOWN_TYPES])].filter(holdsKeys).sort(compareText)) {
    candidates.push(...one(graph.find(buildKey({ type, fullName: text }))));
  }
  const element = elementKeyOf(text);
  candidates.push(...one(element === null ? undefined : graph.find(element)));
  for (const type of APEX_TYPES) candidates.push(...candidatesOfMembers(membersNamed(graph, text, type), type));
  const byId = new Map(candidates.map((candidate) => [candidate.found.id, candidate]));
  return [...byId.values()].sort((a, b) => compareText(a.found.key, b.found.key));
}

/**
 * Finds the component a person names: by its key, by its type and name (`CustomField:Account.Industry`), or
 * by its name alone (`Account.Industry`). Case plays no part. An element of a flow is named after its flow,
 * `Invoice_After_Save.Update_Account`, alone or after `Flow:`. Written in lower case after `Flow:`, such a name
 * is also the key of a flow with a dot in its name, which no flow has: it is looked for as an element after that.
 * A member of a class is named after its class, `InvoicePricing.round`, alone or after `ApexClass:`, as
 * `membersNamed` says. A method named without its parameters is all its overloads, and so is a constructor
 * (decision record 0098).
 *
 * A custom field of the contact that an account shows as `Name__pc` is found by that name too, `Account.Name__pc`,
 * where the snapshot knows no component of that name itself (decision record 0218).
 *
 * A name alone is looked for in every type of `types` and in every type the engine knows by name. A name that
 * fits an object and other components means the object, and the others are named with it: the file of the
 * workflow rules of an object has the name of the object (decision record 0064). A name that fits a flow and its
 * definition and nothing else means the flow, and the definition is named with it (decision record 0082). Any
 * other name that fits several components is an error that lists them, and names each by its type and its name
 * where that names it alone, and else by its key: the engine does not choose.
 */
export function findComponent(graph: SnapshotGraph, named: string, types: readonly string[]): FoundComponent {
  const text = named.trim();
  const notFound = (): EngineError =>
    new EngineError('COMPONENT_NOT_FOUND', `The snapshot knows no component "${text}".`, {
      hint: 'Name a component by its name, such as Account.Industry or InvoicePricing.round, or by its type and name, such as CustomField:Account.Industry.',
      details: { component: text, snapshot: graph.snapshotId },
    });
  if (text === '') throw notFound();

  let candidates = candidatesOf(graph, text, types);
  const contact = candidates.length === 0 ? contactFieldOf(text) : null;
  if (contact !== null) candidates = candidatesOf(graph, `CustomField:${contact}`, types);
  const [first, second] = candidates;
  if (first === undefined) throw notFound();
  if (second === undefined) return { component: first.found, sameName: [], overloads: first.overloads };
  const keys = candidates.flatMap((one) => [one.found.key, ...one.overloads.map((overload) => overload.key)]);
  const others = (chosen: NameFit): ComponentKey[] => keys.filter((key) => key !== chosen.found.key).sort(compareText);
  if (!text.includes(':')) {
    const object = candidates.find((one) => one.type === 'CustomObject');
    if (object !== undefined) return { component: object.found, sameName: others(object), overloads: [] };
    // An org lists a definition of every flow under the name of the flow. A name that fits the two and nothing else
    // means the flow (decision record 0082).
    const flow = candidates.find((one) => isFlow(one.found));
    if (
      flow !== undefined &&
      candidates.length === 2 &&
      candidates.some((one) => typeOf(one.found.key) === 'FlowDefinition')
    ) {
      return { component: flow.found, sameName: others(flow), overloads: [] };
    }
  }
  // Each by its type and its name, where that names it alone, and else by its key: a method of a name that a
  // variable has too is named by its key.
  const shown = candidates.flatMap((candidate) => {
    const name = candidate.found.version?.name;
    const plain = candidate.overloads.length > 0 && name !== undefined ? name.slice(0, name.indexOf('(')) : name;
    const typed = plain === undefined ? null : `${candidate.type}:${plain}`;
    const alone = typed === null ? [] : candidatesOf(graph, typed, types);
    return alone.length === 1 && alone[0]?.found.id === candidate.found.id
      ? [typed ?? candidate.found.key]
      : [candidate.found.key, ...candidate.overloads.map((overload) => overload.key)];
  });
  throw new EngineError(
    'COMPONENT_AMBIGUOUS',
    `"${text}" names ${String(keys.length)} components: ${keys.join(', ')}.`,
    {
      hint: `Name the one you mean by its type and its name, or by its key: ${shown.join(', ')}.`,
      details: { component: text, snapshot: graph.snapshotId, candidates: keys },
    },
  );
}

/** A type of a snapshot with what the snapshot holds of it. */
export interface TypeCount {
  readonly type: string;
  readonly listed: number;
  readonly retrieved: number;
  readonly analysed: number;
  readonly listing: 'ok' | 'failed' | 'unlistable' | 'excluded';
}

/** A type that an answer does not cover, or covers in part. */
export interface ImpactGap {
  readonly type: string;
  /** How many components of the type the source says it has, and how many of them the snapshot holds. */
  readonly listed: number;
  readonly retrieved: number;
  /**
   * `failed`: the source refused to list the type. `unlistable`: Salesforce never lists it. `excluded`: the
   * configuration of the source leaves it out.
   */
  readonly listing: 'ok' | 'failed' | 'unlistable' | 'excluded';
  /**
   * Whether the analysis read the type in part (decision record 0101): what it read of a component of the type is in
   * the answer, and what it did not read is not. False for a type no analyser read, and for one that is read.
   */
  readonly readInPart: boolean;
}

/**
 * A component the org did not list, as the Dependency API of Salesforce names it, and the component of an answer that
 * Salesforce reports it to refer to (decision record 0226).
 */
export interface NotListedComponent {
  /** The type as the API writes it. */
  readonly type: string;
  /** The name as the API writes it, behind the prefix of its package where it has one. It is no key. */
  readonly name: string;
  /** The component of the answer, as a whole component: the class of a method. */
  readonly refersTo: ComponentKey;
}

/** What an answer does not cover. */
export interface ImpactGaps {
  /**
   * The types of the snapshot that no analyser read, and those the analysis read in part. A component of a type that
   * is not read can refer to anything, and no reference of it is in the answer. Of a component of a type that is read
   * in part, what is not read can name something, and no reference it makes is in the answer.
   */
  readonly notAnalysed: readonly ImpactGap[];
  /** The analysed types of which the snapshot holds less than the source has. */
  readonly partial: readonly ImpactGap[];
  /**
   * Errors of the reading that name no type: a file or a folder that could not be read. What is missing may
   * be of an analysed type.
   */
  readonly readErrors: number;
  /** Errors of the analysis: a file that could not be read or placed, or a component that could not be analysed. */
  readonly analysisErrors: number;
  /**
   * Warnings of the analysis: a name that was not read, a path that was not followed, a formula that was not
   * read as a whole, a part of a file that was not found. Each can hide a reference.
   */
  readonly analysisWarnings: number;
  /**
   * The components of managed packages whose code Salesforce hides, per type and sorted by it, where what they refer to
   * could be a reference of the answer. They are none of the warnings (decision record 0253).
   */
  readonly hiddenCode: readonly HiddenCode[];
  /**
   * For what a component refers to: how many of the component and the results the snapshot does not hold,
   * such as a standard field. What they refer to is not known. Always 0 for what refers to a component.
   */
  readonly notHeld: number;
  /**
   * For what refers to a component: the components that Salesforce reports to refer to a component of the answer and
   * that the org did not list, so that the snapshot does not hold them, sorted by type, name and target. They are no
   * results: nothing of them was read, and Salesforce may report only a part of what such a component refers to
   * (decision record 0226). Always none for what a component refers to.
   */
  readonly notListed: readonly NotListedComponent[];
  /**
   * For what refers to a component: the types, as the API writes them, of which Salesforce reports components the org
   * did not list, where the reading of the Dependency API does not show that it read every row of them. More such
   * components than `notListed` names may refer to a component of the answer (decision record 0226). Sorted. Always
   * none for what a component refers to.
   */
  readonly notListedCutOff: readonly string[];
}

/**
 * What an answer from a snapshot does not cover, from the counts per type and the issues of the snapshot.
 *
 * Whether a type was analysed is read from the snapshot, not from this version of the engine: a snapshot
 * that an older version analysed covers what that version read. `analysedTypes` are the types the analysis
 * of the snapshot read, and only they count as analysed: a class has analysed components, and is not among them
 * while the analysis reads only a part of it. A type among them counts as analysed also when the snapshot holds
 * nothing of it: if the source has components of it, they are missing from an answer that claims to cover the
 * type. `null` for an analysis that did not keep the list: the number of analysed components then decides alone.
 *
 * `unlisted` are the types of which the snapshot holds components that the source did not list. Such a type
 * counts as any other, also where the source listed nothing of it (decision record 0073): its counts are then 0.
 *
 * `ofPackages` counts per type the components of managed packages that the source listed and the snapshot does
 * not hold, where the answer does not count them: they make no type partial (decision record 0076).
 *
 * `readInPart` are the types the analysis read in part (decision record 0101). Such a type is among those that are
 * not analysed, where it is held, for `namingTypes` to narrow, and among those of which the snapshot holds less, as
 * an analysed type is: what is missing of it can refer through what is read of it as well.
 *
 * `notHeld` is 0 here. It is known from a walk.
 */
export function impactGaps(
  types: readonly TypeCount[],
  issues: {
    readonly read: number;
    readonly analysis: number;
    readonly analysisWarnings: number;
    readonly hiddenCode: readonly HiddenCode[];
  },
  analysedTypes: readonly string[] | null,
  unlisted: ReadonlySet<string> = new Set(),
  ofPackages: ReadonlyMap<string, number> = new Map(),
  readInPart: readonly string[] = [],
): ImpactGaps {
  const inPart = new Set(readInPart);
  const gap = ({ type, listed, retrieved, listing }: TypeCount): ImpactGap => ({
    type,
    listed,
    retrieved,
    listing,
    readInPart: inPart.has(type),
  });
  const sorted = [...types].sort((a, b) => compareText(a.type, b.type));
  const read = new Set(analysedTypes);
  const analysed = (type: TypeCount): boolean => (analysedTypes === null ? type.analysed > 0 : read.has(type.type));
  const held = (type: TypeCount): boolean => type.listed > 0 || type.retrieved > 0 || unlisted.has(type.type);
  return {
    notAnalysed: sorted
      .filter((type) => (inPart.has(type.type) || !analysed(type)) && (held(type) || type.listing !== 'ok'))
      .map(gap),
    partial: sorted
      .filter(
        (type) =>
          (analysed(type) || inPart.has(type.type)) &&
          (type.retrieved + (ofPackages.get(type.type) ?? 0) < type.listed ||
            type.listing === 'failed' ||
            type.listing === 'excluded'),
      )
      .map(gap),
    readErrors: issues.read,
    analysisErrors: issues.analysis,
    analysisWarnings: issues.analysisWarnings,
    hiddenCode: issues.hiddenCode,
    notHeld: 0,
    notListed: [],
    notListedCutOff: [],
  };
}

/** True if nothing is known that an answer could miss. */
export const coversEverything = (gaps: ImpactGaps): boolean =>
  gaps.notAnalysed.length === 0 &&
  gaps.partial.length === 0 &&
  gaps.readErrors === 0 &&
  gaps.analysisErrors === 0 &&
  gaps.analysisWarnings === 0 &&
  gaps.hiddenCode.length === 0 &&
  gaps.notHeld === 0 &&
  gaps.notListed.length === 0 &&
  gaps.notListedCutOff.length === 0;

/**
 * True if something of the source was not read that an answer claims to cover: components of an analysed
 * type, or a file or folder of which nothing says what it held. A type that is not analysed is named in the
 * answer and is not such a miss. A warning of the analysis does not make it true either, as it does not make
 * an analysis incomplete (decision record 0043), though the name it is about can be a reference the answer
 * lacks: `coversEverything` is false for it. A component the org did not list that Salesforce reports to refer to a
 * component of the answer is such a miss: it is of an analysed type, and the snapshot does not hold it (decision record
 * 0226). That Salesforce may report more of them is none, as a warning is none.
 */
export const mayMissSomething = (gaps: ImpactGaps): boolean =>
  gaps.partial.length > 0 || gaps.readErrors > 0 || gaps.analysisErrors > 0 || gaps.notListed.length > 0;
