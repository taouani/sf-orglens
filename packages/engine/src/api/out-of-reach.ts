/**
 * What a snapshot does not hold or does not show, and what no change of the org, of the source or of its configuration
 * would make OrgLens read (decision record 0253): the code that Salesforce hides because it is of a managed package, and
 * the files of types that the Salesforce library does not know. The store keeps a warning for each. The report of a
 * snapshot counts them here and shows their issues as notes, since a warning is for somebody to look at.
 */
import { hiddenCodeOf, type HiddenCode } from '../engines/warnings.ts';
import { missingComponents } from '../store/journal.ts';
import type { Store } from '../store/open.ts';
import { missingOfPackages } from '../store/packages.ts';
import { hidesCode, type StoredIssue } from '../store/snapshots.ts';

/** What nobody can make OrgLens read, counted. Each has an issue of the severity `info`. */
export interface OutOfReach {
  /**
   * The components of managed packages of which Salesforce hides the code or a file, per type and sorted by it. What they
   * refer to is not known, or only in part, and an answer it can matter to counts them (`ImpactGaps.hiddenCode`).
   */
  readonly hiddenCode: readonly HiddenCode[];
  /**
   * What the org handed out of types that the Salesforce library OrgLens reads metadata with does not know, outside the
   * logic tier, by the types the org keeps in the folder, sorted by them. It is not in the snapshot.
   */
  readonly unknownTypes: readonly {
    readonly types: readonly string[];
    /** The files, folders and components that could not be read, each counted once, as the library names them. */
    readonly places: number;
  }[];
}

/** Whether an issue is about a file of a type that the Salesforce library does not know and the snapshot can do without. */
const isOfUnknownType = ({ stage, code, severity, details }: StoredIssue): boolean =>
  stage === 'read' &&
  code === 'RESOLVE_FAILED' &&
  severity === 'warning' &&
  details?.['tier'] === 'other' &&
  details['describedByOrg'] === true;

/** Whether an issue is about a component of which Salesforce does not show the code or a file. */
const isOfHiddenCode = ({ stage, code, severity, componentKey, details }: StoredIssue): boolean =>
  stage === 'analysis' && severity === 'warning' && componentKey !== null && hidesCode(code, details?.['path']);

/**
 * The names a component can have whose file is one of these, such as `mystery/Thing.mystery`: the path below the folder,
 * whole and up to each of its dots and slashes. So `Thing.One` is found by `mystery/Thing.One.mystery`.
 */
function namesOf(places: ReadonlySet<string>): Set<string> {
  const names = new Set<string>();
  for (const place of places) {
    const name = place.slice(place.indexOf('/') + 1);
    names.add(name);
    for (const end of name.matchAll(/[./]/g)) names.add(name.slice(0, end.index));
  }
  return names;
}

/**
 * Counts what is out of reach in a snapshot, and says of each of its issues whether it is a note about that.
 *
 * An org that lists the components of an unknown type misses every one of them, with an issue `NOT_RETRIEVED` for the
 * type, although their files came back and could not be read. That issue is a note too where each component it counts is
 * the name of such a file. Where one is not, something else did not come back, and it stays a warning.
 */
export function outOfReachOf(
  store: Store,
  snapshotId: number,
  issues: readonly StoredIssue[],
): { readonly report: OutOfReach; readonly notes: ReadonlySet<StoredIssue> } {
  const hidden = issues.filter(isOfHiddenCode);
  const ofUnknown = issues.filter(isOfUnknownType);
  const notes = new Set([...hidden, ...ofUnknown]);
  const unknown = new Map<string, { types: string[]; places: Set<string> }>();
  for (const { details, message } of ofUnknown) {
    const named = details?.['types'];
    const types = Array.isArray(named) ? named.map(String) : [];
    const id = JSON.stringify(types);
    const seen = unknown.get(id) ?? { types, places: new Set() };
    // An org can hand out one file with several retrieves, each of which leaves an issue about it.
    const at = details?.['at'];
    seen.places.add(typeof at === 'string' ? at : message);
    unknown.set(id, seen);
  }
  for (const issue of issues) {
    const { stage, code, severity, details } = issue;
    if (stage !== 'read' || code !== 'NOT_RETRIEVED' || severity !== 'warning' || details?.['tier'] !== 'other')
      continue;
    const type = details['type'];
    if (typeof type !== 'string') continue;
    const files = [...unknown.values()].filter((one) => one.types.includes(type)).flatMap((one) => [...one.places]);
    if (files.length === 0) continue;
    const came = namesOf(new Set(files));
    const ofPackages = missingOfPackages(store, snapshotId, type);
    const missing =
      details['ofPackages'] === true
        ? ofPackages
        : missingComponents(store, snapshotId, type).filter((name) => !ofPackages.includes(name));
    // A component of a package can come back without the prefix of the package (decision record 0047).
    const isThere = (name: string): boolean =>
      came.has(name) || (details['ofPackages'] === true && came.has(name.replace(/^[A-Za-z]\w*?__(?=.)/, '')));
    if (missing.length > 0 && missing.every(isThere)) notes.add(issue);
  }
  return {
    report: {
      hiddenCode: hiddenCodeOf(hidden.map((issue) => issue.componentKey)),
      unknownTypes: [...unknown]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([, { types, places }]) => ({ types, places: places.size })),
    },
    notes,
  };
}
