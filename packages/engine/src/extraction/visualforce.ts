/**
 * What a Visualforce page refers to (decision record 0096): the Apex classes that its first element, `apex:page`,
 * names as its controller and its extensions, and the object of its standard controller. A Visualforce component is
 * read the same way, from its first element, `apex:component`, which names a controller and extensions and no standard
 * controller (decision record 0198). Of the rest of the file, the Visualforce components it holds as `<c:Name>` and the
 * static resources and the pages its expressions name, `$Resource.Name` and `$Page.Name`, are read (decision record
 * 0205), the labels its expressions name, `$Label.Name`, the page that `apex:include` includes and the template of
 * `apex:composition` (decision record 0208), and the Lightning components that `$Lightning.use` and
 * `$Lightning.createComponent` start (decision records 0209 and 0210), and nothing else: no other element, nothing else
 * of an expression and nothing else of a script.
 *
 * The reader takes the names with their places out of the file. They are resolved once the classes of the snapshot
 * are read (`resolvePage`): the name of a class as Apex reads the name of a type, and each name in the namespace of
 * the page, where the page is one of a package.
 */
import { foldName, parseKey, type ComponentKey } from '../core/keys.ts';
import { validateReference, type Reference } from '../core/references.ts';
import { cut, type AnalysisIssue } from './analysed.ts';
import type { ApexTypes } from './apex.ts';
import { OF_SALESFORCE as AURA_NAMESPACES } from './aura.ts';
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
    /** The pages its expressions name, `$Page.Name`, but in the pages it includes. */
    readonly pages: readonly NameAt[];
    /** The labels its expressions name, as written: `Name`, or `ns.Name` of a namespace that is not of Salesforce. */
    readonly labels: readonly NameAt[];
    /**
     * The pages that `pageName` of `apex:include` and `template` of `apex:composition` name, as written or as
     * `$Page.Name` in an expression.
     */
    readonly included: readonly NameAt[];
    /**
     * The Aura applications that `$Lightning.use` starts and the Lightning components that `$Lightning.createComponent`
     * creates, by the name after the namespace, and whether the code builds the namespace (decision record 0209).
     */
    readonly started: readonly StartedAt[];
    /** The words of its expressions, which can name a variable or a method of Apex. */
    readonly words: PageWords;
  };
}

/** The words of the expressions of pages, folded: each that begins a path, and each after a dot (`{!first.below}`). */
export interface PageWords {
  readonly first: ReadonlySet<string>;
  readonly below: ReadonlySet<string>;
}

/** A Lightning component that a call of Lightning Out names in a script (decision record 0209). */
interface StartedAt {
  /** `use` starts an Aura application, and `createComponent` creates an Aura or a Lightning web component. */
  readonly call: 'use' | 'createComponent';
  readonly at: NameAt;
  /** Whether the code builds the namespace, as `namespace + ':Name'`, so that the name is of the page's own. */
  readonly built: boolean;
}

/**
 * A static resource or a page in an expression, `$Resource.Name` or `$Page.Name`, in any case of letters, as
 * Visualforce reads the names of an expression. A point or a bracket after the name is no part of it, and is not read.
 */
