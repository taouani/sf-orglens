/**
 * Writes the draft of a run for a reader: `draft.md`, and `answers.yaml` with the questions that are open. Both go into
 * the folder of the run. The answers of an earlier draft are read from their file, and the new one keeps them.
 *
 *   node trial/process/src/draft.ts <folder of a run> [--answers <answers.yaml>]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { InputError } from './checked.ts';
import { readAnswers, writeAnswers } from './draft/answers.ts';
import { draftOf } from './draft/draft.ts';
import { draftPage } from './draft/page.ts';
import { outputFolder, readRun } from './run-folder.ts';

const USAGE = 'usage: draft.ts <folder of a run> [--answers <answers.yaml>]';

function main(): string {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { answers: { type: 'string' } } });
  const [path, ...more] = positionals;
  if (path === undefined || more.length > 0) throw new InputError(USAGE);
  const folder = outputFolder(path);
  const own = join(folder, 'answers.yaml');
  const from = values.answers ?? (existsSync(own) ? own : null);
  if (from !== null && !existsSync(from)) throw new InputError(`There is no file ${from}.`);
  // The answers of this folder are the work of a person: another file does not take their place.
  if (values.answers !== undefined && existsSync(own)) {
    throw new InputError(`${path} already holds an answers.yaml. Leave out --answers, or take that file away.`);
  }
  const { report } = readRun(path);
  const draft = draftOf(report, from === null ? [] : readAnswers(from, readFileSync(from, 'utf8')));
  writeFileSync(join(folder, 'draft.md'), draftPage(draft, report));
  writeFileSync(own, writeAnswers(draft.questions));
  const open = draft.questions.filter(({ answer }) => answer === null).length;
  return `Written: draft.md and answers.yaml in ${folder} (${String(open)} open questions)`;
}

try {
  console.log(main());
} catch (error) {
  if (!(error instanceof InputError) && !(error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) throw error;
  console.error((error as Error).message);
  process.exitCode = 1;
}
