/*
 * Downloads the public codebases listed in fixtures/corpora.toml, or in another file of pins, into .corpora, each at
 * its pinned commit.
 *
 *   node scripts/fetch-corpora.mjs            fetch every corpus
 *   node scripts/fetch-corpora.mjs npsp       fetch the named ones
 *   node scripts/fetch-corpora.mjs --list     print the manifest and fetch nothing
 *   node scripts/fetch-corpora.mjs --from trial/process/measured/projects.toml
 *                                             read another file of pins, of the same form. The path is read from the
 *                                             root of the repository, not from the folder the script is run in
 *
 * A corpus that is already at its commit, with no file changed and the history its `depth` asks for, is left alone,
 * so the script can run again at any time. Any other content of its folder is deleted and fetched again. Only the one
 * commit is downloaded, without history, unless the manifest gives the corpus a `depth`: then that many commits are,
 * the pinned one and those before it. Git must be installed. The script needs the network; no test does.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'smol-toml';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, '.corpora');

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Reads the manifest and refuses anything that could fetch something other than one pinned public commit. */
function readManifest(text) {
  const corpora = parse(text).corpus;
  if (!Array.isArray(corpora) || corpora.length === 0) throw new Error('it lists no corpus.');
  const names = new Set();
  for (const corpus of corpora) {
    const { name, url, commit, licence, paths, use, depth = 1 } = corpus;
    const where = `corpus "${String(name)}"`;
    if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error(`${where}: bad name.`);
    if (names.has(name)) throw new Error(`${where}: listed twice.`);
    names.add(name);
    if (typeof url !== 'string' || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(url)) {
      throw new Error(`${where}: the url must be an https address of a GitHub repository, ending in .git.`);
    }
    if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit)) {
      throw new Error(`${where}: the commit must be a full commit id of 40 hexadecimal characters.`);
    }
    if (typeof licence !== 'string' || licence === '') throw new Error(`${where}: the licence is missing.`);
    if (typeof use !== 'string' || use === '') throw new Error(`${where}: the use is missing.`);
    if (!Array.isArray(paths) || paths.length === 0 || paths.some((path) => typeof path !== 'string')) {
      throw new Error(`${where}: paths must list at least one folder.`);
    }
    if (paths.some((path) => path.startsWith('/') || path.includes('\\') || path.split('/').includes('..'))) {
      throw new Error(`${where}: a path must stay inside the repository.`);
    }
    if (!Number.isInteger(depth) || depth < 1 || depth > 1000) {
      throw new Error(`${where}: the depth must be a whole number of commits from 1 to 1000.`);
    }
    const unknown = Object.keys(corpus).filter(
      (key) => !['name', 'url', 'commit', 'licence', 'paths', 'use', 'depth'].includes(key),
    );
    if (unknown.length > 0) throw new Error(`${where}: unknown key ${unknown.join(', ')}.`);
  }
  return corpora;
}

/**
 * The environment without the variables that point Git at another repository, as a hook or a tool may set them.
 * Other settings of Git, such as certificates and proxies, stay.
 */
const REPOSITORY_VARIABLES = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
];
const gitEnvironment = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !REPOSITORY_VARIABLES.includes(name)),
);

function git(cwd, args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: gitEnvironment });
  if (result.error !== undefined) fail(`Git could not be started: ${result.error.message}`);
  return { ok: result.status === 0, out: result.stdout.trim(), err: result.stderr.trim() };
}

/**
 * Whether a folder holds the history the manifest asks for: the commit `depth - 1` steps before the pinned one along
 * the first parents. A fetch of that depth holds it, also where the history merges.
 */
const holdsHistory = (dir, depth) =>
  depth === 1 || git(dir, ['rev-parse', '--verify', '--quiet', `HEAD~${String(depth - 1)}^{commit}`]).ok;

function fetchCorpus(corpus) {
  const dir = join(target, corpus.name);
  const depth = corpus.depth ?? 1;
  if (existsSync(join(dir, '.git')) && git(dir, ['rev-parse', 'HEAD']).out === corpus.commit) {
    const changed = git(dir, ['status', '--porcelain']);
    if (changed.ok && changed.out === '' && holdsHistory(dir, depth)) {
      console.log(`${corpus.name}: already at ${corpus.commit.slice(0, 12)}`);
      return;
    }
    console.log(
      changed.ok && changed.out === ''
        ? `${corpus.name}: fewer commits than its depth, fetching it again`
        : `${corpus.name}: files differ from the commit, fetching it again`,
    );
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  mkdirSync(dir, { recursive: true });
  const steps = [
    ['init', '--quiet'],
    ['remote', 'add', 'origin', corpus.url],
    // The files are the same on every system: line endings as the repository has them, and a symbolic link as a
    // small file that holds its target, so that nothing in the folder points out of it.
    ['config', 'core.autocrlf', 'false'],
    ['config', 'core.eol', 'lf'],
    ['config', 'core.symlinks', 'false'],
    ['fetch', '--quiet', '--depth', String(depth), 'origin', corpus.commit],
    ['checkout', '--quiet', '--detach', 'FETCH_HEAD'],
  ];
  for (const step of steps) {
    const result = git(dir, step);
    if (!result.ok) fail(`${corpus.name}: git ${step[0]} failed.\n${result.err}`);
  }
  const head = git(dir, ['rev-parse', 'HEAD']).out;
  if (head !== corpus.commit) fail(`${corpus.name}: fetched ${head}, expected ${corpus.commit}.`);
  if (!holdsHistory(dir, depth)) fail(`${corpus.name}: the fetch holds fewer than ${String(depth)} commits.`);
  const missing = corpus.paths.filter((path) => !existsSync(join(dir, path)));
  if (missing.length > 0) fail(`${corpus.name}: the commit has no folder ${missing.join(', ')}.`);
  const history = depth === 1 ? '' : ` with ${String(depth - 1)} commits before it`;
  console.log(`${corpus.name}: fetched ${corpus.commit.slice(0, 12)}${history} (${corpus.licence})`);
}

const args = process.argv.slice(2);
let manifest = 'fixtures/corpora.toml';
const from = args.indexOf('--from');
if (from !== -1) {
  const [, file] = args.splice(from, 2);
  if (file === undefined || file.startsWith('--')) fail('--from needs the path of a file of pins.');
  manifest = file;
}
let corpora;
try {
  corpora = readManifest(readFileSync(resolve(root, manifest), 'utf8'));
} catch (error) {
  fail(`${manifest}: ${error.message}`);
}
if (args.includes('--list')) {
  for (const corpus of corpora) {
    const depth = corpus.depth === undefined ? '' : `  depth ${String(corpus.depth)}`;
    console.log(`${corpus.name}  ${corpus.commit}  ${corpus.licence}  ${corpus.url}${depth}`);
  }
} else {
  const unknown = args.filter((name) => !corpora.some((corpus) => corpus.name === name));
  if (unknown.length > 0) fail(`No corpus named ${unknown.join(', ')}. Run with --list to see the names.`);
  for (const corpus of corpora) {
    if (args.length === 0 || args.includes(corpus.name)) fetchCorpus(corpus);
  }
}
