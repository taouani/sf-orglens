# OrgLens

OrgLens is an open-source, local-first impact analysis tool for Salesforce. It reads a live org, a sandbox or a Git
repository, builds a field-level dependency graph in a local SQLite file, and answers impact questions
deterministically. A language model is optional and only explains results.

This repository is a rewrite in TypeScript. The plan and the 27 decisions behind it are in
`docs/plans/re-architecture-plan.md`. Read the plan of the current phase in `docs/plans/` before changing anything.

## How work is done here

These rules come from the maintainer and apply to every phase.

1. **Plan first.** Before a phase is built, a detailed plan for it is written to `docs/plans/phase-N.md` and the
   maintainer approves it. Nothing in a phase is built before that approval.
2. **Every pull request gets a sub-agent code review.** Open the pull request, start a separate agent to review
   it, and resolve or answer every finding. Tick the box in the pull request template.
3. **Merging.** A pull request may be merged once CI is green on all platforms and every review comment is
   resolved.
4. **Phase close.** When a phase is built: update the overall plan, write a test plan the maintainer can follow by
   hand in `docs/test-plans/phase-N.md`, and write a short phase report.
5. **Everything is in git.** Plans, test plans, research notes and decision records live in `docs/`. A decision
   that changes the architecture, the data model, the storage format, a public contract or the scope of a release
   gets a record in `docs/adr/`.
6. **Scope follows the plan.** No feature from a later phase is started early. No rider (automation order,
   integration map, security audit) and no language-model feature starts before the correctness gate has passed.
   A command is added to the CLI only once it does something: no stubs. One trial runs beside the gate, by the
   maintainer's choice: the trial of process discovery, throwaway code in `trial/process` that changes nothing in the
   engine and ships nothing (`docs/plans/process-trial.md`, decision record 0244). Its second part drafts the
   processes of an org for someone who does not know it, and one test of its second round uses a language model, on
   public projects and the invented app only (`docs/plans/process-draft.md`, decision record 0251). No rule of it is
   made for one org.

## Data rules

- Never add data from a real org: no metadata, recorded API responses, org ids, host names or user names. Test
  data is written for the purpose, or fetched from public repositories pinned by commit. One file is the exception: the
  model of the standard objects, `packages/engine/standard/model.json`, which the step "standard" of "Live org" took
  from a fresh scratch org made for it, and which holds the names and types of the standard objects and fields and
  nothing else. It is committed as the run wrote it, with the SHA-256 its log printed (decision record 0187).
  Of one real org the maintainer let causes in general words and shares in percent of the trial of process discovery into
  the repository, with no name and no count, and reads each such text before it is merged (decision record 0251).
- Never copy fixtures, recordings or code from the earlier private OrgLens prototypes into this repository.
- No credentials anywhere: not in code, tests, fixtures, logs, workflow files or pull request text. Credentials for the
  test org, and for the Dev Hub that scratch orgs are created from (decision record 0147), exist only as GitHub Actions
  secrets and are used only by the live-org workflow, which a maintainer starts and which logs in to both once a week by
  itself. A step that logs in to one gets the secrets of that one only, and a step that creates a scratch org those of
  the Dev Hub. The step that fetches the reference app of the trial of process discovery from its branch gets none, and
  no code of that branch runs (decision record 0246). The log of the workflow is public: a step of it prints sentences
  of its own. They hold numbers, codes, the kinds and resolutions of references, names of metadata types and of their
  elements, the names of the user permissions of Salesforce that an entry of a profile, a permission set or a muting
  permission set names, and names of the fixture project, among them the standard fields and objects the mock org of the
  tests writes into its descriptions of the objects of the project. A step of a public codebase on a scratch org names a
  component where every word of its name stands in the files and the paths of the codebase (decision record 0182), and
  the step "standard" the edition and the features of its definition and the objects and fields its tool names as signs
  of the features (decision record 0186). The step "process app" names the components and files of the reference app of
  the trial of process discovery, and shows what Salesforce says of its deploy, and of what component, with every word
  masked that is neither of the short list of everyday words, nor of the list of the words of the problems of a deploy
  that the step keeps for itself (`deploy-words.ts`), nor of the metadata of Salesforce, nor of the files of the app.
  Whatever holds an `@` or `://`, the name of a host with one of ten endings, an address of numbers and an id written in
  groups are masked by their form, whatever words they are made of. An id of 15 or 18 characters and the name of a host
  with another ending are masked by their words only, so such a name is shown where every word of it is of a list
  (decision record 0246). Of the runs of the finders on the app it prints numbers, words of the fixed lists of the
  trial, the ids of the processes of the answer key, and the components of the app at which a process starts that the
  scratch org and Git show otherwise. A component that is not of the app is counted and never named, and of an error of
  a finder only its name, where it is of a short list, and its place in this repository are shown (decision record
  0249). A step makes each line safe for the runner before it prints it, so that no name in it begins a command of the
  runner (`safeLine`). They hold no name of another component of the org, only how such a name is built.
  They hold no message that OrgLens, a Salesforce library or Salesforce wrote, unless its whole text has a form the step
  lists. Of a message in another form, but for what Salesforce says of the deploy of that app, only the words of a short
  list of everyday words are shown (`packages/engine/test/live/public-log.ts` has the rule, decision record 0033 the
  reasons). No file of the org is kept or uploaded, but one: the model of the standard objects that the step "standard"
  takes from a scratch org made for it, which holds the names and types of the standard objects and fields and nothing
  else. The first process of the step checks its form before it writes it, and the run keeps it as an artifact for 7
  days (decision record 0186).
- The assistant publishes nothing to npm and moves no tag there. It has no account on npm and never holds a
  token for it. The packages are published by the workflow "Pre-release", started by hand on `main`, in the
  environment `npm-next` of GitHub, which waits for the maintainer's approval (decision record 0053). A run with
  "publish" on cannot be undone and is started only after the maintainer has said so for that version. The
  assistant never approves a job in that environment, never reviews a deployment that waits there and never
  changes the environment, also where the access it works with would let it.
- The fixture project is the only thing that is ever deployed to the test org, by a tool of the tests
  (`packages/engine/test/live/deploy-fixture.ts`). The tool changes one thing on the way: the made-up user of the
  outbound message becomes the user it logs in as. In a step of its own it sends one more thing, and nothing else: one
  flow of the project as a draft, so that the org holds an active version of it and a newer one. A second tool sends 26
  components of the project changed, one of each type of the project that a refresh could take over or that gives
  access, but for a tab, a flow and a page layout, and two fields, and then the same as the project holds them, so that
  the org holds the project as before (`packages/engine/test/live/measure-dates.ts`, decision records 0106, 0174 and
  0176). It sends the other files of each as they are, of an object only the changed parts, and the files of the labels
  and of the workflow rules of one object whole. A third tool sends 23 of them, all but the permission sets and their
  group, in the same two deploys around two refreshes and two whole snapshots of the test org, and only where the org
  holds those 23 as the project does (`packages/engine/test/live/refresh-org.ts`, decision records 0133, 0176 and 0177).
  A fourth tool asks the test org to validate the deletes and the changes of type of the history of the project
  (`fixtures/history`) without making them (`checkOnly`, `packages/engine/test/live/validate-changes.ts`, decision
  record 0107): Salesforce checks such a deploy as it would one that is made, and makes nothing of it. Besides the
  fixture project, and the reference app named at the end of this rule, only the public codebases apex-recipes and
  nebula-logger are ever deployed to an org: each to a scratch org of its own, at the commit and from the folders
  `fixtures/corpora.toml` names and without a change, by a tool that creates the org from the Dev Hub with the
  definition the codebase holds for a scratch org, as it is, takes a snapshot of it and deletes it, also after a failure
  (`packages/engine/test/live/deploy-codebase.ts`, decision records 0147 and 0182). One more scratch org is created, for
  the model of the standard objects: with the definition of this repository `fixtures/standard-model/scratch-def.json`,
  by a tool that sends it nothing but the settings of the definition, describes its objects and deletes it, also after a
  failure (`packages/engine/test/live/describe-standard.ts`, decision record 0186). One invented project may be
  deployed as well: the reference app of the trial of process discovery (`trial/process/measured/reference-sfdx`), to
  a scratch org of its own, as it is and with no record, by a step of "Live org" that takes a snapshot of it and
  deletes the org, also after a failure (`docs/plans/process-trial.md`, decision record 0245). The tool takes the app
  as data from the commit of its branch that the log names, and creates the org with the definition of this repository
  `trial/process/scratch-def.json`. It sends nothing where a file of a package folder of the app would be left out, and
  only a deploy that Salesforce refused with a problem of a component counts as a failed one
  (`packages/engine/test/live/deploy-process-app.ts`, decision record 0246). Once the org is deleted, or
  could not be, the step takes the variables of the login out of its own process and runs the two finders and the scorer
  of the trial, as this repository holds them, on that snapshot and then on the app as Git holds it, each in a process
  that gets no variable of a login. Of what was fetched it reads the app, its manifest, its key and its rows of
  configuration, as data, nothing behind a link that leads elsewhere and no key of another project
  (`packages/engine/test/live/process-runs.ts`, decision record 0249).
- OrgLens reads metadata only. Nothing here may query record data. One thing is outside the code of OrgLens: when the
  Salesforce library renews an expired login, it asks the org about the org itself. Decision record 0031 names those
  requests, and a test pins them. Through the Tooling API the engine queries three objects:
  `MetadataComponentDependency`, which says which component refers to which, `FlowDefinition`, which names the active
  and the latest version of each flow, and `Flow`, which names every version of a flow (`sources/dependency-api.ts`,
  decision records 0067 and 0078). A test holds every query against them. Through the REST API the engine asks for the
  description of each object a snapshot holds a file of (`sources/describe.ts`, decision record 0085), and of each
  object its flows read that the list of the org names and the snapshot holds no file of (decision record 0207), which
  says what the object holds and no value of a record, and once for the list of the objects of the org, and once more
  after the descriptions where it gave none (decision records 0168 and 0211), which names them and holds no record.
  A test holds every address the engine asks for. A tool of the
  tests asks the test org for more of the same kind (`packages/engine/test/live/probe-org.ts`). The objects it reads
  describe metadata. The same tool asks the Metadata API for one flow of the fixture project by the numbers of its
  versions, and keeps no file. Another tool retrieves the profiles, permission sets, their groups and the muting
  permission sets of the test org, alone and with every component they can give access to
  (`packages/engine/test/live/measure-access.ts`, decision record 0105), and keeps no file either. To create a scratch
  org, the Salesforce library writes a record `ScratchOrgInfo` in the Dev Hub and reads it by its id until the org is
  ready, asks the Dev Hub and the scratch org about the org itself, asks the scratch org whether it is a Dev Hub, deploys
  the settings of the definition to it and sets the counter of each `SourceMember` it holds to 0. To delete it, the tool
  reads the record `ActiveScratchOrg` of its user in the Dev Hub and deletes it. Decision record 0182 names each
  request. No record of an object of a codebase is read. The tool of the standard model asks its scratch org for the
  list of its objects and for the description of each one whose name holds no `__`, as a snapshot asks (decision
  record 0186), and reads no record.

## Architecture

One engine library, thin clients.

```
packages/engine/src
  core         keys, reference vocabulary, errors, logging     imports nothing else in the engine
  sources      org, sandbox and Git access                     may import core
  extraction   parsers that produce components and references  may import core, sources
  store        the SQLite workspace database                   may import core .. extraction
  engines      impact, comparison, access, coverage            may import core .. store
  api          the public API                                  may import everything
packages/cli   the `orglens` binary                            imports only `@sf-orglens/engine`
```

- A layer imports only from layers above it in this list. The list is defined once, in `layers.cjs`.
- `trial/apex` is the Apex trial of Phase 0 (decision record 0018): two parser adapters under one resolver. It is
  not part of the engine and is not shipped. Its tests run with the others. The maintainer chose
  `web-tree-sitter-sfapex` on 13 November 2026. The engine took both adapters from it (decision record 0083), and
  the trial stays as it was scored.
- `trial/process` is the trial of process discovery (decision record 0244): code that lists the business processes of a
  stored snapshot with no language model, held against answer keys. It opens a workspace read-only, imports the modules
  of the engine by path, is not part of the engine and is not shipped. Its tests run with the others. Its ground is
  built: an invented project, the keys of the development data, the reader of a snapshot and the scorer. So are the
  facts it reads from the files of a snapshot, also of Apex, pages and components (`src/facts`), the finder from flows
  (`src/finder`) and the finder from lifecycles (`src/lifecycles`). What they were measured on is in
  `trial/process/measured`: the answer keys, the specification and the reference app, sealed before the first measured
  run and not changed since. The trial does not pass: no finder reached the first mark on any of the three sets
  (`docs/research/process-trial/`).
- `packages/engine/src/index.ts` re-exports `api/` and nothing else. Clients never reach into the engine.
- Only `sources/` may import `@salesforce/*` and `@jsforce/*`. This is about the code of the engine. A test may
  import them.
- The rules are enforced twice: by the ESLint rule `orglens/layers` (`tools/eslint-plugin-orglens.js`, which
  resolves every static import, `import()`, type import and `require`) and by dependency-cruiser. The boundary
  between a client and the engine is guarded a third time by the `exports` map of the engine package.
- `pnpm run check:boundaries` writes probe files that break the rules, plus control probes with allowed imports,
  and checks each tool's verdict. It fails when a rule has no probe. When a rule is added or changed, add a probe.
- `packages/engine/src` contains only the six layer folders and `index.ts`.
- Every source is read into a `SourceTree` (`sources/tree.ts`): sorted paths with forward slashes, and a function
  that returns the bytes of one. Nothing after `sources/` asks where a file came from. Reading a source never
  changes it.
- XML is read with the reader of the engine, `extraction/xml.ts` (decision record 0039). It gives the place of
  every element and of every character of a text, and refuses a file it does not know with an issue. An "&" that
  starts no reference XML knows is the character itself, as the Salesforce CLI reads it, with the note
  `XML_BARE_AMPERSAND` (decision record 0213). No code
  of the engine imports `fast-xml-parser`: it is the second opinion in the tests of the reader, and the tools of
  the layer rules refuse it elsewhere.
