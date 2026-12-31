/**
 * What refers to the changes between two commits of a repository (decision record 0120).
 *
 * The workspace takes a snapshot of the source at each commit. This module holds the two against each other, as
 * `orglens compare` does, and asks for each change what refers to it, as `orglens impact` asks it for one component: a
 * removed component in the snapshot of the first commit, any other in that of the second, or in the latest snapshot of
 * another source, such as the org the repository tracks, where that snapshot holds it. A removed component is judged
 * on its delete, and a field whose type changed on that change (decision record 0123).
 */
import { buildKey, foldName, parseKey, type ComponentKey, type SubComponent } from '../core/keys.ts';
import {
  FIELD_TYPES,
  VERDICTS,
  type ImpactChange,
  type Naming,
  type SecondCommit,
  type Verdict,
} from '../engines/rules.ts';
import { PERSON_ACCOUNT_OBJECTS } from '../extraction/model.ts';
import { sqlGraph, type GraphReference, type SnapshotGraph } from '../store/graph.ts';
import type { Store } from '../store/open.ts';
import { readIssuesOf, snapshotTree } from '../store/snapshots.ts';
import {
  compareOf,
  type ComparedSnapshot,
  type ComparisonAccess,
  type ComparisonNotRead,
  type ComparisonReport,
} from './compare.ts';
import { analysedSnapshot, impactOf, type ImpactQuery, type ImpactReport } from './impact.ts';

/**
 * The types whose name the analysis keeps as a reference where the snapshot does not define them: a field and an
 * object, which code, formulas and flows name, stay a reference without a key or one by a guessed key (decision record
 * 0123). Of any other type, such as a class whose method a call names, nothing may be left. A removed component of
 * which a result is found to name nothing any more is of these types, with all it contains.
 */
const NAMES_LEFT_UNRESOLVED: ReadonlySet<string> = new Set(['CustomField', 'CustomObject']);

/** The types whose code the second commit is read for, where it no longer names a member (decision record 0153). */
const APEX_TYPES: ReadonlySet<string> = new Set(['ApexClass', 'ApexTrigger']);

/** The kinds of the members of a class whose removal the second commit is read for (decision record 0153). */
const MEMBER_KINDS: ReadonlySet<string> = new Set(['method', 'ctor', 'prop', 'var']);

/** The number of parameters of the signature of a method or a constructor as a key holds it: `(list<id>,decimal)`. */
function arityOf(signature: string): number {
  const inner = signature.slice(signature.indexOf('(') + 1, signature.lastIndexOf(')'));
  if (inner === '') return 0;
  let depth = 0;
  let count = 1;
  for (const character of inner) {
    if (character === '<') depth += 1;
    else if (character === '>') depth -= 1;
    else if (character === ',' && depth === 0) count += 1;
  }
  return count;
}

/** A member of a class as the second commit is read for it: its class, its kind, and its name and arity. */
interface Member {
  readonly holder: ComponentKey;
  readonly kind: SubComponent['kind'];
  /** Folded. The name of a method, a variable or a property, or `null` for a constructor. */
  readonly name: string | null;
  /** The number of parameters of a method or a constructor, or `null` for a variable or a property. */
  readonly arity: number | null;
}

/** The member a key names, or `undefined` where it is no method, constructor, variable or property of Apex. */
function memberOf(key: ComponentKey): Member | undefined {
  const { type, name, subs } = parseKey(key);
  const last = subs.at(-1);
  if ((type !== 'ApexClass' && type !== 'ApexTrigger') || last === undefined || !MEMBER_KINDS.has(last.kind)) {
    return undefined;
  }
  const holder = buildKey({ type, fullName: name, subs: subs.slice(0, -1) });
  if (last.kind === 'ctor') return { holder, kind: last.kind, name: null, arity: arityOf(last.name) };
  if (last.kind === 'method') {
    return { holder, kind: last.kind, name: last.name.slice(0, last.name.indexOf('(')), arity: arityOf(last.name) };
  }
  return { holder, kind: last.kind, name: last.name, arity: null };
}

