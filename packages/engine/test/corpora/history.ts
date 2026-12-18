/**
 * The change sets of public codebases (work package 9 of the Phase 4 plan): for each of the commits before the one
 * `fixtures/corpora.toml` pins, and that one, what refers to its changes, as `orglens impact --base <parent> --head
 * <commit>` asks it (`impactOfChanges` of the workspace), held against the files Git names as added, deleted or
 * modified between the two commits in the package folders of the codebase.
 *
 *   pnpm run corpora:history [name ...] [--commits n] [--out file.json]
 *
 *   name       the codebases, default every one the manifest gives a `depth` of more than one
 *   --commits  how many commits of each, the pinned one and those before it along the first parents, default the
 *              depth of the codebase less one
 *   --out      also writes the JSON it prints into that file
 *
 * Every file Git names is put in one of seven groups. `listed`: a component of the comparison of the two snapshots that
 * is changed lists it, or one that is added or removed is resolved from it on the side that defines it. `explained`: a
 * component that is the same lists it with differences that the table of defaults explains. `sameMeaning`: both
 * snapshots hold it, no component lists it, and the component it is a file of was compared on both sides, because the
 * two mean the same, such as a file whose spaces changed. `ignored`: neither snapshot holds it, and the `.forceignore`
 * of the codebase leaves it out at the commit that has it, as a Git source applies it. `moved`: one snapshot holds it,
 * the component it is a file of is defined and compared on both sides, and no component lists it, because the
 * component means the same in another folder. `notReadDefinition`: a snapshot that holds it holds it as a file of a
 * definition of a component that another definition comes before, which is not read (decision record 0214). Any other
 * is `unlisted`, which is a change the comparison misses: also a file that neither snapshot holds because the
 * Salesforce library makes no component of it. A file that a component lists and Git does not name is `extra`, which is
 * a change the comparison makes up. `listed` and `sameMeaning` are counted, and the others named by their paths.
 *
 * The commits are those of the folder of the codebase, which must be at the commit the manifest pins.
 *
 * The codebases are not part of this repository (`pnpm run corpora:fetch`, with the `depth` of the manifest). Every
 * codebase gets a workspace of its own in a temporary folder, which is removed at the end. What the script prints holds
 * paths and keys of the codebases and no text of them.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { parse } from 'smol-toml';
import { initWorkspace, openWorkspace } from '../../src/api/workspace.ts';
import { nodeSqliteDriver } from '../../src/store/node-sqlite.ts';
import { openStore } from '../../src/store/open.ts';
import { readSnapshot, snapshotTree } from '../../src/store/snapshots.ts';
import { ignoreFileCandidates, ignoreRules } from '../../src/sources/forceignore.ts';
import { resolveComponents, type Resolution } from '../../src/sources/resolve.ts';

const root = join(import.meta.dirname, '../../../..');
interface Corpus {
  readonly name: string;
  readonly commit: string;
  readonly paths: readonly string[];
  readonly depth?: number;
}
const manifest: readonly Corpus[] = (
  parse(readFileSync(join(root, 'fixtures/corpora.toml'), 'utf8')) as unknown as {
    corpus: Corpus[];
  }
).corpus;

/** Git in the folder of a codebase, without the variables that point Git at another repository. */
function git(cwd: string, args: readonly string[]): string {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env, maxBuffer: 1 << 28 });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout;
}

/** The bytes of a file at a commit, or null where the commit has no such file. */
function blobAt(cwd: string, commit: string, path: string): Uint8Array | null {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const result = spawnSync('git', ['cat-file', 'blob', `${commit}:${path}`], { cwd, env, maxBuffer: 1 << 28 });
  return result.status === 0 ? result.stdout : null;
}

/**
 * Whether the `.forceignore` of the codebase leaves a file out at a commit, as a Git source applies it
 * (`sources/local.ts`): each package folder follows the nearest `.forceignore`, in it or in a folder above it.
 */
function ignoredAt(cwd: string, commit: string, dirs: readonly string[]): (path: string) => boolean {
  const excludes = dirs.map((dir) => {
    for (const candidate of ignoreFileCandidates(dir)) {
      const content = blobAt(cwd, commit, candidate);
      if (content !== null) return { dir, rule: ignoreRules(candidate, content) };
    }
    return { dir, rule: (): boolean => false };
  });
  return (path) => excludes.some(({ dir, rule }) => path.startsWith(`${dir}/`) && rule(path));
}

