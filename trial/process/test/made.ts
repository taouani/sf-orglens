/**
 * Files of metadata made for a test, written as data, and a workspace with a snapshot of them.
 *
 * A value of an element is a text, a list of elements of one name, or the elements in it, in their order.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { openWorkspace } from '../../../packages/engine/src/api/workspace.ts';
import { createRepo } from '../../../packages/engine/test/helpers/git-repo.ts';
import { readFacts, type ProjectFacts } from '../src/facts/facts.ts';
import { findFromFlows } from '../src/finder/flows.ts';
import type { Manifest } from '../src/manifest.ts';
import { readReport, type ListedProcess, type ProcessReport } from '../src/report.ts';
import { openSnapshot, type StoredSnapshot } from '../src/snapshot.ts';
import { remove, temporaryFolder } from './helpers.ts';

export type Made = string | number | boolean | readonly Made[] | { readonly [name: string]: Made };

const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function elements(name: string, value: Made): string {
  if (Array.isArray(value)) return (value as readonly Made[]).map((one) => elements(name, one)).join('');
  const inside =
    typeof value === 'object'
      ? `\n${Object.entries(value)
          .map(([child, held]) => elements(child, held))
          .join('')}`
      : escaped(String(value));
  return `<${name}>${inside}</${name}>\n`;
}

/** A file of metadata with one root element. */
export const xml = (root: string, value: Readonly<Record<string, Made>>): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n${elements(root, value).replace('>', ' xmlns="http://soap.sforce.com/2006/04/metadata">')}`;

const FOLDER = 'force-app/main/default/';

/** The files of an object with its fields, by name. A field is given by what stands in its file beside its name. */
export function objectFiles(
  name: string,
  fields: Readonly<Record<string, Readonly<Record<string, Made>>>>,
  more: Readonly<Record<string, Made>> = {},
): Record<string, string> {
  const folder = `objects/${name}/`;
  return {
    ...(name.includes('__')
      ? { [`${folder}${name}.object-meta.xml`]: xml('CustomObject', { label: name, ...more }) }
      : {}),
    ...Object.fromEntries(
      Object.entries(fields).map(([field, said]) => [
        `${folder}fields/${field}.field-meta.xml`,
        xml('CustomField', { fullName: field, label: field, ...said }),
      ]),
    ),
  };
}

/** The elements of a picklist field with these values. The first can be the default. */
export const picklist = (values: readonly string[], withDefault = false): Readonly<Record<string, Made>> => ({
  type: 'Picklist',
  valueSet: {
    valueSetDefinition: {
      sorted: false,
      value: values.map((fullName, index) => ({
        fullName,
        default: withDefault && index === 0,
        label: fullName.replaceAll('_', ' '),
      })),
    },
  },
});

/** An active flow that a saved record sets off. `start` and `parts` are what its file says beside that. */
export const flowOn = (
  object: string,
  start: Readonly<Record<string, Made>>,
  parts: Readonly<Record<string, Made>> = {},
): string =>
  xml('Flow', {
    label: 'Made for a test',
    processType: 'AutoLaunchedFlow',
    status: 'Active',
    start: { object, triggerType: 'RecordAfterSave', recordTriggerType: 'CreateAndUpdate', ...start },
    ...parts,
  });

/** The elements of a condition of a flow, or of a filter where the left side is a field. */
export const filter = (field: string, value: string, operator = 'EqualTo'): Readonly<Record<string, Made>> => ({
  field,
  operator,
  value: { stringValue: value },
});
export const to = (targetReference: string): Readonly<Record<string, Made>> => ({ targetReference });

export interface MadeProject {
  readonly snapshot: StoredSnapshot;
  readonly facts: ProjectFacts;
  readonly close: () => void;
}

/** A snapshot of a project with these files, by their paths below `force-app/main/default`, with its facts. */
export async function madeProject(
  files: Readonly<Record<string, string>>,
  configuration: Manifest['configuration'] = [],
  options: Parameters<typeof readFacts>[2] = {},
): Promise<MadeProject> {
  const root = temporaryFolder();
  const repo = createRepo(join(root, 'made'));
  repo.write('sfdx-project.json', '{ "packageDirectories": [{ "path": "force-app", "default": true }] }\n');
  for (const [path, content] of Object.entries(files)) repo.write(`${FOLDER}${path}`, content);
  repo.commit();
  writeFileSync(join(root, 'orglens.toml'), 'schema_version = 1\n[sources.made]\nkind = "git"\nrepo = "made"\n');
  const workspace = await openWorkspace({ root, env: {} });
  await workspace.snapshot('made');
  const snapshot = openSnapshot(root, 'made');
  return {
    snapshot,
    facts: readFacts(snapshot, configuration, options),
    close: () => {
      snapshot.close();
      remove(root);
    },
  };
}

/** The report of the finder from flows on a project with these files, as its reader gives it back. */
export async function madeReport(
  files: Readonly<Record<string, string>>,
  configuration: Manifest['configuration'] = [],
): Promise<ProcessReport> {
  const { facts, close } = await madeProject(files, configuration, { apex: false });
  try {
    const report = findFromFlows(facts);
    const read = readReport('made', JSON.stringify(report));
    expect(read).toEqual(report);
    return read;
  } finally {
    close();
  }
}

/** The process that starts at a component, given by its name. */
export function startingAt(report: ProcessReport, name: string): ListedProcess {
  const found = report.processes.filter(({ starts }) =>
    starts.some(({ component }) => component.slice(component.indexOf(':') + 1) === name.toLowerCase()),
  );
  const [only, more] = found;
  if (only === undefined || more !== undefined) throw new Error(`${String(found.length)} processes start at ${name}.`);
  return only;
}

type Parts = Readonly<Record<string, Made>>;

/** An active flow that something else than a record starts. */
export const flowOf = (label: string, first: string, parts: Parts, processType = 'AutoLaunchedFlow'): string =>
  xml('Flow', { label, processType, status: 'Active', start: { connector: to(first) }, ...parts });
/** An active flow with screens. */
export const screenFlow = (label: string, first: string, parts: Parts): string => flowOf(label, first, parts, 'Flow');
const ways = (next: string | null): Parts => (next === null ? {} : { connector: to(next) });
/** An element of a flow that leads to the next one, or ends the flow. */
export const step = (name: string, next: string | null, parts: Parts = {}): Parts => ({
  name,
  label: name.replaceAll('_', ' '),
  ...ways(next),
  ...parts,
});
/** A field that is set to a text, or to what another resource holds where the value starts with an "@". */
export const setTo = (field: string, value: string): Parts => ({ field, value: valueOf(value) });
export const valueOf = (value: string): Parts =>
  value.startsWith('@') ? { elementReference: value.slice(1) } : { stringValue: value };
export const input = (name: string, value: string): Parts => ({ name, value: valueOf(value) });
/** A variable that a caller fills. */
export const given = (name: string, parts: Parts = {}): Parts => ({
  name,
  dataType: 'String',
  isCollection: false,
  isInput: true,
  isOutput: false,
  ...parts,
});
/** A decision with one rule for each value of a resource, and the way that is taken where none holds. */
export const decide = (
  name: string,
  tests: readonly (readonly [resource: string, value: string, next: string])[],
  otherwise: string | null,
): Parts => ({
  name,
  label: name.replaceAll('_', ' '),
  defaultConnectorLabel: 'Otherwise',
  ...(otherwise === null ? {} : { defaultConnector: to(otherwise) }),
  rules: tests.map(([resource, value, next], index) => ({
    name: `${name}_${String(index + 1)}`,
    label: value,
    conditionLogic: 'and',
    conditions: { leftValueReference: resource, operator: 'EqualTo', rightValue: valueOf(value) },
    connector: to(next),
  })),
});

/** An active approval process with one queue that answers. Its field updates are of the workflow file of the object. */
export const approval = (
  label: string,
  entry: readonly [field: string, value: string] | null,
  { submit, approve, reject }: { readonly submit?: string; readonly approve?: string; readonly reject?: string },
): string => {
  const updates = (name: string | undefined): Made =>
    name === undefined ? {} : { action: { name, type: 'FieldUpdate' } };
  return xml('ApprovalProcess', {
    active: true,
    approvalStep: {
      assignedApprover: { approver: { name: 'Waiver_Desk', type: 'queue' }, whenMultipleApprovers: 'FirstResponse' },
      label: 'Desk answers',
      name: 'Desk_Answers',
    },
    ...(entry === null
      ? {}
      : { entryCriteria: { criteriaItems: { field: entry[0], operation: 'equals', value: entry[1] } } }),
    finalApprovalActions: updates(approve),
    finalRejectionActions: updates(reject),
    initialSubmissionActions: updates(submit),
    label,
    processOrder: 1,
  });
};
/** A field update that writes a value out. */
export const fieldUpdate = (fullName: string, field: string, literalValue: string): Parts => ({
  fullName,
  field,
  literalValue,
  name: fullName.replaceAll('_', ' '),
  operation: 'Literal',
});

const STAGES = ['Lodged', 'Under_Assessment', 'Upheld', 'Turned_Down', 'Waived', 'Withdrawn'];
/** An object with a state field, which its history marks as one together with what is written or tested. */
export const WAIVER = objectFiles(
  'Waiver__c',
  {
    Waiver_Stage__c: { ...picklist(STAGES), trackHistory: true },
    Waiver_Kind__c: picklist(['Goodwill', 'Hardship', 'Courtesy']),
    Step_Answer__c: { type: 'Text', length: 80 },
  },
  { enableHistory: true },
);
/** A path alone makes the stage a state field, whatever else speaks for it. */
export const PATH = {
  'pathAssistants/Waiver_Path.pathAssistant-meta.xml': xml('PathAssistant', {
    active: true,
    entityName: 'Waiver__c',
    fieldName: 'Waiver_Stage__c',
    masterLabel: 'Waiver path',
    recordTypeName: '__MASTER__',
  }),
};
export const flow = (name: string): string => `flows/${name}.flow-meta.xml`;
export const onStage = (stage: string): ReturnType<typeof filter> => filter('Waiver_Stage__c', stage);

export const keysOf = ({ processes }: ProcessReport): string[] => processes.map(({ key }) => key);
export const valuesOf = ({ outcomes }: ListedProcess): (string | null)[] => outcomes.map(({ value }) => value).sort();
export const stepsOf = ({ steps }: ListedProcess): string[] =>
  steps.map(({ kind, key }) => `${kind} ${key.slice(key.indexOf(':') + 1).replace('#element:', '.')}`);
export const nameOf = ({ component }: { component: string }): string => component.slice(component.indexOf(':') + 1);
