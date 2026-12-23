/**
 * What the rounds of a loop make of a text, or of a list of texts, that a variable holds (decision record 0232).
 *
 * The resolver of Apex reads the body of a loop as if it ran once or not at all, and again where a later round starts
 * with more. What a loop adds to a text or a list is not read in every order and number the rounds can add it: the parts
 * are put together once, each after the ones the code adds before it (`wholes`), and adding a part that is in there
 * already changes nothing.
 */
import {
  type Condition,
  canHold,
  conditionKey,
  conditionsOf,
  distinct,
  edgesOf,
  formKey,
  holeText,
  isCutShort,
  itemKey,
  MOST_TEXTS,
  OTHERS,
  pieceKey,
  type Text,
  type Texts,
  textKey,
  textStart,
  under,
  withItems,
  wordsOf,
} from './apex-texts.ts';

/** The most ways a loop can start or give a text or a list whose parts are put together after each. */
const MOST_STARTS = 4;
/** The most texts that some of the ways are kept beside, where what is put together stands for more than are followed. */
const MOST_BESIDE = MOST_TEXTS / 2;
/** The most conditions on parameters that parts are put together under, each on its own. */
const MOST_CONDITIONS = 16;

/** The parts that a loop was seen to add, in order, so that those of a way that leaves the loop are taken back. */
export type Added = { readonly parts: Map<string, Text>; readonly key: string }[];

/** Takes back what was added since there were `count` parts. */
export function takeBack(added: Added, count: number): void {
  for (const { parts, key } of added.splice(count)) parts.delete(key);
}

/** What a loop does to one variable, or to the list of one key of a map. */
export class Rounds {
  /** What it held where a round started or ended, each way once. */
  private readonly ways = new Map<string, Text>();
  /** What the rounds left, each way once. */
  private readonly left = new Map<string, Text>();
  /** What the loop adds to it, under the conditions on parameters under which it does. */
  private readonly parts = new Map<string, Text>();
  /** The parts, by `textKey`, that the code adds to a text that is still empty. */
  private readonly opens = new Set<string>();
  /** The parts, each once, after what the loop starts with or gives it. */
  private wholes = new Map<string, Text>();
  /** The ways, by `textKey`, that the round that is read started with, and the parts that `wholes` held then. */
  private held: ReadonlySet<string> = new Set();
  private known: ReadonlySet<string> = new Set();
  /** Nothing is known of it any more. */
  private lost: boolean;
  private readonly start: Texts | undefined;
  private readonly isList: boolean;
  private readonly around: number;
  private readonly added: Added;

  /**
   * `start` is what it holds before the loop, `undefined` where that is not known, and nothing where it is `null`.
   * `around` says how many conditions on parameters the loop is read under. Each new part is noted in `added` too.
   */
  constructor(start: Texts | undefined, isList: boolean, around: number, added: Added) {
    this.start = start;
    this.isList = isList;
    this.around = around;
    this.added = added;
    // A list that is not known before the loop is not followed in it.
    this.lost = start === undefined && isList;
    if (this.lost) return;
    for (const way of start ?? [holeText(undefined, 'text')]) this.ways.set(itemKey(way), way);
  }

  /**
   * `parts` after each of `ways`, as `join` puts them together, where the code of the loops `open` around it adds them
   * under `conditions`. What a loop started a round with stays as it is where it is given a part that is known.
   */
  static grown(
    open: readonly Rounds[],
    ways: Texts,
    parts: Texts,
    conditions: readonly Condition[],
    join: (ways: Texts, parts: Texts) => Texts,
  ): Texts {
    for (const one of open) one.note(ways, under(parts, conditions.slice(one.around)));
    const made = Rounds.joinedOnce(open, ways, parts, join);
    return isCutShort(made) ? (open.at(-1)?.few(ways, parts, made) ?? made) : made;
  }

  /** `parts` after each of `ways`, but a part that is known after a way that the round that is read started with. */
  private static joinedOnce(
    open: readonly Rounds[],
    ways: Texts,
    parts: Texts,
    join: (ways: Texts, parts: Texts) => Texts,
  ): Texts {
    const later = open.filter((one) => one.known.size > 0);
    if (later.length === 0) return join(ways, parts);
    const news = later.map((one) => parts.filter((part) => part.length > 0 && !one.known.has(textKey(part))));
    const kept: Text[] = [];
    const joins = new Map<Texts, Text[]>();
    for (const way of ways) {
      const key = textKey(way);
      const [least = parts] = later
        .flatMap((one, index) => (one.held.has(key) ? [news[index] ?? parts] : []))
        .sort((a, b) => a.length - b.length);
      if (least.length < parts.length) kept.push(way);
      if (least.length > 0) joins.set(least, [...(joins.get(least) ?? []), way]);
    }
    return distinct([...kept, ...[...joins].flatMap(([more, of]) => join(of, more))]);
  }

