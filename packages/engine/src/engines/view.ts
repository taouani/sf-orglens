/**
 * What a view of a component is made of (decision record 0243).
 *
 * A component is shown as three things: its attributes, which are single facts such as the version of the API, its
 * sections, which are lists of what it holds, such as the methods of a class, and the elements of its file of metadata
 * that neither of the two says. So what a file holds is always shown, and what a view does not know is not lost.
 */
import { EngineError, type JsonValue } from '../core/errors.ts';
import type { ComponentKey } from '../core/keys.ts';
import { namesSecret, REDACTED } from '../core/redact.ts';
import { HIDDEN_CODE } from '../extraction/analysed.ts';
import { textOf } from '../extraction/values.ts';
import {
  attributeOf,
  childOf,
  childrenOf,
  isNil,
  readText,
  readXml,
  XMLNS_NAMESPACE,
  XSI_NAMESPACE,
  type XmlAttribute,
  type XmlDocument,
  type XmlElement,
} from '../extraction/xml.ts';
import type { DescribedField } from '../sources/describe.ts';
import { FLAGS } from './flags.ts';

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

/**
 * An element of a file of metadata as the file writes it. An attribute of its tag, such as `targets` of a `targetConfig`
 * of a Lightning web component or the `xsi:type` of a value, is an element in it, before the others, under the name the
 * file writes, and the text of an element that has such attributes is one too, under the name `(text)`. A namespace
 * that a tag declares is no element, and neither is `xsi:nil`, which makes the value `null`.
 */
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
 * - `code-hidden`: Salesforce hides the code of a class or a trigger of a managed package, or the content of files of
 *   a Lightning component or a Visualforce page of one, its file of metadata among them. Such a file holds `(hidden)`
 *   and nothing else.
 * - `code-missing`: the snapshot holds the metadata of a class or a trigger and no file with its code.
 * - `content-hidden`: its file holds nothing of what a flow does, as Salesforce hands out a flow of a managed package that
 *   does not show its content.
 * - `not-read`: its file cannot be read. The message says where the reader stopped.
 * - `not-found`: the file that holds it does not hold it under its name.
 * - `values-not-known`: a picklist whose values are in a value set that the snapshot does not hold, that cannot be read or
 *   that the file of the field does not name.
 */
export type NotShownReason =
  'code-hidden' | 'code-missing' | 'content-hidden' | 'not-found' | 'not-held' | 'not-read' | 'values-not-known';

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

/** A component to show, as the snapshot holds it. */
export interface ComponentToShow {
  readonly key: ComponentKey;
  /** Its name as the source spells it: `Invoice__c.Amount__c`. `null` where the snapshot does not hold it. */
  readonly name: string | null;
  /** The file that defines it. `null` where none does. */
  readonly path: string | null;
}

/** What is known of an object beside the files of the snapshot. */
export interface DescribedObject {
  /** `org`: the org described it for the snapshot. `standard-model`: the model of the standard objects the engine ships. */
  readonly by: 'org' | 'standard-model';
  /** The name of the object, as the description writes it. */
  readonly name: string;
  readonly fields: readonly DescribedField[];
}

/** What a view asks a snapshot for: its files, its components, and what is known of its objects beside them. */
export interface SnapshotContents extends SnapshotFiles {
  /** The component with a key, if the snapshot knows it. */
  component(key: ComponentKey): ComponentToShow | null;
  /** The components the snapshot knows that a component contains directly, sorted by key. */
  partsOf(key: ComponentKey): readonly ComponentToShow[];
  /** What is known of an object beside its files, by the name in its key. `null` where nothing is. */
  described(object: string): DescribedObject | null;
}

/**
 * The elements whose text names what the value beside them is of, with the elements such a value stands in: a field of
 * a record, of a field update and of a quick action, a variable, a constant and an input of a flow, what an assignment
 * of a flow sets and what a condition of one compares, a parameter of a named credential, a field, of an object or of
 * a screen, with its default value, and a property of the configuration of a Lightning component, whose name and
 * default value are attributes of its tag. A test holds those of flows and workflow rules against the Salesforce
 * library.
 */
