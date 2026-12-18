/**
 * Turns the zip file of a retrieve into files in source format, the form
 * a repository holds them in.
 *
 * Salesforce hands out metadata in another form than a project keeps it:
 * an object is one file with its fields inside. The Salesforce source
 * library converts between the two, and it writes the result to disk. So
 * the files of a chunk pass through a folder of the workspace, which the
 * caller creates and removes. They are read from there into the snapshot.
 *
 * Paths are the ones below the package directory: `classes/Foo.cls`. An
 * org has no package directory, and none is made up.
 *
 * The library lets the project it finds change the form files are written
 * in, and it needs a project to put custom labels together. It looks for
 * one from the folder it writes to upwards, and from the folder the
 * process runs in, which is often the repository of the user. So the work
 * folder gets a project file of its own with no such settings: what an
 * org is stored as does not depend on where the command runs.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SourceComponent } from '@salesforce/source-deploy-retrieve';
import { EngineError } from '../core/errors.ts';
import { readFolders } from './folder.ts';
import { loadSourceLibrary } from './library.ts';
import { saidBy } from './org-errors.ts';
import { resolveComponents, type ResolvedComponent } from './resolve.ts';
import { byCodeUnit, type SourceTree } from './tree.ts';

export interface Unpacked {
  /** The files in source format. They are read from the work folder, which has to stay until they are stored. */
  readonly tree: SourceTree;
  /** The components the files make up. Sorted by type, then by full name. */
  readonly components: readonly ResolvedComponent[];
  /**
   * What could not be read as metadata, with the file, the folder or the component it is about.
   *
   * `types`: the metadata types it can be of. For a component that is its type. For a file or a folder it is
   * every type that keeps its files in the folder the path starts with, such as `Report` for `reports`, and
   * every type that is a part of one of those, such as `CustomField` for `objects`. It is
   * empty where nothing tells the type: a folder no type is known for, a file outside every folder, something
   * beside what was asked for.
   *
   * `folder`: the folder of the retrieve the file lies in, as the org names it, such as `objects`. It is null
   * for a component, for a file in no folder, and for what is not a path of the retrieve.
   */
  readonly problems: readonly Problem[];
  /** Files that were converted and belong to no component, sorted. */
  readonly unresolved: readonly string[];
  /**
   * The files of a definition of a component that another definition of it comes before, sorted (`notRead` of
   * `resolveComponents`, decision record 0214). A retrieve is one folder, and none is known to hold such a file.
   */
  readonly notRead: readonly string[];
}

interface Problem {
  readonly at: string;
  readonly message: string;
  readonly types: readonly string[];
  readonly folder: string | null;
}

/** The folder a path of a retrieve starts with, or null for a file in no folder. */
function folderOf(path: string): string | null {
  const slash = path.indexOf('/');
  return slash > 0 ? path.slice(0, slash) : null;
}

/** The folder of a zip file that holds what was asked for by name. */
const ZIP_ROOT = 'unpackaged';
/** Where the library puts converted files, below the folder it is given. */
const CONVERTED = 'main/default/';
/** The project file of the work folder. It names the folder the files go to and changes nothing else. */
const PROJECT_FILE = 'sfdx-project.json';
const PROJECT = { packageDirectories: [{ path: 'main', default: true }] };

/**
 * Fails if the work folder is not as this module left it, or cannot be written. Called when a conversion failed:
 * then the cause is this machine, not the metadata, and nothing may be recorded as if the metadata were at fault.
 */
function checkWorkFolder(workDir: string): void {
  if (!existsSync(join(workDir, PROJECT_FILE))) {
    throw new EngineError('WORKSPACE_IO', 'The folder a retrieve is unpacked in was changed while it was in use.', {
      hint: 'Run the command again. Nothing else may write to the folder .orglens/tmp while a snapshot is taken.',
      details: { reason: 'WORK_FOLDER_CHANGED' },
    });
  }
  // These throw what the file system says, which the caller reports as a failure of the workspace.
  const converted = join(workDir, CONVERTED);
  mkdirSync(converted, { recursive: true });
  const probe = join(converted, '.orglens-probe');
  writeFileSync(probe, '');
  rmSync(probe);
}

/**
 * Unpacks the zip file of a retrieve into `workDir`, which must exist and be empty, and reads the result.
 *
 * A file of the zip that the library cannot place is named in `problems`, and everything beside it is
 * converted. Something that is not a zip file is an `Error`. A work folder that cannot be written, or that was
 * changed on the way, is an error of the file system or `WORKSPACE_IO`: it says nothing about the metadata.
 */
