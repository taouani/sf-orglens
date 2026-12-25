/**
 * What a flow does: its steps in order, each with what has to hold for the flow to come to it, what it writes to
 * records, and what sets it off.
 *
 * A flow keeps values in variables, in records it holds and in lists of them, and writes them later. So the flow is
 * walked once along its ways with everything its resources can hold at each step. Where two ways meet, a resource can
 * hold what either of them left in it. That is how an update that takes a whole record is known to set `Status__c` to
 * `Billed`, which an assignment inside a loop put there.
 *
 * What an action, a subflow or Apex gives back is not known, and neither is what a user types.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier, Reference } from '../../../../packages/engine/src/core/references.ts';
import type { XmlDocument } from '../../../../packages/engine/src/extraction/xml.ts';
import {
  all,
  ALWAYS,
  any,
  came,
  flowTest,
  limitsOf,
  not,
  open,
  withLogic,
  type Condition,
  type Known,
} from './conditions.ts';
import {
  readFlowFile,
  type FileAction,
  type FileField,
  type FileRule,
  type FileStep,
  type FlowFile,
  type Tests,
  type Way,
  type Written,
} from './flow-file.ts';
import { conditionOfFormula, valuesOfFormula, type FormulaNames } from './formulas.ts';
import { fieldOf, keyOf, type Effect, type FieldWrite, type Listener, type Place, type RecordEvent } from './model.ts';
import type { NotRead } from './part.ts';
import { distinct, EMPTY, EMPTY_TEXT, literal, notKnown, type Value } from './values.ts';

/** A field of a screen, with the fields of records it fills. */
interface ScreenField extends Omit<FileField, 'bound' | 'outputs' | 'line' | 'conditional'> {
  /** The fields of records it is bound to, or whose value it gives. */
  readonly fills: readonly ComponentKey[];
}

interface FlowRule {
  readonly name: string | null;
  readonly label: string | null;
  readonly condition: Condition;
  /** The folded name of the step it leads to. */
  readonly to: string | null;
}

/** One filter of a lookup: the field of the rows, and every value it can be compared with. */
export interface LookupTest {
  /** The field as the file writes it, which can be a path through a relationship. */
  readonly field: string;
  readonly operator: string | null;
  readonly values: readonly Value[];
}

/** How a step finds records. */
interface FlowLookup {
  readonly object: ComponentKey | null;
  /** Its filters. The fields of the rows it looks for are the values of the kind `field` and `row`. */
  readonly filters: Condition;
  /** The same filters one by one, also those that `filters` leaves open since they compare with one of several values. */
  readonly tests: readonly LookupTest[];
  /** Whether a row has to meet every one of `tests`. */
  readonly allOf: boolean;
  readonly sort: readonly { readonly field: string; readonly descending: boolean }[];
  readonly firstOnly: boolean;
}

/** What an action, a subflow or Apex is handed under a name. */
export interface FlowInputValue {
  readonly name: string;
  readonly values: readonly Value[];
  /** The record that is handed over, as a whole or by its id. `null` for anything else. */
  readonly hands: Hands | null;
}

/**
 * A record that a flow holds: the one that set it off, a row of the step with the folded name `rows`, or the record that
 * the step with the folded name `created` creates.
 */
export type Hands = 'record' | { readonly rows: string } | { readonly created: string };

interface FlowAction {
  /** The type of the action, such as `emailAlert`, `submit`, `apex` or `flow`. */
  readonly type: string | null;
  readonly name: string | null;
  readonly inputs: readonly FlowInputValue[];
}

/** Something the step starts or names, as the snapshot stores it. */
interface Target {
  readonly key: ComponentKey;
  readonly calls: boolean;
  readonly tier: ConfidenceTier;
  readonly place: Place;
}

/** A step of a stage of an orchestration, which runs a flow or an action. */
export interface FlowStageStep {
  readonly name: string | null;
  readonly label: string | null;
  readonly action: FlowAction;
  readonly condition: Condition;
  /** Who works on it, such as `Queue` and its name. */
  readonly assignees: readonly { readonly type: string | null; readonly values: readonly Value[] }[];
}

export interface FlowStep {
  readonly key: ComponentKey | null;
  /** The name as the file writes it. */
  readonly name: string;
  readonly label: string | null;
  readonly kind: string;
  readonly place: Place;
  readonly ways: readonly Way[];
  /** Whether the flow comes to it. */
  readonly reached: boolean;
  /** Whether it comes only on a path that runs later, or after a wait. */
  readonly later: boolean;
  /** What holds whenever the flow comes to it, as far as its start and its decisions say so. */
  readonly when: Condition;
  /** The outcomes of a decision, in their order, and the events of a wait. */
  readonly rules: readonly FlowRule[];
  readonly lookup: FlowLookup | null;
  /** The folded name of the lookup whose rows it is or goes through, as a loop does. */
  readonly rowsOf: string | null;
  /**
   * The folded name of the variable with the record that it writes or submits, or with the id of that record, and which
   * record the flow says that is. `null` where the step asks for its records in another way.
   */
  readonly record: { readonly name: string; readonly is: Hands | null } | null;
  readonly action: FlowAction | null;
  readonly asks: readonly ScreenField[];
  readonly stageSteps: readonly FlowStageStep[];
  readonly targets: readonly Target[];
}

/** A record that a flow submits for approval. */
export interface Submit {
  readonly from: ComponentKey;
  readonly place: Place;
  readonly object: ComponentKey | null;
  /** What fields of the record hold, by their folded names, as far as the flow says it. */
  readonly before: ReadonlyMap<string, Known>;
  /** The approval process it names. Without one, Salesforce takes the first process whose entry criteria the record meets. */
  readonly process: string | null;
  /** Whether it is the record that set the flow off. */
  readonly ofTrigger: boolean;
  readonly skipsCriteria: boolean;
  readonly when: Condition;
}

/** What starts a flow at a time, and not a record. */
interface FlowSchedule {
  readonly frequency: string;
  /** The object whose records it goes through, where it names one, and which of them. */
  readonly object: ComponentKey | null;
  readonly condition: Condition;
}

export interface FlowFacts {
  readonly key: ComponentKey;
  readonly name: string;
  readonly label: string | null;
  readonly place: Place;
  readonly processType: string | null;
  /** Whether it is active. `null` where its file does not say it. */
  readonly active: boolean | null;
  /** Whether a user goes through it on screens. */
  readonly onScreen: boolean;
  readonly listener: Listener | null;
  readonly schedule: FlowSchedule | null;
  readonly paths: readonly { readonly name: string | null; readonly label: string | null; readonly when: string }[];
  readonly steps: readonly FlowStep[];
  readonly effects: readonly Effect[];
  readonly submits: readonly Submit[];
  /** The folded names of the variables that a caller can fill and no step changes. */
  readonly inputs: readonly string[];
  /** Whether the file shows nothing of what the flow does, as that of a flow of a managed package. */
  readonly hidden: boolean;
  readonly notRead: readonly NotRead[];
}