export const NAMED_BY: readonly (readonly [name: string, value: string])[] = [
  ['assignToFieldReference', 'value'],
  ['assignToReference', 'value'],
  ['field', 'literalValue'],
  ['field', 'value'],
  ['fieldReference', 'value'],
  ['fullName', 'defaultValue'],
  ['leftValueReference', 'rightValue'],
  ['name', 'default'],
  ['name', 'defaultValue'],
  ['name', 'value'],
  ['objectFieldName', 'rightValue'],
  ['objectReferencePath', 'rightValue'],
  ['outputFieldApiName', 'value'],
  ['parameterName', 'parameterValue'],
  ['propertyName', 'propertyValue'],
];
/** Elements that name something, and hold no value, also where they stand in a value that is a secret. */
const NAMES: ReadonlySet<string> = new Set(['elementReference']);
const PLAIN_VALUE = /^(?:true|false|[-+]?\d+(?:\.\d+)?)$/i;

/** A text of a file as an answer shows it: masked where its name says that it is a secret and it can be one. */
export const shownText = (value: string, secret: boolean): string =>
  secret && value.trim() !== '' && !PLAIN_VALUE.test(value.trim()) ? REDACTED : value;

/**
 * The names of the elements in an element that hold a secret, by the name that stands beside them. `fullName` is the name
 * of the component the element is, which its file need not say.
 */
const secretsIn = (element: XmlElement, fullName = ''): ReadonlySet<string> =>
  new Set(
    NAMED_BY.filter(([named]) =>
      namesSecret(
        textOf(childOf(element, named)) ??
          element.attributes.find((attribute) => attribute.name === named)?.value.value ??
          (named === 'fullName' ? fullName : ''),
      ),
    ).map(([, value]) => value),
  );

/** What a view can take of a file: an element, or an attribute of the tag of one. */
type Part = XmlElement | XmlAttribute;
/** What a view took of a file. */
interface Taken {
  has(part: Part): boolean;
}
/** The same, for the view that takes. */
interface Taking extends Taken {
  add(part: Part): unknown;
}

/** The name of the text of an element whose tag has attributes. No element can have it. */
const TEXT = '(text)';

/** Whether an attribute of a tag is one of XML Schema: `xsi:nil`, `xsi:type`. */
const ofSchema = ({ namespace, local }: XmlAttribute, name: string): boolean =>
  namespace === XSI_NAMESPACE && local === name;

/** Something other than the white space of XML: a space, a tab and the two characters of a line end. */
const NOT_WHITE_SPACE = /[^ \t\r\n]/;
/** Whether a text says something: whether it holds more than the white space of XML, which a no-break space is not. */
const saysSomething = (text: string): boolean => NOT_WHITE_SPACE.test(text);

/** Whether an element holds a text or elements. */
const holdsSomething = (element: XmlElement): boolean =>
  element.children.length > 0 || saysSomething(element.text?.value ?? '');

/** `xsi:nil` that says that its element is not without a value, which goes without saying. */
const NOT_NIL = /^[ \t\r\n]*(?:false|0)[ \t\r\n]*$/;

/**
 * The attributes of a tag that say something of its element: not a namespace, and not `xsi:nil`, which says that the
 * element has no value and makes that value `null`, or that it has one. An element that says it has none and holds a
 * text or elements all the same says two things that do not go together, and then `xsi:nil` is one more thing its tag
 * says, so that neither is lost. So is an `xsi:nil` that says neither, as one of a value that XML Schema does not know.
 */
const saidInTag = (element: XmlElement): readonly XmlAttribute[] =>
  element.attributes.filter(
    (attribute) =>
      attribute.namespace !== XMLNS_NAMESPACE &&
      (!ofSchema(attribute, 'nil') ||
        (isNil(element) ? holdsSomething(element) : !NOT_NIL.test(attribute.value.value))),
  );

/** Whether an element says a text and nothing else: it holds no element, and its tag says nothing. */
const plain = (element: XmlElement): boolean => element.children.length === 0 && saidInTag(element).length === 0;

/**
 * The text of the one element of a name in an element, where that element says a text and nothing else. It is how a view
 * understands a text, so what an answer puts together of several facts reads each of them this way, and follows a name
 * only where the entry of that name shows it.
 */
export function saidAsText(element: XmlElement, name: string): string | null {
  const [one, second] = childrenOf(element, name);
  return one === undefined || second !== undefined || !plain(one) ? null : textOf(one);
}

/**
 * An element of a file with everything in it but what was `taken`: `null` for a group of which nothing is left. A text
 * whose name says that it is a secret is masked, by the name of its element or by the name that stands beside it, as in
 * a record of a custom metadata type. What such an element holds is masked whole: its text, what its tag says, and the
 * texts of the elements in it. A number, `true` and `false` are no secret.
 */
