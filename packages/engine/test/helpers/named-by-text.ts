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
 *
 * `Tint_Rule__mdt` has two records, `Warm` of `Swatch__c` with the coat `Paint` and its checkbox `Lit__c` set, and
 * `Edge` of `Tile__c` with the coat `Floor`, whose lookups lead to an object, a field and a record of `Tint_Group__mdt`. `records` are more of them, and
 * `classes` more classes, each in a file of its own. `objects` says which fields the two objects have.
 */
export const namedByText = (
  reader: ApexReader,
  members: readonly string[],
  beside?: 'place' | 'step' | 'dml',
  records: Readonly<Record<string, Readonly<Record<string, string | null>>>> = {},
  classes: Readonly<Record<string, readonly string[]>> = {},
  objects: Readonly<Record<string, readonly string[]>> = {
    Swatch__c: ['Red__c', 'Blue__c'],
    Tile__c: ['Brim__c', 'Crest__c'],
  },
): Record<string, string[]> => {
  const source = new ApexSource();
  for (const [object, fields] of Object.entries(objects)) {
    source.object(object, '<label>Label</label>');
    for (const field of fields) source.field(object, field, '<type>Text</type>');
  }
  source.object('Tint_Rule__mdt', '<label>Tint Rule</label>');
  for (const field of ['Of__c', 'Aim__c', 'Coat__c']) source.field('Tint_Rule__mdt', field, '<type>Text</type>');
  source.field('Tint_Rule__mdt', 'Gloss__c', '<type>Picklist</type>');
  source.field('Tint_Rule__mdt', 'Lit__c', '<type>Checkbox</type>');
  const lookup = (field: string, to: string, ...more: readonly string[]): void => {
    source.field(
      'Tint_Rule__mdt',
      field,
      ...more,
      `<referenceTo>${to}</referenceTo>`,
      '<type>MetadataRelationship</type>',
    );
  };
  lookup('Goal__c', 'EntityDefinition');
  const by = '<metadataRelationshipControllingField>Tint_Rule__mdt.Goal__c</metadataRelationshipControllingField>';
  lookup('Aspect__c', 'FieldDefinition', by);
  lookup('Group__c', 'Tint_Group__mdt');
  source.object('Tint_Group__mdt', '<label>Tint Group</label>');
  source.field('Tint_Group__mdt', 'Into__c', '<type>Text</type>');
  source.metadataRecord('Tint_Group', 'Paints', { Into__c: 'Swatch__c' });
  source.metadataRecord('Tint_Group', 'Floors', { Into__c: 'Tile__c' });
  const warm = {
    Goal__c: 'Swatch__c',
    Aspect__c: 'Blue__c',
    Group__c: 'Paints',
    Coat__c: 'Paint',
    Gloss__c: 'Blue__c',
    Lit__c: 'true',
  };
  const edge = {
    Goal__c: 'Tile__c',
    Aspect__c: 'Crest__c',
    Group__c: 'Floors',
    Coat__c: 'Floor',
    Gloss__c: 'Crest__c',
    Lit__c: 'false',
  };
  source.metadataRecord('Tint_Rule', 'Warm', { Of__c: 'Swatch__c', Aim__c: 'Red__c', ...warm });
  source.metadataRecord('Tint_Rule', 'Edge', { Of__c: 'Tile__c', Aim__c: 'Brim__c', ...edge });
  for (const [name, values] of Object.entries(records)) source.metadataRecord('Tint_Rule', name, values);
  source.apexClass('Sorter', ['public class Sorter {', ...members, '}', ''].join('\n'));
  for (const [name, lines] of Object.entries(classes)) source.apexClass(name, [...lines, ''].join('\n'));
  const analysis = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] });
  const named: Record<string, string[]> = {};
  const add = (key: string, what: string, at: string, step = ''): void => {
    const method = /#(?:method:)?([a-z0-9]+)/.exec(key)?.[1] ?? key;
    (named[method] ??= []).push(beside === 'place' ? `${what} at ${at}` : beside === 'step' ? `${what} ${step}` : what);
  };
  for (const { key, references } of analysis.components) {
    // The file of a record names what its lookups lead to.
    if (!key.startsWith('ApexClass:')) continue;
    for (const { to, toNameRaw, attrs, confidence, location } of references) {
      const op = beside === 'dml' && attrs?.['via'] === 'dml' ? `${attrs['op'] as string} ` : undefined;
      if (attrs?.['via'] !== 'text' && op === undefined) continue;
      const [, object = '', field] =
        /^Custom(?:Object|Field):([a-z0-9_]+?)__c(?:\.([a-z0-9_]+?)__c)?$/.exec(to ?? '') ?? [];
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
