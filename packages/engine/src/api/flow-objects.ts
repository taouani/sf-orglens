/**
 * The objects that the flows of a snapshot of an org read and that the snapshot holds no file of, such as
 * `ProcessInstance` or `ContentDocumentLink`, which the org does not hand out as metadata. A snapshot asks the org to
 * describe them beside the objects it holds a file of, so that the analysis knows their fields and the objects their
 * lookups lead to (decision record 0207).
 */
import { foldName } from '../core/keys.ts';
import { NO_METADATA_OBJECTS } from '../extraction/model.ts';
import { textOf } from '../extraction/values.ts';
import { readXml, type XmlElement } from '../extraction/xml.ts';
import { byCodeUnit } from '../sources/tree.ts';

/**
 * The elements of the file of a flow whose text names an object: the object of an element that reads or writes
 * records and of the start (`object`), and the object of a variable or of a value of a screen (`objectType`).
 */
const NAMING: ReadonlySet<string> = new Set(['object', 'objectType']);

/** A text built like the name of an object, with the prefix of a package or without. */
const OBJECT_NAME = /^[A-Za-z][A-Za-z0-9_]*$/u;

/** What a file that names an object holds, as the start of an element `object` or `objectType`. */
const OPENS = Buffer.from('<object', 'utf8');

/**
 * The objects the files of the flows name, by the name the org lists them with, sorted: each text of an element
 * `object` or `objectType`, at any depth, that the list of the objects of the org names, without regard to case, and
 * that is none of `withFiles`, the objects the snapshot holds a file of, nor `AggregateResult` or `Name`, which hold
 * no metadata (decision record 0172). A file that cannot be read as XML names none: its analysis says why.
 */
export function objectsFlowsRead(
  flows: Iterable<Uint8Array>,
  listed: readonly string[],
  withFiles: readonly string[],
): string[] {
  const byName = new Map(listed.map((name) => [foldName(name), name] as const));
  const left = new Set([...withFiles, ...NO_METADATA_OBJECTS].map((name) => foldName(name)));
  const found = new Set<string>();
  const walk = (element: XmlElement): void => {
    if (element.text !== null) {
      if (!NAMING.has(element.local)) return;
      const text = textOf(element)?.trim() ?? '';
      if (!OBJECT_NAME.test(text)) return;
      const folded = foldName(text);
      const name = byName.get(folded);
      if (name !== undefined && !left.has(folded)) found.add(name);
      return;
    }
    for (const child of element.children) walk(child);
  };
  for (const bytes of flows) {
    // A file that holds no such element names nothing, and is not parsed.
    if (Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).indexOf(OPENS) === -1) continue;
    const { document } = readXml(bytes);
    if (document !== null) walk(document.root);
  }
  return [...found].sort(byCodeUnit);
}
