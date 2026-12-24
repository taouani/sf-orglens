/**
 * What is inside a file of workflow rules (decision record 0243): the rules of an object and the actions they start,
 * each a component of its own that stands in the file of the object.
 */
import { foldName, parseKey } from '../core/keys.ts';
import { attributesBy, entries, flag, text, texts, type AttributeTable } from './view-table.ts';
import type { ComponentToShow, ComponentView, Facts, ShownAttributes, SnapshotContents } from './view.ts';

/** The elements of a file of workflow rules that can stand more than once in what holds them. A test holds the list. */
export const WORKFLOW_LISTS: ReadonlySet<string> = new Set([
  'actions',
  'ccEmails',
  'criteriaItems',
  'fields',
  'flowInputs',
  'recipients',
  'workflowTimeTriggers',
]);
const list = entries(WORKFLOW_LISTS);

/** The parts of a file of workflow rules: the element that holds each, which names its section, its type and its facts. */
const PARTS: Readonly<Record<string, readonly [type: string, attributes: AttributeTable]>> = {
  rules: [
    'WorkflowRule',
    {
      active: flag,
      description: text,
      triggerType: text,
      formula: text,
      booleanFilter: text,
      criteriaItems: list,
      actions: list,
      workflowTimeTriggers: list,
    },
  ],
  fieldUpdates: [
    'WorkflowFieldUpdate',
    {
      name: text,
      description: text,
      targetObject: text,
      field: text,
      operation: text,
      literalValue: text,
      formula: text,
      lookupValue: text,
      lookupValueType: text,
      reevaluateOnChange: flag,
      notifyAssignee: flag,
      protected: flag,
    },
  ],
  alerts: [
    'WorkflowAlert',
    {
      description: text,
      template: text,
      recipients: list,
      ccEmails: texts,
      senderType: text,
      senderAddress: text,
      protected: flag,
    },
  ],
  outboundMessages: [
    'WorkflowOutboundMessage',
    {
      name: text,
      description: text,
      endpointUrl: text,
      fields: texts,
      integrationUser: text,
      includeSessionId: flag,
      useDeadLetterQueue: flag,
      apiVersion: text,
      protected: flag,
    },
  ],
  tasks: [
    'WorkflowTask',
    {
      subject: text,
      description: text,
      assignedToType: text,
      assignedTo: text,
      offsetFromField: text,
      dueDateOffset: text,
      status: text,
      priority: text,
      notifyAssignee: flag,
      protected: flag,
    },
  ],
  flowActions: [
    'WorkflowFlowAction',
    { label: text, description: text, flow: text, flowInputs: list, protected: flag },
  ],
  knowledgePublishes: ['WorkflowKnowledgePublish', { label: text, description: text, action: text, protected: flag }],
  send: ['WorkflowSend', { label: text, description: text, action: text, protected: flag }],
};

/** The types with a view here: a file of workflow rules and its parts. */
export const WORKFLOW_TYPES: ReadonlyMap<string, AttributeTable> = new Map<string, AttributeTable>([
  ['Workflow', {}],
  ...Object.values(PARTS),
]);

const partAttributes = (facts: Facts, table: AttributeTable): ShownAttributes => ({
  ...attributesBy(facts, table),
  ...facts.others(WORKFLOW_LISTS),
});

/** Shows a file of workflow rules, or a rule or an action in one. */
export function viewOfWorkflow(
  { key, name, path }: ComponentToShow,
  files: readonly string[],
  facts: Facts,
  snapshot: SnapshotContents,
): ComponentView {
  const { type } = parseKey(key);
  const { line } = facts;
  const view = { file: path, line, files, notShown: null };
  facts.named(name);
  if (type !== 'Workflow') {
    return {
      ...view,
      attributes: partAttributes(facts, WORKFLOW_TYPES.get(type) ?? {}),
      sections: [],
      elements: facts.rest(),
    };
  }

  const named = (ofType: string, folded: string): string => `${ofType}:${folded}`;
  const parts = new Map(
    snapshot.partsOf(key).map((part) => {
      const { type: ofType, name: folded } = parseKey(part.key);
      return [named(ofType, folded), part.key];
    }),
  );
  const sections = Object.entries(PARTS).map(([section, [ofType, table]]) => ({
    name: section,
    items: facts.each(section).map((part) => {
      const own = part.text('fullName') ?? '';
      const partKey = named(ofType, foldName(`${name ?? ''}.${own}`));
      const known = parts.get(partKey) ?? null;
      // Of two parts of one name, the first one is the component.
      parts.delete(partKey);
      return { key: known, name: own, line: part.line, attributes: partAttributes(part, table) };
    }),
  }));
  return { ...view, attributes: { object: name }, sections, elements: facts.rest() };
}
