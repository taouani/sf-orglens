/**
 * What an Aura component refers to (decision records 0095, 0195 and 0199): its markup for its Apex controller, the
 * components it holds, extends and implements, the events it handles and fires, the objects of its attributes, the
 * fields that `force:recordData` loads, the objects and fields that base components name and the labels and the static
 * resources of its expressions, its design for the class of a data source and the objects it can stand on, its
 * JavaScript for the methods of its controller and for the labels, the static resources, the components and the events
 * it names, and its style sheets for whether they use a token, which the bundle of the tokens of the namespace holds
 * (decision record 0199). Of an expression only the names of labels and static resources are read, of the JavaScript
 * only its strings and the labels its comments name, and of a style sheet only its first use of a token.
 *
 * A reader here takes the names with their places out of one file. What a name is depends in part on what the
 * snapshot holds beyond the file: whether the type of an attribute is an object (`auraReferences`), and which method
 * of which class a string of the JavaScript names, once the classes are read and the controller of each component is
 * known (`resolveAuraActions`).
 */
import { foldName, type ComponentKey } from '../core/keys.ts';
import { validateReference, type Reference } from '../core/references.ts';
import { cut, type AnalysisIssue } from './analysed.ts';
import { readStrings } from './javascript.ts';
import {
  APEX_SOURCE,
  listed,
  NOT_CLOSED,
  notRead,
  ONE_NAME,
  partsOf,
  placeOf,
  readBaseComponent,
  stopped,
  type ApexMethods,
  type BaseComponents,
  type BundleFileReading,
  type MarkupContext,
} from './lightning.ts';
import { readMarkup, type MarkupElement } from './markup.ts';
import type { ObjectModel } from './model.ts';
import { plainNamespaceOf } from './names.ts';
import { readTokens } from './styles.ts';
import { LONGEST_TEXT_SHOWN, type RawReference } from './raw-references.ts';
import type { NameAt } from './values.ts';
import type { TextDocument } from './xml.ts';

/** What the markup of an Aura component says of it as a whole: its Apex controller and the component it extends. */
export interface AuraRoot {
  /** The full name of the class, as `ns__Class` for `ns.Class`. `null`: the markup names none. */
  readonly controller: string | null;
  /** The name of the component of the project it extends. `null`: it extends none. */
  readonly extends: string | null;
}

/** The names of a file of an Aura component whose meaning depends on what the snapshot holds beyond the file. */
interface AuraNames {
  /** The types of attributes that are one name. Each refers to the object where the model knows it as one. */
  readonly types: readonly NameAt[];
  /**
   * The fields that `force:recordData` loads, each with the type of the attribute it fills them into. `null`: the
   * markup does not say of what type that attribute is.
   */
  readonly loaded: readonly { readonly type: string | null; readonly names: readonly NameAt[] }[];
  /** The names after `c.` of the strings of the JavaScript, as `recentInvoices` of `'c.recentInvoices'`. */
  readonly actions: readonly NameAt[];
  /** Of the markup: what its first element says of the component. `null`: of the JavaScript. */
  readonly root: AuraRoot | null;
}

/** What one file of an Aura component names, before the names are resolved. */
export interface AuraFileReading extends BundleFileReading {
  readonly aura: AuraNames;
}

/**
 * The namespaces of Salesforce whose components, interfaces and events name nothing of the project: a tag, an
 * interface or an event of them gives nothing. By folded name.
 */
const OF_SALESFORCE: ReadonlySet<string> = new Set([
  'aura',
  'aurastorage',
  'chatter',
  'clients',
  'community',
  'design',
  'flexipage',
  'flowruntime',
  'force',
  'forcechatter',
  'forcecommunity',
  'lightning',
  'lightningcommunity',
  'lightningsnapin',
  'ltng',
  'salesforceidentity',
  'selfservice',
  'sfdc',
  'siteforce',
  'support',
  'ui',
  'wave',
]);

/** The first element of the markup of a component, an application, an event and an interface, by folded name. */
const DEFINITIONS: ReadonlySet<string> = new Set([
  'aura:component',
  'aura:application',
  'aura:event',
  'aura:interface',
]);

/** The base components of the markup of an Aura component that name an object or a field. */
const OF_AURA: BaseComponents = {
  prefix: 'lightning:',
  object: 'objectapiname',
  field: 'fieldname',
  fieldsOfForm: new Set(['lightning:inputfield', 'lightning:outputfield']),
};

