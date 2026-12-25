/**
 * The rows of configuration objects, from the export files a manifest names. An org keeps in such rows what no file of
 * its metadata says: who approves which amount, in which order.
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { readCsv } from '../csv.ts';
import type { Manifest } from '../manifest.ts';
import type { Files } from './files.ts';
import { keyOf, type Place } from './model.ts';
import { withoutAddresses } from './values.ts';

export interface ExportRow {
  readonly place: Place;
  /** The cells by the folded names of their columns. An empty cell is `null`, as an empty field is. */
  readonly values: ReadonlyMap<string, string | null>;
}

export interface ExportFacts {
  readonly object: ComponentKey;
  readonly rows: readonly ExportRow[];
  /** The fields that select a variant, by their folded names, where the manifest names them. */
  readonly selects: readonly string[];
}

export class Exports {
  readonly #byObject = new Map<ComponentKey, ExportFacts>();
  readonly #byId = new Map<string, ExportRow>();

  constructor(configuration: Manifest['configuration'], files: Files) {
    for (const { object: name, export: path, selects } of configuration) {
      const object = keyOf('CustomObject', name);
      if (object === null) continue;
      // The folder of the file is one of this machine, and has no place in a report.
      const file = basename(path);
      try {
        const { columns, rows } = readCsv(file, readFileSync(path, 'utf8'));
        const folded = new Set(columns.map(foldName));
        for (const one of selects)
          if (!folded.has(foldName(one))) files.count('element-not-read', `selects ${one}`, object, file);
        const read = rows.map(({ line, values }): ExportRow => ({
          place: { component: object, path: file, line },
          values: new Map(
            Object.entries(values).map(([column, cell]) => [
              foldName(column),
              cell === '' ? null : withoutAddresses(cell),
            ]),
          ),
        }));
        this.#byObject.set(object, { object, rows: read, selects: selects.map(foldName) });
        for (const row of read) {
          const id = row.values.get('id');
          if (id != null) this.#byId.set(id, row);
        }
      } catch {
        files.count('element-not-read', 'export', object, file);
      }
    }
  }

  of(object: ComponentKey): ExportFacts | null {
    return this.#byObject.get(object) ?? null;
  }

  /** The row with an id, of any of the objects. */
  row(id: string): ExportRow | null {
    return this.#byId.get(id) ?? null;
  }

  /**
   * What a row holds at a path. A path through a lookup, such as `Waiver_Rule__r.Name`, is a column of its own or leads
   * to the row with the id. `undefined`: no file says it.
   */
  value(row: ExportRow, path: string): string | null | undefined {
    const folded = foldName(path);
    const own = row.values.get(folded);
    if (own !== undefined || !folded.includes('.')) return own;
    const [relation = '', ...rest] = folded.split('.');
    const id = row.values.get(relation.endsWith('__r') ? relation.replace(/__r$/, '__c') : `${relation}id`);
    const other = id == null ? null : this.row(id);
    return other === null ? undefined : this.value(other, rest.join('.'));
  }
}
