/**
 * What a step of the live-org workflow may print.
 *
 * The log of a workflow in a public repository can be read by everyone, and
 * the test org is a real org. So a step prints sentences of its own, and
 * puts into them only values of a few kinds, each checked by its form here:
 *
 * - numbers,
 * - codes of OrgLens, of Salesforce and of the network (`REQUEST_REFUSED`),
 * - names of metadata types and of the elements of a metadata file, which
 *   are the vocabulary of the Metadata API and the same in every org,
 * - names of folders of the source format (`classes`),
 * - names and paths of the fixture project, which this repository holds,
 *   and the names of fields and relationships that the mock org of the
 *   tests writes into its descriptions of the objects of the project
 *   (`mock-descriptions.ts`),
 * - in the step "codebases", names of components of a scratch org of which
 *   every word stands in the files and the paths of the public codebase it
 *   was deployed (`codebaseNames` in `deploy-codebase.ts`, decision record
 *   0182), the stages of the creation of a scratch org that the Salesforce
 *   library names, from a list of seven, and the code of a failed signup,
 *   such as `C-1016`, where the library names it in what it advises or in
 *   the one message it gives a code it does not know (`signupCode`),
 * - in the step "standard", the edition and the features of the definition
 *   of its scratch org, which this repository holds, the names of the
 *   objects and fields that `FEATURE_SIGNS` in `describe-standard.ts` writes
 *   as signs of the features, and, as in the step "codebases", the stages of
 *   the creation of its scratch org and the code of a failed signup
 *   (decision record 0186),
 * - in the step "process app", names of the components and of the files of
 *   the reference app of the trial of process discovery, which is invented
 *   and public, and what Salesforce says of its deploy, with every word
 *   masked that is neither an everyday word of the list here nor one of
 *   the words the step hands in: its own list of the words of the problems
 *   of a deploy (`deploy-words.ts`), the words of the metadata of
 *   Salesforce and those of the files and paths of the app. What has the
 *   form of an address, of the name of a user or of an id written in
 *   groups is masked whatever its words are (`maskedText` here,
 *   `deploy-process-app.ts`, decision record 0246). Of the runs of the
 *   finders on the app it prints numbers, the words of the fixed lists of
 *   the trial, the ids of the processes of the answer key where they have
 *   the form of `P1`, and the names of the components of the app at which
 *   a process starts that the scratch org and Git show otherwise. Of a
 *   component that is not of the app it prints only how many there are,
 *   and of an error of a finder its name, where it is one of a list, and
 *   the place in this repository (`process-runs.ts`, decision record
 *   0249).
 *
 * No other name of a component is printed.
 * No message of Salesforce, of a Salesforce library or of OrgLens is
 * printed either, but for the masked text of the step "process app" named
 * above, and with one exception: a tool may list forms a message of
 * Salesforce is known to have, and print a message whose whole text has
 * one of them (`deploy-fixture.ts`, `read-org.ts`). Of a message in
 * another form, a tool may show the words of a short list of everyday
 * words and nothing else, and of a name of the org how it is built
 * (`everydayWords` here and `nameForm` in `read-org.ts`), and of the name
 * of an object which of the endings it has that Salesforce gives every
 * custom object of a kind, such as `__c` (`objectKind` in `read-org.ts`).
 * Of a file that could not be read as metadata, a tool may show the first
 * folder and the ending where they are words of the source format
 * (`placeForm`), and of a file the analysis could not read as XML also the
 * line and the column where the reader stopped, its size in bytes and lines,
 * and the form of its text: whether it is empty, only white space or only
 * `(hidden)`, whether it starts with a byte order mark, white space, the
 * declaration of XML or a `<`, and whether a `<` stands in it (`textForm`
 * and `notXmlLines` in `read-org.ts`). Of a symbol
 * table of a class of the fixture project, a tool may show the names of
 * its fields, and a text whose every word is one of the fixture project
 * or of Apex (`probe-org.ts`). Of a query of the Dependency API that
 * failed, a tool may show the condition: its three fields, the names of
 * metadata types, and the number of ids in the place of the ids
 * (`conditionForm` in `read-org.ts`). Of each query of the Dependency API
 * that a reading of a scratch org did not take as whole, the step of a
 * codebase may show why, the names of the metadata types its condition
 * names, how many types and ids it names or leaves out, and the numbers
 * of its answer (`cutLines` in `deploy-codebase.ts`, decision record
 * 0184), and how many rows the org filters by another type of target
 * than it writes, per name of a type (`notAsWrittenLines`, decision
 * record 0185). Of a version of a flow of the
 * fixture project, a tool may show its number and its state, which is a
 * word of the Metadata API, where it has the form of a name
 * (`probe-org.ts`), and of a file the org hands out for such a version
 * its name where that is the name of the flow with or without a number,
 * its size, its state if it is one of the four the Metadata API knows,
 * and which of the two versions of the project it is (`flow-versions.ts`).
 * Of the description of an object that the org gives, a tool may show the
 * type of a field where it has the form of a name, which is a word of the
 * REST API, and of any other name in it only how many there are
 * (`descriptionLines` in `read-org.ts`). Of the list of the objects of the
 * org, a tool may show how many objects it names, and which of the objects
 * the mock org of the tests lists are not on it, and of any other name on
 * it only how many there are (`objectListLines` in `read-org.ts`). Of a
 * pair the analysis missed that has a component outside the fixture
 * project, a tool may show the
 * types of its ends where they are types of the Metadata API, whether the
 * one that refers is of a package, numbers of its file, of the components
 * below it and of the places where the name of the one referred to stands
 * in the file, the codes of the issues of the analysis on it and on the
 * components below it, how the name of an object referred to ends
 * (`objectKind`), and the kinds and resolutions of the references of the
 * analysis from them, which are words of OrgLens, with the types they lead
 * to (`missedOutsideLines` in `read-org.ts`). Of a problem of a validation
 * that is not made, a tool may show which components of the fixture project
 * it names, by their type and name as the answer key writes them
 * (`namedIn` in `validate-changes.ts`). Of a file of a profile, a permission
 * set, a group of them or a muting permission set, a tool may show the names
 * of its elements, numbers of entries, the targets of the entries of the
 * repository, which child elements of such an entry the org writes
 * otherwise or beside them, and whether an element with one value is as
 * the repository writes it, and no value (`measure-access.ts`). Of the
 * listing of the org, a tool may show for each type where something moved
 * how many components it lists, how many have a date of change and how
 * many dates moved, how many components have a new id, are new or are
 * gone, and of a component of the fixture project or of an object of its
 * fields whether its date moved and what Salesforce said of it in its
 * answer to a deploy, and no date (`measure-dates.ts`). Of a file of the
 * fixture project that came back from the org, a tool may show where it
 * differs from the repository in what it means: the type of the component
 * and the names of the elements, how it differs, whether the table of
 * defaults of the engine explains it, and no value (`read-org.ts`). Of
 * the test org held against a snapshot of the fixture project by the
 * comparison of the engine, a tool may show the change of each component
 * of the fixture project, the type and the elements of its differences,
 * the kinds and the ends of the references and the parts only one side
 * holds: one of the fixture project always, as it is a name of the
 * project, and one the org holds only where it is a key of the fixture
 * project, of its analysis or a target of its answer key, and of what
 * only the org holds a count per type (`comparisonLines` in
 * `read-org.ts`). In both, of an entry of the user permissions of a
 * profile, a permission set or a muting permission set, a tool may show
 * the permission where it has the form of a name: a user permission is a
 * name of Salesforce, the same in every org, as the maintainer answered
 * on 2 December 2026 (`shownElement` in `read-org.ts`, decision record
 * 0117). No other name of an entry of a list is shown, as it can name a
 * component of the org. On top of the forms, nothing is printed that
 * contains a word of the settings of the login or of the address or the id
 * of the org.
 *
 * A name in a line can be anything the name of a file can be, so a line is
 * made safe for the runner of the workflow before it is printed (`safeLine`):
 * no name in it begins a command of the runner.
 */

