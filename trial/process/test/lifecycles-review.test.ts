/**
 * The findings of the review of the finder from lifecycles, each on a small project made for it: what moves a record,
 * where its life starts and ends, and which state fields give none.
 */
import { describe, expect, it } from 'vitest';
import {
  WAIVER,
  PATH,
  filter,
  flow,
  keysOf,
  objectFiles,
  onStage,
  picklist,
  setTo,
  valueOf,
  step,
  flowOn,
  to,
  decide,
  screenFlow,
  xml,
} from './made.ts';
import {
  ANSWERED,
  ASKED,
  ASSESSED,
  LODGED,
  ON_CREATE,
  STAGE,
  apartOf,
  board,
  cls,
  creating,
  endsOf,
  lifecycleOf,
  lifecyclesOf,
  movesOf,
  moving,
  nightly,
  pressing,
  startsOf,
  writing,
  type Files,
  type Parts,
} from './lives.ts';

/** The class behind the component, with these methods. */
const methods = (...code: readonly string[]): Files =>
  cls('WaiverMoves', `public with sharing class WaiverMoves {\n${code.join('\n')}\n}`);
/** The outcomes with how sure each is. */
const sureEndsOf = ({ outcomes }: Awaited<ReturnType<typeof lifecycleOf>>): string[] =>
  outcomes.map(({ value, tier }) => `${String(value)} ${tier}`);

/** A record type of the waiver. */
const typed = (name: string): Files => ({
  [`objects/Waiver__c/recordTypes/${name}.recordType-meta.xml`]: xml('RecordType', {
    fullName: name,
    active: true,
    label: name,
  }),
});

describe('a move', () => {
  it('is each value that a method of Apex writes into one record', async () => {
    const answering = (one: string, other: string): Files => ({
      ...LODGED,
      ...methods(`  @AuraEnabled public static void answer(Id waiverId, Boolean isFor) {
    Waiver__c one = new Waiver__c(Id = waiverId);
    if (isFor) {
      one.Waiver_Stage__c = '${one}';
    } else {
      one.Waiver_Stage__c = '${other}';
    }
    update one;
  }`),
      ...board('answer'),
    });
    const both = await lifecycleOf(answering('Upheld', 'Turned_Down'));
    expect([movesOf(both), sureEndsOf(both)]).toEqual([
      ['Upheld', 'Turned_Down'],
      ['Upheld probable', 'Turned_Down probable'],
    ]);
    // The first of them can be what a new record has.
    expect(sureEndsOf(await lifecycleOf(answering('Lodged', 'Upheld')))).toEqual(['Upheld probable']);
  });

  it('is an upsert that brings the record to a later state', async () => {
    const saving = (name: string, stage: string): string => `  @AuraEnabled public static void ${name}(Waiver__c one) {
    one.Waiver_Stage__c = '${stage}';
    upsert one;
  }`;
    const one = await lifecycleOf({
      ...LODGED,
      ...methods(saving('lodge', 'Lodged'), saving('assess', 'Under_Assessment'), saving('uphold', 'Upheld')),
      ...board('lodge', 'assess', 'uphold'),
    });
    expect([startsOf(one), movesOf(one)]).toEqual([
      ['component waiverboard'],
      ['Lodged', 'Under_Assessment', 'Upheld'],
    ]);
    // One that only saves a waiver in a state others are created in brings none on.
    const created = await lifecyclesOf({
      ...WAIVER,
      ...ASKED,
      [flow('Ask_For_A_Courtesy')]: creating([setTo('Waiver_Stage__c', 'Waived')]),
      ...methods(saving('lodge', 'Lodged')),
      ...board('lodge'),
    });
    expect(apartOf(created)).toEqual(['waiver__c.waiver_stage__c kind']);
    // Without a default the first of the states in the picklist is the one of a new record.
    const without = await lifecycleOf({
      ...WAIVER,
      ...methods(saving('assess', 'Under_Assessment'), saving('uphold', 'Upheld')),
      ...board('assess', 'uphold'),
    });
    expect([movesOf(without), endsOf(without)]).toEqual([['Under_Assessment', 'Upheld'], ['Waiver_Stage__c=Upheld']]);
  });
});

