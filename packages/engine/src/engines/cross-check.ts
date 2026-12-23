/**
 * The cross-check: what the Dependency API of Salesforce reports for an org, held against the references an
 * analysis found in the snapshot of that org (decision records 0034 and 0045).
 *
 * A row of the API names two components. It is matched to two components of the snapshot by the ids the org
 * listed them with. A name is taken only where there is no id: for a standard object, which the API itself
 * names in the place of an id, and for a component the org listed without one. A pair that Salesforce reports
 * and the analysis lacks is a reference that was missed. A pair the analysis has and Salesforce lacks is
 * counted only where the API is known to report that kind of reference, and is no error: the API does not see
 * everything.
 *
 * The comparison is for the types the analysis read. A row from a component of another type is counted and not
 * compared. A row from a flow carries the id of a version of the flow, and is compared only where that is the
 * version the snapshot holds (decision record 0067). A row names a class, not a member of it, and the references of
 * a member are compared as references of its class (decision record 0100).
 *
 * Nothing here reads a database or an org.
 */
import type { JsonValue } from '../core/errors.ts';
import { buildKey, parentKey, parseKey, type ComponentKey } from '../core/keys.ts';
import type { AnalysedComponent, AnalysisIssue } from '../extraction/analysed.ts';
import { NO_METADATA_OBJECTS } from '../extraction/model.ts';
import type { DependencyEnd, DependencyRow, DependencyScope, FlowVersionIds } from '../sources/dependency-api.ts';
import type { ListedId } from '../store/dependencies.ts';

/** A component, and a component it refers to. */
export interface CrossCheckPair {
  readonly from: string;
  readonly to: string;
}

/** The components of one type that rows of the Dependency API are from and that the org did not list. */
export interface NotListedType {
  /** The type as the API writes it, or `CustomMetadata` for a record of a custom metadata type. */
  readonly type: string;
  readonly components: number;
  readonly rows: number;
  readonly whole: boolean;
}

/**
 * A component the org did not list, as a row of the Dependency API names it, and a component of the snapshot that
 * Salesforce reports it to refer to (decision record 0226).
 */
export interface NotListedPair {
  /** The type as the API writes it, or `CustomMetadata` for a record of a custom metadata type. */
  readonly type: string;
  /** The name as the API writes it, behind the prefix of its package where it has one. */
  readonly name: string;
  readonly to: string;
}

/** Why a pair that only the analysis has says nothing against it: the API does not report that kind. */
export type NotReportedReason =
  | 'standard-field'
  | 'standard-object'
  | 'inactive-rule'
  | 'lookup'
  | 'lookup-filter'
  | 'roll-up-summary'
  | 'controlling-field'
  | 'value-set'
  | 'display-field'
  | 'default-value'
  | 'workflow-rule'
  | 'workflow-action'
  | 'field-update'
  | 'custom-metadata'
  | 'record-type'
  | 'subflow'
  | 'name-in-text'
  | 'global-variable'
  | 'action-override'
  | 'application-tab'
  | 'report-type'
  | 'quick-action'
  | 'credential'
  | 'override'
  | 'inherited'
  | 'field-attribute'
  | 'permission'
  | 'other';

/** What the comparison of the rows of the Dependency API with an analysis found. */
export interface CrossCheck {
  /** The rows of the API the snapshot holds. */
  readonly rows: number;
  /** Rows from a component of a type the analysis does not read. They are not compared. */
  readonly rowsNotAnalysed: number;
  /** The same, per type as the API writes it, sorted by type. */
  readonly notAnalysed: readonly { readonly type: string; readonly rows: number }[];
  /** Rows of which one end is no component the org listed, so that it could not be matched. Not compared. */
  readonly rowsNotMatched: number;
  /**
   * The components of an analysed type that rows are from and that the org did not list, per type as the API writes
   * it, with the rows from them, sorted by type. As far as the names show, the snapshot holds no such component, and
   * their rows are among `rowsNotMatched`. `whole` is false where the reading does not show that it read every row of the components of
   * the type that the org did not list: then Salesforce may report more such components, and more of what these
   * refer to (decision record 0226).
   */
  readonly notListed: readonly NotListedType[];
  /**
   * What Salesforce reports such a component to refer to, of the components the org listed, sorted by type, name and
   * target. Each is a warning of the analysis, which bears on an answer of what refers to a component that holds the
   * target (`crossCheckIssues`, decision record 0226).
   */
  readonly fromNotListed: readonly NotListedPair[];
  /** Rows from a component of an analysed type that the snapshot does not hold or that was not analysed. */
  readonly rowsNotHeld: number;
  /**
   * Rows from a version of a flow that is not the one the snapshot holds, such as a draft beside the active
   * version, or an older version that a deploy left behind. They are not compared.
   */
  readonly rowsOtherVersion: number;
  /** Rows that were compared, and the different pairs of components they are. */
  readonly rowsCompared: number;
  readonly pairs: number;
  /** Pairs the analysis has as well. */
  readonly agreed: number;
  /**
   * Pairs to an object for which the analysis has a reference from the same component to something the object
   * contains, such as a field of it, and none to the object itself.
   */
  readonly coveredByPart: number;
  /**
   * Pairs Salesforce reports and the analysis lacks, sorted. Each is an issue of the analysis: an error from a type an
   * answer reads, and a warning from one it reads only in part (`crossCheckIssues`, decision records 0100 and 0101).
   */
  readonly missed: readonly CrossCheckPair[];
  /**
   * Pairs Salesforce reports and the analysis lacks, of a kind this version does not read, sorted: a field or an
   * object that an expression of a Visualforce page or a Visualforce component names, a field that an expression of an
   * Aura component names (decision records 0100 and 0198), and a field or an object of an email template that holds a
   * Visualforce component of the snapshot, which an expression of the component can name (decision record 0198). They
   * are no issue of the analysis.
   */
  readonly notRead: readonly CrossCheckPair[];
  /**
   * Pairs Salesforce reports and the analysis lacks, from an email template, a page or a Visualforce component to what
   * a Visualforce component it holds or a page it includes refers to, also further, or what the controller of such a
   * component or page refers to, sorted: Salesforce reports for a template what its components name, and as far as is
   * known for a page or a component what the components it holds and the pages it includes name. The analysis has the
   * reference to the component (`via` `tag`) or the page (`via` `attribute`), and from it on, so an answer about what
   * refers to the target holds the template, the page or the component behind it. They are no issue of the analysis
   * (decision records 0198 and 0208).
   */
  readonly throughComponent: readonly CrossCheckPair[];
  /**
   * Pairs Salesforce reports and the analysis lacks, from an Aura component to an Aura component or a Lightning web
   * component that the analysis reaches from it through references between such components, in two steps or more,
   * sorted: as far as is known, Salesforce reports for an Aura component what the components it holds, extends or
   * names refer to. The analysis has every step, so an answer about what refers to the target holds the component
   * behind them. They are no issue of the analysis (decision record 0199).
   */
  readonly throughBundle: readonly CrossCheckPair[];
  /**
   * Pairs Salesforce reports and the analysis lacks, to a type that holds no metadata, named as an object, sorted:
   * `AggregateResult`, the type of the rows of a query with an aggregate function, and `Name`, the object of the record
   * a relationship of several objects leads to. The analysis gives nothing for them on purpose: they are no objects the
   * analysis knows (decision record 0087). They are no issue of the analysis (decision records 0110 and 0166).
   */
  readonly noMetadata: readonly CrossCheckPair[];
  /**
   * Pairs Salesforce reports and the analysis lacks, from a flow to an object, where the flow refers to a lookup or
   * master-detail field that the analysis has leading to that object (`via` `lookup`), sorted. A flow that names a field
   * of the object has its pair covered by that part already. The analysis has the reference to the field, and the field
   * refers to the object, so an answer about what refers to the object holds the flow behind the field. They are no
   * issue of the analysis (decision record 0159).
   */
  readonly throughLookup: readonly CrossCheckPair[];
  /**
   * Pairs Salesforce reports and the analysis lacks, from an object to a page or a component that overrides an action of
   * it, where an application of the snapshot assigns it in an override of an action of that object, sorted: the
   * Lightning page of its records, most of the time. The analysis has a reference from the application to the page and
   * one to the object (`via` `action-override`), so an answer about the page holds the application, and so does one
   * about the object. They are no issue of the analysis (decision record 0160).
   */
  readonly byApplication: readonly CrossCheckPair[];
  /**
   * Pairs Salesforce reports and the analysis lacks, from a class or a trigger to a field of an object, where one query
   * in brackets of it that gives rows of `AggregateResult` reads that object, a lookup field of it that leads to another
   * object, and a field of the same name of that other object, sorted. Salesforce reports a field of the object of a
   * query with an aggregate function where the query names a field of that name through a relationship, such as
   * `Invoice__r.Status__c` of a line, as run 58 of "Live org" showed, and the code does not read it. They are no issue
   * of the analysis (decision records 0172 and 0201).
   */
  readonly ofAggregate: readonly CrossCheckPair[];
  /**
   * Pairs Salesforce reports and the analysis lacks, from a flow to an object, where the analysis has from the flow a
   * reference to a lookup field that the description of the org gives more than one object, the object of the pair
   * among them, and no file of the flow holds the name of the object as a word outside a list of the objects that
   * Process Builder writes for a field a process sets, sorted: `WhatId` of `Task`, which can hold the id of a record of
   * many objects. Salesforce reports one of the objects such a field can lead to. An answer about the object does not
   * hold the flow, which names no field that leads to it alone. They are no issue of the analysis (decision records
   * 0193 and 0206).
   */
  readonly polymorphic: readonly CrossCheckPair[];
  /**
   * Pairs Salesforce reports and the analysis lacks, from a knowledge article type, whose name ends with `__kav`, to a
   * Lightning page whose file says that it is a record page of that object, sorted. No file of the snapshot assigns the
   * page to the object, so an answer about the page does not hold the object. They are no issue of the analysis
   * (decision record 0193).
   */
  readonly recordPage: readonly CrossCheckPair[];
  /**
   * Pairs Salesforce reports and the analysis lacks, from a class or a trigger to an object, where the analysis of the
   * class or the trigger did not follow a relationship because it does not know which object the relationship leads to
   * (a `PATH_NOT_FOLLOWED` of a relationship), sorted: `AuthSession.LoginHistory.Application` of a query, where no file
   * or description says where `LoginHistory` leads. The object can be the one at the end of the relationship. Had the
   * analysis known it, it would have a reference to a field of the object, and the pair would be covered by that part.
   * They are no error of the analysis: each is a warning, which bears on an answer that holds an end of it
   * (`crossCheckIssues`, decision record 0183).
   */
  readonly notFollowed: readonly CrossCheckPair[];
  /**
   * Pairs the analysis has, of a kind the API is known to report, for which no row was compared, sorted. Either
   * the analysis found a reference that is none, or the API left one out, or the row is one that is missing or
   * could not be matched.
   */
  readonly onlyOrgLens: readonly CrossCheckPair[];
  /** Pairs the analysis has without a row, of a kind the API does not report. Per reason, sorted by reason. */
  readonly notReported: readonly { readonly reason: NotReportedReason; readonly pairs: number }[];
}

