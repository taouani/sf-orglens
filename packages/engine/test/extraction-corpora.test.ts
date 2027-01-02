/**
 * Analyses the public codebases of `fixtures/corpora.toml`: every component gets a row, and the objects, fields
 * and validation rules are read for the references that are written in XML and for those in their formulas, and
 * so are the email templates, report types and quick actions. Every flow of them is read too, and every record of
 * a custom metadata type, also those outside the package folders the file names, and every profile, permission set and
 * permission set group of the whole repository. Every class and trigger of their package folders is parsed.
 *
 * The codebases are not part of this repository. A codebase that was not downloaded (`pnpm run corpora:fetch`)
 * is skipped, so the test needs no network. CI does not download them.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';
import { shippedStandardModel, standardObjectsFor } from '../src/api/standard-model.ts';
import { buildKey } from '../src/core/keys.ts';
import type { AnalysedComponent, AnalysisIssue, TextWork } from '../src/extraction/analysed.ts';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import { namesOfTree, parseFormula } from '../src/extraction/formula.ts';
import { readFolders } from '../src/sources/folder.ts';
import { resolveComponents } from '../src/sources/resolve.ts';
import { FLOW_FOLDERS } from './corpora/listing.ts';
import { scanNames } from './helpers/formula-scan.ts';
import { viaOf } from './helpers/written-source.ts';
import { secondOpinion, type PlainElement } from './helpers/xml-opinions.ts';

const root = join(import.meta.dirname, '../../..');
const corpora = join(root, '.corpora');
/** The codebases are analysed as `orglens snapshot` analyses a repository: with the model of the standard objects. */
const STANDARD = standardObjectsFor(shippedStandardModel(), undefined);
/** The keys of the fields of the model of the standard objects. */
const OF_THE_MODEL = new Set<string>(
  STANDARD.flatMap((object) =>
    object.fields.map((field) => buildKey({ type: 'CustomField', fullName: `${object.name}.${field.name}` })),
  ),
);
const manifest = parse(readFileSync(join(root, 'fixtures/corpora.toml'), 'utf8')) as {
  corpus: { name: string; paths: string[] }[];
};

