import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const src = path.join(import.meta.dirname, '..', 'src');

/** The modules a module loads with it: those of its imports that are not of types alone and not of the form `import()`. */
function importsOf(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/^(?:import|export)\s(?!type\s)(?:[^;'"]*?\sfrom\s+)?'(?<name>\.[^']+)';/gm)].map((found) =>
    path.join(path.dirname(file), found.groups?.['name'] ?? ''),
  );
}

/** Every module of the engine that is loaded with the engine, below `src`, with forward slashes. */
function loadedWithTheEngine(): Set<string> {
  const seen = new Set<string>();
  const next = [path.join(src, 'index.ts')];
  for (let file = next.pop(); file !== undefined; file = next.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    next.push(...importsOf(file));
  }
  return new Set([...seen].map((file) => path.relative(src, file).split(path.sep).join('/')));
}

describe('what is loaded with the engine', () => {
  const loaded = loadedWithTheEngine();

  it('holds the public API, the store and the configuration', () => {
    for (const module of ['api/workspace.ts', 'api/analysis.ts', 'store/open.ts', 'core/config/config.ts'])
      expect(loaded).toContain(module);
  });

  // They hold the largest parts of the engine, and a command that needs none of them starts without them (decision record
  // 0134). Others are still loaded with the engine, such as the walk of an impact answer and the reader of Apex.
  it.each([
    'extraction/analyse.ts',
    'extraction/apex-resolver.ts',
    'api/org-snapshot.ts',
    'api/changes.ts',
    'api/compare.ts',
    'api/impact.ts',
    'api/list.ts',
    'api/show.ts',
    'engines/view.ts',
  ])('does not hold %s, which the function that needs it loads', (module) => {
    expect(readFileSync(path.join(src, module), 'utf8')).not.toBe('');
    expect(loaded).not.toContain(module);
  });
});
