/**
 * What a file means, and where two files differ in what they mean (decision records 0103 and 0113).
 *
 * An org rewrites the files it hands out. It adds elements with the value Salesforce writes where a file gives none,
 * writes characters as references, drops the line end at the end of a class, and may write elements in another
 * order. Compared byte for byte, almost every file of an object would differ from its repository. So a file is read
 * for what it means:
 *
 * - A file of Apex, JavaScript, markup or a style, known by its ending, is text in UTF-8, with every line end one LF,
 *   and without the line ends at its end.
 * - A file of metadata is XML, read with the reader of the engine (record 0039): a file of the source format, which
 *   ends with `-meta.xml`, or one whose first element is of the namespace of the Metadata API, as the files of the
 *   format of the Metadata API (`.object`) are. A text is what XML means by it, without the white space at its ends.
 *   Comments, the declarations of namespaces and the namespace of an element mean nothing.
 * - Elements of different names stand in the order Salesforce writes them, which means nothing. The elements of one
 *   name below one element are a list, which is in order unless the table says that Salesforce does not keep it
 *   (`SETS` of `defaults.ts`). An entry of a list is matched by its name, the text of its `fullName` or `name`, or of
 *   the element the line of a set names, where every entry has one; else by what it holds.
 * - An element that holds what Salesforce writes where a file gives nothing (`DEFAULTS` of `defaults.ts`) means the
 *   same as no element, and so does an element that holds only such elements. Where one line says that the elements of
 *   both sides hold what Salesforce works out itself, such as the place of an element of a flow that is laid out
 *   automatically, they differ only where the table explains it.
 * - An entry of a list of permissions that one side has and the other not, and that names a component the other side
 *   does not define, is a difference the table explains (`OUTSIDE`, decision record 0117): a side writes an entry for
 *   each component it was read with.
 * - A formula (`FORMULAS`) means its tokens, without comments and white space and with names in any case. One that
 *   the reader of formulas cannot read is its text.
 * - Any other file, such as the content of a static resource or a document, is its bytes, and so is a file of text
 *   that is not UTF-8 and a file of metadata that the reader refuses.
 *
 * A difference says where it is, how the second file differs from the first, both values, and whether a line of the
 * table explains it. An element that one side does not have, and that no line of the table knows, may be a default
 * the table does not know yet, and the difference says so.
 */
import { parseFormula } from '../extraction/formula.ts';
import { readText, readXml, XMLNS_NAMESPACE, XSI_NAMESPACE, type XmlElement } from '../extraction/xml.ts';
import { formulaFor, linesFor, outsideFor, PARTS, setFor, type DefaultLine, type DefaultValue } from './defaults.ts';

/** An element of a file of XML, as a comparison reads it. */
interface MeaningElement {
  /** The name without its prefix. */
  readonly name: string;
  /** The attributes, sorted by name, without the declarations of namespaces. `xsi:nil` keeps its prefix. */
  readonly attributes: readonly { readonly name: string; readonly value: string }[];
  /** The text of an element without child elements, without the white space at its ends. `null` for one with them. */
  readonly text: string | null;
  readonly children: readonly MeaningElement[];
}

/** What a file means. */
export type FileMeaning =
  | { readonly form: 'xml'; readonly root: MeaningElement }
  | { readonly form: 'text'; readonly text: string }
  | { readonly form: 'bytes'; readonly bytes: Uint8Array };

/** What a comparison may need to know of a side beside the file. */
export interface SideContext {
  /**
   * The values of a picklist, by the name a record type gives it, as this side defines the field: those a record
   * type can make available. `null` where this side does not define it. Not given: the side cannot say.
   */
  picklistValues?(picklist: string): readonly string[] | null;
  /**
   * True if this side defines the component of a type and a full name: with files of its own, or with an entry in the
   * file of another. Not given: every component counts as defined.
   */
  readonly defines?: ((type: string, fullName: string) => boolean) | undefined;
  /**
   * True where this side was read from an org or a sandbox, which writes an entry of a list of permissions for each
   * component it was read with (decision record 0117). Only such an entry is explained where the other side, a
   * repository, does not define what it names: a repository writes an entry because it means it, as a grant of a
   * component it adds, and another org would have written one too, had it held the component (decision record 0132).
   */
  readonly fromOrg?: boolean | undefined;
}

/** What a side knows while an element of it is compared: what it knows beside the file, and the component. */
interface SideState {
  readonly context: SideContext | undefined;
  /** The element of the component the compared element is of: the root of the file, or the entry of a part. */
  readonly component: MeaningElement | undefined;
}

/** The two sides of a comparison, while an element is compared. */
interface States {
  readonly first: SideState;
  readonly second: SideState;
}

/** The state of a side at an element: an element at the top of its component is the component. */
const stateAt = (side: SideState, element: MeaningElement, place: Place): SideState =>
  place.path.length === 0 ? { ...side, component: element } : side;

