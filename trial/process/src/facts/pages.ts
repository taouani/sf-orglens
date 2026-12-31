/**
 * What a user opens: Visualforce pages and components, Lightning web components and Aura components. For each the
 * methods of Apex it runs, what it holds, what it writes with no Apex, and who is given access to it.
 *
 * Of a Lightning component the calls are those the analysis stores. Of a page the analysis stores the classes behind it
 * and not the methods, so the attributes `action` of its file are read here, with the reader of markup of the engine.
 * Of a script only the names of the remote actions it calls are read: a page or a component that writes from a script, through a form of Salesforce or through the user
 * interface API is told and counted. Its object is the one the markup writes out, or else the only one whose name or
 * whose fields the script imports.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier, Reference } from '../../../../packages/engine/src/core/references.ts';
import { readStrings } from '../../../../packages/engine/src/extraction/javascript.ts';
import { readMarkup, type MarkupElement } from '../../../../packages/engine/src/extraction/markup.ts';
import type { XmlElement } from '../../../../packages/engine/src/extraction/xml.ts';
import type { StoredSnapshot } from '../snapshot.ts';
import type { Files } from './files.ts';
import { isSetup, keyOf, nameIn, type Place } from './model.ts';
import { Part } from './part.ts';
import type { Grants } from './people.ts';

/** A method of Apex that a page or a component runs. */
interface ScreenMethod {
  readonly method: ComponentKey;
  /** The page or the component that names it, which can be one that the start holds. */
  readonly from: ComponentKey;
  /**
   * `import` and `text` as the analysis stores them, `action` for an attribute of a page, and `remoting` for the call of
   * a remote action in its script.
   */
  readonly via: string;
  readonly tier: ConfidenceTier;
  readonly place: Place;
  /** Whether the page runs it when it is opened, with no click. */
  readonly onLoad: boolean;
}

/** A write of records that passes no Apex the snapshot shows. */
interface DirectWrite {
  /**
   * `standard-controller`: `{!save}`, `{!quicksave}` or `{!delete}` of a page with a standard controller, which is read.
   * The others are counted and not read: `record-form` is a form of Salesforce in the markup, `ui-api` the user
   * interface API or Lightning Data Service in a script, `remoting` JavaScript remoting of a page.
   */
  readonly how: 'standard-controller' | 'record-form' | 'ui-api' | 'remoting';
  /** The object, where the markup writes it out, or where the script of a Lightning web component imports only one. */
  readonly object: ComponentKey | null;
  /**
   * `save`, `quicksave` or `delete` of a standard controller, and `create`, `update` or `delete` where a script or a
   * form says that it does nothing else.
   */
  readonly action?: string;
  readonly from: ComponentKey;
  readonly place: Place;
}

export interface ScreenFacts {
  readonly key: ComponentKey;
  /** `page`: a Visualforce page or component. `component`: a Lightning web component or an Aura component. */
  readonly kind: 'page' | 'component';
  readonly name: string;
  /** The top of its markup, or of the file of settings of a Lightning component. */
  readonly place: Place;
  /** The label its file gives it: `label` of a page, `masterLabel` of a Lightning web component. */
  readonly label: string | null;
  /** The pages and components it holds, includes, extends or imports, itself. */
  readonly holds: readonly ComponentKey[];
  readonly heldBy: readonly ComponentKey[];
  /**
   * Whether no other page or component holds it, or something else opens it as well. Of those that only hold each other,
   * the first by key is.
   */
  readonly outermost: boolean;
  /** What else names it: a flow, a page layout, an object, an application, a quick action. */
  readonly openedBy: readonly ComponentKey[];
  /**
   * Whether nothing in the snapshot can open it: a Lightning web component that its file does not expose, so no page,
   * app or action can hold it, that nothing names, in a project where no script opens a component by a name it does not
   * write out. Of any other a link or a page that is not read may lead there.
   */
  readonly shut: boolean;
  /** The methods it runs and those of everything it holds, each once per component that names it. */
  readonly methods: readonly ScreenMethod[];
  /** The constructors of the classes behind the page and what it holds, which run when it opens, with their classes. */
  readonly opens: readonly { readonly member: ComponentKey; readonly of: ComponentKey }[];
  /** What it and everything it holds write with no Apex. */
  readonly direct: readonly DirectWrite[];
  /** The object of the standard controller of a page. */
  readonly object: ComponentKey | null;
  /**
   * How many profiles and permission sets give access to the page, or for a Lightning component to the class of a
   * method it runs, as far as the snapshot holds such entries.
   */
  readonly who: Grants;
}

