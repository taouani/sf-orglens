/**
 * The commands. Each one calls the engine and returns the data for `--json`
 * together with the lines for a person. None of them writes to the terminal
 * or knows about exit codes of failures: that is `output.ts`.
 */
import { closeSync, openSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, resolve, sep } from 'node:path';
import {
  doctor,
  EngineError,
  initWorkspace,
  openWorkspace,
  type CompareSide,
  type ComparedSnapshot,
  type ComparisonAccess,
  type ComparisonComponent,
  type ComparisonDifference,
  type ComparisonNotRead,
  type ComparisonReport,
  type ConfidenceTier,
  type CoverageReport,
  type DefinitionsFrom,
  type ChangeImpact,
  type ChangesReport,
  type AccessReport,
  type AccessThroughGroup,
  type ImpactChange,
  type Verdict,
  type ImpactGaps,
  type ImpactReport,
  type ListedSnapshot,
  type RemovalProgress,
  type SnapshotProgress,
  type SnapshotRemoval,
  type SnapshotRemovalQuery,
  type SourceAfterRemoval,
  type SourceDeclaration,
  type SourceInput,
  type SourceStatus,
  type StoreMigration,
  type Workspace,
  type WorkspaceLocator,
  VERDICTS,
} from '@sf-orglens/engine';
import { EXIT, printable, table, UsageError, type Io, type Outcome } from './output.ts';
import { listLines } from './list-lines.ts';
import { argument, showLines } from './show-lines.ts';
import { cliVersion } from './version.ts';

export interface Context {
  readonly io: Io;
  /** The value of `--workspace`. */
  readonly workspace: string | undefined;
  /** Says what a command that takes long is doing. */
  readonly progress: (line: string) => void;
}

const locator = (context: Context): WorkspaceLocator => ({
  root: context.workspace,
  cwd: context.io.cwd,
  env: context.io.env,
});

/** The line that says that a command brought the database of an older version of OrgLens up to date. */
const migratedLine = ({ from, to }: StoreMigration): string =>
  `The workspace database was written by an older version of OrgLens. It was brought up to date: schema version ${String(from)} to ${String(to)}.`;

/**
 * Opens the workspace of a command. Where the command brings the database of an older version of OrgLens up to date,
 * it says so where the progress of a command is said, before its answer.
 */
const workspaceOf = (context: Context): Promise<Workspace> =>
  openWorkspace(locator(context), {
    onStoreMigrated: (migration) => {
      context.progress(migratedLine(migration));
    },
  });

export async function init(
  context: Context,
  dir: string | undefined,
  options: { name?: string | undefined },
): Promise<Outcome> {
  if (dir !== undefined && context.workspace !== undefined) {
    throw new UsageError('The folder was given twice: as an argument and with --workspace. Give it once.');
  }
  const { cwd, env } = context.io;
  const variable = env['ORGLENS_WORKSPACE'] === '' ? undefined : env['ORGLENS_WORKSPACE'];
  const target = resolve(cwd, dir ?? context.workspace ?? variable ?? '.');
  const result = await initWorkspace({ dir: target, name: options.name, env });

  const created = result.created.map((file) => `  created ${file}`);
  if (!result.existing) {
    return {
      data: result,
      lines: [
        `Created a workspace in ${result.root}.`,
        ...created,
        'Next: declare an org, a sandbox or a repository folder with "orglens source add".',
      ],
    };
  }
  // A database that an older version of OrgLens wrote is brought up to date, which changes it.
  const migrated = result.migrated === null ? [] : [migratedLine(result.migrated)];
  if (created.length === 0) {
    return {
      data: result,
      lines:
        migrated.length === 0
          ? [`The workspace in ${result.root} is complete. Nothing was changed.`]
          : [`The workspace in ${result.root} is complete.`, ...migrated, 'Nothing else was changed.'],
    };
  }
  return {
    data: result,
    lines: [`Completed the workspace in ${result.root}. orglens.toml was not changed.`, ...created, ...migrated],
  };
}

/** The options of `source add`, as the argument parser delivers them. */
export interface SourceAddOptions {
  readonly kind: 'org' | 'sandbox' | 'git';
  readonly description?: string | undefined;
  readonly orgId?: string | undefined;
  readonly loginUrl?: string | undefined;
  readonly sandboxOf?: string | undefined;
  readonly sandboxName?: string | undefined;
  readonly repo?: string | undefined;
  readonly ref?: string | undefined;
  readonly path?: readonly string[] | undefined;
  readonly tracks?: string | undefined;
}

/** The options that belong to one kind of source only, with the kinds that take them. */
const OPTION_KINDS: readonly (readonly [keyof SourceAddOptions, string, readonly string[]])[] = [
  ['orgId', '--org-id', ['org', 'sandbox']],
  ['loginUrl', '--login-url', ['org', 'sandbox']],
  ['sandboxOf', '--sandbox-of', ['sandbox']],
  ['sandboxName', '--sandbox-name', ['sandbox']],
  ['repo', '--repo', ['git']],
  ['ref', '--ref', ['git']],
  ['path', '--path', ['git']],
  ['tracks', '--tracks', ['git']],
];

function sourceInput(name: string, options: SourceAddOptions): SourceInput {
  for (const [key, flag, kinds] of OPTION_KINDS) {
    if (options[key] !== undefined && !kinds.includes(options.kind)) {
      throw new UsageError(
        `${flag} does not apply to a source of kind "${options.kind}".`,
        `It applies to: ${kinds.map((kind) => `--kind ${kind}`).join(', ')}.`,
      );
    }
  }
  const { kind, description } = options;
  if (kind === 'git') {
    return {
      name,
      kind,
      description,
      repo: options.repo,
      ref: options.ref,
      paths: options.path,
      tracks: options.tracks,
    };
  }
  const org = { name, description, orgId: options.orgId, loginUrl: options.loginUrl };
  if (kind === 'org') return { ...org, kind };
  return { ...org, kind, sandboxOf: options.sandboxOf, sandboxName: options.sandboxName };
}

/** What a source points at, in a few words. */
function describeSource(source: SourceDeclaration): string {
  const parts: (string | null)[] =
    source.kind === 'git'
      ? [
          `repo ${source.repo}`,
          source.ref === null ? null : `ref ${source.ref}`,
          source.paths === null ? null : `paths ${source.paths.join(' ')}`,
          source.tracks === null
            ? null
            : `tracks ${source.tracks}${source.orgDefinitions ? ' and uses its definitions' : ''}`,
        ]
      : [
          source.kind === 'sandbox' && source.sandboxOf !== null ? `sandbox of ${source.sandboxOf}` : null,
          source.kind === 'sandbox' && source.sandboxName !== null ? `sandbox name ${source.sandboxName}` : null,
          source.orgId === null ? null : `org id ${source.orgId}`,
          source.loginUrl,
        ];
  return parts.filter((part) => part !== null).join(', ');
}

const NO_SOURCES = 'No sources are declared. Declare one with "orglens source add".';

export async function sourceAdd(context: Context, name: string, options: SourceAddOptions): Promise<Outcome> {
  const input = sourceInput(name, options);
  const workspace = await workspaceOf(context);
  const source = await workspace.sources.add(input);
  return { data: { source }, lines: [`Added the source "${source.name}" (${source.kind}) to orglens.toml.`] };
}

export async function sourceList(context: Context): Promise<Outcome> {
  const workspace = await workspaceOf(context);
  const sources = await workspace.sources.list();
  return {
    data: { sources },
    lines:
      sources.length === 0
        ? [NO_SOURCES]
        : table(
            ['NAME', 'KIND', 'POINTS AT', 'DESCRIPTION'],
            sources.map((source) => [source.name, source.kind, describeSource(source), source.description ?? '']),
          ),
  };
}

export async function sourceRemove(context: Context, name: string): Promise<Outcome> {
  const workspace = await workspaceOf(context);
  const result = await workspace.sources.remove(name);
  return {
    data: result,
    lines: [`Removed the source "${result.removed}" from orglens.toml. Snapshots of it stay in the database.`],
  };
}

export async function sourceLink(context: Context, name: string, login: string): Promise<Outcome> {
  const workspace = await workspaceOf(context);
  const link = await workspace.sources.link(name, login);
  const lines = [`The source "${link.source}" now uses the Salesforce CLI login "${link.login}" on this machine.`];
  if (link.declaredOrgId === null && link.orgId !== null) {
    lines.push(
      `The source declares no org id, so OrgLens cannot tell when a login points at another org. Add org_id = "${link.orgId}" to the source in orglens.toml.`,
    );
  }
  lines.push(`Check the login with: orglens source check ${link.source}`);
  return { data: link, lines };
}

const LOGIN_VIA: Readonly<Record<'jwt-env' | 'linked' | 'org-id', string>> = {
  'jwt-env': 'a private key from the environment',
  linked: 'the Salesforce CLI login linked to the source',
  'org-id': 'the Salesforce CLI login of the declared org',
};

export async function sourceCheck(context: Context, name: string): Promise<Outcome> {
  const workspace = await workspaceOf(context);
  const check = await workspace.sources.check(name);
  if (check.kind === 'git') {
    const lines = [
      `The source "${check.source}" ${check.complete ? 'can be read:' : 'can be read in part, something is missing:'} ${count(check.components, 'component', 'components')} in ${count(check.files, 'file', 'files')} (${size(check.bytes)})${
        check.commit === null ? '' : `, commit ${shortCommit(check.commit)}`
      }. Nothing was stored.`,
    ];
    if (check.issues.length > 0) {
      lines.push(
        '',
        ...table(
          ['SEVERITY', 'CODE', 'WHAT'],
          check.issues.map((issue) => [issue.severity, issue.code, issue.message]),
        ),
        ...duplicateLines(check.issues),
      );
    }
    return { data: check, lines, exitCode: check.complete ? EXIT.ok : EXIT.partial };
  }
  const { login, org } = check;
  const who = [login.alias, login.username].filter((part) => part !== null).join(', ');
  const lines = [
    `The source "${check.source}" can be reached.`,
    ...table(
      ['Login', `${LOGIN_VIA[login.via]}${who === '' ? '' : ` (${who})`}`],
      [
        ['Org', org.instanceUrl === null ? org.id : `${org.id} at ${org.instanceUrl}`],
        ['API version', org.apiVersion],
      ],
    ),
  ];
  if (check.declaredOrgId === null) {
    lines.push(
      `The source declares no org id, so OrgLens cannot tell when a login points at another org. Add org_id = "${org.id}" to the source in orglens.toml.`,
    );
  }
  return { data: check, lines };
}

function size(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KiB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GiB`;
}

function latest(source: SourceStatus): string {
  const snapshot = source.latestSnapshot;
  if (snapshot === null) return 'none';
  return `#${String(snapshot.id)} ${snapshot.status}, ${snapshot.finishedAt === null ? `started ${snapshot.startedAt}` : `finished ${snapshot.finishedAt}`}`;
}

/** Whether the latest snapshot of a source is analysed, and by which version of the engine. */
function analysed(source: SourceStatus): string {
  const snapshot = source.latestSnapshot;
  if (snapshot === null) return '';
  return snapshot.analysis === null ? 'no' : `by engine ${snapshot.analysis.engineVersion}`;
}

/** The line about a latest snapshot that is not analysed. */
function notAnalysed(source: SourceStatus): string[] {
  const snapshot = source.latestSnapshot;
  if (snapshot?.analysis !== null) return [];
  return [
    `Snapshot #${String(snapshot.id)} of "${source.name}" is not analysed. "orglens analyse ${source.name}" analyses it.`,
  ];
}

/** The line about a snapshot of an org that has not ended. */
function unfinished(source: SourceStatus): string[] {
  const snapshot = source.unfinishedSnapshot;
  if (snapshot === null) return [];
  return [
    `Snapshot #${String(snapshot.id)} of "${source.name}" was begun ${snapshot.startedAt} and has not ended: ${String(snapshot.chunksDone)} of ${count(snapshot.chunks, 'chunk is', 'chunks are')} stored. "orglens snapshot ${source.name}" continues it.`,
  ];
}

export async function status(context: Context): Promise<Outcome> {
  const workspace = await workspaceOf(context);
  const report = await workspace.status();
  const { store } = report;
  const database =
    store.state === 'ready'
      ? `${store.file}, schema version ${String(store.schemaVersion)}, ${size(store.sizeBytes ?? 0)}, ${store.driver}`
      : `${store.file}: ${store.state}. ${store.problem ?? ''}`.trimEnd();
  return {
    data: report,
    lines: [
      ...table(
        ['Workspace', report.name === null ? report.root : `${report.name} (${report.root})`],
        [
          ['Config', report.configFiles.join(', ')],
          ['Database', database],
        ],
      ),
      '',
      ...(report.sources.length === 0
        ? [NO_SOURCES]
        : table(
            ['SOURCE', 'KIND', 'SNAPSHOTS', 'LATEST SNAPSHOT', 'ANALYSED'],
            report.sources.map((source) => [
              source.name,
              source.kind,
              // Where the database could not be read, nothing is known of the snapshots: no count, and not "none".
              source.snapshots === null ? 'not read' : String(source.snapshots),
              source.snapshots === null ? '' : latest(source),
              analysed(source),
            ]),
          )),
      ...report.sources.flatMap(unfinished),
      ...report.sources.flatMap(notAnalysed),
    ],
  };
}

/** The first characters of a commit id, as Git shows it. */
const shortCommit = (commit: string): string => commit.slice(0, 10);

/** What a listed snapshot was read from: the commit of a repository, the org of an org or a sandbox. */
function readFrom(snapshot: ListedSnapshot): string {
  if (snapshot.kind === 'git')
    return snapshot.commit === null ? 'working tree' : `commit ${shortCommit(snapshot.commit)}`;
  const parts = [
    snapshot.orgId === null ? null : `org ${snapshot.orgId}`,
    snapshot.refreshedFrom === null ? null : `refreshes #${String(snapshot.refreshedFrom)}`,
  ];
  return parts.filter((part) => part !== null).join(', ');
}

/** Whether a listed snapshot is analysed, and by which version of the engine. Empty for one that cannot be. */
function listedAnalysis(snapshot: ListedSnapshot): string {
  if (snapshot.status === 'running' || snapshot.status === 'failed') return '';
  return snapshot.analysis === null ? 'no' : `by engine ${snapshot.analysis.engineVersion}`;
}

export async function snapshotsList(context: Context, source: string | undefined): Promise<Outcome> {
  const workspace = await workspaceOf(context);
  const list = await workspace.snapshots.list({ source });
  const { snapshots } = list;
  if (snapshots.length === 0) {
    return {
      data: list,
      lines: [
        source === undefined
          ? 'No snapshot has been taken yet. Take one with "orglens snapshot <source>".'
          : `There is no snapshot of the source "${source}" yet. Take one with "orglens snapshot ${source}".`,
      ],
    };
  }
  const notDeclared = [...new Set(snapshots.filter((one) => !one.declared).map((one) => one.source))];
  return {
    data: list,
    lines: [
      ...table(
        ['SNAPSHOT', 'SOURCE', 'KIND', 'STATUS', 'ENDED', 'ANALYSED', 'READ FROM'],
        snapshots.map((snapshot) => [
          `#${String(snapshot.id)}`,
          snapshot.source,
          snapshot.kind,
          snapshot.latest ? `${snapshot.status}, latest` : snapshot.status,
          snapshot.finishedAt ?? 'not yet',
          listedAnalysis(snapshot),
          readFrom(snapshot),
        ]),
      ),
      '',
      ...snapshots
        .filter((snapshot) => snapshot.status === 'running')
        .map(
          (snapshot) =>
            `Snapshot #${String(snapshot.id)} of "${snapshot.source}" was begun ${snapshot.startedAt} and has not ended.${
              snapshot.declared ? ` "orglens snapshot ${snapshot.source}" continues it.` : ''
            }`,
        ),
      ...notDeclared.map(
        (name) => `The source "${name}" is no longer declared in orglens.toml. Its snapshots stay in the database.`,
      ),
      'A command reads the latest snapshot of a source where no number is given. --snapshot <number>, or <source>@<number> for compare, names another.',
    ],
  };
}

function count(number: number, one: string, many: string): string {
  return `${String(number)} ${number === 1 ? one : many}`;
}

export interface SnapshotsDeleteOptions {
  readonly keep?: string | undefined;
  readonly source?: string | undefined;
  readonly yes?: boolean | undefined;
}

/**
 * The numbers of the snapshots to delete. PowerShell hands `3,5,7` on as one text, so commas and spaces part numbers,
 * and a number can be written as the list of the snapshots shows it, `#3`.
 */
function snapshotNumbers(values: readonly string[]): number[] {
  const written = values.flatMap((value) => value.split(/[\s,]+/)).filter((value) => value !== '');
  return written.map((value) => {
    const [, digits] = /^#?([1-9][0-9]{0,14})$/.exec(value) ?? [];
    if (digits === undefined) {
      throw new UsageError(
        `A snapshot is deleted by its number, and "${value}" is not one.`,
        'Every snapshot is listed by: orglens snapshots list',
      );
    }
    return Number(digits);
  });
}

/** Which snapshots a delete is about, as the command line says it. */
function removalQuery(values: readonly string[], options: SnapshotsDeleteOptions): SnapshotRemovalQuery {
  const snapshots = snapshotNumbers(values);
  const keep = wholeNumber('--keep', options.keep);
  if (keep === undefined) {
    if (snapshots.length === 0) {
      throw new UsageError(
        'Say which snapshots to delete: by their numbers, or with --keep <number> all but the last ones of each source.',
        'Every snapshot is listed by: orglens snapshots list',
      );
    }
    if (options.source !== undefined) {
      throw new UsageError('--source goes with --keep. A number names one snapshot, whatever its source is.');
    }
    return { snapshots };
  }
  if (snapshots.length > 0) {
    throw new UsageError('Give the numbers of snapshots or --keep, and not both.');
  }
  return { keep, source: options.source };
}

/** What a delete leaves of a source. `gone` holds the snapshots that go. */
function leftLine({ source, left, latest }: SourceAfterRemoval, gone: readonly ListedSnapshot[]): string {
  if (left === 0) return `No snapshot of "${source}" stays.`;
  const stay = `${count(left, 'snapshot', 'snapshots')} of "${source}" ${left === 1 ? 'stays' : 'stay'}`;
  if (latest === null) return `${stay}, and none that a command reads.`;
  const before = gone.find((one) => one.source === source && one.latest);
  return before === undefined
    ? `${stay}. The latest is still #${String(latest)}.`
    : `${stay}. The latest is #${String(latest)} in place of #${String(before.id)}.`;
}

/** Turns what the engine tells about a delete into lines. */
const removalProgress =
  (write: (line: string) => void) =>
  (event: RemovalProgress): void => {
    write(
      event.step === 'deleting'
        ? `Deleting ${count(event.snapshots, 'snapshot', 'snapshots')}.`
        : `Making the database file smaller, which has ${size(event.sizeBytes)} now.${event.sizeBytes < 1024 ** 3 ? '' : ' This can take minutes.'}`,
    );
  };

/** How the size of the database changed. */
const sizeLine = ({ sizeBefore, sizeAfter }: { readonly sizeBefore: number; readonly sizeAfter: number }): string =>
  sizeAfter < sizeBefore
    ? `The database file has ${size(sizeAfter)} now. It had ${size(sizeBefore)}.`
    : sizeAfter === sizeBefore
      ? `The database file has ${size(sizeAfter)}, as before.`
      : `The database takes ${size(sizeAfter)} now, with the log beside its file. It took ${size(sizeBefore)}.`;

/** What a delete would do, and the command that does it. */
function plannedLines(removal: SnapshotRemoval, command: string): string[] {
  const { snapshots, sources, database } = removal;
  return [
    `${count(snapshots.length, 'snapshot', 'snapshots')} would be deleted. Nothing is deleted yet.`,
    '',
    ...table(
      ['SNAPSHOT', 'SOURCE', 'KIND', 'STATUS', 'ENDED', 'READ FROM'],
      snapshots.map((snapshot) => [
        `#${String(snapshot.id)}`,
        snapshot.source,
        snapshot.kind,
        snapshot.latest ? `${snapshot.status}, latest` : snapshot.status,
        snapshot.finishedAt ?? 'not yet',
        readFrom(snapshot),
      ]),
    ),
    '',
    ...snapshots
      .filter(({ status, declared }) => status === 'running' && declared)
      .map(
        ({ id, source }) =>
          `Snapshot #${String(id)} has not ended, and "orglens snapshot ${source}" would still continue it.`,
      ),
    ...sources.map((source) => leftLine(source, snapshots)),
    `The database file has ${size(database.sizeBefore)} now.`,
    `A deleted snapshot cannot be brought back. To delete ${snapshots.length === 1 ? 'it' : 'them'}, run: ${command}`,
  ];
}

export async function snapshotsDelete(
  context: Context,
  values: readonly string[],
  options: SnapshotsDeleteOptions,
): Promise<Outcome> {
  const query = removalQuery(values, options);
  const workspace = await workspaceOf(context);
  const removal = await workspace.snapshots.delete({
    ...query,
    dryRun: options.yes !== true,
    onProgress: removalProgress(context.progress),
  });
  const { snapshots, sources, database } = removal;
  if (snapshots.length === 0) {
    const { keep = 0, source } = 'keep' in query ? query : {};
    const ended = count(keep, 'snapshot', 'snapshots');
    return {
      data: removal,
      lines: [
        source === undefined
          ? `There is nothing to delete: no source has more than ${ended} that ended, and none was given up.`
          : `There is nothing to delete: "${source}" has no more than ${ended} that ended, and none was given up.`,
      ],
    };
  }
  if (!removal.deleted) {
    const named =
      'keep' in query
        ? `--keep ${String(query.keep)}${query.source === undefined ? '' : ` --source ${query.source}`}`
        : snapshots.map(({ id }) => String(id)).join(' ');
    // The line is run as it is printed, perhaps in another folder, and deletes at once: so it names the workspace too.
    const where =
      context.workspace === undefined ? '' : ` --workspace ${argument(resolve(context.io.cwd, context.workspace))}`;
    return { data: removal, lines: plannedLines(removal, `orglens snapshots delete ${named}${where} --yes`) };
  }
  const { problem } = database;
  return {
    data: removal,
    lines: [
      `Deleted ${count(snapshots.length, 'snapshot', 'snapshots')}: ${snapshots.map(({ id }) => `#${String(id)}`).join(', ')}.`,
      ...sources.map((source) => leftLine(source, snapshots)),
      ...(problem === null
        ? [sizeLine(database)]
        : [
            `The database file was not made smaller: ${problem.message}`,
            sizeLine(database),
            problem.hint ?? 'To make it smaller later, run: orglens snapshots compact',
          ]),
    ],
    exitCode: problem === null ? EXIT.ok : EXIT.partial,
  };
}

