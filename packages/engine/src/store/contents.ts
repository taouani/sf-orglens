/**
 * What a comparison of two snapshots reads of each (decision record 0114): the content of each file, and what the
 * analysis holds of each component, with the two ends, the kind and the `op` of each of its references.
 *
 * A file is told by its blob, which holds a content once: two files of the same blob are the same byte for byte,
 * and neither has to be read. A component is told by its version, which holds the content of what defines it and
 * every reference with its place: two snapshots that hold the same version of a component found the same in it.
 */
import { EngineError } from '../core/errors.ts';
import type { ComponentKey } from '../core/keys.ts';
import type { ReferenceKind } from '../core/references.ts';
import { REFERENCE_NAMES } from './analysis.ts';
import type { Store } from './open.ts';

/** A reference by what a comparison holds it by: its two ends, its kind and its `op`. */
export interface ReferenceEnds {
  readonly from: ComponentKey;
  /** The key of the target, or its type and its name as the source wrote it where it has no key: `Type name`. */
  readonly to: string;
  readonly kind: ReferenceKind;
  /** The `op` of a write, such as `update`. `null` where the reference has none. */
  readonly op: string | null;
}

/** A component that the analysis of a snapshot holds. */
export interface HeldComponent {
  /** The version the snapshot holds. Two snapshots with the same version hold the same component. */
  readonly version: number;
  /** The references that start from it, each once, sorted by the text of their target, kind and `op`. */
  readonly references: readonly ReferenceEnds[];
}

/** What a comparison reads of a snapshot. */
export interface SnapshotContents {
  /** The blob of each file, by its path. */
  readonly files: ReadonlyMap<string, number>;
  /** The components the analysis holds, by key. Empty where the snapshot was not analysed. */
  readonly components: ReadonlyMap<ComponentKey, HeldComponent>;
}

const FILES = 'SELECT path, blob_id FROM snapshot_file WHERE snapshot_id = ?';

/** Every component of the snapshot with its references, one row each, with no row of a reference for none. */
const COMPONENTS = `SELECT c.key AS key, m.version_id AS version_id, r.target_id AS target_id, t.key AS to_key,
       r.target_type AS target_type, r.raw_name AS raw_name, r.kind AS kind,
       json_extract(r.attrs, '$.op') AS op
  FROM snapshot_component m
  JOIN component c ON c.id = m.component_id
  LEFT JOIN reference r ON r.version_id = m.version_id
  LEFT JOIN component t ON t.id = r.target_id
 WHERE m.snapshot_id = ?`;

const byText = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);

/** The files of a snapshot and the components its analysis holds, with their references. */
export function readSnapshotContents(store: Store, snapshotId: number): SnapshotContents {
  const files = new Map<string, number>();
  for (const row of store.all(FILES, snapshotId)) files.set(String(row['path']), Number(row['blob_id']));
  const found = new Map<ComponentKey, { version: number; references: Map<string, ReferenceEnds> }>();
  for (const row of store.all(COMPONENTS, snapshotId)) {
    const key = String(row['key']) as ComponentKey;
    let held = found.get(key);
    if (held === undefined) {
      held = { version: Number(row['version_id']), references: new Map() };
      found.set(key, held);
    }
    const kind = row['kind'];
    if (kind === null || kind === undefined) continue;
    const named = REFERENCE_NAMES.kind[Number(kind)];
    if (named === undefined) {
      throw new EngineError(
        'INTERNAL',
        'The database holds a number of the reference vocabulary this version does not know.',
      );
    }
    const to =
      typeof row['to_key'] === 'string' ? row['to_key'] : `${String(row['target_type'])} ${String(row['raw_name'])}`;
    const op = typeof row['op'] === 'string' ? row['op'] : null;
    const reference: ReferenceEnds = { from: key, to, kind: named, op };
    held.references.set(JSON.stringify([to, named, op]), reference);
  }
  const components = new Map<ComponentKey, HeldComponent>();
  for (const [key, held] of found) {
    const references = [...held.references].sort(([one], [other]) => byText(one, other)).map(([, value]) => value);
    components.set(key, { version: held.version, references });
  }
  return { files, components };
}
