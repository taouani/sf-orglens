/**
 * What the variables of classes hold (decision record 0235): a list or a set of texts, or a map of texts to such lists,
 * that only the code of its class fills.
 *
 * A variable keeps what one member of the class puts into it while the others run, in an order that nothing says. So
 * what it can hold is every item that any member puts into it, each once, whatever else happens to it: an item that the
 * code takes out again counts too. What a member puts into a variable can be what another variable holds: such a part is
 * filled in here, once what each member does is known.
 */
import {
  bare,
  conditionsOf,
  besideOthers,
  EVERY_KEY,
  freed,
  freedOfAll,
  freedOfPlace,
  givenBy,
  objectHolds,
  type HeldLists,
  type ObjectReached,
  holdsVariable,
  isPlace,
  holeText,
  itemKey,
  under,
  keyText,
  known,
  listOf,
  listParts,
  madeLater,
  type Text,
  type Texts,
  type AloneVariable,
  variableAlone,
  variablesIn,
  waysOfObjects,
  withHeld,
  GIVEN_BY_NONE,
} from './apex-texts.ts';

/** What a member puts into a variable of a class. */
export interface Put {
  readonly variable: number;
  /** Of a map, the key whose list the items go to. */
  readonly key: Text | undefined;
  /** The list it is given, or that is added to it, one text for each way it can be. */
  readonly list: Texts;
  /**
   * The variable holds a text, and this is what it is where a member that gives it one ends: who calls the member can go
   * on with it (decision record 0259).
   */
  readonly own?: true;
}

/** What the code puts into a variable of a class. */
export interface PutsInto {
  readonly puts: readonly Put[];
  /** Whether the variable can hold something else too. */
  readonly open: boolean;
  /** Whether it holds one text, which its items are the ways of (decision record 0259). */
  readonly text?: true;
}

/** The most pieces of a list that is followed, as of a list that methods fill (`MOST_ADDED` of the resolver). */
export const MOST_PIECES_OF_A_LIST = 4096;

const NOT_KNOWN: Text = holeText(undefined, 'text');

/** What a variable was found to hold. */
interface Holds {
  /** By the key of a map, and by the empty text for a list, the items by what tells them apart. */
  readonly lists: Map<string, Map<string, Text>>;
  /** The keys of a map, as the code makes them: one that metadata holds counts as such among the texts of a value. */
  readonly keys: Map<string, Text>;
  /** Whether the code puts something under a key that is not known, or can change it in a way that is not seen. */
  open: boolean;
}

/** The key of the one list of a variable that is no map. */
const ALONE = '';

/** The items of the list of a key of a map, or its keys (`EVERY_KEY`), or those of the one list of any other variable. */
function itemsOfKey({ lists, keys }: Holds, key: string | undefined): ReadonlyMap<string, Text> | undefined {
  if (key !== EVERY_KEY) return lists.get(key ?? ALONE);
  return new Map([...lists.keys()].map((one) => [one, keys.get(one) ?? keyText(one)]));
}

/**
 * The items of a variable of an object that are read through an expression, `through` (`Piece.through`). What another
 * object is given of them is not tied together as that one is.
 */
const heldThrough = (items: Texts, through: ObjectReached | undefined): Texts =>
  through === undefined ? items : (objectHolds([listOf(items)], through) ?? []).flatMap((way) => listParts(way).items);

/** Whether a text is made of what one of the variables of a group holds, and is not that alone. */
const isMadeOfOne = (item: Text, group: ReadonlySet<number>): boolean =>
  variableAlone(item) === undefined && variablesIn(item).some((one) => group.has(one));

export class HeldVariables {
  private readonly putsOf: (variable: number) => PutsInto;
  private readonly holds = new Map<number, Holds>();
  private readonly reached = new Map<number, ReadonlySet<number>>();
  private readonly made = new Map<string, Texts | null | undefined>();
  /** The parts of the lists that a member puts into a variable, and what an item is with what its variables hold. */
  private readonly partsOf = new WeakMap<Put, readonly ReturnType<typeof listParts>[]>();
  private readonly copies = new WeakMap<Text, Texts>();

  /** How many objects of the class of a variable handed an item of it on, one to the other (`givenOn`). */
  private readonly turns = new WeakMap<Text, number>();
  /** By what hands items on (`givenOn`): the fewest objects that had an item before, by the key of its text alone. */
  private readonly fewest = new WeakMap<Text, Map<string, number>>();

  constructor(putsOf: (variable: number) => PutsInto) {
    this.putsOf = putsOf;
  }

