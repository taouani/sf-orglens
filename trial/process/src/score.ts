/**
 * Holds a process report against an answer key, by rules 1 to 6 of the section "When a listed process counts as one of
 * the key" of docs/plans/process-trial.md. The README lists how each rule is read where its text leaves a choice.
 */
import { foldName } from '../../../packages/engine/src/core/keys.ts';
import { byCodeUnit } from '../../../packages/engine/src/sources/tree.ts';
import type { AnswerKey, KeyProcess, KeyVariant } from './answer-key.ts';
import {
  foldedValue,
  meansApprover,
  meansComponent,
  meansFieldValue,
  meansObject,
  selecting,
  wholeComponent,
  type FieldValue,
  type Labels,
} from './names.ts';
import type { ListedProcess, ProcessReport, Variant } from './report.ts';

/** A process of the key and a listed process that rule 1 lets match, with what they share. */
export interface Pair {
  readonly process: KeyProcess;
  readonly listed: ListedProcess;
  readonly outcomes: number;
  readonly starts: number;
}

/** What became of a process of the key. */
export interface ProcessScore {
  readonly process: KeyProcess;
  /** The listed process that matches it, or `null` where it was not found. */
  readonly listed: ListedProcess | null;
  /** The written-out variants that were found, by rule 4. */
  readonly foundWrittenOut: ReadonlySet<KeyVariant>;
  /** How many of the variants the key does not write out are covered, by rule 5. */
  readonly foundByNumber: number;
  /** The variants listed beyond the count of the key. */
  readonly beyond: number;
  /** The outcomes of the key, with a field and a value, that the listed process holds. */
  readonly outcomesHeld: number;
}

export interface Score {
  /** One for each process of the key, in its order. */
  readonly processes: readonly ProcessScore[];
  /** The best pair of each listed process left over: another one matches the process of the key it shares with. */
  readonly splits: readonly Pair[];
  /** The best pair of each process of the key left over: the listed process it shares with matches another one. */
  readonly merges: readonly Pair[];
  /** The matches that are not the best pair of both of their sides, because the best of one side was taken. */
  readonly notFirstChoice: readonly Pair[];
}

/**
 * Puts items of one side to items of the other, each to at most one, and as many as can be (a maximum matching, found
 * by moving an item that is already placed where another one can then have its place). So neither the order of a key nor
 * that of a report decides how many there are. It gives the item of the first side by that of the second.
 */
function placeEach<Named, Listed>(
  named: readonly Named[],
  listed: readonly Listed[],
  fits: (one: Named, other: Listed) => boolean,
): Map<Listed, Named> {
  const placed = new Map<Listed, Named>();
  const place = (one: Named, tried: Set<Listed>): boolean =>
    listed.some((other) => {
      if (tried.has(other) || !fits(one, other)) return false;
      tried.add(other);
      const holder = placed.get(other);
      if (holder !== undefined && !place(holder, tried)) return false;
      placed.set(other, one);
      return true;
    });
  for (const one of named) place(one, new Set());
  return placed;
}

/** The items, without those that have the same text as one before them. */
function eachOnce<T>(items: readonly T[], textOf: (item: T) => string): T[] {
  const first = new Map<string, T>();
  for (const item of items) if (!first.has(textOf(item))) first.set(textOf(item), item);
  return [...first.values()];
}

/** The outcomes of a key that a field proves, each field and value once. */
const provenOutcomes = (process: KeyProcess): FieldValue[] =>
  eachOnce(
    process.outcomes.flatMap(({ proof }) => ('words' in proof ? [] : [proof])),
    foldedValue,
  );

/**
 * How many outcomes of the process are among those of the listed process. One in words, or with no value, is none. An
 * outcome that a key gives by its value and by its label is one.
 */
function sharedOutcomes(process: KeyProcess, listed: ListedProcess, labels: Labels): number {
  const held = listed.outcomes.flatMap(({ object, field, value }) =>
    value === null ? [] : [{ object, field, value }],
  );
  return placeEach(provenOutcomes(process), eachOnce(held, foldedValue), (proof, found) =>
    meansFieldValue(proof, found, labels),
  ).size;
}

/**
 * How many components the process starts at are entry points of the listed process. A start outside the org is none, and
 * a component that a key gives by its name and by its label is one.
 */
function sharedStarts(process: KeyProcess, listed: ListedProcess, labels: Labels): number {
  const inside = process.starts.flatMap(({ where, kind }) => (kind === 'outside' ? [] : [{ where, kind }]));
  return placeEach(
    eachOnce(inside, ({ where, kind }) => `${kind} ${foldName(where)}`),
    [...new Set(listed.starts.map(({ component }) => wholeComponent(component)))],
    ({ where, kind }, component) => meansComponent(where, component, labels, kind),
  ).size;
}

/** The order of rule 2: the most outcomes, then the most starts, then the key of the listed process, then the id. */
const byRule2 = (one: Pair, other: Pair): number =>
  other.outcomes - one.outcomes ||
  other.starts - one.starts ||
  byCodeUnit(one.listed.key, other.listed.key) ||
  byCodeUnit(one.process.id, other.process.id);

export function pairOf(process: KeyProcess, listed: ListedProcess, labels: Labels): Pair {
  return {
    process,
    listed,
    outcomes: sharedOutcomes(process, listed, labels),
    starts: sharedStarts(process, listed, labels),
  };
}

