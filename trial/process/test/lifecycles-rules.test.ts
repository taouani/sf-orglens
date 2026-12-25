/**
 * Rules of the finder from lifecycles that a change could break without a test of a whole life seeing it: each on the
 * least project in which the rule makes a difference.
 */
import { describe, expect, it } from 'vitest';
import type { ListedProcess } from '../src/report.ts';
import {
  ASSESSED,
  LODGED,
  ON_CREATE,
  STAGE,
  apartOf,
  board,
  cls,
  endsOf,
  lifecycleOf,
  lifecyclesOf,
  movesOf,
  moving,
  pressing,
  startsOf,
  trigger,
  writing,
  type Files,
} from './lives.ts';
import {
  PATH,
  WAIVER,
  decide,
  filter,
  flow,
  flowOn,
  keysOf,
  objectFiles,
  onStage,
  picklist,
  setTo,
  step,
  to,
} from './made.ts';

const sureEndsOf = ({ outcomes }: ListedProcess): string[] =>
  outcomes.map(({ value, tier }) => `${String(value)} ${tier}`);
/** A flow that writes a stage where the answer says so, whatever the stage was. */
const answered = (answer: string, stage: string): string =>
  writing([setTo('Waiver_Stage__c', stage)], { filterLogic: 'and', filters: filter('Step_Answer__c', answer) });
const UPHOLD = "    update new Waiver__c(Id = waiverId, Waiver_Stage__c = 'Upheld');";
/** A flow that asks for a stage, and brings a waiver nowhere. */
const LOOKED_AT = {
  [flow('Waiver_Is_Looked_At')]: writing([setTo('Step_Answer__c', 'Looked at')], {
    filterLogic: 'and',
    filters: onStage('Upheld'),
  }),
};
const upholding = (code: string): Files => ({
  ...cls(
    'WaiverMoves',
    `public with sharing class WaiverMoves {
  @AuraEnabled public static void uphold(Id waiverId) {
${code}
  }
}`,
  ),
  ...board('uphold'),
});

describe('the states of a lifecycle', () => {
  it('are left as a condition on the value before the change says', async () => {
    const one = await lifecycleOf({
      ...LODGED,
      ...ASSESSED,
      [flow('Waiver_Is_Answered')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Update', connector: to('Which_Stage') },
        {
          decisions: decide('Which_Stage', [['$Record__Prior.Waiver_Stage__c', 'Under_Assessment', 'Write_It']], null),
          recordUpdates: step('Write_It', null, {
            inputReference: '$Record',
            inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
          }),
        },
      ),
    });
    expect(sureEndsOf(one)).toEqual(['Upheld confirmed']);
  });

  it('are no first ones where what a new record sets off comes later', async () => {
    const one = await lifecycleOf({
      ...WAIVER,
      [flow('Waiver_Gets_A_Stage')]: writing([setTo('Waiver_Stage__c', 'Lodged')], ON_CREATE),
      [flow('Waiver_Is_Late')]: flowOn(
        'Waiver__c',
        {
          ...ON_CREATE,
          scheduledPaths: {
            name: 'After_Days',
            connector: to('Write_It'),
            label: 'After days',
            offsetNumber: 3,
            offsetUnit: 'Days',
            timeSource: 'RecordTriggerEvent',
          },
        },
        {
          recordUpdates: step('Write_It', null, {
            inputReference: '$Record',
            inputAssignments: setTo('Waiver_Stage__c', 'Withdrawn'),
          }),
        },
      ),
    });
    expect([startsOf(one), movesOf(one), endsOf(one)]).toEqual([
      ['record-change waiver_gets_a_stage'],
      ['Lodged', 'Withdrawn'],
      ['Waiver_Stage__c=Withdrawn'],
    ]);
  });

  it('are kinds where a new record gets one of several at once and nothing moves it on', async () => {
    const at = (answer: string, stage: string): string =>
      writing([setTo('Waiver_Stage__c', stage)], {
        ...ON_CREATE,
        filterLogic: 'and',
        filters: filter('Step_Answer__c', answer),
      });
    const files = {
      [flow('Waiver_Gets_A_Stage')]: at('For', 'Under_Assessment'),
      [flow('Waiver_Goes_Back')]: at('Against', 'Withdrawn'),
    };
    expect(apartOf(await lifecyclesOf({ ...WAIVER, ...files }))).toEqual(['waiver__c.waiver_stage__c kind']);
    // With a default it had another state before, so the save that creates it is what brings it on.
    expect(keysOf(await lifecyclesOf({ ...LODGED, ...files }))).toEqual([STAGE]);
  });

  it('are still an end where only code that nobody reads may move the record on', async () => {
    const assessed = writing([setTo('Waiver_Stage__c', 'Under_Assessment'), setTo('Step_Answer__c', 'For')], {
      filterLogic: 'and',
      filters: onStage('Lodged'),
    });
    const one = await lifecycleOf({
      ...LODGED,
      [flow('Waiver_Gets_Assessed')]: assessed,
      ...trigger(
        'WaiverTrigger',
        `trigger WaiverTrigger on Waiver__c (before update) {
  for (Waiver__c one : Trigger.new) {
    if (one.Step_Answer__c == 'For') {
      one.Waiver_Stage__c = 'Upheld';
    }
  }
}`,
      ),
    });
    expect(sureEndsOf(one)).toEqual(['Under_Assessment probable', 'Upheld probable']);
  });

  it('go round to no end where a move leads to a value that is not written out', async () => {
    const one = await lifecycleOf({
      ...LODGED,
      ...ASSESSED,
      [flow('Waiver_Goes_Back')]: moving('Under_Assessment', 'Lodged'),
      [flow('Waiver_Is_Answered')]: writing([setTo('Waiver_Stage__c', '@$Record.Step_Answer__c')], {
        filterLogic: 'and',
        filters: onStage('Lodged'),
      }),
    });
    expect(one.outcomes.map(({ value }) => value)).toEqual([null]);
  });

  it('that only people set have an end only where the last of the picklist is one of them', async () => {
    const one = await lifecycleOf({ ...LODGED, ...PATH, [flow('Waiver_Is_Closed')]: moving('Lodged', 'Withdrawn') });
    // People may waive it too. That is not the last state of the picklist, and nothing says that it ends there.
    expect(movesOf(one)).toEqual(['Under_Assessment', 'Upheld', 'Turned_Down', 'Waived', 'Withdrawn']);
    expect(endsOf(one)).toEqual(['Waiver_Stage__c=Withdrawn']);
  });
});

