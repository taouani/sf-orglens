/**
 * What a formula says: a condition, or the values it can give. The engine reads the formula into a tree
 * (`extraction/formula.ts`), and this file knows the few functions that say something of a state: `ISPICKVAL`,
 * `ISCHANGED`, `PRIORVALUE` and their like. Any other part of a formula is open, and its words are kept.
 */
import { parseFormula, type FormulaNode } from '../../../../packages/engine/src/extraction/formula.ts';
import { all, ALWAYS, any, NEVER, not, open, test, type Condition, type Operator } from './conditions.ts';
import { distinct, EMPTY, literal, notKnown, textAsWritten, wordsOf, type Value } from './values.ts';

/** What the names of a formula stand for, which depends on where the formula stands. */
export interface FormulaNames {
  /** Whether the names are merge fields, as in a flow: `{!$Record.Status__c}`. */
  readonly mergeFields: boolean;
  /** The values a name can have. A name that stands for a field has that field as its one value. */
  values(name: string): readonly Value[];
  /** The condition a name stands for, where it is that of another formula. `null` for any other name. */
  condition(name: string): Condition | null;
}

/** The names in a formula of a workflow rule or an approval process: fields of the record, and global variables. */
export const FIELDS_OF_RECORD: FormulaNames = {
  mergeFields: false,
  values: (name) => {
    // `$RecordType` is the record type of the record, and any other global variable is not about the record.
    const path = name.replace(/^\$RecordType\./i, 'RecordType.');
    return [path.startsWith('$') ? notKnown(name) : { is: 'field', of: 'record', path }];
  },
  condition: () => null,
};

const COMPARES = {
  '=': 'equals',
  '==': 'equals',
  '<>': 'differs',
  '!=': 'differs',
  '>': 'greater',
  '<': 'less',
  '>=': 'greater-or-equal',
  '<=': 'less-or-equal',
} as const;
/** The tests that look for a part of a text. */
const ASKS_FOR_A_PART: ReadonlySet<Operator> = new Set(['starts', 'ends', 'contains']);
const TRUE: Value = { is: 'literal', text: 'true' };

/** Reads the parts of one formula. */
class Reader {
  readonly #text: string;
  readonly #names: FormulaNames;

  constructor(text: string, names: FormulaNames) {
    this.#text = text;
    this.#names = names;
  }

