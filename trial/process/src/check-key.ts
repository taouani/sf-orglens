/**
 * Checks answer keys before they are sealed, and prints what is wrong and what may not be meant.
 *
 *   node trial/process/src/check-key.ts <key.yaml> [<key.yaml> ...]
 */
import { readFileSync } from 'node:fs';
import { readAnswerKey } from './answer-key.ts';
import { InputError } from './checked.ts';

const paths = process.argv.slice(2);
if (paths.length === 0) {
  console.error('usage: check-key.ts <key.yaml> [<key.yaml> ...]');
  process.exitCode = 1;
}
for (const path of paths) {
  try {
    const { key, notes } = readAnswerKey(path, readFileSync(path, 'utf8'));
    const variants = key.processes.reduce((sum, { variantCount }) => sum + variantCount, 0);
    console.log(`${path}: ${String(key.processes.length)} processes, ${String(variants)} variants.`);
    for (const note of notes) console.log(`  note: ${note}`);
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