/**
 * What the analysis gave on 16 November 2026, in the package folders that `fixtures/corpora.toml` names. A
 * codebase is pinned by its commit, so a number moves only when the pin or the analysis moves.
 *
 * - `components`: the rows. Apex Recipes has 3 more since 23 November 2026: the elements of its one flow, which
 *   are components since flows are read. NPSP has 15 more than the source library lists: objects of which it holds fields
 *   and no file, most of them objects of the packages it builds on. PMM has one more than a snapshot of it:
 *   this test reads the folders as they are, without `.forceignore`, and the source library takes the folder
 *   `lwc/__tests__`, which holds data of tests and which that file leaves out, for a component.
 * - `analysed`: the objects, fields, validation rules and workflow rules that were read. NPSP has 7 more since
 *   workflow rules are read: its one file of workflow rules, with 2 rules, 3 field updates and an alert. Since
 *   records of custom metadata types, field sets and record types are read, Apex Recipes has 11 more (its
 *   records), Nebula Logger 56 (55 records and a field set), NPSP 211 (193 records and 18 field sets) and PMM 34
 *   (27 records and 7 field sets). No package folder of the four holds a record type.
 * - `withFormula`: those of them that hold a formula, a default value or a condition. Most are the default
 *   value of a checkbox. NPSP has 3 more since workflow rules are read: 2 field updates and a rule.
 * - `references`: the references by how the source names the target. The controlling fields are those of
 *   relationships to a field definition: no file of the four names one for a picklist. The one by `object` is
 *   the object that the flow of Apex Recipes looks up. The 24 of the workflow rules of NPSP were checked by
 *   hand on 23 November 2026: 4 actions of its rules, the 3 fields its field updates write, the 4 criteria of
 *   one rule, 11 names in the formulas of a rule and a field update, the field of the recipient of its alert,
 *   and the email template of the alert. Of `listed-field`, one is a field that the outbound message of NPSP
 *   sends, and the others are a field a record gives a value or a field set lists. `record-of` is the type of
 *   each record, and `value` a value of a record that names an object, a field or another record.
 *   `action-override` is the page or component that overrides an action of an object, read since 23 November 2026
 *   and checked by hand that day against the files: in Nebula Logger the Lightning record pages of five objects,
 *   each for the desktop and for the phone, in NPSP 11 overrides by four Visualforce pages and the record page of
 *   one object, and in PMM the record pages of two objects and an Aura component that overrides the action New
 *   of a third. Apex Recipes overrides nothing. Each names a page or a component that the codebase defines.
 * - `issues`: the issues by their code. The four of NPSP stand in one formula of an opportunity, which goes
 *   through a lookup of another package four times: no file says where that lookup leads. The five of PMM stand in
 *   the formula of one quick action, which holds `%%%NAMESPACED_ORG%%%` before each name: a token that the build
 *   tool of that project replaces before it deploys. The formula is not read, and the reader of formulas counts
 *   its file as one it failed on (`FAILED_FORMULAS`).
 *
 * Since 25 November 2026 the email templates, report types and quick actions are read (decision record 0077), and
 * V4S and Outbound Funds were added for them. In the package folders, Nebula Logger has 2 quick actions, NPSP 26
 * quick actions, an email template and a report type, PMM 18 quick actions and a report type, V4S 30 email
 * templates and 4 report types, and Outbound Funds 8 quick actions and 2 report types: they are counted in
 * `analysed`, and the quick actions that set a field with a formula in `withFormula`. What they refer to was read
 * beside their files that day: `object` is the object a quick action creates or a report type starts from,
 * `assignment` a field a quick action sets, `action` the flow, page or component a quick action opens, `join` the
 * lookup by which a report type joins an object, `listed-field` also a column of a report type and a field the
 * layout of a quick action shows, twice where the user types in it (`Edit`, `Required`: 7 in Nebula Logger, 135 in
 * NPSP, 74 in PMM and 24 in Outbound Funds), `template` also the letterhead of an email template (1 in NPSP, 6 in
 * V4S), and `merge-field` a merge field of an email template. A column `Id` gives none, and `Owner` is the field
 * `OwnerId`. NPSP and PMM name objects and fields of the packages they build on, which are
 * `external`. V4S is in the metadata format: an object and its fields are one file. The workflow rules of V4S give
 * `action`, `assignment` and `template`, as those of NPSP do.
 *
 * Coral Cloud and EDA were added on 25 November 2026 for the check by hand of Phase 2: Coral Cloud for its ten flows,
 * which stand in its package folders, and EDA for its eight record types, which give its `listed-field`. Three
 * formulas of Coral Cloud are written with the tag broken before its bracket (`<formula` and `>` on the next line), as
 * a formatter writes them. Its `object`, `output`, `path`, `record` and `assignment` are of its flows, and so are 10
 * of its 11 `filter`: the other is the condition of a roll-up summary. Its `override` is the flow of a package that
 * one of its flows overrides, read since 26 November 2026 (decision record 0082).
 *
 * Since 26 November 2026 the members of every class and trigger are components, and refer to the types they use
 * (decision record 0084): Apex Recipes has 937 more components, Nebula Logger 3,085, NPSP 18,039, PMM 1,452, V4S 874,
 * Outbound Funds 186, Coral Cloud 132 and EDA 5,787. `declaration` is a class that a class extends, an interface that
 * it implements and the object of a trigger, `type` a class or an object that a member uses as a type, `new` an object
 * of which a member makes a record, and `text` a class that `Type.forName` is given by its name. These counts were
 * not checked by hand: the fixture project and its key hold each case. Of `type`, 1,016 are class literals, read since
 * the review of the pull request: 909 name the class or the object itself (`StubExample.class`), 106 a type argument
 * (`List<Rollup__mdt>.class`) and one the type of an array. A script found each at a class literal of its line, and
 * 30 of them were read by hand.
 *
 * Since 26 November 2026 the resolver of Apex reads what the code of a class or a trigger names (decision record
 * 0087): `field` is a field of a record, also through a relationship, and a variable or a property of a class, `token`
 * a field or an object token, the object in front of one and that of a describe call or of a method of a custom
 * setting, and `dml` the object that DML writes. These counts were not checked by hand: the fixture project and its
 * key hold each case. A field or an object that no file defines and that not every org has is `probable`, as is a
 * field of the short lists of the model, so that no reference at `confirmed` names a field no file defines. The
 * resolver warns where it cannot follow a name, with `PATH_NOT_FOLLOWED`: DML on records of which nothing says the
 * object, such as a list of `SObject` that a method of a generic class is handed or a list of `Id` that
 * `Database.delete` is (Apex Recipes 15, Nebula Logger 4, NPSP 64, PMM 5, V4S 9, Outbound Funds 6, EDA 21), a
 * relationship whose object is not one or not known, with the names after it (Nebula Logger 15, at `UserLicense` and
 * `SetupOwner`, NPSP 104, all at a relationship the resolver guessed, 6 of them with more than one name), and a child
 * relationship nothing defines that the code uses as a list (NPSP 83, Outbound Funds 1). NPSP has 4 more, of its
 * formulas, as before. `RELATIONSHIP_GUESSED` is a name nothing defines that the code uses as a relationship, which
 * the resolver takes for the lookup field the rule names (`Account__r` is `Account__c`): all 133 are of NPSP, which
 * names relationships of the packages it builds on.
 *
 * Since 26 November 2026 the resolver reads queries and searches too (decision record 0088): `soql` is the object a
 * query reads and each field of its select list, its filter, its order and its groups, also through a relationship
 * and in a subquery, where the lookup field behind the child relationship is a reference too, and `sosl` the same of
 * a search. What a query binds is read as code, with the via of the query, and one bind of NPSP holds a token. The
 * other references are as before: a script compared them one by one in NPSP. These counts were not checked by hand
 * beyond 30 references of NPSP drawn at random and the subqueries of NPSP and EDA: the fixture project and its key
 * hold each case. The queries add warnings of two kinds. A relationship whose object the model does not know, with
 * the names after it: `ApexClass` (of a job), `CronJobDetail`, `UserLicense`, `LoginHistory`, `SetupOwner`,
 * `PermissionSet`, `ContentDocument` and `TriggerObjectOrEvent`, and in NPSP a relationship of the packages it builds
 * on, which the resolver guessed: of the warnings at a relationship, Apex Recipes has 1, Nebula Logger 44, NPSP 286
 * (232 at a guessed one), PMM 7, V4S 2 and EDA 14, and `RELATIONSHIP_GUESSED` of NPSP is 282. And a subquery through a
 * child relationship nothing defines, which is not followed (Apex Recipes 1, NPSP 13, Outbound Funds 3). Since the
 * review of the pull request, `FIELDS(STANDARD)` gives a warning too, since it reads fields it does not name: Apex
 * Recipes has 3, of `Organization`. No query in brackets of the public codebases has a `TYPEOF`: the one of Nebula
 * Logger stands in a text, which is not read yet.
 *
 * Since 27 November 2026 the resolver reads calls too (decision record 0089): `call` is a call of a method of the
 * snapshot, also a constructor that `this(...)` and `super(...)` call, and `new` is now also a `new` of a class, which
 * calls the constructor its arguments choose, or the class where it declares none or where they choose one that every
 * exception has (Apex Recipes 213, Nebula Logger 651, NPSP 5,613, PMM 532, V4S 143, Outbound Funds 44, Coral Cloud 22,
 * EDA 2,361). A call is `confirmed` to the method that the declared type of what it is made on, its name and the types
 * of its arguments choose. It is `probable` to the method of the same signature that the class of the value has, where
 * the code gave the variable an object of a class that extends the one it declares, and to each method that a class of
 * the snapshot that extends that class runs in its place, its own or one of a class it extends: Apex Recipes has 75 of
 * these, Nebula Logger 687, NPSP 2,010, PMM 26, V4S 2, Outbound Funds 15 and EDA 2,122. A call whose arguments
 * do not tell the methods it can reach apart, most often because one is the value of a method of Salesforce or of a
 * field, whose types the resolver does not know, is `probable` to each: Nebula Logger has 58 such places, NPSP 55 and
 * PMM 7, with 118, 119 and 14 references. `field` is also a value of an enum that the code names (`Color.RED`, and
 * a value of a `when` of a `switch` on an enum): Apex Recipes 126, Nebula Logger 131, NPSP 2,562, PMM 113, V4S 26 and
 * EDA 648. EDA has 8 more of a property of an exception, which a `catch` names by its type. A constructor of NPSP hands
 * a child relationship to another with `this(...)`, which takes it as a list: the name it guessed as a relationship
 * before is a child relationship that is not followed now. `System.Database` and `System.EventBus` are read as
 * `Database` and `EventBus`: Nebula Logger has 19 more warnings of DML on records of no known object, all in the
 * class through which it does DML, and one more `dml`, a platform event that a test publishes. The other references
 * are as before: a script compared them one by one in every codebase. These counts were not checked by hand beyond 30
 * calls of NPSP drawn at random and 10 of its `probable` calls, and the 4 that the constructors of exceptions and the
 * methods a class has from the class it extends added: the fixture project and its key hold each case.
 *
 * Since 27 November 2026 the resolver reads names in texts (decision record 0090): `text` is now also a name that a
 * text of the code holds where a method of `Database` or `Search` runs it as a query or a search, where a record is
 * asked for a field by its name (`get`, `put`, `getSObject`), where the fields of an object or the objects of the org
 * are asked for one by its name, and where `Type.forName` is given a text that is not a literal. The text can be a
 * literal, a constant, a join of texts, a local, what a method of `String` makes of a text or what a method of the
 * snapshot gives. Apex Recipes has 36 of these, Nebula Logger 52 more, NPSP 1,444 more, V4S 141, Outbound Funds 2,
 * Coral Cloud 8 and EDA 496 more. PMM has none: the object of every query it builds is a text that is not known
 * within the method. A bind in the text of a query is read as the code at the call reads it, with the `via` `text`. A
 * token of a field that the fields of an object give by a known name stays a name in a text: where `get` or `put`
 * takes it, the field is read or written with the `via` `text` (5 of the references of NPSP). A value that can be
 * more than 16 texts keeps the first 15. Where a text is not known, the resolver warns with `PATH_NOT_FOLLOWED`: a
 * field whose object nothing says (Apex Recipes 2, Nebula Logger 13, NPSP 423, PMM 1, V4S 8, EDA 39), a field and an
 * object that are both not known (Apex Recipes 12, Nebula Logger 18, NPSP 241, PMM 8, V4S 28, Outbound Funds 3, EDA
 * 73), a class (Apex Recipes 11, Nebula Logger 8, NPSP 30, V4S 1, EDA 8), an object (Apex Recipes 1, NPSP 12, PMM 4,
 * EDA 6), the object of a query (Nebula Logger 7, NPSP 168, PMM 16, V4S 13, EDA 5), a whole query (Apex Recipes 2,
 * NPSP 54, PMM 1, V4S 3, EDA 2), a whole search (NPSP 2), a search known in part that could not be read as far as it
 * is known (NPSP 1) and an object a search returns (Nebula Logger 1, NPSP 1, PMM 1). Two such warnings at one place
 * are one, which keeps the names of both. The names in the texts of queries add warnings at relationships (Apex
 * Recipes 5, NPSP 4), at a child relationship the code uses as a list (Apex Recipes 1, NPSP 1) and at a subquery
 * through a child relationship nothing defines (NPSP 10), and NPSP has 9 more `RELATIONSHIP_GUESSED`. A text whose
 * parts can be put together in several ways is read in each: of these ways, some are no query, such as a `WHERE` that
 * a loop that never runs leaves without a condition, a subquery that the code puts into a query elsewhere, or an
 * `ORDER BY` that the code adds to the text of a builder, which on some of its ways ends with a `LIMIT` already (NPSP
 * 284, PMM 115, V4S 25, EDA 4). Such a text gives a `possible` reference to the object after `FROM`, where that is
 * known, and otherwise a warning only where its unknown parts are not those of a text that was read. The `TYPEOF` of
 * Nebula Logger that the paragraph of decision record 0088 names stands in a plugin, outside the folder this test
 * reads. These counts were not checked by hand beyond 30 references of NPSP and 20 of EDA drawn at random: the fixture
 * project and its key hold each case.
 *
 * Since 27 November 2026 the resolver also reads a text that a method of the snapshot is handed as a parameter
 * (decision record 0091): at each call, what the method does with the text is done again with the text of the
 * argument, and a name that the text of the call makes stands at the call. Apex Recipes has 11 more `text`, Nebula
 * Logger 4, NPSP 225, PMM 16 and EDA 41. Where a call names the field, the `possible` reference to the object that the
 * method gave went (Apex Recipes 1, Nebula Logger 1, NPSP 94, EDA 6); some came at calls that hand over a text known
 * only in part (Nebula Logger 2, NPSP 46, EDA 21). A method that only code of the snapshot calls, and only from calls
 * the resolver can tell apart, no longer warns about a text it is handed: the warning stands where a text that is not
 * known enters, at each call that hands it over. So warnings went and came: Apex Recipes 12 went and 11 came, Nebula
 * Logger 2 and 11, NPSP 102 and 107, PMM 6 and 44, V4S 21 and 25, EDA 60 and 79. Many of those that came are at a call
 * that hands over the name of a field with a record of which nothing says the object (Apex Recipes 3, NPSP 45, PMM 6,
 * V4S 24, EDA 61), and 24 of PMM at a name of an object that the code takes from its token or its describe, which is
 * not read. V4S, Outbound Funds and Coral Cloud have as many references as before. A script compared the
 * references and warnings one by one in every codebase.
 *
 * Since 27 November 2026 the resolver also reads the names that records of custom metadata types and field sets hold
 * (decision record 0092). Where code reads a field of a text type of a record of such a type, the field holds the texts
 * that the records of the snapshot give it: of the record that `getInstance` or `getAll().get` names, or of every
 * record of the type. Where code reads a field set by its name, from the map of the field sets of a describe or as
 * `fieldSets.Name`, it refers to the field set and reads each field the field set holds, where it names the field set.
 * Apex Recipes has 2 more `text`, Nebula Logger 18, NPSP 68, PMM 24 and V4S 37, and NPSP has 16 more `token`, PMM 5 and
 * V4S 12. Of them, 11 are classes that records name for `Type.forName` (Apex Recipes 2, Nebula Logger 6, NPSP 3), where
 * a warning went (Apex Recipes 1, Nebula Logger 1, NPSP 3), 5 of Nebula Logger are `possible` references at a field set
 * whose name is not known, or at every field set of the map of an object, and the others are field sets and their
 * fields, most of them in tests. 28 warnings came, each at a field set of which nothing says the object (EDA 2, Nebula
 * Logger 4, NPSP 20, PMM 2). Those of NPSP are at calls of a helper that is handed the names of the object and of the
 * field set as texts, `UTIL_Describe.listStrFromFieldSet`, which describes the object by its name. Those of EDA are in
 * two such helpers that are `global`, which keep their warnings, and the others where a method is handed a describe, a
 * token or the name of an object. No codebase names a record of custom metadata by a literal in the folders this test
 * reads. A script compared the references and warnings one by one in every codebase, and the code at each place where
 * one changed was read by hand.
 *
 * Since 27 November 2026 the analysis also reads the JavaScript and the templates of Lightning web components (decision
 * record 0094): the `via` `import`, `tag` and `attribute` are theirs, and so are 8 more `PATH_NOT_FOLLOWED` of NPSP.
 * `LIGHTNING` below counts them by origin.
 *
 * Since 1 December 2026 it reads the markup and the JavaScript of Aura components too (decision record 0095). Theirs
 * are 531 references of NPSP, 426 of EDA, 16 of Outbound Funds and 6 of PMM, with the `via` `tag`, `attribute`,
 * `merge-field` (a label in an expression) and `text` (a label, a method of the controller, a component or an event
 * in a string), and the `NAME_NOT_READ` of NPSP and EDA, where the code asks for `$Label` alone. `AURA` below counts
 * them by origin. Since 14 December 2026 an expression names static resources too, and a design an object, with the
 * `via` `target` (decision record 0195): 3 more references of NPSP.
 *
 * Since 1 December 2026 it also reads the first element of Visualforce pages (decision record 0096). Theirs are 101
 * references of NPSP, 21 of Volunteers for Salesforce, 2 of Nebula Logger and 1 each of Coral Cloud and EDA, with the
 * `via` `attribute`. `PAGES` below counts them.
 *
 * Since 1 December 2026 it also reads the address of a request of Apex and the named credentials (decision record
 * 0097). Of the 18 calls of `setEndpoint` in the folders this test reads, the one of Coral Cloud gives the reference
 * with the `via` `credential`, to the named credential of the codebase, which counts as a name in a text that was
 * built, and 7 give the 8 warnings `PATH_NOT_FOLLOWED` of an address that is not known: 1 of Apex Recipes, 1 of
 * Nebula Logger and 6 of NPSP. The other 10 begin with `https://`. Each of the 18 was read by hand. Since 31 December
 * 2026 one of the 6 is known to begin with `http`, as `toExternalForm()` gives it (decision record 0256). Each named
 * credential is a component read as XML: those of Apex Recipes and Coral Cloud are of the older kind and refer to
 * nothing.
 *
 * Since 1 December 2026 the resolver reads `SObjectType` alone as `Schema.SObjectType`, as Apex does (decision record
 * 0087). The search for missed names of work package 9 of Phase 3 found it in NPSP. NPSP has 226 more `token` and 7
 * more `text`, PMM 18 and 12, V4S 14 and 19, and EDA 2 more `token`, of standard objects: no class of EDA names a
 * custom object so. Each of the new `text` is a field of a field set that the code names through such a token, as
 * `SObjectType.Volunteer_Hours__c.FieldSets.MassEditVolunteerHours` (`metadata` of `TEXTS`, decision record 0092).
 *
 * Since 1 December 2026 a name that a class takes from the map of every object it keeps in a variable, which code fills
 * with `Schema.getGlobalDescribe()`, leaves a `PATH_NOT_FOLLOWED` where the name stands (decision record 0112). Each is
 * of the variable `gd` of a class `UTIL_Describe`: NPSP has 506, V4S 139 and EDA 279, most of them at a call that hands
 * the name to a method of the helper. At 2 places of NPSP and 2 of EDA, a warning about the object of a query whose
 * text is not known stood already, and the two are one now, with the message of the new one and the same end: so NPSP
 * has 504 more `PATH_NOT_FOLLOWED`, V4S 139 and EDA 277, each of a text. The other codebases keep no such map. A script
 * compared the warnings one by one in every codebase. The measure of the places of the search of Phase 3 is in
 * `docs/research/phase-4/describe-helpers.md`. Since decision record 0259 the map is followed, and none of these
 * warnings is left.
 *
 * Since 3 December 2026 the profiles, permission sets and permission set groups are read (decision record 0125), and
 * `permission` is what an entry of a profile or a permission set grants. In the package folders, Apex Recipes holds 9
 * permission sets and a group, which holds no set, Nebula Logger 4 permission sets, PMM 3 and Coral Cloud 3: they are
 * counted in `analysed`. The other codebases keep theirs outside the package folders. `EXPECTED_PERMISSIONS` below
 * counts every one of the whole repositories.
 *
 * Since 3 December 2026 the records that `getRecords()` of `Security.stripInaccessible` gives back are of the object of
 * the records the call was handed, also where the code does not cast them (decision record 0130). DML on them writes
 * that object where it wrote no object before: Apex Recipes has 4 more `dml` and 4 fewer `PATH_NOT_FOLLOWED`, at
 * `update as user securityDecision.getRecords()` and the like, and PMM 3 and 3, at `insert`, `update` and
 * `Database.upsert` of `ServiceDeliveryDomain`. Each of the 7 places was read by hand. `EXPECTED_SHARING` below counts
 * the keywords of sharing and the checks of access of every codebase against finding 6 of the Phase 4 plan.
 *
 * Since 9 December 2026 Apex names a custom label as `Label.Name`, `System.Label.Name`, `Label.ns.Name` and the like,
 * and a Visualforce page as `Page.Name` (decision record 0136): a reference with the `via` `token`. Nebula Logger has 3
 * more `token`, all of pages, NPSP 2,294 (2,178 of labels, 134 of them `probable`, of a namespace no file of NPSP
 * defines, and 116 of pages), PMM 39 of labels, V4S 131 (109 of labels and 22 of pages), Outbound Funds 25 and EDA
 * 1,245, both of labels. A script compared the references of every codebase one by one with those of commit `e735aac`
 * (#172), the last to change these counts: the 3,737 were added, nothing else was, none was taken away, and no
 * resolution changed. It checked each of the 3,737 against the text at its place. The sample test counts them by
 * codebase, type, tier and resolution (`FORMS_SINCE_THE_DRAW`).
 *
 * Since 10 December 2026 the applications are read (decision record 0160): each codebase holds one in its package
 * folders, Coral Cloud two, and they are counted in `analysed`. `tab` is a tab an application shows, its first tab or a
 * tab of its console (Apex Recipes 1, Nebula Logger 10, NPSP 7, PMM 7, V4S 6, Outbound Funds 4, Coral Cloud 5, EDA 6),
 * and a standard tab gives none: V4S writes its tabs in the older element `tab`. `action-override` is now also the page
 * an application assigns and the object it assigns it to (Nebula Logger 1, a home page, PMM 23 and Outbound Funds 10),
 * `utility-bar` its utility bar (Nebula Logger 1, Outbound Funds 1, Coral Cloud 2), `logo` the asset of its logo (PMM,
 * Outbound Funds and Coral Cloud 1 each) or the document of the logo of the older kind (V4S 1), and `console-field` the
 * field by which the console of Nebula Logger opens a record under another (2). A script compared the references and the
 * issues of every codebase one by one with those of commit `f809a0b` (#217): the 90 were added, the applications are
 * marked as read, and nothing else changed. The overrides of PMM and Outbound Funds, the tabs of NPSP and V4S, the
 * fields of the console and the logos were read by hand against the files.
 *
 * Since 13 December 2026 the codebases are analysed with the model of the standard objects, as a snapshot of a
 * repository is (decision record 0187). `pnpm run corpora:model counts` compared the references of every codebase one by
 * one with those of the analysis without it: of Apex alone, 19,329 went from `probable` to `confirmed` with the same
 * target, 14 changed their targets, 1,489 were added, none was taken away, and no other reader moved (decision record
 * 0188, `docs/research/gate/model-moves.md`). The added ones are of objects only the model knows, such as `AsyncApexJob`
 * and `PermissionSet`, of their fields, and of the fields behind relationships the model says where they lead, such as
 * `ApexClass` of a job; 157 `PATH_NOT_FOLLOWED` went with them. `call` lost 10, as the types of the objects tell
 * overloads apart: 5 calls of Nebula Logger and 5 of NPSP that were `probable` to two methods are `confirmed` to one.
 * The 14 were read by hand, and 50 of the changed and added ones, drawn with a fixed seed.
 *
 * Since 31 December 2026 a record that a method takes for any object is of the object that a call gives it, and a list of
 * `SObject` holds the records of what the code puts in it (decision record 0257). That gives 3,218 more references with
 * the `via` `text` or `dml`, most of them at the calls of a helper, such as one that copies an address: 1,601 of NPSP, 633
 * of EDA, 413 of Apex Recipes, 259 of Nebula Logger, 199 of V4S, 89 of PMM and 24 of Outbound Funds. More of the
 * `PATH_NOT_FOLLOWED` of NPSP and EDA are of the variable `gd` of `UTIL_Describe` than before, as a call now knows more of
 * the names that the helpers take out of it.
 *
 * Since 31 December 2026 a variable of a class holds the texts, records, tokens, maps and records of custom metadata that
 * the code gives it (decision record 0259). That gives 8,826 more references, 7,707 of them in NPSP, 579 in EDA, 388 in
 * V4S, 84 in PMM, 49 in Nebula Logger, 15 in Apex Recipes and 4 in Outbound Funds, and takes 163 away. The
 * `PATH_NOT_FOLLOWED` of all codebases together fall from 3,397 to 1,895. The record says what was read of them by hand, and which are wrong.
 *
 * Since 1 January 2027 a member reads an object that it makes with what it gives that object, and what one record of
 * custom metadata gives an object stays together (decision record 0261). That takes 131 references away, most of them
 * fields that record 0259 read on the object of another use, and gives 178, each read beside its code: 58 more with the
 * `via` `text` in NPSP and one more with `credential` in Apex Recipes, 8 fewer with `text` in EDA, 3 in PMM and one in
 * Nebula Logger. The `PATH_NOT_FOLLOWED` of NPSP fall from 1,352 to 1,347 and its guessed relationships from 330 to 326,
 * and the `PATH_NOT_FOLLOWED` of PMM rise from 37 to 44, as the record says.
 *
 * Since 2 January 2027 a class that uses what its object holds is read again at each use of it, with what that use gives
 * (decision record 0263). That takes 466 references away, most of them pairs of no use that a class of NPSP named for all
 * of them, and gives 671, at the members that use such a class. The `PATH_NOT_FOLLOWED` of NPSP fall from 1,347 to 1,328,
 * its guessed relationships from 326 to 322 and the `PATH_NOT_FOLLOWED` of EDA from 238 to 228; those of PMM rise from 44
 * to 45. What was read of them by hand is in `docs/research/gate/reference-sample.md`.
 */