/** Which flow to read, and what the snapshot stores of it. */
export interface FlowInput {
  readonly key: ComponentKey;
  readonly name: string;
  readonly path: string;
  readonly references: (from: ComponentKey) => readonly Reference[];
}

/** A field that no step on one of the ways has set. */
const UNSET = 'unset';
type Holding = Value | typeof UNSET;
/** What the resources hold, by their folded names. A field of a record has the name `record.field`. */
type Held = ReadonlyMap<string, readonly Holding[]>;

/** What has to hold, by its text, so that two ways can be compared. */
type Guards = ReadonlyMap<string, Condition>;

interface State {
  readonly held: Held;
  readonly guards: Guards;
}

const distinctHeld = (values: readonly Holding[]): Holding[] => [
  ...(values.includes(UNSET) ? [UNSET as typeof UNSET] : []),
  ...distinct(values.filter((one) => one !== UNSET)),
];

/** The values of a field, where each is one the file writes out. */
function knownIn(values: readonly Holding[]): Known | null {
  const known = values.flatMap((one) =>
    one === UNSET || (one.is !== 'literal' && one.is !== 'empty') ? [] : [one.is === 'empty' ? null : one.text],
  );
  return known.length === values.length ? known : null;
}

/** What is held where two ways meet. */
function merged(one: Held, other: Held): Held {
  const held = new Map<string, readonly Holding[]>();
  for (const name of new Set([...one.keys(), ...other.keys()])) {
    held.set(name, distinctHeld([...(one.get(name) ?? [UNSET]), ...(other.get(name) ?? [UNSET])]));
  }
  return held;
}

/** Adds what has to hold, each part of it alone, since two ways can share a part. */
function guarded(guards: Guards, condition: Condition): Guards {
  const parts =
    condition.is === 'all'
      ? condition.of
      : condition.is === 'not' && condition.of.is === 'any'
        ? condition.of.of.map(not)
        : [condition];
  return new Map([...guards, ...parts.map((one) => [JSON.stringify(one), one] as const)]);
}

const splitName = (name: string): readonly [head: string, path: string] => {
  const dot = name.indexOf('.');
  return dot === -1 ? [name, ''] : [name.slice(0, dot), name.slice(dot + 1)];
};

const GLOBAL_CONSTANTS: Readonly<Record<string, Value>> = {
  true: { is: 'literal', text: 'true' },
  false: { is: 'literal', text: 'false' },
  emptystring: EMPTY,
};

/** The operators of an assignment that add a record to a list. */
const ADDS_RECORD: ReadonlySet<string> = new Set(['Add', 'AddAtStart', 'AddItem']);

const wordsOfWritten = (value: Written): string => (value.is === 'empty' ? 'nothing' : value.text);

/** The choices of one field of a screen are one value for a condition, which asks for what the user chose there. */
function whatWasChosen(values: readonly Value[]): readonly Value[] {
  const [first] = values;
  const name = first?.asked;
  if (name === undefined || values.length === 1 || values.some(({ asked }) => asked !== name)) return values;
  return [{ ...notKnown(name), asked: name }];
}

/** Goes through one flow. */
class Walk {
  readonly #file: FlowFile;
  readonly #steps: ReadonlyMap<string, FileStep>;
  readonly #screenFields: ReadonlyMap<string, FileField>;
  /** The names that stand for the record that set the flow off, as it is and as it was. */
  readonly #record: ReadonlySet<string>;
  readonly #before: ReadonlySet<string>;
  /** The variables that a lookup puts its rows into, and no other step anything. */
  readonly #keepers = new Map<string, FileStep>();
  /** The fields that steps set, by their folded names, as the file writes them. */
  readonly #spelled: ReadonlyMap<string, string>;
  /** The variables that some step sets. */
  readonly #set: ReadonlySet<string>;
  /** The formulas and variables that are being looked up, so that one that names itself comes to an end. */
  readonly #open = new Set<string>();
  readonly #answers = new WeakMap<Held, Map<string, unknown>>();
  /** How often a formula or a variable was met that is being looked up already. */
  #cuts = 0;
  /** Whether the flow runs before the record is stored, so that what it sets in the record is no save of its own. */
  readonly #beforeSave: boolean;
  readonly notRead: NotRead[] = [];

  constructor(file: FlowFile) {
    this.#file = file;
    this.#beforeSave = file.start?.trigger === 'RecordBeforeSave';
    // Two elements of one name are a fault of the file. The first one is taken, as the engine does.
    this.#steps = new Map([...file.steps].reverse().map((one) => [foldName(one.name), one]));
    this.#screenFields = new Map(file.steps.flatMap(({ asks }) => asks.map((one) => [foldName(one.name), one])));
    const named = (name: string, builder: string): ReadonlySet<string> =>
      new Set([name, ...[file.builder.get(builder) ?? ''].filter((one) => one !== '').map(foldName)]);
    this.#record = named('$record', 'ObjectVariable');
    this.#before = named('$record__prior', 'OldObjectVariable');
    const sets = file.steps.flatMap((step) => [...step.outputs, ...step.settings].map((one) => ({ step, ...one })));
    this.#spelled = new Map(sets.map(({ to }) => splitName(to)[1]).map((field) => [foldName(field), field]));
    this.#set = new Set(sets.map(({ to }) => foldName(to)));
    for (const { step, to } of sets) {
      if (step.group === 'recordLookups' && sets.filter((one) => foldName(one.to) === foldName(to)).length === 1) {
        this.#keepers.set(foldName(to), step);
      }
    }
  }

  isRecord(name: string): boolean {
    return this.#record.has(foldName(name));
  }

  step(name: string): FileStep | undefined {
    return this.#steps.get(foldName(name));
  }

