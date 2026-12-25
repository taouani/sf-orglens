/**
 * The types of the Metadata API as `@salesforce/types` declares them, in the version the pinned Salesforce library
 * brings: the tests hold the lists of names that the engine keeps against them, and the step "process app" of the
 * live-org workflow shows these names in a problem of a deploy.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const library = createRequire(import.meta.url).resolve('@salesforce/source-deploy-retrieve');
const declared = readFileSync(
  createRequire(library).resolve('@salesforce/types/metadata').replace(/\.js$/, '.d.ts'),
  'utf8',
);

/** An element of a type, with the type of what it holds: `boolean`, `FlowRule[]`. */
export interface LibraryElement {
  readonly name: string;
  readonly type: string;
}

/** The elements of a type, with those of the types it is made of. None for a type that is not declared. */
export function elementsOf(type: string): readonly LibraryElement[] {
  const [, bases = '', block = ''] =
    new RegExp(`^export type ${type} = ([\\w& ]*?)(?: & )?(?:\\{\\n([\\s\\S]*?)\\n\\})?;$`, 'm').exec(declared) ?? [];
  return [
    ...bases.split('&').flatMap((base) => (['', type].includes(base.trim()) ? [] : elementsOf(base.trim()))),
    ...[...block.matchAll(/^ {4}(\w+)\??: (.+);$/gm)].map(([, name = '', of = '']) => ({ name, type: of })),
  ];
}

/**
 * Every name the library declares: of the types, of their elements, of the enums, and the values of the enums from four
 * letters on. A shorter value is mostly the code of a country, a language or a currency, such as `CO`.
 */
export function declaredNames(): string[] {
  return [
    ...[...declared.matchAll(/^export type (\w+)/gm)].map(([, name = '']) => name),
    ...[...declared.matchAll(/^ {4}(\w+)\??: /gm)].map(([, name = '']) => name),
    ...[...declared.matchAll(/'(\w{4,})'/g)].map(([, value = '']) => value),
  ];
}

/** The type of one entry of a list, and the type itself of anything else. */
export const entryType = (type: string): string => type.replace(/\[\]$/, '');

/** A type and every type below it that has elements, each with these. */
export function typesBelow(...types: readonly string[]): ReadonlyMap<string, readonly LibraryElement[]> {
  const all = new Map<string, readonly LibraryElement[]>();
  const add = (type: string): void => {
    const elements = all.has(type) ? [] : elementsOf(type);
    if (elements.length === 0) return;
    all.set(type, elements);
    for (const element of elements) add(entryType(element.type));
  };
  types.forEach(add);
  return all;
}
