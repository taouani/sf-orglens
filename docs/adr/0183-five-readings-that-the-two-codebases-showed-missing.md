# 0183. Five readings that the two codebases showed missing

- Status: Accepted
- Date: 2026-12-12
- Decisions: none (work package 3 of the plan of the correctness gate says that what the two codebases miss is read or
  named by a reason, and the choices below are the author's, which the maintainer can strike)
- Changes: none
- Changed by: [0189](0189-a-hidden-file-of-a-lightning-component-is-not-read.md), in point 2, as a choice of its
  author: a file of metadata that holds only `(hidden)` is not read, with the warning `CODE_HIDDEN`, and is no error
- Changed by: [0191](0191-a-lightning-web-component-names-channels-assets-and-objects.md), in points 1 and 2, as
  choices of its author: an import of an asset file refers to it, and the objects of the targets of the file of
  metadata are read

## Context

Work package 3 of the [plan of the correctness gate](../plans/correctness-gate.md) deploys Apex Recipes and Nebula
Logger to scratch orgs of the maintainer's Dev Hub and holds what the Dependency API reports against the analysis
(record [0182](0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md)). A pair Salesforce reports and
the analysis lacks is read, or counted apart with a reason.

Run 69 of "Live org" did that for the first time on 12 December 2026, at `e7ec691`. Both codebases deployed with no
error, and both scratch orgs were deleted. The cross-check of Apex Recipes missed 18 pairs, and that of Nebula Logger 8:

- 14 from a class of Apex Recipes to a DataWeave resource, one for each `new DataWeaveScriptResource.Name()` of the
  codebase. A class that names a script by a text, `DataWeave.Script.createScript(name)`, had no such pair.
- 4 from a Lightning web component of Apex Recipes, and 1 of Nebula Logger, to a static resource the JavaScript imports
  (`import highlight from '@salesforce/resourceUrl/highlight'`). The reader of record
  [0094](0094-lightning-web-components.md) took such an import for one that names nothing.
- 1 from a Lightning web component of Nebula Logger to the Apex class that its file of metadata names as the data source
  of a property: `<property ... datasource="apex://LogEntryFieldSetPicklist" />`. That file was not read.
- 2 from a class of Nebula Logger and its test to a sharing reason of an object, which the code names as
  `Schema.Log__Share.RowCause.LoggedByUser__c`.
- 2 from classes of Nebula Logger to `LoginHistory`, which a query reaches as `AuthSession.LoginHistory.Application`,
  and 2 to `EntityDefinition`, which code reaches as `TriggerObjectOrEvent.QualifiedApiName` of a `FlowDefinitionView`.
  No file and no description says which object either relationship leads to: the analysis left the warning
  `PATH_NOT_FOLLOWED` with the name of the relationship.

None of them is a wrong reference. Each is something the analysis did not read.

## Decision

**A Lightning web component refers to the static resource it imports and to the Apex class that gives the values of a
property in its file of metadata. A `new` of `DataWeaveScriptResource.Name` refers to the DataWeave resource, and
`Object__Share.RowCause.Reason__c` to the sharing reason. The cross-check counts apart, in a new field `notFollowed`, a
pair from a class or a trigger to an object where the analysis of the class or the trigger did not follow a
relationship because it does not know which object the relationship leads to. Such a pair is a warning of the
analysis, not an error.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **A static resource that a module imports** (`extraction/lightning.ts`). `@salesforce/resourceUrl/Name` refers to the
   static resource `Name`, `confirmed`, with the origin `parser:javascript` and the `via` `import`, as an import of a
   label does. A name with the prefix of a package, `ns__Name`, is the resource of that name, which is `external` where
   the snapshot does not hold it. A name that is not built like one, such as `logo/logo.png`, is `NAME_NOT_READ`. What
   the code does with the address, such as the file inside the resource it adds to it, is not read. An import of an
   asset (`@salesforce/contentAssetUrl`) still gives nothing.
2. **The data source of a property** (`readLightningMeta` of `extraction/lightning.ts`). Of the file of metadata of a
   Lightning web component, only the attribute `datasource` of each `property` of a `targetConfig` is read. A value that
   begins with `apex://` names the Apex class after it, which gives the values a property can take in the Lightning App
   Builder: the component refers to it, `confirmed`, with the origin `parser:xml` and a new `via`, `datasource`. A list
   of values names nothing. A class that is not built like a name is `NAME_NOT_READ`. Nothing else of the file is read:
   not the objects of a target, and not a property whose `type` names an Apex class (`apex://Name`), as a component of a
   screen of a flow can have, which no run has measured. The file is XML, and is read with the reader of the engine: a
   file that is no XML is the error of any such file, and the JavaScript and the templates are read all the same. The
   coverage counts a bundle by its JavaScript and its markup as before, and not among the components of `parser:xml`.
   A file of metadata that cannot be read counts among the files of `parser:xml` that failed.
3. **The script of a DataWeave resource** (`construct` of `extraction/apex-resolver.ts`). Salesforce makes a class for
   each DataWeave resource, `DataWeaveScriptResource.Name`, and checks the name when it saves the code. A `new` of it
   refers to the resource `Name`, with the `via` `new`, where the type is no class of the snapshot. The reference stands
   where the name of the resource does. Where white space stands in the type, as in `DataWeaveScriptResource . Name`, it
   stands where the type does, as the parser gives no place of a part of it. A resource the snapshot does not hold is
   `unresolved` and `probable`, as a label is. `DataWeave.Script.createScript(name)` names a resource by a text, which
   is not read, and Salesforce reported no pair for it in run 69.
4. **A sharing reason** (the member access of `extraction/apex-resolver.ts`). `Invoice__Share.RowCause.Keeper__c`,
   also with `Schema.` in front, refers to the sharing reason `Invoice__c.Keeper__c`, with the `via` `token`: the share
   object of a custom object has its name with `__Share` in the place of `__c`. A reason without the suffix `__c`, such
   as `Manual`, is one of Salesforce, which is no component, and gives nothing. A reason of a package has the prefix of
   the package in its own name, as a field has: `packageOf` of `extraction/model.ts` now reads the name of a sharing
   reason so, and not its suffix as a prefix. The token of the field `RowCause` keeps the reference it had.
5. **An object behind a relationship that was not followed** (`notFollowed` of `engines/cross-check.ts`). A pair that
   Salesforce reports from a class or a trigger to an object, and that the analysis lacks, is counted in `notFollowed`
   where the analysis of the class or the trigger, or of a member of it, left a `PATH_NOT_FOLLOWED` that names a
   relationship (`relationshipsNotFollowed`). The object can be the one at the end of the relationship. Had the analysis
   known it, it would have a reference to a field of that object, and the pair would count as covered by a part of the
   object. A path that a text names does not count: the Dependency API reports no name that only a text holds (record
   [0100](0100-the-cross-check-compares-apex-components-and-pages.md)), so such a path cannot be what a row is of.
   A pair is counted there only where the analysis lacks it, after the six reasons before it. A pair to a field, and a
   pair from a type whose code is not Apex, stays in `missed`.

   Such a pair is no error of the analysis, but it is a warning, `REFERENCE_MISSED` with `details.apart`
   `notFollowed` (`crossCheckIssues`). The analysis cannot tell whether the object is the one at the end of the
   relationship or one it missed, and the warning of the path bears on an answer only where the answer holds a field
   whose name the names after the relationship can be: an answer about the object itself, which holds no such field,
   would not say that it can lack the class. So the pair bears as a pair missed from a type read in part does
   (record [0100](0100-the-cross-check-compares-apex-components-and-pages.md)): on an answer about what refers to a
   component that holds the object, and on one about what a component refers to that holds the class or the trigger.
   The six reasons before it give no issue, as the answer holds the component in another way. This one does not.

6. **`pairs` is the sum of `agreed`, `coveredByPart` and the lengths of `missed`, `notRead`, `noMetadata`,
   `throughLookup`, `byApplication`, `ofAggregate` and `notFollowed`.** In `--json` the field is always there. A
   comparison stored by an earlier version has none: it is read with the field empty, and such a pair stays in its
   `missed` until `orglens analyse` compares again. The text output says how many it "counts apart to an object behind
   a relationship that it did not follow", and lists them with a sentence that says why each is a warning and no
   error. The read steps of "Live org" print them as `- not followed  <class> -> <object>`.
7. **What a change does to them.** The rules of record [0122](0122-the-verdicts-of-a-change.md) judge the new references
   by the lines they have: a module that imports a static resource refuses its delete, as for anything a module
   imports, and Apex that names a DataWeave resource or a sharing reason in code refuses theirs. No line covers the
   `via` `datasource`, so the delete of the class of a data source is `unknown`. None of the three verdicts was
   measured against an org.

## Consequences

- The analysis of the two codebases as repositories now has a reference for each of the 22 pairs of the first four
  kinds that run 69 missed, at the place where the code or the file names it. Of the four pairs to objects, three come
  from a class with a `PATH_NOT_FOLLOWED` of `LoginHistory` or `TriggerObjectOrEvent` in a repository too. The fourth,
  from `LogEntryHandler`, comes from such a warning only where the org lists `FlowDefinitionView` among its objects,
  which makes the type the code declares one of an object `[my reading]`: an analysis handed that name gives the
  warning. The next run with the choice `codebases` shows whether the org does, and how many pairs stay missed.
- The other codebases of `fixtures/corpora.toml` read the same forms: NPSP, PMM and Coral Cloud import static
  resources, and PMM names the class of a data source. Their counts in the tests of the codebases move with them.
- An answer about a static resource, a DataWeave resource or a sharing reason now holds what refers to it in those ways.
  None of the three types is analysed, so an answer still names each among the types it does not cover where the table of
  record [0073](0073-an-answer-leaves-out-a-type-that-can-name-nothing-of-it.md) keeps it.
- A pair from a class to an object that the class does reach in another way, and that the analysis misses, is counted
  in `notFollowed` too where the class has such a warning. The reason cannot tell the two apart. The warning of each
  pair keeps an answer about the object from saying that it is complete, and the pair is named in the list all the
  same. Such a warning is not rare in a large org: a path through a relationship of several objects, as `What.Name` of
  a task, a `TYPEOF` and a subquery through a child relationship of no known object leave one as well, and each makes
  every pair of its class to an object that the analysis lacks count apart. The maintainer's org shows in work
  package 5 how many pairs move there. Where they are many, a later record narrows the reason, for example to the
  objects that the relationships of those warnings can lead to.
- `extraction-lightning.test.ts` holds the static resources, the data sources, also an empty one, a file of metadata
  that is no XML or whose root element is of another type and the counts of the coverage,
  `extraction-apex-resolver.test.ts` the DataWeave resources, also where a class of the snapshot has the name
  `DataWeaveScriptResource`, and the sharing reasons, also of a package and of a standard object,
  `engines-cross-check.test.ts` the new field, with a class, a trigger, a field and a Lightning web component that stay
  missed, a pair to `AggregateResult` that an earlier reason counts, the warnings of the pairs and the classes the
  warnings of paths give, `org-cross-check.test.ts` a stored comparison without the field, and
  `packages/cli/test/cross-check.test.ts` the text and the JSON.
