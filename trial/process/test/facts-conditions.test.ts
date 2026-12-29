/** Conditions in the forms of flows, workflow rules and approval processes, and what can be said of them. */
import { describe, expect, it } from 'vitest';
import {
  all,
  any,
  came,
  conditionText,
  criterion,
  decide,
  flowTest,
  limitsOf,
  momentOf,
  not,
  open,
  testedPaths,
  withLogic,
  type Condition,
  type Known,
  type RecordState,
} from '../src/facts/conditions.ts';
import { conditionOfFormula, FIELDS_OF_RECORD, valuesOfFormula, type FormulaNames } from '../src/facts/formulas.ts';
import { EMPTY, EMPTY_TEXT, literal, notKnown, type Value } from '../src/facts/values.ts';

const field = (path: string): Value => ({ is: 'field', of: 'record', path });
const is = (path: string, value: string): Condition => {
  const condition = flowTest(field(path), 'EqualTo', literal(value), `${path} = ${value}`);
  if (condition === null) throw new Error('The operator is one that is read.');
  return condition;
};

/** A record with these values. A field that is not named is not known. */
const record = (now: Record<string, Known>, more: Partial<RecordState> = {}): RecordState => ({
  created: false,
  now: (path) => now[path] ?? null,
  before: () => null,
  changed: () => null,
  same: (_, one, other) => one === other,
  ...more,
});
const holds = (condition: Condition | null, state: RecordState): boolean | null =>
  condition === null ? null : decide(condition, state).holds;

describe('the logic between conditions', () => {
  const parts = ['A', 'B', 'C'].map((name) => is('Stage', name));
  const text = (logic: string | null): string | null => {
    const read = withLogic(logic, parts);
    return read === null ? null : conditionText(read);
  };

  it('reads every form', () => {
    expect(text(null)).toBe('Stage = A AND Stage = B AND Stage = C');
    expect(text('AND')).toBe('Stage = A AND Stage = B AND Stage = C');
    expect(text('or')).toBe('Stage = A OR Stage = B OR Stage = C');
    expect(text('1 AND (2 OR 3)')).toBe('Stage = A AND (Stage = B OR Stage = C)');
    expect(text('(1 OR 2) AND NOT(3)')).toBe('(Stage = A OR Stage = B) AND NOT (Stage = C)');
    expect(text('1 or 2 and 3')).toBe('Stage = A OR (Stage = B AND Stage = C)');
    expect(withLogic('no_conditions', [])).toEqual(all([]));
  });

  it('refuses what it cannot read', () => {
    for (const logic of ['1 AND', '1 AND 4', '(1 OR 2', '1 2', 'custom', '1 XOR 2']) expect(text(logic)).toBeNull();
  });
});