export async function unpackRetrieve(zip: Uint8Array, workDir: string): Promise<Unpacked> {
  const { MetadataConverter, MetadataResolver, RegistryAccess, ZipTreeContainer } = await loadSourceLibrary();
  writeFileSync(join(workDir, PROJECT_FILE), `${JSON.stringify(PROJECT)}\n`);
  mkdirSync(join(workDir, 'main'), { recursive: true });
  const registry = new RegistryAccess(undefined, workDir);
  let container: Awaited<ReturnType<typeof ZipTreeContainer.create>>;
  try {
    container = await ZipTreeContainer.create(Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength));
  } catch (error) {
    throw new Error('It is not a zip file that can be read.', { cause: error });
  }
  /** What the library said, without the places of this machine and of the zip file in it. */
  const said = (error: unknown): string => {
    let text = error instanceof Error ? error.message : String(error);
    for (const place of [join(workDir, CONVERTED), `${workDir}/${CONVERTED}`, workDir, `${ZIP_ROOT}/`]) {
      text = text.split(place).join('');
    }
    return saidBy(text);
  };
  const resolver = new MetadataResolver(registry, container, false);
  const problems: Problem[] = [];
  /**
   * The types that keep their files in the folder a path starts with, or is, each with the types of its parts:
   * a file below `objects` can be an object, a field or a list view. A file in no folder has none.
   */
  const typesAt = (path: string): string[] => {
    const [folder] = path.split('/');
    const names = Object.values(registry.getRegistry().types)
      .filter((type) => type.directoryName === folder)
      .flatMap((type) => [type.name, ...Object.values(type.children?.types ?? {}).map((part) => part.name)]);
    return [...new Set(names)].sort(byCodeUnit);
  };
  const components: SourceComponent[] = [];

  /** Resolves what is at a path of the zip. A folder that fails is resolved entry by entry, down to the cause. */
  const resolveAt = (path: string): void => {
    try {
      components.push(...resolver.getComponentsFromPath(path));
    } catch (error) {
      const before = problems.length;
      if (container.isDirectory(path)) {
        for (const name of [...container.readDirectory(path)].sort(byCodeUnit)) resolveAt(`${path}/${name}`);
      }
      if (problems.length === before) {
        const at = path.slice(ZIP_ROOT.length + 1);
        problems.push({ at, message: said(error), types: typesAt(at), folder: folderOf(at) });
      }
    }
  };
  if (container.exists(ZIP_ROOT) && container.isDirectory(ZIP_ROOT)) {
    for (const name of [...container.readDirectory(ZIP_ROOT)].sort(byCodeUnit)) {
      // The manifest of the retrieve is not metadata.
      if (name !== 'package.xml') resolveAt(`${ZIP_ROOT}/${name}`);
    }
  }
  // What was asked for by name comes in one folder. Anything beside it is not read, and is not passed over either.
  // The names are taken from the zip file itself where the library keeps it: a name that starts with a slash is
  // in no folder the library would list.
  const entries = Object.keys((container as unknown as { zip?: { files?: Record<string, unknown> } }).zip?.files ?? {});
  const beside = new Set<string>();
  for (const entry of entries) {
    if (entry === `${ZIP_ROOT}/` || entry.startsWith(`${ZIP_ROOT}/`)) continue;
    const [first] = entry.split('/').filter((part) => part !== '');
    if (first !== undefined) beside.add(`${entry.startsWith('/') ? '/' : ''}${first}`);
  }
  for (const name of container.readDirectory('.')) {
    if (name !== ZIP_ROOT && name !== '') beside.add(name);
  }
  for (const name of [...beside].sort(byCodeUnit)) {
    problems.push({
      at: name,
      message: `It is outside the folder "${ZIP_ROOT}" of the zip file, so it was not read.`,
      types: [],
      folder: null,
    });
  }

  // The library passes over a file it has no type for, without a word. Every file of the zip has to belong to a
  // component, or it is named here.
  const claimed = new Set<string>();
  for (const component of components) {
    try {
      for (const path of [component.xml, ...component.walkContent()]) {
        if (path !== undefined) claimed.add(path.split('\\').join('/'));
      }
    } catch (error) {
      problems.push({
        at: `${component.type.name} ${component.fullName}`,
        message: said(error),
        types: [component.type.name],
        folder: null,
      });
    }
  }
  const failed = problems.map((problem) => `${ZIP_ROOT}/${problem.at}`);
  const walk = (dir: string): void => {
    for (const name of [...container.readDirectory(dir)].sort(byCodeUnit)) {
      const path = `${dir}/${name}`;
      if (path === `${ZIP_ROOT}/package.xml` || failed.includes(path)) continue;
      if (container.isDirectory(path)) walk(path);
      else if (!claimed.has(path)) {
        const at = path.slice(ZIP_ROOT.length + 1);
        problems.push({
          at,
          message: 'The file belongs to no metadata type that is known.',
          types: typesAt(at),
          folder: folderOf(at),
        });
      }
    }
  };
  if (container.exists(ZIP_ROOT) && container.isDirectory(ZIP_ROOT)) walk(ZIP_ROOT);

  const convert = (some: SourceComponent[]): Promise<unknown> =>
    new MetadataConverter(registry).convert(some, 'source', {
      type: 'directory',
      outputDirectory: workDir,
      genUniqueDir: false,
    });
  if (components.length > 0) {
    try {
      await convert(components);
    } catch {
      checkWorkFolder(workDir);
      // One component that cannot be converted fails the whole call. Each is tried alone, to name the one.
      for (const component of components) {
        try {
          await convert([component]);
        } catch (error) {
          checkWorkFolder(workDir);
          problems.push({
            at: `${component.type.name} ${component.fullName}`,
            message: said(error),
            types: [component.type.name],
            folder: null,
          });
        }
      }
    }
  }

  const reading = readFolders(workDir, ['main']);
  const files = reading.tree.files
    .filter((path) => path.startsWith(CONVERTED))
    .map((path) => path.slice(CONVERTED.length));
  const known = new Set(files);
  const tree: SourceTree = {
    files,
    read: (path) => {
      if (!known.has(path)) throw new Error(`"${path}" is not a file of this tree.`);
      return reading.tree.read(`${CONVERTED}${path}`);
    },
  };
  for (const path of reading.tree.files.filter((one) => !one.startsWith(CONVERTED))) {
    // The path is one of the work folder, not of the retrieve: no folder of the org is in it.
    problems.push({
      at: path,
      message: 'The file was converted to a place where no metadata is expected.',
      types: [],
      folder: null,
    });
  }

  const resolution = await resolveComponents(tree, ['']);
  return {
    tree,
    components: resolution.components,
    problems: [
      ...problems,
      // The files are in the form of a repository here, and a type keeps them in a folder of the same name.
      ...resolution.problems.map(({ at, message, type }) => ({
        at,
        message,
        types: type === undefined ? typesAt(at) : [type],
        folder: type === undefined ? folderOf(at) : null,
      })),
    ],
    unresolved: resolution.unresolved,
    notRead: resolution.notRead,
  };
}

