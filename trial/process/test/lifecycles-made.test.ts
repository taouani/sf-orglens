/**
 * The finder from lifecycles on projects made for a test: each rule of the section "The finder from lifecycles" of the
 * README on the least project that shows it.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Manifest } from '../src/manifest.ts';
import { readReport, type ListedProcess, type ProcessReport } from '../src/report.ts';
import { findFromLifecycles } from '../src/lifecycles/lifecycles.ts';
import { remove, temporaryFolder } from './helpers.ts';
import {
  PATH,
  WAIVER,
  decide,
  filter,
  flow,
  flowOn,
  keysOf,
  madeProject,
  nameOf,
  objectFiles,
  onStage,
  picklist,
  screenFlow,
  setTo,
  step,
  to,
  valueOf,
  xml,
  type Made,
} from './made.ts';

type Parts = Readonly<Record<string, Made>>;
type Files = Readonly<Record<string, string>>;

/** The report of the finder on a project with these files, as its reader gives it back. Two runs give the same. */
async function lifecyclesOf(files: Files, configuration: Manifest['configuration'] = []): Promise<ProcessReport> {
  const { facts, close } = await madeProject(files, configuration);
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
async function lifecycleOf(files: Files, configuration: Manifest['configuration'] = []): Promise<ListedProcess> {
  const { processes } = await lifecyclesOf(files, configuration);
  const [only, more] = processes;
  if (only === undefined || more !== undefined) throw new Error(`There are ${String(processes.length)} lifecycles.`);
  return only;
}

/** A flow that a saved record sets off, and that writes these fields of it. */
const writing = (fields: readonly Parts[], start: Parts = {}, object = 'Waiver__c'): string =>
  flowOn(
    object,
    { connector: to('Write_It'), ...start },
    { recordUpdates: step('Write_It', null, { inputReference: '$Record', inputAssignments: fields }) },
  );
/** A flow that brings a waiver from one stage to another. `start` is what its file says beside that. */
const moving = (from: string, stage: string, start: Parts = {}): string =>
  writing([setTo('Waiver_Stage__c', stage)], { filterLogic: 'and', filters: onStage(from), ...start });
/** A flow that writes these fields of the waivers at a stage every night. */
const nightly = (fields: Parts, asked: Parts = { filterLogic: 'and', filters: onStage('Under_Assessment') }): string =>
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
const ON_CREATE = { recordTriggerType: 'Create' };

/** A screen flow that creates a waiver with these fields, of a record type that it looks up by its name. */
const creating = (fields: readonly Parts[], ofType: string | null = null): string =>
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
const ASKED = { [flow('Ask_For_A_Waiver')]: creating([setTo('Waiver_Stage__c', 'Lodged')]) };
const ASSESSED = { [flow('Waiver_Gets_Assessed')]: moving('Lodged', 'Under_Assessment') };
const ANSWERED = { [flow('Waiver_Is_Answered')]: moving('Under_Assessment', 'Upheld') };

const startsOf = ({ starts }: ListedProcess): string[] => starts.map((one) => `${one.kind} ${nameOf(one)}`);
/** What each step writes into the state field, in the order of the steps. */
const movesOf = ({ steps }: ListedProcess, field = 'Waiver__c.Waiver_Stage__c'): (string | null)[] =>
  steps.flatMap(({ writes }) => (writes ?? []).flatMap((one) => (one.field === field ? [one.value] : [])));
const endsOf = ({ outcomes }: ListedProcess): string[] =>
  outcomes.map(({ field, value }) => `${field}=${String(value)}`);
const nameOfStep = ({ key }: { key: string }): string => key.replace(/^Flow:/, '').replace('#element:', '.');
const waysOf = ({ branches }: ListedProcess): string[] => branches.map(({ when }) => when.split(':')[0] ?? '');
const apartOf = ({ leftApart }: ProcessReport): string[] => (leftApart ?? []).map((one) => `${nameOf(one)} ${one.why}`);
const STAGE = 'CustomField:waiver__c.waiver_stage__c';

describe('one lifecycle', () => {
  it('starts at what creates the record, goes through the moves in order, and ends where no move goes on', async () => {
    const one = await lifecycleOf({ ...WAIVER, ...ANSWERED, ...ASSESSED, ...ASKED });
    expect([one.key, one.name, one.mainRecord]).toEqual([STAGE, 'Waiver__c: Waiver_Stage__c', 'Waiver__c']);
    expect(startsOf(one)).toEqual(['screen-flow ask_for_a_waiver']);
    expect(movesOf(one)).toEqual(['Lodged', 'Under_Assessment', 'Upheld']);
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Upheld']);
    expect(one.branches).toEqual([]);
    expect(one.tier).toBe('confirmed');
  });

  it('counts the moves that lead to a state, also from one that a user brings the record to', async () => {
    const one = await lifecycleOf({
      ...WAIVER,
      ...ASKED,
      ...ANSWERED,
      [flow('Waiver_Goes_Back')]: moving('Lodged', 'Withdrawn'),
    });
    // Withdrawn is one move away. Upheld is two: a user assesses the waiver before.
    expect(movesOf(one)).toEqual(['Lodged', 'Withdrawn', 'Upheld']);
  });

  it('knows a state by its label, and the one that a move leaves by what the flow looks the records up by', async () => {
    const closing = screenFlow('Close the waivers', 'Say_More', {
      screens: step('Say_More', 'Close_Them'),
      recordUpdates: step('Close_Them', null, {
        object: 'Waiver__c',
        filterLogic: 'and',
        filters: onStage('Under_Assessment'),
        inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
      }),
    });
    const one = await lifecycleOf({
      ...WAIVER,
      ...ASKED,
      [flow('Waiver_Gets_Assessed')]: moving('Lodged', 'Under Assessment'),
      [flow('Waiver_Is_Answered')]: closing,
    });
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Upheld']);
    // What nothing in the life leads to is not counted as a part of it.
    const report = await lifecyclesOf({
      ...WAIVER,
      ...ASKED,
      ...ASSESSED,
      [flow('Waiver_Gets_An_Answer')]: writing([setTo('Step_Answer__c', 'None')], ON_CREATE),
    });
    expect(report.coverage?.activeFlows).toEqual({ listed: 2, of: 3 });
  });

  it('has a branch for each way out of a state that has several', async () => {
    const one = await lifecycleOf({
      ...WAIVER,
      ...ASKED,
      ...ASSESSED,
      [flow('Waiver_Is_Answered')]: flowOn(
        'Waiver__c',
        { filterLogic: 'and', filters: onStage('Under_Assessment'), connector: to('Which_Answer') },
        {
          decisions: decide('Which_Answer', [['$Record.Step_Answer__c', 'For', 'Uphold_It']], 'Turn_It_Down'),
          recordUpdates: [
            step('Uphold_It', null, {
              inputReference: '$Record',
              inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
            }),
            step('Turn_It_Down', null, {
              inputReference: '$Record',
              inputAssignments: setTo('Waiver_Stage__c', 'Turned_Down'),
            }),
          ],
        },
      ),
    });
    expect(waysOf(one)).toEqual(['Under_Assessment to Upheld', 'Under_Assessment to Turned_Down']);
    expect(one.branches[0]?.when).toContain('$Record.Step_Answer__c EqualTo For');
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Upheld', 'Waiver_Stage__c=Turned_Down']);
  });
});

describe('where a lifecycle starts', () => {
  /** The stage with a default. */
  const lodged = {
    ...WAIVER,
    ...objectFiles(
      'Waiver__c',
      {
        Waiver_Stage__c: {
          ...picklist(['Lodged', 'Under_Assessment', 'Upheld', 'Turned_Down'], true),
          trackHistory: true,
        },
      },
      { enableHistory: true },
    ),
  };

  it('is what the save of a new record sets off, where a user creates it and nothing gives it a state before', async () => {
    const one = await lifecycleOf({
      ...WAIVER,
      ...ASSESSED,
      [flow('Waiver_Gets_A_Stage')]: writing([setTo('Waiver_Stage__c', 'Lodged')], ON_CREATE),
      // A job that moves it on from there is a step, and no start.
      [flow('Waiver_Nightly_Look')]: nightly(setTo('Waiver_Stage__c', 'Withdrawn'), {
        filterLogic: 'and',
        filters: onStage('Lodged'),
      }),
    });
    expect(startsOf(one)).toEqual(['record-change waiver_gets_a_stage']);
    expect(movesOf(one)).toEqual(['Lodged', 'Under_Assessment', 'Withdrawn']);
  });

  it('is what fills an empty state, which a new record has and every save can find', async () => {
    const empty = { field: 'Waiver_Stage__c', operator: 'IsNull', value: { booleanValue: true } };
    const fills = {
      [flow('Waiver_Gets_A_Stage')]: writing([setTo('Waiver_Stage__c', 'Lodged')], {
        filterLogic: 'and',
        filters: empty,
      }),
    };
    const one = await lifecycleOf({ ...WAIVER, ...fills, ...ANSWERED });
    expect([startsOf(one), movesOf(one)]).toEqual([['record-change waiver_gets_a_stage'], ['Lodged', 'Upheld']]);
    // It brings no record on that has a state.
    const looks = writing([setTo('Step_Answer__c', 'None')], { filterLogic: 'and', filters: onStage('Upheld') });
    expect(apartOf(await lifecyclesOf({ ...WAIVER, ...fills, [flow('Waiver_Is_Looked_At')]: looks }))).toEqual([
      'waiver__c.waiver_stage__c kind',
    ]);
  });

  it('is the first move, where the state has a default', async () => {
    const one = await lifecycleOf({
      ...lodged,
      ...ASSESSED,
      [flow('Waiver_Nightly_Look')]: nightly(setTo('Waiver_Stage__c', 'Upheld')),
    });
    // The job goes on where the first move ends.
    expect(startsOf(one)).toEqual(['record-change waiver_gets_assessed']);
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Upheld']);
  });

  it('is the user who saves the record, and not a job that saves it as well', async () => {
    const one = await lifecycleOf({
      ...lodged,
      [flow('Waiver_Nightly_Look')]: nightly(setTo('Step_Answer__c', 'For'), {}),
      [flow('Waiver_Is_Answered')]: writing([setTo('Waiver_Stage__c', 'Upheld')], {
        filterLogic: 'and',
        filters: filter('Step_Answer__c', 'For'),
        requireRecordChangedToMeetCriteria: true,
      }),
      [flow('Waiver_Goes_Back')]: moving('Upheld', 'Withdrawn'),
    });
    // Every save asks the flow again, also that of the job, whose flow is a part of the lifecycle and no start of it.
    expect(startsOf(one)).toEqual(['record-change waiver_is_answered']);
  });

  it('is a job that creates the record, also where it sets no state', async () => {
    const creates = xml('Flow', {
      label: 'Every night',
      processType: 'AutoLaunchedFlow',
      status: 'Active',
      start: {
        schedule: { frequency: 'Daily', startDate: '2026-01-01', startTime: '02:00:00.000Z' },
        triggerType: 'Scheduled',
        connector: to('Lodge_It'),
      },
      recordCreates: step('Lodge_It', null, { object: 'Waiver__c', inputAssignments: setTo('Name', 'A name') }),
    });
    const one = await lifecycleOf({ ...lodged, ...ASSESSED, [flow('Waiver_Nightly_Look')]: creates });
    expect(startsOf(one)).toEqual(['schedule waiver_nightly_look']);
    expect(one.steps.map(({ kind }) => kind)).toEqual(['create', 'update']);
  });

  it('is no record that creates the next one of its kind', async () => {
    const follows = flowOn(
      'Waiver__c',
      { filterLogic: 'and', filters: onStage('Upheld'), connector: to('Lodge_Next') },
      {
        recordCreates: step('Lodge_Next', null, {
          object: 'Waiver__c',
          inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
        }),
      },
    );
    // A user assesses the waiver, so nothing leads from its creation to the flow that answers it.
    const files = { ...WAIVER, ...ANSWERED, [flow('Waiver_Follow_On')]: follows };
    expect(startsOf(await lifecycleOf({ ...files, ...ASKED }))).toEqual(['screen-flow ask_for_a_waiver']);
    // Where nothing else creates one, it is the only start that is known.
    expect(startsOf(await lifecycleOf(files))).toEqual(['record-change waiver_is_answered']);
  });

  it('is no state that a new record cannot have yet', async () => {
    // The answer is written on a new record too, for all that the flow says, but no new waiver is upheld.
    const answer = { ...picklist(['For', 'Against', 'Open']), trackHistory: true };
    const files = {
      ...WAIVER,
      ...objectFiles('Waiver__c', { Waiver_Answer__c: answer }, { enableHistory: true }),
      [flow('Waiver_Gets_An_Answer')]: writing([setTo('Waiver_Answer__c', 'For')], {
        filterLogic: 'and',
        filters: onStage('Upheld'),
      }),
      [flow('Waiver_Goes_Back')]: writing([setTo('Waiver_Answer__c', 'Against')], {
        filterLogic: 'and',
        filters: onStage('Turned_Down'),
      }),
    };
    const of = async (stage: Parts, more: Files = {}): Promise<string[]> =>
      apartOf(
        await lifecyclesOf({
          ...files,
          ...more,
          ...objectFiles('Waiver__c', { Waiver_Answer__c: answer, Waiver_Stage__c: stage }, { enableHistory: true }),
        }),
      );
    const stages = ['Lodged', 'Upheld', 'Turned_Down'];
    expect(await of(picklist(stages))).toEqual(['waiver__c.waiver_answer__c kind']);
    expect(await of(picklist(stages, true))).toEqual([]);
    // What creates one can give it any stage, so it can be upheld from the start.
    const any = { [flow('Ask_For_A_Waiver')]: creating([setTo('Waiver_Stage__c', '@Say_More.Stage')]) };
    expect(await of(picklist(stages, true), any)).toContain('waiver__c.waiver_answer__c kind');
  });
});

/** A record type of the waiver, with the stages it allows where some are given. */
const type = (name: string, stages: readonly string[] | null = null): Files => ({
  [`objects/Waiver__c/recordTypes/${name}.recordType-meta.xml`]: xml('RecordType', {
    fullName: name,
    active: true,
    label: `Of ${name.toLowerCase()}`,
    ...(stages === null
      ? {}
      : {
          picklistValues: {
            picklist: 'Waiver_Stage__c',
            values: stages.map((fullName) => ({ fullName, default: false })),
          },
        }),
  }),
});
/** The same as `moving` for the records of one record type. */
const movingOf = (name: string, from: string, stage: string): string =>
  moving(from, stage, { filters: [onStage(from), filter('RecordType.DeveloperName', name)] });

describe('record types', () => {
  const files = { ...WAIVER, ...ASKED, ...ASSESSED };
  const TYPES = { ...type('Goodwill'), ...type('Hardship'), ...type('Courtesy') };
  const named = ({ processes }: ProcessReport): unknown[] =>
    processes.map((one) => [
      one.key.slice(STAGE.length),
      one.name.slice('Waiver__c: Waiver_Stage__c'.length),
      endsOf(one),
    ]);

  it('share one lifecycle where nothing tells them apart', async () => {
    expect(named(await lifecyclesOf({ ...files, ...TYPES, ...ANSWERED }))).toEqual([
      ['', '', ['Waiver_Stage__c=Upheld']],
    ]);
  });

  it('have one each where automation is made for them, and the others share the one without a record type', async () => {
    const report = await lifecyclesOf({
      ...files,
      ...TYPES,
      [flow('Waiver_Is_Answered')]: movingOf('Goodwill', 'Under_Assessment', 'Upheld'),
      [flow('Hardship_Is_Looked_At')]: movingOf('Hardship', 'Under_Assessment', 'Waived'),
    });
    expect(named(report)).toEqual([
      ['', '', ['Waiver_Stage__c=Under_Assessment']],
      ['>RecordType:waiver__c.goodwill', ' (Of goodwill)', ['Waiver_Stage__c=Upheld']],
      ['>RecordType:waiver__c.hardship', ' (Of hardship)', ['Waiver_Stage__c=Waived']],
    ]);
    expect(report.labels).toMatchObject({ 'RecordType:waiver__c.goodwill': 'Of goodwill' });
  });

  it('have one each where they are created in ways of their own', async () => {
    const report = await lifecyclesOf({
      ...WAIVER,
      ...ASSESSED,
      ...TYPES,
      [flow('Ask_For_A_Waiver')]: creating([setTo('Waiver_Stage__c', 'Lodged')], 'Goodwill'),
      [flow('Ask_For_A_Courtesy')]: creating([setTo('Waiver_Stage__c', 'Lodged')], 'Courtesy'),
    });
    expect(report.processes.map((one) => [one.key.slice(STAGE.length), startsOf(one), movesOf(one)])).toEqual([
      // A user creates one of hardship. The screens of the others are no start of it.
      ['', ['record-change waiver_gets_assessed'], ['Under_Assessment']],
      ['>RecordType:waiver__c.courtesy', ['screen-flow ask_for_a_courtesy'], ['Lodged', 'Under_Assessment']],
      ['>RecordType:waiver__c.goodwill', ['screen-flow ask_for_a_waiver'], ['Lodged', 'Under_Assessment']],
    ]);
    // That one of two has a screen and the other has none tells them apart as well, also where it sets no stage.
    const two = await lifecyclesOf({
      ...WAIVER,
      ...ASSESSED,
      ...type('Goodwill'),
      ...type('Hardship'),
      [flow('Ask_For_A_Waiver')]: creating([], 'Goodwill'),
    });
    expect(keysOf(two)).toEqual([STAGE, `${STAGE}>RecordType:waiver__c.goodwill`]);
  });

  it('have one each where one screen creates either of them, with the step that is theirs', async () => {
    const [goodwill, courtesy] = ['Goodwill', 'Courtesy'].map((name) => ({
      lookup: step(`Find_${name}`, `Lodge_${name}`, {
        object: 'RecordType',
        getFirstRecordOnly: true,
        storeOutputAutomatically: true,
        filterLogic: 'and',
        filters: [filter('DeveloperName', name), filter('SobjectType', 'Waiver__c')],
      }),
      create: step(`Lodge_${name}`, null, {
        object: 'Waiver__c',
        inputAssignments: [setTo('Waiver_Stage__c', 'Lodged'), setTo('RecordTypeId', `@Find_${name}.Id`)],
      }),
    }));
    if (goodwill === undefined || courtesy === undefined) throw new Error('There are two record types.');
    const either = screenFlow('Ask for a waiver', 'Say_More', {
      screens: step('Say_More', 'Which_Type'),
      decisions: decide('Which_Type', [['Say_More.Type', 'Goodwill', 'Find_Goodwill']], 'Find_Courtesy'),
      recordLookups: [goodwill.lookup, courtesy.lookup],
      recordCreates: [goodwill.create, courtesy.create],
    });
    const report = await lifecyclesOf({
      ...WAIVER,
      ...ASSESSED,
      ...type('Goodwill'),
      ...type('Courtesy'),
      [flow('Ask_For_A_Waiver')]: either,
      [flow('Waiver_Is_Answered')]: movingOf('Goodwill', 'Under_Assessment', 'Upheld'),
    });
    expect(report.processes.map(({ steps }) => steps.map(nameOfStep))).toEqual([
      ['ask_for_a_waiver.lodge_courtesy', 'waiver_gets_assessed.write_it'],
      ['ask_for_a_waiver.lodge_goodwill', 'waiver_gets_assessed.write_it', 'waiver_is_answered.write_it'],
    ]);
  });

  it('have none where nothing moves their records', async () => {
    const report = await lifecyclesOf({
      ...WAIVER,
      ...TYPES,
      [flow('Ask_For_A_Courtesy')]: creating([setTo('Waiver_Stage__c', 'Lodged')], 'Courtesy'),
      [flow('Waiver_Is_Answered')]: movingOf('Goodwill', 'Lodged', 'Upheld'),
    });
    expect(keysOf(report)).toEqual([`${STAGE}>RecordType:waiver__c.goodwill`]);
  });

  it('share one where what is made for them is the same', async () => {
    const both = moving('Under_Assessment', 'Upheld', {
      filterLogic: '1 AND (2 OR 3)',
      filters: [
        onStage('Under_Assessment'),
        filter('RecordType.DeveloperName', 'Goodwill'),
        filter('RecordType.DeveloperName', 'Hardship'),
      ],
    });
    expect(named(await lifecyclesOf({ ...files, ...TYPES, [flow('Waiver_Is_Answered')]: both }))).toEqual([
      ['', '', ['Waiver_Stage__c=Under_Assessment']],
      [
        '>RecordType:waiver__c.goodwill+RecordType:waiver__c.hardship',
        ' (Of goodwill, Of hardship)',
        ['Waiver_Stage__c=Upheld'],
      ],
    ]);
  });

  it('are told apart by the stages they allow, where each has some of its own', async () => {
    const moves = { ...ANSWERED, [flow('Hardship_Is_Looked_At')]: moving('Under_Assessment', 'Waived') };
    const both = ['Lodged', 'Under_Assessment'];
    const each = { ...type('Goodwill', [...both, 'Upheld']), ...type('Hardship', [...both, 'Waived']) };
    expect(named(await lifecyclesOf({ ...files, ...moves, ...each }))).toEqual([
      ['>RecordType:waiver__c.goodwill', ' (Of goodwill)', ['Waiver_Stage__c=Upheld']],
      ['>RecordType:waiver__c.hardship', ' (Of hardship)', ['Waiver_Stage__c=Waived']],
    ]);
    // One that only knows fewer of them goes through the same life, and does not come to its end.
    const fewer = { ...type('Goodwill', [...both, 'Upheld']), ...type('Hardship', both) };
    expect(named(await lifecyclesOf({ ...files, ...ANSWERED, ...fewer }))).toEqual([
      ['', '', ['Waiver_Stage__c=Upheld']],
    ]);
  });

  it('go through no move from or to a stage that they do not allow', async () => {
    const report = await lifecyclesOf({
      ...files,
      ...ANSWERED,
      [flow('Hardship_Is_Looked_At')]: moving('Lodged', 'Waived'),
      [flow('Courtesy_Is_Answered')]: moving('Waived', 'Upheld'),
      ...type('Goodwill', ['Lodged', 'Under_Assessment', 'Upheld']),
      ...type('Hardship', ['Lodged', 'Waived', 'Upheld']),
    });
    expect(report.processes.map((one) => movesOf(one))).toEqual([
      ['Lodged', 'Under_Assessment', 'Upheld'],
      ['Lodged', 'Waived', 'Upheld'],
    ]);
    // A stage that none of them allows is one that the files of the record types do not know yet.
    const both = ['Lodged', 'Under_Assessment'];
    const old = { ...type('Goodwill', both), ...type('Hardship', both) };
    expect(named(await lifecyclesOf({ ...files, ...ANSWERED, ...old }))).toEqual([
      ['', '', ['Waiver_Stage__c=Upheld']],
    ]);
  });

  it('are told apart by a path for one of them', async () => {
    const path = xml('PathAssistant', {
      active: true,
      entityName: 'Waiver__c',
      fieldName: 'Waiver_Stage__c',
      masterLabel: 'Goodwill path',
      recordTypeName: 'Goodwill',
    });
    const report = await lifecyclesOf({
      ...files,
      ...type('Goodwill'),
      ...type('Hardship'),
      'pathAssistants/Waiver_Way.pathAssistant-meta.xml': path,
    });
    expect(named(report)).toEqual([
      ['', '', ['Waiver_Stage__c=Under_Assessment']],
      [
        '>RecordType:waiver__c.goodwill',
        ' (Of goodwill)',
        ['Waiver_Stage__c=Under_Assessment', 'Waiver_Stage__c=Withdrawn'],
      ],
    ]);
  });
});

/** Files in which each save of a waiver gives it one of two kinds. A new one is a courtesy. */
const classing = (otherwise: string): Files => ({
  ...WAIVER,
  ...objectFiles(
    'Waiver__c',
    { Waiver_Kind__c: { ...picklist(['Courtesy', 'Goodwill', 'Hardship'], true), trackHistory: true } },
    { enableHistory: true },
  ),
  [flow('Waiver_Is_Looked_At')]: flowOn(
    'Waiver__c',
    { connector: to('Which_Kind') },
    {
      decisions: decide('Which_Kind', [['$Record.Step_Answer__c', 'For', 'Class_It']], 'Class_It_So'),
      recordUpdates: [['Class_It', 'Hardship'] as const, ['Class_It_So', otherwise] as const].map(([name, kind]) =>
        step(name, null, { inputReference: '$Record', inputAssignments: setTo('Waiver_Kind__c', kind) }),
      ),
    },
  ),
});

describe('a state field that gives no lifecycle', () => {
  it('is one that no automation sets and no path shows', async () => {
    const report = await lifecyclesOf({
      ...WAIVER,
      [flow('Waiver_Is_Looked_At')]: writing([setTo('Step_Answer__c', 'For')], {
        filterLogic: 'and',
        filters: onStage('Lodged'),
      }),
    });
    expect([keysOf(report), apartOf(report)]).toEqual([[], ['waiver__c.waiver_stage__c no-automation']]);
    expect(report.leftApart?.[0]).toMatchObject({
      component: STAGE,
      path: 'force-app/main/default/objects/Waiver__c/fields/Waiver_Stage__c.field-meta.xml',
    });
  });

  it('is one that only says what kind a record is, whose values come with the record', async () => {
    const files = {
      ...WAIVER,
      ...objectFiles(
        'Waiver__c',
        { Waiver_Kind__c: { ...picklist(['Goodwill', 'Hardship']), trackHistory: true } },
        { enableHistory: true },
      ),
      [flow('Ask_For_A_Waiver')]: creating([setTo('Waiver_Kind__c', 'Goodwill')]),
      [flow('Ask_For_A_Courtesy')]: creating([setTo('Waiver_Kind__c', 'Hardship')]),
    };
    const report = await lifecyclesOf(files);
    expect([keysOf(report), apartOf(report)]).toEqual([[], ['waiver__c.waiver_kind__c kind']]);
    // One flow that changes it later is enough for a life.
    const changed = await lifecyclesOf({
      ...files,
      [flow('Waiver_Goes_Back')]: writing([setTo('Waiver_Kind__c', 'Goodwill')], {
        filterLogic: 'and',
        filters: filter('Waiver_Kind__c', 'Hardship'),
      }),
    });
    expect([keysOf(changed), apartOf(changed)]).toEqual([['CustomField:waiver__c.waiver_kind__c'], []]);
  });

  it('is one that is only ever set back to what a new record has', async () => {
    const report = await lifecyclesOf({
      ...WAIVER,
      ...ASKED,
      [flow('Waiver_Nightly_Look')]: nightly(setTo('Waiver_Stage__c', 'Lodged'), {}),
      [flow('Waiver_Is_Looked_At')]: writing([setTo('Step_Answer__c', 'None')], {
        filterLogic: 'and',
        filters: onStage('Upheld'),
      }),
    });
    expect([keysOf(report), apartOf(report)]).toEqual([[], ['waiver__c.waiver_stage__c kind']]);
    // The job is a part of nothing that is listed, though it writes a state field.
    expect(report.housekeeping.map(nameOf)).toEqual(['waiver_nightly_look']);
  });

  it('is one that each save works out anew', async () => {
    // It can become again what a new one is, whatever it was: a class, like a priority.
    const report = await lifecyclesOf(classing('Courtesy'));
    expect([keysOf(report), apartOf(report)]).toEqual([[], ['waiver__c.waiver_kind__c kind']]);
    const KIND = 'CustomField:waiver__c.waiver_kind__c';
    // What a new one gets and no other save gives back makes it a life, and so does a move that asks for the value before.
    const onCreate = { [flow('Waiver_Gets_A_Stage')]: writing([setTo('Waiver_Kind__c', 'Courtesy')], ON_CREATE) };
    expect(keysOf(await lifecyclesOf({ ...classing('Goodwill'), ...onCreate }))).toEqual([KIND]);
    const asking = writing([setTo('Waiver_Kind__c', 'Goodwill')], {
      filterLogic: 'and',
      filters: filter('Waiver_Kind__c', 'Hardship'),
    });
    expect(keysOf(await lifecyclesOf({ ...classing('Courtesy'), [flow('Waiver_Goes_Back')]: asking }))).toEqual([KIND]);
    // A path says that it is one, whatever the flow does.
    const path = xml('PathAssistant', {
      active: true,
      entityName: 'Waiver__c',
      fieldName: 'Waiver_Kind__c',
      masterLabel: 'Waiver path',
      recordTypeName: '__MASTER__',
    });
    const shown = { ...classing('Courtesy'), 'pathAssistants/Waiver_Path.pathAssistant-meta.xml': path };
    expect(keysOf(await lifecyclesOf(shown))).toEqual([KIND]);
  });

  it('is no state that a class goes along with', async () => {
    // The class is written with more values and by all that moves the stage. The stage is the state all the same.
    const report = await lifecyclesOf({
      ...classing('Courtesy'),
      [flow('Waiver_Gets_Assessed')]: writing(
        [setTo('Waiver_Stage__c', 'Under_Assessment'), setTo('Waiver_Kind__c', 'Goodwill')],
        { filterLogic: 'and', filters: onStage('Lodged') },
      ),
    });
    expect([keysOf(report), apartOf(report)]).toEqual([[STAGE], ['waiver__c.waiver_kind__c kind']]);
  });

  it('is one of an object that only goes with other records', async () => {
    const on = (object: string, from: string, status: string): string =>
      writing([setTo('Status', status)], { filterLogic: 'and', filters: filter('Status', from) }, object);
    const tasks = await lifecyclesOf({
      [flow('Waiver_Is_Looked_At')]: on('Task', 'Not Started', 'In Progress'),
      [flow('Waiver_Is_Answered')]: on('Task', 'In Progress', 'Completed'),
    });
    expect([keysOf(tasks), apartOf(tasks)]).toEqual([[], ['task.status goes-with-a-record']]);
    // The field of a standard object needs no file for a lifecycle.
    const cases = await lifecyclesOf({
      [flow('Waiver_Is_Looked_At')]: on('Case', 'New', 'Working'),
      [flow('Waiver_Is_Answered')]: on('Case', 'Working', 'Closed'),
    });
    expect(cases.processes.map((one) => [one.key, one.name, endsOf(one)])).toEqual([
      ['CustomField:case.status', 'Case: Status', ['Status=Closed']],
    ]);
  });

  /** An object with a stage and an answer, which both have the signs of a state field. */
  const twoFields = {
    ...WAIVER,
    ...objectFiles(
      'Waiver__c',
      { Waiver_Answer__c: { ...picklist(['Open', 'For', 'Against']), trackHistory: true } },
      { enableHistory: true },
    ),
  };
  const answering = (from: string, stage: string, answer: string): string =>
    writing([setTo('Waiver_Stage__c', stage), setTo('Waiver_Answer__c', answer)], {
      filterLogic: 'and',
      filters: onStage(from),
    });

  it('is one that every move sets together with another one, whose lifecycle then ends with both', async () => {
    const files = {
      ...twoFields,
      ...ASKED,
      [flow('Waiver_Gets_Assessed')]: answering('Lodged', 'Under_Assessment', 'Open'),
      [flow('Waiver_Is_Answered')]: answering('Under_Assessment', 'Upheld', 'For'),
      [flow('Waiver_Goes_Back')]: answering('Lodged', 'Withdrawn', 'Against'),
    };
    const report = await lifecyclesOf(files);
    expect([keysOf(report), apartOf(report)]).toEqual([
      [STAGE],
      ['waiver__c.waiver_answer__c moves-with-another-field'],
    ]);
    expect(report.processes.map(endsOf)).toEqual([
      ['Waiver_Stage__c=Withdrawn', 'Waiver_Stage__c=Upheld', 'Waiver_Answer__c=Against', 'Waiver_Answer__c=For'],
    ]);
    // Also where a default says that it starts open, so that it could become again what it was: the answer still counts.
    const answers = { ...picklist(['Open', 'For', 'Against'], true), trackHistory: true };
    const again = await lifecyclesOf({
      ...files,
      ...objectFiles('Waiver__c', { Waiver_Answer__c: answers }, { enableHistory: true }),
    });
    expect([apartOf(again), again.processes.map(endsOf)]).toEqual([apartOf(report), report.processes.map(endsOf)]);
    // With one move of its own it has a life of its own.
    const apart = await lifecyclesOf({
      ...files,
      [flow('Waiver_Gets_An_Answer')]: writing([setTo('Waiver_Answer__c', 'Against')], {
        filterLogic: 'and',
        filters: filter('Waiver_Answer__c', 'For'),
      }),
    });
    expect([keysOf(apart), apartOf(apart)]).toEqual([['CustomField:waiver__c.waiver_answer__c', STAGE], []]);
  });

  it('is one of a detail that only the automation of its master moves', async () => {
    const line = objectFiles(
      'Waiver_Line__c',
      {
        Waiver__c: { type: 'MasterDetail', referenceTo: 'Waiver__c', relationshipName: 'Waiver_Lines' },
        Line_Stage__c: { ...picklist(['Open', 'Looked_At', 'Closed']), trackHistory: true },
      },
      { enableHistory: true },
    );
    const ofLines = (asked: Parts, value: string): string =>
      flowOn(
        'Waiver__c',
        { filterLogic: 'and', filters: asked, connector: to('Write_Lines') },
        {
          recordUpdates: step('Write_Lines', null, {
            object: 'Waiver_Line__c',
            filterLogic: 'and',
            filters: { field: 'Waiver__c', operator: 'EqualTo', value: valueOf('@$Record.Id') },
            inputAssignments: setTo('Line_Stage__c', value),
          }),
        },
      );
    const files = {
      ...WAIVER,
      ...line,
      ...ASKED,
      ...ASSESSED,
      ...ANSWERED,
      [flow('Waiver_Is_Looked_At')]: ofLines(onStage('Under_Assessment'), 'Looked_At'),
      [flow('Waiver_Goes_Back')]: ofLines(onStage('Upheld'), 'Closed'),
    };
    const report = await lifecyclesOf(files);
    expect([keysOf(report), apartOf(report)]).toEqual([[STAGE], ['waiver_line__c.line_stage__c part-of-its-master']]);
    // A line that is moved because it was saved itself has a life of its own.
    const own = await lifecyclesOf({
      ...files,
      [flow('Waiver_Line_Is_Opened')]: writing(
        [setTo('Line_Stage__c', 'Closed')],
        { filterLogic: 'and', filters: filter('Line_Stage__c', 'Looked_At') },
        'Waiver_Line__c',
      ),
    });
    expect(keysOf(own)).toEqual([STAGE, 'CustomField:waiver_line__c.line_stage__c']);
    // So has one whose master has no state to be a part of, but only a class.
    const alone = await lifecyclesOf({
      ...classing('Courtesy'),
      ...line,
      [flow('Waiver_Gets_Assessed')]: ofLines(filter('Step_Answer__c', 'For'), 'Looked_At'),
      [flow('Waiver_Goes_Back')]: ofLines(filter('Step_Answer__c', 'Against'), 'Closed'),
    });
    expect(keysOf(alone)).toEqual(['CustomField:waiver_line__c.line_stage__c']);
  });
});

describe('the moves that only a user makes', () => {
  it('are the steps of a lifecycle that only a path speaks for', async () => {
    const one = await lifecycleOf({ ...WAIVER, ...PATH });
    // Nothing in the source starts it: a user creates the record.
    expect([one.key, one.starts]).toEqual([STAGE, []]);
    expect(movesOf(one)).toEqual(['Under_Assessment', 'Upheld', 'Turned_Down', 'Waived', 'Withdrawn']);
    expect(new Set(one.steps.map(({ key, tier }) => `${key} ${tier}`))).toEqual(
      new Set(['PathAssistant:waiver_path probable']),
    );
    expect(one.outcomes.map(({ value, tier }) => [value, tier])).toEqual([['Withdrawn', 'probable']]);
    expect(one.tier).toBe('probable');
  });

  it('take no end from the automation, and make it less sure', async () => {
    const one = await lifecycleOf({ ...WAIVER, ...PATH, ...ASKED, ...ASSESSED });
    expect(one.outcomes.map(({ value, tier }) => [value, tier])).toEqual([
      ['Under_Assessment', 'probable'],
      ['Withdrawn', 'probable'],
    ]);
  });

  it('start with what the save of a new record sets off', async () => {
    const one = await lifecycleOf({
      ...WAIVER,
      ...PATH,
      [flow('Waiver_Gets_An_Answer')]: writing([setTo('Step_Answer__c', 'None yet')], ON_CREATE),
      [flow('Waiver_Goes_Back')]: writing([setTo('Step_Answer__c', 'None')], { recordTriggerType: 'Update' }),
    });
    expect(startsOf(one)).toEqual(['record-change waiver_gets_an_answer']);
  });

  it('end where the picklist calls a state closed', async () => {
    const path = xml('PathAssistant', {
      active: true,
      entityName: 'Case',
      fieldName: 'Status',
      masterLabel: 'Case path',
      recordTypeName: '__MASTER__',
    });
    const value = (fullName: string, closed: boolean): Parts => ({ fullName, closed, default: false, label: fullName });
    const one = await lifecycleOf({
      'pathAssistants/Waiver_Path.pathAssistant-meta.xml': path,
      'standardValueSets/CaseStatus.standardValueSet-meta.xml': xml('StandardValueSet', {
        sorted: false,
        standardValue: [value('New', false), value('Settled', true), value('Withdrawn', true), value('On Hold', false)],
      }),
    });
    expect(endsOf(one)).toEqual(['Status=Settled', 'Status=Withdrawn']);
  });

  it('leave the state that a record starts in', async () => {
    // Nothing asks for the first stage. A user takes the record from there to one that a flow asks for.
    const one = await lifecycleOf({ ...WAIVER, ...ASKED, ...ANSWERED });
    expect(movesOf(one)).toEqual(['Lodged', 'Upheld']);
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Upheld']);
  });
});

describe('the end of a lifecycle', () => {
  it('is no state that nothing brings a record to', async () => {
    const one = await lifecycleOf({ ...WAIVER, ...ASKED, ...ASSESSED, ...ANSWERED });
    // Waived, Turned_Down and Withdrawn are values of the picklist, and no more is known of them.
    expect([...movesOf(one), ...endsOf(one)]).toEqual([
      'Lodged',
      'Under_Assessment',
      'Upheld',
      'Waiver_Stage__c=Upheld',
    ]);
  });

  it('is the state in which a circle begins again', async () => {
    const one = await lifecycleOf({
      ...WAIVER,
      ...ASKED,
      ...ASSESSED,
      ...ANSWERED,
      [flow('Waiver_Goes_Back')]: moving('Upheld', 'Lodged'),
    });
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Upheld']);
    // The move that leads back stands behind the one that leads there.
    expect(movesOf(one)).toEqual(['Lodged', 'Under_Assessment', 'Upheld', 'Lodged']);
  });

  it('is not the state a record starts in, where a move does not say what it leaves', async () => {
    const one = await lifecycleOf({
      ...WAIVER,
      [flow('Waiver_Gets_A_Stage')]: writing([setTo('Waiver_Stage__c', 'Lodged')], ON_CREATE),
      [flow('Waiver_Is_Answered')]: writing([setTo('Waiver_Stage__c', 'Upheld')], {
        filterLogic: 'and',
        filters: filter('Step_Answer__c', 'For'),
        recordTriggerType: 'Update',
      }),
    });
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Upheld']);
  });

  it('is a state that some records start in and others are moved to', async () => {
    const answered = (answer: string, stage: string): string =>
      writing([setTo('Waiver_Stage__c', stage)], { filterLogic: 'and', filters: filter('Step_Answer__c', answer) });
    const one = await lifecycleOf({
      ...WAIVER,
      ...ASKED,
      [flow('Ask_For_A_Courtesy')]: creating([setTo('Waiver_Stage__c', 'Waived')]),
      [flow('Waiver_Is_Answered')]: answered('For', 'Upheld'),
      [flow('Courtesy_Is_Answered')]: answered('None', 'Waived'),
    });
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Waived', 'Waiver_Stage__c=Upheld']);
  });

  it('is said without a value where the source does not write it out', async () => {
    const one = await lifecycleOf({
      ...WAIVER,
      ...ASKED,
      ...ASSESSED,
      [flow('Waiver_Is_Answered')]: writing([setTo('Waiver_Stage__c', '@$Record.Step_Answer__c')], {
        filterLogic: 'and',
        filters: onStage('Under_Assessment'),
      }),
    });
    expect(one.outcomes.map(({ value, checkable }) => [value, checkable])).toEqual([[null, false]]);
    expect(movesOf(one)).toEqual(['Lodged', 'Under_Assessment', null]);
  });

  it('is no state whose own move sets the next one off through another field', async () => {
    const files = {
      ...WAIVER,
      ...ASKED,
      [flow('Waiver_Gets_Assessed')]: writing(
        [setTo('Waiver_Stage__c', 'Under_Assessment'), setTo('Step_Answer__c', 'For')],
        { filterLogic: 'and', filters: onStage('Lodged') },
      ),
    };
    const answered = (answer: string): Files => ({
      [flow('Waiver_Is_Answered')]: writing([setTo('Waiver_Stage__c', 'Upheld')], {
        filterLogic: 'and',
        filters: filter('Step_Answer__c', answer),
      }),
    });
    expect(endsOf(await lifecycleOf({ ...files, ...answered('For') }))).toEqual(['Waiver_Stage__c=Upheld']);
    expect(endsOf(await lifecycleOf({ ...files, ...answered('Against') }))).toEqual([
      'Waiver_Stage__c=Under_Assessment',
      'Waiver_Stage__c=Upheld',
    ]);
  });
});

describe('the rows of a configuration object', () => {
  const folder = temporaryFolder();
  afterAll(() => {
    remove(folder);
  });
  const text = { type: 'Text', length: 80 };
  const rows = join(folder, 'Waiver_Route__c.csv');
  writeFileSync(
    rows,
    [
      'Id,Name,Waiver_Kind__c,Stage_From__c,Next_Stage__c',
      'R1,First,Goodwill,Lodged,Under_Assessment',
      'R2,Second,Goodwill,Under_Assessment,Upheld',
      'R3,Third,Hardship,Lodged,Waived',
      '',
    ].join('\n'),
  );
  const configuration = [{ object: 'Waiver_Route__c', export: rows, selects: [] }];
  /** A flow that looks up the route by the stage, and the kind as well, and moves the waiver to the stage it names. */
  const routed = flowOn(
    'Waiver__c',
    { connector: to('Find_The_Route') },
    {
      recordLookups: step('Find_The_Route', 'Move_It_On', {
        object: 'Waiver_Route__c',
        getFirstRecordOnly: true,
        storeOutputAutomatically: true,
        filterLogic: 'and',
        filters: [
          { field: 'Stage_From__c', operator: 'EqualTo', value: valueOf('@$Record.Waiver_Stage__c') },
          { field: 'Waiver_Kind__c', operator: 'EqualTo', value: valueOf('@$Record.Waiver_Kind__c') },
        ],
      }),
      recordUpdates: step('Move_It_On', null, {
        inputReference: '$Record',
        inputAssignments: { field: 'Waiver_Stage__c', value: valueOf('@Find_The_Route.Next_Stage__c') },
      }),
    },
  );
  const files = {
    ...WAIVER,
    ...objectFiles('Waiver_Route__c', { Waiver_Kind__c: text, Stage_From__c: text, Next_Stage__c: text }),
    ...ASKED,
    [flow('Waiver_Moves_On')]: routed,
    [flow('Waiver_Goes_Back')]: moving('Waived', 'Withdrawn'),
  };

  it('say the states that a move leads to and leaves', async () => {
    const one = await lifecycleOf(files, configuration);
    expect(waysOf(one)).toEqual(['Lodged to Under_Assessment', 'Lodged to Waived']);
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Upheld', 'Waiver_Stage__c=Withdrawn']);
    // Without the rows nothing says where the flow leads.
    expect(endsOf(await lifecycleOf(files))).toContain('Waiver_Stage__c=null');
  });

  it('give the variants, and a decision gives none', async () => {
    const one = await lifecycleOf(files, configuration);
    expect(one.variants.map(({ selects }) => selects)).toEqual([
      { Waiver_Kind__c: 'Goodwill' },
      { Waiver_Kind__c: 'Hardship' },
    ]);
    const decided = await lifecycleOf({
      ...WAIVER,
      ...ASKED,
      [flow('Waiver_Is_Answered')]: flowOn(
        'Waiver__c',
        { filterLogic: 'and', filters: onStage('Lodged'), connector: to('Which_Kind') },
        {
          decisions: decide('Which_Kind', [['$Record.Waiver_Kind__c', 'Goodwill', 'Uphold_It']], 'Turn_It_Down'),
          recordUpdates: ['Uphold_It', 'Turn_It_Down'].map((name) =>
            step(name, null, {
              inputReference: '$Record',
              inputAssignments: setTo('Waiver_Stage__c', name === 'Uphold_It' ? 'Upheld' : 'Turned_Down'),
            }),
          ),
        },
      ),
    });
    // The kind stands in the branches. The finder from flows lists the variants of a decision.
    expect([decided.variants, decided.branches.length]).toEqual([[], 2]);
  });
});

describe('what is no part of a lifecycle', () => {
  it('is housekeeping where a schedule runs it, and a part of the life where it moves the state', async () => {
    const of = async (fields: Parts): Promise<ProcessReport> =>
      lifecyclesOf({ ...WAIVER, ...ASKED, ...ASSESSED, [flow('Waiver_Nightly_Look')]: nightly(fields) });
    const tidies = await of(setTo('Step_Answer__c', 'None'));
    expect(tidies.housekeeping.map(nameOf)).toEqual(['waiver_nightly_look']);
    expect(tidies.processes.map(startsOf)).toEqual([['screen-flow ask_for_a_waiver']]);
    const moves = await of(setTo('Waiver_Stage__c', 'Withdrawn'));
    expect(moves.housekeeping).toEqual([]);
    // It is a step of a waiver that someone has lodged, and no place where one starts.
    expect(moves.processes.map((one) => [startsOf(one), movesOf(one)])).toEqual([
      [['screen-flow ask_for_a_waiver'], ['Lodged', 'Under_Assessment', 'Withdrawn']],
    ]);
  });
});
