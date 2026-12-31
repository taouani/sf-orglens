/**
 * Writes the lifecycles as a report, of the same shape as that of the finder from flows and with the same parts where a
 * part means the same. The steps are the moves, and a branch stands where a state has several moves out.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { conditionText } from '../facts/conditions.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import { weakest, type Place } from '../facts/model.ts';
import { isRecordType } from '../facts/objects.ts';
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
  startOf,
  type Step,
} from '../finder/describe.ts';
import type { Processes } from '../finder/entries.ts';
import type { FoundVariant } from '../finder/read-rows.ts';
import { variantsOf } from '../finder/variants.ts';
import type { ListedProcess, Outcome, ProcessReport } from '../report.ts';
import { strengthOf, type LeftApart, type Lifecycle } from './find.ts';
import { joined, sameRecord, type Listed } from './join.ts';
import { nameOfAct, takenIn } from './origins.ts';
import { NO_STATE } from './moves.ts';
import { placeOnPath, type Ending, type UserMove } from './states.ts';

/** Puts the state field that says the most of a record first (`strengthOf`). */
const bySayingMost =
  ({ stateFields }: ProjectFacts) =>
  ({ process: one }: Lifecycle, { process: other }: Lifecycle): number => {
    const [first, second] = [one, other].map(({ field }) => (field === null ? undefined : stateFields.get(field)));
    return first === undefined || second === undefined ? 0 : strengthOf(first, second);
  };

export function reportOf(
  facts: ProjectFacts,
  lifecycles: readonly Lifecycle[],
  leftApart: readonly LeftApart[],
  apart: Pick<Processes, 'processes' | 'housekeeping' | 'withoutRecord' | 'notStarted' | 'unreachable'>,
): ProcessReport {
  const labels = new Labels(facts);
  const listed = new Set<ComponentKey>();
  const rested = new Set<string>();
  const all = lifecycles.toSorted(bySayingMost(facts)).map((one) => {
    for (const { piece } of one.process.chain.visits) for (const key of piece.runs) listed.add(key);
    const lifecycle = listedLifecycle(one, facts, labels);
    for (const part of lifecycle.parts) rested.add(part);
    return lifecycle;
  });
  const alike = [...Map.groupBy(all, sameRecord).values()];
  const processes = alike.flatMap(([first, ...others]) =>
    first === undefined ? [] : [joined([first, ...others], facts).process],
  );
  // A state field has no entry of its own where another one of the same record has it, and is said to be there.
  const heads = new Set(alike.flatMap(([first]) => first?.found.field ?? []));
  const inOthers = new Set(all.flatMap(({ found: { field } }) => (field === null || heads.has(field) ? [] : [field])));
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
    unreachable: placesOf(apart.unreachable),
    leftApart: [
      ...leftApart,
      ...[...inOthers].flatMap((one) => {
        const field = facts.stateFields.get(one);
        return field === undefined ? [] : [{ field, why: 'told-with-another-field' as const }];
      }),
    ]
      .map(({ field: { field }, why }) => ({
        component: field.key,
        path: field.place?.path ?? '',
        line: field.place?.line ?? 1,
        why,
      }))
      .sort((one, other) => (one.component < other.component ? -1 : 1)),
    unknowns: unknownsOf(rested, facts, false),
    labels: labels.all(),
    coverage: coverageOf(facts, listed),
  };
}

