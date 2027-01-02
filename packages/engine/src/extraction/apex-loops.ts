/**
 * What the rounds of a loop make of a text, or of a list of texts, that a variable holds (decision record 0232).
 *
 * The resolver of Apex reads the body of a loop as if it ran once or not at all, and again where a later round starts
 * with more. What a round adds to a text or a list is put after what the variable held before the loop and after what
 * the loop gives it in its place, and never after what an earlier round made by adding: nothing grows from round to
 * round, and every name that a round adds is in a text of its own.
 */
import {
  canHold,
  type Condition,
  conditionKey,
  conditionsOf,
  distinct,
  holeText,
  inOneList,
  isCutShort,
  itemKey,
  joined,
  OTHERS,
  OWN,
  QUERY_WORDS,
  type Text,
  type Texts,
  textKey,
  under,
} from './apex-texts.ts';
import { notesOn } from './noted.ts';

/** What a text holds, as far as it tells whether other texts hold it too (`Held`). */
interface Read {
  /** Its characters, with a sign of its own for each part that is not known. */
  readonly source: string;
  /** Its names, in lower case. A path such as `Owner.Name` is one name, and so is a part that a call gives. */
  readonly names: ReadonlySet<string>;
  /** Those of them, and of its marks, that hold a part that is not known: a call can give what makes no query of it. */
  readonly unknown: readonly string[];
  /** What it starts with, where that is no name, and the name after each `FROM`. */
  readonly start: string;
  readonly objects: readonly string[];
  /**
   * The words of the language of queries, the numbers and the signs in it, but what stands between two parts, and what
   * is no name of the query: a text in quotes, a variable after a colon and a second name of a part, as in `COUNT(Id) n`.
   */
  readonly marks: ReadonlySet<string>;
  /** The words that say how the query runs and what its rows are: they count in what holds a name as in what it holds. */
  readonly way: string;
  /**
   * It is one word alone, or holds a sign that a query lacks: it can be a key or an address, and only the same characters
   * say what it says. One that holds such a sign is one name.
   */
  readonly whole: boolean;
  /** It has more brackets of one kind than of the other. */
  readonly open: boolean;
  /** It is no query, whatever comes after it: a comma, an `AND` or an `OR` stands where its first part should. */
  readonly broken: boolean;
  /** The keys of the conditions it is made under, and whether they can hold at once. */
  readonly conditions: ReadonlySet<string>;
  readonly canBe: boolean;
}

const READ = notesOn<Text, Read>();

/**
 * Starts a part that is not known, which is of the word it stands in. A parameter is one of its own, and so are the list of
 * a variable of a class, what a method of a text makes of either, and each item of a list beside the list as one text.
 */
const HOLE = '\uE000';
const holeIn = (piece: Extract<Text[number], { k: 'hole' }>): string => {
  const { param, arg, variable, key = '', changed, spread, wraps } = piece;
  const isPlain = changed === undefined && spread === undefined && wraps === undefined;
  const made = isPlain ? key : key + JSON.stringify(wraps === undefined ? [changed, spread] : [changed, spread, wraps]);
  return `${HOLE}${[param, arg, variable, ...Array.from(made, (char) => char.charCodeAt(0))].map(String).join('_')}`;
};

