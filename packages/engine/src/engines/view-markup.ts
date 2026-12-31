/**
 * What is inside a component that is written in markup and code (decision record 0243): a Lightning web component, an
 * Aura component, a Visualforce page and a Visualforce component.
 *
 * Its file of metadata says little. What it is, what it can be set to and what it holds stands in its other files, which
 * are read with the readers of the analysis: the reader of markup gives the tags with their attributes, and the reader
 * of JavaScript the modules a file imports. Nothing is resolved: a name is shown as the file writes it, and what it
 * refers to is the question of `orglens impact --outgoing`. No expression and no code is read.
 *
 * What stands in another file than that of the metadata has no `line`, which is a line of that file: it says its `file`
 * and its `fileLine`. Each file is read apart from the others, the file of metadata among them, so that what one says is
 * shown where another cannot be read.
 */
import type { JsonValue } from '../core/errors.ts';
import { namesSecret } from '../core/redact.ts';
import { HIDDEN_CODE } from '../extraction/analysed.ts';
import { readModule } from '../extraction/javascript.ts';
import { NOT_CLOSED } from '../extraction/lightning.ts';
import { readMarkup, type MarkupElement } from '../extraction/markup.ts';
import { readText, type TextDocument } from '../extraction/xml.ts';
import { attributesBy, entries, flag, text, type AttributeTable } from './view-table.ts';
import {
  hiddenFiles,
  joined,
  noFacts,
  shownText,
  type ComponentToShow,
  type ComponentView,
  type Facts,
  type NotShown,
  type ShownAttributes,
  type ShownItem,
  type ShownSection,
  type SnapshotFiles,
} from './view.ts';

/** The types with a view here. */
export const MARKUP_TYPES: ReadonlySet<string> = new Set([
  'ApexComponent',
  'ApexPage',
  'AuraDefinitionBundle',
  'LightningComponentBundle',
]);

const VERSIONS: ReadonlySet<string> = new Set(['packageVersions']);
/** What the file of metadata of each type says of it. */
const OF_METADATA: Readonly<Record<string, AttributeTable>> = {
  ApexComponent: { label: text, description: text, apiVersion: text, packageVersions: entries(VERSIONS) },
  ApexPage: {
    label: text,
    description: text,
    apiVersion: text,
    availableInTouch: flag,
    confirmationTokenRequired: flag,
    packageVersions: entries(VERSIONS),
  },
  AuraDefinitionBundle: { description: text, apiVersion: text, type: text, packageVersions: entries(VERSIONS) },
  LightningComponentBundle: {
    masterLabel: text,
    description: text,
    apiVersion: text,
    isExposed: flag,
    runtimeNamespace: text,
  },
};

/** A file of a component as text. */
interface Read {
  readonly path: string;
  readonly document: TextDocument;
}

/** A file of markup as it was read. */
interface Markup {
  readonly read: Read;
  readonly tags: readonly MarkupElement[];
  /** The tags that each tag holds directly, by its index in `tags`. */
  readonly heldBy: ReadonlyMap<number, readonly MarkupElement[]>;
  /** The texts between the tags, by the index where each starts. */
  readonly texts: ReadonlyMap<number, string>;
}

/** What could not be read of the files of a component: the files whose content is hidden, and a sentence for each other. */
interface Problems {
  readonly hidden: string[];
  readonly failed: string[];
}

/**
 * The files of a component with one of some endings, as text, in their order. `declared` is the encoding the component
 * says they have, as an email template does of its body.
 */
function textsOf(
  files: readonly string[],
  endings: readonly string[],
  snapshot: SnapshotFiles,
  problems: Problems,
  declared: string | null = null,
): Read[] {
  return files.flatMap((path): Read[] => {
    if (!endings.some((ending) => path.endsWith(ending))) return [];
    const { document, issue } = readText(snapshot.read(path), declared);
    if (document === null) {
      problems.failed.push(`${path}: ${issue.message}`);
      return [];
    }
    if (document.text.trim() === HIDDEN_CODE) {
      problems.hidden.push(path);
      return [];
    }
    return [{ path, document }];
  });
}

const lineOf = ({ document }: Read, index: number): number => document.place(index).line;

