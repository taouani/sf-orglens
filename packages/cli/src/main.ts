import { Command, CommanderError, Option } from 'commander';
import { CONFIDENCE_TIERS, engineVersion } from '@sf-orglens/engine';
import {
  access,
  analyse,
  compare,
  coverage,
  doctorCommand,
  impact,
  init,
  list,
  show,
  snapshot,
  snapshotsCompact,
  snapshotsDelete,
  snapshotsList,
  sourceAdd,
  sourceCheck,
  sourceLink,
  sourceList,
  sourceRemove,
  status,
  type AccessCommandOptions,
  type CompareCommandOptions,
  type Context,
  type ImpactCommandOptions,
  type ListCommandOptions,
  type ShowCommandOptions,
  type SnapshotsDeleteOptions,
  type SourceAddOptions,
} from './commands.ts';
import { createWriter, EXIT, UsageError, type ExitCode, type Io, type Outcome } from './output.ts';
import { cliVersion } from './version.ts';

/** The one-line answer to `orglens --version`. */
export function versionLine(): string {
  return [
    `sf-orglens/${cliVersion()}`,
    `engine/${engineVersion()}`,
    `node-${process.version}`,
    `${process.platform}-${process.arch}`,
  ].join(' ');
}

const processIo = (): Io => {
  // A reader that closes the pipe early, such as `head`, ends the command quietly. Without this, Node.js prints
  // a stack trace, also with --json.
  for (const stream of [process.stdout, process.stderr]) {
    stream.on('error', (error: Error & { code?: string }) => {
      if (error.code === 'EPIPE') process.exit(EXIT.failure);
      throw error;
    });
  }
  return {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    cwd: process.cwd(),
    env: process.env,
  };
};

/** True if the command line asks for JSON. It has to be known before the parser runs, to report what the parser rejects. */
function wantsJson(argv: readonly string[]): boolean {
  const args = argv.slice(2);
  const end = args.indexOf('--');
  return (end === -1 ? args : args.slice(0, end)).includes('--json');
}

/**
 * Builds the command tree.
 *
 * A command is registered only once it does something. The commands planned
 * for later are listed in `docs/plans/`, not stubbed here. `finish` receives
 * the exit code of the command that ran.
 */