const SCREEN = /^(ApexPage|ApexComponent|LightningComponentBundle|AuraDefinitionBundle):[^#]*$/;
const isScreen = (key: ComponentKey): boolean => SCREEN.test(key);
const isPage = (key: ComponentKey): boolean => /^Apex(Page|Component):/.test(key);
const typeOf = (key: ComponentKey): string => key.slice(0, key.indexOf(':'));

/** The element of the file of settings that holds the label, by type. An Aura component has none. */
const LABEL_OF: Readonly<Record<string, string>> = {
  ApexPage: 'label',
  ApexComponent: 'label',
  LightningComponentBundle: 'masterLabel',
};
/** How one page or component names another without holding it: a link, a selector of a style, a comment. */
const NO_HOLD: ReadonlySet<string> = new Set(['merge-field', 'selector', 'style', 'comment']);
/** The actions every standard controller has that change a record. */
const STANDARD_WRITES: ReadonlySet<string> = new Set(['save', 'quicksave', 'delete']);
/** Those that change none. */
const STANDARD_OTHERS: ReadonlySet<string> = new Set(['cancel', 'edit', 'view', 'list', 'first', 'last', 'next']);
/** The forms of Salesforce that store a record: of a Lightning web component, and of an Aura component. */
const FORMS: ReadonlySet<string> = new Set([
  'lightning-record-form',
  'lightning-record-edit-form',
  'lightning:recordform',
  'lightning:recordeditform',
  'force:recordedit',
]);
const UI_API = /import\s*\{([^}]*)\}\s*from\s*['"]lightning\/uiRecordApi['"]/g;
/** A text that is a name as a whole, with the namespace a component can have in front: `'c:waiverList'`. */
const TEXT_OF_A_NAME = /(['"`])(c[:/]|c__)?([A-Za-z]\w*)\1/g;
/** What stands before the name of a component that is opened: `componentName: `, as in the address of a component. */
const NAMES_A_COMPONENT = /component_?name\w*['"]?\s*[:=(]\s*$/i;
/**
 * A script that opens a component whose name it does not write out as one text: `import(name)`, `import('c/' + name)`,
 * `$A.createComponent(name, …)`, `componentName: name`. Of several components made at once no name is read, so they count
 * as such a script too.
 */
const OPENS_ANY = new RegExp(
  [
    String.raw`\bimport\s*\((?!\s*(['"])[^'"\n]*\1\s*\))`,
    String.raw`\bcreateComponent\s*\((?!\s*(['"])[^'"\n]*\2\s*,)`,
    String.raw`\bcreateComponents\s*\(`,
    String.raw`\bcomponent(?:Name|Def)\b['"]?\s*(?::|=(?!=))(?!\s*(['"])[^'"\n]*\3\s*[,;}\n])`,
  ].join('|'),
);
const UI_API_WRITES = /\b(create|update|delete)Record\b/g;
/** Lightning Data Service of an Aura component, and the events that open the form of Salesforce. */
const AURA_WRITES = /\.(saveRecord|deleteRecord)\s*\(|\be\.force:(createRecord|editRecord)\b/;
/**
 * A call of a remote action in a script, with what it is given as a name, the name of one as an expression,
 * `$RemoteAction.Class.method`, and any call of the form `Name.method(`, which is one where the name is that of a class.
 */
const REMOTING =
  /\.remoting\s*\.\s*Manager\s*\.\s*invokeAction\s*\(\s*(?:(['"])([^'"\n]*)\1)?|\$RemoteAction\s*\.\s*([\w.]+)|(?<![\w$.])(\w+)\.(\w+)\s*\(/gi;
/** The class and the method at the end of a name, which a namespace can stand before. */
const REMOTE_NAME = /(\w+)\.(\w+)\s*\}?\s*$/;
/** A comment of the markup, or a script with what it holds. Whichever starts first holds the other. */
const COMMENT_OR_SCRIPT = /<!--[\s\S]*?-->|(<script\b[^>]*>)([\s\S]*?)<\/script\s*>/gi;

const blank = (text: string): string => text.replace(/[^\n]/g, ' ');

/** The text of a script with spaces in the place of its comments, so that every place in it stays. */
function scriptWithoutComments(text: string): string {
  let [read, from] = ['', 0];
  for (const { start, end } of readStrings(text).comments) {
    read += text.slice(from, start) + blank(text.slice(start, end));
    from = end;
  }
  return read + text.slice(from);
}

/** The same of a page, without the comments of its markup and those of its scripts. */
function pageWithoutComments(text: string): string {
  let [read, from] = ['', 0];
  for (const { 0: all, 1: tag, 2: script = '', index } of text.matchAll(COMMENT_OR_SCRIPT)) {
    const start = index + (tag?.length ?? 0);
    read += text.slice(from, start) + (tag === undefined ? blank(all) : scriptWithoutComments(script));
    from = start + (tag === undefined ? all : script).length;
  }
  return read + text.slice(from);
}

interface Own {
  methods: ScreenMethod[];
  opens: { member: ComponentKey; of: ComponentKey }[];
  direct: DirectWrite[];
  holds: Set<ComponentKey>;
  heldBy: Set<ComponentKey>;
  openedBy: Set<ComponentKey>;
  /** Whether anything else of the snapshot names it, in whatever way. */
  named: boolean;
  object: ComponentKey | null;
  /** The objects that a script imports, itself or a field of it. */
  imports: Set<ComponentKey>;
}

/** The folder of each file of the snapshot, with its files: a Lightning component is a folder. */
function foldersOf(paths: readonly string[]): Map<string, string[]> {
  const folders = new Map<string, string[]>();
  for (const path of paths) {
    const folder = path.slice(0, path.lastIndexOf('/'));
    const known = folders.get(folder);
    if (known === undefined) folders.set(folder, [path]);
    else known.push(path);
  }
  return folders;
}

const lineAt = (text: string, index: number): number => {
  let line = 1;
  for (let at = text.indexOf('\n'); at !== -1 && at < index; at = text.indexOf('\n', at + 1)) line += 1;
  return line;
};

/** The index of a place of the analysis in the text of its file. */
function indexOf(text: string, line: number, column: number): number {
  let start = 0;
  for (let left = line - 1; left > 0; left -= 1) start = text.indexOf('\n', start) + 1;
  return start + column - 1;
}

/** The elements by which a Lightning page and a tab name what they open. No reference of the analysis says it. */
const OPENS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  FlexiPage: { componentName: ['AuraDefinitionBundle', 'LightningComponentBundle'] },
  CustomTab: {
    auraComponent: ['AuraDefinitionBundle'],
    lwcComponent: ['LightningComponentBundle'],
    page: ['ApexPage'],
  },
};

/** The names of pages and components in an element and everything below it, each with the types it can be of. */
function openedIn(element: XmlElement, names: Readonly<Record<string, readonly string[]>>): ComponentKey[] {
  // A component of the project stands alone or with `c:`, and one of Salesforce or of a package with its namespace.
  const [, name] = /^(?:c:)?(\w+)$/i.exec(element.text?.value.trim() ?? '') ?? [];
  const own = name === undefined ? [] : (names[element.local] ?? []).flatMap((type) => keyOf(type, name) ?? []);
  return [...own, ...element.children.flatMap((one) => openedIn(one, names))];
}

/**
 * Reads every page and component of the snapshot. `supertypes` are the classes that a class extends, as `readApex`
 * found them: an action of a page can be a method of a class that its controller extends.
 */
export function readScreens(
  { components, references, files: tree }: StoredSnapshot,
  files: Files,
  supertypes: ReadonlyMap<ComponentKey, readonly ComponentKey[]>,
): Map<ComponentKey, ScreenFacts> {
  const own = new Map<ComponentKey, Own>();
  /** The components whose names the scripts of others write out as a text. */
  const namedInScripts = new Map<ComponentKey, Set<ComponentKey>>();
  for (const { key } of components.values()) {
    if (isScreen(key))
      own.set(key, {
        methods: [],
        opens: [],
        direct: [],
        holds: new Set(),
        heldBy: new Set(),
        openedBy: new Set(),
        named: false,
        object: null,
        imports: new Set(),
      });
  }
  if (own.size === 0) return new Map();

  /** The methods of each class that take no argument, by their folded names: only such a one can be an action. */
  const actions = new Map<ComponentKey, Map<string, ComponentKey>>();
  /** Every method of a class by its folded name, whatever its arguments are. */
  const methodsOf = new Map<ComponentKey, Map<string, ComponentKey[]>>();
  const constructors = new Map<ComponentKey, { readonly key: ComponentKey; readonly params: string }[]>();
  /** The classes whose code the snapshot shows something of. One of a managed package shows nothing. */
  const shown = new Set<ComponentKey>();
  for (const { key, parent } of components.values()) {
    if (parent !== null) shown.add(parent);
    const [, params] = /[#/]ctor:\(([^#]*)\)$/.exec(key) ?? [];
    if (parent !== null && params !== undefined)
      constructors.set(parent, [...(constructors.get(parent) ?? []), { key, params }]);
    const [, method] = /[#/]method:([^(/]+)\([^#]*\)$/.exec(key) ?? [];
    if (parent !== null && method !== undefined) {
      const known = methodsOf.get(parent) ?? new Map<string, ComponentKey[]>();
      methodsOf.set(parent, known.set(method, [...(known.get(method) ?? []), key]));
    }
    const [, name] = /[#/]method:([^(/]+)\(\)$/.exec(key) ?? [];
    if (parent === null || name === undefined) continue;
    const known = actions.get(parent) ?? new Map<string, ComponentKey>();
    actions.set(parent, known);
    known.set(name, key);
  }
  const placeOf = ({ from, location }: Reference): Place => ({
    component: from,
    path: location?.file ?? components.get(from)?.path ?? '',
    line: location?.line ?? 1,
  });
  /** The classes behind each page, with the place where the page names each. */
  const classes = new Map<ComponentKey, { to: ComponentKey; line: number; column: number }[]>();
  /** Who is given access to a page or a class. */
  const granted = new Map<ComponentKey, Set<ComponentKey>>();
  for (const reference of references) {
    const { from, to, toType, kind, attrs, confidence: tier, location } = reference;
    if (to === null) continue;
    if (kind === 'grants') {
      if (/^(Profile|PermissionSet):/.test(from)) granted.set(to, (granted.get(to) ?? new Set()).add(from));
      continue;
    }
    const via = typeof attrs?.['via'] === 'string' ? attrs['via'] : '';
    const held = own.get(to);
    const holder = own.get(from);
    if (held !== undefined && from.split('#', 1)[0] !== to) held.named = true;
    if (held !== undefined && holder === undefined && !/^Apex(Class|Trigger):/.test(from)) held.openedBy.add(from);
    if (holder === undefined) continue;
    if (held !== undefined && to !== from && !NO_HOLD.has(via)) {
      holder.holds.add(to);
      held.heldBy.add(from);
    } else if (kind === 'calls' && /^ApexClass:.+[#/]method:/.test(to)) {
      holder.methods.push({ method: to, from, via, tier, place: placeOf(reference), onLoad: false });
    } else if (isPage(from) && via === 'attribute' && toType === 'ApexClass') {
      classes.set(from, [
        ...(classes.get(from) ?? []),
        { to, line: location?.line ?? 1, column: location?.column ?? 1 },
      ]);
    } else if (isPage(from) && via === 'attribute' && toType === 'CustomObject') holder.object ??= to;
    else if (via === 'import' && toType === 'CustomObject') holder.imports.add(to);
    else if (via === 'import' && toType === 'CustomField') {
      const object = keyOf('CustomObject', nameIn(to).split('.')[0] ?? '');
      if (object !== null) holder.imports.add(object);
    }
  }

  for (const component of components.values()) {
    const names = OPENS[typeOf(component.key)];
    if (names === undefined) continue;
    for (const key of files.read(component, ({ element }) => openedIn(element, names)) ?? [])
      own.get(key)?.openedBy.add(component.key);
  }

  /** The method that a page means by the name of an action: of an extension first, as Visualforce takes it. */
  const actionOf = (behind: readonly ComponentKey[], name: string): ComponentKey | null => {
    for (const first of behind) {
      const seen = new Set<ComponentKey>();
      for (let level = [first]; level.length > 0;) {
        for (const one of level) {
          seen.add(one);
          const found = actions.get(one)?.get(name);
          if (found !== undefined) return found;
        }
        level = level.flatMap((one) => supertypes.get(one) ?? []).filter((one) => !seen.has(one));
      }
    }
    return null;
  };

  const folders = foldersOf(tree.files);
  for (const [key, said] of own) {
    const path = components.get(key)?.path ?? null;
    if (path === null) continue;
    try {
      if (isPage(key)) readPage(key, path.replace(/-meta\.xml$/, ''), said);
      else readBundle(key, path.slice(0, path.lastIndexOf('/')), said);
    } catch {
      // A file that is not there is counted by the facts of Apex, and a fault here costs one page or component.
      files.count('element-not-read', 'page or component', key, path);
    }
  }

  function readPage(key: ComponentKey, path: string, said: Own): void {
    const text = files.text(path);
    // The markup of a managed package is not handed out, and the facts of Apex count it.
    if (text.trim() === '(hidden)') return;
    const { elements } = readMarkup(text);
    const placeAt = (index: number): Place => ({ component: key, path, line: lineAt(text, index) });
    // An extension stands before the controller, and the extensions in the order the page lists them.
    const [first] = elements;
    const controller = first?.attributes.find(({ name }) => foldName(name) === 'controller');
    const isController = ({ line, column }: { line: number; column: number }): boolean => {
      const at = indexOf(text, line, column);
      return (
        controller?.value != null &&
        at >= controller.valueStart &&
        at <= controller.valueStart + controller.value.length
      );
    };
    const named = classes.get(key) ?? [];
    const behind = [...named.filter((one) => !isController(one)), ...named.filter(isController)].map(({ to }) => to);
    // A controller is made with nothing, and an extension with the controller of the page.
    for (const { to, ...at } of named) {
      const isOwn = isController({ to, ...at } as { line: number; column: number });
      for (const one of constructors.get(to) ?? [])
        if (isOwn ? one.params === '' : one.params !== '' && !one.params.includes(','))
          said.opens.push({ member: one.key, of: to });
    }
    /** How many classes the page names. A reference leads only to one the snapshot holds. */
    const written = (first?.attributes ?? []).flatMap(({ name, value }) =>
      /^(controller|extensions)$/i.test(name) ? (value ?? '').split(',').filter((one) => one.trim() !== '') : [],
    ).length;
    for (const element of elements) {
      for (const { name, value, valueStart } of element.attributes) {
        if (foldName(name) !== 'action' || value === null) continue;
        const place = placeAt(valueStart);
        const [, called] = /^\{!\s*([A-Za-z_]\w*)\s*\}$/.exec(value.trim()) ?? [];
        if (called === undefined) {
          // An address is no method. A formula can name one, and nobody reads it.
          if (value.trim().startsWith('{!'))
            files.count('element-not-read', 'ApexPage.action of another form', key, path, place.line);
          continue;
        }
        const action = foldName(called);
        const method = actionOf(behind, action);
        if (method !== null) {
          const onLoad = element === first;
          said.methods.push({ method, from: key, via: 'action', tier: 'probable', place, onLoad });
        } else if (said.object !== null && STANDARD_WRITES.has(action)) {
          said.direct.push({ how: 'standard-controller', object: said.object, action, from: key, place });
        } else if (said.object === null || !STANDARD_OTHERS.has(action)) {
          // A class that shows no code can have the method: that of a managed package, or one the source leaves out.
          const kind =
            behind.length < written || behind.some((one) => !shown.has(one)) ? 'managed-package' : 'element-not-read';
          files.count(kind, 'ApexPage.action of no known method', key, path, place.line);
        }
      }
    }
    // A script calls a remote action by the name of its class and its own, which is all that is read of the script. One
    // whose name is built, or is of no class here, is told once for the page, and counted.
    let isTold = false;
    for (const { index, 2: given, 3: expression, 4: plain, 5: called } of pageWithoutComments(text).matchAll(
      REMOTING,
    )) {
      const place = placeAt(index);
      const [, name, method] =
        plain === undefined ? (REMOTE_NAME.exec(given ?? expression ?? '') ?? []) : ['', plain, called];
      const of = name === undefined ? null : keyOf('ApexClass', name);
      // Only a class behind the page has its name in the script as it stands.
      if (plain !== undefined && (of === null || !behind.includes(of))) continue;
      const found = of === null ? [] : (methodsOf.get(of)?.get(foldName(method ?? '')) ?? []);
      for (const one of found)
        said.methods.push({ method: one, from: key, via: 'remoting', tier: 'probable', place, onLoad: false });
      if (found.length > 0 || isTold) continue;
      isTold = true;
      said.direct.push({ how: 'remoting', object: null, from: key, place });
      files.count('page-script-not-read', 'JavaScript remoting', key, path, place.line);
    }
  }

  /** Whether the file of a Lightning web component keeps it from being put anywhere. That is so where it says nothing. */
  function isHidden(key: ComponentKey): boolean {
    const component = components.get(key);
    if (component === undefined || typeOf(key) !== 'LightningComponentBundle') return false;
    if (component.path?.endsWith('.xml') !== true) return false;
    const exposed = files.read(
      component,
      (entry) => new Part(entry.document, entry.element).text('isExposed') ?? 'false',
    );
    return exposed !== null && foldName(exposed) === 'false';
  }
  /**
   * Those of some components whose names stand anywhere in the code or the markup of others, in whatever form. All of
   * them where a script opens what data names.
   */
  function mentionedElsewhere(keys: readonly ComponentKey[]): ReadonlySet<ComponentKey> {
    const found = new Set<ComponentKey>();
    if (keys.length === 0) return found;
    const names = keys.map((key) => ({ key, name: foldName(nameIn(key)) }));
    for (const path of tree.files) {
      if (!/\.(cls|trigger|page|component|cmp|app|js|html|xml)$/.test(path)) continue;
      const written = files.text(path);
      if (OPENS_ANY.test(written)) return new Set(keys);
      // A name in a markup has a dash before each capital.
      const text = foldName(written).replaceAll('-', '');
      for (const { key, name } of names)
        if (!foldName(path).includes(`/${name}/`) && text.includes(name)) found.add(key);
    }
    return found;
  }

  function readBundle(key: ComponentKey, folder: string, said: Own): void {
    // A component names a user to show who works with it, and no form of a setup object is work on a record.
    const isRecord = (object: ComponentKey | null): object is ComponentKey => object !== null && !isSetup(object);
    const [imported, others] = [...said.imports].filter(isRecord);
    const onlyOne = others === undefined ? (imported ?? null) : null;
    const write = (
      how: DirectWrite['how'],
      object: ComponentKey | null,
      path: string,
      line: number,
      action?: string,
    ): void => {
      const place = { component: key, path, line };
      said.direct.push({
        how,
        object: object === null ? onlyOne : isRecord(object) ? object : null,
        ...(action === undefined ? {} : { action }),
        from: key,
        place,
      });
      const what = how === 'record-form' ? 'record form' : 'user interface API';
      files.count('page-script-not-read', what, key, path, line);
    };
    let hidden = false;
    for (const path of folders.get(folder) ?? []) {
      const [, ending = ''] = /\.(\w+)$/.exec(path) ?? [];
      if (!/^(html|cmp|app|js)$/.test(ending)) continue;
      const text = files.text(path);
      if (text.trim() === '(hidden)') hidden = true;
      else if (ending === 'js') {
        const script = scriptWithoutComments(text);
        for (const { 2: namespace, 3: name = '', index } of script.matchAll(TEXT_OF_A_NAME)) {
          const named = keyOf('LightningComponentBundle', name);
          // Any other text can be the name of an event or a word that a component has by chance.
          const isOpened =
            namespace !== undefined || NAMES_A_COMPONENT.test(script.slice(Math.max(0, index - 60), index));
          if (isOpened && named !== null && named !== key && components.get(named)?.name === name && own.has(named))
            namedInScripts.set(named, (namedInScripts.get(named) ?? new Set()).add(key));
        }
        for (const found of script.matchAll(UI_API)) {
          const writes = [...(found[1] ?? '').matchAll(UI_API_WRITES)].map(([, does]) => does);
          const [only, more] = writes;
          if (only !== undefined)
            write('ui-api', null, path, lineAt(text, found.index), more === undefined ? only : undefined);
        }
        const aura = key.startsWith('Aura') ? AURA_WRITES.exec(script) : null;
        if (aura !== null)
          write(aura[2] === undefined ? 'ui-api' : 'record-form', null, path, lineAt(text, aura.index));
      } else {
        for (const element of readMarkup(text).elements) {
          if (FORMS.has(foldName(element.name)) && !isReadOnly(element))
            write('record-form', objectOf(element), path, lineAt(text, element.start), updates(element));
        }
      }
    }
    // A component of a managed package comes without its code.
    if (hidden) files.count('managed-package', 'component', key, folder);
  }

  // A component that its file does not expose is on no page of its own. Where no markup holds it and the script of
  // another one writes its name out, as for a dialog that is opened by its name, it is a part of that one.
  const isAlone = ({ named, openedBy }: Own): boolean => !named && openedBy.size === 0;
  const hidden = [...own].flatMap(([key, said]) => (isAlone(said) && isHidden(key) ? [{ key, said }] : []));
  for (const { key, said } of hidden) {
    for (const holder of namedInScripts.get(key) ?? []) {
      said.heldBy.add(holder);
      own.get(holder)?.holds.add(key);
    }
  }
  const mentioned = mentionedElsewhere(hidden.filter(({ said }) => said.heldBy.size === 0).map(({ key }) => key));

  // What a page or a component holds runs with it: the methods and the writes of everything below it are its own.
  const below = (key: ComponentKey): ComponentKey[] => {
    const seen = new Set([key]);
    for (const one of seen) for (const held of own.get(one)?.holds ?? []) seen.add(held);
    return [...seen];
  };
  // What something else than a page or a component opens is opened alone as well, whatever holds it.
  const roots = new Set(
    [...own].flatMap(([key, { heldBy, openedBy }]) => (heldBy.size === 0 || openedBy.size > 0 ? [key] : [])),
  );
  const reached = new Set([...roots].flatMap(below));
  // Components that only hold each other have no outermost one, so the first by its key stands for them.
  for (const key of [...own.keys()].sort()) {
    if (reached.has(key)) continue;
    roots.add(key);
    for (const one of below(key)) reached.add(one);
  }
  const has = { profiles: false, permissionSets: false };
  for (const { key } of components.values()) {
    if (key.startsWith('Profile:')) has.profiles = true;
    else if (key.startsWith('PermissionSet:')) has.permissionSets = true;
  }
  const whoCan = (keys: readonly ComponentKey[]): Grants => {
    const given = new Set(keys.flatMap((one) => [...(granted.get(one) ?? [])]));
    const count = (type: string): number => [...given].filter((one) => typeOf(one) === type).length;
    return {
      ...(has.profiles ? { profiles: count('Profile') } : {}),
      ...(has.permissionSets ? { permissionSets: count('PermissionSet') } : {}),
    };
  };
  const labelOf = (key: ComponentKey): string | null => {
    const component = components.get(key);
    const element = LABEL_OF[typeOf(key)];
    if (component === undefined || element === undefined || !component.path?.endsWith('.xml')) return null;
    return files.read(component, (entry) => new Part(entry.document, entry.element).text(element)) ?? null;
  };
  return new Map(
    [...own].map(([key, said]): [ComponentKey, ScreenFacts] => {
      const all = below(key).flatMap((one) => own.get(one) ?? []);
      const methods = all.flatMap((one) => one.methods);
      // A class gives access to its methods, so the class of a method is its key before the first part.
      const path = components.get(key)?.path ?? '';
      const opens = isPage(key)
        ? [key]
        : [...new Set(methods.map(({ method }) => method.split('#')[0] as ComponentKey))];
      return [
        key,
        {
          key,
          kind: isPage(key) ? 'page' : 'component',
          name: components.get(key)?.name ?? '',
          place: { component: key, path: isPage(key) ? path.replace(/-meta\.xml$/, '') : path, line: 1 },
          label: labelOf(key),
          holds: [...said.holds].sort(),
          heldBy: [...said.heldBy].sort(),
          outermost: roots.has(key),
          openedBy: [...said.openedBy].sort(),
          shut: hidden.some((one) => one.key === key) && said.heldBy.size === 0 && !mentioned.has(key),
          methods,
          opens: all.flatMap((one) => one.opens),
          direct: all.flatMap((one) => one.direct),
          object: said.object,
          who: whoCan(opens),
        },
      ];
    }),
  );
}

/** `update` where a form is given the record it shows. Without one it creates a record. */
const updates = ({ attributes }: MarkupElement): string =>
  attributes.some(({ name }) => /^record-?id$/i.test(name)) ? 'update' : 'create';

/** Whether a form only shows its record. Without a mode, or in the mode "view", a user can still change it there. */
const isReadOnly = ({ attributes }: MarkupElement): boolean =>
  attributes.some(({ name, value }) => foldName(name) === 'mode' && foldName(value ?? '') === 'readonly');

/** The object that a form names, where it writes the name out. */
function objectOf({ attributes }: MarkupElement): ComponentKey | null {
  const named = attributes.find(({ name }) => /^object-?api-?name$/i.test(name))?.value ?? null;
  return named === null || !/^\w+$/.test(named) ? null : keyOf('CustomObject', named);
}