/** The sentence for a file that a reader did not read to its end, and what follows from that. */
const stoppedIn = (
  read: Read,
  { at, what }: { readonly at: number; readonly what: keyof typeof NOT_CLOSED },
  so = 'what the file holds after it is not shown',
): string => `${read.path}, line ${String(lineOf(read, at))}: ${NOT_CLOSED[what]} is not closed, so ${so}.`;

/** The tags of a file of markup. Where the reader stopped before its end, what it read before is kept. */
function tagsOf(read: Read, problems: Problems): Markup {
  const { elements, texts, stop } = readMarkup(read.document.text);
  if (stop !== null) problems.failed.push(stoppedIn(read, stop));
  // Gone through once, so that a file of many tags is not searched again for each of them.
  const heldBy = new Map<number, MarkupElement[]>();
  for (const tag of elements) {
    const held = heldBy.get(tag.parent);
    if (held === undefined) heldBy.set(tag.parent, [tag]);
    else held.push(tag);
  }
  return { read, tags: elements, heldBy, texts: new Map(texts.map((one) => [one.start, one.text])) };
}

/** Whether two names of markup are one: markup compares the names of its tags and of their attributes without case. */
const same = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

/** What a tag says by an attribute. `null` where it has none of the name. The first of a name counts. */
const saidIn = (tag: MarkupElement | undefined, name: string): string | null =>
  tag?.attributes.find((attribute) => same(attribute.name, name))?.value ?? null;

/**
 * The attribute of a tag that holds the value of what the tag declares, by the name of the tag in small letters: the
 * default of an attribute, the value of a token.
 */
const VALUED_BY: ReadonlyMap<string, string> = new Map([
  ['apex:attribute', 'default'],
  ['aura:attribute', 'default'],
  ['aura:token', 'value'],
  ['design:attribute', 'default'],
]);

/**
 * The attributes of a tag as written, without those of some names. Of two of one name, the first counts here too. One
 * of the names `known` has that name, however the markup writes its letters, and any other the name the markup writes.
 * A value is masked where the name of its attribute says that it is a secret, and the value of what the tag declares
 * where the name of that, `of`, says so.
 */
function writtenIn(
  tag: MarkupElement,
  of: string,
  without: readonly string[],
  known: readonly string[] = [],
): Record<string, JsonValue> {
  const seen = new Set(without.map((name) => name.toLowerCase()));
  const valued = namesSecret(of) ? VALUED_BY.get(tag.name.toLowerCase()) : undefined;
  const written: [string, JsonValue][] = [];
  for (const { name, value } of tag.attributes) {
    const folded = name.toLowerCase();
    if (seen.has(folded)) continue;
    seen.add(folded);
    const shown = value === null ? null : shownText(value, namesSecret(name) || folded === valued);
    written.push([known.find((one) => one.toLowerCase() === folded) ?? name, shown]);
  }
  return Object.fromEntries(written);
}

/**
 * A tag of markup that declares something: its name, the attributes that can name what it declares, of which the first
 * that a tag has names its entry, and the other attributes the tables of the answers name. An attribute of the two
 * lists is shown under the name written here.
 */
type Declaring = readonly [tag: string, named: readonly string[], known: readonly string[]];
const AURA_ATTRIBUTE: Declaring = [
  'aura:attribute',
  ['name'],
  ['type', 'default', 'required', 'access', 'description'],
];
const AURA_METHOD: Declaring = ['aura:method', ['name'], ['action', 'access', 'description']];
// A handler of an event of a component has a name, and one of an event of the application names the event.
const AURA_HANDLER: Declaring = ['aura:handler', ['name', 'event'], ['action', 'value', 'phase']];
const AURA_EVENT: Declaring = ['aura:registerEvent', ['name'], ['type']];
const AURA_DEPENDENCY: Declaring = ['aura:dependency', ['resource'], ['type']];
// A component imports a library, and a set of tokens imports another set by its name.
const AURA_IMPORT: Declaring = ['aura:import', ['library', 'name'], ['property']];
const AURA_TOKEN: Declaring = ['aura:token', ['name'], ['value']];
const DESIGN_ATTRIBUTE: Declaring = [
  'design:attribute',
  ['name'],
  ['label', 'description', 'datasource', 'default', 'min', 'max', 'placeholder', 'required'],
];
const APEX_ATTRIBUTE: Declaring = [
  'apex:attribute',
  ['name'],
  ['type', 'description', 'required', 'default', 'access', 'assignTo', 'encode'],
];

