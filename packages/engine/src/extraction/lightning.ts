/**
 * What a Lightning web component refers to (decision record 0094): the JavaScript of its bundle for what it imports,
 * its style sheets for the style sheets they import (decision record 0194) and the components their selectors name
 * (decision record 0225), and its templates for the components they hold and the objects and fields that the attributes
 * of base components name. The JavaScript is read for its imports and for nothing else, a style sheet for its `@import`
 * and the elements its selectors name and for nothing else, and of a template only the names of elements and a few
 * attributes are read: no expression in braces.
 *
 * A reader here takes the names with their places out of one file. The names of objects, fields, labels, permissions
 * and components are resolved as every other reader's are (`raw-references.ts`). An Apex method is resolved against
 * the classes of the snapshot once they are read (`resolveApexImports`).
 */
import { buildKey, foldName, parseKey, type ComponentKey } from '../core/keys.ts';
import { validateReference, type Reference } from '../core/references.ts';
import { cut, type AnalysisIssue } from './analysed.ts';
import { readModule } from './javascript.ts';
import { readMarkup, type MarkupElement } from './markup.ts';
import type { ObjectModel } from './model.ts';
import { LONGEST_TEXT_SHOWN, type RawReference } from './raw-references.ts';
import { readSelectors, readStyle } from './styles.ts';
import { placesIn, valueOf, type NameAt } from './values.ts';
import { attributeOf, childOf, childrenOf, sourceOf, type TextDocument, type XmlDocument } from './xml.ts';

/** An Apex method a module imports, by the name of its class and its own, each with its place. */
export interface ApexImport {
  /** The namespace of a class of a managed package, as `ns` of `@salesforce/apex/ns.Class.method`. */
  readonly namespace: NameAt | null;
  readonly class: NameAt;
  readonly method: NameAt;
}

/** What one file of a bundle names, before the names are resolved. */
export interface BundleFileReading {
  readonly references: readonly RawReference[];
  /** The Apex methods a module imports. A template imports none. */
  readonly apex: readonly ApexImport[];
  readonly issues: readonly AnalysisIssue[];
  /** Whether the reader read the whole file. */
  readonly whole: boolean;
}

/** The name of an object, a field, a class, a method, a label, a permission or a component, as Salesforce allows it. */
export const ONE_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/** The modules of Salesforce that name no component: an import of them gives nothing. */
const NAMING_NOTHING: ReadonlySet<string> = new Set([
  '@salesforce/client',
  '@salesforce/community',
  '@salesforce/i18n',
  '@salesforce/site',
  '@salesforce/user',
  '@salesforce/userPermission',
]);

/**
 * The namespaces of the modules that Salesforce provides beside its base components, for pages of a chat, a store or a
 * site: `lightningsnapin/baseChatMessage`, `commerce/cartApi` (decision record 0256). Such a module names no component.
 */
const PROVIDED: ReadonlySet<string> = new Set(['lightning', 'lightningsnapin', 'commerce', 'experience']);

/** The prefixes of the modules of Salesforce whose names are read. */
const APEX = ['@salesforce/apex/', '@salesforce/apexContinuation/'];
const SCHEMA = '@salesforce/schema/';
const LABEL = '@salesforce/label/';
const PERMISSION = '@salesforce/customPermission/';
const RESOURCE = '@salesforce/resourceUrl/';
const CHANNEL = '@salesforce/messageChannel/';
const ASSET = '@salesforce/contentAssetUrl/';
/** The suffix that an import gives the name of a message channel, which the channel itself does not have. */
const CHANNEL_SUFFIX = '__c';
/**
 * A message channel of Salesforce, such as `lightning__tabClosed` of the tabs of a console, which an import names
 * without a suffix and which no snapshot holds: a letter, then letters, digits and single underscores, none at the end
 * (decision record 0204).
 */
