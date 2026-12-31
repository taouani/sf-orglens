/**
 * Joins the lifecycles of a record into one entry, for each group of its record types. The state fields of a record tell
 * one story: how far it is, how it was answered and why. An entry for each of them would tell it several times.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { weakest, type Place } from '../facts/model.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import { Evidence, linksOf, together, unknownsOf, type Step } from '../finder/describe.ts';
import type { Process } from '../finder/entries.ts';
import type { ListedProcess } from '../report.ts';

/** A lifecycle as the report lists it, with what the joined entry is counted from. */
export interface Listed {
  readonly process: ListedProcess;
  readonly parts: ReadonlySet<string>;
  readonly found: Process;
  readonly rowsOf: readonly ComponentKey[];
}

/** The lifecycles that one entry stands for: those of a record that differ in the state field alone. */
export const sameRecord = ({ process }: Listed): string => {
  const [, types = ''] = process.key.split('>', 2);
  return `${process.mainRecord} ${types}`;
};

const each = <T>(all: readonly T[], nameOf: (one: T) => string): T[] =>
  [...new Map(all.toReversed().map((one) => [nameOf(one), one])).values()].toReversed();

/** The place that a number stands for. The keys in a report made here are those the facts gave. */
const placeAt = ({ evidence }: ListedProcess, index: number): Place[] => {
  const place = evidence[index];
  return place === undefined ? [] : [{ ...place, component: place.component as ComponentKey }];
};

/** One entry for several lifecycles of a record. The first gives it its key and its name. */
export function joined(all: readonly [Listed, ...Listed[]], facts: ProjectFacts): Listed {
  const [first, ...others] = all;
  if (others.length === 0) return first;
  const evidence = new Evidence();
  /** A part of one of the lifecycles, with its places as the joined entry numbers them. */
  const moved = <T extends { readonly at: readonly number[] }>(of: (process: ListedProcess) => readonly T[]): T[] =>
    all.flatMap(({ process }) =>
      of(process).map((one) => ({ ...one, at: evidence.at(one.at.flatMap((index) => placeAt(process, index))) })),
    );
  const starts = each(
    moved(({ starts: own }) => own),
    ({ kind, component }) => `${kind} ${component}`,
  );
  const steps = new Map<string, Step>();
  for (const step of moved(({ steps: own }) => own)) {
    // What a user does on a path is a step for each state.
    const isOfUser = step.key.startsWith('PathAssistant:');
    const name = `${step.key} ${step.kind}${isOfUser ? JSON.stringify(step.writes) : ''}`;
    const before = steps.get(name);
    const writes = each([...(before?.writes ?? []), ...(step.writes ?? [])], (one) => JSON.stringify(one));
    steps.set(
      name,
      before === undefined ? step : { ...together(before, step, writes), at: [...new Set([...before.at, ...step.at])] },
    );
  }
  const branches = each(
    moved(({ branches: own }) => own),
    ({ key, when }) => `${key} ${when}`,
  );
  const outcomes = each(
    moved(({ outcomes: own }) => own),
    ({ field, value }) => JSON.stringify([field, value]),
  );
  const variants = each(
    moved(({ variants: own }) => own),
    ({ key }) => key.toLowerCase(),
  );
  const chains = all.map(({ found }) => found.chain);
  const chain: Process['chain'] = {
    starts: each(
      chains.flatMap((one) => one.starts),
      ({ key }) => key,
    ),
    visits: each(
      chains.flatMap((one) => one.visits),
      ({ piece }) => piece.key,
    ),
    links: each(
      chains.flatMap((one) => one.links),
      ({ from, to, kind }) => `${from.piece} ${from.id} ${kind} ${to}`,
    ),
  };
  const found: Process = { ...first.found, chain };
  const rowsOf = [...new Set(all.flatMap((one) => one.rowsOf))];
  const parts = new Set(all.flatMap((one) => [...one.parts]));
  const inDoubt = all.reduce((sum, { process }) => sum + (process.outcomesInDoubt ?? 0), 0);
  return {
    process: {
      ...first.process,
      starts,
      steps: [...steps.values()],
      branches,
      outcomes,
      ...(inDoubt === 0 ? {} : { outcomesInDoubt: inDoubt }),
      variants,
      tier: weakest(...all.map(({ process }) => process.tier)),
      evidence: evidence.places,
      links: linksOf(found, rowsOf, false),
      unknowns: unknownsOf(parts, facts),
    },
    parts,
    found,
    rowsOf,
  };
}