/** Where two files differ in what they mean. */
export interface Difference {
  /**
   * The type of the component the element is of: that of the file, or that of the part of it the element is in.
   * Empty where neither file is read as XML.
   */
  readonly type: string;
  /**
   * The names of the elements from the root of the file down, joined by `/`. An entry of a list has its name in
   * brackets where every entry of the list has one (`fields[Amount__c]/label`). Else it has its place in the list from
   * 1, in the first file, or in the second where only the second has it, unless the list has at most one entry in
   * each file. Empty for the whole file.
   */
  readonly at: string;
  /** `at` without what stands in brackets. */
  readonly element: string;
  /**
   * How the second file differs from the first: it has the element and the first has not (`added`), the other way
   * round (`removed`), both have it with other values (`changed`), or both have the entries of a list in another
   * order (`order`).
   */
  readonly change: 'added' | 'removed' | 'changed' | 'order';
  /** The value in the first file: the text of an element, or the element as XML without white space between elements. */
  readonly first: string | null;
  readonly second: string | null;
  /** The line of the table that says the side that has the element holds only what Salesforce writes for it. */
  readonly explained: DefaultLine | null;
  /**
   * True where only one side has the element, no line of the table knows it or every element in it, and it is no
   * entry of a list that names its entries by their `fullName` or `name`, which is a component or a part of its own:
   * it may be a default all the same. True too where a line needs to know what the side does not define.
   */
  readonly mayBeDefault: boolean;
}

const XML_SPACE = /^[ \t\r\n]+|[ \t\r\n]+$/g;
const LINE_ENDS_AT_END = /\n+$/;

function elementMeaning(element: XmlElement): MeaningElement {
  const attributes = element.attributes
    .filter((attribute) => attribute.namespace !== XMLNS_NAMESPACE)
    .map((attribute) => ({
      name:
        attribute.namespace === null
          ? attribute.local
          : attribute.namespace === XSI_NAMESPACE
            ? `xsi:${attribute.local}`
            : `{${attribute.namespace}}${attribute.local}`,
      value: attribute.value.value,
    }))
    .sort((one, other) => (one.name < other.name ? -1 : one.name > other.name ? 1 : 0));
  return {
    name: element.local,
    attributes,
    text: element.text === null ? null : element.text.value.replace(XML_SPACE, ''),
    children: element.children.map(elementMeaning),
  };
}

/**
 * The endings of the files that are compared as text: Apex, JavaScript, the markup of components and pages, styles,
 * and the body of an email template.
 */
const TEXT_ENDINGS = /\.(?:app|auradoc|cls|cmp|component|css|design|email|evt|html|intf|js|page|svg|tokens|trigger)$/;

/** The namespace of the elements of the Metadata API. */
const METADATA_NAMESPACE = 'http://soap.sforce.com/2006/04/metadata';

/**
 * What a file means. A file of the endings that are text is text. A file of metadata is XML: one of the source
 * format, which ends with `-meta.xml`, or one whose first element is of the namespace of the Metadata API, as those of
 * the format of the Metadata API (`.object`) are. Any other file is its bytes, and so is a file the reader refuses.
 */
export function fileMeaning(path: string, bytes: Uint8Array): FileMeaning {
  if (TEXT_ENDINGS.test(path)) {
    const { document } = readText(bytes);
    if (document === null) return { form: 'bytes', bytes };
    return { form: 'text', text: document.text.replace(/\r\n?/g, '\n').replace(LINE_ENDS_AT_END, '') };
  }
  const { document } = readXml(bytes);
  if (document !== null && (path.endsWith('-meta.xml') || document.root.namespace === METADATA_NAMESPACE)) {
    return { form: 'xml', root: elementMeaning(document.root) };
  }
  return { form: 'bytes', bytes };
}

/** Where an element stands: the type of its component, and the names from the element of the component down. */
interface Place {
  readonly type: string;
  readonly path: readonly string[];
  readonly at: string;
  readonly element: string;
}

const joined = (parent: string, name: string): string => (parent === '' ? name : `${parent}/${name}`);

/** The place of the elements of a name below an element. A part of a file has the type of the part. */
function below(place: Place, name: string): Place {
  const parts = place.path.length === 0 && Object.hasOwn(PARTS, place.type) ? PARTS[place.type] : undefined;
  const part = parts !== undefined && Object.hasOwn(parts, name) ? parts[name] : undefined;
  return {
    type: part ?? place.type,
    path: part === undefined ? [...place.path, name] : [],
    at: joined(place.at, name),
    element: joined(place.element, name),
  };
}

const childNamed = (element: MeaningElement, name: string): MeaningElement | undefined =>
  element.children.find((child) => child.name === name);