export interface CrossCheckInput {
  readonly rows: readonly DependencyRow[];
  /** What the org listed, with the id of each component. */
  readonly listed: readonly ListedId[];
  /** The components of the analysis, with their references. */
  readonly components: readonly AnalysedComponent[];
  /**
   * The types whose rows are compared: those the analysis read and those it read in part, whose references it compares
   * at the level of the class or the component (decision records 0100 and 0101).
   */
  readonly analysedTypes: readonly string[];
  /**
   * Of which components the reading read every row (decision record 0179). It says for which types the rows of a
   * component the org did not list may be missing (decision record 0226). `null`, or left out, for a reading that
   * kept nothing of it: then no type is known to be read whole, unless the reading is whole.
   */
  readonly scope?: DependencyScope | null | undefined;
  /**
   * True where no answer of the reading shows that a row is missing. It counts only for a reading that kept no scope,
   * which an earlier version made: every type of it was then read whole.
   */
  readonly readingWhole?: boolean | undefined;
  /**
   * The ids of the versions of each flow, as the org named them when it was asked: the active one, the latest one,
   * and every other one. Empty where it was not asked or did not answer: a row from a flow is then matched by the
   * id the org listed the flow with, which is the id of its latest version.
   */
  readonly flowVersions: readonly FlowVersionIds[];
  /**
   * The keys of the flows whose active version the snapshot holds in the place of a newer one, as the note
   * `FLOW_NEWER_VERSION` says. Of any other flow it holds the version that came for its name, the latest.
   */
  readonly newerVersions: readonly string[];
  /**
   * The classes and the triggers whose analysis did not follow a relationship because it does not know which object
   * the relationship leads to: the components of the warnings `PATH_NOT_FOLLOWED` that name a relationship and are not
   * of a text, as whole components (`relationshipsNotFollowed`, decision record 0183). None where it is left out.
   */
  readonly notFollowed?: readonly string[];
  /**
   * For each lookup field that the org described with more than one object, by its key, the keys of the objects it can
   * lead to (decision record 0193). None where it is left out.
   */
  readonly several?: ReadonlyMap<string, ReadonlySet<string>> | undefined;
  /**
   * Whether a file of a component of the snapshot, by its key, holds a name as a word, without regard to case: `true`
   * also where a file of it cannot be read as text. A list of the objects that Process Builder writes into a flow for a
   * field a process sets holds no word (decision record 0206). Without it, no pair is counted in `polymorphic`.
   */
  readonly names?: ((key: string, name: string) => boolean) | undefined;
  /**
   * The key of the object a Lightning page, by its key, is the record page of, as its file says, or `null`. Without
   * it, no pair is counted in `recordPage`.
   */
  readonly recordPageOf?: ((key: string) => string | null) | undefined;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** The ids of an org have 15 characters, or 18 with three more that repeat the case of the first 15. */
const shortId = (id: string): string => id.slice(0, 15);
/** The form of an id of Salesforce, as the reading of the Dependency API takes it: 15 to 18 letters and digits. */
const AN_ID = /^[A-Za-z0-9]{15,18}$/;
const typeOf = (key: string): string => key.slice(0, key.indexOf(':'));
/** The component a key belongs to as Salesforce counts components: a class, not a method of it. */
const whole = (key: string): string => (key.includes('#') ? key.slice(0, key.indexOf('#')) : key);

function keyOf(type: string, fullName: string): ComponentKey | null {
  try {
    return buildKey({ type, fullName });
  } catch {
    return null;
  }
}

/** True for the key of a field that Salesforce provides: its own name has no ending of a custom field. */
function isStandardField(key: string): boolean {
  if (typeOf(key) !== 'CustomField') return false;
  const { name } = parseKey(key);
  return !/__(?:c|pc)$/.test(name.slice(name.lastIndexOf('.') + 1));
}

/** True for the key of an object that Salesforce provides: its name has no ending such as `__c` or `__mdt`. */
const isStandardObject = (key: string): boolean =>
  typeOf(key) === 'CustomObject' && !/__[a-z]+$/.test(parseKey(key).name);

/**
 * True for an id that the org listed a component with. An id that it listed for two components stands for none of
 * them, and is still an id the org listed.
 */
function listedIds(listed: readonly ListedId[]): (id: string) => boolean {
  const ids = new Set<string>();
  for (const item of listed) if (item.id !== null && item.id !== '') ids.add(shortId(item.id));
  return (id) => ids.has(shortId(id));
}

/**
 * True where a row whose id finds nothing can be from a component the snapshot holds. A match says that the component
 * may be the one of the row, not that it is.
 *
 * A row can name any component of its type that the snapshot holds by its whole name: a type has one component of a
 * name, so a row with that name and another id is of that component, under an id the listing did not give, or of one
 * that was there before it. The API writes a custom name without its ending, so a whole name of one part, such as that
 * of a custom object, is also named without it. A component that no id finds, one the org listed without an id, or one
 * it did not list and that came with another, such as a part in the file of its parent, is also named by the last part
 * of its name, since the API names a field without its object and an email template without its folder, and with or
 * without the ending of a custom name. A component the org listed with an id is not, or every template would stand for
 * one of its name in another folder.
 *
 * The name of a row is taken as written and behind the prefix of its package. As written counts for a row of a package
 * too: a component of a package can come back without the prefix of the package, and the snapshot holds it under the
 * name it came back with (decision record 0047).
 */
function heldByName(
  listed: readonly ListedId[],
  held: () => Iterable<string>,
): (type: string, end: DependencyEnd) => boolean {
  const withId = new Set<string>();
  for (const item of listed) {
    const key = item.id === null || item.id === '' ? null : keyOf(item.type, item.fullName);
    if (key !== null) withId.add(key);
  }
  let names: Map<string, Set<string>> | undefined;
  /** The names a row can give each such component, per type. They are made where the first row asks. */
  const namesOf = (): Map<string, Set<string>> => {
    const made = new Map<string, Set<string>>();
    for (const key of held()) {
      const { name } = parseKey(key);
      const ofType = made.get(typeOf(key)) ?? new Set<string>();
      ofType.add(name);
      const last = name.slice(Math.max(name.lastIndexOf('.'), name.lastIndexOf('/')) + 1);
      if (last === name) ofType.add(name.replace(/__[a-z0-9]+$/, ''));
      if (!withId.has(key)) {
        ofType.add(last);
        ofType.add(last.replace(/__[a-z0-9]+$/, ''));
      }
      made.set(typeOf(key), ofType);
    }
    return made;
  };
  return (type, end) => {
    names ??= namesOf();
    const ofType = names.get(type);
    if (ofType === undefined) return false;
    const written = end.name.toLowerCase();
    const prefixed = end.namespace === null ? written : `${end.namespace.toLowerCase()}__${written}`;
    // A record of a custom metadata type: the type of the row is the name of its type, which its whole name starts with.
    const recordType = /^(.+)__mdt$/i.exec(end.type)?.[1]?.toLowerCase();
    return (
      ofType.has(written) ||
      ofType.has(prefixed) ||
      (recordType !== undefined && (ofType.has(`${recordType}.${written}`) || ofType.has(`${recordType}.${prefixed}`)))
    );
  };
}

/** Finds the components of the snapshot that the ends of rows stand for. */
export function listedMatcher(listed: readonly ListedId[]): (end: DependencyEnd) => ComponentKey | null {
  const byId = new Map<string, { readonly type: string; readonly key: ComponentKey }[]>();
  /**
   * The components the org listed without an id, by type and full name: the name the snapshot holds one under,
   * and the name the org listed it with where that is another.
   */
  const withoutId = new Map<string, ComponentKey>();
  for (const item of listed) {
    const key = keyOf(item.type, item.fullName);
    if (key === null) continue;
    if (item.id === null || item.id === '') {
      for (const name of item.listedAs === undefined ? [item.fullName] : [item.listedAs, item.fullName]) {
        withoutId.set(`${item.type.toLowerCase()}\u0000${name.toLowerCase()}`, key);
      }
    } else {
      const sameId = byId.get(shortId(item.id)) ?? [];
      sameId.push({ type: item.type, key });
      byId.set(shortId(item.id), sameId);
    }
  }
  const named = (type: string, fullName: string): ComponentKey | null =>
    withoutId.get(`${type.toLowerCase()}\u0000${fullName.toLowerCase()}`) ?? null;

  return (end) => {
    const sameId = byId.get(shortId(end.id));
    if (sameId !== undefined) {
      // An id stands for one component. Should the org list it under two types, the type of the row decides,
      // and without a type that fits the id says nothing.
      if (sameId.length === 1) return sameId[0]?.key ?? null;
      const ofType = sameId.filter((one) => one.type === end.type);
      return ofType.length === 1 ? (ofType[0]?.key ?? null) : null;
    }
    // A standard object has no id. The API writes its name in the place of one, so the name is what
    // Salesforce identifies it by, and no guess.
    if (end.type === 'StandardEntity') return keyOf('CustomObject', end.name);
    // A custom object always has an id. The API names it without its ending, which can be the name of a
    // standard object: `Order` for `Order__c`. So a custom object is never taken by its name.
    if (end.type === 'CustomObject') return null;
    // What is left is a component the org listed without an id. Its type and full name are all there is. A
    // component that was listed with an id is found by that id or not at all: a row with another id is no
    // row about it. The API names a field and a rule without their object, so they find nothing here.
    const name = end.namespace === null ? end.name : `${end.namespace}__${end.name}`;
    // A record of a custom metadata type: the type of the row is the name of the custom metadata type.
    const recordType = /^(.+)__mdt$/i.exec(end.type)?.[1];
    if (recordType !== undefined) return named('CustomMetadata', `${recordType}.${name}`);
    return named(end.type, name);
  };
}

/**
 * A version of a flow, as a row names it: the flow, and whether it is the version the snapshot holds. The key is
 * `null` for an id the org named for two flows: it stands for no version, and a row with it is not matched.
 */
interface FlowVersion {
  readonly key: ComponentKey | null;
  readonly held: boolean;
}

/**
 * Finds the flow that the end of a row stands for where its id is that of a version of a flow (decision record
 * 0067): by the ids the org named the versions with, the active, the latest and every other one (decision record
 * 0078), and by the id it listed the flow with, which is that of its latest version when it was listed. The flow is
 * the one the org listed with the id of its latest version, under the name of the listing, which is the name of the
 * component the snapshot holds. Only a flow that the org did not list with that id goes by the name `FlowDefinition`
 * gives it. The version the snapshot holds is the active one where a newer one is noted, and else the latest.
 * `null`: the end is no version of a flow the org named or listed.
 */
export function versionMatcher(
  listed: readonly ListedId[],
  versions: readonly FlowVersionIds[],
  newerVersions: readonly string[],
): (end: DependencyEnd) => FlowVersion | null {
  /** The flows the org listed, by the id it listed each with. */
  const listedFlows = new Map<string, ComponentKey>();
  for (const item of listed) {
    const key = item.type === 'Flow' && item.id !== null ? keyOf('Flow', item.fullName) : null;
    if (key !== null && item.id !== null) listedFlows.set(shortId(item.id), key);
  }
  const byId = new Map<string, { readonly key: ComponentKey; readonly versions: Set<'active' | 'latest' | 'other'> }>();
  /** Ids the org named for two flows. An id stands for one version of one flow, so such an id says nothing. */
  const twice = new Set<string>();
  const add = (id: string | null, key: ComponentKey, version: 'active' | 'latest' | 'other'): void => {
    if (id === null || id === '') return;
    const known = byId.get(shortId(id));
    if (known !== undefined && known.key !== key) twice.add(shortId(id));
    const one = known ?? { key, versions: new Set<'active' | 'latest' | 'other'>() };
    one.versions.add(version);
    byId.set(shortId(id), one);
  };
  for (const flow of versions) {
    // `FlowDefinition` gives the name of a flow and the prefix of its package in two fields. The name they make
    // need not be the one the listing writes, so the listing is asked first.
    const key = (flow.latest === null ? undefined : listedFlows.get(shortId(flow.latest))) ?? keyOf('Flow', flow.flow);
    if (key === null) continue;
    add(flow.active, key, 'active');
    add(flow.latest, key, 'latest');
    // A version that is neither is never the one the snapshot holds. A snapshot taken before record 0078 has none.
    for (const id of flow.others) add(id, key, 'other');
  }
  // The id the org listed a flow with is that of the latest version when it was listed: where the org named no
  // version of the flow with it, or named it only as another version, it is the latest one. That is so where
  // `FlowDefinition` gave no latest version, and where a version was made after the listing.
  for (const [id, key] of listedFlows) {
    const known = byId.get(id);
    if (known === undefined || (known.key === key && !known.versions.has('active') && !known.versions.has('latest'))) {
      add(id, key, 'latest');
    }
  }
  const activeHeld = new Set(newerVersions);

  return (end) => {
    if (end.type !== 'Flow') return null;
    if (twice.has(shortId(end.id))) return { key: null, held: false };
    const found = byId.get(shortId(end.id));
    if (found === undefined) return null;
    return { key: found.key, held: found.versions.has(activeHeld.has(found.key) ? 'active' : 'latest') };
  };
}

/**
 * How many of the flows the org listed it named no version of. A flow is named where the id the org listed it
 * with is one the org named for a version, or where its name is one the org named.
 */
export function flowsNotNamed(listed: readonly ListedId[], versions: readonly FlowVersionIds[]): number {
  const ids = new Set<string>();
  const names = new Set<ComponentKey>();
  for (const flow of versions) {
    for (const id of [flow.active, flow.latest]) if (id !== null) ids.add(shortId(id));
    const key = keyOf('Flow', flow.flow);
    if (key !== null) names.add(key);
  }
  return listed.filter((item) => {
    if (item.type !== 'Flow') return false;
    if (item.id !== null && ids.has(shortId(item.id))) return false;
    const key = keyOf('Flow', item.fullName);
    return key === null || !names.has(key);
  }).length;
}

/** What the analysis knows of one pair: the references from the one component to the other. */
interface Found {
  readonly vias: Set<string>;
  readonly origins: Set<string>;
  /**
   * The queries in brackets that give rows of `AggregateResult` whose references these are, by the place of the object
   * of each (`attrs.aggregate`, decision record 0201).
   */
  readonly aggregates: Set<string>;
}

/** What the analysis knows of the classes of a snapshot, as far as a reason needs it. */
interface Classes {
  /** The classes and interfaces a class extends or implements, also through classes between them. */
  readonly above: (key: string) => ReadonlySet<string>;
  /** The components a component refers to, as whole components. */
  readonly targets: (key: string) => readonly string[];
}

/** The types of a Lightning web component and of an Aura component. */
const BUNDLES: ReadonlySet<string> = new Set(['LightningComponentBundle', 'AuraDefinitionBundle']);
/** The types of Visualforce that are read from their first element: a page and a component (decision record 0198). */
const VISUALFORCE: ReadonlySet<string> = new Set(['ApexPage', 'ApexComponent']);
/** The types that give access to a component, whose references the Dependency API does not report. */
const ACCESS_TYPES: ReadonlySet<string> = new Set([
  'Profile',
  'PermissionSet',
  'MutingPermissionSet',
  'PermissionSetGroup',
]);

/** True if the references of a pair are all of one way. */
const only = (vias: ReadonlySet<string>, via: string): boolean => vias.size === 1 && vias.has(via);

/**
 * Why the API does not report a pair of the analysis, or `null` if it is of a kind the API reports. `isSetting`
 * says of the key of an object whether it is a custom setting.
 */
function notReported(
  from: AnalysedComponent,
  to: string,
  found: Found,
  isSetting: (key: string) => boolean,
  classes: Classes,
): NotReportedReason | null {
  const type = typeOf(from.key);
  // Of a profile, a permission set, a muting permission set and a group, the test org reports nothing: none of its
  // rows has an end of one of the four types (section 3 of the note of Phase 4, decision record 0125).
  if (ACCESS_TYPES.has(type)) return 'permission';
  if (isStandardField(to)) return 'standard-field';
  if (isStandardObject(to)) return 'standard-object';
  // Of Apex, the test org reports what the code names, a standard object among it, and what a class extends or
  // implements. It does not report a name that only a text holds, a named credential, the class whose override of a
  // method a base class calls, and the class that declares a method the code calls on a class below it, where it
  // reports the class below (decision record 0100). It did not report two pairs that are of a kind it reports: a field
  // whose token another class holds or a describe names, and an object that is only the type of a `when`.
  if (type === 'ApexClass' || type === 'ApexTrigger') {
    if (only(found.vias, 'text')) return 'name-in-text';
    if (only(found.vias, 'credential')) return 'credential';
    if (only(found.vias, 'call') && typeOf(to) === 'ApexClass') {
      // A call the code makes on a class or an interface reaches the overrides below it, which it does not name:
      // the class itself, or another class it refers to, is above the target. A call of a method that a class
      // inherits reaches the class that declares it, above a class the code refers to.
      const others = classes.targets(from.key).filter((key) => key !== to);
      const aboveTarget = classes.above(to);
      if (aboveTarget.has(from.key) || others.some((key) => aboveTarget.has(key))) return 'override';
      if (others.some((key) => classes.above(key).has(to))) return 'inherited';
    }
    return null;
  }
  // Of a Lightning web component and an Aura component, the test org reports every import, the controller, a label,
  // the object of a base component or of an attribute, and a component in the markup. It does not report a field that
  // an attribute names, as `field-name` of a field of a form and `fields` of `force:recordData` do. Of a page, it
  // reports the controller, the extensions and the standard controller (decision record 0100). The fixture has no
  // pair that only a text of the JavaScript of an Aura component names, so no reason is given for one. Nor has it one
  // that only a selector of a style sheet of a Lightning web component names: the org of work package 5 of the
  // correctness gate reported such a pair (decision record 0225).
  if (BUNDLES.has(type)) {
    return typeOf(to) === 'CustomField' && only(found.vias, 'attribute') ? 'field-attribute' : null;
  }
  if (VISUALFORCE.has(type)) return null;
  // Of a flow, the test org reports every custom field and custom object, whatever names it, and what an action
  // starts. It does not report a flow that the flow starts, a record type whose name a condition compares a text
  // with, and a field of a custom setting or a custom permission that only formulas of the flow name, through
  // `$Setup` and `$Permission` (decision record 0067). Whether it reports the flow of a package that a flow
  // overrides was not measured: the test org has no package (decision record 0082).
  if (type === 'Flow') {
    if (typeOf(to) === 'Flow') return 'subflow';
    if (only(found.vias, 'text')) return 'name-in-text';
    const parent = typeOf(to) === 'CustomField' ? parentKey(to as ComponentKey) : undefined;
    const global = typeOf(to) === 'CustomPermission' || (parent !== undefined && isSetting(parent));
    return global && only(found.vias, 'formula') ? 'global-variable' : null;
  }
  // Of an application, the test org reported no row to a tab in run 48 of "Live org", though the application of the
  // fixture project shows the tab of the invoice. What else it reports of an application was not measured: the utility
  // bar, the logo and the field of a mapping of a console are compared. An override is counted as one of an object is,
  // below: the Lightning page it assigns is compared, and a Visualforce page, a Lightning component or an s-control,
  // the object and the record type it is for are counted with the reason `action-override` (decision record 0160).
  if (type === 'CustomApplication') {
    if (typeOf(to) === 'CustomTab') return 'application-tab';
    if (found.vias.has('utility-bar') || found.vias.has('logo') || found.vias.has('console-field')) return null;
  }
  if (type === 'ValidationRule' && from.attrs?.['active'] === false) return 'inactive-rule';
  // Of a file of workflow rules, the test org reports the custom fields the formula of a field update reads, and
  // nothing else: not what a rule reads or starts, not what an alert, an outbound message or a task names, not the
  // field an update writes and not the relationship that leads to the parent it writes on.
  if (type === 'WorkflowRule') return 'workflow-rule';
  if (type === 'WorkflowAlert' || type === 'WorkflowOutboundMessage' || type === 'WorkflowTask') {
    return 'workflow-action';
  }
  if (type === 'WorkflowFieldUpdate') return found.origins.has('parser:formula') ? null : 'field-update';
  // Of a record of a custom metadata type, the test org reports the type it is a record of, and nothing else: not
  // the fields it gives a value, not what a value names. Of a record type, nothing: not the picklist fields whose
  // values it limits. Of a field set, every custom field, also across a relationship.
  if (type === 'CustomMetadata') return found.vias.has('record-of') ? null : 'custom-metadata';
  if (type === 'RecordType') return 'record-type';
  if (type === 'FieldSet') return null;
  // Of an email template, the test org reports the custom fields its merge fields name, and the object they are
  // of. Of a report type it reports nothing. Of a quick action it reports the object it creates records of and the
  // field `targetParentField`, which is `assignment` as a field a predefined value sets is, and the object was
  // measured for one action of one kind: a pair of a quick action without a row is counted and not listed too
  // (decision record 0077). A large org of the maintainer's own choosing reported the static resource of its icon
  // (decision record 0166).
  if (type === 'EmailTemplate') return null;
  if (type === 'ReportType') return 'report-type';
  if (type === 'QuickAction') return 'quick-action';
  // Of a callout, the test org reports nothing: neither the class to the named credential its address names, nor the
  // named credential to the external credential it signs in with (decision record 0097).
  if (only(found.vias, 'credential')) return 'credential';
  // Of an object, a large org reported the Lightning page that overrides one of its actions. Whether the API
  // reports a Visualforce page, a Lightning component or an s-control that does was not measured (decision record
  // 0070).
  if (only(found.vias, 'action-override')) return typeOf(to) === 'FlexiPage' ? null : 'action-override';
  if (found.origins.has('parser:formula')) {
    // A formula of a rule or of a formula field. A field without a formula has one in its default value, and
    // whether the API reports something custom there was not measured.
    return type === 'ValidationRule' || from.attrs?.['formula'] === true ? null : 'default-value';
  }
  // The fields in the filter of a roll-up summary are reported. Those in the filter of a lookup are not.
  if (found.vias.has('filter')) return from.attrs?.['type'] === 'Summary' ? null : 'lookup-filter';
  if (found.vias.has('summary')) return 'roll-up-summary';
  if (found.vias.has('lookup')) return 'lookup';
  if (found.vias.has('controlling-field')) return 'controlling-field';
  if (found.vias.has('value-set')) return 'value-set';
  if (found.vias.has('display-field')) return 'display-field';
  // Of the page layout of the fixture project, the test org reported every custom field of its object, the field that
  // makes a related list and the page in a section, and none of the three fields that only a column of a related list
  // shows (run 83). The org of work package 5 of the correctness gate reported rows from a page layout to custom links
  // too, and not for every field a layout shows: for which, is not known. So a pair of a layout that no row reports is
  // counted and not listed (decision record 0228): to a standard field with the reason of one, above, and any other
  // with the last reason, as any pair of a kind too little was measured of.
  return 'other';
}

const pairId = (from: string, to: string): string => `${from}\u0000${to}`;

/**
 * The types an override of an application names besides the page or component it assigns: the object and the record
 * type it is for (decision record 0160).
 */
const NOT_A_PAGE: ReadonlySet<string> = new Set(['CustomObject', 'RecordType']);

/**
 * True for a pair that an expression can give, which this version does not read, and that nothing it reads gives
 * (decision records 0095 and 0096): from a page to a field, which only a merge field names, or to an object, which a
 * merge field names as well as the standard controller does; and from an Aura component to a field, which the path
 * of an attribute in an expression names. The object of an attribute of an Aura component is read. The test org
 * reports such pairs, and the maintainer chose that they are counted apart (decision record 0100). A Visualforce
 * component is read as a page is, and its pairs to a field or an object are counted the same way (decision record 0198).
 */
const expressionOf = ({ from, to }: CrossCheckPair): boolean =>
  (VISUALFORCE.has(typeOf(from)) && (typeOf(to) === 'CustomField' || typeOf(to) === 'CustomObject')) ||
  (typeOf(from) === 'AuraDefinitionBundle' && typeOf(to) === 'CustomField');

/**
 * The objects Salesforce reports that hold no metadata, as keys: `AggregateResult`, which Apex names as the type of the
 * rows of a query with an aggregate function, and `Name`, the object of the record that a relationship of several
 * objects, such as `Owner`, leads to in a query. The test org reports a pair to `AggregateResult` from each class of
 * the fixture project that names it, as the author reads the public log of run 37 of "Live org" (decision record 0110).
 * A large org of the maintainer's own choosing reported a pair to `Name` from three classes, two of which read
 * `Owner.Name` of an object that a queue can own in a query (decision record 0166).
 */
const NO_METADATA: ReadonlySet<string> = new Set(
  NO_METADATA_OBJECTS.map((fullName) => buildKey({ type: 'CustomObject', fullName })),
);

/** True for the key of an object Salesforce reports that holds no metadata (decision record 0110). */
export const holdsNoMetadata = (key: string): boolean => NO_METADATA.has(key);

/** The types whose code is Apex. */
const APEX_TYPES: ReadonlySet<string> = new Set(['ApexClass', 'ApexTrigger']);

/** The name of a field without its object, from its key: `status__c` of `CustomField:invoice_line__c.status__c`. */
const fieldOf = (key: string): string => key.slice(key.lastIndexOf('.') + 1);

/**
 * The components, as whole components, of the warnings `PATH_NOT_FOLLOWED` that name a relationship: the analysis does
 * not know which object the relationship leads to. A row names a class, not a member of it (decision record 0183). A
 * path that a text names is left out: the Dependency API reports no name that only a text holds (decision record
 * 0100), so such a path cannot be what a row is of.
 */
export function relationshipsNotFollowed(issues: readonly AnalysisIssue[]): string[] {
  const from = new Set<string>();
  for (const { code, componentKey, details } of issues) {
    if (code !== 'PATH_NOT_FOLLOWED' || componentKey === null || typeof details?.['relationship'] !== 'string')
      continue;
    if (details['via'] === 'text') continue;
    from.add(whole(componentKey));
  }
  return [...from].sort(compare);
}

/** Compares the rows of the Dependency API with the references of an analysis. */
export function crossCheck(input: CrossCheckInput): CrossCheck {
  const analysedTypes = new Set(input.analysedTypes);
  const listed = listedMatcher(input.listed);
  const isListed = listedIds(input.listed);
  const versionOf = versionMatcher(input.listed, input.flowVersions, input.newerVersions);
  /** A flow is found by the id of any version of it: what refers to a flow refers to the flow. */
  const match = (end: DependencyEnd): ComponentKey | null => {
    const version = versionOf(end);
    return version === null ? listed(end) : version.key;
  };

  // What the analysis found, as pairs of whole components.
  const components = new Map<string, AnalysedComponent>();
  const found = new Map<string, Map<string, Found>>();
  /**
   * The classes and interfaces each class extends or implements. What an inner class extends counts for the class
   * around it, as a row of the API names that class for all that is in it.
   */
  const parents = new Map<string, Set<string>>();
  for (const component of input.components) {
    const from = whole(component.key);
    if (from === component.key) components.set(from, component);
    for (const reference of component.references) {
      if (reference.to === null) continue;
      const to = whole(reference.to);
      if (to === from) continue;
      if (reference.kind === 'extends' || reference.kind === 'implements') {
        parents.set(from, (parents.get(from) ?? new Set<string>()).add(to));
      }
      const targets = found.get(from) ?? new Map<string, Found>();
      const one = targets.get(to) ?? { vias: new Set<string>(), origins: new Set<string>(), aggregates: new Set() };
      const via = reference.attrs?.['via'];
      if (typeof via === 'string') one.vias.add(via);
      const aggregate = reference.attrs?.['aggregate'];
      if (via === 'soql' && typeof aggregate === 'string') one.aggregates.add(aggregate);
      one.origins.add(reference.origin);
      targets.set(to, one);
      found.set(from, targets);
    }
  }
  /** True for a component the snapshot holds and the analysis read. */
  const analysed = (key: string): boolean => {
    const component = components.get(key);
    if (component === undefined) return false;
    return component.definition !== null && component.attrs !== null;
  };
  /** True for the key of an object the analysis read as a custom setting. */
  const isSetting = (key: string): boolean => typeof components.get(key)?.attrs?.['customSettingsType'] === 'string';
  const mayBeHeld = heldByName(input.listed, () => components.keys());
  /** What a class is below, also through classes between. A chain that comes back to a class ends there. */
  const ancestorsOf = (key: string): ReadonlySet<string> => {
    const above = new Set<string>();
    const next = [key];
    for (let at = next.pop(); at !== undefined; at = next.pop()) {
      for (const parent of parents.get(at) ?? []) {
        if (parent === key || above.has(parent)) continue;
        above.add(parent);
        next.push(parent);
      }
    }
    return above;
  };
  const classes: Classes = { above: ancestorsOf, targets: (key) => [...(found.get(key)?.keys() ?? [])] };

  const notAnalysed = new Map<string, number>();
  let rowsNotMatched = 0;
  /**
   * The components that rows are from and that the org did not list, by type and id: the name the API gives each, the
   * rows from it, and what it refers to of the components the org listed.
   */
  const unlisted = new Map<
    string,
    { type: string; written: string; name: string; rows: number; to: Set<ComponentKey> }
  >();
  let rowsNotHeld = 0;
  let rowsOtherVersion = 0;
  let rowsCompared = 0;
  const reported = new Map<string, CrossCheckPair>();
  for (const row of input.rows) {
    const version = versionOf(row.from);
    const from = version === null ? listed(row.from) : version.key;
    // The type of the component that refers, as the snapshot names it. Without a match, the type the API
    // writes is taken: a row of a class is of a class whether its id is known or not.
    // A record of a custom metadata type has the name of that type as its type, which is no type.
    const type = from !== null ? typeOf(from) : /__mdt$/i.test(row.from.type) ? 'CustomMetadata' : row.from.type;
    if (!analysedTypes.has(type)) {
      notAnalysed.set(type, (notAnalysed.get(type) ?? 0) + 1);
      continue;
    }
    // A row of another version of a flow than the one the snapshot holds says nothing about the one it holds. A
    // flow the snapshot does not hold at all is counted as such below. Here `from` is the flow of the version.
    if (version?.held === false && from !== null && analysed(from)) {
      rowsOtherVersion += 1;
      continue;
    }
    const to = match(row.to);
    if (from === null || to === null) {
      rowsNotMatched += 1;
      // An id the org listed for two components is still an id it listed, and a row without an id, or with a text
      // there that has not the form of one, says nothing of its component. A row from a flow carries the id of a
      // version, and one the org did not name can be of a flow it listed (decision record 0067), so a flow is never
      // told apart. A component the snapshot holds can be the one of the row where the row can name it. Any other id
      // that matches nothing is of a component the org did not list and, as far as its name shows, the snapshot does
      // not hold.
      const told =
        from === null &&
        AN_ID.test(row.from.id) &&
        row.from.type !== 'Flow' &&
        !isListed(row.from.id) &&
        !mayBeHeld(type, row.from);
      if (told) {
        const id = `${type}\u0000${shortId(row.from.id)}`;
        const one = unlisted.get(id) ?? {
          type,
          written: row.from.type,
          name: row.from.namespace === null ? row.from.name : `${row.from.namespace}__${row.from.name}`,
          rows: 0,
          to: new Set<ComponentKey>(),
        };
        one.rows += 1;
        if (to !== null) one.to.add(to);
        unlisted.set(id, one);
      }
    } else if (!analysed(from)) {
      rowsNotHeld += 1;
    } else {
      rowsCompared += 1;
      if (from !== to) reported.set(pairId(from, to), { from, to });
    }
  }

  let agreed = 0;
  let coveredByPart = 0;
  const missed: CrossCheckPair[] = [];
  const notRead: CrossCheckPair[] = [];
  const throughComponent: CrossCheckPair[] = [];
  const throughBundle: CrossCheckPair[] = [];
  const noMetadata: CrossCheckPair[] = [];
  const throughLookup: CrossCheckPair[] = [];
  const byApplication: CrossCheckPair[] = [];
  const ofAggregate: CrossCheckPair[] = [];
  const polymorphic: CrossCheckPair[] = [];
  const recordPage: CrossCheckPair[] = [];
  const notFollowed: CrossCheckPair[] = [];
  const relationshipsNotFollowed = new Set(input.notFollowed ?? []);
  /**
   * The pairs of an object and a page or component that an application assigns to it in an override of an action, as
   * `pairId`. An application can assign several pages to several objects, and each of its pages is taken with each of
   * its objects (decision record 0160).
   */
  const assigned = new Set<string>();
  for (const [from, targets] of found) {
    if (typeOf(from) !== 'CustomApplication') continue;
    const overriding = [...targets].filter(([, one]) => one.vias.has('action-override')).map(([to]) => to);
    const objects = overriding.filter((to) => typeOf(to) === 'CustomObject');
    const pages = overriding.filter((to) => !NOT_A_PAGE.has(typeOf(to)));
    for (const object of objects) for (const page of pages) assigned.add(pairId(object, page));
  }
  /** What `heldBy` found, by the template, the page or the component it was asked for. */
  const held = new Map<string, readonly string[]>();
  /**
   * The Visualforce components of the snapshot that an email template, a page or a Visualforce component holds as a
   * tag, and the pages of the snapshot that a page or a Visualforce component includes, with `apex:include` or
   * `apex:composition` (the `via` `attribute`), also through the components and pages it holds or includes, as keys
   * (decision records 0163, 0198 and 0208).
   */
  const heldBy = (from: string): readonly string[] => {
    if (typeOf(from) !== 'EmailTemplate' && !VISUALFORCE.has(typeOf(from))) return [];
    const known = held.get(from);
    if (known !== undefined) return known;
    const seen = new Set<string>([from]);
    const all: string[] = [];
    for (let level = [from]; level.length > 0;) {
      const next: string[] = [];
      for (const one of level) {
        for (const [to, how] of found.get(one) ?? []) {
          const type = typeOf(to);
          const holds =
            (type === 'ApexComponent' && how.vias.has('tag')) || (type === 'ApexPage' && how.vias.has('attribute'));
          if (!holds || seen.has(to) || !components.has(to)) continue;
          seen.add(to);
          all.push(to);
          next.push(to);
        }
      }
      level = next;
    }
    held.set(from, all);
    return all;
  };
  /** True where the references of `from` name `to`, or a part of `to` where it is an object. */
  const names = (from: string, to: string): boolean => {
    const targets = found.get(from);
    if (targets === undefined) return false;
    if (targets.has(to)) return true;
    return (
      typeOf(to) === 'CustomObject' && [...targets.keys()].some((target) => parentKey(target as ComponentKey) === to)
    );
  };
  /**
   * True where the pair is from an email template, a page or a Visualforce component to what a Visualforce component it
   * holds or a page it includes names, also further, or what a class that such a component or page names, as its
   * controller or one of its extensions, names (decision records 0198 and 0208).
   */
  const throughComponentOf = ({ from, to }: CrossCheckPair): boolean =>
    heldBy(from).some(
      (component) =>
        names(component, to) ||
        [...(found.get(component)?.keys() ?? [])].some((target) => typeOf(target) === 'ApexClass' && names(target, to)),
    );
  /**
   * True where the pair is from an email template that holds a Visualforce component of the snapshot as a tag, to a
   * field or an object that an expression of the component can name, which is not read, as of a page, and no file of
   * the template holds the name of the field or the object as a word: a name the template holds is one the reader of
   * templates read, and stays missed (decision record 0198). Without `names`, none is.
   */
  const unreadOfTemplate = ({ from, to }: CrossCheckPair): boolean => {
    const type = typeOf(to);
    if ((type !== 'CustomField' && type !== 'CustomObject') || input.names === undefined) return false;
    if (typeOf(from) !== 'EmailTemplate' || heldBy(from).length === 0) return false;
    const name = to.slice(to.indexOf(':') + 1);
    return !input.names(from, type === 'CustomField' ? name.slice(name.lastIndexOf('.') + 1) : name);
  };
  /** The bundles the analysis reaches from an Aura component through references between bundles, by the component. */
  const reachedBundles = new Map<string, ReadonlySet<string>>();
  /**
   * True where the pair is from an Aura component to an Aura component or a Lightning web component that the analysis
   * reaches from it through references between such components (decision record 0199). The pair is not one the
   * analysis has, so the target is two steps away or more.
   */
  const throughBundleOf = ({ from, to }: CrossCheckPair): boolean => {
    if (typeOf(from) !== 'AuraDefinitionBundle' || !BUNDLES.has(typeOf(to))) return false;
    let reached = reachedBundles.get(from);
    if (reached === undefined) {
      const seen = new Set<string>([from]);
      for (let level = [from]; level.length > 0;) {
        const next: string[] = [];
        for (const one of level) {
          for (const target of found.get(one)?.keys() ?? []) {
            if (!BUNDLES.has(typeOf(target)) || seen.has(target)) continue;
            seen.add(target);
            next.push(target);
          }
        }
        level = next;
      }
      reached = seen;
      reachedBundles.set(from, reached);
    }
    return reached.has(to);
  };
  /** True where the flow of the pair names a field that leads to the object of the pair (decision record 0159). */
  const lookupOf = ({ from, to }: CrossCheckPair, targets: ReadonlyMap<string, Found> | undefined): boolean =>
    typeOf(from) === 'Flow' &&
    typeOf(to) === 'CustomObject' &&
    [...(targets?.keys() ?? [])].some(
      (target) => typeOf(target) === 'CustomField' && found.get(target)?.get(to)?.vias.has('lookup') === true,
    );
  /**
   * True where one query in brackets of the class or the trigger of the pair that gives rows of `AggregateResult`
   * reads the object of the field of the pair, a lookup or master-detail field of that object whose file says that it
   * leads to another object, and a field of that other object of the name of the field of the pair:
   * `Invoice__r.Status__c` of a line (decision records 0172 and 0201).
   */
  const aggregateOf = ({ from, to }: CrossCheckPair, targets: ReadonlyMap<string, Found> | undefined): boolean => {
    const type = typeOf(from);
    if ((type !== 'ApexClass' && type !== 'ApexTrigger') || typeOf(to) !== 'CustomField') return false;
    const object = parentKey(to as ComponentKey);
    const queries = object === undefined ? undefined : targets?.get(object)?.aggregates;
    if (targets === undefined || queries === undefined) return false;
    const field = fieldOf(to);
    const fields = [...targets].filter(([target]) => typeOf(target) === 'CustomField');
    return [...queries].some((query) => {
      const read = fields.filter(([, one]) => one.aggregates.has(query)).map(([target]) => target);
      // The objects the lookup fields of the object that the query reads lead to.
      const across = new Set<string>();
      for (const lookup of read) {
        if (parentKey(lookup as ComponentKey) !== object) continue;
        for (const [leadsTo, one] of found.get(lookup) ?? []) if (one.vias.has('lookup')) across.add(leadsTo);
      }
      return read.some((target) => {
        const of = parentKey(target as ComponentKey);
        return of !== undefined && of !== object && across.has(of) && fieldOf(target) === field;
      });
    });
  };
  /**
   * True where the flow of the pair refers to a lookup field that can lead to the object of the pair among others, by
   * the description of the org, and no file of the flow holds the name of the object of the pair as a word (decision
   * record 0193). A flow that names the object in a way no reader reads yet keeps its pair an error.
   */
  const polymorphicOf = ({ from, to }: CrossCheckPair, targets: ReadonlyMap<string, Found> | undefined): boolean => {
    const several = input.several;
    if (typeOf(from) !== 'Flow' || typeOf(to) !== 'CustomObject' || several === undefined || input.names === undefined)
      return false;
    const leads = [...(targets?.keys() ?? [])].some((target) => several.get(target)?.has(to) === true);
    return leads && !input.names(from, to.slice(to.indexOf(':') + 1));
  };
  /**
   * True where the pair is from a knowledge article type to a Lightning page whose file says that it is the record page
   * of that object (decision record 0193).
   */
  const recordPageOfPair = ({ from, to }: CrossCheckPair): boolean =>
    typeOf(from) === 'CustomObject' &&
    from.endsWith('__kav') &&
    typeOf(to) === 'FlexiPage' &&
    input.recordPageOf?.(to) === from;
  for (const pair of reported.values()) {
    const targets = found.get(pair.from);
    if (targets?.has(pair.to) === true) {
      agreed += 1;
    } else if (
      typeOf(pair.to) === 'CustomObject' &&
      [...(targets?.keys() ?? [])].some((target) => parentKey(target as ComponentKey) === pair.to)
    ) {
      coveredByPart += 1;
    } else if (expressionOf(pair)) {
      notRead.push(pair);
    } else if (throughComponentOf(pair)) {
      throughComponent.push(pair);
    } else if (throughBundleOf(pair)) {
      throughBundle.push(pair);
    } else if (holdsNoMetadata(pair.to)) {
      noMetadata.push(pair);
    } else if (unreadOfTemplate(pair)) {
      notRead.push(pair);
    } else if (lookupOf(pair, targets)) {
      throughLookup.push(pair);
    } else if (typeOf(pair.from) === 'CustomObject' && assigned.has(pairId(pair.from, pair.to))) {
      byApplication.push(pair);
    } else if (aggregateOf(pair, targets)) {
      ofAggregate.push(pair);
    } else if (polymorphicOf(pair, targets)) {
      polymorphic.push(pair);
    } else if (recordPageOfPair(pair)) {
      recordPage.push(pair);
    } else if (
      APEX_TYPES.has(typeOf(pair.from)) &&
      typeOf(pair.to) === 'CustomObject' &&
      relationshipsNotFollowed.has(pair.from)
    ) {
      notFollowed.push(pair);
    } else {
      missed.push(pair);
    }
  }

  const onlyOrgLens: CrossCheckPair[] = [];
  const reasons = new Map<NotReportedReason, number>();
  for (const [from, targets] of found) {
    const component = components.get(from);
    if (component === undefined || !analysed(from) || !analysedTypes.has(typeOf(from))) continue;
    for (const [to, one] of targets) {
      if (reported.has(pairId(from, to))) continue;
      const reason = notReported(component, to, one, isSetting, classes);
      if (reason === null) onlyOrgLens.push({ from, to });
      else reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
    }
  }

  const byPair = (a: CrossCheckPair, b: CrossCheckPair): number => compare(a.from, b.from) || compare(a.to, b.to);
  // The reading asks for the rows of a type as the API writes it, so the scope names a type that way.
  const wholeTypes = new Set(input.scope?.wholeTypes ?? []);
  const unproven = new Set(input.scope?.unproven ?? []);
  // A reading that kept no scope and is whole read every row of every type, as a refresh takes it (decision record 0179).
  const everyType = (input.scope ?? null) === null && input.readingWhole === true;
  const readWhole = (written: string): boolean => everyType || (wholeTypes.has(written) && !unproven.has(written));
  const notListed = new Map<string, { components: number; rows: number; whole: boolean }>();
  // Two components the org did not list can have one name, as two templates of two folders: their pairs are one.
  const fromNotListed = new Map<string, NotListedPair>();
  for (const { type, written, name, rows, to } of unlisted.values()) {
    const count = notListed.get(type) ?? { components: 0, rows: 0, whole: true };
    notListed.set(type, {
      components: count.components + 1,
      rows: count.rows + rows,
      whole: count.whole && readWhole(written),
    });
    for (const target of to) fromNotListed.set(`${type}\u0000${name}\u0000${target}`, { type, name, to: target });
  }
  return {
    rows: input.rows.length,
    rowsNotAnalysed: [...notAnalysed.values()].reduce((sum, count) => sum + count, 0),
    notAnalysed: [...notAnalysed].sort(([a], [b]) => compare(a, b)).map(([type, rows]) => ({ type, rows })),
    rowsNotMatched,
    notListed: [...notListed].sort(([a], [b]) => compare(a, b)).map(([type, count]) => ({ type, ...count })),
    fromNotListed: [...fromNotListed.values()].sort(
      (a, b) => compare(a.type, b.type) || compare(a.name, b.name) || compare(a.to, b.to),
    ),
    rowsNotHeld,
    rowsOtherVersion,
    rowsCompared,
    pairs: reported.size,
    agreed,
    coveredByPart,
    missed: missed.sort(byPair),
    notRead: notRead.sort(byPair),
    throughComponent: throughComponent.sort(byPair),
    throughBundle: throughBundle.sort(byPair),
    noMetadata: noMetadata.sort(byPair),
    throughLookup: throughLookup.sort(byPair),
    byApplication: byApplication.sort(byPair),
    ofAggregate: ofAggregate.sort(byPair),
    polymorphic: polymorphic.sort(byPair),
    recordPage: recordPage.sort(byPair),
    notFollowed: notFollowed.sort(byPair),
    onlyOrgLens: onlyOrgLens.sort(byPair),
    notReported: [...reasons].sort(([a], [b]) => compare(a, b)).map(([reason, pairs]) => ({ reason, pairs })),
  };
}

/**
 * The issues of an analysis that a comparison gives, one for every pair that was missed: an error where the pair is
 * from a type of `read`, the types an answer counts as analysed, and a warning otherwise. A pair counted apart behind a
 * relationship that was not followed is a warning too (decision record 0183).
 */
export function crossCheckIssues(result: CrossCheck, read: readonly string[]): AnalysisIssue[] {
  const counted = new Set(read);
  const missed = result.missed.map(({ from, to }): AnalysisIssue => {
    const type = typeOf(from);
    // An answer names a type it reads only in part among those it does not cover, where what is not read of it can
    // name what the answer is about. A pair it lacks from such a type is a warning, which bears only on an answer that
    // holds an end of it (decision records 0100 and 0101).
    const error = counted.has(type);
    return {
      severity: error ? 'error' : 'warning',
      code: 'REFERENCE_MISSED',
      message: `Salesforce reports that ${from} refers to ${to}, and the analysis found no such reference.${error ? '' : ` An answer counts the type ${type} as read only in part.`}`,
      componentKey: from,
      details: { from, to, origin: 'dependency-api' } satisfies Record<string, JsonValue>,
    };
  });
  // The object can be the one at the end of a relationship the analysis did not follow, or one the analysis missed.
  // An answer that holds an end of the pair is told so, as by a pair missed from a type read in part.
  const notFollowed = result.notFollowed.map(({ from, to }): AnalysisIssue => ({
    severity: 'warning',
    code: 'REFERENCE_MISSED',
    message: `Salesforce reports that ${from} refers to ${to}, and the analysis found no such reference. The analysis of ${from} did not follow a relationship whose end it does not know, which can lead to ${to}.`,
    componentKey: from,
    details: { from, to, origin: 'dependency-api', apart: 'notFollowed' } satisfies Record<string, JsonValue>,
  }));
  // The snapshot holds no such component, so the warning is of no component. It names the target, as a missed pair
  // does, and bears on an answer of what refers to a component that holds it (decision record 0226).
  const notListed = result.fromNotListed.map(({ type, name, to }): AnalysisIssue => ({
    severity: 'warning',
    code: 'NOT_LISTED',
    message: `Salesforce reports that a component of the type ${type}, which it names "${name}", refers to ${to}. The org listed no component with its id, so the snapshot does not hold it.`,
    componentKey: null,
    details: { type, name, to, origin: 'dependency-api' } satisfies Record<string, JsonValue>,
  }));
  // Where the reading does not show that it read every row of such components, Salesforce may report more of them, or
  // more of what they refer to. That is a warning of the type, of no component and no target, which bears on every
  // answer of what refers to a component.
  const cutOff = result.notListed
    .filter((one) => !one.whole)
    .map(({ type, components, rows }): AnalysisIssue => ({
      severity: 'warning',
      code: 'NOT_LISTED',
      message: `The org did not list ${components === 1 ? 'a component' : `${String(components)} components`} of the type ${type} that Salesforce reports references of, and the reading of the Dependency API does not show that it read every row of such components. More of them may refer to a component of the snapshot.`,
      componentKey: null,
      details: { type, components, rows, cutOff: true, origin: 'dependency-api' } satisfies Record<string, JsonValue>,
    }));
  return [...missed, ...notFollowed, ...notListed, ...cutOff];
}
