/**
 * The findings of the review of the facts, each on a small project made for it: what a flow leaves in a record, and
 * which listener a record sets off then.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { linksFrom } from '../src/facts/facts.ts';
import type { FlowFacts } from '../src/facts/flows.ts';
import { linksOfSubmit } from '../src/facts/links.ts';
import { filter, flowOn, madeProject, objectFiles, picklist, to, xml, type Made, type MadeProject } from './made.ts';

type Parts = Readonly<Record<string, Made>>;

const OBJECT = 'Dispute__c';
const STATUS = 'Dispute_Status__c';
const KIND = 'Dispute_Kind__c';

const text = (stringValue: string): Parts => ({ stringValue });
const named = (elementReference: string): Parts => ({ elementReference });
const sets = (field: string, value: Parts | string): Parts => ({
  field,
  value: typeof value === 'string' ? text(value) : value,
});
const assigns = (assignToReference: string, value: Parts | string, operator = 'Assign'): Parts => ({
  assignToReference,
  operator,
  value: typeof value === 'string' ? text(value) : value,
});
const step = (name: string, next: string | null, parts: Parts = {}): Parts => ({
  name,
  label: name.replaceAll('_', ' '),
  ...(next === null ? {} : { connector: to(next) }),
  ...parts,
});
/** A flow that nothing sets off. */
const flowOf = (first: string, parts: Parts): string =>
  xml('Flow', {
    label: 'Made for a test',
    processType: 'AutoLaunchedFlow',
    status: 'Active',
    start: { connector: to(first) },
    ...parts,
  });
/** A flow on a dispute that only listens, for the values of some fields. */
const hears = (fields: Readonly<Record<string, string>>, start: Parts = {}): string =>
  flowOn(OBJECT, {
    filterLogic: 'and',
    filters: Object.entries(fields).map(([field, value]) => filter(field, value)),
    ...start,
  });
/** A flow that sets fields of the record before it is stored, in steps of the name `Set_1` and so on. */
const setsBefore = (start: Parts, steps: readonly Parts[], more: Parts = {}): string =>
  flowOn(
    OBJECT,
    { triggerType: 'RecordBeforeSave', connector: to('Set_1'), ...start },
    {
      assignments: steps.map((assignmentItems, index) =>
        step(`Set_${String(index + 1)}`, index + 1 < steps.length ? `Set_${String(index + 2)}` : null, {
          assignmentItems,
        }),
      ),
      ...more,
    },
  );
const variable = (name: string, parts: Parts = {}): Parts => ({
  name,
  dataType: 'SObject',
  isCollection: false,
  isInput: false,
  isOutput: false,
  objectType: OBJECT,
  ...parts,
});
const rule = (fullName: string, criteria: Parts, triggerType = 'onAllChanges'): Parts => ({
  fullName,
  active: true,
  ...criteria,
  triggerType,
});
const criterion = (field: string, value: string, operation = 'equals'): Parts => ({
  criteriaItems: { field: `${OBJECT}.${field}`, operation, value },
});
const approval = (label: string, entry: Parts, processOrder: number): string =>
  xml('ApprovalProcess', {
    active: true,
    allowedSubmitters: { type: 'owner' },
    approvalStep: { assignedApprover: { approver: { type: 'adhoc' } }, label: 'Desk Looks', name: 'Desk_Looks' },
    entryCriteria: entry,
    label,
    processOrder,
  });

