/**
 * What a page layout says (decision record 0228): the fields it shows, in its sections, in the related content, in
 * the mini view and the highlights of a console and in a layout of several lines, the related lists it shows, with
 * their columns, the field they are sorted by and their buttons, the buttons and links of its own object, the quick
 * actions of its two lists of actions, and the Visualforce pages, s-controls and canvas apps it holds.
 *
 * A layout is named after what it shows, before the first hyphen of its name: `Invoice__c-Invoice Layout`. A field
 * it names alone is a field of that object, and so is a button or a link. A related list of a lookup or a
 * master-detail field is named by the child object and the field, `Invoice_Line__c.Invoice__c`, and its columns are
 * fields of the child object. A column with the name of an object in front, `Crate__c.Colour__c`, is a field of
 * another object the records of the list belong to, and is shown through a field of the child object that leads
 * there, which the layout does not name: the files of the fields say which (`lookup-to` of `raw-references.ts`). A
 * related list of Salesforce has a name of its own, such as `RelatedContactList` or `RelatedCampaignMemberList`. The
 * object in the name is the one the list shows as far as is known, so a custom field among its columns is read on that
 * object, `probable`, where a file or a description defines it there (decision record 0256). Any other is not followed,
 * and a warning says so. A column that Salesforce names by a code in
 * capitals, `NAME` or `OPPORTUNITY.AMOUNT`, names no field that can change.
 *
 * Only the reading is done here. The names are resolved against the model of all objects, which exists only once
 * every file was read (`raw-references.ts`).
 */
import { foldName } from '../core/keys.ts';
import { Reader, type ElementReading } from './objects.ts';
import type { Via } from './raw-references.ts';
import { textOf, type NameAt } from './values.ts';
import { childOf, childrenOf, type XmlDocument, type XmlElement } from './xml.ts';

/**
 * What a layout shows where its name starts with something that is no object, by the folded name: the layout of a
 * person account shows an account, the layout of the page that closes a case and the layout of a case with a feed
 * show a case, and the layout of the profile of a user shows a user. The layout of the global actions shows no
 * record, so `null`.
 */
const SHOWS: ReadonlyMap<string, string | null> = new Map([
  ['personaccount', 'Account'],
  ['caseclose', 'Case'],
  ['caseinteraction', 'Case'],
  ['useralt', 'User'],
  ['global', null],
]);

/**
 * The object whose records a layout shows, as its full name says: the name before the first hyphen. `null` where the
 * name has no hyphen, and for the layout of the global actions.
 */
export function objectOfLayout(fullName: string): string | null {
  const hyphen = fullName.indexOf('-');
  if (hyphen <= 0) return null;
  const named = fullName.slice(0, hyphen);
  const shown = SHOWS.get(foldName(named));
  return shown === undefined ? named : shown;
}

/**
 * A column that Salesforce names by a code of its own and not by the name of a field, such as `NAME`,
 * `OPPORTUNITY.AMOUNT` or `CORE.USERS.ALIAS`: it holds no small letter. The name of a custom field ends with `__c`.
 */
const A_CODE = /^[A-Z0-9_.]+$/;
/** A name with a suffix after two underscores, as a custom field has it. */
const CUSTOM = /__[A-Za-z0-9]+$/;
/**
 * An action of the feed, such as `FeedItem.TextPost`. Most are of Salesforce and no quick action that metadata
 * defines: such a name is a reference only where a file of the snapshot defines the action.
 */
const OF_THE_FEED = /^FeedItem\./i;
/**
 * An action that Salesforce provides for an object, such as `EmailMessage._Reply` or `Case._LightningUpdateCase`: no
 * name of a component starts with an underscore, so such an action names nothing (decision record 0256).
 */
const PROVIDED_ACTION = /^[A-Za-z][A-Za-z0-9_]*\._[A-Za-z0-9_]+$/;
/**
 * The object in the name of a related list of Salesforce. The list `RelatedCampaignList` is left out: on a contact or a
 * lead it shows the campaigns the person is a member of, so a column can be of the member or of the campaign.
 */
const OBJECT_IN_LIST = /^Related(?!CampaignList$)([A-Za-z0-9]+)List$/;
/**
 * The components a layout can hold in an item, by folded name: those that Salesforce provides for the social
 * accounts of a record, the card its documentation of the type names and the panels that layouts hold. They name
 * nothing of the project.
 */
const PROVIDED_COMPONENTS: ReadonlySet<string> = new Set([
  'sfa:socialcard',
  'sfa:socialpanel',
  'runtime_sales_social:socialpanel',
]);
/** The types of the actions of a layout that name a standard button or an action of Salesforce, folded. */
const PROVIDED_ACTIONS: ReadonlySet<string> = new Set(['standardbutton', 'productivityaction']);

const children = (element: XmlElement | null, local: string): XmlElement[] =>
  element === null ? [] : childrenOf(element, local);
const child = (element: XmlElement | null, local: string): XmlElement | null =>
  element === null ? null : childOf(element, local);

