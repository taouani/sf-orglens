/*
 * A tool of the live-org workflow that hands over a file (`live/own-output.ts`): the text it is given, once or twice,
 * none, or without having named a file to hand over, and it can write to the file itself or fail after it handed the
 * text over. A test starts it to see that the first process writes a text only where it has its form, was the only one
 * and the tool ended well, prints its size and its SHA-256 and never the text, and leaves no other file there.
 *
 *   node handing-tool.ts <file> <text> [twice | none | unasked | scribble | fail]
 */
import { writeFileSync } from 'node:fs';
import { asStep } from '../live/own-output.ts';

const [path = '', text = '', how] = process.argv.slice(2);

/** The form of these tests: a text that begins with `Lamp`. */
const problems = (given: string): string[] => (given.startsWith('Lamp') ? [] : ['The text does not begin as it must.']);

if (how === 'unasked') {
  await asStep(import.meta.filename, async (log) => {
    log.say('A line before.');
    // The tool named no file, and sends one all the same.
    await new Promise<void>((resolve) => {
      process.send?.({ file: text }, () => {
        resolve();
      });
    });
    log.say('A line after.');
  });
} else {
  await asStep(
    import.meta.filename,
    async (log, hand) => {
      log.say('A line before.');
      if (how !== 'none') await hand(text);
      if (how === 'twice') await hand('Lamp again');
      // The tool writes to the file itself, which the first process must not take for what it handed over.
      if (how === 'scribble') writeFileSync(path, 'Lamp of the tool itself');
      if (how === 'fail') log.fail(['The tool failed after it handed the text over.']);
      log.say('A line after.');
    },
    { path, problems },
  );
}
