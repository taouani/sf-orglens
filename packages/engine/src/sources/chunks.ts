/**
 * Plans the retrieve of an org: which components are asked for by name, and
 * in which chunks.
 *
 * Salesforce hands out at most 10,000 files and about 39 MB per retrieve,
 * and says how large a retrieve is only once it has failed. So a chunk is
 * planned well below the limits, by a weight that estimates the files of
 * each member. A chunk that fails anyway is split in two (`splitMembers`).
 *
 * Every member is named. A wildcard leaves out standard objects and
 * components of installed packages, and nothing would say so.
 */
import { foldName } from '../core/keys.ts';
import type { Inventory } from './inventory.ts';
import { loadSourceLibrary } from './library.ts';
import type { ListedComponent, Member } from './metadata-api.ts';
import { byCodeUnit } from './tree.ts';

/** The weight a chunk is filled up to. One unit is about one file. */
export const DEFAULT_CHUNK_WEIGHT = 3_000;

/**
 * The types whose file, as far as is known, an org hands out with only the entries of the other components its
 * retrieve asks for: the translations (decision record 0154). Run 45 of "Live org" showed a translation of an object
 * and the translations of a language differ between two snapshots of the test org whose chunks differed. A snapshot of
 * an org holds such a file as its chunk gave it, so two snapshots whose chunks differ can differ in it for that alone.
 * The other three are here by their kind, which no run showed.
 */
export const RETRIEVE_DEPENDENT_TYPES: ReadonlySet<string> = new Set([
  'CustomFieldTranslation',
  'CustomObjectTranslation',
  'GlobalValueSetTranslation',
  'StandardValueSetTranslation',
  'Translations',
]);

/**
 * Of `RETRIEVE_DEPENDENT_TYPES`, the types the org does not list and hands out as parts of another: the translation of
 * a field, in that of its object. A chunk can then make one come or go, not only change (decision record 0154).
 */
export const RETRIEVE_DEPENDENT_PARTS: ReadonlySet<string> = new Set(['CustomFieldTranslation']);

/**
 * The estimated number of files of one component, for types that have
 * more than the usual two or that are large. These are estimates, not
 * measurements. A wrong one costs a split, not a wrong snapshot.
 */
const WEIGHT: Readonly<Record<string, number>> = {
  AuraDefinitionBundle: 8,
  LightningComponentBundle: 6,
  ExperienceBundle: 50,
  DigitalExperienceBundle: 50,
  SiteDotCom: 50,
  StaticResource: 20,
  Document: 10,
  ContentAsset: 10,
  Profile: 20,
  PermissionSet: 10,
  Flow: 4,
};
const DEFAULT_WEIGHT = 2;

const idOf = (member: Member): string => `${member.type}\n${member.fullName}`;

/** What stands between the prefix of a package and the name of a component of it. */
const AFTER_PREFIX = '__';

/**
 * The types whose components are never held under their listed name where they come back without the prefix of their
 * package (`heldUnderListedName` of `store/journal.ts`, decision record 0138).
 */
export const NOT_HELD_TYPES: ReadonlySet<string> = new Set(['Flow', 'FlowDefinition']);

/**
 * The members to retrieve, sorted by type and name, each with its weight.
 *
 * - A component of a `top` type is a member.
 * - A folder is a member under the type of what it holds.
 * - A part is not a member: it comes with its parent. If the org lists a part and not its parent, the parent
 *   becomes a member. Fields of a standard object are the usual case.
 */
