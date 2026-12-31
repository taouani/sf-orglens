/**
 * What the tool knows of a project, as a page that a language model reads beside the source: every entry that the finder
 * from flows lists, with its starts and all it was seen to do. The order of the draft, its signs and its questions are
 * not in it, so that the model orders by itself.
 */
import { byCodeUnit } from '../../../../packages/engine/src/sources/tree.ts';
import type { ListedProcess, ProcessReport } from '../report.ts';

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