function elementOf(document: XmlDocument, element: XmlElement, taken: Taken, secret: boolean): ShownElement | null {
  if (taken.has(element)) return null;
  const { line } = document.place(element.start);
  const name = element.local;
  if (element.children.length > 0 || saidInTag(element).length > 0) {
    const elements = elementsOf(document, element, taken, secret || namesSecret(name));
    return elements.length === 0 ? null : { name, line, value: null, elements };
  }
  if (isNil(element)) return { name, line, value: null, elements: [] };
  const value = element.text?.value ?? '';
  return { name, line, value: shownText(value, namesSecret(name) || (secret && !NAMES.has(name))), elements: [] };
}

/**
 * What an element says, without what was `taken`, in two parts: what its tag says by its attributes (`inTag`), and what
 * it holds (`held`), its elements, or its text, under the name `(text)`, where it has no elements. `secret` says that
 * the element is a secret by its name, or the value of something whose name says so, and `secrets` names what in it is.
 */
function partsOf(
  document: XmlDocument,
  element: XmlElement,
  taken: Taken,
  secret: boolean,
  secrets = secretsIn(element),
): { readonly inTag: ShownElement[]; readonly held: ShownElement[] } {
  const masked = (name: string): boolean => namesSecret(name) || ((secret || secrets.has(name)) && !NAMES.has(name));
  const inTag = saidInTag(element)
    .filter((attribute) => !taken.has(attribute))
    .map((attribute): ShownElement => {
      // The type of a value says how to read the value, and is no part of a secret.
      const value = shownText(attribute.value.value, !ofSchema(attribute, 'type') && masked(attribute.name));
      return { name: attribute.name, line: document.place(attribute.start).line, value, elements: [] };
    });
  if (element.children.length === 0) {
    const text = element.text?.value ?? '';
    // The entry of an element whose tag has no attributes says its text as its value, and does not ask here. So this is
    // the text of an element whose tag has attributes, and of one that a view reads as a group or as an entry of a list
    // and that holds a text in the place of elements: its text is not lost.
    if (!saysSomething(text)) return { inTag, held: [] };
    const { line } = document.place(element.start);
    return { inTag, held: [{ name: TEXT, line, value: shownText(text, masked(element.local)), elements: [] }] };
  }
  const held = element.children
    .map((child) => elementOf(document, child, taken, secret || secrets.has(child.local)))
    .filter((child) => child !== null);
  return { inTag, held };
}

/** What an element says, without what was `taken`: what its tag says, then what it holds. */
function elementsOf(
  document: XmlDocument,
  element: XmlElement,
  taken: Taken,
  secret: boolean,
  secrets = secretsIn(element),
): ShownElement[] {
  const { inTag, held } = partsOf(document, element, taken, secret, secrets);
  return [...inTag, ...held];
}

/** The text of an element as a value: `true` or `false` where its name is that of a flag, and the text otherwise. */
const valueOf = (name: string, value: string | null): JsonValue =>
  FLAGS.has(name) && (value === 'true' || value === 'false') ? value === 'true' : value;

const NONE: ReadonlySet<string> = new Set();

/** Elements as values by their names. One that stands more than once is a list, and so is each of `lists`. */
function valuesOf(elements: readonly ShownElement[], lists: ReadonlySet<string>): Record<string, JsonValue> {
  const all = new Map<string, JsonValue[]>();
  for (const { name, value, elements: held } of elements) {
    const list = all.get(name) ?? [];
    list.push(held.length > 0 ? valuesOf(held, lists) : valueOf(name, value));
    all.set(name, list);
  }
  return Object.fromEntries(
    [...all].map(([name, list]) => [name, list.length === 1 && !lists.has(name) ? (list[0] ?? null) : list]),
  );
}

/** The names a component of a type can have in the file of another: its full name, and that without its parent. */
export const namesIn = (name: string): string[] => [name, name.slice(name.indexOf('.') + 1)];

/** A whole number as it is written plainly, so that the number says the same as the text of the file: no `02`. */
const WHOLE_NUMBER = /^(?:0|[1-9]\d{0,8})$/;

/** The name under which an entry has what its file writes under a name that the answer uses for something else. */
const WRITTEN = '(written)';

const saysNothing = (value: JsonValue | undefined): boolean =>
  value === undefined || value === null || (Array.isArray(value) && value.length === 0);

