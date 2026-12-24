/**
 * The text of `orglens show` (decision record 0243).
 *
 * The engine gives what is inside a component in one form for every type: attributes, sections and elements. This
 * module lays them out. A section it has columns for is a table of those columns, and one it does not know is a table of
 * the names with their attributes, so that nothing the engine shows is left out of the text.
 */
import {
  GRANTED_TYPES,
  type JsonValue,
  type ShownComponent,
  type ShownElement,
  type ShownItem,
  type ShownSection,
  type ShowReport,
} from '@sf-orglens/engine';
import { longest, table } from './output.ts';

/** What one thing and several things of a section are called. */
const CALLED: Readonly<Record<string, readonly [one: string, many: string]>> = {
  variables: ['variable', 'variables'],
  properties: ['property', 'properties'],
  constructors: ['constructor', 'constructors'],
  methods: ['method', 'methods'],
  initializers: ['initializer', 'initializers'],
  types: ['inner type', 'inner types'],
  fields: ['field', 'fields'],
  records: ['record', 'records'],
  recordTypes: ['record type', 'record types'],
  validationRules: ['validation rule', 'validation rules'],
  fieldSets: ['field set', 'field sets'],
  actionOverrides: ['action override', 'action overrides'],
  businessProcesses: ['business process', 'business processes'],
  compactLayouts: ['compact layout', 'compact layouts'],
  indexes: ['index', 'indexes'],
  listViews: ['list view', 'list views'],
  sharingReasons: ['sharing reason', 'sharing reasons'],
  webLinks: ['button or link', 'buttons and links'],
  values: ['value', 'values'],
  picklistValues: ['picklist', 'picklists'],
  displayedFields: ['displayed field', 'displayed fields'],
  availableFields: ['available field', 'available fields'],
};

const called = (section: string, number: number): string =>
  CALLED[section]?.[number === 1 ? 0 : 1] ?? (number === 1 ? `entry of ${section}` : `entries of ${section}`);

