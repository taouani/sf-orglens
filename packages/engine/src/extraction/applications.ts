/**
 * What an application says (decision record 0160): the Lightning page it assigns to the records of an object, also
 * for a record type and a profile, its utility bar, the tabs it shows and opens first, and the asset of its logo.
 *
 * An application of Lightning assigns a Lightning page to the records of an object in an override of an action,
 * `actionOverrides`, and for one profile in `profileActionOverrides`. Such an override is written as one of an
 * object, with the object in `pageOrSobjectType`. Where it is the home page, `pageOrSobjectType` is `standard-home`,
 * which names no object. An override of a profile can name a record type of the object, `Account.Business`. The
 * application refers to the page or component of each override, with the `via` `action-override`, as an object does,
 * and to the object, the record type and the profile it is for, with the same `via`. A standard tab, such as
 * `standard-Account`, gives nothing. The picture of a logo that the older kind of application names by a folder of
 * documents, the field a mapping of a console opens a tab by, and the settings of a console are not read.
 *
 * Only the reading is done here. The names are resolved against the model of all objects, which exists only once
 * every file was read (`raw-references.ts`).
 */
import { Reader, readActionOverride, type ElementReading } from './objects.ts';
import { textOf } from './values.ts';
import { childOf, childrenOf, type XmlDocument, type XmlElement } from './xml.ts';

/** What a name of a tab, of an object of an override and of a page of an override starts with when it is standard. */
const STANDARD = 'standard-';

const isStandard = (element: XmlElement | null): boolean => textOf(element)?.startsWith(STANDARD) === true;

/** What the element of an application says. */
export function readApplication(document: XmlDocument, element: XmlElement): ElementReading {
  const reader = new Reader(document);

  const overrides = [...childrenOf(element, 'actionOverrides'), ...childrenOf(element, 'profileActionOverrides')];
  for (const override of overrides) {
    readActionOverride(reader, override);
    const object = childOf(override, 'pageOrSobjectType');
    if (!isStandard(object)) reader.name(object, (at) => ({ form: 'object', at, via: 'action-override' }));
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
        });
      }
    }
    // A profile by its name, which can hold a space or a colon: `Custom: Marketing Profile`.
    reader.wholeName(childOf(override, 'profile'), (at) => ({
      form: 'component',
      type: 'Profile',
      at,
      via: 'action-override',
    }));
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

  // The tabs it shows, the one it opens first, and those a console opens records in.
  const workspace = childOf(element, 'workspaceConfig');
  const tabs = [
    ...childrenOf(element, 'tabs'),
    ...childrenOf(element, 'subscriberTabs'),
    childOf(element, 'defaultLandingTab'),
    ...(workspace === null ? [] : childrenOf(workspace, 'mappings').map((mapping) => childOf(mapping, 'tab'))),
  ];
  for (const tab of tabs) {
    if (tab !== null && !isStandard(tab)) {
      reader.name(tab, (at) => ({ form: 'component', type: 'CustomTab', at, via: 'tab' }));
    }
  }
  return { attrs: {}, facts: null, references: reader.references, unread: reader.unread, formulas: reader.formulas };
}
