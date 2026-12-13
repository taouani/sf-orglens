/**
 * The model of the standard objects and fields of Salesforce, as the step "standard" of the live-org workflow takes it
 * from a scratch org (`describe-standard.ts`, decision record 0186): its form, how it is made of the descriptions of the
 * org, how it is written, and the check of its form that the first process of the step makes before it writes the file
 * (`own-output.ts`).
 *
 * A model holds, for each object the org lists whose name holds no `__`, the fields whose names hold none, with their
 * types, the objects a lookup points at and the name of its relationship, and the child relationships whose names hold
 * none: what a description of the engine keeps (`sources/describe.ts`, decision record 0085), and nothing else. A name
 * that holds `__` is of a custom object, a custom field or a package, which a fresh scratch org has none of but what
 * its features may bring. Besides, the model names the API version, the edition and the features of the org, and the
 * number of the run of the workflow it was taken in.
 */
import type { DescribedChild, DescribedField, ObjectDescription } from '../../src/sources/describe.ts';

/** The form of a model. A change of what it holds is a new form. */
export const MODEL_FORM = 1;

export interface StandardModel {
  readonly form: typeof MODEL_FORM;
  /** The API version of the descriptions, such as `66.0`. */
  readonly apiVersion: string;
  /** The edition of the scratch org, as its definition names it. */
  readonly edition: string;
  /** The features of its definition, sorted. */
  readonly features: readonly string[];
  /** The number of the run of the workflow the model was taken in, or `null` outside a run. */
  readonly run: number | null;
  /** Sorted by name. */
  readonly objects: readonly ObjectDescription[];
}

/** What the model leaves out of the descriptions, because a name holds `__`. */
export interface LeftOut {
  readonly objects: number;
  readonly fields: number;
  readonly childRelationships: number;
}

const ordered = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** A name that holds `__` is of a custom object, a custom field or a package. */
const custom = (name: string): boolean => name.includes('__');

/** The objects the model holds of a list: those whose names hold no `__`. */
export function standardObjects(names: readonly string[]): string[] {
  return names.filter((name) => !custom(name)).sort(ordered);
}