/**
 * The attributes of an entry with what its file writes beside what a view read of it, by the names of the file. A name of
 * the file takes the place of an attribute of that name that says nothing, `null` or an empty list: the view read it by
 * that name and did not understand it, so the answer has it as the file writes it. A name that the view uses for
 * something of its `own`, which it does not read by that name, is never one of the file, and neither is the name of an
 * attribute that says something: what the file writes under such a name stands in `(written)`. So nothing a view says
 * is replaced, and nothing a file says is lost.
 */
export function joined(
  attributes: ShownAttributes,
  written: Readonly<Record<string, JsonValue>>,
  own: ReadonlySet<string> = NONE,
): ShownAttributes {
  const apart: [string, JsonValue][] = [];
  const replaced = new Map<string, JsonValue>();
  const added: [string, JsonValue][] = [];
  for (const [name, value] of Object.entries(written)) {
    if (name === WRITTEN || own.has(name)) apart.push([name, value]);
    else if (!Object.hasOwn(attributes, name)) added.push([name, value]);
    else if (saysNothing(attributes[name])) replaced.set(name, value);
    else apart.push([name, value]);
  }
  // The entries are put together as a list, since a file can write a name that an object treats in a way of its own.
  return Object.fromEntries([
    ...Object.entries(attributes).map(([name, value]): [string, JsonValue] => [name, replaced.get(name) ?? value]),
    ...added,
    ...(apart.length === 0 ? [] : [[WRITTEN, Object.fromEntries(apart)] satisfies [string, JsonValue]]),
  ]);
}

/** What `withRest` takes beside the attributes of an entry. */
interface Beside {
  /** The names that are lists, as for `others`. */
  readonly lists?: ReadonlySet<string>;
  /** The elements that are read in another place, as for `others`. */
  readonly without?: ReadonlySet<string>;
  /** The attributes that say something of the view's own, which no element of their name says. */
  readonly own?: readonly string[];
}

/**
 * Reads single facts out of an element, each by the name of the element that says it. What was read is `taken`, so that
 * `rest` gives everything else the element says. A fact is read only where the file says it once and in a form that is
 * understood, and an element is read as a text only where it says nothing else: its tag has no attribute. Otherwise the
 * fact is `null`, and `rest` has what the file says.
 */
export class Facts {
  readonly document: XmlDocument;
  readonly element: XmlElement;
  private readonly taken: Taking;
  /** Whether the element is the value of something whose name says that it is a secret. */
  private readonly secret: boolean;
  /** The names of the elements in it that hold a secret. */
  private readonly secrets: ReadonlySet<string>;

  /** `fullName` is the name of the component the element is, without that of its parent. */
  constructor(
    document: XmlDocument,
    element: XmlElement,
    fullName = '',
    taken: Taking = new Set<Part>(),
    secret = false,
  ) {
    this.document = document;
    this.element = element;
    this.taken = taken;
    this.secret = secret;
    this.secrets = secretsIn(element, fullName);
  }

  /** The facts of an element in this one. What is read of them is taken here too. */
  of(element: XmlElement): Facts {
    return new Facts(this.document, element, '', this.taken, this.secret || this.secrets.has(element.local));
  }

  /** The facts of the one element of a name. `null` where there is none, or more than one. */
  group(name: string): Facts | null {
    const one = this.once(name);
    return one === null || one.children.length === 0 ? null : this.of(one);
  }

  /**
   * Reads the one element of a name as a whole, or not at all. `read` takes what it understands of the element, and where
   * that is everything the element says that was not taken before, the element is taken. Where the element says more,
   * or stands twice, nothing of it is taken and the result is `null`, so that `rest` has all of it as the file writes
   * it.
   */
  whole<T>(name: string, read: (held: Facts) => T | null): T | null {
    const one = this.once(name);
    return one === null ? null : this.wholeOf(one, this.secret || this.secrets.has(one.local), read);
  }

  /**
   * Reads this element as a whole, or not at all, as `whole` reads an element in it. `read` gives `null` where it does
   * not understand the element, and then nothing of it is taken either.
   */
  wholly<T>(read: (held: Facts) => T | null): T | null {
    return this.wholeOf(this.element, this.secret, read);
  }