const isLeaf = (element: MeaningElement): boolean => element.text !== null;
const plain = (element: MeaningElement): boolean => element.attributes.length === 0;
// XML Schema takes away the white space of XML around the value, and no other kind of space.
const nil = (element: MeaningElement): boolean =>
  element.attributes.some(
    (attribute) => attribute.name === 'xsi:nil' && /^[ \t\r\n]*(?:true|1)[ \t\r\n]*$/.test(attribute.value),
  );

/** What the component is, by the conditions of the lines `anyWhere`. */
const IS: Readonly<Record<'autoLayout' | 'formula', (component: MeaningElement) => boolean>> = {
  // The flow builder writes how it lays a flow out as a value of the flow.
  autoLayout: (component) =>
    component.children.some(
      (child) =>
        child.name === 'processMetadataValues' &&
        childNamed(child, 'name')?.text === 'CanvasMode' &&
        childNamed(childNamed(child, 'value') ?? child, 'stringValue')?.text === 'AUTO_LAYOUT_CANVAS',
    ),
  formula: (component) => {
    const formula = childNamed(component, 'formula')?.text;
    return formula !== undefined && formula !== null && formula !== '';
  },
};

/** Whether an element holds a default value: `true`, `false`, or `null` where the side cannot say. */
function holds(
  value: DefaultValue,
  element: MeaningElement,
  siblings: readonly MeaningElement[],
  side: SideState,
): boolean | null {
  if ('text' in value) return plain(element) && element.text === value.text;
  if ('empty' in value) return plain(element) && element.text === '';
  if ('sameAs' in value) {
    const other = siblings.find((sibling) => sibling.name === value.sameAs);
    return plain(element) && element.text !== null && other?.text === element.text;
  }
  if ('after' in value) {
    const other = siblings.find((sibling) => sibling.name === value.after)?.text ?? null;
    const text = other !== null && Object.hasOwn(value.texts, other) ? value.texts[other] : value.otherwise;
    return plain(element) && element.text === text;
  }
  if ('with' in value) {
    if (!plain(element) || isLeaf(element)) return false;
    // Each element of the entry stands once: an entry with a second `value` holds more than the default.
    const names = element.children.map((child) => child.name);
    if (new Set(names).size !== names.length || !names.every((name) => value.only.includes(name))) return false;
    return Object.entries(value.with).every(([name, text]) => {
      const child = childNamed(element, name);
      if (child === undefined) return false;
      return text === null
        ? nil(child) && (child.text === '' || child.text === null)
        : plain(child) && child.text === text;
    });
  }
  if ('nothing' in value) {
    if (!plain(element) || isLeaf(element)) return false;
    const names = element.children.map((child) => child.name);
    const key = childNamed(element, value.key);
    if (new Set(names).size !== names.length || key === undefined || !plain(key) || !key.text) return false;
    return element.children.every((child) => child === key || (plain(child) && child.text === 'false'));
  }
  if ('anyWhere' in value) {
    return plain(element) && isLeaf(element) && side.component !== undefined && IS[value.anyWhere](side.component);
  }
  // A line of `OUTSIDE` says nothing of an entry alone: the comparison of the list checks it.
  if ('names' in value) return false;
  // `everyValue`: the entry of a record type for a picklist it does not name.
  const picklist = childNamed(element, 'picklist')?.text;
  if (!plain(element) || isLeaf(element) || picklist === undefined || picklist === null) return false;
  const values: string[] = [];
  for (const child of element.children) {
    if (child.name === 'picklist') continue;
    if (child.name !== 'values' || !child.children.every((one) => one.name === 'fullName' || one.name === 'default')) {
      return false;
    }
    const name = childNamed(child, 'fullName')?.text;
    if (name === undefined || name === null || childNamed(child, 'default')?.text === 'true') return false;
    // A record type writes some characters of a value with `%`, as an address does.
    values.push(decoded(name));
  }
  const defined = side.context?.picklistValues?.(picklist) ?? null;
  if (defined === null) return null;
  return values.length === defined.length && [...values].sort().join('\n') === [...defined].sort().join('\n');
}

/** A text with `%` and two hexadecimal digits for some characters, as it is meant, or as it is if it is no such text. */
function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * The line of the table that says an element holds what Salesforce writes where a file gives nothing, or of an
 * element whose every child does. `undefined` where the side cannot say, because it does not define what the line
 * needs.
 */
function defaultOf(
  element: MeaningElement,
  place: Place,
  siblings: readonly MeaningElement[],
  side: SideState,
): DefaultLine | null | undefined {
  let unknown = false;
  for (const line of linesFor(place.type, place.path)) {
    const said = holds(line.value, element, siblings, side);
    if (said === true) return line;
    if (said === null) unknown = true;
  }
  if (unknown) return undefined;
  if (isLeaf(element) || element.children.length === 0 || !plain(element) || place.path.length === 0) return null;
  let first: DefaultLine | null = null;
  for (const child of element.children) {
    const at = below(place, child.name);
    const line = defaultOf(child, at, element.children, stateAt(side, child, at));
    if (line === null || line === undefined) return null;
    first ??= line;
  }
  return first;
}