describe('a start', () => {
  const note = methods(`  @AuraEnabled public static void note(Waiver__c one) {
    one.Step_Answer__c = 'Seen';
    upsert one;
  }`);
  const assess = {
    [flow('Assess_The_Waiver')]: pressing(setTo('Waiver_Stage__c', 'Under_Assessment'), [onStage('Lodged')]),
  };

  it('is the first move beside what may create the record or only save it', async () => {
    const files = { ...LODGED, ...assess, ...ANSWERED };
    expect(startsOf(await lifecycleOf({ ...files, ...note, ...board('note') }))).toEqual([
      'screen-flow assess_the_waiver',
      'component waiverboard',
    ]);
    // So it is with a page that saves the record through the controller Salesforce has for it.
    const page = {
      'pages/WaiverBoardPage.page':
        '<apex:page standardController="Waiver__c"><apex:form><apex:inputField value="{!Waiver__c.Step_Answer__c}"/><apex:commandButton action="{!save}" value="Save"/></apex:form></apex:page>\n',
      'pages/WaiverBoardPage.page-meta.xml': xml('ApexPage', { apiVersion: '65.0', label: 'Board' }),
    };
    expect(startsOf(await lifecycleOf({ ...files, ...page }))).toEqual([
      'page waiverboardpage',
      'screen-flow assess_the_waiver',
    ]);
    // Where something creates one each time, that is the start.
    expect(startsOf(await lifecycleOf({ ...files, ...note, ...board('note'), ...ASKED }))).toEqual([
      'screen-flow ask_for_a_waiver',
    ]);
  });

  it('is the automation of the record itself, and nothing that only brings the record back', async () => {
    const files = { ...LODGED, ...ASSESSED, [flow('Waiver_Is_Closed')]: moving('Under_Assessment', 'Withdrawn') };
    const alone = ['record-change waiver_gets_assessed'];
    expect(startsOf(await lifecycleOf(files))).toEqual(alone);
    const reopened = async (asked: readonly Parts[]): Promise<string[]> =>
      startsOf(
        await lifecycleOf({
          ...files,
          [flow('Reopen_The_Waiver')]: pressing(setTo('Waiver_Stage__c', 'Lodged'), asked),
        }),
      );
    expect(await reopened([])).toEqual(alone);
    expect(await reopened([onStage('Withdrawn')])).toEqual(alone);
  });

  it('is no job and no other record that sets the first automation off, but a person who does', async () => {
    const answers = setTo('Waiver_Kind__c', 'Hardship');
    const files = {
      ...LODGED,
      [flow('Waiver_Is_Answered')]: writing([setTo('Waiver_Stage__c', 'Upheld')], {
        filterLogic: 'and',
        filters: filter('Waiver_Kind__c', 'Hardship'),
      }),
      [flow('Waiver_Is_Closed')]: moving('Upheld', 'Withdrawn'),
    };
    const itself = 'record-change waiver_is_answered';
    expect(startsOf(await lifecycleOf({ ...files, [flow('Waiver_Nightly_Look')]: nightly(answers, {}) }))).toEqual([
      itself,
    ]);
    // Nor is a record of another object whose save writes that kind.
    const ofDispute = flowOn(
      'Dispute__c',
      { connector: to('Write_It') },
      {
        recordUpdates: step('Write_It', null, {
          object: 'Waiver__c',
          filterLogic: 'and',
          filters: { field: 'Id', operator: 'EqualTo', value: valueOf('@$Record.Waiver__c') },
          inputAssignments: answers,
        }),
      },
    );
    const disputes = objectFiles('Dispute__c', {
      Waiver__c: { type: 'Lookup', referenceTo: 'Waiver__c', relationshipName: 'Disputes' },
    });
    expect(startsOf(await lifecycleOf({ ...files, ...disputes, [flow('Waiver_Is_Looked_At')]: ofDispute }))).toEqual([
      itself,
    ]);
    expect(startsOf(await lifecycleOf({ ...files, [flow('Answer_The_Waiver')]: pressing(answers) }))).toEqual([
      'screen-flow answer_the_waiver',
      itself,
    ]);
  });

  it('is with only a path no automation that asks for a state no new record has', async () => {
    const survey = (stage: string): string =>
      writing([setTo('Step_Answer__c', 'Asked')], { filterLogic: 'and', filters: onStage(stage) });
    const files = { ...LODGED, ...PATH, [flow('Waiver_Survey')]: survey('Withdrawn') };
    expect(startsOf(await lifecycleOf(files))).toEqual([]);
    expect(startsOf(await lifecycleOf({ ...files, [flow('Waiver_Gets_An_Answer')]: survey('Lodged') }))).toEqual([
      'record-change waiver_gets_an_answer',
    ]);
    // A decision says it as well as the start of the flow does.
    const decided = flowOn(
      'Waiver__c',
      { connector: to('Which_Stage') },
      {
        decisions: decide('Which_Stage', [['$Record.Waiver_Stage__c', 'Withdrawn', 'Write_It']], null),
        recordUpdates: step('Write_It', null, {
          inputReference: '$Record',
          inputAssignments: setTo('Step_Answer__c', 'Asked'),
        }),
      },
    );
    expect(startsOf(await lifecycleOf({ ...files, [flow('Waiver_Survey')]: decided }))).toEqual([]);
  });
});

