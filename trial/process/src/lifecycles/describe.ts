/**
 * Writes the lifecycles as a report, of the same shape as that of the finder from flows and with the same parts where a
 * part means the same. The steps are the moves, and a branch stands where a state has several moves out.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { conditionText } from '../facts/conditions.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import { weakest, type Place } from '../facts/model.ts';
import type { Taken } from '../finder/chain.ts';
import {
  coverageOf,
  Evidence,
  Labels,
  linksOf,
  partsOf,
  stepOf,
  together,
  unknownsOf,
  whoOf,
  type Step,
} from '../finder/describe.ts';
import type { Processes } from '../finder/entries.ts';
import { variantsOf } from '../finder/variants.ts';
import type { ListedProcess, Outcome, ProcessReport } from '../report.ts';
import type { LeftApart, Lifecycle } from './find.ts';
import { isBirth, nameOfAct, takenIn } from './origins.ts';
import { NO_STATE } from './moves.ts';
import type { Ending, UserMove } from './states.ts';

export function reportOf(
  facts: ProjectFacts,
  lifecycles: readonly Lifecycle[],
  leftApart: readonly LeftApart[],
  apart: Pick<Processes, 'processes' | 'housekeeping' | 'withoutRecord' | 'notStarted'>,
): ProcessReport {
  const labels = new Labels(facts);
  const listed = new Set<ComponentKey>();
  const rested = new Set<string>();
  const processes = lifecycles.map((one) => {
    for (const { piece } of one.process.chain.visits) for (const key of piece.runs) listed.add(key);
    const { process, parts } = listedLifecycle(one, facts, labels);
    for (const part of parts) rested.add(part);
    return process;
  });
  // What only tidies, and a schedule whatever it writes, where it is a part of no lifecycle that is listed.
  const scheduled = apart.processes.flatMap(({ starts, later }) => [
    ...starts.flatMap(({ kind, piece }) => (kind === 'schedule' ? [piece] : [])),
    ...later.filter(({ listener }) => listener === null),
  ]);
  const housekeeping = [...new Map([...apart.housekeeping, ...scheduled].map((one) => [one.key, one])).values()]
    .filter(({ key }) => !listed.has(key))
    .sort((one, other) => (one.key < other.key ? -1 : 1));
  const placesOf = (all: readonly { readonly place: Place }[]): Place[] => all.map(({ place }) => place);
  return {
    schema: 'process-report/0-trial',
    finder: 'lifecycles',
    apex: facts.usesApex,
    processes: processes.sort((one, other) => (one.key < other.key ? -1 : 1)),
    housekeeping: placesOf(housekeeping),
    withoutRecord: placesOf(apart.withoutRecord),
    notStarted: placesOf(apart.notStarted),
    leftApart: leftApart.map(({ field: { field }, why }) => ({
      component: field.key,
      path: field.place?.path ?? '',
      line: field.place?.line ?? 1,
      why,
    })),
    unknowns: unknownsOf(rested, facts, false),
    labels: labels.all(),
    coverage: coverageOf(facts, listed),
  };
}

function listedLifecycle(
  { process, types, states, moves, companions }: Lifecycle,
  facts: ProjectFacts,
  labels: Labels,
): { readonly process: ListedProcess; readonly parts: ReadonlySet<string> } {
  const { objects } = facts;
  const { chain, mainRecord, field: key } = process;
  const evidence = new Evidence();
  const starts = process.starts.map(({ kind, piece }) => {
    labels.component(piece.key);
    return { kind, component: piece.key, who: whoOf(kind, piece, facts), at: evidence.at([piece.place]) };
  });
  labels.object(mainRecord);
  if (key !== null) labels.field(key);
  for (const type of types ?? []) labels.add(type.key, type.label);

  const taken = new Map(takenIn(chain).map((one) => [nameOfAct(one.act), one]));
  const steps = stepsOf(taken);
  const conditionOf = ({ when, shared }: Taken['act']): string =>
    shared > 0 ? 'a condition of Apex, which is not read' : conditionText(when);
  const branches = new Map<string, ListedProcess['branches'][number]>();
  for (const { state, moves: out } of states.forks()) {
    for (const { deed, to } of out) {
      const { act } = deed;
      const where = to === null ? 'a state that is not written out' : to === '' ? 'no state' : to;
      const when = `${state} to ${where}: ${conditionOf(act)}`;
      // One method that several starts lead to is one way out of the state.
      const name = JSON.stringify([act.key, when]);
      if (!branches.has(name)) branches.set(name, { key: act.key, when, at: evidence.at([act.place]) });
    }
  }
  const endings = states.endings();
  // What moves together with the state ends where the state does, and a document may name either.
  const last = new Set(endings.flatMap((one) => one.moves.map(({ deed }) => nameOfAct(deed.act))));
  const outcomes = [
    ...(key === null ? [] : outcomesOf(key, endings)),
    ...companions.flatMap(({ field, moves: own }) => {
      const into = own.filter(({ deed, to }) => to !== NO_STATE && last.has(nameOfAct(deed.act)));
      const byState = Map.groupBy(into, ({ to }) => to);
      return outcomesOf(
        field,
        [...byState].map(([state, all]) => ({ state, moves: all, byUser: null })),
      );
    }),
  ];
  const found = variantsOf(process, facts);
  // The plan gives a lifecycle the variants of configuration rows, and no other ones.
  const isOfRows = found.rowsOf.length > 0;
  const rowsOf = isOfRows ? found.rowsOf : [];
  const links = linksOf(process, rowsOf, false);
  const startsInApex = process.starts.some(
    ({ kind, piece }) => kind === 'page' || kind === 'component' || piece.acts.some(({ shared }) => shared > 0),
  );
  const parts = partsOf(process, rowsOf);
  return {
    process: {
      key: process.key,
      name: nameOf(),
      mainRecord: objects.nameOf(mainRecord),
      starts,
      steps,
      branches: [...branches.values()],
      outcomes,
      variants: (isOfRows ? found.variants : []).map(({ key: name, selects, path, from, places }) => {
        for (const [selected, value] of selects) labels.selecting(mainRecord, selected, value);
        for (const one of path) labels.approver(one);
        return { key: name, selects: Object.fromEntries(selects), path, from, at: evidence.at(places) };
      }),
      tier: weakest(
        ...links.map(({ tier }) => tier),
        startsInApex || states.userMoves.length > 0 ? 'probable' : 'confirmed',
      ),
      evidence: evidence.places,
      links,
      unknowns: unknownsOf(parts, facts),
    },
    parts,
  };

  function nameOf(): string {
    const object = objects.objects.get(mainRecord)?.label ?? objects.nameOf(mainRecord);
    const of = types === null ? '' : ` (${types.map(({ label, name }) => label ?? name).join(', ')})`;
    if (key === null) return `${object}${of}`;
    const { label, name } = objects.field(key);
    return `${object}: ${label ?? name}${of}`;
  }

  /** The moves in the order in which a record comes to the states they lead to. What creates it stands first. */
  function stepsOf(acts: ReadonlyMap<string, Taken>): Step[] {
    const turns = new Map<string, readonly [turn: number, place: number]>();
    const turnOf = (name: string, turn: number, place: number): void => {
      const known = turns.get(name);
      if (known === undefined || turn < known[0] || (turn === known[0] && place < known[1]))
        turns.set(name, [turn, place]);
    };
    for (const { act } of acts.values())
      if (act.effect?.object === mainRecord && act.effect.save === 'own' && act.effect.events.includes('create'))
        turnOf(nameOfAct(act), 0, 0);
    for (const move of moves) {
      const { deed, to, atBirth } = move;
      const isSetting = atBirth && to !== null && states.first.has(to);
      turnOf(nameOfAct(deed.act), isBirth(deed) ? 0 : isSetting ? 1 : 2, states.placeOf(move));
    }
    interface Placed {
      readonly step: Step;
      readonly turn: readonly [number, number];
      readonly name: string;
    }
    const placed: Placed[] = [...turns].flatMap(([name, turn]) => {
      const one = acts.get(name);
      const step = one === undefined ? null : stepOf(one, facts, evidence, labels);
      return step === null ? [] : [{ step, turn, name }];
    });
    placed.push(
      ...states.userMoves.map((move): Placed => {
        const step = stepOfUser(move);
        return { step, turn: [2, states.placeOf(move)], name: `${step.key} ${move.to}` };
      }),
    );
    placed.sort(
      (one, other) => one.turn[0] - other.turn[0] || one.turn[1] - other.turn[1] || (one.name < other.name ? -1 : 1),
    );
    // A flow that two callers share has its steps once, and so has a method that many triggers reach.
    const steps = new Map<string, Step>();
    for (const { step, name } of placed) {
      const of = step.key.startsWith('PathAssistant:') ? name : `${step.key} ${step.kind}`;
      const before = steps.get(of);
      const writes = new Map(
        [...(before?.writes ?? []), ...(step.writes ?? [])].map((one) => [JSON.stringify(one), one]),
      );
      steps.set(of, before === undefined ? step : together(before, step, [...writes.values()]));
    }
    return [...steps.values()];
  }

  /** What a user does on a path. No component does it, so the path that shows the state stands for it. */
  function stepOfUser({ to, path }: UserMove): Step {
    if (key !== null) labels.field(key, to);
    labels.add(path.key, path.label);
    const field = key === null ? '' : `${objects.nameOf(mainRecord)}.${objects.field(key).name}`;
    return {
      key: path.key,
      kind: 'update',
      writes: [{ field, value: to }],
      tier: 'probable',
      at: evidence.at([placeOnPath({ to, path })]),
    };
  }

  function outcomesOf(field: ComponentKey, ends: readonly Ending[]): Outcome[] {
    return ends.map(({ state, moves: into, byUser }): Outcome => {
      labels.field(field, state);
      const tiers = into.flatMap(({ deed }) => taken.get(nameOfAct(deed.act))?.tier ?? []);
      // The surest of the ways to it counts.
      const surest = tiers.find((one) => tiers.every((other) => weakest(one, other) === other)) ?? 'probable';
      const places = byUser === null ? into.map(({ deed }) => deed.act.place) : [placeOnPath(byUser)];
      return {
        object: objects.nameOf(mainRecord),
        field: objects.field(field).name,
        value: state,
        checkable: state !== null,
        // Where a user goes on along a path, one can take the record out of any state.
        tier: byUser === null ? weakest(surest, states.userMoves.length > 0 ? 'probable' : 'confirmed') : 'probable',
        at: evidence.at(places),
      };
    });
  }
}

/** Where a path shows a state. It names only the states that it has something to say of. */
const placeOnPath = ({ to, path }: UserMove): Place => ({
  ...path.place,
  line: path.steps.find(({ value }) => value === to)?.line ?? path.place.line,
});