/**
 * The tags of one name in files of markup, each as an entry with its attributes as written. `also` gives what an entry
 * says beside the attributes of its tag. That and where the entry stands have names of the view's own: an attribute of
 * the tag of such a name is kept apart, as `joined` does it.
 */
function declarations(
  markup: readonly Markup[],
  [tag, named, known]: Declaring,
  also: (file: Markup, at: number) => ShownAttributes = () => ({}),
): ShownItem[] {
  // A parameter of a method of an Aura component is written as an attribute in its tag, and is one of the method.
  const ofMethod = (file: Markup, element: MarkupElement): boolean =>
    same(tag, AURA_ATTRIBUTE[0]) && same(file.tags[element.parent]?.name ?? '', AURA_METHOD[0]);
  return markup.flatMap((file) =>
    file.tags.flatMap((element, at): ShownItem[] => {
      if (!same(element.name, tag) || ofMethod(file, element)) return [];
      const by = named.find((one) => saidIn(element, one) !== null);
      const name = by === undefined ? '' : (saidIn(element, by) ?? '');
      const own = { file: file.read.path, fileLine: lineOf(file.read, element.start), ...also(file, at) };
      const written = writtenIn(element, name, by === undefined ? [] : [by], [...named, ...known]);
      return [{ key: null, name, line: null, attributes: joined(own, written, new Set(Object.keys(own))) }];
    }),
  );
}

/** The parameters of a method of an Aura component: the attributes its tag holds, each as written. */
const parametersOf = ({ heldBy }: Markup, at: number): ShownAttributes => ({
  parameters: (heldBy.get(at) ?? [])
    .filter((one) => same(one.name, 'aura:attribute'))
    .map((one) => writtenIn(one, saidIn(one, 'name') ?? '', [], [...AURA_ATTRIBUTE[1], ...AURA_ATTRIBUTE[2]])),
});

/**
 * The components the markup of a file holds: each tag that `isOne` takes, once for a file, under the name the first one
 * writes, with the line of that one and how often the tag stands there.
 */
function held(markup: readonly Markup[], isOne: (name: string) => boolean): ShownItem[] {
  return markup.flatMap(({ read, tags }) => {
    const found = new Map<string, { readonly name: string; readonly first: number; times: number }>();
    for (const element of tags) {
      if (!isOne(element.name)) continue;
      const folded = element.name.toLowerCase();
      const one = found.get(folded);
      if (one === undefined) found.set(folded, { name: element.name, first: element.start, times: 1 });
      else one.times += 1;
    }
    return [...found.values()].map(({ name, first, times }) => ({
      key: null,
      name,
      line: null,
      attributes: { file: read.path, fileLine: lineOf(read, first), times },
    }));
  });
}

/** A list that markup writes in one attribute, with commas: the extensions of a page, the interfaces of a component. */
const listed = (value: string | null): string[] =>
  (value ?? '')
    .split(',')
    .map((one) => one.trim())
    .filter((one) => one !== '');

/**
 * What the first tag of a file of markup says: its name as `element`, each attribute of `known` under its own name, a
 * list where it is one of `lists`, and the others together as `inTag`. All are `null` or empty for no tag.
 */
function saidByFirstTag(
  first: MarkupElement | undefined,
  known: readonly string[],
  lists: ReadonlySet<string>,
): ShownAttributes {
  const facts = known.map((name): [string, JsonValue] => [
    name,
    lists.has(name) ? listed(saidIn(first, name)) : saidIn(first, name),
  ]);
  return {
    element: first?.name ?? null,
    ...Object.fromEntries(facts),
    inTag: first === undefined ? {} : writtenIn(first, '', known),
  };
}

const COMMENT = ['<!--', '-->'] as const;
const CDATA = ['<![CDATA[', ']]>'] as const;

/**
 * The text a tag holds behind its start tag, up to the next tag, without the white space around it: `Invoice__c` of
 * `<sfdc:object>Invoice__c</sfdc:object>`. A comment in it is no part of it, and what a section of `CDATA` holds is.
 * It is empty for a tag that closes itself and for one that holds a tag first.
 */