/** What one commit changes, by Git and by the comparison, and how the two agree. */
interface CommitResult {
  readonly commit: string;
  readonly parent: string;
  /** The files Git names in the package folders, by how they changed: `A`, `D` or `M`. */
  readonly git: Record<string, number>;
  readonly listed: number;
  readonly explained: readonly string[];
  readonly sameMeaning: number;
  readonly ignored: readonly string[];
  readonly moved: readonly string[];
  readonly notReadDefinition: readonly string[];
  readonly unlisted: readonly string[];
  readonly extra: readonly string[];
  /**
   * The components the comparison counts as changed and lists no file of: the analyses differ in their parts, or a file
   * of parts, such as one of labels or of workflow rules, differs only in the entries of its parts.
   */
  readonly changedWithoutFiles: number;
  /** The changes of `impactOfChanges`, as its counts give them. */
  readonly changes: { added: number; removed: number; changed: number; parts: number; asked: number; results: number };
  readonly verdicts: Readonly<Record<string, number>>;
  readonly notRead: number;
  readonly notCompared: number;
  readonly comparisonComplete: boolean;
  readonly complete: boolean;
  readonly mayMiss: boolean;
  /** The time of `impactOfChanges`: the two snapshots, their analyses, the comparison and the answers. */
  readonly seconds: number;
}

const byText = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);

