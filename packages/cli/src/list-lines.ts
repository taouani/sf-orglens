/**
 * The text of `orglens list` (decision record 0243).
 */
import type { ListReport } from '@sf-orglens/engine';
import { table } from './output.ts';
import { argument, inEveryShell } from './show-lines.ts';

/** A number with what it counts. */
const count = (number: number, one: string, many: string): string => `${String(number)} ${number === 1 ? one : many}`;

/** What the counts of the type say the snapshot holds less of, a sentence for each. */
function countedLess({ coverage, held }: ListReport): string[] {
  if (coverage === null) return [];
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
  const back = retrieved === 0 ? 'none of them is' : `${String(retrieved)} of them ${retrieved === 1 ? 'is' : 'are'}`;
  return [
    ...(retrieved < listed
      ? [
          `The source lists ${String(listed)}, and ${back} in the snapshot with all ${retrieved > 1 ? 'their' : 'its'} files.`,
        ]
      : []),
    // The analysis keeps one of two components whose names give one key, and none of a name no key can hold.
    ...(held < retrieved
      ? [
          `The snapshot has the files of ${count(retrieved, 'component', 'components')} of the type, and ${retrieved === 1 ? 'does not hold it as a component' : `holds ${held === 0 ? 'none' : `only ${String(held)}`} of them as ${held === 1 ? 'a component' : 'components'}`}.`,
        ]
      : []),
  ];
}

/** Why the snapshot may hold less of the type than the source has, a sentence for each reason. None where it is whole. */
function missing(report: ListReport): string[] {
  if (report.complete) return [];
  const { readErrors, analysisErrors, notListed } = report.mayLack;
  return [
    ...countedLess(report),
    ...(readErrors > 0
      ? [
          `${count(readErrors, 'error of the reading names', 'errors of the reading name')} the type or no type, so components of the type may be missing.`,
        ]
      : []),
    ...(analysisErrors > 0
      ? [
          `${count(analysisErrors, 'error', 'errors')} of the analysis may have cost a component of the type: a file that was not read or placed, or a name that is missing or was not kept.`,
        ]
      : []),
    ...(notListed > 0
      ? [
          `Salesforce reports ${count(notListed, 'component', 'components')} of the type that the org did not list, so the snapshot does not hold ${notListed === 1 ? 'it' : 'them'}.`,
        ]
      : []),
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
  if (components.length === 0) return lines;
  // The package of a component is shown where one of them is of a package, and whether it is a test where one is.
  const tests = components.some((one) => one.test);
  const ofPackages = components.some((one) => one.package !== null);
  // The command of the last line names the first component whose name has a form for bash, zsh and PowerShell, so that
  // the line can be run as it is printed. Where none has such a name, the line says where a name goes.
  const named = components
    .map((one) => inEveryShell(one.name === null ? one.key : `${type}:${one.name}`))
    .find((one) => one !== null);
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
    `What is inside ${components.length === 1 ? 'it' : 'one of them'} is shown by: orglens show ${named ?? `"${type}:<name>"`} ${where}`,
  ];
}
