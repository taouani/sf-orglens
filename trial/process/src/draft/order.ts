/**
 * The order of a draft: how sure each entry is that it stands for work somebody does, and why (section "Round 1" of
 * docs/plans/process-draft.md).
 *
 * Two signs decide, and each gives one point. They were chosen on the judged lists of the trial and are not made finer:
 * about 2,000 finer orders did no better on objects they were not chosen on.
 */
import type { ListedProcess, StartKind } from '../report.ts';

/** What a person does to start something. A record that changes, a time and a call from outside are none of them. */
const BY_A_PERSON: ReadonlySet<StartKind> = new Set(['button', 'component', 'page', 'screen-flow']);

/** Why an entry stands where it stands. */
export interface Signs {
  readonly byPerson: boolean;
  readonly hasResult: boolean;
}

export const signsOf = ({ starts, outcomes }: Pick<ListedProcess, 'starts' | 'outcomes'>): Signs => ({
  // A class that other code makes by a name may run where a person starts that code, and nothing in the files says so.
  byPerson: starts.some(({ kind, byName }) => byName !== true && BY_A_PERSON.has(kind)),
  hasResult: outcomes.length > 0,
});

export const pointsOf = ({ byPerson, hasResult }: Signs): number => Number(byPerson) + Number(hasResult);

/** Whether an entry stands in the first part of a draft: a person starts it, and it ends in a result. */
export const isFirst = (process: Pick<ListedProcess, 'starts' | 'outcomes'>): boolean =>
  pointsOf(signsOf(process)) === 2;