function textBehind({ read, texts }: Markup, tag: MarkupElement): string {
  const source = read.document.text;
  const last = tag.attributes.at(-1);
  const from = last === undefined ? tag.start + tag.name.length : last.valueStart + (last.value ?? last.name).length;
  // Behind the last attribute of a tag stands nothing but a quote, white space and a slash before the end of the tag.
  const end = source.indexOf('>', from);
  if (end === -1 || source[end - 1] === '/') return '';
  let text = '';
  for (let at = end + 1; ;) {
    const run = texts.get(at);
    const [open, close] = source.startsWith(COMMENT[0], at) ? COMMENT : CDATA;
    if (run !== undefined) {
      text += run;
      at += run.length;
    } else if (source.startsWith(open, at)) {
      const closed = source.indexOf(close, at + open.length);
      if (closed === -1) break;
      if (open === CDATA[0]) text += source.slice(at + open.length, closed);
      at = closed + close.length;
    } else break;
  }
  return text.trim();
}

/**
 * What the design file of an Aura component says beside the attributes it declares: its first tag, as `saidByFirstTag`
 * gives it, the objects whose pages the component can be put on, and the form factors it supports. `null` for a
 * component of which no design file is read.
 */
function designOf(design: Markup | undefined): JsonValue {
  if (design === undefined) return null;
  const tagsOfName = (name: string): MarkupElement[] => design.tags.filter((tag) => same(tag.name, name));
  return {
    ...saidByFirstTag(design.tags[0], [], new Set()),
    objects: tagsOfName('sfdc:object').map((tag) => textBehind(design, tag)),
    supportedFormFactors: tagsOfName('design:supportedFormFactor').map((tag) => saidIn(tag, 'type') ?? ''),
  };
}

/**
 * What is not shown where files of a component hold nothing that can be read, or are not read to their end. Where both
 * are so, the reason is that of the hidden files, and the sentence says both.
 */
function notShownOf({ hidden, failed }: Problems): NotShown | null {
  const [problem] = failed;
  const others = failed.length - 1;
  const more =
    others < 1
      ? ''
      : others === 1
        ? ' One more place of its files is not shown either.'
        : ` ${String(others)} more places of its files are not shown either.`;
  const notRead = problem === undefined ? '' : `${problem}${more}`;
  if (hidden.length === 0) return notRead === '' ? null : { reason: 'not-read', message: notRead };
  const said = hiddenFiles(hidden);
  return { reason: 'code-hidden', message: notRead === '' ? said : `${said} ${notRead}` };
}

/** The namespace of a tag: `c` of `c:invoiceBadge`. `null` for a tag of none, as one of HTML. */
const namespaceOf = (name: string): string | null =>
  name.includes(':') ? name.slice(0, name.indexOf(':')).toLowerCase() : null;
/** A tag of another namespace than that of the language itself. */
const componentOutside =
  (own: string) =>
  (tag: string): boolean => {
    const namespace = namespaceOf(tag);
    return namespace !== null && namespace !== own;
  };

/** The ending of the file of metadata of a component, behind the name of the file it describes. */
const METADATA_ENDING = '-meta.xml';

const LISTS_OF_PAGE: ReadonlySet<string> = new Set(['extensions']);
const LISTS_OF_AURA: ReadonlySet<string> = new Set(['implements']);
/** The endings of the files of an Aura component that are its markup. Its design is a file of its own. */
const AURA_MARKUP: readonly string[] = ['.cmp', '.app', '.evt', '.intf', '.tokens'];

/** The elements of SVG and MathML whose names have a hyphen, which are no components. */
const NO_COMPONENTS: ReadonlySet<string> = new Set([
  'annotation-xml',
  'color-profile',
  'font-face',
  'font-face-format',
  'font-face-name',
  'font-face-src',
  'font-face-uri',
  'missing-glyph',
]);