  /**
   * The list a variable holds, the list of a key of a map or that of all its keys (`EVERY_KEY`): one text with every
   * item, `null` where the map holds no list of the key, and `undefined` where nothing is known of it, to which a list
   * that no code puts an item into belongs.
   */
  list(variable: number, key?: string): Texts | null | undefined {
    const id = JSON.stringify([variable, key]);
    if (!this.made.has(id)) this.made.set(id, this.make(variable, key));
    return this.made.get(id);
  }

  private make(variable: number, key: string | undefined): Texts | null | undefined {
    const holds = this.solved(variable);
    const { open } = holds;
    const items = itemsOfKey(holds, key);
    if (items === undefined && key !== undefined && !open) return null;
    if (items === undefined || items.size === 0)
      return this.putsOf(variable).text === true && !open ? [GIVEN_BY_NONE] : undefined;
    const kept: Text[] = [];
    let pieces = 0;
    for (const item of items.values()) {
      pieces += item.length + 1;
      if (pieces > MOST_PIECES_OF_A_LIST) break;
      kept.push(item);
    }
    const whole = kept.length === items.size && !open;
    // What code that is not known gives an object, it gives none that a member of the snapshot makes and keeps.
    const others = kept.length === items.size ? under([NOT_KNOWN], [givenBy('')]) : [NOT_KNOWN];
    const all = whole ? kept : [...kept, ...others];
    return this.putsOf(variable).text === true ? [listOf(all)] : waysOfObjects(all);
  }

  private solved(variable: number): Holds {
    const known = this.holds.get(variable);
    if (known !== undefined) return known;
    // The variables whose lists go round between them, as each is a copy of another: what each holds is what any holds.
    const group = new Set([variable]);
    for (const one of this.reach(variable)) if (this.reach(one).has(variable)) group.add(one);
    for (const one of group) for (const next of this.nextOf(one)) if (!group.has(next)) this.solved(next);
    for (const one of group) this.holds.set(one, { lists: new Map(), keys: new Map(), open: this.putsOf(one).open });
    for (let changed = true; changed;) {
      changed = false;
      for (const one of group) {
        for (const put of this.putsOf(one).puts) if (this.take(one, put, group)) changed = true;
      }
    }
    // A text that a member makes of the one that a variable holds, as `query = query + part` does, is made of each text
    // that is made of none, once. A list that is made so could grow at every turn (`copied`).
    const texts = [...group].filter((one) => this.putsOf(one).text === true);
    const before = new Map(texts.map((one) => [one, [...(this.holds.get(one)?.lists.get(ALONE)?.values() ?? [])]]));
    for (const one of texts) for (const put of this.putsOf(one).puts) this.take(one, put, group, before);
    return this.holds.get(variable) ?? { lists: new Map(), keys: new Map(), open: true };
  }

  /** The variables whose lists the code puts into a variable, or uses as a key of it. */
  private nextOf(variable: number): Set<number> {
    return new Set(
      this.putsOf(variable).puts.flatMap(({ key, list }) =>
        [...(key === undefined ? [] : [key]), ...list].flatMap(variablesIn),
      ),
    );
  }

  /** The variables that a variable can hold something of, through any number of others. */
  private reach(variable: number): ReadonlySet<number> {
    const known = this.reached.get(variable);
    if (known !== undefined) return known;
    const all = this.nextOf(variable);
    // A set gives what is added to it while it is read.
    for (const one of all) for (const next of this.nextOf(one)) all.add(next);
    this.reached.set(variable, all);
    return all;
  }

  /** Takes what a member puts into a variable, and says whether the variable holds more for it. */
  private take(variable: number, put: Put, group: ReadonlySet<number>, before?: ReadonlyMap<number, Texts>): boolean {
    const { key, list } = put;
    const lists =
      this.partsOf.get(put) ?? list.map(besideOthers).flatMap((way) => (way === undefined ? [] : [listParts(way)]));
    this.partsOf.set(put, lists);
    const holds = this.holds.get(variable);
    if (holds === undefined) return false;
    let changed = false;
    const keys = key === undefined ? [ALONE] : [];
    for (const one of key === undefined ? [] : this.copied(variable, key, group)) {
      const text = known(one);
      if (text !== undefined) {
        keys.push(text);
        holds.keys.set(text, freed(one));
      } else if (!holds.open) {
        holds.open = true;
        changed = true;
      }
    }
    for (const name of keys) {
      const items = holds.lists.get(name) ?? new Map<string, Text>();
      const { size } = items;
      holds.lists.set(name, items);
      const isText = this.putsOf(variable).text === true;
      const add = (item: Text): void => {
        const free = isText ? freedOfPlace(item) : freedOfAll(item);
        const id = itemKey(free);
        if (items.has(id)) return;
        items.set(id, free);
        const turn = this.turns.get(item);
        if (turn !== undefined) this.turns.set(free, turn);
      };
      for (const { before: start, items: own } of lists) {
        if (start.length > 0) for (const item of this.copied(variable, start, group)) add(item);
        for (const item of own) {
          const isMadeOf = isText && isMadeOfOne(item, group);
          if (isMadeOf !== (before !== undefined)) continue;
          for (const one of this.copied(variable, item, group, before)) add(one);
        }
      }
      if (items.size > size) changed = true;
    }
    // An item that is made of no variable of the group is the same at every turn.
    if (key === undefined) {
      const isOfGroup = (item: Text): boolean => variablesIn(item).some((one) => group.has(one));
      this.partsOf.set(
        put,
        lists.map(({ before: start, items }) => ({
          before: isOfGroup(start) ? start : [],
          items: items.filter(isOfGroup),
        })),
      );
    }
    return changed;
  }

