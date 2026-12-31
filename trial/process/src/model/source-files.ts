/**
 * Writes the files of a snapshot into a folder, for a model that reads a source of which there is no checkout, such as
 * an org. Uploaded files and translations are left out: they are many and say nothing of a process that the rest does not.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { foldName } from '../../../../packages/engine/src/core/keys.ts';
import type { SourceTree } from '../../../../packages/engine/src/sources/tree.ts';

const LEFT_OUT =
  /(^|\/)(staticresources|documents|contentassets|objectTranslations|globalValueSetTranslations|translations)\//;

export function writeSource(files: SourceTree, out: string): { readonly written: number; readonly left: number } {
  const seen = new Set<string>();
  for (const path of files.files) {
    const target = resolve(out, path);
    // Two names that differ only by their case are one file on many computers, and the first one stays.
    if (LEFT_OUT.test(path) || !target.startsWith(out + sep) || seen.has(foldName(path))) continue;
    seen.add(foldName(path));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, files.read(path));
  }
  return { written: seen.size, left: files.files.length - seen.size };
}