/** The element without what holds only defaults, or `null` if it holds only defaults itself. */
function withoutDefaults(
  element: MeaningElement,
  place: Place,
  siblings: readonly MeaningElement[],
  side: SideState,
): MeaningElement | null {
  if (place.path.length > 0 && defaultOf(element, place, siblings, side)) return null;
  if (isLeaf(element)) return element;
  const state = stateAt(side, element, place);
  const children = element.children.flatMap((child) => {
    const kept = withoutDefaults(child, below(place, child.name), element.children, state);
    return kept === null ? [] : [kept];
  });
  return { ...element, children };
}

const escaped = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * An element as XML without white space between elements, its children by their names, and the entries of a set in
 * the order of their forms: two elements that mean the same have the same form.
 */
function formOf(element: MeaningElement, place: Place): string {
  const attributes = element.attributes.map(
    ({ name, value }) => ` ${name}="${escaped(value).replace(/"/g, '&quot;')}"`,
  );
  const open = `<${element.name}${attributes.join('')}>`;
  if (element.text !== null) return `${open}${escaped(element.text)}</${element.name}>`;
  const names = [...new Set(element.children.map((child) => child.name))].sort();
  const inner = names.flatMap((name) => {
    const at = below(place, name);
    const forms = element.children.filter((child) => child.name === name).map((child) => formOf(child, at));
    return setFor(at.type, at.path) === undefined ? forms : forms.sort();
  });
  return `${open}${inner.join('')}</${element.name}>`;
}

/** The two sides of a comparison, each with what it knows beside the file. */
export interface Sides {
  readonly first?: SideContext | undefined;
  readonly second?: SideContext | undefined;
}

const statesOf = (sides: Sides): States => ({
  first: { context: sides.first, component: undefined },
  second: { context: sides.second, component: undefined },
});

/**
 * A difference in an element that only one side has. `explained` is the line of the table that explains it, `null`
 * where none does, and `undefined` where the side cannot say. An entry that a list names by its `fullName` or `name`
 * (`named`) is no default, and an element that no line knows, or that holds one no line knows, may be one.
 */
function oneSided(
  place: Place,
  at: string,
  change: 'added' | 'removed',
  element: MeaningElement,
  explained: DefaultLine | null | undefined,
  named = false,
): Difference {
  const value = isLeaf(element) && plain(element) ? element.text : formOf(element, place);
  return {
    type: place.type,
    at,
    element: place.element,
    change,
    first: change === 'removed' ? value : null,
    second: change === 'added' ? value : null,
    explained: explained ?? null,
    mayBeDefault: explained === undefined || (explained === null && !named && !known(element, place)),
  };
}

/** True if a line of the table knows the element, or every element in it. */
function known(element: MeaningElement, place: Place): boolean {
  if (linesFor(place.type, place.path).length > 0) return true;
  if (isLeaf(element) || element.children.length === 0) return false;
  return element.children.every((child) => known(child, below(place, child.name)));
}

/** The name of an entry of a list: the text of its key element, where it has one. */
function nameOf(element: MeaningElement, key: string | undefined): string | null {
  const names = key === undefined ? ['fullName', 'name'] : [key];
  for (const name of names) {
    const child = childNamed(element, name);
    if (child?.text !== null && child?.text !== undefined && child.text !== '') return child.text;
  }
  return null;
}

/** The names of the entries of two lists, if every entry has one and no name stands twice in a list. */
function namesOf(
  first: readonly MeaningElement[],
  second: readonly MeaningElement[],
  key: string | undefined,
): { readonly first: Named[]; readonly second: Named[] } | null {
  const named = (list: readonly MeaningElement[]): Named[] | null => {
    const entries: Named[] = [];
    for (const entry of list) {
      const name = nameOf(entry, key);
      if (name === null) return null;
      entries.push({ name, entry });
    }
    return new Set(entries.map((one) => one.name)).size === entries.length ? entries : null;
  };
  const one = named(first);
  const other = named(second);
  return one === null || other === null ? null : { first: one, second: other };
}

/** An entry of a list with its name. */
interface Named {
  readonly name: string;
  readonly entry: MeaningElement;
}

/** Whether the entries both lists hold stand in the same order in both. */
function sameOrder(first: readonly string[], second: readonly string[]): boolean {
  const shared = new Set(second);
  const inFirst = first.filter((one) => shared.has(one));
  const held = new Set(inFirst);
  const inSecond = second.filter((one) => held.has(one));
  return inFirst.every((one, index) => one === inSecond[index]);
}

