/**
 * The impact engine (decision record 0044), on small graphs written for each rule: what is found and at which
 * depth, which chain is kept, where the walk starts and stops, and what an answer does not cover.
 *
 * The graphs are stored and read through `sqlGraph`, with both drivers, so that the engine is tested with the
 * order in which a database hands out references, which is no order.
 */
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildKey, type ComponentKey } from '../src/core/keys.ts';
import { validateReference, type ConfidenceTier, type Reference } from '../src/core/references.ts';
import {
  coversEverything,
  findComponent,
  impactGaps,
  mayMissSomething,
  walkImpact,
  type ImpactOptions,
  type ImpactWalk,
  type TypeCount,
} from '../src/engines/impact.ts';
import { impactOf } from '../src/api/impact.ts';
import { writeAnalysis, type AnalysedComponent } from '../src/store/analysis.ts';
import { sqlGraph, type SnapshotGraph } from '../src/store/graph.ts';
import { openStore, type Store } from '../src/store/open.ts';
import { ensureSource, insertSnapshot } from '../src/store/snapshots.ts';
import { chainOf } from './helpers/impact-chain.ts';
import { codeOf, DRIVERS, tempDirs } from './helpers/store.ts';

const T0 = '2026-01-31T09:30:00.000Z';
const sha = (text: string): Uint8Array => new Uint8Array(createHash('sha256').update(text).digest());

const field = (name: string): ComponentKey => buildKey({ type: 'CustomField', fullName: name });
const rule = (name: string): ComponentKey => buildKey({ type: 'ValidationRule', fullName: name });
const object = (name: string): ComponentKey => buildKey({ type: 'CustomObject', fullName: name });
const flow = (name: string): ComponentKey => buildKey({ type: 'Flow', fullName: name });
const element = (of: string, name: string): ComponentKey =>
  buildKey({ type: 'Flow', fullName: of, subs: [{ kind: 'element', name }] });
const fileOf = (key: ComponentKey): string => `files/${key.replace(':', '/')}.xml`;

/** A reference from one component to another, on a line of the file of the first. */
function to(target: ComponentKey, line = 1, more: Partial<Reference> = {}): (from: ComponentKey) => Reference {
  return (from) =>
    validateReference({
      from,
      to: target,
      toType: target.slice(0, target.indexOf(':')),
      toNameRaw: target.slice(target.indexOf(':') + 1),
      kind: 'reads',
      origin: 'parser:formula',
      confidence: 'confirmed',
      resolution: 'resolved',
      location: { file: fileOf(from), line, column: 3 },
      ...more,
    });
}
const tier = (target: ComponentKey, confidence: ConfidenceTier, line = 1): ((from: ComponentKey) => Reference) =>
  to(target, line, { confidence, ...(confidence === 'possible' ? { resolution: 'dynamic' as const } : {}) });

/** A component with a file, and the references it holds. */
function holds(key: ComponentKey, ...references: ((from: ComponentKey) => Reference)[]): AnalysedComponent {
  return {
    key,
    name: key.slice(key.indexOf(':') + 1).toUpperCase(),
    definition: { path: fileOf(key), contentHash: sha(key) },
    attrs: null,
    references: references.map((make) => make(key)),
  };
}

/**
 * What a test compares of a walk: each result with its depth, its confidence and the keys along its chain,
 * which is followed from result to result. A result is marked as reached through a call exactly where a step of its
 * chain but the last calls something (decision record 0111): for what refers to a component, the last step reaches
 * the start, and for what a component refers to, it reaches the result.
 */
const outline = (walk: ImpactWalk, outgoing = false): unknown[] =>
  walk.results.map((result) => {
    const chain = chainOf(walk.results, result, outgoing);
    expect([result.key, result.viaCalls]).toEqual([
      result.key,
      chain.slice(0, -1).some((step) => step.kind === 'calls'),
    ]);
    return [result.key, result.depth, result.confidence, chain.map((step) => `${step.from} > ${step.to}`).join(' | ')];
  });

const A = field('Thing__c.A__c');
const B = field('Thing__c.B__c');
const C = field('Thing__c.C__c');
const D = field('Thing__c.D__c');
const X = field('Other__c.X__c');
const P1 = field('Other__c.P1__c');
const P2 = field('Other__c.P2__c');
const THING = object('Thing__c');
const OTHER = object('Other__c');