/**
 * What a related list shows: the child object of the list of a lookup field, with that field, the name of a list of
 * Salesforce, whose object nothing here says, or `null` where the name of the list could not be read.
 */
type Shown = { readonly object: string; readonly lookup: NameAt } | { readonly list: NameAt } | null;

/** What the element of a page layout says. `fullName` is the full name of the layout. */
export function readLayout(document: XmlDocument, element: XmlElement, fullName: string): ElementReading {
  const reader = new Reader(document);
  /** The object whose records the layout shows. `null` where nothing says it. */
  const own = objectOfLayout(fullName);

  /** A field of the object of the layout, by its name alone. */
  const field = (named: XmlElement | null): void => {
    const at = reader.nameAt(named);
    if (at === null) return;
    reader.references.push(
      own === null
        ? { form: 'unfollowed', after: null, names: [at], via: 'listed-field' }
        : { form: 'path', start: own, names: [at], kind: 'reads', via: 'listed-field' },
    );
  };

  /**
   * A custom button or link of an object, by its name alone. `null`: nothing says which object it is of, the name of
   * the layout where the button is of its own object, and else the name of the related list it is of.
   */
  const button = (named: XmlElement | null, object: string | null, ofList = false): void => {
    if (object === null) reader.refuse(named, ofList ? 'list-button' : 'layout-button');
    else {
      reader.name(named, (at) => ({
        form: 'component',
        type: 'WebLink',
        at,
        fullName: `${object}.${at.name}`,
        via: 'button',
      }));
    }
  };

  /**
   * A lookup field of the object of the layout whose record the layout shows something of: in the mini view or in a
   * component of a console.
   */
  const related = (named: XmlElement | null): void => {
    const at = reader.nameAt(named);
    if (at === null) return;
    reader.references.push(
      own === null
        ? { form: 'unfollowed', after: null, names: [at], via: 'related-record' }
        : { form: 'path', start: own, names: [at], kind: 'references', via: 'related-record' },
    );
  };

  /** A quick action, by its name alone or with its object in front: `New_Line`, `Invoice__c.New_Line`. */
  const action = (named: XmlElement | null): void => {
    const written = textOf(named);
    if (written === null || PROVIDED_ACTION.test(written)) return;
    if (reader.namesIn(named) === null) reader.refuse(named);
    else {
      const whereDefined = OF_THE_FEED.test(written) ? ({ whereDefined: true } as const) : {};
      reader.wholeName(named, (at) => ({ form: 'component', type: 'QuickAction', at, via: 'action', ...whereDefined }));
    }
  };

  /** A component of another type, by its name alone. */
  const shows = (named: XmlElement | null, type: string): void => {
    reader.name(named, (at) => ({ form: 'component', type, at, via: 'layout-item' }));
  };

  /**
   * The name of a related list. The list of a lookup field refers to the field, which is of the child object. A list
   * of Salesforce refers to nothing.
   */
  const listOf = (named: XmlElement | null): Shown => {
    const names = reader.namesIn(named);
    if (names === null) {
      reader.refuse(named);
      return null;
    }
    const [first, lookup] = names;
    if (first === undefined) return null;
    if (lookup === undefined) return { list: first };
    reader.references.push({
      form: 'path',
      start: first.name,
      names: [lookup],
      kind: 'references',
      via: 'related-list',
    });
    return { object: first.name, lookup };
  };

  /** The object a related list shows, where its name says it. */
  const objectOf = (shown: Shown): string | null => (shown !== null && 'object' in shown ? shown.object : null);

  /**
   * A column of a related list, or the field it is sorted by. `through` holds the other objects whose fields the
   * list shows, folded, so that the field that leads to one is looked for once.
   */
  const column = (named: XmlElement, shown: Shown, via: Via, through: Set<string>): void => {
    const written = textOf(named);
    if (written === null || A_CODE.test(written)) return;
    const names = reader.namesIn(named);
    if (names === null) {
      reader.refuse(named);
      return;
    }
    const [first, second] = names;
    if (first === undefined) return;
    if (second !== undefined) {
      // A field of another object the records of the list belong to, as the other parent of a junction object:
      // `Crate__c.Colour__c`. A code after the name of an object, `Account.NAME`, names no field. Either is shown
      // through a field of the child object that leads to that object.
      if (!A_CODE.test(second.name)) {
        reader.references.push({ form: 'path', start: first.name, names: [second], kind: 'reads', via });
      }
      if (shown !== null && 'object' in shown && !through.has(foldName(first.name))) {
        through.add(foldName(first.name));
        const { object, lookup } = shown;
        reader.references.push({ form: 'lookup-to', child: object, own: lookup, at: first, via: 'related-record' });
      }
    } else if (shown === null) {
      reader.references.push({ form: 'unfollowed', after: null, names: [first], via });
    } else if ('object' in shown) {
      reader.references.push({ form: 'path', start: shown.object, names: [first], kind: 'reads', via });
    } else if (CUSTOM.test(first.name)) {
      // A custom field of the object a list of Salesforce shows, which only the name of the list says. A field of
      // Salesforce there cannot be changed or deleted, and gives nothing.
      const [, object] = OBJECT_IN_LIST.exec(shown.list.name) ?? [];
      const oneOf = object === undefined ? {} : { oneOf: [object] };
      reader.references.push({ form: 'unfollowed', after: shown.list, names: [first], via, ...oneOf });
    }
  };

  /** A related list: its name, its columns, the field it is sorted by and its buttons. */
  const relatedList = (list: XmlElement): void => {
    const shown = listOf(childOf(list, 'relatedList'));
    const through = new Set<string>();
    for (const one of childrenOf(list, 'fields')) column(one, shown, 'listed-field', through);
    for (const one of childrenOf(list, 'sortField')) column(one, shown, 'sort', through);
    for (const one of childrenOf(list, 'customButtons')) button(one, objectOf(shown), true);
  };

  /** An item of a section, or of the related content: a field, a link, or something else the layout shows there. */
  const item = (one: XmlElement | null): void => {
    field(child(one, 'field'));
    button(child(one, 'customLink'), own);
    shows(child(one, 'page'), 'ApexPage');
    shows(child(one, 'scontrol'), 'Scontrol');
    shows(child(one, 'canvas'), 'ConnectedApp');
    const component = child(one, 'component');
    if (!PROVIDED_COMPONENTS.has(foldName(textOf(component) ?? 'sfa:socialCard'))) reader.refuse(component);
    // The chart of a report names the report without its folder, and an asset of Analytics is of a type that is not
    // read: neither is followed.
    reader.refuse(child(child(one, 'reportChartComponent'), 'reportName'), 'layout-item');
    reader.refuse(child(child(one, 'analyticsCloudComponent'), 'devName'), 'layout-item');
  };

  for (const section of childrenOf(element, 'layoutSections')) {
    for (const part of childrenOf(section, 'layoutColumns')) {
      for (const one of childrenOf(part, 'layoutItems')) item(one);
    }
  }
  for (const one of children(childOf(element, 'relatedContent'), 'relatedContentItems')) {
    item(childOf(one, 'layoutItem'));
  }

  // The fields of the mini view of a console, of a layout of several lines, and the lookup fields whose records the
  // mini view shows.
  const mini = childOf(element, 'miniLayout');
  for (const one of children(mini, 'fields')) field(one);
  for (const one of children(mini, 'relatedLists')) relatedList(one);
  for (const one of childrenOf(element, 'multilineLayoutFields')) field(one);
  for (const one of childrenOf(element, 'relatedObjects')) related(one);
  // The highlights of a console.
  for (const one of children(childOf(element, 'summaryLayout'), 'summaryLayoutItems')) {
    field(childOf(one, 'field'));
    button(childOf(one, 'customLink'), own);
  }

  for (const one of childrenOf(element, 'customButtons')) button(one, own);
  for (const one of childrenOf(element, 'relatedLists')) relatedList(one);

  // The actions of the layout: of Salesforce Classic, and of Lightning Experience and the mobile app.
  for (const one of children(childOf(element, 'quickActionList'), 'quickActionListItems')) {
    action(childOf(one, 'quickActionName'));
  }
  const actions = childOf(element, 'platformActionList');
  // The actions of a related list name the list as the layout names it, and a button among them is of its object.
  const ofList = child(actions, 'relatedSourceEntity');
  const list = ofList === null ? null : listOf(ofList);
  for (const one of children(actions, 'platformActionListItems')) {
    const type = childOf(one, 'actionType');
    const typeName = foldName(textOf(type) ?? '');
    const named = childOf(one, 'actionName');
    if (typeName === 'quickaction') action(named);
    else if (typeName === 'custombutton') button(named, ofList === null ? own : objectOf(list), ofList !== null);
    else if (!PROVIDED_ACTIONS.has(typeName)) reader.refuse(typeName === '' ? named : type, 'layout-action');
  }

  // The feed of a layout with a feed: a Visualforce page beside it, and a filter of its own, which is not read.
  const feed = childOf(element, 'feedLayout');
  for (const side of ['leftComponents', 'rightComponents']) {
    for (const one of children(feed, side)) shows(childOf(one, 'page'), 'ApexPage');
  }
  for (const one of children(feed, 'feedFilters')) reader.refuse(childOf(one, 'feedFilterName'), 'layout-item');

  // The components of a console beside the record: a Visualforce page, a lookup field, related lists and actions.
  const console = childOf(element, 'customConsoleComponents');
  for (const tab of ['primaryTabComponents', 'subtabComponents']) {
    for (const container of children(child(console, tab), 'containers')) {
      for (const one of childrenOf(container, 'sidebarComponents')) {
        shows(childOf(one, 'page'), 'ApexPage');
        related(childOf(one, 'lookup'));
        for (const list of childrenOf(one, 'relatedLists')) listOf(childOf(list, 'name'));
        action(childOf(one, 'createAction'));
        action(childOf(one, 'updateAction'));
      }
    }
  }

  return { attrs: {}, facts: null, references: reader.references, unread: reader.unread, formulas: reader.formulas };
}
