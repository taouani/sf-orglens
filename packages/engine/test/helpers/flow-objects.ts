/**
 * A flow and a description of an object written for the purpose, for the tests of the objects a flow reads that a
 * snapshot of an org holds no file of (decision record 0207).
 */

/**
 * The file of a flow that reads a record of each object given, by the id it is handed: of `ProcessInstance` by the
 * record it is of (`TargetObjectId`), of any other by its `Id`.
 */
export function flowThatReads(objects: readonly string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Flow xmlns="http://soap.sforce.com/2006/04/metadata">',
    '    <apiVersion>62.0</apiVersion>',
    '    <label>Lantern Approval</label>',
    '    <processType>AutoLaunchedFlow</processType>',
    ...objects.flatMap((object, index) => [
      '    <recordLookups>',
      `        <name>Find_${String(index + 1)}</name>`,
      `        <label>Find ${String(index + 1)}</label>`,
      '        <locationX>176</locationX>',
      `        <locationY>${String(134 + index * 120)}</locationY>`,
      '        <assignNullValuesIfNoRecordsFound>false</assignNullValuesIfNoRecordsFound>',
      ...(index + 1 < objects.length
        ? [
            '        <connector>',
            `            <targetReference>Find_${String(index + 2)}</targetReference>`,
            '        </connector>',
          ]
        : []),
      '        <filterLogic>and</filterLogic>',
      '        <filters>',
      `            <field>${object === 'ProcessInstance' ? 'TargetObjectId' : 'Id'}</field>`,
      '            <operator>EqualTo</operator>',
      '            <value>',
      '                <elementReference>recordId</elementReference>',
      '            </value>',
      '        </filters>',
      '        <getFirstRecordOnly>true</getFirstRecordOnly>',
      `        <object>${object}</object>`,
      '        <storeOutputAutomatically>true</storeOutputAutomatically>',
      '    </recordLookups>',
    ]),
    '    <start>',
    '        <locationX>50</locationX>',
    '        <locationY>0</locationY>',
    '        <connector>',
    '            <targetReference>Find_1</targetReference>',
    '        </connector>',
    '    </start>',
    '    <status>Active</status>',
    '    <variables>',
    '        <name>recordId</name>',
    '        <dataType>String</dataType>',
    '        <isCollection>false</isCollection>',
    '        <isInput>true</isInput>',
    '        <isOutput>false</isOutput>',
    '    </variables>',
    '</Flow>',
    '',
  ].join('\n');
}

/**
 * The description of the instance of an approval, in the form of the REST API: the record it is of can be of either
 * object of the fixture project named here. A real one holds many more fields and objects.
 */
export const PROCESS_INSTANCE: Readonly<Record<string, unknown>> = {
  name: 'ProcessInstance',
  label: 'Process Instance (a label, which the engine drops)',
  custom: false,
  fields: [
    { name: 'Id', type: 'id', referenceTo: [], relationshipName: null, label: 'Id (a label)' },
    {
      name: 'TargetObjectId',
      type: 'reference',
      referenceTo: ['Invoice__c', 'Tax_Code__c'],
      relationshipName: 'TargetObject',
      label: 'TargetObjectId (a label)',
    },
  ],
  childRelationships: [],
};
