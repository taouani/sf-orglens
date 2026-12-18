/**
 * What an analysis resolved the files of a snapshot into (decision record 0151).
 *
 * An analysis turns the files of a snapshot into components with the Salesforce library, and a comparison needs the
 * same components. The analysis keeps them beside itself, so that a comparison of snapshots that this version of
 * OrgLens analysed reads them instead of resolving the files again. They are kept with the analysis and go with it, as
 * a blob, as the content of a file is: compressed, and once for snapshots whose files resolve alike. Nothing but the
 * comparison reads them, and a comparison that finds none resolves the files itself.
 */
import type { Resolution, ResolvedComponent } from '../sources/resolve.ts';
import { getBlob, putBlob } from './blobs.ts';
import type { Store } from './open.ts';

/**
 * Stores what the analysis of a snapshot resolved its files into. It is called inside the write of the analysis, after
 * its row: an analysis that replaces another has removed what that one kept.
 */
export function writeResolution(store: Store, snapshotId: number, resolution: Resolution): void {
  // Only the fields of a resolution are written, so that what a caller hands over beside them stays out.
  const kept: Resolution = {
    components: resolution.components.map((component) => ({
      type: component.type,
      fullName: component.fullName,
      files: component.files,
      ...(component.within === undefined
        ? {}
        : {
            within: {
              file: component.within.file,
              element: component.within.element,
              nameElement: component.within.nameElement,
            },
          }),
    })),
    unresolved: resolution.unresolved,
    problems: resolution.problems.map((problem) => ({
      at: problem.at,
      message: problem.message,
      ...(problem.type === undefined ? {} : { type: problem.type }),
    })),
    duplicates: resolution.duplicates.map((duplicate) => ({
      type: duplicate.type,
      fullName: duplicate.fullName,
      paths: duplicate.paths,
    })),
    notRead: resolution.notRead,
  };
  // As a blob, as the files are: compressed, and once for snapshots whose files resolve alike, such as two snapshots
  // of a source in which no file was added or removed.
  const blob = putBlob(store, new TextEncoder().encode(JSON.stringify(kept)));
  store.run('INSERT INTO snapshot_resolution (snapshot_id, blob_id) VALUES (?, ?)', snapshotId, blob.id);
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function componentOf(value: unknown): ResolvedComponent | undefined {
  if (!isRecord(value) || !isText(value['type']) || !isText(value['fullName']) || !isTexts(value['files'])) {
    return undefined;
  }
  const { type, fullName, files, within } = value;
  if (within === undefined) return { type, fullName, files };
  if (!isRecord(within) || !isText(within['file']) || !isText(within['element']) || !isText(within['nameElement'])) {
    return undefined;
  }
  return {
    type,
    fullName,
    files,
    within: { file: within['file'], element: within['element'], nameElement: within['nameElement'] },
  };
}

/** The resolution a stored text holds, or `undefined` where it is not one as `writeResolution` writes it. */
function resolutionOf(json: string): Resolution | undefined {
  let stored: unknown;
  try {
    stored = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!isRecord(stored)) return undefined;
  const { components, unresolved, problems, duplicates, notRead } = stored;
  if (!Array.isArray(components) || !isTexts(unresolved) || !Array.isArray(problems) || !Array.isArray(duplicates)) {
    return undefined;
  }
  // A resolution kept before decision record 0214 has no files that are not read: where it holds a component defined
  // in more than one place, that component holds the files of every definition, so it is resolved again.
  if (notRead === undefined ? duplicates.length > 0 : !isTexts(notRead)) return undefined;
  const resolved: ResolvedComponent[] = [];
  for (const one of components) {
    const component = componentOf(one);
    if (component === undefined) return undefined;
    resolved.push(component);
  }
  const problemsRead: Resolution['problems'][number][] = [];
  for (const one of problems) {
    if (!isRecord(one) || !isText(one['at']) || !isText(one['message'])) return undefined;
    const type = one['type'];
    if (type !== undefined && !isText(type)) return undefined;
    problemsRead.push({ at: one['at'], message: one['message'], ...(type === undefined ? {} : { type }) });
  }
  const duplicatesRead: Resolution['duplicates'][number][] = [];
  for (const one of duplicates) {
    if (!isRecord(one) || !isText(one['type']) || !isText(one['fullName']) || !isTexts(one['paths'])) return undefined;
    duplicatesRead.push({ type: one['type'], fullName: one['fullName'], paths: one['paths'] });
  }
  return {
    components: resolved,
    unresolved,
    problems: problemsRead,
    duplicates: duplicatesRead,
    notRead: isTexts(notRead) ? notRead : [],
  };
}

/**
 * What the analysis of a snapshot resolved its files into, where the given version of OrgLens analysed it and kept it,
 * and `undefined` otherwise: the snapshot has no analysis, another version wrote it, it kept none, or what it kept is
 * not what `writeResolution` writes. A blob that is damaged is `STORE_FAILED`, as for a file.
 */
export function readResolution(store: Store, snapshotId: number, engineVersion: string): Resolution | undefined {
  const row = store.get(
    `SELECT r.blob_id FROM snapshot_resolution r JOIN snapshot_analysis a ON a.snapshot_id = r.snapshot_id
      WHERE r.snapshot_id = ? AND a.engine_version = ?`,
    snapshotId,
    engineVersion,
  );
  if (row === undefined) return undefined;
  return resolutionOf(new TextDecoder().decode(getBlob(store, Number(row['blob_id']))));
}