function compareLists(
  first: readonly MeaningElement[],
  second: readonly MeaningElement[],
  place: Place,
  parents: { readonly first: MeaningElement; readonly second: MeaningElement },
  sides: States,
  out: Difference[],
): void {
  const lines = new Map<MeaningElement, DefaultLine | null | undefined>();
  const lineOf = (entry: MeaningElement, side: 'first' | 'second'): DefaultLine | null | undefined => {
    if (!lines.has(entry)) {
      lines.set(entry, defaultOf(entry, place, parents[side].children, stateAt(sides[side], entry, place)));
    }
    return lines.get(entry);
  };
  // An entry of a list of permissions that only a side read from an org holds says nothing the comparison can hold
  // against the other, where it names a component the other side does not define and the other side has no entry for.
  // Only a repository cannot say anything of a component it does not hold: another org would have written an entry,
  // had it held the component (decision record 0132).
  const outside = outsideFor(place.type, place.path);
  const namesIn = (list: readonly MeaningElement[], key: string): Set<string | null | undefined> =>
    new Set(list.map((entry) => childNamed(entry, key)?.text));
  const entryNames =
    outside === undefined
      ? null
      : { first: namesIn(first, outside.value.key), second: namesIn(second, outside.value.key) };
  const explain = (entry: MeaningElement, side: 'first' | 'second'): DefaultLine | null | undefined => {
    const line = lineOf(entry, side);
    const other = side === 'first' ? 'second' : 'first';
    if (
      line ||
      outside === undefined ||
      entryNames === null ||
      sides[side].context?.fromOrg !== true ||
      sides[other].context?.fromOrg === true
    ) {
      return line;
    }
    const name = childNamed(entry, outside.value.key)?.text;
    const defines = sides[other].context?.defines;
    if (!name || entryNames[other].has(name) || defines === undefined || defines(outside.value.names, name)) {
      return line;
    }
    return outside;
  };
  const set = setFor(place.type, place.path);
  const [one, other] = [first[0], second[0]];
  if (
    first.length === 1 &&
    second.length === 1 &&
    one !== undefined &&
    other !== undefined &&
    namesOf(first, second, set?.key) === null
  ) {
    // One element without a name on each side is compared with the other, unless both hold only defaults.
    const line = lineOf(one, 'first');
    const both = line && lineOf(other, 'second');
    if (!both) compareElements(one, other, place, place.at, parents, sides, out);
    else if (formOf(one, place) !== formOf(other, place)) {
      if (isLeaf(one) && isLeaf(other) && line === both) {
        // One line says that both texts are what Salesforce writes, such as the place of an element of a flow that is
        // laid out automatically.
        out.push({ ...changedAt(place, place.at, one.text, other.text), explained: line });
      } else {
        out.push(oneSided(place, place.at, 'removed', one, line));
        out.push(oneSided(place, place.at, 'added', other, both));
      }
    }
    return;
  }
  // What only a default stands for is left out of both lists, and an entry that one side has and not the other is a
  // difference the table explains. The entries that are kept keep their places in the lists of the files.
  const kept = { first: [] as Indexed[], second: [] as Indexed[] };
  const dropped = { first: new Map<string, MeaningElement[]>(), second: new Map<string, MeaningElement[]>() };
  for (const side of ['first', 'second'] as const) {
    (side === 'first' ? first : second).forEach((entry, index) => {
      if (!lineOf(entry, side)) {
        kept[side].push({ entry, index });
        return;
      }
      const form = formOf(entry, place);
      dropped[side].set(form, [...(dropped[side].get(form) ?? []), entry]);
    });
  }
  // Such an entry is placed by its name where the list names its entries, as an entry of permissions is.
  const atOf = (entry: MeaningElement): string => {
    const name = set?.key === undefined ? null : nameOf(entry, set.key);
    return name === null ? place.at : `${place.at}[${name}]`;
  };
  for (const [form, entries] of dropped.first) {
    const matched = dropped.second.get(form)?.length ?? 0;
    for (const entry of entries.slice(matched)) {
      out.push(oneSided(place, atOf(entry), 'removed', entry, lines.get(entry)));
    }
  }
  for (const [form, entries] of dropped.second) {
    const matched = dropped.first.get(form)?.length ?? 0;
    for (const entry of entries.slice(matched)) {
      out.push(oneSided(place, atOf(entry), 'added', entry, lines.get(entry)));
    }
  }

  const entries = (side: 'first' | 'second'): MeaningElement[] => kept[side].map(({ entry }) => entry);
  const named = namesOf(entries('first'), entries('second'), set?.key);
  if (named !== null) {
    // A name of `fullName` or `name` names a component or a part, which Salesforce does not write for a file.
    const ownName = set?.key === undefined;
    const inSecond = new Map(named.second.map((entry) => [entry.name, entry.entry]));
    for (const { name, entry } of named.first) {
      const match = inSecond.get(name);
      const at = `${place.at}[${name}]`;
      if (match === undefined) out.push(oneSided(place, at, 'removed', entry, explain(entry, 'first'), ownName));
      else compareElements(entry, match, place, at, parents, sides, out);
    }
    const inFirst = new Set(named.first.map((entry) => entry.name));
    for (const { name, entry } of named.second) {
      if (!inFirst.has(name)) {
        out.push(oneSided(place, `${place.at}[${name}]`, 'added', entry, explain(entry, 'second'), ownName));
      }
    }
    const names = (list: readonly { readonly name: string }[]): string[] => list.map((entry) => entry.name);
    if (set === undefined && !sameOrder(names(named.first), names(named.second))) out.push(orderOf(place));
    return;
  }

  // Entries without names are matched by what they mean. Those left over are held against each other in their order.
  const entriesOf = (side: 'first' | 'second'): Entry[] =>
    kept[side].map(({ entry, index }) => {
      const without = withoutDefaults(entry, place, parents[side].children, stateAt(sides[side], entry, place));
      return { entry, index, form: without === null ? '' : formOf(without, place) };
    });
  const free = new Map<string, Entry[]>();
  for (const entry of entriesOf('second')) free.set(entry.form, [...(free.get(entry.form) ?? []), entry]);
  const pairs: (readonly [Entry, Entry])[] = [];
  const leftFirst: Entry[] = [];
  for (const entry of entriesOf('first')) {
    const match = free.get(entry.form)?.shift();
    if (match === undefined) leftFirst.push(entry);
    else pairs.push([entry, match]);
  }
  const leftSecond = [...free.values()].flat().sort((entry, next) => entry.index - next.index);
  leftFirst.forEach((entry, n) => {
    const match = leftSecond[n];
    if (match !== undefined) pairs.push([entry, match]);
  });
  pairs.sort(([entry], [next]) => entry.index - next.index);
  const alone = first.length <= 1 && second.length <= 1;
  const at = (entry: Entry): string => (alone ? place.at : `${place.at}[${String(entry.index + 1)}]`);
  // A pair that means the same may still differ by defaults, which the table explains.
  for (const [entry, match] of pairs) {
    if (formOf(entry.entry, place) !== formOf(match.entry, place)) {
      compareElements(entry.entry, match.entry, place, at(entry), parents, sides, out);
    }
  }
  for (const entry of leftFirst.slice(leftSecond.length)) {
    out.push(oneSided(place, at(entry), 'removed', entry.entry, explain(entry.entry, 'first')));
  }
  for (const entry of leftSecond.slice(leftFirst.length)) {
    out.push(oneSided(place, at(entry), 'added', entry.entry, explain(entry.entry, 'second')));
  }
  const order = pairs.map(([, match]) => match.index);
  if (set === undefined && order.some((index, n) => n > 0 && index < (order[n - 1] ?? index))) {
    out.push(orderOf(place));
  }
}

