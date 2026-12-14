/**
 * What a Visualforce page refers to (decision record 0096): the Apex classes that its first element, `apex:page`,
 * names as its controller and its extensions, and the object of its standard controller. Nothing else of a page is
 * read: no other element, and no expression in braces. The file is read up to the end of its first start tag. A
 * Visualforce component is read the same way, from its first element, `apex:component`, which names a controller and
 * extensions and no standard controller (decision record 0198).
 *
 * The reader takes the names with their places out of the file. They are resolved once the classes of the snapshot
 * are read (`resolvePage`): the name of a class as Apex reads the name of a type, and each name in the namespace of
 * the page, where the page is one of a package.
 */
import type { ComponentKey } from '../core/keys.ts';
import { validateReference, type Reference } from '../core/references.ts';
import { cut, type AnalysisIssue } from './analysed.ts';
import type { ApexTypes } from './apex.ts';
import {
  listed,
  NOT_CLOSED,
  notRead,
  ONE_NAME,
  partsOf,
  placeOf,
  stopped,
  type BundleFileReading,
} from './lightning.ts';
import { readMarkup } from './markup.ts';
import type { ObjectModel, Target } from './model.ts';
import { isCustomName, namespaceOf, plainNamespaceOf } from './names.ts';
import { LONGEST_TEXT_SHOWN } from './raw-references.ts';
import type { NameAt } from './values.ts';
import type { TextDocument } from './xml.ts';

/** What the file of a page or a Visualforce component names, before the names are resolved. */
export interface PageFileReading extends BundleFileReading {
  readonly page: {
    /** The classes of `controller` and `extensions`, each as the page writes it: `Name`, or two names with a dot. */
    readonly classes: readonly NameAt[];
    /** The object of `standardController`, as the page writes it. */
    readonly objects: readonly NameAt[];
  };
}

/** The first element of a page and of a Visualforce component, by folded name, with what a message calls them. */
const FIRST = {
  page: { element: 'apex:page', what: 'page' },
  component: { element: 'apex:component', what: 'component' },
} as const;

/**
 * Reads the file of a Visualforce page.
 *
 * - `controller` of the first element names an Apex class, and `extensions` a list of them between commas. The page
 *   refers to each. A name is one name, or two with a dot between them.
 * - `standardController` names an object, which the page refers to.
 * - The names of the element and of its attributes are read in any case of letters, as Salesforce reads them.
 * - A value that is empty names nothing. One that is not built like a name is not read, with a warning.
 * - A file whose first element is not `apex:page` is not read, with a warning.
 * - A file that ends before the end of its first start tag, or in a comment before it, was not read to its end.
 */
export function readPage(key: ComponentKey, file: string, document: TextDocument): PageFileReading {
  return readFirstElement('page', key, file, document);
}

/**
 * Reads the file of a Visualforce component as a page is read (decision record 0198): `controller` and `extensions` of
 * its first element, `apex:component`. A component has no standard controller, and the attribute is not read.
 */
export function readComponent(key: ComponentKey, file: string, document: TextDocument): PageFileReading {
  return readFirstElement('component', key, file, document);
}