describe('the answer to a condition', () => {
  it('is yes or no where the parts say it, and names what is open where they do not', () => {
    const both = all([is('Stage', 'Lodged'), is('Kind', 'Goodwill')]);
    expect(decide(both, record({ Stage: ['Lodged'], Kind: ['Goodwill'] }))).toEqual({ holds: true, open: [] });
    expect(decide(both, record({ Stage: ['Upheld'] }))).toEqual({ holds: false, open: [] });
    expect(decide(both, record({ Stage: ['Lodged'] }))).toEqual({ holds: null, open: ['Kind = Goodwill'] });
    expect(decide(not(both), record({ Stage: ['Lodged'] }))).toEqual({ holds: null, open: ['Kind = Goodwill'] });
    expect(holds(not(both), record({ Stage: ['Upheld'] }))).toBe(true);
  });

  it('is open where a field can hold one value that meets it and one that does not', () => {
    expect(holds(is('Stage', 'Lodged'), record({ Stage: ['Lodged', null] }))).toBeNull();
    expect(holds(is('Stage', 'Upheld'), record({ Stage: ['Lodged', null] }))).toBe(false);
  });

  it('compares numbers and days, and leaves two texts without an order open', () => {
    const asked = (operator: string, one: string, other: string): boolean | null =>
      holds(flowTest(field('X'), operator, literal(other), ''), record({ X: [one] }));
    expect(asked('GreaterThan', '10', '9.5')).toBe(true);
    expect(asked('LessThanOrEqualTo', '10', '10.0')).toBe(true);
    expect(asked('LessThan', '2025-01-31', '2025-02-01')).toBe(true);
    expect(asked('GreaterThan', 'Lodged', 'Kind')).toBeNull();
    expect(asked('StartsWith', 'Under_100', 'Under')).toBe(true);
    expect(asked('StartsWith', 'Under_100', 'under')).toBeNull();
    expect(asked('Contains', 'Under_100', 'From')).toBe(false);
  });

  it('asks whether there is a value in every form a flow has for it', () => {
    const asked = (operator: string, wanted: string, value: string | null): boolean | null =>
      holds(flowTest(field('X'), operator, literal(wanted), ''), record({ X: [value] }));
    expect(asked('IsNull', 'true', null)).toBe(true);
    expect(asked('IsNull', 'false', null)).toBe(false);
    expect(asked('IsBlank', 'false', 'any')).toBe(true);
    expect(asked('HasValue', 'true', 'any')).toBe(true);
    expect(asked('HasNoValue', 'true', 'any')).toBe(false);
  });

  it('tells a change from a value', () => {
    const changed = flowTest(field('Stage'), 'IsChanged', literal('true'), '');
    expect(holds(changed, record({}, { changed: () => true }))).toBe(true);
    expect(holds(changed, record({}, { changed: () => false }))).toBe(false);
    // What a flow answers for a record that is new is not known here, and of a formula it is documented.
    expect(holds(changed, record({}, { created: true }))).toBeNull();
    expect(holds(conditionOfFormula('ISCHANGED(Stage)', FIELDS_OF_RECORD), record({}, { created: true }))).toBe(false);
    const other = flowTest(field('Stage'), 'NotEqualTo', { is: 'field', of: 'before', path: 'stage' }, '');
    expect(holds(other, record({}, { changed: () => true }))).toBe(true);
    expect(holds(other, record({}, { changed: () => false }))).toBe(false);
  });

  it('asks of a record that came to meet a condition whether it did before', () => {
    const comes = came(all([is('Stage', 'Lodged'), is('Kind', 'Goodwill')]));
    const now = { Stage: ['Lodged'], Kind: ['Goodwill'] };
    // A state is asked for a field by the name the condition writes, and by the folded one.
    const onlyStage = (path: string): boolean => path.toLowerCase() === 'stage';
    expect(holds(comes, record(now, { created: true }))).toBe(true);
    expect(holds(comes, record(now, { changed: onlyStage }))).toBe(true);
    expect(holds(comes, record(now, { changed: () => false }))).toBe(false);
    expect(holds(comes, record(now, { changed: () => null }))).toBeNull();
    const before = (path: string): Known | null => ({ Stage: ['Lodged'], Kind: ['Goodwill'] })[path] ?? null;
    expect(holds(comes, record(now, { changed: () => true, before }))).toBe(false);
    expect(conditionText(comes)).toBe('NEWLY (Stage = Lodged AND Kind = Goodwill)');
  });
});

describe('a record that came to meet a condition', () => {
  const stageChanged = { changed: (path: string): boolean => path.toLowerCase() === 'stage' };
  const differs = flowTest(field('Stage'), 'NotEqualTo', literal('Upheld'), 'Stage <> Upheld') ?? open('');
  const either = any([is('Stage', 'Lodged'), is('Stage', 'Withdrawn')]);

  it('came to it where the value before is excluded, and may have met it before otherwise', () => {
    const lodged = record({ Stage: ['Lodged'] }, stageChanged);
    expect(holds(came(is('Stage', 'Lodged')), lodged)).toBe(true);
    // The stage was another one before, and that one can have met these as well.
    expect(decide(came(differs), lodged)).toEqual({ holds: null, open: ['NEWLY (Stage <> Upheld)'] });
    expect(holds(came(either), lodged)).toBeNull();
    const more = flowTest(field('Amount'), 'GreaterThan', literal('100'), 'Amount > 100') ?? open('');
    expect(holds(came(more), record({ Amount: ['500'] }, { changed: () => true }))).toBeNull();
  });

  it('came to it where the value before is known not to meet it', () => {
    const before = (): Known => ['Upheld'];
    expect(holds(came(differs), record({ Stage: ['Lodged'] }, { ...stageChanged, before }))).toBe(true);
    expect(holds(came(either), record({ Stage: ['Lodged'] }, { ...stageChanged, before }))).toBe(true);
    expect(holds(came(either), record({ Stage: ['Lodged'] }, { ...stageChanged, before: () => ['Withdrawn'] }))).toBe(
      false,
    );
  });
});