/** The kinds of member that can take the place of one of a kind: a variable and a property are read alike. */
const sameFamily = (one: SubComponent['kind'], other: SubComponent['kind']): boolean =>
  one === other || ((one === 'prop' || one === 'var') && (other === 'prop' || other === 'var'));

/**
 * What the second commit does to a result about a removed member of a class whose class it still holds (decision
 * record 0153). The second commit is read from the result and all it holds:
 *
 * - `still` where a reference calls the member by the class and its name (records 0089 and 0143), or is a call that
 *   the class, a class inside it or a class that extends it does not declare, of the name of the method, or of a
 *   constructor, with as many arguments (record 0152), unless what the class extends or implements can give it;
 * - `cannot-tell` where such a call is of a class that the snapshot does not hold all it extends or implements of;
 * - `by-name` where a reference points at a member of the class of the same kind and name: a method of the name, a
 *   constructor, or a variable or a property of the name;
 * - otherwise, for one that the second commit changes, `no-more` for a method or a constructor. For a variable or a
 *   property, of which a name the class does not declare leaves at most a reference to the class (record 0200), which
 *   this does not read, `no-more` where no file of the result holds the name as a word any more, and `cannot-tell`
 *   where one does. `still` for one that it leaves as it was.
 */
function memberNaming(
  head: SnapshotGraph,
  member: Member,
  differs: ReadonlySet<ComponentKey>,
  mentions: (paths: readonly string[], name: string) => boolean,
): (result: ComponentKey) => Naming {
  // The classes that extend the class of the member, or implement it, at any depth, which a call of it can be made on:
  // an abstract class that implements an interface need not declare its methods.
  const within = new Map<string, boolean>();
  const isWithin = (key: string): boolean => {
    if (key === member.holder || key.startsWith(`${member.holder}#`) || key.startsWith(`${member.holder}/`))
      return true;
    const known = within.get(key);
    if (known !== undefined) return known;
    within.set(key, false);
    const found = head.find(key as ComponentKey);
    const supers =
      found === undefined
        ? []
        : head
            .referencesFrom(found.id)
            .filter((one) => (one.kind === 'extends' || one.kind === 'implements') && one.to !== null)
            .map((one) => one.to as string);
    const answer = supers.some(isWithin);
    within.set(key, answer);
    return answer;
  };
  /** Whether a reference is a call of the member that the class no longer declares, and whether it is so for sure. */
  const missing = (reference: GraphReference): 'sure' | 'maybe' | undefined => {
    if (reference.kind !== 'calls') return undefined;
    const attrs = reference.attrs ?? {};
    const method = typeof attrs['method'] === 'string' ? foldName(attrs['method']) : null;
    // A call by the name of the class of a method it does not declare (records 0089 and 0143).
    if (reference.to === member.holder && member.name !== null && member.kind === 'method' && method === member.name) {
      return 'sure';
    }
    const cls = attrs['class'];
    if (reference.to !== null || typeof cls !== 'string' || !isWithin(cls)) return undefined;
    if (attrs['arguments'] !== member.arity) return undefined;
    if (member.kind === 'method' ? method !== member.name : member.kind !== 'ctor' || method !== null) return undefined;
    return attrs['outside'] === true ? 'maybe' : 'sure';
  };
  /** Whether a reference points at a member of the class of the same kind and name. */
  const sameName = (reference: GraphReference): boolean => {
    if (reference.to === null) return false;
    const other = memberOf(reference.to);
    return other?.holder === member.holder && sameFamily(other.kind, member.kind) && other.name === member.name;
  };
  return (result) => {
    const held = head.find(result);
    if (held === undefined || held.version === null) return 'still';
    const from = [held.id, ...head.below(held.id)];
    const references = from.flatMap((id) => head.referencesFrom(id));
    const calls = references.map(missing);
    if (calls.includes('sure')) return 'still';
    if (calls.includes('maybe')) return 'cannot-tell';
    if (references.some(sameName)) return 'by-name';
    const components = head.components(from);
    if (!components.some((one) => differs.has(one.key))) return 'still';
    // Only Apex leaves a call of a member a class does not declare: a reader of another type, such as an Aura component
    // that names a method in its JavaScript, gives nothing for it, so a change of it shows nothing.
    if (!APEX_TYPES.has(parseKey(result).type)) return 'still';
    if (member.kind === 'method' || member.kind === 'ctor' || member.name === null) return 'no-more';
    const paths = [...new Set(components.flatMap((one) => (one.version?.path ? [one.version.path] : [])))];
    return paths.length > 0 && !mentions(paths, member.name) ? 'no-more' : 'cannot-tell';
  };
}

