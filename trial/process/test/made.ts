/**
 * Files of metadata made for a test, written as data, and a workspace with a snapshot of them.
 *
 * A value of an element is a text, a list of elements of one name, or the elements in it, in their order.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openWorkspace } from '../../../packages/engine/src/api/workspace.ts';
import { createRepo } from '../../../packages/engine/test/helpers/git-repo.ts';
import { readFacts, type ProjectFacts } from '../src/facts/facts.ts';
import type { Manifest } from '../src/manifest.ts';
import { openSnapshot } from '../src/snapshot.ts';
import { remove, temporaryFolder } from './helpers.ts';

export type Made = string | number | boolean | readonly Made[] | { readonly [name: string]: Made };

const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function elements(name: string, value: Made): string {
  if (Array.isArray(value)) return (value as readonly Made[]).map((one) => elements(name, one)).join('');
  const inside =
    typeof value === 'object'
      ? `\n${Object.entries(value)
          .map(([child, held]) => elements(child, held))
          .join('')}`
      : escaped(String(value));
  return `<${name}>${inside}</${name}>\n`;
}

/** A file of metadata with one root element. */
export const xml = (root: string, value: Readonly<Record<string, Made>>): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n${elements(root, value).replace('>', ' xmlns="http://soap.sforce.com/2006/04/metadata">')}`;

const FOLDER = 'force-app/main/default/';

/** The files of an object with its fields, by name. A field is given by what stands in its file beside its name. */
export function objectFiles(
  name: string,
  fields: Readonly<Record<string, Readonly<Record<string, Made>>>>,
  more: Readonly<Record<string, Made>> = {},
): Record<string, string> {
  const folder = `objects/${name}/`;
  return {
    ...(name.includes('__')
      ? { [`${folder}${name}.object-meta.xml`]: xml('CustomObject', { label: name, ...more }) }
      : {}),
    ...Object.fromEntries(
      Object.entries(fields).map(([field, said]) => [
        `${folder}fields/${field}.field-meta.xml`,
        xml('CustomField', { fullName: field, label: field, ...said }),
      ]),
    ),
  };
}

/** The elements of a picklist field with these values. The first can be the default. */
export const picklist = (values: readonly string[], withDefault = false): Readonly<Record<string, Made>> => ({
  type: 'Picklist',
  valueSet: {
    valueSetDefinition: {
      sorted: false,
      value: values.map((fullName, index) => ({
        fullName,
        default: withDefault && index === 0,
        label: fullName.replaceAll('_', ' '),
      })),
    },
  },
});

/** An active flow that a saved record sets off. `start` and `parts` are what its file says beside that. */
export const flowOn = (
  object: string,
  start: Readonly<Record<string, Made>>,
  parts: Readonly<Record<string, Made>> = {},
): string =>
  xml('Flow', {
    label: 'Made for a test',
    processType: 'AutoLaunchedFlow',
    status: 'Active',
    start: { object, triggerType: 'RecordAfterSave', recordTriggerType: 'CreateAndUpdate', ...start },
    ...parts,
  });

/** The elements of a condition of a flow, or of a filter where the left side is a field. */
export const filter = (field: string, value: string, operator = 'EqualTo'): Readonly<Record<string, Made>> => ({
  field,
  operator,
  value: { stringValue: value },
});
export const to = (targetReference: string): Readonly<Record<string, Made>> => ({ targetReference });

export interface MadeProject {
  readonly facts: ProjectFacts;
  close(): void;
}

/** A snapshot of a project with these files, by their paths below `force-app/main/default`, with its facts. */
export async function madeProject(
  files: Readonly<Record<string, string>>,
  configuration: Manifest['configuration'] = [],
): Promise<MadeProject> {
  const root = temporaryFolder();
  const repo = createRepo(join(root, 'made'));
  repo.write('sfdx-project.json', '{ "packageDirectories": [{ "path": "force-app", "default": true }] }\n');
  for (const [path, content] of Object.entries(files)) repo.write(`${FOLDER}${path}`, content);
  repo.commit();
  writeFileSync(join(root, 'orglens.toml'), 'schema_version = 1\n[sources.made]\nkind = "git"\nrepo = "made"\n');
  const workspace = await openWorkspace({ root, env: {} });
  await workspace.snapshot('made');
  const snapshot = openSnapshot(root, 'made');
  return {
    facts: readFacts(snapshot, configuration),
    close: () => {
      snapshot.close();
      remove(root);
    },
  };
}