- An analysis is `analyseSource` (`extraction/analyse.ts`): from a `SourceTree` and the list of its components to
  a component for each, with references and issues. An analyser reads names with their places first and resolves
  them against the model of objects (`extraction/model.ts`) afterwards. A component it is handed is never dropped
  without an issue, a failure costs one component, and a name it does not find is `unresolved` or `external`,
  never guessed. Decision record 0041 has the rules and lists what is not read yet.
- Apex is read with the reader of the engine, `extraction/apex-reader.ts`, built on `web-tree-sitter-sfapex`
  (decision record 0083). It lowers the tree of the parser into the model of `extraction/apex-syntax.ts`, which
  knows nothing of a parser, and frees the tree. Its grammar is loaded once in a process, by the analysis of a
  snapshot that holds a class or a trigger, and by nothing else. A class or a trigger that does not parse, or whose
  file holds more than the one it declares, is the error `APEX_MALFORMED` of its component, at the first place the
  parser cannot read. Before that, four forms of Apex the grammar does not read are repaired where the parser fails,
  `boolean.` in small letters, `WITH USER_MODE` or `SYSTEM_MODE` in a search, which the search keeps as its `mode`,
  brackets around the target of an assignment, and `Trigger.` at the start of a statement, without moving a
  character, and the text is parsed again; the text of a node is read as written (`repaired` and `textOf`, decision
  records 0139 and 0155). A fault of the reader is `ANALYSIS_FAILED`. The tests hold the reader against a second
  parser, `@apexdevtools/apex-parser`, ported to the same model (`test/helpers/apex-parser-adapter.ts`). No code of
  the engine imports it, and the tools of the layer rules refuse it there.
- A class or a trigger is a component, and each of its members is a component below it: a method, a constructor, a
  property, a member variable, the static and the instance initialisers, and an inner class with its own members
  (`extraction/apex.ts`, decision record 0084). The key of a method holds its signature, with each type as written,
  folded, without `System.` and an inner type of the class after the name of the class. A class extends and
  implements a class of the snapshot, a trigger is `triggers-on` its object with its events, and a member uses as a
  type a class of the snapshot or an object. A name of Salesforce that is no object gives nothing, and a `new` of a
  class is a call, which the resolver reads. A test class, its members and a test method carry `test` in their
  attributes. A class whose code is `(hidden)`, or that has no file of code, is not analysed, with the warning
  `APEX_NO_CODE`, which a report shows as a note where the code is hidden (decision record 0253).
- What the code of a member reads and writes is read by the resolver of Apex (`extraction/apex-resolver.ts`, decision
  record 0087), once every class and trigger was read: the fields of records, also through relationships, the variables
  and properties of classes, the tokens of objects and fields, and the objects DML writes, with `op`. A name is a local
  or a parameter, then a member of its class, of a class it extends or around it, then a class, then an object. Each
  name of an object or a field is checked against the files and the descriptions of the snapshot
  (`extraction/apex-schema.ts`): one that a file or a description defines, or an object every org has or the org lists
  by a custom name, keeps the tier of its syntax, and any other is `probable`, also a field of the short lists of the
  model and an object only the list knows by a name without a suffix. A field that an object the org described lacks is
  `unresolved`, with `FIELD_NOT_DESCRIBED`, but without it where the member asks the object for that field first
  (`asksForField`, decision record 0266). After them comes the model of the standard objects that the engine ships
  (`api/standard-model.ts`, decision record 0187): of an object no description of the org describes, a field the model
  holds is checked where no file defines it, a relationship it holds with one object leads there, one to several leads
  where the short lists say, where the model names that object, and what is read of such a record is `probable` at most
  (`guessed`), and a child relationship it names refers to its lookup field, which it checks where it holds the child
  object. Its objects count as ones the org lists. It never denies: a name it lacks is as it would be without it. A name
  it holds as a field of an object, and not as a relationship, is no relationship there, whatever the short lists say,
  as `LastModifiedBy` of a `FlowDefinitionView`, a text (decision record 0188). A Git source gets every object of it,
  and a snapshot of an org only those the org was not asked to describe, or was asked to describe only because a flow
  reads it and did not (decision record 0207), and, where it gave its list, lists, never `AggregateResult` and `Name`. A
  `__r` name nothing defines is guessed as its lookup, with `RELATIONSHIP_GUESSED`, and a name the code uses as a list
  is a child relationship that is not followed. A name after a relationship that a description, or the model, says can
  lead to several objects, where the short lists take none of them, is read on each that has it, `possible`, or
  `probable` where only one has it (`ofEachEnd`, decision record 0260). Where none has it, one can have it unseen or it
  can lead to more than 10 objects, as `What` of a task, it leaves `PATH_NOT_FOLLOWED`, and so do a relationship of no
  known end and DML on records of no known object. `Type` after a relationship to several objects, but for `Folder.Type`,
  is the name of the object of the record and gives nothing. A record that is such a one or another is read as each
  (`eitherRecord`). A query in brackets reads its object and every field it names, also in a subquery through a
  child relationship, which refers to the lookup field behind it, and a search reads the objects it returns and their
  fields (decision record 0088), with the `via` `soql` or `sosl`. A subquery through a child relationship of no known
  object, the fields after `ELSE` of a `TYPEOF` and `FIELDS(ALL)` leave `PATH_NOT_FOLLOWED` too. A call of a method of
  the snapshot `calls` the method that the declared type of what it is made on, its name and the number and the types of
  its arguments choose, and is `probable` to each override that the class of the value can reach and wherever the types
  do not tell the methods apart. A `new` of a class calls the constructor its arguments choose, or the class where it
  declares none, a call into a class whose code is not read refers to the class with `attrs.method`, and a value of an
  enum that the code names reads the enum (decision record 0089). A call by the name of a class of the snapshot of a
  method it does not declare with that name and number of arguments refers to the class with `attrs.method` too, where
  the code can name it so and is not of it (decision record 0143). Such a call of the class's own code, one on a value
  of a class of the snapshot or with nothing in front, and a `new`, `this(...)` or `super(...)` that no constructor the
  class declares fits by the number of arguments, is an `unresolved` reference, `probable`, with the class, the method
  and the number of arguments in `attrs.class`, `attrs.method` and `attrs.arguments`, where no method every value, every
  exception or an enum has can run for it (`missing`) and the class is of the namespace of the code. A type written with
  `System.` is never a class of the snapshot (decision record 0152). Where something the snapshot does not hold can give
  the class the method, a class that the class or one it extends extends, but `Exception`, or for an abstract class or
  an interface an interface too, the reference has `attrs.outside`, and a `new` or a `super(...)` of a class that
  declares no constructor, with more arguments than such a class takes, none or two for what may be an exception, is
  kept too (decision record 0153). A variable or a constant that code reads or sets through a class whose code is not
  read reads or writes the class, and so does one that code names by the name of a class of the snapshot that declares
  no variable or property of the name, nor a class it extends, where nothing follows it, the code can name the class so
  and is not of it, and the name of the class is no variable the code can have from a class the snapshot does not show,
  which holds for a call of a method the class does not declare too (decision record 0200). `Label.Name`,
  `Label.ns.Name` and `Page.Name` refer to the custom label and the Visualforce page, with the `via` `token`, unless
  code of the name `Label` or `Page` hides the namespace, and the file of a lookup field says where it leads only where
  it names the object or is a hierarchy field: otherwise the description of the org does, and the short lists only where
  it does not name the relationship (decision record 0136). A `new` of `DataWeaveScriptResource.Name` refers to the
  DataWeave resource, with the `via` `new`, and `Object__Share.RowCause.Reason__c` to the sharing reason
  `Object__c.Reason__c`, with the `via` `token` (decision record 0183). A text that a query or a search of `Database` or
  `Search` runs, that `get`, `put` or `getSObject` of a record, the map of fields of a describe,
  `Schema.getGlobalDescribe()` or `Type.forName` is given, names what it holds, with the `via` `text`, at `probable` at
  most (decision record 0090). DML on records whose object only such a text names, as those of `Database.query` or of
  `getSObject` with a text, writes the object `probable` at most too, unless the code names the object in the declared
  type of what holds them, in a cast or in the other way of a condition (decision record 0157). The resolver follows how
  a member builds the text, with its constants and the texts that methods of the snapshot give back, and puts each name
  where its characters stand in the code. `String.join` reads the items of a list or a set of texts that the code writes
  out at the call, of a constant of a class that no code of the snapshot changes or hands on, and of one that a member
  declares with a value and only fills in with `add` and `addAll` or gives another with `=` (`listsLetGo`); the names of
  an item that the member does not write as a literal stand where the joined text enters another (`loosened` and
  `placed`, decision record 0180). It reads the same of the lists of a map of texts to lists of texts that a member
  declares with a value and fills by key with `get` and `add` or with `put`: each key is a text the code shows it can
  be, under its conditions, so an item goes in the list of the key its own record of custom metadata names, where the
  key is read from that record (`mapsLetGo`, decision record 0217). A list, a set or an array of texts that a method of
  the snapshot only reads is read again at each call of it, with the list the call gives: a call of such a method by its
  name alone, on `this` or on a class of the snapshot does not let the list go, where every method of that name and
  number of arguments only reads it (a constructor and a virtual or overriding method of a global class do not count), a
  list the caller does not follow is a part that is not known at the call, and a loop through a list that is followed
  gives its variable each item (`handling`, `itemsOf`, decision record 0219). Where a call makes more texts of what the
  method does than are followed, it says that there are others (`othersAt`, decision record 0233). A method may also add
  to such a list, or fill a map of lists that it is handed, by the ways of record 0217, where the call is a statement of
  its own: it is worked out once, and the caller's list then holds what the parameter holds where the method ends, with
  the texts the call gives, and a `try` around the call also what it holds where an exception leaves the method (`fill`,
  `leftIn`, decision record 0231). A clause of a `try` and the block after `finally` are read from every place where the
  block can be left: before a variable or a key gets another value, at a `throw`, a `return`, a `break` and a `continue`
  (`Context.stops`). The body of a loop is read again, up to four times, as long as a text, a list or a map that the
  loop uses starts a round with more than the rounds before found (`loop`). What a round adds to a text or a list stands
  after what the variable held before the loop or is given in it, and never after what an earlier round added, so
  nothing grows from round to round (`Rounds` of `extraction/apex-loops.ts`). A text that the loop only changes, as with
  `removeEnd`, is given anew, and the next round starts from it (`isOnlyChanged`, decision record 0237). A path or a key
  that several rounds build, as `path += part + '.'` does, holds a part that is not known. A name of a text that is no
  query, where another text of the same value is one that lacks the name, is a `PATH_NOT_FOLLOWED` (`namesNotRead`,
  decision record 0232). A key that is a parameter is followed only where it is the only key the method uses. A list of
  texts, or a map of texts to such lists, that a variable of a class keeps holds every item that the code of the file of
  the class puts in it, in whatever order its members run, where only that code changes it, in the ways that are
  followed of a list of a member: no property, not `global`, and no annotation but `@TestVisible` (`heldVar`,
  `HeldVariables` of `extraction/apex-held.ts`, decision record 0235). `keySet()` of a map of lists gives its keys as a
  list of texts, and each goes with its own list only, also where a call hands it to a method (`asRounds`, `tiedArgs`,
  decision record 0239). A member that takes the list of a key that its class keeps out of a map it is handed says
  itself that the names are not known, as no call of it can give them (`handsOn`, decision record 0239). What
  `toLowerCase`, `trim`, `removeEnd` and the like make of a parameter or of an item of such a variable is made once its
  text is there (`changedBy`), also of an end of which the code writes a part beside it. Where they take away more than
  the text holds, the text is not known, but where that is white space and none stands beside it (`trimmedBeside`). A
  token or a describe of an object that a text names keeps the texts that name it, and a field that `getMap().get` takes
  from it is one of each object its text can go with, also where a call gives the two or where a condition gives the
  describe of one of two objects (`NamedObject`, `pairsOf`, decision record 0238). A record, a list, a set or a map of
  records, a token, a describe or an id that a method takes for any object, and a text it makes records of with
  `JSON.deserialize`, is of the object that a call gives it: the object of the argument `n` is a parameter of its own,
  with the number `arity + n`, and all the objects of a list with several one with `2 * arity + n` (`takesObject`,
  `objectGiven`, `withOthers`), and the call reports the field or the DML, `probable` (`namedOfObjects`, `dmlOnNamed`).
  A variable of any object that the member gives other records, and a list it fills, holds every object that the member
  gives it anywhere, which the member is read a few times to learn (`objectsHeld`, `recordsUsed`), and one of no known
  object too where other code can fill the list (`kept`). The scope of a batch is of the query of the `start` of its
  class or of one that extends it, and of what a call gives it (`givenBySalesforce`), and the records of a query of a
  text are of the object it names, also where a call names it (`partsBetween`). A row of a query with an aggregate
  function has no field and no DML (`isRowOfAggregates`). A way that asks for the object, with `instanceof`, `switch`, a
  token or its name, is read for that object alone, of what a call gives only. A field that only some of the objects of
  a use have is one of those, and one that the described object, a custom object or, in a repository, an object with a
  file lacks is left out where the use may never be made on it (`lacking`). Of a record of no known object the method
  warns once, and a call only where it gives the name of the field or the text that names the object (`saysOfObject`,
  decision record 0257). A part that is not known is a `possible` reference to its object, or a `PATH_NOT_FOLLOWED` that
  says what is not known. What a method of the
  snapshot does with a text it is handed as a `String` is read again at each call of it, with the text the call gives,
  and the call reports the names its own characters make (decision record 0091). Of a query or a search it reports what
  the method does not report itself, each name with how the query runs and each warning, which the analysis asks of the
  method (`sayingOf`, decision record 0234). A method that only calls of the snapshot reach, and no call on a value of
  no known class can reach, says nothing of such a parameter, but still of what it does not know itself; a method that
  calls itself, also through others, keeps what it says. A call on a value reaches no static method, a call of no known
  class reaches a private one only from code of the same outermost class, unless it is `@TestVisible`, and a value of a
  type the resolver does not find is of a class of the snapshot only where one extends or implements a type of that name
  or has that name (decision record 0156). A text that a method makes or gives back in a way of a condition on a
  `String` parameter it never assigns, `==` or `!=` with a literal text or a constant of literal texts, `equals`,
  `equalsIgnoreCase`, a `when` of a `switch`, or `null` in place of the text, also as `String.isEmpty` and
  `String.isNotBlank` ask for it (decision record 0242), remembers the condition, a text is not built of values whose
  conditions rule each other out, and a call reads such a text unless an argument that is every text it can be, a
  literal text, `null` or such a constant, rules the conditions out. A variable does only where it is declared with such
  a value and never assigned again (decision record 0230), since any other can be `null` or a text a loop builds, and a
  `catch` runs under the conditions around its `try` (decision record 0170). A condition moves to the calls of the
  caller only where the argument is a parameter of the caller, or a variable declared with it and never assigned again
  (`shown`). A `Boolean` parameter the method never assigns is such a parameter too: a condition of it alone, or of `==`
  or `!=` with `true`, `false` or a constant of one, says whether it is `true`, and a call that gives `true`, `false`,
  `null` or such a constant chooses the ways of what the method gives back and, where the method has a `String`
  parameter, of what it does with it, in whose text the flag stands as a part that is not known. A call into a method of
  a group that calls each other rules out no way of it (decision record 0173). Such a group is worked out again once it
  is found, in an order of its own, and a method that is met only then and calls back joins it (`workAgain`, decision
  record 0230). Beside a way of a value that gives `null`, the others keep no condition that says whether a parameter is
  `null` (`eitherUnder`). Where a call gives `null` for a part of a longer text, the word `null` stands there (`none` of
  a piece), of which nothing is said: a name that holds it or stands right in front of it is none, and the names beside
  it are read. An item that is `null` is none of a list (decision record 0242).
  A variable of a class holds the texts, the records of any object, the tokens and describes and the records of custom
  metadata that the code gives it, with what one call of a constructor gives several variables tied together
  (`HeldVar`, `textsInto`, `apex-held.ts`, `OF_ONE_OBJECT`). The member that gives it a value goes on with that value, or
  with any that other code gives it while a method that the member calls runs (`othersGive`, `holdsAnother`), and any
  other member reads each that a member leaves in it. What puts something into a list a class keeps by its index, by
  another variable or by a method is found by `apex-shared-lists.ts`. A map of texts to texts is followed as the list of its entries
  (`entryOf`, `valuesAt`), and one that a class fills by the names of objects, also with `Schema.getGlobalDescribe()`,
  gives the object of the name (`apex-describes.ts`). The methods that give a part of a text are in
  `apex-text-methods.ts` (decision record 0259). A member reads an object that it makes, that a call gives back to it or
  that a class keeps for it with what the member and the methods it calls on the object give its variables, in the order
  of the code (`heldNow`, `putHere`), and a call in one arm of `?:`, or behind `&&`, `||` or `??`, gives what it gives
  in one of two ways (`eitherArm`), under the condition on a parameter that chooses the arm where there is one, and what
  stands after `&&` or `||` is read under the condition on a parameter or a record of what stands before it. What one
  run of a member gives an object that it makes, under the condition that a variable of its own holds a record of
  custom metadata, goes together as that record holds it (`tieOfRecord`), of an object made before a loop only what one
  line of statements of a round gives, those that the round runs all or none of (`lineAt`, `canLeave`), and a text that
  objects made at many places hold is kept once, with its places, givers and calls in lists (`heldByEither`, decision
  record 0261). What a method does with the variables of its object is read again at each call on an object that the
  code makes at a known place, with what that object holds there, and the caller reports it (`readByCalls`, `ofObject`,
  `Piece.ofCalls`): so a class that puts a query together and runs it names each use's object and fields at that use.
  The method says only what the class gives each of its objects, and what an object of no known place can hold
  (`ownOfObject`, `placesKept`), a method that no code calls says nothing of the uses (`byUnknown`), an object that
  hands a list of its own to one it makes is told at the call (`makerOf`), one that a method makes for each of its calls
  is another one at each (`madeForCalls`), also where the method uses it before it gives it back (`makerAt`), and one
  that a static map keeps is the one of its key (`objectsKept`, `keptUnder`). A field that another member gives an
  object which code elsewhere makes, and that the object of this use lacks, is left to the object that has it
  (`Piece.byOther`). What a member calls on its own object is read with what each object of the class holds together
  (`heldBeside`, decision record 0263). That calls give two texts holds them together only where one call gives each
  (`isOfBoth`), and a piece of a text that stands for others keeps which conditions of the text it was not made under
  (`Piece.apart`), so that `isCrossed` asks each piece alone. A pair that nothing of the code ties is sorted by what the
  snapshot knows. A property that only keeps a value is a variable of its class (`plainOf`), a `Boolean` that keeps the
  answer of a condition chooses the ways as the condition does (`Local.says`, `saidByAnswer`, `flagHanded`),
  `record.get(name)` of a record of a custom metadata type gives what `record.Name` gives, of a name the calls give each
  custom field that the code names anywhere (`heldByName`, `fieldsWritten`), and a list of records has the object that
  it is declared with or that a call hands (`tokenOf`). What a helper writes of an item more than once into one text is
  the same item (`ITSELF`), or nothing at each place for an empty list (`EMPTY`), and the texts of such lists are of
  one form however many items each holds (`formBy`). A query that selects nothing, since the snapshot lacks the record
  that would add a name, is read with a field that is not known (`withAField`, decision record 0264).
  A field of a record of a custom metadata type that holds a text by its
  file, or by the files of its records where no file of the snapshot defines it (decision record 0224), gives the texts
  the records of the snapshot hold, of the records the code names with `getInstance` or `getAll().get`, of those that
  can meet the conditions of the query in brackets that gives them, the ones `AND` joins that compare a field with a
  text or a flag (decision record 0223), or by `=` or `!=` with a value the code writes or a `String` or `Boolean`
  parameter the method never assigns, whose value each call says, also of the records the method gives back (`chosen`
  and `recordsGiven`, decision record 0230), or of every one, at the place where the code reads the field, and a field
  set the code names, by a text or a token, reads the fields it shows there (decision record 0092). Where the code reads
  the field on a local variable, a parameter or the variable of a loop that it never assigns again and whose fields it
  does not set, each text is made under the condition that the variable holds a record that holds it, so the texts of
  two fields read on one variable go together only as one record holds them. A call drops such a condition on a variable
  of the method it calls and keeps one on the caller's, and a variable declared before a loop drops those on the
  variables of the loop (decision record 0171). A value is followed as at most 16 forms of texts, as at most 1,024 texts
  of one form, which differ only in what metadata holds, as the texts the records of a type hold in one field, and as at
  most 1,048,576 pieces in all. Two values of more than 1,024 pairs are put together by their forms: the texts of two
  forms of that many pairs or fewer each with each, and of two forms of more, two texts where one record makes both, and
  a text beside a part that is not known, which stands for the texts of the other form (`formOf`, `paired` and `standIn`
  of `extraction/apex-texts.ts`, decision record 0220). Where a value would be more, and is at most 256 texts, those
  that lack some parts of another one are one text with it: a query that the code puts together of parts it can leave
  out is read with every part (`folded`), each of which keeps the conditions it is made under (`Part`), and a call that
  leaves a part out names nothing in it. Of a value that is more still, the first texts are kept with their conditions,
  in turn one for each set of conditions on the parameters (`firstForms`). What is worked out of a text, a piece of it
  or a condition, as its key, is a private field of that object and no entry of a map beside it (`notesOn`, decision
  record 0265). A condition of the code on a field of such a record, as `rule.Of__c == 'Invoice__c'`, a `switch` on it
  or a checkbox, says which records run the way it stands in, and one on the variable of a loop through texts which
  rounds do (`saidOf`), the records that the code sorts into lists of a member keep their names (`recordsAsTexts`),
  and a text that the code cannot make where it stands is left out (`madeWhere`). A query is read again with a date
  such as `...+0000`, a list without a value or a value known in part in another form (`withValues`), and a text that
  is known as a whole and is no query leaves `PATH_NOT_FOLLOWED`, also where its object is known (decision record
  0255). A query is read around an operator that is not known too (`fillerOf`), and leaves that warning where names of
  it are lost. What the code takes out of a set that the member follows is not in it (`takeFromList`), a constant
  `Boolean` leaves the texts of the other way out (`constantFlag`), and a record of custom metadata that a method hands
  on under a condition is one that meets it (`recordsHere`, decision record 0266). Each name in a text says in
  `attrs.step` which step of decision record 0012 found it, `written`, `metadata` or `built`, a `PATH_NOT_FOLLOWED` that
  a text leads to has `details.via` `text`, and the coverage of `parser:apex` counts both (`texts`, decision record
  0093). A name that `get` of a record reads is no field where it is an alias of the select list of a query in brackets
  that gives records of the object, in the code of the snapshot, and no file, description or short list knows a field of
  that name: it gives nothing (`isAlias`, decision record 0140), and so does one that a text of the same class gives to
  what `toLabel`, `FORMAT` or `convertCurrency` makes in a query of the object (`isAliasOfText`, decision record 0255).
  The method `evaluate(SObject event)` of a class that transaction security policies name as their condition, or that
  such a class extends, is given a record of their event, where it is one and the method does not ask for the kind of
  the record itself (`eventFor`, decision record 0256); nothing else of such a policy is read. `ApexClass` and
  `ApexTrigger` are in `analysis.types`, and a pair the cross-check misses from them is an error (decision record 0101).