const SALESFORCE_CHANNEL = /^lightning__[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$/;

/** The parts of a name between dots, each with its index in the text. */
export function partsOf(text: string, start: number): { name: string; start: number }[] {
  const parts: { name: string; start: number }[] = [];
  let at = start;
  for (const name of text.split('.')) {
    parts.push({ name, start: at });
    at += name.length + 1;
  }
  return parts;
}

/** The items of a list separated by commas, each without the spaces around it, with the index of its first character. */
export function listed(value: string, start: number): { name: string; start: number }[] {
  return [...value.matchAll(/[^,]+/g)].flatMap((match) => {
    const name = match[0].trim();
    return name === '' ? [] : [{ name, start: start + match.index + match[0].indexOf(name) }];
  });
}

/** `invoice-badge` of a tag `c-invoice-badge` is the component `invoiceBadge`. */
const componentOfTag = (tail: string): string => tail.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase());

/** The issue of a name in a file of a bundle that is not read. */
export function notRead(key: ComponentKey, file: string, at: NameAt, message: string): AnalysisIssue {
  return {
    severity: 'warning',
    code: 'NAME_NOT_READ',
    message: `${file}, line ${String(at.line)}: ${message}`,
    componentKey: key,
    details: { path: file, line: at.line, column: at.column },
  };
}

/**
 * Reads the imports of a module of a Lightning web component. An import of a module of Salesforce that names a
 * component refers to it: an Apex method, an object, a field, also across relationships, a label, a custom
 * permission, a static resource (decision record 0183), a message channel, by its name without the `__c` the import
 * writes after it, and an asset file (decision record 0191). An import of another component of the project (`c/name`)
 * refers to that component. An import of a module that names no component, of `lwc`, of a base module
 * (`lightning/...`), of a message channel of Salesforce (`lightning__Name`, decision record 0204) or of a module of
 * the same bundle gives nothing. Any other module, a name that is not built like
 * one and an import while the code runs are not read, and a warning says so.
 */
