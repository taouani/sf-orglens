/**
 * Runs a finder on the snapshot that a manifest names, scores the report where the manifest names a key, and writes the
 * folder of the run. What it prints holds numbers and names nothing of the project.
 *
 *   node --conditions=@sf-orglens/source trial/process/src/run.ts <manifest.yaml> --finder flows --out <folder> [--no-apex]
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { InputError } from './checked.ts';
import { readFacts } from './facts/facts.ts';
import { findFromFlows } from './finder/flows.ts';
import { readManifest } from './manifest.ts';
import { outputFolder, writeRun } from './run-folder.ts';
import { openSnapshot } from './snapshot.ts';

const USAGE = 'usage: run.ts <manifest.yaml> --finder flows --out <folder> [--no-apex]';

function main(): string {
  const began = performance.now();
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { finder: { type: 'string' }, out: { type: 'string' }, 'no-apex': { type: 'boolean' } },
  });
  const [path, ...more] = positionals;
  if (path === undefined || more.length > 0 || values.finder === undefined || values.out === undefined) {
    throw new InputError(USAGE);
  }
  if (values.finder !== 'flows')
    throw new InputError(`There is no finder "${values.finder}". The one there is: flows.`);
  if (!existsSync(path)) throw new InputError(`There is no manifest ${path}.`);
  const manifest = readManifest(path, readFileSync(path, 'utf8'));
  // A folder that cannot be written is said before the work, and not after it.
  const folder = outputFolder(values.out);
  if (existsSync(join(folder, 'process-report.json'))) {
    throw new InputError(`${values.out} already holds a run. Give this one a folder of its own.`);
  }
  if (values['no-apex'] !== true) {
    console.error('No chain leads through Apex yet, so this is a run without it, as with --no-apex.');
  }
  const snapshot = openSnapshot(manifest.workspace, manifest.source);
  try {
    const report = findFromFlows(readFacts(snapshot, manifest.configuration, { apex: false }));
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