describe('the value before a change', () => {
  const asked = (formula: string, state: RecordState): boolean | null =>
    holds(conditionOfFormula(formula, FIELDS_OF_RECORD), state);
  const isNew = { created: true, before: (): Known => [null] };

  it('is the present one for PRIORVALUE of a new record, and none for $Record__Prior of a flow', () => {
    const turned = 'AND(ISPICKVAL(Stage__c, "Upheld"), NOT(ISPICKVAL(PRIORVALUE(Stage__c), "Upheld")))';
    expect(asked(turned, record({ Stage__c: ['Upheld'] }, isNew))).toBe(false);
    expect(asked(turned, record({ Stage__c: ['Upheld'] }, { before: () => ['Lodged'] }))).toBe(true);
    expect(asked('Amount__c <> PRIORVALUE(Amount__c)', record({}, isNew))).toBe(false);
    expect(asked('Amount__c = PRIORVALUE(Amount__c)', record({}, isNew))).toBe(true);
    const prior = flowTest({ is: 'field', of: 'before', path: 'Stage__c' }, 'EqualTo', literal('Upheld'), '');
    expect(holds(prior, record({ Stage__c: ['Upheld'] }, isNew))).toBe(false);
  });
});

describe('values that are not what they look like', () => {
  const asked = (formula: string, state: RecordState): boolean | null =>
    holds(conditionOfFormula(formula, FIELDS_OF_RECORD), state);

  it('leaves a test for the empty text open on a field without a value', () => {
    const blank = (operator: string): Condition => flowTest(field('Note'), operator, EMPTY_TEXT, '') ?? open('');
    expect(holds(blank('EqualTo'), record({ Note: [null] }))).toBeNull();
    expect(holds(blank('NotEqualTo'), record({ Note: [null] }))).toBeNull();
    expect(holds(blank('EqualTo'), record({ Note: ['Any'] }))).toBe(false);
    expect(holds(flowTest(field('Note'), 'IsNull', literal('true'), ''), record({ Note: [null] }))).toBe(true);
  });

  it('looks for a part of a text with the spaces in it, and leaves a comparison with a padded text open', () => {
    expect(asked('CONTAINS(Note, " or ")', record({ Note: ['Major'] }))).toBe(false);
    expect(asked('CONTAINS(Note, " or ")', record({ Note: ['One or two'] }))).toBe(true);
    expect(asked('BEGINS(Note, "A ")', record({ Note: ['AB'] }))).toBe(false);
    expect(asked('Note = "A "', record({ Note: ['A'] }))).toBeNull();
    expect(asked('Note = " "', record({ Note: [null] }))).toBeNull();
    expect(asked('Note = "A"', record({ Note: ['A'] }))).toBe(true);
  });

  it('leaves the number of a formula open against a percent field, which the formula sees as a fraction', () => {
    const tenth = record({ Share__c: ['10'] }, { isPercent: (path) => path === 'Share__c' });
    expect(asked('Share__c = 10', tenth)).toBeNull();
    expect(asked('Share__c > 5', tenth)).toBeNull();
    expect(asked('ISBLANK(Share__c)', tenth)).toBe(false);
    expect(asked('Share__c = 10', record({ Share__c: ['10'] }))).toBe(true);
    // A criterion that is no formula sees the percentage as it is written.
    expect(holds(criterion(field('Share__c'), 'equals', '10', null), tenth)).toBe(true);
    const limits = (formula: string): Record<string, Known> =>
      Object.fromEntries(limitsOf(conditionOfFormula(formula, FIELDS_OF_RECORD) ?? open('')));
    expect(limits('Share__c = 10')).toEqual({});
    expect(limits('ISPICKVAL(Stage__c, "1")')).toEqual({ 'record:stage__c': ['1'] });
  });

  it('compares two days or two moments of the ISO form, and no other form of a date', () => {
    const asked = (operator: string, one: string, other: string): boolean | null =>
      holds(flowTest(field('X'), operator, literal(other), ''), record({ X: [one] }));
    expect(asked('LessThan', '2027-01-31T10:00:00Z', '2027-01-31T12:00:00.000+01:00')).toBe(true);
    expect(asked('GreaterThanOrEqualTo', '2027-01-31T11:00:00Z', '2027-01-31T12:00:00+0100')).toBe(true);
    expect(asked('LessThan', '2027-01-31', '2027-02-01T00:00:00Z')).toBeNull();
    expect(asked('LessThan', '2027-01-31', '2/1/2027')).toBeNull();
    expect(momentOf('TODAY')).toBeNull();
    expect(momentOf('2027-02-30T25:00:00Z')).toBeNull();
  });
});