  /**
   * What stands for more ways to add `parts` to `ways` than are followed, `made` as far as they are: every part the loop
   * adds, put together, also after those of `ways` that no round started with. `undefined` where that is more than is
   * followed too, or lacks a word.
   */
  few(ways: Texts, parts: Texts, made: Texts): Texts | undefined {
    if (ways.includes(OTHERS) || parts.includes(OTHERS)) return undefined;
    const { wholes } = this.together(ways.filter((way) => !this.held.has(textKey(way))));
    return this.standing([...ways, ...parts], wholes, made);
  }

  private note(ways: Texts, parts: Texts): void {
    // A later round starts with the empty text too, and gives it no comma that is known.
    const opens = !this.isList && ways.some((way) => isEmpty(way) && !this.held.has(textKey(way)));
    for (const part of parts) {
      const key = itemKey(part);
      if (part.length === 0) continue;
      if (opens) this.opens.add(textKey(part));
      if (this.parts.has(key)) continue;
      this.parts.set(key, part);
      this.added.push({ parts: this.parts, key });
    }
  }

  /** Takes what a round left, `undefined` where that is not known. Gives whether a later round starts with more. */
  after(texts: Texts | undefined): boolean {
    if (texts === undefined) {
      const more = !this.lost;
      this.lost = true;
      return more;
    }
    let more = false;
    for (const way of texts) {
      const key = itemKey(way);
      this.left.set(key, way);
      if (this.ways.has(key) || this.wholes.has(key)) continue;
      this.ways.set(key, way);
      more = true;
    }
    const before = this.wholes;
    const { wholes, known } = this.together([]);
    this.wholes = wholes;
    this.known = known;
    for (const key of this.wholes.keys()) more ||= !before.has(key) && !this.ways.has(key);
    return more;
  }

  /** What the next round starts with. It is read with the parts that are known now. */
  next(): Texts | undefined {
    if (this.lost) return undefined;
    this.held = new Set([...this.ways.values(), ...this.wholes.values()].map(textKey));
    // A comma that is an empty text in the first round alone names nothing, before or after: the texts of the first round
    // are those it is in, and those of a later one are read with what a round gives it.
    const given = [...this.ways.values()].filter((way) => this.start?.includes(way) !== true);
    const isBare = [...this.ways.values()].every((way) => wordsOf(way).length === 0);
    if (!this.isList && isBare && this.wholes.size === 0 && given.length > 0) return given;
    return this.all([...this.ways.values()]);
  }

  /**
   * What the loop leaves, where its last round left `texts`. A text that no later part makes a query, such as
   * `SELECT , Name` where a round that adds nothing comes before one that starts with a comma, is left out where what is
   * put together holds every word of it.
   */
  ends(texts: Texts | undefined): Texts | undefined {
    if (texts === undefined) return undefined;
    const words = new Set([...this.wholes.values()].flatMap(wordsOf));
    const all = new Map(
      [...texts, ...this.left.values()]
        .filter((way) => this.isList || !isNoQuery(way) || !wordsOf(way).every((word) => words.has(word)))
        .map((way) => [itemKey(way), way]),
    );
    return this.wholes.size > 0 || all.size > texts.length ? this.all([...all.values()]) : texts;
  }

  /**
   * Some ways, with every part put together. Where they are many, as those that the records of a type give, the starts
   * and what is put together stand for them, if they hold every word of them.
   */
  private all(ways: Texts): Texts {
    if (this.wholes.size === 0) return distinct(ways);
    const others = ways.includes(OTHERS) ? [OTHERS] : [];
    const few = ways.length + this.wholes.size > MOST_TEXTS ? this.standing(ways, this.wholes, ways) : undefined;
    if (few !== undefined) return distinct([...few, ...others]);
    return distinct([
      ...inTurn(
        this.wholes,
        ways.filter((way) => way !== OTHERS),
      ),
      ...others,
    ]);
  }

