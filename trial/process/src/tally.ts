/**
 * The file of numbers: every number of the table "Measures and how they are counted" of docs/plans/process-trial.md.
 *
 * It goes to the author of the finders before the last run, so it holds numbers and words of fixed lists, and the names
 * of projects. No name of a process or of a component is in it.
 *
 * A run is counted first (`Counts`), and the numbers are made from its counts. The runs of a set are taken together by
 * adding up their counts.
 */
import type { Family, KeyProcess, KeySource } from './answer-key.ts';
import { FAMILIES, KEY_SOURCES } from './answer-key.ts';
import { byCodeUnit } from '../../../packages/engine/src/sources/tree.ts';
import { InputError } from './checked.ts';
import { wholeComponent } from './names.ts';
import { START_KINDS, type ListedProcess, type ProcessReport } from './report.ts';
import type { Run } from './run-folder.ts';
import {
  distinctVariants,
  oneForOne,
  outcomeCounts,
  pairOf,
  scoreMatches,
  type Pair,
  type ProcessScore,
} from './score.ts';
import { readJudgingSheet, readMissesSheet, type Judged, type Verdict } from './sheets.ts';

/** Mark 1: at least this share is found. Mark 2: at most this share is not recognised. In percent. */
const MARK_1_PERCENT = 80;
const MARK_2_PERCENT = 20;

type Named = Readonly<Record<string, number>>;

/** What is counted over processes of the key. */
interface KeyCounts extends Named {
  readonly processes: number;
  readonly processesFound: number;
  readonly variants: number;
  readonly variantsFound: number;
  /** Those of them that count by number, by rule 5. The others are found by their values or their path. */
  readonly variantsFoundByNumber: number;
  readonly splits: number;
  readonly merges: number;
  /** The matches that are not the first choice of both sides. */
  readonly matchesNotFirstChoice: number;
  readonly variantsBeyondTheKey: number;
  readonly outcomesInFields: number;
  readonly outcomesInWords: number;
  /** The outcomes in fields of the processes that were found, and those of them a listed process holds. */
  readonly outcomesOfFound: number;
  readonly outcomesHeld: number;
}

/** Everything that is added up over the runs of a set. `null` stands for what a run does not have. */
interface Counts {
  readonly key: {
    readonly measured: KeyCounts;
    readonly byFamily: Readonly<Partial<Record<Family, KeyCounts>>>;
    readonly bySource: Readonly<Record<KeySource, KeyCounts>>;
    /** By process or variant, kind of start and cause, in one text. */
    readonly misses: Named;
  } | null;
  readonly judging: {
    readonly recognised: number;
    readonly partlyRecognised: number;
    readonly notRecognised: number;
    readonly notRecognisedByRule7: number;
    readonly notRecognisedByRule7AndMatched: number;
    /** The listed processes that match, after the judging, a process of a family the run does not measure. */
    readonly ofOtherFamilies: { readonly listed: number; readonly notRecognised: number };
  } | null;
  /** The matches after the judging. `null` without a key, and as long as nothing is judged. */
  readonly judgedMatches: {
    readonly changed: number;
    readonly processesFound: number;
    readonly variantsFound: number;
  } | null;
  readonly sample: { readonly drawn: number; readonly checked: number; readonly verdictsChanged: number } | null;
  readonly listed: { readonly processes: number; readonly housekeeping: number; readonly variants: number };
  readonly startsByKind: Named;
  readonly evidence: Named;
  readonly unknowns: Named;
  readonly coverage: {
    readonly activeFlows: Named;
    readonly triggers: Named;
    readonly callersOfApex: Named;
  } | null;
  readonly variantHints: number;
}

type Tree = number | null | { readonly [name: string]: Tree | undefined };

