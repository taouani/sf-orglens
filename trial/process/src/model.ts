/**
 * The test of a language model beside the rules (docs/plans/process-draft.md). The model itself runs elsewhere: this
 * prepares what it reads, checks what it writes, and hides from the judge who wrote what.
 *
 *   node trial/process/src/model.ts facts <folder of a run> --out <facts.md> [--short]
 *   node trial/process/src/model.ts source <manifest.yaml> --out <folder>
 *   node trial/process/src/model.ts check <manifest.yaml> --claims <claims.json> --out <folder>
 *   node trial/process/src/model.ts blind <folder of a run> [...] --seed <text> --out <folder> --which <which.json>
 *   node trial/process/src/model.ts open --which <which.json> --judged <folder with the filled sheets> --out <folder>
 *
 * What it prints holds numbers and names nothing of the project.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { InputError } from './checked.ts';
import { readManifest } from './manifest.ts';
import { blindSheet, shuffled, unblinded } from './model/blind.ts';
import { checkClaims, readClaims } from './model/claims.ts';
import { factsPage, shortFactsPage } from './model/facts-page.ts';
import { outputFolder, readRun, writeJson, writeRun } from './run-folder.ts';
import { writeSource } from './model/source-files.ts';
import { openSnapshot } from './snapshot.ts';

const USAGE = 'usage: model.ts <facts|source|check|blind|open> ... (the head of the file says the rest)';

function main(): string {
  const began = performance.now();
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      claims: { type: 'string' },
      seed: { type: 'string' },
      which: { type: 'string' },
      judged: { type: 'string' },
      short: { type: 'boolean' },
    },
  });
  const [command, ...paths] = positionals;
  const [path] = paths;
  const { out, claims, seed, which, judged } = values;
  if (out === undefined) throw new InputError(USAGE);
  if (command === 'facts' && path !== undefined) {
    const { report } = readRun(path);
    const page = values.short === true ? shortFactsPage(report) : factsPage(report);
    writeFileSync(outputFolder(out), page);
    return `Written: ${out} (${String(page.split('\n').length)} lines)`;
  }
  if (command === 'source' && path !== undefined) {
    const manifest = readManifest(path, readFileSync(path, 'utf8'));
    const snapshot = openSnapshot(manifest.workspace, manifest.source);
    try {
      const { written, left } = writeSource(snapshot.files, outputFolder(out));
      return `Written: ${String(written)} files. Left out: ${String(left)}, nearly all uploads and translations`;
    } finally {
      snapshot.close();
    }
  }
  if (command === 'check' && path !== undefined && claims !== undefined) {
    const manifest = readManifest(path, readFileSync(path, 'utf8'));
    const claimed = readClaims(claims, readFileSync(claims, 'utf8'));
    const snapshot = openSnapshot(manifest.workspace, manifest.source);
    try {
      const { report, ...counts } = checkClaims(claimed, snapshot);
      writeRun(out, manifest, report, {
        seconds: Math.round(performance.now() - began) / 1000,
        peakMiB: Math.round(process.resourceUsage().maxRSS / 1024),
        components: snapshot.components.size,
      });
      writeJson(join(outputFolder(out), 'dropped.json'), counts);
      return `${String(report.processes.length)} entries kept. ${JSON.stringify(counts)}`;
    } finally {
      snapshot.close();
    }
  }
  if (command === 'blind' && path !== undefined && seed !== undefined && which !== undefined) {
    const folder = outputFolder(out);
    mkdirSync(folder, { recursive: true });
    const runs = shuffled(paths, seed, (one) => one).map((one, index) => {
      const letter = String.fromCodePoint(65 + index);
      const { page, sheet } = blindSheet(letter, readRun(one).report, seed);
      writeFileSync(join(folder, `${letter}.md`), page);
      writeFileSync(join(folder, `${letter}.csv`), sheet);
      return { letter, run: resolve(one) };
    });
    writeJson(outputFolder(which), { seed, runs });
    return `Written: ${String(runs.length)} drafts`;
  }
  if (command === 'open' && which !== undefined && judged !== undefined) {
    const said = JSON.parse(readFileSync(which, 'utf8')) as { seed: string; runs: { letter: string; run: string }[] };
    const folder = outputFolder(out);
    mkdirSync(folder, { recursive: true });
    for (const [index, { letter, run }] of said.runs.entries()) {
      const { report, record, scored } = readRun(run);
      if (scored === null) throw new InputError(`${run} was run without a key.`);
      const { entries } = blindSheet(letter, report, said.seed);
      const sheet = join(judged, `${letter}.csv`);
      const text = unblinded(
        sheet,
        readFileSync(sheet, 'utf8'),
        record.project,
        entries,
        scored.key.processes.map(({ id }) => id),
      );
      writeFileSync(join(folder, `${String(index + 1)}.csv`), text);
    }
    return said.runs.map(({ run }, index) => `${String(index + 1)}.csv is of ${run}`).join('\n');
  }
  throw new InputError(USAGE);
}

try {
  console.log(main());
} catch (error) {
  if (!(error instanceof InputError) && !(error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) throw error;
  console.error((error as Error).message);
  process.exitCode = 1;
}
