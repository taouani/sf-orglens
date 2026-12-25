/**
 * What is inside a file of workflow rules (decision record 0243): the rules of an object and the actions they start,
 * each a component of its own. It stands in the file of the object, or in a file of its own in a project that asks for
 * that with `decomposeWorkflowBeta`.
 */
import { foldName, parseKey } from '../core/keys.ts';
import { attributesBy, entries, flag, text, texts, type AttributeTable } from './view-table.ts';
import {
  partsNotRead,
  type ComponentToShow,
  type ComponentView,
  type Facts,
  type OpenComponent,
  type ShownAttributes,
  type ShownItem,
  type SnapshotContents,
  type UnreadPart,
} from './view.ts';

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

const partAttributes = (facts: Facts, table: AttributeTable): ShownAttributes =>
  facts.withRest(attributesBy(facts, table), { lists: WORKFLOW_LISTS });

/** Shows a file of workflow rules, or a rule or an action in one. */
export function viewOfWorkflow(
  { key, name, path }: ComponentToShow,
  files: readonly string[],
  facts: Facts,
  snapshot: SnapshotContents,
  open: OpenComponent,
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

  // The parts by their type and the name in their key.
  const parts = new Map(
    snapshot.partsOf(key).map((part) => {
      const { type: ofType, name: folded } = parseKey(part.key);
      return [`${ofType}:${folded}`, part];
    }),
  );
  const failed: UnreadPart[] = [];
  const sections = Object.entries(PARTS).map(([section, [ofType, table]]) => {
    const items: ShownItem[] = [];
    for (const entry of facts.each(section)) {
      // The name is read as the analysis reads it, so that the entry is the component the snapshot holds.
      const own = entry.raw('fullName') ?? '';
      const named = `${ofType}:${foldName(`${name ?? ''}.${own}`)}`;
      const part = parts.get(named);
      // A part that is read in a file of its own stays with what this file says.
      if (part !== undefined && part.path !== path) continue;
      // Of two entries of one name, the first one is the component.
      parts.delete(named);
      entry.text('fullName');
      items.push({ key: part?.key ?? null, name: own, line: entry.line, attributes: partAttributes(entry, table) });
    }
    for (const part of parts.values()) {
      if (parseKey(part.key).type !== ofType || part.path === path) continue;
      const own = (part.name ?? parseKey(part.key).name).replace(/^[^.]*\./, '');
      // Of a part without a file, something in the snapshot names it, and nothing else is known.
      const said = part.path === null ? null : open(part);
      const read = said !== null && 'facts' in said ? said.facts : null;
      if (said !== null && 'notShown' in said) failed.push({ name: own, message: said.notShown.message });
      read?.named(part.name);
      items.push({
        key: part.key,
        name: own,
        line: null,
        attributes: read === null ? {} : partAttributes(read, table),
      });
    }
    return { name: section, items };
  });
  return { ...view, notShown: partsNotRead(failed), attributes: { object: name }, sections, elements: facts.rest() };
}
