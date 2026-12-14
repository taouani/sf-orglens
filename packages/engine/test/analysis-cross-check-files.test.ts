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
  it('keeps of the descriptions the objects of each lookup field that leads to more than one, by the field', () => {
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
    expect([...several.keys()].sort()).toEqual([key('CustomField', 'Task.WhatId'), key('CustomField', 'Task.WhoId')]);
    expect([...(several.get(key('CustomField', 'Task.WhatId')) ?? [])].sort()).toEqual(
      [key('CustomObject', 'Account'), key('CustomObject', 'Invoice__c')].sort(),
    );
    expect([...(several.get(key('CustomField', 'Task.WhoId')) ?? [])].sort()).toEqual(
      [key('CustomObject', 'Contact'), key('CustomObject', 'Lead')].sort(),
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
    // A part of a longer name is no word of it, at either end.
    expect(names(reminder, 'tas')).toBe(false);
    expect(names(reminder, 'ask')).toBe(false);
    expect(names(reminder, 'status')).toBe(true);
    // A name is matched as it is written: a dot is no character of a pattern.
    expect(names(reminder, 't.sk')).toBe(false);
    // A component the snapshot holds no file of names every name, as one whose file cannot be read does.
    expect(names(key('Flow', 'Elsewhere'), 'task')).toBe(true);
    // Two components whose names differ only in case have one key: the files of both are read.
    const other = source.file(
      'flows/LEDGER_REMINDER.flow-meta.xml',
      xml('Flow', '<recordCreates>', '    <object>Invoice__c</object>', '</recordCreates>', '<status>Active</status>'),
    );
    source.listed.push({ type: 'Flow', fullName: 'LEDGER_REMINDER', files: [other] });
    const both = filesForTheCrossCheck(source.tree, source.listed);
    expect(both.names(reminder, 'task')).toBe(true);
    expect(both.names(reminder, 'invoice__c')).toBe(true);
    // A file that cannot be read as text names every name, so that no reason counts a pair through it.
    source.listed.pop();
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