/** Every pair that rule 1 lets match, in the order of rule 2. */
function candidates(key: AnswerKey, report: ProcessReport): Pair[] {
  const labels = report.labels ?? {};
  return key.processes
    .flatMap((process) => report.processes.map((listed) => pairOf(process, listed, labels)))
    .filter(
      ({ process, listed, outcomes, starts }) =>
        outcomes + starts > 0 && meansObject(process.mainRecord, listed.mainRecord, labels),
    )
    .sort(byRule2);
}

/** Matches one for one: the first pair of the order, then the first of those that hold neither of its two, and so on. */
export function oneForOne(pairs: readonly Pair[]): Map<KeyProcess, ListedProcess> {
  const matches = new Map<KeyProcess, ListedProcess>();
  const taken = new Set<ListedProcess>();
  for (const { process, listed } of [...pairs].sort(byRule2)) {
    if (matches.has(process) || taken.has(listed)) continue;
    matches.set(process, listed);
    taken.add(listed);
  }
  return matches;
}

const selectingValues = (mainRecord: string, { selects }: Variant): FieldValue[] =>
  Object.entries(selects).map(([name, value]) => selecting(mainRecord, name, value));

/**
 * The variants of a listed process, each once: of two with the same key, or with the same selecting values and the same
 * path, the first. Otherwise one variant that is listed four times would cover four of the key by number.
 */
export function distinctVariants({ mainRecord, variants }: ListedProcess): Variant[] {
  const sameContent = (variant: Variant): string => {
    const values = selectingValues(mainRecord, variant).map(foldedValue).sort(byCodeUnit);
    // Without selecting values only the key tells it apart: two branches can lead to the same approvers.
    return values.length === 0 ? `key ${foldName(variant.key)}` : foldName(JSON.stringify([values, variant.path]));
  };
  return eachOnce(
    eachOnce(variants, ({ key }) => foldName(key)),
    sameContent,
  );
}

/** Whether a listed variant is this one of the key: by its selecting values or, where the key gives none, by its path. */
function isVariant(
  variant: KeyVariant,
  process: KeyProcess,
  found: Variant,
  listed: ListedProcess,
  labels: Labels,
): boolean {
  if (variant.selects.length === 0) {
    return (
      variant.path.length === found.path.length &&
      variant.path.every((role, index) => meansApprover(role, found.path[index] ?? '', labels))
    );
  }
  const values = selectingValues(listed.mainRecord, found);
  const named = variant.selects.map(([name, value]) => selecting(process.mainRecord, name, value));
  return (
    values.length === named.length &&
    placeEach(named, values, (one, other) => meansFieldValue(one, other, labels)).size === named.length
  );
}

function scoreProcess(process: KeyProcess, listed: ListedProcess | null, labels: Labels): ProcessScore {
  if (listed === null) {
    return { process, listed, foundWrittenOut: new Set(), foundByNumber: 0, beyond: 0, outcomesHeld: 0 };
  }
  const variants = distinctVariants(listed);
  const foundWrittenOut = new Set(
    placeEach(process.writtenOut, variants, (variant, found) =>
      isVariant(variant, process, found, listed, labels),
    ).values(),
  );
  return {
    process,
    listed,
    foundWrittenOut,
    foundByNumber: Math.min(variants.length - foundWrittenOut.size, process.variantCount - process.writtenOut.length),
    beyond: Math.max(0, variants.length - process.variantCount),
    outcomesHeld: sharedOutcomes(process, listed, labels),
  };
}

/** The score of matches that are given: those of the rules, or those the judging changed. */
export function scoreMatches(
  key: AnswerKey,
  report: ProcessReport,
  matches: ReadonlyMap<KeyProcess, ListedProcess>,
): ProcessScore[] {
  return key.processes.map((process) => scoreProcess(process, matches.get(process) ?? null, report.labels ?? {}));
}

export function score(key: AnswerKey, report: ProcessReport): Score {
  const pairs = candidates(key, report);
  const matches = oneForOne(pairs);
  const taken = new Set(matches.values());
  // The pairs are in the order of rule 2, so the first pair of a process is the best it is in.
  const bestBy = <T>(sideOf: (pair: Pair) => T): Map<T, Pair> => {
    const best = new Map<T, Pair>();
    for (const pair of pairs) if (!best.has(sideOf(pair))) best.set(sideOf(pair), pair);
    return best;
  };
  const ofListed = bestBy(({ listed }) => listed);
  const ofProcess = bestBy(({ process }) => process);
  return {
    processes: scoreMatches(key, report, matches),
    splits: [...ofListed.values()].filter(({ listed }) => !taken.has(listed)),
    merges: [...ofProcess.values()].filter(({ process }) => !matches.has(process)),
    notFirstChoice: pairs.filter(
      (pair) =>
        matches.get(pair.process) === pair.listed &&
        (ofListed.get(pair.listed) !== pair || ofProcess.get(pair.process) !== pair),
    ),
  };
}

/** The outcomes of a process of the key, counted: in a field and in words. */
export function outcomeCounts(process: KeyProcess): { inFields: number; inWords: number } {
  return {
    inFields: provenOutcomes(process).length,
    inWords: process.outcomes.filter(({ proof }) => 'words' in proof).length,
  };
}