interface Expected {
  readonly components: number;
  readonly analysed: number;
  readonly withFormula: number;
  readonly references: Readonly<Record<string, number>>;
  readonly issues: Readonly<Record<string, number>>;
}
const EXPECTED: Readonly<Record<string, Expected>> = {
  'apex-recipes': {
    components: 1195,
    analysed: 76,
    withFormula: 1,
    references: {
      call: 920,
      'controlling-field': 1,
      // The named credential that `RestClient` keeps in a variable (decision record 0259), at each use the one that
      // the member gives the client it makes (decision record 0261).
      credential: 14,
      declaration: 14,
      dml: 215,
      field: 1197,
      // Each static resource a module imports, and the DataWeave resource of each `new` (decision record 0183).
      import: 8,
      'listed-field': 91,
      lookup: 8,
      new: 408,
      object: 2,
      permission: 148,
      'record-of': 11,
      'related-list': 3,
      soql: 420,
      sosl: 16,
      tab: 1,
      tag: 7,
      text: 402,
      token: 20,
      type: 1069,
      value: 12,
    },
    issues: { PATH_NOT_FOLLOWED: 27 },
  },
  'nebula-logger': {
    components: 3979,
    analysed: 698,
    withFormula: 142,
    references: {
      action: 3,
      'action-override': 11,
      attribute: 2,
      button: 1,
      call: 13_766,
      'console-field': 2,
      'controlling-field': 3,
      // The class that gives the values of a property of `relatedLogEntries` (decision record 0183).
      datasource: 1,
      declaration: 45,
      'display-field': 4,
      dml: 245,
      field: 11_664,
      filter: 7,
      formula: 387,
      import: 40,
      'listed-field': 454,
      lookup: 17,
      new: 1302,
      permission: 364,
      'record-of': 55,
      'related-list': 6,
      'related-record': 2,
      soql: 1444,
      sort: 5,
      summary: 16,
      tab: 10,
      tag: 10,
      target: 2,
      text: 275,
      // Three of them name the sharing reason `Log__c.LoggedByUser__c` (decision record 0183).
      token: 1051,
      type: 4149,
      'utility-bar': 1,
      value: 6,
      'value-set': 2,
    },
    issues: { PATH_NOT_FOLLOWED: 61 },
  },
  npsp: {
    components: 29_761,
    analysed: 1112,
    withFormula: 176,
    references: {
      action: 52,
      'action-override': 12,
      assignment: 19,
      // 45 are a page that a Visualforce page includes or takes as its template (decision record 0208).
      attribute: 217,
      button: 39,
      call: 35_610,
      'controlling-field': 5,
      declaration: 407,
      'display-field': 2,
      dml: 3526,
      field: 60_084,
      filter: 11,
      formula: 70,
      import: 1672,
      'listed-field': 3385,
      lookup: 77,
      // Two name a static resource in an expression of an Aura component (decision record 0195), 52 a static resource
      // and two a page in an expression of a Visualforce page or component (decision record 0205), and 844 a label in
      // such an expression (decision record 0208).
      'merge-field': 1148,
      new: 9042,
      object: 16,
      'record-of': 193,
      'related-list': 41,
      'related-record': 9,
      soql: 10_241,
      sort: 5,
      sosl: 2,
      // The bundle of the tokens that a style sheet of an Aura component uses (decision record 0199).
      style: 1,
      summary: 4,
      tab: 7,
      // 316 are a Visualforce component that a page or a component holds (decision record 0205).
      tag: 538,
      // One is an object of the design of an Aura component (decision record 0195).
      target: 6,
      template: 2,
      // 23 are an Aura application or a Lightning component that a page starts with Lightning Out (decision record
      // 0209).
      text: 11_361,
      token: 6368,
      type: 26_265,
      value: 318,
      'value-set': 2,
    },
    // One `NAME_NOT_READ` is a component that a page creates with Lightning Out by a variable (decision record 0209),
    // and three are custom buttons of a related list of Salesforce in a page layout (decision record 0228). Five
    // `PATH_NOT_FOLLOWED` are columns of an account in the related list of an object whose own fields lead to a
    // contact and to an opportunity only: the layout shows the account through two steps, which are not followed.
    issues: { NAME_NOT_READ: 5, PATH_NOT_FOLLOWED: 1328, RELATIONSHIP_GUESSED: 322 },
  },
  // Added on 17 November 2026, with the codebase.
  pmm: {
    components: 3119,
    analysed: 199,
    withFormula: 44,
    references: {
      action: 22,
      'action-override': 26,
      assignment: 16,
      call: 2672,
      'controlling-field': 1,
      // The class that gives the values of a property of a component (decision record 0183).
      datasource: 1,
      declaration: 19,
      dml: 89,
      field: 4192,
      filter: 4,
      formula: 133,
      import: 321,
      join: 1,
      'listed-field': 858,
      logo: 1,
      lookup: 26,
      'merge-field': 1,
      new: 720,
      object: 14,
      permission: 338,
      'record-of': 27,
      'related-list': 17,
      'related-record': 1,
      soql: 759,
      sort: 8,
      sosl: 4,
      tab: 7,
      tag: 66,
      target: 1,
      text: 266,
      token: 946,
      type: 1824,
      value: 25,
    },
    issues: { FORMULA_NOT_READ: 1, NAME_NOT_READ: 4, PATH_NOT_FOLLOWED: 45 },
  },
  // Added on 25 November 2026, with the codebases.
  'volunteers-for-salesforce': {
    components: 1534,
    analysed: 202,
    withFormula: 35,
    references: {
      action: 10,
      'action-override': 2,
      assignment: 2,
      // Three are a page that a Visualforce page includes (decision record 0208).
      attribute: 28,
      button: 14,
      call: 1239,
      declaration: 9,
      'display-field': 7,
      dml: 341,
      field: 3669,
      filter: 11,
      formula: 43,
      join: 6,
      'listed-field': 907,
      logo: 1,
      lookup: 10,
      // 51 name a static resource and nine a page in an expression of a Visualforce page or component (decision record
      // 0205), and 170 a label in such an expression (decision record 0208).
      'merge-field': 634,
      new: 396,
      object: 4,
      'related-list': 8,
      'related-record': 1,
      soql: 1219,
      sort: 3,
      summary: 24,
      tab: 6,
      // A Visualforce component that a page or a component holds (decision record 0205).
      tag: 14,
      template: 13,
      text: 751,
      token: 322,
      type: 1022,
    },
    issues: { PATH_NOT_FOLLOWED: 159 },
  },
  'outbound-funds': {
    components: 841,
    analysed: 79,
    withFormula: 3,
    references: {
      action: 13,
      'action-override': 13,
      assignment: 3,
      attribute: 1,
      call: 304,
      declaration: 3,
      dml: 33,
      field: 302,
      filter: 3,
      formula: 3,
      join: 4,
      'listed-field': 308,
      logo: 1,
      lookup: 15,
      'merge-field': 12,
      new: 74,
      object: 6,
      'related-list': 8,
      soql: 90,
      sort: 3,
      summary: 6,
      tab: 4,
      tag: 1,
      text: 18,
      token: 161,
      type: 282,
      'utility-bar': 1,
    },
    issues: { PATH_NOT_FOLLOWED: 6 },
  },
  // Added on 25 November 2026, for the check by hand of Phase 2.
  'coral-cloud': {
    components: 444,
    analysed: 83,
    withFormula: 23,
    references: {
      // The second is the prompt template of an action (record 0164).
      action: 10,
      'action-override': 5,
      assignment: 10,
      attribute: 8,
      call: 39,
      credential: 1,
      dml: 27,
      field: 234,
      filter: 11,
      formula: 42,
      import: 18,
      'listed-field': 117,
      logo: 1,
      lookup: 6,
      new: 45,
      object: 19,
      output: 12,
      override: 1,
      path: 4,
      permission: 173,
      record: 1,
      'related-list': 6,
      'related-record': 7,
      // The three components that the rules of one style sheet are of (decision record 0225).
      selector: 3,
      soql: 109,
      sort: 1,
      summary: 6,
      tab: 5,
      tag: 7,
      target: 5,
      // `Type__c` of the filter of `ExperienceController.getExperiences` is read by two queries, one of them
      // `WITH USER_MODE`: each keeps its reference (decision record 0130).
      text: 9,
      token: 17,
      type: 175,
      'utility-bar': 2,
    },
    issues: {},
  },
  eda: {
    components: 11_868,
    analysed: 530,
    withFormula: 90,
    references: {
      'action-override': 10,
      attribute: 62,
      call: 12_705,
      declaration: 380,
      'display-field': 2,
      dml: 2314,
      field: 20_566,
      formula: 76,
      import: 401,
      'listed-field': 689,
      lookup: 69,
      // One is a label in an expression of a Visualforce page (decision record 0208).
      'merge-field': 188,
      new: 4088,
      'record-of': 2,
      'related-list': 38,
      'related-record': 6,
      soql: 5692,
      sort: 1,
      tab: 6,
      tag: 145,
      // Two are an Aura application and an Aura component that a page starts with Lightning Out (decision record 0209).
      text: 1898,
      token: 1757,
      type: 12_949,
    },
    issues: { NAME_NOT_READ: 1, PATH_NOT_FOLLOWED: 228 },
  },
};

/**
 * The elements of flows with a formula, which the analysis counts and the search for formulas below does not: it
 * searches no file of a flow. Coral Cloud keeps its flows in its package folders, with two formulas in one flow.
 */
const FLOW_FORMULAS: Readonly<Record<string, number>> = { 'coral-cloud': 2 };

/** The files the reader of formulas failed on, of the codebases where it failed on one. */
const FAILED_FORMULAS: Readonly<Record<string, number>> = { pmm: 1 };

/**
 * The formulas of quick actions beyond one per action, which the search for formulas below counts and the analysis
 * does not: 6 quick actions of PMM hold 11 formulas.
 */
const MORE_TEXTS: Readonly<Record<string, number>> = { pmm: 5 };

/**
 * The formulas in which the reader of formulas finds other names than the simple scan: the formula of a quick action
 * of PMM, which holds a token of its build tool and is not read.
 */
const SCAN_DIFFERS: Readonly<Record<string, readonly string[]>> = {
  pmm: [
    'force-app/main/default/quickActions/ProgramEngagement__c.CreateServiceDelivery.quickAction-meta.xml: %%%NAMESPACED_ORG%%%ProgramEngagement__c.%%%NAMESPACED_ORG%%%Contact__c',
  ],
};

/**
 * What the reader of flows gave on 23 November 2026, and for Coral Cloud on 25 November 2026. Every flow of it was
 * checked by hand on 25 November 2026, in work package 9 of the Phase 2 plan: `extraction-corpora-checked.test.ts`
 * holds that check. The numbers say that every flow is read, and how much of it is not known.
 *
 * - `flows`, `elements`: the components. `processes`: the flows of them that the Process Builder made.
 * - `references`: the references of flows and of their elements, by whether their target was found. A target
 *   that is `external` is a standard object, a standard field or an Apex class: the folders hold no file for the
 *   first two, and a class is not a component the model of objects knows.
 * - `issues`: the issues about a flow or an element, by their code. None is an error.
 *
 * The process of Nebula Logger was read beside its file: the object it starts on, the two fields its decisions
 * read, the two it sets, its two Apex actions and its subflow are found, and the file names nothing else.
 *
 * The two flows of PMM are processes, and hold `%%%NAMESPACE%%%` before every name of the package: a token that
 * the build tool of that project replaces before it deploys. Such a value is no name, so the reader says that it
 * is not read, and a path from the record of the process is not followed. Nothing of the two is found, and
 * every name of them has a warning, but the 10 that are `Id`. Reading the token as an empty prefix is not built.
 *
 * Since 26 November 2026 (decision record 0082), six actions of Nebula Logger refer to the object they give their
 * generic Apex class (`dataTypeMappings`): three to `Account`, of which the codebase holds a file, two to `User` and
 * one to `Organization`, which are `external`. A flow of Coral Cloud refers to the flow of a package that it
 * overrides (`overriddenFlow`), which is `external`. The field `Id` at the end of a path that is not followed gives
 * no warning any more: 10 of PMM.
 *
 * Since 14 December 2026 (decision record 0196), a record variable refers to the object it declares: 1 of Apex
 * Recipes, 5 of Nebula Logger and 7 of Coral Cloud, each to an object of which the codebase holds a file, and the 4 of
 * PMM give a warning for the token before their object.
 */
interface ExpectedFlows {
  readonly flows: number;
  readonly processes: number;
  readonly elements: number;
  readonly references: Readonly<Record<string, number>>;
  readonly issues: Readonly<Record<string, number>>;
}
const EXPECTED_FLOWS: Readonly<Record<string, ExpectedFlows>> = {
  'apex-recipes': { flows: 1, processes: 0, elements: 3, references: { resolved: 2 }, issues: {} },
  'coral-cloud': { flows: 10, processes: 0, elements: 85, references: { external: 20, resolved: 38 }, issues: {} },
  'nebula-logger': {
    flows: 10,
    processes: 1,
    elements: 42,
    references: { external: 19, resolved: 24 },
    issues: {},
  },
  pmm: {
    flows: 2,
    processes: 2,
    elements: 21,
    references: {},
    issues: { NAME_NOT_READ: 82, PATH_NOT_FOLLOWED: 14 },
  },
};

/**
 * The folders of a codebase that hold its records of custom metadata types, with the package folders the records
 * need for their types. The plan of Phase 2 counts 335 records: every file of a record in the four codebases of
 * Phase 1. EDA adds four, and the other three codebases have none. Nebula Logger keeps records in its tests and
 * plugins as well, PMM four in the settings of a developer org, and EDA two in two such folders.
 */
const RECORD_FOLDERS: Readonly<Record<string, readonly string[]>> = {
  'apex-recipes': ['force-app'],
  'nebula-logger': [
    'nebula-logger/core',
    'nebula-logger/extra-tests',
    'nebula-logger/managed-package',
    'nebula-logger/plugins',
  ],
  npsp: ['force-app'],
  pmm: ['force-app', 'unpackaged/config/cmdts'],
  eda: ['force-app', 'unpackaged/config/settings_product', 'unpackaged/config/release_gating'],
};

/**
 * What the analysis gave for the records on 23 November 2026, and for those of EDA on 25 November 2026.
 *
 * - `files`: the files of records, 335 in the four codebases of Phase 1 and 4 in EDA. `records`: the components.
 *   Seven records of Nebula Logger stand in two folders of its tests, as the same file, and the file whose path
 *   sorts first is read (decision record 0214: until then both were, and their references counted twice).
 * - `references`: the references of the records, by how the record names the target and whether it was found. A
 *   field that a record gives no value is no reference: Nebula Logger has 136 such values and NPSP 139, all nil.
 * - `issues`: the issues about a record, by their code.
 *
 * Only the four records of PMM in `unpackaged/config/cmdts`, and the two of EDA in `unpackaged/config`, are not found
 * whole. Their type is named with `___NAMESPACE___`, and their fields with `%%%NAMESPACE%%%`: tokens that the build
 * tool of those projects replaces before it deploys. No file defines a type of that name, and the snapshot holds a
 * part of it, the record, so the type is `external`, as the type of any record is that no file defines. The
 * analysis says of each field that it is not read: one field in each record of PMM, and four in each of EDA, whose
 * fifth field has an empty value, which is no value. No value of a text field gives a reference at the tier
 * `probable`: decision record 0065 reads values of each codebase of Phase 1 by hand and says why, and the note of
 * work package 9 those of EDA.
 */
interface ExpectedRecords {
  readonly files: number;
  readonly records: number;
  readonly references: Readonly<Record<string, number>>;
  readonly issues: Readonly<Record<string, number>>;
}
const EXPECTED_RECORDS: Readonly<Record<string, ExpectedRecords>> = {
  'apex-recipes': {
    files: 11,
    records: 11,
    references: { 'listed-field resolved': 19, 'record-of resolved': 11, 'value resolved': 12 },
    issues: {},
  },
  'nebula-logger': {
    files: 100,
    records: 93,
    references: { 'listed-field resolved': 283, 'record-of resolved': 93, 'value resolved': 38 },
    issues: {},
  },
  npsp: {
    files: 193,
    records: 193,
    references: { 'listed-field resolved': 1258, 'record-of resolved': 193, 'value resolved': 318 },
    issues: {},
  },
  pmm: {
    files: 31,
    records: 31,
    references: {
      'listed-field resolved': 40,
      'record-of external': 4,
      'record-of resolved': 27,
      'value resolved': 25,
    },
    issues: { NAME_NOT_READ: 4 },
  },
  eda: {
    files: 4,
    records: 4,
    references: { 'listed-field resolved': 10, 'record-of external': 2, 'record-of resolved': 2 },
    issues: { NAME_NOT_READ: 8 },
  },
};

/**
 * The Lightning web components of each codebase (decision record 0094): the bundles, those whose JavaScript and whose
 * templates were read, their references by origin, kind, type of the target, resolution and tier, and their issues.
 * Every module a component imports is of a form the reader knows, and so is every tag of a component of the project.
 * Only 2 calls are `probable`: NPSP imports a method of `BDI_ManageAdvancedMappingCtrl` that has two overloads, both
 * `@AuraEnabled`. A component can import only such a method, so where only one of the overloads of a name is (2
 * imports of NPSP), the call is `confirmed` to that one. An `external` field is a standard field, or a field of an
 * object of a package that the codebase holds no file of, and an `external` object a standard one. The 8 warnings of
 * NPSP are paths across a relationship of a field of such a package (`npe03__Contact__r.FirstName`). Volunteers for
 * Salesforce has no Lightning web component in the folders this test reads, and the one of Outbound Funds names
 * nothing. A bundle that is a module of code only has no template (Apex Recipes 1, Nebula Logger 1, NPSP 18, PMM 4,
 * Coral Cloud 1). PMM holds a folder `lwc/__tests__` of mocks for its tests, which the Salesforce library takes for a
 * bundle, and of which nothing is read. Since 12 December 2026 a component refers to each static resource it imports,
 * as many as a search of the modules for `@salesforce/resourceUrl/` finds, and to the class of the data source of a
 * property, of which Nebula Logger and PMM have one each (decision record 0183). 15 references of NPSP, 22 of Coral Cloud and 10 each of EDA, PMM and Nebula
 * Logger, drawn at random, were checked by hand against their code.
 */