/** An object that is a detail of the waiver, with a stage of its own. */
const LINE = objectFiles(
  'Waiver_Line__c',
  {
    Waiver__c: { type: 'MasterDetail', referenceTo: 'Waiver__c', relationshipName: 'Waiver_Lines' },
    Line_Stage__c: { ...picklist(['Open', 'Looked_At', 'Closed'], true), trackHistory: true },
  },
  { enableHistory: true },
);
const LINE_STAGE = 'CustomField:waiver_line__c.line_stage__c';

describe('a detail', () => {
  it('has a lifecycle of its own where people work on it, and none where its master takes it along', async () => {
    const files = { ...LODGED, ...LINE, ...ASSESSED, ...ANSWERED };
    const offered = pressing(setTo('Line_Stage__c', 'Looked_At'), [], 'Waiver_Line__c');
    const answered = pressing(
      setTo('Line_Stage__c', 'Closed'),
      [filter('Line_Stage__c', 'Looked_At')],
      'Waiver_Line__c',
    );
    const worked = await lifecyclesOf({
      ...files,
      [flow('Offer_The_Line')]: offered,
      [flow('Waiver_Line_Is_Answered')]: answered,
    });
    expect([keysOf(worked), apartOf(worked)]).toEqual([[STAGE, LINE_STAGE], []]);
    // A screen that moves the waiver and its lines does one thing.
    const both = (stage: string, line: string): string =>
      screenFlow('Close it', 'Say_More', {
        variables: { name: 'recordId', dataType: 'String', isCollection: false, isInput: true, isOutput: false },
        screens: step('Say_More', 'Write_It'),
        recordUpdates: [
          step('Write_It', 'Write_Lines', {
            object: 'Waiver__c',
            filterLogic: 'and',
            filters: [{ field: 'Id', operator: 'EqualTo', value: valueOf('@recordId') }],
            inputAssignments: setTo('Waiver_Stage__c', stage),
          }),
          step('Write_Lines', null, {
            object: 'Waiver_Line__c',
            filterLogic: 'and',
            filters: [{ field: 'Waiver__c', operator: 'EqualTo', value: valueOf('@recordId') }],
            inputAssignments: setTo('Line_Stage__c', line),
          }),
        ],
      });
    const taken = await lifecyclesOf({
      ...files,
      [flow('Waiver_Is_Closed')]: both('Withdrawn', 'Closed'),
      [flow('Answer_The_Waiver')]: both('Waived', 'Looked_At'),
    });
    expect([keysOf(taken), apartOf(taken)]).toEqual([[STAGE], ['waiver_line__c.line_stage__c part-of-its-master']]);
  });
});

/** A flow that does something about a waiver at a stage, and brings it nowhere. */
const looksAt = (stage: string): string =>
  writing([setTo('Step_Answer__c', 'Looked at')], { filterLogic: 'and', filters: onStage(stage) });