export async function snapshotsCompact(context: Context): Promise<Outcome> {
  const workspace = await workspaceOf(context);
  const database = await workspace.snapshots.compact({ onProgress: removalProgress(context.progress) });
  return {
    data: database,
    lines: [database.sizeBefore === 0 ? 'The workspace has no database yet.' : sizeLine(database)],
  };
}

/** At most this many characters of the first issue of a code are shown in the table of the analysis. */
const LONGEST_ISSUE_SHOWN = 200;

/**
 * The lines about the analysis of a snapshot: one sentence, what each origin of references found, and the
 * issues of the analysis. An org can have hundreds of names that are not read, so the issues are shown per
 * code, with their number and the first of them. `--json` has them all.
 */
function analysisLines(report: CoverageReport): string[] {
  const { snapshot, analysis } = report;
  if (analysis === null) {
    // Only a snapshot that has ended is analysed. `analyse` refuses the two others.
    const how =
      snapshot.status === 'running'
        ? `It has not ended. It is continued and then analysed by: orglens snapshot ${snapshot.source}`
        : snapshot.status === 'failed'
          ? 'It was given up, and a snapshot that was given up is never analysed.'
          : `Analyse it with: orglens analyse ${snapshot.source} --snapshot ${String(snapshot.id)}`;
    return ['', `The snapshot is not analysed. ${how}`];
  }
  const lines = [
    '',
    `Analysed by engine ${analysis.engineVersion}: ${count(analysis.components, 'component', 'components')}, ${count(analysis.references, 'reference', 'references')}.${
      analysis.complete ? '' : ' The analysis is incomplete: the errors below say what was not analysed.'
    }`,
    ...definitionsLines(analysis.definitionsFrom),
    // The source asks for the definitions of an org that has no snapshot (decision record 0254).
    ...report.issues.filter((issue) => issue.code === 'ORG_DEFINITIONS_NOT_FOUND').map((issue) => issue.message),
  ];
  if (analysis.origins.length > 0) {
    lines.push(
      '',
      ...table(
        ['ORIGIN', 'COMPONENTS', 'REFERENCES', 'NOT RESOLVED', 'PATHS NOT FOLLOWED', 'FILES NOT READ'],
        analysis.origins.map((origin) => [
          origin.origin,
          String(origin.components),
          String(origin.references),
          String(origin.unresolved),
          String(origin.pathsNotFollowed),
          String(origin.failedFiles),
        ]),
      ),
    );
    if (analysis.origins.some((origin) => origin.origin === 'parser:formula' && origin.failedFiles > 0)) {
      lines.push('For parser:formula, FILES NOT READ counts the files with a formula that was not read as a whole.');
    }
    for (const { origin, texts } of analysis.origins) {
      if (texts === null || Object.values(texts).every((one) => one === 0)) continue;
      // The names in texts by the step of decision record 0012 that found them (decision record 0093).
      lines.push(
        `Names in texts of ${origin}: ${String(texts.written)} written as one literal, ${String(texts.metadata)} held by metadata, ${String(texts.built)} in a text the code builds. Where a part of a text is not known: ${count(texts.possible, 'possible reference', 'possible references')}, ${count(texts.pathsNotFollowed, 'path not followed', 'paths not followed')}.`,
      );
    }
  }
  const byCode = new Map<string, { severity: string; code: string; count: number; first: string }>();
  for (const issue of report.issues) {
    // The notes of the analysis, about code that Salesforce hides and about an org without a snapshot, have lines of
    // their own.
    if (issue.stage !== 'analysis' || issue.severity === 'info') continue;
    const id = `${issue.severity} ${issue.code}`;
    const seen = byCode.get(id);
    if (seen === undefined)
      byCode.set(id, { severity: issue.severity, code: issue.code, count: 1, first: issue.message });
    else seen.count += 1;
  }
  if (byCode.size > 0) {
    lines.push(
      '',
      ...table(
        ['SEVERITY', 'CODE', 'COUNT', 'THE FIRST'],
        [...byCode.values()].map((one) => [
          one.severity,
          one.code,
          String(one.count),
          one.first.length > LONGEST_ISSUE_SHOWN ? `${one.first.slice(0, LONGEST_ISSUE_SHOWN)}...` : one.first,
        ]),
      ),
    );
  }
  return lines;
}

/** Names the snapshot of an org that a repository takes definitions from (decision record 0254). */
const definitionsText = ({ snapshot, source }: DefinitionsFrom): string =>
  `snapshot #${String(snapshot)} of "${source}"`;

/** Says where what the files of a repository do not define was looked up: nothing where that is nowhere. */
const definitionsLines = (from: DefinitionsFrom | null): string[] =>
  from === null
    ? []
    : [
        `What the files of the repository do not define was looked up in ${definitionsText(from)}${from.finishedAt === null ? '' : `, taken ${from.finishedAt}`}.`,
      ];

/**
 * The same for the changes between two commits, which are analysed with the definitions of one snapshot of the org. It
 * says too where the source asks for them and there was no snapshot: nothing else that the command prints does.
 */
const changesDefinitionsLines = (report: ChangesReport): string[] =>
  report.definitionsNotFound === null
    ? definitionsLines(report.head.definitionsFrom)
    : [
        `org_definitions of the source is true, and there was no snapshot of "${report.definitionsNotFound}" to take definitions from. Both commits were analysed from their own files alone.`,
      ];

/** Numbers of components or files per type, as a list in a sentence, the most of them first. */
const perType = (counted: readonly { readonly type: string; readonly count: number }[]): string => {
  const named = [...counted].sort((a, b) => b.count - a.count).map((one) => `${String(one.count)} ${one.type}`);
  return named.length < 2 ? named.join('') : `${named.slice(0, -1).join(', ')} and ${named.at(-1) ?? ''}`;
};

/** The lines about what nobody can make OrgLens read, which is no warning (decision record 0253). */
function outOfReachLines({ outOfReach }: CoverageReport): string[] {
  const lines: string[] = [];
  const { hiddenCode, unknownTypes } = outOfReach;
  const hidden = hiddenCode.reduce((sum, one) => sum + one.components, 0);
  if (hidden > 0) {
    lines.push(
      `- Salesforce hides the code or a file of ${count(hidden, 'component', 'components')} of managed packages: ${perType(hiddenCode.map((one) => ({ type: one.type, count: one.components })))}. What ${hidden === 1 ? 'it refers' : 'they refer'} to is not known or only in part, and an answer it can matter to says so.`,
    );
  }
  const places = unknownTypes.reduce((sum, one) => sum + one.places, 0);
  if (places > 0) {
    const types = unknownTypes.map((one) => ({ type: one.types.join(' or '), count: one.places }));
    lines.push(
      `- The Salesforce library that OrgLens reads metadata with does not know the type of ${count(places, 'file', 'files')}: ${perType(types)}. ${places === 1 ? 'It is' : 'They are'} not in the snapshot. exclude_types of the source in orglens.toml leaves ${types.length === 1 ? 'the type' : 'such types'} out.`,
    );
  }
  return lines.length === 0
    ? []
    : [
        '',
        'Out of reach, and no warnings: no change of the source or of orglens.toml makes OrgLens read these. --json names each of them.',
        ...lines,
      ];
}

/** The lines that describe a snapshot: one sentence, the types, the issues of the reading, and the analysis. */
function coverageLines(report: CoverageReport, headline: string): string[] {
  const { snapshot, types } = report;
  const issues = report.issues.filter((issue) => issue.stage === 'read');
  // What came back although the source had not listed it, per type. The snapshot holds it.
  const unlisted = new Map<string, number>();
  for (const issue of issues) {
    const { type, count: number } = issue.details;
    if (issue.code === 'UNLISTED_COMPONENTS' && typeof type === 'string' && typeof number === 'number') {
      unlisted.set(type, (unlisted.get(type) ?? 0) + number);
    }
  }
  // The components the snapshot holds, not the ones the source listed: of a partial snapshot these are fewer.
  const components = types.reduce((sum, type) => sum + type.retrieved + (unlisted.get(type.type) ?? 0), 0);
  const lines = [
    `${headline} ${count(components, 'component', 'components')} in ${count(snapshot.files, 'file', 'files')} (${size(snapshot.bytes)})${
      snapshot.commit === null ? '' : `, commit ${shortCommit(snapshot.commit)}`
    }.${lacksOtherTypes(report) ? ` Something of other types is missing, and the ${whereItSays(report)} below say what.` : ''}${
      lacksOfPackages(report)
        ? ' Components of managed packages installed in the org are missing, and the warnings below say which.'
        : ''
    }`,
  ];
  // An org describes hundreds of types and has components of a few of them. A type of which it listed none says
  // nothing in a table. A type it could not list always does, and so does one of which something came back.
  const shown = types.filter(
    (type) =>
      type.listed > 0 || type.retrieved > 0 || type.analysed > 0 || type.listing !== 'ok' || unlisted.has(type.type),
  );
  if (shown.length > 0) {
    // How many listed components are of a managed package, where any is (decision record 0076).
    const ofPackages = shown.some((type) => type.packaged > 0);
    lines.push(
      '',
      ...table(
        ['TYPE', 'LISTED', ...(ofPackages ? ['OF PACKAGES'] : []), 'RETRIEVED', 'ANALYSED'],
        shown.map((type) => {
          const more = unlisted.get(type.type);
          return [
            typeShown(type.type),
            LISTED[type.listing](type.listed),
            ...(ofPackages ? [String(type.packaged)] : []),
            `${String(type.retrieved)}${more === undefined ? '' : ` (and ${String(more)} not listed)`}`,
            String(type.analysed),
          ];
        }),
      ),
    );
  }
  if (shown.length < types.length) {
    lines.push('', `${count(types.length - shown.length, 'more type has', 'more types have')} no components.`);
  }
  // What nobody can change has lines of its own (decision record 0253).
  const rows = readIssueRows(
    issues.filter((issue) => !(issue.severity === 'info' && IS_NOTE_OF_REACH.has(issue.code))),
  );
  if (rows.length > 0) lines.push('', ...table(['SEVERITY', 'CODE', 'WHAT'], rows));
  lines.push(
    ...duplicateLines(issues),
    ...analysisLines(report),
    ...outOfReachLines(report),
    ...crossCheckLines(report),
    ...descriptionLines(report),
  );
  return lines;
}

/** Codes of the reading that are a note only where they are about a file of an unknown type (decision record 0253). */
const IS_NOTE_OF_REACH: ReadonlySet<string> = new Set(['NOT_RETRIEVED', 'RESOLVE_FAILED']);

/** Codes of the reading that come once for each flow they are about. An org can have hundreds of flows. */
const ONE_PER_FLOW: ReadonlySet<string> = new Set([
  'FLOW_NEWER_VERSION',
  'ACTIVE_FLOW_NOT_RETRIEVED',
  'FLOW_VERSION_UNKNOWN',
]);

type ReadIssue = CoverageReport['issues'][number];

/**
 * The row an issue of the reading shares with others, or undefined for an issue with a row of its own: what is
 * the same for all issues of the row, and what they are counted as.
 *
 * - A code that comes once for each flow has one row for each reason it gives (`details.reason`), and one row
 *   where it gives none: the reasons of `FLOW_VERSION_UNKNOWN` call for different things to do.
 * - `RESOLVE_FAILED` comes once for each file that cannot be read as metadata, and an org can hand out hundreds
 *   of files of a type the Salesforce library does not know. The issues that are counted with the same types and
 *   say the same of the place they name share a row. Where nothing tells the type, only the issues of one top
 *   folder do: nothing else says that the files are of one kind, and the row shows the place of the first only.
 *   A place is a file, a folder or a component, so the row counts issues. An issue that does not say which types
 *   it is counted with has a row of its own: one of a Git source, and one of a snapshot that was taken before
 *   issues said so.
 */
function sharedRow(issue: ReadIssue): { readonly id: string; readonly counted: string } | undefined {
  const { at, reason, types } = issue.details;
  if (ONE_PER_FLOW.has(issue.code)) {
    return { id: JSON.stringify([issue.severity, issue.code, reason ?? null]), counted: 'flows' };
  }
  if (issue.code !== 'RESOLVE_FAILED' || typeof at !== 'string' || !Array.isArray(types)) return undefined;
  if (!issue.message.startsWith(at)) return undefined;
  // The Salesforce library names the place once more in what it says. So the place is taken out wherever it
  // stands, and two messages that differ in nothing else say the same.
  const said = issue.message.split(at).join('');
  const slash = at.indexOf('/');
  const folder = types.length === 0 && slash > 0 ? at.slice(0, slash) : null;
  return { id: JSON.stringify([issue.severity, issue.code, types, folder, said]), counted: 'issues of this kind' };
}

/**
 * The issues of the reading as rows: one for each issue, and one for the issues that share a row, with their
 * number and the first of them. `--json` has every issue. It is exported for its tests.
 */
export function readIssueRows(issues: readonly ReadIssue[]): string[][] {
  const rows: string[][] = [];
  const shared = new Map<string, { row: string[]; count: number; first: string }>();
  for (const issue of issues) {
    const row = [issue.severity, issue.code, issue.message];
    const share = sharedRow(issue);
    const seen = share === undefined ? undefined : shared.get(share.id);
    if (share === undefined || seen === undefined) {
      if (share !== undefined) shared.set(share.id, { row, count: 1, first: issue.message });
      rows.push(row);
    } else {
      seen.count += 1;
      seen.row[2] = `${String(seen.count)} ${share.counted}. The first: ${seen.first}`;
    }
  }
  return rows;
}

/** A component of the issue `COMPONENT_DEFINED_TWICE`, as its details hold it. */
interface Duplicate {
  readonly type: string;
  readonly fullName: string;
  /** The path of the definition that is read, or undefined in the details an earlier version wrote. */
  readonly read: string | undefined;
  readonly paths: readonly string[];
}

const isText = (value: unknown): value is string => typeof value === 'string';

function duplicateOf(value: unknown): Duplicate | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { type, fullName, read, paths } = value as Record<string, unknown>;
  if (!isText(type) || !isText(fullName) || !Array.isArray(paths) || !paths.every(isText)) return undefined;
  return { type, fullName, read: isText(read) ? read : undefined, paths };
}

/**
 * The components that are defined in more than one place, as lines: a sentence, and a table with a row for each
 * definition that says whether it is the one that is read (decision record 0214). `--json` has the same in the
 * details of the issue `COMPONENT_DEFINED_TWICE`. Details that an earlier version wrote do not say which definition
 * is read and hold at most 50 components, and the lines say so. It is exported for its tests.
 */
export function duplicateLines(
  issues: readonly { readonly code: string; readonly details?: Readonly<Record<string, unknown>> }[],
): string[] {
  const details = issues.find((issue) => issue.code === 'COMPONENT_DEFINED_TWICE')?.details;
  const listed = Array.isArray(details?.['components'])
    ? details['components'].flatMap((value) => duplicateOf(value) ?? [])
    : [];
  if (listed.length === 0) return [];
  const total = typeof details?.['count'] === 'number' ? details['count'] : listed.length;
  const marked = listed.every((duplicate) => duplicate.read !== undefined);
  const lines = [
    '',
    marked
      ? `${count(total, 'component is', 'components are')} defined in more than one place. OrgLens reads the definition whose path sorts first, marked "yes":`
      : `${count(total, 'component is', 'components are')} defined in more than one place. An earlier version of OrgLens took this snapshot and did not mark the definition that is read. An analysis of this version reads the first of each:`,
    ...table(
      marked ? ['TYPE', 'NAME', 'READ', 'PATH'] : ['TYPE', 'NAME', 'PATH'],
      listed.flatMap(({ type, fullName, read, paths }) =>
        paths.map((path, index) => [
          index === 0 ? type : '',
          index === 0 ? fullName : '',
          ...(marked ? [path === read ? 'yes' : 'no'] : []),
          path,
        ]),
      ),
    ),
  ];
  if (listed.length < total) {
    lines.push(
      `Only the first ${String(listed.length)} were kept with the snapshot. A new snapshot lists all of them.`,
    );
  }
  return lines;
}

/** At most this many pairs of a list of the cross-check are shown as text. `--json` has all of them. */
const MOST_PAIRS_SHOWN = 20;

/** A list of pairs of the cross-check as lines: a sentence, and a table of the first of them. */
function pairLines(pairs: readonly { readonly from: string; readonly to: string }[], sentence: string): string[] {
  if (pairs.length === 0) return [];
  const shown = pairs.slice(0, MOST_PAIRS_SHOWN);
  const lines = [
    '',
    sentence,
    ...table(
      ['FROM', 'TO'],
      shown.map(({ from, to }) => [from, to]),
    ),
  ];
  if (shown.length < pairs.length) {
    lines.push(`${count(pairs.length - shown.length, 'more pair', 'more pairs')}: --json has all of them.`);
  }
  return lines;
}

/** Numbers with what they count, such as `CustomField 4, Flow 2`. */
const tally = (parts: readonly (readonly [string, number])[]): string =>
  parts.map(([name, number]) => `${name} ${String(number)}`).join(', ');

/**
 * The lines about how the org described and listed its objects for a snapshot of an org (decision records 0085 and
 * 0168). Nothing for a snapshot of a repository. A snapshot that holds no object asked for no description, and says
 * only how the org listed its objects. A snapshot that has not ended, or that failed, may not have got so far, and
 * says nothing of what it lacks.
 */
function descriptionLines(report: CoverageReport): string[] {
  const { snapshot, descriptions } = report;
  const ended = snapshot.status !== 'running' && snapshot.status !== 'failed';
  if (descriptions === null) {
    if (snapshot.kind === 'git' || !ended) return [];
    return [
      '',
      'The org was not asked to describe its objects for this snapshot: an earlier version of OrgLens took it.',
    ];
  }
  const list = descriptions.list === null && !ended ? [] : [listLine(descriptions.list)];
  return ['', ...describedLine(descriptions), ...list];
}

/** The line about how the org described its objects, or none where no object was asked for. */
function describedLine(descriptions: NonNullable<CoverageReport['descriptions']>): string[] {
  const { asked, described, unknown, failed, code } = descriptions;
  if (asked === 0) return [];
  const took = tookLine(descriptions.startedAt, descriptions.readAt);
  if (described === asked) {
    return [
      `Descriptions: the org described ${asked === 1 ? 'the object' : `the ${String(asked)} objects`} the snapshot holds a file of or its flows read. ${took}`,
    ];
  }
  const lacks = [
    ...(unknown === 0 ? [] : [`it does not know ${String(unknown)}`]),
    ...(failed === 0
      ? []
      : [`${unknown === 0 ? 'it ' : ''}gave no description of ${String(failed)} (${code ?? 'no code'})`]),
  ];
  return [
    `Descriptions: the org described ${String(described)} of the ${count(asked, 'object', 'objects')} the snapshot holds a file of or its flows read: ${lacks.join(', and ')}. ${took}`,
  ];
}

/** The line about how the org listed its objects (decision record 0168). */
function listLine(list: NonNullable<CoverageReport['descriptions']>['list']): string {
  if (list === null)
    return 'The org was not asked for the list of its objects: an earlier version of OrgLens took this snapshot.';
  const took = tookLine(list.startedAt, list.readAt);
  if (list.state === 'whole') return `Objects: the org listed ${count(list.objects, 'object', 'objects')}. ${took}`;
  return `Objects: the org gave no list of its objects (${list.code ?? 'no code'}). An object of Salesforce that the snapshot holds no file of is known only where the short lists of OrgLens name it. ${took}`;
}

/** How long a reading took, from two times as `Date.prototype.toISOString` writes them, in seconds. */
function tookLine(startedAt: string, endedAt: string): string {
  const seconds = Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000);
  if (!(seconds >= 1)) return 'It took less than a second.';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `It took ${count(seconds, 'second', 'seconds')}.`;
  return `It took ${count(minutes, 'minute', 'minutes')}${rest === 0 ? '' : ` and ${count(rest, 'second', 'seconds')}`}.`;
}

/**
 * The lines about the cross-check of a snapshot of an org: how the Dependency API of Salesforce was read, and
 * what holding its rows against the analysis found. Nothing for a snapshot of a repository.
 */