  /**
   * What an object of a class is given of what a variable of another object of the class holds, where `item` says who
   * gives it (decision record 0259). What the other object ties together stays so. A text that the item has given the
   * object is not given again from an object that others handed it on to: a copy of a copy would hold more each time.
   */
  private givenOn(variable: number, item: Text, { through }: Pick<AloneVariable, 'through'>): Texts {
    const fewest = this.fewest.get(item) ?? new Map<string, number>();
    this.fewest.set(item, fewest);
    const all = [...(this.holds.get(variable)?.lists.get(ALONE)?.values() ?? [])];
    return all.flatMap((one) => {
      const turn = this.turns.get(one) ?? 0;
      const id = itemKey(bare(one));
      if ((fewest.get(id) ?? turn) < turn) return [];
      const texts = under(heldThrough([one], through), conditionsOf(item));
      if (texts.length > 0) fewest.set(id, turn);
      for (const text of texts) this.turns.set(text, turn + 1);
      return texts;
    });
  }

  /**
   * An item, or what stands for a whole list, with what the variables in it hold: every item of a variable that it is
   * alone, as methods of a text change it, and else the item with each text of the variables. An item that is made of the
   * list of a variable that it goes into again would grow at every turn, so the variable is a part that is not known
   * there, and so is an item that is changed on such a way. A variable that is put into itself holds nothing more, but
   * where the code gives one object what another one of its class holds, as `new Query(object)` in a method that copies a
   * query does. What goes round between several says no longer who gave it: each turn would add who does.
   */
  private copied(into: number, item: Text, group: ReadonlySet<number>, before?: ReadonlyMap<number, Texts>): Texts {
    if (!holdsVariable(item)) return [item];
    const alone = variableAlone(item);
    if (alone?.changed !== undefined && group.has(alone.variable)) return [NOT_KNOWN];
    if (alone?.variable === into && alone.key === undefined) {
      const isOfOther = alone.through !== undefined || conditionsOf(item).some(isPlace);
      return isOfOther ? this.givenOn(into, item, alone) : [];
    }
    if (alone !== undefined) {
      const holds: Holds = this.holds.get(alone.variable) ?? { lists: new Map(), keys: new Map(), open: true };
      const { open } = holds;
      const items = itemsOfKey(holds, alone.key);
      if (items === undefined) {
        return (alone.key !== undefined && !open) || (alone.key === undefined && group.has(alone.variable))
          ? []
          : under([NOT_KNOWN], conditionsOf(item));
      }
      const none = items.size === 0 && !group.has(alone.variable);
      const made = madeLater(open || none ? [...items.values(), NOT_KNOWN] : [...items.values()], alone.changed);
      if (group.has(alone.variable)) return made.map(freed);
      const given = heldThrough(made, alone.through);
      // Who gives the item is who gives it of each text of the variable.
      return under(given, conditionsOf(item));
    }
    const heldLists: HeldLists = (variable, key, _given, _at, through) => {
      const items = group.has(variable) ? (before?.get(variable) ?? []) : undefined;
      if (items?.length === 0) return undefined;
      const list = items === undefined ? this.list(variable, key) : [listOf(items)];
      return list === undefined || list === null || through === undefined ? list : objectHolds(list, through);
    };
    // What it is made of is known before the turns, so it is the same in each of them.
    const known = before === undefined ? this.copies.get(item) : undefined;
    const made = known ?? withHeld(item, heldLists);
    if (before === undefined) this.copies.set(item, made);
    return made;
  }
}