/** An entry of a list with its place in the list of its file. */
interface Indexed {
  readonly entry: MeaningElement;
  readonly index: number;
}

/** An entry of a list without names, with its place in the list of its file and its form without defaults. */
interface Entry extends Indexed {
  readonly form: string;
}

const orderOf = (place: Place): Difference => ({
  type: place.type,
  at: place.at,
  element: place.element,
  change: 'order',
  first: null,
  second: null,
  explained: null,
  mayBeDefault: false,
});

/** A difference of an element both sides have with other values, which no line explains. */
const changedAt = (place: Place, at: string, first: string | null, second: string | null): Difference => ({
  type: place.type,
  at,
  element: place.element,
  change: 'changed',
  first,
  second,
  explained: null,
  mayBeDefault: false,
});

/**
 * A formula as its tokens, without comments and white space, with every name in lower case, as Salesforce reads a name
 * in any case. `null` where the formula cannot be read: then its text is compared.
 */
function formulaForm(text: string, writing: 'field' | 'flow'): string | null {
  const parsed = parseFormula(text, { mergeFields: writing === 'flow' });
  if (parsed.problem !== null) return null;
  return parsed.tokens
    .map((token) => {
      // A name in a merge field of a flow is another token than the same name written bare.
      if (token.kind === 'name') return `${token.mergeField === true ? 'f' : 'n'}${token.text.toLowerCase()}`;
      if (token.kind === 'text') return `t${token.value}`;
      if (token.kind === 'mark') return `m${token.text}`;
      return `d${text.slice(token.start, token.end)}`;
    })
    .join('\u0000');
}

/** True if two texts of an element that holds a formula are the same formula (decision record 0117). */
function sameFormula(place: Place, first: string, second: string): boolean {
  const writing = formulaFor(place.type, place.path);
  if (writing === undefined) return false;
  const form = formulaForm(first, writing);
  return form !== null && form === formulaForm(second, writing);
}