function crossCheckLines(report: CoverageReport): string[] {
  const { snapshot, crossCheck } = report;
  if (crossCheck === null) {
    if (snapshot.kind === 'git' || snapshot.status === 'running' || snapshot.status === 'failed') return [];
    return ['', 'The Dependency API of Salesforce was not asked for this snapshot. Its analysis is not cross-checked.'];
  }
  if (crossCheck.state === 'none') {
    return [
      '',
      `Cross-check: the Dependency API of Salesforce gave no answer (${crossCheck.code ?? 'no code'}). Nothing was compared.`,
    ];
  }
  const left = crossCheck.queriesCutOff + crossCheck.queriesFailed;
  const lacks: string[] = [];
  if (left > 0) {
    lacks.push(
      `Rows are missing, or may be: ${count(left, 'query was', 'queries were')} cut off or failed${
        crossCheck.code === null ? '' : ` (${crossCheck.code})`
      }.`,
    );
  }
  if (crossCheck.queriesNotProven > 0) {
    lacks.push(
      `Rows of a component the org did not list may be missing: ${count(crossCheck.queriesNotProven, 'query', 'queries')} near the limit of the API, or that failed, ${crossCheck.queriesNotProven === 1 ? 'was' : 'were'} asked again component by component.`,
    );
  }
  const read = crossCheck.state === 'whole' ? 'No answer shows that a row is missing.' : lacks.join(' ');
  const lines = [
    '',
    `Cross-check: the Dependency API of Salesforce reports ${count(crossCheck.rows, 'row', 'rows')}. ${read}`,
  ];
  const { comparison } = crossCheck;
  if (comparison === null) {
    lines.push(
      report.analysis === null
        ? 'They were not compared: the snapshot is not analysed.'
        : `They were not compared by this version of OrgLens. Compare them with: orglens analyse ${snapshot.source} --snapshot ${String(snapshot.id)}`,
    );
    return lines;
  }
  if (comparison.rowsNotAnalysed > 0) {
    lines.push(
      `${count(comparison.rowsNotAnalysed, 'row is', 'rows are')} from a component of a type whose rows this version does not compare: ${tally(comparison.notAnalysed.map(({ type, rows }) => [type, rows]))}.`,
    );
  }
  if (comparison.rowsNotMatched > 0) {
    lines.push(
      `${count(comparison.rowsNotMatched, 'row names', 'rows name')} a component the org did not list, and ${comparison.rowsNotMatched === 1 ? 'is' : 'are'} not compared.`,
    );
  }
  // The components of an analysed type that rows are from and that the org did not list: the snapshot holds none of
  // them, and an answer names those that refer to what it is about (decision record 0226).
  if (comparison.notListed.length > 0) {
    const components = comparison.notListed.reduce((sum, one) => sum + one.components, 0);
    const rows = comparison.notListed.reduce((sum, one) => sum + one.rows, 0);
    const cutOff = comparison.notListed.filter((one) => !one.whole).map((one) => one.type);
    lines.push(
      `${count(rows, 'of them is', 'of them are')} from ${count(components, 'component', 'components')} of an analysed type that the org did not list, which the snapshot does not hold: ${tally(comparison.notListed.map((one) => [one.type, one.components]))}. An answer about a component that one of them refers to names it.${
        cutOff.length === 0
          ? ''
          : ` Salesforce may report more of them of ${cutOff.length === 1 ? 'the type' : 'the types'} ${cutOff.join(', ')}: the reading does not show that it read every row of such components.`
      }`,
    );
  }
  if (comparison.rowsNotHeld > 0) {
    lines.push(
      `${count(comparison.rowsNotHeld, 'row is', 'rows are')} from a component the snapshot does not hold or that was not analysed, and ${comparison.rowsNotHeld === 1 ? 'is' : 'are'} not compared.`,
    );
  }
  if (comparison.rowsOtherVersion > 0) {
    lines.push(
      `${count(comparison.rowsOtherVersion, 'row is', 'rows are')} from a version of a flow that the snapshot does not hold, such as a draft, and ${comparison.rowsOtherVersion === 1 ? 'is' : 'are'} not compared.`,
    );
  }
  const missed = comparison.missed.length;
  const notRead = comparison.notRead.length;
  const throughComponent = comparison.throughComponent.length;
  const throughBundle = comparison.throughBundle.length;
  const noMetadata = comparison.noMetadata.length;
  const throughLookup = comparison.throughLookup.length;
  const byApplication = comparison.byApplication.length;
  const ofAggregate = comparison.ofAggregate.length;
  const polymorphic = comparison.polymorphic.length;
  const recordPage = comparison.recordPage.length;
  const notFollowed = comparison.notFollowed.length;
  // A pair missed from a type an answer reads only in part is a warning of the analysis, and not an error (decision
  // records 0100 and 0101). The issue says which.
  const warned = new Set(
    report.issues
      .filter(
        (issue) => issue.stage === 'analysis' && issue.code === 'REFERENCE_MISSED' && issue.severity === 'warning',
      )
      .map(({ details }) => JSON.stringify([details['from'], details['to']])),
  );
  const isWarned = ({ from, to }: { readonly from: string; readonly to: string }): boolean =>
    warned.has(JSON.stringify([from, to]));
  const missedErrors = comparison.missed.filter((pair) => !isWarned(pair));
  const missedWarnings = comparison.missed.filter(isWarned);
  // A row that is missing, or that names a component the org did not list, can be the row of such a pair.
  const unseen = crossCheck.state !== 'whole' || comparison.rowsNotMatched > 0;
  const one = comparison.onlyOrgLens.length === 1;
  const besides = [
    `missed ${String(missed)}`,
    ...(notRead > 0 ? [`does not read ${String(notRead)}`] : []),
    ...(throughComponent > 0
      ? [
          `has ${String(throughComponent)} from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes`,
        ]
      : []),
    ...(throughBundle > 0
      ? [`has ${String(throughBundle)} from an Aura component through the components it holds, extends or names`]
      : []),
    ...(noMetadata > 0
      ? [`gives nothing on purpose for ${String(noMetadata)} to an object that holds no metadata`]
      : []),
    ...(throughLookup > 0
      ? [`has ${String(throughLookup)} from a flow through a lookup field that leads to the object`]
      : []),
    ...(byApplication > 0
      ? [`has ${String(byApplication)} from an object to a page through an application that assigns it`]
      : []),
    ...(ofAggregate > 0
      ? [
          `counts apart ${String(ofAggregate)} to a field of the object of an aggregate query, which the code does not read`,
        ]
      : []),
    ...(polymorphic > 0
      ? [`counts apart ${String(polymorphic)} from a flow to an object that a lookup of several objects can lead to`]
      : []),
    ...(recordPage > 0 ? [`counts apart ${String(recordPage)} from a knowledge article type to its record page`] : []),
    ...(notFollowed > 0
      ? [`counts apart ${String(notFollowed)} to an object behind a relationship that it did not follow`]
      : []),
  ];
  const last = besides.pop() ?? '';
  lines.push(
    comparison.rowsCompared === 0
      ? 'No row was compared.'
      : `${count(comparison.rowsCompared, 'row was', 'rows were')} compared. ${comparison.rowsCompared === 1 ? 'It is' : 'They are'} ${count(comparison.pairs, 'pair', 'pairs')} of components: the analysis has ${String(comparison.agreed)} of them, has ${String(comparison.coveredByPart)} as a reference to a part of the object Salesforce names, ${besides.length > 0 ? `${besides.join(', ')}, and ${last}` : `and ${last}`}.`,
  );
  lines.push(
    ...pairLines(
      missedErrors,
      missedErrors.length === 1
        ? 'Salesforce reports this reference, and the analysis has none. It is an error of the analysis:'
        : 'Salesforce reports these references, and the analysis has none. Each is an error of the analysis:',
    ),
    ...pairLines(
      missedWarnings,
      missedWarnings.length === 1
        ? 'Salesforce reports this reference, and the analysis has none. It is from a type that an answer reads only in part, and is a warning of the analysis:'
        : 'Salesforce reports these references, and the analysis has none. They are from types that an answer reads only in part, and each is a warning of the analysis:',
    ),
    ...pairLines(
      comparison.notRead,
      notRead === 1
        ? 'Salesforce reports this reference, which an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds. This version does not read such an expression, and it is no error:'
        : 'Salesforce reports these references, which expressions of Visualforce pages, Visualforce components or Aura components name, or of Visualforce components that email templates hold. This version does not read such expressions, and they are no error:',
    ),
    ...pairLines(
      comparison.throughComponent,
      throughComponent === 1
        ? 'Salesforce reports this reference from an email template, a page or a Visualforce component to what a Visualforce component it holds or a page it includes refers to, also through others, or to what a class such a component or page names refers to. The analysis has each step on the way, and it is no error:'
        : 'Salesforce reports these references from email templates, pages or Visualforce components to what Visualforce components they hold or pages they include refer to, also through others, or to what classes such components or pages name refer to. The analysis has each step on the way, and they are no error:',
    ),
    ...pairLines(
      comparison.throughBundle,
      throughBundle === 1
        ? 'Salesforce reports this reference from an Aura component to a component that the components it holds, extends or names refer to, also through others. The analysis has each step on the way, and it is no error:'
        : 'Salesforce reports these references from Aura components to components that the components they hold, extend or name refer to, also through others. The analysis has each step on the way, and they are no error:',
    ),
    ...pairLines(
      comparison.noMetadata,
      noMetadata === 1
        ? 'Salesforce reports this reference to a type of Apex that it names as an object and that holds no metadata, such as the rows of a query with an aggregate function. The analysis gives nothing for such a type on purpose, and it is no error:'
        : 'Salesforce reports these references to a type of Apex that it names as an object and that holds no metadata, such as the rows of a query with an aggregate function. The analysis gives nothing for such a type on purpose, and they are no error:',
    ),
    ...pairLines(
      comparison.throughLookup,
      throughLookup === 1
        ? 'Salesforce reports this reference from a flow to an object. The flow names a lookup field that leads to the object, and no field or other part of it. The analysis has the reference to the field, which refers to the object, and it is no error:'
        : 'Salesforce reports these references from flows to objects. Each flow names a lookup field that leads to the object, and no field or other part of it. The analysis has the references to the fields, which refer to the objects, and they are no error:',
    ),
    ...pairLines(
      comparison.byApplication,
      byApplication === 1
        ? 'Salesforce reports this reference from an object to a page, which an application assigns to the object. The analysis has the references from the application to both, and it is no error:'
        : 'Salesforce reports these references from objects to pages, which applications assign to the objects. The analysis has the references from the applications to both, and they are no error:',
    ),
    ...pairLines(
      comparison.ofAggregate,
      ofAggregate === 1
        ? 'Salesforce reports this reference to a field of the object of a query with an aggregate function. The code reads a field of the same name through a lookup of that object in a query, and not this field, and it is no error:'
        : 'Salesforce reports these references to fields of the objects of queries with an aggregate function. The code reads a field of the same name through a lookup of that object in a query, and not the field, and they are no error:',
    ),
    ...pairLines(
      comparison.polymorphic,
      polymorphic === 1
        ? 'Salesforce reports this reference from a flow to an object. The flow uses a lookup field that can lead to records of several objects, this one among them, and no file of the flow names the object. Salesforce reports one of those objects, and it is no error:'
        : 'Salesforce reports these references from flows to objects. Each flow uses a lookup field that can lead to records of several objects, this one among them, and no file of the flow names the object. Salesforce reports one of those objects, and they are no error:',
    ),
    ...pairLines(
      comparison.recordPage,
      recordPage === 1
        ? 'Salesforce reports this reference from a knowledge article type to a Lightning page whose file says that it is the record page of the object. No file of the snapshot assigns the page, and it is no error:'
        : 'Salesforce reports these references from knowledge article types to Lightning pages whose files say that they are the record pages of the objects. No file of the snapshot assigns the pages, and they are no error:',
    ),
    ...pairLines(
      comparison.notFollowed,
      notFollowed === 1
        ? 'Salesforce reports this reference from a class or a trigger to an object. The code goes through a relationship that the analysis did not follow, since it does not know which object the relationship leads to, and a warning says so. The object can be the one at its end, so it is a warning of the analysis and no error:'
        : 'Salesforce reports these references from classes or triggers to objects. The code goes through a relationship that the analysis did not follow, since it does not know which object the relationship leads to, and a warning says so. The object can be the one at its end, so each is a warning of the analysis and no error:',
    ),
    ...pairLines(
      comparison.onlyOrgLens,
      `The analysis has ${count(comparison.onlyOrgLens.length, 'reference', 'references')} of a kind Salesforce reports, without a row${unseen ? ' that was compared' : ''}. Either the analysis is wrong there, or the API left ${one ? 'it' : 'them'} out${unseen ? `, or ${one ? 'its row is' : 'their rows are'} among those that are missing or not compared` : ''}:`,
    ),
  );
  const notReported = comparison.notReported.reduce((sum, { pairs }) => sum + pairs, 0);
  if (notReported > 0) {
    lines.push(
      '',
      `The analysis has ${count(notReported, 'more reference', 'more references')} of kinds the API does not report: ${tally(comparison.notReported.map(({ reason, pairs }) => [reason, pairs]))}.`,
    );
  }
  return lines;
}

/** The exit code for a snapshot: `partial` if something was not read, or if something was not analysed. */
const exitOf = (report: CoverageReport): typeof EXIT.ok | typeof EXIT.partial =>
  report.snapshot.status === 'complete' && report.analysis?.complete !== false ? EXIT.ok : EXIT.partial;

/**
 * A type as a table names it. The component that holds the custom labels and a label are two types whose names
 * differ by a letter, and both have a line: the line of the one that holds them says what it is. A repository can
 * keep it in more files than one, so the words do not speak of a file.
 */
const typeShown = (type: string): string => (type === 'CustomLabels' ? 'CustomLabels (holds the labels)' : type);

/** How many components a source listed, with what is to be known about the number. */
const LISTED: Readonly<Record<CoverageReport['types'][number]['listing'], (listed: number) => string>> = {
  ok: (listed) => String(listed),
  failed: (listed) => `${String(listed)} (listing failed)`,
  unlistable: () => 'not listed',
  excluded: () => 'left out',
};

/**
 * At most one line about the listing in this many milliseconds, one about the Dependency API and one about the
 * descriptions of objects. An org is asked hundreds of times.
 */
const PROGRESS_LINE_EVERY_MS = 5_000;

/** Turns what the engine tells about a snapshot of an org into lines. */
function progressLines(source: string, write: (line: string) => void): (event: SnapshotProgress) => void {
  let listingSaid = 0;
  let crossCheckSaid = 0;
  let describeSaid = 0;
  let describeTotal = 0;
  return (event) => {
    if (event.step === 'connected') {
      write(`Logged in to the org of "${source}". It is read with API version ${event.apiVersion}.`);
    } else if (event.step === 'listing') {
      if (Date.now() - listingSaid < PROGRESS_LINE_EVERY_MS) return;
      listingSaid = Date.now();
      write(
        `Asking the org what it holds: ${String(event.done)} of ${count(event.total, 'request', 'requests')} answered.`,
      );
    } else if (event.step === 'planned') {
      write(
        event.refreshes === null
          ? `Snapshot #${String(event.snapshot)}: the org lists ${count(event.components, 'component', 'components')}. They are retrieved in ${count(event.chunks, 'chunk', 'chunks')}.`
          : `Snapshot #${String(event.snapshot)} refreshes snapshot #${String(event.refreshes)}: the org lists ${count(event.components, 'component', 'components')}, of which ${count(event.takenOver, 'is', 'are')} taken over unchanged. ${event.chunks === 0 ? 'No chunk is left to retrieve.' : `The others are retrieved in ${count(event.chunks, 'chunk', 'chunks')}.`}`,
      );
    } else if (event.step === 'resumed') {
      write(
        `Snapshot #${String(event.snapshot)} was interrupted and is continued: ${String(event.done)} of ${count(event.chunks, 'chunk is', 'chunks are')} stored.`,
      );
    } else if (event.step === 'retrieved') {
      write(
        `Snapshot #${String(event.snapshot)}: ${String(event.done)} of ${count(event.chunks, 'chunk is', 'chunks are')} stored.`,
      );
    } else if (event.step === 'access') {
      // The translations are retrieved again after the four types, in retrieves of their own (decision record 0161).
      const what = [
        ...(event.components === 0
          ? []
          : [count(event.components, 'profile, permission set or group', 'profiles, permission sets and groups')]),
        ...(event.translations === 0 ? [] : [count(event.translations, 'translation', 'translations')]),
      ].join(' and ');
      const asked = event.components + event.translations;
      const does =
        event.components === 0
          ? asked === 1
            ? 'translates'
            : 'translate'
          : event.translations === 0
            ? 'can give access to'
            : 'can give access to or translate';
      // The settings of profiles after them, with the profiles (decision record 0178).
      const settings =
        event.settings === 0 ? '' : count(event.settings, 'setting of a profile', 'settings of profiles');
      write(
        asked === 0
          ? `Snapshot #${String(event.snapshot)}: every chunk is stored. Retrieving ${settings} again, with the profiles.`
          : `Snapshot #${String(event.snapshot)}: every chunk is stored. Retrieving ${what} again, with ${count(event.granted, 'component', 'components')} ${asked === 1 ? 'it' : 'they'} ${does}${settings === '' ? '' : `, and ${settings} with the profiles`}.`,
      );
    } else if (event.step === 'flow-versions') {
      write(
        `Snapshot #${String(event.snapshot)}: every chunk is stored. Asking for the active version of ${count(event.flows, 'flow', 'flows')} whose latest version is not active.`,
      );
    } else if (event.step === 'cross-checking') {
      if (event.requests === 0) {
        write(
          event.again === true
            ? `Snapshot #${String(event.snapshot)}: the reading of the Dependency API stopped where the org could not be reached or did not answer in time. Asking it again.`
            : `Snapshot #${String(event.snapshot)}: every chunk is done. Asking the Dependency API of Salesforce which references it knows.`,
        );
        // A small org is done with one request. The first line about how far it is comes after a while.
        crossCheckSaid = Date.now();
      } else if (Date.now() - crossCheckSaid >= PROGRESS_LINE_EVERY_MS) {
        crossCheckSaid = Date.now();
        write(
          `Snapshot #${String(event.snapshot)}: the Dependency API gave ${count(event.rows, 'row', 'rows')} so far, in ${count(event.requests, 'request', 'requests')}.`,
        );
      }
    } else if (event.step === 'describing') {
      const more = event.total - describeTotal;
      describeTotal = event.total;
      if (event.done > 0 && more > 0) {
        // The org gave the list of its objects only when it was asked again, after the descriptions (decision record
        // 0211).
        write(
          `Snapshot #${String(event.snapshot)}: the org gave the list of its objects when asked again. Asking it to describe ${more === 1 ? 'the object' : `the ${String(more)} objects`} its flows read too.`,
        );
        describeSaid = Date.now();
      } else if (event.done === 0) {
        // A snapshot that holds no object asks nothing.
        if (event.total > 0) {
          write(
            `Snapshot #${String(event.snapshot)}: asking the org to describe ${event.total === 1 ? 'the object' : `the ${String(event.total)} objects`} the snapshot holds a file of or its flows read.`,
          );
        }
        describeSaid = Date.now();
      } else if (Date.now() - describeSaid >= PROGRESS_LINE_EVERY_MS) {
        describeSaid = Date.now();
        write(
          `Snapshot #${String(event.snapshot)}: ${String(event.done)} of ${count(event.total, 'object is', 'objects are')} described.`,
        );
      }
    } else {
      write(`Snapshot #${String(event.snapshot)}: its files are stored. Analysing them.`);
    }
  };
}

const SNAPSHOT_VERDICT: Readonly<Record<CoverageReport['snapshot']['status'], string>> = {
  complete: 'is complete:',
  partial: 'is partial, something is missing:',
  running: 'has not ended:',
  failed: 'failed:',
};

/**
 * True for a snapshot of an org that is complete and lacks something of a type outside the logic tier, by which
 * it is not judged. The warnings of its reading say what, and `outOfReach` the files of unknown types.
 */
const lacksOtherTypes = (report: CoverageReport): boolean =>
  report.snapshot.status === 'complete' && (report.outOfReach.unknownTypes.length > 0 || warnsOfOtherTypes(report));

/** What says what is missing of other types: warnings, the lines about unknown types (decision record 0253), or both. */
const whereItSays = (report: CoverageReport): string =>
  [
    ...(warnsOfOtherTypes(report) ? ['warnings'] : []),
    ...(report.outOfReach.unknownTypes.length > 0 ? ['lines'] : []),
  ].join(' and the ');

/** Whether a warning of the reading says that something of a type outside the logic tier is missing. */
const warnsOfOtherTypes = (report: CoverageReport): boolean =>
  report.issues.some(
    (issue) => issue.stage === 'read' && issue.severity === 'warning' && issue.details['tier'] === 'other',
  );

/**
 * True for a snapshot of an org that lacks components of a managed package installed in it, which make no
 * snapshot partial (decision record 0076). The warnings of its reading say which.
 */
const lacksOfPackages = (report: CoverageReport): boolean =>
  report.issues.some(
    (issue) =>
      issue.stage === 'read' &&
      issue.code === 'NOT_RETRIEVED' &&
      issue.severity === 'warning' &&
      issue.details['ofPackages'] === true,
  );

/** What a snapshot is called. One that lacks something outside the logic tier is called complete for that tier. */
const verdictOf = (report: CoverageReport): string =>
  lacksOtherTypes(report) ? 'is complete for the logic tier:' : SNAPSHOT_VERDICT[report.snapshot.status];

export async function snapshot(
  context: Context,
  source: string,
  options: {
    restart?: boolean | undefined;
    full?: boolean | undefined;
    crossCheck?: boolean | undefined;
    ref?: string | undefined;
  } = {},
): Promise<Outcome> {
  if (options.ref?.trim() === '') {
    throw new UsageError(
      '--ref names a branch, tag or commit, and is empty here.',
      `Such as: orglens snapshot ${source} --ref main`,
    );
  }
  const workspace = await workspaceOf(context);
  const report = await workspace
    .snapshot(source, {
      restart: options.restart,
      full: options.full,
      crossCheck: options.crossCheck,
      ref: options.ref,
      onProgress: progressLines(source, context.progress),
    })
    .catch((error: unknown) => {
      // `orglens snapshot list` is easily typed for `orglens snapshots list`.
      if (source !== 'list' || !(error instanceof EngineError) || error.code !== 'SOURCE_NOT_FOUND') throw error;
      throw new EngineError(error.code, error.message, {
        hint: 'To list the snapshots that were taken, run: orglens snapshots list',
        details: error.details ?? {},
        cause: error,
      });
    });
  const headline = `Snapshot #${String(report.snapshot.id)} of "${source}" ${verdictOf(report)}`;
  return {
    data: report,
    lines: report.unchanged
      ? [
          // No snapshot was taken: the latest one holds what the source holds, and was analysed again (decision
          // record 0215).
          `Nothing changed since snapshot #${String(report.snapshot.id)}: the source holds the same commit, files and issues, so no new snapshot was taken. Snapshot #${String(report.snapshot.id)} was analysed again. --full takes a new one.`,
          ...coverageLines(report, headline),
        ]
      : coverageLines(report, headline),
    exitCode: exitOf(report),
  };
}

/** The value of `--snapshot`: the number of a snapshot. */
function snapshotNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^[1-9][0-9]{0,14}$/.test(value)) {
    throw new UsageError(`--snapshot takes the number of a snapshot, and "${value}" is not one.`);
  }
  return Number(value);
}

export async function analyse(
  context: Context,
  source: string,
  options: { snapshot?: string | undefined },
): Promise<Outcome> {
  const id = snapshotNumber(options.snapshot);
  const workspace = await workspaceOf(context);
  const report = await workspace.analyse(source, { snapshot: id });
  return {
    data: report,
    lines: coverageLines(
      report,
      `Snapshot #${String(report.snapshot.id)} of "${source}" was analysed from the files it holds. It ${verdictOf(report)}`,
    ),
    exitCode: exitOf(report),
  };
}

