/**
 * The history of the fixture project held against answer key v5 (decision record 0118).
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
const key = loadAnswerKey();
const history = readHistory();

const sorted = (keys: Iterable<string>): string[] => [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** What a comparison says of the components, in the form of the key. */
function changesOf(report: ComparisonReport): Record<'added' | 'removed' | 'changed' | 'same', string[]> {
  const of = (change: ComparisonReport['components'][number]['change']): string[] =>
    sorted(report.components.filter((component) => component.change === change).map((component) => component.key));
  return { added: of('added'), removed: of('removed'), changed: of('changed'), same: of('same') };
}

/** The types whose components stand inside the file of a component of the history: labels, and workflow rules. */
const PARTS_IN_FILE: Readonly<Record<string, readonly string[]>> = {
  CustomLabels: ['CustomLabel'],
  Workflow: ['WorkflowAlert', 'WorkflowFieldUpdate', 'WorkflowOutboundMessage', 'WorkflowRule', 'WorkflowTask'],
};

/**
 * The parts a changed component of the key lists by the rule of decision record 0118: each component that the key
 * says the commit adds, removes or changes and that stands inside its file. A label stands in the file of the labels,
 * and a rule or an action of a workflow in the file of workflow rules of its object.
 */
function partsInFile(component: string, change: (typeof key.changes)[number] | undefined): unknown[] {
  const [type, name] = component.split(':') as [string, string];
  const types = PARTS_IN_FILE[type] ?? [];
  const inside = (part: string): boolean => {
    const [partType, partName] = part.split(':') as [string, string];
    return types.includes(partType) && (type === 'CustomLabels' || partName.startsWith(`${name}.`));
  };
  const listed = [
    ...(change?.added ?? []).map((part) => ({ key: part, change: 'added' })),
    ...(change?.removed ?? []).map((part) => ({ key: part, change: 'removed' })),
    ...(change?.changed ?? []).map((one) => ({ key: one.component, change: 'changed' })),
  ];
  return listed
    .filter((part) => inside(part.key))
    .sort((one, other) => (one.key < other.key ? -1 : one.key > other.key ? 1 : 0));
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
      // A file that holds parts lists those that the commit adds, removes or changes inside it, and nothing else does.
      // The members and elements below a component, whose keys hold `#`, are held against the key further down.
      for (const component of report.components.filter((one) => one.change === 'changed')) {
        const inFile = component.parts.filter((part) => !part.key.includes('#'));
        expect({ key: component.key, parts: inFile }).toEqual({
          key: component.key,
          parts: partsInFile(component.key, change),
        });
      }
      // A component the commit touches without changing what it means is the same. It is listed only where the table
      // of defaults explains a difference of its files, which none of them has.
      const touched = new Set((change?.same ?? []).map((one) => one.component));
      expect(found.same.filter((one) => touched.has(one as never))).toEqual([]);
      // The members and the elements whose own lines or blocks change, come or go (decision record 0119). The parts
      // inside the file of labels or of workflow rules are components of the key of their own.
      const below = (component: ComparisonReport['components'][number]): string[] =>
        component.parts.map((part) => part.key).filter((part) => part.includes('#'));
      expect(
        Object.fromEntries(
          report.components.filter((one) => below(one).length > 0).map((one) => [one.key, below(one)]),
        ),
      ).toEqual(
        Object.fromEntries(
          (change?.changed ?? [])
            .filter((one) => one.parts.length > 0)
            .map((one) => [one.component, sorted(one.parts)]),
        ),
      );
      // The members a class loses, which the key lists as `removed` (version 5).
      expect(
        sorted(
          report.components.flatMap((one) =>
            one.parts.filter((part) => part.key.includes('#') && part.change === 'removed').map((part) => part.key),
          ),
        ),
      ).toEqual(sorted((change?.changed ?? []).flatMap((one) => one.removed)));
      // A component of the history that changes through parts changes only through them, and one without parts itself.
      for (const one of change?.changed ?? []) {
        const component = report.components.find((held) => held.key === one.component);
        expect({ key: one.component, itself: component?.itself }).toEqual({
          key: one.component,
          itself: (component?.parts.length ?? 0) === 0,
        });
      }
    },
  );
});