function compareElements(
  first: MeaningElement,
  second: MeaningElement,
  place: Place,
  at: string,
  parents: { readonly first: MeaningElement; readonly second: MeaningElement },
  states: States,
  out: Difference[],
): void {
  // At the top of a component, each side knows its component.
  const sides =
    place.path.length === 0
      ? { first: stateAt(states.first, first, place), second: stateAt(states.second, second, place) }
      : states;
  const attributes = (element: MeaningElement): string =>
    element.attributes.map(({ name, value }) => `${name}=${value}`).join('\n');
  if (isLeaf(first) && isLeaf(second) && attributes(first) === attributes(second)) {
    if (first.text !== second.text && !sameFormula(place, first.text ?? '', second.text ?? '')) {
      out.push(changedAt(place, at, first.text, second.text));
    }
    return;
  }
  if (isLeaf(first) || isLeaf(second) || attributes(first) !== attributes(second)) {
    const one = withoutDefaults(first, place, parents.first.children, sides.first);
    const other = withoutDefaults(second, place, parents.second.children, sides.second);
    const form = (element: MeaningElement | null): string => (element === null ? '' : formOf(element, place));
    if (form(one) !== form(other)) out.push(changedAt(place, at, formOf(first, place), formOf(second, place)));
    return;
  }
  const names = [...new Set([...first.children, ...second.children].map((child) => child.name))].sort();
  for (const name of names) {
    const inner = below({ ...place, at }, name);
    compareLists(
      first.children.filter((child) => child.name === name),
      second.children.filter((child) => child.name === name),
      inner,
      { first, second },
      sides,
      out,
    );
  }
}

/**
 * Where two files differ in what they mean, the second held against the first, in the order of the elements.
 * `sides` says what each side knows beside the file, which a record type and a list of permissions need.
 */
export function compareFiles(first: FileMeaning, second: FileMeaning, sides: Sides = {}): Difference[] {
  const valueOf = (meaning: FileMeaning): string | null =>
    meaning.form === 'xml'
      ? formOf(meaning.root, rootPlace(meaning.root))
      : meaning.form === 'text'
        ? meaning.text
        : null;
  const whole: Difference = {
    type: first.form === 'xml' ? first.root.name : second.form === 'xml' ? second.root.name : '',
    at: '',
    element: '',
    change: 'changed',
    first: valueOf(first),
    second: valueOf(second),
    explained: null,
    mayBeDefault: false,
  };
  if (first.form === 'xml' && second.form === 'xml' && first.root.name === second.root.name) {
    const out: Difference[] = [];
    const parents = { first: first.root, second: second.root };
    compareElements(first.root, second.root, rootPlace(first.root), '', parents, statesOf(sides), out);
    return out;
  }
  if (first.form === 'text' && second.form === 'text' && first.text === second.text) return [];
  if (first.form === 'bytes' && second.form === 'bytes' && Buffer.compare(first.bytes, second.bytes) === 0) return [];
  return [whole];
}

const rootPlace = (element: MeaningElement): Place => ({ type: element.name, path: [], at: '', element: '' });

/** The file without the elements of its root that hold parts of its component, which are compared on their own. */
export function withoutParts(meaning: FileMeaning, elements: ReadonlySet<string>): FileMeaning {
  if (meaning.form !== 'xml' || elements.size === 0) return meaning;
  const children = meaning.root.children.filter((child) => !elements.has(child.name));
  return { form: 'xml', root: { ...meaning.root, children } };
}

/** Where a part stands in the file of its component, such as a label in the file of the labels. */
interface PartOf {
  /** The name of the elements of the file that hold the parts of its type, such as `labels`. */
  readonly element: string;
  /** The name of the element inside one of them that holds the name of the part. */
  readonly nameElement: string;
  /**
   * The names the part may have there, the first one the file holds is taken: its full name, and that without the
   * name of its component, which the file of a rule of workflow does not repeat.
   */
  readonly names: readonly string[];
}

/** What a side has of a part: the file of its component with where the part stands in it, or a file of its own. */
export interface PartFile {
  readonly meaning: FileMeaning;
  /** Where the part stands in the file. Not given where the file is the part. */
  readonly part?: PartOf | undefined;
}

/** The entry of a part in a file, with the root of the file and the place of the entry. */
interface Located {
  readonly entry: MeaningElement;
  readonly root: MeaningElement;
  readonly place: Place;
  readonly at: string;
}

/** The entries of the parts of a file, by the element that holds them and the element of their name, then by name. */
const entriesOfFiles = new WeakMap<MeaningElement, Map<string, Map<string, MeaningElement>>>();