export async function coverage(
  context: Context,
  source: string,
  options: { snapshot?: string | undefined },
): Promise<Outcome> {
  const id = snapshotNumber(options.snapshot);
  const workspace = await workspaceOf(context);
  const report = await workspace.coverage(source, { snapshot: id });
  const { finishedAt, startedAt } = report.snapshot;
  return {
    data: report,
    lines: coverageLines(
      report,
      `Snapshot #${String(report.snapshot.id)} of "${source}", ${finishedAt === null ? `started ${startedAt}` : `taken ${finishedAt}`}, ${verdictOf(report)}`,
    ),
  };
}

export async function doctorCommand(context: Context): Promise<Outcome> {
  const report = await doctor(locator(context));
  const failed = report.checks.filter((check) => check.status === 'failed').length;
  const warnings = report.checks.filter((check) => check.status === 'warning').length;
  const verdict =
    failed > 0
      ? `${String(failed)} ${failed === 1 ? 'check' : 'checks'} failed.`
      : warnings > 0
        ? `OrgLens can run here. ${String(warnings)} ${warnings === 1 ? 'check deserves' : 'checks deserve'} a look.`
        : 'OrgLens can run here.';
  return {
    data: report,
    lines: [
      `OrgLens engine ${report.engineVersion}`,
      '',
      ...table(
        ['STATUS', 'CHECK', 'FINDING'],
        report.checks.map((check) => [check.status, check.id, check.summary]),
      ),
      '',
      verdict,
    ],
    exitCode: report.ok ? EXIT.ok : EXIT.failure,
  };
}

/** The options of `impact`, as the argument parser delivers them. */
export interface ImpactCommandOptions {
  readonly source?: string | undefined;
  readonly snapshot?: string | undefined;
  readonly depth?: string | undefined;
  readonly minConfidence?: ConfidenceTier | undefined;
  readonly outgoing?: boolean | undefined;
  readonly packages?: boolean | undefined;
  readonly limit?: string | undefined;
  /** False with `--no-calls`. */
  readonly calls?: boolean | undefined;
  /** The commit the changes start from, without a component (decision record 0120). */
  readonly base?: string | undefined;
  /** The commit the changes lead to. */
  readonly head?: string | undefined;
  /** The source each change is asked about in where its latest snapshot holds it. */
  readonly in?: string | undefined;
  /** The file the answer about the changes is written to as Markdown (decision record 0121). */
  readonly markdown?: string | undefined;
  /** The change each result is judged on: `delete`, or `type:<type>` (decision record 0122). */
  readonly change?: string | undefined;
  /** The verdict from which on the command ends with `3`: `refused`, `breaks` or `unknown` (decision record 0123). */
  readonly failOn?: Exclude<Verdict, 'reached'> | undefined;
}

/** The value of `--change`: `delete`, or `type:` and the data type a field is to be changed to. */
function changeOption(value: string | undefined): ImpactChange | undefined {
  if (value === undefined) return undefined;
  if (value === 'delete') return { kind: 'delete' };
  const type = /^type:([A-Za-z]+)$/.exec(value);
  if (type?.[1] !== undefined) return { kind: 'type', to: type[1] };
  throw new UsageError(
    `--change takes delete or type:<type>, and "${value}" is neither.`,
    'Such as: --change delete, or --change type:Text for a field whose data type is to be changed.',
  );
}

/** What a change does, as a sentence of an answer names it. */
function changeText(change: NonNullable<ImpactReport['change']>): string {
  if (change.kind === 'delete') return 'the delete';
  return `the change of its type${change.from === null || change.from === undefined ? '' : ` from ${change.from}`} to ${change.to}`;
}

/**
 * The sentence that counts verdicts: `first` for those Salesforce refuses the change because of, or `none` where there
 * are none, and after it the others, of which `what` is the change.
 */
function verdictSentence(
  verdicts: Readonly<Record<Verdict, number>>,
  first: string,
  none: string,
  what: string,
): string {
  const parts = [
    ...(verdicts.breaks > 0 ? [`${String(verdicts.breaks)} ${verdicts.breaks === 1 ? 'breaks' : 'break'}`] : []),
    ...(verdicts.reached > 0 ? [`${String(verdicts.reached)} still ${verdicts.reached === 1 ? 'works' : 'work'}`] : []),
    ...(verdicts.unknown > 0 ? [`of ${String(verdicts.unknown)} no rule says what ${what} does`] : []),
  ];
  const opening = verdicts.refused > 0 ? first : none;
  const last = parts.pop();
  if (last === undefined) return opening;
  const rest =
    parts.length === 0
      ? last
      : parts.length === 1
        ? `${parts.join('')} and ${last}`
        : `${parts.join(', ')}, and ${last}`;
  return `${opening} ${rest.charAt(0).toUpperCase()}${rest.slice(1)}.`;
}

/**
 * The sentences that count the verdicts of an answer about a change (decision record 0122), or none for an answer
 * without a change or without results.
 */
function verdictLines(report: ImpactReport): string[] {
  const { change, verdicts } = report;
  if (change === null || verdicts === null) return [];
  if (VERDICTS.every((verdict) => verdicts[verdict] === 0)) return [];
  const what = changeText(change);
  return [
    verdictSentence(
      verdicts,
      `Salesforce refuses ${what} because of ${String(verdicts.refused)} of them.`,
      `No rule says that Salesforce refuses ${what} because of one of them.`,
      what,
    ),
  ];
}

/** The verdicts of `--fail-on` and the stronger ones, which end a command with `3` (decision record 0123). */
const failingVerdicts = (failOn: Exclude<Verdict, 'reached'>): Verdict[] =>
  VERDICTS.slice(0, VERDICTS.indexOf(failOn) + 1);

/** How many results have a verdict that `--fail-on` ends a command for. */
const breaching = (verdicts: Readonly<Record<Verdict, number>> | null, failOn: Exclude<Verdict, 'reached'>): number =>
  verdicts === null ? 0 : failingVerdicts(failOn).reduce((sum, verdict) => sum + verdicts[verdict], 0);

/** The sentence that says whether the gate of `--fail-on` holds. */
function gateLine(failOn: Exclude<Verdict, 'reached'>, breached: number): string {
  const listed = failingVerdicts(failOn);
  const last = listed.pop() ?? failOn;
  const named = listed.length === 0 ? last : `${listed.join(', ')} or ${last}`;
  return breached === 0
    ? `--fail-on ${failOn}: no result has the verdict ${named}.`
    : `--fail-on ${failOn}: ${count(breached, 'result has', 'results have')} the verdict ${named}, so the command ends with 3.`;
}

/** Results listed by their verdict, the strongest first, and otherwise in the order they come in (decision record 0122). */
function byVerdict<T extends { readonly verdict: Verdict | null }>(results: readonly T[]): T[] {
  const rank = (verdict: Verdict | null): number => (verdict === null ? VERDICTS.length : VERDICTS.indexOf(verdict));
  return results
    .map((result, at) => ({ result, at }))
    .sort((a, b) => rank(a.result.verdict) - rank(b.result.verdict) || a.at - b.at)
    .map(({ result }) => result);
}

/** The verdicts of an answer about a change in a cell of a table: each that a result has, with its number. */
function verdictsCell(answer: ImpactReport | null): string {
  const verdicts = answer?.verdicts ?? null;
  if (verdicts === null) return '-';
  const given = VERDICTS.filter((verdict) => verdicts[verdict] > 0);
  return given.length === 0 ? 'none' : given.map((verdict) => `${String(verdicts[verdict])} ${verdict}`).join(', ');
}

/** The value of `--depth`, `--limit` or `--keep`: a whole number from 1. */
function wholeNumber(option: '--depth' | '--limit' | '--keep', value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^[1-9][0-9]{0,8}$/.test(value)) {
    throw new UsageError(`${option} takes a whole number from 1, and "${value}" is not one.`);
  }
  return Number(value);
}

/** The source a question is about: the one that was named, or the only one the workspace declares. */
function onlySource(named: string | undefined, declared: readonly SourceDeclaration[]): string {
  if (named !== undefined) return named;
  const [first, second] = declared;
  if (first === undefined) {
    throw new UsageError('The workspace declares no source.', 'Declare one with: orglens source add');
  }
  if (second !== undefined) {
    throw new UsageError(
      `The workspace declares ${String(declared.length)} sources. Say which one is meant with --source <name>.`,
      `The sources: ${declared.map((source) => source.name).join(', ')}`,
    );
  }
  return first.name;
}

/** Where a reference stands, as editors take it: the file and the line. */
const place = (step: { readonly file: string | null; readonly line: number | null }): string =>
  step.file === null ? 'no place' : `${step.file}${step.line === null ? '' : `:${String(step.line)}`}`;

/** What is not read of each type an answer reads in part, as the line below the table of an answer says it. */
const NOT_READ: ReadonlyMap<string, string> = new Map([
  ['ApexComponent', 'Of a Visualforce component, the merge fields and every element after the first are not read.'],
  ['ApexPage', 'Of a Visualforce page, the merge fields and every element after the first are not read.'],
  [
    'AuraDefinitionBundle',
    'Of an Aura component, the expressions but for its labels and most texts of its JavaScript are not read.',
  ],
  [
    'LightningComponentBundle',
    'Of a Lightning web component, the texts of its JavaScript, the expressions of its templates and the file of metadata of its bundle are not read.',
  ],
]);

/** How many components whose code Salesforce hides an answer counts. */
const hiddenCodeIn = (gaps: ImpactGaps): number => gaps.hiddenCode.reduce((sum, one) => sum + one.components, 0);

/** The sentences that say why an answer is not complete, each without its full stop. */
function gapReasons(gaps: ImpactGaps): string[] {
  const reasons: string[] = [];
  const notRead = gaps.notAnalysed.filter((gap) => !gap.readInPart).length;
  const inPart = gaps.notAnalysed.length - notRead;
  if (notRead > 0) reasons.push(`${count(notRead, 'type is', 'types are')} not analysed yet`);
  // What is not read of a type that is read in part can name what the answer is about (decision record 0101).
  if (inPart > 0) reasons.push(`${count(inPart, 'type is', 'types are')} read only in part`);
  const partial = gaps.partial.filter((gap) => !gap.readInPart).length;
  if (partial > 0) reasons.push(`the snapshot holds ${count(partial, 'analysed type', 'analysed types')} only in part`);
  if (gaps.partial.length > partial) {
    reasons.push(
      `the snapshot lacks components of ${count(gaps.partial.length - partial, 'type read in part', 'types read in part')}`,
    );
  }
  if (gaps.readErrors > 0) {
    reasons.push(
      `${count(gaps.readErrors, 'error of the reading names', 'errors of the reading name')} no type, so what is missing may be of an analysed type`,
    );
  }
  // The errors are those of the whole analysis, the warnings only those that bear on the answer (decision record
  // 0074).
  if (gaps.analysisErrors > 0) reasons.push(`the analysis had ${count(gaps.analysisErrors, 'error', 'errors')}`);
  if (gaps.analysisWarnings > 0) {
    const bear = gaps.analysisWarnings === 1 ? 'bears' : 'bear';
    reasons.push(
      gaps.analysisErrors > 0
        ? `${String(gaps.analysisWarnings)} of its warnings ${bear} on the answer`
        : `${count(gaps.analysisWarnings, 'warning', 'warnings')} of the analysis ${bear} on the answer`,
    );
  }
  // Nothing can be corrected for code that Salesforce hides, so it is none of the warnings (decision record 0253).
  const hidden = hiddenCodeIn(gaps);
  if (hidden > 0) {
    reasons.push(
      `Salesforce hides the code or a file of ${count(hidden, 'component', 'components')} of managed packages`,
    );
  }
  if (gaps.notHeld > 0) {
    reasons.push(
      `the snapshot does not hold ${count(gaps.notHeld, 'component', 'components')} of the answer, so what ${gaps.notHeld === 1 ? 'it refers' : 'they refer'} to is not known`,
    );
  }
  // Components the org did not list, which only the Dependency API of Salesforce names (decision record 0226).
  const notListed = notListedByComponent(gaps.notListed).length;
  if (notListed > 0) {
    reasons.push(
      `Salesforce reports ${count(notListed, 'component', 'components')} that the org did not list and that ${notListed === 1 ? 'refers' : 'refer'} to a component of the answer`,
    );
  }
  if (gaps.notListedCutOff.length > 0) {
    reasons.push(
      notListed > 0
        ? 'it may report more of them'
        : `Salesforce may report components of ${count(gaps.notListedCutOff.length, 'type', 'types')} that the org did not list and that refer to a component of the answer`,
    );
  }
  return reasons;
}

/** At most this many components the org did not list are shown as text below an answer. `--json` has all of them. */
const MOST_NOT_LISTED_SHOWN = 50;

/**
 * The components the org did not list that an answer names, each once with what it refers to: an answer holds a pair
 * for each component of it that such a component refers to, sorted by type, name and target.
 */
function notListedByComponent(
  pairs: ImpactGaps['notListed'],
): { readonly type: string; readonly name: string; readonly refersTo: readonly string[] }[] {
  const components = new Map<string, { type: string; name: string; refersTo: string[] }>();
  for (const { type, name, refersTo } of pairs) {
    const id = JSON.stringify([type, name]);
    const one = components.get(id) ?? { type, name, refersTo: [] };
    one.refersTo.push(refersTo);
    components.set(id, one);
  }
  return [...components.values()];
}

/** What the text calls the parts of a component that an answer lists beside it, by the type of the component. */
const PARTS: ReadonlyMap<string, readonly [one: string, many: string]> = new Map([
  ['Flow', ['element', 'elements']],
  ['ApexClass', ['member', 'members']],
  ['ApexTrigger', ['member', 'members']],
]);

/**
 * How many results there are of each type, by the name of the type: "2 ApexClass with 3 members, 1 Layout". The
 * members of a class and the elements of a flow are counted apart from it, so that the numbers add up to the results.
 */
function byType(results: readonly ImpactReport['results'][number][]): string {
  const types = new Map<string, { whole: number; parts: number }>();
  for (const { type, key } of results) {
    const counted = types.get(type) ?? { whole: 0, parts: 0 };
    if (PARTS.has(type) && key.includes('#')) counted.parts += 1;
    else counted.whole += 1;
    types.set(type, counted);
  }
  return [...types]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([type, { whole, parts }]) => {
      const names = PARTS.get(type);
      if (names === undefined || parts === 0) return `${String(whole)} ${type}`;
      const ofParts = count(parts, ...names);
      return whole === 0 ? `${ofParts} of ${type}` : `${String(whole)} ${type} with ${ofParts}`;
    })
    .join(', ');
}

/** The table of the results of an answer that the text shows, with the reference each is found by. */
function resultsTable(shown: readonly ImpactReport['results'][number][], incoming: boolean): string[] {
  // The package of a result is shown where one the table shows is of a package, and whether it is a test where one is.
  const tests = shown.some((result) => result.test);
  const ofPackages = shown.some((result) => result.package !== null);
  // With a change, each result has its verdict, and the table lists them by it (decision record 0122).
  const judged = shown.some((result) => result.verdict !== null);
  return table(
    [
      ...(judged ? ['VERDICT'] : []),
      'DEPTH',
      'COMPONENT',
      ...(tests ? ['TEST'] : []),
      ...(ofPackages ? ['PACKAGE'] : []),
      'CONFIDENCE',
      'KIND',
      incoming ? 'REFERS TO' : 'REFERRED TO BY',
      'WHERE',
    ],
    // The reference a result is found by: it stands in the result itself, or names it.
    shown.map(({ depth, key, test, confidence, reference, package: of, verdict }) => [
      ...(judged ? [verdict ?? 'none'] : []),
      String(depth),
      key,
      ...(tests ? [test ? 'yes' : 'no'] : []),
      ...(ofPackages ? [of ?? 'none'] : []),
      confidence,
      reference.kind,
      incoming ? reference.to : reference.from,
      place(reference),
    ]),
  );
}

/**
 * The text of an answer. Without `calls`, the table leaves out the results reached through a call, and a line says
 * how many (decision record 0111).
 */
