/** What the tests of the finder from lifecycles share: small projects around the life of a waiver, and what a report says. */
import { expect } from 'vitest';
import { findFromLifecycles } from '../src/lifecycles/lifecycles.ts';
import type { Manifest } from '../src/manifest.ts';
import { readReport, type ListedProcess, type ProcessReport } from '../src/report.ts';
import {
  WAIVER,
  filter,
  flow,
  flowOn,
  given,
  madeProject,
  nameOf,
  objectFiles,
  onStage,
  picklist,
  screenFlow,
  setTo,
  step,
  to,
  xml,
  type Made,
} from './made.ts';

export type Parts = Readonly<Record<string, Made>>;
export type Files = Readonly<Record<string, string>>;

/** The report of the finder on a project with these files, as its reader gives it back. Two runs give the same. */
export async function lifecyclesOf(
  files: Files,
  configuration: Manifest['configuration'] = [],
  options: Parameters<typeof madeProject>[2] = {},
): Promise<ProcessReport> {
  const { facts, close } = await madeProject(files, configuration, options);
  try {
    const report = findFromLifecycles(facts);
    expect(findFromLifecycles(facts)).toEqual(report);
    const read = readReport('made', JSON.stringify(report));
    expect(read).toEqual(report);
    return read;
  } finally {
    close();
  }
}
/** The one lifecycle of a project. */
export async function lifecycleOf(files: Files, configuration: Manifest['configuration'] = []): Promise<ListedProcess> {
  const { processes } = await lifecyclesOf(files, configuration);
  const [only, more] = processes;
  if (only === undefined || more !== undefined) throw new Error(`There are ${String(processes.length)} lifecycles.`);
  return only;
}

/** A flow that a saved record sets off, and that writes these fields of it. */
export const writing = (fields: readonly Parts[], start: Parts = {}, object = 'Waiver__c'): string =>
  flowOn(
    object,
    { connector: to('Write_It'), ...start },
    { recordUpdates: step('Write_It', null, { inputReference: '$Record', inputAssignments: fields }) },
  );
/** A flow that brings a waiver from one stage to another. `start` is what its file says beside that. */
export const moving = (from: string, stage: string, start: Parts = {}): string =>
  writing([setTo('Waiver_Stage__c', stage)], { filterLogic: 'and', filters: onStage(from), ...start });
/** A flow that writes these fields of the waivers at a stage every night. */
export const nightly = (
  fields: Parts,
  asked: Parts = { filterLogic: 'and', filters: onStage('Under_Assessment') },
): string =>
  xml('Flow', {
    label: 'Every night',
    processType: 'AutoLaunchedFlow',
    status: 'Active',
    start: {
      schedule: { frequency: 'Daily', startDate: '2026-01-01', startTime: '02:00:00.000Z' },
      triggerType: 'Scheduled',
      object: 'Waiver__c',
      connector: to('Write_It'),
      ...asked,
    },
    recordUpdates: step('Write_It', null, { inputReference: '$Record', inputAssignments: fields }),
  });
/** What only a new record sets off. */
export const ON_CREATE = { recordTriggerType: 'Create' };

/** A screen flow that creates a waiver with these fields, of a record type that it looks up by its name. */
export const creating = (fields: readonly Parts[], ofType: string | null = null): string =>
  screenFlow('Ask for a waiver', 'Say_More', {
    screens: step('Say_More', ofType === null ? 'Lodge_It' : 'Find_The_Type'),
    ...(ofType === null
      ? {}
      : {
          recordLookups: step('Find_The_Type', 'Lodge_It', {
            object: 'RecordType',
            getFirstRecordOnly: true,
            storeOutputAutomatically: true,
            filterLogic: 'and',
            filters: [filter('DeveloperName', ofType), filter('SobjectType', 'Waiver__c')],
          }),
        }),
    recordCreates: step('Lodge_It', null, {
      object: 'Waiver__c',
      inputAssignments: [
        setTo('Name', 'A name'),
        ...fields,
        ...(ofType === null ? [] : [setTo('RecordTypeId', '@Find_The_Type.Id')]),
      ],
    }),
  });