describe('of two state fields that the same automation moves', () => {
  const ANSWER = 'CustomField:waiver__c.waiver_answer__c';
  const files = {
    ...LODGED,
    ...objectFiles(
      'Waiver__c',
      { Waiver_Answer__c: { ...picklist(['Open', 'For', 'Against'], true), trackHistory: true } },
      { enableHistory: true },
    ),
  };
  const both = (asked: string, stage: string, answer: string): string =>
    writing([setTo('Waiver_Stage__c', stage), setTo('Waiver_Answer__c', answer)], {
      filterLogic: 'and',
      filters: filter('Waiver_Answer__c', asked),
    });

  it('the one with more values written leads, also where more asks for the other', async () => {
    const report = await lifecyclesOf({
      ...files,
      [flow('Waiver_Gets_Assessed')]: both('Open', 'Under_Assessment', 'For'),
      [flow('Waiver_Is_Answered')]: both('For', 'Upheld', 'Against'),
      [flow('Waiver_Goes_Back')]: both('Against', 'Withdrawn', 'For'),
    });
    expect([keysOf(report), apartOf(report)]).toEqual([
      [STAGE],
      ['waiver__c.waiver_answer__c moves-with-another-field'],
    ]);
  });

  it('the one with a path leads, also where more values of the other are written', async () => {
    const report = await lifecyclesOf({
      ...files,
      'pathAssistants/Waiver_Path.pathAssistant-meta.xml': PATH[
        'pathAssistants/Waiver_Path.pathAssistant-meta.xml'
      ].replace('Waiver_Stage__c', 'Waiver_Answer__c'),
      [flow('Waiver_Gets_Assessed')]: both('Open', 'Under_Assessment', 'For'),
      [flow('Waiver_Is_Answered')]: both('For', 'Upheld', 'Against'),
      [flow('Waiver_Goes_Back')]: both('Against', 'Withdrawn', 'For'),
    });
    expect([keysOf(report), apartOf(report)]).toEqual([
      [ANSWER],
      ['waiver__c.waiver_stage__c moves-with-another-field'],
    ]);
  });
});

describe('the start of a lifecycle', () => {
  it('is what gives a new record its first state, and not what the same save moves it on by', async () => {
    const one = await lifecycleOf({
      ...LODGED,
      [flow('Waiver_Gets_A_Stage')]: writing([setTo('Waiver_Stage__c', 'Lodged')], ON_CREATE),
      [flow('Waiver_Is_Answered')]: answered('For', 'Upheld'),
    });
    expect([startsOf(one), endsOf(one)]).toEqual([['record-change waiver_gets_a_stage'], ['Waiver_Stage__c=Upheld']]);
  });

  it('makes it no more than probable where it is in Apex', async () => {
    const one = await lifecycleOf({ ...LODGED, ...LOOKED_AT, ...upholding(UPHOLD) });
    // It has no link that could be less sure. Under which condition the code runs is not read.
    expect([startsOf(one), one.links, one.tier]).toEqual([['component waiverboard'], [], 'probable']);
  });
});

describe('an outcome', () => {
  it('is as sure as the surest move that leads to it', async () => {
    const asked = `    Waiver__c one = new Waiver__c(Id = waiverId);
    if (one.Step_Answer__c == 'For') {
      one.Waiver_Stage__c = 'Upheld';
    } else {
      one.Waiver_Stage__c = 'Lodged';
    }
    update one;`;
    const less = { ...LODGED, ...LOOKED_AT, ...upholding(asked) };
    expect(sureEndsOf(await lifecycleOf(less))).toEqual(['Upheld probable']);
    const pressed = pressing(setTo('Waiver_Stage__c', 'Upheld'), [onStage('Lodged')]);
    expect(sureEndsOf(await lifecycleOf({ ...less, [flow('Answer_The_Waiver')]: pressed }))).toEqual([
      'Upheld confirmed',
    ]);
  });
});
