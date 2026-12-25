/**
 * The answer key of a project: its types, and the reader that checks one. The format is the one of the section "Format
 * of the key" of docs/plans/process-trial.md.
 */
import { foldName } from '../../../packages/engine/src/core/keys.ts';
import { checkedYaml, type Checked } from './checked.ts';
import { canMeanTheSame, selecting } from './names.ts';
import { START_KINDS } from './report.ts';

export const FAMILIES = ['approval', 'care', 'other'] as const;
export type Family = (typeof FAMILIES)[number];

/** Where an entry of a key comes from. */
export const KEY_SOURCES = ['documentation', 'read by hand'] as const;
export type KeySource = (typeof KEY_SOURCES)[number];

const KEY_START_KINDS = [...START_KINDS, 'outside'] as const;

interface KeyStart {
  /** `null` where nobody starts it, such as a schedule. */
  readonly who: string | null;
  /** The component where it starts, or plain words for the kind `outside`. */
  readonly where: string;
  readonly kind: (typeof KEY_START_KINDS)[number];
}

/** What proves an outcome: a value of a field, or words where no field holds it. */
type Proof = { readonly object: string; readonly field: string; readonly value: string } | { readonly words: string };

export interface KeyVariant {
  readonly id: string;
  readonly name: string;
  /** Pairs of a field and its value, which can be an empty text. No pairs where the key gives none. */
  readonly selects: readonly (readonly [field: string, value: string])[];
  readonly path: readonly string[];
}

export interface KeyProcess {
  readonly id: string;
  readonly family: Family;
  readonly name: string;
  readonly source: KeySource;
  readonly starts: readonly KeyStart[];
  readonly mainRecord: string;
  readonly roles: readonly string[];
  readonly outcomes: readonly { readonly name: string; readonly proof: Proof }[];
  /** How many variants the business counts. 0 where the process has one path. */
  readonly variantCount: number;
  /** The variants the key gives in full: with selecting values, with a path, or with both. */
  readonly writtenOut: readonly KeyVariant[];
}

export interface AnswerKey {
  readonly project: string;
  readonly processes: readonly KeyProcess[];
  readonly notProcesses: readonly { readonly what: string; readonly why: string }[];
}

export interface KeyReading {
  readonly key: AnswerKey;
  /** What is not wrong and may still not be meant. The run goes on with them. */
  readonly notes: readonly string[];
}

function readProof(file: Checked, value: unknown, path: (string | number)[]): Proof {
  if (typeof value === 'object' && value !== null && Object.hasOwn(value, 'words')) {
    const { words } = file.fields(value, path, ['words']);
    return { words: file.text(words, [...path, 'words']) };
  }
  const proof = file.fields(value, path, ['object', 'field', 'value']);
  return {
    object: file.text(proof['object'], [...path, 'object']),
    field: file.text(proof['field'], [...path, 'field']),
    value: file.text(proof['value'], [...path, 'value']),
  };
}

