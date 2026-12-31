/**
 * What an org defines, for the analysis of a repository that tracks it (decision record 0254).
 *
 * A repository often holds a part of the metadata of its org: the records of a custom metadata type and not the files
 * of its fields, or code that names a lookup field and not the file of that field. Where `orglens.toml` says so, the
 * analysis looks such a name up in a snapshot of the org: in the files of its objects and fields, in what the org said
 * of its objects, and in the list of its objects. A definition of the org is no component of the repository, so what
 * refers to it is `external`, as what refers to a standard field is.
 *
 * The files of the repository always come first, and the org never denies: a snapshot of an org is taken at another time
 * than a commit is made, so a name the org lacks is as it would be without the org.
 */
import { buildKey, foldName, type ComponentKey } from '../core/keys.ts';
import type { ObjectDescription } from '../sources/describe.ts';
import type { ResolvedComponent } from '../sources/resolve.ts';
import type { SourceTree } from '../sources/tree.ts';
import { lookupFieldOf, type FieldFacts, type ObjectModel, type OrgFiles } from './model.ts';
import { isCustomName } from './names.ts';
import { readField } from './objects.ts';
import { textOf } from './values.ts';
import { childOf, childrenOf, readXml, type XmlDocument, type XmlElement } from './xml.ts';

/** The types whose files say what a name of an object or a field stands for. */
export const DEFINING_TYPES = ['CustomObject', 'CustomField'] as const;

/** What a snapshot of an org defines. */
export interface OrgDefinitions {
  readonly files: OrgFiles;
  /** What the org said of its objects. */
  readonly descriptions: readonly ObjectDescription[];
  /** The objects the org lists. Empty where the snapshot holds no list of them. */
  readonly listed: readonly string[];
}

const keyOf = (type: string, fullName: string): ComponentKey | null => {
  try {
    return buildKey({ type, fullName });
  } catch {
    return null;
  }
};

/**
 * Reads the files of the objects and the fields of an org. A file that cannot be read defines nothing here: the
 * analysis of the snapshot of the org says so, and a name that only such a file defines is as it would be without it.
 */
export function readOrgFiles(tree: SourceTree, components: readonly ResolvedComponent[]): OrgFiles {
  /** By folded name. The name of an object is the one its own component has, and without one that of a field of it. */
  const objects = new Map<string, string>();
  const defined = new Set<ComponentKey>();
  const fields = new Map<ComponentKey, FieldFacts>();
  /** The files that hold the fields of an object, each parsed once. */
  const shared = new Map<string, XmlDocument | null>();
  const parse = (path: string): XmlDocument | null => {
    try {
      return readXml(tree.read(path)).document;
    } catch {
      return null;
    }
  };
  /** The element that defines a field, in a file of its own or in the file of its object, with its document. */
  const elementOf = ({ fullName, files, within }: ResolvedComponent): [XmlDocument, XmlElement] | null => {
    if (within === undefined) {
      const path = files.find((file) => file.endsWith('-meta.xml'));
      const document = path === undefined ? null : parse(path);
      return document?.root.local === 'CustomField' ? [document, document.root] : null;
    }
    if (!shared.has(within.file)) shared.set(within.file, parse(within.file));
    const document = shared.get(within.file) ?? null;
    if (document === null) return null;
    const own = foldName(fullName.slice(fullName.indexOf('.') + 1));
    const element = childrenOf(document.root, within.element).find(
      (one) => foldName(textOf(childOf(one, within.nameElement)) ?? '') === own,
    );
    return element === undefined ? null : [document, element];
  };
  for (const component of components) {
    const { type, fullName, files } = component;
    if (type === 'CustomObject') {
      objects.set(foldName(fullName), fullName);
      const key = keyOf(type, fullName);
      if (key !== null && files.some((file) => file.endsWith('-meta.xml'))) defined.add(key);
    } else if (type === 'CustomField') {
      const key = keyOf(type, fullName);
      if (key === null) continue;
      // An object of which the org holds a field exists, also where no file is of the object itself.
      const object = fullName.slice(0, fullName.indexOf('.'));
      if (!objects.has(foldName(object))) objects.set(foldName(object), object);
      const found = elementOf(component);
      if (found === null) continue;
      const { facts } = readField(...found, object);
      defined.add(key);
      if (facts !== null) fields.set(key, facts);
    }
  }
  return { objects: [...objects.values()], defined, fields };
}

/**
 * The descriptions an analysis of a repository checks names against, each object once: what the tracked org said of
 * its objects, and the model of the standard objects for whatever the org did not say. `model` knows the files.
 *
 * What the org says of a custom field that a file of the repository defines is left out: the file says what the field
 * is, and where it leads. The file of a standard field says neither, so there the word of the org stays. A child
 * relationship of the org is left out too where a file of the repository defines the lookup field behind the same name
 * on the object itself: a name is looked for among the children first, and the field of the repository would be hidden.
 * A field the org gives no object it leads to, where the model of the standard objects knows one, is that of the model.
 */
export function descriptionsWith(
  org: readonly ObjectDescription[],
  standard: readonly ObjectDescription[],
  model: Pick<ObjectModel, 'field'>,
): readonly ObjectDescription[] {
  const inFiles = (object: string, field: string): boolean =>
    isCustomName(field) && model.field(object, field).resolution === 'resolved';
  const shipped = new Map(standard.map((one) => [foldName(one.name), one]));
  const together = org.map((one): ObjectDescription => {
    const other = shipped.get(foldName(one.name));
    shipped.delete(foldName(one.name));
    const shippedFields = new Map(other?.fields.map((field) => [foldName(field.name), field]));
    const fields = one.fields
      .filter((field) => !inFiles(one.name, field.name))
      .map((field) => {
        const known = field.referenceTo.length === 0 ? shippedFields.get(foldName(field.name)) : undefined;
        return known !== undefined && known.referenceTo.length > 0 ? known : field;
      });
    const children = one.childRelationships.filter(
      (child) =>
        !inFiles(child.childSObject, child.field) &&
        model.field(one.name, lookupFieldOf(child.relationshipName)).resolution !== 'resolved',
    );
    if (other === undefined) return { name: one.name, fields, childRelationships: children };
    const said = new Set(one.fields.map((field) => foldName(field.name)));
    const named = new Set(one.childRelationships.map((child) => foldName(child.relationshipName)));
    return {
      name: one.name,
      fields: [...fields, ...other.fields.filter((field) => !said.has(foldName(field.name)))],
      childRelationships: [
        ...children,
        ...other.childRelationships.filter((child) => !named.has(foldName(child.relationshipName))),
      ],
    };
  });
  return [...together, ...shipped.values()];
}
