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
import { NO_METADATA_OBJECTS } from '../extraction/model.ts';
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
// `where` names a value of the file, such as `the value "name" of field 2 of object 1`, counted from 1.
const texts = (value: unknown, where: string): string[] => {
  if (!Array.isArray(value) || !value.every(isText)) throw fault(`${capital(where)} is no list of texts.`);
  return value;
};
const list = (value: unknown, where: string): unknown[] => {
  if (!Array.isArray(value)) throw fault(`${capital(where)} is no list.`);
  return value;
};
const text = (value: unknown, where: string): string => {
  if (!isText(value)) throw fault(`${capital(where)} is no text.`);
  return value;
};
const capital = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
const valueOf = (key: string, of?: string): string => `the value "${key}"${of === undefined ? '' : ` of ${of}`}`;

/**
 * The file is part of the engine: one that cannot be read is a fault of the engine, not of a snapshot, which analysing
 * the snapshot again does not mend. `why` is one or more sentences.
 */
const fault = (why: string): Error =>
  new Error(`The model of the standard objects that this version of OrgLens ships cannot be read. ${why}`);

/**
 * Reads a model from the text of its file. The tests of the file hold its whole form; this reads what the engine
 * needs, and refuses a file whose form it does not know.
 */
export function parseStandardModel(content: string): StandardModel {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw fault('It is not JSON.');
  }
  if (!isRecord(parsed)) throw fault('It is no JSON object.');
  if (parsed['form'] !== MODEL_FORM) throw fault(`Its form is not ${String(MODEL_FORM)}.`);
  const run = parsed['run'];
  if (run !== null && !Number.isInteger(run)) throw fault('Its run is no whole number.');
  const objects = list(parsed['objects'], valueOf('objects')).map((one, at): ObjectDescription => {
    const where = `object ${String(at + 1)}`;
    if (!isRecord(one)) throw fault(`${capital(where)} is no JSON object.`);
    const fields = list(one['fields'], valueOf('fields', where)).map((field, index): DescribedField => {
      const of = `field ${String(index + 1)} of ${where}`;
      if (!isRecord(field)) throw fault(`${capital(of)} is no JSON object.`);
      const name = text(field['name'], valueOf('name', of));
      const type = text(field['type'], valueOf('type', of));
      const referenceTo = texts(field['referenceTo'], valueOf('referenceTo', of));
      const relationshipName = field['relationshipName'];
      if (relationshipName !== null && !isText(relationshipName)) {
        throw fault(`${capital(valueOf('relationshipName', of))} is neither a text nor null.`);
      }
      return { name, type, referenceTo, relationshipName };
    });
    const childRelationships = list(one['childRelationships'], valueOf('childRelationships', where)).map(
      (child, index): DescribedChild => {
        const of = `child relationship ${String(index + 1)} of ${where}`;
        if (!isRecord(child)) throw fault(`${capital(of)} is no JSON object.`);
        return {
          relationshipName: text(child['relationshipName'], valueOf('relationshipName', of)),
          childSObject: text(child['childSObject'], valueOf('childSObject', of)),
          field: text(child['field'], valueOf('field', of)),
        };
      },
    );
    return { name: text(one['name'], valueOf('name', where)), fields, childRelationships };
  });
  return {
    apiVersion: text(parsed['apiVersion'], valueOf('apiVersion')),
    edition: text(parsed['edition'], valueOf('edition')),
    features: texts(parsed['features'], valueOf('features')),
    run: run as number | null,
    objects,
  };
}

let shipped: StandardModel | undefined;

/** The text of the file the engine ships. A file that is missing or cannot be read is a broken installation. */
function shippedFile(): string {
  try {
    return readFileSync(new URL('../../standard/model.json', import.meta.url), 'utf8');
  } catch (error) {
    // The message of the system names the file by its path on this machine, so only its code is kept.
    const code = (error as { readonly code?: unknown }).code;
    throw fault(
      `Its file is missing from the package of the engine or cannot be read${typeof code === 'string' ? ` (${code})` : ''}. Install OrgLens again.`,
    );
  }
}

/** The model the engine ships, read once in a process. */
export function shippedStandardModel(): StandardModel {
  shipped ??= parseStandardModel(shippedFile());
  return shipped;
}

/** What a snapshot of an org says of its objects, where the analysis is of one. */
export interface OrgObjects {
  /** The objects the org described. */
  readonly described: readonly ObjectDescription[];
  /**
   * The objects of which the snapshot holds a file, which the org was asked to describe. An object it was asked to
   * describe only because a flow reads it is not among them (decision record 0207).
   */
  readonly withFiles: readonly string[];
  /** The objects the org lists, where it gave its whole list. */
  readonly listed: readonly string[] | undefined;
}

/**
 * The objects of a model that an analysis is given: every one for a snapshot of a repository (`org` is `undefined`).
 * For a snapshot of an org, none that the org described or was asked to describe, since the word of the org comes
 * first, also where it said that it does not know an object or gave no description of it, but for an object it was
 * asked to describe only because a flow reads it, which it lists (decision record 0207), and, where the org gave its
 * list, none the list lacks. Never `AggregateResult` and `Name`, which hold no metadata and which the list of an org
 * does not make objects either (decision records 0172 and 0187).
 */
export function standardObjectsFor(
  model: Pick<StandardModel, 'objects'>,
  org: OrgObjects | undefined,
): readonly ObjectDescription[] {
  const left = new Set(NO_METADATA_OBJECTS.map(foldName));
  if (org !== undefined)
    for (const name of [...org.described.map((one) => one.name), ...org.withFiles]) left.add(foldName(name));
  const listed = org?.listed === undefined ? undefined : new Set(org.listed.map(foldName));
  return model.objects.filter((one) => {
    const folded = foldName(one.name);
    return !left.has(folded) && (listed === undefined || listed.has(folded));
  });
}