- A class keeps the keyword of sharing it declares, or `none`, as `attrs.sharing`, also an inner class, which does not
  take that of the class around it (decision records 0108 and 0130). Each `reads` and `writes` of a query, a search or
  a DML statement (the `via` `soql`, `sosl`, `dml` or `text`) says how its statement runs where the code says so:
  `attrs.runs` `user`, `checked` or `system`, `attrs.how` by what, and `attrs.mark` where that stands. What the
  statement says (`WITH`, `as`) counts first, then `AccessLevel` or `stripInaccessible` of the call it is given to, then,
  for DML, records that `stripInaccessible` gave for the access the operation needs, then the nearest check of
  `isAccessible()` and the like on the describe of its object that the same member makes before it, for a text before
  the call that runs it. A query that a method runs from a text a call hands it takes, at the call, the mode its text,
  the method's call or a check of the method gives it, and a word of `WITH` the method writes is marked in its file. Two
  statements that run one text keep a reference each. A statement of which only some of the texts name a mode that a
  method gives back is not marked (`inOneMode`, decision record 0259). A statement that is not marked runs in system
  mode, or its mode is not known. Nothing is judged.
- A Lightning web component is read by `extraction/lightning.ts` (decision record 0094), with three readers of the
  engine that are no parsers: `extraction/javascript.ts` reads what a module imports, stepping over comments, strings,
  templates and regular expressions, `extraction/styles.ts` what a style sheet imports at its start, `@import 'c/name'`,
  which refers to the component as an import of its module does, with the same origin and `via` (decision record 0194),
  and the elements of components that the selectors of its rules name, `c-name`, which refer to the component with that
  origin and the `via` `selector` (`readSelectors`, decision record 0225), and `extraction/markup.ts` the elements of a
  template with their attributes. An import of an Apex method calls it, the
  `@AuraEnabled` one of its name where some are, an import of an object, a field, also across relationships, a label, a
  custom permission, a static resource, a message channel, by its name without the `__c` of the import, an asset file
  and a component of the project (`c/name`) refers to it, with the origin `parser:javascript` and the `via` `import`
  (decision record 0191), but a message channel of Salesforce, `lightning__Name`, gives nothing (decision record 0204),
  and neither does a module of the namespaces `lightning`, `lightningsnapin`, `commerce` and `experience` (`PROVIDED`,
  decision record 0256).
  Of the file of metadata only the attribute `datasource` of a property and the objects of the targets are read:
  `apex://Name` refers to the class, with the origin `parser:xml` and the `via` `datasource`, and an object of a target
  to the object, with the `via` `target` (`readLightningMeta`, decision records 0183 and 0191). A tag `<c-name>` refers
  to the component (`tag`), and the literal `object-api-name` of a base component and `field-name` of an input or an
  output field in a form refer to the object and the field, `probable` (`attribute`), with the origin `parser:markup`. A
  module or a tag of a form not known is `NAME_NOT_READ`, a file a reader cannot read to its end `FILE_NOT_READ`, and
  the files below `__tests__` are not read. The type is in `analysis.readInPart`, not in `analysis.types`, and its rows
  of the Dependency API are compared. A bundle, a page or a Visualforce component of which a reader read a file has the
  attributes `{}`, which tells the cross-check that it was read (decision record 0100). A file of a Lightning web
  component, an Aura component, a page or a Visualforce component that a reader would read, the file of metadata too,
  and that holds only `(hidden)`, as the test org handed out the files of metadata of Lightning web components that are
  most likely of a managed package, is not read, with one warning `CODE_HIDDEN` of the component (`holdsOnlyHidden`,
  decision record 0189), and a style sheet does not make a component read whose JavaScript or markup holds it (decision
  record 0194).
- An Aura component is read by `extraction/aura.ts` (decision record 0095), with the readers of JavaScript and markup
  and their origins: `markup.ts` also gives the texts between the tags, and `javascript.ts` the strings and the comments
  of a file (`readStrings`). The markup (`.cmp`, `.app`, `.evt`, `.intf`, `.design`) refers to the Apex class of
  `controller`, to the component it extends, the interfaces it implements and the events it handles and registers
  (`attribute`), to a component of the project it holds as `<c:name>` (`tag`) or needs with `aura:dependency`, which is
  a Lightning web component where the snapshot defines only that, to the object of the type of an attribute, to the
  fields `force:recordData` lists, of the object of the attribute it fills, `probable`, to what base components name, as
  in a template, and to each label and static resource of an expression, `{!$Label.c.Name}` and `{!$Resource.Name}`
  (`merge-field`). Nothing else of an expression is read. The design refers to the class of a data source,
  `datasource="apex://Name"` (`datasource`), and to each object of `sfdc:objects` (`target`), as the file of metadata of
  a Lightning web component does (decision record 0195). A style sheet (`.css`) is read by `readTokens` of `styles.ts`,
  and refers, at its first `token(...)` or `t(...)`, to the bundle of the tokens of its namespace, `defaultTokens`, or
  `ns__defaultTokens` for a component of a package, from which the style sheets of a namespace take their tokens,
  `confirmed`, with the origin `parser:javascript` and the `via` `style`, and nothing else of it is read: it does not
  make the component read (decision record 0199). In the JavaScript, a string `c.name` calls the `@AuraEnabled` method
  of that name of the controller of the component, or of the nearest component it extends that has one, and any other
  such string gives nothing. A string `$Label.c.Name` refers to the label, a string `$Resource.Name` to the static
  resource, a string `c:name` to the component and a string `e.c:name` to the event. All are `probable` with the `via`
  `text`, and a label, a static resource or a component named while the code runs is `NAME_NOT_READ`. A label that a
  comment names, as Salesforce documents for a label whose name the code builds, refers to the label, `probable`, with
  the `via` `comment`. A tag, an interface or an event of a namespace of Salesforce gives nothing, and one of another
  namespace is `NAME_NOT_READ`. The type is in `analysis.readInPart`, and its rows are compared.