describe('a state field with no move that says it all', () => {
  it('is listed as less sure where automation waits for a state that nothing gives', async () => {
    // A screen creates the waiver, people take it on, and a flow waits for the answer.
    const created = await lifecycleOf({ ...LODGED, ...ASKED, [flow('Waiver_Is_Looked_At')]: looksAt('Upheld') });
    expect([created.tier, startsOf(created), movesOf(created), sureEndsOf(created)]).toEqual([
      'probable',
      ['screen-flow ask_for_a_waiver'],
      ['Lodged'],
      ['Upheld probable'],
    ]);
    // People create it too. Nothing in the source says where it starts, and no component moves it.
    const alone = await lifecycleOf({ ...LODGED, [flow('Waiver_Is_Looked_At')]: looksAt('Upheld') });
    expect([alone.tier, alone.starts, alone.steps, sureEndsOf(alone)]).toEqual([
      'probable',
      [],
      [],
      ['Upheld probable'],
    ]);
    // Its place is where the flow asks for it.
    const [place] = alone.outcomes[0]?.at ?? [];
    expect(alone.evidence[place ?? -1]?.path).toContain('Waiver_Is_Looked_At');
    // What waits for the state every waiver has at first waits for nothing.
    const first = await lifecyclesOf({ ...LODGED, [flow('Waiver_Is_Looked_At')]: looksAt('Lodged') });
    expect(apartOf(first)).toEqual(['waiver__c.waiver_stage__c no-automation']);
    // Where a user chooses the state of a new waiver, that can be the one the flow waits for.
    const chosen = { [flow('Ask_For_A_Waiver')]: creating([setTo('Waiver_Stage__c', '@Say_More.Stage')]) };
    expect(
      apartOf(await lifecyclesOf({ ...LODGED, ...chosen, [flow('Waiver_Is_Looked_At')]: looksAt('Upheld') })),
    ).toEqual(['waiver__c.waiver_stage__c kind']);
    // What only a new waiver sets off asks how it begins.
    const begins = writing([setTo('Step_Answer__c', 'Looked at')], {
      ...ON_CREATE,
      filterLogic: 'and',
      filters: onStage('Upheld'),
    });
    expect(apartOf(await lifecyclesOf({ ...LODGED, [flow('Waiver_Is_Looked_At')]: begins }))).toEqual([
      'waiver__c.waiver_stage__c no-automation',
    ]);
  });

  it('is no lifecycle beside a field of the same object that does move', async () => {
    const files = {
      ...LODGED,
      ...objectFiles(
        'Waiver__c',
        { Waiver_Kind__c: { ...picklist(['Goodwill', 'Hardship'], true), trackHistory: true } },
        { enableHistory: true },
      ),
      [flow('Waiver_Is_Looked_At')]: writing([setTo('Step_Answer__c', 'Looked at')], {
        filterLogic: 'and',
        filters: filter('Waiver_Kind__c', 'Hardship'),
      }),
    };
    const report = await lifecyclesOf({ ...files, ...ASSESSED });
    expect([keysOf(report), apartOf(report)]).toEqual([[STAGE], ['waiver__c.waiver_kind__c no-automation']]);
    // Where nothing moves the stage, the kind is all there is to say how far a waiver has come.
    expect(keysOf(await lifecyclesOf(files))).toEqual(['CustomField:waiver__c.waiver_kind__c']);
  });

  it('is listed where a checkbox says when it moves', async () => {
    const ticked = (box: string, stage: string): string =>
      writing([setTo('Waiver_Stage__c', stage)], {
        filterLogic: 'and',
        filters: { field: box, operator: 'EqualTo', value: { booleanValue: true } },
      });
    const box = { type: 'Checkbox', defaultValue: false };
    const one = await lifecycleOf({
      ...WAIVER,
      ...objectFiles('Waiver__c', { Is_Packed__c: box, Is_There__c: box }, { enableHistory: true }),
      [flow('Waiver_Gets_Assessed')]: ticked('Is_Packed__c', 'Under_Assessment'),
      [flow('Waiver_Is_Answered')]: ticked('Is_There__c', 'Upheld'),
    });
    expect(movesOf(one)).toEqual(['Under_Assessment', 'Upheld']);
    expect(sureEndsOf(one)).toEqual(['Under_Assessment probable', 'Upheld probable']);
  });

  it('is listed where no file says what a new record has', async () => {
    const answered = (answer: string, status: string): string =>
      writing([setTo('Status', status)], { filterLogic: 'and', filters: filter('Subject', answer) }, 'Case');
    const one = await lifecycleOf({
      ...objectFiles('Case', { Status: { type: 'Picklist', trackHistory: true } }),
      [flow('Waiver_Is_Looked_At')]: answered('For', 'Looked_Into'),
      [flow('Waiver_Is_Closed')]: answered('Against', 'Closed'),
    });
    expect(movesOf(one, 'Case.Status').sort()).toEqual(['Closed', 'Looked_Into']);
  });

  it('is listed where a start writes its first state, though every save can bring that back', async () => {
    const answered = (answer: string, stage: string): string =>
      writing([setTo('Waiver_Stage__c', stage)], { filterLogic: 'and', filters: filter('Step_Answer__c', answer) });
    const files = {
      ...LODGED,
      [flow('Waiver_Is_Answered')]: answered('For', 'Upheld'),
      [flow('Waiver_Goes_Back')]: answered('Against', 'Lodged'),
    };
    const one = await lifecycleOf({ ...files, ...ASKED });
    expect([startsOf(one), endsOf(one)]).toEqual([['screen-flow ask_for_a_waiver'], ['Waiver_Stage__c=Upheld']]);
    // Without the start, it is worked out from the answer at each save.
    expect(apartOf(await lifecyclesOf(files))).toEqual(['waiver__c.waiver_stage__c kind']);
  });

  it('is named where no record type has a move of its own', async () => {
    const report = await lifecyclesOf({
      ...WAIVER,
      ...typed('Goodwill'),
      ...typed('Hardship'),
      [flow('Ask_For_A_Waiver')]: creating([setTo('Waiver_Stage__c', 'Lodged')], 'Goodwill'),
      [flow('Ask_For_A_Courtesy')]: creating([setTo('Waiver_Stage__c', 'Waived')], 'Hardship'),
      [flow('Waiver_Nightly_Look')]: nightly(setTo('Waiver_Stage__c', 'Lodged'), {
        filterLogic: 'and',
        filters: filter('RecordType.DeveloperName', 'Goodwill'),
      }),
    });
    expect([keysOf(report), apartOf(report)]).toEqual([[], ['waiver__c.waiver_stage__c kind']]);
  });
});

