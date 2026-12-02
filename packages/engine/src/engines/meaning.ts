/**
 * What a file means, and where two files differ in what they mean (decision records 0103 and 0113).
 *
 * An org rewrites the files it hands out. It adds elements with the value Salesforce writes where a file gives none,
 * writes characters as references, drops the line end at the end of a class, and may write elements in another
 * order. Compared byte for byte, almost every file of an object would differ from its repository. So a file is read
 * for what it means:
 *
 * - A file of XML is read with the reader of the engine (record 0039). A text is what XML means by it, without the
 *   white space at its ends. Comments, the declarations of namespaces and the namespace of an element mean nothing.
 * - Elements of different names stand in the order Salesforce writes them, which means nothing. The elements of one
 *   name below one element are a list, which is in order unless the table says that Salesforce does not keep it
 *   (`SETS` of `defaults.ts`). An entry of a list is matched by its name, the text of its `fullName` or `name`, where
 *   every entry has one; else by what it holds.
 * - An element that holds what Salesforce writes where a file gives nothing (`DEFAULTS` of `defaults.ts`) means the
 *   same as no element, and so does an element that holds only such elements.
 * - Any other file is text in UTF-8, with every line end one LF, and without the line ends at its end. A file that
 *   is not UTF-8, or XML that the reader refuses, is its bytes.
 *
 * A difference says where it is, how the second file differs from the first, both values, and whether a line of the
 * table explains it. A difference in an element that one side does not have, and that no line of the table knows,
 * may be a default the table does not know yet, and says so.
 */
import { readText, readXml, XMLNS_NAMESPACE, XSI_NAMESPACE, type XmlElement } from '../extraction/xml.ts';
import { linesFor, PARTS, setFor, type DefaultLine, type DefaultValue } from './defaults.ts';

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
   * type can make available. `null` where this side does not define it.
   */
  picklistValues(picklist: string): readonly string[] | null;
}

