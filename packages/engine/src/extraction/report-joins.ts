/**
 * What a join of a report type leads to (decision records 0077 and 0251): the objects the fields of its table can be
 * of, and what the join refers to.
 *
 * A join is a child relationship of the object before it, and most are named as a query names one, `Contacts` or
 * `Lines__r`. A report type also joins what no child relationship of that name is known for, in forms that no
 * description of an object and no file says:
 *
 * - `Case$OwnerId`: the records of `Case` whose lookup field `OwnerId` leads to the object, where the relationship of
 *   that field has no name.
 * - `Activities`: the tasks and events together, whose fields are those of `Activity`.
 * - `FeedItems`: the posts, which a field `ParentId` leads to the object.
 * - The name of an object, such as `KnowledgeArticleVersion`: the records of that object. The relationship of a custom
 *   lookup field ends with `__r`, so the field behind such a name is one of Salesforce, and only the object is known.
 *
 * The campaign members of a contact, a lead or an account are its campaign history: a column of that table is a field of
 * the campaign member or of its campaign, and nothing in the file says of which.
 */
import { foldName } from '../core/keys.ts';
import type { ObjectModel, Target } from './model.ts';
import { isCustomName } from './names.ts';

/** Where the joins of a report type lead, from its object on. */
export interface Table {
  /** The objects a field of the table can be of. More than one only for a campaign history. */
  readonly objects: readonly string[];
  /** True where a join on the way is read by a name that only says which object it leads to. */
  readonly guessed: boolean;
}

/** A table behind a join, with what the join refers to: the lookup field, or the object where the field is not known. */
interface Joined extends Table {
  readonly target: Target;
}

/** The name of a lookup field after that of the object it is of, as `Case$OwnerId`. */
const CHILD_AND_LOOKUP = /^([^$]+)\$([^$]+)$/;
/** The name of an object of articles, which has a suffix without being a custom object: `Knowledge__kav`. */
const ARTICLES = /__kav$/i;
/**
 * The lookup fields of a campaign member to the record that is the member, as keys end. An account can be one where the
 * org has turned that on.
 */
const MEMBER_IS: ReadonlySet<string> = new Set([
  'campaignmember.accountid',
  'campaignmember.contactid',
  'campaignmember.leadid',
]);

/** The table that a report type starts at: its own object. */
export const tableOf = (object: string): Table => ({ objects: [object], guessed: false });

/** The table behind the join `name` of the table `from`, or `null` where nothing says where it leads. */
export function join(model: ObjectModel, from: Table, name: string): Joined | null {
  const { guessed } = from;
  const [, child, lookup] = CHILD_AND_LOOKUP.exec(name) ?? [];
  if (child !== undefined && lookup !== undefined) {
    return { objects: [child], guessed, target: model.field(child, lookup) };
  }
  const found = from.objects.flatMap((object) => {
    const one = model.childRelationship(object, name);
    return one === null ? [] : [one];
  });
  const [first, ...more] = found;
  // Both objects of a campaign history have a relationship of this name, and nothing says which one is joined.
  if (more.length > 0) return null;
  if (first !== undefined) {
    const { field, object } = first;
    const isHistory = field.to !== null && MEMBER_IS.has(field.to.slice(field.to.indexOf(':') + 1));
    return { objects: isHistory ? [object, 'Campaign'] : [object], guessed, target: field };
  }
  const folded = foldName(name);
  if (folded === 'activities') return { objects: ['Activity'], guessed, target: model.object('Activity') };
  if (folded === 'feeditems') {
    return { objects: ['FeedItem'], guessed, target: model.field('FeedItem', 'ParentId') };
  }
  const ofSalesforce = !isCustomName(name) || ARTICLES.test(name);
  if (ofSalesforce && (model.knowsObject(name) || model.listedOnly(name))) {
    const target = model.object(name);
    // An object of articles that only a lookup field names is not found.
    if (target.to !== null) return { objects: [name], guessed: true, target };
  }
  return null;
}