function readOf(text: Text): Read {
  const known = READ.get(text);
  if (known !== undefined) return known;
  const source = text
    .map((piece) => (piece.k === 'chars' ? piece.text : piece.item === true ? ITEM : holeIn(piece)))
    .join('');
  let names = new Set<string>();
  const objects: string[] = [];
  const marks = new Set<string>();
  const words = source.match(WORDS) ?? [];
  const way = new Set<string>();
  let depth = 0;
  words.forEach((word, index) => {
    const before = words[index - 1] ?? '';
    const lower = word.toLowerCase();
    if (word === '(') depth += 1;
    else if (word === ')') depth -= 1;
    else if (isName(word) && before !== ')' && !isName(before)) {
      names.add(lower);
      if (before.toLowerCase() === 'from') objects.push(lower);
    } else if (!BETWEEN.has(lower)) marks.add(QUERY_WORDS.has(lower) ? lower : word);
    if (WAYS.has(lower)) way.add(lower);
  });
  const [start = ''] = words;
  const hasSign = words.some((word) => NO_QUERY.test(word));
  if (hasSign) names = new Set([source]);
  const conditions = conditionsOf(text);
  const read: Read = {
    source,
    names,
    unknown: [...names, ...marks].filter((name) => name.includes(HOLE)),
    start: isName(start) || start === ITEM ? '' : start.toLowerCase(),
    objects,
    marks,
    way: [...way].sort().join(' '),
    whole: hasSign || words.length === 1,
    open: depth !== 0,
    broken: /^\s*(?:select\s*)?(?:,|(?:and|or)\b)/i.test(source),
    conditions: new Set(conditions.map(conditionKey)),
    canBe: conditions.length === 0 || canHold(conditions),
  };
  READ.set(text, read);
  return read;
}

/** Starts an item of a list. */
const ITEM = '\uE001';

/** A text in quotes, a variable after a colon, a name, a number or a word, and any other sign. */
const WORDS = /'(?:[^'\\]|\\.)*'?|:\s*[\w.\uE000]+|[\w.\uE000]+|[^\s\w.\uE000]/g;