describe('an end', () => {
  const pressed = (stages: readonly (readonly [name: string, stage: string, asked?: string])[]): Files =>
    Object.fromEntries(
      stages.map(([name, stage, asked]) => [
        flow(name),
        pressing(setTo('Waiver_Stage__c', stage), asked === undefined ? [] : [onStage(asked)]),
      ]),
    );

  it('is not sure where a move does not say which state it leaves', async () => {
    const doubtful = await lifecycleOf({
      ...LODGED,
      ...pressed([
        ['Assess_The_Waiver', 'Under_Assessment'],
        ['Answer_The_Waiver', 'Upheld'],
        ['Waiver_Is_Closed', 'Withdrawn'],
      ]),
    });
    expect([sureEndsOf(doubtful), doubtful.outcomesInDoubt]).toEqual([
      ['Under_Assessment probable', 'Upheld probable', 'Withdrawn probable'],
      3,
    ]);
    const sure = await lifecycleOf({
      ...LODGED,
      ...pressed([
        ['Assess_The_Waiver', 'Under_Assessment', 'Lodged'],
        ['Answer_The_Waiver', 'Upheld', 'Under_Assessment'],
      ]),
    });
    expect([sureEndsOf(sure), sure.outcomesInDoubt]).toEqual([['Upheld confirmed'], undefined]);
  });

  it('is no state that automation waits for where a move may lead on from it', async () => {
    const one = await lifecycleOf({
      ...LODGED,
      ...pressed([['Answer_The_Waiver', 'Upheld']]),
      [flow('Waiver_Is_Looked_At')]: looksAt('Under_Assessment'),
    });
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Upheld']);
  });

  const value = (fullName: string, closed: boolean): Parts => ({ fullName, closed, default: false, label: fullName });
  const values = {
    ...objectFiles('Case', { Status: { type: 'Picklist', trackHistory: true } }),
    'standardValueSets/CaseStatus.standardValueSet-meta.xml': xml('StandardValueSet', {
      sorted: false,
      standardValue: [
        { ...value('New', false), default: true },
        value('On_Hold', false),
        value('Settled', true),
        value('Dismissed', true),
      ],
    }),
  };
  const onCase = (status: string, asked: Parts = {}): string => writing([setTo('Status', status)], asked, 'Case');

  it('is one that the picklist calls closed, where it says so', async () => {
    const onUpdate = { recordTriggerType: 'Update' };
    const looks = writing(
      [setTo('Subject', 'Looked at')],
      { filterLogic: 'and', filters: filter('Status', 'On_Hold') },
      'Case',
    );
    const one = await lifecycleOf({
      ...values,
      [flow('Waiver_Is_Looked_At')]: onCase('On_Hold', {
        ...onUpdate,
        filterLogic: 'and',
        filters: filter('Subject', 'A'),
      }),
      [flow('Waiver_Is_Closed')]: onCase('Settled', {
        ...onUpdate,
        filterLogic: 'and',
        filters: filter('Subject', 'B'),
      }),
    });
    // A case on hold can be settled, for all that the flows say. People dismiss one, and no automation does.
    expect(sureEndsOf(one)).toEqual(['Settled probable', 'Dismissed probable']);
    // So it is without a path and without a move.
    const waited = await lifecycleOf({ ...values, [flow('Waiver_Is_Looked_At')]: looks });
    expect(sureEndsOf(waited)).toEqual(['Settled probable', 'Dismissed probable']);
  });

  const casePath = {
    'pathAssistants/Waiver_Path.pathAssistant-meta.xml': xml('PathAssistant', {
      active: true,
      entityName: 'Case',
      fieldName: 'Status',
      masterLabel: 'Case path',
      pathAssistantSteps: ['New', 'On_Hold', 'Settled'].map((picklistValueName) => ({
        fieldNames: 'Subject',
        info: 'Say more',
        picklistValueName,
      })),
      recordTypeName: '__MASTER__',
    }),
  };

  it('is none of a path where no file lists the values, but for a state that automation waits for', async () => {
    const none = await lifecycleOf(casePath);
    expect([none.outcomes, none.steps.length]).toEqual([[], 2]);
    const surveyed = writing(
      [setTo('Subject', 'Asked')],
      { filterLogic: 'and', filters: filter('Status', 'Dismissed') },
      'Case',
    );
    const one = await lifecycleOf({ ...casePath, [flow('Waiver_Survey')]: surveyed });
    expect(sureEndsOf(one)).toEqual(['Dismissed probable']);
    // The values of a business process are some of them, and it does not say which ones close a case.
    const some = {
      'objects/Case/businessProcesses/Waiver_Work.businessProcess-meta.xml': xml('BusinessProcess', {
        fullName: 'Waiver_Work',
        isActive: true,
        values: ['New', 'On_Hold', 'Settled'].map((fullName) => ({ fullName, default: fullName === 'New' })),
      }),
      'objects/Case/recordTypes/Goodwill.recordType-meta.xml': xml('RecordType', {
        fullName: 'Goodwill',
        active: true,
        businessProcess: 'Waiver_Work',
        label: 'Goodwill',
      }),
    };
    expect((await lifecycleOf({ ...casePath, ...some })).outcomes).toEqual([]);
    expect(sureEndsOf(await lifecycleOf({ ...casePath, ...values }))).toEqual([
      'Settled probable',
      'Dismissed probable',
    ]);
  });
});

