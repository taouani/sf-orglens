/**
 * What the analysis of a snapshot hands the cross-check for the two reasons of decision record 0193: the lookups of the
 * descriptions of an org that lead to more than one object, whether the files of a component name an object, and
 * which object a Lightning page is the record page of (`api/analysis.ts`).
 */
import { describe, expect, it } from 'vitest';
import { filesForTheCrossCheck, severalOf } from '../src/api/analysis.ts';
import type { DescribedField, ObjectDescription } from '../src/sources/describe.ts';
import { key, Source, xml } from './helpers/written-source.ts';

const field = (name: string, referenceTo: readonly string[]): DescribedField => ({
  name,
  type: referenceTo.length === 0 ? 'string' : 'reference',
  referenceTo,
  relationshipName: referenceTo.length === 0 ? null : name.replace(/Id$/, ''),
});
const described = (name: string, fields: readonly DescribedField[]): ObjectDescription => ({
  name,
  fields,
  childRelationships: [],
});

describe('what the cross-check reads beside the analysis', () => {
  it('keeps of the descriptions the objects of each lookup that leads to more than one', () => {
    const several = severalOf([
      described('Task', [
        field('WhatId', ['Account', 'Invoice__c']),
        field('WhoId', ['Contact', 'Lead']),
        // A lookup of one object leads to it alone, as its file or description says.
        field('AccountId', ['Account']),
        field('Subject', []),
      ]),
      described('Invoice__c', [field('Account__c', ['Account'])]),
    ]);
    expect([...several.keys()]).toEqual([key('CustomObject', 'Task')]);
    expect([...(several.get(key('CustomObject', 'Task')) ?? [])].sort()).toEqual(
      [
        key('CustomObject', 'Account'),
        key('CustomObject', 'Contact'),
        key('CustomObject', 'Invoice__c'),
        key('CustomObject', 'Lead'),
      ].sort(),
    );
  });

  it('says whether a file of a component names a name as a word, without regard to case', () => {
    const source = new Source();
    const flow = source.file(
      'flows/Ledger_Reminder.flow-meta.xml',
      xml('Flow', '<recordCreates>', '    <object>Task</object>', '</recordCreates>', '<status>Active</status>'),
    );
    source.listed.push({ type: 'Flow', fullName: 'Ledger_Reminder', files: [flow] });
    const { names } = filesForTheCrossCheck(source.tree, source.listed);
    const reminder = key('Flow', 'Ledger_Reminder');
    expect(names(reminder, 'task')).toBe(true);
    expect(names(reminder, 'invoice__c')).toBe(false);
    // A part of a longer name is no word of it.
    expect(names(reminder, 'tas')).toBe(false);
    expect(names(reminder, 'status')).toBe(true);
    // A component the snapshot holds no file of names nothing.
    expect(names(key('Flow', 'Elsewhere'), 'task')).toBe(false);
    // A file that cannot be read as text names every name, so that no reason counts a pair through it.
    source.file('flows/Ledger_Reminder.flow-meta.xml', new Uint8Array([0xff, 0xfe, 0x00]));
    expect(filesForTheCrossCheck(source.tree, source.listed).names(reminder, 'invoice__c')).toBe(true);
  });

  it('reads the object a Lightning page is the record page of from its file', () => {
    const source = new Source();
    const page = (name: string, ...lines: string[]): void => {
      const path = source.file(`flexipages/${name}.flexipage-meta.xml`, xml('FlexiPage', ...lines));
      source.listed.push({ type: 'FlexiPage', fullName: name, files: [path] });
    };
    page(
      'Almanac_Record_Page',
      '<masterLabel>Almanac</masterLabel>',
      '<sobjectType>Almanac__kav</sobjectType>',
      '<type>RecordPage</type>',
    );
    page('Almanac_Article', '<sobjectType>Almanac__kav</sobjectType>', '<type>AppPage</type>');
    page('Ledger_Reminder', '<type>RecordPage</type>');
    const { recordPageOf } = filesForTheCrossCheck(source.tree, source.listed);
    expect(recordPageOf(key('FlexiPage', 'Almanac_Record_Page'))).toBe(key('CustomObject', 'Almanac__kav'));
    // A page of another type, and a record page that names no object.
    expect(recordPageOf(key('FlexiPage', 'Almanac_Article'))).toBeNull();
    expect(recordPageOf(key('FlexiPage', 'Ledger_Reminder'))).toBeNull();
    expect(recordPageOf(key('FlexiPage', 'Elsewhere'))).toBeNull();
    // A file that is not XML is the record page of nothing.
    source.file('flexipages/Almanac_Record_Page.flexipage-meta.xml', 'not <xml');
    expect(
      filesForTheCrossCheck(source.tree, source.listed).recordPageOf(key('FlexiPage', 'Almanac_Record_Page')),
    ).toBeNull();
  });
});
