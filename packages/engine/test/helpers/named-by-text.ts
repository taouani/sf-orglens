/**
 * What the methods of a made-up class name by a text, of two made-up objects: what the tests of a field and the object
 * it is of ask (decision records 0238 and 0239).
 */
import { analyseSource } from '../../src/extraction/analyse.ts';
import type { ApexReader } from '../../src/extraction/apex-syntax.ts';
import { ApexSource } from './written-source.ts';

/** Where a warning stands, as `line:column`. */
const placeOf = (details: Readonly<Record<string, unknown>> | null | undefined): string => {
  const { line, column } = (details ?? {}) as { readonly line?: number; readonly column?: number };
  return `${String(line)}:${String(column)}`;
};

/**
 * What each method of a class names by a text, by the name of the method: `swatch.red` a field, `swatch` an object,
 * `swatch.?` a field of it that is not known, `none.pale` a field that the object lacks, and after `!` what was not
 * followed: the names, or `?` where none is known. `beside` adds the place where it stands, or the step that finds it, or
 * with `dml` what DML writes: `insert swatch`.
 */
export const namedByText = (
  reader: ApexReader,
  members: readonly string[],
  beside?: 'place' | 'step' | 'dml',
): Record<string, string[]> => {
  const source = new ApexSource();
  for (const [object, fields] of Object.entries({
    Swatch__c: ['Red__c', 'Blue__c'],
    Tile__c: ['Brim__c', 'Crest__c'],
  })) {
    source.object(object, '<label>Label</label>');
    for (const field of fields) source.field(object, field, '<type>Text</type>');
  }
  source.object('Tint_Rule__mdt', '<label>Tint Rule</label>');
  for (const field of ['Of__c', 'Aim__c']) source.field('Tint_Rule__mdt', field, '<type>Text</type>');
  source.metadataRecord('Tint_Rule', 'Warm', { Of__c: 'Swatch__c', Aim__c: 'Red__c' });
  source.metadataRecord('Tint_Rule', 'Edge', { Of__c: 'Tile__c', Aim__c: 'Brim__c' });
  source.apexClass('Sorter', ['public class Sorter {', ...members, '}', ''].join('\n'));
  const analysis = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] });
  const named: Record<string, string[]> = {};
  const add = (key: string, what: string, at: string, step = ''): void => {
    const method = /#(?:method:)?([a-z0-9]+)/.exec(key)?.[1] ?? key;
    (named[method] ??= []).push(beside === 'place' ? `${what} at ${at}` : beside === 'step' ? `${what} ${step}` : what);
  };
  for (const { key, references } of analysis.components) {
    for (const { to, toNameRaw, attrs, confidence, location } of references) {
      const op = beside === 'dml' && attrs?.['via'] === 'dml' ? `${attrs['op'] as string} ` : undefined;
      if (attrs?.['via'] !== 'text' && op === undefined) continue;
      const [, object = '', field] = /^Custom(?:Object|Field):([a-z]+)__c(?:\.([a-z]+)__c)?$/.exec(to ?? '') ?? [];
      const what =
        to === null
          ? `none.${toNameRaw.toLowerCase().replace('__c', '')}`
          : field !== undefined
            ? `${object}.${field}`
            : `${object}${confidence === 'possible' ? '.?' : ''}`;
      add(
        key,
        `${op ?? ''}${what}`,
        `${String(location?.line)}:${String(location?.column)}`,
        attrs?.['step'] as string,
      );
    }
  }
  for (const { componentKey, details } of analysis.issues) {
    const names = details?.['notFollowed'] as readonly string[] | undefined;
    const what = names === undefined || names.length === 0 ? '?' : names.join(', ').toLowerCase().replaceAll('__c', '');
    add(componentKey ?? '', `! ${what}`, placeOf(details));
  }
  return Object.fromEntries(Object.entries(named).map(([method, what]) => [method, [...new Set(what)].sort()]));
};
