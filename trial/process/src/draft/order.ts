/**
 * The order of a draft: how sure each entry is that it stands for work somebody does, and why (section "Round 1" of
 * docs/plans/process-draft.md).
 *
 * Two signs decide, and each gives one point. They were chosen on the judged lists of the trial and are not made finer:
 * about 2,000 finer orders did no better on objects they were not chosen on. The second sign was a result alone in round
 * 1. New projects hardly show one, so in round 2 it is also that the start sets a picklist or a checkbox of its record.
 */
import type { ListedProcess, StartKind } from '../report.ts';

/** What a person does to start something. A record that changes, a time and a call from outside are none of them. */
const BY_A_PERSON: ReadonlySet<StartKind> = new Set(['button', 'component', 'page', 'screen-flow']);

/** Why an entry stands where it stands. */
export interface Signs {
  readonly byPerson: boolean;
  /** Whether the start itself comes to a result, or sets a field that says how far its record is or of what kind. */
  readonly changesRecord: boolean;
}

type Signed = Pick<ListedProcess, 'starts' | 'outcomes' | 'sets'>;

export const signsOf = ({ starts, outcomes, sets }: Signed): Signs => ({
  // A class that other code makes by a name may run where a person starts that code, and nothing in the files says so.
  byPerson: starts.some(({ kind, byName }) => byName !== true && BY_A_PERSON.has(kind)),
  // What something else sets off through a record is no sign: nobody has read whether it happens.
  changesRecord: (sets ?? []).length > 0 || outcomes.some(({ setOff }) => setOff !== true),
});

export const pointsOf = ({ byPerson, changesRecord }: Signs): number => Number(byPerson) + Number(changesRecord);

/** Whether an entry stands in the first part of a draft: a person starts it, and that changes its record. */
export const isFirst = (process: Signed & Pick<ListedProcess, 'first'>): boolean =>
  process.first ?? pointsOf(signsOf(process)) === 2;
