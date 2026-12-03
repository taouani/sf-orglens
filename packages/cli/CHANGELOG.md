# sf-orglens

## 0.1.0-next.4

The fifth pre-release, made at the close of Phase 4. What this version does as a whole, what it does not
do and what is not verified is in its
[release notes](https://github.com/taouani/sf-orglens/blob/main/docs/releases/v0.1.0-next.4.md).

The entries are in the order in which their pull requests were merged, under each heading, and each says what
was true on that day. Where one says that something is not done yet, or was not verified on an org, a later one
may say otherwise.

### Patch Changes

- f125875: A pair the Dependency API reports to `AggregateResult`, the type of the rows of a query with an aggregate function, is
  listed apart in the new field `noMetadata` of the cross-check and is no issue. The log of the test org shows such a pair
  as one to a standard object, which is read as this type. It holds no metadata, and the analysis gives nothing for it on
  purpose. Such a pair was the error
  `REFERENCE_MISSED` before, which made the analysis incomplete. `pairs` counts the new field, and the text of `snapshot`,
  `analyse` and `coverage` lists such pairs with a sentence that says why they are no error. A comparison an earlier
  version stored is read with the field empty and such a pair still in `missed`, until `orglens analyse` compares again.
  Decision record 0110 has the details.
- b3eaaa3: `impact --limit <number>` lists that many results, the first by depth and then by key, and says how many it left out:
  the new fields `limit` and `beyondLimit` of the answer, a reason in the first lines, and a line below the table. Such an
  answer is not complete. Each listed result keeps its chain: a class, a flow or a constructor among the first is listed
  with the member, the element or the initialiser whose reference it holds, also where that comes after the limit, so that
  the answer can list a few more, and a component of a package stays left out as before. Each result has the new field
  `viaCalls`: true where the chain the answer holds for it goes through a call of a method, or a start of a flow, before
  the reference that names the component, or with `--outgoing` the result. `impact --no-calls` leaves such results out of
  the text and says how many, and the JSON output keeps them. Without the options, the text is as before. Decision record
  0111 has the details.
- 4371121: A name of an object that Apex hands to a describe helper is no longer missed without a word. Where a class keeps the map
  of every object, `Schema.getGlobalDescribe()`, in a variable and takes an object out of it with `get`, the analysis
  writes the warning `PATH_NOT_FOLLOWED` where the name stands, also at each call that hands the name to the helper, with
  `details.endsAt` `object` and `details.keptIn`, the key of the variable. An answer about what refers to an object that
  such a warning bears on is not complete, and says why. A field that the helper takes out of a map of fields it keeps is
  not read yet. Decision record 0112 has the details.
- 81b93df: `orglens compare <first> [second]` holds a snapshot of one source against a snapshot of another, or of the same
  source, and says which components the second adds, removes and changes: by what their files mean, without what
  Salesforce writes into a file where the file gives nothing, and by the references the analyses found. A side is a
  source, or `source@<number>` for one of its snapshots. A source named alone is held against the org or sandbox it
  `tracks`, or the org it is a sandbox of. A component that one side holds and the other did not read, such as one the
  org listed and did not hand out, is listed apart and not compared. The command ends with `0` whether or not the two
  differ, and with `5` where the comparison may miss something. The engine has the new method `Workspace.compare`.
  Decision records 0103, 0114 and 0115 have the details.
- 8e1ece8: A sandbox gets a new org id when it is refreshed. A source of the kind `sandbox` now takes the new org once `org_id`
  in `orglens.toml` names it, and keeps the snapshots of the old org: before, every snapshot after a refresh was
  refused with `ORG_MISMATCH`. Until `org_id` names the new org, the snapshot is still refused, and the hint says that
  a refreshed sandbox has a new org id. A source of the kind `org` keeps its org. Each snapshot now keeps the org it was
  read from (schema version 16: a database is migrated when a command writes to it, such as `orglens snapshot` or
  `orglens analyse`), and `orglens compare` shows it as `orgId` of each side, with a line where two snapshots of one
  source are of two orgs.
- 366f6eb: `orglens compare` holds an org against its repository more closely to what the files mean. The place of an element of
  a flow laid out automatically, and the precision of a field with a formula, are what Salesforce works out itself and
  no longer differ. A formula is compared by its tokens, without comments, white space and the case of names. An entry
  of a profile, a permission set or a muting permission set that gives nothing means the same as no entry, and an entry
  of an org for a component that the other side does not define is no difference: a profile from an org holds one for
  every class, tab and layout of the org. The JSON says which kind of line explained a difference (`explained.kind`). The
  recipients of an email alert are compared in any order. A reference that the analysis
  found on one side only no longer makes a component changed: it is listed with the component, and the new count
  `sameButForReferences` of each type counts the components that are the same and hold such references. Decision record
  0117 has the details.
- b51cfdb: `orglens snapshot <source> --ref <commit>` reads a Git source at another branch, tag or commit than its `ref`, without
  changing the repository, as a snapshot of the source like any other. `orglens compare` calls a file that holds parts,
  such as the file of the labels or a file of workflow rules, changed where a part inside it is added, removed or
  changed, and lists those parts in the new field `parts`. Decision record 0118 has the details.
- f09f9ac: `orglens impact --base <commit> --head <commit>` takes a snapshot of a repository at each commit, compares them, and
  shows what refers to each component the second commit adds, removes or changes, and to each member of a class and
  element of a flow whose own lines differ. A removed one is asked about in the first commit, any other in the second,
  or with `--in <source>` in the latest snapshot of that source where it holds it. The engine has `impactOfChanges` for
  it. Decision record 0120 has the details.
- f09f9ac: `orglens compare` names the members of a class or a trigger whose own lines differ, and the elements of a flow whose
  entries differ in what they mean, in `parts`, and says in the new field `itself` whether a component also differs
  outside its parts. Migration 17 of the workspace keeps the hash of what each version of a component holds of its own.
  Decision record 0119 has the details. A standard object that neither side defines, of which only one side holds
  fields, is no longer added or removed: its fields are.
- 7d4dd48: `orglens impact --base --head --markdown <file>` writes the answer about the changes between two commits also into a
  file, as Markdown for a comment on a pull request: a table of the changes, and for each answer what the text says of it,
  such as why it is not complete, and its first 20 results, in at most 60,000 characters. `docs/ci.md` has a workflow of
  GitHub Actions that posts it on each pull request of the repository, or writes it into the summary of the job for a pull
  request from a fork, with no secret and no org. Its job that runs OrgLens can only read; a second job posts. Decision
  record 0121 has the details.
- 4995f7c: `orglens impact <component> --change delete` and `--change type:<type>` judge each result on the delete of the
  component or the change of the data type of a field: Salesforce refuses the change because of it, it breaks, it still
  works, or no rule says. The text lists the results by verdict and says why, and the JSON gives each result its
  `verdict` and `why` and the answer its `change` and `verdicts`. A change of type of something that is no field, or to
  a type that is none or that the field has, is the new error `CHANGE_INVALID` (decision record 0122).
- Updated dependencies [81f9251]
- Updated dependencies [70c3602]
- Updated dependencies [e1d156d]
- Updated dependencies [026303b]
- Updated dependencies [81b93df]
- Updated dependencies [366f6eb]
- Updated dependencies [042fec8]
- Updated dependencies [f09f9ac]
- Updated dependencies [4371121]
- Updated dependencies [b3eaaa3]
- Updated dependencies [f09f9ac]
- Updated dependencies [f125875]
- Updated dependencies [9d65824]
- Updated dependencies [8e1ece8]
- Updated dependencies [4dd24f8]
- Updated dependencies [b51cfdb]
- Updated dependencies [f165c0d]
- Updated dependencies [e735aac]
- Updated dependencies [3726f39]
- Updated dependencies [4995f7c]
  - @sf-orglens/engine@0.1.0-next.4
- 3726f39: `orglens impact --base --head` judges a removed component on its delete, and a field whose data type changed on that
  change, as `--change` does for one component: the text, the JSON and the Markdown give the verdicts, and
  `counts.verdicts` adds them up. A result that the second commit removes as well, or changes so that it no longer names
  a removed field or object, still works. `--fail-on refused`, `breaks` or `unknown` ends `orglens impact` with the exit code
  `3` where a result has that verdict or a stronger one, with `--change` or between two commits (decision record 0123).
- 9d65824: Profiles, permission sets, muting permission sets and permission set groups are analysed (decision record 0125). A
  profile or a permission set `grants` each object, field, record type, application, tab, class, page, custom
  permission, flow, custom metadata type and custom setting an entry of it gives access to, with what it gives in
  `attrs.access`, and a muting permission set what it takes away, with `attrs.muted`. A group refers to what it holds,
  and a profile to the page layouts it assigns, to what overrides an action for its users and to the flow or page of a
  login flow. An entry that gives nothing is no reference. The user permissions are the attribute `userPermissions`, and
  `mutedUserPermissions` of a muting permission set. An impact answer holds these components where they grant what it
  is about, and no longer names their types among those that are not analysed. `MutingPermissionSet` joins the logic
  tier, the cross-check counts these pairs with the reason `permission`, and an answer of a snapshot of an org whose
  profiles hold only the access of their chunk (`ACCESS_INCOMPLETE`) is not complete, for `--outgoing` where it holds a
  profile or a permission set. A tab or a page layout of a package is told apart from one of a custom object. A layout
  name that is not built as the name of a layout, such as one that holds the token of a build tool, is the warning
  `NAME_NOT_READ` (decision record 0127).
- e1d156d: A snapshot of an org retrieves its profiles, permission sets, permission set groups and muting permission sets again
  after the chunks, in a retrieve of their own with every class, page, object, application, custom permission, tab,
  flow, page layout and record type the chunks brought, and the definition of each flow, without which a profile came
  back from a test org with no entry for a flow (decision record 0128), so that each holds every access setting and an answer holds
  every grant. What comes back of the four types replaces what the chunks held, also for one whose chunk failed. A
  retrieve that fails is tried again in two halves. The note `ACCESS_RETRIEVED` says what was asked for and how long it
  took, and the warning `ACCESS_INCOMPLETE` now names only the components that did not come back. `snapshot` says on the
  standard error stream when it makes this retrieve. Decision record 0126 has the details.
- 042fec8: Where the retrieve of the access components of a snapshot of an org holds a flow without its definition, because the
  source leaves `FlowDefinition` out or the definition did not come back, the new warning `FLOW_ACCESS_UNKNOWN` names the
  profiles that came back, which may lack their access to the flow, and the flows. An impact answer that holds one of
  those flows counts it and is not complete, and for `--outgoing` one that holds a profile. Decision record 0129 has the
  details.
- 4dd24f8: The analysis of Apex keeps the keyword of sharing each class declares, also an inner class, as `with`, `without`,
  `inherited` or `none`, and for each field and object a query, a search or a DML statement reads or writes, how the
  statement runs where the code says so: as the user (`WITH USER_MODE`, `WITH SECURITY_ENFORCED`, `as user`,
  `AccessLevel.USER_MODE`, `Security.stripInaccessible`), after a check of `isAccessible()` and the like on its object in
  the same member, or in system mode where the code asks for it. No answer shows them yet, and no answer changes. Decision
  record 0130 has the details.
- 81f9251: `orglens access <component>` says who is given access to an object, a field, a record type, a class, a page, a custom
  permission, a flow, a tab or an application: each profile and permission set that grants it, with what it gives and
  where, each permission set group that holds such a set, and what the muting permission sets of the group take away.
  For an object or a field it names the profiles and the permission sets that hold `ViewAllData` or `ModifyAllData`, or
  for a field View All Fields of its object, without deciding what they give, and lists each read and write of it in
  Apex with the keyword of sharing of the class, the version of the API of its file and how the statement runs where the
  code says so. No user is named. A component of another type, or a part of one, is the new error `ACCESS_NOT_GRANTED`.
  The analysis keeps the version of the API of each class and trigger as `apiVersion`. Decision record 0131 has the
  details.
- e735aac: The records that `getRecords()` of `Security.stripInaccessible` gives back are now of the object of the records the call
  was handed, also where the code does not cast them. DML on them writes that object, as in
  `update as user decision.getRecords()`, and a name that `get` or `put` of one of them is given is read as a field of
  it. Before, both left the warning `PATH_NOT_FOLLOWED`. Handed to a method, the records are a `List<SObject>`, as Apex
  declares them. Decision record 0130 is corrected in point 5.
- 70c3602: `orglens compare --access` lists the access the second snapshot gives and the first does not, and the other way
  round: for each profile, permission set and muting permission set, the grants that differ by component and the user
  permissions, and for each permission set group the sets it holds more or less. No user is named. A grant that only an
  org holds, of a component that a repository on the other side does not define, is counted apart and is no difference.
  `orglens impact --base --head` and its Markdown for a pull request say the same for the two commits, the Markdown
  within the size of a comment. Decision record 0132 has the details.
- f165c0d: A snapshot of an org now refreshes the snapshot before it, where both were read from the same org, by the same version
  of OrgLens and with the same version of the Metadata API. Each Apex class and Lightning web component that the org
  lists with the id and the date of change it had then is taken over from the snapshot before and not retrieved again.
  Everything else is retrieved, as before, in the chunks a whole snapshot asks for, less what is taken over, and the
  analysis runs over the whole new snapshot. The note
  `SNAPSHOT_REFRESHED` says what was taken over, and `SNAPSHOT_NOT_REFRESHED` why a snapshot did not refresh the one
  before. `orglens snapshot --full` retrieves every component. The JSON of a snapshot has `refreshedFrom` and
  `takenOver` in `coverage.snapshot` (schema version 18: a database is migrated when a command writes to it, such as
  `orglens snapshot` or `orglens analyse`). Decision record 0133 has the details.
- 026303b: `orglens compare` is faster on large snapshots: the place of each file in a snapshot and the parent of each component
  are worked out once. On one machine, two synthetic orgs of about 100,000 components each were compared in 10.5 to 11.9
  seconds in nine runs, where one run before the change took 12.9 (`docs/research/phase-4/compare-benchmark.md`).
- 0a8f911: The command line starts faster from the second command on: it asks Node.js to keep the code it compiled in a folder
  of the user (`sf-orglens/compile-cache` in `%LOCALAPPDATA%` on Windows, in `~/Library/Caches` on macOS and in
  `$XDG_CACHE_HOME` or `~/.cache` elsewhere), and reads it from there instead of compiling it again. The first command
  after an install or an update writes the cache and is slower. `NODE_DISABLE_COMPILE_CACHE=1` turns the cache off, and
  `NODE_COMPILE_CACHE` names another folder for it.

## 0.1.0-next.3

The fourth pre-release, made at the close of Phase 3. What this version does as a whole, what it does not
do and what is not verified is in its
[release notes](https://github.com/taouani/sf-orglens/blob/main/docs/releases/v0.1.0-next.3.md).

The entries are in the order in which their pull requests were merged, under each heading, and each says what
was true on that day. Where one says that something is not done yet, or was not verified on an org, a later one
may say otherwise.

### Patch Changes

- c65141c: `orglens --help` and the READMEs of the two packages name every type an impact answer covers since Phase 2: objects,
  fields, validation rules, formulas, flows, workflow rules, record types, field sets, records of custom metadata types,
  email templates, report types and quick actions. Until now the help named only the first four, and the READMEs left
  out the last three.
- 28c78b9: The engine uses `@salesforce/core` 9.6.0, `@jsforce/jsforce-node` 3.13.4 and `undici` 8.13.1, where it used 9.5.0,
  3.13.1 and 8.12.4. OrgLens is not known to behave differently with them. Between 3.13.1 and 3.13.4,
  `@jsforce/jsforce-node` changes one line of code, in a way of renewing a login that OrgLens does not use:
  `@salesforce/core` renews a login with code of its own, which has not changed. Its description of the Metadata API,
  which the table of what a type can name is held against, is the same file as before. The new `@salesforce/core` adds a
  message about creating scratch orgs, and the new `undici` fixes how connections are reused and how a waiting request
  is stopped. These versions were tested against the mock org of the tests, not against an org.
- 6465627: `orglens impact Invoice_After_Save` answers about the flow in a snapshot of an org, where it ended with
  `COMPONENT_AMBIGUOUS` and the exit code `2`: an org lists a definition of every flow under the name of the flow, and a
  name alone that fits the flow and its definition and nothing else now means the flow. `sameName` names the definition,
  and the text says that the answer is about the flow. The reader of flows reads two more kinds of names: a flow refers
  to the flow it overrides (`overriddenFlow`), and an action of a generic Apex class refers to the object it is given
  records of (`dataTypeMappings`). A path of which only the field `Id` was not followed no longer gives the warning
  `PATH_NOT_FOLLOWED`, since `Id` gives no reference where its object is known. For the same reason, a record of a
  custom metadata type whose value `Id` names the definition of a field no longer refers to the field `Id`. A snapshot
  analysed by an older version keeps its references and warnings until it is analysed again (`orglens analyse`).
  Decision record 0082 has the details.
- 96e0fda: The analysis of a snapshot parses the code of every Apex class and trigger. A file that the parser cannot read is the
  error `APEX_MALFORMED` of its class or trigger, with the line and the column where the parser stops, and the analysis
  is incomplete, so `orglens snapshot` ends with the exit code `5` where it ended with `0`, and so does `orglens impact`
  on that snapshot. A file of a class that holds more than the one class it declares, such as a statement beside it, is
  such an error too. Nothing else of Apex is read yet: what a class refers to comes later in this phase. The parser is
  loaded only by the analysis of a snapshot that holds Apex, so the other commands do not start slower. A snapshot
  analysed by an older version keeps its issues until it is analysed again (`orglens analyse`). Decision record 0083
  has the details.
- 3a099c3: The analysis reads the declarations of every Apex class and trigger. Each method, constructor, property, member
  variable, initialiser and inner class is a component below its class, and a class declared in a trigger is below the
  trigger. A class refers to the class it extends and the interfaces it implements, a trigger to its object with its
  events, and a member to the classes and objects it uses as a type, also through `new` of an object and, as
  `probable`, through `Type.forName('Name')`. A test class, its members and a test method are marked as tests in their
  attributes. A class whose code is `(hidden)`, or that has no file of code, is not analysed, with the new warning
  `APEX_NO_CODE`. What the code of a class reads, writes and calls is not read yet: `orglens impact` still names
  `ApexClass` and `ApexTrigger` among the types that are not analysed, now "or only in part", and their rows of the
  Dependency API are not compared. The reports of `snapshot`, `analyse` and `coverage` have a line for `parser:apex`.
  A snapshot analysed by an older version shows none of this until it is analysed again (`orglens analyse`). Decision
  record 0084 has the details.
- 08cbd85: `orglens snapshot` of an org or a sandbox asks the REST API of the org for the description of each object the snapshot
  holds a file of, standard objects among them, after the cross-check and also with `--no-cross-check`: one request for
  each object, `GET /services/data/v<version>/sobjects/<object>/describe`, four at once. Of each answer it keeps the
  fields with their types, the objects a lookup points at, the names of the relationships and the child relationships, and
  nothing else, so that a later analysis of Apex can check a name against the org without the org. Nothing reads them yet.
  An object the org does not know or does not describe leaves the new warning `DESCRIPTIONS_PARTIAL`, which names them and
  neither fails the snapshot nor makes it partial. A refusal that holds for every request, such as a used-up limit of
  requests, stops the reading. The progress on the standard error stream says how many objects are asked for and how many
  are done. The report of `snapshot`, `analyse` and `coverage` ends with a line about the descriptions and how long they
  took, and its JSON output has the new field `descriptions`, `null` for a snapshot of a repository and for one an older
  version took. The workspace database moves to schema version 12: `orglens snapshot` or `orglens analyse` migrates it. A
  snapshot taken before is not described until a new one is taken. Decision records 0085 and 0086 have the details.
- a41db8c: The analysis reads what the code of an Apex class or trigger reads and writes: the fields of records, also through
  relationships and child relationships, the variables and properties of classes, of a class they extend and of a class
  around them, the tokens of objects and fields with `get` and `put`, the object in front of a token, a describe and a
  method of a custom setting or a custom metadata type, and the objects that DML writes, with what it does (`op`) and the
  field an `upsert` tells records apart by. So `orglens impact` of a field now holds the members of classes and triggers
  that read or write it, and of an object those that write its records. Each name is checked against the files of the
  snapshot and, in a snapshot of an org, against the descriptions of its objects: a name that neither defines, and an
  object that not every org has, is `probable`, also a standard field such as `Contact.AccountId`, and a use of such an
  object as a type, which was `confirmed`. A field that an object the org described lacks is `unresolved`, with the new
  warning `FIELD_NOT_DESCRIBED`. A `__r` name that nothing defines is taken for its lookup field, with the new warning
  `RELATIONSHIP_GUESSED`, unless the code uses it as a list. The warning `PATH_NOT_FOLLOWED` now also says where a
  relationship of Apex leads to no known object, where a child relationship nothing defines is not followed, and where
  DML writes records of no known object (`details.op`). Queries, calls and names in texts are not read yet, so `ApexClass`
  and `ApexTrigger` stay among the types that are not analysed. A snapshot analysed by an older version shows none of this
  until it is analysed again (`orglens analyse`). Decision record 0087 has the details.
- d19143f: The analysis reads the queries and searches of an Apex class or trigger: the object after `FROM` and every field a
  query names in any clause, also through relationships, in a subquery through a child relationship, which refers to the
  lookup field behind it, in a subquery of the filter and after `WHEN` of a `TYPEOF`, what a query binds, and the objects
  and fields of a search. Their references have the `via` `soql` or `sosl`. So `orglens impact` of a field or an object now
  holds the members that query it. The warning `PATH_NOT_FOLLOWED` now also says where a subquery goes through a child
  relationship that nothing defines, where the fields after `ELSE` of a `TYPEOF` are of objects that nothing says, and
  where `FIELDS(ALL)`, `FIELDS(CUSTOM)` or `FIELDS(STANDARD)` reads fields that the query does not name. Calls and names
  in texts, such as a query in a string, are not read yet, so `ApexClass` and `ApexTrigger` stay among the types that are
  not analysed. A snapshot analysed by an older version shows none of this until it is analysed again (`orglens analyse`).
  Decision record 0088 has the details.
- aa58570: The analysis reads the calls of an Apex class or trigger. A call of a method of the project refers to the method that
  the number and the types of its arguments choose, with the `via` `call`, and is `probable` to each method that a class
  the value can be of runs in its place, and wherever the types do not tell the methods apart. A `new` of a class calls
  the constructor its arguments choose, or the class where it declares none, with the `via` `new`; an exception has the
  constructors of Salesforce too. `this(...)` and `super(...)` call a constructor as well, with the `via` `call`. A call
  into a class whose code is hidden refers to the class, and the analysis keeps the name of the method. A value of an
  enum that the code names, also after `when` in a `switch`, reads the enum. So
  `orglens impact` of a field or an object now holds what calls the members that read or write it. Names in texts, such
  as a query in a string, are not read yet, so `ApexClass` and `ApexTrigger` stay among the types that are not
  analysed. A snapshot analysed by an older version shows none of this until it is analysed again (`orglens analyse`).
  Decision record 0089 has the details.
- bc0e6d0: The analysis reads the names that the code of an Apex class or trigger holds in texts: the text of a query or a search
  that `Database` or `Search` runs, the field that `get` and `put` of a record name, the relationship of `getSObject`, the
  field of the map of fields of a describe, the object of `Schema.getGlobalDescribe()` and `Schema.describeSObjects`, and
  the class of `Type.forName`. It follows how a member builds such a text, with `+`, `+=`, branches and loops, the
  constants it uses, `String.join`, `String.format` and the other methods of `String` that keep names, and the texts that
  methods of the project give back. Each name stands where its characters stand in the code, with the `via` `text`, and is
  `probable` at most. A part of a text that is not known is a `possible` reference to its object, or the warning
  `PATH_NOT_FOLLOWED`, which says what is not known. So `orglens impact` of a field or an object now holds what names it
  in a text, and an answer can say that warnings of Apex bear on it. `ApexClass` and `ApexTrigger` stay among the types
  that are not analysed until the answers take Apex in. A snapshot analysed by an older version shows none of this until
  it is analysed again (`orglens analyse`). Decision record 0090 has the details.
- f55328a: The analysis follows a text that an Apex method is handed as a `String` from each call of the method: what the method
  does with the text, as a field of a record that `get` or `put` names, the object of a query it builds or a class of
  `Type.forName`, is read again at the call with the text the call gives, and the call refers to what the text names.
  So `orglens impact` of a field now holds the code that hands its name to a helper. A method that only calls of the
  project reach says nothing of such a parameter: a `possible` reference to the object, or a warning
  `PATH_NOT_FOLLOWED` where the object is not known either, stands at the call that hands it a text that is not known.
  A method still says what it does not know itself, and one that calls itself, also through other methods, keeps its
  warnings. So does a method that code outside the project can call, such as one that is `global` or `@AuraEnabled`,
  a public method of a class that implements an interface of Salesforce, or a setter that a Visualforce page calls. A
  snapshot analysed by an older version shows none of this until it is analysed again (`orglens analyse`). Decision
  record 0091 has the details.
- 2f1fb99: The analysis reads the names that records of custom metadata types and field sets hold, where Apex reads them. A field
  of a record that holds a text, such as `Billing_Rule__mdt.getInstance('Invoice_Late_Fee').Field_Name__c`, gives the
  values that the records of the project give it: of the records the code names with `getInstance` or `getAll().get`, and
  of every record of the type where it names none. A name in such a value stands where the code reads the field, with the
  `via` `text`, and is `probable` at most, and the code refers to each record it names. A field set that the code names,
  as `Schema.SObjectType.Invoice__c.fieldSets.getMap().get('Invoice_Summary')` or by its token, is referred to where its
  name stands, and the code reads there each field it shows, also through a relationship. A record or a field set that the
  project does not hold, and a record the code makes, give a `possible` reference to the object that the name would be of,
  or the warning `PATH_NOT_FOLLOWED` where that object is not known either. So `orglens impact` of a field now holds the
  code that reads it through custom metadata or a field set. A snapshot analysed by an older version shows none of this
  until it is analysed again (`orglens analyse`). Decision record 0092 has the details.
- 2f68c98: The coverage counts the names in the texts of Apex by the step that found them: written as one literal, held by
  metadata, or in a text the code builds, and apart from them the `possible` references and the paths not followed where
  a part of a text is not known. `orglens snapshot`, `analyse` and `coverage` show them in a line under the table of
  origins, and `--json` holds them in `texts` of the origin `parser:apex`, which is `null` for the other origins. Each
  reference of the `via` `text` says its step in `attrs.step`, and a warning `PATH_NOT_FOLLOWED` that a text leads to has
  `details.via` `text`. The workspace database moves to schema version 13, and an analysis written by an older version
  counts no names in texts until the snapshot is analysed again (`orglens analyse`). Decision record 0093 has the details.
- 8d34f57: The analysis reads Lightning web components: what their JavaScript imports and what their templates hold. An import of
  an Apex method calls it, an import of an object, a field, also across relationships, a label, a custom permission and
  another component of the project refers to it, a tag `<c-name>` refers to the component, and the literal object and
  fields that base components name in their attributes are `probable` references. They have two new origins,
  `parser:javascript` and `parser:markup`, with a row each in the table of origins of `orglens snapshot`, `analyse` and
  `coverage` and in `--json`, and a module or a tag of a form that is not known is the warning `NAME_NOT_READ`. A file
  that a reader cannot read to its end is the new warning `FILE_NOT_READ`. Answers find these components by their
  references, and still name `LightningComponentBundle` among the types they do not cover. The workspace database moves
  to schema version 14, and an analysis written by an older version has no reference of a Lightning web component until
  the snapshot is analysed again (`orglens analyse`). Decision record 0094 has the details.
- 86ce2b3: The analysis reads Aura components: their markup and the strings of their JavaScript. The markup refers to the Apex
  controller, to the component it extends, the interfaces it implements, the events it handles and registers and the
  components of the project it holds or needs, to the object of an attribute, to the fields that `force:recordData`
  lists, to the object and the fields that base components name, and to each label in an expression
  (`{!$Label.c.Name}`). In the JavaScript, a string `c.name` calls the `@AuraEnabled` method of that name of the
  controller of the component, or of a component it extends, a string `$Label.c.Name` refers to the label, a string
  `c:name` to the component and a string `e.c:name` to the event, all `probable`. Their origins are `parser:markup` and `parser:javascript`, whose rows in the table of origins now count
  Aura components too. A controller, a component or a label of a form that is not known is the warning
  `NAME_NOT_READ`. Answers find these components by their references, and still name `AuraDefinitionBundle` among the
  types they do not cover. An analysis written by an older version has no reference of an Aura component until the
  snapshot is analysed again (`orglens analyse`). Decision record 0095 has the details.
- 4f6cca1: The analysis reads Visualforce pages: the first element of a page, `apex:page`, refers to the Apex class that
  `controller` names, to each class of the list in `extensions` and to the object that `standardController` names, with
  the origin `parser:markup`, whose row in the table of origins now counts pages too. A page of a package, `ns__Page`,
  names what is of its package without the prefix. A value that is not built like a name, and a page that does not start
  with `apex:page`, are the warning `NAME_NOT_READ`. Nothing else of a page is read: no expression in braces and no other
  element, and a Visualforce component is not read. `ApexPage` joins the logic tier: from this version, a page that an
  org lists and Salesforce does not hand out makes a snapshot of that org partial, and a file `orglens.toml` that names
  `ApexPage` in `exclude_types` is refused. Answers find a page by its controllers and its object, and still name
  `ApexPage` among the types they do not cover. An analysis written by an older version has no reference of a page until
  the snapshot is analysed again (`orglens analyse`). Decision record 0096 has the details.
- d29298e: The analysis reads callouts and named credentials. Where the address that `setEndpoint` of a request of Apex is given
  begins with `callout:`, the member refers to the named credential whose name follows, `probable`, with the `via`
  `credential`. The address is followed as every text of Apex is, through constants, methods and records of custom
  metadata types, and from each call of a method that is handed it. Where its beginning or the start of the name is not
  known, the warning `PATH_NOT_FOLLOWED` says so, with the new value `credential` of `details.endsAt`, and bears only on
  an answer that holds a named credential. A named credential refers to what it signs in or connects with: an external
  credential, an authentication provider, a certificate or an outbound network connection. `NamedCredential` is among the
  types an answer counts as read: answers no longer name it as not analysed. The cross-check counts both kinds of pair
  under the new reason `credential` of `notReported`, since the Dependency API of the test org reports neither. The
  coverage counts a named credential of an address among the names in texts. Nothing of an external credential is read. An
  analysis written by an older version has none of this until the snapshot is analysed again (`orglens analyse`). Decision
  record 0097 has the details.
- 5b51373: An impact answer takes a class beside its members. Where an answer about what refers to a component finds a method, a
  constructor, a property, a variable or an inner class, it finds the class it is of too, and for a member of an inner
  class the class around it, at the same depth and with the reference of the member. The answer goes on from the member
  only: what refers to the class itself does not run the member, until a reference of the class's own finds it, which
  gives it that way and that depth. An initialiser brings the constructors of its class, and the answer goes on from them,
  or from the class where it declares none, and an answer about an initialiser holds what calls them. With `--outgoing`, a
  class that is found is followed from what all its members refer to. A member is named after its class, alone or after
  `ApexClass:`: `InvoicePricing.round` is every method of that name, and the answer is about all of them, which the new
  field `overloads` lists; `InvoicePricing.round(Integer)` is one. A name that fits several components and no object still
  ends with `COMPONENT_AMBIGUOUS`, and its hint now names each component by its type and its name, or by its key where
  that would fit more than one. Decision record 0098 has the details.
- 30f3b68: An impact answer marks its tests. Each result, and the component that was asked about, says in the new field `test`
  whether it is test code: a class with `@isTest`, a member of one, or a method marked as a test in another class. The
  new field `testClasses` counts the test classes of the answer, each once, also where the answer holds only members of
  one. The text says how many results are tests, and the table has a column `TEST` where one is. Tests stay in the
  answer. Decision record 0099 has the details.
- e0b9a95: The cross-check compares the rows of the Dependency API from Apex classes, triggers, Lightning web components, Aura
  components and Visualforce pages, at the level of the class or the component: a reference of a member counts as one
  of its class. A pair Salesforce reports and the analysis lacks is `REFERENCE_MISSED`. From these five types, which an
  answer still counts as not analysed, it is a warning, not an error: the analysis stays complete, and an impact answer
  counts the warning where it holds the component the pair is to, or for `--outgoing` the one it is from. A pair from a
  page to a field or an object, or from an Aura component to a field, which an expression names and this version does
  not read, is listed apart in the new field `notRead` and is no issue. The kinds the API does not report get the new
  reasons `override`, `inherited` and `field-attribute`, and `name-in-text` holds Apex as well. The table of types of a
  snapshot counts the components and pages that were read. A comparison an earlier version stored is shown as one this
  version cannot read: `orglens analyse` compares again. Decision record 0100 has the details.
- adcde29: An impact answer counts Apex classes and triggers as analysed: it no longer names them among the types it does not
  cover, and a pair the cross-check misses from a class or a trigger is the error `REFERENCE_MISSED` again. Lightning
  web components, Aura components and Visualforce pages are read in part: an answer names them in
  `notCovered.notAnalysed`, with the new field `readInPart` set to `true`, only where what is not read of them, an
  expression or a text, can name what the answer is about. The text has a column `ANALYSED` (`in part` or `no`) and a
  line that says what is not read. A key takes every type of the logic tier in any case of letters, such as
  `apexpage:InvoiceList`, and a name alone is looked up among them too, so a name that fits a class and a label that
  code only names is now `COMPONENT_AMBIGUOUS`. The workspace database moves to schema version 15, and an analysis made
  by an earlier version counts these types as before until `orglens analyse` runs again. Decision record 0101 has the
  details.
- f24b05d: An Apex action of a flow calls the invocable method of its class, beside the class. A parameter of the action writes
  or reads the invocable variable of its name, with the new way `parameter`, and a name after a result that the action
  stores is followed from the object the result holds where the class says it, also where an element writes or deletes
  the record a result holds, which was a path not followed before. So
  an impact answer about an invocable method, or about what it reads and writes, holds the flows that run it. A snapshot
  must be analysed again (`orglens analyse`) to get these references. Decision record 0102 has the details.
- a0a38b8: `SObjectType.Invoice__c.fields.Amount__c`, without `Schema` in front, refers to the object and the field as
  `Schema.SObjectType.Invoice__c.fields.Amount__c` does. Apex reads it so, and the resolver read nothing of it before.
  A snapshot must be analysed again (`orglens analyse`) to get these references.
- Updated dependencies [c65141c]
- Updated dependencies [28c78b9]
- Updated dependencies [6465627]
- Updated dependencies [96e0fda]
- Updated dependencies [3a099c3]
- Updated dependencies [08cbd85]
- Updated dependencies [a41db8c]
- Updated dependencies [d19143f]
- Updated dependencies [aa58570]
- Updated dependencies [bc0e6d0]
- Updated dependencies [f55328a]
- Updated dependencies [2f1fb99]
- Updated dependencies [2f68c98]
- Updated dependencies [8d34f57]
- Updated dependencies [86ce2b3]
- Updated dependencies [4f6cca1]
- Updated dependencies [d29298e]
- Updated dependencies [5b51373]
- Updated dependencies [30f3b68]
- Updated dependencies [e0b9a95]
- Updated dependencies [adcde29]
- Updated dependencies [f24b05d]
- Updated dependencies [a0a38b8]
  - @sf-orglens/engine@0.1.0-next.3

## 0.1.0-next.2

The third pre-release, made at the close of Phase 2. What this version does as a whole, what it does not
do and what is not verified is in its
[release notes](https://github.com/taouani/sf-orglens/blob/main/docs/releases/v0.1.0-next.2.md).

The entries are in the order in which their pull requests were merged, under each heading, and each says what
was true on that day. Where one says that something is not done yet, or was not verified on an org, a later one
may say otherwise.

### Minor Changes

- c2419fd: Flows are analysed. A flow is a component, and each of its elements and resources is a component below it, with
  the key `Flow:<flow>#element:<name>`: a decision, an assignment, a lookup, a create, an update or a delete of
  records, a screen, a loop, an action, a subflow, a variable, a formula, a text template and the others. The start
  of a flow is the element `flow-start`. A process of the Process Builder is a flow.

  An element refers to the object it reads or writes records of, to the fields in its filters, assignments and
  conditions, to the fields in its formulas and merge fields, and to the Apex class, the flow or the email alert it
  starts. `orglens impact` shows the elements of flows that refer to a component, and `Flow` is no longer among the
  types an answer does not cover. The database keeps with a reference to an object from a record element what the
  element does to its records: `lookup`, `create`, `update`, `upsert` or `delete`. No output shows it yet.

  What a flow does not say is reported and not guessed. A path from a resource of which the object is not known,
  such as what an Apex action gives back, and a name of a field where no object is named, are the warning
  `PATH_NOT_FOLLOWED`. A resource the flow does not have is the new warning `RESOURCE_NOT_FOUND`, an element of a
  kind that is not known the new warning `FLOW_ELEMENT_UNKNOWN`, with the names in it read at the tier `probable`,
  and a merge field that is not closed the new warning `MERGE_FIELD_NOT_CLOSED`. The work of an analysis has a
  third row, `parser:flow`.

  A snapshot that was taken before has to be analysed again with `orglens analyse` for its flows to be read.

  Also changed: the line of an impact answer that gives its reasons says "the analysis had 1 error and 1 warning"
  where both are there. An alert that a flow names and the snapshot does not hold is reported as missing, and no
  longer as the alert of a package. The line of the cross-check about the rows that are not compared says "or from
  a flow" where one of them is from a flow.

  Not done: the rows of the Dependency API from flows are counted and not compared in the cross-check.

- 3732f2d: A snapshot of an org holds the active version of a flow. An org hands out the newest version of a flow, which can
  be a draft while an older version runs. Where the file of a flow says that it is not active and its definition
  names an active version, the snapshot asks for that version by its number and keeps it under the path of the
  flow. The new note `FLOW_NEWER_VERSION` says that the flow has a newer version that is not analysed. If the
  active version does not come back, the flow is not in the snapshot, the snapshot is partial (`NOT_RETRIEVED`),
  and the new note `ACTIVE_FLOW_NOT_RETRIEVED` says why. A flow that is not active and has no definition, or that
  the org lists under another name than that of its file, is kept as it came, with the new warning
  `FLOW_VERSION_UNKNOWN`, which an impact answer that covers flows counts: such an answer is not complete. The
  three are the first issues of the reading that name a component, the flow. The text of `snapshot` and `coverage`
  shows one line for each of them, with the number of flows.

  On the test org, a snapshot of a flow with an active version and a newer draft holds the active version, with
  the note.

- f5bb7fe: Workflow rules are analysed. A file of workflow rules is a component with the name of its object
  (`Workflow:Invoice__c`), and each rule, field update, email alert, outbound message and task in it is a component
  under the name Salesforce gives it (`WorkflowRule:Invoice__c.Remind_When_Sent`). The file contains them, so an
  impact answer about the file is about its rules and actions. A rule refers to the fields of its criteria and of its
  formula, to the actions it starts, at once and after a time, and to the date field a time trigger counts from. A
  field update writes its field, also on the parent of the record through a relationship field, and reads the fields
  of its formula. An email alert reads the fields that hold its recipients and refers to its email template. An
  outbound message reads the fields it sends, and a task the date field its due date counts from. A rule says whether
  it is active. A project laid out with the preset `decomposeWorkflowBeta` gives the same.

  `orglens impact` with a name alone that fits an object and other components, such as `Invoice__c`, which the file
  of its workflow rules has too, answers for the object and no longer ends with `COMPONENT_AMBIGUOUS`. The line below
  the first one names the others, and the new field `sameName` of the JSON lists their keys. A name that fits
  several components and no object is still that error.

  What a file of workflow rules does not say is reported and not guessed. An action of a type that is not known, or
  of none, and an email template named without its folder are the warning `NAME_NOT_READ`. A field update that
  writes on a parent through a relationship that leads nowhere known, or that would lead to the object of the record
  itself, such as `ParentId` of an email message, is the warning `PATH_NOT_FOLLOWED`.

  Of these files, the Dependency API reports only the custom fields the formula of a field update reads. The
  cross-check compares its rows as for every analysed type, and counts the other references of these files with the
  new reasons `workflow-rule`, `workflow-action` and `field-update`.

  The workspace database moves to schema version 8, which gives the rules and actions a snapshot already holds their
  file. A command that writes to the workspace, such as `orglens analyse` or `orglens snapshot`, migrates it. A
  snapshot that was taken before has to be analysed again with `orglens analyse` for its workflow rules to be read.

  Not read: a flow action, an action that publishes an article or that sends, and a recipient, an address or a user
  named by itself.

- 3864d3b: Record types, field sets and records of custom metadata types are analysed. A record type refers to each picklist
  field whose values it limits, and keeps the values it allows on that reference, and to its business process. It
  says whether it is active. A field set reads each field it lists, available or shown, also across relationships. A
  record of a custom metadata type refers to its type, to each field it gives a value, and to what the value of a
  relationship names: an object, a field, whose object is the value of the field that controls the relationship, or a
  record of another type. A value of a text field that is exactly `Object.Field`, or exactly the name of a field of
  an object the same record names in a relationship, is a reference to that field at the tier `probable`, where a
  file of the snapshot defines the field. A text with other words, a standard field and an object named in a text
  give nothing. A field a record gives no value, as Salesforce writes one for each field a record leaves out, gives
  nothing.

  What these files do not say is reported and not guessed. A picklist of a record type, a field of a field set or a
  field of a record that is not built like a name is the warning `NAME_NOT_READ`. A field set that lists a field
  across a relationship that leads nowhere known, and the value of a relationship to a field whose object the record
  does not give, are the warning `PATH_NOT_FOLLOWED`. A value of a record that is not one name gives nothing and no
  warning: Salesforce writes one name as the value of a relationship, and a text can hold anything.

  Of these files, the Dependency API reports the type of a record and the custom fields of a field set. The
  cross-check now compares those rows, and the row from a record to its type is no longer counted as not compared.
  It counts the other references of records with the new reason `custom-metadata`, and those of record types with
  the new reason `record-type`.

  A snapshot that was taken before has to be analysed again with `orglens analyse` for these types to be read.

  Not read: what a record type names besides its picklists and its business process, the values of a record in
  fields that are neither a relationship nor a text, and a text that names a field of an object that only another
  record names.

- 35471b0: `orglens impact` takes a flow with its elements, since the flow runs them. Where an answer finds an element of a
  flow, such as an assignment that writes the field that was asked about, it also holds the flow, at the same depth,
  with the reference of that element, and goes on with what refers to the flow, such as a flow that calls it as a
  subflow. The line of the flow shows the reference of that element, which has a line of its own after it, and a
  line of the text says so. In the JSON, `reference.from` of the flow names the element. An answer about an element
  holds what refers to its flow, and the new field `elementOf` of the JSON names the flow. With `--outgoing`, an
  answer goes on from a flow that it finds to what the elements of the flow refer to, and `REFERRED TO BY` can name
  such an element, which has no line of its own. So an answer can hold more results than before: on the fixture
  project, the answer about `Invoice__c.Amount__c` has 28 in place of 23.

  An element of a flow can be named by the name of its flow and its own, such as
  `Invoice_After_Save.Update_Account`, alone or after `Flow:`, in any case. A key is found in any case too. A name
  with one dot that found a field before can now also fit an element of a flow, such as `Account.Name` where a flow
  `Account` has an element `Name`. Where neither is an object, the command then ends with `COMPONENT_AMBIGUOUS` and
  the exit code `2`, and lists both keys. Named with its type, such as `CustomField:Account.Name`, the field is found
  as before.

  An answer names each flow in it whose active version has a newer one beside it, such as a draft, in a line below
  the results and in the new field `newerVersions` of the JSON. The answer is about the active version, which the
  snapshot holds and which is the one that runs. The newer version is not analysed, and naming it changes neither
  `complete` nor the exit code. Only a snapshot of an org knows of a newer version.

- 9e8e2d0: The cross-check of a snapshot of an org compares the rows of the Dependency API from flows. A row from a flow
  carries the id of a version of the flow, and the org lists a flow with the id of its latest version only. So a
  snapshot of an org that lists a flow asks the org once more, through the Tooling API, for the ids of the active
  and of the latest version of each flow (`FlowDefinition`), and keeps them with the rows. Its requests count with
  those of the rows. A row is compared where it is from the version the snapshot holds: the active one where a newer
  version is noted, and else the latest. A row from another version, such as a draft, is counted in the new field
  `rowsOtherVersion` of the comparison and not compared, and the text of `snapshot`, `coverage` and `analyse` says
  how many there are. Where the org does not name the versions, the snapshot has the new warning
  `FLOW_VERSIONS_NOT_READ`, and a row from a flow is matched by the id the org listed the flow with.

  So a pair that Salesforce reports from a flow and the analysis lacks is now the error `REFERENCE_MISSED`, which
  makes the analysis incomplete, and an impact answer from that snapshot ends with the exit code `5`. A reference of
  a flow that Salesforce does not report is counted with one of three new reasons: `subflow`, `name-in-text` and
  `global-variable`. On a real org a flow can name what the analysis of flows does not read yet, such as a component
  of a screen. If Salesforce reports such a pair, the analysis is incomplete.

  A comparison that an earlier version stored has no `rowsOtherVersion`, and is shown as one this version cannot
  read, with the command that compares again: `orglens analyse`. A snapshot that an earlier version took holds no
  ids of versions: its rows from flows are matched by the ids the org listed.

- ac9c6d8: The email alerts, field updates, outbound messages and tasks of a workflow rule, which the analysis reads, are of
  the logic tier now: every type an analyser reads is. A snapshot of an org that lists one of them and does not hand
  it out, or that refuses to list them, is `partial` where it was `complete`, and `orglens snapshot` ends with `5`
  where it ended with `0`. `exclude_types` in `orglens.toml` refuses the four names, as it refuses every type of the
  tier: a snapshot read them all the same before, with the warning `TYPE_NOT_EXCLUDED`. A snapshot that an earlier
  version took keeps the status it was given.
- 7ca24d5: The cross-check of a snapshot of an org no longer takes the query for every row of the Dependency API as whole
  where it gives fewer than 2,000 rows: on a large org that query gave fewer, and no row from a field. After it, the
  rows are always asked for per type of the component that refers, then whatever is of another type, and each type
  that shows is asked for by name. An answer of 1,000 rows or more is asked for in parts. An answer of fewer rows,
  of which every page came, is held against every row the reading holds in the end: where another query gave a row
  that it was asked for as well and lacks, the reading is `partial` and the query counts in `queriesCutOff`. A
  reading of an org that has the Dependency API asks at least 19 queries where it asked one: one more for each other
  type its rows show, and one more each time the rows of another type are asked for again after such a type. An org
  without the API is asked three times, as before. The texts say "Rows are missing, or may be" and "near the limit".
  A reading that is whole says "No answer shows that a row is missing", where it said "No query left a row out". A
  snapshot that an earlier version took keeps its reading.
- 71fba98: An object refers to the page or component that overrides one of its actions: a Lightning page, such as the record
  page of the object, a Visualforce page, an s-control or a Lightning component. The analysis reads the name of each,
  and not the page itself. Before, a snapshot of an org whose Dependency API reports the Lightning page of an object
  had the error `REFERENCE_MISSED` for each, and its analysis was not complete. A Lightning component is taken for an
  Aura component, or for a Lightning web component where the snapshot defines only that. An override of a type that
  is not known here, or without a type, is not read, with the warning `NAME_NOT_READ`. The cross-check has one more
  reason, `action-override`, for an override by a Visualforce page, a Lightning component or an s-control without a
  row: whether the API reports those was not measured. An impact answer follows the new reference as any other: an
  answer about such a page holds the object and, from a depth of 2, what refers to the object, and an answer with
  `--outgoing` that reaches an object with an override holds the page too, and says that the type of the page is not
  analysed.
- e8e0491: A snapshot of an org no longer counts a document, or what belongs to person accounts, as missing when it came
  back. That was seen for a record type, a matching rule and a duplicate rule, and the rule holds for every type. An org lists a document with the ending of its file, as `Assets/Logo.png`,
  and the snapshot names it `Assets/Logo`. An org lists what belongs to person accounts under the object `Account`,
  as `Account.Client`, and hands it out under the object `PersonAccount`. Each such component was counted twice: as
  one the org listed that did not come back, and as one that came back although the org had not listed it. A record
  type is of the logic tier, so the snapshot was partial for a record type whose file it held, and `orglens snapshot`
  ended with `5`.

  What comes back under the other name now counts as the listed component, under the conditions that already hold
  for a component of a package that comes back without its prefix: the org lists nothing under the name that came
  back, the retrieve did not ask for that name, Salesforce did not remark that it cannot find the listed name, and
  no second listed name can stand for what came back in the same retrieve. One condition is new, also for a component of a package: the
  listed name did not come back itself in the same retrieve. The files and the keys of the snapshot keep the name
  that came back. The new note `RETRIEVED_UNDER_ANOTHER_NAME` says how many components of a type came back that
  way, and why in `details.reason`: `file-ending` or `person-account`.

  Not verified on an org: the test org has no person accounts and no document. Not done: reports and dashboards in
  a folder inside a folder, which an org lists under the name of the inner folder and hands out under the whole
  path, and an org that lists nothing under the object `PersonAccount`, which is then not asked for it.

- b1f303e: A snapshot of an org no longer counts a report, a dashboard or a folder of either as missing when it lies in a
  folder inside a folder and came back. An org lists such a folder by its own name, as `Quarterly`, and a report in
  it as `Quarterly/Revenue`, and hands both out under the whole path, as `Finance/Quarterly` and
  `Finance/Quarterly/Revenue`. Each such component was counted twice: as one the org listed that did not come back,
  and as one that came back although the org had not listed it. These were warnings: the four types are outside the
  logic tier.

  What comes back under the whole path now counts as the listed component, under the conditions that hold for a
  document and for what belongs to person accounts. One condition is new: where two components that came back in
  one retrieve stand for one listed name, such as two folders of one name in two folders, neither counts as it. The
  files and the keys of the snapshot keep the whole path. The
  note `RETRIEVED_UNDER_ANOTHER_NAME` has the new reason `folder-path` in `details.reason`. The names of that note
  and of `RETRIEVED_WITHOUT_PREFIX` are now in the order of the listed names.

  Not verified on an org: the test org has no folder in a folder.

- 231fcc6: An answer of `orglens impact` about what refers to a component names fewer types that are not analysed: a type is
  left out where its components can name no type of the answer. A custom label or a static resource, for one, names
  nothing, and a folder names only the groups, roles, queues, territories and sites it is shared with, and folders of
  its own type. A table in the engine says this for 21 types, each read from the types of the Metadata API, and a type
  that is not in it stays for every question. Once a type stays, every analysed type counts as of the answer. On the fixture project, five of eight types leave the list of an answer about a field.
  An answer with `--outgoing` is not changed by it. A type of which the snapshot holds only components that the
  source did not list now counts among the types that are not analysed, with `0` for both numbers: before, an answer
  could call itself complete although such a type was not analysed.
- f130006: `orglens impact` counts a warning of the analysis only where it can bear on the answer, not every warning of the
  snapshot. For `--outgoing`, a warning counts where it is about the component, something it contains, a result or an
  element of a flow of the answer. For what refers to a component, a warning about the component itself, about
  something it contains, or about the flow of an element that is asked about does not count, and a path that was not
  followed counts only where the answer holds a record type, a field whose name the names of the path can be, or an
  object where the path ends at one: the record that an element of a flow writes or deletes. A field that such an
  element sets behind a record of no known object now has a warning of its own, and the warning `PATH_NOT_FOLLOWED`
  says what its path ends at (`details.endsAt`). A snapshot analysed by an earlier version counts every such warning
  as before, until `orglens analyse` analyses it again. So more answers are complete: on the fixture project, the one
  warning counts for the answers about `Invoice__c.Amount__c` and the object `Invoice__c`, and no longer for an answer
  about `Account.Tier__c`, nor for what `Invoice__c.Total__c` refers to. The field `notCovered.analysisWarnings` of
  the JSON keeps its shape and counts fewer warnings. `mayMiss` and the exit code do not change. The text says "1
  warning of the analysis bears on the answer" where it said "the analysis had 1 warning". The line of a complete
  answer about what refers to a component now reads "every type that can refer to it was analysed, and the analysis
  had no error and no warning that bears on it".
- 6cb41ac: A name that ends in `__pc` or `__pr` is now read on the objects `PersonAccount` and `BusinessAccount` as on
  `Account`: `Level__pc` is the field `Level__c` of the contact of a person account, and `Level__pr` is the
  relationship of that field. An org with person accounts hands out parts of the account under these objects, and
  the analysis did not know where such a relationship leads there, so it did not follow the path and left a warning
  `PATH_NOT_FOLLOWED`. Where the snapshot holds no such field of the contact and holds the field as the object
  shows it, such as `PersonAccount.Hobby__pc`, the name is that field. A snapshot that is already there is read this
  way once `orglens analyse` analyses it again. Not verified on an org: the test org has no person accounts.
- 1118534: A snapshot of an org now knows which of its components are of a managed package installed in the org: those the
  org lists with the prefix of a package and a state of an installed one. `impact` leaves them out of what refers to
  a component, counts them in a line of the text and in `packagesLeftOut`, and walks on through them, so that a
  component of the org that refers to the component through one of a package stays in the answer. `--packages`
  keeps them, with a column `PACKAGE`. Every result and the component that was asked about say their package in
  `package`. An answer about what a component refers to leaves nothing out. `coverage`, `snapshot` and `analyse`
  count per type how many listed components are of a package (`packaged`), with a column `OF PACKAGES` where there
  is one. A component of a package that the org lists and Salesforce does not hand out is now a warning
  `NOT_RETRIEVED` with `details.ofPackages`, which does not make the snapshot partial, and the first line of the
  report says so. It makes its type partial for an answer only where a reference of the snapshot names it, or for
  what refers to a component with `--packages`. The snapshot keeps the name a component came back with, so that the
  cross-check matches the rows of the Dependency API about it to the component the snapshot holds. That holds for
  every component that came back under another name, also in an org without packages: such a row was counted as
  not held and is now compared, and can be `REFERENCE_MISSED`. A snapshot that is already there has no such name
  until it is taken again. The database moves to schema version 10. Decision record 0076. Not verified on an org:
  the test org has no package.
- b2c8650: Email templates, report types and quick actions are analysed. An email template reads the fields of its merge
  fields, in its subject and in its body, which is read as text in UTF-8, or in ISO-8859-1 where its `encodingKey`
  says so and the bytes are no UTF-8: a classic template writes `{!Object.Field}`, a Lightning template
  `{{{Name.Field}}}` or `{!Name.Field}`, and a Visualforce template `{!relatedTo.Field}`, whose object its markup names.
  A merge field that holds a formula is read as one. A template also refers to the object it is written for, its
  letterhead and the documents it attaches. A report type refers to its object, to the lookup field behind each child
  relationship it joins, and to each field it lists. A quick action refers to the object and the record type of the
  records it creates, writes each field it sets, the lookup to the record it runs on and the fields its layout lets the
  user type in, reads the names in the formula of a value it sets and the fields its layout shows, and calls the flow
  or names the email template, component, page or canvas app it opens. A name that is not read, a child relationship
  that is not known and a field of a record of no known object are warnings, as elsewhere. The three types join the
  logic tier, so an org that lists one and does not hand it out has a partial snapshot. A folder of email templates
  (`EmailFolder`) stays outside it. The cross-check compares the rows from an email template, and counts a pair of a
  report type or a quick action without a row with the new reasons `report-type` and `quick-action`. An impact answer
  holds them as any other result, and no longer lists `EmailTemplate` among the types it does not cover. A snapshot
  that is already there is analysed again with `orglens analyse`. Decision record 0077. Not done: the icon of a quick
  action. Not verified on an org: the forms of the Lightning and the Visualforce templates, the fields of the owner as a
  classic template writes them, and what the Dependency API reports of report types and quick actions.
- fdbf02c: A snapshot of an org that lists a flow now asks the Tooling API for the ids of every version of each flow, through
  one more object, `Flow`, after `FlowDefinition`. Its requests count with those of the rows. The Dependency API keeps
  the rows of a version that is neither active nor the latest, such as one that a deploy left behind, and a row carries
  the id of its version. Such a row is now counted in `rowsOtherVersion` and not compared. Before, it was counted in
  `rowsNotMatched`. Its id is also among the ids the rows are asked for with when an answer is near the limit, so the
  reading of the rows of flows in parts no longer counts such a part as cut off, where the ids of flows fit in one
  query (200). Where they do not, the rows come all the same, and the part counts in `queriesNotProven` as before.

  Where the org refuses the query of `Flow`, or its answer breaks off, the warning `FLOW_VERSIONS_NOT_READ` says so in
  a sentence of its own, and has two more details: `versionsState` and `versionsCode`. The workspace database moves to
  schema version 11. A snapshot taken before keeps no ids of the other versions, so its rows from them stay counted as
  not matched until the snapshot is taken again. Decision record 0078. Not verified on an org yet.

### Patch Changes

- 704fc5a: On Windows, a command that changes a configuration file tries again for up to a third of a second when Windows
  refuses to create the lock file with `EPERM` or `EBUSY`, as it already does when it reads the lock or removes
  it. The same holds for the second file that guards the removal of a lock that was left behind. Before, the
  command ended with that error. One run of the tests on Windows had failed that way: of eight processes that
  added a source at the same moment, one ended with `EPERM`. Why Windows refused is not known, and the refusal
  could not be made to happen again, so it is not verified that the new tries are enough. A command that was
  refused and tried again writes that to the log of the workspace (`config.lock.refused`).
- 23b1c0c: The report of a snapshot is shorter in one place and clearer in two. Files of an org that cannot be read as
  metadata for the same reason, and are counted with the same types, share one line, with their number and the
  first of them: an org can hand out hundreds of files of a type the Salesforce library does not know, and each had
  a line of its own. Where nothing tells the type of such files, only those of one top folder share a line. A
  repository still has a line for each file. The warning `FLOW_VERSION_UNKNOWN`, which had one line for all flows,
  has one for each reason it gives. And the line of the type `CustomLabels` says that it holds the labels, beside the
  line of `CustomLabel`, which counts them: the two read like one type that is listed twice. The table of types of an
  `impact` answer names it the same way. The JSON output is unchanged: it has every issue, and the type is
  `CustomLabels`.

  A message about a file that the Salesforce library could not place, in a folder whose type the org describes or
  does not tell, ran two sentences together. They are two sentences now.

- Updated dependencies [704fc5a]
- Updated dependencies [c2419fd]
- Updated dependencies [3732f2d]
- Updated dependencies [f5bb7fe]
- Updated dependencies [3864d3b]
- Updated dependencies [35471b0]
- Updated dependencies [9e8e2d0]
- Updated dependencies [ac9c6d8]
- Updated dependencies [23b1c0c]
- Updated dependencies [7ca24d5]
- Updated dependencies [71fba98]
- Updated dependencies [e8e0491]
- Updated dependencies [b1f303e]
- Updated dependencies [231fcc6]
- Updated dependencies [f130006]
- Updated dependencies [6cb41ac]
- Updated dependencies [1118534]
- Updated dependencies [b2c8650]
- Updated dependencies [fdbf02c]
  - @sf-orglens/engine@0.1.0-next.2

## 0.1.0-next.1

The second pre-release. It changes nothing in what OrgLens does. Why it exists is in its
[release notes](https://github.com/taouani/sf-orglens/blob/main/docs/releases/v0.1.0-next.1.md).

### Patch Changes

- No command, no output and no exit code has changed since `0.1.0-next.0`: the code of both packages is the same,
  and only the version they name is new. This version exists to publish once without a token. The first
  pre-release was published with a token of the maintainer, because a package has settings on npm only once it
  exists. Every version after it is published through a trusted publisher of npm, which takes a version only from
  the workflow "Pre-release" of this repository in its environment `npm-next`. That way had not been tried, and
  npm keeps a new trusted publisher only when a version is published through it within two days.

  One thing follows from the new version alone: a snapshot of an org that was interrupted under `0.1.0-next.0` is
  not continued by this version. It is given up, and `orglens snapshot` begins a new one.

- Updated dependencies
  - @sf-orglens/engine@0.1.0-next.1

## 0.1.0-next.0

The first pre-release, on npm under the tag `next` and on GitHub. What this version does as a whole, what it
does not do and what is not verified is in its
[release notes](https://github.com/taouani/sf-orglens/blob/main/docs/releases/v0.1.0-next.0.md).

The entries are in the order in which their pull requests were merged, under each heading, and each says what
was true on that day. Where one says that something is not available yet, or was not run against a real org, a
later one may say otherwise.

### Minor Changes

- 0b2c27d: Add the workspace and the first commands. `orglens init` creates a workspace, `orglens source add|list|remove`
  declare orgs, sandboxes and repository folders in `orglens.toml`, `orglens status` shows the workspace and its
  database, and `orglens doctor` checks that OrgLens can run. Every command takes `--json` and writes one envelope,
  described by a JSON Schema that ships with the package, and ends with one of six documented exit codes.
- 897aa4c: Add snapshots of repository folders. `orglens snapshot <source>` reads a source of the kind `git`, from disk or
  from a commit, and stores its metadata files in the workspace database. `orglens coverage <source>` shows what a
  snapshot holds per metadata type and what was left out or went wrong. A snapshot that is missing something is
  stored as partial, and `snapshot` then ends with the exit code `5`. Reading a commit needs Git 2.30 or newer.
  Reading folders from disk needs no Git. Snapshots of orgs and sandboxes are not available yet.
- 795f833: Add logins. A source of the kind `org` or `sandbox` is logged in with a login of the Salesforce CLI: the one that
  `orglens source link <name> <login>` sets in the personal file, or the one login that belongs to the org the
  source declares. A job without a person logs in with a key from the variables `ORGLENS_JWT_<SOURCE>_…`, and no
  login file is written. `orglens source check <name>` connects and says which org answered, by which login and with
  which API version, and for a source of the kind `git` it reads everything a snapshot would read. Both store
  nothing. A login that fails, or that belongs to another org than the declared one, ends with the exit code `4`.
  `doctor` now also checks Git and says how each org would be logged in. Snapshots of orgs and sandboxes are not
  available yet.
- e9a44e9: Add snapshots of orgs and sandboxes. `orglens snapshot <source>` now reads a source of the kind `org` or
  `sandbox`: it asks the org which metadata it holds, retrieves every component by name in chunks, and stores the
  files in the form a repository holds them. Progress goes to the standard error stream. A snapshot that is
  interrupted is continued by the next run, and `--restart` takes a new one. What the org listed and did not hand
  out, and every type it refused to list, makes the snapshot partial and is named in `coverage`. `status` shows a
  snapshot that has not ended. Profiles and permission sets are read incompletely, and a warning says so. An issue
  about a refusal of Salesforce carries its code in `details.code`. OrgLens reads only metadata and makes no request
  for a record. When the Salesforce library renews an expired session, it asks the org about the org itself, as
  before. This has been tested against a mock org, not yet against Salesforce itself. The workspace database moves
  to schema version 2.
- b1a459b: The workspace database gets tables for components and references, and is now at schema version 3. A command
  that writes to the workspace updates an older database when it opens it, and an older version of OrgLens then
  refuses that database. No command fills the new tables yet: a snapshot is still read and not analysed.
- 258f13b: A snapshot is now analysed. `orglens snapshot` analyses the files it stored: the objects, fields and validation
  rules, with the names written in their XML and in their formulas. The new command `orglens analyse <source>`
  analyses a stored snapshot again from the files it holds, without reading the source, and migrates a database
  that an older version wrote. `coverage` shows per metadata type how many components were analysed, and per
  origin how many references were found, how many are not resolved, and how many paths were not followed.
  `status` says whether the latest snapshot of a source is analysed. `snapshot` and `analyse` end with the exit
  code 5 when the snapshot is partial or its analysis is incomplete. In the JSON output, the report of a snapshot
  gets `analysis`, every issue gets `stage` and `component`, and `status` gets `latestSnapshot.analysis`. A Git
  source is now read with the layout of files that its own `sfdx-project.json` asks for, also with `paths` and
  from the commit of a `ref`, and no longer with the project of the folder the command runs in. The snapshot keeps
  that layout, in schema version 4 of the database, and is always analysed with it. No command answers an impact
  question yet, and no snapshot of a real org was analysed.
- 69c7957: The first impact answers. The new command `orglens impact <component>` shows what refers to a component in a
  snapshot, directly or through other components: each result with its depth, the reference it is found by with
  file and line, and the weakest confidence on its chain. For an object, the answer is about everything it
  contains too. `--depth` limits how far the answer goes, `--min-confidence` leaves uncertain references out,
  `--outgoing` shows what the component refers to, and `--snapshot` asks an older snapshot. A component is named
  by its name, by its type and name, or by its key. Every answer says what it does not cover: the types of the
  snapshot that are not analysed yet, the analysed types of which the snapshot holds less than the source has,
  the errors of the reading and of the analysis, the warnings of the analysis, and for `--outgoing` the
  components the snapshot does not hold. In this pre-release only objects, fields and validation rules are
  analysed, so an answer about what refers to a component of a real project is not complete and says so in its
  first lines. The exit code is 5 when the answer may miss something of a type it covers, and 2 for a name that
  fits no component or several. The engine gets `Workspace.impact` and the error codes `SNAPSHOT_NOT_ANALYSED`,
  `COMPONENT_NOT_FOUND` and `COMPONENT_AMBIGUOUS`. An analysis now records the types it read, and the workspace
  database moves to schema version 5: `orglens analyse` or `orglens snapshot` migrates a database of an earlier
  version, and `impact` ends with `STORE_OUTDATED` until then. No snapshot of a real org was asked.
- 9aadacb: A snapshot of an org is now cross-checked. `orglens snapshot` of an org or a sandbox asks the Dependency API of
  Salesforce which component refers to which, keeps the rows with the snapshot, and holds them against what the
  analysis found. `coverage` shows the result: how many rows Salesforce reports, how many are from a type this version
  does not analyse and are not compared, how many pairs of components the analysis has as well, and the pairs it
  missed: the first 20 in text, all of them with `--json`. A reference that Salesforce reports and the analysis did
  not find is the new issue `REFERENCE_MISSED` of the analysis, with the severity `error`: the analysis is incomplete,
  `snapshot` and `analyse` end with the exit code 5, and an impact answer from that snapshot says that it may miss
  something. A reference that only the analysis has is no error. It is listed where the API is known to report that
  kind, and counted by its reason where it is not, such as a standard field or a lookup. The rows are a second opinion
  and never part of an answer: `impact` shows no row of Salesforce. `orglens analyse` compares again from the rows a
  snapshot holds, without asking the org. The reading never fails a snapshot: an org that does not answer leaves the
  warning `CROSS_CHECK_NOT_READ`, and rows that are missing because a query was cut off or failed, or that may be
  missing because the org holds more components of a type than one query can name, leave `CROSS_CHECK_PARTIAL`. The
  reading stops after 2,000 requests. `--no-cross-check` leaves the API unasked. The engine gets
  `CoverageReport.crossCheck` and the option `crossCheck` of `Workspace.snapshot`, and the JSON output of `snapshot`,
  `analyse` and `coverage` gets the field `crossCheck`. The workspace database moves to schema version 6: `orglens
analyse` or `orglens snapshot` migrates a database of an earlier version, and `coverage` and `impact` end with
  `STORE_OUTDATED` until then. Only metadata is read: one object of the Tooling API is queried,
  `MetadataComponentDependency`. The cross-check was not run against a real org when this was written.
- 64714df: A snapshot of an org is now judged over the logic tier: 21 metadata types, listed in `docs/cli.md`. What the org
  listed and did not hand out, a listing it refused, a retrieve that failed and a file that cannot be read as
  metadata make the snapshot `partial` only for a type of that tier. For any other type the same issue is a
  warning, the snapshot is `complete`, and `snapshot` ends with `0` where it ended with `5`. The first line of the
  report then says "is complete for the logic tier" and that something of other types is missing, and each of the
  four issues carries `details.tier`. The file of custom labels is not missing when the org lists no label.
  `impact` ends with `0` where it ended with `5` for a snapshot in which a file or a retrieve outside the tier
  failed: the answer does not cover that type and names it in `notCovered.notAnalysed`. A snapshot of a repository
  is not changed. The judgement was seen on one real org, where 209 components of 10 types outside the tier are
  warnings. The commands were not run against a real org, so their lines and exit codes are shown by tests only.
- 801bf9c: A snapshot of an org takes the word of the org in two places where the Salesforce library falls short. A file
  that comes back in a folder the library knows no type for is counted by the type the org describes with that
  folder, so a type the library does not know yet no longer makes every snapshot `partial`. A component of a package
  that comes back under its name without the prefix of the package counts as the component the org listed, when the
  retrieve asked for the listed name and not for the short one and Salesforce did not remark that it cannot find
  it. The note `RETRIEVED_WITHOUT_PREFIX` says so. Both were seen on one real org: three files of a type the
  library does not know became warnings, and seven bundles of a package count as retrieved.
- bdbac40: A source of the kind `org` or `sandbox` can leave metadata types out of its snapshots with the new key
  `exclude_types` in `orglens.toml`, for an org with very many components of a type nobody asks about, such as
  reports. The org is not asked for such a type, and nothing of it is read. The report of the snapshot shows the type
  as `left out`, and an impact answer names it among the types it does not cover. A type of the logic tier cannot be
  left out. The workspace database moves to schema version 7, and `orglens snapshot` or `orglens analyse` migrates an
  earlier one. Not verified on a real org.
- 79cf9d0: A snapshot of an org asks for a part by its own name when Salesforce cannot find what the part belongs to. The
  org can list a field or a record type of an object that it does not list and that Salesforce cannot find in a
  retrieve. Such parts were never asked for and counted as missing. Now they are asked for by their own names in
  one more retrieve, and the note `PARTS_ASKED_BY_NAME` says so. On the one real org this was run against,
  Salesforce could not find the parts by their own names either, and they stayed missing. A real org that hands
  such a part out was not seen.

### Patch Changes

- 20c5f72: On Windows, a command that reads or changes a configuration file tries again for up to a third of a second when
  another program has the file open at that moment, before it fails with `WORKSPACE_IO`. One run of the tests on
  Windows had failed in `orglens source add` for that reason.
- 70daa9d: A command that changes a configuration file while another one does waits longer for it. It gave up after two
  seconds in all. Now it gives up when the command in front has held the lock for ten seconds, or after thirty
  seconds in all while several commands take their turn. The error says how long the command waited
  (`details.waitedMs`) and how long the lock had been held (`details.heldMs`), and a command that waited or held
  the lock for a second or longer writes that to the log of the workspace. One run of the tests on Windows had
  failed: of eight commands, one got the lock and seven gave up after their two seconds.

  Two commands that found a lock that was left behind at the same moment could both take it over, and one of
  their changes could be lost. Now only one of them removes the old lock. A command also no longer removes a lock
  that is not its own when it ends.

- 678f7df: The cross-check of an org with more than 2,000 rows no longer asks Salesforce for the rows to standard objects by
  their type, which Salesforce refuses. A cross-check that was read that way was `partial` and lacked those rows.
  They are now left to the query for every type that is not asked for by name, and the reader checks that they come
  with it. Read that way afterwards, with every answer cut off at 30 rows, the test org of the project gave every
  row. An org with more than 2,000 rows was not read.

- Updated dependencies [79cf9d0]
- Updated dependencies [258f13b]
- Updated dependencies [64714df]
- Updated dependencies [b1a459b]
- Updated dependencies [70daa9d]
- Updated dependencies [20c5f72]
- Updated dependencies [9aadacb]
- Updated dependencies [69c7957]
- Updated dependencies [795f833]
- Updated dependencies [897aa4c]
- Updated dependencies [e9a44e9]
- Updated dependencies [678f7df]
- Updated dependencies [bdbac40]
- Updated dependencies [801bf9c]
- Updated dependencies [0b2c27d]
  - @sf-orglens/engine@0.1.0-next.0