export function readAnswerKey(name: string, text: string): KeyReading {
  const file = checkedYaml(name, text);
  const notes: string[] = [];
  const ids = new Set<string>();
  /** An id names one thing in the whole file, whatever its case, since the sheets name a process by it. */
  const id = (value: unknown, path: (string | number)[]): string => {
    const found = file.text(value, path);
    if (found === '') return found;
    if (ids.has(foldName(found))) file.problem(path, `The id "${found}" is given twice.`);
    if (foldName(found) === 'none') file.problem(path, 'The id "none" is the word of the judging sheet for no match.');
    ids.add(foldName(found));
    return found;
  };

  /** A value without quotes is compared as the text it is, and its writer may have meant what YAML makes of it. */
  const noteText = (owner: string, field: string, text: string, path: (string | number)[]): void => {
    const read = file.readAs(path);
    if (read === null) return;
    notes.push(
      `${owner} gives ${field} the value "${text}" without quotes, which YAML reads as ${read}. ` +
        'It is compared as the text between these quotes.',
    );
  };

  const root = file.fields(file.value, [], ['version', 'project', 'processes'], ['not_processes']);
  if (root['version'] !== undefined && root['version'] !== '1') file.problem(['version'], 'Expected the version 1.');

  const project = file.text(root['project'], ['project']);
  const processes = file.list(root['processes'], ['processes'], (item, at): KeyProcess => {
    const path = [...at];
    const entry = file.fields(
      item,
      path,
      ['id', 'family', 'name', 'source', 'starts', 'main_record', 'outcomes', 'variants'],
      ['roles'],
    );
    const processId = id(entry['id'], [...path, 'id']);
    const mainRecord = file.text(entry['main_record'], [...path, 'main_record']);
    const variantsPath = [...path, 'variants'];
    const variants = file.fields(
      entry['variants'] ?? {},
      variantsPath,
      entry['variants'] === undefined ? [] : ['count'],
      ['written_out'],
    );
    const variantCount = file.count(variants['count'], [...variantsPath, 'count']);
    const written = file.list(variants['written_out'], [...variantsPath, 'written_out'], (one, place): KeyVariant => {
      const variant = file.fields(one, place, ['id', 'name'], ['selects', 'path']);
      const read = {
        id: id(variant['id'], [...place, 'id']),
        name: file.text(variant['name'], [...place, 'name']),
        selects:
          variant['selects'] === undefined ? [] : file.selectingValues(variant['selects'], [...place, 'selects']),
        path: file.list(variant['path'], [...place, 'path'], (role, where) => file.text(role, where)),
      };
      const fields = new Set<string>();
      for (const [name, text] of read.selects) {
        const at = [...place, 'selects', name];
        const { object, field } = selecting(mainRecord, name, text);
        const one = foldName(`${object}.${field}`);
        if (fields.has(one)) file.problem(at, `The variant names the field ${object}.${field} twice.`);
        fields.add(one);
        noteText(read.id, name, text, at);
      }
      if (read.selects.length === 0 && read.path.length === 0) {
        notes.push(`${read.id} has neither "selects" nor "path". It counts by number, as one that is not written out.`);
      }
      return read;
    });
    if (written.length > variantCount) {
      file.problem(
        variantsPath,
        `${String(written.length)} variants are written out, and "count" is ${String(variantCount)}.`,
      );
    }
    const starts = file.list(entry['starts'], [...path, 'starts'], (one, place): KeyStart => {
      const start = file.fields(one, place, ['where', 'kind'], ['who']);
      return {
        who: start['who'] === undefined ? null : file.text(start['who'], [...place, 'who']),
        where: file.text(start['where'], [...place, 'where']),
        kind: file.oneOf(start['kind'], [...place, 'kind'], KEY_START_KINDS),
      };
    });
    const outcomes = file.list(entry['outcomes'], [...path, 'outcomes'], (one, place) => {
      const outcome = file.fields(one, place, ['name', 'proof']);
      const name = file.text(outcome['name'], [...place, 'name']);
      if (outcome['proof'] === undefined) return { name, proof: { words: '' } };
      const proof = readProof(file, outcome['proof'], [...place, 'proof']);
      if (!('words' in proof)) noteText(processId, proof.field, proof.value, [...place, 'proof', 'value']);
      return { name, proof };
    });
    if (starts.every(({ kind }) => kind === 'outside') && outcomes.every(({ proof }) => 'words' in proof)) {
      notes.push(
        `${processId} has no start inside the org and no outcome in a field, so no listed process can match it.`,
      );
    }
    return {
      id: processId,
      family: file.oneOf(entry['family'], [...path, 'family'], FAMILIES),
      name: file.text(entry['name'], [...path, 'name']),
      source: file.oneOf(entry['source'], [...path, 'source'], KEY_SOURCES),
      starts,
      mainRecord,
      roles: file.list(entry['roles'], [...path, 'roles'], (role, place) => file.text(role, place)),
      outcomes,
      variantCount,
      writtenOut: written.filter(({ selects, path: roles }) => selects.length > 0 || roles.length > 0),
    };
  });

  const notProcesses = file.list(root['not_processes'], ['not_processes'], (item, path) => {
    const entry = file.fields(item, path, ['what', 'why']);
    return { what: file.text(entry['what'], [...path, 'what']), why: file.text(entry['why'], [...path, 'why']) };
  });
  // An entry has no kind, so it is held against every start by its name alone, as rule 7 does.
  for (const { id: processId, starts } of processes) {
    for (const where of new Set(starts.flatMap((start) => (start.kind === 'outside' ? [] : [start.where])))) {
      const entry = notProcesses.find(({ what }) => canMeanTheSame(where, what));
      if (entry === undefined) continue;
      notes.push(
        `${processId} starts at ${where}, and "not_processes" names ${entry.what}. ` +
          'A listed process that starts at a component of that name is judged as not recognised.',
      );
    }
  }

  file.finish();
  return { key: { project, processes, notProcesses }, notes };
}