export const ASKED = { [flow('Ask_For_A_Waiver')]: creating([setTo('Waiver_Stage__c', 'Lodged')]) };
export const ASSESSED = { [flow('Waiver_Gets_Assessed')]: moving('Lodged', 'Under_Assessment') };
export const ANSWERED = { [flow('Waiver_Is_Answered')]: moving('Under_Assessment', 'Upheld') };

export const startsOf = ({ starts }: ListedProcess): string[] => starts.map((one) => `${one.kind} ${nameOf(one)}`);
/** What each step writes into the state field, in the order of the steps. */
export const movesOf = ({ steps }: ListedProcess, field = 'Waiver__c.Waiver_Stage__c'): (string | null)[] =>
  steps.flatMap(({ writes }) => (writes ?? []).flatMap((one) => (one.field === field ? [one.value] : [])));
export const endsOf = ({ outcomes }: ListedProcess): string[] =>
  outcomes.map(({ field, value }) => `${field}=${String(value)}`);
export const nameOfStep = ({ key }: { key: string }): string => key.replace(/^Flow:/, '').replace('#element:', '.');
export const waysOf = ({ branches }: ListedProcess): string[] => branches.map(({ when }) => when.split(':')[0] ?? '');
export const apartOf = ({ leftApart }: ProcessReport): string[] =>
  (leftApart ?? []).map((one) => `${nameOf(one)} ${one.why}`);
export const STAGE = 'CustomField:waiver__c.waiver_stage__c';

/** The waiver with a stage that a new one has by its default. */
export const LODGED: Files = {
  ...WAIVER,
  ...objectFiles(
    'Waiver__c',
    {
      Waiver_Stage__c: {
        ...picklist(['Lodged', 'Under_Assessment', 'Upheld', 'Turned_Down', 'Waived', 'Withdrawn'], true),
        trackHistory: true,
      },
    },
    { enableHistory: true },
  ),
};
/** A screen flow that a user opens on a record, and that writes these fields of it. `asked`: only where these hold. */
export const pressing = (
  fields: Parts | readonly Parts[],
  asked: readonly Parts[] = [],
  object = 'Waiver__c',
): string =>
  screenFlow('Take it on', 'Say_More', {
    variables: given('recordId'),
    screens: step('Say_More', 'Write_It'),
    recordUpdates: step('Write_It', null, {
      object,
      filterLogic: 'and',
      filters: [filter('Id', 'none'), ...asked].map((one, index) =>
        index === 0 ? { ...one, value: { elementReference: 'recordId' } } : one,
      ),
      inputAssignments: fields,
    }),
  });
const meta = (type: string, parts: Parts = {}): string => xml(type, { apiVersion: '65.0', ...parts });
export const cls = (name: string, code: string): Files => ({
  [`classes/${name}.cls`]: `${code}\n`,
  [`classes/${name}.cls-meta.xml`]: meta('ApexClass', { status: 'Active' }),
});
export const trigger = (name: string, code: string): Files => ({
  [`triggers/${name}.trigger`]: `${code}\n`,
  [`triggers/${name}.trigger-meta.xml`]: meta('ApexTrigger', { status: 'Active' }),
});
/** A Lightning component that calls these methods of the class `WaiverMoves`. */
export const board = (...methods: readonly string[]): Files => ({
  'lwc/waiverBoard/waiverBoard.js': `import { LightningElement } from 'lwc';
${methods.map((one) => `import ${one} from '@salesforce/apex/WaiverMoves.${one}';`).join('\n')}
export default class WaiverBoard extends LightningElement {
  go() {
    ${methods.map((one) => `${one}();`).join('\n    ')}
  }
}
`,
  'lwc/waiverBoard/waiverBoard.js-meta.xml': meta('LightningComponentBundle', { isExposed: 'true' }),
});
