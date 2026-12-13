/**
 * Makes sure that a tool of the live-org workflow prints its own lines and
 * nothing else.
 *
 * The Salesforce libraries write warnings to the standard error stream when
 * they see fit, and an error nobody caught is printed by Node.js with its
 * message. Either could name the org. So the work is not done in the
 * process the workflow starts. That process starts the tool a second time,
 * as a child that has no standard streams at all: they lead nowhere. The
 * one way out of the child is a channel between the two processes, and the
 * only thing that is sent over it is a line of the log of the tool
 * (`public-log.ts`). The first process prints those lines and nothing else.
 *
 * What a library writes in the child, in whatever way, to the stream or to
 * the file descriptor, from a thread or from a process it starts, goes
 * nowhere. What is left to trust is the log of the tool itself.
 *
 * A tool that is given a file to hand over (`HandedFile`, decision record
 * 0186) sends one text more over the channel, once. The first process
 * removes the file before it starts the tool, checks the form of the text
 * with the check the tool names, keeps it, and writes it to that file when
 * the tool ended well, and only then, with its size and its SHA-256 in the
 * log. Whatever the tool may have written there itself is removed or
 * overwritten. Of a text that fails the check it prints the sentences of
 * the check, which hold no part of the text. The text is never printed. A
 * text that is refused, a second text, a text of a tool that names no file
 * and no text from a tool that names one fail the step.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { publicLog, type PublicLog } from './public-log.ts';

/** A line as it goes over the channel. */
interface Sent {
  readonly line: string;
}

/** The text of a file as it goes over the channel. */
interface Handed {
  readonly file: string;
}

const isSent = (message: unknown): message is Sent =>
  typeof message === 'object' && message !== null && typeof (message as { line?: unknown }).line === 'string';
const isHanded = (message: unknown): message is Handed =>
  typeof message === 'object' && message !== null && typeof (message as { file?: unknown }).file === 'string';

/** A file a tool may hand over: where the first process writes it, and the check of its form. */
export interface HandedFile {
  /** The file the first process writes. */
  readonly path: string;
  /**
   * What is wrong with the form of the text, in sentences of the check's own that hold no part of the text. Empty
   * where nothing is.
   */
  readonly problems: (text: string) => readonly string[];
}

/** How many sentences of a check are printed at most. */
const PROBLEMS_SHOWN = 20;

/** The first process: starts the tool again without streams, prints the lines it sends, and ends as it ends. */
function relay(file: string, handed: HandedFile | undefined): Promise<void> {
  return new Promise((resolve) => {
    let failed = false;
    let received = false;
    // A file that is not written fails the step, whatever the tool says.
    let refused = false;
    /** The text that passed the check, written when the tool ended well. */
    let accepted: Buffer | undefined;
    const print = (line: string): void => {
      // One line stays one line, whatever it holds.
      const safe = line.replace(/[\r\n]+/g, ' ');
      if (safe.startsWith('::error::')) failed = true;
      process.stdout.write(`${safe}\n`);
    };
    const take = (text: string): void => {
      if (handed === undefined || received) {
        refused = true;
        print('::error::The step handed over a file it may not hand over. It is not written.');
        return;
      }
      received = true;
      const problems = handed.problems(text);
      if (problems.length > 0) {
        refused = true;
        print('::error::The file the step handed over does not have the form it must have. It is not written.');
        for (const problem of problems.slice(0, PROBLEMS_SHOWN)) print(problem);
        if (problems.length > PROBLEMS_SHOWN) print(`And ${String(problems.length - PROBLEMS_SHOWN)} more.`);
        return;
      }
      accepted = Buffer.from(text, 'utf8');
    };
    // Nothing is left at the path from before, so that only a file this process writes can be found there.
    if (handed !== undefined) rmSync(handed.path, { force: true });
    const child = spawn(process.execPath, [...process.execArgv, file, ...process.argv.slice(2)], {
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const ended = (code: number | null): void => {
      if (code !== 0 && !failed) {
        print(
          `::error::The step ended with ${code === null ? 'no exit code' : `the exit code ${String(code)}`} and said nothing about it.`,
        );
      }
      if (handed !== undefined) {
        if (code === 0 && !refused && accepted === undefined) {
          refused = true;
          print('::error::The step handed over no file. Nothing is written.');
        }
        if (code === 0 && !refused && accepted !== undefined) {
          mkdirSync(dirname(handed.path), { recursive: true });
          writeFileSync(handed.path, accepted);
          print(
            `The file the step handed over is written: ${String(accepted.length)} bytes, SHA-256 ${createHash('sha256').update(accepted).digest('hex')}.`,
          );
        } else {
          rmSync(handed.path, { force: true });
          if (accepted !== undefined) print('The file the step handed over is not written, as the step failed.');
        }
      }
      process.exitCode = code === 0 && !refused ? 0 : 1;
      resolve();
    };
    child.on('message', (message) => {
      if (isSent(message)) print(message.line);
      else if (isHanded(message)) take(message.file);
    });
    child.on('error', () => {
      ended(null);
    });
    child.on('close', ended);
  });
}

/**
 * Runs a tool as a step of the workflow. Call it with the file of the tool, as the last thing the file does when
 * it is run as a program:
 *
 *   if (import.meta.main) await asStep(import.meta.filename, tool);
 *
 * A tool that hands over a file names it as `handed`, in both processes alike, and is called with `hand` as well,
 * which it calls with the text once. `hand` ends when the text is on its way. Any other tool is called with the log
 * alone.
 */
export async function asStep(file: string, tool: (log: PublicLog) => Promise<void>): Promise<void>;
export async function asStep(
  file: string,
  tool: (log: PublicLog, hand: (text: string) => Promise<void>) => Promise<void>,
  handed: HandedFile,
): Promise<void>;
export async function asStep(
  file: string,
  tool: (log: PublicLog, hand: (text: string) => Promise<void>) => Promise<void>,
  handed?: HandedFile,
): Promise<void> {
  const send = process.send?.bind(process);
  if (send === undefined) {
    await relay(file, handed);
    return;
  }

  // The child. Whatever is written to the streams goes nowhere already. This keeps it from failing on the way.
  const dropped = (...args: unknown[]): boolean => {
    const callback = args.at(-1);
    if (typeof callback === 'function') queueMicrotask(callback as () => void);
    return true;
  };
  process.stdout.write = dropped;
  process.stderr.write = dropped;
  process.removeAllListeners('warning');
  process.on('warning', () => undefined);

  const failed = (kind: string) => (error: unknown) => {
    const name = error instanceof Error && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : 'unknown';
    const line = `::error::The step ended with ${kind} (${name}). Its message is not shown here.`;
    // The line is on its way before the process ends.
    send({ line } satisfies Sent, () => process.exit(1));
  };
  process.on('uncaughtException', failed('an error that was not handled'));
  process.on('unhandledRejection', failed('a failure that was not handled'));

  // Every line is on its way before the process ends.
  const sent: Promise<void>[] = [];
  const log = publicLog((line) => {
    sent.push(
      new Promise((resolve) => {
        send({ line } satisfies Sent, () => {
          resolve();
        });
      }),
    );
  });
  const hand = (text: string): Promise<void> =>
    new Promise((resolve) => {
      send({ file: text } satisfies Handed, () => {
        resolve();
      });
    });
  await (handed === undefined ? (tool as (log: PublicLog) => Promise<void>)(log) : tool(log, hand));
  await Promise.all(sent);
  // The child ends here, also where work the tool did not wait for, such as requests to an org that is deleted, would
  // keep it alive.
  process.exit(log.failed ? 1 : 0);
}