const isObject = (value: JsonValue | undefined): value is Readonly<Record<string, JsonValue>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A value as text. Empty for a value that says nothing: `null`, an empty list, an empty text. */
function shownValue(value: JsonValue | undefined): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (Array.isArray(value)) return (value as readonly JsonValue[]).map(shownValue).join(', ');
  if (isObject(value)) {
    return Object.entries(value)
      .map(([name, one]) => [name, shownValue(one)] as const)
      .filter(([, one]) => one !== '')
      .map(([name, one]) => `${name} ${one}`)
      .join(', ');
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** Parameters as a declaration writes them: `Id accountId, Integer limit`. */
const parametersOf = (list: JsonValue | undefined): string =>
  Array.isArray(list)
    ? (list as readonly JsonValue[])
        .map((one) => (isObject(one) ? `${shownValue(one['type'])} ${shownValue(one['name'])}` : shownValue(one)))
        .join(', ')
    : '';

/** What an inner class holds, as counts: `2 variables, 1 method`. */
const holds = (item: ShownItem): string => {
  const counts = item.attributes['holds'];
  if (!isObject(counts)) return '';
  return Object.entries(counts)
    .flatMap(([section, count]) =>
      typeof count === 'number' && count > 0 ? [`${String(count)} ${called(section, count)}`] : [],
    )
    .join(', ');
};

interface Column {
  readonly header: string;
  readonly cell: (item: ShownItem) => string;
  /** Whether the cell says nothing of an entry, beside one that is empty. A column that says nothing of any is left out. */
  readonly quiet?: (item: ShownItem) => boolean;
}

/** A column of one attribute. */
const of = (header: string, attribute: string): Column => ({
  header,
  cell: (item) => shownValue(item.attributes[attribute]),
});
const LINE: Column = { header: 'LINE', cell: (item) => (item.line === null ? '' : String(item.line)) };
const NAME: Column = { header: 'NAME', cell: (item) => item.name };
const DECLARED: readonly Column[] = [LINE, of('ACCESS', 'access'), of('MODIFIERS', 'modifiers')];
const ANNOTATIONS = of('ANNOTATIONS', 'annotations');
const CALLED_WITH: Column = {
  header: 'NAME',
  cell: (item) => `${item.name}(${parametersOf(item.attributes['parameters'])})`,
};

/** The most objects a field points at that the list of the fields names. */
const MOST_TARGETS = 3;

/** A type of a field as a person writes it: `Text(40)`, `Currency(18, 2)`, `Lookup(Account)`. */
function fieldType({ attributes }: ShownItem): string {
  const type = shownValue(attributes['type']);
  const targets = attributes['referenceTo'];
  const some = Array.isArray(targets) && targets.length > MOST_TARGETS ? targets.slice(0, MOST_TARGETS) : null;
  const sizes = [
    attributes['length'],
    ...(attributes['precision'] === null ? [] : [attributes['precision'], attributes['scale']]),
  ];
  const behind =
    some !== null && Array.isArray(targets)
      ? `${shownValue(some)} and ${String(targets.length - some.length)} more`
      : shownValue(targets) || shownValue(sizes.filter((size) => size !== null) as JsonValue);
  return behind === '' ? type : `${type || '?'}(${behind})`;
}

/** What is special about a field, in a few words. Its own answer has the rest. */
function fieldDetails({ attributes }: ShownItem): string {
  const { required, unique, externalId, restricted, formula, defaultValue, values } = attributes;
  const text = (name: string): string => shownValue(attributes[name]);
  const count = Array.isArray(values) ? values.length : 0;
  const words = [
    [required, 'required'],
    [unique, 'unique'],
    [externalId, 'external id'],
    [typeof formula === 'string', 'formula'],
    [
      text('summaryOperation') !== '',
      `${text('summaryOperation')} of ${text('summarizedField') || text('summaryForeignKey')}`,
    ],
    [count > 0, `${String(count)} ${called('values', count)}`],
    [text('valueSetName') !== '', `values of ${text('valueSetName')}`],
    [restricted, 'restricted'],
    [text('controllingField') !== '', `depends on ${text('controllingField')}`],
    [typeof defaultValue === 'string' && defaultValue !== 'false', `default ${text('defaultValue')}`],
  ] as const;
  return words.flatMap(([said, word]) => (said === true ? [word] : [])).join(', ');
}

/** Who says what is known of a field, where that is not its file alone. */
const SAYS: Readonly<Record<string, string>> = {
  file: 'file',
  'unread-file': 'file (not read)',
  org: 'org',
  'standard-model': 'standard list',
};
const fieldFrom = ({ attributes }: ShownItem): string => {
  const from = attributes['from'];
  const says = Array.isArray(from) ? (from as readonly JsonValue[]).map(shownValue) : [];
  return says.map((one) => SAYS[one] ?? one).join(', ');
};

/** What an entry says beside the attributes of the other columns. */
const also = (...known: readonly string[]): Column => ({
  header: 'ALSO',
  cell: ({ attributes }) =>
    shownValue(Object.fromEntries(Object.entries(attributes).filter(([name]) => !known.includes(name)))),
});
const LABEL: Column = {
  ...of('LABEL', 'label'),
  // A label that is the name says nothing new.
  quiet: ({ name, attributes }) => attributes['label'] === name,
};
const IN_FIELD_SET: readonly Column[] = [
  LINE,
  NAME,
  of('REQUIRED', 'isRequired'),
  of('MANAGED', 'isFieldManaged'),
  also('isRequired', 'isFieldManaged'),
];

/** The columns of each section. The longest one is last, since the last column is not padded. */
const COLUMNS: Readonly<Record<string, readonly Column[]>> = {
  variables: [...DECLARED, ANNOTATIONS, of('TYPE', 'type'), NAME],
  properties: [...DECLARED, ANNOTATIONS, of('TYPE', 'type'), NAME, of('ACCESSORS', 'accessors')],
  constructors: [...DECLARED, ANNOTATIONS, CALLED_WITH],
  methods: [...DECLARED, ANNOTATIONS, of('RETURNS', 'returns'), CALLED_WITH],
  initializers: [LINE, NAME, of('BLOCKS', 'blocks')],
  types: [
    ...DECLARED,
    ANNOTATIONS,
    of('KIND', 'kind'),
    of('SHARING', 'sharing'),
    NAME,
    of('EXTENDS', 'extends'),
    of('IMPLEMENTS', 'implements'),
    of('VALUES', 'values'),
    { header: 'HOLDS', cell: holds },
  ],
  fields: [
    LINE,
    NAME,
    LABEL,
    { header: 'TYPE', cell: fieldType },
    { header: 'FROM', cell: fieldFrom, quiet: (item) => fieldFrom(item) === 'file' },
    { header: 'DETAILS', cell: fieldDetails },
  ],
  records: [LINE, NAME, LABEL],
  recordTypes: [LINE, NAME, of('ACTIVE', 'active'), LABEL, of('DESCRIPTION', 'description')],
  validationRules: [LINE, NAME, of('ACTIVE', 'active'), of('MESSAGE', 'errorMessage')],
  fieldSets: [LINE, NAME, LABEL, of('DISPLAYED FIELDS', 'displayedFields')],
  actionOverrides: [
    LINE,
    NAME,
    of('TYPE', 'type'),
    of('CONTENT', 'content'),
    of('FORM FACTOR', 'formFactor'),
    also('type', 'content', 'formFactor'),
  ],
  // The values of a picklist, and those of a record of a custom metadata type.
  values: [
    LINE,
    NAME,
    LABEL,
    of('DEFAULT', 'default'),
    of('ACTIVE', 'isActive'),
    of('CONTROLLED BY', 'controlledBy'),
    of('TYPE', 'type'),
    {
      header: 'VALUE',
      cell: ({ attributes }) => (attributes['value'] === null ? '(no value)' : shownValue(attributes['value'])),
    },
    also('label', 'default', 'isActive', 'controlledBy', 'type', 'value'),
  ],
  picklistValues: [LINE, NAME, of('DEFAULT', 'default'), of('VALUES', 'values')],
  displayedFields: IN_FIELD_SET,
  availableFields: IN_FIELD_SET,
};
const ANY: readonly Column[] = [LINE, NAME, { header: 'WITH', cell: (item) => shownValue(item.attributes) }];

/** Whether nothing but the name of a part of an object is known: no file defines it, or its file cannot be read. */
function nameOnly({ key, attributes }: ShownItem): boolean {
  const from = attributes['from'];
  if (Array.isArray(from)) return from.length === 0;
  return key !== null && Object.keys(attributes).length === 0;
}

/** What a section says before its table, beside how many entries it has, and the entries the table leaves out. */
function introductionOf({ name, items }: ShownSection): { readonly said: string; readonly left: readonly ShownItem[] } {
  if (name === 'actionOverrides') {
    // Salesforce writes an entry for each action of an object, also where the action has the page of Salesforce.
    const left = items.filter((item) => item.attributes['type'] === 'Default');
    return { said: left.length === 0 ? '' : `, ${String(left.length)} of type Default, which override nothing`, left };
  }
  const count = (found: (item: ShownItem) => boolean): number => items.filter(found).length;
  const said = [
    [count((item) => fieldFrom(item) === 'org'), 'without a file, as the org described them'],
    [
      count((item) => fieldFrom(item) === SAYS['standard-model']),
      'without a file, from the list of standard fields that OrgLens ships',
    ],
    [count(nameOnly), 'known by name only'],
  ] as const;
  return {
    said: said.flatMap(([number, words]) => (number === 0 ? [] : [`, ${String(number)} ${words}`])).join(''),
    left: [],
  };
}

/** A section as a table, without the columns that say nothing of any of its entries. */
function sectionLines(section: ShownSection): string[] {
  const { name } = section;
  const { said, left } = introductionOf(section);
  const items = left.length === 0 ? section.items : section.items.filter((item) => !left.includes(item));
  const columns = (COLUMNS[name] ?? ANY).filter((column) =>
    items.some((item) => column.cell(item) !== '' && column.quiet?.(item) !== true),
  );
  const total = section.items.length;
  if (items.length === 0) return [`${String(total)} ${called(name, total)}${said}.`];
  return [
    `${String(total)} ${called(name, total)}${said}:`,
    ...table(
      columns.map((column) => column.header),
      items.map((item) => columns.map((column) => oneLine(column.cell(item)) || '-')),
    ),
  ];
}

/** A text on one line, for the cell of a table. */
const oneLine = (text: string): string => text.replace(/\s*[\r\n]\s*/g, ' ').trim();

/** A name with its value. A value of several lines goes on below its first one. */
function valueLines(indent: string, name: string, width: number, value: string): string[] {
  const [first = '', ...rest] = value.replace(/\s+$/, '').split(/\r\n?|\n/);
  const before = `${indent}${name.padEnd(width)}  `;
  return [`${before}${first}`.trimEnd(), ...rest.map((line) => `${' '.repeat(before.length)}${line}`.trimEnd())];
}

function attributeLines(component: ShownComponent): string[] {
  const shown = Object.entries(component.attributes)
    .map(([name, value]) => [name, name === 'parameters' ? parametersOf(value) : shownValue(value)] as const)
    // That a field is read from its file goes without saying.
    .filter(([name, value]) => value !== '' && !(name === 'from' && value === 'file'));
  const width = longest(shown.map(([name]) => name));
  return shown.flatMap(([name, value]) => valueLines('', name, width, value));
}

/** Elements as an indented list, each with its text. */
function elementLines(elements: readonly ShownElement[], indent = ''): string[] {
  const leaves = elements.filter((element) => element.elements.length === 0);
  const width = longest(leaves.map((element) => element.name));
  return elements.flatMap((element) => {
    if (element.elements.length > 0)
      return [`${indent}${element.name}`, ...elementLines(element.elements, `${indent}  `)];
    const { value } = element;
    return valueLines(
      indent,
      element.name,
      width,
      value === null ? '(no value)' : value.trim() === '' ? '(empty)' : value,
    );
  });
}

/** The lines of one component: where it stands, its attributes, its sections and the rest of its file. */
function componentLines(component: ShownComponent, only: string | null): string[] {
  const { file, line, files, notShown, sections, elements } = component;
  const lines: string[] = [];
  if (file !== null) lines.push(`File: ${file}${line === null ? '' : `:${String(line)}`}`);
  const others = files.filter((one) => one !== file);
  if (only === null && others.length > 0)
    lines.push(`${others.length === 1 ? 'Other file' : 'Other files'}: ${others.join(', ')}`);
  if (notShown !== null) lines.push(`Not everything of it is shown. ${notShown.message}`);
  if (component.otherDefinitions.length > 0) {
    lines.push(
      `${component.key.startsWith('CustomObject:') ? 'It or a part of it' : 'It'} is defined in more than one place. OrgLens reads one definition of each, so this is not shown: ${component.otherDefinitions.join(', ')}`,
    );
  }

  // A file can say more than the arguments of one call can hold, so the blocks are put together as arrays.
  const attributes = attributeLines(component);
  const held = sections.filter((section) => section.items.length > 0);
  const blocks: (readonly string[])[] = [attributes, ...held.map(sectionLines)];
  if (elements.length > 0) {
    const also = attributes.length > 0 || sections.length > 0 ? ' also' : '';
    blocks.push([`Its file of metadata${also} says:`, ...elementLines(elements)]);
  }
  if (notShown === null) blocks.push(emptyLines(component, only));
  return [...lines, ...blocks.filter((block) => block.length > 0).flatMap((block) => ['', ...block])];
}

/** What to say of a component, or of the section that was asked for, that holds nothing. */
function emptyLines({ key, attributes, sections, elements }: ShownComponent, only: string | null): string[] {
  if (elements.length > 0 || sections.some((section) => section.items.length > 0)) return [];
  const ofTrigger = key.startsWith('ApexTrigger:') && sections.length > 0;
  const beside = ofTrigger ? ' The variables that the body of a trigger declares are not listed.' : '';
  if (only !== null) {
    return only === 'attributes' && Object.keys(attributes).length > 0
      ? []
      : [`It has no ${CALLED[only]?.[1] ?? only}.${beside}`];
  }
  // A list of values says that the type can have some, and not that this one should.
  const missed = sections.filter((one) => one.name !== 'values');
  if (missed.length > 0)
    return [`It has none of these: ${missed.map((one) => called(one.name, 2)).join(', ')}.${beside}`];
  return Object.keys(attributes).length > 0 ? [] : ['Its file of metadata says nothing.'];
}

/** An argument of a command line, in quotes where a shell would read it as something else. */
const argument = (text: string): string => (/^[\w.:/-]+$/.test(text) ? text : `"${text}"`);

/** The text of an answer. `after` are lines that go below the first one. */
export function showLines(report: ShowReport, after: readonly string[] = []): string[] {
  const { snapshot, component, sameName, shown } = report;
  const at = `in snapshot #${String(snapshot.id)} of "${snapshot.source}"`;
  const named = (one: { readonly key: string; readonly name: string | null }): string =>
    `${one.key}${one.name === null ? '' : ` (${one.name})`}`;
  const [first] = shown;
  const lines =
    shown.length === 1 && first !== undefined
      ? [`${named(first)}, ${at}.`, ...after]
      : [`${String(shown.length)} components have the name, ${at}. Each is shown.`, ...after];
  if (component.package !== null) {
    lines.push(`It is of the managed package ${component.package}, which is installed in the org.`);
  }
  if (sameName.length > 0) {
    lines.push(
      `The name also fits ${sameName.join(', ')}. To show ${sameName.length === 1 ? 'it' : 'one of them'}, name it by its key.`,
    );
  }
  // Overloads have one name, which the other commands take for all of them, as this one did.
  const overloaded = shown.length > 1 ? component.name?.replace(/\(.*$/s, '') : undefined;
  const asked = argument(
    overloaded ??
      (component.name === null || component.key.includes('#') ? component.key : `${component.type}:${component.name}`),
  );
  const where = `--source ${argument(snapshot.source)} --snapshot ${String(snapshot.id)}`;
  const next = report.inSnapshot
    ? [`What refers to ${shown.length > 1 ? 'them' : 'it'} is shown by: orglens impact ${asked} ${where}`]
    : ['Nothing in the snapshot refers to it, as far as it was analysed.'];
  if (
    report.inSnapshot &&
    (GRANTED_TYPES as readonly string[]).includes(component.type) &&
    !component.key.includes('#')
  ) {
    next.push(`Who is given access to it is shown by: orglens access ${asked} ${where}`);
  }
  return [
    ...lines,
    ...shown.flatMap((one) => [
      ...(shown.length > 1 ? ['', `${named(one)}:`] : []),
      ...componentLines(one, report.only),
    ]),
    '',
    ...next,
  ];
}
