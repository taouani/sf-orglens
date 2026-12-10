/**
 * What an application says (decision record 0160): the Lightning page it assigns to the records of an object, also
 * for a record type and a profile, its utility bar, the tabs it shows and opens first, the field by which its console
 * opens a record under another, and its logo.
 *
 * An application of Lightning assigns a Lightning page to the records of an object in an override of an action,
 * `actionOverrides`, and for one profile in `profileActionOverrides`. Such an override is written as one of an
 * object, with the object in `pageOrSobjectType`. Where it is the home page, `pageOrSobjectType` is `standard-home`,
 * which names no object. An override of a profile can name a record type of the object, `Account.Business`. The
 * application refers to the page or component of each override, with the `via` `action-override`, as an object does,
 * and to the object and the record type it is for, with the same `via`. An override that names no page, of the type
 * `Default` or `Standard`, gives nothing. The profile of an override is no reference: each reference of the override
 * keeps it in `attrs.profile`, so that a walk does not go from a page through a profile to every component the
 * profile gives access to. A standard tab, such as `standard-Account`, gives nothing, and an older file writes a tab
 * as `tab`, where a newer one writes `tabs`. A mapping of a console that names a field opens a record of its tab
 * under the record the field leads to: the field is of the object of the tab, and the application refers to it with
 * the `via` `console-field`. The logo of an application of Lightning is an asset file, and that of the older kind a
 * document, by its folder and the name of its file, which the key of a document holds without the ending. The
 * settings of a console of the older kind (`consoleConfig`) are not read: where its list of components or its
 * notifications name something, a warning says so.
 *
 * Only the reading is done here. The names are resolved against the model of all objects, which exists only once
 * every file was read (`raw-references.ts`).
 */
import { Reader, readActionOverride, type ElementReading } from './objects.ts';
import { textOf } from './values.ts';
import { childOf, childrenOf, type XmlDocument, type XmlElement } from './xml.ts';

/** What a name of a tab, of an object of an override and of a page of an override starts with when it is standard. */
const STANDARD = 'standard-';

/** The endings of the names of the objects whose tab has the name of the object. */
const OBJECT_TAB = /__(?:c|e|x|b|mdt|kav)$/iu;

/**
 * The elements of the settings of a console of the older kind that name a component, an object or a field: the
 * components of its list, and the object and the fields of a notification.
 */
const CONSOLE_NAMES: readonly (readonly [string, readonly string[]])[] = [
  ['componentList', ['components']],
  ['pushNotifications', ['objectName', 'fieldNames']],
];

const isStandard = (element: XmlElement | null): boolean => textOf(element)?.startsWith(STANDARD) === true;

/** The object whose records a tab shows, where the name of the tab says it: `standard-Case` and `Invoice__c`. */
function objectOfTab(tab: string): string | null {
  if (tab.startsWith(STANDARD)) return tab.slice(STANDARD.length);
  return OBJECT_TAB.test(tab) ? tab : null;
}

/** What the element of an application says. */
export function readApplication(document: XmlDocument, element: XmlElement): ElementReading {
  const reader = new Reader(document);

  const overrides = [...childrenOf(element, 'actionOverrides'), ...childrenOf(element, 'profileActionOverrides')];
  for (const override of overrides) {
    // A profile by its name, which can hold a space or a colon: `Custom: Marketing Profile`.
    const profile = textOf(childOf(override, 'profile'));
    const of = profile === null ? {} : { profile };
    if (!readActionOverride(reader, override, of)) continue;
    const object = childOf(override, 'pageOrSobjectType');
    if (!isStandard(object)) reader.name(object, (at) => ({ form: 'object', at, via: 'action-override', ...of }));
    // A record type by its object and its own name: `Account.Business`.
    const recordTypeElement = childOf(override, 'recordType');
    const recordType = reader.pathOf(recordTypeElement);
    if (recordType !== null) {
      const [, name] = recordType;
      if (recordType.length !== 2 || name === undefined) reader.refuse(recordTypeElement);
      else {
        reader.references.push({
          form: 'component',
          type: 'RecordType',
          at: name,
          fullName: recordType.map((one) => one.name).join('.'),
          via: 'action-override',
          ...of,
        });
      }
    }
  }

  reader.name(childOf(element, 'utilityBar'), (at) => ({
    form: 'component',
    type: 'FlexiPage',
    at,
    via: 'utility-bar',
  }));
  const brand = childOf(element, 'brand');
  if (brand !== null) {
    reader.name(childOf(brand, 'logo'), (at) => ({ form: 'component', type: 'ContentAsset', at, via: 'logo' }));
  }
  // The document of the older kind, by its folder and its file: `Lantern_Documents/Lantern_Logo.gif`.
  const classicLogo = childOf(element, 'logo');
  const documentName = textOf(classicLogo);
  if (documentName !== null) {
    reader.wholeName(classicLogo, (at) => ({
      form: 'component',
      type: 'Document',
      at,
      fullName: documentName.replace(/\.[^./]*$/u, ''),
      via: 'logo',
    }));
  }

  // The tabs it shows, the one it opens first, and those a console opens records in.
  const workspace = childOf(element, 'workspaceConfig');
  const mappings = workspace === null ? [] : childrenOf(workspace, 'mappings');
  const tabs = [
    ...childrenOf(element, 'tabs'),
    ...childrenOf(element, 'tab'),
    ...childrenOf(element, 'subscriberTabs'),
    childOf(element, 'defaultLandingTab'),
    ...mappings.map((mapping) => childOf(mapping, 'tab')),
  ];
  for (const tab of tabs) {
    if (tab !== null && !isStandard(tab)) {
      reader.name(tab, (at) => ({ form: 'component', type: 'CustomTab', at, via: 'tab' }));
    }
  }
  // The field of the records of the tab by which a console opens one under the record the field leads to.
  for (const mapping of mappings) {
    const field = childOf(mapping, 'fieldName');
    const tab = textOf(childOf(mapping, 'tab'));
    if (textOf(field) === null || tab === null) continue;
    const start = objectOfTab(tab);
    if (start === null) reader.refuse(field, 'console-tab');
    else {
      reader.name(field, (at) => ({ form: 'path', start, names: [at], kind: 'references', via: 'console-field' }));
    }
  }

  const settings = childOf(element, 'consoleConfig');
  if (settings !== null) {
    const named = CONSOLE_NAMES.flatMap(([part, names]) =>
      childrenOf(settings, part).flatMap((one) => names.flatMap((name) => childrenOf(one, name))),
    );
    reader.refuse(named.find((one) => textOf(one) !== null) ?? null, 'console');
  }
  return { attrs: {}, facts: null, references: reader.references, unread: reader.unread, formulas: reader.formulas };
}