/**
 * The path a file of a component takes when the component is held under another name (decision record 0138). A path
 * of a retrieve starts with the folder of its type. A folder of the old name right below it, such as that of a bundle,
 * takes the new name. A file right below the folder of the type takes it where its name is the old one followed by a
 * dot, as in `classes/Name.cls` and `classes/Name.cls-meta.xml`, and a file right in the folder that took the new name
 * where its name is the old one followed by a dot or by the word an Aura bundle names its code with, as in
 * `aura/Name/NameController.js`. Any other file keeps its name, also deeper in the folder, such as the files inside a
 * static resource, so that what imports or holds it still finds it.
 */
export function pathUnderName(path: string, from: string, to: string): string {
  const parts = path.split('/');
  const renamed = (name: string, words: RegExp): string => {
    if (!name.startsWith(from)) return name;
    const rest = name.slice(from.length);
    return words.test(rest) ? `${to}${rest}` : name;
  };
  if (parts.length === 2) return [parts[0], renamed(parts[1] ?? '', /^\./)].join('/');
  if (parts.length < 3 || parts[1] !== from) return path;
  parts[1] = to;
  if (parts.length === 3) parts[2] = renamed(parts[2] ?? '', /^(?:\.|(?:Controller|Helper|Renderer)\.)/);
  return parts.join('/');
}

/**
 * The folders that `pathUnderName` gives the new name, of the files of a component: the folder of its type and its
 * old name, with a slash at the end.
 */
export function foldersUnderName(files: readonly string[], from: string): string[] {
  const folders = new Set<string>();
  for (const path of files) {
    const parts = path.split('/');
    if (parts.length >= 3 && parts[1] === from) folders.add(`${parts[0] ?? ''}/${from}/`);
  }
  return [...folders];
}
