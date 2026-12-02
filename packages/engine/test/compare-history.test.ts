/**
 * The history of the fixture project held against answer key v4 (decision record 0118).
 *
 * The history (`fixtures/history`) is written into a repository with a branch for each commit. Each commit is read with
 * `ref`, as `orglens snapshot <source> --ref <commit>` reads it, and compared with the snapshot of its parent. The
 * comparison has to give exactly what `changes` of the key says: the components each commit adds, removes and changes,
 * and none of those it touches without changing what they mean.
 */
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComparisonReport } from '../src/api/compare.ts';
import { openWorkspace, type Workspace } from '../src/api/workspace.ts';
import { loadAnswerKey } from './helpers/answer-key.ts';
import { readHistory, writeHistory } from './helpers/fixture-history.ts';
import { tempDirs } from './helpers/store.ts';

const temp = tempDirs();
const key = loadAnswerKey(4);
const history = readHistory();

const sorted = (keys: Iterable<string>): string[] => [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** What a comparison says of the components, in the form of the key. */
function changesOf(report: ComparisonReport): Record<'added' | 'removed' | 'changed' | 'same', string[]> {
  const of = (change: ComparisonReport['components'][number]['change']): string[] =>
    sorted(report.components.filter((component) => component.change === change).map((component) => component.key));
  return { added: of('added'), removed: of('removed'), changed: of('changed'), same: of('same') };
}

describe('the history of the fixture project', () => {
  let workspace: Workspace;
  /** The number of the snapshot of each commit. */
  const snapshots = new Map<string, number>();

  beforeAll(async () => {
    const root = temp.next();
    writeHistory(join(root, 'project'));
    writeFileSync(
      join(root, 'orglens.toml'),
      'schema_version = 1\n[sources.project]\nkind = "git"\nrepo = "project"\n',
    );
    workspace = await openWorkspace({ root, env: {} });
    for (const name of ['base', ...history.map((commit) => commit.name)]) {
      const taken = await workspace.snapshot('project', { ref: name === 'base' ? 'main' : name });
      expect(taken.snapshot.status, name).toBe('complete');
      expect(taken.analysis?.complete, name).toBe(true);
      snapshots.set(name, taken.snapshot.id);
    }
  }, 300_000);
  afterAll(temp.cleanUp);

  it('has a change of the key for each commit, and a commit for each change', () => {
    expect(sorted(key.changes.map((change) => change.commit))).toEqual(sorted(history.map((commit) => commit.name)));
  });

  it.each(history.map((commit) => [commit.name, commit.parent] as const))(
    'gives for the commit %s, against %s, exactly the changes of the key',
    async (name, parent) => {
      const report = await workspace.compare(
        { source: 'project', snapshot: snapshots.get(parent) },
        { source: 'project', snapshot: snapshots.get(name) },
      );
      const change = key.changes.find((one) => one.commit === name);
      expect(report.complete).toBe(true);
      expect(report.analysis).toBe('compared');
      expect(report.notRead).toEqual([]);
      expect(report.notCompared).toEqual([]);
      const found = changesOf(report);
      expect({ added: found.added, removed: found.removed, changed: found.changed }).toEqual({
        added: sorted(change?.added ?? []),
        removed: sorted(change?.removed ?? []),
        changed: sorted((change?.changed ?? []).map((one) => one.component)),
      });
      // A component the commit touches without changing what it means is the same. It is listed only where the table
      // of defaults explains a difference of its files, which none of them has.
      const touched = new Set((change?.same ?? []).map((one) => one.component));
      expect(found.same.filter((one) => touched.has(one as never))).toEqual([]);
    },
  );
});
