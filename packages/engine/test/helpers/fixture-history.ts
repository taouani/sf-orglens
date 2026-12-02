/**
 * The history of commits over the fixture project (`fixtures/history/history.yaml`, `fixtures/README.md`).
 *
 * `base` is the project as it is. Every other commit names its parent, and writes, edits and deletes files of it. A
 * test gets the files of each commit (`historyTrees`), or a Git repository with a branch for each commit
 * (`writeHistory`). Answer key v4 says under `changes` what each commit changes.
 *
 * The file is written by hand, so it is read strictly: an unknown field, an edit whose text does not stand exactly
 * once in its file, or a delete of a path the parent does not hold is an error.
 */
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { parse } from 'yaml';
import { FIXTURES_DIR } from './answer-key.ts';
import { createRepo, type TestRepo } from './git-repo.ts';

/** The files of a commit: path from the folder of the project, with forward slashes, to the bytes. */
export type HistoryTree = ReadonlyMap<string, Buffer>;

interface HistoryEdit {
  readonly file: string;
  readonly old: string;
  readonly new: string;
}

export interface HistoryCommit {
  readonly name: string;
  readonly parent: string;
  readonly message: string;
  /** Whether the files of `fixtures/history/<name>/` are written. */
  readonly files: boolean;
  readonly edit: readonly HistoryEdit[];
  readonly delete: readonly string[];
}

/** The folder of the project the history starts from, and the folder of the history. */
const HISTORY_PROJECT_DIR = join(FIXTURES_DIR, 'billing-sfdx');
export const HISTORY_DIR = join(FIXTURES_DIR, 'history');

