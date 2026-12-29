/**
 * The rows of configuration objects, from the export files a manifest names. An org keeps in such rows what no file of
 * its metadata says: who approves which amount, in which order. The records of a custom metadata type are such rows as
 * well, and each has a file in the source.
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { readCsv } from '../csv.ts';
import type { Manifest } from '../manifest.ts';
import type { StoredComponent } from '../snapshot.ts';
import type { Files } from './files.ts';
import { fieldOf, keyOf, type Place } from './model.ts';
import type { Objects } from './objects.ts';
import { withoutAddresses } from './values.ts';

export interface ExportRow {
  readonly place: Place;
  /** The cells by the folded names of their columns, without the white space around them. An empty one is `null`. */
  readonly values: ReadonlyMap<string, string | null>;
}

export interface ExportFacts {
  readonly object: ComponentKey;
  readonly rows: readonly ExportRow[];
  /** The fields that select a variant, by their folded names, where the manifest names them. */
  readonly selects: readonly string[];
  /** Whether they are records of a custom metadata type, which the source holds and no manifest names. */
  readonly isMetadata: boolean;
}

/** What stands for the id of a record of a custom metadata type, which has none in a file. */
const idOf = (type: ComponentKey, developerName: string): string => `${type} ${foldName(developerName)}`;

export class Exports {
  readonly #byObject = new Map<ComponentKey, ExportFacts>();
  readonly #byId = new Map<string, ExportRow>();

  constructor(
    configuration: Manifest['configuration'],
    files: Files,
    components: ReadonlyMap<ComponentKey, StoredComponent>,
    objects: Objects,
  ) {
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
              cell.trim() === '' ? null : withoutAddresses(cell.trim()),
            ]),
          ),
        }));
        this.#keep({ object, rows: read, selects: selects.map(foldName), isMetadata: false });
      } catch {
        files.count('element-not-read', 'export', object, file);
      }
    }
    this.#readMetadata(components, files, objects);
  }

  #keep(facts: ExportFacts): void {
    this.#byObject.set(facts.object, facts);
    for (const row of facts.rows) {
      const id = row.values.get('id');
      if (id != null) this.#byId.set(id, row);
    }
  }

  /** Reads the records of custom metadata types. The export of a type that a manifest names goes before them. */
  #readMetadata(components: ReadonlyMap<ComponentKey, StoredComponent>, files: Files, objects: Objects): void {
    const rows = new Map<ComponentKey, ExportRow[]>();
    // The file of a record can leave out a field, such as one that was added to the type after it. The record has no value
    // there. Of a checkbox, which always holds an answer, the file does not say which.
    const canBeEmpty = new Map<ComponentKey, string[]>();
    for (const { object, name, kind } of objects.fieldsWithFiles())
      if (object.endsWith('__mdt') && kind !== 'checkbox')
        canBeEmpty.set(object, [...(canBeEmpty.get(object) ?? []), foldName(name)]);
    for (const component of components.values()) {
      const { key, name } = component;
      if (!key.startsWith('CustomMetadata:')) continue;
      const dot = name.indexOf('.');
      const object = dot === -1 ? null : keyOf('CustomObject', `${name.slice(0, dot)}__mdt`);
      if (object === null || this.#byObject.has(object)) continue;
      const row = files.readPart(component, (part, { path }): ExportRow => {
        part.aside(['description', 'protected']);
        const label = part.text('label');
        const developerName = name.slice(dot + 1);
        const values = new Map<string, string | null>([
          ['id', idOf(object, developerName)],
          ['developername', developerName],
          ['masterlabel', label],
          ['name', label ?? developerName],
        ]);
        for (const one of part.parts('values')) {
          const field = one.text('field');
          const value = one.text('value');
          const key = field === null ? null : fieldOf(object, field);
          if (field === null || key === null) continue;
          // A record names another one by its name, and a row of an export by its id.
          const [to] = objects.field(key).leadsTo.filter((lead) => lead.endsWith('__mdt'));
          values.set(foldName(field), value === null || to === undefined ? value : idOf(to, value));
        }
        for (const field of canBeEmpty.get(object) ?? []) if (!values.has(field)) values.set(field, null);
        return { place: { component: key, path, line: part.line }, values };
      });
      if (row !== null) rows.set(object, [...(rows.get(object) ?? []), row]);
    }
    for (const [object, read] of rows) this.#keep({ object, rows: read, selects: [], isMetadata: true });
  }

  /** Every configuration object of which there are rows, by key. */
  all(): readonly ExportFacts[] {
    return [...this.#byObject.values()].sort((one, other) => (one.object < other.object ? -1 : 1));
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
    // A lookup that is empty leads to no row, and nothing stands behind it.
    if (id == null) return id;
    const other = this.row(id);
    return other === null ? undefined : this.value(other, rest.join('.'));
  }
}
