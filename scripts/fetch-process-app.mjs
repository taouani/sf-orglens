/*
 * Fetches the reference app of the trial of process discovery as data, for the step "process app" of the workflow
 * `live-org.yml` (decision records 0245 and 0246).
 *
 *   node scripts/fetch-process-app.mjs <folder> [<repository>]
 *
 * The app waited on a branch of its own during the trial. The branch is kept, and the workflow runs from `main`. This
 * script writes the folder `trial/process/measured/` of that branch into <folder>, which must not exist yet, and prints
 * the full commit it took it from. <repository> stands in for the repository on GitHub in a test.
 *
 * No code of the branch runs. Nothing of it is checked out: each file is read from the commit and written as its bytes
 * are, without the attributes and the filters of Git, and never as a program. A link, or anything else that is no plain
 * file, is refused, as it could lead out of the folder, and so is a path that does. The step that runs this script gets
 * no secret, and the script asks for none. It prints sentences of its own: what Git says is left out, but for the code
 * it ended with. Git must be installed.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';

const REPOSITORY = 'https://github.com/taouani/sf-orglens.git';
const BRANCH = 'claude/process-trial-sealed';
const MEASURED = 'trial/process/measured';
/** The folder of the app in it, which the tool after this script reads. */
const APP = 'reference-sfdx';
/** The most bytes a file, or the list of the files, may have. */
const MOST_BYTES = 64 * 1024 * 1024;

class Refused extends Error {}

/** Git without the variables that point it at another repository, and without a question for a password. */
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_'))),
  GIT_TERMINAL_PROMPT: '0',
};

/** Runs Git in a folder and gives the bytes it printed and the code it ended with. */
function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, env, maxBuffer: MOST_BYTES });
  if (result.error !== undefined && result.status === null) {
    throw new Refused(`Git could not be run (${String(result.error.code)}).`);
  }
  return { code: result.status, out: result.stdout };
}

/** What Git printed, where it ended well. `what` says what failed otherwise. */
function gitOrRefuse(what, cwd, ...args) {
  const { code, out } = git(cwd, ...args);
  if (code !== 0) throw new Refused(`${what}. Git ended with the code ${String(code)}.`);
  return out;
}

/** The files of the folder in a commit: the path within it and the id of the content. */
function filesOf(repo, commit) {
  const listed = gitOrRefuse(
    'The files of the commit could not be listed',
    repo,
    ...['ls-tree', '-r', '-z', '--full-tree', commit, '--', `${MEASURED}/`],
  );
  return listed
    .toString('utf8')
    .split('\0')
    .filter((entry) => entry !== '')
    .map((entry) => {
      const [, mode, id, path] = /^(\d+) \w+ ([0-9a-f]+)\t(.+)$/s.exec(entry) ?? [];
      if (path === undefined || !path.startsWith(`${MEASURED}/`)) {
        throw new Refused('Git listed a file in a form that is not known.');
      }
      if (mode !== '100644' && mode !== '100755') {
        throw new Refused(`The folder ${MEASURED} of the branch holds a link or another thing that is no plain file.`);
      }
      return { path: path.slice(MEASURED.length + 1), id };
    });
}

function fetchApp(target, repository) {
  if (existsSync(target)) throw new Refused('The folder to write to exists already.');
  const repo = mkdtempSync(join(tmpdir(), 'orglens-process-app-'));
  try {
    gitOrRefuse('A repository to fetch into could not be made', repo, 'init', '--quiet', '--bare');
    const ref = `refs/heads/${BRANCH}`;
    const found = git(repo, 'ls-remote', '--exit-code', repository, ref);
    // Git ends with 2 where the repository answered and has no such branch.
    if (found.code === 2) throw new Refused(`The repository has no branch ${BRANCH}, which holds the app.`);
    if (found.code !== 0) {
      throw new Refused(`The repository did not say its branches. Git ended with the code ${String(found.code)}.`);
    }
    const commit = /^[0-9a-f]{40}(?=\s)/.exec(found.out.toString('utf8'))?.[0];
    if (commit === undefined) throw new Refused(`The repository named no commit of the branch ${BRANCH}.`);
    // By its id, so that the commit that is printed is the one that is taken, also where the branch moves meanwhile.
    gitOrRefuse(
      `The commit ${commit} of the branch ${BRANCH} could not be fetched`,
      repo,
      ...['fetch', '--quiet', '--no-tags', '--depth', '1', repository, commit],
    );
    const files = filesOf(repo, commit);
    if (files.length === 0) {
      throw new Refused(`The branch ${BRANCH} has no folder ${MEASURED} at the commit ${commit}.`);
    }
    if (!files.some(({ path }) => path.startsWith(`${APP}/`))) {
      throw new Refused(`The folder ${MEASURED} of the branch ${BRANCH} has no folder ${APP} at the commit ${commit}.`);
    }
    let bytes = 0;
    for (const { path, id } of files) {
      const file = resolve(target, path);
      if (path.includes('\\') || !file.startsWith(resolve(target) + sep)) {
        throw new Refused(`A path of the folder ${MEASURED} of the branch leads out of it.`);
      }
      const content = gitOrRefuse('A file of the commit could not be read', repo, 'cat-file', 'blob', id);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content, { flag: 'wx', mode: 0o644 });
      bytes += content.length;
    }
    return { commit, files: files.length, bytes };
  } catch (error) {
    // Nothing is left that a later step could take for the app.
    rmSync(target, { recursive: true, force: true });
    throw error;
  } finally {
    rmSync(repo, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

const [target, repository = REPOSITORY, ...more] = process.argv.slice(2);
try {
  if (target === undefined || target === '' || more.length > 0) {
    throw new Refused('The script takes the folder to write to, and nothing else.');
  }
  const { commit, files, bytes } = fetchApp(resolve(target), repository);
  console.log(`The reference app is taken from the commit ${commit} of the branch ${BRANCH}.`);
  console.log(`The folder ${MEASURED} is written as data: ${String(files)} files, ${String(bytes)} bytes.`);
} catch (error) {
  // Of an error that is not of this script, such as one of the disk, only its code.
  const said = error instanceof Refused ? error.message : `An error stopped the script (${String(error?.code)}).`;
  console.log(`::error::The reference app was not fetched. ${said}`);
  process.exitCode = 1;
}