function listedLifecycle(
  { process, types, ofTypes, states, moves, births, companions }: Lifecycle,
  facts: ProjectFacts,
  labels: Labels,
): Listed {
  const { objects } = facts;
  const { chain, mainRecord, field: key } = process;
  const evidence = new Evidence();
  const starts = process.starts.map((one) => startOf(one, facts, evidence, labels));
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
        [...byState].map(([state, all]) => ({ state, moves: all, named: null, isSure: true })),
      );
    }),
  ];
  const inDoubt = endings.filter(({ isSure }) => !isSure).length;
  const { variants, rowsOf } = variantsOf(process, facts);
  const links = linksOf(process, rowsOf, false);
  const startsInApex = process.starts.some(
    ({ kind, piece }) => kind === 'page' || kind === 'component' || piece.acts.some(({ shared }) => shared > 0),
  );
  const parts = partsOf(process, rowsOf);
  return {
    process: {
      key: process.key,
      ...nameOf(),
      mainRecord: objects.nameOf(mainRecord),
      starts,
      steps,
      branches: [...branches.values()],
      outcomes,
      ...(inDoubt === 0 ? {} : { outcomesInDoubt: inDoubt }),
      variants: withoutOthers(variants).map(({ key: name, selects, path, from, places }) => {
        for (const [selected, value] of selects) labels.selecting(mainRecord, selected, value);
        for (const one of path) labels.approver(one);
        return { key: name, selects: Object.fromEntries(selects), path, from, at: evidence.at(places) };
      }),
      tier: weakest(
        ...links.map(({ tier }) => tier),
        // Where no move was read, people take the record through the states, and only what waits for one says so.
        startsInApex || states.userMoves.length > 0 || !moves.some((one) => states.isStep(one))
          ? 'probable'
          : 'confirmed',
      ),
      evidence: evidence.places,
      links,
      unknowns: unknownsOf(parts, facts),
    },
    parts,
    found: process,
    rowsOf,
  };

  /**
   * The variants without those of record types whose records go another way. Where that leaves one, it is the lifecycle
   * itself and no way beside others.
   */
  function withoutOthers(all: readonly FoundVariant[]): readonly FoundVariant[] {
    const own = all.filter(({ selects }) => {
      const type = [...selects].find(([field]) => isRecordType(field))?.[1];
      return type === undefined || ofTypes === null || ofTypes.some(({ name }) => foldName(name) === foldName(type));
    });
    return own.length === all.length || own.length > 1 ? own : [];
  }

  function nameOf(): Pick<ListedProcess, 'name' | 'nameFrom'> {
    const label = objects.objects.get(mainRecord)?.label ?? null;
    const field = key === null ? null : objects.field(key);
    const object = `${label ?? objects.nameOf(mainRecord)}${field === null ? '' : `: ${field.label ?? field.name}`}`;
    const of = types === null ? '' : ` (${types.map((one) => one.label ?? one.name).join(', ')})`;
    const isLabelled =
      label !== null && field?.label !== null && (types ?? []).every((one) => one.label !== null && one.label !== '');
    return { name: `${object}${of}`, nameFrom: isLabelled ? 'label' : 'component' };
  }

  /** The moves in the order in which a record comes to the states they lead to. What creates it stands first. */
  function stepsOf(acts: ReadonlyMap<string, Taken>): Step[] {
    const turns = new Map<string, readonly [turn: number, place: number]>();
    const turnOf = (name: string, turn: number, place: number): void => {
      const known = turns.get(name);
      if (known === undefined || turn < known[0] || (turn === known[0] && place < known[1]))
        turns.set(name, [turn, place]);
    };
    for (const { act } of births) turnOf(nameOfAct(act), 0, 0);
    for (const move of moves) turnOf(nameOfAct(move.deed.act), 1, states.placeOf(move));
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
        return { step, turn: [1, states.placeOf({ to: move.to, from: null })], name: `${step.key} ${move.to}` };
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
    return ends.map(({ state, moves: into, named, isSure }): Outcome => {
      labels.field(field, state);
      const tiers = into.flatMap(({ deed, tier }) => {
        const one = taken.get(nameOfAct(deed.act));
        return one === undefined ? [] : [weakest(one.tier, tier)];
      });
      // The surest of the ways to it counts.
      const surest = tiers.find((one) => tiers.every((other) => weakest(one, other) === other)) ?? 'probable';
      const places = named ?? into.map(({ deed }) => deed.act.place);
      const isOfPeople = named !== null || states.userMoves.length > 0;
      return {
        object: objects.nameOf(mainRecord),
        field: objects.field(field).name,
        value: state,
        checkable: state !== null,
        // Where a user goes on along a path, one can take the record out of any state.
        tier: weakest(surest, isOfPeople || !isSure ? 'probable' : 'confirmed'),
        at: evidence.at(places),
      };
    });
  }
}
