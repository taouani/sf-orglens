/**
 * What a Visualforce page refers to (decision record 0096): the Apex classes that its first element, `apex:page`,
 * names as its controller and its extensions, and the object of its standard controller. Nothing else of a page is
 * read: no other element, and no expression in braces.
 *
 * The reader takes the names with their places out of the file. The name of a class is resolved against the classes
 * of the snapshot once they are read (`resolvePageClasses`), as Apex reads the name of a type.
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
import { LONGEST_TEXT_SHOWN, type RawReference } from './raw-references.ts';
import type { NameAt } from './values.ts';
import type { TextDocument } from './xml.ts';

/** What the file of a page names, before the names are resolved. */
export interface PageFileReading extends BundleFileReading {
  readonly page: {
    /** The classes of `controller` and `extensions`, each as the page writes it: `Name`, or two names with a dot. */
    readonly classes: readonly NameAt[];
  };
}

/** A class that nothing defines. */
const NOT_FOUND: Target = { to: null, toType: 'ApexClass', resolution: 'unresolved' };

/** The first element of a page, by folded name. */
const PAGE = 'apex:page';

/**
 * Reads the file of a Visualforce page.
 *
 * - `controller` of the first element names an Apex class, and `extensions` a list of them between commas. The page
 *   refers to each. A name is one name, or two with a dot between them.
 * - `standardController` names an object, which the page refers to.
 * - The names of the element and of its attributes are read in any case of letters, as Salesforce reads them.
 * - A value that is empty names nothing. One that is not built like a name is not read, with a warning.
 * - A file whose first element is not `apex:page` is not read, with a warning.
 */
export function readPage(key: ComponentKey, file: string, document: TextDocument): PageFileReading {
  const reading = readMarkup(document.text);
  const references: RawReference[] = [];
  const issues: AnalysisIssue[] = [];
  const classes: NameAt[] = [];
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
  const page = first?.name.toLowerCase() === PAGE ? first : null;
  // Where the reader stopped before any element, its own warning says that the file was not read.
  if (page === null && (first !== undefined || reading.stop === null)) {
    const said =
      first === undefined
        ? 'the page holds no element'
        : `the first element of the page is "${cut(first.name, LONGEST_TEXT_SHOWN)}" and not "${PAGE}"`;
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
    else if (attribute === 'standardcontroller') {
      if (ONE_NAME.test(written)) references.push({ form: 'object', at: nameAt(written, start), via: 'attribute' });
      else unread(written, start, 'object');
    }
  }
  if (reading.stop !== null) issues.push(stopped(key, file, document, reading.stop.at, NOT_CLOSED[reading.stop.what]));
  return { references, apex: [], issues, whole: reading.stop === null, page: { classes } };
}

/**
 * The references of a page to the classes it names. A name is read as Apex reads the name of a type: `Name` is the
 * class of the snapshot, and `First.Second` the inner class `Second` of the class `First` where the snapshot holds a
 * class `First`, and the class `First__Second` of a managed package otherwise. A class the snapshot does not hold is
 * `unresolved`, and `external` where its name has the prefix of a package.
 */
export function resolvePageClasses(
  model: ObjectModel,
  types: ApexTypes,
  owner: { readonly key: ComponentKey; readonly file: string },
  classes: readonly NameAt[],
): Reference[] {
  return classes.map((named) => {
    const [first = ''] = named.name.split('.');
    // An inner class that a class of the snapshot does not declare is no class of a package.
    const target =
      types.find(named.name, owner.key) ??
      (types.find(first, owner.key) === undefined
        ? model.component('ApexClass', named.name.replace('.', '__'))
        : NOT_FOUND);
    return validateReference({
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
  });
}