async function history(corpus: Corpus, commits: number): Promise<CommitResult[]> {
  const repository = join(root, '.corpora', corpus.name);
  const head = git(repository, ['rev-parse', 'HEAD']).trim();
  if (head !== corpus.commit) {
    throw new Error(`${corpus.name}: the folder is at ${head}, not at ${corpus.commit}. Run "pnpm run corpora:fetch".`);
  }
  const chain = git(repository, ['rev-list', '--first-parent', `--max-count=${String(commits)}`, 'HEAD'])
    .trim()
    .split('\n')
    .reverse();
  if (chain.length < commits) throw new Error(`${corpus.name}: the history holds ${String(chain.length)} commits.`);
  const parentOf = (commit: string): string => git(repository, ['rev-parse', `${commit}^1`]).trim();
  for (const commit of chain) parentOf(commit);

  const dir = mkdtempSync(join(tmpdir(), 'orglens-history-'));
  try {
    await initWorkspace({ dir });
    const repo = relative(dir, repository).split(sep).join('/');
    appendFileSync(
      join(dir, 'orglens.toml'),
      `\n[sources.${corpus.name}]\nkind = "git"\nrepo = ${JSON.stringify(repo)}\npaths = ${JSON.stringify(corpus.paths)}\n`,
    );
    const workspace = await openWorkspace({ root: dir });
    const results: CommitResult[] = [];
    for (const commit of chain) {
      const parent = parentOf(commit);
      const started = performance.now();
      const report = await workspace.impactOfChanges(corpus.name, { base: parent, head: commit });
      const seconds = +((performance.now() - started) / 1000).toFixed(1);
      const comparison = await workspace.compare(
        { source: corpus.name, snapshot: report.base.id },
        { source: corpus.name, snapshot: report.head.id },
      );
      // The files each snapshot holds, and the components a source resolves them into, as the comparison does: the
      // comparison lists no file of a component that one side does not define.
      const store = openStore({ path: join(dir, '.orglens', 'orglens.db'), driver: nodeSqliteDriver, readOnly: true });
      const held = { first: new Set<string>(), second: new Set<string>() };
      const resolved: { first?: Resolution; second?: Resolution } = {};
      try {
        for (const [side, id] of [
          ['first', report.base.id],
          ['second', report.head.id],
        ] as const) {
          const tree = snapshotTree(store, id);
          for (const file of tree.files) held[side].add(file);
          resolved[side] = await resolveComponents(tree, [''], readSnapshot(store, corpus.name, id)?.layout ?? null);
        }
      } finally {
        store.close();
      }
      const filesOf = (side: 'first' | 'second'): Map<string, string[]> =>
        new Map(
          (resolved[side]?.components ?? []).map((component) => [
            `${component.type}\n${component.fullName}`,
            [...component.files, ...(component.within === undefined ? [] : [component.within.file])],
          ]),
        );
      const definedBy = { first: filesOf('first'), second: filesOf('second') };

      const listed = new Set<string>();
      const explained = new Set<string>();
      let changedWithoutFiles = 0;
      for (const component of comparison.components) {
        const into = component.change === 'same' ? explained : listed;
        for (const file of component.files) {
          if (file.first !== null) into.add(file.first);
          if (file.second !== null) into.add(file.second);
        }
        if (component.change === 'added' || component.change === 'removed') {
          const side = component.change === 'added' ? 'second' : 'first';
          for (const file of definedBy[side].get(`${component.type}\n${component.fullName}`) ?? []) listed.add(file);
        }
        if (component.change === 'changed' && component.files.length === 0) changedWithoutFiles += 1;
      }

      // With -z Git writes each status and path as they are, ended by a zero byte, and quotes no path.
      const fields = git(repository, [
        'diff',
        '--name-status',
        '-z',
        '--no-renames',
        parent,
        commit,
        '--',
        ...corpus.paths,
      ])
        .split('\0')
        .filter((field) => field !== '');
      const named: { status: string; path: string }[] = [];
      for (let at = 0; at + 1 < fields.length; at += 2) {
        named.push({ status: (fields[at] ?? '').charAt(0), path: fields[at + 1] ?? '' });
      }
      const ignoredBy = {
        first: ignoredAt(repository, parent, corpus.paths),
        second: ignoredAt(repository, commit, corpus.paths),
      };
      const notCompared = new Set(comparison.notCompared.map((one) => `${one.side}\n${one.type}\n${one.fullName}`));
      const compared = (side: 'first' | 'second', owner: string | undefined): boolean =>
        owner !== undefined && !notCompared.has(`${side}\n${owner}`);
      const counts: Record<string, number> = {};
      let inListed = 0;
      const inExplained: string[] = [];
      let sameMeaning = 0;
      const ignored: string[] = [];
      const moved: string[] = [];
      const notReadDefinition: string[] = [];
      const unlisted: string[] = [];
      const unread = new Set([...(resolved.first?.notRead ?? []), ...(resolved.second?.notRead ?? [])]);
      // The component each file is of, on the side that holds it.
      const ownerOf = (side: 'first' | 'second'): Map<string, string> => {
        const owners = new Map<string, string>();
        for (const [id, files] of definedBy[side]) for (const file of files) owners.set(file, id);
        return owners;
      };
      const owners = { first: ownerOf('first'), second: ownerOf('second') };
      for (const { status, path } of named) {
        counts[status] = (counts[status] ?? 0) + 1;
        if (listed.has(path)) inListed += 1;
        else if (explained.has(path)) inExplained.push(path);
        else if (unread.has(path)) notReadDefinition.push(path);
        else if (!held.first.has(path) && !held.second.has(path)) {
          // A file Git adds is only at the second commit, one it deletes only at the first.
          const ignoredThere =
            status === 'A'
              ? ignoredBy.second(path)
              : status === 'D'
                ? ignoredBy.first(path)
                : ignoredBy.first(path) && ignoredBy.second(path);
          if (ignoredThere) ignored.push(path);
          else unlisted.push(path);
        } else if (held.first.has(path) && held.second.has(path)) {
          if (compared('first', owners.first.get(path)) && compared('second', owners.second.get(path)))
            sameMeaning += 1;
          else unlisted.push(path);
        } else {
          const side = held.first.has(path) ? 'first' : 'second';
          const other = side === 'first' ? 'second' : 'first';
          const owner = owners[side].get(path);
          if (owner !== undefined && definedBy[other].has(owner) && compared(side, owner) && compared(other, owner)) {
            moved.push(path);
          } else unlisted.push(path);
        }
      }
      const byGit = new Set(named.map(({ path }) => path));
      const extra = [...listed, ...explained].filter((path) => !byGit.has(path)).sort(byText);

      results.push({
        commit,
        parent,
        git: Object.fromEntries(Object.entries(counts).sort()),
        listed: inListed,
        explained: inExplained.sort(byText),
        sameMeaning,
        ignored: ignored.sort(byText),
        moved: moved.sort(byText),
        notReadDefinition: notReadDefinition.sort(byText),
        unlisted: unlisted.sort(byText),
        extra,
        changedWithoutFiles,
        changes: {
          added: report.counts.added,
          removed: report.counts.removed,
          changed: report.counts.changed,
          parts: report.counts.parts,
          asked: report.counts.asked,
          results: report.counts.results,
        },
        verdicts: Object.fromEntries(Object.entries(report.counts.verdicts).filter(([, count]) => count > 0)),
        notRead: report.notRead.length,
        notCompared: report.notCompared.length,
        comparisonComplete: report.comparisonComplete,
        complete: report.complete,
        mayMiss: report.mayMiss,
        seconds,
      });
      const last = results.at(-1);
      if (last !== undefined)
        console.error(
          `${corpus.name} ${commit.slice(0, 12)}: ${JSON.stringify({ ...last, commit: undefined, parent: undefined })}`,
        );
    }
    return results;
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const option = (name: string): string | undefined => {
    const at = args.indexOf(name);
    if (at === -1) return undefined;
    const [, value] = args.splice(at, 2);
    if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value.`);
    return value;
  };
  const commitsAsked = option('--commits');
  const outFile = option('--out');
  for (const name of args) {
    if (!manifest.some((one) => one.name === name))
      throw new Error(`fixtures/corpora.toml lists no codebase "${name}".`);
  }
  const chosen = manifest.filter((one) => (args.length === 0 ? (one.depth ?? 1) > 1 : args.includes(one.name)));
  const all: Record<string, CommitResult[]> = {};
  for (const corpus of chosen) {
    if (!existsSync(join(root, '.corpora', corpus.name))) {
      console.error(`${corpus.name}: not downloaded. Run "pnpm run corpora:fetch".`);
      process.exitCode = 1;
      continue;
    }
    const commits = commitsAsked === undefined ? (corpus.depth ?? 1) - 1 : Number(commitsAsked);
    if (!(Number.isInteger(commits) && commits >= 1)) throw new Error(`${corpus.name}: give --commits or a depth.`);
    all[corpus.name] = await history(corpus, commits);
  }
  const text = JSON.stringify(all, null, 2);
  if (outFile !== undefined) writeFileSync(outFile, `${text}\n`);
  console.log(text);
}
