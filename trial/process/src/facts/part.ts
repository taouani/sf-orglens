/**
 * Reads the elements of a file of metadata, and keeps account of what was read.
 *
 * A reader takes what it knows out of an element by name, and names what says nothing of a process, such as the place
 * of an element on the canvas. Whatever is left then is something the trial does not read. It is counted with its name
 * and its line, so that a new kind of element, or an old one nobody thought of, is never passed over in silence.
 *
 * Every text of a file of metadata comes through here, and each address in it is left out (`withoutAddresses`).
 *
 * The engine has a class of the same kind for its views (`Facts` in `engines/view.ts`). It is not used here, because it
 * masks a value whose field has the name of a secret, and the trial compares values.
 */
import { textOf } from '../../../../packages/engine/src/extraction/values.ts';
import {
  childrenOf,
  isNil,
  type XmlDocument,
  type XmlElement,
} from '../../../../packages/engine/src/extraction/xml.ts';
import { withoutAddresses } from './values.ts';

/** Something a file holds that is not read: its name, with that of the element it stands in, and its line. */
export interface NotRead {
  readonly what: string;
  readonly line: number;
}

/** The text of an element as the facts keep it. One of spaces that XML does not take for white space is none either. */
const kept = (element: XmlElement): string | null => {
  const text = withoutAddresses(textOf(element))?.trim() ?? '';
  return text === '' ? null : text;
};

const saysNothing = (element: XmlElement): boolean => element.children.length === 0 && textOf(element) === null;

export class Part {
  readonly element: XmlElement;
  /** What the element is called where it is counted: `recordUpdates`, `rules.conditions`. */
  readonly #called: string;
  readonly #document: XmlDocument;
  readonly #left: Set<XmlElement>;
  readonly #inside: Part[] = [];
  readonly #notRead: NotRead[] = [];

  constructor(document: XmlDocument, element: XmlElement, called = element.local) {
    this.#document = document;
    this.element = element;
    this.#called = called;
    this.#left = new Set(element.children);
  }

  get line(): number {
    return this.lineOf(this.element);
  }

  lineOf(element: XmlElement): number {
    return this.#document.place(element.start).line;
  }

  /** The text of the one element of a name. `null` where there is none, or where it holds no text. */
  text(name: string): string | null {
    const [one, second] = childrenOf(this.element, name);
    // Two of what stands once, or a group where a text is expected, is not what the reader knows. It stays to be counted.
    if (one === undefined || second !== undefined || one.children.length > 0) return null;
    this.#left.delete(one);
    return kept(one);
  }

  /** The text of the one element of a name with its white space, for a text a user reads. */
  written(name: string): string | null {
    const text = this.text(name);
    return text === null ? null : withoutAddresses(childrenOf(this.element, name)[0]?.text?.value ?? text);
  }

  /** `true` or `false` as the file says it, and `null` where it says neither. */
  flag(name: string): boolean | null {
    const text = this.text(name)?.toLowerCase();
    return text === 'true' ? true : text === 'false' ? false : null;
  }

  number(name: string): number | null {
    const text = this.text(name);
    return text !== null && /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : null;
  }

  /** The texts of every element of a name, in the order of the file. */
  texts(name: string): string[] {
    return childrenOf(this.element, name).flatMap((one) => {
      if (one.children.length > 0) return [];
      this.#left.delete(one);
      return kept(one) ?? [];
    });
  }

  /** The elements of a name that hold elements, each to be read by itself. */
  parts(name: string): Part[] {
    return childrenOf(this.element, name).flatMap((one) => {
      if (one.children.length === 0) return [];
      this.#left.delete(one);
      const part = new Part(this.#document, one, `${this.#called}.${name}`);
      this.#inside.push(part);
      return [part];
    });
  }

  /** The one element of a name that holds elements. */
  part(name: string): Part | null {
    return childrenOf(this.element, name).length === 1 ? (this.parts(name)[0] ?? null) : null;
  }

  /** An element in this one, under a name of its own where it is counted. */
  child(element: XmlElement, called: string): Part {
    this.#left.delete(element);
    const part = new Part(this.#document, element, called);
    this.#inside.push(part);
    return part;
  }

  /** Leaves elements aside that say nothing of a process. They are not counted. */
  aside(names: readonly string[]): void {
    for (const one of this.element.children) if (names.includes(one.local)) this.#left.delete(one);
  }

  /** Counts something that was taken, and could not be read in the form the file gives it. */
  notRead(what: string, line = this.line): void {
    this.#notRead.push({ what: `${this.#called}.${what}`, line });
  }

  /** Everything in the element that was not read, in the order of the file. An element with nothing in it says nothing. */
  rest(): NotRead[] {
    return [
      ...this.#notRead,
      ...[...this.#left]
        .filter((one) => !isNil(one) && !saysNothing(one))
        .map((one) => ({ what: `${this.#called}.${one.local}`, line: this.lineOf(one) })),
      ...this.#inside.flatMap((one) => one.rest()),
    ].sort((one, other) => one.line - other.line);
  }
}
