/**
 * A project that a step of the live-org workflow deploys to a scratch org of its own: what the step of the public
 * codebases (`deploy-codebase.ts`, decision record 0182) and the step of the reference app of the process trial
 * (`deploy-process-app.ts`, decision record 0246) both do with it. The words of its files, its zip file in the form of
 * the Metadata API, the line about the definition of its org, the snapshot of the org, waited for within a time, and
 * which components of the project the snapshot lacks.
 *
 * What is printed holds the values `public-log.ts` lets through and the names of the components of the project, which
 * is public.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SourceComponent } from '@salesforce/source-deploy-retrieve';
import JSZip from 'jszip';
import type { SnapshotProgress } from '../../src/api/org-snapshot.ts';
import type { CoverageReport } from '../../src/api/snapshot.ts';
import { openWorkspace } from '../../src/api/workspace.ts';
import { loadSourceLibrary } from '../../src/sources/library.ts';
import { openStore } from '../../src/store/open.ts';
import type { PublicLog } from './public-log.ts';
import { isObject, plural, SCRATCH_NAME, until, type Json, type OnScratchOrg } from './scratch-org.ts';
import { failureLines } from './test-org.ts';

/** How many components that did not come back are named at most. */
const MISSING_SHOWN = 20;
/**
 * How long the snapshot of the scratch org is waited for, so that the org is deleted before the workflow stops the step:
 * the step has 90 minutes, of which the creation and the deploy take 20 each at most.
 */
const SNAPSHOT_MS = 30 * 60_000;

/** A project on the disk: its folder, and the package folders of it that are deployed, within that folder. */
export interface ProjectFolders {
  readonly folder: string;
  readonly paths: readonly string[];
}

/** A component of a project, by its type and name. */
export interface ProjectComponent {
  readonly type: string;
  readonly fullName: string;
}

/** A path of a project file, as it is compared: forward slashes, without `./` before it or `/` after it. */
export const plainPath = (path: string): string =>
  path
    .replace(/\\/g, '/')
    .replace(/^(?:\.\/)+/, '')
    .replace(/\/+$/, '');

/** What a definition of a scratch org asks for, in words that are its own keys and numbers. */
export function definitionLine(
  log: PublicLog,
  { definitionFile, definition }: { readonly definitionFile: string; readonly definition: Json },
): string {
  const edition = log.name(definition['edition']);
  const features = Array.isArray(definition['features'])
    ? definition['features'].length
    : typeof definition['features'] === 'string'
      ? definition['features'].split(/[;,]/).filter((one) => one.trim() !== '').length
      : 0;
  const settings = isObject(definition['settings']) ? Object.keys(definition['settings']).length : 0;
  return (
    `The definition of its scratch org, ${definitionFile}, asks for the edition ${edition ?? '(not shown)'}, ` +
    `${plural(features, 'feature', 'features')} and settings of ${plural(settings, 'kind', 'kinds')}` +
    `${definition['hasSampleData'] === true ? ', with the sample data of Salesforce' : ''}.`
  );
}

/** A word of a file or of a name: letters, digits and underscores, not beginning with a digit. */
export const WORD = /[A-Za-z_][A-Za-z0-9_]*/g;

/**
 * Every word of the paths and the files of the folders of a project that are deployed, in lower case. A file that is
 * no text, such as an image, gives the words of its path only.
 */
export function projectWords(project: ProjectFolders): Set<string> {
  const words = new Set<string>();
  const text = new TextDecoder('utf-8', { fatal: true });
  const walk = (dir: string, prefix: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path, `${prefix}${name}/`);
      else {
        let content = '';
        try {
          const read = text.decode(readFileSync(path));
          if (!read.includes('\0')) content = read;
        } catch {
          // Not a text.
        }
        for (const [word] of `${prefix}${name} ${content}`.matchAll(WORD)) words.add(word.toLowerCase());
      }
    }
  };
  for (const path of project.paths) walk(join(project.folder, path), `${plainPath(path)}/`);
  return words;
}

/** A project in the form the Metadata API takes, and what it holds. */
export interface ProjectZip {
  readonly zip: Buffer;
  /** The names of the files and folders of the zip file. */
  readonly entries: Set<string>;
  readonly files: number;
  readonly components: ProjectComponent[];
  /**
   * The files on the disk the zip file is made of, each with the components it defines, as `Type:FullName`: none for a
   * file that only holds the content of one, such as the code of a class.
   */
  readonly sources: ReadonlyMap<string, readonly string[]>;
}

/** The project in the form the Metadata API takes, as the Salesforce library makes it. */
export async function projectZip(project: ProjectFolders, apiVersion: string | null): Promise<ProjectZip> {
  const { ComponentSet, MetadataConverter } = await loadSourceLibrary();
  const set = ComponentSet.fromSource({ fsPaths: project.paths.map((path) => join(project.folder, path)) });
  if (apiVersion !== null) {
    set.apiVersion = apiVersion;
    set.sourceApiVersion = apiVersion;
  }
  // Each component with the parts it holds in files of their own, such as the fields of an object, which the org lists
  // on their own.
  const components: ProjectComponent[] = [];
  const sources = new Map<string, string[]>();
  const add = (one: SourceComponent): void => {
    components.push({ type: one.type.name, fullName: one.fullName });
    if (one.xml !== undefined) {
      sources.set(one.xml, [...(sources.get(one.xml) ?? []), `${one.type.name}:${one.fullName}`]);
    }
    // Of an object, and of what else has its parts in files of their own, the zip file holds what those files say, and
    // no other file of its folder.
    if (one.type.strategies?.adapter !== 'decomposed') {
      for (const file of one.walkContent()) if (!sources.has(file)) sources.set(file, []);
    }
    for (const child of one.getChildren()) add(child);
  };
  for (const one of set.getSourceComponents()) add(one);
  components.sort((a, b) => (`${a.type}:${a.fullName}` < `${b.type}:${b.fullName}` ? -1 : 1));
  const converted = await new MetadataConverter().convert(set, 'metadata', { type: 'zip' });
  if (converted.zipBuffer === undefined) throw new Error('The project could not be converted.');
  const archive = await JSZip.loadAsync(converted.zipBuffer);
  return {
    zip: converted.zipBuffer,
    entries: new Set(Object.keys(archive.files)),
    files: Object.values(archive.files).filter((one) => !one.dir).length,
    components,
    sources,
  };
}