export function readLightningScript(key: ComponentKey, file: string, document: TextDocument): BundleFileReading {
  const { text } = document;
  const reading = readModule(text);
  const references: RawReference[] = [];
  const apex: ApexImport[] = [];
  const issues: AnalysisIssue[] = [];
  const nameAt = (name: string, index: number): NameAt => ({ name, ...placeOf(document, index) });
  for (const { what, start } of reading.unread) {
    const said =
      what === 'dynamic'
        ? 'a module is imported while the code runs, which is not read, so what it names is not known.'
        : 'an import or an export is of a form that is not known here, so what it names is not known.';
    issues.push(notRead(key, file, nameAt('', start), said));
  }
  for (const { specifier, start, end, escaped } of reading.imports) {
    const at = nameAt(specifier, start);
    if (escaped) {
      const written = `"${cut(text.slice(start, end), LONGEST_TEXT_SHOWN)}"`;
      issues.push(
        notRead(key, file, at, `the name of the module ${written} is written with an escape, and is not read.`),
      );
      continue;
    }
    const shown = `"${cut(specifier, LONGEST_TEXT_SHOWN)}"`;
    const slash = specifier.indexOf('/', specifier.startsWith('@') ? specifier.indexOf('/') + 1 : 0);
    const module = slash === -1 ? specifier : specifier.slice(0, slash);
    const prefix = APEX.find((one) => specifier.startsWith(one));
    const parts = (from: string): { name: string; start: number }[] =>
      partsOf(specifier.slice(from.length), start + from.length);
    const wrong = (all: readonly { name: string }[]): boolean => all.some((part) => !ONE_NAME.test(part.name));
    if (specifier === 'lwc' || (slash !== -1 && PROVIDED.has(module)) || specifier.startsWith('.')) continue;
    if (specifier === '@salesforce/apex' || NAMING_NOTHING.has(module)) continue;
    if (prefix !== undefined) {
      const named = parts(prefix);
      const [first, second, third] = named;
      if (wrong(named) || first === undefined || second === undefined || named.length > 3) {
        issues.push(notRead(key, file, at, `${shown} names no Apex method in a form that is known here.`));
      } else if (third === undefined) {
        apex.push({
          namespace: null,
          class: nameAt(first.name, first.start),
          method: nameAt(second.name, second.start),
        });
      } else {
        const { name, start: from } = third;
        apex.push({
          namespace: nameAt(first.name, first.start),
          class: nameAt(second.name, second.start),
          method: nameAt(name, from),
        });
      }
    } else if (specifier.startsWith(SCHEMA)) {
      const named = parts(SCHEMA);
      const [object, ...path] = named;
      if (wrong(named) || object === undefined) {
        issues.push(notRead(key, file, at, `${shown} names no object or field in a form that is known here.`));
      } else if (path.length === 0 || (path.length === 1 && foldName(path[0]?.name ?? '') === 'id')) {
        // The field `Id` is no component: an import of it names the object.
        references.push({ form: 'object', at: nameAt(object.name, object.start), via: 'import' });
      } else {
        // An import serves to read and to write a field, and the JavaScript is not followed.
        references.push({
          form: 'path',
          start: object.name,
          names: path.map((part) => nameAt(part.name, part.start)),
          kind: 'references',
          through: 'references',
          via: 'import',
        });
      }
    } else if (specifier.startsWith(LABEL)) {
      const named = parts(LABEL);
      const [namespace, label] = named;
      if (wrong(named) || namespace === undefined || label === undefined || named.length !== 2) {
        issues.push(notRead(key, file, at, `${shown} names no label in a form that is known here.`));
      } else {
        const fullName = foldName(namespace.name) === 'c' ? label.name : `${namespace.name}__${label.name}`;
        references.push({
          form: 'component',
          type: 'CustomLabel',
          at: nameAt(label.name, label.start),
          fullName,
          via: 'import',
        });
      }
    } else if (specifier.startsWith(PERMISSION)) {
      const name = specifier.slice(PERMISSION.length);
      if (!ONE_NAME.test(name)) {
        issues.push(notRead(key, file, at, `${shown} names no custom permission in a form that is known here.`));
      } else {
        references.push({
          form: 'component',
          type: 'CustomPermission',
          at: nameAt(name, start + PERMISSION.length),
          via: 'import',
        });
      }
    } else if (specifier.startsWith(RESOURCE)) {
      // The address of a static resource: Salesforce checks the name when it saves the component (decision record
      // 0183). A file inside the resource is named after the address, in the code, which is not read.
      const name = specifier.slice(RESOURCE.length);
      if (!ONE_NAME.test(name)) {
        issues.push(notRead(key, file, at, `${shown} names no static resource in a form that is known here.`));
      } else {
        references.push({
          form: 'component',
          type: 'StaticResource',
          at: nameAt(name, start + RESOURCE.length),
          via: 'import',
        });
      }
    } else if (specifier.startsWith(CHANNEL) && SALESFORCE_CHANNEL.test(specifier.slice(CHANNEL.length))) {
      // A message channel of Salesforce gives nothing, as a module of Salesforce does.
    } else if (specifier.startsWith(CHANNEL)) {
      // `Name__c` of the import is the channel `Name`, and `ns__Name__c` the channel `ns__Name` of a package.
      const name = specifier.slice(CHANNEL.length);
      const bare = name.slice(0, -CHANNEL_SUFFIX.length);
      if (!ONE_NAME.test(name) || !name.toLowerCase().endsWith(CHANNEL_SUFFIX) || !ONE_NAME.test(bare)) {
        issues.push(notRead(key, file, at, `${shown} names no message channel in a form that is known here.`));
      } else {
        references.push({
          form: 'component',
          type: 'LightningMessageChannel',
          at: nameAt(name, start + CHANNEL.length),
          fullName: bare,
          via: 'import',
        });
      }
    } else if (specifier.startsWith(ASSET)) {
      // The address of an asset file, which Salesforce checks as that of a static resource.
      const name = specifier.slice(ASSET.length);
      if (!ONE_NAME.test(name)) {
        issues.push(notRead(key, file, at, `${shown} names no asset file in a form that is known here.`));
      } else {
        references.push({
          form: 'component',
          type: 'ContentAsset',
          at: nameAt(name, start + ASSET.length),
          via: 'import',
        });
      }
    } else if (specifier.startsWith('c/')) {
      const name = specifier.slice(2);
      if (!ONE_NAME.test(name)) {
        issues.push(notRead(key, file, at, `${shown} names no component in a form that is known here.`));
      } else {
        references.push({
          form: 'component',
          type: 'LightningComponentBundle',
          at: nameAt(name, start + 2),
          via: 'import',
        });
      }
    } else {
      issues.push(
        notRead(
          key,
          file,
          at,
          `${shown} is no module of Salesforce or of the project that is known here, so nothing is read of its import.`,
        ),
      );
    }
  }
  if (reading.stop !== null) issues.push(stopped(key, file, document, reading.stop.at, NOT_CLOSED[reading.stop.what]));
  return { references, apex, issues, whole: reading.stop === null };
}