/** The question about the changes between two commits. */
export interface ChangesQuery extends Pick<ImpactQuery, 'depth' | 'minConfidence' | 'packages' | 'limit'> {
  /** The commit the changes start from: a branch, a tag or the id of a commit. */
  readonly base: string;
  /** The commit the changes lead to. */
  readonly head: string;
  /**
   * Another source, such as the org the repository tracks: each change its latest snapshot holds is asked about there,
   * so that the answer holds what refers to it in that source. A change it does not hold is asked about as without it.
   */
  readonly in?: string | undefined;
}

/** A change between the two commits, and what refers to it. */
export interface ChangeImpact {
  readonly key: ComponentKey;
  /** The metadata type, as Salesforce names it. For a member of a class, the type of the class. */
  readonly type: string;
  /** `added`: the second commit defines it, the first not. `removed`: the other way round. */
  readonly change: 'added' | 'removed' | 'changed';
  /**
   * For a member of a class or a trigger or an element of a flow whose own lines or block differ (decision record 0119):
   * the component of the comparison it is part of, which is listed before it. `null` for a component of the comparison.
   */
  readonly partOf: ComponentKey | null;
  /**
   * False for a component that differs only through its parts: its members or elements, listed after it, or the
   * entries of a file of labels or workflow rules, which are changes of their own (decision record 0118). It is not
   * asked about, and they are. True for any other component, and for a member or an element.
   */
  readonly itself: boolean;
  /**
   * The snapshot the change is asked about in: that of the first commit (`base`) for one that is removed, that of the
   * second (`head`) for any other, or that of the source of `in` where it holds the change. `null` where it is not
   * asked about.
   */
  readonly askedIn: 'base' | 'head' | 'in' | null;
  /**
   * What refers to it there, as `orglens impact <key>` answers it: for a component with all it contains. `null` where
   * it is not asked about. A removed component is judged on its delete, and a field whose type differs between the
   * commits on that change, as `orglens impact <key> --change` judges it (`answer.change`). Any other is not judged.
   */
  readonly answer: ImpactReport | null;
}

/** What refers to the changes between two commits of a repository. */
export interface ChangesReport {
  /** The snapshot of the first commit. */
  readonly base: ComparedSnapshot;
  /** The snapshot of the second commit. */
  readonly head: ComparedSnapshot;
  /** The snapshot of the source of `in`. `null` without one. */
  readonly in: ImpactReport['snapshot'] | null;
  /**
   * False where the comparison may miss a change: a snapshot is partial, files or components of it cannot be placed,
   * or an analysis had errors (`orglens compare`).
   */
  readonly comparisonComplete: boolean;
  /**
   * The org or the sandbox that the source tracks, where the source has `org_definitions` and there was no snapshot of
   * that org to take definitions from, so that both commits were analysed from their own files alone (decision record
   * 0254). `null` otherwise.
   */
  readonly definitionsNotFound: string | null;
  /**
   * Every component that the second commit adds, removes or changes, sorted by key, each followed by its members and
   * elements that differ. A component that is the same is none, also where it holds references on one side only.
   */
  readonly changes: readonly ChangeImpact[];
  readonly counts: {
    /** The components the second commit adds, removes and changes, without their members and elements. */
    readonly added: number;
    readonly removed: number;
    readonly changed: number;
    /** The members and elements that differ. */
    readonly parts: number;
    /** The changes that are asked about. */
    readonly asked: number;
    /** The components among the results the answers list, each once. Those `limit` leaves out are not counted. */
    readonly results: number;
    /**
     * How many results of the answers that are judged have each verdict, answer by answer: a component that two answers
     * judge counts twice. Those `limit` leaves out are counted, those of packages an answer leaves out are not.
     */
    readonly verdicts: Readonly<Record<Verdict, number>>;
  };
  /** The components one snapshot holds and the other did not read, which are not compared (`orglens compare`). */
  readonly notRead: readonly ComparisonNotRead[];
  /** The components the source resolves that cannot be given a key, and so are not compared. */
  readonly notCompared: ComparisonReport['notCompared'];
  /**
   * The access the second commit gives and the first does not, and the other way round: for each profile, permission
   * set and muting permission set, the grants and the user permissions, and for each permission set group, the sets it
   * holds (decision record 0132). No user is named.
   */
  readonly access: ComparisonAccess;
  /** True where the comparison is complete, nothing is left out of it, and every answer is complete. */
  readonly complete: boolean;
  /**
   * True where something of the source may be missing that the answer claims to cover: the comparison is not complete,
   * or an answer may miss something (`ImpactReport.mayMiss`).
   */
  readonly mayMiss: boolean;
}

