/**
 * What approval processes do: which records can enter one, who answers at each step, and what each answer sets.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { StoredComponent } from '../snapshot.ts';
import { ALWAYS, all, type Condition, type Known } from './conditions.ts';
import { keyOf, type Effect, type FieldWrite, type Place } from './model.ts';
import type { Part } from './part.ts';
import {
  actionsIn,
  criteriaIn,
  effectsOfActions,
  knownWhere,
  type ActionFacts,
  type StartedAction,
} from './workflows.ts';

/** Somebody who answers, by the type the file gives: `queue`, `userHierarchyField`, `adhoc`. */
interface Approver {
  readonly type: string;
  /** The queue, or the field that names the user. `null` for one user, whose name has no place in a report. */
  readonly name: string | null;
}

interface ApprovalStep {
  readonly name: string;
  readonly label: string | null;
  readonly condition: Condition;
  /** What happens to a record that does not meet the condition: `ApproveRecord`, `RejectRecord`, `GotoNextStep`. */
  readonly otherwise: string | null;
  readonly approvers: readonly Approver[];
  /** Whether every one of several approvers has to agree. */
  readonly unanimous: boolean;
  /** Whether a rejection leads back to the step before, and not to the end. */
  readonly goesBack: boolean;
  readonly place: Place;
}

/** What happens when somebody submits, answers or takes back. */
interface ApprovalMoment {
  readonly on: 'submit' | 'approve' | 'reject' | 'recall';
  /** The name of the step, for the answer to one step. `null` for the submit, and for what ends the process. */
  readonly step: string | null;
  readonly actions: readonly StartedAction[];
  readonly place: Place;
}

export interface ApprovalFacts {
  readonly key: ComponentKey;
  readonly name: string;
  readonly label: string | null;
  readonly active: boolean;
  readonly object: ComponentKey;
  /** Its place among the processes of the object. */
  readonly order: number | null;
  readonly entry: Condition;
  /** Who may submit a record, by the types of the file, such as `owner`. */
  readonly submitters: readonly string[];
  readonly steps: readonly ApprovalStep[];
  readonly moments: readonly ApprovalMoment[];
  readonly place: Place;
}

/** What a process says of its mails, its pages and its looks. */
const OF_THE_LOOKS = [
  'fullName',
  'allowRecall',
  'approvalPageFields',
  'description',
  'emailTemplate',
  'enableMobileDeviceAccess',
  'finalApprovalRecordLock',
  'finalRejectionRecordLock',
  'postTemplate',
  'recordEditability',
  'showApprovalHistory',
];

export function readApproval(part: Part, { key, name, path }: StoredComponent): ApprovalFacts | null {
  part.aside(OF_THE_LOOKS);
  const dot = name.indexOf('.');
  const objectName = name.slice(0, dot);
  const object = keyOf('CustomObject', objectName);
  if (dot === -1 || object === null) return null;
  const folded = foldName(objectName);
  const at = (line: number): Place => ({ component: key, path: path ?? '', line });
  const moments: ApprovalMoment[] = [];
  const happens = (of: Part, element: string, on: ApprovalMoment['on'], step: string | null): void => {
    const group = of.part(element);
    if (group !== null)
      moments.push({ on, step, actions: actionsIn(group, 'action', objectName, false), place: at(group.line) });
  };
  const criteria = (of: Part): Condition => {
    const group = of.part('entryCriteria');
    return group === null ? ALWAYS : criteriaIn(group, folded);
  };

  // The hierarchy field is the one that approvers of that type are read from.
  const next = part.part('nextAutomatedApprover');
  next?.aside(['useApproverFieldOfRecordOwner']);
  const hierarchy = next?.text('userHierarchyField') ?? null;
  const entry = criteria(part);
  happens(part, 'initialSubmissionActions', 'submit', null);
  const steps = part.parts('approvalStep').map((step): ApprovalStep => {
    step.aside(['allowDelegate', 'description']);
    const called = step.text('name') ?? '';
    const assigned = step.part('assignedApprover');
    happens(step, 'approvalActions', 'approve', called);
    happens(step, 'rejectionActions', 'reject', called);
    return {
      name: called,
      label: step.text('label'),
      condition: criteria(step),
      otherwise: step.text('ifCriteriaNotMet'),
      approvers: (assigned?.parts('approver') ?? []).map((one) => {
        const type = one.text('type') ?? '';
        const who = one.text('name');
        return { type, name: type === 'user' ? null : (who ?? (type === 'userHierarchyField' ? hierarchy : null)) };
      }),
      unanimous: assigned?.text('whenMultipleApprovers') === 'Unanimous',
      goesBack: step.part('rejectBehavior')?.text('type') === 'BackToPrevious',
      place: at(step.line),
    };
  });
  happens(part, 'finalApprovalActions', 'approve', null);
  happens(part, 'finalRejectionActions', 'reject', null);
  happens(part, 'recallActions', 'recall', null);
  return {
    key,
    name: name.slice(dot + 1),
    label: part.text('label'),
    active: part.flag('active') === true,
    object,
    order: part.number('processOrder'),
    entry,
    submitters: part.parts('allowedSubmitters').flatMap((one) => {
      // A user, a role or a group can be named beside the type. The type says what a process needs.
      one.aside(['submitter']);
      return one.text('type') ?? [];
    }),
    steps,
    moments,
    place: at(part.line),
  };
}

