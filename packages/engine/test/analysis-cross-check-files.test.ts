/**
 * What the analysis of a snapshot hands the cross-check for the two reasons of decision record 0193: the lookups of the
 * descriptions of an org that lead to more than one object, whether the files of a component name an object, without
 * the lists of objects Process Builder writes into a flow (decision record 0206), and which object a Lightning page is
 * the record page of (`api/analysis.ts`). And what it hands the readers of the ids the org listed its classes with
 * (decision record 0202).
 */
import { describe, expect, it } from 'vitest';
import { classIdsOf, filesForTheCrossCheck, severalOf } from '../src/api/analysis.ts';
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

  it('finds no word in a list of objects of Process Builder for a field a process sets (decision record 0206)', () => {
    const source = new Source();
    /** What Process Builder writes beside a field a process sets, under the name given and with the value given. */
    const list = (name: string, value = 'Account;Invoice__c;Opportunity'): string[] => [
      '<processMetadataValues>',
      `    <name>${name}</name>`,
      '    <value>',
      `        <stringValue>${value}</stringValue>`,
      '    </value>',
      '</processMetadataValues>',
    ];
    /** A flow that creates a task and sets its field `WhatId`, beside which the lines given stand. */
    const flow = (name: string, path: string, ...lines: string[]): string => {
      const file = source.file(
        path,
        xml(
          'Flow',
          '<recordCreates>',
          '    <inputAssignments>',
          ...lines.map((line) => `        ${line}`),
          '        <field>WhatId</field>',
          '    </inputAssignments>',
          '    <object>Task</object>',
          '</recordCreates>',
          '<status>Active</status>',
        ),
      );
      source.listed.push({ type: 'Flow', fullName: name, files: [file] });
      return key('Flow', name);
    };
    const reminder = flow(
      'Ledger_Reminder',
      'flows/Ledger_Reminder.flow-meta.xml',
      ...list('leftHandSideReferenceTo'),
      ...list('leftHandSideReferenceTo'),
    );
    // In the form of the Metadata API, as a snapshot of an org holds a flow.
    const bobbin = flow('Bobbin', 'flows/Bobbin.flow', ...list('leftHandSideReferenceTo'));
    // The flow also names the object elsewhere, keeps such a list under another name, names one object only, or
    // writes the element in another form.
    const errand = flow(
      'Errand',
      'flows/Errand.flow-meta.xml',
      ...list('leftHandSideReferenceTo'),
      '<value><stringValue>Invoice__c</stringValue></value>',
    );
    const stray = flow('Stray', 'flows/Stray.flow-meta.xml', ...list('rightHandSideReferenceTo'));
    const thimble = flow('Thimble', 'flows/Thimble.flow-meta.xml', ...list('leftHandSideReferenceTo', 'Invoice__c'));
    const askew = flow(
      'Askew',
      'flows/Askew.flow-meta.xml',
      '<processMetadataValues>',
      '    <value>',
      '        <stringValue>Account;Invoice__c;Opportunity</stringValue>',
      '    </value>',
      '    <name>leftHandSideReferenceTo</name>',
      '</processMetadataValues>',
    );
    // The same text in the file of another type is read as any other, also where the path ends as that of a flow.
    const spool = source.file('classes/Spool.cls', `/*\n${list('leftHandSideReferenceTo').join('\n')}\n*/\n`);
    source.listed.push({ type: 'ApexClass', fullName: 'Spool', files: [spool] });
    const slant = source.file('documents/Tinderbox/Slant.flow', list('leftHandSideReferenceTo').join('\n'));
    source.listed.push({ type: 'Document', fullName: 'Tinderbox/Slant.flow', files: [slant] });
    const { names } = filesForTheCrossCheck(source.tree, source.listed);
    for (const without of [reminder, bobbin]) {
      expect(names(without, 'invoice__c')).toBe(false);
      expect(names(without, 'account')).toBe(false);
      // The rest of the file is read as before.
      expect(names(without, 'task')).toBe(true);
      expect(names(without, 'whatid')).toBe(true);
    }
    expect(names(errand, 'invoice__c')).toBe(true);
    expect(names(errand, 'account')).toBe(false);
    expect(names(stray, 'invoice__c')).toBe(true);
    expect(names(thimble, 'invoice__c')).toBe(true);
    expect(names(askew, 'invoice__c')).toBe(true);
    expect(names(key('ApexClass', 'Spool'), 'invoice__c')).toBe(true);
    const document = key('Document', 'Tinderbox/Slant.flow');
    expect(names(document, 'invoice__c')).toBe(true);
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

describe('the ids of the classes an org lists (decision record 0202)', () => {
  it('names each class by the first 15 characters of its id, with the name the snapshot holds it under', () => {
    expect([
      ...classIdsOf([
        { type: 'ApexClass', fullName: 'Taper', id: '01pxx0000000999AAA' },
        // A class of a package that came back without its prefix is held under that name.
        { type: 'ApexClass', fullName: 'Lamp', listedAs: 'kiln__Lamp', id: '01pxx0000000998AAA' },
        // Another type, a class listed without an id, and an id too short to be one.
        { type: 'ApexPage', fullName: 'Lantern', id: '066xx0000000999AAA' },
        { type: 'ApexClass', fullName: 'Wick', id: null },
        { type: 'ApexClass', fullName: 'Glow', id: '01pxx' },
      ]),
    ]).toEqual([
      ['01pxx0000000999', 'Taper'],
      ['01pxx0000000998', 'Lamp'],
    ]);
    // Two classes of one such id, which no org lists, name neither.
    expect(
      classIdsOf([
        { type: 'ApexClass', fullName: 'Taper', id: '01pxx0000000999AAA' },
        { type: 'ApexClass', fullName: 'Lamp', id: '01pxx0000000999AAB' },
      ]).size,
    ).toBe(0);
  });
});
