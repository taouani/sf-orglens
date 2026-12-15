# 0191. A Lightning web component names channels, assets and objects

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0094](0094-lightning-web-components.md), point 2, and
  [0183](0183-five-readings-that-the-two-codebases-showed-missing.md), point 1: an import of
  `@salesforce/messageChannel` and of `@salesforce/contentAssetUrl` no longer gives nothing; 0183, point 2: of the file
  of metadata, the objects of the targets are read too
- Changed by: [0204](0204-a-message-channel-of-salesforce-gives-nothing.md), point 1: an import of a message channel of
  Salesforce, `lightning__Name`, is no warning and gives nothing

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its rule is that a fault that misses a dependency is corrected in the
gate, each in a pull request of its own, and that nothing of the org enters the repository: no name, no count that
would tell what the org is, no message of the org.

The snapshot of that org that the maintainer took with the code of main after pull request 261 had warnings
`REFERENCE_MISSED` from Lightning web components, the type read in part whose rows of the Dependency API are compared
(record [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md)). Three forms of them are read by this
record, as the files of the components showed them:

1. A pair to a message channel (`LightningMessageChannel`), from a component whose JavaScript imports
   `@salesforce/messageChannel/Name__c`. The Dependency API names the channel `Name`, without the `__c` the import
   writes after it, which is also the name of its file (`Name.messageChannel-meta.xml`).
2. A pair to an asset file (`ContentAsset`), from a component whose JavaScript imports `@salesforce/contentAssetUrl/name`.
3. A pair to an object, from a component whose file of metadata (`.js-meta.xml`) names the object in a target:
   `<targetConfig targets="lightning__RecordPage"><objects><object>Name</object></objects></targetConfig>`, which says
   on the pages or the actions of which objects the component can stand.

Record [0094](0094-lightning-web-components.md) put both modules among those that name nothing of the logic tier, which
holds neither type. That they are outside the logic tier does not make them no dependency: an answer about a message channel or an
asset file had no component that imports it. Record
[0183](0183-five-readings-that-the-two-codebases-showed-missing.md) read the file of metadata for the data sources of
its properties only, and its table of what is not read named the objects of the targets.

The snapshot showed two more forms of such warnings from these components, an import of a style sheet of another
component in a style sheet (`@import 'c/name'`) and pairs whose target the files of the component do not name. They are
not read here: a style sheet is a file no reader of the engine reads, and it is the subject of a pull request of its
own.

## Decision

**An import of `@salesforce/messageChannel/Name__c` refers to the message channel `Name`, an import of
`@salesforce/contentAssetUrl/name` to the asset file `name`, both with the origin `parser:javascript` and the `via`
`import`, and each object that a target of the file of metadata names refers to the object, with the origin
`parser:xml` and the new `via` `target`. All three are `confirmed`.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The name of a channel drops the suffix of the import.** `Name__c` is the channel `Name` of the project, and
   `ns__Name__c` the channel `ns__Name` of a package, which the key folds as every other. That a channel of a package is
   imported so is `[my reading]` of the documentation: no codebase and no org of the runs showed one. The reference keeps
   the name as the import writes it in `toNameRaw` and is looked for under the name without the suffix (`fullName`), as
   an import of a label of a package is looked for under another name than the one at its place. An import whose name
   does not end
   with `__c` (in any case of letters), or is no more than that, or is not built like a name, is the warning
   `NAME_NOT_READ`, as any other import of a form that is not known.
2. **An asset file is named as a static resource is**: the name after `@salesforce/contentAssetUrl/` must be built like
   a name, and a path below it is `NAME_NOT_READ`.
3. **The objects of every target are read**, of `objects/object` in each `targetConfig` of `targetConfigs`, with the
   text of the element without the white space around it, at its place. An empty element gives nothing, and a text that
   is not built like a name is `NAME_NOT_READ`. The object is resolved as every other name of an object is, against the
   files, the descriptions of the org, its list of objects and the model of the standard objects.
4. **The confidence is `confirmed`.** Salesforce resolves a module of `@salesforce` when it saves the component, as it
   does a static resource (record 0183, point 1), and the objects of a target are a list of names that nothing builds.
   That Salesforce checks a message channel, an asset file and the objects of a target when it saves the component is
   `[my reading]` of the documentation of Lightning web components: the test org was not asked.
5. **The verdicts follow the lines there are.** The line of `RULES` for the `via` `import` covers every target, so the
   delete of a message channel or an asset file that a module imports is `refused`, as the delete of a static resource
   is. No line covers the `via` `target`, so the delete of an object that a target names is `unknown`
   (record [0122](0122-the-verdicts-of-a-change.md)). Neither was asked of the test org.
6. **The table of what is not read of a Lightning web component keeps its types** (`WHAT_IS_NOT_READ_CAN_NAME` of
   `engines/can-name.ts`, record [0073](0073-an-answer-leaves-out-a-type-that-can-name-nothing-of-it.md)). A message
   channel is named only by an import, which is read now, but the table is that of the version that answers, and an
   analysis keeps which types it read and not which forms. A snapshot analysed by OrgLens 0.1.0-next.4 or earlier did
   not read the import, and an answer about a channel from it would leave its Lightning web components out of what it
   does not cover. So `LightningMessageChannel` stays in the line, and its text says why. `ContentAsset` stays, as a
   text of the JavaScript can hold the address of an asset file, and so does `CustomObject`. The text now says that the
   objects of the targets are read.
7. **No fixture change.** The fixture project holds no message channel and no asset file, and the test org would have to
   be given both. Its component `invoiceSummary` has a target of record pages without an object, and was not given one:
   an object there would add a reference to every answer about that object of key v5 and its golden files, for a pair
   the org of work package 5 already showed the Dependency API to report. `extraction-lightning.test.ts` holds the three
   readings with components written for them, also the forms that are not read, and `engines-can-name.test.ts` holds
   that the line keeps `LightningMessageChannel`.

## Consequences

- The pairs of the three forms are found in the next snapshot of the org of work package 5, as the rule of the gate
  asks. That is not verified yet: the next snapshot shows it.
- Four of the public codebases name objects in the targets of their components, and their counts of the `via` `target`
  and of the references of `parser:xml` to objects grow (`extraction-corpora.test.ts`). None imports a message channel
  or an asset file.
- The cross-check compares the rows from Lightning web components as before. A row the analysis now also has is
  agreed. A reference the analysis has and the Dependency API does not report is no issue.
- Not done: the type of a property (`type="apex://Name"` of a property of a screen of a flow) and the style sheets.
