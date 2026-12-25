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
 * and its `fileLine`.
 */
import type { JsonValue } from '../core/errors.ts';
import { namesSecret } from '../core/redact.ts';
import { HIDDEN_CODE } from '../extraction/analyse.ts';
import { readModule } from '../extraction/javascript.ts';
import { NOT_CLOSED } from '../extraction/lightning.ts';
import { readMarkup, type MarkupElement } from '../extraction/markup.ts';
import { readText, type TextDocument } from '../extraction/xml.ts';
import { attributesBy, entries, flag, text, type AttributeTable } from './view-table.ts';
import {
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

/** A file of markup with its tags. */
type Markup = readonly [file: Read, tags: readonly MarkupElement[]];

/** What could not be read of the files of a component: the files whose content is hidden, and a sentence for each other. */
interface Problems {
  readonly hidden: string[];
  readonly failed: string[];
}

/** The folder a Lightning web component keeps its tests in, which are no part of the component in an org. */
const ofTests = (path: string): boolean => path.split('/').includes('__tests__');

/** The files of a component with one of some endings, as text, in their order. */
function textsOf(
  files: readonly string[],
  endings: readonly string[],
  snapshot: SnapshotFiles,
  problems: Problems,
): Read[] {
  return files.flatMap((path): Read[] => {
    if (!endings.some((ending) => path.endsWith(ending)) || ofTests(path)) return [];
    const { document, issue } = readText(snapshot.read(path));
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

/** The sentence for a file that a reader did not read to its end. */
const stoppedIn = (read: Read, { at, what }: { readonly at: number; readonly what: keyof typeof NOT_CLOSED }): string =>
  `${read.path}, line ${String(lineOf(read, at))}: ${NOT_CLOSED[what]} is not closed, so what the file holds after it is not shown.`;

/** The tags of a file of markup. Where the reader stopped before its end, what it read before is kept. */
function tagsOf(read: Read, problems: Problems): Markup {
  const { elements, stop } = readMarkup(read.document.text);
  if (stop !== null) problems.failed.push(stoppedIn(read, stop));
  return [read, elements];
}

/** Whether two names of markup are one: markup compares the names of its tags and of their attributes without case. */
const same = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

/** What a tag says by an attribute. `null` where it has none of the name. The first of a name counts. */
const saidIn = (tag: MarkupElement | undefined, name: string): string | null =>
  tag?.attributes.find((attribute) => same(attribute.name, name))?.value ?? null;

/** The value of an attribute of a tag, masked where its name, or the name it is the default of, says it is a secret. */
const valueOf = (name: string, value: string | null, of: string): JsonValue =>
  value === null ? null : shownText(value, namesSecret(name) || (same(name, 'default') && namesSecret(of)));

/** The attributes of a tag as written, without those of some names. Of two of one name, the first counts here too. */
const writtenIn = (tag: MarkupElement, of: string, without: readonly string[]): Record<string, JsonValue> =>
  Object.fromEntries(
    tag.attributes
      .filter(({ name }, at, all) => all.findIndex((one) => same(one.name, name)) === at)
      .filter(({ name }) => !without.some((one) => same(one, name)))
      .map(({ name, value }) => [name, valueOf(name, value, of)]),
  );

/**
 * The tags of one name in files of markup, each as an entry with its attributes as written. An entry is named by the
 * first of the attributes `named` that its tag has. `also` gives what an entry says beside the attributes of its tag.
 */
function declarations(
  markup: readonly Markup[],
  tag: string,
  named: readonly string[],
  also: (tags: readonly MarkupElement[], at: number) => ShownAttributes = () => ({}),
): ShownItem[] {
  return markup.flatMap(([read, tags]) =>
    tags.flatMap((element, at): ShownItem[] => {
      // A parameter of a method of an Aura component is written as an attribute, and is one of the method.
      if (!same(element.name, tag) || same(tags[element.parent]?.name ?? '', 'aura:method')) return [];
      const by = named.find((one) => saidIn(element, one) !== null);
      const name = by === undefined ? '' : (saidIn(element, by) ?? '');
      return [
        {
          key: null,
          name,
          line: null,
          attributes: {
            file: read.path,
            fileLine: lineOf(read, element.start),
            ...writtenIn(element, name, by === undefined ? [] : [by]),
            ...also(tags, at),
          },
        },
      ];
    }),
  );
}

/** The parameters of a method of an Aura component: the attributes its tag holds, each as written. */
const parametersOf = (tags: readonly MarkupElement[], at: number): ShownAttributes => ({
  parameters: tags
    .filter((one) => one.parent === at && same(one.name, 'aura:attribute'))
    .map((one) => writtenIn(one, saidIn(one, 'name') ?? '', [])),
});

/**
 * The components the markup of a file holds: each tag that `isOne` takes, once for a file, with the line of the first
 * and how often it stands there.
 */
function held(markup: readonly Markup[], isOne: (name: string) => boolean): ShownItem[] {
  return markup.flatMap(([read, tags]) => {
    const found = new Map<string, { readonly first: number; times: number }>();
    for (const element of tags) {
      if (!isOne(element.name)) continue;
      const one = found.get(element.name);
      if (one === undefined) found.set(element.name, { first: element.start, times: 1 });
      else one.times += 1;
    }
    return [...found].map(([name, { first, times }]) => ({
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

/**
 * What is not shown where files of a component hold nothing that can be read, or are not read to their end. Where both
 * are so, the reason is that of the hidden files, and the sentence says both.
 */
function notShownOf({ hidden, failed }: Problems): NotShown | null {
  const [first] = hidden;
  const [problem] = failed;
  const more = failed.length < 2 ? '' : ` ${String(failed.length - 1)} more places of its files are not shown either.`;
  const notRead = problem === undefined ? '' : `${problem}${more}`;
  if (first === undefined) return notRead === '' ? null : { reason: 'not-read', message: notRead };
  const which = hidden.length === 1 ? first : `${first} and ${String(hidden.length - 1)} more`;
  const said = `Salesforce hides the content of its files, as it does for a managed package: ${which} ${hidden.length === 1 ? 'holds' : 'hold'} "${HIDDEN_CODE}" and nothing else.`;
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
        attributes: {
          targets,
          type: property.attribute('type'),
          label: property.attribute('label'),
          default: property.attribute('default'),
          required: required === 'true' ? true : required === 'false' ? false : required,
          description: property.attribute('description'),
          ...property.others(),
        },
      });
    }
    configurations.push({
      key: null,
      name: targets,
      line: one.line,
      attributes: {
        objects: one.group('objects')?.texts('object') ?? [],
        supportedFormFactors: (one.group('supportedFormFactors')?.each('supportedFormFactor') ?? []).map(
          (factor) => factor.attribute('type') ?? '',
        ),
        ...one.others(),
      },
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
      name: one.specifier,
      line: null,
      attributes: { file: read.path, fileLine: lineOf(read, one.start) },
    }));
  });
}

/**
 * What the body of a Visualforce email template says in its first tag: whom it is sent to and what it is about. Both
 * are `null` for a template of another kind, and for a body that does not start with the tag of a template.
 */
export function saidByTemplateBody(
  visualforce: boolean,
  files: readonly string[],
  snapshot: SnapshotFiles,
): { readonly attributes: ShownAttributes; readonly notShown: NotShown | null } {
  const problems: Problems = { hidden: [], failed: [] };
  const [body] = visualforce ? textsOf(files, ['.email'], snapshot, problems) : [];
  const [first] = body === undefined ? [] : readMarkup(body.document.text, 'first-element').elements;
  const tag = first !== undefined && same(first.name, 'messaging:emailTemplate') ? first : undefined;
  return {
    attributes: { recipientType: saidIn(tag, 'recipientType'), relatedToType: saidIn(tag, 'relatedToType') },
    notShown: notShownOf(problems),
  };
}

/** Shows a Lightning web component, an Aura component, a Visualforce page or a Visualforce component. */
export function viewOfMarkup(
  type: string,
  { name, path }: ComponentToShow,
  files: readonly string[],
  facts: Facts,
  snapshot: SnapshotFiles,
): ComponentView {
  facts.named(name);
  const problems: Problems = { hidden: [], failed: [] };
  const metadata = attributesBy(facts, OF_METADATA[type] ?? {});
  const markupOf = (...endings: readonly string[]): Markup[] =>
    textsOf(files, endings, snapshot, problems).map((read) => tagsOf(read, problems));
  let attributes: ShownAttributes;
  let sections: ShownSection[];

  if (type === 'LightningComponentBundle') {
    attributes = {
      ...metadata,
      targets: facts.group('targets')?.texts('target') ?? [],
      capabilities: facts.group('capabilities')?.texts('capability') ?? [],
    };
    sections = [
      ...configurationOf(facts),
      { name: 'imports', items: importsOf(files, snapshot, problems) },
      // A component in a template is a tag with a hyphen: `c-invoice-badge`, `lightning-card`.
      {
        name: 'components',
        items: held(markupOf('.html'), (tag) => tag.includes('-') && !NO_COMPONENTS.has(tag)),
      },
    ];
  } else if (type === 'AuraDefinitionBundle') {
    const markup = markupOf(...AURA_MARKUP);
    const design = markupOf('.design');
    attributes = {
      ...metadata,
      ...saidByFirstTag(markup[0]?.[1][0], ['controller', 'extends', 'implements', 'access'], LISTS_OF_AURA),
    };
    sections = [
      { name: 'auraAttributes', items: declarations(markup, 'aura:attribute', ['name']) },
      { name: 'auraMethods', items: declarations(markup, 'aura:method', ['name'], parametersOf) },
      // A handler of an event of a component has a name, and one of an event of the application names the event.
      { name: 'handlers', items: declarations(markup, 'aura:handler', ['name', 'event']) },
      { name: 'registeredEvents', items: declarations(markup, 'aura:registerEvent', ['name']) },
      { name: 'dependencies', items: declarations(markup, 'aura:dependency', ['resource']) },
      { name: 'designAttributes', items: declarations(design, 'design:attribute', ['name']) },
      { name: 'components', items: held(markup, componentOutside('aura')) },
    ];
  } else {
    const ofPage = type === 'ApexPage';
    const markup = markupOf(ofPage ? '.page' : '.component');
    const known = ofPage ? ['standardController', 'controller', 'extensions'] : ['controller', 'extensions', 'access'];
    attributes = { ...metadata, ...saidByFirstTag(markup[0]?.[1][0], known, LISTS_OF_PAGE) };
    sections = [
      ...(ofPage ? [] : [{ name: 'apexAttributes', items: declarations(markup, 'apex:attribute', ['name']) }]),
      // A component of the org or of a package, or one of Salesforce in another namespace, such as `chatter:feed`.
      { name: 'components', items: held(markup, componentOutside('apex')) },
    ];
  }
  return {
    file: path,
    line: facts.line,
    files,
    notShown: notShownOf(problems),
    attributes,
    sections,
    elements: facts.rest(),
  };
}
