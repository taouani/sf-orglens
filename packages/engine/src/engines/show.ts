/**
 * What is inside a component of a snapshot (decision record 0243).
 *
 * The files a snapshot holds are read when they are asked for, with the readers of the analysis, so nothing of this is
 * stored and a snapshot of any version can be shown. This module finds the element of a component in its file
 * (`view-files.ts`) and hands it to the view of its type. A type without a view of its own is shown by the elements of
 * its file, and so is what the view of a type does not name.
 */
import { parseKey } from '../core/keys.ts';
import type { ApexReader } from '../extraction/apex-syntax.ts';
import type { XmlDocument } from '../extraction/xml.ts';
import { ACCESS_VIEWS } from './view-access.ts';
import { viewOfApex } from './view-apex.ts';
import { viewOfFlow } from './view-flows.ts';
import { viewOfWorkflow, WORKFLOW_TYPES } from './view-workflows.ts';
import { elementInFlow, entriesOf, filesOf, type FindEntry } from './view-files.ts';
import { MARKUP_TYPES, viewOfMarkup } from './view-markup.ts';
import { OBJECT_TYPES, viewOfObjectType } from './view-objects.ts';
import { OTHER_TYPES, viewOfOther } from './view-others.ts';
import { viewBy } from './view-table.ts';
import {
  documentOf,
  Facts,
  nothingOf,
  type ComponentToShow,
  type ComponentView,
  type NotShown,
  type OpenComponent,
  type SnapshotContents,
} from './view.ts';

const NOT_HELD: NotShown = {
  reason: 'not-held',
  message:
    'No file of the snapshot defines it. The snapshot knows its name from what refers to it or from what it contains.',
};

/** Opens components by the files that define them. A file is read once, also where many components stand in it. */
function opener(snapshot: SnapshotContents): OpenComponent {
  const documents = new Map<
    string,
    { readonly document: XmlDocument; readonly find: FindEntry } | { readonly notShown: NotShown }
  >();
  return ({ key, name, path }) => {
    if (path === null || name === null) return { notShown: NOT_HELD };
    let said = documents.get(path);
    if (said === undefined) {
      const read = documentOf(path, snapshot.read(path));
      said = 'notShown' in read ? read : { ...read, find: entriesOf(read.document) };
      documents.set(path, said);
    }
    if ('notShown' in said) return said;
    const { type, subs } = parseKey(key);
    const { document, find } = said;
    const [sub] = subs;
    const element = sub === undefined ? find(type, name) : elementInFlow(document.root, sub.name);
    return element === null
      ? { notShown: { reason: 'not-found', message: `${path} holds no ${type} of the name ${name}.` } }
      : { facts: new Facts(document, element, name.slice(name.indexOf('.') + 1)) };
  };
}

/** What is inside a component. `apex` is the reader of Apex, which only a class, a trigger and their members need. */
export function showComponent(
  component: ComponentToShow,
  snapshot: SnapshotContents,
  apex: ApexReader | null,
): ComponentView {
  const { key, name, path } = component;
  const { type, subs } = parseKey(key);
  const files = path === null || name === null ? [] : subs.length > 0 ? [path] : filesOf(type, name, path, snapshot);
  if ((type === 'ApexClass' || type === 'ApexTrigger') && path !== null && name !== null) {
    return viewOfApex({ key, type, name, path, files }, snapshot, apex);
  }
  const open = opener(snapshot);
  // The file that defines a component without a file of metadata, such as the content of a site, need not be XML. Its
  // files are all there is to show.
  const said = open(component);
  if (OBJECT_TYPES.has(type)) {
    const facts = 'facts' in said ? said.facts : null;
    const notShown = 'notShown' in said ? said.notShown : null;
    return viewOfObjectType({ ...component, type, files, facts, notShown }, snapshot, open);
  }
  if (MARKUP_TYPES.has(type) && path !== null && name !== null) {
    // What the other files of such a component say is shown also where its file of metadata cannot be read.
    const facts = 'facts' in said ? said.facts : null;
    return viewOfMarkup(type, component, files, facts, 'notShown' in said ? said.notShown : null, snapshot);
  }
  if ('notShown' in said) return nothingOf(path, files, said.notShown);
  const { facts } = said;
  if (type === 'Flow') return viewOfFlow(component, files, facts, snapshot);
  if (WORKFLOW_TYPES.has(type)) return viewOfWorkflow(component, files, facts, snapshot, open);
  if (OTHER_TYPES.has(type)) return viewOfOther(type, component, files, facts, snapshot);
  const access = ACCESS_VIEWS[type];
  if (access !== undefined) {
    facts.named(name);
    return viewBy(access, facts, path, files);
  }
  return { file: path, line: facts.line, files, notShown: null, attributes: {}, sections: [], elements: facts.rest() };
}