  private wholeOf<T>(one: XmlElement, secret: boolean, read: (held: Facts) => T | null): T | null {
    const { taken } = this;
    const tried = new Set<Part>();
    const both: Taking = { has: (part) => tried.has(part) || taken.has(part), add: (part) => tried.add(part) };
    const held = new Facts(this.document, one, '', both, secret);
    const result = read(held);
    if (result === null || held.rest().length > 0) return null;
    // Nothing looks into an element that is taken, so what `read` took of it is not kept.
    taken.add(one);
    return result;
  }

  /** The elements of a name, each with its facts, in the order of the file. */
  each(name: string): Facts[] {
    return childrenOf(this.element, name).map((one) => this.of(one));
  }

  text(name: string): string | null {
    return this.read(name, (value) => shownText(value, this.masks(name)));
  }

  /**
   * The text of the one element of a name as `text` understands it, without its mask. The element is not taken: it
   * stays with what the element says beside what was read of it.
   */
  peek(name: string): string | null {
    return saidAsText(this.element, name);
  }

  /**
   * The text of the one element of a name whatever its tag says, as the analysis reads the name of a component. It is
   * for finding the component an entry is, and the element is not taken.
   */
  raw(name: string): string | null {
    return textOf(this.once(name));
  }

  flag(name: string): boolean | null {
    return this.read(name, (value) => (value === 'true' ? true : value === 'false' ? false : null));
  }

  number(name: string): number | null {
    return this.read(name, (value) => (WHOLE_NUMBER.test(value) ? Number(value) : null));
  }

  /** The text of the one element of a name as the file writes it, with the white space at its ends. */
  written(name: string): string | null {
    const one = this.once(name);
    if (one === null || !plain(one) || textOf(one) === null) return null;
    this.taken.add(one);
    return shownText(one.text?.value ?? '', this.masks(name));
  }

  /** The texts of every element of a name, in the order of the file. None where one of them says more than a text. */
  texts(name: string): string[] {
    const all = childrenOf(this.element, name);
    if (all.some((one) => !plain(one) || isNil(one))) return [];
    return all.map((one) => {
      this.taken.add(one);
      return shownText(textOf(one) ?? '', this.masks(name));
    });
  }

  /**
   * How many characters the text of each element of a name has, as the file writes it. The elements are taken, for a
   * text that is no fact of the component, such as the bytes of an attachment. `null`, with nothing taken, where one
   * of them says more than a text.
   */
  lengths(name: string): number[] | null {
    const all = childrenOf(this.element, name);
    if (all.some((one) => !plain(one) || isNil(one))) return null;
    return all.map((one) => {
      this.taken.add(one);
      return (one.text?.value ?? '').length;
    });
  }

  /**
   * What the element says beside what was read of it, as attributes by the names of its elements: a text, a flag, or
   * the same of an element that holds elements. An element that stands more than once is a list, and so is one of
   * `lists` in any case. The elements `without` names stay with what the element says.
   */
  others(lists = NONE, without = NONE): Record<string, JsonValue> {
    const { inTag, held } = partsOf(this.document, this.element, this.taken, this.secret, this.secrets);
    // `without` names elements. What the tag says is of the entry, also under the name of one of them.
    const others = valuesOf([...inTag, ...held.filter((one) => !without.has(one.name))], lists);
    let left = 0;
    for (const child of this.element.children) {
      if (without.has(child.local)) left += 1;
      else this.taken.add(child);
    }
    for (const attribute of saidInTag(this.element)) this.taken.add(attribute);
    if (left === 0) this.take();
    return others;
  }

  /**
   * The attributes of the entry this element is, with what the element says beside what was read of it, as `joined` puts
   * the two together.
   */
  withRest(attributes: ShownAttributes, { lists = NONE, without = NONE, own = [] }: Beside = {}): ShownAttributes {
    return joined(attributes, this.others(lists, without), new Set(own));
  }

  /** Takes the element as a whole: the answer has what it says in another place. */
  take(): void {
    this.taken.add(this.element);
  }

  /**
   * The value the one element of a name holds for something called `of`, and the type the file gives it, without its
   * prefix: `string` of `xsd:string`. The text is the one of the file with its white space, and `null` where the
   * element says that it has no value.
   */
  value(name: string, of: string): { readonly type: string | null; readonly value: string | null } {
    const one = this.once(name);
    // What its tag says beside its type is not understood, so the element stays with what the file says.
    if (one === null || one.text === null || saidInTag(one).some((attribute) => !ofSchema(attribute, 'type'))) {
      return { type: null, value: null };
    }
    this.taken.add(one);
    const type = attributeOf(one, 'type', XSI_NAMESPACE)?.value.value.trim() ?? '';
    return {
      type: type === '' ? null : type.slice(type.indexOf(':') + 1),
      value: isNil(one) ? null : shownText(one.text.value, namesSecret(of)),
    };
  }

