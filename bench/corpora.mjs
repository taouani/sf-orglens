/*
 * Times the commands of OrgLens on the public codebases of fixtures/corpora.toml, as a person would run them:
 * the built command line, a new process for every command, with the start of Node.js and the printing.
 *
 *   node bench/corpora.mjs [name ...] [--runs n] [--copies n] [--apex-copies n] [--out file.json]
 *
 *   name           the codebases to time. Default: every one that was downloaded (pnpm run corpora:fetch)
 *   --runs         how often each command is run, default 5. The smallest and the largest time are printed
 *   --copies       also time a made-up source: the first named codebase, or the first of the manifest when none is
 *                  named, with every object and every flow of it copied n times under another name. It stands for a
 *                  repository with very many objects, fields and flows. Nothing of it is real, and it is no org
 *   --apex-copies  also time a made-up source of the same codebase with every class and trigger of it copied n times
 *                  under another name. It stands for a repository with very much Apex
 *
 * Every command also gives the most memory its process held (the peak of its resident set), which the largest of
 * the runs is printed of.
 * It needs a build (pnpm run build) and no network. Every run of a codebase gets a workspace of its own in a
 * temporary folder, so that every snapshot is a first snapshot. The folders are removed at the end, also when
 * the script fails. A run that is interrupted leaves them, since a signal ends the process at once (a handler of the
 * signal would wait for work that is synchronous), and the next run removes such folders once they are an hour old.
 * The codebases are read where they lie and are never changed.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'smol-toml';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(root, 'packages/cli/dist/bin.js');

const args = process.argv.slice(2).filter((arg, index) => !(index === 0 && arg === '--'));
/** Takes an option with its value out of the arguments. */
function option(name, fallback) {
  const at = args.indexOf(name);
  if (at === -1) return fallback;
  const [, value] = args.splice(at, 2);
  if (value === undefined || value.startsWith('--')) usage();
  return value;
}
function usage() {
  console.error('usage: node bench/corpora.mjs [name ...] [--runs n] [--copies n] [--apex-copies n] [--out file.json]');
  process.exit(2);
}
const runs = Number(option('--runs', '5'));
const copies = Number(option('--copies', '0'));
const apexCopies = Number(option('--apex-copies', '0'));
const outFile = option('--out', undefined);
if (
  !(Number.isInteger(runs) && runs >= 1) ||
  !(Number.isInteger(copies) && copies >= 0) ||
  !(Number.isInteger(apexCopies) && apexCopies >= 0)
) {
  usage();
}
if (args.some((arg) => arg.startsWith('--'))) usage();

if (!fs.existsSync(bin)) {
  console.error('The command line is not built. Run "pnpm run build" first.');
  process.exit(1);
}
const manifest = parse(fs.readFileSync(path.join(root, 'fixtures/corpora.toml'), 'utf8')).corpus;
for (const name of args) {
  if (!manifest.some((corpus) => corpus.name === name)) {
    console.error(`fixtures/corpora.toml lists no codebase "${name}".`);
    process.exit(2);
  }
}

const remove = (folder) => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
for (const name of fs.readdirSync(os.tmpdir())) {
  const leftover = path.join(os.tmpdir(), name);
  try {
    if (name.startsWith('orglens-corpora-') && Date.now() - fs.statSync(leftover).mtimeMs > 3_600_000) remove(leftover);
  } catch {
    // Somebody else's folder, or one that is just being removed.
  }
}
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'orglens-corpora-'));
process.on('exit', () => remove(temporary));

const now = () => Number(process.hrtime.bigint()) / 1e6;
const seconds = (milliseconds) => +(milliseconds / 1000).toFixed(2);
const range = (times) => ({ least: seconds(Math.min(...times)), most: seconds(Math.max(...times)) });

/**
 * A module each command is started with: when the process ends, it writes the most memory the process held, in
 * kilobytes, to the file the variable names. It is loaded before the command and changes nothing of it.
 */
const peakModule = path.join(temporary, 'peak.mjs');
fs.writeFileSync(
  peakModule,
  "import fs from 'node:fs';\n" +
    "process.on('exit', () => fs.writeFileSync(process.env.ORGLENS_BENCH_PEAK, String(process.resourceUsage().maxRSS)));\n",
);
const peakFile = path.join(temporary, 'peak.txt');

/**
 * Runs one command in a workspace and gives its time, the most memory its process held in megabytes (MiB) and what
 * it printed. A command that fails ends the script.
 */
