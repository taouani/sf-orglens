/**
 * Holds a process report against an answer key, by rules 1 to 6 of the section "When a listed process counts as one of
 * the key" of docs/plans/process-trial.md. The README lists how each rule is read where its text leaves a choice.
 */
import { foldName } from '../../../packages/engine/src/core/keys.ts';
import { byCodeUnit } from '../../../packages/engine/src/sources/tree.ts';
import type { AnswerKey, KeyProcess, KeyVariant } from './answer-key.ts';
import { meansApprover, meansComponent, meansFieldValue, meansObject, selecting, type Labels } from './names.ts';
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
}

/** The outcomes of a key that a field proves, each field and value once. */
function provenOutcomes(process: KeyProcess): { object: string; field: string; value: string }[] {
  const found = new Map<string, { object: string; field: string; value: string }>();
  for (const { proof } of process.outcomes) {
    if (!('words' in proof)) found.set(foldName(JSON.stringify([proof.object, proof.field, proof.value])), proof);
  }
  return [...found.values()];
}

/** How many outcomes of the process are among those of the listed process. One in words, or with no value, is none. */
function sharedOutcomes(process: KeyProcess, listed: ListedProcess, labels: Labels): number {
  return provenOutcomes(process).filter((proof) =>
    listed.outcomes.some(
      ({ object, field, value }) => value !== null && meansFieldValue(proof, { object, field, value }, labels),
    ),
  ).length;
}

/** How many components the process starts at are entry points of the listed process. A start outside the org is none. */
function sharedStarts(process: KeyProcess, listed: ListedProcess, labels: Labels): number {
  const inside = process.starts.filter(({ kind }) => kind !== 'outside').map(({ where }) => foldName(where));
  return [...new Set(inside)].filter((where) =>
    listed.starts.some(({ component }) => meansComponent(where, component, labels)),
  ).length;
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
  const values = Object.entries(found.selects).map(([name, value]) => selecting(listed.mainRecord, name, value));
  return (
    values.length === variant.selects.length &&
    variant.selects.every(([name, value]) => {
      const named = selecting(process.mainRecord, name, value);
      return values.some((one) => meansFieldValue(named, one, labels));
    })
  );
}

function scoreProcess(process: KeyProcess, listed: ListedProcess | null, labels: Labels): ProcessScore {
  if (listed === null) {
    return { process, listed, foundWrittenOut: new Set(), foundByNumber: 0, beyond: 0, outcomesHeld: 0 };
  }
  const left = new Set(listed.variants);
  const foundWrittenOut = new Set<KeyVariant>();
  for (const variant of process.writtenOut) {
    const found = [...left].find((one) => isVariant(variant, process, one, listed, labels));
    if (found === undefined) continue;
    left.delete(found);
    foundWrittenOut.add(variant);
  }
  return {
    process,
    listed,
    foundWrittenOut,
    foundByNumber: Math.min(left.size, process.variantCount - process.writtenOut.length),
    beyond: Math.max(0, listed.variants.length - process.variantCount),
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
  // The pairs are in the order of rule 2, so the first pair of a process that is left over is the best it is in.
  const bestOf = <T>(sideOf: (pair: Pair) => T, isLeft: (side: T) => boolean): Pair[] => {
    const found = new Map<T, Pair>();
    for (const pair of pairs) {
      const side = sideOf(pair);
      if (isLeft(side) && !found.has(side)) found.set(side, pair);
    }
    return [...found.values()];
  };
  return {
    processes: scoreMatches(key, report, matches),
    splits: bestOf(
      ({ listed }) => listed,
      (listed) => !taken.has(listed),
    ),
    merges: bestOf(
      ({ process }) => process,
      (process) => !matches.has(process),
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