/** Adds up trees of numbers, name by name. Where one of them has `null`, the sum is not known and is `null`. */
function sumOf(trees: readonly Tree[]): Tree {
  if (trees.includes(null)) return null;
  const numbers = trees.filter((tree) => typeof tree === 'number');
  if (numbers.length === trees.length) return numbers.reduce((sum, one) => sum + one, 0);
  const branches = trees.filter((tree) => typeof tree === 'object' && tree !== null);
  const names = [...new Set(branches.flatMap((branch) => Object.keys(branch)))];
  return Object.fromEntries(
    names.map((name) => [name, sumOf(branches.map((branch) => branch[name]).filter((one) => one !== undefined))]),
  );
}

export const togetherOf = (counts: readonly Counts[]): Counts =>
  sumOf(counts as readonly unknown[] as Tree[]) as unknown as Counts;

/** Counts words: how often each stands in the list. */
function countWords(words: readonly (readonly [word: string, count: number])[]): Named {
  const counts = new Map<string, number>();
  for (const [word, count] of words) counts.set(word, (counts.get(word) ?? 0) + count);
  return Object.fromEntries([...counts].sort(([one], [other]) => (one < other ? -1 : 1)));
}

const foundByNumber = (scores: readonly ProcessScore[]): number =>
  scores.reduce((sum, score) => sum + score.foundByNumber, 0);
const variantsFound = (scores: readonly ProcessScore[]): number =>
  scores.reduce((sum, { foundWrittenOut }) => sum + foundWrittenOut.size, foundByNumber(scores));

/** The counts of the processes of the key that `counted` takes. */
function keyCounts(run: Run, counted: (process: KeyProcess) => boolean): KeyCounts {
  const scored = run.scored?.score;
  const scores = (scored?.processes ?? []).filter(({ process }) => counted(process));
  const found = scores.filter(({ listed }) => listed !== null);
  const outcomes = (list: readonly ProcessScore[], of: 'inFields' | 'inWords'): number =>
    list.reduce((sum, { process }) => sum + outcomeCounts(process)[of], 0);
  const pairs = (list: readonly Pair[] | undefined): number =>
    (list ?? []).filter(({ process }) => counted(process)).length;
  return {
    processes: scores.length,
    processesFound: found.length,
    variants: scores.reduce((sum, { process }) => sum + process.variantCount, 0),
    variantsFound: variantsFound(scores),
    variantsFoundByNumber: foundByNumber(scores),
    splits: pairs(scored?.splits),
    merges: pairs(scored?.merges),
    matchesNotFirstChoice: pairs(scored?.notFirstChoice),
    variantsBeyondTheKey: scores.reduce((sum, { beyond }) => sum + beyond, 0),
    outcomesInFields: outcomes(scores, 'inFields'),
    outcomesInWords: outcomes(scores, 'inWords'),
    outcomesOfFound: outcomes(found, 'inFields'),
    outcomesHeld: scores.reduce((sum, { outcomesHeld }) => sum + outcomesHeld, 0),
  };
}

/** The judging of a run, or `null` as long as nobody has judged it. A sheet that is filled in half is refused. */
export function judgingOf(run: Run): Judged[] | null {
  const judged = readJudgingSheet('judging-sheet.csv', run.judgingSheet, run.report, run.scored);
  const asked = judged.filter(({ byRule }) => !byRule);
  const open = asked.filter(({ verdict }) => verdict === null);
  if (open.length === asked.length && asked.length > 0) {
    if (judged.some(({ changed }) => changed)) {
      throw new InputError('judging-sheet.csv changes a match and gives no verdict.');
    }
    return null;
  }
  if (open.length > 0) {
    throw new InputError(
      [
        `judging-sheet.csv has no verdict for ${String(open.length)} of ${String(asked.length)} processes.`,
        ...open.map(({ listed }) => `  ${listed.key}`),
      ].join('\n'),
    );
  }
  return judged;
}

/** Mark 1 as it would be after the judging: the judge can name one process of the key for several listed ones. */
function judgedMatches(run: Run, judged: readonly Judged[]): Counts['judgedMatches'] {
  if (run.scored === null) return null;
  const labels = run.report.labels ?? {};
  const pairs = judged.flatMap(({ listed, match }) => (match === null ? [] : [pairOf(match, listed, labels)]));
  const scores = scoreMatches(run.scored.key, run.report, oneForOne(pairs)).filter(({ process }) =>
    run.record.families.includes(process.family),
  );
  return {
    changed: judged.filter(({ changed }) => changed).length,
    processesFound: scores.filter(({ listed }) => listed !== null).length,
    variantsFound: variantsFound(scores),
  };
}

