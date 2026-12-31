/**
 * Searches files for names of the project that a manifest names, so that none of a real org gets into this repository.
 * It is run on the computer that holds the snapshot, on the files of a change before it is merged. What it prints holds
 * those names, so it stays there.
 *
 *   node trial/process/src/check-names.ts <manifest.yaml> <file or folder> [...]
 *
 * It looks for the names of components that were made up for the project, in the lines and in the paths of the files:
 * - A name of several words in every form that code and markup give it, in one and in many: `Price_Request__c`,
 *   `Price_Requests__r`, `priceRequest`, `c-price-request`, `PriceRequestHandler`. One of three words or more is found
 *   as a text too, "Price Request Line".
 * - A name of one word with the ending of a custom component: `Lantern__c`, `Lanterns__r`.
 * Each of these is a place that somebody has to look at, and the command ends with 1.
 *
 * A word alone, such as "Lantern", and two words as a text, such as "price request", are in too many texts to say
 * anything. They are listed at the end, each once, and a person has to go through them.
 *
 * It does not search for labels, values, methods, elements of flows and names of fewer than three letters. A name of
 * fewer than eight letters is not found within a longer word without capitals, such as "myfogtoll".
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { InputError } from './checked.ts';
import { readManifest } from './manifest.ts';
import { namesOf, searchFor } from './search-names.ts';
import { openSnapshot } from './snapshot.ts';

const filesIn = (path: string): string[] =>
  statSync(path).isDirectory()
    ? readdirSync(path, { recursive: true, withFileTypes: true }).flatMap((one) =>
        one.isFile() ? [join(one.parentPath, one.name)] : [],
      )
    : [path];

function main([path, ...searched]: readonly string[]): number {
  if (path === undefined || searched.length === 0)
    throw new InputError('usage: check-names.ts <manifest.yaml> <file or folder> [...]');
  const manifest = readManifest(path, readFileSync(path, 'utf8'));
  const snapshot = openSnapshot(manifest.workspace, manifest.source);
  try {
    const names = namesOf(snapshot);
    const namesIn = searchFor(names);
    const files = searched.flatMap(filesIn);
    let found = 0;
    const words = new Map<string, number>();
    const look = (where: string, text: string): void => {
      const all = namesIn(text);
      for (const word of all.words) words.set(word, (words.get(word) ?? 0) + 1);
      if (all.names.length === 0) return;
      found++;
      console.log(`${where}: ${all.names.join(', ')}`);
    };
    for (const file of files) {
      look(`${file} (its path)`, file);
      for (const [index, line] of readFileSync(file, 'utf8').split('\n').entries())
        look(`${file}:${String(index + 1)}`, line);
    }
    const plain = [...words].sort(([one], [other]) => (one < other ? -1 : 1));
    if (plain.length > 0) {
      const said = plain.map(([word, lines]) => `${word} (${String(lines)})`).join(', ');
      console.log(`Words of any text that are names as well, with the number of their lines: ${said}`);
    }
    const count = new Set([...names.ofSeveral.keys(), ...names.ofOne.keys()]).size;
    console.log(
      `${String(count)} names, ${String(files.length)} files, ${String(found)} places found, ` +
        `${String(plain.length)} plain words to look at.`,
    );
    return found === 0 ? 0 : 1;
  } finally {
    snapshot.close();
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof InputError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