/** The snapshots the changes are asked about in. */
export interface ChangeSnapshots {
  /** The source of the two commits, and the numbers of their snapshots. */
  readonly source: string;
  readonly base: number;
  readonly head: number;
  /** The source of `in` and the number of its latest snapshot, or `null`. */
  readonly in: { readonly source: string; readonly snapshot: number } | null;
}

/** The source of an org that the analysis of a repository found no snapshot of to take definitions from, or `null`. */
function definitionsNotFound(store: Store, snapshotId: number): string | null {
  const source = readIssuesOf(store, snapshotId, 'ORG_DEFINITIONS_NOT_FOUND')[0]?.details?.['source'];
  return typeof source === 'string' ? source : null;
}

/**
 * The keys a field can have besides its own where no file defines it: a custom field of the contact as a person account
 * shows it, and the two parts of a geolocation field. Only what an org said of an object holds them so (decision
 * record 0254).
 */
function otherKeysOf(key: ComponentKey): ComponentKey[] {
  const { type, name } = parseKey(key);
  const [object = '', field = ''] = name.split('.');
  if (type !== 'CustomField' || !field.endsWith('__c')) return [];
  const own = field.slice(0, -1);
  return [
    ...(object === 'contact' ? [...PERSON_ACCOUNT_OBJECTS].map((one) => `${one}.${own.slice(0, -2)}__pc`) : []),
    ...['latitude__s', 'longitude__s'].map((part) => `${object}.${own}${part}`),
  ].map((fullName) => buildKey({ type, fullName }));
}