/** The entries of a file that hold parts of one type, by their names. A name that stands twice keeps its first. */
function entriesOf(root: MeaningElement, part: PartOf): ReadonlyMap<string, MeaningElement> {
  let byElement = entriesOfFiles.get(root);
  if (byElement === undefined) entriesOfFiles.set(root, (byElement = new Map<string, Map<string, MeaningElement>>()));
  const of = `${part.element}\n${part.nameElement}`;
  let entries = byElement.get(of);
  if (entries === undefined) {
    entries = new Map<string, MeaningElement>();
    for (const child of root.children) {
      if (child.name !== part.element) continue;
      const name = childNamed(child, part.nameElement)?.text;
      if (name !== undefined && name !== null && !entries.has(name)) entries.set(name, child);
    }
    byElement.set(of, entries);
  }
  return entries;
}

/** Where a side has a part: its entry in the file of its component, or the root of its own file. `null`: nowhere. */
function located(file: PartFile): Located | null {
  if (file.meaning.form !== 'xml') return null;
  const { root } = file.meaning;
  if (file.part === undefined) return { entry: root, root, place: rootPlace(root), at: '' };
  const entries = entriesOf(root, file.part);
  for (const name of file.part.names) {
    const entry = entries.get(name);
    if (entry === undefined) continue;
    const place = below(rootPlace(root), file.part.element);
    return { entry, root, place, at: `${place.at}[${name}]` };
  }
  return null;
}

/**
 * Where a part differs, such as a label: its entry in the file of its component on one side held against its entry,
 * or its own file, on the other. The two files may be any files of the sides, as where a project puts its labels in
 * two folders. A difference has the place of the entry (`labels[Thanks]/value`). Where only one file holds the entry,
 * the whole entry is the difference, and where neither does there is none.
 */
export function comparePart(first: PartFile, second: PartFile, sides: Sides = {}): Difference[] {
  const one = located(first);
  const other = located(second);
  if (one === null && other === null) return [];
  if (one === null || other === null) {
    const held = one ?? other;
    if (held === null) return [];
    return [oneSided(held.place, held.at, one === null ? 'added' : 'removed', held.entry, null, true)];
  }
  // An entry and a file of its own are compared at the place of the entry, which gives the type of the part.
  const { place, at } = first.part === undefined && second.part !== undefined ? other : one;
  const out: Difference[] = [];
  compareElements(one.entry, other.entry, place, at, { first: one.root, second: other.root }, statesOf(sides), out);
  return out;
}

/** True if two files differ in what they mean, where the table does not explain it. */
export function differ(differences: readonly Difference[]): boolean {
  return differences.some((difference) => difference.explained === null);
}

/** The values of a value set that are not inactive: the `fullName` of each entry of the elements `entries`. */
function activeValues(set: MeaningElement, entries: string): string[] {
  return set.children
    .filter((entry) => entry.name === entries && childNamed(entry, 'isActive')?.text !== 'false')
    .flatMap((entry) => {
      const name = childNamed(entry, 'fullName')?.text;
      return name === undefined || name === null ? [] : [name];
    });
}

/**
 * What a record type in the source format needs to know beside its file: the values of the picklists of its object,
 * as the files of the same side define them. `read` gives the bytes of a file of that side, or `null`. A picklist
 * has the values of its own value set that are not inactive, or those of the global value set it takes its values
 * from. `undefined` where the path is not that of a record type in the source format.
 */
export function recordTypeContext(
  path: string,
  read: (path: string) => Uint8Array | null,
): Required<Pick<SideContext, 'picklistValues'>> | undefined {
  const match = /^(|.*\/)objects\/([^/]+)\/recordTypes\/[^/]+\.recordType-meta\.xml$/.exec(path);
  if (match === null) return undefined;
  const [, root = '', object = ''] = match;
  // Each file is read once, and each picklist worked out once: a record type names every picklist of its object.
  const files = new Map<string, MeaningElement | null>();
  const xmlOf = (file: string): MeaningElement | null => {
    if (!files.has(file)) {
      const bytes = read(file);
      const meaning = bytes === null ? null : fileMeaning(file, bytes);
      files.set(file, meaning?.form === 'xml' ? meaning.root : null);
    }
    return files.get(file) ?? null;
  };
  const valuesOf = (picklist: string): readonly string[] | null => {
    const set = xmlOf(`${root}objects/${object}/fields/${picklist}.field-meta.xml`)?.children.find(
      (child) => child.name === 'valueSet',
    );
    if (set === undefined) return null;
    const definition = childNamed(set, 'valueSetDefinition');
    if (definition !== undefined) return activeValues(definition, 'value');
    const global = childNamed(set, 'valueSetName')?.text;
    if (global === undefined || global === null) return null;
    const values = xmlOf(`${root}globalValueSets/${global}.globalValueSet-meta.xml`);
    return values === null ? null : activeValues(values, 'customValue');
  };
  const known = new Map<string, readonly string[] | null>();
  return {
    picklistValues(picklist: string): readonly string[] | null {
      if (!known.has(picklist)) known.set(picklist, valuesOf(picklist));
      return known.get(picklist) ?? null;
    },
  };
}