- A Visualforce page is read by `extraction/visualforce.ts` (decision record 0096), with the reader of markup and the
  origin `parser:markup`: of its first element, `apex:page`, the class of `controller`, each class of the list in
  `extensions` and the object of `standardController`, `confirmed`, with the `via` `attribute`. The name of a class is
  read as Apex reads the name of a type, so `Outer.Inner` is the inner class where the snapshot holds a class `Outer`
  and the class `Outer__Inner` of a package otherwise, and the class `Outer` where no `Inner` is known in it. A page of
  a package (`ns__Page`) names what is of its package without the prefix (`resolvePage`). A value that is not built like
  a name and a page that does not start with `apex:page` are `NAME_NOT_READ`. The first start tag is read on its own
  (`readMarkup` with `first-element`), and the rest of the file for these forms (decision records 0205, 0208 and 0209):
  a tag `<c:Name>` refers to the Visualforce component (`tag`), `$Resource.Name`, `$Page.Name` and `$Label.Name` in an
  expression, also in a script or a comment and not in a string, to the static resource, the page and the label
  (`merge-field`), in any case of letters, `$Label.ns.Name` to the label `ns__Name`, and `$Label.c.Name` to `Name`, but
  a label of a namespace of Salesforce, as `$Label.site.Name`, gives nothing, and `pageName` of `apex:include` and
  `template` of `apex:composition` to the page they name (`attribute`), also as `$Page.Name` in an expression there. An
  expression in an expression is a part of it. The first argument of `$Lightning.use` and `$Lightning.createComponent`,
  wherever the call stands, names the Aura application the page starts and the Aura component, or the Lightning web
  component where the snapshot defines only that, it creates (`text`, decision record 0209): a string `c:Name`
  `confirmed`, one whose namespace the code builds, as `namespace + ':Name'`, `probable` in the page's own namespace, in
  a page of a package (`ns__Page`) `ns:Name` as `c:Name` (decision record 0210), a namespace of Aura's own nothing, and
  any other form `NAME_NOT_READ`. A tag of a namespace of Salesforce gives nothing, one of another namespace or with a
  name of another form, `$Resource`, `$Page` or `$Label` of another form and a page to include of another form are
  `NAME_NOT_READ`, an expression that is not closed is `MERGE_FIELD_NOT_CLOSED`, and a stop of the reader of markup
  after the first start tag is `FILE_NOT_READ`. Nothing else of a page is read: no other expression, no other element
  and nothing else of a script. A Visualforce component (`ApexComponent`) is read the same way from its first element,
  `apex:component`, which names a controller and extensions and no standard controller (`readComponent`, decision record
  0198). `ApexPage` and `ApexComponent` are of the logic tier, are in `analysis.readInPart`, and their rows are
  compared.
- The types a reader reads in part, `ApexComponent`, `ApexPage`, `AuraDefinitionBundle` and `LightningComponentBundle`,
  are the list `analysis.readInPart`, stored as `snapshot_analysis.read_in_part` (decision record 0101). The cross-check
  compares the types of `types` and `readInPart`, and a pair it misses from one read in part is a warning. An impact
  answer lists such a type in `notCovered.notAnalysed` with `readInPart: true`, and in `partial` where the snapshot
  holds less of it. For what refers to a component, it stays only where `WHAT_IS_NOT_READ_CAN_NAME` of
  `engines/can-name.ts` says that what is not read of it can name a type of the answer, and once one type stays, the
  types read in part count with those the analysis reads (`namingTypes`). `KNOWN_TYPES` of `core/keys.ts`, the types a
  key takes in any case, is the logic tier and four types of the presentation tier.
- A callout is read by the resolver of Apex, and a named credential by `extraction/named-credentials.ts` (decision
  record 0097). The text that `setEndpoint` of an `HttpRequest` is given is an address. Where it begins with
  `callout:`, the member refers to the named credential whose name follows, `probable`, with the `via` `credential`
  and its step, and the name ends at the first character that is none of a name or at a part that is not known. An
  address that begins with something else gives nothing, as one that `toExternalForm()` gives (decision record 0256). One whose beginning, or the start of whose name, is not
  known is a `PATH_NOT_FOLLOWED` with `details.endsAt` `credential`, which bears only on an answer that holds a named
  credential (`engines/warnings.ts`). The address is a text as any other: it is followed through constants, methods
  and records of custom metadata, and read again at each call of a method that is handed it. A call reports the name
  only where it gives a part of the text up to the end of the name, a character or an empty text (`of` of
  `credentialIn`), and the method that writes both reports it once. The coverage counts it with the names in texts. A
  named credential refers to what it signs in or connects with, `confirmed`, with the origin `parser:xml`: in the
  parameters of the newer kind an external credential, a certificate and an outbound network connection, and in the
  elements of the older kind an authentication provider, two certificates and a connection. `NamedCredential` is in
  `analysis.types`. Nothing of an external credential is read. The Dependency API of the test org reports no pair of
  either kind, so the cross-check counts them with the reason `credential`.
- A profile, a permission set and a muting permission set are read by `extraction/permissions.ts` (decision record
  0125), entry by entry in the order of the file: the component `grants` the object, the field, the record type, the
  application, the tab, the class, the page, the custom permission, the flow, the custom metadata type or the custom
  setting an entry gives access to, `confirmed`, with the origin `parser:xml` and the `via` `permission`, and for the
  first five what it gives in `attrs.access`, in the order of `ACCESS`. An entry that gives nothing is no reference. A
  grant of a muting permission set has `attrs.muted`. A permission set group refers to the sets it holds (`group`), a
  profile to the layouts it assigns, by the name alone (`layout`) where it is built as one (decision record 0127), to
  what overrides an action for its users (`action-override`) and to the flow and the page of a login flow
  (`login-flow`), and a standard tab gives nothing.
  The user permissions an entry turns on are `attrs.userPermissions`, and `attrs.mutedUserPermissions` of a muting
  permission set. The other entries, such as data categories and external data sources, are not read. The four types
  are in `analysis.types`, `MutingPermissionSet` is of the logic tier, the cross-check counts their pairs with the
  reason `permission`, and `ACCESS_INCOMPLETE` counts for an answer as `FLOW_VERSION_UNKNOWN` does, for `--outgoing`
  both only where the start or a result is of a type they name. A snapshot of an org retrieves the four types again
  after the chunks, in a retrieve of their own with every class, page, object, application, custom permission, tab,
  flow, page layout and record type the chunks brought, listed or not, and the definition of each flow, without
  which a profile came back from the test org with no entry for a flow (`retrieveAccess` of `api/org-snapshot.ts`,
  decision records 0126 and 0128). What comes back of the four types replaces what the chunks held, and nothing else of it is
  kept, and a `RETRIEVE_FAILED` that named only components of the four types that came back is removed. A retrieve
  that fails is tried in two halves of the four types, each with all the others (`CHUNK_SPLIT`). After
  `failuresInARow` failures in a row, or one retrieve that gives no result, the rest is not asked for.
  `ACCESS_INCOMPLETE` names each one the snapshot holds that did not come back, with its type in `details.types`.
  Where the retrieve holds a flow without its definition, `FLOW_ACCESS_UNKNOWN` names the profiles that came back and
  the flows, and counts for an answer as `ACCESS_INCOMPLETE` does, for what refers to a component only where it holds
  a flow the warning names (decision record 0129).
  After it, every translation the org lists, of the types of `RETRIEVE_DEPENDENT_TYPES` that are no part of another,
  is retrieved again in retrieves of its own, with what a translation can translate that the chunks brought
  (`TRANSLATED_TYPES`) and the definitions of flows, in halves and with a count of failures of their own, since an org
  hands out a translation with only the entries of what else its retrieve asks for (decision record 0161). What comes
  back of a translation replaces what its chunk gave, also the file of the translation of a field its chunk gave and
  the retrieve did not, unless the component a translation of one component (`Name-language`) translates did not come
  back with it or a file of it could not be read. `TRANSLATIONS_INCOMPLETE` names each translation the snapshot holds
  that did not come back so, with its type in `details.types`. It counts for no answer.
  After them, where the snapshot holds a profile, every setting of a profile the org lists (`ProfilePasswordPolicy` and
  `ProfileSessionSetting`, `PROFILE_SETTING_TYPES`) is retrieved again in retrieves of its own with every profile the
  snapshot holds then, and nothing else, in halves and with a count of failures of their own, since an org hands out such a
  setting otherwise from a chunk that holds no profile, as runs 45 and 65 of "Live org" showed (decision record 0178).
  What comes back of a setting replaces what its chunk gave, and `PROFILE_SETTINGS_INCOMPLETE` names each one that did
  not come back. It counts for no answer.
  The note `ACCESS_RETRIEVED` says what was asked for, how many translations and settings came back, and how long it
  took, and is written last: a snapshot that holds it does not make the retrieves again, and one that is continued
  without it does. A refresh that took the four types over asks only for the translations and the settings of the
  profiles, keeps the `FLOW_ACCESS_UNKNOWN` of the snapshot before, and its note says so (decision record 0177).
- `orglens access <component>` answers who is given access to a component in one snapshot (`api/access.ts`,
  `engines/access.ts`, decision record 0131), from the store: the profiles and the permission sets whose references
  `grants` name it, each permission set group that holds such a set, and what the muting permission sets of the group
  take away. It is asked of an object, a field, a record type, a class, a page, a custom permission, a flow, a tab or an
  application, and of anything else, also a part of a class or a flow, it is the error `ACCESS_NOT_GRANTED`. For an
  object or a field it names the profiles and the sets that hold `ViewAllData` or `ModifyAllData`, or for a field
  `view-all-fields` in a grant of its object, and decides nothing of them, and lists each `reads` and `writes` of it from
  Apex with the keyword of sharing of the class of the member, `apiVersion` of the class or the trigger, which the
  analysis keeps from its file of metadata, and how the statement runs. For a flow it says what its file says
  of who runs it (`flow`: `restricted`, `status` and `trigger`, read when the question is asked), and where a user starts
  it and it is not known to be restricted, it names the profiles and the sets that hold `RunFlow` or `ManageInteraction`,
  "Manage Flow" in Setup (decision records 0247 and 0248).
  It is not complete where the snapshot does not tell whether such a flow is restricted. No user is named. What it does not cover is told
  as for `impact`, of the four types that give access and, for an object or a field, the classes and the triggers.
  `orglens compare --access`, and always the changes of `impact --base --head`, hold the access of two snapshots against
  each other (`engines/access-changes.ts`, decision record 0132): for each profile, permission set and muting permission
  set the grants one side has and the other lacks or that give more or less, by component, with whether the second side
  adds or removes the component, and the user permissions, and for each group the sets it holds more or less. A grant of
  a component a side does not hold is none, and so is a set of a group. A grant only an org has, of a component that a
  repository on the other side does not define, is counted in `outside`, as record 0117 explains such an entry, and
  between two orgs it goes or comes with its component. What a side may lack only because it did not read it is counted
  in `notRead`. A set that a group holds on one side only follows the rules of a grant. The access is compared only
  where the analyses are, and `ACCESS_INCOMPLETE` and `FLOW_ACCESS_UNKNOWN` of a side make it not complete. The
  Markdown of `impact --base --head` holds the rows of the access between the table and the answers, within its size.