type Dict = Readonly<Record<string, unknown>>;
const isDict = (value: unknown): value is Dict => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every file below a folder, by its path from the folder. */
function readTree(dir: string): Map<string, Buffer> {
  const tree = new Map<string, Buffer>();
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = join(entry.parentPath, entry.name);
    tree.set(relative(dir, full).split(sep).join('/'), readFileSync(full));
  }
  return new Map([...tree].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** Reads the text of a history. Throws one error that lists every problem. */
export function parseHistory(source: string): readonly HistoryCommit[] {
  const problems: string[] = [];
  const root: unknown = parse(source);
  const text = (where: string, value: unknown, empty = false): string => {
    if (typeof value === 'string' && (empty || value !== '')) return value;
    problems.push(`${where}: a text is expected.`);
    return '';
  };
  const only = (where: string, value: Dict, allowed: readonly string[]): void => {
    for (const field of Object.keys(value))
      if (!allowed.includes(field)) problems.push(`${where}: unknown field "${field}".`);
  };
  const list = (where: string, value: unknown): readonly unknown[] => {
    if (value === undefined) return [];
    if (Array.isArray(value)) return value as readonly unknown[];
    problems.push(`${where}: a list is expected.`);
    return [];
  };
  if (!isDict(root)) throw new Error('The history is not a mapping.');
  only('history', root, ['commits']);
  const names = new Set(['base']);
  const commits = list('commits', root['commits']).map((value, index): HistoryCommit => {
    const where = `commits[${String(index)}]`;
    const entry = isDict(value) ? value : {};
    only(where, entry, ['name', 'parent', 'message', 'files', 'edit', 'delete']);
    const name = text(`${where}.name`, entry['name']);
    const parent = text(`${where}.parent`, entry['parent']);
    if (names.has(name)) problems.push(`${where}: the name ${name} is taken.`);
    // The name of a commit is the name of its branch, and of the folder of its files.
    if (name !== '' && (!/^[a-z][a-z0-9-]*$/.test(name) || name === 'main'))
      problems.push(`${where}: the name ${name} is no name of a branch: small letters, digits and hyphens, not main.`);
    if (!names.has(parent)) problems.push(`${where}: the parent ${parent} is no earlier commit.`);
    names.add(name);
    const files = entry['files'] === true;
    if (entry['files'] !== undefined && entry['files'] !== true) problems.push(`${where}.files: only true is allowed.`);
    const edit = list(`${where}.edit`, entry['edit']).map((one, at): HistoryEdit => {
      const place = `${where}.edit[${String(at)}]`;
      const fields = isDict(one) ? one : {};
      only(place, fields, ['file', 'old', 'new']);
      const found = {
        file: text(`${place}.file`, fields['file']),
        old: text(`${place}.old`, fields['old']),
        new: text(`${place}.new`, fields['new'], true),
      };
      if (found.old === found.new) problems.push(`${place}: the edit changes nothing.`);
      return found;
    });
    const deleted = list(`${where}.delete`, entry['delete']).map((one, at) =>
      text(`${where}.delete[${String(at)}]`, one),
    );
    if (!files && edit.length === 0 && deleted.length === 0) problems.push(`${where}: the commit changes nothing.`);
    return { name, parent, message: text(`${where}.message`, entry['message']), files, edit, delete: deleted };
  });
  if (problems.length > 0)
    throw new Error(`The history has ${String(problems.length)} problem(s):\n${problems.join('\n')}`);
  return commits;
}

/** Reads `history.yaml`. */
export function readHistory(): readonly HistoryCommit[] {
  return parseHistory(readFileSync(join(HISTORY_DIR, 'history.yaml'), 'utf8'));
}

let trees: ReadonlyMap<string, HistoryTree> | undefined;

/**
 * The files of each of these commits, `base` first, by the name of the commit. Throws where a delete or an edit does
 * not fit the files of its parent.
 */
export function treesOf(commits: readonly HistoryCommit[]): ReadonlyMap<string, HistoryTree> {
  const problems: string[] = [];
  const made = new Map<string, HistoryTree>([['base', readTree(HISTORY_PROJECT_DIR)]]);
  for (const commit of commits) {
    const tree = new Map(made.get(commit.parent));
    for (const path of commit.delete) {
      const gone = [...tree.keys()].filter((file) => file === path || file.startsWith(`${path}/`));
      if (gone.length === 0) problems.push(`${commit.name}: ${path} is not in ${commit.parent}.`);
      for (const file of gone) tree.delete(file);
    }
    if (commit.files && !existsSync(join(HISTORY_DIR, commit.name)))
      problems.push(`${commit.name}: the folder of its files is not there.`);
    else if (commit.files) for (const [path, bytes] of readTree(join(HISTORY_DIR, commit.name))) tree.set(path, bytes);
    for (const { file, old, new: replacement } of commit.edit) {
      const before = tree.get(file)?.toString('utf8');
      // Every place the text starts counts, also where two overlap.
      let times = 0;
      for (let at = before?.indexOf(old) ?? -1; at !== -1; at = before?.indexOf(old, at + 1) ?? -1) times += 1;
      if (before === undefined || times !== 1) {
        problems.push(`${commit.name}: the edit of ${file} finds its text ${String(times)} times.`);
        continue;
      }
      tree.set(
        file,
        Buffer.from(
          before.replace(old, () => replacement),
          'utf8',
        ),
      );
    }
    made.set(commit.name, new Map([...tree].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))));
  }
  if (problems.length > 0)
    throw new Error(`The history has ${String(problems.length)} problem(s):\n${problems.join('\n')}`);
  return made;
}

/** The files of every commit of `history.yaml`, `base` first, by the name of the commit. */
export function historyTrees(): ReadonlyMap<string, HistoryTree> {
  trees ??= treesOf(readHistory());
  return trees;
}

/**
 * Writes the history into a new Git repository in `dir`. `base` is the first commit of the branch `main`, and every
 * other commit is the only commit of a branch of its name, made from its parent. Returns the repository, on `main`,
 * and the id of each commit.
 */
export function writeHistory(dir: string): { readonly repo: TestRepo; readonly ids: ReadonlyMap<string, string> } {
  const all = historyTrees();
  const repo = createRepo(dir);
  const ids = new Map<string, string>();
  const fill = (from: HistoryTree | undefined, to: HistoryTree): void => {
    for (const path of from?.keys() ?? []) if (!to.has(path)) rmSync(join(dir, ...path.split('/')));
    for (const [path, bytes] of to) if (!from?.get(path)?.equals(bytes)) repo.write(path, bytes);
  };
  fill(undefined, all.get('base') ?? new Map());
  ids.set('base', repo.commit('The fixture project'));
  for (const commit of readHistory()) {
    repo.git('checkout', '--quiet', '-b', commit.name, ids.get(commit.parent) ?? '');
    fill(all.get(commit.parent), all.get(commit.name) ?? new Map());
    ids.set(commit.name, repo.commit(commit.message));
  }
  repo.git('checkout', '--quiet', 'main');
  return { repo, ids };
}
