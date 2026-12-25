/**
 * Where a component of a snapshot stands: its files, and its element in the file that defines it (decision record 0243).
 */
import { foldName } from '../core/keys.ts';
import { FLOW_START, NO_ELEMENTS } from '../extraction/flows.ts';
import { textOf } from '../extraction/values.ts';
import { childOf, childrenOf, type XmlDocument, type XmlElement } from '../extraction/xml.ts';
import { PARTS } from './defaults.ts';
import { namesIn, type SnapshotFiles } from './view.ts';

/**
 * The components that stand inside the file of a component of another type, beside those of `PARTS`: the name of the
 * element that holds each, by the type of the file. A test holds the two against the Salesforce library.
 */
export const OTHER_PARTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  AIScoringModelDefinition: { aiScoringModelDefVersions: 'AIScoringModelDefVersion' },
  AssignmentRules: { assignmentRule: 'AssignmentRule' },
  AutoResponseRules: { autoResponseRule: 'AutoResponseRule' },
  CustomObjectTranslation: { fields: 'CustomFieldTranslation' },
  EscalationRules: { escalationRule: 'EscalationRule' },
  MatchingRules: { matchingRules: 'MatchingRule' },
  SharingRules: {
    sharingCriteriaRules: 'SharingCriteriaRule',
    sharingGuestRules: 'SharingGuestRule',
    sharingOwnerRules: 'SharingOwnerRule',
    sharingTerritoryRules: 'SharingTerritoryRule',
  },
  Workflow: {
    flowActions: 'WorkflowFlowAction',
    knowledgePublishes: 'WorkflowKnowledgePublish',
    send: 'WorkflowSend',
  },
};

/**
 * The types whose component is a folder with every file in it: those the Salesforce library reads as bundles, and the
 * content of an enhanced site. A test holds them against the library.
 */
export const BUNDLES: ReadonlySet<string> = new Set([
  'AiAgentDefinitionVersion',
  'AiAuthoringBundle',
  'AppFrameworkTemplateBundle',
  'AuraDefinitionBundle',
  'ComputeApp',
  'ContentTypeBundle',
  'DigitalExperience',
  'ExperiencePropertyTypeBundle',
  'GenAiFunction',
  'GenAiPlannerBundle',
  'IntegArtifactDef',
  'LightningComponentBundle',
  'LightningTypeBundle',
  'UIBundle',
  'UiWidgetBundle',
  'WaveTemplateBundle',
]);

/** The types whose content stands beside the file of metadata under the same name with any ending, or in a folder. */
export const MIXED_CONTENT: ReadonlySet<string> = new Set(['Document', 'ExperienceBundle', 'StaticResource']);

const META = '-meta.xml';
const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('/') + 1);

/**
 * The files of a component, sorted, from the file that defines it. A part of another component has the file it stands
 * in.
 */
export function filesOf(
  type: string,
  name: string,
  path: string,
  { below }: Pick<SnapshotFiles, 'below'>,
): readonly string[] {
  const folder = folderOf(path);
  if (BUNDLES.has(type)) {
    // The folder of the bundle has its name. The file that defines it can lie in a folder of the bundle. A bundle that
    // an org hands out as one file lies in no such folder.
    const wanted = foldName(name.slice(name.lastIndexOf('/') + 1));
    const words = folder.split('/').slice(0, -1);
    const at = words.map(foldName).lastIndexOf(wanted);
    if (at !== -1) return below(`${words.slice(0, at + 1).join('/')}/`);
  }
  if (MIXED_CONTENT.has(type)) {
    const file = path.slice(folder.length);
    const written = file.endsWith(META) ? file.slice(0, -META.length) : file;
    const dot = written.lastIndexOf('.');
    const stem = `${folder}${dot === -1 ? written : written.slice(0, dot)}`;
    return below(folder).filter(
      (one) => one === path || one.startsWith(`${stem}/`) || (one.startsWith(`${stem}.`) && folderOf(one) === folder),
    );
  }
  if (!path.endsWith(META)) return [path];
  const content = path.slice(0, -META.length);
  return below(folder).filter((one) => one === path || one === content);
}

/** Finds the element of a component in a file by its type and its name. `null` where the file does not hold it. */
export type FindEntry = (type: string, name: string) => XmlElement | null;

/**
 * How the element of a component is found in the file that defines it: the root of a file of its own, or the entry of a
 * part in the file of another component, such as a label. The entries of a type are gone through once, since the file of
 * an object can hold thousands.
 */
export function entriesOf({ root }: XmlDocument): FindEntry {
  const parts = { ...PARTS[root.local], ...OTHER_PARTS[root.local] };
  const byType = new Map<string, ReadonlyMap<string, XmlElement>>();
  const named = (entry: XmlElement): string => textOf(childOf(entry, 'fullName') ?? childOf(entry, 'name')) ?? '';
  return (type, name) => {
    if (root.local === type) return root;
    let entries = byType.get(type);
    if (entries === undefined) {
      const holding = Object.keys(parts).filter((element) => parts[element] === type);
      // The first entry of a name is the one that is read.
      const all = holding.flatMap((element) => childrenOf(root, element)).reverse();
      // A file whose root element is of another name than its type, such as that of a folder, is the component as a whole.
      if (holding.length === 0) return root;
      entries = new Map(all.map((entry) => [named(entry), entry]));
      byType.set(type, entries);
    }
    const [first, second] = namesIn(name).map((one) => entries.get(one));
    if (first === undefined || second === undefined) return first ?? second ?? null;
    return first.start < second.start ? first : second;
  };
}

/** The element of a flow that an element or a resource of it is, by the name its key has. */
export function elementInFlow(root: XmlElement, folded: string): XmlElement | null {
  if (folded === FLOW_START) return childOf(root, 'start');
  return (
    root.children.find(
      (child) => !NO_ELEMENTS.has(child.local) && foldName(textOf(childOf(child, 'name')) ?? '') === folded,
    ) ?? null
  );
}
