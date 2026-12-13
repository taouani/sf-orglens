/*
 * Packs both packages the way a release would, installs the tarballs into an
 * empty folder with npm, and runs the installed `orglens` binary.
 *
 * This catches what tests from source cannot: a wrong `files` list, a broken
 * `exports` map, a missing dependency, or a binary that does not start. The
 * installed binary also takes a snapshot of the fixture project, and of the
 * project with a class that does not parse: the grammar of Apex is a file of
 * its own in a dependency, and is found only where the package is installed.
 * Last, it runs the jobs of the workflow of GitHub Actions that docs/ci.md
 * shows, with the installed binary, on a repository with a commit that merges.
 *
 * Run `pnpm run build` first.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ciWorkflow } from '../packages/cli/test/helpers/ci-workflow.ts';
import { commitAll, runGit } from '../packages/cli/test/helpers/git.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.platform === 'win32';

/**
 * The runs of the workflow of docs/ci.md: for a pull request `from` the repository or a fork, whether the change holds a
 * class that does not parse, and what the run is to end in. `depth` takes the place of the `fetch-depth` of the
 * workflow.
 */
const CI_SCENARIOS = [
  { name: 'repository', from: 'repository', broken: false, ends: 'posted' },
  { name: 'fork', from: 'fork', broken: true, ends: 'summary' },
  { name: 'shallow', from: 'repository', depth: 1, broken: false, ends: 'failed' },
];

/**
 * The keys of the workflow of docs/ci.md that the smoke test knows: of the workflow, of a job, of a step that runs an
 * action or a script, and the inputs of each action. Any other key could change what runs on GitHub, so it fails the
 * run.
 */
const CI_KEYS = {
  workflow: ['name', 'on', 'concurrency', 'permissions', 'jobs'],
  job: ['name', 'needs', 'if', 'runs-on', 'timeout-minutes', 'permissions', 'steps'],
  action: ['name', 'if', 'uses', 'with'],
  script: ['name', 'if', 'env', 'run'],
  inputs: {
    'actions/checkout': ['path', 'fetch-depth', 'persist-credentials'],
    'actions/setup-node': ['node-version'],
    'actions/upload-artifact': ['name', 'path', 'if-no-files-found', 'retention-days', 'overwrite'],
    'actions/download-artifact': ['name'],
  },
};
/** Where the workflow may hold an expression `${{ }}`: the group of `concurrency`, and a variable of a step. */
const CI_EXPRESSIONS = /^(concurrency\.group|jobs\.[\w-]+\.steps\.\d+\.env\.\w+)$/;