/**
 * The attributes that name components of the project, by the folded name of their element: the events an element
 * handles and fires, and the components a component needs. `*` stands for the first element, the component itself,
 * which names the component it extends and the interfaces it implements.
 */
const NAMING_COMPONENTS: ReadonlyMap<string, readonly string[]> = new Map([
  ['*', ['extends', 'implements']],
  ['aura:handler', ['event']],
  ['aura:registerevent', ['type']],
  ['aura:dependency', ['resource']],
]);

/**
 * The type of an attribute that can be an object: one name, an array of it, or a list or a set of it. The markup is
 * XML, so it writes the brackets of a list as `&lt;` and `&gt;`.
 */
const TYPE =
  /^\s*(?:(?:list|set)\s*(?:<|&lt;)\s*([A-Za-z][A-Za-z0-9_]*)\s*(?:>|&gt;)|([A-Za-z][A-Za-z0-9_]*)(?:\s*\[\s*\])?)\s*$/di;

/** A label in an expression or in a string of the JavaScript: `$Label.namespace.Name`. */
const LABEL = /\$Label\.([A-Za-z][A-Za-z0-9_]*)\.([A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_.[])/y;

/** A label in a comment, which a point can follow where it ends a sentence: `// Uses $Label.c.Name.` */
const COMMENTED_LABEL = /\$Label\.([A-Za-z][A-Za-z0-9_]*)\.([A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_[]|\.[A-Za-z0-9_[])/y;

/**
 * A static resource in an expression or in a string of the JavaScript: `$Resource.Name`, where the name of one of a
 * package holds its prefix, `ns__Name` (decision record 0195). A path after it, as `+ '/css/all.css'`, is no part of
 * the name.
 */
const RESOURCE = /\$Resource\.([A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_.[])/y;

/** The name of a method of the controller in a string of the JavaScript: `c.name`. */
const ACTION = /^c\.[A-Za-z][A-Za-z0-9_]*$/;

/** A component of the project in a string of the JavaScript, `c:name`, or an event of it, `e.c:name`. */
const NAMED = /^(e\.)?c:([A-Za-z][A-Za-z0-9_]*)$/;

/** The quotes of a string in an expression of the markup, which is XML: the two characters, and their entities. */
const QUOTES: readonly (readonly [string, number])[] = [
  ["'", 0x27],
  ['"', 0x22],
  ['&apos;', 0x27],
  ['&quot;', 0x22],
  ['&#39;', 0x27],
  ['&#34;', 0x22],
];

/** The quote that is written at an index of a text of markup, as its character. `0`: none is. */
const quoteAt = (value: string, at: number): number =>
  QUOTES.find(([written]) => value.startsWith(written, at))?.[1] ?? 0;

const isNamePart = (code: number): boolean =>
  (code >= 0x61 && code <= 0x7a) || (code >= 0x41 && code <= 0x5a) || (code >= 0x30 && code <= 0x39) || code === 0x5f;

/** The full name of a label or a class of a namespace: `c` is the default namespace, of the project. */
const labelName = (namespace: string, name: string): string =>
  foldName(namespace) === 'c' ? name : `${namespace}__${name}`;

/**
 * Reads the markup of an Aura component: the file of a component, an application, an event or an interface, and the
 * file of its design.
 *
 * - The first element of a component, an application, an event or an interface names the Apex controller
 *   (`controller`), which it refers to, the component it extends and the interfaces it implements.
 * - A tag of the namespace `c` refers to the component of the project of that name: an Aura component, or a
 *   Lightning web component where the snapshot defines only that. So does a component it needs (`aura:dependency`).
 *   An event an element handles or registers refers to the Aura component of that name. Those of a namespace of
 *   Salesforce give nothing, and those of another namespace are not read, with a warning.
 * - The type of an attribute refers to the object where it is one, and `force:recordData` refers to the fields it
 *   loads, of the object of the attribute it fills, `probable`.
 * - The names of base components are read as those of a template of a Lightning web component are.
 * - A label in an expression, as `{!$Label.c.Name}`, in the value of an attribute or in a text, refers to the label,
 *   and a static resource, as `{!$Resource.Name}`, to the static resource. Nothing else of an expression is read.
 * - Of the file of the design, the Apex class that gives the values of an attribute (`datasource="apex://Name"`) and
 *   each object of `sfdc:objects`, on whose pages the component can stand, are referred to (decision record 0195).
 */
export function readAuraMarkup(key: ComponentKey, file: string, document: TextDocument): AuraFileReading {
  const { text } = document;
  const reading = readMarkup(text);
  const references: RawReference[] = [];
  const issues: AnalysisIssue[] = [];
  const nameAt = (name: string, index: number): NameAt => ({ name, ...placeOf(document, index) });
  const context: MarkupContext = { key, file, nameAt, references, issues };
  const types: NameAt[] = [];
  const loaded: { type: string | null; names: NameAt[] }[] = [];
  let root: { controller: string | null; extends: string | null } | null = null;
  const design = file.endsWith('.design');

  /**
   * The type of each attribute of the component, by the folded name of the attribute, where it is one name. An
   * `aura:attribute` in an `aura:method` is a parameter of the method, and no attribute that `v.name` reads.
   */
  const typeOf = new Map<string, string>();
  for (const element of reading.elements) {
    if (element.name.toLowerCase() !== 'aura:attribute') continue;
    if (reading.elements[element.parent]?.name.toLowerCase() === 'aura:method') continue;
    const name = valueOf(element, 'name');
    const type = valueOf(element, 'type');
    const named = type === null ? null : TYPE.exec(type.value);
    if (name !== null && named !== null) typeOf.set(foldName(name.value), named[1] ?? named[2] ?? '');
  }

  /** The object each element names with `objectApiName`, or that of the element around it. `null`: not known. */
  const objects: (string | null | undefined)[] = [];
  // The elements and the texts, in their order in the file.
  const texts = [...reading.texts];
  reading.elements.forEach((element, index) => {
    while (texts.length > 0 && (texts[0]?.start ?? 0) < element.start) {
      const one = texts.shift();
      if (one !== undefined) namesIn(context, one.text, one.start);
    }
    const tag = element.name.toLowerCase();
    const first = index === 0 && DEFINITIONS.has(tag);
    const colon = tag.indexOf(':');
    if (colon !== -1) {
      const local = element.name.slice(colon + 1);
      component(context, tag.slice(0, colon), local, element.start + colon + 1, element.name, 'tag');
    }
    if (first) root = { controller: namedController(context, element), extends: null };
    for (const attribute of element.attributes) {
      const name = attribute.name.toLowerCase();
      const { value } = attribute;
      if (value === null) continue;
      namesIn(context, value, attribute.valueStart);
      if (value.trimStart().startsWith('{')) continue;
      const naming = NAMING_COMPONENTS.get(first ? '*' : tag) ?? [];
      if (naming.includes(name)) {
        const extended = components(context, value, attribute.valueStart, name === 'resource');
        if (first && name === 'extends' && root !== null) root = { ...root, extends: extended[0] ?? null };
      } else if (tag === 'aura:attribute' && name === 'type') {
        const named = TYPE.exec(value);
        const [from] = named?.indices?.[1] ?? named?.indices?.[2] ?? [];
        const type = named?.[1] ?? named?.[2];
        if (type !== undefined && from !== undefined) types.push(nameAt(type, attribute.valueStart + from));
      }
    }
    if (tag === 'force:recorddata') {
      const fields = valueOf(element, 'fields');
      if (fields !== null && !fields.value.trimStart().startsWith('{')) {
        const target = valueOf(element, 'targetfields') ?? valueOf(element, 'targetrecord');
        const attribute =
          target === null ? null : /^\s*\{[!#]\s*v\.([A-Za-z][A-Za-z0-9_]*)\s*\}\s*$/.exec(target.value);
        const type = attribute?.[1] === undefined ? null : (typeOf.get(foldName(attribute[1])) ?? null);
        for (const { name, start } of listed(fields.value, fields.valueStart)) {
          const names = partsOf(name, start).map((part) => nameAt(part.name, part.start));
          if (names.some((one) => !ONE_NAME.test(one.name))) {
            issues.push(
              notRead(
                key,
                file,
                nameAt(name, start),
                `the field "${cut(name, LONGEST_TEXT_SHOWN)}" is not built like the name of one.`,
              ),
            );
          } else loaded.push({ type, names });
        }
      }
    }
    if (design && tag === 'design:attribute') designSource(context, element);
    if (design && tag === 'sfdc:object') designObject(context, text, element, texts, reading.elements[index + 1]);
    const outer = element.parent === -1 ? undefined : objects[element.parent];
    objects[index] = tag.startsWith(OF_AURA.prefix) ? readBaseComponent(context, element, outer, OF_AURA) : outer;
  });
  for (const one of texts) namesIn(context, one.text, one.start);
  if (reading.stop !== null) issues.push(stopped(key, file, document, reading.stop.at, NOT_CLOSED[reading.stop.what]));
  return { references, apex: [], issues, whole: reading.stop === null, aura: { types, loaded, actions: [], root } };
}

/** The value of the attribute of an element of a folded name, with the index of its first character. */
function valueOf(element: MarkupElement, name: string): { value: string; valueStart: number } | null {
  const attribute = element.attributes.find((one) => one.name.toLowerCase() === name);
  const { value = null, valueStart = 0 } = attribute ?? {};
  return value === null ? null : { value, valueStart };
}

/**
 * The Apex class that gives the values of an attribute of a design, `datasource="apex://Name"`, as in the file of
 * metadata of a Lightning web component (decision record 0195). A list of values names nothing.
 */
function designSource(context: MarkupContext, element: MarkupElement): void {
  const source = valueOf(element, 'datasource');
  if (source === null) return;
  const { value, valueStart } = source;
  const from = value.length - value.trimStart().length;
  if (!value.slice(from).toLowerCase().startsWith(APEX_SOURCE)) return;
  const name = value.slice(from + APEX_SOURCE.length).trimEnd();
  const at = context.nameAt(name, valueStart + from + APEX_SOURCE.length);
  if (ONE_NAME.test(name)) {
    context.references.push({ form: 'component', type: 'ApexClass', at, via: 'datasource' });
  } else {
    const shown = `"${cut(value.trim(), LONGEST_TEXT_SHOWN)}"`;
    context.issues.push(
      notRead(
        context.key,
        context.file,
        at,
        `the data source ${shown} names no Apex class in a form that is known here.`,
      ),
    );
  }
}

/** The end tag of an element `sfdc:object`. */
const END_OF_OBJECT = /<\/\s*sfdc:object\s*>/gi;

/**
 * The object an element `sfdc:object` of a design names, as its text between its tags, which refers to it with the
 * `via` `target`, as an object of a target of a Lightning web component does (decision record 0195). A comment beside
 * the name is no part of it. An element without its end tag gives nothing, and one that holds more than one text, a
 * section of `CDATA` or another element is not read, with a warning.
 */
function designObject(
  context: MarkupContext,
  text: string,
  element: MarkupElement,
  texts: readonly { start: number; text: string }[],
  next: MarkupElement | undefined,
): void {
  // The start tag ends at the first `>` after its last attribute. One that ends with `/>` holds nothing.
  const last = element.attributes.at(-1);
  const close = text.indexOf('>', last === undefined ? element.start : last.valueStart + (last.value?.length ?? 0));
  if (close === -1 || text.charCodeAt(close - 1) === 0x2f) return;
  END_OF_OBJECT.lastIndex = close;
  const end = END_OF_OBJECT.exec(text)?.index;
  if (end === undefined) return;
  const held = text.slice(close + 1, end);
  const inside = texts.filter((one) => one.start > close && one.start < end && one.text.trim() !== '');
  const [only] = inside;
  const whole = !held.includes('<![CDATA[') && (next === undefined || next.start > end);
  if (only !== undefined && inside.length === 1 && whole) {
    const name = only.text.trim();
    const at = context.nameAt(name, only.start + only.text.indexOf(name));
    if (ONE_NAME.test(name)) {
      context.references.push({ form: 'object', at, via: 'target' });
      return;
    }
    const shown = `"${cut(name, LONGEST_TEXT_SHOWN)}"`;
    context.issues.push(
      notRead(
        context.key,
        context.file,
        at,
        `the object ${shown} of the design is not built like a name, and is not read.`,
      ),
    );
  } else if (inside.length > 0 || !whole) {
    const shown = `"${cut(held.trim(), LONGEST_TEXT_SHOWN)}"`;
    context.issues.push(
      notRead(
        context.key,
        context.file,
        context.nameAt('', close + 1),
        `the object ${shown} of the design is not written as one text between its tags, and is not read.`,
      ),
    );
  }
}

/** The Apex controller the first element names, which it refers to, by its full name. */
function namedController(context: MarkupContext, element: MarkupElement): string | null {
  const controller = valueOf(element, 'controller');
  if (controller === null) return null;
  const value = controller.value.trim();
  const at = controller.valueStart + controller.value.indexOf(value);
  const parts = partsOf(value, at);
  const [first, second] = parts;
  if (first === undefined || parts.length > 2 || parts.some((part) => !ONE_NAME.test(part.name))) {
    const shown = `"${cut(value, LONGEST_TEXT_SHOWN)}"`;
    context.issues.push(
      notRead(
        context.key,
        context.file,
        context.nameAt(value, at),
        `${shown} names no Apex class in a form that is known here.`,
      ),
    );
    return null;
  }
  // `c` is the default namespace, of the project, as for a label.
  const fullName = second === undefined ? first.name : labelName(first.name, second.name);
  const named = second ?? first;
  context.references.push({
    form: 'component',
    type: 'ApexClass',
    at: context.nameAt(named.name, named.start),
    fullName,
    via: 'attribute',
  });
  return fullName;
}

/**
 * The components a value names, as `c:modalSaveEvent` or a list of interfaces, each of which refers to the component.
 * Gives the names of those of the project. `resource` is the value of `aura:dependency`, which can start with
 * `markup://`.
 */
function components(context: MarkupContext, value: string, start: number, resource: boolean): string[] {
  return listed(value, start).flatMap(({ name, start: at }) => {
    const bare = resource && name.startsWith('markup://') ? name.slice('markup://'.length) : name;
    const from = at + name.length - bare.length;
    const colon = bare.indexOf(':');
    if (colon === -1) {
      const shown = `"${cut(name, LONGEST_TEXT_SHOWN)}"`;
      context.issues.push(
        notRead(
          context.key,
          context.file,
          context.nameAt(name, at),
          `${shown} names no component in a form that is known here.`,
        ),
      );
      return [];
    }
    const local = bare.slice(colon + 1);
    const how = resource ? 'resource' : 'attribute';
    const named = component(context, bare.slice(0, colon).toLowerCase(), local, from + colon + 1, bare, how);
    return named ? [local] : [];
  });
}

/**
 * A component of a namespace by its name, `local` at the index `at`, as a tag or an attribute writes it: of the
 * project, which it refers to, of Salesforce, which gives nothing, or of another namespace, which is not read. Says
 * whether it is one of the project. A tag and the resource of `aura:dependency` can name a Lightning web component
 * as well: it is one where the snapshot defines only that. What a component extends, implements, handles or
 * registers is always of Aura.
 */
function component(
  context: MarkupContext,
  namespace: string,
  local: string,
  at: number,
  written: string,
  how: 'tag' | 'resource' | 'attribute',
): boolean {
  const shown = `"${cut(written, LONGEST_TEXT_SHOWN)}"`;
  const what = how === 'tag' ? `the tag ${shown}` : shown;
  if (namespace === 'c') {
    if (ONE_NAME.test(local)) {
      context.references.push({
        form: 'component',
        type: 'AuraDefinitionBundle',
        ...(how === 'attribute' ? {} : { orType: 'LightningComponentBundle' }),
        at: context.nameAt(local, at),
        via: how === 'tag' ? 'tag' : 'attribute',
      });
      return true;
    }
    context.issues.push(
      notRead(
        context.key,
        context.file,
        context.nameAt(local, at),
        `${what} names no component in a form that is known here.`,
      ),
    );
  } else if (!OF_SALESFORCE.has(namespace)) {
    context.issues.push(
      notRead(
        context.key,
        context.file,
        context.nameAt(written, at - namespace.length - 1),
        `${what} is of a namespace that is not known here, so the component it names is not known.`,
      ),
    );
  }
  return false;
}

/**
 * Reads the labels and the static resources in the expressions of a text, `{!...}` and `{#...}`, which refer to them:
 * `$Label.c.Name`, or `$Label.ns.Name` of a namespace, and `$Resource.Name` (decision record 0195). One of another form
 * is not read, with a warning. A string in an expression is no name, also where the markup writes its quotes as
 * entities, and an expression that is not closed is not read.
 */
function namesIn(context: MarkupContext, value: string, start: number): void {
  let index = 0;
  for (;;) {
    const open = value.slice(index).search(/\{[!#]/);
    if (open === -1) return;
    const from = index + open;
    const found: { at: number; namespace: string; name: string; nameStart: number }[] = [];
    const resources: { name: string; nameStart: number }[] = [];
    const unread: { at: number; what: 'label' | 'resource' }[] = [];
    let quote = 0;
    let end = -1;
    for (let at = from + 2; at < value.length; at += 1) {
      const code = value.charCodeAt(at);
      // The rest of an entity holds nothing that is read, so it is stepped over as any other character.
      const mark = code === 0x27 || code === 0x22 || code === 0x26 ? quoteAt(value, at) : 0;
      if (quote !== 0) {
        if (code === 0x5c) at += 1;
        else if (mark === quote) quote = 0;
      } else if (mark !== 0) quote = mark;
      else if (code === 0x7d) {
        end = at;
        break;
      } else if (code === 0x24 && value.startsWith('$Label', at) && !isNamePart(value.charCodeAt(at - 1))) {
        LABEL.lastIndex = at;
        const label = LABEL.exec(value);
        const [namespace, name] = [label?.[1], label?.[2]];
        if (namespace === undefined || name === undefined) unread.push({ at, what: 'label' });
        else found.push({ at, namespace, name, nameStart: at + '$Label.'.length + namespace.length + 1 });
      } else if (code === 0x24 && value.startsWith('$Resource', at) && !isNamePart(value.charCodeAt(at - 1))) {
        RESOURCE.lastIndex = at;
        const name = RESOURCE.exec(value)?.[1];
        if (name === undefined) unread.push({ at, what: 'resource' });
        else resources.push({ name, nameStart: at + '$Resource.'.length });
      }
    }
    if (end === -1) return;
    for (const one of found) {
      context.references.push({
        form: 'component',
        type: 'CustomLabel',
        at: context.nameAt(one.name, start + one.nameStart),
        fullName: labelName(one.namespace, one.name),
        via: 'merge-field',
      });
    }
    for (const { name, nameStart } of resources) {
      context.references.push({
        form: 'component',
        type: 'StaticResource',
        at: context.nameAt(name, start + nameStart),
        via: 'merge-field',
      });
    }
    for (const { at, what } of unread) {
      const shown = `"${cut(value.slice(at, end), LONGEST_TEXT_SHOWN)}"`;
      const kind = what === 'label' ? 'label' : 'static resource';
      context.issues.push(
        notRead(
          context.key,
          context.file,
          context.nameAt('', start + at),
          `the expression ${shown} names no ${kind} in a form that is known here.`,
        ),
      );
    }
    index = end + 1;
  }
}

/**
 * Reads the JavaScript of an Aura component: its controller, its helper or its renderer. A string `c.name` can name
 * a method of the Apex controller of the component, and refers to it once the methods are known
 * (`resolveAuraActions`), unless it is the action of the JavaScript that `getReference` takes. A string
 * `$Label.c.Name`, as `$A.get` takes it, refers to the label, a string `$Resource.Name` to the static resource
 * (decision record 0195), a string `c:name`, as `$A.createComponent` takes it, to the component of the project, and a
 * string `e.c:name`, as `$A.get` takes it, to the event, all `probable`: the code is not followed. A string of the
 * labels, of the static resources or of a component of another form, or joined with what stands before or after it, is
 * not read, with a warning. A label that a comment names refers to the label as well (decision record 0195).
 */
export function readAuraScript(key: ComponentKey, file: string, document: TextDocument): AuraFileReading {
  const { text } = document;
  const reading = readStrings(text);
  const references: RawReference[] = [];
  const actions: NameAt[] = [];
  const issues: AnalysisIssue[] = [];
  const nameAt = (name: string, index: number): NameAt => ({ name, ...placeOf(document, index) });
  for (const { value, start, end, escaped, argumentOf, joined } of reading.strings) {
    const shown = `"${cut(text.slice(start, end), LONGEST_TEXT_SHOWN)}"`;
    // `$Label` alone asks for every label where `get` takes it. Elsewhere, as in a comparison, it names nothing.
    if ((value === '$Label' && argumentOf === 'get') || value.startsWith('$Label.')) {
      LABEL.lastIndex = 0;
      const label = LABEL.exec(value);
      const [namespace, name] = [label?.[1], label?.[2]];
      if (escaped) {
        issues.push(
          notRead(key, file, nameAt('', start), `the string ${shown} is written with an escape, and is not read.`),
        );
      } else if (namespace === undefined || name === undefined || label?.[0] !== value || joined) {
        issues.push(
          notRead(
            key,
            file,
            nameAt('', start),
            `the string ${shown} names the labels while the code runs, so which label it names is not known.`,
          ),
        );
      } else {
        references.push({
          form: 'component',
          type: 'CustomLabel',
          at: nameAt(name, start + '$Label.'.length + namespace.length + 1),
          fullName: labelName(namespace, name),
          via: 'text',
          tier: 'probable',
        });
      }
    } else if ((value === '$Resource' && argumentOf === 'get') || value.startsWith('$Resource.')) {
      // `$Resource` alone where `get` takes it is read as `$Label` alone is: the code builds the name after it.
      RESOURCE.lastIndex = 0;
      const resource = RESOURCE.exec(value);
      const name = resource?.[1];
      if (escaped) {
        issues.push(
          notRead(key, file, nameAt('', start), `the string ${shown} is written with an escape, and is not read.`),
        );
      } else if (name === undefined || resource?.[0] !== value || joined) {
        issues.push(
          notRead(
            key,
            file,
            nameAt('', start),
            `the string ${shown} names a static resource while the code runs, so which one it names is not known.`,
          ),
        );
      } else {
        references.push({
          form: 'component',
          type: 'StaticResource',
          at: nameAt(name, start + '$Resource.'.length),
          via: 'text',
          tier: 'probable',
        });
      }
    } else if (ACTION.test(value) && !escaped && !joined && argumentOf !== 'getReference') {
      actions.push(nameAt(value.slice(2), start + 2));
    } else if (value.startsWith('c:') || value.startsWith('e.c:')) {
      const named = NAMED.exec(value);
      const [event, name] = [named?.[1], named?.[2]];
      if (escaped) {
        issues.push(
          notRead(key, file, nameAt('', start), `the string ${shown} is written with an escape, and is not read.`),
        );
      } else if (name === undefined || joined) {
        issues.push(
          notRead(
            key,
            file,
            nameAt('', start),
            joined
              ? `the string ${shown} names a component while the code runs, so which component it names is not known.`
              : `the string ${shown} names no component in a form that is known here.`,
          ),
        );
      } else {
        // An event is of Aura. A component the code makes can be a Lightning web component as well.
        references.push({
          form: 'component',
          type: 'AuraDefinitionBundle',
          ...(event === undefined ? { orType: 'LightningComponentBundle' } : {}),
          at: nameAt(name, start + value.length - name.length),
          via: 'text',
          tier: 'probable',
        });
      }
    }
  }
  // A label that a comment names refers to it too, `probable`, with the `via` `comment`: Salesforce documents such a
  // comment as the way to make known a label whose name the code builds, and reported such a pair (decision record
  // 0195). No line of the verdicts covers it. A label of another form in a comment gives nothing, and the point that
  // ends a sentence is no part of the name.
  for (const { start: from, end } of reading.comments) {
    const comment = text.slice(from, end);
    for (let index = comment.indexOf('$Label.'); index !== -1; index = comment.indexOf('$Label.', index + 1)) {
      if (isNamePart(comment.charCodeAt(index - 1))) continue;
      COMMENTED_LABEL.lastIndex = index;
      const label = COMMENTED_LABEL.exec(comment);
      const [namespace, name] = [label?.[1], label?.[2]];
      if (namespace === undefined || name === undefined) continue;
      const at = from + index;
      references.push({
        form: 'component',
        type: 'CustomLabel',
        at: nameAt(name, at + '$Label.'.length + namespace.length + 1),
        fullName: labelName(namespace, name),
        via: 'comment',
        tier: 'probable',
      });
    }
  }
  if (reading.stop !== null) issues.push(stopped(key, file, document, reading.stop.at, NOT_CLOSED[reading.stop.what]));
  return {
    references,
    apex: [],
    issues,
    whole: reading.stop === null,
    aura: { types: [], loaded: [], actions, root: null },
  };
}

/** The bundle of the tokens of a namespace, which the framework takes the tokens of its style sheets from. */
const DEFAULT_TOKENS = 'defaultTokens';

/**
 * Reads a style sheet of an Aura component (decision record 0199). Where it uses a token, `token(name)` or `t(name)`,
 * the component refers to the bundle of the tokens of its namespace, `defaultTokens`, `confirmed`, with the `via`
 * `style`, at the first use: as Salesforce documents it, the style sheets of a namespace take their tokens from that
 * bundle, also the standard ones, which it makes available by extending them. The name of the bundle does not stand in
 * the file: the reference stands at the name of the function. A component of a package names the bundle of its
 * package. Nothing else of a style sheet is read.
 */
export function readAuraStyle(key: ComponentKey, file: string, document: TextDocument): AuraFileReading {
  const reading = readTokens(document.text);
  const references: RawReference[] = [];
  const [first] = reading.uses;
  if (first !== undefined) {
    // The name of a component of a package holds the prefix of its package, as `ns__name`, and a name of the project
    // holds no two underscores in a row. A component of a package that a snapshot holds without its prefix names the
    // bundle of the project.
    const namespace = plainNamespaceOf(key.slice(key.indexOf(':') + 1));
    const prefix = namespace === null ? '' : `${namespace}__`;
    // The reference stands at the name of the function, `token` or `t`, and is to the bundle of that name.
    const written = document.text.startsWith('token(', first) ? 'token' : 't';
    references.push({
      form: 'component',
      type: 'AuraDefinitionBundle',
      at: { name: written, ...placeOf(document, first) },
      fullName: `${prefix}${DEFAULT_TOKENS}`,
      via: 'style',
    });
  }
  const issues =
    reading.stop === null ? [] : [stopped(key, file, document, reading.stop.at, NOT_CLOSED[reading.stop.what])];
  return {
    references,
    apex: [],
    issues,
    whole: reading.stop === null,
    aura: { types: [], loaded: [], actions: [], root: null },
  };
}

/**
 * The references of the names of a file of an Aura component that the model says what they are: the type of an
 * attribute that is an object refers to it, and a field that `force:recordData` loads to the field of the object
 * of the attribute it fills. Where that attribute is of no object, nothing says which object the field is of.
 */
export function auraReferences(model: ObjectModel, reading: AuraFileReading): RawReference[] {
  const { types, loaded } = reading.aura;
  const objects: RawReference[] = types
    .filter((at) => model.isObject(at.name))
    .map((at) => ({ form: 'object', at, via: 'attribute' }));
  const fields: RawReference[] = loaded.map(({ type, names }) =>
    type !== null && model.isObject(type)
      ? {
          form: 'path',
          start: type,
          names,
          kind: 'references',
          through: 'references',
          via: 'attribute',
          tier: 'probable',
        }
      : { form: 'unfollowed', after: null, names, via: 'attribute', tier: 'probable' },
  );
  return [...objects, ...fields];
}

/**
 * The Apex controllers whose methods the JavaScript of an Aura component can name: its own, then that of the
 * component it extends, and so on, since a component has the methods of the controllers of those it extends too. By
 * the folded name of the component, the nearest first.
 */
export function controllersOf(roots: ReadonlyMap<string, AuraRoot>, name: string): string[] {
  const controllers: string[] = [];
  const seen = new Set<string>();
  for (let at: string | null = foldName(name); at !== null && !seen.has(at);) {
    seen.add(at);
    const root = roots.get(at);
    if (root === undefined) break;
    if (root.controller !== null) controllers.push(root.controller);
    at = root.extends === null ? null : foldName(root.extends);
  }
  return controllers;
}

/**
 * The calls of the methods of the Apex controllers that the strings of the JavaScript of an Aura component name, all
 * `probable`. A string names a method where a controller is a class of the snapshot whose code is read and that has
 * an `@AuraEnabled` method of that name: a component calls only such a method. It is the method of the nearest such
 * controller. Any other string names an action of the JavaScript or an attribute, and gives nothing.
 */
export function resolveAuraActions(
  model: ObjectModel,
  enabled: ApexMethods,
  owner: { readonly key: ComponentKey; readonly file: string },
  controllers: readonly string[],
  actions: readonly NameAt[],
): Reference[] {
  if (actions.length === 0) return [];
  const classes = controllers.flatMap((controller) => {
    const target = model.component('ApexClass', controller);
    const methods = target.to === null ? undefined : enabled.get(target.to);
    return methods === undefined ? [] : [{ methods, resolution: target.resolution }];
  });
  return actions.flatMap((action) => {
    const name = foldName(action.name);
    const of = classes.find(({ methods }) => methods.has(name));
    return (of?.methods.get(name) ?? []).map((to) =>
      validateReference({
        from: owner.key,
        to,
        toType: 'ApexClass',
        toNameRaw: action.name,
        kind: 'calls',
        origin: 'parser:javascript',
        confidence: 'probable',
        resolution: of?.resolution ?? 'resolved',
        location: { file: owner.file, line: action.line, column: action.column },
        attrs: { via: 'text' },
      }),
    );
  });
}