/** The sections of a Lightning web component that its file of metadata gives: what it can be set to on each target. */
function configurationOf(facts: Facts): ShownSection[] {
  const configurations: ShownItem[] = [];
  const properties: ShownItem[] = [];
  for (const one of facts.group('targetConfigs')?.each('targetConfig') ?? []) {
    const targets = one.attribute('targets') ?? '';
    for (const property of one.each('property')) {
      const name = property.attribute('name') ?? '';
      const required = property.attribute('required');
      properties.push({
        key: null,
        name,
        line: property.line,
        attributes: property.withRest(
          {
            targets,
            type: property.attribute('type'),
            label: property.attribute('label'),
            default: property.attribute('default'),
            required: required === 'true' ? true : required === 'false' ? false : required,
            description: property.attribute('description'),
          },
          // The targets are those of the configuration the property stands in, which its own tag does not say.
          { own: ['targets'] },
        ),
      });
    }
    configurations.push({
      key: null,
      name: targets,
      line: one.line,
      // A list is read where its element holds nothing else. Otherwise the answer has what the file writes there.
      attributes: one.withRest({
        objects: one.whole('objects', (list) => list.texts('object')) ?? [],
        supportedFormFactors:
          one.whole('supportedFormFactors', (list) =>
            list.each('supportedFormFactor').map((factor) => factor.attribute('type') ?? ''),
          ) ?? [],
      }),
    });
  }
  return [
    { name: 'targetConfigs', items: configurations },
    { name: 'properties', items: properties },
  ];
}

/** The modules the JavaScript of a Lightning web component imports, in the order of its files. */
function importsOf(files: readonly string[], snapshot: SnapshotFiles, problems: Problems): ShownItem[] {
  return textsOf(files, ['.js'], snapshot, problems).flatMap((read) => {
    const { imports, unread, stop } = readModule(read.document.text);
    for (const { what, start } of unread) {
      const form =
        what === 'dynamic' ? 'a module that the code imports while it runs' : 'an import of a form that is not known';
      problems.failed.push(`${read.path}, line ${String(lineOf(read, start))}: ${form} is not listed.`);
    }
    if (stop !== null) problems.failed.push(stoppedIn(read, stop));
    return imports.map((one): ShownItem => ({
      key: null,
      // A name that the code writes with an escape is shown as written, and the analysis does not read it either.
      name: one.escaped ? read.document.text.slice(one.start, one.end) : one.specifier,
      line: null,
      attributes: { file: read.path, fileLine: lineOf(read, one.start) },
    }));
  });
}

/**
 * What the body of a Visualforce email template says in its first tag: whom it is sent to and what it is about. Both
 * are `null` for a template of another kind, and for a body that does not start with the tag of a template. `encoding`
 * is the one the template says its body has.
 */
export function saidByTemplateBody(
  visualforce: boolean,
  files: readonly string[],
  snapshot: SnapshotFiles,
  encoding: string | null,
): { readonly attributes: ShownAttributes; readonly notShown: NotShown | null } {
  const problems: Problems = { hidden: [], failed: [] };
  const [body] = visualforce ? textsOf(files, ['.email'], snapshot, problems, encoding) : [];
  const reading = body === undefined ? null : readMarkup(body.document.text, 'first-element');
  if (body !== undefined && reading !== null && reading.stop !== null) {
    problems.failed.push(stoppedIn(body, reading.stop, 'the first tag of the body is not read'));
  }
  const [first] = reading?.elements ?? [];
  const tag = first !== undefined && same(first.name, 'messaging:emailTemplate') ? first : undefined;
  return {
    attributes: { recipientType: saidIn(tag, 'recipientType'), relatedToType: saidIn(tag, 'relatedToType') },
    notShown: notShownOf(problems),
  };
}

/**
 * Shows a Lightning web component, an Aura component, a Visualforce page or a Visualforce component. `facts` are those
 * of its file of metadata. They are `null` where that file cannot be read, and then `unread` says why: what its other
 * files say is shown all the same.
 */