describe.each(DRIVERS)('the impact engine with $name', (driver) => {
  const temp = tempDirs();
  const stores: Store[] = [];
  afterEach(() => {
    for (const store of stores.splice(0)) store.close();
    temp.cleanUp();
  });

  /** A database for the snapshots of one test. */
  function newStore(): Store {
    const store = openStore({ path: join(temp.next(), 'orglens.sqlite'), driver });
    stores.push(store);
    return store;
  }

  /** A snapshot that holds the components, read as a graph. Without a store, it is alone in a database. */
  function graphOf(components: readonly AnalysedComponent[], store = newStore()): SnapshotGraph {
    const id = store.write(() =>
      insertSnapshot(store, {
        sourceId: ensureSource(store, { name: 'repo', kind: 'git', createdAt: T0 }),
        status: 'complete',
        startedAt: T0,
        finishedAt: T0,
        engineVersion: '0.2.0',
        orgId: null,
        gitCommit: null,
      }),
    );
    writeAnalysis(store, id, {
      engineVersion: '0.2.0',
      analysedAt: T0,
      types: ['CustomField', 'CustomObject', 'ValidationRule'],
      components,
      work: (['parser:xml', 'parser:formula', 'parser:flow', 'parser:apex', 'dependency-api'] as const).map(
        (origin) => ({
          origin,
          components: components.length,
          failedFiles: 0,
        }),
      ),
      issues: [],
    });
    return sqlGraph(store, id);
  }

  const walk = (graph: SnapshotGraph, key: ComponentKey, options?: ImpactOptions): ImpactWalk => {
    const start = graph.find(key);
    if (start === undefined) throw new Error(`The graph does not know ${key}.`);
    return walkImpact(graph, start, options);
  };

  it('finds what refers to a component directly and through others, with the chain and its weakest confidence', () => {
    const graph = graphOf([holds(A), holds(B, to(A, 4)), holds(C, tier(B, 'probable', 7)), holds(D, to(C, 2))]);
    const found = walk(graph, A);
    expect(outline(found)).toEqual([
      [B, 1, 'confirmed', `${B} > ${A}`],
      [C, 2, 'probable', `${C} > ${B} | ${B} > ${A}`],
      // The reference of D is confirmed. The path is as certain as its weakest reference.
      [D, 3, 'probable', `${D} > ${C} | ${C} > ${B} | ${B} > ${A}`],
    ]);
    expect(found.results[1]).toEqual({
      key: C,
      type: 'CustomField',
      name: 'THING__C.C__C',
      file: fileOf(C),
      test: false,
      depth: 2,
      confidence: 'probable',
      // No reference of its chain is a call.
      viaCalls: false,
      // The reference C is found by. Its other end is B, the result before, which holds the next one.
      reference: {
        from: C,
        to: B,
        kind: 'reads',
        origin: 'parser:formula',
        confidence: 'probable',
        resolution: 'resolved',
        file: fileOf(C),
        line: 7,
        column: 3,
      },
    });
    const last = found.results[2];
    expect(last === undefined ? [] : chainOf(found.results, last).map((step) => [step.line, step.confidence])).toEqual([
      [2, 'confirmed'],
      [7, 'probable'],
      [4, 'confirmed'],
    ]);
    expect(found).toMatchObject({ parts: 0, unresolved: [], beyondDepth: false });
    // Nothing refers to the last of the chain.
    expect(walk(graph, D)).toEqual({
      parts: 0,
      startTypes: ['CustomField'],
      start: [D],
      brought: [],
      ways: new Map(),
      through: [],
      notHeld: 0,
      results: [],
      unresolved: [],
      beyondDepth: false,
    });
  });

  it('keeps every way by which a level found a result where it is asked to, for the verdicts of a change', () => {
    const graph = graphOf([
      holds(A),
      holds(B, to(A, 4)),
      holds(C, tier(A, 'probable', 2)),
      holds(
        D,
        to(B, 1, { kind: 'calls', origin: 'parser:apex' }),
        to(C, 3),
        // Two ways of one kind that say how they name it are two, and one that stands twice is one.
        to(C, 5, { attrs: { via: 'tag' } }),
        to(C, 6, { attrs: { via: 'tag' } }),
        to(C, 7, { attrs: { via: 'attribute' } }),
      ),
    ]);
    const found = walk(graph, A, { ways: true });
    expect(outline(found)).toEqual([
      [B, 1, 'confirmed', `${B} > ${A}`],
      [C, 1, 'probable', `${C} > ${A}`],
      // The more certain way is the one the result holds.
      [D, 2, 'confirmed', `${D} > ${B} | ${B} > ${A}`],
    ]);
    expect(found.ways).toEqual(
      new Map([
        [B, [{ to: A, kind: 'reads', via: null }]],
        [C, [{ to: A, kind: 'reads', via: null }]],
        [
          D,
          [
            { to: B, kind: 'calls', via: null },
            { to: C, kind: 'reads', via: null },
            { to: C, kind: 'reads', via: 'attribute' },
            { to: C, kind: 'reads', via: 'tag' },
          ],
        ],
      ]),
    );
    // Without the option, and for what a component refers to, it keeps none.
    expect(walk(graph, A).ways).toEqual(new Map());
    expect(walk(graph, D, { direction: 'outgoing', ways: true }).ways).toEqual(new Map());
  });

  it('judges a change by the references to what it takes away that are as certain as the question asks', () => {
    const store = newStore();
    const report = buildKey({ type: 'ReportType', fullName: 'Things' });
    const listed = (line: number, confidence: ConfidenceTier, via: string) => (from: ComponentKey) =>
      to(A, line, { kind: 'references', origin: 'parser:xml', confidence, attrs: { via } })(from);
    // A report type lists the field, which goes with it when it is deleted, and a reference of a way no line covers
    // names it, less certainly.
    graphOf([holds(A), holds(report, listed(2, 'confirmed', 'listed-field'), listed(5, 'probable', 'text'))], store);
    const verdictOf = (minConfidence: ConfidenceTier): string | null | undefined =>
      impactOf(store, 'repo', A, { change: { kind: 'delete' }, minConfidence }).results.find(
        (result) => result.key === report,
      )?.verdict;
    expect(verdictOf('possible')).toBe('unknown');
    // A question that follows only what is confirmed leaves the probable reference out of the verdict too.
    expect(verdictOf('confirmed')).toBe('reached');
  });

  it('judges a component whose markup holds one that breaks by that, in an answer from the database', () => {
    const store = newStore();
    const inner = buildKey({ type: 'AuraDefinitionBundle', fullName: 'parcelBadge' });
    const outer = buildKey({ type: 'AuraDefinitionBundle', fullName: 'parcelBoard' });
    const naming = buildKey({ type: 'AuraDefinitionBundle', fullName: 'parcelNaming' });
    const how = (target: ComponentKey, via: string) => (from: ComponentKey) =>
      to(target, 3, { kind: 'references', origin: 'parser:xml', attrs: { via } })(from);
    graphOf(
      [
        holds(A),
        holds(inner, how(A, 'attribute')),
        holds(outer, how(inner, 'tag')),
        holds(naming, how(inner, 'attribute')),
      ],
      store,
    );
    const { results } = impactOf(store, 'repo', A, { change: { kind: 'delete' } });
    expect(results.map(({ key, depth, verdict }) => [key, depth, verdict])).toEqual([
      [inner, 1, 'breaks'],
      [outer, 2, 'breaks'],
      [naming, 2, 'unknown'],
    ]);
  });

  it('judges it so for a change of type too, but not by what is found farther than the component itself', () => {
    const store = newStore();
    const field = buildKey({ type: 'CustomField', fullName: 'Parcel__c.Weight__c' });
    const reader = buildKey({ type: 'ApexClass', fullName: 'ParcelReader' });
    const inner = buildKey({ type: 'AuraDefinitionBundle', fullName: 'parcelBadge' });
    const outer = buildKey({ type: 'AuraDefinitionBundle', fullName: 'parcelBoard' });
    const naming = buildKey({ type: 'AuraDefinitionBundle', fullName: 'parcelNaming' });
    const how = (target: ComponentKey, kind: Reference['kind'], via: string) => (from: ComponentKey) =>
      to(target, 3, { kind, origin: 'parser:xml', attrs: { via } })(from);
    graphOf(
      [
        holds(field),
        holds(reader, how(field, 'reads', 'text')),
        holds(inner, how(reader, 'calls', 'text')),
        holds(outer, how(inner, 'references', 'tag')),
        // It names the field itself, in a way no rule covers, and holds the one that breaks as well: it is found by the
        // first, and judged by that (decision record 0236).
        holds(naming, how(field, 'references', 'unheard-of'), how(inner, 'references', 'tag')),
      ],
      store,
    );
    const { results } = impactOf(store, 'repo', field, { change: { kind: 'type', to: 'Text' } });
    expect(results.map(({ key, depth, verdict }) => [key, depth, verdict])).toEqual([
      [reader, 1, 'breaks'],
      [naming, 1, 'unknown'],
      [inner, 2, 'breaks'],
      [outer, 3, 'breaks'],
    ]);
  });

  it('keeps the shortest path, also when a longer one is more certain', () => {
    const graph = graphOf([holds(A), holds(B, to(A)), holds(X, tier(A, 'possible'), to(B))]);
    expect(outline(walk(graph, A))).toEqual([
      [X, 1, 'possible', `${X} > ${A}`],
      [B, 1, 'confirmed', `${B} > ${A}`],
    ]);
    // Without the uncertain reference, the longer path is the shortest one.
    expect(outline(walk(graph, A, { minConfidence: 'confirmed' }))).toEqual([
      [B, 1, 'confirmed', `${B} > ${A}`],
      [X, 2, 'confirmed', `${X} > ${B} | ${B} > ${A}`],
    ]);
    expect(outline(walk(graph, A, { minConfidence: 'probable' }))).toEqual(
      outline(walk(graph, A, { minConfidence: 'confirmed' })),
    );
  });

  it('keeps the most certain of the shortest paths', () => {
    // Through P1 the weakest reference is possible, through P2 it is probable.
    const graph = graphOf([
      holds(A),
      holds(P1, tier(A, 'possible')),
      holds(P2, to(A)),
      holds(X, to(P1, 1), tier(P2, 'probable', 2)),
    ]);
    expect(outline(walk(graph, A)).at(-1)).toEqual([X, 2, 'probable', `${X} > ${P2} | ${P2} > ${A}`]);
  });

  it('chooses among equal paths by keys and places, in whatever order the database holds them', () => {
    // Two paths of the same length and the same confidence, and two references of the same component.
    const components = [
      holds(A),
      holds(P1, to(A, 9), to(A, 3, { kind: 'references', origin: 'parser:xml' }), to(A, 3)),
      holds(P2, to(A, 1)),
      holds(X, to(P2, 1), to(P1, 2)),
    ];
    const expected = [
      [P1, 1, 'confirmed', `${P1} > ${A}`],
      [P2, 1, 'confirmed', `${P2} > ${A}`],
      // P1 comes before P2 in the order of keys.
      [X, 2, 'confirmed', `${X} > ${P1} | ${P1} > ${A}`],
    ];
    for (const order of [components, [...components].reverse()]) {
      const found = walk(graphOf(order), A);
      expect(outline(found)).toEqual(expected);
      // Of the three references of P1, the first by line, then by kind.
      expect(found.results[0]?.reference).toMatchObject({ line: 3, kind: 'reads', origin: 'parser:formula' });
    }
  });

  it('shows a reference with a place before one without, and one without when there is no other', () => {
    // What Salesforce reports has no place. The reference a parser found says where to look.
    const reported = (from: ComponentKey): Reference =>
      validateReference({
        from,
        to: A,
        toType: 'CustomField',
        toNameRaw: 'A__c',
        kind: 'references',
        origin: 'dependency-api',
        confidence: 'confirmed',
        resolution: 'resolved',
      });
    const both = [holds(A), holds(B, reported, to(A, 5)), holds(C, reported)];
    for (const order of [both, [...both].reverse()]) {
      const [first, second] = walk(graphOf(order), A).results;
      expect(first?.reference).toMatchObject({ from: B, origin: 'parser:formula', file: fileOf(B), line: 5 });
      expect(second?.reference).toEqual({
        from: C,
        to: A,
        kind: 'references',
        origin: 'dependency-api',
        confidence: 'confirmed',
        resolution: 'resolved',
        file: null,
        line: null,
        column: null,
      });
    }
  });

  it('shows the most certain of the references between two components, whatever the chain before it', () => {
    // B is found over an uncertain reference, so every chain through B is uncertain. X names B twice at the
    // same place, once as a guess and once for sure: the answer shows the one that is sure.
    const twice = [
      holds(A),
      holds(B, tier(A, 'possible')),
      holds(X, tier(B, 'possible', 4), tier(B, 'probable', 4), tier(B, 'possible', 2)),
    ];
    for (const order of [twice, [...twice].reverse()]) {
      const found = walk(graphOf(order), A).results[1];
      expect(found).toMatchObject({ key: X, depth: 2, confidence: 'possible' });
      expect(found?.reference).toMatchObject({ confidence: 'probable', line: 4 });
    }
  });

  it('answers from one snapshot, whatever the other snapshots of the database hold', () => {
    const store = newStore();
    // The older snapshot: C, D and the object Other__c refer to A as well.
    const before = graphOf(
      [holds(A), holds(B, to(A)), holds(C, to(A, 2), to(B, 3)), holds(D, to(A)), holds(THING), holds(OTHER, to(A))],
      store,
    );
    // The newer one: D is gone, C no longer refers to A, and X is new.
    const after = graphOf([holds(A), holds(B, to(A)), holds(C, to(B, 3)), holds(X, to(C)), holds(THING)], store);
    expect(outline(walk(after, A))).toEqual([
      [B, 1, 'confirmed', `${B} > ${A}`],
      [C, 2, 'confirmed', `${C} > ${B} | ${B} > ${A}`],
      [X, 3, 'confirmed', `${X} > ${C} | ${C} > ${B} | ${B} > ${A}`],
    ]);
    expect(outline(walk(before, A))).toEqual([
      [B, 1, 'confirmed', `${B} > ${A}`],
      [C, 1, 'confirmed', `${C} > ${A}`],
      [D, 1, 'confirmed', `${D} > ${A}`],
      [OTHER, 1, 'confirmed', `${OTHER} > ${A}`],
    ]);
    // The object of the newer snapshot starts from the fields that snapshot holds, and counts only those.
    expect(walk(after, THING)).toMatchObject({ parts: 3, results: [{ key: X, depth: 1 }] });
    expect(walk(before, THING)).toMatchObject({ parts: 4, results: [{ key: OTHER, depth: 1 }] });
    expect(walk(after, X, { direction: 'outgoing' }).results.map((result) => result.key)).toEqual([C, B, A]);
  });

  it('walks a level of more components than one statement takes, with as many references to choose between', () => {
    const many = 4_500;
    const wide = (at: number): ComponentKey => field(`Wide__c.F${String(at).padStart(4, '0')}__c`);
    const components = [holds(A)];
    // Every field refers to A twice, so each of them is a choice between two references by their places.
    for (let at = 0; at < many; at += 1) components.push(holds(wide(at), to(A, 7), to(A, 3)));
    components.push(holds(X, ...Array.from({ length: many }, (_, at) => to(wide(at), at + 1))));
    const found = walk(graphOf(components), A);
    expect(found.results).toHaveLength(many + 1);
    expect(found.results.slice(0, many).every((result) => result.depth === 1 && result.reference.line === 3)).toBe(
      true,
    );
    // X refers to all of them. The one whose key comes first is the way that is kept.
    expect(found.results.at(-1)).toMatchObject({ key: X, depth: 2, reference: { to: wide(0), line: 1 } });
    // The other way round, the walk starts from one component and finds all of them at once.
    const down = walk(graphOf(components), X, { direction: 'outgoing' });
    expect(down.results.map((result) => result.depth)).toEqual([...Array.from({ length: many }, () => 1), 2]);
    expect(down.results.at(-1)).toMatchObject({ key: A, reference: { from: wide(0), line: 3 } });
  });

  it('ends on references that go round in a circle, and never finds the component itself', () => {
    const graph = graphOf([holds(A, to(A, 2), to(C, 3)), holds(B, to(A), to(C, 2)), holds(C, to(B))]);
    expect(outline(walk(graph, A))).toEqual([
      [B, 1, 'confirmed', `${B} > ${A}`],
      [C, 2, 'confirmed', `${C} > ${B} | ${B} > ${A}`],
    ]);
    expect(outline(walk(graph, A, { direction: 'outgoing' }), true)).toEqual([
      [C, 1, 'confirmed', `${A} > ${C}`],
      [B, 2, 'confirmed', `${A} > ${C} | ${C} > ${B}`],
    ]);
  });

  it('starts from a component and everything it contains, and never gives what it contains as a result', () => {
    const lookup = field('Other__c.Thing__c');
    const check = rule('Other__c.Check');
    const graph = graphOf([
      holds(THING),
      holds(A),
      // A reference inside the object: both ends are part of the start.
      holds(B, to(A)),
      holds(OTHER),
      holds(lookup, to(THING, 5, { kind: 'references', origin: 'parser:xml' })),
      holds(check, to(B, 6)),
      holds(X, to(lookup)),
    ]);
    const found = walk(graph, THING);
    expect(found.parts).toBe(2);
    // The start, which a warning of the analysis is held against (decision record 0074).
    expect([found.start, found.through]).toEqual([[A, B, THING].sort(), []]);
    expect(outline(found)).toEqual([
      [lookup, 1, 'confirmed', `${lookup} > ${THING}`],
      [check, 1, 'confirmed', `${check} > ${B}`],
      [X, 2, 'confirmed', `${X} > ${lookup} | ${lookup} > ${THING}`],
    ]);
    // The other way round, the object refers to what its parts refer to.
    const lookupOnly = walk(graph, OTHER, { direction: 'outgoing' });
    expect(lookupOnly.parts).toBe(3);
    expect(outline(lookupOnly, true)).toEqual([
      [B, 1, 'confirmed', `${check} > ${B}`],
      [THING, 1, 'confirmed', `${lookup} > ${THING}`],
      [A, 2, 'confirmed', `${check} > ${B} | ${B} > ${A}`],
    ]);
  });

  it('counts as parts what the snapshot holds, and starts from what it only refers to as well', () => {
    const name = field('Account.Name');
    const graph = graphOf([
      { key: object('Account'), name: 'Account', definition: null, attrs: null, references: [] },
      holds(field('Account.Tier__c')),
      holds(B, to(name, 1, { resolution: 'external' })),
    ]);
    const found = walk(graph, object('Account'));
    // The standard field has no file in the snapshot. A reference to it is one to the object all the same.
    expect(found.parts).toBe(1);
    expect(outline(found)).toEqual([[B, 1, 'confirmed', `${B} > ${name}`]]);
  });

  it('continues from a component it found, not from what that component contains or is contained in', () => {
    const inner = field('Other__c.Inner__c');
    const graph = graphOf([
      holds(A),
      // An object that refers to the field, and a field of another object that does.
      holds(OTHER, to(A, 1, { kind: 'references', origin: 'parser:xml' })),
      holds(inner),
      holds(D, to(A)),
      // These refer to a part of the object that was found, and to the object of the field that was found.
      holds(B, to(inner)),
      holds(C, to(THING, 1, { kind: 'references', origin: 'parser:xml' })),
      holds(THING),
    ]);
    expect(outline(walk(graph, A))).toEqual([
      [D, 1, 'confirmed', `${D} > ${A}`],
      [OTHER, 1, 'confirmed', `${OTHER} > ${A}`],
    ]);
  });

  describe('a flow and its elements, which are taken together', () => {
    const SUB = flow('Sub');
    const SET = element('Sub', 'Set_A');
    const CHECK = element('Sub', 'Check_A');
    const MAIN = flow('Main');
    const CALL = element('Main', 'Call_Sub');
    const OUTER = flow('Outer');
    const CALL_MAIN = element('Outer', 'Call_Main');
    const calls = (target: ComponentKey, line: number): ((from: ComponentKey) => Reference) =>
      to(target, line, { kind: 'calls', origin: 'parser:flow' });
    /** A flow that two others call, one through the other, with two elements that refer to the field A. */
    const flows = (): AnalysedComponent[] => [
      holds(A),
      holds(SUB),
      holds(SET, to(A, 4, { kind: 'writes', origin: 'parser:flow' })),
      holds(CHECK, tier(A, 'probable', 9)),
      holds(MAIN),
      holds(CALL, calls(SUB, 12)),
      holds(OUTER),
      holds(CALL_MAIN, calls(MAIN, 3)),
    ];

    it('names the flow of an element it starts from as what the start holds besides the element', () => {
      const graph = graphOf(flows());
      expect(walk(graph, SET)).toMatchObject({ start: [SUB, SET], brought: [SUB] });
      // A flow asked about holds its elements: none of them is brought.
      expect(walk(graph, SUB)).toMatchObject({ start: [SUB, CHECK, SET], brought: [] });
    });

    it('finds a flow beside an element that refers to the component, and what calls the flow after it', () => {
      expect(outline(walk(graphOf(flows()), A))).toEqual([
        // The flow refers to the field through its most certain element, by the reference of that element.
        [SUB, 1, 'confirmed', `${SET} > ${A}`],
        [CHECK, 1, 'probable', `${CHECK} > ${A}`],
        [SET, 1, 'confirmed', `${SET} > ${A}`],
        [MAIN, 2, 'confirmed', `${CALL} > ${SUB} | ${SET} > ${A}`],
        [CALL, 2, 'confirmed', `${CALL} > ${SUB} | ${SET} > ${A}`],
        [OUTER, 3, 'confirmed', `${CALL_MAIN} > ${MAIN} | ${CALL} > ${SUB} | ${SET} > ${A}`],
        [CALL_MAIN, 3, 'confirmed', `${CALL_MAIN} > ${MAIN} | ${CALL} > ${SUB} | ${SET} > ${A}`],
      ]);
      // A depth stops at a flow as it stops at its elements.
      const two = walk(graphOf(flows()), A, { depth: 2 });
      expect([two.results.map((result) => result.key), two.beyondDepth]).toEqual([[SUB, CHECK, SET, MAIN, CALL], true]);
    });

    it('finds a flow by an element that is as certain as another by the first key, and by its own reference before', () => {
      const tied = element('Sub', 'A_First');
      const own = flow('Own');
      const ownPart = element('Own', 'Part');
      const graph = graphOf([
        ...flows(),
        holds(tied, to(A, 2)),
        // A flow that refers to the field itself, as certain as its element: its own reference is kept.
        holds(own, to(A, 1)),
        holds(ownPart, to(A, 5)),
      ]);
      const found = walk(graph, A).results;
      expect(found.find((result) => result.key === SUB)?.reference.from).toBe(tied);
      expect(found.find((result) => result.key === own)?.reference.from).toBe(own);
      // A flow less certain on its own than through an element is found through the element.
      const weak = graphOf([holds(A), holds(own, tier(A, 'probable', 1)), holds(ownPart, to(A, 5))]);
      expect(outline(walk(weak, A))).toEqual([
        [own, 1, 'confirmed', `${ownPart} > ${A}`],
        [ownPart, 1, 'confirmed', `${ownPart} > ${A}`],
      ]);
    });

    it('keeps the way of a flow that a level before found, also where an element of it is found more certainly', () => {
      const early = flow('Early');
      const late = element('Early', 'Late');
      const graph = graphOf([
        holds(A),
        holds(B, to(A, 2)),
        holds(early, tier(A, 'probable', 1)),
        holds(late, to(B, 7)),
      ]);
      expect(outline(walk(graph, A))).toEqual([
        [B, 1, 'confirmed', `${B} > ${A}`],
        [early, 1, 'probable', `${early} > ${A}`],
        [late, 2, 'confirmed', `${late} > ${B} | ${B} > ${A}`],
      ]);
    });

    it('takes the flow of an element that is asked about into the start, and gives what calls the flow', () => {
      const found = walk(graphOf(flows()), SET);
      expect(found.parts).toBe(0);
      expect([found.start, found.through]).toEqual([[SUB, SET].sort(), []]);
      expect(outline(found)).toEqual([
        [MAIN, 1, 'confirmed', `${CALL} > ${SUB}`],
        [CALL, 1, 'confirmed', `${CALL} > ${SUB}`],
        [OUTER, 2, 'confirmed', `${CALL_MAIN} > ${MAIN} | ${CALL} > ${SUB}`],
        [CALL_MAIN, 2, 'confirmed', `${CALL_MAIN} > ${MAIN} | ${CALL} > ${SUB}`],
      ]);
      // What the element refers to is its own: its flow plays no part in that.
      expect(outline(walk(graphOf(flows()), SET, { direction: 'outgoing' }), true)).toEqual([
        [A, 1, 'confirmed', `${SET} > ${A}`],
      ]);
      // Another element of the flow is found in a circle. Its flow is in the start, and no result.
      const back = element('Sub', 'Call_Outer');
      const circle = walk(graphOf([...flows(), holds(back, calls(OUTER, 20))]), SET);
      expect(circle.results.map((result) => [result.key, result.depth])).toEqual([
        [MAIN, 1],
        [CALL, 1],
        [OUTER, 2],
        [CALL_MAIN, 2],
        [back, 3],
      ]);
    });

    it('goes on from the elements of a flow that a component refers to, which are no results', () => {
      const found = walk(graphOf(flows()), OUTER, { direction: 'outgoing' });
      expect(found.parts).toBe(1);
      // The elements of the flows it found are what it went on from. Those of the start are of the start.
      expect([found.start, found.through]).toEqual([[CALL_MAIN, OUTER].sort(), [CALL, CHECK, SET].sort()]);
      expect(outline(found, true)).toEqual([
        [MAIN, 1, 'confirmed', `${CALL_MAIN} > ${MAIN}`],
        [SUB, 2, 'confirmed', `${CALL_MAIN} > ${MAIN} | ${CALL} > ${SUB}`],
        // Of the two elements that refer to the field, the more certain one is kept.
        [A, 3, 'confirmed', `${CALL_MAIN} > ${MAIN} | ${CALL} > ${SUB} | ${SET} > ${A}`],
      ]);
      expect(found.notHeld).toBe(0);
      const one = walk(graphOf(flows()), OUTER, { direction: 'outgoing', depth: 1 });
      expect([one.results.map((result) => result.key), one.beyondDepth]).toEqual([[MAIN], true]);
    });

    it('walks from the elements of a flow as certainly as the flow was found', () => {
      const doubtful = flows().map((one) =>
        one.key === CALL_MAIN
          ? holds(CALL_MAIN, to(MAIN, 3, { kind: 'calls', origin: 'parser:flow', confidence: 'probable' }))
          : one,
      );
      // Both elements that refer to the field now make chains as certain as each other: the first by key is kept.
      expect(outline(walk(graphOf(doubtful), OUTER, { direction: 'outgoing' }), true)).toEqual([
        [MAIN, 1, 'probable', `${CALL_MAIN} > ${MAIN}`],
        [SUB, 2, 'probable', `${CALL_MAIN} > ${MAIN} | ${CALL} > ${SUB}`],
        [A, 3, 'probable', `${CALL_MAIN} > ${MAIN} | ${CALL} > ${SUB} | ${CHECK} > ${A}`],
      ]);
    });
  });

  describe('a class and its members, which run alone', () => {
    /** The key of a class or a trigger, or of a member below it, such as `apex('Svc', 'method:run(id)')`. */
    const apex = (name: string, ...subs: string[]): ComponentKey => {
      const [type, fullName] = name.includes(':') ? name.split(':') : ['ApexClass', name];
      return buildKey({
        type: type ?? 'ApexClass',
        fullName: fullName ?? name,
        subs: subs.map((sub) => {
          const colon = sub.indexOf(':');
          return { kind: sub.slice(0, colon) as 'method', name: sub.slice(colon + 1) };
        }),
      });
    };
    const calls = (target: ComponentKey, line: number, more: Partial<Reference> = {}) =>
      to(target, line, { kind: 'calls', origin: 'parser:apex', ...more });
    const SVC = apex('Svc');
    const RUN = apex('Svc', 'method:run(id)');
    const RUN_LIST = apex('Svc', 'method:run(list<id>)');
    const HELPER = apex('Svc', 'inner:helper');
    const ADD = apex('Svc', 'inner:helper', 'method:add(thing__c)');
    const CALLER = apex('Caller');
    const GO = apex('Caller', 'method:go()');
    const USER = apex('User');
    const USES_SVC = apex('User', 'var:svc');
    /** A field that a method and a method of an inner class read, a method that calls the first, and a variable of the class. */
    const classes = (): AnalysedComponent[] => [
      holds(A),
      holds(SVC),
      holds(RUN, to(A, 4, { origin: 'parser:apex' })),
      holds(RUN_LIST, calls(RUN, 7)),
      holds(HELPER),
      holds(ADD, tier(A, 'probable', 9)),
      holds(CALLER),
      holds(GO, calls(RUN, 3)),
      holds(USER),
      holds(USES_SVC, to(SVC, 2, { kind: 'uses-type', origin: 'parser:apex' })),
    ];

    it('finds a class beside a member that refers to the component, and goes on from the member only', () => {
      expect(outline(walk(graphOf(classes()), A))).toEqual([
        // The class is found by its most certain member, by the reference of that member. The inner class is found
        // by its member, and the class around it too.
        [SVC, 1, 'confirmed', `${RUN} > ${A}`],
        [HELPER, 1, 'probable', `${ADD} > ${A}`],
        [ADD, 1, 'probable', `${ADD} > ${A}`],
        [RUN, 1, 'confirmed', `${RUN} > ${A}`],
        [CALLER, 2, 'confirmed', `${GO} > ${RUN} | ${RUN} > ${A}`],
        [GO, 2, 'confirmed', `${GO} > ${RUN} | ${RUN} > ${A}`],
        // The other method of Svc calls one that is found. The variable of User names the class, which runs no
        // member, and is not found.
        [RUN_LIST, 2, 'confirmed', `${RUN_LIST} > ${RUN} | ${RUN} > ${A}`],
      ]);
      // A depth stops at a class as it stops at its members.
      const one = walk(graphOf(classes()), A, { depth: 1 });
      expect([one.results.map((result) => result.key), one.beyondDepth]).toEqual([[SVC, HELPER, ADD, RUN], true]);
    });

    it('marks what is reached through a call, and not a call of what is asked about', () => {
      const marks = (found: ImpactWalk): [ComponentKey, boolean][] =>
        found.results.map((result) => [result.key, result.viaCalls]);
      // What calls a method that reads the field does not name the field, nor does the class found beside it.
      expect(marks(walk(graphOf(classes()), A))).toEqual([
        [SVC, false],
        [HELPER, false],
        [ADD, false],
        [RUN, false],
        [CALLER, true],
        [GO, true],
        [RUN_LIST, true],
      ]);
      // What calls the method that is asked about names it.
      expect(marks(walk(graphOf(classes()), RUN))).toEqual([
        [CALLER, false],
        [GO, false],
        [SVC, false],
        [RUN_LIST, false],
      ]);
      // What a method refers to: the method it calls it names, and what that one reads it reaches through the call.
      expect(marks(walk(graphOf(classes()), GO, { direction: 'outgoing' }))).toEqual([
        [RUN, false],
        [A, true],
      ]);
    });

    it('keeps the way of a class that a reference of its own finds, at the same level or before, and walks from it', () => {
      const own = apex('Own');
      const ownRun = apex('Own', 'method:run()');
      const sub = apex('Sub');
      const early = apex('Early');
      const late = apex('Early', 'method:late()');
      const graph = graphOf([
        holds(A),
        holds(B, to(A, 2)),
        // A class that refers to the field less certainly than its method: its own reference is kept, since what
        // refers to the class refers to it through that reference.
        holds(own, tier(A, 'probable', 1)),
        holds(ownRun, to(A, 5)),
        holds(sub, to(own, 1, { kind: 'extends', origin: 'parser:apex' })),
        // A class found a level before its member.
        holds(early, to(A, 1)),
        holds(late, to(B, 7)),
      ]);
      expect(outline(walk(graph, A))).toEqual([
        [early, 1, 'confirmed', `${early} > ${A}`],
        [own, 1, 'probable', `${own} > ${A}`],
        [ownRun, 1, 'confirmed', `${ownRun} > ${A}`],
        [B, 1, 'confirmed', `${B} > ${A}`],
        [late, 2, 'confirmed', `${late} > ${B} | ${B} > ${A}`],
        [sub, 2, 'probable', `${sub} > ${own} | ${own} > ${A}`],
      ]);
    });

    it('finds a trigger beside a member of a class it declares, and by its body where that refers to the member', () => {
      const trigger = apex('ApexTrigger:ThingTrigger');
      const totals = apex('ApexTrigger:ThingTrigger', 'inner:totals');
      const add = apex('ApexTrigger:ThingTrigger', 'inner:totals', 'method:add(thing__c)');
      const graph = graphOf([holds(A), holds(trigger), holds(totals), holds(add, to(A, 8))]);
      expect(outline(walk(graph, A))).toEqual([
        [trigger, 1, 'confirmed', `${add} > ${A}`],
        [totals, 1, 'confirmed', `${add} > ${A}`],
        [add, 1, 'confirmed', `${add} > ${A}`],
      ]);
      // The body of the trigger is the trigger itself. Where it calls the method, that call finds the trigger one
      // level further, and the walk goes on from it, so the trigger is listed with the call.
      const calling = graphOf([holds(A), holds(trigger, calls(add, 3)), holds(totals), holds(add, to(A, 8))]);
      expect(outline(walk(calling, A))).toEqual([
        [totals, 1, 'confirmed', `${add} > ${A}`],
        [add, 1, 'confirmed', `${add} > ${A}`],
        [trigger, 2, 'confirmed', `${trigger} > ${add} | ${add} > ${A}`],
      ]);
      // An answer that stops at depth 1 keeps it beside the method, and says that references lead further.
      const near = walk(calling, A, { depth: 1 });
      expect([outline(near), near.beyondDepth]).toEqual([
        [
          [trigger, 1, 'confirmed', `${add} > ${A}`],
          [totals, 1, 'confirmed', `${add} > ${A}`],
          [add, 1, 'confirmed', `${add} > ${A}`],
        ],
        true,
      ]);
    });

    it('walks from a class found beside a member once a reference of its own finds it, at that depth', () => {
      // An interface, a class that implements it, and a class that extends that class, declares no constructor and
      // holds a variable of the type of the interface. A trigger makes an object of the last class.
      const handler = apex('Handler');
      const base = apex('BaseHandler');
      const account = apex('AccountHandler');
      const next = apex('AccountHandler', 'var:next');
      const trigger = apex('ApexTrigger:AccountTrigger');
      const graph = graphOf([
        holds(handler),
        holds(base, to(handler, 1, { kind: 'implements', origin: 'parser:apex' })),
        holds(account, to(base, 1, { kind: 'extends', origin: 'parser:apex' })),
        holds(next, to(handler, 2, { kind: 'uses-type', origin: 'parser:apex', confidence: 'probable' })),
        holds(trigger, calls(account, 3, { attrs: { via: 'new' } })),
      ]);
      // The variable brings its class at depth 1. The class extends a class that is found, which makes it one of
      // the interface: that reference gives it its depth, and what makes an object of it is found.
      expect(outline(walk(graph, handler))).toEqual([
        [next, 1, 'probable', `${next} > ${handler}`],
        [base, 1, 'confirmed', `${base} > ${handler}`],
        [account, 2, 'confirmed', `${account} > ${base} | ${base} > ${handler}`],
        [trigger, 3, 'confirmed', `${trigger} > ${account} | ${account} > ${base} | ${base} > ${handler}`],
      ]);
      const near = walk(graph, handler, { depth: 1 });
      expect([outline(near), near.beyondDepth]).toEqual([
        [
          [account, 1, 'probable', `${next} > ${handler}`],
          [next, 1, 'probable', `${next} > ${handler}`],
          [base, 1, 'confirmed', `${base} > ${handler}`],
        ],
        true,
      ]);
    });

    it('goes on from the constructors of the class of an initialiser, or from the class where it declares none', () => {
      const config = apex('Config');
      const once = apex('Config', 'init:static');
      const made = apex('Config', 'ctor:()');
      const madeWith = apex('Config', 'ctor:(id)');
      const maker = apex('Maker');
      const make = apex('Maker', 'method:make()');
      const bare = apex('Bare');
      const each = apex('Bare', 'init:instance');
      const user = apex('User', 'method:use()');
      const graph = graphOf([
        holds(A),
        holds(config),
        holds(once, to(A, 2)),
        holds(made),
        holds(madeWith),
        holds(maker),
        holds(make, calls(made, 4)),
        holds(bare),
        holds(each, tier(A, 'probable', 3)),
        // A `new` of a class that declares no constructor calls the class.
        holds(user, calls(bare, 6, { attrs: { via: 'new' } })),
      ]);
      expect(outline(walk(graph, A))).toEqual([
        [bare, 1, 'probable', `${each} > ${A}`],
        [each, 1, 'probable', `${each} > ${A}`],
        // The constructors are found by the reference of the initialiser, as the class is.
        [config, 1, 'confirmed', `${once} > ${A}`],
        [made, 1, 'confirmed', `${once} > ${A}`],
        [madeWith, 1, 'confirmed', `${once} > ${A}`],
        [once, 1, 'confirmed', `${once} > ${A}`],
        [maker, 2, 'confirmed', `${make} > ${made} | ${once} > ${A}`],
        [make, 2, 'confirmed', `${make} > ${made} | ${once} > ${A}`],
        [USER, 2, 'probable', `${user} > ${bare} | ${each} > ${A}`],
        [user, 2, 'probable', `${user} > ${bare} | ${each} > ${A}`],
      ]);
    });

    it('takes the more certain way of an initialiser for what is walked from, and the class it reaches later', () => {
      const made = apex('Made');
      const each = apex('Made', 'init:instance');
      const madeBy = apex('Made', 'ctor:()');
      const maker = apex('Maker');
      const make = apex('Maker', 'method:make()');
      const bare = apex('Bare');
      const run = apex('Bare', 'method:run()');
      const once = apex('Bare', 'init:static');
      const user = apex('User', 'method:use()');
      const graph = graphOf([
        holds(A),
        holds(B, to(A, 2)),
        holds(made),
        holds(each, to(A, 2)),
        // The constructor refers to the field itself, less certainly than the initialiser.
        holds(madeBy, tier(A, 'possible', 5)),
        holds(maker),
        holds(make, calls(madeBy, 4)),
        holds(bare),
        // A method of a class without a constructor is found first, and its static initialiser a level later.
        holds(run, to(A, 3)),
        holds(once, to(B, 7)),
        holds(user, calls(bare, 6, { attrs: { via: 'new' } })),
      ]);
      expect(outline(walk(graph, A))).toEqual([
        [run, 1, 'confirmed', `${run} > ${A}`],
        [made, 1, 'confirmed', `${each} > ${A}`],
        [madeBy, 1, 'confirmed', `${each} > ${A}`],
        [each, 1, 'confirmed', `${each} > ${A}`],
        [B, 1, 'confirmed', `${B} > ${A}`],
        // The initialiser gives the class its way, a level further than its method, and the walk goes on from it.
        [bare, 2, 'confirmed', `${once} > ${B} | ${B} > ${A}`],
        [once, 2, 'confirmed', `${once} > ${B} | ${B} > ${A}`],
        [maker, 2, 'confirmed', `${make} > ${madeBy} | ${each} > ${A}`],
        [make, 2, 'confirmed', `${make} > ${madeBy} | ${each} > ${A}`],
        [USER, 3, 'confirmed', `${user} > ${bare} | ${once} > ${B} | ${B} > ${A}`],
        [user, 3, 'confirmed', `${user} > ${bare} | ${once} > ${B} | ${B} > ${A}`],
      ]);
    });

    it('starts from the constructors of the class of an initialiser that is asked about, or from the class', () => {
      const config = apex('Config');
      const once = apex('Config', 'init:static');
      const made = apex('Config', 'ctor:()');
      const make = apex('Maker', 'method:make()');
      const bare = apex('Bare');
      const each = apex('Bare', 'init:instance');
      const user = apex('User', 'method:use()');
      const graph = graphOf([
        holds(config),
        holds(once),
        holds(made),
        holds(make, calls(made, 4)),
        holds(bare),
        holds(each),
        holds(user, calls(bare, 6, { attrs: { via: 'new' } })),
      ]);
      const fromConfig = walk(graph, once);
      expect([fromConfig.start, fromConfig.parts, outline(fromConfig)]).toEqual([
        [once, made].sort(),
        0,
        [
          [apex('Maker'), 1, 'confirmed', `${make} > ${made}`],
          [make, 1, 'confirmed', `${make} > ${made}`],
        ],
      ]);
      const fromBare = walk(graph, each);
      expect([fromBare.start, outline(fromBare)]).toEqual([
        [bare, each].sort(),
        [
          [USER, 1, 'confirmed', `${user} > ${bare}`],
          [user, 1, 'confirmed', `${user} > ${bare}`],
        ],
      ]);
      // What an initialiser refers to is its own.
      expect(walk(graph, once, { direction: 'outgoing' }).start).toEqual([once]);
    });

    it('goes on from every member of a class that a component refers to, which are no results', () => {
      const found = walk(graphOf(classes()), USES_SVC, { direction: 'outgoing' });
      expect([found.start, found.through]).toEqual([[USES_SVC], [HELPER, ADD, RUN, RUN_LIST].sort()]);
      expect(outline(found, true)).toEqual([
        [SVC, 1, 'confirmed', `${USES_SVC} > ${SVC}`],
        // Of the two members that refer to the field, the more certain one is kept.
        [A, 2, 'confirmed', `${USES_SVC} > ${SVC} | ${RUN} > ${A}`],
      ]);
      // A method that is called is walked from alone, and does not bring its class.
      expect(outline(walk(graphOf(classes()), GO, { direction: 'outgoing' }), true)).toEqual([
        [RUN, 1, 'confirmed', `${GO} > ${RUN}`],
        [A, 2, 'confirmed', `${GO} > ${RUN} | ${RUN} > ${A}`],
      ]);
    });

    it('starts from several components together, such as the overloads of a method', () => {
      const graph = graphOf(classes());
      const both = [RUN, RUN_LIST].map((key) => graph.find(key)).filter((one) => one !== undefined);
      const found = walkImpact(graph, both);
      expect([found.start, found.parts, found.startTypes]).toEqual([[RUN, RUN_LIST].sort(), 0, ['ApexClass']]);
      // One overload calls the other, which is of the start, and no result.
      expect(outline(found)).toEqual([
        [CALLER, 1, 'confirmed', `${GO} > ${RUN}`],
        [GO, 1, 'confirmed', `${GO} > ${RUN}`],
      ]);
      expect(walkImpact(graph, both, { direction: 'outgoing' }).results.map((result) => result.key)).toEqual([A]);
    });

    it('finds a member by the name of its class and its own, with or without its parameters', () => {
      const PROCESS = apex('Svc', 'method:process(svc.helper)');
      const TOTAL = apex('Svc', 'var:total');
      const TOTAL_OF = apex('Svc', 'method:total()');
      const MADE = apex('Svc', 'ctor:()');
      const MADE_WITH = apex('Svc', 'ctor:(id)');
      const LIST = apex('InvoiceList');
      const LIST_LWC = buildKey({ type: 'LightningComponentBundle', fullName: 'invoiceList' });
      const named = (key: ComponentKey, name: string): AnalysedComponent => ({ ...holds(key), name });
      const graph = graphOf([
        named(SVC, 'Svc'),
        named(RUN, 'Svc.run(Id)'),
        named(RUN_LIST, 'Svc.run(List<Id>)'),
        named(HELPER, 'Svc.Helper'),
        named(ADD, 'Svc.Helper.add(Thing__c)'),
        // The key writes an inner type after its class, and the name as the source does.
        named(PROCESS, 'Svc.process(Helper)'),
        named(TOTAL, 'Svc.total'),
        named(TOTAL_OF, 'Svc.total()'),
        named(MADE, 'Svc.Svc()'),
        named(MADE_WITH, 'Svc.Svc(Id)'),
        named(LIST, 'InvoiceList'),
        named(LIST_LWC, 'invoiceList'),
      ]);
      const found = (name: string): [string, string[]] => {
        const { component, overloads } = findComponent(graph, name, []);
        return [component.key, overloads.map((overload) => overload.key)];
      };
      // A method named without its parameters is all its overloads, the first by key and the others.
      expect(found('Svc.run')).toEqual([RUN, [RUN_LIST]]);
      expect(found('ApexClass:svc.RUN')).toEqual([RUN, [RUN_LIST]]);
      expect(found('Svc.run(Id)')).toEqual([RUN, []]);
      expect(found(' svc.run( List<ID> ) ')).toEqual([RUN_LIST, []]);
      expect(found('Svc.run(System.Id)')).toEqual([RUN, []]);
      expect(found('Svc.process(Helper)')).toEqual([PROCESS, []]);
      expect(found('Svc.process(Svc.Helper)')).toEqual([PROCESS, []]);
      expect(found('Svc.Svc')).toEqual([MADE, [MADE_WITH]]);
      expect(found('Svc.Svc(Id)')).toEqual([MADE_WITH, []]);
      expect(found('Svc.Helper')).toEqual([HELPER, []]);
      expect(found('Svc.Helper.add')).toEqual([ADD, []]);
      expect(found('ApexClass:Svc.Helper.add(Thing__c)')).toEqual([ADD, []]);
      expect(found('Svc')).toEqual([SVC, []]);
      expect(found(RUN)).toEqual([RUN, []]);
      for (const name of ['Svc.run(String)', 'Svc.nope', 'Svc.run(', 'Svc.Helper.run', 'Svc..run', 'Nope.run']) {
        expect(
          codeOf(() => findComponent(graph, name, [])),
          name,
        ).toBe('COMPONENT_NOT_FOUND');
      }

      const failure = (name: string): unknown => {
        try {
          findComponent(graph, name, []);
        } catch (error) {
          return (error as { toJSON: () => unknown }).toJSON();
        }
        return undefined;
      };
      // A method and a variable of one name. The method is named alone by its name with its parameters, and the
      // variable only by its key.
      expect(failure('Svc.total')).toEqual({
        code: 'COMPONENT_AMBIGUOUS',
        message: `"Svc.total" names 2 components: ${TOTAL_OF}, ${TOTAL}.`,
        hint: `Name the one you mean by its type and its name, or by its key: ApexClass:Svc.total(), ${TOTAL}.`,
        details: { component: 'Svc.total', snapshot: graph.snapshotId, candidates: [TOTAL_OF, TOTAL] },
      });
      expect(failure('ApexClass:Svc.total')).toMatchObject({ code: 'COMPONENT_AMBIGUOUS' });
      expect(found('ApexClass:Svc.total()')).toEqual([TOTAL_OF, []]);
      // A class and a Lightning web component of one name, each named by its type and its name.
      expect(failure('InvoiceList')).toMatchObject({
        code: 'COMPONENT_AMBIGUOUS',
        hint: 'Name the one you mean by its type and its name, or by its key: ApexClass:InvoiceList, LightningComponentBundle:invoiceList.',
      });
      expect(found('LightningComponentBundle:invoiceList')).toEqual([LIST_LWC, []]);
    });
  });

  it('stops at the depth that was asked for, and says whether references lead further', () => {
    const graph = graphOf([holds(A), holds(B, to(A)), holds(C, to(B)), holds(D, to(C))]);
    const keys = (depth: number | undefined): unknown => {
      const found = walk(graph, A, { depth });
      return [found.results.map((result) => result.key), found.beyondDepth];
    };
    expect(keys(1)).toEqual([[B], true]);
    expect(keys(2)).toEqual([[B, C], true]);
    expect(keys(3)).toEqual([[B, C, D], false]);
    expect(keys(7)).toEqual([[B, C, D], false]);
    expect(keys(undefined)).toEqual([[B, C, D], false]);
    // What lies beyond the depth and is already in the answer is not "further".
    const round = graphOf([holds(A, to(B)), holds(B, to(A))]);
    expect(walk(round, A, { depth: 1 })).toMatchObject({ results: [{ key: B }], beyondDepth: false });
  });

  it('gives what a component refers to, with the names that have no component', () => {
    const name = field('Account.Name');
    const nameless = (line: number, raw: string) => (from: ComponentKey) =>
      validateReference({
        from,
        to: null,
        toType: 'CustomField',
        toNameRaw: raw,
        kind: 'reads',
        origin: 'parser:formula',
        confidence: 'confirmed',
        resolution: 'unresolved',
        location: { file: fileOf(from), line, column: 9 },
      });
    const graph = graphOf([
      holds(A, to(B, 2), to(name, 3, { resolution: 'external' }), nameless(4, 'Gone__c')),
      holds(B, to(C), nameless(8, 'Lost__c')),
      holds(C),
    ]);
    const found = walk(graph, A, { direction: 'outgoing' });
    expect(outline(found, true)).toEqual([
      [name, 1, 'confirmed', `${A} > ${name}`],
      [B, 1, 'confirmed', `${A} > ${B}`],
      [C, 2, 'confirmed', `${A} > ${B} | ${B} > ${C}`],
    ]);
    // A component the snapshot refers to and does not hold has a key, and neither a name nor a file.
    expect(found.results[0]).toMatchObject({ key: name, type: 'CustomField', name: null, file: null });
    expect(found.unresolved).toEqual([
      {
        from: A,
        type: 'CustomField',
        name: 'Gone__c',
        kind: 'reads',
        origin: 'parser:formula',
        confidence: 'confirmed',
        resolution: 'unresolved',
        file: fileOf(A),
        line: 4,
        column: 9,
        depth: 1,
      },
      expect.objectContaining({ from: B, name: 'Lost__c', line: 8, depth: 2 }),
    ]);
    // A name without a component beyond the depth is something the answer leaves out.
    expect(
      walk(graphOf([holds(A, to(B)), holds(B, nameless(1, 'Lost__c'))]), A, { direction: 'outgoing', depth: 1 }),
    ).toMatchObject({ results: [{ key: B }], unresolved: [], beyondDepth: true });
    // What refers to a component never has such a name.
    expect(walk(graph, C).unresolved).toEqual([]);
  });

  it('finds the component a person names, by key, by type and name, and by name alone', () => {
    const same = 'Thing__c.Same';
    const permission = buildKey({ type: 'CustomPermission', fullName: 'Approve' });
    const resource = buildKey({ type: 'StaticResource', fullName: 'Logo' });
    const graph = graphOf([
      holds(THING),
      holds(A, to(field('Account.Name'), 1, { resolution: 'external' })),
      holds(field(same)),
      holds(rule(same)),
      holds(permission),
      holds(resource),
      holds(field('Contact.Glow__c')),
      holds(field('Contact.ns__Wick__c')),
      holds(field('Contact.Shown__c')),
      holds(field('PersonAccount.Shown__pc')),
    ]);
    const found = (named: string, types: readonly string[] = []): string =>
      findComponent(graph, named, types).component.key;
    // A field of the contact, named as an account, a person account or a business account shows it (decision record
    // 0218), in any case and with the prefix of a package, but not as another object shows it.
    expect(found('Account.Glow__pc')).toBe(field('Contact.Glow__c'));
    expect(found('customfield:PERSONACCOUNT.glow__PC')).toBe(field('Contact.Glow__c'));
    expect(found('BusinessAccount.ns__Wick__pc')).toBe(field('Contact.ns__Wick__c'));
    expect(codeOf(() => found('Lead.Glow__pc'))).toBe('COMPONENT_NOT_FOUND');
    expect(codeOf(() => found('Account.Glow__c'))).toBe('COMPONENT_NOT_FOUND');
    expect(codeOf(() => found('Account.Gone__pc'))).toBe('COMPONENT_NOT_FOUND');
    // A component the snapshot holds under that name is the one the name finds.
    expect(found('PersonAccount.Shown__pc')).toBe(field('PersonAccount.Shown__pc'));
    expect(found('Account.Shown__pc')).toBe(field('Contact.Shown__c'));
    expect(found(A)).toBe(A);
    expect(found('CustomField:Thing__c.A__c')).toBe(A);
    expect(found('customfield:THING__C.a__C')).toBe(A);
    expect(found('  Thing__c.A__c ')).toBe(A);
    expect(found('thing__c')).toBe(THING);
    // A component the snapshot only refers to, and the object that contains it.
    expect(found('Account.Name')).toBe(field('Account.Name'));
    expect(found('Account')).toBe(object('Account'));
    // A type the engine does not know by name is looked in when the snapshot has it.
    expect(codeOf(() => found('Logo'))).toBe('COMPONENT_NOT_FOUND');
    expect(found('Logo', ['StaticResource', 'CustomField'])).toBe(resource);
    // A type of the snapshot that no key can hold is not looked in, and is no error.
    expect(found('Logo', ['CustomObject.PilotAIGeneratedDescriptionEnrichment', 'StaticResource'])).toBe(resource);
    expect(found('Thing__c.A__c', ['CustomObject.PilotAIGeneratedDescriptionEnrichment'])).toBe(A);
    expect(found('StaticResource:Logo')).toBe(resource);
    // Every type of the logic tier is one the engine knows (decision record 0101).
    expect(found('Approve')).toBe(permission);
    expect(found('custompermission:APPROVE')).toBe(permission);
    // So a name that fits a class and a label the class only names fits both, as it does where the snapshot holds the
    // label: the engine does not choose.
    const greeting = buildKey({ type: 'ApexClass', fullName: 'Greeting' });
    const label = buildKey({ type: 'CustomLabel', fullName: 'Greeting' });
    const named = graphOf([holds(greeting, to(label))]);
    expect(codeOf(() => findComponent(named, 'Greeting', ['ApexClass']))).toBe('COMPONENT_AMBIGUOUS');
    expect(findComponent(named, 'ApexClass:Greeting', []).component.key).toBe(greeting);
    expect(findComponent(named, 'CustomLabel:Greeting', []).component.key).toBe(label);

    const failure = (named: string): unknown => {
      try {
        findComponent(graph, named, []);
      } catch (error) {
        return (error as { toJSON: () => unknown }).toJSON();
      }
      return undefined;
    };
    expect(failure(same)).toEqual({
      code: 'COMPONENT_AMBIGUOUS',
      message: `"${same}" names 2 components: ${field(same)}, ${rule(same)}.`,
      // Each is named by its type and its name as the source spells it, which names it alone.
      hint: 'Name the one you mean by its type and its name, or by its key: CustomField:THING__C.SAME, ValidationRule:THING__C.SAME.',
      details: { component: same, snapshot: graph.snapshotId, candidates: [field(same), rule(same)] },
    });
    expect(found(`ValidationRule:${same}`)).toBe(rule(same));
    expect(failure('Thing__c.Nope__c')).toMatchObject({
      code: 'COMPONENT_NOT_FOUND',
      message: 'The snapshot knows no component "Thing__c.Nope__c".',
      details: { component: 'Thing__c.Nope__c', snapshot: graph.snapshotId },
    });
    for (const named of ['', '   ', 'CustomField:Thing__c.Nope__c', field('Thing__c.Nope__c')]) {
      expect(codeOf(() => found(named))).toBe('COMPONENT_NOT_FOUND');
    }
    // A type that is none, and a name no key can hold.
    expect(codeOf(() => found('not a type:Thing__c.A__c'))).toBe('KEY_INVALID');
    expect(codeOf(() => found('Thing__c.\u0007'))).toBe('KEY_INVALID');
    // A name that fits one component, a key, and a type with a name fit nothing else.
    for (const named of ['thing__c', THING, 'CustomObject:Thing__c', 'Account']) {
      expect(findComponent(graph, named, []).sameName, named).toEqual([]);
    }
  });

  it('takes a name alone that fits an object and more for the object, and names the others', () => {
    const topics = buildKey({ type: 'TopicsForObjects', fullName: 'Thing__c' });
    const tab = buildKey({ type: 'CustomTab', fullName: 'Thing__c' });
    const graph = graphOf([holds(THING), holds(topics), holds(tab)]);
    // The two types are looked in because the snapshot has them: the engine does not know them by name.
    const types = ['CustomTab', 'TopicsForObjects'];
    expect(findComponent(graph, ' thing__C', types)).toMatchObject({
      component: { key: THING },
      sameName: [tab, topics],
    });
    expect(findComponent(graph, 'Thing__c', ['TopicsForObjects'])).toMatchObject({ sameName: [topics] });
    expect(findComponent(graph, 'Thing__c', [])).toMatchObject({ component: { key: THING }, sameName: [] });
    // An object the snapshot only refers to counts as one the name fits.
    const account = buildKey({ type: 'TopicsForObjects', fullName: 'Account' });
    const referred = graphOf([holds(account, to(object('Account'), 1, { resolution: 'external' }))]);
    expect(findComponent(referred, 'Account', types)).toMatchObject({
      component: { key: object('Account'), version: null },
      sameName: [account],
    });
    // Named with its type or by its key, a component is the one asked for, and nothing else is named.
    expect(findComponent(graph, 'TopicsForObjects:Thing__c', [])).toMatchObject({
      component: { key: topics },
      sameName: [],
    });
    expect(findComponent(graph, tab, [])).toMatchObject({ component: { key: tab }, sameName: [] });
    // Without an object among them, the name is still an error that lists them.
    const noObject = graphOf([holds(topics), holds(tab)]);
    expect(codeOf(() => findComponent(noObject, 'Thing__c', types))).toBe('COMPONENT_AMBIGUOUS');
    expect(findComponent(noObject, 'Thing__c', ['TopicsForObjects'])).toMatchObject({
      component: { key: topics },
      sameName: [],
    });
  });

  it('takes a name alone that fits a flow and its definition for the flow, and names the definition', () => {
    const definition = buildKey({ type: 'FlowDefinition', fullName: 'Invoice_After_Save' });
    const graph = graphOf([holds(flow('Invoice_After_Save')), holds(definition)]);
    const types = ['Flow', 'FlowDefinition'];
    expect(findComponent(graph, 'invoice_after_save', types)).toMatchObject({
      component: { key: flow('Invoice_After_Save') },
      sameName: [definition],
    });
    // Named with its type or by its key, the definition is the one asked for.
    expect(findComponent(graph, 'FlowDefinition:Invoice_After_Save', [])).toMatchObject({
      component: { key: definition },
      sameName: [],
    });
    // A flow and one other component that is no definition, such as a tab, are no flow and its definition.
    const tab = buildKey({ type: 'CustomTab', fullName: 'Invoice_After_Save' });
    const flowAndTab = graphOf([holds(flow('Invoice_After_Save')), holds(tab)]);
    expect(codeOf(() => findComponent(flowAndTab, 'Invoice_After_Save', ['Flow', 'CustomTab']))).toBe(
      'COMPONENT_AMBIGUOUS',
    );
    // A third component of the name makes it an error again, unless it is an object.
    const three = graphOf([holds(flow('Invoice_After_Save')), holds(definition), holds(tab)]);
    expect(codeOf(() => findComponent(three, 'Invoice_After_Save', [...types, 'CustomTab']))).toBe(
      'COMPONENT_AMBIGUOUS',
    );
    const withObject = graphOf([
      holds(flow('Thing__c')),
      holds(buildKey({ type: 'FlowDefinition', fullName: 'Thing__c' })),
      holds(THING),
    ]);
    expect(findComponent(withObject, 'Thing__c', types)).toMatchObject({ component: { key: THING } });
    // A definition and an element of a flow of that name are no flow and its definition.
    const update = element('Invoice_After_Save', 'Update_Account');
    const dotted = buildKey({ type: 'FlowDefinition', fullName: 'Invoice_After_Save.Update_Account' });
    expect(
      codeOf(() => findComponent(graphOf([holds(update), holds(dotted)]), 'Invoice_After_Save.Update_Account', types)),
    ).toBe('COMPONENT_AMBIGUOUS');
  });

  it('finds an element of a flow by the name of the flow and its own, alone or after the type', () => {
    const update = element('Invoice_After_Save', 'Update_Account');
    const graph = graphOf([holds(flow('Invoice_After_Save')), holds(update)]);
    const found = (named: string): string => findComponent(graph, named, []).component.key;
    expect(found('Invoice_After_Save.Update_Account')).toBe(update);
    expect(found(' invoice_after_save.UPDATE_ACCOUNT ')).toBe(update);
    expect(found('Flow:Invoice_After_Save.Update_Account')).toBe(update);
    // In lower case after the type, the name is also the key of a flow with a dot, which no flow has.
    expect(found('Flow:invoice_after_save.update_account')).toBe(update);
    expect(found('flow:invoice_after_save.update_account')).toBe(update);
    expect(found(update)).toBe(update);
    // A key is found in any case.
    expect(found('FLOW:Invoice_After_Save#Element:Update_Account')).toBe(update);
    expect(found('Invoice_After_Save')).toBe(flow('Invoice_After_Save'));
    for (const named of [
      'Invoice_After_Save.Nope',
      'Invoice_After_Save.Update_Account.More',
      '.Update_Account',
      'Invoice_After_Save.',
      'Flow:Invoice_After_Save.Nope',
      'Flow:invoice_after_save.nope',
      'Flow:Invoice_After_Save#element:Nope',
    ]) {
      expect(
        codeOf(() => found(named)),
        named,
      ).toBe('COMPONENT_NOT_FOUND');
    }
    // A field of the same name makes the name fit two components, and neither is an object.
    const same = field('Invoice_After_Save.Update_Account');
    const both = graphOf([holds(update), holds(same)]);
    expect(codeOf(() => findComponent(both, 'Invoice_After_Save.Update_Account', []))).toBe('COMPONENT_AMBIGUOUS');
    expect(findComponent(both, 'Flow:Invoice_After_Save.Update_Account', []).component.key).toBe(update);
    expect(findComponent(both, 'CustomField:Invoice_After_Save.Update_Account', []).component.key).toBe(same);
  });
});

