/**
 * The files of a snapshot, each with the elements of the components it holds, and the account of everything in them that
 * is not read. A file that cannot be read as expected is one entry of that account, and never stops a run.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { entriesOf, type FindEntry } from '../../../../packages/engine/src/engines/view-files.ts';
import { readXml, type XmlDocument, type XmlElement } from '../../../../packages/engine/src/extraction/xml.ts';
import type { UNKNOWN_KINDS } from '../report.ts';
import type { StoredComponent, StoredSnapshot } from '../snapshot.ts';
import type { Place } from './model.ts';
import { Part, type NotRead } from './part.ts';

/** Something the trial does not read. `what` names it, such as `Flow.recordUpdates.object`. */
export interface Unknown {
  readonly kind: (typeof UNKNOWN_KINDS)[number];
  readonly what: string;
  readonly place: Place;
}

/** A component with its element in the file that defines it. */
export interface Entry {
  readonly component: StoredComponent;
  readonly path: string;
  readonly document: XmlDocument;
  readonly element: XmlElement;
}

export class Files {
  readonly #snapshot: Pick<StoredSnapshot, 'files'>;
  readonly #documents = new Map<string, { document: XmlDocument; find: FindEntry } | null>();
  readonly unknowns: Unknown[] = [];

  constructor(snapshot: Pick<StoredSnapshot, 'files'>) {
    this.#snapshot = snapshot;
  }

  count(kind: Unknown['kind'], what: string, component: ComponentKey, path: string, line = 1): void {
    this.unknowns.push({ kind, what, place: { component, path, line } });
  }

  /** Counts what a reader left of an element. */
  leftOf(entry: Pick<Entry, 'component' | 'path'>, left: readonly NotRead[]): void {
    for (const { what, line } of left) this.count('element-not-read', what, entry.component.key, entry.path, line);
  }

  text(path: string): string {
    return new TextDecoder().decode(this.#snapshot.files.read(path));
  }

  /**
   * What `read` makes of the element of a component. `null` where the source does not define the component, and where its
   * file cannot be read, which is counted.
   */
  read<T>(component: StoredComponent, read: (entry: Entry) => T): T | null {
    const { key, path } = component;
    // A component without a file is one that others only name, such as a standard object.
    if (path === null) return null;
    try {
      const held = this.#document(path);
      const element = held?.find(key.slice(0, key.indexOf(':')), component.name) ?? null;
      if (held === null || element === null) {
        this.count('element-not-read', held === null ? 'file' : 'entry', key, path);
        return null;
      }
      return read({ component, path, document: held.document, element });
    } catch (error) {
      // Nothing is known of what else a file can hold. The name of the error is kept, so that a fault of a reader shows.
      this.count('element-not-read', `file (${error instanceof Error ? error.name : 'error'})`, key, path);
      return null;
    }
  }

  /** The same, with what the reader leaves of the element counted. */
  readPart<T>(component: StoredComponent, read: (part: Part, entry: Entry) => T): T | null {
    return this.read(component, (entry) => {
      const part = new Part(entry.document, entry.element, component.key.slice(0, component.key.indexOf(':')));
      const made = read(part, entry);
      this.leftOf(entry, part.rest());
      return made;
    });
  }

  #document(path: string): { document: XmlDocument; find: FindEntry } | null {
    let held = this.#documents.get(path);
    if (held === undefined) {
      const { document } = readXml(this.#snapshot.files.read(path));
      held = document === null ? null : { document, find: entriesOf(document) };
      this.#documents.set(path, held);
    }
    return held;
  }
}