interface ExpectedLightning {
  readonly bundles: number;
  readonly scripts: number;
  readonly templates: number;
  readonly references: Readonly<Record<string, number>>;
  readonly issues: Readonly<Record<string, number>>;
}
const NO_LIGHTNING: ExpectedLightning = { bundles: 0, scripts: 0, templates: 0, references: {}, issues: {} };
const LIGHTNING: Readonly<Record<string, ExpectedLightning>> = {
  'apex-recipes': {
    bundles: 7,
    scripts: 7,
    templates: 6,
    references: {
      'parser:javascript calls ApexClass resolved confirmed': 3,
      'parser:javascript references LightningComponentBundle resolved confirmed': 1,
      'parser:javascript references StaticResource resolved confirmed': 4,
      'parser:markup references LightningComponentBundle resolved confirmed': 7,
    },
    issues: {},
  },
  'coral-cloud': {
    bundles: 15,
    scripts: 15,
    templates: 14,
    references: {
      'parser:javascript calls ApexClass resolved confirmed': 6,
      'parser:javascript references CustomField external confirmed': 4,
      'parser:javascript references CustomField resolved confirmed': 6,
      // One import of a module, and the three components that the selectors of one style sheet name (decision record
      // 0225), each of which the template of the same bundle holds as a tag too.
      'parser:javascript references LightningComponentBundle resolved confirmed': 4,
      'parser:javascript references StaticResource resolved confirmed': 1,
      'parser:markup references CustomField external probable': 2,
      'parser:markup references CustomField resolved probable': 4,
      'parser:markup references CustomObject resolved probable': 1,
      'parser:markup references LightningComponentBundle resolved confirmed': 7,
      // The objects of the targets of the files of metadata (decision record 0191).
      'parser:xml references CustomObject resolved confirmed': 5,
    },
    issues: {},
  },
  eda: {
    bundles: 46,
    scripts: 46,
    templates: 46,
    references: {
      'parser:javascript calls ApexClass resolved confirmed': 55,
      'parser:javascript references CustomField resolved confirmed': 4,
      'parser:javascript references CustomLabel resolved confirmed': 342,
      'parser:markup references LightningComponentBundle resolved confirmed': 86,
    },
    issues: {},
  },
  'nebula-logger': {
    bundles: 11,
    scripts: 11,
    templates: 10,
    references: {
      'parser:javascript calls ApexClass resolved confirmed': 24,
      'parser:javascript references CustomField resolved confirmed': 14,
      'parser:javascript references CustomObject resolved confirmed': 1,
      'parser:javascript references StaticResource resolved confirmed': 1,
      'parser:markup references LightningComponentBundle resolved confirmed': 10,
      'parser:xml references ApexClass resolved confirmed': 1,
      'parser:xml references CustomObject resolved confirmed': 2,
    },
    issues: {},
  },
  npsp: {
    bundles: 122,
    scripts: 122,
    templates: 104,
    references: {
      'parser:javascript calls ApexClass resolved confirmed': 110,
      'parser:javascript calls ApexClass resolved probable': 2,
      'parser:javascript references CustomField external confirmed': 88,
      'parser:javascript references CustomField resolved confirmed': 311,
      'parser:javascript references CustomLabel resolved confirmed': 895,
      'parser:javascript references CustomObject external confirmed': 26,
      'parser:javascript references CustomObject resolved confirmed': 28,
      'parser:javascript references LightningComponentBundle resolved confirmed': 205,
      'parser:javascript references StaticResource resolved confirmed': 7,
      'parser:markup references CustomObject external probable': 4,
      'parser:markup references LightningComponentBundle resolved confirmed': 151,
      'parser:xml references CustomObject external confirmed': 5,
    },
    issues: { PATH_NOT_FOLLOWED: 8 },
  },
  'outbound-funds': { bundles: 1, scripts: 1, templates: 1, references: {}, issues: {} },
  pmm: {
    bundles: 37,
    scripts: 36,
    templates: 32,
    references: {
      'parser:javascript calls ApexClass resolved confirmed': 35,
      'parser:javascript references CustomField external confirmed': 6,
      'parser:javascript references CustomField resolved confirmed': 57,
      'parser:javascript references CustomLabel resolved confirmed': 181,
      'parser:javascript references CustomObject external confirmed': 3,
      'parser:javascript references CustomObject resolved confirmed': 11,
      'parser:javascript references LightningComponentBundle resolved confirmed': 23,
      'parser:javascript references StaticResource resolved confirmed': 5,
      'parser:markup references LightningComponentBundle resolved confirmed': 61,
      'parser:xml references ApexClass resolved confirmed': 1,
      'parser:xml references CustomObject resolved confirmed': 1,
    },
    issues: {},
  },
};

/**
 * The Aura components of each codebase (decision record 0095), measured on 1 December 2026: the bundles, those of
 * which a file of JavaScript and a file of markup were read, their references by origin, kind, type of the target,
 * resolution and tier, and their issues. A bundle is a component, an application, an event or an interface, and one
 * of NPSP holds only tokens, of which nothing is read. Every tag, every interface and every event is of the project or
 * of a namespace of Salesforce, and each of the project is one the codebase defines: an Aura component, or a
 * Lightning web component for a tag and for what `aura:dependency` names. A call is of a string `c.name` that names
 * an `@AuraEnabled` method of the controller of the component or of a component it extends, as 5 components of EDA
 * do. The 6 strings that name none are actions of the JavaScript that `addHandler` takes, in the component
 * `autocomplete` of NPSP and of EDA, which has no controller. A string `c:name` or `e.c:name` of the JavaScript names
 * a component or an event (21 of NPSP, 14 of EDA, each one the codebase defines). An `external` label is one of a
 * package that NPSP builds on (`$Label.npo02.Name`). The 2 warnings are of `$A.get('$Label')`, which gives every
 * label, for a name that the code builds. A script that searched the files for `$Label.`, `<c:` and `c:` in an
 * attribute, outside comments, found as many as there are references of the markup, in each file.
 * Apex Recipes, Nebula Logger, Volunteers for Salesforce and Coral Cloud hold no Aura component in the folders this
 * test reads. These references were not checked by hand one by one.
 *
 * Since 14 December 2026 the static resources of expressions, the class of a data source and the objects of a design
 * and the labels of comments are read too (decision record 0195). Of them NPSP alone holds any: the two static
 * resources of one expression of `HH_Canvas` and the object of the design of `GE_GiftEntryForm`, which were read by
 * hand and are defined by the codebase. A search of every file of the Aura components of the codebases for
 * `$Resource`, `sfdc:object`, `datasource` and a label in a comment found no other.
 *
 * Since 14 December 2026 a style sheet is read for the tokens it uses (decision record 0199). Of the style sheets of the
 * Aura components of the codebases, one of NPSP alone uses a token, that of `HH_AddressMgr`, which refers to the bundle
 * `defaultTokens` of NPSP. A search of every style sheet of the Aura components of the codebases for `token(` and `t(`
 * found no other.
 */
interface ExpectedAura {
  readonly bundles: number;
  readonly scripts: number;
  readonly markup: number;
  readonly references: Readonly<Record<string, number>>;
  readonly issues: Readonly<Record<string, number>>;
}
const NO_AURA: ExpectedAura = { bundles: 0, scripts: 0, markup: 0, references: {}, issues: {} };
const AURA: Readonly<Record<string, ExpectedAura>> = {
  eda: {
    bundles: 45,
    scripts: 35,
    markup: 45,
    references: {
      'parser:javascript calls ApexClass resolved probable': 27,
      'parser:javascript references AuraDefinitionBundle resolved probable': 14,
      'parser:javascript references CustomLabel resolved probable': 78,
      'parser:markup references ApexClass resolved confirmed': 5,
      'parser:markup references AuraDefinitionBundle resolved confirmed': 102,
      'parser:markup references CustomLabel resolved confirmed': 187,
      'parser:markup references CustomObject resolved confirmed': 3,
      'parser:markup references LightningComponentBundle resolved confirmed': 10,
    },
    issues: { NAME_NOT_READ: 1 },
  },
  npsp: {
    bundles: 54,
    scripts: 32,
    markup: 53,
    references: {
      'parser:javascript calls ApexClass resolved probable': 54,
      // One is the bundle of the tokens a style sheet uses (decision record 0199).
      'parser:javascript references AuraDefinitionBundle resolved confirmed': 1,
      'parser:javascript references AuraDefinitionBundle resolved probable': 19,
      'parser:javascript references CustomLabel external probable': 1,
      'parser:javascript references CustomLabel resolved probable': 87,
      'parser:javascript references LightningComponentBundle resolved probable': 2,
      'parser:markup references ApexClass resolved confirmed': 13,
      'parser:markup references AuraDefinitionBundle resolved confirmed': 77,
      'parser:markup references CustomLabel external confirmed': 18,
      'parser:markup references CustomLabel resolved confirmed': 222,
      // One is the object of a design (decision record 0195).
      'parser:markup references CustomObject resolved confirmed': 2,
      'parser:markup references LightningComponentBundle resolved confirmed': 37,
      'parser:markup references StaticResource resolved confirmed': 2,
    },
    issues: { NAME_NOT_READ: 1 },
  },
  'outbound-funds': {
    bundles: 1,
    scripts: 1,
    markup: 1,
    references: {
      'parser:javascript calls ApexClass resolved probable': 2,
      'parser:markup references ApexClass resolved confirmed': 1,
      'parser:markup references CustomLabel resolved confirmed': 12,
      'parser:markup references LightningComponentBundle resolved confirmed': 1,
    },
    issues: {},
  },
  pmm: {
    bundles: 6,
    scripts: 5,
    markup: 6,
    references: {
      'parser:markup references CustomLabel resolved confirmed': 1,
      'parser:markup references LightningComponentBundle resolved confirmed': 5,
    },
    issues: {},
  },
};

/**
 * What the Visualforce pages of the package folders name in their first element, read on 1 December 2026 (decision
 * record 0096): the class of `controller`, each class of `extensions` and the object of `standardController`. Every
 * page starts with `apex:page`, every file is read to its end, and no name is of a form that is not known. Every class
 * is one the codebase defines. Since 15 December 2026 the rest of a page is read for the Visualforce components it
 * holds and the static resources and pages of its expressions (decision record 0205), and since 16 December 2026 for
 * the labels of its expressions and the pages it includes (decision record 0208): each is one the codebase defines, but
 * the labels of the packages NPSP builds on, `external`, and one label in a comment of a page of Volunteers for
 * Salesforce, which the codebase does not define, and a script found the same at the place of each. None of them stands
 * in a string, and none but that label in a comment. Since 16 December 2026 the scripts of a page are read for the Aura
 * application that `$Lightning.use` starts and the component that `$Lightning.createComponent` creates (decision record
 * 0209): 26 calls of NPSP and EDA. Each builds the namespace, so that each reference is `probable`, and names an
 * application or a component the codebase defines, but one call of NPSP, which names its component by a variable and
 * is the warning `NAME_NOT_READ`. A regular expression over the package folders found the same calls and names, and a
 * script found each name at its place. An `external` object is one every org has (`Account`, `Contact`,
 * `Opportunity`, `Campaign` and `Lead`, 14 references of NPSP) or one of a package that NPSP builds on
 * (`npe03__Recurring_Donation__c` and `npo02__Household__c`, 3 references). Three pages name none of the three: two of
 * NPSP and one of Volunteers for Salesforce. A script that searched the first tag of each file for the three attributes
 * found the same names as the references of the analysis, in each of the 103 files. Apex Recipes, PMM and Outbound
 * Funds hold no page.
 */
interface ExpectedPages {
  readonly pages: number;
  readonly references: Readonly<Record<string, number>>;
  readonly issues?: Readonly<Record<string, number>>;
}
const NO_PAGES: ExpectedPages = { pages: 0, references: {} };

/**
 * What the Visualforce components of the package folders name in their first element, `apex:component`, read on 14
 * December 2026 (decision record 0198): the class of `controller`. No component has `extensions`, every file starts
 * with `apex:component` after its comments, and every class is one the codebase defines. A script that searched the
 * first tag of each file for the two attributes found 10 controllers in the 19 components of NPSP and 4 in the 6 of
 * Volunteers for Salesforce, the same as the references of the analysis. No other codebase holds a component. The
 * components they hold and the static resources and the labels of their expressions are read as of a page (decision
 * records 0205 and 0208).
 */
const COMPONENTS: Readonly<Record<string, ExpectedPages>> = {
  npsp: {
    pages: 19,
    references: {
      'parser:markup references ApexClass resolved confirmed': 10,
      'parser:markup references ApexComponent resolved confirmed': 22,
      'parser:markup references CustomLabel resolved confirmed': 63,
      'parser:markup references StaticResource resolved confirmed': 12,
    },
  },
  'volunteers-for-salesforce': {
    pages: 6,
    references: {
      'parser:markup references ApexClass resolved confirmed': 4,
      'parser:markup references CustomLabel resolved confirmed': 12,
      'parser:markup references StaticResource resolved confirmed': 5,
    },
  },
};
const PAGES: Readonly<Record<string, ExpectedPages>> = {
  'coral-cloud': { pages: 1, references: { 'parser:markup references ApexClass resolved confirmed': 1 } },
  eda: {
    pages: 1,
    references: {
      'parser:markup references ApexClass resolved confirmed': 1,
      'parser:markup references AuraDefinitionBundle resolved probable': 2,
      'parser:markup references CustomLabel resolved confirmed': 1,
    },
  },
  'nebula-logger': {
    pages: 1,
    references: {
      'parser:markup references ApexClass resolved confirmed': 1,
      'parser:markup references CustomObject resolved confirmed': 1,
    },
  },
  npsp: {
    pages: 79,
    references: {
      'parser:markup references ApexClass resolved confirmed': 76,
      'parser:markup references ApexComponent resolved confirmed': 294,
      'parser:markup references ApexPage resolved confirmed': 47,
      'parser:markup references AuraDefinitionBundle resolved probable': 15,
      'parser:markup references CustomLabel external confirmed': 15,
      'parser:markup references CustomLabel resolved confirmed': 766,
      'parser:markup references CustomObject external confirmed': 17,
      'parser:markup references CustomObject resolved confirmed': 8,
      'parser:markup references LightningComponentBundle resolved probable': 8,
      'parser:markup references StaticResource resolved confirmed': 40,
    },
    issues: { NAME_NOT_READ: 1 },
  },
  'volunteers-for-salesforce': {
    pages: 21,
    references: {
      'parser:markup references ApexClass resolved confirmed': 20,
      'parser:markup references ApexComponent resolved confirmed': 14,
      'parser:markup references ApexPage resolved confirmed': 12,
      'parser:markup references CustomLabel resolved confirmed': 157,
      'parser:markup references CustomLabel unresolved confirmed': 1,
      'parser:markup references CustomObject resolved confirmed': 1,
      'parser:markup references StaticResource resolved confirmed': 46,
    },
  },
};

const counted = (values: readonly string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort());
};