  /** The text of an attribute that the tag of the element has, such as `targets` of a `targetConfig`. */
  attribute(name: string): string | null {
    const one = saidInTag(this.element).find((attribute) => attribute.name === name);
    if (one === undefined) return null;
    this.taken.add(one);
    return shownText(one.value.value, this.masks(name));
  }

  /**
   * The name of the component, which the answer has already: the element that says it is taken without a word, where it
   * says the name and nothing else.
   */
  named(name: string | null): void {
    const one = this.once('fullName');
    if (one === null || name === null || !plain(one)) return;
    if (namesIn(name).includes(textOf(one) ?? '')) this.taken.add(one);
  }

  /** What the element says beside what was read of it. */
  rest(): ShownElement[] {
    return elementsOf(this.document, this.element, this.taken, this.secret, this.secrets);
  }

  get line(): number {
    return this.document.place(this.element.start).line;
  }

  /** Whether the text of an element of a name is masked, by that name or by the one that stands beside it. */
  private masks(name: string): boolean {
    return namesSecret(name) || ((this.secret || this.secrets.has(name)) && !NAMES.has(name));
  }

  private once(name: string): XmlElement | null {
    const [one, second] = childrenOf(this.element, name);
    return one === undefined || second !== undefined ? null : one;
  }

  private read<T>(name: string, understood: (value: string) => T | null): T | null {
    const one = this.once(name);
    // An element whose tag says something says more than a text, and is not understood as one.
    const value = one === null || !plain(one) ? null : textOf(one);
    const fact = value === null ? null : understood(value);
    if (one !== null && fact !== null) this.taken.add(one);
    return fact;
  }
}

/**
 * The facts of a file of metadata that says nothing. A view reads them where the file of a component cannot be read
 * and its other files can, so that it has the attributes of its type all the same, each saying nothing.
 */
export function noFacts(): Facts {
  const { document } = readXml(new TextEncoder().encode('<nothing/>'));
  if (document === null) throw new EngineError('INTERNAL', 'An element that says nothing cannot be read.');
  return new Facts(document, document.root);
}

/** The sentence for files of a component that hold `(hidden)` in the place of their content. The first is named. */
export function hiddenFiles(hidden: readonly string[]): string {
  const [first = ''] = hidden;
  const which = hidden.length === 1 ? first : `${first} and ${String(hidden.length - 1)} more`;
  return `Salesforce hides the content of its files, as it does for a managed package: ${which} ${hidden.length === 1 ? 'holds' : 'hold'} "${HIDDEN_CODE}" and nothing else.`;
}

/** Finds the element of a component, or says why it cannot be read. */
export type OpenComponent = (component: ComponentToShow) => { readonly facts: Facts } | { readonly notShown: NotShown };

/** A part of a component that has a file of its own, and that file cannot be read. */
export interface UnreadPart {
  readonly name: string;
  readonly message: string;
}
/** What is not shown of a component where parts of it cannot be read. */
export function partsNotRead(failed: readonly UnreadPart[]): NotShown | null {
  const [first] = failed;
  if (first === undefined) return null;
  const more = failed.length === 1 ? 'One of its parts' : `${String(failed.length)} of its parts`;
  const names = failed.slice(0, 5).map((one) => one.name);
  const named = `${names.join(', ')}${failed.length > names.length ? ' and others' : ''}`;
  return { reason: 'not-read', message: `${more} cannot be read: ${named}. The first: ${first.message}` };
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
  if (readText(bytes).document?.text.trim() === HIDDEN_CODE) {
    return { notShown: { reason: 'code-hidden', message: hiddenFiles([path]) } };
  }
  if (!path.endsWith('.xml') && !STARTS_AS_XML.test(new TextDecoder().decode(bytes.subarray(0, 200)))) {
    return { notShown: { reason: 'not-read', message: `${path} is not XML, so what it holds is not shown.` } };
  }
  const place = issue.place === null ? '' : `, line ${String(issue.place.line)}`;
  return { notShown: { reason: 'not-read', message: `${path}${place}: ${issue.message}` } };
}