export function viewOfMarkup(
  type: string,
  { name, path }: ComponentToShow,
  files: readonly string[],
  facts: Facts | null,
  unread: NotShown | null,
  snapshot: SnapshotFiles,
): ComponentView {
  facts?.named(name);
  const problems: Problems = { hidden: [], failed: [] };
  if (unread?.reason === 'code-hidden' && path !== null) problems.hidden.push(path);
  else if (unread !== null) problems.failed.push(unread.message);
  const said = facts ?? noFacts();
  const metadata = attributesBy(said, OF_METADATA[type] ?? {});
  // The files below a folder `__tests__` of a Lightning web component are no part of the component in an org. The folder
  // of the component is that of its file of metadata, and a folder of that name above it plays no part.
  const folder = path === null ? '' : path.slice(0, path.lastIndexOf('/') + 1);
  const ofTests = (file: string): boolean =>
    type === 'LightningComponentBundle' &&
    (file.startsWith(folder) ? file.slice(folder.length) : file).split('/').includes('__tests__');
  const read = files.filter((file) => !ofTests(file));
  const markupOf = (...endings: readonly string[]): Markup[] =>
    textsOf(read, endings, snapshot, problems).map((one) => tagsOf(one, problems));
  // The markup of the component itself is the file beside its file of metadata: `tally.cmp` of `tally.cmp-meta.xml`.
  // Another file of markup in its folder declares what it declares, and says nothing of what the component is. A name
  // of a file is compared as Salesforce compares the names of components, without case, and of two files whose names
  // differ only in case, the one that is written as the file of metadata is.
  const own = path?.endsWith(METADATA_ENDING) === true ? path.slice(0, -METADATA_ENDING.length) : path;
  const fileOf = (markup: readonly Markup[], named: string | null): Markup | undefined =>
    named === null
      ? undefined
      : (markup.find((file) => file.read.path === named) ?? markup.find((file) => same(file.read.path, named)));
  const firstTagOf = (markup: readonly Markup[]): MarkupElement | undefined => fileOf(markup, own)?.tags[0];
  // Its design is the file of its name with that ending.
  const ownDesign = own === null ? null : `${own.replace(/\.[^./]*$/, '')}.design`;
  let attributes: ShownAttributes;
  let sections: ShownSection[];

  if (type === 'LightningComponentBundle') {
    attributes = {
      ...metadata,
      // A list is read where its element holds nothing else. Otherwise the answer has what the file writes there.
      targets: said.whole('targets', (list) => list.texts('target')) ?? [],
      capabilities: said.whole('capabilities', (list) => list.texts('capability')) ?? [],
    };
    sections = [
      ...configurationOf(said),
      { name: 'imports', items: importsOf(read, snapshot, problems) },
      // A component in a template is a tag with a hyphen: `c-invoice-badge`, `lightning-card`.
      {
        name: 'components',
        items: held(markupOf('.html'), (tag) => tag.includes('-') && !NO_COMPONENTS.has(tag.toLowerCase())),
      },
    ];
  } else if (type === 'AuraDefinitionBundle') {
    const markup = markupOf(...AURA_MARKUP);
    const design = markupOf('.design');
    attributes = {
      ...metadata,
      ...saidByFirstTag(firstTagOf(markup), ['controller', 'extends', 'implements', 'access'], LISTS_OF_AURA),
      design: designOf(fileOf(design, ownDesign)),
    };
    sections = [
      { name: 'auraAttributes', items: declarations(markup, AURA_ATTRIBUTE) },
      { name: 'auraMethods', items: declarations(markup, AURA_METHOD, parametersOf) },
      { name: 'handlers', items: declarations(markup, AURA_HANDLER) },
      { name: 'registeredEvents', items: declarations(markup, AURA_EVENT) },
      { name: 'dependencies', items: declarations(markup, AURA_DEPENDENCY) },
      { name: 'auraImports', items: declarations(markup, AURA_IMPORT) },
      { name: 'tokens', items: declarations(markup, AURA_TOKEN) },
      { name: 'designAttributes', items: declarations(design, DESIGN_ATTRIBUTE) },
      { name: 'components', items: held(markup, componentOutside('aura')) },
    ];
  } else {
    const ofPage = type === 'ApexPage';
    const markup = markupOf(ofPage ? '.page' : '.component');
    const known = ofPage ? ['standardController', 'controller', 'extensions'] : ['controller', 'extensions', 'access'];
    attributes = { ...metadata, ...saidByFirstTag(firstTagOf(markup), known, LISTS_OF_PAGE) };
    sections = [
      ...(ofPage ? [] : [{ name: 'apexAttributes', items: declarations(markup, APEX_ATTRIBUTE) }]),
      // A component of the org or of a package, or one of Salesforce in another namespace, such as `chatter:feed`.
      { name: 'components', items: held(markup, componentOutside('apex')) },
    ];
  }
  return {
    file: path,
    line: facts === null ? null : facts.line,
    files,
    notShown: notShownOf(problems),
    attributes,
    sections,
    elements: said.rest(),
  };
}