/** Holds the snapshots of two commits against each other, and asks for each change what refers to it. Reads only. */
export async function changesOf(store: Store, snapshots: ChangeSnapshots, query: ChangesQuery): Promise<ChangesReport> {
  const { source } = snapshots;
  const comparison = await compareOf(
    store,
    { source, snapshot: snapshots.base },
    { source, snapshot: snapshots.head },
    { access: true },
  );
  const other = snapshots.in === null ? null : analysedSnapshot(store, snapshots.in.source, snapshots.in.snapshot);
  const otherGraph = other === null ? null : sqlGraph(store, other.snapshot.id);
  // The other source is asked where its snapshot holds the change, and not where it only knows it, as a component that
  // one of its components refers to.
  const where = (key: ComponentKey, change: ChangeImpact['change']): 'base' | 'head' | 'in' => {
    if ((otherGraph?.find(key)?.version ?? null) !== null) return 'in';
    return change === 'removed' ? 'base' : 'head';
  };
  // What a change is judged on (decision record 0123): a removed component on its delete, and a field whose file gives
  // it another type in each commit on that change, with the type it had. A type the rules do not know is not judged.
  const baseGraph = sqlGraph(store, snapshots.base);
  const headGraph = sqlGraph(store, snapshots.head);
  const typeIn = (graph: typeof baseGraph, key: ComponentKey): string | null => {
    const type = graph.find(key)?.version?.attrs?.['type'];
    return typeof type === 'string' ? type : null;
  };
  const judgedOn = (
    key: ComponentKey,
    change: ChangeImpact['change'],
  ): { readonly change: ImpactChange; readonly typeBefore?: string } | null => {
    if (change === 'removed') return { change: { kind: 'delete' } };
    if (change !== 'changed' || parseKey(key).type !== 'CustomField') return null;
    const before = typeIn(baseGraph, key);
    const after = typeIn(headGraph, key);
    if (before === null || after === null || before === after) return null;
    if (!FIELD_TYPES.some((type) => type === after)) return null;
    return { change: { kind: 'type', to: after }, typeBefore: before };
  };
  // What the second commit does to a result besides the change it is judged on (decision record 0123). A result the
  // first commit holds and the second does not goes with the change. One that the second commit leaves as it was, with
  // all it holds, still names what the change takes away: a reference to what no longer is may be read otherwise, or
  // not at all, as where a flow compares a text with the name of a record type. One the second commit changes may still
  // name it where a reference of it, or of what it holds, points at the component or at what it contains, however
  // certain, or could not be given a key and is of the type of one of them or ends with the name of the component. Only
  // a name of a field or an object is known to leave such a reference where the second commit no longer defines it: a
  // call of a method or a use of a class the snapshot does not hold leaves none. So only a result of a removed field or
  // object that contains nothing else can be found to name it no more, and any other is taken to name it still.
  const differs = new Set<ComponentKey>();
  for (const component of comparison.components) {
    if (component.change !== 'same') differs.add(component.key);
    for (const part of component.parts) differs.add(part.key);
  }
  const lastName = (name: string): string => (name.split(/[.:/]/u).at(-1) ?? name).toLowerCase();
  const holds = (graph: typeof baseGraph, result: ComponentKey): boolean =>
    (graph.find(result)?.version ?? null) !== null;
  const removes = (result: ComponentKey): boolean => holds(baseGraph, result) && !holds(headGraph, result);
  // Whether a file of the second snapshot holds a name as a word, in any case, as Apex reads names. A file the
  // snapshot does not hold, or that is no text, may hold it.
  let headTree: ReturnType<typeof snapshotTree> | undefined;
  let headFiles: ReadonlySet<string> | undefined;
  const texts = new Map<string, string | null>();
  const mentions = (paths: readonly string[], name: string): boolean => {
    headTree ??= snapshotTree(store, snapshots.head);
    headFiles ??= new Set(headTree.files);
    const [tree, files] = [headTree, headFiles];
    // Only the characters of the syntax of a pattern are escaped: in a pattern of Unicode, any other escape is an error.
    const word = new RegExp(`(?<![A-Za-z0-9_])${name.replace(/[$()*+.?[\\\]^{|}]/gu, '\\$&')}(?![A-Za-z0-9_])`, 'iu');
    return paths.some((path) => {
      if (!texts.has(path)) {
        try {
          texts.set(path, files.has(path) ? new TextDecoder('utf-8', { fatal: true }).decode(tree.read(path)) : null);
        } catch {
          texts.set(path, null);
        }
      }
      const text = texts.get(path) ?? null;
      return text === null || word.test(text);
    });
  };
  const secondCommit = (key: ComponentKey): SecondCommit => {
    // A removed member of a class that the second commit still holds (decision record 0153).
    const member = memberOf(key);
    if (member !== undefined && holds(headGraph, member.holder)) {
      return { removes, naming: memberNaming(headGraph, member, differs, mentions) };
    }
    const known = baseGraph.find(key) ?? headGraph.find(key);
    const ids = known === undefined ? [] : [known.id, ...baseGraph.below(known.id)];
    const types = new Set([parseKey(key).type, ...baseGraph.components(ids).map((one) => parseKey(one.key).type)]);
    const traced = [...types].every((type) => NAMES_LEFT_UNRESOLVED.has(type));
    const name = lastName(parseKey(key).name);
    const others = baseGraph
      .components(ids)
      .flatMap((one) => otherKeysOf(one.key))
      .flatMap((one) => headGraph.find(one)?.id ?? []);
    const naming = new Set(headGraph.linksTo([...ids, ...others]).map((link) => link.fromId));
    const mayName = (result: ComponentKey): boolean => {
      if (!traced) return true;
      const held = headGraph.find(result);
      if (held === undefined || held.version === null) return true;
      const from = [held.id, ...headGraph.below(held.id)];
      if (!headGraph.components(from).some((one) => differs.has(one.key))) return true;
      if (from.some((id) => naming.has(id))) return true;
      const unkeyed = headGraph.linksFrom(from).filter((link) => link.toId === null);
      return headGraph.edges(unkeyed).some((edge) => types.has(edge.toType) || lastName(edge.toNameRaw) === name);
    };
    return { removes, naming: (result) => (mayName(result) ? 'still' : 'no-more') };
  };
  const ask = (key: ComponentKey, at: 'base' | 'head' | 'in', change: ChangeImpact['change']): ImpactReport => {
    const judged = judgedOn(key, change);
    return impactOf(
      store,
      at === 'in' && snapshots.in !== null ? snapshots.in.source : source,
      key,
      {
        snapshot: at === 'base' ? snapshots.base : at === 'head' ? snapshots.head : snapshots.in?.snapshot,
        depth: query.depth,
        minConfidence: query.minConfidence,
        packages: query.packages,
        limit: query.limit,
        change: judged?.change,
      },
      judged === null
        ? {}
        : { ...(judged.typeBefore === undefined ? {} : { typeBefore: judged.typeBefore }), second: secondCommit(key) },
    );
  };
  const asked = (key: ComponentKey, change: ChangeImpact['change']): Pick<ChangeImpact, 'askedIn' | 'answer'> => {
    const at = where(key, change);
    return { askedIn: at, answer: ask(key, at, change) };
  };

  const changes: ChangeImpact[] = [];
  for (const component of comparison.components) {
    const { key, type, change } = component;
    if (change === 'same') continue;
    changes.push({
      key,
      type,
      change,
      partOf: null,
      itself: component.itself,
      ...(component.itself ? asked(key, change) : { askedIn: null, answer: null }),
    });
    // A part inside the file of labels or of workflow rules is a component of the comparison of its own (decision
    // record 0118). A member or an element is not, and is asked about here.
    for (const part of component.parts) {
      if (!part.key.includes('#')) continue;
      changes.push({
        key: part.key,
        type: parseKey(part.key).type,
        change: part.change,
        partOf: key,
        itself: true,
        ...asked(part.key, part.change),
      });
    }
  }

  const of = (change: ChangeImpact['change']): number =>
    changes.filter((one) => one.partOf === null && one.change === change).length;
  const answers = changes.flatMap((one) => (one.answer === null ? [] : [one.answer]));
  const results = new Set(answers.flatMap((answer) => answer.results.map((result) => result.key)));
  return {
    base: comparison.first,
    head: comparison.second,
    in:
      other === null
        ? null
        : {
            id: other.snapshot.id,
            source: other.snapshot.source,
            kind: other.snapshot.kind,
            status: other.snapshot.status,
            finishedAt: other.snapshot.finishedAt,
            analysedBy: other.analysis.engineVersion,
            definitionsFrom: other.analysis.definitionsFrom,
          },
    comparisonComplete: comparison.complete,
    definitionsNotFound: definitionsNotFound(store, snapshots.head),
    changes,
    counts: {
      added: of('added'),
      removed: of('removed'),
      changed: of('changed'),
      parts: changes.filter((one) => one.partOf !== null).length,
      asked: answers.length,
      results: results.size,
      verdicts: Object.fromEntries(
        VERDICTS.map((verdict) => [
          verdict,
          answers.reduce((sum, answer) => sum + (answer.verdicts?.[verdict] ?? 0), 0),
        ]),
      ) as Record<Verdict, number>,
    },
    notRead: comparison.notRead,
    notCompared: comparison.notCompared,
    // Asked for above, so it is there.
    access: comparison.access ?? {
      holders: [],
      groups: [],
      outside: 0,
      notRead: 0,
      compared: false,
      warnings: [],
      complete: false,
    },
    complete:
      comparison.complete &&
      comparison.notRead.length === 0 &&
      comparison.notCompared.length === 0 &&
      answers.every((answer) => answer.complete),
    mayMiss: !comparison.complete || answers.some((answer) => answer.mayMiss),
  };
}