/**
 * Reads a style sheet of a Lightning web component: its imports, at the start of the file (decision record 0194), and
 * the components the selectors of its rules name (decision record 0225). An import of the style sheet of another
 * component of the project (`@import 'c/name'`) refers to that component, as an import of its module does, with the
 * origin of the reader of modules and the `via` `import`: the compiler of Lightning web components makes such an import
 * an import of a module `[my reading]`. An import of a style sheet of the same bundle (`./name.css`) gives nothing. Any
 * other style sheet, a name that is not built like one or is written with an escape, an import that names no style
 * sheet by a string and one not written in small letters are not read, and a warning says so.
 *
 * A selector that names the element of a component of the project (`c-name`) refers to that component, with the same
 * origin and the `via` `selector`, read in lower case as a tag of a template is. The element of a base component
 * (`lightning-name`) gives nothing. An element of another namespace, a name that is not built like one, one written
 * with an escape or after the `|` of a namespace of CSS, and the element of a component in the brackets of a
 * pseudo-class that is not known here, in a selector that holds what no selector of CSS does or in the block of the
 * rule of such a selector are not read, and a warning says so.
 */
export function readLightningStyle(key: ComponentKey, file: string, document: TextDocument): BundleFileReading {
  const { text } = document;
  const reading = readStyle(text);
  const references: RawReference[] = [];
  const issues: AnalysisIssue[] = [];
  const nameAt = (name: string, index: number): NameAt => ({ name, ...placeOf(document, index) });
  for (const { what, start } of reading.unread) {
    const said =
      what === 'case'
        ? 'an import is not written in small letters, which the compiler may not take for one, so it is not read.'
        : 'an import names no style sheet by a string, so what it imports is not known.';
    issues.push(notRead(key, file, nameAt('', start), said));
  }
  for (const { specifier, start, end, escaped } of reading.imports) {
    const at = nameAt(specifier, start);
    if (escaped) {
      const written = `"${cut(text.slice(start, end), LONGEST_TEXT_SHOWN)}"`;
      issues.push(
        notRead(key, file, at, `the name of the style sheet ${written} is written with an escape, and is not read.`),
      );
      continue;
    }
    if (specifier.startsWith('.')) continue;
    const shown = `"${cut(specifier, LONGEST_TEXT_SHOWN)}"`;
    const name = specifier.startsWith('c/') ? specifier.slice(2) : null;
    if (name !== null && ONE_NAME.test(name)) {
      references.push({
        form: 'component',
        type: 'LightningComponentBundle',
        at: nameAt(name, start + 2),
        via: 'import',
      });
    } else if (name !== null) {
      issues.push(notRead(key, file, at, `${shown} names no component in a form that is known here.`));
    } else {
      issues.push(
        notRead(
          key,
          file,
          at,
          `${shown} is no style sheet of the project that is known here, so nothing is read of its import.`,
        ),
      );
    }
  }
  const selectors = readSelectors(text);
  /** What is not read of the selectors, by the index of each name, to be said in the order of the file. */
  const unread: { index: number; issue: AnalysisIssue }[] = [];
  const say = (index: number, written: string, message: string): void => {
    unread.push({ index, issue: notRead(key, file, nameAt(written, index), message) });
  };
  for (const { name: written, start } of selectors.tags) {
    // The name of an element is read in lower case, as HTML reads it: the letters A to Z, and no other.
    const tag = lowered(written);
    const shown = `"${cut(written, LONGEST_TEXT_SHOWN)}"`;
    if (NO_CUSTOM_ELEMENTS.has(tag)) {
      // An element of SVG or MathML, which is that of no component.
    } else if (tag.startsWith('c-')) {
      const name = componentOfTag(tag.slice(2));
      if (ONE_NAME.test(name)) {
        references.push({
          form: 'component',
          type: 'LightningComponentBundle',
          at: nameAt(written.slice(2), start + 2),
          fullName: name,
          via: 'selector',
        });
      } else {
        say(start, written, `the selector ${shown} names no component in a form that is known here.`);
      }
    } else if (!tag.startsWith(OF_TEMPLATES.prefix)) {
      say(
        start,
        written,
        `the selector ${shown} names an element of a namespace that is not known here, so the component it names is not known.`,
      );
    }
  }
  for (const { what, start, end, within } of selectors.unread) {
    const written = text.slice(start, end);
    const shown = `"${cut(written, LONGEST_TEXT_SHOWN)}"`;
    if (what === 'escape') {
      say(start, written, `the name of an element ${shown} is written with an escape, and is not read.`);
    } else if (!lowered(written).startsWith('c-')) {
      // Only the element of a component of the project is said: what such brackets hold may be no selector.
    } else if (what === 'selector') {
      say(
        start,
        written,
        `${shown} stands in a selector that holds ${heldBy(within ?? '')} where no selector of CSS does, so it is not read as a component.`,
      );
    } else if (what === 'block') {
      const rule =
        within === undefined || within === ''
          ? 'a block that has no selector'
          : `the block of a rule whose selector holds ${heldBy(within)} where no selector of CSS does`;
      say(start, written, `${shown} stands in ${rule}, so it is not read as a component.`);
    } else if (what === 'prefix') {
      say(start, written, `${shown} stands after the "|" of a namespace of CSS, and is not read as a component.`);
    } else {
      const brackets =
        within === undefined || within === '' ? 'brackets' : `the brackets of "${cut(within, LONGEST_TEXT_SHOWN)}"`;
      say(
        start,
        written,
        `${shown} stands in ${brackets}, of which it is not known here whether they hold a selector, so it is not read as a component.`,
      );
    }
  }
  for (const { issue } of unread.sort((a, b) => a.index - b.index)) issues.push(issue);
  // Both readers stop at what is not closed, and at the start of a file at the same place: it is said once.
  const stops = [reading.stop, selectors.stop].filter((one) => one !== null).sort((a, b) => a.at - b.at);
  const [stop] = stops;
  if (stop !== undefined) issues.push(stopped(key, file, document, stop.at, NOT_CLOSED[stop.what]));
  return { references, apex: [], issues, whole: stop === undefined };
}

