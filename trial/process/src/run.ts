/**
 * Runs a finder on the snapshot that a manifest names, scores the report where the manifest names a key, and writes the
 * folder of the run. What it prints holds numbers and names nothing of the project.
 *
 *   node trial/process/src/run.ts <manifest.yaml> --finder <flows|lifecycles> --out <folder> [--no-apex] [--no-words]
 *
 * With `--no-words` no list of English words gives a hint, which shows how much of a result rests on the language.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { workspacePaths } from '../../../packages/engine/src/api/layout.ts';
import { InputError } from './checked.ts';
import { readFacts } from './facts/facts.ts';
import { findFromFlows } from './finder/flows.ts';
import { WordList } from './finder/words.ts';
import { findFromLifecycles } from './lifecycles/lifecycles.ts';
import { readManifest } from './manifest.ts';
import { outputFolder, writeRun } from './run-folder.ts';
import { openSnapshot } from './snapshot.ts';

const FINDERS = new Map([
  ['flows', findFromFlows],
  ['lifecycles', findFromLifecycles],
]);
const USAGE = 'usage: run.ts <manifest.yaml> --finder <flows|lifecycles> --out <folder> [--no-apex] [--no-words]';

function main(): string {
  const began = performance.now();
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      finder: { type: 'string' },
      out: { type: 'string' },
      'no-apex': { type: 'boolean' },
      'no-words': { type: 'boolean' },
    },
  });
  const [path, ...more] = positionals;
  if (path === undefined || more.length > 0 || values.finder === undefined || values.out === undefined) {
    throw new InputError(USAGE);
  }
  const find = FINDERS.get(values.finder);
  if (find === undefined)
    throw new InputError(`There is no finder "${values.finder}". Those there are: ${[...FINDERS.keys()].join(', ')}.`);
  if (!existsSync(path)) throw new InputError(`There is no manifest ${path}.`);
  const manifest = readManifest(path, readFileSync(path, 'utf8'));
  // What is wrong with what was given is said before the work, and not after it, each in one sentence.
  const isFile = (one: string): boolean => existsSync(one) && statSync(one).isFile();
  if (!existsSync(manifest.workspace)) throw new InputError(`There is no workspace ${manifest.workspace}.`);
  if (!isFile(workspacePaths(manifest.workspace).databaseFile)) {
    throw new InputError(`The workspace ${manifest.workspace} holds no database. Take a snapshot of the source first.`);
  }
  if (manifest.key !== null && !isFile(manifest.key)) throw new InputError(`There is no key ${manifest.key}.`);
  // Without its rows a configuration object gives no variant, and a run would say nothing of it.
  for (const { object, export: rows } of manifest.configuration) {
    if (!isFile(rows)) throw new InputError(`There is no export file ${rows}, which the manifest names for ${object}.`);
  }
  if (isFile(resolve(values.out))) throw new InputError(`${values.out} is a file. A run writes into a folder.`);
  const folder = outputFolder(values.out);
  if (existsSync(join(folder, 'process-report.json'))) {
    throw new InputError(`${values.out} already holds a run. Give this one a folder of its own.`);
  }
  WordList.turnOff(values['no-words'] === true);
  const snapshot = openSnapshot(manifest.workspace, manifest.source);
  try {
    const report = find(readFacts(snapshot, manifest.configuration, { apex: values['no-apex'] !== true }));
    writeRun(values.out, manifest, report, {
      seconds: Math.round(performance.now() - began) / 1000,
      // The system counts the memory of a process in KiB.
      peakMiB: Math.round(process.resourceUsage().maxRSS / 1024),
      components: snapshot.components.size,
    });
    const { length } = report.processes;
    return `Written: ${folder} (${String(length)} ${length === 1 ? 'process' : 'processes'})`;
  } finally {
    snapshot.close();
  }
}

try {
  console.log(main());
} catch (error) {
  // A mistake in what was given is said in one sentence. Anything else is a fault of the trial and keeps its stack.
  if (!(error instanceof InputError) && !(error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) throw error;
  console.error((error as Error).message);
  process.exitCode = 1;
}