/** The model of the descriptions of a scratch org, and what it leaves out of them. */
export function standardModel(input: {
  readonly apiVersion: string;
  readonly edition: string;
  readonly features: readonly string[];
  readonly run: number | null;
  readonly descriptions: readonly ObjectDescription[];
}): { model: StandardModel; left: LeftOut } {
  let objects = 0;
  let fields = 0;
  let childRelationships = 0;
  const kept: ObjectDescription[] = [];
  for (const description of input.descriptions) {
    if (custom(description.name)) {
      objects += 1;
      continue;
    }
    const ownFields: DescribedField[] = [];
    for (const field of description.fields) {
      const names = [
        field.name,
        ...field.referenceTo,
        ...(field.relationshipName === null ? [] : [field.relationshipName]),
      ];
      if (names.some(custom)) {
        fields += 1;
        continue;
      }
      ownFields.push({
        name: field.name,
        type: field.type,
        referenceTo: [...new Set(field.referenceTo)].sort(ordered),
        relationshipName: field.relationshipName,
      });
    }
    const ownChildren: DescribedChild[] = [];
    const seen = new Set<string>();
    for (const child of description.childRelationships) {
      if ([child.relationshipName, child.childSObject, child.field].some(custom)) {
        childRelationships += 1;
        continue;
      }
      // The same child relationship twice is kept once.
      const key = `${child.relationshipName}\u0000${child.childSObject}\u0000${child.field}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ownChildren.push({
        relationshipName: child.relationshipName,
        childSObject: child.childSObject,
        field: child.field,
      });
    }
    kept.push({
      name: description.name,
      fields: ownFields.sort((a, b) => ordered(a.name, b.name)),
      childRelationships: ownChildren.sort(
        (a, b) =>
          ordered(a.relationshipName, b.relationshipName) ||
          ordered(a.childSObject, b.childSObject) ||
          ordered(a.field, b.field),
      ),
    });
  }
  const model: StandardModel = {
    form: MODEL_FORM,
    apiVersion: input.apiVersion,
    edition: input.edition,
    features: [...new Set(input.features)].sort(ordered),
    run: input.run,
    objects: kept.sort((a, b) => ordered(a.name, b.name)),
  };
  return { model, left: { objects, fields, childRelationships } };
}

/** The text of a model, as the step hands it over and as it is checked: JSON with two spaces, and a line end. */
export const modelText = (model: StandardModel): string => `${JSON.stringify(model, null, 2)}\n`;

/** The largest text a check takes. */
const LARGEST = 64 * 1024 * 1024;
/** A name of Salesforce as the model holds it: letters, digits and single underscores, beginning with a letter. */
const NAME = /^[A-Za-z][A-Za-z0-9_]{0,79}$/;
/** A type of a field, a word of the REST API of letters and digits: `string`, `reference`, `anyType`, `base64`. */
const TYPE = /^[a-z][A-Za-z0-9]{1,39}$/;
const API_VERSION = /^\d{2,3}\.0$/;
const EDITION = /^[A-Z][A-Za-z]{1,39}(?: [A-Z][A-Za-z]{1,39})?$/;
/** A feature of a definition, with a number where it takes one: `PersonAccounts`, `MultiCurrency:3`. */
const FEATURE = /^[A-Z][A-Za-z0-9]{1,79}(?::\d{1,6})?$/;
/** The form of the id of an org, wherever it stands. */
const ORG_ID = /00D[A-Za-z0-9]{12}/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const hasKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(value).join(',') === keys.join(',');
const isName = (value: unknown): value is string => typeof value === 'string' && NAME.test(value) && !custom(value);
/** True if each text comes after the one before it. */
const rising = (texts: readonly string[]): boolean =>
  texts.every((text, i) => i === 0 || ordered(texts[i - 1] ?? '', text) < 0);

/**
 * What is wrong with the form of the text of a model, in sentences that hold numbers and no part of the text. Empty
 * where nothing is. The first process of the step writes the file only then (`own-output.ts`).
 */
export function modelProblems(text: string): string[] {
  if (Buffer.byteLength(text, 'utf8') > LARGEST) return ['The text is larger than 64 MiB.'];
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return ['The text is not JSON.'];
  }
  if (!isRecord(value) || !hasKeys(value, ['form', 'apiVersion', 'edition', 'features', 'run', 'objects'])) {
    return ['The text is no object with the six keys of a model, in their order.'];
  }
  const problems: string[] = [];
  if (value['form'] !== MODEL_FORM) problems.push(`The form is not ${String(MODEL_FORM)}.`);
  if (typeof value['apiVersion'] !== 'string' || !API_VERSION.test(value['apiVersion'])) {
    problems.push('The API version does not have the form of one.');
  }
  if (typeof value['edition'] !== 'string' || !EDITION.test(value['edition'])) {
    problems.push('The edition does not have the form of one.');
  }
  const features = value['features'];
  if (
    !Array.isArray(features) ||
    !features.every((one): one is string => typeof one === 'string' && FEATURE.test(one)) ||
    !rising(features)
  ) {
    problems.push('The features are not a sorted list of names of features, each once.');
  }
  const run = value['run'];
  if (run !== null && !(typeof run === 'number' && Number.isInteger(run) && run > 0 && run < 1e9)) {
    problems.push('The run is neither null nor the number of a run.');
  }
  const objects = value['objects'];
  if (!Array.isArray(objects)) {
    problems.push('The objects are no list.');
    return problems;
  }
  const names: string[] = [];
  objects.forEach((object: unknown, i) => {
    const at = `Object ${String(i + 1)}`;
    if (!isRecord(object) || !hasKeys(object, ['name', 'fields', 'childRelationships'])) {
      problems.push(`${at} is no object with the three keys of a description, in their order.`);
      return;
    }
    if (!isName(object['name'])) problems.push(`${at} has a name that is not one of a standard object.`);
    else names.push(object['name']);
    const fields = object['fields'];
    if (!Array.isArray(fields)) {
      problems.push(`${at} has no list of fields.`);
    } else {
      const fieldNames: string[] = [];
      fields.forEach((field: unknown, j) => {
        const of = `${at}, field ${String(j + 1)}`;
        if (!isRecord(field) || !hasKeys(field, ['name', 'type', 'referenceTo', 'relationshipName'])) {
          problems.push(`${of} is no object with the four keys of a field, in their order.`);
          return;
        }
        if (isName(field['name'])) fieldNames.push(field['name']);
        else problems.push(`${of} has a name that is not one of a standard field.`);
        if (typeof field['type'] !== 'string' || !TYPE.test(field['type'])) {
          problems.push(`${of} has a type that is no word of the REST API.`);
        }
        const to = field['referenceTo'];
        if (!Array.isArray(to) || !to.every(isName) || !rising(to)) {
          problems.push(`${of} does not point at a sorted list of standard objects, each once.`);
        }
        if (field['relationshipName'] !== null && !isName(field['relationshipName'])) {
          problems.push(`${of} has a relationship whose name is not one of a standard relationship.`);
        }
      });
      if (fieldNames.length === fields.length && !rising(fieldNames)) {
        problems.push(`${at} has fields that are not sorted by name, each once.`);
      }
    }
    const children = object['childRelationships'];
    if (!Array.isArray(children)) {
      problems.push(`${at} has no list of child relationships.`);
    } else {
      const keys: string[] = [];
      children.forEach((child: unknown, j) => {
        const of = `${at}, child relationship ${String(j + 1)}`;
        if (!isRecord(child) || !hasKeys(child, ['relationshipName', 'childSObject', 'field'])) {
          problems.push(`${of} is no object with the three keys of a child relationship, in their order.`);
          return;
        }
        const { relationshipName, childSObject, field } = child;
        if (!isName(relationshipName) || !isName(childSObject) || !isName(field)) {
          problems.push(`${of} holds a name that is not one of a standard relationship, object or field.`);
          return;
        }
        keys.push(`${relationshipName}\u0000${childSObject}\u0000${field}`);
      });
      if (keys.length === children.length && !rising(keys)) {
        problems.push(`${at} has child relationships that are not sorted, each once.`);
      }
    }
  });
  if (names.length === objects.length && !rising(names)) {
    problems.push('The objects are not sorted by name, each once.');
  }
  if (ORG_ID.test(text)) problems.push('The text holds something of the form of the id of an org.');
  if (problems.length === 0 && text !== `${JSON.stringify(value, null, 2)}\n`) {
    problems.push('The text is not written as a model is written: JSON with two spaces, and a line end at the end.');
  }
  return problems;
}
