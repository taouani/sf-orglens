/**
 * Which fields of a made-up object the methods of a made-up class read by a name in a text: what the tests of the texts
 * of Apex ask (decision records 0231 and 0232).
 */
import { expect } from 'vitest';
import { type SourceAnalysis, analyseSource } from '../../src/extraction/analyse.ts';
import type { ApexReader } from '../../src/extraction/apex-syntax.ts';
import { ApexSource } from './written-source.ts';

/** What a method reads besides, where a text it reads a field by is not known. */
export const NOT_KNOWN = '(a field that is not known)';

/** The analysis of the class `Sorter` with these members, and of `more` classes, which may give warnings only. */
export const analysisOf = (
  reader: ApexReader,
  members: readonly string[],
  more: Readonly<Record<string, readonly string[]>> = {},
): SourceAnalysis => {
  const source = new ApexSource();
  source.object('Swatch__c', '<label>Swatch</label>');
  for (const field of ['Red__c', 'Blue__c', 'Green__c', 'Grey__c'])
    source.field('Swatch__c', field, '<type>Text</type>');
  source.object('Tint_Rule__mdt', '<label>Tint Rule</label>');
  for (const field of ['Of__c', 'Aim__c', 'Hue__c']) source.field('Tint_Rule__mdt', field, '<type>Text</type>');
  source.metadataRecord('Tint_Rule', 'Warm', { Of__c: 'Swatch__c', Aim__c: 'Red__c', Hue__c: 'warm' });
  source.metadataRecord('Tint_Rule', 'Cold', { Of__c: 'Swatch__c', Aim__c: 'Blue__c', Hue__c: 'cold' });
  source.metadataRecord('Tint_Rule', 'Mild', { Of__c: 'Account', Aim__c: 'Green__c', Hue__c: 'warm' });
  source.apexClass('Sorter', ['public class Sorter {', ...members, '}', ''].join('\n'));
  for (const [name, lines] of Object.entries(more)) source.apexClass(name, [...lines, ''].join('\n'));
  const analysis = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] });
  expect(analysis.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  return analysis;
};

/**
 * The fields of `Swatch__c` that each method of a class reads by a name in a text, by the name of the method, those of
 * a class besides `Sorter` with the name of the class in front. A method that reads none is left out.
 */
export const fieldsReadBy = (
  reader: ApexReader,
  members: readonly string[],
  more: Readonly<Record<string, readonly string[]>> = {},
): Record<string, string[]> => {
  const analysis = analysisOf(reader, members, more);
  const read: Record<string, string[]> = {};
  for (const component of analysis.components) {
    const [, holder, method] = /^ApexClass:([a-z]+)#method:([a-z0-9]+)\(/.exec(component.key) ?? [];
    if (holder === undefined || method === undefined) continue;
    const fields = component.references.flatMap((reference) => {
      if (reference.attrs?.['via'] !== 'text') return [];
      // A text that is not known is a `possible` reference to the object.
      if (reference.to === 'CustomObject:swatch__c' && reference.confidence === 'possible') return [NOT_KNOWN];
      const field = /^CustomField:swatch__c\.(.+)__c$/.exec(reference.to ?? '')?.[1];
      return field === undefined ? [] : [field];
    });
    if (fields.length > 0) read[holder === 'sorter' ? method : `${holder}.${method}`] = [...new Set(fields)].sort();
  }
  return read;
};