export function membersOf(inventory: Inventory): { member: Member; weight: number }[] {
  const roles = new Map(inventory.types.map((type) => [type.type, type]));
  const weights = new Map<string, { member: Member; weight: number }>();
  const add = (member: Member, weight: number): void => {
    const entry = weights.get(idOf(member));
    if (entry === undefined) weights.set(idOf(member), { member, weight });
    else entry.weight += weight;
  };

  const parts: { parent: Member }[] = [];
  for (const item of inventory.items) {
    const type = roles.get(item.type);
    if (type === undefined) continue;
    if (type.role === 'top') {
      add({ type: item.type, fullName: item.fullName }, WEIGHT[item.type] ?? DEFAULT_WEIGHT);
    } else if (type.role === 'folder' && type.of !== null) {
      add({ type: type.of, fullName: item.fullName }, 1);
    } else if (type.role === 'part' && type.of !== null) {
      // The name of a part starts with the name of its parent. A part without that, such as a custom label,
      // belongs to a parent the org lists by its own name.
      const dot = item.fullName.indexOf('.');
      if (dot > 0) parts.push({ parent: { type: type.of, fullName: item.fullName.slice(0, dot) } });
    }
  }
  // A parent weighs one file more for each of its parts.
  for (const { parent } of parts)
    add(parent, weights.has(idOf(parent)) ? 1 : (WEIGHT[parent.type] ?? DEFAULT_WEIGHT) + 1);

  return [...weights.values()].sort(
    (a, b) => byCodeUnit(a.member.type, b.member.type) || byCodeUnit(a.member.fullName, b.member.fullName),
  );
}

/**
 * The name a component of a package comes back under: without the prefix of the package, where the org states that
 * prefix and the name starts with it (decision record 0047). Any other component keeps its name.
 */
function shortNameOf(item: Pick<ListedComponent, 'fullName' | 'namespacePrefix'>): string {
  const prefix = item.namespacePrefix;
  return prefix !== null && prefix !== '' && item.fullName.startsWith(`${prefix}__`)
    ? item.fullName.slice(prefix.length + 2)
    : item.fullName;
}

/**
 * The turn of each member that shares the name it comes back under with another component of its type: two packages
 * with a component of the same name, or a package and a component of the org's own of that name. The components of
 * packages come first, by name, and the org's own one last: where both come back under the same name and their files
 * are stored over each other, those of the org's own are kept. The first has the turn 0, as every other member, the
 * second 1, and so on (decision record 0138).
 *
 * Where the component of a package can be held under its listed name, names are compared without case, as Salesforce
 * compares them: an own `Chip` and a package's `alpha__chip` come back under one name too. Not so for a type with
 * parts, a type of `NOT_HELD_TYPES` and a name with a dot or a slash, which keep the name they come back under: two of
 * them that differ only in case are asked for in one retrieve, as before, since apart their files would be stored under
 * two paths for one key (decision record 0142). For the same reason, the org's own components whose names differ only
 * in case, such as `Chip` and `chip`, share one turn, after those of packages (decision record 0145).
 */
function turnsOf(inventory: Inventory): Map<string, number> {
  const top = new Set(inventory.types.filter((type) => type.role === 'top').map((type) => type.type));
  const withParts = new Set(inventory.types.filter((type) => type.role === 'part').map((type) => type.of));
  const byShortName = new Map<string, { id: string; own: boolean }[]>();
  for (const item of inventory.items) {
    if (!top.has(item.type)) continue;
    const short = shortNameOf(item);
    const folds = !withParts.has(item.type) && !NOT_HELD_TYPES.has(item.type) && !/[./]/.test(short);
    const key = `${item.type}\n${folds ? foldName(short) : short}`;
    byShortName.set(key, [...(byShortName.get(key) ?? []), { id: idOf(item), own: short === item.fullName }]);
  }
  const turns = new Map<string, number>();
  for (const group of byShortName.values()) {
    const ofPackages = group.filter(({ own }) => !own).sort((a, b) => byCodeUnit(a.id, b.id));
    if (group.length < 2 || ofPackages.length === 0) continue;
    ofPackages.forEach(({ id }, turn) => turns.set(id, turn));
    for (const { id, own } of group) if (own) turns.set(id, ofPackages.length);
  }
  return turns;
}

/**
 * The members that are asked for in one retrieve, by a key of their group: members of one type whose names are the same
 * once folded, or where one is the other behind a prefix and two underscores, as an own `Chip` and `chip` or an object
 * and a copy of it in a package whose name differs only in case. Within a turn, they are such components of the org's
 * own, or such components that keep the name they come back under (decision record 0142, point 2). Salesforce hands
 * out one of them in one retrieve, and apart both would come back, under two paths for one key, so a chunk is never cut
 * between them (decision record 0145). A member that is in no such group is a group of its own.
 */