- `orglens show <component>` shows what is inside a component of one snapshot (`api/show.ts`, `engines/show.ts`,
  decision record 0243), read from the files the snapshot holds when it is asked: nothing of it is stored, and no
  reference, key or other answer hangs on it. A component is named as for `impact`. An answer has the `attributes`, the
  `sections` and the `elements` of a component, in one JSON form for every type. A view says what of the files of its
  type becomes an attribute or a section, and what it does not say stays in the elements, so nothing a file of metadata
  says is lost without a word: a test holds every file of the fixture project against a second reading of its text.
  `view-apex.ts` is the view of a class, a trigger and their members, with the members and keys of `readApexUnit`.
  `view-objects.ts` is that of an object, a field, a validation rule, a record type, a field set and a record of a
  custom metadata type: the sections of an object are the components the snapshot knows below it, and a field without a
  file has the type and the objects that the description of its object gives, of the org or of the model the engine
  ships, which `from` says, also where nothing in the snapshot names it (`inSnapshot` false). `view-flows.ts` is that of
  a flow and of each of its elements and resources: the elements in the order they run (`inOrder`), with where each
  leads (`next`) and everything the file says of it by the names of the Metadata API, where what can stand more than
  once is always a list (`FLOW_LISTS`). A way that is taken where no other is, such as `next`, is in `next` also where
  the file names none, with `to` null, since the flow ends there. An element of a kind that is not known has the `kind`
  `unknown` and is a step where the flow goes through it, and a flow whose file holds no content has `notShown`
  `content-hidden`. `view-workflows.ts` is that of a file of workflow rules and of each rule and action in it, read from
  files of their own where a project keeps them so. An attribute that an element gives has its name, and its value is a
  flag only where the name is one of `FLAGS` (`flags.ts`): the text `true` of any other element stays a text. Tests hold
  these lists, and the operators and the logic the text of the CLI knows (`show-values.ts`), against the types of the
  Salesforce library. A view reads its facts with `Facts` (`view.ts`), which keeps what was not read for the elements,
  and mostly by a table of attributes (`view-table.ts`). It reads a fact whole or not at all: an element is a text, a
  flag or a number only where its tag says nothing and it holds no element, a number only where the file writes it
  plainly, and a group is a list only where it holds nothing but its entries. What is not read so is `null` or empty,
  and what the file writes stays among the elements, or in an entry under the same name. What a view puts together of
  several facts, such as when a value can be chosen or where a way out of an element of a flow leads, it puts together
  only of facts it understands (`whole` and `wholly` of `Facts`): a way whose target is not understood has `to` null and
  keeps `targetReference`, and the order of the elements does not follow it. What the tag of an entry says is of the
  entry, also under the name of an element that is read in another place. An attribute of an entry that a view says of
  its own, such as the column of an item of a layout, is never taken by an element of that name: `joined` keeps what the
  file writes under `(written)`, only for a name the view makes there, and tests hold that the Salesforce library
  declares no element of such a name (`OWN_NAMES`, `OWN_OF_FLOW`, `OWN_OF_VALUE`). `view-access.ts` is the view of a
  profile, a permission set, a muting permission set and a permission set group, and `view-others.ts` that of a page
  layout, an email template, a report type, a quick action, an application, a named and an external credential, the
  custom labels, a value set and a custom permission: each by a table (`ViewTable`) of the attributes of its type and of
  the lists of its file that are sections, with the element that names an entry and the attributes every entry has. An
  entry is what the file says, nothing of it is judged, and it is no component: what a muting permission set names is
  what it takes away, which the text says in a line (`READ_AS`). A table names only what its type can say, and a test
  holds every name of every table against the Salesforce library. The items of the sections of a layout are one list,
  each with its section and its column, and a section says how many each of its columns holds (`itemsInColumns`), as do
  the layout of a quick action and the sections of a report type. `view-markup.ts` is the view of a Lightning web
  component, an Aura component, a Visualforce page and a Visualforce component, read with the readers of the analysis:
  what the first tag of the markup of its own name says, the tags that declare something in any file of markup, each
  with its attributes as the markup writes them, the tags of components, and the modules the JavaScript imports, each
  with its `file` and `fileLine` and no `line`. Nothing of it is resolved, and no expression and no code is read. The
  names of its tags and of their attributes are compared without case, and so are those of its files. A component of
  any other type is shown by its elements, with what a tag says by an attribute and the text of such an element as
  `(text)`, and a part of another component by its own entry. `xsi:nil` is such an attribute only of an element that
  holds something all the same, or where it says neither that the element has a value nor that it has none. The text
  writes an attribute in a way of its own only where it has the form in which an answer gives it (`IN_ITS_FORM`). Every
  view takes a time that grows with the length of its file, which tests hold with files made for it. A value whose
  element, or the name beside it (`NAMED_BY`), says that it is a secret is `[REDACTED]` (`namesSecret` of
  `core/redact.ts`), and what an element of such a name holds is masked whole, but the type of a value (`xsi:type`). A
  file of metadata that holds only `(hidden)` is a hidden file (`code-hidden`) for every type. `notShown` says what
  cannot be shown, `otherDefinitions` names the files of a component that a repository defines once more, and either
  ends the command with `5`. `--only` shows one part, and a name the component has no section of is `SECTION_UNKNOWN`.
  The files of a component are found by `filesOf`, and its entry in the file of another by `PARTS` and `OTHER_PARTS`,
  which tests hold against the Salesforce library.
- `orglens list <type>` lists the components of a type that one snapshot holds (`api/list.ts`, decision record 0243),
  all of them or with `--match` those whose names hold a text, so that one can be named for `show`, `impact` and
  `access`. A component is of the type its key starts with, also what another contains by its name, such as a field of
  an object, and a part after `#`, such as a method, is of none (`everyOfType` of the graph). The type is named in any case
  and is one the source said something of when the snapshot was taken, a line of `coverage`, or one the snapshot holds
  a component of (`typesOfKeys`): any other name is `TYPE_UNKNOWN`, never an empty list. `complete` is false, and the
  command ends with `5`, where the snapshot may hold fewer components of the type than the source has: by the counts of
  the listing, where it holds fewer than came back (`held` below `retrieved`), and where a number of `mayLack` is not 0,
  the errors of the reading that name the type or no type, the errors of the analysis that can have cost a component
  of it (`countErrorsThatCost`: one about the file of a component counts for the types of `PARTS` such a file can hold,
  one about a file of no component for every type), and the components of the type that Salesforce reports and the org
  did not list, as the stored cross-check counts them. The last line names a command of `show` written for bash, zsh
  and PowerShell (`inEveryShell` of the CLI), for the first component whose name has one form for all three.
- A formula is read with the reader of the engine, `extraction/formula.ts` (decision record 0042): the formula
  of a field, its default value and the condition of a validation rule. It knows no function, so a call is any
  name before a bracket. A formula it cannot read as a whole is kept: a warning says where it stopped, and the
  names among its tokens are `probable`. `fixtures/formula-probes.yaml` must be read without a problem.
- A name in a text is read by shared code (decision record 0059). A reader hands its names over as they are
  written, each with its place (`extraction/raw-references.ts`), and `resolveReferences` resolves them when
  every file was read. `extraction/names-in-text.ts` reads the three ways a name stands in a text: the formula
  of a field or a rule, the formula of a flow, which has a merge field `{!Resource.Path}` where the other has a
  name, and a text with merge fields, where only what stands in the braces is read. In the formula of a flow a name of a
  variable outside braces, `PRIORVALUE($Record.Status__c)`, is read as one in braces, and the braces can hold a formula
  (decision record 0256), also where two snapshots are compared. The caller says what the first name of a merge field is. `fixtures/merge-field-probes.yaml` must be read as each probe says.
- A flow is read by `extraction/flows.ts`, from its file alone (decision record 0061). The flow is a component, and each
  of its elements and resources is a component below it (`Flow:<flow>#element:<name>`), which a reference starts at.
  `resourcesOf` says what each resource holds: a record of an object, something that holds no record, or something of
  which that is not known, and then a path from it is not followed and a warning says so, unless only `Id` stands after
  it, which gives no reference anyway (decision record 0082). What an external service gives back, and a value of a class
  `ExternalService__...`, holds no record (`service` of `MergeStart`), and `[$EachItem]` after a list says one item of it
  (decision record 0256). An element of a kind the reader does not know is kept,
  with a warning and its names as `probable`. A record variable and a transform that makes a record refer to the object
  they declare (decision record 0196). The first row a user selected in a data table of a screen
  (`flowruntime:datatable`), and all the rows a user selected, are records of the object its type stands for
  (`GENERIC_OUTPUTS`, decision record 0197). A text that a condition compares `RecordType.DeveloperName` of a record
  with names the record type, also behind a relationship that says the kind of record it is taken as, such as
  `What:Account` (decision record 0158). The analysis has a row of its own for flows (`parser:flow`). A row of the
  Dependency API from a flow is compared where it is from the version the snapshot holds, and counted otherwise
  (decision records 0067 and 0078). An Apex action calls the invocable method of its class beside the class, a parameter
  of it writes or reads the invocable variable of its name (`parameter`), and a name after a result the action stores is
  followed from the object the result holds, where the analysis of Apex knows the class (`extraction/invocable.ts`,
  decision record 0102). An Apex action that names its class as Salesforce does where it gives no name, by the first 15
  characters of its id and `NotFound`, names the class the org lists with that id, and so does a call of an Apex
  plugin. Where the org lists no class with that id, and in a repository, it names none, with `NAME_NOT_READ`
  (`CLASS_BY_ID` and `classIds` of the model, decision record 0202).
  An action of the type `outboundMessage`, `quickAction`, `component`, `lwcComponent`, `generatePromptResponse` or
  `batchJobAction` refers to what it runs, as an email alert does: an outbound message and a quick action of an
  object by `Object.Name`, a global quick action, a prompt template and the definition of a batch job
  (`BatchProcessJobDefinition`, which is not read itself) by their names, an Aura or a Lightning web component by
  `c:name`, and one of another namespace, or of none, is `NAME_NOT_READ` (`STARTS`, decision records 0164 and 0222).
  The name of a screen action is a resource of its flow, which holds what the flow it runs gives back, of no known
  object, and so are its first 60 characters where it is longer, as other elements of a flow of a large org held it
  (decision record 0166). A flow whose file holds no element and no status, only settings, as Salesforce hands out a
  flow of a managed package that does not show its content, is not analysed, with the warning `FLOW_NO_CONTENT`
  (`holdsNoContent`, decision record 0144).
- A file of workflow rules is read by `extraction/workflows.ts` (decision record 0063). The file is a component
  with the name of its object, and so is each rule, field update, email alert, outbound message and task in it,
  under the name Salesforce gives it (`WorkflowRule:Invoice__c.Mark_Overdue`). The file contains them, as an object
  contains its fields (`parentKey`). What they name is of the object the file is named after, also the formula of
  a field update that writes on the parent. A rule says whether it is active. An action of a type the reader does
  not know, or of none, is not read, and a warning says so. A test holds the types of action and the groups of the
  file against the Salesforce library. Of these files the Dependency API reports only the fields the formula of a
  field update reads: any other pair of them that no row reports is counted with a reason, and not listed.
- An object refers to the Lightning page, Visualforce page, s-control or Lightning component that overrides one of
  its actions (`extraction/objects.ts`, decision record 0070). The page or component is a target by its name, whatever
  is read of it. A Lightning component is an Aura component, or a Lightning web component where the snapshot defines
  only that. The Dependency API of a large org reported the Lightning page. Whether it reports the others was not
  measured, so a pair to one of them without a row is counted with a reason, and not listed. An impact answer
  follows the reference as any other: an answer about such a page holds the object and, behind it, what refers to
  the object.
- An application is read by `extraction/applications.ts` (decision record 0160). It refers, `confirmed`, with the
  origin `parser:xml`, to the page or component each override of an action assigns, of every user or of a profile, as
  an object does, and to the object and the record type the override is for (`action-override`), to its utility bar
  (`utility-bar`), to its logo, an asset or a document (`logo`), to each tab it shows, opens first or opens records in
  (`tab`), and to the field by which a console opens a record of a tab under another (`console-field`). An override of
  the home page names no object, one that assigns no page gives nothing, and a standard tab gives nothing. The profile
  of an override is no reference, so that a walk does not go through it: its references keep it in `attrs.profile`.
  The settings of a console of the older kind are not read, with a warning. `CustomApplication` is in `analysis.types`
  and of the logic tier. An answer about a page an application assigns holds the application. A pair the Dependency API
  reports from an object to a page that an application assigns to it is counted apart (`byApplication`).
- A page layout is read by `extraction/layouts.ts` (decision record 0228), with the origin `parser:xml`. A layout shows
  the records of the object that its name gives before the first hyphen (`objectOfLayout`): a person account is an
  account, `CaseClose` and `CaseInteraction` a case, `UserAlt` a user, and `Global` shows no record. It `reads` each
  field it shows (`listed-field`): in a section, the related content, the mini view and the highlights of a console, a
  layout of several lines, and each column of a related list, whose field to sort by has the `via` `sort`. A related
  list of a lookup field, `Invoice_Line__c.Invoice__c`, refers to the field (`related-list`) and shows the child object.
  The layout refers to a lookup field whose record it shows something of (`related-record`): a related object of the
  mini view and the lookup of a component of a console, and, for a column with an object in front, `Crate__c.Colour__c`,
  the field of the child object that leads to that object, which the layout does not write and the files of the fields
  tell (`lookup-to` of `raw-references.ts`, `lookups` of the model): one master-detail field that leads there is
  `probable`, since Salesforce documents such a column for the two master-detail fields of an object, and a lookup
  field, each of several fields and any field where the files do not name every one, of a child object of Salesforce, of
  one whose field of the list has no file, as that of a package in a repository, or to a user, a group or a record type,
  is `possible`. Where the files name every field of a custom child object and no master-detail field leads there, a
  `PATH_NOT_FOLLOWED` names its other fields that lead to an object, with the child object in `details.object` and the
  other in `details.leadsTo`. Any other reference of a layout, but the one named next, is `confirmed`. A related list of Salesforce,
  `RelatedContactList`, has only a name that says which object it shows: a custom column of it is read on the object in
  that name, `probable`, where a file or a description defines the field there, and is `PATH_NOT_FOLLOWED` otherwise and
  for `RelatedCampaignList` (`OBJECT_IN_LIST`, decision record 0256), a custom button of it is `NAME_NOT_READ`, and a column that Salesforce names by a code in capitals,
  `NAME` or `OPPORTUNITY.AMOUNT`, gives nothing. The layout refers to the custom buttons and links of its object or of
  the child object of a list (`button`, a `WebLink`), to the quick actions of its two lists of actions (`action`), and
  to a Visualforce page, an s-control or a canvas app it holds in an item, beside its feed or in a console
  (`layout-item`). An action of the feed, `FeedItem.TextPost`, is a reference only where a file of the snapshot defines
  it, and a standard button, an action of Salesforce such as `EmailMessage._Reply` and the card and the panels of the
  social accounts give nothing. A Lightning component in an
  item, the chart of a report, an asset of Analytics, a filter of the feed and an action of a type not known are
  `NAME_NOT_READ`. `Layout` is in `analysis.types` and of the logic tier. A delete of a field that a layout shows, sorts
  a list by, makes a related list of or shows the record of is `reached`, and so is a change of type of a field it
  shows; no line covers anything else a layout names. The reader is held by the layout of the fixture project, by its
  own tests and, where the public codebases are downloaded, by a second opinion of each of their layouts, which gives
  each name with what it names (`namedBySecondOpinionOfALayout` and `LAYOUTS` of `extraction-corpora.test.ts`). The
  cross-check compares the rows of a layout, and counts a pair of a layout that no row reports with the reason
  `standard-field` or `other`, since the test org reported 93 of about 2,300 such pairs in run 82 of "Live org".
- A record type and a field set are read by `extraction/objects.ts`, and a record of a custom metadata type by
  `extraction/custom-metadata.ts` (decision record 0065). A record refers to its type, to each field it gives a
  value, and to what the value of a relationship names: an object, a field, whose object is the value of the field
  that controls the relationship, or a record of another type. A text is a field only where it is exactly
  `Object.Field`, or the name of a field of an object the same record names in a relationship, or alone as `Name__pc`,
  which names the field `Name__c` of the contact (decision record 0216), and a file defines that field: then it is
  `probable`. A field without a value gives nothing, though Salesforce writes one for every
  field a record leaves out. A value of a field that no file the snapshot read defines is read as a text where
  the file of the record gives it the type `xsd:string` (decision record 0224). One name of such a field, which a
  relationship can hold, is the warning `NAME_NOT_READ` all the same, unless it is a field as an account shows it
  that the snapshot holds, a value of no type that can be a name is the warning and is not read, and a value the
  file gives a type that is no text, such as `xsd:boolean`, names nothing (decision record 0158). Of these,
  the Dependency API reports the type of a record and the custom fields of a field set.