describe('what an answer does not cover', () => {
  const type = (name: string, more: Partial<TypeCount> = {}): TypeCount => ({
    type: name,
    listed: 3,
    retrieved: 3,
    analysed: 3,
    listing: 'ok',
    ...more,
  });
  const none = { read: 0, analysis: 0, analysisWarnings: 0, hiddenCode: [] };
  /** The types the analysis of the snapshot read. */
  const READ = ['CustomField', 'CustomObject', 'ValidationRule'];
  const clean = {
    readErrors: 0,
    analysisErrors: 0,
    analysisWarnings: 0,
    hiddenCode: [],
    notHeld: 0,
    notListed: [],
    notListedCutOff: [],
  };

  it('is nothing when every type was analysed and nothing is missing', () => {
    const gaps = impactGaps([type('CustomField'), type('CustomObject', { listed: 0, retrieved: 0 })], none, READ);
    expect(gaps).toEqual({ notAnalysed: [], partial: [], ...clean });
    expect([coversEverything(gaps), mayMissSomething(gaps)]).toEqual([true, false]);
    // A type of which the source has nothing is not one that was left out.
    expect(coversEverything(impactGaps([type('Flow', { listed: 0, retrieved: 0, analysed: 0 })], none, READ))).toBe(
      true,
    );
  });

  it('names the types that were not analysed, sorted, and misses nothing it claims to cover', () => {
    const gaps = impactGaps(
      [
        type('Flow', { analysed: 0 }),
        type('CustomField'),
        type('ApexClass', { listed: 5, retrieved: 4, analysed: 0 }),
        // A type that was listed and of which nothing came back, one that could not be listed, and one that
        // Salesforce never lists.
        type('Report', { listed: 2, retrieved: 0, analysed: 0 }),
        type('Dashboard', { listed: 0, retrieved: 0, analysed: 0, listing: 'failed' }),
        type('StandardValueSet', { listed: 0, retrieved: 0, analysed: 0, listing: 'unlistable' }),
      ],
      none,
      READ,
    );
    expect(gaps.notAnalysed).toEqual([
      { type: 'ApexClass', listed: 5, retrieved: 4, listing: 'ok', readInPart: false },
      { type: 'Dashboard', listed: 0, retrieved: 0, listing: 'failed', readInPart: false },
      { type: 'Flow', listed: 3, retrieved: 3, listing: 'ok', readInPart: false },
      { type: 'Report', listed: 2, retrieved: 0, listing: 'ok', readInPart: false },
      { type: 'StandardValueSet', listed: 0, retrieved: 0, listing: 'unlistable', readInPart: false },
    ]);
    expect(gaps.partial).toEqual([]);
    expect([coversEverything(gaps), mayMissSomething(gaps)]).toEqual([false, false]);
  });

  it('names a type that was not analysed of which only components the source did not list came back', () => {
    // The source listed no label, and handed out its file: the snapshot holds a component of the type.
    const types = [type('CustomField'), type('CustomLabels', { listed: 0, retrieved: 0, analysed: 0 })];
    expect(impactGaps(types, none, READ).notAnalysed).toEqual([]);
    const gaps = impactGaps(types, none, READ, new Set(['CustomLabels', 'CustomField']));
    expect(gaps.notAnalysed).toEqual([
      { type: 'CustomLabels', listed: 0, retrieved: 0, listing: 'ok', readInPart: false },
    ]);
    expect(gaps.partial).toEqual([]);
    expect([coversEverything(gaps), mayMissSomething(gaps)]).toEqual([false, false]);
  });

  it('names the analysed types the snapshot holds in part, which an answer may miss something of', () => {
    const gaps = impactGaps(
      [
        type('CustomField', { listed: 60, retrieved: 54, analysed: 54 }),
        type('ValidationRule', { listing: 'failed' }),
        // The parts found inside the files of objects count more than was listed. Nothing is missing.
        type('CustomObject', { listed: 5, retrieved: 5, analysed: 7 }),
        type('RecordType', { listed: 0, retrieved: 0, analysed: 2, listing: 'unlistable' }),
      ],
      none,
      [...READ, 'RecordType'],
    );
    expect(gaps).toEqual({
      notAnalysed: [],
      partial: [
        { type: 'CustomField', listed: 60, retrieved: 54, listing: 'ok', readInPart: false },
        { type: 'ValidationRule', listed: 3, retrieved: 3, listing: 'failed', readInPart: false },
      ],
      ...clean,
    });
    expect([coversEverything(gaps), mayMissSomething(gaps)]).toEqual([false, true]);
  });

  it('counts a type as analysed only where the analysis lists it, and by its analysed components without a list', () => {
    // A type of which the analysis read components without listing it, as it did for classes before decision record
    // 0101, is not covered (decision record 0084). A class that is missing is then no gap that makes the answer miss
    // something.
    const types = [
      type('ApexClass', { listed: 10, retrieved: 9, analysed: 40 }),
      type('CustomField', { listed: 3, retrieved: 3, analysed: 3 }),
    ];
    const gaps = impactGaps(types, none, READ);
    expect(gaps.notAnalysed).toEqual([
      { type: 'ApexClass', listed: 10, retrieved: 9, listing: 'ok', readInPart: false },
    ]);
    expect(gaps.partial).toEqual([]);
    expect(mayMissSomething(gaps)).toBe(false);
    // An analysis that kept no list is judged by what it analysed.
    const old = impactGaps(types, none, null);
    expect(old.notAnalysed).toEqual([]);
    expect(old.partial).toEqual([{ type: 'ApexClass', listed: 10, retrieved: 9, listing: 'ok', readInPart: false }]);
  });

  it('names a type read in part as not analysed, and as missing something where the snapshot holds less of it', () => {
    const inPart = ['ApexPage', 'AuraDefinitionBundle', 'LightningComponentBundle'];
    const types = [
      type('ApexPage', { listed: 2, retrieved: 2, analysed: 2 }),
      type('AuraDefinitionBundle', { listed: 0, retrieved: 0, analysed: 0 }),
      type('CustomField'),
      type('LightningComponentBundle', { listed: 10, retrieved: 9, analysed: 9 }),
    ];
    // What is not read of it can refer to anything, as a type that is not analysed. What is read of it, the answer
    // claims to cover: a component of it that is missing can refer through that as well (decision record 0101).
    const gaps = impactGaps(types, none, READ, new Set(), new Map(), inPart);
    expect(gaps.notAnalysed).toEqual([
      { type: 'ApexPage', listed: 2, retrieved: 2, listing: 'ok', readInPart: true },
      { type: 'LightningComponentBundle', listed: 10, retrieved: 9, listing: 'ok', readInPart: true },
    ]);
    expect(gaps.partial).toEqual([
      { type: 'LightningComponentBundle', listed: 10, retrieved: 9, listing: 'ok', readInPart: true },
    ]);
    expect([coversEverything(gaps), mayMissSomething(gaps)]).toEqual([false, true]);
    // Held whole, it makes an answer not complete, and does not make it miss something.
    const whole = impactGaps(types.slice(0, 3), none, READ, new Set(), new Map(), inPart);
    expect(whole.partial).toEqual([]);
    expect([coversEverything(whole), mayMissSomething(whole)]).toEqual([false, false]);
    // A type the analysis lists and reads in part as well counts as read in part.
    expect(impactGaps(types, none, [...READ, 'ApexPage'], new Set(), new Map(), inPart).notAnalysed[0]).toEqual({
      type: 'ApexPage',
      listed: 2,
      retrieved: 2,
      listing: 'ok',
      readInPart: true,
    });
  });

  it('does not take a type for partial for the components of packages that the answer does not count', () => {
    const types = [
      type('CustomField', { listed: 60, retrieved: 54, analysed: 54 }),
      type('Flow', { listed: 10, retrieved: 8, analysed: 8 }),
      type('ValidationRule', { listed: 4, retrieved: 3, analysed: 3, listing: 'failed' }),
    ];
    // The six fields that did not come back are of packages, one of the two flows is, and so is the rule. A type
    // that could not be listed stays.
    const ofPackages = new Map([
      ['CustomField', 6],
      ['Flow', 1],
      ['ValidationRule', 1],
    ]);
    const gaps = impactGaps(types, none, [...READ, 'Flow'], new Set(), ofPackages);
    expect(gaps.partial).toEqual([
      { type: 'Flow', listed: 10, retrieved: 8, listing: 'ok', readInPart: false },
      { type: 'ValidationRule', listed: 4, retrieved: 3, listing: 'failed', readInPart: false },
    ]);
    const counted = impactGaps(types, none, [...READ, 'Flow']);
    expect(counted.partial.map((gap) => gap.type)).toEqual(['CustomField', 'Flow', 'ValidationRule']);
  });

  it('names a type the configuration leaves out: as not analysed, or as missing if the analysis reads it', () => {
    const leftOut = type('EmailTemplate', { listed: 0, retrieved: 0, analysed: 0, listing: 'excluded' });
    const notRead = impactGaps([type('CustomField'), leftOut], none, READ);
    expect(notRead.notAnalysed).toEqual([
      { type: 'EmailTemplate', listed: 0, retrieved: 0, listing: 'excluded', readInPart: false },
    ]);
    expect(notRead.partial).toEqual([]);
    expect([coversEverything(notRead), mayMissSomething(notRead)]).toEqual([false, false]);
    // Once an analyser reads the type, an answer claims to cover it, and the snapshot holds nothing of it.
    const read = impactGaps([type('CustomField'), leftOut], none, [...READ, 'EmailTemplate']);
    expect(read.notAnalysed).toEqual([]);
    expect(read.partial).toEqual([
      { type: 'EmailTemplate', listed: 0, retrieved: 0, listing: 'excluded', readInPart: false },
    ]);
    expect([coversEverything(read), mayMissSomething(read)]).toEqual([false, true]);
  });

  it('takes a type the analysis reads as analysed also when the snapshot holds nothing of it', () => {
    const types = [
      type('CustomField'),
      // Four rules are listed and none came back, and the fields of the org could not be listed at all.
      type('ValidationRule', { listed: 4, retrieved: 0, analysed: 0 }),
      type('CustomObject', { listed: 0, retrieved: 0, analysed: 0, listing: 'failed' }),
      // The same of a type no analyser reads.
      type('Report', { listed: 4, retrieved: 0, analysed: 0 }),
    ];
    const gaps = impactGaps(types, none, READ);
    expect(gaps.partial).toEqual([
      { type: 'CustomObject', listed: 0, retrieved: 0, listing: 'failed', readInPart: false },
      { type: 'ValidationRule', listed: 4, retrieved: 0, listing: 'ok', readInPart: false },
    ]);
    expect(gaps.notAnalysed).toEqual([{ type: 'Report', listed: 4, retrieved: 0, listing: 'ok', readInPart: false }]);
    expect(mayMissSomething(gaps)).toBe(true);
    // A type that is read and of which the source has nothing misses nothing.
    expect(impactGaps([type('ValidationRule', { listed: 0, retrieved: 0, analysed: 0 })], none, READ)).toEqual({
      notAnalysed: [],
      partial: [],
      ...clean,
    });
    // An analysis that kept no list of its types: the number of analysed components decides alone.
    const old = impactGaps(types, none, null);
    expect(old.partial).toEqual([]);
    expect(old.notAnalysed.map((gap) => gap.type)).toEqual(['CustomObject', 'Report', 'ValidationRule']);
  });

  it('counts an error of the reading or of the analysis as something an answer may miss', () => {
    for (const errors of [
      { ...none, read: 1 },
      { ...none, analysis: 2 },
    ]) {
      const gaps = impactGaps([type('CustomField')], errors, READ);
      expect(gaps).toMatchObject({ readErrors: errors.read, analysisErrors: errors.analysis });
      expect([coversEverything(gaps), mayMissSomething(gaps)]).toEqual([false, true]);
    }
  });

  it('is not complete with a warning of the analysis or a component the snapshot does not hold', () => {
    // A name that was not followed can be a reference the answer lacks. It is not an error, and the exit code
    // follows errors.
    const warned = impactGaps([type('CustomField')], { ...none, analysisWarnings: 3 }, READ);
    expect(warned).toEqual({ notAnalysed: [], partial: [], ...clean, analysisWarnings: 3 });
    expect([coversEverything(warned), mayMissSomething(warned)]).toEqual([false, false]);
    // Nor is the code that Salesforce hides an error (decision record 0253).
    const hiddenCode = [{ type: 'ApexClass', components: 2 }];
    const hidden = impactGaps([type('CustomField')], { ...none, hiddenCode }, READ);
    expect(hidden).toEqual({ notAnalysed: [], partial: [], ...clean, hiddenCode });
    expect([coversEverything(hidden), mayMissSomething(hidden)]).toEqual([false, false]);
    const outside = { ...impactGaps([type('CustomField')], none, READ), notHeld: 1 };
    expect([coversEverything(outside), mayMissSomething(outside)]).toEqual([false, false]);
  });

  it('may miss something with a component the org did not list, and not where more may be reported', () => {
    // Salesforce reports that a component of an analysed type refers to a component of the answer, and the snapshot
    // does not hold it: something of an analysed type was not read (decision record 0226).
    const covered = impactGaps([type('CustomField')], none, READ);
    const named = {
      ...covered,
      notListed: [{ type: 'EmailTemplate', name: 'Reminder_Note', refersTo: field('Invoice__c.Amount__c') }],
    };
    expect([coversEverything(named), mayMissSomething(named)]).toEqual([false, true]);
    // That Salesforce may report more of them of a type is no more than a warning is.
    const more = { ...covered, notListedCutOff: ['EmailTemplate'] };
    expect([coversEverything(more), mayMissSomething(more)]).toEqual([false, false]);
  });
});