describe('what a condition says of the fields', () => {
  it('gives the values that are left where it holds', () => {
    const limits = (condition: Condition): Record<string, Known> => Object.fromEntries(limitsOf(condition));
    const [lodged, upheld, goodwill] = [is('Stage', 'Lodged'), is('Stage', 'Upheld'), is('Kind', 'Goodwill')];
    expect(limits(all([lodged, goodwill]))).toEqual({ 'record:stage': ['Lodged'], 'record:kind': ['Goodwill'] });
    const either = withLogic('or', [lodged, upheld]);
    expect(either !== null && limits(either)).toEqual({ 'record:stage': ['Lodged', 'Upheld'] });
    const mixed = withLogic('or', [lodged, goodwill]);
    expect(mixed !== null && limits(mixed)).toEqual({});
    expect(limits(not(lodged))).toEqual({});
    const differs = flowTest(field('Stage'), 'NotEqualTo', literal('Lodged'), '');
    expect(differs !== null && limits(not(differs))).toEqual({ 'record:stage': ['Lodged'] });
    expect(limits(came(lodged))).toEqual({ 'record:stage': ['Lodged'] });
    expect(limits(not(came(lodged)))).toEqual({});
  });

  it('names the fields it tests, and those of found rows apart', () => {
    const found: Value = { is: 'field', of: 'row', path: 'Step_Order__c', rows: 'get_step' };
    const rows = flowTest(found, 'IsNull', literal('false'), '');
    const condition = all([is('Stage', 'Lodged'), rows ?? open('')]);
    expect(testedPaths(condition)).toEqual(['stage']);
    expect(testedPaths(condition, 'get_step')).toEqual(['step_order__c']);
    expect(testedPaths(condition, 'other')).toEqual([]);
  });
});

describe('the criteria of workflow rules and approval processes', () => {
  const asked = (operation: string, value: string | null, now: string | null): boolean | null =>
    holds(criterion(field('Stage'), operation, value, null), record({ Stage: [now] }));

  it('reads a list of values as one of them, or none', () => {
    expect(asked('equals', 'Lodged,Upheld', 'Upheld')).toBe(true);
    expect(asked('equals', 'Lodged, Upheld', 'Withdrawn')).toBe(false);
    expect(asked('notEqual', 'Lodged,Upheld', 'Upheld')).toBe(false);
    expect(asked('notEqual', 'Lodged,Upheld', 'Withdrawn')).toBe(true);
    expect(asked('equals', '"Lodged, then upheld",Upheld', 'Lodged, then upheld')).toBe(true);
  });

  it('reads no value as an empty field', () => {
    expect(asked('equals', null, null)).toBe(true);
    expect(asked('notEqual', '', 'Lodged')).toBe(true);
    expect(asked('notEqual', '', null)).toBe(false);
  });

  it('reads the tests of texts and of several values', () => {
    expect(asked('notContain', 'Up', 'Upheld')).toBe(false);
    expect(asked('startsWith', 'Up', 'Upheld')).toBe(true);
    expect(asked('includes', 'Goodwill', 'Hardship;Goodwill')).toBe(true);
    expect(asked('excludes', 'Goodwill', 'Hardship')).toBe(true);
    expect(criterion(field('Stage'), 'within', '1', null)).toBeNull();
  });
});

