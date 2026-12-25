/**
 * The finder from lifecycles: from the facts of a project to a report with one process for each state field of an object,
 * and for each record type that automation tells apart. It rests on the same facts as the finder from flows, and takes
 * the entry points and the walk along a chain from it.
 */
import type { ProjectFacts } from '../facts/facts.ts';
import { Pieces } from '../finder/acts.ts';
import { Walker } from '../finder/chain.ts';
import { findProcesses } from '../finder/entries.ts';
import type { ProcessReport } from '../report.ts';
import { reportOf } from './describe.ts';
import { findLifecycles } from './find.ts';
import { deedsOf, originsOf } from './origins.ts';

export function findFromLifecycles(facts: ProjectFacts): ProcessReport {
  const pieces = new Pieces(facts);
  const walker = new Walker(facts, pieces);
  const processes = findProcesses(facts, pieces, walker);
  const origins = originsOf(processes, walker);
  const { lifecycles, leftApart } = findLifecycles(facts, deedsOf(origins), origins, walker);
  return reportOf(facts, lifecycles, leftApart, processes);
}