/** A sign that stands in no query outside of quotes. */
const NO_QUERY = /^[^\w\s.,()<>=!':\uE000\uE001]$/;

const isName = (word: string): boolean =>
  /^[\w.\uE000]*[a-z\uE000]/i.test(word) && !QUERY_WORDS.has(word.toLowerCase());

/** What stands between two parts of a query, or between two items of a list. */
const BETWEEN: ReadonlySet<string> = new Set([',', 'and', 'or', ITEM]);

/** The words that say with which access a query runs, and those that make rows of another type. */
const WAYS: ReadonlySet<string> = new Set([
  ...['user_mode', 'system_mode', 'security_enforced'],
  ...['avg', 'count', 'count_distinct', 'group', 'max', 'min', 'sum'],
]);

/** Whether every one of `some` is in `all`. */
const within = (some: Iterable<string>, all: ReadonlySet<string>): boolean => {
  for (const one of some) if (!all.has(one)) return false;
  return true;
};

/** Texts, by the names they hold, to tell whether another text holds a name that they lack. */
class Held {
  private readonly keys = new Set<string>();
  private readonly byName = new Map<string, Read[]>();
  private readonly isList: boolean;

  constructor(texts: Texts, isList: boolean) {
    this.isList = isList;
    for (const text of texts) this.add(text);
  }

  add(text: Text): void {
    this.keys.add(itemKey(text));
    const read = readOf(text);
    for (const name of read.whole ? [read.source, ...read.names] : read.names) {
      const known = this.byName.get(name);
      if (known === undefined) this.byName.set(name, [read]);
      else known.push(read);
    }
  }

  /**
   * Whether a text says nothing that these do not: it is one of them, or each of its names stands in one of them that
   * starts as it does, reads the same object and is as much of a query as it is. What starts with a comma, an `AND` or
   * an `OR` can stand after another part only, which a text without it can be.
   */
  has(text: Text): boolean {
    return this.holds(text) || this.holdsNamesOf(text);
  }

  /** Whether a text is one of these, character by character. */
  holds(text: Text): boolean {
    return this.keys.has(itemKey(text));
  }

  holdsNamesOf(text: Text): boolean {
    const read = readOf(text);
    // Which object a name of a query in a query, or of a search, is of depends on more than one word.
    if (read.names.size === 0 || read.objects.length > 1 || read.marks.has('find')) return false;
    const { whole, source, conditions } = read;
    if (whole) {
      const same = this.byName.get(source)?.filter((one) => one.source === source);
      return same?.some((one) => within(one.conditions, conditions)) === true;
    }
    return [...read.names].every((name) => this.byName.get(name)?.some((one) => this.covers(one, read)) === true);
  }

  private covers(one: Read, other: Read): boolean {
    return (
      (this.isList || one.start === other.start || BETWEEN.has(other.start)) &&
      one.objects.length === other.objects.length &&
      one.objects[0] === other.objects[0] &&
      one.way === other.way &&
      (other.open || !one.open) &&
      (other.broken || !one.broken) &&
      one.unknown.every((name) => other.unknown.includes(name)) &&
      within(other.marks, one.marks) &&
      within(one.conditions, other.conditions)
    );
  }
}

const HELD = notesOn<Texts, Held>();

function heldIn(texts: Texts, isList: boolean): Held {
  const known = HELD.get(texts);
  if (known !== undefined) return known;
  const held = new Held(texts, isList);
  HELD.set(texts, held);
  return held;
}

/** `kept`, and after it each of `more` that holds something it lacks. */
export function besides(kept: Texts, more: Texts, isList: boolean): Texts {
  const held = heldIn(kept, isList);
  const all = [...kept, ...more.filter((way) => !held.has(way))];
  const known = all.filter((way) => way !== OTHERS);
  return distinct(known.length < all.length ? [...known, OTHERS] : all);
}

/** A text with `way` where `part` has the text of the variable (`OWN`). */
const put = (part: Text, way: Text): Text =>
  part.flatMap((piece) =>
    piece.k === 'hole' && piece.own === true ? (under([way], piece.under ?? [])[0] ?? []) : [piece],
  );

/** What starts, or ends, with a sign that ties a name to the next one. */
const TIES = /^[._|#~-]|(?:[._|#~-]|\w:)$/;

/**
 * Where a part that is added to a text makes one name with what an earlier round added, as `path + 'Parent.'` and
 * `key + '_' + name` do, or the same in front of the text: the text of the variable with a part that is not known where
 * that stands. Several rounds make one name of what they add, which none of them makes alone.
 */
function tiesOf(part: Text): Text[] {
  const at = part.findIndex((piece) => piece.k === 'hole' && piece.own === true);
  if (at === -1) return [];
  const isTied = (pieces: Text): boolean =>
    TIES.test(pieces.map((piece) => (piece.k === 'chars' ? piece.text : 'x')).join(''));
  const between = holeText(undefined, 'text');
  return [
    ...(isTied(part.slice(0, at)) ? [[...between, ...OWN]] : []),
    ...(isTied(part.slice(at + 1)) ? [[...OWN, ...between]] : []),
  ];
}

/** The most texts that are looked at one by one: more are put together as they are (`joined`). */
const MOST_CHOSEN = 1024;

/**
 * What an assignment makes of `ways`, what a variable holds: each of `added` with the text of the variable where the
 * part has `OWN`. In a later round, `kept` is what the earlier ones made so, which the variable holds too. Then a text
 * that says nothing that `kept` and the texts chosen before it do not say is left out, so that a loop that also gives
 * the variable a text of its own, as `if (q == null) q = f; else q += ', ' + f;` does, makes no text of every two names.
 * Of the texts of a kind that are all left out, the shortest stands for them, for what is added to it next.
 */
export function grown(ways: Texts, added: Texts, kept: Texts | undefined, isList: boolean): Texts {
  const parts =
    kept === undefined || isList
      ? added
      : [...added, ...added.flatMap((part) => tiesOf(part).map((tie) => put(part, tie)))];
  if (kept === undefined || ways.length < 2 || isCutShort(ways) || ways.length * parts.length > MOST_CHOSEN) {
    return made(ways, parts);
  }
  // Each part with another way first, so that few texts hold every name of both.
  const [most, least] = [Math.max(ways.length, parts.length), Math.min(ways.length, parts.length)];
  const all: Placed[] = [];
  for (let shift = 0; shift < least; shift += 1) {
    for (let one = 0; one < most; one += 1) {
      const other = (one + shift) % least;
      const [way, part] = ways.length < parts.length ? [other, one] : [one, other];
      const text = put(parts[part] ?? [], ways[way] ?? []);
      if (readOf(text).canBe) all.push([way * parts.length + part, text]);
    }
  }
  return fewest(all, kept, isList);
}

/**
 * Of what an assignment in a later round of a loop makes of the texts of several variables, what says something that
 * `kept` do not say, as `grown` leaves the others out.
 */
export function anew(texts: Texts, kept: Texts, isList: boolean): Texts {
  if (texts.length < 2 || isCutShort(texts) || texts.length > MOST_CHOSEN) return texts;
  return fewest(
    texts.map((text, index): Placed => [index, text]),
    kept,
    isList,
  );
}

/** A text and its place among the texts of a value. */
type Placed = readonly [number, Text];

/** Of `texts`, looked at in this order, those that say something new, and the shortest of each kind that none is of. */
function fewest(texts: readonly Placed[], kept: Texts, isList: boolean): Texts {
  const held = new Held(kept, isList);
  const chosen: Placed[] = [];
  const kinds = new Set<string>();
  const stand = new Map<string, Placed>();
  for (const [at, text] of texts) {
    const kind = kindOf(text);
    if (held.holdsNamesOf(text)) {
      const known = stand.get(kind);
      if (known === undefined || text.length < known[1].length) stand.set(kind, [at, text]);
      continue;
    }
    chosen.push([at, text]);
    kinds.add(kind);
    held.add(text);
  }
  for (const [kind, one] of stand) if (!kinds.has(kind)) chosen.push(one);
  return distinct(chosen.sort(([a], [b]) => a - b).map(([, text]) => text));
}

/** Texts of one kind differ in their names alone, as far as what is added to them goes. */
function kindOf(text: Text): string {
  const { start, objects, marks, way, open, broken, conditions } = readOf(text);
  return JSON.stringify([start, objects, way, [...marks].sort(), open, broken, [...conditions].sort()]);
}

/** Each of `parts` with each of `ways` in it, or alone where it has no `OWN`, in their order. */
function made(ways: Texts, parts: Texts): Texts {
  const isOwn = (piece: Text[number] | undefined): boolean => piece?.k === 'hole' && piece.own === true;
  const after = (part: Text): Text | undefined => {
    const [first, ...rest] = part;
    return isOwn(first) && !rest.some(isOwn) ? (under([rest], first?.under ?? [])[0] ?? []) : undefined;
  };
  const all = parts.map(after);
  if (all.every((rest) => rest !== undefined)) return joined(ways, all);
  return distinct(
    parts.flatMap((part, index) => {
      const rest = all[index];
      if (rest !== undefined) return joined(ways, [rest]);
      return part.some(isOwn) ? ways.map((way) => put(part, way)).filter((text) => readOf(text).canBe) : [part];
    }),
  );
}

/** What a loop does to one variable, or to the list of one key of a map. */
export class Rounds {
  /** What it held where a round ended, each way once, in the order in which the rounds left them. */
  private readonly ways = new Map<string, Text>();
  /** The texts, by `textKey`, that the loop made by adding to what the variable held. */
  private readonly added = new Set<string>();
  private count = 0;
  /** A round can leave it so that nothing is known of it. */
  private lost = false;
  /** Where several rounds make one name of what they add (`tiesOf`). */
  private ties: Texts = [];
  private readonly start: Texts | undefined;
  private readonly beside: Texts;
  private readonly isList: boolean;

  /**
   * `start` is what it holds before the loop: `undefined` where that is not known, and nothing where it is `null`.
   * `beside` is what earlier rounds of the loops around this one made of it, which every round finds too.
   */
  constructor(start: Texts | undefined, isList: boolean, beside: Texts = []) {
    this.start = start;
    this.beside = beside;
    this.isList = isList;
  }

  /** Notes that the loop made `texts` by adding `parts` to `ways`. */
  grew(ways: Texts, texts: Texts, parts: Texts = []): void {
    if (!this.isList) this.ties = distinct([...this.ties, ...parts.flatMap(tiesOf)]);
    const before = new Set(ways.map(textKey));
    for (const text of texts) if (!before.has(textKey(text))) this.added.add(textKey(text));
  }

  /**
   * Takes what a round left, `undefined` where that is not known, and the conditions under which the next one starts.
   * Gives whether that one starts with more: with more that it can add to (`given`), or only with more that an earlier
   * round made by adding (`added`).
   */
  after(texts: Texts | undefined, conditions: readonly Condition[] = []): 'given' | 'added' | undefined {
    this.count += 1;
    if (texts === undefined) {
      const more = this.lost ? undefined : 'given';
      this.lost = true;
      return more;
    }
    const held = this.count === 1 ? undefined : new Held([...this.ways.values()], this.isList);
    const start = new Set(this.start?.map(itemKey));
    const beside = heldIn(this.beside, this.isList);
    let more: 'given' | 'added' | undefined;
    for (const left of texts) {
      const [way = left] = under([left], conditions);
      if (this.isAdded(left)) this.added.add(textKey(way));
      const key = itemKey(way);
      // What the loop gives in its place is added to in a later round, and what it made is not. It can also be changed
      // there, so that each character of it counts: `Red__c, ` without its end is `Red__c` (decision record 0237).
      const isAdded = this.isAdded(way);
      if (this.ways.has(key) || (isAdded && held?.has(way) === true)) continue;
      this.ways.set(key, way);
      if (start.has(key) || (isAdded ? beside.has(way) : beside.holds(way))) continue;
      if (!isAdded) more = 'given';
      else more ??= 'added';
    }
    return more;
  }

  /** Whether it holds no name, before the loop and after any round of it, as a comma that is empty at first. */
  isBare(): boolean {
    return (
      !this.isList &&
      !this.lost &&
      this.start !== undefined &&
      this.added.size === 0 &&
      [...this.start, ...this.ways.values()].every((way) => readOf(way).names.size === 0)
    );
  }

  /**
   * What a later round starts with: what the variable held before the loop and what the loop gives it (`own`), or that
   * alone (`only`), and what the rounds made by adding to it (`kept`).
   */
  next(only: boolean): { readonly own: Texts | undefined; readonly kept: Texts } {
    if (this.lost) return { own: undefined, kept: [] };
    const ways = [...this.ways.values()];
    const given = ways.filter((way) => !this.isAdded(way));
    const start = this.start ?? [holeText(undefined, 'text')];
    const before = new Set(start.map(itemKey));
    // The body of a loop can run not at all, and then the variable holds what it held.
    const fresh = given.filter((way) => !before.has(itemKey(way)));
    return { own: distinct(only ? fresh : [...start, ...fresh]), kept: ways.filter((way) => this.isAdded(way)) };
  }

  /**
   * What the loop leaves, where its last round left `texts` besides what the rounds before it did, and what several
   * rounds can tie into one name (`tiesOf`), with a part that is not known.
   */
  ends(texts: Texts | undefined): Texts | undefined {
    const lost = this.lost && this.count > 1;
    if (texts === undefined || (lost && this.isList)) return undefined;
    const left = lost || this.count < 2 ? texts : besides([...this.ways.values()], texts, this.isList);
    const all = this.isList && !lost && this.start !== undefined ? inOneList(left, this.start) : left;
    if (!lost && this.ties.length === 0) return all;
    return distinct([...all, ...made(this.start ?? [], this.ties), ...(lost ? [holeText(undefined, 'text')] : [])]);
  }

  private isAdded(way: Text): boolean {
    return this.added.has(textKey(way));
  }
}
