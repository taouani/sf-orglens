/**
 * What a user clicks to open a page, a component or a flow: a quick action, a button or a link, and a tab. Each has a
 * label that the user reads, which often says more than the name of what it opens.
 *
 * The files say it in the elements of the Metadata API: `lightningComponent`, `lightningWebComponent`, `flowDefinition`
 * and `page` of a `QuickAction`, `page` and `url` of a `WebLink`, and `auraComponent`, `lwcComponent` and `page` of a
 * `CustomTab`.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { StoredSnapshot } from '../snapshot.ts';
import type { Files } from './files.ts';
import { keyOf, nameIn } from './model.ts';
import { Part } from './part.ts';

/** `action`: a quick action, a button or a link, which says what is done. `tab`: a tab, which says where it is found. */
export interface Opener {
  readonly by: 'action' | 'tab';
  readonly key: ComponentKey;
  readonly label: string;
}

const COMPONENTS = ['AuraDefinitionBundle', 'LightningComponentBundle'];
/** The elements that name what is opened, by the type of the file they stand in, with the types the name can be of. */
const NAMES: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  QuickAction: {
    flowDefinition: ['Flow'],
    lightningComponent: COMPONENTS,
    lightningWebComponent: COMPONENTS,
    page: ['ApexPage'],
  },
  WebLink: { page: ['ApexPage'] },
  CustomTab: { auraComponent: COMPONENTS, lwcComponent: COMPONENTS, page: ['ApexPage'] },
};
const LABEL: Readonly<Record<string, string>> = { QuickAction: 'label', WebLink: 'masterLabel', CustomTab: 'label' };

/**
 * What the address of a button opens: a page, a flow or a Lightning component. The namespace of a package can stand
 * before the name as a merge field, `/apex/{!$Setup.Settings__c.Prefix__c}Page`.
 */
const ADDRESSES: readonly (readonly [RegExp, readonly string[]])[] = [
  [/\/apex\/(?:\{![^}]*\})?(?:\w+?__)?(\w+)/i, ['ApexPage']],
  // What follows a slash is the name of the flow where a namespace stands before it, and else the id of a version.
  [/\/flow\/(?:\{![^}]*\})?(?:\w+?__)?(\w+)/i, ['Flow']],
  [/\/flow\/\w+\/(\w+)/i, ['Flow']],
  [/\/lightning\/cmp\/(?:\{![^}]*\})?\w+?__(\w+)/i, COMPONENTS],
];

/** By the key of what is opened, in the order of their keys. */
export function readOpeners({ components }: StoredSnapshot, files: Files): Map<ComponentKey, Opener[]> {
  const found = new Map<ComponentKey, Opener[]>();
  for (const component of components.values()) {
    const type = component.key.slice(0, component.key.indexOf(':'));
    const names = NAMES[type];
    if (names === undefined) continue;
    const read = files.read(component, ({ document, element }) => {
      const part = new Part(document, element);
      const named = Object.entries(names).flatMap(([name, types]) => {
        const text = part.text(name)?.replace(/^c:/i, '') ?? null;
        return text === null ? [] : types.flatMap((one) => keyOf(one, text) ?? []);
      });
      // What follows the question mark is given to what is opened, such as the page to show after it.
      const [url = ''] = (type === 'WebLink' ? (part.text('url') ?? '') : '').split('?');
      const addressed = ADDRESSES.flatMap(([form, types]) => {
        const [, name] = form.exec(url) ?? [];
        return name === undefined ? [] : types.flatMap((one) => keyOf(one, name) ?? []);
      });
      return { label: part.text(LABEL[type] ?? 'label'), opens: [...named, ...addressed] };
    });
    if (read?.label == null) continue;
    for (const key of new Set(read.opens)) {
      const opener: Opener = { by: type === 'CustomTab' ? 'tab' : 'action', key: component.key, label: read.label };
      if (components.has(key)) found.set(key, [...(found.get(key) ?? []), opener]);
    }
  }
  for (const all of found.values()) all.sort((one, other) => (one.key < other.key ? -1 : 1));
  return found;
}

/** Whether a label is only the name of the component again, as where nobody wrote one: `OrderPicker`, "Order_Picker". */
export const isOnlyName = (label: string, key: ComponentKey): boolean =>
  foldName(label).replace(/[\s_-]+/g, '') === nameIn(key).replace(/[\s_.-]+/g, '') && /^\S+$/.test(label.trim());

/** Of how many labels that as many openers have a name is still made. More of them name nothing together. */
const MOST_LABELS = 3;
/**
 * The label to call something by that has none of its own: the one that most actions, buttons and links to it have, or
 * else most tabs. Where as many have another one, nothing says which is the better name, so all of them are given, by
 * the alphabet: "Back / Reopen the waiver".
 */
export function labelToOpen(openers: readonly Opener[]): string | null {
  for (const by of ['action', 'tab'] as const) {
    const counts = new Map<string, number>();
    for (const one of openers) if (one.by === by) counts.set(one.label, (counts.get(one.label) ?? 0) + 1);
    const most = Math.max(...counts.values());
    const labels = [...counts].flatMap(([label, count]) => (count === most ? [label] : [])).sort();
    if (labels.length > 0 && labels.length <= MOST_LABELS) return labels.join(' / ');
  }
  return null;
}