const GLOBAL = /\$(resource|page)\.([A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_.[(])/iy;

/**
 * A label in an expression, `$Label.Name`, or `$Label.ns.Name` of a namespace, in any case of letters (decision record
 * 0208). A third name, a point or a bracket after it is no part of it, and is not read.
 */
const LABEL = /\$label\.([A-Za-z][A-Za-z0-9_]*)(?:\.([A-Za-z][A-Za-z0-9_]*))?(?![A-Za-z0-9_.[(])/iy;

/** The global variables of an expression that are read, by the word after the `$`, in any case of letters. */
const GLOBAL_WORD = /^\$(resource|page|label)(?![A-Za-z0-9_])/i;

/**
 * The elements that include a page, by folded name, with the attribute, folded, that names it (decision record 0208).
 */
const INCLUDING: ReadonlyMap<string, string> = new Map([
  ['apex:include', 'pagename'],
  ['apex:composition', 'template'],
]);
/** A call of Lightning Out, `$Lightning.use(` or `$Lightning.createComponent(` (decision record 0209). */
const LIGHTNING_OUT = /\$Lightning\s*\.\s*(use|createComponent)\s*\(/g;

/**
 * The text of a string that names a component of a namespace: `ns:Name`, or `{!...}:Name`, whose namespace is built. A
 * name and a namespace are of the form of Aura: a letter, then letters, digits and single underscores, not at the end.
 */
const OF_NAMESPACE = /^(?:([A-Za-z](?:_?[A-Za-z0-9])*)|(\{![^{}]*\}))?:([A-Za-z](?:_?[A-Za-z0-9])*)$/;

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
 * - An expression, `{!...}`, wherever it stands, in a value, a text, a script or a comment, refers to the static
 *   resource of `$Resource.Name`, to the page of `$Page.Name` and to the label of `$Label.Name` it holds, and of
 *   `$Label.ns.Name` to the label `ns__Name` of a package, or `Name` for the namespace `c`: one of a namespace of
 *   Salesforce, as `$Label.site.Name`, gives nothing. A string in it is no name. One of another form, as
 *   `$Resource[name]`, is not read, with a warning, and so is an expression that is not closed. An expression in an
 *   expression is a part of it.
 * - `pageName` of `apex:include` and `template` of `apex:composition` refer to the page they name, where they name one
 *   by a name. An expression there is read as any other, and the page of each `$Page.Name` in it is included. A value
 *   of another form is not read, with a warning.
 * - The first argument of `$Lightning.use` and of `$Lightning.createComponent`, wherever the call stands, names the
 *   Aura application the page starts and the component it creates (`startedIn`): a string `c:Name` refers to it, and
 *   one whose namespace the code builds, as `namespace + ':Name'` or `'{!namespace}:Name'`, to the component of that
 *   name of the page's own namespace, `probable`. A page of a package (`ns__Page`) names a component of its package by
 *   `ns:Name` too (decision record 0210). A namespace of Aura's own, as `lightning:`, gives nothing, and one of another
 *   namespace or an argument of another form is not read, with a warning.
 * - A file whose markup the reader cannot read to its end, in a comment or a tag that is not closed, is read up to that
 *   place, and a warning says so.
 */
export function readPage(key: ComponentKey, file: string, document: TextDocument): PageFileReading {
  return readVisualforce('page', key, file, document);
}

/**
 * Reads the file of a Visualforce component as a page is read (decision records 0198, 0205 and 0208): `controller` and
 * `extensions` of its first element, `apex:component`, and the components, the static resources, the pages and the
 * labels of the rest. A component has no standard controller, and the attribute is not read.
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
  const labels: NameAt[] = [];
  const included: NameAt[] = [];
  const started: StartedAt[] = [];
  const words = { first: new Set<string>(), below: new Set<string>() };
  /** Where the values of `pageName` and `template` that hold an expression stand: a `$Page.Name` there is included. */
  const including: (readonly [number, number])[] = [];
  let stop = reading.stop;
  if (page !== null && stop === null) {
    const markup = readMarkup(document.text);
    stop = markup.stop;
    for (const element of markup.elements) {
      const includes = INCLUDING.get(element.name.toLowerCase());
      for (const { name, value, valueStart } of includes === undefined ? [] : element.attributes) {
        const written = value?.trim() ?? '';
        // An empty value names nothing.
        if (value === null || name.toLowerCase() !== includes || written === '') continue;
        // An expression is read with the others, and a page it names is included.
        if (written.includes('{!')) {
          including.push([valueStart, valueStart + value.length]);
          continue;
        }
        const start = valueStart + value.indexOf(written);
        if (ONE_NAME.test(written)) included.push(nameAt(written, start));
        else unread(written, start, 'page');
      }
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
    const { globals, unclosed, written } = globalsIn(text);
    for (const one of written) {
      for (const [, dot, word = ''] of one.matchAll(/([.$]?)\b([A-Za-z]\w*)/g)) {
        if (dot !== '$') words[dot === '.' ? 'below' : 'first'].add(foldName(word));
      }
    }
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
        const named = found.global === 'resource' ? 'static resource' : found.global;
        issues.push(
          notRead(
            key,
            file,
            nameAt('', found.at),
            `the expression ${shown} names no ${named} in a form that is known here.`,
          ),
        );
      } else {
        const into =
          found.global === 'resource'
            ? resources
            : found.global === 'label'
              ? labels
              : including.some(([from, to]) => from <= found.at && found.at < to)
                ? included
                : pages;
        into.push(nameAt(found.name, found.nameStart));
      }
    }
    // A page of a package (`ns__Page`) names a component of its package by `c` or by the namespace of the package.
    const ownNamespace = plainNamespaceOf(parseKey(key).name);
    for (const found of startedIn(text)) {
      const what = found.call === 'use' ? 'application' : 'component';
      const unknown = `so the ${what} it ${found.call === 'use' ? 'starts' : 'creates'} is not known.`;
      const call = `\`$Lightning.${found.call}\``;
      const shown = `"${cut(/^[^\r\n]*/.exec(found.written)?.[0] ?? '', LONGEST_TEXT_SHOWN)}"`;
      const say = (message: string): void => {
        issues.push(notRead(key, file, nameAt('', found.at), message));
      };
      if (found.end === null) say(`the end of the first argument of ${call} is not found, ${unknown}`);
      else if (found.written === '') say(`${call} is given no argument, ${unknown}`);
      else if (found.name === null)
        say(`${call} is given ${shown}, which names no ${what} in a form that is known here.`);
      else if (found.namespace === null || ['c', ownNamespace].includes(foldName(found.namespace))) {
        started.push({ call: found.call, at: nameAt(found.name, found.nameStart), built: found.namespace === null });
      } else if (!AURA_NAMESPACES.has(foldName(found.namespace))) {
        const an = found.call === 'use' ? 'an' : 'a';
        say(`${call} is given ${shown}, which names ${an} ${what} of a namespace that is not known here.`);
      }
    }
  }
  if (stop !== null) issues.push(stopped(key, file, document, stop.at, NOT_CLOSED[stop.what]));
  return {
    references: [],
    apex: [],
    issues,
    whole: stop === null,
    page: { classes, objects, components, resources, pages, labels, included, started, words },
  };
}

/** A call of Lightning Out and what its first argument names. */
interface CallAt {
  readonly call: 'use' | 'createComponent';
  /** The index of its `$`. */
  readonly at: number;
  /** Its first argument as written, without its comments and the white space around it. */
  readonly written: string;
  /** The index where its first argument ends, or `null` where that is not found. */
  readonly end: number | null;
  /** The namespace as written, or `null` where the code builds it. */
  readonly namespace: string | null;
  /** The name after the namespace, or `null` where the argument is of another form. */
  readonly name: string | null;
  /** The index of the name. */
  readonly nameStart: number;
}

/**
 * The calls of Lightning Out of a text, `$Lightning.use(...)` and `$Lightning.createComponent(...)`, wherever they stand,
 * with what their first argument names (decision record 0209). The argument ends at a `,` or a `)` outside strings,
 * comments and brackets, and is read as parts joined by `+`. A string `ns:Name` names `Name` of `ns`, and a string
 * `{!...}:Name`, or `:Name` after other parts, names `Name` of a namespace the code builds. Any other argument names
 * nothing that is known, and so does one whose end is not found: the text ends first, or a bracket closes that the
 * argument did not open.
 */
function startedIn(text: string): CallAt[] {
  const calls: CallAt[] = [];
  for (const match of text.matchAll(LIGHTNING_OUT)) {
    const at = match.index;
    const before = text.charCodeAt(at - 1);
    if (isNamePart(before) || before === 0x24) continue;
    const call: CallAt['call'] = match[1] === 'use' ? 'use' : 'createComponent';
    const from = at + match[0].length;
    const parts: { readonly start: number; readonly end: number }[] = [];
    const comments: (readonly [number, number])[] = [];
    let start = from;
    let depth = 0;
    let quote = 0;
    let end: number | null = null;
    for (let index = from; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      const next = text.charCodeAt(index + 1);
      if (quote !== 0) {
        if (code === 0x5c) index += 1;
        else if (code === quote) quote = 0;
      } else if (code === 0x2f && (next === 0x2f || next === 0x2a)) {
        // A comment, `// ...` up to the end of its line or `/* ... */`, is no part of the argument.
        const close = next === 0x2f ? text.slice(index).search(/[\r\n]/) : text.indexOf('*/', index + 2) - index;
        const after = close < 0 ? text.length : index + close + (next === 0x2f ? 0 : 2);
        comments.push([index, after]);
        index = after - 1;
      } else if (code === 0x27 || code === 0x22 || code === 0x60) quote = code;
      else if (code === 0x28 || code === 0x5b || code === 0x7b) depth += 1;
      else if (code === 0x29 || code === 0x5d || code === 0x7d) {
        if (depth === 0) {
          if (code === 0x29) end = index;
          break;
        }
        depth -= 1;
      } else if (depth === 0 && code === 0x2c) {
        end = index;
        break;
      } else if (depth === 0 && code === 0x2b) {
        parts.push({ start, end: index });
        start = index + 1;
      }
    }
    /** The text from an index to another, with a space for each character of a comment. */
    const uncommented = (first: number, last: number): string =>
      comments.reduce(
        (shown, [opens, closes]) =>
          opens >= last || closes <= first
            ? shown
            : shown.slice(0, Math.max(opens, first) - first) +
              ' '.repeat(Math.min(closes, last) - Math.max(opens, first)) +
              shown.slice(Math.min(closes, last) - first),
        text.slice(first, last),
      );
    const written = uncommented(from, end ?? text.length).trim();
    const nothing: CallAt = { call, at, written, end, namespace: null, name: null, nameStart: at };
    if (end === null) {
      calls.push(nothing);
      continue;
    }
    parts.push({ start, end });
    const last = parts.at(-1) ?? { start, end };
    const string = stringIn(uncommented(last.start, last.end), last.start);
    const [, namespace, expression, name] = string === null ? [] : (OF_NAMESPACE.exec(string.text) ?? []);
    const alone = parts.length === 1;
    // `ns:Name` alone, `{!...}:Name` alone, or `:Name` after other parts.
    const known =
      string !== null &&
      name !== undefined &&
      (alone
        ? namespace !== undefined || expression !== undefined
        : namespace === undefined && expression === undefined);
    calls.push(
      known
        ? { ...nothing, namespace: namespace ?? null, name, nameStart: string.start + string.text.length - name.length }
        : nothing,
    );
  }
  return calls;
}

/**
 * The text of a part that is one string in quotes and holds no escape, with the index of its text. The part is given as
 * written from the index `start` on, with a space for each character of a comment.
 */
function stringIn(written: string, start: number): { text: string; start: number } | null {
  const trimmed = written.trim();
  const quote = trimmed.charAt(0);
  if (trimmed.length < 2 || (quote !== "'" && quote !== '"') || !trimmed.endsWith(quote)) return null;
  const inner = trimmed.slice(1, -1);
  if (inner.includes(quote) || inner.includes('\\')) return null;
  return { text: inner, start: start + written.indexOf(trimmed) + 1 };
}

/** A static resource, a page or a label in an expression. */
interface GlobalAt {
  readonly global: 'resource' | 'page' | 'label';
  /** The index of its `$`. */
  readonly at: number;
  /** The index of the end of its expression. */
  readonly end: number;
  /** Its name, `ns.Name` for a label of a namespace, or `null` where the expression writes it in another form. */
  readonly name: string | null;
  /** The index of its name. */
  readonly nameStart: number;
}

/**
 * The static resources, the pages and the labels that the expressions of a text name, `{!...}` (decision records 0205
 * and 0208), and the index of each expression that is not closed. A string in an expression is no name. An expression
 * ends at its `}` outside a string, and an expression in it, `{!...}`, is a part of it, as Salesforce saves a page that
 * writes `{!IF({!a} != null, {!a}, '')}`. One that meets another `{` outside a string, or the end of the text, before
 * its end is not closed: nothing of it is read, and the next expression is looked for after its `{!`. A label of a
 * namespace of Salesforce gives nothing. `written` is each expression as it is written, and of one that is not closed
 * what follows on its line.
 */
function globalsIn(text: string): { globals: GlobalAt[]; unclosed: number[]; written: string[] } {
  const globals: GlobalAt[] = [];
  const unclosed: number[] = [];
  const written: string[] = [];
  for (let open = text.indexOf('{!'); open !== -1;) {
    const here: Omit<GlobalAt, 'end'>[] = [];
    let quote = 0;
    let end = -1;
    // How many expressions in the expression are open.
    let inner = 0;
    for (let at = open + 2; at < text.length; at += 1) {
      const code = text.charCodeAt(at);
      // A file of Visualforce is XML, so a quote in the value of an attribute can be written as an entity.
      const mark = code === 0x27 || code === 0x22 || code === 0x26 ? quoteAt(text, at) : 0;
      if (quote !== 0) {
        if (code === 0x5c) at += 1;
        else if (mark === quote) quote = 0;
      } else if (mark !== 0) quote = mark;
      else if (code === 0x7d) {
        if (inner === 0) {
          end = at;
          break;
        }
        inner -= 1;
      } else if (code === 0x7b) {
        if (text.charCodeAt(at + 1) !== 0x21) break;
        inner += 1;
        at += 1;
      } else if (code === 0x24 && !isNamePart(text.charCodeAt(at - 1))) {
        const word = GLOBAL_WORD.exec(text.slice(at, at + 10))?.[1]?.toLowerCase();
        if (word === undefined) continue;
        const nameStart = at + word.length + 2;
        if (word === 'label') {
          LABEL.lastIndex = at;
          const [, first, second] = LABEL.exec(text) ?? [];
          // A label of a namespace of Salesforce, as `$Label.site.Name` of the pages of a site, is no custom label.
          if (first !== undefined && second !== undefined && SALESFORCE_NAMESPACES.has(foldName(first))) continue;
          const name = first === undefined ? null : second === undefined ? first : `${first}.${second}`;
          here.push({ global: 'label', at, name, nameStart });
        } else {
          GLOBAL.lastIndex = at;
          const name = GLOBAL.exec(text)?.[2] ?? null;
          here.push({ global: word === 'resource' ? 'resource' : 'page', at, name, nameStart });
        }
      }
    }
    if (end === -1) {
      unclosed.push(open);
      written.push(/^[^\r\n]*/.exec(text.slice(open))?.[0] ?? '');
      open = text.indexOf('{!', open + 2);
    } else {
      for (const one of here) globals.push({ ...one, end });
      written.push(text.slice(open, end));
      open = text.indexOf('{!', end + 1);
    }
  }
  return { globals, unclosed, written };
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
 * - A label `ns.Name` is the label `ns__Name` of the package `ns`, and `c.Name` the label `Name`, as a label of an Aura
 *   component (decision record 0208).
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
  const reference = (named: NameAt, target: Target, via = 'attribute', probable = false): Reference =>
    validateReference({
      from: owner.key,
      to: target.to,
      toType: target.toType,
      toNameRaw: named.name,
      kind: 'references',
      origin: 'parser:markup',
      confidence: probable ? 'probable' : 'confirmed',
      resolution: target.resolution,
      location: { file: owner.file, line: named.line, column: named.column },
      attrs: { via },
    });
  /** A component, a static resource or a page of the snapshot, by a name the page writes with or without a prefix. */
  const componentOf = (type: string, name: string): Target =>
    model.component(type, own(name, plainNamespaceOf(name) !== null));
  /** An Aura component, or a Lightning web component where the snapshot defines only that. */
  const lightningOf = (name: string): Target => {
    const aura = componentOf('AuraDefinitionBundle', name);
    if (aura.resolution === 'resolved') return aura;
    const web = componentOf('LightningComponentBundle', name);
    return web.resolution === 'resolved' ? web : aura;
  };
  /** A label, by `Name` or by `ns.Name`. */
  const labelOf = (name: string): Target => {
    const [first = '', second] = name.split('.');
    if (second === undefined) return componentOf('CustomLabel', first);
    return foldName(first) === 'c'
      ? componentOf('CustomLabel', second)
      : model.component('CustomLabel', `${first}__${second}`);
  };
  return [
    ...page.objects.map((named) => reference(named, objectOf(named.name))),
    ...page.classes.map((named) => reference(named, classOf(named.name))),
    ...page.components.map((named) => reference(named, componentOf('ApexComponent', named.name), 'tag')),
    ...page.resources.map((named) => reference(named, componentOf('StaticResource', named.name), 'merge-field')),
    ...page.pages.map((named) => reference(named, componentOf('ApexPage', named.name), 'merge-field')),
    ...page.included.map((named) => reference(named, componentOf('ApexPage', named.name))),
    ...page.labels.map((named) => reference(named, labelOf(named.name), 'merge-field')),
    ...page.started.map(({ call, at, built }) =>
      reference(
        at,
        call === 'use' ? componentOf('AuraDefinitionBundle', at.name) : lightningOf(at.name),
        'text',
        built,
      ),
    ),
  ];
}