- An email template, a report type and a quick action are read by `extraction/email-templates.ts`,
  `extraction/report-types.ts` and `extraction/quick-actions.ts` (decision record 0077). The body of a template is
  a file of its own and no XML, and is read as text (`readText`). Its merge fields are written in the form of its
  kind, classic `{!Object.Field}`, Lightning `{{{Name.Field}}}` (and `{{Name.Field}}` and `{!Name.Field}`) or
  Visualforce `{!relatedTo.Field}`, and the kind says what their first name is. In a Lightning template a first name
  that is none of `Recipient`, `Sender` and `Organization` and starts with no `$` is an object, whatever the related
  record is of, where it is the object of the related record or the model knows an object of that name (`ifObject`,
  which `resolveReferences` answers with `isObject`), and a path from any other is the warning `NAME_NOT_READ`. A merge
  field of one name and the link to a record (`Name.Link`) name no field and give nothing. No other form of a classic
  template is taken over there. The body of a template of any kind refers to the asset file (`ContentAsset`) it names by
  `/file-asset/Name` or `/file-asset-public/Name`, where the name ends with the address, or by `{[devName:Name]}`,
  `probable`, with the `via` `address`, an address or such a name in a form that is not known is the warning
  `NAME_NOT_READ`, and the table of `engines/can-name.ts` lets an asset file name an email
  template (decision record 0229). A field alone after the recipient of a Lightning
  template is read on each of a contact, a lead and a user that a file or a description defines it on, `possible`,
  and stays `PATH_NOT_FOLLOWED` where none does or one may have it unseen (`fieldOn` of the model, decision record
  0167). A merge field `{!...}` that holds more than a name is read as a formula. A report type refers to its object, to the lookup field behind each child relationship
  it joins (`childRelationship` of the model) and to each field it lists. Where a join leads is said in
  `extraction/report-joins.ts` (decision record 0252): `Case$OwnerId` is the cases by that lookup field, `Activities` the
  object `Activity`, and the name of an object that is no relationship is that object, `probable`. A column behind
  `CampaignMembers` of a contact, a lead or an account is a field of the campaign member or of the campaign, whichever has it, and
  `possible` on both where both have it. In a column, `WorkItem-Case` is the lookup field `WorkItemId` taken as a case. A quick action refers to the object and
  the record type it creates records of, writes the fields it sets and those its layout lets the user type in,
  reads the names in the formula of a value, which start with the object the action runs on, and the fields its
  layout shows, and names the template it starts with, what it opens and the static resource of its icon (`icon`,
  decision record 0166). The Dependency API of the test org reports
  the custom fields of a template and the object they are of, of a quick action the object it creates records of
  and the field `targetParentField`, and of a report type nothing: a pair of a report type or a quick action that no
  row reports is counted with a reason, and not listed. `EmailFolder` is outside the logic tier. The body of a
  Visualforce template is read as markup too: a tag `<c:Name>` refers to the Visualforce component `Name`
  (`ApexComponent`, `tag`), a tag of a namespace of Salesforce gives nothing, and one of another namespace is
  `NAME_NOT_READ` (decision record 0163). A Visualforce component is read as a page (decision record 0198).
- A name alone that fits an object and more, such as `Invoice__c`, which the file of its workflow rules has too,
  means the object in an impact question, and the answer names the others (`sameName`, decision record 0064). A
  name that fits a flow and the definition an org lists under its name, and nothing else, means the flow (decision
  record 0082). Any other name that fits several components and no object is the error `COMPONENT_AMBIGUOUS`.
  `Account.Level__pc`, also of a person or a business account, finds the field `Level__c` of the contact where the
  snapshot knows no component of that name, and the text says so (`contactFieldOf`, decision record 0218).
- A snapshot is analysed from the files it holds (`api/analysis.ts`, decision record 0043): `snapshot` stores
  first and analyses what it stored, and `analyse` does the same for a snapshot that is already there. Whether
  a snapshot is `complete` or `partial` says what was read. Whether its analysis is complete is said by the
  analysis: an issue of the stage `analysis` with the severity `error` makes it incomplete, a warning does not.
  A Git source is read, and its snapshot analysed, with the layout of files its own project file asks for, which
  the snapshot keeps. The project of the folder a command runs in plays no part. A Git source is read at another
  commit with `orglens snapshot <source> --ref <commit>`, as a snapshot like any other (decision record 0118), and a
  test holds each commit of `fixtures/history` against `changes` of key v5 (`compare-history.test.ts`).
  A component without parts that two folders of a source define is read from the definition whose path sorts first,
  the files of the others stay in the snapshot unread, and the warning `COMPONENT_DEFINED_TWICE` lists each with every
  path and the one that is read, as the text does (`notRead` of `sources/resolve.ts`, decision record 0214).
  A Git source that holds what its latest snapshot holds, read by the same version with the same layout, commit,
  files, issues of the reading and counts of components, takes no new snapshot: that one is analysed again and is the
  report, with `unchanged: true`, and `--full` takes one all the same (`sameAsLatest` of `api/snapshot.ts`, decision
  record 0215). An analysis that fails as a whole never loses the snapshot.
- A Git source with `org_definitions = true` beside `tracks` looks up what no file of the repository defines in the latest
  snapshot of the org it tracks that ended (`api/org-definitions.ts`, decision record 0254): the files of its objects and
  fields (`extraction/org-definitions.ts`), its descriptions and its list of objects, and nothing else of it. The files
  of the repository come first, the org never denies a name, and what refers to a definition of the org is `external`,
  with `byOrg` on the target inside the extraction, so `isDefined` and not `resolution` says whether a file defines a
  name. The analysis keeps what it used (`snapshot_analysis.definitions_from`), and each report and answer names it as
  `definitionsFrom`. A child relationship of the org is left out where the repository defines the lookup field behind the
  same name on that object. Both commits of `impact --base --head` use one snapshot of the org, `definitionsNotFound`
  says where there was none, and `compare` holds only the
  files of two snapshots of one repository against each other where their analyses used different ones
  (`otherOrgDefinitions`). Where the org has no snapshot, the note `ORG_DEFINITIONS_NOT_FOUND` says so.
- An impact question is answered by `engines/impact.ts` through the interface `SnapshotGraph` of the store
  (`api/impact.ts`, decision record 0044). The walk goes level by level, with one question to the store per
  level. A component is found once, on a shortest chain, and holds the one reference it is found by. Which chain
  is kept depends on confidence, keys and places only, never on a number of the database. Every answer says
  what it does not cover (`notCovered`). For what refers to a component, a type that is not analysed is left out
  of it where its components can name no type of the answer, as the table of `engines/can-name.ts` says (decision
  record 0073). Each line of the table is held against the types of the Metadata API that `@jsforce/jsforce-node`
  declares, and a type without a line stays. `complete` is false while anything is known that the answer could
  miss: a type that is not analysed, a warning of the analysis that can bear on it, and for `--outgoing` a
  component the snapshot does not hold. A warning bears where the walk went from its component for `--outgoing`,
  and for what refers to a component where its component is not of the start and, for a path that was not
  followed, where its names can be in the answer (`engines/warnings.ts`, decision record 0074). A component whose code
  Salesforce hides (`hidesCode` of `store/snapshots.ts`: `CODE_HIDDEN`, `FLOW_NO_CONTENT`, and `APEX_NO_CODE` about a
  file of code) counts by the same rule and apart from the warnings, per type (`notCovered.hiddenCode`, decision record
  0253): `complete` is false for it, since nobody knows what such code refers to. The store keeps the severity
  `warning` for these, and for the files of a type outside the logic tier that the org describes and the Salesforce
  library does not know. The report of a snapshot (`api/out-of-reach.ts`) shows both with the severity `info` and counts
  them in `outOfReach`, as nobody can change them, and shows the `NOT_RETRIEVED` of such a type so where a file of each
  component it counts came back. `mayMiss`, which
  the exit code `5` follows, is true only when something of an analysed type, or of a type read in part, was not read
  or the analysis had an error. Which types an analysis read is kept with the analysis (`snapshot_analysis.types`),
  not derived from the version that answers. A statement of the graph that takes many ids starts from that list and
  walks no table: a test reads every query plan. `--limit` keeps the first results by depth and then by key after the
  walk, which goes to its end, and the member, element or initialiser whose reference a class, a flow or a constructor
  among them holds, also beyond the limit, counts the others (`beyondLimit`), and an answer that leaves one out is not
  complete. A result whose chain holds a `calls` that does not end at the start is marked `viaCalls`, for `--outgoing`
  one before the reference it is found by, and `--no-calls` leaves it out of the text only (decision record 0111).
- `orglens impact <component> --change delete` or `--change type:<type>` gives each result a verdict, `refused`,
  `breaks`, `unknown` or `reached` (`engines/rules.ts`, decision records 0107 and 0122). A result that refers to the
  component gets the strongest verdict of its references, each by the line of `RULES` for the change, its type (`Apex`
  for a class, a trigger and their members), `attrs.via` and the type of the target, the most specific line first, and a
  reference no line covers is `unknown`, never `reached`. A result found through another takes its verdict from it
  (`judgeChain`; behind one that breaks, it breaks where it runs it or its markup holds it, decision record 0236), the
  strongest of every way its level found it by (`ways` of the walk), and a class, a flow or a constructor also the
  strongest of the part it is listed with and of what it holds of its depth or nearer. What the start holds besides the
  component, the flow of an element or the constructors of an initialiser, still works. Each line has a test, and a test
  holds every verdict of key v5, or its `alone`, against the references of the key. A change of type is of a field, to a
  type of `FIELD_TYPES` it does not have, or the error is `CHANGE_INVALID`. Between two commits, a removed component is
  judged on its delete, and a field whose type changed on that change, with the type of the first commit
  (`api/changes.ts`, decision record 0123), and `counts.verdicts` adds up the verdicts of the answers. A result that the
  second commit removes as well is `reached`, and so is one it changes so that nothing of it names a removed field or
  object any more (`SecondCommit` of `engines/rules.ts`). Of a method, a constructor, a variable or a property that the
  second commit takes away from a class it keeps, a result is judged by the rules where the second commit still calls it
  by the class or as a call the class does not declare (decision records 0143 and 0152), `reached` where it names a
  member of the class of the same kind and name in its place, or is of Apex and changes so that no reference shows a
  call of the method, and `unknown` where the class can have the method from what the snapshot does
  not hold (`attrs.outside` of the call). A changed result of Apex of a removed variable or property is `reached` where
  no file of it in the second snapshot holds the name as a word, and `unknown` where one does (`memberNaming` of
  `api/changes.ts`, decision record 0153). Any other is judged as the rules say. `--fail-on refused|breaks|unknown` ends
  the command with `3` where a result has that verdict or a stronger one, before any `5`, and the JSON stays as it is. A
  test holds the rules against what the test org said of the validations of the history in runs 39, 51, 55 and 83 of
  "Live org" (`rules-validations.test.ts`, decision records 0124, 0162 to 0164 and 0228): no line contradicts it.
  Salesforce refuses the delete of a record type through the Metadata API and of the only page layout of an object,
  whatever refers to it, which no answer says. An application refuses the delete of the Lightning page it assigns, and
  lets a tab it shows go. A Visualforce email template refuses the delete of the component it holds, and a flow that
  sends an outbound message breaks when the message is deleted.
- A flow runs its elements, so an impact answer takes the two together (decision record 0066). An element that is
  found brings its flow, a result of the same depth with the reference of that element, unless the flow was found
  nearer, and the walk goes on from the flow. An element that is asked about brings its flow into the start of what
  refers to it. For `--outgoing`, a flow that is found is walked from its elements, which are no results. A name
  such as `Invoice_After_Save.Update_Account` finds an element. An answer names the flows in it whose active
  version has a newer one beside it (`newerVersions`), and that is no gap.
- A member of a class runs alone (decision record 0098). A member that is found brings every class around it, results
  of the same depth with the reference of that member, unless a class was found nearer or by its own reference at the
  same level, and the walk goes on from the member only. A class found that way that a reference of its own reaches
  later takes that way and that depth, and is walked from. An initialiser brings the constructors of its class, which
  are walked from, or the class where it declares none, and an initialiser that is asked about brings them into the
  start. For `--outgoing`, a class that is found is walked from all its members, which are no results.
  `InvoicePricing.round` finds every method of that name, and the answer starts from all of them (`overloads`). A name
  that fits several components and no object is `COMPONENT_AMBIGUOUS`, and the hint names each by its type and name
  where that names it alone, else by its key. Test code stays in an answer: each component says whether it is a test
  (`test`), and the answer counts the test classes it holds, each once (`testClasses`, decision records 0081 and
  0099).
- A component of a snapshot of an org is of a managed package where the org lists it with the prefix of the
  package and a state of an installed one, under the listed name or the name it came back with
  (`store/packages.ts`, decision record 0076). A part the analysis makes of it, such as an element of a flow, is of
  its package. The prefix in a name plays no part, and nothing of a snapshot of a repository is of a package. An
  answer about what refers to a component leaves a component of a package out, counts it (`packagesLeftOut`) and
  walks on through it. `--packages` keeps it. An answer about what a component refers to leaves nothing out. A
  component of a package that the org listed and that is not in the snapshot makes its type partial for an answer
  only where a reference of the snapshot names it (a chain can go through it), or for what refers to a component
  with `--packages`.
