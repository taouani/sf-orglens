/**
 * Checks what a file gives before anything uses it, and says everything that is wrong with it at once: each problem
 * with its place in the file, and the line where the file is YAML.
 */
import { isScalar, LineCounter, parse, parseDocument } from 'yaml';

/** Something is wrong with what a command was given. Its message is written for the person who runs the command. */
export class InputError extends Error {}

type Path = readonly (string | number)[];

const pathText = (path: Path): string =>
  path.reduce<string>(
    (text, part) => (typeof part === 'number' ? `${text}[${String(part)}]` : text === '' ? part : `${text}.${part}`),
    '',
  );

/** The values of one file. Each question about a value notes a problem and gives an empty value where it is wrong. */
export class Checked {
  readonly value: unknown;
  readonly #file: string;
  readonly #lineOf: (path: Path) => number | null;
  /**
   * What YAML makes of a value that stands in the file without quotes, where that would lose a part of its text: `1`
   * for `1.0`, and `nothing` for `~`. `null` where nothing is lost.
   */
  readonly readAs: (path: Path) => string | null;
  readonly #problems: string[] = [];

  constructor(
    file: string,
    value: unknown,
    lineOf: (path: Path) => number | null = () => null,
    readAs: (path: Path) => string | null = () => null,
  ) {
    this.#file = file;
    this.value = value;
    this.#lineOf = lineOf;
    this.readAs = readAs;
  }

  problem(path: Path, message: string): void {
    const line = this.#lineOf(path);
    const place = [...(line === null ? [] : [`line ${String(line)}`]), ...(path.length === 0 ? [] : [pathText(path)])];
    this.#problems.push([...place, message].join(': '));
  }

  /** Throws an `InputError` that names every problem, if there is one. */
  finish(): void {
    if (this.#problems.length === 0) return;
    const count = this.#problems.length === 1 ? '1 problem' : `${String(this.#problems.length)} problems`;
    throw new InputError([`${this.#file} has ${count}.`, ...this.#problems.map((one) => `  ${one}`)].join('\n'));
  }

  /** A mapping with these fields. A field with another name is a problem, since it is most likely misspelt. */
  fields(value: unknown, path: Path, required: readonly string[], optional: readonly string[] = []): Fields {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      this.problem(path, `Expected a mapping with ${[...required, ...optional].join(', ')}.`);
      return {};
    }
    for (const name of Object.keys(value)) {
      if (!required.includes(name) && !optional.includes(name)) {
        this.problem([...path, name], `Unknown field. Known are ${[...required, ...optional].join(', ')}.`);
      }
    }
    for (const name of required) if (!Object.hasOwn(value, name)) this.problem(path, `The field "${name}" is missing.`);
    return value as Fields;
  }

  /** A mapping of names to texts, in the order of the file. */
  texts(value: unknown, path: Path): [string, string][] {
    return this.#texts(value, path, (one, place) => this.text(one, place));
  }

  /**
   * The fields that select a variant, with their values. A value can be empty: a row of a configuration object that
   * holds for every value leaves the cell blank.
   */
  selectingValues(value: unknown, path: Path): [string, string][] {
    return this.#texts(value, path, (one, place) =>
      typeof one === 'string' && one.trim() === '' ? '' : this.text(one, place),
    );
  }

  #texts(value: unknown, path: Path, read: (one: unknown, path: Path) => string): [string, string][] {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      this.problem(path, 'Expected a mapping of names to values.');
      return [];
    }
    return Object.entries(value).map(([name, one]) => [name, read(one, [...path, name])]);
  }

  /** The items of a list, each read by `read`. A value that is left out is a problem of the mapping, not of the list. */
  list<T>(value: unknown, path: Path, read: (item: unknown, path: Path) => T): T[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      this.problem(path, 'Expected a list.');
      return [];
    }
    return value.map((item: unknown, index) => read(item, [...path, index]));
  }

  text(value: unknown, path: Path): string {
    if (value === undefined) return '';
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
    this.problem(path, 'Expected a text that is not empty.');
    return '';
  }

  oneOf<T extends string>(value: unknown, path: Path, allowed: readonly [T, ...T[]]): T {
    const found = allowed.find((one) => one === value);
    if (found === undefined && value !== undefined) {
      this.problem(path, `${JSON.stringify(value)} is none of ${allowed.join(', ')}.`);
    }
    // The value is never used where it is a problem: `finish` throws before.
    return found ?? allowed[0];
  }

  /** A whole number that is not negative. In YAML it is read as the text the file holds. */
  count(value: unknown, path: Path): number {
    if (value === undefined) return 0;
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
    if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
    this.problem(path, `Expected a whole number that is not negative, and not ${JSON.stringify(value)}.`);
    return 0;
  }

  boolean(value: unknown, path: Path): boolean {
    if (typeof value !== 'boolean' && value !== undefined) this.problem(path, 'Expected true or false.');
    return value === true;
  }
}

type Fields = Readonly<Record<string, unknown>>;

/**
 * A YAML file. Every value is read as the text the file holds (the schema "failsafe" of YAML), so that a value such as
 * `1.0`, `007` or `No` is compared as it is written.
 */
export function checkedYaml(file: string, text: string): Checked {
  const lines = new LineCounter();
  const document = parseDocument(text, { schema: 'failsafe', lineCounter: lines });
  if (document.errors.length > 0) {
    throw new InputError([`${file} is not YAML.`, ...document.errors.map((error) => `  ${error.message}`)].join('\n'));
  }
  const lineOf = (path: Path): number | null => {
    const node: unknown = document.getIn(path, true);
    const range = (node as { range?: readonly number[] | null } | undefined)?.range;
    return range?.[0] === undefined ? null : lines.linePos(range[0]).line;
  };
  const readAs = (path: Path): string | null => {
    const node: unknown = document.getIn(path, true);
    if (!isScalar<string>(node) || node.type !== 'PLAIN') return null;
    const value: unknown = parse(node.value);
    if (value === null) return 'nothing';
    // `True` is `true`, since a value is compared without regard to case.
    return typeof value === 'number' && String(value) !== node.value ? String(value) : null;
  };
  return new Checked(file, document.toJS(), lineOf, readAs);
}

export function checkedJson(file: string, text: string): Checked {
  try {
    return new Checked(file, JSON.parse(text));
  } catch (error) {
    throw new InputError(`${file} is not JSON. ${error instanceof Error ? error.message : ''}`.trim());
  }
}
