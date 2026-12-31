/**
 * The answers to the questions of a draft: a YAML file that somebody who knows the org fills in, and that a later draft
 * reads again. An answer is kept by the component or the record it is about, so it holds after the finder has changed.
 */
import { stringify } from 'yaml';
import { checkedYaml } from '../checked.ts';

const SCHEMA = 'process-answers/0-trial';

/**
 * What a question asks: whether the entries of a record are work that people do, whether they are one process, whether
 * one entry is work of its own, and what people call it.
 */
export const ASKS = ['record', 'same', 'entry', 'name'] as const;
export type Asks = (typeof ASKS)[number];

/** The answers each question can have. A name is any text. */
export const CHOICES: Readonly<Record<Asks, readonly string[]>> = {
  record: ['yes', 'some', 'no'],
  same: ['one', 'several'],
  entry: ['yes', 'part', 'no'],
  name: [],
};

export interface Answer {
  readonly asks: Asks;
  /** The record or the entry it is about, by a key that outlives a change of the finder (`idsOf`). */
  readonly about: string;
  /** The question as it was asked. */
  readonly question: string;
  /** `null` as long as nobody has answered. */
  readonly answer: string | null;
}

export const answerKey = ({ asks, about }: Pick<Answer, 'asks' | 'about'>): string => `${asks} ${about}`;

export function readAnswers(name: string, text: string): Answer[] {
  const file = checkedYaml(name, text);
  const root = file.fields(file.value, [], ['schema', 'answers']);
  file.oneOf(root['schema'], ['schema'], [SCHEMA]);
  const known = new Set<string>();
  const answers = file.list(root['answers'], ['answers'], (one, path): Answer => {
    const entry = file.fields(one, path, ['asks', 'about', 'question', 'answer'], ['choices']);
    const asks = file.oneOf(entry['asks'], [...path, 'asks'], ASKS);
    const about = file.text(entry['about'], [...path, 'about']);
    const given = entry['answer'];
    // An answer in brackets is a list for YAML. Taken for none, it would be gone from the file that the next draft writes.
    if (given != null && typeof given !== 'string') {
      file.problem([...path, 'answer'], 'It has to be one text. Put quotation marks around it.');
    }
    const written = typeof given === 'string' ? given.trim() : '';
    const choices = CHOICES[asks];
    const answer = choices.length === 0 ? written : written.toLowerCase();
    if (answer !== '' && choices.length > 0 && !choices.includes(answer)) {
      file.problem([...path, 'answer'], `"${written}" is none of ${choices.join(', ')}.`);
    }
    const key = answerKey({ asks, about });
    if (known.has(key)) file.problem(path, `The question about "${about}" is there twice.`);
    known.add(key);
    return { asks, about, question: file.text(entry['question'], [...path, 'question']), answer: answer || null };
  });
  file.finish();
  return answers;
}

const HEAD = `# Fill in "answer" and leave the rest as it is. The first questions settle the most.
# Leave an answer empty where you do not know. The next draft uses this file and keeps every answer.
`;

/** The file with the questions of a draft, each with the answer it has. */
export const writeAnswers = (answers: readonly Answer[]): string =>
  HEAD +
  stringify(
    {
      schema: SCHEMA,
      answers: answers.map(({ asks, about, question, answer }) => ({
        question,
        ...(CHOICES[asks].length === 0 ? {} : { choices: CHOICES[asks].join(' / ') }),
        answer: answer ?? '',
        asks,
        about,
      })),
    },
    { lineWidth: 0 },
  );