function groupOf(members: readonly Member[]): (member: Member) => string {
  const names = new Set(members.map((member) => `${member.type}\n${foldName(member.fullName)}`));
  return (member) => {
    const folded = foldName(member.fullName);
    const at = folded.indexOf(AFTER_PREFIX);
    const behind = at > 0 ? `${member.type}\n${folded.slice(at + AFTER_PREFIX.length)}` : undefined;
    return behind !== undefined && names.has(behind) ? behind : `${member.type}\n${folded}`;
  };
}

/**
 * The chunks of a retrieve: the members in order, each chunk filled up to the weight. A member that weighs more than a
 * whole chunk is one alone. Salesforce hands out the files of two components that come back under the same name only
 * once, so such components are never in one chunk: the first of them is where its name puts it, the second in a
 * chunk after all those, and so on (`turnsOf`, decision record 0138). Members of a turn whose names differ only in
 * case are in one chunk, where the first of them is, and weigh there together (`groupOf`, decision record 0145).
 */
export function planChunks(inventory: Inventory, chunkWeight = DEFAULT_CHUNK_WEIGHT): Member[][] {
  const turns = turnsOf(inventory);
  const members = membersOf(inventory);
  let last = 0;
  for (const turn of turns.values()) last = Math.max(last, turn);
  const chunks: Member[][] = [];
  for (let turn = 0; turn <= last; turn += 1) {
    const ofTurn = members.filter(({ member }) => (turns.get(idOf(member)) ?? 0) === turn);
    const group = groupOf(ofTurn.map(({ member }) => member));
    const weights = new Map<string, number>();
    for (const { member, weight } of ofTurn) weights.set(group(member), (weights.get(group(member)) ?? 0) + weight);
    const chunkOf = new Map<string, Member[]>();
    let current: Member[] = [];
    let filled = 0;
    for (const { member } of ofTurn) {
      const key = group(member);
      const placed = chunkOf.get(key);
      if (placed !== undefined) {
        placed.push(member);
        continue;
      }
      const weight = weights.get(key) ?? 0;
      if (current.length > 0 && filled + weight > chunkWeight) {
        chunks.push(current);
        current = [];
        filled = 0;
      }
      chunkOf.set(key, current);
      current.push(member);
      filled += weight;
    }
    if (current.length > 0) chunks.push(current);
  }
  return chunks;
}

let partTypes: Promise<ReadonlyMap<string, string>> | undefined;

/**
 * The types of parts that can be asked for by their own names and stored beside each other, each with the type
 * of its parent: `CustomField` with `CustomObject`.
 *
 * These are the parts of the types the Salesforce library keeps with a file for every part. Salesforce hands a
 * part out in the file of its parent, and of such a parent every part is written to a file of its own, so two
 * retrieves with parts of one parent do not replace each other's parts. The rules of a `Workflow` are parts
 * too, and stay in the one file of their parent: they are not among these types.
 */
export function partsWithOwnFiles(): Promise<ReadonlyMap<string, string>> {
  partTypes ??= loadSourceLibrary().then(({ registry }) => {
    const found = new Map<string, string>();
    for (const type of Object.values(registry.types)) {
      if (type.strategies?.transformer !== 'decomposed') continue;
      for (const child of Object.values(type.children?.types ?? {})) found.set(child.name, type.name);
    }
    return found;
  });
  return partTypes;
}

/**
 * The two halves of the members of a chunk that failed, in order. Members whose names differ only in case stay in one
 * half (`groupOf`, decision record 0145): the first half takes the groups of the first members until the next would
 * take it past half of the members. A chunk of one member, or of one such group, cannot be split.
 */
export function splitMembers(members: readonly Member[]): [Member[], Member[]] {
  const group = groupOf(members);
  const sizes = new Map<string, number>();
  for (const member of members) sizes.set(group(member), (sizes.get(group(member)) ?? 0) + 1);
  const middle = Math.ceil(members.length / 2);
  const inFirst = new Set<string>();
  let taken = 0;
  for (const member of members) {
    const key = group(member);
    if (inFirst.has(key)) continue;
    const size = sizes.get(key) ?? 0;
    if (taken > 0 && taken + size > middle) break;
    inFirst.add(key);
    taken += size;
  }
  return [
    members.filter((member) => inFirst.has(group(member))),
    members.filter((member) => !inFirst.has(group(member))),
  ];
}