describe('the variants', () => {
  it('are the record types that go through the lifecycle, and none of those that have another', async () => {
    const report = await lifecyclesOf({
      ...LODGED,
      ...ASSESSED,
      ...typed('Goodwill'),
      ...typed('Hardship'),
      ...typed('Courtesy'),
      [flow('Waiver_Is_Answered')]: moving('Under_Assessment', 'Upheld', {
        filters: [onStage('Under_Assessment'), filter('RecordType.DeveloperName', 'Goodwill')],
      }),
    });
    expect(
      report.processes.map(({ key, variants }) => [key.slice(STAGE.length), variants.map((one) => one.key)]),
    ).toEqual([
      ['', ['recordtype.developername=courtesy', 'recordtype.developername=hardship']],
      ['>RecordType:waiver__c.goodwill', []],
    ]);
  });

  it('are the kinds that automation for the same stage asks for', async () => {
    const ofKind = (kind: string, stage: string): string =>
      moving('Lodged', stage, { filters: [onStage('Lodged'), filter('Waiver_Kind__c', kind)] });
    const one = await lifecycleOf({
      ...LODGED,
      [flow('Waiver_Is_Answered')]: ofKind('Goodwill', 'Upheld'),
      [flow('Courtesy_Is_Answered')]: ofKind('Courtesy', 'Waived'),
    });
    expect(one.variants.map(({ selects }) => selects)).toEqual([
      { Waiver_Kind__c: 'Courtesy' },
      { Waiver_Kind__c: 'Goodwill' },
    ]);
  });
});

