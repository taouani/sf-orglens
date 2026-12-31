/**
 * Which snapshot of an org a repository takes missing definitions from, and what that snapshot defines (decision record
 * 0254).
 *
 * Only a source of the kind `git` whose declaration says `org_definitions = true` does so, and only from the org or the
 * sandbox it `tracks`. It is the latest snapshot of that source that ended, complete or partial: a snapshot that lacks
 * something defines less, and nothing is concluded from what it lacks.
 */
import type { SourceDeclaration } from '../core/config/config.ts';
import { engineVersion } from '../core/version.ts';
import { DEFINING_TYPES, readOrgFiles, type OrgDefinitions } from '../extraction/org-definitions.ts';
import { resolveTypes } from '../sources/resolve.ts';
import type { DefinitionsFrom } from '../store/analysis.ts';
import { readDescriptions, readObjectList } from '../store/descriptions.ts';
import type { Store } from '../store/open.ts';
import { readResolution } from '../store/resolution.ts';
import { readSnapshot, snapshotTree } from '../store/snapshots.ts';

/** Where an analysis of a repository looks up what its files do not define. */
export interface DefinitionsWanted {
  /** The name of the org or the sandbox that the repository tracks. */
  readonly source: string;
  /**
   * The number of one snapshot of it, for the second of two commits that are compared: both use the same one. `null` is
   * none, where the first used none. Default: the latest.
   */
  readonly snapshot?: number | null;
}

/** Where a source takes the definitions its files lack from: `undefined` for one that takes them from nowhere. */
export function definitionsWanted(source: SourceDeclaration): DefinitionsWanted | undefined {
  return source.kind === 'git' && source.orgDefinitions && source.tracks !== null
    ? { source: source.tracks }
    : undefined;
}

/** What the snapshot of the org defines, and which snapshot that is. `null` where the org has none. */
export async function readOrgDefinitions(
  store: Store,
  wanted: DefinitionsWanted,
): Promise<{ readonly from: DefinitionsFrom; readonly definitions: OrgDefinitions } | null> {
  if (wanted.snapshot === null) return null;
  const snapshot = readSnapshot(store, wanted.source, wanted.snapshot);
  // A name of the file can have been that of a repository before: such a snapshot is of no org.
  if (snapshot === undefined || snapshot.kind === 'git') return null;
  const tree = snapshotTree(store, snapshot.id);
  // The components the analysis of the snapshot resolved its files into, or the files of the objects are placed again.
  const { components } =
    readResolution(store, snapshot.id, engineVersion()) ?? (await resolveTypes(tree, DEFINING_TYPES));
  const list = readObjectList(store, snapshot.id);
  return {
    from: { source: snapshot.source, snapshot: snapshot.id, finishedAt: snapshot.finishedAt },
    definitions: {
      files: readOrgFiles(tree, components),
      descriptions: readDescriptions(store, snapshot.id),
      listed: list?.state === 'whole' ? list.objects : [],
    },
  };
}
