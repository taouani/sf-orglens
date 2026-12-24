/**
 * The key a login of the Salesforce CLI is bound to, for the tests. It is
 * made and kept by the library the Salesforce CLI makes it with, in the
 * home folder of the test process, so that the engine is tested against
 * the real form of it.
 *
 * The library does not export its class of keys, so it is loaded by its
 * place in the package. The version of the package is pinned.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

interface Key {
  readonly keyReference: string;
  readonly thumbprint: string;
  createProof(options: { url: string }): string;
}

/**
 * Makes a key, and lets the library sign for an address that is not encrypted, which it refuses: the mock org is such
 * an address on this machine. The proof then names the address with `https`, and the mock org expects it so. `undo`
 * takes that back.
 */
export async function makeLoginKey(): Promise<{ name: string; thumbprint: string; undo: () => void }> {
  process.env['SF_DISABLE_LOG_FILE'] = 'true';
  const place = join(dirname(createRequire(import.meta.url).resolve('@salesforce/core')), 'crypto', 'dpop.js');
  const library = (await import(pathToFileURL(place).href)) as {
    DpopKey: { generate(): Promise<Key>; readonly prototype: Key };
  };
  const { prototype } = library.DpopKey;
  const original = Object.getOwnPropertyDescriptor(prototype, 'createProof');
  if (original === undefined) throw new Error('The class of keys of the library makes its proofs in another way.');
  const createProof = original.value as Key['createProof'];
  Object.defineProperty(prototype, 'createProof', {
    ...original,
    value(this: Key, options: { url: string }): string {
      return createProof.call(this, { ...options, url: options.url.replace(/^http:/, 'https:') });
    },
  });
  const key = await library.DpopKey.generate();
  return {
    name: key.keyReference,
    thumbprint: key.thumbprint,
    undo: () => {
      Object.defineProperty(prototype, 'createProof', original);
    },
  };
}
