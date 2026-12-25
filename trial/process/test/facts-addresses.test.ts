/**
 * No fact holds a text in the form of a user name or a mail address, wherever a file writes one: a report may name no
 * person. Every address here is made up and of the domain `.example`, which nobody can have.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { linksFrom } from '../src/facts/facts.ts';
import { literal, notKnown, withoutAddresses } from '../src/facts/values.ts';
import { remove, temporaryFolder } from './helpers.ts';
import {
  approval,
  decide,
  fieldUpdate,
  filter,
  flow,
  flowOf,
  flowOn,
  input,
  madeProject,
  objectFiles,
  picklist,
  setTo,
  step,
  xml,
  type MadeProject,
} from './made.ts';

const DESK = 'waiver.desk@lodge.example';
const LEAD = 'billing-lead@lodge.example';
const MAIL = 'Desk_Mail__c';
const ASKS_FOR = `Waiver__c.${MAIL}`;

const FILES = {
  ...objectFiles('Waiver__c', {
    [MAIL]: { type: 'Text', length: 80, defaultValue: `"${DESK}"`, label: `Asks ${DESK}` },
    Waiver_Kind__c: picklist(['Goodwill', DESK]),
  }),
  // A record type writes a value with its characters encoded.
  'objects/Waiver__c/recordTypes/Hardship.recordType-meta.xml': xml('RecordType', {
    fullName: 'Hardship',
    active: true,
    label: 'Hardship',
    picklistValues: { picklist: 'Waiver_Kind__c', values: { fullName: encodeURIComponent(DESK), default: true } },
  }),
  [flow('Tells_The_Desk')]: flowOf(`Tells ${DESK}`, 'Which_Desk', {
    decisions: decide('Which_Desk', [['Desk', DESK, 'Lodge_It']], null),
    recordCreates: step('Lodge_It', 'Tell_Them', { inputAssignments: setTo(MAIL, DESK), object: 'Waiver__c' }),
    actionCalls: {
      ...step('Tell_Them', null, {
        actionName: 'emailSimple',
        actionType: 'emailSimple',
        inputParameters: [input('emailAddresses', DESK), input('emailBody', `Ask ${LEAD}, or "{!Desk}".`)],
      }),
      label: `Tell ${DESK}`,
    },
    formulas: { name: 'Is_It', dataType: 'Boolean', expression: `{!Desk} = "${DESK}"` },
    variables: { name: 'Desk', dataType: 'String', isInput: true, isOutput: false, value: { stringValue: DESK } },
  }),
  [flow('Hears_The_Lead')]: flowOn('Waiver__c', { filterLogic: 'and', filters: filter(MAIL, LEAD) }),
  [flow('Hears_Goodwill')]: flowOn('Waiver__c', { filterLogic: 'and', filters: filter(MAIL, 'Goodwill') }),
  'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
    fieldUpdates: [
      fieldUpdate('Set_The_Desk', MAIL, DESK),
      {
        ...fieldUpdate('Set_By_Formula', MAIL, ''),
        operation: 'Formula',
        formula: `IF(ISNEW(), "${DESK}", "${LEAD}")`,
      },
    ],
    rules: [
      {
        fullName: 'Rule_On_Desk',
        active: true,
        actions: { name: 'Set_The_Desk', type: 'FieldUpdate' },
        criteriaItems: { field: ASKS_FOR, operation: 'equals', value: `${DESK},${LEAD}` },
        triggerType: 'onAllChanges',
      },
      {
        fullName: 'Rule_By_Formula',
        active: true,
        actions: { name: 'Set_By_Formula', type: 'FieldUpdate' },
        formula: `AND(${MAIL} = "${DESK}", $User.Username <> "${LEAD}")`,
        triggerType: 'onAllChanges',
      },
    ],
  }),
  'approvalProcesses/Waiver__c.Waiver_Steps.approvalProcess-meta.xml': approval('Steps', [ASKS_FOR, DESK], {}),
  'classes/Waiver_Sweep.cls': `public class Waiver_Sweep {
  @AuraEnabled public static void run() {
    insert new Waiver__c(${MAIL} = '${DESK}');
  }
}`,
  'classes/Waiver_Sweep.cls-meta.xml': xml('ApexClass', { apiVersion: '62.0', status: 'Active' }),
};

/** Everything a fact holds, also in a map or a set. */
const everythingIn = (value: unknown): string =>
  JSON.stringify(value, (_name, held: unknown) =>
    held instanceof Map
      ? [...(held as Map<unknown, unknown>)]
      : held instanceof Set
        ? [...(held as Set<unknown>)]
        : held,
  );

let made: MadeProject;
let folder: string;

beforeAll(async () => {
  folder = temporaryFolder();
  const rows = join(folder, 'rules.csv');
  writeFileSync(rows, `Id,Name,Approver_Role__c\nRULE-1,Goodwill,${LEAD}\n`);
  made = await madeProject(FILES, [{ object: 'Waiver_Rule__c', export: rows, selects: [] }]);
}, 60_000);
afterAll(() => {
  made.close();
  remove(folder);
});

describe('an address', () => {
  it('is left out of every fact', () => {
    const { facts } = made;
    const fields = facts.objects.fieldsWithFiles();
    const rows = facts.exports.of('CustomObject:waiver_rule__c' as ComponentKey)?.rows;
    const parts = { ...facts, objects: [facts.objects.recordTypes, fields], exports: rows };
    for (const [name, part] of Object.entries(parts)) expect(everythingIn(part), name).not.toMatch(/\.example/);
    // Each kind of fact had one: the test would say nothing of a file that no reader read.
    const { flows, rules, approvals, actions, apex, effects, listeners } = parts;
    for (const [name, part] of Object.entries({
      flows,
      rules,
      approvals,
      actions,
      apex,
      effects,
      listeners,
      fields,
      recordTypes: facts.objects.recordTypes,
      rows,
    }))
      expect(everythingIn(part), name).toContain('[@address]');
  });

  it('leaves each condition open that asks for the field it is written to', () => {
    const { effects } = made.facts;
    const lodged = effects.find(({ place }) => place.component === 'Flow:tells_the_desk#element:lodge_it');
    if (lodged === undefined) throw new Error('The flow creates no waiver.');
    const links = linksFrom(made.facts, lodged).filter(({ to: { by } }) => by === 'flow');
    expect(links.map(({ to: { component }, tier, open }) => [component, tier, open])).toEqual([
      ['Flow:hears_goodwill', 'probable', [`${MAIL} EqualTo Goodwill`]],
      ['Flow:hears_the_lead', 'probable', [`${MAIL} EqualTo [@address]`]],
    ]);
  });

  it('is told from any other text with an "@"', () => {
    expect(literal(DESK)).toEqual(notKnown('[@address]'));
    expect(notKnown(`Ask ${DESK}.`)).toEqual({ is: 'not-known', text: 'Ask [@address].' });
    for (const text of ['@Waiver_Desk', 'Lodge @ 9.30', 'desk@lodge', 'Goodwill']) {
      expect(withoutAddresses(text)).toBe(text);
      expect(literal(text)).toEqual({ is: 'literal', text });
    }
  });
});