/** A code: capitals, digits and underscores. */
const CODE = /^[A-Z][A-Z0-9_]{1,59}$/;
/** The name of a metadata type or of an element of a metadata file: letters and digits. */
const NAME = /^[A-Za-z][A-Za-z0-9]{0,79}$/;
/** An API version, such as `66.0`. */
const VERSION = /^\d{1,3}\.\d$/;
/** The form of the id of an org. */
const ORG_ID = /00D[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?/;

/** The addresses of Salesforce that are the same for every org. */
const SHARED_HOSTS: ReadonlySet<string> = new Set(['login.salesforce.com', 'test.salesforce.com']);

/** Decides what may be printed. One is made per run, from the settings of the login. */
export interface PublicLog {
  /** Adds words that must not be printed, such as the address and the id of the org once they are known. */
  forbid(...values: readonly (string | null | undefined)[]): void;
  /** The value if it is a code that may be printed, else `null`. */
  code(value: unknown): string | null;
  /** The value if it is the name of a metadata type, of an element or of a folder that may be printed, else `null`. */
  name(value: unknown): string | null;
  version(value: unknown): string | null;
  /** A number, or `unknown`. */
  count(value: unknown): string;
  /** True if the text holds none of the forbidden words and nothing of the form of an org id. */
  clean(text: string): boolean;
  /**
   * Prints a line, made safe for the runner of the workflow (`safeLine`). A line that is not clean is replaced by a line
   * that says so.
   */
  say(line: string): void;
  /** Prints the first line as an error of the run, and the others after it. The step has failed from then on. */
  fail(lines: readonly string[]): void;
  /** True once `fail` was called. A tool that is run as a program ends with 1 then (`own-output.ts`). */
  readonly failed: boolean;
  /** The lines printed so far. For tests. */
  readonly lines: readonly string[];
}

/**
 * The words of a setting that would give the org or the user away: the value itself, the host of an address
 * and its first part, which is the name of the org's domain, and the domain of a user name.
 */
function wordsOf(value: string): string[] {
  const whole = value.trim().toLowerCase();
  const words = [whole];
  const host = /^[a-z][a-z0-9+.-]*:\/\/([^/:?#\s]+)/.exec(whole)?.[1];
  // The two addresses every org can be logged in to give no org away, and their first part is an everyday word.
  if (host !== undefined && !SHARED_HOSTS.has(host)) words.push(host, host.split('.')[0] ?? '');
  // Not the part before the @: it can be an everyday word, and a line with that word would be lost.
  if (host === undefined && whole.includes('@')) words.push(whole.slice(whole.indexOf('@') + 1));
  return words.filter((word) => word.length >= 4);
}

/** The commands of the runner a line of a tool may begin with: they mark it on the page of the run. */
const OWN_COMMAND = /^::(?:error|warning)::/;

/**
 * A text as one line that gives the runner of a workflow no command. The runner takes `##[` for the start of one
 * wherever it stands in a line, and `::` where nothing but white space stands before it. A line end and a tab become a
 * space, and any other control or format character, such as the one a colour begins with or one that is not seen, the
 * sign U+FFFD, so that it shows. In a line with a command of ours the runner makes a line end of `%0A`, so the `%` is
 * written as the runner reads one.
 */
function safeLine(text: string): string {
  const line = text
    .replace(/[\r\n\t\u2028\u2029]+/g, ' ')
    .replace(/\p{C}/gu, '\uFFFD')
    .replace(/#+(?=\[)/g, '#');
  return OWN_COMMAND.test(line) ? line.replace(/%(?=25|0A|0D)/gi, '%25') : line.replace(/^(\s*):(?=:)/, '$1: ');
}

export function publicLog(print: (line: string) => void = console.log): PublicLog {
  const forbidden = new Set<string>();
  const lines: string[] = [];
  let failed = false;
  const clean = (text: string): boolean => {
    const lower = text.toLowerCase();
    if (ORG_ID.test(text)) return false;
    for (const word of forbidden) if (lower.includes(word)) return false;
    return true;
  };
  const checked =
    (form: RegExp) =>
    (value: unknown): string | null =>
      typeof value === 'string' && form.test(value) && clean(value) ? value : null;
  const say = (text: string): void => {
    // One line stays one line, and nothing in it is a command but the one it may begin with.
    const line = safeLine(text);
    const safe = clean(line) ? line : 'A line is not shown here, because it holds a word of the settings of the login.';
    lines.push(safe);
    print(safe);
  };
  return {
    forbid: (...values) => {
      for (const value of values) {
        if (typeof value === 'string') for (const word of wordsOf(value)) forbidden.add(word);
      }
    },
    code: checked(CODE),
    name: checked(NAME),
    version: checked(VERSION),
    count: (value) => (typeof value === 'number' && Number.isFinite(value) ? String(Math.round(value)) : 'unknown'),
    clean,
    say,
    fail: ([first = 'The step failed.', ...others]) => {
      // The first line becomes an annotation on the page of the run. The log shows it as well.
      say(`::error::${first}`);
      for (const line of others) say(line);
      failed = true;
    },
    get failed() {
      return failed;
    },
    lines,
  };
}

/**
 * Words a message of Salesforce or of a library is made of whatever it is about, in lower case. A message of a
 * form that is not known is shown in these words only (`everydayWords`).
 */
const EVERYDAY_WORDS: ReadonlySet<string> = new Set(
  (
    'a an the of in on at to for from with without by into as and or not no nor is are was were be been being it ' +
    'its this that these those there here if when while because than then so but all any each every some one ' +
    'more most only also already still currently can cannot could may might must should will would do does did ' +
    'done has have had please you your we our unable failed fail fails failure error errors warning warnings ' +
    'problem invalid valid unknown known missing found find exist exists existing available unavailable ' +
    'supported unsupported enabled disabled allowed required requires need needs ensure check correct ' +
    'incorrect proper improper insufficient too many much large larger small limit limits exceeded maximum ' +
    'minimum size number count during before after retrieve retrieved retrieving retrieval retrievable deploy ' +
    'deployed load loaded loading read reading write access accessible permission permissions input output ' +
    'received request requested result results entity entities type types name named names file files folder ' +
    'folders metadata component components package packages packaged namespace managed unmanaged installed ' +
    'organization org api version versions object objects field fields record records standard custom value ' +
    'values set sets translation translations translated language languages setting settings feature features ' +
    'license licenses user users profile profiles id ids db database capitalization member members wildcard ' +
    'manifest zip xml parse parsed parsing resolve resolved element elements expected unexpected ' +
    'duplicate empty null undefined defined registry suffix directory path content parent child children ' +
    // Words of a problem with a formula, which a deploy reports.
    'formula formulas function functions parameter parameters default syntax reference references referenced ' +
    'use used'
  ).split(' '),
);

/** What stands in quotes or in brackets in a message is a name or a value: straight and curly quotes, backticks. */
const QUOTED = /'[^']*'|"[^"]*"|\u2018[^\u2019]*\u2019|\u201C[^\u201D]*\u201D|`[^`]*`|\[[^\]]*\]/g;
/** A quote that has no partner. */
const QUOTE = /['"\u2018\u2019\u201C\u201D`[\]]/;
/** The end of the name of a file: a dot and an ending. */
const FILE_END = /\.[A-Za-z0-9]+(?:-meta\.xml)?[.,:;)]*$/;
/** A path with spaces in it is looked for over this many words at most. */
const PATH_WORDS = 12;

/**
 * A text that is not ours, in the words of a short list of everyday words and nothing else: every other word,
 * every number, everything in quotes or brackets and every path of a file is left out and shown as `…`. `names`
 * are words that are kept as well where they follow the word "type", such as the names of the metadata types.
 *
 * It says what kind of message it is. No word comes out that is not of the list. A name that stands in a message
 * without quotes and holds words of the list can leave those words behind: "Error" of a layout that is called
 * "Error Layout".
 */
export function everydayWords(said: unknown, names: ReadonlySet<string> = new Set()): string {
  // The apostrophe of "can't" is no quote: the word is left out as a whole.
  let plain = (typeof said === 'string' ? said : '')
    .replace(/(?<=[A-Za-z])['\u2019](?=[A-Za-z])/g, '\u0001')
    .replace(QUOTED, ' \u0000 ');
  // A quote without a partner: what follows may be a name, so the text ends there.
  const open = plain.search(QUOTE);
  if (open !== -1) plain = `${plain.slice(0, open)} \u0000`;
  const words = plain
    .split(/\s+/)
    .filter((word) => word !== '')
    .slice(0, 60);
  const kept: string[] = [];
  const leaveOut = (): void => {
    if (kept.at(-1) !== '…') kept.push('…');
  };
  let afterType = false;
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] ?? '';
    if (/[/\\]/.test(word) && !FILE_END.test(word)) {
      // A path whose folders or file have spaces in their names goes on to the word with the ending of the file.
      const end = words.slice(index + 1, index + 1 + PATH_WORDS).findIndex((later) => FILE_END.test(later));
      if (end !== -1) index += end + 1;
      leaveOut();
      afterType = false;
      continue;
    }
    const [, opening = '', core = '', closing = ''] = /^(\(?)(.*?)([.,:;)]*)$/.exec(word) ?? [];
    const letters = /^[A-Za-z]+$/.test(core);
    if (letters && (EVERYDAY_WORDS.has(core.toLowerCase()) || (afterType && names.has(core)))) {
      kept.push(`${opening}${core}${closing}`);
    } else {
      leaveOut();
    }
    afterType = letters && core.toLowerCase() === 'type';
  }
  return kept.join(' ');
}

/**
 * The endings that make a name with dots the name of a host. Endings that a name in Apex can have as well, such as the
 * `id` of `Account.Id` or the `info` of `LoggingLevel.INFO`, are left out: of a host with one of them, each word is
 * masked that is of no list.
 */
const HOST_ENDS = 'com|net|org|edu|gov|mil|io|example|invalid|localhost';
/**
 * What is an address, the name of a user or an id by its form, whatever words it is made of: something with `://`, with
 * an `@` anywhere, also as `%40`, the name of a host, an address of numbers, and an id written in groups. A sign of full
 * width, such as `\uFF20`, is read as the plain one.
 */
const ADDRESS_FORMS: readonly RegExp[] = [
  /:\/\//,
  /@/,
  /%40/,
  new RegExp(`(?:^|[^\\w.-])[\\w-]+(?:\\.[\\w-]+)*\\.(?:${HOST_ENDS})(?![\\w-])`, 'i'),
  /\d{1,3}(?:\.\d{1,3}){3}/,
  /[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){3}/i,
  /[0-9a-f]{8}-[0-9a-f]{4}-/i,
  /\d{5,}-\d/,
];
/**
 * What Salesforce writes in front of a name and is the same in every org: the namespace of the Metadata API before an
 * element of a file, and the scheme before a component of markup or a class. Each looks like an address, and would mask
 * the name that is glued to it.
 */
const SAME_EVERYWHERE = /\{http:\/\/soap\.sforce\.com\/2006\/04\/metadata\}|\b(?:markup|apex):\/\/(?=\w)/g;
/** What stands before and after a word or an address in a sentence and is no part of it. */
const AROUND = /^([\s'"\u2018\u2019\u201C\u201D`([{<]*)(.*?)([\s'"\u2018\u2019\u201C\u201D`)\]}>.,:;!?]*)$/s;
/** A word in any script, with the ending of "doesn't" or "flow's". */
const ANY_WORD = /[\p{L}\p{N}\p{M}_]+(?:['\u2019][ts](?![\p{L}\p{N}\p{M}_]))?/gu;
/** A number of up to six digits. A longer one can be an id. */
const SHORT_NUMBER = /^\d{1,6}$/;
/** A word as a file of metadata, of Apex or of English writes it. */
const PLAIN_WORD = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** A text of which every word that may not be printed is masked. */
export interface MaskedText {
  /** The text on one line. `…` stands for each word that is masked, or for several that only a mark joins. */
  readonly text: string;
  /** How many words, addresses and ids are masked. */
  readonly masked: number;
  /** How many words and numbers are shown. */
  readonly shown: number;
}

/**
 * A text that is not ours, with every word masked that is neither of the short list of everyday words nor of `words`,
 * which are in lower case (decision record 0246). It is for a text about a project that is public, sent to an org that
 * holds nothing else: `words` are those of the files of the project and of the metadata of Salesforce. Unlike
 * `everydayWords`, it keeps the marks, what stands in quotes and the number of the words.
 *
 * Between two spaces, what has the form of an address, of the name of a user or of an id is masked as a whole, also
 * where every word of it is of a list, and so is what holds a word that this log must not print (`ADDRESS_FORMS`). An id
 * of 15 or 18 characters and the name of a host with another ending than those of `HOST_ENDS` have no form of their own:
 * of them each word is masked that is of no list. A number is shown up to six digits. The namespace of the Metadata API
 * and the scheme of a component, which are the same in every org, are left out (`SAME_EVERYWHERE`).
 */
export function maskedText(log: PublicLog, said: unknown, words: ReadonlySet<string>): MaskedText {
  let masked = 0;
  let shown = 0;
  const known = (word: string): boolean =>
    PLAIN_WORD.test(word) && (EVERYDAY_WORDS.has(word.toLowerCase()) || words.has(word.toLowerCase()));
  const mayShow = (word: string): boolean => {
    const [, stem = word, ending] = /^(.+)['\u2019]([ts])$/.exec(word) ?? [];
    if (ending === undefined || ending === 's') return SHORT_NUMBER.test(stem) || known(stem);
    // "doesn't" is "does" and "not", and "can't" is "can" and "not".
    return known(stem) || (stem.endsWith('n') && known(stem.slice(0, -1)));
  };
  const mask = (): string => {
    masked += 1;
    return '…';
  };
  const text = (typeof said === 'string' ? said : '')
    .replace(SAME_EVERYWHERE, '')
    // Whatever is no letter, number, mark or sign, such as a line end, parts two words.
    .replace(/[^\p{L}\p{N}\p{M}\p{P}\p{S}]+/gu, ' ')
    // Two of them begin a command of GitHub Actions, wherever they stand in a line.
    .replace(/#+/g, '#')
    .trim()
    .split(' ')
    .map((chunk) => {
      const [, before = '', core = '', after = ''] = AROUND.exec(chunk) ?? [];
      const plain = core.normalize('NFKC');
      if (core !== '' && (ADDRESS_FORMS.some((form) => form.test(plain)) || !log.clean(plain))) {
        return `${before}${mask()}${after}`;
      }
      return chunk.replace(ANY_WORD, (word) => {
        if (!mayShow(word)) return mask();
        shown += 1;
        return word;
      });
    })
    .join(' ')
    // `….…` is one name that is masked.
    .replace(/…(?:[^\p{L}\p{N}\s…]…)+/gu, '…');
  return { text, masked, shown };
}
