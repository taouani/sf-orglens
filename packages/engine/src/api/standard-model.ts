/**
 * The model of the standard objects and fields of Salesforce that the engine ships (decision records 0186 and 0187):
 * the file `standard/model.json` of the package, which the step "standard" of the live-org workflow took from a fresh
 * scratch org, and which of its objects an analysis is given.
 *
 * To an analysis the model is a list of objects and a description that does not deny (`extraction/apex-schema.ts`): a
 * field it defines is checked, and a field it lacks stays as it was. A snapshot of a repository is given every object of
 * the model. A snapshot of an org has the word of the org first, so it is given only the objects the org did not
 * describe and was not asked to, and of those, where the org gave its list of objects, only the objects the list holds.
 */
import { readFileSync } from 'node:fs';
import { foldName } from '../core/keys.ts';
import type { DescribedChild, DescribedField, ObjectDescription } from '../sources/describe.ts';

/** The form of the file this version of the engine reads. */
const MODEL_FORM = 1;

/** What the file says besides its objects. */
interface StandardModelFacts {
  /** The API version the scratch org described its objects with, such as `68.0`. */
  readonly apiVersion: string;
  /** The edition of the scratch org. */
  readonly edition: string;
  /** The features its definition turned on. */
  readonly features: readonly string[];
  /** The number of the run of the workflow the file was taken in. */
  readonly run: number | null;
}

interface StandardModel extends StandardModelFacts {
  /** Sorted by name. */
  readonly objects: readonly ObjectDescription[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const texts = (value: unknown, where: string): string[] => {
  if (!Array.isArray(value) || !value.every(isText)) throw fault(`${where} is no list of texts`);
  return value;
};
const list = (value: unknown, where: string): unknown[] => {
  if (!Array.isArray(value)) throw fault(`${where} is no list`);
  return value;
};
const text = (value: unknown, where: string): string => {
  if (!isText(value)) throw fault(`${where} is no text`);
  return value;
};

/** The file is part of the engine: one that cannot be read is a fault of the engine, not of a snapshot. */
const fault = (why: string): Error =>
  new Error(`The model of the standard objects that this version of OrgLens ships cannot be read: ${why}.`);

/**
 * Reads a model from the text of its file. The tests of the file hold its whole form; this reads what the engine
 * needs, and refuses a file whose form it does not know.
 */
export function parseStandardModel(content: string): StandardModel {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw fault('it is not JSON');
  }
  if (!isRecord(parsed)) throw fault('it is not an object');
  if (parsed['form'] !== MODEL_FORM) throw fault(`its form is not ${String(MODEL_FORM)}`);
  const run = parsed['run'];
  if (run !== null && !Number.isInteger(run)) throw fault('its run is no number');
  const objects = list(parsed['objects'], 'objects').map((one, at): ObjectDescription => {
    const where = `object ${String(at)}`;
    if (!isRecord(one)) throw fault(`${where} is not an object`);
    const fields = list(one['fields'], `${where}, fields`).map((field, index): DescribedField => {
      const of = `${where}, field ${String(index)}`;
      if (!isRecord(field)) throw fault(`${of} is not an object`);
      const name = text(field['name'], `${of}, name`);
      const type = text(field['type'], `${of}, type`);
      const referenceTo = texts(field['referenceTo'], `${of}, referenceTo`);
      const relationshipName = field['relationshipName'];
      if (relationshipName !== null && !isText(relationshipName)) throw fault(`${of} has no name of a relationship`);
      return { name, type, referenceTo, relationshipName };
    });
    const childRelationships = list(one['childRelationships'], `${where}, childRelationships`).map(
      (child, index): DescribedChild => {
        const of = `${where}, child relationship ${String(index)}`;
        if (!isRecord(child)) throw fault(`${of} is not an object`);
        return {
          relationshipName: text(child['relationshipName'], `${of}, relationshipName`),
          childSObject: text(child['childSObject'], `${of}, childSObject`),
          field: text(child['field'], `${of}, field`),
        };
      },
    );
    return { name: text(one['name'], `${where}, name`), fields, childRelationships };
  });
  return {
    apiVersion: text(parsed['apiVersion'], 'apiVersion'),
    edition: text(parsed['edition'], 'edition'),
    features: texts(parsed['features'], 'features'),
    run: run as number | null,
    objects,
  };
}

let shipped: StandardModel | undefined;

/** The model the engine ships, read once in a process. */
export function shippedStandardModel(): StandardModel {
  shipped ??= parseStandardModel(readFileSync(new URL('../../standard/model.json', import.meta.url), 'utf8'));
  return shipped;
}

/** What a snapshot of an org says of its objects, where the analysis is of one. */
export interface OrgObjects {
  /** The objects the org described. */
  readonly described: readonly ObjectDescription[];
  /** The objects of which the snapshot holds a file: those the org was asked to describe. */
  readonly withFiles: readonly string[];
  /** The objects the org lists, where it gave its whole list. */
  readonly listed: readonly string[] | undefined;
}

/**
 * The objects of a model that an analysis is given: every one for a snapshot of a repository (`org` is `undefined`).
 * For a snapshot of an org, none that the org described or was asked to describe, since the word of the org comes
 * first, also where it said that it does not know an object or gave no description of it, and, where the org gave its
 * list, none the list lacks.
 */
export function standardObjectsFor(
  model: Pick<StandardModel, 'objects'>,
  org: OrgObjects | undefined,
): readonly ObjectDescription[] {
  if (org === undefined) return model.objects;
  const asked = new Set([...org.described.map((one) => one.name), ...org.withFiles].map(foldName));
  const listed = org.listed === undefined ? undefined : new Set(org.listed.map(foldName));
  return model.objects.filter((one) => {
    const folded = foldName(one.name);
    return !asked.has(folded) && (listed === undefined || listed.has(folded));
  });
}
