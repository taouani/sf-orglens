/**
 * Prints the marks of some runs, each and together, by the verdicts of a judged list. It names projects and nothing else
 * of them.
 *
 *   node trial/process/src/marks.ts --judged <judged.csv> <folder of a run> [...]
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { InputError } from './checked.ts';
import { marksOf, readJudged, together, type Count, type Marks } from './draft/marks.ts';
import { readRun } from './run-folder.ts';

const USAGE = 'usage: marks.ts --judged <judged.csv> <folder of a run> [...]';

const share = ({ is, of }: Count): string =>
  `${String(is)}/${String(of)}${of === 0 ? '' : ` ${((100 * is) / of).toFixed(1)}%`}`;
const line = (name: string, marks: Marks): string =>
  [
    name,
    `entries ${String(marks.entries)} (${String(marks.notJudged)} not judged)`,
    `A ${share(marks.firstNotRecognised)}`,
    `whole ${share(marks.allNotRecognised)}`,
    `processes first ${share(marks.processesInFirst)}`,
    `B ${share(marks.processesInAll)}`,
    `main record ${share(marks.mainRecordRight)}`,
    `C ${share(marks.resultsRight)}`,
    `of the start itself ${share(marks.ownResultsRight)}`,
    `readable ${share(marks.readable)}`,
  ].join(' | ');

function main(): string {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { judged: { type: 'string' } } });
  if (values.judged === undefined || positionals.length === 0) throw new InputError(USAGE);
  const judged = readJudged(values.judged, readFileSync(values.judged, 'utf8'));
  const all = positionals.map((path) => {
    const { record, report, scored } = readRun(path);
    if (scored === null) throw new InputError(`${path} was run without a key.`);
    const marks = marksOf(
      report,
      scored.key,
      judged.filter(({ project }) => project === record.project),
    );
    return { name: record.project, marks };
  });
  const total = together(all.map(({ marks }) => marks));
  return [...all.map(({ name, marks }) => line(name, marks)), line('together', total)].join('\n');
}

try {
  console.log(main());
} catch (error) {
  if (!(error instanceof InputError) && !(error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) throw error;
  console.error((error as Error).message);
  process.exitCode = 1;
}
