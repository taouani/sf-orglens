/**
 * The second command of a measured run: writes the file of numbers, after the sheets of a run are filled in.
 *
 *   node trial/process/src/numbers.ts <folder> [--against <folder>]
 *     The numbers of one run, into its folder. With `--against`, also how its report differs from that of the other
 *     run, which is meant for the reference app: the run in its scratch org against the one read from Git.
 *
 *   node trial/process/src/numbers.ts --set <name> --out <folder> <folder> [<folder> ...]
 *     The numbers of the runs of a set taken together: of one finder, all with Apex or all without it, and of the same
 *     families of processes. It draws the sample of the judged processes and writes it as a sheet, `sample.csv`. Run
 *     again once that sheet is filled in, it reads it.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { InputError } from './checked.ts';
import { outputFolder, readRun, writeJson, type Run } from './run-folder.ts';
import { drawSample, readSampleSheet, sampleSheet, type Judged, type Verdict } from './sheets.ts';
import { countsOf, differenceOf, judgingOf, numbersOf, shareOf, togetherOf } from './tally.ts';

const head = ({ record, report }: Run) => ({
  project: record.project,
  finder: report.finder,
  apex: report.apex,
  families: record.families,
});

const measured = ({ record: { seconds, peakMiB, components } }: Run) => ({ seconds, peakMiB, components });

/** Whether two runs are of one finder, both with or both without Apex, and measure the same families. */
const sameSetting = ({ report, record }: Run, other: Run): boolean =>
  report.finder === other.report.finder &&
  report.apex === other.report.apex &&
  record.families.join() === other.record.families.join();

/** How the report of a run differs from that of another run of the same project, finder and reading of Apex. */
function againstRun(run: Run, path: string) {
  const other = readRun(path);
  if (
    run.record.project !== other.record.project ||
    run.report.finder !== other.report.finder ||
    run.report.apex !== other.report.apex
  ) {
    const said = ({ record, report }: Run): string =>
      `of "${record.project}" by the finder "${report.finder}" ${report.apex ? 'with' : 'without'} Apex`;
    throw new InputError(
      `Two runs are compared where they are of one kind. This one is ${said(run)}, and ${path} is ${said(other)}.`,
    );
  }
  return differenceOf(run.report, other.report);
}

function writeRunNumbers(path: string, against: string | undefined): string {
  const folder = outputFolder(path);
  const run = readRun(folder);
  const file = join(folder, 'numbers.json');
  writeJson(file, {
    schema: 'process-numbers/0-trial',
    ...head(run),
    ...numbersOf(countsOf(run, judgingOf(run))),
    run: measured(run),
    orgAgainstGit: against === undefined ? null : againstRun(run, against),
  });
  return file;
}

/** The sample of a set, with what the maintainer says of it. The sheet is written once and never written over. */
function sampleOf(file: string, judged: readonly { project: string; judged: Judged }[]) {
  const drawn = drawSample(judged);
  if (!existsSync(file)) writeFileSync(file, sampleSheet(drawn));
  return { drawn, checked: readSampleSheet(file, readFileSync(file, 'utf8'), drawn) };
}

function writeSetNumbers(set: string, out: string, paths: readonly string[]): string {
  const folder = outputFolder(out);
  const runs = paths.map((path) => readRun(path));
  const [first] = runs;
  if (first === undefined) throw new InputError('A set needs the folder of at least one run.');
  for (const run of runs) {
    const { record } = run;
    if (!sameSetting(run, first)) {
      throw new InputError(
        'The runs of a set are of one finder, all with Apex or all without it, and measure the same families.',
      );
    }
    if (runs.filter((other) => other.record.project === record.project).length > 1) {
      throw new InputError(`The project "${record.project}" stands in the set twice.`);
    }
  }
  if (existsSync(join(folder, 'process-report.json'))) {
    throw new InputError(`${out} is the folder of a run. Give the set a folder of its own.`);
  }
  mkdirSync(folder, { recursive: true });

  const judgings = runs.map((run) => ({ run, judged: judgingOf(run) }));
  const all = judgings.flatMap(({ run, judged }) =>
    (judged ?? []).map((one) => ({ project: run.record.project, judged: one })),
  );
  // The sample is drawn once every run of the set is judged: it is the first fifth of all of them.
  const sample = judgings.some(({ judged }) => judged === null) ? null : sampleOf(join(folder, 'sample.csv'), all);
  const counted = judgings.map(({ run, judged }) => {
    const { project } = run.record;
    const mine = {
      drawn: (sample?.drawn ?? []).filter((one) => one.project === project).map((one) => one.judged),
      checked: new Map<Judged, Verdict>(
        [...(sample?.checked ?? [])].flatMap(([one, verdict]) =>
          one.project === project ? [[one.judged, verdict] as const] : [],
        ),
      ),
    };
    return { run, counts: countsOf(run, judged, sample === null ? null : mine) };
  });
  const together = numbersOf(togetherOf(counted.map(({ counts }) => counts)));
  const marks = [together.key?.mark1.met ?? null, together.judging?.mark2.met ?? null];
  const { finder, apex } = first.report;
  const file = join(folder, 'numbers.json');
  writeJson(file, {
    schema: 'process-set-numbers/0-trial',
    set,
    finder,
    apex,
    families: first.record.families,
    /**
     * Both marks are met. `null` as long as one of them is not known and the other is not missed, and for runs without
     * Apex, which no mark counts.
     */
    passes: !apex ? null : marks.includes(false) ? false : marks.includes(null) ? null : true,
    /** How far the maintainer has checked the verdicts that mark 2 rests on. */
    sampleDrawn: together.sample !== null,
    sampleChecked: together.sample === null ? null : shareOf(together.sample.checked, together.sample.drawn),
    together,
    projects: counted.map(({ run, counts }) => ({ ...head(run), ...numbersOf(counts), run: measured(run) })),
  });
  return file;
}

const USAGE = `usage: numbers.ts <folder> [--against <folder>]
       numbers.ts --set <name> --out <folder> <folder> [<folder> ...]`;

function main(): string {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { set: { type: 'string' }, out: { type: 'string' }, against: { type: 'string' } },
  });
  const [folder, ...more] = positionals;
  if (values.set !== undefined && values.out !== undefined && values.against === undefined) {
    return writeSetNumbers(values.set, values.out, positionals);
  }
  if (values.set !== undefined || values.out !== undefined || folder === undefined || more.length > 0) {
    throw new InputError(USAGE);
  }
  return writeRunNumbers(folder, values.against);
}

try {
  console.log(`Written: ${main()}`);
} catch (error) {
  // A mistake in what was given is said in one sentence. Anything else is a fault of the trial and keeps its stack.
  if (!(error instanceof InputError) && !(error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) throw error;
  console.error((error as Error).message);
  process.exitCode = 1;
}