/** Where two files differ in what they mean. */
export interface Difference {
  /** The type of the component the element is of: that of the file, or that of the part of it the element is in. */
  readonly type: string;
  /**
   * The names of the elements from the root of the file down, joined by `/`. An entry of a list has its name in
   * brackets, or its place in the list from 1 where it has none: `fields[Amount__c]/label`. Empty for the whole file.
   */
  readonly at: string;
  /** `at` without what stands in brackets: the same in every file of the type. */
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
  /** True where only one side has the element and no line of the table knows it: it may be a default all the same. */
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

/**
 * What a file means. A file of the endings that are text is text. Any other is XML where the reader of XML reads it,
 * as a file of the source format, which ends with `.xml`, and one of the format of the Metadata API (`.object`) are.
 */
export function fileMeaning(path: string, bytes: Uint8Array): FileMeaning {
  if (!TEXT_ENDINGS.test(path)) {
    const { document } = readXml(bytes);
    if (document !== null) return { form: 'xml', root: elementMeaning(document.root) };
    if (path.endsWith('.xml')) return { form: 'bytes', bytes };
  }
  const { document } = readText(bytes);
  if (document === null) return { form: 'bytes', bytes };
  return { form: 'text', text: document.text.replace(/\r\n?/g, '\n').replace(LINE_ENDS_AT_END, '') };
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
const nil = (element: MeaningElement): boolean =>
  element.attributes.some((attribute) => attribute.name === 'xsi:nil' && /^\s*(true|1)\s*$/.test(attribute.value));

/** Whether an element holds a default value: `true`, `false`, or `null` where the side cannot say. */
function holds(
  value: DefaultValue,
  element: MeaningElement,
  siblings: readonly MeaningElement[],
  side: SideContext | undefined,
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
    if (!element.children.every((child) => value.only.includes(child.name))) return false;
    return Object.entries(value.with).every(([name, text]) => {
      const child = childNamed(element, name);
      if (child === undefined) return false;
      return text === null
        ? nil(child) && (child.text === '' || child.text === null)
        : plain(child) && child.text === text;
    });
  }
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
  const defined = side?.picklistValues(picklist) ?? null;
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
  side: SideContext | undefined,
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
    const line = defaultOf(child, below(place, child.name), element.children, side);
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
  side: SideContext | undefined,
): MeaningElement | null {
  if (place.path.length > 0 && defaultOf(element, place, siblings, side)) return null;
  if (isLeaf(element)) return element;
  const children = element.children.flatMap((child) => {
    const kept = withoutDefaults(child, below(place, child.name), element.children, side);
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
interface Sides {
  readonly first?: SideContext | undefined;
  readonly second?: SideContext | undefined;
}

/**
 * A difference in an element that only one side has. `explained` is the line of the table that explains it, `null`
 * where none does, and `undefined` where the side cannot say. An entry with a name is no default, and an element
 * that no line knows, or that holds one no line knows, may be one.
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
  sides: Sides,
  out: Difference[],
): void {
  const lines = new Map<MeaningElement, DefaultLine | null | undefined>();
  const lineOf = (entry: MeaningElement, side: 'first' | 'second'): DefaultLine | null | undefined => {
    if (!lines.has(entry)) lines.set(entry, defaultOf(entry, place, parents[side].children, sides[side]));
    return lines.get(entry);
  };
  const [one, other] = [first[0], second[0]];
  if (first.length === 1 && second.length === 1 && one !== undefined && other !== undefined) {
    // One element on each side is compared with the other, unless both hold only defaults.
    const both = lineOf(one, 'first') && lineOf(other, 'second');
    if (!both) compareElements(one, other, place, place.at, parents, sides, out);
    else if (formOf(one, place) !== formOf(other, place)) {
      out.push(oneSided(place, place.at, 'removed', one, lineOf(one, 'first')));
      out.push(oneSided(place, place.at, 'added', other, lineOf(other, 'second')));
    }
    return;
  }
  // What only a default stands for is left out of both lists, and an entry that one side has and not the other is a
  // difference the table explains.
  const kept = { first: [] as MeaningElement[], second: [] as MeaningElement[] };
  const dropped = { first: new Map<string, MeaningElement[]>(), second: new Map<string, MeaningElement[]>() };
  for (const side of ['first', 'second'] as const) {
    const list = side === 'first' ? first : second;
    for (const entry of list) {
      if (!lineOf(entry, side)) {
        kept[side].push(entry);
        continue;
      }
      const form = formOf(entry, place);
      dropped[side].set(form, [...(dropped[side].get(form) ?? []), entry]);
    }
  }
  for (const [form, entries] of dropped.first) {
    const matched = dropped.second.get(form)?.length ?? 0;
    for (const entry of entries.slice(matched)) {
      out.push(oneSided(place, place.at, 'removed', entry, lines.get(entry)));
    }
  }
  for (const [form, entries] of dropped.second) {
    const matched = dropped.first.get(form)?.length ?? 0;
    for (const entry of entries.slice(matched)) {
      out.push(oneSided(place, place.at, 'added', entry, lines.get(entry)));
    }
  }

  const set = setFor(place.type, place.path);
  const named = namesOf(kept.first, kept.second, set?.key);
  if (named !== null) {
    const inSecond = new Map(named.second.map((one) => [one.name, one.entry]));
    for (const { name, entry } of named.first) {
      const other = inSecond.get(name);
      const at = `${place.at}[${name}]`;
      if (other === undefined) out.push(oneSided(place, at, 'removed', entry, lineOf(entry, 'first'), true));
      else compareElements(entry, other, place, at, parents, sides, out);
    }
    const inFirst = new Set(named.first.map((one) => one.name));
    for (const { name, entry } of named.second) {
      if (!inFirst.has(name)) {
        out.push(oneSided(place, `${place.at}[${name}]`, 'added', entry, lineOf(entry, 'second'), true));
      }
    }
    const names = (list: readonly { readonly name: string }[]): string[] => list.map((one) => one.name);
    if (set === undefined && !sameOrder(names(named.first), names(named.second))) out.push(orderOf(place));
    return;
  }

  // Entries without names are matched by what they mean. Those left over are held against each other in their order.
  const entriesOf = (side: 'first' | 'second'): Entry[] =>
    kept[side].map((entry, index) => {
      const without = withoutDefaults(entry, place, parents[side].children, sides[side]);
      return { entry, index, form: without === null ? '' : formOf(without, place) };
    });
  const free = new Map<string, Entry[]>();
  for (const one of entriesOf('second')) free.set(one.form, [...(free.get(one.form) ?? []), one]);
  const pairs: (readonly [Entry, Entry])[] = [];
  const leftFirst: Entry[] = [];
  for (const one of entriesOf('first')) {
    const match = free.get(one.form)?.shift();
    if (match === undefined) leftFirst.push(one);
    else pairs.push([one, match]);
  }
  const leftSecond = [...free.values()].flat().sort((one, other) => one.index - other.index);
  const alone = first.length <= 1 && second.length <= 1;
  const at = (one: Entry): string => (alone ? place.at : `${place.at}[${String(one.index + 1)}]`);
  leftFirst.forEach((one, n) => {
    const other = leftSecond[n];
    if (other === undefined) out.push(oneSided(place, at(one), 'removed', one.entry, lineOf(one.entry, 'first')));
    else compareElements(one.entry, other.entry, place, at(one), parents, sides, out);
  });
  for (const other of leftSecond.slice(leftFirst.length)) {
    out.push(oneSided(place, at(other), 'added', other.entry, lineOf(other.entry, 'second')));
  }
  const order = pairs.map(([, other]) => other.index);
  if (set === undefined && order.some((index, n) => n > 0 && index < (order[n - 1] ?? index))) {
    out.push(orderOf(place));
  }
}

/** An entry of a list without names, with its place in the list and its form without defaults. */
interface Entry {
  readonly entry: MeaningElement;
  readonly index: number;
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

function compareElements(
  first: MeaningElement,
  second: MeaningElement,
  place: Place,
  at: string,
  parents: { readonly first: MeaningElement; readonly second: MeaningElement },
  sides: Sides,
  out: Difference[],
): void {
  const attributes = (element: MeaningElement): string =>
    element.attributes.map(({ name, value }) => `${name}=${value}`).join('\n');
  if (isLeaf(first) && isLeaf(second) && attributes(first) === attributes(second)) {
    if (first.text !== second.text) {
      out.push({
        type: place.type,
        at,
        element: place.element,
        change: 'changed',
        first: first.text,
        second: second.text,
        explained: null,
        mayBeDefault: false,
      });
    }
    return;
  }
  if (isLeaf(first) || isLeaf(second) || attributes(first) !== attributes(second)) {
    const one = withoutDefaults(first, place, parents.first.children, sides.first);
    const other = withoutDefaults(second, place, parents.second.children, sides.second);
    const form = (element: MeaningElement | null): string => (element === null ? '' : formOf(element, place));
    if (form(one) !== form(other)) {
      out.push({
        type: place.type,
        at,
        element: place.element,
        change: 'changed',
        first: formOf(first, place),
        second: formOf(second, place),
        explained: null,
        mayBeDefault: false,
      });
    }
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
 * `sides` says what each side knows beside the file, which a record type needs.
 */
export function compareFiles(
  first: FileMeaning,
  second: FileMeaning,
  sides: { readonly first?: SideContext | undefined; readonly second?: SideContext | undefined } = {},
): Difference[] {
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
    compareElements(first.root, second.root, rootPlace(first.root), '', parents, { ...sides }, out);
    return out;
  }
  if (first.form === 'text' && second.form === 'text' && first.text === second.text) return [];
  if (first.form === 'bytes' && second.form === 'bytes' && Buffer.compare(first.bytes, second.bytes) === 0) return [];
  return [whole];
}

const rootPlace = (element: MeaningElement): Place => ({ type: element.name, path: [], at: '', element: '' });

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
export function recordTypeContext(path: string, read: (path: string) => Uint8Array | null): SideContext | undefined {
  const match = /^(|.*\/)objects\/([^/]+)\/recordTypes\/[^/]+\.recordType-meta\.xml$/.exec(path);
  if (match === null) return undefined;
  const [, root = '', object = ''] = match;
  const xmlOf = (file: string): MeaningElement | null => {
    const bytes = read(file);
    const meaning = bytes === null ? null : fileMeaning(file, bytes);
    return meaning?.form === 'xml' ? meaning.root : null;
  };
  return {
    picklistValues(picklist: string): readonly string[] | null {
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
    },
  };
}