/** The verdicts with those of the maintainer in the place of the judge's, where the maintainer checked one. */
function verdictCounts(
  judged: readonly Judged[],
  checked: ReadonlyMap<Judged, Verdict>,
  measured: (process: KeyProcess) => boolean,
): Counts['judging'] {
  const count = (wanted: Verdict, of: readonly Judged[] = judged): number =>
    of.filter((one) => (checked.get(one) ?? one.verdict) === wanted).length;
  // Rule 7 gives a verdict as long as the maintainer does not give another one. To agree with it changes nothing.
  const byRule = judged.filter((one) => one.byRule);
  const others = judged.filter(({ match }) => match !== null && !measured(match));
  return {
    recognised: count('recognised'),
    partlyRecognised: count('partly recognised'),
    notRecognised: count('not recognised'),
    notRecognisedByRule7: count('not recognised', byRule),
    notRecognisedByRule7AndMatched: count(
      'not recognised',
      byRule.filter(({ match }) => match !== null),
    ),
    ofOtherFamilies: { listed: others.length, notRecognised: count('not recognised', others) },
  };
}

/** The links of the listed processes that match one of the key, by kind and tier. */
function evidenceOf(report: ProcessReport, matched: readonly ListedProcess[]): Named {
  const processes = report.processes.filter((listed) => matched.includes(listed));
  return countWords(
    processes.flatMap(({ links }) => (links ?? []).map(({ kind, tier, count }) => [`${kind} ${tier}`, count] as const)),
  );
}

export function countsOf(
  run: Run,
  judged: readonly Judged[] | null,
  sample: { readonly drawn: readonly Judged[]; readonly checked: ReadonlyMap<Judged, Verdict> } | null = null,
): Counts {
  const { report, record, scored } = run;
  const measured = (process: KeyProcess): boolean => record.families.includes(process.family);
  const matched = (scored?.score.processes ?? []).flatMap(({ process, listed }) =>
    listed !== null && measured(process) ? [listed] : [],
  );
  const misses =
    scored === null || run.missesSheet === null
      ? []
      : readMissesSheet('misses.csv', run.missesSheet, scored.score, record.families);
  const covered = ({ listed, of }: { listed: number; of: number }): Named => ({ listed, of });
  return {
    key:
      scored === null
        ? null
        : {
            measured: keyCounts(run, measured),
            byFamily: Object.fromEntries(
              FAMILIES.filter((family) => record.families.includes(family)).map((family) => [
                family,
                keyCounts(run, (process) => process.family === family),
              ]),
            ),
            bySource: Object.fromEntries(
              KEY_SOURCES.map((source) => [
                source,
                keyCounts(run, (process) => measured(process) && process.source === source),
              ]),
            ) as Record<KeySource, KeyCounts>,
            misses: countWords(
              misses.map(({ what, startKind, cause }) => [JSON.stringify([what, startKind, cause]), 1] as const),
            ),
          },
    judging: judged === null ? null : verdictCounts(judged, sample?.checked ?? new Map(), measured),
    judgedMatches: judged === null ? null : judgedMatches(run, judged),
    sample:
      sample === null
        ? null
        : {
            drawn: sample.drawn.length,
            checked: sample.checked.size,
            verdictsChanged: [...sample.checked].filter(([{ verdict }, mine]) => verdict !== mine).length,
          },
    listed: {
      processes: report.processes.length,
      housekeeping: report.housekeeping.length,
      variants: report.processes.reduce((sum, listed) => sum + distinctVariants(listed).length, 0),
    },
    startsByKind: {
      ...Object.fromEntries(START_KINDS.map((kind) => [kind, 0])),
      // A listed process counts once for each kind of start it has.
      ...countWords(
        report.processes.flatMap(({ starts }) =>
          [...new Set(starts.map(({ kind }) => kind))].map((kind) => [kind, 1] as const),
        ),
      ),
    },
    evidence: evidenceOf(report, matched),
    // Those of each listed process, and those the report lists for none of them.
    unknowns: countWords(
      [...report.processes.flatMap(({ unknowns }) => unknowns), ...(report.unknowns ?? [])].map(
        ({ kind, count }) => [kind, count] as const,
      ),
    ),
    coverage:
      report.coverage === undefined
        ? null
        : {
            activeFlows: covered(report.coverage.activeFlows),
            triggers: covered(report.coverage.triggers),
            callersOfApex: covered(report.coverage.callersOfApex),
          },
    variantHints: record.variantHints,
  };
}