function orglens(workspace, command, allowed = [0]) {
  fs.rmSync(peakFile, { force: true });
  const start = now();
  const result = spawnSync(process.execPath, ['--import', pathToFileURL(peakModule).href, bin, ...command], {
    cwd: workspace,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    env: { ...process.env, ORGLENS_BENCH_PEAK: peakFile },
  });
  const milliseconds = now() - start;
  if (!allowed.includes(result.status)) {
    throw new Error(`orglens ${command.join(' ')} ended with ${String(result.status)}: ${result.stderr}`);
  }
  const megabytes = +(Number(fs.readFileSync(peakFile, 'utf8')) / 1024).toFixed(0);
  return { milliseconds, megabytes, stdout: result.stdout, status: result.status };
}

/** A new workspace with one source: folders of a repository, read from disk as they are. */
function workspaceFor(name, repository, paths) {
  const workspace = fs.mkdtempSync(path.join(temporary, 'workspace-'));
  orglens(workspace, ['init']);
  const repo = path.relative(workspace, repository).split(path.sep).join('/');
  fs.appendFileSync(
    path.join(workspace, 'orglens.toml'),
    `\n[sources.${name}]\nkind = "git"\nrepo = ${JSON.stringify(repo)}\npaths = ${JSON.stringify(paths)}\n`,
  );
  return workspace;
}

/** The fields of a codebase by the names of its files, as `Object.Field`, sorted. At most `most` of them. */
function fieldsOf(repository, paths, most) {
  const fields = [];
  const find = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const at = path.join(folder, entry.name);
      if (entry.isDirectory()) find(at);
      else if (entry.name.endsWith('.field-meta.xml') && path.basename(path.dirname(at)) === 'fields') {
        const object = path.basename(path.dirname(path.dirname(at)));
        fields.push(`${object}.${entry.name.slice(0, -'.field-meta.xml'.length)}`);
      }
    }
  };
  for (const one of paths) find(path.join(repository, one));
  return fields.sort().slice(0, most);
}

/**
 * The field that most components refer to, and the first that a single component refers to, by the JSON
 * output of `impact` for the fields of the codebase.
 */
function fieldsToAsk(workspace, name, fields) {
  let hub;
  let ordinary;
  for (const field of fields) {
    const asked = orglens(workspace, ['impact', field, '--source', name, '--json'], [0, 2, 5]);
    // A name that fits two components, or none, is not a question this benchmark asks.
    if (asked.status === 2) continue;
    const count = JSON.parse(asked.stdout).data.results.length;
    if (hub === undefined || count > hub.count) hub = { field, count };
    if (count === 1 && ordinary === undefined) ordinary = { field, count };
  }
  return { hub, ordinary };
}

/** The lines of a text: its line ends, and one more where its last line has none. */
const linesOf = (text) => (text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0));

/** Every class of a codebase by the name of its file, sorted. */
function classesOf(repository, paths) {
  const classes = [];
  const find = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const at = path.join(folder, entry.name);
      if (entry.isDirectory()) find(at);
      else if (entry.name.endsWith('.cls')) classes.push(entry.name.slice(0, -'.cls'.length));
    }
  };
  for (const one of paths) find(path.join(repository, one));
  return classes.sort();
}

/**
 * The lengths of the answers about what refers to each class, as the least, the median, the ninetieth percentile and
 * the most of them, and the class with the longest answer.
 */
function classesToAsk(workspace, name, classes) {
  const lengths = [];
  let hub;
  for (const one of classes) {
    const asked = orglens(workspace, ['impact', one, '--source', name, '--json'], [0, 2, 5]);
    if (asked.status === 2) continue;
    const count = JSON.parse(asked.stdout).data.results.length;
    lengths.push(count);
    if (hub === undefined || count > hub.count) hub = { name: one, count };
  }
  lengths.sort((a, b) => a - b);
  const at = (share) => lengths[Math.min(lengths.length - 1, Math.floor(share * lengths.length))];
  return {
    hubClass: hub,
    classAnswers:
      lengths.length === 0
        ? undefined
        : { asked: lengths.length, least: lengths[0], median: at(0.5), ninetieth: at(0.9), most: lengths.at(-1) },
  };
}

/**
 * Times the commands on one source, `runs` times, each in a workspace of its own. `questions` are the fields
 * to ask about, or the list of fields to choose them from, and `classes` the class to ask about, or the list of
 * classes to choose it from.
 */