  /** What a name stands for at a place of the flow. */
  valuesOf(name: string, held: Held): Value[] {
    const folded = foldName(name);
    const now = held.get(folded);
    if (now === undefined) return this.#fixed(name, held);
    return distinct(now.flatMap((one) => (one === UNSET ? this.#fixed(name, held) : [one])));
  }

  /** What a name stands for, where no step has set it. */
  #fixed(name: string, held: Held): Value[] {
    const [head, path] = splitName(name);
    const folded = foldName(head);
    if (folded === '$globalconstant') return [GLOBAL_CONSTANTS[path.toLowerCase()] ?? notKnown(name)];
    if (this.#record.has(folded) && path !== '') return [{ is: 'field', of: 'record', path }];
    if (this.#before.has(folded) && path !== '') return [{ is: 'field', of: 'before', path }];
    const field = this.#screenFields.get(folded);
    if (field !== undefined) {
      // A user chooses one of the choices, or none, and types what he likes into any other field.
      const chosen = path === '' ? field.choices.flatMap((choice) => this.#fixed(choice, held)) : [];
      // A field that takes several choices gives them as one text, `A;B`.
      const several = /^MultiSelect/i.test(field.type ?? '') && chosen.length > 1 ? [notKnown(name)] : [];
      // A field that is required stays empty all the same where a rule of the screen does not show it.
      const none = field.required && !field.conditional ? [] : [EMPTY];
      const given = chosen.length === 0 ? [notKnown(name)] : [...chosen, ...several, ...none];
      return distinct(given).map((one) => ({ ...one, asked: field.name }));
    }
    if (path !== '') {
      const rows = this.rowsOf(head);
      const value = rows === null ? undefined : fixedBy(rows.of.filters).get(foldName(path));
      return [value ?? (rows === null ? notKnown(name) : { is: 'field', of: 'row', path, rows: rows.name })];
    }
    const constant = this.#file.constants.get(folded) ?? this.#file.choices.get(folded);
    if (constant !== undefined) return this.resolve(constant, held);
    const formula = this.#file.formulas.get(folded);
    if (formula === undefined) return [notKnown(name)];
    const values = this.#cached(held, `values of ${folded}`, () =>
      this.#once(folded, () => valuesOfFormula(formula, this.#names(held))),
    );
    return values?.slice() ?? [notKnown(name)];
  }

  /**
   * What a formula gives where the resources hold what they hold in `held`, worked out once: formulas that name each
   * other several times would be read again for every name otherwise. An answer that was cut short because a formula
   * names itself is not kept.
   */
  #cached<T>(held: Held, name: string, work: () => T): T {
    const known = this.#answers.get(held) ?? new Map<string, unknown>();
    this.#answers.set(held, known);
    if (known.has(name)) return known.get(name) as T;
    const cuts = this.#cuts;
    const answer = work();
    if (cuts === this.#cuts) known.set(name, answer);
    return answer;
  }

  /**
   * The rows a name stands for: the folded name of the lookup or of the loop that gives them, and the lookup that found
   * them. An older flow keeps them in a variable, which has them where nothing else puts a record into it.
   */
  rowsOf(name: string): { readonly name: string; readonly of: FileStep } | null {
    const folded = foldName(name);
    const step = this.#steps.get(folded) ?? this.#keepers.get(folded);
    if (step?.group === 'recordLookups') return { name: foldName(step.name), of: step };
    const { list = null } = step ?? {};
    const rows = list === null ? null : this.#once(`rows of ${folded}`, () => this.rowsOf(list));
    return rows === null || step === undefined ? null : { name: foldName(step.name), of: rows.of };
  }

  /** The record or the rows that a step writes to, as far as the flow says which those are. */
  targetOf(step: FileStep): RecordTarget {
    const of = (name: string): RecordTarget => ({
      ofTrigger: this.isRecord(name),
      rows: this.rowsOf(name),
      created: this.createOf(name),
    });
    if (step.record !== null) return step.record.includes('.') ? NO_TARGET : of(step.record);
    const id = idAskedFor(step.filters);
    if (id === null) return NO_TARGET;
    const [head, field] = splitName(id);
    if (foldName(field) === 'id') return of(head);
    return { ofTrigger: false, rows: this.rowsWithId(id), created: field === '' ? this.createOf(id) : null };
  }

  /** Whether a step sets fields of the record that is being saved, in a flow that runs before the record is stored. */
  setsRecord(step: FileStep): boolean {
    if (!this.#beforeSave) return false;
    // "Update Triggering Record" of Flow Builder is an update of `$Record`, and no save of its own there.
    if (step.group === 'recordUpdates') return this.targetOf(step).ofTrigger;
    return step.settings.some(({ to }) => {
      const [head, field] = splitName(to);
      return this.isRecord(head) && field !== '';
    });
  }

  /** Whether the flow can end after a step without another step that sets fields of the record that is being saved. */
  isLastToSet(step: FileStep): boolean {
    const seen = new Set<string>();
    const waiting = [step];
    for (let one = waiting.pop(); one !== undefined; one = waiting.pop()) {
      if (one.ways.length === 0) return true;
      for (const { to } of one.ways) {
        const next = to === null ? undefined : this.#steps.get(to);
        if (next === undefined) return true;
        if (seen.has(to ?? '') || this.setsRecord(next)) continue;
        seen.add(to ?? '');
        waiting.push(next);
      }
    }
    return false;
  }

  /** The fields that the steps so far have set in the record that is being saved, as `setBy` gives those of a step. */
  setInRecord(held: Held): ReturnType<Walk['setBy']> {
    const set = new Map<string, { path: string; values: readonly Holding[] }>();
    for (const [name, values] of held) {
      const [head, field] = splitName(name);
      if (field !== '' && this.#record.has(head)) set.set(field, { path: this.#spelled.get(field) ?? field, values });
    }
    return set;
  }

  /** The lookup that asks for the record with the id in a variable. Two steps that ask for one id mean the same record. */
  rowsWithId(id: string): ReturnType<Walk['rowsOf']> {
    const like = this.#file.steps.find(
      ({ group, filters }) => group === 'recordLookups' && foldName(idAskedFor(filters) ?? '') === foldName(id),
    );
    return like === undefined || this.#set.has(foldName(id)) ? null : this.rowsOf(like.name);
  }

  /** The variables that a caller can fill and no step changes. */
  inputs(): string[] {
    return this.#file.variables.flatMap(({ name, input }) =>
      input && !this.#set.has(foldName(name)) ? [foldName(name)] : [],
    );
  }

  /** The record that a name stands for, or the id in it. */
  handed(name: string): Hands | null {
    const [head, path] = splitName(name);
    if (path !== '' && foldName(path) !== 'id') return null;
    if (this.isRecord(head)) return 'record';
    const rows = this.rowsOf(head) ?? (path === '' ? this.rowsWithId(name) : null);
    if (rows !== null) return { rows: rows.name };
    const create = this.createOf(head);
    return create === null ? null : { created: foldName(create.name) };
  }

  /** The step that creates the record a name stands for: by the record, by its id, or by the name of the step. */
  createOf(name: string): FileStep | null {
    const folded = foldName(name);
    const creates = this.#file.steps.filter(
      (step) =>
        step.group === 'recordCreates' &&
        [step.name, step.record ?? '', ...step.outputs.map(({ to }) => to)].some((one) => foldName(one) === folded),
    );
    return creates.length === 1 ? (creates[0] ?? null) : null;
  }

  /** The fields a step sets in the records it writes, by their folded names, with the name as the file writes it. */
  setBy(step: FileStep, held: Held): Map<string, { readonly path: string; readonly values: readonly Holding[] }> {
    const set = new Map<string, { path: string; values: readonly Holding[] }>();
    if (step.record !== null && step.fields.length === 0) {
      // Without fields of its own, the step saves the record with every field that was set in it.
      const prefix = `${foldName(step.record)}.`;
      for (const [name, values] of held) {
        if (!name.startsWith(prefix)) continue;
        const field = name.slice(prefix.length);
        set.set(field, { path: this.#spelled.get(field) ?? field, values });
      }
    }
    for (const { to, value } of step.fields) set.set(foldName(to), { path: to, values: this.resolve(value, held) });
    return set;
  }

  #once<T>(name: string, work: () => T): T | null {
    if (this.#open.has(name)) {
      this.#cuts += 1;
      return null;
    }
    this.#open.add(name);
    try {
      return work();
    } finally {
      this.#open.delete(name);
    }
  }

  #names(held: Held): FormulaNames {
    return {
      mergeFields: true,
      values: (name) => this.valuesOf(name, held),
      condition: (name) => this.#conditionNamed(name, held),
    };
  }

  /** The condition that a formula of the flow says, or an outcome of a decision. `null` for a name that is neither. */
  #conditionNamed(name: string, held: Held): Condition | null {
    const folded = foldName(name);
    const formula = this.#file.formulas.get(folded);
    if (formula === undefined) return this.#outcomeNamed(name, held);
    const condition = this.#cached(held, `condition of ${folded}`, () =>
      this.#once(folded, () => conditionOfFormula(formula, this.#names(held))),
    );
    return condition ?? open(name);
  }

  /**
   * The condition under which a decision takes the outcome of a name: its own, and none of those before it. Process
   * Builder asks so whether a field has changed, with a decision of its own whose outcome the next one compares with
   * `true`.
   */
  #outcomeNamed(name: string, held: Held): Condition | null {
    const folded = foldName(name);
    for (const { group, rules } of this.#file.steps) {
      const index = group === 'decisions' ? rules.findIndex((rule) => foldName(rule.name ?? '') === folded) : -1;
      const [rule, before] = [rules[index], rules.slice(0, Math.max(index, 0))];
      if (rule === undefined) continue;
      const taken = (): Condition =>
        all([...before.map((one) => not(this.conditionOfRule(one, held))), this.conditionOfRule(rule, held)]);
      return this.#once(`outcome ${folded}`, taken) ?? open(name);
    }
    return null;
  }

