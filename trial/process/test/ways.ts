/** Parts of projects in which a record can go several ways: approval processes, choices of a user, rows of metadata. */
import type { ListedProcess } from '../src/report.ts';
import {
  fieldUpdate,
  flow,
  flowOn,
  objectFiles,
  picklist,
  screenFlow,
  setTo,
  step,
  to,
  xml,
  type Made,
} from './made.ts';

type Parts = Readonly<Record<string, Made>>;

/** What a variant says of itself: what selects it, and who works on it. */
export const waysOf = ({ variants }: ListedProcess): [Readonly<Record<string, string>>, readonly string[]][] =>
  variants.map(({ selects, path }) => [selects, path]);

export const FIELDS = objectFiles('Waiver__c', {
  Waiver_Amount__c: { type: 'Number', precision: 8, scale: 0 },
  Waiver_Region__c: picklist(['North', 'South', 'West']),
});
const submits = (next: string | null = null): Parts =>
  step('Hand_It_In', next, { actionName: 'submit', actionType: 'submit', inputParameters: [] });
/** A screen flow that creates a waiver and submits it. */
export const LODGE = {
  [flow('Lodge_The_Waiver')]: screenFlow('Lodge the waiver', 'Say_More', {
    screens: step('Say_More', 'Create_It'),
    recordCreates: step('Create_It', null, {
      object: 'Waiver__c',
      inputAssignments: [setTo('Waiver_Stage__c', 'Lodged')],
    }),
  }),
  [flow('Waiver_Has_Arrived')]: flowOn(
    'Waiver__c',
    { recordTriggerType: 'Create', connector: to('Hand_It_In') },
    { actionCalls: submits() },
  ),
};

/** A step of an approval process that a queue answers, for records that meet a criterion. */
export const answers = (
  queue: string,
  criterion: readonly [field: string, operation: string, value: string] | null,
  otherwise = 'GotoNextStep',
): Parts => ({
  assignedApprover: { approver: { name: queue, type: 'queue' }, whenMultipleApprovers: 'FirstResponse' },
  ...(criterion === null
    ? {}
    : {
        entryCriteria: {
          criteriaItems: { field: `Waiver__c.${criterion[0]}`, operation: criterion[1], value: criterion[2] },
        },
        ifCriteriaNotMet: otherwise,
      }),
  label: `${queue.replaceAll('_', ' ')} answers`,
  name: `${queue}_Answers`,
});
export const process = (
  order: number,
  steps: readonly Parts[],
  entry: readonly [field: string, operation: string, value: string] | null = null,
): string =>
  xml('ApprovalProcess', {
    active: true,
    approvalStep: steps,
    ...(entry === null
      ? {}
      : { entryCriteria: { criteriaItems: { field: `Waiver__c.${entry[0]}`, operation: entry[1], value: entry[2] } } }),
    finalApprovalActions: { action: { name: 'Uphold_It', type: 'FieldUpdate' } },
    label: `Waiver desk ${String(order)}`,
    processOrder: order,
  });
export const UPDATES = {
  'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
    fieldUpdates: [fieldUpdate('Uphold_It', 'Waiver_Stage__c', 'Upheld')],
  }),
};
export const approvals = (name: string): string => `approvalProcesses/Waiver__c.${name}.approvalProcess-meta.xml`;

export const asked = (name: string, choices: readonly string[]): Parts => ({
  name,
  choiceReferences: choices.map((one) => `${one}_Choice`),
  dataType: 'String',
  fieldText: 'Which one?',
  fieldType: 'RadioButtons',
  isRequired: true,
});
export const choicesOf = (names: readonly string[]): Parts[] =>
  names.map((one) => ({ name: `${one}_Choice`, choiceText: one, dataType: 'String', value: { stringValue: one } }));
export const creates = (name: string, fields: readonly Parts[], object = 'Waiver__c'): Parts =>
  step(name, null, { object, inputAssignments: [setTo('Name', 'A name'), ...fields] });

/** A record of a custom metadata type. */
export const metadata = (
  type: string,
  name: string,
  values: Readonly<Record<string, string>>,
): Record<string, string> => ({
  [`customMetadata/${type}.${name}.md-meta.xml`]: `<?xml version="1.0" encoding="UTF-8"?>
<CustomMetadata xmlns="http://soap.sforce.com/2006/04/metadata" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
    <label>${name.replaceAll('_', ' ')}</label>
    <protected>false</protected>
${Object.entries(values)
  .map(([field, value]) => `    <values><field>${field}</field><value xsi:type="xsd:string">${value}</value></values>`)
  .join('\n')}
</CustomMetadata>
`,
});
