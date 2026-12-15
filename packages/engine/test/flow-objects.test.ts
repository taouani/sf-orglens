/**
 * The objects the flows of a snapshot of an org read that it holds no file of, which the org is asked to describe
 * beside those it holds a file of (decision record 0207, `api/flow-objects.ts`).
 */
import { describe, expect, it } from 'vitest';
import { objectsFlowsRead } from '../src/api/flow-objects.ts';
import { xml } from './helpers/written-source.ts';

const bytes = (text: string): Uint8Array => Buffer.from(text, 'utf8');
/** The file of a flow with the lines given. */
const flow = (...lines: string[]): Uint8Array => bytes(xml('Flow', ...lines, '<status>Active</status>'));

describe('the objects the flows of a snapshot read', () => {
  const listed = ['Account', 'AggregateResult', 'ContentDocumentLink', 'Invoice__c', 'Name', 'ProcessInstance', 'Task'];

  it('names each object of a record element, of the start and of a variable that the org lists and no file defines', () => {
    const lantern = flow(
      '<recordLookups>',
      '    <name>Find_Instance</name>',
      '    <filters>',
      '        <field>TargetObjectId</field>',
      '        <operator>EqualTo</operator>',
      '    </filters>',
      '    <object>ProcessInstance</object>',
      '</recordLookups>',
      '<start>',
      '    <object>Invoice__c</object>',
      '</start>',
      '<recordUpdates>',
      '    <name>Snuff</name>',
      '    <object>ACCOUNT</object>',
      '</recordUpdates>',
    );
    const beacon = flow(
      '<variables>',
      '    <name>wickFiles</name>',
      '    <dataType>SObject</dataType>',
      // Written in other capitals, and with white space around it.
      '    <objectType> contentdocumentlink </objectType>',
      '</variables>',
      '<recordCreates>',
      '    <name>Kindle_Task</name>',
      '    <object>Task</object>',
      '</recordCreates>',
      '<recordLookups>',
      '    <name>Relight</name>',
      '    <object>ProcessInstance</object>',
      '</recordLookups>',
    );
    // The objects of which the snapshot holds a file are asked for as before, also where a flow writes their names in
    // other capitals.
    expect(objectsFlowsRead([lantern, beacon], listed, ['account', 'Invoice__c', 'Task'])).toEqual([
      'ContentDocumentLink',
      'ProcessInstance',
    ]);
  });

  it('names no object the org does not list, none that holds no metadata, and no text that is not built like a name', () => {
    const files = [
      flow(
        '<recordLookups>',
        '    <name>Find_Instance</name>',
        '    <object>Glimmer__c</object>',
        '</recordLookups>',
        '<variables>',
        '    <name>tallies</name>',
        '    <objectType>AggregateResult</objectType>',
        '</variables>',
        '<variables>',
        '    <name>Snuffed</name>',
        '    <objectType>Name</objectType>',
        '</variables>',
        '<variables>',
        '    <name>ownerOf</name>',
        '    <objectType>Account.Owner</objectType>',
        '</variables>',
        '<variables>',
        '    <name>blankType</name>',
        '    <objectType></objectType>',
        '</variables>',
        // An element of another name names nothing, also where its text is the name of an object.
        '<recordLookups>',
        '    <name>Aside_Lookup</name>',
        '    <outputReference>ProcessInstance</outputReference>',
        '</recordLookups>',
      ),
      // A file that cannot be read as XML names nothing: its analysis says why.
      bytes('<Flow><object>ProcessInstance</object>'),
    ];
    expect(objectsFlowsRead(files, listed, [])).toEqual([]);
    // Without a list nothing is named.
    expect(objectsFlowsRead([flow('<start>', '    <object>Task</object>', '</start>')], [], [])).toEqual([]);
  });
});