function time(name, repository, paths, questions, classes = []) {
  const times = {
    snapshot: [],
    analyse: [],
    coverage: [],
    impactHub: [],
    impactOrdinary: [],
    impactJson: [],
    impactClass: [],
  };
  const peaks = Object.fromEntries(Object.keys(times).map((command) => [command, 0]));
  const peak = (command, result) => {
    peaks[command] = Math.max(peaks[command], result.megabytes);
    return result;
  };
  let facts;
  for (let run = 0; run < runs; run++) {
    const workspace = workspaceFor(name, repository, paths);
    // A snapshot that lacks something ends with 5 and is still a snapshot.
    const snapshot = peak('snapshot', orglens(workspace, ['snapshot', name, '--json'], [0, 5]));
    times.snapshot.push(snapshot.milliseconds);
    if (facts === undefined) {
      const { data } = JSON.parse(snapshot.stdout);
      facts = {
        report: {
          status: data.snapshot.status,
          files: data.snapshot.files,
          megabytes: +(data.snapshot.bytes / 1048576).toFixed(1),
          components: data.analysis.components,
          references: data.analysis.references,
          analysed: data.types.reduce((sum, type) => sum + type.analysed, 0),
          analysisComplete: data.analysis.complete,
          apexFailedFiles: data.analysis.origins.find((one) => one.origin === 'parser:apex')?.failedFiles,
        },
        ...(Array.isArray(questions) ? fieldsToAsk(workspace, name, questions) : questions),
        ...(Array.isArray(classes) ? classesToAsk(workspace, name, classes) : classes),
      };
    }
    times.analyse.push(peak('analyse', orglens(workspace, ['analyse', name], [0, 5])).milliseconds);
    times.coverage.push(peak('coverage', orglens(workspace, ['coverage', name], [0, 5])).milliseconds);
    if (facts.hub !== undefined) {
      const ask = ['impact', facts.hub.field, '--source', name];
      times.impactHub.push(peak('impactHub', orglens(workspace, ask, [0, 5])).milliseconds);
      const asJson = peak('impactJson', orglens(workspace, [...ask, '--json'], [0, 5]));
      times.impactJson.push(asJson.milliseconds);
      facts.hubResults = JSON.parse(asJson.stdout).data.results.length;
    }
    if (facts.ordinary !== undefined) {
      const ask = ['impact', facts.ordinary.field, '--source', name];
      times.impactOrdinary.push(peak('impactOrdinary', orglens(workspace, ask, [0, 5])).milliseconds);
    }
    if (facts.hubClass !== undefined) {
      const asked = peak(
        'impactClass',
        orglens(workspace, ['impact', facts.hubClass.name, '--source', name, '--json'], [0, 5]),
      );
      times.impactClass.push(asked.milliseconds);
      facts.hubClassResults = JSON.parse(asked.stdout).data.results.length;
    }
    if (run === runs - 1) {
      const database = path.join(workspace, '.orglens/orglens.db');
      facts.databaseBytes = fs.statSync(database).size;
    }
    remove(workspace);
  }
  return {
    name,
    runs,
    snapshot: facts.report,
    databaseMegabytes: +(facts.databaseBytes / 1048576).toFixed(1),
    hub: facts.hub === undefined ? undefined : { field: facts.hub.field, results: facts.hubResults },
    hubClass: facts.hubClass === undefined ? undefined : { class: facts.hubClass.name, results: facts.hubClassResults },
    classAnswers: facts.classAnswers,
    ordinary: facts.ordinary?.field,
    seconds: Object.fromEntries(
      Object.entries(times)
        .filter(([, list]) => list.length > 0)
        .map(([command, list]) => [command, range(list)]),
    ),
    peakMegabytes: Object.fromEntries(Object.entries(peaks).filter(([command]) => times[command].length > 0)),
  };
}

/** The name of an object in its copy `n`: `Invoice__c` becomes `Invoice_n__c`, and `Account` `Account_n__c`. */
function copyName(object, n) {
  const ending = /__(?:c|mdt|e|x|b)$/i.exec(object)?.[0] ?? '';
  return `${object.slice(0, object.length - ending.length)}_${String(n)}${ending === '' ? '__c' : ending}`;
}