describe('a log', () => {
  it('is no lifecycle, where many starts share the code that writes it and no person moves it', async () => {
    const trouble = (name: string, writesMore = true): Files => ({
      ...objectFiles(
        name,
        { Trace_Status__c: { ...picklist(['Open', 'Seen', 'Closed'], true), trackHistory: true } },
        { enableHistory: true },
      ),
      ...cls(
        'WaiverTroubles',
        `public class WaiverTroubles {
  public static void keep(String text) {
    insert new ${name}(Name = text, Trace_Status__c = 'Open');
  }
}`,
      ),
      ...cls(
        'WaiverKeeper',
        `public class WaiverKeeper implements Schedulable {
  public void execute(SchedulableContext context) {
    List<${name}> all = [SELECT Id FROM ${name} WHERE Trace_Status__c = 'Open'];
    for (${name} one : all) {
      one.Trace_Status__c = 'Closed';
    }
    update all;
  }
}`,
      ),
      ...Object.fromEntries(
        ['one', 'other', 'third'].flatMap((method) =>
          Object.entries({
            [`lwc/waiver${method}/waiver${method}.js`]: `import { LightningElement } from 'lwc';
import ${method} from '@salesforce/apex/WaiverMoves.${method}';
export default class Waiver extends LightningElement {
  go() {
    ${method}();
  }
}
`,
            [`lwc/waiver${method}/waiver${method}.js-meta.xml`]: xml('LightningComponentBundle', {
              apiVersion: '65.0',
              isExposed: 'true',
            }),
          }),
        ),
      ),
      ...methods(
        ...['one', 'other', 'third'].map(
          (method) => `  @AuraEnabled public static void ${method}(Id waiverId) {
    ${writesMore ? `update new Waiver__c(Id = waiverId, Step_Answer__c = '${method}');` : ''}
    WaiverTroubles.keep('${method}');
  }`,
        ),
      ),
    });
    const kept = await lifecyclesOf({ ...LODGED, ...trouble('Waiver_Trouble__c') });
    expect([keysOf(kept), apartOf(kept)]).toEqual([[], ['waiver_trouble__c.trace_status__c kept-by-programs']]);
    // Starts that create nothing else come for that record, unless its name says that it is a log.
    const own = await lifecyclesOf(trouble('Waiver_Trouble__c', false));
    expect(keysOf(own)).toEqual(['CustomField:waiver_trouble__c.trace_status__c']);
    expect(apartOf(await lifecyclesOf(trouble('Waiver_Log__c', false)))).toEqual([
      'waiver_log__c.trace_status__c kept-by-programs',
    ]);
    // Where people move it on a screen, they work through it.
    const worked = await lifecyclesOf({
      ...LODGED,
      ...trouble('Waiver_Trouble__c'),
      [flow('Waiver_Trace_Is_Seen')]: pressing(setTo('Trace_Status__c', 'Seen'), [], 'Waiver_Trouble__c'),
    });
    expect(keysOf(worked)).toEqual(['CustomField:waiver_trouble__c.trace_status__c']);
  });
});