describe('formulas', () => {
  const asked = (formula: string, state: RecordState): boolean | null =>
    holds(conditionOfFormula(formula, FIELDS_OF_RECORD), state);

  it('reads the functions that say something of a state', () => {
    const lodged = record({ Stage__c: ['Lodged'], Amount__c: ['120'], Note__c: [null], Is_Goodwill__c: ['true'] });
    expect(asked('ISPICKVAL(Stage__c, "Lodged")', lodged)).toBe(true);
    expect(asked('AND(ISPICKVAL(Stage__c, "Lodged"), NOT(ISBLANK(Note__c)))', lodged)).toBe(false);
    expect(asked('TEXT(Stage__c) = "Lodged" && Amount__c >= 100', lodged)).toBe(true);
    expect(asked('OR(Amount__c < 100, Is_Goodwill__c)', lodged)).toBe(true);
    expect(asked('IF(Is_Goodwill__c, ISPICKVAL(Stage__c, "Upheld"), TRUE)', lodged)).toBe(false);
    expect(asked('ISNEW()', record({}, { created: true }))).toBe(true);
    expect(asked('ISPICKVAL(PRIORVALUE(Stage__c), "Lodged")', record({}, { before: () => ['Lodged'] }))).toBe(true);
    expect(asked('ISCHANGED(Stage__c) = FALSE', record({}, { changed: () => false }))).toBe(true);
  });

  it('leaves everything else open, with its words', () => {
    const condition = conditionOfFormula('AND(ISPICKVAL(Stage__c, "Lodged"), Due__c < TODAY() - 3)', FIELDS_OF_RECORD);
    expect(condition !== null && decide(condition, record({ Stage__c: ['Lodged'] }))).toEqual({
      holds: null,
      open: ['Due__c < TODAY() - 3'],
    });
    expect(asked('$User.Department = "Billing"', record({}))).toBeNull();
    expect(conditionOfFormula('AND(1, ', FIELDS_OF_RECORD)).toBeNull();
  });

  it('follows the names of a flow, and gives each value a formula can have', () => {
    const names: FormulaNames = {
      mergeFields: true,
      values: (name) => [name.startsWith('$Record.') ? field(name.slice('$Record.'.length)) : notKnown(name)],
      condition: (name) => (name === 'Is_Lodged' ? is('Stage__c', 'Lodged') : null),
    };
    const condition = conditionOfFormula('AND({!Is_Lodged}, {!$Record.Amount__c} > 100)', names);
    expect(holds(condition, record({ Stage__c: ['Lodged'], Amount__c: ['120'] }))).toBe(true);
    expect(valuesOfFormula('IF({!$Record.Amount__c} < 100, "Under_100", "From_100")', names)).toEqual([
      literal('Under_100'),
      literal('From_100'),
    ]);
    expect(valuesOfFormula('CASE({!$Record.Kind__c}, "A", "One", "B", "Two", "")', names)).toEqual([
      literal('One'),
      literal('Two'),
      EMPTY,
    ]);
    expect(valuesOfFormula('BLANKVALUE({!$Record.Kind__c}, {!Typed})', names)).toEqual([
      field('Kind__c'),
      notKnown('Typed'),
    ]);
    expect(valuesOfFormula('{!$Record.Amount__c} * 2', names)).toEqual([notKnown('$Record.Amount__c * 2')]);
  });
});