/** Runs Git in a folder, without the settings of the machine. A failure ends the script. */
function git(folder, ...command) {
  const result = spawnSync('git', command, {
    cwd: folder,
    encoding: 'utf8',
    env: { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1' },
  });
  if (result.status !== 0) throw new Error(`git ${command[0]} ended with ${String(result.status)}: ${result.stderr}`);
}

/**
 * A copy of a codebase with every folder of an object and every flow in the source format copied `count` times under
 * another name, in a package folder of its own. A copy of an object keeps its files as they are, so a lookup of it
 * leads to the object it led to. A copy of a flow names the copies of the objects of the codebase where the flow names
 * them in an `object` or `objectType` element, so that `$Record` and the records it reads and writes are those of the
 * copy. Every other name in it, a subflow, an Apex class or an object the codebase does not hold, stays as it is.
 *
 * The copy is a Git repository with one commit, and it has the project file and the `.forceignore` of the
 * codebase, so that it is read the way the codebase is: with a commit to name, and with the same files left out.
 */
function withCopies(corpus, count) {
  const repository = path.join(temporary, `${corpus.name}-copies`);
  const original = path.join(root, '.corpora', corpus.name);
  for (const one of corpus.paths) {
    fs.cpSync(path.join(original, one), path.join(repository, one), { recursive: true });
  }
  for (const file of ['sfdx-project.json', '.forceignore']) {
    if (fs.existsSync(path.join(original, file))) fs.cpSync(path.join(original, file), path.join(repository, file));
  }
  const objects = [];
  const flows = [];
  const find = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const at = path.join(folder, entry.name);
      if (!entry.isDirectory()) {
        // A flow in the metadata format (`.flow`) is not copied.
        if (entry.name.endsWith('.flow-meta.xml')) flows.push(at);
      } else if (entry.name === 'objects') objects.push(...fs.readdirSync(at).map((name) => path.join(at, name)));
      else find(at);
    }
  };
  for (const one of corpus.paths) find(path.join(repository, one));
  // Salesforce reads the name of an object without regard to capitals.
  const names = new Set(objects.map((folder) => path.basename(folder).toLowerCase()));
  const texts = flows.map((file) => ({
    flow: path.basename(file, '.flow-meta.xml'),
    text: fs.readFileSync(file, 'utf8'),
  }));
  const flowNames = new Set(texts.map(({ flow }) => flow.toLowerCase()));
  fs.mkdirSync(path.join(repository, 'copies', 'flows'), { recursive: true });
  for (let n = 1; n <= count; n++) {
    for (const folder of objects) {
      const object = path.basename(folder);
      const target = path.join(repository, 'copies', 'objects', copyName(object, n));
      fs.cpSync(folder, target, { recursive: true });
      const file = path.join(target, `${object}.object-meta.xml`);
      if (fs.existsSync(file)) fs.renameSync(file, path.join(target, `${copyName(object, n)}.object-meta.xml`));
    }
    for (const { flow, text } of texts) {
      // A tag may end on a line of its own, as `<object\n    >`.
      const copy = text.replace(/<(object|objectType)(\s*)>([^<]*)<\/\1(\s*)>/g, (whole, tag, before, value, after) =>
        names.has(value.trim().toLowerCase())
          ? `<${tag}${before}>${copyName(value.trim(), n)}</${tag}${after}>`
          : whole,
      );
      // Two flows of one name in two folders would make one file of two, and a flow of the codebase named as the
      // copy of another would make two flows of one name. Neither is made.
      const copyOfFlow = `${flow}_${String(n)}`;
      if (flowNames.has(copyOfFlow.toLowerCase())) throw new Error(`The codebase has a flow named ${copyOfFlow}.`);
      fs.writeFileSync(path.join(repository, 'copies', 'flows', `${copyOfFlow}.flow-meta.xml`), copy, { flag: 'wx' });
    }
  }
  git(repository, 'init', '--quiet');
  git(repository, 'add', '--all');
  git(
    repository,
    '-c',
    'user.name=bench',
    '-c',
    'user.email=bench@example.invalid',
    'commit',
    '--quiet',
    '-m',
    'copies',
  );
  return { repository, paths: [...corpus.paths, 'copies'], objects: objects.length, flows: flows.length };
}

/**
 * A copy of a codebase with every class and trigger in it copied `count` times under another name, in a package
 * folder of its own: `Foo.cls` becomes `Foo_n.cls`, and in each copy every word that is the name of a class or a
 * trigger of the codebase gets the same ending, in any case, so that a copy calls the classes of its own copy. Objects
 * and fields keep their names, so every copy reads and writes the fields of the codebase. A word that is a class
 * name and stands for something else, such as a variable of the same name, is renamed with it, which changes nothing
 * a parser sees. The copy is a Git repository with one commit, with the project file and the `.forceignore` of the
 * codebase.
 */