const FILES: Record<string, string> = {
  ...objectFiles(OBJECT, {
    [STATUS]: picklist(['Lodged', 'Under_Assessment', 'Upheld', 'Withdrawn', 'Settled']),
    [KIND]: picklist(['Goodwill', 'Hardship']),
    Dispute_Due__c: { type: 'Date' },
    Dispute_Share__c: { type: 'Percent', precision: 5, scale: 2 },
    Dispute_Note__c: { type: 'Text', length: 255 },
  }),

  // Dates, percentages and the empty text.
  'flows/Open_With_Day.flow-meta.xml': flowOf('Open_With_Day', {
    recordCreates: step('Open_With_Day', null, {
      object: OBJECT,
      inputAssignments: [
        sets('Dispute_Due__c', { dateValue: '2027-01-31' }),
        sets('Dispute_Share__c', { numberValue: 10 }),
      ],
    }),
  }),
  'flows/Hears_Day.flow-meta.xml': flowOn(OBJECT, {
    filters: { field: 'Dispute_Due__c', operator: 'EqualTo', value: { dateValue: '2027-01-31' } },
  }),
  'flows/Hears_Other_Day.flow-meta.xml': flowOn(OBJECT, {
    filters: { field: 'Dispute_Due__c', operator: 'EqualTo', value: { dateValue: '2027-02-01' } },
  }),
  'flows/Hears_No_Note.flow-meta.xml': flowOn(OBJECT, {
    filters: { field: 'Dispute_Note__c', operator: 'EqualTo', value: named('$GlobalConstant.EmptyString') },
  }),
  'flows/Hears_A_Note.flow-meta.xml': flowOn(OBJECT, {
    filters: { field: 'Dispute_Note__c', operator: 'NotEqualTo', value: named('$GlobalConstant.EmptyString') },
  }),
  'workflows/Dispute__c.workflow-meta.xml': xml('Workflow', {
    rules: [
      rule('Due_Rule', criterion('Dispute_Due__c', '1/31/2027')),
      rule('Due_Today', criterion('Dispute_Due__c', 'TODAY')),
      rule('Share_Rule', { formula: 'Dispute_Share__c = 0.1' }),
      rule('Share_As_Written', criterion('Dispute_Share__c', '10')),
      rule('Share_Is_Other', criterion('Dispute_Share__c', '20')),
    ],
  }),
};

let made: MadeProject;
beforeAll(async () => {
  made = await madeProject(FILES);
}, 60_000);
afterAll(() => {
  made.close();
});

const flow = (name: string): FlowFacts => {
  const found = made.facts.flows.get(`Flow:${name.toLowerCase()}` as ComponentKey);
  if (found === undefined) throw new Error(`There is no flow ${name}.`);
  return found;
};
/** What the effects of a flow, or of one step of it, set off: each listener with the tier of the link. */
function setsOff(name: string, element = ''): Record<string, string> {
  const from = `Flow:${name.toLowerCase()}#element:${element.toLowerCase()}`;
  const effects = flow(name).effects.filter((one) => one.from.startsWith(from));
  if (effects.length === 0) throw new Error(`${from} has no effect.`);
  return Object.fromEntries(
    effects.flatMap((one) =>
      linksFrom(made.facts, one).map((link) => [link.to.component.replace(/^.*[:.]/, ''), link.tier]),
    ),
  );
}
/** The approval processes that the submits of a flow lead into, each with the tier of the link. */
function submitsTo(name: string): Record<string, string> {
  const processes = [...made.facts.approvals.values()];
  return Object.fromEntries(
    flow(name).submits.flatMap((one) =>
      linksOfSubmit(one, processes, made.facts.objects).map((link) => [link.to.name, link.tier]),
    ),
  );
}
const only = (links: Record<string, string>, names: readonly string[]): Record<string, string> =>
  Object.fromEntries(Object.entries(links).filter(([name]) => names.includes(name)));

describe('values that are not what they look like', () => {
  it('compares days of the ISO form, and leaves a day in another form open', () => {
    expect(only(setsOff('Open_With_Day'), ['hears_day', 'hears_other_day', 'due_rule', 'due_today'])).toEqual({
      hears_day: 'confirmed',
      due_rule: 'probable',
      due_today: 'probable',
    });
  });

  it('leaves the number of a formula open against a percentage', () => {
    expect(only(setsOff('Open_With_Day'), ['share_rule', 'share_as_written', 'share_is_other'])).toEqual({
      share_rule: 'probable',
      share_as_written: 'confirmed',
    });
  });

  it('leaves a test for the empty text open on a field that was not set', () => {
    expect(only(setsOff('Open_With_Day'), ['hears_no_note', 'hears_a_note'])).toEqual({
      hears_no_note: 'probable',
      hears_a_note: 'probable',
    });
  });
});

export { approval, assigns, hears, setsBefore, submitsTo, variable };