  /**
   * The starts and `wholes`, if they hold every word of `ways` and are not more than are followed, with some texts of
   * `made` beside them: what the code puts together in another order can be no query.
   */
  private standing(ways: Texts, wholes: ReadonlyMap<string, Text>, made: Texts): Texts | undefined {
    const few = distinct(inTurn(wholes, this.starts()));
    if (isCutShort(few)) return undefined;
    if (this.isList) return few;
    // An `AND` that is a part of its own can stand in none of them.
    const words = new Set([...few, ...[...this.parts.values()].filter(isBetween)].flatMap(wordsOf));
    if (!ways.every((way) => wordsOf(way).every((word) => words.has(word)))) return undefined;
    const beside = made.filter((way) => way !== OTHERS).slice(0, Math.max(MOST_BESIDE - few.length, 0));
    return distinct([...few, ...beside]);
  }

  /** The ways that the loop starts with, and those that it gives and does not make by adding a part. */
  private starts(): Text[] {
    const ends = new Map<string, Text[]>();
    for (const part of this.parts.values()) {
      const last = part.at(-1);
      if (last === undefined) continue;
      const key = pieceKey(last);
      ends.set(key, [...(ends.get(key) ?? []), part]);
    }
    const first = new Set(this.start);
    const added = (way: Text): boolean => {
      const last = way.at(-1);
      const parts = last === undefined ? [] : (ends.get(pieceKey(last)) ?? []);
      return parts.some(
        (part) =>
          part.length <= way.length &&
          part.every((piece, index) => {
            const at = way[way.length - part.length + index];
            return at !== undefined && pieceKey(at) === pieceKey(piece);
          }),
      );
    };
    const starts = [...this.ways.values()].filter((way) => way !== OTHERS && (first.has(way) || !added(way)));
    // A text that is `null` is an empty one to `+`. A list that is `null` takes no item, but one that a method gives it
    // can hold some.
    return this.start?.length === 0 && (!this.isList || starts.length === 0) ? [[], ...starts] : starts;
  }

  /**
   * The parts put together after each start and each of `more`, under each set of conditions on parameters that a part
   * is added under. `known` holds the parts that are in there, by `textKey`.
   */
  private together(more: Texts): { readonly wholes: Map<string, Text>; readonly known: Set<string> } {
    const wholes = new Map<string, Text>();
    const known = new Set<string>();
    if (this.parts.size === 0) return { wholes, known };
    // The code can add what a query starts with on the way that stands last.
    const isHead = (part: Text): boolean => /^\s*(?:select|find)\b/i.test(textStart(part));
    const all = [...this.parts.values()].map((part) => ({
      part,
      conditions: conditionsOf(part),
      keys: conditionsOf(part).map(conditionKey),
    }));
    const parts = [...all.filter((one) => isHead(one.part)), ...all.filter((one) => !isHead(one.part))];
    const sets = new Map<string, { readonly conditions: readonly Condition[]; readonly keys: readonly string[] }>();
    for (const { conditions, keys } of [{ conditions: [], keys: [] }, ...parts]) {
      if (sets.size < MOST_CONDITIONS) sets.set([...keys].sort().join('\n'), { conditions, keys });
    }
    const forms = new Map<string, Text>();
    for (const start of [...this.starts(), ...more]) {
      const form = formKey(start);
      if (forms.size < MOST_STARTS && !forms.has(form)) forms.set(form, start);
    }
    for (const start of forms.values()) {
      const own = conditionsOf(start);
      for (const { conditions, keys } of sets.values()) {
        if (!canHold([...own, ...conditions])) continue;
        const allowed = new Set([...own.map(conditionKey), ...keys]);
        const chosen = parts.filter((one) => one.keys.every((key) => allowed.has(key))).map((one) => one.part);
        for (const part of chosen) known.add(textKey(part));
        for (const whole of this.isList ? [withItems(start, chosen)] : this.inOrder(start, chosen)) {
          if (whole.length > start.length) wholes.set(itemKey(whole), whole);
        }
      }
    }
    return { wholes, known };
  }

  /**
   * A text with each of `parts` after it once. A comma, an `AND` or an `OR` that the code adds to an empty text stands
   * there, as in `'SELECT Id' + q`. The part after it stands there where the code adds that one to an empty text.
   */
  private inOrder(start: Text, parts: readonly Text[]): Text[] {
    const [first] = parts;
    const next = parts.find((part) => !isBetween(part));
    if (first === undefined || next === undefined || first === next || !isEmpty(start))
      return [withParts(start, parts)];
    const leads = this.opens.has(textKey(first));
    const alone = !leads || this.opens.has(textKey(next));
    return [...(leads ? [withParts(first, parts)] : []), ...(alone ? [withParts(start, parts)] : [])];
  }
}

