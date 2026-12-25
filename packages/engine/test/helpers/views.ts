/**
 * A snapshot for the tests of what is inside a component (decision record 0243), made of files that a test writes, and
 * short forms of what a view says.
 */
import { buildKey, parentKey, type ComponentKey } from '../../src/core/keys.ts';
import type {
  ComponentToShow,
  ComponentView,
  DescribedObject,
  ShownElement,
  SnapshotContents,
} from '../../src/engines/view.ts';

/** A component of a snapshot as a test names it: `Type:Full_Name`, with the file that defines it. */
export const held = (named: string, path: string | null): ComponentToShow => {
  const colon = named.indexOf(':');
  const name = named.slice(colon + 1);
  return { key: buildKey({ type: named.slice(0, colon), fullName: name }), name: path === null ? null : name, path };
};

/** A snapshot that holds the given files, and knows the given components and what is said of its objects. */
export function snapshot(
  files: Readonly<Record<string, string | Uint8Array>>,
  components: readonly ComponentToShow[] = [],
  described: readonly DescribedObject[] = [],
): SnapshotContents {
  const byKey = [...components].sort((one, other) => (one.key < other.key ? -1 : 1));
  return {
    below: (folder) =>
      Object.keys(files)
        .filter((path) => path.startsWith(folder))
        .sort(),
    read: (path) => {
      const content = files[path];
      if (content === undefined) throw new Error(`no file ${path}`);
      return typeof content === 'string' ? new TextEncoder().encode(content) : content;
    },
    component: (key) => byKey.find((one) => one.key === key) ?? null,
    partsOf: (key: ComponentKey) => byKey.filter((one) => parentKey(one.key) === key),
    described: (object) => described.find((one) => one.name.toLowerCase() === object) ?? null,
  };
}

/**
 * The entries of a section, each as its line, its name and the attributes that say something. An attribute that is
 * called `line` or `name` is marked as one, so that it cannot stand for the line or the name of the entry.
 */
export const entries = (view: ComponentView, section: string): unknown[] =>
  (view.sections.find((one) => one.name === section)?.items ?? []).map(({ line, name, attributes }) => ({
    line,
    name,
    ...Object.fromEntries(
      Object.entries(saying(attributes)).map(([called, value]) => [
        called === 'line' || called === 'name' ? `(attribute) ${called}` : called,
        value,
      ]),
    ),
  }));

/** The attributes that say something. */
export const saying = (attributes: ComponentView['attributes']): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(attributes).filter(([, value]) => value !== null && !(Array.isArray(value) && value.length === 0)),
  );

/** Elements as `name=value`, with what stands in one in brackets. */
export const said = (elements: readonly ShownElement[]): string[] =>
  elements.map(({ name, value, elements: inside }) =>
    inside.length > 0 ? `${name}(${said(inside).join(' ')})` : `${name}=${String(value)}`,
  );