- Two snapshots are compared by what their files mean (`engines/meaning.ts`, decision records 0103 and 0113). A file
  of Apex, JavaScript, markup or a style is text without its line ends at the end, a file of metadata is XML whose
  entities, comments, namespaces, white space around texts and order of elements of different names mean nothing, and
  any other file is its bytes. An element that holds what Salesforce writes where a file gives nothing, by the table
  of `engines/defaults.ts`, means the same as none, and each line of the table names the note of the test org that
  shows the element. A line can also explain any text where the component is so, such as the places of a flow laid
  out automatically, and an entry of permissions that gives nothing means the same as none. A list is in order unless
  the table makes it a set, and its entries are matched by their names. A formula is compared by its tokens, and an entry of permissions
  that only a snapshot of an org holds for a component that a repository on the other side does not define is explained
  (decision records 0117 and 0132). The JSON says which kind of line explained a difference.
  `engines/compare.ts` joins the components of two snapshots by key (decision record 0114): a component is what the
  source resolves its files into, with what the analysis holds below it, and one that a side defines and the other
  holds only through its parts, or not at all, is `added` or `removed`. One that only one side holds, through its parts,
  is no component of the comparison. Its files are paired by their names below the folder of their `-meta.xml` file and
  read only where their blobs differ. A part inside the file of another is compared by its own entry on each side, and
  that file without the entries of parts, and the component of that file is changed with each part inside it that is
  added, removed or changed, which it lists (`parts`, decision record 0118). It lists a member of a class or a trigger
  too where the lines it holds of its own differ, which the store keeps a hash of (`component_version.content_hash`),
  and an element of a flow where a difference the table does not explain is in its entry, and says whether it differs
  outside its parts (`itself`, decision record 0119). The references are held by their two
  ends, their kind and `op`, read only for versions that differ, and compared only where both sides were analysed by
  one version of the engine. A reference on one side only is listed, and does not make a component changed.
  `orglens compare <first> [second]` (`api/compare.ts`, decision record 0115) holds the second snapshot against the
  first. The components of a side are those its analysis resolved its files into, which the analysis keeps
  (`store/resolution.ts`, decision record 0151), where this version of OrgLens made it, and its files are resolved
  again otherwise. A side named alone is held against the source it `tracks` or is a sandbox of, which the command
  line finds. A component that one side defines and the other may lack only because it did not read it (listed and
  not handed out, under the listed name or a name it comes back with, of a type not listed or read, of a type errors
  of that side's reading name, or anything where that side has errors of its reading that name no type) is `notRead`,
  not `added` or `removed`. It ends with `5` where a snapshot is partial, files or components of it cannot be placed,
  or a compared analysis had errors other than `REFERENCE_MISSED`, and with `0` otherwise, whether or not the two
  differ. Where a side is a snapshot of an org, `retrieveDependent` counts the components of each type of
  `RETRIEVE_DEPENDENT_TYPES` (`sources/chunks.ts`), the translations, that are changed, and of
  `RETRIEVE_DEPENDENT_PARTS`, the translation of a field, also added or removed: as far as is known, an org hands out a
  translation with only the entries of what else its retrieve asks for, so such a difference may come from the chunks
  alone, and the text says so (decision record 0154). It counts only the types of which a side may hold a translation
  as its chunk gave it: every type for a snapshot of an org that holds a translation and whose note `ACCESS_RETRIEVED`
  does not count the translations, as an earlier version wrote it, or that has no such note, and the types
  `TRANSLATIONS_INCOMPLETE` names, with the translation of a field where it names that of an object (decision record
  0161).
  `orglens impact --base <commit> --head <commit>` (`api/changes.ts`, decision record 0120) takes a snapshot of a Git
  source at each commit, the base commit first, compares them, and asks what refers to each change as `impact` asks it
  for one component: each component added, removed or changed that differs itself, whole, and each member or element
  in its `parts`, but not a component that differs only through its parts. A removed one is asked in the first
  snapshot, any other in the second, or with `--in` in the latest snapshot of another source where that holds it. The
  test of the history holds the changes of each commit against `changes` of key v5. `--markdown` writes the answer
  also into a file, as a comment for a pull request of at most 60,000 characters (decision record 0121), and
  `docs/ci.md` has a workflow of GitHub Actions that posts it. It is not a workflow of this repository:
  `ci-workflow.test.ts` reads its block, and the package smoke test runs its steps with the packed build.
  The step "read" of "Live org" compares the files of the fixture project that the org hands back by what they mean,
  and holds the org against a snapshot of the project with the comparison of `orglens compare`. It names elements and
  components of the project, never values, and counts per type what only the org holds.
- A snapshot of an org is cross-checked (decision records 0034 and 0045). `snapshot` asks the Dependency API of
  Salesforce after the last chunk and stores its rows beside the snapshot, as Salesforce wrote them
  (`store/dependencies.ts`). They are no references: the graph never reads them, and no result of `impact` is found by
  one. A component that a row is from and that the org did not list, of a type whose rows are compared, is told apart
  (`notListed` and `fromNotListed` of the comparison, decision record 0226), but a flow, whose rows carry the id of a
  version, a row without an id, and a row whose name can be that of a component the snapshot holds (`heldByName`: the
  whole name of a component of its type, also without the ending of a custom name where it has one part, or the last
  part of the name of one the snapshot holds without an id): each component that Salesforce reports it to refer to is a
  warning `NOT_LISTED` of no component, and an answer of what refers to a component that holds that target names it
  apart from its results (`notCovered.notListed`) and says that it may miss something. With `--depth`, one that refers
  only to results of the last depth is not named, and the answer says that references lead further (`beyondDepth`).
  Where the reading does not show that every row of such components of a type was read, by its scope, or by its state
  where an earlier version kept no scope (`readingWhole`), one more `NOT_LISTED` names the type, and every answer of
  what refers to a component names it in `notCovered.notListedCutOff`, which makes the answer not complete and leaves
  `mayMiss` as it is. Every
  analysis holds them against what it found (`engines/cross-check.ts`) and keeps the comparison
  (`snapshot_analysis.cross_check`), so `analyse` compares again without the org. An end of a row is matched by the id
  the org listed the component with. A row from a flow carries the id of a version of it, and the org lists a flow with
  the id of its latest version: so the snapshot asks the org for the ids of the active and the latest version of each
  flow, and of every other version, and keeps them with the rows (decision records 0067 and 0078). A name is taken only
  where there is no id: for a standard object, and for a component the org listed without one. A pair Salesforce reports
  and the analysis lacks is the error `REFERENCE_MISSED` of the analysis. A pair only the analysis has is no error.
  The types whose rows are compared are those of `analysis.types` and `analysis.readInPart`, classes, triggers,
  Lightning web components, Aura components, pages and Visualforce components at the level of the class or the
  component, since a row never names a member (decision records 0100 and 0101). A pair missed from a type that is not
  in `analysis.types` is a warning, which bears on an answer that holds its target, or for `--outgoing` its component
  (`missedTo`, `engines/warnings.ts`). A pair from a page or a Visualforce component to a field or an object, or from an
  Aura component to a field, that the analysis lacks is what an expression names, which is not read: it is counted in
  `notRead` and is no issue. A pair from an email template, a page or a Visualforce component that holds a Visualforce
  component of the snapshot as a tag or includes a page of the snapshot (`apex:include`, `apex:composition`), to what
  such a component or page, also further on, or a class it names refers to, is counted in `throughComponent`, and one
  from a template to another field or object whose name no file of the template holds as a word in `notRead`, and
  neither is an issue: Salesforce reports for a template what its components name, and as far as is known for a page or
  a Visualforce component what the components it holds and the pages it includes name (decision records 0198 and 0208).
  A pair from an Aura component to an Aura component or a Lightning web component that the analysis reaches from it
  through references between such components, in two steps or more, is counted in `throughBundle` and is no issue: as
  far as is known, Salesforce reports for an Aura component what the components it holds, extends or names refer to, and
  an answer about the target holds the component behind them (decision record 0199). A pair to the object
  `AggregateResult`, the type of the rows of a query with an aggregate function, or to the object `Name`, of the record
  that a relationship of several objects such as `Owner` leads to, which hold no metadata, is counted in `noMetadata`
  and is no issue either (decision records 0110 and 0166). A pair from a flow to an object that the analysis lacks,
  where the flow refers to a lookup or master-detail field whose file says that it leads to the object, is counted in
  `throughLookup` and is no issue: an answer about the object holds the flow behind the field (decision record 0159). A
  pair from an object to a page or a component that the analysis lacks, where an application of the snapshot refers to
  both in its overrides of actions, is counted in `byApplication` and is no issue: an answer about the page holds the
  application (decision record 0160). A pair from a class or a trigger to a field of an object that the analysis lacks,
  where one query in brackets of it that gives rows of `AggregateResult` reads the object, a lookup field of it that
  leads to another object and a field of the same name of that other object, which each reference of the query says by
  the place of its object (`attrs.aggregate`), is counted in `ofAggregate` and is no issue: Salesforce reports such a
  field of the object of a query with an aggregate function that reads a field of that name through the lookup, as run
  58 showed (decision records 0172 and 0201). A pair from a flow to an object that the analysis lacks, where the flow
  refers to a lookup field that the description of the org gives more than one object, the object among them, and no
  file of the flow holds the name of the object as a word outside a list of the objects that Process Builder writes for
  a field a process sets (decision record 0206), is counted in `polymorphic` and is no issue: Salesforce reports one of
  the objects such a field, as `WhatId` of `Task`, can lead to, as the org of work package 5 showed, and an answer about
  the object does not hold the flow. A pair from a knowledge article type (`__kav`) to a Lightning page whose file says
  that it is its record page is counted in `recordPage` and is no issue: no file of the snapshot assigns the page
  (`several`, `names` and `recordPageOf` of the input, decision record 0193). A pair from a class or a trigger to an
  object that the analysis lacks, where the analysis of it left a `PATH_NOT_FOLLOWED` that names a relationship and not
  a text, is counted in `notFollowed` and is a warning `REFERENCE_MISSED`, not an error: the object can be the one at
  the end of the relationship, as run 69 showed (`relationshipsNotFollowed`, decision record 0183). A pair from an
  application to a tab has the reason `application-tab`, as the test org reported none in run 48. A pair the API does
  not report, as the test org showed, gets a reason and is not listed (`notReported`). An answer that Salesforce cut off
  can hold fewer rows than the limit, so the query for every row never stands for the org: the rows are always asked for
  per type, then whatever is of another type, and each type that shows there by name. An answer that holds half the
  limit or more is asked for in parts, and so is a query for a type that fails, also per group of the components the org
  listed where no pair of types splits it (decision record 0192). A group whose query the org refuses is asked for in
  halves, down to one component, since one component can make the org fail every query that names it (decision record
  0203). An answer of fewer rows, of which every page came, is held against every row the reading holds in the end: a
  row of its query that another query gave and it lacks shows that it was cut off (decision record 0069). A type near
  the limit is asked for per pair of types only with the types of target that rows of that type showed (issue 79). The
  reading is `whole` only where no answer shows that a row is missing, and it keeps which of its types it read to the
  end and which components and types an answer put in doubt (`scope`, `snapshot_dependency_reading.scope`), and each
  query it counts as cut off, failed or not proven, with why, what its condition names and the numbers of its answer,
  and no id (`cuts`, `snapshot_dependency_reading.cuts`, decision record 0184). A row that the org gave to a query whose
  condition on the type of the target leaves it out is filtered by another type than it writes, as rows from classes to
  `User` and other objects of the setup appear to be: the query that names the type the row writes is not held against
  it, every other query is, and the reading counts such rows per type (`notAsWritten`,
  `snapshot_dependency_reading.not_as_written`, decision record 0185). A refresh keeps the rows of each component it
  took over whose type and itself the reading of the snapshot before read whole, where every row of that type there is
  from a component the org listed with it and every row of the component is to a standard object or to an id the org
  lists now as then (`keptDependencies` of `api/refresh.ts`), asks for every type as a whole snapshot does, and where
  the rows of such a type are near the limit, per group of the components it does not keep and the first one it keeps
  that has rows, whose rows have to come again, and then for the components the org does not list. It holds the rows it
  keeps against the answers as one more answer, and keeps nothing where the org answers no query, with an empty scope.
  The note `CROSS_CHECK_KEPT` says what it kept, or why nothing (decision record 0179). The reading never fails a
  snapshot and never makes it partial: an org that does not answer leaves a warning. A reading that stops because the
  org could not be reached, also for a status 420, 429 or 5xx, or did not answer in time, is read once more after the
  descriptions with the requests the first left, and the snapshot keeps the second unless it stopped as well and holds
  fewer rows. `CROSS_CHECK_PARTIAL` of a reading that stopped says why,
  at which query, and the types it did not ask for to the end, and the note `CROSS_CHECK_READ_AGAIN` says which reading
  the snapshot holds (`stopped` of the reading, decision record 0212).
- A snapshot of an org asks the org to describe each object it holds a file of, after the cross-check and also without
  it (decision records 0080, 0085 and 0086). The objects are the components of the type `CustomObject` that came back,
  by the name the org listed them with, or the one they came back with where the org did not list them, and each object
  that a file of a flow names in an element `object` or `objectType`, that the list of the objects of the org names and
  that the snapshot holds no file of, such as `ProcessInstance`, by the name the list gives it, and none of them where
  the org gave no list before or after the descriptions (`objectsFlowsRead` of `api/flow-objects.ts`, decision
  records 0207 and 0211). A refusal that
  holds for every request, such as a used-up limit of requests, stops the reading. Of each description only the fields,
  their types, the objects a lookup points at and the child relationships are kept, as one JSON object beside the
  snapshot (`store/descriptions.ts`), so that an analysis can check a name against the org without the org. An object
  the org does not know, or does not describe, leaves the warning `DESCRIPTIONS_PARTIAL`, and never fails the snapshot
  or makes it partial. The resolver of Apex reads the descriptions (decision record 0087). An object the org did not
  describe is checked as in a repository. The other readers walk a relationship that the description of its object
  names with one object to that object, where no file says where it leads, and by the files and the short lists
  otherwise (`describedModel`, decision record 0141), and a relationship the model of the standard objects holds with
  one object likewise, and follow the child relationships a description or the model names (decision record 0187).
  Before the descriptions the snapshot asks the org once for the list of its objects and keeps their names
  (`listObjects`, `snapshot_object_list`, decision records 0168 and 0169): every reader takes a name on it for an object
  the org has, also where the snapshot holds no file of it (`ModelInput.listed`), but `AggregateResult` and `Name`,
  which hold no metadata (`NO_METADATA_OBJECTS`, decision record 0172). Salesforce has classes of some names an org
  lists, such as `Site`, so in Apex a name without a suffix that only the list knows is `probable`, and a call of a
  method on it gives nothing (`listedOnly`), also where the org described it (decision record 0207). A name the list
  lacks is as it was, and the list names no relationship. Where the org gives no list, it is asked once more after the
  descriptions, and the objects the flows read are described then (decision record 0211). An org that gives no list
  leaves the warning `OBJECT_LIST_NOT_READ`.
- A snapshot of an org reads every type and is judged over the logic tier (decision records 0038, 0046 and 0068).
  The tier is a list of names of the Metadata API in `core/tiers.ts`, and a type is of it by its own name. Every
  type an analyser reads is on it: a type joins in the pull request that analyses it, and a test fails until it
  does. What the org listed and did not hand out, a listing it refused, a retrieve that failed and a file that
  cannot be read as metadata are an `error` in the tier, which makes the snapshot `partial`, and a `warning`
  outside it, which does not. Each such issue says which in `details.tier`. What nothing tells the type of counts
  against the tier. A component of a managed package that the org lists and does not hand out is a warning in any
  tier (`details.ofPackages`, decision record 0076).
  Where the Salesforce library falls short, the word of the org is taken (decision record 0047): a file in a
  folder the library knows no type for is counted by the type the org describes with that folder, and a
  component of a package that comes back without the prefix of the package is the one the org listed, when the
  retrieve asked for the listed name and not for the short one. The same is done for a document, which the org
  lists with the ending of its file and the library names without it, and for what belongs to person accounts,
  which the org lists under the object `Account` and hands out under `PersonAccount` (decision record 0071), and
  for a report, a dashboard and their folders in a folder that lies in a folder, which the org lists without the
  outer folders and hands out under the whole path (decision record 0072), and for an email template and its folder,
  of which that is not measured (decision record 0227). The folders of email templates are asked for
  under two names, `EmailFolder` and `EmailTemplateFolder`, since an org lists those of Lightning email templates only
  under the second: a folder of either is an `EmailFolder`, as the library takes it, the folder of what is in none is
  left out of the second listing and stays what it was where the first names it, an org that says `INVALID_TYPE` of the
  second name has no such folder, and any other refusal of it is a listing of `EmailFolder` that failed
  (`ALSO_LISTED_AS` of `sources/inventory.ts`, decision record 0227). The keys and the files keep the name
  that came back, and the row of the listed name keeps it too (`inventory_item.came_back_as`, decision record
  0076), so that the cross-check matches a row by the id the org listed to the component the snapshot holds. Two
  components the org lists that come back under one name, of two packages or of a package and the org's own, are
  never in one chunk (`planChunks`, the org's own one last), and one of a package that comes back so is held under its
  listed name, with its files, where it came back without parts and is no flow and its name holds no dot or slash
  (`heldUnderListedName`, decision record 0138). Where it can be held so, names are compared without case, as
  Salesforce compares them (decision record 0142), but two of the org's own whose names differ only in case are in one
  chunk, and in one half of a chunk that is split, as their keys are one (`groupOf`, decision record 0145). A member of
  a chunk weighs the files it and its parts came back with in their chunk of the latest snapshot of the source, where
  that was read from the same org (`inventory_item.files` and `bytes`), or what its type is estimated at, a static
  resource no more than that, and a chunk holds at most about 200 MB of measured files (`membersOf`, decision record
  0165). A part comes with its parent and is not named in a retrieve, with one exception (decision record 0049): when
  Salesforce cannot find a parent the org does not list, its listed parts are asked for by their own names in one more
  retrieve. That is done only for a parent the Salesforce library keeps with a file for every part, such as an object.
  An answer of the org is read only up to the most characters a text of Node.js can hold, counted after it is unpacked,
  and one that is longer is the refusal `ANSWER_TOO_LARGE` (`sources/org-http.ts`).
  A retrieve whose zip file it is, is tried in two halves as one that Salesforce fails: a chunk, the retrieve of the
  active versions of flows, and that of the four types that give access, which is given up after three such zip files
  in a row (decision record 0137). So is one whose zip file did not arrive, in time or at all: Salesforce hands a zip
  file out once, so the request that is made again is refused, and that is the refusal `ZIP_NOT_RECEIVED`
  (`sources/metadata-api.ts`, decision record 0221). Such a retrieve that has no halves, of one component, one flow or
  one of the four types, is started again as often as a retrieve is and then counts as one that failed, and a chunk
  whose job a run before started is started once more before its halves are tried.
  The file of custom labels is not missing when the org lists no label. Where the org hands out a version of a flow
  that is not active, the snapshot asks for the active version by the number its definition names, and keeps it
  under the path of the flow, with the note `FLOW_NEWER_VERSION` (`api/flow-versions.ts`, decision records 0060 and
  0062). A snapshot of a Git source is not judged by tier. An impact answer counts such a warning when it can be
  about a type it covers (decision record 0046), which no snapshot is known to hold, since every analysed type is
  of the tier. `exclude_types` of an org source in `orglens.toml` leaves types outside the tier out of its
  snapshots (decision record 0048): the org is not asked for them, and the coverage keeps each with the listing
  `excluded`, so that a report and an answer can say that it was not read.
- A snapshot of an org refreshes the latest snapshot of its source that ended, complete or partial, where both were
  read from the same org, by the same version of OrgLens and with the same version of the Metadata API
  (`api/refresh.ts`, decision records 0106 and 0133); otherwise the note `SNAPSHOT_NOT_REFRESHED` says why. A
  component of one of the 15 types of `DATED_TYPES` (classes, triggers, Visualforce pages and components, Aura and
  Lightning web components, applications, custom permissions, email templates and their folders, external and named
  credentials, Lightning pages, quick actions and report types: the types whose date of change runs 39 and 60 of "Live
  org" showed to move, and that a retrieve asks for on their own, not as a part of the file of another component, but
  the profile, decision record 0175) that the org lists with the id and the date it listed it with then, a date that
  is one, that the snapshot before retrieved under that name and that is of no installed package, is taken over with
  the files the snapshot before holds of it and not retrieved (`inventory_item.taken_over`,
  `snapshot.refreshed_from`). The profiles, permission sets, their groups and the muting permission sets are taken
  over all together and not retrieved again, where the snapshot before holds `ACCESS_RETRIEVED` and no
  `ACCESS_INCOMPLETE`, the org lists each of them with the id and the date it listed it with then, and lists what they
  can give access to, the fields, the definitions of flows and the installed packages as it did then, by name and id,
  and a package also by its date (`takenOverSince`, decision record 0177). A refresh whose chunks then retrieved other
  components they can give access to than the snapshot before retrieves them after all (`retrievedApart`). Otherwise
  all are retrieved again, and `SNAPSHOT_REFRESHED` says why (`details.access`). The translations and the settings of
  the profiles are retrieved every time, and the cross-check keeps the rows of the Dependency API of what was taken over
  where the snapshot before read them whole (decision record 0179). Every other component is retrieved, the objects
  with their parts, the labels and the workflow rules too, and the analysis runs over the whole snapshot. The chunks are planned of what is not taken over (decision record 0165).
  The take-over is written with the plan of the chunks, with the note `SNAPSHOT_REFRESHED`, so a snapshot that is
  continued keeps it. `--full` takes a whole snapshot, and gives up a refresh that was interrupted.
- `orglens snapshots delete` deletes snapshots, by their numbers or with `--keep <number>` all but the last ones of each
  source that ended, and nothing without `--yes` (`api/removal.ts`, `store/removal.ts`, decision record 0250). What
  names a snapshot goes with its row: a new table of a snapshot is declared `ON DELETE CASCADE`, and one that shares rows
  between snapshots needs a line in `removeUnused`. The versions of components and the contents that no snapshot uses go in the
  same transaction, a source with its last snapshot, and keys and paths stay. A snapshot that one which has not ended
  refreshes is `SNAPSHOT_IN_USE`. Afterwards the file is built anew (`Store.compact`), which needs free space for two
  copies of what is left. Where that fails, the delete stays, and the command ends with `5`. `orglens snapshots compact`
  does that step alone. Both hold the lock of every org and sandbox. A store opened to read is in one read transaction
  until it is closed, so that an answer is of one state of the database. Nothing is deleted by itself.
- Every command that opens the database of an older version of OrgLens brings it up to date first, also one that only
  reads (`openDatabase` of `api/workspace.ts`, `openStore` with `readOnly`, decision record 0262), and the command line
  says so in one line on the standard error stream, not with `--json`. It is refused where the file cannot be
  written (`STORE_OUTDATED`), and while another live process holds the lock of a snapshot of an org
  (`SNAPSHOT_RUNNING`). `doctor` opens it with `asItIs` and changes nothing. Nothing but a migration writes the schema
  version. Where `status` could not read the
  database, the snapshots of a source are `null`, never `0`.
- Component keys never contain the org, the source or the snapshot.
- Every reference carries its origin, a confidence tier (`confirmed`, `probable`, `possible`) and a source location.

## Commands

Node.js 24.15 or newer and pnpm 12 are required.

```sh
pnpm install
pnpm run build              # tsc -b
pnpm run typecheck:tests    # tsc on the test projects
pnpm run check              # everything CI runs except the package smoke test and the start-up check
pnpm run test               # vitest, from source, no build needed
pnpm run lint
pnpm run format:write
pnpm run depcruise
pnpm run knip
pnpm run check:adr          # format and coverage of docs/adr
pnpm run check:boundaries   # needs a build first
pnpm run publint && pnpm run smoke:pack   # need a build first
pnpm run check:startup      # start-up time of the built binary, needs a build first, not part of check
pnpm run bench              # storage benchmark on a synthetic org, not part of check
pnpm run bench:store        # the same org written and read through the store of the engine, not part of check
pnpm run bench:corpora      # the time and memory of the built commands on the public codebases, needs a build and the codebases
pnpm run bench:compare      # the time and memory of `orglens compare` on two synthetic orgs, needs a build
pnpm run corpora:fetch      # downloads the public test codebases of fixtures/corpora.toml into .corpora
pnpm run corpora:listing    # their formulas, rules, flows and configuration, with what the analysis reports
pnpm run corpora:proof      # the proof of Phase 3 on them: counts, the sample, missed names, calls against apex-ls
pnpm run corpora:gate       # the sample of the correctness gate on them: counts, the draw, show, the second reader
pnpm run corpora:model      # what the model of the standard objects moves in them and in the fixture project, the draw of 50
pnpm run corpora:history    # the change sets of their last commits against the files Git names
```

Run `pnpm run check` before every push.

## Conventions

- TypeScript with the strict settings in `tsconfig.base.json`. Only erasable syntax: no enums, no namespaces, no
  parameter properties. Relative imports use the `.ts` extension. Type-only imports use `import type`.
- ES modules only. Node.js built-ins are imported with the `node:` prefix.
- Tests live in `packages/*/test` and run from source through the `@sf-orglens/source` export condition.
- Expected outputs larger than a few lines are golden files in `test/golden/`, compared byte for byte with
  `toMatchFileSnapshot`. Review a changed golden file like code. Never regenerate one just to make a test pass.
- All text is LF on every platform. Fixtures record line and column positions.
- `fixtures/billing-sfdx` and its answer key `fixtures/expected/answer-key.v5.yaml` belong together
  (`fixtures/README.md`). The key is written by hand and is never changed to make an analyser pass. Change a fixture
  file and its entries in the key in the same pull request. `fixture-key.test.ts` says which entries moved.
  `answer-key.v0.yaml` is the key of Phase 0, which the Apex trial is scored with, `answer-key.v1.yaml` the key of
  Phase 1, `answer-key.v2.yaml` the key of Phase 2, `answer-key.v3.yaml` the key of Phase 3 and `answer-key.v4.yaml`
  the key of Phase 4. Every entry of an older version is in the newer ones as it is there: the Apex part of versions 0
  to 2 is the same, every later version says about a file of fields or rules what version 1 says, versions 3 to 5 say
  about the files of Phase 2 what version 2 says, versions 4 and 5 say about every file of version 3 what version 3
  says, and version 5 says about every file and every commit of version 4 what version 4 says, but that it takes the
  mark `stretch` off an entry the analysis finds (decision record 0180). Each comparison with version 5 leaves out the
  references to the objects of record variables that version 5 adds to files of Phase 2 (decision record 0196). The
  test fails when they differ: change such an entry in every file that has it.
- The history of commits over the project, `fixtures/history/`, belongs to key v5 as well: its `changes` say what
  each commit changes, with the members a changed class loses (`removed`), and the verdicts of a commit follow from
  the references of the key, and for such a member from the second commit too, with the verdict of the change alone
  as `alone` where it differs. A change of the project, of the history or of a reference can move them, and
  `fixture-key.test.ts` says which.
- A test of how a retrieve is split, repeated or continued uses the part of the project that `org-snapshot.test.ts`
  names, so that its numbers do not move when the project grows. A new file in a folder of that part is added to
  the list of what is left out of it.
- Tests need no network and no org. A test that needs a Git repository makes one with the Git helper of its
  package (`packages/engine/test/helpers/git-repo.ts`, `packages/cli/test/helpers/git.ts`). The helpers start Git
  without the `GIT_` variables and the Git settings of the machine, so that a test run from a hook cannot write
  into the repository of the developer. `git` is the only program a test starts besides Node.js.
- Every test process runs with an empty home folder of its own and without the Salesforce and proxy variables of
  the machine (`tools/vitest-setup.js`). A test that needs an org starts a mock on this machine
  (`test/helpers/mock-org.ts`) and writes the logins it needs with `test/helpers/cli-logins.ts`. A test that
  starts a second process while a mock runs in the first must not block: use `spawn`, not `spawnSync`.
- Every store test runs against both SQLite drivers (`test/helpers/store.ts`). The store uses only what the driver
  port in `store/driver.ts` offers.
- Dependencies are pinned to exact versions. A new runtime dependency needs a reason in the pull request, and a
  decision record if it is structural.
- Machine-readable output is a contract: `--json` shapes and exit codes are documented in `docs/cli.md` and change
  only with a version bump. A change to the output of a command changes `packages/cli/schemas/output.schema.json`
  and `docs/cli.md` in the same pull request. The configuration files are documented in `docs/configuration.md`.
- A command returns its data and its lines of text (`packages/cli/src/commands.ts`). Only `output.ts` writes to the
  terminal and knows exit codes. Every engine error code has a line in `EXIT_OF_ERROR`.
- A configuration key is added only with the feature that reads it. Unknown keys are errors.
- Writing style for documents and messages: plain, direct, full sentences. Say what is not done or not verified.
