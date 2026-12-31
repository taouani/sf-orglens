/**
 * Writes a draft as Markdown, for somebody who does not know the org: what people do, record by record, and below each
 * entry what starts it, where it ends, what it does and what the tool could not read.
 */
import { isOnlyDefined } from '../model/claims.ts';
import { labelKey, wholeComponent } from '../names.ts';
import type { ListedProcess, Outcome, ProcessReport, Start } from '../report.ts';
import { CHOICES } from './answers.ts';
import { asWritten, objectLabel, spelledOut, type Draft, type DraftEntry, type RecordGroup } from './draft.ts';

type Step = ListedProcess['steps'][number];

/** The most of anything that one line names. A longer line is no help to somebody who reads the entry first. */
const MOST = 6;
/** The most lines of a list of places. The report of the run has all of them. */
const MOST_PLACES = 25;

const plural = (count: number, one: string, more = `${one}s`): string => `${String(count)} ${count === 1 ? one : more}`;
/** A text of the org within Markdown: no sign in it means anything there, and it starts no list. */
const plain = (text: string): string =>
  text
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/[\\`*_[\]<>|#~&]/g, '\\$&')
    .replace(/^ ?(\d*)([-+.)])(?= |$)/, '$1\\$2');
/** A name or a path as code, which ends at the next sign of it. */
const code = (text: string): string => `\`${text.replaceAll(/\s+/g, ' ').replaceAll('`', "'")}\``;
const some = (all: readonly string[]): string => {
  const each = [...new Set(all)];
  const more = each.length - MOST;
  return each.slice(0, MOST).join(', ') + (more > 0 ? ` and ${String(more)} more` : '');
};

const STARTS: Readonly<Record<Start['kind'], string>> = {
  'screen-flow': 'a person runs the screen flow',
  component: 'a person uses the component',
  page: 'a person opens the page',
  api: 'another system or a tool calls',
  'record-change': 'a record is saved, which runs',
  button: 'a person submits a record for approval with',
  schedule: 'the clock runs',
};

const NOT_READ: Readonly<Record<ListedProcess['unknowns'][number]['kind'], string>> = {
  'apex-condition-not-read': 'conditions in Apex',
  'apex-value-no-literal': 'values that Apex works out',
  'page-script-not-read': 'scripts of pages',
  'managed-package': 'calls into a managed package',
  'element-not-read': 'other parts of the files',
};

/** What steps of a kind do to records of an object, or with what they send, call or show. */
const DOES: Readonly<Record<Step['kind'], string>> = {
  screen: 'shows',
  create: 'creates',
  update: 'updates',
  delete: 'deletes',
  submit: 'submits for approval',
  approve: 'asks for an answer in',
  send: 'sends',
  call: 'calls',
};

/** The kinds of steps in the order a reader needs them: what happens to records first. */
const KINDS: readonly Step['kind'][] = ['create', 'update', 'delete', 'submit', 'approve', 'send', 'screen', 'call'];

/** What a page says of itself and its two parts, by who sorted the entries. */
const BY_RULES = {
  about:
    'A tool made this draft from the metadata and the code of the org. It shows what the org is built to do, and not ' +
    'whether people do it. A person has to confirm it.',
  first: 'a person starts the work, and it changes the state or the kind of its record.',
  others: 'one of the two is missing, so look twice.',
  firstPart: 'A person starts it, and it changes the state or the kind of its record.',
  otherPart: 'No person starts it, or the tool sees no change of a state or a kind.',
};
const BY_A_MODEL: typeof BY_RULES = {
  about:
    'A language model wrote this draft from the metadata and the code of the org. The tool found each name and value at ' +
    'the line that the model gives, which does not show that the model reads them rightly. The draft shows what the org is ' +
    'built to do, and not whether people do it. A person has to confirm it.',
  first: 'the model is sure that this is work people do.',
  others: 'the model is not sure, so look twice.',
  firstPart: 'The model is sure that this is work people do.',
  otherPart: 'The model is not sure that this is work people do.',
};

export function draftPage(draft: Draft, report: ProcessReport): string {
  const { labels } = report;
  const isModels = report.finder === 'model';
  const says = isModels ? BY_A_MODEL : BY_RULES;
  const nameOf = (component: string): string => {
    const key = wholeComponent(component);
    return labels?.[component] ?? labels?.[key] ?? key.slice(key.indexOf(':') + 1);
  };
  const object = (name: string): string => plain(objectLabel(labels, name));
  const count = (groups: readonly RecordGroup[]): number => groups.reduce((sum, one) => sum + one.entries.length, 0);

  const fieldName = (of: string, field: string): string =>
    plain(labels?.[labelKey('CustomField', `${of}.${field}`)] ?? spelledOut(field));
  const outcome = ({ evidence }: ListedProcess, one: Outcome): string => {
    const { object: of, field, value } = one;
    const said =
      value === null ? 'a value that the code works out' : (labels?.[valueKey(`${of}.${field}`, value)] ?? value);
    // The rules show a result only where they saw it set. A model may also give one that it takes for the end.
    const isGuess = isModels && isOnlyDefined(one, evidence);
    return `${fieldName(of, field)} = ${plain(said)}${isGuess ? ' (seen only as a value of the field)' : ''}`;
  };
  /** What tells one kind of case from another. A yes or no says nothing without its field. */
  const selected = (main: string, name: string, value: string): string => {
    if (/^RecordType/i.test(name))
      return plain(labels?.[labelKey('RecordType', `${main}.${value}`)] ?? spelledOut(value));
    const field = name.includes('.') ? name : `${main}.${name}`;
    const label = labels?.[labelKey('CustomField', field)] ?? spelledOut(field.slice(field.lastIndexOf('.') + 1));
    if (/^(true|false)$/i.test(value)) return `${plain(label)}: ${/^true$/i.test(value) ? 'yes' : 'no'}`;
    return plain(labels?.[valueKey(field, value)] ?? value);
  };
  const startLine = (start: Start, process: ListedProcess): string => {
    const { kind, component, who } = start;
    const may = [
      ...(who.profiles ? [plural(who.profiles, 'profile')] : []),
      ...(who.permissionSets ? [plural(who.permissionSets, 'permission set')] : []),
    ];
    const how =
      start.byName === true
        ? 'code that a person or the clock starts picks, by a name that stands in data, the class'
        : kind === 'button' && !component.startsWith('ApprovalProcess:')
          ? 'a person presses the button'
          : STARTS[kind];
    return `${how} ${code(asWritten(nameOf(component), start, process))}${may.length === 0 ? '' : ` (${may.join(' and ')} may)`}`;
  };
  /**
   * What steps do, one text for each kind with all its records: "creates Dispute, Task; updates Case". A screen and a
   * call are named where somebody wrote a label of several words, since the name of an element says little.
   */
  const doing = (steps: readonly Step[]): string => {
    const byKind = Map.groupBy(steps, ({ kind }) => kind);
    return KINDS.flatMap((kind) => {
      const own = byKind.get(kind) ?? [];
      if (own.length === 0) return [];
      if (kind === 'screen' || kind === 'call') {
        const names = own.map((step) => step.label ?? nameOf(step.key)).filter((name) => /\p{L}\s+\p{L}/u.test(name));
        if (names.length > 0) return [`${DOES[kind]} ${some(names.map(plain))}`];
        return kind === 'call' ? [] : [`${DOES[kind]} ${plural(new Set(own.map(({ key }) => key)).size, 'screen')}`];
      }
      // Code that saves what it is handed does not say of which object the records are.
      const isSave = kind === 'create' || kind === 'update' || kind === 'delete';
      const known = own.flatMap((step) =>
        step.object !== undefined ? object(step.object) : isSave ? [] : plain(step.label ?? nameOf(step.key)),
      );
      return [`${DOES[kind]} ${some(known.length === 0 ? ['records of an object that is not known'] : known)}`];
    }).join('; ');
  };

  /** The files of the starts, each with its line. */
  const filesOf = ({ starts, evidence }: ListedProcess): string =>
    some(starts.flatMap(({ at }) => at.flatMap((index) => evidence[index] ?? [])).map(fileOf));
  const entry = (one: DraftEntry, level: string): string[] => {
    const { process, title, isNamed, parts } = one;
    const own = process.steps.filter(({ setOff }) => setOff !== true);
    const results = process.outcomes.filter(({ setOff }) => setOff !== true);
    const sets = (process.sets ?? []).map((field) => fieldName(process.mainRecord, field));
    const kinds = [
      ...new Set(
        process.variants.map(({ selects }) => {
          const by = Object.entries(selects).filter(([, value]) => value !== '');
          return by.length === 0
            ? 'any other'
            : by.map(([field, value]) => selected(process.mainRecord, field, value)).join(' and ');
        }),
      ),
    ];
    const lines: [string, string][] = [
      ['Starts', some(process.starts.map((start) => startLine(start, process)))],
      ['Ends in', some(results.map((result) => outcome(process, result)))],
      // Without a result, the fields it sets say at least what the work decides on.
      ['Sets', results.length > 0 ? '' : some(sets)],
      ['Does', doing(own)],
      // One way alone tells nothing apart.
      ['Goes different ways for', kinds.length < 2 ? '' : some(kinds)],
      ['Files', filesOf(process)],
    ];
    return [
      `${level} ${plain(title)}${isNamed ? '' : ' (technical name)'}`,
      '',
      ...lines.filter(([, text]) => text !== '').map(([name, text]) => `- **${name}:** ${text}`),
      ...(parts.length === 0
        ? []
        : [
            '- **Parts, by an answer:**',
            ...parts.map(({ title: name, process: part }) => {
              const ends = some(
                part.outcomes.filter(({ setOff }) => setOff !== true).map((result) => outcome(part, result)),
              );
              const says = [
                some(part.starts.map((start) => startLine(start, part))),
                ...(ends === '' ? [] : [`ends in ${ends}`]),
                filesOf(part),
              ];
              return `  - ${plain(name)}: ${says.join('; ')}`;
            }),
          ]),
      '',
    ];
  };
  /**
   * What is said once for all entries of a record: what saving it may set off, and what was not read. It is much the same
   * for each of them, and most of a page if it is said each time.
   */
  const ofAll = (entries: readonly DraftEntry[]): string[] => {
    const all = entries.flatMap(({ process, parts }) => [process, ...parts.map((one) => one.process)]);
    const others = doing(all.flatMap(({ steps }) => steps.filter(({ setOff }) => setOff === true)));
    const ends = some(
      all.flatMap((one) => one.outcomes.filter(({ setOff }) => setOff === true).map((result) => outcome(one, result))),
    );
    const notRead = some(all.flatMap(({ unknowns }) => unknowns.map(({ kind }) => NOT_READ[kind])));
    const lines = [
      ...(others === '' && ends === ''
        ? []
        : [
            `Saving these records may set off more, and the tool does not see when: ${[others, ...(ends === '' ? [] : [`ends in ${ends}`])].filter((text) => text !== '').join('; ')}.`,
          ]),
      ...(notRead === '' ? [] : [`Not read here: ${notRead}.`]),
    ];
    return lines.length === 0 ? [] : [lines.join(' '), ''];
  };
  const groups = (all: readonly RecordGroup[]): string[] =>
    all.flatMap(({ label, entries }) => [
      `### ${plain(label)}`,
      '',
      ...ofAll(entries),
      ...entries.flatMap((one) => entry(one, '####')),
    ]);

  const open = draft.questions.filter(({ answer }) => answer === null);
  const glance = draft.first.map(({ label, entries }) => {
    const [first, ...more] = entries;
    return `| ${plain(label)} | ${plain(first?.title ?? '')} | ${some(more.map(({ title }) => plain(title)))} |`;
  });
  const places = (all: ProcessReport['housekeeping']): string[] => [
    ...all.slice(0, MOST_PLACES).map((place) => `- ${code(nameOf(place.component))} in ${fileOf(place)}`),
    ...(all.length > MOST_PLACES
      ? [`- and ${String(all.length - MOST_PLACES)} more, which \`process-report.json\` lists`]
      : []),
  ];
  const section = (title: string, about: string, lines: readonly string[]): string[] =>
    lines.length === 0 ? [] : [`## ${title}`, '', about, '', ...lines, ''];

  return [
    '# What people do in this org: a first draft',
    '',
    says.about,
    '',
    `- **${plural(count(draft.first), 'entry', 'entries')} in the first part:** ${says.first}`,
    `- **${plural(count(draft.others), 'entry', 'entries')} in the second part:** ${says.others}`,
    `- **${plural(open.length, 'question')}** at the end, the most useful first.`,
    '',
    ...section('At a glance', 'The first part, one line for each kind of record.', [
      ...(glance.length === 0 ? [] : ['| Record | Work | More work on it |', '| --- | --- | --- |', ...glance]),
    ]),
    ...section('First part', says.firstPart, groups(draft.first)),
    ...section('Second part', says.otherPart, groups(draft.others)),
    ...section(
      'Left out by an answer',
      'Somebody who knows the org said that this is no work.',
      draft.leftOut.map(({ title, process }) => `- ${plain(title)} (${object(process.mainRecord)})`),
    ),
    ...section(
      'Starts that nothing leads to',
      'These flows could run, and nothing in the snapshot starts them. Ask whether anybody still uses them.',
      places(report.notStarted ?? []),
    ),
    ...section(
      'Starts that nobody can open',
      'Their own files keep them from being put on a page, and nothing in the snapshot names them.',
      places(report.unreachable ?? []),
    ),
    ...section(
      'Starts whose record is not known',
      'They do something, and the tool does not see to which record.',
      places(report.withoutRecord ?? []),
    ),
    ...section(
      'Upkeep',
      'Automation that nobody starts and that leaves no work to anybody, as far as the tool sees.',
      places(report.housekeeping),
    ),
    ...section(
      'Questions',
      'Answer them in the file `answers.yaml`, and the next draft uses the answers.',
      open.map(
        ({ asks, question }, index) =>
          `${String(index + 1)}. ${plain(question)}${CHOICES[asks].length === 0 ? '' : ` (${CHOICES[asks].join(' / ')})`}`,
      ),
    ),
  ]
    .join('\n')
    .replaceAll(/\n{3,}/g, '\n\n')
    .trimEnd()
    .concat('\n');
}

/** What nothing that was read gives a place has an empty path. */
const fileOf = ({ path, line }: ListedProcess['evidence'][number]): string =>
  path === '' ? 'a file that is not known' : code(`${path}:${String(line)}`);

const valueKey = (field: string, value: string): string => {
  try {
    return labelKey('CustomField', field, value);
  } catch {
    // The engine makes no key of a value with a line end, and such a value has no label.
    return '';
  }
};
