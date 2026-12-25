/**
 * What a view of a component is made of (decision record 0243).
 *
 * A component is shown as three things: its attributes, which are single facts such as the version of the API, its
 * sections, which are lists of what it holds, such as the methods of a class, and the elements of its file of metadata
 * that neither of the two says. So what a file holds is always shown, and what a view does not know is not lost.
 */
import type { JsonValue } from '../core/errors.ts';
import type { ComponentKey } from '../core/keys.ts';
import { namesSecret, REDACTED } from '../core/redact.ts';
import { textOf } from '../extraction/values.ts';
import { childOf, isNil, readXml, type XmlDocument, type XmlElement } from '../extraction/xml.ts';

/** Single facts by their names. A fact the file does not give is `null`, or an empty list. */
export type ShownAttributes = Readonly<Record<string, JsonValue>>;

/** One thing a component holds, such as a method of a class. */
export interface ShownItem {
  /** Its key, where it is a component of its own that the other commands take. `null` otherwise. */
  readonly key: ComponentKey | null;
  /** Its name inside what holds it, as the file writes it: `execute`. */
  readonly name: string;
  /** The line of `file` where it stands. `null` where that is not known. */
  readonly line: number | null;
  readonly attributes: ShownAttributes;
}

/** A list of what a component holds, such as its methods, in the order of the file. */
export interface ShownSection {
  readonly name: string;
  readonly items: readonly ShownItem[];
}

/** An element of a file of metadata as the file writes it. */
export interface ShownElement {
  readonly name: string;
  readonly line: number;
  /** Its text. `null` for an element that holds elements and for one that says it has no value (`xsi:nil`). */
  readonly value: string | null;
  readonly elements: readonly ShownElement[];
}

/**
 * Why something of a component is not shown:
 *
 * - `not-held`: no file of the snapshot defines it. The snapshot knows its name from what refers to it or is in it.
 * - `code-hidden`: Salesforce hides the code of a class or a trigger of a managed package.
 * - `code-missing`: the snapshot holds the metadata of a class or a trigger and no file with its code.
 * - `not-read`: its file cannot be read. The message says where the reader stopped.
 * - `not-found`: the file that holds it does not hold it under its name.
 */
export type NotShownReason = 'code-hidden' | 'code-missing' | 'not-found' | 'not-held' | 'not-read';

export interface NotShown {
  readonly reason: NotShownReason;
  /** The same in a sentence, for a person. */
  readonly message: string;
}

/** What is inside a component. */
export interface ComponentView {
  /** The file `line`, and the lines of its sections and elements, are lines of. `null` where no file defines it. */
  readonly file: string | null;
  /** The line of `file` where the component starts, or where its name stands for a member of a class. */
  readonly line: number | null;
  /** Every file of the component, sorted. For a part of another component, the file that holds it. */
  readonly files: readonly string[];
  /** What is not shown of it, and why. `null` where everything its files hold is shown. */
  readonly notShown: NotShown | null;
  readonly attributes: ShownAttributes;
  /** The same sections for every component of a type that has a view of its own, also those that are empty. */
  readonly sections: readonly ShownSection[];
  /** What the file of metadata holds beside the attributes and the sections. */
  readonly elements: readonly ShownElement[];
}

/** The files of a snapshot, as a view reads them. */
export interface SnapshotFiles {
  /** The paths of the files below a folder, sorted. The folder ends with a slash, and `''` is every file. */
  below(folder: string): readonly string[];
  /** The content of a file. */
  read(path: string): Uint8Array;
}

/**
 * The elements whose text names what the value beside them is of, with the elements such a value stands in: a field of
 * a record, of a field update and of a quick action, a variable, a constant and an input of a flow, what an assignment
 * of a flow sets, and a parameter of a named credential.
 */
const NAMED_BY: readonly (readonly [name: string, value: string])[] = [
  ['assignToReference', 'value'],
  ['field', 'literalValue'],
  ['field', 'value'],
  ['name', 'value'],
  ['parameterName', 'parameterValue'],
];
/** Elements that name something, and hold no value, also where they stand in a value that is a secret. */
const NAMES: ReadonlySet<string> = new Set(['elementReference']);
const PLAIN_VALUE = /^(?:true|false|[-+]?\d+(?:\.\d+)?)$/i;

/**
 * An element of a file with everything in it. A text whose name says that it is a secret is masked, by the name of its
 * element or by the name that stands beside it, as in a record of a custom metadata type. A number, `true` and `false`
 * are no secret.
 */
function elementOf(document: XmlDocument, element: XmlElement, secret = false): ShownElement {
  const { line } = document.place(element.start);
  const name = element.local;
  if (element.children.length > 0) {
    return { name, line, value: null, elements: elementsOf(document, element, new Set(), secret) };
  }
  if (isNil(element)) return { name, line, value: null, elements: [] };
  const value = element.text?.value ?? '';
  const masked = (namesSecret(name) || (secret && !NAMES.has(name))) && !PLAIN_VALUE.test(value.trim());
  return { name, line, value: masked && value.trim() !== '' ? REDACTED : value, elements: [] };
}

/**
 * The elements of an element without those of the given names. An element that names a secret can be one that is shown
 * alone, such as a constant of a flow, so it is asked here, for the elements in it.
 */
export function elementsOf(
  document: XmlDocument,
  element: XmlElement,
  without: ReadonlySet<string> = new Set(),
  secret = false,
): ShownElement[] {
  const secrets = new Set(
    NAMED_BY.filter(([named]) => namesSecret(textOf(childOf(element, named)) ?? '')).map(([, value]) => value),
  );
  return element.children
    .filter((child) => !without.has(child.local))
    .map((child) => elementOf(document, child, secret || secrets.has(child.local)));
}

/** A view of a component of which nothing but its files can be shown. */
export const nothingOf = (path: string | null, files: readonly string[], notShown: NotShown): ComponentView => ({
  file: path,
  line: null,
  files,
  notShown,
  attributes: {},
  sections: [],
  elements: [],
});

const STARTS_AS_XML = /^\s*</;

/** The document of a file of metadata, or why there is none. */
export function documentOf(
  path: string,
  bytes: Uint8Array,
): { readonly document: XmlDocument } | { readonly notShown: NotShown } {
  const { document, issue } = readXml(bytes);
  if (document !== null) return { document };
  if (!path.endsWith('.xml') && !STARTS_AS_XML.test(new TextDecoder().decode(bytes.subarray(0, 200)))) {
    return { notShown: { reason: 'not-read', message: `${path} is not XML, so what it holds is not shown.` } };
  }
  const place = issue.place === null ? '' : `, line ${String(issue.place.line)}`;
  return { notShown: { reason: 'not-read', message: `${path}${place}: ${issue.message}` } };
}
