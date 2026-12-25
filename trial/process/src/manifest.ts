/**
 * The manifest of a run: which snapshot it reads, the key it is scored with, and the export files of the configuration
 * objects. Its format is described in the README. Paths are relative to the folder of the manifest.
 */
import { dirname, resolve } from 'node:path';
import { foldName } from '../../../packages/engine/src/core/keys.ts';
import { FAMILIES, type Family } from './answer-key.ts';
import { checkedYaml } from './checked.ts';

interface ConfigurationObject {
  readonly object: string;
  /** The absolute path of the CSV file with its rows. */
  readonly export: string;
  /** The fields that select a variant, named only where Apex reads the rows. Each is a hint, and the hints are counted. */
  readonly selects: readonly string[];
}

export interface Manifest {
  readonly project: string;
  /** The absolute path of the folder with the `orglens.toml` of the workspace. */
  readonly workspace: string;
  /** The name of the source in that workspace. */
  readonly source: string;
  /** The absolute path of the answer key. `null` for a run without one. */
  readonly key: string | null;
  /** The families of processes the run measures. */
  readonly families: readonly Family[];
  readonly configuration: readonly ConfigurationObject[];
}

export function readManifest(path: string, text: string): Manifest {
  const file = checkedYaml(path, text);
  const absolute = (relative: string): string => resolve(dirname(path), relative);
  const root = file.fields(
    file.value,
    [],
    ['version', 'project', 'workspace', 'source'],
    ['key', 'families', 'configuration'],
  );
  if (root['version'] !== undefined && root['version'] !== '1') file.problem(['version'], 'Expected the version 1.');
  const families = file.list(root['families'], ['families'], (one, place) => file.oneOf(one, place, FAMILIES));
  if (Array.isArray(root['families']) && families.length === 0) file.problem(['families'], 'The list names no family.');
  const seen = new Set<string>();
  const manifest = {
    project: file.text(root['project'], ['project']),
    workspace: absolute(file.text(root['workspace'], ['workspace'])),
    source: file.text(root['source'], ['source']),
    key: root['key'] === undefined ? null : absolute(file.text(root['key'], ['key'])),
    families: families.length === 0 ? FAMILIES : FAMILIES.filter((family) => families.includes(family)),
    configuration: file.list(root['configuration'], ['configuration'], (one, place) => {
      const entry = file.fields(one, place, ['object', 'export'], ['selects']);
      const object = file.text(entry['object'], [...place, 'object']);
      if (seen.has(foldName(object))) file.problem([...place, 'object'], `The object "${object}" is named twice.`);
      seen.add(foldName(object));
      return {
        object,
        export: absolute(file.text(entry['export'], [...place, 'export'])),
        selects: file.list(entry['selects'], [...place, 'selects'], (field, at) => file.text(field, at)),
      };
    }),
  };
  file.finish();
  return manifest;
}