/**
 * The classes and triggers of the package folders, parsed by the reader of Apex on 26 November 2026: every one of
 * them parses. These are the counts of finding 7 of the Phase 3 plan. Outside the package folders, 13 files of
 * Apex do not parse, and a snapshot does not read them: 8 scripts of anonymous Apex that declare no class (4 of
 * NPSP, one of them under `datasets`, 1 of V4S and 3 of EDA), and 5 classes of EDA under `unpackaged` that hold the
 * token `%%%NAMESPACE_DOT%%%`, which the build tool of that project replaces before it deploys.
 */
const APEX_FILES: Readonly<Record<string, { readonly classes: number; readonly triggers: number }>> = {
  'apex-recipes': { classes: 139, triggers: 3 },
  'coral-cloud': { classes: 26, triggers: 0 },
  eda: { classes: 601, triggers: 37 },
  'nebula-logger': { classes: 87, triggers: 6 },
  npsp: { classes: 1035, triggers: 26 },
  'outbound-funds': { classes: 8, triggers: 0 },
  pmm: { classes: 107, triggers: 2 },
  'volunteers-for-salesforce': { classes: 71, triggers: 7 },
};

/**
 * The names in the texts of Apex by the step of decision record 0012 that found them, and the places where a part of a
 * text is not known (decision record 0093), measured on 27 November 2026. `written` is a name of a text that is one
 * literal of the member, also through a local, `metadata` a name that a field of a record of custom metadata or a field
 * set holds, and `built` any other: a text the code joins, a constant, what a method gives back or a text a call hands
 * a method. A `possible` reference stands where a part of a text is not known, and is counted apart. The four add up to
 * the `text` of `EXPECTED`. `pathsNotFollowed` counts the warnings `PATH_NOT_FOLLOWED` of Apex that a text leads to:
 * Apex Recipes 33 of 53, Nebula Logger 60 of 127, NPSP 975 of 1,422, PMM 71 of 83, V4S 57 of 68, Outbound Funds 3 of 13
 * and EDA 154 of 189, with the addresses of requests that are not known since 1 December 2026. The others are
 * relationships of the code and of queries in brackets that lead to no known object, child relationships the code uses
 * as a list, subqueries of queries in brackets, `FIELDS()` in a query in brackets and DML on records of no known
 * object: a script grouped every warning by its message. PMM, Outbound Funds and Coral Cloud write no name of a text as
 * one literal. EDA holds no field set in the folders this test reads, and none of its code reads a name that its
 * records of custom metadata hold. These counts were not checked by hand: the fixture project and its key hold each
 * case. Since 13 December 2026 the model of the standard objects knows objects such as `CurrencyType` and says where
 * relationships such as `ContentDocument` of a link lead (decision record 0188): Apex Recipes has 6 names more and 6
 * warnings fewer, Nebula Logger 2 and 2, NPSP 20 (one of them `possible`) and 19, and EDA 8 and 8.
 */
const TEXTS: Readonly<Record<string, TextWork>> = {
  'apex-recipes': { written: 12, metadata: 2, built: 234, possible: 168, pathsNotFollowed: 19 },
  // A name two queries read counts once for each (decision record 0130).
  'coral-cloud': { written: 0, metadata: 0, built: 10, possible: 0, pathsNotFollowed: 0 },
  eda: { written: 208, metadata: 0, built: 1219, possible: 350, pathsNotFollowed: 224 },
  'nebula-logger': { written: 43, metadata: 19, built: 148, possible: 65, pathsNotFollowed: 54 },
  // Three names that a method of NPSP reads behind `instanceof` and `&&` are written there, and no longer built at
  // each of its calls (decision record 0261).
  npsp: { written: 677, metadata: 4521, built: 4672, possible: 1305, pathsNotFollowed: 951 },
  'outbound-funds': { written: 0, metadata: 0, built: 0, possible: 16, pathsNotFollowed: 3 },
  pmm: { written: 0, metadata: 36, built: 146, possible: 84, pathsNotFollowed: 44 },
  'volunteers-for-salesforce': { written: 30, metadata: 56, built: 541, possible: 124, pathsNotFollowed: 154 },
};

/**
 * The names of the files of a profile, a permission set, a permission set group and a muting permission set, in the
 * source format and in the metadata format. A name that starts with a dot, such as `.profile` of a shell, is none.
 */
const PERMISSION_FILE = /^[^.].*\.(?:profile|permissionset|permissionsetgroup|mutingpermissionset)(?:-meta\.xml)?$/;

/** The folders of the metadata format that hold such files, by the name the Metadata API gives them. */
const PERMISSION_FOLDER = /\/(?:profiles|permissionsets|permissionsetgroups|mutingpermissionsets)$/i;