function impactLines(report: ImpactReport, calls = true, failOn?: Exclude<Verdict, 'reached'>): string[] {
  const { component, snapshot, results, notCovered } = report;
  const incoming = report.direction === 'incoming';
  const named = `${component.key}${component.name === null ? '' : ` (${component.name})`}`;
  const scope = [
    `in snapshot #${String(snapshot.id)} of "${snapshot.source}"`,
    report.depth === null ? null : `to a depth of ${String(report.depth)}`,
    report.minConfidence === 'possible' ? null : `over references that are at least ${report.minConfidence}`,
  ]
    .filter((part) => part !== null)
    .join(', ');
  const lines = [
    incoming ? `What refers to ${named}, ${scope}.` : `What ${named} refers to, ${scope}.`,
    ...definitionsLines(snapshot.definitionsFrom),
  ];
  if (report.change !== null) {
    lines.push(`Each component is judged on ${changeText(report.change)}.`);
  }
  if (component.package !== null) {
    lines.push(`It is of the managed package ${component.package}, which is installed in the org.`);
  }
  // A name alone that fits an object and more means the object, and one that fits a flow and its definition means
  // the flow (decision records 0064 and 0082). The others are named, so that none is missed.
  if (report.sameName.length > 0) {
    const about = component.key.startsWith('Flow:') ? 'the flow' : 'the object';
    lines.push(
      `The name also fits ${report.sameName.join(', ')}. The answer is about ${about}. To ask about ${report.sameName.length === 1 ? 'the other' : 'another'}, name it by its key.`,
    );
  }
  // A method or a constructor named without its parameters is all its overloads (decision record 0098).
  if (report.overloads.length > 0) {
    lines.push(
      `The name also fits ${report.overloads.join(', ')}, of the same name. The answer is about ${report.overloads.length === 1 ? 'it' : 'them'} too.`,
    );
  }
  if (report.parts > 0) {
    lines.push(
      `It contains ${count(report.parts, 'component', 'components')} of the snapshot. The answer is about ${report.parts === 1 ? 'it' : 'them'} too.`,
    );
  }
  // A flow runs its elements: what calls the flow runs the element.
  if (incoming && report.elementOf !== null) {
    lines.push(`It is an element of ${report.elementOf}. What refers to the flow refers to it too.`);
  }
  // Making an object of a class runs its initialisers: what calls a constructor of the class runs one (decision record
  // 0098).
  const { key: asked } = report.component;
  const initialiser = /^Apex(?:Class|Trigger):[^#]*#(?:.*\/)?init:(static|instance)$/.exec(asked);
  if (incoming && initialiser !== null) {
    const holder = asked.slice(0, Math.max(asked.lastIndexOf('/'), asked.lastIndexOf('#')));
    lines.push(
      `It is an initialiser of ${holder}. Making an object of the class runs it, so what calls a constructor of the class refers to it too, or what refers to the class where it declares none.${initialiser[1] === 'static' ? ' A static initialiser also runs when a static member of the class is first used, which is not followed.' : ''}`,
    );
  }

  // What the answer does not cover comes before the answer: a short list must not be read as a complete one.
  const reasons = gapReasons(notCovered);
  // A limit leaves results out on purpose, and the answer says so first (decision record 0111).
  const found = results.length + report.beyondLimit;
  const limited = report.beyondLimit > 0;
  // A class, a flow or a constructor brings the part it is listed with, also beyond the limit: then the results are no
  // longer only the first ones (decision record 0111).
  const beyond = report.limit !== null && results.length > report.limit;
  const first = results.length === 1 ? 'the first one' : `${beyond ? '' : 'the first '}${String(results.length)}`;
  if (limited) {
    reasons.unshift(
      `--limit ${String(report.limit)} leaves out ${String(report.beyondLimit)} of the ${String(found)} components it found`,
    );
  }
  if (reasons.length === 0) {
    lines.push(
      incoming
        ? 'The answer is complete: every type that can refer to it was analysed, and the analysis had no error and no warning that bears on it.'
        : 'The answer is complete: the snapshot holds every component in it, and each was analysed, without an error or a warning.',
    );
  } else {
    lines.push(
      `The answer is not complete: ${reasons.join(', and ')}.${reasons.length > (report.beyondLimit > 0 ? 1 : 0) ? ' The details are below the answer.' : ''}`,
    );
  }
  if (!incoming && component.name === null) {
    lines.push('The snapshot does not hold the component itself: what it refers to is not known.');
  } else if (!incoming) {
    const own = notCovered.notAnalysed.find((gap) => gap.type === component.type);
    if (own !== undefined) {
      lines.push(
        `${component.type} is ${own.readInPart ? 'read only in part' : 'not analysed yet'}: what the component itself refers to may be missing from the answer.`,
      );
    }
  }

  const direct = results.filter((result) => result.depth === 1).length;
  const leftOut = report.packagesLeftOut;
  lines.push('');
  if (results.length === 0) {
    lines.push(
      incoming
        ? leftOut > 0
          ? 'Nothing of the org itself that was analysed refers to it.'
          : 'Nothing that was analysed refers to it.'
        : 'It refers to no component, as far as it was analysed.',
    );
  } else if (limited) {
    const listing = `The answer lists ${first}, by depth and then by key`;
    const leaves = `and leaves out ${String(report.beyondLimit)}`;
    // Where the components of packages are left out, the first result can be of a depth after the first.
    const which =
      results.length === 1
        ? incoming
          ? `which refers to it ${direct === 1 ? 'directly' : 'through others'}`
          : `which it refers to ${direct === 1 ? 'directly' : 'through others'}`
        : incoming
          ? `of which ${String(direct)} ${direct === 1 ? 'refers' : 'refer'} to it directly`
          : `of which it refers to ${String(direct)} directly`;
    lines.push(
      incoming
        ? `${count(found, 'component refers', 'components refer')} to it. ${listing}, ${which}, ${leaves}.`
        : `It refers to ${count(found, 'component', 'components')}. ${listing}, ${which}, ${leaves}.`,
    );
  } else if (incoming) {
    lines.push(
      `${count(results.length, 'component refers', 'components refer')} to it, ${direct === results.length ? (direct === 1 ? 'directly' : 'all of them directly') : `${String(direct)} of them directly`}.`,
    );
  } else {
    lines.push(
      `It refers to ${count(results.length, 'component', 'components')}, ${direct === results.length ? 'directly' : `to ${String(direct)} of them directly`}.`,
    );
  }
  // What the change does to them, of all the answer found (decision record 0122).
  lines.push(...verdictLines(report));
  if (failOn !== undefined) lines.push(gateLine(failOn, breaching(report.verdicts, failOn)));
  // A class, a flow or a constructor is listed with the part it is found by, so a limit can list more, also where it
  // leaves nothing out (decision record 0111).
  if (beyond) {
    const more = results.length - report.limit;
    lines.push(
      `That is ${count(more, 'more', 'more')} than --limit ${String(report.limit)}: a class, a flow or a constructor is listed together with the member, the element or the initialiser whose reference it holds, and the answer lists ${more === 1 ? 'that one' : 'those'} too.`,
    );
  }
  // What the table shows: `--no-calls` leaves out the results reached through a call (decision record 0111). Where a
  // limit leaves results out, the counts below are of those the answer lists.
  // With a change, the table lists the results by their verdict, the strongest first, and then by depth and key.
  const shown = byVerdict(calls ? results : results.filter((result) => !result.viaCalls));
  const ofThem = (one: string, many: string, n: number): string =>
    !limited
      ? count(n, `of them ${one}`, `of them ${many}`)
      : results.length === 1
        ? `The one it lists ${one}`
        : `${String(n)} of the ${String(results.length)} it lists ${n === 1 ? one : many}`;
  // A test stays in an answer, and is marked (decision records 0081 and 0099).
  const tests = results.filter((result) => result.test).length;
  const testsShown = shown.filter((result) => result.test).length;
  if (tests > 0) {
    const hidden = tests - testsShown;
    const marks =
      testsShown === tests
        ? `, and TEST marks ${tests === 1 ? 'it' : 'them'}`
        : testsShown === 0
          ? `. --no-calls leaves ${tests === 1 ? 'it' : 'them'} out of the table`
          : `. TEST marks the ${testsShown === 1 ? 'one' : String(testsShown)} the table shows, and --no-calls leaves out ${hidden === 1 ? 'the other' : `the other ${String(hidden)}`}`;
    lines.push(
      `${ofThem('is a test', 'are tests', tests)}${report.testClasses > 0 ? `, in ${count(report.testClasses, 'test class', 'test classes')}` : ''}${marks}.`,
    );
  }
  // A component of a package is left out as the thing that refers, and never silently (decision record 0076).
  if (leftOut > 0) {
    lines.push(
      `${count(leftOut, 'component of a managed package refers', 'components of managed packages refer')} to it as well, and ${leftOut === 1 ? 'is' : 'are'} left out. --packages keeps ${leftOut === 1 ? 'it' : 'them'}.`,
    );
  }
  // What is reached through a call is marked, and `--no-calls` leaves it out of the table, never silently (decision
  // record 0111). The nearer end of a result that is shown is shown too: it is reached through a call where the result
  // is not.
  const viaCalls = results.filter((result) => result.viaCalls).length;
  if (!calls && results.length > 0) {
    const one = viaCalls === 1;
    const chain = incoming
      ? `on the chain the answer shows from ${one ? 'it' : 'each'} to the component, a call or a start of other code comes before the reference that names the component`
      : `on the chain the answer shows from the component to ${one ? 'it' : 'each'}, a call or a start of other code comes before the reference that names ${one ? 'it' : 'each'}`;
    lines.push(
      viaCalls === 0
        ? results.length === 1
          ? `The ${limited ? 'one' : 'component'} it lists is not reached through a call, so --no-calls leaves it in.`
          : `${limited ? `None of the ${String(results.length)} it lists` : 'None of them'} is reached through a call, so --no-calls leaves none out.`
        : `${ofThem('is', 'are', viaCalls)} reached through a call: ${chain}. --no-calls leaves ${one ? 'it' : 'them'} out of the table.`,
    );
  }
  // A flow refers to what its elements refer to, and is found by the reference of one of them. A class is found by
  // the reference of one of its members, and a constructor by that of an initialiser of its class (decision record
  // 0098).
  const throughOthers = incoming ? shown.filter((result) => result.reference.from !== result.key) : [];
  if (throughOthers.some((result) => result.type === 'Flow')) {
    lines.push('A flow is listed with the reference of one of its elements, which is listed after it.');
  }
  const classes = throughOthers.filter((result) => result.type !== 'Flow' && !/[#/]ctor:/.test(result.key));
  if (classes.length > 0) {
    // A class without a constructor that an initialiser brings is followed: what makes an object of it runs that.
    const made = classes.some((result) =>
      [`${result.key}#init:`, `${result.key}/init:`].some((start) => result.reference.from.startsWith(start)),
    );
    lines.push(
      `A class is listed with the reference of one of its members, which is listed after it${classes.some((result) => result.type === 'ApexTrigger' && !result.key.includes('#')) ? ', and so is a trigger that declares the class' : ''}. What refers to the class itself is not followed: a member runs alone.${made ? ' But where a class declares no constructor and is listed with the reference of an initialiser, what makes an object of it is followed, since that runs the initialiser.' : ''}`,
    );
  }
  const constructors = throughOthers.filter((result) => /[#/]ctor:/.test(result.key));
  if (constructors.length > 0) {
    lines.push(
      `A constructor is listed with the reference of an initialiser of its class: making an object of the class runs its initialisers, a static one only the first time.${constructors.some((result) => /[#/]init:static$/.test(result.reference.from)) ? ' A static initialiser also runs when a static member of its class is first used, which is not followed.' : ''}`,
    );
  }
  // Beyond depth 1, the nearer end of a reference is a result, or an element of a flow or a member of a class that
  // is one.
  const listed = new Set(shown.map((result) => result.key));
  if (incoming && leftOut > 0 && shown.some((result) => result.depth > 1 && !listed.has(result.reference.to))) {
    lines.push('REFERS TO can name a component of a managed package, which is left out.');
  }
  const fromParts = incoming ? [] : shown.filter((result) => result.depth > 1 && !listed.has(result.reference.from));
  if (fromParts.some((result) => result.reference.from.startsWith('Flow:'))) {
    lines.push(
      'A flow refers to what its elements refer to: REFERRED TO BY can name an element of a listed flow, which is not listed itself.',
    );
  }
  if (fromParts.some((result) => !result.reference.from.startsWith('Flow:'))) {
    lines.push(
      'A class refers to what its members refer to: REFERRED TO BY can name a member of a listed class, which is not listed itself.',
    );
  }
  // Which types the nearest results are of, so that a few of one type are not missed in a long table. It stands after
  // the lines above, whose "of them" is of every result.
  const nearest = results.filter((result) => result.depth === 1);
  if (new Set(nearest.map((result) => result.type)).size > 1) {
    lines.push(`${limited ? 'Those it lists that are direct' : 'The direct ones'}, by type: ${byType(nearest)}.`);
  }
  if (shown.length > 1) {
    lines.push(
      `The table is sorted by ${report.change === null ? 'depth and then by component' : 'verdict, the strongest first, then by depth and then by component'}.`,
    );
  }
  if (shown.length > 0) lines.push('', ...resultsTable(shown, incoming));
  // Why each verdict of the table was given, once for each sentence.
  const whys = new Map<string, { verdict: string; count: number }>();
  for (const { verdict, why } of shown) {
    if (verdict === null || why === null) continue;
    const said = whys.get(`${verdict}\n${why}`);
    whys.set(`${verdict}\n${why}`, { verdict, count: (said?.count ?? 0) + 1 });
  }
  if (whys.size > 0) {
    lines.push(
      '',
      'Why:',
      ...table(
        ['VERDICT', 'RESULTS', 'WHY'],
        [...whys].map(([said, { verdict, count: n }]) => [verdict, String(n), said.slice(said.indexOf('\n') + 1)]),
      ),
    );
  }
  if (report.beyondDepth) {
    lines.push(
      '',
      `The answer stops at depth ${String(report.depth)}, and references lead further. Ask again with a larger --depth, or without it.`,
    );
  }
  if (report.beyondLimit > 0) {
    // What the answer does not cover, and what references name that has no component, are of every component it
    // found, also of those the limit leaves out (decision record 0111).
    const names = report.unresolved.length > 0;
    const ofAll =
      reasons.length > 1
        ? names
          ? 'What it does not cover and the references below that name nothing are'
          : 'What it does not cover is'
        : names
          ? 'The references below that name nothing are'
          : null;
    lines.push(
      '',
      `The answer leaves out ${count(report.beyondLimit, 'component', 'components')} beyond --limit ${String(report.limit)}.${ofAll === null ? '' : ` ${ofAll} of all ${String(found)} components it found, not only of those it lists.`} Ask again with a larger --limit, or without it.`,
    );
  }
  if (report.unresolved.length > 0) {
    lines.push(
      '',
      `${count(report.unresolved.length, 'reference names', 'references name')} something that has no component in the snapshot:`,
      ...table(
        ['DEPTH', 'FROM', 'KIND', 'TYPE', 'NAME', 'WHERE'],
        report.unresolved.map((one) => [String(one.depth), one.from, one.kind, one.type, one.name, place(one)]),
      ),
    );
  }

  for (const { flow, active, newer } of report.newerVersions) {
    lines.push(
      '',
      `${flow} has a version newer than its active version ${String(active)}, which is ${newer}. The answer is about the active version, and the newer one is not analysed.`,
    );
  }

  lines.push(
    ...notCoveredLines(
      notCovered,
      snapshot,
      incoming
        ? 'Not analysed yet, or only in part. A component of these types may refer to it and not be in the answer:'
        : 'Not analysed yet, or only in part. What the components of these types in the answer refer to may be missing:',
    ),
  );
  return lines;
}

/**
 * The details of what an answer does not cover, below the answer: the types not analysed, with `notAnalysed` as the
 * sentence above them, the types the snapshot holds in part, and the errors and the warnings.
 */
function notCoveredLines(
  notCovered: ImpactGaps,
  snapshot: { readonly id: number; readonly source: string },
  notAnalysed: string,
): string[] {
  const lines: string[] = [];
  const gapTable = (gaps: ImpactReport['notCovered']['partial']): string[] =>
    table(
      ['TYPE', 'LISTED', 'RETRIEVED'],
      gaps.map((gap) => [typeShown(gap.type), LISTED[gap.listing](gap.listed), String(gap.retrieved)]),
    );
  const about = `orglens coverage ${snapshot.source} --snapshot ${String(snapshot.id)}`;
  if (notCovered.notAnalysed.length > 0) {
    lines.push(
      '',
      notAnalysed,
      ...table(
        ['TYPE', 'LISTED', 'RETRIEVED', 'ANALYSED'],
        notCovered.notAnalysed.map((gap) => [
          typeShown(gap.type),
          LISTED[gap.listing](gap.listed),
          String(gap.retrieved),
          gap.readInPart ? 'in part' : 'no',
        ]),
      ),
    );
    const notRead = notCovered.notAnalysed.flatMap((gap) => {
      const sentence = gap.readInPart ? NOT_READ.get(gap.type) : undefined;
      return sentence === undefined ? [] : [sentence];
    });
    if (notRead.length > 0) lines.push(notRead.join(' '));
  }
  if (notCovered.partial.length > 0) {
    lines.push(
      '',
      `${notCovered.partial.some((gap) => gap.readInPart) ? 'Analysed, or read in part,' : 'Analysed,'} and the snapshot holds less than the source has. The answer may miss a component of these types:`,
      ...gapTable(notCovered.partial),
    );
  }
  if (notCovered.readErrors > 0) {
    lines.push(
      '',
      `${count(notCovered.readErrors, 'error of the reading names', 'errors of the reading name')} no type: a file or a folder could not be read. See: ${about}`,
    );
  }
  if (notCovered.analysisErrors > 0) {
    lines.push(
      '',
      `The analysis had ${count(notCovered.analysisErrors, 'error', 'errors')}: something of an analysed type was not read. See: ${about}`,
    );
  }
  if (notCovered.analysisWarnings > 0) {
    lines.push(
      '',
      `${count(notCovered.analysisWarnings, 'warning', 'warnings')} of the analysis ${notCovered.analysisWarnings === 1 ? 'bears' : 'bear'} on the answer: a name was not read, a path was not followed, or a part of a file was not found. A reference may be missing for each. See: ${about}`,
    );
  }
  const hidden = hiddenCodeIn(notCovered);
  if (hidden > 0) {
    lines.push(
      '',
      `Salesforce hides the code or a file of ${count(hidden, 'component', 'components')} of managed packages: ${perType(notCovered.hiddenCode.map((one) => ({ type: one.type, count: one.components })))}. What ${hidden === 1 ? 'it refers' : 'they refer'} to is not known or only in part, so a reference may be missing. No change of the org or of OrgLens can show it. For their names, see: ${about} --json`,
    );
  }
  if (notCovered.notHeld > 0) {
    lines.push(
      '',
      `The snapshot does not hold ${count(notCovered.notHeld, 'component', 'components')} of the answer, such as a standard field or a component of a package. What ${notCovered.notHeld === 1 ? 'it refers' : 'they refer'} to is not known.`,
    );
  }
  const notListed = notListedByComponent(notCovered.notListed);
  if (notListed.length > 0) {
    const one = notListed.length === 1;
    const shown = notListed.slice(0, MOST_NOT_LISTED_SHOWN);
    lines.push(
      '',
      `Salesforce reports that ${count(notListed.length, 'component', 'components')} the org did not list ${one ? 'refers' : 'refer'} to a component of the answer. The snapshot does not hold ${one ? 'it' : 'them'}, so nothing of ${one ? 'it' : 'them'} was read and ${one ? 'it is no result' : 'they are no results'}. Salesforce may report only a part of what such a component refers to:`,
      ...table(
        ['TYPE', 'NAME', 'REFERS TO'],
        shown.map(({ type, name, refersTo }) => [
          type,
          name,
          `${refersTo[0] ?? ''}${refersTo.length > 1 ? `, and ${String(refersTo.length - 1)} more` : ''}`,
        ]),
      ),
    );
    if (shown.length < notListed.length) {
      lines.push(
        `${count(notListed.length - shown.length, 'more component', 'more components')}: --json has all of them.`,
      );
    }
    if (notListed.some(({ type }) => type === 'EmailTemplate')) {
      lines.push(
        'One reason for an email template can be that it is in the private folder of a user, which Salesforce does not hand out: look at it in Salesforce, or move it to a public or shared folder and take a new snapshot. Another can be that an earlier version of OrgLens took the snapshot, which did not ask for every folder: a new snapshot holds the template then.',
      );
    }
  }
  if (notCovered.notListedCutOff.length > 0) {
    const types = notCovered.notListedCutOff;
    lines.push(
      '',
      `The org did not list every component of ${types.length === 1 ? 'the type' : 'the types'} ${types.join(', ')}, and the reading of the Dependency API of Salesforce does not show that it read every row of those it did not list. ${notListed.length > 0 ? 'More of them' : 'One of them'} may refer to a component of the answer and not be named here. See: ${about}`,
    );
  }
  return lines;
}

/** The Git source the changes between two commits are of: the one that was named, or the only one of the workspace. */
function onlyGitSource(named: string | undefined, declared: readonly SourceDeclaration[]): string {
  if (named !== undefined) return named;
  const repositories = declared.filter((source) => source.kind === 'git');
  const [first, second] = repositories;
  if (first === undefined) {
    throw new UsageError(
      'The workspace declares no source of the kind "git", whose commits --base and --head name.',
      'Declare one with: orglens source add <name> --kind git --repo <folder>',
    );
  }
  if (second !== undefined) {
    throw new UsageError(
      `The workspace declares ${String(repositories.length)} sources of the kind "git". Say which one is meant with --source <name>.`,
      `The sources of the kind "git": ${repositories.map((source) => source.name).join(', ')}`,
    );
  }
  return first.name;
}

/** The place an answer about a change was asked in, as the text names it. */
function askedInName(change: ChangeImpact): string {
  const { answer } = change;
  if (answer === null) return '-';
  const named = `#${String(answer.snapshot.id)}`;
  return change.askedIn === 'in' ? `${named} of "${answer.snapshot.source}"` : `${named} (${change.askedIn ?? ''})`;
}

/** The sentence that counts the changes between two commits. */
function changedSentence({ counts }: ChangesReport): string {
  if (counts.added + counts.removed + counts.changed === 0)
    return 'The second commit adds, removes and changes no component.';
  const kinds = [
    counts.added > 0 ? `adds ${count(counts.added, 'component', 'components')}` : null,
    counts.removed > 0
      ? `removes ${counts.added > 0 ? String(counts.removed) : count(counts.removed, 'component', 'components')}`
      : null,
    counts.changed > 0
      ? `changes ${counts.added + counts.removed > 0 ? String(counts.changed) : count(counts.changed, 'component', 'components')}`
      : null,
  ].filter((kind) => kind !== null);
  const last = kinds.pop() ?? '';
  const said = kinds.length === 0 ? last : `${kinds.join(', ')} and ${last}`;
  return `The second commit ${said}${counts.parts > 0 ? `, and ${count(counts.parts, 'member or element of them differs', 'members or elements of them differ')}` : ''}.`;
}

/**
 * The sentence that counts the verdicts of the answers about the changes (decision record 0123), or none where no answer
 * is judged: a removed component on its delete, and a field whose type changed on that change.
 */
function changesVerdictLines({ changes, counts }: ChangesReport): string[] {
  const judged = changes.filter((change) => change.answer !== null && change.answer.change !== null).length;
  if (judged === 0) return [];
  const { verdicts } = counts;
  const results = VERDICTS.reduce((sum, verdict) => sum + verdicts[verdict], 0);
  const one = judged === 1;
  const answers = one ? 'The answer about 1 change is' : `The answers about ${String(judged)} changes are`;
  if (results === 0) {
    return [
      `${answers} judged on a delete or a change of type, and nothing that was analysed refers to ${one ? 'it' : 'them'}.`,
    ];
  }
  const change = one ? 'the change' : 'a change';
  const theirs = one ? 'its' : 'their';
  // The verdicts are counted of every result an answer found, as `--fail-on` counts them.
  const limited = changes.some((listed) => (listed.answer?.beyondLimit ?? 0) > 0);
  return [
    `${answers} judged on a delete or a change of type. ${verdictSentence(
      verdicts,
      `Salesforce refuses ${change} because of ${String(verdicts.refused)} of ${theirs} results.`,
      `No rule says that Salesforce refuses ${change} because of one of ${theirs} results.`,
      change,
    )}${limited ? ' These verdicts count the results --limit leaves out too.' : ''}`,
  ];
}

/**
 * The sentence that says whether the answer about the changes is complete, and if not why, or none where nothing is
 * asked and nothing is missing. `compare` is the command that shows the comparison.
 */
function completeness(report: ChangesReport, compare: string): string[] {
  // What the answer does not cover comes before it: a short list must not be read as a complete one.
  const gaps: string[] = [];
  if (!report.comparisonComplete) {
    gaps.push(
      `the comparison may miss a change: a snapshot is partial, files of it belong to no component, or an analysis had errors, as ${compare} says`,
    );
  }
  if (report.notRead.length > 0) {
    gaps.push(
      `${count(report.notRead.length, 'component that one snapshot holds and the other did not read is', 'components that one snapshot holds and the other did not read are')} not compared`,
    );
  }
  if (report.notCompared.length > 0) {
    gaps.push(
      `${count(report.notCompared.length, 'component has', 'components have')} no key and ${report.notCompared.length === 1 ? 'is' : 'are'} not compared`,
    );
  }
  const answered = report.changes.filter((change) => change.answer !== null);
  const notComplete = answered.filter((change) => change.answer?.complete === false).length;
  if (notComplete > 0) {
    gaps.push(
      answered.length === 1
        ? 'what refers to the one change asked about is not all known, as its answer says below'
        : `${notComplete === answered.length ? `the ${String(answered.length)} answers` : `${String(notComplete)} of the ${String(answered.length)} answers`} ${notComplete === 1 ? 'is' : 'are'} not complete, as ${notComplete === 1 ? 'it says' : 'each says'} below`,
    );
  }
  if (gaps.length > 0) return [`The answer is not complete: ${gaps.join(', and ')}.`];
  return answered.length > 0
    ? ['The answer is complete: the comparison is, and so is the answer about each change.']
    : [];
}

/** Why an answer about a change is not complete, each reason without its full stop: its limit first. */
function answerReasons(answer: ImpactReport): string[] {
  const reasons = gapReasons(answer.notCovered);
  if (answer.beyondLimit > 0) {
    reasons.unshift(
      `--limit ${String(answer.limit)} leaves out ${String(answer.beyondLimit)} of the ${String(answer.results.length + answer.beyondLimit)} components it found`,
    );
  }
  return reasons;
}

/**
 * What an answer says beside its results and its reasons: that it stops at its depth, that references name something
 * without a component, and that a flow has a newer version than the one analysed. `name` writes a flow.
 */
function answerNotes(answer: ImpactReport, name: (text: string) => string): string[] {
  const notes: string[] = [];
  if (answer.beyondDepth) notes.push(`The answer stops at depth ${String(answer.depth)}, and references lead further.`);
  if (answer.unresolved.length > 0) {
    notes.push(
      `${count(answer.unresolved.length, 'reference names', 'references name')} something that has no component in the snapshot.`,
    );
  }
  for (const { flow, active } of answer.newerVersions) {
    notes.push(
      `${name(flow)} has a version newer than its active version ${String(active)}, which is not analysed: the answer is about the active version.`,
    );
  }
  return notes;
}

/** The line that says how many components of managed packages an answer leaves out, or none. */
function packagesNote(answer: ImpactReport): string[] {
  if (answer.packagesLeftOut === 0) return [];
  return [
    `${count(answer.packagesLeftOut, 'component of a managed package refers', 'components of managed packages refer')} to it as well, and ${answer.packagesLeftOut === 1 ? 'is' : 'are'} left out. --packages keeps ${answer.packagesLeftOut === 1 ? 'it' : 'them'}.`,
  ];
}

/**
 * The text of the answer about the changes between two commits (decision record 0120): the changes in a table, and
 * after it the results of each answer. Without `calls`, a table leaves out the results reached through a call.
 */
function changesLines(
  report: ChangesReport,
  calls: boolean,
  asked: string,
  failOn?: Exclude<Verdict, 'reached'>,
): string[] {
  const { base, head, counts } = report;
  const commit = (snapshot: ComparedSnapshot): string =>
    snapshot.commit === null ? `snapshot #${String(snapshot.id)}` : `commit ${shortCommit(snapshot.commit)}`;
  const lines = [
    // Two commits that are one are one snapshot (decision record 0215).
    `What refers to the changes of "${head.source}" from ${commit(base)} to ${commit(head)}, ${base.id === head.id ? `in snapshot #${String(head.id)}` : `in snapshots #${String(base.id)} and #${String(head.id)}`}.`,
    ...changesDefinitionsLines(report),
  ];
  if (report.in !== null) {
    lines.push(
      `A change that snapshot #${String(report.in.id)} of "${report.in.source}" holds is asked about there, and any other in the snapshot of a commit.`,
    );
  }
  lines.push(
    changedSentence(report),
    ...completeness(report, `orglens compare ${base.source}@${String(base.id)} ${head.source}@${String(head.id)}`),
  );
  if (report.changes.length === 0) {
    if (failOn !== undefined) lines.push(gateLine(failOn, 0));
    return lines;
  }
  const answered = report.changes.filter((change) => change.answer !== null);
  const judged = answered.some((change) => change.answer?.change !== null);

  lines.push(
    '',
    `${count(counts.asked, 'change is', 'changes are')} asked about, and ${count(counts.results, 'component refers', 'components refer')} to ${counts.asked === 1 ? 'it' : 'them'}${report.changes.some((change) => (change.answer?.beyondLimit ?? 0) > 0) ? ', not counting those --limit leaves out' : ''}.`,
    ...changesVerdictLines(report),
  );
  if (failOn !== undefined) lines.push(gateLine(failOn, breaching(counts.verdicts, failOn)));
  if (report.changes.some((change) => !change.itself)) {
    lines.push(
      'A component with - in ASKED IN differs only through its parts: its members or elements, which are listed after it, or the entries of its file, which are changes of their own. They are asked about, and it is not.',
    );
  }
  lines.push(
    '',
    ...table(
      ['CHANGE', 'COMPONENT', 'ASKED IN', 'FOUND', 'COMPLETE', ...(judged ? ['VERDICTS'] : [])],
      report.changes.map((change) => {
        const { answer } = change;
        return [
          change.change,
          change.partOf === null ? change.key : `  ${change.key}`,
          askedInName(change),
          answer === null ? '-' : String(answer.results.length + answer.beyondLimit),
          answer === null ? '-' : answer.complete ? 'yes' : 'no',
          ...(judged ? [verdictsCell(answer)] : []),
        ];
      }),
    ),
  );
  if (!report.access.compared || report.access.holders.length + report.access.groups.length > 0) {
    lines.push(...accessChangeLines(report.access, { first: commit(base), second: commit(head) }));
  }

  for (const change of answered) {
    const { answer } = change;
    if (answer === null) continue;
    const reasons = answerReasons(answer);
    const shown = byVerdict(calls ? answer.results : answer.results.filter((result) => !result.viaCalls));
    const packages = packagesNote(answer);
    const notes = answerNotes(answer, (text) => text);
    // An answer that found nothing and misses nothing says all in the table. One whose results --no-calls hides says so.
    if (answer.results.length === 0 && reasons.length === 0 && packages.length === 0 && notes.length === 0) continue;
    lines.push(
      '',
      `What refers to ${change.key}, in snapshot ${askedInName(change)}${answer.change === null ? '' : `, judged on ${changeText(answer.change)}`}:`,
    );
    if (answer.results.length === 0) lines.push('Nothing that was analysed refers to it.');
    if (shown.length < answer.results.length) {
      const hidden = answer.results.length - shown.length;
      lines.push(
        `${count(hidden, 'result is', 'results are')} reached through a call, and --no-calls leaves ${hidden === 1 ? 'it' : 'them'} out of the table.`,
      );
    }
    lines.push(...packages);
    if (reasons.length > 0) lines.push(`The answer is not complete: ${reasons.join(', and ')}.`);
    lines.push(...notes, ...verdictLines(answer));
    if (shown.length > 0) lines.push(...resultsTable(shown, true));
  }

  // The command that shows an answer in full asks the same question: the options of the answers are in `asked`, and a
  // removed component is judged on its delete there too. A field whose type changed has its new type in the snapshot of
  // the second commit, so its answer there lists the results without verdicts.
  const ask = (change: ChangeImpact, answer: ImpactReport): string =>
    `orglens impact "${change.key}" --source ${answer.snapshot.source} --snapshot ${String(answer.snapshot.id)}${asked === '' ? '' : ` ${asked}`}${askedChange(answer)}${answer.change?.kind === 'type' ? ', which lists the results without verdicts' : ''}`;
  const first = answered.find((change) => change.answer?.complete === false);
  const named = answered.find((change) => (change.answer?.unresolved.length ?? 0) > 0);
  if (first !== undefined && first.answer !== null) {
    lines.push(
      '',
      `What an answer does not cover${named === undefined ? '' : ', and what its references name that has no component,'} is shown in full where the change is asked about alone, as: ${ask(first, first.answer)}`,
    );
  } else if (named !== undefined && named.answer !== null) {
    lines.push(
      '',
      `What the references of an answer name that has no component is shown in full where the change is asked about alone, as: ${ask(named, named.answer)}`,
    );
  }
  return lines;
}

/**
 * The option that asks about a change alone as its answer between two commits is judged: a removed component on its
 * delete. A field whose type changed has its new type in the second commit, so no option judges it there.
 */
const askedChange = (answer: ImpactReport): string => (answer.change?.kind === 'delete' ? ' --change delete' : '');

/** How many results of each answer the Markdown lists. */
const MARKDOWN_RESULTS = 20;
/** The configuration of a workspace and the folder of its data, which `--markdown` does not write over. */
const SHARED_CONFIG_NAME = 'orglens.toml';
const DATA_FOLDER_NAME = '.orglens';
/**
 * The most characters the Markdown holds. GitHub takes a comment of 65,536 characters at most, and the summary of a
 * job of 1 MiB. What does not fit is left out, the answers from the last back and then the rows of the table, and the
 * Markdown says so.
 */
const MARKDOWN_CHARACTERS = 60_000;

/**
 * A text as code in Markdown. A character that would end the line or reorder the text, such as a line feed in the name
 * of a file, becomes the replacement character, as in the text of the terminal. The fence of backticks is longer than
 * any run of backticks in the text, so that the text stays as it is.
 */
function codeSpan(text: string): string {
  const shown = printable(text);
  if (shown === '') return '` `';
  const fence = '`'.repeat(Math.max(0, ...[...shown.matchAll(/`+/g)].map((run) => run[0].length)) + 1);
  // A space inside each end of the fence is taken away where both ends have one, so it is added where the text starts
  // or ends with a backtick, and where the text itself starts and ends with a space.
  const pad =
    shown.startsWith('`') ||
    shown.endsWith('`') ||
    (shown.startsWith(' ') && shown.endsWith(' ') && shown.trim() !== '');
  const space = pad ? ' ' : '';
  return `${fence}${space}${shown}${space}${fence}`;
}
/** A text as code in a cell of a table of Markdown, where a pipe would end the cell. */
const codeCell = (text: string): string => codeSpan(text).replaceAll('|', '\\|');
/** A text in HTML, on one line. */
const inHtml = (text: string): string =>
  printable(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/**
 * The answer about the changes between two commits as Markdown, for a comment on a pull request or the summary of a
 * job (decision record 0121): the changes in a table, the first results of each answer, folded, and what the answer
 * does not cover. Any tool can post it. `calls` and `asked` are as for the text: without `calls`, a table leaves out
 * the results reached through a call, and `asked` holds the options of the answers.
 */
function changesMarkdown(
  report: ChangesReport,
  version: string,
  calls: boolean,
  asked: string,
  failOn?: Exclude<Verdict, 'reached'>,
): string {
  const { base, head } = report;
  const commit = (snapshot: ComparedSnapshot): string =>
    snapshot.commit === null ? `snapshot ${String(snapshot.id)}` : `commit ${codeSpan(shortCommit(snapshot.commit))}`;
  const where = (change: ChangeImpact): string => {
    if (change.askedIn === 'in') return codeCell(report.in?.source ?? '');
    return change.askedIn === 'base' ? 'first commit' : change.askedIn === 'head' ? 'second commit' : '–';
  };
  // The command that lists an answer in full asks the same question, in a snapshot of what the change was asked in.
  // The snapshots of the job are gone once it ends, so a reader takes one of their own.
  const listedBy = (change: ChangeImpact, answer: ImpactReport, more: number): string => {
    const source = change.askedIn === 'in' ? (report.in?.source ?? '') : head.source;
    const snapshot = change.askedIn === 'base' ? base : head;
    // A side without a commit is asked by its snapshot, as the text does.
    const which = change.askedIn !== 'in' && snapshot.commit === null ? ` --snapshot ${String(snapshot.id)}` : '';
    const command = `orglens impact "${change.key}" --source ${source}${which}${asked === '' ? '' : ` ${asked}`}${calls ? '' : ' --no-calls'}${askedChange(answer)}`;
    const how = answer.change?.kind === 'type' ? ', without verdicts,' : '';
    const of =
      change.askedIn === 'in'
        ? `a snapshot of ${codeSpan(source)}`
        : snapshot.commit === null
          ? `snapshot ${String(snapshot.id)}`
          : `a snapshot of commit ${codeSpan(shortCommit(snapshot.commit))}, such as ${codeSpan(`orglens snapshot ${source} --ref ${shortCommit(snapshot.commit)}`)} takes`;
    return `${count(more, 'more is', 'more are')} not listed here. ${codeSpan(command)} lists ${more === 1 ? 'it' : 'them'}${how} in ${of}.`;
  };
  const top = [
    '## What refers to the changes',
    '',
    `From ${commit(base)} to ${commit(head)} of ${codeSpan(head.source)}, by OrgLens ${version}.`,
    ...(report.in === null
      ? []
      : [`A change that the latest snapshot of ${codeSpan(report.in.source)} holds is asked about there.`]),
    ...changesDefinitionsLines(report),
    changedSentence(report),
    ...completeness(report, `orglens compare`),
  ];
  if (report.changes.length === 0) {
    return `${[...top, ...(failOn === undefined ? [] : ['', `**${gateLine(failOn, 0)}**`])].join('\n')}\n`;
  }

  const answered = report.changes.filter((change) => change.answer !== null);
  const judged = answered.some((change) => change.answer?.change !== null);
  const verdictsSaid = changesVerdictLines(report);
  const changes = [
    '',
    `${count(report.counts.asked, 'change is', 'changes are')} asked about, and ${count(report.counts.results, 'component refers', 'components refer')} to ${report.counts.asked === 1 ? 'it' : 'them'}${report.changes.some((change) => (change.answer?.beyondLimit ?? 0) > 0) ? ', not counting those --limit leaves out' : ''}.${report.changes.some((change) => !change.itself) ? ' A component without an answer differs only through its parts, which are asked about.' : ''}${verdictsSaid.length === 0 ? '' : ` ${verdictsSaid.join(' ')}`}`,
    ...(failOn === undefined ? [] : ['', `**${gateLine(failOn, breaching(report.counts.verdicts, failOn))}**`]),
    '',
    `| Change | Component | Asked in | Found | Complete |${judged ? ' Verdicts |' : ''}`,
    `| --- | --- | --- | ---: | --- |${judged ? ' --- |' : ''}`,
  ];
  const rows = report.changes.map((change) => {
    const { answer } = change;
    return `| ${change.change} | ${change.partOf === null ? '' : '↳ '}${codeCell(change.key)} | ${where(change)} | ${answer === null ? '–' : String(answer.results.length + answer.beyondLimit)} | ${answer === null ? '–' : answer.complete ? 'yes' : 'no'} |${judged ? ` ${verdictsCell(answer).replace(/^-$/, '–')} |` : ''}`;
  });
  // Each answer with results or with something to say, folded, so that a long list does not hide the table above it.
  const sections = answered.flatMap((change) => {
    const { answer } = change;
    if (answer === null) return [];
    const reasons = answerReasons(answer);
    const shown = byVerdict(calls ? answer.results : answer.results.filter((result) => !result.viaCalls));
    const hidden = answer.results.length - shown.length;
    const withVerdict = answer.change !== null;
    const found = answer.results.length + answer.beyondLimit;
    // What the answer says beside its results, as one paragraph: the same lines as the text.
    const said = [
      ...(hidden === 0
        ? []
        : [
            `${count(hidden, 'result is', 'results are')} reached through a call, and --no-calls leaves ${hidden === 1 ? 'it' : 'them'} out of the table.`,
          ]),
      ...packagesNote(answer),
      ...(reasons.length === 0 ? [] : [`The answer is not complete: ${reasons.join(', and ')}.`]),
      ...answerNotes(answer, codeSpan),
      ...(answer.change === null || found === 0
        ? []
        : [`Each component is judged on ${changeText(answer.change)}.`, ...verdictLines(answer)]),
    ];
    if (found === 0 && said.length === 0) return [];
    const listed = shown.slice(0, MARKDOWN_RESULTS);
    const more = shown.length - listed.length;
    return [
      [
        '',
        '<details>',
        `<summary><code>${inHtml(change.key)}</code>: ${found === 0 ? 'nothing that was analysed refers to it' : `${count(found, 'component refers', 'components refer')} to it`}</summary>`,
        '',
        ...(said.length === 0 ? [] : [...said, '']),
        ...(listed.length === 0
          ? []
          : [
              `|${withVerdict ? ' Verdict |' : ''} Depth | Component | Confidence | Kind | Refers to | Where |`,
              `|${withVerdict ? ' --- |' : ''} ---: | --- | --- | --- | --- | --- |`,
              ...listed.map(
                ({ depth, key, test, confidence, reference, verdict }) =>
                  `|${withVerdict ? ` ${verdict ?? '–'} |` : ''} ${String(depth)} | ${codeCell(key)}${test ? ' (test)' : ''} | ${confidence} | ${reference.kind} | ${codeCell(reference.to)} | ${codeCell(place(reference))} |`,
              ),
              '',
            ]),
        ...(more > 0 ? [listedBy(change, answer, more), ''] : []),
        '</details>',
      ].join('\n'),
    ];
  });
  const foot = [
    '',
    `<sub>OrgLens lists what refers to each change.${judged ? ' Of a removed component and of a field whose type changed, it judges each result by its rules, and says `unknown` where no rule covers it.' : ' It judges the results of a removed component and of a field whose type changed, and of no other change.'} What an answer does not cover is listed in full where its change is asked about alone with \`orglens impact\`, in a snapshot of the same commit or source.</sub>`,
  ];
  // What does not fit is left out from the last answer back, and where the table alone does not fit, every answer and
  // the rows of the table from the last back. The two lines that say so are counted with their longest numbers.
  const length = (lines: readonly string[]): number => lines.reduce((sum, line) => sum + line.length + 1, 0);
  /** How many of the lines, from the first, fit into `room` characters. */
  const fitting = (lines: readonly string[], room: number): number => {
    let used = 0;
    let kept = 0;
    for (const line of lines) {
      used += line.length + 1;
      if (used > room) break;
      kept += 1;
    }
    return kept;
  };
  // The access comes after the table and before the answers: its rows are left out after the answers, and before the
  // rows of the table. What it says besides its rows is always there.
  const accessOf = accessMarkdown(report.access, { first: commit(base), second: commit(head) });
  const notes = ['', cutRows(report.changes.length), '', cutAnswers(sections.length)];
  const fixed = length([...top, ...changes, ...foot, ...notes]);
  const rowsKept = fitting(rows, MARKDOWN_CHARACTERS - fixed - length(accessOf.lines(0)));
  const room = MARKDOWN_CHARACTERS - fixed - length(rows);
  const access = accessOf.lines(rowsKept < rows.length ? 0 : room - accessOf.reserve);
  const kept = rowsKept < rows.length ? 0 : fitting(sections, room - length(access));
  const rowsLeft = rows.length - rowsKept;
  const left = sections.length - kept;
  return `${[
    ...top,
    ...changes,
    ...rows.slice(0, rowsKept),
    ...(rowsLeft === 0 ? [] : ['', cutRows(rowsLeft)]),
    ...access,
    ...sections.slice(0, kept),
    ...(left === 0 || rowsLeft > 0 ? [] : ['', cutAnswers(left)]),
    ...foot,
  ].join('\n')}\n`;
}

/**
 * The access the second commit gives and the first does not, as Markdown, after the table of the changes (decision
 * record 0132): at most `MOST_ACCESS_ROWS` rows of grants and user permissions, and as many groups. Nothing where the
 * access is compared and no holder and no group differs. `reserve` is the length of everything but the rows, with the
 * lines that say how many are left out counted with their longest numbers. `lines` keeps of the rows, from the first,
 * those that fit into `room` characters beside the reserve, the grants before the groups: the lines are at most
 * `reserve` and `room` long.
 */
function accessMarkdown(
  access: ComparisonAccess,
  names: Readonly<Record<'first' | 'second', string>>,
): { readonly reserve: number; lines(room: number): string[] } {
  if (access.compared && access.holders.length + access.groups.length === 0) return { reserve: 0, lines: () => [] };
  const cell = (text: string): string => (text === '-' ? '–' : inHtml(text).replaceAll('|', '\\|'));
  const rows = accessRows(access).map(
    (row) =>
      `| ${row.type} | ${codeCell(row.holder)}${row.holderNote} | ${row.component === null ? 'user permissions' : codeCell(row.component)}${row.componentNote} | ${cell(row.gains)} | ${cell(row.loses)} |`,
  );
  const groups = access.groups.map(
    (group) =>
      `| ${codeCell(group.name ?? group.key)}${group.change === 'changed' ? '' : ` (${group.change})`} | ${group.gained.length === 0 ? '–' : group.gained.map((one) => codeCell(namedOf(one))).join(', ')} | ${group.lost.length === 0 ? '–' : group.lost.map((one) => codeCell(namedOf(one))).join(', ')} |`,
  );
  const head = ['', '### Access gained and lost', '', ...accessSentences(access, names)];
  const rowsHead = [
    '',
    `Gains is what ${names.second} gives and ${names.first} does not, and loses the other way round. Of a muting permission set, it is what it takes away from the permission sets of its groups.`,
    '',
    '| Type | Name | Component | Gains | Loses |',
    '| --- | --- | --- | --- | --- |',
  ];
  const groupsHead = ['', '| Group | Holds | No longer holds |', '| --- | --- | --- |'];
  const left = (n: number, one: string, many: string): string[] => [
    '',
    `${count(n, one, many)} not listed here: \`--json\` lists ${n === 1 ? 'it' : 'them all'}.`,
  ];
  const leftRows = (n: number): string[] =>
    left(n, 'row of grants and user permissions is', 'rows of grants and user permissions are');
  const leftGroups = (n: number): string[] => left(n, 'group is', 'groups are');
  const length = (lines: readonly string[]): number => lines.reduce((sum, line) => sum + line.length + 1, 0);
  const reserve =
    access.compared && rows.length + groups.length > 0
      ? length([...head, ...rowsHead, ...leftRows(rows.length), ...groupsHead, ...leftGroups(groups.length)])
      : length(head);
  /** How many of the lines, from the first and at most `MOST_ACCESS_ROWS`, fit into `room` characters. */
  const fitting = (lines: readonly string[], room: number): number => {
    let used = 0;
    let kept = 0;
    for (const line of lines.slice(0, MOST_ACCESS_ROWS)) {
      used += line.length + 1;
      if (used > room) break;
      kept += 1;
    }
    return kept;
  };
  return {
    reserve,
    lines: (room) => {
      const rowsKept = fitting(rows, room);
      const groupsKept = fitting(groups, room - length(rows.slice(0, rowsKept)));
      return [
        ...head,
        ...(rowsKept === 0 ? [] : [...rowsHead, ...rows.slice(0, rowsKept)]),
        ...(rowsKept < rows.length ? leftRows(rows.length - rowsKept) : []),
        ...(groupsKept === 0 ? [] : [...groupsHead, ...groups.slice(0, groupsKept)]),
        ...(groupsKept < groups.length ? leftGroups(groups.length - groupsKept) : []),
      ];
    },
  };
}

/** The line of the Markdown that says how many changes the table leaves out. */
function cutRows(left: number): string {
  return `${count(left, 'more change is', 'more changes are')} not in the table, and no answer is shown, so that the comment stays within the size GitHub takes. The command line shows them all.`;
}

/** The line of the Markdown that says how many answers it leaves out. */
function cutAnswers(left: number): string {
  return `${count(left, 'answer is', 'answers are')} left out, so that the comment stays within the size GitHub takes. The command line shows ${left === 1 ? 'it' : 'them'}.`;
}

/**
 * The path of the file `--markdown` names, relative to the folder the command runs in, once it is clear that it can be
 * written: a file that can be written, or none in a folder that can. This is asked before anything is changed, so that
 * a wrong path costs no snapshot.
 */
function markdownTarget(context: Context, file: string): string {
  const target = resolve(context.io.cwd, file);
  // The configuration and the folder of the workspace are files of OrgLens, which the Markdown would write over. Case
  // is not looked at, as on Windows and macOS.
  const own =
    basename(target).toLowerCase() === SHARED_CONFIG_NAME ||
    target.split(sep).some((part) => part.toLowerCase() === DATA_FOLDER_NAME);
  if (own) {
    throw new UsageError(
      `The file ${file} for --markdown is a file of OrgLens: ${SHARED_CONFIG_NAME} or a file in a folder ${DATA_FOLDER_NAME}.`,
      'Name a file of your own, such as impact.md.',
    );
  }
  try {
    // A name that ends with a separator names a folder, which a file is not written to.
    if (/[\\/]$/.test(file)) throw Object.assign(new Error('A folder.'), { code: 'EISDIR' });
    const found = statSync(target, { throwIfNoEntry: false });
    if (found?.isDirectory() === true) throw Object.assign(new Error('A folder.'), { code: 'EISDIR' });
    if (found === undefined) {
      // The file is made and taken away again, which follows a link and holds on every system, Windows too.
      closeSync(openSync(target, 'wx'));
      rmSync(target);
    } else {
      closeSync(openSync(target, 'r+'));
    }
  } catch (error) {
    const { code } = (error ?? {}) as { code?: unknown };
    throw new UsageError(
      `The file ${file} for --markdown cannot be written${typeof code === 'string' ? ` (${code})` : ''}.`,
      'Name a file in a folder that exists and can be written.',
    );
  }
  return target;
}

/**
 * Writes the Markdown of an answer to the file `--markdown` names. The snapshots are taken by now, so a file that cannot
 * be written all the same, such as on a full disk, is a failure of input and output, not of the command line.
 */
function writeMarkdown(target: string, file: string, text: string): void {
  try {
    writeFileSync(target, text, 'utf8');
  } catch (error) {
    const { code } = (error ?? {}) as { code?: unknown };
    throw new EngineError(
      'WORKSPACE_IO',
      `The file ${file} for --markdown could not be written${typeof code === 'string' ? ` (${code})` : ''}. The two snapshots are taken.`,
      {
        hint: 'Free space or give rights for the file, and ask again.',
        details: { file, ...(typeof code === 'string' ? { code } : {}) },
        cause: error,
      },
    );
  }
}

/** What refers to the changes between two commits of a repository (decision record 0120). */
async function impactOfChanges(context: Context, options: ImpactCommandOptions): Promise<Outcome> {
  const { base, head } = options;
  if (base === undefined || head === undefined) {
    throw new UsageError(
      '--base and --head are given together: the changes lead from the first commit to the second.',
      'Such as: orglens impact --base main --head HEAD',
    );
  }
  if (options.snapshot !== undefined) {
    throw new UsageError(
      '--snapshot does not go with --base and --head: each change is asked about in the snapshot of a commit.',
      'Name the source each change is asked about in with --in, such as the org the repository is deployed to.',
    );
  }
  if (options.outgoing === true) {
    throw new UsageError(
      '--outgoing does not go with --base and --head: the changes are asked what refers to them.',
      'Ask what one component refers to with: orglens impact <component> --outgoing',
    );
  }
  const depth = wholeNumber('--depth', options.depth);
  const limit = wholeNumber('--limit', options.limit);
  // The file of --markdown is checked before any snapshot is taken.
  const file = options.markdown;
  const markdown = file === undefined ? undefined : { file, target: markdownTarget(context, file) };
  const workspace = await workspaceOf(context);
  const source = onlyGitSource(options.source, await workspace.sources.list());
  const report = await workspace.impactOfChanges(source, {
    base,
    head,
    in: options.in,
    depth,
    minConfidence: options.minConfidence,
    packages: options.packages,
    limit,
  });
  // The options that change an answer, so that the command the text suggests for one change asks the same question.
  const asked = [
    depth === undefined ? null : `--depth ${String(depth)}`,
    options.minConfidence === undefined || options.minConfidence === 'possible'
      ? null
      : `--min-confidence ${options.minConfidence}`,
    options.packages === true ? '--packages' : null,
    limit === undefined ? null : `--limit ${String(limit)}`,
  ]
    .filter((option) => option !== null)
    .join(' ');
  const calls = options.calls !== false;
  const { failOn } = options;
  if (markdown !== undefined) {
    writeMarkdown(markdown.target, markdown.file, changesMarkdown(report, cliVersion(), calls, asked, failOn));
  }
  return {
    data: report,
    lines: changesLines(report, calls, asked, failOn),
    // A gate that a verdict breaches says no, whatever else the answer may miss (decision record 0123).
    exitCode:
      failOn !== undefined && breaching(report.counts.verdicts, failOn) > 0
        ? EXIT.gate
        : report.mayMiss
          ? EXIT.partial
          : EXIT.ok,
  };
}

/**
 * What refers to a component, or what it refers to. Without a component, what refers to the changes between the
 * commits of `--base` and `--head`.
 */
export async function impact(
  context: Context,
  component: string | undefined,
  options: ImpactCommandOptions,
): Promise<Outcome> {
  const changes =
    options.base !== undefined ||
    options.head !== undefined ||
    options.in !== undefined ||
    options.markdown !== undefined;
  if (component !== undefined && changes) {
    throw new UsageError(
      'A component is asked about alone: --base, --head, --in and --markdown are for the changes between two commits, without one.',
      'Leave out the component, or --base, --head, --in and --markdown.',
    );
  }
  if (component !== undefined && options.failOn !== undefined && options.change === undefined) {
    throw new UsageError(
      '--fail-on needs verdicts: it goes with --change, or with --base and --head, where a removed component is judged on its delete and a field whose type changes on that change.',
      'Such as: orglens impact Invoice__c.Amount__c --change delete --fail-on refused',
    );
  }
  if (component === undefined && options.change !== undefined) {
    throw new UsageError(
      '--change is for a component asked about alone, and does not go with --base and --head.',
      'Name the component, such as: orglens impact Invoice__c.Amount__c --change delete',
    );
  }
  if (component === undefined) {
    if (changes) return impactOfChanges(context, options);
    throw new UsageError(
      'Name the component to ask about, or the two commits whose changes to ask about with --base and --head.',
      'Such as: orglens impact Invoice__c.Amount__c, or: orglens impact --base main --head HEAD',
    );
  }
  const snapshotId = snapshotNumber(options.snapshot);
  const depth = wholeNumber('--depth', options.depth);
  const limit = wholeNumber('--limit', options.limit);
  const change = changeOption(options.change);
  if (change !== undefined && options.outgoing === true) {
    throw new UsageError(
      'A change is judged on what refers to the component, and --outgoing asks what it refers to.',
      'Leave out --outgoing or --change.',
    );
  }
  const workspace = await workspaceOf(context);
  const source = onlySource(options.source, await workspace.sources.list());
  const report = await workspace.impact(source, component, {
    snapshot: snapshotId,
    depth,
    minConfidence: options.minConfidence,
    outgoing: options.outgoing,
    packages: options.packages,
    limit,
    change,
  });
  const { failOn } = options;
  return {
    data: report,
    lines: afterFirst(
      impactLines(report, options.calls !== false, failOn),
      shownOnAccount(component, report.component),
    ),
    // The answer is there. It may miss something of a type it covers, which a script must be able to tell. A gate that a
    // verdict breaches says no, whatever else the answer may miss (decision record 0123).
    exitCode:
      failOn !== undefined && breaching(report.verdicts, failOn) > 0
        ? EXIT.gate
        : report.mayMiss
          ? EXIT.partial
          : EXIT.ok,
  };
}

/** The options of `access`, as the argument parser delivers them. */
export interface AccessCommandOptions {
  readonly source?: string | undefined;
  readonly snapshot?: string | undefined;
}

/** What a grant or a muting permission set gives: its access, or `yes` for the one access there is. */
const accessCell = (access: readonly string[] | null): string => (access === null ? 'yes' : access.join(', '));

/** A profile, a permission set or a group by its name, or its key where the snapshot does not hold it. */
const holderName = (holder: { readonly key: string; readonly name: string | null }): string =>
  holder.name ?? holder.key;

/** Where something stands in a file. */
const placeIn = (file: string | null, line: number | null): string =>
  file === null ? 'no place' : `${file}${line === null ? '' : `:${String(line)}`}`;

/** What each group that holds a permission set gives of it, as rows: the set, the group and what is taken away. */
function groupRows(set: string, groups: readonly AccessThroughGroup[]): string[][] {
  return groups.map((group) => [
    set,
    group.name ?? group.group,
    group.mutedBy.length === 0 ? 'none' : group.mutedBy.map(holderName).join(', '),
    group.nothingLeft ? 'all of it' : group.takesAway.length === 0 ? 'nothing' : group.takesAway.join(', '),
  ]);
}

/** The permission sets that give access through a group, with what the muting permission sets of each take away. */
function groupLines(
  holders: readonly {
    readonly key: string;
    readonly name: string | null;
    readonly groups: readonly AccessThroughGroup[];
  }[],
  sentence: string,
): string[] {
  const rows = holders.flatMap((holder) => groupRows(holderName(holder), holder.groups));
  if (rows.length === 0) return [];
  return ['', sentence, ...table(['PERMISSION SET', 'GROUP', 'MUTED BY', 'TAKES AWAY'], rows)];
}

/** How a statement runs where the code says so, and where it says so (decision record 0130). */
function runsCell(code: AccessReport['code'][number]): string {
  if (code.runs === null || code.mark === null) return '-';
  const { mark } = code;
  const at =
    mark.file === code.file ? `${String(mark.line)}:${String(mark.column)}` : `${mark.file}:${String(mark.line)}`;
  return `${code.runs} (${code.how ?? 'unknown'} at ${at})`;
}

/**
 * Who may run a flow beside those a grant names, and how many profiles and permission sets hold a user permission for it
 * (decision records 0247 and 0248).
 */
function flowRunLine({ restricted, status, trigger }: NonNullable<AccessReport['flow']>, holders: number): string {
  const run = 'RunFlow ("Run Flows" in Setup)';
  const manage = 'ManageInteraction ("Manage Flow")';
  if (trigger !== null) {
    return `Salesforce starts the flow itself (${trigger}), and not a user, so the answer does not look for who holds the user permission ${run} or ${manage}.`;
  }
  const active = status === null || status === 'Active';
  const notActive = active
    ? ''
    : `The flow is not active (${status}). By the documentation of Salesforce, only a user who holds the user permission ${manage} can run it while it is not active. `;
  if (restricted === true) {
    return `${notActive}The flow restricts who runs it to the profiles and the permission sets that grant it. By the documentation of Salesforce, neither the user permission ${run} nor ${manage} lets a user run it without such a grant.`;
  }
  const lets = `${active ? '' : 'once it is active, '}each of the user permissions ${run} and ${manage} lets a user run it without a grant`;
  const why =
    restricted === null
      ? 'Whether the flow restricts who runs it is not known from the snapshot. If it does not,'
      : 'The flow does not restrict who runs it, so';
  const held =
    holders === 0
      ? 'No profile and no permission set holds either of the two permissions.'
      : `${count(holders, 'profile or permission set holds', 'profiles and permission sets hold')} at least one of the two permissions:`;
  return `${notActive}${why} ${lets}. So does the checkbox "Flow User" of a user, which is kept in the record of the user and not read. ${held}`;
}

/** The lines of text of an answer about access (decision record 0131). Exported for the test of an analysis by an older version. */
export function accessLines(report: AccessReport): string[] {
  const { component, snapshot, notCovered } = report;
  const named = `${component.key}${component.name === null ? '' : ` (${component.name})`}`;
  const objectOrField = component.type === 'CustomObject' || component.type === 'CustomField';
  const lines = [
    `Who is given access to ${named}, in snapshot #${String(snapshot.id)} of "${snapshot.source}".`,
    ...definitionsLines(snapshot.definitionsFrom),
  ];
  if (component.package !== null) {
    lines.push(`It is of the managed package ${component.package}, which is installed in the org.`);
  }
  if (report.sameName.length > 0) {
    lines.push(
      `The name also fits ${report.sameName.join(', ')}. The answer is about ${component.type === 'Flow' ? 'the flow' : 'the object'}. To ask about ${report.sameName.length === 1 ? 'the other' : 'another'}, name it by its key.`,
    );
  }
  const reasons = gapReasons(notCovered);
  if (report.flow?.restricted === null && report.flow.trigger === null) {
    reasons.push('the snapshot does not tell whether the flow restricts who runs it');
  }
  lines.push(
    reasons.length === 0
      ? `The answer is complete: the profiles, the permission sets, their groups and the muting permission sets${objectOrField ? ', and the classes and the triggers,' : ''} were analysed, without an error or a warning that bears on it.`
      : `The answer is not complete: ${reasons.join(', and ')}. The details are below the answer.`,
  );
  lines.push(
    'No user is named: which users hold a profile or a permission set is kept in records of the org, which OrgLens does not read. The answer is about permissions, not about which records a user sees: sharing rules, roles, queues and the owners of records are not read.',
  );

  // The grants, profiles first, and what each group gives of a permission set it holds.
  const { grants } = report;
  lines.push('');
  if (grants.length === 0) {
    // Of a flow, what follows can give access all the same.
    lines.push(
      `No profile and no permission set grants it${component.type === 'Flow' ? ' by an entry of its own' : ''}.`,
    );
  } else {
    const profiles = grants.filter((grant) => grant.type === 'Profile').length;
    const sets = grants.length - profiles;
    const who = [
      profiles > 0 ? count(profiles, 'profile', 'profiles') : null,
      sets > 0 ? count(sets, 'permission set', 'permission sets') : null,
    ]
      .filter((one) => one !== null)
      .join(' and ');
    lines.push(`${who} ${grants.length === 1 ? 'grants' : 'grant'} it:`);
    const ofPackages = grants.some((grant) => grant.package !== null);
    lines.push(
      ...table(
        ['TYPE', 'NAME', ...(ofPackages ? ['PACKAGE'] : []), 'ACCESS', 'WHERE'],
        grants.map((grant) => [
          grant.type,
          holderName(grant),
          ...(ofPackages ? [grant.package ?? 'none'] : []),
          accessCell(grant.access),
          placeIn(grant.file, grant.line),
        ]),
      ),
    );
    lines.push(
      ...groupLines(
        grants.filter((grant) => grant.type === 'PermissionSet'),
        'A permission set gives it also to the users of each group that holds it, less what the muting permission sets of the group take away:',
      ),
    );
  }
  if (report.muted.length > 0) {
    lines.push(
      '',
      `${count(report.muted.length, 'muting permission set takes', 'muting permission sets take')} something of it away from the permission sets of ${report.muted.length === 1 ? 'its groups' : 'their groups'}:`,
      ...table(
        ['NAME', 'TAKES AWAY', 'GROUPS', 'WHERE'],
        report.muted.map((one) => [
          holderName(one),
          accessCell(one.access),
          one.groups.length === 0 ? 'none' : one.groups.map(holderName).join(', '),
          placeIn(one.file, one.line),
        ]),
      ),
    );
  }

  // What can give access without a grant: the answer names it and does not decide what it gives of an object or a
  // field. Of a flow it says what the user permissions do (decision records 0247 and 0248).
  const { user, ofObject } = report.withoutGrantLookedFor;
  if (report.flow !== null) lines.push('', flowRunLine(report.flow, report.withoutGrant.length));
  if (objectOrField) {
    const looked = [
      user.length > 0 ? `the user permission${user.length === 1 ? '' : 's'} ${user.join(' and ')}` : null,
      ofObject.length > 0 ? `${ofObject.join(' and ')} in a grant of its object` : null,
    ]
      .filter((one) => one !== null)
      .join(', and ');
    const holders = report.withoutGrant.length;
    lines.push(
      '',
      `Without a grant, a profile or a permission set can give access to it with ${looked}. ${
        holders === 0
          ? 'No profile and no permission set holds one of them.'
          : `${count(holders, 'profile or permission set holds', 'profiles and permission sets hold')} one of them, and the answer does not decide what ${holders === 1 ? 'it gives' : 'they give'}:`
      }`,
    );
  }
  if (report.withoutGrant.length > 0) {
    lines.push(
      ...table(
        ['TYPE', 'NAME', 'HOLDS'],
        report.withoutGrant.map((one) => [
          one.type,
          holderName(one),
          [...one.userPermissions, ...one.ofObject.map((what) => `${what} of the object`)].join(', '),
        ]),
      ),
      ...groupLines(
        report.withoutGrant.filter((one) => one.type === 'PermissionSet'),
        'A permission set holds it also for the users of each group that holds it, less what the muting permission sets of the group take away:',
      ),
    );
  }

  // The code that reads and writes it, with the sharing of its class and how each statement runs (decision record
  // 0130).
  if (objectOrField) {
    const { code } = report;
    lines.push('');
    if (code.length === 0) {
      lines.push('No class and no trigger reads or writes it, as far as they were analysed.');
    } else {
      const members = new Set(code.map((one) => one.from)).size;
      const tests = code.some((one) => one.test);
      // A class that an analysis before decision record 0130 read keeps no keyword of sharing.
      const unknown = new Set(code.filter((one) => one.class !== null && one.sharing === null).map((one) => one.class));
      lines.push(
        `Apex reads or writes it at ${count(code.length, 'place', 'places')}, in ${count(members, 'member', 'members')}. SHARING is the keyword of the class of the member, and RUNS how the statement runs where the code says so. A statement without RUNS runs in system mode, or how it runs is not known.`,
        ...(unknown.size === 0
          ? []
          : [
              `The analysis of the snapshot kept no keyword of sharing for ${count(unknown.size, 'class', 'classes')}, and no RUNS, as an analysis by an older version of OrgLens does. Analyse it again with: orglens analyse ${snapshot.source} --snapshot ${String(snapshot.id)}`,
            ]),
        ...table(
          ['MEMBER', ...(tests ? ['TEST'] : []), 'SHARING', 'API', 'CONFIDENCE', 'KIND', 'VIA', 'RUNS', 'WHERE'],
          code.map((one) => [
            one.from,
            ...(tests ? [one.test ? 'yes' : 'no'] : []),
            one.class === null ? 'trigger' : (one.sharing ?? 'unknown'),
            one.apiVersion ?? '-',
            one.confidence,
            one.op === null ? one.kind : `${one.kind} (${one.op})`,
            one.via ?? '-',
            runsCell(one),
            placeIn(one.file, one.line),
          ]),
        ),
      );
    }
  }

  lines.push(
    ...notCoveredLines(
      notCovered,
      snapshot,
      'Not analysed yet, or only in part. A component of these types may give access to it, or read or write it, and not be in the answer:',
    ),
  );
  return lines;
}

/**
 * Where a field as an account shows it, `Account.Level__pc`, found the field of the contact (decision record 0218), a
 * line that says so: the answer is about a component of another name.
 */
function shownOnAccount(asked: string, component: { readonly key: string; readonly name: string | null }): string[] {
  const named = asked.trim();
  return /^(?:customfield:)?(?:account|personaccount|businessaccount)\.\w+__pc$/i.test(named) &&
    component.key.toLowerCase().startsWith('customfield:contact.')
    ? [
        `${named} is a field of the contact as an account shows it: the answer is about ${component.name ?? component.key}.`,
      ]
    : [];
}

/** The lines, with more after the first. */
function afterFirst(lines: readonly string[], more: readonly string[]): string[] {
  return [...lines.slice(0, 1), ...more, ...lines.slice(1)];
}

/** Answers who is given access to a component, and for an object or a field the code that reads or writes it. */
export async function access(context: Context, component: string, options: AccessCommandOptions): Promise<Outcome> {
  const snapshotId = snapshotNumber(options.snapshot);
  const workspace = await workspaceOf(context);
  const source = onlySource(options.source, await workspace.sources.list());
  const report = await workspace.access(source, component, { snapshot: snapshotId });
  return {
    data: report,
    lines: afterFirst(accessLines(report), shownOnAccount(component, report.component)),
    exitCode: report.mayMiss ? EXIT.partial : EXIT.ok,
  };
}

/** The options of `show`, as the argument parser delivers them. */
export interface ShowCommandOptions {
  readonly source?: string | undefined;
  readonly snapshot?: string | undefined;
  readonly only?: string | undefined;
}

/** Shows what is inside a component of a snapshot (decision record 0243). */
export async function show(context: Context, component: string, options: ShowCommandOptions): Promise<Outcome> {
  const snapshotId = snapshotNumber(options.snapshot);
  const workspace = await workspaceOf(context);
  const source = onlySource(options.source, await workspace.sources.list());
  const report = await workspace.show(source, component, { snapshot: snapshotId, only: options.only });
  return {
    data: report,
    lines: showLines(report, shownOnAccount(component, report.component)),
    // The answer is there, and something of the component is not in it.
    exitCode: report.complete ? EXIT.ok : EXIT.partial,
  };
}

/** The options of `list`, as the argument parser delivers them. */
export interface ListCommandOptions {
  readonly source?: string | undefined;
  readonly snapshot?: string | undefined;
  readonly match?: string | undefined;
}

/** Lists the components of a type that a snapshot holds (decision record 0243). */
export async function list(context: Context, type: string, options: ListCommandOptions): Promise<Outcome> {
  const snapshotId = snapshotNumber(options.snapshot);
  if (options.match === '') {
    throw new UsageError('--match takes a text that the names hold, and the text is empty.');
  }
  const workspace = await workspaceOf(context);
  const source = onlySource(options.source, await workspace.sources.list());
  const report = await workspace.list(source, type, { snapshot: snapshotId, match: options.match });
  return {
    data: report,
    lines: listLines(report),
    // The list is there, and the source has components of the type that are not in it.
    exitCode: report.complete ? EXIT.ok : EXIT.partial,
  };
}

/** A side of `compare` as the command line gives it: a source, and after `@` the number of one of its snapshots. */
function compareSide(text: string): CompareSide {
  const at = text.lastIndexOf('@');
  if (at === -1) return { source: text };
  const number = text.slice(at + 1);
  if (at === 0 || !/^[1-9][0-9]{0,14}$/.test(number)) {
    throw new UsageError(
      `"${text}" is not a side of a comparison.`,
      'A side is the name of a source, or the name and "@" and the number of a snapshot, such as prod@12.',
    );
  }
  return { source: text.slice(0, at), snapshot: Number(number) };
}

/**
 * The side a source is held against where it is named alone: the org or the sandbox a repository `tracks`, or the
 * org a sandbox is a sandbox of (decision record 0115).
 */
function againstOf(side: CompareSide, declared: readonly SourceDeclaration[]): CompareSide {
  const source = declared.find((one) => one.name === side.source);
  // A source that is not declared is held against itself, and the engine refuses it as it does for every command.
  if (source === undefined) return side;
  const against = source.kind === 'git' ? source.tracks : source.kind === 'sandbox' ? source.sandboxOf : null;
  if (against !== null) return { source: against };
  const why =
    source.kind === 'git'
      ? `The source "${source.name}" tracks no org or sandbox (tracks in orglens.toml)`
      : source.kind === 'sandbox'
        ? `The sandbox "${source.name}" names no org it is a sandbox of (sandbox_of in orglens.toml)`
        : `The source "${source.name}" is an org, which is held against nothing by default`;
  throw new UsageError(
    `${why}. Name both sides.`,
    'orglens compare <first> <second>, such as: orglens compare prod repo',
  );
}

/** At most this many names of a type are listed among the components one side holds alone. */
const MOST_NAMES_SHOWN = 20;
/** At most this many differences, references and parts are listed for a changed component, each. */
const MOST_DIFFERENCES_SHOWN = 10;
/** At most this many characters of a value are shown. */
const LONGEST_VALUE_SHOWN = 60;

const snapshotName = (snapshot: ComparedSnapshot): string => `snapshot #${String(snapshot.id)} of "${snapshot.source}"`;

/** A value of an element on one line, cut where it is long. */
function valueShown(value: string | null): string {
  if (value === null) return 'nothing';
  const one = value.replace(/\s+/g, ' ').trim();
  return JSON.stringify(one.length > LONGEST_VALUE_SHOWN ? `${one.slice(0, LONGEST_VALUE_SHOWN - 1)}…` : one);
}

/** The number of the first line where two texts differ. */
function firstLineThatDiffers(first: string, second: string): number {
  const one = first.split('\n');
  const other = second.split('\n');
  let line = 0;
  while (line < one.length && line < other.length && one[line] === other[line]) line += 1;
  return line + 1;
}

/** What a difference says, without its place. */
function differenceShown(
  difference: ComparisonDifference,
  label: Readonly<Record<'first' | 'second', string>>,
): string {
  const { change, first, second } = difference;
  if (change === 'order') return 'the same entries in another order';
  if (change === 'added') return `only ${label.second} has it: ${valueShown(second)}`;
  if (change === 'removed') return `only ${label.first} has it: ${valueShown(first)}`;
  // A file read as text differs as a whole. The first line that differs says more than its first characters.
  if (difference.type === '' && first !== null && second !== null) {
    return `the text differs from line ${String(firstLineThatDiffers(first, second))}`;
  }
  if (difference.type === '' && difference.at === '') return 'the content differs';
  return `${valueShown(first)} -> ${valueShown(second)}`;
}

/** At most `most` lines of a list, and a line that says how many are left out. */
function someOf(lines: readonly string[], most: number, indent: string): string[] {
  if (lines.length <= most) return [...lines];
  return [...lines.slice(0, most), `${indent}and ${String(lines.length - most)} more: --json lists them all`];
}

/**
 * At most this many rows of grants and user permissions, and of groups, are listed of the access two snapshots give.
 * The JSON holds them all.
 */
const MOST_ACCESS_ROWS = 50;

/** A row of what a holder gains and loses: of a grant, or of its user permissions. */
interface AccessRow {
  readonly type: string;
  /** The name of the holder. */
  readonly holder: string;
  /** ` (added)` or ` (removed)` where a side holds the holder alone, else empty. */
  readonly holderNote: string;
  /** The key of the component, or `null` for the user permissions. */
  readonly component: string | null;
  /** ` (added)` or ` (removed)` where a side defines the component alone, else empty. */
  readonly componentNote: string;
  readonly gains: string;
  readonly loses: string;
}

/** What a list of access words says in a cell: the words, `access` for the one access there is, `-` for none. */
const accessWords = (words: readonly string[] | null): string =>
  words === null ? 'access' : words.length === 0 ? '-' : words.join(', ');

/** The rows of the grants and the user permissions that differ, holder by holder, as the report orders them. */
function accessRows(access: ComparisonAccess): AccessRow[] {
  return access.holders.flatMap((holder) => {
    const of = {
      type: holder.type,
      holder: holder.name ?? holder.key,
      holderNote: holder.change === 'changed' ? '' : ` (${holder.change})`,
    };
    const permissions = holder.userPermissions;
    return [
      ...holder.grants.map((grant) => ({
        ...of,
        component: grant.key,
        componentNote: grant.component === null ? '' : ` (${grant.component})`,
        gains: accessWords(grant.gained),
        loses: accessWords(grant.lost),
      })),
      ...(permissions.gained.length + permissions.lost.length === 0
        ? []
        : [
            {
              ...of,
              component: null,
              componentNote: '',
              gains: accessWords(permissions.gained),
              loses: accessWords(permissions.lost),
            },
          ]),
    ];
  });
}

/** The name of a group or a set of a group, as a side spells it. */
const namedOf = (one: { readonly key: string; readonly name: string | null }): string => one.name ?? one.key;

/**
 * What a report of access says before its tables: how many holders and groups differ, that no user is named, and
 * what is not compared. `names` name the two sides.
 */
function accessSentences(access: ComparisonAccess, names: Readonly<Record<'first' | 'second', string>>): string[] {
  if (!access.compared) {
    return [
      `The access of ${names.second} is not held against ${names.first}: a grant is a reference of the analysis, and what the analyses found is not compared.`,
    ];
  }
  const holders = access.holders.length;
  const groups = access.groups.length;
  const who =
    holders === 0
      ? 'no profile, permission set or muting permission set gains or loses access'
      : `${count(holders, 'profile, permission set or muting permission set gains', 'profiles, permission sets and muting permission sets gain')} or ${holders === 1 ? 'loses' : 'lose'} access`;
  const lines = [
    `Access of ${names.second} held against ${names.first}: ${who}${groups === 0 ? '' : `, and ${count(groups, 'permission set group holds', 'permission set groups hold')} other sets`}. No user is named: which users hold a profile or a permission set is kept in records of the org, which OrgLens does not read.`,
  ];
  for (const side of ['first', 'second'] as const) {
    const codes = access.warnings.filter((warning) => warning.side === side).map((warning) => warning.code);
    if (codes.length > 0) {
      lines.push(
        `The profiles and permission sets of ${names[side]} may hold less than the org gives: its reading has the ${codes.length === 1 ? 'warning' : 'warnings'} ${codes.join(' and ')}.`,
      );
    }
  }
  if (access.outside > 0) {
    lines.push(
      `${count(access.outside, 'grant or set of a group that only an org holds is', 'grants and sets of groups that only an org holds are')} of components the repository does not define, which an org writes for every component it was read with: no difference.`,
    );
  }
  if (access.notRead > 0) {
    lines.push(
      `${count(access.notRead, 'grant, holder, group or set of a group is', 'grants, holders, groups and sets of groups are')} of what a side did not read, and not compared.`,
    );
  }
  return lines;
}

/** The text of the access two snapshots give (decision record 0132), after what else a report says. */
function accessChangeLines(access: ComparisonAccess, names: Readonly<Record<'first' | 'second', string>>): string[] {
  const lines = ['', ...accessSentences(access, names)];
  const rows = accessRows(access);
  if (rows.length > 0) {
    lines.push(
      `GAINS is what ${names.second} gives and ${names.first} does not, and LOSES the other way round. Of a muting permission set, it is what it takes away from the permission sets of its groups.`,
      ...someOf(
        table(
          ['TYPE', 'NAME', 'COMPONENT', 'GAINS', 'LOSES'],
          rows.map((row) => [
            row.type,
            `${row.holder}${row.holderNote}`,
            `${row.component ?? 'user permissions'}${row.componentNote}`,
            row.gains,
            row.loses,
          ]),
        ),
        MOST_ACCESS_ROWS + 1,
        '',
      ),
    );
  }
  if (access.groups.length > 0) {
    lines.push(
      '',
      'A permission set gives what it grants to the users of each group that holds it, less what the muting permission sets of the group take away:',
      ...someOf(
        table(
          ['GROUP', 'HOLDS', 'NO LONGER HOLDS'],
          access.groups.map((group) => [
            `${group.name ?? group.key}${group.change === 'changed' ? '' : ` (${group.change})`}`,
            group.gained.length === 0 ? '-' : group.gained.map(namedOf).join(', '),
            group.lost.length === 0 ? '-' : group.lost.map(namedOf).join(', '),
          ]),
        ),
        MOST_ACCESS_ROWS + 1,
        '',
      ),
    );
  }
  return lines;
}

/** The references a component holds on one side only, at most `MOST_DIFFERENCES_SHOWN`. */
function referenceLines(component: ComparisonComponent, label: Readonly<Record<'first' | 'second', string>>): string[] {
  return someOf(
    component.references.map(
      (reference) =>
        `  reference only in ${label[reference.side]}: ${reference.from} ${reference.kind} ${reference.to}${reference.op === null ? '' : ` (${reference.op})`}`,
    ),
    MOST_DIFFERENCES_SHOWN,
    '  ',
  );
}

/** What each kind of line of the table of defaults explains, in the text of a comparison. */
const EXPLAINED_AS: Readonly<Record<NonNullable<ComparisonDifference['explained']>['kind'], string>> = {
  default: 'what Salesforce writes where a file gives nothing',
  anyValue: 'what Salesforce works out itself',
  nothing: 'entries of permissions that give nothing',
  outside: 'entries of permissions of an org for what the other side does not define',
};

/** The lines of a changed component. */
function changedLines(component: ComparisonComponent, label: Readonly<Record<'first' | 'second', string>>): string[] {
  // A member or an element on one side only is a part, which is listed once. The members of an inner class that is
  // added or removed come and go with it, and are not listed apart (decision record 0119).
  const listed = new Set<string>(component.parts.map((part) => part.key));
  const comeAndGo = component.parts.filter((part) => part.change !== 'changed').map((part) => `${part.key}/`);
  const only = component.parts.length > 0 && !component.itself ? ': only its parts differ' : '';
  const lines = [
    `${component.key} (${component.fullName})${only}${component.mayBeDefault ? ': every difference may be a default the table does not know' : ''}`,
  ];
  for (const file of component.files) {
    if (file.first === null || file.second === null) {
      const side = file.first === null ? 'second' : 'first';
      lines.push(`  file only in ${label[side]}: ${file.first ?? file.second ?? ''}`);
      continue;
    }
    lines.push(`  file ${file.first === file.second ? file.first : `${file.first} and ${file.second}`}`);
    const unexplained = file.differences.filter((difference) => difference.explained === null);
    lines.push(
      ...someOf(
        unexplained.map(
          (difference) =>
            `    ${difference.at === '' ? 'the whole file' : difference.at}: ${differenceShown(difference, label)}${difference.mayBeDefault ? ' (may be a default)' : ''}`,
        ),
        MOST_DIFFERENCES_SHOWN,
        '    ',
      ),
    );
    const explained = file.differences.length - unexplained.length;
    if (explained > 0) {
      // What the table explains, by kind, each with its number where there are several kinds.
      const kinds = new Map<keyof typeof EXPLAINED_AS, number>();
      for (const { explained: line } of file.differences) {
        if (line !== null) kinds.set(line.kind, (kinds.get(line.kind) ?? 0) + 1);
      }
      const what = [...kinds]
        .map(([kind, many]) => `${EXPLAINED_AS[kind]}${kinds.size > 1 ? ` (${String(many)})` : ''}`)
        .join(', ');
      lines.push(
        `    and ${count(explained, 'difference', 'differences')} that the table of defaults explains: ${what}`,
      );
    }
  }
  lines.push(
    ...someOf(
      component.parts.map((part) =>
        part.change === 'changed'
          ? `  part that differs: ${part.key}`
          : `  part only in ${label[part.change === 'added' ? 'second' : 'first']}: ${part.key}`,
      ),
      MOST_DIFFERENCES_SHOWN,
      '  ',
    ),
    ...referenceLines(component, label),
    ...someOf(
      component.analysed
        .filter((part) => !listed.has(part.key) && !comeAndGo.some((above) => part.key.startsWith(above)))
        .map((part) => `  only the analysis of ${label[part.side]} holds ${part.key}`),
      MOST_DIFFERENCES_SHOWN,
      '  ',
    ),
  );
  return lines;
}

/** The names of components by type, at most `MOST_NAMES_SHOWN` of each type. */
function namesByType(components: readonly { readonly type: string; readonly fullName: string }[]): string[] {
  const byType = new Map<string, string[]>();
  for (const { type, fullName } of components) {
    const names = byType.get(type);
    if (names === undefined) byType.set(type, [fullName]);
    else names.push(fullName);
  }
  return [...byType].map(([type, names]) => {
    const shown = names.slice(0, MOST_NAMES_SHOWN).join(', ');
    const more = names.length > MOST_NAMES_SHOWN ? `, and ${String(names.length - MOST_NAMES_SHOWN)} more` : '';
    return `  ${type} (${String(names.length)}): ${shown}${more}`;
  });
}

const NOT_READ_BECAUSE: Readonly<Record<ComparisonNotRead['reason'], string>> = {
  notRetrieved: 'which listed them, or what they are part of, and did not hand them out',
  typeNotRead: 'which did not list or read their type',
  readErrors: 'which has errors of its reading that name their type or no type, so it may lack them for those',
};

/** The text of a comparison. */
function compareLines(report: ComparisonReport): string[] {
  const { first, second } = report;
  const names = { first: snapshotName(first), second: snapshotName(second) };
  // A side is named by its source, or by the number of its snapshot where both are of one source.
  const label =
    first.source === second.source
      ? { first: `#${String(first.id)}`, second: `#${String(second.id)}` }
      : { first: `"${first.source}"`, second: `"${second.source}"` };
  const capital = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
  const lines = [`${capital(names.second)} held against ${names.first}.`];
  // A sandbox takes the new org of its refresh (decision record 0109), and keeps the snapshots of the old one. An org id
  // has 15 characters, or 18 with a suffix that repeats the case of the first 15.
  const otherOrg =
    first.orgId !== null && second.orgId !== null && first.orgId.slice(0, 15) !== second.orgId.slice(0, 15);
  if (otherOrg && first.source === second.source) {
    lines.push(
      `The two snapshots are of two orgs, ${first.orgId} and ${second.orgId}: the source took a new org between them, as a sandbox does after its refresh.`,
    );
  }

  // Where the analyses are not compared for it, a line below says what each side used.
  if (report.analysis !== 'otherOrgDefinitions') {
    const [ofFirst, ofSecond] = [first, second].map((side) => definitionsLines(side.definitionsFrom));
    if (first.definitionsFrom?.snapshot === second.definitionsFrom?.snapshot) lines.push(...(ofFirst ?? []));
    else {
      for (const [side, said] of [
        ['first', ofFirst],
        ['second', ofSecond],
      ] as const) {
        lines.push(...(said ?? []).map((line) => line.replace('the repository', names[side])));
      }
    }
  }

  const analysed = report.analysis === 'compared';
  const gaps: string[] = [];
  for (const side of ['first', 'second'] as const) {
    const snapshot = report[side];
    if (snapshot.status === 'partial') gaps.push(`${names[side]} is partial`);
    if (analysed && snapshot.analysisErrors > 0) {
      gaps.push(`the analysis of ${names[side]} had ${count(snapshot.analysisErrors, 'error', 'errors')}`);
    }
    if (snapshot.filesNotPlaced > 0) {
      gaps.push(
        `${count(snapshot.filesNotPlaced, 'file', 'files')} of ${names[side]} ${snapshot.filesNotPlaced === 1 ? 'belongs' : 'belong'} to no component and ${snapshot.filesNotPlaced === 1 ? 'is' : 'are'} not compared`,
      );
    }
    if (snapshot.componentsNotPlaced > 0) {
      gaps.push(
        `the files or parts of ${count(snapshot.componentsNotPlaced, 'component', 'components')} of ${names[side]} cannot be read as metadata`,
      );
    }
  }
  lines.push(
    report.complete
      ? 'Both snapshots are complete.'
      : // A snapshot held against itself would be named twice.
        `The comparison is not complete: ${[...new Set(gaps)].join(', and ')}. Only what both hold is compared.`,
  );
  if (analysed) {
    lines.push('What the analyses found is compared too: both snapshots were analysed by one version of OrgLens.');
  } else if (report.analysis === 'notAnalysed') {
    // A snapshot held against itself is named once.
    const sides = (['first', 'second'] as const).filter(
      (side) => report[side].analysedBy === null && (side === 'first' || first.id !== second.id),
    );
    lines.push(
      `Only the files are compared: ${sides.map((side) => names[side]).join(' and ')} ${sides.length === 1 ? 'is' : 'are'} not analysed. To analyse ${sides.length === 1 ? 'it' : 'them'}, run ${sides
        .map((side) => `orglens analyse ${report[side].source} --snapshot ${String(report[side].id)}`)
        .join(' and ')}.`,
    );
  } else if (report.analysis === 'otherOrgDefinitions') {
    const used = (['first', 'second'] as const).map((side) => {
      const from = report[side].definitionsFrom;
      return `${names[side]} with ${from === null ? 'no definitions of an org' : `the definitions of ${definitionsText(from)}`}`;
    });
    lines.push(
      `Only the files are compared: ${used.join(' and ')} were analysed, so the analyses can differ where the files do not. To analyse both with the same definitions, run ${(
        ['first', 'second'] as const
      )
        .map((side) => `orglens analyse ${report[side].source} --snapshot ${String(report[side].id)}`)
        .join(' and ')}.`,
    );
  } else {
    lines.push(
      `Only the files are compared: the two snapshots were analysed by two versions of OrgLens, ${first.analysedBy ?? ''} and ${second.analysedBy ?? ''}, which may find other references in the same files. orglens analyse analyses a snapshot again with this version.`,
    );
  }

  const total = (field: Exclude<keyof ComparisonReport['types'][number], 'type'>): number =>
    report.types.reduce((sum, type) => sum + type[field], 0);
  lines.push(
    '',
    `${String(total('changed'))} changed, ${String(total('added'))} added, ${String(total('removed'))} removed, ${String(total('same'))} the same.`,
  );
  if (total('added') + total('removed') > 0) {
    lines.push(`Added: only in ${names.second}. Removed: only in ${names.first}.`);
  }
  if (total('sameButForDefaults') > 0) {
    lines.push(
      `${count(total('sameButForDefaults'), 'component', 'components')} of those that are the same ${total('sameButForDefaults') === 1 ? 'has files that differ' : 'have files that differ'} only where the table of defaults explains it: what Salesforce writes where a file gives nothing or works out itself, and entries of permissions that give nothing or that an org holds for what the other side does not define.`,
    );
  }
  if (total('sameButForReferences') > 0) {
    lines.push(
      `${count(total('sameButForReferences'), 'component', 'components')} of those that are the same ${total('sameButForReferences') === 1 ? 'holds references' : 'hold references'} that the analysis of one side found and that of the other not, listed below. A reference can differ where what it names differs, and does not make a component changed.`,
    );
  }
  if (report.types.length > 0) {
    const notRead = total('notRead') > 0;
    lines.push(
      '',
      ...table(
        ['TYPE', 'SAME', 'CHANGED', 'ADDED', 'REMOVED', ...(notRead ? ['NOT READ'] : [])],
        report.types.map((type) => [
          type.type,
          String(type.same),
          String(type.changed),
          String(type.added),
          String(type.removed),
          ...(notRead ? [String(type.notRead)] : []),
        ]),
      ),
    );
  }
  if (report.retrieveDependent.length > 0) {
    const differ = report.retrieveDependent.reduce((sum, one) => sum + one.components, 0);
    lines.push(
      '',
      `${count(differ, 'component that differs is a translation', 'components that differ are translations')} (${report.retrieveDependent.map((one) => `${one.type} ${String(one.components)}`).join(', ')}). As far as is known, an org hands out a translation with only the entries of what else its retrieve asks for, so a snapshot of an org can hold one otherwise for the chunks it was retrieved in alone, and such a difference may be none.`,
    );
  }

  const changed = report.components.filter((component) => component.change === 'changed');
  if (changed.length > 0) {
    lines.push('', 'Changed:', ...changed.flatMap((component) => changedLines(component, label)));
  }
  const referring = report.components.filter(
    (component) => component.change === 'same' && component.references.length > 0,
  );
  if (referring.length > 0) {
    lines.push(
      '',
      'The same, with references on one side only:',
      ...referring
        .slice(0, MOST_NAMES_SHOWN)
        .flatMap((component) => [`${component.key} (${component.fullName})`, ...referenceLines(component, label)]),
    );
    if (referring.length > MOST_NAMES_SHOWN) {
      lines.push(`and ${String(referring.length - MOST_NAMES_SHOWN)} more: --json lists them all`);
    }
  }
  for (const [change, side] of [
    ['added', 'second'],
    ['removed', 'first'],
  ] as const) {
    const held = report.components.filter((component) => component.change === change);
    if (held.length > 0) lines.push('', `${capital(change)}, only in ${names[side]}:`, ...namesByType(held));
  }
  for (const heldBy of ['first', 'second'] as const) {
    const other = heldBy === 'first' ? 'second' : 'first';
    for (const reason of ['notRetrieved', 'typeNotRead', 'readErrors'] as const) {
      const held = report.notRead.filter((one) => one.heldBy === heldBy && one.reason === reason);
      if (held.length === 0) continue;
      lines.push(
        '',
        `Not compared: only in ${names[heldBy]}, and not read by ${names[other]}, ${NOT_READ_BECAUSE[reason]}:`,
        ...namesByType(held),
      );
    }
  }
  if (report.notCompared.length > 0) {
    lines.push(
      '',
      `${count(report.notCompared.length, 'component has', 'components have')} a name that no key can hold, and ${report.notCompared.length === 1 ? 'is' : 'are'} not compared:`,
      ...someOf(
        report.notCompared.map((one) => `  ${one.type} ${one.fullName} (in ${label[one.side]})`),
        MOST_NAMES_SHOWN,
        '  ',
      ),
    );
  }
  return lines;
}

export interface CompareCommandOptions {
  readonly access?: boolean;
}

export async function compare(
  context: Context,
  first: string,
  second: string | undefined,
  options: CompareCommandOptions = {},
): Promise<Outcome> {
  const workspace = await workspaceOf(context);
  const named = compareSide(first);
  const sides =
    second === undefined
      ? { first: againstOf(named, await workspace.sources.list()), second: named }
      : { first: named, second: compareSide(second) };
  const report = await workspace.compare(sides.first, sides.second, { access: options.access === true });
  const names = { first: snapshotName(report.first), second: snapshotName(report.second) };
  return {
    data: report,
    lines: [...compareLines(report), ...(report.access === null ? [] : accessChangeLines(report.access, names))],
    // Whether the two differ, the comparison is there. Where something may be missing, a script must be able to tell.
    exitCode: report.complete ? EXIT.ok : EXIT.partial,
  };
}