  resolve(value: Written, held: Held): Value[] {
    if (value.is === 'literal') return [literal(value.text)];
    if (value.is === 'empty') return [EMPTY];
    if (value.is === 'reference') return this.valuesOf(value.text, held);
    if (value.is === 'other') return [notKnown(value.text)];
    return valuesOfFormula(value.text, this.#names(held))?.slice() ?? [notKnown(value.text)];
  }

  /**
   * The condition that a group of tests says. `sideOf` gives the field that the left side of a filter names. Without it
   * the left side is a resource of the flow.
   */
  conditionOf(tests: Tests, held: Held, line: number, sideOf?: (path: string) => Value): Condition {
    if (tests.formula !== null) {
      const condition = conditionOfFormula(tests.formula, this.#names(held));
      if (condition === null) this.notRead.push({ what: 'formula', line });
      return condition ?? open(tests.formula);
    }
    const parts = tests.of.map((one) =>
      'of' in one ? this.conditionOf(one, held, line, sideOf) : this.#test(one, held, line, sideOf),
    );
    const joined = withLogic(tests.logic, parts);
    if (joined === null) this.notRead.push({ what: `logic:${tests.logic ?? ''}`, line });
    return joined ?? open(tests.logic ?? '');
  }

  #test(
    { left, operator, right }: Extract<Tests['of'][number], { left: string }>,
    held: Held,
    line: number,
    sideOf?: (path: string) => Value,
  ): Condition {
    const written = `${left} ${operator ?? '?'} ${wordsOfWritten(right)}`;
    // A test tells the empty text from no value, where a field that is stored does not.
    const isEmptyText = right.is === 'reference' && foldName(right.text) === '$globalconstant.emptystring';
    const rights = isEmptyText ? [EMPTY_TEXT] : this.resolve(right, held);
    const [other] = rights;
    if (sideOf === undefined && (operator === 'EqualTo' || operator === 'NotEqualTo') && other?.is === 'literal') {
      // A formula that is compared with true or false is the condition itself.
      const wanted = other.text.toLowerCase();
      const meant = wanted === 'true' || wanted === 'false' ? this.#conditionNamed(left, held) : null;
      if (meant !== null) return (wanted === 'true') === (operator === 'EqualTo') ? meant : not(meant);
    }
    const lefts = sideOf === undefined ? whatWasChosen(this.valuesOf(left, held)) : [sideOf(left)];
    const [one] = lefts;
    if (one === undefined || other === undefined || lefts.length > 1 || rights.length > 1) return open(written);
    const condition = flowTest(one, operator, other, written);
    if (condition === null) this.notRead.push({ what: `operator:${operator ?? ''}`, line });
    return condition ?? open(written);
  }

  /** The condition of an outcome of a decision. */
  conditionOfRule(rule: FileRule, held: Held): Condition {
    const condition = this.conditionOf(rule.tests, held, rule.line);
    return rule.changedOnly ? came(condition) : condition;
  }

  /** The condition on which a record sets off the flow. */
  entry(): Condition {
    const { start } = this.#file;
    if (start === null) return ALWAYS;
    const condition = this.conditionOf(start.tests, new Map(), start.line, ofRecord);
    return start.changedOnly ? came(condition) : condition;
  }

  /**
   * What the resources hold once a step has run. `failed`: the step leaves on its way for a fault, so the record holds
   * what it held before, and not what the save would have written.
   */
  after(step: FileStep, before: Held, failed = false): Held {
    const held = new Map(before);
    for (const { to, from } of step.outputs) {
      forget(held, foldName(to));
      // An older lookup puts single fields of the row into variables.
      if (from !== null) held.set(foldName(to), this.#fixed(`${step.name}.${from}`, held));
      else if (step.group === 'recordLookups') held.delete(foldName(to));
    }
    const creates = step.group === 'recordCreates';
    // Rows that are found anew hold what their filters say, and nothing the flow saved in other rows before.
    if (step.group === 'recordLookups' || creates) {
      forgetSaved(
        held,
        savedIn(creates ? { ...NO_TARGET, created: step } : { ...NO_TARGET, rows: this.rowsOf(step.name) }),
      );
    }
    if (!failed && (step.group === 'recordUpdates' || creates)) {
      const target = creates ? { ...NO_TARGET, created: step } : this.targetOf(step);
      const saved = savedIn(target) ?? '';
      for (const [field, { values }] of saved === '' ? [] : this.setBy(step, held)) {
        // A field that was set only on some of the ways to the step keeps what the record held on the others.
        const had = held.get(saved + field) ?? [UNSET];
        const now = distinctHeld(values.flatMap((one) => (one === UNSET ? had : [one])));
        held.set(saved + field, now);
        if (this.#beforeSave && target.ofTrigger) held.set(`$record.${field}`, now);
      }
    }
    for (const field of step.asks) {
      const typed: Value = { ...notKnown(field.name), asked: field.name };
      if (field.bound !== null) held.set(foldName(field.bound), [typed]);
      for (const to of field.outputs) held.set(foldName(to), [typed]);
    }
    for (const { to, operator, value } of step.settings) {
      const target = foldName(to);
      const from = value.is === 'reference' ? foldName(value.text) : '';
      // What a formula gave before the step set something is no answer any more.
      this.#answers.delete(held);
      const values = this.resolve(value, held);
      if (operator === 'Assign') {
        if (!to.includes('.')) copyRecord(held, from, target, false);
        held.set(target, values);
      } else if (ADDS_RECORD.has(operator) && !to.includes('.') && from !== '' && !from.includes('.')) {
        copyRecord(held, from, target, true);
        held.set(target, [notKnown(to)]);
      } else {
        held.set(target, [notKnown(to)]);
      }
    }
    this.#answers.delete(held);
    return held;
  }

  /**
   * Carries something along every way of the flow, until nothing new comes to any step. Gives what each step the flow
   * comes to has got, by its folded name. `pass` says what goes on along each of the ways of a step.
   */
  #carry<T>(
    atStart: T,
    merge: (known: T, more: T) => T,
    same: (one: T, other: T) => boolean,
    pass: (step: FileStep, name: string, got: T) => readonly T[],
  ): Map<string, T> {
    const come = new Map<string, T>();
    const waiting: string[] = [];
    const reach = (to: string | null, more: T): void => {
      if (to === null || !this.#steps.has(to)) return;
      const known = come.get(to);
      const next = known === undefined ? more : merge(known, more);
      if (known !== undefined && same(known, next)) return;
      come.set(to, next);
      if (!waiting.includes(to)) waiting.push(to);
    };
    for (const step of this.#file.steps) if (step.group === 'start') reach(foldName(step.name), atStart);
    reach(this.#file.first, atStart);
    for (let name = waiting.shift(); name !== undefined; name = waiting.shift()) {
      const step = this.#steps.get(name);
      const got = come.get(name);
      if (step === undefined || got === undefined) continue;
      const goesOn = pass(step, name, got);
      for (const [index, { to }] of step.ways.entries()) reach(to, goesOn[index] ?? got);
    }
    return come;
  }

  /** Every step the flow comes to, by its folded name, with what holds when it does. */
  states(): ReadonlyMap<string, State> {
    const held = this.#carry<Held>(
      new Map(
        this.#file.variables.map(({ name, input, value }) => [
          foldName(name),
          // A variable that a caller can fill holds what the caller gives it.
          input ? [notKnown(name)] : value === null ? [EMPTY] : this.resolve(value, new Map()),
        ]),
      ),
      merged,
      (one, other) =>
        one.size === other.size && [...one].every(([name, values]) => other.get(name)?.length === values.length),
      (step, name, got) => {
        const after = this.after(step, got);
        return step.ways.map(({ way }) => {
          if (way === 'fault') return this.after(step, got, true);
          if (way !== 'each' && step.group !== 'collectionProcessors') return after;
          const passed = new Map(after);
          copyRecord(passed, foldName(step.list ?? ''), name, false);
          if (way === 'each') {
            for (const { to } of step.outputs) copyRecord(passed, name, foldName(to), false);
            // The next row of a loop is another record than the one the flow saved something in.
            forgetSaved(passed, `$saved:rows:${name}.`);
          }
          return passed;
        });
      },
    );
    // The conditions are read once it is known what every resource can hold, since a loop can come back to one.
    const guards = this.#carry<Guards>(
      guarded(new Map(), this.entry()),
      (known, more) => new Map([...known].filter(([text]) => more.has(text))),
      (one, other) => one.size === other.size,
      (step, name, got) => {
        if (step.group !== 'decisions') return [];
        const after = held.get(name) ?? new Map<string, readonly Holding[]>();
        // An outcome is looked at only where none before it held, and the last way is taken where none did.
        let none = got;
        const outcomes = step.ways.filter(({ way }) => way === 'outcome');
        return step.ways.map((way) => {
          const rule = way.way === 'outcome' ? step.rules[outcomes.indexOf(way)] : undefined;
          if (rule === undefined) return none;
          const condition = this.conditionOfRule(rule, after);
          const holds = guarded(none, condition);
          none = guarded(none, not(condition));
          return holds;
        });
      },
    );
    return new Map([...held].map(([name, one]) => [name, { held: one, guards: guards.get(name) ?? new Map() }]));
  }

  /** The steps the flow comes to at once, and not only on a path that runs later or after a wait. */
  atOnce(): ReadonlySet<string> {
    const seen = new Set<string>();
    const waiting = this.#file.steps.filter(({ group }) => group === 'start').map(({ name }) => foldName(name));
    if (this.#file.first !== null) waiting.push(this.#file.first);
    for (let name = waiting.pop(); name !== undefined; name = waiting.pop()) {
      const step = this.#steps.get(name);
      if (step === undefined || seen.has(name)) continue;
      seen.add(name);
      if (step.group === 'waits') continue;
      for (const { way, to } of step.ways)
        if (to !== null && !(step.group === 'start' && way === 'path')) waiting.push(to);
    }
    return seen;
  }

  /**
   * The resources of which the flow does not know everything they hold: what a caller, an action, a subflow, Apex, a
   * transform or a component of a screen filled, and what such a one was put into. With `built`, also every record
   * that the flow did not build itself from an empty variable, such as a row it found: the flow knows what it changed
   * in such a record, and not what the record holds.
   */
  foreign(built = false): (name: string) => boolean {
    const variables = new Set(this.#file.variables.map(({ name }) => foldName(name)));
    const foreign = new Set(this.#file.variables.filter(({ input }) => input).map(({ name }) => foldName(name)));
    for (const step of this.#file.steps) {
      for (const field of step.asks) for (const to of field.outputs) foreign.add(foldName(to));
      if (step.action === null && step.group !== 'transforms' && !built) continue;
      foreign.add(foldName(step.name));
      for (const { to } of step.outputs) foreign.add(foldName(to));
    }
    const isForeign = (name: string): boolean => foreign.has(name) || (built && !variables.has(name));
    const passed = this.#file.steps.flatMap(({ name, list, settings }) => [
      ...(list === null ? [] : [[list, name]]),
      ...settings.flatMap(({ to, value }) => (value.is === 'reference' && !to.includes('.') ? [[value.text, to]] : [])),
    ]);
    for (let size = -1; size !== foreign.size;) {
      size = foreign.size;
      for (const [from = '', to = ''] of passed) if (isForeign(foldName(splitName(from)[0]))) foreign.add(foldName(to));
    }
    return isForeign;
  }
}

/** The values that the filters of a lookup give its rows, where all of them have to hold. */
function fixedBy(filters: Tests): Map<string, Value> {
  const fixed = new Map<string, Value>();
  if (filters.formula !== null || (filters.logic ?? 'and').toLowerCase() !== 'and') return fixed;
  for (const one of filters.of) {
    if ('of' in one || one.operator !== 'EqualTo' || one.right.is !== 'literal') continue;
    fixed.set(foldName(one.left), literal(one.right.text));
  }
  return fixed;
}

/** What the filters ask the id to be, where they ask for nothing else but that. */
function idAskedFor({ of: [one, more], formula }: Tests): string | null {
  if (one === undefined || more !== undefined || formula !== null || 'of' in one) return null;
  if (foldName(one.left) !== 'id' || one.operator !== 'EqualTo' || one.right.is !== 'reference') return null;
  return one.right.text;
}

/** A record that a step writes to: the one that set the flow off, rows that a lookup found, or one a step created. */
interface RecordTarget {
  readonly ofTrigger: boolean;
  readonly rows: ReturnType<Walk['rowsOf']>;
  readonly created: FileStep | null;
}
const NO_TARGET: RecordTarget = { ofTrigger: false, rows: null, created: null };

/**
 * The start of the names under which the fields are kept that the flow has saved in a record, beside its resources:
 * `$Record` keeps the values it had at the start, and a row those it was found with. `null` where the flow does not
 * say which record it is.
 */
const savedIn = ({ ofTrigger, rows, created }: RecordTarget): string | null =>
  ofTrigger
    ? '$saved:record.'
    : rows !== null
      ? `$saved:rows:${rows.name}.`
      : created !== null
        ? `$saved:created:${foldName(created.name)}.`
        : null;

function forgetSaved(held: Map<string, readonly Holding[]>, saved: string | null): void {
  if (saved !== null) for (const name of [...held.keys()]) if (name.startsWith(saved)) held.delete(name);
}

const ofRecord = (path: string): Value => ({ is: 'field', of: 'record', path });
const ofRow = (path: string): Value => ({ is: 'field', of: 'row', path });

/** Everything a resource holds is something a step gave it, of which nothing is known. */
function forget(held: Map<string, readonly Holding[]>, name: string): void {
  for (const one of [...held.keys()]) if (one.startsWith(`${name}.`)) held.delete(one);
  held.set(name, [notKnown(name)]);
}

/**
 * Gives a record, or a list of records, the fields that were set in another. Where it is added to a list, a field of the
 * list is one of any record in it.
 */
function copyRecord(held: Map<string, readonly Holding[]>, from: string, to: string, adds: boolean): void {
  const fields = (of: string): Map<string, readonly Holding[]> =>
    new Map(
      [...held].flatMap(([name, values]) => (name.startsWith(`${of}.`) ? [[name.slice(of.length + 1), values]] : [])),
    );
  const given = from === '' || from === to ? new Map<string, readonly Holding[]>() : fields(from);
  const had = fields(to);
  // A list is empty only where it is so on every way to the step.
  const isEmpty = (held.get(to) ?? []).every((one) => one !== UNSET && one.is === 'empty');
  for (const name of new Set([...given.keys(), ...had.keys()])) {
    const values = given.get(name);
    if (!adds || isEmpty) {
      if (values === undefined) held.delete(`${to}.${name}`);
      else held.set(`${to}.${name}`, values);
    } else {
      held.set(`${to}.${name}`, distinctHeld([...(had.get(name) ?? [UNSET]), ...(values ?? [UNSET])]));
    }
  }
}

/** The events of the kinds of `recordTriggerType`, and of the trigger of a process of Process Builder. */
const EVENTS: Readonly<Record<string, readonly RecordEvent[]>> = {
  Create: ['create'],
  Update: ['update'],
  CreateAndUpdate: ['create', 'update'],
  Delete: ['delete'],
  onCreateOnly: ['create'],
  onAllChanges: ['create', 'update'],
};
const SAVED: readonly RecordEvent[] = ['create', 'update'];

/** The types of a process of Process Builder that a record sets off, and of one that an event does. */
const PROCESSES: ReadonlySet<string> = new Set(['Workflow', 'CustomEvent']);

const WRITES: Readonly<Record<string, readonly RecordEvent[]>> = {
  recordCreates: ['create'],
  recordUpdates: ['update'],
  recordDeletes: ['delete'],
};

const foldNameOf = (name: string | undefined): string | null => (name === undefined ? null : foldName(name));

const isLookup = ({ toType, attrs }: Reference): boolean => toType === 'CustomObject' && attrs?.['op'] === 'lookup';

/** Reads a flow. */
export function readFlow(document: XmlDocument, { key, name, path, references }: FlowInput): FlowFacts {
  const file = readFlowFile(document, key, name);
  const walk = new Walk(file);
  const states = walk.states();
  const atOnce = walk.atOnce();
  const foreign = walk.foreign();
  const notBuilt = walk.foreign(true);
  const notRead = [...file.notRead];

  const placeAt = (line: number, component: ComponentKey | null = null): Place => ({
    component: component ?? key,
    path,
    line,
  });
  const keyOfStep = (step: string): ComponentKey | null => keyOf('Flow', name, step);
  const storedOf = (step: string): readonly Reference[] => {
    const from = keyOfStep(step);
    return from === null ? [] : references(from);
  };
  /** The object a step or a variable is of, as the analysis worked it out. `op` asks for what the step does to it. */
  const objectOf = (step: string): { object: ComponentKey; tier: ConfidenceTier } | null => {
    const found = storedOf(step).find(
      ({ to, toType, attrs }) =>
        to !== null && toType === 'CustomObject' && attrs?.['op'] !== undefined && attrs['op'] !== 'lookup',
    );
    return found?.to == null ? null : { object: found.to, tier: found.confidence };
  };

  const { start, processType, builder } = file;
  const isProcess = start === null && processType !== null && PROCESSES.has(processType);
  const stored = [...references(key), ...(start === null ? [] : storedOf('flow-start'))].find(
    ({ kind, toType }) => kind === 'triggers-on' && toType === 'CustomObject',
  );
  // An object that the snapshot holds no file of, as one of a package, is taken as the flow writes it, where a record
  // or an event of it sets the flow off.
  const setOff = /^(Record|PlatformEvent)/.test(start?.trigger ?? '') ? start?.object : undefined;
  const written = setOff ?? (isProcess ? builder.get('ObjectType') : undefined) ?? null;
  const named = stored?.to != null || written === null ? null : keyOf('CustomObject', written);
  const sets: { readonly to: ComponentKey; readonly confidence: ConfidenceTier } | undefined =
    stored?.to != null
      ? { to: stored.to, confidence: stored.confidence }
      : named === null
        ? undefined
        : { to: named, confidence: 'probable' };
  const none: State = { held: new Map(), guards: new Map() };
  const entry = walk.entry();
  const beforeSave = start?.trigger === 'RecordBeforeSave' || start?.trigger === 'RecordBeforeDelete';

  const events = ((): readonly RecordEvent[] => {
    if (start?.trigger === 'PlatformEvent' || processType === 'CustomEvent') return ['create'];
    if (start?.trigger === 'RecordBeforeDelete') return ['delete'];
    const said = isProcess ? builder.get('TriggerType') : start?.recordTrigger;
    const known = said == null ? undefined : EVENTS[said];
    if (known === undefined && sets !== undefined)
      notRead.push({ what: 'start.recordTriggerType', line: start?.line ?? 1 });
    return known ?? SAVED;
  })();

  /** The writes of a step, from the fields it sets. */
  const writesOf = (object: ComponentKey | null, set: ReturnType<Walk['setBy']>): FieldWrite[] =>
    [...set].flatMap(([folded, { path: field, values: holdings }]) => {
      const named = object === null ? null : fieldOf(object, field);
      if (named === null) return [];
      const values = holdings.filter((one) => one !== UNSET);
      const write: FieldWrite = { field: named, path: field, values, always: !holdings.includes(UNSET) };
      if (folded !== 'recordtypeid') return [write];
      // The id of a record type comes from a lookup that names the record type.
      const types = values.map((one) => (one.is === 'field' && one.of === 'row' ? recordTypeOf(one) : null));
      const known = types.filter((one) => one !== null);
      return known.length === 0 || known.length < types.length
        ? [write]
        : [write, { ...write, path: 'RecordType.DeveloperName', values: known }];
    });
  const recordTypeOf = ({ path: field, rows }: { path: string; rows?: string }): Value | null => {
    const step = walk.rowsOf(rows ?? '')?.of;
    if (step === undefined || foldName(field) !== 'id' || foldName(step.object ?? '') !== 'recordtype') return null;
    return fixedBy(step.filters).get('developername') ?? null;
  };

  /** What the fields of a record hold where a condition holds. `of` is the start of their names in it. */
  const known = (condition: Condition, of: string): [string, Known][] =>
    [...limitsOf(condition)].flatMap(([field, values]) =>
      field.startsWith(of) && !field.includes('>', of.length) ? [[field.slice(of.length), values]] : [],
    );
  /**
   * What is known of a record a step writes or submits: what the filters that chose it ask for, the conditions on the
   * way, and over both what the flow has saved in it since.
   */
  const knownOf = (
    target: RecordTarget,
    filters: Tests | null,
    when: Condition,
    { held }: State,
    line: number,
  ): Map<string, Known> => {
    const { ofTrigger, rows } = target;
    const asked = [...(filters === null ? [] : [filters]), ...(rows === null ? [] : [rows.of.filters])];
    const found = new Map<string, Known | null>([
      ...asked.flatMap((one) => known(walk.conditionOf(one, held, line, ofRow), 'row:')),
      ...(rows === null ? [] : known(when, `row:${rows.name}>`)),
      ...(ofTrigger ? known(when, 'record:') : []),
    ]);
    const saved = savedIn(target) ?? '';
    for (const [name, values] of saved === '' ? [] : held) {
      if (!name.startsWith(saved)) continue;
      const field = name.slice(saved.length);
      // On a way where the flow did not save the field, the record holds what it held before.
      const others = values.includes(UNSET) ? found.get(field) : [];
      const written = knownIn(values.filter((one) => one !== UNSET));
      found.set(field, written === null || others == null ? null : [...new Set([...others, ...written])]);
    }
    return new Map([...found].flatMap(([field, values]) => (values === null ? [] : [[field, values]])));
  };

  const effects: Effect[] = [];
  const submits: Submit[] = [];
  const effectsOf = (step: FileStep, state: State, when: Condition, later: boolean): void => {
    const from = keyOfStep(step.name) ?? key;
    const base = { from, place: placeAt(step.line, from), by: 'flow' as const, when, later, reevaluates: false };
    const wrote = WRITES[step.group];
    const setsRecord = walk.setsRecord(step);
    if (wrote !== undefined && !setsRecord) {
      const found = objectOf(step.name);
      if (found === null) notRead.push({ what: `${step.group}.object`, line: step.line });
      const creates = step.group === 'recordCreates';
      const { ofTrigger } = walk.targetOf(step);
      const before = creates
        ? new Map<string, Known>()
        : knownOf(walk.targetOf(step), step.filters, when, state, step.line);
      const object = found?.object ?? null;
      const isDelete = step.group === 'recordDeletes';
      const head = foldName(splitName(step.record ?? '')[0]);
      effects.push({
        ...base,
        object,
        events: step.upserts ? SAVED : wrote,
        save: 'own',
        fields: isDelete ? [] : writesOf(object, walk.setBy(step, state.held)),
        // Of a record that is created, every field counts, and the flow knows them only where it built the record.
        complete: step.fields.length > 0 || step.record === null || !(creates ? notBuilt : foreign)(head),
        ofTrigger,
        before,
        tier: found?.tier ?? 'possible',
      });
    }
    // The record is stored once, with what the steps of the flow have set in it by then. So what a step sets counts
    // where the flow can end after it, together with what the steps before it set and no later one took back.
    if (setsRecord && sets !== undefined && walk.isLastToSet(step)) {
      effects.push({
        ...base,
        object: sets.to,
        events,
        save: 'before',
        fields: writesOf(sets.to, walk.setInRecord(walk.after(step, state.held))),
        complete: true,
        ofTrigger: true,
        before: new Map(known(when, 'record:')),
        tier: sets.confidence,
      });
    }
    if (step.action?.type === 'submit') submits.push(submitOf(step.action, state, when, from, step.line));
  };

  const submitOf = (action: FileAction, state: State, when: Condition, from: ComponentKey, line: number): Submit => {
    const given = (input: string): Written | undefined =>
      action.inputs.find((one) => foldName(one.name) === foldName(input))?.value;
    const only = (input: string): string | null => {
      const value = given(input);
      const [one, more] = value === undefined ? [] : walk.resolve(value, state.held);
      return one?.is === 'literal' && more === undefined ? one.text : null;
    };
    const id = given('objectId');
    const [head] = splitName(id?.is === 'reference' ? id.text : '');
    const rows = walk.rowsOf(head) ?? (id?.is === 'reference' ? walk.rowsWithId(id.text) : null);
    const create = walk.createOf(head);
    // A record that the flow created holds what it was created with, and what the flow saved in it since.
    const target: RecordTarget =
      create === null ? { ofTrigger: walk.isRecord(head), rows, created: null } : { ...NO_TARGET, created: create };
    let object = target.ofTrigger ? (sets?.to ?? null) : null;
    const before = knownOf(target, null, when, state, line);
    if (create !== null) object = objectOf(create.name)?.object ?? null;
    else if (target.rows !== null) object = storedOf(target.rows.of.name).find(isLookup)?.to ?? null;
    if (object === null) notRead.push({ what: 'actionCalls.objectId', line });
    return {
      from,
      place: placeAt(line, from),
      object,
      before,
      process: only('processDefinitionNameOrId'),
      ofTrigger: target.ofTrigger,
      skipsCriteria: only('skipEntryCriteria')?.toLowerCase() === 'true',
      when,
    };
  };

  const actionOf = (action: FileAction, held: Held): FlowAction => ({
    type: action.type,
    name: action.name,
    inputs: action.inputs.map(({ name: input, value }) => ({
      name: input,
      values: walk.resolve(value, held),
      hands: value.is === 'reference' ? walk.handed(value.text) : null,
    })),
  });
  /** The variable with the record a step works on. */
  const recordOf = (step: FileStep): FlowStep['record'] => {
    const submitted = step.action?.inputs.find((one) => foldName(one.name) === 'objectid')?.value;
    const id =
      submitted === undefined ? idAskedFor(step.filters) : submitted.is === 'reference' ? submitted.text : null;
    const named = step.record ?? (step.group in WRITES || submitted !== undefined ? id : null);
    return named === null ? null : { name: foldName(splitName(named)[0]), is: walk.handed(named) };
  };
  const testsOf = ({ of }: Tests, held: Held): LookupTest[] =>
    of.flatMap((one) =>
      'of' in one
        ? testsOf(one, held)
        : [{ field: one.left, operator: one.operator, values: walk.resolve(one.right, held) }],
    );

  const whens = new Map<FileStep, Condition>();
  const steps = file.steps
    .filter(({ group }) => group !== 'start')
    .map((step) => {
      const folded = foldName(step.name);
      const state = walk.step(folded) === step ? states.get(folded) : undefined;
      const { held, guards } = state ?? none;
      const when = all([...guards.values()]);
      const later = !atOnce.has(folded);
      if (state !== undefined) {
        whens.set(step, when);
        effectsOf(step, state, when, later);
      }
      const own = keyOfStep(step.name);
      const outcomes = step.ways.filter(({ way }) => way === 'outcome' || way === 'event');
      return {
        key: own,
        name: step.name,
        label: step.label,
        kind: step.kind,
        place: placeAt(step.line, own),
        ways: step.ways,
        reached: state !== undefined,
        later,
        when,
        rules: step.rules.map((rule, index) => ({
          name: rule.name,
          label: rule.label,
          condition: walk.conditionOfRule(rule, held),
          to: outcomes[index]?.to ?? null,
        })),
        lookup:
          step.group === 'recordLookups'
            ? {
                object: storedOf(step.name).find(isLookup)?.to ?? null,
                filters: walk.conditionOf(step.filters, held, step.line, ofRow),
                tests: testsOf(step.filters, held),
                allOf: (step.filters.logic ?? 'and').toLowerCase() === 'and',
                sort: step.sort,
                firstOnly: step.firstOnly,
              }
            : null,
        rowsOf: foldNameOf(walk.rowsOf(step.name)?.of.name),
        record: recordOf(step),
        action: step.action === null ? null : actionOf(step.action, held),
        asks: step.asks,
        stageSteps: step.stageSteps.map((one) => ({
          name: one.name,
          label: one.label,
          action: actionOf(one.action, held),
          condition: walk.conditionOf(one.entry, held, one.line),
          assignees: one.assignees.map(({ type, value }) => ({
            type,
            // The name of one user has no place in a report.
            values: walk
              .resolve(value, held)
              .map((who) => (type === 'User' && who.is === 'literal' ? notKnown('a user') : who)),
          })),
        })),
        targets: storedOf(step.name).flatMap(({ to, kind, attrs, confidence, location }) =>
          to !== null && (kind === 'calls' || attrs?.['via'] === 'action')
            ? [{ key: to, calls: kind === 'calls', tier: confidence, place: placeAt(location?.line ?? step.line, own) }]
            : [],
        ),
      };
    });

  // A field of a screen fills the fields that are set to what it gives.
  const fills = new Map<string, Set<ComponentKey>>();
  for (const { field, values } of effects.flatMap((one) => one.fields)) {
    for (const { asked } of values)
      if (asked !== undefined) fills.set(asked, (fills.get(asked) ?? new Set()).add(field));
  }

  /** A process of Process Builder starts for every record, and its decisions say for which one it does something. */
  const acts = file.steps.flatMap((one) => (one.group in WRITES || one.action !== null ? (whens.get(one) ?? []) : []));
  const listener: Listener | null =
    sets === undefined || start?.trigger === 'Scheduled'
      ? null
      : {
          component: key,
          place: placeAt(start?.line ?? 1),
          by: isProcess ? 'process' : 'flow',
          object: sets.to,
          events,
          runs: [beforeSave ? 'before' : 'after'],
          condition: isProcess ? any(acts) : entry,
          order: file.order,
          tier: sets.confidence,
        };
  const scheduled = start?.trigger === 'Scheduled' ? start : null;
  return {
    key,
    name,
    label: file.label,
    place: placeAt(1),
    processType,
    active: file.status === null ? null : file.status === 'Active',
    onScreen: file.steps.some(({ group }) => group === 'screens') || processType === 'Flow',
    listener,
    schedule:
      scheduled === null
        ? null
        : {
            frequency: scheduled.schedule ?? 'Once',
            object: storedOf('flow-start').find(({ toType }) => toType === 'CustomObject')?.to ?? null,
            condition: entry,
          },
    paths: start?.paths ?? [],
    steps: steps.map((step) => ({
      ...step,
      asks: step.asks.map(({ name: asked, label, type, required, component, choices }) => ({
        name: asked,
        label,
        type,
        required,
        component,
        choices,
        fills: [...(fills.get(asked) ?? [])].sort(),
      })),
    })),
    effects,
    submits,
    inputs: walk.inputs(),
    hidden: file.hidden,
    // The conditions of a step are read more than once, and what is not read of them counts once.
    notRead: [
      ...new Map([...notRead, ...walk.notRead].map((one) => [`${one.what}:${String(one.line)}`, one])).values(),
    ].sort((one, other) => one.line - other.line),
  };
}