/** Every file of a codebase whose name is that of a profile, a permission set or a group, outside the folder of Git. */
function permissionFiles(dir: string): string[] {
  const found: string[] = [];
  const walk = (at: string): void => {
    for (const entry of readdirSync(join(dir, ...at.split('/')), { withFileTypes: true })) {
      const path = at === '' ? entry.name : `${at}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== '.git') walk(path);
      } else if (PERMISSION_FILE.test(entry.name)) found.push(path);
    }
  };
  walk('');
  return found.sort();
}

/**
 * The folders that a folder of such files is read with: the package folders of `fixtures/corpora.toml`, and the folder
 * it belongs to, so that what an entry names is found where the codebase defines it. That is the package folder of
 * the project file of the codebase that holds it, or else the folder of the metadata format that holds its folder of a
 * type (`unpackaged/config/qa` for `unpackaged/config/qa/profiles`), or else the folder itself.
 */
function foldersOf(name: string, folder: string, paths: readonly string[]): string[] {
  if (paths.some((path) => folder.startsWith(`${path}/`))) return [...paths];
  const project = JSON.parse(readFileSync(join(corpora, name, 'sfdx-project.json'), 'utf8')) as {
    packageDirectories: { path: string }[];
  };
  const own = project.packageDirectories
    .map((one) => one.path.replace(/^\.\//, ''))
    .find((path) => folder.startsWith(`${path}/`));
  return [...paths, own ?? (PERMISSION_FOLDER.test(folder) ? folder.slice(0, folder.lastIndexOf('/')) : folder)];
}

const textIn = (entry: PlainElement, local: string): string =>
  entry.children.find((child) => child.name === local)?.text?.trim() ?? '';
const isTrue = (entry: PlainElement, local: string): boolean => textIn(entry, local) === 'true';

/** A name that an entry gives: the element that holds it, its text and the type of what it names. */
interface EntryName {
  readonly element: string;
  readonly text: string;
  readonly type: string;
}

/** The name in `element` of an entry, of the type that is given, where the entry gives it and the element holds one. */
const nameIn = (entry: PlainElement, element: string, type: string, gives = true): EntryName[] => {
  const text = textIn(entry, element);
  return gives && text !== '' ? [{ element, text, type }] : [];
};

/** The entries that give the one access there is when they are enabled: the element that names the component, its type. */
const ENABLED_ENTRIES: Readonly<Record<string, readonly [string, string]>> = {
  classAccesses: ['apexClass', 'ApexClass'],
  pageAccesses: ['apexPage', 'ApexPage'],
  customPermissions: ['name', 'CustomPermission'],
  flowAccesses: ['flow', 'Flow'],
  customMetadataTypeAccesses: ['name', 'CustomObject'],
  customSettingAccesses: ['name', 'CustomObject'],
};

/**
 * The names each entry of a profile, a permission set or a group gives, as decision records 0125 and 0127 say, from
 * what `fast-xml-parser` reads of its file: the second opinion. An entry that gives no access gives none, and an entry
 * this table does not hold is not read. What overrides an action is counted by its `via`, since its type depends on how
 * the override is written.
 */
const NAMES_OF_AN_ENTRY: Readonly<Record<string, (entry: PlainElement) => EntryName[]>> = {
  objectPermissions: (entry) =>
    nameIn(
      entry,
      'object',
      'CustomObject',
      [
        'allowCreate',
        'allowRead',
        'allowEdit',
        'allowDelete',
        'viewAllRecords',
        'modifyAllRecords',
        'viewAllFields',
      ].some((flag) => isTrue(entry, flag)),
    ),
  fieldPermissions: (entry) =>
    nameIn(entry, 'field', 'CustomField', isTrue(entry, 'readable') || isTrue(entry, 'editable')),
  recordTypeVisibilities: (entry) => nameIn(entry, 'recordType', 'RecordType', isTrue(entry, 'visible')),
  applicationVisibilities: (entry) => nameIn(entry, 'application', 'CustomApplication', isTrue(entry, 'visible')),
  ...Object.fromEntries(
    ['tabVisibilities', 'tabSettings'].map((local) => [
      local,
      (entry: PlainElement) =>
        nameIn(
          entry,
          'tab',
          'CustomTab',
          ['DefaultOn', 'DefaultOff', 'Visible', 'Available'].includes(textIn(entry, 'visibility')) &&
            !textIn(entry, 'tab').startsWith('standard-'),
        ),
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(ENABLED_ENTRIES).map(([local, [element, type]]) => [
      local,
      (entry: PlainElement) => nameIn(entry, element, type, isTrue(entry, 'enabled')),
    ]),
  ),
  layoutAssignments: (entry) => nameIn(entry, 'layout', 'Layout'),
  profileActionOverrides: (entry) =>
    nameIn(entry, 'content', 'action-override', !['Default', 'Standard'].includes(textIn(entry, 'type'))),
  loginFlows: (entry) => [...nameIn(entry, 'flow', 'Flow'), ...nameIn(entry, 'vfFlowPage', 'ApexPage')],
  permissionSets: (entry) =>
    entry.text?.trim() ? [{ element: 'permissionSets', text: entry.text.trim(), type: 'PermissionSet' }] : [],
  mutingPermissionSets: (entry) =>
    entry.text?.trim()
      ? [{ element: 'mutingPermissionSets', text: entry.text.trim(), type: 'MutingPermissionSet' }]
      : [],
};

/** The token that the build tool of the codebases writes before a name of their packages. */
const BUILD_TOKEN = '%%%NAMESPACE%%%';

/**
 * What the second opinion finds in the file of a profile, a set or a group: the names its entries give, by the type of
 * what they name, or by the element that holds a name the reader cannot read, which is one that holds the token of the
 * build tool, and the user permissions it turns on.
 */
function namedBySecondOpinion(text: string): {
  readonly names: Record<string, number>;
  readonly userPermissions: number;
} {
  const names: string[] = [];
  let userPermissions = 0;
  for (const entry of secondOpinion(text).children) {
    for (const name of NAMES_OF_AN_ENTRY[entry.name]?.(entry) ?? []) {
      names.push(name.text.includes(BUILD_TOKEN) ? `not read ${name.element}` : name.type);
    }
    if (entry.name === 'userPermissions' && isTrue(entry, 'enabled')) userPermissions += 1;
  }
  return { names: counted(names), userPermissions };
}

/** The user permissions a component turns on, or a muting permission set takes away. */
const userPermissionsOf = (component: AnalysedComponent): number => {
  const kept = component.attrs?.['userPermissions'] ?? component.attrs?.['mutedUserPermissions'];
  return Array.isArray(kept) ? kept.length : 0;
};

/**
 * What the analysis gave on 3 December 2026 for every profile, permission set, permission set group and muting
 * permission set in the whole repository of each codebase (work package 6 of Phase 4, decision records 0125 and 0127):
 * 28 files named as profiles, of which 27 hold one, 43 permission sets, one group and no muting permission set. Only
 * Apex Recipes, Nebula Logger, PMM and Coral Cloud keep some in their package folders. The others stand in the folders
 * that the build tool of a codebase deploys to the orgs of its developers and its tests (`unpackaged/config` and the
 * like), in the plugins, the recipes, the configuration of the scratch orgs and the managed package of Nebula Logger,
 * whose profile there holds no entry, in the folder of the guest profile of Coral Cloud, which its scripts deploy, in
 * the resources of the tests of Outbound Funds, and in its folder `lib`.
 *
 * - `files`: the files, by the type of their component. The file of a profile in `lib` of Outbound Funds holds a
 *   manifest (`Package`), which the task `update_admin_profile` of its build tool is given (`cumulusci.yml`). The
 *   analysis refuses it with `METADATA_UNEXPECTED`, the only error (`NO_PERMISSIONS`).
 * - `references`: the references by their `via`, the type of their target and its resolution. Every one is
 *   `confirmed` and of the origin `parser:xml`. An `external` target is a standard object, field or application, or an
 *   object or a field of a package that NPSP builds on (`npe01`, `npe03`, `npe4`, `npe5`, `npo02`), of which it holds no
 *   file. An `unresolved` one is what no folder that is read defines: a layout, a record type of opportunities or an
 *   application that another folder of the build tool defines (NPSP 3, 12 and 1); a layout of a standard object that
 *   no folder defines (EDA 10); the class of the recipes of Nebula Logger that the profiles of its scratch orgs grant,
 *   and three fields of its extra tests that its recipes grant; a field without a prefix that NPSP grants on an object
 *   of a package it builds on, which no file defines; and two classes that Volunteers for Salesforce grants and does not
 *   hold, `ChangePasswordController` and its test.
 * - `userPermissions`: the user permissions the files turn on, which name no component.
 * - `issues`: each `NAME_NOT_READ` is a name that holds the token `%%%NAMESPACE%%%`, which the build tool replaces
 *   before it deploys: 1,987 names, of 1,436 fields, 153 classes, 143 tabs, 89 objects, 84 layouts, 47 pages, 19 record
 *   types, 12 applications and 4 custom settings. Every name of Outbound Funds holds it. Before decision record 0127,
 *   the 84 layouts were references that did not resolve, without a warning.
 *
 * The second opinion gives, for every file, the names by the type of what they name or by the element of a name that is
 * not read, and the user permissions. 25 references drawn at random were read beside their files by hand: the access,
 * the target and its resolution are right in each. `docs/research/phase-4/public-permissions.md` lists them.
 */
interface ExpectedPermissions {
  readonly files: Readonly<Record<string, number>>;
  readonly references: Readonly<Record<string, number>>;
  readonly userPermissions: number;
  readonly issues: Readonly<Record<string, number>>;
}
const EXPECTED_PERMISSIONS: Readonly<Record<string, ExpectedPermissions>> = {
  'apex-recipes': {
    files: { PermissionSet: 9, PermissionSetGroup: 1 },
    references: {
      'permission ApexClass resolved': 4,
      'permission CustomApplication resolved': 1,
      'permission CustomField external': 117,
      'permission CustomField resolved': 8,
      'permission CustomObject external': 3,
      'permission CustomObject resolved': 13,
      'permission CustomTab resolved': 2,
    },
    userPermissions: 0,
    issues: {},
  },
  'coral-cloud': {
    files: { PermissionSet: 3, Profile: 1 },
    references: {
      'permission ApexClass resolved': 5,
      'permission CustomApplication resolved': 2,
      'permission CustomField external': 55,
      'permission CustomField resolved': 111,
      'permission CustomObject external': 1,
      'permission CustomObject resolved': 12,
      'permission CustomTab resolved': 5,
    },
    userPermissions: 6,
    issues: {},
  },
  eda: {
    files: { PermissionSet: 2, Profile: 9 },
    references: {
      'layout Layout resolved': 4,
      'layout Layout unresolved': 10,
      'permission CustomApplication external': 1,
      'permission CustomApplication resolved': 2,
      'permission CustomField resolved': 14,
      'permission RecordType resolved': 4,
    },
    userPermissions: 1,
    issues: { NAME_NOT_READ: 118 },
  },
  'nebula-logger': {
    files: { PermissionSet: 7, Profile: 4 },
    references: {
      'permission ApexClass resolved': 61,
      'permission ApexClass unresolved': 2,
      'permission ApexPage resolved': 3,
      'permission CustomApplication resolved': 3,
      'permission CustomField resolved': 397,
      'permission CustomField unresolved': 3,
      'permission CustomObject resolved': 26,
      'permission CustomPermission resolved': 3,
      'permission CustomTab resolved': 26,
    },
    userPermissions: 0,
    issues: {},
  },
  npsp: {
    files: { PermissionSet: 12, Profile: 9 },
    references: {
      'layout Layout resolved': 20,
      'layout Layout unresolved': 3,
      'permission CustomApplication resolved': 3,
      'permission CustomApplication unresolved': 1,
      'permission CustomField external': 226,
      'permission CustomField resolved': 81,
      'permission CustomField unresolved': 1,
      'permission CustomObject external': 9,
      'permission CustomObject resolved': 31,
      'permission CustomTab resolved': 24,
      'permission RecordType resolved': 27,
      'permission RecordType unresolved': 12,
    },
    userPermissions: 180,
    issues: { NAME_NOT_READ: 1245 },
  },
  'outbound-funds': {
    files: { PermissionSet: 2, Profile: 1 },
    references: {},
    userPermissions: 0,
    issues: { METADATA_UNEXPECTED: 1, NAME_NOT_READ: 90 },
  },
  pmm: {
    files: { PermissionSet: 6, Profile: 3 },
    references: {
      'permission ApexClass resolved': 19,
      'permission CustomApplication resolved': 3,
      'permission CustomField external': 33,
      'permission CustomField resolved': 269,
      'permission CustomObject external': 2,
      'permission CustomObject resolved': 24,
      'permission CustomTab resolved': 23,
    },
    userPermissions: 35,
    issues: { NAME_NOT_READ: 260 },
  },
  'volunteers-for-salesforce': {
    files: { PermissionSet: 2, Profile: 1 },
    references: {
      'permission ApexClass unresolved': 2,
      'permission CustomApplication external': 1,
      'permission CustomField external': 206,
      'permission CustomObject external': 2,
      'permission CustomObject resolved': 6,
    },
    userPermissions: 1,
    issues: { NAME_NOT_READ: 274 },
  },
};

/**
 * The files of such a name that hold no profile, no permission set and no group: the analysis refuses them with
 * `METADATA_UNEXPECTED`.
 */
const NO_PERMISSIONS: Readonly<Record<string, readonly string[]>> = {
  'outbound-funds': ['lib/admin.profile-meta.xml'],
};

/**
 * The words that finding 6 of the Phase 4 plan searched the class files of the package folders for, without case and
 * with comments and strings: the keywords of sharing, and what checks the access of the user or makes a statement run
 * with it.
 */
const SHARING_WORDS = {
  with: /\bwith\s+sharing\b/i,
  without: /\bwithout\s+sharing\b/i,
  inherited: /\binherited\s+sharing\b/i,
} as const;
const CHECK_WORDS =
  /isAccessible\(\)|isCreateable\(\)|isUpdateable\(\)|isDeletable\(\)|SECURITY_ENFORCED|WITH\s+USER_MODE|AccessLevel\.USER_MODE|stripInaccessible|\bas\s+user\b/i;

/** The text of Apex with its comments and the contents of its strings blanked out, lines kept. */
const codeOf = (text: string): string =>
  text.replace(/\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|'(?:[^'\\\n]|\\.)*'?/g, (part) => part.replace(/[^\n]/g, ' '));

/**
 * What the analysis says of the sharing of the classes of the package folders of a codebase and of how their
 * statements run (decision record 0130), beside the words of finding 6 (`docs/research/phase-4/public-sharing.md`).
 */
interface ExpectedSharing {
  /** The class files, by the keyword of sharing of the class each declares, `none`, or `interface` or `enum`. */
  readonly files: Readonly<Record<string, number>>;
  /** The inner classes, by their keyword of sharing. */
  readonly inner: Readonly<Record<string, number>>;
  /** The class files whose text holds the words, as finding 6 counts them. */
  readonly words: {
    readonly with: number;
    readonly without: number;
    readonly inherited: number;
    readonly check: number;
  };
  /**
   * Of the class files whose text holds the words of a check: those that hold them outside comments and strings, and
   * those with a read or a write of a statement that runs as the user or after a check.
   */
  readonly checks: { readonly inCode: number; readonly marked: number };
  /** The reads and writes of the statements of the classes and triggers that say how they run, by `runs how`. */
  readonly statements: Readonly<Record<string, number>>;
}

const EXPECTED_SHARING: Readonly<Record<string, ExpectedSharing>> = {
  'apex-recipes': {
    files: { enum: 1, inherited: 21, none: 43, with: 74 },
    inner: { none: 38, with: 1 },
    words: { with: 74, without: 0, inherited: 21, check: 23 },
    checks: { inCode: 22, marked: 17 },
    statements: {
      'system system-mode': 40,
      // The texts of five queries that read fields of the document of a link run with `AccessLevel.USER_MODE`: the model
      // of the standard objects says where the relationship `ContentDocument` leads (decision record 0187).
      'user access-level': 43,
      'user as-user': 12,
      'user strip-inaccessible': 1,
      'user user-mode': 93,
    },
  },
  'nebula-logger': {
    files: { inherited: 6, none: 44, with: 9, without: 28 },
    inner: { none: 89, without: 2 },
    words: { with: 10, without: 29, inherited: 6, check: 10 },
    checks: { inCode: 10, marked: 0 },
    statements: {},
  },
  npsp: {
    files: { enum: 7, inherited: 101, interface: 36, none: 413, with: 437, without: 41 },
    inner: { inherited: 11, none: 585, with: 22, without: 11 },
    words: { with: 445, without: 50, inherited: 107, check: 58 },
    checks: { inCode: 47, marked: 16 },
    statements: { 'checked check': 3, 'user access-level': 2, 'user security-enforced': 183 },
  },
  pmm: {
    files: { inherited: 4, none: 13, with: 86, without: 4 },
    inner: { none: 25, without: 11 },
    words: { with: 86, without: 4, inherited: 4, check: 11 },
    checks: { inCode: 11, marked: 6 },
    statements: { 'checked check': 78, 'user strip-inaccessible': 8 },
  },
  'volunteers-for-salesforce': {
    files: { inherited: 1, none: 8, with: 58, without: 4 },
    inner: { none: 17, with: 1, without: 1 },
    words: { with: 58, without: 4, inherited: 1, check: 16 },
    checks: { inCode: 9, marked: 3 },
    statements: { 'checked check': 50 },
  },
  'outbound-funds': {
    files: { none: 1, with: 7 },
    inner: { none: 2, with: 10 },
    words: { with: 7, without: 0, inherited: 0, check: 4 },
    checks: { inCode: 4, marked: 3 },
    statements: { 'checked check': 6, 'user security-enforced': 7 },
  },
  'coral-cloud': {
    files: { none: 13, with: 13 },
    inner: { none: 19, with: 1 },
    words: { with: 13, without: 0, inherited: 0, check: 7 },
    checks: { inCode: 7, marked: 7 },
    statements: {
      'checked check': 2,
      'system system-mode': 5,
      'user as-user': 8,
      'user security-enforced': 16,
      'user user-mode': 58,
    },
  },
  eda: {
    files: { inherited: 4, interface: 1, none: 163, with: 427, without: 6 },
    inner: { none: 365, with: 1 },
    words: { with: 427, without: 6, inherited: 4, check: 6 },
    checks: { inCode: 2, marked: 2 },
    statements: { 'user security-enforced': 20 },
  },
};

/** A column of a related list that Salesforce names by a code of its own, such as `NAME` or `OPPORTUNITY.AMOUNT`. */
const COLUMN_CODE = /^[A-Z0-9_.]+$/;

/** What the second opinion of a layout is told of the rest of the snapshot, which the file of a layout does not say. */
interface AroundALayout {
  /** Whether a file of the snapshot defines the quick action of this name. */
  readonly definesAction: (name: string) => boolean;
  /** Whether a file of the snapshot defines this field of this object. */
  readonly definesField: (object: string, name: string) => boolean;
  /**
   * The fields of an object whose files say that they lead to another object, each with the objects it names in
   * `referenceTo` and whether its type is `MasterDetail`, read from the files of the fields with regular expressions.
   */
  readonly lookupsOf: (
    object: string,
  ) => readonly { readonly name: string; readonly leadsTo: readonly string[]; readonly master: boolean }[];
}

/**
 * What the second opinion finds in the file of a page layout, from what `fast-xml-parser` reads of it (decision record
 * 0228): for each name the reader gives a reference for, the way of the reference and what it names, as the folded key
 * of its target, and for each name it cannot follow, the code of the warning. The object of a layout is the name of its
 * file before the first hyphen, and a case for `CaseClose`. A related list of a lookup field has a name of two parts,
 * and only its columns and buttons are of a known object. A column with an object in front is shown through a field of
 * the child object that leads to that object: the second opinion names each field that the files of the fields say so
 * of, other than the field the list is made of. It gives the warning where the files name every field of the child
 * object, neither a master-detail field nor the field the list is made of leads to the object, and another field of the
 * child object leads elsewhere.
 * What the second opinion has no count for, a layout whose name starts with no object, the actions of a related list,
 * an action of a type that is not known and the components of a console, it names as not counted: no layout of the
 * codebases holds one, and the test fails where one does.
 */
function namedBySecondOpinionOfALayout(text: string, file: string, around: AroundALayout): Record<string, number> {
  const top = secondOpinion(text);
  const found: string[] = [];
  const fileName = decodeURIComponent(file.slice(file.lastIndexOf('/') + 1).replace(/\.layout(?:-meta\.xml)?$/, ''));
  const first = fileName.includes('-') ? fileName.slice(0, fileName.indexOf('-')) : '';
  // The layout of the page that closes a case shows a case, as the documentation of the type names it. No layout of
  // the codebases has one of the other names that are no object.
  const own = first.toLowerCase() === 'caseclose' ? 'Case' : first;
  if (['', 'personaccount', 'caseinteraction', 'useralt', 'global'].includes(own.toLowerCase())) {
    found.push(`not counted: a layout of the name ${own}`);
  }
  const to = (way: string, type: string, name: string): string => `${way} ${type}:${name}`.toLowerCase();
  const fieldOf = (way: string, object: string, name: string): string => to(way, 'CustomField', `${object}.${name}`);
  const all = (of: PlainElement | undefined, local: string): PlainElement[] =>
    of?.children.filter((child) => child.name === local) ?? [];
  const one = (of: PlainElement | undefined, local: string): PlainElement | undefined => all(of, local)[0];
  const named = (of: PlainElement | undefined, local: string): string => (of === undefined ? '' : textIn(of, local));
  const textOf = (of: PlainElement): string => of.text?.trim() ?? '';
  const item = (of: PlainElement | undefined): void => {
    if (named(of, 'field') !== '') found.push(fieldOf('listed-field', own, named(of, 'field')));
    if (named(of, 'customLink') !== '') found.push(to('button', 'WebLink', `${own}.${named(of, 'customLink')}`));
    for (const [local, type] of [
      ['page', 'ApexPage'],
      ['scontrol', 'Scontrol'],
      ['canvas', 'ConnectedApp'],
    ] as const) {
      if (named(of, local) !== '') found.push(to('layout-item', type, named(of, local)));
    }
    // The card and the panels of the social accounts of a record are of Salesforce. Any other component, the report of
    // a chart and an asset of Analytics are not read.
    const component = named(of, 'component').toLowerCase();
    if (
      component !== '' &&
      !['sfa:socialcard', 'sfa:socialpanel', 'runtime_sales_social:socialpanel'].includes(component)
    ) {
      found.push('NAME_NOT_READ');
    }
    if (named(one(of, 'reportChartComponent'), 'reportName') !== '') found.push('NAME_NOT_READ');
    if (named(one(of, 'analyticsCloudComponent'), 'devName') !== '') found.push('NAME_NOT_READ');
  };
  const relatedList = (list: PlainElement): void => {
    const [child, lookup, more] = named(list, 'relatedList').split('.');
    const ofLookup = child !== undefined && lookup !== undefined && more === undefined;
    if (ofLookup) found.push(fieldOf('related-list', child, lookup));
    const others = new Set<string>();
    for (const [local, way] of [
      ['fields', 'listed-field'],
      ['sortField', 'sort'],
    ] as const) {
      for (const column of all(list, local)) {
        const written = textOf(column);
        if (written === '' || COLUMN_CODE.test(written)) continue;
        const [first = '', after] = written.split('.');
        if (after !== undefined) {
          // A field of another object, unless a code of Salesforce stands after the object.
          if (!COLUMN_CODE.test(after)) found.push(fieldOf(way, first, after));
          if (ofLookup) others.add(first.toLowerCase());
        } else if (ofLookup) found.push(fieldOf(way, child, written));
        else if (written.includes('__')) {
          // A custom field in a list of Salesforce, whose name says the object where that has the field (decision
          // record 0256).
          const shown = /^Related(\w+)List$/.exec(child ?? '')?.[1] ?? '';
          found.push(around.definesField(shown, written) ? fieldOf(way, shown, written) : 'PATH_NOT_FOLLOWED');
        }
      }
    }
    if (ofLookup) {
      // The fields of the child object through which the list shows the other objects.
      const lookups = around.lookupsOf(child);
      const ofTheList = lookups.filter((field) => field.name.toLowerCase() === lookup.toLowerCase());
      const rest = lookups.filter((field) => !ofTheList.includes(field));
      for (const other of others) {
        // A column with the object of the list in front is a field of that object.
        if (other === child.toLowerCase()) continue;
        const leads = (field: (typeof lookups)[number]): boolean =>
          field.leadsTo.some((name) => name.toLowerCase() === other);
        found.push(...rest.filter(leads).map((field) => fieldOf('related-record', child, field.name)));
        // The files name every field of a custom object whose field of the list has a file, but those of Salesforce
        // that lead to who owns, made or changed a record and to its record type. Where they do, and neither a
        // master-detail field nor the field of the list leads to the object, another field can.
        const everyField =
          child.includes('__') && ofTheList.length > 0 && !['user', 'group', 'recordtype'].includes(other);
        const told = ofTheList.some(leads) || rest.some((field) => field.master && leads(field));
        if (everyField && !told && rest.some((field) => !leads(field))) found.push('PATH_NOT_FOLLOWED');
      }
    }
    for (const button of all(list, 'customButtons')) {
      found.push(ofLookup ? to('button', 'WebLink', `${child}.${textOf(button)}`) : 'NAME_NOT_READ');
    }
  };
  for (const section of all(top, 'layoutSections')) {
    for (const column of all(section, 'layoutColumns')) for (const each of all(column, 'layoutItems')) item(each);
  }
  for (const each of all(one(top, 'relatedContent'), 'relatedContentItems')) item(one(each, 'layoutItem'));
  const mini = one(top, 'miniLayout');
  for (const each of all(mini, 'fields'))
    if (textOf(each) !== '') found.push(fieldOf('listed-field', own, textOf(each)));
  for (const list of all(mini, 'relatedLists')) relatedList(list);
  for (const each of all(top, 'multilineLayoutFields')) {
    if (textOf(each) !== '') found.push(fieldOf('listed-field', own, textOf(each)));
  }
  // A lookup field whose record the mini view shows.
  for (const each of all(top, 'relatedObjects')) {
    if (textOf(each) !== '') found.push(fieldOf('related-record', own, textOf(each)));
  }
  for (const each of all(one(top, 'summaryLayout'), 'summaryLayoutItems')) {
    if (named(each, 'field') !== '') found.push(fieldOf('listed-field', own, named(each, 'field')));
    if (named(each, 'customLink') !== '') found.push(to('button', 'WebLink', `${own}.${named(each, 'customLink')}`));
  }
  for (const each of all(top, 'customButtons')) {
    if (textOf(each) !== '') found.push(to('button', 'WebLink', `${own}.${textOf(each)}`));
  }
  for (const list of all(top, 'relatedLists')) relatedList(list);
  // An action of the feed, such as `FeedItem.TextPost`, is one that Salesforce provides and no quick action of the
  // metadata, unless a file of the snapshot defines it.
  const action = (written: string): void => {
    if (written === '') return;
    if (written.toLowerCase().startsWith('feeditem.') && !around.definesAction(written)) return;
    found.push(to('action', 'QuickAction', written));
  };
  for (const each of all(one(top, 'quickActionList'), 'quickActionListItems')) action(named(each, 'quickActionName'));
  const actions = one(top, 'platformActionList');
  if (one(actions, 'relatedSourceEntity') !== undefined) found.push('not counted: relatedSourceEntity');
  for (const each of all(actions, 'platformActionListItems')) {
    const type = named(each, 'actionType').toLowerCase();
    if (type === 'quickaction') action(named(each, 'actionName'));
    else if (type === 'custombutton') found.push(to('button', 'WebLink', `${own}.${named(each, 'actionName')}`));
    else if (type !== 'standardbutton' && type !== 'productivityaction') found.push(`not counted: an action ${type}`);
  }
  // The feed: a Visualforce page beside it, and a filter of its own, which is not read.
  const feed = one(top, 'feedLayout');
  for (const side of ['leftComponents', 'rightComponents']) {
    for (const each of all(feed, side)) {
      if (named(each, 'page') !== '') found.push(to('layout-item', 'ApexPage', named(each, 'page')));
    }
  }
  for (const each of all(feed, 'feedFilters')) if (named(each, 'feedFilterName') !== '') found.push('NAME_NOT_READ');
  if (one(top, 'customConsoleComponents') !== undefined) found.push('not counted: customConsoleComponents');
  return counted(found);
}

/**
 * What the analysis gave on 22 December 2026 for the page layouts of the package folders of each codebase (decision
 * record 0228): 138 layouts, each read, none with an error.
 *
 * - `references`: the references by their way, the type of their target and its resolution, and their confidence where
 *   it is not `confirmed`. Every one is of the origin `parser:xml`. `listed-field` is a field of a section, of the
 *   compact views or a column of a related list, `sort` the field a related list is sorted by, `related-list` the
 *   lookup field that makes a related list, `button` a custom button or link, and `action` a quick action.
 *   `related-record` is a lookup field whose record the layout shows: one that the mini view names, which is
 *   `confirmed`, and the field through which a related list shows a column of another object, which the layout does not
 *   name: the 7 of them are `probable`, since each is the one master-detail field of the child object that leads there.
 *   An `external` target is a standard field, or a field or a button of a package that the codebase builds on and holds
 *   no file of. The 8 `unresolved` quick actions
 *   of Coral Cloud are actions that Salesforce provides for a standard object or for every object, such as `NewTask`
 *   and `Case.LogACall`, which the codebase holds no file of. One layout of PMM holds the panel of the social accounts
 *   of a record, a component of Salesforce, and one of Coral Cloud a feed with the components and the filters of
 *   Salesforce: both give nothing. No layout of the codebases holds a Visualforce page, an s-control, a canvas app,
 *   another component, a chart of a report, a filter of the feed of its own, the actions of a related list or the
 *   components of a console: those are held by the tests of the reader alone (`extraction-layouts.test.ts`).
 * - `issues`: the 3 `NAME_NOT_READ` of NPSP are custom buttons of a related list of Salesforce, which are not
 *   followed. The 4 custom columns of such lists in EDA, `RelatedContactList`, are fields of the contact, `probable`
 *   (decision record 0256). The 5 `PATH_NOT_FOLLOWED` of NPSP are columns of an account in the related list of an object
 *   whose fields lead to a contact and to an opportunity only: the account is two steps away.
 *
 * The second opinion gives, for every file, each name with the way of its reference and the folded key of what it
 * names, or the code of its warning, so that a field read on the wrong object fails the file. When the reader was
 * written, a script of Python, with the XML reader of its standard library, counted the ways and the codes over the
 * files of each codebase, and gave the same numbers as the first form of the second opinion, which counted no more.
 */
interface ExpectedLayouts {
  readonly layouts: number;
  readonly references: Readonly<Record<string, number>>;
  readonly issues: Readonly<Record<string, number>>;
}
const LAYOUTS: Readonly<Record<string, ExpectedLayouts>> = {
  'apex-recipes': {
    layouts: 9,
    references: {
      'listed-field CustomField external': 54,
      'listed-field CustomField resolved': 18,
      'related-list CustomField resolved': 3,
    },
    issues: {},
  },
  'nebula-logger': {
    layouts: 13,
    references: {
      'action QuickAction resolved': 2,
      'button WebLink resolved': 1,
      'listed-field CustomField external': 60,
      'listed-field CustomField resolved': 241,
      'related-list CustomField resolved': 6,
      'related-record CustomField resolved probable': 2,
      'sort CustomField resolved': 5,
    },
    issues: {},
  },
  npsp: {
    layouts: 46,
    references: {
      'action QuickAction resolved': 46,
      'button WebLink external': 9,
      'button WebLink resolved': 30,
      'listed-field CustomField external': 522,
      'listed-field CustomField resolved': 622,
      'related-list CustomField external': 11,
      'related-list CustomField resolved': 30,
      'related-record CustomField external': 9,
      'sort CustomField external': 2,
      'sort CustomField resolved': 3,
    },
    issues: { NAME_NOT_READ: 3, PATH_NOT_FOLLOWED: 5 },
  },
  pmm: {
    layouts: 13,
    references: {
      'action QuickAction resolved': 18,
      'listed-field CustomField external': 70,
      'listed-field CustomField resolved': 136,
      'related-list CustomField resolved': 17,
      'related-record CustomField external': 1,
      'sort CustomField resolved': 8,
    },
    issues: {},
  },
  'volunteers-for-salesforce': {
    layouts: 6,
    references: {
      'button WebLink resolved': 14,
      'listed-field CustomField external': 33,
      'listed-field CustomField resolved': 108,
      'related-list CustomField resolved': 8,
      'related-record CustomField resolved probable': 1,
      'sort CustomField resolved': 3,
    },
    issues: {},
  },
  'outbound-funds': {
    layouts: 6,
    references: {
      'action QuickAction resolved': 12,
      'listed-field CustomField external': 26,
      'listed-field CustomField resolved': 115,
      'related-list CustomField resolved': 8,
      'sort CustomField resolved': 3,
    },
    issues: {},
  },
  'coral-cloud': {
    layouts: 7,
    references: {
      'action QuickAction unresolved': 8,
      'listed-field CustomField external': 52,
      'listed-field CustomField resolved': 65,
      'related-list CustomField resolved': 6,
      'related-record CustomField external': 2,
      'related-record CustomField resolved': 1,
      'related-record CustomField resolved probable': 4,
      'sort CustomField resolved': 1,
    },
    issues: {},
  },
  eda: {
    layouts: 38,
    references: {
      'listed-field CustomField external': 186,
      'listed-field CustomField resolved': 467,
      'listed-field CustomField resolved probable': 4,
      'related-list CustomField resolved': 38,
      'related-record CustomField external': 6,
      'sort CustomField resolved': 1,
    },
    issues: {},
  },
};

describe('the analysis of the public codebases', () => {
  // Without the codebases: the table of the sharing adds up to what finding 6 counted in them.
  it('has a table of the sharing whose words add up to what finding 6 of the Phase 4 plan counts', () => {
    expect(Object.keys(EXPECTED_SHARING).sort()).toEqual(manifest.corpus.map((one) => one.name).sort());
    const sum = (of: (one: ExpectedSharing) => number): number =>
      Object.values(EXPECTED_SHARING).reduce((total, one) => total + of(one), 0);
    expect({
      files: sum((one) => Object.values(one.files).reduce((total, count) => total + count, 0)),
      with: sum((one) => one.words.with),
      without: sum((one) => one.words.without),
      inherited: sum((one) => one.words.inherited),
      check: sum((one) => one.words.check),
    }).toEqual({ files: 2_074, with: 1_120, without: 93, inherited: 143, check: 135 });
  });

  for (const { name, paths } of manifest.corpus) {
    // A codebase that is not there shows in the report of the run as skipped, not as passed.
    it.skipIf(!existsSync(join(corpora, name)))(
      `analyses ${name}, and reads every formula of it`,
      async () => {
        const { tree } = readFolders(join(corpora, name), paths);
        const listed = (await resolveComponents(tree, paths)).components;
        const analysis = analyseSource(tree, listed, { apex: await loadApexReader(), standard: STANDARD });
        const references = analysis.components.flatMap((one) => one.references);

        expect({
          components: analysis.components.length,
          analysed: analysis.work[0]?.components,
          withFormula: analysis.work[1]?.components,
          references: counted(
            references.map((one) => {
              const via = one.attrs?.['via'];
              return typeof via === 'string' ? via : 'none';
            }),
          ),
          // No file that the reader refuses, no name it does not read, no formula it does not read as a whole, and no
          // Apex that does not parse.
          issues: counted(analysis.issues.map((issue) => issue.code)),
        }).toEqual(EXPECTED[name]);
        expect(analysis.work.map((work) => `${work.origin} ${String(work.failedFiles)}`)).toEqual([
          'parser:xml 0',
          `parser:formula ${String(FAILED_FORMULAS[name] ?? 0)}`,
          'parser:flow 0',
          'parser:apex 0',
          'parser:javascript 0',
          'parser:markup 0',
        ]);
        // Every class and trigger is read, and so is each of its members.
        const apex = analysis.components.filter((one) => /^Apex(?:Class|Trigger):/.test(one.key));
        expect(apex.filter((one) => one.attrs === null).map((one) => one.key)).toEqual([]);
        expect(analysis.work[3]?.components).toBe(apex.length);
        expect(analysis.work[3]?.texts).toEqual(TEXTS[name]);
        // What the Lightning web components import and hold, what the Aura components name and what the Visualforce
        // pages name, and that every file of them was read as a whole. Each reader counts the components of every
        // kind it reads.
        const lightning = LIGHTNING[name] ?? NO_LIGHTNING;
        const aura = AURA[name] ?? NO_AURA;
        const pages = PAGES[name] ?? NO_PAGES;
        const components = COMPONENTS[name] ?? NO_PAGES;
        const said = (type: string): { bundles: number; references: unknown; issues: unknown } => {
          const bundles = analysis.components.filter((one) => one.key.startsWith(`${type}:`));
          return {
            bundles: bundles.length,
            references: counted(
              bundles
                .flatMap((one) => one.references)
                .map((one) => `${one.origin} ${one.kind} ${one.toType} ${one.resolution} ${one.confidence}`),
            ),
            issues: counted(
              analysis.issues.filter((one) => one.componentKey?.startsWith(`${type}:`) === true).map((one) => one.code),
            ),
          };
        };
        expect(said('LightningComponentBundle')).toEqual({
          bundles: lightning.bundles,
          references: lightning.references,
          issues: lightning.issues,
        });
        expect(said('AuraDefinitionBundle')).toEqual({
          bundles: aura.bundles,
          references: aura.references,
          issues: aura.issues,
        });
        expect(said('ApexPage')).toEqual({
          bundles: pages.pages,
          references: pages.references,
          issues: pages.issues ?? {},
        });
        expect(said('ApexComponent')).toEqual({
          bundles: components.pages,
          references: components.references,
          issues: {},
        });
        // What the page layouts name (decision record 0228): every layout is read, each name of a file is a reference of
        // the way the second opinion says, or the warning it says, and every reference is confirmed and read from XML.
        const layouts = analysis.components.filter((one) => one.key.startsWith('Layout:'));
        const issuesOf = (one: AnalysedComponent): string[] =>
          analysis.issues.filter((issue) => issue.componentKey === one.key).map((issue) => issue.code);
        expect(layouts.filter((one) => one.attrs === null).map((one) => one.key)).toEqual([]);
        // What the file of a layout does not say: the quick actions the snapshot defines, by the keys of the components
        // its files were resolved into, and where the lookup fields of an object lead, by the files of its fields.
        const lookups = new Map<string, { name: string; leadsTo: string[]; master: boolean }[]>();
        const lookup = (object = '', field = '', text = ''): void => {
          const to = [...text.matchAll(/<referenceTo>([^<]+)</g)].map((match) => match[1] ?? '');
          if (to.length === 0) return;
          lookups.set(object.toLowerCase(), [
            ...(lookups.get(object.toLowerCase()) ?? []),
            { name: field, leadsTo: to, master: /<type>\s*MasterDetail\s*</.test(text) },
          ]);
        };
        const filesOfFields = new Set(
          analysis.components
            .filter((one) => one.key.startsWith('CustomField:'))
            .map((one) => one.definition?.path ?? ''),
        );
        for (const path of filesOfFields) {
          // A field has a file of its own, or stands in the file of its object, as a codebase in the metadata format
          // holds it.
          const ofField = /(?:^|\/)objects\/([^/]+)\/fields\/([^/]+)\.field-meta\.xml$/.exec(path);
          const ofObject = /(?:^|\/)objects\/([^/]+)\.object$/.exec(path);
          if (ofField === null && ofObject === null) continue;
          const text = readFileSync(join(corpora, name, path), 'utf8');
          if (ofField !== null) lookup(ofField[1], ofField[2], text);
          else {
            for (const [, block = ''] of text.matchAll(/<fields>([\s\S]*?)<\/fields>/g)) {
              lookup(ofObject?.[1], /<fullName>([^<]+)</.exec(block)?.[1], block);
            }
          }
        }
        const actionsDefined = new Set(
          analysis.components.filter((one) => one.key.startsWith('QuickAction:')).map((one) => one.key.toLowerCase()),
        );
        const around: AroundALayout = {
          definesAction: (action) => actionsDefined.has(`quickaction:${action.toLowerCase()}`),
          definesField: (object, field) =>
            [...filesOfFields].some((path) =>
              path.toLowerCase().endsWith(`/objects/${object}/fields/${field}.field-meta.xml`.toLowerCase()),
            ),
          lookupsOf: (object) => lookups.get(object.toLowerCase()) ?? [],
        };
        for (const one of layouts) {
          const file = one.definition?.path ?? '';
          expect({
            file,
            names: counted([
              ...one.references.map(
                (reference) =>
                  `${viaOf(reference)} ${(reference.to ?? `${reference.toType}:${reference.toNameRaw}`).toLowerCase()}`,
              ),
              ...issuesOf(one),
            ]),
          }).toEqual({
            file,
            names: namedBySecondOpinionOfALayout(readFileSync(join(corpora, name, file), 'utf8'), file, around),
          });
        }
        expect({
          layouts: layouts.length,
          references: counted(
            layouts
              .flatMap((one) => one.references)
              .map(
                (one) =>
                  `${viaOf(one)} ${one.toType} ${one.resolution}${one.confidence === 'confirmed' ? '' : ` ${one.confidence}`}`,
              ),
          ),
          issues: counted(layouts.flatMap(issuesOf)),
        }).toEqual(LAYOUTS[name]);
        // Only the field through which a related list shows another object is less than confirmed: the layout names
        // the object, and the files of the fields say which field leads there. So is a custom column of a list of
        // Salesforce, whose name says the object: `LAYOUTS` counts them.
        expect(
          layouts
            .flatMap((one) => one.references)
            .filter(
              (one) =>
                one.origin !== 'parser:xml' ||
                (one.confidence !== 'confirmed' && !['related-record', 'listed-field'].includes(viaOf(one))),
            ),
        ).toEqual([]);
        expect([analysis.work[4]?.components, analysis.work[5]?.components]).toEqual([
          lightning.scripts + aura.scripts,
          lightning.templates + aura.markup + pages.pages + components.pages,
        ]);
        // Every name of a formula was found or has a key: none is unresolved, and none is less than confirmed.
        const inFormulas = references.filter((one) => one.origin === 'parser:formula');
        expect(counted(inFormulas.map((one) => one.confidence))).toEqual(
          inFormulas.length === 0 ? {} : { confirmed: inFormulas.length },
        );
        expect(inFormulas.filter((one) => one.resolution === 'unresolved')).toEqual([]);
        // No reference of Apex at `confirmed` names a field that neither a file nor the model of the standard objects
        // defines (decision record 0187), or a name that nothing knows. The one name at `confirmed` that has no key can
        // be an object that a file names, as the target of a lookup, and that the codebase holds no file of (decision
        // record 0087). None of the codebases has one.
        const inApex = references.filter((one) => one.origin === 'parser:apex' && one.confidence === 'confirmed');
        expect(
          inApex.filter(
            (one) => one.toType === 'CustomField' && one.resolution !== 'resolved' && !OF_THE_MODEL.has(one.to ?? ''),
          ),
        ).toEqual([]);
        expect(inApex.filter((one) => one.resolution === 'unresolved')).toEqual([]);
        // Every override of an action names a page or a component that the codebase defines. An application names the
        // object of its override too, which is a standard object of which the codebase holds no file only once: the
        // record page of contacts of PMM (decision record 0160).
        const overrides = references.filter((one) => one.attrs?.['via'] === 'action-override');
        expect(
          overrides
            .filter((one) => one.toType !== 'CustomObject' && one.resolution !== 'resolved')
            .map((one) => one.to),
        ).toEqual([]);
        expect(
          overrides
            .filter((one) => one.toType === 'CustomObject' && one.resolution !== 'resolved')
            .map((one) => one.to),
        ).toEqual(name === 'pmm' ? ['CustomObject:contact'] : []);
        // Every key once.
        expect(new Set(analysis.components.map((one) => one.key)).size).toBe(analysis.components.length);
      },
      900_000,
    );

    it.skipIf(!existsSync(join(corpora, name)))(
      `parses every class and trigger of ${name}`,
      async () => {
        const reader = await loadApexReader();
        const { tree } = readFolders(join(corpora, name), paths);
        const code = tree.files.filter((path) => path.endsWith('.cls') || path.endsWith('.trigger'));
        const notRead = code.flatMap((path) => {
          const { problems } = reader.parseUnit(
            Buffer.from(tree.read(path)).toString('utf8'),
            path.endsWith('.trigger') ? 'trigger' : 'class',
          );
          return problems.length === 0 ? [] : [path];
        });
        expect({
          classes: code.filter((path) => path.endsWith('.cls')).length,
          triggers: code.filter((path) => path.endsWith('.trigger')).length,
          notRead,
        }).toEqual({ ...APEX_FILES[name], notRead: [] });
      },
      900_000,
    );

    // Most flows of the codebases stand outside the package: the listing of the check by hand names the folders.
    const folders = EXPECTED_FLOWS[name] === undefined ? undefined : (FLOW_FOLDERS[name] ?? paths);
    it.skipIf(!existsSync(join(corpora, name)) || folders === undefined)(
      `reads every flow of ${name}`,
      async () => {
        const paths = [...(folders ?? [])];
        const { tree } = readFolders(join(corpora, name), paths);
        const flowFiles = tree.files.filter((path) => path.endsWith('.flow-meta.xml'));
        const listed = (await resolveComponents(tree, paths)).components;
        const analysis = analyseSource(tree, listed, { standard: STANDARD });
        const ofFlows = analysis.components.filter((one) => one.key.startsWith('Flow:'));
        const flows = ofFlows.filter((one) => !one.key.includes('#'));
        const issues = analysis.issues.filter((issue) => issue.componentKey?.startsWith('Flow:') === true);

        // Every file of a flow is a component, and none could not be read.
        expect(flows).toHaveLength(flowFiles.length);
        expect(analysis.work[2]).toEqual({ origin: 'parser:flow', components: ofFlows.length, failedFiles: 0 });
        expect(analysis.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
        expect({
          flows: flows.length,
          processes: flows.filter((one) => one.attrs?.['processType'] === 'Workflow').length,
          elements: ofFlows.length - flows.length,
          references: counted(ofFlows.flatMap((one) => one.references.map((reference) => reference.resolution))),
          issues: counted(issues.map((issue) => issue.code)),
        }).toEqual(EXPECTED_FLOWS[name]);
        // No element is of a kind the reader does not know, so nothing of a flow is less than confirmed.
        expect(ofFlows.filter((one) => one.attrs?.['kind'] === 'unknown')).toEqual([]);
        expect(ofFlows.flatMap((one) => one.references).filter((one) => one.confidence !== 'confirmed')).toEqual([]);
        // Every key once.
        expect(new Set(analysis.components.map((one) => one.key)).size).toBe(analysis.components.length);
      },
      900_000,
    );

    const recordFolders = RECORD_FOLDERS[name];
    it.skipIf(!existsSync(join(corpora, name)) || recordFolders === undefined)(
      `reads every record of a custom metadata type of ${name}`,
      async () => {
        const paths = [...(recordFolders ?? [])];
        const { tree } = readFolders(join(corpora, name), paths);
        const files = tree.files.filter((path) => path.endsWith('.md-meta.xml'));
        const listed = (await resolveComponents(tree, paths)).components;
        const analysis = analyseSource(tree, listed, { standard: STANDARD });
        const records = analysis.components.filter((one) => one.key.startsWith('CustomMetadata:'));
        const issues = analysis.issues.filter((issue) => issue.componentKey?.startsWith('CustomMetadata:') === true);

        // Every record was read, no file of the codebase was refused, and nothing is an error.
        expect(records.filter((one) => one.attrs === null)).toEqual([]);
        expect(analysis.work.map((work) => work.failedFiles)).toEqual([0, FAILED_FORMULAS[name] ?? 0, 0, 0, 0, 0]);
        expect(analysis.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
        expect({
          files: files.length,
          records: records.length,
          references: counted(
            records.flatMap((one) =>
              one.references.map((reference) => {
                const via = reference.attrs?.['via'];
                return `${typeof via === 'string' ? via : 'none'} ${reference.resolution}`;
              }),
            ),
          ),
          issues: counted(issues.map((issue) => issue.code)),
        }).toEqual(EXPECTED_RECORDS[name]);
        // No value gives a reference at the tier `probable`.
        expect(records.flatMap((one) => one.references).filter((one) => one.confidence !== 'confirmed')).toEqual([]);
        // Every key once.
        expect(new Set(analysis.components.map((one) => one.key)).size).toBe(analysis.components.length);
      },
      900_000,
    );

    it.skipIf(!existsSync(join(corpora, name)))(
      `reads every profile, permission set and group of ${name}`,
      async () => {
        const files = permissionFiles(join(corpora, name));
        const folders = [...new Set(files.map((path) => path.slice(0, path.lastIndexOf('/'))))];
        const read: { type: string; file: string; component: AnalysedComponent; issues: AnalysisIssue[] }[] = [];
        // One folder at a time: several folders hold a profile of the same name, and a component is read from one file.
        for (const folder of folders) {
          const dirs = foldersOf(name, folder, paths);
          const { tree } = readFolders(join(corpora, name), dirs);
          const listed = (await resolveComponents(tree, dirs)).components;
          const analysis = analyseSource(tree, listed, { standard: STANDARD });
          for (const component of analysis.components) {
            const file = component.definition?.path ?? '';
            if (!/^(?:Profile|PermissionSet|PermissionSetGroup|MutingPermissionSet):/.test(component.key)) continue;
            if (file.slice(0, file.lastIndexOf('/')) !== folder) continue;
            const issues = analysis.issues.filter((issue) => issue.componentKey === component.key);
            read.push({ type: component.key.slice(0, component.key.indexOf(':')), file, component, issues });
          }
        }

        // Every file is one component, which was read, and nothing is an error but where a file holds no such thing.
        expect(read.map((one) => one.file).sort()).toEqual(files);
        const refused = NO_PERMISSIONS[name] ?? [];
        expect(read.filter((one) => one.component.attrs === null).map((one) => one.file)).toEqual(refused);
        expect(
          read.flatMap((one) =>
            one.issues.filter((issue) => issue.severity === 'error').map((issue) => `${one.file} ${issue.code}`),
          ),
        ).toEqual(refused.map((file) => `${file} METADATA_UNEXPECTED`));
        // Each name an entry gives is a reference of the type the second opinion says, also for the user permissions, or,
        // where it holds the token of the build tool and only there, a `NAME_NOT_READ` of the element that holds it.
        for (const one of read.filter((each) => each.component.attrs !== null)) {
          expect({
            file: one.file,
            names: counted([
              ...one.component.references.map((reference) =>
                reference.attrs?.['via'] === 'action-override' ? 'action-override' : reference.toType,
              ),
              ...one.issues
                .filter((issue) => issue.code === 'NAME_NOT_READ')
                .map((issue) => {
                  const element = issue.details?.['element'];
                  return `not read ${typeof element === 'string' ? element : 'none'}`;
                }),
            ]),
            userPermissions: userPermissionsOf(one.component),
          }).toEqual({ file: one.file, ...namedBySecondOpinion(readFileSync(join(corpora, name, one.file), 'utf8')) });
        }
        const said = {
          files: counted(read.map((one) => one.type)),
          references: counted(
            read.flatMap((one) =>
              one.component.references.map((reference) => {
                const via = reference.attrs?.['via'];
                return `${typeof via === 'string' ? via : 'none'} ${reference.toType} ${reference.resolution}`;
              }),
            ),
          ),
          userPermissions: read.reduce((sum, one) => sum + userPermissionsOf(one.component), 0),
          issues: counted(read.flatMap((one) => one.issues.map((issue) => issue.code))),
        };
        expect(said).toEqual(EXPECTED_PERMISSIONS[name]);
        // Every reference is confirmed, and read from XML.
        expect(
          read
            .flatMap((one) => one.component.references)
            .filter((one) => one.confidence !== 'confirmed' || one.origin !== 'parser:xml'),
        ).toEqual([]);
      },
      900_000,
    );

    it.skipIf(!existsSync(join(corpora, name)))(
      `reads the sharing of each class of ${name} where its code says it, and marks statements where words of a check stand`,
      async () => {
        const { tree } = readFolders(join(corpora, name), paths);
        const listed = (await resolveComponents(tree, paths)).components;
        const analysis = analyseSource(tree, listed, { apex: await loadApexReader(), standard: STANDARD });
        // A class is defined by its file of metadata, its members and inner classes by its file of code.
        const files = new Map<string, { declares: string; keywords: Set<string>; marked: boolean }>();
        const fileOfTop = new Map<string, string>();
        for (const one of analysis.components) {
          if (!one.key.startsWith('ApexClass:') || one.key.includes('#') || one.definition === null) continue;
          const file = one.definition.path.replace(/-meta\.xml$/, '');
          const declares = one.attrs?.['sharing'] ?? one.attrs?.['kind'];
          fileOfTop.set(one.key, file);
          files.set(file, {
            declares: typeof declares === 'string' ? declares : 'nothing',
            keywords: new Set(typeof one.attrs?.['sharing'] === 'string' ? [one.attrs['sharing']] : []),
            marked: false,
          });
        }
        const inner: string[] = [];
        const statements: string[] = [];
        for (const one of analysis.components) {
          if (!/^Apex(?:Class|Trigger):/.test(one.key)) continue;
          const file = files.get(fileOfTop.get(one.key.split('#')[0] ?? '') ?? '');
          const sharing = one.attrs?.['sharing'];
          if (/#inner:[^/]*$/.test(one.key) && typeof sharing === 'string') {
            inner.push(sharing);
            file?.keywords.add(sharing);
          }
          for (const reference of one.references) {
            const { runs, how, mark } = reference.attrs ?? {};
            if (typeof runs !== 'string' || typeof how !== 'string') continue;
            statements.push(`${runs} ${how}`);
            // The mark stands in the file of the method that runs a text or a list a call hands it, where that is
            // another file (decision records 0130 and 0219).
            const markedIn = typeof mark === 'object' && mark !== null && 'file' in mark ? mark['file'] : undefined;
            const elsewhere = typeof markedIn === 'string' ? files.get(markedIn) : file;
            if (elsewhere !== undefined && runs !== 'system') elsewhere.marked = true;
          }
        }
        const code = tree.files.filter((path) => path.endsWith('.cls'));
        expect(code.filter((path) => !files.has(path))).toEqual([]);
        const words = { with: 0, without: 0, inherited: 0, check: 0 };
        const checks = { inCode: 0, marked: 0 };
        const differ: string[] = [];
        for (const path of code) {
          const text = Buffer.from(tree.read(path)).toString('utf8');
          const only = codeOf(text);
          const file = files.get(path);
          for (const keyword of ['with', 'without', 'inherited'] as const) {
            if (SHARING_WORDS[keyword].test(text)) words[keyword] += 1;
            // The words stand in the code where a class of the file declares the keyword, and only there.
            if (SHARING_WORDS[keyword].test(only) !== (file?.keywords.has(keyword) === true)) {
              differ.push(`${path} ${keyword}`);
            }
          }
          const check = CHECK_WORDS.test(text);
          if (check) words.check += 1;
          if (check && CHECK_WORDS.test(only)) checks.inCode += 1;
          if (file?.marked === true) {
            checks.marked += 1;
            // A file is marked only where its text holds the words of a check. The words stand in the code, or in the
            // text of a query (see the note); the test holds only that they stand in the text.
            if (!check) differ.push(`${path} marked`);
          }
        }
        expect(differ).toEqual([]);
        expect({
          files: counted(code.map((path) => files.get(path)?.declares ?? '')),
          inner: counted(inner),
          words,
          checks,
          statements: counted(statements),
        }).toEqual(EXPECTED_SHARING[name]);
      },
      900_000,
    );

    it.skipIf(!existsSync(join(corpora, name)))(
      `finds in every formula of ${name} the names that a simple scan finds`,
      () => {
        const { tree } = readFolders(join(corpora, name), paths);
        const entity: Readonly<Record<string, string>> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
        const differ: string[] = [];
        let formulas = 0;
        for (const path of tree.files) {
          if (!/\.(?:field|validationRule|object|workflow|quickAction)(?:-meta\.xml)?$/.test(path)) continue;
          const text = Buffer.from(tree.read(path)).toString('utf8');
          // The files are searched as text here, not read as XML. None of the codebases writes a formula in CDATA.
          // A file of workflow rules holds the formulas of its rules and field updates, and a quick action the
          // formulas that set its fields.
          for (const [, , body = ''] of text.matchAll(
            /<(formula|errorConditionFormula|defaultValue)\s*>([\s\S]*?)<\/\1\s*>/g,
          )) {
            const formula = body
              .replace(/&#(x?)([0-9A-Fa-f]+);/g, (_, hex: string, code: string) =>
                String.fromCodePoint(Number.parseInt(code, hex === '' ? 10 : 16)),
              )
              .replace(/&(lt|gt|amp|quot|apos);/g, (_, name: string) => entity[name] ?? '')
              .trim();
            if (formula === '') continue;
            formulas += 1;
            const parsed = parseFormula(formula);
            const names = parsed.tree === null ? null : namesOfTree(parsed.tree).map((one) => one.text);
            if (JSON.stringify(names) !== JSON.stringify(scanNames(formula))) differ.push(`${path}: ${formula}`);
          }
        }
        expect(differ).toEqual(SCAN_DIFFERS[name] ?? []);
        // Texts are counted here and components above. The numbers are the same where no field has a formula and
        // a default value and no quick action has two formulas.
        expect(formulas + (FLOW_FORMULAS[name] ?? 0)).toBe(
          (EXPECTED[name]?.withFormula ?? 0) + (MORE_TEXTS[name] ?? 0),
        );
      },
      900_000,
    );
  }
});