/** A count over what it is counted of. The share is `null` where there is nothing to count. */
interface Share {
  readonly count: number;
  readonly of: number;
  readonly share: number | null;
}

interface Mark extends Share {
  readonly met: boolean | null;
}

export const shareOf = (count: number, of: number): Share => ({
  count,
  of,
  share: of === 0 ? null : Math.round((count / of) * 10_000) / 10_000,
});

/** The marks are held against whole numbers, not against a rounded share. */
const mark1 = (count: number, of: number): Mark => ({
  ...shareOf(count, of),
  met: of === 0 ? null : count * 100 >= of * MARK_1_PERCENT,
});
const mark2 = (count: number, of: number): Mark => ({
  ...shareOf(count, of),
  met: of === 0 ? null : count * 100 <= of * MARK_2_PERCENT,
});

const keyNumbers = (counts: KeyCounts) => ({
  mark1: mark1(counts.processesFound + counts.variantsFound, counts.processes + counts.variants),
  processesFound: shareOf(counts.processesFound, counts.processes),
  variantsFound: shareOf(counts.variantsFound, counts.variants),
  variantsFoundBy: {
    valuesOrPath: counts.variantsFound - counts.variantsFoundByNumber,
    number: counts.variantsFoundByNumber,
  },
  splits: counts.splits,
  merges: counts.merges,
  matchesNotFirstChoice: counts.matchesNotFirstChoice,
  variantsBeyondTheKey: counts.variantsBeyondTheKey,
  outcomes: {
    heldByFoundProcesses: shareOf(counts.outcomesHeld, counts.outcomesOfFound),
    inFields: counts.outcomesInFields,
    inWords: counts.outcomesInWords,
  },
});

/** The numbers of a run, or of the runs of a set taken together. */
export function numbersOf(counts: Counts) {
  const { key, judging, judgedMatches: after } = counts;
  const judged = judging === null ? 0 : judging.recognised + judging.partlyRecognised + judging.notRecognised;
  return {
    /** Over the families the run measures. `null` for a run without a key. */
    key:
      key === null
        ? null
        : {
            ...keyNumbers(key.measured),
            byFamily: Object.fromEntries(Object.entries(key.byFamily).map(([name, one]) => [name, keyNumbers(one)])),
            bySource: Object.fromEntries(Object.entries(key.bySource).map(([name, one]) => [name, keyNumbers(one)])),
            afterTheJudging:
              after === null
                ? null
                : {
                    matchesChanged: after.changed,
                    mark1: mark1(
                      after.processesFound + after.variantsFound,
                      key.measured.processes + key.measured.variants,
                    ),
                    processesFound: shareOf(after.processesFound, key.measured.processes),
                    variantsFound: shareOf(after.variantsFound, key.measured.variants),
                  },
            misses: Object.entries(key.misses).map(([name, count]) => {
              const [what, startKind, cause] = JSON.parse(name) as [string, string, string | null];
              return { what, startKind, cause, count };
            }),
          },
    /** `null` as long as the judging sheet is not filled in. */
    judging:
      judging === null
        ? null
        : {
            mark2: mark2(judging.notRecognised, judged),
            mark2WithoutOtherFamilies: mark2(
              judging.notRecognised - judging.ofOtherFamilies.notRecognised,
              judged - judging.ofOtherFamilies.listed,
            ),
            recognised: shareOf(judging.recognised, judged),
            partlyRecognised: shareOf(judging.partlyRecognised, judged),
            notRecognisedByRule7: judging.notRecognisedByRule7,
            notRecognisedByRule7AndMatched: judging.notRecognisedByRule7AndMatched,
          },
    /** Drawn for a set, so `null` in the numbers of one run. */
    sample: counts.sample,
    listed: counts.listed,
    startsByKind: counts.startsByKind,
    evidence: Object.entries(counts.evidence).map(([name, count]) => {
      const [kind, tier] = name.split(' ');
      return { kind, tier, count };
    }),
    unknowns: counts.unknowns,
    /** `null` as long as the report says nothing of it. */
    coverage:
      counts.coverage === null
        ? null
        : Object.fromEntries(
            Object.entries(counts.coverage).map(([name, { listed = 0, of = 0 }]) => [name, shareOf(listed, of)]),
          ),
    variantHints: counts.variantHints,
  };
}

