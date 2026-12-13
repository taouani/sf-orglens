# 0186. The standard model is taken from a scratch org

- Status: Accepted
- Date: 2026-12-13
- Decisions: none (the answers of the maintainer of 13 December 2026 to the two questions of work package 9 of the plan
  of the correctness gate, with which it was approved, and the choices the author made in building part A of it, which
  the maintainer can strike)
- Changes: [0033](0033-the-test-org.md), whose workflow keeps one file of an org;
  [0147](0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md) and
  [0182](0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md), whose scratch orgs were for the two
  codebases alone; and [0181](0181-the-live-org-workflow-logs-in-to-the-dev-hub.md), whose secrets of the Dev Hub go to
  one more step

## Context

In a repository, a reference of Apex to a standard field such as `Account.Name` is `probable`, where the same reference
to a custom field is `confirmed` (record [0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md),
point 8): nothing in the repository says that the field exists. Work package 9 of the plan of the gate gives OrgLens a
model of the standard objects and fields of Salesforce, taken from a fresh scratch org, so that such a reference keeps
the tier of its syntax. The maintainer chose on 13 December 2026 that the model leaves the run of "Live org" as an
artifact (Q8 a), and that the scratch org is of the edition Enterprise with features that orgs of clients often have
turned on, so that their fields are `confirmed` too (Q9 c).

The plan builds it in three parts: (A) the step that takes the model, with the rules of the data, which this record
decides; (B) the file in the engine package and the readers that use it; (C) the samples and the runs that check it.

## Decision

1. **A choice "standard" of "Live org"** logs in to the Dev Hub and runs
   `packages/engine/test/live/describe-standard.ts` in a step of its own, which gets the four secrets of the Dev Hub and
   no secret of the test org. It needs the Dev Hub and nothing else, so it runs also where the login to the test org
   failed.
2. **The scratch org** is created and deleted as record 0182 has it for the codebases, by the same code, which moves to
   `packages/engine/test/live/scratch-org.ts`: through the Salesforce library, with the signup of `PlatformCLI`, for one
   day, deleted at the end, also after a failure. Its definition is a file of this repository,
   `fixtures/standard-model/scratch-def.json`: the edition Enterprise, the five features `Communities`,
   `ContactsToMultipleAccounts`, `MultiCurrency`, `PersonAccounts` and `StateAndCountryPicklist`, and the one setting
   that turns on the first, `communitiesSettings.enableNetworksEnabled`. The five are the author's reading of Q9 (c),
   which the maintainer can strike. Whether the Dev Hub creates an org with each of them is `[unverified]`: a feature it
   refuses comes back to the maintainer with what Salesforce says, before the definition changes.
3. **What the scratch org is asked**, beside the creation and the delete that record 0182 lists: the list of its
   objects, once, and the description of each object on it whose name holds no `__`, with the code of the engine
   (`listObjects` and `describeObjects` of `sources/describe.ts`), the same two requests a snapshot sends (records
   [0085](0085-an-org-describes-its-objects-through-the-rest-api.md) and
   [0168](0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md)), at the API version the engine finds. Nothing
   is deployed but the settings of the definition, which the Salesforce library deploys while it creates the org, as
   record 0182 lists, and no record is read. The tool waits 20 minutes at most for the org and 30 for the list and the
   descriptions, so that the org is deleted before the workflow stops the step at 60 minutes.
4. **The model** holds, for each object described, its fields whose names hold no `__`, with their types, the objects a
   lookup points at and the name of its relationship, and its child relationships whose names hold none: what a
   description of the engine keeps (record 0085, point 4), and nothing else, no label, value, id or address. A name with
   `__` is of a custom object, a custom field or a package. Besides, the model names its form, the API version, the
   edition and the features of the definition, and the number of the run
   (`packages/engine/test/live/standard-model.ts`). It is written as JSON with two spaces and a line end. Part B adds
   the file to `.prettierignore`, which would write its lists otherwise, so that the file it commits is the same bytes
   as the artifact.
5. **The model leaves the run as an artifact** (Q8 a). The tool hands it to the first process of the step only where
   nothing failed, also not the delete of the org, after checking that it holds no word of a login and every object
   every org has, `Account`, `Contact` and `User`. A Dev Hub that holds no active scratch org of the user any more, so
   that nothing was left to delete, is no failure. The first process, the only one with a stream that reaches the log
   (`own-output.ts`), removes the file at the path the workflow gives before it starts the tool, takes one text of a
   tool that names a file, checks its form with `modelProblems`, and writes it to that path only where the check finds
   nothing and the tool ended well. A second text, a text of a tool that names no file and no text from a tool that
   names one fail the step, and nothing is left at the path then. Of a file that fails the check it prints the sentences
   of the check, which hold numbers and no part of the file, and the step fails. The check takes names of the form of a
   name without `__`, types that are words of letters and digits, such as `base64`, sorted lists, and nothing of the
   form of the id of an org. The step after it, which gets no secret, keeps the file as the artifact `standard-model`
   for 7 days. An artifact of this public repository can be downloaded by anyone signed in to GitHub, so the file is as
   public as the log, which is why it holds what point 4 says and nothing else. The log prints the size of the file and
   its SHA-256, so that the file that part B commits can be held against the run.
6. **What the log prints**: the edition and the features of the definition, which are words of this repository, how the
   creation of the org went, how many objects the org lists, describes and does not know, how many fields and child
   relationships the model holds and leaves out, and, for each feature, whether a sign of it that the tool names, such
   as `Account.IsPersonAccount`, is in the model. An object the org lists and does not know, and a feature without its
   sign, are warnings.
7. **The model is not used yet.** Part B commits it in the engine package, outside `src`, with a record of its own that
   amends records 0080, 0087, 0141, 0167 and 0168 as the plan says. The plan names one record for the standard model;
   the author splits it in two, so that each record describes what its pull request builds, which the maintainer can
   strike. With that file the first rule of the data of `CLAUDE.md`, that no data of a real org is added, gets its one
   exception, in that pull request: the names and types of the standard objects and fields of a scratch org made for the
   purpose, which Salesforce publishes in its object reference.

## Consequences

- `CLAUDE.md` changes three rules: a scratch org is also created for the model, with the definition of this repository;
  the log of the step prints what point 6 lists; and one file of an org is kept, the model, as an artifact for 7 days.
  The rule on requests names the list and the descriptions the tool asks for.
- Record 0033 keeps no file of the test org, and the workflow keeps no other file.
- The tests run the tool against two mock orgs, with stand-ins for the creation and the delete; a tool of the tests
  hands over a file to show that the first process writes only a text of its form, once; and the test of the workflow
  holds which steps get the secrets of the Dev Hub and that the artifact step gets none.
- Not verified: whether the Dev Hub creates the org with the five features, how many objects it lists, how long the
  descriptions take, and how large the model is. The plan asks for the size before the file is committed where it is
  more than a few megabytes. The first run shows each.
- A run of "standard" creates one scratch org more against what the Dev Hub may create in a day (record 0182).