/**
 * What a selector holds that none does, as a message says it: a string by what it is, a character that is not shown by
 * its number, and anything else as written.
 */
function heldBy(within: string): string {
  if (within === '"' || within === "'") return 'a string';
  const code = within.charCodeAt(0);
  if (code < 0x20 || code === 0x7f) return `the character U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
  return `"${within}"`;
}

/** A name in small letters as HTML and CSS fold the name of an element: the letters A to Z, and no other. */
const lowered = (name: string): string => name.replace(/[A-Z]/g, (letter) => letter.toLowerCase());

/**
 * The names with a hyphen that are of elements of SVG and MathML. HTML keeps them from custom elements, so none is the
 * element of a component.
 */
const NO_CUSTOM_ELEMENTS: ReadonlySet<string> = new Set([
  'annotation-xml',
  'color-profile',
  'font-face',
  'font-face-format',
  'font-face-name',
  'font-face-src',
  'font-face-uri',
  'missing-glyph',
]);

/** The start of the `datasource` of a property, or of an attribute of a design, that names an Apex class. */
export const APEX_SOURCE = 'apex://';

/**
 * Reads the file of metadata of a Lightning web component (decision records 0183 and 0191). Of it the `datasource` of
 * each property of a target is read: `apex://Name` names the Apex class that gives the values the property can take in
 * the Lightning App Builder, and refers to it (`via` `datasource`). A list of values names nothing. And each object of
 * a target (`objects`), on whose pages or actions the component can stand, is referred to (`via` `target`). A class
 * or an object that is not built like a name is not read, and a warning says so. Nothing else of the file is read,
 * such as the type of a property.
 */
export function readLightningMeta(key: ComponentKey, file: string, document: XmlDocument): BundleFileReading {
  const references: RawReference[] = [];
  const issues: AnalysisIssue[] = [];
  const configs = childOf(document.root, 'targetConfigs');
  for (const config of configs === null ? [] : childrenOf(configs, 'targetConfig')) {
    const objects = childOf(config, 'objects');
    for (const object of objects === null ? [] : childrenOf(objects, 'object')) {
      const value = valueOf(object);
      if (value === null) continue;
      const at = placesIn(document, value)(0, value.value.length);
      if (ONE_NAME.test(at.name)) {
        references.push({ form: 'object', at, via: 'target' });
      } else {
        const shown = `"${cut(at.name, LONGEST_TEXT_SHOWN)}"`;
        issues.push(
          notRead(key, file, at, `the object ${shown} of a target is not built like a name, and is not read.`),
        );
      }
    }
    for (const property of childrenOf(config, 'property')) {
      const source = attributeOf(property, 'datasource')?.value;
      if (source === undefined) continue;
      const { value } = source;
      const from = value.length - value.trimStart().length;
      if (!value.slice(from).toLowerCase().startsWith(APEX_SOURCE)) continue;
      const name = value.slice(from + APEX_SOURCE.length).trimEnd();
      const index = from + APEX_SOURCE.length;
      // An empty name stands just after `apex://`, at the end of the value.
      const offset = index < value.length ? sourceOf(source, index).start : sourceOf(source, index - 1, index).end;
      const at = { name, ...placeOf(document, offset) };
      if (ONE_NAME.test(name)) {
        references.push({ form: 'component', type: 'ApexClass', at, via: 'datasource' });
      } else {
        const shown = `"${cut(value.trim(), LONGEST_TEXT_SHOWN)}"`;
        issues.push(
          notRead(key, file, at, `the data source ${shown} names no Apex class in a form that is known here.`),
        );
      }
    }
  }
  return { references, apex: [], issues, whole: true };
}

/** How the markup of a kind of component writes the base components that name an object or a field. */
export interface BaseComponents {
  /** The prefix of the folded names of the base components, as `lightning-`. */
  readonly prefix: string;
  /** The folded names of the attribute that names an object and of the one that names a field. */
  readonly object: string;
  readonly field: string;
  /** The folded names of the base components whose field is of the object of the form around them. */
  readonly fieldsOfForm: ReadonlySet<string>;
}

const OF_TEMPLATES: BaseComponents = {
  prefix: 'lightning-',
  object: 'object-api-name',
  field: 'field-name',
  fieldsOfForm: new Set(['lightning-input-field', 'lightning-output-field']),
};

/** Where the names a reader of markup takes out of a file go. */
export interface MarkupContext {
  readonly key: ComponentKey;
  readonly file: string;
  readonly nameAt: (name: string, index: number) => NameAt;
  readonly references: RawReference[];
  readonly issues: AnalysisIssue[];
}

/**
 * Reads the names of a base component: its literal object, which refers to the object, and the literal field of an
 * input or an output field, which refers to the field of the object of the form around it, both `probable`: the
 * markup names them as an attribute, which the base component reads. An expression in braces is not read. `outer`
 * is the object of the element around it, `null` where that names one in braces, and `undefined` where none names
 * one. Gives the object of the element itself, in the same way.
 */
export function readBaseComponent(
  context: MarkupContext,
  element: MarkupElement,
  outer: string | null | undefined,
  base: BaseComponents,
): string | null | undefined {
  const { key, file, nameAt, references, issues } = context;
  const tag = element.name.toLowerCase();
  let object = outer;
  for (const attribute of element.attributes) {
    const name = attribute.name.toLowerCase();
    const { value } = attribute;
    if (value === null || (name !== base.object && name !== base.field)) continue;
    const literal = !value.trimStart().startsWith('{');
    if (name === base.object) {
      object = literal && ONE_NAME.test(value) ? value : null;
      if (object !== null) {
        references.push({
          form: 'object',
          at: nameAt(value, attribute.valueStart),
          via: 'attribute',
          tier: 'probable',
        });
      } else if (literal) {
        issues.push(
          notRead(
            key,
            file,
            nameAt(value, attribute.valueStart),
            `the object "${cut(value, LONGEST_TEXT_SHOWN)}" is not built like the name of one.`,
          ),
        );
      }
    } else if (base.fieldsOfForm.has(tag) && literal) {
      const named = partsOf(value, attribute.valueStart).map((part) => nameAt(part.name, part.start));
      if (named.some((one) => !ONE_NAME.test(one.name))) {
        issues.push(
          notRead(
            key,
            file,
            nameAt(value, attribute.valueStart),
            `the field "${cut(value, LONGEST_TEXT_SHOWN)}" is not built like the name of one.`,
          ),
        );
      } else if (outer === undefined || outer === null) {
        // Nothing says which object the field is of: the form around it names none, or one in braces.
        references.push({ form: 'unfollowed', after: null, names: named, via: 'attribute', tier: 'probable' });
      } else {
        references.push({
          form: 'path',
          start: outer,
          names: named,
          kind: 'references',
          through: 'references',
          via: 'attribute',
          tier: 'probable',
        });
      }
    }
  }
  return object;
}

/**
 * Reads a template of a Lightning web component. A tag of a component of the project (`<c-name>`) refers to it. The
 * names of base components are read with `readBaseComponent`. An expression in braces is not read.
 */
export function readLightningTemplate(key: ComponentKey, file: string, document: TextDocument): BundleFileReading {
  const { text } = document;
  const reading = readMarkup(text);
  const references: RawReference[] = [];
  const issues: AnalysisIssue[] = [];
  const nameAt = (name: string, index: number): NameAt => ({ name, ...placeOf(document, index) });
  const context = { key, file, nameAt, references, issues };
  /** The object each element names with `object-api-name`, or that of the element around it. `null`: not known. */
  const objects: (string | null | undefined)[] = [];
  reading.elements.forEach((element, index) => {
    const tag = element.name.toLowerCase();
    const outer = element.parent === -1 ? undefined : objects[element.parent];
    if (tag.startsWith('c-')) {
      const tail = element.name.slice(2);
      // A tag is read in lower case, as HTML reads it.
      const name = componentOfTag(tag.slice(2));
      if (ONE_NAME.test(name)) {
        references.push({
          form: 'component',
          type: 'LightningComponentBundle',
          at: nameAt(tail, element.start + 2),
          fullName: name,
          via: 'tag',
        });
      } else
        issues.push(
          notRead(
            key,
            file,
            nameAt(tail, element.start),
            `the tag "${cut(element.name, LONGEST_TEXT_SHOWN)}" names no component in a form that is known here.`,
          ),
        );
    } else if (tag.includes('-') && !tag.startsWith(OF_TEMPLATES.prefix)) {
      issues.push(
        notRead(
          key,
          file,
          nameAt(element.name, element.start),
          `the tag "${cut(element.name, LONGEST_TEXT_SHOWN)}" is of a namespace that is not known here, so the component it names is not known.`,
        ),
      );
    }
    objects[index] = tag.startsWith(OF_TEMPLATES.prefix)
      ? readBaseComponent(context, element, outer, OF_TEMPLATES)
      : outer;
  });
  if (reading.stop !== null) issues.push(stopped(key, file, document, reading.stop.at, NOT_CLOSED[reading.stop.what]));
  return { references, apex: [], issues, whole: reading.stop === null };
}

/** What a reader of a file stopped in, as the warning says it. */
export const NOT_CLOSED = {
  string: 'a string',
  comment: 'a comment',
  template: 'a template',
  expression: 'a regular expression',
  tag: 'a tag',
  bracket: 'a bracket',
} as const;

/** The place of an index of a text. */
export function placeOf(document: TextDocument, index: number): { line: number; column: number } {
  const { line, column } = document.place(index);
  return { line, column };
}

/** The warning that a reader stopped before the end of a file, at a place, in something that is not closed. */
export function stopped(
  key: ComponentKey,
  file: string,
  document: TextDocument,
  index: number,
  what: string,
): AnalysisIssue {
  const { line, column } = placeOf(document, index);
  return {
    severity: 'warning',
    code: 'FILE_NOT_READ',
    message: `${file}, line ${String(line)}: ${what} is not closed, so the file was not read beyond it. What it names after that is not known.`,
    componentKey: key,
    details: { path: file, line, column },
  };
}

/**
 * The methods of each class of the snapshot by their name: of the top-level class only, since a component imports
 * no method of an inner class. A name that a class gives several methods, with other parameters, has all of them,
 * unless some of them are `@AuraEnabled`: a component can import only such a method, so then it has only those.
 */
export type ApexMethods = ReadonlyMap<ComponentKey, ReadonlyMap<string, readonly ComponentKey[]>>;

/** The methods of the classes of the snapshot, each with whether it is `@AuraEnabled`. */
export function apexMethodsOf(
  methods: Iterable<{ readonly key: ComponentKey; readonly auraEnabled: boolean }>,
): ApexMethods {
  const all = new Map<ComponentKey, Map<string, { key: ComponentKey; auraEnabled: boolean }[]>>();
  for (const { key, auraEnabled } of methods) {
    const { type, name, subs } = parseKey(key);
    const [only, ...more] = subs;
    if (type !== 'ApexClass' || only?.kind !== 'method' || more.length > 0) continue;
    const method = only.name.slice(0, only.name.indexOf('('));
    const of = buildKey({ type: 'ApexClass', fullName: name });
    const byName = all.get(of) ?? new Map<string, { key: ComponentKey; auraEnabled: boolean }[]>();
    byName.set(method, [...(byName.get(method) ?? []), { key, auraEnabled }]);
    all.set(of, byName);
  }
  return new Map(
    [...all].map(([of, byName]) => [
      of,
      new Map(
        [...byName].map(([method, found]) => {
          const enabled = found.filter((one) => one.auraEnabled);
          return [method, (enabled.length > 0 ? enabled : found).map((one) => one.key)];
        }),
      ),
    ]),
  );
}

/**
 * The calls of the Apex methods a module imports. A method of a class of the snapshot is the method of that name,
 * `confirmed`, and each of several of that name `probable`. A class that has no method of that name, whose code is
 * not read or that the snapshot does not hold is called with the name of the method in `attrs.method`, as Apex refers
 * to a method of a class whose code is not read.
 */
export function resolveApexImports(
  model: ObjectModel,
  methods: ApexMethods,
  owner: { readonly key: ComponentKey; readonly file: string },
  imports: readonly ApexImport[],
): Reference[] {
  return imports.flatMap(({ namespace, class: named, method }) => {
    const fullName = namespace === null ? named.name : `${namespace.name}__${named.name}`;
    const target = model.component('ApexClass', fullName);
    const found = target.to === null ? [] : (methods.get(target.to)?.get(foldName(method.name)) ?? []);
    const reference = (to: ComponentKey | null, confidence: 'confirmed' | 'probable', more = {}): Reference =>
      validateReference({
        from: owner.key,
        to,
        toType: 'ApexClass',
        toNameRaw: method.name,
        kind: 'calls',
        origin: 'parser:javascript',
        confidence,
        resolution: target.resolution,
        location: { file: owner.file, line: method.line, column: method.column },
        attrs: { via: 'import', ...more },
      });
    if (found.length === 0) return [reference(target.to, 'confirmed', { method: method.name })];
    const confidence = found.length === 1 ? 'confirmed' : 'probable';
    return found.map((key) => reference(key, confidence));
  });
}