const PARTS = [
  'name',
  'mainRecord',
  'starts',
  'steps',
  'stepsLeftOut',
  'branches',
  'outcomes',
  'variants',
  'tier',
  'unknowns',
] as const;

/** The lists whose order says something: the fields on a screen, and the approvers of a variant in their turn. */
const IN_ORDER = ['fields', 'path'];

/** A part of a report as one text, without the places it rests on, and the same in whatever order its items stand. */
function textOf(value: unknown, name = ''): string {
  if (Array.isArray(value)) {
    const items = value.map((item) => textOf(item));
    return `[${(IN_ORDER.includes(name) ? items : items.sort(byCodeUnit)).join()}]`;
  }
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  const fields = Object.entries(value).filter(([field, one]) => field !== 'at' && one !== undefined);
  const texts = fields.map(([field, one]) => `${JSON.stringify(field)}:${textOf(one, field)}`);
  return `{${texts.sort(byCodeUnit).join()}}`;
}

/** How many texts only one of two lists holds, and how many both do. */
function heldBy(here: readonly string[], there: readonly string[]) {
  const [first, second] = [new Set(here), new Set(there)];
  const inBoth = [...first].filter((one) => second.has(one)).length;
  return { onlyHere: first.size - inBoth, onlyThere: second.size - inBoth, inBoth };
}

/**
 * How two reports of one project differ, such as the one of an org and the one of its repository: the processes and the
 * housekeeping only one of them lists, by key, and the parts in which the processes of both differ. The order of the
 * steps is a part of its own, and the order of any other list makes no difference.
 *
 * Left out are the places of the evidence, since an org hands its files out in other folders and forms than a
 * repository holds them in, and what is no part of a process as a reader sees it: links, labels and coverage.
 */
export function differenceOf(here: ProcessReport, there: ProcessReport) {
  const others = new Map(there.processes.map((listed) => [listed.key, listed]));
  const differing = here.processes.flatMap((listed) => {
    const other = others.get(listed.key);
    if (other === undefined) return [];
    const parts: string[] = PARTS.filter((part) => textOf(listed[part] ?? 0) !== textOf(other[part] ?? 0));
    const steps = ({ steps: list }: ListedProcess): string => list.map((step) => textOf(step)).join();
    if (!parts.includes('steps') && steps(listed) !== steps(other)) parts.push('orderOfSteps');
    return [parts];
  });
  const components = ({ housekeeping }: ProcessReport): string[] =>
    housekeeping.map(({ component }) => wholeComponent(component));
  return {
    ...heldBy(
      here.processes.map(({ key }) => key),
      there.processes.map(({ key }) => key),
    ),
    same: differing.filter((parts) => parts.length === 0).length,
    differingIn: Object.fromEntries(
      [...PARTS, 'orderOfSteps'].map((part) => [part, differing.filter((one) => one.includes(part)).length]),
    ),
    housekeeping: heldBy(components(here), components(there)),
  };
}