function readFirstElement(
  kind: keyof typeof FIRST,
  key: ComponentKey,
  file: string,
  document: TextDocument,
): PageFileReading {
  const { element: opening, what } = FIRST[kind];
  // Nothing after the first start tag is read, so what is broken further down stops nothing.
  const reading = readMarkup(document.text, 'first-element');
  const issues: AnalysisIssue[] = [];
  const classes: NameAt[] = [];
  const objects: NameAt[] = [];
  const nameAt = (name: string, index: number): NameAt => ({ name, ...placeOf(document, index) });
  const unread = (name: string, start: number, what: string): void => {
    const shown = `"${cut(name, LONGEST_TEXT_SHOWN)}"`;
    issues.push(notRead(key, file, nameAt(name, start), `${shown} names no ${what} in a form that is known here.`));
  };
  /** A class, as `controller` or one item of `extensions` writes it. */
  const named = (name: string, start: number): void => {
    const parts = partsOf(name, start);
    if (parts.length > 2 || parts.some((part) => !ONE_NAME.test(part.name))) unread(name, start, 'Apex class');
    else classes.push(nameAt(name, start));
  };
  const [first] = reading.elements;
  const page = first?.name.toLowerCase() === opening ? first : null;
  // Where the reader stopped before the end of the first start tag, its own warning says that the file was not read.
  if (page === null && reading.stop === null) {
    const said =
      first === undefined
        ? `the ${what} holds no element`
        : `the first element of the ${what} is "${cut(first.name, LONGEST_TEXT_SHOWN)}" and not "${opening}"`;
    issues.push(
      notRead(
        key,
        file,
        nameAt('', first?.start ?? 0),
        `${said}, so the controllers it names are not known. Nothing is read of it.`,
      ),
    );
  }
  for (const { name, value, valueStart } of page?.attributes ?? []) {
    const attribute = name.toLowerCase();
    // An empty value names nothing.
    const written = value?.trim() ?? '';
    if (value === null || written === '') continue;
    const start = valueStart + value.indexOf(written);
    if (attribute === 'controller') named(written, start);
    // A list is only what `extensions` holds.
    else if (attribute === 'extensions') for (const one of listed(value, valueStart)) named(one.name, one.start);
    else if (attribute === 'standardcontroller' && kind === 'page') {
      if (ONE_NAME.test(written)) objects.push(nameAt(written, start));
      else unread(written, start, 'object');
    }
  }
  if (reading.stop !== null) issues.push(stopped(key, file, document, reading.stop.at, NOT_CLOSED[reading.stop.what]));
  return { references: [], apex: [], issues, whole: reading.stop === null, page: { classes, objects } };
}

/**
 * The references of a page to the object and to the classes it names.
 *
 * - The name of a class is read as Apex reads the name of a type: `Name` is the class of the snapshot, and
 *   `First.Second` the inner class `Second` of the class `First` where the snapshot holds a class `First`, and the
 *   class `First__Second` of a managed package otherwise. Where the snapshot holds the class `First` and knows no
 *   `Second` in it, as for a class whose code is hidden or was not read, the page refers to the class `First`.
 * - A class the snapshot does not hold is `unresolved`, and `external` where its name has the prefix of a package.
 * - A page of a package (`ns__Page`) names what is of its package without the prefix: there `Name` is the class
 *   `ns__Name`, `First.Second` is looked for in the class `ns__First`, and `Thing__c` is the object `ns__Thing__c`.
 *   A name with a prefix of its own and the name of a standard object are taken as written.
 */
export function resolvePage(
  model: ObjectModel,
  types: ApexTypes,
  owner: { readonly key: ComponentKey; readonly name: string; readonly file: string },
  page: PageFileReading['page'],
): Reference[] {
  const namespace = plainNamespaceOf(owner.name);
  /** A name of the package of the page, where the page is of one and the name has no prefix. */
  const own = (name: string, asWritten: boolean): string =>
    namespace === null || asWritten ? name : `${namespace}__${name}`;
  const classOf = (name: string): Target => {
    const [first = '', second] = name.split('.');
    const outerName = own(first, plainNamespaceOf(first) !== null);
    const outer = types.find(outerName, owner.key);
    if (second === undefined) return outer ?? model.component('ApexClass', outerName);
    if (outer !== undefined) return types.find(`${outerName}.${second}`, owner.key) ?? outer;
    const packaged = `${first}__${second}`;
    return types.find(packaged, owner.key) ?? model.component('ApexClass', packaged);
  };
  const objectOf = (name: string): Target => model.object(own(name, !isCustomName(name) || namespaceOf(name) !== null));
  const reference = (named: NameAt, target: Target): Reference =>
    validateReference({
      from: owner.key,
      to: target.to,
      toType: target.toType,
      toNameRaw: named.name,
      kind: 'references',
      origin: 'parser:markup',
      confidence: 'confirmed',
      resolution: target.resolution,
      location: { file: owner.file, line: named.line, column: named.column },
      attrs: { via: 'attribute' },
    });
  return [
    ...page.objects.map((named) => reference(named, objectOf(named.name))),
    ...page.classes.map((named) => reference(named, classOf(named.name))),
  ];
}
