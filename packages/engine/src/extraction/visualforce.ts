/**
 * What a Visualforce page refers to (decision record 0096): the Apex classes that its first element, `apex:page`,
 * names as its controller and its extensions, and the object of its standard controller. A Visualforce component is
 * read the same way, from its first element, `apex:component`, which names a controller and extensions and no standard
 * controller (decision record 0198). Of the rest of the file, the Visualforce components it holds as `<c:Name>` and the
 * static resources and the pages its expressions name, `$Resource.Name` and `$Page.Name`, are read, and nothing else:
 * no other element and nothing else of an expression (decision record 0205).
 *
 * The reader takes the names with their places out of the file. They are resolved once the classes of the snapshot
 * are read (`resolvePage`): the name of a class as Apex reads the name of a type, and each name in the namespace of
 * the page, where the page is one of a package.
 */
import { foldName, type ComponentKey } from '../core/keys.ts';
import { validateReference, type Reference } from '../core/references.ts';
import { cut, type AnalysisIssue } from './analysed.ts';
import type { ApexTypes } from './apex.ts';
import { OF_SALESFORCE as SALESFORCE_NAMESPACES } from './email-templates.ts';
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
import { quoteAt, readMarkup } from './markup.ts';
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
    /** The Visualforce components the file holds as tags, `<c:Name>`, by the name after the namespace. */
    readonly components: readonly NameAt[];
    /** The static resources its expressions name, `$Resource.Name`. */
    readonly resources: readonly NameAt[];
    /** The pages its expressions name, `$Page.Name`. */
    readonly pages: readonly NameAt[];
  };
}

/**
 * A static resource or a page in an expression, `$Resource.Name` or `$Page.Name`, in any case of letters, as
 * Visualforce reads the names of an expression. A point or a bracket after the name is no part of it, and is not read.
 */