function withApexCopies(corpus, count) {
  const repository = path.join(temporary, `${corpus.name}-apex-copies`);
  const original = path.join(root, '.corpora', corpus.name);
  for (const one of corpus.paths) {
    fs.cpSync(path.join(original, one), path.join(repository, one), { recursive: true });
  }
  for (const file of ['sfdx-project.json', '.forceignore']) {
    if (fs.existsSync(path.join(original, file))) fs.cpSync(path.join(original, file), path.join(repository, file));
  }
  const units = [];
  const find = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const at = path.join(folder, entry.name);
      if (entry.isDirectory()) find(at);
      else if (/\.(?:cls|trigger)$/.test(entry.name) && fs.existsSync(`${at}-meta.xml`)) units.push(at);
    }
  };
  for (const one of corpus.paths) find(path.join(repository, one));
  const nameOf = (file) => path.basename(file).replace(/\.(?:cls|trigger)$/, '');
  // The longest names first, so that a name that starts another is not taken for it.
  const names = units.map(nameOf).sort((a, b) => b.length - a.length);
  const word = new RegExp(`\\b(?:${names.join('|')})\\b`, 'gi');
  const texts = units.map((file) => ({
    file,
    text: fs.readFileSync(file, 'utf8'),
    meta: fs.readFileSync(`${file}-meta.xml`),
  }));
  let lines = 0;
  for (let n = 0; n <= count; n++) {
    for (const { file, text, meta } of texts) {
      lines += linesOf(text);
      if (n === 0) continue;
      const folder = path.join(repository, 'copies', file.endsWith('.cls') ? 'classes' : 'triggers');
      fs.mkdirSync(folder, { recursive: true });
      const target = path.join(folder, `${nameOf(file)}_${String(n)}${path.extname(file)}`);
      fs.writeFileSync(
        target,
        text.replace(word, (found) => `${found}_${String(n)}`),
        { flag: 'wx' },
      );
      fs.writeFileSync(`${target}-meta.xml`, meta, { flag: 'wx' });
    }
  }
  git(repository, 'init', '--quiet');
  git(repository, 'add', '--all');
  git(
    repository,
    '-c',
    'user.name=bench',
    '-c',
    'user.email=bench@example.invalid',
    'commit',
    '--quiet',
    '-m',
    'copies',
  );
  return { repository, paths: [...corpus.paths, 'copies'], units: units.length, lines };
}

const results = [];
const asked = manifest.filter((corpus) => args.length === 0 || args.includes(corpus.name));
for (const corpus of asked) {
  const repository = path.join(root, '.corpora', corpus.name);
  if (!fs.existsSync(repository)) {
    console.error(`${corpus.name}: not downloaded. Run "pnpm run corpora:fetch".`);
    continue;
  }
  console.error(`${corpus.name}: ${String(runs)} runs`);
  results.push(
    time(
      corpus.name,
      repository,
      corpus.paths,
      fieldsOf(repository, corpus.paths, 1000),
      classesOf(repository, corpus.paths),
    ),
  );
}
const first = args.length === 0 ? asked[0] : manifest.find((corpus) => corpus.name === args[0]);
const base = results.find((result) => result.name === first?.name);
if ((copies > 0 || apexCopies > 0) && (first === undefined || base === undefined)) {
  console.error(`--copies and --apex-copies need the codebase "${first?.name ?? '?'}", which is not downloaded.`);
  process.exitCode = 1;
}
// The questions are those of the codebase itself, so that the times can be held side by side.
const sameQuestions = () => ({
  hub: base.hub === undefined ? undefined : { field: base.hub.field },
  ordinary: base.ordinary === undefined ? undefined : { field: base.ordinary },
});
const sameClass = () => ({ hubClass: base.hubClass === undefined ? undefined : { name: base.hubClass.class } });
if (copies > 0 && first !== undefined && base !== undefined) {
  console.error(`${first.name} with ${String(copies)} copies of every object and flow: ${String(runs)} runs`);
  const made = withCopies(first, copies);
  results.push({
    ...time(`${first.name}-copies`, made.repository, made.paths, sameQuestions(), sameClass()),
    madeUp: { of: first.name, copies, objects: made.objects, flows: made.flows },
  });
}
if (apexCopies > 0 && first !== undefined && base !== undefined) {
  console.error(`${first.name} with ${String(apexCopies)} copies of every class and trigger: ${String(runs)} runs`);
  const made = withApexCopies(first, apexCopies);
  results.push({
    ...time(`${first.name}-apex-copies`, made.repository, made.paths, sameQuestions(), sameClass()),
    madeUp: { of: first.name, apexCopies, classesAndTriggers: made.units, linesOfApex: made.lines },
  });
}

const output = JSON.stringify(
  { node: process.version, platform: `${os.platform()} ${os.arch()}`, cpus: os.cpus().length, results },
  null,
  2,
);
if (outFile !== undefined) fs.writeFileSync(outFile, `${output}\n`);
console.log(output);
