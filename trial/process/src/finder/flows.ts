/**
 * The finder from flows: from the facts of a project to a report of its processes. It follows flows, workflow rules and
 * approval processes, and Apex where the facts were read with it.
 */
import type { ProjectFacts } from '../facts/facts.ts';
import type { ProcessReport } from '../report.ts';
import { Pieces } from './acts.ts';
import { Walker } from './chain.ts';
import { reportOf } from './describe.ts';
import { findProcesses } from './entries.ts';

export function findFromFlows(facts: ProjectFacts): ProcessReport {
  const pieces = new Pieces(facts);
  const walker = new Walker(facts, pieces);
  return reportOf(facts, findProcesses(facts, pieces, walker), walker);
}