export function buildProgram(io: Io, finish: (exitCode: ExitCode) => void, json = false): Command {
  const program = new Command('orglens')
    .description('Local-first impact analysis for Salesforce orgs and repositories.')
    .version(versionLine(), '-V, --version', 'print the version and exit')
    .helpOption('-h, --help', 'show help and exit')
    .option('--json', 'write the result as one line of JSON')
    .option('--workspace <folder>', 'the workspace folder (default: found from the current folder upwards)')
    .addHelpText(
      'after',
      '\nPre-release: an impact answer covers objects, fields, validation rules, flows,\n' +
        'workflow rules, record types, field sets, records of custom metadata types,\n' +
        'email templates, report types, quick actions, Apex classes and triggers, and\n' +
        'named credentials. It reads Lightning web components, Aura components and\n' +
        'Visualforce pages in part. An answer names the types it does not cover.',
    )
    .helpCommand(false)
    .configureHelp({ showGlobalOptions: true })
    .exitOverride()
    .configureOutput({
      writeOut: (text) => {
        io.stdout(text);
      },
      // With --json the rejection is reported as an envelope by `main`, and nothing else is written.
      writeErr: (text) => {
        if (!json) io.stderr(text);
      },
    });

  /** Wraps a command: finds the global options, runs it, writes its result or its failure. */
  const run = (name: string, work: (context: Context) => Promise<Outcome>) => {
    return async (command: Command): Promise<void> => {
      const globals = command.optsWithGlobals<{ workspace?: string }>();
      // One answer to "was JSON asked for" for the whole run: the one `main` took from the command line.
      const writer = createWriter(io, json);
      try {
        finish(
          writer.succeed(
            name,
            await work({
              io,
              workspace: globals.workspace,
              progress: (line) => {
                writer.progress(line);
              },
            }),
          ),
        );
      } catch (error) {
        finish(writer.fail(name, error));
      }
    };
  };

  program
    .command('init')
    .summary('create a workspace')
    .description(
      'Makes a folder an OrgLens workspace: writes orglens.toml and creates the data folder .orglens. ' +
        'In a folder that already has an orglens.toml, only what is missing in .orglens is created.',
    )
    .argument('[folder]', 'the folder (default: the current folder)')
    .option('--name <name>', 'the label of the workspace (default: the name of the folder)')
    .action((folder: string | undefined, options: { name?: string }, command: Command) =>
      run('init', (context) => init(context, folder, options))(command),
    );

  const source = program
    .command('source')
    .summary('declare the orgs, sandboxes and repository folders to read')
    .description('Declares the sources of the workspace in orglens.toml, and sets and checks how they are reached.')
    .helpCommand(false);

  source
    .command('add')
    .summary('declare a source')
    .description(
      'Adds a source to orglens.toml. Nothing is connected or read yet. ' +
        'Comments and the layout of the file are kept.',
    )
    .argument('<name>', 'a short name: lower-case letters, digits and hyphens')
    .addOption(
      new Option('--kind <kind>', 'the kind, required').choices(['org', 'sandbox', 'git']).makeOptionMandatory(),
    )
    .option('--description <text>', 'a note for people')
    .option('--org-id <id>', 'org, sandbox: the 15 or 18 character org id')
    .option('--login-url <url>', 'org, sandbox: the login URL, if it is not the default')
    .option('--sandbox-of <source>', 'sandbox: the org source it is a sandbox of')
    .option('--sandbox-name <name>', 'sandbox: the name of the sandbox')
    .option('--repo <folder>', 'git: the repository, relative to the workspace (default: ".")')
    .option('--ref <ref>', 'git: the branch, tag or commit to read (default: the working tree)')
    .option(
      '--path <folder>',
      'git: a folder of the repository that belongs to this source; repeat for several',
      (value: string, previous: string[] | undefined) => [...(previous ?? []), value],
    )
    .option('--tracks <source>', 'git: the org or sandbox source this repository describes')
    .action((name: string, options: SourceAddOptions, command: Command) =>
      run('source add', (context) => sourceAdd(context, name, options))(command),
    );

  source
    .command('list')
    .summary('list the declared sources')
    .description('Lists the sources declared in orglens.toml.')
    .action((_options: unknown, command: Command) => run('source list', sourceList)(command));

  source
    .command('remove')
    .summary('remove the declaration of a source')
    .description(
      'Removes a source from orglens.toml, and the login that was set for it from .orglens/local.toml. ' +
        'Every other line of the files is kept. Snapshots already taken of the source stay in the database.',
    )
    .argument('<name>', 'the name of the source')
    .action((name: string, _options: unknown, command: Command) =>
      run('source remove', (context) => sourceRemove(context, name))(command),
    );

  source
    .command('link')
    .summary('choose the Salesforce CLI login for an org or a sandbox')
    .description(
      'Sets which login of the Salesforce CLI you use for an org or a sandbox, by its alias or its user name. ' +
        'The choice is personal and is written to .orglens/local.toml. No password, token or key is stored: ' +
        'the login stays with the Salesforce CLI. Nothing is connected. ' +
        'Without a link, OrgLens uses the one login that belongs to the org id the source declares.',
    )
    .argument('<name>', 'the name of the source')
    .argument('<login>', 'the alias or the user name of a Salesforce CLI login (see: sf org list)')
    .action((name: string, login: string, _options: unknown, command: Command) =>
      run('source link', (context) => sourceLink(context, name, login))(command),
    );

  source
    .command('check')
    .summary('check that a source can be read')
    .description(
      'For an org or a sandbox: finds the login, connects, and asks the org which org it is. ' +
        'The login is a private key in the variables ORGLENS_JWT_<SOURCE>_... if they are set, ' +
        'else the linked Salesforce CLI login, else the one Salesforce CLI login of the declared org. ' +
        'For folders of a repository: reads everything a snapshot would read. ' +
        'Nothing is stored and the source is not changed. ' +
        'The exit code is 4 if the login is missing or does not work or the org cannot be reached, ' +
        'and 5 if folders can be read only in part.',
    )
    .argument('<name>', 'the name of the source')
    .action((name: string, _options: unknown, command: Command) =>
      run('source check', (context) => sourceCheck(context, name))(command),
    );

  program
    .command('status')
    .summary('show the workspace, its database and its sources')
    .description('Shows the workspace, the state of its database and the latest snapshot of every source. Reads only.')
    .action((_options: unknown, command: Command) => run('status', status)(command));

  program
    .command('snapshot')
    .summary('read a source and store what it holds')
    .description(
      'Reads a source now, stores its metadata files as a new snapshot in the workspace database, and analyses ' +
        'them: which components they make up, and which component refers to which. ' +
        'Earlier snapshots are kept. The source is not changed. ' +
        'An org or a sandbox is asked what it holds, and its components are retrieved in chunks, which takes ' +
        'minutes. If that is interrupted, the next run continues the same snapshot. ' +
        'A snapshot of an org refreshes the one before, where that was read from the same org by the same versions ' +
        'of OrgLens and of the Metadata API: ' +
        'a component of one of 15 types, such as a class, a trigger or a Lightning web component, that the org ' +
        'lists with the id and the date of change it had then is taken over from it, and everything else is ' +
        'retrieved again. --full retrieves everything. ' +
        'An org or a sandbox is also asked, through its Dependency API, which references Salesforce knows. ' +
        'The analysis is held against the answer: a reference that Salesforce reports and the analysis lacks ' +
        'is an error of the analysis. --no-cross-check leaves that out. ' +
        'OrgLens asks for metadata only, never for records. ' +
        'A repository is read at another commit with --ref, which is a snapshot of the source like any other and ' +
        'becomes its latest. Nothing in the repository changes. ' +
        'Where a repository holds what its latest snapshot holds, the same commit, files and issues, no snapshot is ' +
        'taken: the latest one is analysed again and shown. --full takes a new one. ' +
        'The exit code is 5 if the snapshot is partial or its analysis is incomplete: something could not be ' +
        'read or analysed, and the output says what. ' +
        'It is 4 if the login is missing or does not work or the org cannot be reached.',
    )
    .argument('<source>', 'the name of the source')
    .option('--restart', 'org, sandbox: give up a snapshot that was interrupted, and take a new one')
    .option(
      '--full',
      'org, sandbox: retrieve every component, also what the org lists as unchanged since the snapshot before, ' +
        'and give up a refresh that was interrupted. git: take a new snapshot also where nothing changed',
    )
    .option('--no-cross-check', 'org, sandbox: do not ask the Dependency API what Salesforce knows about references')
    .option('--ref <ref>', 'git: the branch, tag or commit to read, in place of the ref of the source')
    .action(
      (
        name: string,
        options: { restart?: boolean; full?: boolean; crossCheck?: boolean; ref?: string },
        command: Command,
      ) => run('snapshot', (context) => snapshot(context, name, options))(command),
    );

  const snapshots = program
    .command('snapshots')
    .summary('list the snapshots that were taken, or delete some')
    .description(
      'Lists the snapshots the workspace database holds, deletes those you no longer need, and makes the file of the ' +
        'database smaller.',
    )
    .helpCommand(false);

  snapshots
    .command('list')
    .summary('list every snapshot, or every snapshot of one source')
    .description(
      'Lists every snapshot the workspace database holds, in the order of their numbers, with its source, its status, ' +
        'when it ended, whether it is analysed, and the commit or the org it was read from. ' +
        'The latest snapshot of each source, which a command reads where no number is given, is marked. ' +
        'A snapshot that has not ended, one that was given up and one of a source that is no longer declared ' +
        'are listed too. Reads only.',
    )
    .argument('[source]', 'list only the snapshots of this source')
    .action((name: string | undefined, _options: unknown, command: Command) =>
      run('snapshots list', (context) => snapshotsList(context, name))(command),
    );

  snapshots
    .command('delete')
    .summary('delete snapshots, and make the database file smaller')
    .description(
      'Shows which snapshots would be deleted, and deletes them only with --yes: those with the given numbers, or ' +
        'with --keep all but the last ones of each source. ' +
        'What a deleted snapshot held and no other one uses goes with it, and then the file of the database is made ' +
        'smaller. That can take minutes for several gigabytes, and up to twice the size the file has afterwards ' +
        'as free space on the disk. A deleted snapshot cannot be brought back. No source is read or changed. ' +
        '--keep counts the snapshots that ended. It also deletes every snapshot that was given up, and never one ' +
        'that has not ended. ' +
        'Nothing is deleted while another command takes a snapshot of an org. ' +
        'The exit code is 5 if the snapshots were deleted and the file could not be made smaller.',
    )
    .argument('[numbers...]', 'the numbers of the snapshots, as "orglens snapshots list" shows them')
    .option('--keep <number>', 'keep this many of the last snapshots of each source, and delete the others')
    .option('--source <name>', 'with --keep: only the snapshots of this source')
    .option('--yes', 'delete them. Without it, nothing is deleted')
    .action((numbers: string[], options: SnapshotsDeleteOptions, command: Command) =>
      run('snapshots delete', (context) => snapshotsDelete(context, numbers, options))(command),
    );

  snapshots
    .command('compact')
    .summary('make the database file smaller without deleting a snapshot')
    .description(
      'Removes what no snapshot uses from the workspace database, and gives back the space that is free in its file. ' +
        '"orglens snapshots delete" does this by itself. Use this command where it could not, for example because the ' +
        'disk was full. It can take minutes for several gigabytes, and up to twice the size the file has afterwards ' +
        'as free space on the disk. No snapshot is deleted or changed.',
    )
    .action((_options: unknown, command: Command) => run('snapshots compact', snapshotsCompact)(command));

  program
    .command('analyse')
    .summary('analyse a stored snapshot again')
    .description(
      'Analyses the latest snapshot of a source again, from the files it holds: which components they make up, ' +
        'and which component refers to which. The source is not read. ' +
        'The analysis the snapshot had is replaced, and nothing else of the snapshot changes. ' +
        'Use it after an update of OrgLens that analyses more, and for a snapshot an older version took. ' +
        'A database that an older version wrote is migrated first. ' +
        'The exit code is 5 if the snapshot is partial or its analysis is incomplete.',
    )
    .argument('<source>', 'the name of the source')
    .option('--snapshot <number>', 'the snapshot to analyse (default: the latest)')
    .action((name: string, options: { snapshot?: string }, command: Command) =>
      run('analyse', (context) => analyse(context, name, options))(command),
    );

  program
    .command('coverage')
    .summary('show what a snapshot holds and what it is missing')
    .description(
      'Shows the latest snapshot of a source: the number of components per metadata type, what its analysis ' +
        'found, and everything that was left out or went wrong while it was taken and analysed. Reads only.',
    )
    .argument('<source>', 'the name of the source')
    .option('--snapshot <number>', 'the snapshot to show (default: the latest)')
    .action((name: string, options: { snapshot?: string }, command: Command) =>
      run('coverage', (context) => coverage(context, name, options))(command),
    );

  program
    .command('list')
    .summary('list the components of a type')
    .description(
      'Lists the components of a type in the latest snapshot of a source, sorted, each with the file that defines ' +
        'it, so that one can be named for show, impact and access. The type is named as Salesforce names it, in any ' +
        'case, such as ApexClass, CustomObject, CustomField or Flow. The types a source lists components of are ' +
        'shown by coverage. --match keeps the components whose names hold a text, in any case. ' +
        'A part of a component, such as a method of a class or an element of a flow, is not listed: show lists what ' +
        'is inside a component. A question reads only. ' +
        'The exit code is 5 if the snapshot may hold fewer components of the type than the source has: the source ' +
        'lists more than are in the snapshot with all their files, it refused to list them, Salesforce never lists ' +
        'them, the configuration of the source leaves the type out, the snapshot has the files of more components ' +
        'than it holds, or an issue of the snapshot says that components of the type may be missing. It is 2 if the ' +
        'name is no type the snapshot knows.',
    )
    .argument('<type>', 'the metadata type, such as ApexClass')
    .option('--source <name>', 'the source to ask (default: the only source of the workspace)')
    .option('--snapshot <number>', 'the snapshot to ask (default: the latest)')
    .option('--match <text>', 'list only the components whose names hold the text, in any case')
    .action((type: string, options: ListCommandOptions, command: Command) =>
      run('list', (context) => list(context, type, options))(command),
    );

  program
    .command('impact')
    .summary('show what refers to a component, or to the changes between two commits')
    .description(
      'Shows what refers to a component in the latest snapshot of a source, directly or through other components: ' +
        'each with its depth, the reference it is found by with file and line, and the weakest confidence on ' +
        'the shortest chain of references that leads to it. For an object, the answer is about everything it ' +
        'contains too. A flow runs its elements: where the answer finds an element, it finds the flow too, and ' +
        'what refers to the flow. A method runs alone: where the answer finds a member of a class, it finds the ' +
        'class too, and not what refers to the class. Test code stays in the answer, and is marked as a test. ' +
        'A component of a managed package installed in the org is left out of what refers to it, and counted; ' +
        '--packages keeps it. ' +
        '--limit lists the first results by depth and then by key, with each part whose reference one of them ' +
        'holds, and says how many it left out. ' +
        'A result whose chain goes through a call or a start of other code before its last reference, which names ' +
        'the component, or with --outgoing the result, is marked in the JSON output (viaCalls), and --no-calls ' +
        'leaves it out of the text and the Markdown. ' +
        '--change judges each result on a delete of the component, or on a change of the data type of a field ' +
        '(type:<type>): refused where Salesforce does not save the change while it refers to the component, breaks ' +
        'where it fails when it runs, reached where it still works or the change does not reach it, and unknown where ' +
        'no rule says. Between two commits, a removed component is judged on its delete, and a field whose type ' +
        'changed on that change. --fail-on refused, breaks or unknown ends the command with 3 where a result has ' +
        'that verdict or a stronger one, in the order refused, breaks, unknown. ' +
        'The component is named by its name (Account.Industry, Invoice_After_Save.Update_Account for an ' +
        'element of a flow, or InvoicePricing.round for every method of that name, and ' +
        'InvoicePricing.round(Integer) for one), by its type and name (CustomField:Account.Industry) or by its key. ' +
        'The first lines say whether the answer is complete, and if not, why: above all the types of the ' +
        'snapshot that are not analysed yet. A question about one component reads only. ' +
        'Without a component, --base and --head name two commits of a repository: the command takes a snapshot of ' +
        'each, holds the second against the first, and asks for each component the second adds, removes or ' +
        'changes, and each member of a class or element of a flow whose own lines differ, what refers to it: a ' +
        'removed one in the first commit, any other in the second, or with --in in the latest snapshot of that ' +
        'source where it holds it, such as the org the repository is deployed to. A component that differs only ' +
        'through its parts is not asked about, and they are. The two snapshots stay in the database. ' +
        'It also says which profiles, permission sets and muting permission sets gain or lose access, and which ' +
        'permission set groups hold other sets, as compare --access does, in at most 50 rows of each. ' +
        '--markdown writes the answer as well into a file as Markdown, which any tool can post as a comment on ' +
        'a pull request: the changes, the access gained and lost, the first results of each, and what it does not ' +
        'cover. ' +
        'The exit code is 3 for a gate of --fail-on that a result breaches, else 5 if something of the source ' +
        'was not read that the answer claims to cover: a type ' +
        'that is analysed is held only in part, or the reading or the analysis had an error, or for two commits ' +
        'the comparison is not complete. ' +
        'It is 2 if no component has the name, or several have and none of them is an object.',
    )
    .argument('[component]', 'the name or the key of the component')
    .option(
      '--source <name>',
      'the source to ask (default: the only source of the workspace, or with --base the only repository)',
    )
    .option('--snapshot <number>', 'the snapshot to ask (default: the latest)')
    .option('--depth <number>', 'how many references away the answer goes at most (default: no limit)')
    .addOption(
      new Option('--min-confidence <tier>', 'follow only references that are at least this certain')
        .choices([...CONFIDENCE_TIERS])
        .default('possible'),
    )
    .option('--outgoing', 'show what the component refers to, in place of what refers to it')
    .option(
      '--packages',
      'keep the components of managed packages among what refers to it, which the answer leaves out otherwise',
    )
    .option(
      '--limit <number>',
      'how many results the answer lists, the first by depth and then by key, and each part whose reference one of them holds (default: no limit)',
    )
    .option(
      '--no-calls',
      'leave out of the text and the Markdown the results reached through a call (the JSON output keeps them)',
    )
    .option(
      '--change <change>',
      'judge each result on a change of the component: delete, or type:<type> for a field whose data type changes',
    )
    .addOption(
      new Option(
        '--fail-on <verdict>',
        'with --change or --base: end with 3 where a result has this verdict or a stronger one',
      ).choices(['refused', 'breaks', 'unknown']),
    )
    .option('--base <commit>', 'without a component: the commit the changes start from, a branch, a tag or an id')
    .option('--head <commit>', 'without a component: the commit the changes lead to')
    .option('--in <source>', 'with --base: ask about each change the latest snapshot of this source holds there')
    .option(
      '--markdown <file>',
      'with --base: also write the answer to this file as Markdown, for a comment on a pull request',
    )
    .action((component: string | undefined, options: ImpactCommandOptions, command: Command) =>
      run('impact', (context) => impact(context, component, options))(command),
    );

  program
    .command('access')
    .summary('show who is given access to a component')
    .description(
      'Shows who is given access to a component in the latest snapshot of a source: each profile and permission set ' +
        'that grants it, with what it gives and where the grant stands, each permission set group that holds such a ' +
        'set, and what the muting permission sets of the group take away. No user is named: which users hold a ' +
        'profile or a set is kept in records of the org, which OrgLens does not read. ' +
        'For an object or a field, it names too the profiles and the permission sets that hold the user permission ' +
        'ViewAllData or ModifyAllData, or for a field View All Fields in a grant of its object, which can give access ' +
        'without a grant, and does not decide what they give. It lists each read and write of it in Apex: the member, ' +
        'the keyword of sharing of its class, the version of the API of its file, and how the statement runs where ' +
        'the code says so, with the access of the user (WITH USER_MODE, AccessLevel.USER_MODE, as user, ' +
        'stripInaccessible), after a check of it in the same member, or in system mode. Nothing is judged. ' +
        'For a flow that a user runs, it says whether the flow restricts who runs it, and where it does not, it names ' +
        'the profiles and the permission sets that hold the user permission RunFlow ("Run Flows") or ' +
        'ManageInteraction ("Manage Flow"). ' +
        'The component is an object, a field, a record type, a class, a page, a custom permission, a flow, a tab or ' +
        'an application, named by its name, by its type and name or by its key. A question reads only. ' +
        'The exit code is 5 if something of the source was not read that the answer claims to cover: the snapshot ' +
        'holds fewer profiles, permission sets, groups or muting permission sets than the source has, or for an ' +
        'object or a field fewer classes or triggers, or the reading or the analysis had an error. ' +
        'It is 2 if no component has the name, several have and none of them is an object, or the component is of ' +
        'a type that no profile or permission set grants, or is a part of one, such as a method of a class.',
    )
    .argument('<component>', 'the name or the key of the component')
    .option('--source <name>', 'the source to ask (default: the only source of the workspace)')
    .option('--snapshot <number>', 'the snapshot to ask (default: the latest)')
    .action((component: string, options: AccessCommandOptions, command: Command) =>
      run('access', (context) => access(context, component, options))(command),
    );

  program
    .command('show')
    .summary('show what is inside a component')
    .description(
      'Shows what is inside a component of the latest snapshot of a source, from the files the snapshot holds. ' +
        'For an Apex class or a trigger: its variables, properties, constructors, methods, initializers and inner ' +
        'types, each with its access, its modifiers, its type, its parameters and its line. For an object: its ' +
        'settings, its fields with their types, its record types, validation rules and field sets, and what else it ' +
        'has. For a field: its type, its attributes and the values of its picklist. For a validation rule, a record ' +
        'type, a field set and a record of a custom metadata type: what each says. For a flow: what starts it, its ' +
        'elements in the order they run with where each leads, and its resources. For the workflow rules of an ' +
        'object: the rules and what each of their actions does. For a profile, a permission set and a permission set ' +
        'group: each entry with the access it gives. For a page layout: its sections with their items, its related ' +
        'lists and its actions. For a Lightning web component, an Aura component and a Visualforce page: what its ' +
        'metadata and its first tag say, the components its markup holds and what its code imports. An email ' +
        'template, a report type, a quick action, an application, a credential, the custom labels, a value set and a ' +
        'custom permission have a view of their own too. For a component of any other type: the elements of its file ' +
        'of metadata with their values. ' +
        'The component is named as for impact: by its name, by its type and name or by its key. A member of a class ' +
        '(InvoicePricing.round) or an element of a flow (Invoice_After_Save.Update_Account) can be shown alone. ' +
        '--only shows one section, such as methods or fields, or attributes or elements. ' +
        'A value whose name says that it is a password, a secret or a token is masked, unless it is a number, true or ' +
        'false. A question reads only. ' +
        'The exit code is 5 if something of the component is not shown: the snapshot holds no file of it, Salesforce ' +
        'hides its code, a file of it cannot be read, or a repository defines it in another folder once more. ' +
        'It is 2 if no component has the name, several have and none of them is an object, or the component has no ' +
        'section of the name after --only.',
    )
    .argument('<component>', 'the name or the key of the component')
    .option('--source <name>', 'the source to ask (default: the only source of the workspace)')
    .option('--snapshot <number>', 'the snapshot to ask (default: the latest)')
    .option('--only <section>', 'show one section alone, such as methods, fields, attributes or elements')
    .action((component: string, options: ShowCommandOptions, command: Command) =>
      run('show', (context) => show(context, component, options))(command),
    );

  program
    .command('compare')
    .summary('show what differs between two snapshots')
    .description(
      'Holds a snapshot of one source against a snapshot of another, or of the same source: an org and its ' +
        'repository, a sandbox and its org, two orgs, two commits. Components are joined by key. A component is ' +
        'added or removed where only one side defines it, and changed where its files differ in what they mean, ' +
        'or the analyses found a part of it on one side only. A reference found on one side only is listed and ' +
        'changes nothing. What Salesforce writes into a file where the file gives nothing is no difference: the ' +
        'table of defaults of OrgLens explains it. ' +
        'A side is the name of a source, with @ and the number of a snapshot after it where it is not the latest ' +
        '(prod@12). With one side, it is held against the org or sandbox the repository tracks, or the org the ' +
        'sandbox is a sandbox of. What one side holds and the other did not read, such as a component the org ' +
        'listed and did not hand out, is listed apart and not compared. Reads only. ' +
        '--access lists as well, for each profile, permission set and muting permission set, the grants and the ' +
        'user permissions one side has and the other lacks, by component, and for each permission set group the ' +
        'sets one side holds and the other not, the text at most 50 rows of each. No user is named. A grant that ' +
        'only an org holds of a component that a repository on the other side does not define is no difference: an ' +
        'org writes one for every component it was read with. ' +
        'The exit code is 0 whether or not the two differ. It is 5 if the comparison is not complete: a snapshot ' +
        'is partial, files of it belong to no component, or, where both were analysed by one version, an ' +
        'analysis had errors.',
    )
    .argument(
      '<first>',
      'a source, or source@snapshot: the side the second is held against, or alone the side that is held against its org',
    )
    .argument('[second]', 'a source, or source@snapshot: the side that is held against the first')
    .option('--access', 'also list the access each profile, permission set and group gains and loses')
    .action((first: string, second: string | undefined, options: CompareCommandOptions, command: Command) =>
      run('compare', (context) => compare(context, first, second, options))(command),
    );

  program
    .command('doctor')
    .summary('check that OrgLens can run here')
    .description(
      'Checks Node.js, SQLite, Git, the workspace, its configuration, its database and the logins for its orgs, ' +
        'and reports every check. It connects to nothing and changes neither the configuration nor the data. ' +
        'The exit code is 1 if a check failed.',
    )
    .action((_options: unknown, command: Command) => run('doctor', doctorCommand)(command));

  return program;
}

/**
 * Runs the CLI and returns the process exit code.
 *
 * Help and version are successes. What the argument parser rejects is a
 * usage error: the parser has printed its message, or with `--json` the
 * message is written as an envelope here.
 */
export async function main(argv: readonly string[], io: Io = processIo()): Promise<ExitCode> {
  const json = wantsJson(argv);
  let exitCode: ExitCode = EXIT.ok;
  try {
    const program = buildProgram(
      io,
      (code) => {
        exitCode = code;
      },
      json,
    );
    if (argv.length <= 2) {
      // `orglens` on its own shows help, as a success.
      program.outputHelp();
      return EXIT.ok;
    }
    await program.parseAsync([...argv]);
    return exitCode;
  } catch (error) {
    if (!(error instanceof CommanderError)) return createWriter(io, json).fail(null, error);
    if (error.exitCode === 0) return EXIT.ok;
    if (!json) return EXIT.usage;
    // The parser shows help for a group of commands that was named without one of its commands.
    const usage =
      error.code === 'commander.help'
        ? new UsageError('The command is not complete.', 'Add --help to see the commands.')
        : new UsageError(error.message.replace(/^error: /, ''));
    return createWriter(io, true).fail(null, usage);
  }
}