const GLOBAL = /\$(resource|page)\.([A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_.[(])/iy;
const isNamePart = (code: number): boolean =>
  (code >= 0x61 && code <= 0x7a) || (code >= 0x41 && code <= 0x5a) || (code >= 0x30 && code <= 0x39) || code === 0x5f;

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
 * - A tag `<c:Name>` refers to the Visualforce component `Name`. A tag of a namespace of Salesforce, as `apex:`, gives
 *   nothing, and one of another namespace is not read, with a warning, as in the body of an email template.
 * - An expression, `{!...}`, wherever it stands, in a value, a text, a script or a comment, refers to the static resource
 *   of `$Resource.Name` and to the page of `$Page.Name` it holds. A string in it is no name. One of another form, as
 *   `$Resource[name]`, is not read, with a warning, and so is an expression that is not closed.
 * - A file whose markup the reader cannot read to its end, in a comment or a tag that is not closed, is read up to that
 *   place, and a warning says so.
 */
export function readPage(key: ComponentKey, file: string, document: TextDocument): PageFileReading {
  return readVisualforce('page', key, file, document);
}

/**
 * Reads the file of a Visualforce component as a page is read (decision records 0198 and 0205): `controller` and
 * `extensions` of its first element, `apex:component`, and the components, the static resources and the pages of the
 * rest. A component has no standard controller, and the attribute is not read.
 */
export function readComponent(key: ComponentKey, file: string, document: TextDocument): PageFileReading {
  return readVisualforce('component', key, file, document);
}

function readVisualforce(
  kind: keyof typeof FIRST,
  key: ComponentKey,
  file: string,
  document: TextDocument,
): PageFileReading {
  const { element: opening, what } = FIRST[kind];
  // The first start tag is read on its own, so that what is broken further down stops nothing of it.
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
  const components: NameAt[] = [];
  const resources: NameAt[] = [];
  const pages: NameAt[] = [];
  let stop = reading.stop;
  if (page !== null && stop === null) {
    const markup = readMarkup(document.text);
    stop = markup.stop;
    for (const element of markup.elements) {
      const colon = element.name.indexOf(':');
      if (colon <= 0) continue;
      const namespace = foldName(element.name.slice(0, colon));
      const local = element.name.slice(colon + 1);
      if (namespace === 'c' && ONE_NAME.test(local)) components.push(nameAt(local, element.start + colon + 1));
      else if (namespace === 'c' || !SALESFORCE_NAMESPACES.has(namespace)) {
        const shown = `"${cut(element.name, LONGEST_TEXT_SHOWN)}"`;
        issues.push(
          notRead(
            key,
            file,
            nameAt('', element.start),
            `the tag ${shown} is of a namespace or of a form that is not known here, so the Visualforce component it names is not known.`,
          ),
        );
      }
    }
    // The expressions up to the place where the markup could not be read on.
    const text = stop === null ? document.text : document.text.slice(0, stop.at);
    /** What a warning shows of the text from an index to another, up to the end of its line. */
    const shownOf = (from: number, to: number): string =>
      `"${cut(/^[^\r\n]*/.exec(text.slice(from, to))?.[0] ?? '', LONGEST_TEXT_SHOWN)}"`;
    const { globals, unclosed } = globalsIn(text);
    for (const at of unclosed) {
      const { line, column } = nameAt('', at);
      issues.push({
        severity: 'warning',
        code: 'MERGE_FIELD_NOT_CLOSED',
        message: `${file}, line ${String(line)}: the expression ${shownOf(at, text.length)} is not closed. Nothing is read of it.`,
        componentKey: key,
        details: { path: file, line, column },
      });
    }
    for (const found of globals) {
      if (found.name === null) {
        const shown = shownOf(found.at, found.end);
        const named = found.global === 'resource' ? 'static resource' : 'page';
        issues.push(
          notRead(
            key,
            file,
            nameAt('', found.at),
            `the expression ${shown} names no ${named} in a form that is known here.`,
          ),
        );
      } else (found.global === 'resource' ? resources : pages).push(nameAt(found.name, found.nameStart));
    }
  }
  if (stop !== null) issues.push(stopped(key, file, document, stop.at, NOT_CLOSED[stop.what]));
  return {
    references: [],
    apex: [],
    issues,
    whole: stop === null,
    page: { classes, objects, components, resources, pages },
  };
}

/** A static resource or a page in an expression. */
interface GlobalAt {
  readonly global: 'resource' | 'page';
  /** The index of its `$`. */
  readonly at: number;
  /** The index of the end of its expression. */
  readonly end: number;
  /** Its name, or `null` where the expression writes it in another form. */
  readonly name: string | null;
  /** The index of its name. */
  readonly nameStart: number;
}

/**
 * The static resources and the pages that the expressions of a text name, `{!...}` (decision record 0205), and the
 * index of each expression that is not closed. A string in an expression is no name. An expression ends at its `}`
 * outside a string, and one that meets a `{` outside a string, or the end of the text, first is not closed: nothing of
 * it is read, and the next expression is looked for after its `{!`.
 */
function globalsIn(text: string): { globals: GlobalAt[]; unclosed: number[] } {
  const globals: GlobalAt[] = [];
  const unclosed: number[] = [];
  for (let open = text.indexOf('{!'); open !== -1;) {
    const here: Omit<GlobalAt, 'end'>[] = [];
    let quote = 0;
    let end = -1;
    for (let at = open + 2; at < text.length; at += 1) {
      const code = text.charCodeAt(at);
      // A file of Visualforce is XML, so a quote in the value of an attribute can be written as an entity.
      const mark = code === 0x27 || code === 0x22 || code === 0x26 ? quoteAt(text, at) : 0;
      if (quote !== 0) {
        if (code === 0x5c) at += 1;
        else if (mark === quote) quote = 0;
      } else if (mark !== 0) quote = mark;
      else if (code === 0x7d) {
        end = at;
        break;
      } else if (code === 0x7b) break;
      else if (code === 0x24 && !isNamePart(text.charCodeAt(at - 1))) {
        const word = /^\$(resource|page)(?![A-Za-z0-9_])/i.exec(text.slice(at, at + 10))?.[1];
        if (word === undefined) continue;
        const global = word.toLowerCase() === 'resource' ? 'resource' : 'page';
        GLOBAL.lastIndex = at;
        const name = GLOBAL.exec(text)?.[2] ?? null;
        here.push({ global, at, name, nameStart: at + global.length + 2 });
      }
    }
    if (end === -1) {
      unclosed.push(open);
      open = text.indexOf('{!', open + 2);
    } else {
      for (const one of here) globals.push({ ...one, end });
      open = text.indexOf('{!', end + 1);
    }
  }
  return { globals, unclosed };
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
  const reference = (named: NameAt, target: Target, via = 'attribute'): Reference =>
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
      attrs: { via },
    });
  /** A component, a static resource or a page of the snapshot, by a name the page writes with or without a prefix. */
  const componentOf = (type: string, name: string): Target =>
    model.component(type, own(name, plainNamespaceOf(name) !== null));
  return [
    ...page.objects.map((named) => reference(named, objectOf(named.name))),
    ...page.classes.map((named) => reference(named, classOf(named.name))),
    ...page.components.map((named) => reference(named, componentOf('ApexComponent', named.name), 'tag')),
    ...page.resources.map((named) => reference(named, componentOf('StaticResource', named.name), 'merge-field')),
    ...page.pages.map((named) => reference(named, componentOf('ApexPage', named.name), 'merge-field')),
  ];
}
