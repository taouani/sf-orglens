/**
 * What the tool knows of a project, as a page that a language model reads beside the source: every entry that the finder
 * from flows lists, with its starts and all it was seen to do. The order of the draft, its signs and its questions are
 * not in it, so that the model orders by itself.
 */
import { byCodeUnit } from '../../../../packages/engine/src/sources/tree.ts';
import { signsOf } from '../draft/order.ts';
import type { ListedProcess, ProcessReport } from '../report.ts';

/**
 * The same for a large org, whose long page no model can read as a whole: first how much each record has, and then each
 * entry with its starts and the states it sets, with one place for each, and the records it writes. The long page has the
 * rest under the same heading.
 */
export function shortFactsPage({ processes }: ProcessReport): string {
  const entries = processes.toSorted((one, other) => byCodeUnit(one.key, other.key));
  const byRecord = Map.groupBy(entries, ({ mainRecord }) => mainRecord);
  const distinct = (all: readonly string[]): string => [...new Set(all)].toSorted(byCodeUnit).join(', ');
  return [
    '# What the tool knows of the org, in short',
    '',
    '| Record | Entries | Of these, a person starts |',
    '| --- | --- | --- |',
    ...[...byRecord]
      .toSorted(([one, some], [other, more]) => more.length - some.length || byCodeUnit(one, other))
      .map(
        ([record, all]) =>
          `| ${record} | ${String(all.length)} | ${String(all.filter((one) => signsOf(one).byPerson).length)} |`,
      ),
    '',
    ...entries.flatMap(({ key, mainRecord, starts, steps, outcomes, evidence }) => {
      const at = ([first = -1]: readonly number[]): string => {
        const place = evidence[first];
        return place === undefined ? '' : ` ${place.path}:${String(place.line)}`;
      };
      const written = (setOff: boolean): string =>
        distinct(
          steps.flatMap(({ kind, object, setOff: off }) =>
            object === undefined || (off === true) !== setOff ? [] : [`${kind} ${object}`],
          ),
        );
      const states = outcomes.filter(({ setOff }) => setOff !== true);
      const line = (title: string, text: string): string[] => (text === '' ? [] : [`${title}: ${text}`]);
      return [
        `## ${key}`,
        `record: ${mainRecord}`,
        ...starts.map(({ kind, component, at: places }) => `start: ${kind} ${component}${at(places)}`),
        ...line('does', written(false)),
        ...line('may set off through a record', written(true)),
        ...states.map(
          ({ object, field, value, at: places }) => `state: ${object}.${field}=${value ?? '?'}${at(places)}`,
        ),
        '',
      ];
    }),
  ].join('\n');
}

export function factsPage({ processes, housekeeping, ...rest }: ProcessReport): string {
  const entry = ({
    key,
    mainRecord,
    starts,
    steps,
    outcomes,
    branches,
    evidence,
    unknowns,
  }: ListedProcess): string[] => {
    const at = (all: readonly number[]): string =>
      all
        .flatMap((index) => evidence[index] ?? [])
        .slice(0, 3)
        .map(({ path, line }) => `${path}:${String(line)}`)
        .join(', ');
    const later = (setOff: true | undefined): string => (setOff === true ? ' [only through a record, if at all]' : '');
    return [
      `## ${key}`,
      `record it seems to be about: ${mainRecord}`,
      ...starts.map(
        ({ kind, component, who, byName, at: places }) =>
          `start: ${kind} ${component}${byName === true ? ' (by a name that data holds)' : ''}, ` +
          `open to ${String(who.profiles ?? 0)} profiles and ${String(who.permissionSets ?? 0)} permission sets, ${at(places)}`,
      ),
      ...steps.map(({ kind, key: of, label, object, writes = [], approvers = [], setOff, at: places }) =>
        [
          `does: ${kind}`,
          object ?? '',
          of,
          label === undefined ? '' : `"${label}"`,
          writes.length === 0 ? '' : `sets ${writes.map(({ field, value }) => `${field}=${value ?? '?'}`).join(', ')}`,
          approvers.length === 0 ? '' : `by ${approvers.join(', ')}`,
          `(${at(places)})${later(setOff)}`,
        ]
          .filter((one) => one !== '')
          .join(' '),
      ),
      ...branches.map(({ when, at: places }) => `branch: ${when} (${at(places)})`),
      ...outcomes.map(
        ({ object, field, value, setOff, at: places }) =>
          `state it sets: ${object}.${field}=${value ?? '?'} (${at(places)})${later(setOff)}`,
      ),
      ...unknowns.map(({ kind, count }) => `not read: ${kind}, ${String(count)} times`),
      '',
    ];
  };
  const places = (title: string, all: ProcessReport['housekeeping'] | undefined): string[] =>
    all === undefined || all.length === 0
      ? []
      : [`## ${title}`, ...all.map(({ component, path, line }) => `${component} ${path}:${String(line)}`), ''];
  return [
    '# What the tool knows of the project',
    '',
    ...processes.toSorted((one, other) => byCodeUnit(one.key, other.key)).flatMap(entry),
    ...places('Looks like upkeep', housekeeping),
    ...places('Starts of which the record is not known', rest.withoutRecord),
    ...places('Flows that nothing starts', rest.notStarted),
    ...places('Starts that nobody can open', rest.unreachable),
  ].join('\n');
}
