/**
 * The text of `orglens list` (decision record 0243).
 */
import type { ListReport } from '@sf-orglens/engine';
import { table } from './output.ts';
import { argument } from './show-lines.ts';

/** A number with what it counts. */
const count = (number: number, one: string, many: string): string => `${String(number)} ${number === 1 ? one : many}`;

/** Why the snapshot may hold less of the type than the source has, in a sentence. Nothing where it holds all of it. */
function missing({ coverage, complete }: ListReport): string[] {
  if (coverage === null || complete) return [];
  if (coverage.listing === 'excluded') {
    return [
      'The configuration of the source leaves the type out of its snapshots, so the source was not asked for it.',
    ];
  }
  if (coverage.listing === 'failed') {
    return [
      'The source refused to say which components of the type it has, so it may have more than the snapshot holds.',
    ];
  }
  if (coverage.listing === 'unlistable') {
    return ['Salesforce never says which components of the type an org has, and they are not read yet.'];
  }
  const { listed, retrieved } = coverage;
  const held = retrieved === 0 ? 'none of them is' : `${String(retrieved)} of them ${retrieved === 1 ? 'is' : 'are'}`;
  return [
    `The source lists ${String(listed)}, and ${held} in the snapshot with all ${retrieved > 1 ? 'their' : 'its'} files.`,
  ];
}

/** The text of an answer. */
export function listLines(report: ListReport): string[] {
  const { snapshot, type, match, held, components } = report;
  const where = `--source ${argument(snapshot.source)} --snapshot ${String(snapshot.id)}`;
  const lines = [
    `Snapshot #${String(snapshot.id)} of "${snapshot.source}" holds ${held === 0 ? 'no component' : count(held, 'component', 'components')} of the type ${type}.`,
  ];
  if (match !== null && held > 0) {
    lines.push(
      components.length === 0
        ? `None has "${match}" in its name.`
        : `${String(components.length)} ${components.length === 1 ? 'has' : 'have'} "${match}" in ${components.length === 1 ? 'its name' : 'their names'}.`,
    );
  }
  const less = missing(report);
  if (less.length > 0) {
    lines.push(
      ...less,
      `What is missing, and why, is shown by: orglens coverage ${argument(snapshot.source)} --snapshot ${String(snapshot.id)}`,
    );
  }
  const [first] = components;
  if (first === undefined) return lines;
  // The package of a component is shown where one of them is of a package, and whether it is a test where one is.
  const tests = components.some((one) => one.test);
  const ofPackages = components.some((one) => one.package !== null);
  return [
    ...lines,
    '',
    ...table(
      ['NAME', ...(tests ? ['TEST'] : []), ...(ofPackages ? ['PACKAGE'] : []), 'FILE'],
      components.map((one) => [
        one.name ?? one.key,
        ...(tests ? [one.test ? 'yes' : 'no'] : []),
        ...(ofPackages ? [one.package ?? 'none'] : []),
        one.file ?? 'no file',
      ]),
    ),
    '',
    `What is inside ${components.length === 1 ? 'it' : 'one of them'} is shown by: orglens show ${argument(first.name === null ? first.key : `${type}:${first.name}`)} ${where}`,
  ];
}