  #written(node: FormulaNode): string {
    const text = this.#text.slice(node.start, node.end).replace(/\s+/g, ' ');
    // The marks of a merge field are no part of the name, so that a part that starts with one has half of them.
    return this.#names.mergeFields ? text.replace(/\{!|\}/g, '') : text;
  }

  /** The values a part can give. A part that chooses, such as `IF`, can give each of its results. */
  values(node: FormulaNode): Value[] {
    const unknown = [notKnown(this.#written(node))];
    if (node.kind === 'text') return [literal(node.value)];
    if (node.kind === 'number')
      return [{ is: 'literal', text: this.#text.slice(node.start, node.end), inFormula: true }];
    if (node.kind === 'word') {
      const word = node.text.toLowerCase();
      return [word === 'null' ? EMPTY : { is: 'literal', text: word }];
    }
    if (node.kind === 'name') return [...this.#names.values(node.text)];
    const [first, second, third] = node.kind === 'call' ? node.args : node.operands;
    if (node.kind === 'operation') {
      if (node.text !== '-' || second !== undefined || first?.kind !== 'number') return unknown;
      return [{ is: 'literal', text: `-${this.#written(first)}`, inFormula: true }];
    }
    const each = (nodes: readonly (FormulaNode | undefined)[]): Value[] =>
      distinct(nodes.flatMap((one) => (one === undefined ? [] : this.values(one))));
    switch (node.text.toLowerCase()) {
      case 'text':
      case 'value':
        return first === undefined ? unknown : this.values(first);
      case 'priorvalue': {
        const values = first === undefined ? [] : this.values(first);
        // Of a new record it is the present value, as far as is known of what Salesforce documents.
        return values.map((one) =>
          one.is === 'field' && one.of === 'record'
            ? { ...one, of: 'before', elseNow: true }
            : notKnown(this.#written(node)),
        );
      }
      case 'if':
        return second === undefined ? unknown : each([second, third]);
      case 'case':
        // The value that is looked at, then pairs of a value and its result, then the result for any other value.
        return each(node.args.filter((_, index) => index > 0 && (index % 2 === 0 || index === node.args.length - 1)));
      case 'blankvalue':
      case 'nullvalue':
        return each([first, second]);
      default:
        return unknown;
    }
  }

  /** A part that is true or false. */
  condition(node: FormulaNode): Condition {
    const written = this.#written(node);
    if (node.kind === 'word') return { true: ALWAYS, false: NEVER }[node.text.toLowerCase()] ?? open(written);
    if (node.kind === 'name') {
      const meant = this.#names.condition(node.text);
      if (meant !== null) return meant;
      // A field, or a variable, that holds true or false.
      return this.#single(node, (one) => test(one, 'equals', TRUE, wordsOf(one)));
    }
    if (node.kind === 'operation') {
      const [first, second] = node.operands;
      if (first === undefined) return open(written);
      const sign = node.text.toLowerCase();
      if (second === undefined) return sign === '!' || sign === 'not' ? not(this.condition(first)) : open(written);
      if (sign === '&&') return all([this.condition(first), this.condition(second)]);
      if (sign === '||') return any([this.condition(first), this.condition(second)]);
      const operator = Object.hasOwn(COMPARES, sign) ? COMPARES[sign as keyof typeof COMPARES] : undefined;
      if (operator === undefined) return open(written);
      const answer = this.#answer(first, second, operator) ?? this.#answer(second, first, operator);
      return answer ?? this.#test(first, operator, second, written);
    }
    if (node.kind !== 'call') return open(written);
    const [first, second, third] = node.args;
    const called = node.text.toLowerCase();
    if (called === 'and') return all(node.args.map((one) => this.condition(one)));
    if (called === 'or') return any(node.args.map((one) => this.condition(one)));
    if (called === 'isnew') return { is: 'new', written };
    if (first === undefined) return open(written);
    switch (called) {
      case 'not':
        return not(this.condition(first));
      case 'if': {
        if (second === undefined || third === undefined) return open(written);
        const asked = this.condition(first);
        return any([all([asked, this.condition(second)]), all([not(asked), this.condition(third)])]);
      }
      case 'isblank':
      case 'isnull':
        return this.#single(first, (one) => test(one, 'equals', EMPTY, written));
      case 'ischanged':
        return this.#single(first, (one) =>
          one.is === 'field' && one.of === 'record'
            ? { is: 'changed', path: one.path, onCreate: false, written }
            : open(written),
        );
      case 'ispickval':
        return second === undefined ? open(written) : this.#test(first, 'equals', second, written);
      case 'includes':
        return second === undefined ? open(written) : this.#test(first, 'includes', second, written);
      case 'begins':
        return second === undefined ? open(written) : this.#test(first, 'starts', second, written);
      case 'contains':
        return second === undefined ? open(written) : this.#test(first, 'contains', second, written);
      default:
        return open(written);
    }
  }

  /** A condition that is compared with `TRUE` or `FALSE`, as `ISCHANGED(Status__c) = TRUE`. */
  #answer(asked: FormulaNode, answer: FormulaNode, operator: string): Condition | null {
    if (answer.kind !== 'word' || (asked.kind !== 'call' && asked.kind !== 'operation')) return null;
    if (operator !== 'equals' && operator !== 'differs') return null;
    const wanted = answer.text.toLowerCase();
    if (wanted === 'null') return null;
    const condition = this.condition(asked);
    return (wanted === 'true') === (operator === 'equals') ? condition : not(condition);
  }

  /**
   * What `make` says of the one value of a part. Where the part can give one of several, which one it is depends on
   * something the condition does not say, so that is open.
   */
  #single(node: FormulaNode, make: (value: Value) => Condition): Condition {
    const [one, more] = this.values(node);
    return one === undefined || more !== undefined ? open(this.#written(node)) : make(one);
  }

  #test(first: FormulaNode, operator: Operator, second: FormulaNode, written: string): Condition {
    const isPadded = [first, second].some((one) => one.kind === 'text' && one.value !== one.value.trim());
    // `CONTAINS(Name, " or ")` asks for the spaces as well. No field holds a text with white space around it, so that a
    // comparison with one as a whole is left open.
    if (isPadded && !ASKS_FOR_A_PART.has(operator)) return open(written);
    const side = (node: FormulaNode, value: Value): Value => {
      if (node.kind === 'text') return textAsWritten(node.value);
      return value.is === 'field' && value.of !== 'row' ? { ...value, inFormula: true } : value;
    };
    return this.#single(first, (left) =>
      this.#single(second, (right) => test(side(first, left), operator, side(second, right), written)),
    );
  }
}

/** The condition a formula says. `null` where it is no formula that can be read. */
export function conditionOfFormula(text: string, names: FormulaNames): Condition | null {
  const { tree } = parseFormula(text, { mergeFields: names.mergeFields });
  return tree === null ? null : new Reader(text, names).condition(tree);
}

/** The values a formula can give. `null` where it is no formula that can be read. */
export function valuesOfFormula(text: string, names: FormulaNames): readonly Value[] | null {
  const { tree } = parseFormula(text, { mergeFields: names.mergeFields });
  return tree === null ? null : new Reader(text, names).values(tree);
}
