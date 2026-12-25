/**
 * `foldName` of the engine, with each name folded once. The walk along the chains holds the same few names of a project
 * against each other many million times, and folding them again took a third of its time.
 */
import { foldName as fold } from '../../../../packages/engine/src/core/keys.ts';

const known = new Map<string, string>();

export function foldName(name: string): string {
  let folded = known.get(name);
  if (folded === undefined) known.set(name, (folded = fold(name)));
  return folded;
}