/**
 * What is put together and some ways, in turn. Where the code after the loop makes more texts than are followed, the
 * first are, and either can be the one that is a query: the code can add a part that is none, and need one.
 */
function inTurn(wholes: ReadonlyMap<string, Text>, ways: Texts): Text[] {
  const put = [...wholes.values()];
  const all: Text[] = [];
  for (let index = 0; index < Math.max(put.length, ways.length); index += 1)
    all.push(...put.slice(index, index + 1), ...ways.slice(index, index + 1));
  return all;
}

/** Whether a text holds nothing. */
const isEmpty = (text: Text): boolean => text.every((piece) => piece.k === 'chars' && piece.text === '');

/** Whether a part of its own stands between two others, as `', '` and `' AND '` do. */
const isBetween = (part: Text): boolean => {
  const [piece] = part;
  return part.length === 1 && piece?.k === 'chars' && /^\s*(?:,|and|or)\s*$/i.test(piece.text);
};

/** Whether a text starts as no query does, whatever comes after it: with a comma where its first field stands. */
const isNoQuery = (text: Text): boolean =>
  /^\s*select\s*,/i.test(text.map((piece) => (piece.k === 'chars' ? piece.text : 'x')).join(''));

/** Whether nothing stands between a part and what is before it: it closes something, or starts with a word of a query. */
const isApart = (part: Text): boolean =>
  /^\s*(?:[,)]|(?:and|or|from|where|with|group|having|order|limit|offset|for)(?=\s|$))/i.test(textStart(part));

/** Whether a text goes on with a name, and not with a comma, an `AND` or an `OR`. */
function isOpen(text: Text): boolean {
  const last = text.findLast((piece) => piece.k === 'hole' || piece.text !== '');
  const open = /(?:\b(?:select|from|where|having|by|and|or|not)|[,(])\s*$/i;
  return last === undefined || (last.k === 'chars' && open.test(last.text));
}

/**
 * A text with each of some parts after it once. A comma, an `AND` or an `OR` that is a part of its own stands only
 * between two others: no query ends with one, or has two in a row. A part that would make one word of the last word
 * before it and its own first stands after what the loop adds between them, and is left out where it adds nothing such.
 */
function withParts(start: Text, parts: readonly Text[]): Text {
  const whole = [...start];
  /** Where each piece stands, by its key. */
  const places = new Map<string, number[]>();
  const stand = (from: number): void => {
    for (let index = from; index < whole.length; index += 1) {
      const piece = whole[index];
      if (piece === undefined) continue;
      const key = pieceKey(piece);
      places.set(key, [...(places.get(key) ?? []), index]);
    }
  };
  stand(0);
  const holds = (part: Text): boolean => {
    const keys = part.map(pieceKey);
    const rarest = keys
      .map((key, index) => ({ index, at: places.get(key) ?? [] }))
      .reduce((a, b) => (b.at.length < a.at.length ? b : a), { index: 0, at: places.get(keys[0] ?? '') ?? [] });
    return rarest.at.some((at) =>
      keys.every((key, index) => {
        const piece = whole[at - rarest.index + index];
        return piece !== undefined && pieceKey(piece) === key;
      }),
    );
  };
  const isEdged = (part: Text): boolean => edgesOf(part).first === 'other' && edgesOf(part).last === 'other';
  let between = parts.find(isBetween) ?? parts.find(isEdged);
  /** What stands between the part before and the next one, where the loop adds it as a part of its own. */
  let next: Text | undefined;
  let { last } = edgesOf(whole);
  for (const part of parts) {
    if (isBetween(part)) {
      between = part;
      next = part;
      continue;
    }
    if (holds(part)) continue;
    const edges = edgesOf(part);
    const fuses = last === 'word' && edges.first === 'word';
    if (fuses && between === undefined) continue;
    const from = whole.length;
    if (fuses) whole.push(...(between ?? []));
    else if (next !== undefined && !isApart(part) && !isOpen(whole)) whole.push(...next);
    whole.push(...part);
    stand(from);
    next = undefined;
    last = edges.last ?? last;
  }
  return whole;
}