/**
 * The components of the project that the snapshot lacks: those the org did not list, and those it did not hand out.
 * `project` names the project in the first line: `the codebase apex-recipes`.
 */
export function missingLines(
  log: PublicLog,
  databaseFile: string,
  snapshotId: number,
  components: readonly ProjectComponent[],
  project: string,
): { lines: string[]; missing: number } {
  const store = openStore({ path: databaseFile, readOnly: true });
  try {
    const states = components.map((component) => {
      const row = store.get(
        'SELECT listed, retrieved FROM inventory_item WHERE snapshot_id = ? AND type = ? AND full_name = ?',
        snapshotId,
        component.type,
        component.fullName,
      );
      return {
        component,
        listed: Number(row?.['listed'] ?? 0) === 1,
        retrieved: Number(row?.['retrieved'] ?? 0) === 1,
      };
    });
    const missing = states.filter((one) => !one.listed || !one.retrieved);
    const lines = [
      `Components of ${project}: ${String(components.length)}. Listed by the scratch org: ${String(states.filter((one) => one.listed).length)}. Retrieved: ${String(states.filter((one) => one.retrieved).length)}.`,
    ];
    for (const { component, listed, retrieved } of missing.slice(0, MISSING_SHOWN)) {
      // A name of the project, as its files write it.
      const name = log.clean(component.fullName) ? component.fullName : '(a name that is not shown)';
      lines.push(
        `- ${log.name(component.type) ?? '(a type that is not shown)'} ${name}: ${listed ? 'listed' : 'not listed'}, ${retrieved ? 'retrieved' : 'not retrieved'}`,
      );
    }
    if (missing.length > MISSING_SHOWN) lines.push(`- and ${String(missing.length - MISSING_SHOWN)} more components.`);
    return { lines, missing: missing.length };
  } finally {
    store.close();
  }
}

/**
 * Takes a snapshot of the scratch org with the engine, in the folder of the step, and says how far it is. With
 * `crossCheck` false the Dependency API of the org is not asked. Gives nothing where the snapshot did not end, which
 * is said as a failure of the step.
 */
export async function scratchSnapshot(
  log: PublicLog,
  { work, env, username, after }: Pick<OnScratchOrg, 'work' | 'env' | 'username' | 'after'>,
  options: { readonly crossCheck?: boolean } = {},
): Promise<CoverageReport | undefined> {
  writeFileSync(join(work, 'orglens.toml'), `schema_version = 1\n\n[sources.${SCRATCH_NAME}]\nkind = "org"\n`);
  const onProgress = (event: SnapshotProgress): void => {
    if (event.step === 'planned') {
      log.say(
        `${after()}: the scratch org lists ${plural(event.components, 'component', 'components')}. They are retrieved in ${plural(event.chunks, 'chunk', 'chunks')}.`,
      );
    } else if (event.step === 'cross-checking' && event.requests === 0) {
      log.say(`${after()}: the Dependency API is asked.`);
    } else if (event.step === 'analysing') {
      log.say(`${after()}: the snapshot is analysed.`);
    }
  };
  try {
    const workspace = await openWorkspace({ root: work, env });
    await workspace.sources.link(SCRATCH_NAME, username);
    return await workspace.snapshot(SCRATCH_NAME, { onProgress, crossCheck: options.crossCheck });
  } catch (error) {
    log.fail(failureLines(log, 'The snapshot of the scratch org did not end', error));
    return undefined;
  }
}

/**
 * Runs the part of a step that takes the snapshot and says what came of it, and stops waiting for it after a time, so
 * that the org is deleted before the workflow stops the step. `take` gets a log that says nothing more once it is not
 * waited for.
 */
export async function withinSnapshotTime(
  log: PublicLog,
  abandon: OnScratchOrg['abandon'],
  snapshotMs: number | undefined,
  take: (log: PublicLog) => Promise<void>,
): Promise<void> {
  const limit = snapshotMs ?? SNAPSHOT_MS;
  let listening = true;
  const snapshot = take(until(log, () => listening));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((resolve) => {
    timer = setTimeout(() => {
      resolve('late');
    }, limit);
  });
  try {
    if ((await Promise.race([snapshot, late])) === 'late') {
      // It goes on until the org is deleted, says nothing more, and is waited for a little after that, before its
      // folder goes.
      listening = false;
      abandon(snapshot.catch(() => undefined));
      log.fail([
        `The snapshot of the scratch org did not end within ${String(Math.round(limit / 60_000))} minutes. It was not waited for, so that the org is deleted before the step is stopped.`,
      ]);
    }
  } finally {
    clearTimeout(timer);
  }
}