/** Quotes one argument for cmd.exe. Paths with spaces would otherwise be split. */
const quote = (text) => (/[\s"&|<>^()]/.test(text) ? `"${text.replaceAll('"', '\\"')}"` : text);

/** Runs a program and returns what it wrote. An exit code other than 0 is a failure. */
function run(command, args, cwd) {
  return started(command, args, cwd).stdout;
}

/** Runs a program and returns what it wrote and its exit code. An exit code other than 0 and those `allowed` is a failure. */
function started(command, args, cwd, allowed = []) {
  // npm and pnpm are .cmd shims on Windows and need a shell to start. A shell joins its arguments
  // without quoting, so they are quoted here. Node.js itself is started directly, without a shell.
  const viaShell = windows && command !== process.execPath;
  const result = viaShell
    ? spawnSync([command, ...args].map(quote).join(' '), { cwd, encoding: 'utf8', shell: true })
    : spawnSync(command, args, { cwd, encoding: 'utf8' });
  if (result.status !== 0 && !allowed.includes(result.status)) {
    console.error(`$ ${command} ${args.join(' ')}\n${result.stdout}${result.stderr}`);
    throw new Error(`${command} exited with code ${String(result.status)}`);
  }
  return result;
}

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exitCode = 1;
}

if (!existsSync(join(root, 'packages/cli/dist/bin.js'))) {
  console.error('Run "pnpm run build" first: packages/cli/dist is missing.');
  process.exit(2);
}

const work = mkdtempSync(join(tmpdir(), 'orglens-pack-'));
try {
  const tarballs = join(work, 'tarballs');
  for (const pkg of ['engine', 'cli']) {
    run('pnpm', ['pack', '--pack-destination', tarballs], join(root, 'packages', pkg));
  }
  const packed = readdirSync(tarballs).filter((name) => name.endsWith('.tgz'));
  if (packed.length !== 2) throw new Error(`Expected 2 tarballs, found ${String(packed.length)}`);
  console.log(`packed: ${packed.join(', ')}`);

  const app = join(work, 'app');
  mkdirSync(app);
  writeFileSync(join(app, 'package.json'), '{ "name": "orglens-pack-smoke", "private": true }\n');
  run('npm', ['install', '--no-audit', '--no-fund', ...packed.map((name) => join(tarballs, name))], app);

  // Each package ships its licence, notice and readme, and no TypeScript source or build cache.
  const rootNotice = readFileSync(join(root, 'NOTICE'), 'utf8');
  const rootLicense = readFileSync(join(root, 'LICENSE'), 'utf8');
  for (const name of ['@sf-orglens/engine', 'sf-orglens']) {
    const installed = join(app, 'node_modules', name);
    const shipped = readdirSync(installed, { recursive: true }).map(String);
    for (const required of ['LICENSE', 'NOTICE', 'README.md', 'package.json']) {
      if (!shipped.includes(required)) fail(`${name} does not ship ${required}`);
    }
    // The engine ships the model of the standard objects, which every analysis reads (decision record 0187).
    if (
      name === '@sf-orglens/engine' &&
      !shipped.map((file) => file.replaceAll('\\', '/')).includes('standard/model.json')
    ) {
      fail(`${name} does not ship standard/model.json`);
    }
    if (shipped.includes('NOTICE') && readFileSync(join(installed, 'NOTICE'), 'utf8') !== rootNotice) {
      fail(`${name} ships a NOTICE that differs from the one at the repository root`);
    }
    if (shipped.includes('LICENSE') && readFileSync(join(installed, 'LICENSE'), 'utf8') !== rootLicense) {
      fail(`${name} ships a LICENSE that differs from the one at the repository root`);
    }
    // Source maps must carry their sources, because the TypeScript files are not shipped.
    for (const map of shipped.filter((file) => file.endsWith('.js.map'))) {
      if (!('sourcesContent' in JSON.parse(readFileSync(join(installed, map), 'utf8')))) {
        fail(`${name}: ${map} points at sources that are not in the package`);
      }
    }
    if (shipped.some((file) => file.endsWith('.d.ts.map'))) fail(`${name} ships declaration maps without sources`);
    const unwanted = shipped.filter(
      (file) => (file.endsWith('.ts') && !file.endsWith('.d.ts')) || file.endsWith('.tsbuildinfo'),
    );
    if (unwanted.length > 0) fail(`${name} ships files it should not: ${unwanted.join(', ')}`);
    const manifest = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8'));
    if (JSON.stringify(manifest).includes('workspace:')) fail(`${name} still has a workspace: dependency`);
    if (JSON.stringify(manifest.exports ?? {}).includes('/src/')) fail(`${name} exports point at src/`);
  }

  const expectedVersion = JSON.parse(readFileSync(join(root, 'packages/cli/package.json'), 'utf8')).version;
  const versionLine = run('npm', ['exec', '--offline', '--', 'orglens', '--version'], app).trim();
  console.log(`orglens --version: ${versionLine}`);
  if (!versionLine.startsWith(`sf-orglens/${expectedVersion} engine/`)) {
    fail(`unexpected version line: ${versionLine}`);
  }

  const help = run('npm', ['exec', '--offline', '--', 'orglens', '--help'], app);
  if (!help.includes('Usage: orglens')) fail('help output has no usage line');

  // The installed binary creates a workspace and reports on it, and its output matches the envelope.
  const workspace = join(app, 'workspace');
  mkdirSync(workspace);
  const orglensWithStatus = (allowed, ...args) =>
    started('npm', ['exec', '--offline', '--', 'orglens', '--workspace', workspace, ...args], app, allowed);
  const orglens = (...args) => orglensWithStatus([], ...args).stdout.trim();
  const lastLine = (text) => text.split('\n').at(-1) ?? '';
  orglens('init', '--json');
  orglens('source', 'add', 'repo', '--kind', 'git', '--json');
  const status = JSON.parse(lastLine(orglens('status', '--json')));
  if (status.ok !== true || status.data?.store?.state !== 'ready' || status.data?.sources?.[0]?.name !== 'repo') {
    fail(`unexpected status of a new workspace: ${JSON.stringify(status)}`);
  }
  const doctor = JSON.parse(lastLine(orglens('doctor', '--json')));
  if (doctor.data?.ok !== true) fail(`doctor found a problem in a new workspace: ${JSON.stringify(doctor.data)}`);

  // The installed binary reads a project with the Salesforce library it was installed with. This is where a
  // dependency that is missing from the package would show.
  cpSync(join(root, 'fixtures/billing-sfdx'), join(workspace, 'project'), { recursive: true });
  orglens('source', 'add', 'fixture', '--kind', 'git', '--repo', 'project', '--json');
  const snapshot = JSON.parse(lastLine(orglens('snapshot', 'fixture', '--json')));
  const components = (snapshot.data?.types ?? []).reduce((sum, type) => sum + type.retrieved, 0);
  // How many components the fixture has is the business of the tests. Here it matters that they were found at all.
  if (snapshot.data?.snapshot?.status !== 'complete' || components === 0) {
    fail(`unexpected snapshot of the fixture project: ${JSON.stringify(snapshot)}`);
  } else {
    console.log(`orglens snapshot: ${String(components)} components in ${String(snapshot.data.snapshot.files)} files`);
  }
  const malformed = (report) => (report.data?.issues ?? []).filter((issue) => issue.code === 'APEX_MALFORMED');
  if (snapshot.data?.analysis?.complete !== true || malformed(snapshot).length > 0) {
    fail(`the analysis of the fixture project is not complete: ${JSON.stringify(snapshot.data?.analysis)}`);
  }

  // The installed binary loads the grammar of Apex and parses with it: a class that does not parse is an error of
  // the analysis, at the line the parser stops at, and the snapshot ends with 5, since its analysis is incomplete.
  const classes = join(workspace, 'project/force-app/main/default/classes');
  writeFileSync(join(classes, 'SmokeBroken.cls'), 'public class SmokeBroken {\n    Integer x = ;\n}\n');
  writeFileSync(
    join(classes, 'SmokeBroken.cls-meta.xml'),
    readFileSync(
      join(
        classes,
        readdirSync(classes).find((name) => name.endsWith('.cls-meta.xml')),
      ),
      'utf8',
    ),
  );
  const second = orglensWithStatus([5], 'snapshot', 'fixture', '--json');
  if (second.status !== 5) fail(`the snapshot with a class that does not parse ended with ${String(second.status)}`);
  const broken = JSON.parse(lastLine(second.stdout.trim()));
  const [issue, ...more] = malformed(broken);
  if (issue?.component !== 'ApexClass:smokebroken' || issue.details?.line !== 2 || more.length > 0) {
    fail(`the class that does not parse is not the one error of Apex: ${JSON.stringify(malformed(broken))}`);
  } else {
    console.log(`orglens snapshot: ${issue.message}`);
  }

  // The schema of the JSON output is shipped and can be found by its package path.
  writeFileSync(
    join(app, 'schema-probe.mjs'),
    "import { readFileSync } from 'node:fs';\n" +
      "import { fileURLToPath } from 'node:url';\n" +
      "const file = fileURLToPath(import.meta.resolve('sf-orglens/schemas/output.schema.json'));\n" +
      "console.log(JSON.parse(readFileSync(file, 'utf8')).properties.schemaVersion.const);\n",
  );
  const schemaVersion = run(process.execPath, ['schema-probe.mjs'], app).trim();
  if (schemaVersion !== String(status.schemaVersion)) {
    fail(`the shipped schema is for version ${schemaVersion}, the output says ${String(status.schemaVersion)}`);
  }

  // The workflow of docs/ci.md runs its jobs with the installed binary: as a pull request of the repository, as one
  // from a fork whose change does not parse, and with a checkout too shallow to hold the base. It runs on Linux, and
  // is not run on Windows, where `bash` is no shell of the runner.
  if (windows) {
    console.log('workflow of docs/ci.md: runs on Linux, not run on Windows');
  } else {
    for (const scenario of CI_SCENARIOS) runCiWorkflow(work, join(app, 'node_modules', '.bin'), scenario);
  }

  // The engine must be importable by its package name from a plain program.
  writeFileSync(
    join(app, 'probe.mjs'),
    "import { engineVersion } from '@sf-orglens/engine';\nconsole.log(engineVersion());\n",
  );
  const engineVersion = run(process.execPath, ['probe.mjs'], app).trim();
  if (engineVersion !== expectedVersion) fail(`engine import returned ${engineVersion}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}

/**
 * The checkout of a pull request as GitHub makes it: the fixture project at a first commit, a branch that changes one
 * method (and adds a class that does not parse, where `broken`), the commit that merges the branch, and a clone of it
 * `depth` commits deep into `project`.
 */
function checkOut(runner, project, depth, broken) {
  const origin = join(runner, 'origin');
  cpSync(join(root, 'fixtures/billing-sfdx'), origin, { recursive: true });
  commitAll(origin, runner);
  runGit(origin, runner, 'checkout', '--quiet', '-b', 'change');
  const classes = join(origin, 'force-app/main/default/classes');
  const pricing = join(classes, 'InvoicePricing.cls');
  const before = readFileSync(pricing, 'utf8');
  const after = before.replace("'Gold' ? 0.1 : 0;", "'Gold' ? 0.15 : 0;");
  if (after === before) throw new Error('The change of the smoke test does not apply to InvoicePricing.cls.');
  writeFileSync(pricing, after);
  if (broken) {
    writeFileSync(join(classes, 'Broken.cls'), 'public class Broken {\n    void run( {\n}\n');
    cpSync(join(classes, 'InvoicePricing.cls-meta.xml'), join(classes, 'Broken.cls-meta.xml'));
  }
  runGit(origin, runner, 'add', '--all');
  runGit(origin, runner, 'commit', '--quiet', '-m', 'The change');
  runGit(origin, runner, 'checkout', '--quiet', 'main');
  runGit(origin, runner, 'merge', '--quiet', '--no-ff', '-m', 'Merge the change', 'change');
  // Git keeps the depth only for a clone of a URL, not of a path.
  runGit(dirname(project), runner, 'clone', '--quiet', '--depth', String(depth), pathToFileURL(origin).href, project);
}

/**
 * Runs the jobs of the workflow of docs/ci.md as GitHub would for a pull request, with the installed binary of `bin`
 * in place of the version the workflow installs. Each job has a folder of its own, and an artifact is a folder the
 * jobs share. `gh` is a stand-in that keeps the words it is called with. What the workflow evaluates (`${{ }}`, `if:`)
 * is read from a short table, and a key, an input, an expression or an action it does not know fails the run, so that
 * the workflow cannot grow something this run does not hold.
 */
function runCiWorkflow(work, bin, scenario) {
  const { workflow } = ciWorkflow();
  const label = `workflow of docs/ci.md (${scenario.name})`;
  const runner = join(work, `workflow-${scenario.name}`);
  const temp = join(runner, 'temp');
  const tools = join(runner, 'tools');
  const artifacts = join(runner, 'artifacts');
  for (const dir of [temp, tools, artifacts]) mkdirSync(dir, { recursive: true });
  const summary = join(runner, 'summary.md');
  const posted = join(runner, 'gh-words.txt');
  writeFileSync(summary, '');
  writeFileSync(join(tools, 'gh'), '#!/bin/sh\nprintf \'%s\\n\' "$@" > "$SMOKE_GH_WORDS"\n', { mode: 0o755 });

  const contexts = {
    'github.repository': 'owner/project',
    'github.event.pull_request.head.repo.full_name': scenario.from === 'fork' ? 'stranger/project' : 'owner/project',
    'github.event.pull_request.number': '7',
    'github.token': 'not-a-token',
    'github.workflow': workflow.name,
  };
  const value = (name) => {
    if (!(name in contexts)) throw new Error(`The smoke test does not know the value ${name} of the workflow.`);
    return contexts[name];
  };
  /** Fails on a key the run does not know, and on an expression where the run does not evaluate one. */
  const known = (node, keys, where) => {
    const unknown = Object.keys(node ?? {}).filter((key) => !keys.includes(key));
    if (unknown.length > 0) throw new Error(`The smoke test does not know ${unknown.join(', ')} of ${where}.`);
  };
  const expressions = (node, path) => {
    if (typeof node === 'string') {
      if (!node.includes('${{')) return;
      if (!CI_EXPRESSIONS.test(path)) throw new Error(`The smoke test does not evaluate the expression at ${path}.`);
      for (const [, name] of node.matchAll(/\$\{\{([^}]*)\}\}/g)) value(name.trim());
    } else if (node !== null && typeof node === 'object') {
      for (const [key, item] of Object.entries(node)) expressions(item, path === '' ? key : `${path}.${key}`);
    }
  };
  known(workflow, CI_KEYS.workflow, 'the workflow');
  expressions(workflow, '');
  for (const [name, job] of Object.entries(workflow.jobs)) {
    known(job, CI_KEYS.job, `the job ${name}`);
    for (const step of job.steps) {
      const named = `the step "${step.name ?? step.uses ?? step.run}"`;
      known(step, step.uses === undefined ? CI_KEYS.script : CI_KEYS.action, named);
      if (step.uses === undefined) continue;
      const inputs = CI_KEYS.inputs[step.uses.slice(0, step.uses.indexOf('@'))];
      if (inputs === undefined) throw new Error(`The smoke test does not know the action ${step.uses}.`);
      known(step.with, inputs, named);
    }
  }
  const expression = (text) => {
    const compared = /^\s*([\w.]+)\s*(==|!=)\s*([\w.]+)\s*$/.exec(text);
    if (compared === null) throw new Error(`The smoke test cannot evaluate "${text}" of the workflow.`);
    const same = value(compared[1]) === value(compared[3]);
    return compared[2] === '==' ? same : !same;
  };

  /** What the step that failed wrote. */
  let failure = '';
  /** Runs the steps of a job in its folder, and says whether each ended well. */
  const runJob = (job, workspace) => {
    for (const step of job.steps) {
      const named = step.name ?? step.uses ?? 'a step';
      if (step.if !== undefined && !expression(step.if)) continue;
      const action = step.uses?.slice(0, step.uses.indexOf('@'));
      if (action === 'actions/checkout') {
        // GitHub fetches one commit where the workflow names no depth.
        const depth = scenario.depth ?? step.with?.['fetch-depth'] ?? 1;
        checkOut(runner, join(workspace, step.with?.path ?? '.'), depth, scenario.broken);
        continue;
      }
      // Node.js runs this script, and the installed binary stands for the version the workflow installs.
      if (action === 'actions/setup-node') continue;
      if (action === 'actions/upload-artifact') {
        const file = join(workspace, step.with?.path ?? '');
        if (!existsSync(file)) throw new Error(`The step "${named}" finds no file ${String(step.with?.path)}.`);
        mkdirSync(join(artifacts, step.with?.name), { recursive: true });
        cpSync(file, join(artifacts, step.with?.name, basename(file)));
        continue;
      }
      if (action === 'actions/download-artifact') {
        cpSync(join(artifacts, step.with?.name), join(workspace, step.with?.path ?? '.'), { recursive: true });
        continue;
      }
      if (step.uses !== undefined) throw new Error(`The smoke test does not know the action ${step.uses}.`);
      if (step.run === undefined) throw new Error(`The step "${named}" of the workflow runs nothing.`);
      if (/^npm install --global /.test(step.run.trim())) continue;
      const env = { ...process.env };
      for (const [name, text] of Object.entries(step.env ?? {})) {
        env[name] = text.replace(/\$\{\{([^}]*)\}\}/g, (_, name) => value(name.trim()));
      }
      Object.assign(env, {
        PATH: [tools, bin, process.env.PATH].join(':'),
        GITHUB_WORKSPACE: workspace,
        GITHUB_REPOSITORY: contexts['github.repository'],
        GITHUB_STEP_SUMMARY: summary,
        RUNNER_TEMP: temp,
        SMOKE_GH_WORDS: posted,
      });
      const script = join(runner, 'step.sh');
      writeFileSync(script, step.run);
      // As GitHub runs a step without `shell:` on Linux and macOS. A step that fails ends its job.
      const result = spawnSync('bash', ['-e', script], {
        cwd: workspace,
        env,
        encoding: 'utf8',
      });
      if (result.status !== 0) {
        failure = `${result.stdout}${result.stderr}`;
        if (scenario.ends !== 'failed') console.error(failure);
        return false;
      }
    }
    return true;
  };

  // The jobs in their order. A job runs where the job it needs ended well and its condition holds.
  const ended = {};
  for (const [name, job] of Object.entries(workflow.jobs)) {
    if ((job.needs !== undefined && ended[job.needs] !== 'success') || (job.if !== undefined && !expression(job.if))) {
      ended[name] = 'skipped';
      continue;
    }
    const workspace = join(runner, name);
    mkdirSync(workspace, { recursive: true });
    ended[name] = runJob(job, workspace) ? 'success' : 'failure';
  }

  const answer = join(runner, 'impact', 'impact.md');
  const markdown = existsSync(answer) ? readFileSync(answer, 'utf8') : '';
  const words = existsSync(posted) ? readFileSync(posted, 'utf8').trim().split('\n') : [];
  const shown = readFileSync(summary, 'utf8');
  const method = '`ApexClass:invoicepricing#method:discount(account)`';
  const named =
    markdown.startsWith('## What refers to the changes\n') && markdown.includes(`| changed | ↳ ${method} |`);
  const jobs = JSON.stringify(ended);
  if (scenario.ends === 'failed') {
    const missing = failure.includes('The repository has no branch, tag or commit "HEAD^1".');
    if (jobs !== '{"impact":"failure","comment":"skipped"}' || !missing || words.length > 0 || shown !== '') {
      fail(
        `${label}: the jobs ended ${jobs}, the first parent was missing: ${String(missing)}, gh was called with ${JSON.stringify(words)}, the summary holds ${shown.length}`,
      );
      return;
    }
    console.log(`${label}: the first parent is missing, the job failed, and nothing was posted`);
    return;
  }
  if (!named) {
    fail(`${label}: the Markdown does not name the changed method: ${markdown.slice(0, 600)}`);
    return;
  }
  if (scenario.ends === 'posted') {
    const expected = ['pr', 'comment', '7', '--repo', 'owner/project', '--body-file', 'impact.md'];
    const body = join(runner, 'comment', 'impact.md');
    const same = existsSync(body) && readFileSync(body, 'utf8') === markdown;
    if (
      jobs !== '{"impact":"success","comment":"success"}' ||
      JSON.stringify(words) !== JSON.stringify(expected) ||
      !same ||
      shown !== ''
    ) {
      fail(
        `${label}: the jobs ended ${jobs}, gh was called with ${JSON.stringify(words)}, the file it posts is the answer: ${String(same)}, the summary holds ${shown.length}`,
      );
      return;
    }
    console.log(`${label}: the second job posted the answer with gh pr comment`);
    return;
  }
  // From a fork, with a class that does not parse: OrgLens ends with 5, the job goes on, and the summary gets the answer.
  if (
    jobs !== '{"impact":"success","comment":"skipped"}' ||
    words.length > 0 ||
    shown !== markdown ||
    !markdown.includes('the comparison may miss a change')
  ) {
    fail(
      `${label}: the jobs ended ${jobs}, gh was called with ${JSON.stringify(words)}, or the summary is not the answer that may miss a change`,
    );
    return;
  }
  console.log(`${label}: OrgLens ended with 5, and the summary of the job got the answer`);
}

if (process.exitCode === 1) {
  console.error('\nPack smoke test failed.');
} else {
  console.log('\nPack smoke test passed.');
}
