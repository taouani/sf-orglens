/**
 * What a comparison of two snapshots reads of each (decision record 0114): the content of each file, whether and by
 * which version of the engine the snapshot was analysed, what its analysis holds of each component, and the two ends,
 * the kind and the `op` of each reference of the versions it asks for.
 *
 * A file is told by its blob, which holds a content once: two files of the same blob are the same byte for byte,
 * and neither has to be read. A component is told by its version, which holds the content of what defines it and
 * every reference with its place: two snapshots that hold the same version of a component found the same in it. So
 * the references are read only for the versions that differ.
 */
import { EngineError } from '../core/errors.ts';
import { buildKey, foldName, type ComponentKey } from '../core/keys.ts';
import type { ReferenceKind } from '../core/references.ts';
import { readAnalysis, REFERENCE_NAMES, type DefinitionsFrom } from './analysis.ts';
import type { SqlRow } from './driver.ts';
import type { Store } from './open.ts';

/** A reference by what a comparison holds it by: its two ends, its kind and its `op`. */
export interface ReferenceEnds {
  readonly from: ComponentKey;
  /**
   * The key of the target. Where the analysis found none, the key its type and its name as the source wrote it would
   * have, with the object the name was looked for on in front where the reference names one, so that a name one
   * snapshot found and another did not are held alike. Where the name cannot have a key: `Type name`. A call of a
   * method or a constructor that a class of the snapshot does not declare: `<key of the class> <method or new>/<number
   * of arguments>` (decision record 0152).
   */
  readonly to: string;
  readonly kind: ReferenceKind;
  /** The `op` of a write, such as `update`. `null` where the reference has none. */
  readonly op: string | null;
}

/** A component that the analysis of a snapshot holds. */
interface HeldComponent {
  /** The version the snapshot holds. Two snapshots with the same version hold the same component. */
  readonly version: number;
  /** The name as the source spells it. */
  readonly name: string;
  /**
   * The SHA-256 of what the version holds of its own, in hex (decision record 0119): for a member of a class, its
   * lines, and for a class, a trigger or an inner class, its lines without those of its members, each line end
   * written as one line feed. `null` where no file defines the component, or the version was stored before the engine
   * kept it.
   */
  readonly content: string | null;
}

/** What a comparison reads of a snapshot. */
export interface SnapshotContents {
  /** The blob of each file, by its path. */
  readonly files: ReadonlyMap<string, number>;
  /** The version of the engine that analysed the snapshot. `null` where it was not analysed. */
  readonly analysedBy: string | null;
  /** The snapshot of an org its analysis took missing definitions from, or `null` (decision record 0253). */
  readonly definitionsFrom: DefinitionsFrom | null;
  /** The components the analysis holds, by key. Empty where the snapshot was not analysed. */
  readonly components: ReadonlyMap<ComponentKey, HeldComponent>;
}

const FILES = 'SELECT path, blob_id FROM snapshot_file WHERE snapshot_id = ?';
const COMPONENTS = `SELECT c.key AS key, m.version_id AS version_id, v.name AS name, hex(v.content_hash) AS content
  FROM snapshot_component m
  JOIN component c ON c.id = m.component_id
  JOIN component_version v ON v.id = m.version_id
 WHERE m.snapshot_id = ?`;

/** The references of the versions of a JSON list, with the key of the component of each version. */
const REFERENCES = `SELECT r.version_id AS version_id, c.key AS from_key, t.key AS to_key, r.target_type AS target_type,
       r.raw_name AS raw_name, r.kind AS kind, json_extract(r.attrs, '$.op') AS op,
       json_extract(r.attrs, '$.object') AS object, json_extract(r.attrs, '$.class') AS class,
       json_extract(r.attrs, '$.method') AS method, json_extract(r.attrs, '$.arguments') AS arguments
  FROM json_each(?) j
  CROSS JOIN reference r ON r.version_id = j.value
  JOIN component_version v ON v.id = r.version_id
  JOIN component c ON c.id = v.component_id
  LEFT JOIN component t ON t.id = r.target_id`;

/** At most this many versions go into one statement. A longer list is asked for in parts. */
const VERSIONS_PER_STATEMENT = 2_000;

const byText = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);

/** The files of a snapshot, whether it was analysed, and the components its analysis holds. */
export function readSnapshotContents(store: Store, snapshotId: number): SnapshotContents {
  const files = new Map<string, number>();
  for (const row of store.all(FILES, snapshotId)) files.set(String(row['path']), Number(row['blob_id']));
  const analysis = readAnalysis(store, snapshotId);
  const components = new Map<ComponentKey, HeldComponent>();
  for (const row of store.all(COMPONENTS, snapshotId)) {
    components.set(String(row['key']) as ComponentKey, {
      version: Number(row['version_id']),
      name: String(row['name']),
      // `hex` of NULL is an empty text.
      content: row['content'] === null || row['content'] === '' ? null : String(row['content']),
    });
  }
  return {
    files,
    analysedBy: analysis?.engineVersion ?? null,
    definitionsFrom: analysis?.definitionsFrom ?? null,
    components,
  };
}

/** The key a target without one would have, or `null` where its name cannot have one. */
function keyOf(type: string, name: string, object: unknown): ComponentKey | null {
  try {
    return buildKey({ type, fullName: typeof object === 'string' ? `${object}.${name}` : name });
  } catch {
    return null;
  }
}

/**
 * The target of a call of a method or a constructor that a class of the snapshot does not declare (decision record
 * 0152): the key of the class, a space, the method, folded, or `new`, a slash and the number of arguments, as
 * `ApexClass:pebble wobble/0`. `null` for any other reference.
 */
function missingOf(row: SqlRow): string | null {
  const { class: cls, arguments: args, method } = row;
  if (typeof cls !== 'string' || (typeof args !== 'number' && typeof args !== 'bigint')) return null;
  return `${cls} ${typeof method === 'string' ? foldName(method) : 'new'}/${String(args)}`;
}

/** The references of versions of components, by version: each once, sorted by the text of its target, kind and `op`. */
export function readReferences(store: Store, versions: readonly number[]): Map<number, ReferenceEnds[]> {
  const found = new Map<number, Map<string, ReferenceEnds>>();
  for (const version of versions) found.set(version, new Map());
  for (let start = 0; start < versions.length; start += VERSIONS_PER_STATEMENT) {
    const ids = JSON.stringify(versions.slice(start, start + VERSIONS_PER_STATEMENT));
    for (const row of store.all(REFERENCES, ids)) {
      const kind = REFERENCE_NAMES.kind[Number(row['kind'])];
      if (kind === undefined) {
        throw new EngineError(
          'INTERNAL',
          'The database holds a number of the reference vocabulary this version does not know.',
        );
      }
      const type = String(row['target_type']);
      const name = String(row['raw_name']);
      const to =
        typeof row['to_key'] === 'string'
          ? row['to_key']
          : (missingOf(row) ?? keyOf(type, name, row['object']) ?? `${type} ${name}`);
      const op = typeof row['op'] === 'string' ? row['op'] : null;
      const reference: ReferenceEnds = { from: String(row['from_key']) as ComponentKey, to, kind, op };
      found.get(Number(row['version_id']))?.set(JSON.stringify([to, kind, op]), reference);
    }
  }
  const references = new Map<number, ReferenceEnds[]>();
  for (const [version, held] of found) {
    references.set(
      version,
      [...held].sort(([one], [other]) => byText(one, other)).map(([, reference]) => reference),
    );
  }
  return references;
}