/** What the fields can hold after some writes. `sure` says whether these are made on every way. */
function after(known: ReadonlyMap<string, Known>, writes: readonly FieldWrite[], sure: boolean): Map<string, Known> {
  const next = new Map(known);
  for (const { path, values } of writes) {
    const field = foldName(path);
    const before = known.get(field);
    const written = values.flatMap((one) => (one.is === 'literal' ? [one.text] : one.is === 'empty' ? [null] : []));
    if (written.length < values.length || (!sure && before === undefined)) next.delete(field);
    else next.set(field, [...new Set([...(sure ? [] : (before ?? [])), ...written])]);
  }
  return next;
}

/** An effect of an approval process, with the moment it belongs to. */
export interface ApprovalEffect extends Effect {
  readonly moment: ApprovalMoment;
}

/**
 * What an approval process sets, moment by moment. Each effect knows what the fields held before it, from the entry
 * criteria and from what the process set until then. A record is locked while it waits for an answer, unless somebody
 * unlocks it, so nothing else is taken to change it.
 */
export function effectsOfApproval(
  { key, entry, steps, moments }: ApprovalFacts,
  actionOf: (key: ComponentKey) => ActionFacts | null,
): ApprovalEffect[] {
  const writesOf = ({ actions }: ApprovalMoment): FieldWrite[] =>
    actions.flatMap((one) => {
      const update = one.key === null ? null : actionOf(one.key)?.update;
      return update == null || update.onParent || update.write === null ? [] : [update.write];
    });
  const of = (on: ApprovalMoment['on'], step: string | null): ApprovalMoment | undefined =>
    moments.find((one) => one.on === on && one.step === step);
  const reached = new Map<ApprovalMoment, { known: ReadonlyMap<string, Known>; when: Condition }>();
  const come = (moment: ApprovalMoment | undefined, known: ReadonlyMap<string, Known>, when: Condition): void => {
    if (moment !== undefined) reached.set(moment, { known, when });
  };

  const submitted = of('submit', null);
  let known: ReadonlyMap<string, Known> = knownWhere(entry);
  come(submitted, known, entry);
  if (submitted !== undefined) known = after(known, writesOf(submitted), true);
  /** What the fields can hold when somebody rejects or takes back, which can happen at any step. */
  let any = known;
  let rejected: ReadonlyMap<string, Known> | null = null;
  /** The same of a record that a step approves without an answer. */
  let approved: ReadonlyMap<string, Known> | null = null;
  const either = (one: ReadonlyMap<string, Known>, other: ReadonlyMap<string, Known>): ReadonlyMap<string, Known> =>
    new Map(
      [...one].flatMap(([field, values]) => {
        const more = other.get(field);
        return more === undefined ? [] : [[field, [...new Set([...values, ...more])]] as const];
      }),
    );
  for (const step of steps) {
    const when = all([entry, step.condition]);
    const hasCondition = step.condition.is !== 'all' || step.condition.of.length > 0;
    // A record that does not meet the condition can end here, with what it held when it came to the step.
    const rejectsAtOnce = hasCondition && step.otherwise === 'RejectRecord';
    const approvesAtOnce = hasCondition && step.otherwise === 'ApproveRecord';
    if (rejectsAtOnce) rejected = rejected === null ? known : either(rejected, known);
    if (approvesAtOnce) approved = approved === null ? known : either(approved, known);
    const rejects = of('reject', step.name);
    come(rejects, known, when);
    const left = rejects === undefined ? known : after(known, writesOf(rejects), true);
    if (step.goesBack) any = either(any, left);
    else rejected = rejected === null ? left : either(rejected, left);
    const approves = of('approve', step.name);
    come(approves, known, when);
    // A step with a condition can be passed over, but where a record that does not meet it goes no further.
    const always = !hasCondition || rejectsAtOnce || approvesAtOnce;
    if (approves !== undefined) known = after(known, writesOf(approves), always);
    any = either(any, known);
  }
  come(of('approve', null), approved === null ? known : either(known, approved), entry);
  come(of('reject', null), rejected ?? known, entry);
  come(of('recall', null), any, entry);

  return moments.flatMap((moment) => {
    const at = reached.get(moment);
    if (at === undefined) return [];
    const { on, place } = moment;
    // The answer comes some time after the submit.
    const of = {
      from: key,
      place,
      by: 'approval-process',
      events: ['update'],
      when: at.when,
      later: on !== 'submit',
    } as const;
    return effectsOfActions(moment.actions, actionOf, of, at.known).map((effect) => ({ ...effect, moment }));
  });
}
